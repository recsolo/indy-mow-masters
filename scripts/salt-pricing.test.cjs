const assert = require('node:assert/strict');
const test = require('node:test');
const { estimateSalt } = require('../salt-spreading.js');
test('approved standard rates and 50% split', () => {
  for (let n=1;n<=10;n++) {
    const expected = 5900+(n-1)*3000;
    assert.deepEqual(estimateSalt(String(n),'Standard rock salt'),{totalCents:expected, depositCents:expected/2,balanceCents:expected/2});
  }
});
test('unconfirmed quantity or material is quote-only', () => {
  for (const n of ['',0,-1,1.5,11,'Not sure','More than 10','2e0','03','Infinity']) assert.equal(estimateSalt(n,'Standard rock salt'),null);
  for (const material of ['Alternative ice melt','Help me choose','']) assert.equal(estimateSalt('3',material),null);
});
