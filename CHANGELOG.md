# Changelog

## [Unreleased]

### Added

- Text entries (MUI-048): while one has the focus, typed text, Backspace, Delete and the caret keys go to the engine as `edit` requests, and come back as `manyui-intent/1` `entry` events for the host, checked against the document shown; answers name the focused entry (`focused_entry`), and Enter or Back pressed while an edit is in flight is held (`held`) until the host's new revision. Secret entries take no edit, so their characters never leave the page. The declarations gain the entry event and MUI-046's `follow`, `filter` and `page` item actions. Assisted-by: AI.
- A fixed grid: `mount`'s `grid` option and `Terminal.grid({columns, rows} | null)`; `focusedEntry()`. Assisted-by: AI.
- `scripts/package.sh` and `nix/shell.nix`: the package of MUI-036, built twice and compared, in `target/package/manyui-webterminal-<revision>/`, with its MANIFEST.md. Assisted-by: AI.

### Changed

- manyui-core, manyui-json and manyui-tui pinned at manyui-rs main `410082d` (from `e0798cd`), the revision of the playground's page engine: a right-to-left document is mirrored on the console as in `manyui-tui` (UT-20). Assisted-by: AI.
- manyui-core, manyui-json and manyui-tui pinned at manyui-rs `e0798cd` (from `8b55bd0`), the revision of the playground and manyui-raster. Text the console font cannot draw is replaced, explicitly (`MissingGlyphs::Replace`, UT-14, UT-32): `?`, or `[Arabic, 12]` for a right-to-left run. The new render errors have codes (`missing-glyph`, `unsupported-widget`, `unsupported-on-screen-text`), and a refusal may name an instrument `trait`. Assisted-by: AI.
- A hidden element keeps the grid instead of shrinking it to one cell. Assisted-by: AI.
- REUSE headers on the page code, the stylesheet and the tests. Assisted-by: AI.

- Keys of an input method's composition are ignored, and a held Enter does not activate again, so a key the person did not mean for this screen never activates (Installer's review). Assisted-by: AI.
- The engine and the component. `manyui_webterminal.wasm` (no imports, 157 KiB gzipped) runs the document controller and draws with the console profile into a buffer whose cells equal `manyui-tui`'s. `js/terminal.js` draws them as styled runs, decodes keys as the terminal does, and gives `manyui-intent/1` events and cancel/interrupt outcomes to the host. It is tested natively and in headless Chromium under a strict CSP. Assisted-by: AI.
- Document the intended component boundary and licence. Assisted-by: AI.
