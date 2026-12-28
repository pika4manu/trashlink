import { createHash } from 'node:crypto'
import { unzipSync } from 'fflate'
import { sql } from 'kysely'
import { audit } from '../core/audit.ts'
import { randomToken, uuidv7 } from '../core/crypto.ts'
import { type ServerFiles, serverFiles } from '../core/files.ts'
import { command } from '../core/gateway.ts'
import { defineJob, enqueue, getJob, type JobContext, JobError } from '../core/jobs.ts'
import { safeFetch } from '../core/net.ts'
import { extendSpec } from '../core/spec.ts'
import { db } from '../db/index.ts'
import { createBackup } from '../modules/backups.ts'
import { child } from '../modules/infra.ts'
import { applyNow, takePorts, touchServer } from '../modules/servers.ts'
import { editConfig, type Format, type Value } from './configs.ts'
import { best, type ContentKind, type Planned } from './content.ts'
import { ask, forget, info, javaImage, running, type Srv, tail } from './server.ts'
import { getJson, javaOf, software } from './software.ts'

defineJob('files.fetchMany', {
  where: 'node',
  build: async (job) => ({ case: 'fetchMany', value: job.input }) as any,
})
export const load = async (id: string): Promise<Srv & { owner_id: string; suspended_at: Date | null }> => {
  const s = await db
    .selectFrom('servers')
    .selectAll()
    .where('id', '=', id)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!s) throw new JobError('not_found')
  return s
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function until(id: string, ok: (state: string) => boolean, ms: number, signal: AbortSignal) {
  const end = Date.now() + ms
  for (;;) {
    const s = (await load(id)).state
    if (ok(s)) return s
    if (signal.aborted) throw new JobError('cancelled')
    if (Date.now() > end) return s
    await wait(500)
  }
}
export async function stop(s: Srv, signal: AbortSignal) {
  if (!running((await load(s.id)).state)) return false
  await command(s.node_id, { case: 'power', value: { serverId: s.id, action: 'stop' } })
  if (running(await until(s.id, (x) => !running(x), 120_000, signal)))
    throw new JobError('stop_failed', 'The server did not stop in time.')
  return true
}
/** Starts the server and waits until it is ready. Returns the console output of this start. */
export async function startAndCheck(s: Srv, signal: AbortSignal): Promise<string[]> {
  const from = (await tail(s, 1)).at(-1)?.s ?? 0
  await command(s.node_id, { case: 'power', value: { serverId: s.id, action: 'start' } })
  await wait(1000)
  const state = await until(
    s.id,
    (x) => x === 'running' || x === 'crashed' || x === 'offline',
    300_000,
    signal,
  )
  const lines = (await tail(s, 5000)).filter((l) => l.s > from).map((l) => l.x)
  if (state !== 'running')
    throw new JobError(
      'start_failed',
      lines.slice(-15).join('\n').slice(-1500) || 'The server did not start.',
    )
  return lines
}
async function backup(ctx: JobContext, s: Srv, name: string) {
  await ctx.progress({ phase: 'backup' })
  const b = await createBackup(null, s, { name, automatic: true })
  for (;;) {
    const j = await getJob(b.jobId)
    if (j?.status === 'succeeded') return b.id
    if (!j || j.finished_at) throw new JobError('backup_failed', j?.error_message ?? '')
    if (ctx.signal.aborted) throw new JobError('cancelled')
    await wait(400)
  }
}
/** Remembers how to undo each step, newest first. */
export class Journal {
  private undo: (() => Promise<unknown>)[] = []
  add(f: () => Promise<unknown>) {
    this.undo.push(f)
  }
  async rollback(log: (l: string) => Promise<void>) {
    for (const f of this.undo.reverse())
      await f().catch((e) => log(`Undo step failed: ${(e as Error).message}`))
  }
  async write(f: ServerFiles, path: string, data: string | Buffer) {
    const old = await f.read(path, 50_000_000).catch(() => null)
    this.add(() => (old ? f.write(path, old) : f.remove([path], true)))
    await f.write(path, data)
  }
}

