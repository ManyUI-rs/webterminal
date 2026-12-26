//! The engine of the `webterminal` adapter: `manyui-tui` over a buffer of
//! cells, in WebAssembly (MUI-035). For the same size its cells are those
//! of the terminal adapter with the console profile (MUI-023): the same
//! document controller, the same keys, the same drawing. It executes
//! nothing; the page draws the cells and every event goes to the host as
//! `manyui-intent/1`.
use manyui_core::{Document, Labels};
use manyui_json::{encode_event, Event, JsonError};
use manyui_tui::{
    DocumentController, DocumentKey, MissingGlyphs, Outcome, Presentation, RenderError, Theme,
};
use ratatui::{
    backend::TestBackend,
    buffer::Buffer,
    style::{Color, Modifier},
    Terminal,
};
use serde::Deserialize;
use serde_json::{json, Value};

#[cfg(target_arch = "wasm32")]
mod abi;

/// The largest grid drawn, so that a page cannot ask for unbounded memory.
pub const MAX_CELLS: u32 = 1 << 20;

/// What the console profile does with text its font cannot draw (UT-14,
/// UT-14b), chosen explicitly: `Replace`, as `manyui-tui` does by default.
///
/// The cells are the terminal adapter's (MUI-035), so they hold only what
/// the Linux console font draws, which a browser draws too: a character
/// outside it is one visible `?`, and a right-to-left run one placeholder
/// such as `[Arabic, 12]` (UT-32). This view is never the last interface
/// of a destructive confirmation, which is what `Escape` (`<U+7167>`) is
/// for, and a page can always show the `web` view too, so it neither
/// escapes nor refuses: it draws what the TUI draws by default.
pub const MISSING_GLYPHS: MissingGlyphs = MissingGlyphs::Replace;

/// One component's document, controller and grid.
pub struct Engine {
    document: Option<Document>,
    controller: Option<DocumentController>,
    columns: u16,
    rows: u16,
    theme: Theme,
}

impl Default for Engine {
    fn default() -> Self {
        Self {
            document: None,
            controller: None,
            columns: 80,
            rows: 24,
            theme: Theme::plain(),
        }
    }
}

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "snake_case", deny_unknown_fields)]
enum Request {
    /// An abstract key of the document controller (MUI-022).
    Key { key: String },
    /// The grid the page has room for, in cells.
    Resize { columns: u16, rows: u16 },
    /// Colours from the host (`#rrggbb`), mapped to the console colours.
    Theme {
        accent: String,
        on_accent: String,
        warning: String,
    },
    /// Draw again, for instance after the page lost its cells.
    Draw,
    /// Forget the document: nothing is shown.
    Clear,
}

fn error_json(error: &JsonError) -> Value {
    let mut value = json!({ "code": error.code() });
    if let Some(widget) = error.widget_id() {
        value["widget"] = json!(widget);
    }
    if let Some(item) = error.item_id() {
        value["item"] = json!(item);
    }
    if let Some(name) = error.trait_name() {
        value["trait"] = json!(name);
    }
    if let Some((line, column)) = error.position() {
        value["line"] = json!(line);
        value["column"] = json!(column);
    }
    value
}

fn refused(code: &str) -> Value {
    json!({ "ok": false, "error": { "code": code } })
}

fn render_code(error: &RenderError) -> &'static str {
    match error {
        RenderError::AreaTooSmall => "area-too-small",
        RenderError::InvalidFocus => "invalid-focus",
        RenderError::FocusedChoiceTooWide => "focused-choice-too-wide",
        RenderError::ContentDoesNotFit => "content-does-not-fit",
        RenderError::UnsupportedControl => "unsupported-control",
        RenderError::GraphemeTooWide => "grapheme-too-wide",
        RenderError::StaleScreen => "stale-screen",
        RenderError::OnScreenOnly => "on-screen-only",
        RenderError::UnsupportedOnScreenText => "unsupported-on-screen-text",
        RenderError::UnsupportedWidget => "unsupported-widget",
        RenderError::MissingGlyph => "missing-glyph",
        _ => "render",
    }
}

impl Engine {
    pub fn new() -> Self {
        Self::default()
    }

