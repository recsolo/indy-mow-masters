(() => {
  'use strict';

  const money = (value) => '$' + value;
  const format = (amount, startingAt) => (startingAt ? 'From ' : '') + money(amount);

  function calculate(pricing, size, frequency, selected) {
    const yard = pricing.yards[size];
    const plan = frequency === 'weekly' ? 'Weekly' : 'One-Time Cut';
    const base = yard[frequency];
    const items = [{ label: size + ' Yard · ' + plan, price: format(base, yard.openEnded) }];
    const choices = [size + ' Yard', plan];
    let amount = base;
    if (selected.overgrowth) {
      items.push({ label: 'Overgrown grass (this visit)', price: '+' + money(pricing.overgrowth) });
      choices.push('Overgrown Grass (+' + money(pricing.overgrowth) + ')');
      amount += pricing.overgrowth;
    }
    if (selected.lightLeaves) {
      items.push({ label: 'Light leaf cleanup (same visit, existing clients)', price: '+' + money(pricing.lightLeaves) });
      choices.push('Light Leaf Cleanup (+' + money(pricing.lightLeaves) + ', existing mowing customer)');
      amount += pricing.lightLeaves;
    }
    if (selected.gutters) {
      items.push({ label: '1-Story Gutter Cleaning', price: 'Separate bundle quote' });
      choices.push('1-Story Gutter Cleaning (request bundle quote, not included)');
    }
    return { items, choices, plan, total: format(amount, yard.openEnded), amount, savings: yard.single - yard.weekly };
  }

  // Existing GA setup is optional. No PII, address, free text, or SMS body is tracked.
  function track(event, details) {
    try {
      if (typeof window.gtag === 'function') window.gtag('event', event, details);
      else if (window.dataLayer && typeof window.dataLayer.push === 'function') window.dataLayer.push({ event, ...details });
    } catch (_) { /* Analytics must not interfere with forms or contact links. */ }
  }

  function start(root) {
    const pricing = JSON.parse(root.dataset.pricing);
    const controls = root.querySelector('[data-estimator-controls]');
    const form = root.querySelector('[data-estimator-form]');
    const lock = root.querySelector('[data-quote-open]');
    const link = root.querySelector('[data-quote-sms]');
    const savings = root.querySelector('[data-quote-savings]');
    const total = root.querySelector('[data-quote-total]');
    const rows = root.querySelector('[data-quote-lines]');
    let pending;
    let eventDetails;
    let requestedDetails;

    function render() {
      const size = root.querySelector('input[name="imm-size"]:checked').value;
      const frequency = root.querySelector('input[name="imm-frequency"]:checked').value;
      const chosen = {};
      root.querySelectorAll('[data-quote-addon]').forEach((option) => {
        chosen[option.dataset.quoteAddon] = option.checked;
      });
      const estimate = calculate(pricing, size, frequency, chosen);
      const summary = estimate.choices.join(', ') + '. Est: ' + estimate.total + ' for this visit.';
      const body = "Hi Indy Mow Masters, I'd like to book an estimate: " + summary + ' My address is: ';
      total.textContent = estimate.total;
      const items = estimate.items.map(({ label, price }) => {
        const item = document.createElement('li');
        const desc = document.createElement('span');
        const cost = document.createElement('strong');
        desc.textContent = label;
        cost.textContent = price;
        item.append(desc, cost);
        return item;
      });
      rows.replaceChildren(...items);
      savings.textContent = estimate.savings > 0 ? 'Save ' + money(estimate.savings) + ' per mow' : '';
      savings.hidden = estimate.savings <= 0;
      link.href = typeof window.immSmsLink === 'function'
        ? window.immSmsLink(body)
        : 'sms:+13175142861?&body=' + encodeURIComponent(body);

      const fields = {
        yard_size: size + ' Yard',
        mowing_schedule: estimate.plan,
        overgrown_grass: chosen.overgrowth ? 'Yes (+' + money(pricing.overgrowth) + ' for this visit)' : 'No',
        gutter_bundle_quote: chosen.gutters ? 'Requested: 1-story cleaning, separate quote' : 'No',
        light_leaf_cleanup: chosen.lightLeaves ? 'Yes (+' + money(pricing.lightLeaves) + ', existing mowing client)' : 'No',
        estimated_total: estimate.total,
        estimate_summary: summary
      };
      Object.entries(fields).forEach(([name, value]) => { form.elements.namedItem(name).value = value; });
      eventDetails = { yard_size: size.toLowerCase(), mowing_frequency: frequency,
        overgrowth: chosen.overgrowth, light_leaf_cleanup: chosen.lightLeaves, gutter_bundle: chosen.gutters,
        value: estimate.amount, currency: 'USD' };
    }

    root.addEventListener('change', (event) => {
      if (!event.target.matches('[name="imm-size"],[name="imm-frequency"],[data-quote-addon]')) return;
      render();
      clearTimeout(pending);
      pending = setTimeout(() => track('estimator_updated', eventDetails), 300);
    });
    lock.addEventListener('click', () => {
      form.hidden = false;
      lock.setAttribute('aria-expanded', 'true');
      form.elements.namedItem('name').focus();
    });
    link.addEventListener('click', () => track('estimator_sms_clicked', eventDetails));
    form.addEventListener('submit', () => { requestedDetails = eventDetails; }, true);
    form.addEventListener('imm:estimate-sent', () => track('estimator_form_submitted', requestedDetails));
    render();
    controls.hidden = false;
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-quote-estimator]').forEach(start);
  });
})();
