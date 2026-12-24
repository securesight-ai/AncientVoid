## Learning loop

This project keeps what it learns in four places. That way nothing is tried twice, and nothing that works is changed without a reason.

| Place | Question | When to write |
|---|---|---|
| `PROGRESS.md` (or `docs/PROGRESS.md`) | Where are we now? | at the end of the work. One page, overwrite it |
| `sim/` | What has been tried? | before and after every test. Delete nothing |
| `docs/adr/` | Which decision applies? | when an adopted result must hold for future work |
| `.agents/skills/` | How is it done? | when adopted steps will be needed again |

This section is complete: you do not need to open `sim/RULE.md` (the same text) or read the script `sim/sim_index.py`.

**When:** whenever something is to be improved, measured or debugged. Not for small things such as typos, renames or plain documentation.

**Steps:**
1. **Look it up:** read `PROGRESS.md` and `sim/INDEX.md` first, then only the matching problem files, ADRs and skills. Do this again whenever the model, tool or data changes, and check
   whether earlier results still apply. Repeat a failed attempt or go against an ADR only for a new reason, and state that reason.
2. **Open a problem** if none matches: `python sim/sim_index.py --new "Problem with its suspected cause" --area X`. Fill in the suspected cause in the new file.
3. **Write down the expectation before testing.** It follows from the hypothesis: "If X is the cause, change Y should lead to Z." Z must be checkable, ideally a number, for
   example "at most 11 errors, currently 22". Without any basis, write "unknown, first measurement" instead of guessing. Do not change it afterwards.
4. **Test,** then record the result and the decision. Failures too.
5. **Keep what was adopted.** Ask both questions; for a small fix the answer is usually no:
   - Does it set a rule for future work, such as an architecture, tool, model or limit? Then `python sim/sim_index.py --adr "The decision" --from P0001`.
   - Will the same steps be needed again, for example "when the next file arrives, do this"? Then `python sim/sim_index.py --skill "what it does" --from P0001`. Steps belong in a skill, not in
     `PROGRESS.md` or only in your answer. If a skill for this exists, improve that one instead.
   - The command links the new file and the problem file to each other. Replace every TODO in the new file.
6. **Finish:** update `status` (open, solved or superseded) and `updated` in the problem file, rebuild the index with `python sim/sim_index.py` (never edit `INDEX.md` by hand) and overwrite `PROGRESS.md`: where things
   stand, what comes next, with the problem number.

**Every attempt has these fields:**
```
- V1 2026-12-22
  - **Context:** model, tool, data
  - **Change:** what exactly
  - **Why:** the reason for trying
  - **Hypothesis:** the cause this test checks
  - **Expected (before the test):** a checkable outcome, ideally a number
  - **Result:** only after the test
  - **Decision:** adopted, rejected or open
  - **Evidence:** file, commit or measurement
```

If a problem turns out to be the wrong question, set `status: superseded` and put the new number in `superseded_by`. If a decision no longer applies, write a new ADR and set the old one to
"superseded by" with its number.

**Precedence:** if a task forbids reading other files, for example in a blinded evaluation, neither read nor write any of these places.
