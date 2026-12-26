// SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
// SPDX-License-Identifier: MIT
//
// The ManyUI `webterminal` component: a document drawn by manyui-tui as a
// grid of console cells in the page (MUI-035). Keys are decoded as the
// terminal adapter decodes them (MUI-022). It executes nothing, opens no
// connection and keeps nothing (MUI-032). Styles are in
// `manyui-webterminal.css`; the 16 VGA colours come from `--manyui-vga-*`.
//
// Text entries (MUI-048): while one has the focus, what the person types
// goes to the engine as edits, which come back as `entry` events for the
// host, as the TUI's DocumentController::decode_key gives them: a
// character as the browser resolved it (dead keys included; an input
// method's composition is not taken, as in a terminal), Backspace, Delete,
// and the arrows, Home and End for the caret. The value drawn is always
// the host's, from the document: a key is never echoed. Secret entries
// (MUI-047) take no key here, so their characters never leave the page.

/**
 * Mount a terminal in `element`, sized by it, or at a fixed grid.
 * `manyui` is the loaded module (`init`). `onIntent(event)` receives
 * `manyui-intent/1` events, edits of text entries included;
 * `onOutcome("cancel" | "interrupt")` a request to leave the screen;
 * `onError(refusal)` why a document or a size was refused (a code and IDs,
 * no text); `onSize({columns, rows})` the grid, when mounted and on every
 * resize. `grid: {columns, rows}` fixes the grid instead of following the
 * element's size (see `grid()`).
 */
export function mount(element, options) {
  return new Terminal(element, options);
}

class Terminal {
  #element;
  #engine;
  #options;
  #screen;
  #probe;
  #observer;
  #size = { columns: 0, rows: 0 };
  /** A fixed grid, or null to follow the element's size. */
  #fixed = null;
  /** The focused text entry's widget ID: typed text goes to it. */
  #entry = null;
  #shown = false;
  #mounted = true;

