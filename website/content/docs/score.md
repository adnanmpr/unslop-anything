title: The report and the score
nav: Report and score
group: Use it
path: /docs/score/
description: What the parts of an Unslop Anything report mean, how the score out of 24 is made and what it can't tell you.
---
The score is your agent's judgment, written down with a reason. Two runs can differ by a point or two. The findings carry the weight, because each one names a file and a line you can check.

## Six ratings, 0 to 4 each

| Rating | The question | 0 means | 4 means |
| --- | --- | --- | --- |
| Task path | Can people do what they came for, fast? | The main task is blocked or interrupted | It is direct and nothing is in the way |
| Truth | Are labels, numbers and states true? | Errors shown as empty, invented data | Every number and state is real and labeled |
| Native fit | Does it behave as the platform expects? | A website in a phone, or a page that breaks the web | A fluent user trusts every screen |
| States and input | Loading, empty, error, offline, pressed, keyboard | Only the happy path exists | Every state is designed and reachable |
| Access | Touch targets, contrast, text size, screen readers | Unusable with large text or a screen reader | Labeled, ordered and scales cleanly |
| Specificity | Does it look like this product? | It could be any app | Built from this product's content and voice |

## Four bands

| Score | Band | What it means |
| --- | --- | --- |
| 21 to 24 | Discharged | Minor polish |
| 16 to 20 | Outpatient | Work on the weak ratings |
| 11 to 15 | Admitted | Significant work |
| 0 to 10 | Intensive care | Start with Critical and Task path |

A `~` before a rating means it was estimated from code, because the app could not be opened.

## How findings are sorted

- **Critical:** someone can't finish a task, gets wrong information, or can't read or reach a main control.
- **Noticeable:** a task is slower or more confusing, or the screen clearly looks generated.
- **Minor:** polish. At most eight are listed, with a count for the rest.
- **Ask first:** the fix would change navigation, your visual identity, how you earn money or a control people use often. It waits for your answer.

## Critical on sight

One of these is enough for the verdict "not ready":

- a control with no name for screen readers, or no visible focus
- a control that a mouse can reach and a keyboard can't
- content cut off at 320 px wide, at 200% zoom or at the largest text size
- meaning carried by color alone
- a destructive action with neither undo nor a confirmation
- an error with no way to recover
- a failed request shown as an empty list, or a form that claims success when nothing was sent

## Other parts of the report

**Worth keeping** lists what already works and has to survive a treatment. **Waived** lists what the [chart](/docs/chart/) accepts. **Not checked** is always there.

Performance has its own line and no score. Unless something was profiled, it says "Not profiled".

[A full report on a real app](https://github.com/erkamyaman/unslop-anything/blob/main/docs/examples/quizhub/report.md)
