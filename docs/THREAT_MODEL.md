# Threat model

Reviewed row by row against the code on 2026-12-28. The right column says how a row is tested. **Review** means that a person or an agent read the code and there is no automated test.

## What we protect

1. Control of the panel host and every node host
2. Files, consoles, databases and backups of each server
3. Credentials: passwords, sessions, API keys, storage, DNS and database secrets
4. Personal data: emails, IPs, tickets, activity
5. Availability of running game servers

## Attackers and what they must not achieve

| Attacker               | Starts with                       | Must not achieve                                                                      |
| :--------------------- | :-------------------------------- | :------------------------------------------------------------------------------------ |
| Outsider               | Network access                    | Login, enumeration of users or servers, denial of service with little effort          |
| User                   | An account                        | Access to other tenants, admin rights, more than their quota                          |
| Subuser                | Some rights on one server         | More rights, persistence after removal or expiry                                      |
| Limited admin          | Some admin rights                 | Rights outside their nodes or permissions, hiding actions from the log                |
| Game server            | Arbitrary code in a container     | Reaching the host, other servers, node services or cloud metadata                     |
| Egg author             | Install script and startup config | Host access                                                                           |
| Plugin or theme author | Code run by an admin's choice     | Silent installation, tampering with a published version                               |
| Compromised node       | Root on one node, its key         | Controlling the panel or other nodes, other nodes' secrets, reusable user credentials |
| Stolen panel database  | A dump, without the master key    | Usable secrets, sessions or API keys                                                  |

**Out of scope:** a compromised panel host (it controls its nodes by design, though node-local limits still apply), malicious administrators with full rights, container escapes through unknown kernel bugs (we reduce exposure; hosts needing stronger isolation should use a VM per tenant), and large network floods.

## Threats and controls

### Panel and API

| Threat                                                               | Control                                                                                                                                                         | Test                                              |
| :------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------ |
| Access to other tenants' resources                                   | Central `can()`/`scope()`, start fails for routes without a policy, `404` for hidden resources                                                                  | `policy.test.ts`, every route                     |
| Privilege escalation by granting                                     | Only held permissions can be granted; stronger accounts cannot be changed; the last full admin stays                                                            | `grants.test.ts`                                  |
| Session theft or fixation                                            | Hashed random tokens, `__Host-` cookie, device list, password again for sensitive actions                                                                       | `account.spec.ts`; Review                         |
| CSRF, WebSocket hijacking                                            | `SameSite`, `Origin` check on unsafe methods and upgrades, no session in URLs                                                                                   | `policy.test.ts`, `grants.test.ts`                |
| XSS from console, file names, Markdown, SVG                          | React escaping, terminal without HTML, Markdown without raw HTML, strict CSP and Trusted Types, previews on a sandboxed response with `nosniff`                 | `safety.spec.ts`                                  |
| SQL injection                                                        | Kysely parameters only; the database browser uses the account of the server's own database, never the admin's                                                   | Review                                            |
| First password seen on a screen or in a terminal log                 | Works only for choosing another one, everything else is refused; random, about 98 bits; never written to a log                                                  | `first-admin.test.ts`, `tests/install.sh`         |
| Guessing passwords                                                   | Argon2id, growing blocks per account and address, optional CAPTCHA, same answer for unknown names                                                               | `grants.test.ts`                                  |
| Account takeover through an outside login                            | PKCE, state bound to the browser, nonce, never linked by email address                                                                                          | `oidc.test.ts`                                    |
| Requests to internal machines through webhooks, push, egg URLs, OIDC | One outbound HTTP client that checks the address it connects to, again after every redirect                                                                     | `unit.test.ts`, `push.test.ts`                    |
| Secrets in logs                                                      | Redaction in the logger                                                                                                                                         | `tests/stack.sh` searches all logs after each run |
| Abuse of "view as user"                                              | Visible banner, both people recorded, account credentials cannot be changed                                                                                     | `grants.test.ts`                                  |
| Login links for shops                                                | Work once, for two minutes, never for administrators                                                                                                            | `login-link.test.ts`                              |
| Prompt injection through MCP                                         | Off by default per key, own scopes, a person approves destructive tools in the panel, console and files marked as untrusted                                     | `mcp.test.ts`                                     |
| Uploaded pictures used for attacks or tracking                       | Only PNG and WebP up to a size, served from a random address with a strict content policy. Whoever knows the address can see the picture                        | None yet                                          |
| Malware in files of tickets                                          | Checked in the panel with a limit for unpacked data, result only for support. The file is served as a download inside a sandbox policy and never sent to others | None yet                                          |
| Player tools used to run commands                                    | Values are checked against names and numbers of the game before they become a command. They need the right to manage players                                    | None yet                                          |

