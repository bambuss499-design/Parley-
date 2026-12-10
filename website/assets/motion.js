/**
 * Parley site motion.
 *
 * One file, loaded by every page. Everything here is additive: with JavaScript
 * disabled, with the CDN blocked, or with reduced motion set, the page is the
 * same static document it was before. Nothing is hidden that animation is
 * supposed to reveal, because a reveal that fails must not eat the content.
 *
 * Only transform and opacity are ever animated. Pinning is used for the three
 * homepage scenes and never on a small screen.
 */
(function () {
  'use strict';

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  // ---------------------------------------------------------------------------
  // Nav: hide on scroll down, show on scroll up. The behaviour lives in a class
  // that only this script applies, so no-JS keeps a plain static header.
  // ---------------------------------------------------------------------------
  function nav() {
    var header = document.querySelector('.site-header');
    if (!header) return;
    var last = window.scrollY;
    var ticking = false;
    var threshold = 8;

    function update() {
      ticking = false;
      var y = window.scrollY;
      var delta = y - last;
      if (Math.abs(delta) < threshold) return;
      // Near the top the header is always present: the logo should not vanish
      // while someone is still working out what the page is.
      var hide = delta > 0 && y > 120;
      header.classList.toggle('is-hidden', hide);
      last = y;
    }

    window.addEventListener('scroll', function () {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(update);
      }
    }, { passive: true });
  }

  function ready(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }

  ready(nav);

  // ---------------------------------------------------------------------------
  // The scene library. Exported so index.html drives its own scenes while still
  // sharing the loader, the Lenis wiring and the reveal defaults.
  // ---------------------------------------------------------------------------
  window.ParleyMotion = { reduced: reduced, ready: ready, load: loadMotion };

  /**
   * Load GSAP, ScrollTrigger, SplitText and Lenis from jsDelivr, then resolve
   * with everything wired together. Resolves with null if any part fails, and
   * the caller carries on without animation rather than throwing.
   */
  var pending = null;

  function loadMotion() {
    // Idempotent: the page starts this on load and a scene file may ask again.
    // The second caller must get the same promise, not a second copy of every
    // script and a duplicate animation graph.
    if (pending) return pending;
    // The libraries are served from this site, not a CDN. A page that argues
    // for local files and no third-party requests cannot then load four of
    // them from a host nobody here controls, and the repo already asserts it
    // ("a third-party request from a page about privacy is a contradiction").
    // They are the published builds, unmodified: GSAP 3.15.1 and Lenis 1.3.30.
    pending = (window.gsap ? Promise.resolve() : loadScripts([
        'assets/vendor/gsap.min.js',
        'assets/vendor/ScrollTrigger.min.js',
        'assets/vendor/SplitText.min.js',
        'assets/vendor/lenis.min.js'
      ])).then(function () {
      try {
        return setup();
      } catch (error) {
        // A broken setup must not leave the page mid-reveal or throw into the
        // console of every visitor: report once, then carry on static.
        if (window.console && console.warn) console.warn("Parley motion disabled:", error.message);
        return null;
      }
    }).catch(function () { return null; });
    return pending;
  }

  function loadScripts(urls) {
    return urls.reduce(function (chain, url) {
      return chain.then(function () {
        return new Promise(function (resolve) {
          var s = document.createElement('script');
          s.src = url;
          s.async = false;
          s.onload = resolve;
          // A blocked CDN must not break the page: resolve anyway and let
          // setup() notice which globals are missing.
          s.onerror = resolve;
          document.head.appendChild(s);
        });
      });
    }, Promise.resolve());
  }

  function setup() {
    var gsap = window.gsap;
    if (!gsap) return null;

    var plugins = [];
    if (window.ScrollTrigger) plugins.push(window.ScrollTrigger);
    if (window.SplitText) plugins.push(window.SplitText);
    if (plugins.length) gsap.registerPlugin.apply(gsap, plugins);
    if (!window.ScrollTrigger) return null;
    var ScrollTrigger = window.ScrollTrigger;

    // Lenis, wired the documented way. A smooth scroller that is not synced
    // with ScrollTrigger makes pins drift, which is worse than no smoothness.
    var lenis = null;
    if (window.Lenis && !reduced.matches) {
      lenis = new window.Lenis({ lerp: 0.1, wheelMultiplier: 1 });
      lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add(function (time) { lenis.raf(time * 1000); });
      gsap.ticker.lagSmoothing(0);
      window.__parleyLenis = lenis;
      document.documentElement.style.scrollBehavior = 'auto';
    }

    var mm = gsap.matchMedia();

    // The default for every page. Content is already in the document and
    // already visible; this only offsets it, so a failure to run leaves a
    // readable page behind.
    mm.add('(prefers-reduced-motion: no-preference)', function () {
      gsap.utils.toArray('[data-reveal]').forEach(function (el) {
        gsap.from(el, {
          y: 18,
          autoAlpha: 0,
          duration: 0.7,
          ease: 'power3.out',
          scrollTrigger: { trigger: el, start: 'top 88%', once: true }
        });
      });

      // On inner pages the prose arrives a paragraph at a time: a whole
      // article sliding in at once reads as a glitch, not as motion.
      gsap.utils.toArray('.prose > *').forEach(function (el) {
        if (el.hasAttribute('data-reveal')) return;
        gsap.from(el, {
          y: 14,
          autoAlpha: 0,
          duration: 0.55,
          ease: 'power2.out',
          scrollTrigger: { trigger: el, start: 'top 92%', once: true }
        });
      });
    });

    // Under reduced motion nothing is registered: no pin, no scrub, no Lenis.
    // The CSS media query already removes transitions.
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { ScrollTrigger.refresh(); });
    }
    // Images settle late and change the page height under the triggers.
    window.addEventListener('load', function () { ScrollTrigger.refresh(); });

    return {
      gsap: gsap,
      ScrollTrigger: ScrollTrigger,
      SplitText: window.SplitText || null,
      lenis: lenis,
      mm: mm
    };
  }

  // ---------------------------------------------------------------------------
  // Magnetic hover. Small, and absent on touch and under reduced motion: an
  // element that leans toward a finger is not an improvement.
  // ---------------------------------------------------------------------------
  // Every page gets the shared behaviour: reveals, the progress bar, the sticky
  // nav. Scene files add to that rather than being what switches it on.
  ready(function () {
    loadMotion();
  });

  window.ParleyMotion.magnetic = function (gsap, els, strength) {
    if (reduced.matches) return;
    if (window.matchMedia('(hover: none)').matches) return;
    var pull = strength || 0.22;
    els.forEach(function (el) {
      var xTo = gsap.quickTo(el, 'x', { duration: 0.4, ease: 'power3.out' });
      var yTo = gsap.quickTo(el, 'y', { duration: 0.4, ease: 'power3.out' });
      el.addEventListener('pointermove', function (event) {
        var box = el.getBoundingClientRect();
        xTo((event.clientX - (box.left + box.width / 2)) * pull);
        yTo((event.clientY - (box.top + box.height / 2)) * pull);
      });
      el.addEventListener('pointerleave', function () { xTo(0); yTo(0); });
    });
  };
})();
