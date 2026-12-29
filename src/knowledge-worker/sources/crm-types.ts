// The record types of the CRM the tree is made from, in the order they are read: the company first, then projects, services and
// people, then money, then work and texts, then files. Meters, keys, sign-ins and message traffic are never read.
export const CRM_TYPES = [
  'organizations',
  'companies',
  'branches',
  'departments',
  'teams',
  'users',
  'services',
  'service_teams',
  'service_team_pillars',
  'service_team_members',
  'service_pillar_people',
  'projects',
  'project_services',
  'project_groups',
  'project_group_members',
  'codebases',
  'marketing_projects',
  'contacts',
  'service_clients',
  'vendors',
  'service_requests',
  'transactions',
  'recurring_transactions',
  'invoices',
  'invoice_builders',
  'ledger_categories',
  'ledger_entries',
  'bank_statements',
  'leads',
  'goals',
  'tasks',
  'notes',
  'questions',
  'sops',
  'sop_nodes',
  'scopes_of_work',
  'knowledge_bank_groups',
  'knowledge_bank_entries',
  'wiki_pages',
  'file_groups',
  'files'
] as const

/** Columns that are never asked for: secrets, sign-ins, bank and identity numbers, and links to file bodies. */
export const NEVER_READ =
  /pass|secret|token|cipher|hash|salt|credential|creds|env_content|account_number|ifsc|pan_n|company_pan|cvv|otp|session|raw|file_key|file_url|ip_address/i

/** How to reach a person is in the CRM and stays there: no telephone number and no e-mail address is ever asked for. */
export const CONTACT_FIELD = /phone|mobile|whats_?app|e_?mail|telegram|fax/i
/** Where a person lives is not asked for either; a project's own address is. */
export const HOME_FIELD =
  /address|street|pin_?code|zip|postal|latitude|longitude|location|landmark|birth|dob|gender/i
export const PERSON_TYPES = new Set([
  'users',
  'contacts',
  'leads',
  'vendors',
  'service_clients',
  'service_requests'
])

/** Large texts that are linked, not copied (the CRM's own wiki and Knowledge Bank stay where they are). */
export const LINK_ONLY: Record<string, string[]> = {
  wiki_pages: ['content'],
  knowledge_bank_entries: ['answer_md']
}
