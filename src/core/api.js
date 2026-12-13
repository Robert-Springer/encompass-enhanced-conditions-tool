// Thin Developer Connect client. Every endpoint here is doc-confirmed:
//  GET  /encompass/v3/settings/loan/conditions/templates            https://developer.icemortgagetechnology.com/developer-connect/reference/get-all-enhanced-condition-templates
//  GET  /encompass/v3/settings/loan/conditions/templates/{id}       https://developer.icemortgagetechnology.com/developer-connect/reference/get-an-enhanced-condition-template
//  PATCH /encompass/v3/settings/loan/conditions/templates?action=   https://developer.icemortgagetechnology.com/developer-connect/reference/manage-enhanced-condition-templates
//  GET  /encompass/v3/settings/loan/conditions/types                https://developer.icemortgagetechnology.com/developer-connect/reference/get-all-enhanced-condition-types
//  GET  /encompass/v3/settings/loan/conditions/types/{id}           https://developer.icemortgagetechnology.com/developer-connect/reference/get-an-enhanced-condition-type
// NOTE: the OpenAPI for "Manage Enhanced Condition Templates" declares the verb as PATCH (not POST).
export const BASE = '/encompass/v3/settings/loan/conditions';
const PAGE = 1000; // doc: default 1000, max 10000, 6 MB response cap

export class ApiError extends Error {
  constructor(res, what) { super(`${what}: HTTP ${res.status}`); this.status = res.status; this.data = res.data; }
}

export function createApi(transport) {
  const get = async (path, query, what) => {
    const res = await transport.request({ method: 'GET', path, query });
    if (res.status !== 200) throw new ApiError(res, what);
    return res;
  };
  return {
    /**
     * All templates incl. inactive. Observed on a lender test instance (2026-12-09), contrary to / not stated in the doc:
     *  - omitting activeOnly returns ACTIVE ONLY, so activeOnly=false is always sent;
     *  - `start` behaves as a 0-based offset (start=1 skips the first record) although the doc says "default is 1".
     * Paging therefore advances by offset and de-duplicates by id, which is safe under either convention.
     */
    async listTemplates({ view } = {}) {
      const byId = new Map();
      for (let start = 0; ; ) {
        const res = await get(`${BASE}/templates`, { context: 'Settings', activeOnly: false, start, limit: PAGE, view }, 'List templates');
        const page = Array.isArray(res.data) ? res.data : [];
        page.forEach((t) => byId.set(t.id, t));
        const total = Number(res.headers?.['x-total-count']); // observed header, not documented
        start += page.length;
        if (page.length === 0 || page.length < PAGE || (total && byId.size >= total)) break;
      }
      return [...byId.values()];
    },
    /** Doc-listed `title` filter on Get All Templates. Exact vs. partial match is not documented, so callers re-filter on the match key. */
    async findTemplatesByTitle(title) {
      const res = await get(`${BASE}/templates`, { context: 'Settings', activeOnly: false, title }, 'Find template by title');
      return Array.isArray(res.data) ? res.data : [];
    },
    async getTemplate(id) { return (await get(`${BASE}/templates/${encodeURIComponent(id)}`, { view: 'full' }, 'Get template')).data; },
    // activeOnly=false: inactive types are still valid owners of existing templates (default returns active only, observed).
    async listTypes() { return (await get(`${BASE}/types`, { context: 'Settings', activeOnly: false }, 'List types')).data || []; },
    async getType(id) { return (await get(`${BASE}/types/${encodeURIComponent(id)}`, {}, 'Get type')).data; },
    /**
     * Observed on a lender test instance (2026-12-09, action=Add): HTTP 204 No Content, empty body, and
     * `Location: /v3/settings/loan/conditions/templates` (collection path, NO id). The doc lists only 200.
     * The new id must be resolved with a follow-up GET (see executor). Array body was accepted.
     * action: 'Add' | 'Update'. 'Remove' is intentionally not exposed by this tool. Body is a JSON array (doc request example). */
    async manageTemplates(action, templates) {
      if (!['Add', 'Update'].includes(action)) throw new Error(`Action ${action} not allowed by this tool`);
      return transport.request({ method: 'PATCH', path: `${BASE}/templates`, query: { action }, body: templates });
    },
  };
}
