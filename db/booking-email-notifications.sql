-- Apply after db/portal.sql. Configure booking_resend_api_key in Supabase Vault
-- after verifying notify.indymowmasters.com in Resend. Use a domain-scoped,
-- sending-only key. With no key, new alerts queue and no email is sent.
create extension if not exists http with schema extensions;
create extension if not exists pg_cron;

create table private.booking_email_notifications (
  booking_id uuid primary key references public.bookings(id) on delete cascade,
  body jsonb not null,
  next_attempt_at timestamptz not null default now(),
  first_attempt_at timestamptz,
  sent_at timestamptz,
  failed_at timestamptz,
  last_http_status integer
);

revoke all on private.booking_email_notifications from public, anon, authenticated, service_role;

create function private.queue_booking_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.booking_email_notifications (booking_id, body)
  values (
    new.id,
    jsonb_build_object(
      'from', 'Indy Mow Masters Bookings <bookings@notify.indymowmasters.com>',
      'to', jsonb_build_array('indymowmasters@gmail.com'),
      'subject', 'New booking request | Indy Mow Masters',
      'text', format(E'Service: %s\nPreferred date: %s\n\nReview this request in Owner workspace → Client requests.\nhttps://www.indymowmasters.com/account.html',
        new.service, to_char(new.preferred_date, 'FMMonth FMDD, YYYY'))
    )
  );
  return new;
end;
$$;

revoke all on function private.queue_booking_email() from public, anon, authenticated, service_role;

create trigger queue_booking_email
after insert on public.bookings
for each row when (new.status = 'requested')
execute function private.queue_booking_email();

create function private.send_booking_email(api_key text, booking_id uuid, body jsonb)
returns integer
language sql
set search_path = ''
as $$
  select status
  from extensions.http((
    'POST',
    'https://api.resend.com/emails',
    array[
      extensions.http_header('Authorization', 'Bearer ' || api_key),
      extensions.http_header('Idempotency-Key', 'indy-mow/booking/' || booking_id::text)
    ],
    'application/json',
    body::text
  )::extensions.http_request);
$$;

revoke all on function private.send_booking_email(text, uuid, jsonb)
  from public, anon, authenticated, service_role;

create function private.process_booking_emails()
returns void
language plpgsql
set search_path = ''
as $$
declare
  api_key text;
  delivery record;
  http_status integer;
begin
  -- Serialize scheduled and manual runs.
  if not pg_try_advisory_xact_lock(hashtextextended('indy-mow-booking-email', 0)) then
    return;
  end if;

  -- Resend deduplicates for 24 hours. Stop automatic retries before that expires.
  update private.booking_email_notifications
  set failed_at = now()
  where sent_at is null and failed_at is null
    and first_attempt_at <= now() - interval '23 hours';

  select decrypted_secret into api_key
  from vault.decrypted_secrets
  where name = 'booking_resend_api_key';

  if nullif(btrim(api_key), '') is null then
    return;
  end if;

  perform set_config('http.curlopt_timeout_ms', '5000', true);
  for delivery in
    select booking_id, body
    from private.booking_email_notifications
    where sent_at is null and failed_at is null
      and first_attempt_at is not null and next_attempt_at <= now()
    order by next_attempt_at, booking_id
    limit 3
    for update
  loop
    begin
      http_status := private.send_booking_email(api_key, delivery.booking_id, delivery.body);
    exception when others then
      -- Keep the job retryable without logging credentials or response contents.
      http_status := null;
    end;

    update private.booking_email_notifications
    set sent_at = case when http_status between 200 and 299 then clock_timestamp() end,
        last_http_status = http_status,
        next_attempt_at = now() + interval '5 minutes'
    where booking_id = delivery.booking_id;
  end loop;

  -- Persist the retry window before any external send, even if a later run
  -- crashes after Resend accepts the email.
  update private.booking_email_notifications
  set first_attempt_at = now()
  where first_attempt_at is null and sent_at is null and failed_at is null;
end;
$$;

revoke all on function private.process_booking_emails() from public, anon, authenticated, service_role;

select cron.schedule(
  'indy-mow-booking-email',
  '* * * * *',
  'select private.process_booking_emails()'
);
