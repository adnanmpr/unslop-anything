use std::collections::{HashMap, HashSet};
use std::io::{Read, Write};

use indexmap::IndexMap;

use crate::detect::helpers::{
    StringLiteralsOpts, blank_comments, blank_template_comments, comment_stack, dart_raw_quote, jsx_can_start, regex_in_expression,
    skip_regex, stack_for_file, string_literals,
};
use crate::detect::scan::{WalkOpts, ignored_path, load_config, walk};
use crate::js::json::{self, Obj, Value};
use crate::js::{
    self, M, Re, S, cat, ch, eq, includes, index_of, index_of_from, is, is_space, lossy, path, s, slice_from, starts_with, starts_with_at,
    sub, sub_from, to_lower, trim, w,
};
use crate::re;

const BRACE_LIMIT: i64 = 4000;

const KINDS: [(&str, &str); 7] = [
    ("link", "links"),
    ("field", "fields"),
    ("handler", "handlers"),
    ("testid", "test ids"),
    ("id", "ids"),
    ("route", "routes"),
    ("file", "files"),
];

const USAGE: &str = "Usage:
  node record.js [paths...]           record the wiring before a treatment
  node record.js --check [paths...]   check that nothing recorded went missing
Options:
  --file <path>   where the record lives (default .unslop-anything/wiring.json)
  --json          print the result as JSON";

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Item {
    pub kind: &'static str,
    pub value: S,
    pub line: i64,
}

fn n(text: &[u16]) -> i64 {
    text.len() as i64
}

fn is_quote(c: Option<u16>) -> bool {
    c == Some(u16::from(b'"')) || c == Some(u16::from(b'\'')) || c == Some(u16::from(b'`'))
}

fn space_at(text: &[u16], i: i64) -> bool {
    ch(text, i).is_some_and(is_space)
}

fn truthy(g: Option<&[u16]>) -> bool {
    g.is_some_and(|g| !g.is_empty())
}

fn close_paren(text: &[u16], at: i64) -> i64 {
    let mut depth = 0;
    let mut quote: Option<u16> = None;
    let mut i = at;
    while i < n(text) && i < at + 4000 {
        let c = ch(text, i);
        if let Some(q) = quote {
            if c == Some(u16::from(b'\\')) {
                i += 1;
            } else if c == Some(q) {
                quote = None;
            }
        } else if is_quote(c) {
            quote = c;
        } else if is(text, i, '(') {
            depth += 1;
        } else if is(text, i, ')') {
            depth -= 1;
            if depth == 0 {
                return i + 1;
            }
        }
        i += 1;
    }
    -1
}

fn callee(expression: &[u16]) -> Option<S> {
    let trimmed = trim(expression);
    let mut body = js::replace(trimmed, &mut re!(r"^async\s+", "y"), w!(""));
    body = js::replace(&body, &mut re!(r"^(?:\([^()]*\)|[A-Za-z_$][\w$]*)\s*=>\s*\{?\s*", "y"), w!(""));
    body = js::replace(&body, &mut re!(r"^function\s*\w*\s*\([^()]*\)\s*\{\s*", "y"), w!(""));
    body = js::replace(&body, &mut re!(r"^\{\s*", "y"), w!(""));
    let param = re!(
        r"^(?:async\s+)?(?:function\s*\w*\s*)?\(\s*([A-Za-z_$][\w$]*)|^(?:async\s+)?([A-Za-z_$][\w$]*)\s*=>",
        "y"
    )
    .exec(trimmed);
    let event: Option<S> = param
        .as_ref()
        .and_then(|p| if truthy(p.g(1)) { p.g(1) } else { p.g(2) }.map(<[u16]>::to_vec));
    if let Some(event) = event.filter(|e| !e.is_empty() && !eq(e, "function")) {
        let mut escaped = S::new();
        for &c in &event {
            if c == u16::from(b'$') {
                escaped.push(u16::from(b'\\'));
            }
            escaped.push(c);
        }
        let source = cat(&[
            w!("^"),
            &escaped,
            w!(r"\??\.(?:preventDefault|stopPropagation)(?:\?\.)?\s*\(\s*\)\s*(?:;\s*|\n\s*)(?=[^\s}])"),
        ]);
        let mut cancel = Re::new(&source, "y");
        while let Some(lead) = {
            cancel.last_index = 0;
            cancel.exec(&body)
        } {
            body = slice_from(&body, lead.s().len() as i64);
        }
    }
    let mut prev = S::new();
    while prev != body {
        prev = body.clone();
        body = js::replace(&body, &mut re!(r"^(?:(?:await|return|void|try)\s+|try[?!]\s*)+", "y"), w!(""));
        body = js::replace(&body, &mut re!(r"^Task(?:\.detached)?\s*(?:\([^()]*\))?\s*\{\s*", "y"), w!(""));
    }
    while re!(r"^if\s*\(", "y").test(&body) {
        let end = close_paren(&body, index_of(&body, w!("(")));
        if end == -1 {
            break;
        }
        body = slice_from(&body, end);
        body = js::replace(&body, &mut re!(r"^\s*(?:\{\s*)?", "y"), w!(""));
        body = js::replace(&body, &mut re!(r"^return(?:@[A-Za-z_$][\w$]*)?\s*(?:;|\r?\n)\s*", "y"), w!(""));
        body = js::replace(&body, &mut re!(r"^(?:await|return|void)\s+", "y"), w!(""));
    }
    if let Some(r) = re!(r"^((?:[A-Za-z_$][\w$.]*)?::[A-Za-z_$][\w$]*)", "y").exec(&body) {
        return r.g(1).map(<[u16]>::to_vec);
    }
    let m = re!(r"^[!]?\s*([A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*)", "y").exec(&body)?;
    Some(js::replace(m.g(1).unwrap_or_default(), &mut re!(r"\?\.", "g"), w!(".")))
}

fn value_after(code: &[u16], at: i64) -> Option<S> {
    let rest = sub_from(code, at);
    if let Some(quoted) = re!(r#"^\s*(["'`])([\s\S]*?)\1"#, "y").exec(rest) {
        return Some(quoted.g(2).unwrap_or_default().to_vec());
    }
    if re!(r"^\s*\{", "y").test(rest) {
        let open = at + index_of(rest, w!("{"));
        let mut depth = 0;
        let mut i = open;
        while i < n(code) && i < open + BRACE_LIMIT {
            if is(code, i, '{') {
                depth += 1;
            } else if is(code, i, '}') {
                depth -= 1;
                if depth == 0 {
                    return Some(js::slice(code, open + 1, i));
                }
            }
            i += 1;
        }
        return None;
    }
    let bare = re!(r"^\s*((?:[A-Za-z_$][\w$.]*)?::[A-Za-z_$][\w$]*|[A-Za-z_$][\w$.]*)", "y").exec(rest)?;
    bare.g(1).map(<[u16]>::to_vec)
}

fn brace_ends(code: &[u16]) -> HashMap<i64, i64> {
    let mut ends = HashMap::new();
    let mut opens: Vec<i64> = Vec::new();
    for i in 0..n(code) {
        if is(code, i, '{') {
            opens.push(i);
        } else if is(code, i, '}')
            && let Some(open) = opens.pop()
            && i - open < BRACE_LIMIT
        {
            ends.insert(open, i);
        }
    }
    ends
}

fn quote_slot(c: u16) -> usize {
    if c == u16::from(b'"') {
        0
    } else if c == u16::from(b'\'') {
        1
    } else {
        2
    }
}

fn expression_brace_ends(code: &[u16]) -> HashMap<i64, i64> {
    let mut ends = HashMap::new();
    let mut opens: Vec<i64> = Vec::new();
    let mut unclosed: [Option<i64>; 3] = [None; 3];
    let len = n(code);
    let mut i = 0;
    while i < len {
        let c = ch(code, i);
        if is(code, i, '{') {
            opens.push(i);
        } else if is(code, i, '}') && !opens.is_empty() {
            let open = opens.pop().unwrap_or_default();
            if i - open < BRACE_LIMIT {
                ends.insert(open, i);
            }
        } else if !opens.is_empty() && is(code, i, '/') && regex_in_expression(code, i) {
            i = skip_regex(code, i) - 1;
        } else if !opens.is_empty() && is_quote(c) && !unclosed[quote_slot(c.unwrap_or_default())].is_some_and(|u| i >= u) {
            let q = c.unwrap_or_default();
            let mut j = i + 1;
            while j < len && ch(code, j) != Some(q) {
                j += if is(code, j, '\\') { 2 } else { 1 };
            }
            if j >= len {
                unclosed[quote_slot(q)] = Some(i);
            } else {
                i = j;
            }
        }
        i += 1;
    }
    ends
}

fn js_quote_end(code: &[u16], from: i64) -> i64 {
    let quote = ch(code, from);
    let mut i = from + 1;
    while i < n(code) {
        if is(code, i, '\\') {
            i += 1;
        } else if ch(code, i) == quote {
            return i + 1;
        } else if is(code, i, '\n') || is(code, i, '\r') {
            return i;
        }
        i += 1;
    }
    n(code)
}

