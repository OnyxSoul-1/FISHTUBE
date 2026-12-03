/* ============================================================================
   FISHTUBE — app.js
   ----------------------------------------------------------------------------
   A dependency-light Single Page Application for a static catalogue of
   original student media.

   DESIGN NOTES
   ------------
   1. No build step, no framework, no bundler. This file is served as-is.
   2. The catalogue is fetched once from /data.json. All subsequent filtering,
      searching, sorting and paging happens in memory — "infinite scroll" is
      simulated with an explicit "Load more" button, never network requests.
   3. Hash routing (#/, #/module/<id>, #/channel/<id>) keeps deep links working
      on static hosts such as GitHub Pages, which do not rewrite paths.
   4. Security posture:
        • Every catalog string is escaped before it enters innerHTML.
        • Asset URLs must be same-origin relative paths (safeAsset); remote
          thumbnails and trackers cannot be introduced through the catalog.
        • No credentials, tokens, cookies, or analytics. The only persisted
          value is the theme preference.
        • Media is same-origin <video> only. Nothing is proxied or scraped.
   5. Playback is progressive enhancement: Plyr if it loaded, native controls
      otherwise. Missing placeholder media degrades to an explanatory panel
      instead of a broken player.

   READING GUIDE
   -------------
   01 Config & state          06 Search
   02 DOM cache               07 Filtering, sorting, paging
   03 Safe string & URL utils 08 Renderers
   04 Theme                   09 Views & router
   05 Data loading            10 Player, downloads, citations
                              11 Dialogs, toasts, events, init
   ========================================================================== */

'use strict';

/* 01. Config & state ------------------------------------------------------- */

const CONFIG = Object.freeze({
  dataUrl: 'data.json',
  mediaBase: 'assets/media/',
  fallbackThumb: 'assets/thumbnails/thumb-001.svg',
  fallbackAvatar: 'assets/avatars/avatar-001.svg',
  requestTimeoutMs: 9000,

  /**
   * Page size per view. Media tabs show their whole sample set immediately;
   * the Channels tab is capped at two so the "Load more" control is visible in
   * the demo. Lower a media value (e.g. video: 1) to preview paging there too.
   */
  pageSize: Object.freeze({ video: 8, short: 8, music: 8, channel: 2 }),

  mediaTypes: Object.freeze(['video', 'short', 'music']),

  /** Human-readable, deliberately academic labels (never platform jargon). */
  typeLabels: Object.freeze({
    video: 'Learning Module',
    short: 'Short Explainer',
    music: 'Practice Recording',
    channel: 'Digital Portfolio'
  })
});

const state = {
  status: 'loading',          // loading | ready | error
  catalog: [],
  channels: [],
  type: 'video',
  query: '',
  subject: 'all',
  sort: 'curated',
  page: 1,
  view: 'home',
  fuseMedia: null,
  fuseChannels: null,
  plyr: null,
  error: null
};

/** Shorthand query helpers — the DOM is small, so caching at call time is fine. */
const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));

const dom = {};

/* 02. DOM cache ------------------------------------------------------------ */
function cacheDom() {
  dom.views = {
    home: $('#view-home'),
    watch: $('#view-watch'),
    channel: $('#view-channel'),
    resources: $('#view-resources'),
    notfound: $('#view-notfound')
  };
  dom.searchForm = $('#search-form');
  dom.searchInput = $('#search-input');
  dom.searchClear = $('#search-clear');
  dom.themeToggle = $('#theme-toggle');
  dom.tabs = $$('.tab');
  dom.grid = $('#grid');
  dom.resultSummary = $('#result-summary');
  dom.subjectChips = $('#subject-chips');
  dom.sortSelect = $('#sort-select');
  dom.loadMore = $('#load-more');
  dom.gridNote = $('#grid-note');
  dom.watchRoot = $('#watch-root');
  dom.channelRoot = $('#channel-root');
  dom.resourcesRoot = $('#resources-root');
  dom.heroStats = $('#hero-stats');
  dom.dialog = $('#info-dialog');
  dom.dialogTitle = $('#dialog-title');
  dom.dialogBody = $('#dialog-body');
  dom.toast = $('#toast');
}

/* 03. Safe string & URL utilities ----------------------------------------- */

/**
 * Escape a value for interpolation into HTML text or a quoted attribute.
 * Catalog data is treated as untrusted: a future contributor could paste
 * markup into a title, and a static site must never execute it.
 */
function escapeHTML(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[char]));
}

/**
 * Allow only same-origin, relative asset paths. This deliberately rejects:
 *   http(s)://…  (remote hosts, including video platforms and trackers)
 *   //host/…     (protocol-relative remotes)
 *   javascript:… (script URLs)
 *   ..            (path traversal)
 * Anything rejected becomes a bundled local placeholder.
 */
function safeAsset(path, fallback = CONFIG.fallbackThumb) {
  if (typeof path !== 'string') return fallback;
  const trimmed = path.trim();
  if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('/')) return fallback;
  if (trimmed.includes('..') || trimmed.includes('\\')) return fallback;
  if (!/^[A-Za-z0-9._/-]+$/.test(trimmed)) return fallback;
  return trimmed;
}

/** Catalog IDs are used in hash routes and lookups. Keep them boring. */
function safeId(value) {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(value) ? value : '';
}

/** Filenames must be generic and of a format the school network can play. */
function safeFilename(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9._-]*\.(mp4|webm)$/.test(trimmed) ? trimmed : '';
}

function safeText(value, maxLength = 600) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function typeLabel(type) {
  return CONFIG.typeLabels[type] || 'Media Item';
}

function hasQuery() {
  return state.query.trim().length > 0;
}

function plural(count, singular, pluralForm) {
  return count === 1 ? singular : (pluralForm || `${singular}s`);
}

function formatCount(value) {
  return new Intl.NumberFormat('en', { maximumFractionDigits: 0 }).format(value);
}

function debounce(fn, wait = 160) {
  let timer = 0;
  function debounced(...args) {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn.apply(this, args), wait);
  }
  debounced.cancel = () => {
    window.clearTimeout(timer);
    timer = 0;
  };
  return debounced;
}

/* 04. Theme --------------------------------------------------------------- */

const THEME_KEY = 'fishtube.theme';

function storedTheme() {
  try {
    const value = localStorage.getItem(THEME_KEY);
    return value === 'light' || value === 'dark' ? value : '';
  } catch (error) {
    return '';
  }
}

function applyTheme(theme, { persist = false } = {}) {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  if (persist) {
    try { localStorage.setItem(THEME_KEY, next); } catch (error) { /* storage is optional */ }
  }
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', next === 'dark' ? '#080c11' : '#f3f6f8');
  updateThemeButton();
}

function updateThemeButton() {
  if (!dom.themeToggle) return;
  const isDark = document.documentElement.dataset.theme !== 'light';
  dom.themeToggle.setAttribute('aria-pressed', String(isDark));
  dom.themeToggle.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
}

/* 05. Data loading -------------------------------------------------------- */

function normalizeItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = safeId(raw.id);
  if (!id) return null;
  if (!CONFIG.mediaTypes.includes(raw.type)) return null;

  const tags = Array.isArray(raw.tags)
    ? raw.tags.map((tag) => safeText(tag, 40)).filter(Boolean).slice(0, 10)
    : [];

  const durationSec = Number(raw.durationSec);

  return {
    id,
    title: safeText(raw.title_sanitized, 160) || 'Untitled module',
    creator: safeText(raw.creator, 80) || 'Unattributed',
    channelId: safeId(raw.channelId),
    type: raw.type,
    tags,
    duration: safeText(raw.duration, 16) || '—',
    durationSec: Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0,
    filename: safeFilename(raw.filename),
    thumbnail: safeAsset(raw.thumbnail),
    subject: safeText(raw.subject, 60) || 'General studies',
    description: safeText(raw.description, 900)
      || 'No description was supplied for this module. Open it, then use the analysis prompts to form your own reading of the work.'
  };
}

