use super::*;
use manyui_tui::render_document_paged_focus;

fn document(revision: u64) -> String {
    json!({
        "version": "manyui-document/1", "screen_id": "plan", "title": "Install plan",
        "revision": revision,
        "root": {"type": "group", "id": "g", "label": "Disk", "children": [
            {"type": "field", "id": "f", "label": "Target", "value": {"known": "/dev/sda — 512 GB"}},
            {"type": "warning", "id": "w", "text": "Everything on it is erased"},
            {"type": "table", "id": "t", "columns": [{"header": "Name", "align": "start"}, {"header": "Size", "align": "end"}],
             "rows": [{"id": "a", "cells": ["a.bin", "1 KiB"]}, {"id": "b", "cells": ["b.bin", "2 KiB"]}]},
            {"type": "choice", "id": "go", "label": "Install", "enabled": true},
            {"type": "choice", "id": "back", "label": "Back", "enabled": true}
        ]}
    })
    .to_string()
}

fn text(answer: &Value) -> Vec<String> {
    answer["lines"]
        .as_array()
        .unwrap()
        .iter()
        .map(|line| {
            line.as_array()
                .unwrap()
                .iter()
                .map(|run| run["t"].as_str().unwrap())
                .collect()
        })
        .collect()
}

#[test]
fn cells_are_those_of_the_terminal_adapter() {
    let mut engine = Engine::new();
    engine.call(&json!({"op": "resize", "columns": 40, "rows": 12}).to_string());
    let answer = engine.show(&document(1));
    assert_eq!(answer["ok"], json!(true), "{answer}");
    // The same document drawn by manyui-tui directly, focus on the table.
    let doc = manyui_json::decode(&document(1)).unwrap();
    let mut terminal = Terminal::new(TestBackend::new(40, 12)).unwrap();
    let presentation = Presentation::console(Labels::english(), Theme::plain());
    terminal
        .draw(|frame| {
            render_document_paged_focus(
                frame,
                frame.area(),
                &doc,
                Some(manyui_tui::Focus::Item {
                    widget: "t",
                    item: "a",
                }),
                0,
                &presentation,
            )
            .unwrap();
        })
        .unwrap();
    assert_eq!(answer["lines"], lines(terminal.backend().buffer()));
    let screen = text(&answer);
    assert_eq!(screen.len(), 12);
    assert!(screen.iter().all(|line| line.chars().count() == 40));
    assert!(screen
        .iter()
        .any(|line| line.contains("Everything on it is erased")));
}

#[test]
fn keys_give_events_and_outcomes() {
    let mut engine = Engine::new();
    engine.show(&document(1));
    let key =
        |engine: &mut Engine, key: &str| engine.call(&json!({"op": "key", "key": key}).to_string());
    let answer = key(&mut engine, "next");
    assert_eq!(
        answer["event"],
        json!({"type": "item", "version": "manyui-intent/1", "screen_id": "plan", "revision": 1,
               "widget": "t", "action": {"type": "select", "item": "b"}})
    );
    // Out of the table to the choices, then a choice made.
    key(&mut engine, "next_zone");
    let answer = key(&mut engine, "activate");
    assert_eq!(
        answer["event"],
        json!({"type": "choice", "version": "manyui-intent/1", "screen_id": "plan", "choice": "go"})
    );
    assert_eq!(key(&mut engine, "cancel")["outcome"], json!("cancel"));
    assert_eq!(key(&mut engine, "interrupt")["outcome"], json!("interrupt"));
    assert_eq!(
        key(&mut engine, "fly")["error"]["code"],
        json!("unknown-key")
    );
}

