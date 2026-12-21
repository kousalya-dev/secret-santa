const { siteUrl, isDuplicateHost } = require('../lib/site');

module.exports = (req, res) => {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  if (isDuplicateHost(req)) {
    // preview / branch aliases: keep them out of search, the canonical host is indexed instead
    return res.status(200).send('User-agent: *\nDisallow: /\n');
  }
  res.status(200).send([
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    '',
    'Sitemap: ' + siteUrl(req) + '/sitemap.xml',
    '',
  ].join('\n'));
};
