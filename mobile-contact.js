/* Shared deep link used by the marketing bar and the instant estimator. */
(function () {
  "use strict";

  const recipient = "+13175142861";
  const isAppleMobile = /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
    (/Mac/i.test(navigator.platform || navigator.userAgent) && navigator.maxTouchPoints > 1);

  window.immSmsLink = function (message) {
    return "sms:" + recipient + (isAppleMobile ? "&body=" : "?body=") +
      encodeURIComponent(String(message == null ? "" : message))
        .replace(/[!'()*]/g, function (char) {
          return "%" + char.charCodeAt(0).toString(16).toUpperCase();
        });
  };

  function track(name) {
    // GA4 and GTM are optional. Never pass a message body, phone, or customer data.
    try {
      if (typeof window.gtag === "function") {
        window.gtag("event", name);
      } else if (window.dataLayer && typeof window.dataLayer.push === "function") {
        window.dataLayer.push({ event: name });
      }
    } catch (_) {
      // Analytics should never stop a phone call or prevent the SMS composer.
    }
  }

  for (const link of document.querySelectorAll(".imm-mobile-actions [data-imm-mobile-event]")) {
    if (link.hasAttribute("data-imm-sms-body")) {
      link.href = window.immSmsLink(link.dataset.immSmsBody);
    }
    link.addEventListener("click", function () {
      track(link.dataset.immMobileEvent);
    });
  }
})();
