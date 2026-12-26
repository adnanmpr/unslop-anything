title: Check that nothing went missing
nav: Links and handlers
group: The scanner
path: /docs/record/
description: Record every link, form field and handler before a redesign, then list what is gone afterwards.
---
A redesign can drop a link or a form field without anyone noticing. Record your project before you start:

```bash
npx unslop-anything record src
```

This saves every link, form field, event handler, test id, id, route and file name in `.unslop-anything/wiring.json`. After the change, compare:

```bash
npx unslop-anything record --check
```

It lists what is missing, with the file and line where it was. Exit code `2` means something is gone. A handler that moved to another file still counts as kept.

The skill does both steps by itself when it treats a screen. Use the commands for a redesign you do yourself, or with another tool.

## What it can't tell

It compares names in the code. It doesn't click anything, so a button that is still there and no longer works passes. Your tests are the check for that.
