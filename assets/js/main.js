/* Criador Creative Studio — site behaviour (vanilla JS, no dependencies).
 * Each feature looks for its own elements and does nothing on pages without them. */
(function () {
  'use strict';

  var isTouch = window.matchMedia('(pointer: coarse)').matches;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /* ── Preloader ─────────────────────────────────────────────────────────── */
  function initPreloader() {
    var el = $('#preloader');
    if (!el) return;
    var words = ['Branding.'];
    try { words = JSON.parse(el.getAttribute('data-words')) || words; } catch (e) { /* keep default */ }
    if (!words.length) words = [''];
    var wordEl = $('#preloader-word');
    var bar = $('#preloader-bar');
    var count = $('#preloader-count');
    var progress = 0;
    var wordIndex = 0;
    document.body.style.overflow = 'hidden';

    var wordTimer = setInterval(function () {
      wordIndex = (wordIndex + 1) % words.length;
      wordEl.textContent = words[wordIndex];
      wordEl.classList.remove('preloader-word');
      void wordEl.offsetWidth; // restart the CSS animation
      wordEl.classList.add('preloader-word');
    }, 600);

    var timer = setInterval(function () {
      progress = Math.min(100, progress + Math.random() * 18);
      bar.style.width = progress + '%';
      count.textContent = Math.round(progress) + '%';
      if (progress >= 100) {
        clearInterval(timer);
        setTimeout(function () {
          clearInterval(wordTimer);
          el.classList.add('is-done');
          document.body.style.overflow = '';
          setTimeout(function () { el.remove(); }, 900);
        }, 400);
      }
    }, 80);
  }

  /* ── Custom cursor ─────────────────────────────────────────────────────── */
  function initCursor() {
    if (isTouch) return;
    var ring = document.createElement('div');
    var dot = document.createElement('div');
    ring.className = 'cursor-ring';
    dot.className = 'cursor-dot';
    dot.innerHTML = '<div class="cursor-dot-inner"></div>';
    ring.setAttribute('aria-hidden', 'true');
    dot.setAttribute('aria-hidden', 'true');
    document.body.appendChild(ring);
    document.body.appendChild(dot);
    document.documentElement.classList.add('has-cursor');

    var root = document.documentElement;
    var mx = -100, my = -100, rx = -100, ry = -100, dx = -100, dy = -100;

    window.addEventListener('mousemove', function (e) { mx = e.clientX; my = e.clientY; }, { passive: true });
    window.addEventListener('mousedown', function () { root.classList.add('cursor-down'); });
    window.addEventListener('mouseup', function () { root.classList.remove('cursor-down'); });
    document.addEventListener('mouseover', function (e) {
      root.classList.toggle('cursor-hover', !!e.target.closest('a, button, [data-cursor]'));
    });

    (function loop() {
      rx += (mx - rx) * 0.22;
      ry += (my - ry) * 0.22;
      dx += (mx - dx) * 0.55;
      dy += (my - dy) * 0.55;
      ring.style.transform = 'translate3d(' + rx + 'px,' + ry + 'px,0)';
      dot.style.transform = 'translate3d(' + dx + 'px,' + dy + 'px,0)';
      requestAnimationFrame(loop);
    })();
  }

  /* ── Scroll reveal ─────────────────────────────────────────────────────── */
  var revealObserver = null;
  function observeReveals(root) {
    var els = $$('[data-reveal]:not(.is-visible)', root);
    if (!('IntersectionObserver' in window)) {
      els.forEach(function (el) { el.classList.add('is-visible'); });
      return;
    }
    if (!revealObserver) {
      revealObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            revealObserver.unobserve(entry.target);
          }
        });
      }, { rootMargin: '0px 0px -60px 0px' });
    }
    els.forEach(function (el) { revealObserver.observe(el); });
  }

  /* ── Text reveal: split text into animated characters ─────────────────── */
  function initTextReveal() {
    $$('[data-text-reveal]').forEach(function (el) {
      var text = el.textContent.trim();
      var delay = parseFloat(el.getAttribute('data-delay') || '0');
      var charClass = el.getAttribute('data-char-class') || '';
      var idx = 0;
      el.setAttribute('aria-label', text);
      el.textContent = '';
      text.split(' ').forEach(function (word) {
        var w = document.createElement('span');
        w.className = 'tr-word';
        w.setAttribute('aria-hidden', 'true');
        word.split('').forEach(function (ch) {
          var mask = document.createElement('span');
          mask.className = 'tr-mask';
          var c = document.createElement('span');
          c.className = 'tr-char' + (charClass ? ' ' + charClass : '');
          c.style.animationDelay = (delay + idx * 0.028).toFixed(3) + 's';
          c.textContent = ch;
          idx++;
          mask.appendChild(c);
          w.appendChild(mask);
        });
        el.appendChild(w);
      });
    });
  }

  /* ── Count-up numbers ──────────────────────────────────────────────────── */
  function initCountUp() {
    var els = $$('[data-count-to]');
    if (!els.length) return;
    function run(el) {
      var to = parseFloat(el.getAttribute('data-count-to'));
      var suffix = el.getAttribute('data-suffix') || '';
      var decimals = to % 1 === 0 ? 0 : 1;
      var start = null;
      var duration = 2000;
      function frame(t) {
        if (start === null) start = t;
        var p = Math.min(1, (t - start) / duration);
        var eased = 1 - Math.pow(1 - p, 3);
        el.textContent = (to * eased).toFixed(decimals) + suffix;
        if (p < 1) requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    }
    if (!('IntersectionObserver' in window) || reduceMotion) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) { run(entry.target); io.unobserve(entry.target); }
      });
    }, { rootMargin: '-50px' });
    els.forEach(function (el) { io.observe(el); });
  }

  /* ── Navbar: background on scroll, active link, mobile menu ───────────── */
  function initNavbar() {
    var nav = $('#site-nav');
    if (!nav) return;
    var ping = $('#nav-ping');
    var menu = $('#mobile-menu');
    var toggle = $('#menu-toggle');
    var menuOpen = false;

    function paint() {
      var solid = window.scrollY > 30 || menuOpen;
      nav.classList.toggle('backdrop-blur-2xl', solid);
      nav.classList.toggle('bg-cream/85', solid);
      nav.classList.toggle('border-b', solid);
      nav.classList.toggle('border-muted/15', solid);
      nav.classList.toggle('shadow-sm', solid);
      nav.classList.toggle('shadow-black/5', solid);
      if (ping) ping.classList.toggle('hidden', window.scrollY <= 30);
    }
    window.addEventListener('scroll', paint, { passive: true });
    paint();

    function setMenu(open) {
      menuOpen = open;
      menu.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      toggle.classList.toggle('is-open', open);
      document.body.style.overflow = open ? 'hidden' : '';
      paint();
    }
    if (toggle && menu) {
      toggle.addEventListener('click', function () { setMenu(!menuOpen); });
      $$('a', menu).forEach(function (a) { a.addEventListener('click', function () { setMenu(false); }); });
    }

    // Highlight the link for the section in view (home page only)
    var links = $$('[data-nav-link]', nav);
    var sections = links.map(function (l) { return document.getElementById(l.getAttribute('data-nav-link')); }).filter(Boolean);
    if (!sections.length || !('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        links.forEach(function (l) {
          var active = l.getAttribute('data-nav-link') === e.target.id;
          l.classList.toggle('text-brand', active);
          l.classList.toggle('font-semibold', active);
          l.classList.toggle('text-muted', !active);
          l.classList.toggle('hover:text-ink', !active);
        });
      });
    }, { rootMargin: '-40% 0px -55% 0px' });
    sections.forEach(function (s) { io.observe(s); });
  }

  /* ── Magnetic buttons ──────────────────────────────────────────────────── */
  function initMagnetic() {
    if (isTouch) return;
    $$('[data-magnetic]').forEach(function (el) {
      el.addEventListener('mousemove', function (e) {
        var r = el.getBoundingClientRect();
        var x = (e.clientX - r.left - r.width / 2) * 0.35;
        var y = (e.clientY - r.top - r.height / 2) * 0.35;
        el.style.transform = 'translate(' + x + 'px,' + y + 'px)';
      });
      el.addEventListener('mouseleave', function () { el.style.transform = ''; });
    });
  }

  /* ── 3D tilt cards ─────────────────────────────────────────────────────── */
  // [data-tilt] is the hover area; [data-tilt-target] inside it (or itself) rotates.
  function initTilt() {
    if (isTouch) return;
    $$('[data-tilt]').forEach(function (area) {
      var target = $('[data-tilt-target]', area) || area;
      var max = parseFloat(area.getAttribute('data-tilt') || '8');
      var persp = area.getAttribute('data-perspective') || '1000';
      area.addEventListener('mousemove', function (e) {
        var r = area.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width - 0.5;
        var py = (e.clientY - r.top) / r.height - 0.5;
        target.style.transform = 'perspective(' + persp + 'px) rotateX(' + (-py * 2 * max) + 'deg) rotateY(' + (px * 2 * max) + 'deg)';
      });
      area.addEventListener('mouseleave', function () { target.style.transform = ''; });
    });
  }

  /* ── Hero preview carousel ─────────────────────────────────────────────── */
  function initHeroCarousel() {
    var carousels = $$('[data-carousel]');
    if (!carousels.length) return;
    var count = $$('.slide-img', carousels[0]).length;
    var current = 0;
    var timer;

    function show(i) {
      current = i;
      carousels.forEach(function (c) {
        $$('.slide-img', c).forEach(function (img, n) { img.classList.toggle('is-active', n === i); });
        $$('[data-dot]', c).forEach(function (d, n) {
          var on = n === i;
          var big = d.hasAttribute('data-dot-lg');
          d.classList.toggle('bg-brand', on);
          d.classList.toggle('bg-muted/30', !on);
          d.classList.toggle(big ? 'w-6' : 'w-5', on);
          d.classList.toggle(big ? 'w-2' : 'w-1.5', !on);
          d.setAttribute('aria-current', on ? 'true' : 'false');
        });
        $$('[data-thumb]', c).forEach(function (t, n) {
          var on = n === i;
          t.classList.toggle('border-brand', on);
          t.classList.toggle('border-transparent', !on);
          t.classList.toggle('opacity-40', !on);
        });
        var cap = $('[data-caption]', c);
        if (cap) {
          var src = $$('.slide-img', c)[i];
          cap.classList.add('is-out');
          setTimeout(function () {
            $('[data-caption-cat]', cap).textContent = src.getAttribute('data-category');
            $('[data-caption-title]', cap).textContent = src.getAttribute('alt');
            cap.classList.remove('is-out');
            cap.classList.add('is-in-start');
            void cap.offsetWidth;
            cap.classList.remove('is-in-start');
          }, 250);
        }
      });
    }
    function restart() {
      clearInterval(timer);
      timer = setInterval(function () { show((current + 1) % count); }, 3200);
    }
    carousels.forEach(function (c) {
      $$('[data-dot], [data-thumb]', c).forEach(function (btn) {
        btn.addEventListener('click', function () {
          show(parseInt(btn.getAttribute('data-dot') || btn.getAttribute('data-thumb'), 10));
          restart();
        });
      });
    });
    restart();
  }

  /* ── Services spotlight ────────────────────────────────────────────────── */
  function initSpotlight() {
    var wrap = $('#services-grid');
    var light = $('#services-spotlight');
    if (!wrap || !light || isTouch) return;
    wrap.addEventListener('mousemove', function (e) {
      var r = wrap.getBoundingClientRect();
      light.style.background = 'radial-gradient(400px circle at ' + (e.clientX - r.left) + 'px ' + (e.clientY - r.top) + 'px, color-mix(in srgb, var(--color-brand) 12%, transparent), transparent 70%)';
    });
    wrap.addEventListener('mouseenter', function () { light.style.opacity = '1'; });
    wrap.addEventListener('mouseleave', function () { light.style.opacity = '0'; });
  }

  /* ── Portfolio filter ──────────────────────────────────────────────────── */
  function initPortfolioFilter() {
    var grid = $('#portfolio-grid');
    if (!grid) return;
    var tabs = $$('[data-filter]');
    var cards = $$('[data-category]', grid);
    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        var f = tab.getAttribute('data-filter');
        tabs.forEach(function (t) {
          var on = t === tab;
          t.setAttribute('aria-pressed', String(on));
          ['bg-brand', 'text-white', 'shadow-md', 'shadow-brand/25'].forEach(function (c) { t.classList.toggle(c, on); });
          ['bg-ink/5', 'text-muted', 'hover:text-ink', 'hover:bg-ink/10'].forEach(function (c) { t.classList.toggle(c, !on); });
        });
        grid.classList.add('is-out');
        setTimeout(function () {
          cards.forEach(function (card) {
            card.classList.toggle('hidden', f !== 'All' && card.getAttribute('data-category') !== f);
            card.classList.add('is-visible');
          });
          grid.classList.remove('is-out');
          grid.classList.add('is-in-start');
          void grid.offsetWidth;
          grid.classList.remove('is-in-start');
        }, 250);
      });
    });
  }

  /* ── Testimonials ──────────────────────────────────────────────────────── */
  function initTestimonials() {
    var root = $('#testimonials');
    if (!root) return;
    var data = $$('[data-review]', root);
    var quote = $('#t-quote');
    var author = $('#t-author');
    var dots = $$('[data-t-dot]', root);
    var INTERVAL = 5500;
    var active = 0;
    var timer;

    function render(i) {
      active = i;
      var r = data[i];
      [quote, author].forEach(function (el) { el.classList.add('is-out'); });
      setTimeout(function () {
        quote.textContent = '“' + r.getAttribute('data-quote') + '”';
        $('#t-initials').textContent = r.getAttribute('data-initials');
        $('#t-initials').style.background = r.getAttribute('data-gradient');
        $('#t-name').textContent = r.getAttribute('data-name');
        $('#t-role').textContent = r.getAttribute('data-role');
        [quote, author].forEach(function (el) {
          el.classList.remove('is-out');
          el.classList.add('is-in-start');
          void el.offsetWidth;
          el.classList.remove('is-in-start');
        });
      }, 300);
      dots.forEach(function (d, n) {
        var on = n === i;
        d.classList.toggle('w-16', on);
        d.classList.toggle('w-2', !on);
        d.classList.toggle('hover:bg-muted/50', !on);
        d.innerHTML = on ? '<span class="progress-fill absolute inset-y-0 left-0 bg-brand rounded-full"></span>' : '';
      });
      data.forEach(function (card, n) {
        var on = n === i;
        card.classList.toggle('border-brand/35', on);
        card.classList.toggle('shadow-md', on);
        card.classList.toggle('shadow-brand/10', on);
        card.classList.toggle('border-transparent', !on);
        card.classList.toggle('hover:border-muted/20', !on);
      });
      clearTimeout(timer);
      timer = setTimeout(function () { render((active + 1) % data.length); }, INTERVAL);
    }
    root.style.setProperty('--interval', INTERVAL / 1000 + 's');
    dots.forEach(function (d, n) { d.addEventListener('click', function () { render(n); }); });
    data.forEach(function (card, n) {
      card.addEventListener('click', function () { render(n); });
      card.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); render(n); } });
    });
    render(0);
  }

  /* ── FAQ accordion ─────────────────────────────────────────────────────── */
  function initFaq() {
    var items = $$('.faq-item');
    items.forEach(function (item) {
      var btn = $('button', item);
      btn.addEventListener('click', function () {
        var open = !item.classList.contains('is-open');
        items.forEach(function (other) {
          other.classList.remove('is-open');
          $('button', other).setAttribute('aria-expanded', 'false');
        });
        item.classList.toggle('is-open', open);
        btn.setAttribute('aria-expanded', String(open));
      });
    });
  }

  /* ── Contact form ──────────────────────────────────────────────────────── */
  function initContactForm() {
    var form = $('#contact-form');
    if (!form) return;
    var success = $('#contact-success');
    var errorBox = $('#contact-error');
    var submit = $('#contact-submit');
    var submitLabel = submit.innerHTML;

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var payload = {
        name: form.elements.name.value,
        email: form.elements.email.value,
        phone: form.elements.phone.value,
        message: form.elements.message.value,
      };
      errorBox.classList.add('hidden');
      submit.disabled = true;
      submit.innerHTML = '<svg class="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/></svg> Sending...';

      fetch(((document.querySelector('meta[name="api-base"]') || {}).content || '') + '/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
        .then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (data) { return { ok: res.ok, data: data }; });
        })
        .then(function (r) {
          if (r.ok) {
            form.reset();
            form.classList.add('hidden');
            success.classList.remove('hidden');
          } else {
            var msg = (r.data.errors && r.data.errors.join('. ')) || r.data.error || 'Something went wrong. Please try again.';
            showError(msg);
          }
        })
        .catch(function () { showError('Something went wrong. Please try again.'); })
        .then(function () {
          submit.disabled = false;
          submit.innerHTML = submitLabel;
        });
    });

    function showError(msg) {
      errorBox.textContent = msg;
      errorBox.classList.remove('hidden');
    }

    $('#contact-reset').addEventListener('click', function () {
      success.classList.add('hidden');
      form.classList.remove('hidden');
      errorBox.classList.add('hidden');
    });
  }

  /* ── Floating CTA + WhatsApp ───────────────────────────────────────────── */
  function initFloating() {
    var cta = $('#floating-cta');
    if (cta) {
      if (isTouch) cta.classList.add('fab-open');
      var onScroll = function () { cta.classList.toggle('is-shown', window.scrollY > 400); };
      window.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
    }
  }

  /* ── Back to top ───────────────────────────────────────────────────────── */
  function initBackToTop() {
    $$('[data-back-to-top]').forEach(function (btn) {
      btn.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
    });
  }

  /* ── Reading progress bar (blog post) ──────────────────────────────────── */
  function initReadingProgress() {
    var bar = $('#reading-progress');
    if (!bar) return;
    var update = function () {
      var max = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.transform = 'scaleX(' + (max > 0 ? window.scrollY / max : 0) + ')';
    };
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    update();
  }

  /* ── Copy-link buttons (blog posts) ────────────────────────────────────── */
  function initCopyLinks() {
    $$('[data-copy-link]').forEach(function (btn) {
      var label = $('[data-copy-label]', btn);
      var original = label.textContent;
      btn.addEventListener('click', function () {
        if (navigator.clipboard) navigator.clipboard.writeText(window.location.href);
        label.textContent = 'Copied!';
        setTimeout(function () { label.textContent = original; }, 2000);
      });
    });
  }

  function init() {
    initPreloader();
    initCursor();
    initTextReveal();
    observeReveals();
    initCountUp();
    initNavbar();
    initMagnetic();
    initTilt();
    initHeroCarousel();
    initSpotlight();
    initPortfolioFilter();
    initTestimonials();
    initFaq();
    initContactForm();
    initFloating();
    initBackToTop();
    initReadingProgress();
    initCopyLinks();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
