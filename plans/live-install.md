# Live Burn install

Finish the native app, install it on PATH, then test and open the user guide.
Keep the live database read-only. Preserve the existing seven local commits,
toolchain edits, screenshot and harness. No preview alias. Roll back by removing
the newly installed executable. Follow burn.md contracts, parallelizing independent
work in isolated worktrees per AGENTS.md. Use the active checkout's 0.0.25 pin.

| Owner | Files | Check |
| --- | --- | --- |
| database | app/db, app/cache | golden usage and cache tests |
| sources | app/paths, app/snapshot, core/claude, app/claude_cache | isolated fixture and error tests |
| terminal | app/term, app/paint, app/watch, core/tween | sizing, repaint, interrupt and easing |
| integration | app/args, app/main, scripts/build, guides | CLI parity and installed smoke |

- [x] Inspect existing stubs and install status. No burn on PATH.
- [x] Run failing tests, implement each group, review and integrate.
- [x] Run blood test core app golden, scripts/build, scripts/burn-bench, compare live reads.
- [x] Verify burn --once --plain --wide and open the Markdown guide with F8.

## Review and verification

- The initial main stub exited 0 with empty output. The parser tests hit
  the unported trap. The installed build now passes all 19 CLI recordings
  in `scripts/test-cli`, with no writes in fixed-time cases.
- A clean check using the previous 0.0.22 workspace failed to resolve
  `std.sys.Threads`. The active 0.0.25 workspace passed
  `blood check core app golden` and all 168 tests.
- `scripts/build --install` built the native executable. Its dynamic dependencies
  include libc and libm, with no SQLite library. The installed binary matches
  the build byte for byte. Live quota populated schema 3 with six lanes.
- With a shared quota payload and clock, installed Burn and quotarev printed
  identical wide plain tables against the same read-only database.
- The PTY test verifies a cached first table, repeated updates, a single extra
  clear after resize, matched synchronized updates, restored cursor and exit 130.
- F8 opened the Markdown viewer. Chrome showed the guide at the tailnet URL.
- Lint still flags the tested direct loaders and callback loop that the cached
  worker path bypasses. Keep those contracts for parity tests.
- `scripts/burn-bench --plain` exited 0 with 20 pairs at load 8.74.
  Warm JSON 69.4 vs 117.4 ms, cold JSON 911.8 vs 1512.8 ms, first table
  45.5 vs 1065.3 ms and warm wide 59.7 vs 111.5 ms. The 45-second run
  recorded 46 frames, one clear, and 15,255 vs 252,323 terminal bytes.
  The absolute low-load budgets did not apply.
