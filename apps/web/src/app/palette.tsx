import { useNavigate } from '@tanstack/react-router'
import { ChevronRight, Play, RotateCw, Server as ServerCog, Square, User } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { api, useApi } from '../lib/api.ts'
import { t } from '../lib/i18n.ts'
import { clsx, Dialog, toast, toastError, useDebounced } from '../ui/core.tsx'
import type { Server } from './servers.tsx'
import { useCan, useMe } from './session.tsx'
import { accountNav, currentServer, paletteOpen, useAdminNav, useGlobalNav, useNav } from './shell.tsx'

interface Hit {
  id: string
  label: string
  hint?: string
  icon: ReactNode
  run: () => void
}
export default function Palette() {
  const go = useNavigate()
  const can = useCan()
  const me = useMe()
  const nav = useNav()
  const admin = useAdminNav()
  const pages = [
    ...nav.server,
    ...nav.groups,
    ...useGlobalNav(),
    ...(me.adminPermissions.length ? admin : []),
    ...accountNav(),
  ]
  const [q, setQ] = useState('')
  const [at, setAt] = useState(0)
  const search = useDebounced(q.trim(), 150)
  const [more, setMore] = useState(false)
  const servers = useApi('/servers', { query: { search, limit: 6 } as any }, { keep: true })
  const wide = can('admin.servers.read') || can('admin.tickets.read')
  const others = useApi(
    '/servers',
    wide && search ? { query: { search, limit: 8, scope: 'others' } as any } : null,
    { keep: true },
  )
  const users = useApi(
    '/admin/users',
    search.length > 1 && can('admin.users.read') ? { query: { search, limit: 4 } as any } : null,
  )
  const s = currentServer.get()
  const close = () => paletteOpen.set(false)
  const to = (x: string) => () => {
    close()
    void go({ to: x })
  }
  const power = (a: 'start' | 'stop' | 'restart') => () => {
    close()
    void api
      .post(`/servers/{serverId}/power/${a}`, { path: { serverId: s!.id } })
      .then(() => toast(t('Sent')), toastError)
  }
  const n = q.trim().toLowerCase()
  const seen = new Set<string>()
  const found = (l: Server[] = []) =>
    l
      .filter(
        (x) =>
          !n ||
          `${x.name} ${x.shortId} ${x.address?.port} ${x.owner.username} ${x.description}`
            .toLowerCase()
            .includes(n),
      )
      .map((x) => ({
        id: x.id,
        label: x.name,
        hint: x.relation === 'owner' ? x.image.name : x.owner.username,
        icon: <ServerCog />,
        run: to(`/servers/${x.shortId}`),
      }))
  const foreign = n && wide ? found(others.data?.items) : []
  const own: Hit[] = [
    ...(s && nav.path.startsWith('/servers/')
      ? (
          [
            ['start', t('Start {name}', { name: s.name }), <Play key="a" />],
            ['restart', t('Restart {name}', { name: s.name }), <RotateCw key="b" />],
            ['stop', t('Stop {name}', { name: s.name }), <Square key="c" />],
          ] as const
        )
          .filter(([a, l]) => s.can(`server.power.${a}`) && n && l.toLowerCase().includes(n))
          .map(([a, l, icon]) => ({ id: a, label: l, icon, run: power(a) }))
      : []),
    ...found(servers.data?.items),
    ...pages
      .flatMap((g) => g.items.map((e) => ({ e, g })))
      .filter(
        ({ e, g }) =>
          n && !seen.has(e.to) && seen.add(e.to) && `${e.label} ${g.label ?? ''}`.toLowerCase().includes(n),
      )
      .map(({ e, g }) => ({
        id: e.to,
        label: e.label,
        hint: g.label ?? '',
        icon: <e.icon />,
        run: to(e.to),
      })),
    ...(users.data?.items ?? []).map((u) => ({
      id: u.id,
      label: u.username,
      hint: u.email,
      icon: <User />,
      run: to(`/admin/users/${u.id}`),
    })),
  ].slice(0, 14)
  const hits: Hit[] = [
    ...own,
    ...(foreign.length
      ? [
          {
            id: 'others',
            label: t('Servers of others'),
            hint: `${foreign.length}${others.data?.nextCursor ? '+' : ''}`,
            icon: <ChevronRight className={clsx('transition-transform', more && 'rotate-90')} />,
            run: () => setMore(!more),
          },
          ...(more ? foreign : []),
        ]
      : []),
  ]
  const i = Math.min(at, hits.length - 1)
  return (
    <Dialog open bare onClose={close} title={t('Search')}>
      <input
        role="combobox"
        aria-expanded
        aria-controls="palette"
        aria-activedescendant={hits[i] ? `p-${i}` : undefined}
        autoFocus
        value={q}
        placeholder={t('Servers, pages and actions')}
        className="control text-lg"
        onChange={(e) => {
          setQ(e.target.value)
          setAt(0)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setAt((i + 1) % Math.max(1, hits.length))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setAt((i - 1 + hits.length) % Math.max(1, hits.length))
          } else if (e.key === 'Enter') {
            e.preventDefault()
            hits[i]?.run()
          }
        }}
      />
      <ul id="palette" role="listbox" aria-label={t('Results')} className="mt-3">
        {hits.map((h, k) => (
          <li
            key={h.id}
            id={`p-${k}`}
            role="option"
            aria-selected={k === i}
            onPointerMove={() => setAt(k)}
            onClick={h.run}
            className={clsx(
              'flex min-h-9 cursor-pointer items-center gap-3 rounded-md px-2.5 [&>svg]:size-4 [&>svg]:text-dim',
              k === i && 'bg-raise',
              h.id === 'others' && 'mt-2 text-dim',
            )}
          >
            {h.icon}
            <span className="min-w-0 flex-1 truncate">{h.label}</span>
            <span className="max-w-1/2 truncate text-sm text-dim">{h.hint}</span>
          </li>
        ))}
      </ul>
      {!hits.length && !servers.isLoading && !others.isLoading && (
        <p className="py-6 text-center text-dim">{t('Nothing found for “{q}”.', { q })}</p>
      )}
    </Dialog>
  )
}
