const { siteUrl, isDuplicateHost } = require('../lib/site');

// Only public, indexable pages. Rooms (#/r/CODE, #/h/CODE) are private and never listed.
const PAGES = [
  { path: '/', lastmod: '2026-12-21', changefreq: 'monthly', priority: '1.0' },
  { path: '/privacy.html', lastmod: '2026-12-21', changefreq: 'yearly', priority: '0.3' },
];

module.exports = (req, res) => {
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  const base = siteUrl(req);
  const urls = isDuplicateHost(req) ? [] : PAGES;
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map((p) => '  <url>\n    <loc>' + base + p.path + '</loc>\n    <lastmod>' + p.lastmod + '</lastmod>\n    <changefreq>' + p.changefreq + '</changefreq>\n    <priority>' + p.priority + '</priority>\n  </url>\n').join('') +
    '</urlset>\n';
  res.status(200).send(xml);
};
