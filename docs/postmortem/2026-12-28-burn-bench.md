# First-frame measurements in burn-bench

On December 28, review of the live install checks found that the watch benchmark
could never pass A3. The PTY probe discarded both CPU values, but the judge
requires four timings. Any output after the loading chunk could count as a
table, even terminal control bytes. The disk counter measured directory growth,
missing every same-size rewrite. Repeat the probes with a real header and process
write counters before using the results for a release decision.

Lookup for “burn-bench first table PTY missing timing” in the installed knowledge
store failed on an unrelated missing Bond reference. No remedy applied.

A live PTY check also saw Loading before the cached table at high load.
The startup loop guessed snapshot absence from 200 ms of elapsed time.
The resize and SIGINT checks observed two clears and exit 130. Replace
the time heuristic with an explicit missing-snapshot message and retest.

A6f observed five synchronized frames in 45 seconds against a floor of 30.
The unchanged-line optimization hid most refreshes. Show the latest reading
time on live terminals so the operator can distinguish a healthy poll from
a frozen screen. Keep the threshold unchanged. Fixed-time output stays stable.

## Resolution

Tracked lookups for the same query, “burn watch cached Loading PTY” and
“burn A6f watch repaint” returned unrelated collector, cache and remote-watch
incidents. No registered fix matched. The benchmark now unwraps snapshot
payloads, fixes the catalog override for both programs, matches the header,
records child CPU, and samples Linux write_bytes before termination.
A control emitting escape codes 100 ms before its table measured 2 ms before
the fix and 106 ms afterward. Process write counts omit shutdown writes.

The refresher now requests Loading only on a missing snapshot. The installed
CLI passed cached startup, refresh, resize, cursor restoration and Ctrl-C.
The live Toronto timestamp made each new reading visible. The 20-pair run
passed all rows with 46 synchronized frames and one clear in 45 seconds.
Load 8.74 exceeded 6, so absolute low-load thresholds remain untested.
