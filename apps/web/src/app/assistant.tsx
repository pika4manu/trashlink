import { useRouterState } from '@tanstack/react-router'
import {
  ArrowUp,
  Ban,
  Check,
  ChevronRight,
  Hand,
  History,
  LoaderCircle,
  Plus,
  ShieldCheck,
  Square,
  Trash2,
  Wrench,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api, freshen, type Result, refresh, useApi, usePages } from '../lib/api.ts'
import { ago } from '../lib/format.ts'
import { msg, t } from '../lib/i18n.ts'
import { useLive } from '../lib/live.ts'
import { place } from '../lib/place.ts'
import {
  Button,
  Checkbox,
  clsx,
  codeText,
  IconButton,
  Input,
  Load,
  Menu,
  More,
  Note,
  useAction,
  useDebounced,
} from '../ui/core.tsx'
import { ask, assistant, createPrefix, useAssistant, useExamples } from './ask.tsx'
import { Markdown } from './markdown.tsx'
import { useCan, useMe } from './session.tsx'
import { currentServer } from './shell.tsx'

type Chat = Result<'/assistant/chats/{chatId}'>
type Message = Chat['messages'][number]
type Action = Omit<Message['actions'][number], 'input'> & { input?: any }
type Mode = Chat['mode']

// ── What the assistant does, in words ─────────────────────────────────────
const words: Record<string, string> = {
  list_servers: msg('Look at the servers'),
  get_server: msg('Look at {server}'),
  read_console: msg('Read the console of {server}'),
  list_files: msg('Look into {path}'),
  read_file: msg('Read {path}'),
  search_files: msg('Search files for “{text}”'),
  write_file: msg('Write {path}'),
  edit_file: msg('Change {path}'),
  delete_files: msg('Delete {paths}'),
  wait_for_server: msg('Wait for {server}'),
  run_command: msg('Send “{command}” to {server}'),
  wait_for_job: msg('Wait until the task is done'),
  list_eggs: msg('Look for an egg'),
  create_server: msg('Create the server “{name}”'),
  create_website: msg('Create the website “{name}”'),
  create_vm: msg('Create the virtual machine “{name}”'),
  minecraft_info: msg('Look at plugins, mods and version of {server}'),
  find_content: msg('Search for “{query}”'),
  install_content: msg('Install {items}'),
  change_minecraft_software: msg('Change {server} to {software} {version}'),
  minecraft_setup: msg('Set up {setup} on {server}'),
  accept_minecraft_eula: msg('Accept the Minecraft EULA for {server}'),
  find_actions: msg('Look up what the panel can do'),
  read_docs: msg('Read the documentation'),
}
const power: Record<string, string> = {
  start: msg('Start {server}'),
  stop: msg('Stop {server}'),
  restart: msg('Restart {server}'),
  kill: msg('Force {server} to stop'),
}
const serverOf = (a: Action): string | null =>
  a.input?.server ??
  /^\/servers\/([0-9a-f]{8}(?:-[0-9a-f-]{27})?)(?:\/|$)/i.exec(a.input?.path ?? '')?.[1] ??
  null
