// SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
// SPDX-License-Identifier: MIT
//
// Run after `cargo build --release --target wasm32-unknown-unknown`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { init } from "../js/engine.js";

const wasm = new URL("../target/wasm32-unknown-unknown/release/manyui_webterminal.wasm", import.meta.url);

test("the module draws cells and answers keys", async () => {
  const manyui = await init(await readFile(wasm));
  const engine = manyui.engine();
  engine.call({ op: "resize", columns: 30, rows: 8 });
  const answer = engine.show({
    version: "manyui-document/1", screen_id: "s", title: "Café",
    root: { type: "group", id: "g", label: "", children: [
      { type: "text", id: "t", text: "Bonjour é ñ" },
      { type: "choice", id: "ok", label: "OK", enabled: true },
    ] },
  });
  assert.equal(answer.ok, true, JSON.stringify(answer));
  assert.equal(answer.lines.length, 8);
  const text = answer.lines.map((line) => line.map((run) => run.t).join(""));
  assert.ok(text.some((line) => line.includes("Bonjour é ñ")), text.join("\n"));
  assert.deepEqual(engine.call({ op: "key", key: "activate" }).event,
    { type: "choice", version: "manyui-intent/1", screen_id: "s", choice: "ok" });
  engine.drop();
});

test("edits of a text entry come back as entry events", async () => {
  const manyui = await init(await readFile(wasm));
  const engine = manyui.engine();
  const answer = engine.show({
    version: "manyui-document/1", screen_id: "s", title: "Settings", revision: 4,
    root: { type: "group", id: "g", label: "", children: [
      { type: "text_entry", id: "name", label: "Device name", value: "node-a", caret: 6, max_length: 63, enabled: true },
      { type: "choice", id: "ok", label: "OK", enabled: true },
    ] },
  });
  assert.equal(answer.focused_entry, "name", JSON.stringify(answer));
  assert.deepEqual(engine.call({ op: "edit", edit: { insert: "é" } }).event,
    { type: "entry", version: "manyui-intent/1", screen_id: "s", revision: 4, widget: "name", edit: { insert: "é" } });
  assert.deepEqual(engine.call({ op: "edit", edit: "backspace" }).event.edit, "backspace");
  assert.deepEqual(engine.call({ op: "key", key: "right" }).event.edit, { caret: "right" });
  engine.drop();
});
