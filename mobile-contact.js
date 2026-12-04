/* Cross-platform SMS deep links for the shared mobile contact bar. */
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

  for (const link of document.querySelectorAll(".imm-mobile-actions [data-imm-sms-body]")) {
    link.href = window.immSmsLink(link.dataset.immSmsBody);
  }
})();
