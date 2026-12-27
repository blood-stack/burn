# burn: Blood rewrite of quotarev

Status: approved 2026-12-26. `bootstrap`, `sqlite-gate` and `stubs` are done; `width` and stage 2 are merged. Stage 1 state and all 952 rendered frames match. Next: `context` (stage 3).

## Context

`quotarev` (Rust) ports the Python `ai-pace` quota dashboard. Kevin wants the same read path in Blood,
named `burn`, in the house style of `~/coding/blood`. The pasted draft was a good base, but some of its
facts were wrong on this machine and would have been copied into every card. This plan corrects them,
splits the oversized cards for `opendesign/deepseek-v4.1-flash-eco` workers, and puts the riskiest
dependency (`pkg/bsqlite` on the real database) first.

Kevin's added requirements: keep the cache warm, no flash when the dashboard updates, smooth transitions, and
performance at least equal to `quotarev`.

Outcome: `~/.local/bin/burn` gives the same output as `quotarev` for every read-only mode, passes the
golden cases, and never writes outside `~/.cache/burn`.

## Corrections to the draft (measured 2026-12-26)

| Draft says | Measured | Change |
|---|---|---|
| `opencode.db` is ~525 MB | 993 MB; 72,971 rows, all inside 32 days, 122 MB of `data` | The gate uses these sizes |
| Defer `usage-cache.bin` until a budget misses | `usage-cache.json` is 34.8 MB, `.bin` is 11 MB; Rust needed the mirror | One binary cache only, no JSON cache |
| `render_tests 952`, `types_tests 28` | `scripts/check` counts `test` blocks (`passed=N`), not golden cases | `MIN` counts blocks; golden tests also assert the case count |
| A2 measures a removed usage cache | `quotarev-bench` uses `--setup` plus 1 warmup, so it times a warm cache | Use `--prepare`; the 44/56 ms figures are not cold times |
| Catalog is cache-only | With no cache, the guard returns `enabled: true`, `probe-failed`, "assuming free" on every run | Fetch with a `curl` subprocess, 8 s timeout, 6 h cache; still no Blood TLS |
| Oracle hash is `774b33f5…` | `executable_ai-pace` is now `b70ac782…` (commit `a107e8b7`) | Only a comment and write-path functions changed, so the read goldens stay valid. Do not regenerate |
| `pkg/bsqlite` has no busy timeout | `Database.set_busy_timeout` exists at v0.0.22 | Use it, 2 s |
| Handwritten ordered JSON emitter | `std.json.Value` keeps member order and exact number text | Use `std.json.object()` |
| Embed `width_table.bin` | No file embedding found in Blood | Generate a Blood range table: 533 runs, 269 of them not width 1 |
| `blood pkg add` + `lock` | House rule is `scripts/vendor` at a pinned tag | Use `scripts/vendor` |
| `history.rs` may be on the read path | Its only callers are `main.rs:135,144,154`, all write/history flags | Cut the whole file |
| 1,032 read cases | `history-empty` tests a cut flag | 1,031 cases: 28 state, 952 render, 30 usage, 2 watch, 19 CLI |
| `render` is one card | 1,608 + 1,438 Rust lines, plus 414 for the bench block | Seven cards |

## Decisions

| Question | Answer |
|---|---|
| Toolchain | `0.0.22`. It is installed in `~/.blood/toolchains/v0.0.22`; scripts export `BLOOD_TOOLCHAIN`. No bump |
| Packages | `core/` = `burncore`, `app/` = `burn`, `golden/` = `burngolden` (test-only helpers), `pkg/bsqlite`, `pkg/time` |
| C code | None. Lock, `TIOCGWINSZ`, `SIGINT`, timed subprocess and atomic rename all exist in std at v0.0.22 |
| State directory | `~/.cache/burn` only |
| Kept flags | `--json --context --for --model --command --model-bench --kimi-bench --plain --details --once --watch --mobile --wide --debug --at --quiet --help --version` |
| `--width` | Not added. The draft listed it, but neither `quotarev` nor `ai-pace` has it; `COLUMNS` already overrides width |
| Cut | `--apply --yes --revert --history --export-history --route-opencode --sync-if-due`, live reload. Each exits 2 as an unknown flag |
| Program name in output | `burn`. CLI golden tests replace `ai-pace:` and the usage block before comparing; all other bytes must match |
| Worker model | `opendesign/deepseek-v4.1-flash-eco`, one at a time (`orch-eco 1`) |
| GitHub repo, push, install | **Ask user** before each. `Kevin-Mok/burn` returned 404, so the name looks free |

