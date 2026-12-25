title: For agents
nav: For agents
group: More
path: /docs/agents/
description: How AI agents read this site, as Markdown, through a read-only MCP server or as JSON.
---
Everything on this site is public and needs no account or key.

## Read a page as Markdown

Add `index.md` to the address of any page, or ask for `text/markdown`:

```bash
curl -H "Accept: text/markdown" https://unslop-anything.dev/docs/scan/
```

[llms.txt](/llms.txt) lists every page. [llms-full.txt](/llms-full.txt) holds the text of the docs in one file.

## Connect the MCP server

The server is at `https://unslop-anything.dev/mcp`. In Claude Code:

```bash
claude mcp add --transport http unslop-anything https://unslop-anything.dev/mcp
```

| Tool | What it returns |
| --- | --- |
| `search_docs` | Pages that match your words |
| `read_page` | One page as Markdown |
| `list_rules` | The scanner rules, all or one family |
| `get_rule` | One rule with examples, its fix and how to silence it |

The tools only read. They can't scan your code: that runs on your computer, with `npx unslop-anything detect`.

## Get the rules as JSON

[rules.json](/rules.json) has every rule with its level, reason, fix and two examples. [openapi.json](/openapi.json) describes it, together with the search address.

## Scan inside the browser

The [playground](/#lab) offers a tool called `scan_ui_code` to browsers that support WebMCP. It runs in the page and sends nothing.

## Get the skill

[The skills index](/.well-known/agent-skills/index.json) links to the skill as an archive, with a checksum. For people, `npx unslop-anything` is easier.
