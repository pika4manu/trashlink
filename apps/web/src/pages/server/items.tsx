import { useState } from 'react'
import { useApi } from '../../lib/api.ts'
import { t } from '../../lib/i18n.ts'
import { image } from '../../lib/image.ts'
import { clsx } from '../../ui/core.tsx'

export const pretty = (id: string) =>
  String(id)
    .replace(/^minecraft:/, '')
    .replaceAll('_', ' ')
    .replace(/^./, (c) => c.toUpperCase())

/** Pictures of items, loaded once per visit. */
export function useIcons(ids: string[]): Record<string, string> {
  const l = [...new Set(ids)].sort()
  return (
    useApi('/minecraft/items', l.length ? { query: { ids: l.join(',') } } : null, {
      staleTime: Number.POSITIVE_INFINITY,
      retry: false,
    }).data ?? {}
  )
}
export function ItemIcon({ src, className }: { src: string | undefined; className?: string }) {
  return src ? (
    <img src={src} alt="" className={clsx('[image-rendering:pixelated]', className)} />
  ) : (
    <span className={className} />
  )
}
export interface Stack {
  slot: number | string | null
  id: string
  count: number
  name: unknown
  enchantments: any
  damage: number | null
}
const plainText = (x: any): string => {
  if (!x) return ''
  if (typeof x === 'string') {
    if (!/^["{[]/.test(x)) return x
    try {
      return plainText(JSON.parse(x))
    } catch {
      return x
    }
  }
  if (Array.isArray(x)) return x.map(plainText).join('')
  return `${x.text ?? ''}${plainText(x.extra)}`
}
export const label = (i: Stack) => plainText(i.name) || pretty(i.id)
/** What a slot shows, as in the game. */
export function Item({ i, icons }: { i: Stack | undefined; icons: Record<string, string> }) {
  if (!i) return null
  const levels = i.enchantments?.levels ?? i.enchantments
  const magic = Array.isArray(levels) ? levels.length > 0 : Object.keys(levels ?? {}).length > 0
  return (
    <>
      {icons[i.id] ? (
        <ItemIcon
          src={icons[i.id]}
          className={clsx('pointer-events-none size-[76%] object-contain', magic && 'mc-magic')}
        />
      ) : (
        <span aria-hidden className="p-0.5 text-center text-[9px] leading-tight wrap-anywhere">
          {label(i)}
        </span>
      )}
      {i.count > 1 && <span className="mc-count absolute end-1 bottom-1">{i.count}</span>}
    </>
  )
}
export function describe(i: Stack) {
  const levels = i.enchantments?.levels ?? i.enchantments
  const magic: string[] = Array.isArray(levels)
    ? levels.map((x: any) => `${pretty(x.id)} ${x.lvl}`)
    : Object.entries(levels ?? {}).map(([k, v]) => `${pretty(k)} ${v}`)
  return [label(i), plainText(i.name) && pretty(i.id), ...magic].filter(Boolean).join('\n')
}
/** A picture in the frame of an inventory slot: plugins, mods and servers. */
export function Framed({
  src,
  item = 'enchanted_book',
  className = 'size-10',
}: {
  src?: string | null | undefined
  /** Shown when there is no picture */
  item?: string
  className?: string
}) {
  const [bad, setBad] = useState(false)
  const own = !!src && !bad
  const icons = useIcons(own ? [] : [item])
  return (
    <span
      className={clsx('grid flex-none place-items-center overflow-hidden rounded-lg bg-raise', className)}
    >
      {own ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          className="size-full object-cover"
          onError={() => setBad(true)}
        />
      ) : (
        <ItemIcon src={icons[item]} className="size-[84%] object-contain" />
      )}
    </span>
  )
}
/** A grass block next to the name: this person plays the Bedrock Edition. */
export function Bedrock() {
  return (
    <svg
      viewBox="0 0 16 16"
      className="inline-block size-4 flex-none align-[-2px]"
      role="img"
      aria-label={t('Bedrock Edition')}
    >
      <title>{t('Bedrock Edition')}</title>
      <path fill="#3b3b3b" d="M1 1h14v14H1z" />
      <path
        fill="#6f6f6f"
        d="M1 1h4v3H1zM8 1h3v2H8zM12 4h3v3h-3zM5 5h4v3H5zM1 8h3v3H1zM9 9h4v3H9zM5 12h3v3H5zM13 13h2v2h-2z"
      />
      <path fill="#a3a3a3" d="M6 2h2v2H6zM2 5h2v2H2zM10 6h2v2h-2zM6 9h2v2H6zM2 12h2v2H2zM10 13h2v1h-2z" />
    </svg>
  )
}
export function Face({
  p,
  className = 'size-10',
}: {
  p: { uuid: string; name: string }
  className?: string
}) {
  return (
    <img
      src={image.url(`/minecraft/heads/${p.uuid}?${new URLSearchParams({ name: p.name })}`)}
      alt=""
      loading="lazy"
      className={clsx('flex-none rounded-md bg-raise [image-rendering:pixelated]', className)}
    />
  )
}
