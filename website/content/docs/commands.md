title: Commands
nav: Commands
group: Use it
path: /docs/commands/
description: The six commands of the Unslop Anything skill, what each one changes and when to use it.
---
Type these in your agent. In Codex, start with `$unslop-anything` instead of `/unslop-anything`. Your own words work too: "make this feel native" starts a treatment.

| Command | What it does | Edits files |
| --- | --- | --- |
| `review` | Looks at the screens and writes a report with a score | No |
| `treat` | Reviews, agrees a direction, fixes and checks | Yes |
| `style` | Treats the screens in a ready-made design system | Yes |
| `scan` | Runs only the scanner and sorts its hits | No |
| `chart` | Writes down your top tasks, brand and exceptions | Only the chart |
| `follow-up` | Reviews the last screens again and compares scores | No |

## Name the screens

Add the screens, pages or folder you mean.

```text
/unslop-anything review the home screen
/unslop-anything treat checkout
/unslop-anything scan src/
```

Without a name, it takes the first screens a new user sees and the main screen of a returning user. On a website it takes the home page and the page with the main action. It never sweeps the whole product unasked.

## review

A full look with a [score out of 24](/docs/score/). It stops after the report. The report is saved in `.unslop-anything/visits/`, unless your [chart](/docs/chart/) turns that off.

## treat

A review, then the fixes. For a heavy case it waits for your answer to a five-line direction before the first edit. It changes shared tokens and components first and screens second. [Step by step](/docs/first-visit/)

It never changes business logic, data loading or analytics. It asks before it moves a control people use, adds a dependency or changes the navigation.

## style

```text
/unslop-anything style material-you
/unslop-anything monochrome settings
```

Without a name, it lists the styles and asks. It always shows you the tokens it will change and waits for your answer. [The four styles](/docs/styles/)

## scan

Fast and code only: no screenshots, no score. Your agent reads each hit in its context and drops the wrong ones. To run the scanner without an agent, use [the command line](/docs/scan/).

## chart

Reads your project, asks at most four questions and writes `.unslop-anything/chart.md`. [What goes in the chart](/docs/chart/)

## follow-up

Uses the scores of the last visit as the "before". If there was no visit for that screen, it says so and runs a normal review.
