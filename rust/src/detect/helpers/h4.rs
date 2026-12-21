use super::h1::*;
use super::h2::*;
use super::h3::*;
use super::types::*;
use crate::js::*;
use crate::re;
use indexmap::IndexMap;
use std::cell::RefCell;
use std::rc::Rc;

fn ws(text: &[u16], i: i64) -> bool {
    ch(text, i).is_some_and(is_space)
}

fn word(text: &[u16], i: i64) -> bool {
    ch(text, i).is_none_or(|c| c < 0x80 && ((c as u8).is_ascii_alphanumeric() || c == u16::from(b'_')))
}

fn one_of(c: Option<u16>, set: &str) -> bool {
    c.is_some_and(|c| set.encode_utf16().any(|x| x == c))
}

fn blank_kept_newlines(text: &[u16]) -> S {
    text.iter()
        .map(|&c| if c == u16::from(b'\n') { c } else { u16::from(b' ') })
        .collect()
}

fn group(m: &M, i: usize) -> S {
    m.g(i).map_or_else(|| s("undefined"), <[u16]>::to_vec)
}

pub fn is_background_safe_area(code: &[u16], index: i64) -> bool {
    let mut bg_constructor = re!(
        r"^(?:Color|\w*Image|Rectangle|Divider|\w*Gradient|Circle|Capsule|Ellipse|RoundedRectangle|UnevenRoundedRectangle|Map|VideoPlayer)$"
    );
    let limit = 0.max(index - 4000);
    let mut p_depth = 0;
    let mut b_depth = 0;
    let mut i = index - 1;
    while i >= limit {
        let c = ch(code, i);
        if c == Some(u16::from(b'"')) {
            i -= 1;
            while i >= limit {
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
        if one_of(c, ")") {
            p_depth += 1;
        } else if one_of(c, "(") {
            if p_depth > 0 {
                p_depth -= 1;
            } else {
                if re!(r"\.background\s*$").test(sub(code, 0.max(i - 32), i)) {
                    return true;
                }
                break;
            }
        } else if one_of(c, "}") {
            b_depth += 1;
        } else if one_of(c, "{") {
            if b_depth > 0 {
                b_depth -= 1;
            } else {
                let mut head = i - 1;
                while head >= 0 && ws(code, head) {
                    head -= 1;
                }
                if head >= 0 && is(code, head, ')') {
                    let open = match_open_backward(code, head, '(', ')');
                    if open != -1 {
                        head = open - 1;
                    }
                }
                if re!(r"\.background\s*$").test(sub(code, 0.max(head - 31), head + 1)) {
                    return true;
                }
                break;
            }
        }
        i -= 1;
    }
    let mut i = index - 1;
    let mut links = 0;
    while i >= 0 && {
        let ok = links < 64;
        links += 1;
        ok
    } {
        while i >= 0 && (ws(code, i) || one_of(ch(code, i), "?!")) {
            i -= 1;
        }
        if i < 0 {
            return false;
        }
        if is(code, i, ')') {
            let open = match_open_backward(code, i, '(', ')');
            if open == -1 {
                return false;
            }
            let mut end = open - 1;
            while end >= 0 && ws(code, end) {
                end -= 1;
            }
            let mut start = end;
            while start >= 0 && word(code, start) {
                start -= 1;
            }
            let name = slice(code, start + 1, end + 1);
            if bg_constructor.test(&name) {
                return true;
            }
            let mut dot = start;
            while dot >= 0 && ws(code, dot) {
                dot -= 1;
            }
            if dot >= 0 && is(code, dot, '.') {
                i = dot - 1;
                continue;
            }
            return re!(r"[bB]ackground|Gradient").test(&name);
        }
        if is(code, i, '}') {
            let open = match_open_backward(code, i, '{', '}');
            if open == -1 {
                return false;
            }
            let mut head = open - 1;
            while head >= 0 && ws(code, head) {
                head -= 1;
            }
            if head >= 0 && is(code, head, ')') {
                let p_open = match_open_backward(code, head, '(', ')');
                if p_open == -1 {
                    return false;
                }
                head = p_open - 1;
                while head >= 0 && ws(code, head) {
                    head -= 1;
                }
            }
            let mut start = head;
            while start >= 0 && word(code, start) {
                start -= 1;
            }
            let mut dot = start;
            while dot >= 0 && ws(code, dot) {
                dot -= 1;
            }
            if dot >= 0 && is(code, dot, '.') {
                i = dot - 1;
                continue;
            }
            return re!(r"^(?:Map|VideoPlayer)$").test(sub(code, start + 1, head + 1));
        }
        if word(code, i) {
            let mut cur = i;
            while cur >= 0 && word(code, cur) {
                let mut start = cur;
                while start >= 0 && word(code, start) {
                    start -= 1;
                }
                let name = slice(code, start + 1, cur + 1);
                if bg_constructor.test(&name) || re!(r"[bB]ackground|Gradient").test(&name) {
                    return true;
                }
                let mut dot = start;
                while dot >= 0 && ws(code, dot) {
                    dot -= 1;
                }
                if dot < 0 || !is(code, dot, '.') {
                    break;
                }
                cur = dot - 1;
                while cur >= 0 && (ws(code, cur) || one_of(ch(code, cur), "?!")) {
                    cur -= 1;
                }
            }
            return false;
        }
        return false;
    }
    false
}

pub fn css_length_unit() -> &'static [u16] {
    w!(
        "(?:px|rem|em|ex|ch|cap|ic|lh|rlh|vh|vw|vi|vb|vmin|vmax|svh|svw|svi|svb|svmin|svmax|lvh|lvw|lvi|lvb|lvmin|lvmax|dvh|dvw|dvi|dvb|dvmin|dvmax|cqw|cqh|cqi|cqb|cqmin|cqmax|cm|mm|q|in|pt|pc)"
    )
}

pub fn css_num_length() -> Re {
    Re::new(
        &cat(&[w!(r"^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?"), css_length_unit(), w!("?$")]),
        "i",
    )
}

pub fn css_tpl_length() -> Re {
    Re::new(&cat(&[w!(r"^\$\{.+\}"), css_length_unit(), w!("?$")]), "i")
}

pub fn css_math_fn() -> Re {
    re!(r"^(?:calc|min|max|clamp|abs|sign|round|mod|rem|env)\(", "i")
}

pub fn css_shadow_kw() -> Re {
    re!(r"^(?:inset|!important|none|inherit|initial|unset|revert|revert-layer)$", "i")
}

pub fn shadow_tokens(layer: &[u16]) -> Vec<S> {
    let mut tokens = Vec::new();
    let mut paren = 0;
    let mut brace = 0;
    let mut start: i64 = -1;
    let len = layer.len() as i64;
    let mut i = 0;
    while i <= len {
        let c = ch(layer, i);
        if one_of(c, "(") {
            if start == -1 {
                start = i;
            }
            paren += 1;
        } else if one_of(c, ")") && paren > 0 {
            paren -= 1;
        } else if one_of(c, "$") && is(layer, i + 1, '{') {
            if start == -1 {
                start = i;
            }
            brace += 1;
            i += 1;
        } else if one_of(c, "{") && brace > 0 {
            brace += 1;
        } else if one_of(c, "}") && brace > 0 {
            brace -= 1;
        } else if (i == len || ws(layer, i)) && paren == 0 && brace == 0 {
            if start != -1 {
                tokens.push(slice(layer, start, i));
                start = -1;
            }
        } else if start == -1 && i < len && !ws(layer, i) {
            start = i;
        }
        i += 1;
    }
    tokens
}

pub fn glow_layers(list: &[u16], stack: &str) -> Vec<S> {
    let mut layers = Vec::new();
    let mut depth = 0;
    let mut start = 0;
    let len = list.len() as i64;
    for i in 0..=len {
        let c = ch(list, i);
        if one_of(c, "(") {
            depth += 1;
        } else if one_of(c, ")") {
            depth -= 1;
        } else if (one_of(c, ",") && depth == 0) || i == len {
            layers.push(slice(list, start, i));
            start = i + 1;
        }
    }
    let is_var = |t: &[u16]| re!(r"^var\(", "i").test(t);
    layers
        .into_iter()
        .filter(|layer| {
            let tokens = shadow_tokens(layer);
            let is_fixed_length = |t: &[u16]| css_num_length().test(t) || css_tpl_length().test(t) || css_math_fn().test(t);
            let has_non_var_color = tokens.iter().any(|t| !is_fixed_length(t) && !css_shadow_kw().test(t) && !is_var(t));
            let mut color_var_idx: i64 = -1;
            if !has_non_var_color {
                color_var_idx = tokens
                    .iter()
                    .position(|t| is_var(t) && is_glow_value(t, stack))
                    .map_or(-1, |p| p as i64);
                if color_var_idx == -1 {
                    for i in (0..tokens.len()).rev() {
                        if is_var(&tokens[i]) {
                            color_var_idx = i as i64;
                            break;
                        }
                    }
                }
            }
            let lengths: Vec<&S> = tokens
                .iter()
                .enumerate()
                .filter(|(i, t)| is_fixed_length(t) || (is_var(t) && *i as i64 != color_var_idx))
                .map(|(_, t)| t)
                .collect();
            lengths.is_empty() || (lengths.len() >= 3 && (!css_num_length().test(lengths[2]) || parse_float(lengths[2]) > 0.0))
        })
        .collect()
}

pub fn is_glow_value(value: &[u16], stack: &str) -> bool {
    if value.is_empty() {
        return false;
    }
    let mut color_only = value.to_vec();
    for m in matches(&re!(r"\.with(?:Opacity|Values|Alpha)\s*\("), value) {
        let open = m.idx() + m.len() as i64 - 1;
        let close = close_of(value, open);
        color_only = cat(&[
            sub(&color_only, 0, open + 1),
            &repeat(w!(" "), 0.max(close - open - 2) as usize),
            &slice_from(&color_only, close - 1),
        ]);
    }
    if re!(r"black|gray|grey|shadow|\.primary\b|label|0x[0-9a-f]{2}000000|#000(?:000)?(?:[0-9a-f]{2})?\b|#000[0-9a-f]\b|rgba?\([\s_]*0(?:[\s_]*,[\s_]*|[\s_]+)0(?:[\s_]*,[\s_]*|[\s_]+)0", "i").test(&color_only) {
        return false;
    }
    let named = re!(r"(?:\.|Colors\.|Color\.|\b)(?:system)?(?:(?:purple|deepPurple|indigo|violet|pink|magenta|fuchsia|lightBlue|blue|cyan|teal|mint|sky)(?:Accent)?|accentColor|accent)\b", "i")
        .test(&replace(value, &mut re!(r"\b(?:red|green|blue|alpha)\s*[:=]", "g"), w!("")));
    let hex = hex_colors(value, stack).iter().any(|h| is_saturated(h));
    let mut rgb_re = re!(
        r"rgba?\([\s_]*(\d+(?:\.\d+)?)(%?)(?:[\s_]*,[\s_]*|[\s_]+)(\d+(?:\.\d+)?)(%?)(?:[\s_]*,[\s_]*|[\s_]+)(\d+(?:\.\d+)?)(%?)",
        "g"
    );
    let mut rgb_sat = false;
    while let Some(rgb) = rgb_re.exec(value) {
        let channels: Vec<f64> = [(1, 2), (3, 4), (5, 6)]
            .iter()
            .map(|&(n, pct)| {
                let n = to_number(&group(&rgb, n));
                if rgb.g(pct).is_some_and(|p| !p.is_empty()) { n * 2.55 } else { n }
            })
            .collect();
        let max = channels.iter().copied().fold(f64::NEG_INFINITY, f64::max);
        let min = channels.iter().copied().fold(f64::INFINITY, f64::min);
        if max - min > 60.0 {
            rgb_sat = true;
            break;
        }
    }
    let mut colors = css_function_colors(&replace(value, &mut re!(r"\brgba?\([^)]*\)", "gi"), w!("")));
    colors.extend(swift_rgb_colors(&replace(value, &mut re!(r"\bUIColor\(", "g"), w!("Color("))));
    colors.extend(compose_colors(value));
    colors.extend(flutter_colors(value));
    let spaces = colors.iter().any(|h| is_saturated(h));
    named || hex || rgb_sat || spaces
}

pub const SCAN_BUDGET: i64 = 10_000_000;

pub fn lower_html_names(code: &[u16], file: &[u16]) -> S {
    if !re!(r"\.(?:html?|twig|njk|liquid|hbs|handlebars|ejs|html\.erb|blade\.php)$", "i").test(file) {
        return code.to_vec();
    }
    replace_fn(
        code,
        &mut re!(r#"<\/?[A-Za-z][^<>"']*(?:(?:"[^"]*"|'[^']*')[^<>"']*)*"#, "g"),
        |tag| {
            replace_fn(tag.s(), &mut re!(r#""[^"]*"|'[^']*'|[^"']+"#, "g"), |part| {
                let p = part.s();
                if is(p, 0, '"') || is(p, 0, '\'') {
                    p.to_vec()
                } else {
                    replace_fn(p, &mut re!(r#"=\s*[^\s"'=<>`]+|[A-Za-z][\w:.-]*"#, "g"), |name| {
                        let n = name.s();
                        if is(n, 0, '=') || re!(r"[a-z]").test(n) {
                            n.to_vec()
                        } else {
                            to_lower(n)
                        }
                    })
                }
            })
        },
    )
}

pub fn budgeted_tag_end(code: &[u16], from: i64, budget: &Budget, on_expression: Option<&mut dyn FnMut(i64, i64)>) -> i64 {
    let end = walk_tag(code, from, None, on_expression);
    budget.add((if end == -1 { code.len() as i64 } else { end }) - from);
    if end == -1 { index_of_from(code, w!(">"), from) } else { end }
}

pub fn maps_to_list(text: &[u16], regexes: bool) -> bool {
    let mut call = re!(r"\.map\(", "g");
    while call.exec(text).is_some() {
        let end = close_index(text, call.last_index as i64 - 1, regexes);
        if end == -1 || !re!(r"^\s*\.join\s*\(").test(sub(text, end, end + 200)) {
            return true;
        }
        call.last_index = end as usize;
    }
    false
}

pub fn own_scroll_view_maps(code: &[u16], from: i64, budget: &Budget) -> bool {
    let mut tag = re!(
        r"(?<![\w.])<(?:Animated\.)?(?:KeyboardAware|BottomSheet)?ScrollView\b|<\/(?:Animated\.)?(?:KeyboardAware|BottomSheet)?ScrollView>",
        "g"
    );
    tag.last_index = from.max(0) as usize;
    let mut depth = 1;
    let mut skip_depth = 0;
    let mut own_from = from;
    let mut mapped = false;
    let horizontal = || re!(r"\bhorizontal\b(?!\s*=\s*\{\s*false\s*\})");
    while let Some(m) = tag.exec(code) {
        let m_end = m.idx() + m.len() as i64;
        if is(m.s(), 1, '/') {
            if skip_depth == depth {
                skip_depth = 0;
                own_from = m_end;
            } else if depth == 1 {
                budget.add(m.idx() - from);
                let body = slice(code, own_from, m.idx());
                let lists: Vec<M> = matches(&re!(r"<(?:FlatList|VirtualizedList|SectionList|FlashList)\b", "g"), &body).collect();
                let nested = lists.iter().any(|list| {
                    let end = budgeted_tag_end(&body, list.idx() + list.len() as i64, budget, None);
                    end != -1 && !horizontal().test(sub(&body, list.idx(), end))
                });
                return mapped || nested || maps_to_list(&body, true);
            }
            depth -= 1;
            continue;
        }
        let end = budgeted_tag_end(code, m_end, budget, None);
        if end == -1 {
            continue;
        }
        if re!(r"\/\s*$").test(sub(code, m_end, end)) {
            continue;
        }
        depth += 1;
        if skip_depth == 0 && horizontal().test(sub(code, m.idx(), end + 1)) {
            if maps_to_list(sub(code, own_from, m.idx()), true) {
                mapped = true;
            }
            skip_depth = depth;
        }
    }
    budget.add(code.len() as i64 - from);
    false
}

pub fn has_horizontal_arg(call: &[u16]) -> bool {
    let mut depth = 0;
    let mut at = 0;
    for m in matches(&re!(r"\bscrollDirection\s*:\s*Axis\.horizontal\b"), call) {
        while at < m.idx() {
            if one_of(ch(call, at), "([{") {
                depth += 1;
            } else if one_of(ch(call, at), ")]}") {
                depth -= 1;
            }
            at += 1;
        }
        if depth == 1 {
            return true;
        }
    }
    false
}

pub fn eager_dart_children(children: &[u16]) -> bool {
    maps_to_list(children, false) || re!(r"\bList\.generate\(|(?:[\[,]|\belse)\s*for\s*\(").test(children)
}

pub fn shrink_wrap_dart_builder(body: &[u16]) -> bool {
    for m in matches(&re!(r"\b(?:ListView|GridView)\.(?:builder|separated)\s*\("), body) {
        let open = m.idx() + m.len() as i64 - 1;
        let args = slice(body, open, close_of(body, open));
        if re!(r"\bshrinkWrap\s*:\s*true\b").test(&args) && !has_horizontal_arg(&args) {
            return true;
        }
    }
    false
}

pub fn dart_collection_syntax(text: &[u16]) -> S {
    let mut outer = S::new();
    let len = text.len() as i64;
    let mut i = 0;
    while i < len {
        let literal_end = skip_expression_literal(text, i, len);
        if literal_end != i {
            outer.push(u16::from(b' '));
            i = literal_end - 1;
        } else if one_of(ch(text, i), "([{") {
            let end = close_index(text, i, false);
            if end == -1 {
                return S::new();
            }
            outer.extend(ch_str(text, i));
            outer.extend(ch_str(text, end - 1));
            i = end - 1;
        } else {
            outer.extend(ch_str(text, i));
        }
        i += 1;
    }
    outer
}

pub fn eager_dart_sliver_item(item: &[u16], depth: i64) -> bool {
    if depth > 16 {
        return false;
    }
    let child = trim(item);
    if re!(r"^for\s*\(").test(child) {
        return true;
    }
    if let Some(spread) = re!(r"^\.\.\.\??\s*").exec(child) {
        return eager_dart_sliver_children(sub_from(child, spread.len() as i64), depth + 1);
    }
    let Some(condition) = re!(r"^if\s*\(").exec(child) else {
        return false;
    };
    let end = close_index(child, condition.len() as i64 - 1, false);
    if end == -1 {
        return false;
    }
    let separator = re!(r"(?<![\w$.])else(?![\w$])", "y");
    for arm in expression_items(child, end, child.len() as i64, Some(&separator)) {
        if eager_dart_sliver_item(&arm, depth + 1) {
            return true;
        }
    }
    false
}

pub fn eager_dart_sliver_children(children: &[u16], depth: i64) -> bool {
    if depth > 16 {
        return false;
    }
    let text = replace(trim(children), &mut re!(r"^const\s+"), w!(""));
    let type_end = skip_type_arguments(&text, 0);
    if type_end == -1 {
        return false;
    }
    let collection = trim_start(sub_from(&text, type_end));
    let clen = collection.len() as i64;
    if is(collection, 0, '(') && close_index(collection, 0, false) == clen {
        return eager_dart_sliver_children(sub(collection, 1, -1), depth + 1);
    }
    if is(collection, 0, '[') && close_index(collection, 0, false) == clen {
        for item in expression_items(collection, 1, clen - 1, None) {
            if eager_dart_sliver_item(&item, depth) {
                return true;
            }
        }
        return false;
    }
    if let Some(list) = re!(r"^List\s*(?=[<.])").exec(&text) {
        let end = skip_type_arguments(&text, list.len() as i64);
        let mut of = re!(r"\s*\.\s*of\s*\(", "y");
        if end != -1
            && {
                of.last_index = end as usize;
                of.test(&text)
            }
            && close_index(&text, of.last_index as i64 - 1, false) == text.len() as i64
        {
            return eager_dart_sliver_children(
                &named_call_argument(&text, of.last_index as i64, text.len() as i64 - 1, None),
                depth + 1,
            );
        }
    }
    let outer = dart_collection_syntax(&text);
    maps_to_list(&outer, false) || re!(r"\bList\.generate\(").test(&outer)
}

pub fn eager_custom_scroll_sliver(body: &[u16]) -> bool {
    let slivers = named_call_argument(body, 1, body.len() as i64 - 1, Some(&re!(r"\s*slivers\s*:\s*", "y")));
    let mut calls = re!(r"\b([A-Za-z_]\w*(?:\.\w+)?)\s*\(", "g");
    while let Some(call) = calls.exec(&slivers) {
        let open = calls.last_index as i64 - 1;
        let close = close_of(&slivers, open);
        calls.last_index = close as usize;
        let mut children = S::new();
        let name = call.g(1).unwrap_or_default();
        if eq(name, "SliverToBoxAdapter") {
            let child = trim(&named_call_argument(
                &slivers,
                open + 1,
                close - 1,
                Some(&re!(r"\s*child\s*:\s*", "y")),
            ))
            .to_vec();
            if let Some(widget) = re!(r"^(?:const\s+)?(?:Column|Wrap)\s*\(").exec(&child) {
                let start = widget.len() as i64;
                children = named_call_argument(
                    &child,
                    start,
                    close_of(&child, start - 1) - 1,
                    Some(&re!(r"\s*children\s*:\s*", "y")),
                );
            }
        } else if eq(name, "SliverList.list") {
            children = named_call_argument(&slivers, open + 1, close - 1, Some(&re!(r"\s*children\s*:\s*", "y")));
        } else if eq(name, "SliverList") {
            let delegate = trim(&named_call_argument(
                &slivers,
                open + 1,
                close - 1,
                Some(&re!(r"\s*delegate\s*:\s*", "y")),
            ))
            .to_vec();
            if let Some(list) = re!(r"^(?:const\s+)?SliverChildListDelegate(?:\.fixed)?\s*\(").exec(&delegate) {
                let start = list.len() as i64;
                children = named_call_argument(&delegate, start, close_of(&delegate, start - 1) - 1, None);
            }
        }
        if eager_dart_sliver_children(&children, 0) {
            return true;
        }
    }
    false
}

pub fn project_relative(file: &[u16]) -> S {
    let absolute = crate::js::path::resolve(&[file]);
    let mut dir = crate::js::path::dirname(&absolute);
    loop {
        if crate::js::fs::exists(&crate::js::path::to_os(&crate::js::path::join(&[&dir, w!("package.json")]))) {
            return crate::js::path::relative(&dir, &absolute);
        }
        let parent = crate::js::path::dirname(&dir);
        if parent == dir {
            return file.to_vec();
        }
        dir = parent;
    }
}

pub fn mask_strings(code: &[u16], stack: &str) -> S {
    if stack == "js" || stack == "web" {
        return replace_fn(code, &mut re!(r#"(\{\s*)(?:"[^"\n]*"|'[^'\n]*'|`[^`]*`)(?=\s*\})"#, "g"), |m| {
            let open = m.g(1).unwrap_or_default();
            cat(&[open, &blank_kept_newlines(sub_from(m.s(), open.len() as i64))])
        });
    }
    blank_literals(code, stack, false)
}

pub fn blank_resource_metadata(text: &[u16]) -> S {
    replace_fn(
        text,
        &mut re!(
            r#""(?:@[\w.]+|comment)"\s*:\s*(?:"(?:[^"\\]|\\.)*"|\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\})"#,
            "g"
        ),
        |m| blank_kept_newlines(m.s()),
    )
}

pub fn first_hit(code: &[u16], attr: &Re, re: &Re) -> Option<i64> {
    let mut re = re.clone();
    for m in matches(attr, code) {
        let value = group(&m, 2);
        if let Some(hit) = re.exec(&value) {
            return Some(m.idx() + index_of(m.s(), &value) + hit.idx());
        }
    }
    None
}

pub fn skip_spaces(text: &[u16], i: i64) -> i64 {
    let mut i = i;
    while i < text.len() as i64 && ws(text, i) {
        i += 1;
    }
    i
}

pub fn without_lazy_bodies(text: &[u16], budget: Option<&Budget>) -> S {
    let own = Budget::new();
    let budget = budget.unwrap_or(&own);
    let mut lazy = re!(r"\bLazy[VH](?:Stack|Grid)\b|\bList(?=\s*[({])", "g");
    let mut out = text.to_vec();
    let nl = u16::from(b'\n');
    let sp = u16::from(b' ');
    let mut skipped_until = 0;
    while let Some(m) = lazy.exec(text) {
        if m.idx() < skipped_until {
            continue;
        }
        let name_end = m.idx() + m.len() as i64;
        let mut open = skip_spaces(text, if is(text, name_end, '`') { name_end + 1 } else { name_end });
        if is(text, open, '(') {
            let end = close_index(text, open, false);
            budget.add((if end < 0 { text.len() as i64 } else { end }) - open);
            if budget.get() > SCAN_BUDGET || end < 0 {
                break;
            }
            for i in open..end {
                if out[i as usize] != nl {
                    out[i as usize] = sp;
                }
            }
            skipped_until = end;
            open = skip_spaces(text, end);
        }
        if open < skipped_until || !is(text, open, '{') {
            continue;
        }
        let close = close_of(text, open);
        budget.add(close - open);
        if budget.get() > SCAN_BUDGET {
            break;
        }
        for i in open + 1..close {
            if out[i as usize] != nl {
                out[i as usize] = sp;
            }
        }
        skipped_until = close;
        lazy.last_index = close as usize;
    }
    out
}

pub fn blank_literals(code: &[u16], stack: &str, closed_only: bool) -> S {
    let mut masked = code.to_vec();
    for literal in string_literals(code, stack, StringLiteralsOpts::default()) {
        if closed_only && !literal.closed {
            continue;
        }
        for i in literal.from..literal.from + literal.contents.len() as i64 {
            let c = &mut masked[i as usize];
            if *c != u16::from(b'\n') {
                *c = u16::from(b' ');
            }
        }
    }
    masked
}

pub fn tailwind_slop_stops(scope: &[u16], stack: &str) -> bool {
    if re!(r"(?<![\w-])(?:tw-)?(?:from|via|to)-(?:purple|violet|indigo|fuchsia|pink)-\d{2,3}(?![\w-])").test(scope) {
        return true;
    }
    let stops: Vec<S> = match_all(scope, &re!(r"\b(?:from|via|to)-\[([^\]]+)\]", "g"))
        .iter()
        .map(|m| replace(&group(m, 1), &mut re!(r"_", "g"), w!(" ")))
        .collect();
    let arbitrary = join(&stops, w!(" "));
    let mut colors = hex_colors(&arbitrary, stack);
    colors.extend(css_function_colors(&arbitrary));
    colors.iter().any(|h| is_slop_hue(h))
}

pub fn reveal_tags(code: &[u16]) -> Vec<(RevealTag, S)> {
    let mut local: IndexMap<S, S> = IndexMap::new();
    let imports = re!(
        r#"\bimport\s+(?:([\w$]+)\s*,?\s*)?(?:\{([^{}]*)\})?\s*from\s*["'](react-awesome-reveal|react-reveal)(?:\/(Fade|Slide))?["']"#,
        "g"
    );
    for m in match_all(code, &imports) {
        if let (Some(a), Some(b)) = (m.g(1), m.g(4))
            && !a.is_empty()
            && !b.is_empty()
        {
            local.insert(a.to_vec(), b.to_vec());
        }
        for spec in split(m.g(2).unwrap_or_default(), w!(",")) {
            if let Some(names) = re!(r"^\s*(Fade|Slide)(?:\s+as\s+([\w$]+))?\s*$").exec(&spec) {
                let key = names.g(2).or(names.g(1)).unwrap_or_default().to_vec();
                local.insert(key, names.g(1).unwrap_or_default().to_vec());
            }
        }
    }
    let mut ret = Vec::new();
    if local.is_empty() {
        return ret;
    }
    let keys: Vec<&S> = local.keys().collect();
    let tag = Re::new(&cat(&[w!("<("), &join(&keys, w!("|")), w!(r")(?=[\s/>])")]), "");
    let mut read_to: i64 = -1;
    for m in matches(&tag, code) {
        if m.idx() < read_to {
            continue;
        }
        let end = tag_end(code, m.idx() + m.len() as i64, None);
        read_to = if end == -1 { code.len() as i64 } else { end };
        let imported = local.get(m.g(1).unwrap_or_default()).cloned().unwrap_or_else(|| s("undefined"));
        ret.push((
            RevealTag {
                start: m.idx(),
                text: slice(code, m.idx(), read_to),
            },
            imported,
        ));
    }
    ret
}

pub fn owner_tag_name(code: &[u16], index: i64) -> Option<S> {
    let from = 0.max(index - 2000);
    containing_tag_name(sub(code, from, index + 4000), index - from)
}

pub fn padded_by_whole_view_insets(code: &[u16]) -> bool {
    let mut whole_insets = re!(r"\bMediaQuery\s*\.\s*of\s*\(\s*\w+\s*\)\s*\.\s*viewInsets(?![\w$]|\s*\??\.)");
    let mut spent = 0;
    for m in matches(&re!(r"\bpadding\s*:"), code) {
        if spent > SCAN_BUDGET {
            break;
        }
        let mut depth = 0;
        let mut end = m.idx() + m.len() as i64;
        let limit = (code.len() as i64).min(end + 600);
        while end < limit {
            let c = ch(code, end);
            if one_of(c, "([{") {
                depth += 1;
            } else if one_of(c, ")]}") {
                if depth == 0 {
                    break;
                }
                depth -= 1;
            } else if depth == 0 && one_of(c, ",;") {
                break;
            }
            end += 1;
        }
        spent += end - m.idx();
        if whole_insets.test(sub(code, m.idx() + m.len() as i64, end)) {
            return true;
        }
    }
    false
}

pub fn tw_hue() -> &'static [u16] {
    w!(
        "(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|primary|accent|brand|destructive|success|warning|danger|info|error)"
    )
}

pub fn tw_side_width() -> Re {
    re!(r"^(?:(?:sm|md|lg|xl|2xl|dark):)*border-([lrtbse])-(?:(\d{1,2})|\[(\d*\.?\d+)(px|rem)\])$")
}

pub fn tw_side_color() -> Re {
    Re::new(
        &cat(&[
            w!(r"^(?:(?:sm|md|lg|xl|2xl|dark):)*border(?:-([lrtbse]))?-(?:"),
            tw_hue(),
            w!(r"(?:-\d{2,3})?(?:\/\d+)?|\[([^\]]+)\])$"),
        ]),
        "",
    )
}

pub fn chakra_hue() -> Re {
    Re::new(&cat(&[w!("^"), tw_hue(), w!("$")]), "")
}

pub fn edge_quiet_tag() -> Re {
    re!(
        r"^(?:blockquote|q|td|th|tr|thead|tbody|table|li|ol|ul|a|Link|NavLink|NuxtLink|RouterLink|router-link|nuxt-link|button|Button|input|textarea|select|hr|nav|[\w.]*(?:Alert|Callout|Toast|Admonition|Tab|NavItem|MenuItem|Quote|Timeline)[\w.]*)$"
    )
}

pub fn tailwind_stripe(tokens: &[S]) -> Option<S> {
    let widths: Vec<M> = tokens
        .iter()
        .filter_map(|t| tw_side_width().exec(t))
        .filter(|w| match w.g(2) {
            Some(n) if !n.is_empty() => to_number(n) >= 3.0,
            _ => css_pixels(&cat(&[&group(w, 3), &group(w, 4)])) >= 3.0,
        })
        .collect();
    if widths.len() != 1 {
        return None;
    }
    let side = widths[0].g(1);
    let colored = tokens.iter().any(|t| {
        let Some(c) = tw_side_color().exec(t) else {
            return false;
        };
        if c.g(1).is_some_and(|c1| !c1.is_empty() && Some(c1) != side) {
            return false;
        }
        match c.g(2) {
            None => true,
            Some(v) => hued_css_color(&replace(v, &mut re!(r"_", "g"), w!(" "))),
        }
    });
    if colored { Some(widths[0].s().to_vec()) } else { None }
}

pub fn bootstrap_stripe(tokens: &[S]) -> Option<S> {
    let sides: Vec<&S> = tokens.iter().filter(|t| re!(r"^border-(?:start|end)$").test(t)).collect();
    if sides.len() != 1 || tokens.iter().any(|t| eq(t, "border")) {
        return None;
    }
    let thick = tokens.iter().any(|t| re!(r"^border-[3-5]$").test(t));
    let hued = tokens
        .iter()
        .any(|t| re!(r"^border-(?:primary|success|danger|warning|info)(?:-subtle)?$").test(t));
    if thick && hued { Some(sides[0].clone()) } else { None }
}

pub fn tailwind_box(tokens: &[S]) -> bool {
    let rounded = tokens
        .iter()
        .any(|t| re!(r"^(?:[\w-]+:)*(?:rounded(?:-(?!none\b)[\w[\].-]+)?|card)$").test(t));
    let padded = tokens.iter().any(|t| re!(r"^(?:[\w-]+:)*p[xytrblse]?-(?:[2-9]|1\d|\[)").test(t));
    let filled = tokens
        .iter()
        .any(|t| re!(r"^(?:[\w-]+:)*(?:bg-(?!transparent\b|none\b)[\w[\]#/.-]+|shadow(?:-(?!none\b)[\w[\]-]+)?)$").test(t));
    rounded || (padded && filled)
}

pub fn edge_quiet_file() -> Re {
    re!(r"alert|callout|toast|banner|notice|admonition|timeline|quote", "i")
}

pub fn edge_quiet_selector() -> Re {
    re!(
        r"blockquote|\bq\b|\btd\b|\bth\b|\btr\b|table|\bli\b|\bhr\b|:focus|:hover|:active|:checked|\.active|active\b|selected|current|aria-|\bnav|menu|tab|timeline|alert|callout|toast|admonition|quote|notice",
        "i"
    )
}

pub fn hued_css_color(value: &[u16]) -> bool {
    let v = trim(value);
    let mut hex = hex_colors(v, "css");
    hex.extend(css_function_colors(v));
    if !hex.is_empty() {
        return hex.iter().any(|h| is_saturated(h));
    }
    if let Some(variable) = re!(r"^var\(\s*--([\w-]+)").exec(v) {
        let name = variable.g(1).unwrap_or_default();
        if re!(
            r"^color-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}$",
            "i"
        )
        .test(name)
        {
            return true;
        }
        return re!(r"accent|primary|brand|success|warning|danger|info|error|highlight", "i").test(name)
            && !re!(r"muted|border|neutral|gray|grey", "i").test(name);
    }
    if re!(r#"^theme\(\s*["']?(?:colors\.(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)\.\d{2,3}|--color-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})["']?\s*\)$"#, "i").test(v) {
        return true;
    }
    if re!(r"^(?:transparent|currentcolor|inherit|initial|unset|none|black|white|silver|gray|grey|gainsboro|whitesmoke|lightgr[ae]y|darkgr[ae]y|dimgr[ae]y|slategr[ae]y)$", "i").test(v) {
        return false;
    }
    re!(r"^[a-z]{3,20}$", "i").test(v)
}

pub fn css_pixels(value: &[u16]) -> f64 {
    if re!(r"^thick$", "i").test(value) {
        return 5.0;
    }
    if re!(r"^medium$", "i").test(value) {
        return 3.0;
    }
    let Some(m) = re!(r"^(\d*\.?\d+)(px|rem|em)?$", "i").exec(value) else {
        return f64::NAN;
    };
    let n = to_number(m.g(1).unwrap_or_default());
    match m.g(2) {
        None => n,
        Some([]) => n,
        Some(u) => {
            if re!(r"rem|em", "i").test(u) {
                n * 16.0
            } else {
                n
            }
        }
    }
}

#[derive(Default)]
struct BorderSide {
    width: Option<f64>,
    color: Option<S>,
}

pub fn thick_hued_sides(decls: &[CssDecl]) -> Vec<S> {
    let mut sides: IndexMap<S, BorderSide> = IndexMap::new();
    for (prop, value) in decls {
        if let Some(short) = re!(r"^border-(left|right|top|bottom|inline-start|inline-end|block-start|block-end)$").exec(prop) {
            let parts = split_re(trim(value), &re!(r"\s+(?![^(]*\))"));
            let side = sides.entry(short.g(1).unwrap_or_default().to_vec()).or_default();
            for part in parts {
                if re!(r"^(?:solid|double|dashed|dotted|groove|ridge|inset|outset)$", "i").test(&part) {
                    continue;
                }
                let px = css_pixels(&part);
                if !px.is_nan() {
                    side.width = Some(px);
                } else {
                    side.color = Some(part);
                }
            }
            continue;
        }
        if let Some(long) = re!(r"^border-(left|right|top|bottom|inline-start|inline-end|block-start|block-end)-(width|color)$").exec(prop)
        {
            let side = sides.entry(long.g(1).unwrap_or_default().to_vec()).or_default();
            if eq(long.g(2).unwrap_or_default(), "width") {
                side.width = Some(css_pixels(trim(value)));
            } else {
                side.color = Some(value.clone());
            }
        }
    }
    sides
        .into_iter()
        .filter(|(_, s)| s.width.is_some_and(|w| w >= 3.0) && s.color.as_ref().is_some_and(|c| hued_css_color(c)))
        .map(|(name, _)| name)
        .collect()
}

pub fn css_card_box(decls: &[CssDecl]) -> bool {
    let has = |mut re: Re| {
        decls
            .iter()
            .any(|(prop, value)| re.test(prop) && !re!(r"^(?:0|0px|none|transparent)$", "i").test(trim(value)))
    };
    has(re!(r"^border-radius$")) || (has(re!(r"^padding(?:-|$)")) && has(re!(r"^(?:background(?:-color)?|box-shadow|elevation)$")))
}

pub fn css_declarations(body: &[u16]) -> Vec<CssDecl> {
    let mut out = Vec::new();
    for piece in split(body, w!(";")) {
        let colon = index_of(&piece, w!(":"));
        if colon == -1 {
            continue;
        }
        let prop = to_lower(trim(sub(&piece, 0, colon)));
        if !re!(r"^[a-z-]+$").test(&prop) {
            continue;
        }
        let value = replace(sub_from(&piece, colon + 1), &mut re!(r"!important", "i"), w!(""));
        out.push((prop, trim(&value).to_vec()));
    }
    out
}

pub fn js_style_declarations(body: &[u16]) -> Vec<CssDecl> {
    let mut out = Vec::new();
    let mut depth: i64 = 0;
    let mut flat = S::new();
    let mut i = 0;
    while i < body.len() {
        let c = body[i];
        let wide = (0xd800..0xdc00).contains(&c) && i + 1 < body.len() && (0xdc00..0xe000).contains(&body[i + 1]);
        let unit = if wide { &body[i..i + 2] } else { &body[i..i + 1] };
        let single = if wide { None } else { Some(c) };
        if one_of(single, "([{") {
            depth += 1;
        }
        if depth > 0 {
            flat.push(u16::from(b' '));
        } else {
            flat.extend_from_slice(unit);
        }
        if one_of(single, ")]}") {
            depth = 0.max(depth - 1);
        }
        i += unit.len();
    }
    for m in match_all(
        &flat,
        &re!(r#"(["']?)([A-Za-z]+)\1\s*:\s*(?:(["'`])([^"'`\n]*)\3|(-?\d*\.?\d+))"#, "g"),
    ) {
        let dashed = replace_fn(m.g(2).unwrap_or_default(), &mut re!(r"[A-Z]", "g"), |c| {
            cat(&[w!("-"), &to_lower(c.s())])
        });
        let prop = replace(&dashed, &mut re!(r"^border-(start|end)(?=-|$)"), w!("border-inline-$1"));
        let value = m.g(4).or(m.g(5)).map_or_else(|| s("undefined"), <[u16]>::to_vec);
        out.push((prop, value));
    }
    out
}

pub fn tailwind_default_accents() -> [&'static [u16]; 18] {
    [
        w!("6366F1"),
        w!("4F46E5"),
        w!("4338CA"),
        w!("8B5CF6"),
        w!("7C3AED"),
        w!("6D28D9"),
        w!("A855F7"),
        w!("9333EA"),
        w!("7E22CE"),
        w!("615FFF"),
        w!("4F39F6"),
        w!("432DD7"),
        w!("8E51FF"),
        w!("7F22FE"),
        w!("7008E7"),
        w!("AD46FF"),
        w!("9810FA"),
        w!("8200DB"),
    ]
}

pub fn is_default_accent(hex: &[u16]) -> bool {
    let rgb = |h: &[u16]| [0, 2, 4].map(|i| parse_int(sub(h, i, i + 2), 16));
    let [r, g, b] = rgb(hex);
    tailwind_default_accents().iter().any(|t| {
        let [tr, tg, tb] = rgb(t);
        let (dr, dg, db) = (r - tr, g - tg, b - tb);
        (dr * dr + dg * dg + db * db).sqrt() <= 20.0
    })
}

pub fn flat_css_color(value: &[u16]) -> Option<S> {
    let stripped = replace(value, &mut re!(r"!important", "i"), w!(""));
    let v = trim(&stripped);
    if re!(r"^#[\da-f]{3,8}$", "i").test(v) {
        return hex_colors(v, "css").into_iter().next();
    }
    if re!(r"^(?:rgba?|hsla?|oklch|oklab)\([^()]*\)$", "i").test(v) {
        return css_function_colors(v).into_iter().next();
    }
    if re!(r"^\d+(?:\.\d+)?(?:deg)?\s+\d+(?:\.\d+)?%\s+\d+(?:\.\d+)?%$").test(v) {
        return css_function_colors(&cat(&[w!("hsl("), v, w!(")")])).into_iter().next();
    }
    None
}

pub fn css_custom_properties(css: &[u16]) -> IndexMap<S, S> {
    let mut props = IndexMap::new();
    for m in matches(&re!(r"(?<![\w-])--([\w-]+)\s*:\s*([^;{}]*)"), css) {
        let name = m.g(1).unwrap_or_default();
        if !props.contains_key(name) {
            props.insert(name.to_vec(), trim(m.g(2).unwrap_or_default()).to_vec());
        }
    }
    props
}

pub fn resolve_css_vars(value: &[u16], props: &IndexMap<S, S>) -> S {
    let mut v = value.to_vec();
    let mut depth = 0;
    while depth < 3 && v.len() < 2000 && includes(&v, w!("var(")) {
        v = replace_fn(&v, &mut re!(r"var\(\s*--([\w-]+)\s*(?:,\s*([^()]*))?\)", "g"), |m| {
            if let Some(p) = props.get(m.g(1).unwrap_or_default()) {
                return p.clone();
            }
            m.g(2).unwrap_or(m.s()).to_vec()
        });
        depth += 1;
    }
    v
}

pub fn last_declaration<'a>(decls: &'a [CssDecl], prop: &[u16]) -> Option<&'a [u16]> {
    decls.iter().rev().find(|(p, _)| p == prop).map(|(_, v)| v.as_slice())
}