// ── Change software ─────────────────────────────────────────────────────────
const ARGS = '@unix_args.txt'
const QUILT = 'quilt-server-launch.jar'
const PORT = ' --port {{SERVER_PORT}}'
const START = /-jar\s+(\{\{\w+\}\}|\S+)|@\S*unix_args\.txt/
defineJob('mc.script', { where: 'node', build: async (job) => ({ case: 'script', value: job.input }) as any })
defineJob('mc.software', {
  where: 'panel',
  async run(ctx) {
    const { job, signal, progress } = ctx
    const i = job.input as { software: string; version: string; build?: string; backup: boolean }
    const p = software[i.software]
    if (!p) throw new JobError('unknown_software')
    let s = await load(job.server_id!)
    const f = serverFiles(s)
    const b = await p.build(i.version, i.build)
    const backupId = i.backup ? await backup(ctx, s, `${p.name} ${i.version}`) : null
    await progress({ phase: 'stopping' })
    const was = await stop(s, signal)
    const j = new Journal()
    const vars = Object.fromEntries(
      (
        await db
          .selectFrom('server_variables')
          .select(['key', 'value'])
          .where('server_id', '=', s.id)
          .execute()
      ).map((v) => [v.key, v.value]),
    )
    const jar = vars.SERVER_JARFILE || 'server.jar'
    try {
      const java = await javaOf(i.software, i.version)
      const image = await javaImage(s, java)
      const had = await f.exists(jar)
      let startup = s.startup
      if (b.installer) {
        await progress({ phase: 'downloading' })
        await child(
          job,
          'files.fetchMany',
          s.node_id,
          { items: [{ url: b.url, target: '.airlink-installer.jar', checksum: b.checksum }], remove: [] },
          signal,
        )
        j.add(() => f.remove(['.airlink-installer.jar'], true))
        await progress({ phase: 'installing' })
        const args =
          b.installer === 'quilt'
            ? `install server ${i.version} ${b.build} --download-server --install-dir=.`
            : '--installServer .'
        await child(
          job,
          'mc.script',
          s.node_id,
          {
            image,
            script: `set -e\njava -jar .airlink-installer.jar ${args}\nrm -f .airlink-installer.jar .airlink-installer.jar.log installer.log run.bat\n${b.installer === 'quilt' ? '' : `cp libraries/net/${b.installer === 'forge' ? `minecraftforge/forge/${i.version}-${b.build}` : `neoforged/neoforge/${b.build}`}/unix_args.txt unix_args.txt\n`}`,
            env: {},
            output: '',
            shell: 'bash',
          },
          signal,
        )
        // These start from their own launcher or argument file. A jar with the usual name stays as it is, because Quilt needs it.
        startup = startup.replace(START, b.installer === 'quilt' ? `-jar ${QUILT}` : ARGS)
        if (had && b.installer !== 'quilt') {
          await f.move(jar, `${jar}.old`, true)
          j.add(() => f.move(`${jar}.old`, jar, true))
        }
      } else {
        await progress({ phase: 'downloading' })
        await child(
          job,
          'files.fetchMany',
          s.node_id,
          { items: [{ url: b.url, target: `${jar}.new`, checksum: b.checksum }], remove: [] },
          signal,
        )
        if (had) {
          await f.move(jar, `${jar}.old`, true)
          j.add(() => f.move(`${jar}.old`, jar, true))
        }
        await f.move(`${jar}.new`, jar, true)
      }
      if (!b.installer)
        startup = startup.replace(
          /-jar\s+quilt-server-launch\.jar|@\S*unix_args\.txt/,
          vars.SERVER_JARFILE ? '-jar {{SERVER_JARFILE}}' : `-jar ${jar}`,
        )
      startup = startup.replaceAll(PORT, '')
      // The proxy does not read server.properties, so it gets the port as an argument.
      if (i.software === 'velocity') startup = startup.replace(START, (x) => `${x}${PORT}`)
      const before = {
        docker_image: s.docker_image,
        startup: s.startup,
        features: JSON.stringify(s.features),
      }
      j.add(async () => {
        await db.updateTable('servers').set(before).where('id', '=', s.id).execute()
        await applyNow(s.id)
      })
      await db
        .updateTable('servers')
        .set({
          docker_image: image,
          startup,
          features: JSON.stringify({
            ...(s.features as object),
            mc: { software: i.software, version: i.version, build: b.build },
          }),
        })
        .where('id', '=', s.id)
        .execute()
      // Image variables that name a version would undo this change on the next reinstall.
      for (const k of ['MINECRAFT_VERSION', 'MC_VERSION', 'VANILLA_VERSION', 'VELOCITY_VERSION'])
        if (k in vars)
          await db
            .updateTable('server_variables')
            .set({ value: i.version })
            .where('server_id', '=', s.id)
            .where('key', '=', k)
            .execute()
      if ('BUILD_NUMBER' in vars)
        await db
          .updateTable('server_variables')
          .set({ value: b.build })
          .where('server_id', '=', s.id)
          .where('key', '=', 'BUILD_NUMBER')
          .execute()
      await applyNow(s.id)
      forget(s.id)
      s = await load(s.id)
      const now = await info(s)
      if (now?.software !== i.software || (p.kind !== 'proxy' && now.version !== i.version))
        throw new JobError(
          'verification_failed',
          `Found ${now?.software ?? 'nothing'} ${now?.version ?? ''} after the installation.`,
        )
      await audit(null, {
        action: 'server.minecraft.software',
        targetType: 'server',
        targetId: s.id,
        serverId: s.id,
        changes: { software: i.software, version: i.version, build: b.build },
      })
      if (was) {
        await progress({ phase: 'starting' })
        await startAndCheck(s, signal)
      }
      return { software: i.software, version: i.version, build: b.build, java, backupId }
    } catch (e) {
      await progress({ phase: 'rolling_back' })
      // An upgraded world cannot be opened by the older version, so a start that failed late keeps the new software and points to the backup.
      if ((e as JobError).code === 'start_failed')
        throw new JobError(
          'start_failed',
          `${(e as Error).message}\n${backupId ? 'The new software is installed. Restore the backup to go back.' : ''}`,
        )
      await stop(s, new AbortController().signal).catch(() => {})
      await j.rollback(ctx.log)
      forget(s.id)
      if (was)
        await command(s.node_id, { case: 'power', value: { serverId: s.id, action: 'start' } }).catch(
          () => {},
        )
      throw e
    }
  },
})

