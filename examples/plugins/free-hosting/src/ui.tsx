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
import type { Config, Finding, Game, Limits, Look, MyServer, Pages, PublicInfo, Section } from './shared.ts'
import { features, ranges, tools } from './shared.ts'
import { messages } from './texts.ts'

const ID = 'dev.airlink.free-hosting'
const useText = () => useMessages(messages)
const fill = (s: string, v: Record<string, string | number>) =>
  s.replace(/\{(\w+)\}/g, (all, k) => String(v[k] ?? all))
/** Values that every text may use. */
const values = (i: PublicInfo) => ({
  memory: formatBytes(i.limits.memory),
  cpu: `${formatNumber(i.limits.cpu)} %`,
  disk: formatBytes(i.limits.disk),
  minutes: i.idleMinutes,
  servers: i.perUser,
  places: i.slots,
  free: i.free,
})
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
const versionsOf = (i: PublicInfo | null) =>
  i ? [i.banner, ...i.games.map((g) => g.picture)].map((v) => v ?? '').join('') : ''
const picture: CSSProperties = {
  display: 'block',
  width: '100%',
  aspectRatio: '16 / 9',
  objectFit: 'cover',
  borderRadius: 'var(--radius-md, 8px)',
  marginBottom: 12,
}
/** Small pixel art stays sharp and whole. */
function Picture({ src, whole, style }: { src: string; whole?: boolean | undefined; style?: CSSProperties }) {
  const [small, setSmall] = useState(false)
  return (
    <img
      src={src}
      alt=""
      onLoad={(e) => setSmall(Math.max(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight) <= 160)}
      style={{
        ...picture,
        ...(small || whole ? { objectFit: 'contain' } : {}),
        ...(small ? { imageRendering: 'pixelated' } : {}),
        ...style,
      }}
    />
  )
}
/** The games by category. Without categories there is one group without a name. */
function useGroups(i: PublicInfo | null) {
  const t = useText()
  if (!i) return []
  const l = i.page.categories
    .map((c) => ({ ...c, games: i.games.filter((g) => g.category === c.id) }))
    .filter((c) => c.games.length)
  const rest = i.games.filter((g) => !l.some((c) => c.games.includes(g)))
  return rest.length ? [...l, { id: '', name: l.length ? t.otherGames : '', games: rest }] : l
}
const usualTitle = (t: ReturnType<typeof useText>, k: Section['kind']) =>
  ({ facts: t.everyServer, games: t.games, steps: t.how, rules: t.rulesTitle, text: t.ownText })[k]
