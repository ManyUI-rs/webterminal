// SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
// SPDX-License-Identifier: MIT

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
        | { type: "back" };
    };

/** Why a document, size or request was refused: a code and IDs, no text. */
export interface Refusal {
  code: string;
  widget?: string;
  item?: string;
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

export type Answer =
  | { ok: true; columns: number; rows: number; lines: Run[][]; event?: Event; outcome?: "cancel" | "interrupt" }
  | { ok: false; error: Refusal; lines?: []; event?: Event; outcome?: "cancel" | "interrupt" };

export type KeyName =
  | "previous" | "next" | "line_up" | "line_down" | "page_up" | "page_down" | "top" | "bottom"
  | "activate" | "next_zone" | "previous_zone" | "left" | "right" | "sort_next" | "sort_reverse"
  | "back" | "cancel" | "interrupt";

export type Request =
  | { op: "key"; key: KeyName }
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
