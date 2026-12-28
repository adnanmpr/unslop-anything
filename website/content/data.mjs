export const themes = [
  ['bug', 'It’s broken', 'Something just doesn’t work', true],
  ['support_trust', 'Nobody helps', 'Support, refunds, scams', true],
  ['paywall_pricing', 'It costs too much', 'Paywalls, surprise charges', true],
  ['content_service', 'The service behind it is bad', 'Deliveries, drivers, unfair games'],
  ['login_account', 'I can’t get in', 'Sign-in, codes, locked accounts'],
  ['missing_feature', 'Something is missing', 'A feature or option people ask for'],
  ['interruption', 'You interrupted me', 'Ads and popups mid-task', true],
  ['hard_to_use', 'I can’t find it', 'Hidden or takes too many steps', true],
  ['ui_change', 'You moved my button', 'A redesign moved or removed something', true],
  ['performance', 'It’s slow', 'Lag, loading, battery'],
  ['crash', 'It closes itself', 'Crashes, or won’t open'],
  ['privacy_data', 'It wants too much data', 'Tracking and permissions'],
  ['ai_intrusion', 'You put AI where the feature was', 'And they came for the feature', true],
  ['layout_display', 'It doesn’t fit my screen', 'Cut off, overlapping, too small'],
  ['other', 'Something else', 'Fits none of the others'],
]

export const builds = [
  {
    id: 'zones', name: 'Zones', what: 'a DNS app for Android', kind: 'mobile', runs: [[15, 20, 5, 0], [14, 19, 6, 0], [14, 18, 7, 0]], size: [824, 1830],
    changed: 'The button that empties a cache used the same arrow as “Re-check now”. Now it has its own icon. The small buttons in each row grew from 40 to 48 px, and a screen reader no longer walks through sheets that are closed.',
    before: 'Zones before: a list of domains with a card for the one that is waiting, and a circular arrow as the purge button in every row',
    after: 'Zones after: the same list and card, with a bin-shaped purge button in every row and a button that says DNS records',
  },
  {
    id: 'plant', name: 'Fernly', what: 'plant care for iPhone', kind: 'mobile', runs: [[16, 19, 3, 1], [13, 20, 1, 0], [16, 21, 4, 0]], size: [780, 1688],
    changed: '“Due today” and the Water button were too pale to read easily. The same colors are darker now. Every button is at least 44 points tall, and VoiceOver can’t wander into the closed Add sheet.',
    before: 'Fernly before: four thirsty plants with Water buttons, pale orange and red labels, gray section counts and a light circle behind the summary',
    after: 'Fernly after: the same screen with darker labels and counts, larger buttons and a plain summary panel',
  },
  {
    id: 'dockline', name: 'Dockline', what: 'freight dispatch on the web', kind: 'web', runs: [[15, 19, 4, 1], [15, 18, 12, 0], [15, 19, 8, 2]], size: [1440, 900],
    changed: 'At 200% zoom most of the page was cut off with no way to scroll there. Now it scrolls. The delay comes before the arrival time, so a narrow column no longer hides how late a load is. Loads can be opened with the keyboard.',
    before: 'Dockline before: three columns with problem loads, a table of today’s loads and one load in detail; the delivery column cuts off how late each load is',
    after: 'Dockline after: the same three columns, with the delay first in the delivery column and section labels in normal case',
    phone: {
      size: [990, 1092],
      before: 'Part of the table before: the delivery column shows “ETA 13:30 · +3h …” and cuts off how late the load is',
      after: 'The same part after: the delivery column starts with the delay, “+3h 30m”, and cuts off the arrival time',
    },
  },
  {
    id: 'bakery', name: 'Nine Loaves', what: 'a bakery’s website', kind: 'web', runs: [[14, 20, 4, 0], [14, 18, 5, 1], [14, 19, 5, 0]], size: [1440, 900],
    changed: 'The main column did not fit on a phone. Now there is a layout for it. If the script was slow, the page said “Open now” whatever the time was. That is gone, and so is the orange phrase in the headline.',
    before: 'Nine Loaves before: a headline with one phrase in orange italics, today’s bake as a menu with times and prices, and a form to reserve a loaf',
    after: 'Nine Loaves after: the same page with the headline in one color and each loaf’s name, price and stock on its own line',
    phone: {
      size: [975, 1540],
      before: 'Nine Loaves on a phone before: the headline is broken into ten short lines and the menu runs off the screen',
      after: 'Nine Loaves on a phone after: the headline takes three lines, and the menu and today’s bake fit the screen',
    },
  },
]

export const patients = [
  { id: 'zones', label: 'Purple app', plate: 'A dashboard for website zones' },
  { id: 'plants', label: 'Calm white app', plate: 'A plant care app' },
  { id: 'bakery', label: 'Landing page', plate: 'The website of a bakery' },
  { id: 'form', label: 'Form', plate: 'A form to reserve a loaf' },
]

/** @type {Array<[string, string]>} */
export const questions = [
  ['Does my code leave my computer?', 'Not through this. The skill is a folder of text files and a scanner, and the scanner makes no network calls. Your coding agent reads your code the way it always does, under its own terms.'],
  ['Will it break something that works?', 'Before a redesign it writes down every link, form field, handler, test id and route. Afterwards it reads the project again and lists what went missing. It asks before it moves a control people use. Your own tests are still yours to run.'],
  ['What does it cost?', 'It is free, with an MIT license and no account. The work runs on your own agent, so a review uses that agent’s tokens. Two extras cost money: <a href="/pricing/">a run over your whole app, and an hour with me</a>.'],
  ['Purple is our brand. Now what?', 'Write it in the <a href="/docs/chart/">chart</a>, a small file in your project. The skill reads it first and stops bringing it up. You can also silence one line or one rule in the scanner.'],
  ['Can I trust the score?', 'Take it as a second opinion. Your agent rates six things from 0 to 4 and writes down why. The findings are the part you can check yourself, because each one names a file and a line.'],
  ['If the scan is clean, is my app good?', 'No. The scanner reads code, not screens. It can’t see a popup in the way, a slow list or a button that moved, which is why the skill opens the app first when your agent can run it.'],
]

export const samples = [
  'slop-gradient', 'glow-shadow', 'nested-cards', 'emoji-icon',
  'unverified-claim', 'invented-stat', 'placeholder-content',
  'clickable-div', 'img-no-alt', 'placeholder-label', 'zoom-disabled',
  'oops-error', 'buzzword-copy', 'reassurance-note',
  'hover-scale', 'decorative-pulse', 'hidden-at-rest',
  'drawer-nav', 'breadcrumbs-in-app', 'safe-area-off',
  'keyboard-cover', 'unvirtualized-list',
]
