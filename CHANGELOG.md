# Changelog

## [Unreleased]

### Added

- The engine and the component. `manyui_webterminal.wasm` (no imports, 157 KiB gzipped) runs the document controller and draws with the console profile into a buffer whose cells equal `manyui-tui`'s. `js/terminal.js` draws them as styled runs, decodes keys as the terminal does, and gives `manyui-intent/1` events and cancel/interrupt outcomes to the host. It is tested natively and in headless Chromium under a strict CSP. Assisted-by: AI.
- Document the intended component boundary and licence. Assisted-by: AI.
