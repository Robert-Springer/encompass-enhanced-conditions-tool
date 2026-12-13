// Standalone DEV-MODE auth only. Resource Owner Password grant for lenders.
// Doc: https://developer.icemortgagetechnology.com/developer-connect/docs/authentication
// Secrets come from env vars and are never printed, logged or written to disk.
const TOKEN_URL = 'https://api.elliemae.com/oauth2/v1/token';

export function devInstanceId() {
  return process.env.ENCOMPASS_INSTANCE_ID || 'YOUR_INSTANCE_ID'; // placeholder; set ENCOMPASS_INSTANCE_ID
}

export async function getPasswordGrantToken({ instanceId = devInstanceId() } = {}) {
  const { ENCOMPASS_USERNAME: u, ENCOMPASS_PASSWORD: p, ENCOMPASS_CLIENT_ID: id, ENCOMPASS_CLIENT_SECRET: sec } = process.env;
  if (!u || !p || !id || !sec) throw new Error('Missing ENCOMPASS_* env vars (values not shown).');
  if (!instanceId || instanceId === 'YOUR_INSTANCE_ID') throw new Error('Set ENCOMPASS_INSTANCE_ID to your test instance ID.');
  const body = new URLSearchParams({ grant_type: 'password', username: `${u}@encompass:${instanceId}`, password: p });
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${id}:${sec}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });
  if (!res.ok) throw new Error(`Token request failed: HTTP ${res.status}`); // body intentionally not echoed
  const json = await res.json();
  return { accessToken: json.access_token, tokenType: json.token_type || 'Bearer', apiHost: 'https://api.elliemae.com' };
}
