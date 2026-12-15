// Pulls data out of live Reward Hospitality pages (homepage, list pages, product pages).
// Works on any standard DOM (browser DOMParser or linkedom in Node). Read-only.
const T = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : '');
const link = (a) => ({ t: T(a), h: a.getAttribute('href') || '#' });
const kids = (el, sel) => [...el.children].filter((c) => c.matches(sel));

// one product card (homepage carousels, list grids and related products share the CV markup)
function cardFrom(tt, root) {
  let c = tt;
  while (c && c !== root && !c.querySelector('.widget-product-ribbon')) c = c.parentElement;
  if (!c || !c.querySelector('.widget-product-ribbon')) return null;
  const r = c.querySelector('.widget-product-ribbon');
  const d = (k) => attr(r, 'data-' + k) || '';
  const img = c.querySelector('img.product-img');
  // availability + unit sit in sibling zones: widen to this product's own wrapper
  let w = c;
  while (w.parentElement && w !== root && !(w.querySelector('.widget-productlist-unit') && w.querySelector('.widget-productlist-availability')) &&
         w.parentElement.querySelectorAll('.widget-productlist-title').length === 1) w = w.parentElement;
  const av = w.querySelector('.widget-productlist-availability');
  const u = w.querySelector('.widget-productlist-unit');
  return {
    code: d('product-code') || T(w.querySelector('.widget-productlist-code')),
    name: T(tt),
    href: ((tt.querySelector('a') && tt.querySelector('a').getAttribute('href')) || '#').replace(/\?CampaignCode=[^&]*/, ''),
    img: img ? img.getAttribute('src') : '',
    badges: [...r.querySelectorAll('.rh-badge')].map((b) => ({ type: (b.className.match(/rh-badge--(\w+)/) || [])[1] || '', t: T(b) })),
    promo: [...w.querySelectorAll('.product-promo-ribbon .rh-badge, .promoribbon .rh-badge')].map(T),
    price: '$' + d('saleprice'),
    was: d('hasdiscount') === '1' ? '$' + d('normalprice') : '',
    avail: av ? T(av) : 'In Stock',
    availCls: av ? (av.className.match(/in-stock|out-of-stock|local-indent/) || ['in-stock'])[0] : 'in-stock',
    unit: ((u && T(u)) || 'each').toLowerCase(),
    minq: minQty(w.querySelector('input.qty')),
  };
}
export function cardsIn(root) {
  if (!root) return [];
  const seen = new Set();
  return [...root.querySelectorAll('.widget-productlist-title')].map((tt) => cardFrom(tt, root)).filter((p) => p && p.code && !seen.has(p.code) && seen.add(p.code));
}
// brand + category path for each product, from the analytics data CV puts in the page
export function trackerMeta(raw) {
  const m = {};
  for (const x of raw.matchAll(/"ProductCode":"([^"]+)"[^{}]*?"CategoryHierarchy":"([^"]*)","BrandText":"([^"]*)"/g)) m[x[1]] = { cat: x[2], brand: x[3] };
  return m;
}
const titleCase = (s) => s.toLowerCase().replace(/(^|[\s\-/])([a-z])/g, (a, b, c) => b + c.toUpperCase());
function withMeta(list, meta) {
  return list.map((p) => { const x = meta[p.code]; return x ? { ...p, brand: titleCase(x.brand), type: x.cat.split('/').pop(), cat: x.cat } : p; });
}

