use std::cell::{Cell, OnceCell, RefCell};
use std::collections::{HashMap, HashSet};

use super::h1::*;
use super::h2::*;
use super::h4::*;
use super::types::*;
use crate::js::*;
use crate::re;

fn cu(c: char) -> u16 {
    c as u16
}

fn ws(text: &[u16], i: i64) -> bool {
    ch(text, i).is_some_and(is_space)
}

fn one_of(set: &str, c: Option<u16>) -> bool {
    c.is_some_and(|c| set.encode_utf16().any(|x| x == c))
}

fn spaces(n: i64) -> S {
    if n < 0 {
        throw(format!("Invalid count value: {n}"));
    }
    vec![cu(' '); n as usize]
}

fn unquote(text: &[u16]) -> S {
    replace(text, &mut re!(r#"^(?:"([\s\S]*)"|'([\s\S]*)')$"#), w!("$1$2"))
}

fn len(text: &[u16]) -> i64 {
    text.len() as i64
}

pub fn arbitrary_loop() -> &'static [u16] {
    w!(
        r#"\[(?:(?:[^\],\s()"'\`]|\([^)\s"'\`]*\))*,)*(?:pulse|ping|bounce)(?:_(?:[^\],\s()_"'\`]|\([^)\s"'\`]*\))+)*?_infinite(?=[_,\]])(?![^\s"'\`\]]{0,300}\][\w-])"#
    )
}

pub fn decorative_animation_name_re() -> Re {
    re!(r"(?:^|[-_])(?:pulse|ping|bounce|glow|breathe)(?:$|[-_])", "i")
}

pub fn loading_animation_name() -> Re {
    re!(r"(?:^|[-_])(?:spin|loader|loading|skeleton|shimmer)(?:$|[-_])", "i")
}

pub fn motion_loops(code: &[u16], file: &[u16]) -> Vec<i64> {
    let mut hits = Vec::new();
    let mut read_to = -1;
    for m in matches(&re!(r"<motion\.[\w-]+(?=[\s/>])"), code) {
        if m.idx() < read_to {
            continue;
        }

        let end = tag_end(code, m.idx() + m.len() as i64, None);
        read_to = if end == -1 { len(code) } else { end };
        let tag = slice(code, m.idx(), read_to);
        if !re!(r"\brepeat\s*:\s*Infinity\b").is_match(&tag) || !re!(r"\b(?:scale|opacity|y)\s*:\s*\[").is_match(&tag) {
            continue;
        }

        let skeleton = re!(
            r#"skeleton|(?<![\w-])bg-(?:gray|slate|zinc|neutral|stone|muted|accent)\b|(?<![\w-])role\s*=\s*["']status["']|(?<![\w-])aria-busy\s*=\s*(?:["']true["']|\{\s*true\s*\})"#,
            "i"
        )
        .is_match(&tag);
        if skeleton || re!(r"(?:^|[\\/])skeleton\.[\w.]+$", "i").is_match(file) {
            continue;
        }

        hits.push(m.idx());
    }

    hits
}

pub fn pulse_own_bg() -> Re {
    re!(
        r"(?<![\w-])bg-(?!(?:fixed|local|scroll|clip|origin|repeat|no-repeat|auto|cover|contain|center|top|bottom|left|right|none|gradient|linear|radial|conic|blend|opacity|size|position|attachment)(?!\w)|\[url\()[\w[]"
    )
}

pub fn plain_string() -> Re {
    re!(r#"^\s*(?:"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\$]|\\.|\$(?!\{))*`)\s*$"#)
}

fn neutral_bg() -> Re {
    re!(r"(?<![\w-])(?:tw-)?bg-(?:(?:gray|slate|zinc|neutral|stone|muted|accent)(?:-\d+)?|primary\/\d+)(?![\w-])")
}

pub fn skeleton_call_args<'c>(code: &[u16], call: &'c CallScope) -> &'c SkeletonArgs {
    call.skeleton.get_or_init(|| {
        let mut starts = Vec::new();
        let mut nested = Vec::new();
        let mut neutral = false;
        let mut at = call.open + 1;
        let to = if is(code, call.end - 1, ')') { call.end - 1 } else { call.end };
        for item in expression_items(code, at, to, None) {
            starts.push(at);
            let blanked = replace_fn(
                &item,
                &mut re!(r#""(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`"#, "g"),
                |q| spaces(q.len() as i64),
            );
            let open = search(&blanked, &re!(r"[{}()[\]<]"));
            nested.push(if open < 0 { f64::INFINITY } else { (at + open) as f64 });
            at += len(&item) + 1;
            if !neutral && plain_string().is_match(&item) && neutral_bg().is_match(&item) {
                neutral = true;
            }
        }
        SkeletonArgs { starts, nested, neutral }
    })
}

pub fn is_skeleton_pulse(code: &[u16], m: &M, file: &[u16], call: Option<&CallScope>) -> bool {
    let m0 = m.s();
    if !re!(r"(?<![\w/-])animate-(?:pulse\b|\[pulse[_\]])").is_match(m0) {
        return false;
    }
    if re!(r"(?<![\w/-])animate-(?:\[(?!(?:pulse|spin)[_\]])|(?!(?:pulse|spin|none)\b)[\w-]+(?![\w./-]))").is_match(m0) {
        return false;
    }
    if re!(r#"(?<![\w/-])animate-\[[^\]\s"'`]*,"#).is_match(&replace(m0, &mut re!(r"\([^)]*\)", "g"), w!("()"))) {
        return false;
    }
    if re!(
        r"(?<![\w-])(?:tw-)?bg-(?:(?:gray|slate|zinc|neutral|stone|muted|accent)(?:-\d+)?|primary\/\d+)(?![\w-])|skeleton",
        "i"
    )
    .is_match(m0)
    {
        return true;
    }
    if let Some(call) = call
        && !pulse_own_bg().is_match(m0)
        && skeleton_call_args(code, call).neutral
    {
        let SkeletonArgs { starts, nested, .. } = skeleton_call_args(code, call);
        let index = m.idx();
        let mut lo: i64 = 0;
        let mut hi: i64 = starts.len() as i64 - 1;
        while lo < hi {
            let mid = (lo + hi + 1) >> 1;
            if starts[mid as usize] <= index {
                lo = mid;
            } else {
                hi = mid - 1;
            }
        }
        if (index as f64) < nested[lo as usize] {
            return true;
        }
    }
    if re!(r"(?:^|[\\/])skeleton\.[\w.]+$", "i").is_match(file) {
        return true;
    }
    let Some(owner) = owner_tag(code, m.idx(), false) else {
        return false;
    };
    if re!(r"^<[\w.:-]*skeleton", "i").is_match(&owner) {
        return true;
    }
    if re!(r#"(?:^|\s)role\s*=\s*(?:"status"|'status')"#, "i").is_match(&owner) {
        return true;
    }
    if re!(r#"(?:^|\s)aria-busy\s*=\s*(?:"true"|'true')"#, "i").is_match(&owner) {
        return true;
    }
    for a in matches(
        &re!(r#"(?:^|\s)(?:data-slot|className|class)\s*=\s*("[^"]*"|'[^']*'|\{[^}]*\})"#, "i"),
        &owner,
    ) {
        let a1 = a.g(1).unwrap_or_default();
        if !is(a1, 0, '{') {
            if re!(
                r"(?<![\w-])(?:tw-)?bg-(?:(?:gray|slate|zinc|neutral|stone|muted|accent)(?:-\d+)?|primary\/\d+)(?![\w-])|skeleton",
                "i"
            )
            .is_match(a1)
            {
                return true;
            }
            continue;
        }
        for v in matches(&re!(r#""[^"]*"|'[^']*'|`[^`]*`"#), a1) {
            let before = sub(a1, 0, v.idx());
            let after = sub_from(a1, v.idx() + v.len() as i64);
            if re!(r"[=!]==?\s*$").is_match(before) || re!(r"^\s*[=!]==?").is_match(after) {
                continue;
            }
            if re!(r"skeleton", "i").is_match(v.s()) {
                return true;
            }
        }
    }
    false
}

pub fn owner_tag(code: &[u16], index: i64, raw: bool) -> Option<S> {
    let start = 0.max(index - 1000);
    let win = slice(code, start, index + 1000);
    let at = index - start;
    let mut open = last_index_of_from(&win, w!("<"), at);
    let mut budget: i64 = 4 * 1000;
    while open != -1 && budget > 0 {
        'body: {
            if !re!(r"^<[A-Za-z][\w.:-]*(?![\w.:-])\s*(?:[A-Za-z_:@{]|\/>|>(?!=)|$)").is_match(sub(&win, open, open + 80)) {
                break 'body;
            }
            let mut expressions: Vec<Span> = Vec::new();
            let end = walk_tag(&win, open + 1, None, Some(&mut |s, e| expressions.push((s, e))));
            if end != -1 && end > at {
                let mut own = slice(&win, open, end + 1);
                if raw {
                    return Some(own);
                }
                for &(s, e) in &expressions {
                    if re!(r"(?:^|\s)(?:data-slot|className|class)\s*=\s*\{$").is_match(sub(&win, open.max(s - 40), s)) {
                        continue;
                    }
                    own = cat(&[sub(&own, 0, s - open), &spaces(e - s), sub_from(&own, e - open)]);
                }
                return Some(own);
            }
            budget -= (if end == -1 { len(&win) } else { end }) - open;
        }
        open = if open > 0 {
            last_index_of_from(&win, w!("<"), open - 1)
        } else {
            -1
        };
    }
    None
}

pub fn table_header_lookup<'a>(code: &'a [u16], header_tag: Option<&[u16]>) -> TableHeaderLookup<'a> {
    let header_tag = header_tag.unwrap_or(w!("TableHeader"));
    let tag_pattern = Re::new(&cat(&[w!(r"<(\/?)(?:thead|"), header_tag, w!(r")(?![\w.:-])")]), "g");
    TableHeaderLookup {
        code,
        tag_pattern,
        marks: None,
    }
}

impl TableHeaderLookup<'_> {
    pub fn check(&mut self, index: i64) -> bool {
        if self.marks.is_none() {
            self.marks = Some(
                match_all(self.code, &self.tag_pattern)
                    .iter()
                    .map(|m| (m.idx(), m.g(1).is_none_or(<[u16]>::is_empty)))
                    .collect(),
            );
        }
        let marks = self.marks.as_ref().unwrap();
        let mut lo = 0usize;
        let mut hi = marks.len();
        while lo < hi {
            let mid = (lo + hi) >> 1;
            if marks[mid].0 < index {
                lo = mid + 1;
            } else {
                hi = mid;
            }
        }
        lo > 0 && marks[lo - 1].1
    }
}

pub fn decorative_animation_name(value: &[u16]) -> Option<S> {
    let name = unquote(trim(value));
    if decorative_animation_name_re().is_match(&name) {
        Some(name)
    } else {
        None
    }
}

pub fn animation_shorthand(value: &[u16]) -> Vec<AnimationItem> {
    split_css_value(value, ',')
        .iter()
        .map(|item| {
            let tokens = css_tokens(item);
            let theme_var: Option<S> = tokens
                .iter()
                .map(|token| {
                    re!(r"^[vV][aA][rR]\(\s*--animate-(pulse|ping|bounce)\s*(?:,[\s\S]*)?\)$")
                        .exec(token)
                        .and_then(|m| m.g(1).map(<[u16]>::to_vec))
                })
                .find(|v| v.as_ref().is_some_and(|v| !v.is_empty()))
                .flatten();
            let name = theme_var.clone().or_else(|| {
                tokens
                    .iter()
                    .map(|t| decorative_animation_name(t))
                    .find(|v| v.as_ref().is_some_and(|v| !v.is_empty()))
                    .flatten()
            });
            let infinite = theme_var.is_some() || tokens.iter().any(|token| eq(&to_lower(token), "infinite"));
            AnimationItem { name, infinite }
        })
        .collect()
}

pub fn is_loading_css_selector(selector: &[u16]) -> bool {
    let parts: Vec<S> = split_css_value(selector, ',').into_iter().filter(|p| !p.is_empty()).collect();
    !parts.is_empty()
        && parts
            .iter()
            .all(|part| re!(r"\b(?:spin|loader|loading|skeleton|shimmer)", "i").is_match(part))
}

