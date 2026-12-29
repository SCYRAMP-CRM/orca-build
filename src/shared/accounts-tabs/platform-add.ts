import { checkPlatformEdit, type PlatformEditInput, type Checked } from './platform-edit'
import { checkDescription, DESCRIPTION_LIMITS } from './account-description'
import { fieldRefusal, passwordRepeatedIn, PASSWORD_REPEATED_WORDS } from './platform-password'

/** The platforms offered in the Add form. "Other" lets the person name one (the text is the platform's name). */
export const PLATFORM_CHOICES = [
  'Vercel',
  'Supabase',
  'GitHub',
  'AWS',
  'Oracle Cloud',
  'Other'
] as const

export const PLATFORM_ADD_LIMITS = {
  contactName: 200,
  note: DESCRIPTION_LIMITS.platform,
  codebases: 50
} as const

export interface PlatformAddInput extends PlatformEditInput {
  contactName: string | null
  note: string | null
  /** The ids of the codebases it is connected to (the owner's own codebases). */
  codebases: string[]
}

const UUID = /^[0-9a-f-]{36}$/i

export function checkPlatformAdd(raw: unknown): Checked<PlatformAddInput> {
  const base = checkPlatformEdit(raw)
  if (!base.ok) return base
  const r = raw as Record<string, unknown>
  const contact = typeof r.contactName === 'string' ? r.contactName.trim() : ''
  if (contact.length > PLATFORM_ADD_LIMITS.contactName)
    return {
      ok: false,
      message: `The contact name is longer than ${PLATFORM_ADD_LIMITS.contactName} characters.`
    }
  const contactRefused = fieldRefusal('contact name', contact)
  if (contactRefused !== null) return { ok: false, message: contactRefused }
  const note = checkDescription(r.note, PLATFORM_ADD_LIMITS.note, 'description')
  if (!note.ok) return note
  if (
    base.value.password !== null &&
    passwordRepeatedIn(base.value.password, [contact, note.value])
  )
    return { ok: false, message: PASSWORD_REPEATED_WORDS }
  if (r.codebases !== undefined && !Array.isArray(r.codebases))
    return { ok: false, message: 'The codebases are a list of codebase ids.' }
  const codebases = Array.isArray(r.codebases) ? r.codebases : []
  if (codebases.length > PLATFORM_ADD_LIMITS.codebases)
    return { ok: false, message: `At most ${PLATFORM_ADD_LIMITS.codebases} codebases.` }
  const ids: string[] = []
  for (const c of codebases) {
    if (typeof c !== 'string' || !UUID.test(c))
      return { ok: false, message: 'A codebase id is not valid.' }
    if (!ids.includes(c)) ids.push(c)
  }
  return {
    ok: true,
    value: { ...base.value, contactName: contact || null, note: note.value, codebases: ids }
  }
}
