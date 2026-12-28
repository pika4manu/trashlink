---

title: Write plugins
description: Add pages, API requests, automation steps and code on the node.
---

:::caution[Plugins are trusted code]
The server part of a plugin runs in a process of its own on the machine of the panel. The panel gives it only the rights that the administrator accepted, but this is **not a sandbox**. Install only plugins from people you trust. Only the part that runs on a node is in a sandbox.
:::

## Start

You need Node.js 26 and pnpm. The tool is part of the source code of Airlink:

```bash
git clone https://github.com/pika4manu/trashlink
cd trashlink && pnpm install
node packages/extension-cli/airlink-ext.mjs init plugin com.example.hello ../hello
```

Create an API key with the right `admin.extensions.manage`, and let the tool install the plugin again after every change:

```bash
AIRLINK_TOKEN=alk_… node packages/extension-cli/airlink-ext.mjs dev ../hello --panel https://panel.example.com
```

The first time, turn the plugin on under **Administration → Extensions** and accept its rights. After that, changes appear when you reload the page.

`pack ../hello` creates a `.tgz` file. Everyone can upload it under **Administration → Extensions**.

[`examples/plugins/notes`](https://github.com/pika4manu/trashlink/tree/main/examples/plugins/notes) is a complete plugin with a database, a page, an automation step and a part for the node.

## airlink.json

```json
{
  "schema": 1,
  "kind": "plugin",
  "id": "com.example.hello",
  "name": "Hello",
  "version": "1.0.0",
  "airlink": ">=0.1.0",
  "permissions": ["database", "admin.servers.read", "http:api.example.com"],
  "server": "dist/server.js",
  "ui": "ui/ui.js",
  "migrations": "migrations",
  "slots": ["server.tab"],
  "settings": [
    { "key": "greeting", "type": "text", "label": { "en": "Greeting", "de": "Begrüßung" }, "default": "Hi" }
  ],
  "actions": [{ "name": "greet", "label": "Greet", "fields": [] }]
}
```

| Permission                                                     | Allows                           |
| :------------------------------------------------------------- | :------------------------------- |
| a right such as `server.files.read`                            | Requests to the API that need it |
| `database`                                                     | An own schema in PostgreSQL      |
| `http:api.example.com`                                         | Requests to this host            |
| `daemon:files:read`, `daemon:files:write`, `daemon:stats:read` | For the part on the node         |

The administrator sees this list before the installation. If an update wants more, they have to accept it again.

## The server part

```ts title="src/server.ts"
import { definePlugin } from '@airlink/plugin-sdk'

export default definePlugin({
  async setup(ctx) {
    ctx.route('GET', '/servers/:serverId/hello', { access: { server: true } }, async ({ user }) => {
      const { greeting } = await ctx.settings<{ greeting: string }>()
      return { text: `${greeting}, ${user!.username}` }
    })
    ctx.action('greet', async (serverId) => {
      await ctx.api('POST', `/servers/${serverId}/command`, { command: 'say Hello' })
    })
    ctx.on('server.crash', (e) => ctx.log.warn('crashed', e.serverId))
  },
})
```

| `ctx`                          |                                                                                           |
| :----------------------------- | :---------------------------------------------------------------------------------------- |
| `route`                        | A request under `/api/v1/plugins/<id>/…`. The panel checks `access` before your code runs |
| `api`                          | Calls the API of the panel with the accepted rights                                       |
| `db`, `kv`                     | The own database, and small values without one                                            |
| `settings`                     | The values from the settings page, which the panel builds from the manifest               |
| `fetch`                        | Requests to accepted hosts. Private addresses are blocked                                 |
| `on`, `cron`, `job`, `enqueue` | Events, times (UTC), and tasks with retries                                               |
| `action`                       | A step for automations                                                                    |
| `daemon`                       | Calls the part on the node                                                                |
| `notify`                       | A notification for people                                                                 |
| `onUninstall`                  | Clean up outside of Airlink. The database is removed by the panel                         |

If a plugin crashes, only it stops. After several crashes the panel turns it off.

## The interface

`src/ui.tsx` exports `slots` (parts for places in the panel) or `pages`. React and the parts from `@airlink/plugin-sdk/ui` come from the panel, so the plugin looks like the rest and follows the theme.

Places: `server.tab`, `server.overview`, `server.console.toolbar`, `server.settings`, `server.files.toolbar`, `dashboard.top`, `dashboard.card`, `admin.overview`, `account.section`. Parts get the props `pluginId` and, on pages of a server, `server`.

Pages from `pages` in the manifest appear in the menu of a server (`"scope": "server"`), of the administration (`admin`) or of the account (`user`).

## The part on the node

A WebAssembly file (`daemon` in the manifest) runs next to the server files, for example to search through large folders without sending them to the panel. It has limits for time and memory, sees only the files of the server it was called for, and has no network. The example plugin shows how to write it in Rust.

## If a plugin breaks the panel

`https://panel.example.com/?safe=1` opens the panel without plugins and themes for you. `sudo airlink safe-mode on` does it for everyone.