function useServerName(id: string | null) {
  const q = useApi('/servers/{serverId}', id ? { path: { serverId: id } } : null, {
    retry: false,
    staleTime: 300_000,
  })
  return q.data?.name ?? (id ? t('the server') : '')
}
function useLabel(a: Action) {
  const i = a.input ?? {}
  const server = useServerName(serverOf(a))
  if (a.tool === 'call_api') return String(i.purpose ?? '')
  const text = a.tool === 'power' ? power[i.action] : words[a.tool]
  if (!text) return a.tool
  return t(text, {
    ...Object.fromEntries(Object.entries(i).map(([k, v]) => [k, typeof v === 'string' ? v : ''])),
    server,
    path: i.path || '/',
    paths: Array.isArray(i.paths) ? i.paths.join(', ') : '',
    items: Array.isArray(i.items) ? i.items.map((x: any) => x.name).join(', ') : '',
  })
}
/** What exactly happens. The sentence above comes partly from the model, this does not. */
function Exactly({ a }: { a: Action }) {
  const i = a.input ?? {}
  const server = useServerName(serverOf(a))
  const box =
    'max-h-56 overflow-auto rounded-md border bg-term px-3 py-2 font-mono text-xs whitespace-pre-wrap'
  if (a.tool === 'edit_file')
    return (
      <div className="grid gap-1">
        <p className="text-sm text-dim">
          {server} · {i.path}
        </p>
        <pre className={clsx(box, 'text-bad')}>{i.old}</pre>
        <pre className={clsx(box, 'text-ok')}>{i.new}</pre>
      </div>
    )
  if (a.tool === 'write_file')
    return (
      <div className="grid gap-1">
        <p className="text-sm text-dim">
          {server} · {i.path}
        </p>
        <pre className={box}>{i.content}</pre>
      </div>
    )
  if (a.tool === 'call_api') {
    const more = { ...(i.query ?? {}), ...(i.body && typeof i.body === 'object' ? i.body : {}) }
    return (
      <div className="grid gap-1">
        {server && <p className="text-sm text-dim">{server}</p>}
        <pre className={box}>
          {`${i.method} ${i.path}`}
          {typeof i.body === 'string' && `\n${i.body}`}
          {Object.keys(more).length > 0 && `\n${JSON.stringify(more, null, 2)}`}
        </pre>
      </div>
    )
  }
  const { server: _, ...rest } = i
  return Object.keys(rest).length ? <pre className={box}>{JSON.stringify(rest, null, 2)}</pre> : null
}

const stateIcon = (s: Action['status']) => {
  const c = 'size-4 flex-none'
  return s === 'done' ? (
    <Check className={clsx(c, 'text-ok')} aria-label={t('Done')} />
  ) : s === 'failed' ? (
    <X className={clsx(c, 'text-bad')} aria-label={t('Did not work')} />
  ) : s === 'denied' || s === 'skipped' ? (
    <Ban className={clsx(c, 'text-dim')} aria-label={t('Not done')} />
  ) : s === 'waiting' ? (
    <Hand className={clsx(c, 'text-warn')} aria-label={t('Waits for you')} />
  ) : (
    <LoaderCircle className={clsx(c, 'animate-spin text-info')} aria-label={t('Working')} />
  )
}
function Step({ a }: { a: Action }) {
  const label = useLabel(a)
  return (
    <details className="group min-w-0">
      <summary className="flex min-h-7 list-none items-center gap-2 text-sm text-dim hover:text-ink pointer-coarse:min-h-11">
        {stateIcon(a.status)}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <ChevronRight className="size-3.5 flex-none transition-transform group-open:rotate-90 rtl:rotate-180" />
      </summary>
      <div className="grid gap-2 py-2 ps-6">
        <Exactly a={a} />
        {a.result && (
          <pre className="max-h-56 overflow-auto rounded-md border bg-term px-3 py-2 font-mono text-xs whitespace-pre-wrap">
            {a.result.replace(/<\/?untrusted-[^>]*>\n?/g, '')}
          </pre>
        )}
      </div>
    </details>
  )
}
/** Finished steps fold into one line, so the answer stays in view. */
function Steps({ list, live }: { list: Action[]; live: boolean }) {
  const fold = !live && list.length > 3
  const rows = (
    <div className="grid">
      {list.map((a) => (
        <Step key={a.id} a={a} />
      ))}
    </div>
  )
  if (!fold) return rows
  const bad = list.filter((a) => a.status === 'failed').length
  return (
    <details className="group/all">
      <summary className="flex min-h-7 list-none items-center gap-2 text-sm text-dim hover:text-ink pointer-coarse:min-h-11">
        <Wrench className="size-4 flex-none" />
        <span className="flex-1">
          {t('{n, plural, one {# step} other {# steps}}', { n: list.length })}
          {bad > 0 && ` · ${t('{n, plural, one {# did not work} other {# did not work}}', { n: bad })}`}
        </span>
        <ChevronRight className="size-3.5 flex-none transition-transform group-open/all:rotate-90 rtl:rotate-180" />
      </summary>
      <div className="ps-3">{rows}</div>
    </details>
  )
}