pub fn css_animation_names(body: &[u16]) -> Vec<S> {
    let mut names = Vec::new();
    let non_name = re!(
        r"^(?:none|infinite|alternate(?:-reverse)?|backwards|forwards|both|normal|reverse|running|paused|ease(?:-in(?:-out)?|-out)?|linear|step-(?:start|end)|steps?\([^)]*\)|cubic-bezier\([^)]*\))$",
        "i"
    );
    let uncommented = replace(body, &mut re!(r"\/\*[\s\S]*?\*\/", "g"), w!(" "));
    for declaration in split_css_value(&uncommented, ';') {
        if let Some(named) = re!(r"^\s*animation-name\s*:\s*([\s\S]*?)\s*$", "i").exec(&declaration) {
            let value = replace(named.g(1).unwrap_or_default(), &mut re!(r"!\s*important\s*$", "i"), w!(""));
            for part in split_css_value(&value, ',') {
                let name = unquote(trim(&part));
                if !name.is_empty() && !re!(r"^none$", "i").is_match(&name) {
                    names.push(name);
                }
            }
            continue;
        }
        let Some(short) = re!(r"^\s*animation\s*:\s*([\s\S]*?)\s*$", "i").exec(&declaration) else {
            continue;
        };
        let value = trim(&replace(
            short.g(1).unwrap_or_default(),
            &mut re!(r"!\s*important\s*$", "i"),
            w!(""),
        ))
        .to_vec();
        if re!(r"^none\b", "i").is_match(&value) {
            continue;
        }
        for item in split_css_value(&value, ',') {
            for token in css_tokens(&item) {
                if re!(r"^-?(?:\d*\.)?\d+m?s$", "i").is_match(&token) || non_name.is_match(&token) {
                    continue;
                }
                let name = unquote(&token);
                if !name.is_empty() {
                    names.push(name);
                }
                break;
            }
        }
    }
    names
}

pub fn loading_css_motion(code: &[u16], stack: &str) -> LoadingCssMotion {
    let mut keyframes = HashSet::new();
    let mut animations = HashSet::new();
    for sheet in stylesheets(code, stack) {
        for m in matches(&re!(r"(?<![^{};])[^{};]*\{([^{}]*)\}"), &sheet.text) {
            let body = m.g(1).unwrap_or_default();
            let m0 = m.s();
            let brace = index_of(m0, w!("{"));
            let selector = sub(m0, 0, brace);
            if !is_loading_css_selector(selector) {
                continue;
            }
            let body_at = sheet.offset + m.idx() + brace + 1;
            for a in matches(
                &re!(
                    r#"(?:(?<![\w-])|(?<=(?<![\w-])-(?:webkit|moz)-))animation\s*:\s*["'`]?(?!none\b)(?:[^;"'`\n]{0,500}?\d*\.?\d+m?s\b|[^;"'`\n]{0,500}?\bvar\(\s*--animate-(?!spin\b|none\b)[\w-]+\s*\))"#
                ),
                body,
            ) {
                animations.insert(body_at + a.idx());
            }
            for a in matches(&re!(r"(?:(?<![\w-])|(?<=(?<![\w-])-(?:webkit|moz)-))animation-name\s*:"), body) {
                animations.insert(body_at + a.idx());
            }
            for name in css_animation_names(body) {
                keyframes.insert(name);
            }
        }
    }
    LoadingCssMotion { keyframes, animations }
}

pub fn longhand_animation_plays(code: &[u16], at: i64) -> bool {
    let mut open = at;
    let mut depth = 0;
    loop {
        open -= 1;
        if open < 0 {
            break;
        }
        if is(code, open, '}') {
            depth += 1;
        } else if is(code, open, '{') {
            if depth == 0 {
                break;
            }
            depth -= 1;
        }
    }
    let mut close = at;
    let mut depth = 0;
    while close < len(code) {
        if is(code, close, '{') {
            depth += 1;
        } else if is(code, close, '}') {
            if depth == 0 {
                break;
            }
            depth -= 1;
        }
        close += 1;
    }
    let mut own = slice(code, open + 1, close);
    let from = 0.max(at - 1000);
    if let Some(attribute) = re!(r#"(?<![\w-])style\s*=\s*(["'])[^"'<>{}]*$"#, "i").exec(sub(code, from, at)) {
        let quote = attribute.g(1).unwrap_or_default();
        let start = from + attribute.idx() + index_of(attribute.s(), quote) + 1;
        let end = index_of_from(code, quote, at);
        own = slice(code, start, if end < 0 { len(code) } else { end });
    }
    while re!(r"\{[^{}]*\}").is_match(&own) {
        own = replace(&own, &mut re!(r"\{[^{}]*\}", "g"), w!(";"));
    }
    let mut names: Option<S> = None;
    let mut durations: Option<S> = None;
    for declaration in split_css_value(&blank_comments(&own, "css", None), ';') {
        let Some(property) = re!(r"^\s*([\w-]+)\s*:\s*([\s\S]*?)\s*$").exec(&declaration) else {
            continue;
        };
        let value = trim(&replace(
            property.g(2).unwrap_or_default(),
            &mut re!(r"!\s*important\s*$", "i"),
            w!(""),
        ))
        .to_vec();
        let prop = to_lower(property.g(1).unwrap_or_default());
        if eq(&prop, "animation-name") {
            names = Some(value);
        } else if eq(&prop, "animation-duration") {
            durations = Some(value);
        }
    }
    let (Some(names), Some(durations)) = (names, durations) else {
        return false;
    };
    let name_list: Vec<S> = split_css_value(&names, ',')
        .iter()
        .map(|name| trim(&unquote(trim(name))).to_vec())
        .collect();
    let duration_list: Vec<Option<f64>> = split_css_value(&durations, ',')
        .iter()
        .map(|item| {
            let m = re!(r"^((?:\d+(?:\.\d*)?|\.\d+))(ms|s)?$", "i").exec(trim(item))?;
            let value = to_number(m.g(1).unwrap_or_default());
            let unit = to_lower(m.g(2).unwrap_or_default());
            if unit.is_empty() && value != 0.0 {
                return None;
            }
            Some(if eq(&unit, "ms") { value / 1000.0 } else { value })
        })
        .collect();
    name_list.iter().enumerate().any(|(index, name)| {
        if re!(r"^none$", "i").is_match(name) || duration_list.is_empty() {
            return false;
        }
        matches!(duration_list[index % duration_list.len()], Some(d) if d > 0.0)
    })
}

struct Effective<T> {
    value: Vec<T>,
    important: bool,
    order: i64,
}

fn set_effective<T>(slot: &mut Option<Effective<T>>, value: Vec<T>, important: bool, order: i64) {
    let replace = match slot {
        None => true,
        Some(current) => i32::from(important) > i32::from(current.important) || (important == current.important && order >= current.order),
    };
    if replace {
        *slot = Some(Effective { value, important, order });
    }
}

pub fn has_decorative_loop(selector: &[u16], body: &[u16]) -> bool {
    if is_loading_css_selector(selector) {
        return false;
    }

    let mut eff_name: Option<Effective<Option<S>>> = None;
    let mut eff_count: Option<Effective<bool>> = None;
    let mut order = 0;

    let uncommented_body = replace(body, &mut re!(r"\/\*[\s\S]*?\*\/", "g"), w!(" "));
    for declaration in split_css_value(&uncommented_body, ';') {
        let m = re!(r"^\s*(animation(?:-name|-iteration-count)?)\s*:\s*([\s\S]*?)\s*$", "i").exec(&declaration);
        order += 1;
        let Some(m) = m else {
            continue;
        };

        let property = to_lower(m.g(1).unwrap_or_default());
        let value = trim(m.g(2).unwrap_or_default()).to_vec();
        let important = re!(r"!\s*important\s*$", "i").is_match(&value);
        let value = trim(&replace(&value, &mut re!(r"!\s*important\s*$", "i"), w!(""))).to_vec();

        if eq(&property, "animation") {
            let items = animation_shorthand(&value);
            set_effective(
                &mut eff_name,
                items.iter().map(|item| item.name.clone()).collect(),
                important,
                order,
            );
            set_effective(&mut eff_count, items.iter().map(|item| item.infinite).collect(), important, order);
        } else if eq(&property, "animation-name") {
            set_effective(
                &mut eff_name,
                split_css_value(&value, ',').iter().map(|v| decorative_animation_name(v)).collect(),
                important,
                order,
            );
        } else {
            set_effective(
                &mut eff_count,
                split_css_value(&value, ',')
                    .iter()
                    .map(|item| eq(&to_lower(item), "infinite"))
                    .collect(),
                important,
                order,
            );
        }
    }

    let names = eff_name.map(|e| e.value).unwrap_or_default();
    let counts = eff_count.map(|e| e.value).unwrap_or_default();
    if names.is_empty() || counts.is_empty() {
        return false;
    }
    names.iter().enumerate().any(|(index, name)| {
        name.as_ref()
            .is_some_and(|name| !name.is_empty() && !loading_animation_name().is_match(name) && counts[index % counts.len()])
    })
}

pub fn text_brushes(code: &[u16]) -> TextBrushes<'_> {
    TextBrushes {
        code,
        open: Vec::new(),
        answers: HashMap::new(),
        pos: 0,
    }
}

impl TextBrushes<'_> {
    pub fn check(&mut self, index: i64) -> bool {
        let code = self.code;
        while self.pos < index {
            if self.pos >= len(code) {
                self.pos = index;
                break;
            }
            if is(code, self.pos, '(') {
                self.open.push(self.pos);
            } else if is(code, self.pos, ')') {
                self.open.pop();
            }
            self.pos += 1;
        }
        let Some(&paren) = self.open.last() else {
            return false;
        };
        *self.answers.entry(paren).or_insert_with(|| {
            let mut end = paren;
            while end > 0 && ws(code, end - 1) {
                end -= 1;
            }
            re!(r"(?:(?:^|[^\w.])(?:TextStyle|SpanStyle)|\.copy)$").is_match(sub(code, 0.max(end - 10), end))
        })
    }
}

pub fn has_gradient_binding_at(code: &[u16], variable: &[u16], index: i64) -> bool {
    let declaration = Re::new(
        &cat(&[
            w!(r"\bval\s+"),
            variable,
            w!(r"(?:\s*:\s*[^=\n]{1,100})?\s*=\s*(?:remember\s*\{\s*)?Brush\.\w+Gradient\b"),
        ]),
        "g",
    );
    let before_use = sub(code, 0, index);
    for m in matches(&declaration, before_use) {
        let mut from = m.idx() + m.len() as i64;
        if is(code, from, '(') {
            from = close_of(code, from);
        }
        if re!(r"remember\s*\{").is_match(m.s()) {
            while ws(code, from) {
                from += 1;
            }
            if is(code, from, '}') {
                from += 1;
            }
        }
        let region = binding_region(sub_from(code, from), variable);
        let use_at = index - from;
        if use_at >= 0 && use_at < len(&region) && sub(&region, use_at, use_at + len(variable)) == variable {
            return true;
        }
    }
    false
}

pub fn stack_log_calls(stack: &str) -> Option<Re> {
    match stack {
        "swift" => Some(re!(r"(?<![\p{L}\p{N}\p{M}_$.])os_log\s*$", "u")),
        "kotlin" => Some(re!(r"(?<![\w$.])error\s*$")),
        "dart" => Some(re!(r"(?<![\w$.])(?:developer\.)?log\s*$")),
        _ => None,
    }
}

thread_local! {
    pub static LOG_CALL_SCAN: RefCell<Option<LogCallScan>> = const { RefCell::new(None) };
}

pub fn cached_line_start(code: &[u16], index: i64, prev: Option<&LogCallScan>) -> i64 {
    if let Some(prev) = prev
        && crate::js::same_text(&prev.code, prev.epoch, code)
        && prev.index <= index
        && !includes(sub(code, prev.index, index + 1), w!("\n"))
    {
        return prev.line_start;
    }

    last_index_of_from(code, w!("\n"), index) + 1
}

