'use strict';
// Prices shown are estimates only; the owner confirms material suitability,
// quantity, route, availability and the written quote before sending payment instructions.
function estimateSalt(bags, material) {
  if (material !== 'Standard rock salt' || !/^(?:[1-9]|10)$/.test(String(bags))) return null;
  const totalCents = 5900 + (Number(bags) - 1) * 3000;
  return { totalCents, depositCents: totalCents / 2, balanceCents: totalCents / 2 };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { estimateSalt };
if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', () => {
  const quantity = document.getElementById('salt-bags');
  const material = document.getElementById('salt-material');
  const output = document.getElementById('salt-estimate');
  if (!quantity || !material || !output) return;
  const dollars = cents => new Intl.NumberFormat('en-US', { style:'currency', currency:'USD' }).format(cents / 100);
  const update = () => {
    const estimate = estimateSalt(quantity.value, material.value);
    output.textContent = estimate
      ? `Estimated total ${dollars(estimate.totalCents)} · Deposit ${dollars(estimate.depositCents)} · Balance ${dollars(estimate.balanceCents)}. Final quote confirmed before payment.`
      : quantity.value ? 'We will confirm a custom quote before requesting any deposit.' : 'Select a bag quantity to see the estimated total and deposit.';
  };
  quantity.addEventListener('change', update);
  material.addEventListener('change', update);
  update();
});
