<p align="center">
  <img src="docs/logo.png" width="150" height="150" alt="Van Gogh in a straw hat frowning at a phone with a purple gradient screen">
</p>

<h1 align="center">unslop-anything</h1>

<p align="center"><em>Dedicated to Vincent van Gogh, who was not seen, had to be seen, and saw an awful lot more than human eyes could possibly bear.<br>
You are seen now. I see you every day.<br>
Rest under the starry, starry night.</em></p>

<p align="center"><b>Your app looks AI-generated. Van Gogh noticed.</b><br>
A skill for your coding agent that finds what makes an app look generated and fixes it, starting with what users actually complain about.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/unslop-anything"><img src="https://img.shields.io/npm/v/unslop-anything?label=npm" alt="npm version"></a>
  <a href="https://github.com/erkamyaman/unslop-anything/actions/workflows/test.yml"><img src="https://img.shields.io/github/actions/workflow/status/erkamyaman/unslop-anything/test.yml?branch=main&label=tests" alt="Tests"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  <a href="https://github.com/erkamyaman/unslop-anything"><img src="https://img.shields.io/github/stars/erkamyaman/unslop-anything?style=social" alt="GitHub stars"></a>
  <a href="CONTRIBUTORS.md"><img src="https://img.shields.io/badge/contributors-thank_you-ffdb60?labelColor=111111" alt="Contributors"></a>
</p>

<p align="center"><a href="https://unslop-anything.dev">unslop-anything.dev</a> has the docs, every rule with an example, and a playground for your own code.</p>

```bash
npx unslop-anything
```

Then tell your agent:

```text
/unslop-anything review my app
```

