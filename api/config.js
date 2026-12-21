// Public runtime config. GA_MEASUREMENT_ID is set in Vercel > Settings > Environment Variables.
module.exports = (req, res) => {
  const id = String(process.env.GA_MEASUREMENT_ID || '').trim();
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
  res.status(200).json({ gaId: /^G-[A-Z0-9]{6,14}$/.test(id) ? id : null });
};
