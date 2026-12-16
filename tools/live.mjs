// Build step: pull live data (read-only GETs) and generate the static mockup pages.
//  - index.html        homepage menus + product carousels (between <!--LIVE:x--> markers)
//  - equipment.html    category page (category landing + product list)
//  - sale.html, clearance.html, new.html   product list pages (same list template)
//  - product-<code>.html  a handful of full product detail pages, plus pd/<code>.json for full quick view
//  - menus.json        mega menu + mobile menu data (loaded on first open)
//  - search.json       every pulled product, for predictive search, search.html, category samples and product.html
//  - search.html       search results / sample category list (rendered in the browser from search.json)
//  - product.html      sample product page for products without a built detail page
//  - test.html         list of every page with PageSpeed test links
// Everything is written to _site/ (the folder GitHub Pages publishes).
// Fails (exit 1) instead of publishing a broken site if the data looks wrong.
// Usage: node tools/live.mjs                 (fetch live)
//        node tools/live.mjs sample.json     (use saved data, for testing)
import fs from 'node:fs/promises';
const OUT = process.env.OUT_DIR || '_site';
await fs.mkdir(`${OUT}/pd`, { recursive: true });
const PAGES_URL = process.env.PAGES_URL || 'https://alexkalokerinos.github.io/reward-speed-test/';
import { extract, extractList, extractProduct } from './live-extract.mjs';

const SITE = 'https://www.rewardhospitality.com.au';
// pages this mockup builds itself; everything else links to the live site
const LISTS = [
  { file: 'equipment.html', path: '/equipment', key: 'equipment', bg: '#14304e', icon: '/Images/Category_Icons/Category-Icons_Furniture-_-Equipment.svg' },
  { file: 'sale.html', path: '/sale/all-sale', alias: ['/sale'], key: 'sale', bg: '#0c2e4c' },
  { file: 'clearance.html', path: '/clearance', alias: ['/sale/clearance'], key: 'clearance', bg: '#000000' },
  { file: 'new.html', path: '/new', key: 'new', bg: '#007d81' },
];
// a handful of products get a full detail page (picked from the homepage carousels by code)
const DETAIL = ['4007087', '4007085', '4007072', '4029051', '1442010', '3460256', '1324100'];
// extra detail pages pulled straight from a live product URL (e.g. pack-size / Special Order examples)
const DETAIL_URLS = [
  '/hotel/room-accessories/battery-aaa-size-alkaline-24-144',
  '/hotel/room-accessories/battery-aa-size-alkaline-24-144',
  '/hotel/room-accessories/battery-c-size-alkaline-12-72',
  '/hotel/room-accessories/battery-d-size-alkaline-12-72',
  '/hotel/room-accessories/battery-9v-size-alkaline-12-72',
];

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pathOf = (h) => (h || '').replace(/^https?:\/\/www\.rewardhospitality\.com\.au/i, '').replace(/\?.*$/, '').replace(/\/$/, '').toLowerCase() || '/';
const abs = (h) => (/^https?:/i.test(h) ? h : SITE + (h.startsWith('/') ? '' : '/') + h);
const LOCAL = {};
for (const l of LISTS) for (const p of [l.path, ...(l.alias || [])]) LOCAL[p] = l.file;
const CATPATH = {}; // live category path -> 'Top/Sub' names, for the sample category list
const url = (h) => LOCAL[pathOf(h)] || (CATPATH[pathOf(h)] ? 'search.html?cat=' + encodeURIComponent(CATPATH[pathOf(h)]) : abs(h || '/'));
const slug = (p) => p.split('/').pop().replace(/%20|\(|\)| /g, '-').replace(/\.(jpe?g|png|gif|webp|svg)$/i, '').replace(/-+/g, '-').replace(/^-|-$/g, '').toLowerCase();
const enc = (p) => p.replace(/ /g, '%20');

