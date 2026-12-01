// GET /api/health: tells the page whether AI conversation is available.
// A placeholder such as "your_gemini_api_key_here" (copied from .env.example) counts as no key.
const geminiKey = () => { const k = String(process.env.GEMINI_API_KEY || '').trim(); return /^(your|<|x{3,}|changeme|placeholder|replace)/i.test(k) ? '' : k; };
module.exports = function handler(req, res) {
  res.status(200).json({ ai: !!geminiKey() });
};
