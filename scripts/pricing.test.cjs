const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'luxe.js'), 'utf8');
const marker = '/* Carry a selected mowing package';
const start = source.indexOf(marker);
assert.ok(start >= 0, 'mowing estimate script exists');
const script = source.slice(start);

const homepage = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const cards = [...homepage.matchAll(/<article\b[^>]*data-yard-rate="[^"]+"[^>]*>/g)].map(([tag]) => ({
  dataset: Object.fromEntries([...tag.matchAll(/data-([a-z-]+)="([^"]+)"/g)].map(([, key, value]) => [
    key.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()), value,
  ])),
}));
assert.equal(cards.length, 3);

function estimate(frequency, size = 'Small', grass = 'No', city = 'Indianapolis') {
  const form = { elements: {
    service: { value: 'Lawn Mowing' },
    yard_size: { selectedOptions: [{ dataset: { size } }] },
    service_plan: { selectedIndex: 0 },
    city: { value: city },
    overgrown_grass: { value: grass },
    mowing_frequency: { value: frequency },
  }, addEventListener() {} };
  const output = { textContent: '', closest: () => form };
  vm.runInNewContext(script, {
    document: { getElementById: id => id === 'mowing-estimate' ? output : {}, querySelectorAll: selector => selector === '[data-yard-rate]' ? cards : [] },
    window: { location: { search: '' }, addEventListener() {} },
    URLSearchParams,
  });
  return output.textContent;
}

const schedules = ['Weekly', 'Biweekly', 'One-time quote', 'Weekly prepaid (4 cuts)', 'Biweekly prepaid (2 cuts)'];
for (const [size, totals] of Object.entries({Small: [45, 50, 50, 160, 90], Medium: [55, 65, 65, 200, 120], Large: [70, 80, 80, 260, 150]})) {
  test(size + ' starting prices match the published schedule', () => {
    schedules.forEach((schedule, index) => {
      const price = '$' + totals[index] + (size === 'Large' ? '+' : '');
      assert.ok(estimate(schedule, size).includes('starts at ' + price));
    });
  });
}

test('overgrowth applies once and out-of-area fees apply to each visit', () => {
  assert.match(estimate('Weekly prepaid (4 cuts)', 'Small', 'Yes (starting +$35)', 'Other'), /\$235 for 4 cuts/);
  assert.match(estimate('One-time quote', 'Medium', 'Yes (starting +$35)', 'Other'), /\$110\./);
});
test('missing lawn size or schedule does not display a price', () => {
  assert.doesNotMatch(estimate('', 'Small'), /\$\d/);
  assert.doesNotMatch(estimate('Weekly', 'Not sure'), /\$\d/);
});
