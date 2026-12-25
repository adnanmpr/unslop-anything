title: Install
nav: Install
group: Start
path: /docs/install/
description: Install Unslop Anything for Claude Code, Codex, Cursor, OpenCode, Gemini CLI or GitHub Copilot, update it and remove it.
---
```bash
npx unslop-anything
```

The installer finds the coding agents on your computer and copies the skill into the folder each one reads. If it finds none, it installs for Claude Code. You need Node 18 or later.

| Agent | Skills folder |
| --- | --- |
| Claude Code | `~/.claude/skills/` |
| Codex, Cursor, OpenCode | `~/.agents/skills/` |
| Gemini CLI | `.gemini/skills/` in the project |
| GitHub Copilot | `.github/skills/` in the project |

Then type `/unslop-anything review my app` in your agent. Codex starts skills with a dollar sign: `$unslop-anything review my app`.

Gemini CLI and GitHub Copilot have no shared skills folder, so install for them [inside the project](#for-one-project).

## Only some agents

```bash
npx unslop-anything --agent codex,cursor
```

The names are `claude`, `codex`, `cursor`, `opencode`, `gemini` and `copilot`.

## For one project

```bash
npx unslop-anything --project
```

Run it in the project and commit the folder it creates. Everyone who clones the project then has the skill, in the same version.

## For another agent

Any agent that reads `SKILL.md` files works. Give the installer its skills folder.

```bash
npx unslop-anything --dir path/to/its/skills
```

## As a plugin

In Claude Code, type these two lines:

```text
/plugin marketplace add erkamyaman/unslop-anything
/plugin install unslop-anything@unslop-anything
```

For Codex:

```bash
codex plugin marketplace add erkamyaman/unslop-anything
codex plugin add unslop-anything@unslop-anything
```

For Hermes Agent:

```bash
hermes plugins install erkamyaman/unslop-anything --enable
```

The open skills installer works as well: `npx skills add erkamyaman/unslop-anything`.

## Update

```bash
npx unslop-anything@latest
```

It replaces the old copy. To hear about new versions, open the [repository](https://github.com/erkamyaman/unslop-anything) and choose Watch, Custom, Releases.

## Remove

Delete the `unslop-anything` folder from your agent's skills folder. If you added the [Claude Code hook](/docs/hook/), take that out first:

```bash
npx unslop-anything hook --remove
```

## If the installer stops

- **"is a link, so it was left alone":** the skill folder is a symbolic link. Remove the link and run the installer again.
- **"no global skills folder":** Gemini CLI and GitHub Copilot need `--project`.
- **"Could not find your home folder":** set `HOME` (`USERPROFILE` on Windows) to an absolute path.
