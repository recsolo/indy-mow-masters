document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('[data-service-quote-form]').forEach((form) => {
    window.immLeadEvents?.attach(form);
    form.addEventListener('submit', (event) => {
      event.preventDefault();

      const service = window.immLeadEvents?.attach(form);
      const button = form.querySelector('button[type="submit"]');
      const originalText = button ? button.textContent : '';
      if (button) {
        button.disabled = true;
        button.textContent = 'Sending…';
      }

      fetch(form.action, {
        method: 'POST',
        body: new FormData(form),
        headers: { Accept: 'application/json' }
      })
        .then((response) => {
          if (!response.ok) {
            throw new Error('Submission failed');
          }
          // Count the confirmed Formspree response only, never a thank-you
          // page view, an attempted submit, or an unconfirmed native fallback.
          if (service === 'spring_cleanup_2027') {
            window.immLeadEvents?.record('spring_signup_submitted', 'form', service);
          } else if (service) {
            window.immLeadEvents?.record('quote_request_submitted', 'form', service);
          }
          window.location.assign('/thank-you');
        })
        .catch(() => {
          // Fall back to a native POST so the lead still reaches Formspree.
          if (button) {
            button.disabled = false;
            button.textContent = originalText;
          }
          form.submit();
        });
    });
  });
});
