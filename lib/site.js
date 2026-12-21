// Canonical site URL. Set SITE_URL in Vercel (e.g. https://santa.example.com) if you add a custom domain.
const DEFAULT_SITE = 'https://secret-santa-ten-orcin.vercel.app';

function hostOf(req) {
  return String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
}

function siteUrl(req) {
  const env = (process.env.SITE_URL || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\/[^\s/]+$/.test(env)) return env;
  const host = hostOf(req);
  if (host && !host.endsWith('.vercel.app') && !/^localhost(:\d+)?$/.test(host)) return 'https://' + host;
  return DEFAULT_SITE;
}

// true for *.vercel.app aliases/previews that are not the canonical site (avoid duplicate indexing)
function isDuplicateHost(req) {
  const host = hostOf(req);
  return host.endsWith('.vercel.app') && host !== new URL(siteUrl(req)).host;
}

module.exports = { siteUrl, isDuplicateHost };
