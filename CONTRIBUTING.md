# Contributing to GitGlyph

To report a bug, [open an issue](https://github.com/rahulpoddar798/GitGlyph/issues) with the card name, expected result, observed behavior and the timestamp on the card. Share a reproducible public example when possible. Remove secrets, cookies, private URLs and personal information from screenshots and logs.

## Test a change

1. Fork the project, clone your fork and create a branch. Use Node.js 22.13+ and npm.
2. Run `npm ci` and `npm run dev`. The offline [demo dashboard](http://127.0.0.1:3000/api/dashboard?username=rahulpoddar798) requires no account access. See [running GitGlyph](docs/running.md) for public lookups.
3. Add a test for the change. Mock network responses so tests work without credentials. For account changes, check multiple handles, missing data and temporary failures.
4. Run the following checks and review changes under `examples/`.

```sh
npm run format
npm run verify
npm audit --omit=dev --audit-level=high
```

Verification checks formatting, TypeScript, Vitest, the build, generated examples and 900 requests against the local demo server. [CI](.github/workflows/ci.yml) also checks that the committed SVG examples match the generator. Include updated examples when you intentionally change their output.

## Pull requests

Keep fetching under `src/providers/`, calculations separate, and SVG drawing under `src/renderers/`. Validate requests before network access, escape dynamic XML and keep demo, stale and live results distinct. Use public data only. Never commit credentials or personal snapshots.

Describe the user-visible change, tests and any remaining limitations. For visual changes, include desktop and narrow-screen previews. Update the README for new settings, endpoints or changes in what a number means.

The project uses the [Apache License 2.0](LICENSE). Retain third-party attribution when adding or changing assets.