## Prior art

| Source | Reuse | Licence |
|---|---|---|
| `~/coding/quotarev` @ `09965fd` (read-only) | Behaviour, test names, `tests/golden/` | MIT |
| `~/coding/blood/bond/scripts/{check,cc,card,merge-card}` and `prompts/bond-card.md` | Copy, rename `bond` to `burn` | Kevin's |
| `blood-code` tag `v0.0.22`: `pkg/bsqlite`, `pkg/time` | Vendored unchanged | MIT |

## Design

```text
quota-axi (30 s)   curl catalog (6 h)   opencode.db        ~/.claude/projects
      |                  |                  | app/db            | app/claude_cache
      v                  v                  v                   v
quota-snapshot.json  free-flash.json   usage-cache.bin   claude-usage-cache.json
      +------------------+--------+---------+-------------------+
                                  v
                     burncore: build -> State -> render / JSON / context
```

- `core/` has no `needs` in non-test code. All files, clocks, processes and SQLite are in `app/`.
- `usage-cache.bin`: magic `BURNUC01`, schema, database path, the three timestamps, a table of distinct
  model strings, one byte arena for ids, `finish` and `error`, then fixed-width row records holding arena
  offsets, and the Kimi map. Decoding makes no per-row string. Any short read, bad magic, wrong schema,
  out-of-range offset or other database path means a full rebuild.
- Cache timing is unchanged: 32-day window, 15-minute look-back, 15 s reconcile, 24 h Kimi recount.
- Lock: `std.os.lock_file` (non-blocking) on `usage-cache.lock`, retried every 20 ms for 2 s, then
  continue without the lock as Rust does.
- SQLite reads use `prepare` + `step`, never `query_params`, because `RowSet` would hold 122 MB.
- No SQL `ORDER BY`: it fails with `ResourceLimit` on the full read. Sort parsed rows by creation time instead,
  keeping database order for equal times. Retry the whole read on `Busy` for up to 2 s. Load `usage-cache.bin`
  through `Fs.mmap_ro_os`. Reasons and working code: `docs/sqlite-gate.md`, `gate/main.blood`.
- `routing-state.json` and `context.md` are written by the refresher once per new reading, not per frame.
- The refresher and the frame loop share a `std.sync.Channel`; `SIGINT` arrives through
  `std.sys.Signals.open` / `wait`, which also serves as the frame sleep.

### Warm cache

`quotarev --watch` calls `refresh_all` every tick, which reads the cache file from disk each second. Each 15 s
reconcile marks it dirty and rewrites both files (34.8 MB + 11 MB). `burn --watch` instead:

- loads `usage-cache.bin` once, then keeps the rows in memory and applies only SQLite deltas;
- writes the file at most every 60 s when changed, and once on exit;
- fetches quota every 30 s in the background, so a frame never waits for the network, SQLite or a file write.

One-shot commands use the same file. After idle time they read only rows past the watermark, so the cache
stays warm without a daemon. No background service is added.

### Stable repaint

Cause in `quotarev`: `src/watch.rs` writes and flushes `ESC[H ESC[2J` (clear screen), then writes the frame
separately, every second. The terminal can draw the blank screen in between. It also leaves the cursor visible.

- `app/paint.blood` keeps the previous painted lines. Each frame it emits only changed lines, each as
  `ESC[row;1H` + line + `ESC[K`. No changed lines means no output.
