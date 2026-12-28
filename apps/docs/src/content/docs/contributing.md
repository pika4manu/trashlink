---

title: Contribute
description: Run Airlink from source and send changes.
---

You need Node.js 26, pnpm 10, Rust (rustup reads the right version from the repository), PostgreSQL and Docker.

```bash
git clone https://github.com/pika4manu/trashlink
cd trashlink
pnpm install
sudo -u postgres psql -c "create role airlink login superuser password 'airlink'" -c "create database airlink owner airlink"
pnpm --filter @airlink/api migrate
pnpm dev
```

The panel is at `http://localhost:5173`. `pnpm --filter @airlink/api cli setup-link` prints the link for the first account.

Start a node on the same machine with the token from **Administration → Nodes → Add node**:

```bash
cd daemon
sudo -E cargo run -- enroll --panel http://localhost:8080 --token TOKEN
sudo -E cargo run -- run
```

## Before you send a change

```bash
pnpm check
pnpm -r test
pnpm --filter @airlink/web i18n --check
tests/stack.sh
cd daemon && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test
```

`tests/stack.sh` starts a panel, two nodes and real containers, and clicks through the panel in a browser. Give it a file to run only that: `tests/stack.sh e2e/server.spec.ts`.

`tests/eggs.sh` downloads public collections of eggs and imports all of them. Run it after you changed how eggs are read.

After you changed requests of the API, run `pnpm gen`.

## Where things are

| Folder      |                                          |
| :---------- | :--------------------------------------- |
| `apps/api`  | Panel: API, database, tasks              |
| `apps/web`  | Panel: website                           |
| `apps/docs` | This documentation                       |
| `daemon`    | Daemon in Rust                           |
| `packages`  | Schemas and tools for plugins and themes |
| `proto`     | Messages between panel and daemon        |
| `deploy`    | Installer, `airlink` command, Docker     |

[`docs/ARCHITECTURE.md`](https://github.com/pika4manu/trashlink/blob/main/docs/ARCHITECTURE.md) explains how it fits together. Do not copy code from other panels, because their licences and quality differ. Report security problems [privately](https://github.com/pika4manu/trashlink/security).
