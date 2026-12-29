import type { Claude } from '../types.ts'

const lines = (prompt: string, from: string): string[] => {
  const all = prompt.split('\n')
  return all.slice(all.indexOf(from) + 1).filter((line) => /^\d+\. /.test(line))
}
const bare = (line: string): string => line.replace(/^\d+\. /, '')
const words = (text: string): string[] => text.toLowerCase().match(/[a-z0-9]{4,}/g) ?? []

/** Answers by simple rules in the shape the real model answers in, now and then with the mistakes a model makes. */
export function standInClaude(room = 120_000): Claude & { prompts: string[] } {
  const prompts: string[] = []
  const answer = (system: string, prompt: string): string => {
    if (system.startsWith('You sort the children')) {
      const groups = new Map<string, number[]>()
      lines(prompt, 'Members:').forEach((line, i) => {
        const title = bare(line).split(' (')[0]!
        const from = prompt.split('\n')[0]!.endsWith(title.split(' ').slice(0, 2).join(' ')) ? 2 : 0
        const name = title.includes(':')
          ? title.split(':')[0]!
          : title
              .split(' ')
              .slice(from, from + 2)
              .join(' ')
        groups.set(name, [...(groups.get(name) ?? []), i + 1])
      })
      return `Here are the groups:\n${[...groups].map(([g, n]) => JSON.stringify({ g, n: [...n, 9999] })).join('\n')}\n{"g": "broken`
    }
    if (system.startsWith('You put tasks')) {
      const places = lines(prompt.split('\nTasks:')[0]!, 'Places:').map(bare)
      return lines(prompt, 'Tasks:')
        .map((line, i) => {
          const wanted = words(bare(line))
          const score = places.map(
            (place) =>
              words(place.split(' > ').at(-1)!).filter((word) => wanted.includes(word)).length
          )
          const best = Math.max(...score)
          return JSON.stringify({ n: i + 1, p: best > 0 ? score.indexOf(best) + 1 : 0, sure: 0.8 })
        })
        .join('\n')
    }
    if (system.startsWith('You keep the knowledge tree')) {
      const pieces = prompt.split('\nPieces:\n')[1]!.split(/\n(?=\[\d+\])/)
      return pieces
        .map((piece, i) => {
          const text = piece
            .split('\n')
            .slice(1)
            .join(' ')
            .replace(/^Owner: /, '')
          return JSON.stringify({
            u: i + 1,
            fact: text.split(/(?<=\.)\s/)[0]!.slice(0, 200),
            p: 1,
            sure: 0.9,
            topic: ''
          })
        })
        .join('\n')
    }
    if (system.startsWith('You compare')) {
      return prompt
        .split(/\n(?=\d+\. New)/)
        .map((_, i) => JSON.stringify({ i: i + 1, v: 'new' }))
        .join('\n')
    }
    const all = prompt.split('\n')
    const number = (name: string): number =>
      Number(
        new RegExp(`(\\d+)\\. ${name}\\b`).exec(
          all.find((line) => line.includes(`. ${name}`)) ?? ''
        )?.[1] ?? 0
      )
    return JSON.stringify({
      move: number('1cal'),
      under: number('Feasibility'),
      why: 'It is the tool made for feasibility.'
    })
  }
  return {
    prompts,
    room,
    models: { small: 'made-up-small', large: 'made-up-large' },
    ask: async ({ system, prompt }) => {
      if (prompt.length > room) {
        throw new Error(`prompt of ${prompt.length}`)
      }
      prompts.push(`${system}\n${prompt}`)
      const text = answer(system, prompt)
      return {
        text,
        tokensIn: Math.ceil((system.length + prompt.length) / 3.5),
        tokensOut: Math.ceil(text.length / 3.5),
        weekPercent: 20
      }
    },
    end: async () => {}
  }
}
