import { matchKey, SYSTEM_FIELDS } from './columns.js';
import { validateRow } from './rows.js';

/**
 * Build the import plan. Templates on the instance but absent from the sheet are ignored (never Remove).
 * Match key: title + conditionType, trimmed, case-insensitive.
 */
export async function buildPlan({ rows, existing, settings, api }) {
  const index = new Map();
  for (const t of existing) {
    const k = matchKey(t.title, t.conditionType);
    if (!index.has(k)) index.set(k, []);
    index.get(k).push(t);
  }
  const seen = new Map();
  const items = [];
  for (const { rowNumber, values } of rows) {
    const key = matchKey(values.title, values.conditionType);
    const item = { rowNumber, title: values.title ?? '', conditionType: values.conditionType ?? '', values, errors: [], warnings: [] };
    if (seen.has(key)) item.errors.push(`duplicate of sheet row ${seen.get(key)} (same title + conditionType)`);
    else seen.set(key, rowNumber);

    const matches = index.get(key) || [];
    let existingFull = null;
    if (matches.length > 1) item.errors.push(`${matches.length} existing templates share this title + conditionType; resolve in Encompass first`);
    else if (matches.length === 1) {
      item.existingId = matches[0].id;
      existingFull = await api.getTemplate(matches[0].id);
    }
    const v = validateRow(values, settings, { existing: existingFull });
    item.errors.push(...v.errors);
    item.warnings.push(...v.warnings);
    item.patch = v.patch;
    item.kind = item.errors.length ? 'Error' : item.existingId ? 'Match' : 'Add';
    if (item.existingId) { item.patch = dropUnchanged(existingFull, v.patch); item.changes = diff(existingFull, item.patch); }
    items.push(item);
  }
  return {
    items,
    summary: {
      rows: items.length,
      add: items.filter((i) => i.kind === 'Add').length,
      match: items.filter((i) => i.kind === 'Match').length,
      error: items.filter((i) => i.kind === 'Error').length,
      ignoredExisting: existing.length - new Set(items.filter((i) => i.existingId).map((i) => i.existingId)).size,
    },
  };
}

const canon = (k, v) => {
  if (v === undefined || v === null) return '';
  if (k === 'startDate' || k === 'endDate') { const d = new Date(v); return Number.isNaN(d.getTime()) ? String(v) : d.toISOString(); }
  if (k === 'title' || k === 'conditionType') return String(v).trim().toLowerCase();
  return String(v).replace(/\r\n/g, '\n').trim();
};
/** Keep only fields that really change, so Overwrite never rewrites equivalent text (e.g. CRLF/trailing whitespace lost in Excel). */
export function dropUnchanged(existing, patch) {
  return Object.fromEntries(Object.entries(patch).filter(([k, v]) => canon(k, existing?.[k]) !== canon(k, v)));
}

function diff(existing, patch) {
  const out = [];
  for (const [k, v] of Object.entries(patch)) {
    const cur = existing?.[k];
    out.push({ field: k, from: cur ?? '', to: v });
  }
  return out;
}

/** Merge only sheet columns into the full existing template; keep its id and every other field. */
export function mergeForUpdate(existingFull, patch) {
  const merged = { ...existingFull, ...patch, id: existingFull.id };
  for (const f of SYSTEM_FIELDS) delete merged[f];
  return merged;
}

export function buildAddBody(patch) {
  return { ...patch };
}
