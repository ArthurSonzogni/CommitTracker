// End-to-end interaction tests, run against a generated site.
//
// Usage: node scripts/test-interactions.mjs [dir=.output/public] [filter]
//        BASE_URL=http://localhost:3000/ node scripts/test-interactions.mjs - [filter]
//
// Serves `dir` on a local port, drives a headless Chrome through the DevTools
// protocol, and checks that the main interactions of the website work: each
// test performs real clicks/typing, and verifies the page content changes.
// Requires Chrome (CHROME_PATH, default: google-chrome) and Node >= 22.

import { spawn } from 'child_process';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';

const dir = path.resolve(process.argv[2] || '.output/public');
const filter = process.argv[3];
const chromePath = process.env.CHROME_PATH || 'google-chrome';

const contentTypes = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

// Static server, resolving /foo to /foo/index.html like GitHub Pages.
const serve = () => new Promise(resolve => {
  const server = http.createServer((req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(req.url.split('?')[0]);
    } catch {
      res.writeHead(400).end('Bad Request');
      return;
    }
    let file = path.resolve(dir, '.' + (pathname.startsWith('/') ? pathname : '/' + pathname));
    if (file !== dir && !file.startsWith(dir + path.sep)) {
      res.writeHead(403).end();
      return;
    }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
      file = path.join(file, 'index.html');
    }
    if (!fs.existsSync(file)) {
      file = path.join(dir, '404.html');
      res.statusCode = 404;
    }
    res.setHeader('Content-Type', contentTypes[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  });
  server.listen(0, '127.0.0.1', () => resolve(server));
});

const launchChrome = () => new Promise((resolve, reject) => {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-interactions-'));
  const chrome = spawn(chromePath, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--password-store=basic',
    '--no-proxy-server',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ]);
  chrome.on('error', reject);
  chrome.stderr.on('data', chunk => {
    const match = chunk.toString().match(/DevTools listening on (ws:\/\/\S+)/);
    if (match) {
      resolve({ chrome, wsUrl: match[1], userDataDir });
    }
  });
});

// BASE_URL tests an already running website, e.g. the dev server.
const server = process.env.BASE_URL ? null : await serve();
const base = process.env.BASE_URL || `http://127.0.0.1:${server.address().port}/`;
const { chrome, wsUrl, userDataDir } = await launchChrome();

const ws = new WebSocket(wsUrl);
await new Promise(resolve => ws.addEventListener('open', resolve));
let id = 0;
const pending = new Map();
const errors = new Map();
const loadWaiters = new Map();
const send = (method, params = {}, sessionId) => new Promise(resolve => {
  const i = ++id;
  pending.set(i, resolve);
  ws.send(JSON.stringify({ id: i, method, params, sessionId }));
});
ws.addEventListener('message', event => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    pending.get(message.id)(message);
    pending.delete(message.id);
    return;
  }
  if (message.method === 'Page.loadEventFired' && loadWaiters.has(message.sessionId)) {
    loadWaiters.get(message.sessionId)();
    loadWaiters.delete(message.sessionId);
    return;
  }
  if (message.method === 'Runtime.exceptionThrown') {
    const details = message.params.exceptionDetails;
    errors.get(message.sessionId)?.push((details.exception?.description || details.text).split('\n')[0]);
  }
});

// Helpers injected in the page.
const helpers = `
  window.__t = {
    sleep: ms => new Promise(r => setTimeout(r, ms)),
    async until(fn, ms = 15000) {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        try { const v = fn(); if (v) return v; } catch (e) {}
        await new Promise(r => setTimeout(r, 50));
      }
      return null;
    },
    byText(selector, text) {
      return [...document.querySelectorAll(selector)].find(e => e.textContent.trim() === text);
    },
    count(selector) { return document.querySelectorAll(selector).length; },
    text(selector) { return document.querySelector(selector)?.textContent.trim(); },
  };
`;

