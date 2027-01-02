document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('[data-service-quote-form]').forEach((form) => {
    let protectedRequestInFlight = false;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (protectedRequestInFlight) return;

      const button = form.querySelector('button[type="submit"]');
      const noAutoRetry = form.hasAttribute('data-no-auto-retry') ||
        (form.hasAttribute('data-winter-choices') &&
          ['Snow Removal', 'Salt delivery and spreading'].includes(form.elements.service?.value));
      // A failed response can be ambiguous. Never automatically replay a new winter quote.
      if (noAutoRetry) {
        if (button?.disabled) return;
        protectedRequestInFlight = true;
      }
      const status = form.querySelector('[data-quote-status]');
      if (status) status.textContent = '';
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
          window.location.assign('/thank-you');
        })
        .catch(() => {
          protectedRequestInFlight = false;
          if (button) {
            button.disabled = false;
            button.textContent = originalText;
          }
          if (noAutoRetry) {
            if (status) status.textContent = "We couldn't confirm your request. Please call or text (317) 514-2861 to check whether it was received before submitting again.";
            return;
          }
          // Preserve the existing native fallback on other quote forms.
          form.submit();
        });
    });
  });
});
