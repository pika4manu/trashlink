import { players, say } from './console.ts'
import { ago, drop, Fail, get, id, MB, on, publish, unavailable } from './core.ts'
import { text, write } from './files.ts'
import { at } from './server.ts'
import { job, log, online, type Server, survival } from './world.ts'

const M = '/servers/{serverId}/minecraft'
const per = <T>(make: (s: Server) => T) => {
  const m = new Map<string, T>()
  return (s: Server) => {
    let x = m.get(s.id)
    if (!x) {
      x = make(s)
      m.set(s.id, x)
    }
    return x
  }
}
const tools = [
  'eula',
  'software',
  'content',
  'players',
  'configs',
  'worlds',
  'motd',
  'datapacks',
  'resourcepacks',
  'performance',
  'setups',
]
const on1 = Object.fromEntries(tools.map((x) => [x, true]))
const soft = per((s) =>
  s.image.name === 'Velocity'
    ? { software: 'velocity', name: 'Velocity', kind: 'proxy', version: '3.4.0' }
    : { software: 'paper', name: 'Paper', kind: 'plugins', version: '1.21.11' },
)
get(M, (c) => {
  const s = at(c)
  const yes = ['Paper', 'Velocity'].includes(s.image.name)
  return {
    supported: yes,
    info: yes
      ? {
          ...soft(s),
          build: '88',
          java: 25,
          loaders: ['paper', 'spigot', 'bukkit'],
          jar: 'server.jar',
          folder: 'plugins',
        }
      : null,
    tools: on1,
    eula: yes ? s.eula : null,
    modpack: null,
  }
})
on(`POST ${M}/eula`, (c) => {
  at(c).eula = true
})
get(`${M}/commands`, () =>
  [
    ['gamemode', 'Changes the game mode of a player'],
    ['give', 'Gives an item to a player'],
    ['home', 'Teleports to your home', 'Essentials'],
    ['kick', 'Removes a player'],
    ['list', 'Shows who is online'],
    ['lp', 'Manages ranks', 'LuckPerms'],
    ['say', 'Sends a message to everyone'],
    ['stop', 'Stops the server'],
    ['time', 'Changes the time'],
    ['tps', 'Shows how smoothly the server runs'],
    ['weather', 'Changes the weather'],
    ['whitelist', 'Manages the whitelist'],
  ].map(([name, description, plugin]) => ({ name: name!, description: description!, plugin: plugin ?? '' })),
)
const versions = ['1.21.11', '1.21.10', '1.21.8', '1.21.4', '1.20.6', '1.20.4']
get(`${M}/software`, () =>
  [
    ['vanilla', 'Vanilla', 'vanilla'],
    ['paper', 'Paper', 'plugins'],
    ['folia', 'Folia', 'plugins'],
    ['purpur', 'Purpur', 'plugins'],
    ['velocity', 'Velocity', 'proxy'],
    ['fabric', 'Fabric', 'mods'],
    ['quilt', 'Quilt', 'mods'],
    ['forge', 'Forge', 'mods'],
    ['neoforge', 'NeoForge', 'mods'],
  ].map(([a, name, kind]) => ({ id: a!, name: name!, kind: kind! })),
)
get(`${M}/software/{software}/versions`, (c) => (c.p.software === 'velocity' ? ['3.4.0', '3.3.0'] : versions))
on(`POST ${M}/software/check`, (c) => ({
  build: { id: '88' },
  java: 25,
  warnings:
    versions.indexOf(c.b.version) > versions.indexOf(soft(at(c)).version)
      ? [{ code: 'downgrade', params: { from: soft(at(c)).version, to: c.b.version } }]
      : [],
}))
on(`POST ${M}/software`, (c) => {
  const s = at(c)
  return {
    jobId: job('minecraft.software', s, {
      phases: ['backup', 'downloading', 'configuring'],
      seconds: 5,
      done: () => {
        const x = soft(s)
        x.version = c.b.version
        if (c.b.software !== 'velocity') {
          x.software = c.b.software
          x.name = c.b.software[0].toUpperCase() + c.b.software.slice(1)
        }
      },
    }),
  }
})

