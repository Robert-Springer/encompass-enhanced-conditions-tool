// In-memory mock of the templates/types endpoints for testing writes without touching an instance.
// Response codes mirror the docs (200 OK / 400 / 403). Behaviour beyond that is assumed.
export function mockTransport({ templates = [], types = [] } = {}) {
  const store = new Map(templates.map((t) => [t.id, structuredClone(t)]));
  const calls = [];
  let n = 0;
  const B = '/encompass/v3/settings/loan/conditions';
  return {
    kind: 'mock', calls, store,
    async request({ method = 'GET', path, query = {}, body }) {
      calls.push({ method, path, query, body: body === undefined ? undefined : structuredClone(body) });
      if (method === 'GET' && path === `${B}/templates`) {
        let all = [...store.values()]; const s = query.start || 0; const l = query.limit || 1000;
        if (query.title) all = all.filter((t) => t.title === query.title);
        return { status: 200, headers: { 'x-total-count': String(all.length) }, data: all.slice(s, s + l) };
      }
      if (method === 'GET' && path.startsWith(`${B}/templates/`)) {
        const t = store.get(decodeURIComponent(path.split('/').pop()));
        return t ? { status: 200, headers: {}, data: structuredClone(t) } : { status: 404, headers: {}, data: { summary: 'Not found' } };
      }
      if (method === 'GET' && path === `${B}/types`) return { status: 200, headers: {}, data: types.map(({ id, title, active }) => ({ id, title, active })) };
      if (method === 'GET' && path.startsWith(`${B}/types/`)) {
        const t = types.find((x) => x.id === decodeURIComponent(path.split('/').pop()));
        return t ? { status: 200, headers: {}, data: structuredClone(t) } : { status: 404, headers: {}, data: null };
      }
      if (method === 'PATCH' && path === `${B}/templates`) {
        if (!Array.isArray(body)) return { status: 400, headers: {}, data: { summary: 'Body must be an array' } };
        for (const t of body) {
          if (query.action === 'Add') {
            if (!t.title || !t.conditionType) return { status: 400, headers: {}, data: { summary: 'title and conditionType required' } };
            const id = `mock-${++n}`; store.set(id, { ...t, id });
          } else if (query.action === 'Update') {
            if (!store.has(t.id)) return { status: 400, headers: {}, data: { summary: `Unknown id ${t.id}` } };
            store.set(t.id, structuredClone(t));
          } else return { status: 400, headers: {}, data: { summary: `Action ${query.action} not supported by mock` } };
        }
        // Mirrors the live Add response observed 2026-12-09: 204, empty body, Location without id.
        return { status: 204, headers: { location: '/v3/settings/loan/conditions/templates' }, data: null };
      }
      return { status: 404, headers: {}, data: { summary: `Mock has no route for ${method} ${path}` } };
    },
  };
}