#[allow(clippy::type_complexity)]
pub fn each_selector_rule(css: &[u16], on_rule: &mut dyn FnMut(&[u16], &[CssDecl], &StyleRule)) -> IndexMap<S, SelectorDecls> {
    let mut seen: IndexMap<S, SelectorDecls> = IndexMap::new();
    let mut spent: i64 = 0;
    for rule in style_rules(css, false) {
        if starts_with(&rule.prelude, w!("@")) || !rule.conditions.is_empty() {
            continue;
        }
        let decls = css_declarations(sub(css, rule.start, rule.end));
        if decls.is_empty() {
            continue;
        }
        for raw in split_css_value(&nested_selector(&rule), ',') {
            let pseudo = replace(&raw, &mut re!(r"::?(before|after)\b", "gi"), w!("::$1"));
            let spaced = replace(&pseudo, &mut re!(r"\s+", "g"), w!(" "));
            let selector = trim(&spaced).to_vec();
            let all = seen.entry(selector.clone()).or_default();
            let rules = all.rules;
            all.rules += 1;
            if rules >= 32 {
                continue;
            }
            all.decls.extend(decls.iter().cloned());
            spent += all.decls.len() as i64;
            if spent > 1_000_000 {
                return seen;
            }
            on_rule(&selector, &all.decls, &rule);
        }
    }
    seen
}

