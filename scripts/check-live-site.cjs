const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');

const origin = 'https://www.indymowmasters.com';

async function check(route, expectedStatus = 200, method = 'GET') {
  const response = await fetch(origin + route, {
    method, redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  assert.equal(response.status, expectedStatus, route);
  return response;
}

async function waitForRelease(commit) {
  if (!commit) return;
  assert.match(commit, /^[a-f0-9]{40}$/);
  for (let attempt = 0; attempt < 20; attempt++) {
    const url = new URL('/site-version.txt', origin);
    url.searchParams.set('release', commit + '-' + attempt);
    const response = await fetch(url, {redirect: 'error', signal: AbortSignal.timeout(5000)}).catch(() => null);
    if (response?.ok && (await response.text()).trim() === commit) return;
    if (attempt < 19) await new Promise(resolve => setTimeout(resolve, 5000));
  }
  throw new Error('The expected commit did not reach the production domain');
}

async function main() {
  await waitForRelease(process.env.SITE_EXPECTED_SHA);
  const homepage = await (await check('/')).text();
  const gutter = await (await check('/gutter-cleaning')).text();
  for (const file of ['luxe.css', 'site-media.css']) {
    const links = [...homepage.matchAll(/<link\b[^>]*\bhref="(\/[^"]+)"[^>]*>/g)].map(match => match[1]);
    const asset = links.find(href => href.startsWith(`/${file}?v=`));
    assert.ok(asset, `Homepage links to a versioned ${file}`);
    assert.ok(gutter.includes(`href="${asset}"`), `Gutter page uses the same ${file}`);
    const stylesheet = await check(asset);
    assert.match(stylesheet.headers.get('content-type') || '', /^text\/css\b/, `${asset}: CSS MIME type`);
    const hash = createHash('sha256').update(Buffer.from(await stylesheet.arrayBuffer())).digest('hex').slice(0, 12);
    assert.equal(asset, `/${file}?v=${hash}`, `${file}: public CSS matches its URL fingerprint`);
  }
  assert.match(homepage, /href="\/account\.html"/);
  assert.match(homepage, /id="mowing-estimate"/);
  assert.match(homepage, /data-weekly="45"/);
  assert.match(homepage, /\/rook-welcome\.mp4/);
  for (const file of ['luxe.js', 'site-media.js']) {
    const asset = [...homepage.matchAll(/src="(\/[^"]+)"/g)].map(m => m[1]).find(src => src.startsWith('/' + file + '?v='));
    assert.ok(asset, file + ' is versioned');
    const script = await check(asset);
    const hash = createHash('sha256').update(Buffer.from(await script.arrayBuffer())).digest('hex').slice(0, 12);
    assert.equal(asset, '/' + file + '?v=' + hash);
  }
  const portal = await (await check('/account.html')).text();
  assert.match(portal, /<section id="owner-panel" class="wide-section" hidden>[\s\S]*?href="https:\/\/app\.squareup\.com\/dashboard" target="_blank" rel="noopener noreferrer"/, 'Owner payment links use the official Square Dashboard');
  assert.doesNotMatch(portal, /href="\/owner-square\.html"/, 'Removed stale owner payment-link route');
  assert.match(portal, /id="auth-form"/);
  const account = await check('/api/account', 401);
  assert.match(account.headers.get('cache-control') || '', /no-store/);
  assert.equal((await account.json()).error, 'Please sign in');

  const leaf = await (await check('/leaf-cleanup')).text();
  for (const price of ['$59', '$119', '$189']) assert.ok(leaf.includes(price), `Leaf cleanup shows ${price}`);

  const prices = await (await check('/lawn-care-prices-indianapolis')).text();
  for (const price of ['$45', '$59', '$119']) assert.ok(prices.includes(price), `Prices page shows ${price}`);
  const merged = await fetch(origin + '/lawn-care-indianapolis-in', {redirect: 'manual', signal: AbortSignal.timeout(15000)});
  assert.equal(merged.status, 308, 'Old services page redirects permanently');
  assert.equal(new URL(merged.headers.get('location'), origin).href, origin + '/', 'Old services page redirects home');

  const rental = await (await check('/rental-listing-cleanup-indianapolis')).text();
  assert.match(rental, /data-service-quote-form/);
  assert.match(rental, /rel="canonical" href="https:\/\/www\.indymowmasters\.com\/rental-listing-cleanup-indianapolis"/);
  assert.match(await (await check('/ads.txt')).text(), /^google\.com, pub-5762126146085725, DIRECT, f08c47fec0942fa0$/m);
  for (const route of ['/', '/?source=smoke']) {
    const apexHome = await fetch('https://indymowmasters.com' + route, {redirect:'manual', signal:AbortSignal.timeout(15000)});
    assert.equal(apexHome.status, 301, 'Apex homepage redirects to the canonical www host');
    assert.equal(apexHome.headers.get('location'), origin + route);
  }
  const apex = await fetch('https://indymowmasters.com/lawn-mowing-indianapolis?source=smoke', {redirect:'manual', signal:AbortSignal.timeout(15000)});
  assert.equal(apex.status, 301, 'Apex redirects to the canonical www host');
  assert.equal(apex.headers.get('location'), origin + '/lawn-mowing-indianapolis?source=smoke');
  const legacy = await fetch(origin + '/lawn-mowing-indianapolis.html', {redirect:'manual', signal:AbortSignal.timeout(15000)});
  assert.equal(legacy.status, 301, 'Legacy HTML URL redirects');
  assert.equal(new URL(legacy.headers.get('location'), origin).href, origin + '/lawn-mowing-indianapolis');

  for (const [asset, type] of [['/rook-welcome.mp4', /^video\/mp4\b/], ['/rook/site-theme.mp3', /^audio\/mpeg\b/]]) {
    const media = await check(asset, 200, 'HEAD');
    assert.match(media.headers.get('content-type') || '', type, asset);
  }
  console.log('Live stylesheets, pricing, quotes, signed-out portal, video, and music checks passed.');
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
