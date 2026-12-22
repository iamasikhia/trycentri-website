// AI workshop sign-up: stores the sign-up in Supabase and emails it to the team.
// Env vars (set in Vercel): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY,
// optional SIGNUP_NOTIFY_TO (default paul@centriai.com), SIGNUP_FROM (default Resend's test sender).

const INDUSTRIES = ["Retail & e-commerce", "Marketing & creative agencies", "Professional services (legal, accounting, consulting)", "Real estate & property management", "Construction & trades", "Home services (cleaning, landscaping, repairs)", "Healthcare & medical practices", "Beauty, salons & spas", "Fitness & wellness", "Restaurants, cafes & food", "Hospitality & travel", "Events & entertainment", "Education & training", "Financial services & insurance", "Logistics & transportation", "Manufacturing", "Automotive", "Agriculture", "Technology & software", "Nonprofit", "Other"];
const AREAS = ["Sales", "Marketing", "Lead generation", "Customer communication", "Customer support", "Finance & bookkeeping", "Operations", "Content & social media", "Scheduling & bookings", "Email & admin", "Hiring & HR", "Inventory & supply"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > 10000) throw new Error('too large'); }
  return JSON.parse(raw || '{}');
}

async function store(row) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Supabase not configured');
  const res = await fetch(`${url.replace(/\/$/, '')}/rest/v1/session_signups`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify(row),
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
}

async function notify(row) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error('Resend not configured');
  const to = process.env.SIGNUP_NOTIFY_TO || 'paul@centriai.com';
  const from = process.env.SIGNUP_FROM || 'Centri AI <onboarding@resend.dev>';
  const html = `<h2>New AI workshop sign-up</h2>
    <p><strong>Email:</strong> ${escapeHtml(row.email)}</p>
    <p><strong>Industry:</strong> ${escapeHtml(row.industry)}</p>
    <p><strong>Pain points in:</strong> ${escapeHtml(row.areas.join(', '))}</p>
    <p><strong>Wants from the workshop:</strong> ${row.goals ? escapeHtml(row.goals).replace(/\n/g, '<br>') : '-'}</p>`;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], reply_to: row.email, subject: `AI workshop sign-up: ${row.industry}`, html }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false, error: 'Method not allowed' }); }
  let body;
  try { body = await readBody(req); } catch { return res.status(400).json({ ok: false, error: 'Invalid request' }); }

  if (body.website) return res.status(200).json({ ok: true }); // honeypot: bots fill hidden field

  const email = String(body.email || '').trim().toLowerCase().slice(0, 254);
  const industry = String(body.industry || '');
  const areas = Array.isArray(body.areas) ? [...new Set(body.areas.map(String))].filter(a => AREAS.includes(a)) : [];
  if (!EMAIL_RE.test(email)) return res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
  if (!INDUSTRIES.includes(industry)) return res.status(400).json({ ok: false, error: 'Please choose your industry.' });
  if (!areas.length) return res.status(400).json({ ok: false, error: 'Please pick at least one part of your business.' });

  const goals = String(body.goals || '').trim().slice(0, 1000) || null;
  const row = { email, industry, areas, goals, source: 'website', user_agent: String(req.headers['user-agent'] || '').slice(0, 300) };
  const [saved, mailed] = await Promise.allSettled([store(row), notify(row)]);
  if (saved.status === 'rejected') console.error('session-signup store failed:', saved.reason?.message);
  if (mailed.status === 'rejected') console.error('session-signup email failed:', mailed.reason?.message);

  if (saved.status === 'rejected' && mailed.status === 'rejected') return res.status(502).json({ ok: false, error: 'Could not save sign-up' });
  return res.status(200).json({ ok: true, saved: saved.status === 'fulfilled', emailed: mailed.status === 'fulfilled' });
};