// ── Plugins ───────────────────────────────────────────────────────────────────
const projects = [
  ['luckperms', 'LuckPerms', 'A permissions plugin for Minecraft servers', 'lucko', 7_900_000, '5.5.17'],
  ['chunky', 'Chunky', 'Pre-generates chunks, quickly and efficiently', 'pop4959', 21_900_000, '1.4.40'],
  [
    'essentialsx',
    'EssentialsX',
    'The essential plugin suite for servers',
    'EssentialsX',
    5_200_000,
    '2.21.2',
  ],
  ['worldedit', 'WorldEdit', 'In-game map editor', 'EngineHub', 12_400_000, '7.3.17'],
  ['viaversion', 'ViaVersion', 'Allows newer clients to join', 'ViaVersion', 9_100_000, '5.6.0'],
  [
    'simple-voice-chat',
    'Simple Voice Chat',
    'Talk to players who are near you',
    'henkelmax',
    31_000_000,
    '2.6.6',
  ],
  ['bluemap', 'BlueMap', 'A 3D web map of your world', 'Blue', 2_600_000, '5.12'],
  ['spark', 'spark', 'Finds out what makes a server slow', 'lucko', 18_300_000, '1.10.152'],
  ['coreprotect', 'CoreProtect', 'Logs changes to blocks and rolls them back', 'Intelli', 1_900_000, '23.0'],
].map(([pid, name, description, author, downloads, version], i) => ({
  source: 'modrinth',
  id: pid as string,
  slug: pid,
  name: name as string,
  description,
  author,
  icon: null,
  downloads,
  updatedAt: ago(1200 * (i + 1)),
  url: `https://modrinth.com/plugin/${pid}`,
  version: version as string,
}))
interface Item {
  path: string
  file: string
  enabled: boolean
  size: number
  name: string
  version: string
  source: string | null
  projectId: string | null
  icon: string | null
  pinned: boolean
  wrongLoader: boolean
}
const item = (pid: string, version?: string): Item => {
  const p = projects.find((x) => x.id === pid)!
  const file = `${p.name}-${version ?? p.version}.jar`
  return {
    path: `plugins/${file}`,
    file,
    enabled: true,
    size: (0.5 + (p.name.length % 5)) * MB,
    name: p.name,
    version: version ?? p.version,
    source: 'modrinth',
    projectId: pid,
    icon: null,
    pinned: false,
    wrongLoader: false,
  }
}
const content = per((s): Item[] =>
  s.image.name === 'Velocity'
    ? [item('viaversion')]
    : [
        item('luckperms'),
        {
          ...item('luckperms'),
          path: 'plugins/Vault.jar',
          file: 'Vault.jar',
          name: 'Vault',
          version: '1.7.3',
          projectId: null,
          source: null,
          size: 0.1 * MB,
        },
        item('essentialsx'),
        item('worldedit'),
        item('chunky', '1.4.28'),
      ],
)
get(`${M}/content`, (c) => ({
  folder: 'plugins',
  kind: 'plugin',
  sources: [
    { id: 'modrinth', name: 'Modrinth', kinds: ['plugin', 'mod', 'datapack', 'resourcepack', 'modpack'] },
    { id: 'hangar', name: 'Hangar', kinds: ['plugin'] },
  ],
  items: content(at(c)) as unknown as Record<string, unknown>[],
}))
get(`${M}/content/search`, (c) => {
  const q = (c.q.get('query') ?? '').toLowerCase()
  const l = projects.filter((p) => `${p.name} ${p.description}`.toLowerCase().includes(q))
  return { total: l.length, items: l }
})
const release = (p: (typeof projects)[number]) => ({
  source: 'modrinth',
  projectId: p.id,
  id: `${p.id}-latest`,
  version: p.version,
  channel: 'release',
  gameVersions: versions.slice(0, 4),
  loaders: ['paper', 'spigot'],
  publishedAt: p.updatedAt,
  changelog: '- Supports the newest version\n- Fixes a rare crash',
  external: null,
  file: { name: `${p.name}.jar`, size: 2 * MB },
  deps: [],
})
get(`${M}/content/project`, (c) => {
  const p = projects.find((x) => x.id === c.q.get('id'))
  if (!p) throw new Fail(404, 'not_found')
  return {
    project: {
      ...p,
      body: `## ${p.name}\n\n${p.description}.\n\n*In the demo, texts and versions are examples.*`,
    },
    versions: [release(p)],
  }
})
get(`${M}/updates`, (c) => ({
  items: content(at(c))
    .filter((x) => {
      const p = projects.find((y) => y.id === x.projectId)
      return p && !x.pinned && p.version !== x.version
    })
    .map((x) => {
      const p = projects.find((y) => y.id === x.projectId)!
      return {
        path: x.path,
        source: 'modrinth',
        projectId: p.id,
        name: p.name,
        from: x.version,
        to: p.version,
        versionId: `${p.id}-latest`,
        changelog: '- Faster saving\n- Fixes for the newest version',
      }
    }),
  software: { latest: null, build: null },
}))
on(`POST ${M}/content/plan`, (c) => ({
  items: c.b.items.map((i: any) => {
    const p = projects.find((x) => x.id === i.projectId)!
    return { source: 'modrinth', projectId: p.id, name: p.name, icon: null, exact: true, version: release(p) }
  }),
  missing: [],
  conflicts: [],
  optional: [],
}))
on(`POST ${M}/content/install`, (c) => {
  const s = at(c)
  return {
    jobId: job('minecraft.install', s, {
      phases: ['downloading'],
      total: 3 * MB,
      unit: 'bytes',
      seconds: 2,
      done: () => {
        const l = content(s)
        for (const i of c.b.items) {
          const n = l.findIndex((x) => x.projectId === i.projectId)
          if (n < 0) l.push(item(i.projectId))
          else l[n] = item(i.projectId)
        }
        log('server.minecraft.content.install', s, {
          items: c.b.items.map((i: any) => projects.find((p) => p.id === i.projectId)?.name),
        })
      },
    }),
  }
})
on(`POST ${M}/content/action`, (c) => {
  const l = content(at(c))
  for (const p of c.b.paths) {
    const x = l.find((y) => y.path === p)
    if (!x) continue
    if (c.b.action === 'remove') l.splice(l.indexOf(x), 1)
    else if (c.b.action === 'enable' || c.b.action === 'disable') x.enabled = c.b.action === 'enable'
    else x.pinned = c.b.action === 'pin'
  }
  return { neededBy: [] }
})
get(`${M}/setups`, (c) => {
  const proxy = at(c).image.name === 'Velocity'
  return ['via', 'luckperms', 'voicechat', 'geyser', 'velocity'].map((x) => ({
    id: x,
    available: proxy === (x === 'velocity') || (proxy && x === 'geyser'),
  }))
})
on(`POST ${M}/setups/{setup}`, (c) => ({
  jobId: job('minecraft.setup', at(c), {
    phases: ['downloading', 'configuring', 'starting', 'testing'],
    seconds: 6,
    lines: ['Installing plugins', 'Writing configuration', 'Starting the server', 'Test passed'],
  }),
}))

