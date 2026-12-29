/** One section, with one content for both pages. Every built-in kind is there once, own texts as often as wanted. */
export interface Section {
  id: string
  kind: 'facts' | 'games' | 'steps' | 'rules' | 'text'
  /** Shown on the start page. */
  start: boolean
  /** Shown on the page after signing in. */
  mine: boolean
  /** Empty: the usual one. */
  title: string
  /** Only for own texts. */
  text: string
  link: string
  linkText: string
}
/** What people read. Empty texts are the usual ones, in the language of the reader. */
export interface Pages {
  headline: string
  text: string
  button: string
  /** Shows how many places are free. */
  showPlaces: boolean
  rules: string
  steps: string[]
  sections: Section[]
  /** Shows on the dashboard that people can have a free server. */
  showOffer: boolean
  mineTitle: string
  mineText: string
  createTitle: string
  createText: string
  /** Groups of eggs, in this order. */
  categories: { id: string; name: string }[]
}
export interface Config extends Pages {
  open: boolean
  startPage: boolean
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
  /** Percent of the memory of each node that free servers may use together. Null: every node, with `share`. */
  nodes: Record<string, number> | null
  share: number
  /** Lets all other servers wait too when the running ones would use more than this percent of the memory. */
  queueOthers: boolean
  othersShare: number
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
  /** Id of a category, or empty. */
  category: string
  /** Shows the whole picture instead of filling the frame. */
  whole: boolean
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
const part = (kind: Section['kind'], mine = true): Section => ({
  id: kind,
  kind,
  start: true,
  mine,
  title: '',
  text: '',
  link: '',
  linkText: '',
})
export const defaults: Config = {
  open: true,
  startPage: true,
  headline: '',
  text: '',
  button: '',
  showPlaces: true,
  rules: '',
  steps: [],
  sections: [part('facts'), part('games', false), part('steps', false), part('rules')],
  showOffer: true,
  mineTitle: '',
  mineText: '',
  createTitle: '',
  createText: '',
  categories: [],
  slots: 0,
  maxServers: 0,
  perUser: 1,
  idleMinutes: 5,
  unknownMinutes: 60,
  maxHours: 0,
  images: [],
  looks: {},
  nodes: null,
  share: 30,
  queueOthers: false,
  othersShare: 100,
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
  slots: [0, 10_000],
  share: [1, 1000],
  othersShare: [1, 1000],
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
  category: string
  whole: boolean
  /** Settings that have no value of their own. */
  ask: { key: string; name: string; description: string }[]
}
export interface PublicInfo {
  startPage: boolean
  open: boolean
  page: Pages
  /** Changes with the picture at the top. Null without one. */
  banner: string | null
  idleMinutes: number
  perUser: number
  limits: Limits
  games: Game[]
  /** How many can run at once. */
  slots: number
  free: number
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
