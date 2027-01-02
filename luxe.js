/* Indy Mow Masters — shared UI behaviour (nav, reveal, 3D tilt, year).
   Everything here is progressive enhancement: the site works without it. */
(function () {
  var root = document.documentElement;
  root.classList.add('lx-js');

  function ready(fn) {
    if (document.readyState !== 'loading') { fn(); }
    else { document.addEventListener('DOMContentLoaded', fn); }
  }

  ready(function () {
    /* footer year */
    document.querySelectorAll('#yr, [data-year]').forEach(function (el) {
      el.textContent = new Date().getFullYear();
    });

    /* mobile menu */
    var burger = document.querySelector('.lx-burger');
    var nav = document.getElementById('lx-nav');
    if (burger && nav) {
      var setOpen = function (open) {
        nav.classList.toggle('is-open', open);
        burger.setAttribute('aria-expanded', open ? 'true' : 'false');
      };
      burger.addEventListener('click', function () {
        setOpen(burger.getAttribute('aria-expanded') !== 'true');
      });
      nav.addEventListener('click', function (e) {
        if (e.target.closest('a')) { setOpen(false); }
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') { setOpen(false); }
      });
    }

    /* mark the current page in the nav */
    var here = location.pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/';
    document.querySelectorAll('.lx-nav a').forEach(function (a) {
      var path = a.getAttribute('href').split('#')[0].replace(/\/$/, '') || '/';
      if (path === here && !a.hash) { a.setAttribute('aria-current', 'page'); }
    });

    document.querySelectorAll('.browse-cards').forEach(function (controls) {
      var strip = controls.nextElementSibling;
      var buttons = controls.querySelectorAll('button');
      buttons.forEach(function (button, i) {
        button.addEventListener('click', function () {
          strip.scrollLeft = strip.children[i].getBoundingClientRect().left - strip.children[0].getBoundingClientRect().left;
        });
      });
      function markSelection() {
        var start = strip.getBoundingClientRect().left;
        var index = Array.from(strip.children).findIndex(function (card) {
          return card.getBoundingClientRect().right > start + strip.clientWidth / 2;
        });
        buttons.forEach(function (button, i) { button.setAttribute('aria-pressed', String(index === i)); });
      }
      strip.addEventListener('scroll', markSelection, {passive:true});
      window.addEventListener('resize', markSelection);
      requestAnimationFrame(markSelection);
    });

    var tier = document.getElementById('tier');
    if (tier) document.querySelectorAll('[data-leaf-tier]').forEach(function (link) {
      link.addEventListener('click', function () {
        tier.selectedIndex = Number(link.dataset.leafTier);
      });
    });

    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    /* scroll reveal */
    var revealEls = document.querySelectorAll('.lx-reveal');
    if (reduce || !('IntersectionObserver' in window)) {
      revealEls.forEach(function (el) { el.classList.add('is-in'); });
    } else {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-in');
            io.unobserve(entry.target);
          }
        });
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
      revealEls.forEach(function (el) { io.observe(el); });
    }

    /* pointer tilt — fine pointers only, never on touch */
    var fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (fine && !reduce) {
      document.querySelectorAll('[data-tilt]').forEach(function (el) {
        var max = parseFloat(el.getAttribute('data-tilt')) || 5;
        var frame = 0;
        el.addEventListener('pointermove', function (e) {
          var r = el.getBoundingClientRect();
          var px = (e.clientX - r.left) / r.width;
          var py = (e.clientY - r.top) / r.height;
          cancelAnimationFrame(frame);
          frame = requestAnimationFrame(function () {
            el.style.setProperty('--ry', ((px - 0.5) * 2 * max).toFixed(2) + 'deg');
            el.style.setProperty('--rx', ((0.5 - py) * 2 * max).toFixed(2) + 'deg');
            el.style.setProperty('--gx', (px * 100).toFixed(1) + '%');
            el.style.setProperty('--gy', (py * 100).toFixed(1) + '%');
          });
        });
        el.addEventListener('pointerleave', function () {
          cancelAnimationFrame(frame);
          ['--rx', '--ry', '--gx', '--gy'].forEach(function (p) { el.style.removeProperty(p); });
        });
      });
    }
  });
})();

