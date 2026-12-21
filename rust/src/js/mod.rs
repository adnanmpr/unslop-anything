pub mod fs;
pub mod json;
pub mod path;

use std::cell::RefCell;
use std::collections::HashMap;
use std::rc::Rc;

pub use js_compat::jsre;
pub use js_compat::string::{S, u};
pub use js_compat::w;

pub struct JsThrow(pub String);

pub fn throw(message: impl Into<String>) -> ! {
    std::panic::panic_any(JsThrow(message.into()))
}

pub fn quiet_throws() {
    let default = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        if info.payload().downcast_ref::<JsThrow>().is_none() {
            default(info);
        }
    }));
}

pub fn try_js<T>(f: impl FnOnce() -> T) -> Result<T, String> {
    match std::panic::catch_unwind(std::panic::AssertUnwindSafe(f)) {
        Ok(v) => Ok(v),
        Err(payload) => match payload.downcast::<JsThrow>() {
            Ok(t) => Err(t.0),
            Err(other) => std::panic::resume_unwind(other),
        },
    }
}

pub fn s(text: &str) -> S {
    text.encode_utf16().collect()
}

pub fn lossy(text: &[u16]) -> String {
    String::from_utf16_lossy(text)
}

pub fn cat(parts: &[&[u16]]) -> S {
    js_compat::string::cat(parts)
}

pub fn eq(a: &[u16], b: &str) -> bool {
    let mut it = b.encode_utf16();
    for &c in a {
        if it.next() != Some(c) {
            return false;
        }
    }
    it.next().is_none()
}

pub fn ch(text: &[u16], i: i64) -> Option<u16> {
    js_compat::string::at(text, i)
}

pub fn is(text: &[u16], i: i64, c: char) -> bool {
    let mut buf = [0u16; 2];
    let enc = c.encode_utf16(&mut buf);
    enc.len() == 1 && ch(text, i) == Some(enc[0])
}

pub fn ch_str(text: &[u16], i: i64) -> S {
    match ch(text, i) {
        Some(c) => vec![c],
        None => s("undefined"),
    }
}

pub fn char_code_at(text: &[u16], i: i64) -> f64 {
    ch(text, i).map_or(f64::NAN, f64::from)
}

pub fn code_point_at(text: &[u16], i: i64) -> Option<u32> {
    let c = ch(text, i)?;
    if (0xd800..0xdc00).contains(&c)
        && let Some(d) = ch(text, i + 1)
        && (0xdc00..0xe000).contains(&d)
    {
        return Some(0x10000 + ((u32::from(c) - 0xd800) << 10) + (u32::from(d) - 0xdc00));
    }
    Some(u32::from(c))
}

pub fn from_code_point(cp: u32) -> S {
    if cp >= 0x10000 {
        let v = cp - 0x10000;
        vec![(0xd800 + (v >> 10)) as u16, (0xdc00 + (v & 0x3ff)) as u16]
    } else {
        vec![cp as u16]
    }
}

pub fn slice(text: &[u16], start: i64, end: i64) -> S {
    js_compat::string::slice(text, start, end)
}

pub fn slice_from(text: &[u16], start: i64) -> S {
    js_compat::string::slice_from(text, start)
}

fn clamp_range(len: usize, start: i64, end: i64) -> (usize, usize) {
    let fix = |i: i64| -> usize {
        if i < 0 {
            (len as i64 + i).max(0) as usize
        } else {
            (i as usize).min(len)
        }
    };
    (fix(start), fix(end))
}

pub fn sub(text: &[u16], start: i64, end: i64) -> &[u16] {
    let (a, b) = clamp_range(text.len(), start, end);
    if a >= b { &text[0..0] } else { &text[a..b] }
}

pub fn sub_from(text: &[u16], start: i64) -> &[u16] {
    sub(text, start, text.len() as i64)
}

pub fn substring(text: &[u16], start: i64, end: i64) -> S {
    let len = text.len() as i64;
    let a = start.clamp(0, len) as usize;
    let b = end.clamp(0, len) as usize;
    let (lo, hi) = if a <= b { (a, b) } else { (b, a) };
    text[lo..hi].to_vec()
}

fn find_unit(text: &[u16], from: usize, unit: u16) -> Option<usize> {
    const LANES: usize = 32;
    let mut i = from;
    while i + LANES <= text.len() {
        let chunk = &text[i..i + LANES];
        if chunk.iter().fold(false, |hit, &c| hit | (c == unit)) {
            return chunk.iter().position(|&c| c == unit).map(|k| i + k);
        }
        i += LANES;
    }
    text[i..].iter().position(|&c| c == unit).map(|k| i + k)
}

fn rfind_unit(text: &[u16], upto: usize, unit: u16) -> Option<usize> {
    const LANES: usize = 32;
    let mut end = upto;
    while end >= LANES {
        let chunk = &text[end - LANES..end];
        if chunk.iter().fold(false, |hit, &c| hit | (c == unit)) {
            return chunk.iter().rposition(|&c| c == unit).map(|k| end - LANES + k);
        }
        end -= LANES;
    }
    text[..end].iter().rposition(|&c| c == unit)
}

thread_local! {
    static PINNED: RefCell<Vec<(usize, usize, u64)>> = const { RefCell::new(Vec::new()) };
    static EPOCH: std::cell::Cell<u64> = const { std::cell::Cell::new(0) };
}

pub struct Pin<'a> {
    epoch: u64,
    _code: std::marker::PhantomData<&'a [u16]>,
}

pub fn pin(code: &[u16]) -> Pin<'_> {
    let epoch = EPOCH.with(|e| {
        e.set(e.get() + 1);
        e.get()
    });
    PINNED.with(|p| p.borrow_mut().push((code.as_ptr() as usize, code.len(), epoch)));
    Pin {
        epoch,
        _code: std::marker::PhantomData,
    }
}

