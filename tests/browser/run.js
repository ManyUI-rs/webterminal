// SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
// SPDX-License-Identifier: MIT
//
// Runs in the page; writes `{passed, failed: [...]}` into #result.
import { init } from "/js/engine.js";
import { mount } from "/js/terminal.js";

const results = { passed: [], failed: [] };
function check(name, condition, detail = "") {
  (condition ? results.passed : results.failed).push(condition ? name : `${name} ${detail}`);
}
const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

const doc = (revision) => ({
  version: "manyui-document/1", screen_id: "plan", title: "Install plan", revision,
  root: { type: "group", id: "g", label: "Disk", children: [
    { type: "warning", id: "w", text: "Everything on /dev/sda is erased" },
    { type: "table", id: "t", columns: [{ header: "Name", align: "start" }, { header: "Size", align: "end" }],
      rows: [{ id: "a", cells: ["a.bin", "1 KiB"] }, { id: "b", cells: ["b.bin", "2 KiB"] }] },
    { type: "choice", id: "go", label: "Install", enabled: true },
  ] },
});

try {
  const manyui = await init("/target/wasm32-unknown-unknown/release/manyui_webterminal.wasm");
  const host = document.getElementById("host");
  const intents = [];
  const outcomes = [];
  const errors = [];
  const sizes = [];
  const terminal = mount(host, {
    manyui,
    onIntent: (event) => intents.push(event),
    onOutcome: (outcome) => outcomes.push(outcome),
    onError: (error) => errors.push(error),
    onSize: (size) => sizes.push(size),
  });
  const { columns, rows } = terminal.size();
  check("grid from the element", columns >= 60 && columns <= 70 && rows >= 18 && rows <= 22, JSON.stringify(terminal.size()));
  check("size reported", sizes.length === 1);
  check("render", terminal.render(doc(1)));
  const screen = host.querySelector(".manyui-terminal");
  const lines = [...screen.querySelectorAll(".manyui-line")].map((line) => line.textContent);
  check("one line per row", lines.length === rows, lines.length);
  check("every line fills the grid", lines.every((line) => [...line].length === columns), JSON.stringify(lines.map((l) => [...l].length)));
  check("text drawn", lines.some((line) => line.includes("Everything on /dev/sda is erased")));
  const focused = [...screen.querySelectorAll("span")].find((span) => span.textContent.includes("a.bin"));
  check("focused row reversed and bold", focused?.classList.contains("manyui-bold") && focused.classList.contains("manyui-fg-default-bg"), focused?.className);

  const key = (key, extra = {}) => screen.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...extra }));
  key("ArrowDown");
  check("down selects", intents.at(-1)?.action?.type === "select" && intents.at(-1).action.item === "b", JSON.stringify(intents));
  key("Tab");
  const before = intents.length;
  key("Enter", { isComposing: true });
  key("Process");
  key("Enter", { repeat: true });
  check("no activation while composing or held", intents.length === before, JSON.stringify(intents.slice(before)));
  key("ArrowDown", { repeat: true });
  key("ArrowUp", { repeat: true });
  key("Enter");
  check("a choice", intents.at(-1)?.type === "choice" && intents.at(-1).choice === "go", JSON.stringify(intents.at(-1)));
  key("Escape");
  check("escape cancels", outcomes.at(-1) === "cancel");
  key("c", { ctrlKey: true });
  check("ctrl+c interrupts", outcomes.at(-1) === "interrupt");
  const unhandled = new KeyboardEvent("keydown", { key: "x", bubbles: true, cancelable: true });
  screen.dispatchEvent(unhandled);
  check("other keys left to the page", !unhandled.defaultPrevented);

  // Host colours.
  terminal.theme("#0000aa", "#ffffff", "#aa0000");
  check("theme", !!screen.querySelector(".manyui-bg-blue"));

  // A resize redraws at the new grid.
  host.style.width = "400px";
  await frame();
  await frame();
  check("resize", terminal.size().columns < columns && sizes.length === 2, JSON.stringify(sizes));
  check("redrawn at the new width", [...screen.querySelector(".manyui-line").textContent].length === terminal.size().columns);

  // Too small: refused, nothing drawn.
  host.style.width = "60px";
  host.style.height = "30px";
  await frame();
  await frame();
  check("too small refused", errors.at(-1)?.code === "area-too-small" && screen.children.length === 0, JSON.stringify(errors));
  host.style.width = "640px";
  host.style.height = "400px";
  await frame();
  await frame();
  check("drawn again", screen.children.length > 0);

  check("refused document", !terminal.render({ ...doc(2), root: { type: "slot", id: "k" } }) && errors.at(-1).code === "on-screen-only" && screen.children.length === 0);
  terminal.unmount();
  terminal.unmount();
  check("unmount removes everything", host.children.length === 0);
} catch (error) {
  results.failed.push(`exception ${error?.stack ?? error}`);
}
document.getElementById("result").textContent = JSON.stringify(results);
