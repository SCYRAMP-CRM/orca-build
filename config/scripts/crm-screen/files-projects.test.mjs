import assert from 'node:assert/strict'
import { test } from 'vitest'
import { decideEdit, openToEveryMember } from './files-projects.mjs'

const ORG = 'org1'
const closed = {
  id: 'p',
  visibility: 'private',
  scopeLevel: 'company',
  scopeId: 'c1',
  managerId: 'boss'
}
const openScope = { ...closed, scopeLevel: 'organization', scopeId: null }
const openPublic = { ...closed, visibility: 'public' }
const staff = { role: 'staff', userId: 'u1' }
const listed = { canOpen: true, canEditFiles: false }
const nobody = { isFullAccess: false, canUpdate: false }
const may = (over) =>
  decideEdit({ me: staff, grant: nobody, project: closed, listed, organizationId: ORG, ...over })

test('Every admin or staff member may change files of a project open to the whole organisation', () => {
  assert.equal(openToEveryMember(openScope, ORG), true)
  assert.equal(openToEveryMember(openPublic, ORG), true)
  assert.equal(openToEveryMember(closed, ORG), false)
  assert.equal(may({ project: openScope }), true)
  assert.equal(may({ project: openPublic }), true)
  assert.equal(may({ project: openPublic, me: { role: 'admin', userId: 'a' } }), true)
  // a scope that names another organisation is not "everyone here"
  assert.equal(may({ project: { ...openScope, scopeId: 'other-org' } }), false)
})

test('A closed project is refused unless the person has a right of their own', () => {
  assert.equal(may({}), false)
  assert.equal(may({ listed: { canOpen: true, canEditFiles: true } }), true)
  assert.equal(may({ grant: { ...nobody, isFullAccess: true } }), true)
  assert.equal(may({ me: { role: 'staff', userId: 'boss' } }), true)
  assert.equal(may({ grant: { canUpdate: true, scopeLevel: 'company', scopeId: 'c1' } }), true)
  assert.equal(may({ grant: { canUpdate: true, scopeLevel: 'company', scopeId: 'c2' } }), false)
  assert.equal(may({ grant: { canUpdate: true, scopeLevel: 'organization' } }), true)
  assert.equal(
    may({ grant: { canUpdate: false, canRead: true, scopeLevel: 'company', scopeId: 'c1' } }),
    false
  )
})

test('A view-only share changes nothing in a closed project, and a client seat or advertiser never changes anything', () => {
  assert.equal(may({ listed: { canOpen: true, canEditFiles: false } }), false)
  for (const me of [
    { role: 'client', userId: 'u1' },
    { userId: 'u1' },
    null,
    { role: 'advertiser' },
    { role: 'owner' }
  ]) {
    for (const project of [openScope, openPublic, closed]) {
      assert.equal(
        may({
          me,
          project,
          listed: { canOpen: true, canEditFiles: true },
          grant: { isFullAccess: true }
        }),
        false
      )
    }
  }
  assert.equal(may({ project: openPublic, listed: { canOpen: false, canEditFiles: true } }), false)
})
