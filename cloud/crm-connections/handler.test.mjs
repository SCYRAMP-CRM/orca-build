import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHandler, projectCrmModelSetting } from './handler.mjs'

const records = JSON.stringify([
  { id: 'alpha', organizationId: 'org-one', projectId: 'one', userIds: ['alice'], label: 'Production Claude', provider: 'Anthropic', status: 'configured', models: ['example-claude-model'], usage: { used: 12, limit: 20, unit: 'requests', secret: 'internal-only' }, secretRef: 'opaque-secret-reference' },
  { id: 'beta', organizationId: 'org-one', projectId: 'one', userIds: ['alice'], label: 'OpenAI backup', provider: 'OpenAI', status: 'rate_limited', resetAt: '2027-01-01T00:00:00Z' },
  { id: 'gamma', organizationId: 'org-two', projectId: 'one', userIds: ['alice'], label: 'Other organization', provider: 'OpenAI', status: 'configured' },
  { id: 'delta', organizationId: 'org-one', projectId: 'one', userIds: ['bob'], label: 'Other user', provider: 'OpenAI', status: 'configured' }
])

const event = (userId, projectIds, projectId, organizationId = 'org-one') => ({
  requestContext: { http: { method: 'GET' }, authorizer: { lambda: { userId, organizationId, projectIds: JSON.stringify(projectIds), crmAccess: true } } },
  queryStringParameters: { projectId }
})

test('returns only authorized project and user records without secret references', async () => {
  const result = await createHandler(() => records)(event('alice', ['one'], 'one'))
  assert.equal(result.statusCode, 200)
  assert.equal(result.headers['cache-control'], 'no-store')
  const body = JSON.parse(result.body)
  assert.deepEqual(body.connections.map(({ id }) => id), ['alpha', 'beta'])
  assert.equal(body.connections[0].status, 'configured')
  assert.equal(body.connections[0].projectId, 'one')
  assert.deepEqual(body.connections[0].models, ['example-claude-model'])
  assert.deepEqual(body.connections[0].usage, { used: 12, limit: 20, unit: 'requests' })
  assert.equal(body.connections[1].resetAt, '2027-01-01T00:00:00Z')
  assert.equal(result.body.includes('secretRef'), false)
  assert.equal(result.body.includes('opaque-secret-reference'), false)
  assert.equal(result.body.includes('internal-only'), false)
  assert.equal(result.body.includes('Other organization'), false)
})

test('fails closed when authorization or configuration is missing', async () => {
  const handle = createHandler(() => records)
  assert.equal((await handle(event('alice', ['one'], 'two'))).statusCode, 403)
  assert.deepEqual(JSON.parse((await handle(event('bob', ['one'], 'one'))).body).connections.map(({ id }) => id), ['delta'])
  assert.deepEqual(JSON.parse((await handle(event('alice', ['one'], 'one', 'org-two'))).body).connections.map(({ id }) => id), ['gamma'])
  const noOrg = event('alice', ['one'], 'one')
  delete noOrg.requestContext.authorizer.lambda.organizationId
  assert.equal((await handle(noOrg)).statusCode, 401)
  const revoked = event('alice', ['one'], 'one')
  revoked.requestContext.authorizer.lambda.crmAccess = false
  assert.equal((await handle(revoked)).statusCode, 403)
  assert.equal((await handle({ requestContext: { http: { method: 'GET' } } })).statusCode, 401)
  assert.equal((await createHandler(() => undefined)(event('alice', ['one'], 'one'))).statusCode, 503)
  assert.equal((await createHandler(() => 'invalid')(event('alice', ['one'], 'one'))).body, JSON.stringify({ code: 'unconfigured' }))
})

test('projects only CRM model fields safe for the native screen', () => {
  assert.deepEqual(projectCrmModelSetting({ modelId: 'example-claude-model', source: 'user', canSwitchModel: false, subscriptionId: 'internal-only' }), {
    modelId: 'example-claude-model', source: 'user', canSwitchModel: false
  })
  assert.equal(projectCrmModelSetting({ modelId: 'not a model', source: 'org', canSwitchModel: true }), null)
})
