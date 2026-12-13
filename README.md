# Enhanced Condition Templates: Export / Import (Encompass Web)

An admin tool that exports every enhanced condition template to `.xlsx` and imports an edited sheet back. Matching rows go to a preview with Overwrite or Skip on each row plus an "apply to all" control. Rows with no match are added. The tool never sends `Remove`. Every row is validated against the instance's own condition-type option lists before anything is written. The results log can be downloaded as CSV or XLSX.

The core runs in two modes from the same code (`src/core/*`):

| Mode | Auth | Transport | Status |
|---|---|---|---|
| **Standalone dev** | Password grant, server-side (`src/auth/passwordGrant.js`) | `fetch` through a local dev proxy (`server.js`). The browser never sees the token. | Tested read-only on a lender test instance. **Not served by GitHub Pages**: needs Node and `server.js` locally. |
| **Embedded** (Encompass Web Global Custom Tool) | SSF `auth.getAccessToken()` | SSF host `http` object (`src/auth/ssfHost.js`) | **Scaffolded, untested.** It needs a live Encompass Web host. This is the only part GitHub Pages serves (`site/`). |

Writes have three modes: **dry-run** (the default; no write request goes out), **mock** (writes go to an in-memory copy), and **live**. Live is off unless you pass `allowWrites:true`. The CLI also needs `--approved` plus `ENCOMPASS_ALLOW_WRITES=1`, and the dev proxy refuses anything except GET unless `ENCOMPASS_ALLOW_WRITES=1` is set.

## Run

```bash
npm install
npm test                                   # 9 unit tests, mock transport, synthetic data
npm run cli -- settings                    # option-list counts per condition type (read-only)
npm run cli -- export                      # -> exports/enhanced-condition-templates-<instance>-<date>.xlsx (git-ignored)
npm run cli -- plan   --in exports/x.xlsx  # validation + match preview (read-only)
npm run cli -- import --in exports/x.xlsx --mode dry-run --overwrite-rows 2,5 --show-bodies
npm run dev                                # UI at http://127.0.0.1:8787 (GET-only proxy)
```
Env vars: `ENCOMPASS_USERNAME`, `ENCOMPASS_PASSWORD`, `ENCOMPASS_CLIENT_ID`, `ENCOMPASS_CLIENT_SECRET`, plus `ENCOMPASS_INSTANCE_ID` (required; e.g. `YOUR_INSTANCE_ID`). Set them in your shell or secret manager, never in a committed file. The tool never prints, logs or writes secrets or tokens.

