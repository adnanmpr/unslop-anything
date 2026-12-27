---
title: "Start here"
description: "What Unslop Anything is, how to get your first review and where to read more."
---

Unslop Anything is a skill: a folder of instructions and a scanner that your coding agent reads when you ask it about your UI. It works on mobile apps, web apps and websites. It is free, and there is no account.

For a whole app, [Deep Clean](/docs/deep-clean/) is a separate paid add-on. [See the Relay run](/examples/#relay).

## Install it

```bash
npx unslop-anything
```

This looks for coding agents on your computer and adds the skill to each one. You need Node 18 or later. [Other ways to install](/docs/install/)

## Ask for a review

Open your project in your agent and type:

```text
/unslop-anything review my app
```

In Codex, type `$unslop-anything review my app`. Your own words work too, such as “review my app for AI slop”.

A review doesn’t edit your files. You get a verdict, a [score out of 24](/docs/score/), findings with file and line, and a list of what was not checked.

## Let it fix one screen

```text
/unslop-anything treat checkout
```

It diagnoses the screen, agrees a direction with you when the case is heavy, makes the changes and checks them. [What happens in a first visit](/docs/first-visit/)

## Use only the scanner

The scanner is a normal command. It needs no agent and makes no network calls.

```bash
npx unslop-anything detect src
```

It reads code for {{released}} patterns and prints file, line and rule. [Scan a project](/docs/scan/), or [run it on every pull request](/docs/ci/).

## What it works with

- **Mobile:** SwiftUI, UIKit, Jetpack Compose, React Native, Expo, Flutter, Ionic, Capacitor, Angular Native and NativeScript.
- **Web:** React, Next.js, Vue, Nuxt, Svelte, Astro, Angular, and plain HTML and CSS, with or without Tailwind.
