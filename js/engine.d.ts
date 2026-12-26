// SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
// SPDX-License-Identifier: MIT

/**
 * An edit of a text entry, as `manyui-intent/1` writes it (MUI-048): text
 * typed; the grapheme cluster before or after the caret removed; or the
 * caret moved by a cluster, or to an end. A terminal has no pointer, so its
 * edits never move the caret to a position (`{caret: {to}}`).
 */
export type TextEdit =
  | { insert: string }
  | "backspace"
  | "delete"
  | { caret: "left" | "right" | "home" | "end" };

/** A `manyui-intent/1` event for the host (manyui-json's schema). */
export type Event =
  | { type: "choice"; version: "manyui-intent/1"; screen_id: string; choice: string }
  | {
      type: "item";
      version: "manyui-intent/1";
      screen_id: string;
      revision?: number;
      widget: string;
      action:
        | { type: "select" | "activate" | "toggle" | "parent"; item: string }
        | { type: "sort"; column: number; direction: "ascending" | "descending" }
        | { type: "need"; first: number; count: number }
        | { type: "back" }
        // A link to a route, a filter and a pager (MUI-046).
        | { type: "follow" }
        | { type: "filter"; option: string }
        | { type: "page"; step: "previous" | "next" };
    }
  // An edit of a text entry (MUI-048): the host checks it, applies it to
  // its own value and answers with exactly one new revision of the screen.
  | {
      type: "entry";
      version: "manyui-intent/1";
      screen_id: string;
      revision?: number;
      widget: string;
      edit: TextEdit;
    };

/** Why a document, size or request was refused: a code and IDs, no text. */
export interface Refusal {
  code: string;
  widget?: string;
  item?: string;
  /** The instrument trait concerned (MUI-056). */
  trait?: string;
  line?: number;
  column?: number;
}

/** A run of cells with one style; `m` holds b, d, i, u, r. */
export interface Run {
  t: string;
  fg?: string | number;
  bg?: string | number;
  m?: string;
}

/**
 * The engine's answer. `focused_entry` names the text entry with the
 * focus, to which typed text goes as `edit` requests; `held` is true while
 * Enter or Back waits for the host's answer to the edits in flight
 * (MUI-048): its event comes with the answer to the `show` of that new
 * revision.
 */
export type Answer =
  | {
      ok: true;
      columns: number;
      rows: number;
      lines: Run[][];
      event?: Event;
      outcome?: "cancel" | "interrupt";
      focused_entry?: string;
      held?: true;
    }
  | { ok: false; error: Refusal; lines?: []; event?: Event; outcome?: "cancel" | "interrupt" };

export type KeyName =
  | "previous" | "next" | "line_up" | "line_down" | "page_up" | "page_down" | "top" | "bottom"
  | "activate" | "next_zone" | "previous_zone" | "left" | "right" | "sort_next" | "sort_reverse"
  | "back" | "cancel" | "interrupt";

export type Request =
  | { op: "key"; key: KeyName }
  | { op: "edit"; edit: TextEdit }
  | { op: "resize"; columns: number; rows: number }
  | { op: "theme"; accent: string; on_accent: string; warning: string }
  | { op: "draw" }
  | { op: "clear" };

export function init(
  source: string | URL | Response | ArrayBuffer | ArrayBufferView | WebAssembly.Module,
): Promise<ManyUI>;

export class ManyUI {
  engine(): Engine;
}

export class Engine {
  show(document: string | object): Answer;
  call(request: Request): Answer;
  drop(): void;
}
