const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {execFileSync} = require('node:child_process');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const pages = [
  'index.html',
  'leaf-cleanup.html',
  'house-of-the-month.html',
  'gutter-cleaning.html',
  'mulch-installation-indianapolis.html',
  'lawn-mowing-brownsburg.html',
  'spring-cleanup.html',
  'lawn-mowing-indianapolis.html',
  'one-time-lawn-mowing-indianapolis.html',
  'overgrown-lawn-mowing-indianapolis.html',
  'lawn-mowing-avon.html',
  'lawn-mowing-plainfield.html',
  'lawn-mowing-speedway.html',
  'yard-cleanup-indianapolis.html',
  'rental-listing-cleanup-indianapolis.html',
  'weed-pulling-indianapolis.html',
  'drainage-cleanup-indianapolis.html',
  'lawn-care-tips-indianapolis-in.html',
  'best-grass-height-indianapolis-in.html',
  'weed-control-tips-indianapolis-in.html',
  'lawn-care-products.html',
  'reviews.html',
  'subcontractors-2027.html',
  'goldknock-coming-soon.html',
];

if (process.env.VERCEL_ENV === 'production') {
  assert.equal(process.env.VERCEL_GIT_COMMIT_REF, 'master', 'Only a Git deployment from master can go to production');
}

// Verify every public search landing page, including pages outside the legacy checklist.
const titles = new Set();
const descriptions = new Set();
const routes = [...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)];
assert.ok(routes.length >= 25, 'Sitemap retains all published pages');
for (const [, url] of routes) {
  const slug = new URL(url).pathname.slice(1) || 'index';
  const html = read(slug + '.html');
  assert.ok(html.includes('rel="canonical" href="' + url + '"'), slug + ': canonical');
  assert.equal((html.match(/<h1[\s>]/gi) || []).length, 1, slug + ': one H1');
  const title = html.match(/<title>(.+?)<\/title>/)?.[1];
  const description = html.match(/<meta name="description" content="([^"]+)"/)?.[1];
  assert.ok(title && !titles.has(title), slug + ': unique title');
  assert.ok(description && !descriptions.has(description), slug + ': unique description');
  titles.add(title);
  descriptions.add(description);
  const schemas = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.ok(schemas.length, slug + ': structured data');
  schemas.forEach(([, json]) => JSON.parse(json));
  const bar = html.match(/<div class="lx-sticky[^>]*>([\s\S]*?)<\/div>/)?.[1];
  assert.ok(bar?.includes('href="/account.html"'), slug + ': sticky sign-in');
}
console.log('Checked ' + routes.length + ' sitemap pages.');

