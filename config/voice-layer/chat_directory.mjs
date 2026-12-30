export async function readVoiceDirectory(t, call, app, chatKeyOf) {
  const listing = await call('bots.list')
  const entries = []
  const meta = new Map()
  // A server without the Assistant, or a read that failed, means off.
  const assistantOn = await call('bots.assistant.settings').then(
    (settings) => settings?.enabled === true,
    () => false
  )
  for (const bot of listing.bots ?? []) {
    if (bot.paused) {
      continue
    }
    const tree = await call('bots.chatTree', { botId: bot.id })
    const assistant =
      assistantOn && app.assistantVoiceChat
        ? app.assistantVoiceChat({ ...bot, hostId: bot.hostId ?? 'local' }, chatKeyOf)
        : null
    if (assistant) {
      entries.push(assistant)
      meta.set(assistant.key, { agent: 'claude', botId: bot.id })
    }
    for (const entry of app.listVoiceChatsOf(
      { hostId: bot.hostId ?? 'local', id: bot.id, name: bot.name },
      tree.chats ?? [],
      chatKeyOf
    )) {
      entries.push(entry)
      meta.set(entry.key, { agent: bot.chatAgent ?? bot.agent ?? 'claude', botId: bot.id })
    }
  }
  // A chat the talk was started in that is not an agent's (a plain chat in a floor) stays in the list while the talk lasts.
  for (const extra of t.extra.values()) {
    if (!entries.some((entry) => entry.key === extra.key)) {
      entries.push(extra)
      meta.set(extra.key, { agent: 'claude' })
    }
  }
  t.chats = entries
  t.meta = meta
}
