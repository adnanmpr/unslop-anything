use super::types::*;
use super::{
    SCAN_BUDGET, blank_comments, close_index, expression_items, is_regex_start, prose_apostrophe, skip_regex, skip_spaces,
    skip_type_arguments, tag_end, top_level_only,
};
use crate::js::*;
use crate::re;
use indexmap::IndexMap;
use std::cell::Cell;
use std::collections::HashMap;
use std::rc::Rc;

fn c(x: char) -> Option<u16> {
    Some(x as u16)
}

fn is_ws(text: &[u16], i: i64) -> bool {
    ch(text, i).is_some_and(is_space)
}

pub fn tag_attribute() -> Re {
    re!(
        r#"([^\s=/>{}]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*(["'`])([^"'`]*)\4\s*\}|\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}|([^\s>]+)))?"#,
        "g"
    )
}

pub fn is_class_card(name: &[u16], attributes: &[u16]) -> bool {
    if re!(r"^(?:input|button|select|textarea|img|picture|video|iframe|hr|label|option)$", "i").test(name) {
        return false;
    }
    let mut value: Option<S> = None;
    for m in match_all(attributes, &tag_attribute()) {
        let n = m.g(1).unwrap_or_default();
        if eq(n, "class") || eq(n, "className") {
            value = m.g(2).or(m.g(3)).or(m.g(5)).map(<[u16]>::to_vec);
            break;
        }
    }
    let Some(value) = value else {
        return false;
    };
    let classes: Vec<S> = split_re(&value, &re!(r"\s+"))
        .into_iter()
        .filter(|c| !c.is_empty() && !includes(c, w!(":")))
        .collect();
    if classes.iter().any(|c| eq(c, "card")) {
        return true;
    }
    classes
        .iter()
        .any(|c| re!(r"^rounded(?:-|$)").test(c) && !eq(c, "rounded-full") && !eq(c, "rounded-none"))
        && classes.iter().any(|c| eq(c, "border") || eq(c, "ring-1"))
        && classes
            .iter()
            .any(|c| eq(c, "bg-card") || (re!(r"^shadow(?:-|$)").test(c) && !eq(c, "shadow-none")))
}

pub fn contains_nested_tag(
    text: &[u16],
    from: i64,
    outer_tag: &[u16],
    tag_names: TagNames<'_>,
    range_end: Option<i64>,
    in_expression: bool,
    nesting: i64,
) -> bool {
    let range_end = range_end.unwrap_or(text.len() as i64);
    if nesting > 200 {
        return false;
    }
    let mut any_tag = re!(r"^<(\/?)\s*([A-Za-z][\w:.-]*)(?=[\s/>])");
    let mut depth = 1;
    let mut offset = from;
    let mut budget = 4 * (range_end - from) + 10000;
    while offset < range_end {
        if in_expression {
            let skipped = skip_expression_literal(text, offset, range_end);
            if skipped != offset {
                offset = skipped;
                continue;
            }
        }
        let start = index_of_from(text, w!("<"), offset);
        if start == -1 || start >= range_end {
            return false;
        }
        let remaining = sub_from(text, start);
        let Some(tag) = any_tag.exec(remaining) else {
            offset = start + 1;
            continue;
        };
        let tag_len = tag.s().len() as i64;
        let mut expressions: Vec<Span> = Vec::new();
        let end = tag_end(text, start + tag_len, Some(&mut |open, close| expressions.push((open, close))));
        budget -= (if end == -1 { text.len() as i64 } else { end }) - start;
        if budget < 0 {
            return false;
        }
        if end == -1 || end >= range_end {
            offset = start + 1;
            continue;
        }
        if has_unexpected_open_angle(text, start + tag_len, end, &expressions) {
            offset = start + 1;
            continue;
        }
        for &(open, close) in &expressions {
            if contains_nested_tag(text, open, outer_tag, tag_names, Some(close), true, nesting + 1) {
                return true;
            }
        }
        let closing = tag.g(1).is_some_and(|g| eq(g, "/"));
        let name = tag.g(2).unwrap_or_default();
        let self_closing = re!(r"\/\s*$").test(sub(text, start + tag_len, end));
        if !closing {
            let hit = match tag_names {
                TagNames::List(list) => list.contains(&name),
                TagNames::Test(f) => f(name, sub(text, start + tag_len, end)),
            };
            if hit {
                return true;
            }
        }
        if name == outer_tag {
            if closing {
                depth -= 1;
                if depth == 0 {
                    return false;
                }
            }
            if !closing && !self_closing {
                depth += 1;
            }
        }
        offset = end + 1;
    }
    false
}

pub fn has_unexpected_open_angle(text: &[u16], from: i64, to: i64, expressions: &[Span]) -> bool {
    let mut expression_index = 0usize;
    let mut quote: Option<u16> = None;
    let mut i = from;
    while i < to {
        if let Some(&expression) = expressions.get(expression_index)
            && i == expression.0
        {
            i = expression.1;
            expression_index += 1;
            i += 1;
            continue;
        }
        let ch_i = ch(text, i);
        if quote.is_some() {
            if ch_i == c('\\') {
                i += 1;
            } else if ch_i == quote {
                quote = None;
            }
        } else if ch_i == c('\'') || ch_i == c('"') || ch_i == c('`') {
            quote = ch_i;
        } else if ch_i == c('<') {
            return true;
        }
        i += 1;
    }
    false
}

pub fn skip_expression_literal(text: &[u16], at: i64, end: i64) -> i64 {
    let q = ch(text, at);
    if (q == c('\'') || q == c('"') || q == c('`')) && !prose_apostrophe(text, at) {
        let mut i = at + 1;
        while i < end {
            if is(text, i, '\\') {
                i += 1;
            } else if ch(text, i) == q {
                return i + 1;
            }
            i += 1;
        }
        return end;
    }
    if q == c('/') && is(text, at + 1, '/') {
        let newline = index_of_from(text, w!("\n"), at + 2);
        return if newline == -1 || newline >= end { end } else { newline + 1 };
    }
    if q == c('/') && is(text, at + 1, '*') {
        let close = index_of_from(text, w!("*/"), at + 2);
        return if close == -1 || close >= end { end } else { close + 2 };
    }
    at
}

pub fn is_empty_backdrop(code: &[u16], name: &[u16], end: i64, own: &[u16]) -> bool {
    if end == -1 || !re!(r#"(?<![\w-])aria-hidden(?:\s*=\s*(?:(["'])true\1|\{\s*true\s*\})|(?!\s*=)(?=[\s/]|$))"#).test(own) {
        return false;
    }

    if is(code, end - 1, '/') {
        return true;
    }

    let escaped = replace(name, &mut re!(r"\.", "g"), w!(r"\."));
    let mut closing = Re::new(&cat(&[w!(r"^\s*</"), &escaped, w!(r"\s*>")]), "");
    closing.test(sub_from(code, end + 1))
}

pub fn staccato_slogan() -> Re {
    re!(r"^(?:\p{Lu}[\p{Ll}'’-]+[.!]\s+){2,4}\p{Lu}[\p{Ll}'’-]+[.!]$", "u")
}

pub fn staccato_caps() -> Re {
    re!(r"^(?:\p{Lu}[\p{Lu}'’-]+[.!]\s+){2,4}\p{Lu}[\p{Lu}'’-]+[.!]$", "u")
}

pub fn is_staccato_slogan(text: &[u16]) -> bool {
    if staccato_slogan().test(text) {
        return true;
    }

    staccato_caps().test(text) && re!(r"\p{Lu}{4}", "u").test(text)
}

pub fn walk_tag(
    text: &[u16],
    from: i64,
    mut own: Option<&mut dyn FnMut(i64, Option<u16>)>,
    mut on_expression: Option<&mut dyn FnMut(i64, i64)>,
) -> i64 {
    let mut depth = 0;
    let mut quote: Option<u16> = None;
    let mut expression_start = -1;
    let len = text.len() as i64;
    let mut i = from;
    while i < len {
        let x = ch(text, i);
        if depth == 0
            && let Some(f) = own.as_mut()
        {
            (*f)(i, quote);
        }
        if quote.is_some() {
            if x == c('\\') && depth > 0 {
                i += 1;
            } else if x == quote {
                quote = None;
            }
        } else if (x == c('"') || x == c('\'') || (depth > 0 && x == c('`'))) && !(depth > 0 && prose_apostrophe(text, i)) {
            quote = x;
        } else if x == c('/') && depth > 0 && regex_in_expression(text, i) {
            i = skip_regex(text, i) - 1;
        } else if x == c('{') {
            if depth == 0 {
                expression_start = i + 1;
            }
            depth += 1;
        } else if x == c('}') && depth > 0 {
            depth -= 1;
            if depth == 0 && expression_start != -1 {
                if let Some(f) = on_expression.as_mut() {
                    (*f)(expression_start, i);
                }
                expression_start = -1;
            }
        } else if x == c('>') && depth == 0 {
            return i;
        }
        i += 1;
    }
    -1
}

pub fn jsx_tag_end(text: &[u16], from: i64, mut on_expression: Option<&mut dyn FnMut(i64, i64)>) -> i64 {
    let mut quote: Option<u16> = None;
    let len = text.len() as i64;
    let mut i = from;
    while i < len {
        let x = ch(text, i);
        if quote.is_some() {
            if x == quote {
                quote = None;
            }
        } else if x == c('"') || x == c('\'') {
            quote = x;
        } else if x == c('{') {
            let close = jsx_expression_end(text, i + 1);
            if close == -1 {
                return -1;
            }
            if let Some(f) = on_expression.as_mut() {
                (*f)(i + 1, close);
            }
            i = close;
        } else if x == c('>') {
            return i;
        }
        i += 1;
    }
    -1
}

pub fn jsx_expression_end(text: &[u16], from: i64) -> i64 {
    let mut depth = 0;
    let len = text.len() as i64;
    let mut i = from;
    while i < len {
        let skipped = skip_expression_literal(text, i, len);
        if skipped != i {
            i = skipped - 1;
            i += 1;
            continue;
        }
        let x = ch(text, i);
        if x == c('/') && regex_in_expression(text, i) {
            i = skip_regex(text, i) - 1;
        } else if x == c('{') {
            depth += 1;
        } else if x == c('}') {
            if depth == 0 {
                return i;
            }
            depth -= 1;
        } else if x == c('<') && ch(text, i + 1).is_some_and(|n| re!(r"[A-Za-z>]").test(&[n])) && jsx_can_start(text, i) {
            let end = jsx_element_end(text, i);
            if end == -1 {
                return -1;
            }
            i = end - 1;
        }
        i += 1;
    }
    -1
}

pub fn jsx_can_start(text: &[u16], i: i64) -> bool {
    let mut j = i - 1;
    while j >= 0 && re!(r"\s").test(&ch_str(text, j)) {
        j -= 1;
    }
    if j < 0 || includes(w!("(,=:?&|{[!"), &ch_str(text, j)) {
        return true;
    }
    if is(text, j, '>') && is(text, j - 1, '=') {
        return true;
    }
    re!(r"\breturn$").test(sub(text, 0.max(j - 6), j + 1))
}

pub fn jsx_element_end(text: &[u16], at: i64) -> i64 {
    let Some(head) = re!(r"^<([A-Za-z][\w:.-]*)?").exec(sub(text, at, at + 200)) else {
        throw("Cannot read properties of null (reading '0')");
    };
    let name_len = head.s().len() as i64;
    let open = jsx_tag_end(text, at + name_len, None);
    if open == -1 {
        return -1;
    }
    if is(text, open - 1, '/') {
        return open + 1;
    }
    let len = text.len() as i64;
    let mut i = open + 1;
    while i < len {
        let x = ch(text, i);
        if x == c('{') {
            i = jsx_expression_end(text, i + 1);
            if i == -1 {
                return -1;
            }
        } else if x == c('<') && is(text, i + 1, '/') {
            let close = index_of_from(text, w!(">"), i);
            return if close == -1 { -1 } else { close + 1 };
        } else if x == c('<') && ch(text, i + 1).is_some_and(|n| re!(r"[A-Za-z>]").test(&[n])) {
            let end = jsx_element_end(text, i);
            if end == -1 {
                return -1;
            }
            i = end - 1;
        }
        i += 1;
    }
    -1
}

