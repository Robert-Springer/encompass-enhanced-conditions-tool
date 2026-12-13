// EMBEDDED MODE (Encompass Web Custom Tool / Global Custom Tool). UNTESTED HERE: requires a live Encompass Web host.
// Docs:
//  - Guest library + Custom Tool registration: https://developer.icemortgagetechnology.com/developer-connect/docs/custom-tools
//  - auth.getAccessToken() -> { access_token, token_type, host_name }; auth.getUser() -> { isAdmin, instanceId, personas, ... }
//    http.get/post/patch(url, content, headerObjOrAccessToken): https://developer.icemortgagetechnology.com/developer-connect/docs/ellie-mae-scripting-objects-reference
//  - createAuthCode is deprecated (23.3) and sunsets in 27.1: https://developer.icemortgagetechnology.com/developer-connect/docs/deprecation-notices
// NOT DOCUMENTED (handled defensively below): the exact resolved shape of http.* responses (body vs {status, body}),
// the error object shape on non-200, token lifetime/refresh behaviour of getAccessToken().

export function isEmbedded() {
  return typeof window !== 'undefined' && window.parent !== window && !!window.elli?.script;
}

export async function connectHost() {
  const script = window.elli.script;
  // Documented as required for Encompass desktop event triggers (Plugin Best Practices); guarded for web.
  if (typeof script.connect === 'function') { try { await script.connect(); } catch { /* not required for web tools */ } }
  const [auth, http] = await Promise.all([script.getObject('auth'), script.getObject('http')]);
  const user = await auth.getUser();
  return { auth, http, user };
}

export function ssfTransport({ auth, http }) {
  const tokenInfo = async () => {
    const t = await auth.getAccessToken(); // fresh per call; caching/expiry rules are not documented
    return { token: t.access_token, host: (t.host_name || 'https://api.elliemae.com').replace(/\/$/, '') };
  };
  const normalize = (r) => {
    if (r && typeof r === 'object' && 'status' in r && ('body' in r || 'data' in r)) {
      let data = r.body ?? r.data; try { if (typeof data === 'string') data = JSON.parse(data); } catch { /* text */ }
      return { status: r.status, headers: r.headers || {}, data };
    }
    return { status: 200, headers: {}, data: r }; // doc: promise resolves only on 200
  };
  return {
    kind: 'ssf',
    async request({ method = 'GET', path, query, body }) {
      const { token, host } = await tokenInfo();
      const url = new URL(path, host);
      for (const [k, v] of Object.entries(query || {})) if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
      const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' };
      try {
        const m = method.toLowerCase();
        const r = m === 'get' ? await http.get(url.toString(), headers) : await http[m](url.toString(), body, headers);
        return normalize(r);
      } catch (err) {
        return { status: err?.status ?? err?.statusCode ?? 0, headers: {}, data: err?.body ?? err?.data ?? { message: err?.message || String(err) } };
      }
    },
  };
}
