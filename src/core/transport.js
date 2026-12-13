// Transport abstraction so the same core logic runs standalone (Node/dev server)
// and embedded (SSF guest, via the host "http" scripting object).
// A transport is: async request({ method, path, query, body }) -> { status, headers, data }

export function fetchTransport({ apiHost = 'https://api.elliemae.com', getToken, fetchImpl = globalThis.fetch }) {
  return {
    kind: 'fetch',
    async request({ method = 'GET', path, query, body }) {
      const url = new URL(path, apiHost);
      for (const [k, v] of Object.entries(query || {})) if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
      const token = await getToken();
      const res = await fetchImpl(url, {
        method,
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const text = await res.text();
      let data = text;
      try { data = text ? JSON.parse(text) : null; } catch { /* keep text */ }
      const headers = {};
      res.headers.forEach((v, k) => { if (k !== 'set-cookie') headers[k] = v; });
      return { status: res.status, headers, data };
    },
  };
}

// Write guard: wraps a transport and blocks every non-GET unless explicitly enabled.
export function readOnly(transport) {
  return {
    kind: transport.kind + '+readonly',
    async request(req) {
      if ((req.method || 'GET').toUpperCase() !== 'GET') throw new Error(`Blocked ${req.method} ${req.path}: transport is read-only`);
      return transport.request(req);
    },
  };
}