function normalizeChannel(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = safeId(raw.id);
  if (!id) return null;
  return {
    id,
    name: safeText(raw.name, 80) || 'Unnamed study group',
    subjectTag: safeText(raw.subjectTag, 60) || 'General studies',
    bio: safeText(raw.bio, 600) || 'This group has not supplied a bio yet.',
    avatar: safeAsset(raw.avatar, CONFIG.fallbackAvatar),
    uploadCount: Math.max(0, Number(raw.uploadCount) || 0)
  };
}

async function loadData() {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? window.setTimeout(() => controller.abort(), CONFIG.requestTimeoutMs) : 0;

  try {
    const response = await fetch(CONFIG.dataUrl, {
      cache: 'no-cache',
      credentials: 'omit',           // never send cookies or credentials
      signal: controller ? controller.signal : undefined,
      headers: { Accept: 'application/json' }
    });

    if (!response.ok) throw new Error(`The catalogue returned HTTP ${response.status}.`);

    const payload = await response.json();
    const catalog = Array.isArray(payload.catalog)
      ? payload.catalog.map(normalizeItem).filter(Boolean)
      : [];
    const channels = Array.isArray(payload.channels)
      ? payload.channels.map(normalizeChannel).filter(Boolean)
      : [];

    if (!catalog.length) throw new Error('The catalogue is present but contains no valid media entries.');

    // Derive upload counts from the catalogue; the declared value is a hint only.
    channels.forEach((channel) => {
      const count = catalog.filter((item) => item.channelId === channel.id).length;
      if (count > 0) channel.uploadCount = count;
    });

    state.catalog = catalog;
    state.channels = channels;
    state.status = 'ready';
    state.error = null;
  } catch (error) {
    state.status = 'error';
    state.error = error && error.name === 'AbortError'
      ? 'The catalogue took too long to respond.'
      : (error && error.message) || 'The catalogue could not be loaded.';
  } finally {
    if (timer) window.clearTimeout(timer);
  }
}

/* 06. Search -------------------------------------------------------------- */

/**
 * Fuse.js is loaded from a CDN in index.html. If a school filter blocks the
 * CDN, we fall back to a deterministic all-words substring matcher so search
 * never silently disappears. Both return the same shape.
 */
function buildSearchIndexes() {
  if (typeof window.Fuse !== 'function') {
    state.fuseMedia = null;
    state.fuseChannels = null;
    return;
  }

  state.fuseMedia = new window.Fuse(state.catalog, {
    includeScore: true,
    ignoreLocation: true,
    threshold: 0.36,
    minMatchCharLength: 2,
    keys: [
      { name: 'title', weight: 0.48 },
      { name: 'creator', weight: 0.18 },
      { name: 'subject', weight: 0.14 },
      { name: 'tags', weight: 0.14 },
      { name: 'description', weight: 0.06 }
    ]
  });

  state.fuseChannels = new window.Fuse(state.channels, {
    includeScore: true,
    ignoreLocation: true,
    threshold: 0.34,
    minMatchCharLength: 2,
    keys: [
      { name: 'name', weight: 0.5 },
      { name: 'subjectTag', weight: 0.25 },
      { name: 'bio', weight: 0.25 }
    ]
  });
}

function fallbackMatches(haystackParts, query) {
  const haystack = haystackParts.join(' ').toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((token) => haystack.includes(token));
}

function searchMedia(items, query) {
  const trimmed = query.trim();
  if (!trimmed) return items;

  if (state.fuseMedia) {
    const allowed = new Set(items.map((item) => item.id));
    return state.fuseMedia
      .search(trimmed)
      .map((result) => result.item)
      .filter((item) => allowed.has(item.id));
  }

  return items.filter((item) => fallbackMatches(
    [item.title, item.creator, item.subject, item.tags.join(' '), typeLabel(item.type)],
    trimmed
  ));
}

function searchChannels(query) {
  const trimmed = query.trim();
  if (!trimmed) return state.channels;

  if (state.fuseChannels) {
    return state.fuseChannels.search(trimmed).map((result) => result.item);
  }

  return state.channels.filter((channel) => fallbackMatches(
    [channel.name, channel.subjectTag, channel.bio],
    trimmed
  ));
}

/* 07. Filtering, sorting, paging ----------------------------------------- */

function subjectsForCurrentType() {
  const source = state.type === 'channel' ? state.channels : state.catalog.filter((item) => item.type === state.type);
  const key = state.type === 'channel' ? 'subjectTag' : 'subject';
  return Array.from(new Set(source.map((entry) => entry[key]).filter(Boolean))).sort((a, b) => a.localeCompare(b));
}

function sortEntries(entries) {
  const list = entries.slice();
  switch (state.sort) {
    case 'title':
      return list.sort((a, b) => (a.title || a.name || '').localeCompare(b.title || b.name || ''));
    case 'duration-asc':
      return list.sort((a, b) => (a.durationSec || 0) - (b.durationSec || 0));
    case 'duration-desc':
      return list.sort((a, b) => (b.durationSec || 0) - (a.durationSec || 0));
    case 'curated':
    default:
      return list; // preserve catalog order, which is curated by hand
  }
}

function filteredMedia() {
  let items = state.catalog.slice();

  if (state.query) items = searchMedia(items, state.query);

  items = items.filter((item) => item.type === state.type);

  if (state.subject !== 'all') {
    items = items.filter((item) => item.subject === state.subject || item.tags.includes(state.subject));
  }

  return sortEntries(items);
}

function filteredChannels() {
  let channels = searchChannels(state.query);
  if (state.subject !== 'all') channels = channels.filter((channel) => channel.subjectTag === state.subject);
  return sortEntries(channels);
}

function currentResults() {
  return state.type === 'channel' ? filteredChannels() : filteredMedia();
}

function currentPageSize() {
  return CONFIG.pageSize[state.type] || 8;
}

function resetPaging() {
  state.page = 1;
}

/* 08. Renderers ----------------------------------------------------------- */

function skeletonGrid(count = 8) {
  const card = `
    <div class="card skeleton" aria-hidden="true">
      <div class="thumb"></div>
      <div class="line"></div>
      <div class="line line--sm"></div>
    </div>`;
  return card.repeat(count);
}

function typeBadge(item) {
  const modifier = item.type === 'short' ? ' type-badge--short' : item.type === 'music' ? ' type-badge--music' : '';
  return `<span class="type-badge${modifier}">${escapeHTML(typeLabel(item.type))}</span>`;
}

function mediaCard(item, index) {
  const variant = item.type === 'short' ? ' card--short' : item.type === 'music' ? ' card--music' : '';
  const meta = item.type === 'music'
    ? `${escapeHTML(item.creator)} <span class="sep">·</span> ${escapeHTML(item.duration)}`
    : `${escapeHTML(item.creator)} <span class="sep">·</span> ${escapeHTML(item.duration)}`;

  return `
    <article class="card${variant}" style="--i:${Number(index) || 0}">
      <a class="card-link" href="#/module/${encodeURIComponent(item.id)}">
        <div class="thumb">
          <img src="${escapeHTML(item.thumbnail)}" alt="" loading="lazy" decoding="async" width="640" height="360">
          ${typeBadge(item)}
          <span class="play-badge" aria-hidden="true"><svg><use href="#i-play"></use></svg></span>
          <span class="duration">${escapeHTML(item.duration)}</span>
        </div>
        <div class="card-body">
          <h3 class="card-title">${escapeHTML(item.title)}</h3>
          <p class="card-meta">${meta}</p>
          <span class="card-subject">${escapeHTML(item.subject)}</span>
        </div>
      </a>
    </article>`;
}