- One frame is one `write`, wrapped in `ESC[?2026h` ... `ESC[?2026l` (synchronized update). Terminals without
  that mode ignore it and still see no clear.
- `ESC[2J` is sent only on the first frame and after a resize, inside the same write.
- The cursor is hidden on entry and restored on exit, error and `SIGINT`.
- With a cached snapshot, the first frame is the real table. `Loading…` shows only when no snapshot exists.
- A failed refresh keeps the last good table and shows the error on the last row, not in place of the table.
- Column widths in watch mode may grow but not shrink until a resize. `render_wide` takes `min_widths`; an
  empty list gives the exact golden output.
- `pkg/terminal` is not used: it adds `ansi` and `ui.tokens` for what a line diff does here.

### Smooth transitions

- When a new reading changes a lane's percentages or pace, those numbers ease from old to new over 300 ms at
  30 frames per second (`core/tween.blood`: `mix(old: State, new: State, t: f64) -> State`).
- Only numeric lane and window fields move. Row order, labels, warnings and reset times switch once, at the start.
- If a step takes over 33 ms, the remaining steps are skipped and the final frame is drawn.
- Off for `--plain`, `NO_COLOR`, `--at`, `--once` and non-terminal output. JSON, context and state files always
  hold real values, never eased ones.

### Porting rules (every card)

1. Python `round(x, n)` is `std.text.fmt_f64_fixed_ties_even(x, n)` parsed back. `fmt_f64_fixed` rounds
   half **away from zero** and is wrong here.
2. Python `//` and `%` floor. Use `core/pynum.blood`; never bare `/` or `%` on values that can be negative.
3. The seven `LIKE` flags are ASCII-lowercase substring tests on the raw `data` text:
   `free usage limit`, `freelimit`, `freeusagelimit`, `kimi-k3.1-pro`, `deepseek-v4.1-flash`,
   `opendesign`, `deepseek-v4.1-flash-free`.
4. Where Python emits `null` and a helper returns `""`, `State` holds `null`.
5. A row without a `tokens` object is kept with `tokens_present = false`.
6. Toronto time comes from `time.TimeZone`, loaded once in `app/` and passed into `core/`.

### Contract

- Same function names and argument order as the Rust file named in the card. Type mapping: `&str` to
  `str`, `&Value` to `std.json.Value`, `Vec`/`Option` unchanged, `Result<T, String>` to
  `fails { BurnError }`, `DateTime<Tz>` to `time.TimeZone` plus unix seconds.
- The committed stubs are the contract, including where they differ from Rust. Delete `unported()` calls from your
  file only. What changed on purpose:
  - Usage rows are plain data in `UsageRows`; ids, `finish` and `error` are `Span`s into one byte arena, and
    `model` indexes a table. The binary cache can then load without a string per row.
  - `core/quota.blood` does no I/O. `app/` asks `catalog_due`, fetches if told to, and passes the text in.
    `app/db.blood` holds `detect_free_quota` and every function that took a `Path`.
  - Model ids and `OPENDESIGN_POOL_7D_USD` are constants in `core/types.blood`, once.
  - Formatters that Rust repeats in `render/` and `mobile/` exist once, in `pace`, `text`, `style` or `rows`.
- `burngolden`: `lines(name: str) -> Vec<std.json.Value>` and
  `json_diff(got, want) -> Option<str>`, which returns the JSON pointer of the first difference.
  Numbers match within `1e-9 * max(1, |want|)`; objects compare by key set; arrays by index.
- Environment seams: `BURN_HOME`, `BURN_STATE_DIR`, `BURN_OPENCODE_DB`, `BURN_CLAUDE_PROJECTS`,
  `BURN_CODEX_CONFIG`, `BURN_OPENCODE_BIN`, `BURN_QUOTA_BIN`, `BURN_QUOTA_FILE`, `BURN_LC`. Fallbacks as
  in `src/paths.rs`, including the three `AI_PACE_*` aliases. `AI_PACE_FREE_FLASH` keeps its meaning.
- Exit codes: 0 success, 1 fetch or write failure, 2 usage error, 130 `SIGINT` in watch.

