import {
  createApi, readOnly, fetchTransport, mockTransport, loadSettings, exportTemplates, buildWorkbook, parseWorkbook,
  buildPlan, executePlan, buildLogWorkbook, logToCsv,
} from '../src/core/index.js';
import { isEmbedded, connectHost, ssfTransport } from '../src/auth/ssfHost.js';

const $ = (s) => document.querySelector(s);
const state = { api: null, writeApi: null, plan: null, log: null, ctx: {} };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const status = (msg, cls = '') => { const el = $('#status'); el.textContent = msg; el.className = `status ${cls}`; };
const download = (bytes, name, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

async function init() {
  try {
    if (isEmbedded()) {
      const host = await connectHost();
      state.ctx = { mode: 'Embedded (SSF host auth)', instanceId: host.user?.instanceId, user: host.user?.id, isAdmin: host.user?.isAdmin, liveWrites: true };
      state.transport = ssfTransport(host);
    } else {
      // Standalone dev mode needs server.js (/config + /proxy). On a static host (GitHub Pages) there is no /config,
      // so outside Encompass Web the page stops here and does nothing. It holds no credentials and calls no API.
      const cfg = await fetch('/config').then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (!cfg) {
        $('#ctx').textContent = 'Not connected';
        document.querySelectorAll('button, input').forEach((el) => { el.disabled = true; });
        status('Open this tool from Encompass Web (Apps menu) after an admin registers it as a Global Custom Tool. Outside Encompass it does nothing.', 'warn');
        return;
      }
      state.ctx = { mode: 'Standalone dev (server-side password grant)', instanceId: cfg.instanceId, user: 'dev proxy', isAdmin: null, liveWrites: cfg.allowWrites };
      state.transport = fetchTransport({ apiHost: location.origin, getToken: async () => 'proxy', fetchImpl: (url, init) => fetch(String(url).replace(location.origin, location.origin + '/proxy'), init) });
    }
    state.api = createApi(readOnly(state.transport));
    $('#ctx').innerHTML = `<b>${esc(state.ctx.mode)}</b> · Instance <code>${esc(state.ctx.instanceId)}</code> · User ${esc(state.ctx.user)}`;
    if (state.ctx.isAdmin === false) { status('This tool is limited to Encompass administrators (auth.getUser().isAdmin is false).', 'err'); return; }
    $('#opt-live').disabled = !state.ctx.liveWrites;
    $('#opt-live-label').title = state.ctx.liveWrites ? '' : 'Live writes are disabled on this server (prototype).';
    status('Ready.');
  } catch (e) { status(`Init failed: ${e.message}`, 'err'); }
}

$('#btn-export').onclick = async () => {
  try {
    status('Reading templates…');
    const templates = await exportTemplates(state.api, { onProgress: (i, n) => status(`Reading template ${i}/${n}…`) });
    const bytes = buildWorkbook(templates, { meta: { instanceId: state.ctx.instanceId, exportedAt: new Date().toISOString(), count: templates.length } });
    download(bytes, `enhanced-condition-templates-${state.ctx.instanceId}-${new Date().toLocaleDateString('en-CA')}.xlsx`, XLSX_MIME);
    status(`Exported ${templates.length} templates.`, 'ok');
  } catch (e) { status(`Export failed: ${e.message}`, 'err'); }
};

$('#file').onchange = async (ev) => {
  const f = ev.target.files[0]; if (!f) return;
  try {
    status('Validating against instance settings…');
    const rows = parseWorkbook(await f.arrayBuffer());
    const [settings, existing] = await Promise.all([loadSettings(state.api), state.api.listTemplates()]);
    state.existing = existing;
    state.plan = await buildPlan({ rows, existing, settings, api: state.api });
    renderPlan();
    const s = state.plan.summary;
    status(`${s.rows} rows: ${s.add} Add, ${s.match} already exist, ${s.error} with errors. ${s.ignoredExisting} templates not in the sheet are ignored.`, s.error ? 'warn' : 'ok');
  } catch (e) { status(`Could not read file: ${e.message}`, 'err'); }
};

function renderPlan() {
  const items = state.plan.items;
  $('#preview').hidden = false; $('#results').hidden = true;
  $('#plan-body').innerHTML = items.map((i) => {
    const decision = i.kind === 'Match'
      ? `<label><input type="radio" name="d${i.rowNumber}" value="Overwrite"> Overwrite</label> <label><input type="radio" name="d${i.rowNumber}" value="Skip" checked> Skip</label>`
      : i.kind === 'Add' ? '<span class="pill add">Add</span>' : '<span class="pill err">Will not import</span>';
    const detail = i.kind === 'Error' ? i.errors.map(esc).join('<br>')
      : i.kind === 'Match' ? (i.changes.length ? i.changes.map((c) => `<b>${esc(c.field)}</b>: ${esc(c.from)} → ${esc(c.to)}`).join('<br>') : '<i>No changes vs. instance</i>')
      : 'New template';
    return `<tr class="${i.kind.toLowerCase()}"><td>${i.rowNumber}</td><td>${esc(i.title)}</td><td>${esc(i.conditionType)}</td><td>${i.kind === 'Match' ? 'Exists' : i.kind}</td><td>${decision}</td><td class="detail">${detail}${i.warnings.length ? `<br><span class="warn">${i.warnings.map(esc).join('<br>')}</span>` : ''}</td></tr>`;
  }).join('');
}

$('#all-overwrite').onclick = () => document.querySelectorAll('input[value="Overwrite"]').forEach((r) => { r.checked = true; });
$('#all-skip').onclick = () => document.querySelectorAll('input[value="Skip"]').forEach((r) => { r.checked = true; });

$('#btn-run').onclick = async () => {
  const mode = document.querySelector('input[name="mode"]:checked').value;
  const decisions = new Map(state.plan.items.filter((i) => i.kind === 'Match').map((i) => [i.rowNumber, document.querySelector(`input[name="d${i.rowNumber}"]:checked`).value]));
  const writes = state.plan.items.filter((i) => i.kind === 'Add').length + [...decisions.values()].filter((d) => d === 'Overwrite').length;
  if (mode === 'live' && !confirm(`Send ${writes} write request(s) to instance ${state.ctx.instanceId}? This cannot be undone from this tool.`)) return;
  let api = state.api;
  if (mode === 'mock') { // reads stay live (read-only); writes go to an in-memory copy of the instance's templates
    const mock = createApi(mockTransport({ templates: state.existing }));
    api = { ...state.api, manageTemplates: mock.manageTemplates, findTemplatesByTitle: mock.findTemplatesByTitle };
  } else if (mode === 'live') api = createApi(state.transport);
  try {
    status(`Running (${mode})…`);
    state.log = await executePlan(state.plan, { api, decisions, mode, allowWrites: mode === 'live' });
    renderLog(mode);
    status(`Done (${mode}). ${state.log.length} rows logged.`, 'ok');
  } catch (e) { status(`Import failed: ${e.message}`, 'err'); }
};

function renderLog(mode) {
  $('#results').hidden = false;
  $('#results-mode').textContent = mode;
  $('#log-body').innerHTML = state.log.map((l) => `<tr class="a-${l.action.toLowerCase()}"><td>${l.row}</td><td>${esc(l.title)}</td><td>${esc(l.action)}</td><td>${esc(l.httpStatus)}</td><td>${esc(l.message)}</td></tr>`).join('');
}
$('#dl-csv').onclick = () => download(logToCsv(state.log), `import-log-${Date.now()}.csv`, 'text/csv');
$('#dl-xlsx').onclick = () => download(buildLogWorkbook(state.log), `import-log-${Date.now()}.xlsx`, XLSX_MIME);

init();