function channelCard(channel, index) {
  const uploads = plural(channel.uploadCount, 'module');
  return `
    <article class="channel-card" style="--i:${Number(index) || 0}">
      <a href="#/channel/${encodeURIComponent(channel.id)}">
        <span class="channel-avatar">
          <img src="${escapeHTML(channel.avatar)}" alt="" loading="lazy" decoding="async" width="120" height="120">
        </span>
        <span class="channel-info">
          <h3>${escapeHTML(channel.name)}</h3>
          <p>${escapeHTML(channel.bio)}</p>
          <span class="channel-facts">
            <span>${escapeHTML(channel.subjectTag)}</span>
            <span>${channel.uploadCount} ${uploads}</span>
          </span>
        </span>
      </a>
      <span class="channel-arrow" aria-hidden="true"><svg><use href="#i-arrow-right"></use></svg></span>
    </article>`;
}

function renderSkeletons() {
  if (!dom.grid) return;
  dom.grid.className = 'grid';
  dom.grid.setAttribute('aria-busy', 'true');
  dom.grid.innerHTML = skeletonGrid(8);
  if (dom.resultSummary) dom.resultSummary.textContent = 'Loading the catalogue…';
  if (dom.loadMore) dom.loadMore.hidden = true;
  if (dom.gridNote) dom.gridNote.textContent = '';
}

function renderChips() {
  if (!dom.subjectChips) return;
  const subjects = subjectsForCurrentType();

  // If the previously selected subject no longer exists in this tab, reset it.
  if (state.subject !== 'all' && !subjects.includes(state.subject)) state.subject = 'all';

  const chips = [`<button class="chip" type="button" data-subject="all" aria-pressed="${state.subject === 'all'}">All subjects</button>`];
  subjects.forEach((subject) => {
    chips.push(
      `<button class="chip" type="button" data-subject="${escapeHTML(subject)}" aria-pressed="${state.subject === subject}">${escapeHTML(subject)}</button>`
    );
  });
  dom.subjectChips.innerHTML = chips.join('');
}

function renderErrorPanel() {
  const isFileProtocol = window.location.protocol === 'file:';
  const hint = isFileProtocol
    ? 'Browsers block local file reads for security. Start a tiny local server from the project folder and reload:'
    : 'Check that <code>data.json</code> sits next to <code>index.html</code> and that the host serves JSON files.';

  return `
    <div class="error-panel" role="alert">
      <h3>The catalogue could not be opened</h3>
      <p>${escapeHTML(state.error || 'Unknown error.')}</p>
      <p>${hint}</p>
      <pre>python3 -m http.server 8080</pre>
      <button class="btn btn--outline" type="button" data-action="retry">Try again</button>
    </div>`;
}

function updateResultSummary(results) {
  if (!dom.resultSummary) return;

  if (state.status === 'error') {
    dom.resultSummary.textContent = 'Catalogue unavailable';
    return;
  }

  const count = results.length;
  const query = state.query.trim();
  if (state.type === 'channel') {
    const subjectCount = new Set(results.map((channel) => channel.subjectTag)).size;
    let text = `${count} ${plural(count, 'portfolio')} across ${subjectCount} ${plural(subjectCount, 'subject')}`;
    if (query) text = `${count} ${plural(count, 'portfolio')} for “${query}”`;
    dom.resultSummary.textContent = text;
    return;
  }

  const subjectCount = new Set(results.map((item) => item.subject)).size;
  let text = `${count} ${plural(count, 'module')} across ${subjectCount} ${plural(subjectCount, 'subject')}`;
  if (query) text = `${count} ${plural(count, 'result')} for “${query}”`;
  dom.resultSummary.textContent = text;
}

function renderEmptyState() {
  const label = state.type === 'channel' ? 'portfolio' : 'module';
  const queryNote = hasQuery() ? ` matching “${escapeHTML(state.query.trim())}”` : '';
  return `
    <div class="empty-state">
      <svg aria-hidden="true"><use href="#i-search"></use></svg>
      <h3>No ${label}s${queryNote}</h3>
      <p>Try a shorter search, choose another subject, or switch media type above. Nothing leaves this page — search runs entirely in your browser.</p>
      <button class="btn btn--outline" type="button" data-action="reset">Reset filters</button>
    </div>`;
}

function renderHome() {
  if (!dom.grid) return;
  renderChips();

  if (state.status === 'loading') { renderSkeletons(); return; }

  if (state.status === 'error') {
    dom.grid.className = 'grid';
    dom.grid.setAttribute('aria-busy', 'false');
    dom.grid.innerHTML = renderErrorPanel();
    if (dom.loadMore) dom.loadMore.hidden = true;
    if (dom.gridNote) dom.gridNote.textContent = '';
    updateResultSummary([]);
    return;
  }

  const results = currentResults();
  const isChannels = state.type === 'channel';
  const pageSize = currentPageSize();
  const visible = results.slice(0, state.page * pageSize);

  dom.grid.className = 'grid'
    + (isChannels ? ' grid--channels' : state.type === 'music' ? ' grid--music' : '');
  dom.grid.setAttribute('aria-busy', 'false');

  if (!results.length) {
    dom.grid.innerHTML = renderEmptyState();
    if (dom.loadMore) dom.loadMore.hidden = true;
    if (dom.gridNote) dom.gridNote.textContent = '';
    updateResultSummary(results);
    return;
  }

  dom.grid.innerHTML = visible
    .map((entry, index) => (isChannels ? channelCard(entry, index) : mediaCard(entry, index)))
    .join('');

  const hasMore = visible.length < results.length;
  if (dom.loadMore) {
    dom.loadMore.hidden = !hasMore;
    dom.loadMore.setAttribute('aria-label', `Load ${Math.min(pageSize, results.length - visible.length)} more ${plural(results.length - visible.length, 'entry', 'entries')}`);
  }
  if (dom.gridNote) {
    dom.gridNote.textContent = hasMore
      ? `Showing ${visible.length} of ${results.length} · more available`
      : `Showing all ${results.length} ${plural(results.length, isChannels ? 'portfolio' : 'module')}`;
  }

  updateResultSummary(results);
}

function updateHeroStats() {
  if (!dom.heroStats) return;
  const subjects = new Set(state.catalog.map((item) => item.subject));
  const values = [state.catalog.length, subjects.size, state.channels.length];

  $$('dd', dom.heroStats).forEach((dd, index) => {
    dd.textContent = state.status === 'ready' ? formatCount(values[index]) : '—';
  });
}

/* 09. Views & router ------------------------------------------------------ */

function showView(name) {
  Object.entries(dom.views).forEach(([key, section]) => {
    if (!section) return;
    const isActive = key === name;
    section.hidden = !isActive;
    if (isActive) {
      // Restart the entrance animation without a layout-thrashing reflow.
      section.style.animation = 'none';
      void section.offsetHeight;
      section.style.animation = '';
    }
  });
  state.view = name;
}

function setDocumentTitle(suffix) {
  document.title = suffix ? `${suffix} — FISHTUBE` : 'FISHTUBE — Media Analysis Tool';
}

function parseRoute() {
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  if (!raw) return { view: 'home' };

  const [segment, ...rest] = raw.split('/');
  let id = '';
  try {
    id = decodeURIComponent(rest.join('/') || '');
  } catch (error) {
    return { view: 'notfound' }; // malformed percent-encoding
  }

  if (segment === 'module' && safeId(id)) return { view: 'watch', id };
  if (segment === 'channel' && safeId(id)) return { view: 'channel', id };
  if (segment === 'resources') return { view: 'resources' };
  return { view: 'notfound' };
}