  constructor(element, { manyui, onIntent, onOutcome, onError, onSize, grid } = {}) {
    if (!manyui) {
      throw new Error("manyui-webterminal: mount needs the module returned by init");
    }
    this.#element = element;
    this.#engine = manyui.engine();
    this.#options = { onIntent, onOutcome, onError, onSize };
    this.#fixed = grid ? checkedGrid(grid) : null;
    this.#screen = document.createElement("pre");
    this.#screen.className = "manyui-terminal";
    this.#screen.tabIndex = 0;
    this.#screen.setAttribute("aria-roledescription", "console");
    // One cell's size, measured in the terminal's font.
    this.#probe = document.createElement("span");
    this.#probe.className = "manyui-terminal-probe";
    this.#probe.setAttribute("aria-hidden", "true");
    this.#probe.textContent = "M".repeat(10);
    this.#screen.addEventListener("keydown", (event) => this.#key(event));
    element.append(this.#screen, this.#probe);
    this.#observer = new ResizeObserver(() => this.#resized());
    this.#observer.observe(element);
    this.#resized();
  }

  /** The grid, in cells. */
  size() {
    return { ...this.#size };
  }

  /**
   * Fix the grid at `{columns, rows}`, the screen drawn at that many cells
   * of the terminal's font whatever the element's size (the element then
   * scrolls or clips as the host styles it), or follow the element's size
   * again with `null`.
   */
  grid(size) {
    if (!this.#mounted) {
      return;
    }
    this.#fixed = size === null ? null : checkedGrid(size);
    if (this.#fixed === null) {
      this.#screen.style.removeProperty("width");
      this.#screen.style.removeProperty("height");
    }
    this.#size = { columns: 0, rows: 0 };
    this.#resized();
  }

  /** The widget ID of the text entry typed text goes to, or null. */
  focusedEntry() {
    return this.#entry;
  }

  /**
   * Draw a `manyui-document/1` document (a string or an object), for
   * instance each new revision. A refused document leaves nothing drawn.
   */
  render(json) {
    if (!this.#mounted) {
      return false;
    }
    const text = typeof json === "string" ? json : JSON.stringify(json);
    const answer = this.#engine.show(text);
    this.#shown = answer.ok;
    return this.#paint(answer);
  }

  /**
   * Colours from the host, `#rrggbb`, mapped to the console colours as the
   * terminal adapter maps them.
   */
  theme(accent, onAccent, warning) {
    if (this.#mounted) {
      this.#paint(this.#engine.call({ op: "theme", accent, on_accent: onAccent, warning }));
    }
  }

  /** Remove everything this component added; idempotent. */
  unmount() {
    if (!this.#mounted) {
      return;
    }
    this.#mounted = false;
    this.#observer.disconnect();
    this.#screen.remove();
    this.#probe.remove();
    this.#engine.drop();
  }

  #resized() {
    if (!this.#mounted) {
      return;
    }
    const cell = this.#probe.getBoundingClientRect();
    const width = cell.width / 10;
    let columns;
    let rows;
    if (this.#fixed) {
      ({ columns, rows } = this.#fixed);
      if (width > 0 && cell.height > 0) {
        // Through the CSSOM, which a strict style-src allows (MUI-036).
        this.#screen.style.setProperty("width", `${Math.ceil(columns * width)}px`);
        this.#screen.style.setProperty("height", `${Math.ceil(rows * cell.height)}px`);
      }
    } else {
      const box = this.#screen.getBoundingClientRect();
      if (this.#size.columns > 0 && (box.width === 0 || box.height === 0)) {
        // Not laid out, for instance in a hidden tab: the grid stays.
        return;
      }
      columns = width > 0 ? Math.max(1, Math.floor(box.width / width)) : 80;
      rows = cell.height > 0 ? Math.max(1, Math.floor(box.height / cell.height)) : 24;
    }
    if (columns === this.#size.columns && rows === this.#size.rows) {
      return;
    }
    this.#size = { columns, rows };
    this.#options.onSize?.(this.size());
    const answer = this.#engine.call({ op: "resize", columns, rows });
    if (this.#shown) {
      this.#paint(answer);
    }
  }

  #key(event) {
    if (isComposing(event)) {
      // Confirming an input method's text: never a key for this screen.
      event.preventDefault();
      return;
    }
    const edit = this.#entry !== null ? decodeEdit(event) : null;
    const key = edit === null ? decode(event) : null;
    if ((!edit && !key) || !this.#shown) {
      return;
    }
    event.preventDefault();
    this.#paint(this.#engine.call(edit ? { op: "edit", edit } : { op: "key", key }));
  }

  /** Draw an answer's cells; give its event or outcome to the host. */
  #paint(answer) {
    this.#entry = answer.ok ? (answer.focused_entry ?? null) : null;
    this.#screen.dataset.entry = String(this.#entry !== null);
    if (answer.ok) {
      this.#screen.replaceChildren(...answer.lines.map(line));
    } else {
      // Nothing partial stays drawn (MUI-010, MUI-033).
      this.#screen.replaceChildren();
      if (answer.error?.code !== "no-document") {
        this.#options.onError?.(answer.error);
      }
    }
    if (answer.event) {
      this.#options.onIntent?.(answer.event);
    }
    if (answer.outcome) {
      this.#options.onOutcome?.(answer.outcome);
    }
    return answer.ok;
  }
}

/** One line of runs as a block of spans. */
function line(runs) {
  const block = document.createElement("div");
  block.className = "manyui-line";
  for (const run of runs) {
    const span = document.createElement("span");
    span.textContent = run.t;
    const marks = run.m ?? "";
    let fg = run.fg ?? null;
    let bg = run.bg ?? null;
    if (marks.includes("r")) {
      // Reversed: the colours swap, the defaults included.
      [fg, bg] = [bg ?? "default-bg", fg ?? "default-fg"];
    }
    colour(span, "color", "fg", fg);
    colour(span, "background-color", "bg", bg);
    if (marks.includes("b")) span.classList.add("manyui-bold");
    if (marks.includes("d")) span.classList.add("manyui-dim");
    if (marks.includes("i")) span.classList.add("manyui-italic");
    if (marks.includes("u")) span.classList.add("manyui-underlined");
    block.append(span);
  }
  return block;
}

