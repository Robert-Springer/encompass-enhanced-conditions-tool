/**
 * Export every template with full detail. The list call (context=Settings) does not return source, recipient,
 * startDate/endDate or assignedTo on this instance even with view=full (observed 2026-12-09), while the
 * single-template GET does, so each template is read by id. Doc for both GETs: see api.js.
 */
export async function exportTemplates(api, { onProgress } = {}) {
  const list = await api.listTemplates({ view: 'full' });
  const out = [];
  for (const [i, t] of list.entries()) { out.push(await api.getTemplate(t.id)); onProgress?.(i + 1, list.length); }
  return out;
}
