import { Link } from '@tanstack/react-router'
import { FolderPlus, LayoutGrid, List, Pencil, Plus, Trash2, X } from 'lucide-react'
import { type DragEvent, useMemo, useState } from 'react'
import { Slot } from '../app/plugins.tsx'
import {
  addressOf,
  always,
  isOn,
  PowerButtons,
  type Prefs,
  type Server,
  ServerCard,
  ServerMenu,
  StatusBadge,
  setPrefs,
  useServersLive,
} from '../app/servers.tsx'
import { savePrefs, useCan, useLook, useMe } from '../app/session.tsx'
import { api, refresh, useApi, usePages } from '../lib/api.ts'
import { bytes, dateTime, percent } from '../lib/format.ts'
import { t } from '../lib/i18n.ts'
import { part } from '../lib/theme.ts'
import {
  Button,
  buttonClass,
  clsx,
  confirm,
  Dialog,
  EmptyState,
  Field,
  Form,
  IconButton,
  Input,
  Load,
  Menu,
  More,
  Note,
  PageHeader,
  Segmented,
  Select,
  Sensitive,
  toast,
  useAction,
  useDebounced,
} from '../ui/core.tsx'

const key = (s: Server) => (s.prefs as Prefs | null)?.folderId ?? ''
export default function Dashboard() {
  const me = useMe()
  const look = useLook()
  const can = useCan()
  const [search, setSearch] = useState('')
  const [tag, setTag] = useState('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [tagging, setTagging] = useState<Server | null>(null)
  const [folder, setFolder] = useState<{ id?: string; name: string } | null>(null)
  const view = me.preferences.dashboardView ?? 'grid'
  const sort = me.preferences.dashboardSort ?? 'name'
  const wide = can('admin.servers.read') || can('admin.tickets.read')
  const scope = wide ? (me.preferences.dashboardScope ?? 'mine') : 'mine'
  const others = scope === 'others'
  const q = usePages('/servers', { query: { search: useDebounced(search), scope, limit: 100 } as any })
  const folders = useApi('/account/folders', {}).data ?? []
  const gone = useApi('/deleted-servers', {}).data ?? []
  useServersLive(q.items.map((s) => s.id))
  const items = useMemo(() => {
    const l = q.items.filter((s) => !tag || (s.prefs as Prefs)?.tags.includes(tag))
    const by: Record<string, (a: Server, b: Server) => number> = {
      name: (a, b) => a.name.localeCompare(b.name),
      status: (a, b) =>
        Number(b.status === 'crashed') - Number(a.status === 'crashed') || b.status.localeCompare(a.status),
      memory: (a, b) => (b.usage?.memory ?? 0) - (a.usage?.memory ?? 0),
      viewed: (a, b) =>
        ((b.prefs as Prefs)?.viewedAt ?? '').localeCompare((a.prefs as Prefs)?.viewedAt ?? '') ||
        a.name.localeCompare(b.name),
      cpu: (a, b) => (b.usage?.cpu ?? 0) - (a.usage?.cpu ?? 0),
    }
    return [...l].sort(
      (a, b) =>
        Number((b.prefs as Prefs)?.favorite) - Number((a.prefs as Prefs)?.favorite) ||
        (by[sort] ?? by.name)!(a, b),
    )
  }, [q.items, tag, sort])
  const tags = [...new Set(q.items.flatMap((s) => (s.prefs as Prefs)?.tags ?? []))].sort()
  const groups = [
    ...folders.map((f) => ({ id: f.id, name: f.name, list: items.filter((s) => key(s) === f.id) })),
    {
      id: '',
      name: folders.length ? t('Other servers') : '',
      list: items.filter((s) => !folders.some((f) => f.id === key(s))),
    },
  ]
  const toggle = (id: string) => {
    const n = new Set(picked)
    if (!n.delete(id)) n.add(id)
    setPicked(n)
  }
  const bulk = useAction(async (action: 'start' | 'stop' | 'restart' | 'kill') => {
    if (
      action !== 'start' &&
      !(await confirm({
        title:
          action === 'restart'
            ? t('Restart {n, plural, one {# server} other {# servers}}?', { n: picked.size })
            : t('Stop {n, plural, one {# server} other {# servers}}?', { n: picked.size }),
        body: t('Players on these servers are disconnected.'),
        action: action === 'restart' ? t('Restart') : t('Stop'),
      }))
    )
      return
    const r = await api.post('/servers/power', { body: { serverIds: [...picked], action } })
    const bad = r.filter((x) => !x.ok).length
    toast(
      bad
        ? t('{bad} of {n} servers refused this.', { bad, n: r.length })
        : t('Sent to {n, plural, one {# server} other {# servers}}.', { n: r.length }),
      { bad: bad > 0 },
    )
    setPicked(new Set())
  })
  const [drag, setDrag] = useState<string[] | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const move = useAction(async (ids: string[], folderId: string | null) => {
    await Promise.all(
      ids.map((serverId) =>
        api.patch('/servers/{serverId}/prefs', { path: { serverId }, body: { folderId } }),
      ),
    )
    setPicked(new Set())
    await refresh('/servers')
  })
  /** Selected servers move together. */
  const grab = (s: Server) =>
    folders.length
      ? {
          draggable: true,
          onDragStart: (e: DragEvent<HTMLElement>) => {
            const r = e.currentTarget.getBoundingClientRect()
            e.dataTransfer.effectAllowed = 'move'
            e.dataTransfer.setData('text/plain', s.name)
            e.dataTransfer.setDragImage(e.currentTarget, e.clientX - r.x, e.clientY - r.y)
            // Chrome ends the drag when the page changes in this moment.
            setTimeout(() => setDrag(picked.has(s.id) ? [...picked] : [s.id]))
          },
          onDragEnd: () => {
            setDrag(null)
            setOver(null)
          },
        }
      : {}
  const drop = (id: string) =>
    drag
      ? {
          onDragOver: (e: DragEvent) => {
            e.preventDefault()
            e.dataTransfer.dropEffect = 'move'
            setOver(id)
          },
          onDragLeave: (e: DragEvent) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null)
          },
          onDrop: (e: DragEvent) => {
            e.preventDefault()
            const there = groups.find((g) => g.id === id)?.list.map((s) => s.id) ?? []
            const ids = drag.filter((x) => !there.includes(x))
            setDrag(null)
            setOver(null)
            if (ids.length) void move.run(ids, id || null)
          },
        }
      : {}
  const undo = useAction(
    async (id: string) => {
      await api.post('/deleted-servers/{id}/restore', { path: { id } })
      await refresh('/servers', '/deleted-servers')
    },
    { done: t('The server is back.') },
  )
  const remove = useAction(async (id: string) => {
    await api.delete('/account/folders/{folderId}', { path: { folderId: id } })
    await refresh('/account/folders', '/servers')
  })
  const Themed = part('DashboardPage')
  const create = look.selfService && (
    <Link to="/servers/new" className={buttonClass('primary')}>
      <Plus className="size-4" />
      {t('New server')}
    </Link>
  )
  const check = (s: Server) => (
    <input
      type="checkbox"
      aria-label={t('Select {name}', { name: s.name })}
      checked={picked.has(s.id)}
      onChange={() => toggle(s.id)}
      className="relative z-1 mt-1.5 size-4 accent-(--ink)"
    />
  )
  const content = (
    <Load
      q={q}
      empty={
        !q.items.length &&
        !search &&
        !gone.length && (
          <div className="panel">
            <EmptyState
              title={others ? t('No servers of others') : t('No servers yet')}
              hint={
                others
                  ? t('Servers of other people that you may open appear here.')
                  : look.selfService
                    ? t('Create your first server. It takes about a minute.')
                    : t('Servers appear here once someone gives you access.')
              }
              action={
                create ||
                (can('admin.servers.create') && (
                  <Link to="/admin/servers/new" className={buttonClass('primary')}>
                    {t('New server')}
                  </Link>
                ))
              }
            />
          </div>
        )
      }
    >
      {groups
        .filter((g) => g.list.length || g.id || drag)
        .map((g) => (
          <section
            key={g.id}
            {...drop(g.id)}
            className={clsx(
              'mb-6 rounded-lg',
              drag && over === g.id && 'outline-2 outline-offset-4 outline-info',
            )}
          >
            {g.name && (
              <div className="mb-2 flex items-center gap-1">
                <h2>
                  {g.name} <span className="font-normal text-dim">{g.list.length}</span>
                </h2>
                {g.id && (
                  <Menu
                    label={t('Folder {name}', { name: g.name })}
                    items={[
                      { icon: <Pencil />, label: t('Rename'), onClick: () => setFolder(g) },
                      {
                        icon: <Trash2 />,
                        label: t('Delete folder'),
                        danger: true,
                        onClick: () => void remove.run(g.id),
                      },
                    ]}
                  />
                )}
              </div>
            )}
            {!g.list.length ? (
              <p className="rounded-lg border border-dashed px-4 py-5 text-dim">
                {g.id
                  ? t('Drag servers here, or use their menu.')
                  : t('Drop it here to take it out of its folder.')}
              </p>
            ) : view === 'grid' ? (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,330px),1fr))] gap-3">
                {g.list.map((s) => (
                  <div key={s.id} {...grab(s)} className={clsx('grid', drag?.includes(s.id) && 'opacity-50')}>
                    <ServerCard
                      server={s}
                      {...(picked.size ? { select: check(s) } : {})}
                      menu={<ServerMenu server={s} folders={folders} onTags={() => setTagging(s)} />}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className="panel overflow-x-auto">
                <table className="table-list">
                  <thead>
                    <tr>
                      <th className="w-8">
                        <span className="sr-only">{t('Select')}</span>
                      </th>
                      <th>{t('Name')}</th>
                      <th>{t('Status')}</th>
                      <th>{t('Address')}</th>
                      <th>CPU</th>
                      <th>{t('Memory')}</th>
                      <th>{t('Disk')}</th>
                      <th>
                        <span className="sr-only">{t('Actions')}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.list.map((s) => (
                      <tr key={s.id} {...grab(s)} className={clsx(drag?.includes(s.id) && 'opacity-50')}>
                        <td className="max-md:hidden">{check(s)}</td>
                        <td>
                          <Link
                            to={`/servers/${s.shortId}` as string}
                            className="font-medium hover:underline"
                          >
                            {s.name}
                          </Link>
                        </td>
                        <td>
                          <StatusBadge status={s.status} />
                        </td>
                        <td className="font-mono text-sm">
                          {s.address && <Sensitive copyable>{addressOf(s.address)}</Sensitive>}
                        </td>
                        <td data-label="CPU">{percent(s.usage?.cpu ?? 0)}</td>
                        <td data-label={t('Memory')}>{bytes(s.usage?.memory ?? 0)}</td>
                        <td data-label={t('Disk')}>{bytes(s.usage?.disk ?? 0)}</td>
                        <td>
                          <div className="flex justify-end">
                            <PowerButtons id={s.id} status={s.status} can={always} />
                            <ServerMenu server={s} folders={folders} onTags={() => setTagging(s)} />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ))}
      {!items.length && (search || tag) && (
        <EmptyState
          title={t('No server matches')}
          action={
            <Button
              onClick={() => {
                setSearch('')
                setTag('')
              }}
            >
              {t('Clear filters')}
            </Button>
          }
        />
      )}
      <More q={q} />
    </Load>
  )
  return (
    <>
      <PageHeader
        title={t('Hello, {name}', { name: me.username })}
        description={
          q.items.length
            ? t('{on} of {n, plural, one {# server} other {# servers}} online', {
                on: q.items.filter((s) => isOn(s.status)).length,
                n: q.items.length,
              })
            : undefined
        }
        actions={create}
      />
      {(wide || q.items.length + search.length > 0) && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <Input
            type="search"
            aria-label={t('Search servers')}
            placeholder={t('Search')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-52! max-sm:w-full!"
          />
          {wide && (
            <Segmented
              label={t('Servers')}
              value={scope}
              onChange={(v) => {
                setPicked(new Set())
                void savePrefs({ dashboardScope: v })
              }}
              options={[
                { value: 'mine', label: t('My servers') },
                { value: 'others', label: t('Servers of others') },
              ]}
            />
          )}
          {tags.length > 0 && (
            <Select
              aria-label={t('Tag')}
              className="w-32"
              value={tag}
              onChange={(e) => setTag(e.target.value)}
              options={[{ value: '', label: t('All tags') }, ...tags.map((x) => ({ value: x, label: x }))]}
            />
          )}
          <Select
            aria-label={t('Sort by')}
            className="w-36"
            value={sort}
            onChange={(e) => void savePrefs({ dashboardSort: e.target.value })}
            options={[
              { value: 'name', label: t('By name') },
              { value: 'viewed', label: t('Last viewed') },
              { value: 'status', label: t('By status') },
              { value: 'memory', label: t('By memory') },
              { value: 'cpu', label: t('By CPU') },
            ]}
          />
          <span className="ms-auto max-sm:hidden" />
          <Segmented
            label={t('View')}
            value={view}
            onChange={(v) => void savePrefs({ dashboardView: v })}
            options={[
              { value: 'grid', label: <LayoutGrid className="size-4" aria-label={t('Cards')} /> },
              { value: 'list', label: <List className="size-4" aria-label={t('List')} /> },
            ]}
          />
          <IconButton
            label={t('New folder')}
            icon={<FolderPlus className="size-4" />}
            onClick={() => setFolder({ name: '' })}
          />
          {q.items.length > 1 && (
            <Button onClick={() => setPicked(picked.size ? new Set() : new Set(items.map((s) => s.id)))}>
              {picked.size ? t('Clear selection') : t('Select')}
            </Button>
          )}
        </div>
      )}
      <Slot name="dashboard.top" />
      {gone.map((s) => (
        <div key={s.id} className="mb-3">
          <Note
            kind="warn"
            actions={
              <Button size="sm" busy={undo.busy} onClick={() => undo.run(s.id)}>
                {t('Restore')}
              </Button>
            }
          >
            {t('{name} is deleted. You can restore it until {date}.', {
              name: s.name,
              date: dateTime(s.purgeAt),
            })}
          </Note>
        </div>
      ))}
      {picked.size > 0 && (
        <div className="panel sticky top-2 z-20 mb-4 flex flex-wrap items-center gap-2 px-4 py-2 shadow-float">
          <span className="me-auto">
            {t('{n, plural, one {# server} other {# servers}} selected', { n: picked.size })}
          </span>
          <Button size="sm" busy={bulk.busy} onClick={() => bulk.run('start')}>
            {t('Start')}
          </Button>
          <Button size="sm" busy={bulk.busy} onClick={() => bulk.run('restart')}>
            {t('Restart')}
          </Button>
          <Button size="sm" busy={bulk.busy} onClick={() => bulk.run('stop')}>
            {t('Stop')}
          </Button>
        </div>
      )}
      {Themed && q.items.length ? (
        <Themed
          servers={items.map((s) => ({
            server: {
              id: s.id,
              name: s.name,
              status: s.status,
              address: addressOf(s.address),
              image: s.image.name,
              players: null,
              cpu: s.usage?.cpu ?? 0,
              memory: s.usage?.memory ?? 0,
              memoryLimit: s.limits.memory,
            },
            href: `/servers/${s.shortId}`,
            label: s.status,
            actions: null,
          }))}
        >
          {content}
        </Themed>
      ) : (
        content
      )}
      <Slot name="dashboard.card" />
      {folder && <FolderDialog folder={folder} onClose={() => setFolder(null)} />}
      {tagging && <TagDialog server={tagging} onClose={() => setTagging(null)} />}
    </>
  )
}
function FolderDialog({ folder, onClose }: { folder: { id?: string; name: string }; onClose: () => void }) {
  const [name, setName] = useState(folder.name)
  return (
    <Dialog
      open
      onClose={onClose}
      title={folder.id ? t('Rename folder') : t('New folder')}
      description={t('Folders are only visible to you.')}
    >
      <Form
        submit={t('Save')}
        cancel={onClose}
        onSubmit={async () => {
          if (folder.id)
            await api.patch('/account/folders/{folderId}', { path: { folderId: folder.id }, body: { name } })
          else await api.post('/account/folders', { body: { name } })
          await refresh('/account/folders')
          onClose()
        }}
      >
        <Field label={t('Name')} name="name">
          <Input autoFocus required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
      </Form>
    </Dialog>
  )
}
function TagDialog({ server, onClose }: { server: Server; onClose: () => void }) {
  const [tags, setTags] = useState((server.prefs as Prefs)?.tags ?? [])
  const [text, setText] = useState('')
  const full = tags.length >= 10
  const added = () => {
    const x = text.trim()
    return x && !full && !tags.includes(x) ? [...tags, x] : tags
  }
  const add = () => {
    setTags(added())
    setText('')
  }
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('Tags of {name}', { name: server.name })}
      description={t('Only you see them. You can filter the dashboard by tag.')}
    >
      <Form
        submit={t('Save')}
        cancel={onClose}
        onSubmit={async () => {
          await setPrefs(server.id, { tags: added() })
          onClose()
        }}
      >
        <Field
          label={t('New tag')}
          hint={full ? t('A server can have 10 tags.') : t('Type a name and press Enter.')}
        >
          <Input
            autoFocus
            maxLength={30}
            readOnly={full}
            enterKeyHint="done"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.key !== 'Enter' && e.key !== ',') || e.nativeEvent.isComposing) return
              e.preventDefault()
              add()
            }}
          />
        </Field>
        {tags.length > 0 && (
          <ul aria-label={t('Tags')} className="flex flex-wrap gap-2">
            {tags.map((x) => (
              <li key={x} className="flex max-w-full items-center gap-1 rounded-full bg-raise py-1 ps-3 pe-1">
                <span className="truncate">{x}</span>
                <button
                  type="button"
                  aria-label={t('Remove {name}', { name: x })}
                  onClick={() => setTags(tags.filter((y) => y !== x))}
                  className="grid size-6 flex-none place-items-center rounded-full text-dim hover:bg-panel hover:text-ink"
                >
                  <X aria-hidden className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Form>
    </Dialog>
  )
}