function goHome({ preserveScroll = false } = {}) {
  if (window.location.hash && window.location.hash !== '#/') {
    // Replace rather than push: typing in search should not fill the back stack.
    try {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/`);
    } catch (error) {
      // Sandboxed iframes can refuse history writes; fall back to a normal hash.
      window.location.hash = '#/';
    }
  }
  applyRoute({ preserveScroll });
}

function applyRoute({ preserveScroll = false } = {}) {
  const route = parseRoute();

  // The external-tools directory is static and does not depend on data.json,
  // so it still works if the catalogue itself fails to load.
  if (route.view === 'resources') {
    renderResources();
    return;
  }

  if (state.status === 'loading') {
    showView('home');
    renderHome();
    return;
  }

  if (state.status === 'error') {
    showView('home');
    renderHome();
    setDocumentTitle('Catalogue unavailable');
    return;
  }

  if (route.view === 'watch') {
    renderWatch(route.id);
    return;
  }

  if (route.view === 'channel') {
    renderChannel(route.id);
    return;
  }

  if (route.view === 'notfound') {
    destroyPlayer();
    showView('notfound');
    setDocumentTitle('Page not found');
    window.scrollTo({ top: 0, behavior: 'auto' });
    return;
  }

  destroyPlayer();
  showView('home');
  renderHome();
  updateHeroStats();
  setDocumentTitle('');
  if (!preserveScroll) window.scrollTo({ top: 0, behavior: 'auto' });
}

function findMedia(id) {
  return state.catalog.find((item) => item.id === id) || null;
}

function findChannel(id) {
  return state.channels.find((channel) => channel.id === id) || null;
}

function channelOf(item) {
  if (!item) return null;
  return findChannel(item.channelId)
    || state.channels.find((channel) => channel.name === item.creator)
    || null;
}

function relatedMedia(item) {
  const sameSubject = state.catalog.filter((other) => other.id !== item.id && other.subject === item.subject);
  const sameType = state.catalog.filter((other) => other.id !== item.id && other.type === item.type && !sameSubject.includes(other));
  return sameSubject.concat(sameType).slice(0, 4);
}

function renderWatch(id) {
  const item = findMedia(id);
  if (!item) { showNotFound('That module isn’t in the catalogue'); return; }

  destroyPlayer();
  setType(item.type); // keep the header tabs in context on deep links

  const channel = channelOf(item);
  const related = relatedMedia(item);
  const mediaUrl = item.filename ? CONFIG.mediaBase + item.filename : '';
  const extension = item.filename ? item.filename.split('.').pop() : 'mp4';
  const mime = extension === 'webm' ? 'video/webm' : 'video/mp4';
  const downloadName = `fishtube-${item.id}.${extension}`;

  const playerMarkup = item.filename
    ? `<video id="fishtube-player" controls playsinline preload="metadata"
              poster="${escapeHTML(item.thumbnail)}" aria-label="${escapeHTML(item.title)}">
         <source src="${escapeHTML(mediaUrl)}" type="${mime}">
         <p>Your browser cannot play this file. Use “Export for Offline Study” to open it locally.</p>
       </video>
       <div class="asset-notice" id="asset-notice" hidden>
         <svg aria-hidden="true"><use href="#i-shield"></use></svg>
         <strong>Media file not published yet</strong>
         <p>This catalogue entry is a template. The player expects
            <code>${escapeHTML(mediaUrl)}</code>, which is not on this site yet.
            Follow <code>CONTRIBUTING.md</code> to add an original MP4/WebM file.</p>
       </div>`
    : `<div class="asset-notice">
         <svg aria-hidden="true"><use href="#i-shield"></use></svg>
         <strong>Media file not published yet</strong>
         <p>This catalogue entry is a template and has no filename yet. Follow
            <code>CONTRIBUTING.md</code> to add an original MP4/WebM file.</p>
       </div>`;

  const downloadMarkup = item.filename
    ? `<a class="btn btn--primary" id="download-btn" href="${escapeHTML(mediaUrl)}" download="${escapeHTML(downloadName)}">
         <svg aria-hidden="true"><use href="#i-download"></use></svg>
         Export for Offline Study
       </a>`
    : `<span class="btn btn--ghost" aria-disabled="true" title="No media file has been published for this sample entry yet">
         <svg aria-hidden="true"><use href="#i-download"></use></svg>
         Export pending
       </span>`;

  dom.watchRoot.innerHTML = `
    <nav class="watch-topline" aria-label="Breadcrumb">
      <a href="#/">Catalogue</a>
      <svg aria-hidden="true"><use href="#i-arrow-right"></use></svg>
      <a href="#/" data-return-type>${escapeHTML(typeLabel(item.type))}</a>
      <svg aria-hidden="true"><use href="#i-arrow-right"></use></svg>
      <span class="crumb-current" aria-current="page">${escapeHTML(item.title)}</span>
    </nav>

    <div class="watch-grid">
      <div class="watch-main">
        <div class="player-shell">${playerMarkup}</div>

        <h1 class="watch-title" id="watch-title" tabindex="-1">${escapeHTML(item.title)}</h1>
        <div class="watch-subline">
          <span class="pill pill--accent">${escapeHTML(typeLabel(item.type))}</span>
          <span class="pill">${escapeHTML(item.subject)}</span>
          <span>${item.durationSec > 0 ? escapeHTML(item.duration) : 'Duration pending'}</span>
          <span aria-hidden="true">·</span>
          <span>Reference ${escapeHTML(item.id)}</span>
        </div>

        <div class="watch-actions">
          <div class="watch-creator">
            <img src="${escapeHTML(channel ? channel.avatar : CONFIG.fallbackAvatar)}" alt="" width="88" height="88" loading="lazy">
            <div>
              ${channel
                ? `<a href="#/channel/${encodeURIComponent(channel.id)}">${escapeHTML(channel.name)}</a>`
                : `<span>${escapeHTML(item.creator)}</span>`}
              <small>${escapeHTML(channel ? channel.subjectTag : item.subject)} · student work</small>
            </div>
          </div>
          <div class="action-group">
            ${downloadMarkup}
            <button class="btn btn--ghost" id="cite-btn" type="button">
              <svg aria-hidden="true"><use href="#i-copy"></use></svg>
              Copy citation
            </button>
          </div>
        </div>

        <div class="watch-body">
          <p>${escapeHTML(item.description)}</p>
          <div class="watch-tags">
            ${item.tags.map((tag) => `<span>#${escapeHTML(tag)}</span>`).join('')}
          </div>
          <dl class="facts">
            <dt>Media type</dt><dd>${escapeHTML(typeLabel(item.type))}</dd>
            <dt>Duration</dt><dd>${escapeHTML(item.duration)}</dd>
            <dt>File</dt><dd>${item.filename ? escapeHTML(item.filename) : 'not published'}</dd>
            <dt>Licence</dt><dd>CC0 / student-owned</dd>
            <dt>Reference</dt><dd>${escapeHTML(item.id)}</dd>
          </dl>
        </div>

        <section class="study-note" aria-labelledby="study-note-title">
          <h2 id="study-note-title"><svg aria-hidden="true"><use href="#i-book"></use></svg> Media analysis prompts</h2>
          <ol>
            <li>Who made this, and what did they want the audience to understand?</li>
            <li>Which techniques — framing, pacing, sound, text — carry the meaning?</li>
            <li>What has been left out, simplified, or assumed, and how would you verify it?</li>
          </ol>
        </section>
      </div>

      <aside class="watch-side" aria-labelledby="related-title">
        <h2 id="related-title">More to analyse</h2>
        <div class="related">
          ${related.length ? related.map((entry) => `
            <a class="related-card" href="#/module/${encodeURIComponent(entry.id)}">
              <span class="thumb">
                <img src="${escapeHTML(entry.thumbnail)}" alt="" loading="lazy" decoding="async" width="320" height="200">
              </span>
              <div>
                <h3>${escapeHTML(entry.title)}</h3>
                <p>${escapeHTML(entry.subject)} · ${escapeHTML(entry.duration)}</p>
              </div>
            </a>`).join('') : '<p class="related-empty">No other modules in this subject yet. Try the catalogue to browse by media type.</p>'}
        </div>

        ${channel ? `
        <div class="channel-mini">
          <div class="watch-creator">
            <img src="${escapeHTML(channel.avatar)}" alt="" width="88" height="88" loading="lazy">
            <div>
              <a href="#/channel/${encodeURIComponent(channel.id)}" style="color:inherit;font-weight:650;font-size:.86rem">${escapeHTML(channel.name)}</a>
              <small>Digital portfolio</small>
            </div>
          </div>
          <p>${escapeHTML(channel.bio)}</p>
          <a class="btn btn--outline" href="#/channel/${encodeURIComponent(channel.id)}">
            View ${formatCount(channel.uploadCount)} ${plural(channel.uploadCount, 'module')}
            <svg aria-hidden="true"><use href="#i-arrow-right"></use></svg>
          </a>
        </div>` : ''}
      </aside>
    </div>`;

  showView('watch');
  setDocumentTitle(item.title);
  bindWatchEvents(item);
  initPlayer(item);
  window.scrollTo({ top: 0, behavior: 'auto' });

  const heading = $('#watch-title', dom.watchRoot);
  if (heading) window.requestAnimationFrame(() => heading.focus({ preventScroll: true }));
}

function renderChannel(id) {
  const channel = findChannel(id);
  if (!channel) { showNotFound('That portfolio isn’t in the catalogue'); return; }

  destroyPlayer();
  setType('channel'); // deep-linked portfolios should light up the Channels tab

  const uploads = state.catalog.filter((item) => item.channelId === id);
  const subjects = new Set(uploads.map((item) => item.subject));
  const types = new Set(uploads.map((item) => item.type));

  dom.channelRoot.innerHTML = `
    <div class="channel-back">
      <a class="btn btn--ghost" href="#/">
        <svg aria-hidden="true"><use href="#i-arrow-left"></use></svg>
        Back to the catalogue
      </a>
    </div>

    <header class="channel-hero">
      <div class="channel-hero-main">
        <span class="channel-avatar">
          <img src="${escapeHTML(channel.avatar)}" alt="" width="160" height="160">
        </span>
        <div>
          <p class="eyebrow" style="margin-bottom:8px">Digital Portfolio</p>
          <h1 id="channel-title">${escapeHTML(channel.name)}</h1>
          <p class="subject-line">
            <span class="pill">${escapeHTML(channel.subjectTag)}</span>
            <span>Anonymous viewing · no account required</span>
          </p>
        </div>
      </div>
      <div class="channel-stat-row">
        <div class="channel-stat"><strong>${formatCount(channel.uploadCount)}</strong><span>Uploads</span></div>
        <div class="channel-stat"><strong>${formatCount(subjects.size)}</strong><span>Subjects</span></div>
        <div class="channel-stat"><strong>${formatCount(types.size)}</strong><span>Media types</span></div>
      </div>
    </header>

    <section class="channel-section" aria-labelledby="channel-bio-title">
      <h2 id="channel-bio-title">About this group</h2>
      <p class="channel-bio">${escapeHTML(channel.bio)}</p>
    </section>

    <section class="channel-section" aria-labelledby="channel-uploads-title">
      <h2 id="channel-uploads-title">Uploads</h2>
      <div class="grid">
        ${uploads.length
          ? uploads.map((item, index) => mediaCard(item, index)).join('')
          : `<div class="empty-state">
               <svg aria-hidden="true"><use href="#i-book"></use></svg>
               <h3>No published uploads yet</h3>
               <p>This portfolio is registered, but its first original module has not been added to the catalogue.</p>
               <a class="btn btn--outline" href="#/">Browse other subjects</a>
             </div>`}
      </div>
    </section>`;

  showView('channel');
  setDocumentTitle(channel.name);
  window.scrollTo({ top: 0, behavior: 'auto' });

  const heading = $('#channel-title', dom.channelRoot);
  if (heading) {
    heading.setAttribute('tabindex', '-1');
    window.requestAnimationFrame(() => heading.focus({ preventScroll: true }));
  }
}

/* --- External tools directory -------------------------------------------
   A curated, static list of outbound links. Nothing here is embedded,
   proxied, scraped or fetched at runtime: each card is an ordinary anchor
   that opens the project's official page in a new tab.

   The wording follows the project's UI rules (no platform names, no
   "free download" language). Descriptions stay factual and point to the
   official source; they are not installation instructions.
   ---------------------------------------------------------------------- */

const RESOURCES = Object.freeze({
  clients: [
    {
      name: 'FreeTube',
      platform: 'Desktop · Windows, macOS, Linux',
      url: 'https://github.com/FreeTubeApp/FreeTube',
      cta: 'Official GitHub',
      description: 'Desktop client with local subscriptions, playlists and no platform advertising. The closest match to “the wider catalogue on my own machine” without a browser tab.'
    },
    {
      name: 'NewPipe',
      platform: 'Android',
      url: 'https://github.com/TeamNewPipe/NewPipe',
      cta: 'Official GitHub',
      description: 'Lightweight Android client that works without Google services. Distributed through its official releases and F-Droid, with subscriptions stored on the device.'
    },
    {
      name: 'LibreTube',
      platform: 'Android',
      url: 'https://github.com/libre-tube/LibreTube',
      cta: 'Official GitHub',
      description: 'Android client built around the Piped API, with local subscriptions, playlists and a clean playback interface.'
    },
    {
      name: 'Yattee',
      platform: 'iPhone · iPad · Mac · Apple TV',
      url: 'https://github.com/yattee/yattee',
      cta: 'Official GitHub',
      description: 'Client for Apple platforms that can connect to several alternative front-end backends. Useful if you want one interface across phone, tablet and TV.'
    },
    {
      name: 'SmartTube',
      platform: 'Android TV · Fire TV',
      url: 'https://github.com/yuliskov/SmartTube',
      cta: 'Official GitHub',
      description: 'Living-room client designed for Android TV and Fire TV devices, with remote-friendly controls and local settings.'
    }
  ],

  web: [
    {
      name: 'Piped',
      platform: 'Web · self-hostable',
      url: 'https://github.com/TeamPiped/Piped',
      cta: 'Official GitHub',
      description: 'Web front-end and API you can run on your own server. Public instances exist, but they are frequently rate-limited or blocked on school networks.'
    },
    {
      name: 'Invidious',
      platform: 'Web · self-hostable',
      url: 'https://github.com/iv-org/invidious',
      cta: 'Official GitHub',
      description: 'Self-hostable web front-end with a lightweight interface and no account requirement. Public instances vary in reliability; self-hosting needs a server.'
    }
  ],

  libraries: [
    {
      name: 'Khan Academy',
      platform: 'Web · all subjects',
      url: 'https://www.khanacademy.org',
      cta: 'Visit site',
      description: 'Open, advert-free lessons and practice across school subjects, from arithmetic to biology and economics.'
    },
    {
      name: 'TED-Ed',
      platform: 'Web · short lessons',
      url: 'https://ed.ted.com',
      cta: 'Visit site',
      description: 'Short animated lessons with teaching resources, suitable for classroom discussion and media analysis.'
    },
    {
      name: 'MIT OpenCourseWare',
      platform: 'Web · university level',
      url: 'https://ocw.mit.edu',
      cta: 'Visit site',
      description: 'Lecture notes, problem sets and recorded university courses published for open use.'
    },
    {
      name: 'Internet Archive',
      platform: 'Web · public-domain film',
      url: 'https://archive.org/details/movies',
      cta: 'Visit site',
      description: 'Public-domain and openly licensed films, audio and texts. Check the licence on each item before reusing it.'
    },
    {
      name: 'Wikimedia Commons',
      platform: 'Web · freely licensed media',
      url: 'https://commons.wikimedia.org/wiki/Category:Videos',
      cta: 'Visit site',
      description: 'Freely licensed images, audio and video. Attribution requirements vary, so read the licence on each file.'
    },
    {
      name: 'NASA',
      platform: 'Web · public-domain footage',
      url: 'https://www.nasa.gov',
      cta: 'Visit site',
      description: 'Mission imagery and footage, largely in the public domain, with usage guidance published by NASA.'
    }
  ]
});

function resourceCard(entry) {
  return `
    <a class="resource-card" href="${escapeHTML(entry.url)}" target="_blank" rel="noopener noreferrer">
      <span class="resource-platform">${escapeHTML(entry.platform)}</span>
      <h3>${escapeHTML(entry.name)}
        <svg aria-hidden="true"><use href="#i-external"></use></svg>
      </h3>
      <p>${escapeHTML(entry.description)}</p>
      <span class="resource-cta">${escapeHTML(entry.cta || 'Official site')}
        <svg aria-hidden="true"><use href="#i-arrow-right"></use></svg>
      </span>
    </a>`;
}

function resourceGroup(title, copy, entries) {
  return `
    <section class="resource-group" aria-label="${escapeHTML(title)}">
      <div class="resource-group-head">
        <h2>${escapeHTML(title)}</h2>
        <p>${escapeHTML(copy)}</p>
      </div>
      <div class="resource-grid">
        ${entries.map(resourceCard).join('')}
      </div>
    </section>`;
}

function renderResources() {
  destroyPlayer();

  dom.resourcesRoot.innerHTML = `
    <header class="resources-hero">
      <p class="eyebrow"><span class="dot" aria-hidden="true"></span> External tools · nothing embedded</p>
      <h1 id="resources-title">A bigger library,<br>on your own terms.</h1>
      <p class="lede">
        FISHTUBE is deliberately self-contained: it hosts only original or CC0 media and never
        embeds, mirrors or proxies another platform. If you want the wider catalogue on a device
        you control, these open-source projects are the established route.
      </p>
      <div class="hero-actions">
        <a class="btn btn--ghost" href="#/">
          <svg aria-hidden="true"><use href="#i-arrow-left"></use></svg>
          Back to the catalogue
        </a>
        <button class="btn btn--ghost" id="resources-caveats-btn" type="button" aria-haspopup="dialog">
          <svg aria-hidden="true"><use href="#i-shield"></use></svg>
          Read the caveats
        </button>
      </div>
    </header>

    <aside class="resource-notice" aria-labelledby="resource-notice-title">
      <svg aria-hidden="true"><use href="#i-info"></use></svg>
      <div>
        <h2 id="resource-notice-title">Before you install anything</h2>
        <ul>
          <li>These are third-party programs, not part of FISHTUBE. Install only from each project’s official releases page.</li>
          <li>Use them on a personal device, within your school’s acceptable-use policy. Do not install software on school-managed devices or use these tools to bypass network filters.</li>
          <li>Alternative clients can conflict with a platform’s terms of service, and they may stop working when that platform changes. Advertising supports creators; blocking it does not pay them.</li>
          <li>FISHTUBE does not host, verify or redistribute any third-party content. Links leave this site.</li>
        </ul>
      </div>
    </aside>

    ${resourceGroup(
      'Open-source clients',
      'Programs you install on a device you own.',
      RESOURCES.clients
    )}

    ${resourceGroup(
      'Web front-ends & self-hosting',
      'Browser interfaces that need an instance or a server you control.',
      RESOURCES.web
    )}

    ${resourceGroup(
      'Open learning libraries',
      'Open, advert-free sources that work without a client.',
      RESOURCES.libraries
    )}

    <p class="resources-footnote">
      Listing a project is not an endorsement. Availability, licences and network access can change;
      check the project page and your school’s rules before relying on any of them.
    </p>`;

  showView('resources');
  setDocumentTitle('External tools');
  window.scrollTo({ top: 0, behavior: 'auto' });

  const heading = $('#resources-title', dom.resourcesRoot);
  if (heading) {
    heading.setAttribute('tabindex', '-1');
    window.requestAnimationFrame(() => heading.focus({ preventScroll: true }));
  }

  const caveatsBtn = $('#resources-caveats-btn', dom.resourcesRoot);
  if (caveatsBtn) {
    caveatsBtn.addEventListener('click', () => {
      const notice = $('.resource-notice', dom.resourcesRoot);
      if (!notice) return;
      notice.setAttribute('tabindex', '-1');
      notice.scrollIntoView({ behavior: 'smooth', block: 'center' });
      notice.focus({ preventScroll: true });
    });
  }
}

function showNotFound(message) {
  destroyPlayer();
  const title = $('#notfound-title');
  if (title && message) title.textContent = message;
  showView('notfound');
  setDocumentTitle('Page not found');
  window.scrollTo({ top: 0, behavior: 'auto' });
}

/* 10. Player, downloads, citations --------------------------------------- */

function destroyPlayer() {
  if (state.plyr && typeof state.plyr.destroy === 'function') {
    try { state.plyr.destroy(); } catch (error) { /* element already gone */ }
  }
  state.plyr = null;
}

/**
 * Initialise Plyr on the freshly rendered <video>. Options deliberately:
 *   • autoplay: false        — school policy and reader autonomy
 *   • storage: disabled      — no localStorage writes beyond the theme
 *   • no analytics/tracking  — Plyr ships none
 */
function initPlayer(item) {
  const video = $('#fishtube-player', dom.watchRoot);
  if (!video) return;

  const notice = $('#asset-notice', dom.watchRoot);
  const download = $('#download-btn', dom.watchRoot);

  const markMissing = () => {
    if (!notice) return;
    notice.hidden = false;
    video.setAttribute('aria-hidden', 'true');
    video.style.visibility = 'hidden';
    if (download) {
      download.setAttribute('aria-disabled', 'true');
      download.removeAttribute('href');
      download.classList.remove('btn--primary');
      download.classList.add('btn--ghost');
      download.textContent = 'Export pending';
      download.title = 'The media file for this sample entry has not been published yet.';
    }
  };

  // A <source> failure does not bubble, so listen on both elements.
  const source = video.querySelector('source');
  if (source) source.addEventListener('error', markMissing);
  video.addEventListener('error', markMissing);
  video.addEventListener('stalled', () => {
    // A stalled network read is not necessarily an error; only flag hard failures.
    if (video.error) markMissing();
  });

  if (typeof window.Plyr === 'function') {
    try {
      state.plyr = new window.Plyr(video, {
        autoplay: false,
        // Plyr's defaults point at cdn.plyr.io for the control sprite and a
        // blank video. Both are overridden so the page makes zero third-party
        // requests and works on a filtered network.
        iconUrl: 'vendor/plyr/plyr.svg',
        blankVideo: 'about:blank',
        loadSprite: true,
        controls: ['play-large', 'play', 'progress', 'current-time', 'mute', 'volume', 'settings', 'pip', 'airplay', 'fullscreen'],
        settings: ['speed'],
        speed: { selected: 1, options: [0.75, 1, 1.25, 1.5, 2] },
        keyboard: { focused: true, global: false },
        tooltips: { controls: true, seek: true },
        storage: { enabled: false, key: 'fishtube' },
        i18n: {
          play: 'Play module',
          pause: 'Pause module',
          settings: 'Playback settings',
          speed: 'Playback speed',
          normal: 'Normal'
        }
      });
    } catch (error) {
      // Native controls remain usable if Plyr fails to enhance the element.
      state.plyr = null;
    }
  }

  const mediaUrl = item.filename ? CONFIG.mediaBase + item.filename : '';
  if (!mediaUrl) return;

  const downloadBtn = $('#download-btn', dom.watchRoot);
  if (downloadBtn) {
    downloadBtn.addEventListener('click', async (event) => {
      event.preventDefault();
      if (downloadBtn.getAttribute('aria-disabled') === 'true') return;

      // Verify the file exists before asking the browser to save it. A missing
      // placeholder would otherwise download a 404 page under a .mp4 name.
      let exists = true;
      try {
        const probe = await fetch(mediaUrl, { method: 'HEAD', credentials: 'omit', cache: 'no-store' });
        exists = probe.ok || probe.status === 405;
      } catch (error) {
        exists = true; // opaque network failure: let the browser try normally
      }

      if (!exists) {
        toast('That media file has not been published yet — see CONTRIBUTING.md.', true);
        return;
      }

      const anchor = document.createElement('a');
      anchor.href = mediaUrl;
      anchor.download = `fishtube-${item.id}.${item.filename.split('.').pop()}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      toast('Saved for offline study.');
    });
  }
}