Works in Claude Code, Codex, Cursor, OpenCode, Gemini CLI and GitHub Copilot ([install options](#install)), on mobile apps, web apps and websites. On a phone it checks you didn't build a website. On the web it checks you didn't break one.

## Which driver is furthest behind?

[Try the original dashboard](https://unslop-anything.dev/relay/before/) · [Try the redesign](https://unslop-anything.dev/relay/after/)

We built a cluttered dispatch app called Relay and ran Deep Clean on it. Both versions use the same eight deliveries. Calls are simulated.

| Before · find the late driver | After · act on the delay |
| --- | --- |
| [![Relay home with the first shipment below the charts](website/public/img/relay/home-before-mobile.jpg)](https://unslop-anything.dev/relay/before/) | [![Relay home with the most delayed delivery and Call Maya in the first row](website/public/img/relay/home-after-mobile.jpg)](https://unslop-anything.dev/relay/after/) |

The original tells you **two deliveries are late**. To find out by how much, you open each shipment and compare the due time with the ETA. The redesign sorts by delay and puts **Call Maya** next to **47 min late**. Search, filters and shipment details still work.

The **free MIT skill** fixes the screens you name. **[Deep Clean](https://unslop-anything.dev/pricing/#deep-clean)** is a separate paid add-on. You pick one of three designs and your coding agent carries it through the app. Three runs cost $5, plus your agent’s own usage.

[See the three designs and shipment details](https://unslop-anything.dev/examples/#report) · [How a run works](https://unslop-anything.dev/docs/deep-clean/)

> [!IMPORTANT]
> **No crypto token.** This project has no coin or token, and never will. Any token using its name or mine (for example on pump.fun) is not mine: I did not create it, I don't endorse it, and I take no money from it. Don't buy it.

## What happens when the topic list fails?

| Original | Free skill | After retry |
| --- | --- | --- |
| ![An empty topic menu](website/public/img/recovery/before.jpg) | ![Load error and Try again](website/public/img/recovery/after.jpg) | ![Science and Nature selected with 15 questions](website/public/img/recovery/retry.jpg) |

We made the same request fail on both screens. After the fix, we could retry and start a quiz without reloading. [See the browser test](docs/examples/quizhub/#replaying-the-failure) · [Inspect the patch](docs/examples/quizhub/treatment.diff)

## QuizHub setup screen

We ran it on [QuizHub](https://github.com/ramkrishnajha5/QuizHub), an open-source quiz app, and changed nothing by hand:

![QuizHub's quiz setup screen on a phone. Before: two gradient banners, sparkle icons, emoji folder tiles, a quiz summary box and a gradient Start button. After: a plain "Start a quiz" title, folders and tests as list rows, labeled Topic and Length, and a button that says "Start 15-question quiz"](docs/examples/quizhub.png)

Score 10 to 18 out of 24. Detector findings on this screen 39 to 0. It also found that when the topic list fails to load, the screen showed an empty dropdown and a dead button and said nothing. Now it says so and offers Try again. [The report and the diff.](docs/examples/quizhub/)

<sub>The sandbox blocked the app's database, so both sides show the same sample data.</sub>

## Same doctor, a healthier patient

Today's models rarely reach for the purple gradient anymore. So we asked Claude Opus 5.5, with no skill, to build four apps three times each from plain briefs with no style words in them. Then we ran `treat` on all twelve and changed nothing by hand.

The doctor called all twelve light cases, so it didn't redesign them. Most of what it fixed doesn't show in a screenshot:

![Zones, an Android DNS app, before and after. The layout is the same. After: the colored letter tiles, the green dot and the "Active" label on every row are gone, the section labels are in sentence case instead of tracked capitals, and the DNS and Purge buttons have 48dp touch targets](docs/examples/opus-zones.png)

![Dockline, a freight dispatch web app, before and after. The layout is the same. After: the detail panel's four bordered cards are plain sections, the labels are in sentence case, and an unknown arrival time says "Unknown" instead of "?"](docs/examples/opus-dockline.png)

| App | Score of 24, before to after | Detector findings |
|---|---|---|
| Zones, a DNS app (Android) | 15→20, 14→19, 14→18 | 5→0, 6→0, 7→0 |
| Fernly, plant care (iPhone) | 16→19, 13→20, 16→21 | 3→1, 1→0, 4→0 |
| Dockline, freight dispatch (web app) | 15→19, 15→18, 15→19 | 4→1, 12→0, 8→2 |
| Nine Loaves, a bakery (website) | 14→20, 14→18, 14→19 | 4→0, 5→1, 5→0 |

On a 390px phone, Nine Loaves went from 909px wide to 390px. In Dockline, all 40 load IDs became keyboard-focusable buttons. [See all four measurements](https://unslop-anything.dev/examples/#measurements) · [Run the Chrome checks](docs/examples/opus-5.5/measure.cjs)

What it caught that a screenshot hides: in one Fernly run the floating Add button sat on top of a plant's Water button. In one Dockline run the page couldn't scroll below 1200px, so at 200% zoom the Call and Text buttons were cut off, the load rows couldn't be reached with Tab, and a once-a-minute clock refresh threw keyboard focus away. Across the runs: text below 4.5:1 contrast, touch targets under 44pt, no focus ring, icon buttons with no label, and closed sheets still in the focus order.

<sub>No browser or simulator ran during these treatments, so the scores marked ~ in each report come from the code. Every brief, before, after and report is in [docs/examples/opus-5.5](docs/examples/opus-5.5/).</sub>

## Pick a style

Already unslopped and want a direction? Name a style and the doctor treats the app in it: Material 3 on Android, Apple's HIG on iPhone, black and white for tools, or a serif for reading. Your brand color stays.

```text
/unslop-anything style material-you
/unslop-anything monochrome
```

![Spine, a made-up reading app, in four styles: material-you, ios-native, monochrome, and editorial, each with the same brand teal on the Renew button](docs/styles/gallery.png)

<sub>Four styles so far. [The gallery](docs/styles/), with what each one keeps and how to add one.</sub>

## Try four fixes in your browser

| What looks wrong? | What to check |
| --- | --- |
| [01 · A perfect uptime number](https://unslop-anything.dev/rules/invented-stat/) | Can you trace the value to a measurement? |
| [02 · A green dot on every row](https://unslop-anything.dev/rules/status-dot/) | Does the indicator tell you anything the label leaves out? |
| [03 · A card that only works with a mouse](https://unslop-anything.dev/rules/clickable-div/) | Use the arrow keys to compare the markup for the card and the button. |
| [04 · A page that locks zoom](https://unslop-anything.dev/rules/zoom-disabled/) | Can you enlarge the text on a phone? |

[Browse the illustrated rules](https://unslop-anything.dev/rules/) · [Name the problem in your next review](skills/unslop-anything/reference/vocabulary.md)

## What it looks for

- Controls that moved, vanished, or do nothing
- AI features blocking the thing people came to do
- Numbers and labels that lie
- Website in a phone: hamburger menus, hero sections, fake tab bars
- Cards inside cards inside cards
- The tasteful default: white cards, thin gray borders, one blue accent, a colored dot beside every label
- Emoji pretending to be icons
- Stat tiles with numbers nobody measured
- The keyboard sitting on top of the input
- "Oops! Something went wrong"
- "Unlock your potential"

## What it treats

**Mobile:** SwiftUI, UIKit, Jetpack Compose, React Native, Expo, Flutter, Ionic, Capacitor, Angular Native, and NativeScript.

**Web:** React, Next.js, Vue, Nuxt, Svelte, Astro, Angular, and plain HTML and CSS, Tailwind and shadcn/ui included.

It reads your theme, finds the problems, fixes the shared components first, and uses your platform's native building blocks. It won't move your users' favorite button without asking.

It also won't trade your purple gradient for the other default, the calm white one every model reaches for. A treated screen has to pass one test: cover the logo, and it should still look like your app.

Before a big change it tells you how sick the patient is (heavy, light, or healthy) and writes a five-line direction for you to approve. Healthy screens get told they're healthy and left alone.

Only want the bad news? Ask for a review and it stops at the diagnosis.

Some findings are Critical on sight, whatever the detector says: a control with no name or no focus ring, a failed load shown as an empty list, content clipped at 200% zoom. Every finding cites a file and line, and anything it couldn't verify from code is marked as not verified rather than reported as a defect. When a fix needs code, it tries deleting first, then the platform's own element, then a token you already have.

## Appointments

```text
/unslop-anything review the home screen     diagnosis and a score out of 24, no edits
/unslop-anything treat checkout             diagnose, fix, verify, before and after
/unslop-anything style material-you         treat it in a ready-made style, brand kept
/unslop-anything scan src/                  quick code-only pass with the detector
/unslop-anything chart                      write down your top tasks and brand rules once
/unslop-anything follow-up home             re-check and compare with the last visit
```

The chart lives in `.unslop-anything/chart.md`. It's where you tell the doctor that the gradient is the brand, so it stops bringing it up.

## The doctor did the reading

The doctor read 5,008,684 reviews of 7,786 apps on the App Store and Google Play. "Purple gradient" came up once, in a 2-star review asking Copilot to bring its gradients back. This is what the low-rated reviews complained about instead:

| What users said | App Store | Google Play |
|---|---|---|
| **It's broken.** Something just doesn't work | 35% | 35% |
| **Nobody helps.** Support, refunds, scams | 22% | 20% |
| **It costs too much.** Paywalls, surprise charges | 20% | 18% |
| **You interrupted them.** Ads and popups mid-task | 9% | 12% |
| **You hid everything.** Hard to find or use | 9% | 7% |
| **You moved the button.** A redesign moved or removed something | 7% | 5% |
| **You put AI where the feature was.** | 2% | 1% |

About a quarter of complaints are things a design and front-end pass can fix, so the doctor checks those first and your gradient second.

<sub>A random sample of 1,200 low-rated reviews, each labelled once by Claude against written definitions, with no person checking. Rounded, about ±3 to 4 points for the big themes. [The full study, the 4-star reviews, the method, the code and the limits.](research/README.md)</sub>

## The detector

The skill comes with 57 detector rules that read SwiftUI, UIKit, Compose, Android XML, React Native, Flutter, Ionic, React, Vue, Svelte, Astro, HTML, server templates, CSS and Tailwind. No model, no network, no dependencies. It also runs on its own:

```bash
npx unslop-anything detect src/
npx unslop-anything detect --json src/            # for agents and CI
npx unslop-anything detect --sarif out.sarif src/ # for GitHub code scanning
npx unslop-anything detect --list-rules           # every rule and its fix
npx unslop-anything record src/                   # save every link, field and handler before a redesign
npx unslop-anything record --check                # and list any that went missing after it
npx unslop-anything hook                          # Claude Code runs the detector after each edit, in projects with a .unslop-anything folder
```

Exit code `2` means findings, so it can gate a pull request. It reads code, not screens: a moved button, a popup in the way or a slow list only shows up in the running app, which is why the skill looks at that first.

Flags, ignore comments, `.unslop-anything/config.json`, what it skips and a CI example: [docs/detector.md](docs/detector.md).

## In CI

The composite action runs the detector on a pull request without an `npx` step of your own. It fails the job with the detector's own exit code, and writes the report to the job summary:

```yaml
- uses: erkamyaman/unslop-anything@v4.1.0
  with:
    path: src
    fail-on: noticeable   # critical | noticeable | minor
    platform: ""          # optional: mobile | web | universal
    sarif: unslop.sarif   # optional, for upload-sarif
```

The action runs the detector from the tag you pin, so the rules only change when you move the tag. `path` takes one or more folders, space separated, and defaults to `.`.

## What it won't do

- **It can't see your app run.** The detector reads code. The skill looks at screens when your agent can open them, and says so when it couldn't.
- **It can't profile.** Lag and battery need a real device and a profiler. Reports say **Not profiled**.
- **It won't fix your bugs.** The biggest complaint in the study is "it's broken". That's your test suite's job.
- **Taste is still taste.** The rules come from reviews and platform guidelines, but the final call on how your app looks is yours. Write it in the chart.

If something it flags is wrong, or it misses a tell, [open an issue](https://github.com/erkamyaman/unslop-anything/issues/new/choose) with the line. False positives get fixed first.

Want to hear when a new version is out? Star the repo, then **Watch → Custom → Releases**.

## Install

```bash
npx unslop-anything
```

The installer finds the coding agents on your machine and installs for each one. Needs Node 18 or later.

| Agent | Installed to | Then type |
|---|---|---|
| Claude Code | `~/.claude/skills/unslop-anything` | `/unslop-anything review my app` |
| Codex | `~/.agents/skills/unslop-anything` | `$unslop-anything review my app` |
| Cursor | `~/.agents/skills/unslop-anything` (Cursor reads it there) | `/unslop-anything review my app` |
| OpenCode | `~/.agents/skills/unslop-anything` (OpenCode reads it there) | `/unslop-anything review my app` |
| Gemini CLI | `.gemini/skills/unslop-anything`, per project | `/unslop-anything review my app` |
| GitHub Copilot | `.github/skills/unslop-anything`, per project | `/unslop-anything review my app` |

Or just ask in your own words ("review my app for AI slop") and the agent picks the skill up.

- **Some agents only:** `npx unslop-anything --agent codex,cursor` (any of `claude`, `codex`, `cursor`, `opencode`, `gemini`, `copilot`)
- **One project, for the whole team:** run `npx unslop-anything --project` in the project and commit the folder it creates
- **Any other agent that reads `SKILL.md`:** `npx unslop-anything --dir path/to/its/skills`
- **As a Claude Code plugin:** `/plugin marketplace add erkamyaman/unslop-anything`, then `/plugin install unslop-anything@unslop-anything`
- **As a Codex plugin:** `codex plugin marketplace add erkamyaman/unslop-anything`, then `codex plugin add unslop-anything@unslop-anything` (the repo also ships `.agents/plugins/marketplace.json` for agents that read it)
- **As a Hermes Agent plugin:** `hermes plugins install erkamyaman/unslop-anything --enable` (Hermes reads `plugin.json` at the repo root, an [Agent Plugins](https://agent-plugins.org/specification) manifest)
- **With the open skills installer:** `npx skills add erkamyaman/unslop-anything`
- **By hand:** copy `skills/unslop-anything` from this repo into your agent's skills folder

The skill is `SKILL.md`, a `reference/` folder it reads on demand, and the detector in `scripts/`.

## Update or remove

Run `npx unslop-anything` again to update. As a plugin, `/plugin marketplace update unslop-anything` in Claude Code, `codex plugin marketplace upgrade` in Codex, or `hermes plugins update unslop-anything` in Hermes Agent.

If you added the hook, run `npx unslop-anything hook --remove` first (`npx unslop-anything hook --remove --project` in each project where you added it there). Then, to remove the skill, delete the `unslop-anything` folder from your agent's skills folder (the table above says where), or `/plugin uninstall unslop-anything@unslop-anything` and `codex plugin remove unslop-anything@unslop-anything`, or `hermes plugins remove unslop-anything`. None of these removes `.unslop-anything/` from your project. That folder keeps the report each review saves in `.unslop-anything/visits/`, plus your chart and `config.json` if you made them, so delete it yourself if you don't want them.

## Prior art

[Gökhan Kurt’s UI lessons](https://x.com/gkurttech/status/2136014514784989589) inspired the short, one-change comparisons. The examples here use our own fixtures.

The doctor trained under good people. [Impeccable](https://github.com/pbakaus/impeccable) by Paul Bakaus showed that a deterministic detector and design vocabulary beat a longer prompt. [Hallmark](https://github.com/Nutlope/hallmark) by Together AI showed the value of a floor that never bends, defaults you can only waive on the record, and a fresh-eyed reviewer at the end. [Unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)) showed that deciding how much to change comes before changing anything, and that richness belongs in the content, not the chrome. [idnd](https://github.com/agnogad/i-dont-know-design) by agnogad lists this skill as prior art and gave something back: its linter caught emoji standing in for icons next to numbers ("🔥 0-day streak") that ours missed, and its fix-cost ladder and its list of what is Critical on sight are in the treatment now. unslop-anything is for the screens they leave to others: native mobile apps, and the parts of a web app people use every day.

## Bedside manner

> Three gradients, two hamburgers, no back button. I have questions.

> This card contains a card. That card contains a sparkle. Remove all three.

> "Seamless" is not a feature.

Sample verdicts. Yours may be worse.

## Sponsors

<p align="center">Made in Türkiye 🇹🇷 by <a href="https://github.com/erkamyaman">erKam Yaman</a>, who also made <a href="https://github.com/erkamyaman/rust-anything">Rust Anything</a>, <a href="https://github.com/erkamyaman/safe-anything">safe-anything</a>, <a href="https://github.com/erkamyaman/sleepytoken">sleepytoken</a> and <a href="https://github.com/erkamyaman/blood-native">Blood Native</a>.</p>

<p align="center">
  <a href="https://github.com/erkamyaman/unslop-anything">unslop-anything</a> is free and open source. If it saved you a redesign, please consider sponsoring it.<br>
  Your support keeps development going.
</p>

<p align="center"><sub>Your safety comes first: sponsors get a logo and a link here, nothing more. No paid recommendations and no setup guides for third-party AI API resellers, so nothing here steers your code, keys or data somewhere you didn't choose.</sub></p>

<p align="center"><sub><b>There is no unslop-anything coin or token.</b> Anyone offering or selling one is not affiliated with this project or with me, so don't trust anything shady or dodgy that uses these names.</sub></p>

<p align="center">
  <a href="https://coderabbit.link/er-kam">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/sponsors/company-dark.svg">
      <img src="docs/sponsors/company-light.svg" width="800" alt="Company sponsor: CodeRabbit">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://www.atakdomain.com/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/sponsors/domain-dark.svg">
      <img src="docs/sponsors/domain-light.svg" width="800" alt="Domain sponsor: Atak Domain">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://github.com/sponsors/erkamyaman">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/sponsors/sponsors-dark.svg">
      <img src="docs/sponsors/sponsors-light.svg" width="800" alt="Sponsors: Santosh Yadav, Hakan Soytürk, Ali Yilmaz, Ashley Hunter, Fatih Uzuntaş, bugrcvi, starwish.ing, omerrgoren, Azazel">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://github.com/sponsors/erkamyaman"><img src="https://img.shields.io/badge/Become_a_sponsor-%E2%9D%A4-db61a2?style=for-the-badge&logo=githubsponsors&logoColor=white" alt="Become a sponsor"></a>
  <a href="https://buymeacoffee.com/erkamyaman"><img src="https://img.shields.io/badge/Buy_me_a_coffee-%E2%98%95-FFDD00?style=for-the-badge&logo=buymeacoffee&logoColor=black" alt="Buy me a coffee"></a>
</p>

## License

MIT © [Erkam Yaman](https://github.com/erkamyaman)