impl Drop for Pin<'_> {
    fn drop(&mut self) {
        PINNED.with(|p| p.borrow_mut().retain(|(_, _, epoch)| *epoch != self.epoch));
    }
}

pub fn pin_epoch(code: &[u16]) -> Option<u64> {
    let key = (code.as_ptr() as usize, code.len());
    PINNED.with(|p| {
        p.borrow()
            .iter()
            .rev()
            .find(|(ptr, len, _)| (*ptr, *len) == key)
            .map(|(_, _, epoch)| *epoch)
    })
}

pub fn same_text(stored: &[u16], stored_epoch: Option<u64>, code: &[u16]) -> bool {
    match (stored_epoch, pin_epoch(code)) {
        (Some(a), Some(b)) if a == b => true,
        _ => stored == code,
    }
}

pub fn index_of(text: &[u16], search: &[u16]) -> i64 {
    index_of_from(text, search, 0)
}

thread_local! {
    static FIND_MEMO: RefCell<Vec<(u64, S, usize, i64)>> = const { RefCell::new(Vec::new()) };
}

pub fn index_of_from(text: &[u16], search: &[u16], from: i64) -> i64 {
    let start = from.clamp(0, text.len() as i64) as usize;
    let Some(epoch) = pin_epoch(text).filter(|_| search.len() > 1) else {
        return search_from(text, search, start);
    };
    let known = FIND_MEMO.with(|memo| {
        memo.borrow().iter().find_map(|(e, needle, at, found)| {
            (*e == epoch && needle.as_slice() == search && *at <= start && (*found == -1 || start as i64 <= *found)).then_some(*found)
        })
    });
    if let Some(found) = known {
        return found;
    }
    let found = search_from(text, search, start);
    FIND_MEMO.with(|memo| {
        let mut memo = memo.borrow_mut();
        memo.retain(|(e, needle, _, _)| *e == epoch && needle.as_slice() != search);
        if memo.len() >= 32 {
            memo.remove(0);
        }
        memo.push((epoch, search.to_vec(), start, found));
    });
    found
}

fn search_from(text: &[u16], search: &[u16], start: usize) -> i64 {
    let Some(&first) = search.first() else {
        return start as i64;
    };
    if search.len() > text.len() {
        return -1;
    }
    let last = text.len() - search.len();
    let mut i = start;
    while i <= last {
        match find_unit(&text[..last + 1], i, first) {
            None => return -1,
            Some(k) => {
                if text[k..k + search.len()] == *search {
                    return k as i64;
                }
                i = k + 1;
            }
        }
    }
    -1
}

pub fn last_index_of(text: &[u16], search: &[u16]) -> i64 {
    last_index_of_from(text, search, text.len() as i64)
}

pub fn last_index_of_from(text: &[u16], search: &[u16], from: i64) -> i64 {
    let len = text.len() as i64;
    let slen = search.len() as i64;
    let start = from.clamp(0, len);
    let k = start.min(len - slen);
    if k < 0 {
        return -1;
    }
    let Some(&first) = search.first() else {
        return k;
    };
    let mut upto = k as usize + 1;
    while let Some(at) = rfind_unit(text, upto, first) {
        if text[at..at + search.len()] == *search {
            return at as i64;
        }
        upto = at;
    }
    -1
}

pub fn last_index_of_from_f(text: &[u16], search: &[u16], from: f64) -> i64 {
    if from.is_nan() {
        return last_index_of(text, search);
    }
    let f = if from == f64::INFINITY {
        i64::MAX / 4
    } else if from == f64::NEG_INFINITY {
        i64::MIN / 4
    } else {
        from.trunc() as i64
    };
    last_index_of_from(text, search, f)
}

pub fn includes(text: &[u16], search: &[u16]) -> bool {
    index_of(text, search) >= 0
}

pub fn starts_with(text: &[u16], search: &[u16]) -> bool {
    text.starts_with(search)
}

pub fn starts_with_at(text: &[u16], search: &[u16], pos: i64) -> bool {
    let p = pos.clamp(0, text.len() as i64) as usize;
    text[p..].starts_with(search)
}

pub fn ends_with(text: &[u16], search: &[u16]) -> bool {
    text.ends_with(search)
}

pub fn is_space(c: u16) -> bool {
    js_compat::string::is_js_space(c)
}

pub fn trim(text: &[u16]) -> &[u16] {
    js_compat::string::trim(text)
}

pub fn trim_start(text: &[u16]) -> &[u16] {
    let start = text.iter().position(|&c| !is_space(c)).unwrap_or(text.len());
    &text[start..]
}

pub fn trim_end(text: &[u16]) -> &[u16] {
    let end = text.iter().rposition(|&c| !is_space(c)).map_or(0, |i| i + 1);
    &text[..end]
}

pub fn to_lower(text: &[u16]) -> S {
    js_compat::string::to_lower(text)
}

pub fn to_upper(text: &[u16]) -> S {
    if text.iter().all(|&c| c < 0x80) {
        return text.iter().map(|&c| (c as u8).to_ascii_uppercase() as u16).collect();
    }
    let mut out = Vec::with_capacity(text.len());
    for r in char::decode_utf16(text.iter().copied()) {
        match r {
            Ok(c) => {
                for up in c.to_uppercase() {
                    let mut buf = [0u16; 2];
                    out.extend_from_slice(up.encode_utf16(&mut buf));
                }
            }
            Err(e) => out.push(e.unpaired_surrogate()),
        }
    }
    out
}

pub fn split(text: &[u16], sep: &[u16]) -> Vec<S> {
    js_compat::string::split(text, sep)
}

pub fn join<T: AsRef<[u16]>>(parts: &[T], sep: &[u16]) -> S {
    let mut out = S::new();
    for (i, p) in parts.iter().enumerate() {
        if i > 0 {
            out.extend_from_slice(sep);
        }
        out.extend_from_slice(p.as_ref());
    }
    out
}

