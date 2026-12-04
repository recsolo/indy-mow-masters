document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('[data-service-quote-form]').forEach((form) => {
    form.addEventListener('submit', (event) => {
      event.preventDefault();

      if (form.dataset.submitting === 'true') return;
      const estimator = form.hasAttribute('data-estimator-form');
      const error = form.querySelector('[data-estimator-error]');
      if (error) error.hidden = true;
      form.dataset.submitting = 'true';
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
          if (estimator) form.dispatchEvent(new Event('imm:estimate-sent'));
          window.location.assign('/thank-you');
        })
        .catch(() => {
          delete form.dataset.submitting;
          if (button) {
            button.disabled = false;
            button.textContent = originalText;
          }
          if (estimator) {
            // Preserve their entry and do not automatically double-submit on a network failure.
            if (error) error.hidden = false;
          } else {
            // Existing quote forms retain their native POST fallback.
            form.submit();
          }
        });
    });
  });
});