struct JsMarkup {
    tags: HashSet<i64>,
    ends: HashMap<i64, i64>,
    opaque: Vec<(i64, i64)>,
    source: S,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum FrameKind {
    Code,
    Template,
    Tag,
    Text,
}

struct Frame {
    kind: FrameKind,
    braces: Vec<i64>,
    expression: bool,
    start: i64,
    name: Option<S>,
    closing: bool,
}

impl Frame {
    fn code(braces: Vec<i64>, expression: bool) -> Frame {
        Frame {
            kind: FrameKind::Code,
            braces,
            expression,
            start: 0,
            name: None,
            closing: false,
        }
    }
}

fn before_comments(code: &[u16], comments: &IndexMap<i64, i64>, at: i64, space: fn(u16) -> bool) -> i64 {
    let mut before = at;
    let mut i = at;
    while i > 0 {
        if let Some(&from) = comments.get(&i) {
            before = from;
            i = from;
        } else if ch(code, i - 1).is_some_and(space) {
            i -= 1;
        } else {
            break;
        }
    }
    before
}

fn space_or_tab(c: u16) -> bool {
    c == u16::from(b' ') || c == u16::from(b'\t')
}

fn js_markup(code: &[u16], allow_jsx: bool) -> JsMarkup {
    let len = n(code);
    let mut tags = HashSet::new();
    let mut ends = HashMap::new();
    let mut opaque: Vec<(i64, i64)> = Vec::new();
    let mut comments: IndexMap<i64, i64> = IndexMap::new();
    let mut frames = vec![Frame::code(Vec::new(), false)];
    let mut tag = re!(r"<(\/?)([A-Za-z_$][\w$:.-]*)(?=[\s/>])|<(\/?)>", "y");
    let mut text_end = re!(r"[<{]", "g");
    let mut i = 0;
    while i < len {
        let top = frames.len() - 1;
        let kind = frames[top].kind;
        let c = ch(code, i);
        if kind == FrameKind::Template {
            let start = frames[top].start;
            while i < len && !is(code, i, '`') && !starts_with_at(code, w!("${"), i) {
                i += if is(code, i, '\\') { 2 } else { 1 };
            }
            if starts_with_at(code, w!("${"), i) {
                opaque.push((start, i + 1));
                frames.push(Frame::code(vec![i + 1], true));
                i += 2;
            } else {
                i = (i + 1).min(len);
                opaque.push((start, i));
                frames.pop();
            }
            continue;
        }
        if kind == FrameKind::Tag {
            if is(code, i, '"') || is(code, i, '\'') {
                let close = index_of_from(code, &[c.unwrap_or_default()], i + 1);
                let stop = if close == -1 { len } else { close + 1 };
                opaque.push((i, stop));
                i = stop;
                continue;
            }
            if is(code, i, '{') {
                frames.push(Frame::code(vec![i], true));
            } else if is(code, i, '>') {
                let frame = frames.pop().unwrap_or_else(|| Frame::code(Vec::new(), false));
                if frame.closing {
                    if frames.last().is_some_and(|f| f.name == frame.name) {
                        frames.pop();
                    }
                } else {
                    if frame.name.as_ref().is_some_and(|nm| !nm.is_empty()) {
                        tags.insert(frame.start);
                    }
                    if !is(code, i - 1, '/') {
                        frames.push(Frame {
                            kind: FrameKind::Text,
                            braces: Vec::new(),
                            expression: false,
                            start: 0,
                            name: frame.name,
                            closing: false,
                        });
                    }
                }
            } else if is(code, i, '<') {
                frames.pop();
                continue;
            }
        } else {
            if allow_jsx && is(code, i, '<') {
                tag.last_index = i as usize;
                let m = tag.exec(code);
                let before = if comments.is_empty() {
                    i
                } else {
                    before_comments(code, &comments, i, is_space)
                };
                let tail = sub(code, (before - 64).max(0), before);
                let can_start = kind == FrameKind::Text
                    || jsx_can_start(code, before)
                    || re!(r"(?:[;\n]\s*|\bexport\s+default\s*)$").test(tail)
                    || (before != i && includes(sub(code, before, i), w!("\n")));
                if let Some(m) = &m {
                    let last = tag.last_index as i64;
                    if can_start
                        && !(kind == FrameKind::Code
                            && (truthy(m.g(1)) || truthy(m.g(3)) || re!(r"^\s+extends\b", "y").test(sub(code, last, last + 32))))
                    {
                        frames.push(Frame {
                            kind: FrameKind::Tag,
                            braces: Vec::new(),
                            expression: false,
                            start: i,
                            name: Some(m.g(2).unwrap_or_default().to_vec()),
                            closing: truthy(m.g(1)) || truthy(m.g(3)),
                        });
                        i = if truthy(m.g(2)) { last } else { last - 1 };
                        continue;
                    }
                }
            }
            if kind == FrameKind::Text {
                if is(code, i, '{') {
                    frames.push(Frame::code(vec![i], true));
                } else {
                    text_end.last_index = (i + 1) as usize;
                    let stop = text_end.exec(code).map_or(len, |m| m.idx());
                    opaque.push((i, stop));
                    i = stop;
                    continue;
                }
            } else if is(code, i, '`') {
                frames.push(Frame {
                    kind: FrameKind::Template,
                    braces: Vec::new(),
                    expression: false,
                    start: i,
                    name: None,
                    closing: false,
                });
                i += 1;
                continue;
            } else if is(code, i, '/') && (is(code, i + 1, '/') || is(code, i + 1, '*')) {
                let line = is(code, i + 1, '/');
                let end = index_of_from(code, if line { w!("\n") } else { w!("*/") }, i + 2);
                let stop = if end == -1 { len } else { end + if line { 0 } else { 2 } };
                comments.insert(stop, i);
                opaque.push((i, stop));
                i = stop;
                continue;
            } else if is(code, i, '"')
                || is(code, i, '\'')
                || (is(code, i, '/')
                    && regex_in_expression(
                        code,
                        if comments.is_empty() {
                            i
                        } else {
                            before_comments(code, &comments, i, space_or_tab)
                        },
                    ))
            {
                let stop = if is(code, i, '/') {
                    skip_regex(code, i)
                } else {
                    js_quote_end(code, i)
                };
                opaque.push((i, stop));
                i = stop;
                continue;
            } else if is(code, i, '{') {
                frames[top].braces.push(i);
            } else if is(code, i, '}') && !frames[top].braces.is_empty() {
                let open = frames[top].braces.pop().unwrap_or_default();
                if i - open < BRACE_LIMIT {
                    ends.insert(open, i);
                }
                if frames[top].expression && frames[top].braces.is_empty() {
                    frames.pop();
                    if let Some(parent) = frames.last_mut()
                        && parent.kind == FrameKind::Template
                    {
                        parent.start = i + 1;
                    }
                }
            }
        }
        i += 1;
    }
    let mut source = S::new();
    let mut start = 0;
    for (&to, &from) in &comments {
        source.extend_from_slice(sub(code, start, from));
        source.extend(sub(code, from, to).iter().map(|&c| {
            if c == u16::from(b'\r') || c == u16::from(b'\n') {
                c
            } else {
                u16::from(b' ')
            }
        }));
        start = to;
    }
    source.extend_from_slice(sub_from(code, start));
    JsMarkup {
        tags,
        ends,
        opaque,
        source,
    }
}

fn closure_body(code: &[u16], at: i64) -> Option<S> {
    let head = re!(r"^\([^()]*\)\s*(?:async\s*)?(?:=>|\{)\s*", "y").exec(sub(code, at, at + 200))?;
    Some(js::slice(code, at + head.s().len() as i64, at + 200))
}

fn route_tag_props(code: &[u16], from: i64, prop: &str, ends: Option<&HashMap<i64, i64>>) -> Option<(S, i64)> {
    let source = format!(r"(?:^|\s)(?:(?:v-bind:|:)?{prop}|\[(?:attr\.)?{prop}\])\s*=\s*$");
    let mut before = Re::new(&s(&source), "");
    let mut top = S::new();
    let mut depth = 0;
    let mut q: Option<u16> = None;
    let mut keep_q = false;
    let mut keep_brace = false;
    let len = n(code);
    let mut i = from;
    while i < len {
        'body: {
            let c = ch(code, i);
            let cu = c.unwrap_or_default();
            if let Some(quote) = q {
                if keep_q {
                    top.push(cu);
                }
                if c == Some(u16::from(b'\\')) {
                    if keep_q && i + 1 < len {
                        top.push(ch(code, i + 1).unwrap_or_default());
                    }
                    i += 1;
                    break 'body;
                }
                if c == Some(quote) {
                    q = None;
                    keep_q = false;
                }
                break 'body;
            }
            if is_quote(c) {
                keep_q = (depth == 0 && before.test(&top)) || keep_brace;
                if keep_q {
                    top.push(cu);
                }
                q = c;
                break 'body;
            }
            if is(code, i, '{') {
                if let Some(&end) = ends.and_then(|e| e.get(&i)) {
                    if depth == 0 && before.test(&top) {
                        top.extend_from_slice(sub(code, i, end + 1));
                    } else {
                        top.push(u16::from(b' '));
                    }
                    i = end;
                    break 'body;
                }
                if depth == 0 {
                    keep_brace = before.test(&top);
                }
                if keep_brace {
                    top.push(cu);
                }
                depth += 1;
                break 'body;
            }
            if is(code, i, '}') {
                if depth > 0 {
                    depth -= 1;
                    if keep_brace {
                        top.push(cu);
                        if depth == 0 {
                            keep_brace = false;
                        }
                    } else if depth == 0 {
                        top.push(u16::from(b' '));
                    }
                }
                break 'body;
            }
            if depth == 0 {
                if is(code, i, '>') {
                    return Some((top, i));
                }
                top.push(cu);
            } else if keep_brace {
                top.push(cu);
            }
        }
        i += 1;
    }
    None
}

