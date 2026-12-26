title: Check every edit
nav: After every edit
group: The scanner
path: /docs/hook/
description: Let Claude Code run the Unslop Anything scanner on each file it writes, so problems are fixed right away.
---
In Claude Code, a hook can run the scanner on each file right after Claude writes or edits it. The findings go back to Claude, which can fix them in the same turn.

```bash
npx unslop-anything hook
```

This adds one entry to `~/.claude/settings.json`. It works in projects that have a `.unslop-anything` folder and stays quiet everywhere else. The [chart](/docs/chart/) command creates that folder.

The skill has to be installed for Claude Code first: `npx unslop-anything --agent claude`.

## For one project

```bash
npx unslop-anything hook --project
```

This writes to `.claude/settings.json` inside the project and checks every UI file there. Commit the file, and your team has the hook too. It needs the skill inside the project: `npx unslop-anything --agent claude --project`.

## Take it out

```bash
npx unslop-anything hook --remove
```

Add `--project` if you added it that way. Your other hooks stay as they are.

Other agents don't have this hook. Use [the command](/docs/scan/) or [GitHub Actions](/docs/ci/) with them.
