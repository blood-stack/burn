# 🔥 burn

**See which AI coding subscription to use next and how fast you can spend its quota before reset.**

![Burn dashboard showing Claude with room to double usage and Codex running 1.5 times too fast](assets/dashboard.png)

If you switch between Claude Code, Codex and OpenCode, a percentage alone can be misleading. Half your quota left means something different with six hours to go than it does with six days. Burn measures your pace against the time left and shows which model has room for your next task.

In this recorded example, Claude shows **push 2.0x**. You can double the current pace through reset. Codex shows **1.5x fast** below the red divider. At that rate, you risk hitting the limit early.

## Tech Stack and Why It Fits

| Layer | Why it fits |
| --- | --- |
| [Blood 0.0.25](https://github.com/anomalyco/blood) | One native executable runs the dashboard and produces the same routing advice for scripts. |
| [Pure Blood SQLite reader](docs/sqlite-gate.md) | Reads OpenCode messages without linking a separate SQLite library. A binary cache keeps warm reads incremental. |
| [Terminal renderer](app/paint.blood) | Writes only changed lines in a synchronized update. A background thread keeps quota fetches off the display loop. |
| [quota-axi](https://github.com/kunchenguid/quota-axi) and curl | Use existing provider access for quota readings and fetch the free model catalog separately. |

## Install on Linux

You need Linux, [quota-axi](https://github.com/kunchenguid/quota-axi) configured for your providers, curl and Toronto time zone data. Check that `quota-axi --json` works first. Its output may include account information.

To build from this checkout, install the Blood 0.0.25 toolchain, Clang 19 or later and Python 3.11 or later. Set `BLOOD_SRC` to a local clone of the Blood compiler containing the `v0.0.25` tag. The build copies pinned packages from that clone.

```sh
scripts/build --install
burn --once --plain --wide
burn
```

The installer checks the executable against offline fixtures and copies it to `~/.local/bin/burn`. Put that directory on your PATH. Omit `--install` to build only. The first run reads local usage and can take a few seconds.

## Daily CLI Commands

On a terminal, `burn` refreshes in place every second. Press **Ctrl-C** to exit. Piping output prints one reading. A narrow terminal switches to cards automatically.

<details>
<summary>See the same reading in 44 columns</summary>

<img src="assets/cards.png" width="420" alt="Narrow terminal showing free, Claude, Codex and other subscriptions stacked as cards">

Both screenshots use the recorded rolling-throttled case with a fixed clock.

</details>

| Command | Result |
| --- | --- |
| `burn --watch 5` | Refresh the dashboard every five seconds. |
| `burn --once --details` | Show every window and absolute reset times once. |
| `burn --once --mobile` | Force the narrow layout. Use `--wide` for the full table. |
| `burn --json` | Print schema 3 state for scripts. |
| `burn --model planning` | Print the recommended model for planning. |
| `burn --for codex` | Print routing guidance formatted for Codex. |
| `burn --help` | List roles, harnesses and the remaining flags. |

## Data and limits

Burn reads the OpenCode database, Claude Code transcripts and the configured Codex model. It stores snapshots, usage caches, routing state and context under `~/.cache/burn`. Treat these files as private. Burn installs no daemon and does not change your model settings.

- Override inputs with `BURN_OPENCODE_DB`, `BURN_CLAUDE_PROJECTS`, `BURN_CODEX_CONFIG` or `BURN_QUOTA_FILE`. For a quota file, supply the JSON payload from quota-axi.
- Set `BURN_STATE_DIR` to isolate caches. Use `--at` with an ISO timestamp to evaluate Toronto wall time without saving state.
- Watch mode normally refreshes quota every 30 seconds. The catalog cache lasts six hours. If the catalog is unreachable with no cached result, Burn assumes Flash is free. Check provider pricing before relying on that fallback.
- Provider rules, model roles and the Toronto time zone are built in. Pace estimates depend on the activity Burn can read.

## Verification

Run `blood test core app golden` for the workspace suite. After building, `scripts/test-cli` checks 19 recorded CLI cases plus watch startup, refresh, resize and Ctrl-C. Follow the [testing guide](docs/user/burn-testing.md) for a live check.

On [one Linux benchmark run](plans/live-install.md), Burn showed the first cached table in 45.5 ms. Over 45 seconds it sent 15,255 terminal bytes and cleared the screen once. Results depend on hardware, load and usage history. To compare with an installed `quotarev`, run `scripts/burn-bench --plain`. It reads live local usage and uses temporary cache directories.

## License

[MIT](LICENSE)