/** What waits for a decision, all at once. Each one can be taken out. */
function Decide({ chat, list }: { chat: string; list: Action[] }) {
  const [off, setOff] = useState<string[]>([])
  const on = list.filter((a) => !off.includes(a.id))
  const decide = useAction(async (allow: boolean, always?: boolean) => {
    const post = (actions: Action[], yes: boolean) =>
      actions.length
        ? api.post('/assistant/chats/{chatId}/decide', {
            path: { chatId: chat },
            body: { actions: actions.map((a) => a.id), allow: yes, always: !!always },
          })
        : undefined
    if (!allow) await post(list, false)
    else {
      // Allowing comes first: it may ask for the password, and a cancelled question must decide nothing.
      await post(on, true)
      await post(
        list.filter((a) => off.includes(a.id)),
        false,
      )
    }
    await refresh('/assistant')
  })
  return (
    <div
      className="grid gap-3 rounded-lg border border-warn/25 bg-warn/8 p-3"
      role="group"
      aria-label={t('Waits for you')}
    >
      <p className="font-medium">
        {list.length > 1
          ? t('May the assistant do these {n} things?', { n: list.length })
          : t('May the assistant do this?')}
      </p>
      <div className="grid max-h-[45dvh] gap-3 overflow-y-auto">
        {list.map((a) => (
          <Pending
            key={a.id}
            a={a}
            {...(list.length > 1
              ? {
                  on: !off.includes(a.id),
                  onChange: (v: boolean) => setOff(v ? off.filter((x) => x !== a.id) : [...off, a.id]),
                }
              : {})}
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="primary"
          busy={decide.busy}
          disabled={!on.length}
          onClick={() => decide.run(true)}
        >
          {list.length > 1 ? t('Allow {n}', { n: on.length }) : t('Allow')}
        </Button>
        <Button size="sm" disabled={decide.busy} onClick={() => decide.run(false)}>
          {t('Deny')}
        </Button>
        {list.some((a) => !a.sensitive) && (
          <Button
            size="sm"
            variant="ghost"
            disabled={decide.busy || !on.length}
            onClick={() => decide.run(true, true)}
          >
            {t('Always allow in this chat')}
          </Button>
        )}
      </div>
    </div>
  )
}
function Pending({ a, on, onChange }: { a: Action; on?: boolean; onChange?: (v: boolean) => void }) {
  const label = useLabel(a)
  const server = useServerName(serverOf(a))
  const exact = a.tool === 'call_api' ? `${a.input.method} ${a.input.path}` : ''
  return (
    <div className="grid gap-1.5">
      {onChange ? (
        <Checkbox label={label} checked={!!on} onChange={(e) => onChange(e.target.checked)} />
      ) : (
        <p>{label}</p>
      )}
      {/* The label of a call comes from the model. This line does not. */}
      {onChange && (server || exact) && (
        <p className="text-sm text-dim">
          {server && <span className="text-ink">{server}</span>}
          {server && exact && ' · '}
          {exact && <code className="font-mono text-xs">{exact}</code>}
        </p>
      )}
      {a.reason && <p className="text-sm text-dim">{a.reason}</p>}
      {a.tool === 'accept_minecraft_eula' && (
        <p className="text-sm">
          <a href="https://aka.ms/MinecraftEULA" target="_blank" rel="noreferrer" className="link">
            {t('Read the Minecraft EULA')}
          </a>
        </p>
      )}
      {onChange ? (
        <details>
          <summary className="text-sm text-dim">{t('Details')}</summary>
          <div className="mt-1">
            <Exactly a={a} />
          </div>
        </details>
      ) : (
        <Exactly a={a} />
      )}
    </div>
  )
}

// ── Conversation ──────────────────────────────────────────────────────────
type Block =
  | { kind: 'person'; m: Message }
  | { kind: 'text'; id: string; text: string; stopped: boolean }
  | { kind: 'steps'; id: string; list: Action[] }
/** Steps that follow each other without words between them belong together. */
function blocks(messages: Message[]): Block[] {
  const out: Block[] = []
  for (const m of messages) {
    if (m.role === 'user') {
      out.push({ kind: 'person', m })
      continue
    }
    if (m.content.trim()) out.push({ kind: 'text', id: m.id, text: m.content, stopped: m.stopped })
    const list = m.actions.filter((a) => a.status !== 'waiting')
    if (!list.length) continue
    const last = out.at(-1)
    if (last?.kind === 'steps') last.list.push(...list)
    else out.push({ kind: 'steps', id: m.id, list: [...list] })
  }
  return out
}
function Conversation({ c, writing }: { c: Chat; writing: string }) {
  const list = useMemo(() => blocks(c.messages), [c.messages])
  const waiting =
    c.status === 'waiting' ? c.messages.flatMap((m) => m.actions.filter((a) => a.status === 'waiting')) : []
  const again = useAction(async () => {
    await api.post('/assistant/chats/{chatId}/continue', { path: { chatId: c.id } })
  })
  const box = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  useEffect(() => {
    const el = box.current
    if (!el) return
    // Follows the end while it is in view. Who reads further up stays there.
    const on = () => {
      if (stick.current) el.scrollTop = el.scrollHeight
    }
    const o = new ResizeObserver(on)
    for (const x of el.children) o.observe(x)
    on()
    return () => o.disconnect()
  }, [])
  const busy = c.status === 'running'
  return (
    <div
      ref={box}
      onScroll={(e) => {
        const el = e.currentTarget
        stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60
      }}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4"
    >
      <div className="grid gap-4" role="log" aria-live="polite" aria-busy={busy}>
        {list.map((b, i) =>
          b.kind === 'person' ? (
            b.m.crash ? (
              <p key={b.m.id} className="text-sm text-dim">
                {t('The server crashed, so the assistant started to look into it.')}
              </p>
            ) : (
              <p
                key={b.m.id}
                className="max-w-[88%] justify-self-end rounded-2xl bg-raise px-3.5 py-2 whitespace-pre-wrap"
              >
                {b.m.content}
              </p>
            )
          ) : b.kind === 'text' ? (
            <div key={b.id} className="min-w-0">
              <Markdown chat text={b.text} />
              {b.stopped && <p className="mt-1 text-sm text-dim">{t('Stopped')}</p>}
            </div>
          ) : (
            <Steps key={b.id} list={b.list} live={busy && i === list.length - 1} />
          ),
        )}
        {writing && <Markdown chat text={writing} />}
        {busy && !writing && list.at(-1)?.kind !== 'steps' && (
          <p className="flex items-center gap-2 text-sm text-dim">
            <LoaderCircle aria-hidden className="size-4 animate-spin" />
            {t('Thinking')}
          </p>
        )}
        {waiting.length > 0 && <Decide key={waiting.map((a) => a.id).join()} chat={c.id} list={waiting} />}
        {c.error && (
          <Note
            kind="bad"
            actions={
              <Button size="sm" busy={again.busy} onClick={() => again.run()}>
                {t('Try again')}
              </Button>
            }
          >
            {codeText(c.error, c.errorParams)}
            {!!c.errorParams.message && (
              <span className="block text-sm text-dim">{String(c.errorParams.message)}</span>
            )}
          </Note>
        )}
      </div>
    </div>
  )
}

/** Ideas that fit the open page. */
function Ideas() {
  const can = useCan()
  const path = useRouterState({ select: (s) => s.location.pathname })
  const s = currentServer.use()
  const here = s && new RegExp(`^/(servers|vms)/${s.id}`).test(path) ? s : null
  // On a page that creates something, the same examples as above its form
  const creates = /^\/(?:admin\/)?(servers|websites|vms)\/new$/.exec(path)?.[1]
  const kind = creates === 'websites' ? 'website' : creates === 'vms' ? 'vm' : 'server'
  const examples = useExamples(creates ? kind : null)
  const list = creates
    ? examples
    : here?.minecraft && path.endsWith('/content')
      ? [
          msg('Let Bedrock players join and add voice chat'),
          msg('Ranks for admins, builders and players with colored prefixes'),
          msg('Which plugins or mods are outdated?'),
        ]
      : here?.vm
        ? [
            msg('Is this machine doing well?'),
            msg('Create a backup of this machine'),
            msg('Explain how I connect to it'),
          ]
        : here
          ? [
              msg('Is everything all right with this server?'),
              msg('Find errors in the console and fix them'),
              ...(here.minecraft
                ? [msg('Which plugins or mods are outdated?'), msg('Make the server faster')]
                : [msg('Create a backup every night')]),
            ]
          : can('admin.servers.read')
            ? [
                msg('Which servers and nodes need attention?'),
                msg('List all servers that have not been used for a month'),
                msg('Create a website for my sports club'),
                msg('Set up a Minecraft server for me and my friends'),
              ]
            : [
                msg('What can you do for me?'),
                msg('How are my servers doing?'),
                msg('Set up a Discord bot in Python'),
                msg('Set up a Minecraft server for me and my friends'),
              ]
  return (
    <div className="grid min-h-0 flex-1 content-end gap-2 overflow-y-auto px-4 py-4">
      <p className="text-lg font-semibold">{t('What should be done?')}</p>
      <p className="mb-2 text-dim">
        {t(
          'Ask, or describe a task. The assistant sees the open page and may do what you may do. It asks before changes you did not mention.',
        )}
      </p>
      {list.map((x) => (
        <Button
          key={x}
          className="h-auto justify-start! whitespace-normal! py-1.5 text-start"
          onClick={() => ask(creates ? `${createPrefix(kind)} ${t(x)}` : t(x))}
        >
          {t(x)}
        </Button>
      ))}
    </div>
  )
}
function Chats({ onPick }: { onPick: (id: string) => void }) {
  const [search, setSearch] = useState('')
  const q = usePages('/assistant/chats', { query: { search: useDebounced(search) } as any })
  const remove = useAction(async (id: string) => {
    await api.delete('/assistant/chats/{chatId}', { path: { chatId: id } })
    if (assistant.get().chat === id) assistant.set({ chat: null })
    await refresh('/assistant/chats')
  })
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-4 py-3">
        <Input
          type="search"
          aria-label={t('Search')}
          placeholder={t('Search')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        <Load
          q={q}
          empty={!q.items.length && <p className="px-2 py-6 text-center text-dim">{t('No chats yet')}</p>}
        >
          {q.items.map((c) => (
            <div key={c.id} className="flex items-center gap-1 rounded-lg hover:bg-raise/60">
              <button
                type="button"
                onClick={() => onPick(c.id)}
                className="min-w-0 flex-1 px-2 py-2 text-start"
              >
                <span className="block truncate">
                  {c.kind === 'repair' ? t('Crash of {name}', { name: c.title }) : c.title}
                </span>
                <span className="block text-sm text-dim">
                  {c.status === 'waiting' ? (
                    <span className="text-warn">{t('Waits for you')}</span>
                  ) : c.status === 'running' ? (
                    t('Working')
                  ) : (
                    ago(c.updatedAt)
                  )}
                </span>
              </button>
              <IconButton
                label={t('Delete {name}', { name: c.title })}
                icon={<Trash2 className="size-4" />}
                onClick={() => void remove.run(c.id)}
              />
            </div>
          ))}
          <More q={q} />
        </Load>
      </div>
    </div>
  )
}

const MODE = 'airlink.assistant.mode'
export default function Assistant() {
  const me = useMe()
  const info = useAssistant()
  const st = assistant.use()
  const [list, setList] = useState(false)
  const [text, setText] = useState('')
  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem(MODE) === 'ask' ? 'ask' : 'auto'))
  const q = useApi('/assistant/chats/{chatId}', st.chat ? { path: { chatId: st.chat } } : null, {
    retry: false,
  })
  const c = st.chat && q.data?.id === st.chat ? q.data : null
  const field = useRef<HTMLTextAreaElement>(null)

  // Words arrive in pieces. Each one names its place, so a lost one is noticed.
  const [writing, setWriting] = useState('')
  const words = useRef('')
  const write = (x: string) => {
    words.current = x
    setWriting(x)
  }
  useEffect(() => write(q.data?.partial ?? ''), [q.data])
  useLive(`user:${me.id}`, (e) => {
    if (e.type !== 'assistant') return
    const d = e.data as { chatId: string; at?: number; text?: string }
    if (d.text === undefined) void refresh('/assistant')
    else if (d.chatId === st.chat) {
      if (d.at === words.current.length) write(words.current + d.text)
      else if (d.at === 0) write(d.text)
      else void refresh('/assistant/chats/{chatId}')
    }
  })
  // The page behind shows what was changed.
  const changes =
    c?.messages.flatMap((m) => m.actions).filter((a) => a.changes && a.status === 'done').length ?? 0
  const before = useRef<[string | null, number]>([null, 0])
  useEffect(() => {
    if (!c) return
    if (before.current[0] === c.id && changes > before.current[1]) freshen()
    before.current = [c.id, changes]
  }, [c, changes])

  const send = useAction(async (words: string) => {
    const s = currentServer.get()
    const path = place.pathname
    const on = s && !s.vm && path.startsWith(`/servers/`) && !path.startsWith('/servers/new') ? s.id : null
    const body = {
      text: words,
      page: `${path}${place.search}`.slice(0, 2000),
      serverId: on,
      mode,
    }
    setText('')
    try {
      const r = st.chat
        ? await api.post('/assistant/chats/{chatId}/messages', { path: { chatId: st.chat }, body })
        : await api.post('/assistant/chats', { body })
      assistant.set({ chat: r.id })
      await refresh('/assistant')
    } catch (e) {
      setText(words)
      throw e
    }
  })
  const first = useRef<string | null>(null)
  useEffect(() => {
    if (!st.send || first.current === st.send) return
    first.current = st.send
    const words = st.send
    assistant.set({ send: null })
    setList(false)
    void send.run(words).finally(() => {
      first.current = null
    })
  }, [st.send])
  useEffect(() => {
    if (matchMedia('(pointer: fine)').matches) field.current?.focus()
  }, [st.chat])
  // A chat that was deleted or belongs to somebody else
  useEffect(() => {
    if (q.error?.code === 'not_found') assistant.set({ chat: null })
  }, [q.error])
  const stop = useAction(async () => {
    await api.post('/assistant/chats/{chatId}/stop', { path: { chatId: st.chat! } })
  })
  const pickMode = (m: Mode) => {
    setMode(m)
    localStorage.setItem(MODE, m)
    if (c) void api.patch('/assistant/chats/{chatId}', { path: { chatId: c.id }, body: { mode: m } })
  }
  const auto = !!info?.auto && (c?.mode ?? mode) === 'auto'
  const busy = c?.status === 'running' || send.busy
  const submit = () => {
    if (text.trim() && !busy) void send.run(text.trim())
  }
  const left = info?.messages ? info.messages.limit - info.messages.used : null
  return (
    <aside
      aria-label={t('Assistant')}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.defaultPrevented) assistant.set({ open: false })
      }}
      className="fixed inset-y-0 end-0 z-35 flex w-(--assistant) max-w-full flex-col border-s bg-bg max-xl:shadow-float max-md:w-full"
    >
      <header className="flex h-(--topbar) flex-none items-center gap-1 border-b ps-4 pe-2">
        <p className="min-w-0 flex-1 truncate font-medium">
          {list
            ? t('Chats')
            : c
              ? c.kind === 'repair'
                ? t('Crash of {name}', { name: c.title })
                : c.title
              : t('Assistant')}
        </p>
        <IconButton
          label={t('New chat')}
          icon={<Plus className="size-4" />}
          onClick={() => {
            setList(false)
            assistant.set({ chat: null })
            field.current?.focus()
          }}
        />
        <IconButton
          label={t('Earlier chats')}
          aria-pressed={list}
          icon={<History className="size-4" />}
          onClick={() => setList(!list)}
        />
        <IconButton
          label={t('Close')}
          icon={<X className="size-4" />}
          onClick={() => assistant.set({ open: false })}
        />
      </header>
      {list ? (
        <Chats
          onPick={(id) => {
            assistant.set({ chat: id })
            setList(false)
          }}
        />
      ) : (
        <>
          {st.chat || send.busy ? (
            <Load q={q}>{c && <Conversation key={c.id} c={c} writing={writing} />}</Load>
          ) : (
            <Ideas />
          )}
          {!c && (st.chat || send.busy) && <div className="flex-1" />}
          <form
            className="flex-none px-3 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
          >
            <div className="rounded-xl border border-edge bg-field focus-within:border-ctl">
              <textarea
                ref={field}
                rows={1}
                maxLength={20_000}
                aria-label={t('Message to the assistant')}
                placeholder={
                  c?.status === 'waiting' ? t('Or say what to do instead') : t('Ask or describe a task')
                }
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  // Enter also confirms words in Chinese, Japanese and Korean.
                  if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
                  e.preventDefault()
                  submit()
                }}
                className="field-sizing-content block max-h-48 min-h-11 w-full resize-none bg-transparent px-3.5 py-2.5 outline-none"
              />
              <div className="flex items-center gap-1 px-1.5 pb-1.5">
                {info?.auto ? (
                  <Menu
                    trigger={
                      <Button size="sm" variant="ghost" className="text-dim">
                        {auto ? <ShieldCheck className="size-4" /> : <Hand className="size-4" />}
                        {auto ? t('Automatic') : t('Ask every time')}
                      </Button>
                    }
                    items={[
                      {
                        label: (
                          <>
                            {t('Automatic')}
                            <span className="block text-sm text-dim">
                              {t('Does what you ask for. Asks before other changes.')}
                            </span>
                          </>
                        ),
                        checked: auto,
                        onClick: () => pickMode('auto'),
                      },
                      {
                        label: (
                          <>
                            {t('Ask every time')}
                            <span className="block text-sm text-dim">{t('Every change waits for you.')}</span>
                          </>
                        ),
                        checked: !auto,
                        onClick: () => pickMode('ask'),
                      },
                    ]}
                  />
                ) : (
                  <span className="px-2 text-sm text-dim">{t('Every change waits for you.')}</span>
                )}
                <span className="flex-1" />
                {left !== null && left <= 10 && (
                  <span className="text-sm text-dim">
                    {t('{n, plural, one {# message left today} other {# messages left today}}', {
                      n: Math.max(0, left),
                    })}
                  </span>
                )}
                {c?.status === 'running' ? (
                  <IconButton
                    label={t('Stop')}
                    disabled={stop.busy}
                    icon={<Square className="size-3.5 fill-current" />}
                    onClick={() => stop.run()}
                  />
                ) : (
                  <IconButton
                    type="submit"
                    variant="primary"
                    label={t('Send')}
                    disabled={!text.trim()}
                    busy={send.busy}
                    icon={<ArrowUp className="size-4" />}
                  />
                )}
              </div>
            </div>
          </form>
        </>
      )}
    </aside>
  )
}
