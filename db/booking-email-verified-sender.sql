-- Apply after booking-email-notifications.sql. Use a sending-only Resend
-- key scoped to indymowmasters.com in Supabase Vault as booking_resend_api_key.
create or replace function private.queue_booking_email()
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
      'from', 'Indy Mow Masters Bookings <bookings@indymowmasters.com>',
      'to', jsonb_build_array('indymowmasters@gmail.com'),
      'subject', 'New booking request | Indy Mow Masters',
      'text', format(E'Service: %s\nPreferred date: %s\n\nReview this request in Owner workspace → Client requests.\nhttps://www.indymowmasters.com/account.html',
        new.service, to_char(new.preferred_date, 'FMMonth FMDD, YYYY'))
    )
  );
  return new;
end;
$$;

-- A pending, unattempted email can use the verified sender without affecting retries.
update private.booking_email_notifications
set body = jsonb_set(body, '{from}', to_jsonb('Indy Mow Masters Bookings <bookings@indymowmasters.com>'::text))
where first_attempt_at is null and sent_at is null and failed_at is null;