// REFRESH: none = reuse live pages cached by earlier runs (only pages not cached yet are pulled),
// pages / all = pull every page again. The workflow keeps .cache between runs.
const REFRESH = process.env.REFRESH || 'none';
const PCACHE = '.cache/pages';
const pstat = { cached: 0, pulled: 0 };
const pfile = (path) => `${PCACHE}/${(path.replace(/^\/+/, '') || 'home').replace(/[^a-z0-9._-]+/gi, '_')}.html`;
async function get(path) {
  const f = pfile(path);
  if (REFRESH === 'none') { try { const t = await fs.readFile(f, 'utf8'); pstat.cached++; return t; } catch {} }
  const res = await fetch(abs(path), { headers: { 'User-Agent': 'Mozilla/5.0 (speed-test mockup build)' } });
  if (!res.ok) throw new Error(`${path} returned ${res.status}`);
  const t = await res.text();
  await fs.mkdir(PCACHE, { recursive: true }); await fs.writeFile(f, t); pstat.pulled++;
  return t;
}
let D;
// top-level categories from the live menu become list pages too (kitchenware.html, tabletop.html ...)
function addCatLists() {
  const at = LISTS.findIndex((l) => l.key === 'sale');
  const add = [];
  for (const c of D.categories) {
    const k = pathOf(c.h);
    if (!k || k === '/' || LOCAL[k] || /^\/(sale|industry)/.test(k) || k.split('/').length !== 2) continue;
    const key = k.slice(1).replace(/[^a-z0-9]+/g, '-');
    const l = { file: `${key}.html`, path: k, key, cat: true, catName: c.t };
    add.push(l); LOCAL[k] = l.file;
  }
  // second level (e.g. /equipment/commercial-kitchen-equipment): same page layout, tiles link one level deeper
  for (const c of D.categories) for (const sc of c.subs || []) {
    const k = pathOf(sc.h);
    if (!k || LOCAL[k] || /^\/(sale|industry)/.test(k) || k.split('/').length !== 3) continue;
    const key = k.slice(1).replace(/[^a-z0-9]+/g, '-');
    const l = { file: `${key}.html`, path: k, key, cat: true, sub: true, catName: `${c.t}/${sc.t}` };
    add.push(l); LOCAL[k] = l.file;
  }
  LISTS.splice(at, 0, ...add);
}
if (process.argv[2]) {
  D = JSON.parse(await fs.readFile(process.argv[2], 'utf8'));
  addCatLists();
  for (let i = LISTS.length - 1; i >= 0; i--) if (LISTS[i].cat && !D.lists[LISTS[i].key]) { delete LOCAL[LISTS[i].path]; LISTS.splice(i, 1); }
} else {
  const { parseHTML } = await import('linkedom');
  const parse = (h) => parseHTML(h).document;
  const home = await get('/');
  D = extract(parse(home), home);
  addCatLists();
  D.lists = {};
  const queue = [...LISTS];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let l; (l = queue.shift());) {
      try { const h = await get(l.path); D.lists[l.key] = extractList(parse(h), h); }
      catch (e) { if (!l.cat) throw e; console.log(`Category page skipped: ${l.path} (${e.message})`); }
    }
  }));
  D.products = {};
  const all = [...D.best, ...D.sale, ...Object.values(D.lists).flatMap((x) => x.products)];
  for (const code of DETAIL) {
    const p = all.find((x) => x.code === code);
    if (!p) { console.log(`Detail page skipped: ${code} not found on the pulled pages`); continue; }
    const h = await get(p.href);
    D.products[code] = { ...extractProduct(parse(h), h), href: p.href };
  }
  for (const path of DETAIL_URLS) {
    try { const h = await get(path); const P = extractProduct(parse(h), h); if (P.code && !D.products[P.code]) D.products[P.code] = { ...P, href: path }; }
    catch (e) { console.log(`Detail page skipped: ${path} (${e.message})`); }
  }
}

// a category page that failed or came back empty falls back to the sample list (search.html?cat=)
for (let i = LISTS.length - 1; i >= 0; i--) { const l = LISTS[i]; if (l.cat && !((D.lists[l.key] || {}).products || []).length) { if (D.lists[l.key]) console.log(`Category page skipped: ${l.path} has no products`); delete LOCAL[l.path]; LISTS.splice(i, 1); } }
for (const c of D.categories) { const k = pathOf(c.h); if (!LOCAL[k]) CATPATH[k] = c.t; for (const sc of c.subs) { const ks = pathOf(sc.h); if (!LOCAL[ks]) CATPATH[ks] = c.t + '/' + sc.t; } }
// ---------- checks: stop rather than publish a half-empty site ----------
const checks = {
  'top menu items': [D.top.length, 4], categories: [D.categories.length, 8], brands: [D.brands.length, 50],
  'best sellers': [D.best.length, 8], 'sale products': [D.sale.length, 8], 'detail pages': [Object.keys(D.products).length, 1],
  ...Object.fromEntries(LISTS.filter((l) => !l.cat).map((l) => [`${l.key} list`, [(D.lists[l.key] || { products: [] }).products.length, 4]])),
};
const bad = Object.entries(checks).filter(([, [n, min]]) => n < min);
if (bad.length) { console.error('Live data check FAILED:', bad.map(([k, [n, min]]) => `${k}=${n} (need ${min}+)`).join(', ')); process.exit(1); }
console.log('Live data:', Object.entries(checks).map(([k, [n]]) => `${k} ${n}`).join(', '));

// product codes with a local detail page -> local link
const PRODPAGE = {};
for (const [code, p] of Object.entries(D.products)) { PRODPAGE[code] = `product-${code}.html`; LOCAL[pathOf(p.href)] = PRODPAGE[code]; }