    /// Show a `manyui-document/1` document and draw it. A refused document
    /// drops the previous one too: nothing stays drawn (MUI-033).
    pub fn show(&mut self, json: &str) -> Value {
        let document = match manyui_json::decode(json) {
            Ok(document) => document,
            Err(error) => {
                self.clear();
                return json!({ "ok": false, "error": error_json(&error) });
            }
        };
        let same = self
            .document
            .as_ref()
            .is_some_and(|previous| previous.screen_id() == document.screen_id());
        if same {
            let previous = self.document.as_ref().expect("checked");
            if previous.check_next_revision(&document).is_err() {
                self.clear();
                return refused("revision-backwards");
            }
        } else {
            // A new screen: a new controller, focus from the start.
            self.controller = Some(DocumentController::new(&document));
        }
        self.document = Some(document);
        self.answer(None, None)
    }

    /// Handle a request in JSON; see [`Request`]. The answer holds the
    /// cells, and the event or outcome for the host, if any.
    pub fn call(&mut self, json: &str) -> Value {
        let request: Request = match serde_json::from_str(json) {
            Ok(request) => request,
            Err(_) => return refused("request"),
        };
        match request {
            Request::Clear => {
                self.clear();
                json!({ "ok": true, "lines": [] })
            }
            Request::Resize { columns, rows } => {
                if u32::from(columns) * u32::from(rows) > MAX_CELLS {
                    return refused("too-large");
                }
                self.columns = columns;
                self.rows = rows;
                self.answer(None, None)
            }
            Request::Theme {
                accent,
                on_accent,
                warning,
            } => {
                self.theme = Theme::from_tokens(&accent, &on_accent, &warning);
                self.answer(None, None)
            }
            Request::Draw => self.answer(None, None),
            Request::Key { key } => {
                let Some(key) = document_key(&key) else {
                    return refused("unknown-key");
                };
                let (Some(document), Some(controller)) = (&self.document, &mut self.controller)
                else {
                    return refused("no-document");
                };
                match controller.handle(document, key) {
                    Ok(Outcome::Select(select)) => self.answer(Some(Event::Choice(select)), None),
                    Ok(Outcome::Intent(intent)) => self.answer(Some(Event::Item(intent)), None),
                    Ok(Outcome::Cancel) => self.answer(None, Some("cancel")),
                    Ok(Outcome::Interrupt) => self.answer(None, Some("interrupt")),
                    Ok(_) => self.answer(None, None),
                    Err(_) => refused("stale-screen"),
                }
            }
        }
    }

    fn clear(&mut self) {
        self.document = None;
        self.controller = None;
    }

    /// Draw the document and answer with its cells; a render error leaves
    /// no cell drawn.
    fn answer(&mut self, event: Option<Event>, outcome: Option<&str>) -> Value {
        let event = match event.as_ref().map(encode_event).transpose() {
            Ok(event) => event.map(|event| serde_json::from_str::<Value>(&event).expect("JSON")),
            Err(error) => return json!({ "ok": false, "error": error_json(&error) }),
        };
        let (Some(document), Some(controller)) = (&self.document, &mut self.controller) else {
            return refused("no-document");
        };
        let mut terminal =
            Terminal::new(TestBackend::new(self.columns, self.rows)).expect("an in-memory backend");
        let presentation = Presentation {
            missing_glyphs: MISSING_GLYPHS,
            ..Presentation::console(Labels::english(), self.theme)
        };
        let mut result = Ok(());
        terminal
            .draw(|frame| {
                result = controller
                    .render_with(frame, frame.area(), document, &presentation)
                    .map(|_| ());
            })
            .expect("an in-memory backend");
        let mut answer = match result {
            Ok(()) => json!({
                "ok": true,
                "columns": self.columns,
                "rows": self.rows,
                "lines": lines(terminal.backend().buffer()),
            }),
            // Nothing partial is shown (MUI-010); the event still goes out.
            Err(error) => json!({
                "ok": false,
                "error": { "code": render_code(&error) },
                "lines": [],
            }),
        };
        if let Some(event) = event {
            answer["event"] = event;
        }
        if let Some(outcome) = outcome {
            answer["outcome"] = json!(outcome);
        }
        answer
    }
}

