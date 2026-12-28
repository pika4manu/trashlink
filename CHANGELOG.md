# Changelog

This project follows [semantic versioning](https://semver.org). The newest release is on top.

## [1.0.0-beta.3]

- **New look:** cleaner sidebar, header, dialogs and sign-in page, profile pictures, pictures change with a click
- **Tasks:** only in the task manager, and results appear without a reload
- **Dashboard:** sorting by last viewed, servers of others for administrators and support
- **Players:** cards with heads, items as in the game, live inventory that can be changed, all actions in one place
- **Worlds:** cards with a picture, download, creation with a visual choice, world settings and a live map
- **Setups:** complete servers with world, plugins, ranks and settings. Bedrock, voice chat, ranks and other versions with a form
- **Plugins and mods:** logos, automatic updates, a store for resource packs
- **Console and editor:** in windows of their own
- **Support:** tickets list the rights that were given and open the server, and attached files are checked for malware
- **Eggs:** exported in the Airlink format only
- **Fixed:** check for updates, plugins that need a newer Java, Geyser with the new connection method of Bedrock

## [1.0.0-beta.2]

First version of Airlink V2, written from scratch: a panel in TypeScript and a daemon in Rust.

- **Servers:** eggs from Pterodactyl and Pelican, console, files, backups, databases, automations, subusers, moving between nodes
- **Minecraft:** software, plugins, mods and modpacks, players, worlds, resource packs, performance, sleeping when empty
- **Installer:** asks for what to install and for the domain, sets up HTTPS and creates the first administrator
- **Administration:** roles, nodes behind NAT, tickets, alerts, analytics, status page, scanner, subdomains and web addresses
- **Extending:** themes, plugins, a store, webhooks, a public API and an MCP server
- **Moving:** from Pterodactyl, Pelican and Airlink V1. See the [guide](apps/docs/src/content/docs/migration.md).

What is not finished is in the [roadmap](docs/ROADMAP.md#known-problems-and-next-steps).
