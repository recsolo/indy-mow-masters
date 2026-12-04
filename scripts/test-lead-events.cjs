// Front-end test with fake DOM, storage and Formspree responses. Sends no network traffic.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const leadScript = fs.readFileSync(path.join(root, 'lead-events.js'), 'utf8');
const quoteScript = fs.readFileSync(path.join(root, 'service-pages.js'), 'utf8');
const storage = new Map();

function boot({ search = '', pathname = '/', service = 'Lawn Mowing', ok = true,
  nativeFailure = false, useGtag = false, globalPrivacyControl = false } = {}) {
  const events = {};
  const formEvents = {};
  const sent = [];
  const navigation = [];
  const dataLayer = [];
  const tags = [];
  const hidden = new Map();
  const button = { disabled: false, textContent: 'Request quote' };
  let nativeCount = 0;
  const form = {
    elements: { namedItem: name => name === 'service' ? { value: service } : null },
    action: 'https://formspree.io/f/test-mock',
    addEventListener: (name, f) => { formEvents[name] = f; },
    append: (element) => { hidden.set(element.name, element); },
    querySelector(selector) {
      if (selector === 'button[type="submit"]') return button;
      const field = selector.match(/name="([^"]+)"/)?.[1];
      return hidden.get(field) || null;
    },
    submit() { nativeCount++; }
  };
  const document = {
    createElement: () => ({}),
    addEventListener: (name, f) => { events[name] = f; },
    querySelectorAll: () => [form]
  };
  const window = {
    location: { search, pathname, assign: url => { navigation.push(url); } },
    sessionStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    dataLayer
  };
  if (useGtag) window.gtag = (...args) => tags.push(args);
  const context = {
    URLSearchParams, navigator: { globalPrivacyControl }, document, window,
    FormData: class {
      constructor() {
        this.values = [...hidden.values()].map(input => [input.name, input.value]);
      }
    },
    fetch(url, options) {
      sent.push([url, options]);
      if (nativeFailure) return Promise.reject(new Error('mock offline'));
      return Promise.resolve({ ok });
    }
  };
  vm.createContext(context);
  vm.runInContext(leadScript, context);
  vm.runInContext(quoteScript, context);
  events.DOMContentLoaded();
  return {
    click({ href, placement }) {
      let link = {
        getAttribute: () => href,
        closest: selector => ({
          '.imm-mobile-actions': placement === 'mobile_bar',
          'header': placement === 'header'
        })[selector] || null
      };
      const target = { closest: () => link };
      events.click({ target }); // Deliberately no preventDefault() for clicks.
    },
    async submit() {
      let prevented = false;
      formEvents.submit({ preventDefault() { prevented = true; } });
      assert.equal(prevented, true);
      await new Promise(resolve => setImmediate(resolve));
    },
    sent, navigation, dataLayer, tags, button,
    native: () => nativeCount
  };
}

(async function () {
  const first = boot({
    search: '?utm_source=GOOGLE&utm_medium=organic&utm_campaign=gbp&other=user%40example.com',
    pathname: '/mulch-installation-indianapolis'
  });
  first.click({ href: 'sms:+13175142861&body=user%40example.com', placement: 'mobile_bar' });
  first.click({ href: 'tel:3175142861', placement: 'header' });
  first.click({ href: 'tel:+13170000000', placement: 'header' });
  assert.deepEqual(first.dataLayer.map(x => x.event), ['mobile_bar_sms_clicked', 'call_clicked']);
  assert.equal(first.dataLayer[0].utm_campaign, 'gbp');
  assert.equal(first.dataLayer[0].page_referrer, '');
  assert.ok(!JSON.stringify(first.dataLayer).includes('user%40example.com'));
  assert.ok(!JSON.stringify(first.dataLayer).includes('3175142861'));

  const second = boot({ pathname: '/lawn-mowing-indianapolis' });
  await second.submit();
  assert.deepEqual(Object.fromEntries(second.sent[0][1].body.values),
    { utm_source: 'google', utm_medium: 'organic', utm_campaign: 'gbp' });
  assert.equal(second.dataLayer.length, 1);
  assert.equal(second.dataLayer[0].event, 'quote_request_submitted');
  assert.equal(second.dataLayer[0].lead_service, 'lawn_mowing');
  assert.equal(second.native(), 0);
  assert.deepEqual(second.navigation, ['/thank-you']);

  const spring = boot({ pathname: '/spring-cleanup', service: 'Spring Cleanup 2027', useGtag: true });
  await spring.submit();
  assert.equal(spring.tags[0][1], 'spring_signup_submitted');
  assert.equal(spring.tags[0][2].utm_medium, 'organic');
  assert.equal(spring.dataLayer.length, 0);

  const malformed = boot({ search: '?utm_source=3175142861&utm_campaign=house-900-a-street&utm_medium=user%40example.com' });
  await malformed.submit();
  assert.equal(malformed.sent[0][1].body.values.length, 0);
  assert.ok(!JSON.stringify(malformed.dataLayer).includes('house-900'));

  for (const option of [{ ok: false }, { nativeFailure: true }]) {
    const failed = boot(option);
    await failed.submit();
    assert.equal(failed.native(), 1);
    assert.equal(failed.dataLayer.length, 0);
    assert.equal(failed.navigation.length, 0);
    assert.equal(failed.button.disabled, false);
  }

  const notLead = boot({ pathname: '/house-of-the-month', service: 'House of the Month Nomination' });
  await notLead.submit();
  assert.equal(notLead.dataLayer.length, 0);
  assert.equal(notLead.sent[0][1].body.values.length, 0);
  assert.deepEqual(notLead.navigation, ['/thank-you']);
  const direct = boot({ pathname: '/thank-you' });
  assert.equal(direct.dataLayer.length, 0);

  const gpc = boot({ globalPrivacyControl: true });
  gpc.click({ href: 'tel:3175142861', placement: 'header' });
  assert.equal(gpc.dataLayer.length, 0);
  const rental = boot({
    pathname: '/rental-listing-cleanup-indianapolis',
    search: '?utm_source=email&utm_medium=referral&utm_campaign=rental-listing-cleanup-indianapolis',
    service: 'Rental & Listing Cleanup'
  });
  await rental.submit();
  assert.equal(rental.sent[0][1].body.values.length, 3);
  assert.equal(rental.dataLayer[0].lead_service, 'rental_listing_cleanup');
  assert.equal(rental.dataLayer[0].page_location,
    'https://www.indymowmasters.com/rental-listing-cleanup-indianapolis');
  assert.deepEqual(rental.navigation, ['/thank-you']);

  console.log('Lead events: attribution whitelist and session flow, click separation, Formspree success/fallback, and privacy checks passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
