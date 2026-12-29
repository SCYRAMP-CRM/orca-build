import { useRef, type RefObject } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { NativeChatDictationButton } from '../../native-chat/composer/controls/NativeChatDictationButton'
import { useNativeChatDictation } from '../../native-chat/composer/editor/use-native-chat-dictation'

/** Typed or said: the microphone writes into the field like in the composer of a chat. */
export function AnswerField({
  value,
  onChange,
  onSave,
  autoFocus = false,
  inputRef
}: {
  value: string
  onChange: (text: string) => void
  onSave: () => void
  autoFocus?: boolean
  inputRef?: RefObject<HTMLTextAreaElement | null>
}): React.JSX.Element {
  const t = useTranslate()
  const own = useRef<HTMLTextAreaElement>(null)
  const input = inputRef ?? own
  const dictation = useNativeChatDictation(input, false)
  const label = t('web.knowledge.questions.answer', 'Answer')
  return (
    <div className="knowledge-field flex items-end rounded-md">
      <textarea
        ref={input}
        rows={1}
        autoFocus={autoFocus}
        value={value}
        aria-label={label}
        placeholder={label}
        className="knowledge-questions-text scrollbar-sleek"
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          // On a phone Enter is the way to a new line; there the button saves.
          if (
            event.key === 'Enter' &&
            !event.shiftKey &&
            !event.nativeEvent.isComposing &&
            (event.ctrlKey || event.metaKey || !matchMedia('(pointer: coarse)').matches)
          ) {
            event.preventDefault()
            onSave()
          }
        }}
      />
      {dictation.dictationDisabled ? null : (
        <span className="flex shrink-0 p-0.5">
          <NativeChatDictationButton
            disabled={false}
            isDictating={dictation.isDictating}
            isHoldMode={dictation.isDictationHoldMode}
            onToggle={dictation.toggleDictation}
            onHoldStart={dictation.startHoldDictation}
            onHoldEnd={dictation.stopHoldDictation}
          />
        </span>
      )}
    </div>
  )
}
