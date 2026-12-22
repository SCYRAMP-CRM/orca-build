// Write synthetic items for the fixture bot with the product's own store, server stopped.
import { BotItemsStore } from '../../../src/main/bots/bot-items-store'
import { botItemsStoreFile } from '../../../src/main/bots/bot-items-input'

const [directory, botId] = process.argv.slice(2) as [string, string]
const store = BotItemsStore.open(botItemsStoreFile(directory))
const actor = { kind: 'bot' as const, botId, chatId: 'fixture-chat' }
let first = ''
for (let index = 1; index <= 25; index += 1) {
  const outcome = store.add(
    {
      ownerBotId: botId,
      chatId: 'fixture-chat',
      source: { kind: 'home' as never, title: 'Home' },
      title: `Synthetic item ${index}`,
      description: 'A made-up deliverable used only to time reads.',
      status: 'planned',
      links: []
    },
    actor
  )
  first ||= outcome.uid
}
for (let index = 1; index <= 10; index += 1) {
  store.comment(first, `Synthetic progress comment ${index}`, actor)
}
console.log('items written to', botItemsStoreFile(directory))
