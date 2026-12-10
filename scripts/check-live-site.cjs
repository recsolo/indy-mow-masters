const assert = require('node:assert/strict');

const origin = 'https://www.indymowmasters.com';

async function check(route, expectedStatus = 200, method = 'GET') {
  const response = await fetch(origin + route, {
    method, redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  assert.equal(response.status, expectedStatus, route);
  return response;
}

async function main() {
  const homepage = await (await check('/')).text();
  assert.match(homepage, /href="\/account\.html"/);
  assert.match(homepage, /id="mowing-estimate"/);
  assert.match(homepage, /data-weekly="45"/);
  assert.match(homepage, /\/rook-welcome\.mp4/);
  assert.match(homepage, /src="\/site-media\.js"/);
  const portal = await (await check('/account.html')).text();
  assert.match(portal, /id="auth-form"/);
  const account = await check('/api/account', 401);
  assert.match(account.headers.get('cache-control') || '', /no-store/);
  assert.equal((await account.json()).error, 'Please sign in');

  const leaf = await (await check('/leaf-cleanup')).text();
  for (const price of ['$59', '$119', '$189']) assert.ok(leaf.includes(price), `Leaf cleanup shows ${price}`);

  for (const [asset, type] of [['/rook-welcome.mp4', /^video\/mp4\b/], ['/rook/site-theme.mp3', /^audio\/mpeg\b/]]) {
    const media = await check(asset, 200, 'HEAD');
    assert.match(media.headers.get('content-type') || '', type, asset);
  }
  console.log('Live pricing, quotes, signed-out portal, video, and music checks passed.');
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