const homepage = read('index.html');
assert.match(homepage, /<section id="faq"[^>]*>[\s\S]*?<\/section>\s*<section class="rook-promo"[^>]*>[\s\S]*?<source src="\/rook-welcome\.mp4/, 'Keep Rook on the homepage, at the bottom below the FAQ');
assert.match(homepage, /href="\/account\.html"/, 'Homepage links to client sign-in');
assert.match(homepage, /id="mowing-estimate"/, 'Homepage includes the quote estimator');
assert.match(homepage, /data-service-quote-form/, 'Homepage includes the quote form');
assert.match(read('leaf-cleanup.html'), /Mow-over from \$59 · Bag &amp; leave from \$119 · Full haul-away from \$189/);
assert.match(read('mulch-installation-indianapolis.html'), /Mulch is quoted by/);
assert.match(read('ads.txt'), /^google\.com, pub-5762126146085725, DIRECT, f08c47fec0942fa0$/m, 'AdSense verification record is retained');
assert.match(read('sitemap.xml'), /https:\/\/www\.indymowmasters\.com\/rental-listing-cleanup-indianapolis/);
assert.match(read('rental-listing-cleanup-indianapolis.html'), /data-service-quote-form/);
const snowRoute = '/snow-removal-indianapolis';
const snow = read('snow-removal-indianapolis.html');
assert.ok(homepage.includes('href="' + snowRoute + '"'), 'Homepage links to snow removal');
assert.ok(routes.some(([, url]) => new URL(url).pathname === snowRoute), 'Snow removal is in the sitemap');
assert.ok(JSON.parse(read('vercel.json')).rewrites.some(({source, destination}) =>
  source === snowRoute && destination === snowRoute + '.html'), 'Clean snow URL routes to the page');
for (const rate of ['$69', '$95', '$135', '+$25', '+$35', '+50%', '$120']) {
  assert.ok(snow.includes(rate), 'Snow removal includes ' + rate);
}
assert.match(snow, /Short one-car driveway[\s\S]*?\$69 per visit/);
assert.match(snow, /Standard two-car driveway[\s\S]*?\$95 per visit/);
assert.match(snow, /Large or long driveway[\s\S]*?\$135 per visit/);
assert.match(snow, /Front walk and a few steps: \+\$25/);
assert.match(snow, /Driveway ice melt: from \+\$35/);
assert.match(snow, /starts at \$120 for up to 4 inches/);
assert.doesNotMatch(snow, /\$(?:55|75|110)\b/);
assert.match(homepage, /Snow removal from \$69/);
assert.match(homepage, /Standard two-car driveways from \$95 per visit/);
assert.match(homepage, /Driveways from \$69/);
assert.match(read('lawn-care-prices-indianapolis.html'), /<span>Snow removal<\/span><strong>\$69<\/strong>/);
assert.match(snow, /href="sms:\+13175142861\?body=/, 'Snow removal links to the business text number');
assert.match(snow, /href="tel:\+13175142861"/, 'Snow removal links to the business phone');
const saltRoute = '/salt-spreading-indianapolis';
const salt = read('salt-spreading-indianapolis.html');
for (const page of ['index.html', 'snow-removal-indianapolis.html', 'lawn-care-prices-indianapolis.html']) {
  assert.ok(read(page).includes('href="' + saltRoute + '"'), page + ' links to standalone salt spreading');
}
assert.ok(routes.some(([, url]) => new URL(url).pathname === saltRoute), 'Salt spreading is in sitemap');
assert.ok(JSON.parse(read('vercel.json')).rewrites.some(({source, destination}) => source === saltRoute && destination === saltRoute + '.html'), 'Salt clean URL route');
assert.match(salt, /name="requested_bags" required/);
assert.match(salt, /name="areas_to_treat" required/);
assert.match(salt, /data-service-quote-form action="https:\/\/formspree\.io\/f\/xpqbpwny"/);
assert.match(salt, /50% deposit/);
assert.match(salt, /remaining 50% is due after/);
assert.match(salt, /No payment is collected here/);
assert.match(salt, /href="tel:\+13175142861"/);
const snowCitySlugs = ['indianapolis', 'speedway', 'avon', 'brownsburg', 'plainfield'];
assert.match(snow, /id="snow-service-areas"/, 'Snow page includes a service-area section');
assert.ok(homepage.includes('href="' + snowRoute + '#snow-service-areas"'), 'Homepage areas link to snow coverage');
assert.ok(!fs.existsSync(path.join(root, 'lawn-care-indianapolis-in.html')), 'Lawn care services page is merged into the homepage');
assert.ok(JSON.parse(read('vercel.json')).redirects.some(({source, destination, permanent}) =>
  source === '/lawn-care-indianapolis-in' && destination === '/' && permanent), 'Old lawn care services URL redirects to the homepage');
const prices = read('lawn-care-prices-indianapolis.html');
for (const rate of ['$45', '$50', '$55', '$65', '$70+', '$80+', '$160', '$90', '$200', '$120', '$260+', '$150+', '$59', '$69', '$89', '$119', '$159', '$219', '$189', '$269', '$349', '+$35', '+$10']) {
  assert.ok(prices.includes(rate), 'Prices page includes ' + rate);
}
for (const page of ['index.html', 'lawn-mowing-indianapolis.html', 'leaf-cleanup.html']) {
  assert.ok(read(page).includes('href="/lawn-care-prices-indianapolis"'), page + ' links to the prices page');
}
assert.match(read('leaf-cleanup.html'), /<div class="pc-amt"><sup>\$<\/sup>119<\/div>/, 'Leaf hero card shows the $119 bag and leave price');
for (const file of fs.readdirSync(root).filter(name => name.endsWith('.html'))) {
  assert.doesNotMatch(read(file), /Economy Plan|Money Saver/, file + ': Economy Plan is retired');
}
for (const city of snowCitySlugs) {
  const route = '/lawn-mowing-' + city;
  const cityPage = read(route.slice(1) + '.html');
  assert.match(cityPage, /id="snow-removal"/, route + ': seasonal snow section');
  assert.ok(cityPage.includes('href="' + snowRoute + '#snow-pricing"'), route + ': snow pricing link');
  assert.ok(snow.includes('href="' + route + '#snow-removal"'), route + ': link back from the snow area section');
}
const snowCoverage = snow.split('id="snow-service-areas"')[1].split('</section>')[0];
for (const city of ['Indianapolis', 'Speedway', 'Avon', 'Brownsburg', 'Plainfield', 'Whitestown', 'Zionsville', 'Carmel', 'Fishers', 'Meridian Hills']) {
  assert.ok(snowCoverage.includes(city), 'Snow coverage names ' + city);
}
const accountPage = read('account.html');
assert.match(accountPage, /<section id="owner-panel" class="wide-section" hidden>[\s\S]*?href="https:\/\/app\.squareup\.com\/dashboard" target="_blank" rel="noopener noreferrer"/, 'Owner payment links use the official Square Dashboard');
assert.doesNotMatch(accountPage, /href="\/owner-square\.html"/, 'Removed stale owner payment-link route');
assert.match(accountPage, /<form method="post" id="auth-form"/);
assert.match(accountPage, /<form method="post" id="verify-form"/);
assert.match(accountPage, /id="forgot"/);
assert.match(accountPage, /src="\/account\.js"/);
for (const file of ['account.js', 'account.css', 'api/account.js', 'api/payment-methods.js', 'lib/accounts.js', 'site-media.js', 'site-media.css']) {
  assert.ok(fs.statSync(path.join(root, file)).size > 0, `${file} is present`);
}

function verifyAsset(asset, page) {
  const filename = path.join(root, asset);
  const fd = fs.openSync(filename, 'r');
  try {
    const header = Buffer.alloc(64);
    const length = fs.readSync(fd, header, 0, header.length, 0);
    assert.ok(length > 0, `${page}: ${asset} is empty`);
    assert.doesNotMatch(header.toString('ascii'), /^version https:\/\/git-lfs\.github\.com/, `${page}: ${asset} is only a Git LFS pointer`);
    if (asset.endsWith('.mp4')) assert.equal(header.toString('ascii', 4, 8), 'ftyp', `${page}: ${asset} is an MP4`);
  } finally {
    fs.closeSync(fd);
  }
}

const music = read('site-media.js').match(/new Audio\("\/([^"?]+)(?:\?[^"]*)?"\)/);
assert.equal(music?.[1], 'rook/site-theme.mp3', 'Site music points to the Rook soundtrack');
verifyAsset(music[1], 'site-media.js');
verifyAsset('rook/rook-portrait.webp', 'site-media.js');
for (const page of pages) {
  const html = read(page);
  if (page !== 'goldknock-coming-soon.html') {
    assert.match(html, /<link\b[^>]*\bhref="\/luxe\.css(?:\?[^"\s]*)?"[^>]*>/, `${page}: main stylesheet is connected`);
  }
  assert.match(html, /src="\/site-media\.js"/, `${page}: site music is connected`);
  assert.match(html, /href="\/site-media\.css"/, `${page}: media styles are connected`);
  const video = html.match(/<section class="rook-promo"[\s\S]*?<\/section>/)?.[0];
  assert.ok(video, `${page}: Rook video is present`);
  const media = [...video.matchAll(/(?:src|poster)="\/([^"?]+)(?:\?[^"]*)?"/g)].map(match => match[1]);
  assert.ok(media.some(asset => asset.endsWith('.mp4')), `${page}: video source is present`);
  media.forEach(asset => verifyAsset(asset, page));
}

execFileSync(process.execPath, ['--test', 'scripts/pricing.test.cjs', 'scripts/salt-pricing.test.cjs'], {cwd: root, stdio: 'inherit'});
console.log('Checked release branch, client sign-in, approved pricing, quote form, and Rook media.');

if (process.argv.includes('--stage-public')) {
  const output = path.join(root, 'public');
  fs.mkdirSync(output, {recursive: true});
  const scripts = Object.fromEntries(['luxe.js', 'site-media.js'].map(file => [
    file, createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex').slice(0, 12),
  ]));
  const stylesheetVersions = Object.fromEntries(['luxe.css', 'site-media.css'].map(file => [
    file, createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex').slice(0, 12),
  ]));
  if (process.env.VERCEL_GIT_COMMIT_SHA) {
    fs.writeFileSync(path.join(output, 'site-version.txt'), process.env.VERCEL_GIT_COMMIT_SHA + '\n');
  }
  for (const file of fs.readdirSync(root, {withFileTypes: true})) {
    if (!file.isFile() || !/\.(?:html|css|js|svg|png|webp|mp4|vcf|txt|xml)$/i.test(file.name)) continue;
    if (file.name.endsWith('.html')) {
      const html = read(file.name)
        .replace(/src="\/(luxe\.js|site-media\.js)"/g, (_, file) => `src="/${file}?v=${scripts[file]}"`)
        .replace(/(<link\b[^>]*\bhref="\/)(luxe\.css|site-media\.css)(?:\?[^"\s]*)?(")/g,
          (_, start, asset, end) => `${start}${asset}?v=${stylesheetVersions[asset]}${end}`);
      if (pages.includes(file.name)) {
        for (const [asset, version] of Object.entries(stylesheetVersions)) {
          if (file.name === 'goldknock-coming-soon.html' && asset === 'luxe.css') continue;
          assert.ok(html.includes(`href="/${asset}?v=${version}"`), `${file.name}: ${asset} is versioned`);
        }
      }
      fs.writeFileSync(path.join(output, file.name), html);
      continue;
    }
    fs.copyFileSync(path.join(root, file.name), path.join(output, file.name));
  }
  fs.cpSync(path.join(root, 'rook'), path.join(output, 'rook'), {recursive: true});
}
