#!/bin/sh
# SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
# SPDX-License-Identifier: MIT
#
# Build the browser package (MUI-036): the .wasm prebuilt and named by the
# revisions it was built from, the ES modules, their declarations, the
# stylesheet and a manifest of sizes and SHA-256 sums, in
# target/package/manyui-webterminal-<revision>/. A host copies that
# directory and needs no Rust toolchain and no npm.
#
# The build is reproducible for a given rustc: build paths are remapped, so
# the module names no directory or account of the machine that built it,
# and the module is built twice from scratch and compared. Run it from a
# clean checkout of a commit, in nix/shell.nix; it refuses uncommitted
# changes.
#
#   nix-shell nix/shell.nix --run 'sh scripts/package.sh'
set -eu

# MUI-036's size target for webterminal, compressed (gzip -9).
BUDGET=524288

root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"

fail() {
    echo "package.sh: $*" >&2
    exit 1
}

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    fail "uncommitted changes; commit first"
fi

webterminal=$(git rev-parse HEAD)
# manyui-core, manyui-json and manyui-tui at one revision of manyui-rs.
core=""
for crate in manyui-core manyui-json manyui-tui; do
    rev=$(sed -n "s/^$crate = .*rev = \"\([0-9a-f]*\)\".*/\1/p" Cargo.toml)
    [ -n "$rev" ] || fail "$crate is not pinned by revision"
    [ -z "$core" ] || [ "$rev" = "$core" ] || fail "Cargo.toml pins manyui-rs at two revisions"
    core=$rev
done
short_webterminal=$(printf %.12s "$webterminal")
short_core=$(printf %.12s "$core")

for tool in rustc cargo gzip; do
    command -v "$tool" > /dev/null || fail "$tool is not on PATH; run it in nix-shell nix/shell.nix"
done
nixpkgs=$(sed -n 's/.*"rev": *"\([0-9a-f]*\)".*/\1/p' nix/pins.json)

cargo_home=${CARGO_HOME:-$HOME/.cargo}
export RUSTFLAGS="--remap-path-prefix=$cargo_home=/cargo --remap-path-prefix=$root=/src"
export CARGO_NET_GIT_FETCH_WITH_CLI=true

work=$(mktemp -d)
trap 'command rm -rf "$work"' EXIT

# Built twice from scratch for the target: the second build must give the
# same bytes.
built=target/wasm32-unknown-unknown/release/manyui_webterminal.wasm
for pass in first second; do
    command rm -rf target/wasm32-unknown-unknown
    cargo build --locked --release --target wasm32-unknown-unknown
    command cp -f "$built" "$work/$pass.wasm"
done
cmp -s "$work/first.wasm" "$work/second.wasm" || fail "two builds of the module differ"
for path in "$root" "$cargo_home" "${HOME:-}"; do
    [ -n "$path" ] && [ "$path" != / ] || continue
    if grep -a -q -F -e "$path" "$work/first.wasm"; then
        fail "a build path is left in the module"
    fi
done

name="manyui-webterminal-$short_webterminal"
out="target/package/$name"
command rm -rf "$out"
mkdir -p "$out"
wasm="manyui_webterminal-$short_webterminal-core-$short_core.wasm"
command cp -f "$work/first.wasm" "$out/$wasm"
for file in engine.js engine.d.ts terminal.js terminal.d.ts manyui-webterminal.css; do
    command cp -f "js/$file" "$out/$file"
done
command cp -f LICENSE "$out/LICENSE"

size() { wc -c < "$1" | tr -d ' '; }
raw=$(size "$out/$wasm")
gz=$(gzip -9n < "$out/$wasm" | wc -c | tr -d ' ')
if command -v brotli > /dev/null; then
    br=$(brotli -c -q 11 "$out/$wasm" | wc -c | tr -d ' ')
else
    br=unknown
fi
[ "$gz" -le "$BUDGET" ] || fail "the module is $gz bytes with gzip -9, over MUI-036's $BUDGET"

{
    echo "# $name"
    echo
    echo "ManyUI-rs web terminal adapter, built by scripts/package.sh (MUI-036). MIT; see LICENSE."
    echo
    echo "| Source | Revision |"
    echo "|---|---|"
    echo "| ManyUI-rs/webterminal | \`$webterminal\` |"
    echo "| manyui-core, manyui-json, manyui-tui | \`$core\` |"
    echo "| rustc | \`$(rustc --version)\` |"
    echo "| nixpkgs (nix/pins.json) | \`$nixpkgs\` |"
    echo
    echo "Module size: $raw bytes; $gz with gzip -9; $br with brotli -q 11 (budget 512 KiB compressed). It imports nothing."
    echo
    echo "Load it with \`init(new URL(\"./$wasm\", import.meta.url))\` from engine.js, served from your own origin, and draw with \`mount\` from terminal.js and the stylesheet manyui-webterminal.css."
    echo
    echo "| File | Bytes | SHA-256 |"
    echo "|---|---|---|"
    (cd "$out" && find . -type f ! -name MANIFEST.md | sed 's|^\./||' | LC_ALL=C sort | while read -r file; do
        echo "| \`$file\` | $(size "$file") | \`$(sha256sum "$file" | cut -d' ' -f1)\` |"
    done)
} > "$out/MANIFEST.md"

echo "$out"
