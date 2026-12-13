import { buildAddBody, mergeForUpdate } from './planner.js';
import { matchKey } from './columns.js';

/**
 * Execute a plan.
 *  mode 'dry-run' : no write request is sent. Overwrite rows still GET the current template (read-only) to build the exact body.
 *  mode 'mock'    : writes go to the supplied (mock) api.
 *  mode 'live'    : real PATCH calls. Requires allowWrites === true.
 * decisions: Map(rowNumber -> 'Overwrite' | 'Skip') for Match rows. Default is Skip.
 * One template per request so every row gets its own HTTP status (batch semantics/partial-failure behaviour are not documented).
 */
export async function executePlan(plan, { api, decisions = new Map(), mode = 'dry-run', allowWrites = false, onProgress } = {}) {
  if (mode === 'live' && allowWrites !== true) throw new Error('Live writes are disabled. Pass allowWrites:true only after explicit approval.');
  const log = [];
  const push = (item, action, httpStatus, message, request) => {
    const e = { row: item.rowNumber, title: item.title, conditionType: item.conditionType, action, httpStatus: httpStatus ?? '', message };
    if (request) Object.defineProperty(e, 'request', { value: request, enumerable: false });
    log.push(e); onProgress?.(e);
  };
  for (const item of plan.items) {
    if (item.kind === 'Error') { push(item, 'Rejected', '', item.errors.join('; ')); continue; }
    let action, body;
    if (item.kind === 'Add') { action = 'Add'; body = buildAddBody(item.patch); }
    else {
      const d = decisions.get(item.rowNumber) || 'Skip';
      if (d !== 'Overwrite') { push(item, 'Skip', '', 'Existing template kept (user chose Skip)'); continue; }
      action = 'Update';
      try { body = mergeForUpdate(await api.getTemplate(item.existingId), item.patch); }
      catch (err) { push(item, 'Update', err.status ?? '', `Could not read existing template: ${err.message}`); continue; }
    }
    const request = { method: 'PATCH', path: '/encompass/v3/settings/loan/conditions/templates', query: { action }, body: [body] };
    if (mode === 'dry-run') { push(item, action, '', `DRY RUN: would PATCH ?action=${action}${action === 'Update' ? ` id=${body.id}` : ''}`, request); continue; }
    try {
      const res = await api.manageTemplates(action, [body]);
      const ok = res.status >= 200 && res.status < 300; // live Add returns 204 (observed); doc says 200
      if (!ok) { push(item, action, res.status, summarize(res.data), request); continue; }
      let id = action === 'Update' ? body.id : idFromLocation(res.headers?.location);
      if (!id && action === 'Add') id = await resolveNewId(api, body).catch(() => null);
      push(item, action, res.status, id ? `OK id=${id}` : 'OK (new id not resolved; check by title)', request);
    } catch (err) { push(item, action, err.status ?? '', err.message, request); }
  }
  return log;
}

const GUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
/** Location observed as the collection path without an id; parse an id only if one is ever present. */
export function idFromLocation(loc) { const m = loc && String(loc).match(GUID); return m ? m[0] : null; }

/** Look the new template up by title (activeOnly=false) and require exactly one match on title + conditionType. */
export async function resolveNewId(api, body) {
  if (!api.findTemplatesByTitle) return null;
  const key = matchKey(body.title, body.conditionType);
  const hits = (await api.findTemplatesByTitle(String(body.title).trim())).filter((t) => matchKey(t.title, t.conditionType) === key);
  return hits.length === 1 ? hits[0].id : null;
}

function summarize(data) {
  if (!data) return 'Error (no body)';
  if (typeof data === 'string') return data.slice(0, 300);
  return (data.summary || data.details || data.message || JSON.stringify(data)).toString().slice(0, 300);
}
