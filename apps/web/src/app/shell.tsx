import { Link, Outlet, useNavigate, useRouterState } from '@tanstack/react-router'
import {
  Activity,
  Archive,
  Bell,
  Bot,
  Boxes,
  CalendarClock,
  ChevronLeft,
  CircleHelp,
  CloudUpload,
  Cpu,
  Database,
  FileClock,
  FileCog,
  Files,
  Gauge,
  GitBranch,
  Globe,
  HardDrive,
  History,
  House,
  LayoutGrid,
  LifeBuoy,
  ListTodo,
  LogOut,
  type LucideIcon,
  Megaphone,
  Menu as MenuIcon,
  Monitor,
  Moon,
  Network,
  Package,
  PlugZap,
  Puzzle,
  Radar,
  ScrollText,
  Search,
  Server,
  Settings,
  Shield,
  SlidersHorizontal,
  Sun,
  Swords,
  Terminal,
  Ticket,
  TriangleAlert,
  User,
  Users,
  Webhook,
  Wrench,
} from 'lucide-react'
import { lazy, type ReactNode, Suspense, useEffect, useState } from 'react'
import { api, refresh, useApi } from '../lib/api.ts'
import { ago } from '../lib/format.ts'
import { t, useLocale } from '../lib/i18n.ts'
import { useConnection } from '../lib/live.ts'
import { go, place } from '../lib/place.ts'
import { useMode, usePrefs } from '../lib/prefs.ts'
import { part } from '../lib/theme.ts'
import {
  buttonClass,
  clsx,
  Dialog,
  EmptyState,
  IconButton,
  Menu,
  Note,
  Segmented,
  Skeleton,
  store,
  useAction,
} from '../ui/core.tsx'
import { Elevate } from './elevate.tsx'
import { JobDialog, TaskTray } from './jobs.tsx'
import { notificationText } from './notifications.ts'
import { useTabs } from './plugins.tsx'
import { label, loadLook, previewTheme, savePrefs, signOut, useCan, useLook, useMe } from './session.tsx'

const Palette_ = lazy(() => import('./palette.tsx'))
export const paletteOpen = store(false)
export const shortcutsOpen = store(false)
export interface Entry {
  to: string
  label: string
  icon: LucideIcon
  exact?: boolean
  badge?: number
}
export interface Group {
  label: string | null
  items: Entry[]
}
/** The server whose pages the sidebar shows. Set by the server layout. */
export const currentServer = store<{
  id: string
  name: string
  can: (p: string) => boolean
  tools: Record<string, boolean>
  minecraft: boolean
  proxy: boolean
  relation: string
} | null>(null)

