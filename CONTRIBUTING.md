# Contributing

Run `go test ./...` and `node --test`. Use `go run . serve --project .` to open the editor. Desktop builds and smoke tests use the commands in the README.

- Keep the parser and timeline shared across the browser and desktop editions.
- Add a focused check when changing source compatibility, project writes, timing, or export behavior.
- Use original or properly licensed assets and include their attribution where required.
- For a bug report, include the OS, GSpec version, smallest affected `.gspec` file, and reproduction steps.

## Releases

Increase the patch number by one for each release. After patch `99`, increase the minor number by one and reset the patch number to `0`. After `v0.5.0`, the sequence is `v0.5.1`, `v0.5.2`, and so on through `v0.5.99`, followed by `v0.6.0` and `v0.6.1`.

Set the same version in `VERSION`, `desktop/package.json`, and `desktop/package-lock.json` before tagging the release. Version tags build all supported editions, run desktop smoke tests, and publish one GitHub release after the builds pass.
