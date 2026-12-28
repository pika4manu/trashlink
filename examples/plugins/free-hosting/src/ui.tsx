import {
  Badge,
  Button,
  Checkbox,
  confirm,
  Dialog,
  EmptyState,
  errorText,
  Field,
  Form,
  formatBytes,
  formatDate,
  formatNumber,
  formatRelative,
  Input,
  LinkButton,
  Meter,
  Note,
  PageHeader,
  Panel,
  Select,
  Skeleton,
  Textarea,
  Toggle,
  toast,
  useMessages,
  usePanel,
  usePluginApi,
} from '@airlink/plugin-sdk/ui'
import { type CSSProperties, type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import type { Config, Finding, Game, Limits, Look, MyServer, PublicInfo } from './shared.ts'
import { features, ranges, tools } from './shared.ts'
import { messages } from './texts.ts'

const ID = 'dev.airlink.free-hosting'
const useText = () => useMessages(messages)
const fill = (s: string, v: Record<string, string | number>) =>
  s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''))
const dim: CSSProperties = { color: 'var(--dim)' }
const row: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }
const grid = (min: number, gap = 12): CSSProperties => ({
  display: 'grid',
  gap,
  gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${min}px), 1fr))`,
})
const stack = (gap: number): CSSProperties => ({ display: 'grid', gap })
const card: CSSProperties = {
  background: 'var(--panel)',
  border: '1px solid var(--line)',
  borderRadius: 'var(--radius-lg)',
  padding: 16,
}

/** Loads a value and loads it again every few seconds while the page is visible. */
function useData<T>(path: string, seconds: number) {
  const api = usePluginApi(ID)
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const load = useCallback(
    () =>
      api<T>('GET', path).then(
        (d) => {
          setData(d)
          setError(null)
        },
        (e) => setError(e as Error),
      ),
    [api, path],
  )
  useEffect(() => {
    void load()
    const t = setInterval(() => document.hidden || void load(), seconds * 1000)
    return () => clearInterval(t)
  }, [load, seconds])
  return { data, error, load, setData }
}
/** Runs something once at a time and says what went wrong. */
function useRun() {
  const [busy, setBusy] = useState('')
  return {
    busy,
    run: async (key: string, f: () => Promise<unknown>) => {
      setBusy(key)
      try {
        await f()
      } catch (e: any) {
        toast(errorText(e), { bad: e?.code !== 'held_by_plugin' })
      } finally {
        setBusy('')
      }
    },
  }
}
const Facts = ({ l, idle }: { l: Limits; idle: number }) => {
  const t = useText()
  const list: [string, string][] = [
    [formatBytes(l.memory), t.memory],
    [`${formatNumber(l.cpu)} %`, t.cpu],
    [formatBytes(l.disk), t.disk],
    ...(l.backups ? [[String(l.backups), t.backups] as [string, string]] : []),
    ...(l.databases ? [[String(l.databases), t.databases] as [string, string]] : []),
    ...(l.allocations > 1 ? [[String(l.allocations), t.allocations] as [string, string]] : []),
    [fill(t.minutes, { n: idle }), t.idle],
  ]
  return (
    <dl style={grid(130)}>
      {list.map(([v, k]) => (
        <div key={k} style={card}>
          <dd style={{ fontSize: 20, fontWeight: 600 }}>{v}</dd>
          <dt style={{ ...dim, fontSize: 13 }}>{k}</dt>
        </div>
      ))}
    </dl>
  )
}

/** The own pictures of eggs. They are loaded once, and again when one of them changed. */
function usePictures(versions: string) {
  const api = usePluginApi(ID)
  const [list, setList] = useState<Record<string, string>>({})
  useEffect(() => {
    if (versions) void api('GET', '/pictures').then(setList, () => {})
    else setList({})
  }, [versions, api])
  return list
}
const versionsOf = (games: Game[] = []) => games.map((g) => g.picture ?? '').join('')
const picture: CSSProperties = {
  display: 'block',
  width: '100%',
  aspectRatio: '16 / 9',
  objectFit: 'cover',
  borderRadius: 'var(--radius-md, 8px)',
  marginBottom: 12,
}

// ── Start page for visitors ───────────────────────────────────────────────
function Start({ skip }: { skip: () => void }) {
  const t = useText()
  const panel = usePanel()
  const { data: d, error } = useData<PublicInfo>('/public', 15)
  const pictures = usePictures(versionsOf(d?.games))
  const off = d?.startPage === false || (!d && !!error)
  useEffect(() => {
    if (off && !panel.signedIn) skip()
  }, [off])
  if (!d) return <Skeleton rows={6} />
  const go = panel.signedIn ? `/x/${ID}/server` : panel.registration ? '/register' : '/login'
  return (
    <div style={stack(48)}>
      <section style={{ ...stack(18), justifyItems: 'start', padding: '56px 0 0', maxWidth: 720 }}>
        <h1 style={{ fontSize: 'clamp(32px, 6vw, 52px)', lineHeight: 1.08, letterSpacing: '-0.02em' }}>
          {d.headline || t.headline}
        </h1>
        <p style={{ ...dim, fontSize: 18, whiteSpace: 'pre-wrap' }}>
          {d.text || fill(t.intro, { memory: formatBytes(d.limits.memory), n: d.idleMinutes })}
        </p>
        <div style={row}>
          <LinkButton to={go} variant="primary">
            {t.getServer}
          </LinkButton>
          {!d.open && <Badge tone="warn">{t.closedShort}</Badge>}
        </div>
        <p style={{ ...dim, fontSize: 14 }}>
          {fill(t.live, { running: d.running, slots: d.slots })}
          {d.waiting > 0 && ` · ${fill(t.inQueue, { n: d.waiting })}`}
        </p>
      </section>
      <section style={stack(14)}>
        <h2>{t.everyServer}</h2>
        <Facts l={d.limits} idle={d.idleMinutes} />
      </section>
      {d.games.length > 0 && (
        <section style={stack(14)}>
          <h2>{t.games}</h2>
          <ul style={grid(260)}>
            {d.games.map((g) => (
              <li key={g.id} style={card}>
                {pictures[g.id] && <img src={pictures[g.id]} alt="" style={picture} />}
                <strong>{g.name}</strong>
                {g.description && <p style={{ ...dim, fontSize: 14, marginTop: 4 }}>{g.description}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section style={stack(14)}>
        <h2>{t.how}</h2>
        <ol style={grid(240)}>
          {[t.step1, t.step2, fill(t.step3, { n: d.idleMinutes })].map((s, i) => (
            <li key={s} style={{ ...card, display: 'flex', gap: 12 }}>
              <span style={{ ...dim, fontWeight: 600 }}>{i + 1}</span>
              <span>{s}</span>
            </li>
          ))}
        </ol>
      </section>
      <section style={{ ...stack(8), maxWidth: 720 }}>
        <h2>{t.rulesTitle}</h2>
        <p style={{ ...dim, whiteSpace: 'pre-wrap' }}>{d.rules || t.rules}</p>
      </section>
    </div>
  )
}

// ── The own servers ────────────────────────────────────────────────────────
interface Mine {
  info: PublicInfo
  servers: MyServer[]
  /** The name of the server they deleted, while it can come back. */
  deleted: string | null
}
/** Seconds until then, and the same as a clock. */
function useLeft(at: string) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(i)
  }, [])
  const s = Math.max(0, Math.round((new Date(at).getTime() - now) / 1000))
  const two = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(s / 3600)
  const time = `${h ? `${h}:${two(Math.floor(s / 60) % 60)}` : Math.floor(s / 60)}:${two(s % 60)}`
  return { s, time }
}
function Left({ at, ends }: { at: string; ends: MyServer['ends'] }) {
  const t = useText()
  const { s, time } = useLeft(at)
  return s ? fill(ends === 'time' ? t.timeIn : t.stopsIn, { time }) : t.stopsNow
}
/** The clock on the pages of the server, while it is about to stop. */
function Timer({ at, ends, of }: { at: string; ends: MyServer['ends']; of: number }) {
  const t = useText()
  const { s, time } = useLeft(at)
  const soon = s <= 60
  const part = Math.min(100, (s / Math.max(1, of * 60)) * 100)
  return (
    <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
      <div style={{ ...row, gap: 16, padding: '12px 16px' }}>
        <strong
          role="timer"
          style={{
            fontSize: 28,
            lineHeight: 1.1,
            fontVariantNumeric: 'tabular-nums',
            color: soon ? 'var(--warn)' : 'var(--ink)',
          }}
        >
          {time}
        </strong>
        <span>
          <strong style={{ display: 'block' }}>{ends === 'time' ? t.timerTime : t.timerEmpty}</strong>
          <span style={dim}>{!s ? t.stopsSoon : ends === 'time' ? t.timerTimeHint : t.timerEmptyHint}</span>
        </span>
      </div>
      <div style={{ height: 3, background: 'var(--raise)' }}>
        <div
          style={{
            height: '100%',
            width: `${part}%`,
            background: soon ? 'var(--warn)' : 'var(--dim)',
            transition: 'width 1s linear',
          }}
        />
      </div>
    </div>
  )
}
function State({ s }: { s: MyServer }) {
  const t = useText()
  if (s.blocked) return <Badge tone="bad">{t.blocked}</Badge>
  if (s.place === 'waiting') return <Badge tone="info">{fill(t.number, { n: s.position })}</Badge>
  const m: Record<string, ['ok' | 'warn' | 'info' | 'off', string]> = {
    running: ['ok', t.running],
    starting: ['info', t.starting],
    stopping: ['warn', t.stopping],
    installing: ['info', t.installing],
  }
  const [tone, text] = m[s.status] ?? ['off', t.off]
  return <Badge tone={tone}>{text}</Badge>
}
function Explain({ s }: { s: MyServer }) {
  const t = useText()
  if (s.blocked) return <>{t.blockedText}</>
  if (s.place === 'waiting')
    return (
      <>{fill(s.status === 'installing' ? t.waitInstall : t.waitText, { n: s.position, all: s.waiting })}</>
    )
  if (s.stopsAt) return <Left at={s.stopsAt} ends={s.ends} />
  if (s.status === 'running') return <>{t.playing}</>
  if (s.status === 'installing') return <>{t.installText}</>
  if (s.status === 'starting') return <>{fill(t.startingText, { n: s.idleMinutes })}</>
  if (s.status === 'stopping') return <>{t.stoppingText}</>
  if (s.stopped === 'empty') return <>{fill(t.wasEmpty, { n: s.idleMinutes })}</>
  if (s.stopped === 'time') return <>{t.wasTime}</>
  if (s.stopped === 'start') return <>{t.wasStart}</>
  return <>{fill(t.offText, { n: s.idleMinutes })}</>
}
function Actions({ s, done }: { s: MyServer; done: () => Promise<unknown> }) {
  const t = useText()
  const api = usePluginApi(ID)
  const { busy, run } = useRun()
  if (s.blocked) return null
  if (s.place === 'waiting')
    return (
      <Button
        busy={busy === 'leave'}
        onClick={() => run('leave', async () => (await api('POST', `/mine/${s.id}/leave`), done()))}
      >
        {t.leave}
      </Button>
    )
  if (['running', 'starting', 'stopping'].includes(s.status)) return null
  return (
    <Button
      variant="primary"
      busy={busy === 'start'}
      onClick={() => run('start', async () => (await api('POST', `/mine/${s.id}/start`), done()))}
    >
      {t.start}
    </Button>
  )
}
function MyPage() {
  const t = useText()
  const { data: d, load } = useData<Mine>('/mine', 5)
  const api = usePluginApi(ID)
  const { busy, run } = useRun()
  if (!d) return <Skeleton rows={5} />
  return (
    <>
      <PageHeader
        title={d.info.perUser > 1 ? t.titleMany : t.title}
        description={d.info.perUser > 1 ? fill(t.pageHintMany, { n: d.info.perUser }) : t.pageHint}
      />
      <div style={{ ...stack(24), maxWidth: 900 }}>
        {d.deleted && (
          <Note
            kind="info"
            actions={
              <Button
                busy={!!busy}
                onClick={() => run('restore', async () => (await api('POST', '/mine/restore'), load()))}
              >
                {t.restore}
              </Button>
            }
          >
            {fill(t.deletedText, { name: d.deleted })}
          </Note>
        )}
        {d.servers.map((s) => (
          <Own key={s.id} s={s} done={load} />
        ))}
        {d.servers.length < d.info.perUser && (d.info.open || !d.servers.length) && (
          <Create key={d.servers.length} info={d.info} done={load} />
        )}
        <section style={stack(12)}>
          <h2>{t.everyServer}</h2>
          <Facts l={d.info.limits} idle={d.info.idleMinutes} />
        </section>
        <section style={stack(8)}>
          <h2>{t.rulesTitle}</h2>
          <p style={{ ...dim, whiteSpace: 'pre-wrap' }}>{d.info.rules || t.rules}</p>
        </section>
      </div>
    </>
  )
}
function Own({ s, done }: { s: MyServer; done: () => Promise<unknown> }) {
  const t = useText()
  const api = usePluginApi(ID)
  const { busy, run } = useRun()
  return (
    <Panel>
      <div style={stack(14)}>
        <div style={row}>
          <strong style={{ fontSize: 18 }}>{s.name}</strong>
          <State s={s} />
          <span style={dim}>{s.game}</span>
        </div>
        <p style={dim}>
          <Explain s={s} />
        </p>
        <div style={row}>
          <Actions s={s} done={done} />
          <LinkButton to={`/servers/${s.id}`}>{t.open}</LinkButton>
          {!s.blocked && (
            <Button
              variant="ghost"
              busy={busy === 'delete'}
              onClick={async () => {
                if (
                  await confirm({
                    title: t.deleteTitle,
                    body: t.deleteText,
                    action: t.remove,
                    danger: true,
                    typed: s.name,
                  })
                )
                  await run('delete', async () => (await api('DELETE', `/mine/${s.id}`), done()))
              }}
            >
              {t.remove}
            </Button>
          )}
        </div>
      </div>
    </Panel>
  )
}
function Create({ info, done }: { info: PublicInfo; done: () => Promise<unknown> }) {
  const t = useText()
  const api = usePluginApi(ID)
  const [name, setName] = useState('')
  const [image, setImage] = useState(info.games[0]?.id ?? '')
  const [vars, setVars] = useState<Record<string, string>>({})
  const pictures = usePictures(versionsOf(info.games))
  const game = info.games.find((g) => g.id === image)
  if (!info.open || !info.games.length)
    return (
      <Panel>
        <EmptyState title={t.closed} hint={t.closedHint} />
      </Panel>
    )
  return (
    <Panel title={t.createTitle} description={fill(t.createHint, { n: info.perUser })}>
      <Form
        submit={t.create}
        onSubmit={async () => {
          await api('POST', '/mine', { name, image, variables: vars })
          toast(t.created)
          await done()
        }}
      >
        <Field label={t.name}>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required />
        </Field>
        <fieldset style={stack(8)}>
          <legend style={{ marginBottom: 8, fontWeight: 500 }}>{t.game}</legend>
          <div style={grid(230)}>
            {info.games.map((g) => (
              <label
                key={g.id}
                style={{
                  ...card,
                  display: 'block',
                  cursor: 'pointer',
                  borderColor: g.id === image ? 'var(--ink)' : 'var(--line)',
                }}
              >
                {pictures[g.id] && <img src={pictures[g.id]} alt="" style={picture} />}
                <span style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 600 }}>
                  <input type="radio" name="game" checked={g.id === image} onChange={() => setImage(g.id)} />
                  {g.name}
                </span>
                {g.description && (
                  <span style={{ ...dim, display: 'block', fontSize: 13, marginTop: 4 }}>
                    {g.description}
                  </span>
                )}
              </label>
            ))}
          </div>
        </fieldset>
        {game?.ask.map((v) => (
          <Field key={v.key} label={v.name} hint={v.description || undefined}>
            <Input
              value={vars[v.key] ?? ''}
              onChange={(e) => setVars({ ...vars, [v.key]: e.target.value })}
              required
            />
          </Field>
        ))}
      </Form>
    </Panel>
  )
}
/** On the dashboard: an offer, or the place in the queue. */
function Top() {
  const t = useText()
  const { data: d, load } = useData<Mine>('/mine', 10)
  if (!d) return null
  if (!d.servers.length)
    return d.info.open ? (
      <div style={{ marginBottom: 12 }}>
        <Note
          title={t.offer}
          actions={
            <LinkButton size="sm" variant="primary" to={`/x/${ID}/server`}>
              {t.create}
            </LinkButton>
          }
        >
          {fill(t.offerText, {
            memory: formatBytes(d.info.limits.memory),
            disk: formatBytes(d.info.limits.disk),
          })}
        </Note>
      </div>
    ) : null
  const waiting = d.servers.filter((s) => s.place === 'waiting')
  if (!waiting.length) return null
  return (
    <div style={{ ...stack(8), marginBottom: 12 }}>
      {waiting.map((s) => (
        <Note
          key={s.id}
          title={`${s.name}: ${fill(t.number, { n: s.position })}`}
          actions={<Actions s={s} done={load} />}
        >
          <Explain s={s} />
        </Note>
      ))}
    </div>
  )
}
function Overview({ server }: { server: { id: string; status?: string } }) {
  const t = useText()
  const { data: d, load } = useData<{ server: MyServer | null }>(`/servers/${server.id}`, 5)
  const before = useRef(server.status)
  useEffect(() => {
    if (before.current !== server.status) void load()
    before.current = server.status
  }, [server.status])
  const s = d?.server
  if (!s || s.blocked) return null
  if (s.place === 'waiting')
    return (
      <Note title={fill(t.number, { n: s.position })} actions={<Actions s={s} done={load} />}>
        <Explain s={s} />
      </Note>
    )
  // While someone plays, or when the server is off, there is nothing to say.
  if (!s.stopsAt || server.status !== 'running') return null
  return <Timer at={s.stopsAt} ends={s.ends} of={s.of} />
}

// ── Administration ────────────────────────────────────────────────────────
interface AdminData {
  config: Config
  /** Versions of the own pictures, by egg. */
  pictures: Record<string, string>
  images: { id: string; name: string; description: string; features: string[] }[]
  nodes: { id: string; name: string }[]
  servers: {
    server_id: string
    username: string
    name: string
    place: 'off' | 'waiting' | 'on'
    waiting_since: string | null
    on_since: string | null
    empty_since: string | null
    blocked: boolean
    created_at: string
  }[]
  findings: Finding[]
}
function Manage() {
  const t = useText()
  const { data: d, load } = useData<AdminData>('/admin', 10)
  const [tab, setTab] = useState<'servers' | 'findings' | 'settings' | ''>('')
  if (!d) return <Skeleton rows={6} />
  const open = d.findings.filter((f) => f.state === 'open').length
  const now = tab || (d.config.images.length ? 'servers' : 'settings')
  const tabs = [
    ['servers', t.tabServers],
    ['findings', open ? `${t.tabAbuse} (${open})` : t.tabAbuse],
    ['settings', t.tabSettings],
  ] as const
  return (
    <>
      <PageHeader
        title={t.adminTitle}
        description={t.adminHint}
        actions={<LinkButton to={`/p/${ID}/start`}>{t.showStart}</LinkButton>}
      />
      <div role="tablist" style={{ ...row, gap: 6, marginBottom: 16 }}>
        {tabs.map(([k, l]) => (
          <Button
            key={k}
            role="tab"
            aria-selected={now === k}
            variant={now === k ? 'default' : 'ghost'}
            onClick={() => setTab(k)}
          >
            {l}
          </Button>
        ))}
      </div>
      {!d.config.images.length && now !== 'settings' && (
        <div style={{ marginBottom: 12 }}>
          <Note kind="warn" title={t.noGames}>
            {t.noGamesText}
          </Note>
        </div>
      )}
      {now === 'servers' && <Servers d={d} load={load} />}
      {now === 'findings' && <Findings list={d.findings} load={load} />}
      {now === 'settings' && <Settings key="settings" d={d} load={load} />}
    </>
  )
}
const Line = ({ children, actions }: { children: ReactNode; actions?: ReactNode }) => (
  <li
    style={{
      ...row,
      justifyContent: 'space-between',
      padding: '12px 16px',
      marginTop: -1,
      borderTop: '1px solid var(--line)',
    }}
  >
    <div style={{ minWidth: 0, flex: '1 1 260px', overflowWrap: 'anywhere' }}>{children}</div>
    <div style={row}>{actions}</div>
  </li>
)
function Servers({ d, load }: { d: AdminData; load: () => Promise<unknown> }) {
  const t = useText()
  const api = usePluginApi(ID)
  const { busy, run } = useRun()
  const on = d.servers.filter((s) => s.place === 'on').length
  const waiting = d.servers.filter((s) => s.place === 'waiting').length
  return (
    <div style={stack(16)}>
      <Panel>
        <Meter value={on} max={d.config.slots} label={fill(t.live, { running: on, slots: d.config.slots })} />
        <p style={{ ...dim, marginTop: 8 }}>
          {fill(t.live, { running: on, slots: d.config.slots })} · {fill(t.inQueue, { n: waiting })}
        </p>
      </Panel>
      <Panel flush>
        {d.servers.length === 0 && <EmptyState title={t.noServers} hint={t.noServersHint} />}
        <ul style={{ overflow: 'hidden' }}>
          {d.servers.map((s) => (
            <Line
              key={s.server_id}
              actions={
                <>
                  {s.blocked ? (
                    <Badge tone="bad">{t.blocked}</Badge>
                  ) : s.place === 'on' ? (
                    <Badge tone="ok">{s.empty_since ? t.empty : t.inUse}</Badge>
                  ) : s.place === 'waiting' ? (
                    <Badge tone="info">{t.waits}</Badge>
                  ) : (
                    <Badge tone="off">{t.off}</Badge>
                  )}
                  {s.place !== 'off' && (
                    <Button
                      size="sm"
                      busy={busy === s.server_id}
                      onClick={() =>
                        run(
                          s.server_id,
                          async () => (await api('POST', `/admin/servers/${s.server_id}/stop`), load()),
                        )
                      }
                    >
                      {s.place === 'on' ? t.stop : t.takeOut}
                    </Button>
                  )}
                  <LinkButton size="sm" variant="ghost" to={`/servers/${s.server_id}`}>
                    {t.open}
                  </LinkButton>
                </>
              }
            >
              <strong>{s.name}</strong>
              <div style={{ ...dim, fontSize: 13 }}>
                {s.username} · {fill(t.since, { time: formatDate(s.created_at) })}
              </div>
            </Line>
          ))}
        </ul>
      </Panel>
    </div>
  )
}
function Findings({ list, load }: { list: Finding[]; load: () => Promise<unknown> }) {
  const t = useText()
  const api = usePluginApi(ID)
  const { busy, run } = useRun()
  const kinds = { program: t.kindProgram, miner: t.kindMiner, file: t.kindFile, cpu: t.kindCpu }
  const close = (f: Finding, allow: boolean) =>
    run(`${f.id}${allow}`, async () => (await api('POST', `/admin/findings/${f.id}`, { allow }), load()))
  return (
    <Panel flush>
      {list.length === 0 && <EmptyState title={t.noFindings} hint={t.noFindingsHint} />}
      <ul style={{ overflow: 'hidden' }}>
        {list.map((f) => (
          <Line
            key={f.id}
            actions={
              f.state === 'open' ? (
                <>
                  <Button size="sm" busy={busy === `${f.id}false`} onClick={() => close(f, false)}>
                    {f.blocked ? t.unblock : t.close}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    busy={busy === `${f.id}true`}
                    onClick={() => close(f, true)}
                  >
                    {f.blocked ? t.unblockAllow : t.ignore}
                  </Button>
                  <LinkButton size="sm" variant="ghost" to={`/servers/${f.server_id}`}>
                    {t.open}
                  </LinkButton>
                </>
              ) : (
                <Badge tone="off">{f.state === 'allowed' ? t.allowed : t.closedFinding}</Badge>
              )
            }
          >
            <div style={row}>
              <strong>{kinds[f.kind] ?? f.kind}</strong>
              {f.blocked && f.state === 'open' && <Badge tone="bad">{t.blocked}</Badge>}
            </div>
            <code style={{ fontSize: 13 }}>{f.detail}</code>
            <div style={{ ...dim, fontSize: 13 }}>
              {f.server_name} · {f.username} · {formatRelative(f.created_at)}
            </div>
          </Line>
        ))}
      </ul>
    </Panel>
  )
}
/** Makes a picture small enough for the page, whatever was chosen. */
async function shrink(f: File): Promise<string> {
  const b = await createImageBitmap(f)
  const k = Math.min(1, 640 / b.width, 640 / b.height)
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(b.width * k))
  c.height = Math.max(1, Math.round(b.height * k))
  c.getContext('2d')!.drawImage(b, 0, 0, c.width, c.height)
  b.close()
  return c.toDataURL('image/webp', 0.82)
}
/** Name, description and picture of one egg. Everything is saved with the settings. */
function EggLook({
  egg,
  look,
  image,
  onLook,
  onImage,
  onClose,
}: {
  egg: { name: string; description: string }
  look: Look
  image: string | undefined
  onLook: (l: Look) => void
  onImage: (data: string | null) => void
  onClose: () => void
}) {
  const t = useText()
  const file = useRef<HTMLInputElement>(null)
  return (
    <Dialog open onClose={onClose} title={egg.name} description={t.lookHint}>
      <div style={stack(16)}>
        <Field label={t.name}>
          <Input
            value={look.name}
            placeholder={egg.name}
            maxLength={100}
            onChange={(e) => onLook({ ...look, name: e.target.value })}
          />
        </Field>
        <Field label={t.description}>
          <Textarea
            rows={3}
            value={look.description}
            placeholder={egg.description}
            maxLength={1000}
            onChange={(e) => onLook({ ...look, description: e.target.value })}
          />
        </Field>
        <div style={stack(8)}>
          <span style={{ fontWeight: 500 }}>{t.picture}</span>
          {image && <img src={image} alt="" style={{ ...picture, marginBottom: 0, maxWidth: 320 }} />}
          <div style={row}>
            <input
              ref={file}
              type="file"
              accept="image/*"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f)
                  await shrink(f).then(onImage, () => {
                    toast(t.badPicture, { bad: true })
                  })
              }}
            />
            <Button type="button" onClick={() => file.current?.click()}>
              {image ? t.changePicture : t.choosePicture}
            </Button>
            {image && (
              <Button type="button" variant="ghost" onClick={() => onImage(null)}>
                {t.removePicture}
              </Button>
            )}
          </div>
        </div>
        <div style={{ ...row, justifyContent: 'flex-end' }}>
          <Button type="button" variant="primary" onClick={onClose}>
            {t.done}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
function Settings({ d, load }: { d: AdminData; load: () => Promise<unknown> }) {
  const t = useText()
  const api = usePluginApi(ID)
  const { busy, run } = useRun()
  const [c, setC] = useState(d.config)
  const [edit, setEdit] = useState('')
  const saved = usePictures(Object.values(d.pictures).join(''))
  /** New pictures until they are saved. Null removes one. */
  const [fresh, setFresh] = useState<Record<string, string | null>>({})
  const imageOf = (id: string) => (id in fresh ? (fresh[id] ?? undefined) : saved[id])
  const save = async () => {
    for (const [id, data] of Object.entries(fresh)) await api('PUT', `/admin/pictures/${id}`, { data })
    setFresh({})
    setC(await api<Config>('PUT', '/admin/config', c))
    await load()
  }
  const egg = d.images.find((i) => i.id === edit)
  const feature = (k: string) => (
    <Checkbox
      key={k}
      label={t[`f_${k}` as keyof typeof t]}
      checked={!c.off.includes(k)}
      onChange={(e) => set('off', e.target.checked ? c.off.filter((x) => x !== k) : [...c.off, k])}
    />
  )
  const set = <K extends keyof Config>(k: K, v: Config[K]) => setC((o) => ({ ...o, [k]: v }))
  const num = (k: keyof typeof ranges, label: string, hint?: string) => (
    <Field label={label} hint={hint}>
      <Input
        type="number"
        min={ranges[k][0]}
        max={ranges[k][1]}
        value={Number.isNaN(c[k]) ? '' : c[k]}
        onChange={(e) => set(k, e.target.valueAsNumber)}
        required
      />
    </Field>
  )
  const text = (k: 'headline' | 'text' | 'rules', label: string, usual: string, long = true) => (
    <Field label={label}>
      {long ? (
        <Textarea
          rows={3}
          value={c[k]}
          placeholder={usual}
          onChange={(e) => set(k, e.target.value)}
          maxLength={5000}
        />
      ) : (
        <Input value={c[k]} placeholder={usual} onChange={(e) => set(k, e.target.value)} maxLength={120} />
      )}
    </Field>
  )
  return (
    <Form
      submit={t.save}
      onSubmit={async () => {
        await save()
        toast(t.saved)
      }}
    >
      <Panel title={t.gamesTitle} description={t.gamesHint}>
        {d.images.length === 0 && <EmptyState title={t.noEggs} hint={t.noEggsHint} />}
        <div style={grid(240)}>
          {d.images.map((i) => (
            <div key={i.id} style={{ ...stack(6), justifyItems: 'start', alignContent: 'start' }}>
              <Checkbox
                label={c.looks[i.id]?.name || i.name}
                hint={c.looks[i.id]?.description || i.description}
                checked={c.images.includes(i.id)}
                onChange={(e) =>
                  set('images', e.target.checked ? [...c.images, i.id] : c.images.filter((x) => x !== i.id))
                }
              />
              {c.images.includes(i.id) && (
                <div style={{ ...row, paddingLeft: 24 }}>
                  {imageOf(i.id) && (
                    <img src={imageOf(i.id)} alt="" style={{ ...picture, width: 64, marginBottom: 0 }} />
                  )}
                  <Button type="button" size="sm" onClick={() => setEdit(i.id)}>
                    {t.editLook}
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
        {egg && (
          <EggLook
            egg={egg}
            look={c.looks[egg.id] ?? { name: '', description: '' }}
            image={imageOf(egg.id)}
            onLook={(l) => set('looks', { ...c.looks, [egg.id]: l })}
            onImage={(data) => setFresh((o) => ({ ...o, [egg.id]: data }))}
            onClose={() => setEdit('')}
          />
        )}
      </Panel>
      <Panel title={t.sizeTitle} description={t.sizeHint}>
        <div style={grid(190)}>
          {num('memory', t.memoryMb)}
          {num('disk', t.diskMb)}
          {num('cpu', t.cpuPercent, t.cpuHint)}
          {num('backups', t.backups)}
          {num('databases', t.databases)}
          {num('allocations', t.allocations, t.allocationsHint)}
          <Field label={t.node}>
            <Select
              value={c.nodeId}
              onChange={(e) => set('nodeId', e.target.value)}
              options={[
                { value: '', label: t.anyNode },
                ...d.nodes.map((n) => ({ value: n.id, label: n.name })),
              ]}
            />
          </Field>
        </div>
        <div style={{ ...row, marginTop: 14 }}>
          <Button
            type="button"
            busy={busy === 'apply'}
            disabled={!d.servers.length}
            onClick={() =>
              run('apply', async () => {
                await save()
                toast(fill(t.applied, await api('POST', '/admin/apply')))
                await load()
              })
            }
          >
            {t.apply}
          </Button>
        </div>
      </Panel>
      <Panel title={t.featuresTitle} description={t.featuresHint}>
        <div style={stack(16)}>
          <div style={grid(190)}>{Object.keys(features).map(feature)}</div>
          <strong>Minecraft</strong>
          <div style={grid(190)}>{tools.map(feature)}</div>
        </div>
      </Panel>
      <Panel title={t.queueTitle} description={t.queueHint}>
        <div style={grid(190)}>
          {num('perUser', t.perUser)}
          {num('maxServers', t.maxServers, t.zero)}
          {num('slots', t.slots, t.slotsHint)}
          {num('idleMinutes', t.idleMinutes)}
          {num('unknownMinutes', t.unknownMinutes, t.unknownHint)}
          {num('maxHours', t.maxHours, t.zero)}
        </div>
      </Panel>
      <Panel title={t.abuseTitle} description={t.abuseHint}>
        <div style={stack(14)}>
          <Toggle checked={c.block} onChange={(v) => set('block', v)} label={t.block} hint={t.blockHint} />
          <Field label={t.programs} hint={t.programsHint}>
            <Input
              value={c.programs}
              onChange={(e) => set('programs', e.target.value)}
              placeholder="git, ffmpeg"
            />
          </Field>
        </div>
      </Panel>
      <Panel title={t.startTitle} description={t.startHint}>
        <div style={stack(14)}>
          <Toggle checked={c.open} onChange={(v) => set('open', v)} label={t.openLabel} hint={t.openHint} />
          <Toggle
            checked={c.startPage}
            onChange={(v) => set('startPage', v)}
            label={t.startPage}
            hint={t.startPageHint}
          />
          {text('headline', t.headlineLabel, t.headline, false)}
          {text('text', t.textLabel, fill(t.intro, { memory: `${c.memory} MB`, n: c.idleMinutes }))}
          {text('rules', t.rulesTitle, t.rules)}
        </div>
      </Panel>
    </Form>
  )
}
export default {
  slots: { 'dashboard.top': { component: Top }, 'server.top': { component: Overview } },
  pages: { start: Start, server: MyPage, manage: Manage },
}