// ---------- images ----------
const images = [];
const seenImg = new Set();
const addImg = (path, name, widths) => {
  if (!seenImg.has(name)) { seenImg.add(name); images.push({ url: abs(enc(path)), name, widths }); }
  return name;
};

const ICON_PM = addImg('/Themes/BPDTHEME01/theme-client-updates/img/icons/2009RH_POS Icons_Price Match_White.svg', 'icon-price-match', [52]);
const ICON_TA = addImg('/Themes/BPDTHEME01/theme-client-updates/img/icons/2009RH_POS Icons_Ordering Online_White.png', 'icon-trade-account', [72]);
// ---------- shared bits ----------
const gst = (p) => '$' + (Math.round(parseFloat(String(p).replace(/[$,]/g, '')) * 110) / 100).toLocaleString('en-AU', { minimumFractionDigits: 2 });
const PH = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const tick = '<svg width="16" height="16" aria-hidden="true"><use href="#i-tick"/></svg>';
const heart = '<svg width="18" height="18" aria-hidden="true"><use href="#i-heart"/></svg>';
const ribs = (b) => b.map((x) => `<span class="rib ${x.type === 'goldstar' ? 'gold' : esc(x.type)}">${esc(x.t)}</span>`).join('');
const stepq = (q) => `<div class="step"><button type="button" data-s="-1" aria-label="Less">&minus;</button><input type="number" value="${q || 1}" min="${q || 1}" inputmode="numeric" aria-label="Quantity"><button type="button" data-s="1" aria-label="More">+</button></div>`;
const step = stepq(1);
// status icon: truck for Special Order (local indent), tick otherwise
const stIcon = (cls) => `<svg width="16" height="16" aria-hidden="true"><use href="#${cls === 'local-indent' ? 'i-truck' : 'i-tick'}"/></svg>`;
let keyN = 0;
const card = (p, i, list, eager = 5) => {
  const s = addImg(p.img, 'p-' + slug(p.img), [250]);
  const m = addImg(p.img.replace(/\/ProductImages\/[^/]+\//, '/ProductImages/Medium/'), 'pm-' + slug(p.img), [500]);
  const key = `${list}${p.code || ++keyN}`;
  const oos = p.availCls === 'out-of-stock';
  const href = PRODPAGE[p.code] || (p.code ? `product.html?code=${encodeURIComponent(p.code)}` : url(p.href));
  const im = i < eager ? `src="img/${s}-250.webp" loading="lazy" decoding="async"` : `src="${PH}" data-src="img/${s}-250.webp" decoding="async"`;
  return `<article class="card" data-key="${esc(key)}" data-code="${esc(p.code)}" data-name="${esc(p.name)}" data-price="${esc(p.price)}" data-was="${esc(p.was)}" data-unit="${esc(p.unit)}" data-minq="${p.minq || 1}" data-avail="${esc(p.avail)}" data-oos="${oos ? 1 : 0}" data-promo="${esc(p.promo.join(' | '))}" data-brand="${esc(p.brand || '')}" data-type="${esc(p.type || '')}" data-img="img/${s}-250.webp" data-med="img/${m}-500.webp"${PRODPAGE[p.code] ? ' data-full="1"' : ''}>`
    + `<div class="ribs">${ribs(p.badges)}</div><button type="button" class="fav" aria-pressed="false" aria-label="Favourite">${heart}</button>`
    + `<a href="${esc(href)}" class="pi"><img ${im} alt="${esc((p.code + ' ' + p.name).trim())}" width="250" height="250">${p.promo.map((t) => `<span class="cash">${esc(t)}</span>`).join('')}</a>`
    + `<button type="button" class="qv"><svg width="16" height="16" aria-hidden="true"><use href="#i-eye"/></svg>Quick View</button>`
    + `<div class="cb"><h3><a href="${esc(href)}">${esc(p.name)}</a></h3><div class="row"><span class="stk ${p.availCls}">${stIcon(p.availCls)}${esc(p.avail.toUpperCase())}</span>${p.code ? `<span class="sku">CODE: ${esc(p.code)}</span>` : ''}</div>`
    + `<div class="pr">${p.was ? `<s>${esc(p.was)}</s><b class="red">${esc(p.price)}</b>` : `<b>${esc(p.price)}</b>`}<small>${esc(p.unit)} ex. GST</small></div>`
    + `<div class="buy">${stepq(p.minq)}<button type="button" class="add"${oos ? ' disabled' : ''}>Add to cart</button></div></div></article>`;
};
const split = (list, k) => { const h = list.map((p, i) => card(p, i, k)); return h.slice(0, 6).join('\n') + (h.length > 6 ? `<template class="more">${h.slice(6).join('\n')}</template>` : ''); };
const carousel = (label, inner) => `<div class="car prods" data-auto="5000" data-car><button class="arr prev" type="button" aria-label="Previous ${label}">&lsaquo;</button><div class="track" tabindex="0" aria-label="${label}">${inner}</div><button class="arr next" type="button" aria-label="Next ${label}">&rsaquo;</button></div>`;
const crumbs0 = (list) => `<nav class="crumbs w" aria-label="Breadcrumb"><a href="index.html">Home</a>${list.map((c, i) => i === list.length - 1 ? ` <span>/</span> <b>${esc(c.t)}</b>` : ` <span>/</span> <a href="${esc(url(c.h))}">${esc(c.t)}</a>`).join('')}</nav>`;

const crumbs = (list) => crumbs0(list.map((c, i) => {
  if (LOCAL[pathOf(c.h)] || CATPATH[pathOf(c.h)] || i === list.length - 1) return c;
  return { ...c, h: 'search.html?cat=' + encodeURIComponent(list.slice(0, i + 1).map((x) => x.t).join('/')) };
}));
// ---------- homepage ----------
const isRed = (t) => /^(sale|clearance)$/i.test(t);
const dd = (it) => it.items.length
  ? `<div class="dd"><a class="ni${isRed(it.t) ? ' r' : ''}" href="${esc(url(it.h))}" aria-haspopup="true">${esc(it.t)}</a><ul class="ddl">${it.items.map((x) => `<li><a href="${esc(url(x.h))}">${esc(x.t)}</a></li>`).join('')}</ul></div>`
  : `<a class="ni${isRed(it.t) ? ' r' : ''}" href="${esc(url(it.h))}">${esc(it.t)}</a>`;
const nav = `<div class="dd mh"><button class="ni" type="button" id="megabtn" aria-expanded="false" aria-controls="mega">Products</button></div>${D.top.map(dd).join('')}`;
const pulledAt = await fs.stat(pfile('/')).then((x) => x.mtime).catch(() => new Date());
const stamp = `Menus and products pulled from the live site ${pulledAt.toLocaleString('en-AU', { timeZone: 'Australia/Brisbane', dateStyle: 'medium', timeStyle: 'short' })} (Brisbane)`;

let base = await fs.readFile('index.html', 'utf8');
const put = (html, k, v) => {
  const re = new RegExp(`(<!--LIVE:${k}-->)[\\s\\S]*?(<!--/LIVE:${k}-->)`);
  if (!re.test(html)) throw new Error(`Marker LIVE:${k} missing from index.html`);
  return html.replace(re, (_, a, b) => a + v + b);
};
base = put(base, 'nav', nav);
base = put(base, 'stamp', stamp);
const home = put(put(base, 'best', split(D.best, 'b')), 'sale', split(D.sale, 's'));
await fs.writeFile(`${OUT}/index.html`, home);

// other pages reuse the homepage shell (top bars, header, menus, footer, dialogs, scripts) with their own <main>
const page = (title, desc, main) => base
  .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)} - speed test mockup</title>`)
  .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(desc)}">`)
  .replace(/<link rel="preload" as="image"[^>]*>/, '')
  .replace(/<main id="main">[\s\S]*?<\/main>/, () => `<main id="main">${main}</main>`);

