import { ArrowUp, Sparkles } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useApi } from '../lib/api.ts'
import { msg, t } from '../lib/i18n.ts'
import { Button, IconButton, store, Textarea } from '../ui/core.tsx'

/** Where the chat with the assistant stands. Small, because every page loads it. The chat itself comes when it is opened. */
interface State {
  open: boolean
  /** The open conversation, or null for a new one. */
  chat: string | null
  /** Sent as soon as the chat is there. */
  send: string | null
}
const KEY = 'airlink.assistant'
const saved = (() => {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Pick<State, 'open' | 'chat'> | null
  } catch {
    return null
  }
})()
const state = store<State>({ open: !!saved?.open, chat: saved?.chat ?? null, send: null })
export const assistant = {
  use: state.use,
  get: state.get,
  set(p: Partial<State>) {
    const s = { ...state.get(), ...p }
    state.set(s)
    sessionStorage.setItem(KEY, JSON.stringify({ open: s.open, chat: s.chat }))
  },
}
/** Opens the chat with a new conversation and sends this. */
export const ask = (text: string) => assistant.set({ open: true, chat: null, send: text })
export const useAssistant = () => useApi('/assistant', {}, { staleTime: 30_000, retry: false }).data
export const AssistantIcon = Sparkles

/** A button that hands a task to the assistant. Shows nothing where there is none. */
export function AskButton({ text, children }: { text: string; children: ReactNode }) {
  if (!useAssistant()?.available) return null
  return (
    <Button icon={<Sparkles className="size-4" />} onClick={() => ask(text)}>
      {children}
    </Button>
  )
}
export const serverIdeas = [
  msg('Survival for me and five friends with homes, claims and a shop'),
  msg('The newest Paper version with voice chat and a small lobby'),
  msg('Fabric with performance mods and a hard, large world'),
]
/** A field that describes a whole server in words. */
export function SetupPrompt({
  title,
  hint,
  prefix,
  ideas,
  children,
}: {
  title: string
  hint: string
  /** What the assistant reads before the words of the person. */
  prefix: string
  ideas: string[]
  children?: ReactNode
}) {
  const [text, setText] = useState('')
  const send = () => {
    if (!text.trim()) return
    ask(`${prefix} ${text.trim()}`)
    setText('')
  }
  return (
    <section className="panel grid gap-3 p-5">
      <div>
        <h2 className="flex items-center gap-2">
          <Sparkles aria-hidden className="size-4" />
          {title}
        </h2>
        <p className="text-sm text-dim">{hint}</p>
      </div>
      <form
        className="relative"
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        <Textarea
          aria-label={title}
          rows={3}
          maxLength={10_000}
          value={text}
          placeholder={t('For example: {idea}', { idea: t(ideas[0]!) })}
          className="pe-14!"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
            e.preventDefault()
            send()
          }}
        />
        <span className="absolute end-2 bottom-3">
          <IconButton
            type="submit"
            variant="primary"
            label={t('Set up')}
            disabled={!text.trim()}
            icon={<ArrowUp className="size-4" />}
          />
        </span>
      </form>
      <div className="flex flex-wrap gap-2">
        {ideas.map((x) => (
          <Button
            key={x}
            size="sm"
            className="h-auto whitespace-normal! py-1 text-start"
            onClick={() => setText(t(x))}
          >
            {t(x)}
          </Button>
        ))}
        {children}
      </div>
    </section>
  )
}
