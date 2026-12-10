/**
 * Homepage scenes.
 *
 * Four scroll scenes, each one timeline bound to its own ScrollTrigger, and
 * nothing that runs if the motion library failed to load. The numbers on the
 * page are already the real numbers in the HTML; a counter that never runs
 * leaves the correct value showing, never a zero.
 */
(function () {
  'use strict';

  // No early return here. The old version bailed out completely, which left the
  // homepage's three pinned scenes registered even when motion is reduced,
  // because the pin is created inside the scene code rather than in CSS. The
  // scenes below are wrapped in gsap.matchMedia() instead, so the reduced-motion
  // branch simply never builds them.

  function countTo(el, target, decimals, trigger) {
    var gsap = window.gsap;
    var state = { value: 0 };
    el.textContent = (0).toFixed(decimals);
    gsap.to(state, {
      value: target,
      duration: 1.1,
      ease: 'power2.out',
      scrollTrigger: trigger,
      onUpdate: function () { el.textContent = state.value.toFixed(decimals); },
      onComplete: function () { el.textContent = target.toFixed(decimals); }
    });
  }

  // This file is only loaded by the homepage, but a stale deploy or a mistaken
  // <script> tag must not leave an error behind on another page: the scene
  // selectors all return nothing, and nothing below throws, but the check is
  // explicit so the intent is legible.
  if (!document.querySelector(".hero, .scene-evidence, .cta")) return;

  window.ParleyMotion.ready(function () {
    if (!window.ParleyMotion) return;
    window.ParleyMotion.load().then(function (motion) {
      if (!motion) return;
      var gsap = motion.gsap;
      var ScrollTrigger = motion.ScrollTrigger;
      var SplitText = motion.SplitText;
      var stage = document.documentElement;

      // ---------------------------------------------------------------------
      // The progress bar, driven by the same ticker as everything else.
      // ---------------------------------------------------------------------
      // scaleX, not a custom property: GSAP cannot interpolate a CSS variable
      // with a percentage in it, and the shell's own listener would fight it.
      gsap.fromTo('.read-progress', { scaleX: 0 }, {
        scaleX: 1, ease: 'none', transformOrigin: 'left center',
        scrollTrigger: { trigger: document.documentElement, start: 'top top', end: 'bottom bottom', scrub: 0.3 }
      });

      // ---------------------------------------------------------------------
      // Scene 0 — the hero.
      // ---------------------------------------------------------------------
      var hero = gsap.timeline({ defaults: { ease: 'power3.out' } });
      var h1 = document.querySelector('.hero h1');
      if (h1 && SplitText) {
        var split = new SplitText(h1, { type: 'lines', linesClass: 'split-line' });
        // The parent line needs its own mask; the inner span is what moves.
        split.lines.forEach(function (line) {
          line.innerHTML = '<span>' + line.innerHTML + '</span>';
        });
        hero.from(split.lines.map(function (l) { return l.firstChild; }), {
          yPercent: 110, duration: 0.9, stagger: 0.075
        }, 0);
      } else if (h1) {
        hero.from(h1, { y: 20, autoAlpha: 0, duration: 0.8 }, 0);
      }
      hero.from('.hero-meta, .hero .lede, .hero-actions, .hero-note, .hero-facts > div', {
        y: 16, autoAlpha: 0, duration: 0.6, stagger: 0.055
      }, 0.12);

      // The mockup assembles panel by panel, then leans in 3D as the page
      // scrolls past it. The tilt is scroll-scrubbed and reversible.
      var panels = [
        ['.preview-window', 0.42],
        ['.preview-bar', 0.46],
        ['.preview-side', 0.52],
        ['.preview-side > span', 0.56],
        ['.preview-toolbar', 0.62],
        ['.preview-user', 0.68],
        ['.preview-agent', 0.74],
        ['.preview-file', 0.8],
        ['.preview-composer', 0.86]
      ];
      panels.forEach(function (pair) {
        var els = gsap.utils.toArray(pair[0]);
        if (!els.length) return;
        hero.from(els, {
          y: 14, autoAlpha: 0, duration: 0.5, stagger: pair[0].indexOf('>') > -1 ? 0.05 : 0
        }, pair[1]);
      });
      hero.from('.product-figure figcaption', { autoAlpha: 0, duration: 0.5 }, 0.9);

      var tilt = gsap.timeline({
        scrollTrigger: {
          trigger: '.hero', start: 'top top', end: 'bottom top', scrub: 1,
          // Scroll-linked only: a reduced-motion reader gets the static figure.
          disabled: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        }
      });
      tilt.fromTo('.product-figure',
        { rotateY: 0, rotateX: 0, y: 0 },
        { rotateY: -7, rotateX: 4, y: -18, ease: 'none' }
      );

      // ---------------------------------------------------------------------
      // Scene 01 — the evidence. Pinned, scrubbed, and honest about scale.
      // ---------------------------------------------------------------------
      var evidence = document.querySelector('.scene-evidence');
      if (evidence) {
        var gauges = gsap.utils.toArray('.gauge-fill');
        var line = gsap.timeline({
          scrollTrigger: {
            trigger: evidence,
            start: 'top top',
            end: '+=' + (window.innerHeight * 1.35),
            pin: true,
            scrub: 1,
            anticipatePin: 1,
            invalidateOnRefresh: true,
            // Never pin for a reader who asked for less motion.
            disabled: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          }
        });

        gauges.forEach(function (fill, index) {
          var target = parseFloat(fill.dataset.gb) / 20;
          var value = fill.closest('.gauge').querySelector('[data-count]');
          line.fromTo(fill, { scaleX: 0 }, {
            scaleX: target, duration: 1, ease: 'power2.out'
          }, index * 0.55);
          if (value) {
            countTo(value, parseFloat(value.dataset.count), parseInt(value.dataset.decimals, 10) || 0, {
              trigger: fill.closest('.gauge'), start: 'top 92%', once: true
            });
          }
        });

        gsap.utils.toArray('.stat [data-count]').forEach(function (el) {
          countTo(el, parseFloat(el.dataset.count), parseInt(el.dataset.decimals, 10) || 0, {
            trigger: el.closest('.stat'), start: 'top 90%', once: true
          });
        });
      }

      // ---------------------------------------------------------------------
      // Scene 02 — three decisions, sideways on a wide screen.
      // ---------------------------------------------------------------------
      var decisions = document.querySelector('.decisions');
      if (decisions) {
        motion.mm.add('(min-width: 901px) and (prefers-reduced-motion: no-preference)', function () {
          var track = decisions.querySelector('.decision-track');
          if (!track) return;
          var distance = function () { return track.scrollWidth - decisions.clientWidth; };
          var sideways = gsap.timeline({
            scrollTrigger: {
              trigger: decisions,
              start: 'top top',
              end: function () { return '+=' + (distance() + window.innerHeight * 0.4); },
              pin: true,
              scrub: 1,
              anticipatePin: 1,
              invalidateOnRefresh: true,
              // Belt and braces with the matchMedia above: gsap.matchMedia reads
              // its own cached query state, and the one thing that must never
              // happen for a reduced-motion reader is a pinned scroll hijack.
              disabled: window.matchMedia('(prefers-reduced-motion: reduce)').matches
            }
          });
          sideways.to(track, { x: function () { return -distance(); }, ease: 'none' }, 0);
          return function () { gsap.set(track, { clearProps: 'x' }); };
        });

        // The diff proposes a line before the file changes, which is what the
        // card says happens. The line appears, then the replacement lands.
        motion.mm.add('(min-width: 901px) and (prefers-reduced-motion: no-preference)', function () {
          var diff = decisions.querySelector('.diff');
          if (!diff) return;
          var proposal = gsap.timeline({
            scrollTrigger: { trigger: diff, start: 'top 82%', once: true }
          });
          proposal
            .from(diff.querySelectorAll('.diff-del, .diff-add'), { autoAlpha: 0, x: -6, duration: 0.4, stagger: 0.16 });
        });
      }

      // The crossed-out account draws itself once.
      gsap.utils.toArray('.no-account-line').forEach(function (el) {
        gsap.from(el, {
          scaleX: 0, duration: 0.5, ease: 'power2.inOut',
          scrollTrigger: { trigger: el, start: 'top 86%', once: true }
        });
      });

      // ---------------------------------------------------------------------
      // Scene 03 — the phone link. The packet travels; the steps light up.
      // ---------------------------------------------------------------------
      var calls = document.querySelector('.scene-calls');
      if (calls) {
        var packet = calls.querySelector('.link-wire');
        var steps = gsap.utils.toArray('.link-step');
        if (packet) {
          var travel = gsap.timeline({
            scrollTrigger: {
              trigger: calls,
              start: 'top top',
              end: '+=' + (window.innerHeight * 1.5),
              pin: true,
              scrub: 1,
              anticipatePin: 1,
              invalidateOnRefresh: true,
              disabled: window.matchMedia('(prefers-reduced-motion: reduce)').matches
            }
          });
          // A pseudo-element cannot be tweened, so the travelling packet is a
          // real child span appended here rather than a glowing ::after.
          var spot = document.createElement('span');
          spot.className = 'link-spot';
          spot.setAttribute('aria-hidden', 'true');
          packet.appendChild(spot);

          steps.forEach(function (step, index) {
            var at = index * 0.9;
            travel.fromTo(spot,
              { left: index % 2 === 0 ? '0%' : '100%', autoAlpha: 0 },
              { left: index % 2 === 0 ? '100%' : '0%', autoAlpha: 1, duration: 0.6, ease: 'none' }, at
            );
            travel.call(function () {
              steps.forEach(function (other) { other.classList.remove('is-active'); });
              step.classList.add('is-active');
            }, null, at);
          });
          travel.to(spot, { autoAlpha: 0, duration: 0.3 }, steps.length * 0.9);
          travel.to('.link-step', { autoAlpha: 1 }, 0);

          // Put it back if the section is unpinned or the screen grows.
          travel.eventCallback('onReverseComplete', function () {
            steps.forEach(function (step) { step.classList.remove('is-active'); });
          });
        }
        var caution = calls.querySelector('.note.is-caution');
        if (caution) {
          gsap.from(caution, {
            autoAlpha: 0, y: 16, duration: 0.8, ease: 'power2.out',
            scrollTrigger: { trigger: caution, start: 'top 88%', once: true }
          });
        }
      }

      // ---------------------------------------------------------------------
      // Scene 04 — the directory.
      // ---------------------------------------------------------------------
      var cards = gsap.utils.toArray('.dir-card');
      if (cards.length) {
        gsap.from(cards, {
          y: 22, autoAlpha: 0, duration: 0.55, ease: 'power2.out', stagger: 0.03,
          scrollTrigger: { trigger: '.dir-grid', start: 'top 84%', once: true }
        });
        window.ParleyMotion.magnetic(gsap, cards, 0.12);
      }

      // ---------------------------------------------------------------------
      // The closing call to action.
      // ---------------------------------------------------------------------
      var cta = document.querySelector('.cta');
      if (cta) {
        gsap.fromTo('.cta h2',
          { scale: 0.94, y: 12 },
          {
            scale: 1, y: 0, ease: 'none',
            scrollTrigger: {
              trigger: '.cta', start: 'top bottom', end: 'top 55%', scrub: 1,
              disabled: window.matchMedia('(prefers-reduced-motion: reduce)').matches
            }
          }
        );
        gsap.from('.cta .download-mark, .cta p, .cta-actions', {
          y: 18, autoAlpha: 0, duration: 0.7, stagger: 0.08,
          scrollTrigger: { trigger: '.cta', start: 'top 70%', once: true }
        });
        window.ParleyMotion.magnetic(gsap, gsap.utils.toArray('[data-magnetic]'), 0.28);
      }

      // Section headings on the homepage, revealed as blocks.
      gsap.utils.toArray('.section-head').forEach(function (head) {
        gsap.from(head, {
          y: 20, autoAlpha: 0, duration: 0.7, ease: 'power3.out',
          scrollTrigger: { trigger: head, start: 'top 86%', once: true }
        });
      });

      ScrollTrigger.refresh();
    });
  });
})();
