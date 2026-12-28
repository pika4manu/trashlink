export interface Config {
  open: boolean
  startPage: boolean
  headline: string
  text: string
  rules: string
  slots: number
  maxServers: number
  /** For each account. */
  perUser: number
  idleMinutes: number
  unknownMinutes: number
  maxHours: number
  images: string[]
  /** Own names and descriptions of eggs. Empty ones stay as the egg says. */
  looks: Record<string, Look>
  nodeId: string
  /** In MiB, like `disk`. */
  memory: number
  disk: number
  cpu: number
  backups: number
  databases: number
  allocations: number
  /** Features that people do not get, see `features`. */
  off: string[]
  block: boolean
  programs: string
}
export interface Look {
  name: string
  description: string
}
/** What can be switched off: rights of the panel, and its Minecraft tools. */
export const features = {
  command: 'server.console.send',
  files: 'server.files.read',
  sftp: 'server.files.sftp',
  backups: 'server.backups.read',
  databases: 'server.databases.read',
  automations: 'server.automations.read',
  startup: 'server.startup.read',
  network: 'server.network.read',
  people: 'server.users.read',
  activity: 'server.activity.read',
  git: 'server.git.read',
  settings: 'server.settings.update',
  reinstall: 'server.settings.reinstall',
} as const
export const tools = [
  'content',
  'players',
  'worlds',
  'configs',
  'software',
  'performance',
  'datapacks',
  'resourcepacks',
  'setups',
  'motd',
] as const
export const defaults: Config = {
  open: true,
  startPage: true,
  headline: '',
  text: '',
  rules: '',
  slots: 5,
  maxServers: 0,
  perUser: 1,
  idleMinutes: 5,
  unknownMinutes: 60,
  maxHours: 0,
  images: [],
  looks: {},
  nodeId: '',
  memory: 2048,
  disk: 5120,
  cpu: 100,
  backups: 1,
  databases: 0,
  allocations: 1,
  off: [],
  block: true,
  programs: '',
}
/** Lowest and highest value of every number. */
export const ranges = {
  slots: [1, 10_000],
  maxServers: [0, 100_000],
  perUser: [1, 100],
  idleMinutes: [1, 1440],
  unknownMinutes: [1, 10_080],
  maxHours: [0, 720],
  memory: [128, 1_048_576],
  disk: [256, 10_485_760],
  cpu: [10, 100_000],
  backups: [0, 100],
  databases: [0, 100],
  allocations: [1, 100],
} as const
export interface Limits {
  memory: number
  disk: number
  cpu: number
  backups: number
  databases: number
  allocations: number
}
export interface Game {
  id: string
  name: string
  description: string
  /** Changes with the picture. Null without one. */
  picture: string | null
  /** Settings that have no value of their own. */
  ask: { key: string; name: string; description: string }[]
}
export interface PublicInfo {
  startPage: boolean
  open: boolean
  headline: string
  text: string
  rules: string
  idleMinutes: number
  perUser: number
  limits: Limits
  games: Game[]
  slots: number
  running: number
  waiting: number
  servers: number
}
export interface MyServer {
  id: string
  name: string
  game: string
  status: string
  place: 'off' | 'waiting' | 'on'
  position: number
  waiting: number
  /** Set while a countdown runs. `empty`: nobody is on, `time`: the longest time is nearly over. */
  stopsAt: string | null
  ends: 'empty' | 'time' | null
  /** Minutes the countdown started with. */
  of: number
  stopped: string | null
  blocked: boolean
  idleMinutes: number
}
export interface Finding {
  id: string
  server_id: string
  server_name: string
  username: string
  kind: 'program' | 'miner' | 'file' | 'cpu'
  detail: string
  blocked: boolean
  state: string
  created_at: string
}
