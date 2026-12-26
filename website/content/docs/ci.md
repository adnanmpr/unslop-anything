title: Check every pull request
nav: In GitHub Actions
group: The scanner
path: /docs/ci/
description: Run the Unslop Anything scanner in GitHub Actions and show its findings inside pull requests.
---
The repository is also a GitHub Action. It scans the folders you name, writes the findings into the job summary and fails the job when it finds something.

```yaml
name: Unslop
on: pull_request
permissions:
  contents: read
jobs:
  scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: erkamyaman/unslop-anything@v{{version}}
        with:
          path: src
          fail-on: noticeable
```

The rules come from the version you pin, so a new release never breaks your build on its own.

| Input | Default | What it does |
| --- | --- | --- |
| `path` | `.` | Files or folders to scan, separated by spaces |
| `fail-on` | `minor` | The lowest level that fails the job: `minor`, `noticeable` or `critical` |
| `platform` | from `package.json` | `mobile`, `web` or `universal` |
| `sarif` | off | Write a SARIF file to this path |

No rule is rated `critical` today, so `fail-on: critical` reports findings without failing the job. That is a gentle way to start on an old project.

## Findings next to the code

GitHub code scanning shows the findings on the changed lines. A private repository needs code scanning turned on.

```yaml
name: Unslop
on: pull_request
permissions:
  contents: read
  actions: read
  security-events: write
jobs:
  scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: erkamyaman/unslop-anything@v{{version}}
        with:
          path: src
          sarif: unslop.sarif
      - uses: github/codeql-action/upload-sarif@v4
        if: always()
        with:
          sarif_file: unslop.sarif
```

`if: always()` uploads the file even when the scan fails the job. Run the scan from the root of the repository, because GitHub reads the paths from there.

## Other systems

Any system that runs Node can do the same. Exit code `2` means findings and `1` means an error.

```bash
npx unslop-anything detect --fail-on noticeable src
```
