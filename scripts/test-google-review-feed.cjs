'use strict';
const assert = require('node:assert/strict');
const {normalize} = require('../google-review-feed.js');
const now = Date.parse('2026-12-04T15:00:00Z');
const review = (name, date, stars=5, url='https://www.google.com/maps/reviews/example') =>
  ({author:name,text:'Synthetic test review',postedAt:date,stars,googleUrl:url});
const newest = review('Newest', '2026-12-01');
const data = {
  source:'Google',rating:4.7,totalReviews:20,updatedAt:'2026-12-04T14:00:00Z',
  reviews:[review('Old','2026-09-01'),review('Middle','2026-11-01'),newest,newest,
    review('FourStars','2026-12-03',4),review('Bad Link','2026-12-03',5,'https://example.com/maps'),
    review('Unrelated Google Link','2026-12-03',5,'https://www.google.com/search?q=a'),
    review('Future','2027-01-01'),review('Older','2026-08-01')]
};
const result = normalize(data,now);
assert.deepEqual(result.reviews.map(x=>x.author), ['Newest','Middle','Old']);
assert.equal(result.rating,4.7);
assert.equal(result.totalReviews,20);
assert.equal(normalize({...data,updatedAt:'2026-11-29'},now),null);
assert.equal(normalize({...data,source:'Unverified'},now),null);
assert.equal(normalize({...data,rating:6},now),null);
assert.equal(normalize({source:'Google'},now),null);
console.log('Google review feed presentation: aggregate, freshness, ordering, dedup and safety checks passed.');
