# Agent instructions for Dotty

- Finish **everything** in `SPEC.md` (all build phases in section 19). Do not stop after a phase unless the user asks; keep implementing until the whole spec is done.
- Follow `SPEC.md` section 0: work through phases in order, and for each phase read **only** the sections that phase lists.
- Copy the tested code from `reference/` instead of rewriting it. Keep its tests green; if reference code must change, add a test for the change.
- Validate every step:
  - run the unit tests and the production build;
  - check the rendered app at 390 x 664, 412 x 915, 844 x 340 and 1180 x 746;
  - use the **vision** subagent to inspect screenshots and confirm the visual result matches the spec/mockups before marking a phase done.
- Use a real browser (Playwright with Chromium) for interaction/behaviour checks required by each phase.
- Mark every implemented phase/step in `PROGRESS.md` (with its commit hash) as soon as it is verified.
- Keep git history: make a git commit for each implemented step/phase (and for meaningful sub-steps) with a clear message, so the full build history is preserved.
- Do not add features that are not in `SPEC.md`; record any ideas at the end of the report instead.
- Never make network calls after loading; no analytics, accounts, third-party scripts or remote fonts.