## Orchestrator cards (run in order, not delegated)

**`bootstrap`**
- [x] `git init`; commit this plan and the prompt first: `docs(plan): add burn`.
- [x] Run `bash ~/.agents/skills/blood-rewrite/scripts/bootstrap burn` as a dry run, then apply it.
- [x] `scripts/vendor`: `git archive v0.0.22 pkg/bsqlite pkg/time` from `${BLOOD_SRC:-~/coding/blood/blood-code}`
      into git-ignored `pkg/`, writes `pkg/.version`. Also extract `std` and `docs` to git-ignored
      `.ref/blood`, so workers read v0.0.22 and not `main`.
- [x] Copy `tests/golden/` without `gen*.py`, `__pycache__` and `write_cases.jsonl`. Verify with `sha256sum`.
- [x] Save the draft README from Kevin's prompt as `docs/readme-draft.md`.
- Done: `blood check core app golden` exits 0. Commit: `build: scaffold burn workspace`.

**`sqlite-gate`** (the falsifier; nothing else starts until it passes)
- [x] `sqlite3 -readonly <live db> ".backup <copy>"` into `~/.cache/burn-gate/` (directory mode 0700, about
      1 GB, private data). Delete the copy after the gate. Never point the probe at the live file.
- [x] `scripts/gate` builds a probe and prints one PASS/FAIL line per check:

| Check | Pass |
|---|---|
| Row count and per-row `id`, `length(data)` against `sqlite3`, 32-day scan | identical |
| Same comparison for the look-back and `time_updated` queries | identical |
| `LIKE '%kimi-k3.1-pro%'` row count | equals `sqlite3` (284 on the live file today) |
| Open + 15-minute look-back query, p50 of 10 | ≤ 15 ms |
| Full 32-day read with flags, p50 of 3 | ≤ 1.5 s |
| 4 readers for 20 s while Python commits to the copy in WAL mode | no wrong count; every `Busy` recovers within 2 s of retries |
| Decode a synthetic 73,000-row `usage-cache.bin`, median CPU time of 10 | ≤ 25 ms |

- Reference: the `sqlite3` CLI took 0.25 s for the 32-day scan and under 10 ms for the look-back at load 50.
- On any FAIL: stop and **ask user** to choose between a `native/` package on system SQLite and stopping
  the rewrite. Record results in `docs/sqlite-gate.md`. Commit: `test: gate bsqlite on a database copy`.

**`stubs`**
- [x] `core/types.blood` from `src/types.rs`, all signatures as stubs, `golden/golden.blood`, `core/pynum.blood`.
- Done: `scripts/check core/types.blood 2` (names from `tests/types_roundtrip.rs`), `scripts/check golden/golden.blood 4`,
  `scripts/check core/pynum.blood 4` (ties, negative floor, negative modulo, float `fmod`).
  Commit: `feat: add types, numeric helpers and stubs`.

## Worker cards

Each card owns `FILE.blood` and `FILE_tests.blood`, nothing else. Done-check is `scripts/check FILE MIN`,
expected last line `PASS FILE N tests` with N ≥ MIN. RED is the named test failing on the stub.
Launch: `scripts/card CARD`. Rust paths are under `/home/kevin/coding/quotarev`.