// ---------- list pages ----------
for (const l of LISTS) {
  const L = D.lists[l.key];
  const facet = (k) => { const m = {}; for (const p of L.products) if (p[k]) m[p[k]] = (m[p[k]] || 0) + 1; return Object.entries(m).sort((a, b) => a[0].localeCompare(b[0])); };
  const fbox = (k, label) => { const f = facet(k); return f.length ? `<details class="fdd"><summary>${label}</summary><div class="fopts">${f.map(([v, n]) => `<label><input type="checkbox" data-f="${k}" value="${esc(v)}"> ${esc(v)} <small>(${n})</small></label>`).join('')}</div></details>` : ''; };
  const tileHref = (t) => { const u = url(t.h); return l.sub && /^https?:/.test(u) ? 'search.html?cat=' + encodeURIComponent(`${l.catName}/${t.t}`) : u; };
  const tiles = L.tiles.map((t) => `<a class="ctile" href="${esc(tileHref(t))}"><img src="img/${addImg(t.img, 'c-' + slug(t.img), [500])}-500.webp" alt="" width="250" height="250" loading="lazy" decoding="async"><span>${esc(t.t)}</span></a>`).join('');
  const shown = L.products.length;
  const cl = (L.crumbs || []).filter((c) => c.t && !/^(home|\/)$/i.test(c.t.trim()) && pathOf(c.h) !== l.path);
  cl.push({ t: (l.catName || '').split('/').pop() || L.title.replace(/^Hospitality /, ''), h: l.path });
  const bc = crumbs(cl).replace('class="crumbs w"', 'class="crumbs bcr"');
  const main = `<section class="lbanner" style="background:${L.bg || l.bg || '#14304e'}"><div class="w">${bc}<div class="lbrow"><h1>${esc(L.title)}</h1>${(L.icon || l.icon) ? `<img src="${SITE}${L.icon || l.icon}" alt="" width="70" height="70">` : ''}</div></div></section>`
    + `<div class="w lp">`
    + (L.intro.length ? `<div class="intro" id="intro">${L.intro.map((t) => `<p>${esc(t)}</p>`).join('')}</div><button type="button" class="rmore" data-rmore aria-controls="intro" aria-expanded="false">Read more</button>` : '')
    + (tiles ? `<div class="ctiles">${tiles}</div><h2 class="lh2">Explore our range of ${esc(L.title)} Products</h2>` : '')
    + `<div class="lbar"><span class="flabel">FILTER BY</span>${fbox('brand', 'Brand')}${fbox('type', 'Product Type')}<button type="button" class="btn" data-fapply>Apply</button><button type="button" class="btn o" data-freset>Reset All</button><small class="fnote">Filters and sorting apply to the ${shown} products on this page (mockup).</small></div>`
    + `<div class="ltools"><span class="lcount" data-total="${L.count}">Showing 1 &ndash; ${shown} of ${L.count.toLocaleString('en-AU')}</span><label class="sr" for="sort">Sort by</label><select id="sort" data-sort><option value="rel">Relevance</option><option value="plh">Price (Low to High)</option><option value="phl">Price (High to Low)</option><option value="c09">Product Code 0-9</option><option value="c90">Product Code 9-0</option><option value="az">Description A-Z</option><option value="za">Description Z-A</option></select><div class="vbtn" role="group" aria-label="View"><button type="button" data-view="grid" aria-pressed="true" aria-label="Grid view">&#9638;</button><button type="button" data-view="list" aria-pressed="false" aria-label="List view">&#9776;</button></div></div>`
    + `<div class="pgrid" id="pgrid">${L.products.map((p, i) => card(p, i, l.key[0], 8)).join('\n')}</div>`
    + `<p class="noresult" hidden>No products on this page match those filters.</p>`
    + (L.count > shown ? `<nav class="pager" aria-label="Pages"><b>1</b><span>Page 1 of ${Math.ceil(L.count / shown)}</span><a class="btn o" href="${esc(abs(l.path))}">See all ${L.count.toLocaleString('en-AU')} on rewardhospitality.com.au</a></nav>` : '')
    + `</div>`;
  await fs.writeFile(`${OUT}/${l.file}`, page(L.title, `${L.title} - Reward Hospitality speed test mockup`, main));
}

