/* Collect coarse attribution for Formspree and optionally notify an existing GA4/GTM install. */
(function () {
  "use strict";

  const allowed = {
    utm_source: new Set(["google", "gbp", "google-business-profile", "bing", "facebook",
      "instagram", "nextdoor", "yelp", "reddit", "newsletter", "email", "sms", "flyer", "qr"]),
    utm_medium: new Set(["organic", "cpc", "paid-search", "social", "paid-social",
      "referral", "listing", "local", "email", "sms", "offline", "qr"]),
    utm_campaign: new Set(["gbp", "spring-cleanup", "spring-cleanup-2027", "2027-spring-cleanup",
      "spring-2027", "lawn-mowing", "mulch", "mulch-refresh", "mulching", "mulch-installation",
      "gutter-cleaning", "leaf-cleanup", "drainage-cleanup", "yard-cleanup", "rental-listing-cleanup-indianapolis", "yard-sign", "seasonal"])
  };
  const keys = Object.keys(allowed);
  const storageKey = "imm:lead-attribution:v1";
  const placements = new Set(["mobile_bar", "header", "footer", "estimator", "content", "form"]);
  const events = new Set(["mobile_bar_call_clicked", "mobile_bar_sms_clicked", "call_clicked",
    "sms_clicked", "quote_request_submitted", "spring_signup_submitted"]);

  const routes = new Set(["/", "/best-grass-height-indianapolis-in", "/drainage-cleanup-indianapolis",
    "/gutter-cleaning", "/house-of-the-month", "/indianapolis-leaf-pickup-guide",
    "/lawn-care-indianapolis-in", "/lawn-care-products", "/lawn-care-tips-indianapolis-in",
    "/lawn-mowing-avon", "/lawn-mowing-brownsburg", "/lawn-mowing-indianapolis", "/lawn-mowing-plainfield",
    "/lawn-mowing-speedway", "/leaf-cleanup", "/mulch-installation-indianapolis",
    "/one-time-lawn-mowing-indianapolis", "/overgrown-lawn-mowing-indianapolis", "/privacy-policy",
    "/rental-listing-cleanup-indianapolis", "/reviews", "/spring-cleanup", "/subcontractors-2027", "/thank-you", "/weed-control-tips-indianapolis-in",
    "/weed-pulling-indianapolis", "/yard-cleanup-indianapolis"]);

  const serviceNames = new Map([
    ["Lawn Mowing", "lawn_mowing"], ["Gutter Cleaning", "gutter_cleaning"],
    ["Leaf Cleanup", "leaf_cleanup"], ["Mulch Installation", "mulch_installation"],
    ["Rental & Listing Cleanup", "rental_listing_cleanup"],
    ["Yard Cleanup", "yard_cleanup"], ["Weed Pulling", "weed_pulling"],
    ["Drainage Cleanup", "drainage_cleanup"],
    ["Driveway Power Washing — $99 special", "driveway_power_washing"],
    ["Several services / other", "other_service"],
    ["Spring Cleanup 2027", "spring_cleanup_2027"]
  ]);
  const services = new Set(serviceNames.values());

  function filtered(read) {
    const selected = {};
    for (const key of keys) {
      const input = read(key);
      if (typeof input !== "string" || input.length > 40) continue;
      const code = input.trim().toLowerCase().replace(/_/g, "-");
      if (allowed[key].has(code)) selected[key] = code;
    }
    return selected;
  }

  function attribution() {
    const params = new URLSearchParams(window.location.search);
    if (keys.some(key => params.has(key))) {
      const selected = filtered(key => params.get(key));
      try { window.sessionStorage.setItem(storageKey, JSON.stringify(selected)); }
      catch (_) { /* In private browsing, the current page still has its tags. */ }
      return selected;
    }
    try {
      const selected = JSON.parse(window.sessionStorage.getItem(storageKey) || "{}") || {};
      return filtered(key => selected[key]);
    } catch (_) {
      return {};
    }
  }

  const source = Object.freeze(attribution());

  function formService(form) {
    const control = form.elements.namedItem("service");
    return control && serviceNames.get(control.value) || "";
  }

  function attach(form) {
    const service = formService(form);
    if (!service) return "";
    for (const [key, value] of Object.entries(source)) {
      let input = form.querySelector('input[type="hidden"][name="' + key + '"]');
      if (!input) {
        input = document.createElement("input");
        input.type = "hidden";
        input.name = key;
        form.append(input);
      }
      input.value = value;
    }
    return service;
  }

  function record(event, placement, service) {
    if (!events.has(event) || navigator.globalPrivacyControl === true) return;
    // Never send the query, referrer, quote fields, number dialed, or draft SMS.
    const path = window.location.pathname.replace(/\/$/, "").replace(/\.html$/, "") || "/";
    const page = routes.has(path) ? path : "/";
    const attrs = {
      ...source,
      placement: placements.has(placement) ? placement : "content",
      page_location: "https://www.indymowmasters.com" + page,
      page_referrer: ""
    };
    if (services.has(service)) attrs.lead_service = service;

    try {
      if (typeof window.gtag === "function") {
        window.gtag("event", event, { ...attrs, transport_type: "beacon" });
      } else if (window.dataLayer && typeof window.dataLayer.push === "function") {
        window.dataLayer.push({ ...attrs, event });
      }
    } catch (_) {
      // Measurement must never interfere with the original navigation/form.
    }
  }

  window.immLeadEvents = { attach, record };

  document.addEventListener("click", function (event) {
    const link = event.target.closest && event.target.closest("a[href]");
    if (!link) return;
    const href = link.getAttribute("href");
    if (!/^(?:tel|sms):/i.test(href)) return;
    const digits = href.split(":")[1].split(/[?&]/)[0].replace(/\D/g, "");
    if (digits !== "3175142861" && digits !== "13175142861") return;
    const text = /^sms:/i.test(href);
    const mobile = link.closest(".imm-mobile-actions");
    const estimator = link.closest("#imm-estimator, [data-imm-estimator]");
    const eventName = mobile ? (text ? "mobile_bar_sms_clicked" : "mobile_bar_call_clicked") :
      (text ? "sms_clicked" : "call_clicked");
    const placement = mobile ? "mobile_bar" : estimator ? "estimator" :
      link.closest("header") ? "header" : link.closest("footer") ? "footer" : "content";
    record(eventName, placement);
  });
})();
