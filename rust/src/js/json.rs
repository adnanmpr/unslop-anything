use indexmap::IndexMap;

use super::{S, s};

#[derive(Clone, Debug, PartialEq)]
pub enum Value {
    Undefined,
    Null,
    Bool(bool),
    Num(f64),
    Str(S),
    Arr(Vec<Value>),
    Obj(Obj),
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Obj(IndexMap<S, Value>);

fn array_index(key: &[u16]) -> Option<u32> {
    if key.is_empty() || key.len() > 10 {
        return None;
    }
    if key.len() > 1 && key[0] == u16::from(b'0') {
        return None;
    }
    let mut n: u64 = 0;
    for &c in key {
        if !(0x30..=0x39).contains(&c) {
            return None;
        }
        n = n * 10 + u64::from(c - 0x30);
    }
    if n < 4_294_967_295 { Some(n as u32) } else { None }
}

impl Obj {
    pub fn new() -> Obj {
        Obj(IndexMap::new())
    }

    pub fn get(&self, key: &str) -> Option<&Value> {
        self.0.get(&s(key))
    }

    pub fn get_u(&self, key: &[u16]) -> Option<&Value> {
        self.0.get(key)
    }

    pub fn get_mut(&mut self, key: &str) -> Option<&mut Value> {
        self.0.get_mut(&s(key))
    }

    pub fn has(&self, key: &str) -> bool {
        self.0.contains_key(&s(key))
    }

    pub fn set(&mut self, key: &str, value: Value) {
        self.0.insert(s(key), value);
    }

    pub fn set_u(&mut self, key: S, value: Value) {
        self.0.insert(key, value);
    }

    pub fn remove(&mut self, key: &str) -> Option<Value> {
        self.0.shift_remove(&s(key))
    }

    pub fn len(&self) -> usize {
        self.0.len()
    }

    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }

    pub fn keys(&self) -> Vec<S> {
        let mut ints: Vec<(u32, S)> = Vec::new();
        let mut rest: Vec<S> = Vec::new();
        for k in self.0.keys() {
            match array_index(k) {
                Some(n) => ints.push((n, k.clone())),
                None => rest.push(k.clone()),
            }
        }
        ints.sort_by_key(|(n, _)| *n);
        ints.into_iter().map(|(_, k)| k).chain(rest).collect()
    }

    pub fn entries(&self) -> Vec<(S, &Value)> {
        self.keys()
            .into_iter()
            .map(|k| {
                let v = &self.0[&k];
                (k, v)
            })
            .collect()
    }
}

impl Value {
    pub fn str(text: &str) -> Value {
        Value::Str(s(text))
    }

    pub fn as_str(&self) -> Option<&[u16]> {
        match self {
            Value::Str(t) => Some(t),
            _ => None,
        }
    }

    pub fn as_obj(&self) -> Option<&Obj> {
        match self {
            Value::Obj(o) => Some(o),
            _ => None,
        }
    }

    pub fn as_arr(&self) -> Option<&Vec<Value>> {
        match self {
            Value::Arr(a) => Some(a),
            _ => None,
        }
    }

    pub fn is_nullish(&self) -> bool {
        matches!(self, Value::Null | Value::Undefined)
    }

    pub fn get(&self, key: &str) -> &Value {
        static UNDEFINED: Value = Value::Undefined;
        match self {
            Value::Obj(o) => o.get(key).unwrap_or(&UNDEFINED),
            _ => &UNDEFINED,
        }
    }

    pub fn type_of(&self) -> &'static str {
        match self {
            Value::Undefined => "undefined",
            Value::Null | Value::Arr(_) | Value::Obj(_) => "object",
            Value::Bool(_) => "boolean",
            Value::Num(_) => "number",
            Value::Str(_) => "string",
        }
    }
}

fn quote(out: &mut S, text: &[u16]) {
    out.push(u16::from(b'"'));
    let n = text.len();
    let mut i = 0;
    while i < n {
        let c = text[i];
        match c {
            0x22 => out.extend(s("\\\"")),
            0x5c => out.extend(s("\\\\")),
            0x08 => out.extend(s("\\b")),
            0x0c => out.extend(s("\\f")),
            0x0a => out.extend(s("\\n")),
            0x0d => out.extend(s("\\r")),
            0x09 => out.extend(s("\\t")),
            c if c < 0x20 => out.extend(s(&format!("\\u{c:04x}"))),
            0xd800..=0xdbff if i + 1 < n && (0xdc00..=0xdfff).contains(&text[i + 1]) => {
                out.push(c);
                out.push(text[i + 1]);
                i += 1;
            }
            0xd800..=0xdfff => out.extend(s(&format!("\\u{c:04x}"))),
            c => out.push(c),
        }
        i += 1;
    }
    out.push(u16::from(b'"'));
}

