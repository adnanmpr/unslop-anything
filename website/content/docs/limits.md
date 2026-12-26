title: What it can't do
nav: Limits
group: More
path: /docs/limits/
description: The limits of the Unslop Anything skill, its scanner and its score, and how to report a wrong finding.
---
## The scanner can't see screens

It reads code. A popup in the way, a button that moved, a slow list or a page that jumps only show up in the running app. That is why the skill looks at the app first when your agent can open it, and says so when it couldn't.

A clean scan means that none of its {{released}} patterns were found in the files it read.

## Nothing is profiled

Lag and battery use need a real device and a profiler. Reports say "Not profiled" unless someone measured.

## It won't fix your bugs

"It's broken" is the biggest complaint in [our review study](/study/). That is a job for your tests.

## The score is an opinion

An AI model gives the six ratings and writes down why. A second run can land a point or two away. Compare scores of the same screen over time, and don't use one to rank people or teams.

## It is as good as the agent that runs it

The skill is a set of instructions. A stronger model follows them better, and an agent that can open a browser or a simulator sees more than one that only reads code.

## The rules have a taste

They come from app reviews, platform guidelines and patterns that generated screens share. A gradient can be the right choice. Write your decision in the [chart](/docs/chart/), and it stays.

## Report a wrong finding

[Open an issue](https://github.com/erkamyaman/unslop-anything/issues/new/choose) with the line and the rule name. Wrong findings get fixed first.
