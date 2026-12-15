// Build step: pull menus + homepage product carousels from the live site (one read-only GET),
// render them into index.html between <!--LIVE:x--> markers, and list the product images for
// build-images.mjs. Fails (exit 1) instead of publishing a broken page if the data looks wrong.
// Usage: node tools/live.mjs            (fetch live)
//        node tools/live.mjs data.json  (use saved data, for testing)
import fs from 'node:fs/promises';
import { extract } from './live-extract.mjs';

const SITE = 'https://www.rewardhospitality.com.au';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const url = (h) => (/^https?:/i.test(h) ? h : SITE + (h.startsWith('/') ? '' : '/') + h);
const slug = (p) => p.split('/').pop().replace(/%20|\(|\)| /g, '-').replace(/\.(jpe?g|png|gif|webp)$/i, '').replace(/-+/g, '-').replace(/^-|-$/g, '').toLowerCase();
const enc = (p) => p.replace(/ /g, '%20');

let data;
if (process.argv[2]) {
  data = JSON.parse(await fs.readFile(process.argv[2], 'utf8'));
} else {
  const { parseHTML } = await import('linkedom');
  const res = await fetch(SITE + '/', { headers: { 'User-Agent': 'Mozilla/5.0 (speed-test mockup build)' } });
  if (!res.ok) throw new Error(`Live homepage returned ${res.status}`);
  const { document } = parseHTML(await res.text());
  data = extract(document);
}

// sanity checks: stop rather than publish a half-empty page
const checks = { 'top menu items': [data.top.length, 4], categories: [data.categories.length, 8], industries: [data.industries.length, 3], brands: [data.brands.length, 50], 'best sellers': [data.best.length, 8], 'sale products': [data.sale.length, 8] };
const bad = Object.entries(checks).filter(([, [n, min]]) => n < min);
if (bad.length) { console.error('Live data check FAILED:', bad.map(([k, [n, min]]) => `${k}=${n} (need ${min}+)`).join(', ')); process.exit(1); }
console.log('Live data:', Object.entries(checks).map(([k, [n]]) => `${k} ${n}`).join(', '));

// ---------- render: desktop nav ----------
const isRed = (t) => /^(sale|clearance)$/i.test(t);
const dd = (it) => it.items.length
  ? `<div class="dd"><a class="ni${isRed(it.t) ? ' r' : ''}" href="${esc(url(it.h))}" aria-haspopup="true">${esc(it.t)}</a><ul class="ddl">${it.items.map((x) => `<li><a href="${esc(url(x.h))}">${esc(x.t)}</a></li>`).join('')}</ul></div>`
  : `<a class="ni${isRed(it.t) ? ' r' : ''}" href="${esc(url(it.h))}">${esc(it.t)}</a>`;
const nav = `<div class="dd mh"><button class="ni" type="button" id="megabtn" aria-expanded="false" aria-controls="mega">Products</button></div>${data.top.map(dd).join('')}`;