function buildCitation(item) {
  const channel = channelOf(item);
  const author = channel ? channel.name : item.creator;
  const url = `${window.location.origin}${window.location.pathname}#/module/${item.id}`;
  return `${author}. (n.d.). ${item.title} [${typeLabel(item.type)}]. FISHTUBE, IMAS Student Network. ${url}`;
}

async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (error) {
      // fall through to the legacy path
    }
  }

  try {
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.top = '-1000px';
    document.body.appendChild(field);
    field.select();
    const ok = document.execCommand('copy');
    field.remove();
    return ok;
  } catch (error) {
    return false;
  }
}

function bindWatchEvents(item) {
  const cite = $('#cite-btn', dom.watchRoot);
  if (cite) {
    cite.addEventListener('click', async () => {
      const ok = await copyText(buildCitation(item));
      toast(ok ? 'Citation copied — paste it into your notes.' : 'Copy blocked by the browser. Select the page text instead.', !ok);
    });
  }

  const returnType = $('[data-return-type]', dom.watchRoot);
  if (returnType) {
    returnType.addEventListener('click', (event) => {
      event.preventDefault();
      setType(item.type);
      goHome();
    });
  }
}

/* 11. Dialogs, toasts, events, init -------------------------------------- */

/**
 * Dialog copy is static and authored here. No catalog or URL data is
 * interpolated, so this is safe to assign as HTML. It is also the canonical
 * explanation of the project's safety posture for teachers and contributors.
 */
