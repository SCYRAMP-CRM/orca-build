import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

const PLUGINS = [remarkGfm]
const COMPONENTS = {
  a: ({ href, children }: { href?: string; children?: React.ReactNode }): React.JSX.Element => (
    <a href={href} target="_blank" rel="noreferrer noopener" className="underline">
      {children}
    </a>
  ),
  // A picture from an outside address would tell that address who reads the note.
  img: ({ alt }: { alt?: string }): React.JSX.Element => <span>{alt}</span>
}

/** Notes and answers. Raw HTML in a note stays text. */
export function KnowledgeMarkdown({ text }: { text: string }): React.JSX.Element {
  return (
    <div className="knowledge-markdown">
      <Markdown remarkPlugins={PLUGINS} components={COMPONENTS}>
        {text}
      </Markdown>
    </div>
  )
}
