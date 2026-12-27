---
title: "Set up Deep Clean"
description: "For people who bought Deep Clean: from your key to the first run."
---

{{soon}}

## Before you start

You need five things:

- **Your key.** Polar, the shop that sells Deep Clean for us, keeps it for you. Open the link in its email, or sign in to [your purchases at Polar](https://polar.sh/rust-anything/portal) with the email address you paid with.
- **Node 20 or newer.** Type `node --version` to see which one you have.
- **A coding agent:** Claude Code, Codex, Cursor, OpenCode or Gemini CLI.
- **The newest free skill.** `npx unslop-anything@latest` gets it.
- **Your app on your computer**, and Chrome for the pictures. A phone app also needs its simulator or emulator.

## Install it

Put your own key where it says `YOUR-KEY`:

```bash
npx unslop-deep-clean@latest YOUR-KEY
```

This saves the key on your computer and adds Deep Clean to the agents it finds. If it finds none of them, it goes into `~/.agents/skills`. Then it tells you how many runs you have left.

Only your key and a run number are sent to us, nothing about your app.

## Start a run

Open your agent in the folder of your app and type:

```text
/deep-clean
```

In Codex, type `$deep-clean`.

It shows you three looks of your main screen. Pick one, or ask for three others. Then it cleans every screen in that look and ends with a report.

If it stops halfway, type `/deep-clean continue` in the same folder. To see where you are, type `/deep-clean status`.

## What uses a run

- **Picking a look** uses one run. Seeing the looks does not.
- **Going on** with a run that stopped is free, for 30 days after you picked the look.
- **A plan** has no limit, so nothing is counted.

## If your key is refused

| It says | What to do |
| --- | --- |
| This key was not accepted | Copy the whole key from Polar again and repeat the install command. |
| This key belongs to another product | Use the key from your Deep Clean purchase. |
| This key has no runs left | You have used all of its runs. [Get more](/pricing/#deep-clean) and install again with the new key. |
| This key has ended | The plan is over or the order was refunded. You can still finish a run you started. |
| The key could not be checked right now | Wait a minute and try again. You don’t lose a run. |
| Could not reach deep-clean… | Check your internet connection. If your agent works in a sandbox, allow the command to go online. |

## Get help

Write to [hello@rustanything.ai](mailto:hello@rustanything.ai) and paste what the command printed. Leave your key out. Its first six characters are enough.
