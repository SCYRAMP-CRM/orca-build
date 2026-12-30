// How much Claude thinks before it speaks: "replyEffort" in voice.json, read again for every reply, so a restart of the voice
// service is enough to change it back. Medium understood clearly more turns than low for about 0.1 s more to the first word.
export const replyEffort = (settings) =>
  ['low', 'medium', 'high'].includes(settings?.replyEffort) ? settings.replyEffort : 'medium'