pub fn quote_str(text: &[u16]) -> S {
    let mut out = S::new();
    quote(&mut out, text);
    out
}

fn write(out: &mut S, v: &Value, gap: &[u16], indent: &mut S) -> bool {
    match v {
        Value::Undefined => return false,
        Value::Null => out.extend(s("null")),
        Value::Bool(b) => out.extend(s(if *b { "true" } else { "false" })),
        Value::Num(n) => {
            if n.is_finite() {
                out.extend(super::num(*n));
            } else {
                out.extend(s("null"));
            }
        }
        Value::Str(t) => quote(out, t),
        Value::Arr(items) => {
            if items.is_empty() {
                out.extend(s("[]"));
                return true;
            }
            let stepback = indent.clone();
            indent.extend_from_slice(gap);
            out.push(u16::from(b'['));
            for (i, item) in items.iter().enumerate() {
                if i > 0 {
                    out.push(u16::from(b','));
                }
                if !gap.is_empty() {
                    out.push(u16::from(b'\n'));
                    out.extend_from_slice(indent);
                }
                if !write(out, item, gap, indent) {
                    out.extend(s("null"));
                }
            }
            if !gap.is_empty() {
                out.push(u16::from(b'\n'));
                out.extend_from_slice(&stepback);
            }
            out.push(u16::from(b']'));
            *indent = stepback;
        }
        Value::Obj(o) => {
            let stepback = indent.clone();
            indent.extend_from_slice(gap);
            let mut any = false;
            out.push(u16::from(b'{'));
            for (k, val) in o.entries() {
                if matches!(val, Value::Undefined) {
                    continue;
                }
                if any {
                    out.push(u16::from(b','));
                }
                any = true;
                if !gap.is_empty() {
                    out.push(u16::from(b'\n'));
                    out.extend_from_slice(indent);
                }
                quote(out, &k);
                out.push(u16::from(b':'));
                if !gap.is_empty() {
                    out.push(u16::from(b' '));
                }
                write(out, val, gap, indent);
            }
            if any && !gap.is_empty() {
                out.push(u16::from(b'\n'));
                out.extend_from_slice(&stepback);
            }
            out.push(u16::from(b'}'));
            *indent = stepback;
        }
    }
    true
}

pub fn stringify(v: &Value, gap: usize) -> Option<S> {
    let mut out = S::new();
    let gap: S = vec![u16::from(b' '); gap.min(10)];
    let mut indent = S::new();
    if write(&mut out, v, &gap, &mut indent) { Some(out) } else { None }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Tok {
    Str,
    Num,
    LBrace,
    RBrace,
    LBrack,
    RBrack,
    True,
    False,
    Null,
    Ws,
    Colon,
    Comma,
    Illegal,
    Eos,
}

fn tok_of(c: u16) -> Tok {
    match c {
        0x22 => Tok::Str,
        0x2d | 0x30..=0x39 => Tok::Num,
        0x7b => Tok::LBrace,
        0x7d => Tok::RBrace,
        0x5b => Tok::LBrack,
        0x5d => Tok::RBrack,
        0x74 => Tok::True,
        0x66 => Tok::False,
        0x6e => Tok::Null,
        0x20 | 0x09 | 0x0a | 0x0d => Tok::Ws,
        0x3a => Tok::Colon,
        0x2c => Tok::Comma,
        _ => Tok::Illegal,
    }
}

struct Parser<'a> {
    src: &'a [u16],
    pos: usize,
}

const MAX_CONTEXT: usize = 10;
const MIN_LENGTH_FOR_CONTEXT: usize = MAX_CONTEXT * 2 + 1;

