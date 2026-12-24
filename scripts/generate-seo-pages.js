#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
global.window = {};
require(path.join(ROOT, 'site-data.js'));
const S = global.window.SITE;

const BASE_URL = (S.site || 'https://ahujaatelierart.com').replace(/\/+$/, '');
const DEFAULT_IMG = BASE_URL + '/assets/art/collections/abstract-art/blush-and-teal-blocks/artwork.webp';
const TODAY = new Date().toISOString().slice(0, 10);
const template = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

function escHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function absUrl(p) {
  if (!p) return DEFAULT_IMG;
  if (/^https?:\/\//i.test(p)) return p;
  return BASE_URL + '/' + String(p).replace(/^\/+/, '');
}

function fromPrice(p) {
  if (p && p.fromPrice) return p.fromPrice;
  if (p && p.isGallerySet) return 3870;
  const sizes = S.sizes || [];
  if (!sizes.length) return 1490;
  let min = Infinity;
  for (const s of sizes) {
    if (s && s.t) {
      for (const v of Object.values(s.t)) {
        if (typeof v === 'number' && v < min) min = v;
      }
    } else if (s && typeof s.p === 'number' && s.p < min) {
      min = s.p;
    }
  }
  return Number.isFinite(min) ? min : 1490;
}

function buildHtml({ relPath, title, desc, image, schema, bodyHtml }) {
  const fullTitle = title + ' — Ahuja Atelier Art';
  const canonical = BASE_URL + '/' + relPath.replace(/^\/+/, '');
  const imgUrl = absUrl(image);

  let html = template;
  // Ensure <base href="/"> is present so relative assets resolve from site root
  if (!html.includes('<base ')) {
    html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<base href="/">');
  }
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${escHtml(fullTitle)}</title>`);
  html = html.replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${escHtml(desc)}">`);
  html = html.replace(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${escHtml(fullTitle)}">`);
  html = html.replace(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${escHtml(desc)}">`);
  html = html.replace(/<meta property="og:image" content="[^"]*">/, `<meta property="og:image" content="${escHtml(imgUrl)}">`);
  html = html.replace(/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${escHtml(canonical)}">`);
  html = html.replace(/<meta name="twitter:title" content="[^"]*">/, `<meta name="twitter:title" content="${escHtml(fullTitle)}">`);
  html = html.replace(/<meta name="twitter:description" content="[^"]*">/, `<meta name="twitter:description" content="${escHtml(desc)}">`);
  html = html.replace(/<meta name="twitter:image" content="[^"]*">/, `<meta name="twitter:image" content="${escHtml(imgUrl)}">`);
  html = html.replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${escHtml(canonical)}">`);
  html = html.replace(
    /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
    `<script type="application/ld+json">\n${JSON.stringify(schema, null, 2)}\n</script>`
  );
  html = html.replace(
    '<main id="app" tabindex="-1"></main>',
    `<main id="app" tabindex="-1">${bodyHtml}</main>`
  );
  return html;
}

function writeRoute(relPath, opts) {
  const outDir = path.join(ROOT, relPath);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), buildHtml({ relPath, ...opts }), 'utf8');
}

const sitemapEntries = [
  {
    loc: BASE_URL + '/',
    changefreq: 'weekly',
    priority: '1.0',
    images: [
      { loc: DEFAULT_IMG, title: 'Ahuja Atelier Art — Framed Canvas Wall Art' },
      { loc: BASE_URL + '/assets/gallery-walls/feature-cluster-hero-orbit.jpg', title: 'Ahuja Atelier Art — Curated Gallery Wall Sets' },
    ],
  },
];

// 1. Collections index
const colList = Array.isArray(S.collections)
  ? S.collections
  : Object.entries(S.collections || {}).map(([handle, col]) => ({ handle, ...col }));
writeRoute('collections/', {
  title: 'Shop by Collection',
  desc: 'Every Ahuja Atelier Art collection — nature, classical Indian, neo modern, gallery walls and more.',
  image: DEFAULT_IMG,
  schema: {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Shop by Collection — Ahuja Atelier Art',
    url: BASE_URL + '/collections/',
  },
  bodyHtml: `<section class="seo-fallback" style="padding:40px 24px"><h1>Shop by Collection</h1><p>Explore all ${colList.length} curated wall art collections.</p><ul>${colList
    .map((c) => `<li><a href="/collections/${escHtml(c.handle)}/">${escHtml(c.title || c.handle)}</a></li>`)
    .join('')}</ul></section>`,
});
sitemapEntries.push({ loc: BASE_URL + '/collections/', changefreq: 'weekly', priority: '0.9' });

// 2. Individual collections
const products = S.products || [];
for (const col of colList) {
  const handle = col.handle;
  if (!handle) continue;
  const title = col.title || handle;
  const desc = col.blurb || `Shop ${title} canvas prints and framed wall art in India by Ahuja Atelier Art.`;
  const matching = handle === 'all' ? products : products.filter((p) => (p.tags || []).includes(handle));
  const firstImg = col.image || (matching[0] ? (matching[0].images && (matching[0].images.wrap || matching[0].images.black)) || matching[0].img : DEFAULT_IMG);
  const relPath = `collections/${handle}/`;

  writeRoute(relPath, {
    title,
    desc,
    image: firstImg,
    schema: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: title,
      description: desc,
      url: BASE_URL + '/' + relPath,
      breadcrumb: {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: BASE_URL + '/' },
          { '@type': 'ListItem', position: 2, name: 'Collections', item: BASE_URL + '/collections/' },
          { '@type': 'ListItem', position: 3, name: title, item: BASE_URL + '/' + relPath },
        ],
      },
    },
    bodyHtml: `<section class="seo-fallback" style="padding:40px 24px"><h1>${escHtml(title)}</h1><p>${escHtml(desc)}</p><ul>${matching
      .slice(0, 48)
      .map((p) => `<li><a href="/products/${escHtml(p.handle)}/">${escHtml(p.title)}</a></li>`)
      .join('')}</ul></section>`,
  });

  sitemapEntries.push({
    loc: BASE_URL + '/' + relPath,
    changefreq: 'weekly',
    priority: '0.8',
    images: firstImg ? [{ loc: absUrl(firstImg), title }] : [],
  });
}