// ---------- render: product cards ----------
const images = [];
const addImg = (path, name, widths) => { images.push({ url: url(enc(path)), name, widths }); return name; };
const tick = '<svg width="16" height="16" aria-hidden="true"><use href="#i-tick"/></svg>';
const heart = '<svg width="18" height="18" aria-hidden="true"><use href="#i-heart"/></svg>';
const PH = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
let keyN = 0;
const card = (p, i, list) => {
  const s = addImg(p.img, 'p-' + slug(p.img), [250]);
  const medPath = p.img.replace(/\/ProductImages\/[^/]+\//, '/ProductImages/Medium/');
  const m = addImg(medPath, 'pm-' + slug(p.img), [500]);
  const key = `${list}${p.code || ++keyN}`;
  const oos = p.availCls === 'out-of-stock';
  const ribs = p.badges.map((b) => `<span class="rib ${b.type === 'goldstar' ? 'gold' : b.type}">${esc(b.t)}</span>`).join('');
  const lazy = i < 5 ? `src="img/${s}-250.webp" loading="lazy" decoding="async"` : `src="${PH}" data-src="img/${s}-250.webp" decoding="async"`;
  return `<article class="card" data-key="${esc(key)}" data-code="${esc(p.code)}" data-name="${esc(p.name)}" data-price="${esc(p.price)}" data-was="${esc(p.was)}" data-unit="${esc(p.unit)}" data-avail="${esc(p.avail)}" data-oos="${oos ? 1 : 0}" data-promo="${esc(p.promo.join(' | '))}" data-img="img/${s}-250.webp" data-med="img/${m}-500.webp">`
    + `<div class="ribs">${ribs}</div><button type="button" class="fav" aria-pressed="false" aria-label="Favourite">${heart}</button>`
    + `<a href="${esc(url(p.href))}" class="pi"><img ${lazy} alt="${esc((p.code + ' ' + p.name).trim())}" width="250" height="250">${p.promo.map((t) => `<span class="cash">${esc(t)}</span>`).join('')}</a>`
    + `<button type="button" class="qv">Quick View</button>`
    + `<div class="cb"><h3><a href="${esc(url(p.href))}">${esc(p.name)}</a></h3><div class="row"><span class="stk ${p.availCls}">${tick}${esc(p.avail.toUpperCase())}</span>${p.code ? `<span class="sku">CODE: ${esc(p.code)}</span>` : ''}</div>`
    + `<div class="pr">${p.was ? `<s>${esc(p.was)}</s><b class="red">${esc(p.price)}</b>` : `<b>${esc(p.price)}</b>`}<small>${esc(p.unit)} ex. GST</small></div>`
    + `<div class="buy"><div class="step"><button type="button" data-s="-1" aria-label="Less">&minus;</button><input type="number" value="1" min="1" inputmode="numeric" aria-label="Quantity"><button type="button" data-s="1" aria-label="More">+</button></div><button type="button" class="add"${oos ? ' disabled' : ''}>Add to cart</button></div></div></article>`;
};
// first 6 cards are real page elements; the rest wait in a <template> until the carousel nears the screen
const split = (list, k) => { const h = list.map((p, i) => card(p, i, k)); return h.slice(0, 6).join('\n') + (h.length > 6 ? `<template class="more">${h.slice(6).join('\n')}</template>` : ''); };
const best = split(data.best, 'b');
const sale = split(data.sale, 's');

// ---------- write ----------
let html = await fs.readFile('index.html', 'utf8');
const put = (k, v) => {
  const re = new RegExp(`(<!--LIVE:${k}-->)[\\s\\S]*?(<!--/LIVE:${k}-->)`);
  if (!re.test(html)) throw new Error(`Marker LIVE:${k} missing from index.html`);
  html = html.replace(re, (_, a, b) => a + v + b);
};
put('nav', nav); put('best', best); put('sale', sale);
const abs = (x) => ({ t: x.t, h: url(x.h) });
await fs.writeFile('menus.json', JSON.stringify({ categories: data.categories.map((c) => ({ ...abs(c), subs: c.subs.map(abs) })), industries: data.industries.map(abs), brands: data.brands.map(abs), top: data.top.map((t) => ({ ...abs(t), items: t.items.map(abs) })) }));
put('stamp', `Menus and products pulled from the live site ${new Date().toLocaleString('en-AU', { timeZone: 'Australia/Brisbane', dateStyle: 'medium', timeStyle: 'short' })} (Brisbane)`);
await fs.writeFile('index.html', html);

const list = JSON.parse(await fs.readFile('tools/images.json', 'utf8')).filter((x) => !/\/Images\/ProductImages\//.test(x.url));
const seen = new Set(list.map((x) => x.name));
for (const im of images) if (!seen.has(im.name)) { seen.add(im.name); list.push(im); }
await fs.writeFile('tools/images.json', JSON.stringify(list, null, 1));
await fs.writeFile('live-data.json', JSON.stringify(data));
console.log(`Wrote index.html and ${list.length} image entries (${images.length / 2} products).`);