| Card | File | Rust source | Tests to port or write | MIN | Needs |
|---|---|---|---|---|---|
| **`width`** | `core/width.blood` | `src/width.rs` | 5 in `tests/width.rs`; the range table is a constant in this file, checked against all 196,608 bytes | 5 | stubs |
| **`pace`** | `core/pace.blood` | `src/pace.rs` | 2 in `tests/golden_pace.rs`; one each for the 2026-03-08 and 2026-11-01 DST cases | 4 | stubs |
| **`usage`** | `core/usage.blood` | `src/usage.rs`, all but `query_rows`/`read_rows` and the `Path` loaders | row parsing, each `LIKE` flag, tokenless row, malformed JSON row | 6 | stubs |
| **`claude-parse`** | `core/claude.blood` | parsing half of `src/claude.rs` | 3 unit tests in that file | 3 | stubs |
| **`text`** | `core/text.blood` | `src/render/text.rs`; replaces the copies of `abbrev_ds` in `context.rs` and `mobile/mod.rs` | `abbrev_ds_maps_every_python_spelling`, one per remaining function | 3 | stubs |
| **`style`** | `core/style.blood` | `src/render/style.rs` | colour ramp ends, plain mode, `paint_background_line` padding | 3 | width |
| **`wrap`** | `core/wrap.blood` | `src/mobile/wrap.rs` | long token, indent, wide glyph, empty text | 4 | width |
| **`args`** | `app/args.blood` | `src/args.rs` | 12 in `tests/args.rs`, plus "cut flags exit 2" | 13 | stubs |
| **`paths`** | `app/paths.blood` | `src/paths.rs` | 3 in `tests/paths.rs` | 3 | stubs |
| **`term`** | `app/term.blood` | `src/term.rs` | 5 in `tests/term.rs` | 5 | stubs |
| **`quota`** | `core/quota.blood` | `src/quota.rs`; the fetcher is a parameter | 4 in `tests/golden_quota.rs`, "probe failure with no cache assumes free" | 5 | pace, usage |
| **`context`** | `core/context.blood` | `src/context.rs` | first 2 in `tests/golden_context.rs` | 2 | pace, text |
| **`bench`** | `core/bench.blood` | `src/bench/mod.rs` | `kimi_bench` equals all 28 states | 1 | usage |
| **`bench-render`** | `core/bench_render.blood` | `src/bench/render.rs` | the `model-bench` CLI case text, colour and plain | 2 | style, text |
| **`rows`** | `core/rows.blood` | `src/render/rows.rs`; call `pace` instead of its duplicate formatters | one per public function with a branch | 6 | pace, text |
| **`db`** | `app/db.blood` | `query_rows` and `Path` loaders in `src/usage.rs` | 2 in `tests/golden_usage.rs` (28 database cases) | 2 | usage, quota |
| **`claude-cache`** | `app/claude_cache.blood` | cache half of `src/claude.rs` | 5 in `tests/claude_cache.rs`, plus 2 Claude usage cases | 6 | claude-parse, paths |
| **`snapshot`** | `app/snapshot.blood` | `src/snapshot.rs`, plus the `curl` fetcher | 9 in `tests/snapshot.rs`, "catalog fetch times out" with a fake `curl` | 10 | paths |
| **`build`** | `core/build.blood` | `src/build.rs` | all 28 states with `json_diff` | 1 | quota, bench |
| **`wide`** | `core/render.blood` | `src/render/mod.rs` | 896 `wide` and `render` cases, byte for byte, with empty `min_widths`; widths never shrink with it set | 3 | rows, style, bench-render, cards |
| **`cards`** | `core/mobile.blood` | `src/mobile/{mod,cards}.rs` | 56 `mobile` cases, byte for byte | 1 | rows, wrap, bench-render |
| **`cache`** | `app/cache.blood` | `src/cache.rs`, with the binary format and in-memory mode above | first 10 in `tests/cache.rs`; "truncated cache is rebuilt"; "watch refresh does not reread the file"; "writes are at least 60 s apart" | 13 | db, paths |
| **`paint`** | `app/paint.blood` | none; write from "Stable repaint" | same frame writes 0 bytes; one changed line writes only that line; clear only on first frame and resize; one write per frame; shorter frame erases old lines; cursor restored | 6 | style, term |
| **`tween`** | `core/tween.blood` | none; write from "Smooth transitions" | `t=0` is old numbers, `t=1` equals new exactly, halfway value, added or removed lane, labels switch at start | 5 | stubs |
| **`watch`** | `app/watch.blood` | `src/watch.rs` | first 7 in `tests/watch.rs`, with the clear-screen and error-frame expectations changed to "Stable repaint"; 2 golden watch cases as final screen text; no `Loading` frame when a snapshot exists; failed refresh keeps the table | 10 | snapshot, paint, tween |
| **`dumps`** | `core/dumps.blood` | `python_state_value`, `python_json_dumps` in `src/main.rs` | key order and bytes of the `json` CLI case; `1e-05` and `1e16` forms | 3 | build |
| **`main`** | `app/main.blood` | rest of `src/main.rs`, without cut modes | 19 CLI cases against the built binary; `--at` writes no state | 3 | all above |

