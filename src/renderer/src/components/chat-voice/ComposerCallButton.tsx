// One call control per message box: voice where this server serves it, the old Call anywhere else.
import { NativeChatVoiceModeButton } from '../native-chat/composer/controls/NativeChatVoiceModeButton'
import { ChatVoiceButton } from './ChatVoiceButton'
import { useChatVoiceServed } from './chat-voice-service'

export function ComposerCallButton({ disabled }: { disabled: boolean }): React.JSX.Element | null {
  const served = useChatVoiceServed()
  if (served === null) {
    return null
  }
  return served ? (
    <ChatVoiceButton disabled={disabled} />
  ) : (
    <NativeChatVoiceModeButton disabled={disabled} />
  )
}
