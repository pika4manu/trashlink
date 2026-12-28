import { existsSync, readFileSync } from 'node:fs'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { audit } from '../core/audit.ts'
import { config } from '../core/config.ts'
import { hashToken, randomToken, uuidv7 } from '../core/crypto.ts'
import { ApiError } from '../core/errors.ts'
import { router } from '../core/http.ts'
import { db } from '../db/index.ts'

/** Tickets wait in memory for the program on the computer of the user. They work once and for a minute. */
interface Ticket {
  userId: string
  serverId: string
  serverName: string
  kind: 'edit' | 'console'
  path: string
  write: boolean
  until: number
}
const tickets = new Map<string, Ticket>()
const NAME = 'Airlink for Windows'
const HOURS = 12
const file = (name: string) =>
  readFileSync(
    new URL(
      process.env.AIRLINK_BUNDLED ? `./windows/${name}` : `../../../../deploy/windows/${name}`,
      import.meta.url,
    ),
    'utf8',
  )
/** The number in the program itself. Programs from before there was a number are older. */
const newest = () => Number(/const int Version = (\d+)/.exec(file('Airlink.cs'))?.[1] ?? 1)
function issue(t: Omit<Ticket, 'until'>) {
  const now = Date.now()
  for (const [k, x] of tickets) if (x.until < now) tickets.delete(k)
  const id = randomToken()
  tickets.set(id, { ...t, until: now + 60_000 })
  return { url: `airlink://${config.url.host}/${id}` }
}

export default function desktop(app: FastifyInstance) {
  const route = router(app, '/desktop', 'Desktop')
  const server = router(app, '/servers/:serverId/desktop', 'Desktop')
  const link = z.object({ url: z.string() })
  server('POST /edit', {
    summary: 'Link that opens a file in the editor of the computer. It works once.',
    policy: { server: 'server.files.read', noApiKey: true },
    secret: true,
    body: z.object({ path: z.string().min(1).max(4096) }),
    response: link,
    handler: async ({ actor, access, body }) =>
      issue({
        userId: actor.userId,
        serverId: access.server.id,
        serverName: access.server.name,
        kind: 'edit',
        path: body.path,
        write: access.permissions.has('server.files.write'),
      }),
  })
  server('POST /console', {
    summary: 'Link that opens the console in a terminal window of the computer. It works once.',
    policy: { server: 'server.console.read', noApiKey: true },
    secret: true,
    response: link,
    handler: async ({ actor, access }) =>
      issue({
        userId: actor.userId,
        serverId: access.server.id,
        serverName: access.server.name,
        kind: 'console',
        path: '',
        write: access.permissions.has('server.console.send'),
      }),
  })
  route('POST /open', {
    summary: 'Exchange a link for a key that only reaches files or the console and ends after 12 hours',
    policy: { public: 'The ticket is random, works once and ends after a minute.' },
    rate: 30,
    secret: true,
    body: z.object({ ticket: z.string().min(20).max(100), version: z.number().int().default(1) }),
    response: z.object({
      key: z.string(),
      serverId: z.string(),
      serverName: z.string(),
      kind: z.enum(['edit', 'console']),
      path: z.string(),
      write: z.boolean(),
      outdated: z.boolean(),
    }),
    handler: async ({ body, req }) => {
      const t = tickets.get(body.ticket)
      tickets.delete(body.ticket)
      if (!t || t.until < Date.now()) throw new ApiError(401, 'invalid_token')
      const key = `alk_${randomToken()}`
      const id = uuidv7()
      const scopes =
        t.kind === 'edit'
          ? ['server.files.read', ...(t.write ? ['server.files.write'] : [])]
          : ['server.console.read', ...(t.write ? ['server.console.send'] : [])]
      await db
        .deleteFrom('api_keys')
        .where('user_id', '=', t.userId)
        .where('name', '=', NAME)
        .where('expires_at', '<', new Date())
        .execute()
      await db
        .insertInto('api_keys')
        .values({
          id,
          user_id: t.userId,
          name: NAME,
          prefix: key.slice(0, 10),
          key_hash: hashToken(key),
          scopes,
          ip_allow: [],
          expires_at: new Date(Date.now() + HOURS * 3_600_000),
          mcp: false,
        })
        .execute()
      await audit({ type: 'user', userId: t.userId, ip: req.ip } as any, {
        action: 'account.desktop.open',
        targetType: 'api_key',
        targetId: id,
        changes: { name: t.serverName, ...(t.path ? { path: t.path } : {}) },
      })
      const { until: _, userId: __, ...rest } = t
      return { key, ...rest, outdated: body.version < newest() }
    },
  })
  route('GET /setup', {
    summary: 'Setup for Windows, prepared for this panel',
    policy: { user: true },
    raw: true,
    handler: async ({ reply }) => {
      const ca = config.caFile && existsSync(config.caFile) ? readFileSync(config.caFile, 'utf8').trim() : ''
      const data = JSON.stringify({
        url: config.url.origin,
        host: config.url.host,
        ca,
        version: newest(),
        source: Buffer.from(file('Airlink.cs')).toString('base64'),
      })
      reply
        .type('application/octet-stream')
        .header('content-disposition', 'attachment; filename="airlink-setup.cmd"')
        .send(
          file('setup.cmd')
            .replace('@URL@', () => config.url.origin)
            .replace('@DATA@', () => Buffer.from(data).toString('base64'))
            .replaceAll(/\r?\n/g, '\r\n'),
        )
    },
  })
}