function colour(span, property, kind, value) {
  if (value === null || typeof value === "number") {
    // The default, or an indexed colour, which the console profile never
    // uses: drawn in the default.
    return;
  }
  if (value.startsWith("#")) {
    // Through the CSSOM, which a strict style-src allows (MUI-036).
    span.style.setProperty(property, value);
  } else {
    span.classList.add(`manyui-${kind}-${value}`);
  }
}

/** A grid asked for, checked: whole cells, within the engine's bound. */
function checkedGrid({ columns, rows }) {
  if (!Number.isInteger(columns) || !Number.isInteger(rows) || columns < 1 || rows < 1 || columns > 65535 || rows > 65535) {
    throw new Error("manyui-webterminal: a grid is whole columns and rows, from 1 to 65535");
  }
  return { columns, rows };
}

/** Whether an input method is composing: its keys are not ours. */
function isComposing(event) {
  return event.isComposing || event.keyCode === 229 || event.key === "Process";
}

/**
 * A `KeyboardEvent` as an edit of the focused text entry (MUI-048), in
 * `manyui-intent/1`'s notation, or null for a key that is not one, which
 * `decode` then reads (Enter, Escape, Tab, Ctrl+C, the arrows, Home and
 * End, which the engine turns into caret moves). One character without a
 * modifier but Shift, or typed with AltGr, inserts, Space and the letters
 * that scroll elsewhere included; Backspace and Delete remove a grapheme
 * cluster.
 */
function decodeEdit(event) {
  const altGraph = event.getModifierState?.("AltGraph") ?? false;
  if (event.metaKey || ((event.ctrlKey || event.altKey) && !altGraph)) {
    return null;
  }
  if (Array.from(event.key).length === 1) {
    // A control is never text; the engine refuses one anyway.
    return /\p{Cc}/u.test(event.key) ? null : { insert: event.key };
  }
  if (event.shiftKey || altGraph) {
    return null;
  }
  return { Backspace: "backspace", Delete: "delete" }[event.key] ?? null;
}

/**
 * A `KeyboardEvent` as a key of the document controller (MUI-022). Keys of
 * an input method's composition are none, and a held Enter does not
 * activate again: a key the person did not mean for this screen never
 * activates (the next screen may be drawn while the key repeats).
 */
function decode(event) {
  if (isComposing(event)) {
    return null;
  }
  if (event.repeat && event.key === "Enter") {
    return null;
  }
  if (event.ctrlKey && !event.altKey && !event.metaKey && (event.key === "c" || event.key === "C")) {
    return "interrupt";
  }
  if (event.key === "Tab" && !event.ctrlKey && !event.altKey && !event.metaKey) {
    return event.shiftKey ? "previous_zone" : "next_zone";
  }
  if (event.ctrlKey || event.altKey || event.metaKey) {
    return null;
  }
  if (event.key.length === 1) {
    return { " ": "page_down", b: "page_up", j: "line_down", k: "line_up", g: "top", G: "bottom", s: "sort_next", S: "sort_reverse" }[event.key] ?? null;
  }
  if (event.shiftKey) {
    return null;
  }
  return {
    ArrowUp: "previous",
    ArrowDown: "next",
    ArrowLeft: "left",
    ArrowRight: "right",
    Backspace: "back",
    PageUp: "page_up",
    PageDown: "page_down",
    Home: "top",
    End: "bottom",
    Enter: "activate",
    Escape: "cancel",
  }[event.key] ?? null;
}