pub fn exact_ionicon_sparkle_value(value: &[u16], is_angular_binding: bool) -> bool {
    let variants = re!(r"^(?:sparkles(?:-outline|-sharp)?|sparkles(?:Outline|Sharp)|auto-awesome|auto-fix-(?:high|normal|off))$");
    let mut candidate: S = trim(value).to_vec();
    if starts_with(&candidate, w!("{")) && ends_with(&candidate, w!("}")) {
        candidate = trim(sub(&candidate, 1, -1)).to_vec();
        if variants.is_match(&candidate) {
            return true;
        }
    }
    let quoted = re!(r#"^(?:"([^"\\]*)"|'([^'\\]*)'|`([^`\\]*)`)$"#);
    if let Some(inner) = quoted.find(&candidate) {
        candidate = inner.g(1).or(inner.g(2)).or(inner.g(3)).unwrap_or_default().to_vec();
    }
    if is_angular_binding && let Some(nested) = quoted.find(&candidate) {
        candidate = nested.g(1).or(nested.g(2)).or(nested.g(3)).unwrap_or_default().to_vec();
    }
    variants.is_match(&candidate)
}

pub fn is_own_tag_attribute(text: &[u16], from: i64, index: i64) -> bool {
    own_tag_attribute_scanner(text, from).own(index)
}

pub fn avatar_name(tag: &[u16], code: &[u16]) -> bool {
    if !re!(r"^<Avatar(?=[\s/>])").test(tag) {
        return false;
    }
    if re!(r#"\bimport\s+(?:Avatar\b|\{[^}]*\bAvatar\b[^}]*\})[^;]*?\bfrom\s*["']@(?:mui|material-ui)\/"#).test(code) {
        return false;
    }
    let mut own = own_tag_attribute_scanner(tag, w!("<Avatar").len() as i64);
    for m in matches(&re!(r#"(?<=\s)name\s*=\s*(?:"([^"]*)"|'([^']*)'|\{([^}]*)\})"#), tag) {
        if !own.own(m.idx()) {
            continue;
        }
        let Some(g3) = m.g(3) else {
            return re!(r"\S").test(m.g(1).or(m.g(2)).unwrap_or_default());
        };
        let expression = trim(g3);
        return !expression.is_empty() && !re!(r#"^(?:undefined|null|(["'`])\s*\1)$"#).test(expression);
    }
    false
}

pub fn own_tag_attribute_scanner(text: &[u16], from: i64) -> OwnTagAttributeScanner<'_> {
    OwnTagAttributeScanner {
        text,
        depth: 0,
        quote: None,
        i: from,
    }
}

impl OwnTagAttributeScanner<'_> {
    pub fn own(&mut self, index: i64) -> bool {
        let text = self.text;
        while self.i < index {
            let i = self.i;
            let x = ch(text, i);
            if self.quote.is_some() {
                if x == c('\\') && self.depth > 0 {
                    self.i += 1;
                } else if x == self.quote {
                    self.quote = None;
                }
            } else if x == c('/') && self.depth > 0 && regex_in_expression(text, i) {
                self.i = skip_regex(text, i) - 1;
            } else if (x == c('"') || x == c('\'') || (self.depth > 0 && x == c('`'))) && !(self.depth > 0 && prose_apostrophe(text, i)) {
                self.quote = x;
            } else if x == c('{') {
                self.depth += 1;
            } else if x == c('}') && self.depth > 0 {
                self.depth -= 1;
            }
            self.i += 1;
        }
        self.depth == 0 && self.quote.is_none()
    }
}

pub fn own_tag_attribute(attrs: &[u16], re: &Re) -> Option<M> {
    let mut own = own_tag_attribute_scanner(attrs, 0);
    matches(re, attrs).find(|m| own.own(m.idx()))
}

pub const ARIA_ATTRIBUTE_ENTITIES: &[(&str, &str)] = &[
    ("amp", "&"),
    ("AMP", "&"),
    ("apos", "'"),
    ("quot", "\""),
    ("QUOT", "\""),
    ("bsol", "\\"),
    ("grave", "`"),
    ("DiacriticalGrave", "`"),
    ("Tab", "\t"),
    ("NewLine", "\n"),
    ("nbsp", "\u{a0}"),
    ("NonBreakingSpace", "\u{a0}"),
    ("ensp", "\u{2002}"),
    ("emsp", "\u{2003}"),
    ("emsp13", "\u{2004}"),
    ("emsp14", "\u{2005}"),
    ("numsp", "\u{2007}"),
    ("puncsp", "\u{2008}"),
    ("thinsp", "\u{2009}"),
    ("ThinSpace", "\u{2009}"),
    ("hairsp", "\u{200a}"),
    ("VeryThinSpace", "\u{200a}"),
    ("MediumSpace", "\u{205f}"),
    ("ThickSpace", "\u{205f}\u{200a}"),
];

fn aria_entity(name: &[u16]) -> Option<S> {
    ARIA_ATTRIBUTE_ENTITIES.iter().find(|(k, _)| eq(name, k)).map(|(_, v)| s(v))
}

pub fn decode_aria_attribute(value: &[u16], stack: &str) -> S {
    let mut references = re!(
        r"&#(?:[xX]([\da-fA-F]+)|(\d+))(;?)|&([A-Za-z][\dA-Za-z]*);|&(AMP|amp|QUOT|quot|nbsp)(?![\dA-Za-z=;])",
        "g"
    );
    replace_fn(value, &mut references, |m| {
        let reference = m.s();
        let hex = m.g(1);
        let decimal = m.g(2);
        let semicolon = m.g(3);
        let named = m.g(4);
        let legacy = m.g(5);
        if let Some(named) = named.filter(|n| !n.is_empty()) {
            return aria_entity(named).unwrap_or_else(|| reference.to_vec());
        }
        if stack != "web" && semicolon.is_none_or(<[u16]>::is_empty) {
            return reference.to_vec();
        }
        if let Some(legacy) = legacy.filter(|n| !n.is_empty()) {
            return aria_entity(legacy).unwrap_or_else(|| s("undefined"));
        }
        let code = match hex {
            None => to_number(decimal.unwrap_or_default()),
            Some(h) => parse_int(h, 16),
        };
        if code <= f64::from(0x10ffff) {
            from_code_point(code as u32)
        } else {
            reference.to_vec()
        }
    })
}

pub fn decode_aria_string(value: &[u16], angular_binding: bool) -> S {
    let mut escapes_re = re!(
        r"\\(?:u\{([\da-fA-F]+)\}|u([\da-fA-F]{4})|x([\da-fA-F]{2})|(\r\n|[\n\r\u2028\u2029])|([\s\S]))",
        "g"
    );
    replace_fn(value, &mut escapes_re, |m| {
        let escape = m.s();
        let point = m.g(1).filter(|g| !g.is_empty());
        let unicode = m.g(2);
        let byte = m.g(3).filter(|g| !g.is_empty());
        let newline = m.g(4).filter(|g| !g.is_empty());
        let character = m.g(5);
        if angular_binding && (point.is_some() || byte.is_some() || character.is_some_and(|x| eq(x, "b") || eq(x, "0"))) {
            return slice_from(escape, 1);
        }
        if let Some(newline) = newline {
            return if angular_binding { newline.to_vec() } else { S::new() };
        }
        if let Some(character) = character {
            let mapped = match lossy(character).as_str() {
                "b" => Some("\u{8}"),
                "f" => Some("\u{c}"),
                "n" => Some("\n"),
                "r" => Some("\r"),
                "t" => Some("\t"),
                "v" => Some("\u{b}"),
                "0" => Some("\0"),
                _ => None,
            };
            return mapped.map_or_else(|| character.to_vec(), s);
        }
        let code = parse_int(m.g(1).or(unicode).or(m.g(3)).unwrap_or_default(), 16);
        if code <= f64::from(0x10ffff) {
            from_code_point(code as u32)
        } else {
            escape.to_vec()
        }
    })
}

pub fn has_image_aria_alternative(tag: &[u16], from: i64, stack: &str) -> bool {
    if !re!(r"aria-label|aria-hidden", "i").test(tag) {
        return false;
    }
    let mut attribute = re!(
        r"(?:(v-bind:|:)?(aria-label(?:ledby)?|aria-hidden)|\[attr\.(aria-label(?:ledby)?|aria-hidden)\])(?=[\s=/>]|$)(\s*=\s*)?",
        "iy"
    );
    let mut text_value = re!(r#""([^"]*)"|'([^']*)'|([^\s"'{}=<>]+)"#, "y");
    let mut previous: Option<u16> = None;
    let mut found = false;
    let mut visit = |i: i64, quote: Option<u16>| {
        if found || is_ws(tag, i) {
            return;
        }
        let after_equals = previous == c('=');
        previous = ch(tag, i);
        if quote.is_some() || after_equals || !is_ws(tag, i - 1) {
            return;
        }
        attribute.last_index = i as usize;
        let Some(m) = attribute.exec(tag) else {
            return;
        };

        let hidden = eq(&to_lower(m.g(2).or(m.g(3)).unwrap_or_default()), "aria-hidden");
        let angular_binding = m.g(3).is_some_and(|g| !g.is_empty());
        let binding = m.g(1).is_some_and(|g| !g.is_empty()) || angular_binding;
        if m.g(4).is_none_or(<[u16]>::is_empty) {
            found = hidden && !binding;
            return;
        }

        let start = attribute.last_index as i64;
        let braces = is(tag, start, '{');
        let mut value: S;
        if braces {
            let end = jsx_expression_end(tag, start + 1);
            if end == -1 {
                return;
            }
            value = trim(sub(tag, start + 1, end)).to_vec();
        } else {
            text_value.last_index = start as usize;
            let Some(literal) = text_value.exec(tag) else {
                return;
            };
            let raw = literal.g(1).or(literal.g(2)).or(literal.g(3)).unwrap_or_default();
            value = trim(&decode_aria_attribute(raw, stack)).to_vec();
        }
        if braces || binding {
            let q = ch(&value, 0);
            if (q == c('"') || q == c('\'') || q == c('`'))
                && value.len() > 1
                && value.last().copied() == q
                && skip_expression_literal(&value, 0, value.len() as i64) == value.len() as i64
            {
                value = trim(&decode_aria_string(sub(&value, 1, -1), angular_binding)).to_vec();
            } else if re!(r"^(?:null|undefined|false)$").test(&value) {
                return;
            }
        }
        found = if hidden { eq(&value, "true") } else { !value.is_empty() };
    };
    walk_tag(tag, from, Some(&mut visit), None);
    found
}

pub fn containing_tag_name(text: &[u16], index: i64) -> Option<S> {
    let mut starts = re!(r"<([A-Za-z][\w:.-]*)(?=[\s/>])", "g");
    let mut owner: Option<S> = None;
    let mut budget = 4 * index + 10000;
    while let Some(m) = starts.exec(text) {
        if m.idx() >= index {
            break;
        }
        let from = m.idx() + m.s().len() as i64;
        let mut expressions: Vec<Span> = Vec::new();
        let end = walk_tag(text, from, None, Some(&mut |open, close| expressions.push((open, close))));
        budget -= (if end == -1 { text.len() as i64 } else { end }) - from;
        if budget < 0 {
            break;
        }
        if end <= index || end == -1 {
            continue;
        }
        if !is_own_tag_attribute(text, from, index) {
            continue;
        }
        if has_unexpected_open_angle(text, from, end, &expressions) {
            continue;
        }
        owner = m.g(1).map(<[u16]>::to_vec);
    }
    owner
}

const VOIDS: &[&str] = &[
    "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr",
];

pub fn enclosing_element_tracker(text: &[u16]) -> EnclosingElementTracker<'_> {
    EnclosingElementTracker {
        text,
        tag_re: re!(r"<(\/?)([A-Za-z][\w:.-]*)(?=[\s/>])", "g"),
        stack: None,
        next: None,
        done: false,
        last: 0,
        spent: 0,
    }
}

impl EnclosingElementTracker<'_> {
    fn opening(&mut self, m: &mut TrackedTag) -> i64 {
        if let Some(end) = m.end {
            return end;
        }
        let from = m.m.idx() + m.m.s().len() as i64;
        let end = tag_end(self.text, from, None);
        m.end = Some(end);
        self.spent += (if end == -1 { self.text.len() as i64 } else { end }) - from;
        end
    }

    fn apply(&mut self, top: Option<Rc<ElementEntry>>, m: &mut TrackedTag, index: i64) -> Option<Option<Rc<ElementEntry>>> {
        let name = m.m.g(2).unwrap_or_default().to_vec();
        if m.m.g(1).is_some_and(|g| eq(g, "/")) {
            let mut entry = top.clone();
            while let Some(e) = entry {
                self.spent += 1;
                if e.name == name {
                    return Some(e.parent.clone());
                }
                entry = e.parent.clone();
            }
            return Some(top);
        }
        let end = self.opening(m);
        if end != -1 && end >= index {
            return None;
        }
        let lower = to_lower(&name);
        if end == -1 || VOIDS.iter().any(|v| eq(&lower, v)) {
            return Some(top);
        }
        let text = self.text;
        if re!(r"\/\s*$").test(sub(text, m.m.idx() + m.m.s().len() as i64, end)) {
            return Some(top);
        }
        Some(Some(Rc::new(ElementEntry {
            name,
            tag: slice(text, m.m.idx(), end + 1),
            parent: top,
            rating_inside: Cell::new(None),
        })))
    }

    pub fn at(&mut self, index: i64) -> Option<Rc<ElementEntry>> {
        if index < self.last {
            self.stack = None;
            self.next = None;
            self.done = false;
            self.tag_re.last_index = 0;
        }
        self.last = index;
        while self.spent <= SCAN_BUDGET {
            if self.next.is_none() && !self.done {
                self.next = self.tag_re.exec(self.text).map(|m| TrackedTag { m, end: None });
                self.done = self.next.is_none();
            }
            let Some(mut next) = self.next.take() else {
                break;
            };
            if next.m.idx() >= index {
                self.next = Some(next);
                break;
            }
            let stack = self.stack.clone();
            let top = self.apply(stack, &mut next, index);
            match top {
                None => {
                    self.next = Some(next);
                    break;
                }
                Some(top) => {
                    self.stack = top;
                }
            }
        }
        let next_index = match &self.next {
            Some(n) if n.m.idx() < index && self.spent <= SCAN_BUDGET => n.m.idx(),
            _ => return self.stack.clone(),
        };
        let mut open = self.stack.clone();
        let mut rest = Re::new(self.tag_re.source(), "g");
        rest.last_index = (next_index + 1) as usize;
        self.spent += index - next_index;
        while self.spent <= SCAN_BUDGET {
            let Some(m) = rest.exec(self.text) else {
                break;
            };
            if m.idx() >= index {
                break;
            }
            let mut tracked = TrackedTag { m, end: None };
            let top = self.apply(open.clone(), &mut tracked, index);
            if let Some(top) = top {
                open = top;
            }
        }
        open
    }
}

pub fn inside_rating_input(entry: Option<&ElementEntry>) -> bool {
    let mut path: Vec<&ElementEntry> = Vec::new();
    let mut e = entry;
    while let Some(x) = e {
        if x.rating_inside.get().is_some() {
            break;
        }
        path.push(x);
        e = x.parent.as_deref();
    }
    let mut inside = e.is_some_and(|x| x.rating_inside.get().unwrap_or(false));
    for p in path.iter().rev() {
        inside = inside || is_rating_input_tag(&p.tag);
        p.rating_inside.set(Some(inside));
    }
    inside
}