pub fn repeat(text: &[u16], count: usize) -> S {
    text.repeat(count)
}

pub fn pad_start(text: &[u16], len: usize, fill: &[u16]) -> S {
    js_compat::string::pad_start(text, len as f64, fill).unwrap_or_else(|e| throw(e.to_string()))
}

pub fn pad_end(text: &[u16], len: usize, fill: &[u16]) -> S {
    js_compat::string::pad_end(text, len as f64, fill).unwrap_or_else(|e| throw(e.to_string()))
}

pub fn replace_str(text: &[u16], search: &[u16], replacement: &[u16]) -> S {
    js_compat::string::replace_str(text, search, replacement)
}

pub fn replace_all_str(text: &[u16], search: &[u16], replacement: &[u16]) -> S {
    js_compat::string::replace_all_str(text, search, replacement)
}

pub fn num(n: f64) -> S {
    js_compat::number::to_units(n)
}

pub fn int(n: i64) -> S {
    s(&n.to_string())
}

pub fn to_number(text: &[u16]) -> f64 {
    js_compat::number::string_to_number(text)
}

pub fn parse_float(text: &[u16]) -> f64 {
    let t = trim_start(text);
    let mut end = 0;
    let digits = |from: usize| -> usize {
        let mut i = from;
        while i < t.len() && (0x30..=0x39).contains(&t[i]) {
            i += 1;
        }
        i
    };
    let mut i = 0;
    if i < t.len() && (t[i] == u16::from(b'+') || t[i] == u16::from(b'-')) {
        i += 1;
    }
    if t[i..].starts_with(&s("Infinity")) {
        return if t.first() == Some(&u16::from(b'-')) {
            f64::NEG_INFINITY
        } else {
            f64::INFINITY
        };
    }
    let int_end = digits(i);
    let mut saw_digit = int_end > i;
    let mut j = int_end;
    if j < t.len() && t[j] == u16::from(b'.') {
        let frac_end = digits(j + 1);
        if frac_end > j + 1 {
            saw_digit = true;
        }
        j = frac_end;
    }
    if saw_digit {
        end = j;
        if j < t.len() && (t[j] == u16::from(b'e') || t[j] == u16::from(b'E')) {
            let mut k = j + 1;
            if k < t.len() && (t[k] == u16::from(b'+') || t[k] == u16::from(b'-')) {
                k += 1;
            }
            let e_end = digits(k);
            if e_end > k {
                end = e_end;
            }
        }
    }
    if !saw_digit {
        return f64::NAN;
    }
    lossy(&t[..end]).parse::<f64>().unwrap_or(f64::NAN)
}

pub fn parse_int(text: &[u16], radix: u32) -> f64 {
    let t = trim_start(text);
    let mut i = 0;
    let mut neg = false;
    if i < t.len() && (t[i] == u16::from(b'+') || t[i] == u16::from(b'-')) {
        neg = t[i] == u16::from(b'-');
        i += 1;
    }
    let mut radix = radix;
    if (radix == 16 || radix == 0)
        && t.len() >= i + 2
        && t[i] == u16::from(b'0')
        && (t[i + 1] == u16::from(b'x') || t[i + 1] == u16::from(b'X'))
    {
        i += 2;
        radix = 16;
    }
    if radix == 0 {
        radix = 10;
    }
    let mut value = 0f64;
    let mut any = false;
    while i < t.len() {
        let Some(d) = char::from_u32(u32::from(t[i])).and_then(|c| c.to_digit(radix)) else {
            break;
        };
        value = value * f64::from(radix) + f64::from(d);
        any = true;
        i += 1;
    }
    if !any {
        return f64::NAN;
    }
    if neg { -value } else { value }
}

pub fn to_hex_string(n: u32) -> S {
    s(&format!("{n:x}"))
}

pub fn math_round(x: f64) -> f64 {
    js_compat::json::math_round(x)
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Flags {
    pub global: bool,
    pub ignore_case: bool,
    pub multiline: bool,
    pub dot_all: bool,
    pub unicode: bool,
    pub sticky: bool,
    pub has_indices: bool,
}

impl Flags {
    fn parse(flags: &str) -> Flags {
        let mut f = Flags::default();
        for c in flags.chars() {
            match c {
                'g' => f.global = true,
                'i' => f.ignore_case = true,
                'm' => f.multiline = true,
                's' => f.dot_all = true,
                'u' => f.unicode = true,
                'y' => f.sticky = true,
                'd' => f.has_indices = true,
                _ => throw(format!("Invalid flags supplied to RegExp constructor '{flags}'")),
            }
        }
        f
    }

    fn text(&self) -> String {
        let mut out = String::new();
        for (on, c) in [
            (self.has_indices, 'd'),
            (self.global, 'g'),
            (self.ignore_case, 'i'),
            (self.multiline, 'm'),
            (self.dot_all, 's'),
            (self.unicode, 'u'),
            (self.sticky, 'y'),
        ] {
            if on {
                out.push(c);
            }
        }
        out
    }
}

#[derive(Clone)]
enum Engine {
    J(jsre::RegExp),
    U(Rc<regress::Regex>),
}

#[derive(Clone)]
struct Scout {
    starts: Rc<[bool; 128]>,
    anchored: jsre::RegExp,
}

#[derive(Clone)]
pub struct Re {
    engine: Engine,
    scout: Option<Scout>,
    anchored_u: Option<Rc<regress::Regex>>,
    source: Rc<[u16]>,
    flags: Flags,
    pub last_index: usize,
}

struct FirstUnits<'a> {
    src: &'a [u16],
    i: usize,
    ignore_case: bool,
    set: [bool; 128],
}