// ── Players ───────────────────────────────────────────────────────────────────
interface Player {
  uuid: string
  name: string
  online: boolean
  whitelisted: boolean
  op?: number
  banned?: { reason?: string }
}
const all = per((s) => ({
  whitelist: true,
  ips: [] as { ip: string; reason: string }[],
  list: [
    'lena_builds',
    'Marek',
    'yuki_',
    'Pixelfuchs',
    'stonewall',
    'Noor',
    'theo42',
    'CreeperTom',
    'xX_Grief_Xx',
  ].map(
    (name, i): Player => ({
      uuid: `0f2d3c1e-7a55-4c1f-9a52-2f0c8f1f7b${10 + i}`,
      name,
      online: false,
      whitelisted: i < 8,
      ...(i ? (i === 1 ? { op: 2 } : {}) : { op: 4 }),
      ...(i === 8 ? { banned: { reason: 'Griefing' } } : {}),
    }),
  ),
  key: s.id,
}))
get(`${M}/players`, (c) => {
  const s = at(c)
  const a = all(s)
  const now = players(s)
  return {
    online: now,
    max: 40,
    whitelistEnabled: a.whitelist,
    players: a.list.map((p) => ({ ...p, online: now.includes(p.name) })),
    bannedIps: a.ips,
  }
})
get(`${M}/players/{uuid}`, (c) => {
  const p = all(at(c)).list.find((x) => x.uuid === c.p.uuid)
  if (!p) throw new Fail(404, 'not_found')
  const k = p.name.length
  const i = (slot: number, name: string, count = 1, enchantments?: object) => ({
    slot,
    id: `minecraft:${name}`,
    count,
    ...(enchantments ? { enchantments } : {}),
  })
  return {
    health: 20 - (k % 4),
    food: 20 - (k % 6),
    level: k * 4,
    gamemode: 'survival',
    dimension: 'minecraft:overworld',
    position: [k * 131.4, 71, k * -88.2],
    stats: {
      playTicks: k * 1_400_000,
      deaths: k * 3,
      mobKills: k * 210,
      playerKills: k % 3,
      walkedCm: k * 9_000_000,
    },
    equipment: [
      i(103, 'netherite_helmet', 1, { protection: 4 }),
      i(102, 'elytra'),
      i(101, 'netherite_leggings'),
      i(100, 'netherite_boots'),
    ],
    inventory: [
      i(0, 'netherite_sword', 1, { sharpness: 5 }),
      i(1, 'netherite_pickaxe', 1, { efficiency: 5 }),
      i(2, 'torch', 64),
      i(8, 'golden_carrot', 41),
      i(9, 'oak_log', 64),
      i(10, 'cobblestone', 64),
      i(14, 'diamond', 17),
      i(22, 'shulker_box'),
    ],
    enderChest: [i(0, 'emerald', 64), i(1, 'nether_star', 2)],
  }
})
on(`POST ${M}/players/action`, (c) => {
  const s = at(c)
  const a = all(s)
  const { action, player, ip, reason } = c.b
  let p = a.list.find((x) => x.name.toLowerCase() === String(player).toLowerCase())
  if (!p && player) {
    p = { uuid: id(), name: player, online: false, whitelisted: false }
    a.list.push(p)
  }
  if (action === 'whitelist.on' || action === 'whitelist.off') a.whitelist = action === 'whitelist.on'
  else if (action === 'ban-ip') a.ips.push({ ip, reason: reason ?? '' })
  else if (action === 'pardon-ip') a.ips = a.ips.filter((x) => x.ip !== ip)
  else if (p) {
    if (action === 'whitelist.add') p.whitelisted = true
    if (action === 'whitelist.remove') p.whitelisted = false
    if (action === 'op') p.op = 4
    if (action === 'deop') delete p.op
    if (action === 'ban') p.banned = { reason: reason ?? '' }
    if (action === 'pardon') delete p.banned
    if (action === 'kick' || action === 'ban') {
      online.set(
        s.id,
        players(s).filter((x) => x !== p!.name),
      )
      if (s.status === 'running')
        say(s, `[${new Date().toTimeString().slice(0, 8)} INFO]: ${p.name} left the game`)
    }
  }
  log(`server.player.${action}`, s, { player, reason })
  publish(`server:${s.id}`, 'player', {})
  return { message: null }
})

