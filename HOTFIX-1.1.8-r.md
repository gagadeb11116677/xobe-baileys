# XOBE Baileys 1.1.8-r — Offline Drain Hotfix

This archive is the 1.1.8 source with a focused offline-drain correction.

## Fixed

An empty first offline batch no longer releases the `inFlight` lock after the
normal idle window. The controller waits for `CB:ib,,offline` confirmation. If
no offline frame or completion confirmation arrives before
`emptyResponseTimeoutMs` (default 30,000 ms), the drain stops with a warning
instead of sending a duplicate empty batch.

## Validation

- `node --test test/offline-drain.test.js`: 13/13 passing, including backlog
  sizes 0, 1, 99, 100, 101, 200, 500, and 1,200.
- Package version remains `1.1.8`; `1.1.8-r` identifies this corrected source
  archive revision and is not a separate npm semver version.
- Full test suite still requires installing package dependencies (not bundled
  in this source archive).
