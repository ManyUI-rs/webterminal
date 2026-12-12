# ManyUI-rs Web terminal renderer

Status: **first component**, created on 2026-12-12 at the owner's request. The engine (`manyui-tui` over a buffer in WebAssembly) and a DOM component that draws its cells work, and are tested in a browser.

The intended renderer draws ManyUI documents in a web page with the console profile (MUI-023): a grid of character cells in the 16 VGA colours or colours the host supplies, as the terminal adapter draws them. It is **local to the page**: it is not remote access to a terminal and runs no shell.

Boundaries, from the draft requirements MUI-032 to MUI-036 in the shared [specification](../specification):

- It runs `manyui-tui`, compiled to WebAssembly, over an in-memory buffer, so for the same size its cells are those of the terminal adapter; parity tests compare buffers.
- It opens no network connection, provides no service and keeps nothing in storage. Every intent goes to a host callback and executes nothing.
- Keys are decoded to the abstract keys of the document controller (MUI-022), with the same printable fallbacks. On-screen-only content is never accepted.

## Layout

- `src/`: the engine, with `manyui-core`, `manyui-json` and `manyui-tui` pinned by revision, built to `manyui_webterminal.wasm`.
  - The module imports nothing.
  - It draws with the document controller and the console profile into an in-memory buffer, and answers in JSON: lines of styled runs, a `manyui-intent/1` event, or a `cancel` / `interrupt` outcome.
  - For the same size, its cells are those of `manyui-tui`; a test compares them.
- `js/engine.js` and `.d.ts`: the loader, the same as `web`'s; `init(url)` loads the module, and nothing is fetched implicitly.
- `js/terminal.js`, `.d.ts` and `js/manyui-webterminal.css`: `mount(element, {manyui, onIntent, onOutcome, onError, onSize})`.
  - It returns `render(document)`, `theme(accent, onAccent, warning)`, `size()` and an idempotent `unmount()`.
  - The grid follows the element's size, measured in the terminal's font.
  - Keys are decoded as the terminal adapter decodes them, printable fallbacks included.
  - The VGA colours come from `--manyui-vga-*`.
  - It works under `script-src 'self' 'wasm-unsafe-eval'; style-src 'self'`.

## Build and test

```sh
cargo test                                            # the engine, natively, with buffer parity
cargo build --release --target wasm32-unknown-unknown # target/wasm32-unknown-unknown/release/manyui_webterminal.wasm
node --test tests/*.test.mjs                          # the module, and the component in headless Chromium (CDP, strict CSP)
```

Fetching the pinned crates over SSH needs `CARGO_NET_GIT_FETCH_WITH_CLI=true`.

Licence: MIT; see [LICENSE](LICENSE).
