# Changelog

## 0.2.0 (2026-12-31)

- Add a web dashboard: `burn --serve` on `127.0.0.1:8793`. Open a lane for every quota window, its launch
  command, quota history and usage graphs over 24 hours, 7 days or 30 days.
- Record one quota sample every five minutes while Burn runs, kept for 32 days in `quota-history.json`.
- Add `--web-json` to print the dashboard's data once.
- Publish a demo with invented data at <https://bloodstack.dev/burn/>.

## 0.1.0 (2026-12-28)

- First release: terminal dashboard, routing advice and JSON state.
