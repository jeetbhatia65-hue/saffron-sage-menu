// Customer menu app: page-turn presentation, gallery, search/filters, dish detail with 3D viewer.
import { UI, ALLERGENS } from './i18n.js?v=4';
import { LivingPhoto } from './living-photo.js?v=1';
import { loadFonts } from '../assets/fonts.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = {
  get(k, d) { try { const v = sessionStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
  getL(k) { try { return localStorage.getItem(k); } catch { return null; } },
  setL(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
};

const params = new URLSearchParams(location.search);
const S = {
  data: null, lang: 'en', view: 'page', cat: null, q: '', diet: new Set(), availOnly: false, excl: new Set(),
  slug: null, table: null, preview: params.get('preview') === '1', turning: false, modalSlug: null,
};

const ICON = {
  cube: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/></svg>',
  leaf: '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:12px;height:12px"><path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14zM5 19l7-7"/></svg>',
  chili: '<svg viewBox="0 0 24 24"><path d="M14.5 6.5c2.5.3 4.5 2.4 4.3 5.4-.4 5.6-6.6 9.4-13.3 9 4.2-1.6 6.6-4.4 7.2-8.3.3-2 .6-4.7 1.8-6.1z"/><path d="M14.6 6.4c.2-1.6 1-2.8 2.4-3.4" stroke="#4d6b2e" stroke-width="1.8" fill="none"/></svg>',
  warn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.5M12 17.2v.3"/></svg>',
  photo: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5.5" width="17" height="13" rx="2"/><circle cx="9" cy="10.5" r="1.6"/><path d="M20.5 16l-5-5-8 7.5"/></svg>',
};

// ---------- text helpers ----------
const t = (k, vars) => { let s = (UI[S.lang] && UI[S.lang][k]) || UI.en[k] || k; if (vars) for (const [a, b] of Object.entries(vars)) s = s.replace(`{${a}}`, b); return s; };
const L = (obj) => (obj ? obj[S.lang] || obj.en || '' : '');
const setting = (k) => S.data.settings[`${k}_${S.lang}`] || S.data.settings[`${k}_en`] || '';
function price(p) {
  const c = S.data.settings.currency || { symbol: '$', position: 'before', decimals: 0 };
  const dec = Number.isInteger(p) ? c.decimals : Math.max(c.decimals, 2);
  const n = Number(p).toLocaleString(S.lang === 'de' ? 'de-DE' : 'en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  return c.position === 'after' ? `${n} ${c.symbol}` : `${c.symbol}${n}`;
}
const catById = (id) => S.data.categories.find((c) => c.id === id);
const hash = (s) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
const rand = (seed) => () => { seed = Math.imul(seed ^ (seed >>> 15), 2246822507) >>> 0; seed = Math.imul(seed ^ (seed >>> 13), 3266489909) >>> 0; return ((seed ^= seed >>> 16) >>> 0) / 4294967296; };

// ---------- data ----------
function filtered() {
  const q = S.q.trim().toLowerCase();
  return S.data.dishes.filter((d) => {
    if (S.cat && d.category_id !== S.cat) return false;
    if (S.availOnly && !d.available) return false;
    for (const f of S.diet) { if (f === 'vegetarian' ? !(d.is_veg || d.dietary.includes('vegetarian')) : !d.dietary.includes(f)) return false; }
    for (const a of S.excl) if (d.allergens.includes(a)) return false;
    if (q) {
      const hay = [d.name.en, d.name.de, d.short.en, d.short.de, d.ingredients.en, d.ingredients.de, L(catById(d.category_id)?.name)].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
function saveState() { store.set('menu.state', { view: S.view, cat: S.cat, slug: S.slug, q: S.q, diet: [...S.diet], availOnly: S.availOnly, excl: [...S.excl], table: S.table, scroll: S.view === 'gallery' ? scrollY : 0 }); }

async function loadMenu() {
  const url = 'api/menu.json';   // static demo: published menu exported from the admin database
  const res = await fetch(url, { credentials: 'same-origin', cache: 'no-cache' });
  if (S.preview && res.status === 401) { S.preview = false; return loadMenu(); }
  if (!res.ok) throw new Error('menu ' + res.status);
  return res.json();
}

// ---------- theme & branding ----------
function applyTheme() {
  const s = S.data.settings; const root = document.documentElement.style;
  for (const [k, v] of Object.entries(s.colors || {})) root.setProperty(`--${k}`, v);
  const f = s.fonts || {};
  if (f.heading) root.setProperty('--f-head', `'${f.heading}', 'Times New Roman', serif`);
  if (f.body) root.setProperty('--f-body', `'${f.body}', system-ui, sans-serif`);
  if (f.brand) root.setProperty('--f-brand', `'${f.brand}', serif`);
  loadFonts(f);
  $('meta[name="theme-color"]').content = s.colors?.surround || '#1f1915';
  $('#brandLogo').src = s.logo || 'assets/logo-default.svg';
  $('link[rel="icon"]').href = s.logo || 'assets/logo-default.svg';
  $('#brandName').textContent = s.name;
}
function renderStatic() {
  document.documentElement.lang = S.lang;
  document.title = `${S.data.settings.name} · ${t('view_page') === 'Menüseiten' ? 'Speisekarte' : 'Menu'}`;
  $('#brandTagline').textContent = setting('tagline');
  $('#disclaimer').textContent = setting('disclaimer');
  $$('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  $$('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); el.setAttribute('aria-label', t(el.dataset.i18nTitle)); });
  $('#infoBtn').setAttribute('aria-label', t('info')); $('#prevBtn').setAttribute('aria-label', t('prev')); $('#nextBtn').setAttribute('aria-label', t('next'));
  $('#searchInput').placeholder = t('search');
  const langs = S.data.settings.languages || ['en'];
  $('#langSwitch').innerHTML = langs.length > 1 ? langs.map((l) => `<button type="button" data-lang="${l}" aria-pressed="${l === S.lang}">${l.toUpperCase()}</button>`).join('') : '';
  if (S.table) { $('#tableBadge').hidden = false; $('#tableBadge').textContent = `${t('table')} ${S.table}`; }
  if (S.preview) { $('#previewBanner').hidden = false; $('#previewBanner').textContent = t('preview_banner'); }
}

// ---------- categories ----------
function renderCats() {
  const used = new Set(S.data.dishes.map((d) => d.category_id));
  const cats = S.data.categories.filter((c) => used.has(c.id));
  $('#cats').innerHTML = `<button class="cat" type="button" data-cat="" aria-current="${!S.cat}">${esc(t('all'))}</button>` +
    cats.map((c) => `<button class="cat" type="button" data-cat="${c.id}" aria-current="${S.cat === c.id}">${esc(L(c.name))}</button>`).join('');
  const cur = $('#cats [aria-current="true"]'); if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'instant' });
}
function setCat(id) {
  S.cat = id || null; S.slug = null; renderCats(); renderView(true); saveState();
}

// ---------- filters ----------
function filterCount() { return S.diet.size + S.excl.size + (S.availOnly ? 1 : 0) + (S.q.trim() ? 1 : 0); }
function renderFilterUI() {
  $('#dietChips').innerHTML = ['vegetarian', 'vegan', 'gluten-free'].map((k) => `<button class="chip" type="button" data-diet="${k}" aria-pressed="${S.diet.has(k)}">${esc(t(k))}</button>`).join('');
  $('#allergenChips').innerHTML = Object.entries(ALLERGENS).map(([k, v]) => `<button class="chip" type="button" data-excl="${k}" aria-pressed="${S.excl.has(k)}">${esc(v[S.lang === 'de' ? 1 : 0])}</button>`).join('');
  $('#availOnly').checked = S.availOnly; $('#searchInput').value = S.q;
  updateCounts();
}
function updateCounts() {
  const n = filterCount(), list = filtered();
  $('#filterCount').hidden = !n; $('#filterCount').textContent = n;
  $('#showResults').textContent = t(list.length === 1 ? 'show_results_1' : 'show_results', { n: list.length });
  $('#resultNote').textContent = n ? t(list.length === 1 ? 'results_1' : 'results', { n: list.length }) : '';
}
function clearFilters() { S.q = ''; S.diet.clear(); S.excl.clear(); S.availOnly = false; renderFilterUI(); renderView(true); saveState(); }

// ---------- page view ----------
// [left %, top %, width %] around the plate, kept clear of the 3D badge and the page arrows.
const SLOTS = [[-4, 7, 16], [81, 16, 15], [86, 67, 14], [-4, 67, 15], [44, -6, 12], [68, 87, 12.5], [15, 86, 11.5]];
// Ingredients that have a second picture, so two pieces on one page are never identical.
const GARNISH_ALT = new Set(['coffee', 'garlic', 'lemon', 'mint', 'parmesan', 'parsley', 'peppercorn', 'rosemary', 'sesame']);
// Natural size of each ingredient next to the others (1 = a basil leaf).
const GARNISH_SIZE = { rosemary: 1.55, chili: 1.35, garlic: 1.2, lemon: 1.2, mint: 1.2, parsley: 1.3, coriander: 1.15, tomato: 1.15, parmesan: 1.1, sesame: 0.95, coffee: 0.9, peppercorn: 0.85 };
function garnishHTML(d) {
  if (!d.garnish.length) return '';
  const R = rand(hash(d.slug)); const n = Math.min(SLOTS.length, 4 + d.garnish.length); const seen = {};
  return SLOTS.slice(0, n).map(([x, y, s], i) => {
    const g = d.garnish[i % d.garnish.length]; const r = Math.round(R() * 300 - 150);
    seen[g] = (seen[g] || 0) + 1; const file = GARNISH_ALT.has(g) && seen[g] % 2 === 0 ? `${g}-2` : g;
    const size = s * (0.85 + R() * 0.3) * (GARNISH_SIZE[g] || 1);
    return `<span class="garnish" style="left:${x}%;top:${y}%;--s:${size.toFixed(2)}%;--i:${i};--fx:${(50 - x) * 3}%;--fy:${(50 - y) * 3}%"><img src="assets/garnish/${esc(file)}.webp?v=6" alt="" loading="lazy" style="--r:${r}deg;--dur:${5 + R() * 4}s;--delay:${-R() * 5}s"></span>`;
  }).join('');
}
function tagsHTML(d, full = false) {
  const out = [];
  if (!d.available) out.push(`<span class="tag na">${esc(t('sold_out'))}</span>`);
  if (d.dietary.includes('vegan')) out.push(`<span class="tag veg">${ICON.leaf}${esc(t('vegan'))}</span>`);
  else if (d.is_veg || d.dietary.includes('vegetarian')) out.push(`<span class="tag veg"><span class="dot"></span>${esc(t('vegetarian'))}</span>`);
  else if (full) out.push(`<span class="tag"><span class="dot" style="color:#9c3b2a"></span>${esc(t('non_veg'))}</span>`);
  if (d.dietary.includes('gluten-free')) out.push(`<span class="tag">${esc(t('gluten-free'))}</span>`);
  if (d.spice > 0) out.push(`<span class="tag hot">${esc(t('spice_' + d.spice))}</span>`);
  return out.join('');
}
function leafHTML(d) {
  const cat = catById(d.category_id);
  return `<div class="shade"></div>
    <button class="dish-visual" type="button" data-open="${esc(d.slug)}" aria-label="${esc(t('explore'))}: ${esc(L(d.name))}">
      <span class="placeholder"></span>
      ${d.image ? `<img class="dish-img" src="${esc(d.image)}" alt="${esc(L(d.name))}" decoding="async">` : ''}
      ${garnishHTML(d)}
      ${d.model ? `<span class="badge-3d">${ICON.cube}3D</span>` : ''}
    </button>
    <div class="dish-text">
      <p class="dish-kicker">${esc(d.featured ? t('featured') : L(cat?.name))}</p>
      <h2 class="dish-name">${esc(L(d.name))}</h2>
      <p class="dish-short">${esc(L(d.short))}</p>
      <div class="dish-price${d.available ? '' : ' na'}">${price(d.price)}</div>
      <div class="mini-tags">${tagsHTML(d)}</div>
      <button class="btn ghost explore" type="button" data-open="${esc(d.slug)}">${d.model ? ICON.cube + esc(t('view3d')) : esc(t('explore'))}</button>
    </div>`;
}
function makeLeaf(d) {
  const el = document.createElement('article'); el.className = 'leaf paper'; el.dataset.slug = d.slug;
  el.setAttribute('aria-roledescription', 'slide'); el.innerHTML = leafHTML(d); return el;
}
function preload(d) { if (d && d.image) { const i = new Image(); i.decoding = 'async'; i.src = d.image; } }
function renderPage(animate = false, dir = 0) {
  const list = filtered(); const leaves = $('#leaves');
  $('#empty').hidden = list.length > 0; $('#pageview').hidden = !list.length;
  if (!list.length) { leaves.innerHTML = ''; return; }
  let i = list.findIndex((d) => d.slug === S.slug); if (i < 0) i = 0;
  const d = list[i]; S.slug = d.slug;
  const old = leaves.querySelector('.leaf:not(.turn-away)');
  const leaf = makeLeaf(d);
  if (!animate || !old || reduceMotion()) {
    leaves.innerHTML = ''; leaf.classList.add('enter'); leaves.appendChild(leaf);
  } else if (dir >= 0) { // turn forward: old page swings away to reveal the new one beneath
    leaf.classList.add('enter'); leaves.insertBefore(leaf, old);
    old.classList.add('turn-away'); S.turning = true;
    old.addEventListener('animationend', (e) => { if (e.target === old) { old.remove(); S.turning = false; } }, { once: false });
    setTimeout(() => { old.remove(); S.turning = false; }, 1100);
  } else { // turn back: the previous page swings back over the current one
    leaf.classList.add('turn-in', 'enter'); leaves.appendChild(leaf); S.turning = true;
    setTimeout(() => { old.remove(); leaf.classList.remove('turn-in'); S.turning = false; }, 1000);
  }
  $('#prevBtn').disabled = i === 0; $('#nextBtn').disabled = i === list.length - 1;
  const cat = catById(d.category_id);
  $('#pager').innerHTML = `<i>${i + 1}</i> ${esc(t('of'))} ${list.length} · ${esc(L(cat?.name))}`;
  if (!S.cat) $$('#cats .cat').forEach((b) => b.setAttribute('aria-current', String(!b.dataset.cat)));
  preload(list[i + 1]); preload(list[i - 1]);
  saveState();
}
function turn(delta) {
  if (S.turning) return;
  const list = filtered(); const i = list.findIndex((d) => d.slug === S.slug); const n = i + delta;
  if (n < 0 || n >= list.length) return;
  S.slug = list[n].slug; renderPage(true, delta);
}

// ---------- gallery ----------
function cardHTML(d, i) {
  return `<article class="card${d.available ? '' : ' unavailable'}" style="--i:${i}">
    <button class="thumb" type="button" data-open="${esc(d.slug)}" aria-label="${esc(L(d.name))}">
      ${d.image ? `<img src="${esc(d.image)}" alt="" loading="lazy" decoding="async">` : ''}
      ${d.model ? `<span class="badge-3d">${ICON.cube}3D</span>` : ''}
    </button>
    <h4>${esc(L(d.name))}</h4><p>${esc(L(d.short))}</p>
    <div class="mini-tags">${tagsHTML(d)}</div>
    <div class="row"><span class="price">${price(d.price)}</span><button class="btn" type="button" data-open="${esc(d.slug)}">${esc(t('view'))}</button></div>
  </article>`;
}
function renderGallery() {
  const list = filtered(); const g = $('#gallery');
  $('#empty').hidden = list.length > 0;
  if (!list.length) { g.innerHTML = ''; return; }
  if (S.cat) { g.innerHTML = `<div class="grid">${list.map(cardHTML).join('')}</div>`; return; }
  let html = '', k = 0;
  for (const c of S.data.categories) {
    const items = list.filter((d) => d.category_id === c.id); if (!items.length) continue;
    html += `<h3>${esc(L(c.name))}</h3><div class="grid">${items.map((d) => cardHTML(d, k++)).join('')}</div>`;
  }
  g.innerHTML = html;
}

function renderView(reset = false) {
  $('#loading').hidden = true;
  const page = S.view === 'page';
  $('#pageview').hidden = !page; $('#gallery').hidden = page;
  $('#book').classList.toggle('wide', !page);
  $('#book').classList.toggle('page-mode', page);
  $('#viewPage').setAttribute('aria-pressed', String(page)); $('#viewGallery').setAttribute('aria-pressed', String(!page));
  if (page) renderPage(false); else { renderGallery(); if (reset) scrollTo({ top: 0 }); }
  updateCounts();
}

// ---------- dish modal ----------
let living = null;
let viewer = null, viewerMod = null, viewerDisposeTimer = null, hintShown = store.get('menu.hint', false), photoZoom = 1;
const modal = $('#dishModal');
function modalList() { const l = filtered(); return l.some((d) => d.slug === S.modalSlug) ? l : S.data.dishes; }
function spiceHTML(n) { return `<span class="spice" aria-hidden="true">${[1, 2, 3].map((i) => ICON.chili.replace('<svg', `<svg class="${i <= n ? '' : 'off'}"`)).join('')}</span>`; }

function renderDetail(d) {
  const cat = catById(d.category_id);
  $('#dCat').textContent = L(cat?.name); $('#dName').textContent = L(d.name); $('#dShort').textContent = L(d.short);
  $('#dPrice').textContent = price(d.price); $('#dTags').innerHTML = tagsHTML(d, true);
  $('#dUnavailable').hidden = d.available; $('#dUnavailable').textContent = t('sold_out');
  $('#dDesc').textContent = L(d.description);
  const facts = [];
  if (L(d.ingredients)) facts.push([t('ingredients'), esc(L(d.ingredients))]);
  const diet = [d.is_veg || d.dietary.includes('vegetarian') ? t('vegetarian') : t('non_veg'), ...d.dietary.filter((x) => x !== 'vegetarian').map((x) => t(x))];
  facts.push([t('dietary'), esc(diet.join(' · '))]);
  facts.push([t('spice'), spiceHTML(d.spice) + esc(t('spice_' + (d.spice || 0)))]);
  if (d.prep_time) facts.push([t('prep'), esc(t('minutes', { n: d.prep_time }))]);
  if (d.calories) facts.push([t('calories'), esc(t('kcal', { n: d.calories }))]);
  $('#dFacts').innerHTML = facts.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${b}</dd></div>`).join('');
  const al = d.allergens.map((a) => (ALLERGENS[a] ? ALLERGENS[a][S.lang === 'de' ? 1 : 0] : a));
  $('#dAllergens').innerHTML = `<h5>${ICON.warn}${esc(t('allergens'))}</h5>` +
    (al.length ? `<div class="allergen-list">${al.map((a) => `<span>${esc(a)}</span>`).join('')}</div>` : `<p style="margin-bottom:8px">${esc(t('no_allergens'))}</p>`) +
    `<p>${esc(t(d.allergens_verified ? 'allergens_verified' : 'allergens_unverified'))}</p>`;
  const det = $('#detail'); det.classList.remove('swap'); void det.offsetWidth; det.classList.add('swap'); det.scrollTop = 0;
  const list = modalList(); const i = list.findIndex((x) => x.slug === d.slug);
  $('#mPrev').disabled = i <= 0; $('#mNext').disabled = i >= list.length - 1;
}

async function showMedia(d) {
  clearTimeout(viewerDisposeTimer);
  const badge = $('#viewerBadge'), host = $('#viewerHost'), photo = $('#photoStage'), note = $('#viewerNote');
  const canWebGL = await import('./viewer.js?v=2').then((m) => { viewerMod = m; return m.webglAvailable(); }).catch(() => false);
  const use3d = !!(d.model && canWebGL);
  $('#spinBtn').hidden = !use3d; note.hidden = true;
  if (!use3d) {
    host.hidden = true; photo.hidden = false;
    if (!living) living = new LivingPhoto(photo);
    living.setImage(d.image, L(d.name)); living.start();
    badge.className = 'viewer-badge photo'; badge.innerHTML = ICON.photo + esc(t('photo'));
    note.hidden = false; note.textContent = d.model && !canWebGL ? t('webgl_off') : t('no3d');
    $('#viewerLoading').hidden = true; $('#viewerHint').hidden = true;
    if (viewer) viewer.stop();
    return;
  }
  host.hidden = false; photo.hidden = true; if (living) living.stop();
  badge.className = 'viewer-badge'; badge.innerHTML = ICON.cube + esc(t('interactive3d'));
  if (!viewer) {
    try {
      viewer = new viewerMod.DishViewer(host, {
        onProgress: (p) => { $('#loadBar').style.strokeDashoffset = String(94.2 * (1 - p)); },
        onInteract: hideHint,
        onContextLost: () => { viewer = null; host.innerHTML = ''; showMedia({ ...d, model: '' }); },
      });
    } catch { return showMedia({ ...d, model: '' }); }
  }
  viewer.start();
  $('#loadBar').style.strokeDashoffset = '94.2'; $('#viewerLoading').hidden = false;
  try {
    const ok = await viewer.load(d.model);
    if (ok) { $('#viewerLoading').hidden = true; if (!hintShown) showHint(); }
  } catch (e) {
    console.warn('3D model failed to load, showing photo instead', e); $('#viewerLoading').hidden = true; showMedia({ ...d, model: '' });
  }
}
function showHint() { const h = $('#viewerHint'); h.hidden = false; h.classList.remove('out'); clearTimeout(showHint.t); showHint.t = setTimeout(hideHint, 6000); }
function hideHint() {
  const h = $('#viewerHint'); if (h.hidden) return; hintShown = true; store.set('menu.hint', true);
  h.classList.add('out'); setTimeout(() => { h.hidden = true; }, 400);
}

function openDish(slug, { push = true } = {}) {
  const d = S.data.dishes.find((x) => x.slug === slug); if (!d) return;
  const wasOpen = !modal.hidden; S.modalSlug = slug;
  if (!wasOpen) { modal.hidden = false; modal.classList.remove('closing'); document.body.style.overflow = 'hidden'; S.lastFocus = document.activeElement; }
  renderDetail(d); showMedia(d);
  const url = `${location.pathname}${location.search}#dish=${encodeURIComponent(slug)}`;
  if (push && !wasOpen) history.pushState({ dish: slug }, '', url); else history.replaceState({ dish: slug }, '', url);
  if (!wasOpen) setTimeout(() => $('.modal-close', modal).focus({ preventScroll: true }), 50);
}
function closeDish({ fromPop = false } = {}) {
  if (modal.hidden) return;
  if (!fromPop && history.state && history.state.dish) { history.back(); return; }
  $('#viewer').classList.remove('expanded');
  modal.classList.add('closing');
  setTimeout(() => { modal.hidden = true; modal.classList.remove('closing'); document.body.style.overflow = ''; }, reduceMotion() ? 0 : 280);
  if (living) living.stop();
  if (viewer) { viewer.stop(); viewerDisposeTimer = setTimeout(() => { if (viewer) { viewer.dispose(); viewer = null; } }, 400); }
  // keep the customer's place: show the dish they were looking at
  if (S.view === 'page' && S.modalSlug && filtered().some((x) => x.slug === S.modalSlug) && S.modalSlug !== S.slug) { S.slug = S.modalSlug; renderPage(false); }
  S.modalSlug = null; if (S.lastFocus) S.lastFocus.focus({ preventScroll: true });
  saveState();
}
function stepDish(delta) {
  const list = modalList(); const i = list.findIndex((x) => x.slug === S.modalSlug); const n = list[i + delta];
  if (n) openDish(n.slug, { push: false });
}
function viewerAction(act) {
  const photoMode = !$('#photoStage').hidden;
  if (act === 'expand') { const v = $('#viewer'); const on = v.classList.toggle('expanded'); $('#expandBtn').title = t(on ? 'collapse' : 'expand'); $('#expandBtn').setAttribute('aria-pressed', String(on)); return; }
  if (photoMode) {
    if (!living) return;
    if (act === 'zoom-in') living.zoomBy(1.25);
    if (act === 'zoom-out') living.zoomBy(1 / 1.25);
    if (act === 'reset') living.reset();
    return;
  }
  if (!viewer) return;
  hideHint();
  if (act === 'zoom-in') viewer.zoom(0.78);
  if (act === 'zoom-out') viewer.zoom(1.28);
  if (act === 'reset') viewer.reset();
  if (act === 'spin') { const on = $('#spinBtn').getAttribute('aria-pressed') !== 'true'; $('#spinBtn').setAttribute('aria-pressed', String(on)); viewer.setAutoRotate(on); }
}

// ---------- sheets ----------
function openSheet(el) { el.hidden = false; el.classList.remove('closing'); setTimeout(() => (el.querySelector('input, button.chip, .icon-btn') || el).focus({ preventScroll: true }), 60); }
function closeSheet(el) { if (el.hidden) return; el.classList.add('closing'); setTimeout(() => { el.hidden = true; el.classList.remove('closing'); }, reduceMotion() ? 0 : 260); }
function renderInfo() {
  const s = S.data.settings; $('#infoTitle').textContent = s.name;
  const rows = [];
  if (setting('hours')) rows.push([t('hours'), esc(setting('hours'))]);
  if (s.address) rows.push([t('address'), `<a href="https://maps.google.com/?q=${encodeURIComponent(s.address)}" target="_blank" rel="noopener">${esc(s.address)}</a>`]);
  const contact = [s.phone && `<a href="tel:${esc(s.phone.replace(/\s/g, ''))}">${esc(s.phone)}</a>`, s.email && `<a href="mailto:${esc(s.email)}">${esc(s.email)}</a>`, s.website && `<a href="${esc(s.website)}" target="_blank" rel="noopener">${esc(s.website.replace(/^https?:\/\//, ''))}</a>`].filter(Boolean);
  if (contact.length) rows.push([t('contact'), contact.join('<br>')]);
  const soc = Object.entries(s.social || {}).filter(([, v]) => /^https?:\/\//.test(v));
  if (soc.length) rows.push([t('follow'), `<span class="social">${soc.map(([k, v]) => `<a href="${esc(v)}" target="_blank" rel="noopener">${esc(k[0].toUpperCase() + k.slice(1))}</a>`).join('')}</span>`]);
  if (S.table) rows.push([t('table'), esc(S.table)]);
  rows.push([t('credits'), `<a href="credits.html">${esc(t('credits_link'))}</a>`]);
  $('#infoBody').innerHTML = `<dl>${rows.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${b}</dd></div>`).join('')}</dl>`;
}

// ---------- events ----------
function bind() {
  document.addEventListener('click', (e) => {
    const el = e.target.closest('button, [data-close]'); if (!el) return;
    if (el.dataset.lang) { S.lang = el.dataset.lang; store.setL('menu.lang', S.lang); renderAll(); if (!modal.hidden) { const d = S.data.dishes.find((x) => x.slug === S.modalSlug); renderDetail(d); showMedia(d); } return; }
    if (el.dataset.cat !== undefined && el.classList.contains('cat')) { setCat(Number(el.dataset.cat) || null); return; }
    if (el.dataset.open) { if (S.swiped) return; openDish(el.dataset.open); return; }
    if (el.dataset.diet) { S.diet.has(el.dataset.diet) ? S.diet.delete(el.dataset.diet) : S.diet.add(el.dataset.diet); el.setAttribute('aria-pressed', String(S.diet.has(el.dataset.diet))); S.slug = null; renderView(); saveState(); return; }
    if (el.dataset.excl) { S.excl.has(el.dataset.excl) ? S.excl.delete(el.dataset.excl) : S.excl.add(el.dataset.excl); el.setAttribute('aria-pressed', String(S.excl.has(el.dataset.excl))); S.slug = null; renderView(); saveState(); return; }
    if (el.dataset.clear !== undefined) { clearFilters(); return; }
    if (el.dataset.act) { viewerAction(el.dataset.act); return; }
    if (el.dataset.close !== undefined) { const sh = el.closest('.sheet'); if (sh) closeSheet(sh); else closeDish(); }
  });
  $('#prevBtn').onclick = () => turn(-1); $('#nextBtn').onclick = () => turn(1);
  $('#mPrev').onclick = () => stepDish(-1); $('#mNext').onclick = () => stepDish(1);
  $('#viewPage').onclick = () => { if (S.view !== 'page') { S.view = 'page'; renderView(); saveState(); } };
  $('#viewGallery').onclick = () => { if (S.view !== 'gallery') { S.view = 'gallery'; renderView(true); saveState(); } };
  $('#searchBtn').onclick = () => { renderFilterUI(); openSheet($('#filterSheet')); };
  $('#infoBtn').onclick = () => { renderInfo(); openSheet($('#infoSheet')); };
  let qt; $('#searchInput').addEventListener('input', (e) => { clearTimeout(qt); qt = setTimeout(() => { S.q = e.target.value; S.slug = null; renderView(); saveState(); }, 180); });
  $('#searchInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') closeSheet($('#filterSheet')); });
  $('#availOnly').onchange = (e) => { S.availOnly = e.target.checked; S.slug = null; renderView(); saveState(); };

  // swipe to turn pages
  const pv = $('#pageview'); let sx = 0, sy = 0, st = 0, tracking = false;
  pv.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button !== 0) return; tracking = true; sx = e.clientX; sy = e.clientY; st = Date.now(); S.swiped = false; });
  pv.addEventListener('pointerup', (e) => {
    if (!tracking) return; tracking = false; const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3 && Date.now() - st < 900) { S.swiped = true; turn(dx < 0 ? 1 : -1); setTimeout(() => { S.swiped = false; }, 50); }
  });
  pv.addEventListener('pointercancel', () => { tracking = false; });

  document.addEventListener('keydown', (e) => {
    if (e.target.matches?.('input, textarea, select')) return;
    if (!modal.hidden) {
      if (e.key === 'Escape') { if ($('#viewer').classList.contains('expanded')) viewerAction('expand'); else closeDish(); }
      if (e.key === 'ArrowRight' && !e.target.closest?.('.viewer')) stepDish(1);
      if (e.key === 'ArrowLeft' && !e.target.closest?.('.viewer')) stepDish(-1);
      return;
    }
    const sh = $$('.sheet').find((x) => !x.hidden); if (sh) { if (e.key === 'Escape') closeSheet(sh); return; }
    if (S.view === 'page' && e.key === 'ArrowRight') turn(1);
    if (S.view === 'page' && e.key === 'ArrowLeft') turn(-1);
  });
  window.addEventListener('popstate', () => {
    const m = location.hash.match(/dish=([^&]+)/);
    if (m) openDish(decodeURIComponent(m[1]), { push: false }); else closeDish({ fromPop: true });
  });
  window.addEventListener('scroll', () => { clearTimeout(bind.st); bind.st = setTimeout(saveState, 200); }, { passive: true });
}

function renderAll() { renderStatic(); renderCats(); renderFilterUI(); renderView(); }

async function init() {
  bind();
  // expose the page height to CSS so the dish picture always fits the page
  const leaves = $('#leaves');
  if (window.ResizeObserver) new ResizeObserver(() => leaves.style.setProperty('--lh', leaves.clientHeight + 'px')).observe(leaves);
  try { S.data = await loadMenu(); } catch (e) {
    console.error(e); $('#loading').innerHTML = `<p>${esc(UI.en.menu_error)}</p><button class="btn" type="button" onclick="location.reload()">${esc(UI.en.retry)}</button>`; return;
  }
  const langs = S.data.settings.languages || ['en'];
  const want = store.getL('menu.lang') || S.data.settings.defaultLang || (navigator.language || 'en').slice(0, 2);
  S.lang = langs.includes(want) ? want : langs[0];
  const saved = store.get('menu.state', {});
  const qTable = params.get('table');
  S.table = qTable ? qTable.replace(/[^\w-]/g, '').slice(0, 20) : saved.table || null;
  if (saved.view) Object.assign(S, { view: saved.view, cat: saved.cat || null, slug: saved.slug || null, q: saved.q || '', availOnly: !!saved.availOnly, diet: new Set(saved.diet || []), excl: new Set(saved.excl || []) });
  if (S.cat && !catById(S.cat)) S.cat = null;
  applyTheme(); renderAll();
  if (S.view === 'gallery' && saved.scroll) requestAnimationFrame(() => scrollTo({ top: saved.scroll }));
  if (S.view === 'page' && !store.get('menu.swipeHint', false) && matchMedia('(pointer: coarse)').matches) {
    const h = document.createElement('div'); h.className = 'swipe-hint'; h.textContent = t('swipe_hint'); $('#pageview').appendChild(h); store.set('menu.swipeHint', true); setTimeout(() => h.remove(), 4200);
  }
  if (S.table && qTable) fetch(`api/tables/${encodeURIComponent(S.table)}.json`).then((r) => (r.ok ? r.json() : { valid: false })).then((r) => { if (!r.valid) { S.table = null; $('#tableBadge').hidden = true; saveState(); } }).catch(() => {});
  const m = location.hash.match(/dish=([^&]+)/); if (m) openDish(decodeURIComponent(m[1]), { push: false });
  saveState();
}
init();
