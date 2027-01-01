---

title: Assistant
description: One chat for the whole panel that looks things up, changes them and repairs servers.
---

The assistant is a chat next to every page of the panel. Administrators and owners describe what they want, and it does it: set up a server, find out why one crashed, change a configuration file, install plugins, create a backup plan, or delete ten old servers. It works with the rights of the person who writes, never with more.

It is off until an administrator adds a model.

## Turn it on

1. Open **Administration → Settings → Assistant** and add a model. Any service with an OpenAI compatible API works: OpenAI, Anthropic, Google, Mistral, OpenRouter, or Ollama and vLLM on your own computer.
2. Enter the address of the API, the name of the model and the key. The model has to support tools, also called function calling.
3. Select **Test**, then turn on **Assistant is on**.

Small local models often fail at longer tasks. Use a strong model for the chat, and a small, fast one for the check of changes if you want to save money.

## Use it

Open it with the button at the top, with **Assistant** at the bottom of a phone, or with `Ctrl J`. The page stays open next to it. The assistant knows which page that is, so "this server" and "this file" are enough.

Some things you can ask for:

- "Why did this server crash? Fix it."
- "Create a Minecraft server with Paper for ten friends, with claims, homes and voice chat."
- "Set up a Discord bot in Python."
- "Create a website for my sports club."
- "I need a Debian machine with Docker."
- "Delete all Fabric servers that are off."
- "Which plugins are outdated? Update them and restart at night."
- "Explain how I connect my domain."

Every step is listed in the chat. Select one to see exactly what was sent and what came back. Links in the answers lead to pages of the panel.

The pages **New server**, **New website** and **Create machine** have a field for a description above the form, and so do the setups of a Minecraft server. What you send there continues in the chat. The examples next to it fit your panel: bots and apps appear when their eggs are installed. The ready-made Minecraft setups are still there under **Choose it yourself**, and without an assistant they are shown right away.

Two things need you. A virtual machine opens with the SSH keys of your account, so add one to your account first. For WordPress you choose the password yourself on the page **New website**.

## What it does alone

Reading never needs a click. For changes there are two modes, below the message field:

- **Automatic:** what you asked for runs at once. A second request to the model checks every change. That check sees only your messages and the planned change, not the files and consoles that the assistant read. Everything you did not mention waits for your click.
- **Ask every time:** every change waits.

These always wait, whatever you wrote: everything for which the panel asks for your password, such as deleting a server, and the EULA of Minecraft. Several changes are confirmed together, and you can take single ones out.

It can never reach passwords, two-step login, keys, login services, secrets or its own settings.

The activity log shows **with the assistant** next to everything it did.

## Repair after a crash

Choose under **Settings → After a crash** of a server what happens, or in the administration for all servers:

- **Find the cause and suggest a repair:** the owner gets a message and decides.
- **Find the cause and repair it:** it creates a backup, changes the configuration, updates or turns off a broken plugin, and starts the server again. It changes nothing but this server, and it is told never to delete worlds or player data.

It starts about 20 seconds after the crash. If the automatic restart helped, nothing happens until the next crash within ten minutes. By default there are at most three repairs for each server and day.

## Who gets it

- **Everyone or only administrators.**
- **Single servers and websites:** turn off **Assistant** under **Available features** when you create or edit a server, in a template, or through the API with `featureLimits.locked: ["server.assistant.use"]`. Virtual machines have the same switch under their advanced limits, in the API `limits.assistant`.
- **Free hosting:** the plugin leaves it off for free servers, websites and machines until you turn it on there.
- **Exceptions:** another model, or none, for a server, node, egg or role. The first one that fits counts.
- **People with access to a server** need the right **Let the assistant work on this server with your rights**. People who were invited before this version do not have it yet.
- **Limits:** messages and tokens for each person and day. Administrators have no limit.

## What leaves your panel

Messages, and what the assistant reads to answer them, go to the service of the model. That can be console lines, files and names. Fields that look like secrets are removed from answers of the panel, but not from files. Use a model on your own computer if nothing may leave it.

Chats are private. Other people do not see them, also not administrators in the panel. They are deleted 90 days after the last message, or after the number of days you choose.

Players can write into the console and try to give the assistant orders. Airlink marks such text, and the second check never sees it. No model is immune to this, so read what you confirm.

## For plugins

The assistant finds the routes of plugins when they describe themselves, see [Plugins](../plugins/#the-assistant).
