# Burn web: interactive quota dashboard in Blood + PoraUI

## Context

`burn` shows AI quota pacing as a terminal table (the screenshot). Kevin wants the same lanes in a
Blood web app, where each lane can be opened and usage is graphed, built with
[PoraUI](https://github.com/Porabuild/PoraUI). PoraUI must also be added to the Blood web design
skills in `bskills`.

Chosen: live data stays on this machine and the tailnet, plus a public demo without real numbers.
Usage graphs work from existing data; quota samples are recorded from now on. A lane can be
inspected and its launch command copied. The web app is read-only.

**Outcome:** `burn --serve` opens the live app on the laptop and phone, `bloodstack.dev/burn/` runs
the same app on demo data, and `blood-web` tells agents when and how to use PoraUI.

## Approval covers

1. Installing Blood 0.0.28 beside the current toolchains (about 260 MB; 63 GB free).
2. Adding `tailscale serve --bg --https=8444 http://127.0.0.1:8793`. Ports 443 and 8443 stay as they are.
3. Commits and pushes to `burn`, `bskills`, `linux-config` and `bloodstack`. The last deploys the public demo.
4. Running eco workers (`opendesign/deepseek-v4.1-flash-eco`) for the cards marked `eco`.

## Facts checked (2026-12-31)

| Fact | Effect on the plan |
|---|---|
| PoraUI v0.4.0 (`4fb221b`, Apache-2.0) needs Blood **0.0.28**. Burn pins 0.0.25; 0.0.28 is not installed | `web/` is its own workspace at 0.0.28. The CLI stays on 0.0.25. They share only JSON |
| `official/BloodHeroUI` is PoraUI at that same commit | Read it there. Never edit it |
| PoraUI's browser host draws with WebGPU and falls back to Canvas 2D | No WebGPU requirement |
| WebGPU and `navigator.clipboard` need a secure context | The phone uses Tailscale HTTPS, not `http://<ip>` |
| `ui.Cmds` has no clipboard command | The app exposes pending copy text; JavaScript writes the clipboard |
| `ui.web` 0.0.28 does not draw chart triangles by itself | Use PoraUI's `stage_runtime`, which patches this |
| OpenCode history: 89,164 rows since 2026-12-11. The cache keeps 32 days | 24h, 7d and 30d graphs work now; 30d starts part-filled |
| Claude cache has cost events but no tokens. Codex and agy have no local usage | Say so in the lane. Never draw a false zero |
| Past quota percentages were never saved | Quota lines start empty and fill in |
| `Roles.planning.command` contains prose, not a clean command | Use the lane command table below |
| `quota-snapshot.json` contains `accountKeys` | Never serve that file or `routing-state.json` |
| `blood-heroui` in bskills covers PoraUI; `blood-web` never mentions it and is 6,985 of 7,000 bytes | Add a reference file and trim the skill body to link it |

## Prior art

| Source | Reuse |
|---|---|
| `official/BloodHeroUI/bindings/blood/gallery/web.blood` | Browser exports. Copy, drop gallery-only code, keep the MIT/Apache notices |
| `official/BloodHeroUI/bindings/blood/scripts/wasm_runtime.py` | `stage_runtime(out, ui_web_dir=, ui_dir=)` |
| `official/BloodHeroUI/bindings/blood/examples/workspace/main.blood`, `gallery/examples/charts.blood` | App shape and chart calls |
| `board/server/api.blood`, `board/scripts/vendor` | `pkg/http` server layer, signals and vendoring at 0.0.25 |
| `bullet/scripts/{build,publish,check-preview,social-preview}.mjs` | Wasm build, bloodstack copy, live byte check, card |
| `burn/core/rows.blood` `assemble_rows`, `burn/app/live.blood` `refresh_loop` | Same row text as the terminal; same refresher |

## Design

```text
quota-axi, opencode.db, Claude cache
        | refresh_loop (existing thread, 5 s in serve mode)
        v
~/.cache/burn/web.json  <- burncore.web_state()     quota-history.json (one sample / 5 min)
        | GET /api/state
burn --serve  127.0.0.1:8793  -- tailscale serve --> https://my-laptop.example.ts.net:8444
        | static files                               bloodstack.dev/burn/ (same files + demo.json)
        v
burn.js  --burn_message(kind, bytes)-->  burnweb.wasm (PoraUI)
```

### Wire contract (schema 1)

`core/web.blood` in namespace `burncore`; the web app repeats the structs in `web/app/wire.blood`.
Both test suites decode `web/fixtures/state.json`, so drift fails a test.

```blood
@derive(std.Json) pub struct WebWindow { id: str, label: str, left: str, left_pct: f64, resets: str, pace: str, burn: str, burn_multiple: Option<f64> }
@derive(std.Json) pub struct WebLane { key: str, name: str, best: str, use_now: str, status: str, tone: str, throttled: bool, command: str, usage_note: str, windows: Vec<WebWindow> }
@derive(std.Json) pub struct WebSeries { lane: str, tokens: Vec<i64>, cost_usd: Vec<f64> }
@derive(std.Json) pub struct WebQuotaLine { lane: str, window: str, label: str, left_pct: Vec<Option<f64>> }
@derive(std.Json) pub struct WebRange { id: str, labels: Vec<str>, series: Vec<WebSeries>, quota: Vec<WebQuotaLine> }
@derive(std.Json) pub struct WebState { schema: i64, demo: bool, generated_ts: f64, updated: str, lanes: Vec<WebLane>, ranges: Vec<WebRange> }
@derive(std.Json) pub struct QuotaSample { t: f64, w: Map<str, f64> }   // key "provider/window_id"

pub fn web_state(state: State, rows: UsageRows, claude: [Event], samples: [QuotaSample], tz: time.TimeZone) -> WebState
```

- **Lanes:** `assemble_rows(state, false)` order and text. `key` is `TableRow.provider`; `throttled` is
  true after a divider. `status` is `status_text(...)`. `tone` is `bad` for THROTTLE and EXHAUSTED, `ok` for
  ON PACE, SURPLUS, USE NOW (EXPIRING) and FREE, otherwise `warn`.
- **Ranges:** `24h` = 24 one-hour buckets and `7d` = 28 six-hour buckets, both ending at the next full
  hour. `30d` = 30 Toronto calendar days, using `tz.resolve_local` for midnights. Labels: `15:00`,
  `Mon 15:00`, `Dec 31`.
- **Usage lanes** from the text before `/` in the model: `opencode-go`, `opendesign`,
  `zai-coding-plan`→`zai`, `openai`→`codex`, and `opencode/*-free`→`opencode-free`. Drop the rest. Tokens are
  `total_tokens`; cost is the row cost. Claude has cost only.
- **Quota lines:** the last sample in each bucket, `null` when there is none.
- **`usage_note`:** claude `Cost only. Claude token counts are not recorded.`; codex and agy
  `Burn cannot read local usage for this lane.`; otherwise empty.

| Lane key | `command` |
|---|---|
| `claude` | `claude --model sonnet` (`opus` when `lane_use_now` says so) |
| `zai`, `opendesign`, `opencode-go`, `opencode-free` | `opencode --model ` + `ZAI`, `OPENDESIGN_ECO`, `GO_FLASH`, `FREE_FLASH` |
| `codex` | `codex --model <state.codex.model>`, or `codex` when absent |
| `agy` | `agy` |

### Recording and serving

- `quota-history.json`: `{"schema":1,"samples":[...]}`, mode 0600, 32-day retention, replaced through
  `write_atomic`. Skip when the file is under 300 s old, when `save` is false, or when the payload's
  `generatedAt` is over 120 s old. A corrupt file is renamed to `quota-history.bad.json`, never overwritten.
  Recording happens only while Burn runs; there is no new service.
- `--web-json` prints one `WebState`. `--serve [PORT]` defaults to 8793. Both reject other output modes
  with exit 2. A busy port exits 1 and names the port.
- The server binds `127.0.0.1` only. This is a deliberate exception to the `0.0.0.0` preview rule: the
  data is private and the LAN has no login. It accepts Host `127.0.0.1`, `localhost` or `*.ts.net` and
  answers 403 otherwise, which blocks DNS rebinding.
- Only GET and HEAD. `/api/state` is `no-store`. Static files come from a fixed name-to-MIME table under
  `BURN_WEB_DIR` or `~/.local/share/burn/web`, so no request path reaches the filesystem. Every response has
  `X-Content-Type-Options: nosniff` and
  `Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'`.

### Screen

- **Header:** `burn`, update time, range tabs (24h, 7d, 30d), a `Demo data` chip in the demo.
- **Lanes:** the terminal's eight columns at 900 px and wider, with a `poraui.meter` in Left; cards below
  900 px. The throttled group sits under `Back off: throttled`. Each lane is one button, reached with Tab
  and opened with Enter.
- **Lane detail:** beside the lanes at 1200 px and wider, below the selected lane otherwise. It has every
  window (left, reset, pace, burn), the command with a Copy button, quota lines and usage bars. Escape or
  Close returns focus to the lane.
- **Graphs:** stacked usage bars by lane with a Tokens/Cost toggle, and quota-left lines fixed to 0–100%.
  Hover, arrow keys and legend toggles come from PoraUI. Cost is titled `Estimated cost`. Selecting a lane
  filters both graphs. Lane order fixes each colour.
- **States:** skeleton while loading; `No quota history yet. Burn records a sample every 5 minutes while it
  runs.`; `Stale` chip after 90 s; an offline alert that keeps the last reading; copy failure shows
  `Copy blocked. Select the command and copy it.`
- **Look:** PoraUI dark theme with the `blood-ux` ground, ink, body and red `#ea2a43` through `ThemeDocument`.
  Status is always a word plus a colour. Inter stays because PoraUI's browser text metrics are built for
  it; record that exception in `tokens.md`. No wallpaper. Reduced motion is honoured.

### Browser bridge

Exports are the `ui.web` surface set plus:

```blood
@export("burn_message") pub fn burn_message(handle: u64, kind: u32, bytes: [u8]) -> bool
// 0 state JSON (max 262144 bytes), 1 offline, 2 stale, 3 copied, 4 copy failed
@export("burn_take_copy") pub fn burn_take_copy(handle: u64, mut out: [u8]) -> u32   // 0 when nothing is pending
```

A bad payload returns false and keeps the last good state. `burn.js` polls `/api/state` every 5 s, pauses
while the tab is hidden, and calls `burn_take_copy` in the same click that pressed Copy. In the demo it loads
`demo.json` once and never polls.

## Cards

Order: `setup` → `web-gate` → (`web-state`, `web-view`, `bskills-poraui` in parallel) → `quota-history` →
`web-serve` → `web-host` → `web-ship`. **Stop after `web-gate` if it fails** and report; nothing later is
useful without it. `main` cards are done by the orchestrating session, `eco` cards by one worker each.
New done-checks cannot run until their files exist, so they are **unverified** today.

| Card | By | Files | Depends on |
|---|---|---|---|
| **`setup`** | main | `plans/burn-web.md`, `prompts/burn-web-card.md`, `scripts/card` | — |
| **`web-gate`** | main | `web/` manifests, `web/app/{frame,main,wire}.blood`, `web/scripts/{vendor,build,check}`, `web/fixtures/state.json`, `core/web.blood` (types and stub) | `setup` |
| **`web-state`** | eco | `core/web.blood`, `core/web_tests.blood` | `web-gate` |
| **`web-view`** | eco | `web/app/{model,view,charts}.blood`, `web/app/view_tests.blood` | `web-gate` |
| **`bskills-poraui`** | main | see card | `web-gate` |
| **`quota-history`** | eco | `app/history.blood`, `app/history_tests.blood`, `app/reading.blood` | `web-state` |
| **`web-serve`** | eco | `app/serve.blood`, `app/serve_tests.blood`, `app/{args,main,live}.blood`, `scripts/{build,test-cli}` | `quota-history` |
| **`web-host`** | eco | `web/host/{index.html,style.css,burn.js}`, `web/tests/host.mjs` | `web-view` (tests use a fake server, so it runs beside `web-serve`) |
| **`web-ship`** | main | see card | all |

### `setup`
- Copy this plan to `plans/burn-web.md` and the prompt below to `prompts/burn-web-card.md`.
- `scripts/card` reads `PLAN` and `PROMPT` from the environment, defaulting to today's paths.
- Leave the untracked `.harness/` and `assets/screenshot.png` alone.
- Done: `PLAN=plans/burn-web.md PROMPT=prompts/burn-web-card.md scripts/card web-state --tree-only` prints a
  worktree path. Then remove that worktree.
- Commit: `docs(plan): add burn-web`

### `web-gate`: prove the toolchain and renderer first
1. `blood toolchain install 0.0.28`. Do not change the default toolchain.
2. `web/workspace.blood` pins 0.0.28. `web/app/package.blood` takes `ui`, `ui.app`, `ui.web` from `.Blood` and the
   three PoraUI packages by Git tag `v0.4.0`, as in PoraUI's README. Commit `web/package.lock`.
3. `web/scripts/vendor` puts PoraUI `4fb221b` and Blood `v0.0.28` `pkg/ui` into git-ignored `web/.ref/`.
4. `web/scripts/build` compiles `--release --target wasm32-unknown-unknown --emit cdylib` to a temporary file,
   renames it, then calls `stage_runtime`. Output: git-ignored `web/dist/`, with PoraUI's notices and font licence.
5. `web/app` draws one lane name, one meter and one `bar_chart` from the fixture.
6. `web/scripts/check` runs vendor, `blood check`, `blood lint`, `blood test` and build, then prints `PASS web`.
- Done: `web/scripts/check` prints `PASS web`; Chrome shows the bars with WebGPU **and** with
  `navigator.gpu` removed; root `blood test core app golden` still passes on 0.0.25. Record Wasm bytes.
- Commit: `feat(web): prove the PoraUI browser build`

### `web-state`
- Implement `web_state` and its private helpers in `core/web.blood` only.
- Tests first: row parity with `assemble_rows` for every golden state; bucket edges; a DST day; each provider
  mapping; missing samples become `null`; each lane command; the fixture round-trips; encoded output contains
  neither `accountKeys` nor `@`.
- Done: `scripts/check core/web.blood 8` prints `PASS`. Commit: `feat(core): build the web dashboard state`

### `web-view`
- `model.blood`: `Model`, `Msg { State, Offline, Stale, Copied, CopyFailed, Select, Close, Range, Unit, Copy, Usage, Quota }`
  and `on`. `view.blood`: header, lanes, detail and states. `charts.blood`: `ChartData` from a `WebRange`.
- Rebuild `ChartData` only when state, range, unit or selection changes, never inside draw.
- Tests first: select, close and focus return; range and unit; a poll keeps the selection and hidden series; a
  vanished lane closes its detail; copy text equals the lane command; no overlap at 390, 768, 1280 and 1440.
- Done: `web/scripts/check` prints `PASS web`. Commit: `feat(web): add lane details and usage graphs`

### `quota-history`
- `load_history(paths) -> Vec<burncore.QuotaSample>` and
  `record_sample(paths, state, quota, now) needs { std.sys.Fs } fails { std.sys.IoError }`, called from the
  existing `if save` block of `read_state`. A write failure must not stop the dashboard.
- Tests first: the 300 s throttle, stale payload, 32-day pruning, corrupt-file rename, `save = false` writes nothing.
- Done: `scripts/check app/history.blood 5` prints `PASS`. Commit: `feat(app): record quota samples`

### `web-serve`
- Orchestrator first vendors `pkg/{html,http,schedule,tls}` at v0.0.25 in `scripts/vendor` and adds the workspace
  members and the `http` dependency, following `board`.
- `refresh_loop` gains `web: bool` in `LiveConfig`; when true it writes `web.json` after each reading.
- `scripts/build --install` also copies `web/dist` to `~/.local/share/burn/web`.
- Tests first: Host allowed and refused, unknown path 404, POST 405, headers, flag conflicts exit 2.
- Done: `scripts/check app/serve.blood 6` prints `PASS` and `scripts/test-cli` passes. Commit: `feat(app): serve the web dashboard`

### `web-host`
- `index.html` has the title, description, canonical URL, OG and Twitter tags, `theme-color`, and `role="status"`
  and `role="alert"` regions. `burn.js` implements the bridge above.
- `web/tests/host.mjs` (Node, no new dependency): polling, hidden-tab pause, offline then recovery, stale after 90 s,
  copy success and failure, demo never calls `/api/state`,
  and GPU loss before and after the first reading (the alert shows; no call reaches a closed surface).
- Done: `node --test web/tests/host.mjs` reports 0 failures. Commit: `feat(web): connect live and demo data`

### `bskills-poraui`
- Add `skills/blood-web/references/poraui.md`: when to choose PoraUI over hand-written HTML, the separate 0.0.28
  workspace, exact manifest pins, `stage_runtime`, the triangle patch, secure context for WebGPU and clipboard,
  Canvas 2D fallback, the Inter exception, and the failures `web-gate` actually hit. Cite `burn/web` files.
- `blood-web/SKILL.md`: change "no framework" to allow PoraUI for control- and chart-heavy apps, link the reference
  and <https://github.com/Porabuild/PoraUI>, and trim to 7,000 bytes. Add a one-line pointer in `blood-ux`. Keep all
  descriptions unchanged, so routing does not move.
- Correct the stale "Blood 0.0.25" and "245 icons" row in `references/evidence-map.md`.
- Run the `skill-audit` gate; refresh `vetted-skills.md` and the admission record in `linux-config`, staging only
  those files because that repo has unrelated edits.
- Done: `scripts/lint-skill --all` prints `PASS all 9 skills`; after `systemctl --user start bskills-sync.service`,
  `scripts/lint-skill --sync-check` passes. Commit: `docs(blood-web): add PoraUI for web apps`

### `web-ship`
1. `web/scripts/demo.mjs` builds `demo.json`: lanes from the golden `rolling-throttled` case through
   `burn --web-json --at`, plus seeded sample history. It fails if output matches an email, a home path or `accountKeys`.
2. Bump to 0.2.0, create `CHANGELOG.md`, update README, `docs/user/burn-testing.md`, real screenshots and the 1280x640 card.
3. `scripts/build --install`, start `burn --serve`, map port 8444, and check the HTTPS URL.
4. `web/scripts/publish.mjs [--verify]`, modelled on bullet's, copies `web/dist` and `demo.json` to
   `bloodstack/plans/prototype/burn/`. In `bloodstack/vercel.json` drop `burn` from the project redirect and add
   `/burn` → `/burn/`. Add the demo link to the burn section. Do not touch bloodstack's unrelated edits.
5. Fetch, rebase, recheck and push each repo; run the Blink audit before and after; tag `v0.2.0`.
- Commit: `feat: release Burn 0.2.0 with a web dashboard`

## Worker prompt

Saved as `prompts/burn-web-card.md`. Launch, with `{{CARD}}` = `web-state`, `web-view`, `quota-history`,
`web-serve` or `web-host`:

```sh
PLAN=plans/burn-web.md PROMPT=prompts/burn-web-card.md scripts/card <CARD>
```

**Target:** new prompt for `opendesign/deepseek-v4.1-flash-eco`, one card per fresh process.
Expert gap: private-data boundaries and gaps shown as gaps. Raw material: Burn's typed rows and PoraUI source.
Method: test first against recorded cases. Outside judge: the card's done-check, rerun by the orchestrator.
**Success Criteria / External Context:** the card's done-check and files.

**Optimized Prompt**

```prompt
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
```

**Adapter Notes:** plain numbered Markdown, as in the proven `prompts/burn-card.md`.
**Eval Set (prepared, not run):** `web-state` as the normal case; `web-view` for the version trap;
a card with a deliberately wrong signature, which must stop and report.
**Optimization Log:** from `burn-card.md`; added the two-version rule and the missing-data rule. Rejected one
prompt per card.
**Residual Risks:** the eco model may struggle with PoraUI layout. After one failed retry, the orchestrator
finishes `web-view`.

## Verification

1. `blood test core app golden`, `scripts/test-cli`, `web/scripts/check`, `node --test web/tests/host.mjs`.
2. `burn --once --plain --wide` beside the web app at the same reading: every lane, order and cell matches.
3. `scripts/burn-bench --plain` before and after: no slower warm start from the HTTP code.
4. `ss -ltnp | grep 8793` shows only `127.0.0.1`. `curl -H 'Host: evil.test' http://127.0.0.1:8793/api/state` gives
   403. `curl -s http://127.0.0.1:8793/api/state | grep -cE 'accountKeys|@'` prints 0.
5. Chrome at 390, 768, 1280 and 1440: open and close every lane, change range and unit, use arrow keys on graphs,
   toggle a legend entry, copy a command, reduced motion, keyboard only, stop the server and restart it.
   Use Blood Browser for the scripted passes and Chrome for WebGPU.
6. `curl -sI https://my-laptop.example.ts.net:8444/` returns 200; Kevin opens it on the phone over mobile data.
7. `node web/scripts/publish.mjs --verify` matches live bytes, and `https://bloodstack.dev/burn/` shows `Demo data`
   and makes no `/api/state` request.

## Risks and rollback

- **PoraUI in the browser is young.** `web-gate` tests it before anything depends on it.
- **Accessibility and text metrics depend on PoraUI's adapter.** Check with the keyboard and the accessibility tree.
- **Quota graphs have gaps** when Burn is closed. That is the chosen trade-off; a timer can be added later.
- **Roll back:** reinstall the previous `burn`, run `tailscale serve --https=8444 off`, revert the bloodstack commit.
  `quota-history.json` and `web.json` can stay; older Burn versions ignore them.

Skipped: launching agents from the browser, a login, a background service, a light theme, and moving the CLI to 0.0.28.

## Progress

- [x] `setup`: commit `docs(plan): add burn-web`
- [x] `web-gate`: `PASS web`, 1,052,943 Wasm bytes. Chrome draws the bars with WebGPU (NVIDIA, visible window) and
  Canvas 2D. Root tests on 0.0.25: core 88, app 76, golden 4, all passing. Headless Chrome here cannot capture
  WebGPU, so WebGPU pixel checks need a visible window. See `docs/postmortem/2026-12-31-web-gate-blank-page.md`.
- [x] `bskills-poraui`: bskills `bc5a605`, linux-config `90244847`; live skills in sync
- [x] `web-state`: 9 tests. A full 32-day history builds in 54 ms
- [x] `web-view`: 25 tests. Screenshots at 390 and 1280 px found five defects the layout tests missed; all fixed
- [x] `quota-history`: 8 tests. quota-axi has no opendesign entry, so that sample comes from the state
- [x] `web-serve`: 10 server tests, 19 CLI cases. Start-up is unchanged: median 78.5 ms before, 78.2 ms after (60 runs each)
- [x] `web-host`: 14 page tests, then Chrome with mouse, keyboard and touch
- [x] `web-ship`: 0.2.0 installed and served on tailnet port 8444. All 72 live cells match the terminal

Changes from the plan:
- There is no `demo.mjs`. The demo is `web/fixtures/state.json`, whose values are invented; `publish.mjs` refuses anything else.
- Lanes that record no cost use the flash price from the quota maths. Lanes with no price are left out of the cost graph.
- The content policy also allows `img-src 'self' data:` for the inline icon.
