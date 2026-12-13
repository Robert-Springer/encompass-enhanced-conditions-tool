import * as XLSX from 'xlsx';
import { COLUMNS, SHEET_NAME } from './columns.js';

const toCell = (k, v) => {
  if (v === undefined || v === null) return '';
  if (k === 'active') return v === true || v === 'true' ? 'TRUE' : v === false || v === 'false' ? 'FALSE' : String(v);
  return v;
};

export function templatesToRows(templates) {
  return templates.map((t) => Object.fromEntries(COLUMNS.map((c) => [c, toCell(c, t[c])])));
}

/** Build an .xlsx workbook (ArrayBuffer/Uint8Array). Dates stay ISO-8601 text to avoid Excel TZ shifts. */
export function buildWorkbook(templates, { meta } = {}) {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(templatesToRows(templates), { header: COLUMNS });
  ws['!cols'] = COLUMNS.map((c) => ({ wch: /Description/.test(c) ? 50 : c === 'title' ? 40 : 16 }));
  ws['!autofilter'] = { ref: ws['!ref'] || 'A1:N1' };
  XLSX.utils.book_append_sheet(wb, ws, SHEET_NAME);
  if (meta) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(Object.entries(meta)), 'About');
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
}

const excelDateToIso = (n) => {
  const d = XLSX.SSF.parse_date_code(n);
  return d ? new Date(Date.UTC(d.y, d.m - 1, d.d, d.H, d.M, Math.floor(d.S))).toISOString() : String(n);
};

/** Parse an uploaded workbook into raw rows with their Excel row number (header = row 1). */
export function parseWorkbook(data) {
  const wb = XLSX.read(data, { type: data instanceof ArrayBuffer || ArrayBuffer.isView(data) ? 'array' : 'buffer' });
  const ws = wb.Sheets[SHEET_NAME] || wb.Sheets[wb.SheetNames[0]];
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
  const header = (aoa[0] || []).map((h) => String(h).trim());
  const missing = COLUMNS.filter((c) => !header.includes(c));
  if (missing.length) throw new Error(`Sheet is missing columns: ${missing.join(', ')}`);
  const rows = [];
  for (let i = 1; i < aoa.length; i++) {
    const r = aoa[i];
    if (!r || r.every((v) => String(v).trim() === '')) continue;
    const obj = {};
    header.forEach((h, j) => {
      if (!COLUMNS.includes(h)) return;
      let v = r[j];
      if ((h === 'startDate' || h === 'endDate') && typeof v === 'number') v = excelDateToIso(v);
      obj[h] = v; // raw; trimming is per-field in validateRow so free text round-trips exactly
    });
    rows.push({ rowNumber: i + 1, values: obj });
  }
  return rows;
}

export function buildLogWorkbook(log) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(log, { header: ['row', 'title', 'conditionType', 'action', 'httpStatus', 'message'] }), 'Results');
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
}
export function logToCsv(log) {
  const cols = ['row', 'title', 'conditionType', 'action', 'httpStatus', 'message'];
  const esc = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [cols.join(','), ...log.map((l) => cols.map((c) => esc(l[c])).join(','))].join('\n');
}