pub fn inside_log_call(code: &[u16], index: i64, stack: &str) -> bool {
    let prev = LOG_CALL_SCAN.with(|c| c.borrow_mut().take());
    let same_code = prev.as_ref().is_some_and(|p| crate::js::same_text(&p.code, p.epoch, code));
    let line_start = match &prev {
        Some(p) if same_code && p.index <= index && !includes(sub(code, p.index, index + 1), w!("\n")) => p.line_start,
        _ => last_index_of_from(code, w!("\n"), index) + 1,
    };
    let mut start = line_start;
    let mut lines = 0;
    while lines < 20 && start > 0 {
        start = last_index_of_from(code, w!("\n"), start - 2) + 1;
        lines += 1;
    }
    start = start.max(line_start.min(index - 4000));
    let calls = re!(
        r"(?:\b(?:console|logger|log|Log|Timber)\.\w+|\b(?:print|println|debugPrint|NSLog|fatalError|preconditionFailure|assertionFailure)|throw\s+(?:new\s+)?[\w$]+(?:\.[\w$]+)*|\bnew\s+[\w$]*Error)\s*$"
    );
    let stack_calls = stack_log_calls(stack);
    let resume = prev
        .as_ref()
        .is_some_and(|p| same_code && p.stack == stack && p.start == start && p.pos <= index);
    let (mut open, mut quote, mut escapes, mut i, kept) = match prev {
        Some(p) if resume => (p.open, p.quote, p.escapes, p.pos, Some(p.code)),
        Some(p) if same_code => (Vec::new(), None, true, start, Some(p.code)),
        _ => (Vec::new(), None, true, start, None),
    };
    let triple = TRIPLE_QUOTE_STACKS.contains(&stack);
    let n = len(code);
    while i < index {
        if i >= n {
            i = index;
            break;
        }
        let c = ch(code, i);
        if let Some(q) = quote {
            if escapes && c == Some(cu('\\')) {
                i += 1;
            } else if c == Some(q) || (c == Some(cu('\n')) && q != cu('`')) {
                quote = None;
            }
        } else if stack == "swift" && c == Some(cu('"')) && is(code, i - 1, '#') {
            i = skip_swift_raw_string(code, i) - 1;
        } else if (c == Some(cu('"')) && triple && starts_with_at(code, w!("\"\"\""), i))
            || (c == Some(cu('\'')) && stack == "dart" && starts_with_at(code, w!("'''"), i))
        {
            i = skip_triple_quoted(code, i, stack == "kotlin" || (stack == "dart" && dart_raw_quote(code, i))) - 1;
        } else if one_of("\"'`", c) && !prose_apostrophe(code, i) {
            quote = c;
            escapes = stack != "dart" || !dart_raw_quote(code, i);
        } else if c == Some(cu('/')) && is_regex_start(code, i, false) {
            i = skip_regex(code, i) - 1;
        } else if c == Some(cu('(')) {
            let before = sub(code, start.max(i - 60), i);
            open.push(calls.is_match(before) || stack_calls.as_ref().is_some_and(|r| r.is_match(before)));
        } else if c == Some(cu(')')) {
            open.pop();
        }
        i += 1;
    }

    let inside = open.contains(&true);
    let code_owned = kept.unwrap_or_else(|| code.to_vec());
    LOG_CALL_SCAN.with(|c| {
        *c.borrow_mut() = Some(LogCallScan {
            code: code_owned,
            epoch: crate::js::pin_epoch(code),
            stack: stack.to_string(),
            start,
            pos: i,
            open,
            quote,
            escapes,
            index,
            line_start,
        });
    });

    inside
}

pub fn inside_code_sample(code: &[u16], index: i64) -> bool {
    let before = sub(code, 0, index);
    ["code", "pre"].iter().any(|tag| {
        let mut opened = -1;
        let mut closed = -1;
        let re = Re::new(&cat(&[w!("<(/?)"), &s(tag), w!(r"(?=[\s>])")]), "gi");
        for m in match_all(before, &re) {
            if m.g(1).is_some_and(|g| !g.is_empty()) {
                closed = m.idx();
            } else {
                opened = m.idx();
            }
        }
        opened > closed
    })
}

pub fn swift_modifier_chain(text: &[u16], pos: i64) -> SwiftModifierChain {
    let mut mods = Vec::new();
    let mut pos = pos;
    let mut step = 0;
    while step < 12 && pos != -1 {
        let m = re!(r"^\s*\.(\w+)").exec(sub_from(text, pos));
        let end = match &m {
            Some(m) => modifier_arg_end(text, pos + m.len() as i64),
            None => -1,
        };
        if end == -1 {
            break;
        }
        let m = m.unwrap();

        mods.push(SwiftModifier {
            name: m.g(1).unwrap_or_default().to_vec(),
            arg: slice(text, pos + m.len() as i64, end),
        });
        pos = end;
        step += 1;
    }

    SwiftModifierChain { mods, end: pos.max(0) }
}

pub fn modifier_arg_end(text: &[u16], from: i64) -> i64 {
    let mut end = from;
    for mut open in [re!(r"^[ \t]*\("), re!(r"^[ \t]*\{")] {
        let Some(hit) = open.exec(sub_from(text, end)) else {
            continue;
        };

        end = close_index(text, end + hit.len() as i64 - 1, false);
        if end == -1 {
            return -1;
        }
    }

    end
}

pub fn flatten_nested(text: &[u16]) -> S {
    let mut chars = text.to_vec();
    let mut open: Vec<i64> = Vec::new();
    let mut quote: Option<u16> = None;
    let n = len(text);
    let mut i = 0;
    while i < n {
        let c = ch(text, i);
        if let Some(q) = quote {
            if c == Some(cu('\\')) {
                i += 1;
            } else if c == Some(q) || (c == Some(cu('\n')) && q != cu('`')) {
                quote = None;
            }
        } else if one_of("\"'`", c) && !prose_apostrophe(text, i) {
            quote = c;
        } else if one_of("([{", c) {
            open.push(i);
        } else if let Some(&top) = open.last()
            && one_of(")]}", c)
            && "([{".encode_utf16().position(|x| Some(x) == ch(text, top)) == ")]}".encode_utf16().position(|x| Some(x) == c)
        {
            let from = open.pop().unwrap();
            if open.is_empty() {
                for k in (from + 1)..i {
                    chars[k as usize] = cu(' ');
                }
            }
        }
        i += 1;
    }

    chars
}

pub fn close_index(text: &[u16], open: i64, regexes: bool) -> i64 {
    let opener = ch(text, open);
    let closer = match opener.map(|c| char::from_u32(u32::from(c))) {
        Some(Some('(')) => cu(')'),
        Some(Some('{')) => cu('}'),
        Some(Some('[')) => cu(']'),
        _ => return -1,
    };
    let opener = opener.unwrap();
    let mut depth = 0;
    let mut quote: Option<u16> = None;
    let n = len(text);
    let mut i = open;
    while i < n {
        let c = text[i as usize];
        if let Some(q) = quote {
            if c == cu('\\') {
                i += 1;
            } else if c == q || (c == cu('\n') && q != cu('`')) {
                quote = None;
            }
        } else if (c == cu('"') || c == cu('\'') || c == cu('`')) && !prose_apostrophe(text, i) {
            quote = Some(c);
        } else if regexes && c == cu('/') && is_regex_start(text, i, false) {
            i = skip_regex(text, i) - 1;
        } else if c == opener {
            depth += 1;
        } else if c == closer {
            depth -= 1;
            if depth == 0 {
                return i + 1;
            }
        }
        i += 1;
    }
    -1
}

pub fn handler_body(code: &[u16], name: &[u16]) -> S {
    let id = replace_all_str(name, w!("$"), w!("\\$"));
    let def = Re::new(
        &cat(&[
            w!(r"(?<![\w$.])(?:function\s*\*?\s*"),
            &id,
            w!(r"\s*\(|(?:const|let|var)\s+"),
            &id,
            w!(r"\s*=)"),
        ]),
        "",
    )
    .exec(code);
    let Some(def) = def else {
        return S::new();
    };
    let from = def.idx() + def.len() as i64;
    if let Some(arrow) = re!(r"^[^;{]*?=>\s*(?=[^\s{])").exec(sub_from(code, from)) {
        let rest = sub_from(code, from + arrow.len() as i64);
        return slice(rest, 0, search(rest, &re!(r"[;\n]|$")));
    }
    let brace = index_of_from(code, w!("{"), from);
    if brace < 0 {
        return S::new();
    }
    let end = close_index(code, brace, true);
    if end < 0 { S::new() } else { slice(code, brace, end) }
}

pub fn inside_supports_condition(code: &[u16], index: i64) -> bool {
    let at = last_index_of(&to_lower(sub(code, 0, index)), w!("@supports"));
    if at < 0 || ch(code, at + 9).is_some_and(|c| c == cu('-') || c == cu('_') || (c < 0x80 && (c as u8).is_ascii_alphanumeric())) {
        return false;
    }
    let mut quote: Option<u16> = None;
    let mut i = at + 9;
    while i < index {
        let c = ch(code, i);
        if let Some(q) = quote {
            if c == Some(cu('\\')) {
                i += 1;
            } else if c == Some(q) {
                quote = None;
            }
        } else if c == Some(cu('"')) || c == Some(cu('\'')) {
            quote = c;
        } else if one_of("{};<>", c) {
            return false;
        }
        i += 1;
    }
    true
}

pub fn close_of(text: &[u16], open: i64) -> i64 {
    let end = close_index(text, open, false);
    if end < 0 { len(text) } else { end }
}

pub fn object_keys(code: &[u16], open: i64) -> Vec<S> {
    let mut keys = Vec::new();
    for item in expression_items(code, open + 1, close_of(code, open), None) {
        if let Some(key) = re!(r#"^\s*(["'`]?)([^"'`:,\s][^"'`:,]*?)\1\s*:"#).exec(&item) {
            keys.push(key.g(2).unwrap_or_default().to_vec());
        }
    }

    keys
}

pub fn expression_items(code: &[u16], from: i64, to: i64, separator: Option<&Re>) -> Vec<S> {
    let mut separator = match separator {
        Some(r) => r.clone(),
        None => re!(r",", "y"),
    };
    let mut out = Vec::new();
    let mut start = from;
    let mut i = from;
    while i < to {
        separator.last_index = i.max(0) as usize;
        if separator.test(code) {
            out.push(slice(code, start, i));
            start = separator.last_index as i64;
            i = start;
            continue;
        }
        let literal_end = skip_expression_literal(code, i, to);
        if literal_end != i {
            i = literal_end - 1;
        } else if one_of("([{", ch(code, i)) {
            let end = close_index(code, i, false);
            if end == -1 || end > to {
                return out;
            }
            i = end - 1;
        }
        i += 1;
    }
    if start < to {
        out.push(slice(code, start, to));
    }
    out
}

pub fn named_call_argument(code: &[u16], from: i64, to: i64, name: Option<&Re>) -> S {
    for item in expression_items(code, from, to, None) {
        if let Some(name) = name {
            let mut name = name.clone();
            name.last_index = 0;
            if name.test(&item) {
                return slice_from(&item, name.last_index as i64);
            }
        } else if !trim(&item).is_empty() && !re!(r"^\s*[A-Za-z_$][\w$]*\s*:").is_match(&item) {
            return item;
        }
    }
    S::new()
}