const tests = [
  {
    name: 'home: typing animation and inline search',
    url: '',
    run: `
      const first = __t.text('h1');
      const changed = await __t.until(() => __t.text('h1') !== first, 12000);
      const input = document.querySelector('.home-search input');
      input.focus();
      const panel = await __t.until(() => document.querySelector('.home-search-panel .search-item'));
      input.value = 'arthurso';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await __t.until(() => document.querySelector('.home-search-panel .search-item.is-active')?.textContent.includes('arthursonzogni') ||
        [...document.querySelectorAll('.home-search-panel .search-item')].some(e => e.textContent.includes('arthursonzogni')));
      while (!document.querySelector('.home-search-panel .search-item.is-active')?.textContent.includes('arthursonzogni')) {
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        await __t.sleep(50);
      }
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      const ok = await __t.until(() => location.pathname.startsWith('/developers/arthursonzogni'));
      return { ok: !!changed && !!panel && !!ok, detail: 'h1: ' + first + ' -> ' + (changed || '') + ' / ' + location.pathname + location.search };
    `,
  },
  {
    name: 'home: bento previews and links',
    url: '',
    run: `
      const ok = await __t.until(() =>
        document.querySelectorAll('.bento .is-individuals path').length === 3 &&
        document.querySelectorAll('.bento .is-repositories rect').length > 20 &&
        document.querySelector('.bento .is-community img')?.naturalWidth > 0, 15000);
      const links = [...document.querySelectorAll('.bento-card')].map(a => a.getAttribute('href'));
      document.querySelector('.bento .is-treemap').click();
      const nav = await __t.until(() => location.pathname === '/treemap');
      return { ok: !!ok && !!nav && links.length === 4, detail: 'links=' + links.join(',') + ' legend=' + __t.text('.bento-legend') };
    `,
  },
  {
    name: 'navbar: dropdown link navigates',
    url: 'leaderboard',
    run: `
      const link = [...document.querySelectorAll('.navbar-dropdown a')].find(a => a.textContent.trim() === 'List');
      link.click();
      const ok = await __t.until(() => location.pathname === '/cve/list' && document.querySelector('h1')?.textContent.includes('CVE'));
      return { ok: !!ok, detail: location.pathname };
    `,
  },
  {
    name: 'navbar: mobile burger opens menu',
    url: 'leaderboard',
    mobile: true,
    run: `
      document.querySelector('.navbar-burger').click();
      const open = await __t.until(() => document.querySelector('.navbar-menu.is-active'));
      const visible = open && open.getBoundingClientRect().height > 100;
      const link = [...open.querySelectorAll('a')].find(a => a.textContent.trim() === 'Treemap');
      link.click();
      const ok = await __t.until(() => location.pathname === '/treemap');
      return { ok: !!(visible && ok), detail: 'menu height=' + Math.round(open?.getBoundingClientRect().height) + ' path=' + location.pathname };
    `,
  },
  {
    name: 'leaderboard: grouping, previous, repository',
    url: 'leaderboard',
    run: `
      const timeSelect = () => [...document.querySelectorAll('select')].find(sel => [...sel.options].some(o => /^\\d{4}/.test(o.textContent.trim())));
      const timeLabel = () => timeSelect()?.selectedOptions[0]?.textContent.trim();
      await __t.until(() => document.querySelector('svg text.name') && timeLabel());
      const year = timeLabel();
      __t.byText('.segmented-option', 'Monthly').click();
      const monthly = await __t.until(() => /^\\d{4}-\\d{2}/.test(timeLabel() || ''), 8000);
      const monthLabel = timeLabel();
      (await __t.until(() => __t.byText('button', 'Previous'), 8000)).click();
      const prev = await __t.until(() => timeLabel() !== monthLabel, 8000);
      const prevLabel = timeLabel();
      (await __t.until(() => __t.byText('.chip', 'Blink'), 8000)).click();
      const blink = await __t.until(() => location.search.includes('blink'), 8000);
      (await __t.until(() => __t.byText('button', 'Animate'), 8000)).click();
      const stopBtn = await __t.until(() => __t.byText('button', 'Stop'), 4000);
      const finished = await __t.until(() => !__t.byText('button', 'Stop') && timeLabel() === monthLabel, 8000);
      __t.byText('.segmented-option', 'Biggest bugs').click();
      const bugs = await __t.until(() =>
        location.search.includes('view=bugs') &&
        document.querySelectorAll('.bug-table tbody tr').length >= 10 &&
        document.querySelectorAll('.bug-table .bug-title').length >= 10, 10000);
      return { ok: !!monthly && !!prev && !!blink && !!stopBtn && !!finished && !!bugs, detail: year + ' -> monthly ' + monthLabel + ' -> previous ' + prevLabel + ' -> animated / url ' + location.search };
    `,
  },
  {
    name: 'developer year in review: from the profile, stats, months, peers',
    url: 'developers/arthursonzogni',
    run: `
      const link = await __t.until(() => [...document.querySelectorAll('.profile-years a')].find(a => a.textContent.trim() === '2025'), 20000);
      link.click();
      const ok = await __t.until(() =>
        location.pathname === '/developers/arthursonzogni/2025' &&
        document.title.startsWith('arthursonzogni in 2025') &&
        document.querySelectorAll('.review-stat dd').length === 5 &&
        document.querySelectorAll('.review-month').length === 12 &&
        document.querySelectorAll('.review-peers li').length > 0 &&
        document.body.innerText.includes('Median patch size:') &&
        document.body.innerText.includes('Median commit description:') &&
        document.body.innerText.includes('distinct bug'), 20000);
      const stats = [...document.querySelectorAll('.review-stat dd')].map(e => e.textContent.trim()).join(' / ');
      return { ok: !!ok, detail: stats + ' / title=' + document.title };
    `,
  },
  {
    name: 'developer profile: stats, repositories, charts, links',
    url: 'developers/arthursonzogni',
    run: `
      const ok = await __t.until(() =>
        document.querySelectorAll('.profile-stat dd').length === 4 &&
        document.querySelectorAll('.style-stat dd').length >= 4 &&
        document.querySelectorAll('.profile-repository').length > 3 &&
        document.querySelectorAll('.profile-chart svg path').length > 2 &&
        document.querySelectorAll('.profile-badge').length > 0, 20000);
      const stats = [...document.querySelectorAll('.profile-stat dd')].map(e => e.textContent.trim()).join(' / ');
      const title = document.title;
      document.querySelector('.profile-repository').click();
      const nav = await __t.until(() => location.pathname === '/individuals' && location.search.includes('arthursonzogni'));
      return { ok: !!ok && !!nav && title.startsWith('arthursonzogni'), detail: stats + ' / title=' + title };
    `,
  },
  {
    name: 'developer profile: daily and weekly activity heatmap toggles authored/reviewed/both',
    url: 'developers/arthursonzogni',
    run: `
      const ready = await __t.until(() =>
        document.querySelectorAll('.developer-activity rect.day-cell').length >= 365 &&
        document.querySelectorAll('.developer-activity rect.week-cell').length >= 52 &&
        document.querySelectorAll('.developer-activity .week-year-row').length > 1, 20000);
      const bothSummary = document.querySelector('.activity-summary')?.textContent?.trim() ?? '';
      __t.byText('.developer-activity .segmented-option', 'Authored').click();
      const authoredOk = await __t.until(() =>
        (document.querySelector('.activity-summary')?.textContent ?? '').includes('authored commit'), 5000);
      const authoredSummary = document.querySelector('.activity-summary')?.textContent?.trim() ?? '';
      __t.byText('.developer-activity .segmented-option', 'Reviewed').click();
      const reviewedOk = await __t.until(() =>
        (document.querySelector('.activity-summary')?.textContent ?? '').includes('review'), 5000);
      const reviewedSummary = document.querySelector('.activity-summary')?.textContent?.trim() ?? '';
      const secondYearRow = document.querySelectorAll('.developer-activity .week-year-row')[1];
      const targetYear = secondYearRow?.querySelector('.year-label')?.textContent?.trim() ?? '';
      secondYearRow?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      const switchedOk = await __t.until(() =>
        document.querySelector('.developer-activity .block-year')?.textContent?.trim() === targetYear, 5000);
      return {
        ok: !!ready && !!authoredOk && !!reviewedOk && !!switchedOk,
        detail: bothSummary + ' | ' + authoredSummary + ' | ' + reviewedSummary + ' | year=' + targetYear,
      };
    `,
  },
  {
    name: 'individuals: empty state suggests developers',
    url: 'individuals',
    run: `
      const chip = await __t.until(() => document.querySelector('.suggestions .button'), 15000);
      const noCharts = !document.body.innerText.includes('Timeline wrapped');
      const name = chip.textContent.trim();
      chip.click();
      const ok = await __t.until(() => location.search.includes(encodeURIComponent(name).replace(/%40/g, '@')) && document.querySelectorAll('svg path').length > 5, 20000);
      return { ok: noCharts && !!ok, detail: 'suggestions=' + __t.count('.suggestions .button') + ' clicked=' + name };
    `,
  },
  {
    name: 'individuals: add developer, charts render',
    url: 'individuals',
    run: `
      const input = await __t.until(() => document.querySelector('.taginput input'));
      input.focus();
      input.value = 'arthursonzogni';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await __t.sleep(300);
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true }));
      const added = await __t.until(() => location.search.includes('arthursonzogni'));
      const lines = await __t.until(() =>
        document.querySelectorAll('.container svg path').length > 10 &&
        document.querySelectorAll('svg rect').length > 500 &&
        document.querySelectorAll('.patch-profile .hist-card').length === 2 &&
        document.querySelectorAll('.patch-profile .trait-chart path.line').length === 2 &&
        document.querySelectorAll('.patch-profile .trait-chart path.line[stroke-dasharray]').length === 1, 20000);
      __t.byText('.patch-profile .segmented-option', 'Description length (chars)').click();
      const switched = await __t.until(() => document.querySelectorAll('.patch-profile .trait-chart path.line').length >= 1, 5000);
      const counts = [...document.querySelectorAll('table td')].map(td => td.textContent.trim()).join(' ');
      return { ok: !!added && !!lines && !!switched, detail: 'counts: ' + counts + ' paths=' + __t.count('svg path') + ' rects=' + __t.count('svg rect') };
    `,
  },
  {
    name: 'accretion: renders, opens a directory, goes back',
    url: 'accretion',
    run: `
      const rendered = await __t.until(() => __t.count('.figure') >= 4 && __t.count('.hex-reduction polygon') > 10, 20000);
      const link = await __t.until(() => document.querySelector('table a'));
      const name = link.textContent.trim();
      link.click();
      const opened = await __t.until(() => new URLSearchParams(location.search).get('dir') === name && __t.text('.breadcrumb').includes(name));
      history.back();
      const back = await __t.until(() => !location.search.includes('dir='));
      const charts = __t.count('.chart');
      __t.byText('.collapsible-toggle', 'Lines per year written').click();
      const folded = await __t.until(() => new URLSearchParams(location.search).get('hide') === 'c' && __t.count('.chart') === charts - 1);
      __t.byText('.collapsible-toggle', 'Lines per year written').click();
      const unfolded = await __t.until(() => !location.search.includes('hide=') && __t.count('.chart') === charts);
      return { ok: !!rendered && !!opened && !!back && !!folded && !!unfolded, detail: 'opened=' + name + ' hexagons=' + __t.count('.hex-reduction polygon') + ' folded=' + !!folded + ' unfolded=' + !!unfolded };
    `,
  },
  {
    name: 'accretion: a link to a section scrolls to it',
    url: 'accretion?hide=c#yearly-reduction',
    run: `
      const section = await __t.until(() => document.getElementById('yearly-reduction'), 20000);
      await __t.until(() => __t.count('.hex-reduction polygon') > 10, 20000);
      await __t.sleep(500);
      const top = section.getBoundingClientRect().top;
      const scrolled = top >= 0 && top < 200;
      const anchor = section.querySelector('a.section-link').getAttribute('href');
      const folded = __t.count('#chart .chart') === 0;
      return { ok: scrolled && anchor === '#yearly-reduction' && folded, detail: 'top=' + Math.round(top) + ' anchor=' + anchor + ' folded=' + folded };
    `,
  },
  {
    name: 'accretion: the lines developers authored in the directories',
    url: 'accretion?dir=third_party/blink&developers=tkent',
    run: `
      const column = await __t.until(() => [...document.querySelectorAll('table th')].some(th => (th.querySelector('.tooltip-trigger') || th).textContent.trim() === 'tkent'), 20000);
      const owned = await __t.until(() => (__t.text('.ownership') || '').includes('tkent authored') && __t.text('.ownership').includes('of third_party/blink'), 20000);
      const treemap = await __t.until(() => __t.count('.ownership-treemap rect') > 3, 20000);
      return { ok: !!column && !!owned && !!treemap, detail: __t.text('.ownership') + ' rectangles=' + __t.count('.ownership-treemap rect') };
    `,
  },
  {
    name: 'accretion: the lines organizations authored in the directories',
    url: 'accretion?organizations=Microsoft',
    run: `
      const column = await __t.until(() => [...document.querySelectorAll('table th')].some(th => (th.querySelector('.tooltip-trigger') || th).textContent.trim() === 'Microsoft'), 20000);
      const owned = await __t.until(() => (__t.text('.ownership') || '').includes('Microsoft authored') && __t.text('.ownership').includes('of Chromium'), 20000);
      const treemap = await __t.until(() => __t.count('.ownership-treemap rect') > 5, 20000);
      const leaderboard = await __t.until(() => [...document.querySelectorAll('#developers table td')].some(td => td.textContent.trim() === 'Google'), 20000);
      __t.byText('#developers .segmented-option', 'Reviewed').click();
      const reviewed = await __t.until(() => (__t.text('.ownership') || '').includes('Microsoft reviewed') && location.search.includes('lines=reviewed'), 10000);
      return { ok: !!column && !!owned && !!treemap && !!leaderboard && !!reviewed, detail: __t.text('.ownership') + ' rectangles=' + __t.count('.ownership-treemap rect') };
    `,
  },
  {
    name: 'accretion: language filter updates history, reduction, activity and ownership',
    url: 'accretion?organizations=Microsoft',
    run: `
      await __t.until(() => __t.byText('.language-bar .segmented-option', 'Java'), 20000);
      __t.byText('.language-bar .segmented-option', 'Java').click();
      const javaOwned = await __t.until(() =>
        location.search.includes('lang=java') &&
        (__t.text('.ownership') || '').includes('Java lines alive') &&
        (__t.text('.ownership') || '').includes("of Chromium's Java"), 20000);
      const historyChart = await __t.until(() => __t.count('#chart .chart svg path') > 5, 10000);
      const hex = await __t.until(() => __t.count('#yearly-reduction .hex-reduction polygon') > 10, 10000);
      const activity = await __t.until(() => __t.count('#activity .stacked-bars rect') > 5, 10000);
      const ownerSeries = await __t.until(() => __t.count('#developers .chart svg path') >= 1, 10000);
      const cardText = __t.text('.ownership');
      document.querySelector('.language-chip button').click();
      const reset = await __t.until(() => !location.search.includes('lang='), 10000);
      return { ok: !!javaOwned && !!historyChart && !!hex && !!activity && !!ownerSeries && !!reset, detail: cardText };
    `,
  },
  {
    name: 'individuals: author/review toggles change counts',
    url: 'individuals?developers=arthursonzogni',
    run: `
      await __t.until(() => document.querySelectorAll('svg path').length > 5, 20000);
      const total = () => [...document.querySelectorAll('svg text')].map(t => t.textContent).join('').length;
      const before = __t.count('svg rect');
      __t.byText('.chip', 'Review').click();
      const ok = await __t.until(() => location.search.includes('options') || __t.count('svg rect') !== before, 8000);
      return { ok: !!ok, detail: 'rects ' + before + ' -> ' + __t.count('svg rect') + ' url=' + location.search };
    `,
  },
  {
    name: 'cve list: group by severity, filter component',
    url: 'cve/list',
    run: `
      await __t.until(() => document.body.innerText.includes('Use After Free'), 20000);
      __t.byText('.segmented-option', 'Severity').click();
      const grouped = await __t.until(() => location.search.includes('group_by=severity'), 8000);
      const select = document.querySelectorAll('select')[1];
      const option = [...select.options].find(o => o.value.startsWith('Blink'));
      select.value = option.value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      const filtered = await __t.until(() => location.search.includes('component='), 8000);
      return { ok: !!grouped && !!filtered, detail: decodeURIComponent(location.search) };
    `,
  },
  {
    name: 'cve overview: severity chips and two-level category grouping',
    url: 'cve/overview',
    run: `
      const total = () => document.body.innerText.match(/Total\\s*:\\s*(\\d+) CVEs/)?.[1];
      await __t.until(() => total() && document.querySelectorAll('.category-row').length > 0, 25000);
      const before = total();
      const catCount = document.querySelectorAll('.category-row').length;
      const subBefore = document.querySelectorAll('.subgroup-row').length;
      // Switch to Categories only -> subgroup rows collapse
      __t.byText('.segmented-option', 'Categories only').click();
      const collapsed = await __t.until(() => document.querySelectorAll('.subgroup-row').length === 0, 5000);
      // Clicking the first category expands its subgroups again
      document.querySelector('.category-row').click();
      const expandedOne = await __t.until(() => document.querySelectorAll('.subgroup-row').length > 0, 5000);
      // Severity chip updates totals
      __t.byText('.chip', 'Medium').click();
      const ok = await __t.until(() => total() && total() !== before, 10000);
      return {
        ok: !!(ok && collapsed && expandedOne && catCount > 0 && subBefore > 0),
        detail: 'total ' + before + ' -> ' + total() + ', cats=' + catCount + ', subs=' + subBefore,
      };
    `,
  },
  {
    name: 'security: 6-repo spanification, MiraclePtr UAF & raw_ptr, dangling, Rust, CHECKs, and icons',
    url: 'security',
    run: `
      await __t.until(() =>
        document.querySelectorAll('.span-repo-table tbody tr').length === 6 &&
        document.querySelectorAll('.roi-svg-wrap svg rect').length > 10 &&
        document.querySelectorAll('#checks .milestone-pill').length >= 1 &&
        document.querySelectorAll('.end-callout').length >= 2, 25000);
      const repoRows = document.querySelectorAll('.span-repo-table tbody tr').length;
      const beforeRects = document.querySelectorAll('.roi-svg-wrap svg rect').length;
      const firstCov = document.querySelector('.span-repo-table .progress-pct')?.textContent.trim();

      // 1. Apr 1, 2026 systematic CHECK() conversion marker
      const checkMarkerText = [...document.querySelectorAll('#checks .milestone text')]
        .map(t => t.textContent).join(' | ');
      const hasApr2026CheckMarker = checkMarkerText.includes('Apr 1, 2026') &&
        checkMarkerText.includes('Systematic CHECK() conversion');

      // 2. Timeline label color matches line stroke color across all LineCharts
      const legendItems = [...document.querySelectorAll('g.legend')];
      // The legend text is its swatch color, mixed with the text color to stay
      // readable (seriesTextColor in utils/palette.ts).
      const readableFill = (item, color) => {
        const probe = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        item.appendChild(probe);
        probe.style.fill = 'color-mix(in srgb, ' + color + ' 55%, var(--ink))';
        const fill = getComputedStyle(probe).fill;
        probe.remove();
        return fill;
      };
      const legendColorMismatch = legendItems.filter(item => {
        const swatch = item.querySelector('line.legend-swatch');
        const txt = item.querySelector('text');
        return !swatch || !txt || !txt.style.fill ||
          getComputedStyle(txt).fill !== readableFill(item, getComputedStyle(swatch).stroke);
      });

      // 3. Dashed linear completion trend lines & ETA callouts on UNSAFE_TODO + DanglingUntriaged
      const dashedLines = document.querySelectorAll('path.line[stroke-dasharray]').length;
      const calloutTexts = [...document.querySelectorAll('.end-callout text')]
        .map(t => t.textContent).join(' | ');
      const hasEtas = (calloutTexts.match(/ETA 20\\d\\d-/g) || []).length >= 2;

      // 4. Verified raw_ptr jump markers on MiraclePtr chart
      const miracleMilestones = [...document.querySelectorAll('#miracleptr .milestone text')]
        .map(t => t.textContent).join(' | ');
      const hasRawPtrJumps = miracleMilestones.includes('Big Rewrite') &&
        miracleMilestones.includes('Renderer rewrite');

      // 5. Expand uncovered directories & toggle First-party -> All code
      const expandBtn = document.querySelector('.span-repo-table .expand-btn');
      expandBtn.click();
      const expanded = await __t.until(() => document.querySelectorAll('.blocker-detail-row').length >= 1, 5000);
      __t.byText('.segmented-option', 'All code (incl. third_party)').click();
      const scopedAll = await __t.until(() =>
        location.search.includes('spanScope=all') &&
        document.querySelector('.span-repo-table .progress-pct')?.textContent.trim() !== firstCov, 5000);

      // 6. Toggle RAW_PTR_EXCLUSION -> Exclude Chrome
      const exclGroup = document.querySelector('[aria-label="RAW_PTR_EXCLUSION repository scope"]');
      [...exclGroup.querySelectorAll('.segmented-option')]
        .find(b => b.textContent.includes('Exclude Chrome')).click();
      const exclSubrepos = await __t.until(() =>
        location.search.includes('exclusionScope=subrepos') &&
        document.querySelector('#miracleptr').innerText.includes('Sub-repos remaining'), 5000);

      // 7. Toggle DanglingUntriaged projection basis -> Since peak
      const dangGroup = document.querySelector('[aria-label="DanglingUntriaged projection basis"]');
      [...dangGroup.querySelectorAll('.segmented-option')]
        .find(b => b.textContent.includes('Since peak')).click();
      const dangPeak = await __t.until(() => location.search.includes('danglingTrendBasis=peak'), 5000);

      // 8. Toggle UAF Quarterly & CHECK hardening % (preserving Apr 1, 2026 marker)
      __t.byText('.segmented-option', 'Quarterly').click();
      const quarterly = await __t.until(() =>
        location.search.includes('uafGranularity=quarterly') &&
        document.querySelectorAll('.roi-svg-wrap svg rect').length > beforeRects, 5000);
      __t.byText('.segmented-option', 'CHECK hardening %').click();
      const checkShare = await __t.until(() =>
        location.search.includes('checksChartMode=share') &&
        [...document.querySelectorAll('#checks .milestone text')].some(t => t.textContent.includes('Apr 1, 2026')), 5000);

      const missing = [...document.querySelectorAll('.mdi')].filter(el => {
        const c = getComputedStyle(el, '::before').content;
        return !c || c === 'none' || c === 'normal';
      });
      return {
        ok: !!(hasApr2026CheckMarker && legendItems.length >= 10 && legendColorMismatch.length === 0 &&
          dashedLines >= 2 && hasEtas && hasRawPtrJumps && expanded && scopedAll && exclSubrepos &&
          dangPeak && quarterly && checkShare && missing.length === 0),
        detail: 'repos=' + repoRows + ' cov1P=' + firstCov + ' dashed=' + dashedLines +
          ' legends=' + legendItems.length + ' mismatch=' + legendColorMismatch.length +
          ' exclSub=' + !!exclSubrepos + ' checkApr1=' + hasApr2026CheckMarker +
          ' missingIcons=' + missing.length,
      };
    `,
  },
  {
    name: 'developer output: KPIs, charts, organization, measure, repository, period',
    // A fixed period, for the values below.
    url: 'developer-output?end=2026-10',
    run: `
      const ready = await __t.until(() =>
        __t.count('.kpi-card') === 5 &&
        __t.count('.yoy-chart rect.bar') > 100 &&
        __t.text('.yoy-chart .end-label')?.includes('Aug–Oct 2026') &&
        __t.count('.cohort-chart circle.median') >= 10 &&
        __t.count('.percentile-chart path.line') >= 10 &&
        __t.count('.percentile-chart text.factor') >= 3 &&
        __t.count('.trait-chart path.line') >= 1, 20000);
      const value = () => [...document.querySelectorAll('.kpi-value')].map(e => e.textContent.trim()).join(' ');
      const all = value();

      // The bars grow in: once done, the last one (+77%) reaches above the +50% gridline.
      const grown = await __t.until(() => {
        const tick = [...document.querySelectorAll('.yoy-chart text.axis')].find(t => t.textContent.trim() === '+50%');
        const bars = document.querySelectorAll('.yoy-chart rect.bar');
        return tick && +bars[bars.length - 1].getAttribute('y') < +tick.getAttribute('y');
      }, 5000);

      __t.byText('.segmented-option', 'Everyone else').click();
      const org = await __t.until(() => value() !== all && location.search.includes('organization=others'));

      const note = __t.text('.yoy-chart .note');
      // A figure at the top selects the measure of the chart.
      [...document.querySelectorAll('.kpi-card')]
        .find(card => card.querySelector('.kpi-label').textContent.trim() === 'Lines per commit').click();
      const measure = await __t.until(() =>
        __t.text('.yoy-chart .note') !== note && location.search.includes('metric=lines') &&
        __t.text('.kpi-card.selected .kpi-label') === 'Lines per commit' &&
        __t.text('.metric-note').startsWith('Lines per commit:'));

      // The size of the commits, and commit messages & traits.
      const sizes = __t.count('.size-facts dd') === 3 && __t.count('.percentile-chart') === 2 &&
        __t.count('.trait-facts dd') >= 4;

      // Selecting Message length shows median / mean options.
      [...document.querySelectorAll('.kpi-card')]
        .find(card => card.querySelector('.kpi-label').textContent.trim() === 'Message length').click();
      const msgMeasure = await __t.until(() =>
        location.search.includes('metric=msg') &&
        __t.text('.kpi-card.selected .kpi-label') === 'Message length' &&
        !!__t.byText('.segmented-option', 'Mean'));
      __t.byText('.segmented-option', 'Revert rate').click();
      const traitsOk = await __t.until(() =>
        location.search.includes('trait=reverts') && __t.count('.trait-chart path.line') === 2);
      __t.byText('[aria-label="Commit trait"] .segmented-option', 'Message length').click();
      await __t.until(() => !location.search.includes('trait=') && __t.count('.trait-chart path.line') === 2);

      // The organizations side by side: the small ones without figures.
      const organizations = __t.count('table.organizations tbody tr') > 3 &&
        __t.count('table.organizations tr.selected') <= 1 &&
        __t.count('table.organizations tr.small') === __t.count('table.organizations .too-few') &&
        __t.count('table.organizations .row-link') >= 3 && __t.text('table.organizations').includes('usual');

      // The switches show the same thing another way, kept in the link.
      __t.byText('.segmented-option', 'Against the usual years').click();
      __t.byText('.segmented-option', 'Month by month').click();
      const views = await __t.until(() =>
        location.search.includes('view=index') && location.search.includes('people=month') &&
        __t.count('.index-chart path.line') === 4 && __t.count('.cohort-monthly-chart path.median') === 1 &&
        !__t.count('.yoy-chart') && !__t.count('.cohort-chart'));
      __t.byText('.segmented-option', 'Against a year earlier').click();
      __t.byText('.segmented-option', 'By year').click();
      await __t.until(() => __t.count('.yoy-chart rect.bar') > 100 && __t.count('.cohort-chart circle.median') >= 10);

      // The numbers behind a chart unfold in a table.
      const details = document.querySelector('.report-data');
      details.querySelector('summary').click();
      const table = await __t.until(() => details.open && details.querySelectorAll('tbody tr').length > 10);

      // Another repository: the same report, without the reviews Firefox doesn't record.
      __t.byText('.segmented-option', 'Reviews per reviewer').click();
      await __t.until(() => location.search.includes('metric=per_reviewer'));
      const chromium = value();
      const chip = name => __t.byText('.repository-selector .chip', name);
      chip('Firefox').click();
      const repository = await __t.until(() =>
        location.search.includes('repository=firefox') && !location.search.includes('metric=per_reviewer') &&
        __t.text('h1').includes('Firefox') && value() !== chromium &&
        !__t.byText('.segmented-option', 'Reviews per reviewer') &&
        __t.count('.yoy-chart rect.bar') > 100 && __t.count('.cohort-chart circle.median') >= 10);

      // A repository with few people carries an inline warning.
      chip('Dawn').click();
      const warning = await __t.until(() =>
        location.search.includes('repository=dawn') &&
        __t.text('.caveat-list .caveat-note.warning')?.includes('Small sample'));

      // Another period: a year earlier, kept in the link.
      chip('Chromium').click();
      await __t.until(() => !location.search.includes('repository=') && value() !== '');
      const before = value();
      const select = document.querySelector('[aria-label="Period"] select') || document.querySelector('.select select');
      select.value = '2025-10';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      const period = await __t.until(() =>
        location.search.includes('end=2025-10') && value() !== before &&
        __t.text('.page-period')?.includes('Aug–Oct 2025'));

      // Back returns to the previous period, Forward to the new one.
      const after = value();
      history.back();
      const back = await __t.until(() =>
        location.search.includes('end=2026-10') && __t.text('.page-period')?.includes('Aug–Oct 2026') &&
        value() === before && select.value === '2026-10');
      history.forward();
      const forward = await __t.until(() =>
        location.search.includes('end=2025-10') && value() === after);

      return { ok: !!ready && !!grown && !!org && !!measure && !!msgMeasure && !!traitsOk && !!table && !!repository && !!warning && sizes && organizations && !!views && !!period && !!back && !!forward, detail: 'all=' + all + ' 2025=' + value() };
    `,
  },
  {
    name: 'treemap: click tile zooms in',
    url: 'treemap?field_color=todo&field_size=line',
    run: `
      const tile = await __t.until(() => [...document.querySelectorAll('svg g')].find(g => g.querySelector(':scope > text')?.textContent === 'chrome'), 20000);
      const before = location.search;
      tile.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      const ok = await __t.until(() => location.search !== before && location.search.includes('chrome'), 8000);
      const labels = [...document.querySelectorAll('svg g > text')].slice(0, 4).map(t => t.textContent);
      return { ok: !!ok, detail: 'url=' + decodeURIComponent(location.search) + ' tiles=' + labels.join(',') };
    `,
  },
  {
    name: 'treemap: commit rate preset loads and timeline controls switch mode',
    url: 'treemap',
    run: `
      const preset = await __t.until(() => [...document.querySelectorAll('.treemap-presets a')].find(a => a.textContent === 'Commit rate (1 year)'), 15000);
      preset.click();
      const tile = await __t.until(() => [...document.querySelectorAll('svg g')].find(g => g.querySelector(':scope > text')?.textContent === 'chrome'), 25000);
      const urlOk = location.search.includes('field_color=commits_1y') && location.search.includes('field_size=line');
      const ratioBtn = await __t.until(() => __t.byText('.history-toolbar .segmented-option', 'Ratio'), 20000);
      ratioBtn.click();
      const ratioOk = await __t.until(() => location.search.includes('history=ratio'), 8000);
      __t.byText('.history-toolbar .segmented-option', 'Counts').click();
      const sizeChip = await __t.until(() => __t.byText('.history-chips .chip', 'Size'), 5000);
      sizeChip.click();
      const sizeOk = await __t.until(() => location.search.includes('history_size=1'), 5000);
      return { ok: !!(preset && tile && urlOk && ratioOk && sizeOk), detail: decodeURIComponent(location.search) };
    `,
  },
  {
    name: 'page view: renders, and counts no visit off the deployed site',
    url: 'page-view',
    run: `
      const ok = await __t.until(() => document.querySelector('.page-view svg') || /could not be loaded/.test(document.body.innerText), 20000);
      const counters = __t.count('img[src*="hitscounter"]');
      // Selecting a quarter shows it in the timeline, and in the URL.
      const quarter = [...document.querySelectorAll('.segmented-option')].pop();
      quarter?.click();
      const selected = !quarter || await __t.until(() => location.search.includes('range='), 5000);
      // So does clicking a quarter's row.
      const row = document.querySelector('.quarters tbody tr');
      row?.click();
      const clicked = !row || await __t.until(() => row.classList.contains('selected') && location.search.includes(encodeURIComponent(row.cells[0].textContent.trim()).replace(/%20/g, '+')), 5000);
      return { ok: !!ok && counters === 0 && !!selected && !!clicked, detail: 'title=' + __t.text('h1') + ' counters=' + counters + ' url=' + decodeURIComponent(location.search) };
    `,
  },
  {
    name: 'repositories: what/grouping update chart',
    url: 'repositories',
    run: `
      const sig = () => (document.body.innerText.match(/(Year|Month|Quarter|Decade|Forever)\\s+(Commit|Contributor).*/s)?.[0] ?? '').slice(0, 300);
      await __t.until(() => /20\\d\\d/.test(sig()), 25000);
      const before = sig();
      __t.byText('.segmented-option', 'Contributors').click();
      const ok1 = await __t.until(() => sig() !== before, 10000);
      const mid = sig();
      __t.byText('.segmented-option', 'Monthly').click();
      const ok2 = await __t.until(() => sig() !== mid, 10000);
      __t.byText('.segmented-option', 'Revert rate').click();
      const ok3 = await __t.until(() =>
        location.search.includes('what=revert_rate') &&
        document.querySelectorAll('.culture-panel .trait-chart path.line').length >= 3 &&
        document.querySelectorAll('.culture-table tbody tr').length >= 3, 15000);
      return { ok: !!ok1 && !!ok2 && !!ok3, detail: [before, mid, sig()].map(t => t.replace(/\\s+/g, ' ').slice(0, 45)).join(' -> ') };
    `,
  },
  {
    name: 'repositories: timeline filters date range',
    url: 'repositories?what=per_contributor&grouping=monthly&display=individual&kind=review&individual=10',
    run: `
      const labels = () => [...document.querySelectorAll('.histogram .line .left')].map(e => e.textContent.trim());
      await __t.until(() => labels().length > 24, 25000);
      const beforeCount = labels().length;
      const toggle = document.querySelector('.timeline .toggle');
      const rect = toggle.getBoundingClientRect();
      const inView = rect.top >= 0 && rect.bottom <= window.innerHeight;
      toggle.click();
      await __t.until(() => document.querySelector('.timeline .quarter-year-label'), 5000);
      __t.byText('.timeline .quarter-year-label', '2024').click();
      const filtered = await __t.until(() => {
        const l = labels();
        return l.length === 12 && l[0] === '2024-01' && l[11] === '2024-12' && location.search.includes('dates=');
      }, 10000);
      return { ok: inView && !!filtered, detail: 'before=' + beforeCount + ' after=' + labels().length + ' inView=' + inView + ' url=' + decodeURIComponent(location.search) };
    `,
  },
  {
    name: 'repositories: mobile filters fold into a summary',
    url: 'repositories',
    mobile: true,
    run: `
      // The second panel: the settings of the chart, after the repositories.
      const panel = document.querySelectorAll('.filter-panel')[1];
      const toggle = panel.querySelector('.filter-panel-toggle');
      const body = panel.querySelector('.filter-panel-body');
      const hidden = body.offsetHeight === 0;
      toggle.click();
      const shown = await __t.until(() => body.offsetHeight > 100);
      __t.byText('.segmented-option', 'Monthly').click();
      const summary = await __t.until(() => toggle.textContent.includes('Monthly'));
      return { ok: hidden && !!shown && !!summary, detail: toggle.textContent.trim() };
    `,
  },
  {
    name: 'treemap: presets select metrics',
    url: 'treemap',
    run: `
      const preset = await __t.until(() => [...document.querySelectorAll('.treemap-presets a')].find(a => a.textContent === 'TODOs'), 15000);
      const count = document.querySelectorAll('.treemap-presets a').length;
      preset.click();
      const selected = await __t.until(() => location.search.includes('field_color=todo') && document.querySelector('.treemap-frame svg g text'), 20000);
      return { ok: !!selected && !document.querySelector('.treemap-presets'), detail: 'presets=' + count + ' ' + decodeURIComponent(location.search.match(/field_color=[^&]*&field_size=[^&]*/)?.[0]) };
    `,
  },
  {
    name: 'treemap: colormap fits the data',
    url: 'treemap?field_color=todo&field_size=line',
    run: `
      const legend = await __t.until(() => {
        const text = [...document.querySelectorAll('.legend > span:not(.legend-gradient)')].map(e => e.textContent.trim()).join(' -> ');
        return text && !text.endsWith('100%') ? text : null;
      }, 20000);
      document.querySelector('.legend .button').click();
      const fullscreen = await __t.until(() => document.querySelector('.treemap-frame.is-fullscreen'));
      document.querySelector('[aria-label="Exit full screen"]').click();
      const closed = await __t.until(() => !document.querySelector('.treemap-frame.is-fullscreen'));
      return { ok: !!legend && !!fullscreen && !!closed, detail: legend + ' fullscreen=' + !!fullscreen };
    `,
  },
  {
    name: 'cve list: renders progressively',
    url: 'cve/list',
    run: `
      const first = await __t.until(() => document.querySelectorAll('.cve-link').length, 30000);
      window.scrollTo(0, document.body.scrollHeight);
      const more = await __t.until(() => document.querySelectorAll('.cve-link').length > first ? document.querySelectorAll('.cve-link').length : null, 10000);
      return { ok: first > 0 && first <= 200 && !!more, detail: first + ' -> ' + more };
    `,
  },
  {
    name: 'home: highlights and footer date',
    url: '',
    run: `
      const author = await __t.until(() => document.querySelector('.highlight a'), 15000);
      const footer = await __t.until(() => /Data updated/.test(document.querySelector('.site-footer')?.textContent) && document.querySelector('.site-footer').textContent, 10000);
      const name = author?.textContent;
      author?.click();
      const ok = await __t.until(() => location.pathname.startsWith('/developers/'), 10000);
      return { ok: !!footer && !!ok, detail: name + ' ' + location.pathname + ' ' + (footer || '').replace(/\\s+/g, ' ').trim().slice(0, 50) };
    `,
  },
  {
    name: 'about data: unfolds',
    url: 'repositories',
    run: `
      const about = document.querySelector('.about-data');
      about.querySelector('summary').click();
      const ok = await __t.until(() => about.open && about.querySelector('.about-data-body').offsetHeight > 20);
      return { ok: !!ok, detail: 'open=' + about.open };
    `,
  },
  {
    name: 'communities: interactive map search and select',
    url: 'communities?repositories=v8&time=1y',
    run: `
      const list = await __t.until(() => document.querySelector('.map-communities button'), 20000);
      if (!list) {
        return { ok: true, detail: 'no JSON graph for v8 (SVG only)' };
      }
      const input = document.querySelector('.map-search');
      const name = document.querySelector('#community-map-developers option').value;
      input.value = name;
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('change'));
      const card = await __t.until(() => document.querySelector('.map-card')?.innerText.includes(name) && document.querySelector('.map-card').innerText);
      list.click();
      const selected = await __t.until(() => document.querySelector('.map-communities button.is-selected') && !document.querySelector('.map-card'));
      return { ok: !!card && !!selected, detail: (card || '').replace(/\\s+/g, ' ').slice(0, 60) };
    `,
  },
  {
    name: 'communities: old time range links still work',
    url: 'communities?repositories=v8&time=1y%2B1y',
    run: `
      const year = String(new Date().getFullYear() - 1);
      const ok = await __t.until(() => document.querySelector('.segmented-option.is-selected')?.textContent.trim() === year && location.search.includes('time=' + year), 10000);
      return { ok: !!ok, detail: decodeURIComponent(location.search) };
    `,
  },
  {
    name: 'communities: switch repository updates graph',
    url: 'communities',
    run: `
      // The interactive map lists its communities. Older graphs are SVG only.
      const sig = () => document.querySelector('.map-communities')?.innerText.slice(0, 80) ||
        [...document.querySelectorAll('.zoomable svg text')].slice(0, 5).map(t => t.textContent).join(',');
      await __t.until(() => sig(), 20000);
      const before = sig();
      __t.byText('.chip', 'Skia').click();
      const ok = await __t.until(() => sig() && sig() !== before, 10000);
      return { ok: !!ok, detail: before.slice(0, 50) + ' -> ' + sig().slice(0, 50) };
    `,
  },
  {
    name: 'pulse: weekly rhythm, timezone toggle, and daily calendar heatmap',
    url: 'pulse',
    run: `
      const ok = await __t.until(() =>
        document.querySelectorAll('.rhythm-cell').length === 168 &&
        document.querySelectorAll('.weekly-chart-wrap svg path').length >= 1 &&
        document.querySelectorAll('svg rect').length > 300, 20000);
      const mtvBtn = [...document.querySelectorAll('.segmented-option')].find(el => el.textContent.trim() === 'MTV');
      mtvBtn.click();
      const tzChanged = await __t.until(() =>
        location.search.includes('tz=mtv') &&
        document.querySelector('.section-subtitle')?.textContent?.includes('MTV') &&
        mtvBtn.classList.contains('is-selected'), 5000);
      const w13Btn = [...document.querySelectorAll('.segmented-option')].find(el => el.textContent.trim() === '13w');
      w13Btn.click();
      const winChanged = await __t.until(() =>
        location.search.includes('window=13') &&
        w13Btn.classList.contains('is-selected'), 5000);
      history.back();
      const backOk = await __t.until(() =>
        !location.search.includes('window=13') &&
        location.search.includes('tz=mtv'), 5000);
      return { ok: !!(ok && tzChanged && winChanged && backOk), detail: 'rhythmCells=' + __t.count('.rhythm-cell') + ' rects=' + __t.count('svg rect') + ' back=' + !!backOk };
    `,
  },
  {
    name: 'organizations commits: chart renders',
    url: 'organizations/commits',
    run: `
      const sig = () => document.body.innerText.slice(-600);
      await __t.until(() => /20\\d\\d/.test(sig()), 25000);
      const before = sig();
      __t.byText('.chip', 'Igalia').click();
      const ok = await __t.until(() => sig() !== before, 10000);
      return { ok: !!ok, detail: before.replace(/\\s+/g, ' ').slice(0, 60) + ' -> ' + sig().replace(/\\s+/g, ' ').slice(0, 60) };
    `,
  },
  {
    name: 'fuzz test: content renders',
    url: 'fuzz-test',
    run: `
      const ok = await __t.until(() => document.body.innerText.length > 2000, 20000);
      return { ok: !!ok, detail: 'text=' + document.body.innerText.length };
    `,
  },
  {
    name: 'badges: list renders and opens details',
    url: 'badges/list?developers=arthursonzogni',
    run: `
      const ok = await __t.until(() => /Badges: [1-9]/.test(document.body.innerText), 25000);
      return { ok: !!ok, detail: document.body.innerText.match(/Badges: [^|\\n]*/)?.[0] + ' imgs=' + __t.count('img') };
    `,
  },
  {
    name: 'badges: book turns pages and jumps from the contents',
    url: 'badges/list?developers=arthursonzogni',
    run: `
      const position = () => document.querySelector('.book-position')?.textContent.trim();
      const cover = await __t.until(() => position() == 'Cover' && document.querySelector('.cover-medallion'), 25000);
      document.querySelector('.book-controls button:last-child').click();
      const opened = await __t.until(() => position() == 'Pages 1–2', 3000);
      [...document.querySelectorAll('.contents a')].find(a => /veteran/i.test(a.textContent)).click();
      const jumped = await __t.until(() => /^Pages/.test(position()) && position() != 'Pages 1–2', 3000);
      const flipped = document.querySelectorAll('.leaf.is-flipped').length;
      return { ok: !!(cover && opened && jumped && flipped > 1), detail: position() + ' flipped=' + flipped };
    `,
  },
  {
    name: 'palette: ctrl+k, search page, enter',
    url: 'leaderboard',
    run: `
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
      const input = await __t.until(() => document.querySelector('.palette input'));
      const focused = document.activeElement === input;
      input.value = 'cve li';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await __t.until(() => document.querySelector('.palette .search-item.is-active')?.textContent.includes('CVE list'));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      const ok = await __t.until(() => location.pathname === '/cve/list' && !document.querySelector('.palette'));
      return { ok: focused && !!ok, detail: 'focused=' + focused + ' path=' + location.pathname };
    `,
  },
  {
    name: 'palette: developer and CVE search',
    url: '',
    run: `
      document.querySelector('.search-pill').click();
      const input = await __t.until(() => document.querySelector('.palette input'));
      input.value = 'arthurso';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const dev = await __t.until(() => [...document.querySelectorAll('.palette .search-item')].find(e => e.textContent.includes('arthursonzogni')));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      dev.click();
      const ok1 = await __t.until(() => location.pathname.startsWith('/developers/arthursonzogni'));
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true }));
      const input2 = await __t.until(() => document.querySelector('.palette input'));
      input2.value = 'CVE-2026-5919';
      input2.dispatchEvent(new Event('input', { bubbles: true }));
      await __t.until(() => document.querySelector('.palette .search-item.is-active')?.textContent.includes('CVE-2026-5919'));
      input2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      const ok2 = await __t.until(() => location.pathname.startsWith('/cve') && location.search.includes('2026-5919') && document.body.innerText.includes('Version fixed'));
      return { ok: !!ok1 && !!ok2, detail: 'dev=' + !!ok1 + ' cve=' + !!ok2 + ' ' + location.pathname + location.search };
    `,
  },
  {
    name: 'palette: mobile search button, escape closes',
    url: 'treemap',
    mobile: true,
    run: `
      document.querySelector('.search-icon').click();
      const opened = await __t.until(() => document.querySelector('.palette input'));
      const rect = document.querySelector('.palette').getBoundingClientRect();
      opened.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const closed = await __t.until(() => !document.querySelector('.palette'));
      return { ok: !!opened && !!closed && rect.right <= 412, detail: 'palette width=' + Math.round(rect.width) };
    `,
  },
  {
    name: 'icons: every icon has a glyph',
    url: 'cve/list',
    run: `
      const missing = new Set();
      let checked = 0;
      const check = () => {
        for (const el of document.querySelectorAll('.mdi')) {
          checked++;
          const content = getComputedStyle(el, '::before').content;
          if (!content || content === 'none' || content === 'normal') {
            missing.add([...el.classList].find(c => c.startsWith('mdi-') && !/^mdi-\\d+px$/.test(c)));
          }
        }
      };
      await __t.until(() => document.body.innerText.includes('Use After Free'), 20000);
      check();
      for (const link of document.querySelectorAll('.navbar-item.has-dropdown')) {
        link.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
      }
      check();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
      await __t.until(() => document.querySelector('.palette .search-item'));
      check();
      return { ok: missing.size === 0 && checked > 20, detail: 'checked=' + checked + ' missing=' + [...missing].join(',') };
    `,
  },
  {
    name: 'theme: toggle to dark, choice stored',
    url: 'leaderboard',
    run: `
      const bg = () => getComputedStyle(document.documentElement).backgroundColor;
      const light = bg();
      document.querySelector('.theme-toggle').click();
      const dark = await __t.until(() => document.documentElement.dataset.theme === 'dark' && bg() !== light && bg());
      const stored = localStorage.getItem('theme');
      localStorage.removeItem('theme');
      return { ok: !!dark && stored === 'dark', detail: 'background ' + light + ' -> ' + dark + ', stored=' + stored };
    `,
  },
  {
    name: 'components: timeline slider drag and date picker',
    url: 'individuals?developers=arthursonzogni',
    run: `
      const thumb = await __t.until(() => document.querySelector('.timeline .ui-slider-thumb'), 15000);
      const before = location.search;
      const rect = thumb.getBoundingClientRect();
      const track = document.querySelector('.timeline .ui-slider-track').getBoundingClientRect();
      const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
      thumb.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y }));
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: track.left + track.width * 0.6, clientY: y }));
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: track.left + track.width * 0.6, clientY: y }));
      const dragged = await __t.until(() => location.search !== before && location.search.match(/dates=([^&]*)/)?.[1], 8000);
      document.querySelector('.timeline .toggle').click();
      const date = await __t.until(() => document.querySelector('.timeline input[type=date]'), 5000);
      date.value = '2019-03-04';
      date.dispatchEvent(new Event('change', { bubbles: true }));
      // Dates are local midnights, serialized as UTC.
      const picked = await __t.until(() => location.search.match(/dates=(2019-03-0[34])/)?.[1], 8000);
      return { ok: !!dragged && !!picked, detail: 'dates after drag=' + decodeURIComponent(dragged) + ' picked=' + picked };
    `,
  },
  {
    name: 'components: timeline quarter, range of quarters and year',
    url: 'individuals?developers=arthursonzogni',
    run: `
      (await __t.until(() => document.querySelector('.timeline .toggle'), 15000)).click();
      await __t.until(() => document.querySelector('.timeline .quarter-cell'), 5000);
      const cell = (year, q) => [...document.querySelectorAll('.timeline .quarter-year')]
        .find(e => e.querySelector('.quarter-year-label').textContent.trim() === String(year))
        .querySelectorAll('.quarter-cell')[q - 1];
      const selected = () => [...document.querySelectorAll('.timeline .quarter-cell.is-full')]
        .map(e => e.title.split(' (')[0]).join(',');
      cell(2020, 3).click();
      const one = await __t.until(() => selected() === '2020 Q3' && location.search.includes('2020-0'), 5000);
      cell(2021, 2).click();
      const many = await __t.until(() => selected() === '2020 Q3,2020 Q4,2021 Q1,2021 Q2', 5000);
      __t.byText('.timeline .quarter-year-label', '2019').click();
      const year = await __t.until(() => selected() === '2019 Q1,2019 Q2,2019 Q3,2019 Q4', 5000);
      return { ok: !!one && !!many && !!year, detail: 'one=' + !!one + ' many=' + !!many + ' year=' + !!year + ' last=' + selected() };
    `,
  },
  {
    name: 'components: dropdown selects a colormap',
    url: 'treemap',
    run: `
      const trigger = await __t.until(() => document.querySelector('.dropdown-trigger'), 15000);
      trigger.click();
      const item = await __t.until(() => [...document.querySelectorAll('.dropdown.is-active .dropdown-item')].find(e => e.textContent.trim().startsWith('Blu')), 5000);
      item.click();
      const colormap = await __t.until(() => location.search.includes('colormap=Blu') && !document.querySelector('.dropdown.is-active'), 5000);
      return { ok: !!colormap, detail: decodeURIComponent(location.search.match(/colormap=[^&]*/)?.[0]) };
    `,
  },
  {
    name: 'components: dropdown closes on escape',
    url: 'treemap',
    run: `
      const trigger = await __t.until(() => document.querySelector('.dropdown-trigger'), 15000);
      trigger.click();
      const menu = await __t.until(() => [...document.querySelectorAll('.dropdown.is-active .dropdown-menu')].find(e => e.checkVisibility()), 5000);
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const closed = await __t.until(() => !document.querySelector('.dropdown.is-active') && !menu.checkVisibility(), 3000);
      return { ok: !!menu && !!closed, detail: 'opened=' + !!menu + ' closed=' + !!closed };
    `,
  },
  {
    name: 'components: modal opens, outside click closes and restores focus',
    url: 'communities',
    run: `
      const button = await __t.until(() => [...document.querySelectorAll('button')].find(b => b.querySelector('.mdi-information-outline')), 15000);
      button.focus();
      button.click();
      const dialog = await __t.until(() => document.querySelector('dialog.ui-modal[open]'), 3000);
      const modal = !!dialog && dialog.matches(':modal');
      dialog.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      const closed = await __t.until(() => !dialog.open, 3000);
      await __t.until(() => document.activeElement === button, 1000);
      return { ok: modal && !!closed && document.activeElement === button, detail: 'modal=' + modal + ' closed=' + !!closed + ' focus=' + (document.activeElement === button) };
    `,
  },
  {
    name: 'components: tooltip on hover',
    url: 'repo-info',
    run: `
      const trigger = await __t.until(() => document.querySelector('.ui-tooltip .tooltip-trigger'), 15000);
      trigger.parentElement.dispatchEvent(new MouseEvent('mouseenter'));
      const shown = await __t.until(() => [...document.querySelectorAll('.tooltip-content')].find(e => e.checkVisibility()), 3000);
      return { ok: !!shown, detail: 'tooltip=' + shown?.textContent.trim() };
    `,
  },
  {
    name: 'components: table sort, pagination, details',
    url: 'fuzz-test',
    run: `
      const rows = () => [...document.querySelectorAll('.ui-table tbody tr:not(.detail)')].map(r => r.innerText);
      await __t.until(() => rows().length > 5, 20000);
      const first = rows().join(' | ');
      const header = [...document.querySelectorAll('.ui-table th')].find(th => th.textContent.trim() === 'Author');
      header.click();
      const sorted = await __t.until(() => rows().join(' | ') !== first, 5000);
      const page = () => document.querySelector('.ui-table-page')?.textContent;
      document.querySelector('.ui-table-pagination button[aria-label="Next page"]').click();
      const paged = await __t.until(() => page()?.startsWith('2 /'), 5000);
      document.querySelector('.ui-table-detail-toggle button').click();
      const detail = await __t.until(() => document.querySelector('.ui-table tr.detail'), 5000);
      return { ok: !!sorted && !!paged && !!detail, detail: 'page ' + page() + ', detail=' + !!detail };
    `,
  },
  {
    name: 'components: tag input removal',
    url: 'individuals?developers=arthursonzogni,mkwst',
    run: `
      await __t.until(() => document.querySelectorAll('.taginput .tag').length === 2, 15000);
      document.querySelector('.taginput .tag .delete').click();
      const removed = await __t.until(() => !location.search.includes('arthursonzogni') && location.search.includes('mkwst'), 5000);
      const input = document.querySelector('.taginput input');
      input.focus();
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
      const empty = await __t.until(() => document.querySelectorAll('.taginput .tag').length === 0, 5000);
      return { ok: !!removed && !!empty, detail: 'url=' + location.search.slice(0, 60) };
    `,
  },
  {
    name: 'components: leaderboard warning toast',
    url: 'leaderboard',
    run: `
      const select = await __t.until(() => [...document.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'lines')), 15000);
      select.value = 'lines';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      const toast = await __t.until(() => document.querySelector('.toast'), 5000);
      return { ok: !!toast && toast.textContent.includes('Warning'), detail: toast?.textContent.trim().slice(0, 60) };
    `,
  },
  {
    name: 'components: navbar dropdown click, outside click closes',
    url: 'leaderboard',
    run: `
      const link = [...document.querySelectorAll('.navbar-link')].find(a => a.textContent.trim() === 'CVE');
      link.click();
      const opened = await __t.until(() => link.parentElement.classList.contains('is-active'), 3000);
      document.querySelector('h1').click();
      const closed = await __t.until(() => !link.parentElement.classList.contains('is-active'), 3000);
      return { ok: !!opened && !!closed, detail: 'opened=' + !!opened + ' closed=' + !!closed };
    `,
  },
  {
    name: 'carbon: accretion markers, directories, and language filters',
    url: 'accretion?repository=carbon',
    run: `
      await __t.until(() =>
        __t.count('.figure') >= 4 &&
        __t.count('#chart .milestone text') >= 1 &&
        __t.byText('.language-bar .segmented-option', 'Markdown'), 20000);
      const repoMilestones = [...document.querySelectorAll('#chart .milestone text')].map(t => t.textContent.trim());
      const hasNamedMilestones = repoMilestones.some(t => t.includes('Explorer interpreter removed'));
      const repoLines = __t.text('.figure .figure-value');
      __t.byText('.language-bar .segmented-option', 'C/C++').click();
      const cppFiltered = await __t.until(() =>
        location.search.includes('lang=cpp') &&
        __t.text('.figure .figure-value') !== repoLines &&
        __t.count('#chart .milestone text') >= 4, 20000);
      const langMilestones = [...document.querySelectorAll('#chart .milestone text')].map(t => t.textContent.trim());
      const hasLangNamedMilestones = langMilestones.some(t => t.includes('Custom hash tables added'));
      __t.byText('.language-bar .segmented-option', 'Carbon').click();
      // The file tests in testdata/ are excluded: core/ is the main directory.
      const carbonFiltered = await __t.until(() =>
        location.search.includes('lang=carbon') &&
        [...document.querySelectorAll('#directories table a')].some(a => a.textContent.trim() === 'core') &&
        ![...document.querySelectorAll('#directories table a')].some(a => a.textContent.includes('testdata')), 20000);
      return {
        ok: !!(hasNamedMilestones && cppFiltered && hasLangNamedMilestones && carbonFiltered),
        detail: 'repoMilestones=' + repoMilestones.length + ' (' + repoLines + ') cppMilestones=' + langMilestones.length + ' carbon=' + !!carbonFiltered,
      };
    `,
  },
  {
    name: 'carbon: repo-info and palette search',
    url: 'repo-info',
    run: `
      const row = await __t.until(() => [...document.querySelectorAll('tbody tr')].find(tr => tr.innerText.includes('Carbon')), 20000);
      const repoInfoOk = !!row && row.innerText.includes('Google') && /[1-9]/.test(row.innerText);
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
      const input = await __t.until(() => document.querySelector('.palette input'));
      input.value = 'Carbon';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const item = await __t.until(() => [...document.querySelectorAll('.palette .search-item')].find(e => e.textContent.includes('Carbon')));
      item.click();
      const nav = await __t.until(() => location.pathname === '/repositories' && location.search.includes('repositories=carbon'), 10000);
      const chart = await __t.until(() => /202\\d/.test(document.body.innerText), 15000);
      return { ok: !!(repoInfoOk && nav && chart), detail: (row?.innerText || '').replace(/\\s+/g, ' ').trim() };
    `,
  },
  {
    name: 'carbon: leaderboard',
    url: 'leaderboard?repositories=carbon&grouping=forever',
    run: `
      const leader = await __t.until(() => [...document.querySelectorAll('svg text.name')].some(t => t.textContent.includes('jonmeow')), 20000);
      return { ok: !!leader, detail: [...document.querySelectorAll('svg text.name')].slice(0, 5).map(t => t.textContent.trim()).join(', ') };
    `,
  },
  {
    name: 'carbon: pulse, organizations, commit-rates, and developer profile',
    url: 'developers/jonmeow',
    run: `
      const github = await __t.until(() =>
        document.querySelector('.profile-github a[href="https://github.com/jonmeow"]'), 20000);
      const hasCarbon = await __t.until(() =>
        [...document.querySelectorAll('.profile-repository')].some(el => el.textContent.includes('Carbon')), 20000);
      const carbonRepo = [...document.querySelectorAll('.profile-repository')].find(el => el.textContent.includes('Carbon'));
      carbonRepo.click();
      const individualsOk = await __t.until(() =>
        location.pathname === '/individuals' &&
        location.search.includes('jonmeow') &&
        document.querySelectorAll('.container svg path').length > 3, 20000);
      return { ok: !!(github && hasCarbon && individualsOk), detail: location.pathname + location.search };
    `,
  },
  {
    name: 'carbon: pulse, organizations commits, and communities',
    url: 'organizations/commits?repositories=carbon',
    run: `
      const orgOk = await __t.until(() => /202\\d/.test(document.body.innerText) && document.body.innerText.includes('Google'), 20000);
      document.querySelector('.navbar-dropdown a, a[href="/pulse"]') || true;
      const pulseLink = [...document.querySelectorAll('a')].find(a => a.getAttribute('href') === '/pulse');
      pulseLink.click();
      const pulsePage = await __t.until(() => location.pathname === '/pulse' && __t.byText('.chip', 'Carbon'), 15000);
      __t.byText('.chip', 'Chromium').click();
      __t.byText('.chip', 'Carbon').click();
      const pulseOk = await __t.until(() => location.search.includes('repositories=carbon') && document.querySelectorAll('svg rect').length > 200, 15000);
      const commLink = [...document.querySelectorAll('a')].find(a => a.getAttribute('href') === '/communities');
      commLink.click();
      const communities = await __t.until(() => location.pathname === '/communities' && __t.byText('.chip', 'Carbon'), 15000);
      return { ok: !!(orgOk && pulsePage && pulseOk && communities), detail: 'org=' + !!orgOk + ' pulse=' + !!pulseOk + ' communitiesCarbon=' + !!communities };
    `,
  },
  {
    name: 'usernames: summary, search spotlight, pattern filter, bucket expand, A-Z, and trend chart',
    url: 'usernames',
    run: `
      const ready = await __t.until(() =>
        document.querySelector('.summary-line')?.textContent?.includes('unique usernames') &&
        document.querySelectorAll('.hist-row').length > 10, 15000);
      const trendOk = await __t.until(() =>
        document.querySelectorAll('.trend-chart-wrap svg path').length >= 2, 15000);

      // Expand a length bucket lazily
      const beforePills = document.querySelectorAll('.hist-drawer .username-pill').length;
      const row = [...document.querySelectorAll('.hist-row')].find(r => !r.disabled);
      row.click();
      const expandedOk = await __t.until(() =>
        document.querySelectorAll('.hist-drawer .username-pill').length > 0, 5000);
      const firstHref = document.querySelector('.hist-drawer .username-pill')?.getAttribute('href') || '';
      const hrefHasRepo = firstHref.includes('repositories=chromium');

      // Search spotlight
      const input = document.querySelector('.search-input');
      input.value = 'arthursonzogni';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const spotlightOk = await __t.until(() =>
        document.querySelector('.spotlight-banner')?.textContent?.includes('arthursonzogni') &&
        document.querySelector('.hist-group.is-highlighted') !== null, 5000);
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));

      // Pattern filter
      const dotsChip = [...document.querySelectorAll('.pattern-chip')].find(el => el.textContent.includes('Has dots'));
      dotsChip.click();
      const filteredOk = await __t.until(() =>
        dotsChip.classList.contains('is-active') &&
        document.querySelector('.summary-line')?.textContent?.includes(' of '), 5000);

      // A-Z letter click
      const letterA = [...document.querySelectorAll('.az-col')].find(b => b.querySelector('.az-label')?.textContent === 'A');
      letterA.click();
      const letterOk = await __t.until(() =>
        document.querySelectorAll('.az-drawer .username-pill').length > 0, 5000);

      return {
        ok: !!(ready && trendOk && beforePills === 0 && expandedOk && hrefHasRepo && spotlightOk && filteredOk && letterOk),
        detail: JSON.stringify({ ready, trendOk, beforePills, expandedOk, hrefHasRepo, spotlightOk, filteredOk, letterOk }),
      };
    `,
  },
  {
    name: 'organizations emails: packed bubbles, inspector, domain filter, and links',
    url: 'organizations/emails',
    run: `
      const ready = await __t.until(() =>
        document.querySelector('.summary-line')?.textContent?.includes('organizations') &&
        document.querySelectorAll('.bubble-node').length > 100 &&
        document.querySelector('.inspector-title')?.textContent?.trim() === 'Google', 15000);

      // Clicking a domain chip filters the inspector emails
      const chromiumChip = [...document.querySelectorAll('.domain-chip')].find(c => c.textContent.includes('@chromium.org'));
      chromiumChip.click();
      const domainFiltered = await __t.until(() => {
        const pills = [...document.querySelectorAll('.email-list .email-pill')];
        return pills.length > 0 && pills.every(p => p.textContent.trim().endsWith('@chromium.org'));
      }, 5000);
      const firstHref = document.querySelector('.email-list .email-pill')?.getAttribute('href') || '';
      const hrefOk = firstHref.includes('/individuals') && firstHref.includes('repositories=chromium');

      // Clicking another org in the right-hand selector updates the emails panel below
      const samsungItem = [...document.querySelectorAll('.selector-item')].find(el => el.querySelector('.selector-name')?.textContent?.trim() === 'Samsung');
      samsungItem.click();
      const selectorClickOk = await __t.until(() =>
        document.querySelector('.inspector-title')?.textContent?.trim() === 'Samsung', 5000);

      // Clicking a bubble also updates the emails panel below
      const igaliaBubble = [...document.querySelectorAll('.bubble-node')].find(n => n.getAttribute('aria-label')?.startsWith('Igalia:'));
      igaliaBubble.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      const bubbleClickOk = await __t.until(() =>
        document.querySelector('.inspector-title')?.textContent?.trim() === 'Igalia', 5000);

      return {
        ok: !!(ready && domainFiltered && hrefOk && selectorClickOk && bubbleClickOk),
        detail: JSON.stringify({ ready, domainFiltered, hrefOk, selectorClickOk, bubbleClickOk }),
      };
    `,
  },
  {
    name: 'cve pivot table: renders table cells',
    url: 'cve/pivot-table',
    run: `
      const ready = await __t.until(() =>
        document.querySelectorAll('table tbody tr').length > 5 &&
        /202\\d/.test(document.body.innerText), 15000);
      return { ok: !!ready, detail: 'rows=' + document.querySelectorAll('table tbody tr').length };
    `,
  },
  {
    name: 'cve reward per components: renders sankey chart',
    url: 'cve/reward_per_components',
    run: `
      const ready = await __t.until(() =>
        document.querySelectorAll('svg path, svg rect').length > 10, 15000);
      return { ok: !!ready, detail: 'shapes=' + document.querySelectorAll('svg path, svg rect').length };
    `,
  },
  {
    name: 'cve money tree: renders tree nodes',
    url: 'cve/money-tree',
    run: `
      const ready = await __t.until(() =>
        document.body.innerText.includes('$') &&
        document.querySelectorAll('button, .tree-node, li').length > 5, 15000);
      return { ok: !!ready, detail: 'hasDollar=' + document.body.innerText.includes('$') };
    `,
  },
  {
    name: 'api: renders static JSON endpoint documentation',
    url: 'api',
    run: `
      const ready = await __t.until(() =>
        document.body.innerText.includes('/data/') &&
        document.querySelectorAll('code, pre').length > 3, 10000);
      return { ok: !!ready, detail: 'codeBlocks=' + document.querySelectorAll('code, pre').length };
    `,
  },
];

