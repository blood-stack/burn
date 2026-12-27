# bsqlite gate

Result: pass, 2026-12-26, Blood 0.0.22, `pkg/bsqlite` v0.0.22, 12-core Linux desktop at load 45.
Input: a private 995 MB copy of the OpenCode database (73,227 rows), deleted afterwards.

```text
PASS 32-day rows: 73227 rows, sqlite3 has 73227
PASS look-back rows: 269 rows, sqlite3 has 269
PASS updated rows: 271 rows, sqlite3 has 271
PASS LIKE rows: 284 rows, sqlite3 has 284
PASS LIKE flags equal sqlite3: 73227 126 114 69 284 61422 39530 2258
PASS full 32-day read p50 433 ms (limit 1500)
PASS open + look-back p50 12.2 ms with process start (limit 15)
PASS decode 73,000 rows, 11.8 MB: CPU p50 14.4 ms (limit 25)
PASS 4 readers, 20 s beside a writer (2701 commits): reads 7514 last 2700 busy_retries 95 | reads 7238 last 2701 busy_retries 100 | reads 7272 last 2701 busy_retries 125 | reads 7197 last 2701 busy_retries 105
PASS sqlite3 quick_check of the copy
load 44.60
```

Rerun: `sqlite3 -readonly LIVE.db ".backup COPY.db"`, `blood build burngate.main -o build/probe`,
`scripts/gate COPY.db`. The runner refuses the live path because one check writes to the file.

## What the port must do because of this

- **No `ORDER BY` on the full read.** Sorting 122 MB of `data` fails with `ResourceLimit` (`MAX_RETAINED` is
  128 MB). Read unsorted and sort the parsed rows in memory by creation time.
- **Retry on `Busy`.** `Database.set_busy_timeout` does not cover every reader lock. One run without a retry
  failed. Rerun the whole read (open included) every 5 ms for at most 2 s; see `scan_retry` in `gate/main.blood`.
- **Map the cache file.** `Fs.read` plus `Reader` took 28 ms of CPU, over the 25 ms limit. `Fs.mmap_ro_os` with
  `std.bytes.load_*` took 10 to 14 ms. This is safe because the file is only replaced by rename.
