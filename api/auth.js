// Vercel serverless function: GET /api/auth
// Step 1 of the /admin login. Sends the editor to GitHub to approve access.
// Needs GITHUB_CLIENT_ID (from a GitHub OAuth App) in the Vercel environment variables.

const crypto = require('crypto');

module.exports = function handler(req, res) {
  const clientId = process.env.GITHUB_CLIENT_ID;
  if (!clientId) {
    res.status(500).send('GITHUB_CLIENT_ID is not set in the Vercel environment variables.');
    return;
  }

  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const proto = req.headers['x-forwarded-proto'] || 'https';
  const redirectUri = proto + '://' + host + '/api/callback';
  const state = crypto.randomBytes(16).toString('hex');

  // The state value is checked in /api/callback to block forged logins
  res.setHeader('Set-Cookie', 'cms_oauth_state=' + state + '; Path=/api; HttpOnly; Secure; SameSite=Lax; Max-Age=600');

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: 'repo,user',
    state: state,
  });
  res.writeHead(302, { Location: 'https://github.com/login/oauth/authorize?' + params.toString() });
  res.end();
};
