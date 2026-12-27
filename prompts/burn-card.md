Do card {{CARD}} from plans/burn.md, and nothing else.

1. In the plan, read: all of Design (it includes the porting rules and contract), the "Worker cards" rules and the row for {{CARD}}.
   Then read core/types.blood, your stub file, and the Rust source and test files the row names, under
   /home/kevin/coding/quotarev (read only).
2. Work only in your current folder, a Git worktree. Run `pwd` first. Edit only the card's file and its
   sibling _tests.blood. Signatures are fixed; add only the `needs` and `fails` the compiler asks for. If a
   signature cannot work, stop and report why.
3. Blood is newer than your training. Do not guess syntax or APIs. Use `blood guide TOPIC`,
   `blood map --sig 'NAME.*'`, or grep in .ref/blood and pkg. Those are v0.0.22; other checkouts are newer
   and have functions that do not exist here.
4. Write the tests first, using the Rust test names. A golden test loops over its cases, asserts the case
   count from the plan, and names the failing case id. Run them and confirm they fail because of the stub.
   Then write the least code that passes.
5. Run the card's done-check. Never weaken, skip or delete a test, and never edit tests/golden or pkg.
   After three failed attempts at one step, stop and report.
6. Commit only your two files, with the card's commit subject. Do not push, fetch, rebase or merge. This
   overrides any general instruction to push.

Safety: tests write only in std.r#test.TempDir and read only tests/golden. Never open
~/.local/share/opencode, ~/.claude, ~/.codex or ~/.cache. No network. Install nothing.

Report: status (done or blocked), files changed, each command with its exit code, the PASS line, risks, and
questions if blocked.
