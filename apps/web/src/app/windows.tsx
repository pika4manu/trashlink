import { useNavigate, useParams } from '@tanstack/react-router'
import { lazy, Suspense, useEffect, useMemo } from 'react'
import { useApi } from '../lib/api.ts'
import { t } from '../lib/i18n.ts'
import { place } from '../lib/place.ts'
import { ServerContext } from '../pages/server/context.tsx'
import { Load, Skeleton } from '../ui/core.tsx'
import { PowerButtons, StatusBadge, useServersLive } from './servers.tsx'

const Editor = lazy(() => import('../pages/server/editor.tsx'))
const Console = lazy(() => import('../pages/server/console.tsx'))

/** Windows, macOS and Linux open real windows. Phones and tablets stay in the page. */
export const canPop =
  !__EMBED__ &&
  !/Android|iPhone|iPad|iPod|Mobile/.test(navigator.userAgent) &&
  matchMedia('(pointer: fine)').matches
const size = (w: number, h: number) =>
  `popup,width=${Math.min(w, screen.availWidth)},height=${Math.min(h, screen.availHeight)},left=${Math.max(0, (screen.availWidth - w) / 2)},top=${Math.max(0, (screen.availHeight - h) / 2)}`
const blank = (w: Window) => w.location.href === 'about:blank'

export function popConsole(server: string): boolean {
  const w = canPop && window.open('', `airlink-console-${server}`, size(980, 620))
  if (!w) return false
  if (blank(w)) w.location.href = `/window/${server}/console`
  w.focus()
  return true
}
/** One editor window per server. A second file becomes a tab there. False when the browser blocks windows. */
export function popEditor(server: string, file: string): boolean {
  const w = canPop && window.open('', `airlink-editor-${server}`, size(1080, 760))
  if (!w) return false
  if (blank(w)) w.location.href = `/window/${server}/edit?${new URLSearchParams({ file })}`
  else w.postMessage({ open: file }, location.origin)
  w.focus()
  return true
}

export function ServerWindow() {
  const { server, view } = useParams({ strict: false }) as { server: string; view: string }
  const go = useNavigate()
  const q = useApi('/servers/{serverId}', { path: { serverId: server } })
  const s = q.data
  useServersLive(s ? [s.id] : [])
  const can = useMemo(() => {
    const set = new Set(s?.permissions ?? [])
    return (p: string) => set.has(p)
  }, [s?.permissions])
  const file = new URLSearchParams(place.search).get('file') ?? ''
  const open = (f: string) =>
    void go({ to: `/window/${server}/edit`, search: { file: f } as any, replace: true })
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.origin === location.origin && typeof e.data?.open === 'string') open(e.data.open)
    }
    addEventListener('message', on)
    return () => removeEventListener('message', on)
  }, [server])
  useEffect(() => {
    if (s)
      document.title =
        view === 'console' ? `${s.name} · ${t('Console')}` : `${file.split('/').at(-1)} · ${s.name}`
  }, [s?.name, file, view])
  if (!s) return <Load q={q}>{null}</Load>
  return (
    <ServerContext value={{ ...s, can }}>
      <main className="flex h-dvh flex-col">
        <Suspense fallback={<Skeleton rows={8} />}>
          {view === 'console' ? (
            <>
              <h1 className="sr-only">{s.name}</h1>
              <div className="flex items-center gap-3 border-b bg-panel ps-4 pe-2">
                <span className="truncate font-medium">{s.name}</span>
                <StatusBadge status={s.status} />
                <span className="ms-auto">
                  <PowerButtons id={s.id} status={s.status} can={can} />
                </span>
              </div>
              <Console full />
            </>
          ) : (
            <Editor full path={file} onOpen={open} onClose={() => window.close()} />
          )}
        </Suspense>
      </main>
    </ServerContext>
  )
}