### Compromised node

| Threat                                          | Control                                                                                                                                                                                                          | Test                               |
| :---------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------- |
| Pretends to be the panel or another node        | Node keys identify only that node. User tokens are signed by the panel and name the node; nodes hold only the public key.                                                                                        | `identity.rs`                      |
| Reports data for other servers, jobs or backups | Every message is matched with the servers of the node that sent it, anything else is ignored                                                                                                                     | `node.test.ts`                     |
| Collects passwords                              | Account passwords never reach nodes. SFTP has its own and refuses that of the account.                                                                                                                           | `sftp.test.ts`                     |
| Steals or destroys backups                      | Signed addresses, valid for a short time and only for the folders of its servers. It **can** delete those, because cleaning up runs on the node. Object Lock or versioning on the storage protects against that. | `node.test.ts`                     |
| Attacks the panel with crafted messages         | Limits for size and rate, protobuf, text from nodes shown as untrusted                                                                                                                                           | `node.test.ts`, protocol fuzz test |
| Reads during a move                             | One grant for one server and one direction                                                                                                                                                                       | `transfer.rs`, Review              |

What a compromised node **can** do: read, change and delete the data of servers it hosts, including their backups, and see the credentials stored inside them. [What to do then](../apps/docs/src/content/docs/security.md) is in the documentation.

### Containers and eggs

| Threat                                | Control                                                                                                 | Test                         |
| :------------------------------------ | :------------------------------------------------------------------------------------------------------ | :--------------------------- |
| Escape to the machine                 | Own user per server, no capabilities, `no-new-privileges`, seccomp, read-only system, no Docker socket  | `safety.spec.ts`             |
| Reaching metadata, node or neighbours | Own network and nftables rules, private ranges blocked by default, exceptions by admins                 | `safety.spec.ts`, `net.rs`   |
| Using up the machine                  | Limits for CPU, memory, swap, processes, I/O, bandwidth, disk and logs; detection of abuse              | Quotas in CI; Review         |
| Hostile install script                | Separate container with limits and timeout; script shown before import; a changed script needs approval | `infra.spec.ts`              |
| Abuse of mounts                       | The panel's list **and** one on the node, owned by root, must both allow it                             | `import.rs`, `infra.spec.ts` |

### Files

| Threat                                      | Control                                                                   | Test                                          |
| :------------------------------------------ | :------------------------------------------------------------------------ | :-------------------------------------------- |
| `..`, links and races                       | `openat2` below the root handle, no path strings after that               | `fs` crate, including a race and random paths |
| Hard links                                  | Files with several links are refused for writing                          | `fs` crate                                    |
| Archive bombs and unsafe entries            | Limits for number and size; links, devices and absolute paths rejected    | `files.rs`                                    |
| Internal addresses through "fetch from URL" | Resolve, check, connect to exactly that address; again for every redirect | `fetch.rs`                                    |
| Secrets in file history or recycle bin      | Same permissions as the file; deleted together with the server            | Review                                        |

### Extensions and supply chain

| Threat                     | Control                                                                                                                                                                                                                            | Test                                 |
| :------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------- |
| Malicious plugin           | Clear warning, checksums, review of rights, again when an update wants more. **Not a sandbox** for panel plugins.                                                                                                                  | `extensions.spec.ts`                 |
| Malicious daemon extension | WASM with explicit capabilities, limited time and memory                                                                                                                                                                           | `ext.rs`                             |
| Compromised registry       | Signed index with a key kept offline; a version's content can never change                                                                                                                                                         | `extensions.spec.ts`                 |
| Compromised release        | Signed checksums, checked by installer and updater; an update never goes to an older version                                                                                                                                       | `update.spec.ts`, `tests/install.sh` |
| Building from source       | Opt-in. Only commits of the main branch over TLS, no signature: GitHub is trusted. Builds run without root rights; the result runs with the rights of the service                                                                  | By hand                              |
| Link to a program on a PC  | Ticket works once, for a minute; key only for files or console, 12 hours. The helper knows only panels set up on that PC, pins their certificate, never opens a file by its type, and removes control characters from console text | By hand                              |
| Dependency attack          | Lockfiles, three days of waiting for new versions, no install scripts, audits                                                                                                                                                      | CI                                   |

## Accepted trade-offs

- `airlinkd` controls Docker and is therefore equivalent to root on its node.
- Panel plugins and component themes can do whatever the panel or the signed-in user can. Their API calls count as confirmed, like those of API keys.
- On filesystems without quotas a server can briefly exceed its disk limit.
- Relayed traffic is readable by the panel. It is not encrypted end to end.
