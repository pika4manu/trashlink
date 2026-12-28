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

### Build the newest code yourself

`source` does not wait for releases. It gets the newest code from GitHub and builds it on your machine:

```bash
sudo airlink update --channel source
```

An installation from before this channel existed switches with the installer:

```bash
curl -fsSL https://raw.githubusercontent.com/pika4manu/trashlink/main/deploy/install.sh | sudo bash -s -- --channel source
```

- The first time downloads the tools and takes about a minute. After that, an update of the panel takes seconds.
- The daemon is only replaced when its own code changed. If a release has the same code, its finished program is used. Otherwise the machine builds it, which takes several minutes the first time.
- It needs 6 GB of free disk space and about 2 GB of free memory. Tools and code are in `/opt/airlink/source`, and an account without rights builds there.
- The backup and the way back to the old version work as with releases.
- You get code that nobody has released yet, and there is no signature to check. You trust the repository and GitHub. For a server others depend on, use `stable`.
- You can switch back with `--channel beta`. The next release that is newer than your version is then installed.

A panel works with daemons that are a little older, so you do not have to update all machines at the same moment. The page of a node says when its daemon is too old.
