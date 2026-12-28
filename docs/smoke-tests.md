# Burn smoke tests

Check the installed dashboard from a terminal with live quota access.

## Single reading

**Action** — Run `burn --once --plain --wide`.

**Expected** — One table begins with Lane and ends its header with Status.
The command exits 0 and returns to the shell.

## Live dashboard

**Action** — Run `burn`, narrow the terminal, widen it again, then press Ctrl-C.

**Expected** — The table adapts to cards and back. A cached run shows the table
immediately without a loading message. Ctrl-C restores the cursor and exits 130.

See the [testing guide](user/burn-testing.md) for the viewer shortcut.