impl FirstUnits<'_> {
    fn at(&self, k: usize) -> u16 {
        self.src.get(k).copied().unwrap_or(0)
    }

    fn is(&self, k: usize, c: u8) -> bool {
        self.at(k) == u16::from(c)
    }

    fn starts(&self, text: &str) -> bool {
        let mut k = self.i;
        text.bytes().all(|b| {
            let ok = self.is(k, b);
            k += 1;
            ok
        })
    }

    fn skip_group(&mut self) -> Option<()> {
        let mut depth = 0;
        let mut in_class = false;
        while self.i < self.src.len() {
            let c = self.src[self.i];
            if c == u16::from(b'\\') {
                self.i += 2;
                continue;
            }
            if in_class {
                in_class = c != u16::from(b']');
            } else if c == u16::from(b'[') {
                in_class = true;
            } else if c == u16::from(b'(') {
                depth += 1;
            } else if c == u16::from(b')') {
                depth -= 1;
                if depth == 0 {
                    self.i += 1;
                    return Some(());
                }
            }
            self.i += 1;
        }
        None
    }

    fn alternative_end(&mut self) -> Option<u16> {
        let mut in_class = false;
        while self.i < self.src.len() {
            let c = self.src[self.i];
            if c == u16::from(b'\\') {
                self.i += 2;
                continue;
            }
            if in_class {
                in_class = c != u16::from(b']');
            } else if c == u16::from(b'[') {
                in_class = true;
            } else if c == u16::from(b'(') {
                self.skip_group()?;
                continue;
            } else if c == u16::from(b'|') || c == u16::from(b')') {
                return Some(c);
            }
            self.i += 1;
        }
        Some(0)
    }

    fn optional_next(&self) -> bool {
        self.is(self.i, b'?') || self.is(self.i, b'*') || self.is(self.i, b'{')
    }

    fn add(&mut self, unit: u16) -> Option<()> {
        if unit >= 128 {
            return None;
        }
        let byte = unit as u8;
        self.set[byte as usize] = true;
        if self.ignore_case && byte.is_ascii_alphabetic() {
            self.set[byte.to_ascii_lowercase() as usize] = true;
            self.set[byte.to_ascii_uppercase() as usize] = true;
        }
        Some(())
    }

    fn item(&mut self) -> Option<()> {
        let c = self.at(self.i);
        if c == u16::from(b'(') {
            if self.starts("(?:") {
                self.i += 3;
            } else if self.starts("(?<") && !self.is(self.i + 3, b'=') && !self.is(self.i + 3, b'!') {
                while !self.is(self.i, b'>') {
                    if self.i >= self.src.len() {
                        return None;
                    }
                    self.i += 1;
                }
                self.i += 1;
            } else if self.is(self.i + 1, b'?') {
                return None;
            } else {
                self.i += 1;
            }
            if self.alternatives()? != u16::from(b')') {
                return None;
            }
            self.i += 1;
            return (!self.optional_next()).then_some(());
        }
        let unit = if c == u16::from(b'\\') {
            let d = self.at(self.i + 1);
            if !(d < 128 && b"^$\\.*+?()[]{}|/-".contains(&(d as u8))) {
                return None;
            }
            self.i += 2;
            d
        } else {
            if c == 0 || (c < 128 && b"^$\\.*+?()[]{}|".contains(&(c as u8))) {
                return None;
            }
            self.i += 1;
            c
        };
        if self.optional_next() {
            return None;
        }
        self.add(unit)
    }

    fn alternatives(&mut self) -> Option<u16> {
        loop {
            while self.starts("(?<=") || self.starts("(?<!") {
                self.skip_group()?;
            }
            self.item()?;
            let end = self.alternative_end()?;
            if end != u16::from(b'|') {
                return Some(end);
            }
            self.i += 1;
        }
    }
}

fn anchored_unicode(source: &[u16], flags: Flags) -> Option<Rc<regress::Regex>> {
    if !flags.unicode || !flags.sticky || flags.multiline {
        return None;
    }
    let mut i = 0;
    let mut in_class = false;
    while i < source.len() {
        let c = source[i];
        let next = source.get(i + 1).copied().unwrap_or(0);
        if c == u16::from(b'\\') {
            if !in_class && (next == u16::from(b'b') || next == u16::from(b'B')) {
                return None;
            }
            i += 2;
            continue;
        }
        if in_class {
            in_class = c != u16::from(b']');
        } else if c == u16::from(b'[') {
            in_class = true;
        } else if c == u16::from(b'^') {
            return None;
        } else if c == u16::from(b'(') && next == u16::from(b'?') && source.get(i + 2) == Some(&u16::from(b'<')) {
            let after = source.get(i + 3).copied().unwrap_or(0);
            if after == u16::from(b'=') || after == u16::from(b'!') {
                return None;
            }
        }
        i += 1;
    }
    let wrapped = [s("^(?:"), source.to_vec(), s(")")].concat();
    let mut inner = flags;
    inner.sticky = false;
    inner.global = false;
    match compile(&wrapped, inner) {
        Engine::U(r) => Some(r),
        Engine::J(_) => None,
    }
}

