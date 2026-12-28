---

title: Installation
description: One command installs the panel and the daemon with HTTPS.
---

## What you need

- A machine with **Ubuntu 24.04 or 26.04, or Debian 12 or 13**, on x86_64 or ARM64
- Root access
- 1 GB of memory for Airlink itself, plus what your game servers need
- For game servers: a real or virtual machine. Containers such as LXC and OpenVZ do not work, because Docker needs its own kernel features. The panel alone runs there.

A domain is optional.

## Install

```bash
curl -fsSL https://github.com/pika4manu/trashlink/releases/latest/download/install.sh | sudo bash
```

The installer asks nothing. It

1. checks the system and stops with a reason if something is missing, before it changes anything,
2. downloads the newest release and checks its signature,
3. sets up PostgreSQL, Docker, a web server with HTTPS, the panel and the daemon,
4. shows a link. Open it to create your account. It works once, for 24 hours.

:::caution[Keep the master key]
Copy `/etc/airlink/master.key` to a safe place. Without it nobody can read the backups of your panel, not even you.
:::

You can run the installer again at any time. It repairs the installation and never removes data.

## With a domain

Point the domain to the machine first. Then:

```bash
curl -fsSL https://github.com/pika4manu/trashlink/releases/latest/download/install.sh | sudo bash -s -- --domain panel.example.com
```

Without a domain, Airlink requests a certificate for the public IP address. If that fails, for example in a home network, it creates its own certificate and your browser shows a warning. The installer prints the fingerprint so you can compare it.

To add or change the domain later:

```bash
sudo airlink address panel.example.com
```

## Options

| Option                                     | Meaning                                                                       |
| :----------------------------------------- | :---------------------------------------------------------------------------- |
| `--panel-only`                             | Only the panel, without game servers on this machine                          |
| `--daemon-only --panel URL --token TOKEN`  | Only the daemon. The panel shows the full command under **Nodes**             |
| `--domain NAME`                            | Domain with an automatic certificate                                          |
| `--email ADDRESS`                          | Contact for the certificate authority                                         |
| `--acme-ca URL`                            | Another certificate authority that speaks ACME                                |
| `--address IP`                             | The address to use without a domain, if the automatic choice is wrong         |
| `--self-signed`                            | Never ask a certificate authority                                             |
| `--tls-cert FILE --tls-key FILE`           | Your own certificate                                                          |
| `--behind-proxy`                           | Plain HTTP on 127.0.0.1 for your own proxy. Needs `--domain`                  |
| `--port`, `--http-port`, `--internal-port` | Other ports. Defaults: 443, 80 and 8080                                       |
| `--database-url URL`                       | Use an existing PostgreSQL database (15 or newer)                             |
| `--direct NAME`                            | Domain of this node, so browsers connect to it directly. With `--daemon-only` |
| `--sftp-port N`                            | Port for SFTP, default 2022                                                   |
| `--data DIR`                               | Folder for game servers, default `/var/lib/airlink`                           |
| `--channel beta`                           | Get new versions earlier                                                      |
| `--version X`                              | Install exactly this version                                                  |
| `--skip-checks`                            | Continue on a system that is not supported                                    |

If ports 80 and 443 are in use, the installer picks 8880 and 4443 and tells you.

## Your own reverse proxy

Use this if a web server already runs on the machine:

```bash
curl -fsSL https://github.com/pika4manu/trashlink/releases/latest/download/install.sh | sudo bash -s -- --behind-proxy --domain panel.example.com
```

The panel then listens on `http://127.0.0.1:8080`. Your proxy has to pass on WebSockets, the `Host` header and the address of the visitor.

**nginx**

```nginx
map $http_upgrade $connection_upgrade { default upgrade; '' close; }
server {
  listen 443 ssl;
  server_name panel.example.com;
  ssl_certificate     /etc/ssl/panel.crt;
  ssl_certificate_key /etc/ssl/panel.key;
  client_max_body_size 0;
  location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto https;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $connection_upgrade;
    proxy_buffering off;
    proxy_request_buffering off;
    proxy_read_timeout 1h;
  }
}
```

**Caddy**

```text
panel.example.com {
  reverse_proxy 127.0.0.1:8080
}
```

If the proxy runs on another machine, set `AIRLINK_TRUST_PROXY` to its address in `/etc/airlink/panel.env` and restart. Otherwise the panel sees the address of the proxy instead of the visitor.

## Firewall

| Port                 | For                                              | On         |
| :------------------- | :----------------------------------------------- | :--------- |
| 80, 443              | The panel. Port 80 is needed to get certificates | Panel      |
| 2022                 | SFTP                                             | Every node |
| Ports of the servers | Players                                          | Every node |

Nodes connect to the panel, not the other way round. A node can therefore be behind a home router, as long as players reach its game ports. If `ufw` or `firewalld` is active, the installer opens the ports of the panel and SFTP. Ports of game servers are opened by Docker.

## Where things are

| Path                     | Content                                            |
| :----------------------- | :------------------------------------------------- |
| `/opt/airlink`           | Programs, one folder per version                   |
| `/etc/airlink`           | Settings: `panel.env`, `daemon.toml`, `master.key` |
| `/var/lib/airlink`       | Files of the game servers and local backups        |
| `/var/lib/airlink-panel` | Data and backups of the panel                      |

## Remove Airlink

```bash
sudo airlink uninstall
```

This stops the game servers and removes the programs. Settings, files and the database stay, and a new installation picks them up. With `--purge` they are deleted too.
