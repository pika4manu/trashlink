import { Outlet, useParams } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import { active, JobStatus, jobTitle, showJob } from '../../app/jobs.tsx'
import { addressOf, isOn, PowerButtons, power, StatusBadge, useServersLive } from '../../app/servers.tsx'
import { currentServer } from '../../app/shell.tsx'
import { api, refresh, useApi } from '../../lib/api.ts'
import { dateTime } from '../../lib/format.ts'
import { t } from '../../lib/i18n.ts'
import { refreshSoon, useLive } from '../../lib/live.ts'
import { Button, Checkbox, Load, Note, Progress, Sensitive, useAction } from '../../ui/core.tsx'
import { type Ctx, ServerContext } from './context.tsx'

export function ServerLayout() {
  const { server: param } = useParams({ strict: false }) as { server: string }
  const q = useApi('/servers/{serverId}', { path: { serverId: param } })
  const s = q.data
  useServersLive(s ? [s.id] : [])
  const can = useMemo(() => {
    const set = new Set(s?.permissions ?? [])
    return (p: string) => set.has(p)
  }, [s?.permissions])
  const jobs =
    useApi('/jobs', s ? { query: { serverId: s.id, active: true } as any } : null).data?.items ?? []
  useLive(s && `server:${s.id}`, (e) => {
    if (e.type === 'job') {
      refreshSoon('/jobs')
      if (e.data && !active(e.data)) refreshSoon('/servers/{serverId}')
    }
  })
  const mc = useApi(
    '/servers/{serverId}/minecraft',
    s && can('server.files.read') && s.node.online ? { path: { serverId: s.id } } : null,
    { staleTime: 60_000 },
  ).data
  useEffect(() => {
    if (s)
      currentServer.set({
        id: param,
        name: s.name,
        can,
        relation: s.relation,
        minecraft: !!mc?.supported,
        proxy: mc?.info?.kind === 'proxy',
        tools: mc?.tools ?? {},
      })
    return undefined
  }, [s?.id, s?.name, can, mc, param])
  useEffect(() => () => currentServer.set(null), [])
  if (!s) return <Load q={q}>{null}</Load>
  const ctx: Ctx = { ...s, can }
  return (
    <ServerContext value={ctx}>
      <header className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1">
        <div className="min-w-0 flex-1">
          <h1 className="truncate">{s.name}</h1>
          <p className="flex flex-wrap items-center gap-x-3 text-dim">
            <StatusBadge status={s.status} />
            {s.address && (
              <span className="font-mono text-sm">
                <Sensitive copyable>{addressOf(s.address)}</Sensitive>
              </span>
            )}
            {typeof s.usage?.players === 'number' && isOn(s.status) && (
              <span className="text-sm">
                {t('{n, plural, one {# player} other {# players}}', { n: s.usage.players })}
              </span>
            )}
          </p>
        </div>
        <PowerButtons id={s.id} status={s.status} can={can} />
      </header>
      <div className="mb-4 grid gap-2 empty:hidden">
        {!s.node.online && (
          <Note kind="warn">
            {t(
              'The node “{name}” is not connected. The server may still be running, but it cannot be controlled right now.',
              { name: s.node.name },
            )}
          </Note>
        )}
        {s.suspended && (
          <Note kind="bad" title={t('This server is suspended')}>
            {s.suspended.reason}
            {s.suspended.until && ` ${t('Until {date}.', { date: dateTime(s.suspended.until) })}`}
          </Note>
        )}
        {s.status === 'install_failed' && (
          <Note kind="bad" actions={can('server.settings.reinstall') && <Reinstall id={s.id} />}>
            {t('The installation failed. Open the task for its log, then try again.')}
          </Note>
        )}
        {mc?.supported && mc.tools.eula && mc.eula === false && s.status !== 'installing' && (
          <Eula id={s.id} canAccept={can('server.files.write')} canStart={can('server.power.start')} />
        )}
        {jobs
          .filter(active)
          .slice(0, 3)
          .map((j) => (
            <button
              key={j.id}
              type="button"
              onClick={() => showJob(j.id)}
              className="panel grid gap-1.5 px-4 py-2.5 text-start hover:border-ctl"
            >
              <span className="flex items-center justify-between gap-3">
                {jobTitle(j)}
                <JobStatus job={j} />
              </span>
              <Progress value={j.done} max={j.total} label={jobTitle(j)} />
            </button>
          ))}
      </div>
      <Outlet />
    </ServerContext>
  )
}
function Reinstall({ id }: { id: string }) {
  const a = useAction(async () => {
    const r = await api.post('/servers/{serverId}/reinstall', {
      path: { serverId: id },
      body: { wipe: false },
    })
    await refresh('/servers/{serverId}')
    if (r?.jobId) showJob(r.jobId)
  })
  return (
    <Button busy={a.busy} onClick={() => a.run()}>
      {t('Install again')}
    </Button>
  )
}
/** Never accepted without the person. */
function Eula({ id, canAccept, canStart }: { id: string; canAccept: boolean; canStart: boolean }) {
  const [ok, setOk] = useState(false)
  const a = useAction(async () => {
    await api.post('/servers/{serverId}/minecraft/eula', { path: { serverId: id }, body: { accept: true } })
    if (canStart) await power(id, 'start').catch(() => {})
    await refresh('/servers/{serverId}')
  })
  return (
    <Note
      kind="warn"
      title={t('Minecraft needs your agreement')}
      actions={
        canAccept && (
          <Button variant="primary" disabled={!ok} busy={a.busy} onClick={() => a.run()}>
            {canStart ? t('Accept and start') : t('Accept')}
          </Button>
        )
      }
    >
      <Checkbox
        checked={ok}
        onChange={(e) => setOk(e.target.checked)}
        disabled={!canAccept}
        label={
          <>
            {t('I have read and accept the')}{' '}
            <a className="link" href="https://aka.ms/MinecraftEULA" target="_blank" rel="noreferrer">
              Minecraft EULA
            </a>
          </>
        }
      />
    </Note>
  )
}