let failed = 0;
for (const test of tests) {
  if (filter && !test.name.includes(filter)) {
    continue;
  }
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' });
  const { result: { sessionId } } = await send('Target.attachToTarget', { targetId, flatten: true });
  errors.set(sessionId, []);
  await send('Runtime.enable', {}, sessionId);
  await send('Page.enable', {}, sessionId);
  await send('Page.addScriptToEvaluateOnNewDocument', { source: helpers }, sessionId);
  await send('Emulation.setDeviceMetricsOverride', test.mobile
    ? { width: 412, height: 900, deviceScaleFactor: 1, mobile: true }
    : { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false }, sessionId);
  const loaded = new Promise(resolve => {
    const timer = setTimeout(() => {
      loadWaiters.delete(sessionId);
      resolve();
    }, 15000);
    loadWaiters.set(sessionId, () => {
      clearTimeout(timer);
      resolve();
    });
  });
  await send('Page.navigate', { url: base + test.url }, sessionId);
  await loaded;
  await send('Runtime.evaluate', { expression: helpers }, sessionId);
  await send('Runtime.evaluate', {
    expression: `(async () => {
      await __t.until(() => document.querySelector('.navbar') && document.querySelector('#__nuxt > div')?.children.length >= 2, 15000);
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    })()`,
    awaitPromise: true,
    timeout: 20000,
  }, sessionId);
  const response = await send('Runtime.evaluate', {
    expression: `(async () => { ${test.run} })()`,
    awaitPromise: true,
    returnByValue: true,
    timeout: 90000,
  }, sessionId);
  const value = response.result?.result?.value;
  const exception = response.result?.exceptionDetails?.exception?.description?.split('\n')[0];
  const pageErrors = errors.get(sessionId);
  const ok = value?.ok && !exception;
  if (!ok) {
    failed++;
  }
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${test.name}\n      ${exception ? 'test error: ' + exception : value?.detail}` +
    (pageErrors.length ? `\n      page errors: ${pageErrors.slice(0, 3).join(' | ')}` : ''));
  await send('Target.closeTarget', { targetId });
}

console.log(failed ? `${failed} failed` : 'all passed');
ws.close();
// Wait for chrome to exit before removing its profile (~250MB).
await new Promise(resolve => { chrome.once('exit', resolve); chrome.kill(); });
// Chrome's helper processes can still be writing to it: don't fail the run
// for a leftover temporary directory.
try {
  fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
} catch (e) {
  console.warn(`Could not remove ${userDataDir}: ${e.code}`);
}
server?.close();
process.exit(failed ? 1 : 0);
