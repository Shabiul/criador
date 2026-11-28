// Vercel serverless function: GET /api/callback
// Step 2 of the /admin login. GitHub sends the editor back here with a code; we swap it for an
// access token and hand that to the editor window (Decap CMS) through window.postMessage.
// Needs GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in the Vercel environment variables.

function readCookie(req, name) {
  const match = (req.headers.cookie || '').split(/;\s*/).find((c) => c.indexOf(name + '=') === 0);
  return match ? decodeURIComponent(match.slice(name.length + 1)) : '';
}

function reply(res, status, content, origin) {
  // The message only goes to a window on this same site, never to another origin.
  const message = 'authorization:github:' + status + ':' + JSON.stringify(content);
  const html = '<!doctype html><html><body><p>' + (status === 'success' ? 'Logged in. You can close this window.' : 'Login failed.') + '</p><script>' +
    '(function () {' +
    '  var origin = ' + JSON.stringify(origin) + ';' +
    '  function receive(e) {' +
    '    if (e.origin !== origin) return;' +
    '    window.opener.postMessage(' + JSON.stringify(message) + ', origin);' +
    '    window.removeEventListener("message", receive, false);' +
    '  }' +
    '  window.addEventListener("message", receive, false);' +
    '  if (window.opener) window.opener.postMessage("authorizing:github", origin);' +
    '})();' +
    '</script></body></html>';
  res.setHeader('Set-Cookie', 'cms_oauth_state=; Path=/api; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send(html);
}

module.exports = async function handler(req, res) {
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const proto = req.headers['x-forwarded-proto'] || 'https';
  const origin = proto + '://' + host;
  const { code, state } = req.query || {};

  if (!code || !state || state !== readCookie(req, 'cms_oauth_state')) {
    return reply(res, 'error', { message: 'Login expired or invalid. Please try again.' }, origin);
  }

  try {
    const response = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: process.env.GITHUB_CLIENT_ID,
        client_secret: process.env.GITHUB_CLIENT_SECRET,
        code: code,
        redirect_uri: origin + '/api/callback',
      }),
    });
    const data = await response.json();
    if (!data.access_token) {
      return reply(res, 'error', { message: data.error_description || 'GitHub did not return a token.' }, origin);
    }
    return reply(res, 'success', { token: data.access_token, provider: 'github' }, origin);
  } catch (err) {
    console.error('OAuth error:', err);
    return reply(res, 'error', { message: 'Could not reach GitHub.' }, origin);
  }
};