function Sections({
  info: d,
  page,
  pictures,
}: {
  info: PublicInfo
  page: 'start' | 'mine'
  pictures: Record<string, string>
}) {
  const t = useText()
  const v = values(d)
  const groups = useGroups(d)
  const steps = d.page.steps.length ? d.page.steps : [t.step1, t.step2, t.step3]
  const body = (s: Section) => {
    if (s.kind === 'facts') return <Facts l={d.limits} idle={d.idleMinutes} />
    if (s.kind === 'steps')
      return (
        <ol style={{ ...grid(240), listStyle: 'none' }}>
          {steps.map((x, i) => (
            <li key={i} style={{ ...card, display: 'flex', gap: 12 }}>
              <span aria-hidden style={{ ...dim, fontWeight: 600, userSelect: 'none' }}>
                {i + 1}
              </span>
              <span style={{ whiteSpace: 'pre-wrap', minWidth: 0, overflowWrap: 'anywhere' }}>
                {fill(x, v)}
              </span>
            </li>
          ))}
        </ol>
      )
    if (s.kind === 'games')
      return (
        <div style={stack(24)}>
          {groups.map((c) => (
            <div key={c.id} style={stack(10)}>
              {c.name && <h3 style={{ ...dim, fontWeight: 500 }}>{c.name}</h3>}
              <ul style={grid(260)}>
                {c.games.map((g) => (
                  <li key={g.id} style={card}>
                    {pictures[g.id] && <Picture src={pictures[g.id]!} whole={g.whole} />}
                    <strong>{g.name}</strong>
                    {g.description && <p style={{ ...dim, fontSize: 14, marginTop: 4 }}>{g.description}</p>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )
    return (
      <div style={{ ...stack(10), justifyItems: 'start', maxWidth: 720 }}>
        <p style={{ ...dim, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {fill(s.kind === 'rules' ? d.page.rules || t.rules : s.text, v)}
        </p>
        {s.link &&
          (s.link.startsWith('/') ? (
            <LinkButton to={s.link}>{s.linkText || s.link}</LinkButton>
          ) : (
            <a href={s.link} target="_blank" rel="noreferrer" style={{ textDecoration: 'underline' }}>
              {s.linkText || s.link}
            </a>
          ))}
      </div>
    )
  }
  return d.page.sections
    .filter((s) => s[page] && (s.kind !== 'games' || d.games.length))
    .map((s) => (
      <section key={s.id} style={stack(14)}>
        {(s.title || s.kind !== 'text') && <h2>{fill(s.title || usualTitle(t, s.kind), v)}</h2>}
        {body(s)}
      </section>
    ))
}

// ── Start page for visitors ───────────────────────────────────────────────
function Start({ skip }: { skip: () => void }) {
  const t = useText()
  const panel = usePanel()
  const { data: d, error } = useData<PublicInfo>('/public', 15)
  const pictures = usePictures(versionsOf(d))
  const off = d?.startPage === false || (!d && !!error)
  useEffect(() => {
    if (off && !panel.signedIn) skip()
  }, [off])
  if (!d) return <Skeleton rows={6} />
  const go = panel.signedIn ? `/x/${ID}/server` : panel.registration ? '/register' : '/login'
  const v = values(d)
  const p = d.page
  return (
    <div style={stack(48)}>
      <section
        style={{
          display: 'grid',
          gap: 40,
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))',
          alignItems: 'center',
          padding: '56px 0 0',
        }}
      >
        <div
          style={{
            ...stack(18),
            justifyItems: 'start',
            maxWidth: 720,
            gridColumn: pictures.banner ? 'auto' : '1 / -1',
          }}
        >
          <h1
            style={{
              fontSize: 'clamp(32px, 6vw, 52px)',
              lineHeight: 1.08,
              letterSpacing: '-0.02em',
              overflowWrap: 'anywhere',
            }}
          >
            {fill(p.headline || t.headline, v)}
          </h1>
          <p style={{ ...dim, fontSize: 18, whiteSpace: 'pre-wrap' }}>{fill(p.text || t.intro, v)}</p>
          <div style={row}>
            <LinkButton to={go} variant="primary">
              {fill(p.button || t.getServer, v)}
            </LinkButton>
            {!d.open && <Badge tone="warn">{t.closedShort}</Badge>}
          </div>
          {p.showPlaces && (
            <p style={{ ...dim, fontSize: 14 }}>
              {v.free ? fill(v.free === 1 ? t.placeFree : t.placesFree, { n: v.free }) : t.noPlace}
              {d.waiting > 0 && ` · ${fill(t.inQueue, { n: d.waiting })}`}
            </p>
          )}
        </div>
        {pictures.banner && (
          <Picture src={pictures.banner} style={{ marginBottom: 0, borderRadius: 'var(--radius-lg)' }} />
        )}
      </section>
      <Sections info={d} page="start" pictures={pictures} />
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
  const pictures = usePictures(versionsOf(d?.info ?? null))
  if (!d) return <Skeleton rows={5} />
  const { page } = d.info
  const many = d.info.perUser > 1
  const v = values(d.info)
  return (
    <>
      <PageHeader
        title={fill(page.mineTitle || (many ? t.titleMany : t.title), v)}
        description={fill(page.mineText || (many ? t.pageHintMany : t.pageHint), v)}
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
          <Create key={d.servers.length} info={d.info} pictures={pictures} done={load} />
        )}
        <Sections info={d.info} page="mine" pictures={pictures} />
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
/** One game to pick. The whole card is the button, and the chosen one has a check mark. */
function Choice({
  game: g,
  picture: src,
  on,
  onPick,
}: {
  game: Game
  picture: string | undefined
  on: boolean
  onPick: () => void
}) {
  const [over, setOver] = useState(false)
  const [focus, setFocus] = useState(false)
  return (
    <label
      onPointerEnter={() => setOver(true)}
      onPointerLeave={() => setOver(false)}
      style={{
        ...card,
        position: 'relative',
        display: 'block',
        padding: 12,
        cursor: 'pointer',
        transition: 'border-color .12s, background-color .12s, box-shadow .12s',
        background: on || over ? 'var(--raise)' : 'var(--panel)',
        borderColor: on ? 'var(--ink)' : 'var(--line)',
        boxShadow: on ? '0 0 0 1px var(--ink)' : 'none',
        outline: focus ? '2px solid var(--ink)' : 'none',
        outlineOffset: 3,
      }}
    >
      <input
        type="radio"
        name="game"
        checked={on}
        onChange={onPick}
        onFocus={(e) => setFocus(e.target.matches(':focus-visible'))}
        onBlur={() => setFocus(false)}
        style={{ position: 'absolute', opacity: 0, width: 1, height: 1, pointerEvents: 'none' }}
      />
      {src && <Picture src={src} whole={g.whole} />}
      <span style={{ display: 'flex', gap: 10, alignItems: 'center', minHeight: 22 }}>
        <strong style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{g.name}</strong>
        <svg
          aria-hidden
          viewBox="0 0 22 22"
          width="22"
          height="22"
          style={{
            flex: 'none',
            opacity: on ? 1 : 0,
            transform: on ? 'none' : 'scale(.7)',
            transition: '.12s',
          }}
        >
          <circle cx="11" cy="11" r="11" fill="var(--ink)" />
          <path
            d="M6.5 11.5l3 3 6-6.5"
            fill="none"
            stroke="var(--panel)"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      {g.description && (
        <span style={{ ...dim, display: 'block', fontSize: 13, marginTop: 4 }}>{g.description}</span>
      )}
    </label>
  )
}
function Create({
  info,
  pictures,
  done,
}: {
  info: PublicInfo
  pictures: Record<string, string>
  done: () => Promise<unknown>
}) {
  const t = useText()
  const api = usePluginApi(ID)
  const [name, setName] = useState('')
  const [image, setImage] = useState('')
  const [vars, setVars] = useState<Record<string, string>>({})
  const groups = useGroups(info)
  const game = info.games.find((g) => g.id === image) ?? groups[0]?.games[0]
  const group = groups.find((c) => game && c.games.includes(game))
  const v = values(info)
  const choose = (id: string) => {
    setImage(id)
    setVars({})
  }
  if (!info.open || !info.games.length)
    return (
      <Panel>
        <EmptyState title={t.closed} hint={t.closedHint} />
      </Panel>
    )
  return (
    <Panel
      title={fill(info.page.createTitle || t.createTitle, v)}
      description={fill(info.page.createText || t.createHint, v)}
    >
      <Form
        submit={t.create}
        onSubmit={async () => {
          await api('POST', '/mine', { name, image: game?.id, variables: vars })
          toast(t.created)
          await done()
        }}
      >
        <Field label={t.name}>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required />
        </Field>
        <fieldset style={stack(8)}>
          <legend style={{ marginBottom: 8, fontWeight: 500 }}>{t.game}</legend>
          {groups.length > 1 && (
            <div role="group" aria-label={t.category} style={{ ...row, gap: 6, marginBottom: 4 }}>
              {groups.map((c) => (
                <Button
                  key={c.id}
                  type="button"
                  size="sm"
                  aria-pressed={c === group}
                  variant={c === group ? 'default' : 'ghost'}
                  onClick={() => c !== group && choose(c.games[0]!.id)}
                >
                  {c.name}
                </Button>
              ))}
            </div>
          )}
          <div style={grid(230)}>
            {group?.games.map((g) => (
              <Choice
                key={g.id}
                game={g}
                picture={pictures[g.id]}
                on={g === game}
                onPick={() => choose(g.id)}
              />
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
    return d.info.open && d.info.page.showOffer ? (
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
function Overview({
  server,
}: {
  server: { id: string; status?: string; usage?: { players: number | null } | null }
}) {
  const t = useText()
  const api = usePluginApi(ID)
  const { busy, run } = useRun()
  const { data: d, load } = useData<{
    server: MyServer | null
    other: { position: number; waiting: number } | null
  }>(`/servers/${server.id}`, 5)
  const players = server.usage?.players ?? 0
  const now = `${server.status} ${players}`
  const before = useRef(now)
  useEffect(() => {
    if (before.current !== now) void load()
    before.current = now
  }, [now])
  const s = d?.server
  if (d?.other)
    return (
      <Note
        title={fill(t.number, { n: d.other.position })}
        actions={
          <Button
            busy={!!busy}
            onClick={() =>
              run('leave', async () => (await api('POST', `/servers/${server.id}/leave`), load()))
            }
          >
            {t.leave}
          </Button>
        }
      >
        {t.otherWaits}
      </Note>
    )
  if (!s || s.blocked) return null
  if (s.place === 'waiting')
    return (
      <Note title={fill(t.number, { n: s.position })} actions={<Actions s={s} done={load} />}>
        <Explain s={s} />
      </Note>
    )
  // While someone plays, or when the server is off, there is nothing to say.
  if (!s.stopsAt || server.status !== 'running' || (players > 0 && s.ends === 'empty')) return null
  return <Timer at={s.stopsAt} ends={s.ends} of={s.of} />
}

// ── Administration ────────────────────────────────────────────────────────
interface AdminData {
  config: Config
  /** Versions of the own pictures, by egg. */
  pictures: Record<string, string>
  images: { id: string; name: string; description: string; features: string[] }[]
  nodes: { id: string; name: string; memory: number }[]
  places: PublicInfo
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
  const [tab, setTab] = useState<'servers' | 'findings' | 'settings' | 'pages' | ''>('')
  if (!d) return <Skeleton rows={6} />
  const open = d.findings.filter((f) => f.state === 'open').length
  const now = tab || (d.config.images.length ? 'servers' : 'settings')
  const tabs = [
    ['servers', t.tabServers],
    ['findings', open ? `${t.tabAbuse} (${open})` : t.tabAbuse],
    ['settings', t.tabSettings],
    ['pages', t.tabPages],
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
      {!d.config.images.length && ['servers', 'findings'].includes(now) && (
        <div style={{ marginBottom: 12 }}>
          <Note kind="warn" title={t.noGames}>
            {t.noGamesText}
          </Note>
        </div>
      )}
      {now === 'servers' && <Servers d={d} load={load} />}
      {now === 'findings' && <Findings list={d.findings} load={load} />}
      {(now === 'settings' || now === 'pages') && (
        <Settings key={now} pages={now === 'pages'} d={d} load={load} />
      )}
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
  const live = fill(t.live, { running: on, slots: on + d.places.free })
  return (
    <div style={stack(16)}>
      <Panel>
        <Meter value={on} max={Math.max(1, on + d.places.free)} label={live} />
        <p style={{ ...dim, marginTop: 8 }}>
          {live} · {fill(t.inQueue, { n: waiting })}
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
/** Makes a picture small enough for the page, whatever was chosen. Small ones stay exact. */
async function shrink(f: File, most = 640): Promise<string> {
  const b = await createImageBitmap(f)
  const c = document.createElement('canvas')
  let k = Math.min(1, most / b.width, most / b.height)
  const exact = Math.max(b.width, b.height) <= 160
  for (;;) {
    c.width = Math.max(1, Math.round(b.width * k))
    c.height = Math.max(1, Math.round(b.height * k))
    c.getContext('2d')!.drawImage(b, 0, 0, c.width, c.height)
    const data = exact ? c.toDataURL('image/png') : c.toDataURL('image/webp', 0.82)
    if (data.length < 290_000 || c.width < 64) {
      b.close()
      return data
    }
    k *= 0.8
  }
}
/** Shows a picture and lets people choose, change or remove it. */
function PictureField({
  label,
  image,
  whole,
  most,
  onImage,
}: {
  label: string
  image: string | undefined
  whole?: boolean
  most?: number
  onImage: (data: string | null) => void
}) {
  const t = useText()
  const file = useRef<HTMLInputElement>(null)
  return (
    <div style={stack(8)}>
      <span style={{ fontWeight: 500 }}>{label}</span>
      {image && <Picture key={image} src={image} whole={whole} style={{ marginBottom: 0, maxWidth: 320 }} />}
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
              await shrink(f, most).then(onImage, () => {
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
  )
}
/** Buttons to sort a list and to take something out of it. */
function Sort<T>({
  list,
  i,
  onChange,
  fixed,
}: {
  list: T[]
  i: number
  onChange: (l: T[]) => void
  fixed?: boolean
}) {
  const t = useText()
  const move = (to: number) => {
    const l = list.filter((_, n) => n !== i)
    l.splice(to, 0, list[i]!)
    onChange(l)
  }
  const button = (label: string, sign: string, off: boolean, f: () => void) => (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      aria-label={label}
      title={label}
      disabled={off}
      onClick={f}
    >
      {sign}
    </Button>
  )
  return (
    <span style={{ display: 'flex', flex: 'none' }}>
      {button(t.up, '↑', i === 0, () => move(i - 1))}
      {button(t.down, '↓', i === list.length - 1, () => move(i + 1))}
      {!fixed && button(t.removePicture, '✕', false, () => onChange(list.filter((_, n) => n !== i)))}
    </span>
  )
}
const newId = () => Math.random().toString(36).slice(2, 12)
/** All sections, each with its title, its content and where it is shown. */
function SectionList({
  list,
  onChange,
  content,
}: {
  list: Section[]
  onChange: (l: Section[]) => void
  content: (s: Section, change: (p: Partial<Section>) => void) => ReactNode
}) {
  const t = useText()
  const [open, setOpen] = useState('')
  return (
    <div style={stack(10)}>
      {list.map((s, i) => {
        const change = (p: Partial<Section>) => onChange(list.map((x) => (x === s ? { ...x, ...p } : x)))
        const usual = usualTitle(t, s.kind)
        return (
          <section key={s.id} aria-label={s.title || usual} style={{ ...card, padding: '10px 14px' }}>
            <div style={row}>
              <div style={{ ...row, flex: '1 1 200px', minWidth: 0, overflowWrap: 'anywhere' }}>
                <strong style={{ minWidth: 0 }}>{s.title || usual}</strong>
                {!s.start && !s.mine && <Badge tone="off">{t.hidden}</Badge>}
              </div>
              <div style={{ ...row, gap: 16 }}>
                <Checkbox
                  label={t.startTitle}
                  checked={s.start}
                  onChange={(e) => change({ start: e.target.checked })}
                />
                {s.kind !== 'games' && (
                  <Checkbox
                    label={t.minePage}
                    checked={s.mine}
                    onChange={(e) => change({ mine: e.target.checked })}
                  />
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <Sort list={list} i={i} onChange={onChange} fixed={s.kind !== 'text'} />
                <Button
                  type="button"
                  size="sm"
                  aria-expanded={open === s.id}
                  onClick={() => setOpen(open === s.id ? '' : s.id)}
                >
                  {open === s.id ? t.done : t.editLook}
                </Button>
              </div>
            </div>
            {open === s.id && (
              <div
                style={{ ...stack(14), marginTop: 12, paddingTop: 14, borderTop: '1px solid var(--line)' }}
              >
                <Field label={t.titleLabel}>
                  <Input
                    value={s.title}
                    placeholder={s.kind === 'text' ? '' : usual}
                    maxLength={120}
                    onChange={(e) => change({ title: e.target.value })}
                  />
                </Field>
                {content(s, change)}
              </div>
            )}
          </section>
        )
      })}
      <div>
        <Button
          type="button"
          onClick={() => {
            const id = newId()
            onChange([
              ...list,
              { id, kind: 'text', start: true, mine: false, title: '', text: '', link: '', linkText: '' },
            ])
            setOpen(id)
          }}
        >
          {t.addText}
        </Button>
      </div>
    </div>
  )
}
const noLook: Look = { name: '', description: '', category: '', whole: false }
/** Name, description, category and picture of one egg. Everything is saved with the settings. */
function EggLook({
  egg,
  look,
  image,
  categories,
  onLook,
  onImage,
  onClose,
}: {
  egg: { name: string; description: string }
  look: Look
  image: string | undefined
  categories: Pages['categories']
  onLook: (l: Look) => void
  onImage: (data: string | null) => void
  onClose: () => void
}) {
  const t = useText()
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
        {categories.length > 0 && (
          <Field label={t.category}>
            <Select
              value={categories.some((c) => c.id === look.category) ? look.category : ''}
              onChange={(e) => onLook({ ...look, category: e.target.value })}
              options={[
                { value: '', label: t.noCategory },
                ...categories.map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
          </Field>
        )}
        <PictureField label={t.picture} image={image} whole={look.whole} onImage={onImage} />
        {image && (
          <Toggle
            checked={!!look.whole}
            onChange={(whole) => onLook({ ...look, whole })}
            label={t.whole}
            hint={t.wholeHint}
          />
        )}
        <div style={{ ...row, justifyContent: 'flex-end' }}>
          <Button type="button" variant="primary" onClick={onClose}>
            {t.done}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
function Settings({ d, load, pages }: { d: AdminData; load: () => Promise<unknown>; pages: boolean }) {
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
  type Words =
    'headline' | 'text' | 'button' | 'rules' | 'mineTitle' | 'mineText' | 'createTitle' | 'createText'
  const text = (k: Words, label: string, usual: string, long = true) => (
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
  const submit = async () => {
    await save()
    toast(t.saved)
  }
  const usual = [t.step1, t.step2, t.step3]
  const steps = c.steps.length ? c.steps : usual
  const content = (s: Section, change: (p: Partial<Section>) => void) => {
    if (s.kind === 'facts') return <p style={dim}>{t.factsFrom}</p>
    if (s.kind === 'games') return <p style={dim}>{t.gamesFrom}</p>
    if (s.kind === 'rules') return text('rules', t.content, t.rules)
    if (s.kind === 'steps')
      return (
        <div style={stack(10)}>
          <span style={{ fontWeight: 500 }}>{t.content}</span>
          {steps.map((s, i) => (
            <div key={i} style={{ ...row, flexWrap: 'nowrap', alignItems: 'start' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <Textarea
                  aria-label={fill(t.step, { n: i + 1 })}
                  rows={2}
                  value={s}
                  maxLength={500}
                  onChange={(e) =>
                    set(
                      'steps',
                      steps.map((x, n) => (n === i ? e.target.value : x)),
                    )
                  }
                />
              </div>
              <Sort list={steps} i={i} onChange={(l) => set('steps', l)} />
            </div>
          ))}
          <div style={row}>
            <Button type="button" disabled={steps.length >= 12} onClick={() => set('steps', [...steps, ''])}>
              {t.addStep}
            </Button>
            {c.steps.length > 0 && (
              <Button type="button" variant="ghost" onClick={() => set('steps', [])}>
                {t.usual}
              </Button>
            )}
          </div>
        </div>
      )
    return (
      <>
        <Field label={t.content}>
          <Textarea
            rows={3}
            value={s.text}
            maxLength={5000}
            onChange={(e) => change({ text: e.target.value })}
          />
        </Field>
        <div style={grid(220)}>
          <Field label={t.linkLabel} hint={t.linkHint}>
            <Input
              value={s.link}
              maxLength={500}
              pattern="(https?://|/).*"
              onChange={(e) => change({ link: e.target.value })}
            />
          </Field>
          <Field label={t.linkTextLabel}>
            <Input value={s.linkText} maxLength={60} onChange={(e) => change({ linkText: e.target.value })} />
          </Field>
        </div>
      </>
    )
  }
  if (pages)
    return (
      <Form submit={t.save} onSubmit={submit}>
        <p style={dim}>{t.fillHint}</p>
        <Panel title={t.topStart} description={t.startHint}>
          <div style={stack(14)}>
            {text('headline', t.headlineLabel, t.headline, false)}
            {text('text', t.textLabel, t.intro)}
            {text('button', t.buttonLabel, t.getServer, false)}
            <Toggle checked={c.showPlaces} onChange={(v) => set('showPlaces', v)} label={t.showPlaces} />
            <PictureField
              label={t.banner}
              image={imageOf('banner')}
              most={1200}
              onImage={(data) => setFresh((o) => ({ ...o, banner: data }))}
            />
          </div>
        </Panel>
        <Panel title={t.topMine} description={t.minePageHint}>
          <div style={stack(14)}>
            {text('mineTitle', t.headlineLabel, c.perUser > 1 ? t.titleMany : t.title, false)}
            {text('mineText', t.textLabel, c.perUser > 1 ? t.pageHintMany : t.pageHint)}
            {text('createTitle', t.createTitleLabel, t.createTitle, false)}
            {text('createText', t.createTextLabel, t.createHint)}
          </div>
        </Panel>
        <Panel title={t.dashboard} description={t.dashboardHint}>
          <Toggle
            checked={c.showOffer}
            onChange={(v) => set('showOffer', v)}
            label={t.showOffer}
            hint={t.showOfferHint}
          />
        </Panel>
        <Panel title={t.sectionsTitle} description={t.sectionsHint}>
          <SectionList list={c.sections} onChange={(l) => set('sections', l)} content={content} />
        </Panel>
      </Form>
    )
  return (
    <Form submit={t.save} onSubmit={submit}>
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
                    <Picture
                      key={imageOf(i.id)}
                      src={imageOf(i.id)!}
                      whole={c.looks[i.id]?.whole}
                      style={{ width: 64, marginBottom: 0 }}
                    />
                  )}
                  <Button type="button" size="sm" onClick={() => setEdit(i.id)}>
                    {t.editLook}
                  </Button>
                  <span style={{ ...dim, fontSize: 13 }}>
                    {c.categories.find((x) => x.id === c.looks[i.id]?.category)?.name}
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
        {egg && (
          <EggLook
            egg={egg}
            look={{ ...noLook, ...c.looks[egg.id] }}
            image={imageOf(egg.id)}
            categories={c.categories}
            onLook={(l) => set('looks', { ...c.looks, [egg.id]: l })}
            onImage={(data) => setFresh((o) => ({ ...o, [egg.id]: data }))}
            onClose={() => setEdit('')}
          />
        )}
      </Panel>
      <Panel title={t.categoriesTitle} description={t.categoriesHint}>
        <div style={{ ...stack(8), maxWidth: 520 }}>
          {c.categories.map((x, i) => (
            <div key={x.id} style={{ ...row, flexWrap: 'nowrap' }}>
              <Input
                aria-label={t.categoryName}
                value={x.name}
                maxLength={60}
                required
                autoFocus={!x.name}
                onChange={(e) =>
                  set(
                    'categories',
                    c.categories.map((y) => (y === x ? { ...x, name: e.target.value } : y)),
                  )
                }
              />
              <Sort list={c.categories} i={i} onChange={(l) => set('categories', l)} />
            </div>
          ))}
          <div>
            <Button
              type="button"
              onClick={() => set('categories', [...c.categories, { id: newId(), name: '' }])}
            >
              {t.addCategory}
            </Button>
          </div>
        </div>
      </Panel>
      <Panel title={t.sizeTitle} description={t.sizeHint}>
        <div style={grid(190)}>
          {num('memory', t.memoryMb)}
          {num('disk', t.diskMb)}
          {num('cpu', t.cpuPercent, t.cpuHint)}
          {num('backups', t.backups)}
          {num('databases', t.databases)}
          {num('allocations', t.allocations, t.allocationsHint)}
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
      <Panel title={t.nodesTitle} description={t.nodesHint}>
        {d.nodes.length === 0 && <p style={dim}>{t.noNodes}</p>}
        <div style={stack(10)}>
          {d.nodes.map((n) => {
            const now = c.nodes ? c.nodes[n.id] : c.share
            const change = (v: number | undefined) => {
              const all = c.nodes ?? Object.fromEntries(d.nodes.map((x) => [x.id, c.share]))
              const { [n.id]: _, ...rest } = all
              set('nodes', v === undefined ? rest : { ...rest, [n.id]: v })
            }
            const part = (n.memory * (now || 0)) / 100
            const places = Math.floor(part / (c.memory * 1024 ** 2)) || 0
            return (
              <div key={n.id} style={{ ...card, ...row, padding: '10px 14px' }}>
                <div style={{ flex: '1 1 180px', minWidth: 0, overflowWrap: 'anywhere' }}>
                  <Checkbox
                    label={n.name}
                    checked={now !== undefined}
                    onChange={(e) => change(e.target.checked ? c.share : undefined)}
                  />
                </div>
                {now !== undefined && (
                  <>
                    <span style={{ ...dim, fontSize: 13 }}>
                      {n.memory
                        ? fill(t.nodeRoom, { part: formatBytes(part), all: formatBytes(n.memory), n: places })
                        : t.nodeUnknown}
                    </span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6, width: 110 }}>
                      <Input
                        type="number"
                        aria-label={fill(t.nodeShare, { name: n.name })}
                        min={1}
                        max={1000}
                        value={Number.isNaN(now) ? '' : now}
                        onChange={(e) => change(e.target.valueAsNumber)}
                        required
                      />
                      %
                    </span>
                  </>
                )}
              </div>
            )
          })}
        </div>
      </Panel>
      <Panel title={t.othersTitle} description={t.othersHint}>
        <div style={stack(14)}>
          <Toggle
            checked={c.queueOthers}
            onChange={(v) => set('queueOthers', v)}
            label={t.queueOthers}
            hint={t.queueOthersHint}
          />
          {c.queueOthers && <div style={grid(260)}>{num('othersShare', t.othersShare)}</div>}
        </div>
      </Panel>
      <Panel title={t.queueTitle} description={t.queueHint}>
        <div style={grid(190)}>
          {num('perUser', t.perUser)}
          {num('maxServers', t.maxServers, t.zero)}
          {num('slots', t.slots, t.zero)}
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
        </div>
      </Panel>
    </Form>
  )
}
export default {
  slots: { 'dashboard.top': { component: Top }, 'server.top': { component: Overview } },
  pages: { start: Start, server: MyPage, manage: Manage },
}