pub fn is_rating_input_tag(tag: &[u16]) -> bool {
    if re!(r#"(?:on\w+|@\w+|v-on:\w+|x-on:\w+|on:\w+|\(click\))\s*=\s*["'{][^"'}`]*?(?:\b(?:set|update|handle|change|on)?[Rr]at(?:ing|e)\b|(?<=[a-z])Rat(?:ing|e))"#).test(tag) {
        return true;
    }
    if re!(r#"(?:aria-label|title)\s*=\s*["'][^"']*\b[Rr]at(?:e|ing)\b"#, "i").test(tag) {
        return true;
    }
    false
}

const QUOTES: [char; 3] = ['"', '\'', '`'];

pub fn string_literal_finder(code: &[u16]) -> StringLiteralFinder<'_> {
    StringLiteralFinder {
        code,
        cursor: 0,
        last_newline: -1,
        last_quote: [-1; 3],
        ahead: [None; 3],
    }
}

impl StringLiteralFinder<'_> {
    pub fn find(&mut self, start: i64, end: i64) -> Option<QuoteSpan> {
        let code = self.code;
        if start < self.cursor {
            self.cursor = 0;
            self.last_newline = -1;
            self.last_quote = [-1; 3];
            self.ahead = [None; 3];
        }
        while self.cursor < start {
            let x = ch(code, self.cursor);
            if x == c('\n') {
                self.last_newline = self.cursor;
            } else if let Some(k) = QUOTES.iter().position(|&q| x == c(q)) {
                self.last_quote[k] = self.cursor;
            }
            self.cursor += 1;
        }
        let mut best: Option<QuoteSpan> = None;
        for (k, &q) in QUOTES.iter().enumerate() {
            let open = self.last_quote[k];
            if open == -1 || self.last_newline > open {
                continue;
            }
            let a = match self.ahead[k] {
                Some(a) if !(end < a.from || end > a.stop || is(code, end - 1, '\\')) => a,
                _ => {
                    let len = code.len() as i64;
                    let mut stop = end;
                    let mut escaped = false;
                    while stop < len {
                        if is(code, stop, '\n') {
                            break;
                        }
                        if escaped {
                            escaped = false;
                            stop += 1;
                            continue;
                        }
                        if is(code, stop, '\\') {
                            escaped = true;
                            stop += 1;
                            continue;
                        }
                        if is(code, stop, q) {
                            break;
                        }
                        stop += 1;
                    }
                    let a = QuoteAhead { from: end, stop };
                    self.ahead[k] = Some(a);
                    a
                }
            };
            if !is(code, a.stop, q) {
                continue;
            }
            if best.is_none_or(|b| open > b.open) {
                best = Some(QuoteSpan { open, close: a.stop });
            }
        }
        best
    }
}

