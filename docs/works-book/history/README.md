# The Works design book: history

This folder keeps what the published design book no longer carries: how the design was reached, who decided what, and what each test found at the time.

The published book (`../src/`, built by `../src/build.py`) states only the design as it stands. It was changed to do that on 6 December 2026, on the commissioner's instruction: "Keep the design history and changelog elsewhere, in the repo."

## What is here

| Path | What it is |
|---|---|
| `DECISIONS.md` | The decision record and changelog, newest first. Each entry says what was decided, why, on what evidence and whose call it was, and names the old part that has the detail. Start here. |
| `book-2026-12-05/` | The book as it stood at the end of 5 December 2026 (commit 1788a73), one file per part, 23 parts. This is the full account, in the first person, with every dated finding and every superseded figure left in. |

## The five parts that were records of process

These were in the book on 5 December and are not in the published book now. Their only copies are in `book-2026-12-05/`.

| File | What it records |
|---|---|
| `playreport.md` | One scripted designer's two sittings on the prototype of the morning and early afternoon of 5 December: five moments that were good, five that were dead, and what to cut, double and build. |
| `redteam.md` | What a resident could take from the prototype that the design did not mean to give, measured by three scripts against an honest resident, with the smallest fix for each fault. |
| `critics.md` | Verdicts on about seventy objections that Gemini and DeepSeek raised against the whole book under six briefs. |
| `verdict.md` | A designer who had built none of it, playing three long sittings on the rebuilt game and judging each place, each verb between residents and the two-minute visit. |
| `evidence.md` | Everything measured, modelled and played up to that night, in five dated tables, with the risks, the tests wanted with people and eighteen questions for the commissioner. |

The other eighteen files are the design parts as they read that night. They describe the same game as the published parts, with the account of how each rule changed still in them. Two of them, `visit.md` and `neighbours.md`, were written as arguments for a redesign and read very differently from the parts of those names in the book now.

## Reading the old parts

The files are plain text and can be read as they are. The markup is a small subset of Markdown with a few additions: `:::lede … :::` marks a part's opening paragraph; `{measured}`, `{model}`, `{played}` and `{guess}` say where a figure came from; `{mine}` and `{theirs:Name}` say whose call a rule was; `{changed}`, `{new}`, `{cut}` and `{moved}` mark what the prototype altered; and `[text](#key)` links to the part whose file is `key.md`.

Two cautions. In the old text `{played}` was used for play by language models and by a designer agent, because no person had played; the published book keeps that tag for people. And figures in the old parts are those of their hour: the tables in `evidence.md` say which later table supersedes each row.

To see the snapshot as a built page, check out commit 1788a73 and run `python3 docs/works-book/src/build.py`.