export function useGlobalNav(): Group[] {
  const can = useCan()
  const me = useMe()
  const look = useLook()
  const locale = useLocale()
  return [
    {
      label: null,
      items: [
        { to: '/', label: t('Servers'), icon: LayoutGrid, exact: true },
        ...(look.features?.tickets === false
          ? []
          : [{ to: '/tickets', label: t('Support'), icon: LifeBuoy }]),
        ...look.plugins.flatMap((p) =>
          p.pages
            .filter((x) => x.scope === 'user')
            .map((x) => ({ to: `/x/${p.id}/${x.path}`, label: label(x.label, locale), icon: Puzzle })),
        ),
        ...(me.adminPermissions.length
          ? [
              {
                to: can('admin.overview.read') ? '/admin' : adminStart(can),
                label: t('Administration'),
                icon: Shield,
              },
            ]
          : []),
      ],
    },
  ]
}
export const accountNav = (): Group[] => [
  {
    label: t('Account'),
    items: [
      { to: '/account', label: t('Profile'), icon: User, exact: true },
      { to: '/account/security', label: t('Security'), icon: Shield },
      { to: '/account/keys', label: t('API keys'), icon: Bot },
      { to: '/account/ssh', label: t('SSH keys'), icon: Terminal },
      { to: '/account/notifications', label: t('Notifications'), icon: Bell },
      { to: '/account/tasks', label: t('Tasks'), icon: ListTodo },
      { to: '/account/activity', label: t('Activity'), icon: History },
    ],
  },
]
const adminAll = (): (Entry & { need: string; group: string })[] => [
  { to: '/admin', label: t('Overview'), icon: House, exact: true, need: 'admin.overview.read', group: '' },
  { to: '/admin/alerts', label: t('Alerts'), icon: TriangleAlert, need: 'admin.overview.read', group: '' },
  { to: '/admin/analytics', label: t('Analytics'), icon: Gauge, need: 'admin.overview.read', group: '' },
  {
    to: '/admin/servers',
    label: t('Servers'),
    icon: Server,
    need: 'admin.servers.read',
    group: t('Hosting'),
  },
  { to: '/admin/nodes', label: t('Nodes'), icon: Cpu, need: 'admin.nodes.read', group: t('Hosting') },
  { to: '/admin/images', label: t('Eggs'), icon: Boxes, need: 'admin.images.read', group: t('Hosting') },
  {
    to: '/admin/templates',
    label: t('Templates'),
    icon: FileCog,
    need: 'admin.servers.manage',
    group: t('Hosting'),
  },
  {
    to: '/admin/backup-targets',
    label: t('Backup targets'),
    icon: Archive,
    need: 'admin.backups.manage',
    group: t('Infrastructure'),
  },
  {
    to: '/admin/database-hosts',
    label: t('Database hosts'),
    icon: Database,
    need: 'admin.databases.manage',
    group: t('Infrastructure'),
  },
  {
    to: '/admin/domains',
    label: t('Domains'),
    icon: Globe,
    need: 'admin.domains.manage',
    group: t('Infrastructure'),
  },
  {
    to: '/admin/mounts',
    label: t('Mounts'),
    icon: HardDrive,
    need: 'admin.mounts.manage',
    group: t('Infrastructure'),
  },
  { to: '/admin/users', label: t('Users'), icon: Users, need: 'admin.users.read', group: t('People') },
  { to: '/admin/roles', label: t('Roles'), icon: Shield, need: 'admin.roles.read', group: t('People') },
  { to: '/admin/tickets', label: t('Tickets'), icon: Ticket, need: 'admin.tickets.read', group: t('People') },
  {
    to: '/admin/announcements',
    label: t('Announcements'),
    icon: Megaphone,
    need: 'admin.announcements.manage',
    group: t('People'),
  },
  { to: '/admin/radar', label: t('Radar'), icon: Radar, need: 'admin.scanner.read', group: t('Operations') },
  {
    to: '/admin/jobs',
    label: t('Tasks'),
    icon: ListTodo,
    need: 'admin.overview.read',
    group: t('Operations'),
  },
  {
    to: '/admin/audit',
    label: t('Audit log'),
    icon: ScrollText,
    need: 'admin.audit.read',
    group: t('Operations'),
  },
  {
    to: '/admin/webhooks',
    label: t('Webhooks'),
    icon: Webhook,
    need: 'admin.settings.manage',
    group: t('Operations'),
  },
  {
    to: '/admin/extensions',
    label: t('Extensions'),
    icon: Puzzle,
    need: 'admin.extensions.manage',
    group: t('System'),
  },
  {
    to: '/admin/settings',
    label: t('Settings'),
    icon: Settings,
    need: 'admin.settings.read',
    group: t('System'),
  },
  {
    to: '/admin/system',
    label: t('Updates and backups'),
    icon: CloudUpload,
    need: 'admin.settings.read',
    group: t('System'),
  },
  { to: '/admin/migrations', label: t('Migration'), icon: FileClock, need: '*', group: t('System') },
]
const adminStart = (can: (p: string) => boolean) => adminAll().find((e) => can(e.need))?.to ?? '/admin'
export function useAdminNav(): Group[] {
  const can = useCan()
  const look = useLook()
  const locale = useLocale()
  const all = can('admin.settings.manage') && can('admin.users.manage') && can('admin.nodes.manage')
  const groups: Group[] = []
  for (const e of adminAll())
    if (e.need === '*' ? all : can(e.need)) {
      const g = groups.find((x) => x.label === (e.group || null))
      if (g) g.items.push(e)
      else groups.push({ label: e.group || null, items: [e] })
    }
  const extra = look.plugins.flatMap((p) =>
    p.pages
      .filter((x) => x.scope === 'admin' && (!x.permission || can(x.permission)))
      .map((x) => ({ to: `/admin/x/${p.id}/${x.path}`, label: label(x.label, locale), icon: Puzzle })),
  )
  if (extra.length) groups.push({ label: t('Plugins'), items: extra })
  return groups
}
export function useServerNav(): Group[] {
  const s = currentServer.use()
  const look = useLook()
  const locale = useLocale()
  const tabs = useTabs('server.tab')
  if (!s) return []
  const b = `/servers/${s.id}`
  const on = (tool: string) => s.minecraft && s.tools[tool] !== false
  const f = (x: (Entry | false)[]) => x.filter((e): e is Entry => !!e)
  return [
    {
      label: null,
      items: f([
        s.can('server.console.read') && { to: b, label: t('Console'), icon: Terminal, exact: true },
        s.can('server.files.read') && { to: `${b}/files`, label: t('Files'), icon: Files },
        s.can('server.backups.read') && { to: `${b}/backups`, label: t('Backups'), icon: Archive },
        s.can('server.databases.read') && { to: `${b}/databases`, label: t('Databases'), icon: Database },
        s.can('server.automations.read') && {
          to: `${b}/automations`,
          label: t('Automations'),
          icon: CalendarClock,
        },
      ]),
    },
    ...(s.minecraft
      ? [
          {
            label: 'Minecraft',
            items: f([
              !s.proxy &&
                on('players') &&
                s.can('server.players.read') && { to: `${b}/players`, label: t('Players'), icon: Swords },
              on('content') &&
                s.can('server.content.read') && {
                  to: `${b}/content`,
                  label: t('Plugins and mods'),
                  icon: Package,
                },
              !s.proxy &&
                on('worlds') &&
                s.can('server.files.read') && {
                  to: `${b}/worlds`,
                  label: t('Worlds and packs'),
                  icon: Globe,
                },
              on('configs') &&
                s.can('server.files.read') && {
                  to: `${b}/config`,
                  label: t('Game settings'),
                  icon: SlidersHorizontal,
                },
              on('software') &&
                s.can('server.startup.read') && { to: `${b}/software`, label: t('Software'), icon: Wrench },
              on('performance') &&
                s.can('server.console.read') && {
                  to: `${b}/performance`,
                  label: t('Performance'),
                  icon: Gauge,
                },
            ]),
          },
        ]
      : []),
    {
      label: t('Manage'),
      items: f([
        s.can('server.startup.read') && { to: `${b}/startup`, label: t('Startup'), icon: PlugZap },
        s.can('server.network.read') && { to: `${b}/network`, label: t('Network'), icon: Network },
        s.can('server.git.read') && { to: `${b}/git`, label: 'Git', icon: GitBranch },
        s.can('server.users.read') && { to: `${b}/users`, label: t('People'), icon: Users },
        s.can('server.activity.read') && { to: `${b}/activity`, label: t('Activity'), icon: Activity },
        { to: `${b}/settings`, label: t('Settings'), icon: Settings },
      ]),
    },
    ...(tabs.length || look.plugins.some((p) => p.pages.some((x) => x.scope === 'server'))
      ? [
          {
            label: t('Plugins'),
            items: [
              ...tabs.map((x) => ({ to: `${b}/plugin/${x.id}`, label: x.label, icon: Puzzle })),
              ...look.plugins.flatMap((p) =>
                p.pages
                  .filter((x) => x.scope === 'server' && (!x.permission || s.can(x.permission)))
                  .map((x) => ({
                    to: `${b}/plugin/${p.id}/${x.path}`,
                    label: label(x.label, locale),
                    icon: Puzzle,
                  })),
              ),
            ],
          },
        ]
      : []),
  ].filter((g) => g.items.length)
}
export function useNav() {
  const path = useRouterState({ select: (s) => s.location.pathname })
  const [global, admin, server] = [useGlobalNav(), useAdminNav(), useServerNav()]
  const s = currentServer.use()
  if (path.startsWith('/admin'))
    return { back: { to: '/', label: t('Servers') }, title: t('Administration'), groups: admin, path }
  if (/^\/servers\/(?!new)/.test(path) && s)
    return {
      back: { to: s.relation === 'admin' ? '/admin/servers' : '/', label: t('Servers') },
      title: s.name,
      groups: server,
      path,
    }
  if (path.startsWith('/account'))
    return { back: { to: '/', label: t('Servers') }, title: t('Account'), groups: accountNav(), path }
  return { back: null, title: null, groups: global, path }
}
const isActive = (e: Entry, path: string) =>
  e.exact ? path === e.to : path === e.to || path.startsWith(`${e.to}/`)
