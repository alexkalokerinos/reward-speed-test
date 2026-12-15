// Pulls the menus and the two homepage product carousels out of the live homepage HTML.
// Works on any standard DOM (browser DOMParser or linkedom in Node). Read-only.
export function extract(doc) {
  const T = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : '');
  const link = (a) => ({ t: T(a), h: a.getAttribute('href') || '#' });
  const kids = (el, sel) => [...el.children].filter((c) => c.matches(sel));

  const M = doc.querySelector('.Desktop-custom-menu .RewardMegaMenu');
  if (!M) throw new Error('Desktop menu (.Desktop-custom-menu .RewardMegaMenu) not found');
  const prim = kids(M, 'ul.PrimaryMenu').flatMap((ul) => kids(ul, 'li'));
  const top = prim
    .map((li) => {
      const a = kids(li, 'a')[0];
      const sub = kids(li, 'ul').flatMap((u) => kids(u, 'li')).map((x) => kids(x, 'a')[0]).filter(Boolean).map(link);
      return a && T(a) ? { ...link(a), items: sub } : null;
    })
    .filter(Boolean);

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
  const categories = cats.map((c) => ({ ...c, subs: subs[c.t] || [] }));
  const industries = [...P.querySelectorAll('.IndustryContent a')].map(link);
  const brands = [...P.querySelectorAll('.BrandsContent a')].map(link).filter((b) => b.t);

  const slider = (sel) => {
    const s = doc.querySelector(sel);
    if (!s) return [];
    return [...s.querySelectorAll('.widget-productlist-title')].map((tt) => {
      let c = tt;
      while (c && !c.querySelector('.widget-product-ribbon')) c = c.parentElement;
      const r = c.querySelector('.widget-product-ribbon');
      const d = (k) => r.getAttribute('data-' + k) || '';
      const img = c.querySelector('img.product-img');
      const av = c.querySelector('.widget-productlist-availability');
      // the unit (EACH / PACKET / DOZEN) sits in a sibling zone: widen to this product's own wrapper
      let root = c;
      while (root.parentElement && !root.querySelector('.widget-productlist-unit') &&
             root.parentElement.querySelectorAll('.widget-productlist-title').length === 1) root = root.parentElement;
      const u = root.querySelector('.widget-productlist-unit');
      const unit = (u && T(u)) || 'each';
      return {
        code: d('product-code') || T(c.querySelector('.widget-productlist-code')),
        name: T(tt),
        href: ((tt.querySelector('a') && tt.querySelector('a').getAttribute('href')) || '#').replace(/\?CampaignCode=[^&]*/, ''),
        img: img ? img.getAttribute('src') : '',
        badges: [...r.querySelectorAll('.rh-badge')].map((b) => ({ type: (b.className.match(/rh-badge--(\w+)/) || [])[1] || '', t: T(b) })),
        promo: [...c.querySelectorAll('.product-promo-ribbon .rh-badge, .promoribbon .rh-badge')].map(T),
        price: '$' + d('saleprice'),
        was: d('hasdiscount') === '1' ? '$' + d('normalprice') : '',
        avail: av ? T(av) : 'In Stock',
        availCls: av ? (av.className.match(/in-stock|out-of-stock|local-indent/) || ['in-stock'])[0] : 'in-stock',
        unit: unit.toLowerCase(),
      };
    });
  };
  return {
    top, categories, industries, brands,
    best: slider('.widget-campaign-slider.equipment-best-sellers, .widget-campaign-slider.brandtiles'),
    sale: slider('.widget-campaign-slider.on-sale'),
  };
}