// ---------- product detail pages + full quick view data ----------
for (const [code, P] of Object.entries(D.products)) {
  const gal = P.images.map((src) => addImg(src, 'g-' + slug(src), [120, 600, 1000]));
  const main0 = gal[0];
  const oos = P.availCls === 'out-of-stock';
  const unit = P.unit || (D.best.concat(D.sale).find((x) => x.code === code) || {}).unit || 'each';
  const s = addImg((D.best.concat(D.sale).find((x) => x.code === code) || { img: P.images[0] || '' }).img || P.images[0], 'p-' + slug((D.best.concat(D.sale).find((x) => x.code === code) || { img: P.images[0] || '' }).img || P.images[0]), [250]);
  const ps = (n) => `img/${n}-600.webp 600w, img/${n}-1000.webp 1000w`;
  const main = crumbs(P.crumbs.length ? [...P.crumbs, { t: P.name, h: P.href }] : [{ t: P.name, h: P.href }])
    + `<div class="w pdp"><div class="pdtop">`
    + `<div class="gal"><div class="gmain"><div class="ribs">${ribs(P.badges)}</div>`
    + (main0 ? `<img id="gimg" src="img/${main0}-1000.webp" srcset="${ps(main0)}" sizes="(max-width:899px) 100vw, 50vw" alt="${esc(P.name)}" width="1000" height="1000" fetchpriority="high">` : '')
    + (gal.length > 1 ? `<button type="button" class="arr prev" data-g="-1" aria-label="Previous image">&lsaquo;</button><button type="button" class="arr next" data-g="1" aria-label="Next image">&rsaquo;</button>` : '')
    + `</div>${gal.length > 1 ? `<div class="gthumbs">${gal.map((g, i) => `<button type="button" data-gi="${i}" data-src="img/${g}-1000.webp" data-srcset="${ps(g)}" aria-label="Image ${i + 1}"${i === 0 ? ' aria-current="true"' : ''}><img src="img/${g}-120.webp" alt="" width="60" height="60" loading="lazy"></button>`).join('')}</div>` : ''}</div>`
    + `<div class="pinfo"><div class="code">PRODUCT CODE: ${esc(code)}</div><h1>${esc(P.name)}</h1>${P.brand ? `<p class="pbrand">Brand: <b>${esc(P.brand)}</b></p>` : ''}`
    + `<p class="prevw"><a href="${esc(abs(P.href))}#reviews" aria-label="Reviews on the live site"><span class="stars" aria-hidden="true">${'<svg width="16" height="16"><use href="#i-star"/></svg>'.repeat(5)}</span>Reviews</a><a href="${esc(abs(P.href))}#reviews">Write a review</a></p>`
    + `<p class="stk ${P.availCls}">${stIcon(P.availCls)}${esc(P.avail.toUpperCase())}</p>`
    + `<div class="pprices">${P.inc ? `<div class="pinc">${P.was ? `<s>${esc(gst(P.was))}</s>` : ''}<b class="${P.was ? 'red' : ''}">${esc(P.inc)}</b> inc GST <small>${esc(unit)}</small></div>` : ''}<div class="pex">${P.was ? `<s>${esc(P.was)}</s>` : ''}<b class="${P.was ? 'red' : ''}">${esc(P.price)}</b> ex GST <small>${esc(unit)}</small></div></div>`
    + (P.promo[0] ? `<p class="cash ppromo">${esc(P.promo[0])}</p>` : '')
    + `<div class="card pcard" data-key="d${esc(code)}" data-code="${esc(code)}" data-name="${esc(P.name)}" data-price="${esc(P.price)}" data-was="${esc(P.was)}" data-unit="${esc(unit)}" data-minq="${P.minq || 1}" data-avail="${esc(P.avail)}" data-oos="${oos ? 1 : 0}" data-img="img/${s}-250.webp"><div class="buy">${stepq(P.minq)}<button type="button" class="add"${oos ? ' disabled' : ''}>Add to cart</button><a class="btn o" href="${esc(abs(P.href))}">Buy now</a><a class="btn o" href="${esc(abs(P.href))}">Request a Quote</a></div></div>`
    + `<div class="pmatch"><span class="pmi"><img src="img/${ICON_PM}-52.webp" alt="" width="26" height="26" loading="lazy"></span><div><b>Found a better price? We'll match it!</b><p>If you find a better price on a like-for-like item, we'll match it. T&amp;Cs apply.</p><a href="${esc(abs(P.href))}">Request a Price Match</a></div></div>`
    + `<p class="pzip">or pay nothing today with <b class="zipw">Zip</b> <small>(Zip loads its own widget in the CV version)</small></p>`
    + `<div class="ptrade"><img class="pti" src="img/${ICON_TA}-72.webp" alt="" width="36" height="36" loading="lazy"><div class="ptc"><b>TRADE ACCOUNT</b><strong>Join for FREE and save more</strong><ul><li>Unlock exclusive trade pricing</li><li>Faster checkouts &amp; saved quotes</li><li>Order history &amp; easy reordering</li></ul></div><div class="pta"><a class="ptbtn" href="${SITE}/register">Create Free Trade Account</a><a href="#" data-login>Already have an account? Sign in</a></div></div>`
    + `<div class="pavail"><b>Check availability</b><form data-availform role="search"><label class="sr" for="availq">Postcode or suburb</label><input id="availq" type="search" placeholder="Search postcode or suburb" autocomplete="off"><button type="submit" aria-label="Search stores"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg></button></form><ul class="availlist" hidden></ul></div>`
    + `</div></div>`
    + `<div class="ptabs"><div role="tablist" aria-label="Product information"><button type="button" role="tab" aria-selected="true" data-ptab="0">Product detail</button><button type="button" role="tab" aria-selected="false" data-ptab="1">Technical specifications</button><button type="button" role="tab" aria-selected="false" data-ptab="2">Downloads</button></div>`
    + `<div class="ppanel rich" data-ppanel="0">${P.description || '<p>No description.</p>'}</div>`
    + `<div class="ppanel" data-ppanel="1" hidden><table class="specs">${P.specs.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table></div>`
    + `<div class="ppanel" data-ppanel="2" hidden>${P.downloads.length ? `<ul class="dls">${P.downloads.map((x) => `<li><a href="${esc(abs(enc(x.h)))}" target="_blank" rel="noopener">${esc(x.t)}</a> <small>${esc(x.size)}</small></li>`).join('')}</ul>` : '<p>No downloads for this product.</p>'}</div></div>`
    + (P.related.length ? `<section class="s"><h2>Related Products</h2>${carousel('related products', P.related.map((p, i) => card(p, i, 'r')).join('\n'))}</section>` : '')
    + `</div>`;
  await fs.writeFile(`${OUT}/${PRODPAGE[code]}`, page(P.name, `${P.name} - Reward Hospitality speed test mockup`, main));
  await fs.writeFile(`${OUT}/pd/${code}.json`, JSON.stringify({ gallery: gal.map((g) => ({ src: `img/${g}-600.webp`, thumb: `img/${g}-120.webp` })), description: P.description, specs: P.specs, downloads: P.downloads.map((x) => ({ ...x, h: abs(enc(x.h)) })), inc: P.inc, brand: P.brand, page: PRODPAGE[code] }));
}