function NavList({ groups, path, onPick }: { groups: Group[]; path: string; onPick?: () => void }) {
  return groups.map((g, n) => (
    <div key={g.label ?? n} className="grid gap-px">
      {g.label && <p className="px-2 pt-4 pb-1 text-xs text-dim">{g.label}</p>}
      {g.items.map((e) => (
        <Link
          key={e.to}
          to={e.to}
          activeOptions={{ exact: true }}
          {...(onPick ? { onClick: onPick } : {})}
          aria-current={isActive(e, path) ? 'page' : undefined}
          className="flex min-h-8 items-center gap-2.5 rounded-md px-2 text-dim transition-colors duration-100 hover:bg-raise hover:text-ink aria-[current=page]:bg-raise aria-[current=page]:font-medium aria-[current=page]:text-ink pointer-coarse:min-h-11"
        >
          <e.icon aria-hidden className="size-4 flex-none" />
          <span className="min-w-0 flex-1 truncate">{e.label}</span>
          {!!e.badge && <span className="text-xs">{e.badge}</span>}
        </Link>
      ))}
    </div>
  ))
}
export function Brand() {
  const look = useLook()
  return (
    <Link to="/" className="flex min-w-0 items-center gap-2 px-2 text-lg font-semibold">
      {look.branding.logoUrl ? (
        <img src={look.branding.logoUrl} alt="" className="h-6 max-w-32 object-contain" />
      ) : (
        <svg viewBox="0 0 24 24" className="size-5 flex-none" aria-hidden>
          <path d="M2 21 10 3h4l8 18h-4.6l-1.5-3.6H8L6.5 21zm7.6-7.3h4.7L12 7.9z" fill="currentColor" />
        </svg>
      )}
      <span className="truncate">{look.name}</span>
    </Link>
  )
}
function Bell_() {
  const [open, setOpen] = useState(false)
  const go = useNavigate()
  const q = useApi('/notifications', { query: { limit: 15 } as any })
  const read = useAction(async (ids?: string[]) => {
    await api.post('/notifications/read', { body: ids ? { ids } : {} })
    await refresh('/notifications')
  })
  const unread = q.data?.unread ?? 0
  return (
    <>
      <IconButton
        label={
          unread
            ? t('{n, plural, one {# new notification} other {# new notifications}}', { n: unread })
            : t('Notifications')
        }
        onClick={() => setOpen(true)}
        icon={
          <span className="relative">
            <Bell className="size-4" />
            {unread > 0 && (
              <span aria-hidden className="absolute -end-1 -top-1 size-2 rounded-full bg-info" />
            )}
          </span>
        }
      />
      <Dialog open={open} onClose={() => setOpen(false)} title={t('Notifications')}>
        {q.data?.items.length ? (
          <>
            <ul className="rows -mx-5 border-y">
              {q.data.items.map((n) => {
                const x = notificationText(n)
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      className={clsx(
                        'grid w-full gap-0.5 px-5 py-2.5 text-start hover:bg-raise',
                        n.readAt && 'text-dim',
                      )}
                      onClick={() => {
                        if (!n.readAt) void read.run([n.id])
                        setOpen(false)
                        if (n.link) void go({ to: n.link.startsWith('/') ? n.link : '/' })
                      }}
                    >
                      <span className="flex gap-3">
                        <span className="min-w-0 flex-1 font-medium">{x.title}</span>
                        <span className="flex-none text-sm text-dim">{ago(n.createdAt)}</span>
                      </span>
                      {x.body && <span className="line-clamp-2 text-sm">{x.body}</span>}
                    </button>
                  </li>
                )
              })}
            </ul>
            <div className="mt-3 flex justify-between gap-2">
              <Link
                to="/account/notifications"
                onClick={() => setOpen(false)}
                className={buttonClass('ghost')}
              >
                {t('Settings')}
              </Link>
              {unread > 0 && (
                <button type="button" className={buttonClass()} onClick={() => read.run()}>
                  {t('Mark all as read')}
                </button>
              )}
            </div>
          </>
        ) : (
          <EmptyState
            title={t('Nothing new')}
            hint={t('Crashes, finished backups and replies show up here.')}
          />
        )}
      </Dialog>
    </>
  )
}
function AccountMenu() {
  const me = useMe()
  const { mode } = usePrefs()
  const prefs = usePrefs()
  const set = (m: 'system' | 'dark' | 'light') => () => void savePrefs({ colorMode: m })
  return (
    <Menu
      label={t('Account')}
      trigger={
        <button
          type="button"
          className="flex min-h-9 w-full items-center gap-2 rounded-md px-2 text-start hover:bg-raise"
        >
          <span
            aria-hidden
            className="grid size-6 flex-none place-items-center rounded-full bg-raise text-xs font-medium uppercase"
          >
            {me.username.slice(0, 2)}
          </span>
          <span className="min-w-0 flex-1 truncate">{me.username}</span>
        </button>
      }
      items={[
        { label: t('Account settings'), icon: <User />, to: '/account' },
        '-',
        { label: t('Dark'), icon: <Moon />, checked: mode === 'dark', onClick: set('dark') },
        { label: t('Light'), icon: <Sun />, checked: mode === 'light', onClick: set('light') },
        {
          label: t('Like the system'),
          icon: <Monitor />,
          checked: mode === 'system',
          onClick: set('system'),
        },
        '-',
        {
          label: t('Privacy blur'),
          checked: prefs.blur,
          onClick: () => void savePrefs({ privacyBlur: !prefs.blur }),
        },
        {
          label: t('Task list'),
          checked: prefs.tray,
          onClick: () => void savePrefs({ taskTray: !prefs.tray }),
        },
        { label: t('Keyboard shortcuts'), icon: <CircleHelp />, onClick: () => shortcutsOpen.set(true) },
        '-',
        { label: t('Sign out'), icon: <LogOut />, onClick: () => void signOut() },
      ]}
    />
  )
}
/** Only in the demo build: switches between the two sides of the panel. */
function DemoBar() {
  const admin = useCan()('admin.overview.read')
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border px-3 py-2 text-sm">
      <span className="min-w-0 flex-1 basis-56 text-dim">
        {t('Demo: everything happens in your browser. A reload starts over.')}
      </span>
      <Segmented
        label={t('View')}
        value={admin ? 'admin' : 'user'}
        onChange={(v) => {
          sessionStorage.setItem('airlink.demo', v)
          go('/')
        }}
        options={[
          { value: 'user', label: t('Customer') },
          { value: 'admin', label: t('Administrator') },
        ]}
      />
    </div>
  )
}
function Announcements() {
  const q = useApi('/announcements', {}, { staleTime: 60_000 })
  const hide = useAction(async (id: string) => {
    await api.post('/announcements/{announcementId}/dismiss', { path: { announcementId: id } })
    await refresh('/announcements')
  })
  return (q.data ?? []).map((a) => (
    <Note
      key={a.id}
      kind={
        a.severity === 'critical'
          ? 'bad'
          : a.severity === 'warning'
            ? 'warn'
            : a.severity === 'success'
              ? 'ok'
              : 'info'
      }
      title={a.title}
      actions={
        a.dismissible && (
          <button type="button" className={buttonClass('ghost', 'sm')} onClick={() => hide.run(a.id)}>
            {t('Hide')}
          </button>
        )
      }
    >
      <span className="whitespace-pre-wrap">{a.body}</span>
    </Note>
  ))
}
function Banners() {
  const me = useMe()
  const look = useLook()
  const conn = useConnection()
  const back = useAction(async () => {
    await api.post('/account/stop-impersonating')
    go('/admin/users')
  })
  const preview = previewTheme()
  return (
    <div className="grid gap-2 empty:hidden [&:not(:empty)]:mb-4">
      {conn === 'offline' && (
        <Note kind="warn">{t('No live connection. Values may be old. Your game servers keep running.')}</Note>
      )}
      {me.impersonator && (
        <Note
          kind="warn"
          actions={
            <button type="button" className={buttonClass('default', 'sm')} onClick={() => back.run()}>
              {t('Return to my account')}
            </button>
          }
        >
          {t('You are signed in as {name}. Everything you do is recorded.', { name: me.username })}
        </Note>
      )}
      {look.safeMode && me.adminPermissions.length > 0 && (
        <Note kind="warn">{t('Safe mode is on. Plugins and themes are off.')}</Note>
      )}
      {preview && (
        <Note
          actions={
            <button
              type="button"
              className={buttonClass('default', 'sm')}
              onClick={() => {
                sessionStorage.removeItem('airlink.preview')
                void loadLook()
              }}
            >
              {t('End preview')}
            </button>
          }
        >
          {t('You are previewing a theme. Only you see it.')}
        </Note>
      )}
      {__DEMO__ && <DemoBar />}
      <Announcements />
    </div>
  )
}
const themedNav = (g: Group[], path: string) =>
  g.map((x) => ({
    label: x.label,
    items: x.items.map((e) => ({
      to: e.to,
      label: e.label,
      icon: <e.icon className="size-4" />,
      active: isActive(e, path),
      ...(e.badge ? { badge: e.badge } : {}),
    })),
  }))