// ── Settings, worlds and packs ────────────────────────────────────────────────
type Value = string | number | boolean
const parse = (x: string): Value =>
  x === 'true'
    ? true
    : x === 'false'
      ? false
      : /^-?\d+$/.test(x) && Number.isSafeInteger(Number(x))
        ? Number(x)
        : x
            .replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(Number.parseInt(h, 16)))
            .replace(/^"|"$/g, '')
const props = (body: string) =>
  body.split('\n').flatMap((l) => {
    const m = /^([\w.-]+)=(.*)$/.exec(l)
    return m ? [{ path: [m[1]!], value: parse(m[2]!), comment: '' }] : []
  })
/** Enough YAML for the example files. */
function yaml(body: string) {
  const out: { path: string[]; value: Value; comment: string }[] = []
  const stack: string[] = []
  let comment = ''
  for (const l of body.split('\n')) {
    if (/^\s*#/.test(l)) {
      comment = l.replace(/^\s*#\s?/, '')
      continue
    }
    const m = /^(\s*)([\w-]+):\s*(.*)$/.exec(l)
    if (!m) continue
    stack.length = m[1]!.length / 2
    stack.push(m[2]!)
    if (m[3]) {
      out.push({ path: [...stack], value: parse(m[3]), comment })
      comment = ''
    }
  }
  return out
}
get(`${M}/configs`, () => [
  { path: 'server.properties', format: 'properties', name: 'Minecraft' },
  { path: 'config/paper-global.yml', format: 'yaml', name: 'Paper' },
  { path: 'config/paper-world-defaults.yml', format: 'yaml', name: 'Paper worlds' },
  { path: 'spigot.yml', format: 'yaml', name: 'Spigot' },
])
get(`${M}/config`, (c) => {
  const path = c.q.get('path') ?? ''
  const body = text(at(c).id, path)
  const p = path.endsWith('.properties')
  return {
    path,
    format: p ? 'properties' : 'yaml',
    etag: String(body.length),
    fields: p ? props(body) : yaml(body),
  }
})
on(`PATCH ${M}/config`, (c) => {
  const s = at(c)
  let body = text(s.id, c.b.path)
  for (const x of c.b.changes) {
    if (c.b.path.endsWith('.properties')) {
      body = body.replace(
        new RegExp(`^${x.path[0].replaceAll('.', '\\.')}=.*$`, 'm'),
        () => `${x.path[0]}=${x.value ?? ''}`,
      )
      continue
    }
    const lines = body.split('\n')
    const stack: string[] = []
    for (let i = 0; i < lines.length; i++) {
      const m = /^(\s*)([\w-]+):/.exec(lines[i]!)
      if (!m) continue
      stack.length = m[1]!.length / 2
      stack.push(m[2]!)
      if (stack.join('/') === x.path.join('/'))
        lines[i] = `${m[1]}${m[2]}: ${typeof x.value === 'string' ? JSON.stringify(x.value) : x.value}`
    }
    body = lines.join('\n')
  }
  write(s.id, c.b.path, body)
  return { restart: s.status === 'running' }
})
const motds = new Map<string, { motd: string; icon: string | null }>()
get(`${M}/motd`, (c) => {
  const s = at(c)
  return {
    motd:
      motds.get(s.id)?.motd ??
      (s.image.name === 'Velocity' ? '<gold>Our network' : `§a§l${s.name} §r§7– since 2023`),
    format: s.image.name === 'Velocity' ? ('minimessage' as const) : ('legacy' as const),
    icon: motds.get(s.id)?.icon ?? null,
  }
})
on(`PUT ${M}/motd`, (c) => {
  const s = at(c)
  const old = motds.get(s.id)
  motds.set(s.id, {
    motd: c.b.motd ?? old?.motd ?? '',
    icon: c.b.icon === undefined ? (old?.icon ?? null) : c.b.icon,
  })
  return { restart: s.status === 'running' }
})
const world = (name: string, p: object = {}) => ({
  name,
  damaged: false,
  active: name === 'world',
  partOf: null as string | null,
  seed: '-4172144997902289642',
  version: '1.21.11',
  lastPlayed: ago(name === 'world' ? 1 : 80_000),
  gamemode: 0,
  hardcore: false,
  size: 58 * MB,
  ...p,
})
const worlds = per((s) => [
  world('world'),
  world('world_nether', { active: true, partOf: 'world', size: 21 * MB }),
  world('world_the_end', { active: true, partOf: 'world', size: 6 * MB }),
  ...(s === survival ? [world('season-1', { version: '1.20.4', size: 1900 * MB })] : []),
])
const stopped = (s: Server) => {
  if (s.status !== 'offline' && s.status !== 'crashed') throw new Fail(409, 'server_running')
}
get(`${M}/worlds`, (c) => worlds(at(c)))
on(`POST ${M}/worlds`, (c) => {
  worlds(at(c)).push(
    world(c.b.name, {
      active: false,
      seed: c.b.seed || String(Math.floor(Math.random() * 1e15)),
      lastPlayed: null,
      size: 0,
      hardcore: !!c.b.hardcore,
    }),
  )
  return { name: c.b.name }
})
on(`POST ${M}/worlds/switch`, (c) => {
  const s = at(c)
  stopped(s)
  for (const w of worlds(s)) w.active = w.name === c.b.name || w.partOf === c.b.name
})
on(`POST ${M}/worlds/reset`, (c) => {
  const s = at(c)
  stopped(s)
  const w = worlds(s).find((x) => x.name === c.b.name)
  if (w) {
    w.size = 0
    if (!c.b.keepSeed) w.seed = String(Math.floor(Math.random() * 1e15))
  }
})
on(`DELETE ${M}/worlds/{name}`, (c) => {
  const l = worlds(at(c))
  for (let i = l.length - 1; i >= 0; i--)
    if (l[i]!.name === c.p.name || l[i]!.partOf === c.p.name) l.splice(i, 1)
})
const packs = per(() => [
  {
    file: 'terralith.zip',
    enabled: true,
    description: 'New biomes for the overworld',
    problem: null,
    size: 2.8 * MB,
  },
  {
    file: 'more-mob-heads.zip',
    enabled: false,
    description: 'Mobs drop their heads',
    problem: null,
    size: 0.4 * MB,
  },
])
get(`${M}/datapacks`, (c) => ({ world: 'world', items: packs(at(c)) }))
on(`PUT ${M}/datapacks`, (c) => {
  const l = packs(at(c))
  for (const p of l) p.enabled = c.b.enabled.includes(p.file)
  l.sort((a, b) => c.b.enabled.indexOf(a.file) - c.b.enabled.indexOf(b.file))
})
on(`DELETE ${M}/datapacks/{file}`, (c) => {
  const l = packs(at(c))
  l.splice(
    l.findIndex((x) => x.file === c.p.file),
    1,
  )
})
const hosted = per(() => [
  { id: id(), name: 'Survival pack', size: 14 * MB, createdAt: ago(30_000), active: true },
])
get(`${M}/resourcepacks`, (c) => {
  const h = hosted(at(c))
  const a = h.find((x) => x.active)
  return {
    hosted: h,
    found: [{ path: 'plugins/ItemsAdder/output/generated.zip', name: 'ItemsAdder', size: 9 * MB }],
    current: {
      url: a ? 'https://panel.example.com/packs/demo.zip' : '',
      sha1: '',
      required: false,
      prompt: '',
    },
  }
})
on(`POST ${M}/resourcepacks/merge`, (c) => {
  const k = c.b.preview ? null : id()
  if (k) hosted(at(c)).push({ id: k, name: c.b.name, size: 21 * MB, createdAt: ago(0), active: false })
  return {
    id: k,
    sha1: 'demo',
    size: 21 * MB,
    files: 1284,
    merged: ['assets/minecraft/models/item/paper.json'],
    conflicts: [],
    warnings: [],
  }
})
on(`POST ${M}/resourcepacks/apply`, (c) => {
  for (const h of hosted(at(c))) h.active = h.id === c.b.id
  return { restart: at(c).status === 'running' }
})
on(`DELETE ${M}/resourcepacks/{fileId}`, (c) => drop(hosted(at(c)), c.p.fileId!))
let preset = 'aikar'
const args: Record<string, string> = {
  aikar: '-XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200',
  zgc: '-XX:+UseZGC -XX:+AlwaysPreTouch',
  velocity: '-XX:+UseG1GC -XX:G1HeapRegionSize=4M',
  default: '',
}
const line = () =>
  `java ${args[preset] ? `${args[preset]} ` : ''}-Xms128M -XX:MaxRAMPercentage=90 -jar {{SERVER_JARFILE}}`
get(`${M}/performance`, (c) => {
  const s = at(c)
  const up = s.status === 'running'
  return {
    running: up,
    tps: up ? [20, 20, 19.98] : null,
    mspt: up ? [11.2, 8.1, 24.9, 11.6, 7.9, 31.4, 12.1, 7.7, 48.2] : null,
    spark: true,
    presets: Object.keys(args).map((x) => ({
      id: x,
      args: args[x],
      recommended: x === 'aikar',
      active: x === preset,
    })),
    startup: line(),
  }
})
on(`POST ${M}/performance/preset`, (c) => {
  preset = c.b.preset
  return { startup: line(), restart: at(c).status === 'running' }
})
on(`POST ${M}/performance/spark`, () => {
  throw unavailable()
})