pub fn pale_tint(value: &[u16]) -> bool {
    for m in matches(
        &re!(
            r"#[\da-f]{6}([\da-f]{2})\b|\b(?:rgba?|hsla?)\([^()]*?[,/]\s*(\d*\.?\d+)(%?)\s*\)",
            "i"
        ),
        value,
    ) {
        let alpha = match m.g(1).filter(|a| !a.is_empty()) {
            Some(a) => parse_int(a, 16) / 255.0,
            None => to_number(&group(&m, 2)) / if m.g(3).is_some_and(|p| !p.is_empty()) { 100.0 } else { 1.0 },
        };
        let mut colors = hex_colors(m.s(), "css");
        colors.extend(css_function_colors(m.s()));
        let color = colors.into_iter().next();
        if (0.04..=0.25).contains(&alpha) && color.as_ref().is_some_and(|c| !c.is_empty() && is_saturated(c)) {
            return true;
        }
    }
    if let Some(mix) = re!(
        r"color-mix\(\s*in\s+[\w-]+\s*,\s*([^,()]+(?:\([^()]*\))?)\s+(\d{1,3}(?:\.\d+)?)%\s*,\s*(?:transparent|white|#fff(?:fff)?)\s*\)",
        "i"
    )
    .exec(value)
    {
        let pct = to_number(&group(&mix, 2));
        if (4.0..=25.0).contains(&pct) && hued_css_color(&group(&mix, 1)) {
            return true;
        }
    }
    if re!(r#"\bvar\(\s*--color-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|100)\s*\)|\btheme\(\s*["']?(?:colors\.(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)\.(?:50|100)|--color-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|100))["']?\s*\)"#, "i").test(value) {
        return true;
    }
    let mut colors = hex_colors(value, "css");
    colors.extend(css_function_colors(value));
    colors.iter().any(|hex| {
        let Hsl { s, l, .. } = hex_to_hsl(hex);
        s >= 0.25 && (0.85..0.985).contains(&l)
    })
}

pub fn css_icon_tile(decls: &[CssDecl], props: &IndexMap<S, S>) -> bool {
    let get = |prop: &str| {
        to_lower(trim(&resolve_css_vars(
            last_declaration(decls, &s(prop)).unwrap_or_default(),
            props,
        )))
    };
    let or = |a: S, b: &str| if a.is_empty() { get(b) } else { a };
    let width = css_pixels(&or(get("width"), "inline-size"));
    if !(28.0..=56.0).contains(&width) || css_pixels(&or(get("height"), "block-size")) != width {
        return false;
    }
    let radius_parts = split_re(&get("border-radius"), &re!(r"\s+"));
    let radius = css_pixels(&radius_parts[0]);
    if !(radius >= 4.0 && radius < width / 2.0) {
        return false;
    }
    if !re!(r"^(?:inline-)?(?:flex|grid)$").test(&get("display")) {
        return false;
    }
    if !eq(&get("align-items"), "center")
        && !eq(&get("justify-content"), "center")
        && !eq(&get("place-items"), "center")
        && !eq(&get("place-content"), "center")
    {
        return false;
    }
    ["background", "background-color", "background-image"]
        .iter()
        .any(|prop| pale_tint(&get(prop)))
}

