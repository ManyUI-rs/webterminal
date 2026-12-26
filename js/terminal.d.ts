// SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
// SPDX-License-Identifier: MIT

import type { Event, ManyUI, Refusal } from "./engine.js";

/** A grid, in cells. */
export interface Grid {
  columns: number;
  rows: number;
}

export interface Options {
  /** The module returned by `init`. */
  manyui: ManyUI;
  /**
   * Every event, to check against the document shown and decide on; an
   * `entry` event is an edit of a text entry, which the host applies to its
   * own value and answers with a new revision of the screen (`render`).
   */
  onIntent?: (event: Event) => void;
  /** Escape or Ctrl+C: the person asks to leave the screen. */
  onOutcome?: (outcome: "cancel" | "interrupt") => void;
  /** Why a document or a size was refused: nothing is drawn. */
  onError?: (refusal: Refusal) => void;
  /** The grid, in cells, when mounted and on every resize. */
  onSize?: (size: Grid) => void;
  /** A fixed grid instead of the element's size (see `Terminal.grid`). */
  grid?: Grid;
}

export interface Terminal {
  /** Draw a document, for instance each revision; false if refused. */
  render(document: string | object): boolean;
  /** Host colours (`#rrggbb`), mapped to the console colours. */
  theme(accent: string, onAccent: string, warning: string): void;
  size(): Grid;
  /** Fix the grid, whatever the element's size, or follow it with null. */
  grid(size: Grid | null): void;
  /** The text entry typed text goes to, or null. */
  focusedEntry(): string | null;
  /** Remove everything; idempotent. */
  unmount(): void;
}

export function mount(element: HTMLElement, options: Options): Terminal;
