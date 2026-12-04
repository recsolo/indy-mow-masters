/* Exercise the real browser-side quote code with the actual generated HTML data. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const repo = path.resolve(__dirname, '..');
const htmlRoot = process.argv[2] || repo;
const ui = fs.readFileSync(path.join(repo, 'luxe.js'), 'utf8');
const config = require('../lib/mowing-pricing.json');
const priceRE = /<article\b[^>]*data-yard-rate="[^"]+"[^>]*>/g;

function readPage(name) {
  return fs.readFileSync(path.join(htmlRoot, name + '.html'), 'utf8');
}
function dataset(tag) {
  return Object.fromEntries(Array.from(tag.matchAll(/data-([\w-]+)="([^"]+)"/g), ([, key, value]) =>
    [key.replace(/-([a-z])/g, (_, x) => x.toUpperCase()), value]));
}
function setup(page, params = '') {
  const html = readPage(page);
  const cards = Array.from(html.matchAll(priceRE), ([tag]) => ({dataset: dataset(tag)}));
  assert.equal(cards.length, 3, page);
  const listeners = {};
  const fields = Object.fromEntries(['size', 'plan', 'schedule', 'overgrowth'].map(key => [
    'mowing-' + key + '-field', {hidden: false}
  ]));
  fields['overgrowth-field'] = fields['mowing-overgrowth-field'];
  const sizeOptions = cards.map(card => ({
    value: card.dataset.yardRate, dataset: {size: card.dataset.yardRate}
  }));
  const elements = {
    service: {value: 'Lawn Mowing'},
    yard_size: {value: 'Small', options: sizeOptions,
      get selectedOptions() { return this.options.filter(o => o.value === this.value); }},
    service_plan: {selectedIndex: 0},
    city: {value: 'Indianapolis', options: [{value: 'Indianapolis'}, {value: 'Other (+$10)'}]},
    overgrown_grass: {
      checked: false,
      dataset: dataset(html.match(/<input\b[^>]*id="overgrown"[^>]*>/)[0])
    },
    mowing_schedule: {value: 'One-time cut'}
  };
  const form = {
    elements, querySelector: selector => fields[selector.slice(1)],
    addEventListener: (name, listener) => { listeners[name] = listener; }
  };
  const estimate = {closest: () => form};
  fields['mowing-estimate'] = estimate;
  const document = {
    readyState: 'complete', documentElement: {classList: {add() {}}},
    querySelector: () => null, getElementById: key => fields[key] || null,
    querySelectorAll: selector => selector === '[data-yard-rate]' ? cards : []
  };
  const location = {search: params, pathname: '/' + page};
  vm.runInNewContext(ui, {
    document, location, URLSearchParams,
    window: {location, matchMedia: () => ({matches: false}), addEventListener() {}}
  });
  return {cards, elements, update: listeners.change, estimate};
}

for (const name of ['index', 'lawn-mowing-indianapolis']) {
  const {cards, elements, update, estimate} = setup(name);
  for (const card of cards) {
    const t = config.yards[card.dataset.yardRate];
    assert.deepEqual([card.dataset.weekly, card.dataset.alternate, card.dataset.single].map(Number),
                     [t.weekly, t.alternate, t.single]);
    elements.yard_size.value = card.dataset.yardRate;
    elements.overgrown_grass.checked = false;
    for (const [mode, field] of [['Weekly', 'weekly'], ['Every other week', 'alternate']]) {
      elements.mowing_schedule.value = mode + ' pay per visit';
      update();
      assert.ok(estimate.textContent.includes('First cut normally starts at $' + t.single + '.'));
      assert.ok(estimate.textContent.includes('starts at $' + t[field] + ' per visit.'));
      elements.mowing_schedule.value = mode + ' prepay';
      update();
      const units = config.prepay[field + 'Cuts'];
      const perCut = t[field] - config.prepay.discountPerCut;
      assert.ok(estimate.textContent.includes('Prepay starts at $' + (units * perCut) + ' for ' + units +
                                             ' cuts ($' + perCut + ' per cut).'));
    }
  }
  elements.yard_size.value = 'Small';
  elements.mowing_schedule.value = 'One-time cut';
  elements.overgrown_grass.checked = true;
  update();
  assert.ok(estimate.textContent.startsWith('Estimated first cut: $' +
            (config.yards.Small.single + config.overgrowthEstimate) + ' (includes $' +
            config.overgrowthEstimate + ' for overgrown grass).'));
  assert.ok(!estimate.textContent.includes('Prepay'));
  elements.service_plan.selectedIndex = 1;
  update();
  assert.equal(estimate.textContent, '');
  elements.service_plan.selectedIndex = 0;
  elements.service.value = 'Gutter Cleaning';
  update();
  assert.equal(estimate.textContent, '');
  assert.ok(elements.overgrown_grass.disabled);
  const linked = setup(name, '?schedule=one-time&overgrown=1');
  assert.ok(linked.elements.overgrown_grass.checked);
  assert.equal(linked.elements.mowing_schedule.value, 'One-time cut');
}
const ld = /<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi;
const homeOffers = Array.from(readPage('index').matchAll(ld), ([, raw]) => JSON.parse(raw))
  .find(x => x.hasOfferCatalog).hasOfferCatalog.itemListElement;
for (const [size, row] of Object.entries(config.yards)) {
  const offer = homeOffers.find(o => o.name === size + ' Yard Weekly Lawn Mowing');
  assert.equal(Number(offer.price), row.weekly);
}
console.log('Mowing price cards, homepage offer schema, and both quote-calculator entry points pass.');
