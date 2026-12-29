---

title: Updates
description: Install new versions, automatically or by hand.
---

Servers keep running during an update of the panel and the daemon.

## By hand

**Administration → Updates and backups** shows new versions of the panel and every node. On the machine:

```bash
sudo airlink update --check
sudo airlink update
```

Airlink checks the signature of the release, builds this version, saves the panel, installs the new version next to the old one and starts it. If it does not work within a minute, the old version returns by itself, together with the database from before.

## Automatically

Turn on **Install updates by itself** and choose the hours. The panel is updated first, then one node after another. If a node fails, the others wait.

## Channels

`stable` is for everyone. `beta` gets versions earlier:

```bash
sudo airlink update --channel beta
```

Airlink never goes back to an older version with an update.

### Follow the newest code

`source` does not wait for releases. It installs the newest code from GitHub:

```bash
sudo airlink update --channel source
```

- The daemon is only replaced when its own code changed.
- You get code that nobody has released yet, and there is no signature to check. You trust the repository and GitHub. For a server others depend on, use `stable`.
- You can switch back with `--channel beta`. The next release that is newer than your version is then installed.

## Built on your machine

A release has no finished programs for the panel and the daemon. It names the exact code, signed with the release key, and your machine builds it. The web server Caddy is downloaded from its own project on GitHub and checked against a fixed checksum.

- The first time also downloads the tools. The daemon takes several minutes, and longer on a small machine. The old version keeps running until the new one is ready.
- It needs 6 GB of free disk space and about 2 GB of free memory. Tools and code are in `/opt/airlink/source`, and an account without rights builds there.

The updater of 1.0.0-beta.3 and older does not know this yet. If it says that a version has no panel or daemon for your processor, run `sudo airlink update` again on the `source` channel. On `stable` and `beta`, run the installer once:

```bash
curl -fsSL https://raw.githubusercontent.com/pika4manu/trashlink/main/deploy/install.sh | sudo bash -s -- --channel source
```

A panel works with daemons that are a little older, so you do not have to update all machines at the same moment. The page of a node says when its daemon is too old.
