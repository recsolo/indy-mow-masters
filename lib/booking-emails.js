const RESEND_URL = 'https://api.resend.com/emails';
const PORTAL_URL = 'https://www.indymowmasters.com/account.html';

async function sendBookingEmails(booking, user) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.BOOKING_EMAIL_FROM;
  const ownerEmail = process.env.BOOKING_NOTIFICATION_EMAIL;
  if (!apiKey || !from) return;

  const details = [
    'Service: ' + booking.service,
    'Preferred date: ' + booking.preferred_date,
    'Request reference: ' + booking.id
  ].join('\n');

  const deliveries = [];
  if (user.email && user.email_confirmed_at) {
    deliveries.push({
      kind: 'customer-receipt',
      to: user.email,
      subject: 'We received your Indy Mow Masters booking request',
      text: 'Thanks for requesting service.\n\n' + details +
        '\n\nThis is a request. We will review availability before confirming your appointment.\n\nView your request: ' + PORTAL_URL
    });
  }
  if (ownerEmail) {
    deliveries.push({
      kind: 'owner-alert',
      to: ownerEmail,
      subject: 'New booking request in the Indy Mow Masters portal',
      text: 'A customer submitted a booking request.\n\n' + details +
        '\n\nSign in to review the request and see the customer details: ' + PORTAL_URL
    });
  }

  await Promise.all(deliveries.map(async ({kind, to, subject, text}) => {
    try {
      const response = await fetch(RESEND_URL, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + apiKey,
          'Content-Type': 'application/json',
          'Idempotency-Key': 'booking/' + booking.id + '/' + kind
        },
        body: JSON.stringify({from, to: [to], subject, text}),
        signal: AbortSignal.timeout(4000)
      });
      if (!response.ok) {
        console.warn('Booking email rejected', {kind, bookingId: booking.id, status: response.status});
      }
    } catch {
      console.warn('Booking email could not be sent', {kind, bookingId: booking.id});
    }
  }));
}

module.exports = {sendBookingEmails};