export function extract(doc, raw = '') {
  const M = doc.querySelector('.Desktop-custom-menu .RewardMegaMenu');
  if (!M) throw new Error('Desktop menu (.Desktop-custom-menu .RewardMegaMenu) not found');
  const prim = kids(M, 'ul.PrimaryMenu').flatMap((ul) => kids(ul, 'li'));
  const top = prim.map((li) => {
    const a = kids(li, 'a')[0];
    const sub = kids(li, 'ul').flatMap((u) => kids(u, 'li')).map((x) => kids(x, 'a')[0]).filter(Boolean).map(link);
    return a && T(a) ? { ...link(a), items: sub } : null;
  }).filter(Boolean);
  const P = M.querySelector('.dropdown-content.Products');
  if (!P) throw new Error('Products mega menu not found');
  const C = P.querySelector('.CategoriesContent');
  const cats = [...C.querySelectorAll('aside.MenuLevel1 ul.menu-sidebar-categories > li > a')].map(link);
  const subs = {};
  let title = null;
  for (const el of [...C.querySelectorAll('section.menu-content')].flatMap((s) => [...s.children])) {
    if (el.matches('.MenuTitle')) title = T(el).replace(/\s*>\s*$/, '');
    else if (el.matches('ul.menu-sidebar-subcategories') && title) subs[title] = [...el.querySelectorAll('a')].map(link);
  }
  const meta = trackerMeta(raw);
  return {
    top,
    categories: cats.map((c) => ({ ...c, subs: subs[c.t] || [] })),
    industries: [...P.querySelectorAll('.IndustryContent a')].map(link),
    brands: [...P.querySelectorAll('.BrandsContent a')].map(link).filter((b) => b.t),
    best: withMeta(cardsIn(doc.querySelector('.widget-campaign-slider.equipment-best-sellers, .widget-campaign-slider.brandtiles')), meta),
    sale: withMeta(cardsIn(doc.querySelector('.widget-campaign-slider.on-sale')), meta),
  };
}

