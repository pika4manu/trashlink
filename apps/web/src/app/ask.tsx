import { Sparkles } from 'lucide-react'
import type { ReactNode } from 'react'
import { useApi } from '../lib/api.ts'
import { Button, store } from '../ui/core.tsx'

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
