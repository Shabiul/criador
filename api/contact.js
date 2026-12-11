// Vercel serverless function: POST /api/contact
// Sends the contact form to email through the Resend REST API (no npm packages needed).
// Requires the RESEND_API_KEY environment variable in the Vercel project.
// The recipient comes from content/settings.json (editable in /admin → Site settings).

const settings = require('../content/settings.json');
const RECIPIENT = (settings.contact && settings.contact.form_recipient) || 'info@malgudiarts.com';

function escapeHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

// Origins allowed to call this from a browser (the main site hosted elsewhere)
const ALLOWED = [settings.site_url, 'https://criador.co.uk', 'https://www.criador.co.uk']
  .filter(Boolean).map((u) => u.replace(/\/$/, ''));

module.exports = async function handler(req, res) {
  const origin = req.headers.origin;
  if (origin && ALLOWED.indexOf(origin) > -1) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim();
    const phone = String(body.phone || '').trim();
    const message = String(body.message || '').trim();

    const errors = [];
    if (name.length < 2) errors.push('Name is required and must be at least 2 characters long');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('A valid email address is required');
    if (message.length < 10) errors.push('Message is required and must be at least 10 characters long');
    if (errors.length) return res.status(400).json({ error: 'Validation failed', errors });

    const row = (label, value, extra) =>
      '<tr><td style="padding: 10px 0; color: #8C857C; font-size: 13px; width: 130px;' + (extra || '') + '">' + label +
      '</td><td style="padding: 10px 0; color: #2E2A26; font-weight: 600;">' + value + '</td></tr>';

    const html =
      '<div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 32px; background: #f9f9f9; border-radius: 12px;">' +
      '<h2 style="color: #2E2A26; margin-bottom: 24px;">New Contact Form Submission</h2>' +
      '<table style="width: 100%; border-collapse: collapse;">' +
      row('Full Name', escapeHtml(name)) +
      row('Email', escapeHtml(email)) +
      row('Phone', escapeHtml(phone || 'Not provided')) +
      row('Message', escapeHtml(message).replace(/\n/g, '<br>'), ' vertical-align: top;') +
      '</table></div>';

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + process.env.RESEND_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'Contact Form <onboarding@resend.dev>',
        to: RECIPIENT,
        reply_to: email,
        subject: 'New Enquiry from ' + name.replace(/[\r\n]+/g, ' '),
        html: html,
      }),
    });

    if (!response.ok) {
      console.error('Resend error:', response.status, await response.text());
      return res.status(500).json({ error: 'Failed to send email' });
    }
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('Email error:', error);
    return res.status(500).json({ error: 'Failed to send email' });
  }
};