// 3. Products
for (const p of products) {
  if (!p.handle) continue;
  const price = fromPrice(p);
  const img = (p.images && (p.images.wrap || p.images.black)) || p.img || DEFAULT_IMG;
  const desc = `${p.title} — ${p.cat || 'Canvas'} wall art by Ahuja Atelier Art. From ₹${price}. Free insured delivery across India.`;
  const relPath = `products/${p.handle}/`;

  writeRoute(relPath, {
    title: p.title,
    desc,
    image: img,
    schema: {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: p.title,
      image: absUrl(img),
      description: desc,
      category: p.cat || 'Wall Art',
      brand: { '@type': 'Brand', name: S.brand || 'Ahuja Atelier Art' },
      offers: {
        '@type': 'Offer',
        priceCurrency: 'INR',
        price: String(price),
        availability: 'https://schema.org/InStock',
        url: BASE_URL + '/' + relPath,
      },
    },
    bodyHtml: `<article class="seo-fallback" style="padding:40px 24px"><h1>${escHtml(p.title)}</h1><p>${escHtml(desc)}</p><img src="${escHtml(absUrl(img))}" alt="${escHtml(p.title)}" width="600"></article>`,
  });

  sitemapEntries.push({
    loc: BASE_URL + '/' + relPath,
    changefreq: 'monthly',
    priority: '0.7',
    images: [{ loc: absUrl(img), title: p.title }],
  });
}

// 4. Key static pages
const extraPages = [
  { rel: 'pages/gallery-wall/', title: 'Create Your Gallery Wall', desc: 'Plan a gallery wall at true scale — choose a set of 2–6, pick a frame, and preview on your wall.' },
  { rel: 'pages/custom-design/', title: 'Custom Design Studio', desc: 'Upload your photo and preview canvas wrap, rolled canvas, PVC Frames, and solid wood frames.' },
  { rel: 'pages/faqs/', title: "FAQ's", desc: 'Answers about orders, frames, shipping, returns, and caring for your canvas.' },
];
for (const [slug, pg] of Object.entries(S.pages || {})) {
  extraPages.push({ rel: `pages/${slug}/`, title: pg.title || slug, desc: pg.intro || S.description });
}
for (const [slug, pol] of Object.entries(S.policies || {})) {
  extraPages.push({ rel: `policies/${slug}/`, title: pol.title || slug, desc: pol.intro || S.description });
}
extraPages.push({ rel: 'blogs/news/', title: 'Journal', desc: 'Notes on canvas art, framing, and styling Indian homes.' });
for (const post of S.blog || []) {
  if (!post.slug) continue;
  extraPages.push({
    rel: `blogs/news/${post.slug}/`,
    title: post.title,
    desc: post.excerpt || S.description,
    image: post.img || DEFAULT_IMG,
  });
}

for (const pg of extraPages) {
  writeRoute(pg.rel, {
    title: pg.title,
    desc: pg.desc,
    image: pg.image || DEFAULT_IMG,
    schema: {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: pg.title,
      description: pg.desc,
      url: BASE_URL + '/' + pg.rel,
    },
    bodyHtml: `<section class="seo-fallback" style="padding:40px 24px"><h1>${escHtml(pg.title)}</h1><p>${escHtml(pg.desc)}</p></section>`,
  });
  sitemapEntries.push({ loc: BASE_URL + '/' + pg.rel, changefreq: 'monthly', priority: '0.6' });
}

// 5. Write full sitemap.xml
const xml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
  '        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
  ...sitemapEntries.map((u) => {
    const imgs = (u.images || [])
      .map((im) => `    <image:image>\n      <image:loc>${escHtml(im.loc)}</image:loc>\n      <image:title>${escHtml(im.title)}</image:title>\n    </image:image>`)
      .join('\n');
    return [
      '  <url>',
      `    <loc>${escHtml(u.loc)}</loc>`,
      `    <lastmod>${TODAY}</lastmod>`,
      `    <changefreq>${u.changefreq}</changefreq>`,
      `    <priority>${u.priority}</priority>`,
      imgs,
      '  </url>',
    ]
      .filter(Boolean)
      .join('\n');
  }),
  '</urlset>',
  '',
].join('\n');

fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), xml, 'utf8');
console.log(`Generated ${sitemapEntries.length} SEO pages and updated sitemap.xml.`);
