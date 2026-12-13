// Sheet contract. Order is fixed. Field names are the EnhancedConditionTemplateContract attributes:
// https://developer.icemortgagetechnology.com/developer-connect/reference/manage-enhanced-condition-templates
export const COLUMNS = [
  'title', 'conditionType', 'internalId', 'internalDescription', 'externalId', 'externalDescription',
  'category', 'priorTo', 'daysToReceive', 'source', 'recipient', 'active', 'startDate', 'endDate',
];
export const SHEET_NAME = 'Templates';
// Fields validated against the condition type's option lists (type.definitions.*Definitions).
export const LIST_FIELDS = { category: 'categoryDefinitions', priorTo: 'priorToDefinitions', source: 'sourceDefinitions', recipient: 'recipientDefinitions' };
// Docs mark these RetrieveOnly (lastModified*) or they are system-stamped (created*); stripped before Update.
export const SYSTEM_FIELDS = ['createdDate', 'createdBy', 'lastModifiedDate', 'lastModifiedBy'];

export const norm = (s) => String(s ?? '').trim().toLowerCase();
export const matchKey = (title, conditionType) => `${norm(title)}\u0000${norm(conditionType)}`;
