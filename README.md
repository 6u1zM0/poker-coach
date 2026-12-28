# Poker Coach

A personal trainer for No-Limit Hold'em: 200 exercises in 15 units, 20 short lectures and a
glossary. It is a study tool. Close it before you play online: most sites forbid outside help
during a game. The app cannot read a screen, take in a live hand, or connect to a poker site.

It has no account, no server and no tracking. Progress stays on the device.

## Run it

You need Node 22.18 or newer.

    npm install
    npm run dev                 # run the app on this computer
    npm test                    # check all content and test the maths
    npm run build               # check all content, then build into dist/
    npm run content -- --show   # print every finished exercise
    npm run report              # print key maths results
    npm run screenshots         # after a build: open every exercise in a browser (needs Playwright)

## Put it online (free)

GitHub Pages works well. On a free GitHub account the repository must be public, so anyone can
read the exercises. Your progress is never part of it.

1. Repository > Settings > Pages > Source: **GitHub Actions**.
2. Repository > Actions > **Publish** > Run workflow. Nothing is published before you do this.
3. Open the address on the iPad in Safari, then Share > **Add to Home Screen**.

Open the app once with internet. After that it works offline. A new version is loaded in the
background and appears the next time you open the app.

## Back up your progress

Settings > **Export progress** saves a file; **Import progress** reads it on any device and
replaces what is there. Export now and then: Safari can delete the data of sites you have not
used for a while, and deleting the app deletes its data. The Home Screen app and Safari may keep
separate data, so practise in the one you installed.

## Add an exercise

Exercises are in `content/exercises/unit-XX/`, one JSON file each. Copy a similar one, give it a
new `id` (also the file name), change it, and run `npm run content`. The build stops and says why
if anything is wrong. Look at the result with `npm run dev` and `?exercise=your-id` at the end of
the address; answers are not saved there.

| Field | Meaning |
| --- | --- |
| `unit`, `level` | Unit 1–15 (see `content/units.json`), level 1–3 |
| `hand.stacks` | Stack of every player in BB, before blinds and antes |
| `hand.blinds.ante` | `{"type":"bigBlind","amount":1}` or `{"type":"perPlayer","amount":0.125}` |
| `hand.events` | Every action in order; `to` is the total bet on this street; `{"deal":[…]}` puts cards on the board. Stop when it is your turn. |
| `options` | 2–4 buttons with a `move` and a `verdict`: exactly one `best`, the others `acceptable`, `inaccuracy` or `mistake` |
| `reasons` | Optional answers to "Why?". `fits: false` marks a wrong reason and needs a `note`. |
| `explanation` | 60–120 words in your own words |
| `whatWouldChange` | What would change the answer |
| `confidence` | `computed` (the maths decides), `standard` (common strategy) or `debatable` |
| `assumptions` | What the answer depends on: ranges, antes, payouts. Say "estimate" for an estimated range. |
| `check` | How the build checks the verdicts, see below |

| `check.type` | Use it for | The build |
| --- | --- | --- |
| `call` | Calling when no more betting is possible | calculates equity, price and gain, and compares the verdicts; `payouts` and `bounty` are optional |
| `push`, `callPush` | All-in or fold before the flop | solves the spot and compares the verdicts |
| `jam` | Going all-in over a raise | calculates it from your estimated ranges |
| `riverBet` | Betting the river when you are last to act | calculates each size from the hands that call |
| `open` | First raise before the flop | compares with `content/opening-ranges.json` |
| `standard` | Other decisions | calculates price and equity to show; you choose the verdicts |
| `quiz` | A question with a number as answer | calculates the answer |
| `concept` | A question without a number | checks form only |

**Numbers.** Never type a percentage in a text: the build refuses it. Write a placeholder such as
`{equityNeeded}`, `{heroEquity}`, `{toCall}`, `{pot}` or `{loss}`, or define your own under
`numbers`. All kinds of numbers are listed at `NumberSpec` in `scripts/content.ts`.

**Verdicts from the maths.** Up to 0.1 BB behind the best option is acceptable, up to 0.5 BB is an
inaccuracy, more is a mistake. A close decision can therefore never be called a mistake.

Lectures (`content/lectures/`) need 250–400 words, one worked example, one takeaway and one check
question. Poker words get their definition from `content/glossary.json`.

## How far to trust the answers

- `computed` answers are exact only for the ranges and stacks shown under "Assumptions".
- The solver covers all-in or fold before the flop, with one caller at a time. It has not been
  compared with a commercial solver or a published chart.
- After the flop, opponents' ranges are estimates. Best answers assume solid opponents, except in
  the unit about exploiting mistakes.
- If you think an answer is wrong, tap **I disagree**, then Settings > **Export the list**.