fn object_link_value(value: &[u16]) -> Option<S> {
    if n(value) > BRACE_LIMIT {
        return None;
    }
    let object = re!(r"^\s*\{([\s\S]*)\}\s*$", "y").exec(value)?;
    let body = object.g(1).unwrap_or_default();
    let mut destinations: IndexMap<S, Option<S>> = IndexMap::new();
    let mut depth = 0;
    let mut start = 0;
    let read_entry = |destinations: &mut IndexMap<S, Option<S>>, start: i64, end: i64| {
        let entry = trim(sub(body, start, end));
        if re!(r"^(?:\.\.\.|(?:(?:get|set|async)\s+|(?:async\s*)?\*\s*)?\[)", "y").test(entry) {
            destinations.clear();
        } else {
            let Some(key) = re!(
                r#"^(?:(?:get|set|async)\s+|(?:async\s*)?\*\s*)?(?:(name|path|pathname)|"(name|path|pathname)"|'(name|path|pathname)')(?=\s*(?:[:(]|$))"#, "y")
            .exec(entry) else {
                return;
            };
            let literal = re!(r#"^\s*:\s*(["'`])([^"'\x60\s{}\\]+)\1\s*$"#, "y").exec(sub_from(entry, key.s().len() as i64));
            let name = key.g(1).or(key.g(2)).or(key.g(3)).unwrap_or_default().to_vec();
            destinations.insert(name, literal.and_then(|l| l.g(2).map(<[u16]>::to_vec)));
        }
    };
    let len = n(body);
    let mut i = 0;
    while i < len {
        let c = ch(body, i);
        if is_quote(c) {
            i += 1;
            while i < len {
                if is(body, i, '\\') {
                    i += 1;
                } else if ch(body, i) == c {
                    break;
                }
                i += 1;
            }
        } else if is(body, i, '/') && regex_in_expression(body, i) {
            i = skip_regex(body, i) - 1;
        } else if is(body, i, '{') || is(body, i, '[') || is(body, i, '(') {
            depth += 1;
        } else if is(body, i, '}') || is(body, i, ']') || is(body, i, ')') {
            depth -= 1;
            if depth < 0 {
                return None;
            }
        } else if is(body, i, ',') && depth == 0 {
            read_entry(&mut destinations, start, i);
            start = i + 1;
        }
        i += 1;
    }
    if depth != 0 {
        return None;
    }
    read_entry(&mut destinations, start, len);
    let mut values = destinations.values();
    let first = values.next()?.clone()?;
    if values.all(|v| v.as_ref() == Some(&first)) {
        Some(first)
    } else {
        None
    }
}

struct Adder {
    items: Vec<Item>,
    starts: Vec<i64>,
}

impl Adder {
    fn line_of(&self, index: i64) -> i64 {
        let mut lo = 0i64;
        let mut hi = self.starts.len() as i64 - 1;
        while lo < hi {
            let mid = (lo + hi + 1) >> 1;
            if self.starts[mid as usize] <= index {
                lo = mid;
            } else {
                hi = mid - 1;
            }
        }
        lo + 1
    }

    fn add(&mut self, kind: &'static str, value: Option<&[u16]>, index: i64) {
        let v = trim(value.unwrap_or_default());
        if !v.is_empty() && v.len() <= 200 && !re!(r"\$\{|\{\{").test(v) {
            let line = self.line_of(index);
            self.items.push(Item {
                kind,
                value: v.to_vec(),
                line,
            });
        }
    }
}

fn angular_redirects(code: &[u16], file: &[u16], add: &mut Adder) {
    let mut spans: HashMap<i64, i64> = HashMap::new();
    let literals = string_literals(
        code,
        "js",
        StringLiteralsOpts {
            skip_js_regex: true,
            regex_spans: Some(&mut spans),
        },
    );
    let mut literal_starts: HashSet<i64> = HashSet::new();
    for lit in &literals {
        spans.insert(lit.start, lit.from + n(&lit.contents) + i64::from(lit.closed));
        if lit.closed {
            literal_starts.insert(lit.from);
        }
    }

    let angular_source = re!(r"(?:^|[./\\-])(?:routes|routing)(?:\.module)?\.[cm]?[jt]sx?$").test(file)
        || literals.iter().any(|lit| eq(&lit.contents, "@angular/router"));
    let mut routes_types: HashSet<S> = HashSet::new();
    routes_types.insert(s("Routes"));
    for m in js::match_all(
        code,
        &re!(r#"\bimport\s+(?:type\s+)?\{([^{}]*)\}\s*from\s*(["'])@angular\/router\2"#, "dg"),
    ) {
        let quote_at = m.end as i64 - 17;
        if !literal_starts.contains(&(quote_at + 1)) {
            continue;
        }
        for specifier in js::split(m.g(1).unwrap_or_default(), w!(",")) {
            if let Some(alias) = re!(r"^\s*(?:type\s+)?Routes\s+as\s+([A-Za-z_$][\w$]*)\s*$", "y").exec(&specifier) {
                routes_types.insert(alias.g(1).unwrap_or_default().to_vec());
            }
        }
    }

    let mut route_arrays: HashSet<i64> = HashSet::new();
    for m in js::match_all(
        code,
        &re!(
            r"\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::\s*([A-Za-z_$][\w$]*(?:\s*\[\s*\])?))?\s*=\s*(\[)",
            "dg"
        ),
    ) {
        let is_routes = match m.g(2).filter(|t| !t.is_empty()) {
            Some(ty) => routes_types.contains(ty) || re!(r"^Route\s*\[\s*\]$", "y").test(ty),
            None => angular_source && re!(r"^(?:routes|[\w$]+Routes)$", "y").test(m.g(1).unwrap_or_default()),
        };
        if is_routes {
            route_arrays.insert(m.end as i64 - 1);
        }
    }
    if angular_source {
        for m in js::match_all(
            code,
            &re!(
                r"(?<![\w$.])(?:provideRouter|RouterModule\s*\.\s*for(?:Root|Child))\s*\(\s*(\[)",
                "dg"
            ),
        ) {
            route_arrays.insert(m.end as i64 - 1);
        }
    }
    if route_arrays.is_empty() {
        return;
    }

    let mut children: HashSet<i64> = HashSet::new();
    for m in js::match_all(code, &re!(r#"(?<=[{,])\s*(?:children|"children"|'children')\s*:\s*(\[)"#, "dg")) {
        children.insert(m.end as i64 - 1);
    }
    let mut links: HashMap<i64, S> = HashMap::new();
    for m in js::match_all(
        code,
        &re!(
            r#"(?<=[{,])\s*(redirectTo|"redirectTo"|'redirectTo')\s*:\s*(["'\x60])([^"'\x60\s{}\\]+)\2(?=\s*(?:as\s+const\s*)?[,}])"#,
            "dg"
        ),
    ) {
        let value = m.g(3).unwrap_or_default();
        let value_at = m.end as i64 - 1 - n(value);
        if literal_starts.contains(&value_at) {
            let lead = m.s().iter().take_while(|&&c| is_space(c)).count() as i64;
            links.insert(m.idx() + lead, value.to_vec());
        }
    }
    if links.is_empty() {
        return;
    }

    struct Open {
        close: u16,
        route_array: bool,
        route: bool,
    }
    let mut stack: Vec<Open> = Vec::new();
    let len = n(code);
    let mut i = 0;
    while i < len {
        'body: {
            let parent_route = stack.last().is_some_and(|p| p.route);
            let parent_route_array = stack.last().is_some_and(|p| p.route_array);
            let parent_close = stack.last().map(|p| p.close);
            if parent_route && let Some(link) = links.get(&i) {
                add.add("link", Some(link), i);
            }
            if let Some(&end) = spans.get(&i) {
                i = end - 1;
                break 'body;
            }
            let c = ch(code, i);
            if is(code, i, '[') {
                stack.push(Open {
                    close: u16::from(b']'),
                    route_array: route_arrays.contains(&i) || (parent_route && children.contains(&i)),
                    route: false,
                });
            } else if is(code, i, '{') {
                stack.push(Open {
                    close: u16::from(b'}'),
                    route_array: false,
                    route: parent_route_array,
                });
            } else if is(code, i, '(') {
                stack.push(Open {
                    close: u16::from(b')'),
                    route_array: false,
                    route: false,
                });
            } else if c.is_some() && c == parent_close {
                stack.pop();
            }
        }
        i += 1;
    }
}

fn each(re: &Re, source: &[u16], f: &mut dyn FnMut(&M)) {
    let mut g = re.with_global();
    while let Some(m) = g.exec(source) {
        f(&m);
        if m.is_empty() {
            g.last_index += 1;
        }
    }
}

fn handler(code: &[u16], add: &mut Adder, label: &[u16], at: i64, index: i64) {
    let value = closure_body(code, at).or_else(|| value_after(code, at));
    let name = value.and_then(|v| callee(&js::replace(&v, &mut re!(r"^\(\)\s*(?:=>|\{)?\s*", "y"), w!(""))));
    if let Some(name) = name
        && !name.is_empty()
        && !re!(r"^(?:true|false|null|nil)$", "y").test(&name)
    {
        add.add("handler", Some(&cat(&[label, w!(" "), &name])), index);
    }
}

fn literal_end(lit: &crate::detect::helpers::StrLit) -> i64 {
    if lit.closed {
        lit.from + n(&lit.contents) + (lit.from - lit.start)
    } else {
        lit.from + n(&lit.contents)
    }
}

fn mask_literals(code: &[u16], literals: &[crate::detect::helpers::StrLit]) -> S {
    let mut masked = code.to_vec();
    for lit in literals {
        let end = literal_end(lit);
        let mut k = lit.start;
        while k < end {
            let ku = k as usize;
            if ku < masked.len() {
                if masked[ku] != u16::from(b'\n') {
                    masked[ku] = u16::from(b' ');
                }
            } else {
                masked.push(u16::from(b' '));
            }
            k += 1;
        }
    }
    masked
}

fn markup_kind(name: &[u16]) -> Option<&'static str> {
    const NAMES: [(&str, &str); 21] = [
        ("href", "link"),
        ("action", "link"),
        ("formaction", "link"),
        ("id", "id"),
        ("data-testid", "testid"),
        ("data-test-id", "testid"),
        ("data-test", "testid"),
        ("data-cy", "testid"),
        ("data-qa", "testid"),
        ("data-e2e", "testid"),
        ("testid", "testid"),
        ("hx-get", "link"),
        ("data-hx-get", "link"),
        ("hx-post", "link"),
        ("data-hx-post", "link"),
        ("hx-put", "link"),
        ("data-hx-put", "link"),
        ("hx-patch", "link"),
        ("data-hx-patch", "link"),
        ("hx-delete", "link"),
        ("data-hx-delete", "link"),
    ];
    NAMES.iter().find(|(k, _)| eq(name, k)).map(|(_, v)| *v)
}

pub fn extract(text: &[u16], file: &[u16]) -> Vec<Item> {
    let Some(stack) = stack_for_file(file) else {
        return Vec::new();
    };
    let code = blank_comments(&blank_template_comments(text, file), comment_stack(file, stack), Some(file));
    let code = &code[..];
    let len = n(code);
    let mut starts = vec![0i64];
    for i in 0..len {
        if is(code, i, '\n') {
            starts.push(i + 1);
        }
    }
    let mut adder = Adder { items: Vec::new(), starts };
    let add = &mut adder;

    each(
        &re!(
            r#"(?<![\w:-])(?:href|to|routerLink|:href|:to|v-bind:href|v-bind:to)\s*=\s*(?:(["'`])([^"'`\s{}]+)\1|\{\s*(["'`])([^"'`\s{}]+)\3(?!\s*[+.]))"#
        ),
        code,
        &mut |m| add.add("link", m.g(2).or(m.g(4)), m.idx()),
    );
    each(
        &re!(r#"(?<![\w:-])(?:(?:v-bind:|:)(?:href|to)|\[(?:attr\.)?href\])\s*=\s*(?:"\s*'([^'\s{}]+)'\s*"|'\s*"([^"\s{}]+)"\s*')"#),
        code,
        &mut |m| add.add("link", m.g(1).or(m.g(2)), m.idx()),
    );
    each(
        &re!(
            r#"(?<![\w:.-])(?:data-)?hx-(?:get|post|put|patch|delete)\s*=\s*(?:(["'`])([^"'`\s{}]+)\1|\{\s*(["'`])([^"'`\s{}]+)\3(?!\s*[+.]))"#
        ),
        code,
        &mut |m| add.add("link", m.g(2).or(m.g(4)), m.idx()),
    );
    each(
        &re!(r#"(?<![\w:-])\[routerLink\]\s*=\s*(?:(["'`])([^"'`\s{}[][^"'`\s{}]*)\1|\{\s*(["'`])([^"'`\s{}[][^"'`\s{}]*)\3(?!\s*[+.]))"#),
        code,
        &mut |m| add.add("link", m.g(2).or(m.g(4)), m.idx()),
    );
    each(
        &re!(r#"(?<![\w:-])\[routerLink\]\s*=\s*["']\s*\[\s*["'`]([^"'`\s{}]+)["'`]"#),
        code,
        &mut |m| add.add("link", m.g(1), m.idx()),
    );
    each(
        &re!(r#"(?<![\w:-])\[routerLink\]\s*=\s*(?:"\s*'([^'\s{}]+)'\s*"|'\s*"([^"\s{}]+)"\s*')"#),
        code,
        &mut |m| add.add("link", m.g(1).or(m.g(2)), m.idx()),
    );
    each(
        &re!(
            r#"(?:\b(?:navigate|navigateByUrl|navigateTo|createUrlTree)|(?<![\w$])(?:\$?\w*[Rr]outer|navigation|history)\s*\??\.\s*(?:push|replace))\s*\(\s*\[?\s*["'`]([^"'`\s]+)["'`](?!\s*[+.])"#
        ),
        code,
        &mut |m| add.add("link", m.g(1), m.idx()),
    );
    each(
        &re!(r#"(?<![\w$.]|\.\s+)(?:navigate|redirect)\s*\(\s*\{\s*(?:to|pathname)\s*:\s*["'`]([^"'`\s]+)["'`](?!\s*[+.])"#),
        code,
        &mut |m| add.add("link", m.g(1), m.idx()),
    );
    each(
        &re!(
            r#"(?<![\w$.]|\.\s+)(?:redirect|permanentRedirect)\s*\(\s*(?:\d{3}\s*,\s*)?["'`](\/[^"'`\s]*)["'`](?=\s*(?:(?:as|satisfies)\s+[\w$]+(?:\.[\w$]+)*(?:\s*<(?:[^<>()]|<[^<>()]*>)*>)?\s*)?[,)])"#
        ),
        code,
        &mut |m| add.add("link", m.g(1), m.idx()),
    );
    each(
        &re!(r#"(?<![\w$.])NextResponse\s*\.\s*(?:redirect|rewrite)\s*\(\s*new\s+URL\s*\(\s*["'`](\/[^"'`\s]*)["'`](?=\s*[,)])"#),
        code,
        &mut |m| add.add("link", m.g(1), m.idx()),
    );
    each(
        &re!(r#"(?<![\w$.])(?:window\.)?location\s*\.\s*(?:assign|replace)\s*\(\s*["'`]([^"'`\s]+)["'`](?!\s*[+.])"#),
        code,
        &mut |m| add.add("link", m.g(1), m.idx()),
    );
    each(
        &re!(r#"(?<![\w$.])(?:window\.)?location\s*=(?!=)\s*["'`]([^"'`\s]+)["'`](?!\s*[+.])"#),
        code,
        &mut |m| add.add("link", m.g(1), m.idx()),
    );
    each(
        &re!(
            r#"(?<![\w$.])(?:window\.)?history\s*\.\s*(?:pushState|replaceState)\s*\([^,()]+,[^,()]+,\s*["'`]([^"'`\s]+)["'`](?!\s*[+.])"#
        ),
        code,
        &mut |m| add.add("link", m.g(1), m.idx()),
    );
    each(
        &re!(r#"(?<![\w$.])window\s*\.\s*open\s*\(\s*["'`]([^"'`\s]+)["'`](?!\s*[+.])"#),
        code,
        &mut |m| add.add("link", m.g(1), m.idx()),
    );
    let mut link_expressions: Vec<(i64, i64)> = Vec::new();
    each(
        &re!(
            r#"(?<![\w$])(?:\$?\w*[Rr]outer|navigation|history)\s*\??\.\s*(?:push|replace)\s*\(\s*\{\s*(?:path|pathname|name)\s*:\s*["'`]([^"'`\s]+)["'`](?!\s*[+.])"#
        ),
        code,
        &mut |m| {
            link_expressions.push((m.idx(), m.idx() + m.s().len() as i64));
            add.add("link", m.g(1), m.idx());
        },
    );

    if stack == "js" && includes(code, w!("redirectTo")) {
        angular_redirects(code, file, add);
    }

    if re!(r#"["']\$app\/navigation["']"#).test(code) {
        each(&re!(r#"(?<![\w$.])goto\s*\(\s*["'`]([^"'`\s]+)["'`](?!\s*[+.])"#), code, &mut |m| {
            add.add("link", m.g(1), m.idx())
        });
    }

    if stack == "dart" {
        each(
            &re!(
                r#"(?:\bNavigator\s*\.\s*(?:of\s*\([^()]*\)\s*\.\s*)?(?:pushNamed|pushReplacementNamed|pushNamedAndRemoveUntil|popAndPushNamed|restorablePushNamed)\s*\(\s*(?:\w+\s*,\s*)?|(?<![\w$.])(?:context|GoRouter\s*\.\s*of\s*\(\s*\w+\s*\))\s*\.\s*(?:go|goNamed|push|pushNamed|pushReplacement|pushReplacementNamed|replace|replaceNamed)\s*\(\s*)["']([^"'\s]+)["'](?=\s*[,)])"#
            ),
            code,
            &mut |m| add.add("link", m.g(1), m.idx()),
        );
        let mut type_arg_ends: Option<HashMap<i64, i64>> = None;
        let mut restorable_args = re!(
            r#"\(\s*(?:[A-Za-z_]\w*(?:\s*\.\s*[A-Za-z_]\w*)*\s*,\s*)?(?:r(?:"([^"\s]+)"|'([^'\s]+)')|"([^"\s$]+)"|'([^'\s$]+)')(?=\s*[,)])"#,
            "y"
        );
        each(
            &re!(
                r"\bNavigator\s*\.\s*(?:of\s*\([^()]*\)\s*\.\s*)?(?:restorablePushReplacementNamed|restorablePushNamedAndRemoveUntil|restorablePopAndPushNamed)\b"
            ),
            code,
            &mut |m| {
                let mut i = m.idx() + m.s().len() as i64;
                while i < len && space_at(code, i) {
                    i += 1;
                }
                if is(code, i, '<') {
                    let ends = type_arg_ends.get_or_insert_with(|| {
                        let mut ends = HashMap::new();
                        let mut opens: Vec<i64> = Vec::new();
                        for token in js::match_all(code, &re!(r"[<>;(]", "g")) {
                            if eq(token.s(), "<") {
                                opens.push(token.idx());
                            } else if eq(token.s(), ">") {
                                if let Some(open) = opens.pop() {
                                    ends.insert(open, token.idx() + 1);
                                }
                            } else {
                                opens.clear();
                            }
                        }
                        ends
                    });
                    let Some(&end) = ends.get(&i) else {
                        return;
                    };
                    i = end;
                    while i < len && space_at(code, i) {
                        i += 1;
                    }
                }
                restorable_args.last_index = i as usize;
                let args = restorable_args.exec(code);
                let route = args.as_ref().and_then(|a| a.g(1).or(a.g(2)).or(a.g(3)).or(a.g(4)));
                if truthy(route) {
                    add.add("link", route, m.idx());
                }
            },
        );
        each(
            &re!(
                r#"(?<![\w$.]|\.\s+)Get\s*\.\s*(?:toNamed|offNamed|offAllNamed|offAndToNamed)\s*(?:<(?:[^<>()]|<[^<>()]*>)*>\s*)?\(\s*["']([^"'\s$]+)["'](?=\s*[,)])"#
            ),
            code,
            &mut |m| add.add("link", m.g(1), m.idx()),
        );
    }

    let mut field_unclosed = false;
    let mut field_end = -1;
    each(
        &re!(
            r"<(?:(?:input|select|textarea|Input|Select|Textarea|TextField|TextInput|Checkbox|CheckboxGroup|Radio|RadioGroup|Switch)\b|(?:PasswordInput|NumberInput|MultiSelect)\b(?!-|\s*\.)|(?:FormField|Controller|Field|FastField|Form\.Item|Form\.Control|Form\.Select|Form\.Check|a-form-item)\b(?![.-]))"
        ),
        code,
        &mut |m| {
            if field_unclosed || m.idx() < field_end {
                return;
            }
            let Some((top, end)) = route_tag_props(code, m.idx() + m.s().len() as i64, "name", None) else {
                field_unclosed = true;
                return;
            };
            field_end = end;
            if let Some(f) = re!(r#"(?:^|\s)(?:(?:v-bind:|:)?name|\[(?:attr\.)?name\])\s*=\s*(?:\{?\s*["'`]([^"'`]+)["'`]|"\s*'([^']+)'\s*"|'\s*"([^"]+)"\s*')"#).exec(&top) {
                add.add("field", f.g(1).or(f.g(2)).or(f.g(3)), m.idx());
            }
        },
    );
    each(
        &re!(
            r#"(?<![\w-])(?:formControlName|v-model(?::[\w-]+)?(?:\.[\w]+)*|\[\(ngModel\)\]|bind:value|bind:checked|bind:group)\s*=\s*\{?\s*["'`]?([\w$.[\]]+)"#
        ),
        code,
        &mut |m| add.add("field", m.g(1), m.idx()),
    );
    each(
        &re!(r#"(?<![\w-])\[formControlName\]\s*=\s*(?:"\s*'([^'\s{}]+)'\s*"|'\s*"([^"\s{}]+)"\s*')"#),
        code,
        &mut |m| add.add("field", m.g(1).or(m.g(2)), m.idx()),
    );
    each(&re!(r#"\bregister\(\s*["'`]([^"'`]+)["'`](?=\s*[,)])"#), code, &mut |m| {
        add.add("field", m.g(1), m.idx())
    });
    each(
        &re!(r#"\b(?:getInputProps\s*\(|getFieldProps\s*\(\s*(?:\{\s*name\s*:\s*)?)\s*["'`]([^"'`]+)["'`](?=\s*[,)}])"#),
        code,
        &mut |m| add.add("field", m.g(1), m.idx()),
    );
    each(&re!(r#"\buseField\s*\(\s*["'`]([^"'`]+)["'`]\s*[,)]"#), code, &mut |m| {
        add.add("field", m.g(1), m.idx())
    });

    let wire = r"wire:(?!(?:model|key|loading|target|navigate|ignore|dirty|offline|transition|stream|replace|confirm|show|text|cloak|current|ref|id)(?![\w-]))[a-z][\w.-]*";
    let handler_names = format!(r"on[A-Z]\w*\$?|@[a-z][\w.:-]*|v-on:[a-z][\w.-]*|x-on:[a-z][\w.:-]*|{wire}|on:[a-z][\w|]*|\([a-z][\w.]*\)");
    let handler_attr = Re::new(
        &s(&format!(
            r"(?<![\w.:-])({})\s*=\s*",
            if stack == "web" {
                format!("{handler_names}|on[a-z]{{4,}}")
            } else {
                handler_names.clone()
            }
        )),
        "",
    );
    if stack == "js" || stack == "web" {
        each(&handler_attr, code, &mut |m| {
            let value = value_after(code, m.idx() + m.s().len() as i64);
            let name = value.and_then(|v| callee(&v));
            if let Some(name) = name.filter(|nm| !nm.is_empty()) {
                add.add("handler", Some(&cat(&[m.g(1).unwrap_or_default(), w!(" "), &name])), m.idx());
            }
        });
    }
    if stack == "swift" || stack == "kotlin" || stack == "dart" {
        let mut paren_unclosed = -1;
        each(
            &re!(
                r"\b(onTapGesture|onLongPressGesture|onPressed|onTap|onDoubleTap|onLongPress|onChanged|onSubmitted|onFieldSubmitted|onEditingComplete|onSaved|onRefresh|onSelected|onDestinationSelected|onDismissed|onReorder|onStepTapped|onStepContinue|onStepCancel|onClick|onLongClick|clickable|onValueChange|onCheckedChange|onDismissRequest|action)\b\s*[:=]?\s*(?=[{A-Za-z_(]|::)"
            ),
            code,
            &mut |m| {
                let mut at = m.idx() + m.s().len() as i64;
                let label = m.g(1).unwrap_or_default();
                let assigned = re!(r"[:=]").test(m.s());
                if is(code, at, '(') && !assigned && re!(r"[\w$>?\]]\s+$").test(sub(code, (m.idx() - 40).max(0), m.idx())) {
                    return;
                }
                if eq(label, "clickable") || eq(label, "onLongClick") {
                    if eq(label, "clickable") && !re!(r"\.\s*$").test(sub(code, (m.idx() - 20).max(0), m.idx())) {
                        return;
                    }
                    if is(code, at, '(') && !assigned {
                        if at < paren_unclosed {
                            return;
                        }
                        let end = close_paren(code, at);
                        if end == -1 {
                            paren_unclosed = at + 4000;
                        }
                        if end == -1 || (eq(label, "clickable") && re!(r"\bonClick\s*=").test(sub(code, at, end))) {
                            return;
                        }
                        at = end;
                        while at < len && space_at(code, at) {
                            at += 1;
                        }
                        if !is(code, at, '{') {
                            return;
                        }
                    } else if eq(label, "clickable") && !is(code, at, '{') {
                        return;
                    }
                }
                handler(code, add, label, at, m.idx());
            },
        );
        if stack == "swift" {
            each(
                &re!(r"\baction\s*:\s*#selector\s*\(\s*(?:[A-Za-z_]\w*\s*\.\s*)*([A-Za-z_]\w*)"),
                code,
                &mut |m| add.add("handler", Some(&cat(&[w!("action "), m.g(1).unwrap_or_default()])), m.idx()),
            );
            if re!(r"\btext\s*:\s*\$").test(code) {
                let mut in_string = vec![0u8; code.len()];
                for lit in string_literals(code, "swift", StringLiteralsOpts::default()) {
                    let end = literal_end(&lit).clamp(0, len);
                    let start = lit.start.clamp(0, len);
                    if start < end {
                        in_string[start as usize..end as usize].fill(1);
                    }
                }
                let in_str = |k: i64| k >= 0 && k < len && in_string[k as usize] != 0;
                let name = r"[\p{L}\p{Nl}_][\p{L}\p{N}\p{M}_]*(?:\[[^\[\]\n]{0,200}\])*";
                let mut binding = Re::new(&s(&format!(r"\btext\s*:\s*\$({name}(?:[ \t]*\.[ \t]*{name})*)")), "u");
                let mut skip_until = 0;
                each(
                    &re!(r"(?:\b(?:TextField|SecureField|TextEditor)|\.\s*searchable)\s*\("),
                    code,
                    &mut |m| {
                        let at = m.idx() + m.s().len() as i64 - 1;
                        if in_str(m.idx()) || at < skip_until {
                            return;
                        }
                        let end = close_paren(code, at);
                        skip_until = if end == -1 { at + 4000 } else { end };
                        if let Some(b) = binding.exec(sub(code, at, skip_until))
                            && !in_str(at + b.idx())
                        {
                            let field = js::replace(b.g(1).unwrap_or_default(), &mut re!(r"[ \t]*\.[ \t]*", "g"), w!("."));
                            add.add("field", Some(&field), at + b.idx());
                        }
                    },
                );
            }
            let mut ends: Option<HashMap<i64, i64>> = None;
            each(&re!(r"\.\s*(onSubmit|refreshable|onDelete|onMove)\b\s*(?=[{(])"), code, &mut |m| {
                let label = m.g(1).unwrap_or_default();
                let mut at = m.idx() + m.s().len() as i64;
                if is(code, at, '(') && (eq(label, "onDelete") || eq(label, "onMove")) {
                    let Some(perform) = re!(r"^\(\s*perform\s*:\s*", "y").exec(sub(code, at, at + 200)) else {
                        return;
                    };
                    at += perform.s().len() as i64;
                }
                if !is(code, at, '{') {
                    return handler(code, add, label, at, m.idx());
                }
                let ends = ends.get_or_insert_with(|| brace_ends(code));
                let body = ends.get(&at).map(|&end| {
                    js::replace(
                        sub(code, at + 1, end),
                        &mut re!(
                            r"^\s*(?:\[[^\]]*\]\s*)?(?:\([^()]*\)|[A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)?\s*\bin\s+",
                            "y"
                        ),
                        w!(""),
                    )
                });
                let name = body.and_then(|b| callee(&b));
                if let Some(name) = name
                    && !name.is_empty()
                    && !re!(r"^(?:true|false|null|nil)$", "y").test(&name)
                {
                    add.add("handler", Some(&cat(&[label, w!(" "), &name])), m.idx());
                }
            });
        }
        if stack == "kotlin" && re!(r"setOn(?:LongClick|Click|CheckedChange)Listener").test(code) {
            let text = mask_literals(code, &string_literals(code, "kotlin", StringLiteralsOpts::default()));
            let text = &text[..];
            let ends = brace_ends(text);
            let mut listener = re!(
                r"\.\s*(setOnClickListener|setOnLongClickListener|setOnCheckedChangeListener)\s*(?=[{(]|[A-Za-z_]\w*@\s*\{)",
                "g"
            );
            while let Some(m) = listener.exec(text) {
                let at = m.idx() + m.s().len() as i64;
                let mut open = at;
                if is(text, open, '(') {
                    let empty_paren = re!(r"^\(\s*\)\s*(?=(?:[A-Za-z_]\w*@\s*)?\{)", "y").exec(sub(text, open, open + 200));
                    open += match empty_paren {
                        Some(e) => e.s().len() as i64,
                        None => re!(r"^\(\s*", "y").exec(sub_from(text, open)).map_or(0, |p| p.s().len() as i64),
                    };
                }
                if let Some(sam) = re!(r"^(?:(?:[A-Za-z_]\w*\.)*(?:OnClickListener|OnLongClickListener|OnCheckedChangeListener)\b\s*(?:\(\s*(?=[A-Za-z_:]|\{)|\s*(?=(?:[A-Za-z_]\w*@\s*)?\{))|[A-Z]\w*\s*(?:\(\s*)?(?=(?:[A-Za-z_]\w*@\s*)?\{))", "y").exec(sub(text, open, open + 200)) {
                    open += sam.s().len() as i64;
                }
                if let Some(label) = re!(r"^[A-Za-z_]\w*@\s*(?=\{)", "y").exec(sub(text, open, open + 200)) {
                    open += label.s().len() as i64;
                }
                let value = if is(text, open, '{') {
                    ends.get(&open).map(|&end| {
                        js::replace(
                            sub(text, open + 1, end),
                            &mut re!(
                                r"^\s*(?:[A-Za-z_]\w*\s*(?::\s*[\w.?]+\s*)?(?:,\s*[A-Za-z_]\w*\s*(?::\s*[\w.?]+\s*)?)*)?->",
                                "y"
                            ),
                            w!(""),
                        )
                    })
                } else {
                    value_after(text, open)
                };
                let name = value.and_then(|v| callee(&v));
                if let Some(name) = name
                    && !name.is_empty()
                    && !re!(r"^(?:true|false|null|this)$", "y").test(&name)
                {
                    add.add("handler", Some(&cat(&[m.g(1).unwrap_or_default(), w!(" "), &name])), m.idx());
                }
            }
        }
    }

    if stack == "swift" {
        let mut ends: Option<HashMap<i64, i64>> = None;
        each(&re!(r"\bButton\s*(\((?:[^()]|\([^()]*\))*\))?\s*(?=\{)"), code, &mut |m| {
            if let Some(args) = m.g(1).filter(|a| !a.is_empty())
                && re!(r"\baction\s*:").test(args)
            {
                return;
            }
            let ends = ends.get_or_insert_with(|| brace_ends(code));
            let open = m.idx() + m.s().len() as i64;
            let Some(&end) = ends.get(&open) else {
                return;
            };
            if let Some(name) = callee(sub(code, open + 1, end)).filter(|nm| !nm.is_empty()) {
                add.add("handler", Some(&cat(&[w!("action "), &name])), m.idx());
            }
        });
    }

    each(
        &re!(
            r#"(?<![\w-])(?:data-testid|data-test-id|data-test|data-cy|data-qa|data-e2e|testID|testId)\s*=\s*(?:(["'`])([^"'`]+)\1|\{\s*(["'`])([^"'`]+)\3\s*\})"#
        ),
        code,
        &mut |m| add.add("testid", m.g(2).or(m.g(4)), m.idx()),
    );
    each(
        &re!(
            r#"(?<![\w-])(?:v-bind:|:)(?:data-testid|data-test-id|data-test|data-cy|data-qa|data-e2e|testID|testId)\s*=\s*(?:"\s*'([^'\n]+)'\s*"|'\s*"([^"\n]+)"\s*')"#
        ),
        code,
        &mut |m| add.add("testid", m.g(1).or(m.g(2)), m.idx()),
    );
    each(
        &re!(
            r#"(?<![\w-])\[attr\.(?:data-testid|data-test-id|data-test|data-cy|data-qa|data-e2e)\]\s*=\s*(?:"\s*'([^'\n]+)'\s*"|'\s*"([^"\n]+)"\s*')"#
        ),
        code,
        &mut |m| add.add("testid", m.g(1).or(m.g(2)), m.idx()),
    );
    each(
        &re!(r#"\b(?:accessibilityIdentifier|testTag)\s*(?:\(\s*"([^"]+)"|=\s*"([^"]+)")"#),
        code,
        &mut |m| add.add("testid", m.g(1).or(m.g(2)), m.idx()),
    );
    if stack == "swift" {
        each(&re!(r#"\.accessibility\s*\(\s*identifier\s*:\s*"([^"]+)""#), code, &mut |m| {
            add.add("testid", m.g(1), m.idx())
        });
    }
    each(&re!(r#"\b(?:Key|ValueKey)\(\s*["']([^"']+)["']\s*\)"#), code, &mut |m| {
        add.add("testid", m.g(1), m.idx())
    });
    if stack == "dart" {
        each(
            &re!(r#"\b(?:Key|ValueKey)\s*<\s*String\s*>\s*\(\s*["']([^"']+)["']\s*,?\s*\)"#),
            code,
            &mut |m| add.add("testid", m.g(1), m.idx()),
        );
    }

    if stack == "js" || stack == "web" {
        each(
            &re!(
                r#"(?<![\w:.-])(?:action|formAction|formaction)\s*=\s*(?:(["'`])([^"'`\s{}#][^"'`\s{}]*)\1|\{\s*(["'`])([^"'`\s{}#][^"'`\s{}]*)\3\s*\})"#
            ),
            code,
            &mut |m| add.add("link", m.g(2).or(m.g(4)), m.idx()),
        );
        each(
            &re!(
                r#"(?<![\w:.-])(?:(?:v-bind:|:)(?:action|formAction|formaction)|\[(?:attr\.)?(?:action|formaction)\])\s*=\s*(?:"\s*'([^'\s{}#][^'\s{}]*)'\s*"|'\s*"([^"\s{}#][^"\s{}]*)"\s*')"#
            ),
            code,
            &mut |m| add.add("link", m.g(1).or(m.g(2)), m.idx()),
        );
    }

    if stack == "web" || stack == "js" {
        each(
            &re!(r#"(?<![\w:.-])id\s*=\s*(?:(["'`])([^"'`\s{}$]+)\1|\{\s*(["'`])([^"'`\s{}$]+)\3\s*\})"#),
            code,
            &mut |m| add.add("id", m.g(2).or(m.g(4)), m.idx()),
        );
        each(
            &re!(r#"(?<![\w:.-])(?:(?:v-bind:|:)id|\[(?:attr\.)?id\])\s*=\s*(?:"\s*'([^'\s{}$]+)'\s*"|'\s*"([^"\s{}$]+)"\s*')"#),
            code,
            &mut |m| add.add("id", m.g(1).or(m.g(2)), m.idx()),
        );
    }

    let js = if stack == "js" {
        Some(js_markup(text, !re!(r"\.[cm]?ts$", "i").test(file)))
    } else {
        None
    };
    let markup: &[u16] = js.as_ref().map_or(code, |j| &j.source[..]);
    let mlen = n(markup);
    let read_link_expression = |add: &mut Adder, link_expressions: &mut Vec<(i64, i64)>, from: i64, to: i64, index: i64| {
        link_expressions.push((from, to));
        add.add("link", object_link_value(sub(markup, from, to)).as_deref(), index);
    };
    let in_js_opaque = |at: i64| -> bool {
        let Some(js) = &js else {
            return false;
        };
        let mut lo = 0usize;
        let mut hi = js.opaque.len();
        while lo < hi {
            let mid = (lo + hi) >> 1;
            if js.opaque[mid].0 <= at {
                lo = mid + 1;
            } else {
                hi = mid;
            }
        }
        lo > 0 && at < js.opaque[lo - 1].1
    };
    if stack == "web" || stack == "js" {
        let field_tags = ["input", "select", "textarea"];
        let mut no_close: [Option<i64>; 3] = [None; 3];
        let mut own_ends: Option<HashMap<i64, i64>> = None;
        let mut skip_braces = |at: i64| -> i64 {
            let ends = match &js {
                Some(j) => &j.ends,
                None => own_ends.get_or_insert_with(|| expression_brace_ends(markup)),
            };
            ends.get(&at).map_or(-1, |&end| end + 1)
        };
        let mut tag_start = if js.is_some() {
            re!(r"<([A-Za-z_$][\w$:.-]*)(?=[\s/>])", "g")
        } else {
            re!(r"<([A-Za-z][\w:.-]*)(?=[\s/>])", "g")
        };
        while let Some(m) = tag_start.exec(markup) {
            if let Some(j) = &js
                && !j.tags.contains(&m.idx())
            {
                continue;
            }
            let tag = to_lower(m.g(1).unwrap_or_default());
            let mut i = tag_start.last_index as i64;
            while i < mlen {
                while i < mlen && (space_at(markup, i) || is(markup, i, '/')) {
                    i += 1;
                }
                if i >= mlen || is(markup, i, '>') || is(markup, i, '<') {
                    break;
                }
                if is(markup, i, '{') {
                    i = skip_braces(i);
                    if i < 0 {
                        break;
                    }
                    continue;
                }
                let name_start = i;
                while i < mlen && !(space_at(markup, i) || ch(markup, i).is_some_and(|c| c < 0x80 && b"\"'`<>=/{};".contains(&(c as u8)))) {
                    i += 1;
                }
                if i == name_start {
                    break;
                }
                let name = to_lower(sub(markup, name_start, i));
                let mut j = i;
                while j < mlen && space_at(markup, j) {
                    j += 1;
                }
                if !is(markup, j, '=') {
                    continue;
                }
                j += 1;
                while j < mlen && space_at(markup, j) {
                    j += 1;
                }
                let q = ch(markup, j);
                let bound_link = re!(r"^(?:v-bind:|:)(?:href|to)$", "y").test(&name);
                if is_quote(q) {
                    let qc = q.unwrap_or_default();
                    let slot = quote_slot(qc);
                    let close = if no_close[slot].is_none_or(|nc| j < nc) {
                        index_of_from(markup, &[qc], j + 1)
                    } else {
                        -1
                    };
                    if close < 0 {
                        no_close[slot] = Some(no_close[slot].map_or(j, |nc| nc.min(j)));
                        break;
                    }
                    if bound_link {
                        read_link_expression(add, &mut link_expressions, j + 1, close, name_start);
                    }
                    i = close + 1;
                    continue;
                }
                if is(markup, j, '{') {
                    i = skip_braces(j);
                    if i < 0 {
                        break;
                    }
                    if eq(&name, "href") || eq(&name, "to") {
                        read_link_expression(add, &mut link_expressions, j + 1, i - 1, name_start);
                    }
                    continue;
                }
                let value_start = j;
                while j < mlen
                    && !ch(markup, j).is_some_and(|c| {
                        c == u16::from(b' ')
                            || c == u16::from(b'\t')
                            || c == u16::from(b'\n')
                            || c == 0x0c
                            || c == u16::from(b'\r')
                            || c == u16::from(b'>')
                    })
                {
                    j += 1;
                }
                i = j;
                let value = sub(markup, value_start, j);
                let kind = if eq(&name, "name") {
                    if field_tags.iter().any(|t| eq(&tag, t)) {
                        Some("field")
                    } else {
                        None
                    }
                } else {
                    markup_kind(&name)
                };
                let Some(kind) = kind else {
                    continue;
                };
                if stack != "web" || re!(r#"[{}"'`<]"#).test(value) || (kind == "id" && includes(value, w!("$"))) {
                    continue;
                }
                if (eq(&name, "action") || eq(&name, "formaction")) && starts_with(value, w!("#")) {
                    continue;
                }
                add.add(kind, Some(value), name_start);
            }
            if js.is_none() && i > tag_start.last_index as i64 {
                tag_start.last_index = i as usize;
            }
        }
    }

    if stack == "xml" {
        let mut tags = re!(r"<[A-Za-z_:][\w:.-]*(?=[\s/>])", "g");
        let mut attrs = re!(r#"\s+([^\s"'<>/=]+)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')"#, "dy");
        let decode_xml = |value: &[u16]| -> S {
            js::replace_fn(
                value,
                &mut re!(r"&(amp|apos|gt|lt|quot);|&#(?:x([0-9a-fA-F]+)|([0-9]+));", "g"),
                |e| {
                    if let Some(name) = e.g(1) {
                        return s(match lossy(name).as_str() {
                            "amp" => "&",
                            "apos" => "'",
                            "gt" => ">",
                            "lt" => "<",
                            _ => "\"",
                        });
                    }
                    let hex = e.g(2);
                    let point = js::parse_int(hex.or(e.g(3)).unwrap_or_default(), if truthy(hex) { 16 } else { 10 });
                    if point > 0.0 && point <= f64::from(0x10ffff) && !(0xd800 as f64..=0xdfff as f64).contains(&point) {
                        js::from_code_point(point as u32)
                    } else {
                        e.s().to_vec()
                    }
                },
            )
        };
        while tags.exec(code).is_some() {
            attrs.last_index = tags.last_index;
            while let Some(attr) = attrs.exec(code) {
                tags.last_index = attrs.last_index;
                let name = attr.g(1).unwrap_or_default();
                let raw = attr.g(2).or(attr.g(3)).unwrap_or_default();
                let index = attr.idx() + attr.s().iter().take_while(|&&c| is_space(c)).count() as i64;
                if eq(name, "android:id") {
                    if let Some(id) = re!(r"^@\+?id\/([\w.]+)$", "y").exec(raw) {
                        add.add("id", id.g(1), index);
                    }
                } else if eq(name, "android:onClick") {
                    let mut handler: Option<S> = if re!(r"^[A-Za-z_]\w*$", "y").test(raw) {
                        Some(raw.to_vec())
                    } else {
                        None
                    };
                    let value = decode_xml(raw);
                    if starts_with(&value, w!("@{")) && js::ends_with(&value, w!("}")) {
                        let inner = js::slice(&value, 2, -1);
                        let body = trim(&inner);
                        if let Some(r) = re!(r"^([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s*::\s*([A-Za-z_$][\w$]*)$", "y").exec(body) {
                            handler = Some(cat(&[r.g(1).unwrap_or_default(), w!("::"), r.g(2).unwrap_or_default()]));
                        } else if let Some(call) = re!(
                            r"^(?:\([\w$,\s]*\)|[A-Za-z_$][\w$]*)\s*->\s*([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s*\(",
                            "y"
                        )
                        .exec(body)
                            && close_paren(body, call.s().len() as i64 - 1) == n(body)
                        {
                            handler = call.g(1).map(<[u16]>::to_vec);
                        }
                    }
                    if let Some(h) = handler.filter(|h| !h.is_empty()) {
                        add.add("handler", Some(&cat(&[w!("android:onClick "), &h])), index);
                    }
                }
            }
        }
    }

    let tag_routes = |add: &mut Adder, re: Re, prop: &str| {
        let mut value = Re::new(&s(&format!(r#"(?:^|\s){prop}\s*=\s*\{{?\s*["'\x60]([^"'\x60]*)["'\x60]"#)), "");
        let mut unclosed = false;
        let mut end = -1;
        each(&re, markup, &mut |m| {
            if unclosed || m.idx() < end || js.as_ref().is_some_and(|j| !j.tags.contains(&m.idx())) {
                return;
            }
            let Some((top, tag_end)) = route_tag_props(markup, m.idx() + m.s().len() as i64, prop, js.as_ref().map(|j| &j.ends)) else {
                unclosed = true;
                return;
            };
            end = tag_end;
            if let Some(p) = value.exec(&top) {
                add.add("route", p.g(1), m.idx());
            }
        });
    };
    tag_routes(add, re!(r"<Route\b(?=[\s/>])"), "path");
    tag_routes(add, re!(r"<[A-Za-z_$][\w$]*\.Screen(?=[\s/>])"), "name");
    js::sort_by(&mut link_expressions, |a, b| (a.0 - b.0) as f64);
    let mut link_expression = 0usize;
    let mut link_end = -1;
    each(&re!(r#"(?<![\w$-])path\s*:\s*["'`]([^"'`]*)["'`](?!\s*[+.])"#), markup, &mut |m| {
        while link_expression < link_expressions.len() && link_expressions[link_expression].0 <= m.idx() {
            link_end = link_end.max(link_expressions[link_expression].1);
            link_expression += 1;
        }
        if m.idx() >= link_end && !in_js_opaque(m.idx()) {
            add.add("route", m.g(1), m.idx());
        }
    });
    each(
        &re!(r#"\bcomposable\(\s*(?:route\s*=\s*)?["']([^"']+)["'](?=\s*[,)])"#),
        code,
        &mut |m| add.add("route", m.g(1), m.idx()),
    );
    if stack == "kotlin" {
        each(
            &re!(r#"\b(?:dialog|bottomSheet)\(\s*(?:route\s*=\s*)?["']([^"']+)["'](?=\s*[,)])"#),
            code,
            &mut |m| add.add("route", m.g(1), m.idx()),
        );
    }

    if stack == "dart" && re!(r"\broutes\s*:|\bGetPage\b").test(code) {
        let literals = string_literals(code, "dart", StringLiteralsOpts::default());
        let mut literal_at: HashMap<i64, (usize, i64)> = HashMap::new();
        for (k, lit) in literals.iter().enumerate() {
            literal_at.insert(lit.start, (k, literal_end(lit)));
        }
        let text = mask_literals(code, &literals);
        let text = &text[..];
        let tlen = n(text);
        let mut pairs: HashMap<i64, i64> = HashMap::new();
        let mut opens: Vec<i64> = Vec::new();
        let closer = |c: Option<u16>| -> Option<u16> {
            match c.map(|c| c as u32) {
                Some(0x28) => Some(u16::from(b')')),
                Some(0x5b) => Some(u16::from(b']')),
                Some(0x7b) => Some(u16::from(b'}')),
                _ => None,
            }
        };
        for i in 0..tlen {
            let c = ch(text, i);
            if closer(c).is_some() {
                opens.push(i);
            } else if (is(text, i, ')') || is(text, i, ']') || is(text, i, '}'))
                && let Some(&last) = opens.last()
                && closer(ch(text, last)) == c
            {
                opens.pop();
                pairs.insert(last, i);
            }
        }
        let mut table = re!(r"\broutes\s*:\s*(?:const\s+)?(?:<[^<>{}]*>\s*)?\{", "g");
        while let Some(m) = table.exec(text) {
            let open = m.idx() + m.s().len() as i64 - 1;
            let Some(&end) = pairs.get(&open) else {
                continue;
            };
            let mut entry_start = true;
            let mut i = open + 1;
            while i < end {
                if let Some(&(k, found_end)) = literal_at.get(&i) {
                    let lit = &literals[k];
                    let mut j = found_end;
                    while j < end && space_at(text, j) {
                        j += 1;
                    }
                    if entry_start && lit.closed && is(text, j, ':') && (dart_raw_quote(code, i) || !includes(&lit.contents, w!("$"))) {
                        add.add("route", Some(&lit.contents), i);
                    }
                    entry_start = false;
                    i = found_end - 1;
                } else if let Some(&pair) = pairs.get(&i) {
                    entry_start = false;
                    i = pair;
                } else if is(text, i, ',') {
                    entry_start = true;
                } else if !space_at(text, i) && !(is(text, i, 'r') && literal_at.contains_key(&(i + 1))) {
                    entry_start = false;
                }
                i += 1;
            }
        }
        let mut get_page = re!(r"\bGetPage\s*(?:<[^<>()]*>\s*)?\(", "g");
        while let Some(m) = get_page.exec(text) {
            let open = m.idx() + m.s().len() as i64 - 1;
            let Some(&end) = pairs.get(&open) else {
                continue;
            };
            let mut i = open + 1;
            while i < end {
                'body: {
                    if let Some(&pair) = pairs.get(&i) {
                        i = pair;
                        break 'body;
                    }
                    if !starts_with_at(text, w!("name"), i) {
                        break 'body;
                    }
                    let Some(arg) = re!(r"^name\s*:\s*r?", "y").exec(sub(code, i, i + 400)) else {
                        break 'body;
                    };
                    if re!(r"[\w$]").test(&js::ch_str(text, i - 1)) {
                        break 'body;
                    }
                    if let Some(&(k, _)) = literal_at.get(&(i + arg.s().len() as i64)) {
                        let lit = &literals[k];
                        if lit.closed && (dart_raw_quote(code, lit.start) || !includes(&lit.contents, w!("$"))) {
                            add.add("route", Some(&lit.contents), i);
                        }
                    }
                }
                i += 1;
            }
        }
    }

    adder.items
}

fn to_js_string(v: &Value) -> S {
    match v {
        Value::Undefined => s("undefined"),
        Value::Null => s("null"),
        Value::Bool(b) => s(if *b { "true" } else { "false" }),
        Value::Num(x) => js::num(*x),
        Value::Str(t) => t.clone(),
        Value::Arr(items) => {
            let parts: Vec<S> = items
                .iter()
                .map(|item| if item.is_nullish() { S::new() } else { to_js_string(item) })
                .collect();
            js::join(&parts, w!(","))
        }
        Value::Obj(_) => s("[object Object]"),
    }
}

fn prop<'a>(v: &'a Value, key: &str) -> Result<&'a Value, String> {
    static UNDEFINED: Value = Value::Undefined;
    match v {
        Value::Null => Err(format!("Cannot read properties of null (reading '{key}')")),
        Value::Undefined => Err(format!("Cannot read properties of undefined (reading '{key}')")),
        Value::Obj(o) => Ok(o.get(key).unwrap_or(&UNDEFINED)),
        _ => Ok(&UNDEFINED),
    }
}

fn collect(targets: &[S]) -> Vec<Value> {
    let cwd = path::cwd();
    let mut items: Vec<Value> = Vec::new();
    let mut files: HashSet<S> = HashSet::new();
    for target in targets {
        let root = path::resolve(&[target]);
        let stat = match std::fs::metadata(path::to_os(&root)) {
            Ok(m) => m,
            Err(_) => js::throw(format!("Cannot read {}", lossy(target))),
        };
        let config = load_config(&if stat.is_dir() { root.clone() } else { path::dirname(&root) });
        let mut found: Vec<S> = Vec::new();
        let mut unreadable: Vec<S> = Vec::new();
        walk(&root, &WalkOpts::default(), &mut found, &mut unreadable);
        for file in found {
            if ignored_path(&file, &config, Some(&file)) {
                continue;
            }
            let mut rel = js::join(&js::split(&path::relative(&cwd, &file), w!("/")), w!("/"));
            if rel.is_empty() {
                rel = file.clone();
            }
            if files.contains(&rel) {
                continue;
            }
            let Ok(text) = js::fs::read_u16(&path::to_os(&file)) else {
                continue;
            };
            files.insert(rel.clone());
            let mut head = Obj::new();
            head.set("kind", Value::str("file"));
            head.set("value", Value::Str(rel.clone()));
            head.set("file", Value::Str(rel.clone()));
            head.set("line", Value::Num(1.0));
            items.push(Value::Obj(head));
            for item in extract(&text, &file) {
                let mut o = Obj::new();
                o.set("kind", Value::str(item.kind));
                o.set("value", Value::Str(item.value));
                o.set("line", Value::Num(item.line as f64));
                o.set("file", Value::Str(rel.clone()));
                items.push(Value::Obj(o));
            }
        }
    }
    items
}

struct Count {
    kind: Value,
    value: Value,
    at: Vec<S>,
}

fn tally(items: &[Value]) -> Result<IndexMap<S, Count>, String> {
    let mut counts: IndexMap<S, Count> = IndexMap::new();
    for item in items {
        let kind = prop(item, "kind")?;
        let value = prop(item, "value")?;
        let key = cat(&[&to_js_string(kind), w!("\t"), &to_js_string(value)]);
        let at = cat(&[&to_js_string(prop(item, "file")?), w!(":"), &to_js_string(prop(item, "line")?)]);
        counts
            .entry(key)
            .or_insert_with(|| Count {
                kind: kind.clone(),
                value: value.clone(),
                at: Vec::new(),
            })
            .at
            .push(at);
    }
    Ok(counts)
}

fn summary(items: &[Value]) -> S {
    let parts: Vec<S> = KINDS
        .iter()
        .map(|(kind, plural)| {
            let count = items.iter().filter(|i| i.get("kind").as_str().is_some_and(|k| eq(k, kind))).count();
            s(&format!("{count} {plural}"))
        })
        .collect();
    js::join(&parts, w!(", "))
}

fn write_line(out: &mut dyn Write, text: &[u16]) {
    let mut bytes = lossy(text).into_bytes();
    bytes.push(b'\n');
    let _ = out.write_all(&bytes);
    let _ = out.flush();
}

fn console_log(text: &[u16]) {
    write_line(&mut std::io::stdout().lock(), text);
}

fn console_error(text: &[u16]) {
    write_line(&mut std::io::stderr().lock(), text);
}

fn str_values(list: &[S]) -> Value {
    Value::Arr(list.iter().map(|t| Value::Str(t.clone())).collect())
}

enum ReadError {
    NotFound,
    Syntax,
    Other(String),
}

fn read_record(record_file: &[u16]) -> Result<Value, ReadError> {
    let os = path::to_os(record_file);
    let shown = std::path::Path::new(&*lossy(record_file)).to_path_buf();
    let mut file = match std::fs::File::open(&os) {
        Ok(f) => f,
        Err(e) => {
            if js::fs::code(&e) == "ENOENT" {
                return Err(ReadError::NotFound);
            }
            return Err(ReadError::Other(js::fs::message(&e, "open", &shown, None)));
        }
    };
    let mut bytes = Vec::new();
    if let Err(e) = file.read_to_end(&mut bytes) {
        let c = js::fs::code(&e);
        if c == "ENOENT" {
            return Err(ReadError::NotFound);
        }
        if c == "EISDIR" {
            return Err(ReadError::Other("EISDIR: illegal operation on a directory, read".to_string()));
        }
        return Err(ReadError::Other(js::fs::message(&e, "read", &shown, None)));
    }
    let text = s(&String::from_utf8_lossy(&bytes));
    let text = js::replace(&text, &mut re!(r"^\uFEFF", "y"), w!(""));
    json::parse(&text).map_err(|_| ReadError::Syntax)
}

pub fn main(argv: &[S]) -> i32 {
    let mut args: Vec<S> = Vec::new();
    for arg in argv {
        if starts_with(arg, w!("--file=")) {
            args.push(s("--file"));
            args.push(slice_from(arg, 7));
        } else {
            args.push(arg.clone());
        }
    }
    let usage = s(USAGE);
    if args.iter().any(|a| eq(a, "--help") || eq(a, "-h")) {
        console_log(&usage);
        return 0;
    }
    let check = args.iter().any(|a| eq(a, "--check"));
    let json_out = args.iter().any(|a| eq(a, "--json"));
    let mut record_file = path::join(&[w!(".unslop-anything"), w!("wiring.json")]);
    if let Some(file_at) = args.iter().position(|a| eq(a, "--file")) {
        match args.get(file_at + 1) {
            Some(next) if !next.is_empty() && !starts_with(next, w!("--")) => {
                record_file = next.clone();
            }
            _ => {
                console_error(&cat(&[
                    w!("Missing value for --file. Pass the path of the wiring record.\n\n"),
                    &usage,
                ]));
                return 1;
            }
        }
        args.drain(file_at..file_at + 2);
    }
    if let Some(unknown) = args
        .iter()
        .find(|a| starts_with(a, w!("-")) && !eq(a, "--check") && !eq(a, "--json"))
    {
        console_error(&cat(&[w!("Unknown option "), unknown, w!("\n\n"), &usage]));
        return 1;
    }
    let targets: Vec<S> = args.iter().filter(|a| !starts_with(a, w!("-"))).cloned().collect();

    if !check {
        let chosen: Vec<S> = if targets.is_empty() { vec![s(".")] } else { targets.clone() };
        let items = match js::try_js(|| collect(&chosen)) {
            Ok(items) => items,
            Err(message) => {
                console_error(&s(&message));
                return 1;
            }
        };
        if !items.iter().any(|i| i.get("kind").as_str().is_some_and(|k| eq(k, "file"))) {
            console_error(&cat(&[
                w!("No supported source files under "),
                &js::join(&chosen, w!(", ")),
                w!(". Nothing was recorded."),
            ]));
            return 1;
        }
        let count = items.len();
        let summary_text = summary(&items);
        let mut record = Obj::new();
        record.set("version", Value::Num(1.0));
        record.set("targets", str_values(&chosen));
        record.set("items", Value::Arr(items));
        let dir = path::dirname(&path::resolve(&[&record_file]));
        if let Err(e) = std::fs::create_dir_all(path::to_os(&dir)) {
            console_error(&s(&format!("Error: {}", js::fs::message(&e, "mkdir", &path::to_os(&dir), None))));
            return 1;
        }
        let mut body = json::stringify(&Value::Obj(record), 2).unwrap_or_default();
        body.push(u16::from(b'\n'));
        if let Err(e) = std::fs::write(path::to_os(&record_file), lossy(&body).as_bytes()) {
            console_error(&s(&format!(
                "Error: {}",
                js::fs::message(&e, "open", &path::to_os(&record_file), None)
            )));
            return 1;
        }
        if json_out {
            let mut o = Obj::new();
            o.set("recorded", Value::Num(count as f64));
            o.set("file", Value::Str(record_file.clone()));
            console_log(&json::stringify(&Value::Obj(o), 0).unwrap_or_default());
        } else {
            console_log(&cat(&[
                w!("Wiring recorded: "),
                &summary_text,
                w!(".\nSaved to "),
                &record_file,
                w!(". After the treatment, run it again with --check."),
            ]));
        }
        return 0;
    }

    let record = match read_record(&record_file) {
        Ok(v) => v,
        Err(ReadError::NotFound) => {
            console_error(&cat(&[
                w!("No wiring record at "),
                &record_file,
                w!(". Run it without --check before the first edit."),
            ]));
            return 1;
        }
        Err(ReadError::Syntax) => {
            console_error(&cat(&[
                &record_file,
                w!(" is not valid JSON. Fix it or restore it before checking the wiring."),
            ]));
            return 1;
        }
        Err(ReadError::Other(message)) => {
            console_error(&cat(&[
                w!("Could not read the wiring record at "),
                &record_file,
                w!(". "),
                &s(&message),
            ]));
            return 1;
        }
    };
    let targets_value = record.get("targets");
    let valid_targets =
        matches!(targets_value, Value::Undefined) || targets_value.as_arr().is_some_and(|t| t.iter().all(|x| matches!(x, Value::Str(_))));
    let is_object = matches!(record, Value::Obj(_));
    if !is_object
        || !matches!(record.get("version"), Value::Num(v) if *v == 1.0)
        || record.get("items").as_arr().is_none()
        || !valid_targets
    {
        console_error(&cat(&[
            &record_file,
            w!(" is not a wiring record, so nothing was checked. Restore it from git or record again before the first edit."),
        ]));
        return 1;
    }
    let chosen: Vec<S> = if !targets.is_empty() {
        targets.clone()
    } else {
        match targets_value.as_arr() {
            Some(list) => list.iter().map(|t| t.as_str().unwrap_or_default().to_vec()).collect(),
            None => vec![s(".")],
        }
    };
    let items = match js::try_js(|| collect(&chosen)) {
        Ok(items) => items,
        Err(message) => {
            console_error(&s(&message));
            return 1;
        }
    };
    let record_items: &[Value] = record.get("items").as_arr().map_or(&[], |v| &v[..]);
    let before = match tally(record_items) {
        Ok(t) => t,
        Err(message) => {
            console_error(&s(&format!("TypeError: {message}")));
            return 1;
        }
    };
    let after = match tally(&items) {
        Ok(t) => t,
        Err(message) => {
            console_error(&s(&format!("TypeError: {message}")));
            return 1;
        }
    };
    struct Missing<'a> {
        kind: &'a Value,
        value: &'a Value,
        before: usize,
        after: usize,
        was: &'a [S],
    }
    let mut missing: Vec<Missing<'_>> = Vec::new();
    for (key, entry) in &before {
        let now = after.get(key).map_or(0, |a| a.at.len());
        if now < entry.at.len() {
            missing.push(Missing {
                kind: &entry.kind,
                value: &entry.value,
                before: entry.at.len(),
                after: now,
                was: &entry.at,
            });
        }
    }
    if json_out {
        let list: Vec<Value> = missing
            .iter()
            .map(|m| {
                let mut o = Obj::new();
                o.set("kind", m.kind.clone());
                o.set("value", m.value.clone());
                o.set("before", Value::Num(m.before as f64));
                o.set("after", Value::Num(m.after as f64));
                o.set("was", str_values(m.was));
                Value::Obj(o)
            })
            .collect();
        let mut o = Obj::new();
        o.set("missing", Value::Arr(list));
        console_log(&json::stringify(&Value::Obj(o), 2).unwrap_or_default());
        return if missing.is_empty() { 0 } else { 2 };
    }
    let kept: Vec<S> = KINDS
        .iter()
        .map(|(kind, plural)| {
            let total = record_items
                .iter()
                .filter(|i| prop(i, "kind").is_ok_and(|k| k.as_str().is_some_and(|k| eq(k, kind))))
                .count() as i64;
            let lost: i64 = missing
                .iter()
                .filter(|m| m.kind.as_str().is_some_and(|k| eq(k, kind)))
                .map(|m| m.before as i64 - m.after as i64)
                .sum();
            s(&format!("{}/{total} {plural}", total - lost))
        })
        .collect();
    console_log(&cat(&[w!("Wiring kept: "), &js::join(&kept, w!(", ")), w!(".")]));
    if missing.is_empty() {
        return 0;
    }
    console_log(w!("\nMissing:"));
    for m in &missing {
        let count = if m.before > 1 {
            s(&format!(" ({} of {})", m.before - m.after, m.before))
        } else {
            S::new()
        };
        let kind = match m.kind {
            Value::Str(k) => js::pad_end(k, 8, w!(" ")),
            Value::Undefined | Value::Null => {
                console_error(&cat(&[
                    w!("TypeError: Cannot read properties of "),
                    &to_js_string(m.kind),
                    w!(" (reading 'padEnd')"),
                ]));
                return 1;
            }
            _ => {
                console_error(w!("TypeError: m.kind.padEnd is not a function"));
                return 1;
            }
        };
        let shown: Vec<S> = m.was.iter().take(3).cloned().collect();
        console_log(&cat(&[
            w!("  "),
            &kind,
            w!(" "),
            &to_js_string(m.value),
            &count,
            w!("   was at "),
            &js::join(&shown, w!(", ")),
            if m.was.len() > 3 { w!(", ...") } else { w!("") },
        ]));
    }
    console_log(w!(
        "\nRestore each one, or list it in the report under Ask first with the reason it went."
    ));
    2
}

#[cfg(test)]
mod tests {
    use super::*;

    fn u(text: &str) -> S {
        s(text)
    }

    #[test]
    fn close_paren_matches_js() {
        assert_eq!(close_paren(&u("f(a, \"(\")) x"), 1), 9);
        assert_eq!(close_paren(&u("(("), 0), -1);
        assert_eq!(close_paren(&u("(\u{1f600})"), 0), 4);
        assert_eq!(close_paren(&u("('(')x)"), 0), 5);
        assert_eq!(close_paren(&u("(`a\\`)`)"), 0), 8);
        assert_eq!(
            close_paren(
                &u(
                    "(aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa)"
                ),
                0
            ),
            -1
        );
        assert_eq!(close_paren(&u("x(\u{130})K"), 1), 4);
        assert_eq!(close_paren(&u("(a\\)b)"), 0), 4);
    }

    #[test]
    fn callee_matches_js() {
        assert_eq!(callee(&u("() => save()")), Some(u("save")));
        assert_eq!(callee(&u("async (e) => { e.preventDefault(); submit(e) }")), Some(u("submit")));
        assert_eq!(callee(&u("e => e.preventDefault()")), Some(u("e.preventDefault")));
        assert_eq!(callee(&u("function () { vm.open() }")), Some(u("vm.open")));
        assert_eq!(callee(&u("{ if (enabled) { vm.open() } }")), Some(u("vm.open")));
        assert_eq!(callee(&u("vm::save")), Some(u("vm::save")));
        assert_eq!(callee(&u("::logOut")), Some(u("::logOut")));
        assert_eq!(callee(&u("!this?.store?.reset()")), Some(u("this.store.reset")));
        assert_eq!(callee(&u("try await Task { await model.load() }")), Some(u("model.load")));
        assert_eq!(callee(&u("$e => $e.stopPropagation();\n go()")), Some(u("go")));
        assert_eq!(callee(&u("{ if (x) return;\n save() }")), Some(u("save")));
        assert_eq!(callee(&u("  42")), None);
        assert_eq!(callee(&u("(_) => _submit()")), Some(u("_submit")));
        assert_eq!(callee(&u("\u{1f600} => run()")), None);
        assert_eq!(callee(&u("\u{130}()")), None);
        assert_eq!(callee(&u("() => {\n if (a) {\n return@launch\n vm.go()\n }\n}")), Some(u("vm.go")));
    }

    #[test]
    fn value_after_matches_js() {
        assert_eq!(value_after(&u("onClick={() => go()}"), 8), Some(u("() => go()")));
        assert_eq!(value_after(&u("x = 'a b'"), 3), Some(u("a b")));
        assert_eq!(value_after(&u("x = vm::save"), 3), Some(u("vm::save")));
        assert_eq!(value_after(&u("x = a.b.c("), 3), Some(u("a.b.c")));
        assert_eq!(value_after(&u("x = {a{b}"), 3), None);
        assert_eq!(value_after(&u("x = \u{1f600}"), 3), None);
        assert_eq!(value_after(&u("x="), 2), None);
        assert_eq!(value_after(&u("x = `t`"), 3), Some(u("t")));
        assert_eq!(value_after(&u("x= {\u{130}}"), 2), Some(u("\u{130}")));
    }

    #[test]
    fn brace_ends_match_js() {
        let mut got: Vec<(i64, i64)> = brace_ends(&u("{a{b}c}")).into_iter().collect();
        got.sort();
        assert_eq!(got, vec![(0, 6), (2, 4)]);
        let mut got: Vec<(i64, i64)> = expression_brace_ends(&u("{a{b}c}")).into_iter().collect();
        got.sort();
        assert_eq!(got, vec![(0, 6), (2, 4)]);
        let mut got: Vec<(i64, i64)> = brace_ends(&u("}{")).into_iter().collect();
        got.sort();
        assert_eq!(got, vec![]);
        let mut got: Vec<(i64, i64)> = expression_brace_ends(&u("}{")).into_iter().collect();
        got.sort();
        assert_eq!(got, vec![]);
        let mut got: Vec<(i64, i64)> = brace_ends(&u("{\u{1f600}}")).into_iter().collect();
        got.sort();
        assert_eq!(got, vec![(0, 3)]);
        let mut got: Vec<(i64, i64)> = expression_brace_ends(&u("{\u{1f600}}")).into_iter().collect();
        got.sort();
        assert_eq!(got, vec![(0, 3)]);
        let mut got: Vec<(i64, i64)> = brace_ends(&u("{\"}\"}")).into_iter().collect();
        got.sort();
        assert_eq!(got, vec![(0, 2)]);
        let mut got: Vec<(i64, i64)> = expression_brace_ends(&u("{\"}\"}")).into_iter().collect();
        got.sort();
        assert_eq!(got, vec![(0, 4)]);
        let mut got: Vec<(i64, i64)> = brace_ends(&u("a{ x = /}/; }")).into_iter().collect();
        got.sort();
        assert_eq!(got, vec![(1, 8)]);
        let mut got: Vec<(i64, i64)> = expression_brace_ends(&u("a{ x = /}/; }")).into_iter().collect();
        got.sort();
        assert_eq!(got, vec![(1, 12)]);
        let mut got: Vec<(i64, i64)> = brace_ends(&u("{ '{' }{")).into_iter().collect();
        got.sort();
        assert_eq!(got, vec![(3, 6)]);
        let mut got: Vec<(i64, i64)> = expression_brace_ends(&u("{ '{' }{")).into_iter().collect();
        got.sort();
        assert_eq!(got, vec![(0, 6)]);
        let mut got: Vec<(i64, i64)> = brace_ends(&u("{`a${b}`}")).into_iter().collect();
        got.sort();
        assert_eq!(got, vec![(0, 8), (4, 6)]);
        let mut got: Vec<(i64, i64)> = expression_brace_ends(&u("{`a${b}`}")).into_iter().collect();
        got.sort();
        assert_eq!(got, vec![(0, 8)]);
    }

    #[test]
    fn js_quote_end_matches_js() {
        assert_eq!(js_quote_end(&u("'abc' x"), 0), 5);
        assert_eq!(js_quote_end(&u("\"a\\\"b\" x"), 0), 6);
        assert_eq!(js_quote_end(&u("'ab\ncd'"), 0), 3);
        assert_eq!(js_quote_end(&u("'\u{1f600}"), 0), 3);
        assert_eq!(js_quote_end(&u("`a`"), 0), 3);
    }

    #[test]
    fn closure_body_matches_js() {
        assert_eq!(closure_body(&u("(context) => go()"), 0), Some(u("go()")));
        assert_eq!(closure_body(&u("(a, b) async { x }"), 0), Some(u("x }")));
        assert_eq!(closure_body(&u("x(a) => 1"), 0), None);
        assert_eq!(closure_body(&u("(\u{1f600}) => \u{130}()"), 0), Some(u("\u{130}()")));
    }

    #[test]
    fn object_link_value_matches_js() {
        assert_eq!(object_link_value(&u("{ path: \"/a\" }")), Some(u("/a")));
        assert_eq!(object_link_value(&u("{ pathname: \"/old\", pathname }")), None);
        assert_eq!(object_link_value(&u("{ ...x, path: '/b' }")), Some(u("/b")));
        assert_eq!(object_link_value(&u("{ name: 'n', path: 'n' }")), Some(u("n")));
        assert_eq!(object_link_value(&u("{ path: \"/a\", path: \"/b\" }")), Some(u("/b")));
        assert_eq!(object_link_value(&u("{ a: [1, {path: '/x'}], path: `/c` }")), Some(u("/c")));
        assert_eq!(object_link_value(&u("{ path: /re}/.source }")), None);
        assert_eq!(object_link_value(&u("{ path: \"/\u{e9}\u{1f600}\" }")), Some(u("/\u{e9}\u{1f600}")));
        assert_eq!(object_link_value(&u("nope")), None);
        assert_eq!(object_link_value(&u("{ path: '/a' ]")), None);
        assert_eq!(object_link_value(&u("{ get path() { return 1 } }")), None);
        assert_eq!(object_link_value(&u("{ async *[k]() {}, path: '/z' }")), Some(u("/z")));
    }

    #[test]
    fn route_tag_props_matches_js() {
        assert_eq!(
            route_tag_props(&u("<Route path=\"/a\" element={<A x=\"}\" />} />"), 6, "path", None),
            Some((u(" path=\"/a\" element=  /"), 40))
        );
        assert_eq!(
            route_tag_props(&u("<X name='a' {...p} data-name=\"b\">"), 2, "name", None),
            Some((u(" name='a'   data-name="), 32))
        );
        assert_eq!(
            route_tag_props(&u("<X :name=\"'q'\" [name]=\"z\">"), 2, "name", None),
            Some((u(" :name=\"'q'\" [name]=\"z\""), 25))
        );
        assert_eq!(
            route_tag_props(&u("<X component={Home}name=\"Home\">"), 2, "name", None),
            Some((u(" component= name=\"Home\""), 30))
        );
        assert_eq!(
            route_tag_props(&u("<X name={\"\u{1f600}\"} >"), 2, "name", None),
            Some((u(" name={\"\u{1f600}\"} "), 15))
        );
        assert_eq!(route_tag_props(&u("<X name=\"a"), 2, "name", None), None);
        assert_eq!(
            route_tag_props(&u("<X a=\"\\\"\" path=`p` >"), 2, "path", None),
            Some((u(" a= path=`p` "), 19))
        );
        let ends = expression_brace_ends(&u("<Route path=\"/a\" element={<A x=\"}\" />} />"));
        assert_eq!(
            route_tag_props(&u("<Route path=\"/a\" element={<A x=\"}\" />} />"), 6, "path", Some(&ends)),
            Some((u(" path=\"/a\" element=  /"), 40))
        );
    }

    #[test]
    fn js_markup_matches_js() {
        let m = js_markup(&u("const a = <div id=\"x\">{b}</div>;"), true);
        let mut tags: Vec<i64> = m.tags.iter().copied().collect();
        tags.sort();
        assert_eq!(tags, Vec::<i64>::from([10]));
        let mut ends: Vec<(i64, i64)> = m.ends.into_iter().collect();
        ends.sort();
        assert_eq!(ends, vec![(22, 24)]);
        assert_eq!(m.opaque, vec![(18, 21)]);
        assert_eq!(m.source, u("const a = <div id=\"x\">{b}</div>;"));
        let m = js_markup(&u("// <a>\nconst x = 1 < 2 && <B/>"), true);
        let mut tags: Vec<i64> = m.tags.iter().copied().collect();
        tags.sort();
        assert_eq!(tags, Vec::<i64>::from([26]));
        let mut ends: Vec<(i64, i64)> = m.ends.into_iter().collect();
        ends.sort();
        assert_eq!(ends, vec![]);
        assert_eq!(m.opaque, vec![(0, 6)]);
        assert_eq!(m.source, u("      \nconst x = 1 < 2 && <B/>"));
        let m = js_markup(&u("let t = `a ${<C/>} b`;"), true);
        let mut tags: Vec<i64> = m.tags.iter().copied().collect();
        tags.sort();
        assert_eq!(tags, Vec::<i64>::from([13]));
        let mut ends: Vec<(i64, i64)> = m.ends.into_iter().collect();
        ends.sort();
        assert_eq!(ends, vec![(12, 17)]);
        assert_eq!(m.opaque, vec![(8, 12), (18, 21)]);
        assert_eq!(m.source, u("let t = `a ${<C/>} b`;"));
        let m = js_markup(&u("f(/<a>/, '<b>')"), true);
        let mut tags: Vec<i64> = m.tags.iter().copied().collect();
        tags.sort();
        assert_eq!(tags, Vec::<i64>::from([]));
        let mut ends: Vec<(i64, i64)> = m.ends.into_iter().collect();
        ends.sort();
        assert_eq!(ends, vec![]);
        assert_eq!(m.opaque, vec![(2, 7), (9, 14)]);
        assert_eq!(m.source, u("f(/<a>/, '<b>')"));
        let m = js_markup(&u("x = <>frag</>"), true);
        let mut tags: Vec<i64> = m.tags.iter().copied().collect();
        tags.sort();
        assert_eq!(tags, Vec::<i64>::from([]));
        let mut ends: Vec<(i64, i64)> = m.ends.into_iter().collect();
        ends.sort();
        assert_eq!(ends, vec![]);
        assert_eq!(m.opaque, vec![(6, 10)]);
        assert_eq!(m.source, u("x = <>frag</>"));
        let m = js_markup(&u("class A<T> extends B {}"), true);
        let mut tags: Vec<i64> = m.tags.iter().copied().collect();
        tags.sort();
        assert_eq!(tags, Vec::<i64>::from([]));
        let mut ends: Vec<(i64, i64)> = m.ends.into_iter().collect();
        ends.sort();
        assert_eq!(ends, vec![(21, 22)]);
        assert_eq!(m.opaque, vec![]);
        assert_eq!(m.source, u("class A<T> extends B {}"));
        let m = js_markup(&u("const a = <div>\u{1f600} \u{130} {x}</div>"), true);
        let mut tags: Vec<i64> = m.tags.iter().copied().collect();
        tags.sort();
        assert_eq!(tags, Vec::<i64>::from([10]));
        let mut ends: Vec<(i64, i64)> = m.ends.into_iter().collect();
        ends.sort();
        assert_eq!(ends, vec![(20, 22)]);
        assert_eq!(m.opaque, vec![(15, 20)]);
        assert_eq!(m.source, u("const a = <div>\u{1f600} \u{130} {x}</div>"));
        let m = js_markup(&u("return /* c */ <a href=\"/\" />"), false);
        let mut tags: Vec<i64> = m.tags.iter().copied().collect();
        tags.sort();
        assert_eq!(tags, Vec::<i64>::from([]));
        let mut ends: Vec<(i64, i64)> = m.ends.into_iter().collect();
        ends.sort();
        assert_eq!(ends, vec![]);
        assert_eq!(m.opaque, vec![(7, 14), (23, 26)]);
        assert_eq!(m.source, u("return         <a href=\"/\" />"));
    }

    fn items(text: &str, file: &str) -> Vec<(String, String, i64)> {
        extract(&u(text), &u(file))
            .into_iter()
            .map(|i| (i.kind.to_string(), lossy(&i.value), i.line))
            .collect()
    }

    #[test]
    fn extract_matches_js() {
        assert_eq!(
            items(
                "<a href=\"/home\" id=\"main\" data-testid=\"cta\" onClick={() => go()}>x</a>\n<Route path=\"/orders\" />\n<input name=\"email\" />",
                "App.tsx"
            ),
            vec![
                ("link".to_string(), "/home".to_string(), 1i64),
                ("field".to_string(), "email".to_string(), 3i64),
                ("handler".to_string(), "onClick go".to_string(), 1i64),
                ("testid".to_string(), "cta".to_string(), 1i64),
                ("id".to_string(), "main".to_string(), 1i64),
                ("route".to_string(), "/orders".to_string(), 2i64)
            ] as Vec<(String, String, i64)>
        );
        assert_eq!(
            items(
                "<form action=/save><a href=/x?q=\u{1f600} id=\u{130}d hx-post=/p data-cy=c>\n<input name=e></form>",
                "index.html"
            ),
            vec![
                ("link".to_string(), "/save".to_string(), 1i64),
                ("link".to_string(), "/x?q=\u{1f600}".to_string(), 1i64),
                ("id".to_string(), "\u{130}d".to_string(), 1i64),
                ("link".to_string(), "/p".to_string(), 1i64),
                ("testid".to_string(), "c".to_string(), 1i64),
                ("field".to_string(), "e".to_string(), 2i64)
            ] as Vec<(String, String, i64)>
        );
        assert_eq!(
            items(
                "<button @click=\"save\" v-model=\"form.name\" :href=\"'/a'\" :to=\"{ path: '/b' }\">",
                "A.vue"
            ),
            vec![
                ("link".to_string(), "/a".to_string(), 1i64),
                ("field".to_string(), "form.name".to_string(), 1i64),
                ("handler".to_string(), "@click save".to_string(), 1i64),
                ("link".to_string(), "/b".to_string(), 1i64)
            ] as Vec<(String, String, i64)>
        );
        assert_eq!(
            items(
                "Button(\"Save\") { vm.save() }\n.onSubmit { submit() }\nTextField(\"E\", text: $caf\u{e9}.name)\n.accessibility(identifier: \"id1\")\naddTarget(self, action: #selector(self.logIn), for: .touchUpInside)\nList { }.onDelete(perform: remove)",
                "V.swift"
            ),
            vec![
                ("handler".to_string(), "action logIn".to_string(), 5i64),
                ("field".to_string(), "caf\u{e9}.name".to_string(), 3i64),
                ("handler".to_string(), "onSubmit submit".to_string(), 2i64),
                ("handler".to_string(), "onDelete remove".to_string(), 6i64),
                ("handler".to_string(), "action vm.save".to_string(), 1i64),
                ("testid".to_string(), "id1".to_string(), 4i64)
            ] as Vec<(String, String, i64)>
        );
        assert_eq!(
            items(
                "Navigator.pushNamed(context, '/settings');\nGet.toNamed('/x');\nMaterialApp(routes: {'/a': (c) => A(), r'/p/$id': (c) => P()});\nGetPage(name: '/s', page: () => S())\nElevatedButton(onPressed: _submit, key: ValueKey<String>('k'))\nNavigator.restorablePushReplacementNamed<void>(context, '/r');",
                "main.dart"
            ),
            vec![
                ("link".to_string(), "/settings".to_string(), 1i64),
                ("link".to_string(), "/r".to_string(), 6i64),
                ("link".to_string(), "/x".to_string(), 2i64),
                ("handler".to_string(), "onPressed _submit".to_string(), 5i64),
                ("testid".to_string(), "k".to_string(), 5i64),
                ("route".to_string(), "/a".to_string(), 3i64),
                ("route".to_string(), "/p/$id".to_string(), 3i64),
                ("route".to_string(), "/s".to_string(), 4i64)
            ] as Vec<(String, String, i64)>
        );
        assert_eq!(
            items(
                "btn.setOnClickListener { v -> viewModel.logIn() }\nModifier.clickable { open() }\ncomposable(\"home\") {}\ndialog(route = \"d\")\nButton(onClick = ::go)",
                "Main.kt"
            ),
            vec![
                ("handler".to_string(), "clickable open".to_string(), 2i64),
                ("handler".to_string(), "onClick ::go".to_string(), 5i64),
                ("handler".to_string(), "setOnClickListener viewModel.logIn".to_string(), 1i64),
                ("route".to_string(), "home".to_string(), 3i64),
                ("route".to_string(), "d".to_string(), 4i64)
            ] as Vec<(String, String, i64)>
        );
        assert_eq!(
            items(
                "<Button android:id=\"@+id/save\" android:onClick=\"@{() -> vm.save(x)}\" />\n<View android:onClick=\"go&#x41;\" android:id='@id/v' />",
                "activity.xml"
            ),
            vec![
                ("id".to_string(), "save".to_string(), 1i64),
                ("handler".to_string(), "android:onClick vm.save".to_string(), 1i64),
                ("id".to_string(), "v".to_string(), 2i64)
            ] as Vec<(String, String, i64)>
        );
        assert_eq!(
            items(
                "import { Routes as R } from '@angular/router';\nconst appRoutes: R = [{ path: 'a', children: [{ path: '', redirectTo: '/b' }] }];\nconst x = { redirectTo: '/no' };",
                "app.routes.ts"
            ),
            vec![
                ("link".to_string(), "/b".to_string(), 2i64),
                ("route".to_string(), "a".to_string(), 2i64)
            ] as Vec<(String, String, i64)>
        );
        assert_eq!(
            items(
                "router.push({ path: '/p' })\nrouter.push('/q')\nredirect(303, '/login' as Route)\nNextResponse.redirect(new URL('/in', req.url))\nwindow.location = '/w'\nhistory.pushState({}, '', '/h')\nimport { goto } from '$app/navigation'; goto('/g')",
                "page.ts"
            ),
            vec![
                ("link".to_string(), "/q".to_string(), 2i64),
                ("link".to_string(), "/login".to_string(), 3i64),
                ("link".to_string(), "/in".to_string(), 4i64),
                ("link".to_string(), "/w".to_string(), 5i64),
                ("link".to_string(), "/h".to_string(), 6i64),
                ("link".to_string(), "/p".to_string(), 1i64),
                ("link".to_string(), "/g".to_string(), 7i64)
            ] as Vec<(String, String, i64)>
        );
        assert_eq!(
            items(
                "const r = { path: '\u{1f600}/\u{130}' };\n<Stack.Screen name=\"Home\" />\n<Link to={{ pathname: '/l' }} />\nregister('f'); useField('u'); getFieldProps({ name: 'n' })",
                "Nav.jsx"
            ),
            vec![
                ("field".to_string(), "f".to_string(), 4i64),
                ("field".to_string(), "n".to_string(), 4i64),
                ("field".to_string(), "u".to_string(), 4i64),
                ("link".to_string(), "/l".to_string(), 3i64),
                ("route".to_string(), "Home".to_string(), 2i64),
                ("route".to_string(), "\u{1f600}/\u{130}".to_string(), 1i64)
            ] as Vec<(String, String, i64)>
        );
        assert_eq!(
            items(
                "<x href=\"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\"/> <y href=\"${x}\"/>",
                "a.html"
            ),
            vec![] as Vec<(String, String, i64)>
        );
        assert_eq!(items("no stack", "readme.md"), vec![] as Vec<(String, String, i64)>);
    }

    #[test]
    fn summary_matches_js() {
        let items: Vec<Value> = ["link", "file", "link", "route"]
            .iter()
            .map(|k| {
                let mut o = Obj::new();
                o.set("kind", Value::str(k));
                Value::Obj(o)
            })
            .collect();
        assert_eq!(
            summary(&items),
            u("2 links, 0 fields, 0 handlers, 0 test ids, 0 ids, 1 routes, 1 files")
        );
    }

    #[test]
    fn main_argument_errors_match_js() {
        assert_eq!(main(&[u("--help")]), 0);
        assert_eq!(main(&[u("--nope")]), 1);
        assert_eq!(main(&[u("--file")]), 1);
        assert_eq!(main(&[u("--file=")]), 1);
        assert_eq!(main(&[u("--file"), u("--json")]), 1);
    }
}