## Sheet contract
Columns, in order: `title, conditionType, internalId, internalDescription, externalId, externalDescription, category, priorTo, daysToReceive, source, recipient, active, startDate, endDate`. Sheet name: `Templates`. Field names come from the EnhancedConditionTemplateContract ([Manage Enhanced Condition Templates](https://developer.icemortgagetechnology.com/developer-connect/reference/manage-enhanced-condition-templates)).

- **Match key:** `title` + `conditionType`, trimmed and case-insensitive.
- **On Overwrite:** the tool GETs the full template, keeps only the sheet fields that actually changed, merges them in, and sends `Update` with the existing `id`. Every other field is preserved (`owner`, `printDefinitions`, `allowDuplicate`, `assignedTo`, `connectSettings`, `customDefinitions`, …). `created*` and `lastModified*` are stripped; the docs mark `lastModified*` as RetrieveOnly.
- **Blank cell on Overwrite:** keeps the existing value. Clearing a field through the sheet isn't supported, by design.
- **Free text:** kept verbatim. Differences that are only CRLF or trailing whitespace don't count as changes, because Excel drops the trailing `\r\n` that the API returns.
- **Validation:** `conditionType` must be a type on the instance. `category`, `priorTo`, `source` and `recipient` must be on that type's `definitions.*Definitions`, or on the template's `customDefinitions` when `customizeTypeDefinition` is true. `internalId` and `externalId` must be alphanumeric (per the contract description). `daysToReceive` must be an integer ≥ 0, `active` must be TRUE or FALSE, and dates must be valid ISO dates. Duplicate keys within the sheet, or more than one existing template with the same key, are rejected.

## Endpoints used (all doc-confirmed)
| Call | Doc |
|---|---|
| `GET /encompass/v3/settings/loan/conditions/templates?context=Settings&activeOnly=false&start&limit` | [Get All Enhanced Condition Templates](https://developer.icemortgagetechnology.com/developer-connect/reference/get-all-enhanced-condition-templates) |
| `GET /encompass/v3/settings/loan/conditions/templates/{templateId}?view=full` | [Get an Enhanced Condition Template](https://developer.icemortgagetechnology.com/developer-connect/reference/get-an-enhanced-condition-template) |
| `GET /encompass/v3/settings/loan/conditions/types?context=Settings&activeOnly=false` | [Get All Enhanced Condition Types](https://developer.icemortgagetechnology.com/developer-connect/reference/get-all-enhanced-condition-types) |
| `GET /encompass/v3/settings/loan/conditions/types/{typeId}` (returns `definitions`) | [Get an Enhanced Condition Type](https://developer.icemortgagetechnology.com/developer-connect/reference/get-an-enhanced-condition-type); `definitions` shape from [Manage Enhanced Condition Types](https://developer.icemortgagetechnology.com/developer-connect/reference/manage-enhanced-condition-types) |
| **`PATCH`** `/encompass/v3/settings/loan/conditions/templates?action=Add\|Update` with a JSON array body | [Manage Enhanced Condition Templates](https://developer.icemortgagetechnology.com/developer-connect/reference/manage-enhanced-condition-templates) |

The OpenAPI for Manage Enhanced Condition Templates declares **PATCH**, not POST. Its schema `$ref` is a single object, but the request example is an **array**. The tool sends a one-element array per row so that every row gets its own HTTP status. The docs say nothing about batch or partial-failure semantics. **Observed on the first approved Add (2026-12-09):** the array was accepted and the server returned **204** with an empty body and an id-less `Location`. The tool therefore resolves the new id with `GET …/templates?title=…&activeOnly=false`, filtered on title + conditionType, and logs `OK id=<guid>`.

## Install per Encompass Web instance (Global Custom Tool)
1. **Host the UI** (the static `site/` folder from `npm run build:site`: `index.html`, `styles.css`, `assets/app.bundle.js`) on an HTTPS URL, e.g. GitHub Pages (see below). Don't send any `X-Frame-Options` header. ([Custom Tools: Requirements](https://developer.icemortgagetechnology.com/developer-connect/docs/custom-tools)). The page loads the SSF guest library from `https://cdn.elliemae.io/elliemae/core/ssf/1.0/elli.ssf.guest-with-polyfill.js` (use the UAT CDN URL for UAT). The doc's example URL contains a stray space ("gue st"); the corrected URL returns HTTP 200.
2. In the **Encompass Admin Portal**, go to Customization, then Custom Tools, then New Custom Tool. Set Tool Type to **Global Custom Tool**, enter the HTTPS URL and an icon URL (≤28×28 px), and save. The Device Type is fixed to Desktop/Tablet. ([Custom Tools: To Add a Global Custom Tool](https://developer.icemortgagetechnology.com/developer-connect/docs/custom-tools))
3. **Persona access.** Under Encompass > Settings > Company/User Setup > Personas, open the **Web Version** tab and select the tool under Global Custom Tools. By default only Super Administrator has access. *Not confirmed in ICE Developer Connect docs; verify in your Personas settings.*
4. Users open the tool from the **Apps** menu. It runs with the logged-in user's privileges ([Custom Tools: Security Context](https://developer.icemortgagetechnology.com/developer-connect/docs/custom-tools)). The UI blocks itself when `auth.getUser().isAdmin` is false ([Scripting Objects: Auth](https://developer.icemortgagetechnology.com/developer-connect/docs/ellie-mae-scripting-objects-reference)).
5. One hosted URL serves every instance. Nothing is configured per instance besides steps 2 and 3, because the token and `host_name` come from the host session.

See `docs/RESEARCH.md` for findings, citations and doc gaps.

## GitHub Pages hosting (static, embedded mode only)
- Pages serves only the committed **`site/`** folder (deployed by `.github/workflows/pages.yml`, no build step, no secrets). Entry point: `site/index.html` -> `https://<user>.github.io/<repo>/`. All asset paths are relative, so the repo sub-path works.
- The page has **no server dependency** in embedded mode: it loads the SSF guest library from `cdn.elliemae.io`, gets the token from `auth.getAccessToken()` and calls Developer Connect through the host `http` object. It stores no credentials.
- Opened directly (outside Encompass), the page shows "Open this tool from Encompass Web" and disables its controls. It calls no API.
- GitHub Pages sends no `X-Frame-Options` header; the Custom Tools doc requires none for iFrame hosting ([Custom Tools: Requirements](https://developer.icemortgagetechnology.com/developer-connect/docs/custom-tools)).
- **Not served by Pages:** the CLI (`src/cli/`), the standalone dev server and proxy (`server.js`, `src/auth/passwordGrant.js`). They run locally with env-var credentials.
- After changing `web/` or `src/core/`, run `npm run build:site` and commit `site/`.
- UAT instances need the UAT SSF CDN URL in `web/index.html` (see the Custom Tools doc).