fn scout_for(source: &[u16], flags: Flags) -> Option<Scout> {
    if flags.unicode || flags.sticky || !(source.starts_with(&s("(?<!")) || source.starts_with(&s("(?<="))) {
        return None;
    }
    let mut first = FirstUnits {
        src: source,
        i: 0,
        ignore_case: flags.ignore_case,
        set: [false; 128],
    };
    if first.alternatives()? != 0 || first.i < source.len() {
        return None;
    }
    let mut inner = flags;
    inner.global = false;
    inner.has_indices = false;
    inner.sticky = true;
    let anchored = jsre::RegExp::new(source, &inner.text()).ok()?;
    Some(Scout {
        starts: Rc::new(first.set),
        anchored,
    })
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct M {
    pub index: usize,
    pub end: usize,
    caps: Vec<Option<S>>,
    named: Vec<(S, Option<S>)>,
}

impl M {
    pub fn s(&self) -> &[u16] {
        self.caps[0].as_deref().unwrap_or_default()
    }

    pub fn g(&self, i: usize) -> Option<&[u16]> {
        self.caps.get(i).and_then(|c| c.as_deref())
    }

    pub fn len(&self) -> usize {
        self.end - self.index
    }

    pub fn is_empty(&self) -> bool {
        self.end == self.index
    }

    pub fn idx(&self) -> i64 {
        self.index as i64
    }

    pub fn group_count(&self) -> usize {
        self.caps.len() - 1
    }

    pub fn named(&self, name: &str) -> Option<&[u16]> {
        self.named.iter().find(|(n, _)| eq(n, name)).and_then(|(_, v)| v.as_deref())
    }

    pub fn has_groups(&self) -> bool {
        !self.named.is_empty()
    }
}

type Cache = HashMap<(Vec<u16>, String), Re>;

thread_local! {
    static CACHE: RefCell<Cache> = RefCell::new(HashMap::new());
}

fn compile(source: &[u16], flags: Flags) -> Engine {
    if flags.unicode {
        let mut rf = String::new();
        if flags.ignore_case {
            rf.push('i');
        }
        if flags.multiline {
            rf.push('m');
        }
        if flags.dot_all {
            rf.push('s');
        }
        rf.push('u');
        let cps: Vec<u32> = char::decode_utf16(source.iter().copied())
            .map(|r| r.map_or_else(|e| u32::from(e.unpaired_surrogate()), u32::from))
            .collect();
        match regress::Regex::from_unicode(cps.into_iter(), regress::Flags::from(rf.as_str())) {
            Ok(r) => Engine::U(Rc::new(r)),
            Err(e) => throw(format!("Invalid regular expression: /{}/{}: {e}", lossy(source), flags.text())),
        }
    } else {
        let mut inner = flags;
        inner.global = true;
        inner.has_indices = false;
        match jsre::RegExp::new(source, &inner.text()) {
            Ok(r) => Engine::J(r),
            Err(e) => throw(e.message.clone()),
        }
    }
}

fn scouted(scout: &mut Scout, input: &[u16], from: usize) -> Result<Option<jsre::Match>, jsre::JsError> {
    let mut at = from;
    while let Some(k) = input
        .get(at..)
        .and_then(|rest| rest.iter().position(|&c| c < 128 && scout.starts[c as usize]))
    {
        let start = at + k;
        scout.anchored.last_index = start;
        if let Some(m) = scout.anchored.try_exec(input)? {
            return Ok(Some(m));
        }
        at = start + 1;
    }
    Ok(None)
}

impl Re {
    pub fn lit(source: &str, flags: &str) -> Re {
        let src = s(source);
        let f = Flags::parse(flags);
        Re {
            engine: compile(&src, f),
            scout: scout_for(&src, f),
            anchored_u: anchored_unicode(&src, f),
            source: src.into(),
            flags: f,
            last_index: 0,
        }
    }

    pub fn new(source: &[u16], flags: &str) -> Re {
        let key = (source.to_vec(), flags.to_string());
        if let Some(r) = CACHE.with(|c| c.borrow().get(&key).cloned()) {
            return r;
        }
        let f = Flags::parse(flags);
        let made = Re {
            engine: compile(source, f),
            scout: scout_for(source, f),
            anchored_u: anchored_unicode(source, f),
            source: source.into(),
            flags: f,
            last_index: 0,
        };
        CACHE.with(|c| {
            let mut c = c.borrow_mut();
            if c.len() > 4096 {
                c.clear();
            }
            c.insert(key, made.clone());
        });
        made
    }

    pub fn source(&self) -> &[u16] {
        &self.source
    }

    pub fn flags(&self) -> String {
        self.flags.text()
    }

    pub fn global(&self) -> bool {
        self.flags.global
    }

    pub fn sticky(&self) -> bool {
        self.flags.sticky
    }

    pub fn with_global(&self) -> Re {
        let mut r = self.clone();
        r.flags.global = true;
        r.last_index = 0;
        r
    }

    pub fn exec_at(&mut self, input: &[u16], from: usize) -> Option<M> {
        if from > input.len() {
            return None;
        }
        match &mut self.engine {
            Engine::J(r) => {
                let found = match &mut self.scout {
                    Some(scout) => scouted(scout, input, from),
                    None => {
                        r.last_index = from;
                        r.try_exec(input)
                    }
                };
                match found {
                    Ok(Some(m)) => {
                        let caps = m.captures.iter().map(|c| c.map(|(a, b)| input[a..b].to_vec())).collect();
                        let named = m
                            .groups
                            .as_ref()
                            .map(|g| g.iter().map(|(n, v)| (n.clone(), v.map(|(a, b)| input[a..b].to_vec()))).collect())
                            .unwrap_or_default();
                        Some(M {
                            index: m.index,
                            end: m.end,
                            caps,
                            named,
                        })
                    }
                    Ok(None) => None,
                    Err(e) => throw(e.message.clone()),
                }
            }
            Engine::U(r) => {
                let splits_pair = from > 0
                    && from < input.len()
                    && (0xDC00..0xE000).contains(&input[from])
                    && (0xD800..0xDC00).contains(&input[from - 1]);
                if let Some(anchored) = self.anchored_u.as_ref().filter(|_| !splits_pair) {
                    let rest = &input[from..];
                    let m = anchored.find_from_utf16(rest, 0).next()?;
                    let mut caps = vec![Some(rest[m.range.clone()].to_vec())];
                    for c in &m.captures {
                        caps.push(c.clone().map(|rg| rest[rg].to_vec()));
                    }
                    let named = m.named_groups().map(|(n, rg)| (s(n), rg.map(|rg| rest[rg].to_vec()))).collect();
                    return Some(M {
                        index: from + m.range.start,
                        end: from + m.range.end,
                        caps,
                        named,
                    });
                }
                let m = r.find_from_utf16(input, from).next()?;
                if self.flags.sticky && m.range.start != from {
                    return None;
                }
                let mut caps = vec![Some(input[m.range.clone()].to_vec())];
                for c in &m.captures {
                    caps.push(c.clone().map(|rg| input[rg].to_vec()));
                }
                let named = m.named_groups().map(|(n, rg)| (s(n), rg.map(|rg| input[rg].to_vec()))).collect();
                Some(M {
                    index: m.range.start,
                    end: m.range.end,
                    caps,
                    named,
                })
            }
        }
    }

    pub fn exec(&mut self, input: &[u16]) -> Option<M> {
        let uses_last = self.flags.global || self.flags.sticky;
        let from = if uses_last { self.last_index } else { 0 };
        let found = self.exec_at(input, from);
        if uses_last {
            self.last_index = found.as_ref().map_or(0, |m| m.end);
        }
        found
    }

    pub fn test(&mut self, input: &[u16]) -> bool {
        self.exec(input).is_some()
    }

    pub fn is_match(&self, input: &[u16]) -> bool {
        let mut r = self.clone();
        r.exec(input).is_some()
    }

    pub fn find(&self, input: &[u16]) -> Option<M> {
        let mut r = self.clone();
        r.exec_at(input, 0)
    }

    fn advance(&self, input: &[u16], i: usize) -> usize {
        if self.flags.unicode && i + 1 < input.len() && (0xd800..0xdc00).contains(&input[i]) && (0xdc00..0xe000).contains(&input[i + 1]) {
            i + 2
        } else {
            i + 1
        }
    }
}

pub struct Matches<'a> {
    re: Re,
    text: &'a [u16],
    done: bool,
}

