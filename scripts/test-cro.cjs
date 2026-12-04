/* Optional Chromium integration checks: npm exec --package playwright, or installed Playwright.
 * Start a local static server first, then run: node scripts/test-cro.cjs
 * Use BASE_URL to run against a deployment. Every Formspree request is intercepted.
 */
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const base = process.env.BASE_URL || 'http://127.0.0.1:8080';
const route = (path) => base + (process.env.BASE_URL ? path : path === '/' ? '/' : path + '.html');
const routes = [
  ['/', '$45'], ['/lawn-mowing-indianapolis', '$45'], ['/one-time-lawn-mowing-indianapolis', '$50'],
  ['/lawn-mowing-speedway', '$45'], ['/lawn-care-indianapolis-in', '$45'],
];
const phone = '+13175142861';
const price = '[data-quote-total]';
const bodyOf = (href) => decodeURIComponent(href.split('body=')[1] || '');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1' });
    await context.addInitScript(() => {
      window.dataLayer = [];
      window.testEventLog = [];
      window.dataLayer.push = function(event) {
        window.testEventLog.push(event);
        sessionStorage.setItem('lastEvent', JSON.stringify(event));
        return Array.prototype.push.call(this, event);
      };
      // Test link telemetry without opening the dialer or Messages.
      document.addEventListener('click', (event) => {
        if (event.target.closest('a[href^="tel:"],a[href^="sms:"]')) event.preventDefault();
      }, true);
    });

    let errorMode = false;
    let payloads = [];
    await context.route('**/*', async (intercept) => {
      const req = intercept.request();
      const target = new URL(req.url());
      if (target.hostname === 'formspree.io') {
        if (req.method() === 'POST') payloads.push(req.postData());
        await intercept.fulfill({ status: errorMode ? 422 : 200, contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*' }, body: '{}' });
      } else if (target.origin === new URL(base).origin && req.method() === 'GET' &&
                 !['.mp3', '.mp4'].some(ext => target.pathname.endsWith(ext))) {
        if (target.pathname === '/thank-you' && !process.env.BASE_URL) {
          await intercept.fulfill({ status: 200, body: 'Thanks for reaching out' });
        } else await intercept.continue();
      } else await intercept.abort();
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    for (const [path, initial] of routes) {
      await page.goto(route(path));
      await page.locator(price).waitFor();
      assert.equal(await page.locator(price).textContent(), initial, path);
      assert.equal(await page.locator('[data-estimator-form]').count(), 1);
      assert.equal(await page.locator('[data-estimator-form]').isVisible(), false);
      assert.equal(await page.locator('a[href="tel:' + phone + '"]').filter({hasText:'Call Now'}).isVisible(), true);
      assert.equal(await page.locator('[aria-live="polite"]').filter({has: page.locator(price)}).count(), 1);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }
    await page.goto(route('/lawn-mowing-indianapolis'));
    const small = page.locator('[name="imm-size"][value=Small]');
    await small.focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('[name="imm-size"][value=Medium]').isChecked(), true);
    assert.equal(await page.evaluate(() => document.activeElement.matches(':focus-visible')), true);
    const addons = (name) => page.locator('label').filter({has:page.locator('[data-quote-addon="' + name + '"]')});
    await addons('overgrowth').click();
    assert.equal(await page.locator(price).textContent(), '$90');
    assert.equal(await page.locator('[data-quote-savings]').textContent(), 'Save $10 per mow');
    await addons('gutters').click();
    assert.equal(await page.locator(price).textContent(), '$90');
    assert.match(await page.locator('[data-quote-lines]').textContent(), /Separate bundle quote/);
    await addons('lightLeaves').click();
    assert.equal(await page.locator(price).textContent(), '$130');
    await addons('lightLeaves').click();
    const sms = page.getByRole('link', { name: 'Text This Estimate' });
    const href = await sms.getAttribute('href');
    assert.ok(href.startsWith('sms:' + phone + '&body='));
    assert.match(bodyOf(href), /Medium Yard, Weekly, Overgrown Grass \(\+\$35\).*not included.*Est: \$90.*My address is: /);
    await sms.click();
    await page.waitForFunction(() => window.testEventLog.some(item => item.event === 'estimator_updated'));
    assert.ok(await page.evaluate(() => window.testEventLog.some(item => item.event === 'estimator_sms_clicked')));

    await page.getByRole('button', { name: 'Lock In This Estimate' }).click();
    const form = page.locator('[data-estimator-form]');
    assert.equal(await form.locator('[name=name]').evaluate(el => el === document.activeElement), true);
    await form.getByLabel('Name', { exact: true }).fill('Test Example');
    await form.getByLabel('Phone', { exact: true }).fill('317-555-0123');
    await form.getByLabel('Street address').fill('10 Mock Lane');
    await form.getByLabel('Preferred timing').selectOption('Flexible');
    await form.getByLabel('Yard or photo note (optional)').fill('Example note, not a real lead');
    const submit = form.getByRole('button', { name: 'Send Estimate Request' });
    await submit.scrollIntoViewIfNeeded();
    const bar = page.getByRole('link', { name: 'Call Now', exact: true });
    assert.ok((await submit.boundingBox()).y + (await submit.boundingBox()).height <= (await bar.boundingBox()).y);
    errorMode = true;
    await submit.click();
    await form.getByRole('alert').waitFor();
    assert.equal(payloads.length, 1, 'no automatic duplicate POST');
    for (const [key, value] of Object.entries({ name: 'Test Example', address: '10 Mock Lane',
      mowing_schedule: 'Weekly', yard_size: 'Medium Yard', gutter_bundle_quote: 'Requested: 1-story cleaning, separate quote',
      estimated_total: '$90', preferred_timing: 'Flexible' })) {
      assert.ok(payloads[0].includes(`name="${key}"\r\n\r\n${value}`), 'masked/mock payload field ' + key);
    }
    assert.equal(await form.locator('[name=name]').inputValue(), 'Test Example');
    errorMode = false;
    await Promise.all([page.waitForURL('**/thank-you'), submit.click()]);
    assert.equal(payloads.length, 2);
    assert.equal(await page.evaluate(() => JSON.parse(sessionStorage.getItem('lastEvent')).event), 'estimator_form_submitted');

    for (const [path, message] of [['/gutter-cleaning', /(?:1|one)-story gutter/i], ['/spring-cleanup', /2027 spring cleanup/i],
                                  ['/reviews', /lawn mowing/i]]) {
      await page.goto(route(path));
      const text = page.getByRole('link', { name: 'Text a Photo', exact: true });
      assert.match(bodyOf(await text.getAttribute('href')), message);
      await page.getByRole('link', { name: 'Call Now', exact: true }).click();
      await text.click();
      assert.deepEqual(await page.evaluate(() => window.testEventLog.map(e => e.event)),
        ['mobile_bar_call_clicked', 'mobile_bar_sms_clicked']);
      await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
      const footer = page.locator('footer').getByRole('link', { name: 'Privacy Policy', exact: true });
      assert.ok((await footer.boundingBox()).y + (await footer.boundingBox()).height < (await text.boundingBox()).y);
    }
    const android = await browser.newPage({ viewport: { width: 767, height: 900 }, userAgent: 'Mozilla/5.0 (Linux; Android 15) Chrome/131 Mobile Safari/537.36' });
    await android.goto(route('/gutter-cleaning'));
    const androidSms = android.getByRole('link', { name: 'Text a Photo', exact: true });
    assert.ok((await androidSms.getAttribute('href')).startsWith('sms:' + phone + '?body='));
    assert.equal(await androidSms.isVisible(), true);
    await android.setViewportSize({ width: 768, height: 900 });
    assert.equal(await androidSms.isVisible(), false);
    assert.deepEqual(errors, []);
    console.log('CRO Chromium smoke test passed (5 estimates, keyboard, SMS, mobile bar, Formspree mocked).');
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