/* Carry a selected mowing package into the quote and preview published rates. */
(function () {
  const estimate = document.getElementById('mowing-estimate');
  if (!estimate) return;
  const form = estimate.closest('form');
  const {service, yard_size: size, city, overgrown_grass: grass, mowing_frequency: frequency} = form.elements;

  // The visible rate cards also supply the estimator's schedule and package rates.
  const rateCards = new Map(Array.from(document.querySelectorAll('[data-yard-rate]'),
    ({dataset}) => [dataset.yardRate, dataset]));
  const schedules = {
    'Weekly': ['weekly', null],
    'Biweekly': ['alternate', null],
    'Weekly prepaid (4 cuts)': ['weekly', 'weeklyCuts'],
    'Biweekly prepaid (2 cuts)': ['alternate', 'alternateCuts'],
    'One-time quote': ['single', null],
  };

  const questions = {
    'Gutter Cleaning': ['One-story homes only. Pricing starts at $99.', 'Approximate gutter length, if known'],
    'Leaf Cleanup': ['Choose how you want the leaves handled.', 'Mulch, bag and leave, or haul away'],
    'Mulch Installation': ['We price mulch by bed size.', 'Number of beds and approximate dimensions'],
    'Yard Cleanup': ['What needs to be cleared?', 'Branches, debris or overgrown beds'],
    'Weed Pulling': ['Where are weeds growing?', 'Beds, fence lines or walkways'],
    'Driveway Power Washing': ['Tell us about the driveway.', 'Approximate size and surface'],
    'Snow Removal': ['Driveway clearing from $69. We confirm route, conditions and exact price before booking.', 'Driveway size, snow depth, front walk/steps, ice melt'],
    'Salt delivery and spreading': ['Standalone standard 50-lb salt from $59 first bag, $30 each additional. We confirm amount, materials and exact price.', 'Bag quantity or not sure, driveway/walkway/steps'],
    'Several services / other': ['What would you like included?', 'List services or describe your project']
  };
  const mowing = document.getElementById('mowing-fields');
  const note = document.getElementById('job-note');
  const answers = new Map();
  let previous;
  function updateQuestions() {
    const active = service.value === 'Lawn Mowing';
    mowing.hidden = !active;
    for (const field of [size, grass, frequency]) field.disabled = !active;
    size.required = active;
    if (previous !== service.value) {
      answers.set(previous, note.value);
      previous = service.value;
      note.value = answers.get(previous) || '';
    }
    const question = questions[service.value];
    document.getElementById('service-help').textContent = question?.[0] || '';
    note.placeholder = question?.[1] || '';
    document.getElementById('job-details').hidden = note.disabled = !question;
  }

  function updateEstimate() {
    updateQuestions();
    estimate.textContent = '';
    if (service.value !== 'Lawn Mowing') return;
    const rates = rateCards.get(size.selectedOptions[0]?.dataset.size);
    const schedule = schedules[frequency.value];
    if (!rates || !schedule) {
      estimate.textContent = 'Choose a lawn size and mowing schedule to see a starting estimate.';
      return;
    }

    const [rate, packageSize] = schedule;
    const count = packageSize ? Number(rates[packageSize]) : 1;
    const discount = packageSize ? Number(rates.prepayDiscount) : 0;
    const travel = city.value.startsWith('Other') ? 10 : 0;
    const overgrowth = grass.value.startsWith('Yes') ? 35 : 0;
    const perVisit = Number(rates[rate]) + travel - discount;
    const total = perVisit * count + overgrowth;
    const suffix = rates.yardRate === 'Large' ? '+' : '';

    estimate.textContent = packageSize
      ? 'Estimated prepaid package starts at $' + total + suffix + ' for ' + count + ' cuts ($' + discount * count + ' savings).'
      : 'Estimated ' + (rate === 'single' ? 'one-time cut' : 'visit') + ' starts at $' + (perVisit + overgrowth) + suffix + '.';
    if (travel) estimate.textContent += ' Includes $10 per visit if your address is serviceable.';
    if (overgrowth) estimate.textContent += ' Includes a starting $35 overgrowth surcharge for one visit.';
    if (grass.value === 'Not sure') estimate.textContent += ' Overgrowth may add $35 or more.';
    estimate.textContent += ' We confirm your price before mowing.';
  }

  const params = new URLSearchParams(window.location.search);
  for (const [field, key] of [[service, 'service'], [city, 'city'], [frequency, 'frequency']]) {
    const value = params.get(key);
    if (value && Array.from(field.options).some(option => option.value === value)) field.value = value;
  }

  if (params.get('overgrown') === 'yes' && service.value === 'Lawn Mowing') grass.selectedIndex = 1;
  document.querySelectorAll('[data-yard]').forEach(link => {
    link.addEventListener('click', () => {
      service.value = 'Lawn Mowing';
      const choice = Array.from(size.options).find(option => option.dataset.size === link.dataset.yard);
      if (link.dataset.yard && choice) size.value = choice.value;
      updateEstimate();
    });
  });
  document.querySelectorAll('[data-request]').forEach(link => {
    link.addEventListener('click', () => {
      service.value = link.dataset.request;
      updateEstimate();
    });
  });
  form.addEventListener('change', updateEstimate);
  window.addEventListener('pageshow', updateEstimate);
  updateEstimate();
})();