pub fn font_size_divided_by_scale(code: &[u16], stack: &str) -> Vec<i64> {
    let no_comment = blank_comments(code, stack, None);
    let blanked = blank_literals(&no_comment, stack, false);
    let literals = string_literals(code, stack, StringLiteralsOpts::default());
    let mut hits = Vec::new();
    let mut scale_at = re!(
        r"(?:PixelRatio\s*\.\s*getFontScale\s*\(\s*\)|(?:[\w$]+\s*\.\s*)?fontScale(?![\w$]))",
        "y"
    );
    for m in matches(&re!(r#"(?<![\w$])(["']?)fontSize\1\s*:"#, "g"), code) {
        let at = m.idx();
        let m_len = m.len() as i64;
        if sub(&no_comment, at, at + m_len) != m.s() {
            continue;
        }
        let quoted = m.g(1).is_some_and(|g| !g.is_empty());
        let skip = if quoted {
            !literals.iter().any(|l| l.start == at && eq(&l.contents, "fontSize") && l.closed)
        } else {
            literals.iter().any(|l| at >= l.from && at < l.from + len(&l.contents))
        };
        if skip {
            continue;
        }
        if font_size_value_divided(&blanked, at + m_len, &mut scale_at) {
            hits.push(at);
        }
    }
    hits
}

pub fn font_size_value_divided(text: &[u16], from: i64, scale_at: &mut Re) -> bool {
    let mut depth = 0;
    let limit = len(text).min(from + 2000);
    let mut i = from;
    while i < limit && ws(text, i) {
        i += 1;
    }
    while i < limit {
        let c = ch(text, i);
        if c == Some(cu('(')) || c == Some(cu('[')) {
            depth += 1;
        } else if c == Some(cu('{')) {
            if depth == 0 {
                return false;
            }
            depth += 1;
        } else if c == Some(cu(')')) || c == Some(cu(']')) || c == Some(cu('}')) {
            if depth == 0 {
                return false;
            }
            depth -= 1;
        } else if depth == 0 && (c == Some(cu(',')) || c == Some(cu(';'))) {
            return false;
        } else if c == Some(cu('/')) {
            if is(text, i + 1, '=') {
                i += 1;
                continue;
            }
            let mut j = i + 1;
            while j < limit && ws(text, j) {
                j += 1;
            }
            while j < limit && is(text, j, '(') {
                j += 1;
                while j < limit && ws(text, j) {
                    j += 1;
                }
            }
            scale_at.last_index = j.max(0) as usize;
            if scale_at.test(text) {
                return true;
            }
        }
        i += 1;
    }
    false
}

pub fn enclosing_dart_width(dart: &[u16], index: i64, budget: &Budget) -> Option<f64> {
    let from = 0.max(index - 600);
    let calls = match_all(sub(dart, from, index), &re!(r"\b[A-Z]\w*\s*\(", "g"));
    for call in calls.iter().rev() {
        let open = from + call.idx() + call.len() as i64 - 1;
        let close = close_index(dart, open, false);
        budget.add((if close >= 0 { close } else { len(dart) }) - open);
        if close != -1 && close <= index {
            continue;
        }

        let end = if close == -1 { len(dart) } else { close - 1 };
        let width = trim(&named_call_argument(dart, open + 1, end, Some(&re!(r"\s*width\s*:\s*", "y")))).to_vec();
        if !width.is_empty() {
            return if re!(r"^\d+(?:\.\d+)?$").is_match(&width) {
                Some(to_number(&width))
            } else {
                None
            };
        }
    }

    None
}

pub fn type_arguments_end(text: &[u16], open: i64) -> i64 {
    let mut depth = 0;
    let mut i = open.max(0);
    while i < len(text) {
        if is(text, i, '<') {
            depth += 1;
        } else if is(text, i, '>') && !is(text, i - 1, '-') {
            depth -= 1;
            if depth == 0 {
                return i + 1;
            }
        }
        i += 1;
    }
    -1
}

pub fn blank_effect_blocks(text: &[u16]) -> S {
    let mut effect = re!(
        r"(?<![\w$.])(?:androidx\.compose\.runtime\.)?(LaunchedEffect|DisposableEffect|SideEffect|remember)\b",
        "g"
    );
    let mut out = text.to_vec();
    while let Some(m) = effect.exec(text) {
        let kind = m.g(1).unwrap_or_default();
        let mut i = m.idx() + m.len() as i64;
        while ws(text, i) {
            i += 1;
        }
        if eq(kind, "remember") && is(text, i, '<') {
            let end = type_arguments_end(text, i);
            if end < 0 {
                continue;
            }
            i = end;
            while ws(text, i) {
                i += 1;
            }
        }
        if eq(kind, "SideEffect") && is(text, i, '(') {
            continue;
        }
        if is(text, i, '(') {
            i = close_of(text, i);
            while ws(text, i) {
                i += 1;
            }
        }
        if !is(text, i, '{') {
            continue;
        }
        let end = close_of(text, i);
        for k in (i + 1)..end {
            if out[k as usize] != cu('\n') {
                out[k as usize] = cu(' ');
            }
        }
        effect.last_index = end as usize;
    }
    out
}

pub fn top_level_only(text: &[u16], opener: Option<char>) -> S {
    let opener = cu(opener.unwrap_or('{'));
    let mut out = S::with_capacity(text.len());
    let mut from = 0;
    let mut i = 0;
    while i < len(text) {
        if text[i as usize] != opener {
            i += 1;
            continue;
        }
        let end = close_of(text, i);
        out.extend_from_slice(sub(text, from, i));
        out.extend(sub(text, i, end).iter().map(|&c| if c == cu('\n') { c } else { cu(' ') }));
        from = end;
        i = end;
    }
    out.extend_from_slice(sub_from(text, from));
    out
}

pub fn call_end(text: &[u16], open: i64, from: Option<i64>, budget: Option<&Budget>) -> i64 {
    let from = from.unwrap_or(open);
    let end = close_index(text, open, true);
    if let Some(budget) = budget {
        budget.add((if end >= 0 { end } else { len(text) }) - open);
    }
    if end >= 0 {
        return end;
    }
    let eol = index_of_from(text, w!("\n"), from);
    if eol < 0 { len(text) } else { eol }
}

pub fn tailwind_call_scopes(code: &[u16]) -> Vec<CallScope> {
    let mut calls: Vec<CallScope> = Vec::new();
    let budget = Budget::new();
    for c in matches(&re!(r"\b(?:cn|cx|clsx|classnames|classNames|twMerge|twJoin)\s*\("), code) {
        if let Some(last) = calls.last()
            && c.idx() < last.end
        {
            continue;
        }
        if budget.get() > SCAN_BUDGET {
            break;
        }
        let open = c.idx() + c.len() as i64 - 1;
        let end = call_end(code, open, Some(open), Some(&budget));
        calls.push(CallScope {
            open,
            end,
            memo: Cell::new(None),
            skeleton: OnceCell::new(),
        });
    }
    calls
}

pub fn call_holding<'s>(scopes: &'s [CallScope], index: i64, state: &mut CallState) -> Option<&'s CallScope> {
    while state.next < scopes.len() && scopes[state.next].end <= index {
        state.next += 1;
    }
    if state.next < scopes.len() && scopes[state.next].open < index {
        Some(&scopes[state.next])
    } else {
        None
    }
}

enum Shadow {
    None,
    BodyEnd(i64),
    BlockEnd(i64),
}

struct BindingEvent {
    index: i64,
    declares: bool,
    shadows: Shadow,
}

pub fn binding_region(rest: &[u16], variable: &[u16]) -> S {
    let mut depth = 0;
    let mut block_end = len(rest);
    for (i, &c) in rest.iter().enumerate() {
        if c == cu('{') {
            depth += 1;
        } else if c == cu('}') {
            depth -= 1;
            if depth < 0 {
                block_end = i as i64;
                break;
            }
        }
    }
    let region = sub(rest, 0, block_end);
    let mut close_at: HashMap<i64, i64> = HashMap::new();
    let mut open: Vec<i64> = Vec::new();
    for (i, &c) in region.iter().enumerate() {
        if c == cu('{') {
            open.push(i as i64);
        } else if c == cu('}')
            && let Some(o) = open.pop()
        {
            close_at.insert(o, i as i64);
        }
    }
    let block_end_of = |brace: i64| -> i64 { close_at.get(&brace).copied().unwrap_or(len(region)) };

    let mut events: Vec<BindingEvent> = Vec::new();
    let write = Re::new(
        &cat(&[
            w!(r"(?<![\w$.])(?:(const|let|var|val)\s+)?"),
            variable,
            w!(r"(?:\s*:\s*[^=;\n]{1,100})?\s*=(?![=>])"),
        ]),
        "g",
    );
    for m in matches(&write, region) {
        events.push(BindingEvent {
            index: m.idx(),
            declares: m.g(1).is_some(),
            shadows: Shadow::None,
        });
    }
    let body_end = |from: i64| -> i64 {
        let mut body = from;
        while ws(region, body) {
            body += 1;
        }
        if is(region, body, '{') {
            block_end_of(body)
        } else {
            expression_end(region, body)
        }
    };
    let arrow = Re::new(&cat(&[w!(r"(?<![\w$.])"), variable, w!(r"\s*=>")]), "g");
    for m in matches(&arrow, region) {
        events.push(BindingEvent {
            index: m.idx(),
            declares: false,
            shadows: Shadow::BodyEnd(m.idx() + m.len() as i64),
        });
    }
    for m in matches(&re!(r"\(([^()]*)\)\s*(?::[^=;{}()]+)?=>", "g"), region) {
        if declares_parameter(m.g(1).unwrap_or_default(), variable) {
            events.push(BindingEvent {
                index: m.idx(),
                declares: false,
                shadows: Shadow::BodyEnd(m.idx() + m.len() as i64),
            });
        }
    }
    for m in matches(
        &re!(
            r"\b(?:function\b\s*[\w$]*|fun\s+[\w$.]+|func\s+[\w$]+)\s*(?:<[^>()]*>)?\s*\(([^()]*)\)",
            "g"
        ),
        region,
    ) {
        if !declares_parameter(m.g(1).unwrap_or_default(), variable) {
            continue;
        }
        let after = m.idx() + m.len() as i64;
        if let Some(body) = re!(r"^[^;{}=()]*\{").exec(sub_from(region, after)) {
            events.push(BindingEvent {
                index: m.idx(),
                declares: false,
                shadows: Shadow::BlockEnd(after + body.len() as i64 - 1),
            });
        }
    }
    let lambda_params = Re::new(
        &cat(&[
            w!(r"\{\s*(?:[\w$]+\s*,\s*)*(?<![\w$.])"),
            variable,
            w!(r"\s*(?:,\s*[\w$]+\s*)*(?:->|\bin\b)"),
        ]),
        "g",
    );
    for m in matches(&lambda_params, region) {
        events.push(BindingEvent {
            index: m.idx(),
            declares: false,
            shadows: Shadow::BlockEnd(m.idx()),
        });
    }
    events.sort_by_key(|e| e.index);

    let mut enclosing: Vec<i64> = Vec::new();
    let mut scanned = 0;
    let mut shadowed_until = 0;
    let mut end = len(region);
    let mut shadowed: Vec<Span> = Vec::new();
    for event in &events {
        if event.index < shadowed_until {
            continue;
        }
        while scanned < event.index {
            if is(region, scanned, '{') {
                enclosing.push(scanned);
            } else if is(region, scanned, '}') {
                enclosing.pop();
            }
            scanned += 1;
        }
        let shadow_end = match event.shadows {
            Shadow::BodyEnd(from) => body_end(from),
            Shadow::BlockEnd(brace) => block_end_of(brace),
            Shadow::None => {
                if enclosing.is_empty() || !event.declares {
                    end = event.index;
                    break;
                }
                block_end_of(*enclosing.last().unwrap())
            }
        };
        shadowed.push((event.index, shadow_end));
        shadowed_until = shadowed_until.max(shadow_end);
    }
    if shadowed.is_empty() {
        return slice(region, 0, end);
    }
    let mut chars = slice(region, 0, end);
    for &(from, to) in &shadowed {
        let mut i = from;
        while i < to.min(end) {
            if chars[i as usize] != cu('\n') {
                chars[i as usize] = cu(' ');
            }
            i += 1;
        }
    }
    chars
}

pub fn declares_parameter(params: &[u16], variable: &[u16]) -> bool {
    let name = Re::new(&cat(&[w!(r"(?<![\w$])"), variable, w!(r"\??$")]), "");
    split(params, w!(",")).iter().any(|part| {
        let a = replace(part, &mut re!(r"=[\s\S]*$"), w!(""));
        let b = replace(&a, &mut re!(r":[\s\S]*$"), w!(""));
        name.is_match(trim(&b))
    })
}

pub fn expression_end(text: &[u16], from: i64) -> i64 {
    let mut depth = 0;
    let mut i = from.max(0);
    while i < len(text) {
        let c = ch(text, i);
        if one_of("([{", c) {
            depth += 1;
        } else if one_of(")]}", c) {
            if depth == 0 {
                return i;
            }
            depth -= 1;
        } else if depth == 0 && (c == Some(cu(',')) || c == Some(cu(';')) || (c == Some(cu('\n')) && !continues_line(text, i))) {
            return i;
        }
        i += 1;
    }
    len(text)
}

pub fn continues_line(text: &[u16], newline: i64) -> bool {
    let before = trim_end(sub(text, 0.max(newline - 80), newline));
    if re!(r"(?:&&|\|\||\?\?|[?:+\-*\/%=])$").is_match(before) {
        return true;
    }
    re!(r"^\s*(?:[?:.]|&&|\|\||[+\-*\/%]\s)").is_match(sub(text, newline + 1, newline + 80))
}

pub fn color_sign() -> Re {
    re!(
        r"#[0-9a-fA-F]{3,8}\b|0x[0-9a-fA-F]{6,8}\b|\b(?:rgba?|hsla?|oklch|oklab)\(|\bColors?\.\w|\.(?:purple|indigo|pink|blue|red|green|orange|yellow|white|black|gray|grey)\b"
    )
}

const UNSIGNED_MINUS_ONE: i64 = 4294967295;

