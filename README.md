# ManyUI-rs Web terminal renderer

Status: **first component**, created on 2026-12-12 at the owner's request. The engine (`manyui-tui` over a buffer in WebAssembly) and a DOM component that draws its cells work, and are tested in a browser.

The intended renderer draws ManyUI documents in a web page with the console profile (MUI-023): a grid of character cells in the 16 VGA colours or colours the host supplies, as the terminal adapter draws them. It is **local to the page**: it is not remote access to a terminal and runs no shell.

Boundaries, from the draft requirements MUI-032 to MUI-036 in the shared [specification](../specification):

- It runs `manyui-tui`, compiled to WebAssembly, over an in-memory buffer, so for the same size its cells are those of the terminal adapter; parity tests compare buffers.
- It opens no network connection, provides no service and keeps nothing in storage. Every intent goes to a host callback and executes nothing.
- Keys are decoded to the abstract keys of the document controller (MUI-022), with the same printable fallbacks. On-screen-only content is never accepted.

## Layout

- `src/`: the engine, with `manyui-core`, `manyui-json` and `manyui-tui` pinned by revision (manyui-rs `e0798cd`, the playground's), built to `manyui_webterminal.wasm`.
  - The module imports nothing.
  - It draws with the document controller and the console profile into an in-memory buffer, and answers in JSON: lines of styled runs, a `manyui-intent/1` event, or a `cancel` / `interrupt` outcome.
  - For the same size, its cells are those of `manyui-tui`; a test compares them.
  - Text the console font cannot draw is replaced (`MissingGlyphs::Replace`, chosen explicitly, `manyui-tui`'s default): a character from U+0100 up that the Linux console font lacks is one `?`, and a right-to-left run one placeholder such as `[Arabic, 12]` (UT-14, UT-32). A browser could draw more, but these are the TUI's cells, and this view is never the last interface of a destructive confirmation, so it neither escapes (`Escape`, UT-14b) nor refuses (`Refuse`, UT-14a).
  - Text entries (MUI-048): each answer names the focused text entry (`focused_entry`); an `edit` request (`{"insert": "a"}`, `"backspace"`, `"delete"`, `{"caret": "left"}`) is checked against the document shown and answered as an `entry` event, which the host applies to its own value before sending a new revision. Enter or Back pressed while an edit is in flight is held (`held`) and given with the answer to that revision. Secret entries (MUI-047) take no edit: their characters never leave the page.
- `js/engine.js` and `.d.ts`: the loader, the same as `web`'s; `init(url)` loads the module, and nothing is fetched implicitly.
- `js/terminal.js`, `.d.ts` and `js/manyui-webterminal.css`: `mount(element, {manyui, onIntent, onOutcome, onError, onSize, grid})`.
  - It returns `render(document)`, `theme(accent, onAccent, warning)`, `size()`, `grid({columns, rows} | null)`, `focusedEntry()` and an idempotent `unmount()`.
  - The grid follows the element's size, measured in the terminal's font, or is fixed with `grid` (such as 80 × 24); an element not laid out (hidden) keeps the grid.
  - Keys are decoded as the terminal adapter decodes them, printable fallbacks included. While a text entry has the focus, a character as the browser resolved it (dead keys and AltGr included; an input method's composition is not taken), Backspace and Delete are edits, and the arrows, Home and End move the caret, as `DocumentController::decode_key` does; nothing typed is echoed.
  - The VGA colours come from `--manyui-vga-*`.
  - It works under `script-src 'self' 'wasm-unsafe-eval'; style-src 'self'`.

## Build and test

In `nix-shell nix/shell.nix`, which pins the toolchain at web's nixpkgs revision:

```sh
cargo test                                            # the engine, natively, with buffer parity
cargo build --release --target wasm32-unknown-unknown # target/wasm32-unknown-unknown/release/manyui_webterminal.wasm
node --test tests/*.test.mjs                          # the module, and the component in headless Chromium (CDP, strict CSP)
sh scripts/package.sh                                 # the package, from a clean checkout of a commit
```

Fetching the pinned crates over SSH needs `CARGO_NET_GIT_FETCH_WITH_CLI=true`.

## Package

`scripts/package.sh` builds the module twice from scratch and compares the bytes, checks that no build path is left in it, and writes `target/package/manyui-webterminal-<revision>/` (MUI-036): `manyui_webterminal-<revision>-core-<manyui-rs revision>.wasm`, `engine.js`, `terminal.js`, their declarations, `manyui-webterminal.css`, `LICENSE` and a `MANIFEST.md` with the revisions, the sizes against the 512 KiB budget, and each file's SHA-256. A host copies the directory and serves it from its own origin; the playground on the project's site does (MUI-067).

Licence: MIT; see [LICENSE](LICENSE).
