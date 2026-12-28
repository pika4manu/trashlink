---

title: Files and SFTP
description: The file manager, versions, the recycle bin, SFTP and Git.
---

## File manager

Drop files or whole folders into the window to upload them. Big uploads continue after the connection was lost. Folders with 50,000 entries open in about a second.

- On a computer the editor opens in a window of its own. It keeps several files open. **Show changes** compares with the saved file. If somebody else changed the file in the meantime, Airlink asks instead of overwriting it.
- Every save keeps the **earlier version**, by default the last 20.
- Deleted files go to the **recycle bin** for seven days and count toward your disk space.
- Archives can be created and extracted on the server: `zip`, `tar.gz`, `tar.zst` and others.
- **Upload → Download from an address** lets the server fetch a file itself, so your own connection does not matter.

## SFTP

Click **Connect with SFTP** in the file manager to see the address, port and username. The username is your name, a dot and the short ID of the server, for example `anna.1a2b3c4d`:

```text
sftp -P 2022 anna.1a2b3c4d@node1.example.com
```

Your account password does **not** work there. Create a password for this server in the same window, or add an SSH key to your account. This way a node never sees the password of your account.

Programs such as FileZilla, WinSCP and VS Code work too. Uploads that would exceed the disk space of the server are refused.

## Deploy from Git

Under **Settings → Git** of a server you connect a repository. Airlink copies its files to the server when you press **Deploy**, or after each push with the webhook address shown there.

- Addresses with `https://` and SSH addresses such as `git@github.com:name/project.git` work. For private repositories use a token or deploy key that may only read.
- **Never touch** lists files that a deployment must not change.
- If a file was changed on the server, you choose whether the server or the repository wins.