pub fn gradient_scope(text: &[u16], start: i64, name: &[u16]) -> S {
    if starts_with(name, w!("<")) || is(text, start - 1, '<') {
        let end = tag_end(text, start, None);
        if end == -1 {
            let eol = index_of_from(text, w!("\n"), start);
            return slice(text, start, if eol < 0 { UNSIGNED_MINUS_ONE } else { eol });
        }
        let mut scope = slice(text, start, end + 1);
        if !is(text, end - 1, '/') {
            let bare = replace(name, &mut re!(r"^<"), w!(""));
            let close = index_of_from(text, &cat(&[w!("</"), &bare]), end);
            let body = sub(text, end + 1, if close == -1 { len(text) } else { close });
            for stop in matches(&re!(r"<stop\b", "i"), body) {
                let stop_end = tag_end(body, stop.idx(), None);
                scope.extend_from_slice(sub(body, stop.idx(), if stop_end == -1 { len(body) } else { stop_end + 1 }));
            }
        }
        return scope;
    }
    let lead = re!(r"^\s*").exec(sub_from(text, start + len(name))).map_or(0, |m| m.len() as i64);
    let paren = start + len(name) + lead;
    if !is(text, paren, '(') {
        return S::new();
    }
    let end = close_of(text, paren);
    let mut scope = slice(text, start, end);
    if color_sign().is_match(sub_from(&scope, len(name))) {
        return scope;
    }
    if let Some(apply) = re!(r"^\s*\.apply\s*\{").exec(sub_from(text, end)) {
        let to = close_of(text, end + apply.len() as i64 - 1);
        scope.extend_from_slice(sub(text, end, to));
    }
    let assigned = re!(r"([A-Za-z_$][\w$]*)\s*(?::\s*[\w$.]+[?!]?\s*)?=\s*(?:new\s+)?[\w$.]*$").exec(sub(text, 0.max(start - 200), start));
    if let Some(assigned) = assigned {
        let variable = replace_all_str(assigned.g(1).unwrap_or_default(), w!("$"), w!("\\$"));
        let region = binding_region(sub_from(text, end), &variable);
        let recv = w!(r"(?<![\w$.])(?:(?:self|this)\.)?");
        let calls = Re::new(
            &cat(&[
                recv,
                &variable,
                w!(r"\.(?:addColorStop|setColors)\s*\(|"),
                recv,
                &variable,
                w!(r"\.colors\s*=(?!=)"),
            ]),
            "",
        );
        for call in matches(&calls, &region) {
            let after = call.idx() + call.len() as i64;
            let tail = if ends_with(call.s(), w!("(")) {
                close_of(&region, after - 1)
            } else {
                let lead = re!(r"^\s*(?:new\s+)?[\w$.]*\s*")
                    .exec(sub_from(&region, after))
                    .map_or(0, |m| m.len() as i64);
                let at = after + lead;
                if one_of("([{", ch(&region, at)) {
                    close_of(&region, at)
                } else {
                    let eol = index_of_from(&region, w!("\n"), call.idx());
                    if eol < 0 { UNSIGNED_MINUS_ONE } else { eol }
                }
            };
            scope.extend_from_slice(sub(&region, call.idx(), tail));
        }
    }
    scope
}

pub fn mac_only_swift(code: &[u16]) -> bool {
    let imports = re!(
        r"^[ \t]*(?:@\w+[ \t]+)*(?:(?:public|package|internal|fileprivate|private)[ \t]+)?import[ \t]+(?:(?:class|struct|enum|protocol|typealias|func|var|let)[ \t]+)?(\w+)"
    );
    let mut depth = 0;
    let mut app_kit = false;
    for line in split(code, w!("\n")) {
        if re!(r"^[ \t]*#if\b").is_match(&line) {
            depth += 1;
        } else if re!(r"^[ \t]*#endif\b").is_match(&line) {
            depth = 0.max(depth - 1);
        }
        let Some(m) = imports.find(&line) else {
            continue;
        };
        let module = m.g(1).unwrap_or_default();
        if eq(module, "UIKit") {
            return false;
        }
        if depth == 0 && (eq(module, "AppKit") || eq(module, "Cocoa")) {
            app_kit = true;
        }
    }
    app_kit
}

