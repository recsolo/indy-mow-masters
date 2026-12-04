/* Optional same-origin presentation adapter. No remote fetch until configured
 * with a provider approved to publish the original Google review content. */
(function () {
  'use strict';
  const maxAge = 72 * 60 * 60 * 1000;

  function normalize(payload, current) {
    if (!payload || payload.source !== 'Google' || !Number.isFinite(payload.rating) ||
        payload.rating < 1 || payload.rating > 5 || !Number.isSafeInteger(payload.totalReviews) ||
        payload.totalReviews < 1 || !Array.isArray(payload.reviews)) return null;
    const asOf = Date.parse(payload.updatedAt);
    if (!Number.isFinite(asOf) || asOf > current + 300000 || current - asOf > maxAge) return null;
    const content = (value, limit) => typeof value === 'string' && value.trim().length <= limit ? value.trim() : '';
    const googleLink = (value) => {
      try {
        const u = new URL(value);
        return u.protocol === 'https:' && !u.username && !u.password && !u.port &&
          ['www.google.com', 'maps.google.com', 'maps.app.goo.gl', 'g.page'].includes(u.hostname) &&
          (u.hostname !== 'www.google.com' || u.pathname.startsWith('/maps/')) ? u.href : '';
      } catch (_) { return ''; }
    };
    const candidates = payload.reviews.slice(0, 200).flatMap((review) => {
      if (!review || review.stars !== 5) return [];
      const date = Date.parse(review.postedAt);
      const text = content(review.text, 2500);
      const author = content(review.author, 120);
      const link = googleLink(review.googleUrl);
      if (!Number.isFinite(date) || date > current + 300000 || !text || !author || !link) return [];
      return [{ date, text, author, link }];
    }).sort((a, b) => b.date - a.date);
    const seen = new Set();
    const reviews = candidates.filter(({author, text}) => {
      const key = JSON.stringify([author, text]);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 3);
    return { rating: payload.rating, totalReviews: payload.totalReviews, asOf, reviews };
  }

  if (typeof module !== 'undefined' && module.exports) { module.exports = { normalize }; return; }

  const host = document.querySelector('[data-google-review-feed]');
  const enabled = host && host.getAttribute('data-feed-path') === '/reviews-feed.json';
  const checked = document.querySelector('[data-google-rating-date]');
  const overall = document.querySelector('[data-google-rating-value]');
  const stars = document.querySelector('[data-google-rating-stars]');
  if (checked && overall && stars && Date.now() - Date.parse(checked.getAttribute('datetime')) > 45 * 86400000) {
    overall.textContent = 'Read Google Reviews';
    checked.hidden = true;
    stars.textContent = '';
  }
  if (!enabled || !checked || !overall || !stars) return;
  const published = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'America/Indiana/Indianapolis' });
  const element = (tag, value) => {
    const result = document.createElement(tag);
    result.textContent = value;
    return result;
  };
  fetch('/reviews-feed.json', {
    credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(4000)
  }).then((response) => {
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return null;
    return response.json();
  }).then((payload) => {
    const data = normalize(payload, Date.now());
    if (!data) return;
    overall.textContent = `${data.rating.toFixed(1)} on Google · ${data.totalReviews} ${data.totalReviews === 1 ? 'review' : 'reviews'}`;
    checked.textContent = 'Updated ' + published.format(data.asOf);
    checked.dateTime = new Date(data.asOf).toISOString();
    checked.hidden = false;
    stars.textContent = '★';
    if (!data.reviews.length) return;
    const cards = document.createDocumentFragment();
    data.reviews.forEach((review) => {
      const item = document.createElement('figure');
      item.className = 'lx-card lx-review';
      const rating = element('div', '★★★★★');
      rating.className = 'lx-review__stars';
      rating.setAttribute('aria-label', '5 out of 5 stars');
      const attribution = element('figcaption', review.author + ' · ' + published.format(review.date) + ' · ');
      const link = element('a', 'Read on Google');
      link.href = review.link;
      attribution.append(link);
      item.append(rating, element('blockquote', review.text), attribution);
      cards.append(item);
    });
    host.replaceChildren(cards);
    host.hidden = false;
    document.querySelector('[data-google-feed-heading]').hidden = false;
  }).catch(() => { /* A timeout, stale response, or outage leaves the dated rating and Google link. */ });
})();
