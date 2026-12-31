import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import { requiredString } from './rpc-param-primitives'

/** What the Assistant's own tools ask of the host. The chat names itself (`callerSessionId`); the host
 *  also reads who called from the call itself and refuses a chat that is not an Assistant. */
export const AssistantToolCall = lazyZodSchema(() => {
  const caller = { callerSessionId: requiredString('Run this from the Assistant chat.') }
  return z.discriminatedUnion('operation', [
    z.strictObject({ ...caller, operation: z.literal('live') }),
    z.strictObject({
      ...caller,
      operation: z.literal('answer'),
      item: z.string().trim().min(1).max(200).describe('Item number or UID that asks the question'),
      option: z
        .string()
        .trim()
        .min(1)
        .max(200)
        .optional()
        .describe('The choice they picked, if any')
    }),
    z.strictObject({ ...caller, operation: z.literal('instances') }),
    z.strictObject({
      ...caller,
      operation: z.literal('new_instance'),
      name: z.string().trim().min(1).max(60).describe('A short name, such as Emails'),
      subject: z.string().trim().min(1).max(200).describe('What this instance is for')
    }),
    z.strictObject({
      ...caller,
      operation: z.literal('give'),
      instance: z.string().trim().min(1).max(200).describe('Its name, number or session id'),
      item: z.string().trim().min(1).max(200).describe('An open item in your chat'),
      text: z.string().trim().min(1).max(8000).describe('The request, or the change to it')
    }),
    z.strictObject({
      ...caller,
      operation: z.literal('decide'),
      hold: z.number().int().min(1).max(9999).describe('The hold number shown in the list'),
      decision: z.enum(['yes', 'no']).describe('What the owner decided')
    }),
    z.strictObject({
      ...caller,
      operation: z.literal('undo'),
      item: z.string().trim().min(1).max(200).describe('Item number or UID to take back'),
      dispatchId: z.string().trim().min(1).max(200).optional()
    }),
    z.strictObject({ ...caller, operation: z.literal('chats') }),
    z.strictObject({
      ...caller,
      operation: z.literal('chat_access'),
      /** The tool server's own key; without it the call is not the Assistant's. */
      toolKey: z.string().max(200).optional(),
      chats: z.union([
        z.literal('all'),
        z.array(z.string().trim().min(1).max(200)).min(1).max(100)
      ]),
      access: z.enum(['full', 'ask'])
    })
  ])
})

export const AssistantOpen = lazyZodSchema(() =>
  z.object({ botId: requiredString('Missing bot id') })
)

/** Settings' Assistant switch and worker limit. Nothing sent reads them. */
export const AssistantSettingsParams = lazyZodSchema(() =>
  z.strictObject({
    enabled: z.boolean().optional(),
    maxWorkers: z.number().int().min(1).max(100).optional()
  })
)

/** The owner's own press on the Assistant's list: Undo a start, or answer a Needs you question. */
export const AssistantAct = lazyZodSchema(() => {
  const bot = { botId: requiredString('Missing bot id') }
  return z.discriminatedUnion('operation', [
    z.strictObject({
      ...bot,
      operation: z.literal('undo'),
      item: z.string().trim().min(1).max(200)
    }),
    z.strictObject({
      ...bot,
      operation: z.literal('answer'),
      item: z.string().trim().min(1).max(200),
      text: z.string().trim().min(1).max(4000),
      option: z.string().trim().min(1).max(200).optional()
    })
  ])
})
