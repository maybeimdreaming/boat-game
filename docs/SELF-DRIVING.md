# Self-driving

How the boat drives herself, how she practises, and how a new driver is checked before it ships. All of the training tools run on your own computer.

## How the driver learns

The boat plans several dozen ways ahead four times a second. A small neural network (`src/sim/brain.ts`, 845 weights) scores them, and also sets corner speed, braking, look-ahead and how docking is handled, each within fixed limits. Rules outside the network throw out any way ahead that would hit something, and without usable weights the hand-written driver takes over. The weights in `src/sim/weights.ts` come from practice in short, hard situations (`src/sim/practice.ts`), across the playable maps and hulls, with varying visibility, weather and hazards, and the game can go on practising in a background worker (`src/sim/learner.ts`). It adopts a new version only when that version does better on fixed check runs and again on fresh ones, so improvements are rare. Controls → Self-Driving shows practice counts, a shadow comparison and the most recent handover.

Some rules are fixed and never learned: slow for the posted limit, stop for anything solid ahead, move clear of a vessel bearing down while waiting, and come back to the route once the way is clear.

    nice node tools/train.ts --group sail --minutes 15 --out .train/sail    # practise under way
    nice node tools/train.ts --lessons --from .train/sail.best.json --out .train/judge # play out the alternatives and learn from them
    nice node tools/train.ts --group berth --minutes 8 --out .train/berth   # practise docking and leaving
    node tools/train.ts --ship .train/judge.best.json .train/berth.best.json --version 3
    nice node tools/eval.ts --trips 120 --split                             # old against new on runs never used in practice

### Whole trips

To see how she does on whole trips, in every place, boat, pace, weather and light:

    nice node tools/roadtest.ts --trips 64 --pictures --out .train/before.json --list all   # steering by the camera pictures, with a line for each bad moment
    nice node tools/roadtest.ts --trips 64 --pictures --against .train/before.json --split  # the same trips again after a change
    nice node tools/lookout.ts --runs 160 --list                                            # practice runs, told where everyone is against finding them in the pictures

`--set 2` gives trips that nothing was tuned on. Computers steer by the pictures and phones do not, so check both. `node tools/train.ts --heads pace` practises only corner speed, braking, look-ahead and steering, and `--pictures 0.4` has her find everyone in the pictures in four runs of ten.

### Covered marina checks

Run `node tools/eval.ts --harbors --soak 4` for 40 round trips. Each hull leaves Battery Slip in Empire Harbor and Pepperwood in Foghorn Bay, reaches a holding point 220 metres out, then docks again. The Hurry profile has the Mk II patrol radar installed. Each run checks that the patrol speed cap engages and releases, the hull clears both posts in each direction, the boat returns to its berth below one knot, and no contact or grounding occurs. The same checks run in `SOAK=4 npm test`.

### Longer training runs

From the project root, run one trainer at a time.

    nice -n 15 node tools/endurance.ts --target 250000 --workers 4 --batch 64

The target includes prior practice. Each batch finishes before stopping, so the total may slightly exceed the target. Ctrl+C finishes the current batch. Run the same command to resume. Each worker holds all playable maps in memory. Reduce the worker count on smaller machines.

The versioned directory under `.train` contains an atomic `state.json` and an append-only `progress.jsonl`. The ledger counts simulated alternatives actually run, including rejected rounds. `scenarios` counts the starting situations, including hard cases revisited. `modelTrips` is the practice count at the last accepted checkpoint. The in-game counter changes with the shipped model or local practice.

The trainer writes a candidate only after a lower held-out decision cost, a win on fixed runs, and a win on fresh runs whose 95% margin excludes zero. Both comparisons reject any new safety event or failed arrival. The trainer never overwrites the game. Compare a candidate against the current release, run the extended tours and ship only after review.

For an endurance checkpoint, use `node tools/eval.ts --candidate FILE --set 3`. This compares the complete candidate against the shipped driver, including docking, and exits unsuccessfully on a new safety event or a non-improving average. Once validated, `node tools/train.ts --ship --candidate FILE --version 4` preserves all heads and the recorded practice count. Increment the version on subsequent releases.

To compare releases, run the same scenario generator and settings with each driver. Save the baseline with `node tools/eval.ts --arms new --sail 64 --berth 16 --out /tmp/baseline.json`. Rerun with `--against /tmp/baseline.json` in place of `--out`. A new safety event or a mean cost that fails to improve gives a nonzero exit code. Use a fresh `--set` for validation after tuning.

To reuse earlier training examples, add `--replay .train/judge.lessons.json` to a later `--lessons` run. The saved lessons exclude validation cases. The offline tools use every playable map. The background worker loads two maps per session and rotates the pair as practice accumulates.

The judge combines a linear score with a two-layer residual network. Practice replays difficult scenarios and rejects a challenger that adds a collision, grounding, takeover, near miss or failed arrival on any paired check. Shipping a different model version resets locally learned weights.

For debugging, inspect `window.game.sim.ap.clips` after taking the helm during learned cruising. Each of the last eight disengagements holds up to 40 decisions in memory. To compare an alternate judge, assign a `Brain` to `sim.ap.shadow` and inspect `sim.ap.lastFrame`. Shadow mode scores the same clear choices without steering. Set it to `null` to stop.