/// Key names the page sends, decoded from `KeyboardEvent` as the terminal
/// adapter decodes keys (MUI-022).
fn document_key(key: &str) -> Option<DocumentKey> {
    Some(match key {
        "previous" => DocumentKey::Previous,
        "next" => DocumentKey::Next,
        "line_up" => DocumentKey::LineUp,
        "line_down" => DocumentKey::LineDown,
        "page_up" => DocumentKey::PageUp,
        "page_down" => DocumentKey::PageDown,
        "top" => DocumentKey::Top,
        "bottom" => DocumentKey::Bottom,
        "activate" => DocumentKey::Activate,
        "next_zone" => DocumentKey::NextZone,
        "previous_zone" => DocumentKey::PreviousZone,
        "left" => DocumentKey::Left,
        "right" => DocumentKey::Right,
        "sort_next" => DocumentKey::SortNext,
        "sort_reverse" => DocumentKey::SortReverse,
        "back" => DocumentKey::Back,
        "cancel" => DocumentKey::Cancel,
        "interrupt" => DocumentKey::Interrupt,
        _ => return None,
    })
}

/// A colour's name in the page: the 16 VGA names, `#rrggbb`, an index, or
/// none for the default.
fn colour(colour: Color) -> Value {
    let name = match colour {
        Color::Reset => return Value::Null,
        Color::Black => "black",
        Color::Red => "red",
        Color::Green => "green",
        Color::Yellow => "yellow",
        Color::Blue => "blue",
        Color::Magenta => "magenta",
        Color::Cyan => "cyan",
        Color::Gray => "gray",
        Color::DarkGray => "dark-gray",
        Color::LightRed => "light-red",
        Color::LightGreen => "light-green",
        Color::LightYellow => "light-yellow",
        Color::LightBlue => "light-blue",
        Color::LightMagenta => "light-magenta",
        Color::LightCyan => "light-cyan",
        Color::White => "white",
        Color::Rgb(r, g, b) => return json!(format!("#{r:02x}{g:02x}{b:02x}")),
        Color::Indexed(index) => return json!(index),
    };
    json!(name)
}

/// The grid as lines of runs of cells with one style: `{t, fg?, bg?, m?}`,
/// `m` holding `b` bold, `d` dim, `i` italic, `u` underlined, `r` reversed.
/// The text of a run is its cells' symbols; a wide character's second cell
/// is empty.
fn lines(buffer: &Buffer) -> Value {
    let area = buffer.area;
    let mut lines = Vec::with_capacity(usize::from(area.height));
    for y in area.top()..area.bottom() {
        let mut runs: Vec<Value> = Vec::new();
        let mut text = String::new();
        let mut style = None;
        for x in area.left()..area.right() {
            let cell = &buffer[(x, y)];
            let key = (cell.fg, cell.bg, cell.modifier);
            if style != Some(key) {
                if let Some(previous) = style {
                    runs.push(run(std::mem::take(&mut text), previous));
                }
                style = Some(key);
            }
            text.push_str(cell.symbol());
        }
        if let Some(previous) = style {
            runs.push(run(text, previous));
        }
        lines.push(Value::Array(runs));
    }
    Value::Array(lines)
}

fn run(text: String, (fg, bg, modifier): (Color, Color, Modifier)) -> Value {
    let mut value = json!({ "t": text });
    if fg != Color::Reset {
        value["fg"] = colour(fg);
    }
    if bg != Color::Reset {
        value["bg"] = colour(bg);
    }
    let marks: String = [
        (Modifier::BOLD, 'b'),
        (Modifier::DIM, 'd'),
        (Modifier::ITALIC, 'i'),
        (Modifier::UNDERLINED, 'u'),
        (Modifier::REVERSED, 'r'),
    ]
    .iter()
    .filter(|(flag, _)| modifier.contains(*flag))
    .map(|(_, mark)| *mark)
    .collect();
    if !marks.is_empty() {
        value["m"] = json!(marks);
    }
    value
}

#[cfg(test)]
mod tests;
