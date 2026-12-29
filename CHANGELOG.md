# Changelog

This project follows [semantic versioning](https://semver.org). The newest release is on top.

## [1.0.0-beta.4]

- **Updates from source:** `airlink update --channel source` builds the newest code on your machine in seconds
- **Free hosting:** a plugin in the store. Everyone gets free servers with a fixed size, with a start page, a queue, a countdown when nobody plays, own texts and pages, categories, names and pictures for eggs, and a search for miners and foreign programs
- **Queue by resources:** you choose how much memory of each node free servers may use, the rest waits. Other servers can wait too, if you turn it on
- **Overbooking:** memory and CPU of a node have no limit unless you set one
- **Number of players:** right at once when someone joins or leaves
- **New for plugins:** guards that refuse a start, a new server, a deletion or a new account, public pages and an own start page, the list of programs in a server, a place above every server page, more events, notifications for administrators
- **Available features:** turn off files, databases, SFTP and more for a single server or a template
- **Server pages as tabs:** the sidebar stays short
- **Edit a server:** name, owner, egg, limits, start command and variables in one dialog
- **Card backgrounds:** administrators set a picture for an egg or a single server. Own backgrounds of users are gone
- **Tags:** add them one by one with Enter. Own icons of users are gone, cards show the icon of the server
- **Folders:** drag servers into them
- **Eggs in the store:** Paper, Purpur, Fabric, Vanilla, Velocity, Bedrock, Node.js and Python
- **Programs on the PC:** on Windows, files open in your own editor and the console in a terminal window
- **Editor:** every file has a window of its own, so several can be open at once
- **Console:** pausing keeps the output, a wide search field with all its buttons, the filter as a menu, a clearer history
- **Dialogs:** new tickets, invitations, repositories and all others are popups in the middle
- **Look:** administration is folded at first, Git is part of the settings, icons in every menu, a calendar for dates, no gaps between cards
- **Colors in the editor:** config files show `&c`, `§c`, hex colors and MiniMessage as in the game, gradients included
- **Plugins:** files added by hand show their logo, and the list opens faster
- **Sidebar:** the server you opened last stays in the sidebar on every page
- **Support:** people who answer tickets see all tickets there
- **Overview for administrators:** links to the Discord server, the documentation, the source code and Ko-fi
- **Files:** on Windows, the first file asks whether files should open in the editor of the PC
- **Fixed:** changing one limit through the API reset the others that were not sent
- **Fixed:** requests of plugins to the panel failed, a stop while a game was still starting was lost
- **Fixed:** heads of Bedrock players, gaps in the game settings, names that broke in server cards
- **Fixed:** showing tasks no longer moves the page, files need no empty space below a short list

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