// ---------- search index (every pulled product) ----------
const idx = new Map();
const addIdx = (p) => {
  if (!p.code || idx.has(p.code)) return;
  const s2 = addImg(p.img, 'p-' + slug(p.img), [250]);
  const m2 = addImg(p.img.replace(/\/ProductImages\/[^/]+\//, '/ProductImages/Medium/'), 'pm-' + slug(p.img), [500]);
  idx.set(p.code, { code: p.code, name: p.name, brand: p.brand || '', cat: p.cat || '', type: p.type || '', price: p.price, was: p.was, unit: p.unit, minq: p.minq || 1, avail: p.avail, availCls: p.availCls, badges: p.badges, promo: p.promo, img: `img/${s2}-250.webp`, med: `img/${m2}-500.webp`, page: PRODPAGE[p.code] || '', live: abs(p.href) });
};
[...D.best, ...D.sale, ...Object.values(D.lists).flatMap((x) => x.products), ...Object.values(D.products).flatMap((x) => x.related)].forEach(addIdx);
// detail pages built from a URL may not be on any pulled list: index them from their own page data
for (const [code, P] of Object.entries(D.products)) addIdx({ code, name: P.name, brand: P.brand, cat: P.crumbs.map((c) => c.t).filter((t) => t && !/^home$/i.test(t)).join('/'), type: '', price: P.price, was: P.was, unit: P.unit || 'each', avail: P.avail, availCls: P.availCls, badges: P.badges, promo: P.promo, img: P.images[0] || '', href: P.href, minq: P.minq });
await fs.writeFile(`${OUT}/search.json`, JSON.stringify({ products: [...idx.values()], categories: D.categories.map((c) => ({ t: c.t, h: url(c.h), subs: c.subs.map((x) => ({ t: x.t, h: url(x.h) })) })) }));
const sMain = `<nav class="crumbs w" aria-label="Breadcrumb"><a href="index.html">Home</a> <span>/</span> <b id="scrumb">Search</b></nav>`
  + `<section class="lbanner sgrey"><div class="w"><h1 id="stitle">Search results</h1></div></section>`
  + `<div class="w lp" id="splist" data-search><p class="snote" id="snote"></p>`
  + `<div class="lbar"><span class="flabel">FILTER BY</span><span id="sfacets"></span><button type="button" class="btn" data-fapply>Apply</button><button type="button" class="btn o" data-freset>Reset All</button><small class="fnote">Searches the ${idx.size} products pulled into this mockup (the CV version searches the full range).</small></div>`
  + `<div class="ltools"><span class="lcount" data-total="0">Searching...</span><label class="sr" for="sort">Sort by</label><select id="sort" data-sort><option value="rel">Relevance</option><option value="plh">Price (Low to High)</option><option value="phl">Price (High to Low)</option><option value="c09">Product Code 0-9</option><option value="c90">Product Code 9-0</option><option value="az">Description A-Z</option><option value="za">Description Z-A</option></select><div class="vbtn" role="group" aria-label="View"><button type="button" data-view="grid" aria-pressed="true" aria-label="Grid view">&#9638;</button><button type="button" data-view="list" aria-pressed="false" aria-label="List view">&#9776;</button></div></div>`
  + `<div class="pgrid" id="pgrid"></div><p class="noresult" hidden>No products found.</p></div>`;
await fs.writeFile(`${OUT}/search.html`, page('Search', 'Search - Reward Hospitality speed test mockup', sMain));
const pMain = `<nav class="crumbs w" aria-label="Breadcrumb"><a href="index.html">Home</a> <span>/</span> <b id="pcrumb">Product</b></nav><div class="w pdp" id="psample" data-psample><p class="snote">Loading product...</p></div>`;
await fs.writeFile(`${OUT}/product.html`, page('Product', 'Product - Reward Hospitality speed test mockup', pMain));
// test page: every page with PageSpeed links
const allPages = [['Homepage', 'index.html'], ...LISTS.map((l) => [`${l.sub ? 'Sub-category' : 'List'}: ${D.lists[l.key].title}`, l.file]), ...Object.entries(D.products).map(([c, p]) => [`Product: ${p.name}`, PRODPAGE[c]]), ['Search results (sample: "slicer")', 'search.html?q=slicer'], ['Sample 3rd-level list', 'search.html?cat=' + encodeURIComponent((() => { const n = {}; for (const p of idx.values()) { const c = (p.cat || '').split('/').slice(0, 3).join('/'); if (c.split('/').length === 3) n[c] = (n[c] || 0) + 1; } return Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Tabletop/Crockery/Plates'; })())], ['Sample product page', `product.html?code=${encodeURIComponent([...idx.keys()].find((k) => !PRODPAGE[k]) || '')}`]];
const psi = (u, f) => `https://pagespeed.web.dev/report?url=${encodeURIComponent(PAGES_URL + u)}&form_factor=${f}`;
const tMain = `<div class="w lp"><h1 class="lh2" style="margin-top:24px">Pages in this mockup</h1><p class="snote">${esc(stamp)}. Open a page, or run it through Google PageSpeed Insights.</p><table class="specs ttable"><thead><tr><th>Page</th><th>Open</th><th>PageSpeed</th></tr></thead><tbody>${allPages.map(([n, u]) => `<tr><td>${esc(n)}</td><td><a href="${esc(u)}">${esc(u)}</a></td><td><a href="${esc(psi(u, 'mobile'))}" target="_blank" rel="noopener">Mobile</a> &middot; <a href="${esc(psi(u, 'desktop'))}" target="_blank" rel="noopener">Desktop</a></td></tr>`).join('')}</tbody></table></div>`;
await fs.writeFile(`${OUT}/test.html`, page('Page list and speed tests', 'Page list - Reward Hospitality speed test mockup', tMain));

// ---------- mockup page switcher (every page): Prev / Next + full list ----------
const subFiles = new Set(LISTS.filter((l) => l.sub).map((l) => l.file));
const navPages = [...allPages.filter(([, u]) => !subFiles.has(u)), ['Page list & speed tests', 'test.html']];
const pbar = `<details class="mbar" id="mbar"><summary>Mockup pages</summary><div class="mbin"><div class="mbnav"><a href="#" data-mb="-1">&lt; Prev</a><span id="mbpos"></span><a href="#" data-mb="1">Next &gt;</a></div><ol>${navPages.map(([n, u]) => `<li><a href="${esc(u)}">${esc(n.replace(/^(List|Product): /, ''))}</a><small>${/^(List|Product):/.test(n) ? n.split(':')[0] : /^(Search|Sample)/.test(n) ? 'Sample' : ''}</small></li>`).join('')}</ol></div></details>`
  + `<script>(function(){var b=document.getElementById("mbar");if(!b)return;var a=[].slice.call(b.querySelectorAll("ol a")),cur=-1,here=(location.pathname.split("/").pop()||"index.html")+location.search;a.forEach(function(x,i){if(x.getAttribute("href")===here||(cur<0&&x.getAttribute("href").split("?")[0]===here.split("?")[0]&&!location.search)){cur=i}});if(cur<0)a.forEach(function(x,i){if(cur<0&&x.getAttribute("href").split("?")[0]===here.split("?")[0])cur=i});if(cur>=0)a[cur].setAttribute("aria-current","page");document.getElementById("mbpos").textContent=cur<0?"Sub-category":(cur+1)+" / "+a.length;b.addEventListener("click",function(e){var m=e.target.closest("[data-mb]");if(!m)return;e.preventDefault();location.href=a[(Math.max(cur,0)+(+m.dataset.mb)+a.length)%a.length].getAttribute("href")})})();</script>`;
for (const f of [...new Set([...navPages, ...allPages].map(([, u]) => u.split('?')[0]))]) {
  const fp = `${OUT}/${f}`;
  const h = await fs.readFile(fp, 'utf8');
  await fs.writeFile(fp, h.replace('</body>', pbar + '</body>'));
}

// ---------- menus + image list ----------
const mabs = (x) => ({ t: x.t, h: url(x.h) });
await fs.writeFile(`${OUT}/menus.json`, JSON.stringify({ categories: D.categories.map((c) => ({ ...mabs(c), subs: c.subs.map(mabs) })), industries: D.industries.map(mabs), brands: D.brands.map((x) => ({ t: x.t, h: 'search.html?brand=' + encodeURIComponent(x.t) })), top: D.top.map((t) => ({ ...mabs(t), items: t.items.map(mabs) })) }));
const list = JSON.parse(await fs.readFile('tools/images.json', 'utf8')).filter((x) => !/\/Images\/ProductImages\/|\/images\/CategoryImages\//i.test(x.url));
const have = new Set(list.map((x) => x.name));
for (const im of images) if (!have.has(im.name)) { have.add(im.name); list.push(im); }
await fs.writeFile('tools/images.json', JSON.stringify(list, null, 1));
await fs.writeFile('live-data.json', JSON.stringify(D));
console.log(`Live pages: ${pstat.pulled} pulled, ${pstat.cached} reused from cache (REFRESH=${REFRESH})`);
console.log(`Wrote ${OUT}/: index.html, ${LISTS.map((l) => l.file).join(', ')}, ${Object.keys(PRODPAGE).length} product pages, search.html, product.html, test.html; search index ${idx.size} products; ${list.length} image entries.`);
