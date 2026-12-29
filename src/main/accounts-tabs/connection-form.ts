// What the owner types on the connection form, checked before anything is tried. A message names the field and never repeats a value.
import type { ConnectionForm } from '../../shared/accounts-page/accounts-connection-types'
import { invalid } from '../accounts-projects/errors'
import { PERSON } from './db-source'
import { parseKey } from './crypto-v1'

const HOST = /^[A-Za-z0-9.-]{1,253}$|^[0-9A-Fa-f:]{2,45}$/

export function validate(raw: unknown): ConnectionForm {
  const form = raw as Partial<ConnectionForm> | null
  if (!form || typeof form !== 'object') {
    throw invalid('Fill in the form.')
  }
  const text = (value: unknown, field: string, max: number): string => {
    if (
      typeof value !== 'string' ||
      value.length < 1 ||
      value.length > max ||
      [...value].some((c) => c.charCodeAt(0) < 32)
    ) {
      throw invalid('This field is needed.', field)
    }
    return value
  }
  const host = text(form.host, 'host', 253).trim()
  if (!HOST.test(host)) {
    throw invalid(
      'The address looks wrong. Use the name or number only, without http:// or a port.',
      'host'
    )
  }
  const port = Number(form.port)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw invalid('The port must be a number from 1 to 65535.', 'port')
  }
  const out: ConnectionForm = {
    host,
    port,
    database: text(form.database, 'database', 63).trim(),
    user: text(form.user, 'user', 63).trim(),
    password: text(form.password, 'password', 512)
  }
  if (typeof form.caPem === 'string' && form.caPem.trim() !== '') {
    const caPem = form.caPem.trim()
    if (
      caPem.length > 20_000 ||
      !/-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----/.test(caPem)
    ) {
      throw invalid(
        'That is not a certificate file (it should start with -----BEGIN CERTIFICATE-----).',
        'caPem'
      )
    }
    out.caPem = caPem
  }
  if (typeof form.personId === 'string' && form.personId.trim() !== '') {
    if (!PERSON.test(form.personId.trim())) {
      throw invalid('That is not a valid id.', 'personId')
    }
    out.personId = form.personId.trim()
  }
  if (typeof form.keyText === 'string' && form.keyText.trim() !== '') {
    if (!parseKey(form.keyText)) {
      throw invalid('That is not a key file. It should be one line of 44 characters.', 'keyText')
    }
    out.keyText = form.keyText
  }
  return out
}