const DIALOG_COPY = Object.freeze({
  about: {
    title: 'About FISHTUBE',
    body: `
      <h3>What this is</h3>
      <p>FISHTUBE is a static <strong>media analysis tool</strong> and <strong>digital portfolio</strong>
         for the IMAS Student Network. It presents original student learning modules, short explainers
         and practice recordings in a single, calm catalogue.</p>
      <h3>How it is built</h3>
      <p>The whole application is HTML, CSS and vanilla JavaScript. There is no backend, no database
         and no account system. The catalogue is a JSON file read once by your browser; search,
         filtering and sorting all happen locally.</p>
      <h3>What we do not do</h3>
      <ul>
        <li>No advertising, analytics, tracking pixels or third-party cookies.</li>
        <li>No remote media embeds, scraping or platform APIs.</li>
        <li>No usernames, passwords, comments or personal data collection.</li>
        <li>No copyrighted material: submitted media must be student-created or CC0.</li>
      </ul>
      <div class="callout"><p>The only thing stored in your browser is your light/dark theme choice.
      Clearing site data removes it.</p></div>
      <h3>Credits</h3>
      <p>Application code is MIT licensed. Playback enhancement uses
         <a href="https://plyr.io" target="_blank" rel="noopener noreferrer">Plyr</a> (MIT).
         Search uses <a href="https://www.fusejs.io" target="_blank" rel="noopener noreferrer">Fuse.js</a> (Apache-2.0),
         bundled locally with a built-in fallback if the file is unavailable.</p>`
  },
  policy: {
    title: 'Content policy',
    body: `
      <h3>The short version</h3>
      <p>If you did not create it, and it is not released under CC0, it does not belong here.</p>
      <h3>Accepted media</h3>
      <ul>
        <li><strong>Student-created work</strong> — recorded, composed, drawn or edited by the uploader.</li>
        <li><strong>CC0 / public-domain assets</strong> — with the source recorded in the submission form.</li>
        <li><strong>Formats</strong> — MP4 (H.264/AAC) or WebM (VP9/Opus) only.</li>
      </ul>
      <h3>Not accepted</h3>
      <ul>
        <li>Anything ripped, re-uploaded, screen-recorded or downloaded from a commercial platform.</li>
        <li>Commercial music, film clips, broadcast footage, paid stock or unlicensed fonts.</li>
        <li>Remote embeds or thumbnails hosted on third-party domains.</li>
        <li>Personal data — faces, names, student IDs, timetables or contact details without written consent.</li>
      </ul>
      <h3>Before upload</h3>
      <ul>
        <li>Strip all metadata: <code>exiftool -all= -overwrite_original file.mp4</code></li>
        <li>Rename to the generic convention: <code>module-001.mp4</code>, <code>short-002.webm</code>, <code>track-003.mp4</code>.</li>
        <li>Add a neutral SVG thumbnail; never a recognisable frame or a third-party image.</li>
        <li>Record the licence and source in your pull request.</li>
      </ul>
      <div class="callout"><p>Teachers and administrators can audit the entire catalogue by reading
      <code>data.json</code>. If an item is disputed, remove the file and its catalog entry — static
      hosting makes takedown immediate.</p></div>`
  },
  guide: {
    title: 'How to use FISHTUBE',
    body: `
      <h3>Browse without an account</h3>
      <p>Choose <strong>Videos</strong>, <strong>Shorts</strong>, <strong>Music</strong> or
         <strong>Channels</strong> above, then narrow by subject. Nothing is personalised and no viewing
         history is kept.</p>
      <h3>Search locally</h3>
      <p>Search matches titles, creators, subjects, tags and descriptions. It runs inside your browser
         against the local catalogue — there is no search server and no query logging.</p>
      <h3>Analyse, don’t just consume</h3>
      <p>Every module page includes analysis prompts. Use them in class discussion, or copy the citation
         into your notes. Playback speed can be adjusted from the player’s settings menu.</p>
      <h3>Export for offline study</h3>
      <p><strong>Export for Offline Study</strong> saves the original file to your device, for use where
         the network is unavailable. Media is published under CC0 or by its student creator; check the
         item’s licence line before redistributing.</p>
      <h3>Keyboard shortcuts</h3>
      <ul>
        <li><kbd>/</kbd> — focus search</li>
        <li><kbd>Esc</kbd> — close a dialog or clear search</li>
        <li><kbd>←</kbd> <kbd>→</kbd> — move between media-type tabs</li>
      </ul>
      <h3>Display</h3>
      <p>The theme toggle switches between dark and light and remembers your choice on this device only.</p>`
  }
});

