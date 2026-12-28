---

title: Updates
description: Install new versions, automatically or by hand.
---

Game servers keep running during an update of the panel and the daemon.

## By hand

**Administration → Updates and backups** shows new versions of the panel and every node. On the machine:

```bash
sudo airlink update --check
sudo airlink update
```

Airlink checks the signature of the release, saves the panel, installs the new version next to the old one and starts it. If it does not work within a minute, the old version returns by itself, together with the database from before.

## Automatically

Turn on **Install updates by itself** and choose the hours. The panel is updated first, then one node after another. If a node fails, the others wait.

## Channels

`stable` is for everyone. `beta` gets versions earlier:

```bash
sudo airlink update --channel beta
```

Airlink never goes back to an older version with an update.

A panel works with daemons that are a little older, so you do not have to update all machines at the same moment. The page of a node says when its daemon is too old.