impl Parser<'_> {
    fn peek(&self) -> Tok {
        self.src.get(self.pos).map_or(Tok::Eos, |&c| tok_of(c))
    }

    fn skip_ws(&mut self) {
        while self.peek() == Tok::Ws {
            self.pos += 1;
        }
    }

    fn location(&self) -> String {
        let mut line = 1;
        let mut last_break = 0usize;
        let mut i = 0usize;
        while i < self.pos {
            if self.src[i] == 0x0d && i + 1 < self.pos && self.src[i + 1] == 0x0a {
                i += 1;
            }
            if self.src[i] == 0x0d || self.src[i] == 0x0a {
                line += 1;
                last_break = i + 1;
            }
            i += 1;
        }
        format!(
            " in JSON at position {} (line {} column {})",
            self.pos,
            line,
            1 + self.pos - last_break
        )
    }

    fn fail(&self, tok: Tok, message: Option<&str>) -> String {
        if let Some(m) = message {
            return format!("{m}{}", self.location());
        }
        match tok {
            Tok::Eos => "Unexpected end of JSON input".to_string(),
            Tok::Num => format!("Unexpected number{}", self.location()),
            Tok::Str => format!("Unexpected string{}", self.location()),
            _ => {
                let src = self.src;
                let special = ["NaN", "Infinity", "undefined", "[object Object]"]
                    .iter()
                    .any(|w| super::eq(src, w));
                if special {
                    return format!("\"{}\" is not valid JSON", super::lossy(src));
                }
                let token = super::lossy(&src[self.pos..self.pos + 1]);
                let len = src.len();
                if len < MIN_LENGTH_FOR_CONTEXT {
                    return format!("Unexpected token '{token}', \"{}\" is not valid JSON", super::lossy(src));
                }
                let pos = self.pos;
                if pos < MAX_CONTEXT {
                    format!(
                        "Unexpected token '{token}', \"{}\"... is not valid JSON",
                        super::lossy(&src[..pos + MAX_CONTEXT])
                    )
                } else if pos < len - MAX_CONTEXT {
                    format!(
                        "Unexpected token '{token}', ...\"{}\"... is not valid JSON",
                        super::lossy(&src[pos - MAX_CONTEXT..pos + MAX_CONTEXT])
                    )
                } else {
                    format!(
                        "Unexpected token '{token}', ...\"{}\" is not valid JSON",
                        super::lossy(&src[pos - MAX_CONTEXT..])
                    )
                }
            }
        }
    }

    fn fail_char(&self) -> String {
        let tok = self.src.get(self.pos).map_or(Tok::Eos, |&c| match tok_of(c) {
            Tok::Ws => Tok::Illegal,
            t => t,
        });
        self.fail(tok, None)
    }

    fn literal(&mut self, word: &str) -> Result<(), String> {
        let w: Vec<u16> = word.encode_utf16().collect();
        self.pos += 1;
        for &c in &w[1..] {
            match self.src.get(self.pos) {
                None => return Err(self.fail(Tok::Eos, None)),
                Some(&x) if x == c => self.pos += 1,
                Some(_) => return Err(self.fail_char()),
            }
        }
        Ok(())
    }

    fn digit(&self, at: usize) -> bool {
        self.src.get(at).is_some_and(|c| (0x30..=0x39).contains(c))
    }

    fn number(&mut self) -> Result<f64, String> {
        let start = self.pos;
        if self.src[self.pos] == u16::from(b'-') {
            self.pos += 1;
        }
        if self.src.get(self.pos) == Some(&u16::from(b'0')) {
            self.pos += 1;
            if self.digit(self.pos) {
                return Err(self.fail(Tok::Num, None));
            }
        } else {
            if !self.digit(self.pos) {
                return Err(self.fail(Tok::Illegal, Some("No number after minus sign")));
            }
            while self.digit(self.pos) {
                self.pos += 1;
            }
        }
        if self.src.get(self.pos) == Some(&u16::from(b'.')) {
            self.pos += 1;
            if !self.digit(self.pos) {
                return Err(self.fail(Tok::Illegal, Some("Unterminated fractional number")));
            }
            while self.digit(self.pos) {
                self.pos += 1;
            }
        }
        if matches!(self.src.get(self.pos), Some(&0x65) | Some(&0x45)) {
            self.pos += 1;
            if matches!(self.src.get(self.pos), Some(&0x2b) | Some(&0x2d)) {
                self.pos += 1;
            }
            if !self.digit(self.pos) {
                return Err(self.fail(Tok::Illegal, Some("Exponent part is missing a number")));
            }
            while self.digit(self.pos) {
                self.pos += 1;
            }
        }
        let text = super::lossy(&self.src[start..self.pos]);
        Ok(text.parse::<f64>().unwrap_or(f64::NAN))
    }

    fn string(&mut self) -> Result<S, String> {
        self.pos += 1;
        let mut out = S::new();
        loop {
            let Some(&c) = self.src.get(self.pos) else {
                return Err(self.fail(Tok::Illegal, Some("Unterminated string")));
            };
            if c == u16::from(b'"') {
                self.pos += 1;
                return Ok(out);
            }
            if c == u16::from(b'\\') {
                self.pos += 1;
                let Some(&e) = self.src.get(self.pos) else {
                    return Err(self.fail(Tok::Eos, None));
                };
                let mapped = match e {
                    0x22 => Some(0x22),
                    0x5c => Some(0x5c),
                    0x2f => Some(0x2f),
                    0x62 => Some(0x08),
                    0x66 => Some(0x0c),
                    0x6e => Some(0x0a),
                    0x72 => Some(0x0d),
                    0x74 => Some(0x09),
                    _ => None,
                };
                if let Some(m) = mapped {
                    out.push(m);
                    self.pos += 1;
                    continue;
                }
                if e == u16::from(b'u') {
                    let mut v: u32 = 0;
                    for _ in 0..4 {
                        self.pos += 1;
                        let d = self
                            .src
                            .get(self.pos)
                            .and_then(|&h| char::from_u32(u32::from(h)))
                            .and_then(|h| h.to_digit(16));
                        match d {
                            Some(d) => v = v * 16 + d,
                            None => return Err(self.fail(Tok::Illegal, Some("Bad Unicode escape"))),
                        }
                    }
                    out.push(v as u16);
                    self.pos += 1;
                    continue;
                }
                return Err(self.fail(Tok::Illegal, Some("Bad escaped character")));
            }
            if c < 0x20 {
                return Err(self.fail(Tok::Illegal, Some("Bad control character in string literal")));
            }
            out.push(c);
            self.pos += 1;
        }
    }

    fn value(&mut self) -> Result<Value, String> {
        self.skip_ws();
        match self.peek() {
            Tok::Str => Ok(Value::Str(self.string()?)),
            Tok::Num => Ok(Value::Num(self.number()?)),
            Tok::True => {
                self.literal("true")?;
                Ok(Value::Bool(true))
            }
            Tok::False => {
                self.literal("false")?;
                Ok(Value::Bool(false))
            }
            Tok::Null => {
                self.literal("null")?;
                Ok(Value::Null)
            }
            Tok::LBrace => {
                self.pos += 1;
                let mut obj = Obj::new();
                self.skip_ws();
                if self.peek() == Tok::RBrace {
                    self.pos += 1;
                    return Ok(Value::Obj(obj));
                }
                let mut first = true;
                loop {
                    self.skip_ws();
                    if self.peek() != Tok::Str {
                        let m = if first {
                            "Expected property name or '}'"
                        } else {
                            "Expected double-quoted property name"
                        };
                        return Err(self.fail(self.peek(), Some(m)));
                    }
                    first = false;
                    let key = self.string()?;
                    self.skip_ws();
                    if self.peek() != Tok::Colon {
                        return Err(self.fail(self.peek(), Some("Expected ':' after property name")));
                    }
                    self.pos += 1;
                    let v = self.value()?;
                    obj.set_u(key, v);
                    self.skip_ws();
                    match self.peek() {
                        Tok::Comma => self.pos += 1,
                        Tok::RBrace => {
                            self.pos += 1;
                            return Ok(Value::Obj(obj));
                        }
                        t => {
                            return Err(self.fail(t, Some("Expected ',' or '}' after property value")));
                        }
                    }
                }
            }
            Tok::LBrack => {
                self.pos += 1;
                let mut items = Vec::new();
                self.skip_ws();
                if self.peek() == Tok::RBrack {
                    self.pos += 1;
                    return Ok(Value::Arr(items));
                }
                loop {
                    items.push(self.value()?);
                    self.skip_ws();
                    match self.peek() {
                        Tok::Comma => self.pos += 1,
                        Tok::RBrack => {
                            self.pos += 1;
                            return Ok(Value::Arr(items));
                        }
                        t => {
                            return Err(self.fail(t, Some("Expected ',' or ']' after array element")));
                        }
                    }
                }
            }
            t => Err(self.fail(t, None)),
        }
    }
}

pub fn parse(src: &[u16]) -> Result<Value, String> {
    let mut p = Parser { src, pos: 0 };
    let v = p.value()?;
    p.skip_ws();
    if p.peek() != Tok::Eos {
        return Err(format!(
            "Unexpected non-whitespace character after JSON{}",
            p.location().replacen(" in JSON", "", 1)
        ));
    }
    Ok(v)
}

pub fn parse_str(src: &str) -> Result<Value, String> {
    parse(&s(src))
}
