# ManyUI-rs Web terminal renderer

Status: **documentation-only initial repository**, created on 2026-12-12 at the owner's request. Nothing is implemented yet.

The intended renderer draws ManyUI documents in a web page with the console profile (MUI-023): a grid of character cells in the 16 VGA colours or colours the host supplies, as the terminal adapter draws them. It is **local to the page**: it is not remote access to a terminal and runs no shell.

Boundaries, from the draft requirements MUI-032 to MUI-036 in the shared [specification](../specification):

- It runs `manyui-tui`, compiled to WebAssembly, over an in-memory buffer, so for the same size its cells are those of the terminal adapter; parity tests compare buffers.
- It opens no network connection, provides no service and keeps nothing in storage. Every intent goes to a host callback and executes nothing.
- Keys are decoded to the abstract keys of the document controller (MUI-022), with the same printable fallbacks. On-screen-only content is never accepted.

Licence: MIT; see [LICENSE](LICENSE).
