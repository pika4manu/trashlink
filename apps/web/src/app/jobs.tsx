import { Link } from '@tanstack/react-router'
import { ChevronDown, ChevronUp, RotateCcw, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, type Item, type Result, refresh, useApi } from '../lib/api.ts'
import { codeText } from '../lib/errors.ts'
import { bytes, number } from '../lib/format.ts'
import { msg, t } from '../lib/i18n.ts'
import { refreshSoon, useLive, watch } from '../lib/live.ts'
import { usePrefs } from '../lib/prefs.ts'
import {
  Badge,
  Button,
  Dialog,
  IconButton,
  Load,
  Progress,
  type Tone,
  toast,
  useAction,
} from '../ui/core.tsx'
import { useMe } from './session.tsx'
import { UploadRows, useKeptUploads, useUploads } from './uploads.tsx'

export type Job = Item<Result<'/jobs'>> & { result?: any }
const names: Record<string, string> = {
  'server.scan': msg('Scan for malware'),
  'backup.create': msg('Create backup'),
  'backup.restore': msg('Restore backup'),
  'backup.delete': msg('Delete backup'),
  'backup.verify': msg('Check backup'),
  'backup.import': msg('Import backup'),
  'server.install': msg('Install server'),
  'git.run': msg('Run Git'),
  'git.deploy': msg('Deploy from Git'),
  'transfer.send': msg('Send files'),
  'transfer.receive': msg('Receive files'),
  'server.transfer': msg('Move server'),
  'server.clone': msg('Clone server'),
  'server.import': msg('Import server'),
  'panel.backup': msg('Back up panel'),
  'migration.run': msg('Migrate'),
  'image.test': msg('Trial run'),
  'node.backup': msg('Back up node'),
  'node.restore': msg('Restore node'),
  'mc.script': msg('Prepare software'),
  'mc.software': msg('Change software'),
  'mc.content': msg('Change content'),
  'mc.modpack': msg('Install modpack'),
  'mc.setup': msg('Guided setup'),
  'plugin.job': msg('Plugin'),
  'files.archive': msg('Create archive'),
  'files.extract': msg('Extract archive'),
  'files.copy': msg('Copy files'),
  'files.fetch': msg('Download file'),
  'files.delete': msg('Delete files'),
  'database.export': msg('Export database'),
  'database.import': msg('Import database'),
  'automation.run': msg('Automation'),
}
const phases: Record<string, string> = {
  backup: msg('Saving'),
  backups: msg('Backups'),
  configuring: msg('Configuring'),
  connecting: msg('Connecting'),
  copying: msg('Copying'),
  copying_settings: msg('Copying settings'),
  deleting: msg('Deleting'),
  deploying: msg('Deploying'),
  downloading: msg('Downloading'),
  downloading_image: msg('Downloading image'),
  downloading_mods: msg('Downloading mods'),
  extracting: msg('Extracting'),
  finishing: msg('Finishing'),
  images: msg('Eggs'),
  installing: msg('Installing'),
  measuring: msg('Measuring'),
  packing: msg('Packing'),
  preparing: msg('Preparing'),
  reading: msg('Reading'),
  restarting: msg('Restarting'),
  restoring: msg('Restoring'),
  rolling_back: msg('Going back'),
  running: msg('Running'),
  saving: msg('Saving'),
  scanning: msg('Scanning'),
  servers: msg('Servers'),
  starting: msg('Starting'),
  stopping: msg('Stopping'),
  switching: msg('Switching'),
  uploading: msg('Uploading'),
  users: msg('Users'),
  verifying: msg('Checking'),
  wiping: msg('Deleting old files'),
}
export const jobName = (type: string) => t(names[type] ?? type)
export const jobTitle = (j: Pick<Job, 'type' | 'label'>) =>
  j.type === 'plugin.job' && j.label ? j.label : j.label ? `${jobName(j.type)}: ${j.label}` : jobName(j.type)
