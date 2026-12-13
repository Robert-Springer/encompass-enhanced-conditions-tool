# Verified API behavior

Each entry lists the behavior, the doc it's checked against, the date checked and the instance tested. Before reusing anything older than 30 days, recheck it against the changelog: https://developer.icemortgagetechnology.com/developer-connect/changelog

| Behavior observed | Doc says | Doc URL | Checked | Instance |
|---|---|---|---|---|
| Templates write is PATCH `/encompass/v3/settings/loan/conditions/templates?action=Add\|Update\|Remove` | PATCH | https://developer.icemortgagetechnology.com/developer-connect/reference/manage-enhanced-condition-templates | 2026-12-09 | Lender test instance (ID withheld) |
| Add returns 204 No Content with an empty body | 200 only | same | 2026-12-09 | Lender test instance (ID withheld) |
| Add response has no id header. `Location` is the collection path without `/encompass`. Find the new id by GET on title + type | "id in response header" (name not given) | same | 2026-12-09 | Lender test instance (ID withheld) |
| Array body accepted for Add | Schema shows a single object; example shows an array | same | 2026-12-09 | Lender test instance (ID withheld) |
| Server defaults on Add: allowDuplicate=false, customizeTypeDefinition=false, connectSettings.documentOption=MatchConditionName | Not documented | same | 2026-12-09 | Lender test instance (ID withheld) |
| Templates list `start` is a 0-based offset | Default is 1 | https://developer.icemortgagetechnology.com/developer-connect/reference/get-all-enhanced-condition-templates | 2026-12-09 | Lender test instance (ID withheld) |
| Omitting `activeOnly` returns active templates only. Send `activeOnly=false` | Not documented | same | 2026-12-09 | Lender test instance (ID withheld) |
| Templates list omits source, recipient, dates and assignedTo, even with view=full. Read each template by id | Not documented | same | 2026-12-09 | Lender test instance (ID withheld) |
| Types list with view=full returns an empty list. Value lists come from GET types/{id} | Not documented | https://developer.icemortgagetechnology.com/developer-connect/reference/get-an-enhanced-condition-type | 2026-12-09 | Lender test instance (ID withheld) |
| `active` is returned as a boolean | string | manage-enhanced-condition-templates | 2026-12-09 | Lender test instance (ID withheld) |
| GET `.../conditions/set` returns 403 for the test user | Not documented | https://developer.icemortgagetechnology.com/developer-connect/reference/loan-enhanced-conditions | 2026-12-09 | Lender test instance (ID withheld) |
| SSF `createAuthCode` deprecated in 23.3, removed in 27.1. Use `auth.getAccessToken()` | Docs conflict | https://developer.icemortgagetechnology.com/developer-connect/docs/deprecation-notices | 2026-12-09 | not tested (embedded mode untested) |

## Open items
- If you run a live Add test, it leaves the inactive synthetic template "ZZ TEST - Synthetic Condition (delete me)" (or whatever you named it). Delete it in the Encompass UI afterward.
