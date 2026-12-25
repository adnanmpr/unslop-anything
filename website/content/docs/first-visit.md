title: Your first visit
nav: Your first visit
group: Start
path: /docs/first-visit/
description: A walk through one review and one treatment, with what the skill does at each step and what it asks you.
---
Start with one screen, the one people use most. A whole app in one go gives you a long report and a large change to review.

## 1. Ask for a review

```text
/unslop-anything review the checkout screen
```

The skill works in this order:

1. It reads your theme, tokens and shared components, and the [chart](/docs/chart/) if you have one. A real brand color or typeface wins over any rule.
2. If your agent can open the app, it looks at the running screen. On the web that means four widths, light and dark, and 200% zoom. On a phone it means a simulator or emulator, light and dark, and the largest text size.
3. It walks the main task three times: as a first-time user, as someone in a hurry, and with the largest text and a screen reader on.
4. Only then does it run the scanner, and it checks every hit before it reports one.

If it can't open the app, it reviews from code, marks the estimated scores with `~` and says so.

## 2. Read the report

Read **Critical** first. Those findings stop people or tell them something wrong. **Ask first** holds changes that need your answer, such as moving a button people use. **Not checked** tells you what still needs a human or a device. [How the report and the score work](/docs/score/)

If you disagree with a finding, say so. "The gradient is our brand" goes into the chart, and it won't come up again.

## 3. Treat it

```text
/unslop-anything treat the checkout screen
```

First it decides how much to change:

- **Healthy:** it says so, offers two or three small refinements and stops.
- **Light:** it fixes the findings and leaves the palette, type and layout alone.
- **Heavy:** it writes a direction in five lines and waits for your answer before the first edit.

For a DNS app, that direction could read like this:

```
Product:         Manage the settings of about 20 websites.
Use:             At a desk, a few times a week, often because something broke.
Character:       Exact, calm, a little dry.
The bright spot: The website that is waiting for its nameservers.
Signature:       Every change shows when it went live.
```

Then it records your links, fields and handlers, fixes shared tokens and components, and moves on to the screen.

## 4. Check the result

At the end you get:

- the new score next to the old one,
- a **Rewritten** list with every text it changed, old and new,
- the result of the [link and handler check](/docs/record/),
- a list of what it could not verify.

Read the Rewritten list yourself. New wording is where a fix can say something your product never said. Then run your own tests.

## 5. Come back later

```text
/unslop-anything follow-up the checkout screen
```

This reviews the same screen again and compares the scores with the last visit.
