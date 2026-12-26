# SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
# SPDX-License-Identifier: MIT

# The webterminal adapter's toolchain, pinned (MUI-036), at the nixpkgs
# revision web pins (nix/pins.json, copied from web): rustc, cargo and lld
# for the .wasm, rustfmt and clippy for the gates, git for package.sh and
# cargo's git fetches, node and Chromium for the tests, gzip and brotli for
# the sizes in the package's MANIFEST.md. No flake: nixpkgs is fetched at
# the one revision of pins.json (rustc 1.100.1, node 26.15.1).
#
#   nix-shell nix/shell.nix --run 'sh scripts/package.sh'
#   nix-shell nix/shell.nix --run 'npm test'
{
  system ? builtins.currentSystem,
}:

let
  pins = builtins.fromJSON (builtins.readFile ./pins.json);
  pkgs =
    import
      (builtins.fetchTarball {
        inherit (pins.nixpkgs) url sha256;
      })
      {
        inherit system;
        config = { };
        overlays = [ ];
      };
in
pkgs.mkShell {
  packages = [
    pkgs.rustc
    pkgs.cargo
    pkgs.rustfmt
    pkgs.clippy
    pkgs.git
    pkgs.lld
    pkgs.nodejs
    pkgs.chromium
    pkgs.gzip
    pkgs.brotli
  ];
  # The .wasm is linked with lld's wasm-ld; the browser tests find
  # Chromium here rather than in Playwright's cache (tests/harness.mjs).
  CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_LINKER = "wasm-ld";
  CHROME = "${pkgs.chromium}/bin/chromium";
}