function openDialog(mode) {
  const copy = DIALOG_COPY[mode];
  if (!copy || !dom.dialog) return;

  dom.dialogTitle.textContent = copy.title;
  dom.dialogBody.innerHTML = copy.body;
  dom.dialog.dataset.mode = mode;

  if (typeof dom.dialog.showModal === 'function') {
    if (!dom.dialog.open) dom.dialog.showModal();
  } else {
    dom.dialog.setAttribute('open', '');
  }
  dom.dialogBody.scrollTop = 0;
}

function closeDialog() {
  if (!dom.dialog) return;
  if (typeof dom.dialog.close === 'function') dom.dialog.close();
  else dom.dialog.removeAttribute('open');
}

let toastTimer = 0;
let toastHideTimer = 0;
function toast(message, isError = false) {
  if (!dom.toast) return;
  window.clearTimeout(toastTimer);
  window.clearTimeout(toastHideTimer);
  dom.toast.textContent = message;
  dom.toast.classList.toggle('is-error', Boolean(isError));
  dom.toast.hidden = false;

  // Force a frame so the transition runs when toasts repeat back-to-back.
  window.requestAnimationFrame(() => dom.toast.classList.add('is-visible'));

  toastTimer = window.setTimeout(() => {
    dom.toast.classList.remove('is-visible');
    toastHideTimer = window.setTimeout(() => { dom.toast.hidden = true; }, 240);
  }, 3600);
}

