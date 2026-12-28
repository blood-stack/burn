# Publish Burn 0.1.0

Show Linux users the dashboard and a verified way to run it. Preserve
the existing untracked screenshot and harness. Leave visibility unchanged.

- [x] Confirm public repo, admin access, manifest version and privacy gate.
- [x] Audit the initial GitHub card with Blink. GitHub served its default
  1200×600 image, not the tracked 1280×640 PNG.
- [x] Capture only recorded fixture data and inspect both sizes.
- [x] Check README links, commands, assets and the candidate tree.
- [ ] Verify authorized GitHub changes and record publication limits.

Use a normal revert to roll back presentation changes. Restore the prior
About from the preflight audit if necessary. Do not publish private state.

## Verification

All eight unpublished trees passed the privacy gate. The installed binary
matched the release build and passed 19 CLI cases plus the PTY test. The
README checker passed with the gh-publish contract. Both terminal screenshots
use the rolling-throttled case at 2026-12-15T14:00:00-05:00. The 1280×640
card is 251,459 bytes. At 400 px the headline and command remain legible.
Detailed numbers are easier to read in the README.

Keep all ten existing topics and leave the homepage blank. No hosted demo
exists. GitHub settings returned a signed-out page in Chrome. The tracked
PNG requires a separate upload under General settings.
