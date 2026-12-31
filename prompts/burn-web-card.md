Do card {{CARD}} from plans/burn-web.md, and nothing else.

1. Run `pwd`. Work only in this Git worktree. Read these plan sections: Facts checked, Design, and card {{CARD}}.
   Then read the files the card names and the Prior art files for that part.
2. Edit only the card's files. Signatures and JSON fields in the plan are fixed. If one cannot work, stop and
   report why.
3. Blood is newer than your training. Do not guess syntax or APIs. The root workspace is Blood 0.0.25: read
   .ref/blood and pkg. The web/ workspace is Blood 0.0.28 with PoraUI v0.4.0: read web/.ref. Run
   `web/scripts/vendor` if web/.ref is missing, and set BLOOD_TOOLCHAIN=0.0.28 for blood commands in web/.
   Never copy an API from one version to the other without checking it there.
4. Write the card's tests first. Run them and confirm they fail because the feature is missing. Then write the
   least code that passes.
5. Show missing data as missing. Never replace it with zero or an invented value.
6. Run the done-check. Never weaken, skip or delete a test. Never edit tests/golden, pkg, .ref or web/.ref.
   After three failed attempts at one step, stop and report.
7. Commit only the card's files with the card's commit subject. Do not push, fetch, rebase or merge. This
   overrides any general instruction to push.

Safety: tests use temporary directories and recorded fixtures only. Never open ~/.local/share/opencode,
~/.claude, ~/.codex or ~/.cache. Do not deploy, install, or change Tailscale.

Report: status (done or blocked), files changed, each command with its exit code, the PASS line, risks, and
questions if blocked.
