import { changeOf, featureLimits, type ImageSpec } from '@airlink/schemas'
import type { FastifyInstance } from 'fastify'
import ipaddr from 'ipaddr.js'
import { z } from 'zod'
import { audit } from '../core/audit.ts'
import { config } from '../core/config.ts'
import { decrypt, encrypt, uuidv7 } from '../core/crypto.ts'
import { ApiError, conflict, invalid, isUnique, notFound } from '../core/errors.ts'
import { nodeRequest, nodeToken } from '../core/gateway.ts'
import { router, routes } from '../core/http.ts'
import { log } from '../core/log.ts'
import { db } from '../db/index.ts'
import { onPurge } from './servers.ts'

export interface DnsRecord {
  type: 'A' | 'AAAA' | 'CNAME' | 'SRV'
  name: string
  value: string
  port?: number
}
/** Add another DNS service by implementing these three functions. */
export interface DnsProvider {
  zone(token: string, domain: string): Promise<string>
  create(token: string, zone: string, r: DnsRecord): Promise<string>
  remove(token: string, zone: string, id: string): Promise<void>
}
const cf = async (token: string, method: string, path: string, body?: object): Promise<any> => {
  const r = await fetch(
    `${process.env.AIRLINK_CLOUDFLARE_API ?? 'https://api.cloudflare.com/client/v4'}${path}`,
    {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        'user-agent': 'Airlink',
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    },
  ).catch((e) => {
    throw new ApiError(502, 'dns_unreachable', { message: (e as Error).message })
  })
  const j: any = await r.json().catch(() => ({}))
  if (!r.ok && !(method === 'DELETE' && r.status === 404))
    throw new ApiError(502, 'dns_error', {
      message: j.errors?.map((e: any) => e.message).join('; ') || `HTTP ${r.status}`,
    })
  return j.result
}
export const providers: Record<string, DnsProvider> = {
  cloudflare: {
    async zone(token, domain) {
      // The domain itself may be a part of the zone, such as play.example.com in example.com.
      for (let d = domain; d.includes('.'); d = d.slice(d.indexOf('.') + 1)) {
        const z = await cf(token, 'GET', `/zones?name=${encodeURIComponent(d)}`)
        if (z?.length) return z[0].id
      }
      throw invalid('zone_not_found', { domain })
    },
    create: async (token, zone, r) =>
      (
        await cf(
          token,
          'POST',
          `/zones/${zone}/dns_records`,
          r.type === 'SRV'
            ? {
                type: 'SRV',
                name: r.name,
                ttl: 60,
                data: { priority: 0, weight: 5, port: r.port, target: r.value },
              }
            : { type: r.type, name: r.name, content: r.value, ttl: 60, proxied: false },
        )
      ).id,
    remove: (token, zone, id) => cf(token, 'DELETE', `/zones/${zone}/dns_records/${id}`),
  },
}
const secret = (d: { id: string; token_enc: string }) => decrypt(d.token_enc, `dns_domains:token_enc:${d.id}`)
const address = (host: string): DnsRecord['type'] =>
  ipaddr.isValid(host) ? (ipaddr.parse(host).kind() === 'ipv4' ? 'A' : 'AAAA') : 'CNAME'
const srvNames: Record<string, string> = { minecraft: '_minecraft._tcp' }
async function drop(s: { id: string; records: unknown; domain_id: string }) {
  const d = await db.selectFrom('dns_domains').selectAll().where('id', '=', s.domain_id).executeTakeFirst()
  if (d) for (const id of s.records as string[]) await providers[d.provider]!.remove(secret(d), d.zone_id, id)
  await db.deleteFrom('subdomains').where('id', '=', s.id).execute()
}
onPurge(async (id) => {
  for (const s of await db.selectFrom('subdomains').selectAll().where('server_id', '=', id).execute())
    await drop(s)
})

// ── Web pages of servers, for example live maps ────────────────────────────
const web = new Map<string, { at: number; hit: { server: string; node: string; port: number } | null }>()
async function webTarget(host: string) {
  const c = web.get(host)
  if (c && Date.now() - c.at < 10_000) return c.hit
  const i = host.indexOf('.')
  const r =
    i > 0
      ? await db
          .selectFrom('subdomains as x')
          .innerJoin('dns_domains as d', 'd.id', 'x.domain_id')
          .innerJoin('servers as s', 's.id', 'x.server_id')
          .select(['s.id', 's.node_id', 'x.web_port'])
          .where('x.kind', '=', 'web')
          .where('x.name', '=', host.slice(0, i))
          .where('d.name', '=', host.slice(i + 1))
          .where('s.deleted_at', 'is', null)
          .where('s.suspended_at', 'is', null)
          .executeTakeFirst()
      : undefined
  const hit = r?.web_port ? { server: r.id, node: r.node_id, port: r.web_port } : null
  if (web.size > 5000) web.clear()
  web.set(host, { at: Date.now(), hit })
  return hit
}