function setType(type) {
  if (!CONFIG.mediaTypes.includes(type) && type !== 'channel') return;
  if (state.type === type) return;

  state.type = type;
  resetPaging();

  dom.tabs.forEach((tab) => {
    const selected = tab.dataset.type === type;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
  });
}

function setSubject(subject) {
  state.subject = subject;
  resetPaging();
  renderHome();
}

function syncSearchUi() {
  if (!dom.searchClear) return;
  dom.searchClear.hidden = !state.query;
  if (dom.searchInput && dom.searchInput.value !== state.query) dom.searchInput.value = state.query;
}

const onSearchInput = debounce((value) => {
  const next = value.trimStart();
  if (next === state.query) return;
  state.query = next;
  resetPaging();
  if (dom.searchClear) dom.searchClear.hidden = !next;

  if (state.view !== 'home') {
    goHome({ preserveScroll: false });
  } else {
    renderHome();
  }
}, 150);

function resetFilters() {
  state.query = '';
  state.subject = 'all';
  state.sort = 'curated';
  resetPaging();
  syncSearchUi();
  if (dom.sortSelect) dom.sortSelect.value = 'curated';
  renderHome();
}

function bindEvents() {
  /* Theme ---------------------------------------------------------------- */
  dom.themeToggle.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    applyTheme(next, { persist: true });
    toast(next === 'light' ? 'Light mode on.' : 'Dark mode on.');
  });

  /* Search --------------------------------------------------------------- */
  dom.searchForm.addEventListener('submit', (event) => {
    event.preventDefault();
    onSearchInput.cancel();
    state.query = dom.searchInput.value.trimStart();
    resetPaging();
    syncSearchUi();
    if (state.view !== 'home') goHome();
    else renderHome();
  });

  dom.searchInput.addEventListener('input', (event) => {
    onSearchInput(event.target.value);
  });

  dom.searchClear.addEventListener('click', () => {
    onSearchInput.cancel();
    state.query = '';
    dom.searchInput.value = '';
    resetPaging();
    syncSearchUi();
    renderHome();
    dom.searchInput.focus();
  });

  /* Tabs (roving tabindex + arrow keys) ---------------------------------- */
  dom.tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => {
      setType(tab.dataset.type);
      goHome();
    });

    tab.addEventListener('keydown', (event) => {
      const keys = ['ArrowRight', 'ArrowLeft', 'Home', 'End'];
      if (!keys.includes(event.key)) return;
      event.preventDefault();

      let nextIndex = index;
      if (event.key === 'ArrowRight') nextIndex = (index + 1) % dom.tabs.length;
      if (event.key === 'ArrowLeft') nextIndex = (index - 1 + dom.tabs.length) % dom.tabs.length;
      if (event.key === 'Home') nextIndex = 0;
      if (event.key === 'End') nextIndex = dom.tabs.length - 1;

      const nextTab = dom.tabs[nextIndex];
      setType(nextTab.dataset.type);
      nextTab.focus();
      goHome();
    });
  });

  /* Catalogue controls --------------------------------------------------- */
  dom.subjectChips.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-subject]');
    if (!chip) return;
    setSubject(chip.dataset.subject);
  });

  dom.sortSelect.addEventListener('change', (event) => {
    state.sort = event.target.value;
    resetPaging();
    renderHome();
  });

  dom.loadMore.addEventListener('click', () => {
    state.page += 1;
    renderHome();

    // Keep keyboard focus sensible: next button if still present, else last card.
    if (!dom.loadMore.hidden) {
      dom.loadMore.focus();
    } else {
      const links = $$('.card-link, .channel-card a', dom.grid);
      if (links.length) links[links.length - 1].focus({ preventScroll: true });
      toast('All matching entries are now visible.');
    }
  });

  /* Grid delegation: retry + reset --------------------------------------- */
  dom.grid.addEventListener('click', async (event) => {
    const action = event.target.closest('[data-action]');
    if (!action) return;

    if (action.dataset.action === 'reset') {
      resetFilters();
    }

    if (action.dataset.action === 'retry') {
      state.status = 'loading';
      state.error = null;
      renderHome();
      await loadData();
      buildSearchIndexes();
      renderHome();
      updateHeroStats();
      applyRoute();
    }
  });

  /* Dialogs -------------------------------------------------------------- */
  $('#guide-btn').addEventListener('click', () => openDialog('guide'));
  $('#policy-btn').addEventListener('click', () => openDialog('policy'));
  $$('[data-dialog]').forEach((button) => {
    button.addEventListener('click', () => openDialog(button.dataset.dialog));
  });
  $('#dialog-close').addEventListener('click', closeDialog);
  $('#dialog-done').addEventListener('click', closeDialog);

  dom.dialog.addEventListener('click', (event) => {
    // Clicking the backdrop reports the dialog itself as the target.
    if (event.target === dom.dialog) closeDialog();
  });

  /* Hero shortcut -------------------------------------------------------- */
  $('#browse-btn').addEventListener('click', () => {
    const catalogue = $('#catalogue');
    if (catalogue) catalogue.scrollIntoView({ behavior: 'smooth', block: 'start' });
    dom.grid.setAttribute('tabindex', '-1');
    dom.grid.focus({ preventScroll: true });
  });

  /* Global keyboard shortcuts ------------------------------------------- */
  document.addEventListener('keydown', (event) => {
    const target = event.target;
    const isTyping = target instanceof Element && (
      /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable
    );

    if (event.key === '/' && !isTyping) {
      event.preventDefault();
      dom.searchInput.focus();
      dom.searchInput.select();
      return;
    }

    if (event.key === 'Escape' && target === dom.searchInput && dom.searchInput.value) {
      state.query = '';
      dom.searchInput.value = '';
      resetPaging();
      syncSearchUi();
      renderHome();
    }
  });

  /* Routing -------------------------------------------------------------- */
  window.addEventListener('hashchange', () => applyRoute());

  /* Theme follows the OS only while the visitor has not chosen explicitly. */
  const media = window.matchMedia('(prefers-color-scheme: light)');
  const onSchemeChange = (event) => {
    if (!storedTheme()) applyTheme(event.matches ? 'light' : 'dark');
  };
  if (typeof media.addEventListener === 'function') media.addEventListener('change', onSchemeChange);
}

/* Init -------------------------------------------------------------------- */

async function init() {
  cacheDom();
  // theme.js normally sets this before paint; recover from storage if it did not.
  applyTheme(storedTheme() || document.documentElement.dataset.theme || 'dark');
  bindEvents();
  syncSearchUi();
  renderSkeletons();

  await loadData();
  buildSearchIndexes();
  updateHeroStats();

  // applyRoute() handles the error state itself, and still lets the static
  // external-tools directory open even if data.json is unavailable.
  applyRoute();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
