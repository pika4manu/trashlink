// Types for the server part of a plugin. The panel passes `ctx` to `setup`, so this package has no runtime code
// besides `definePlugin`. Marked experimental until 1.0.
export type RouteAccess = 'public' | 'user' | 'admin' | { server: string | true }
export interface PluginRequest {
  params: Record<string, string>
  query: Record<string, string>
  body: any
  user: { id: string; username: string; locale: string } | null
}
export interface PluginContext {
  id: string
  log: Record<'info' | 'warn' | 'error', (...values: unknown[]) => void>
  /** Calls the panel's REST API (without `/api/v1`) with exactly the permissions the administrator granted. */
  api<T = any>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T>
  /** The plugin's own PostgreSQL schema. Needs the permission `database`. */
  db: { query<T = any>(text: string, values?: unknown[]): Promise<{ rows: T[]; rowCount: number | null }> }
  /** Small values without a database. */
  kv: {
    get<T = any>(key: string): Promise<T | null>
    set(key: string, value: unknown): Promise<void>
    delete(key: string): Promise<void>
  }
  /** Needs `http:<host>`. Private addresses are blocked. */
  fetch(
    url: string,
    init?: { method?: string; headers?: Record<string, string>; body?: string },
  ): Promise<{ status: number; headers: Record<string, string>; text: string }>
  settings<T = Record<string, any>>(): Promise<T>
  /** Runs the plugin's WebAssembly part on the node of the server. */
  daemon<T = any>(serverId: string, input: unknown): Promise<{ output: T; log: string[] }>
  notify(userIds: string[], message: string): Promise<void>
  enqueue(
    name: string,
    input: unknown,
    options?: { serverId?: string; delaySeconds?: number; maxAttempts?: number },
  ): Promise<string>
  /** Served under `/api/v1/plugins/<id>/…`. The panel checks `access` before the plugin sees the request. */
  route(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    options: { access: RouteAccess },
    handler: (req: PluginRequest) => unknown,
  ): void
  /** An action for automations. Declare it in the manifest under `actions`. */
  action(name: string, handler: (serverId: string, input: Record<string, any>) => unknown): void
  job(name: string, handler: (input: any, info: { jobId: string; attempt: number }) => unknown): void
  /** Events of the panel, such as `server.state`, `server.crash`, `server.player` and `server.created`. Needs `admin.servers.read`. */
  on(event: string, handler: (data: any) => unknown): void
  /** Five fields, in UTC. */
  cron(expression: string, handler: () => unknown): void
  onUninstall(handler: () => unknown): void
}
export interface Plugin {
  setup(ctx: PluginContext): void | Promise<void>
}
export const definePlugin = (plugin: Plugin): Plugin => plugin