pub fn css_blob(body: &[u16]) -> bool {
    if !re!(r"(?<![\w-])position\s*:\s*(?:absolute|fixed)\b", "i").test(body) {
        return false;
    }
    if !re!(r"(?<![\w-])border-radius\s*:\s*(?:50%|100%|(?:\d{3,}(?:\.\d+)?px)\b)", "i").test(body) {
        return false;
    }
    let blur = re!(r#"(?<![\w-])filter\s*:\s*[^;{}]*?\bblur\(\s*(?:(\d+(?:\.\d+)?)(px|rem|em)|var\(\s*--blur-[23]xl\s*\)|theme\(\s*["']?(?:blur\.[23]xl|--blur-[23]xl)["']?\s*\))\s*\)"#, "i").exec(body);
    let blur_px = match &blur {
        Some(b) => match b.g(1).filter(|n| !n.is_empty()) {
            Some(n) => {
                to_number(n)
                    * if eq(&to_lower(b.g(2).unwrap_or_default()), "px") {
                        1.0
                    } else {
                        16.0
                    }
            }
            None => 40.0,
        },
        None => 0.0,
    };
    if blur.is_none() || blur_px < 40.0 {
        return false;
    }
    let bgs: Vec<S> = matches(&re!(r"(?<![\w-])background(?:-color|-image)?\s*:\s*([^;{}]+)", "gi"), body)
        .map(|b| group(&b, 1))
        .collect();
    let tinted = |v: &S| {
        let mut colors = hex_colors(v, "css");
        colors.extend(css_function_colors(v));
        colors.iter().any(|h| is_saturated(h)) || slop_color_name().test(v)
    };
    bgs.iter().any(tinted)
}

pub fn pseudo_stripe(decls: &[CssDecl]) -> bool {
    let get = |prop: &str| last_declaration(decls, &s(prop)).map(|v| to_lower(trim(v)));
    if get("position").is_none_or(|p| !eq(&p, "absolute")) {
        return false;
    }
    let mut top = get("top").or_else(|| get("inset-block-start"));
    let mut right = get("right").or_else(|| get("inset-inline-end"));
    let mut bottom = get("bottom").or_else(|| get("inset-block-end"));
    let mut left = get("left").or_else(|| get("inset-inline-start"));
    if let Some(inset) = get("inset").map(|v| split_re(&v, &re!(r"\s+"))) {
        let t = inset[0].clone();
        let r = inset.get(1).cloned().unwrap_or_else(|| t.clone());
        let b = inset.get(2).cloned().unwrap_or_else(|| t.clone());
        let l = inset.get(3).cloned().unwrap_or_else(|| r.clone());
        top.get_or_insert(t);
        right.get_or_insert(r);
        bottom.get_or_insert(b);
        left.get_or_insert(l);
    }
    let zero = |v: &Option<S>| v.as_ref().is_some_and(|v| re!(r"^0(?:px|rem|em|%)?$").test(v));
    let thick = |v: Option<S>| {
        let px = css_pixels(&v.unwrap_or_default());
        (3.0..=8.0).contains(&px)
    };
    let full = |prop: &str| get(prop).is_some_and(|v| eq(&v, "100%"));
    let vertical = zero(&left) != zero(&right) && ((zero(&top) && zero(&bottom)) || full("height")) && thick(get("width"));
    let horizontal = zero(&top) != zero(&bottom) && ((zero(&left) && zero(&right)) || full("width")) && thick(get("height"));
    if !vertical && !horizontal {
        return false;
    }
    ["background", "background-color", "background-image"]
        .iter()
        .any(|prop| last_declaration(decls, &s(prop)).is_some_and(hued_css_color))
}

pub fn ui_text_setter() -> Re {
    re!(r#"\b(?:setTitle|setText)\s*\(\s*(["'])((?:(?!\1)[^\\\n]|\\.)*)\1"#, "g")
}

pub fn ui_text_attribute() -> Re {
    re!(
        r#"(?<![\w-])(?<!\b(?:const|let|var|this\.)\s*)(?:title|label|description|subtitle|caption|helperText|helper-text|hint|message|tagline|heading|subheading|eyebrow|footnote|cta|text|aria-label)\s*=\s*(?:"([^"\n]*)"|'([^'\n]*)'|\{\s*(["'`])((?:(?!\3)[^\\\n]|\\.)*)\3\s*\})"#,
        "g"
    )
}

pub fn ui_text_key() -> Re {
    re!(
        r#"(?<![\w$.-])(?:title|label|description|subtitle|caption|message|tagline|heading|subheading|eyebrow|footnote|cta|text|body|note)\s*:\s*(["'`])((?:(?!\1)[^\\\n]|\\.)*)\1"#,
        "g"
    )
}

pub fn ui_text_call() -> Re {
    re!(
        r#"\b(?:Text|Label|Button|navigationTitle|Tooltip|Section|Toggle|NavigationLink|Link|Menu|Picker)\s*\(\s*(?:text\s*=\s*)?(["'])((?:(?!\1)[^\\\n]|\\.)*)\1"#,
        "g"
    )
}

thread_local! {
    pub static UI_TEXT_RUNS_CACHE: RefCell<UiTextRunsCache> = RefCell::new(UiTextRunsCache::default());
}

pub fn ui_text_runs(code: &[u16], stack: &str) -> Rc<Vec<UiTextRun>> {
    let cached = UI_TEXT_RUNS_CACHE.with(|c| {
        let c = c.borrow();
        let same = c.code.as_deref().is_some_and(|stored| crate::js::same_text(stored, c.epoch, code));
        if same && c.stack.as_deref() == Some(stack) {
            c.runs.clone()
        } else {
            None
        }
    });
    if let Some(runs) = cached {
        return runs;
    }
    let runs = Rc::new(read_ui_text_runs(code, stack));
    UI_TEXT_RUNS_CACHE.with(|c| {
        *c.borrow_mut() = UiTextRunsCache {
            code: Some(code.to_vec()),
            epoch: crate::js::pin_epoch(code),
            stack: Some(stack.to_string()),
            runs: Some(runs.clone()),
        };
    });
    runs
}

pub fn tag_before(markup: &[u16], idx: i64) -> Option<S> {
    let open = last_index_of_from(markup, w!("<"), idx);
    if open == -1 {
        return None;
    }
    let name = re!(r"^<(\/?)([A-Za-z][\w:.-]*)").exec(sub(markup, open, open + 60))?;
    let tag = name.g(2).unwrap_or_default();
    if name.g(1).is_some_and(|g| !g.is_empty()) {
        Some(cat(&[w!("/"), tag]))
    } else {
        Some(tag.to_vec())
    }
}

fn has_letter(text: &[u16]) -> bool {
    re!(r"\p{L}", "u").test(text)
}

pub fn read_ui_text_runs(code: &[u16], stack: &str) -> Vec<UiTextRun> {
    let mut runs = Vec::new();
    if stack == "css" {
        return runs;
    }
    if stack == "localized" {
        for lit in string_literals(code, "js", StringLiteralsOpts::default()) {
            runs.push(UiTextRun {
                start: lit.from,
                text: lit.contents,
                tag: None,
                kind: UiTextKind::Resource,
                escapes: None,
            });
        }
        return runs;
    }
    let mut markup = code.to_vec();
    if stack == "web" {
        markup = replace_fn(&markup, &mut re!(r"(<(script|style)\b[^>]*>)([\s\S]*?)(<\/\2\s*>)", "gi"), |m| {
            cat(&[
                m.g(1).unwrap_or_default(),
                &blank_kept_newlines(m.g(3).unwrap_or_default()),
                m.g(4).unwrap_or_default(),
            ])
        });
        markup = replace_fn(&markup, &mut re!(r"^---\n[\s\S]*?\n---(?=\n)"), |m| blank_kept_newlines(m.s()));
    }
    for m in matches(&re!(r"(?<![=-])>([^<>{}]+)(?=[<{])|\}([^<>{}]+)(?=<)"), &markup) {
        let text = m.g(1).or(m.g(2)).map_or_else(|| s("undefined"), <[u16]>::to_vec);
        if !has_letter(&text) {
            continue;
        }
        let tag = if m.g(1).is_some() { tag_before(&markup, m.idx()) } else { None };
        runs.push(UiTextRun {
            start: m.idx() + 1,
            text,
            tag,
            kind: UiTextKind::Markup,
            escapes: None,
        });
    }
    if stack == "xml" {
        runs.extend(android_text_runs(code));
        sort_by(&mut runs, |a, b| (a.start - b.start) as f64);
        return runs;
    }
    for m in matches(&re!(r#">\s*\{\{?\s*(["'`])((?:(?!\1)[^\\\n]|\\.)*)\1\s*\}\}?\s*<"#), &markup) {
        let text = group(&m, 2);
        if !has_letter(&text) || includes(&text, w!("${")) {
            continue;
        }
        runs.push(UiTextRun {
            start: m.idx() + index_of(m.s(), &group(&m, 1)) + 1,
            text,
            tag: tag_before(&markup, m.idx()),
            kind: UiTextKind::Literal,
            escapes: Some(true),
        });
    }
    let mut res = vec![ui_text_attribute(), ui_text_key(), ui_text_call()];
    if stack == "swift" || stack == "kotlin" {
        res.push(ui_text_setter());
    }
    for (k, re) in res.iter().enumerate() {
        let attribute = k == 0;
        let found: Vec<M> = if attribute {
            ui_text_attribute_matches(code)
        } else {
            matches(re, code).collect()
        };
        for m in found {
            let text = if attribute { m.g(1).or(m.g(2)).or(m.g(4)) } else { m.g(2) };
            let Some(text) = text else {
                continue;
            };
            if !has_letter(text) {
                continue;
            }
            let escapes = !attribute || m.g(4).is_some();
            runs.push(UiTextRun {
                start: m.idx() + index_of(m.s(), text),
                text: text.to_vec(),
                tag: None,
                kind: if k == 1 { UiTextKind::Key } else { UiTextKind::Literal },
                escapes: Some(escapes),
            });
        }
    }
    sort_by(&mut runs, |a, b| (a.start - b.start) as f64);
    runs
}

fn ui_text_attribute_matches(code: &[u16]) -> Vec<M> {
    let mut candidates = re!(
        r"(?:title|label|description|subtitle|caption|helperText|helper-text|hint|message|tagline|heading|subheading|eyebrow|footnote|cta|text|aria-label)\s*=",
        "g"
    );
    let mut full = Re::new(ui_text_attribute().source(), "y");
    let mut out = Vec::new();
    while let Some(c) = candidates.exec(code) {
        let at = c.index;
        match full.exec_at(code, at).filter(|m| m.index == at) {
            Some(m) => {
                candidates.last_index = m.end;
                out.push(m);
            }
            None => candidates.last_index = at + 1,
        }
    }
    out
}

pub fn android_text_runs(code: &[u16]) -> Vec<UiTextRun> {
    let mut ret = Vec::new();
    for m in matches(&re!(r#"\bandroid:text\s*=\s*(?:"([^"]*)"|'([^']*)')"#), code) {
        let text = m.g(1).or(m.g(2)).map_or_else(|| s("undefined"), <[u16]>::to_vec);
        if re!(r"^\s*[@?]").test(&text) || !has_letter(&text) {
            continue;
        }
        ret.push(UiTextRun {
            start: m.idx() + index_of(m.s(), &text),
            text,
            tag: None,
            kind: UiTextKind::Literal,
            escapes: None,
        });
    }
    ret
}

pub fn theme_icon_tile(tag: &[u16]) -> bool {
    if re!(r#"\svariant\s*=\s*\{?\s*["'`](?:outline|transparent|white|default)["'`]"#).test(tag) {
        return false;
    }
    let Some(size) = re!(r#"\ssize\s*=\s*(?:["'`]([^"'`]*)["'`]|\{\s*(?:["'`]([^"'`]*)["'`]|(\d+))\s*\})"#).exec(tag) else {
        return true;
    };
    let val = size
        .g(1)
        .or(size.g(2))
        .or(size.g(3))
        .map_or_else(|| s("undefined"), <[u16]>::to_vec);
    if re!(r"^(?:md|lg|xl)$").test(&val) {
        return true;
    }
    re!(r"^\d+$").test(&val) && to_number(&val) >= 28.0 && to_number(&val) <= 56.0
}

thread_local! {
    pub static CODE_SAMPLE_CACHE: RefCell<CodeSampleCache> = RefCell::new(CodeSampleCache::default());
}

pub fn inside_code_sample_fast(code: &[u16], index: i64) -> bool {
    CODE_SAMPLE_CACHE.with(|cache| {
        let mut cache = cache.borrow_mut();
        if !cache
            .code
            .as_deref()
            .is_some_and(|stored| crate::js::same_text(stored, cache.epoch, code))
        {
            let mut events = CodeSampleEvents::default();
            for m in match_all(code, &re!(r"<(\/?)(code|pre)(?=[\s>])", "gi")) {
                let entry = (m.idx(), m.g(1).is_none_or(|g| g.is_empty()));
                if eq(&to_lower(m.g(2).unwrap_or_default()), "code") {
                    events.code.push(entry);
                } else {
                    events.pre.push(entry);
                }
            }
            *cache = CodeSampleCache {
                code: Some(code.to_vec()),
                epoch: crate::js::pin_epoch(code),
                events: Some(events),
            };
        }
        let events = cache.events.as_ref().expect("events are set above");
        [&events.code, &events.pre].iter().any(|list| {
            let mut lo: i64 = 0;
            let mut hi: i64 = list.len() as i64 - 1;
            let mut last: i64 = -1;
            while lo <= hi {
                let mid = (lo + hi) >> 1;
                if list[mid as usize].0 < index {
                    last = mid;
                    lo = mid + 1;
                } else {
                    hi = mid - 1;
                }
            }
            last != -1 && list[last as usize].1
        })
    })
}

pub fn shown_run(code: &[u16], stack: &str, index: i64) -> bool {
    !inside_code_sample_fast(code, index) && !inside_log_call(code, index, stack)
}

pub fn sequence_sign() -> Re {
    re!(
        r"\bsteps?\b|\bstages?\b|\bphases?\b|how it works|getting started|\binstall|\bset ?up\b|onboarding|\bprocess\b|\bworkflow|\btimeline|\broadmap|<ol\b|<Stepper|<Steps?\b|\bchapters?\b|\blessons?\b|\bepisodes?\b|\btrack ?list|\bagenda|\bschedule|\brank|\bleaderboard|\bmodules?\b",
        "i"
    )
}

pub fn rendered_conditionally(code: &[u16], open: i64, own_tag: &[u16]) -> bool {
    if re!(r"\s(?:v-if|v-else-if|v-else|v-show|\*ngIf|x-if|x-show|:hidden|\[hidden\]|hidden)(?=[\s=/>])").test(own_tag) {
        return true;
    }
    let before = sub(code, 0.max(open - 300), open);
    if re!(r"(?:&&|\|\||\?|:)\s*\(?\s*$").test(before) {
        return true;
    }
    if re!(r"(?:&&|\?)\s*\(?\s*<").test(before) {
        return true;
    }
    let window = sub(code, 0.max(open - 1500), open);
    let openers = match_all(
        window,
        &re!(
            r"\{#if\b|\{\{#(?:if|unless)\b|\{%-?\s*(?:if|unless)\b|@if\b|<%-?\s*(?:if|unless)\b|\bv-if\b|\*ngIf\b",
            "g"
        ),
    );
    let Some(last_open) = openers.last().map(M::idx) else {
        return false;
    };
    let closers = match_all(
        window,
        &re!(
            r"\{\/if\}|\{\{\/(?:if|unless)\}\}|\{%-?\s*end(?:if|unless)\b|@endif\b|<%-?\s*end\b",
            "g"
        ),
    );
    let last_close = closers.last().map_or(-1, M::idx);
    last_open > last_close
}

pub fn skip_type_arguments(text: &[u16], at: i64) -> i64 {
    if !is(text, at, '<') {
        return at;
    }
    let mut depth = 0;
    let mut quote: Option<u16> = None;
    let mut i = at;
    while i < text.len() as i64 {
        let c = text[i as usize];
        if let Some(q) = quote {
            if c == u16::from(b'\\') {
                i += 1;
            } else if c == q {
                quote = None;
            }
        } else if c == u16::from(b'\'') || c == u16::from(b'"') || c == u16::from(b'`') {
            quote = Some(c);
        } else if c == u16::from(b'=') && is(text, i + 1, '>') {
            i += 1;
        } else if c == u16::from(b'<') {
            depth += 1;
        } else if c == u16::from(b'>') {
            depth -= 1;
            if depth == 0 {
                return i + 1;
            }
        }
        i += 1;
    }
    -1
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::js::json::{self, Obj, Value};

    fn st(v: &Value) -> S {
        v.as_str().unwrap().to_vec()
    }
    fn stack(v: &Value) -> String {
        lossy(v.as_str().unwrap())
    }
    fn n(v: &Value) -> i64 {
        match v {
            Value::Num(x) => *x as i64,
            _ => panic!("number expected"),
        }
    }
    fn strs(v: &Value) -> Vec<S> {
        v.as_arr().unwrap().iter().map(st).collect()
    }
    fn pairs(v: &Value) -> Vec<(S, S)> {
        v.as_arr()
            .unwrap()
            .iter()
            .map(|p| {
                let a = p.as_arr().unwrap();
                (st(&a[0]), st(&a[1]))
            })
            .collect()
    }
    fn vb(x: bool) -> Value {
        Value::Bool(x)
    }
    fn vi(x: i64) -> Value {
        Value::Num(x as f64)
    }
    fn vos(x: Option<S>) -> Value {
        x.map_or(Value::Null, Value::Str)
    }
    fn vstrs(x: Vec<S>) -> Value {
        Value::Arr(x.into_iter().map(Value::Str).collect())
    }
    fn vpairs(x: &[(S, S)]) -> Value {
        Value::Arr(
            x.iter()
                .map(|(p, v)| Value::Arr(vec![Value::Str(p.clone()), Value::Str(v.clone())]))
                .collect(),
        )
    }
    fn vruns(x: &[UiTextRun]) -> Value {
        Value::Arr(
            x.iter()
                .map(|r| {
                    let mut o = Obj::new();
                    o.set("start", vi(r.start));
                    o.set("text", Value::Str(r.text.clone()));
                    o.set("tag", vos(r.tag.clone()));
                    let kind = match r.kind {
                        UiTextKind::Markup => "markup",
                        UiTextKind::Resource => "resource",
                        UiTextKind::Literal => "literal",
                        UiTextKind::Key => "key",
                    };
                    o.set("kind", Value::str(kind));
                    if let Some(e) = r.escapes {
                        o.set("escapes", vb(e));
                    }
                    Value::Obj(o)
                })
                .collect(),
        )
    }

    fn run(input: &Value) -> Value {
        let all = input.as_arr().unwrap();
        let f = lossy(all[0].as_str().unwrap());
        let a = &all[1..];
        match f.as_str() {
            "isBackgroundSafeArea" => vb(is_background_safe_area(&st(&a[0]), n(&a[1]))),
            "shadowTokens" => vstrs(shadow_tokens(&st(&a[0]))),
            "glowLayers" => vstrs(glow_layers(&st(&a[0]), &stack(&a[1]))),
            "isGlowValue" => vb(is_glow_value(&st(&a[0]), &stack(&a[1]))),
            "lowerHtmlNames" => Value::Str(lower_html_names(&st(&a[0]), &st(&a[1]))),
            "budgetedTagEnd" => {
                let budget = Budget::new();
                let mut seen = Vec::new();
                let mut on = |x: i64, y: i64| seen.push(Value::Arr(vec![vi(x), vi(y)]));
                let r = budgeted_tag_end(&st(&a[0]), n(&a[1]), &budget, Some(&mut on));
                Value::Arr(vec![vi(r), vi(budget.get()), Value::Arr(seen)])
            }
            "mapsToList" => vb(maps_to_list(&st(&a[0]), matches!(a[1], Value::Bool(true)))),
            "ownScrollViewMaps" => {
                let budget = Budget::new();
                let r = own_scroll_view_maps(&st(&a[0]), n(&a[1]), &budget);
                Value::Arr(vec![vb(r), vi(budget.get())])
            }
            "hasHorizontalArg" => vb(has_horizontal_arg(&st(&a[0]))),
            "eagerDartChildren" => vb(eager_dart_children(&st(&a[0]))),
            "shrinkWrapDartBuilder" => vb(shrink_wrap_dart_builder(&st(&a[0]))),
            "dartCollectionSyntax" => Value::Str(dart_collection_syntax(&st(&a[0]))),
            "eagerDartSliverItem" => vb(eager_dart_sliver_item(&st(&a[0]), n(&a[1]))),
            "eagerDartSliverChildren" => vb(eager_dart_sliver_children(&st(&a[0]), n(&a[1]))),
            "eagerCustomScrollSliver" => vb(eager_custom_scroll_sliver(&st(&a[0]))),
            "maskStrings" => Value::Str(mask_strings(&st(&a[0]), &stack(&a[1]))),
            "blankResourceMetadata" => Value::Str(blank_resource_metadata(&st(&a[0]))),
            "firstHit" => {
                let attr = Re::new(&st(&a[1]), &stack(&a[2]));
                let re = Re::new(&st(&a[3]), &stack(&a[4]));
                first_hit(&st(&a[0]), &attr, &re).map_or(Value::Null, vi)
            }
            "skipSpaces" => vi(skip_spaces(&st(&a[0]), n(&a[1]))),
            "withoutLazyBodies" => {
                let budget = Budget::new();
                let r = without_lazy_bodies(&st(&a[0]), Some(&budget));
                Value::Arr(vec![Value::Str(r), vi(budget.get())])
            }
            "blankLiterals" => Value::Str(blank_literals(&st(&a[0]), &stack(&a[1]), matches!(a[2], Value::Bool(true)))),
            "tailwindSlopStops" => vb(tailwind_slop_stops(&st(&a[0]), &stack(&a[1]))),
            "revealTags" => Value::Arr(
                reveal_tags(&st(&a[0]))
                    .into_iter()
                    .map(|(t, name)| {
                        let mut o = Obj::new();
                        o.set("start", vi(t.start));
                        o.set("text", Value::Str(t.text));
                        Value::Arr(vec![Value::Obj(o), Value::Str(name)])
                    })
                    .collect(),
            ),
            "ownerTagName" => vos(owner_tag_name(&st(&a[0]), n(&a[1]))),
            "paddedByWholeViewInsets" => vb(padded_by_whole_view_insets(&st(&a[0]))),
            "tailwindStripe" => vos(tailwind_stripe(&strs(&a[0]))),
            "bootstrapStripe" => vos(bootstrap_stripe(&strs(&a[0]))),
            "tailwindBox" => vb(tailwind_box(&strs(&a[0]))),
            "huedCssColor" => vb(hued_css_color(&st(&a[0]))),
            "cssPixels" => {
                let x = css_pixels(&st(&a[0]));
                if x.is_nan() { Value::str("NaN") } else { Value::Num(x) }
            }
            "thickHuedSides" => vstrs(thick_hued_sides(&pairs(&a[0]))),
            "cssCardBox" => vb(css_card_box(&pairs(&a[0]))),
            "cssDeclarations" => vpairs(&css_declarations(&st(&a[0]))),
            "jsStyleDeclarations" => vpairs(&js_style_declarations(&st(&a[0]))),
            "isDefaultAccent" => vb(is_default_accent(&st(&a[0]))),
            "flatCssColor" => vos(flat_css_color(&st(&a[0]))),
            "cssCustomProperties" => vpairs(&css_custom_properties(&st(&a[0])).into_iter().collect::<Vec<_>>()),
            "resolveCssVars" => Value::Str(resolve_css_vars(&st(&a[0]), &pairs(&a[1]).into_iter().collect())),
            "lastDeclaration" => last_declaration(&pairs(&a[0]), &st(&a[1])).map_or(Value::Undefined, |v| Value::Str(v.to_vec())),
            "eachSelectorRule" => {
                let mut calls = Vec::new();
                let mut on = |sel: &[u16], d: &[CssDecl], r: &StyleRule| {
                    calls.push(Value::Arr(vec![Value::Str(sel.to_vec()), vpairs(d), vi(r.start)]))
                };
                let seen = each_selector_rule(&st(&a[0]), &mut on);
                let seen = seen
                    .into_iter()
                    .map(|(k, v)| Value::Arr(vec![Value::Str(k), vpairs(&v.decls), vi(v.rules)]))
                    .collect();
                Value::Arr(vec![Value::Arr(calls), Value::Arr(seen)])
            }
            "paleTint" => vb(pale_tint(&st(&a[0]))),
            "cssIconTile" => vb(css_icon_tile(&pairs(&a[0]), &pairs(&a[1]).into_iter().collect())),
            "cssBlob" => vb(css_blob(&st(&a[0]))),
            "pseudoStripe" => vb(pseudo_stripe(&pairs(&a[0]))),
            "uiTextRuns" => vruns(&ui_text_runs(&st(&a[0]), &stack(&a[1]))),
            "readUiTextRuns" => vruns(&read_ui_text_runs(&st(&a[0]), &stack(&a[1]))),
            "androidTextRuns" => vruns(&android_text_runs(&st(&a[0]))),
            "tagBefore" => vos(tag_before(&st(&a[0]), n(&a[1]))),
            "themeIconTile" => vb(theme_icon_tile(&st(&a[0]))),
            "insideCodeSampleFast" => vb(inside_code_sample_fast(&st(&a[0]), n(&a[1]))),
            "shownRun" => vb(shown_run(&st(&a[0]), &stack(&a[1]), n(&a[2]))),
            "renderedConditionally" => vb(rendered_conditionally(&st(&a[0]), n(&a[1]), &st(&a[2]))),
            "skipTypeArguments" => vi(skip_type_arguments(&st(&a[0]), n(&a[1]))),
            _ => panic!("no case runner for {f}"),
        }
    }

    #[test]
    fn matches_the_javascript() {
        let mut failed = Vec::new();
        for (input, expected) in CASES {
            let value = json::parse_str(input).unwrap();
            let got = json::stringify(&run(&value), 0).map_or_else(|| "undefined".to_string(), |t| lossy(&t));
            let want = json::stringify(&json::parse_str(expected).unwrap_or(Value::Undefined), 0)
                .map_or_else(|| "undefined".to_string(), |t| lossy(&t));
            if got != want {
                failed.push(format!("{input}\n  want {want}\n  got  {got}"));
            }
        }
        assert!(
            failed.is_empty(),
            "{} of {} cases differ:\n{}",
            failed.len(),
            CASES.len(),
            failed.join("\n")
        );
    }

    #[test]
    fn ui_text_runs_reuses_the_last_result() {
        let code = s("<p>Héllo 😀</p>");
        let first = ui_text_runs(&code, "web");
        let again = ui_text_runs(&code.clone(), "web");
        assert!(Rc::ptr_eq(&first, &again));
        let other = ui_text_runs(&code, "js");
        assert!(!Rc::ptr_eq(&first, &other));
        let back = ui_text_runs(&code, "web");
        assert!(!Rc::ptr_eq(&first, &back));
        assert_eq!(*first, *back);
    }

    #[test]
    fn code_sample_cache_follows_the_code() {
        let a = s("<pre>x</pre> y");
        let b = s("<p>x</p> <pre>y");
        assert!(inside_code_sample_fast(&a, 6));
        assert!(!inside_code_sample_fast(&b, 6));
        assert!(inside_code_sample_fast(&b, 14));
        assert!(!inside_code_sample_fast(&a, 13));
    }

    #[test]
    fn first_hit_with_a_global_regex() {
        let attr = re!(r#"(\w+)=("[^"]*")"#);
        let hit = re!(r"e", "g");
        assert_eq!(first_hit(&s(r#"a="xxe" b="e""#), &attr, &hit), Some(5));
    }

    #[test]
    fn project_relative_finds_the_nearest_package_json() {
        let root = std::env::temp_dir().join(format!("h4-project-relative-{}", std::process::id()));
        std::fs::create_dir_all(root.join("pkg/src/deep")).unwrap();
        std::fs::write(root.join("pkg/package.json"), "{}").unwrap();
        let base = crate::js::path::from_os(&root);
        let at = |rest: &str| cat(&[&base, &s(rest)]);
        assert_eq!(project_relative(&at("/pkg/src/deep/a.tsx")), s("src/deep/a.tsx"));
        assert_eq!(project_relative(&at("/pkg/src/../b.js")), s("b.js"));
        assert_eq!(project_relative(&at("/loose.js")), at("/loose.js"));
        assert_eq!(project_relative(&at("/pkg/./x/\u{e9}\u{1f600}.js")), s("x/\u{e9}\u{1f600}.js"));
        std::fs::remove_dir_all(&root).unwrap();
    }

    const CASES: &[(&str, &str)] = &[
        (r##"["isBackgroundSafeArea","{}\n",1]"##, r##"false"##),
        (r##"["isBackgroundSafeArea","AsyncImage(url: url)\n",21]"##, r##"true"##),
        (r##"["isBackgroundSafeArea","{}\r\n",3]"##, r##"false"##),
        (
            r##"["isBackgroundSafeArea","<label>\u53d1\u751f\u9519\u8bef\u65f6",17]"##,
            r##"false"##,
        ),
        (r##"["isBackgroundSafeArea","<p>By Ana \u00b7 5",0]"##, r##"false"##),
        (r##"["isBackgroundSafeArea",").t\u00e9st(pag\u00e9), ",19]"##, r##"false"##),
        (r##"["isBackgroundSafeArea","Log.d(TAG, \"\ud83d\ude80 ",20]"##, r##"false"##),
        (r##"["isBackgroundSafeArea","Text(\"\ud83d\udd25 \\(stre",3]"##, r##"false"##),
        (r##"["isBackgroundSafeArea","<span>\ud83d\ude80</span>\n",21]"##, r##"false"##),
        (r##"["isBackgroundSafeArea","{\"tagline\": \"\ud83d\ude80",2]"##, r##"false"##),
        (r##"["isBackgroundSafeArea"," }\", 0), \"{ \ud83d\ude00: ",15]"##, r##"false"##),
        (r##"["isBackgroundSafeArea","<p>{post.date} \u00b7 {",-3]"##, r##"false"##),
        (r##"["isBackgroundSafeArea","track\u00e9d-caps-lab\u00e9l:6",0]"##, r##"false"##),
        (
            r##"["isBackgroundSafeArea","h\u00f6v\u00e9r:-translat\u00e9-y-1",0]"##,
            r##"false"##,
        ),
        (r##"["isBackgroundSafeArea","<Text>\ud83d\ude80 Fast</Text>",15]"##, r##"false"##),
        (r##"["isBackgroundSafeArea","    ( \u2705 Saved profile",1]"##, r##"false"##),
        (r##"["lowerHtmlNames","{}\n","x.html"]"##, r##""{}\n""##),
        (r##"["lowerHtmlNames","unvirtuali","x.html"]"##, r##""unvirtuali""##),
        (r##"["lowerHtmlNames","const c = ","x.html"]"##, r##""const c = ""##),
        (r##"["lowerHtmlNames"," ${attribu","x.html"]"##, r##"" ${attribu""##),
        (r##"["lowerHtmlNames","lucide:wan","x.html"]"##, r##""lucide:wan""##),
        (r##"["lowerHtmlNames","outline: .","x.html"]"##, r##""outline: .""##),
        (r##"["lowerHtmlNames","    <Text>","x.html"]"##, r##""    <Text>""##),
        (r##"["lowerHtmlNames","<q-badge>3","x.html"]"##, r##""<q-badge>3""##),
        (
            r##"["lowerHtmlNames","Log.d(TAG, \"\ud83d\ude80 ","x.html"]"##,
            r##""Log.d(TAG, \"\ud83d\ude80 ""##,
        ),
        (
            r##"["lowerHtmlNames"," }\", 0), \"{ \ud83d\ude00: ","x.html"]"##,
            r##"" }\", 0), \"{ \ud83d\ude00: ""##,
        ),
        (
            r##"["lowerHtmlNames","<p>{post.date} \u00b7 {","x.html"]"##,
            r##""<p>{post.date} \u00b7 {""##,
        ),
        (
            r##"["lowerHtmlNames","<Text>\ud83d\ude80 Fast</Text>","x.html"]"##,
            r##""<Text>\ud83d\ude80 Fast</Text>""##,
        ),
        (
            r##"["lowerHtmlNames","track\u00e9d-caps-lab\u00e9l:6","x.html"]"##,
            r##""track\u00e9d-caps-lab\u00e9l:6""##,
        ),
        (
            r##"["lowerHtmlNames","c\u00f6nst c = '#646CFF';","x.html"]"##,
            r##""c\u00f6nst c = '#646CFF';""##,
        ),
        (
            r##"["lowerHtmlNames","<s\u00e9cti\u00f6n>b</s\u00e9cti\u00f6n>","x.html"]"##,
            r##""<s\u00e9cti\u00f6n>b</s\u00e9cti\u00f6n>""##,
        ),
        (
            r##"["lowerHtmlNames","    ( \u2705 Saved profile","x.html"]"##,
            r##""    ( \u2705 Saved profile""##,
        ),
        (r##"["skipTypeArguments","",0]"##, r##"0"##),
        (r##"["skipTypeArguments","",1]"##, r##"1"##),
        (r##"["skipTypeArguments","",2]"##, r##"2"##),
        (r##"["skipTypeArguments","<",0]"##, r##"-1"##),
        (r##"["skipTypeArguments","<T>",0]"##, r##"3"##),
        (r##"["skipTypeArguments","<<>>",0]"##, r##"4"##),
        (r##"["skipTypeArguments","<'>'>",0]"##, r##"5"##),
        (r##"["skipTypeArguments","<T<U>>",0]"##, r##"6"##),
        (r##"["skipTypeArguments","<span>\ud83d\ude80</span>\n",0]"##, r##"6"##),
        (r##"["skipTypeArguments","h\u00f6v\u00e9r:-translat\u00e9-y-1",-3]"##, r##"-3"##),
        (
            r##"["skipTypeArguments","const c = '#0\ud83d\ude007e\ud83d\ude004';",0]"##,
            r##"0"##,
        ),
        (r##"["skipTypeArguments","    ( \u2705 Saved profile",20]"##, r##"20"##),
        (
            r##"["skipTypeArguments","S=\"\u2605\u2605\u2605\u2605\u2605\";S.slice(0,",25]"##,
            r##"25"##,
        ),
        (r##"["skipTypeArguments","a \u2192</v-btn </el-butto ",21]"##, r##"21"##),
        (r##"["skipTypeArguments","<p>5/5 st\ud83d\ude00rs on G2</p>",1]"##, r##"1"##),
        (
            r##"["skipTypeArguments","bre\ud83d\ude00dcrumbs-in-\ud83d\ude00pp:2",-3]"##,
            r##"-3"##,
        ),
        (r##"["mapsToList","{}\n",false]"##, r##"false"##),
        (r##"["mapsToList"," }).map((f) => [f.rule, ",false]"##, r##"true"##),
        (r##"["mapsToList","Log.d(TAG, \"\ud83d\ude80 ",false]"##, r##"false"##),
        (r##"["mapsToList"," }\", 0), \"{ \ud83d\ude00: ",false]"##, r##"false"##),
        (r##"["mapsToList","<p>{post.date} \u00b7 {",false]"##, r##"false"##),
        (r##"["mapsToList","<Text>\ud83d\ude80 Fast</Text>",false]"##, r##"false"##),
        (r##"["mapsToList","track\u00e9d-caps-lab\u00e9l:6",false]"##, r##"false"##),
        (r##"["mapsToList","c\u00f6nst c = '#646CFF';",false]"##, r##"false"##),
        (r##"["mapsToList","<s\u00e9cti\u00f6n>b</s\u00e9cti\u00f6n>",false]"##, r##"false"##),
        (r##"["mapsToList","    ( \u2705 Saved profile",false]"##, r##"false"##),
        (r##"["mapsToList","    ( \u2705 Saved profile",false]"##, r##"false"##),
        (r##"["mapsToList","<Ic\u00f6n ic\u00f6n=\"m\u00e9nu\" />",false]"##, r##"false"##),
        (
            r##"["mapsToList","bre\ud83d\ude00dcrumbs-in-\ud83d\ude00pp:2",false]"##,
            r##"false"##,
        ),
        (r##"["mapsToList",", h1('<span classNam\u00e9=",false]"##, r##"false"##),
        (r##"["mapsToList","var(--c\u00f6l\u00f6r-indig\u00f6-50)",false]"##, r##"false"##),
        (
            r##"["mapsToList","<h1>Hello, \u0395\u03bb\u03ad\u03bd\u03b7</h1>\n",false]"##,
            r##"false"##,
        ),
        (r##"["hasHorizontalArg","("]"##, r##"false"##),
        (
            r##"["hasHorizontalArg","(scrollDirection: Axis.horizontal, child: Row(children: [Chip()]))"]"##,
            r##"true"##,
        ),
        (r##"["hasHorizontalArg","{\u00f6p\u00e9n}"]"##, r##"false"##),
        (r##"["hasHorizontalArg","{nam\u00e9}"]"##, r##"false"##),
        (r##"["hasHorizontalArg","{s\ud83d\ude00ve}"]"##, r##"false"##),
        (r##"["hasHorizontalArg","(\"\ud83d\ude00\")"]"##, r##"false"##),
        (r##"["hasHorizontalArg","{tr\ud83d\ude00ck}"]"##, r##"false"##),
        (r##"["hasHorizontalArg","{ M\u00e9nu }"]"##, r##"false"##),
        (r##"["hasHorizontalArg","(\r\n    "]"##, r##"false"##),
        (r##"["hasHorizontalArg","[#\u00e95\u00e97\u00e9b]"]"##, r##"false"##),
        (r##"["hasHorizontalArg","{\u00f6nCl\u00f6s\u00e9}"]"##, r##"false"##),
        (r##"["hasHorizontalArg","(flagg\u00e9d("]"##, r##"false"##),
        (r##"["hasHorizontalArg","(\u00e9nabl\u00e9d)"]"##, r##"false"##),
        (r##"["hasHorizontalArg","[0.75r\u00e9m]"]"##, r##"false"##),
        (r##"["hasHorizontalArg","(r\u00f6\u00f6t, r\u00e9l)"]"##, r##"false"##),
        (r##"["hasHorizontalArg","(c\u00f6l\u00f6rs: c)"]"##, r##"false"##),
        (r##"["eagerDartChildren","x)"]"##, r##"false"##),
        (r##"["eagerDartChildren","].map((c) => `"]"##, r##"true"##),
        (r##"["eagerDartChildren","CheckoutForm())\r\n"]"##, r##"false"##),
        (r##"["eagerDartChildren","<Text>\ud83d\ude80 Fast</Text>"]"##, r##"false"##),
        (r##"["eagerDartChildren","', '@click.\u00f6utsid\u00e9r="]"##, r##"false"##),
        (r##"["eagerDartChildren","T\u00e9xtStyl\u00e9(brush = g) "]"##, r##"false"##),
        (r##"["eagerDartChildren","<Ic\u00f6n ic\u00f6n=\"m\u00e9nu\" />"]"##, r##"false"##),
        (r##"["eagerDartChildren","Scaff\u00f6ld(draw\u00e9r: null)"]"##, r##"false"##),
        (
            r##"["eagerDartChildren","const c = '#0\ud83d\ude007e\ud83d\ude004';"]"##,
            r##"false"##,
        ),
        (
            r##"["eagerDartChildren","bre\ud83d\ude00dcrumbs-in-\ud83d\ude00pp:2"]"##,
            r##"false"##,
        ),
        (r##"["eagerDartChildren","<Avatar>AD</Avatar>\r\n"]"##, r##"false"##),
        (r##"["eagerDartChildren",", \"Card.vu\u00e9\"],\n    ["]"##, r##"false"##),
        (r##"["eagerDartChildren","print(\"\ud83d\udd25 \\(n) rows\")"]"##, r##"false"##),
        (r##"["eagerDartChildren","<p>Elev\ud83d\ude00te the room</p>"]"##, r##"false"##),
        (r##"["eagerDartChildren"," />`, `<Pr\u00e9ssabl\u00e9 lab\u00e9l="]"##, r##"false"##),
        (r##"["eagerDartChildren","throw new Error(\"\ud83d"]"##, r##"false"##),
        (r##"["shrinkWrapDartBuilder","{}\n"]"##, r##"false"##),
        (
            r##"["shrinkWrapDartBuilder","GridView.builder(\r\n  shrinkWrap: true,\r\n  itemBuilder: b,\r\n)"]"##,
            r##"true"##,
        ),
        (r##"["shrinkWrapDartBuilder",").t\u00e9st(pag\u00e9), "]"##, r##"false"##),
        (r##"["shrinkWrapDartBuilder","Log.d(TAG, \"\ud83d\ude80 "]"##, r##"false"##),
        (r##"["shrinkWrapDartBuilder"," }\", 0), \"{ \ud83d\ude00: "]"##, r##"false"##),
        (r##"["shrinkWrapDartBuilder","<p>{post.date} \u00b7 {"]"##, r##"false"##),
        (r##"["shrinkWrapDartBuilder","<Text>\ud83d\ude80 Fast</Text>"]"##, r##"false"##),
        (r##"["shrinkWrapDartBuilder","track\u00e9d-caps-lab\u00e9l:6"]"##, r##"false"##),
        (r##"["shrinkWrapDartBuilder","c\u00f6nst c = '#646CFF';"]"##, r##"false"##),
        (
            r##"["shrinkWrapDartBuilder","<s\u00e9cti\u00f6n>b</s\u00e9cti\u00f6n>"]"##,
            r##"false"##,
        ),
        (r##"["shrinkWrapDartBuilder","    ( \u2705 Saved profile"]"##, r##"false"##),
        (r##"["shrinkWrapDartBuilder","    ( \u2705 Saved profile"]"##, r##"false"##),
        (
            r##"["shrinkWrapDartBuilder","<Ic\u00f6n ic\u00f6n=\"m\u00e9nu\" />"]"##,
            r##"false"##,
        ),
        (
            r##"["shrinkWrapDartBuilder","bre\ud83d\ude00dcrumbs-in-\ud83d\ude00pp:2"]"##,
            r##"false"##,
        ),
        (r##"["shrinkWrapDartBuilder",", h1('<span classNam\u00e9="]"##, r##"false"##),
        (
            r##"["shrinkWrapDartBuilder","var(--c\u00f6l\u00f6r-indig\u00f6-50)"]"##,
            r##"false"##,
        ),
        (r##"["dartCollectionSyntax","("]"##, r##""""##),
        (r##"["dartCollectionSyntax","{}"]"##, r##""{}""##),
        (r##"["dartCollectionSyntax","()"]"##, r##""()""##),
        (r##"["dartCollectionSyntax","[]"]"##, r##""[]""##),
        (r##"["dartCollectionSyntax","(tru\u00e9)"]"##, r##""()""##),
        (r##"["dartCollectionSyntax","(h\u00e9r\u00f6)"]"##, r##""()""##),
        (r##"["dartCollectionSyntax","{\u00f6p\u00e9n}"]"##, r##""{}""##),
        (r##"["dartCollectionSyntax","{fals\u00e9}"]"##, r##""{}""##),
        (r##"["dartCollectionSyntax","{fals\u00e9}"]"##, r##""{}""##),
        (r##"["dartCollectionSyntax","(f\u00f6und("]"##, r##""""##),
        (r##"["dartCollectionSyntax","(\"\u00e9\")"]"##, r##""()""##),
        (r##"["dartCollectionSyntax","{f.lin\u00e9}"]"##, r##""{}""##),
        (r##"["dartCollectionSyntax","(sliv\u00e9r)"]"##, r##""()""##),
        (r##"["dartCollectionSyntax","(--siz\u00e9)"]"##, r##""()""##),
        (r##"["dartCollectionSyntax","($\u00e9v\u00e9nt)"]"##, r##""()""##),
        (r##"["dartCollectionSyntax","(\"\ud83d\ude00\")"]"##, r##""()""##),
        (r##"["eagerDartSliverChildren","(",0]"##, r##"false"##),
        (
            r##"["eagerDartSliverChildren","[Chip()])), ...items.map((i) => Row())]))",0]"##,
            r##"true"##,
        ),
        (r##"["eagerDartSliverChildren","(\u00e9)",0]"##, r##"false"##),
        (r##"["eagerDartSliverChildren","[.r\u00e9d]",0]"##, r##"false"##),
        (r##"["eagerDartSliverChildren","{\u00f6p\u00e9n}",0]"##, r##"false"##),
        (r##"["eagerDartSliverChildren","{s\ud83d\ude00ve}",0]"##, r##"false"##),
        (r##"["eagerDartSliverChildren","(it\u00e9ms)",0]"##, r##"false"##),
        (r##"["eagerDartSliverChildren","[n\ud83d\ude00me]",0]"##, r##"false"##),
        (r##"["eagerDartSliverChildren","(\"\u2014\")",0]"##, r##"false"##),
        (r##"["eagerDartSliverChildren","(\"\u00e9\")",0]"##, r##"false"##),
        (r##"["eagerDartSliverChildren","(\"\ud83d\ude00\")",0]"##, r##"false"##),
        (r##"["eagerDartSliverChildren","(\"pr\u00f6\")",0]"##, r##"false"##),
        (r##"["eagerDartSliverChildren","(.bl\ud83d\ude00ck)",0]"##, r##"false"##),
        (r##"["eagerDartSliverChildren","(\"/n\u00e9w\")",0]"##, r##"false"##),
        (r##"["eagerDartSliverChildren","{us\u00e9r.nam\u00e9}",0]"##, r##"false"##),
        (r##"["eagerDartSliverChildren","(stat\u00e9 = s)",0]"##, r##"false"##),
        (r##"["eagerDartSliverItem","",0]"##, r##"false"##),
        (r##"["eagerDartSliverItem","\n    for (const name of ",0]"##, r##"true"##),
        (r##"["eagerDartSliverItem","\u00e9",0]"##, r##"false"##),
        (r##"["eagerDartSliverItem",".r\u00e9d",0]"##, r##"false"##),
        (r##"["eagerDartSliverItem","\u00f6p\u00e9n",0]"##, r##"false"##),
        (r##"["eagerDartSliverItem","s\ud83d\ude00ve",0]"##, r##"false"##),
        (r##"["eagerDartSliverItem","it\u00e9ms",0]"##, r##"false"##),
        (r##"["eagerDartSliverItem","n\ud83d\ude00me",0]"##, r##"false"##),
        (r##"["eagerDartSliverItem","\"\u2014\"",0]"##, r##"false"##),
        (r##"["eagerDartSliverItem","\"\u00e9\"",0]"##, r##"false"##),
        (r##"["eagerDartSliverItem","\"\ud83d\ude00\"",0]"##, r##"false"##),
        (r##"["eagerDartSliverItem","\"pr\u00f6\"",0]"##, r##"false"##),
        (r##"["eagerDartSliverItem",".bl\ud83d\ude00ck",0]"##, r##"false"##),
        (r##"["eagerDartSliverItem","\"/n\u00e9w\"",0]"##, r##"false"##),
        (r##"["eagerDartSliverItem","us\u00e9r.nam\u00e9",0]"##, r##"false"##),
        (r##"["eagerDartSliverItem","stat\u00e9 = s",0]"##, r##"false"##),
        (r##"["maskStrings","{","web"]"##, r##""{""##),
        (r##"["maskStrings","{}\n","js"]"##, r##""{}\n""##),
        (r##"["maskStrings","<h1>Hi, {n","js"]"##, r##""<h1>Hi, {n""##),
        (r##"["maskStrings","const c = ","xml"]"##, r##""const c = ""##),
        (r##"["maskStrings","outline: .","web"]"##, r##""outline: .""##),
        (r##"["maskStrings",") { '.repe","css"]"##, r##"") { '     ""##),
        (r##"["maskStrings","<div>animate","js"]"##, r##""<div>animate""##),
        (r##"["maskStrings","oklch(0.75 0","js"]"##, r##""oklch(0.75 0""##),
        (
            r##"["maskStrings",");\n    y\u00e9s.push(","web"]"##,
            r##"");\n    y\u00e9s.push(""##,
        ),
        (
            r##"["maskStrings",", l\u00e9tt\u00e9rSpacing: ","xml"]"##,
            r##"", l\u00e9tt\u00e9rSpacing: ""##,
        ),
        (
            r##"["maskStrings","{\"tagline\": \"\ud83d\ude80","web"]"##,
            r##""{\"tagline\": \"\ud83d\ude80""##,
        ),
        (
            r##"["maskStrings","<p>'\u2605\u2605\u2605\u2605\u2605 \u2605\u2605\u2605\u2605\u2605'</p>","js"]"##,
            r##""<p>'\u2605\u2605\u2605\u2605\u2605 \u2605\u2605\u2605\u2605\u2605'</p>""##,
        ),
        (
            r##"["maskStrings","h\u00f6v\u00e9r:-translat\u00e9-y-1","js"]"##,
            r##""h\u00f6v\u00e9r:-translat\u00e9-y-1""##,
        ),
        (
            r##"["maskStrings","    ( \u2705 Saved profile","css"]"##,
            r##""    ( \u2705 Saved profile""##,
        ),
        (
            r##"["maskStrings","<p>Salut, \u00e7a va?</p>\n","xml"]"##,
            r##""<p>Salut, \u00e7a va?</p>\n""##,
        ),
        (
            r##"["maskStrings","a \u2192</v-btn </el-butto ","web"]"##,
            r##""a \u2192</v-btn </el-butto ""##,
        ),
        (r##"["blankLiterals","{","web",false]"##, r##""{""##),
        (r##"["blankLiterals","{}\n","js",false]"##, r##""{}\n""##),
        (r##"["blankLiterals","<h1>Hi, {n","js",false]"##, r##""<h1>Hi, {n""##),
        (r##"["blankLiterals","const c = ","xml",false]"##, r##""const c = ""##),
        (r##"["blankLiterals","outline: .","web",false]"##, r##""outline: .""##),
        (r##"["blankLiterals",") { '.repe","css",false]"##, r##"") { '     ""##),
        (r##"["blankLiterals","<div>animate","js",false]"##, r##""<div>animate""##),
        (r##"["blankLiterals","oklch(0.75 0","js",false]"##, r##""oklch(0.75 0""##),
        (
            r##"["blankLiterals",");\n    y\u00e9s.push(","web",false]"##,
            r##"");\n    y\u00e9s.push(""##,
        ),
        (
            r##"["blankLiterals",", l\u00e9tt\u00e9rSpacing: ","xml",false]"##,
            r##"", l\u00e9tt\u00e9rSpacing: ""##,
        ),
        (
            r##"["blankLiterals","{\"tagline\": \"\ud83d\ude80","web",false]"##,
            r##""{\"       \": \"  ""##,
        ),
        (
            r##"["blankLiterals","<p>'\u2605\u2605\u2605\u2605\u2605 \u2605\u2605\u2605\u2605\u2605'</p>","js",false]"##,
            r##""<p>'           '</p>""##,
        ),
        (
            r##"["blankLiterals","h\u00f6v\u00e9r:-translat\u00e9-y-1","js",false]"##,
            r##""h\u00f6v\u00e9r:-translat\u00e9-y-1""##,
        ),
        (
            r##"["blankLiterals","    ( \u2705 Saved profile","css",false]"##,
            r##""    ( \u2705 Saved profile""##,
        ),
        (
            r##"["blankLiterals","<p>Salut, \u00e7a va?</p>\n","xml",false]"##,
            r##""<p>Salut, \u00e7a va?</p>\n""##,
        ),
        (
            r##"["blankLiterals","a \u2192</v-btn </el-butto ","web",false]"##,
            r##""a \u2192</v-btn </el-butto ""##,
        ),
        (r##"["readUiTextRuns","{","web"]"##, r##"[]"##),
        (
            r##"["readUiTextRuns","<h1>Hi, {n","js"]"##,
            r##"[{"start":4,"text":"Hi, ","tag":"h1","kind":"markup"}]"##,
        ),
        (
            r##"["readUiTextRuns","<h1>Welcome back {u","xml"]"##,
            r##"[{"start":4,"text":"Welcome back ","tag":"h1","kind":"markup"}]"##,
        ),
        (
            r##"["readUiTextRuns","<button>New</button>","js"]"##,
            r##"[{"start":8,"text":"New","tag":"button","kind":"markup"}]"##,
        ),
        (
            r##"["readUiTextRuns","<p>5/5 stars on G2</p>","js"]"##,
            r##"[{"start":3,"text":"5/5 stars on G2","tag":"p","kind":"markup"}]"##,
        ),
        (
            r##"["readUiTextRuns","<p>Press the ` key</p>","js"]"##,
            r##"[{"start":3,"text":"Press the ` key","tag":"p","kind":"markup"}]"##,
        ),
        (
            r##"["readUiTextRuns","<p>Salut, \u00e7a va?</p>\n","xml"]"##,
            r##"[{"start":3,"text":"Salut, \u00e7a va?","tag":"p","kind":"markup"}]"##,
        ),
        (
            r##"["readUiTextRuns","<div>Track.</div></h1>","xml"]"##,
            r##"[{"start":5,"text":"Track.","tag":"div","kind":"markup"}]"##,
        ),
        (r##"["readUiTextRuns",");\n    y\u00e9s.push(","web"]"##, r##"[]"##),
        (r##"["readUiTextRuns",", l\u00e9tt\u00e9rSpacing: ","xml"]"##, r##"[]"##),
        (r##"["readUiTextRuns","{\"tagline\": \"\ud83d\ude80","web"]"##, r##"[]"##),
        (
            r##"["readUiTextRuns","<p>'\u2605\u2605\u2605\u2605\u2605 \u2605\u2605\u2605\u2605\u2605'</p>","js"]"##,
            r##"[]"##,
        ),
        (r##"["readUiTextRuns","h\u00f6v\u00e9r:-translat\u00e9-y-1","js"]"##, r##"[]"##),
        (r##"["readUiTextRuns","    ( \u2705 Saved profile","css"]"##, r##"[]"##),
        (r##"["readUiTextRuns","a \u2192</v-btn </el-butto ","web"]"##, r##"[]"##),
        (
            r##"["readUiTextRuns","tr\ud83d\ude00cked-c\ud83d\ude00ps-l\ud83d\ude00bel:6","js"]"##,
            r##"[]"##,
        ),
        (r##"["uiTextRuns","{","web"]"##, r##"[]"##),
        (
            r##"["uiTextRuns","<h1>Hi, {n","js"]"##,
            r##"[{"start":4,"text":"Hi, ","tag":"h1","kind":"markup"}]"##,
        ),
        (
            r##"["uiTextRuns","<h1>Welcome back {u","xml"]"##,
            r##"[{"start":4,"text":"Welcome back ","tag":"h1","kind":"markup"}]"##,
        ),
        (
            r##"["uiTextRuns","<button>New</button>","js"]"##,
            r##"[{"start":8,"text":"New","tag":"button","kind":"markup"}]"##,
        ),
        (
            r##"["uiTextRuns","<p>5/5 stars on G2</p>","js"]"##,
            r##"[{"start":3,"text":"5/5 stars on G2","tag":"p","kind":"markup"}]"##,
        ),
        (
            r##"["uiTextRuns","<p>Press the ` key</p>","js"]"##,
            r##"[{"start":3,"text":"Press the ` key","tag":"p","kind":"markup"}]"##,
        ),
        (
            r##"["uiTextRuns","<p>Salut, \u00e7a va?</p>\n","xml"]"##,
            r##"[{"start":3,"text":"Salut, \u00e7a va?","tag":"p","kind":"markup"}]"##,
        ),
        (
            r##"["uiTextRuns","<div>Track.</div></h1>","xml"]"##,
            r##"[{"start":5,"text":"Track.","tag":"div","kind":"markup"}]"##,
        ),
        (r##"["uiTextRuns",");\n    y\u00e9s.push(","web"]"##, r##"[]"##),
        (r##"["uiTextRuns",", l\u00e9tt\u00e9rSpacing: ","xml"]"##, r##"[]"##),
        (r##"["uiTextRuns","{\"tagline\": \"\ud83d\ude80","web"]"##, r##"[]"##),
        (
            r##"["uiTextRuns","<p>'\u2605\u2605\u2605\u2605\u2605 \u2605\u2605\u2605\u2605\u2605'</p>","js"]"##,
            r##"[]"##,
        ),
        (r##"["uiTextRuns","h\u00f6v\u00e9r:-translat\u00e9-y-1","js"]"##, r##"[]"##),
        (r##"["uiTextRuns","    ( \u2705 Saved profile","css"]"##, r##"[]"##),
        (r##"["uiTextRuns","a \u2192</v-btn </el-butto ","web"]"##, r##"[]"##),
        (
            r##"["uiTextRuns","tr\ud83d\ude00cked-c\ud83d\ude00ps-l\ud83d\ude00bel:6","js"]"##,
            r##"[]"##,
        ),
        (r##"["tailwindSlopStops","{","web"]"##, r##"false"##),
        (
            r##"["tailwindSlopStops","<div className={cn(\"from-violet-600\", cls","js"]"##,
            r##"true"##,
        ),
        (r##"["tailwindSlopStops",");\n    y\u00e9s.push(","web"]"##, r##"false"##),
        (r##"["tailwindSlopStops",", l\u00e9tt\u00e9rSpacing: ","xml"]"##, r##"false"##),
        (r##"["tailwindSlopStops","{\"tagline\": \"\ud83d\ude80","web"]"##, r##"false"##),
        (
            r##"["tailwindSlopStops","<p>'\u2605\u2605\u2605\u2605\u2605 \u2605\u2605\u2605\u2605\u2605'</p>","js"]"##,
            r##"false"##,
        ),
        (
            r##"["tailwindSlopStops","h\u00f6v\u00e9r:-translat\u00e9-y-1","js"]"##,
            r##"false"##,
        ),
        (r##"["tailwindSlopStops","    ( \u2705 Saved profile","css"]"##, r##"false"##),
        (r##"["tailwindSlopStops","<p>Salut, \u00e7a va?</p>\n","xml"]"##, r##"false"##),
        (r##"["tailwindSlopStops","a \u2192</v-btn </el-butto ","web"]"##, r##"false"##),
        (
            r##"["tailwindSlopStops","tr\ud83d\ude00cked-c\ud83d\ude00ps-l\ud83d\ude00bel:6","js"]"##,
            r##"false"##,
        ),
        (
            r##"["tailwindSlopStops","\u00e9xp\u00f6rt c\u00f6nst stats = [","xml"]"##,
            r##"false"##,
        ),
        (
            r##"["tailwindSlopStops","ic:\u00f6utlin\u00e9-aut\u00f6-aw\u00e9s\u00f6m\u00e9","css"]"##,
            r##"false"##,
        ),
        (
            r##"["tailwindSlopStops","it\u00e9ms.push('f\u00e9atur\u00e9d');","xml"]"##,
            r##"false"##,
        ),
        (
            r##"["tailwindSlopStops","\"reaction\" = \"\ud83d\ude80\";\n","web"]"##,
            r##"false"##,
        ),
        (
            r##"["tailwindSlopStops"," />`, `<Pr\u00e9ssabl\u00e9 lab\u00e9l=","xml"]"##,
            r##"false"##,
        ),
        (r##"["blankResourceMetadata","{}\n"]"##, r##""{}\n""##),
        (r##"["blankResourceMetadata","unvirtuali"]"##, r##""unvirtuali""##),
        (r##"["blankResourceMetadata","const c = "]"##, r##""const c = ""##),
        (r##"["blankResourceMetadata"," ${attribu"]"##, r##"" ${attribu""##),
        (r##"["blankResourceMetadata","lucide:wan"]"##, r##""lucide:wan""##),
        (r##"["blankResourceMetadata","outline: ."]"##, r##""outline: .""##),
        (r##"["blankResourceMetadata","    <Text>"]"##, r##""    <Text>""##),
        (r##"["blankResourceMetadata","<q-badge>3"]"##, r##""<q-badge>3""##),
        (
            r##"["blankResourceMetadata",").t\u00e9st(pag\u00e9), "]"##,
            r##"").t\u00e9st(pag\u00e9), ""##,
        ),
        (
            r##"["blankResourceMetadata","Log.d(TAG, \"\ud83d\ude80 "]"##,
            r##""Log.d(TAG, \"\ud83d\ude80 ""##,
        ),
        (
            r##"["blankResourceMetadata"," }\", 0), \"{ \ud83d\ude00: "]"##,
            r##"" }\", 0), \"{ \ud83d\ude00: ""##,
        ),
        (
            r##"["blankResourceMetadata","<p>{post.date} \u00b7 {"]"##,
            r##""<p>{post.date} \u00b7 {""##,
        ),
        (
            r##"["blankResourceMetadata","<Text>\ud83d\ude80 Fast</Text>"]"##,
            r##""<Text>\ud83d\ude80 Fast</Text>""##,
        ),
        (
            r##"["blankResourceMetadata","track\u00e9d-caps-lab\u00e9l:6"]"##,
            r##""track\u00e9d-caps-lab\u00e9l:6""##,
        ),
        (
            r##"["blankResourceMetadata","c\u00f6nst c = '#646CFF';"]"##,
            r##""c\u00f6nst c = '#646CFF';""##,
        ),
        (
            r##"["blankResourceMetadata","<s\u00e9cti\u00f6n>b</s\u00e9cti\u00f6n>"]"##,
            r##""<s\u00e9cti\u00f6n>b</s\u00e9cti\u00f6n>""##,
        ),
        (
            r##"["firstHit","\u2028<p>Line\u2028sep</p>\ufeff<span>BOM ok</span>","(\\w+)=(\"[^\"]*\")","","e","g"]"##,
            r##"null"##,
        ),
        (
            r##"["firstHit","<div class=\"border-start border-4 border-primary card\">","(\\w+)=(\"[^\"]*\")","","e","g"]"##,
            r##"16"##,
        ),
        (
            r##"["firstHit","<div className=\"md:border-l-[3px] border-l-[#7c3aed] p-4 shadow\">","(\\w+)=(\"[^\"]*\")","","e","g"]"##,
            r##"23"##,
        ),
        (
            r##"["firstHit","<div className=\"border-s-[0.25rem] border-s-[var(--accent)] rounded\">","(\\w+)=(\"[^\"]*\")","","e","g"]"##,
            r##"20"##,
        ),
        (
            r##"["firstHit","---\ntitle: \"Front\"\n---\n<Layout title=\"Astro page\"><h2>\u00dcn\u00efc\u00f6d\u00e9</h2></Layout>","(\\w+)=(\"[^\"]*\")","","e","g"]"##,
            r##"47"##,
        ),
        (
            r##"["firstHit","<Text>Welcome back, Jos\u00e9! \ud83d\udc4b</Text>\n<Button title=\"Get started\" />\n<Input label={'\u0412\u0430\u0448 email'} placeholder=\"x\" />\n<p>{\"Hola se\u00f1or\"}</p>\n{{ 'Bonjour' }}","(\\w+)=(\"[^\"]*\")","","e","g"]"##,
            r##"52"##,
        ),
        (
            r##"["firstHit","<TextView android:text=\"Hello w\u00f6rld\" /><TextView android:text='@string/x' /><Button android:text=\"?attr/x\"/><TextView android:text=\"Ok\ud83d\ude00\" /><TextView android:text=\"123\"/>","(\\w+)=(\"[^\"]*\")","","e","g"]"##,
            r##"25"##,
        ),
        (
            r##"["firstHit","<ThemeIcon size=\"lg\" variant=\"light\"><IconX /></ThemeIcon><ThemeIcon size={40}/><ThemeIcon size={\"xl\"}/><ThemeIcon variant=\"outline\"/><ThemeIcon size=\"60\"/><ThemeIcon size={''}/>","(\\w+)=(\"[^\"]*\")","","e","g"]"##,
            r##"130"##,
        ),
        (
            r##"["firstHit","<p>lone \ud800 surrogate</p><b>pair \ud83d\ude00 ok</b>","(\\w+)=(\"[^\"]*\")","","e","g"]"##,
            r##"null"##,
        ),
        (
            r##"["firstHit","<div className=\"x\">{items.map((i) => (<Row/>)}</div>","(\\w+)=(\"[^\"]*\")","","e","g"]"##,
            r##"null"##,
        ),
        (
            r##"["firstHit","<div class=\"border border-start border-4 border-primary\">","(\\w+)=(\"[^\"]*\")","","e","g"]"##,
            r##"16"##,
        ),
        (
            r##"["firstHit","\"greeting\" = \"Hello, %@! \ud83d\udc4b\";\n\"bye\" = \"Au revoir\";","(\\w+)=(\"[^\"]*\")","","e","g"]"##,
            r##"null"##,
        ),
        (
            r##"["firstHit",".x { border-left: thick double theme('colors.purple.500'); }","(\\w+)=(\"[^\"]*\")","","e","g"]"##,
            r##"null"##,
        ),
        (
            r##"["firstHit","ZStack {\r\n  Color.purple\r\n    .ignoresSafeArea()\r\n}\r\n","(\\w+)=(\"[^\"]*\")","","e","g"]"##,
            r##"null"##,
        ),
        (
            r##"["firstHit","{ \u00e9moji\ud83d\ude00: 1, borderEndColor: \"red\", \ud835\udcb3: 2, borderEnd: \"3px\" }","(\\w+)=(\"[^\"]*\")","","e","g"]"##,
            r##"null"##,
        ),
        (
            r##"["firstHit","Padding(padding: MediaQuery.of(context).viewInsets.copyWith(bottom: 0))","(\\w+)=(\"[^\"]*\")","","e","g"]"##,
            r##"null"##,
        ),
        (r##"["skipSpaces","{}\n",2]"##, r##"3"##),
        (r##"["skipSpaces","{}\n",-1]"##, r##"-1"##),
        (r##"["skipSpaces","color:red;",2]"##, r##"2"##),
        (r##"["skipSpaces","lucide luc",6]"##, r##"7"##),
        (r##"["skipSpaces","text-(leng",0]"##, r##"0"##),
        (r##"["skipSpaces"," + repeat(",0]"##, r##"1"##),
        (r##"["skipSpaces","unvirtuali",-3]"##, r##"-3"##),
        (r##"["skipSpaces","<Icon name",10]"##, r##"10"##),
        (r##"["skipSpaces",").t\u00e9st(pag\u00e9), ",0]"##, r##"0"##),
        (r##"["skipSpaces","<span>\ud83d\ude80</span>\n",-3]"##, r##"-3"##),
        (r##"["skipSpaces","{\"tagline\": \"\ud83d\ude80",14]"##, r##"14"##),
        (r##"["skipSpaces","<Text>\ud83d\ude80 Fast</Text>",15]"##, r##"15"##),
        (r##"["skipSpaces","track\u00e9d-caps-lab\u00e9l:6",25]"##, r##"25"##),
        (r##"["skipSpaces","<Text>\ud83d\ude80 Fast</Text>",20]"##, r##"20"##),
        (r##"["skipSpaces","bre\ud83d\ude00dcrumbs-in-\ud83d\ude00pp:2",5]"##, r##"5"##),
        (r##"["skipSpaces","outline: 0.2em \ud83d\ude00uto;",-1]"##, r##"-1"##),
        (r##"["withoutLazyBodies","{}\n"]"##, r##"["{}\n",0]"##),
        (r##"["withoutLazyBodies","unvirtuali"]"##, r##"["unvirtuali",0]"##),
        (r##"["withoutLazyBodies","const c = "]"##, r##"["const c = ",0]"##),
        (r##"["withoutLazyBodies"," ${attribu"]"##, r##"[" ${attribu",0]"##),
        (r##"["withoutLazyBodies","lucide:wan"]"##, r##"["lucide:wan",0]"##),
        (r##"["withoutLazyBodies","outline: ."]"##, r##"["outline: .",0]"##),
        (r##"["withoutLazyBodies","    <Text>"]"##, r##"["    <Text>",0]"##),
        (r##"["withoutLazyBodies","<q-badge>3"]"##, r##"["<q-badge>3",0]"##),
        (
            r##"["withoutLazyBodies",").t\u00e9st(pag\u00e9), "]"##,
            r##"[").t\u00e9st(pag\u00e9), ",0]"##,
        ),
        (
            r##"["withoutLazyBodies","Log.d(TAG, \"\ud83d\ude80 "]"##,
            r##"["Log.d(TAG, \"\ud83d\ude80 ",0]"##,
        ),
        (
            r##"["withoutLazyBodies"," }\", 0), \"{ \ud83d\ude00: "]"##,
            r##"[" }\", 0), \"{ \ud83d\ude00: ",0]"##,
        ),
        (
            r##"["withoutLazyBodies","<p>{post.date} \u00b7 {"]"##,
            r##"["<p>{post.date} \u00b7 {",0]"##,
        ),
        (
            r##"["withoutLazyBodies","<Text>\ud83d\ude80 Fast</Text>"]"##,
            r##"["<Text>\ud83d\ude80 Fast</Text>",0]"##,
        ),
        (
            r##"["withoutLazyBodies","track\u00e9d-caps-lab\u00e9l:6"]"##,
            r##"["track\u00e9d-caps-lab\u00e9l:6",0]"##,
        ),
        (
            r##"["withoutLazyBodies","c\u00f6nst c = '#646CFF';"]"##,
            r##"["c\u00f6nst c = '#646CFF';",0]"##,
        ),
        (
            r##"["withoutLazyBodies","<s\u00e9cti\u00f6n>b</s\u00e9cti\u00f6n>"]"##,
            r##"["<s\u00e9cti\u00f6n>b</s\u00e9cti\u00f6n>",0]"##,
        ),
        (r##"["revealTags","{}\n"]"##, r##"[]"##),
        (
            r##"["revealTags","import { Fade, Slide as S } from \"react-awesome-reveal\";\nimport Reveal from 'react-reveal/Fade';\n<Fade triggerOnce><p>Hi</p></Fade><S direction=\"up\"/><Reveal>x</Reveal><Fader/>"]"##,
            r##"[[{"start":97,"text":"<Fade triggerOnce"},"Fade"],[{"start":131,"text":"<S direction=\"up\"/"},"Slide"],[{"start":150,"text":"<Reveal"},"Fade"]]"##,
        ),
        (r##"["revealTags",").t\u00e9st(pag\u00e9), "]"##, r##"[]"##),
        (r##"["revealTags","Log.d(TAG, \"\ud83d\ude80 "]"##, r##"[]"##),
        (r##"["revealTags"," }\", 0), \"{ \ud83d\ude00: "]"##, r##"[]"##),
        (r##"["revealTags","<p>{post.date} \u00b7 {"]"##, r##"[]"##),
        (r##"["revealTags","<Text>\ud83d\ude80 Fast</Text>"]"##, r##"[]"##),
        (r##"["revealTags","track\u00e9d-caps-lab\u00e9l:6"]"##, r##"[]"##),
        (r##"["revealTags","c\u00f6nst c = '#646CFF';"]"##, r##"[]"##),
        (r##"["revealTags","<s\u00e9cti\u00f6n>b</s\u00e9cti\u00f6n>"]"##, r##"[]"##),
        (r##"["revealTags","    ( \u2705 Saved profile"]"##, r##"[]"##),
        (r##"["revealTags","    ( \u2705 Saved profile"]"##, r##"[]"##),
        (r##"["revealTags","<Ic\u00f6n ic\u00f6n=\"m\u00e9nu\" />"]"##, r##"[]"##),
        (r##"["revealTags","bre\ud83d\ude00dcrumbs-in-\ud83d\ude00pp:2"]"##, r##"[]"##),
        (r##"["revealTags",", h1('<span classNam\u00e9="]"##, r##"[]"##),
        (r##"["revealTags","var(--c\u00f6l\u00f6r-indig\u00f6-50)"]"##, r##"[]"##),
        (r##"["paddedByWholeViewInsets","{}\n"]"##, r##"false"##),
        (
            r##"["paddedByWholeViewInsets","Padding(padding: MediaQuery.of(context).viewInsets, child: x)"]"##,
            r##"true"##,
        ),
        (r##"["paddedByWholeViewInsets",").t\u00e9st(pag\u00e9), "]"##, r##"false"##),
        (r##"["paddedByWholeViewInsets","Log.d(TAG, \"\ud83d\ude80 "]"##, r##"false"##),
        (r##"["paddedByWholeViewInsets"," }\", 0), \"{ \ud83d\ude00: "]"##, r##"false"##),
        (r##"["paddedByWholeViewInsets","<p>{post.date} \u00b7 {"]"##, r##"false"##),
        (r##"["paddedByWholeViewInsets","<Text>\ud83d\ude80 Fast</Text>"]"##, r##"false"##),
        (r##"["paddedByWholeViewInsets","track\u00e9d-caps-lab\u00e9l:6"]"##, r##"false"##),
        (r##"["paddedByWholeViewInsets","c\u00f6nst c = '#646CFF';"]"##, r##"false"##),
        (
            r##"["paddedByWholeViewInsets","<s\u00e9cti\u00f6n>b</s\u00e9cti\u00f6n>"]"##,
            r##"false"##,
        ),
        (r##"["paddedByWholeViewInsets","    ( \u2705 Saved profile"]"##, r##"false"##),
        (r##"["paddedByWholeViewInsets","    ( \u2705 Saved profile"]"##, r##"false"##),
        (
            r##"["paddedByWholeViewInsets","<Ic\u00f6n ic\u00f6n=\"m\u00e9nu\" />"]"##,
            r##"false"##,
        ),
        (
            r##"["paddedByWholeViewInsets","bre\ud83d\ude00dcrumbs-in-\ud83d\ude00pp:2"]"##,
            r##"false"##,
        ),
        (r##"["paddedByWholeViewInsets",", h1('<span classNam\u00e9="]"##, r##"false"##),
        (
            r##"["paddedByWholeViewInsets","var(--c\u00f6l\u00f6r-indig\u00f6-50)"]"##,
            r##"false"##,
        ),
        (r##"["cssDeclarations",""]"##, r##"[]"##),
        (r##"["cssDeclarations"," p: 2 "]"##, r##"[["p","2"]]"##),
        (r##"["cssDeclarations"," a: 1 "]"##, r##"[["a","1"]]"##),
        (r##"["cssDeclarations"," y: -4 "]"##, r##"[["y","-4"]]"##),
        (r##"["cssDeclarations"," y: -0 "]"##, r##"[["y","-0"]]"##),
        (r##"["cssDeclarations"," y: 20 "]"##, r##"[["y","20"]]"##),
        (r##"["cssDeclarations"," y: -6 "]"##, r##"[["y","-6"]]"##),
        (r##"["cssDeclarations"," uri: u "]"##, r##"[["uri","u"]]"##),
        (r##"["cssDeclarations","\ud83d\ude00"]"##, r##"[]"##),
        (r##"["cssDeclarations","g\u00f6"]"##, r##"[]"##),
        (r##"["cssDeclarations","\u00f6p\u00e9n"]"##, r##"[]"##),
        (r##"["cssDeclarations","\u00f6p\u00e9n"]"##, r##"[]"##),
        (r##"["cssDeclarations","\ud83d\ude00lt"]"##, r##"[]"##),
        (r##"["cssDeclarations","it\u00e9m"]"##, r##"[]"##),
        (r##"["cssDeclarations","nam\u00e9"]"##, r##"[]"##),
        (r##"["cssDeclarations","\u00f6p\u00e9n"]"##, r##"[]"##),
        (r##"["jsStyleDeclarations",""]"##, r##"[]"##),
        (r##"["jsStyleDeclarations"," p: 2 "]"##, r##"[["p","2"]]"##),
        (r##"["jsStyleDeclarations","'a': 1"]"##, r##"[["a","1"]]"##),
        (r##"["jsStyleDeclarations"," y: -4 "]"##, r##"[["y","-4"]]"##),
        (r##"["jsStyleDeclarations"," y: -0 "]"##, r##"[["y","-0"]]"##),
        (r##"["jsStyleDeclarations"," y: 20 "]"##, r##"[["y","20"]]"##),
        (r##"["jsStyleDeclarations"," y: -6 "]"##, r##"[["y","-6"]]"##),
        (r##"["jsStyleDeclarations"," gap: 0 "]"##, r##"[["gap","0"]]"##),
        (r##"["jsStyleDeclarations","\ud83d\ude00"]"##, r##"[]"##),
        (r##"["jsStyleDeclarations","g\u00f6"]"##, r##"[]"##),
        (r##"["jsStyleDeclarations","\u00f6p\u00e9n"]"##, r##"[]"##),
        (r##"["jsStyleDeclarations","\u00f6p\u00e9n"]"##, r##"[]"##),
        (r##"["jsStyleDeclarations","\ud83d\ude00lt"]"##, r##"[]"##),
        (r##"["jsStyleDeclarations","it\u00e9m"]"##, r##"[]"##),
        (r##"["jsStyleDeclarations","nam\u00e9"]"##, r##"[]"##),
        (r##"["jsStyleDeclarations","\u00f6p\u00e9n"]"##, r##"[]"##),
        (r##"["cssBlob",""]"##, r##"false"##),
        (
            r##"["cssBlob"," position: fixed; border-radius: 50%; filter: blur(var(--blur-3xl)); background-color: purple; "]"##,
            r##"true"##,
        ),
        (r##"["cssBlob","\u00f6p\u00e9n"]"##, r##"false"##),
        (r##"["cssBlob","nam\u00e9"]"##, r##"false"##),
        (r##"["cssBlob","nam\u00e9"]"##, r##"false"##),
        (r##"["cssBlob","s\ud83d\ude00ve"]"##, r##"false"##),
        (r##"["cssBlob","fals\u00e9"]"##, r##"false"##),
        (r##"["cssBlob","pl\ud83d\ude00n"]"##, r##"false"##),
        (r##"["cssBlob"," nam\u00e9 "]"##, r##"false"##),
        (r##"["cssBlob"," unle\ud83d\ude00sh "]"##, r##"false"##),
        (r##"["cssBlob","user.n\ud83d\ude00me"]"##, r##"false"##),
        (r##"["cssBlob"," canG\u00f6Back "]"##, r##"false"##),
        (r##"["cssBlob"," vm.\u00f6p\u00e9n() "]"##, r##"false"##),
        (r##"["cssBlob","'\u0412\u0430\u0448 email'"]"##, r##"false"##),
        (r##"["cssBlob"," sc\ud83d\ude00le: 2. "]"##, r##"false"##),
        (r##"["cssBlob","\"\u00f6v\u00e9rlin\u00e9\""]"##, r##"false"##),
        (r##"["cssCustomProperties","{}\n"]"##, r##"[]"##),
        (r##"["cssCustomProperties",":root { --brand: var(-"]"##, r##"[["brand","var(-"]]"##),
        (
            r##"["cssCustomProperties","body {\n  --font: Inter;\n}\n"]"##,
            r##"[["font","Inter"]]"##,
        ),
        (
            r##"["cssCustomProperties",":root {\n  --primary: #4f46e5;\n}\n"]"##,
            r##"[["primary","#4f46e5"]]"##,
        ),
        (
            r##"["cssCustomProperties",":root { --primary-600: #6d28d9; }\n"]"##,
            r##"[["primary-600","#6d28d9"]]"##,
        ),
        (
            r##"["cssCustomProperties",":root {\n  --accent-dark: #c084fc;\n}\n"]"##,
            r##"[["accent-dark","#c084fc"]]"##,
        ),
        (
            r##"["cssCustomProperties",":root { --accent: var(--color-purple-700); }\n"]"##,
            r##"[["accent","var(--color-purple-700)"]]"##,
        ),
        (
            r##"["cssCustomProperties",":root { --primary: #646cff; }\na { color: #646cff; }\n"]"##,
            r##"[["primary","#646cff"]]"##,
        ),
        (r##"["cssCustomProperties",").t\u00e9st(pag\u00e9), "]"##, r##"[]"##),
        (r##"["cssCustomProperties","Log.d(TAG, \"\ud83d\ude80 "]"##, r##"[]"##),
        (r##"["cssCustomProperties"," }\", 0), \"{ \ud83d\ude00: "]"##, r##"[]"##),
        (r##"["cssCustomProperties","<p>{post.date} \u00b7 {"]"##, r##"[]"##),
        (r##"["cssCustomProperties","<Text>\ud83d\ude80 Fast</Text>"]"##, r##"[]"##),
        (r##"["cssCustomProperties","track\u00e9d-caps-lab\u00e9l:6"]"##, r##"[]"##),
        (r##"["cssCustomProperties","c\u00f6nst c = '#646CFF';"]"##, r##"[]"##),
        (r##"["cssCustomProperties","<s\u00e9cti\u00f6n>b</s\u00e9cti\u00f6n>"]"##, r##"[]"##),
        (r##"["eachSelectorRule","{}\n"]"##, r##"[[],[]]"##),
        (
            r##"["eachSelectorRule","{ translateY: -.5e1 }"]"##,
            r##"[[["",[["translatey","-.5e1"]],1]],[["",[["translatey","-.5e1"]],1]]]"##,
        ),
        (
            r##"["eachSelectorRule","{ name: 'not-a-link' }"]"##,
            r##"[[["",[["name","'not-a-link'"]],1]],[["",[["name","'not-a-link'"]],1]]]"##,
        ),
        (
            r##"["eachSelectorRule","{ autoAlpha: 0, y: 40 }"]"##,
            r##"[[["",[["autoalpha","0, y: 40"]],1]],[["",[["autoalpha","0, y: 40"]],1]]]"##,
        ),
        (
            r##"["eachSelectorRule",".title { color: #222; }"]"##,
            r##"[[[".title",[["color","#222"]],8]],[[".title",[["color","#222"]],1]]]"##,
        ),
        (
            r##"["eachSelectorRule",".a { transition: 0.3s; }"]"##,
            r##"[[[".a",[["transition","0.3s"]],4]],[[".a",[["transition","0.3s"]],1]]]"##,
        ),
        (
            r##"["eachSelectorRule","{ scale: 1, scale: 1.05 }"]"##,
            r##"[[["",[["scale","1, scale: 1.05"]],1]],[["",[["scale","1, scale: 1.05"]],1]]]"##,
        ),
        (
            r##"["eachSelectorRule","navigate({ to: \"/c\" });"]"##,
            r##"[[["navigate(",[["to","\"/c\""]],10]],[["navigate(",[["to","\"/c\""]],1]]]"##,
        ),
        (r##"["eachSelectorRule",").t\u00e9st(pag\u00e9), "]"##, r##"[[],[]]"##),
        (r##"["eachSelectorRule","Log.d(TAG, \"\ud83d\ude80 "]"##, r##"[[],[]]"##),
        (r##"["eachSelectorRule"," }\", 0), \"{ \ud83d\ude00: "]"##, r##"[[],[]]"##),
        (r##"["eachSelectorRule","<p>{post.date} \u00b7 {"]"##, r##"[[],[]]"##),
        (r##"["eachSelectorRule","<Text>\ud83d\ude80 Fast</Text>"]"##, r##"[[],[]]"##),
        (r##"["eachSelectorRule","track\u00e9d-caps-lab\u00e9l:6"]"##, r##"[[],[]]"##),
        (r##"["eachSelectorRule","c\u00f6nst c = '#646CFF';"]"##, r##"[[],[]]"##),
        (
            r##"["eachSelectorRule","<s\u00e9cti\u00f6n>b</s\u00e9cti\u00f6n>"]"##,
            r##"[[],[]]"##,
        ),
        (r##"["androidTextRuns","{}\n"]"##, r##"[]"##),
        (
            r##"["androidTextRuns","<TextView android:text=\"Save 20% today\" />\n"]"##,
            r##"[{"start":24,"text":"Save 20% today","tag":null,"kind":"literal"}]"##,
        ),
        (
            r##"["androidTextRuns","    <TextView android:text=\"Sync your notes &#8212; even offline\" />"]"##,
            r##"[{"start":28,"text":"Sync your notes &#8212; even offline","tag":null,"kind":"literal"}]"##,
        ),
        (
            r##"["androidTextRuns","<TextView android:text=\"Hello w\u00f6rld\" /><TextView android:text='@string/x' /><Button android:text=\"?attr/x\"/><TextView android:text=\"Ok\ud83d\ude00\" /><TextView android:text=\"123\"/>"]"##,
            r##"[{"start":24,"text":"Hello w\u00f6rld","tag":null,"kind":"literal"},{"start":132,"text":"Ok\ud83d\ude00","tag":null,"kind":"literal"}]"##,
        ),
        (r##"["androidTextRuns",").t\u00e9st(pag\u00e9), "]"##, r##"[]"##),
        (r##"["androidTextRuns","Log.d(TAG, \"\ud83d\ude80 "]"##, r##"[]"##),
        (r##"["androidTextRuns"," }\", 0), \"{ \ud83d\ude00: "]"##, r##"[]"##),
        (r##"["androidTextRuns","<p>{post.date} \u00b7 {"]"##, r##"[]"##),
        (r##"["androidTextRuns","<Text>\ud83d\ude80 Fast</Text>"]"##, r##"[]"##),
        (r##"["androidTextRuns","track\u00e9d-caps-lab\u00e9l:6"]"##, r##"[]"##),
        (r##"["androidTextRuns","c\u00f6nst c = '#646CFF';"]"##, r##"[]"##),
        (r##"["androidTextRuns","<s\u00e9cti\u00f6n>b</s\u00e9cti\u00f6n>"]"##, r##"[]"##),
        (r##"["androidTextRuns","    ( \u2705 Saved profile"]"##, r##"[]"##),
        (r##"["androidTextRuns","    ( \u2705 Saved profile"]"##, r##"[]"##),
        (r##"["androidTextRuns","<Ic\u00f6n ic\u00f6n=\"m\u00e9nu\" />"]"##, r##"[]"##),
        (r##"["androidTextRuns","bre\ud83d\ude00dcrumbs-in-\ud83d\ude00pp:2"]"##, r##"[]"##),
        (r##"["ownerTagName","{",1]"##, r##"null"##),
        (r##"["ownerTagName","<h1>Delhi, ",2]"##, r##""h1""##),
        (r##"["ownerTagName","<p>4.95 out o",1]"##, r##""p""##),
        (r##"["ownerTagName","<Text>Hi</Text> // Oops\n",1]"##, r##""Text""##),
        (r##"["ownerTagName","<Card>{\"<Card>\"}</Card>",1]"##, r##""Card""##),
        (r##"["ownerTagName","  <style name=\"TooTight\">",4]"##, r##""style""##),
        (r##"["ownerTagName","<Figure onClick={open} />\n",1]"##, r##""Figure""##),
        (r##"["ownerTagName","<IconButton icon='menu' />\n",2]"##, r##""IconButton""##),
        (r##"["ownerTagName","<p>By Ana \u00b7 5",18]"##, r##"null"##),
        (
            r##"["ownerTagName","<p>'\u2605\u2605\u2605\u2605\u2605 \u2605\u2605\u2605\u2605\u2605'</p>",25]"##,
            r##"null"##,
        ),
        (r##"["ownerTagName","c\u00f6nst c = '#646CFF';",25]"##, r##"null"##),
        (r##"["ownerTagName","h\u00f6v\u00e9r:-translat\u00e9-y-1",19]"##, r##"null"##),
        (r##"["ownerTagName","    ( \u2705 Saved profile",26]"##, r##"null"##),
        (r##"["ownerTagName","unvirtu\ud83d\ude00lized-list:6",21]"##, r##"null"##),
        (r##"["ownerTagName","<h1>Hi, {nam\u00e9}</h1>\n",25]"##, r##"null"##),
        (r##"["ownerTagName",".p\ud83d\ude00dEnd(size - 1) + ",-3]"##, r##"null"##),
        (r##"["tagBefore","{",1]"##, r##"null"##),
        (r##"["tagBefore","<h1>Delhi, ",3]"##, r##""h1""##),
        (r##"["tagBefore",", '<input p",6]"##, r##""input""##),
        (r##"["tagBefore","<Avatar src=",11]"##, r##""Avatar""##),
        (r##"["tagBefore","<p>4.95 out o",1]"##, r##""p""##),
        (r##"["tagBefore","<slot name=\"",3]"##, r##""slot""##),
        (r##"["tagBefore",", `<style js",17]"##, r##""style""##),
        (r##"["tagBefore","<title>About ",13]"##, r##""title""##),
        (r##"["tagBefore","<p>By Ana \u00b7 5",18]"##, r##""p""##),
        (
            r##"["tagBefore","<p>'\u2605\u2605\u2605\u2605\u2605 \u2605\u2605\u2605\u2605\u2605'</p>",25]"##,
            r##""/p""##,
        ),
        (r##"["tagBefore","c\u00f6nst c = '#646CFF';",25]"##, r##"null"##),
        (r##"["tagBefore","h\u00f6v\u00e9r:-translat\u00e9-y-1",19]"##, r##"null"##),
        (r##"["tagBefore","    ( \u2705 Saved profile",26]"##, r##"null"##),
        (r##"["tagBefore","unvirtu\ud83d\ude00lized-list:6",21]"##, r##"null"##),
        (r##"["tagBefore","<h1>Hi, {nam\u00e9}</h1>\n",25]"##, r##""/h1""##),
        (r##"["tagBefore",".p\ud83d\ude00dEnd(size - 1) + ",-3]"##, r##"null"##),
        (r##"["insideCodeSampleFast","{",1]"##, r##"false"##),
        (
            r##"["insideCodeSampleFast","<pre><code>const x = <div>Hi</div></code></pre><p>after</p><CODE>a</CODE><Pre >b</pre>",5]"##,
            r##"true"##,
        ),
        (r##"["insideCodeSampleFast","<p>By Ana \u00b7 5",18]"##, r##"false"##),
        (
            r##"["insideCodeSampleFast","<p>'\u2605\u2605\u2605\u2605\u2605 \u2605\u2605\u2605\u2605\u2605'</p>",25]"##,
            r##"false"##,
        ),
        (r##"["insideCodeSampleFast","c\u00f6nst c = '#646CFF';",25]"##, r##"false"##),
        (
            r##"["insideCodeSampleFast","h\u00f6v\u00e9r:-translat\u00e9-y-1",19]"##,
            r##"false"##,
        ),
        (r##"["insideCodeSampleFast","    ( \u2705 Saved profile",26]"##, r##"false"##),
        (r##"["insideCodeSampleFast","unvirtu\ud83d\ude00lized-list:6",21]"##, r##"false"##),
        (r##"["insideCodeSampleFast","<h1>Hi, {nam\u00e9}</h1>\n",25]"##, r##"false"##),
        (r##"["insideCodeSampleFast",".p\ud83d\ude00dEnd(size - 1) + ",-3]"##, r##"false"##),
        (r##"["insideCodeSampleFast","<p>\ud83d\ude80 Ship faster</p>\n",1]"##, r##"false"##),
        (r##"["insideCodeSampleFast","<p>Salut, \u00e7a va?</p>\n",-3]"##, r##"false"##),
        (
            r##"["insideCodeSampleFast","S=\"\u2605\u2605\u2605\u2605\u2605\";S.slice(0,",19]"##,
            r##"false"##,
        ),
        (
            r##"["insideCodeSampleFast",") => `<div cl\ud83d\ude00ssN\ud83d\ude00me=",1]"##,
            r##"false"##,
        ),
        (r##"["insideCodeSampleFast","<p>5/5 st\ud83d\ude00rs on G2</p>",23]"##, r##"false"##),
        (
            r##"["insideCodeSampleFast","Sc\ud83d\ude00ffold(dr\ud83d\ude00wer: null)",0]"##,
            r##"false"##,
        ),
        (r##"["budgetedTagEnd","{",1]"##, r##"[-1,0,[]]"##),
        (r##"["budgetedTagEnd","{}\n",0]"##, r##"[-1,3,[[1,1]]]"##),
        (r##"["budgetedTagEnd","const c = ",0]"##, r##"[-1,10,[]]"##),
        (r##"["budgetedTagEnd","breadcrumb",9]"##, r##"[-1,1,[]]"##),
        (r##"["budgetedTagEnd","<h1>Delhi, ",3]"##, r##"[3,0,[]]"##),
        (r##"["budgetedTagEnd","var(--trac",15]"##, r##"[-1,-5,[]]"##),
        (r##"["budgetedTagEnd",", '<input p",9]"##, r##"[-1,2,[]]"##),
        (r##"["budgetedTagEnd",":aria-hidde",-3]"##, r##"[-1,14,[]]"##),
        (r##"["budgetedTagEnd","<p>By Ana \u00b7 5",18]"##, r##"[-1,-5,[]]"##),
        (
            r##"["budgetedTagEnd","<p>'\u2605\u2605\u2605\u2605\u2605 \u2605\u2605\u2605\u2605\u2605'</p>",25]"##,
            r##"[-1,-5,[]]"##,
        ),
        (r##"["budgetedTagEnd","c\u00f6nst c = '#646CFF';",25]"##, r##"[-1,-5,[]]"##),
        (r##"["budgetedTagEnd","h\u00f6v\u00e9r:-translat\u00e9-y-1",19]"##, r##"[-1,1,[]]"##),
        (r##"["budgetedTagEnd","    ( \u2705 Saved profile",26]"##, r##"[-1,-5,[]]"##),
        (r##"["budgetedTagEnd","unvirtu\ud83d\ude00lized-list:6",21]"##, r##"[-1,0,[]]"##),
        (r##"["budgetedTagEnd","<h1>Hi, {nam\u00e9}</h1>\n",25]"##, r##"[-1,-5,[]]"##),
        (r##"["budgetedTagEnd",".p\ud83d\ude00dEnd(size - 1) + ",-3]"##, r##"[-1,24,[]]"##),
        (r##"["renderedConditionally","{",1,""]"##, r##"false"##),
        (r##"["renderedConditionally"," }\", 0), \"{ a: ",14,""]"##, r##"true"##),
        (r##"["renderedConditionally","<p>By Ana \u00b7 5",18,""]"##, r##"false"##),
        (
            r##"["renderedConditionally","<p>'\u2605\u2605\u2605\u2605\u2605 \u2605\u2605\u2605\u2605\u2605'</p>",25,""]"##,
            r##"false"##,
        ),
        (r##"["renderedConditionally","c\u00f6nst c = '#646CFF';",25,""]"##, r##"false"##),
        (
            r##"["renderedConditionally","h\u00f6v\u00e9r:-translat\u00e9-y-1",19,""]"##,
            r##"false"##,
        ),
        (r##"["renderedConditionally","    ( \u2705 Saved profile",26,""]"##, r##"false"##),
        (
            r##"["renderedConditionally","unvirtu\ud83d\ude00lized-list:6",21,""]"##,
            r##"false"##,
        ),
        (r##"["renderedConditionally","<h1>Hi, {nam\u00e9}</h1>\n",25,""]"##, r##"false"##),
        (
            r##"["renderedConditionally",".p\ud83d\ude00dEnd(size - 1) + ",-3,""]"##,
            r##"false"##,
        ),
        (
            r##"["renderedConditionally","<p>\ud83d\ude80 Ship faster</p>\n",1,""]"##,
            r##"false"##,
        ),
        (r##"["renderedConditionally","<p>Salut, \u00e7a va?</p>\n",-3,""]"##, r##"true"##),
        (
            r##"["renderedConditionally","S=\"\u2605\u2605\u2605\u2605\u2605\";S.slice(0,",19,""]"##,
            r##"false"##,
        ),
        (
            r##"["renderedConditionally",") => `<div cl\ud83d\ude00ssN\ud83d\ude00me=",1,""]"##,
            r##"false"##,
        ),
        (
            r##"["renderedConditionally","<p>5/5 st\ud83d\ude00rs on G2</p>",23,""]"##,
            r##"false"##,
        ),
        (
            r##"["renderedConditionally","Sc\ud83d\ude00ffold(dr\ud83d\ude00wer: null)",0,""]"##,
            r##"false"##,
        ),
        (r##"["isGlowValue","Color(","js"]"##, r##"false"##),
        (r##"["isGlowValue","Color.purple","css"]"##, r##"true"##),
        (r##"["isGlowValue","Color.bl\ud83d\ude00ck","js"]"##, r##"false"##),
        (r##"["isGlowValue","c\u00f6l\u00f6r: #646cff;","css"]"##, r##"true"##),
        (r##"["isGlowValue","--surfac\u00e9: #ffffff;","css"]"##, r##"false"##),
        (r##"["isGlowValue","c\u00f6nst b = '#BB86FC';","js"]"##, r##"true"##),
        (r##"["isGlowValue","c\u00f6nst c = '#646CFF';","js"]"##, r##"true"##),
        (r##"["isGlowValue","// Issu\u00e9 #287 r\u00e9pr\u00f6:","web"]"##, r##"true"##),
        (
            r##"["isGlowValue","b\ud83d\ude00ckground: #7c3\ud83d\ude00ed;","js"]"##,
            r##"true"##,
        ),
        (r##"["isGlowValue",".titl\u00e9 { c\u00f6l\u00f6r: #222; }","js"]"##, r##"false"##),
        (
            r##"["isGlowValue","..c\u00f6l\u00f6r = C\u00f6l\u00f6r.fr\u00f6mARGB(","js"]"##,
            r##"false"##,
        ),
        (r##"["isGlowValue",">>`backgr\u00f6und: #4f46\u00e95;`;',","js"]"##, r##"true"##),
        (r##"["isGlowValue",":root { --\ud83d\ude00ccent: #4b3ff0; }","js"]"##, r##"true"##),
        (
            r##"["isGlowValue","t\u00e9xt-shad\u00f6w: 0 0 20px #7c3a\u00e9d;","js"]"##,
            r##"true"##,
        ),
        (r##"["isGlowValue","color: Colors.deepPurpleAccent","js"]"##, r##"true"##),
        (
            r##"["isGlowValue","g.addC\u00f6l\u00f6rSt\u00f6p(1, \"#f4f4f5\");","js"]"##,
            r##"false"##,
        ),
        (r##"["shadowTokens",""]"##, r##"[]"##),
        (r##"["shadowTokens","{"]"##, r##"["{"]"##),
        (r##"["shadowTokens","["]"##, r##"["["]"##),
        (r##"["shadowTokens","0"]"##, r##"["0"]"##),
        (r##"["shadowTokens","20"]"##, r##"["20"]"##),
        (r##"["shadowTokens","15"]"##, r##"["15"]"##),
        (r##"["shadowTokens","lg"]"##, r##"["lg"]"##),
        (r##"["shadowTokens","=="]"##, r##"["=="]"##),
        (r##"["shadowTokens","Color.bl\ud83d\ude00ck"]"##, r##"["Color.bl\ud83d\ude00ck"]"##),
        (
            r##"["shadowTokens","c\u00f6l\u00f6r: #646cff;"]"##,
            r##"["c\u00f6l\u00f6r:","#646cff;"]"##,
        ),
        (r##"["shadowTokens","\"C\u00f6l\u00f6r.fr\u00f6mARGB("]"##, r##"[]"##),
        (
            r##"["shadowTokens","--surfac\u00e9: #ffffff;"]"##,
            r##"["--surfac\u00e9:","#ffffff;"]"##,
        ),
        (
            r##"["shadowTokens","[\"glow-sh\ud83d\ude00dow\"],"]"##,
            r##"["[\"glow-sh\ud83d\ude00dow\"],"]"##,
        ),
        (
            r##"["shadowTokens","c\u00f6nst b = '#BB86FC';"]"##,
            r##"["c\u00f6nst","b","=","'#BB86FC';"]"##,
        ),
        (
            r##"["shadowTokens","c\u00f6nst c = '#646CFF';"]"##,
            r##"["c\u00f6nst","c","=","'#646CFF';"]"##,
        ),
        (
            r##"["shadowTokens","b\ud83d\ude00ckground: #7c3\ud83d\ude00ed;"]"##,
            r##"["b\ud83d\ude00ckground:","#7c3\ud83d\ude00ed;"]"##,
        ),
        (r##"["huedCssColor","0"]"##, r##"false"##),
        (r##"["huedCssColor","all"]"##, r##"true"##),
        (r##"["huedCssColor","$\u540d\u524d)"]"##, r##"false"##),
        (r##"["huedCssColor","fl\u00e9x"]"##, r##"false"##),
        (r##"["huedCssColor","one\r"]"##, r##"true"##),
        (r##"["huedCssColor","20)\r"]"##, r##"false"##),
        (r##"["huedCssColor","40,\r"]"##, r##"false"##),
        (r##"["huedCssColor","til\u00e9)"]"##, r##"false"##),
        (r##"["huedCssColor","Int\r"]"##, r##"true"##),
        (r##"["huedCssColor",".\ud83d\ude00ll)"]"##, r##"false"##),
        (r##"["huedCssColor","17))\r"]"##, r##"false"##),
        (r##"["huedCssColor","#4f46\u00e95"]"##, r##"true"##),
        (r##"["huedCssColor","0.23,\r"]"##, r##"false"##),
        (r##"["huedCssColor","body)\r"]"##, r##"false"##),
        (r##"["huedCssColor","tile)\r"]"##, r##"false"##),
        (r##"["huedCssColor","fade>\r"]"##, r##"false"##),
        (r##"["cssPixels",""]"##, r##""NaN""##),
        (r##"["cssPixels","0"]"##, r##"0"##),
        (r##"["cssPixels","8"]"##, r##"8"##),
        (r##"["cssPixels","6"]"##, r##"6"##),
        (r##"["cssPixels","1"]"##, r##"1"##),
        (r##"["cssPixels","3"]"##, r##"3"##),
        (r##"["cssPixels","19"]"##, r##"19"##),
        (r##"["cssPixels","14"]"##, r##"14"##),
        (r##"["cssPixels","$\u540d\u524d)"]"##, r##""NaN""##),
        (r##"["cssPixels","fl\u00e9x"]"##, r##""NaN""##),
        (r##"["cssPixels","til\u00e9)"]"##, r##""NaN""##),
        (r##"["cssPixels",".\ud83d\ude00ll)"]"##, r##""NaN""##),
        (r##"["cssPixels","#4f46\u00e95"]"##, r##""NaN""##),
        (r##"["cssPixels","\"w\u00e9b\""]"##, r##""NaN""##),
        (r##"["cssPixels","\"w\u00e9b\""]"##, r##""NaN""##),
        (r##"["cssPixels","\"w\u00e9b\""]"##, r##""NaN""##),
        (r##"["flatCssColor","0"]"##, r##"null"##),
        (r##"["flatCssColor","#111"]"##, r##""111111""##),
        (r##"["flatCssColor","#eee"]"##, r##""EEEEEE""##),
        (r##"["flatCssColor","#222"]"##, r##""222222""##),
        (r##"["flatCssColor","#fff"]"##, r##""FFFFFF""##),
        (r##"["flatCssColor","#888"]"##, r##""888888""##),
        (r##"["flatCssColor","#f0f"]"##, r##""FF00FF""##),
        (r##"["flatCssColor","#6200EE"]"##, r##""6200EE""##),
        (r##"["flatCssColor","$\u540d\u524d)"]"##, r##"null"##),
        (r##"["flatCssColor","fl\u00e9x"]"##, r##"null"##),
        (r##"["flatCssColor","one\r"]"##, r##"null"##),
        (r##"["flatCssColor","20)\r"]"##, r##"null"##),
        (r##"["flatCssColor","40,\r"]"##, r##"null"##),
        (r##"["flatCssColor","til\u00e9)"]"##, r##"null"##),
        (r##"["flatCssColor","Int\r"]"##, r##"null"##),
        (r##"["flatCssColor",".\ud83d\ude00ll)"]"##, r##"null"##),
        (r##"["paleTint","0"]"##, r##"false"##),
        (r##"["paleTint","#eef2ff"]"##, r##"true"##),
        (r##"["paleTint","$\u540d\u524d)"]"##, r##"false"##),
        (r##"["paleTint","fl\u00e9x"]"##, r##"false"##),
        (r##"["paleTint","one\r"]"##, r##"false"##),
        (r##"["paleTint","20)\r"]"##, r##"false"##),
        (r##"["paleTint","40,\r"]"##, r##"false"##),
        (r##"["paleTint","til\u00e9)"]"##, r##"false"##),
        (r##"["paleTint","Int\r"]"##, r##"false"##),
        (r##"["paleTint",".\ud83d\ude00ll)"]"##, r##"false"##),
        (r##"["paleTint","17))\r"]"##, r##"false"##),
        (r##"["paleTint","#4f46\u00e95"]"##, r##"false"##),
        (r##"["paleTint","0.23,\r"]"##, r##"false"##),
        (r##"["paleTint","body)\r"]"##, r##"false"##),
        (r##"["paleTint","tile)\r"]"##, r##"false"##),
        (r##"["paleTint","fade>\r"]"##, r##"false"##),
        (r##"["resolveCssVars","0",[]]"##, r##""0""##),
        (r##"["resolveCssVars"," ",[]]"##, r##"" ""##),
        (r##"["resolveCssVars","8",[]]"##, r##""8""##),
        (r##"["resolveCssVars","6",[]]"##, r##""6""##),
        (r##"["resolveCssVars","1",[]]"##, r##""1""##),
        (r##"["resolveCssVars","$",[]]"##, r##""$""##),
        (r##"["resolveCssVars","[",[]]"##, r##""[""##),
        (r##"["resolveCssVars","Y",[]]"##, r##""Y""##),
        (r##"["resolveCssVars","$\u540d\u524d)",[]]"##, r##""$\u540d\u524d)""##),
        (r##"["resolveCssVars","fl\u00e9x",[]]"##, r##""fl\u00e9x""##),
        (r##"["resolveCssVars","one\r",[]]"##, r##""one\r""##),
        (r##"["resolveCssVars","20)\r",[]]"##, r##""20)\r""##),
        (r##"["resolveCssVars","40,\r",[]]"##, r##""40,\r""##),
        (r##"["resolveCssVars","til\u00e9)",[]]"##, r##""til\u00e9)""##),
        (r##"["resolveCssVars","Int\r",[]]"##, r##""Int\r""##),
        (r##"["resolveCssVars",".\ud83d\ude00ll)",[]]"##, r##"".\ud83d\ude00ll)""##),
        (r##"["shownRun","<input type","js",1]"##, r##"true"##),
        (
            r##"["shownRun","<pre class=\"sample\">\n<h1>Welcome back, Sarah","js",1]"##,
            r##"false"##,
        ),
        (r##"["shownRun","<span>\ud83d\ude80</span>\n","js",1]"##, r##"true"##),
        (r##"["shownRun","<p>{post.date} \u00b7 {","js",1]"##, r##"true"##),
        (r##"["shownRun","<h1>Hi, {nam\u00e9}</h1>\n","js",1]"##, r##"true"##),
        (r##"["shownRun","<Badg\u00e9>{`H\u00f6t`}</Badg\u00e9>","js",1]"##, r##"true"##),
        (
            r##"["shownRun","<p>El\u00e9vat\u00e9 th\u00e9 r\u00f6\u00f6m</p>","js",1]"##,
            r##"true"##,
        ),
        (r##"["shownRun","<Text>\ud83d\udd25 {count}</Text>","js",1]"##, r##"true"##),
        (
            r##"["shownRun","<label>\u53d1\u751f\u9519\u8bef\u65f6\u901a\u77e5\u6211</label>\n","js",1]"##,
            r##"true"##,
        ),
        (r##"["shownRun","<h1>Vite + React</h1>\r\n","js",1]"##, r##"true"##),
        (
            r##"["shownRun","<Chip l\ud83d\ude00bel={'Bet\ud83d\ude00'} />","js",1]"##,
            r##"true"##,
        ),
        (r##"["shownRun","<p>Bentornato, Ana</p>\r\n","js",1]"##, r##"true"##),
        (r##"["shownRun","<td>All-in-\u00f6n\u00e9 suit\u00e9s</td>","js",1]"##, r##"true"##),
        (r##"["shownRun","<h1>{`H\u00e9y ${nam\u00e9}`}</h1>\n","js",1]"##, r##"true"##),
        (r##"["shownRun","<span>\ud83d\udd25 0-day streak</span>","js",1]"##, r##"true"##),
        (
            r##"["shownRun","<a title=\"\u2605\u2605\u2605\u2605\u2605\">\u2605\u2605\u2605\u2605\u2605</a>","js",1]"##,
            r##"true"##,
        ),
        (r##"["themeIconTile","<p"]"##, r##"true"##),
        (r##"["themeIconTile","<ThemeIcon size={''}/"]"##, r##"false"##),
        (r##"["themeIconTile","<Vi\u00e9w"]"##, r##"true"##),
        (r##"["themeIconTile","<T\u00e9xt"]"##, r##"true"##),
        (r##"["themeIconTile","<Vi\u00e9w"]"##, r##"true"##),
        (r##"["themeIconTile","<H\u00f6m\u00e9"]"##, r##"true"##),
        (r##"["themeIconTile","<R\u00f6w/"]"##, r##"true"##),
        (r##"["themeIconTile","<Fi\u00e9ld"]"##, r##"true"##),
        (r##"["themeIconTile","<styl\u00e9"]"##, r##"true"##),
        (r##"["themeIconTile","<sp\ud83d\ude00n"]"##, r##"true"##),
        (r##"["themeIconTile","<styl\u00e9"]"##, r##"true"##),
        (r##"["themeIconTile","<Badg\u00e9"]"##, r##"true"##),
        (r##"["themeIconTile","<Butt\u00f6n"]"##, r##"true"##),
        (r##"["themeIconTile","<B\ud83d\ude00dge"]"##, r##"true"##),
        (r##"["themeIconTile","<manif\u00e9st"]"##, r##"true"##),
        (r##"["themeIconTile","<t\u00e9mplat\u00e9"]"##, r##"true"##),
        (r##"["thickHuedSides",[["y","4"]]]"##, r##"[]"##),
        (
            r##"["thickHuedSides",[["border-left","thick double theme('colors.purple.500')"]]]"##,
            r##"["left"]"##,
        ),
        (
            r##"["thickHuedSides",[["border-inline-end-color","red"],["border-inline-end","3px"]]]"##,
            r##"["inline-end"]"##,
        ),
        (
            r##"["thickHuedSides",[["border-radius","6px"],["border-inline-start","5px solid tomato"]]]"##,
            r##"["inline-start"]"##,
        ),
        (r##"["thickHuedSides",[["y","4"]]]"##, r##"[]"##),
        (r##"["thickHuedSides",[["p","2"]]]"##, r##"[]"##),
        (r##"["thickHuedSides",[["y","1"]]]"##, r##"[]"##),
        (r##"["thickHuedSides",[["x","1"]]]"##, r##"[]"##),
        (r##"["thickHuedSides",[["x","1"]]]"##, r##"[]"##),
        (r##"["thickHuedSides",[["n","1"]]]"##, r##"[]"##),
        (r##"["thickHuedSides",[["n","0"]]]"##, r##"[]"##),
        (r##"["thickHuedSides",[["w","0"]]]"##, r##"[]"##),
        (r##"["thickHuedSides",[["w","0"]]]"##, r##"[]"##),
        (r##"["thickHuedSides",[["y","4"]]]"##, r##"[]"##),
        (r##"["thickHuedSides",[["w","0"]]]"##, r##"[]"##),
        (r##"["thickHuedSides",[["w","0"]]]"##, r##"[]"##),
        (r##"["cssCardBox",[["y","4"]]]"##, r##"false"##),
        (r##"["cssCardBox",[["border-radius","4px"]]]"##, r##"true"##),
        (r##"["cssCardBox",[["y","4"]]]"##, r##"false"##),
        (r##"["cssCardBox",[["p","2"]]]"##, r##"false"##),
        (r##"["cssCardBox",[["y","1"]]]"##, r##"false"##),
        (r##"["cssCardBox",[["x","1"]]]"##, r##"false"##),
        (r##"["cssCardBox",[["x","1"]]]"##, r##"false"##),
        (r##"["cssCardBox",[["n","1"]]]"##, r##"false"##),
        (r##"["cssCardBox",[["n","0"]]]"##, r##"false"##),
        (r##"["cssCardBox",[["w","0"]]]"##, r##"false"##),
        (r##"["cssCardBox",[["w","0"]]]"##, r##"false"##),
        (r##"["cssCardBox",[["y","4"]]]"##, r##"false"##),
        (r##"["cssCardBox",[["w","0"]]]"##, r##"false"##),
        (r##"["cssCardBox",[["w","0"]]]"##, r##"false"##),
        (r##"["cssCardBox",[["w","0"]]]"##, r##"false"##),
        (r##"["cssCardBox",[["n","0"]]]"##, r##"false"##),
        (r##"["pseudoStripe",[["y","4"]]]"##, r##"false"##),
        (
            r##"["pseudoStripe",[["position","absolute"],["inset","0 auto 0 0"],["width","5px"],["background","tomato"]]]"##,
            r##"true"##,
        ),
        (r##"["pseudoStripe",[["y","4"]]]"##, r##"false"##),
        (r##"["pseudoStripe",[["p","2"]]]"##, r##"false"##),
        (r##"["pseudoStripe",[["y","1"]]]"##, r##"false"##),
        (r##"["pseudoStripe",[["x","1"]]]"##, r##"false"##),
        (r##"["pseudoStripe",[["x","1"]]]"##, r##"false"##),
        (r##"["pseudoStripe",[["n","1"]]]"##, r##"false"##),
        (r##"["pseudoStripe",[["n","0"]]]"##, r##"false"##),
        (r##"["pseudoStripe",[["w","0"]]]"##, r##"false"##),
        (r##"["pseudoStripe",[["w","0"]]]"##, r##"false"##),
        (r##"["pseudoStripe",[["y","4"]]]"##, r##"false"##),
        (r##"["pseudoStripe",[["w","0"]]]"##, r##"false"##),
        (r##"["pseudoStripe",[["w","0"]]]"##, r##"false"##),
        (r##"["pseudoStripe",[["w","0"]]]"##, r##"false"##),
        (r##"["pseudoStripe",[["n","0"]]]"##, r##"false"##),
        (r##"["cssIconTile",[["y","4"]],[]]"##, r##"false"##),
        (
            r##"["cssIconTile",[["inline-size","3rem"],["block-size","48px"],["border-radius",".75rem"],["display","flex"],["justify-content","center"],["background","#ede9fe"]],[]]"##,
            r##"true"##,
        ),
        (r##"["cssIconTile",[["y","4"]],[]]"##, r##"false"##),
        (r##"["cssIconTile",[["p","2"]],[]]"##, r##"false"##),
        (r##"["cssIconTile",[["x","1"]],[]]"##, r##"false"##),
        (r##"["cssIconTile",[["x","1"]],[]]"##, r##"false"##),
        (r##"["cssIconTile",[["n","1"]],[]]"##, r##"false"##),
        (r##"["cssIconTile",[["n","0"]],[]]"##, r##"false"##),
        (r##"["cssIconTile",[["w","0"]],[]]"##, r##"false"##),
        (r##"["cssIconTile",[["w","0"]],[]]"##, r##"false"##),
        (r##"["cssIconTile",[["y","4"]],[]]"##, r##"false"##),
        (r##"["cssIconTile",[["w","0"]],[]]"##, r##"false"##),
        (r##"["cssIconTile",[["w","0"]],[]]"##, r##"false"##),
        (r##"["cssIconTile",[["w","0"]],[]]"##, r##"false"##),
        (r##"["cssIconTile",[["n","0"]],[]]"##, r##"false"##),
        (r##"["cssIconTile",[["n","0"]],[]]"##, r##"false"##),
        (r##"["lastDeclaration",[["y","4"]],"y"]"##, r##""4""##),
        (r##"["lastDeclaration",[["a","b"]],"a"]"##, r##""b""##),
        (r##"["lastDeclaration",[["y","1"]],"y"]"##, r##""1""##),
        (r##"["lastDeclaration",[["w","0"]],"w"]"##, r##""0""##),
        (r##"["lastDeclaration",[["y","-6"]],"y"]"##, r##""-6""##),
        (r##"["lastDeclaration",[["y","-0"]],"y"]"##, r##""-0""##),
        (r##"["lastDeclaration",[["y","20"]],"y"]"##, r##""20""##),
        (r##"["lastDeclaration",[["y","40"]],"y"]"##, r##""40""##),
        (r##"["lastDeclaration",[["n","1"]],"n"]"##, r##""1""##),
        (r##"["lastDeclaration",[["w","0"]],"w"]"##, r##""0""##),
        (r##"["lastDeclaration",[["y","1"]],"y"]"##, r##""1""##),
        (r##"["lastDeclaration",[["x","1"]],"x"]"##, r##""1""##),
        (r##"["lastDeclaration",[["n","0"]],"n"]"##, r##""0""##),
        (r##"["lastDeclaration",[["n","0"]],"n"]"##, r##""0""##),
        (r##"["lastDeclaration",[["x","1"]],"x"]"##, r##""1""##),
        (r##"["lastDeclaration",[["a","1"]],"a"]"##, r##""1""##),
        (r##"["isDefaultAccent",""]"##, r##"false"##),
        (r##"["isDefaultAccent","7C3AED"]"##, r##"true"##),
        (r##"["isDefaultAccent","zz"]"##, r##"false"##),
        (r##"["isDefaultAccent","7C3AE"]"##, r##"false"##),
        (r##"["isDefaultAccent","7C3AED"]"##, r##"true"##),
        (r##"["isDefaultAccent","EC4899"]"##, r##"false"##),
        (r##"["isDefaultAccent","8B5CF6"]"##, r##"true"##),
        (r##"["isDefaultAccent","7C3AED"]"##, r##"true"##),
        (r##"["isDefaultAccent","EC4899"]"##, r##"false"##),
        (r##"["isDefaultAccent","4F46E5"]"##, r##"true"##),
        (r##"["isDefaultAccent","FFFFFF"]"##, r##"false"##),
        (r##"["isDefaultAccent","BB86FC"]"##, r##"false"##),
        (r##"["isDefaultAccent","BB86FC"]"##, r##"false"##),
        (r##"["isDefaultAccent","6200EE"]"##, r##"true"##),
        (r##"["isDefaultAccent","6200EE"]"##, r##"true"##),
        (r##"["isDefaultAccent","3700B3"]"##, r##"false"##),
        (r##"["tailwindStripe",[]]"##, r##"null"##),
        (
            r##"["tailwindStripe",["border-l-4","border-sky-500","pl-6","ml-3"]]"##,
            r##""border-l-4""##,
        ),
        (
            r##"["tailwindStripe",["md:border-l-[3px]","border-l-[#7c3aed]","p-4","shadow"]]"##,
            r##""md:border-l-[3px]""##,
        ),
        (
            r##"["tailwindStripe",["rounded-md","border-s-[3px]","border-s-[#0ea5e9]","p-3"]]"##,
            r##""border-s-[3px]""##,
        ),
        (
            r##"["tailwindStripe",["border-s-[0.25rem]","border-s-[var(--accent)]","rounded"]]"##,
            r##""border-s-[0.25rem]""##,
        ),
        (
            r##"["tailwindStripe",["rounded-lg","border-t-4","border-indigo-500","bg-white","p-6","shadow"]]"##,
            r##""border-t-4""##,
        ),
        (r##"["tailwindStripe",[]]"##, r##"null"##),
        (r##"["tailwindStripe",[]]"##, r##"null"##),
        (r##"["tailwindStripe",[]]"##, r##"null"##),
        (r##"["tailwindStripe",[]]"##, r##"null"##),
        (r##"["tailwindStripe",[]]"##, r##"null"##),
        (r##"["tailwindStripe",[]]"##, r##"null"##),
        (r##"["tailwindStripe",[]]"##, r##"null"##),
        (r##"["tailwindStripe",[]]"##, r##"null"##),
        (r##"["tailwindStripe",[]]"##, r##"null"##),
        (r##"["tailwindStripe",["x"]]"##, r##"null"##),
        (r##"["bootstrapStripe",[]]"##, r##"null"##),
        (
            r##"["bootstrapStripe",["border-start","border-4","border-primary","card"]]"##,
            r##""border-start""##,
        ),
        (
            r##"["bootstrapStripe",["border-end","border-3","border-success-subtle","bg-light","p-3"]]"##,
            r##""border-end""##,
        ),
        (r##"["bootstrapStripe",[]]"##, r##"null"##),
        (r##"["bootstrapStripe",[]]"##, r##"null"##),
        (r##"["bootstrapStripe",[]]"##, r##"null"##),
        (r##"["bootstrapStripe",[]]"##, r##"null"##),
        (r##"["bootstrapStripe",[]]"##, r##"null"##),
        (r##"["bootstrapStripe",[]]"##, r##"null"##),
        (r##"["bootstrapStripe",[]]"##, r##"null"##),
        (r##"["bootstrapStripe",[]]"##, r##"null"##),
        (r##"["bootstrapStripe",[]]"##, r##"null"##),
        (r##"["bootstrapStripe",["x"]]"##, r##"null"##),
        (r##"["bootstrapStripe",["y"]]"##, r##"null"##),
        (r##"["bootstrapStripe",["x"]]"##, r##"null"##),
        (r##"["bootstrapStripe",["x"]]"##, r##"null"##),
        (r##"["tailwindBox",[]]"##, r##"false"##),
        (r##"["tailwindBox",["card"]]"##, r##"true"##),
        (r##"["tailwindBox",[]]"##, r##"false"##),
        (r##"["tailwindBox",[]]"##, r##"false"##),
        (r##"["tailwindBox",[]]"##, r##"false"##),
        (r##"["tailwindBox",[]]"##, r##"false"##),
        (r##"["tailwindBox",[]]"##, r##"false"##),
        (r##"["tailwindBox",[]]"##, r##"false"##),
        (r##"["tailwindBox",[]]"##, r##"false"##),
        (r##"["tailwindBox",[]]"##, r##"false"##),
        (r##"["tailwindBox",[]]"##, r##"false"##),
        (r##"["tailwindBox",["x"]]"##, r##"false"##),
        (r##"["tailwindBox",["y"]]"##, r##"false"##),
        (r##"["tailwindBox",["x"]]"##, r##"false"##),
        (r##"["tailwindBox",["x"]]"##, r##"false"##),
        (r##"["tailwindBox",["x"]]"##, r##"false"##),
        (r##"["glowLayers","","js"]"##, r##"[""]"##),
        (r##"["glowLayers","{","js"]"##, r##"["{"]"##),
        (r##"["glowLayers","[","js"]"##, r##"["["]"##),
        (r##"["glowLayers","0","js"]"##, r##"[]"##),
        (r##"["glowLayers","lg","js"]"##, r##"["lg"]"##),
        (r##"["glowLayers","==","js"]"##, r##"["=="]"##),
        (r##"["glowLayers","#7C","js"]"##, r##"["#7C"]"##),
        (r##"["glowLayers","${x","js"]"##, r##"["${x"]"##),
        (r##"["glowLayers","","js"]"##, r##"[""]"##),
        (r##"["glowLayers","","js"]"##, r##"[""]"##),
        (r##"["glowLayers","","js"]"##, r##"[""]"##),
        (r##"["glowLayers","","js"]"##, r##"[""]"##),
        (r##"["glowLayers","","js"]"##, r##"[""]"##),
        (r##"["glowLayers","","js"]"##, r##"[""]"##),
        (r##"["glowLayers","","js"]"##, r##"[""]"##),
        (r##"["glowLayers","{","js"]"##, r##"["{"]"##),
        (r##"["ownScrollViewMaps","<KeyboardAwareScrollView />",24]"##, r##"[false,3]"##),
        (r##"["ownScrollViewMaps","<KeyboardAwareScrollView />",27]"##, r##"[false,0]"##),
        (r##"["ownScrollViewMaps",", '`<ScrollView>`', 'cond && ",15]"##, r##"[false,14]"##),
        (r##"["ownScrollViewMaps",", '`<ScrollView>`', 'cond && ",16]"##, r##"[false,13]"##),
        (
            r##"["ownScrollViewMaps","cond && '<ScrollView horizontal>'",32]"##,
            r##"[false,1]"##,
        ),
        (
            r##"["ownScrollViewMaps","<ScrollView><ScrollView horizontal>",11]"##,
            r##"[false,35]"##,
        ),
        (
            r##"["ownScrollViewMaps","<ScrollView><ScrollView horizontal>",12]"##,
            r##"[false,34]"##,
        ),
        (
            r##"["ownScrollViewMaps","<ScrollView><ScrollView horizontal>",23]"##,
            r##"[false,12]"##,
        ),
        (
            r##"["ownScrollViewMaps","<BottomSheetScrollView><Item/></BottomSheetScrollView>",22]"##,
            r##"[false,8]"##,
        ),
        (
            r##"["ownScrollViewMaps","<BottomSheetScrollView><Item/></BottomSheetScrollView>",23]"##,
            r##"[false,7]"##,
        ),
        (
            r##"["ownScrollViewMaps","<ScrollView horizont\ud83d\ude00l>{items.m\ud83d\ude00p(i => <Row/>)}</ScrollView>",11]"##,
            r##"[false,38]"##,
        ),
        (
            r##"["ownScrollViewMaps","<ScrollView horizont\ud83d\ude00l>{items.m\ud83d\ude00p(i => <Row/>)}</ScrollView>",24]"##,
            r##"[false,25]"##,
        ),
        (
            r##"["ownScrollViewMaps","<ScrollView>\n  <FlatList horizontal data={d} />\n</ScrollView>",11]"##,
            r##"[false,59]"##,
        ),
        (
            r##"["ownScrollViewMaps","<ScrollView>\n  <FlatList horizontal data={d} />\n</ScrollView>",12]"##,
            r##"[false,58]"##,
        ),
        (
            r##"["ownScrollViewMaps","<ScrollView>\n  {items.map((i) => <Row key={i} />)}\n</ScrollView>",11]"##,
            r##"[true,40]"##,
        ),
        (
            r##"["ownScrollViewMaps","<ScrollView>\n  {items.map((i) => <Row key={i} />)}\n</ScrollView>",12]"##,
            r##"[true,39]"##,
        ),
        (r##"["eagerCustomScrollSliver","(issue #793)"]"##, r##"false"##),
        (
            r##"["eagerCustomScrollSliver","(slivers: [SliverToBoxAdapter(child: const Wrap(children: List<Widget>.of(chips.map(c => Chip(c)), growable: false)))])"]"##,
            r##"true"##,
        ),
        (r##"["eagerCustomScrollSliver","(issue #793)"]"##, r##"false"##),
        (r##"["eagerCustomScrollSliver","(issue #793)"]"##, r##"false"##),
        (
            r##"["eagerCustomScrollSliver","(slivers: [SliverToBoxAdapter(child: Column(children: const <Widget>[Text(\"x\")]))])"]"##,
            r##"false"##,
        ),
        (
            r##"["eagerCustomScrollSliver","(slivers: [SliverList(delegate: const SliverChildListDelegate.fixed(<Widget>[Text('a'), if (x) ...items.map(f) else Text('b')]))])"]"##,
            r##"true"##,
        ),
        (
            r##"["eagerCustomScrollSliver","(slivers: [SliverToBoxAdapter(child: Column(children: items.map((e) => Text(e)).toList())), SliverList.list(children: [for (var i in a) Text(i)]), SliverList(delegate: SliverChildListDelegate([...rows.map(build)]))])"]"##,
            r##"true"##,
        ),
    ];
}
