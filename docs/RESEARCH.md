# Research findings (checked 2026-12-09, America/Phoenix)

## Embedding mechanism in Encompass Web
| Option | What the docs say | Fit |
|---|---|---|
| **Global Custom Tool** | Externally hosted HTTPS page in an iFrame. It can be opened from the **Apps** menu anywhere, not only inside a loan. It's registered in Admin Portal > Customization > Custom Tools. [Custom Tools](https://developer.icemortgagetechnology.com/developer-connect/docs/custom-tools) | **Recommended.** This is a settings-level admin UI, and it shouldn't need a loan open. |
| Custom Tool (loan) | Same page, but it shows as a tool inside the Loan Editor. [Custom Tools](https://developer.icemortgagetechnology.com/developer-connect/docs/custom-tools) | Loan context only. Awkward for settings. |
| Plugin | A JavaScript file uploaded in Admin Portal > Customization > Plugins. It loads at sign-in in an iFrame and reacts to loan events. [Plugins](https://developer.icemortgagetechnology.com/developer-connect/docs/plugins) | Event-driven, and no UI surface is documented. Wrong fit for an interactive grid. |
| Custom Form | Built in Input Form Builder; a loan form. [Custom Forms](https://developer.icemortgagetechnology.com/developer-connect/docs/custom-forms) | Loan context. Wrong fit. |

"Installable on different instances" therefore means **one hosted HTTPS app, registered as a Global Custom Tool on each instance**. Nothing in the docs describes a packaged or marketplace install for lender-built tools.

## Host/guest SSF and auth
- The guest loads the SSF guest library by script tag or the `@elliemae/em-ssf-guest` npm package, then calls `elli.script.getObject(...)`. [Custom Tools](https://developer.icemortgagetechnology.com/developer-connect/docs/custom-tools), [SSF](https://developer.icemortgagetechnology.com/developer-connect/docs/the-ellie-mae-scripting-framework)
- `auth.getAccessToken()` returns `{ access_token, token_type, host_name }`, and the token "represents the logged in user identity". It's available to Custom Form, Custom Tool and Plugins, on web and desktop. [Scripting Objects Reference: Auth](https://developer.icemortgagetechnology.com/developer-connect/docs/ellie-mae-scripting-objects-reference)
- **`auth.createAuthCode()` is deprecated** (23.3) and **sunsets in 27.1**. The replacement is `getAccessToken()`, which "does not require customers to have their own backend store for secrets". [Deprecation Notices](https://developer.icemortgagetechnology.com/developer-connect/docs/deprecation-notices), [26.3 release](https://developer.icemortgagetechnology.com/developer-connect/changelog/263-major-release), [25.2 release: "getAccessToken() now retrieves an access token"](https://developer.icemortgagetechnology.com/developer-connect/changelog/252-major-release)
  - **So no token exchange service is needed.** The [Authenticating…](https://developer.icemortgagetechnology.com/developer-connect/docs/authenticating-to-developer-connect-and-other-external-websites-1) page contradicts this: it still describes an auth-code-to-token exchange while calling `getAccessToken()`. That text predates 25.2. The tool follows the deprecation notice.
- `auth.getUser()` returns `isAdmin`, `personas`, `instanceId` and other fields. [Auth](https://developer.icemortgagetechnology.com/developer-connect/docs/ellie-mae-scripting-objects-reference)
- The **`http` host object** (`get/post/patch/put/delete(url, [content], headerObjOrAccessToken)`) sends calls with the host's Origin, which "is critical" when the sandbox is strict. Custom Tools use the **Standard** origin policy, so they can't call APIs that don't allow the guest origin via CORS. The tool therefore calls Developer Connect through `http`, not `fetch`. [Auth/Http objects](https://developer.icemortgagetechnology.com/developer-connect/docs/ellie-mae-scripting-objects-reference), [Custom Tools: Origin Policy](https://developer.icemortgagetechnology.com/developer-connect/docs/custom-tools)

## Hosting requirements
- The URL must be HTTPS. Remove `X-Frame-Options`. [Custom Tools](https://developer.icemortgagetechnology.com/developer-connect/docs/custom-tools)
- Don't cache or persist PII or credentials (tokens included). [Plugin Best Practices](https://developer.icemortgagetechnology.com/developer-connect/docs/plugin-best-practices)
- Any API of your own that the guest calls must allow the Encompass origins via CORS. [Plugin Best Practices: CORS](https://developer.icemortgagetechnology.com/developer-connect/docs/plugin-best-practices). This tool doesn't need a backend in embedded mode.

## Permissions / personas
- The tool runs with the logged-in user's privileges. [Custom Tools](https://developer.icemortgagetechnology.com/developer-connect/docs/custom-tools)
- The persona Web Version tab grants access to Global Custom Tools, and only Super Administrator has it by default. **Not confirmed in ICE Developer Connect docs** (seen only in a third-party write-up); verify in your own Personas settings.
- **Not documented:** which persona rights the settings condition APIs require. Observed: the dev user reads types and templates (200) but gets **403** on `GET /encompass/v3/settings/loan/conditions/set`.

## Enhanced-condition API findings
- Manage Templates uses **PATCH** (not POST) with `action=Add|Update|Remove`. The schema is a single object, the example is an array, and the only documented response is 200 with no body. Batch and partial-failure semantics aren't documented. [Manage Enhanced Condition Templates](https://developer.icemortgagetechnology.com/developer-connect/reference/manage-enhanced-condition-templates)
- The new template's id "can be retrieved from the response header when the condition is created", per the `id` field description in [Get All Enhanced Condition Templates](https://developer.icemortgagetechnology.com/developer-connect/reference/get-all-enhanced-condition-templates). The header name isn't stated. The tool logs `location` if one is present.
- Value lists: no standalone endpoints exist for category, priorTo, source or recipient. They live on each condition type as `definitions.{category,priorTo,source,recipient}Definitions[].name` ([Manage Enhanced Condition Types](https://developer.icemortgagetechnology.com/developer-connect/reference/manage-enhanced-condition-types)). On this instance they're returned only by **GET type by id**. The list call returns `id/title/active` only, as documented in [Get All Enhanced Condition Types](https://developer.icemortgagetechnology.com/developer-connect/reference/get-all-enhanced-condition-types).
- Templates can override their type's lists through `customizeTypeDefinition` plus `customDefinitions` (contract). The tool validates against those when they're set.
- Changelog: [25.4](https://developer.icemortgagetechnology.com/developer-connect/changelog/254-major-release) added the missing `assignedTo` to the Manage Templates contract. Nothing in the 24.1–26.3 changelogs deprecates or changes the template or type endpoints.

## Observed behaviour that contradicts or extends the docs (lender test instance, read-only GETs)
1. **`start` is a 0-based offset.** `start=1` skips the first record, although the doc says "default is 1". The tool pages by offset and de-duplicates by id.
2. **If `activeOnly` is omitted, only active records come back** (templates and types). The doc doesn't give a default. The tool always sends `activeOnly=false`. Otherwise an inactive template would fail to match and get re-added as a duplicate.
3. **`view=full` on the types list returns `[]`** (HTTP 200). `detail` and `summary` return all types.
4. The templates **list omits** `source`, `recipient`, dates and `assignedTo`, even with `view=full`. **GET by id** includes them, so export reads each template individually.
5. `active` comes back as a boolean, while the contract types it as a string.
6. The response carries an `x-total-count` header, which isn't documented.
7. Free-text descriptions come back with a trailing `\r\n`.

## First live write (approved, 2026-12-09, lender test instance)
`PATCH /encompass/v3/settings/loan/conditions/templates?action=Add` with a one-element **array** body (synthetic, inactive "ZZ TEST - Synthetic Condition (delete me)"):
- Response: **HTTP 204 No Content**, empty body. The doc lists only 200.
- `Location: /v3/settings/loan/conditions/templates` is the collection path with **no id**, and the path has no `/encompass` prefix. `access-control-expose-headers` includes `Location`.
- **The array body was accepted.**
- The new id (a GUID) was resolved through the doc-listed `title` filter on Get All (`activeOnly=false`), which returned exactly 1 match.
- Every sent field was stored exactly as sent. The server added `customizeTypeDefinition:false`, `allowDuplicate:false`, `connectSettings.documentOption:"MatchConditionName"`, and `created*/lastModified*`. It did **not** add `printDefinitions`, `source`, `recipient`, `assignedTo`, `owner` or dates (they stay absent).
- `access-control-allow-origin: *` on the API response. That's only an observation; CORS for guest-origin fetch isn't documented, so the tool still uses the SSF `http` object.

## Still unconfirmed (needs a host or an approved write)
- What the SSF `http.*` promise resolves to (body only, or status plus body) and the error shape. The tool handles both.
- How long a `getAccessToken()` token lives and whether it refreshes. The tool asks for a fresh token on each call.
- Whether `elli.script.connect()` is needed for web Custom Tools. It's documented only for desktop plugin events. The tool calls it if it exists.
- Update response, error payload format, required fields for Add, server-side validation of list values (Add success path now observed; see above).
