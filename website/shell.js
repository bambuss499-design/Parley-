/**
 * Parley site shell.
 *
 * Every page is plain HTML, but the header, the footer and the page list live
 * here so twenty pages cannot drift apart. A page declares its own <main> and
 * calls into this for everything around it.
 *
 * No build step, no framework, no external requests: this file ships as-is.
 */
(function () {
  'use strict';

  // The catalogue. Order is the order a reading path makes sense in, not
  // alphabetical: what it is, then how it works, then the evidence.
  const PAGES = [
    { group: 'Product', path: 'index.html', title: 'Overview', desc: 'What Parley is and what it is not.' },
    { group: 'Product', path: 'features.html', title: 'Features', desc: 'Everything the app actually does.' },
    { group: 'Product', path: 'providers.html', title: 'Models', desc: 'Local GGUF, your own keys, or the router.' },
    { group: 'Product', path: 'personalities.html', title: 'Personalities', desc: 'System prompts that change how it answers.' },
    { group: 'Product', path: 'workspace.html', title: 'Workspace', desc: 'One folder the assistant can read and write.' },
    { group: 'Product', path: 'calls.html', title: 'Calls', desc: 'Ring your phone and talk to it.' },
    { group: 'Product', path: 'mobile.html', title: 'Android', desc: 'The app and the companion that rings.' },
    { group: 'Product', path: 'themes.html', title: 'Themes', desc: 'Studio, Paper, Classic, and what changes.' },

    { group: 'How it works', path: 'architecture.html', title: 'Architecture', desc: 'Tauri, Rust, and where the bytes go.' },
    { group: 'How it works', path: 'pairing.html', title: 'Pairing', desc: 'The code, the room, the fingerprint.' },
    { group: 'How it works', path: 'privacy.html', title: 'Privacy', desc: 'Local is local. Cloud is your account.' },
    { group: 'How it works', path: 'relay.html', title: 'Relay', desc: 'When the phone is not on your Wi-Fi.' },
    { group: 'How it works', path: 'speech.html', title: 'Speech', desc: 'On-device recognition and synthesis.' },
    { group: 'How it works', path: 'agents.html', title: 'Agents', desc: 'Autopilot, tools, and the guard rails.' },

    { group: 'Reference', path: 'downloads.html', title: 'Downloads', desc: 'Every build, with sizes.' },
    { group: 'Reference', path: 'changelog.html', title: 'Changelog', desc: 'What shipped, when, and why.' },
    { group: 'Reference', path: 'benchmarks.html', title: 'Benchmarks', desc: 'Measured numbers, including the bad ones.' },
    { group: 'Reference', path: 'faq.html', title: 'Questions', desc: 'The ones that get asked.' },
    { group: 'Reference', path: 'support.html', title: 'Support', desc: 'What to check before reporting.' },
    { group: 'Reference', path: 'security.html', title: 'Security', desc: 'Threat model, honestly.' },

    { group: 'More', path: 'about.html', title: 'About', desc: 'Why this exists.' },
    { group: 'More', path: 'credits.html', title: 'Credits', desc: 'Every library and licence.' },
    { group: 'More', path: 'status.html', title: 'Status', desc: 'What is known to be broken.' },
    { group: 'More', path: '404.html', title: 'Not found', desc: 'A dead end, politely.', hidden: true },
  ];

  const NAV = [
    { path: 'features.html', title: 'Features' },
    { path: 'providers.html', title: 'Models' },
    { path: 'privacy.html', title: 'Privacy' },
    { path: 'calls.html', title: 'Calls' },
    { path: 'downloads.html', title: 'Download' },
  ];

  const REPO = 'https://github.com/bambuss499-design/Parley-';
  const RELEASES = REPO + '/releases';

  /** The current file name, so links and active states work from any depth. */
  function currentPage() {
    const file = location.pathname.split('/').pop();
    return file === '' || file === undefined ? 'index.html' : file;
  }

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs || {})) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'text') node.textContent = value;
      else if (key === 'html') node.innerHTML = value;
      else node.setAttribute(key, value);
    }
    for (const child of children || []) {
      node.append(typeof child === 'string' ? document.createTextNode(child) : child);
    }
    return node;
  }

  function header() {
    const here = currentPage();
    const links = NAV.map((item) =>
      el('a', {
        href: item.path,
        text: item.title,
        'aria-current': item.path === here ? 'page' : null,
      })
    );
    links.push(
      el('a', { class: 'nav-github', href: REPO, target: '_blank', rel: 'noopener noreferrer', text: 'GitHub' })
    );
    return el('header', { class: 'site-header' }, [
      el('div', { class: 'wrap header-inner' }, [
        el('a', { class: 'brand', href: 'index.html', 'aria-label': 'Parley home' }, [
          el('img', { src: 'assets/parley-icon.png', width: '28', height: '28', alt: '', loading: 'eager' }),
          el('span', { text: 'Parley' }),
        ]),
        el('button', {
          class: 'nav-toggle',
          type: 'button',
          'aria-expanded': 'false',
          'aria-controls': 'site-nav',
          'aria-label': 'Open navigation',
        }, [el('span'), el('span')]),
        el('nav', { id: 'site-nav', class: 'site-nav', 'aria-label': 'Main' }, links),
      ]),
    ]);
  }

  function footer() {
    const here = currentPage();
    const columns = new Map();
    for (const page of PAGES) {
      if (page.hidden) continue;
      if (!columns.has(page.group)) columns.set(page.group, []);
      columns.get(page.group).push(page);
    }
    const cols = [...columns.entries()].map(([group, items]) =>
      el('div', { class: 'foot-col' }, [
        el('h3', { text: group }),
        el('ul', {}, items.map((page) =>
          el('li', {}, [
            el('a', {
              href: page.path,
              text: page.title,
              'aria-current': page.path === here ? 'page' : null,
            }),
          ])
        )),
      ])
    );

    return el('footer', { class: 'site-footer' }, [
      el('div', { class: 'wrap' }, [
        el('div', { class: 'footer-grid' }, cols),
        el('div', { class: 'footer-base' }, [
          el('p', { class: 'footer-mark', text: 'Parley — a workspace for the models you already run.' }),
          el('p', { class: 'footer-legal' }, [
            'Work in progress. Not an emergency or cellular calling service. ',
            el('a', { href: RELEASES, text: 'Releases', target: '_blank', rel: 'noopener noreferrer' }),
            ' · ',
            el('a', { href: REPO + '/blob/main/licenses', text: 'Licences', target: '_blank', rel: 'noopener noreferrer' }),
            ' · ',
            el('a', { href: 'credits.html', text: 'Credits' }),
          ]),
        ]),
      ]),
    ]);
  }

  /** Mobile navigation, and the active-link underline. */
  function wire() {
    const toggle = document.querySelector('.nav-toggle');
    const nav = document.getElementById('site-nav');
    if (toggle && nav) {
      toggle.addEventListener('click', () => {
        const open = toggle.getAttribute('aria-expanded') === 'true';
        toggle.setAttribute('aria-expanded', String(!open));
        nav.classList.toggle('is-open', !open);
      });
      nav.addEventListener('click', (event) => {
        if (event.target.closest('a')) {
          toggle.setAttribute('aria-expanded', 'false');
          nav.classList.remove('is-open');
        }
      });
    }
    // A quiet progress line under the header: this is a long site, and knowing
    // how far through a page you are is genuine information, not decoration.
    const bar = document.querySelector('.read-progress');
    if (bar) {
      const update = () => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        const pct = max > 0 ? Math.min(100, (window.scrollY / max) * 100) : 0;
        bar.style.setProperty('--progress', pct + '%');
      };
      update();
      window.addEventListener('scroll', update, { passive: true });
      window.addEventListener('resize', update);
    }
  }

  /**
   * Charts.
   *
   * Drawn from data passed in, in SVG, with one accent colour and a real axis.
   * These are the numbers the project can defend; where a number is a range or
   * a single measurement, the caption says so rather than implying a series.
   */
  const charts = {
    /**
     * A single series over time, with a stated baseline and axis labels.
     * `points` is [[label, value], ...] in order.
     */
    line(svg, { points, unit, caption, accent }) {
      const NS = 'http://www.w3.org/2000/svg';
      const width = 720;
      const height = 240;
      const pad = { top: 16, right: 16, bottom: 34, left: 52 };
      svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
      svg.setAttribute('role', 'img');
      if (caption) svg.setAttribute('aria-label', caption);
      const values = points.map((p) => p[1]);
      const max = Math.max(...values) * 1.12;
      const min = 0;
      const innerW = width - pad.left - pad.right;
      const innerH = height - pad.top - pad.bottom;
      const x = (i) => pad.left + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
      const y = (v) => pad.top + innerH - ((v - min) / (max - min)) * innerH;

      const make = (tag, attrs) => {
        const node = document.createElementNS(NS, tag);
        for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
        return node;
      };

      // Horizontal rules at four steps, labelled: an axis, not a vibe.
      for (let i = 0; i <= 4; i++) {
        const value = (max / 4) * i;
        const yy = y(value);
        svg.append(make('line', {
          x1: pad.left, x2: width - pad.right, y1: yy, y2: yy,
          stroke: 'var(--line-soft)', 'stroke-width': 1,
        }));
        const label = make('text', {
          x: pad.left - 10, y: yy + 4, 'text-anchor': 'end',
          fill: 'var(--fg-3)', 'font-size': 11, 'font-family': 'Geist Mono, monospace',
        });
        label.textContent = formatNumber(value) + (unit || '');
        svg.append(label);
      }

      const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ');
      svg.append(make('path', {
        d: path, fill: 'none', stroke: accent || 'var(--accent)', 'stroke-width': 2,
        'stroke-linejoin': 'round', 'stroke-linecap': 'round',
      }));

      points.forEach((point, i) => {
        svg.append(make('circle', {
          cx: x(i), cy: y(point[1]), r: 3.5, fill: 'var(--bg)',
          stroke: accent || 'var(--accent)', 'stroke-width': 2,
        }));
        if (i % Math.ceil(points.length / 6) === 0 || i === points.length - 1) {
          const label = make('text', {
            x: x(i), y: height - 10, 'text-anchor': 'middle',
            fill: 'var(--fg-3)', 'font-size': 11, 'font-family': 'Geist Mono, monospace',
          });
          label.textContent = point[0];
          svg.append(label);
        }
      });
    },

    /**
     * Ranked bars for a one-off comparison. Horizontal because the labels are
     * words, and because a bar chart with five categories is not a "series".
     */
    bars(svg, { rows, unit, caption }) {
      const NS = 'http://www.w3.org/2000/svg';
      const width = 720;
      const rowH = 42;
      const height = rows.length * rowH + 12;
      const labelW = 190;
      svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
      svg.setAttribute('role', 'img');
      if (caption) svg.setAttribute('aria-label', caption);
      const max = Math.max(...rows.map((r) => r[1]));
      const make = (tag, attrs) => {
        const node = document.createElementNS(NS, tag);
        for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
        return node;
      };
      rows.forEach((row, i) => {
        const y = i * rowH + 10;
        const barW = ((row[1] / max) * (width - labelW - 78)) || 0;
        const name = make('text', {
          x: 0, y: y + 18, fill: 'var(--fg-2)', 'font-size': 13,
          'font-family': 'Geist, sans-serif',
        });
        name.textContent = row[0];
        svg.append(name);
        svg.append(make('rect', {
          x: labelW, y: y + 6, width: Math.max(barW, 2), height: 16, rx: 3,
          fill: row[2] || 'var(--accent)', opacity: row[3] ? row[3] : 0.9,
        }));
        const value = make('text', {
          x: labelW + Math.max(barW, 2) + 10, y: y + 19, fill: 'var(--fg-2)',
          'font-size': 12, 'font-family': 'Geist Mono, monospace',
        });
        value.textContent = formatNumber(row[1]) + (unit || '');
        svg.append(value);
      });
    },

    /** A small stacked bar for proportions that must sum to 100%. */
    stack(svg, { rows, caption }) {
      const NS = 'http://www.w3.org/2000/svg';
      const width = 720;
      const height = 34 + rows.length * 34;
      svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
      svg.setAttribute('role', 'img');
      if (caption) svg.setAttribute('aria-label', caption);
      const make = (tag, attrs) => {
        const node = document.createElementNS(NS, tag);
        for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
        return node;
      };
      rows.forEach((row, i) => {
        const y = 8 + i * 34;
        const name = make('text', { x: 0, y: y + 16, fill: 'var(--fg-2)', 'font-size': 13 });
        name.textContent = row[0];
        svg.append(name);
        let cursor = 220;
        const totalW = width - cursor - 70;
        for (const part of row[1]) {
          const w = (part[1] / 100) * totalW;
          svg.append(make('rect', {
            x: cursor, y: y + 4, width: Math.max(w - 1.5, 0), height: 16, rx: 2, fill: part[2],
          }));
          cursor += w;
        }
        const value = make('text', {
          x: width - 60, y: y + 17, fill: 'var(--fg-3)', 'font-size': 11,
          'font-family': 'Geist Mono, monospace',
        });
        value.textContent = row[2] || '';
        svg.append(value);
      });
    },
  };

  function formatNumber(value) {
    if (value >= 1000) return (value / 1000).toFixed(value >= 10000 ? 0 : 1) + 'k';
    if (Number.isInteger(value)) return String(value);
    return value.toFixed(1);
  }

  function mount() {
    const main = document.getElementById('main');
    if (!main) return;
    // Header goes before <main>, footer after: that order is what a screen
    // reader and the skip link expect.
    const existingHeader = document.querySelector('.site-header');
    const head = header();
    if (existingHeader) existingHeader.replaceWith(head);
    else document.body.insertBefore(head, main);

    const bar = el('div', { class: 'read-progress', 'aria-hidden': 'true' });
    document.body.insertBefore(bar, main);

    const existingFooter = document.querySelector('.site-footer');
    const foot = footer();
    if (existingFooter) existingFooter.replaceWith(foot);
    else document.body.append(foot);

    wire();

    // Charts are declared in markup as <svg data-chart="line" data-…>, so a page
    // without JavaScript still shows the caption and the numbers in text.
    for (const svg of document.querySelectorAll('svg[data-chart]')) {
      const kind = svg.dataset.chart;
      const source = svg.dataset.series;
      if (!source || !charts[kind]) continue;
      try {
        const parsed = JSON.parse(document.getElementById(source).textContent);
        charts[kind](svg, { ...parsed, caption: svg.getAttribute('aria-label') });
      } catch (error) {
        svg.replaceWith(el('p', {
          class: 'chart-fallback',
          text: 'This chart could not be drawn. Its data is in the table below.',
        }));
      }
    }
  }

  // The catalogue is exported so a page can render "next page" links without
  // repeating the list.
  window.Parley = { PAGES, charts, mount };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
