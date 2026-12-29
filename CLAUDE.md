# Airlink V2

Self-hosted panel for servers, websites and, experimental, virtual machines. TypeScript panel (`apps/`, `packages/`) and Rust daemon (`daemon/`).

Panel, daemon, installer and tests exist. `docs/ROADMAP.md` says what is finished and what is not.

## Read first

- `docs/ARCHITECTURE.md`: components, protocol, schema, decisions
- `docs/THREAT_MODEL.md`: before touching auth, files, containers, plugins or the protocol
- `docs/DESIGN.md`: before touching UI

## Commands

Node 26, pnpm 10, Rust from `daemon/rust-toolchain.toml`, PostgreSQL and Docker are needed.

- `pnpm check`: format, lint, types
- `pnpm gen`: API client, protocol and types after changes to routes or schemas
- `pnpm build`: panel and web app
- `pnpm --filter @airlink/web i18n`: collect texts after changing one, then translate the new ones in `apps/web/locales/de.json`
- `tests/stack.sh [e2e/file.spec.ts]`: starts a panel with two nodes and runs the browser tests
- `tests/eggs.sh`: imports eight public egg collections
- `node registry/eggs.ts`: writes the eggs of the store after a change (raise the version of the egg)
- `cd daemon && cargo test && cargo clippy --all-targets -- -D warnings`

## Conventions

- Commits: use the account of the repository owner as author and committer. No co-author, session link or other mention of an AI tool.
- Never copy code from Airlink V1, Pterodactyl, Pelican or forks. Use them for behavior only.
- A feature is finished only with database, API, permissions, UI, translations, tests and docs.
- Every API route declares a policy. Lists use `scope()`, never filter after fetching.
- The web app uses only the public API through the generated client.
- Zod schemas in `packages/schemas` are the source. Never hand-edit generated files.
- User-visible text goes through `t()` or `msg()` from `apps/web/src/lib/i18n.ts`. The API returns codes, not prose.
- Use logical CSS properties and design tokens only. No raw colors.
- Work longer than about a second is a job.
- Daemon file access goes through the handle-based `fs` crate, never joined string paths.
- No `unsafe` Rust without a justification in the code and in `docs/THREAT_MODEL.md`.
- Treat everything sent by a node, container, egg or plugin as untrusted.

## Decisions

- Codegen is pinned to TypeScript 6 in its own package; generators fail on 7.
- SFTP never accepts account passwords.
- Panel plugins are trusted code in separate processes; daemon plugins are sandboxed WASM.
- One panel process per database.
- Backups use the restic format, one repository per server.
- Supported: Ubuntu 24.04/26.04, Debian 12/13, PostgreSQL 15+, Docker API 1.44+.

## Development container limits

- No project quotas and cgroup v1: run quota and cgroup v2 tests in CI.
- `dockerd` must be started by hand.
- Stop other daemons before `safety.spec.ts`: only one per machine can hold the firewall.