// ── Plugins, mods, datapacks ────────────────────────────────────────────────
export const folderFor = (kind: ContentKind, i: { folder: string | null }, world: string) =>
  kind === 'datapack'
    ? `${world}/datapacks`
    : kind === 'resourcepack'
      ? 'resourcepacks'
      : (i.folder ?? 'plugins')
export async function install(
  job: { id: string; actor_id: string | null; server_id: string | null },
  s: Srv,
  kind: ContentKind,
  items: Planned[],
  folder: string,
  signal: AbortSignal,
  j?: Journal,
) {
  const f = serverFiles(s)
  const old = await db
    .selectFrom('server_content')
    .selectAll()
    .where('server_id', '=', s.id)
    .where(
      'source',
      'in',
      items.map((i) => i.source),
    )
    .where(
      'project_id',
      'in',
      items.map((i) => i.projectId),
    )
    .execute()
  const files = items.map((i) => ({ i, path: `${folder}/${i.version.file!.name}` }))
  // The previous file stays in the recycle bin, so an update can be undone.
  const gone = old.filter((o) => !files.some((x) => x.path === o.path)).map((o) => o.path)
  for (const p of gone)
    if (await f.exists(p)) {
      if (j) {
        const bak = await f.read(p, 200_000_000)
        j.add(() => f.write(p, bak!))
      }
    }
  for (const x of files) j?.add(() => f.remove([x.path], true))
  await child(
    job,
    'files.fetchMany',
    s.node_id,
    {
      items: files.map((x) => ({
        url: x.i.version.file!.url,
        target: x.path,
        checksum: x.i.version.file!.checksum,
      })),
      remove: [],
    },
    signal,
  )
  const there: string[] = []
  for (const p of gone) if (await f.exists(p)) there.push(p)
  if (there.length) await f.remove(there)
  await db.transaction().execute(async (trx) => {
    if (old.length)
      await trx
        .deleteFrom('server_content')
        .where(
          'id',
          'in',
          old.map((o) => o.id),
        )
        .execute()
    for (const { i, path } of files)
      await trx
        .insertInto('server_content')
        .values({
          id: uuidv7(),
          server_id: s.id,
          kind,
          path,
          source: i.source,
          project_id: i.projectId,
          version_id: i.version.id,
          name: i.name,
          version: i.version.version,
          icon_url: i.icon,
          sha512: i.version.file!.checksum.startsWith('sha512:') ? i.version.file!.checksum.slice(7) : null,
          pinned: old.find((o) => o.project_id === i.projectId)?.pinned ?? false,
          dependencies: JSON.stringify(
            i.version.deps.filter((d) => d.kind === 'required').map((d) => d.projectId),
          ),
        })
        .onConflict((c) =>
          c.columns(['server_id', 'path']).doUpdateSet({
            version_id: i.version.id,
            version: i.version.version,
            project_id: i.projectId,
            source: i.source,
            name: i.name,
            installed_at: new Date(),
          }),
        )
        .execute()
  })
  j?.add(async () => {
    await db
      .deleteFrom('server_content')
      .where('server_id', '=', s.id)
      .where(
        'path',
        'in',
        files.map((x) => x.path),
      )
      .execute()
    if (old.length)
      await db
        .insertInto('server_content')
        .values(old.map((o) => ({ ...o, dependencies: JSON.stringify(o.dependencies) })))
        .onConflict((c) => c.doNothing())
        .execute()
  })
  return files.map((x) => x.path)
}
defineJob('mc.content', {
  where: 'panel',
  async run({ job, signal, progress }) {
    const i = job.input as unknown as { kind: ContentKind; items: Planned[]; folder: string }
    const s = await load(job.server_id!)
    await progress({ phase: 'downloading', done: 0, total: i.items.length, unit: 'files' })
    const paths = await install(job, s, i.kind, i.items, i.folder, signal)
    return { paths, restart: running((await load(s.id)).state) && i.kind !== 'datapack' }
  },
})
defineJob('mc.modpack', {
  where: 'panel',
  async run(ctx) {
    const { job, signal, progress } = ctx
    const i = job.input as { url: string; checksum: string; name: string; backup: boolean; version: string }
    const s = await load(job.server_id!)
    const f = serverFiles(s)
    await progress({ phase: 'downloading' })
    const r = await safeFetch(i.url, { maxBytes: 300_000_000, timeout: 120_000 })
    if (r.status !== 200) throw new JobError('download_failed', `HTTP ${r.status}`)
    const [algo, want] = i.checksum.split(':') as [string, string]
    if (want && createHash(algo).update(r.body).digest('hex') !== want)
      throw new JobError('checksum_mismatch')
    const z = unzipSync(r.body, {
      filter: (x) => x.originalSize < 200_000_000 && !x.name.split('/').includes('..'),
    })
    const doc = z['modrinth.index.json']
    if (!doc)
      throw new JobError(
        'unsupported_modpack',
        'Only modpacks in the Modrinth format (.mrpack) can be installed automatically.',
      )
    const idx = JSON.parse(new TextDecoder().decode(doc))
    const deps = idx.dependencies as Record<string, string>
    const loader = deps['fabric-loader']
      ? 'fabric'
      : deps['quilt-loader']
        ? 'quilt'
        : deps.neoforge
          ? 'neoforge'
          : deps.forge
            ? 'forge'
            : 'vanilla'
    const build = deps['fabric-loader'] ?? deps['quilt-loader'] ?? deps.neoforge ?? deps.forge
    // The format allows only these hosts, and paths must stay inside the server.
    const hosts = ['cdn.modrinth.com', 'github.com', 'raw.githubusercontent.com', 'gitlab.com']
    const files = (idx.files as any[]).filter((x) => x.env?.server !== 'unsupported')
    for (const x of files)
      if (
        x.path.startsWith('/') ||
        x.path.split(/[\\/]/).includes('..') ||
        !hosts.includes(new URL(x.downloads[0]).hostname)
      )
        throw new JobError('invalid_modpack', x.path)
    const backupId = i.backup ? await backup(ctx, s, i.name) : null
    const now = await info(s).catch(() => null)
    if (
      now?.software !== loader ||
      now.version !== deps.minecraft ||
      (now.build !== build && loader !== 'vanilla')
    )
      await child(
        job,
        'mc.software',
        null as any,
        { software: loader, version: deps.minecraft, build, backup: false },
        signal,
      )
    const was = await stop(await load(s.id), signal)
    // Mods of an earlier pack would stop the new one from loading.
    if (await f.exists('mods')) await f.move('mods', `mods-before-${Date.now()}`)
    await progress({ phase: 'downloading_mods', done: 0, total: files.length, unit: 'files' })
    await child(
      job,
      'files.fetchMany',
      s.node_id,
      {
        items: files.map((x) => ({
          url: x.downloads[0],
          target: x.path,
          checksum: `sha512:${x.hashes.sha512}`,
        })),
        remove: [],
      },
      signal,
    )
    const over = Object.entries(z)
      .filter(([n]) => /^(server-)?overrides\//.test(n) && !n.endsWith('/'))
      .sort(([a], [b]) => Number(a.startsWith('server-')) - Number(b.startsWith('server-')))
    let n = 0
    for (const [name, data] of over) {
      await f.write(name.replace(/^(server-)?overrides\//, ''), Buffer.from(data))
      if (++n % 10 === 0)
        await progress({ phase: 'copying_settings', done: n, total: over.length, unit: 'files' })
    }
    await db
      .deleteFrom('server_content')
      .where('server_id', '=', s.id)
      .where('kind', 'in', ['mod', 'plugin', 'modpack'])
      .execute()
    await db
      .updateTable('servers')
      .set({
        features: sql`features || ${JSON.stringify({ modpack: { name: i.name, version: i.version } })}::jsonb`,
      })
      .where('id', '=', s.id)
      .execute()
    if (was) {
      await progress({ phase: 'starting' })
      await startAndCheck(await load(s.id), signal)
    }
    return { loader, minecraft: deps.minecraft, mods: files.length, backupId }
  },
})

// ── Guided setups ───────────────────────────────────────────────────────────
type SetupInput = { kind: string; backends?: { id: string; name: string }[]; javaPort?: number }
const setText = async (
  j: Journal,
  s: Srv,
  path: string,
  format: Format,
  changes: { path: string[]; value: Value }[],
) => {
  const f = serverFiles(s)
  const old = (await f.text(path)) ?? ''
  await j.write(f, path, editConfig(old, format, changes))
}
/** Takes a free port of the node. The firewall and the container open TCP and UDP for every port of a server. */
async function port(j: Journal, s: Srv): Promise<number> {
  const [a] = await db.transaction().execute((trx) => takePorts(trx, s.node_id, s.id, 1))
  j.add(async () => {
    await db
      .updateTable('allocations')
      .set({ server_id: null, is_primary: false })
      .where('id', '=', a!.id)
      .execute()
    await touchServer(s.id)
  })
  await applyNow(s.id)
  return a!.port
}
const failed = (lines: string[], plugin: string) =>
  lines.find((l) =>
    new RegExp(
      `(Error occurred while enabling|Could not load|Failed to load|Unable to load).*${plugin}`,
      'i',
    ).test(l),
  )
const enabled = (lines: string[], plugin: string) =>
  lines.some((l) =>
    new RegExp(
      `(Enabling|Loading server plugin|Loaded plugin|Loading) ${plugin}\\b|\\[${plugin}\\]|- ${plugin}`,
      'i',
    ).test(l),
  )
/** Some plugins finish a moment after the server reports that it is ready. */
async function seenLine(s: Srv, lines: string[], re: RegExp, ms = 20_000) {
  const end = Date.now() + ms
  for (;;) {
    if (lines.some((l) => re.test(l)) || (await tail(s, 400)).some((l) => re.test(l.x))) return true
    if (Date.now() > end) return false
    await wait(500)
  }
}
async function add(ctx: JobContext, j: Journal, s: Srv, list: { source: string; id: string }[]) {
  const i = await info(s)
  if (!i?.folder) throw new JobError('unsupported_software', 'This server cannot load plugins or mods.')
  const kind = i.kind === 'mods' ? 'mod' : 'plugin'
  const items: Planned[] = []
  for (const x of list) {
    const b = await best(
      x.source,
      x.id,
      { loaders: i.loaders, version: i.kind === 'proxy' ? '' : i.version },
      kind,
    )
    if (!b?.version.file)
      throw new JobError('no_compatible_version', `${x.id} has no version for ${i.name} ${i.version}.`)
    items.push({
      source: x.source,
      projectId: b.version.projectId,
      name: x.id,
      icon: null,
      version: b.version,
      exact: b.exact,
      requiredBy: null,
    })
  }
  await install(ctx.job, s, kind, items, i.folder, ctx.signal, j)
  return items
}
async function geyser(j: Journal, ctx: JobContext, s: Srv, project: 'geyser' | 'floodgate') {
  const i = (await info(s))!
  const platform =
    i.kind === 'proxy'
      ? 'velocity'
      : i.kind === 'plugins'
        ? 'spigot'
        : i.software === 'fabric' || i.software === 'quilt'
          ? 'fabric'
          : 'neoforge'
  const b = await getJson(
    `https://download.geysermc.org/v2/projects/${project}/versions/latest/builds/latest`,
  )
  const d = b.downloads[platform]
  if (!d) throw new JobError('no_compatible_version', `${project} is not available for ${i.name}.`)
  const path = `${i.folder}/${d.name}`
  const f = serverFiles(s)
  if (!(await f.exists(path))) j.add(() => f.remove([path], true))
  await child(
    ctx.job,
    'files.fetchMany',
    s.node_id,
    {
      items: [
        {
          url: `https://download.geysermc.org/v2/projects/${project}/versions/${b.version}/builds/${b.build}/downloads/${platform}`,
          target: path,
          checksum: `sha256:${d.sha256}`,
        },
      ],
      remove: [],
    },
    ctx.signal,
  )
  return b.version as string
}
const setups: Record<string, (ctx: JobContext, j: Journal, s: Srv, input: SetupInput) => Promise<object>> = {
  async via(ctx, j, s) {
    await add(
      ctx,
      j,
      s,
      ['ViaVersion', 'ViaBackwards', 'ViaRewind'].map((id) => ({ source: 'hangar', id })),
    )
    await ctx.progress({ phase: 'restarting' })
    await stop(s, ctx.signal)
    const lines = await startAndCheck(s, ctx.signal)
    await ctx.progress({ phase: 'verifying' })
    for (const p of ['ViaVersion', 'ViaBackwards', 'ViaRewind']) {
      const bad = failed(lines, p)
      if (bad || !enabled(lines, p)) throw new JobError('verification_failed', bad ?? `${p} did not load.`)
    }
    return { plugins: 3 }
  },
  async luckperms(ctx, j, s) {
    const i = await info(s)
    if (i?.kind === 'mods') await add(ctx, j, s, [{ source: 'modrinth', id: 'luckperms' }])
    else await add(ctx, j, s, [{ source: 'modrinth', id: 'luckperms' }])
    await ctx.progress({ phase: 'restarting' })
    await stop(s, ctx.signal)
    const lines = await startAndCheck(s, ctx.signal)
    await ctx.progress({ phase: 'verifying' })
    const bad = failed(lines, 'LuckPerms')
    if (bad) throw new JobError('verification_failed', bad)
    const r = await ask(s, 'lp info', /Running LuckPerms|LuckPerms v[\d.]+/i, 10_000)
    if (!r.match) throw new JobError('verification_failed', 'LuckPerms did not answer to "lp info".')
    return { answer: r.match[0] }
  },
  async voicechat(ctx, j, s) {
    const i = (await info(s))!
    await add(ctx, j, s, [{ source: 'modrinth', id: 'simple-voice-chat' }])
    const p = await port(j, s)
    const path = `${i.kind === 'mods' ? 'config' : 'plugins'}/voicechat/voicechat-server.properties`
    await setText(j, s, path, 'properties', [{ path: ['port'], value: p }])
    await ctx.progress({ phase: 'restarting' })
    await stop(s, ctx.signal)
    const lines = await startAndCheck(s, ctx.signal)
    await ctx.progress({ phase: 'verifying' })
    if (!(await seenLine(s, lines, new RegExp(`voice chat server started at port ${p}\\b`, 'i'))))
      throw new JobError(
        'verification_failed',
        failed(lines, 'voicechat') ?? `The voice server did not open port ${p}.`,
      )
    return { port: p, protocol: 'udp' }
  },
  async geyser(ctx, j, s) {
    const i = (await info(s))!
    const f = serverFiles(s)
    const version = await geyser(j, ctx, s, 'geyser')
    await geyser(j, ctx, s, 'floodgate')
    const p = await port(j, s)
    const dir =
      i.kind === 'mods'
        ? 'config/Geyser-Fabric'
        : i.kind === 'proxy'
          ? 'plugins/Geyser-Velocity'
          : 'plugins/Geyser-Spigot'
    const path = `${dir}/config.yml`
    // The first start writes the complete config with its explanations. Only then the values are changed.
    if (!(await f.exists(path))) {
      await ctx.progress({ phase: 'starting' })
      await stop(s, ctx.signal)
      await startAndCheck(s, ctx.signal)
      j.add(() => f.remove([dir], true))
    }
    const text = await f.text(path)
    if (!text) throw new JobError('verification_failed', 'Geyser did not create its config.')
    const auth = /^java:/m.test(text) ? ['java', 'auth-type'] : ['remote', 'auth-type']
    await setText(j, s, path, 'yaml', [
      { path: ['bedrock', 'port'], value: p },
      { path: auth, value: 'floodgate' },
      ...(/^\s+clone-remote-port:/m.test(text)
        ? [{ path: ['bedrock', 'clone-remote-port'], value: false }]
        : []),
    ])
    await ctx.progress({ phase: 'restarting' })
    await stop(s, ctx.signal)
    const lines = await startAndCheck(s, ctx.signal)
    await ctx.progress({ phase: 'verifying' })
    if (!(await seenLine(s, lines, new RegExp(`geyser.*started.* on .*:${p}\\b`, 'i'))))
      throw new JobError('verification_failed', failed(lines, 'Geyser') ?? `Geyser did not open port ${p}.`)
    return { port: p, protocol: 'udp', version }
  },
  async velocity(ctx, j, proxy, input) {
    const pf = serverFiles(proxy)
    if ((await info(proxy))?.software !== 'velocity')
      throw new JobError('unsupported_software', 'Choose a server that runs Velocity.')
    const backends = input.backends ?? []
    if (!backends.length) throw new JobError('no_backends')
    if (!(await pf.exists('velocity.toml'))) {
      await ctx.progress({ phase: 'starting' })
      await stop(proxy, ctx.signal)
      await startAndCheck(proxy, ctx.signal)
    }
    let secret = (await pf.text('forwarding.secret'))?.trim()
    if (!secret) {
      secret = randomToken(24)
      await j.write(pf, 'forwarding.secret', secret)
    }
    const addr: { name: string; to: string }[] = []
    for (const b of backends) {
      const s = await load(b.id)
      const i = await info(s)
      if (
        !i ||
        i.kind === 'proxy' ||
        (i.kind === 'plugins'
          ? i.software !== 'folia' && !['paper', 'purpur'].includes(i.software)
          : i.software !== 'fabric')
      )
        throw new JobError(
          'unsupported_software',
          `${s.name} cannot be placed behind Velocity automatically.`,
        )
      const a = await db
        .selectFrom('allocations')
        .innerJoin('nodes', 'nodes.id', 'allocations.node_id')
        .select(['ip', 'port', 'address'])
        .where('server_id', '=', s.id)
        .orderBy('is_primary', 'desc')
        .executeTakeFirst()
      if (!a) throw new JobError('no_address', s.name)
      addr.push({ name: b.name, to: `${s.node_id === proxy.node_id ? '172.17.0.1' : a.address}:${a.port}` })
      await ctx.progress({ phase: 'configuring' })
      const wasUp = running(s.state)
      if (i.kind === 'plugins') {
        if (!(await serverFiles(s).exists('config/paper-global.yml'))) {
          await stop(s, ctx.signal)
          await startAndCheck(s, ctx.signal)
        }
        await stop(s, ctx.signal)
        await setText(j, s, 'config/paper-global.yml', 'yaml', [
          { path: ['proxies', 'velocity', 'enabled'], value: true },
          { path: ['proxies', 'velocity', 'online-mode'], value: true },
          { path: ['proxies', 'velocity', 'secret'], value: secret },
        ])
      } else {
        await stop(s, ctx.signal)
        await add(ctx, j, s, [{ source: 'modrinth', id: 'fabricproxy-lite' }])
        await setText(j, s, 'config/FabricProxy-Lite.toml', 'toml', [{ path: ['secret'], value: secret }])
      }
      // Only the proxy checks accounts now. Paper refuses players who do not come through it.
      await setText(j, s, 'server.properties', 'properties', [{ path: ['online-mode'], value: false }])
      j.add(async () => {
        await stop(await load(s.id), new AbortController().signal)
        if (wasUp) await command(s.node_id, { case: 'power', value: { serverId: s.id, action: 'start' } })
      })
      await startAndCheck(s, ctx.signal)
    }
    await stop(proxy, ctx.signal)
    const own = await db
      .selectFrom('allocations')
      .select('port')
      .where('server_id', '=', proxy.id)
      .orderBy('is_primary', 'desc')
      .executeTakeFirstOrThrow()
    // Servers that come with the example config do not exist, so they are replaced.
    const text = (await pf.text('velocity.toml')) ?? ''
    const cleaned = text
      .replace(/^(lobby|factions|minigames)\s*=\s*"127\.0\.0\.1:3\d{4}"\r?\n/gm, '')
      .replace(/^(\[forced-hosts\]\r?\n)[\s\S]*?(?=^\[|(?![\s\S]))/m, '$1\n')
    await j.write(
      pf,
      'velocity.toml',
      editConfig(cleaned, 'toml', [
        ...addr.map((a) => ({ path: ['servers', a.name], value: a.to })),
        { path: ['servers', 'try'], value: addr.map((a) => a.name) },
        { path: ['player-info-forwarding-mode'], value: 'modern' },
        { path: ['forwarding-secret-file'], value: 'forwarding.secret' },
        { path: ['bind'], value: `0.0.0.0:${own.port}` },
      ]),
    )
    await ctx.progress({ phase: 'restarting' })
    const lines = await startAndCheck(proxy, ctx.signal)
    await ctx.progress({ phase: 'verifying' })
    if (!(await seenLine(proxy, lines, new RegExp(`Listening on .*:${own.port}\\b`, 'i'))))
      throw new JobError('verification_failed', lines.slice(-8).join('\n'))
    return { servers: addr }
  },
}
export const setupKinds = Object.keys(setups)
defineJob('mc.setup', {
  where: 'panel',
  async run(ctx) {
    const i = ctx.job.input as unknown as SetupInput
    const s = await load(ctx.job.server_id!)
    const was = running(s.state)
    const j = new Journal()
    try {
      await ctx.progress({ phase: 'preparing' })
      const r = await setups[i.kind]!(ctx, j, s, i)
      if (!was) await stop(s, ctx.signal)
      return r
    } catch (e) {
      await ctx.progress({ phase: 'rolling_back' })
      await ctx.log(`Going back to the state before this setup: ${(e as Error).message}`)
      await stop(s, new AbortController().signal).catch(() => {})
      await j.rollback(ctx.log)
      forget(s.id)
      if (was)
        await command(s.node_id, { case: 'power', value: { serverId: s.id, action: 'start' } }).catch(
          () => {},
        )
      throw e
    }
  },
})
// Velocity reports "Done (1.2s)!", without the text that images for game servers look for.
extendSpec(async (id, spec) => {
  const s = await db.selectFrom('servers').select('features').where('id', '=', id).executeTakeFirst()
  if ((s?.features as any)?.mc?.software === 'velocity')
    spec.donePatterns = [...(spec.donePatterns ?? []), 'Done (']
})
export const start = (type: string, s: Srv, actorId: string, input: object) =>
  enqueue({ type, serverId: s.id, actorId, input, concurrencyKey: `mc:${s.id}` })