export const active = (j: Pick<Job, 'status'>) => j.status === 'queued' || j.status === 'running'
const tones: Record<string, [Tone, string]> = {
  queued: ['off', msg('Waiting')],
  running: ['info', msg('Running')],
  succeeded: ['ok', msg('Done')],
  failed: ['bad', msg('Failed')],
  cancelled: ['off', msg('Cancelled')],
}
export const JobStatus = ({ job }: { job: Pick<Job, 'status' | 'phase'> }) => {
  const [tone, text] = tones[job.status] ?? ['off', job.status]
  return (
    <Badge tone={tone}>
      {job.status === 'running' && job.phase ? t(phases[job.phase] ?? job.phase) : t(text)}
    </Badge>
  )
}
export const amount = (j: Pick<Job, 'done' | 'total' | 'unit'>) =>
  !j.done && !j.total
    ? ''
    : j.unit === 'bytes'
      ? j.total
        ? t('{done} of {total}', { done: bytes(j.done), total: bytes(j.total) })
        : bytes(j.done)
      : j.total
        ? t('{done} of {total}', { done: number(j.done), total: number(j.total) })
        : number(j.done)

/** Follows one task until it ends. */
export function useJob(id: string | null | undefined, onDone?: (j: Job) => void) {
  const q = useApi('/jobs/{jobId}', id ? { path: { jobId: id } } : null, {
    refetchInterval: ((x: any) => (x.state.data && !active(x.state.data) ? false : 4000)) as any,
  })
  useLive(id ? `job:${id}` : null, () => refreshSoon('/jobs/{jobId}'))
  const [told, setTold] = useState<string | null>(null)
  const j = q.data as Job | undefined
  useEffect(() => {
    if (j && !active(j) && j.id !== told) {
      setTold(j.id)
      onDone?.(j)
    }
  }, [j, told, onDone])
  return j
}
export function JobLog({ id }: { id: string }) {
  const [lines, setLines] = useState<{ id: number; line: string }[]>([])
  useEffect(() => {
    let last = 0
    let on = true
    setLines([])
    const load = async () => {
      const r = await api
        .get('/jobs/{jobId}/log', { path: { jobId: id }, query: { after: last } as any })
        .catch(() => null)
      if (!on || !r?.lines.length) return
      last = r.lines.at(-1)!.id
      setLines((l) => [...l, ...r.lines].slice(-2000))
    }
    void load()
    let soon: ReturnType<typeof setTimeout> | undefined
    const off = watch(`job:${id}`, () => {
      clearTimeout(soon)
      soon = setTimeout(load, 200)
    })
    return () => {
      on = false
      clearTimeout(soon)
      off()
    }
  }, [id])
  return lines.length ? (
    <pre className="max-h-80 overflow-auto rounded-md border bg-term p-3 font-mono text-xs whitespace-pre-wrap">
      {lines.map((l) => l.line).join('\n')}
    </pre>
  ) : (
    <p className="text-dim">{t('No log entries.')}</p>
  )
}
const detail = { set: (_id: string | null) => {} }
/** Opens progress, log and result of a task. */
export const showJob = (id: string) => detail.set(id)
export function JobDialog() {
  const [id, setId] = useState<string | null>(null)
  detail.set = setId
  const j = useJob(id)
  const cancel = useAction(async () => {
    await api.post('/jobs/{jobId}/cancel', { path: { jobId: id! } })
    await refresh('/jobs')
  })
  const retry = useAction(async () => {
    await api.post('/jobs/{jobId}/retry', { path: { jobId: id! } })
    await refresh('/jobs')
  })
  return (
    <Dialog open={!!id} onClose={() => setId(null)} title={j ? jobTitle(j) : t('Task')} wide>
      <Load q={{ isLoading: !j }}>
        {j && (
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <JobStatus job={j} />
              <span className="text-sm text-dim">{amount(j)}</span>
              <span className="ms-auto flex gap-2">
                {active(j) && (
                  <Button size="sm" busy={cancel.busy} onClick={() => cancel.run()}>
                    {t('Cancel')}
                  </Button>
                )}
                {j.status === 'failed' && (
                  <Button
                    size="sm"
                    busy={retry.busy}
                    icon={<RotateCcw className="size-4" />}
                    onClick={() => retry.run()}
                  >
                    {t('Repeat')}
                  </Button>
                )}
              </span>
            </div>
            {j.status === 'running' && <Progress value={j.done} max={j.total} label={jobTitle(j)} />}
            {j.errorCode && (
              <p className="text-bad">
                {codeText(j.errorCode, { message: j.errorMessage ?? '', reason: j.errorMessage ?? '' })}
                {j.errorMessage && (
                  <span className="block font-mono text-sm whitespace-pre-wrap text-dim">
                    {j.errorMessage}
                  </span>
                )}
              </p>
            )}
            <JobLog id={j.id} />
          </div>
        )}
      </Load>
    </Dialog>
  )
}
/** Makes the page as much longer as the list is high, so buttons at the very end can be scrolled out from under it. */
const makeRoom = (el: HTMLElement) => {
  const o = new ResizeObserver(() => {
    document.body.style.paddingBlockEnd = `${el.offsetHeight}px`
  })
  o.observe(el)
  return () => {
    o.disconnect()
    document.body.style.paddingBlockEnd = ''
  }
}
/** Small progress list in the corner. Everything keeps running when it is closed. */
export function TaskTray() {
  const me = useMe()
  const { tray } = usePrefs()
  const [open, setOpen] = useState(true)
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [since] = useState(() => Date.now())
  const q = useApi('/jobs', { query: { limit: 12 } as any })
  useLive(`user:${me.id}`, (e) => {
    if (e.type !== 'job') return
    refreshSoon('/jobs')
    if (e.data?.status === 'failed' && !tray)
      toast(t('{task} failed.', { task: jobTitle(e.data) }), {
        bad: true,
        action: { label: t('Details'), run: () => showJob(e.data.id) },
      })
  })
  const list = (q.data?.items ?? [])
    .filter(
      (j) => !hidden.has(j.id) && (active(j) || (j.finishedAt && new Date(j.finishedAt).getTime() > since)),
    )
    .slice(0, 6)
  useKeptUploads()
  const ups = useUploads()
  if (!(tray ? list.length || ups.length : ups.some((u) => ['exists', 'failed', 'asleep'].includes(u.state))))
    return null
  const running =
    list.filter(active).length + ups.filter((u) => u.state === 'running' || u.state === 'waiting').length
  return (
    <section
      ref={makeRoom}
      aria-label={t('Tasks')}
      className="fixed end-5 bottom-5 z-30 w-85 max-w-[calc(100vw-2rem)] rounded-lg border bg-panel shadow-float max-md:end-4 max-md:bottom-[calc(4.75rem+env(safe-area-inset-bottom))]"
    >
      <div className="flex items-center gap-2 px-3 py-1.5">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex min-h-8 flex-1 items-center gap-2 text-start font-medium"
        >
          {open ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}
          {running ? t('{n, plural, one {# task} other {# tasks}} running', { n: running }) : t('Tasks done')}
        </button>
        {!running && (
          <IconButton
            size="sm"
            label={t('Close')}
            icon={<X className="size-4" />}
            onClick={() => setHidden(new Set([...hidden, ...list.map((j) => j.id)]))}
          />
        )}
      </div>
      {open && (
        <ul className="rows max-h-[50dvh] overflow-y-auto border-t">
          <UploadRows />
          {list.map((j) => (
            <li key={j.id}>
              <button
                type="button"
                onClick={() => showJob(j.id)}
                className="grid w-full gap-1 px-3 py-2 text-start hover:bg-raise"
              >
                <span className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate">{jobTitle(j)}</span>
                  <JobStatus job={j} />
                </span>
                {active(j) && <Progress value={j.done} max={j.total} label={jobTitle(j)} />}
                {active(j) && amount(j) && <span className="text-xs text-dim">{amount(j)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <Link to="/account/tasks" className="block border-t px-3 py-1.5 text-sm text-dim hover:text-ink">
        {t('All tasks')}
      </Link>
    </section>
  )
}
