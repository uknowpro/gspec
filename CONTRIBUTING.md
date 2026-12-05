# Contributing

Run `go test ./...` and `node --test`. Use `go run . serve --project .` to open the editor. Desktop builds and smoke tests use the commands in the README.

- Keep the parser and timeline shared across the browser and desktop editions.
- Add a focused check when changing source compatibility, project writes, timing, or export behavior.
- Use original or properly licensed assets and include their attribution where required.
- For a bug report, include the OS, GSpec version, smallest affected `.gspec` file, and reproduction steps.

Version tags build all supported editions, run desktop smoke tests, and publish one GitHub release after the builds pass.