impl Iterator for Matches<'_> {
    type Item = M;

    fn next(&mut self) -> Option<M> {
        if self.done {
            return None;
        }
        match self.re.exec(self.text) {
            Some(m) => {
                if m.is_empty() {
                    self.re.last_index += 1;
                }
                Some(m)
            }
            None => {
                self.done = true;
                None
            }
        }
    }
}

pub fn matches<'a>(re: &Re, text: &'a [u16]) -> Matches<'a> {
    Matches {
        re: re.with_global(),
        text,
        done: false,
    }
}

pub fn match_all(text: &[u16], re: &Re) -> Vec<M> {
    if !re.flags.global {
        throw("String.prototype.matchAll called with a non-global RegExp argument");
    }
    let mut r = re.clone();
    let mut out = Vec::new();
    while let Some(m) = r.exec(text) {
        if m.is_empty() {
            r.last_index = r.advance(text, r.last_index);
        }
        out.push(m);
    }
    out
}

pub fn match_first(text: &[u16], re: &mut Re) -> Option<M> {
    if re.flags.global {
        throw("match_first called with a global RegExp: use match_global");
    }
    re.exec(text)
}

pub fn match_global(text: &[u16], re: &mut Re) -> Option<Vec<S>> {
    if !re.flags.global {
        throw("match_global called with a non-global RegExp: use match_first");
    }
    re.last_index = 0;
    let mut out = Vec::new();
    while let Some(m) = re.exec(text) {
        if m.is_empty() {
            re.last_index = re.advance(text, re.last_index);
        }
        out.push(m.s().to_vec());
    }
    if out.is_empty() { None } else { Some(out) }
}

pub fn search(text: &[u16], re: &Re) -> i64 {
    let mut r = re.clone();
    r.exec_at(text, 0).map_or(-1, |m| m.index as i64)
}

fn get_substitution(m: &M, text: &[u16], replacement: &[u16]) -> S {
    let dollar = u16::from(b'$');
    if !replacement.contains(&dollar) {
        return replacement.to_vec();
    }
    let groups = m.group_count();
    let mut out = S::new();
    let mut i = 0;
    let r = replacement;
    let digit = |c: u16| (0x30..=0x39).contains(&c);
    while i < r.len() {
        let c = r[i];
        if c != dollar || i + 1 >= r.len() {
            out.push(c);
            i += 1;
            continue;
        }
        let n = r[i + 1];
        if n == dollar {
            out.push(dollar);
            i += 2;
        } else if n == u16::from(b'&') {
            out.extend_from_slice(m.s());
            i += 2;
        } else if n == u16::from(b'`') {
            out.extend_from_slice(&text[..m.index]);
            i += 2;
        } else if n == u16::from(b'\'') {
            out.extend_from_slice(&text[m.end.min(text.len())..]);
            i += 2;
        } else if digit(n) {
            let d1 = usize::from(n - 0x30);
            let two = if i + 2 < r.len() && digit(r[i + 2]) {
                Some(d1 * 10 + usize::from(r[i + 2] - 0x30))
            } else {
                None
            };
            if let Some(nn) = two.filter(|&nn| nn >= 1 && nn <= groups) {
                if let Some(g) = m.g(nn) {
                    out.extend_from_slice(g);
                }
                i += 3;
            } else if d1 >= 1 && d1 <= groups {
                if let Some(g) = m.g(d1) {
                    out.extend_from_slice(g);
                }
                i += 2;
            } else {
                out.push(dollar);
                i += 1;
            }
        } else if n == u16::from(b'<') && m.has_groups() {
            let close = r[i + 2..].iter().position(|&c| c == u16::from(b'>'));
            match close {
                Some(k) => {
                    let name = &r[i + 2..i + 2 + k];
                    if let Some((_, Some(v))) = m.named.iter().find(|(nm, _)| nm == name) {
                        out.extend_from_slice(v);
                    }
                    i += 3 + k;
                }
                None => {
                    out.push(dollar);
                    i += 1;
                }
            }
        } else {
            out.push(dollar);
            i += 1;
        }
    }
    out
}

