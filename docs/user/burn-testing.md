# Burn Testing

Check your live quota in the terminal, then print one reading to verify the installation.

## Workflow Usage

Run from any directory in a terminal.

```sh
burn
```

The table refreshes in place. Narrow the terminal to switch to cards.
Press **Ctrl-C** to return to the shell. The first run can take a few seconds
while Burn reads local usage and fetches quota.

### In a browser

```sh
burn --serve
```

Open <http://127.0.0.1:8793>. Select a lane, press **Copy**, then **Escape** to close it.
Stop the server with **Ctrl-C**: the page shows `Offline. Showing the last reading.` and
recovers when you start it again.

## Smoke Test

```sh
burn --once --plain --wide
```

## Expected Output

Burn prints one table and exits with status **0**. The first row contains
`Lane`, `Best for`, `Use now`, `Left`, `Resets`, `Pace`, `Burn` and `Status`,
in that order. Spacing and quota values vary. The shell prompt returns
without pressing Ctrl-C.

## Open In Viewer

From the repository root, run `nvim docs/user/burn-testing.md`.
Press **F8** to toggle the github-preview.nvim window in Chrome.
Press **F9** to restart the preview.
