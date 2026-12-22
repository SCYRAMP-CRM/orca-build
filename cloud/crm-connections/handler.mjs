const ID = /^[a-zA-Z0-9_-]{1,80}$/
const STATUSES = new Set(['configured', 'rate_limited', 'quota_exhausted', 'unavailable'])
const PROVIDERS = new Set(['Anthropic', 'OpenAI'])
const ERROR_CODES = new Set(['auth_required', 'provider_unavailable', 'quota_exhausted', 'rate_limited'])
const MODEL_ID = /^[a-zA-Z0-9._:/-]{1,100}$/

function response(statusCode, code, connections) {
  return {
    statusCode,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    body: JSON.stringify(connections ? { connections } : { code })
  }
}

function validId(value) {
  return typeof value === 'string' && ID.test(value)
}

function authorizedIdentity(event) {
  const context = event?.requestContext?.authorizer?.lambda
  if (!validId(context?.userId) || !validId(context?.organizationId) || typeof context?.projectIds !== 'string') return { status: 401 }
  if (context.crmAccess !== true) return { status: 403 }
  try {
    const projectIds = JSON.parse(context.projectIds)
    if (!Array.isArray(projectIds) || !projectIds.every(validId)) return { status: 401 }
    return { status: 200, userId: context.userId, organizationId: context.organizationId, projectIds }
  } catch {
    return { status: 401 }
  }
}

function connectionConfig(value) {
  if (!Array.isArray(value) || value.length > 1000) return null
  const ids = new Set()
  const connections = []
  for (const entry of value) {
    if (!entry || !validId(entry.id) || ids.has(entry.id) || !validId(entry.organizationId) || !validId(entry.projectId)) return null
    if (!Array.isArray(entry.userIds) || !entry.userIds.every(validId)) return null
    if (typeof entry.label !== 'string' || entry.label.length < 1 || entry.label.length > 80) return null
    if (!PROVIDERS.has(entry.provider) || !STATUSES.has(entry.status)) return null
    if (entry.usage !== undefined && (
      !entry.usage ||
      !Number.isSafeInteger(entry.usage.used) || entry.usage.used < 0 ||
      !Number.isSafeInteger(entry.usage.limit) || entry.usage.limit < 0 ||
      !['requests', 'tokens'].includes(entry.usage.unit)
    )) return null
    if (entry.resetAt !== undefined && (typeof entry.resetAt !== 'string' || Number.isNaN(Date.parse(entry.resetAt)))) return null
    if (entry.errorCode !== undefined && !ERROR_CODES.has(entry.errorCode)) return null
    if (entry.models !== undefined && (!Array.isArray(entry.models) || entry.models.length > 20 || !entry.models.every((model) => typeof model === 'string' && MODEL_ID.test(model)))) return null
    ids.add(entry.id)
    connections.push(entry)
  }
  return connections
}

export function createHandler(readConfig = () => process.env.CRM_CONNECTIONS_CONFIG) {
  return async (event) => {
    if (event?.requestContext?.http?.method !== 'GET') return response(405, 'method_not_allowed')
    const identity = authorizedIdentity(event)
    if (identity.status !== 200) return response(identity.status, identity.status === 401 ? 'unauthorized' : 'forbidden')
    const projectId = event?.queryStringParameters?.projectId
    if (!validId(projectId)) return response(400, 'invalid_project')
    if (!identity.projectIds.includes(projectId)) return response(403, 'forbidden')

    let config
    try {
      const text = readConfig()
      config = text ? connectionConfig(JSON.parse(text)) : null
    } catch {
      config = null
    }
    if (!config) return response(503, 'unconfigured')

    const connections = config
      .filter((entry) => entry.organizationId === identity.organizationId && entry.projectId === projectId && entry.userIds.includes(identity.userId))
      .map(({ id, projectId: connectionProjectId, label, provider, status, models, usage, resetAt, errorCode }) => ({
        id,
        projectId: connectionProjectId,
        label,
        provider,
        status,
        ...(models === undefined ? {} : { models: [...models] }),
        ...(usage === undefined ? {} : { usage: { used: usage.used, limit: usage.limit, unit: usage.unit } }),
        ...(resetAt === undefined ? {} : { resetAt }),
        ...(errorCode === undefined ? {} : { errorCode })
      }))
    return response(200, undefined, connections)
  }
}

export const handler = createHandler()

export function projectCrmModelSetting(input) {
  if (!input || typeof input.modelId !== 'string' || !MODEL_ID.test(input.modelId)) return null
  if (!['user', 'org', 'builtin'].includes(input.source) || typeof input.canSwitchModel !== 'boolean') return null
  return { modelId: input.modelId, source: input.source, canSwitchModel: input.canSwitchModel }
}