pub fn replace_fn(text: &[u16], re: &mut Re, mut f: impl FnMut(&M) -> S) -> S {
    let global = re.flags.global;
    let mut found = Vec::new();
    if global {
        re.last_index = 0;
        while let Some(m) = re.exec(text) {
            if m.is_empty() {
                re.last_index = re.advance(text, re.last_index);
            }
            found.push(m);
        }
    } else if let Some(m) = re.exec(text) {
        found.push(m);
    }
    let mut out = S::with_capacity(text.len());
    let mut next = 0;
    for m in &found {
        if m.index < next {
            continue;
        }
        out.extend_from_slice(&text[next..m.index]);
        out.extend(f(m));
        next = m.end;
    }
    out.extend_from_slice(&text[next.min(text.len())..]);
    out
}

pub fn replace(text: &[u16], re: &mut Re, replacement: &[u16]) -> S {
    replace_fn(text, re, |m| get_substitution(m, text, replacement))
}

pub fn replace_all(text: &[u16], re: &mut Re, replacement: &[u16]) -> S {
    if !re.flags.global {
        throw("replaceAll must be called with a global RegExp");
    }
    replace(text, re, replacement)
}

pub fn split_re_full(text: &[u16], re: &Re) -> Vec<Option<S>> {
    let mut r = re.clone();
    r.flags.global = false;
    let size = text.len();
    let mut out = Vec::new();
    if size == 0 {
        if r.sticky_exec_at(text, 0).is_none() {
            out.push(Some(S::new()));
        }
        return out;
    }
    let mut p = 0;
    let mut q = p;
    while q < size {
        match r.sticky_exec_at(text, q) {
            None => q = r.advance(text, q),
            Some(m) => {
                let e = m.end.min(size);
                if e == p {
                    q = r.advance(text, q);
                } else {
                    out.push(Some(text[p..q].to_vec()));
                    for i in 1..=m.group_count() {
                        out.push(m.g(i).map(<[u16]>::to_vec));
                    }
                    p = e;
                    q = p;
                }
            }
        }
    }
    out.push(Some(text[p..size].to_vec()));
    out
}

impl Re {
    fn sticky_exec_at(&mut self, input: &[u16], at: usize) -> Option<M> {
        let flags = Flags {
            sticky: true,
            global: false,
            ..self.flags
        };
        let mut sticky = Re::new(&self.source, &flags.text());
        sticky.exec_at(input, at).filter(|m| m.index == at)
    }
}

pub fn split_re(text: &[u16], re: &Re) -> Vec<S> {
    split_re_full(text, re)
        .into_iter()
        .map(|p| p.unwrap_or_else(|| s("undefined")))
        .collect()
}

#[macro_export]
macro_rules! re {
    ($src:literal) => {
        $crate::re!($src, "")
    };
    ($src:literal, $flags:literal) => {{
        thread_local! {
            static R: $crate::js::Re = $crate::js::Re::lit($src, $flags);
        }
        R.with(|r| r.clone())
    }};
}

pub fn sort_by<T>(items: &mut [T], mut compare: impl FnMut(&T, &T) -> f64) {
    items.sort_by(|a, b| {
        let c = compare(a, b);
        if c < 0.0 {
            std::cmp::Ordering::Less
        } else if c > 0.0 {
            std::cmp::Ordering::Greater
        } else {
            std::cmp::Ordering::Equal
        }
    });
}

pub fn code_unit_cmp(a: &[u16], b: &[u16]) -> std::cmp::Ordering {
    a.cmp(b)
}

#[cfg(test)]
mod search_tests {
    use super::*;

    fn naive_last(text: &[u16], search: &[u16], from: i64) -> i64 {
        let len = text.len() as i64;
        let mut k = from.clamp(0, len).min(len - search.len() as i64);
        while k >= 0 {
            if text[k as usize..k as usize + search.len()] == *search {
                return k;
            }
            k -= 1;
        }
        -1
    }

    #[test]
    fn a_scouted_regex_finds_what_the_plain_one_finds() {
        let behinds = [
            r"(?<![\w$])",
            r"(?<=a)",
            r"(?<!\.\s*)",
            r"(?<![\w:.-]|\.\s+)",
            r"(?<!(?:ab|c))",
            r"(?<=[^\]a])",
            r"(?<!\()",
        ];
        let bodies = [
            r"a+b",
            r"(a)|b",
            r"\w*b",
            r"b\b",
            r"(?:a|)",
            r"a|(?<!a)b",
            r"(a)\1",
            r"x?",
            r"^a",
            r"$",
            r"(?=a)a",
            r"(?<n>a)b",
            r"[ab]{2,}",
            r".\s",
            r"(?:x|y)\.",
            r"\bab",
            r"A|b",
            r"a?b",
            r"(?:a|b)?x",
            r"\.\s*(?:a|x)+",
            r"\(a\)",
            r"\-x|(?:-)",
            r"(?:(?:a|b)c|\$)",
            r"a(?:b|)",
            r"a{2}",
            r"\$a|(?<=x)b",
            r"]",
            r"(?:a)*b",
            r"-?a",
            r"(?:\.|a\s)b+?",
        ];
        let flags = ["", "g", "i", "m", "gi", "gm"];
        let alphabet: Vec<u16> = "ab. $\n:x-A(]".encode_utf16().collect();
        let mut seed: u64 = 0x9e37_79b9_7f4a_7c15;
        let mut next = |n: u64| {
            seed ^= seed << 13;
            seed ^= seed >> 7;
            seed ^= seed << 17;
            seed % n
        };
        let mut scouted = 0;
        for behind in behinds {
            for body in bodies {
                for flag in flags {
                    let source = s(&[behind, body].concat());
                    let fast = Re::new(&source, flag);
                    if fast.scout.is_some() {
                        scouted += 1;
                    }
                    let mut plain = fast.clone();
                    plain.scout = None;
                    for _ in 0..60 {
                        let len = next(40) as usize;
                        let text: Vec<u16> = (0..len).map(|_| alphabet[next(alphabet.len() as u64) as usize]).collect();
                        let mut a = fast.with_global();
                        let mut b = plain.with_global();
                        loop {
                            let (x, y) = (a.exec(&text), b.exec(&text));
                            assert_eq!(x, y, "{} on {:?}", lossy(&source), lossy(&text));
                            assert_eq!(a.last_index, b.last_index);
                            let Some(m) = x else { break };
                            if m.is_empty() {
                                a.last_index += 1;
                                b.last_index += 1;
                            }
                        }
                        let from = next(len as u64 + 2) as usize;
                        assert_eq!(fast.clone().exec_at(&text, from), plain.clone().exec_at(&text, from));
                    }
                }
            }
        }
        assert!(scouted > 400, "{scouted}");
    }