Commit subject for every card: `feat(<card>): port <Rust file>`.

Extra rules by card:
- `cards`: `mobile/{mod,cards}.rs` is 1,232 lines. If the Blood file passes 1,000 lines, stop and report; the
  orchestrator splits it.
- `snapshot`: the command is `curl -fsS --max-time 8 -H 'Accept: application/json' https://opencode.ai/zen/v1/models`,
  run off the frame path. Tests put a fake `curl` first on `PATH`; no test uses the network.
- `main`: `routing-state.json` and `context.md` go to `BURN_STATE_DIR` only.

Shards: branch `burn-<card>`, worktree `.worktrees/burn-<card>` (made by `scripts/card`). A card starts when
everything in "Needs" is merged. `scripts/merge-card` reruns the done-check; the orchestrator reads each diff.
Two failed attempts on one card: the orchestrator takes it over.

### Schedule: one worker (`orch-eco 1`)

One card runs at a time, each in a fresh `scripts/card` process. The next starts only after the previous one is
merged. The order meets every "Needs" and puts the two largest ports (`build`, `cards`) early.

| Stage | Cards, in order | Proves |
|---|---|---|
| 1. State | `pace`, `usage`, `quota`, `bench`, `build` | All 28 Python states match |
| 2. Screens | `text`, `style`, `wrap`, `rows`, `bench-render`, `cards`, `wide` | All 952 rendered frames match byte for byte |
| 3. Output | `context`, `dumps`, `tween` | Agent text and JSON match; easing works |
| 4. Data | `args`, `paths`, `term`, `db`, `claude-parse`, `claude-cache`, `cache`, `snapshot` | Real files and database, warm cache |
| 5. App | `paint`, `watch`, `main` | 19 CLI cases, no flash |

- [x] `width` (`167d9a1`)
- [x] Stage 1 — all 28 golden states match (`pace`, `usage`, `quota`, `bench`, `build`)
- [x] Stage 2 — all 952 rendered frames match (`text`, `style`, `wrap`, `rows`, `bench-render`, `cards`, `wide`)
- [ ] Stage 3
- [ ] Stage 4
- [ ] Stage 5

For each card, the orchestrator:
1. runs `scripts/card CARD` in the background;
2. reads the whole diff against the Rust source, looking for weakened tests and missing case counts;
3. runs `scripts/merge-card CARD FILE MIN`, which repeats the done-check and then the full tests on `main`;
4. on failure, retries once with `scripts/card CARD --retry-note "TEXT"`; after a second failure, takes the card over
   while no worker is running.

While a worker runs, the orchestrator writes only `scripts/burn-bench` and the README, never a card's file.
At the end of each stage it ticks the box above and reports. Three cards failing for the same reason stops the run.

## Closing cards (orchestrator)

**`burn-bench`**: `scripts/burn-bench [--runs N]`, using `hyperfine --warmup 1`. State is a temp directory for both
binaries (`BURN_STATE_DIR`, `QUOTAREV_STATE_DIR`), with a fixed quota file. It opens the live database read-only,
as `quotarev` does, and only runs after the gate has passed.

Runs alternate `burn` and `quotarev`, 20 pairs. The rule is "at least equal": median `burn` ≤ median `quotarev`,
with 5% allowed for noise, for both wall time and CPU time (user + system).