// category / sale / clearance / new pages (all use CV's product list layout)
export function extractList(doc, raw) {
  const feat = doc.querySelector('.product-list-feature');
  const intro = feat ? [...feat.querySelectorAll('p')].map(T).filter((t) => t.length > 30 && !/[{}]/.test(t)) : [];
  const grid = doc.querySelector('section.page-content') || doc.body;
  return {
    title: T(doc.querySelector('h1.page-title') || doc.querySelector('h1')),
    count: +((raw.match(/COUNTER (\d+)/) || [])[1] || 0),
    intro,
    tiles: [...doc.querySelectorAll('.stp-category-tiles .widget-product-item')].map((it) => {
      const a = it.querySelector('a'); const im = it.querySelector('img');
      return { t: T(it.querySelector('.title')) || (im && im.getAttribute('alt')) || '', h: a ? a.getAttribute('href') : '#', img: im ? im.getAttribute('src') : '' };
    }),
    crumbs: [...doc.querySelectorAll('[class*=breadcrumb] a')].map(link).filter((x) => x.t),
    // banner colour + icon are set per category in the page ("Dynamic Page title Style Override")
    bg: (raw.match(/#cv-zone-feature\s*\{\s*background-color:\s*(#[0-9a-f]{3,8})/i) || [])[1] || '',
    icon: ((doc.querySelector('.categorypagebannerimage img') || { getAttribute: () => '' }).getAttribute('src')) || '',
    products: withMeta(cardsIn(grid), trackerMeta(raw)),
  };
}

// keep only simple formatting tags from CV rich text
function clean(el) {
  const ok = { P: 'p', UL: 'ul', OL: 'ol', LI: 'li', STRONG: 'strong', B: 'strong', EM: 'em', I: 'em', BR: 'br', H3: 'h3', H4: 'h4' };
  let out = '';
  for (const n of el.childNodes) {
    if (n.nodeType === 3) { out += n.textContent.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); continue; }
    if (n.nodeType !== 1 || /^(SCRIPT|STYLE|H2|BUTTON)$/.test(n.tagName)) continue;
    const tag = ok[n.tagName];
    const inner = clean(n);
    const block = /<(p|ul|ol|h3|h4)>/.test(inner);
    if (tag === 'p' && block) out += inner;
    else out += tag ? (tag === 'br' ? '<br>' : `<${tag}>${inner}</${tag}>`) : (n.tagName === 'DIV' && !block && inner.trim() ? `<p>${inner}</p>` : inner);
  }
  return out.replace(/\s+/g, ' ').replace(/<p>\s*(<br>\s*)*<\/p>/g, '').replace(/\s*(<\/?(p|ul|ol|li|h3|h4)>)\s*/g, '$1').trim();
}

export function extractProduct(doc, raw) {
  const C = doc.querySelector('#product_display_container') || doc.body;
  const r = C.querySelector('.widget-product-ribbon');
  const d = (k) => attr(r, 'data-' + k) || '';
  const panels = {};
  for (const p of C.querySelectorAll('.rh-pdp-product-tabs__panel')) panels[T(p.querySelector('h2')).toLowerCase()] = p;
  const det = panels['product detail'], spec = panels['technical specifications'], dl = panels['downloads'];
  const av = C.querySelector('.widget-productlist-availability, [class*=product-availability], [class*=availability]');
  const ld = (() => { try { return JSON.parse((raw.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || [])[1] || '{}'); } catch { return {}; } })();
  const related = [...doc.querySelectorAll('.widget-productlist-title')].map((tt) => cardFrom(tt, doc.body)).filter((p) => p && p.code && p.code !== d('product-code'));
  const meta = trackerMeta(raw);
  return {
    code: d('product-code') || ld.sku || '',
    name: T(C.querySelector('h1')) || ld.name || '',
    brand: ld.brand ? titleCase(ld.brand) : '',
    crumbs: [...doc.querySelectorAll('[class*=breadcrumb] a')].map(link).filter((x) => x.t),
    images: [...new Set([...C.querySelectorAll('[data-zoom-image]')].map((e) => e.getAttribute('data-zoom-image')).filter(Boolean))],
    badges: r ? [...r.querySelectorAll('.rh-badge')].map((b) => ({ type: (b.className.match(/rh-badge--(\w+)/) || [])[1] || '', t: T(b) })) : [],
    promo: [...C.querySelectorAll('.product-promo-ribbon .rh-badge')].map(T).slice(0, 1),
    price: '$' + d('saleprice'),
    was: d('hasdiscount') === '1' ? '$' + d('normalprice') : '',
    inc: ((T(C).match(/\$[\d,]+\.\d\d\s*inc\.? GST/) || [])[0] || '').replace(/\s*inc\.? GST/, ''),
    avail: av ? T(av).replace(/\s+\?$/, '') : 'In Stock',
    minq: minQty(C.querySelector('input.qty:not(.widget-productlist-qty-input)')),
    unit: (T(C.querySelector('.widget-productlist-unit')) || '').toLowerCase(),
    availCls: av ? (av.className.match(/in-stock|out-of-stock|local-indent/) || ['in-stock'])[0] : 'in-stock',
    description: det ? clean(det) : (ld.description ? `<p>${ld.description}</p>` : ''),
    specs: spec ? [...spec.querySelectorAll('tr')].map((tr) => [...tr.querySelectorAll('td')].map(T)).filter((x) => x.length === 2 && x[1]) : [],
    downloads: dl ? [...dl.querySelectorAll('a[href]')].filter((a) => /\.pdf$/i.test(a.getAttribute('href'))).map((a) => ({ t: T(a).replace(/\s*[\d.]+\s*(KB|MB)$/i, '').replace(/\.pdf$/i, ''), size: (T(a).match(/[\d.]+\s*(KB|MB)$/i) || [''])[0], h: a.getAttribute('href') })) : [],
    related: withMeta(related.slice(0, 12), meta),
  };
}
// CV writes some data- attributes in camelCase (data-hasDiscount); browsers lowercase them, linkedom keeps the case - match either
const attr = (el, k) => { if (!el) return ''; const v = el.getAttribute(k); if (v != null) return v; const a = [...el.attributes].find((x) => x.name.toLowerCase() === k); return a ? a.value : ''; };

// starting quantity: CV puts the product's minimum / pack quantity in the quantity box's min attribute (min="1.00", or e.g. 24.00 for a carton-only item)
function minQty(el) { const n = Math.round(parseFloat(el ? attr(el, 'min') : '') || 1); return n > 1 && n < 100000 ? n : 1; }