function useShortcuts() {
  const go = useNavigate()
  useEffect(() => {
    let g = 0
    const on = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        return paletteOpen.set(!paletteOpen.get())
      }
      const el = e.target as HTMLElement
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        el.closest(
          'input, textarea, select, [contenteditable], .xterm, .cm-editor, [role=dialog], [role=menu]',
        )
      )
        return
      if (e.key === '?') shortcutsOpen.set(true)
      else if (e.key === '/') {
        const s = document.querySelector<HTMLInputElement>('input[type=search]')
        if (s) {
          e.preventDefault()
          s.focus()
        }
      } else if (e.key === 'g') g = Date.now()
      else if (Date.now() - g < 1200) {
        const s = currentServer.get()
        const base = s && place.pathname.startsWith('/servers/') ? `/servers/${s.id}` : null
        const to = {
          s: '/',
          a: '/admin',
          p: '/account',
          t: '/tickets',
          ...(base ? { c: base, f: `${base}/files`, b: `${base}/backups` } : {}),
        }[e.key as 's']
        g = 0
        if (to) void go({ to })
      }
    }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [go])
}
function Shortcuts() {
  const open = shortcutsOpen.use()
  const k = (...keys: string[]) => (
    <span className="flex gap-1">
      {keys.map((x) => (
        <kbd key={x} className="rounded border bg-raise px-1.5 font-mono text-xs">
          {x}
        </kbd>
      ))}
    </span>
  )
  const mod = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘' : 'Ctrl'
  return (
    <Dialog open={open} onClose={() => shortcutsOpen.set(false)} title={t('Keyboard shortcuts')}>
      <dl className="rows">
        {(
          [
            [t('Search servers, pages and actions'), k(mod, 'K')],
            [t('Search this page'), k('/')],
            [t('Go to servers'), k('g', 's')],
            [t('Go to administration'), k('g', 'a')],
            [t('Go to support'), k('g', 't')],
            [t('Go to your account'), k('g', 'p')],
            [t('Console of this server'), k('g', 'c')],
            [t('Files of this server'), k('g', 'f')],
            [t('Backups of this server'), k('g', 'b')],
            [t('Save the open file'), k(mod, 'S')],
            [t('Search in the console or editor'), k(mod, 'F')],
            [t('Earlier console command'), k('↑')],
            [t('This list'), k('?')],
          ] as [string, ReactNode][]
        ).map(([a, b]) => (
          <div key={a} className="flex items-center justify-between gap-4 py-2">
            <dt>{a}</dt>
            <dd>{b}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  )
}
export function Shell() {
  useLocale()
  useMode()
  useShortcuts()
  const nav = useNav()
  const look = useLook()
  const palette = paletteOpen.use()
  const [more, setMore] = useState(false)
  const layout = look.theme?.layout ?? {}
  const [TShell, TSide, TTop] = [part('Shell'), part('Sidebar'), part('Topbar')]
  const head = nav.back && (
    <div className="mb-1 grid gap-0.5 border-b pb-2">
      <Link
        to={nav.back.to}
        className="flex min-h-7 items-center gap-1 rounded-md px-1 text-sm text-dim hover:text-ink"
      >
        <ChevronLeft className="size-4 rtl:rotate-180" />
        {nav.back.label}
      </Link>
      <p className="truncate px-2 font-medium">{nav.title}</p>
    </div>
  )
  const tools = (
    <div className="flex items-center gap-1">
      <IconButton
        label={t('Search')}
        icon={<Search className="size-4" />}
        onClick={() => paletteOpen.set(true)}
      />
      <Bell_ />
    </div>
  )
  const side = TSide ? (
    <TSide
      brand={<Brand />}
      groups={themedNav(nav.groups, nav.path)}
      footer={
        <>
          <div>{tools}</div>
          <AccountMenu />
        </>
      }
    />
  ) : (
    <nav
      aria-label={t('Main navigation')}
      className="sticky top-0 flex h-dvh flex-col gap-2 border-e bg-side p-3 max-md:hidden"
    >
      <div className="flex items-center justify-between pb-1">
        <Brand />
        <Bell_ />
      </div>
      <button
        type="button"
        onClick={() => paletteOpen.set(true)}
        className="flex min-h-8 items-center gap-2 rounded-md border px-2 text-dim hover:border-ctl"
      >
        <Search className="size-4" />
        <span className="flex-1 text-start">{t('Search')}</span>
        <kbd className="font-mono text-xs">{/Mac/.test(navigator.userAgent) ? '⌘K' : 'Ctrl K'}</kbd>
      </button>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {head}
        <NavList groups={nav.groups} path={nav.path} />
      </div>
      <div className="border-t pt-2">
        <AccountMenu />
      </div>
    </nav>
  )
  const topNav = layout.nav === 'top' && !TSide
  const top = TTop ? (
    <TTop title={nav.title ?? look.name} actions={tools} search={null} />
  ) : topNav ? (
    <header className="sticky top-0 z-20 flex items-center gap-4 border-b bg-side px-5 py-2 max-md:hidden">
      <Brand />
      <nav aria-label={t('Main navigation')} className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
        {nav.back && (
          <Link to={nav.back.to} className={buttonClass('ghost', 'sm')}>
            <ChevronLeft className="size-4 rtl:rotate-180" />
            {nav.back.label}
          </Link>
        )}
        {nav.groups
          .flatMap((g) => g.items)
          .map((e) => (
            <Link
              key={e.to}
              to={e.to}
              activeOptions={{ exact: true }}
              aria-current={isActive(e, nav.path) ? 'page' : undefined}
              className="whitespace-nowrap rounded-md px-2.5 py-1.5 text-dim hover:text-ink aria-[current=page]:bg-raise aria-[current=page]:text-ink"
            >
              {e.label}
            </Link>
          ))}
      </nav>
      {tools}
      <div className="w-36">
        <AccountMenu />
      </div>
    </header>
  ) : null
  const page = (
    <Suspense fallback={<Skeleton rows={6} />}>
      <Outlet />
    </Suspense>
  )
  const bar =
    'grid min-h-14 justify-items-center content-center gap-0.5 text-xs text-dim aria-[current=page]:text-ink'
  return (
    <>
      <a
        href="#main"
        className="absolute start-2 top-2 z-60 -translate-y-20 rounded-md bg-raise px-3 py-2 focus:translate-y-0"
      >
        {t('Skip to content')}
      </a>
      {TShell ? (
        <TShell sidebar={side} topbar={top} banner={<Banners />}>
          <main id="main">{page}</main>
        </TShell>
      ) : (
        <div className={clsx(!topNav && 'md:grid md:grid-cols-[var(--sidebar)_minmax(0,1fr)]')}>
          {!topNav && side}
          <div className="min-w-0">
            {top}
            <main
              id="main"
              tabIndex={-1}
              className={clsx(
                'w-full px-8 pt-6 pb-24 outline-none max-md:px-4 max-md:pt-4 max-md:pb-32',
                layout.width === 'centered' ? 'mx-auto max-w-5xl' : 'max-w-[1360px]',
              )}
            >
              <Banners />
              {page}
            </main>
          </div>
        </div>
      )}
      <nav
        aria-label={t('Main navigation')}
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t bg-side pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <Link to="/" aria-current={nav.path === '/' ? 'page' : undefined} className={bar}>
          <LayoutGrid className="size-5" />
          {t('Servers')}
        </Link>
        <button type="button" className={bar} onClick={() => paletteOpen.set(true)}>
          <Search className="size-5" />
          {t('Search')}
        </button>
        <div className={bar}>
          <Bell_ />
        </div>
        <button type="button" className={bar} onClick={() => setMore(true)}>
          <MenuIcon className="size-5" />
          {t('Menu')}
        </button>
      </nav>
      <Dialog open={more} onClose={() => setMore(false)} title={nav.title ?? look.name}>
        <div className="grid gap-3">
          {head}
          <div>
            <NavList groups={nav.groups} path={nav.path} onPick={() => setMore(false)} />
          </div>
          {nav.back && (
            <div className="border-t pt-2">
              <GlobalList onPick={() => setMore(false)} path={nav.path} />
            </div>
          )}
          <div className="border-t pt-2">
            <AccountMenu />
          </div>
        </div>
      </Dialog>
      {palette && (
        <Suspense>
          <Palette_ />
        </Suspense>
      )}
      <Shortcuts />
      <JobDialog />
      <TaskTray />
      <Elevate />
    </>
  )
}
const GlobalList = ({ onPick, path }: { onPick: () => void; path: string }) => (
  <NavList groups={useGlobalNav()} path={path} onPick={onPick} />
)