pub fn match_open_backward(code: &[u16], close_idx: i64, open_ch: char, close_ch: char) -> i64 {
    let mut depth = 0;
    let mut i = close_idx;
    while i >= 0 {
        let c = ch(code, i);
        if c == Some(cu('"')) {
            i -= 1;
            while i >= 0 {
                if is(code, i, '"') {
                    let mut slashes = 0;
                    while i - 1 - slashes >= 0 && is(code, i - 1 - slashes, '\\') {
                        slashes += 1;
                    }
                    if slashes % 2 == 0 {
                        break;
                    }
                }
                i -= 1;
            }
            i -= 1;
            continue;
        }
        if c.is_some() && c == Some(cu(close_ch)) {
            depth += 1;
        } else if c.is_some() && c == Some(cu(open_ch)) {
            depth -= 1;
            if depth == 0 {
                return i;
            }
        }
        i -= 1;
    }
    -1
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn motion_loops_cases() {
        for (code, file, want) in [
            (
                "<motion.div animate={{ scale: [1, 1.1, 1] }} transition={{ repeat: Infinity }} />",
                "",
                &[0i64] as &[i64],
            ),
            (
                "<motion.div animate={{ opacity: [0, 1] }} transition={{ repeat: Infinity }} className=\"bg-gray-200\" />",
                "",
                &[] as &[i64],
            ),
            (
                "<motion.span animate={{ y: [0, -4] }} transition={{ repeat: Infinity }}>😀</motion.span>",
                "src/Skeleton.tsx",
                &[] as &[i64],
            ),
            (
                "<motion.span animate={{ y: [0, -4] }} transition={{ repeat: Infinity }}>İ</motion.span>",
                "src/skeleton.tsx",
                &[] as &[i64],
            ),
            (
                "<motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity }} />",
                "",
                &[] as &[i64],
            ),
            (
                "<motion.div role=\"status\" animate={{ scale: [1, 2] }} transition={{ repeat: Infinity }}",
                "",
                &[] as &[i64],
            ),
            (
                "<motion.div animate={{ scale: [1, 2] }} transition={{ repeat: 2 }} /><motion.p animate={{ opacity: [1, 0] }} transition={{repeat:Infinity}}/>",
                "a\\skeleton.v2.js",
                &[] as &[i64],
            ),
            (
                "<motion.div aria-busy={ true } animate={{ scale: [1, 2] }} transition={{ repeat: Infinity }} />",
                "",
                &[] as &[i64],
            ),
        ] {
            assert_eq!(motion_loops(&s(code), &s(file)), want, "{code:?}");
        }
    }

    #[test]
    fn owner_tag_cases() {
        for (code, index, raw, want) in [
            (
                "<div className=\"h-4 animate-pulse bg-muted\" />",
                15,
                false,
                Some("<div className=\"h-4 animate-pulse bg-muted\" />"),
            ),
            (
                "<Skeleton className=\"h-4\" icon={<Icon data-slot=\"skeleton\" />} />",
                10,
                false,
                Some("<Skeleton className=\"h-4\" icon={                             } />"),
            ),
            (
                "<div data-slot={\"skeleton\"} className={cn(\"x\", y)} title=\"a\"><p>hi</p></div>",
                30,
                false,
                Some("<div data-slot={\"skeleton\"} className={cn(\"x\", y)} title=\"a\">"),
            ),
            (
                "<div data-slot={\"skeleton\"} className={cn(\"x\", y)} title=\"a\"><p>hi</p></div>",
                30,
                true,
                Some("<div data-slot={\"skeleton\"} className={cn(\"x\", y)} title=\"a\">"),
            ),
            (
                "n <skeletonCount ? <span className=\"animate-pulse\" /> : null",
                30,
                false,
                Some("<span className=\"animate-pulse\" />"),
            ),
            ("<a>x</a> \"animate-pulse\"", 12, false, None),
            (
                "<b title=\"😀İ\" className=\"animate-pulse\">",
                25,
                false,
                Some("<b title=\"😀İ\" className=\"animate-pulse\">"),
            ),
            ("<Card>\r\n  <div className=\"x\">", 22, false, Some("<div className=\"x\">")),
            ("plain text no tags", 5, false, None),
            ("<", 0, false, None),
        ] {
            assert_eq!(owner_tag(&s(code), index, raw), want.map(s), "{code:?}");
        }
    }

    #[test]
    fn is_skeleton_pulse_cases() {
        for (code, file, use_call, want) in [
            ("<div className=\"h-4 animate-pulse bg-muted\" />", "", false, true),
            ("<div className=\"h-4 animate-pulse hover:animate-ping\" />", "", false, false),
            (
                "<div className=\"animate-[pulse_2s_infinite,bounce_1s_infinite]\" />",
                "",
                false,
                false,
            ),
            (
                "<div className=\"animate-[pulse_cubic-bezier(0,0,0.2,1)_infinite] bg-slate-200\" />",
                "",
                false,
                true,
            ),
            ("cn(\"h-4 animate-pulse\", \"bg-muted\")", "", true, true),
            ("cn(\"bg-gray-300\", \"animate-pulse bg-green-500\")", "", true, false),
            ("cn(\"bg-muted\", { badge: <span className=\"animate-pulse\" /> })", "", true, false),
            ("<span className=\"animate-pulse\" />", "ui/skeleton.tsx", false, true),
            ("<SkeletonBar className=\"animate-pulse\" />", "", false, true),
            ("<div role=\"status\"><div className=\"animate-pulse\" /></div>", "", false, false),
            ("<div aria-busy='true' className=\"animate-pulse\" />", "", false, true),
            ("<div data-slot=\"skeleton\" className=\"animate-pulse\" />", "", false, true),
            (
                "<div className={page === \"skeleton\" ? \"animate-pulse\" : \"\"} />",
                "",
                false,
                false,
            ),
            ("<div className={loading ? \"skeleton animate-pulse\" : \"\"} />", "", false, true),
            ("<div className=\"animate-pulse 😀 İ\" />", "", false, false),
            ("\"animate-pulse\"", "", false, false),
        ] {
            let code = s(code);
            let mut re = re!(r#""[^"]*animate-[^"]*"|'[^']*animate-[^']*'"#, "g");
            let m = re.exec(&code).unwrap();
            let scopes = tailwind_call_scopes(&code);
            let call = if use_call {
                call_holding(&scopes, m.idx(), &mut CallState::default())
            } else {
                None
            };
            assert_eq!(is_skeleton_pulse(&code, &m, &s(file), call), want, "{}", lossy(&code));
        }
    }

    #[test]
    fn skeleton_call_args_cases() {
        for (code, starts, nested, neutral) in [
            (
                "cn(\"h-4 animate-pulse\", \"bg-muted\")",
                &[3i64, 23i64] as &[i64],
                &[f64::INFINITY, f64::INFINITY] as &[f64],
                true,
            ),
            (
                "cn(\"a\", { b: <i/> }, 'bg-zinc-200', `x ${y}`)",
                &[3i64, 7i64, 20i64, 35i64] as &[i64],
                &[f64::INFINITY, 8.0, f64::INFINITY, f64::INFINITY] as &[f64],
                true,
            ),
            (
                "clsx(active && \"bg-muted\", \"p-2\"",
                &[5i64, 26i64] as &[i64],
                &[f64::INFINITY, f64::INFINITY] as &[f64],
                false,
            ),
            (
                "cn(\n  \"bg-primary/10\",\r\n  [a, b]\n)",
                &[3i64, 22i64] as &[i64],
                &[f64::INFINITY, 26.0] as &[f64],
                true,
            ),
        ] {
            let code = s(code);
            let scopes = tailwind_call_scopes(&code);
            let r = skeleton_call_args(&code, &scopes[0]);
            assert_eq!(
                (r.starts.as_slice(), r.nested.as_slice(), r.neutral),
                (starts, nested, neutral),
                "{}",
                lossy(&code)
            );
            assert!(std::ptr::eq(r, skeleton_call_args(&code, &scopes[0])));
        }
    }

    #[test]
    fn table_header_lookup_cases() {
        for (code, tag, idx, want) in [
            (
                "<table><thead><tr><TableCell>a</TableCell></tr></thead><tbody><TableCell>b</TableCell></tbody></table>",
                None,
                &[0i64, 20i64, 60i64, 80i64, 200i64] as &[i64],
                &[false, true, false, false, false] as &[bool],
            ),
            (
                "<TableHeader><TableHead/></TableHeader><TableHeaderCell><TableCell/>",
                None,
                &[5i64, 30i64, 45i64, 60i64] as &[i64],
                &[true, false, false, false] as &[bool],
            ),
            (
                "<Th><X/></Th><X/>😀",
                Some("Th"),
                &[3i64, 6i64, 15i64, 18i64] as &[i64],
                &[true, true, false, false] as &[bool],
            ),
        ] {
            let code = s(code);
            let tag = tag.map(s);
            let mut l = table_header_lookup(&code, tag.as_deref());
            let got: Vec<bool> = idx.iter().map(|&i| l.check(i)).collect();
            assert_eq!(got, want, "{}", lossy(&code));
        }
    }

    #[test]
    fn decorative_animation_name_cases() {
        for (value, want) in [
            (" 'pulse' ", Some("pulse")),
            ("\"glow-x\"", Some("glow-x")),
            ("spin", None),
            ("my_breathe_2", Some("my_breathe_2")),
            ("PULSE", Some("PULSE")),
            ("'unbalanced", None),
            ("\"a\"'", None),
            ("pulsar", None),
            ("ping", Some("ping")),
            ("", None),
            ("Kping", None),
            ("İ-bounce", Some("İ-bounce")),
        ] {
            assert_eq!(decorative_animation_name(&s(value)), want.map(s), "{value:?}");
        }
    }

    #[test]
    fn animation_shorthand_cases() {
        for (value, want) in [
            ("pulse 2s infinite", &[(Some("pulse"), true)] as &[(Option<&str>, bool)]),
            (
                "fade 1s, bounce 1s INFINITE",
                &[(None, false), (Some("bounce"), true)] as &[(Option<&str>, bool)],
            ),
            ("var(--animate-ping)", &[(Some("ping"), true)] as &[(Option<&str>, bool)]),
            ("VaR( --animate-bounce , x)", &[(Some("bounce"), true)] as &[(Option<&str>, bool)]),
            ("var(--animate-PING)", &[(None, false)] as &[(Option<&str>, bool)]),
            ("2s ease infinite spin", &[(None, true)] as &[(Option<&str>, bool)]),
            ("'glow' 1s", &[(Some("glow"), false)] as &[(Option<&str>, bool)]),
            ("", &[(None, false)] as &[(Option<&str>, bool)]),
            (
                "cubic-bezier(0,0,.2,1) ping, x",
                &[(Some("ping"), false), (None, false)] as &[(Option<&str>, bool)],
            ),
        ] {
            let got: Vec<(Option<S>, bool)> = animation_shorthand(&s(value)).into_iter().map(|i| (i.name, i.infinite)).collect();
            let want: Vec<(Option<S>, bool)> = want.iter().map(|&(n, b)| (n.map(s), b)).collect();
            assert_eq!(got, want, "{value:?}");
        }
    }

    #[test]
    fn is_loading_css_selector_cases() {
        for (sel, want) in [
            (".spinner", true),
            (".loader, .loading-dots", true),
            (".card", false),
            (".skeleton", true),
            (".spinner, .card", false),
            ("", false),
            (" , ", false),
            (".SHIMMER", true),
            (".spinning", true),
            ("x-spin", true),
        ] {
            assert_eq!(is_loading_css_selector(&s(sel)), want, "{sel:?}");
        }
    }

    #[test]
    fn css_animation_names_cases() {
        for (body, want) in [
            ("animation: spin 1s linear infinite;", &["spin"] as &[&str]),
            (
                "animation-name: \"pulse\", 'glow', none; animation: none",
                &["pulse", "glow"] as &[&str],
            ),
            (
                "animation: 2s ease-in-out infinite alternate both breathe !important",
                &["breathe"] as &[&str],
            ),
            (
                "/* animation: x */ animation: 300ms steps(4) cubic-bezier(0,1,0,1) dots",
                &["dots"] as &[&str],
            ),
            ("ANIMATION-NAME: Ping!important", &["Ping"] as &[&str]),
            ("animation: -1.5s 'quoted' 2s", &["quoted"] as &[&str]),
            ("animation: a 1s, b 2s;animation-name:c", &["a", "b", "c"] as &[&str]),
            ("color: red", &[] as &[&str]),
            ("animation: İcon 1s", &["İcon"] as &[&str]),
        ] {
            assert_eq!(
                css_animation_names(&s(body)),
                want.iter().map(|w| s(w)).collect::<Vec<_>>(),
                "{body:?}"
            );
        }
    }

    #[test]
    fn has_decorative_loop_cases() {
        for (sel, body, want) in [
            (".dot", "animation: pulse 2s infinite", true),
            (".spinner", "animation: pulse 2s infinite", false),
            (
                ".dot",
                "animation: pulse 2s infinite !important; animation-iteration-count: 1",
                true,
            ),
            (
                ".dot",
                "animation-iteration-count: 1 !important; animation: pulse 2s infinite",
                false,
            ),
            (".dot", "animation-name: fade, glow; animation-iteration-count: infinite", true),
            (".dot", "animation-name: glow-loading; animation-iteration-count: infinite", false),
            (".dot", "animation: var(--animate-bounce)", true),
            (".dot", "animation-name: ping; animation-iteration-count: 3, infinite", false),
            (".dot", "/* animation: pulse 1s infinite */ color: red", false),
            (".dot", "animation: fade 1s infinite, pulse 1s", false),
        ] {
            assert_eq!(has_decorative_loop(&s(sel), &s(body)), want, "{body:?}");
        }
    }

    #[test]
    fn longhand_animation_plays_cases() {
        for (code, at, want) in [
            (".a { animation-name: spin; animation-duration: 1s; }", 5, true),
            (".a { animation-name: spin; animation-duration: 0s; }", 5, false),
            (".a { animation-name: none; animation-duration: 1s; }", 5, false),
            (".a { animation-name: x, y; animation-duration: 0s, 200ms }", 5, true),
            (".a { animation-name: x; animation-duration: 2 }", 5, false),
            (".a { animation-name: x; animation-duration: 0 }", 5, false),
            ("<div style=\"animation-name: pulse; animation-duration: .5s\">", 15, true),
            (
                ".a { @media (x) { b: c } animation-name: 'q'; animation-duration: 1S !important; }",
                5,
                true,
            ),
            (".a { animation-name: x; /* animation-duration: 1s */ }", 5, false),
            ("animation-name: x; animation-duration: 1s", 3, true),
        ] {
            assert_eq!(longhand_animation_plays(&s(code), at), want, "{code:?}");
        }
    }

    #[test]
    fn loading_css_motion_cases() {
        for (code, stack, keyframes, animations) in [
            (
                ".spinner { animation: spin 1s linear infinite; }\n.card { animation: pulse 2s infinite }\n@keyframes spin { to { transform: rotate(1turn) } }",
                "css",
                &["spin"] as &[&str],
                &[11i64] as &[i64],
            ),
            (
                "<style>.loader{-webkit-animation: dots 300ms infinite; animation-name: dots}</style>",
                "web",
                &["dots"] as &[&str],
                &[23i64, 55i64] as &[i64],
            ),
            (
                ".skeleton { animation: var(--animate-pulse); } .spinner{animation:var(--animate-spin)}",
                "css",
                &["var(--animate-pulse)", "var(--animate-spin)"] as &[&str],
                &[12i64] as &[i64],
            ),
        ] {
            let r = loading_css_motion(&s(code), stack);
            let mut k: Vec<S> = r.keyframes.into_iter().collect();
            k.sort();
            let mut a: Vec<i64> = r.animations.into_iter().collect();
            a.sort();
            assert_eq!(k, keyframes.iter().map(|w| s(w)).collect::<Vec<_>>(), "{code:?}");
            assert_eq!(a, animations, "{code:?}");
        }
    }

    #[test]
    fn text_brushes_cases() {
        for (code, idx, want) in [
            (
                "Text(style = TextStyle(brush = b), x = SpanStyle (brush = c)) foo(brush = d) x.copy(brush = e)",
                &[0i64, 25i64, 50i64, 70i64, 90i64, 200i64] as &[i64],
                &[false, true, true, false, true, false] as &[bool],
            ),
            ("TextStyle(\r\n  brush = g)😀", &[11i64, 14i64] as &[i64], &[true, true] as &[bool]),
            ("MyTextStyle(brush)", &[12i64] as &[i64], &[false] as &[bool]),
        ] {
            let code = s(code);
            let mut t = text_brushes(&code);
            let got: Vec<bool> = idx.iter().map(|&i| t.check(i)).collect();
            assert_eq!(got, want, "{}", lossy(&code));
        }
    }

    #[test]
    fn has_gradient_binding_at_cases() {
        for (code, var, index, want) in [
            (
                "val g = Brush.linearGradient(listOf(a, b))\nText(style = TextStyle(brush = g))",
                "g",
                60,
                false,
            ),
            (
                "val g = remember { Brush.verticalGradient(c) }\nBox(Modifier.background(g))",
                "g",
                70,
                false,
            ),
            (
                "val g: Brush = Brush.radialGradient(x)\nfun f(g: Int) { use(g) }\nuse(g)",
                "g",
                55,
                false,
            ),
            (
                "val g: Brush = Brush.radialGradient(x)\nfun f(g: Int) { use(g) }\nuse(g)",
                "g",
                70,
                false,
            ),
            ("val g = Brush.linearGradient(x)\ng = other\nuse(g)", "g", 40, false),
            ("use(g) val g = Brush.linearGradient(x)", "g", 4, false),
        ] {
            assert_eq!(has_gradient_binding_at(&s(code), &s(var), index), want, "{code:?}");
        }
    }

    #[test]
    fn inside_log_call_cases() {
        for (code, stack, idx, want) in [
            (
                "console.log(\"Hello there\", foo(\"x\")); show(\"Welcome\")",
                "js",
                &[14i64, 32i64, 45i64] as &[i64],
                &[true, true, false] as &[bool],
            ),
            (
                "throw new Error(`Could not ${load(\"x\")}`)\nalert(\"Saved\")",
                "js",
                &[20i64, 50i64] as &[i64],
                &[true, false] as &[bool],
            ),
            (
                "os_log(.error, \"Failed: %@\", msg)\nText(\"Hi\")",
                "swift",
                &[18i64, 40i64] as &[i64],
                &[true, false] as &[bool],
            ),
            (
                "error(\"Bad state\")\nText(text = \"Hello\")",
                "kotlin",
                &[10i64, 30i64] as &[i64],
                &[true, false] as &[bool],
            ),
            (
                "developer.log(r'x\\'), Text(\"A\")\nlog(\"y\")",
                "dart",
                &[18i64, 26i64, 38i64] as &[i64],
                &[true, true, true] as &[bool],
            ),
            (
                "print(\"\"\"\nmulti (\n\"\"\") ; Text(\"x\")",
                "swift",
                &[12i64, 28i64] as &[i64],
                &[true, false] as &[bool],
            ),
            (
                "let s = #\"raw \"( \"#; fatalError(#\"boom\"#)",
                "swift",
                &[8i64, 35i64] as &[i64],
                &[false, true] as &[bool],
            ),
            (
                "Log.d(TAG, \"a/b\" / 2, /re(x/.test(y), \"İ😀\")",
                "js",
                &[12i64, 30i64, 44i64] as &[i64],
                &[true, true, false] as &[bool],
            ),
            (
                "Timber.e(\"x\")\r\nToast(\"y\")",
                "kotlin",
                &[10i64, 20i64] as &[i64],
                &[true, false] as &[bool],
            ),
            (
                "console.log(\"a\", (",
                "js",
                &[17i64, 18i64, 100i64] as &[i64],
                &[true, true, true] as &[bool],
            ),
            (
                "console.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nconsole.log(\"a\")\nshow(\"z\")",
                "js",
                &[5i64, 300i64, 520i64, 300i64] as &[i64],
                &[false, false, false, false] as &[bool],
            ),
            ("NSLog(@\"don't\" , x)", "swift", &[10i64] as &[i64], &[true] as &[bool]),
        ] {
            let code = s(code);
            let got: Vec<bool> = idx.iter().map(|&i| inside_log_call(&code, i, stack)).collect();
            assert_eq!(got, want, "{}", lossy(&code));
            let fresh: Vec<bool> = idx
                .iter()
                .map(|&i| {
                    LOG_CALL_SCAN.with(|c| *c.borrow_mut() = None);
                    inside_log_call(&code, i, stack)
                })
                .collect();
            assert_eq!(fresh, want, "{}", lossy(&code));
        }
    }

    #[test]
    fn cached_line_start_cases() {
        for (code, index, want) in [
            ("ab\ncd\nef", 4, 3),
            ("ab\ncd\nef", 0, 0),
            ("ab\ncd\nef", 99, 6),
            ("", 0, 0),
            ("\n", -1, 1),
        ] {
            assert_eq!(cached_line_start(&s(code), index, None), want, "{code:?}");
        }
    }

    #[test]
    fn cached_line_start_prev_cases() {
        for (code, index, want) in [
            ("aaa\nbbbbbb\nccc", 8, 4),
            ("aaa\nbbbbbb\nccc", 12, 11),
            ("aaa\nbbbbbb\nccc", 3, 4),
            ("other", 3, 0),
        ] {
            let prev = LogCallScan {
                code: s("aaa\nbbbbbb\nccc"),
                epoch: None,
                stack: "js".into(),
                start: 0,
                pos: 5,
                open: vec![],
                quote: None,
                escapes: true,
                index: 5,
                line_start: 4,
            };
            assert_eq!(cached_line_start(&s(code), index, Some(&prev)), want, "{code:?}");
        }
    }

    #[test]
    fn inside_code_sample_cases() {
        for (code, index, want) in [
            ("<code>Hello</code> Welcome", 8, true),
            ("<code>Hello</code> Welcome", 20, false),
            ("<pre class=x><CODE>a", 20, true),
            ("<preview>a</preview>", 12, false),
            ("<pre>\n<code>a</code>\nb", 21, true),
            ("<codeblock-header>x", 18, false),
            ("<code\r\n>😀", 9, true),
        ] {
            assert_eq!(inside_code_sample(&s(code), index), want, "{code:?}");
        }
    }

    #[test]
    fn swift_modifier_chain_cases() {
        for (text, pos, mods, end) in [
            (
                "Rectangle()\n  .fill(Color.red)\n  .frame(width: 10) { inner() }\n  .padding()\nText(\"x\")",
                11,
                &[("fill", "(Color.red)"), ("frame", "(width: 10) { inner() }"), ("padding", "()")] as &[(&str, &str)],
                75,
            ),
            ("Circle().fill(.blue", 8, &[] as &[(&str, &str)], 8),
            (
                "x.a().b(\")\").c { [ } ] }",
                1,
                &[("a", "()"), ("b", "(\")\")"), ("c", " { [ }")] as &[(&str, &str)],
                20,
            ),
            (".a(😀).b()", 0, &[("a", "(😀)"), ("b", "()")] as &[(&str, &str)], 10),
            ("Text(\"x\")", 9, &[] as &[(&str, &str)], 9),
            ("no", -1, &[] as &[(&str, &str)], 0),
        ] {
            let r = swift_modifier_chain(&s(text), pos);
            let got: Vec<(S, S)> = r.mods.into_iter().map(|m| (m.name, m.arg)).collect();
            let want: Vec<(S, S)> = mods.iter().map(|&(a, b)| (s(a), s(b))).collect();
            assert_eq!((got, r.end), (want, end), "{text:?}");
        }
    }

    #[test]
    fn modifier_arg_end_cases() {
        for (text, from, want) in [
            ("(a) { b }", 0, 9),
            (" \t(a)\n{ b }", 0, 5),
            ("{ x", 0, -1),
            ("x", 0, 0),
            ("(a", 0, -1),
        ] {
            assert_eq!(modifier_arg_end(&s(text), from), want, "{text:?}");
        }
    }

    #[test]
    fn flatten_nested_cases() {
        for (text, want) in [
            ("a(b, [c]) d {e: 'f)'} g", "a(      ) d {       } g"),
            ("x(\"(\" , `a\nb` ) y", "x(            ) y"),
            ("don't (stop) here", "don't (    ) here"),
            ("a(b]c) d", "a(   ) d"),
            ("(😀İ)\r\n{x}", "(   )\r\n{ }"),
            ("))((", "))(("),
            ("a('\\'' , \")\") b", "a(          ) b"),
        ] {
            assert_eq!(lossy(&flatten_nested(&s(text))), want, "{text:?}");
        }
    }

    #[test]
    fn close_index_cases() {
        for (text, open, regexes, want) in [
            ("f(a, (b), \")\") x", 1, false, 14),
            ("{ a: '}', b: `}\n` }", 0, false, 19),
            ("[1, [2], 3", 0, false, -1),
            ("(a / b) / c)", 0, true, 7),
            ("(x = /\\)/.test(y))", 0, true, 18),
            ("(x = /\\)/.test(y))", 0, false, 8),
            ("abc", 1, false, -1),
            ("abc", -1, false, -1),
            ("(it's)", 0, false, 6),
            ("(\"a\\\")\")", 0, false, 8),
            ("(😀)", 0, false, 4),
            ("(", 5, false, -1),
        ] {
            assert_eq!(close_index(&s(text), open, regexes), want, "{text:?}");
        }
    }

    #[test]
    fn close_of_cases() {
        for (text, open, want) in [
            ("f(a, (b), \")\") x", 1, 14),
            ("{ a: '}', b: `}\n` }", 0, 19),
            ("[1, [2], 3", 0, 10),
            ("(a / b) / c)", 0, 7),
            ("(x = /\\)/.test(y))", 0, 8),
            ("(x = /\\)/.test(y))", 0, 8),
            ("abc", 1, 3),
            ("abc", -1, 3),
            ("(it's)", 0, 6),
            ("(\"a\\\")\")", 0, 8),
            ("(😀)", 0, 4),
            ("(", 5, 1),
        ] {
            assert_eq!(close_of(&s(text), open), want, "{text:?}");
        }
    }

    #[test]
    fn handler_body_cases() {
        for (code, name, want) in [
            ("function onTap(e) { if (x) { go() } }\nrest", "onTap", "{ if (x) { go() } }"),
            ("const onTap = (e) => go(e); next()", "onTap", "go(e)"),
            ("const onTap = (e) => {\n  a()\n}", "onTap", "{\n  a()\n}"),
            ("let $save = () => save()\nx", "$save", "save()"),
            ("var a = 1", "b", ""),
            ("function* gen() { yield 1 }", "gen", "{ yield 1 }"),
            ("const f = 5;", "f", ""),
            ("obj.onTap = () => x", "onTap", ""),
            ("function f() { return /}/.test(x) }", "f", "{ return /}/.test(x) }"),
            ("const f = async (e) => { a() }", "f", "{ a() }"),
        ] {
            assert_eq!(lossy(&handler_body(&s(code), &s(name))), want, "{code:?}");
        }
    }

    #[test]
    fn inside_supports_condition_cases() {
        for (code, index, want) in [
            ("@supports (display: grid) { .a{} }", 15, true),
            ("@SUPPORTS not (x: \"{\") {", 20, true),
            ("@supports-x (a)", 12, false),
            ("<p>Use @supports</p> (x)", 22, false),
            ("@supports (a) { b } (c)", 21, false),
            ("İİ@supports (x)", 14, false),
            ("no", 1, false),
        ] {
            assert_eq!(inside_supports_condition(&s(code), index), want, "{code:?}");
        }
    }

    #[test]
    fn object_keys_cases() {
        for (code, open, want) in [
            (
                "{ a: 1, 'b': [2, 3], \"c\": { d: 4 }, `e`: f(g, h), ...rest, i }",
                0,
                &["a", "b", "c", "e"] as &[&str],
            ),
            ("x = {\r\n  İ: 1,\n  😀k: 2 }", 4, &["İ", "😀k"] as &[&str]),
            ("{ a: 1", 0, &["a"] as &[&str]),
        ] {
            assert_eq!(
                object_keys(&s(code), open),
                want.iter().map(|w| s(w)).collect::<Vec<_>>(),
                "{code:?}"
            );
        }
    }

    #[test]
    fn expression_items_cases() {
        for (code, from, to, sep, want) in [
            (
                "f(a, (b, c), 'd,e', [f, g], {h, i})",
                2,
                34,
                None,
                &["a", " (b, c)", " 'd,e'", " [f, g]", " {h, i}"] as &[&str],
            ),
            ("a > b + c ~ d", 0, 13, Some(("[\\s>+~]+", "y")), &["a", "b", "c", "d"] as &[&str]),
            (
                "if a {x} else if b {y} else {z}",
                0,
                31,
                Some(("(?<![\\w$.])else(?![\\w$])", "y")),
                &["if a {x} ", " if b {y} ", " {z}"] as &[&str],
            ),
            ("a, (b, c", 0, 8, None, &["a"] as &[&str]),
            ("a, b", 0, 4, Some((";", "g")), &["a, b"] as &[&str]),
            (
                "x, \"a,b\", `c,${d}`, 😀",
                0,
                22,
                None,
                &["x", " \"a,b\"", " `c,${d}`", " 😀"] as &[&str],
            ),
            ("(a, b), c", 1, 3, None, &["a"] as &[&str]),
        ] {
            let sep = sep.map(|(src, flags)| Re::new(&s(src), flags));
            assert_eq!(
                expression_items(&s(code), from, to, sep.as_ref()),
                want.iter().map(|w| s(w)).collect::<Vec<_>>(),
                "{code:?}"
            );
        }
    }

    #[test]
    fn named_call_argument_cases() {
        for (code, from, to, name, want) in [
            (
                "Container(color: c, width: 120, child: x)",
                10,
                40,
                Some(("\\s*width\\s*:\\s*", "y")),
                "120",
            ),
            ("Icon(size: 3, Icons.star, color: red)", 5, 36, None, " Icons.star"),
            ("f(  , a: 1)", 2, 10, None, ""),
            ("Text(text = \"Hi\")", 5, 16, Some(("\\s*text\\s*=\\s*", "y")), "\"Hi\""),
            ("X(a: 1)", 2, 6, Some(("width", "")), ""),
            ("X(a: 1)", 2, 6, Some(("z", "y")), ""),
        ] {
            let name = name.map(|(src, flags)| Re::new(&s(src), flags));
            assert_eq!(lossy(&named_call_argument(&s(code), from, to, name.as_ref())), want, "{code:?}");
        }
    }

    #[test]
    fn font_size_divided_by_scale_cases() {
        for (code, stack, want) in [
            ("const s = { fontSize: 16 / PixelRatio.getFontScale() }", "js", &[12i64] as &[i64]),
            (
                "const s = { 'fontSize': Math.min(16, 20) / (fontScale), b: 1 }",
                "js",
                &[12i64] as &[i64],
            ),
            ("const s = { fontSize: 16, lineHeight: 20 / fontScale }", "js", &[] as &[i64]),
            ("// fontSize: 16 / fontScale\nconst s = { a: 1 }", "js", &[] as &[i64]),
            ("const s = \"fontSize: 16 / fontScale\"", "js", &[] as &[i64]),
            ("const s = { fontSize: (16 /\n  Dims.fontScale) }", "js", &[12i64] as &[i64]),
            ("const s = { fontSize: x /= fontScale }", "js", &[] as &[i64]),
            ("const s = { fontSize: '16/' + fontScale }", "js", &[] as &[i64]),
            ("const s = { \"fontSize\": 14 / scale.fontScale, 😀: 1 }", "js", &[12i64] as &[i64]),
        ] {
            assert_eq!(font_size_divided_by_scale(&s(code), stack), want, "{code:?}");
        }
    }

    #[test]
    fn font_size_value_divided_cases() {
        for (text, from, want) in [
            (": 16 / fontScale", 1, true),
            (": { a } / fontScale", 1, false),
            (": [a, b / fontScale]", 1, true),
            (": a, b / fontScale", 1, false),
            (": a /= fontScale", 1, false),
            (": a / ( ( PixelRatio.getFontScale())", 1, true),
        ] {
            let mut r = re!(
                r"(?:PixelRatio\s*\.\s*getFontScale\s*\(\s*\)|(?:[\w$]+\s*\.\s*)?fontScale(?![\w$]))",
                "y"
            );
            assert_eq!(font_size_value_divided(&s(text), from, &mut r), want, "{text:?}");
        }
    }

    #[test]
    fn enclosing_dart_width_cases() {
        for (dart, index, want, spent) in [
            ("Container(width: 120, decoration: BoxDecoration(color: c))", 40, Some(120.0), 49),
            ("Container(width: w, child: BoxDecoration())", 30, None, 34),
            ("SizedBox(height: 2, child: Container(decoration: BoxDecoration()))", 50, None, 87),
            ("Done(width: 3) BoxDecoration()", 18, None, 10),
            ("Container(width: 1.5, x: Foo(", 27, Some(1.5), 20),
            ("Container(\r\n  width: 64.0,\n  child: Card(😀))", 40, Some(64.0), 36),
        ] {
            let budget = Budget::new();
            assert_eq!(enclosing_dart_width(&s(dart), index, &budget), want, "{dart:?}");
            assert_eq!(budget.get(), spent, "{dart:?}");
        }
    }

    #[test]
    fn type_arguments_end_cases() {
        for (text, open, want) in [
            ("<Map<String, () -> Unit>>()", 0, 25),
            ("<a<b>", 0, -1),
            ("x<y>", 1, 4),
            (">", 0, -1),
        ] {
            assert_eq!(type_arguments_end(&s(text), open), want, "{text:?}");
        }
    }

    #[test]
    fn blank_effect_blocks_cases() {
        for (text, want) in [
            (
                "LaunchedEffect(key) {\n  items.forEach { Row() }\n}\nLazyColumn { item { } }",
                "LaunchedEffect(key) {\n                         \n \nLazyColumn { item { } }",
            ),
            (
                "remember<Map<String, List<Int>>> { mutableMapOf() }\nSideEffect(x) { y }\nSideEffect { z }",
                "remember<Map<String, List<Int>>> {                 \nSideEffect(x) { y }\nSideEffect {    ",
            ),
            (
                "val x = remember { derived }\nmy.remember { a }",
                "val x = remember {          \nmy.remember { a }",
            ),
            ("DisposableEffect(Unit) { onDispose { } ", "DisposableEffect(Unit) {               "),
            (
                "androidx.compose.runtime.LaunchedEffect(true) { a }\r\nremember<A { b }",
                "androidx.compose.runtime.LaunchedEffect(true) {    \r\nremember<A { b }",
            ),
        ] {
            assert_eq!(lossy(&blank_effect_blocks(&s(text))), want, "{text:?}");
        }
    }

    #[test]
    fn top_level_only_cases() {
        for (text, opener, want) in [
            ("a { b { c } }\n d { e\n }", None, "a            \n d    \n  "),
            ("f(a, g(b)) h(", Some('('), "f          h "),
            ("x [1, [2]] y", Some('['), "x          y"),
            ("{😀}İ", None, "    İ"),
        ] {
            assert_eq!(lossy(&top_level_only(&s(text), opener)), want, "{text:?}");
        }
    }

    #[test]
    fn call_end_cases() {
        for (text, open, from, with_budget, want, spent) in [
            ("cn('a', b)", 2, None, true, 10, 15),
            ("cn('a', b\nnext", 2, None, true, 9, 19),
            ("cn('a', b\nnext\nmore", 2, Some(10), false, 14, 7),
            ("cn(/)/, b)", 2, None, false, 10, 7),
            ("cn(a", 2, None, false, 4, 7),
        ] {
            let budget = Budget::new();
            budget.add(7);
            assert_eq!(
                call_end(&s(text), open, from, if with_budget { Some(&budget) } else { None }),
                want,
                "{text:?}"
            );
            assert_eq!(budget.get(), spent, "{text:?}");
        }
    }

    #[test]
    fn tailwind_call_scopes_cases() {
        for (code, want) in [
            (
                "cn(\"a\", cx(\"b\")) clsx(\"c\"\ntwMerge(`d`, e) classNames(",
                &[(2i64, 16i64), (21i64, 25i64), (33i64, 41i64), (52i64, 53i64)] as &[(i64, i64)],
            ),
            ("<div className={cn('p-2', /* ) */ x)} />", &[(18i64, 36i64)] as &[(i64, i64)]),
            ("mycn(a) cn (b)", &[(11i64, 14i64)] as &[(i64, i64)]),
        ] {
            let got: Vec<(i64, i64)> = tailwind_call_scopes(&s(code)).iter().map(|c| (c.open, c.end)).collect();
            assert_eq!(got, want, "{code:?}");
        }
    }

    #[test]
    fn call_holding_cases() {
        let scopes: Vec<CallScope> = [(2, 10), (15, 20), (30, 40)]
            .iter()
            .map(|&(open, end)| CallScope {
                open,
                end,
                ..Default::default()
            })
            .collect();
        let mut state = CallState::default();
        for (index, want_open, want_next) in [
            (0, -1, 0),
            (3, 2, 0),
            (10, -1, 1),
            (12, -1, 1),
            (16, 15, 1),
            (25, -1, 2),
            (35, 30, 2),
            (40, -1, 3),
            (50, -1, 3),
        ] {
            let got = call_holding(&scopes, index, &mut state).map_or(-1, |c| c.open);
            assert_eq!((got, state.next), (want_open, want_next), "{index}");
        }
    }

    #[test]
    fn binding_region_cases() {
        for (rest, var, want) in [
            (
                " = ctx.createLinearGradient(0,0,1,1);\ng.addColorStop(0, red);\nfunction f(g) { g.addColorStop(1, blue) }\ng = other;\ng.addColorStop(1, x)",
                "g",
                " = ctx.createLinearGradient(0,0,1,1);\ng.addColorStop(0, red);\n                                        }\n",
            ),
            (
                "\nconst h = (g) => g.x;\ng.a(1)\n}\ng.b()",
                "g",
                "\nconst h =           ;\ng.a(1)\n",
            ),
            (
                "\n{ const g = 2; g.a() }\nlist.map { g -> g.b() }\nfor g in xs { g.c() }\ng.d()",
                "g",
                "\n{                    }\nlist.map              }\nfor g in xs { g.c() }\ng.d()",
            ),
            ("\nfun f(g: Int): Unit { g }\ng = 1", "g", "\n                        }\n"),
            ("\n  g =>\n    a +\n    b\ng.x()", "g", "\n      \n       \n     \ng.x()"),
            ("\nlet $g = 1; $g.x()", "\\$g", "\n"),
            (
                "\n😀 g.addColorStop(0, \"İ\")\r\nval g = 3",
                "g",
                "\n😀 g.addColorStop(0, \"İ\")\r\n",
            ),
        ] {
            assert_eq!(lossy(&binding_region(&s(rest), &s(var))), want, "{rest:?}");
        }
    }

    #[test]
    fn declares_parameter_cases() {
        for (params, var, want) in [
            ("a, b = 2", "b", true),
            ("g?: Brush", "g", true),
            ("x, g: Int = 3", "g", true),
            ("{ g }", "g", false),
            ("", "g", false),
            ("...g", "g", true),
            ("fg", "g", false),
            ("$g", "g", false),
        ] {
            assert_eq!(declares_parameter(&s(params), &s(var)), want, "{params:?}");
        }
    }

    #[test]
    fn expression_end_cases() {
        for (text, from, want) in [
            ("a(b, c), d", 0, 7),
            ("a +\n  b\nc", 0, 7),
            ("a\n  .b()\nc", 0, 8),
            ("a ?\n b : c; d", 0, 10),
            ("x) y", 0, 1),
            ("abc", 0, 3),
            ("a\n- b", 0, 5),
            ("a\n-b", 0, 1),
        ] {
            assert_eq!(expression_end(&s(text), from), want, "{text:?}");
        }
    }

    #[test]
    fn continues_line_cases() {
        for (text, newline, want) in [
            ("a &&\nb", 4, true),
            ("a\n|| b", 1, true),
            ("a\n+ b", 1, true),
            ("a\n+b", 1, false),
            ("a ??   \nb", 7, true),
            ("a\nb", 1, false),
            ("a =\r\nb", 4, true),
            ("a\n  ?.b", 1, true),
        ] {
            assert_eq!(continues_line(&s(text), newline), want, "{text:?}");
        }
    }

    #[test]
    fn gradient_scope_cases() {
        for (text, start, name, want) in [
            (
                "<LinearGradient colors={[\"#fff\", \"#000\"]} start={{x: 0}}>\n  <Text>Hi #f00</Text>\n</LinearGradient>",
                1,
                "LinearGradient",
                "LinearGradient colors={[\"#fff\", \"#000\"]} start={{x: 0}}>",
            ),
            (
                "<linearGradient id=\"g\">\n  <stop offset=\"0\" stop-color=\"#7c3aed\"/>\n  <stop offset={i > 0 ? 1 : 0} stopColor=\"#db2777\" />\n</linearGradient>",
                0,
                "<linearGradient",
                "<linearGradient id=\"g\"><stop offset=\"0\" stop-color=\"#7c3aed\"/><stop offset={i > 0 ? 1 : 0} stopColor=\"#db2777\" />",
            ),
            (
                "<gradient android:startColor=\"#7c3aed\"\n  android:endColor=\"#db2777\" />",
                1,
                "gradient",
                "gradient android:startColor=\"#7c3aed\"\n  android:endColor=\"#db2777\" />",
            ),
            ("<LinearGradient colors={x}", 1, "LinearGradient", "LinearGradient colors={x}"),
            (
                "background: linear-gradient(to right, #7c3aed, #db2777); color: #fff",
                12,
                "linear-gradient",
                "linear-gradient(to right, #7c3aed, #db2777)",
            ),
            (
                "const g =\n  ctx.createLinearGradient(0, 0, 0, 1);\ng.addColorStop(0, '#7c3aed');\nthis.g.addColorStop(1, '#db2777');\nother.g.addColorStop(1, '#000');\ng = null;\ng.addColorStop(1, '#fff')",
                13,
                "createLinearGradient",
                "",
            ),
            (
                "val d = GradientDrawable().apply {\n  colors = intArrayOf(Color.RED, Color.BLUE)\n}\nd.colors = intArrayOf(\n  1,\n  2)\nd.colors = plain\nnext",
                8,
                "GradientDrawable",
                "GradientDrawable().apply {\n  colors = intArrayOf(Color.RED, Color.BLUE)\n}d.colors = intArrayOf(\n  1,\n  2)d.colors = plain",
            ),
            ("GradientDrawable.Orientation.TOP_BOTTOM", 0, "GradientDrawable", ""),
            (
                "let $g = ctx.createRadialGradient(1); $g.setColors(a, b)",
                9,
                "createRadialGradient",
                "",
            ),
            (
                "Brush.linearGradient(  listOf(Color.Red, Color(0xFF😀)))",
                6,
                "linearGradient",
                "linearGradient(  listOf(Color.Red, Color(0xFF😀)))",
            ),
        ] {
            assert_eq!(lossy(&gradient_scope(&s(text), start, &s(name))), want, "{text:?}");
        }
    }

    #[test]
    fn mac_only_swift_cases() {
        for (code, want) in [
            ("import AppKit\nimport SwiftUI", true),
            ("import Cocoa\nimport UIKit", false),
            ("#if os(macOS)\nimport AppKit\n#endif\n", false),
            ("@testable public import struct Cocoa.NSView", true),
            ("  #if canImport(AppKit)\n#endif\nimport AppKit", true),
            ("import Foundation", false),
            ("// import AppKit\nimport\tCocoa\r\n", true),
        ] {
            assert_eq!(mac_only_swift(&s(code)), want, "{code:?}");
        }
    }

    #[test]
    fn match_open_backward_cases() {
        for (code, close, open_ch, close_ch, want) in [
            ("f(a, \"(\", g(b))", 14, '(', ')', 1),
            ("{ \"\\\"}\" }", 8, '{', '}', 0),
            ("x(\"a\\\\\") )", 9, '(', ')', -1),
            ("a)", 1, '(', ')', -1),
            ("(😀)", 3, '(', ')', 0),
            ("()", 5, '(', ')', 0),
        ] {
            assert_eq!(match_open_backward(&s(code), close, open_ch, close_ch), want, "{code:?}");
        }
    }

    #[test]
    fn constants() {
        assert_eq!(
            lossy(arbitrary_loop()),
            "\\[(?:(?:[^\\],\\s()\"'\\`]|\\([^)\\s\"'\\`]*\\))*,)*(?:pulse|ping|bounce)(?:_(?:[^\\],\\s()_\"'\\`]|\\([^)\\s\"'\\`]*\\))+)*?_infinite(?=[_,\\]])(?![^\\s\"'\\`\\]]{0,300}\\][\\w-])"
        );
        assert_eq!(
            lossy(decorative_animation_name_re().source()),
            "(?:^|[-_])(?:pulse|ping|bounce|glow|breathe)(?:$|[-_])"
        );
        assert_eq!(
            lossy(loading_animation_name().source()),
            "(?:^|[-_])(?:spin|loader|loading|skeleton|shimmer)(?:$|[-_])"
        );
        assert_eq!(
            lossy(pulse_own_bg().source()),
            "(?<![\\w-])bg-(?!(?:fixed|local|scroll|clip|origin|repeat|no-repeat|auto|cover|contain|center|top|bottom|left|right|none|gradient|linear|radial|conic|blend|opacity|size|position|attachment)(?!\\w)|\\[url\\()[\\w[]"
        );
        assert_eq!(
            lossy(plain_string().source()),
            "^\\s*(?:\"(?:[^\"\\\\\\n]|\\\\.)*\"|'(?:[^'\\\\\\n]|\\\\.)*'|`(?:[^`\\\\$]|\\\\.|\\$(?!\\{))*`)\\s*$"
        );
        assert_eq!(
            lossy(color_sign().source()),
            "#[0-9a-fA-F]{3,8}\\b|0x[0-9a-fA-F]{6,8}\\b|\\b(?:rgba?|hsla?|oklch|oklab)\\(|\\bColors?\\.\\w|\\.(?:purple|indigo|pink|blue|red|green|orange|yellow|white|black|gray|grey)\\b"
        );
        assert_eq!(
            lossy(stack_log_calls("swift").unwrap().source()),
            "(?<![\\p{L}\\p{N}\\p{M}_$.])os_log\\s*$"
        );
        assert_eq!(lossy(stack_log_calls("kotlin").unwrap().source()), "(?<![\\w$.])error\\s*$");
        assert_eq!(
            lossy(stack_log_calls("dart").unwrap().source()),
            "(?<![\\w$.])(?:developer\\.)?log\\s*$"
        );
        assert!(stack_log_calls("js").is_none());
    }
}
