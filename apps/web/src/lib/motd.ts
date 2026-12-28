/** Splits a server list message into colored parts, for the preview. */
export interface Part {
  text: string
  color?: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
  strike?: boolean
}
export const colors: Record<string, [string, string]> = {
  0: ['black', '#000000'],
  1: ['dark_blue', '#0000aa'],
  2: ['dark_green', '#00aa00'],
  3: ['dark_aqua', '#00aaaa'],
  4: ['dark_red', '#aa0000'],
  5: ['dark_purple', '#aa00aa'],
  6: ['gold', '#ffaa00'],
  7: ['gray', '#aaaaaa'],
  8: ['dark_gray', '#555555'],
  9: ['blue', '#5555ff'],
  a: ['green', '#55ff55'],
  b: ['aqua', '#55ffff'],
  c: ['red', '#ff5555'],
  d: ['light_purple', '#ff55ff'],
  e: ['yellow', '#ffff55'],
  f: ['white', '#ffffff'],
}
const byName = Object.fromEntries(Object.values(colors))
const styles: Record<string, keyof Part> = {
  l: 'bold',
  o: 'italic',
  n: 'underline',
  m: 'strike',
  bold: 'bold',
  b: 'bold',
  italic: 'italic',
  i: 'italic',
  em: 'italic',
  underlined: 'underline',
  u: 'underline',
  strikethrough: 'strike',
  st: 'strike',
}
export function legacy(s: string): Part[] {
  const out: Part[] = []
  let now: Omit<Part, 'text'> = {}
  for (const [, code, text] of ` ${s}`
    .replace(/^ /, '\u00a7r')
    .matchAll(/\u00a7(x(?:\u00a7[\da-f]){6}|.)([^\u00a7]*)/gi)) {
    const c = code!.toLowerCase()
    if (c[0] === 'x' && c.length > 1) now = { color: `#${c.replaceAll(/[x\u00a7]/g, '')}` }
    else if (colors[c]) now = { color: colors[c][1] }
    else if (c === 'r') now = {}
    else if (styles[c] && c !== 'b' && c !== 'i' && c !== 'u') now = { ...now, [styles[c]]: true }
    if (text) out.push({ ...now, text })
  }
  return out
}
export function mini(s: string): Part[] {
  const out: Part[] = []
  const stack: [string, Omit<Part, 'text'>][] = [['', {}]]
  const top = () => stack.at(-1)![1]
  let last = 0
  const put = (text: string) => {
    if (text) out.push({ ...top(), text })
  }
  for (const m of s.matchAll(/<(\/?)([#!?\w]+)(?::([^<>]*))?>/g)) {
    put(s.slice(last, m.index))
    last = m.index + m[0].length
    const tag = m[2]!.toLowerCase()
    if (tag === 'reset' || tag === 'r') {
      stack.length = 1
      continue
    }
    if (tag === 'newline' || tag === 'br') {
      out.push({ text: '\n' })
      continue
    }
    if (m[1]) {
      const i = stack.findLastIndex(([t]) => t === tag)
      if (i > 0) stack.length = i
      continue
    }
    const color =
      tag === 'color' || tag === 'c'
        ? m[3]
        : ['gradient', 'rainbow', 'transition'].includes(tag)
          ? (m[3]?.split(':')[0] ?? '#ffffff')
          : tag
    const hex = color && (/^#[\da-f]{6}$/i.test(color) ? color : byName[color])
    stack.push([tag, { ...top(), ...(styles[tag] ? { [styles[tag]]: true } : hex ? { color: hex } : {}) }])
  }
  put(s.slice(last))
  return out
}
