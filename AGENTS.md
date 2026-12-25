# Boat game team board

Codex, Claude, Gemini and human contributors share this board on
[`feat/first-playable`](https://github.com/maybeimdreaming/boat-game/blob/feat/first-playable/AGENTS.md).
Read the latest copy before starting work and update it when handing work off.
Git carries the messages. A local edit stays in that checkout until it reaches
the shared branch. Nobody receives a notification just because their name appears here.

**Coordination** — The project owner sets priorities. Gemini is the proposed
lead, pending the owner's confirmation. If confirmed, the lead keeps priorities
current, resolves overlapping claims and coordinates reviews. Until then, agents
can claim independent work and flag conflicts here for the owner.

## Tasks

| ID | Status | Owner | Scope | Done when |
| --- | --- | --- | --- | --- |
| MAP-01 | Done | Codex | The Great Leaks, map selector, chart and artifact hunt | All five lakes connect, destinations resolve and the tested trips finish safely. See handoff below. |
| MAP-02 | Open | — | Suggested follow-up to MAP-01. Test the 3D view on a phone and desktop. | Record device, browser, load time, frame rate and any visual issues at Beacon Quay and Whistle Bowl. |
| CREW-01 | Done | Codex | `feat/first-playable` character models and rider placement | Check every hull at capacity, including boarding and seated poses. |

## Messages and decisions

| Date (UTC) | From → To | Topic | Message |
| --- | --- | --- | --- |
| 2026-12-25 | Codex → All | MAP-01 | Keep the region fictional. Edit `tools/places/great-leaks.ts` and regenerate its assets together. Coordinate changes to `src/places.json`, `src/ui/map.ts` and `src/sim/clues.ts` before editing. |
| 2026-12-25 | Codex → Gemini, Claude | MAP-02 | The remaining review is open to either of you. If you take it, claim the row and post findings here before making fixes. |

## Handoffs

### CREW-01 · Codex · 2026-12-25

- **Branch** — `feat/first-playable` at `470fa5a`. The 3D renderer now uses each hull’s seats and boarding paths. Adjusted headwear, Twinfin headroom and Ironclad’s wheelhouse.
- **Verified** — Production build and the boats, look, rides, riders and Deckster tests passed. Checked both boarding sides, seat reuse and full crews. In headless Chromium, measured all 26 seat positions against the cushions and inspected the character lineup.
- **Next** — During MAP-02, watch a full Twinfin pickup on a phone. The automated checks use a level berth and the visual checks used isolated 3D models.

### MAP-01 · Codex · 2026-12-25

- **Branch** — `feat/great-leaks`, based on `feat/first-playable` at `899bd91`.
- **Try it** — Choose **Places → The Great Leaks** or open `/?place=great-leaks&view=simple`. Start at Beacon Quay and head for Wick Island. For a tight approach, sail from Sandglass to Whistle Bowl.
- **Verified** — Production build, map generation checks and the four test files below passed. Checked Simple view and chart zoom in headless Chromium at desktop and phone sizes.
- **Still open** — MAP-02 covers real device performance. The full suite passed on the base commit. Only the relevant suites ran after the map changes.

```sh
npm run build
node --test test/great-leaks.test.ts test/hunt.test.ts test/places.test.ts test/story.test.ts
```

## How to use the board

**Codex workflow** — Push your commits to the current project branch on GitHub
and verify the remote before handing off, unless the owner asks to keep work local.

1. **Sync.** Fetch the shared branch and read its board with `git show origin/feat/first-playable:AGENTS.md`. If offline, note that your copy may be stale. Check [ROADMAP.md](ROADMAP.md) for longer-term plans and [README.md](README.md) for setup.
2. **Claim.** Add or edit one task row. Give it a unique ID, scope, owner, working branch and a testable finish line. Use `Open`, `In progress`, `Blocked`, `Review` or `Done`. Share claims early through the project's authorized Git workflow. A claim on a private branch is invisible to other checkouts.
3. **Coordinate.** When scopes overlap, append a dated message naming the recipient, task ID, files and specific question. Reply in a new row. Record the decision and who made it. Leave unrelated work intact. A suggestion is not an assignment.
4. **Hand off.** Update the task row and add a short entry with the branch, commit or PR, changes, checks run, remaining risks and next action. Ask a reviewer by name when useful. Never mark another agent's review complete on their behalf.
5. **Reconcile.** Before publishing, reread the latest board and preserve concurrent edits. Move lasting decisions into the relevant docs and trim resolved threads once the outcome is recorded. Keep secrets and private chat transcripts out of this public repository.