export default function domains(app: FastifyInstance) {
  // Runs before anything else: pages of game servers must never reach the panel's own routes.
  app.addHook('onRequest', async (req, reply) => {
    const host = (req.headers.host ?? '').toLowerCase().replace(/:\d+$/, '')
    if (host === config.url.hostname || !host.includes('.') || ipaddr.isValid(host)) return
    const t = await webTarget(host)
    if (!t) return
    const { host: _h, authorization: _a, connection: _c, upgrade: _u, ...headers } = req.headers
    reply.hijack()
    const res = reply.raw
    const fail = (status: number, text: string) => {
      if (res.headersSent) return void res.destroy()
      res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
      res.end(text)
    }
    try {
      const up = nodeRequest(t.node, {
        method: req.method,
        path: `/v1/servers/${t.server}/web/${t.port}${req.url}`,
        token: nodeToken(t.node, { userId: '', serverId: t.server, permissions: ['node.web'] }),
        headers: {
          ...headers,
          'x-forwarded-for': req.ip,
          'x-forwarded-host': host,
          'x-forwarded-proto': config.secure ? 'https' : 'http',
        },
      })
      up.on('response', (r) => {
        if (!r.headers['x-airlink-web']) {
          r.resume()
          return fail(503, 'This page is not available right now.')
        }
        const { connection: _x, 'x-airlink-web': _w, 'strict-transport-security': _s, ...h } = r.headers
        res.writeHead(r.statusCode!, h)
        r.pipe(res).on('error', () => res.destroy())
      })
      up.on('error', () => fail(502, 'This page is not available right now.'))
      res.on('close', () => up.destroy())
      req.raw.pipe(up)
    } catch {
      fail(503, 'This page is not available right now.')
    }
  })
  // The reverse proxy asks here before it requests a certificate, so nobody can make it request certificates for foreign names.
  routes.push({
    method: 'GET',
    url: '/api/tls-allowed',
    policy: { public: 'Only says whether a name belongs to this installation.' },
  })
  app.get('/api/tls-allowed', { schema: { hide: true } as any }, async (req, reply) => {
    const d = String((req.query as { domain?: string }).domain ?? '').toLowerCase()
    const own = d === config.url.hostname
    return reply.code(own || (await webTarget(d)) ? 200 : 404).send()
  })

  const route = router(app, '/servers/:serverId/subdomains', 'Subdomains')
  const view = z.object({
    id: z.string(),
    name: z.string(),
    domain: z.string(),
    host: z.string(),
    kind: z.string(),
    port: z.number().nullable(),
    url: z.string().nullable(),
  })
  route('GET /', {
    summary: 'Names of the server',
    policy: { server: 'server.network.read' },
    response: z.object({
      items: z.array(view),
      domains: z.array(z.object({ id: z.string(), name: z.string() })),
      limit: z.number(),
    }),
    handler: async ({ access }) => ({
      items: (
        await db
          .selectFrom('subdomains as s')
          .innerJoin('dns_domains as d', 'd.id', 's.domain_id')
          .leftJoin('allocations as a', 'a.id', 's.allocation_id')
          .selectAll('s')
          .select(['d.name as domain', 'a.port'])
          .where('s.server_id', '=', access.server.id)
          .orderBy('s.name')
          .execute()
      ).map((s) => ({
        id: s.id,
        name: s.name,
        domain: s.domain,
        host: `${s.name}.${s.domain}`,
        kind: s.kind,
        port: s.kind === 'web' ? s.web_port : s.port,
        url: s.kind === 'web' ? `${config.secure ? 'https' : 'http'}://${s.name}.${s.domain}/` : null,
      })),
      domains: await db
        .selectFrom('dns_domains')
        .select(['id', 'name'])
        .where('enabled', '=', true)
        .orderBy('name')
        .execute(),
      limit: featureLimits.parse(access.server.feature_limits).subdomains ?? 1,
    }),
  })
  route('POST /', {
    summary: 'Claim a name',
    policy: { server: 'server.network.manage' },
    rate: 10,
    status: 201,
    body: z.object({
      domainId: z.uuid(),
      name: z
        .string()
        .toLowerCase()
        .regex(/^[a-z0-9]([a-z0-9-]{0,30}[a-z0-9])?$/),
      kind: z.enum(['game', 'web']).default('game'),
      allocationId: z.uuid().optional(),
      webPort: z.number().int().min(1).max(65535).optional(),
    }),
    response: z.object({ id: z.string() }),
    handler: async ({ actor, access, body: b }) => {
      const s = access.server
      const d = await db
        .selectFrom('dns_domains')
        .selectAll()
        .where('id', '=', b.domainId)
        .where('enabled', '=', true)
        .executeTakeFirst()
      if (!d) throw notFound('domain')
      // Reserved entries may use * as a wildcard and also work as a blocklist.
      if (
        d.reserved.some((r) =>
          new RegExp(
            `^${r
              .toLowerCase()
              .split('*')
              .map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
              .join('.*')}$`,
          ).test(b.name),
        )
      )
        throw conflict('name_reserved')
      const mine = await db
        .selectFrom('subdomains')
        .select('domain_id')
        .where('server_id', '=', s.id)
        .execute()
      if (mine.length >= (featureLimits.parse(s.feature_limits).subdomains ?? 1))
        throw conflict('subdomain_limit')
      if (mine.filter((m) => m.domain_id === d.id).length >= d.per_server) throw conflict('subdomain_limit')
      if (b.kind === 'web' && !b.webPort) throw invalid('port_required')
      const a = await db
        .selectFrom('allocations as a')
        .innerJoin('nodes as n', 'n.id', 'a.node_id')
        .select(['a.id', 'a.ip', 'a.port', 'a.alias', 'n.address'])
        .where('a.server_id', '=', s.id)
        .$if(!!b.allocationId, (q) => q.where('a.id', '=', b.allocationId!))
        .orderBy('a.is_primary', 'desc')
        .executeTakeFirst()
      const ip = a?.ip.split('/')[0]
      const host =
        b.kind === 'web'
          ? config.url.hostname
          : (a?.alias ??
            (ip && !['0.0.0.0', '::'].includes(ip) && ipaddr.parse(ip).range() === 'unicast'
              ? ip
              : a?.address))
      if (!host || host === 'localhost') throw conflict('no_public_address')
      const id = uuidv7()
      await db
        .insertInto('subdomains')
        .values({
          id,
          server_id: s.id,
          domain_id: d.id,
          name: b.name,
          kind: b.kind,
          allocation_id: b.kind === 'game' ? a!.id : null,
          web_port: b.kind === 'web' ? b.webPort! : null,
        })
        .execute()
        .catch((e) => {
          throw isUnique(e) ? conflict('name_taken') : e
        })
      const full = `${b.name}.${d.name}`
      const image = (
        await db
          .selectFrom('image_versions')
          .select('normalized')
          .where('id', '=', s.image_version_id)
          .executeTakeFirstOrThrow()
      ).normalized as unknown as ImageSpec
      const srv = b.kind === 'game' ? srvNames[image.query] : undefined
      const records: DnsRecord[] = [
        { type: address(host), name: full, value: host },
        ...(srv ? [{ type: 'SRV' as const, name: `${srv}.${full}`, value: full, port: a!.port }] : []),
      ]
      const made: string[] = []
      try {
        for (const r of records) made.push(await providers[d.provider]!.create(secret(d), d.zone_id, r))
      } catch (e) {
        for (const r of made)
          await providers[d.provider]!.remove(secret(d), d.zone_id, r).catch((err) =>
            log.error({ err, record: r }, 'DNS record left behind'),
          )
        await db.deleteFrom('subdomains').where('id', '=', id).execute()
        throw e
      }
      await db
        .updateTable('subdomains')
        .set({ records: JSON.stringify(made) })
        .where('id', '=', id)
        .execute()
      web.delete(full)
      await audit(actor, {
        action: 'server.subdomain.create',
        targetType: 'subdomain',
        targetId: id,
        serverId: s.id,
        changes: { name: full, kind: b.kind },
      })
      return { id }
    },
  })
  route('DELETE /:subdomainId', {
    summary: 'Give up a name',
    policy: { server: 'server.network.manage' },
    handler: async ({ actor, access, params }) => {
      const s = await db
        .selectFrom('subdomains')
        .selectAll()
        .where('id', '=', (params as any).subdomainId)
        .where('server_id', '=', access.server.id)
        .executeTakeFirst()
      if (!s) throw notFound('subdomain')
      await drop(s)
      web.clear()
      await audit(actor, {
        action: 'server.subdomain.delete',
        targetType: 'subdomain',
        targetId: s.id,
        serverId: access.server.id,
        changes: { name: s.name },
      })
    },
  })

  const adm = router(app, '/admin/domains', 'Subdomains')
  const domain = z.object({
    name: z
      .string()
      .toLowerCase()
      .regex(/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/),
    provider: z.enum(Object.keys(providers) as [string]).default('cloudflare'),
    token: z.string().max(500).default(''),
    reserved: z.array(z.string().max(40)).max(1000).default(['www', 'mail', 'panel', 'api', 'admin', 'ns*']),
    perServer: z.number().int().min(1).max(50).default(1),
    enabled: z.boolean().default(true),
  })
  adm('GET /', {
    summary: 'Domains for servers',
    policy: { admin: 'admin.domains.manage' },
    response: z.array(domain.omit({ token: true }).extend({ id: z.string(), names: z.number() })),
    handler: async () =>
      (
        await db
          .selectFrom('dns_domains as d')
          .selectAll('d')
          .select((e) =>
            e
              .selectFrom('subdomains')
              .select((x) => x.fn.countAll<number>().as('n'))
              .whereRef('domain_id', '=', 'd.id')
              .as('n'),
          )
          .orderBy('name')
          .execute()
      ).map((d) => ({
        id: d.id,
        name: d.name,
        provider: d.provider,
        reserved: d.reserved,
        perServer: d.per_server,
        enabled: d.enabled,
        names: Number(d.n),
      })),
  })
  adm('POST /', {
    summary: 'Connect a domain. The token is checked first.',
    policy: { admin: 'admin.domains.manage', elevated: true },
    status: 201,
    body: domain,
    response: z.object({ id: z.string() }),
    handler: async ({ actor, body: b }) => {
      const zone_id = await providers[b.provider]!.zone(b.token, b.name)
      const id = uuidv7()
      await db
        .insertInto('dns_domains')
        .values({
          id,
          name: b.name,
          provider: b.provider,
          zone_id,
          token_enc: encrypt(b.token, `dns_domains:token_enc:${id}`),
          reserved: b.reserved,
          per_server: b.perServer,
          enabled: b.enabled,
        })
        .execute()
        .catch((e) => {
          throw isUnique(e) ? conflict('name_taken') : e
        })
      await audit(actor, {
        action: 'domain.create',
        targetType: 'domain',
        targetId: id,
        changes: { name: b.name },
      })
      return { id }
    },
  })
  adm('PATCH /:domainId', {
    summary: 'Change a domain',
    policy: { admin: 'admin.domains.manage', elevated: true },
    body: changeOf(domain.omit({ name: true, provider: true })),
    handler: async ({ actor, params, body, req }) => {
      const id = (params as any).domainId
      const d = await db.selectFrom('dns_domains').selectAll().where('id', '=', id).executeTakeFirst()
      if (!d) throw notFound('domain')
      const has = (k: string) => k in (req.body as object)
      if (body.token) await providers[d.provider]!.zone(body.token, d.name)
      await db
        .updateTable('dns_domains')
        .set({
          id,
          ...(has('reserved') ? { reserved: body.reserved } : {}),
          ...(has('perServer') ? { per_server: body.perServer } : {}),
          ...(has('enabled') ? { enabled: body.enabled } : {}),
          ...(body.token ? { token_enc: encrypt(body.token, `dns_domains:token_enc:${id}`) } : {}),
        })
        .where('id', '=', id)
        .execute()
      await audit(actor, {
        action: 'domain.update',
        targetType: 'domain',
        targetId: id,
        changes: { ...body, token: undefined },
      })
    },
  })
  adm('DELETE /:domainId', {
    summary: 'Disconnect a domain and remove its names',
    policy: { admin: 'admin.domains.manage', elevated: true },
    handler: async ({ actor, params }) => {
      const id = (params as any).domainId
      for (const s of await db.selectFrom('subdomains').selectAll().where('domain_id', '=', id).execute())
        await drop(s)
      await db.deleteFrom('dns_domains').where('id', '=', id).execute()
      web.clear()
      await audit(actor, { action: 'domain.delete', targetType: 'domain', targetId: id })
    },
  })
}
