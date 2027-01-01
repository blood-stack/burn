# burn

**See which AI coding subscription to use next, and how fast you can spend its remaining quota before the reset.**

![Burn dashboard: Claude with room to double usage, Codex running 1.5 times too fast](assets/dashboard.png)

*A recorded Claude and Codex case replayed with a fixed clock — a real terminal capture of
Burn's output, not a live account reading.*

[Web demo](https://bloodstack.dev/burn/) · [Install](#install-on-linux) · [Web dashboard](#web-dashboard) · [Daily commands](#daily-cli-commands) · [Testing guide](docs/user/burn-testing.md) · [SQLite gate](docs/sqlite-gate.md) · [MIT license](LICENSE)

If you switch between Claude Code, Codex and OpenCode, a percentage alone is
misleading. Half your quota left means something different with six hours to go
than with six days. Burn measures your pace against the time left and shows
which model has room for your next task.

In the recorded example above, Claude shows **push 2.0x**: you can double the
current pace through reset. Codex shows **1.5x fast** below the red divider: at
that rate you risk hitting the limit early.

## Tech stack and why it fits

| Layer | Where it lives | Why it fits |
|---|---|---|
| [Blood 0.0.25](https://github.com/anomalyco/blood) | `app/`, `core/`, `golden/` | One native executable runs the dashboard and produces the same routing advice for scripts. |
| Pure Blood SQLite reader | [docs/sqlite-gate.md](docs/sqlite-gate.md) | Reads OpenCode messages without linking a separate SQLite library. A binary cache keeps warm reads incremental. |
| Terminal renderer | [`app/paint.blood`](app/paint.blood) | Writes only changed lines in a synchronized update. A background thread keeps quota fetches off the display loop. |
| [PoraUI](https://github.com/Porabuild/PoraUI) on Blood 0.0.28 | `web/` | Draws the browser dashboard and its graphs from one WebAssembly file. |
| [quota-axi](https://github.com/kunchenguid/quota-axi) and curl | build inputs | Use existing provider access for quota readings and fetch the free model catalog separately. |

## Install on Linux

You need Linux, [quota-axi](https://github.com/kunchenguid/quota-axi) configured
for your providers, curl and Toronto time zone data. Check that `quota-axi --json`
works first. Its output may include account information.

To build from this checkout, install the Blood 0.0.25 toolchain, Clang 19 or
later and Python 3.11 or later. Set `BLOOD_SRC` to a local clone of the Blood
compiler containing the `v0.0.25` tag. The build copies pinned packages from that
clone. `--install` also builds the web dashboard, which needs the Blood 0.0.28
toolchain, `wasm-ld-19` and network access the first time.

```sh
scripts/build --install
burn --once --plain --wide
burn
```

The installer checks the executable against offline fixtures and copies it to
`~/.local/bin/burn`. Put that directory on your PATH. Omit `--install` to build
only. The first run reads local usage and can take a few seconds.

## Daily CLI commands

On a terminal, `burn` refreshes in place every second. Press **Ctrl-C** to exit.
Piping output prints one reading. A narrow terminal switches to cards
automatically.

<details>
<summary>See the same reading in 44 columns</summary>

<img src="assets/cards.png" width="420" alt="Narrow terminal showing free, Claude, Codex and other subscriptions stacked as cards">

*Same recorded case, narrow layout.*

</details>

| Command | Result |
|---|---|
| `burn --watch 5` | Refresh the dashboard every five seconds. |
| `burn --once --details` | Show every window and absolute reset times once. |
| `burn --once --mobile` | Force the narrow layout. Use `--wide` for the full table. |
| `burn --json` | Print schema 3 state for scripts. |
| `burn --model planning` | Print the recommended model for planning. |
| `burn --for codex` | Print routing guidance formatted for Codex. |
| `burn --help` | List roles, harnesses and the remaining flags. |

## Web dashboard

![Burn in a browser: lanes on the left, one open lane with its command and usage graph on the right](assets/web.png)

*Invented data, as in the [public demo](https://bloodstack.dev/burn/).*

```sh
burn --serve
```

Open <http://127.0.0.1:8793>. Select a lane to see its windows and usage, and to
copy its launch command. The page is read-only and refreshes every five seconds.

Burn listens on this computer only. For a link that answers from a phone on
mobile data, use the launcher, which runs `burn --serve` behind a loopback
proxy bound to `0.0.0.0` and prints both URLs:

```sh
burn-web                        # any directory, after linking scripts/burn-web into ~/.local/bin
pns                             # in this checkout: serve-web -> npm run dev -> the same launcher
burn-web --json                 # one machine-readable line: url, tailnetUrl, both statuses
```

The launcher picks a free port, proves the local and tailnet `/api/state` URLs
answer before reporting ready, and stops `burn` on Ctrl-C. Alternatively, put
Burn behind Tailscale Serve:

```sh
tailscale serve --bg --https=8444 http://127.0.0.1:8793
```

Use the HTTPS address: browsers block copying on plain HTTP. There is no login,
so everyone your tailnet lets reach this machine can read the page. Do not use Tailscale Funnel,
which would make it public.

- Quota history starts empty. Burn records a sample every five minutes, only
  while it runs, so closed periods show as gaps.
- Claude has cost but no token counts. Burn cannot read local usage for Codex or
  agy. Lanes with no price are left out of the cost graph.
- Costs are estimates.

## Data and limits

Burn reads the OpenCode database, Claude Code transcripts and the configured
Codex model. It stores snapshots, quota history, usage caches, routing state and context under
`~/.cache/burn`. Treat these files as private. Burn installs no daemon and does
not change your model settings.

- Override inputs with `BURN_OPENCODE_DB`, `BURN_CLAUDE_PROJECTS`,
  `BURN_CODEX_CONFIG` or `BURN_QUOTA_FILE`. For a quota file, supply the JSON
  payload from quota-axi.
- Set `BURN_STATE_DIR` to isolate caches. Use `--at` with an ISO timestamp to
  evaluate Toronto wall time without saving state.
- Watch mode normally refreshes quota every 30 seconds. The catalog cache lasts
  six hours. If the catalog is unreachable with no cached result, Burn assumes
  Flash is free — check provider pricing before relying on that fallback.
- Provider rules, model roles and the Toronto time zone are built in. Pace
  estimates depend only on the activity Burn can read.

## Verify

```sh
blood test core app golden
scripts/test-cli
web/scripts/check
node --test web/tests/host.mjs
```

The first is the workspace suite. After building, `scripts/test-cli` checks 19
recorded CLI cases plus watch startup, refresh, resize and Ctrl-C. Follow the
[testing guide](docs/user/burn-testing.md) for a live check.

On [one Linux benchmark run](plans/live-install.md), Burn showed the first cached
table in **45.5 ms**. Over 45 seconds it sent **15,255 terminal bytes** and
cleared the screen once. Results depend on hardware, load and usage history. To
compare with an installed `quotarev`, run `scripts/burn-bench --plain`; it reads
live local usage and uses temporary cache directories.

## Limits

- Pace estimates are advice, not enforcement. A wrong cache assumption or an
  unread provider shows a wrong number, not a refusal.
- The free-model fallback above is a guess when the catalog is unreachable.
- `scripts/burn-bench` reads live local usage, so its output is private too.