| ID | Measures | Pass |
|---|---|---|
| A1 | `--json`, warm | ≤ `quotarev`; p50 ≤ 60 ms when load ≤ 6 |
| A2 | `--json`, cache removed before **every** run (`--prepare`) | ≤ `quotarev` |
| A3 | First real table in `--watch`, warm caches | ≤ `quotarev` (its loading frame does not count) |
| A4 | `--once --plain --wide`, warm | ≤ `quotarev`; p50 ≤ 50 ms when load ≤ 6 |
| A5 | 45 s of `--watch 1` in a PTY: CPU time, bytes sent to the terminal, bytes written to disk | each below `quotarev` |
| A6 | Same PTY recording | `ESC[2J` appears once; every frame has the synchronized-update pair |

Load was 50 to 57 on 12 cores while planning, and one `quotarev` frame took 124 to 735 ms. Absolute budgets are
therefore reported but not judged above load 6; the paired comparison always is. A failed row blocks release:
run `blood profile`, fix it, and rerun. If it still fails, report the numbers and **ask user**.

**`readme`**: start from `docs/readme-draft.md`. Keep the voice and taglines. Fix these lines:
- "tiny incremental caches" is false (11 MB); say "incremental caches".
- Remove the A2 `quotarev` and Python figures (not cold runs) and label A3 as the loading frame.
- Replace the catalog limitation with "needs `curl` for the free-model catalog".
- Fix the `git clone` line, which contains Markdown link syntax, and the `\![` image escape.
- Fill `burn` numbers only from `burn-bench` output. Add the house tech-stack table with evidence paths.

## Final verification

- [ ] `scripts/vendor && blood check core app golden && blood lint core app golden && blood test core app golden`
- [ ] `scripts/build` prints the binary path; `ldd` on it shows no SQLite.
- [ ] `scripts/burn-bench` exits 0, so `burn` is at least equal to `quotarev` on every row.
- [ ] `diff <(burn --at 2026-12-26T19:00:00 --plain --once --wide) <(quotarev --at 2026-12-26T19:00:00 --plain --once --wide)`
      is empty when both use one `*_QUOTA_FILE` and the same `free-flash.json`.
- [ ] Kevin runs `burn` beside `quotarev` for two quota refreshes: no flash, columns hold still, numbers ease.
      It ticks each second, switches to cards when narrow, and Ctrl-C
      restores the screen with exit 130.
- [ ] No test or card command names `~/.cache/quotarev`, `~/.cache/ai-pace` or the live database.
      Do not check their mtimes: both tools are running and update them constantly.

## Risks and rollback

- Matching Rust with bundled C SQLite is not proven. `sqlite-gate` gives the first evidence, before any port work.
- `bsqlite` is pre-alpha and reads a database that OpenCode writes. The gate covers a copy; the first live
  read happens only after it passes. Readers take shared locks, and long reads can delay WAL checkpoints.
- Blood pre-alpha compile errors may cost worker attempts. The `stubs` card limits this to one file at a time.
- `quotarev` may change during the port. The source is frozen at `09965fd`.
- Rollback: delete `~/.local/bin/burn` and `~/.cache/burn`. `quotarev` and `ai-pace` are never changed.

## Worker prompt (saved as `prompts/burn-card.md`)

- **Target**: `opendesign/deepseek-v4.1-flash-eco` through `scripts/card CARD`; the only variable is `{{CARD}}`.
  Expert gap: port the tests before the code. Raw material: the Rust source and golden files. Method: RED,
  then GREEN. Outside judge: `scripts/check` and the Python-recorded goldens.
- **Success criteria and external context**: the card's done-check and its files.

See `prompts/burn-card.md`.


- **Adapter notes**: based on `bond/prompts/bond-card.md`, which has the same shape and runner.
- **Eval set** (prepared, not run): `width` first as the pilot, then `pace` (rounding and DST), then `usage`.
  If the pilot misses its done-check twice, fix the prompt before launching more cards.
- **Optimization log**: added the v0.0.22 warning, because `Fs.lock_path` exists on `main` but not at the tag;
  added the case-count assert, because `MIN` cannot see skipped golden cases. Dropped the draft's repeated rules.
- **Residual risks**: eco may struggle with `cards` and `build`, the two largest ports.
