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
      if (path === here) { a.setAttribute('aria-current', 'page'); }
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
  const {service, yard_size: size, service_plan: plan, city, overgrown_grass: grass, mowing_frequency: frequency} = form.elements;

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

  function updateEstimate() {
    estimate.textContent = '';
    if (service.value !== 'Lawn Mowing') return;
    if (plan.selectedIndex !== 0) {
      estimate.textContent = 'Economy mowing is quoted individually.';
      return;
    }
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

  document.querySelectorAll('[data-yard], [data-economy]').forEach(link => {
    link.addEventListener('click', () => {
      service.value = 'Lawn Mowing';
      plan.selectedIndex = link.hasAttribute('data-economy') ? 1 : 0;
      const choice = Array.from(size.options).find(option => option.dataset.size === link.dataset.yard);
      if (link.dataset.yard && choice) size.value = choice.value;
      updateEstimate();
    });
  });
  form.addEventListener('change', updateEstimate);
  window.addEventListener('pageshow', updateEstimate);
  updateEstimate();
})();
