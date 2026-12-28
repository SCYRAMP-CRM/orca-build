// What a chat that is not an agent's is called in a talk: the name the sidebar shows for its workspace, else its Floor's name. Never the
// chat tab's own label, which can be made from the words of a message, and never a preview of one.
export const UNNAMED_CHAT = 'This chat'

export function plainChatName(source: {
  workspaceName?: string | null
  floorName?: string | null
}): string {
  return source.workspaceName?.trim() || source.floorName?.trim() || UNNAMED_CHAT
}