    #[test]
    fn an_anchored_unicode_sticky_regex_matches_like_the_scan() {
        let sources = [
            r"\s*(\u2192|->)\s*</span\s*>\s*</(a|button)\s*>",
            r"(?<n>\p{L}+)\s?",
            r"a|\p{Lu}b",
            r"(?=a)\p{L}{2}",
            r"x*$",
            r"(a)\1",
            r"[\^a]+",
        ];
        let alphabet: Vec<u16> = "a b\u{2192}-></span></a>A\u{1F600}x^".encode_utf16().collect();
        let mut seed: u64 = 0x1234_5678_9abc_def1;
        let mut next = |n: u64| {
            seed ^= seed << 13;
            seed ^= seed >> 7;
            seed ^= seed << 17;
            seed % n
        };
        for source in sources {
            for flags in ["uy", "iuy", "suy"] {
                let fast = Re::new(&s(source), flags);
                assert!(fast.anchored_u.is_some(), "{source}");
                let mut plain = fast.clone();
                plain.anchored_u = None;
                for _ in 0..400 {
                    let len = next(30) as usize;
                    let text: Vec<u16> = (0..len).map(|_| alphabet[next(alphabet.len() as u64) as usize]).collect();
                    for from in 0..=len {
                        assert_eq!(
                            fast.clone().exec_at(&text, from),
                            plain.clone().exec_at(&text, from),
                            "{source} {flags} {from}"
                        );
                    }
                }
            }
        }
        for source in [r"\bab", r"(?<=a)b", r"(?<!a)b", r"^a"] {
            assert!(Re::new(&s(source), "uy").anchored_u.is_none(), "{source}");
        }
    }

    #[test]
    fn a_pin_dropped_out_of_order_takes_only_its_own_entry() {
        let a: Vec<u16> = "first text".encode_utf16().collect();
        let b: Vec<u16> = "second text".encode_utf16().collect();
        let pa = pin(&a);
        let pb = pin(&b);
        let eb = pin_epoch(&b);
        drop(pa);
        assert_eq!(pin_epoch(&a), None);
        assert_eq!(pin_epoch(&b), eb);
        drop(pb);
        assert_eq!(pin_epoch(&b), None);
    }

    #[test]
    fn remembered_searches_agree_with_fresh_ones() {
        let mut seed: u64 = 0x5851_f42d_4c95_7f2d;
        let mut next = |n: u64| {
            seed ^= seed << 13;
            seed ^= seed >> 7;
            seed ^= seed << 17;
            seed % n
        };
        let alphabet: Vec<u16> = vec![0x61, 0x62, 0x3c, 0x2f];
        for _ in 0..300 {
            let len = next(120) as usize;
            let text: Vec<u16> = (0..len).map(|_| alphabet[next(4) as usize]).collect();
            let needles: Vec<Vec<u16>> = (0..3)
                .map(|_| (0..2 + next(2) as usize).map(|_| alphabet[next(4) as usize]).collect())
                .collect();
            let _pin = pin(&text);
            for _ in 0..200 {
                let needle = &needles[next(3) as usize];
                let from = next(len as u64 + 3) as i64 - 1;
                let fresh = search_from(&text, needle, from.clamp(0, len as i64) as usize);
                assert_eq!(index_of_from(&text, needle, from), fresh);
            }
        }
    }

    #[test]
    fn fast_search_agrees_with_the_plain_loop() {
        let mut seed: u64 = 0x2545_f491_4f6c_dd1d;
        let mut next = |n: u64| {
            seed ^= seed << 13;
            seed ^= seed >> 7;
            seed ^= seed << 17;
            seed % n
        };
        let alphabet: Vec<u16> = vec![0x61, 0x62, 0x0a, 0xd83d, 0xde00, 0x78];
        for _ in 0..4000 {
            let len = next(200) as usize;
            let text: Vec<u16> = (0..len).map(|_| alphabet[next(alphabet.len() as u64) as usize]).collect();
            let slen = next(4) as usize;
            let search: Vec<u16> = (0..slen).map(|_| alphabet[next(alphabet.len() as u64) as usize]).collect();
            for from in [-3, 0, 1, 31, 32, 33, len as i64 / 2, len as i64, len as i64 + 5] {
                let f = from.clamp(0, len as i64) as usize;
                assert_eq!(
                    index_of_from(&text, &search, from),
                    js_compat::string::index_of_from(&text, &search, f)
                );
                assert_eq!(last_index_of_from(&text, &search, from), naive_last(&text, &search, from));
            }
            assert_eq!(last_index_of(&text, &search), js_compat::string::last_index_of(&text, &search));
            assert_eq!(index_of(&text, &search), js_compat::string::index_of(&text, &search));
        }
    }
}