pub fn is_star_template(code: &[u16], str: Option<QuoteSpan>, from: i64, budget: &Budget, uses: &mut HashMap<S, i64>) -> bool {
    let Some(str) = str else {
        return false;
    };
    let mut direct = re!(r"\s*\.\s*(?:slice|substring)\s*\([^)A-Za-z]*[A-Za-z]", "y");
    direct.last_index = (str.close + 1) as usize;
    if direct.test(code) {
        return true;
    }
    if budget.get() > SCAN_BUDGET {
        return false;
    }
    budget.add(str.open - from);
    let before = slice(code, from, str.open);
    let decl = re!(r#"(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:\[[^\]]*|[^;"']*)$"#)
        .exec(&before)
        .or_else(|| re!(r#"([A-Za-z_$][\w$]*)\s*=\s*(?:\[[^\]]*|[^;"']*)$"#).exec(&before))
        .or_else(|| re!(r#"([A-Za-z_$][\w$]*)\s*:\s*[^;"']*$"#).exec(&before));
    let Some(decl) = decl else {
        return false;
    };
    let name = replace(decl.g(1).unwrap_or_default(), &mut re!(r"[.*+?^${}()|[\]\\]", "g"), w!(r"\$&"));
    let mut use_at = uses.get(&name).copied();
    if use_at.is_none_or(|at| at != -1 && at <= str.close) {
        let mut re = Re::new(
            &cat(&[
                w!(r"\b"),
                &name,
                w!(r"\s*(?:\.\s*(?:slice|substring)\s*\([^)A-Za-z]*[A-Za-z]|\[\s*[A-Za-z_$])"),
            ]),
            "g",
        );
        re.last_index = (str.close + 1) as usize;
        let m = re.exec(code);
        budget.add(
            (match &m {
                Some(m) => m.idx(),
                None => code.len() as i64,
            }) - str.close,
        );
        let at = m.map_or(-1, |m| m.idx());
        uses.insert(name, at);
        use_at = Some(at);
    }
    use_at != Some(-1)
}

pub fn star_template_checker<'a>(code: &'a [u16], budget: &'a Budget) -> StarTemplateChecker<'a> {
    StarTemplateChecker {
        code,
        budget,
        cursor: 0,
        last_stop: -1,
        last_open: -1,
        last_close: -1,
        uses: HashMap::new(),
    }
}

impl StarTemplateChecker<'_> {
    pub fn check(&mut self, str: QuoteSpan) -> bool {
        let code = self.code;
        if str.open < self.cursor {
            self.cursor = 0;
            self.last_stop = -1;
            self.last_open = -1;
            self.last_close = -1;
            self.uses.clear();
        }
        while self.cursor < str.open {
            let x = ch(code, self.cursor);
            if x == c(';') || x == c('"') || x == c('\'') {
                self.last_stop = self.cursor;
            } else if x == c('[') {
                self.last_open = self.cursor;
            } else if x == c(']') {
                self.last_close = self.cursor;
            }
            self.cursor += 1;
        }
        let from = if self.last_open > self.last_close {
            self.last_stop.min(self.last_close) + 1
        } else {
            self.last_stop + 1
        };
        is_star_template(code, Some(str), from, self.budget, &mut self.uses)
    }
}

pub fn regex_in_expression(text: &[u16], i: i64) -> bool {
    let mut j = i - 1;
    while j >= 0 && (is(text, j, ' ') || is(text, j, '\t')) {
        j -= 1;
    }
    (is(text, j, '>') && is(text, j - 1, '=')) || is_regex_start(text, i, false)
}

pub fn stylesheets(code: &[u16], stack: &str) -> Vec<Sheet> {
    if stack == "css" {
        return vec![Sheet {
            text: code.to_vec(),
            offset: 0,
            prefix: 0,
            tagged: false,
        }];
    }
    if stack != "web" {
        return Vec::new();
    }
    matches(&re!(r"<style\b[^>]*>([\s\S]*?)<\/style\s*>", "i"), code)
        .map(|m| Sheet {
            text: m.g(1).unwrap_or_default().to_vec(),
            offset: m.idx() + index_of(m.s(), w!(">")) + 1,
            prefix: 0,
            tagged: false,
        })
        .collect()
}

pub fn read_css_template(code: &[u16], from: i64, to: i64) -> Option<CssTemplate> {
    let mut parts: Vec<S> = Vec::new();
    let mut interpolations: Vec<Span> = Vec::new();
    let mut start = from;
    let mut i = from;
    while i < to {
        if is(code, i, '`') {
            parts.push(slice(code, start, i));
            return Some(CssTemplate {
                text: join(&parts, w!("")),
                end: i + 1,
                interpolations,
            });
        }
        if is(code, i, '\\') {
            i += 2;
            continue;
        }
        if !starts_with_at(code, w!("${"), i) {
            i += 1;
            continue;
        }
        let end = close_index(code, i + 1, true);
        if end == -1 || end > to {
            return None;
        }
        parts.push(slice(code, start, i + 1));
        parts.push(replace(sub(code, i + 1, end), &mut re!(r"[^\n]", "g"), w!(" ")));
        interpolations.push((i + 2, end - 1));
        start = end;
        i = end - 1;
        i += 1;
    }
    None
}

pub fn button_accent_templates(code: &[u16]) -> Vec<ButtonTemplate> {
    let mut out = Vec::new();
    let mut starts = re!(r#"["'`/]|(?<![\w$.])(?:css|styled)(?![\w$])"#, "g");
    let mut owner = re!(r"(?:\.\s*([\w$]+)|\(\s*([\w$]+)\s*\))", "y");
    let mut attrs = re!(r"\.\s*attrs(?![\w$])", "y");
    let len = code.len() as i64;
    while let Some(m) = starts.exec(code) {
        let at = m.idx();
        if eq(m.s(), "`") {
            starts.last_index = read_css_template(code, at + 1, len).map_or(len, |t| t.end) as usize;
            continue;
        }
        if m.s().len() == 1 {
            let newline = index_of_from(code, w!("\n"), at);
            let slash = eq(m.s(), "/");
            let end = if slash && regex_in_expression(code, at) {
                skip_regex(code, at)
            } else {
                skip_expression_literal(code, at, if slash || newline < 0 { len } else { newline })
            };
            if end > starts.last_index as i64 {
                starts.last_index = end as usize;
            }
            continue;
        }
        let last = starts.last_index as i64;
        let suffix = slice(code, last, last + 4096);
        let mut end = skip_spaces(&suffix, 0);
        let mut button = false;
        if eq(m.s(), "styled") {
            owner.last_index = end as usize;
            let Some(om) = owner.exec(&suffix) else {
                continue;
            };
            let target = om.g(1).filter(|g| !g.is_empty()).or(om.g(2)).unwrap_or_default();
            button = re!(r"^button$", "i").test(target);
            end = skip_spaces(&suffix, owner.last_index as i64);
            loop {
                attrs.last_index = end.max(0) as usize;
                if !attrs.test(&suffix) {
                    break;
                }
                let open = skip_type_arguments(&suffix, skip_spaces(&suffix, attrs.last_index as i64));
                let call = if open < 0 { -1 } else { skip_spaces(&suffix, open) };
                end = if call >= 0 && is(&suffix, call, '(') {
                    close_index(&suffix, call, true)
                } else {
                    -1
                };
                if end < 0 {
                    break;
                }
                end = skip_spaces(&suffix, end);
            }
        }
        if end < 0 {
            continue;
        }
        let typed = skip_type_arguments(&suffix, end);
        if typed < 0 {
            continue;
        }
        let tick = skip_spaces(&suffix, typed);
        if !is(&suffix, tick, '`') {
            continue;
        }
        let offset = last + tick + 1;
        let Some(template) = read_css_template(code, offset, len) else {
            return out;
        };
        starts.last_index = template.end as usize;
        out.push(ButtonTemplate {
            text: blank_comments(&template.text, "css", None),
            offset,
            end: template.end,
            button,
        });
    }
    out
}

pub fn action_class() -> Re {
    re!(r"\.(?:[\w-]*[-_])?(?:btn|button|cta)(?!\w)", "i")
}

pub fn tagged_button_selector(rule: &StyleRule) -> bool {
    let conditional = re!(r"^@(?:media|supports|container)\b", "i").test(&rule.prelude);
    if starts_with(&rule.prelude, w!("@")) && !conditional {
        return false;
    }
    if conditional && rule.parents.is_empty() {
        return false;
    }
    let selector = if conditional {
        nested_selector(&StyleRule {
            prelude: s("&"),
            ..rule.clone()
        })
    } else {
        nested_selector(rule)
    };
    let separator = re!(r"[\s>+~]+", "y");
    for branch in expression_items(&selector, 0, selector.len() as i64, None) {
        let subject = expression_items(&branch, 0, branch.len() as i64, Some(&separator))
            .pop()
            .unwrap_or_default();
        let compound = top_level_only(&top_level_only(&subject, Some('(')), Some('['));
        if re!(r"^button(?![\w-])", "i").test(&compound) || action_class().test(&compound) {
            return true;
        }
    }
    false
}

pub fn focus_target(selector: &[u16], keep_states: bool) -> S {
    let t = trim(selector);
    let t = replace(t, &mut re!(r"\s*([>+~])\s*", "g"), w!("$1"));
    let t = replace(&t, &mut re!(r"\s+", "g"), w!(" "));
    let t = replace(&t, &mut re!(r"(^|[ >+~])(?=:)", "g"), w!("$1*"));
    let t = if keep_states {
        replace(&t, &mut re!(r":not\([^()]*\)|::[\w-]+|:focus-visible(?![\w-])", "g"), w!(""))
    } else {
        replace(&t, &mut re!(r":not\([^()]*\)|::?[\w-]+(?![\w(-])", "g"), w!(""))
    };
    replace(&t, &mut re!(r":(?:is|where)\(\s*\)", "g"), w!(""))
}

pub fn nests_rules(css: &[u16]) -> bool {
    let mut open: Vec<bool> = Vec::new();
    let mut in_rule = 0;
    let mut from = 0;
    for m in matches(&re!(r"[{};]"), css) {
        if eq(m.s(), "{") {
            if in_rule > 0 {
                return true;
            }
            let is_rule = !starts_with(trim(sub(css, from, m.idx())), w!("@"));
            open.push(is_rule);
            if is_rule {
                in_rule += 1;
            }
        } else if eq(m.s(), "}") && open.pop() == Some(true) {
            in_rule -= 1;
        }
        from = m.idx() + 1;
    }
    false
}

struct OpenBlock {
    prelude: S,
    start: i64,
    leaf: bool,
    at: i64,
    segments: Option<Vec<Span>>,
    segment_start: Option<i64>,
}

pub fn style_rules(css: &[u16], include_outer: bool) -> Vec<StyleRule> {
    let mut rules: Vec<StyleRule> = Vec::new();
    let mut open: Vec<OpenBlock> = Vec::new();
    let mut from: i64 = 0;
    for m in matches(&re!(r"[{};]"), css) {
        if eq(m.s(), "{") {
            if let Some(parent) = open.last_mut() {
                parent.leaf = false;
                if include_outer {
                    let seg = (parent.segment_start.unwrap_or(parent.start), from);
                    parent.segments.get_or_insert_with(Vec::new).push(seg);
                }
            }
            let raw_prelude = sub(css, from, m.idx());
            open.push(OpenBlock {
                prelude: trim(raw_prelude).to_vec(),
                start: m.idx() + 1,
                leaf: true,
                at: from + raw_prelude.len() as i64 - trim_start(raw_prelude).len() as i64,
                segments: None,
                segment_start: None,
            });
        } else if eq(m.s(), "}") {
            let rule = open.pop();
            if let Some(rule) = rule
                && (rule.leaf || include_outer)
            {
                let conditions: Vec<S> = open
                    .iter()
                    .map(|block| replace(&block.prelude, &mut re!(r"\s+", "g"), w!(" ")))
                    .map(|prelude| {
                        replace_fn(
                            &prelude,
                            &mut re!(r"((?<=^@container )(?!not )[\w-]+(?= |$)|(?<=\bstyle)\([^()]*\))|[A-Z]+", "gi"),
                            |mm| match mm.g(1).filter(|k| !k.is_empty()) {
                                Some(keep) => keep.to_vec(),
                                None => to_lower(mm.s()),
                            },
                        )
                    })
                    .filter(|prelude| {
                        re!(r"^@(?:media|container)\b").test(prelude) && !re!(r"^@media (?:only )?(?:screen|all)$").test(prelude)
                    })
                    .collect();
                let enclosing: Vec<&OpenBlock> = open.iter().filter(|block| !starts_with(&block.prelude, w!("@"))).collect();
                let parents = enclosing.iter().map(|block| block.prelude.clone()).collect();
                let parent_at = enclosing.iter().map(|block| block.at).collect();
                let ranges = if include_outer {
                    let mut r = rule.segments.clone().unwrap_or_default();
                    r.push((rule.segment_start.unwrap_or(rule.start), m.idx()));
                    Some(r)
                } else {
                    None
                };
                rules.push(StyleRule {
                    prelude: rule.prelude,
                    at: rule.at,
                    start: rule.start,
                    end: m.idx(),
                    conditions,
                    parents,
                    parent_at,
                    ranges,
                });
            }
            if include_outer && let Some(last) = open.last_mut() {
                last.segment_start = Some(m.idx() + 1);
            }
        }
        from = m.idx() + 1;
    }
    rules
}

pub const MAX_NESTED_SELECTORS: i64 = 256;
pub const MAX_NESTED_SELECTOR_CHARS: i64 = 16384;

pub fn nested_selector(rule: &StyleRule) -> S {
    let expand = |child: &[u16], parent: &[u16]| -> S {
        if includes(child, w!("&")) {
            replace_all_str(child, w!("&"), parent)
        } else {
            cat(&[parent, w!(" "), child])
        }
    };
    let mut selectors: Vec<S> = split_css_value(&rule.prelude, ',').iter().map(|x| trim(x).to_vec()).collect();
    for parent in rule.parents.iter().rev() {
        let parts: Vec<S> = split_css_value(parent, ',').iter().map(|p| trim(p).to_vec()).collect();
        if (selectors.len() * parts.len()) as i64 > MAX_NESTED_SELECTORS {
            break;
        }
        selectors = parts
            .iter()
            .flat_map(|p| selectors.iter().map(|x| expand(x, p)).collect::<Vec<S>>())
            .collect();
        if join(&selectors, w!(", ")).len() as i64 > MAX_NESTED_SELECTOR_CHARS {
            break;
        }
    }
    join(&selectors, w!(", "))
}

fn draws(css: &[u16]) -> bool {
    re!(r"(?:(?<![\w-])|(?<=(?<![\w-])-(?:webkit|moz)-))box-shadow\s*:\s*(?!none\b)(?![^;]*\btransparent\b)[^;\s]|(?<![\w-])border-color\s*:\s*(?!transparent\b)[^;\s]", "i").test(css)
}

fn names(name: &[u16]) -> bool {
    re!(r"focus|outline|shadow|border|(?<![a-z])ring(?![a-z])", "i").test(name)
        && !re!(r"none|reset|remove|transparent|(?<![a-z])no(?![a-z])|-0$", "i").test(name)
}

pub fn draws_focus_indicator(body: &[u16], mixins: &IndexMap<S, S>) -> bool {
    if draws(body) {
        return true;
    }
    for m in matches(&re!(r"@(include|extend|apply)\s+([^;{}]+)|(?:^|;)\s*([.#][\w-]+)\s*\(", "i"), body) {
        if let Some(kind) = m.g(1).filter(|g| !g.is_empty())
            && eq(&to_lower(kind), "apply")
        {
            if split_re(m.g(2).unwrap_or_default(), &re!(r"\s+")).iter().any(|n| names(n)) {
                return true;
            }
            continue;
        }
        let raw = match m.g(3).filter(|g| !g.is_empty()) {
            Some(g3) => g3.to_vec(),
            None => replace(m.g(2).unwrap_or_default(), &mut re!(r"\s*\([\s\S]*$"), w!("")),
        };
        let name = trim(&raw).to_vec();
        match mixins.get(&name) {
            None => {
                if names(&name) {
                    return true;
                }
            }
            Some(local) => {
                if draws(local) || re!(r"(?<![\w-])outline\s*:[^;]*\b(?:solid|dashed|dotted|double|auto)\b|@include\b", "i").test(local) {
                    return true;
                }
            }
        }
    }
    false
}

pub fn split_css_value(value: &[u16], separator: char) -> Vec<S> {
    let sep = separator as u16;
    let mut parts: Vec<S> = Vec::new();
    let mut start: i64 = 0;
    let mut depth = 0;
    let mut quote: Option<u16> = None;
    let mut escaped = false;
    for (i, &x) in value.iter().enumerate() {
        let i = i as i64;
        if escaped {
            escaped = false;
            continue;
        }
        if x == '\\' as u16 {
            escaped = true;
            continue;
        }
        if let Some(q) = quote {
            if x == q {
                quote = None;
            }
            continue;
        }
        if x == '"' as u16 || x == '\'' as u16 {
            quote = Some(x);
        } else if x == '(' as u16 {
            depth += 1;
        } else if x == ')' as u16 && depth > 0 {
            depth -= 1;
        } else if x == sep && depth == 0 {
            parts.push(trim(sub(value, start, i)).to_vec());
            start = i + 1;
        }
    }
    parts.push(trim(sub_from(value, start)).to_vec());
    parts
}

pub fn css_tokens(value: &[u16]) -> Vec<S> {
    let mut tokens: Vec<S> = Vec::new();
    let mut token: S = S::new();
    let mut depth: i64 = 0;
    let mut quote: Option<u16> = None;
    let mut escaped = false;
    let mut i = 0usize;
    while i < value.len() {
        let width = if (0xd800..0xdc00).contains(&value[i]) && i + 1 < value.len() && (0xdc00..0xe000).contains(&value[i + 1]) {
            2
        } else {
            1
        };
        let unit = &value[i..i + width];
        i += width;
        let single = if width == 1 { Some(unit[0]) } else { None };
        if escaped {
            token.extend_from_slice(unit);
            escaped = false;
            continue;
        }
        if single == c('\\') {
            token.extend_from_slice(unit);
            escaped = true;
            continue;
        }
        if quote.is_some() {
            token.extend_from_slice(unit);
            if single == quote {
                quote = None;
            }
            continue;
        }
        if single == c('"') || single == c('\'') {
            quote = single;
            token.extend_from_slice(unit);
        } else if single == c('(') {
            depth += 1;
            token.extend_from_slice(unit);
        } else if single == c(')') {
            depth = 0.max(depth - 1);
            token.extend_from_slice(unit);
        } else if re!(r"\s").test(unit) && depth == 0 {
            if !token.is_empty() {
                tokens.push(std::mem::take(&mut token));
            }
            token.clear();
        } else {
            token.extend_from_slice(unit);
        }
    }
    if !token.is_empty() {
        tokens.push(token);
    }
    tokens
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::js::json::{self, Obj, Value};

    struct Args<'a> {
        table: &'a [S],
        args: &'a [Value],
    }

    impl Args<'_> {
        fn v(&self, k: usize) -> &Value {
            &self.args[k]
        }
        fn s(&self, k: usize) -> S {
            match self.v(k) {
                Value::Str(t) => t.clone(),
                Value::Obj(o) => match o.get("t") {
                    Some(Value::Num(n)) => self.table[*n as usize].clone(),
                    _ => panic!("bad ref"),
                },
                v => panic!("not a string: {v:?}"),
            }
        }
        fn n(&self, k: usize) -> i64 {
            match self.v(k) {
                Value::Num(n) => *n as i64,
                v => panic!("not a number: {v:?}"),
            }
        }
        fn b(&self, k: usize) -> bool {
            matches!(self.v(k), Value::Bool(true))
        }
        fn arr(&self, k: usize) -> &Vec<Value> {
            self.v(k).as_arr().expect("array")
        }
        fn strs(&self, k: usize) -> Vec<S> {
            self.arr(k).iter().map(|v| v.as_str().expect("str").to_vec()).collect()
        }
        fn nums(&self, k: usize) -> Vec<i64> {
            self.arr(k).iter().map(num_of).collect()
        }
    }

    fn num_of(v: &Value) -> i64 {
        match v {
            Value::Num(n) => *n as i64,
            v => panic!("not a number: {v:?}"),
        }
    }

    fn n(x: i64) -> Value {
        Value::Num(x as f64)
    }
    fn st(x: &[u16]) -> Value {
        Value::Str(x.to_vec())
    }
    fn opt_st(x: Option<&[u16]>) -> Value {
        x.map_or(Value::Null, st)
    }
    fn obj(pairs: Vec<(&str, Value)>) -> Value {
        let mut o = Obj::new();
        for (k, v) in pairs {
            o.set(k, v);
        }
        Value::Obj(o)
    }
    fn arr<T>(xs: impl IntoIterator<Item = T>, f: impl FnMut(T) -> Value) -> Value {
        Value::Arr(xs.into_iter().map(f).collect())
    }
    fn span(x: &Span) -> Value {
        arr([x.0, x.1], n)
    }
    fn quote_span(x: Option<QuoteSpan>) -> Value {
        x.map_or(Value::Null, |q| obj(vec![("open", n(q.open)), ("close", n(q.close))]))
    }
    fn style_rule(r: &StyleRule) -> Value {
        let mut pairs = vec![
            ("prelude", st(&r.prelude)),
            ("at", n(r.at)),
            ("start", n(r.start)),
            ("end", n(r.end)),
            ("conditions", arr(&r.conditions, |x| st(x))),
            ("parents", arr(&r.parents, |x| st(x))),
            ("parentAt", arr(r.parent_at.iter().copied(), n)),
        ];
        if let Some(ranges) = &r.ranges {
            pairs.push(("ranges", arr(ranges, span)));
        }
        obj(pairs)
    }
    fn chain(e: Option<Rc<ElementEntry>>) -> Value {
        let mut out = Vec::new();
        let mut e = e;
        while let Some(x) = e {
            out.push(Value::Arr(vec![st(&x.name), st(&x.tag)]));
            e = x.parent.clone();
        }
        Value::Arr(out)
    }

    fn run(name: &str, a: &Args<'_>) -> Value {
        match name {
            "isClassCard" => Value::Bool(is_class_card(&a.s(0), &a.s(1))),
            "isEmptyBackdrop" => Value::Bool(is_empty_backdrop(&a.s(0), &a.s(1), a.n(2), &a.s(3))),
            "isRatingInputTag" => Value::Bool(is_rating_input_tag(&a.s(0))),
            "walkTag" => {
                let tag = a.s(0);
                let mut calls = Vec::new();
                let mut exprs = Vec::new();
                let end = walk_tag(
                    &tag,
                    a.n(1),
                    Some(&mut |i, q: Option<u16>| {
                        calls.push(match q {
                            None => n(i),
                            Some(q) => Value::Arr(vec![n(i), st(&[q])]),
                        })
                    }),
                    Some(&mut |x, y| exprs.push((x, y))),
                );
                obj(vec![("end", n(end)), ("calls", Value::Arr(calls)), ("exprs", arr(&exprs, span))])
            }
            "jsxTagEnd" => {
                let tag = a.s(0);
                let mut exprs = Vec::new();
                let end = jsx_tag_end(&tag, a.n(1), Some(&mut |x, y| exprs.push((x, y))));
                obj(vec![("end", n(end)), ("exprs", arr(&exprs, span))])
            }
            "hasImageAriaAlternative" => {
                let stack = lossy(&a.s(2));
                Value::Bool(has_image_aria_alternative(&a.s(0), a.n(1), &stack))
            }
            "avatarName" => Value::Bool(avatar_name(&a.s(0), &a.s(1))),
            "ownTagAttributeScanner" => {
                let tag = a.s(0);
                let mut own = own_tag_attribute_scanner(&tag, a.n(1));
                arr(a.nums(2), |i| Value::Bool(own.own(i)))
            }
            "isOwnTagAttribute" => Value::Bool(is_own_tag_attribute(&a.s(0), a.n(1), a.n(2))),
            "ownTagAttribute" => {
                let re = Re::new(&a.s(1), &lossy(&a.s(2)));
                match own_tag_attribute(&a.s(0), &re) {
                    None => Value::Null,
                    Some(m) => obj(vec![("index", n(m.idx())), ("m", arr(0..=m.group_count(), |k| opt_st(m.g(k))))]),
                }
            }
            "containsNestedTag:card" => {
                let is_card = |name: &[u16], attrs: &[u16]| re!(r"Card$").test(name) || is_class_card(name, attrs);
                Value::Bool(contains_nested_tag(
                    &a.s(0),
                    a.n(1),
                    &a.s(2),
                    TagNames::Test(&is_card),
                    None,
                    false,
                    0,
                ))
            }
            "containsNestedTag:list" => {
                let list = a.strs(3);
                let refs: Vec<&[u16]> = list.iter().map(|x| x.as_slice()).collect();
                Value::Bool(contains_nested_tag(&a.s(0), a.n(1), &a.s(2), TagNames::List(&refs), None, false, 0))
            }
            "jsxExpressionEnd" => n(jsx_expression_end(&a.s(0), a.n(1))),
            "jsxCanStart" => Value::Bool(jsx_can_start(&a.s(0), a.n(1))),
            "jsxElementEnd" => {
                let text = a.s(0);
                match try_js(|| jsx_element_end(&text, a.n(1))) {
                    Ok(x) => n(x),
                    Err(e) => obj(vec![("throw", Value::str(&e))]),
                }
            }
            "regexInExpression" => Value::Bool(regex_in_expression(&a.s(0), a.n(1))),
            "skipExpressionLiteral" => n(skip_expression_literal(&a.s(0), a.n(1), a.n(2))),
            "readCssTemplate" => match read_css_template(&a.s(0), a.n(1), a.n(2)) {
                None => Value::Null,
                Some(t) => obj(vec![
                    ("text", st(&t.text)),
                    ("end", n(t.end)),
                    ("interpolations", arr(&t.interpolations, span)),
                ]),
            },
            "hasUnexpectedOpenAngle" => {
                let exprs: Vec<Span> = a
                    .arr(3)
                    .iter()
                    .map(|e| {
                        let e = e.as_arr().expect("pair");
                        (num_of(&e[0]), num_of(&e[1]))
                    })
                    .collect();
                Value::Bool(has_unexpected_open_angle(&a.s(0), a.n(1), a.n(2), &exprs))
            }
            "buttonAccentTemplates" => arr(button_accent_templates(&a.s(0)), |t| {
                obj(vec![
                    ("text", st(&t.text)),
                    ("offset", n(t.offset)),
                    ("end", n(t.end)),
                    ("button", Value::Bool(t.button)),
                ])
            }),
            "stylesheets" => {
                let stack = lossy(&a.s(1));
                arr(stylesheets(&a.s(0), &stack), |x| {
                    obj(vec![("text", st(&x.text)), ("offset", n(x.offset))])
                })
            }
            "containingTagName" => {
                let text = a.s(0);
                arr(a.nums(1), |i| containing_tag_name(&text, i).map_or(Value::Null, |x| st(&x)))
            }
            "enclosingElementTracker" => {
                let text = a.s(0);
                let mut tracker = enclosing_element_tracker(&text);
                arr(a.nums(1), |i| {
                    let e = tracker.at(i);
                    let inside = inside_rating_input(e.as_deref());
                    Value::Arr(vec![chain(e), Value::Bool(inside)])
                })
            }
            "finderChecker" => {
                let text = a.s(0);
                let budget = Budget::new();
                let mut finder = string_literal_finder(&text);
                let mut checker = star_template_checker(&text, &budget);
                let res = arr(a.arr(1).iter(), |r| {
                    let r = r.as_arr().expect("run");
                    let q = finder.find(num_of(&r[0]), num_of(&r[1]));
                    let c = q.map_or(Value::Null, |q| Value::Bool(checker.check(q)));
                    Value::Arr(vec![quote_span(q), c])
                });
                obj(vec![("res", res), ("spent", n(budget.get()))])
            }
            "nestsRules" => Value::Bool(nests_rules(&a.s(0))),
            "styleRules" => arr(style_rules(&a.s(0), a.b(1)), |r| style_rule(&r)),
            "nestedSelector" | "taggedButtonSelector" => {
                let rule = StyleRule {
                    prelude: a.s(0),
                    parents: a.strs(1),
                    ..StyleRule::default()
                };
                if name == "nestedSelector" {
                    st(&nested_selector(&rule))
                } else {
                    Value::Bool(tagged_button_selector(&rule))
                }
            }
            "focusTarget" => st(&focus_target(&a.s(0), a.b(1))),
            "splitCssValue" => {
                let sep = char::from_u32(u32::from(a.s(1)[0])).expect("sep");
                arr(split_css_value(&a.s(0), sep), |x| st(&x))
            }
            "cssTokens" => arr(css_tokens(&a.s(0)), |x| st(&x)),
            "drawsFocusIndicator" => {
                let mut mixins: IndexMap<S, S> = IndexMap::new();
                for pair in a.arr(1) {
                    let pair = pair.as_arr().expect("pair");
                    mixins.insert(pair[0].as_str().expect("k").to_vec(), pair[1].as_str().expect("v").to_vec());
                }
                Value::Bool(draws_focus_indicator(&a.s(0), &mixins))
            }
            "isStaccatoSlogan" => Value::Bool(is_staccato_slogan(&a.s(0))),
            "exactIoniconSparkleValue" => Value::Bool(exact_ionicon_sparkle_value(&a.s(0), a.b(1))),
            "decodeAriaAttribute" => st(&decode_aria_attribute(&a.s(0), &lossy(&a.s(1)))),
            "decodeAriaString" => st(&decode_aria_string(&a.s(0), a.b(1))),
            _ => panic!("unknown case {name}"),
        }
    }

    fn check_cases(src: &[u16]) -> (usize, Vec<String>) {
        let data = json::parse(src).expect("cases parse");
        let table: Vec<S> = data
            .get("table")
            .as_arr()
            .expect("table")
            .iter()
            .map(|v| v.as_str().expect("t").to_vec())
            .collect();
        let cases = data.get("cases").as_arr().expect("cases");
        let mut failures = Vec::new();
        for case in cases {
            let case = case.as_arr().expect("case");
            let name = lossy(case[0].as_str().expect("name"));
            let args = Args {
                table: &table,
                args: case[1].as_arr().expect("args"),
            };
            let got = run(&name, &args);
            if got != case[2] {
                let show = |v: &Value| json::stringify(v, 0).map(|x| lossy(&x)).unwrap_or_default();
                let mut text = format!("{name} {} => got {} want {}", show(&case[1]), show(&got), show(&case[2]));
                if text.len() > 2000 {
                    let mut cut = 2000;
                    while !text.is_char_boundary(cut) {
                        cut -= 1;
                    }
                    text.truncate(cut);
                }
                failures.push(text);
            }
        }
        (cases.len(), failures)
    }

    #[test]
    fn matches_detect_js_on_differential_file() {
        let Ok(file) = std::env::var("H2_CASES") else {
            return;
        };
        let src = s(&std::fs::read_to_string(file).expect("read cases"));
        let (total, failures) = check_cases(&src);
        for f in failures.iter().take(40) {
            eprintln!("{f}");
        }
        eprintln!("{} of {total} cases differ", failures.len());
        assert!(failures.is_empty());
    }

    const CASES: &str = r##"{"table": [], "cases": [
["isClassCard",["p",""],false],
["isClassCard",["div"," class=\"card\""],true],
["isClassCard",["x.y","\nnull},const s = <Card[attr.aria-label]=@media (x)@container c&a < b//★★★"],false],
["isClassCard",["section"," className=\"rounded-md border shadow\""],true],
["isClassCard",["b",""],false],
["isClassCard",["div"," className=\"card\""],true],
["isClassCard",["div","return [attr.aria-label]= Card x★★★return  x$.btn; SHIP. &nbspx[i]true<T> "],false],
["isClassCard",["div"," class=\"card\" onclick={() => (open = true)}"],true],
["isClassCard",["a",""],false],
["isClassCard",["article"," className=\"card\""],true],
["isClassCard",["img","★★★"],false],
["isClassCard",["img","★★★"],false],
["isClassCard",["img","★★★"],false],
["isRatingInputTag",["<p>"],false],
["isRatingInputTag",["title=\"rate\" Plan. &amp;"],true],
["isRatingInputTag",["<button className=\"transition-[all-sorts] duration-300\">"],false],
["isRatingInputTag",[";<style>İPlan. />:aria-label=\tSHIP. >; return ;sparkles*[aria-label=a < b Track. İb onClick={() => setRating(1)}b<style>styled<input/><img:aria-label=Cardx[i].slice(0, n)<input/>@apply ring-2<p>Don't</p>]`@container c aria-labelledby//)"],true],
["isRatingInputTag",["<b>"],false],
["isRatingInputTag",["title=\"rate\" Plan. &amp;"],true],
["isRatingInputTag",["<button className=\"transition-[opacity\" title=\",all]\">"],false],
["isRatingInputTag",[";<style>İPlan. />:aria-label=\tSHIP. >; return ;sparkles*[aria-label=a < b Track. İb onClick={() => setRating(1)}b<style>styled<input/><img:aria-label=Cardx[i].slice(0, n)<input/>@apply ring-2<p>Don't</p>]`@container c aria-labelledby//)"],true],
["isRatingInputTag",["<a>"],false],
["isRatingInputTag",["title=\"rate\" Plan. &amp;"],true],
["isRatingInputTag",["★★★"],false],
["isRatingInputTag",["★★★"],false],
["isRatingInputTag",["★★★"],false],
["walkTag",[">",0],{"end":0,"calls":[0],"exprs":[]}],
["walkTag",["/$",2],{"end":-1,"calls":[],"exprs":[]}],
["walkTag",["<p>",2],{"end":2,"calls":[2],"exprs":[]}],
["walkTag",["<h1>",3],{"end":3,"calls":[3],"exprs":[]}],
["walkTag",["<nav>",4],{"end":4,"calls":[4],"exprs":[]}],
["walkTag",["<Text>",5],{"end":5,"calls":[5],"exprs":[]}],
["walkTag",["[\n",0],{"end":-1,"calls":[0,1],"exprs":[]}],
["walkTag",["<title>",6],{"end":6,"calls":[6],"exprs":[]}],
["walkTag",["<String>",7],{"end":7,"calls":[7],"exprs":[]}],
["walkTag",["★★★",0],{"end":-1,"calls":[0,1,2],"exprs":[]}],
["walkTag",["★★★",0],{"end":-1,"calls":[0,1,2],"exprs":[]}],
["walkTag",["★★★",0],{"end":-1,"calls":[0,1,2],"exprs":[]}],
["walkTag",["★★★",0],{"end":-1,"calls":[0,1,2],"exprs":[]}],
["jsxTagEnd",[">",0],{"end":0,"exprs":[]}],
["jsxTagEnd",["<p>",2],{"end":2,"exprs":[]}],
["jsxTagEnd",["/$",2],{"end":-1,"exprs":[]}],
["jsxTagEnd",["<h1>",3],{"end":3,"exprs":[]}],
["jsxTagEnd",["<nav>",4],{"end":4,"exprs":[]}],
["jsxTagEnd",["<Text>",5],{"end":5,"exprs":[]}],
["jsxTagEnd",["<Zap />",4],{"end":6,"exprs":[]}],
["jsxTagEnd",["<String>",7],{"end":7,"exprs":[]}],
["jsxTagEnd",["<section>",8],{"end":8,"exprs":[]}],
["jsxTagEnd",["<ion-card>",9],{"end":9,"exprs":[]}],
["jsxTagEnd",["★★★",0],{"end":-1,"exprs":[]}],
["jsxTagEnd",["★★★",0],{"end":-1,"exprs":[]}],
["jsxTagEnd",["★★★",0],{"end":-1,"exprs":[]}],
["hasImageAriaAlternative",[">",0,"web"],false],
["hasImageAriaAlternative",["<button aria-label=\"Submit\">",7,"js"],true],
["hasImageAriaAlternative",["<div aria-busy=\"true\" className=\"animate-pulse hover:animate-bounce\" />",4,"web"],false],
["hasImageAriaAlternative",["<input aria-label=\"Search\" className=\"rounded-md border focus:outline-none\" />",6,"js"],true],
["hasImageAriaAlternative",[">",0,"vue"],false],
["hasImageAriaAlternative",["<Input aria-label=\"Email\" />",6,"js"],true],
["hasImageAriaAlternative",["<div className={twMerge(\"animate-pulse\", \"rounded-md bg-primary/10\")} />",4,"js"],false],
["hasImageAriaAlternative",["<input aria-label=\"Search\" className=\"rounded-md border focus:outline-none\" />",6,"web"],true],
["hasImageAriaAlternative",[">",0,"web"],false],
["hasImageAriaAlternative",["<nav aria-label=\"Breadcrumb\">",4,"js"],true],
["hasImageAriaAlternative",["<div className={cn(\"h-4 animate-pulse bg-clip-padding\", \"bg-muted\")} />",4,"web"],false],
["hasImageAriaAlternative",["<input type=\"email\" [placeholder]=\"emailHint\" [attr.aria-label]=\"emailLabel\" />",6,"js"],true],
["hasImageAriaAlternative",["★★★",0,"web"],false],
["hasImageAriaAlternative",["★★★",0,"vue"],false],
["hasImageAriaAlternative",["★★★",0,"web"],false],
["ownTagAttributeScanner",["<p>",2,[0,1,2,3]],[true,true,true,true]],
["ownTagAttributeScanner",["<h1>",3,[0,1,2,3,4]],[true,true,true,true,true]],
["ownTagAttributeScanner",[">",0,[0,0,1,2,3,4]],[true,true,true,true,true,true]],
["ownTagAttributeScanner",["<Text>",5,[0,1,2,3,4,5,6]],[true,true,true,true,true,true,true]],
["ownTagAttributeScanner",[">,\\u{1F600}",2,[0,3,8,10,11,14]],[true,true,false,false,true,true]],
["ownTagAttributeScanner",["<Zap />",4,[0,1,2,3,4,5,6,7]],[true,true,true,true,true,true,true,true]],
["ownTagAttributeScanner",["<String>",7,[0,1,2,3,4,5,6,7,8]],[true,true,true,true,true,true,true,true,true]],
["ownTagAttributeScanner",["x(const s = {aria-hidden&<T>",2,[0,3,13,15,28,31]],[true,true,false,false,false,false]],
["ownTagAttributeScanner",["<section>",8,[0,1,2,3,4,5,6,7,8,9]],[true,true,true,true,true,true,true,true,true,true]],
["ownTagAttributeScanner",[" {sparkles}>{*/<img*/@apply ring-2",2,[0,2,3,4,34,37]],[true,true,true,true,false,false]],
["ownTagAttributeScanner",["★★★",0,[0,0,2,3,3,6]],[true,true,true,true,true,true]],
["ownTagAttributeScanner",["★★★",0,[0,0,2,3,3,6]],[true,true,true,true,true,true]],
["ownTagAttributeScanner",["★★★",0,[0,0,2,3,3,6]],[true,true,true,true,true,true]],
["isOwnTagAttribute",["<p>",2,1],true],
["isOwnTagAttribute",["<img {src} />",4,6],false],
["isOwnTagAttribute",["<input :placeholder=\"hint\">",6,13],true],
["isOwnTagAttribute",["<ion-img :src=\"photo.url\" :alt=\"photo.caption\" />",8,24],false],
["isOwnTagAttribute",["<b>",2,1],true],
["isOwnTagAttribute",["<img {src} {alt} />",4,9],false],
["isOwnTagAttribute",["<q-drawer v-model=\"open\" />",9,13],true],
["isOwnTagAttribute",["<q-input :label-slot=\"false\" placeholder=\"Email\">",8,24],false],
["isOwnTagAttribute",["<a>",2,1],true],
["isOwnTagAttribute",["<a href=\"/signup\">",2,9],false],
["ownTagAttribute",[">","a|b","g"],null],
["ownTagAttribute",["Plan. ;","a|b","g"],{"index":2,"m":["a"]}],
["ownTagAttribute",["return &nbsp/>b","a|b","g"],{"index":9,"m":["b"]}],
["ownTagAttribute",["aria-label=@media (x)","a|b","g"],{"index":0,"m":["a"]}],
["ownTagAttribute",[";K\\u{1F600}`sparkles","a|b","g"],{"index":14,"m":["a"]}],
["ownTagAttribute",["styled.button/<style>;","a|b","g"],{"index":7,"m":["b"]}],
["ownTagAttribute",["const s = sparklesPlan. ","a|b","g"],{"index":12,"m":["a"]}],
["ownTagAttribute",["title=\"rate\" Plan. &amp;","a|b","g"],{"index":15,"m":["a"]}],
["ownTagAttribute",["★★★<div=<style>@container c ","a|b","g"],{"index":20,"m":["a"]}],
["ownTagAttribute",["<T>İ:aria-label=x[i]★&className= ","a|b","g"],{"index":5,"m":["a"]}],
["ownTagAttribute",["★★★","a|b","g"],null],
["ownTagAttribute",["★★★","a|b","g"],null],
["ownTagAttribute",["★★★","a|b","g"],null],
["isEmptyBackdrop",[">","x.y",0,">"],false],
["isEmptyBackdrop",["\\card;@container c*/\"*trueSHIP. :aria-label=className==@include ring}cardcardrounded border shadow*{sparkles}>class=<br> <styled&#32;</style>","div",15,"\\card;@container c*/\"*trueSHIP. :aria-label=className==@include ring}cardcardrounded border shadow*{sparkles}>class=<br> <styled&#32;</style>"],false],
["isEmptyBackdrop",[">","x.y",0,">"],false],
["isEmptyBackdrop",["\\card;@container c*/\"*trueSHIP. :aria-label=className==@include ring}cardcardrounded border shadow*{sparkles}>class=<br> <styled&#32;</style>","div",15,"\\card;@container c*/\"*trueSHIP. :aria-label=className==@include ring}cardcardrounded border shadow*{sparkles}>class=<br> <styled&#32;</style>"],false],
["isEmptyBackdrop",[">","x.y",0,">"],false],
["isEmptyBackdrop",["\\card;@container c*/\"*trueSHIP. :aria-label=className==@include ring}cardcardrounded border shadow*{sparkles}>class=<br> <styled&#32;</style>","div",15,"\\card;@container c*/\"*trueSHIP. :aria-label=className==@include ring}cardcardrounded border shadow*{sparkles}>class=<br> <styled&#32;</style>"],false],
["isEmptyBackdrop",["★★★","img",0,"★★★"],false],
["isEmptyBackdrop",["★★★","img",0,"★★★"],false],
["isEmptyBackdrop",["★★★","img",0,"★★★"],false],
["avatarName",[">",">"],false],
["avatarName",["<input/>😀])title=\"rate\" .btn\\u{1F600}İ\\n aria-label= <,{'{SHIP. }@media (x)","<input/>😀])title=\"rate\" .btn\\u{1F600}İ\\n aria-label= <,{'{SHIP. }@media (x)"],false],
["avatarName",[">",">"],false],
["avatarName",["aria-hidden${😀:@include ringSHIP. {@apply ring-2&#32;{\n★★★Plan. =>b> <<input/>","aria-hidden${😀:@include ringSHIP. {@apply ring-2&#32;{\n★★★Plan. =>b> <<input/>"],false],
["avatarName",[">",">"],false],
["avatarName",["<input/>😀])title=\"rate\" .btn\\u{1F600}İ\\n aria-label= <,{'{SHIP. }@media (x)","<input/>😀])title=\"rate\" .btn\\u{1F600}İ\\n aria-label= <,{'{SHIP. }@media (x)"],false],
["avatarName",["★★★","★★★"],false],
["avatarName",["★★★","★★★"],false],
["avatarName",["★★★","★★★"],false],
["containsNestedTag:card",[">",0,"x.y"],false],
["containsNestedTag:card",["x[i]:aria-label= ]</style>@include ring<p>Don't</p>&const s = 😀aria-label=//</div></style>}aria-hidden, <input/>\t★.slice(0, n)[card\n\\ntrueconst s = a=</style>${",41,"Card"],false],
["containsNestedTag:card",[">",0,"x.y"],false],
["containsNestedTag:card",["😀\"@include ring=&title=\"rate\"${<img\naria-label= \"<style>)<div @container cclass=@media (x)class=\r\naria-label=&#32;\\x41:>/&amp;@container cnulla < b &amp;",30,"button"],false],
["containsNestedTag:card",[">",0,"x.y"],false],
["containsNestedTag:card",["x[i]:aria-label= ]</style>@include ring<p>Don't</p>&const s = 😀aria-label=//</div></style>}aria-hidden, <input/>\t★.slice(0, n)[card\n\\ntrueconst s = a=</style>${",41,"Card"],false],
["containsNestedTag:card",["★★★",0,"img"],false],
["containsNestedTag:card",["★★★",0,"img"],false],
["containsNestedTag:card",["★★★",0,"img"],false],
["containsNestedTag:list",[">",0,"x.y",["img","button","Card"]],false],
["containsNestedTag:list",[" key</p>\n<!-- <img src=hidden> -->\n<img src=live>\n",30,"img",["button","a","img","input","Button","Link"]],true],
["containsNestedTag:list",["{sparkles}rounded border shadowre = /x[/]y/g,className=aria-label=aria-label=rounded border shadowrating<input/>SHIP. \\x41K'SHIP. a\taria-labelledbystyled button",78,"div",["img","button","Card"]],false],
["containsNestedTag:list",[",Plan. &amp;null'styled&amp;card<className=sparkles\r\n]<br>a < b\\Card/*,&b[attr.aria-label]=<img>@media (x)button&nbspnull{sparkles}re = /x[/]y/gSHIP. ratingreturn **<div\\x41 &amp;( ;<div`Track. re = /x[/]y/g",25,"a",["img","button","Card"]],true],
["containsNestedTag:list",[">",0,"x.y",["img","button","Card"]],false],
["containsNestedTag:list",[", ['<template><button>Submit</button></template>'], [",14,"template",["button","a","img","input","Button","Link"]],true],
["containsNestedTag:list",["{sparkles}rounded border shadowre = /x[/]y/g,className=aria-label=aria-label=rounded border shadowrating<input/>SHIP. \\x41K'SHIP. a\taria-labelledbystyled button",78,"div",["img","button","Card"]],false],
["containsNestedTag:list",["<!doctype html>\n<html>\n  <body>\n    <ion-card>\n      <h2>Welcome</h2>\n      <p>Your dashboard is ready.</p>\n      <img src=\"/welcome.png\" alt=\"Dashboard overview\" />\n    </ion-card>\n  </body>\n</html>\n",22,"html",["button","a","img","input","Button","Link"]],true],
["containsNestedTag:list",[">",0,"x.y",["img","button","Card"]],false],
["containsNestedTag:list",["😀\"@include ring=&title=\"rate\"${<img\naria-label= \"<style>)<div @container cclass=@media (x)class=\r\naria-label=&#32;\\x41:>/&amp;@container cnulla < b &amp;",30,"button",["img","button","Card"]],true],
["containsNestedTag:list",["{sparkles}rounded border shadowre = /x[/]y/g,className=aria-label=aria-label=rounded border shadowrating<input/>SHIP. \\x41K'SHIP. a\taria-labelledbystyled button",78,"div",["img","button","Card"]],false],
["containsNestedTag:list",["<!doctype html>\n<html>\n  <body>\n    <ion-card>\n      <h2>Welcome</h2>\n      <p>Your dashboard is ready.</p>\n      <img src=\"/welcome.png\" alt=\"Dashboard overview\" />\n    </ion-card>\n  </body>\n</html>\n",31,"body",["button","a","img","input","Button","Link"]],true],
["containsNestedTag:list",["★★★",0,"img",["img","button","Card"]],false],
["containsNestedTag:list",["★★★",0,"img",["img","button","Card"]],false],
["containsNestedTag:list",["★★★",0,"img",["img","button","Card"]],false],
["jsxExpressionEnd",[">",0],-1],
["jsxExpressionEnd",["{}\n",1],1],
["jsxExpressionEnd",["🚀${nbsp}Fast",4],8],
["jsxExpressionEnd",[">,\\u{1F600}",8],10],
["jsxExpressionEnd",["Video${nbsp}📺",7],11],
["jsxExpressionEnd",[" size={24} />', ",7],9],
["jsxExpressionEnd",["@keyframes a { }",14],15],
["jsxExpressionEnd",["a { color: #646cff; }",3],20],
["jsxExpressionEnd",[".a { transition: .3s }",4],21],
["jsxExpressionEnd",[".a { animation: none; }",4],22],
["jsxExpressionEnd",["★★★",0],-1],
["jsxExpressionEnd",["★★★",0],-1],
["jsxExpressionEnd",["★★★",0],-1],
["hasUnexpectedOpenAngle",["{}\n",0,3,[]],false],
["hasUnexpectedOpenAngle",["a < b",0,5,[]],true],
["hasUnexpectedOpenAngle",[".eyebrow {\n  @apply text-xs uppercase tracking-widest;\n}\n",0,57,[]],false],
["hasUnexpectedOpenAngle",["\\x41a < b/Track. onClick={() => setRating(1)}.attrs(nullKsparkles<p>Don't</p>",0,77,[[22,24]]],true],
["hasUnexpectedOpenAngle",[">",0,1,[[0,2]]],false],
["hasUnexpectedOpenAngle",["'\\'<' <",0,7,[]],true],
["hasUnexpectedOpenAngle",[", angular), []);\n    assert.deepStrictEqual(linesFor(rule, ",0,59,[]],false],
["hasUnexpectedOpenAngle",["{sparkles}<br>😀button<img{<Avatar name=İ<divbox-shadow: 0 0 1px red\n:focus\n",0,76,[[28,30]]],true],
["hasUnexpectedOpenAngle",[">",0,1,[[0,2]]],false],
["hasUnexpectedOpenAngle",["{x<y} <",0,7,[[1,4]]],true],
["hasUnexpectedOpenAngle",["★★★",0,3,[[0,2]]],false],
["hasUnexpectedOpenAngle",["★★★",0,3,[[0,2]]],false],
["hasUnexpectedOpenAngle",["★★★",0,3,[[0,2]]],false],
["buttonAccentTemplates",["★★★"],[]],
["buttonAccentTemplates",["const t = styled.a<Props>`color: blue;`;"],[{"text":"color: blue;","offset":26,"end":39,"button":false}]],
["buttonAccentTemplates",["const s = styled.div.attrs<P>(() => ({}))`a: b;`"],[{"text":"a: b;","offset":42,"end":48,"button":false}]],
["buttonAccentTemplates",["// css`not real`\nconst x = \"styled.button`no`\";\nconst y = /css`/g;"],[{"text":"not real","offset":7,"end":16,"button":false}]],
["buttonAccentTemplates",["const s = styled(Button).attrs({ type: 'button' })`padding: 1px;`;"],[{"text":"padding: 1px;","offset":51,"end":65,"button":true}]],
["buttonAccentTemplates",["const s = styled.button`color: red; /* c */ ${p => p.x};`;"],[{"text":"color: red;         $          ;","offset":24,"end":57,"button":true}]],
["buttonAccentTemplates",["const c = css`\n  .btn:hover { color: ${theme.accent}; }\n`;"],[{"text":"\n  .btn:hover { color: $              ; }\n","offset":14,"end":57,"button":false}]],
["buttonAccentTemplates",["const A = styled.div`.a { border-left: 4px solid #888; border-radius: 8px; }`;"],[{"text":".a { border-left: 4px solid #888; border-radius: 8px; }","offset":21,"end":77,"button":false}]],
["buttonAccentTemplates",["const A = styled.div`.a { border-left: 4px solid #8b5cf6; border-radius: 8px; }`;"],[{"text":".a { border-left: 4px solid #8b5cf6; border-radius: 8px; }","offset":21,"end":80,"button":false}]],
["buttonAccentTemplates",["const s = css`\n  .fields thead th {\n    text-transform: uppercase;\n    letter-spacing: 0.1em;\n  }\n`;\n"],[{"text":"\n  .fields thead th {\n    text-transform: uppercase;\n    letter-spacing: 0.1em;\n  }\n","offset":14,"end":99,"button":false}]],
["buttonAccentTemplates",["const B = styled.div`position: absolute; border-radius: 50%; filter: blur(${blurAmount}); background: #7c3aed;`;\n"],[{"text":"position: absolute; border-radius: 50%; filter: blur($            ); background: #7c3aed;","offset":21,"end":111,"button":false}]],
["buttonAccentTemplates",["const Dot = styled.span`width: 8px; height: 8px; border-radius: 50%; background: #22c55e;`;\nconst X = () => <style>{`.a { color: red; }`}</style>;\n"],[{"text":"width: 8px; height: 8px; border-radius: 50%; background: #22c55e;","offset":24,"end":90,"button":false}]],
["buttonAccentTemplates",["const hasTick = (s: string) => /`/.test(s);\nconst B = styled.div`\n  position: absolute;\n  border-radius: 50%;\n  filter: blur(80px);\n  background: #7c3aed;\n`;\n"],[{"text":"\n  position: absolute;\n  border-radius: 50%;\n  filter: blur(80px);\n  background: #7c3aed;\n","offset":65,"end":156,"button":false}]],
["buttonAccentTemplates",["const B = css`\n.feature-icon { width: 40px; height: 40px; border-radius: 10px; display: flex; align-items: center; color: ${theme.color}; background: #eef2ff; }\n`;\n"],[{"text":"\n.feature-icon { width: 40px; height: 40px; border-radius: 10px; display: flex; align-items: center; color: $             ; background: #eef2ff; }\n","offset":14,"end":162,"button":false}]],
["buttonAccentTemplates",["★★★"],[]],
["buttonAccentTemplates",["★★★"],[]],
["buttonAccentTemplates",["★★★"],[]],
["stylesheets",[">","web"],[]],
["stylesheets",["{}\n","css"],[{"text":"{}\n","offset":0}]],
["stylesheets",["<td>5/5</td>","css"],[{"text":"<td>5/5</td>","offset":0}]],
["stylesheets",["<IonMenuX />","css"],[{"text":"<IonMenuX />","offset":0}]],
["stylesheets",["  </section>","css"],[{"text":"  </section>","offset":0}]],
["stylesheets",["      </div>","css"],[{"text":"      </div>","offset":0}]],
["stylesheets",[") }) { Text(","css"],[{"text":") }) { Text(","offset":0}]],
["stylesheets",["${manyItems}","css"],[{"text":"${manyItems}","offset":0}]],
["stylesheets",["{ src: url }","css"],[{"text":"{ src: url }","offset":0}]],
["stylesheets",["    </table>","css"],[{"text":"    </table>","offset":0}]],
["stylesheets",["★★★","web"],[]],
["stylesheets",["★★★","web"],[]],
["stylesheets",["★★★","web"],[]],
["containingTagName",[">",[0,0,0,1]],[null,null,null,null]],
["containingTagName",["<p>a ` b</p>",[0,1,2,3,4,5,6,7,8,9,10,11,12]],[null,"p",null,null,null,null,null,null,null,null,null,null,null]],
["containingTagName",["<a>Next page",[0,1,2,3,4,5,6,7,8,9,10,11,12]],[null,"a",null,null,null,null,null,null,null,null,null,null,null]],
["containingTagName",["<td>5/5</td>",[0,1,2,3,4,5,6,7,8,9,10,11,12]],[null,"td","td",null,null,null,null,null,null,null,null,null,null]],
["containingTagName",["  </section>",[0,1,2,3,4,5,6,7,8,9,10,11,12]],[null,null,null,null,null,null,null,null,null,null,null,null,null]],
["containingTagName",[" options={{ ",[0,1,2,3,4,5,6,7,8,9,10,11,12,8]],[null,null,null,null,null,null,null,null,null,null,null,null,null,null]],
["containingTagName",["<p>★★★★★</p>\n",[0,1,2,3,4,5,6,7,8,9,10,11,12,13]],[null,"p",null,null,null,null,null,null,null,null,null,null,null,null]],
["containingTagName",["    <Home />",[0,1,2,3,4,5,6,7,8,9,10,11,12]],[null,null,null,null,null,"Home","Home","Home","Home","Home","Home",null,null]],
["containingTagName",["<div>x</div>\n",[0,1,2,3,4,5,6,7,8,9,10,11,12,13]],[null,"div","div","div",null,null,null,null,null,null,null,null,null,null]],
["containingTagName",[" p={4} role=",[0,1,2,3,4,5,6,7,8,9,10,11,12,2,11]],[null,null,null,null,null,null,null,null,null,null,null,null,null,null,null]],
["containingTagName",["★★★",[0,0,1,3]],[null,null,null,null]],
["containingTagName",["★★★",[0,0,1,3]],[null,null,null,null]],
["containingTagName",["★★★",[0,0,1,3]],[null,null,null,null]],
["enclosingElementTracker",[">",[0,0,0,3]],[[[],false],[[],false],[[],false],[[],false]]],
["enclosingElementTracker",["*/\\n>",[0,3,3,0,7]],[[[],false],[[],false],[[],false],[[],false],[[],false]]],
["enclosingElementTracker",["&#32;",[0,1,5,5,0,7]],[[[],false],[[],false],[[],false],[[],false],[[],false],[[],false]]],
["enclosingElementTracker",["{}\n",[0,1,2,3,1,0,3]],[[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false]]],
["enclosingElementTracker",[";K\\u{1F600}`sparkles",[0,6,9,12,13,20,0,22]],[[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false]]],
["enclosingElementTracker",["const s = sparklesPlan. ",[0,2,7,12,18,23,17,0,26]],[[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false]]],
["enclosingElementTracker",["aria-hidden</div>SHIP. b",[0,3,5,7,10,16,23,13,0,26]],[[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false]]],
["enclosingElementTracker",["styled.button/<style>;",[0,3,5,11,19,21,0,24]],[[[],false],[[],false],[[],false],[[],false],[[],false],[[["style","<style>"]],false],[[],false],[[["style","<style>"]],false]]],
["enclosingElementTracker",["x(const s = {aria-hidden&<T>",[0,3,10,12,20,28,13,0,30]],[[[],false],[[],false],[[],false],[[],false],[[],false],[[["T","<T>"]],false],[[],false],[[],false],[[["T","<T>"]],false]]],
["enclosingElementTracker",["title=\"rate\" Plan. &amp;",[0,7,9,10,12,14,19,21,13,0,26]],[[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false]]],
["enclosingElementTracker",["className=a < baria-hidden<p>Don't</p>",[0,8,14,22,30,37,38,3,0,40]],[[[],false],[[],false],[[],false],[[],false],[[["p","<p>"]],false],[[],false],[[],false],[[],false],[[],false],[[],false]]],
["enclosingElementTracker",["class= </div>b&&nbspcard",[0,3,4,8,9,17,19,20,22,21,0,26]],[[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false]]],
["enclosingElementTracker",["<T>İ:aria-label=x[i]★&className= ",[0,9,15,17,23,31,2,0,35]],[[[],false],[[["T","<T>"]],false],[[["T","<T>"]],false],[[["T","<T>"]],false],[[["T","<T>"]],false],[[["T","<T>"]],false],[[],false],[[],false],[[["T","<T>"]],false]]],
["enclosingElementTracker",["<IonMenuX />",[0,1,2,3,4,5,6,7,8,9,10,11,12,4,0,12]],[[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false],[[],false]]],
["enclosingElementTracker",["★★★",[0,0,0,5]],[[[],false],[[],false],[[],false],[[],false]]],
["enclosingElementTracker",["★★★",[0,0,0,5]],[[[],false],[[],false],[[],false],[[],false]]],
["enclosingElementTracker",["★★★",[0,0,0,5]],[[[],false],[[],false],[[],false],[[],false]]],
["finderChecker",[">",[]],{"res":[],"spent":0}],
["finderChecker",["★★★",[[0,3]]],{"res":[[null,null]],"spent":0}],
["finderChecker",["/$",[[0,1],[2,3]]],{"res":[[null,null],[null,null]],"spent":0}],
["finderChecker",["'<ScrollView>'",[[2,12]]],{"res":[[{"open":0,"close":13},false]],"spent":0}],
["finderChecker",["*/\\n>",[[3,4],[0,1],[3,4]]],{"res":[[null,null],[null,null],[null,null]],"spent":0}],
["finderChecker",["{ y: '-0px' }",[[2,3],[7,10]]],{"res":[[null,null],[{"open":5,"close":10},false]],"spent":8}],
["finderChecker",[" }\", 0), \"{ a: ",[[5,6],[12,13]]],{"res":[[{"open":2,"close":9},false],[null,null]],"spent":2}],
["finderChecker",["{ name: 'orders' }",[[2,6],[9,15]]],{"res":[[null,null],[{"open":8,"close":15},false]],"spent":11}],
["finderChecker",[", \"universal\"), [1], ",[[3,12],[17,18]]],{"res":[[{"open":2,"close":12},false],[null,null]],"spent":2}],
["finderChecker",["{ translateY: '-4px' }",[[2,12],[16,19]]],{"res":[[null,null],[{"open":14,"close":19},false]],"spent":17}],
["finderChecker",["{ translateY: '-0e2px' }",[[2,12],[16,21]]],{"res":[[null,null],[{"open":14,"close":21},false]],"spent":17}],
["finderChecker",["  { redirectTo: '/new' },",[[4,14],[18,21]]],{"res":[[null,null],[{"open":16,"close":21},false]],"spent":20}],
["finderChecker",["<td>5/5</td>",[[1,3],[4,5],[6,7],[9,11]]],{"res":[[null,null],[null,null],[null,null],[null,null]],"spent":0}],
["finderChecker",["{ marginInlineStart: '16px' }",[[2,19],[22,26]]],{"res":[[null,null],[{"open":21,"close":26},false]],"spent":24}],
["finderChecker",["★★★",[[0,3]]],{"res":[[null,null]],"spent":0}],
["finderChecker",["★★★",[[0,3]]],{"res":[[null,null]],"spent":0}],
["finderChecker",["★★★",[[0,3]]],{"res":[[null,null]],"spent":0}],
["jsxCanStart",[">",0],true],
["jsxCanStart",["/$",2],false],
["jsxCanStart",["<input/>Track.  aria-labelledby@include ringPlan. null const s = button\r\n",0],true],
["jsxCanStart",["★\\u{1F600}:aria-label=<p>Don't</p>★<divTrack. \ud83d<\r\n\"\r\nTrack. class=a < bstyled.buttonclassName=\\'true\"İ:focus<@media (x) [xaria-hidden:focus<input/>\"*/:focus  <{`",75],false],
["jsxCanStart",[">",0],true],
["jsxCanStart",["/$",2],false],
["jsxCanStart",["styled<div//<T>@apply ring-2:aria-label=:aria-label='SHIP. <{,const s = */",52],true],
["jsxCanStart",[">,nullbutton>:><★★★rounded border shadowx@apply ring-2</.attrs(x[i]]😀title=\"rate\".btnrounded border shadow}a < bbİ\t\n@apply ring-2)box-shadow: 0 0 1px red&#32;😀{.attrs($ ",27],false],
["jsxCanStart",[">",0],true],
["jsxCanStart",["/$",2],false],
["jsxCanStart",["★★★",0],true],
["jsxCanStart",["★★★",0],true],
["jsxCanStart",["★★★",0],true],
["jsxElementEnd",["<td>5/5</td>",0],12],
["jsxElementEnd",["<td>5/5</td>",7],-1],
["jsxElementEnd",["<Bars3Icon />",0],13],
["jsxElementEnd",["<td>4.9/5</td>",0],14],
["jsxElementEnd",["<p>x faster</p>",0],15],
["jsxElementEnd",["<p>10 faster</p>",0],16],
["jsxElementEnd",["<p>10x slower</p>",0],17],
["jsxElementEnd",["<p>Empowerment</p>",0],18],
["jsxElementEnd",["<p>Seamlessness</p>",0],19],
["jsxElementEnd",["<p>Join us today</p>",0],20],
["jsxElementEnd",["★★★<div=<style>@container c ",8],-1],
["jsxElementEnd",["★★★<div=<style>@container c ",8],-1],
["jsxElementEnd",["★★★<div=<style>@container c ",8],-1],
["skipExpressionLiteral",[">",0,1],0],
["skipExpressionLiteral",["/$",2,2],2],
["skipExpressionLiteral",["&#32;",5,5],5],
["skipExpressionLiteral",["/>true",4,6],4],
["skipExpressionLiteral",["*/\\n>",3,5],3],
["skipExpressionLiteral",["<td>5/5</td>",8,12],8],
["skipExpressionLiteral",[", '<Icon name=",2,9],9],
["skipExpressionLiteral",["<td>4.9/5</td>",7,14],7],
["skipExpressionLiteral",["<IonMenuX />",10,12],10],
["skipExpressionLiteral",["</LinearLayout>",1,8],1],
["skipExpressionLiteral",["★★★",0,3],0],
["skipExpressionLiteral",["★★★",0,5],0],
["skipExpressionLiteral",["★★★",0,3],0],
["regexInExpression",[">",0],true],
["regexInExpression",["/$",2],false],
["regexInExpression",["KonClick={() => setRating(1)}></style>true\\Plan. $class= \\n&amp;class=@media (x)<T>.btnreturn />\n/*😀$",11],true],
["regexInExpression",[";★★★buttonx[i]<style><input/>&;(;,SHIP. .btn.attrs(<style><T>[attr.aria-label]=rating(=>İ&#32;$@container c\nCard\r\n@media (x)styled${${\"@media (x)/*box-shadow: 0 0 1px red",11],false],
["regexInExpression",[">",0],true],
["regexInExpression",["/$",2],false],
["regexInExpression",["KonClick={() => setRating(1)}></style>true\\Plan. $class= \\n&amp;class=@media (x)<T>.btnreturn />\n/*😀$",11],true],
["regexInExpression",["★\\u{1F600}:aria-label=<p>Don't</p>★<divTrack. \ud83d<\r\n\"\r\nTrack. class=a < bstyled.buttonclassName=\\'true\"İ:focus<@media (x) [xaria-hidden:focus<input/>\"*/:focus  <{`",75],false],
["regexInExpression",[">",0],true],
["regexInExpression",["/$",2],false],
["regexInExpression",["★★★",0],true],
["regexInExpression",["★★★",0],true],
["regexInExpression",["★★★",0],true],
["readCssTemplate",[">",0,1],null],
["readCssTemplate",[" />`, `<Item text=",4,18],{"text":", ","end":7,"interpolations":[]}],
["readCssTemplate",[" } />`, `<input type=",6,21],{"text":", ","end":9,"interpolations":[]}],
["readCssTemplate",[")`, `Button { save() }\nText(",2,28],{"text":", ","end":5,"interpolations":[]}],
["readCssTemplate",[";K\\u{1F600}`sparkles",0,20],{"text":";K\\u{1F600}","end":12,"interpolations":[]}],
["readCssTemplate",["))`, `TextButton(onPressed: () {}, child: Text(",3,47],{"text":", ","end":6,"interpolations":[]}],
["readCssTemplate",[")]))`, `TextButton(onPressed: () {}, child: Text(",5,49],{"text":", ","end":8,"interpolations":[]}],
["readCssTemplate",[") { save() }`, `Button { save() } label: { Text(",13,48],{"text":", ","end":16,"interpolations":[]}],
["readCssTemplate",[" />`, `<Button title='${l}' />`, `<Button title={",31,49],{"text":", ","end":34,"interpolations":[]}],
["readCssTemplate",[" />`, `<input type='submit' value='${l}' />`, `<input type={",44,60],{"text":", ","end":47,"interpolations":[]}],
["readCssTemplate",["★★★",0,3],null],
["readCssTemplate",["★★★",0,0],null],
["readCssTemplate",["★★★",0,3],null],
["nestsRules",["★★★"],false],
["nestsRules",[" options={{ "],true],
["nestsRules",["<input/>Track.  aria-labelledby@include ringPlan. null const s = button\r\n"],false],
["nestsRules",["<Cardaria-hidden\ud83d]:bstyled//\ud83dclassName=@apply ring-2=>.btnPlan. ${\"@include ring<img:aria-label=\\ &#32;${<img/> SHIP. return aria-hiddentitle=\"rate\":focus\n/>rounded border shadowa < b </style>\\x41]{sparkles}${&#x41;"],true],
["nestsRules",["[\n"],false],
["nestsRules",[", { attrs: { "],true],
["nestsRules",["&<Avatar name= <{rounded border shadowtitle=\"rate\"box-shadow: 0 0 1px red"],false],
["nestsRules",["<Cardaria-hidden\ud83d]:bstyled//\ud83dclassName=@apply ring-2=>.btnPlan. ${\"@include ring<img:aria-label=\\ &#32;${<img/> SHIP. return aria-hiddentitle=\"rate\":focus\n/>rounded border shadowa < b </style>\\x41]{sparkles}${&#x41;"],true],
["nestsRules",["★★★"],false],
["nestsRules",[" sx={{ color: "],true],
["nestsRules",["★★★"],false],
["nestsRules",["★★★"],false],
["nestsRules",["★★★"],false],
["styleRules",[">",true],[]],
["styleRules",["{}\n",false],[{"prelude":"","at":0,"start":1,"end":1,"conditions":[],"parents":[],"parentAt":[]}]],
["styleRules",["{ src: url }",false],[{"prelude":"","at":0,"start":1,"end":11,"conditions":[],"parents":[],"parentAt":[]}]],
["styleRules",["${manyItems}",false],[{"prelude":"$","at":0,"start":2,"end":11,"conditions":[],"parents":[],"parentAt":[]}]],
["styleRules",["{ y: '-0px' }",false],[{"prelude":"","at":0,"start":1,"end":12,"conditions":[],"parents":[],"parentAt":[]}]],
["styleRules",[" p={4} role=",false],[{"prelude":"p=","at":1,"start":4,"end":5,"conditions":[],"parents":[],"parentAt":[]}]],
["styleRules",["{ alt: title }",false],[{"prelude":"","at":0,"start":1,"end":13,"conditions":[],"parents":[],"parentAt":[]}]],
["styleRules",["@{vm.tagline}",false],[{"prelude":"@","at":0,"start":2,"end":12,"conditions":[],"parents":[],"parentAt":[]}]],
["styleRules",["🚀${nbsp}Fast",false],[{"prelude":"🚀$","at":0,"start":4,"end":8,"conditions":[],"parents":[],"parentAt":[]}]],
["styleRules",[" {value} />\n', ",false],[{"prelude":"","at":1,"start":2,"end":7,"conditions":[],"parents":[],"parentAt":[]}]],
["styleRules",["★★★",true],[]],
["styleRules",["★★★",true],[]],
["styleRules",["★★★",true],[]],
["nestedSelector",["",[]],""],
["nestedSelector",[")",[]],")"],
["nestedSelector",[">",[]],">"],
["nestedSelector",["$",[]],"$"],
["nestedSelector",["a",[]],"a"],
["nestedSelector",["%",[]],"%"],
["nestedSelector",["·",[]],"·"],
["nestedSelector",["•",[]],"•"],
["nestedSelector",[":",[]],":"],
["nestedSelector",["@",[]],"@"],
["nestedSelector",["😀",[]],"😀"],
["nestedSelector",["😀",[]],"😀"],
["nestedSelector",["😀",[]],"😀"],
["taggedButtonSelector",["",[]],false],
["taggedButtonSelector",[".btn",[]],true],
["taggedButtonSelector",["finally",["test(\"a directory scan reads server-rendered templates and skips bare .php\", () =>"]],false],
["taggedButtonSelector",[":aria-label=*/*/aria-hidden)styled.button\r\n😀className=)<T>sparklesaria-labelledby&amp;=★★★\r\nx\r\n'>,<imgtrue,",[".x"]],true],
["taggedButtonSelector",["",[]],false],
["taggedButtonSelector",[".cta",[]],true],
["taggedButtonSelector",["test(\"hover-only reports a Tailwind hover reveal on the line of its class attribute\", () =>",[]],false],
["taggedButtonSelector",[":aria-label=*/*/aria-hidden)styled.button\r\n😀className=)<T>sparklesaria-labelledby&amp;=★★★\r\nx\r\n'>,<imgtrue,",[".x"]],true],
["taggedButtonSelector",["",[]],false],
["taggedButtonSelector",["button",[]],true],
["taggedButtonSelector",["·",[]],false],
["taggedButtonSelector",["•",[]],false],
["taggedButtonSelector",["😀",[]],false],
["focusTarget",["",true],""],
["focusTarget",["(",true],"("],
["focusTarget",[")",true],")"],
["focusTarget",[">",true],">"],
["focusTarget",[",",true],","],
["focusTarget",["$",true],"$"],
["focusTarget",["a",true],"a"],
["focusTarget",["*",true],"*"],
["focusTarget",["%",true],"%"],
["focusTarget",["=",true],"="],
["focusTarget",["·",true],"·"],
["focusTarget",["•",true],"•"],
["focusTarget",["·",false],"·"],
["splitCssValue",["",","],[""]],
["splitCssValue",["(",","],["("]],
["splitCssValue",[")",","],[")"]],
["splitCssValue",[">",","],[">"]],
["splitCssValue",["$",","],["$"]],
["splitCssValue",["l",","],["l"]],
["splitCssValue",["a",","],["a"]],
["splitCssValue",["i",","],["i"]],
["splitCssValue",["s",","],["s"]],
["splitCssValue",["r",","],["r"]],
["splitCssValue",["·",","],["·"]],
["splitCssValue",["•",","],["•"]],
["splitCssValue",["🚀$",","],["🚀$"]],
["drawsFocusIndicator",["",[]],false],
["drawsFocusIndicator",[" .focus-mixin(); ",[]],true],
["drawsFocusIndicator",[" error ",[["focus-ring","box-shadow: 0 0 0 2px red"],["plain","color: red"],["inc","@include other"],["ol","outline: 2px solid"],[".focus-mixin","color: red"]]],false],
["drawsFocusIndicator",[" K★button$ box-shadow: 0 0 1px redaria-labelledbyCard/>\\u{1F600}@media (x)<imgCard//:aria-label=</style>a < b<p>Don't</p>★<divPlan. truearia-hidden&#32;İTrack. trueK😀title=\"rate\".slice(0, n)css/*İ @container c",[["ring","box-shadow: 0 0 1px"],["x","color:red"]]],true],
["drawsFocusIndicator",[" ",[]],false],
["drawsFocusIndicator",[" @include focus-ring; ",[]],true],
["drawsFocusIndicator",["FadeOut",[["focus-ring","box-shadow: 0 0 0 2px red"],["plain","color: red"],["inc","@include other"],["ol","outline: 2px solid"],[".focus-mixin","color: red"]]],false],
["drawsFocusIndicator",[" K★button$ box-shadow: 0 0 1px redaria-labelledbyCard/>\\u{1F600}@media (x)<imgCard//:aria-label=</style>a < b<p>Don't</p>★<divPlan. truearia-hidden&#32;İTrack. trueK😀title=\"rate\".slice(0, n)css/*İ @container c",[["ring","box-shadow: 0 0 1px"],["x","color:red"]]],true],
["drawsFocusIndicator",["l",[]],false],
["drawsFocusIndicator",[" @apply focus:outline-0.5; ",[]],true],
["drawsFocusIndicator",["\"a — b\"",[]],false],
["drawsFocusIndicator",["value ?? \"—\"",[]],false],
["drawsFocusIndicator",[" stat: \"£500K\" ",[]],false],
["cssTokens",["\n  "],[]],
["cssTokens",[" 8 "],["8"]],
["cssTokens",[" 1 "],["1"]],
["cssTokens",[" x "],["x"]],
["cssTokens",[" 0 "],["0"]],
["cssTokens",[" 4 "],["4"]],
["cssTokens",[" 2 "],["2"]],
["cssTokens",["\n'"],["'"]],
["cssTokens",[" n "],["n"]],
["cssTokens",[" 3 "],["3"]],
["cssTokens",["★★★"],["★★★"]],
["cssTokens",["★★★"],["★★★"]],
["cssTokens",["★★★"],["★★★"]],
["isStaccatoSlogan",["★★★"],false],
["isStaccatoSlogan",["Don't. Stop. Now."],true],
["isStaccatoSlogan",[".slice(0, n) &nbspstyled.button x[i]x[i]</div>}@container c}:onClick={() => setRating(1)}=//İK(sparkles<T>/a < b@media (x)İonClick={() => setRating(1)}@media (x)true\n)K"],false],
["isStaccatoSlogan",["Éclair. Ölçü. İstanbul."],true],
["isStaccatoSlogan",["[\n"],false],
["isStaccatoSlogan",["Plan. Track. Ship."],true],
["isStaccatoSlogan",[".slice(0, n) &nbspstyled.button x[i]x[i]</div>}@container c}:onClick={() => setRating(1)}=//İK(sparkles<T>/a < b@media (x)İonClick={() => setRating(1)}@media (x)true\n)K"],false],
["isStaccatoSlogan",["ÉCLAIR. ÖLÇÜ. İSTANBUL."],true],
["isStaccatoSlogan",["★★★"],false],
["isStaccatoSlogan",["PLAN. TRACK. SHIP."],true],
["isStaccatoSlogan",["★★★"],false],
["isStaccatoSlogan",["★★★"],false],
["isStaccatoSlogan",["★★★"],false],
["exactIoniconSparkleValue",[">",true],false],
["exactIoniconSparkleValue",["sparkles",true],true],
["exactIoniconSparkleValue",["x[i]:aria-label= ]</style>@include ring<p>Don't</p>&const s = 😀aria-label=//</div></style>}aria-hidden, <input/>\t★.slice(0, n)[card\n\\ntrueconst s = a=</style>${",true],false],
["exactIoniconSparkleValue",["`auto-fix-high`",false],true],
["exactIoniconSparkleValue",[">",true],false],
["exactIoniconSparkleValue",["sparkles",false],true],
["exactIoniconSparkleValue",["x[i]:aria-label= ]</style>@include ring<p>Don't</p>&const s = 😀aria-label=//</div></style>}aria-hidden, <input/>\t★.slice(0, n)[card\n\\ntrueconst s = a=</style>${",true],false],
["exactIoniconSparkleValue",["auto-fix-normal",false],true],
["exactIoniconSparkleValue",[">",true],false],
["exactIoniconSparkleValue",["{sparkles}",true],true],
["exactIoniconSparkleValue",["★★★",true],false],
["exactIoniconSparkleValue",["★★★",true],false],
["exactIoniconSparkleValue",["★★★",true],false],
["decodeAriaAttribute",[">","js"],">"],
["decodeAriaAttribute",["/$","js"],"/$"],
["decodeAriaAttribute",["&#32;","js"]," "],
["decodeAriaAttribute",["&amp;","js"],"&"],
["decodeAriaAttribute",["&#;","js"],"&#;"],
["decodeAriaAttribute",["★★★","js"],"★★★"],
["decodeAriaAttribute",["[\n","js"],"[\n"],
["decodeAriaAttribute",["&nbsp","web"]," "],
["decodeAriaAttribute",["&AMP","js"],"&AMP"],
["decodeAriaAttribute",["&QUOT","web"],"\""],
["decodeAriaAttribute",["★★★","js"],"★★★"],
["decodeAriaAttribute",["★★★","js"],"★★★"],
["decodeAriaAttribute",["★★★","js"],"★★★"],
["decodeAriaString",[">",true],">"],
["decodeAriaString",["\\q",true],"q"],
["decodeAriaString",["\\ ",false],""],
["decodeAriaString",["\\ ",true]," "],
["decodeAriaString",["\\'",true],"'"],
["decodeAriaString",["\\",true],"\\"],
["decodeAriaString",["/$",true],"/$"],
["decodeAriaString",["\\😀",true],"😀"],
["decodeAriaString",["★★★",true],"★★★"],
["decodeAriaString",["[\n",true],"[\n"],
["decodeAriaString",["★★★",true],"★★★"],
["decodeAriaString",["★★★",true],"★★★"],
["decodeAriaString",["★★★",true],"★★★"]
]}"##;

    #[test]
    fn matches_detect_js() {
        let (total, failures) = check_cases(&s(CASES));
        assert!(total > 400);
        assert!(failures.is_empty(), "{}", failures.join("\n"));
    }
}
