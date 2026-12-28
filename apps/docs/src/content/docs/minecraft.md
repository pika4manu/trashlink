---

title: Minecraft
description: Players, plugins, worlds and settings without editing files.
---

Airlink looks at the files of a server and recognizes Vanilla, Paper, Purpur, Folia, Fabric, Quilt, Forge, NeoForge and Velocity. The section **Minecraft** then appears in the menu once the game is installed. No special egg is needed. Spigot counts as Vanilla, so it has no plugin page. Bedrock Edition runs, but has no Minecraft section. An administrator can turn off single tools for the whole panel or for an egg.

| Page             | What it does                                                                                             |
| :--------------- | :------------------------------------------------------------------------------------------------------- |
| Players          | Who is online, health, position and inventory. Whitelist, operators, bans                                |
| Plugins and mods | Search Modrinth, Hangar, CurseForge and Spiget, install with everything that is needed, update, turn off |
| Worlds and packs | Create, import, switch and reset worlds. Datapacks and resource packs                                    |
| Game settings    | `server.properties` and the files of Paper and others as a form                                          |
| Software         | Change the version or the software                                                                       |
| Performance      | Ticks per second, a profile with spark, and tested Java flags                                            |

## Install plugins

Only versions that fit your server are shown. Before anything is installed you see all files, and Airlink checks their checksums. **Guided setups** install common combinations, for example Geyser with Floodgate for players on phones and consoles.

CurseForge needs a key: **Administration → Settings → Sources**. Some authors there do not allow downloads by other programs. Airlink then names the files, and you add them yourself.

## Change the version

**Software** checks your plugins first and says which have no matching version. It chooses the right Java, and makes a backup before the change. Going back to an older version can damage a world, so restore the backup instead.

## Several resource packs

Minecraft accepts one pack. Airlink merges several, and you choose which one wins when two change the same file. It also hosts the result for your players.

## Connect servers

**Connect servers with Velocity** sets up a proxy, the shared secret and the other servers in one step. The servers have to belong to you.
