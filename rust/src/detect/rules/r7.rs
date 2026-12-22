use std::collections::HashSet;

use indexmap::IndexMap;

use super::Ctx;
use crate::detect::helpers::*;
use crate::js::*;
use crate::re;

fn g(m: &M, i: usize) -> &[u16] {
    m.g(i).unwrap_or_default()
}

fn mend(m: &M) -> i64 {
    m.end as i64
}

fn sort_hits(hits: &mut [i64]) {
    sort_by(hits, |a, b| (*a - *b) as f64);
}

pub fn animate_layout(ctx: &Ctx) -> Vec<i64> {
    let stack = ctx.stack;
    let uncommented = blank_comments(ctx.code, stack, None);
    let code = &uncommented[..];
    let mut hits = Vec::new();
    let layout = re!(
        r"(?<![\w-])(?:width|height|block-size|inline-size|top|left|right|bottom|margin(?:-(?:top|right|bottom|left|inline|block)(?:-(?:start|end))?)?|padding(?:-(?:top|right|bottom|left|inline|block)(?:-(?:start|end))?)?|inset(?:-(?:top|right|bottom|left|inline|block)(?:-(?:start|end))?)?|gap|grid-template-(?:rows|columns))(?![\w-])"
    );
    let mut row_values: Vec<S> = Vec::new();
    for m in matches(&re!(r#"(?<![\w-])grid-template-rows\s*:\s*([^;{}"'`<>\]\n]*)"#, "i"), code) {
        row_values.push(g(&m, 1).to_vec());
    }
    for m in matches(&re!(r#"(?<![\w-])grid-rows-(\[[^\]\s"'`]*\]|[^\s"'`]+)"#), code) {
        row_values.push(replace(g(&m, 1), &mut re!(r"^\[(.*)\]$"), w!("$1")));
    }
    for m in matches(&re!(r"\bgridTemplateRows\s*[:=]\s*([^,;}\n]*)"), code) {
        let value = g(&m, 1);
        let literals: Vec<S> = match_all(value, &re!(r#"(["'`])([^"'`]*)\1"#, "g"))
            .iter()
            .map(|l| g(l, 2).to_vec())
            .collect();
        if literals.is_empty() {
            row_values.push(value.to_vec());
        } else {
            row_values.extend(literals);
        }
    }
    let row_values: Vec<S> = row_values.iter().map(|v| trim(v).to_vec()).collect();
    let accordion =
        row_values.iter().any(|v| eq(v, "0fr")) && row_values.iter().all(|v| re!(r"^[01]fr(?:\s*!important)?$", "i").is_match(v));
    let moves = |list: &[u16]| -> bool {
        if accordion {
            layout.is_match(&replace(list, &mut re!(r"(?<![\w-])grid-template-rows(?![\w-])", "gi"), w!("")))
        } else {
            layout.is_match(list)
        }
    };
    for m in matches(&re!(r#"(?<![\w-])transition(?:-property)?\s*:\s*([^;{}"'`<>\n]*)"#, "i"), code) {
        if moves(g(&m, 1)) {
            hits.push(m.idx());
        }
    }
    if stack == "js" || stack == "web" {
        for m in matches(
            &re!(r#"(?<![\w$-])(["']?)transition(?:Property)?\1\s*(?:=\s*(?:\{\s*)?|:\s*)(["'`])([^"'`\n]*)\2"#),
            code,
        ) {
            let list = replace(
                g(&m, 3),
                &mut re!(r"(?<![\w-])(?:min|max)-(?:width|height|block-size|inline-size)", "g"),
                w!(""),
            );
            if moves(&list) {
                hits.push(m.idx());
            }
        }
    }
    for m in matches(&re!(r#"(?<![\w:-])transition-\[([^\]\s"'`]*)\]"#), code) {
        if moves(&replace(g(&m, 1), &mut re!(r"_", "g"), w!(" "))) {
            hits.push(m.idx());
        }
    }

    let motion_layout = re!(
        r#"(?<![\w$.-])(["']?)(?:width|height|blockSize|inlineSize|top|left|right|bottom|inset(?:Top|Right|Bottom|Left|(?:Inline|Block)(?:Start|End)?)?|(?:margin|padding)(?:Top|Right|Bottom|Left|(?:Inline|Block)(?:Start|End)?)?|gap)\1\s*:"#
    );
    let mut read_to = -1;
    for m in matches(
        &re!(r"(?<![\w.-])(?:initial|animate|exit|variants|whileHover|whileTap|whileFocus|whileInView|whileDrag)\s*=\s*\{\s*\{"),
        code,
    ) {
        if m.idx() < read_to {
            continue;
        }
        let open = mend(&m) - 1;
        read_to = close_of(code, open);
        if motion_layout.is_match(sub(code, open, read_to)) {
            hits.push(m.idx());
        }
    }

    for m in matches(&re!(r"@keyframes\s+([^\s{]+)\s*\{"), code) {
        if loading_animation_name().is_match(g(&m, 1)) {
            continue;
        }
        let brace = mend(&m) - 1;
        let end = close_index(code, brace, false);
        let body = if end == -1 { sub_from(code, brace) } else { sub(code, brace, end) };
        let declared = blank_literals(body, stack, false);
        let target = if accordion {
            replace(&declared, &mut re!(r"(?<![\w-])grid-template-rows(?=\s*:)", "gi"), w!(""))
        } else {
            declared
        };
        if re!(
            r"(?:^|[{;\s])(?:width|height|block-size|inline-size|top|left|right|bottom|margin(?:-[a-z-]+)?|padding(?:-[a-z-]+)?|inset(?:-[a-z-]+)?|gap|grid-template-(?:rows|columns))\s*:",
            "i"
        )
        .is_match(&target)
        {
            hits.push(m.idx());
        }
    }
    hits
}

pub fn rtl_physical(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let rtl_script = re!(r"[\u0590-\u05ff\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]");
    let rtl = re!(r#"\bdir\b[^\n]{0,60}["'`]rtl["'`]|(?<![\w-])direction\s*:\s*rtl\b"#).is_match(code)
        || re!(r"[\u0590-\u05ff\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]{3}").is_match(code);
    if !rtl {
        return vec![];
    }
    if re!(r#"(?<![\w-])(?:rtl|ltr):|\[dir\s*=\s*["']?rtl|:dir\(\s*rtl\s*\)|\bI18nManager\b"#).is_match(code) {
        return vec![];
    }
    let mut hits = Vec::new();
    let physical = re!(
        r"(?<![\w\[-])-?(?:m[lr]|p[lr]|border-[lr]|rounded-[lr]|rounded-[tb][lr]|scroll-[mp][lr])-[\w.\[\]/]+|(?<![\w\[-])(?:border-[lr]|rounded-[lr]|rounded-[tb][lr])(?![\w-])|(?<![\w-])(?:text|float)-(?:left|right)(?![\w-])|(?<![\w-])-?(?:left|right)-[\w.\[\]/]+"
    );
    for m in matches(&re!(r#"(?<![\w-])(?:class|className)\s*=\s*(["'])([^"'\n]*)\1"#), code) {
        if let Some(hit) = physical.find(g(&m, 2)) {
            hits.push(m.idx() + index_of(m.s(), g(&m, 2)) + hit.idx());
            break;
        }
    }

    for m in matches(&re!(r#"(?<![\w-])(?::|v-bind:)class\s*=\s*(?:"([^"\n]*)"|'([^'\n]*)')"#), code) {
        let val = m.g(1).or(m.g(2)).unwrap_or_default();
        let val_at = m.idx() + index_of(m.s(), val);
        let mut hit_at = -1;
        for lit in matches(&re!(r#"(['"])([^'"\n]*)\1"#), val) {
            if let Some(hit) = physical.find(g(&lit, 2)) {
                hit_at = val_at + lit.idx() + 1 + hit.idx();
                break;
            }
        }

        if hit_at != -1 {
            hits.push(hit_at);
            break;
        }
    }

    for m in matches(&re!(r"(?<=[\s<])(?:class:|\[class\.)([^\s=/>\]]+)"), code) {
        if let Some(hit) = physical.find(g(&m, 1))
            && hit.index == 0
        {
            hits.push(m.idx());
            break;
        }
    }
    let mut call_end = -1;
    for m in matches(&re!(r"(?<![\w-])(?:class|className)\s*=\s*\{"), code) {
        let open = index_of_from(code, w!("{"), m.idx());
        if open < call_end {
            continue;
        }
        let close = close_of(code, open);
        call_end = close;
        if close <= open || close - open > 4000 {
            continue;
        }
        let body = sub(code, open + 1, close);
        let mut literal = re!(r#""[^"\n]*"|'[^'\n]*'|`[^`]*`"#, "g");
        let mut at = -1;
        while let Some(lit) = literal.exec(body) {
            if let Some(hit) = physical.find(lit.s()) {
                at = open + 1 + lit.idx() + hit.idx();
                break;
            }
        }
        if at != -1 {
            hits.push(at);
            break;
        }
    }
    let physical_css = re!(
        r"(?<![\w-])(?:(?:(?:scroll-)?(?:margin|padding)|border)-(?:left|right)\s*:|(?:left|right)\s*:|border-(?:top|bottom)-(?:left|right)-radius\s*:|text-align\s*:\s*(?:left|right)\b|float\s*:\s*(?:left|right)\b)"
    );
    let sheets = stylesheets(code, stack);
    for sheet in &sheets {
        if let Some(hit) = physical_css.find(&sheet.text) {
            hits.push(sheet.offset + hit.idx());
            break;
        }
    }
    let style_key = re!(
        r#"(?<![\w$.-])(["']?)(?:(?:margin|padding|scroll(?:Margin|Padding))(?:Left|Right)|left|right|border(?:Left|Right)\w*|borderTop(?:Left|Right)Radius|borderBottom(?:Left|Right)Radius)\1\s*:|(?<![\w$.-])(["']?)(?:textAlign|float)\2\s*:\s*(["'`])(?:left|right)\3"#
    );
    let mut read_to = -1;
    for m in matches(&re!(r"(?<![\w-])style\s*=\s*\{\s*\{"), code) {
        if m.idx() < read_to {
            continue;
        }
        let open = mend(&m) - 1;
        read_to = close_of(code, open);
        let body = sub(code, open, read_to);
        if let Some(hit) = style_key.find(body) {
            hits.push(open + hit.idx());
            break;
        }
    }
    let inline = first_hit(code, &re!(r#"(?<![\w:.-])style\s*=\s*(["'])([^"'\n]*)\1"#), &physical_css)
        .or_else(|| first_hit(code, &re!(r#"(?<![\w-])(?::|v-bind:)style\s*=\s*(")(\{[^"]*\})""#), &style_key))
        .or_else(|| first_hit(code, &re!(r#"(?<![\w-])(?::|v-bind:)style\s*=\s*(')(\{[^']*\})'"#), &style_key));
    if let Some(inline) = inline {
        hits.push(inline);
    }

    if rtl_script.is_match(code)
        && let Some(spaced) = re!(
            r#"(?<![\w:-])tracking-(?:wide|wider|widest|\[(?:0?\.\d*[1-9]|[1-9])[^\]]*\])|(?<![\w-])letter-spacing\s*:\s*(?:0?\.\d*[1-9]|[1-9])|(?<![\w$.-])(["']?)letterSpacing\1\s*:\s*(?:["'`]?\s*(?:0?\.\d*[1-9]|[1-9])|(["'`])(?:wide|wider|widest)\2)|(?<![\w-])letterSpacing\s*=\s*(?:\{\s*)?(?:(["'`])(?:0?\.\d*[1-9]|[1-9]|wide|wider|widest)\3|(?:0?\.\d*[1-9]|[1-9]))"#
        )
        .find(code)
    {
        hits.push(spaced.idx());
    }
    hits
}

fn quiet_owner(code: &[u16], index: i64) -> bool {
    let Some(tag) = owner_tag(code, index, false) else { return false };
    if tag.is_empty() {
        return false;
    }
    let name = re!(r"^<([\w.:-]+)").find(&tag).map(|m| g(&m, 1).to_vec()).unwrap_or_default();
    edge_quiet_tag().is_match(&name)
        || re!(r#"\srole\s*=\s*["'{]*\s*["']?(?:alert|status|note|tab|menuitem)\b"#).is_match(&tag)
        || re!(r"\saria-current\s*=").is_match(&tag)
}

fn chakra_prop_name(prop: &[u16]) -> Option<&'static str> {
    let table: [(&str, &str); 15] = [
        ("p", "padding"),
        ("px", "padding"),
        ("py", "padding"),
        ("paddingX", "padding"),
        ("paddingY", "padding"),
        ("pt", "paddingTop"),
        ("pb", "paddingBottom"),
        ("pl", "paddingLeft"),
        ("pr", "paddingRight"),
        ("ps", "paddingInlineStart"),
        ("pe", "paddingInlineEnd"),
        ("bg", "background"),
        ("bgColor", "background"),
        ("rounded", "borderRadius"),
        ("shadow", "boxShadow"),
    ];
    table.iter().find(|(k, _)| eq(prop, k)).map(|(_, v)| *v)
}

fn object_prototype_key(prop: &[u16]) -> bool {
    [
        "constructor",
        "hasOwnProperty",
        "isPrototypeOf",
        "propertyIsEnumerable",
        "toString",
        "valueOf",
        "toLocaleString",
    ]
    .iter()
    .any(|k| eq(prop, k))
}

fn is_styled_suffix(suffix: &[u16]) -> bool {
    let mut pos = 0;
    if let Some(attrs) = re!(r"^\s*\.attrs\s*\(").find(suffix) {
        let close = close_index(suffix, mend(&attrs) - 1, false);
        if close == -1 {
            return false;
        }
        pos = close;
        while pos < suffix.len() as i64 && ch(suffix, pos).is_some_and(is_space) {
            pos += 1;
        }
    }
    if pos >= suffix.len() as i64 {
        return true;
    }
    let rest = sub_from(suffix, pos);
    starts_with(rest, w!("<")) && !includes(&top_level_only(rest, None), w!(";")) && skip_type_arguments(rest, 0) == rest.len() as i64
}

fn skip_quoted(code: &[u16], at: i64, end: i64) -> i64 {
    let quote = ch(code, at);
    if prose_apostrophe(code, at) {
        return at;
    }
    let mut i = at + 1;
    while i < end {
        if is(code, i, '\\') {
            if is(code, i + 1, '\r') && is(code, i + 2, '\n') {
                i += 2;
            } else {
                i += 1;
            }
        } else if is(code, i, '\n') || ch(code, i) == quote {
            return i + 1;
        }
        i += 1;
    }
    end
}

fn collect_tagged(code: &[u16], from: i64, to: i64, depth: i64, out: &mut Vec<Sheet>) {
    let template_tag = re!(r"(?<![\w$.])(?:css|styled(?:\.([\w$]+)|\s*\([^()\n]*\)))(?=[\s.<]|$)");
    let mut delimiters = re!(r#"["'`/]"#, "g");
    delimiters.last_index = from.max(0) as usize;
    while let Some(token) = delimiters.exec(code) {
        if token.idx() >= to {
            break;
        }
        let start = token.idx();
        if !eq(token.s(), "`") {
            let end = if eq(token.s(), "/") {
                if regex_in_expression(code, start) {
                    skip_regex(code, start)
                } else {
                    skip_expression_literal(code, start, to)
                }
            } else {
                skip_quoted(code, start, to)
            };
            if end > start {
                delimiters.last_index = end as usize;
            }
            continue;
        }
        let Some(template) = read_css_template(code, start + 1, to) else {
            break;
        };
        delimiters.last_index = template.end.max(0) as usize;
        let mut prefix_end = start;
        while prefix_end > from && ch(code, prefix_end - 1).is_some_and(is_space) {
            prefix_end -= 1;
        }
        let prefix = sub(code, from.max(prefix_end - 256), prefix_end);
        let matched = matches(&template_tag, prefix).find(|m| is_styled_suffix(trim_end(sub_from(prefix, mend(m)))));
        if let Some(matched) = matched {
            let sel: S = match matched.g(1) {
                Some(s) if !s.is_empty() => s.to_vec(),
                _ => s("styled-template"),
            };
            let head = cat(&[&sel, w!(" {")]);
            out.push(Sheet {
                text: cat(&[&head, &template.text, w!("}")]),
                offset: start + 1 - head.len() as i64,
                prefix: 0,
                tagged: false,
            });
        }
        if depth < 8 {
            for &(open, close) in &template.interpolations {
                collect_tagged(code, open, close, depth + 1, out);
            }
        }
    }
}

pub fn edge_stripe(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let file = ctx.file;
    if edge_quiet_file().is_match(&path::basename(file)) {
        return vec![];
    }
    let mut hits = Vec::new();
    let has_css_templates = stack == "js" && includes(code, w!("`")) && re!(r"\b(?:css|styled)\b").is_match(code);
    if stack != "css" {
        let mut calls: Option<Vec<CallScope>> = None;
        let mut state = CallState { next: 0 };
        for m in matches(
            &re!(r#"["'`]([^"'`\n]*\bborder-(?:[lrtbse]-(?:\d{1,2}|\[[^\]]+\])|start|end)(?![\w-])[^"'`\n]*)["'`]"#),
            code,
        ) {
            let calls = calls.get_or_insert_with(|| tailwind_call_scopes(code));
            let call = call_holding(calls, m.idx(), &mut state);
            let scope: &[u16] = match call {
                Some(c) => sub(code, c.open, c.end),
                None => g(&m, 1),
            };
            let tokens: Vec<S> = split_re(&replace(scope, &mut re!(r#"["'`,()]"#, "g"), w!(" ")), &re!(r"\s+"))
                .into_iter()
                .filter(|t| !t.is_empty())
                .collect();
            let stripe = tailwind_stripe(&tokens).or_else(|| bootstrap_stripe(&tokens));
            let Some(stripe) = stripe.filter(|s| !s.is_empty()) else { continue };
            if !tailwind_box(&tokens) {
                continue;
            }
            let start = call.map_or(m.idx(), |c| c.open);
            let lead = sub(code, 0.max(start - 80), m.idx());
            let tail = sub(code, mend(&m), mend(&m) + 40);
            if re!(r"(?:\?|&&|\|\|)\s*$").is_match(lead)
                || re!(r"^\s*:").is_match(tail)
                || re!(r"(?:active|current|selected|open|checked)\w*\s*[:=]\s*$", "i").is_match(lead)
            {
                continue;
            }
            if quiet_owner(code, m.idx()) || tokens.iter().any(|t| eq(t, "alert")) {
                continue;
            }
            hits.push(m.idx() + 1 + 0.max(index_of(g(&m, 1), &stripe)));
        }
        for m in matches(&re!(r#"\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')"#), code) {
            let decls = css_declarations(m.g(1).or(m.g(2)).unwrap_or_default());
            if thick_hued_sides(&decls).len() == 1 && css_card_box(&decls) && !quiet_owner(code, m.idx()) {
                hits.push(m.idx() + 1);
            }
        }
        let mut objects: HashSet<i64> = HashSet::new();
        for m in matches(
            &re!(r#"(?<![\w$-])(["']?)border(?:Left|Right|Top|Bottom|Start|End)(?:Width)?\1\s*:"#),
            code,
        ) {
            let open = last_index_of_from(code, w!("{"), m.idx());
            if open == -1 || objects.contains(&open) {
                continue;
            }
            objects.insert(open);
            let object = sub(code, open, open + 4000);
            let close = close_index(object, 0, false);
            if close == -1 || open + close < m.idx() {
                continue;
            }
            let decls = js_style_declarations(sub(object, 1, close - 1));
            if thick_hued_sides(&decls).len() != 1 || !css_card_box(&decls) {
                continue;
            }
            if re!(r"(?:active|current|selected|focused|pressed)\w*\s*:\s*$", "i").is_match(sub(code, 0.max(open - 40), open)) {
                continue;
            }
            if quiet_owner(code, m.idx()) {
                continue;
            }
            hits.push(m.idx());
        }
        let mut next = 0;
        for m in matches(&re!(r"<(?:Box|Flex|Stack|HStack|VStack|Card(?:\.Root)?)(?=[\s>])"), code) {
            if m.idx() < next {
                continue;
            }
            let win = sub(code, m.idx(), m.idx() + 2000);
            let mut expressions: Vec<Span> = Vec::new();
            let end = walk_tag(win, 1, None, Some(&mut |s, e| expressions.push((s, e))));
            next = m.idx() + if end == -1 { win.len() as i64 } else { end };
            if end == -1 {
                continue;
            }
            let mut tag: S = slice(win, 0, end);
            if !re!(r"\sborder(?:Left|Right|Top|Bottom|Start|End)(?:Width)?\s*=").is_match(&tag) {
                continue;
            }
            for &(s, e) in &expressions {
                if !re!(r#"^\s*(?:(["'`])[^"'`]*\1|-?\d*\.?\d+)\s*$"#).is_match(sub(&tag, s, e)) {
                    if e - s < 0 {
                        throw("Invalid count value: ".to_string() + &(e - s).to_string());
                    }
                    tag = cat(&[sub(&tag, 0, s), &repeat(w!(" "), (e - s) as usize), sub_from(&tag, e)]);
                }
            }
            let mut decls: Vec<CssDecl> = Vec::new();
            let mut color: Option<S> = None;
            let mut at = -1;
            for p in match_all(
                &tag,
                &re!(
                    r#"\s([A-Za-z]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*(?:(["'`])([^"'`]*)\4|(-?\d*\.?\d+))\s*\})"#,
                    "g"
                ),
            ) {
                let raw = p.g(2).or(p.g(3)).or(p.g(5)).or(p.g(6)).unwrap_or_default();
                let value = replace_fn(raw, &mut re!(r"\b([a-z][A-Za-z]*)\.\d{2,3}\b", "g"), |c| {
                    let name = g(c, 1);
                    if chakra_hue().is_match(name) { name.to_vec() } else { s("gray") }
                });
                let prop = g(&p, 1);
                let name: S = match chakra_prop_name(prop) {
                    Some(n) => s(n),
                    None => {
                        if object_prototype_key(prop) {
                            throw("name.replace is not a function");
                        }
                        prop.to_vec()
                    }
                };
                if eq(&name, "borderColor") {
                    color = Some(value.clone());
                }
                if at == -1 && re!(r"^border(?:Left|Right|Top|Bottom|Start|End)(?:Width)?$").is_match(&name) {
                    at = p.idx() + 1;
                }
                let dashed = replace_fn(&name, &mut re!(r"[A-Z]", "g"), |c| cat(&[w!("-"), &to_lower(c.s())]));
                let prop_name = replace(&dashed, &mut re!(r"^border-(start|end)(?=-|$)"), w!("border-inline-$1"));
                decls.push((prop_name, value));
            }
            if let Some(color) = &color {
                let mut sided: Vec<CssDecl> = ["left", "right", "top", "bottom", "inline-start", "inline-end"]
                    .iter()
                    .map(|side| (cat(&[w!("border-"), &s(side), w!("-color")]), color.clone()))
                    .collect();
                sided.extend(decls);
                decls = sided;
            }
            if at == -1 || thick_hued_sides(&decls).len() != 1 {
                continue;
            }
            if !css_card_box(&decls)
                && !decls
                    .iter()
                    .any(|(prop, value)| eq(prop, "padding") && !re!(r"^0(?:px)?$").is_match(trim(value)))
            {
                continue;
            }
            if quiet_owner(code, m.idx()) {
                continue;
            }
            hits.push(m.idx() + at);
        }
    }
    let js_sheets: Option<Vec<Sheet>> = if stack != "js" {
        None
    } else {
        let mut out: Vec<Sheet> = matches(&re!(r"<style\b[^>]*>([\s\S]*?)<\/style\s*>", "gi"), code)
            .map(|m| Sheet {
                text: g(&m, 1).to_vec(),
                offset: m.idx() + index_of(m.s(), w!(">")) + 1,
                prefix: 0,
                tagged: false,
            })
            .collect();
        if has_css_templates {
            collect_tagged(code, 0, code.len() as i64, 0, &mut out);
        }
        Some(out)
    };
    let sheets = js_sheets.unwrap_or_else(|| stylesheets(code, stack));
    for sheet in &sheets {
        let sheet_text = blank_comments(&sheet.text, "css", None);
        for rule in style_rules(&sheet_text, true) {
            let mut parts: Vec<&[u16]> = rule.parents.iter().map(|p| p.as_slice()).collect();
            parts.push(&rule.prelude);
            let selector = join(&parts, w!(" "));
            if selector.is_empty() || starts_with(&selector, w!("@")) || edge_quiet_selector().is_match(&selector) {
                continue;
            }
            let segments: Vec<(i64, &[u16])> = rule
                .ranges
                .as_deref()
                .unwrap_or_default()
                .iter()
                .map(|&(start, end)| (start, sub(&sheet_text, start, end)))
                .collect();
            let decls: Vec<CssDecl> = segments.iter().flat_map(|(_, body)| css_declarations(body)).collect();
            let sides = thick_hued_sides(&decls);
            if sides.len() == 1 && css_card_box(&decls) {
                let side = Re::new(&cat(&[w!("border-"), &sides[0]]), "");
                let found = segments
                    .iter()
                    .map(|(start, body)| (*start, search(body, &side)))
                    .find(|(_, at)| *at != -1);
                hits.push(sheet.offset + found.map_or(rule.start, |(start, at)| start + at));
            }
            for &(start, body) in &segments {
                if !includes(body, w!("@apply")) {
                    continue;
                }
                let blanked = blank_literals(body, "css", false);
                for m in matches(&re!(r"(?<![\w-])@apply\b([^;{}]*)"), &blanked) {
                    let tokens: Vec<S> = split_re(g(&m, 1), &re!(r"\s+")).into_iter().filter(|t| !t.is_empty()).collect();
                    let Some(stripe) = tailwind_stripe(&tokens).filter(|s| !s.is_empty()) else {
                        continue;
                    };
                    if !tailwind_box(&tokens) {
                        continue;
                    }
                    hits.push(sheet.offset + start + m.idx() + index_of(m.s(), &stripe));
                }
            }
        }
        let mut stripes: IndexMap<S, i64> = IndexMap::new();
        let offset = sheet.offset;
        let boxes = each_selector_rule(&sheet.text, &mut |selector, decls, rule| {
            if stripes.contains_key(selector)
                || !ends_with(selector, w!("::before")) && !ends_with(selector, w!("::after"))
                || edge_quiet_selector().is_match(selector)
            {
                return;
            }
            if pseudo_stripe(decls) {
                stripes.insert(selector.to_vec(), offset + rule.at);
            }
        });
        for (selector, at) in &stripes {
            let own = replace(selector, &mut re!(r"::(?:before|after)$"), w!(""));
            let mut end = own.len() as i64;
            while let Some(m) = re!(r"(?::(?:first|last|only)-(?:child|of-type)|:nth-(?:last-)?(?:child|of-type)\([^()]{0,40}\))$")
                .find(sub(&own, 0.max(end - 64), end))
            {
                end -= m.len() as i64;
            }
            let host = sub(&own, 0, end);
            let found = boxes.get(host).or_else(|| boxes.get(own.as_slice()));
            if let Some(b) = found
                && css_card_box(&b.decls)
            {
                hits.push(*at);
            }
        }
    }
    sort_hits(&mut hits);
    hits
}

pub fn narrated_ui(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let narrated = re!(
        r"\b(?:click|tap|press|hit|use|select|choose|check|toggle|fill (?:out|in)|complete)\s+(?:on\s+)?the\s+(?:(?:[\w-]+|\+)\s+){0,2}?(?:buttons?|links?|icons?|form|fields?|bars?|box(?:es)?|toggle|switch|menu|tabs?|options?|dropdown|slider|checkbox(?:es)?|cards?|list)\s+(?:(?:below|above|(?:on|to)\s+the\s+(?:left|right)(?:\s+side)?)|here)\b|\b(?:select|choose|pick)\s+(?:[\w'-]+\s+){0,5}?from\s+the\s+(?:[\w-]+\s+)?(?:buttons?|links?|icons?|form|fields?|bars?|box(?:es)?|toggle|switch|menu|tabs?|options?|dropdown|slider|checkbox(?:es)?|cards?|list)\s+(?:below|above|(?:on|to)\s+the\s+(?:left|right)(?:\s+side)?)\b|\b(?:click|tap|press)\s+(?:below|above)\s+to\b|\b(?:enter|type)\s+(?:[\w'-]+\s+){1,4}?(?:in(?:to)?\s+the\s+(?:[\w-]+\s+)?(?:buttons?|links?|icons?|form|fields?|bars?|box(?:es)?|toggle|switch|menu|tabs?|options?|dropdown|slider|checkbox(?:es)?|cards?|list)\s+)?(?:below|above)\b|\b(?:below|above),?\s+you(?:['’]ll|\s+will|\s+can)?\s+(?:find|see)\b|\bthis\s+(?:page|section|screen|panel|card|chart|graph|table|dashboard|form|widget|area|view|tab|modal|dialog)\s+(?:shows|displays|lists|contains|lets you|allows you to|helps you|is where)\b|\bhover\s+(?:over\s+)?(?:a|an|any|each|the)\s+[\w-]+\s+(?:to\s+(?:see|view|reveal|show)|for\s+(?:more\s+)?(?:details|info))\b|\bscroll\s+down\s+to\s+(?:see|learn|find|explore|discover|read)\b",
        "i"
    );
    let mut hits = Vec::new();
    for run in ui_text_runs(code, stack).iter() {
        if let Some(m) = narrated.find(&run.text)
            && shown_run(code, stack, run.start + m.idx())
        {
            hits.push(run.start + m.idx());
        }
    }
    hits
}

pub fn reassurance_note(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let reassurance = re!(
        r"\bno (?:credit[- ])?card(?: (?:required|needed|necessary|details))?\b|\bno (?:sign[- ]?up|account) (?:required|needed|necessary)\b|\bcancel (?:any ?time|at any time)\b|\bno spam(?:,? ever)?\b|\bunsubscribe (?:any ?time|at any time)\b|\bno strings attached\b|\bno commitments?(?: required)?\b|\bno (?:long-term )?contracts?(?: required)?\b|\bno setup fees?\b|\bno hidden fees\b|\bwe(?:['\u2019]ll| will)? never (?:share|sell) your (?:e-?mail(?: address)?|data|information|info|details|personal (?:data|information))(?: with (?:anyone(?: else)?|anybody|third[- ]parties))?\b",
        "gi"
    );
    let mut hits = Vec::new();
    for run in ui_text_runs(code, stack).iter() {
        let text = trim(&run.text);
        if text.is_empty() || text.len() > 100 {
            continue;
        }
        let found = match_all(text, &reassurance);
        if found.is_empty() {
            continue;
        }
        let rest = replace(
            &replace(text, &mut reassurance.clone(), w!(" ")),
            &mut re!(r"\band\b", "gi"),
            w!(" "),
        );
        if re!(r"[\p{L}\p{N}]", "u").is_match(&rest) {
            continue;
        }
        let at = run.start + index_of(&run.text, found[0].s());
        if shown_run(code, stack, at) {
            hits.push(at);
        }
    }
    hits
}

pub fn staccato_slogan(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let inline_gap = re!(r"^\s*(?:<\/?(?:span|em|strong|b|i|mark|br)(?=[\s/>])[^<>]*>\s*)+$", "i");
    let mut hits = Vec::new();
    let runs = ui_text_runs(code, stack);
    let mut markup_runs: Vec<&UiTextRun> = Vec::new();
    for run in runs.iter() {
        if run.kind == UiTextKind::Markup {
            markup_runs.push(run);
            continue;
        }
        let text = trim(&run.text);
        if !is_staccato_slogan(text) {
            continue;
        }
        let at = run.start + index_of(&run.text, text);
        if shown_run(code, stack, at) {
            hits.push(at);
        }
    }
    let mut i = 0;
    while i < markup_runs.len() {
        let first = markup_runs[i];
        let mut combined: S = trim(&first.text).to_vec();
        let mut prev_end = first.start + first.text.len() as i64;
        let mut j = i + 1;
        while j < markup_runs.len() && inline_gap.is_match(sub(code, prev_end, markup_runs[j].start)) {
            combined = cat(&[&combined, w!(" "), trim(&markup_runs[j].text)]);
            prev_end = markup_runs[j].start + markup_runs[j].text.len() as i64;
            j += 1;
        }
        i = j - 1;
        if is_staccato_slogan(&combined) {
            let at = first.start + (first.text.len() as i64 - trim_start(&first.text).len() as i64);
            if shown_run(code, stack, at) {
                hits.push(at);
            }
        }
        i += 1;
    }
    sort_hits(&mut hits);
    hits
}

fn read_literals(text: &[u16]) -> Vec<S> {
    let mut out = Vec::new();
    let len = text.len() as i64;
    let mut i = 0;
    while i < len {
        let quote = ch(text, i);
        if quote != Some(u16::from(b'"')) && quote != Some(u16::from(b'\'')) && quote != Some(u16::from(b'`')) {
            if is(text, i, '/') && is(text, i + 1, '/') {
                let nl = index_of_from(text, w!("\n"), i);
                i = if nl == -1 { len } else { nl };
            } else if is(text, i, '/') && is(text, i + 1, '*') {
                let close = index_of_from(text, w!("*/"), i + 2);
                i = if close == -1 { len } else { close + 1 };
            }
            i += 1;
            continue;
        }
        let backtick = quote == Some(u16::from(b'`'));
        let mut j = i + 1;
        let mut value = S::new();
        while j < len {
            let c = ch(text, j);
            if c == Some(u16::from(b'\\')) {
                if let Some(n) = ch(text, j + 1) {
                    value.push(n);
                }
                j += 2;
                continue;
            }
            if c == quote {
                break;
            }
            if !backtick && c == Some(u16::from(b'\n')) {
                break;
            }
            if backtick && c == Some(u16::from(b'$')) && is(text, j + 1, '{') {
                let mut depth = 1;
                j += 2;
                while j < len && depth != 0 {
                    if is(text, j, '{') {
                        depth += 1;
                    } else if is(text, j, '}') {
                        depth -= 1;
                    }
                    j += 1;
                }
                value.push(u16::from(b' '));
                continue;
            }
            value.push(c.unwrap_or_default());
            j += 1;
        }
        if j < len && ch(text, j) == quote {
            out.push(value);
            i = j;
        }
        i += 1;
    }
    out
}

pub fn static_badge(ctx: &Ctx) -> Vec<i64> {
    let code = &lower_html_names(ctx.code, ctx.file);
    let mut hits: Vec<i64> = Vec::new();
    let badge_name = re!(
        r"^(?:[\w.]*(?:Badge|Chip|Pill)|Tag|[\w.]*\.Tag|ion-badge|ion-chip|v-chip|v-badge|el-tag|el-badge|mat-chip|sl-badge|sl-tag|n-tag|a-tag|b-badge|q-badge|q-chip)$"
    );
    let pill_class = re!(
        r"\b(?:badge|pill|chip|tag)\b|(?=.*\brounded(?:-full|-md|-sm)?\b)(?=.*\b(?:text-xs|text-\[1[01]px\]|text-\[0\.\d+rem\])\b)(?=.*\bp[xy]?-)"
    );
    for m in matches(
        &re!(
            r#">\s*(?:(?:New|NEW|Beta|BETA|Hot|HOT|AI|Popular|POPULAR|[Mm]ost\s+[Pp]opular|MOST\s+POPULAR|Trending|TRENDING)!?|\{\s*(["'\`])(?:New|NEW|Beta|BETA|Hot|HOT|AI|Popular|POPULAR|[Mm]ost\s+[Pp]opular|MOST\s+POPULAR|Trending|TRENDING)!?\1\s*\})\s*<\/(?<tag>[A-Za-z][\w.:-]*)\s*>"#
        ),
        code,
    ) {
        let name = m.named("tag").unwrap_or_default();
        let open = last_index_of_from(code, &cat(&[w!("<"), name]), m.idx());
        if open == -1 {
            continue;
        }
        let end = walk_tag(code, open + name.len() as i64 + 1, None, None);
        if end != m.idx() {
            continue;
        }
        let own_tag = sub(code, open, end + 1);
        let classes = re!(r#"\s(?:class|className)\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*["'`]([^"'`]*)["'`]\s*\})"#).find(own_tag);
        let mut class_text: S = classes
            .as_ref()
            .map(|c| c.g(1).or(c.g(2)).or(c.g(3)).unwrap_or_default().to_vec())
            .unwrap_or_default();
        if class_text.is_empty()
            && let Some(call) = re!(r"\s(?:class|className)\s*=\s*\{\s*[A-Za-z_$][\w$.]*\s*\(").find(own_tag)
        {
            let from = index_of_from(own_tag, w!("{"), call.idx());
            class_text = join(&read_literals(sub(own_tag, from, close_of(own_tag, from))), w!(" "));
        }
        let is_badge =
            badge_name.is_match(name) || (re!(r"^(?:span|div|small|sup|p|mark)$").is_match(name) && pill_class.is_match(&class_text));
        if !is_badge || rendered_conditionally(code, open, own_tag) {
            continue;
        }
        hits.push(open);
    }
    let prop_budget = Budget::new();
    let prop_badge = re!(
        r#"\s(?:label|badgeContent|text|content|value)\s*=\s*(?:"|'|\{\s*["'\`])\s*(?:New|NEW|Beta|BETA|Hot|HOT|AI|Popular|POPULAR|[Mm]ost\s+[Pp]opular|MOST\s+POPULAR|Trending|TRENDING)!?\s*(?:"|'|["'\`]\s*\})"#
    );
    for m in matches(&re!(r"<([A-Za-z][\w.:-]*)(?=[\s/>])"), code) {
        if !badge_name.is_match(g(&m, 1)) {
            continue;
        }
        if prop_budget.get() > SCAN_BUDGET {
            break;
        }
        let end = budgeted_tag_end(code, mend(&m), &prop_budget, None);
        if end == -1 {
            break;
        }
        let own_tag = sub(code, m.idx(), end + 1);
        if !prop_badge.is_match(own_tag) || rendered_conditionally(code, m.idx(), own_tag) {
            continue;
        }
        if !hits.contains(&m.idx()) {
            hits.push(m.idx());
        }
    }
    hits
}

pub fn decorative_numbering(ctx: &Ctx) -> Vec<i64> {
    let code = &lower_html_names(ctx.code, ctx.file);
    if sequence_sign().is_match(&replace(&path::basename(ctx.file), &mut re!(r"([a-z])([A-Z])", "g"), w!("$1 $2"))) {
        return vec![];
    }
    let mut hits = Vec::new();
    let heading_after = |at: i64| re!(r"<(?:h[2-6]|CardTitle|Heading|Title|dt)\b").is_match(sub(code, at, at + 300));
    let sequence_around = |at: i64| sequence_sign().is_match(sub(code, 0.max(at - 1200), at + 1200));
    let literal: Vec<M> = matches(
        &re!(
            r#">\s*(?:\{\s*(["'`])\s*(?:\/\/?\s*|#\s*|\[\s*|\(\s*)?(0[1-9])(?:\s*(?:\/\/|\/|\.|—|–|-|\]|\)|:))?\s*\1\s*\}|(?:\/\/?\s*|#\s*|\[\s*|\(\s*)?(0[1-9])(?:\s*(?:\/\/|\/|\.|—|–|-|\]|\)|:))?)\s*<\/([A-Za-z][\w.-]*)\s*>"#
        ),
        code,
    )
    .filter(|m| !re!(r"^(?:option|td|time|li|button|a)$", "i").is_match(&m.g(4).map_or_else(|| s("undefined"), <[u16]>::to_vec)))
    .collect();
    let mut labels: Vec<Option<&[u16]>> = Vec::new();
    for m in &literal {
        let label = m.g(2).or(m.g(3));
        if !labels.contains(&label) {
            labels.push(label);
        }
    }
    if labels.len() >= 2 {
        for m in &literal {
            if heading_after(m.idx()) && !sequence_around(m.idx()) {
                hits.push(m.idx() + 1);
            }
        }
    }
    let computed = re!(
        r#"\bString\(\s*[\w$]+\s*\+\s*1\s*\)\s*\.padStart\(\s*2\s*,\s*(["'`])0\1\s*\)|\(\s*[\w$]+\s*\+\s*1\s*\)\s*\.toString\(\)\s*\.padStart\(\s*2\s*,\s*(["'`])0\2\s*\)|`\$\{\s*[\w$]+\s*\+\s*1\s*\}`\s*\.padStart\(\s*2\s*,\s*(["'`])0\3\s*\)|`0\$\{\s*[\w$]+\s*\+\s*1\s*\}`|>\s*0\{\s*[\w$]+\s*\+\s*1\s*\}"#
    );
    let lp = re!(
        r#"([\w$]+)\s*\??\.\s*map\s*\(|\bv-for\s*=\s*["'][^"']*?\s(?:in|of)\s+([\w$.]+)|\{#each\s+([\w$.]+)\s+as\b|\*ngFor\s*=\s*["']\s*let\s+[\w$]+\s+of\s+([\w$.]+)"#,
        "g"
    );
    for m in matches(&computed, code) {
        let all = match_all(sub(code, 0.max(m.idx() - 600), m.idx()), &lp);
        let Some(found) = all.last() else { continue };

        let list = found
            .g(1)
            .or(found.g(2))
            .or(found.g(3))
            .or(found.g(4))
            .map_or_else(|| s("undefined"), <[u16]>::to_vec);
        if sequence_sign().is_match(&list) || re!(r"question|round|level|place|position", "i").is_match(&list) {
            continue;
        }

        if heading_after(m.idx()) && !sequence_around(m.idx()) {
            hits.push(m.idx());
        }
    }
    sort_hits(&mut hits);
    hits
}

pub fn heavy_weight(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let stem = replace(&path::basename(ctx.file), &mut re!(r"\.[^.]+$"), w!(""));
    if re!(r"logo|brand|wordmark", "i").is_match(&stem) {
        return vec![];
    }
    let re = match stack {
        "js" | "web" => re!(
            r#"(?<![\w-])(?:[\w-]+:){0,8}(?:font-black|font-\[9[05]0\])(?![\w-])|(?<![\w-])font-weight\s*:\s*(?:(?:900|950|black)(?![\w-])|var\(\s*--font-weight-black\s*\)|theme\(\s*(?:"fontWeight\.black"|'fontWeight\.black'|fontWeight\.black)\s*\))|(?<![\w$])(["']?)fontWeight\1\s*:\s*(?:["'`]9[05]0["'`]|9[05]0\b|["'`]black["'`])|(?<![\w-])(?:fontWeight|fw)\s*=\s*(?:["'](?:black|9[05]0)["']|\{\s*(?:9[05]0|["'`](?:black|9[05]0)["'`])\s*\})"#
        ),
        "css" => re!(
            r#"(?<![\w-])font-weight\s*:\s*(?:(?:900|950|black)(?![\w-])|var\(\s*--font-weight-black\s*\)|theme\(\s*(?:"fontWeight\.black"|'fontWeight\.black'|fontWeight\.black)\s*\))"#
        ),
        "swift" => re!(r"\.fontWeight\(\s*\.black\s*\)|\.weight\(\s*\.black\s*\)|\bweight:\s*\.black\b|\b(?:UI)?Font\.Weight\.black\b"),
        "kotlin" => re!(r"\bFontWeight\.(?:Black|W900)\b|\bFontWeight\s*\(\s*(?:weight\s*=\s*)?900\s*\)"),
        "dart" => re!(r"\bFontWeight\.w900\b"),
        "xml" => re!(
            r#"\bandroid:textFontWeight\s*=\s*["']900["']|<item\b[^<>]*\bname\s*=\s*["']android:textFontWeight["'][^<>]*>\s*900\s*<\/item\s*>"#
        ),
        _ => return vec![],
    };
    let shorthand = if ["js", "web", "css"].contains(&stack) {
        Some(re!(
            r#"(?<![\w-])font\s*:\s*["'`]?(?:(?:italic|oblique|normal|small-caps)\s+)*(?:900|950)\s+[\d.]"#
        ))
    } else {
        None
    };
    let mut found: Vec<i64> = [re.find(code), shorthand.and_then(|r| r.find(code))]
        .into_iter()
        .flatten()
        .map(|m| m.idx())
        .collect();
    if stack == "css" {
        for m in apply_directives(code, stack) {
            if re!(r"(?<![\w-])(?:font-black|font-\[9[05]0\])(?![\w-])").is_match(&m.text) {
                found.push(m.index);
                break;
            }
        }
    }

    match found.iter().min() {
        Some(&min) => vec![min],
        None => vec![],
    }
}

pub fn off_grid_spacing(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let re = re!(
        r"(?<![\w-])(?:[\w-]+:){0,8}-?(?:m[xytrblse]?|p[xytrblse]?|gap(?:-[xy])?|space-[xy])-\[-?(\d+(?:\.\d+)?|\.\d+)(px|rem)\](?![\w-])",
        "g"
    );
    for m in matches(&re, code) {
        let n = if eq(g(&m, 2), "rem") {
            to_number(g(&m, 1)) * 16.0
        } else {
            to_number(g(&m, 1))
        };
        if n >= 5.0 && n % 2.0 != 0.0 {
            return vec![m.idx()];
        }
    }
    vec![]
}

fn add_value(set: &mut HashSet<u64>, value: f64) -> usize {
    set.insert(value.to_bits());
    set.len()
}

pub fn token_sprawl(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let mut radii: HashSet<u64> = HashSet::new();
    let mut weights: HashSet<u64> = HashSet::new();
    let mut hits: Vec<i64> = Vec::new();
    for sheet in stylesheets(code, stack) {
        let faces: Vec<Span> = matches(&re!(r"@font-face\s*\{[^{}]*\}", "i"), &sheet.text)
            .map(|m| (m.idx(), mend(&m)))
            .collect();
        let mut face = 0;
        for m in matches(
            &re!(
                r"(?<![\w-])(border(?:-(?:top|bottom|start|end)-(?:left|right|start|end))?-radius|font-weight|font)\s*:\s*([^;{}]*)",
                "i"
            ),
            &sheet.text,
        ) {
            while face < faces.len() && faces[face].1 <= m.idx() {
                face += 1;
            }
            if face < faces.len() && faces[face].0 <= m.idx() {
                continue;
            }
            if re!(r"^font$", "i").is_match(g(&m, 1)) {
                let short = re!(
                    r"^(?:(?:italic|oblique|normal|small-caps)\s+)*(\d{1,4}(?:\.\d+)?|bold)\s+[\d.]",
                    "i"
                )
                .find(trim(g(&m, 2)));
                let weight = match &short {
                    Some(sh) => {
                        if re!(r"^bold$", "i").is_match(g(sh, 1)) {
                            700.0
                        } else {
                            to_number(g(sh, 1))
                        }
                    }
                    None => f64::NAN,
                };
                if !(1.0..=1000.0).contains(&weight) {
                    continue;
                }
                if add_value(&mut weights, weight) == 7 {
                    hits.push(sheet.offset + m.idx());
                }
                continue;
            }
            if re!(r"weight", "i").is_match(g(&m, 1)) {
                let value = to_lower(trim(&replace(g(&m, 2), &mut re!(r"\s*!\s*important\s*$", "i"), w!(""))));
                let weight = if eq(&value, "bold") {
                    700.0
                } else if eq(&value, "normal") {
                    400.0
                } else if re!(r"^\d{1,4}(?:\.\d+)?$").is_match(&value) {
                    to_number(&value)
                } else {
                    f64::NAN
                };
                if !(1.0..=1000.0).contains(&weight) {
                    continue;
                }
                if add_value(&mut weights, weight) == 7 {
                    hits.push(sheet.offset + m.idx());
                }
                continue;
            }
            for part in split_re(trim(g(&m, 2)), &re!(r"[\s/]+")) {
                let px = css_pixels(&part);
                if !(px > 0.0 && px < 99.0) {
                    continue;
                }
                if add_value(&mut radii, math_round(px * 100.0) / 100.0) == 9 {
                    hits.push(sheet.offset + m.idx());
                }
            }
        }
        for m in matches(&re!(r"@apply\b[^;{}]*", "gi"), &sheet.text) {
            for a in match_all(m.s(), &re!(r"(?<![\w-])(rounded(?:-[trblse]{1,2})?|font)-\[([^\][\s]+)\]", "g")) {
                if re!(r"^font$", "i").is_match(g(&a, 1)) {
                    if !re!(r"^\d{1,4}(?:\.\d+)?$").is_match(g(&a, 2)) {
                        continue;
                    }
                    let weight = to_number(g(&a, 2));
                    if !(1.0..=1000.0).contains(&weight) {
                        continue;
                    }
                    if add_value(&mut weights, weight) == 7 {
                        hits.push(sheet.offset + m.idx());
                    }
                    continue;
                }
                for part in split_re(g(&a, 2), &re!(r"[_\s/]+")) {
                    let px = css_pixels(&part);
                    if !(px > 0.0 && px < 99.0) {
                        continue;
                    }
                    if add_value(&mut radii, math_round(px * 100.0) / 100.0) == 9 {
                        hits.push(sheet.offset + m.idx());
                    }
                }
            }
        }
    }
    match hits.iter().min() {
        Some(&min) => vec![min],
        None => vec![],
    }
}

fn from_zero(code: &[u16], call_re: &Re, start_re: &Re) -> Vec<i64> {
    matches(call_re, code)
        .filter(|m| {
            let open = mend(m) - 1;
            let call = sub(code, open, open + 1000);

            start_re.is_match(sub(call, 1, close_of(call, 0)))
        })
        .map(|m| m.idx())
        .collect()
}

pub fn count_up(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let mut hits = Vec::new();
    let tag = re!(
        r"<((?:[\w.]*CountUp[\w]*)|NumberTicker|AnimatedCounter|vue3-autocounter|Vue3Autocounter|count-up|countup|count-to|CountTo)(?=[\s/>])",
        "g"
    );
    let mut unclosed = false;
    for m in matches(&tag, code) {
        let end = if unclosed { -1 } else { walk_tag(code, mend(&m), None, None) };
        if end == -1 {
            unclosed = true;
        }
        let own: &[u16] = if end == -1 { &[] } else { sub(code, m.idx(), end + 1) };
        if re!(r"\s(?:preserveValue|preserve-value)(?=[\s=/>])").is_match(own)
            || re!(r"\s(?:start|startVal)\s*=\s*\{(?!\s*0(?:\.0+)?\s*\})").is_match(own)
        {
            continue;
        }
        if re!(r#"\s(?::|v-bind:)?(?:start|startVal|start-val)\s*=\s*(["'])(?!\s*0(?:\.0+)?\s*\1)"#).is_match(own) {
            continue;
        }

        hits.push(m.idx());
    }
    for m in matches(
        &re!(
            r"\buseCountUp\s*\(|\bnew\s+(?:CountUp|Odometer)\s*\(|\banimate\(\s*0\s*,\s*[^,()]+,\s*\{[^{}]*\bonUpdate\b|\buseTransform\(\s*[\w$]+\s*,\s*(?:\(?\s*([\w$]+)\s*\)?\s*=>\s*Math\.(?:round|floor)\(\s*\1\s*\)|Math\.(?:round|floor)\s*\))"
        ),
        code,
    ) {
        if re!(r"^(?:useCountUp|new\s+CountUp)\b").is_match(m.s()) {
            let open = mend(&m) - 1;
            let call = sub(code, open, open + 1000);
            let args = sub(call, 1, close_of(call, 0));
            if re!(r"^useCountUp\b").is_match(m.s())
                && (re!(r"\bpreserveValue\s*:\s*true\b").is_match(args)
                    || re!(r"\bstart\s*:\s*(?!\s*0(?:\.0+)?(?:\s*(?:[,}\n]|$)|(?=\s*\/[/*])))").is_match(args))
            {
                continue;
            }
            if re!(r"^new\s+CountUp\b").is_match(m.s())
                && re!(r"\bstartVal\s*:\s*(?!\s*0(?:\.0+)?(?:\s*(?:[,}\n]|$)|(?=\s*\/[/*])))").is_match(args)
            {
                continue;
            }
        }
        hits.push(m.idx());
    }

    let mut tweens = from_zero(
        code,
        &re!(r"\b(?:gsap|TweenMax|TweenLite)\s*\.\s*(?:from|fromTo)\s*\("),
        &re!(r#"\b(?:innerText|textContent|innerHTML)\s*:\s*["']?0["']?\s*[,}]"#),
    );
    tweens.extend(from_zero(
        code,
        &re!(r"\b(?:anime|animate)\s*\("),
        &re!(r#"\b(?:innerText|textContent|innerHTML)\s*:\s*\[\s*["']?0["']?\s*,"#),
    ));
    hits.extend(tweens);

    sort_hits(&mut hits);
    hits
}

pub fn em_dash(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let mut hits = Vec::new();
    let dash = re!(r"[\p{L}\p{N}%)]\s?(?:—|&mdash;|&#8212;|&#x2014;)\s?(?=\p{L}|\p{N})", "u");
    let escaped_dash = re!(
        r"[\p{L}\p{N}%)]\s?(?:—|&mdash;|&#8212;|&#x2014;|\\u(?:2014|\{2014\}))\s?(?=\p{L}|\p{N})",
        "u"
    );
    let end_dash = re!(r"[\p{L}\p{N}%)]\s?(?:—|&mdash;|&#8212;|&#x2014;)\s?$", "u");
    for run in ui_text_runs(code, stack).iter() {
        if run.kind == UiTextKind::Key {
            continue;
        }
        if let Some(tag) = &run.tag
            && !tag.is_empty()
            && re!(r"^(?:title|code|pre|kbd|samp|blockquote|q|cite|script|style)$", "i").is_match(tag)
        {
            continue;
        }
        let text = trim(&run.text);
        if text.len() > 160 || re!(r"[;=]").is_match(&replace(text, &mut re!(r"&#?\w+;", "g"), w!(""))) {
            continue;
        }
        let mut m = if run.escapes == Some(true) {
            escaped_dash.find(&run.text)
        } else {
            dash.find(&run.text)
        };
        if m.is_none() && run.kind == UiTextKind::Markup {
            let after = sub_from(code, run.start + run.text.len() as i64);
            if re!(r"^(?:<(?!\/)|\{)").is_match(after) {
                m = end_dash.find(&run.text);
            }
        }
        if let Some(m) = m
            && shown_run(code, stack, run.start + m.idx())
        {
            hits.push(run.start + m.idx() + 1);
        }
    }
    hits
}

#[cfg(test)]
mod tests {
    use super::*;

    type Case<'a> = (fn(&Ctx) -> Vec<i64>, &'a str, &'a str, &'a str, Vec<i64>);

    #[test]
    fn rules_match_js() {
        let cases: Vec<Case> = vec![
            (
                animate_layout as fn(&Ctx) -> Vec<i64>,
                "js",
                "src/A.tsx",
                "const s = { transition: \"width 0.3s\" };\n<motion.div animate={{ height: \"auto\" }} /> 😀",
                vec![12, 52],
            ),
            (
                animate_layout as fn(&Ctx) -> Vec<i64>,
                "css",
                "a.css",
                ".acc { grid-template-rows: 0fr; transition: grid-template-rows .3s; }\n.b { transition: İ height 1s }\n@keyframes grow { from { WIDTH: 0 } }\n@keyframes spin-loader { from { width: 0 } }\n",
                vec![75, 101],
            ),
            (
                rtl_physical as fn(&Ctx) -> Vec<i64>,
                "js",
                "src/R.tsx",
                "<html dir=\"rtl\"><div className=\"ml-4 text-left\">مرحبا بكم</div><p style={{ marginLeft: 8 }}>x</p><span className=\"tracking-wide\">عربي</span></html>\n",
                vec![32, 75, 114],
            ),
            (
                rtl_physical as fn(&Ctx) -> Vec<i64>,
                "web",
                "a.vue",
                "<div dir=\"rtl\" :class=\"['pr-2', open ? 'mr-4' : '']\" style=\"float: left\">😀 שלום</div>",
                vec![25, 60],
            ),
            (
                edge_stripe as fn(&Ctx) -> Vec<i64>,
                "js",
                "src/E.tsx",
                "<div className=\"rounded-lg border-l-4 border-blue-500 p-4 bg-white\">Card 😀</div>\n<Box borderLeft=\"4px solid\" borderColor=\"purple.500\" borderRadius=\"lg\" p={4}>x</Box>\n",
                vec![27, 87],
            ),
            (
                edge_stripe as fn(&Ctx) -> Vec<i64>,
                "js",
                "src/S.tsx",
                "const Card = styled.div`\n  border-left: 4px solid #6366f1;\n  border-radius: 8px;\n  padding: 16px;\n  background: white;\n`;\n",
                vec![27],
            ),
            (
                edge_stripe as fn(&Ctx) -> Vec<i64>,
                "js",
                "src/Alert.tsx",
                "<div className=\"rounded-lg border-l-4 border-blue-500 p-4\">x</div>",
                vec![],
            ),
            (
                narrated_ui as fn(&Ctx) -> Vec<i64>,
                "js",
                "src/N.tsx",
                "<p>😀 Click the button below to continue.</p><p>İ Use the form above to write.</p>",
                vec![6, 50],
            ),
            (
                reassurance_note as fn(&Ctx) -> Vec<i64>,
                "js",
                "src/N.tsx",
                "<p>No credit card required</p><small>Cancel anytime 😀</small><p>No spam, ever and no hidden fees</p>",
                vec![3, 37, 65],
            ),
            (
                staccato_slogan as fn(&Ctx) -> Vec<i64>,
                "js",
                "src/N.tsx",
                "<h1>Plan. Track. Ship.</h1><h2><span>Build.</span> <em>Test.</em> Ship.</h2><p title=\"Fast. Safe. Simple.\">😀</p>",
                vec![4, 37, 86],
            ),
            (
                static_badge as fn(&Ctx) -> Vec<i64>,
                "js",
                "src/N.tsx",
                "<Badge>New</Badge><Chip label=\"Beta\" /><span className={cn(\"rounded-full\", \"text-xs px-2\")}>Hot</span><span className=\"badge\">{\"AI\"}</span>😀",
                vec![0, 39, 102, 18],
            ),
            (
                decorative_numbering as fn(&Ctx) -> Vec<i64>,
                "js",
                "src/Features.tsx",
                "<section><span>01</span><h3>Fast 😀</h3><span>02</span><h3>İstanbul</h3></section>",
                vec![15, 46],
            ),
            (
                decorative_numbering as fn(&Ctx) -> Vec<i64>,
                "js",
                "src/Features.tsx",
                "{features.map((f, i) => <div><span>{String(i + 1).padStart(2, \"0\")}</span><h3>{f}</h3></div>)}",
                vec![36],
            ),
            (
                decorative_numbering as fn(&Ctx) -> Vec<i64>,
                "js",
                "src/HowItWorks.tsx",
                "<section><span>01</span><h3>Fast</h3><span>02</span><h3>Safe</h3></section>",
                vec![],
            ),
            (
                heavy_weight as fn(&Ctx) -> Vec<i64>,
                "js",
                "src/H.tsx",
                "<p>😀</p><h1 style={{fontWeight: 900}}>X</h1><b className=\"md:font-black\">y</b>",
                vec![21],
            ),
            (
                heavy_weight as fn(&Ctx) -> Vec<i64>,
                "css",
                "a.css",
                ".a { font: italic 900 48px/1.1 Inter }\n.b { @apply font-black; }",
                vec![5],
            ),
            (
                heavy_weight as fn(&Ctx) -> Vec<i64>,
                "kotlin",
                "A.kt",
                "Text(\"İ\", fontWeight = FontWeight(weight = 900))",
                vec![23],
            ),
            (
                heavy_weight as fn(&Ctx) -> Vec<i64>,
                "js",
                "src/Logo.tsx",
                "<h1 className=\"font-black\">X</h1>",
                vec![],
            ),
            (
                off_grid_spacing as fn(&Ctx) -> Vec<i64>,
                "js",
                "src/A.tsx",
                "<p className=\"😀 mt-[12px] md:hover:mt-[0.8125rem]\">x</p>",
                vec![27],
            ),
            (
                off_grid_spacing as fn(&Ctx) -> Vec<i64>,
                "web",
                "a.html",
                "<p class=\"İ mt-[-13.5px]\">x</p>",
                vec![12],
            ),
            (
                token_sprawl as fn(&Ctx) -> Vec<i64>,
                "css",
                "a.css",
                ".t { content: \"😀\" }\n.r0 { border-radius: 1px; }\n.r1 { border-radius: 2px; }\n.r2 { border-radius: 3px; }\n.r3 { border-radius: 4px; }\n.r4 { border-radius: 5px; }\n.r5 { border-radius: 6px; }\n.r6 { border-radius: 7px; }\n.r7 { border-radius: 8px; }\n.r8 { border-radius: 9px; }",
                vec![251],
            ),
            (
                token_sprawl as fn(&Ctx) -> Vec<i64>,
                "css",
                "w.css",
                "@font-face { font-weight: 100 900; }\n.w0 { font-weight: bold; }\n.w1 { font-weight: normal; }\n.w2 { font-weight: 100; }\n.w3 { font-weight: 200; }\n.w4 { font-weight: 300; }\n.w5 { font-weight: 500; }\n.w6 { font-weight: 650; }",
                vec![203],
            ),
            (
                count_up as fn(&Ctx) -> Vec<i64>,
                "js",
                "src/G.tsx",
                "<CountUp end={100} /><CountUp start={5} end={9} />\ngsap.from(el, { textContent: 0 });\nuseCountUp({ end: 10, start: 5 }); 😀",
                vec![0, 51],
            ),
            (
                em_dash as fn(&Ctx) -> Vec<i64>,
                "js",
                "src/N.tsx",
                "<p>Fast — and free</p><p>İ — ok</p><title>A — B</title><p>😀 x &mdash; y</p>",
                vec![7, 26, 62],
            ),
        ];
        for (n, (find, stack, file, code, want)) in cases.into_iter().enumerate() {
            let code = s(code);
            let file = s(file);
            let ctx = Ctx {
                code: &code,
                stack,
                file: &file,
            };
            assert_eq!(find(&ctx), want, "case {n}");
        }
    }

    #[test]
    fn chakra_prototype_prop_throws_like_js() {
        for code in [
            r#"<Box constructor="x" borderLeft="4px solid" borderColor="purple.500" p={4}>x</Box>"#,
            r#"<Box toString="x" borderLeft="4px solid">x</Box>"#,
        ] {
            let code = s(code);
            let file = s("src/A.tsx");
            let ctx = Ctx {
                code: &code,
                stack: "js",
                file: &file,
            };
            assert_eq!(try_js(|| edge_stripe(&ctx)), Err("name.replace is not a function".to_string()));
        }
    }

    #[test]
    fn read_literals_matches_js() {
        assert_eq!(
            read_literals(&s("{cn(\"badge\", 'x\\'y', `a${b}c`, // \"no\"\n /* 'no' */ \"😀\")}")),
            vec![s("badge"), s("x'y"), s("a c"), s("😀")]
        );
    }

    #[test]
    fn animate_layout_ignores_comments_and_matches_case() {
        let safe = s("/* transition: width 200ms; */\n.a { transition: opacity 200ms; }");
        let file = s("a.css");
        assert_eq!(
            animate_layout(&Ctx {
                code: &safe,
                stack: "css",
                file: &file,
            }),
            Vec::<i64>::new()
        );
        let flagged = s(".a { Transition: width 200ms; }");
        assert_eq!(
            animate_layout(&Ctx {
                code: &flagged,
                stack: "css",
                file: &file,
            }),
            vec![5]
        );
    }
}
