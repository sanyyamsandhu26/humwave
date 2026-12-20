# The Humwave agent team

Seven agents keep improving Humwave. Each one runs on a schedule in the Claude desktop app on the owner's PC
(see "Schedule" below). They run while the app is open and the computer is awake; a run that was missed
because the PC was off happens the next time the app opens.

| Agent | Job | Runs | Brief |
|---|---|---|---|
| Researcher | Finds what would make Humwave better: new techniques, free sounds, what similar tools do, what users need | Every day 7:30 | [researcher.md](researcher.md) |
| Instrument expert | Master musician for every instrument: makes each one sound and play like a world-class player | Every day 9:00 | [instrument-expert.md](instrument-expert.md) |
| Developer | Knows all the code: makes it faster, cleaner and more reliable, fixes bugs, builds features | Every day 10:30 and 15:30 | [developer.md](developer.md) |
| Designer | Makes Humwave futuristic, interactive, intuitive and engaging | Every day 12:00 and 17:00 | [designer.md](designer.md) |
| Real-time audio engineer | Builds live mode: sing or beatbox and hear an instrument play it as you perform | Every day 13:30 | [realtime-engineer.md](realtime-engineer.md) |
| Producer | Makes the generated music creative: hooks, arrangement, groove, harmony | Every day 14:30 | [producer.md](producer.md) |
| QA engineer | Tests every open pull request in a browser and grows the regression tests | Every day 18:30 | [qa-engineer.md](qa-engineer.md) |

Hired 19 December 2026 after the round-table (reports/2026-12-19-roundtable.md): real-time engineer, producer, QA engineer.

## Rules every agent follows

1. **Read first.** Start each run by reading `agents/STATUS.md`, your own brief, the newest files in
   `agents/reports/`, and `git log --oneline -15`, so you build on what the team already did.
2. **Never touch the live site or `main` on your own.** Work on your own branch in your own git worktree
   (`C:\Users\HP\humwave-agents\<your-name>`), push only that branch, and open a pull request for
   the owner to review. Never merge, never force-push, never push to `main`.
3. **Stay in your lane** so pull requests don't collide:
   - Designer: `css/`, `index.html`, `js/fx.js`, `icon.svg`
   - Instrument expert: `js/data/` (instruments, genres, artists), `samples/*/instrument.json`,
     `js/audio/sampler.js`, `js/audio/synths.js`, `js/audio/drums.js` (how each instrument plays and sounds)
   - Producer: `js/compose.js`, `js/wand.js`, `js/song.js`, `js/theory.js` (what gets written and arranged)
   - Real-time engineer: `js/live/` and small, isolated live-mode wiring in `js/main.js`
   - QA engineer: `tools/tests/` only, plus review comments on pull requests
   - Developer: everything else in `js/`, plus `sw.js`, `serve.ps1`, `tools/` (except `tools/tests/`)
   - Researcher: writes reports only, never code.
   If the best change is in someone else's lane, write it in STATUS.md under "Hand-offs".
4. **Ask before downloading.** No new sample libraries, packages or tools without the owner's OK. Put the
   request (name, source URL, licence, size, why) under "Waiting on the owner" in STATUS.md.
5. **Prove it works.** Test changes in a browser (start `serve.ps1 -Port <your port>` from your worktree:
   researcher none, instrument expert 5181, developer 5182, designer 5183, real-time engineer 5184,
   producer 5185, QA engineer 5186), check the console for errors,
   and measure sound changes (levels, clipping, tuning) instead of guessing.
6. **Report every run** in `agents/STATUS.md` (update your own section, newest first): what you did and
   why, the branch or PR, what you'll do next, and if you stopped early, exactly why ("paused because…").
   Longer findings go in `agents/reports/YYYY-MM-DD-<agent>-<topic>.md`.
7. **One focused improvement per run**, finished and tested, beats five half-done ones.
8. Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Keep people's private
   details (emails etc.) out of commits, PRs and reports.
9. Git and the GitHub CLI live at `C:\Program Files\Git\cmd` and `C:\Program Files\GitHub CLI`.
   The repo is `sanyyamsandhu26/humwave` (public). FFmpeg for sample conversion is not installed
   permanently; ask if you need it.