#[test]
fn styles_cross_as_runs() {
    let mut engine = Engine::new();
    engine.call(&json!({"op": "resize", "columns": 40, "rows": 12}).to_string());
    let answer = engine.show(&document(1));
    let runs: Vec<&Value> = answer["lines"]
        .as_array()
        .unwrap()
        .iter()
        .flat_map(|l| l.as_array().unwrap())
        .collect();
    // The focused row is reversed and bold in the plain theme.
    assert!(
        runs.iter()
            .any(|run| run["m"] == json!("br") && run["t"].as_str().unwrap().contains("a.bin")),
        "{runs:?}"
    );
    // Host colours map to console colours.
    let answer = engine.call(
        &json!({"op": "theme", "accent": "#0000aa", "on_accent": "#ffffff", "warning": "#aa0000"})
            .to_string(),
    );
    let runs: Vec<&Value> = answer["lines"]
        .as_array()
        .unwrap()
        .iter()
        .flat_map(|l| l.as_array().unwrap())
        .collect();
    assert!(
        runs.iter().any(|run| run["bg"] == json!("blue")),
        "{runs:?}"
    );
}

#[test]
fn refusals_draw_nothing() {
    let mut engine = Engine::new();
    engine.show(&document(2));
    let answer = engine.show(&document(1));
    assert_eq!(answer["error"]["code"], json!("revision-backwards"));
    assert_eq!(
        engine.call(r#"{"op":"draw"}"#)["error"]["code"],
        json!("no-document")
    );
    engine.show(&document(1));
    let answer = engine.call(&json!({"op": "resize", "columns": 10, "rows": 2}).to_string());
    assert_eq!(answer["error"]["code"], json!("area-too-small"));
    assert_eq!(answer["lines"], json!([]));
    let answer = engine.call(&json!({"op": "resize", "columns": 65535, "rows": 65535}).to_string());
    assert_eq!(answer["error"]["code"], json!("too-large"));
    let answer = engine.show(r#"{"version":"manyui-document/1","screen_id":"s","title":"T","root":{"type":"slot","id":"key"}}"#);
    assert_eq!(answer["error"]["code"], json!("on-screen-only"));
}

fn form(revision: u64, name: &str) -> String {
    json!({
        "version": "manyui-document/1", "screen_id": "form", "title": "Settings",
        "revision": revision,
        "root": {"type": "group", "id": "g", "label": "", "children": [
            {"type": "text_entry", "id": "name", "label": "Device name", "value": name,
             "caret": name.chars().count(), "max_length": 63, "enabled": true},
            {"type": "choice", "id": "save", "label": "Save", "enabled": true},
            {"type": "choice", "id": "back", "label": "Back", "enabled": true}
        ]}
    })
    .to_string()
}

fn call(engine: &mut Engine, request: Value) -> Value {
    engine.call(&request.to_string())
}

#[test]
fn edits_of_a_text_entry_are_entry_events() {
    let mut engine = Engine::new();
    let answer = engine.show(&form(1, "node-a"));
    assert_eq!(answer["ok"], json!(true), "{answer}");
    assert_eq!(answer["focused_entry"], json!("name"));
    assert!(text(&answer).iter().any(|line| line.contains("node-a")));
    let entry = |edit: Value| {
        json!({"type": "entry", "version": "manyui-intent/1", "screen_id": "form",
               "revision": 1, "widget": "name", "edit": edit})
    };
    // Typed text, as the browser resolved it, a letter that would scroll
    // elsewhere included.
    let answer = call(&mut engine, json!({"op": "edit", "edit": {"insert": "é"}}));
    assert_eq!(answer["event"], entry(json!({"insert": "é"})), "{answer}");
    let answer = call(&mut engine, json!({"op": "edit", "edit": {"insert": "j"}}));
    assert_eq!(answer["event"], entry(json!({"insert": "j"})));
    let answer = call(&mut engine, json!({"op": "edit", "edit": "backspace"}));
    assert_eq!(answer["event"], entry(json!("backspace")));
    let answer = call(&mut engine, json!({"op": "edit", "edit": "delete"}));
    assert_eq!(answer["event"], entry(json!("delete")));
    let answer = call(
        &mut engine,
        json!({"op": "edit", "edit": {"caret": "home"}}),
    );
    assert_eq!(answer["event"], entry(json!({"caret": "home"})));
    // The arrows, Home and End move the caret in an entry.
    let answer = call(&mut engine, json!({"op": "key", "key": "left"}));
    assert_eq!(answer["event"], entry(json!({"caret": "left"})));
    let answer = call(&mut engine, json!({"op": "key", "key": "bottom"}));
    assert_eq!(answer["event"], entry(json!({"caret": "end"})));
    // A control is no text: refused by the controller, no event.
    let answer = call(
        &mut engine,
        json!({"op": "edit", "edit": {"insert": "\u{7}"}}),
    );
    assert_eq!(answer["ok"], json!(true));
    assert!(answer.get("event").is_none(), "{answer}");
    // An edit shape the engine does not know is refused.
    let answer = call(
        &mut engine,
        json!({"op": "edit", "edit": {"caret": {"to": 1}}}),
    );
    assert_eq!(answer["error"]["code"], json!("request"));
    // Out of the entry, to the choices: an edit does nothing.
    call(&mut engine, json!({"op": "key", "key": "next_zone"}));
    let answer = call(&mut engine, json!({"op": "edit", "edit": {"insert": "x"}}));
    assert!(answer.get("event").is_none(), "{answer}");
    assert!(answer.get("focused_entry").is_none(), "{answer}");
}

#[test]
fn enter_waits_for_the_answer_to_an_edit() {
    let mut engine = Engine::new();
    engine.show(&form(1, "node-a"));
    let answer = call(&mut engine, json!({"op": "edit", "edit": {"insert": "x"}}));
    assert_eq!(answer["event"]["type"], json!("entry"));
    // Enter while the edit is in flight: held, nothing chosen yet.
    let answer = call(&mut engine, json!({"op": "key", "key": "activate"}));
    assert!(answer.get("event").is_none(), "{answer}");
    assert_eq!(answer["held"], json!(true));
    // The host's answer, a new revision: Enter acts on the value seen.
    let answer = engine.show(&form(2, "node-ax"));
    assert_eq!(answer["ok"], json!(true), "{answer}");
    assert!(answer.get("held").is_none(), "{answer}");
    assert_eq!(
        answer["event"],
        json!({"type": "choice", "version": "manyui-intent/1", "screen_id": "form", "choice": "save"})
    );
    assert!(text(&answer).iter().any(|line| line.contains("node-ax")));
}

#[test]
fn a_secret_entry_takes_no_edit() {
    let mut engine = Engine::new();
    let document = json!({
        "version": "manyui-document/1", "screen_id": "unlock", "title": "Unlock", "revision": 1,
        "root": {"type": "group", "id": "g", "label": "", "children": [
            {"type": "secret_entry", "id": "password", "label": "Password", "length": 0, "cursor": true},
            {"type": "choice", "id": "unlock", "label": "Unlock", "enabled": true}
        ]}
    })
    .to_string();
    let answer = engine.show(&document);
    assert_eq!(answer["ok"], json!(true), "{answer}");
    assert!(answer.get("focused_entry").is_none(), "{answer}");
    for request in [
        json!({"op": "edit", "edit": {"insert": "Zq9"}}),
        json!({"op": "key", "key": "next_zone"}),
        json!({"op": "edit", "edit": {"insert": "Zq9"}}),
    ] {
        let answer = call(&mut engine, request);
        assert!(answer.get("event").is_none(), "{answer}");
        assert!(!answer.to_string().contains("Zq9"), "{answer}");
    }
}

#[test]
fn characters_the_console_font_lacks_are_replaced() {
    let mut engine = Engine::new();
    let document = json!({
        "version": "manyui-document/1", "screen_id": "s", "title": "Names",
        "root": {"type": "group", "id": "g", "label": "", "children": [
            {"type": "text", "id": "cjk", "text": "Disk \u{7167}"},
            {"type": "text", "id": "rtl", "text": "\u{645}\u{631}\u{62D}\u{628}\u{627}"},
            {"type": "choice", "id": "ok", "label": "OK", "enabled": true}
        ]}
    })
    .to_string();
    let answer = engine.show(&document);
    assert_eq!(answer["ok"], json!(true), "{answer}");
    let screen = text(&answer).join("\n");
    assert!(screen.contains("Disk ?"), "{screen}");
    assert!(!screen.contains('\u{7167}'), "{screen}");
    assert!(screen.contains("[Arabic, 5]"), "{screen}");
    assert_eq!(MISSING_GLYPHS, MissingGlyphs::Replace);
}
