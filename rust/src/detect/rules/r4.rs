use std::collections::{HashMap, HashSet};

use indexmap::{IndexMap, IndexSet};

use super::Ctx;
use crate::detect::helpers::*;
use crate::js::*;
use crate::re;

fn len(text: &[u16]) -> i64 {
    text.len() as i64
}

fn cu(c: char) -> u16 {
    c as u16
}

fn ws(text: &[u16], i: i64) -> bool {
    ch(text, i).is_some_and(is_space)
}

fn any_saturated(colors: &[S]) -> bool {
    colors.iter().any(|h| is_saturated(h))
}

fn directive_match(d: &DirectiveMatch) -> M {
    let mut m = re!(r"[\s\S]*").find(&d.text).expect("whole text");
    m.index = d.index as usize;
    m.end = d.index as usize + d.text.len();
    m
}

struct BlobSheet {
    text: S,
    offset: i64,
    synthetic_brace: bool,
}

fn is_styled_suffix(suffix: &[u16]) -> bool {
    let mut pos: i64 = 0;
    if let Some(attrs) = re!(r#"^\s*\.attrs\s*\("#, "").exec(suffix) {
        let close = close_index(suffix, attrs.len() as i64 - 1, false);
        if close == -1 {
            return false;
        }
        pos = close;
        while pos < len(suffix) && ws(suffix, pos) {
            pos += 1;
        }
    }
    if pos >= len(suffix) {
        return true;
    }
    let rest = slice_from(suffix, pos);
    starts_with(&rest, w!("<")) && !includes(&top_level_only(&rest, None), w!(";")) && skip_type_arguments(&rest, 0) == len(&rest)
}

fn collect_tagged(code: &[u16], from: i64, to: i64, depth: i64, blob_sheets: &mut Vec<BlobSheet>) {
    let template_tag = re!(r#"(?<![\w$.])(?:css|styled(?:\.[\w$]+|\s*\([^()\n]*\)))(?=[\s.<]|$)"#, "");
    let mut delimiters = re!(r#"["'`/]"#, "g");
    delimiters.last_index = from.max(0) as usize;
    while let Some(token) = delimiters.exec(code) {
        if token.idx() >= to {
            break;
        }
        let start = token.idx();
        if !eq(token.s(), "`") {
            let slash = eq(token.s(), "/");
            let line_end = if slash { -1 } else { index_of_from(code, w!("\n"), start) };
            let stop = if slash || line_end == -1 || line_end > to { to } else { line_end };
            let end = if slash && regex_in_expression(code, start) {
                skip_regex(code, start)
            } else {
                skip_expression_literal(code, start, stop)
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
        let prefix = slice(code, from.max(start - 256), start);
        let tagged = matches(&template_tag, &prefix)
            .collect::<Vec<M>>()
            .iter()
            .any(|m| is_styled_suffix(trim_end(sub_from(&prefix, m.idx() + m.len() as i64))));
        if tagged {
            blob_sheets.push(BlobSheet {
                text: cat(&[w!("{"), &template.text, w!("}")]),
                offset: start,
                synthetic_brace: true,
            });
        }
        if depth < 8 {
            for &(open, close) in &template.interpolations {
                collect_tagged(code, open, close, depth + 1, blob_sheets);
            }
        }
    }
}

pub fn decorative_blob(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let mut hits: Vec<i64> = Vec::new();
    if stack == "swift" {
        for m in matches(&re!(r#"\b(?:Circle|Ellipse)\s*\(\s*\)"#, "g"), code) {
            let around = slice(code, m.idx(), m.idx() + 300);
            let Some(style_match) = re!(r#"\.(?:fill|foregroundStyle|foregroundColor)\s*\("#, "").exec(&around) else {
                continue;
            };
            let fill = slice(&around, style_match.idx(), style_match.idx() + 120);
            let tinted = any_saturated(&hex_colors(&fill, "swift"))
                || re!(
                    r#"\.(?:indigo|purple|violet|pink|blue|teal|cyan|fuchsia|mint|orange|red|green|yellow)\b"#,
                    ""
                )
                .test(&fill)
                || re!(r#"Color\(red:\s*[\d.]+\s*,\s*green:\s*[\d.]+\s*,\s*blue:"#, "").test(&fill);
            if !tinted {
                continue;
            }
            let blur = re!(r#"\.blur\s*\(\s*radius:\s*(\d+(?:\.\d+)?)"#, "").exec(&around);
            if let Some(blur) = blur
                && to_number(blur.g(1).unwrap_or_default()) >= 20.0
            {
                hits.push(m.idx());
            }
        }
    }
    if stack == "kotlin" {
        for m in matches(&re!(r#"\bBox\s*\("#, "g"), code) {
            let around = slice(code, m.idx(), m.idx() + 300);
            let blur = re!(r#"\.blur\s*\(\s*(\d+(?:\.\d+)?)\.dp"#, "").exec(&around);
            match blur {
                None => continue,
                Some(b) if to_number(b.g(1).unwrap_or_default()) < 20.0 => continue,
                _ => {}
            }
            if !re!(r#"\b(?:CircleShape|RoundedCornerShape\(\s*(?:\d{3,}|\.5f)\s*\))"#, "").test(&around) {
                continue;
            }
            if !re!(r#"\.background\s*\("#, "").test(&around) {
                continue;
            }
            let bg = slice_from(&around, index_of(&around, w!(".background")));
            let mut args = slice(&bg, 0, 120);
            let mut i = index_of(&bg, w!("("));
            let mut depth = 0;
            while i >= 0 && i < len(&bg) {
                if is(&bg, i, '(') {
                    depth += 1;
                } else if is(&bg, i, ')') {
                    depth -= 1;
                    if depth == 0 {
                        args = slice(&bg, 0, i + 1);
                        break;
                    }
                }
                i += 1;
            }
            if !any_saturated(&hex_colors(&args, stack)) && !re!(r#"Color\.(?:Indigo|Purple|Violet|Pink|Blue|Fuchsia)"#, "").test(&bg) {
                continue;
            }
            hits.push(m.idx());
        }
    }
    if stack == "dart" {
        for m in matches(&re!(r#"\bImageFiltered\s*\("#, "g"), code) {
            let around = slice(code, m.idx(), m.idx() + 400);
            let blur = re!(r#"ImageFilter\.blur\s*\([^)]*sigmaX:\s*(\d+(?:\.\d+)?)"#, "").exec(&around);
            match blur {
                None => continue,
                Some(b) if to_number(b.g(1).unwrap_or_default()) < 10.0 => continue,
                _ => {}
            }
            if !re!(r#"BoxShape\.circle"#, "").test(&around) {
                continue;
            }
            let tinted = re!(r#"Colors\.(?!(?:grey|gray|blueGrey|blueGray|black\d*|white\d*|transparent)\b)"#, "").test(&around) || {
                let mut all = hex_colors(&around, "dart");
                all.extend(flutter_colors(&around));
                any_saturated(&all)
            };
            if !tinted {
                continue;
            }
            hits.push(m.idx());
        }
    }
    let class_strings: Vec<M> = matches(&re!(r#""[^"\n]{0,300}"|'[^'\n]{0,300}'|`[^`\n]{0,300}`"#, ""), code).collect();
    let mut before: i64 = -1;
    let apply_lines: Vec<DirectiveMatch> = apply_directives(code, stack)
        .into_iter()
        .filter(|a| {
            while before + 1 < class_strings.len() as i64 && class_strings[(before + 1) as usize].idx() < a.index {
                before += 1;
            }
            let s = if before >= 0 { class_strings.get(before as usize) } else { None };
            match s {
                None => true,
                Some(s) => a.index + len(&a.text) >= s.idx() + s.len() as i64,
            }
        })
        .collect();
    let call_scopes = tailwind_call_scopes(code);
    let mut call_state = CallState::default();
    let mut read_calls: HashSet<i64> = HashSet::new();
    let items: Vec<(i64, &[u16])> = class_strings
        .iter()
        .map(|m| (m.idx(), m.s()))
        .chain(apply_lines.iter().map(|a| (a.index, a.text.as_slice())))
        .collect();
    for (index, text) in items {
        let call = if starts_with(text, w!("@apply")) {
            None
        } else {
            call_holding(&call_scopes, index, &mut call_state)
        };
        if let Some(call) = call {
            if read_calls.contains(&call.open) {
                continue;
            }
            read_calls.insert(call.open);
        }
        let c: S = match call {
            Some(call) => slice(code, call.open, call.end),
            None => text.to_vec(),
        };
        if !re!(r#"(?<![\w-])(?:absolute|fixed)(?![\w-])"#, "").test(&c) {
            continue;
        }
        if !re!(r#"(?<![\w-])rounded-full(?![\w-])"#, "").test(&c) {
            continue;
        }
        let arbitrary = re!(r#"(?<![\w-])blur-\[(\d+(?:\.\d+)?)(px|rem|em)\](?![\w-])"#, "").exec(&c);
        let blur_px = match &arbitrary {
            Some(a) => to_number(a.g(1).unwrap_or_default()) * (if eq(a.g(2).unwrap_or_default(), "px") { 1.0 } else { 16.0 }),
            None => 0.0,
        };
        let large_blur = re!(r#"(?<![\w-])blur-(?:2xl|3xl)(?![\w-])"#, "").test(&c) || blur_px >= 40.0;
        if !large_blur {
            continue;
        }
        let solid_color = re!(
            r#"(?<![\w-])bg-(?:(?!(?:gray|slate|zinc|neutral|stone|opacity)-)[a-z]+-\d{2,3}|primary|destructive)(?:\/\d+)?(?![\w-])"#,
            ""
        )
        .test(&c);
        let gradient_color = re!(r#"(?<![\w-])bg-(?:(?:gradient|linear)-to-[a-z]+|radial(?:-\[[^\]]+\])?)(?![\w-])"#, "").test(&c)
            && (re!(r#"(?<![\w-])(?:from|via|to)-(?:(?!(?:gray|slate|zinc|neutral|stone|opacity)-)[a-z]+-\d{2,3}|primary|destructive)(?:\/\d+)?(?![\w-])"#, "").test(&c)
                || matches(&re!(r#"(?<![\w-])(?:from|via|to)-\[([^\]\s"'`]+)\](?:\/\d+)?(?![\w-])"#, "g"), &c).collect::<Vec<M>>().iter().any(|s| {
                    let stop = replace_all_str(s.g(1).unwrap_or_default(), w!("_"), w!(" "));
                    let mut all = hex_colors(&stop, "css");
                    all.extend(css_function_colors(&stop));
                    any_saturated(&all)
                }));
        let arbitrary_color = matches(&re!(r#"(?<![\w-])bg-\[([^\]\s"'`]+)\](?:\/\d+)?(?![\w-])"#, "g"), &c)
            .collect::<Vec<M>>()
            .iter()
            .any(|m| {
                let bg = replace_all_str(m.g(1).unwrap_or_default(), w!("_"), w!(" "));
                let mut all = hex_colors(&bg, "css");
                all.extend(css_function_colors(&bg));
                any_saturated(&all)
            });
        if !solid_color && !gradient_color && !arbitrary_color {
            continue;
        }
        hits.push(index);
    }
    let mut blob_sheets: Vec<BlobSheet> = Vec::new();
    if stack == "js" {
        for m in matches(&re!(r#"<style\b[^>]*>([\s\S]*?)<\/style\s*>"#, "gi"), code) {
            let m1 = m.g(1).unwrap_or_default();
            let template = re!(r#"^\s*\{\s*`([\s\S]*)`\s*\}\s*$"#, "").exec(m1);
            if let Some(template) = template {
                let t1 = template.g(1).unwrap_or_default();
                let body_start = m.idx() + index_of(m.s(), w!(">")) + 1 + index_of(m1, w!("`")) + 1;
                let parsed = read_css_template(code, body_start, body_start + len(t1) + 1);
                blob_sheets.push(BlobSheet {
                    text: match parsed {
                        Some(p) => p.text,
                        None => t1.to_vec(),
                    },
                    offset: body_start,
                    synthetic_brace: false,
                });
            } else {
                blob_sheets.push(BlobSheet {
                    text: m1.to_vec(),
                    offset: m.idx() + index_of(m.s(), w!(">")) + 1,
                    synthetic_brace: false,
                });
            }
        }
        collect_tagged(code, 0, len(code), 0, &mut blob_sheets);
    } else {
        for sheet in stylesheets(code, stack) {
            blob_sheets.push(BlobSheet {
                text: sheet.text,
                offset: sheet.offset,
                synthetic_brace: false,
            });
        }
    }
    for sheet in &blob_sheets {
        let text = blank_comments(&sheet.text, "css", None);
        for m in matches(&re!(r#"(?<![^{};])[^{};]*\{([^{}]*)\}"#, ""), &text) {
            let m1 = m.g(1).unwrap_or_default();
            if !css_blob(m1) {
                continue;
            }
            let hit = if sheet.synthetic_brace && m.idx() == 0 {
                sheet.offset + 1 + (len(m1) - len(trim_start(m1)))
            } else {
                sheet.offset + m.idx() + m.len() as i64 - len(trim_start(m.s()))
            };
            hits.push(hit);
        }
        let mut done: HashSet<S> = HashSet::new();
        each_selector_rule(&text, &mut |selector: &[u16], decls: &[CssDecl], rule: &StyleRule| {
            if done.contains(selector) {
                return;
            }
            let joined: Vec<S> = decls.iter().map(|(prop, value)| cat(&[prop, w!(":"), value])).collect();
            if !css_blob(&join(&joined, w!(";"))) {
                return;
            }
            done.insert(selector.to_vec());
            if !css_blob(sub(&text, rule.start, rule.end)) {
                hits.push(sheet.offset + rule.at);
            }
        });
    }
    hits
}

pub fn transition_all(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    match matches(&re!(r#"(?<![\w-])transition-all(?![\w-])|(?<![\w-])transition-\[(?=[^\]\s"'`]{1,500}\])(?=[^\]\s"'`]{0,500}?(?<![^,\[])_?all_?(?=[,\]]))[^\]\s"'`]{1,500}\]|(?<![\w$-])(?:-(?:webkit|moz|ms|o)-)?(["']?)transition(?:-property|Property)?\1\s*(?:=\s*(?:\{\s*)?["'`]|:\s*["'`]?)[^;{}"'`<>]{0,1000}?(?<![\w-])all(?![\w-])|(?<![\w$-])(["']?)transition\2\s*:\s*["'`]?\s*(?:(?:ease(?:-in-out|-in|-out)?|linear(?:\([^)]*\))?|step-start|step-end|(?:cubic-bezier|steps)\([^)]*\)|allow-discrete|normal)\s+)*\d*\.?\d+m?s\b(?:\s+(?:(?:ease(?:-in-out|-in|-out)?|linear(?:\([^)]*\))?|step-start|step-end|(?:cubic-bezier|steps)\([^)]*\)|allow-discrete|normal)|\d*\.?\d+m?s\b))*\s*(?=[,;}"'`\n]|$)|\btransitions\s*\.\s*create\s*\(\s*(?:\)|(["'`])all\3(?=\s*[,)])|\[(?:[^\]]{0,500}?,)?\s*(["'`])all\4(?=\s*[,\]])[^\]]{0,500}?\](?=\s*[,)]))"#, ""), code).next() {
        None => vec![],
        Some(m) => vec![m.idx()],
    }
}

pub fn hover_scale(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let mut hits: Vec<i64> = matches(&re!(r#"(?<![\w-])(?:group-hover(?:\/[\w-]+)?|hover):!?(?:-translate-y-(?:0\.\d*[1-9]|[1-9]\d*|px|\[[^\]]+\])|translate-y-\[-[^\]]+\]|scale-(?:[xy]-)?1(?:0[2-9]|[1-9]\d)|scale-(?:[xy]-)?\[(?:1\.(?:0[2-9]\d*|[1-9]\d*)|(?:[2-9]\d*|1\d+)(?:\.\d+)?|(?!10[01](?:\.\d+)?%)(?:[1-9]\d{2,})(?:\.\d+)?%)\])(?![\w-])|(?:&?:hover(?::[\w-]+(?:\([^()]{0,200}\))?){0,8}(?:\s*,[^{};<]{1,300})?\s*|["']&?:hover["']\s*:\s*)\{[^}]{0,1500}?(?:(?<![\w-])|(?<=(?<![\w-])-(?:webkit|moz|ms|o)-))transform:[^;}]{0,200}?\b(?:scale(?:3d|[XY])?\(\s*(?:1\.(?:0[2-9]\d*|[1-9]\d*)\b|(?:[2-9]\d*|1\d+)(?:\.\d+)?\b|(?!10[01](?:\.\d+)?%)(?:[1-9]\d{2,})(?:\.\d+)?%)|translateY\(\s*-\s*(?:\d*\.)?\d+|translate(?:3d)?\((?:[^,;()]|\([^()]*\))+,\s*-\s*(?:\d*\.)?\d+)|:hover(?::[\w-]+(?:\([^()]{0,200}\))?){0,8}(?:\s*,[^{};<]{1,300})?\s*\{[^}]{0,1500}?(?<![\w-])scale\s*:\s*(?:(?:1\.0[2-9]\d*|1\.[1-9]\d*|(?:[2-9]\d*|1\d+)(?:\.\d+)?)\b(?!%)|(?!10[01](?:\.\d+)?%)(?:[1-9]\d{2,})(?:\.\d+)?%)|:hover(?::[\w-]+(?:\([^()]{0,200}\))?){0,8}(?:\s*,[^{};<]{1,300})?\s*\{[^}]{0,1500}?(?<![\w-])translate\s*:\s*(?:[^\s;}()]|\([^()]*\))+\s+-\s*(?:\d*\.)?\d+|\bwhileHover=\{\s*\{[^}]{0,1000}?(?:(?:(["'])(?:scale|scale[XY])\1|\b(?:scale|scale[XY]))\s*:\s*(?:1\.(?:0[2-9]\d*|[1-9]\d*)|(?:[2-9]\d*|1\d+)(?:\.\d+)?)\b|(?:(["'])(?:translateY|y)\2|\b(?:translateY|y))\s*:\s*(?:-\s*(?:0*[1-9]\d*(?:\.\d+)?|0*\.\d*[1-9]\d*)\b|(["'`])\s*-\s*(?:0*[1-9]\d*(?:\.\d+)?|0*\.\d*[1-9]\d*)(?:[a-zA-Z%]+)?\s*\3))|(?<![\w$])["']?_hover["']?\s*[:=]\s*\{\s*\{?(?:[^{}]|\{\s*(?:\.\.\.[\w$.]+|["']?[\w$.-]+["']?\s*:)[^{}]{0,200}\}){0,300}?\btransform["']?\s*:\s*(?:\{\s*(?:["']?[\w$.-]+["']?\s*:)?\s*)?["'`]?[^;"'`}\n]{0,120}?(?:scale(?:3d|[XY])?\(\s*(?:1\.(?:0[2-9]\d*|[1-9]\d*)\b|(?:[2-9]\d*|1\d+)(?:\.\d+)?\b|(?!10[01](?:\.\d+)?%)(?:[1-9]\d{2,})(?:\.\d+)?%)|translateY\(\s*-\s*(?:0*[1-9]\d*(?:\.\d+)?|0*\.\d*[1-9]\d*)|translate(?:3d)?\((?:[^,;()]|\([^()]*\))+,\s*-\s*(?:0*[1-9]\d*(?:\.\d+)?|0*\.\d*[1-9]\d*))"#, ""), code).map(|m| m.idx()).collect();
    let tw_scale = re!(
        r#"(?<![\w-])(?:-translate-y-(?:0\.\d*[1-9]|[1-9]\d*|px|\[[^\]]+\])|translate-y-\[-[^\]]+\]|scale-(?:[xy]-)?1(?:0[2-9]|[1-9]\d)|scale-(?:[xy]-)?\[(?:1\.(?:0[2-9]\d*|[1-9]\d*)|(?:[2-9]\d*|1\d+)(?:\.\d+)?|(?!10[01](?:\.\d+)?%)(?:[1-9]\d{2,})(?:\.\d+)?%)\])(?![\w-])"#,
        ""
    );
    for m in matches(
        &re!(
            r#"&?:hover(?::[\w-]+(?:\([^()]{0,200}\))?){0,8}(?:\s*,[^{};<]{1,300})?\s*\{([^}]{0,1500})\}"#,
            ""
        ),
        code,
    ) {
        let m1 = m.g(1).unwrap_or_default();
        for a in matches(&re!(r#"(?<![\w-])@apply\b[^;{}]*"#, ""), m1) {
            if tw_scale.is_match(a.s()) {
                hits.push(m.idx());
                break;
            }
        }
    }

    if stack != "web" || !(includes(code, w!("v-motion")) || re!(r#"<m(?:otion)?\.[\w-]"#, "").test(code)) {
        hits.sort();
        return hits;
    }
    let budget = Budget::new();
    let mut previous_end: i64 = -1;
    for m in matches(&re!(r#"<[A-Za-z][\w:.-]*(?=[\s/>])"#, ""), code) {
        if m.idx() <= previous_end {
            continue;
        }
        if budget.get() > SCAN_BUDGET {
            break;
        }
        let end = budgeted_tag_end(code, m.idx() + m.len() as i64, &budget, None);
        if end == -1 || budget.get() > SCAN_BUDGET {
            break;
        }
        previous_end = end;
        let tag = slice(code, m.idx(), end);
        let motion_component = re!(r#"^<m(?:otion)?\.[\w-]+$"#, "").test(m.s());
        if !(includes(&tag, w!("v-motion")) && includes(&tag, w!("hovered")))
            && !(motion_component && re!(r#"while-?[hH]over"#, "").test(&tag))
        {
            continue;
        }
        let mut own = own_tag_attribute_scanner(&tag, m.len() as i64);
        let mut motion = motion_component;
        let mut hovered: Option<M> = None;
        let hover_attr = if motion_component {
            re!(
                r#"(?<=\s)(v-motion)(?=[\s=/>]|$)|(?<=\s)(?::|v-bind:)(?:whileHover|while-hover)\s*=\s*(?:"([^"]*)"|'([^']*)')"#,
                ""
            )
        } else {
            re!(
                r#"(?<=\s)(v-motion)(?=[\s=/>]|$)|(?<=\s)(?::|v-bind:)hovered\s*=\s*(?:"([^"]*)"|'([^']*)')"#,
                ""
            )
        };
        for attr in matches(&hover_attr, &tag) {
            if !own.own(attr.idx()) {
                continue;
            }
            if attr.g(1).is_some_and(|g| !g.is_empty()) {
                motion = true;
            } else {
                hovered = Some(attr);
            }
        }
        let Some(hovered) = hovered else {
            continue;
        };
        if !motion {
            continue;
        }
        let object = trim(hovered.g(2).or(hovered.g(3)).unwrap_or_default()).to_vec();
        if !starts_with(&object, w!("{")) || close_index(&object, 0, false) != len(&object) {
            continue;
        }
        let mut properties: IndexMap<S, S> = IndexMap::new();
        for item in expression_items(&object, 1, len(&object) - 1, None) {
            let prop = re!(r#"^\s*(?:(["'])(scale|y|translateY)\1|(scale|y|translateY))\s*:\s*(.*?)\s*$"#, "s").exec(&item);
            if let Some(prop) = prop {
                properties.insert(
                    prop.g(2).or(prop.g(3)).unwrap_or_default().to_vec(),
                    prop.g(4).unwrap_or_default().to_vec(),
                );
            }
        }
        for (key, value) in &properties {
            let scale = re!(r#"^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$"#, "").test(value) && to_number(value) >= 1.02;
            let lift = re!(r#"^(?:-\s*((?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)|(["'`])\s*-\s*((?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)(?:[a-zA-Z%]+)?\s*\2)$"#, "").exec(value);
            let is_scale = eq(key, "scale");
            let lifted = lift
                .as_ref()
                .is_some_and(|l| to_number(l.g(1).or(l.g(3)).unwrap_or_default()) > 0.0);
            if (is_scale && scale) || (!is_scale && lifted) {
                hits.push(m.idx() + hovered.idx());
                break;
            }
        }
    }
    hits.sort();
    hits
}

pub fn decorative_pulse(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let file = ctx.file;
    let mut hits: Vec<i64> = Vec::new();
    if stack != "css" {
        let mut calls: Option<Vec<CallScope>> = None;
        let mut call_state = CallState::default();
        let loop_class = Re::new(
            &cat(&[
                w!(r#"["'\`][^"'\`\n]*(?<![\w-])animate-(?:(?:pulse|ping|bounce)(?![\w-])|"#),
                arbitrary_loop(),
                w!(r#")[^"'\`\n]*["'\`]"#),
            ]),
            "",
        );
        for m in matches(&loop_class, code) {
            let calls = calls.get_or_insert_with(|| tailwind_call_scopes(code));
            if is_skeleton_pulse(code, &m, file, call_holding(calls, m.idx(), &mut call_state)) {
                continue;
            }
            hits.push(m.idx());
        }

        let class_directive = Re::new(
            &cat(&[
                w!(r"(?<=[\s<])(?:class:|\[class\.)animate-(?:(?:pulse|ping|bounce)\b|"),
                arbitrary_loop(),
                w!(")"),
            ]),
            "",
        );
        for m in matches(&class_directive, code) {
            if is_skeleton_pulse(code, &m, file, None) {
                continue;
            }

            hits.push(m.idx());
        }
    }
    if stack != "dart" && stack != "kotlin" && stack != "swift" {
        let apply_loop = Re::new(
            &cat(&[
                w!(r"(?<![\w-])animate-(?:(?:pulse|ping|bounce)(?![\w-])|"),
                arbitrary_loop(),
                w!(")"),
            ]),
            "",
        );
        for d in apply_directives(code, stack) {
            if !apply_loop.is_match(&d.text) {
                continue;
            }
            if is_skeleton_pulse(code, &directive_match(&d), file, None) {
                continue;
            }
            let back = slice(code, 0.max(d.index - 200), d.index);
            let selector = slice_from(&back, last_index_of(&back, w!("}")) + 1);
            if re!(r#"skeleton"#, "i").test(&selector) || re!(r#"skeleton"#, "i").test(&crate::js::path::basename(file)) {
                continue;
            }
            hits.push(d.index);
        }
    }
    if stack == "js" || stack == "web" {
        hits.extend(motion_loops(code, file));
    }

    let mut pulse_sheets: Vec<(S, i64)> = Vec::new();
    if stack != "js" {
        for sheet in stylesheets(code, stack) {
            pulse_sheets.push((sheet.text, sheet.offset));
        }
    } else {
        for m in matches(&re!(r#"<style\b[^>]*>([\s\S]*?)<\/style\s*>"#, "gi"), code) {
            pulse_sheets.push((m.g(1).unwrap_or_default().to_vec(), m.idx() + index_of(m.s(), w!(">")) + 1));
        }
        if includes(code, w!("`")) {
            for m in matches(&re!(r#"(?<![\w$.])(?:css|styled(?:\.[\w$]+|\([^()\n]*\)))\s*`([^`]*)`"#, "g"), code) {
                pulse_sheets.push((
                    cat(&[w!("{"), m.g(1).unwrap_or_default(), w!("}")]),
                    m.idx() + index_of(m.s(), w!("`")),
                ));
            }
        }
    }
    for (text, offset) in &pulse_sheets {
        for m in matches(&re!(r#"(?<![^{};])[^{};]*\{([^{}]*)\}"#, ""), text) {
            let body = m.g(1).unwrap_or_default();
            let selector = sub(m.s(), 0, index_of(m.s(), w!("{")));
            if !has_decorative_loop(selector, body) {
                continue;
            }
            hits.push(offset + m.idx() + 0.max(search(m.s(), &re!(r#"[^\s`]"#, ""))));
        }
    }
    hits
}

pub fn reduced_motion(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let file = ctx.file;
    if re!(r#"prefers-reduced-motion|\breduceMotionChanged\b"#, "").test(code) {
        return vec![];
    }
    let unquoted = blank_literals(code, stack, true);
    if re!(r#"\buseReducedMotion(?:Config)?\s*\(|\busePrefer(?:s|red)ReducedMotion\s*\(|\bprefersReducedMotion\.current\b|\bAccessibilityInfo\.isReduceMotionEnabled\b|\bReduceMotion\."#, "").test(&unquoted) {
        return vec![];
    }
    let mut hits: Vec<i64> = Vec::new();
    if re!(r#"\.svelte$"#, "i").test(file) {
        let mut directive = re!(r#"\s(?:transition|in|out):(?:fly|slide|scale|blur|fade|draw)(?=[\s=|/>])"#, "y");
        let mut resume: i64 = 0;
        for tag in matches(&re!(r#"<[A-Za-z][\w.:-]*(?=[\s/>])"#, ""), &unquoted) {
            if tag.idx() < resume {
                continue;
            }
            let mut hit: Option<i64> = None;
            let end = walk_tag(
                code,
                tag.idx() + tag.len() as i64,
                Some(&mut |index: i64, quote: Option<u16>| {
                    if quote.is_some() || hit.is_some() {
                        return;
                    }
                    directive.last_index = index.max(0) as usize;
                    if directive.test(code) {
                        hit = Some(index + 1);
                    }
                }),
                None,
            );
            if end == -1 {
                break;
            }
            if let Some(hit) = hit {
                hits.push(hit);
                break;
            }
            resume = end + 1;
        }
    }
    let loading = loading_css_motion(code, stack);
    for m in matches(
        &re!(
            r#"@keyframes\b|(?:(?<![\w$-])|(?<=(?<![\w-])-(?:webkit|moz)-))(["']?)animation\1\s*:\s*["'`]?(?!none\b)(?:[^;"'`\n]{0,500}?\d*\.?\d+m?s\b|[^;"'`\n]{0,500}?\bvar\(\s*--animate-(?!spin\b|none\b)[\w-]+\s*\))|(?:(?<![\w-])|(?<=(?<![\w-])-(?:webkit|moz)-))animation-name\s*:\s*["'`]?(?!none\b)[^;{}]+"#,
            ""
        ),
        code,
    ) {
        if re!(r#"^@keyframes\b"#, "").test(m.s()) {
            let name = re!(r#"^@keyframes\s+([^\s{]+)"#, "i").exec(sub_from(code, m.idx()));
            if let Some(name) = name.as_ref().and_then(|n| n.g(1))
                && !name.is_empty()
                && loading.keyframes.contains(name)
            {
                continue;
            }
        } else if re!(r#"^animation-name"#, "").test(m.s()) {
            if loading.animations.contains(&m.idx()) {
                continue;
            }
            if !longhand_animation_plays(code, m.idx()) {
                continue;
            }
        } else if loading.animations.contains(&m.idx()) {
            continue;
        }
        hits.push(m.idx());
        break;
    }
    let calls = tailwind_call_scopes(code);
    let mut call_state = CallState::default();
    for m in matches(
        &re!(
            r#"["'`][^"'`\n]*(?<![\w/-])animate-(?:(?!spin\b)(?!none\b)[\w-]+(?![\w./-])|\[[^\s"'`\]]+\])[^"'`\n]*["'`]"#,
            ""
        ),
        code,
    ) {
        let call = call_holding(&calls, m.idx(), &mut call_state);
        if let Some(call) = call
            && call.memo.get().is_none()
        {
            call.memo.set(Some(
                re!(r#"(?<![\w/-])motion-(?:safe|reduce):"#, "").test(sub(code, call.open, call.end)),
            ));
        }
        let guarded = match call {
            Some(call) => call.memo.get().unwrap_or(false),
            None => re!(r#"(?<![\w/-])motion-(?:safe|reduce):"#, "").test(m.s()),
        };
        if guarded {
            continue;
        }
        if is_skeleton_pulse(code, &m, file, call) {
            continue;
        }
        hits.push(m.idx());
        break;
    }
    let apply_anim = re!(
        r#"(?<![\w/-])animate-(?:(?!spin\b)(?!none\b)[\w-]+(?![\w./-])|\[[^\s\]"'`]+\])"#,
        ""
    );
    for d in apply_directives(code, stack) {
        if !apply_anim.is_match(&d.text) {
            continue;
        }
        if re!(r#"(?<![\w/-])motion-(?:safe|reduce):"#, "").test(&d.text) {
            continue;
        }
        if is_skeleton_pulse(code, &directive_match(&d), file, None) {
            continue;
        }
        hits.push(d.index);
        break;
    }

    if stack != "css" {
        for m in matches(
            &re!(
                r#"(?<=[\s<])(?:class:|\[class\.)animate-(?:(?!spin\b)(?!none\b)[\w-]+|\[[^\s"'`\]]+\])"#,
                ""
            ),
            code,
        ) {
            if is_skeleton_pulse(code, &m, file, None) {
                continue;
            }

            hits.push(m.idx());
            break;
        }
    }

    match hits.iter().min() {
        Some(&min) => vec![min],
        None => vec![],
    }
}

fn collect_tags(code: &[u16], lo: i64, to: i64, in_expression: bool, tags: &mut Vec<(i64, i64)>) {
    let mut from = lo;
    let mut t = re!(r#"<[A-Za-z][\w:.-]*(?=[\s/>])"#, "g");
    while from < to {
        t.last_index = from.max(0) as usize;
        let Some(m) = t.exec(code) else {
            break;
        };
        if m.idx() >= to {
            break;
        }
        if in_expression && !re!(r#"(?:^|[({[,?:=&|>!]|\breturn)\s*$"#, "").test(sub(code, lo, m.idx())) {
            from = m.idx() + 1;
            continue;
        }
        let mut expressions: Vec<(i64, i64)> = Vec::new();
        let end = tag_end(code, m.idx() + m.len() as i64, Some(&mut |a: i64, b: i64| expressions.push((a, b))));
        if in_expression && (end == -1 || end >= to) {
            from = m.idx() + 1;
            continue;
        }
        tags.push((m.idx(), if end == -1 { len(code) } else { end }));
        for (a, b) in expressions {
            collect_tags(code, a, b, true, tags);
        }
        if end == -1 {
            break;
        }
        from = end + 1;
    }
}

fn zero(v: &[u16]) -> bool {
    re!(r#"^["'`]?-?(?:0+(?:\.0*)?|\.0+)(?:px|%|r?em|vh|vw)?["'`]?$"#).test(v)
}

fn offset(v: Option<&S>) -> bool {
    match v {
        Some(v) => !v.is_empty() && !zero(v),
        None => false,
    }
}

fn entrance_object(text: &[u16], gsap: bool) -> bool {
    let object = trim(text);
    if !starts_with(object, w!("{")) || !ends_with(object, w!("}")) {
        return false;
    }
    let mut props: HashMap<S, S> = HashMap::new();
    let mut pairs: Vec<S> = Vec::new();
    let mut level = 0;
    let mut quote: Option<u16> = None;
    let mut from: i64 = 1;
    let n = len(object);
    let mut i: i64 = 1;
    while i < n - 1 {
        let c = object[i as usize];
        if let Some(q) = quote {
            if c == cu('\\') {
                i += 1;
            } else if c == q {
                quote = None;
            }
        } else if c == cu('"') || c == cu('\'') || c == cu('`') {
            quote = Some(c);
        } else if c == cu('{') || c == cu('[') || c == cu('(') {
            level += 1;
        } else if c == cu('}') || c == cu(']') || c == cu(')') {
            level -= 1;
        } else if c == cu(',') && level == 0 {
            pairs.push(slice(object, from, i));
            from = i + 1;
        }
        i += 1;
    }
    pairs.push(slice(object, from, n - 1));
    for pair in &pairs {
        let colon = index_of(pair, w!(":"));
        if colon > 0 {
            let key = replace(trim(sub(pair, 0, colon)), &mut re!(r#"^["'`]|["'`]$"#, "g"), w!(""));
            props.insert(key, trim(sub_from(pair, colon + 1)).to_vec());
        }
    }
    let get = |k: &str| props.get(&s(k));
    let hidden = get("opacity").is_some_and(|v| zero(v)) || (gsap && get("autoAlpha").is_some_and(|v| zero(v)));
    let moved = offset(get("x"))
        || offset(get("y"))
        || offset(get("translateX"))
        || offset(get("translateY"))
        || (gsap && (offset(get("xPercent")) || offset(get("yPercent"))));
    hidden && moved
}

enum Bound {
    Null,
    Undefined,
    Text(S),
}

fn bound_attribute(code: &[u16], start: i64, tag: &[u16], name: &str, motion_budget: &Budget) -> Bound {
    let re = if name == "initial" {
        re!(r#"(?<=\s)(?::|v-bind:)initial\s*=\s*(?:"([^"]*)"|'([^']*)')"#, "g")
    } else {
        re!(r#"(?<=\s)(?::|v-bind:)exit\s*=\s*(?:"([^"]*)"|'([^']*)')"#, "g")
    };
    for b in match_all(tag, &re) {
        motion_budget.add(b.idx());
        if motion_budget.get() > SCAN_BUDGET {
            return Bound::Null;
        }
        if is_own_tag_attribute(code, start + 1, start + b.idx()) {
            return Bound::Text(b.g(1).or(b.g(2)).unwrap_or_default().to_vec());
        }
    }
    Bound::Undefined
}

fn has_attr_before(code: &[u16], start: i64, end: i64, name: &str) -> bool {
    let name = s(name);
    let mut i = end - 1;
    while i >= start && ws(code, i) {
        i -= 1;
    }
    if i < start || !is(code, i, '=') {
        return false;
    }
    i -= 1;
    while i >= start && ws(code, i) {
        i -= 1;
    }
    let name_start = i - len(&name) + 1;
    if name_start < start || sub(code, name_start, i + 1) != name.as_slice() {
        return false;
    }
    name_start == start || ws(code, name_start - 1)
}

fn scan_back(code: &[u16], from: i64, chars: &str, spent: &mut i64) -> i64 {
    let chars = s(chars);
    let mut i = from - 1;
    while i >= 0 {
        *spent += 1;
        if chars.contains(&code[i as usize]) {
            return i;
        }
        if *spent > SCAN_BUDGET {
            return -2;
        }
        i -= 1;
    }
    -1
}

fn scan_forward(code: &[u16], from: i64, chars: &str, spent: &mut i64) -> i64 {
    let chars = s(chars);
    let mut i = from;
    while i < len(code) {
        *spent += 1;
        if chars.contains(&code[i as usize]) {
            return i;
        }
        if *spent > SCAN_BUDGET {
            return -2;
        }
        i += 1;
    }
    len(code)
}

pub fn entrance_everywhere(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let mut hits: IndexSet<i64> = IndexSet::new();
    let mut presence: Vec<(i64, i64)> = Vec::new();
    let mut depth = 0;
    let mut open: i64 = -1;
    let presence_budget = Budget::new();
    let is_self_closing = |start: i64, end: i64| {
        let mut i = end - 1;
        while i >= start && ws(code, i) {
            i -= 1;
        }
        i >= start && is(code, i, '/')
    };
    for m in matches(&re!(r#"<(\/?)AnimatePresence\b"#, ""), code) {
        if presence_budget.get() > SCAN_BUDGET {
            break;
        }
        let end = budgeted_tag_end(code, m.idx() + m.len() as i64, &presence_budget, None);
        if m.g(1).is_some_and(|g| !g.is_empty()) {
            if depth > 0 {
                depth -= 1;
                if depth == 0 {
                    presence.push((open, if end == -1 { len(code) } else { end }));
                }
            }
        } else if end == -1 || !is_self_closing(m.idx(), end) {
            if depth == 0 {
                open = m.idx();
            }
            depth += 1;
        }
    }
    if depth > 0 {
        presence.push((open, len(code)));
    }
    let in_presence = |i: i64| presence.iter().any(|&(a, b)| i > a && i < b);
    let mut tags: Vec<(i64, i64)> = Vec::new();
    collect_tags(code, 0, len(code), false, &mut tags);
    let element = |i: i64| {
        let mut start = -1;
        for &(a, b) in &tags {
            if i >= a && i <= b && a > start {
                start = a;
            }
        }
        if start == -1 { i } else { start }
    };
    macro_rules! add {
        ($i:expr) => {{
            let i = $i;
            if !in_presence(i) {
                hits.insert(element(i));
            }
        }};
    }
    let motion_budget = Budget::new();
    let moti_mask = blank_literals(code, stack, false);
    for m in matches(&re!(r#"<Moti\w+\b"#, ""), code) {
        if motion_budget.get() > SCAN_BUDGET {
            break;
        }
        if ch(&moti_mask, m.idx()) != ch(code, m.idx()) {
            continue;
        }
        let mut expressions: Vec<(i64, i64)> = Vec::new();
        let end = budgeted_tag_end(
            code,
            m.idx() + m.len() as i64,
            &motion_budget,
            Some(&mut |a: i64, b: i64| expressions.push((a, b))),
        );
        let from = expressions
            .iter()
            .find(|&&(a, _)| has_attr_before(code, m.idx(), a - 1, "from"))
            .copied();
        let Some(from) = from else {
            continue;
        };
        if !expressions.iter().any(|&(a, _)| has_attr_before(code, m.idx(), a - 1, "animate")) {
            continue;
        }
        if end == -1 {
            continue;
        }
        motion_budget.add(end - m.idx());
        if entrance_object(sub(code, from.0, from.1), false) {
            add!(m.idx());
        }
    }
    for m in matches(&re!(r#"<(?:motion|m)\.\w+\b"#, ""), code) {
        if motion_budget.get() > SCAN_BUDGET {
            break;
        }
        let mut expressions: Vec<(i64, i64)> = Vec::new();
        let end = budgeted_tag_end(
            code,
            m.idx() + m.len() as i64,
            &motion_budget,
            Some(&mut |a: i64, b: i64| expressions.push((a, b))),
        );
        let initial = expressions
            .iter()
            .find(|&&(a, _)| has_attr_before(code, m.idx(), a - 1, "initial"))
            .copied();
        if let Some(initial) = initial {
            if !expressions.iter().any(|&(a, _)| has_attr_before(code, m.idx(), a - 1, "exit"))
                && entrance_object(sub(code, initial.0, initial.1), false)
            {
                add!(m.idx());
            }
            continue;
        }
        if end == -1 {
            continue;
        }
        if motion_budget.get() > SCAN_BUDGET {
            break;
        }
        let tag = slice(code, m.idx(), end);
        motion_budget.add(len(&tag));
        let object = bound_attribute(code, m.idx(), &tag, "initial", &motion_budget);
        if let Bound::Text(object) = &object
            && matches!(bound_attribute(code, m.idx(), &tag, "exit", &motion_budget), Bound::Undefined)
            && entrance_object(object, false)
        {
            add!(m.idx());
        }
    }
    let mut spent: i64 = 0;
    for m in matches(&re!(r#"(?<![\w:.-])v-motion(?:-slide-[\w-]+)?(?![\w-])"#, ""), code) {
        if spent > SCAN_BUDGET {
            break;
        }
        let start = element(m.idx());
        spent += m.idx() - start;
        if start == m.idx() || !is_own_tag_attribute(code, start + 1, m.idx()) {
            continue;
        }
        if !eq(m.s(), "v-motion") {
            add!(m.idx());
            continue;
        }
        let tag_close = tags.iter().find(|&&(a, _)| a == start).map(|&(_, b)| b).unwrap_or(len(code));
        let tag = slice(code, start, tag_close);
        spent += len(&tag);
        let initial = re!(r#"(?<=\s)(?::|v-bind:)initial\s*=\s*(?:"([^"]*)"|'([^']*)')"#, "").exec(&tag);
        if let Some(initial) = initial
            && entrance_object(initial.g(1).or(initial.g(2)).unwrap_or_default(), false)
        {
            add!(m.idx());
        }
    }
    let aos = re!(
        r#"(?<![\w-])data-aos\s*=\s*(?:\{\s*(["'`])(?:fade|slide)-[\w-]*\1|(["'`])(?:fade|slide)-[\w-]*\2|(?:fade|slide)-[\w-]*(?=[\s/>]))"#,
        ""
    );
    let mut aos_tag: i64 = -1;
    let mut own_attribute: Option<OwnTagAttributeScanner> = None;
    for m in matches(&aos, code) {
        let start = element(m.idx());
        if start == m.idx() {
            continue;
        }
        if start != aos_tag {
            aos_tag = start;
            own_attribute = Some(own_tag_attribute_scanner(code, start + 1));
        }
        if own_attribute.as_mut().is_some_and(|o| o.own(m.idx())) {
            add!(m.idx());
        }
    }
    let mut gsap_spent: i64 = 0;
    for m in matches(&re!(r#"\bgsap\.(?:from|fromTo)\s*\("#, ""), code) {
        let open = m.idx() + m.len() as i64 - 1;
        let close = close_of(code, open);
        if close == -1 {
            continue;
        }
        gsap_spent += close - open;
        if gsap_spent > SCAN_BUDGET {
            break;
        }
        for arg in expression_items(code, open + 1, close - 1, None) {
            if !re!(r#"^\s*\{"#, "").test(&arg) {
                continue;
            }
            if entrance_object(&arg, true) {
                add!(m.idx());
            }
            break;
        }
    }
    let reanimated = re!(
        r#"(?<![\w-])entering\s*=\s*\{\s*(?:[A-Za-z_$][\w$]*\.)?(?:FadeIn(?:Up|Down|Left|Right)?|SlideIn(?:Up|Down|Left|Right)|ZoomIn(?:Up|Down|Left|Right|Rotate|EasyUp|EasyDown)?)\b"#,
        ""
    );
    let mut reanimated_tag: i64 = -1;
    let mut reanimated_own: Option<OwnTagAttributeScanner> = None;
    let mut reanimated_spent: i64 = 0;
    for m in matches(&reanimated, code) {
        reanimated_spent += tags.len() as i64;
        if reanimated_spent > SCAN_BUDGET {
            break;
        }
        let start = element(m.idx());
        if start == m.idx() {
            continue;
        }
        if start != reanimated_tag {
            reanimated_tag = start;
            reanimated_own = Some(own_tag_attribute_scanner(code, start + 1));
        }
        if reanimated_own.as_mut().is_some_and(|o| o.own(m.idx())) && !in_presence(m.idx()) {
            hits.insert(start);
        }
    }
    let mut animate_spent: i64 = 0;
    let fade_in_re = re!(r#"(?<![^\s])fade-in(?:-\d+)?(?![^\s])"#, "");
    let slide_in_re = re!(
        r#"(?<![^\s])slide-in-from-(?:top|bottom|left|right|start|end)(?:-[\w.]+|-\[[^\]\s]+\])?(?![^\s])"#,
        ""
    );
    for m in matches(&re!(r#"(?<![^\s"'`])animate-in(?![^\s"'`])"#, ""), code) {
        if animate_spent > SCAN_BUDGET {
            break;
        }
        let q = scan_back(code, m.idx(), "\"'`", &mut animate_spent);
        if q == -2 {
            break;
        }
        let mut close: i64 = -1;
        if q != -1 {
            close = index_of_from(code, &code[q as usize..q as usize + 1], m.idx());
            animate_spent += (if close == -1 { len(code) } else { close }) - m.idx();
            if animate_spent > SCAN_BUDGET {
                break;
            }
        }
        let mut start = q;
        let mut str: Option<S> = if close == -1 { None } else { Some(slice(code, q + 1, close)) };
        if str.as_ref().is_none_or(|t| re!(r#"[<>{};]"#, "").test(t)) {
            start = scan_back(code, m.idx(), "\"'`\n", &mut animate_spent);
            if start == -2 {
                break;
            }
            let end = scan_forward(code, m.idx(), "\"'`\n", &mut animate_spent);
            if end == -2 {
                break;
            }
            str = Some(slice(code, start + 1, end));
        }
        let str = str.unwrap_or_default();
        animate_spent += len(&str);
        if animate_spent > SCAN_BUDGET {
            break;
        }
        if fade_in_re.is_match(&str) && slide_in_re.is_match(&str) {
            add!(start + 1);
        }
    }

    for (tag, name) in reveal_tags(code) {
        let moves = eq(&name, "Slide")
            || re!(
                r#"\sdirection\s*=|\s(?:top|bottom|left|right|up|down)(?=[\s/>]|$|=\{\s*true\s*\})"#,
                ""
            )
            .test(&tag.text);
        if moves {
            add!(tag.start);
        }
    }

    let animate_css_class = re!(r#"\bclass(?:Name)?\s*=\s*\{?\s*(["'`])([^"'`]*?)\1"#, "g");
    for m in matches(&animate_css_class, code) {
        let classes = m.g(2).unwrap_or_default();
        let v4 = re!(r#"(?:^|\s)animate__animated(?:\s|$)"#, "").test(classes)
            && re!(r#"(?:^|\s)animate__(?:fadeIn|slideIn)(?:Up|Down|Left|Right)(?:\s|$)"#, "").test(classes);
        let v3 = re!(r#"(?:^|\s)(?:animated|wow)(?:\s|$)"#, "").test(classes)
            && re!(r#"(?:^|\s)(?:fadeIn|slideIn)(?:Up|Down|Left|Right)(?:\s|$)"#, "").test(classes);
        let tw_animated = re!(
            r#"(?:^|\s)(?:(?:intersect|motion-safe|sm|md|lg|xl|2xl|dark):)*animate-fade-(?:up|down|left|right)(?:\s|$)"#,
            ""
        )
        .test(classes);
        if v4 || v3 || tw_animated {
            add!(m.idx());
        }
    }
    let mut shown: Vec<(i64, i64)> = Vec::new();
    let mut if_depth = 0;
    let mut if_open: i64 = -1;
    for m in matches(&re!(r#"\{([#/])if\b"#, ""), code) {
        if m.g(1).is_some_and(|g| eq(g, "#")) {
            if if_depth == 0 {
                if_open = m.idx();
            }
            if_depth += 1;
        } else if if_depth > 0 {
            if_depth -= 1;
            if if_depth == 0 {
                shown.push((if_open, m.idx()));
            }
        }
    }
    if if_depth > 0 {
        shown.push((if_open, len(code)));
    }
    let mut block = 0;
    for m in matches(
        &re!(r#"(?<![\w.-])(?:in|transition):(?:fly|slide|scale|blur|draw)(?=[\s=|/>}])"#, "g"),
        code,
    ) {
        while block < shown.len() && shown[block].1 < m.idx() {
            block += 1;
        }
        if block < shown.len() && m.idx() > shown[block].0 {
            continue;
        }
        add!(m.idx());
    }
    if hits.len() >= 3 {
        vec![*hits.iter().min().expect("non-empty")]
    } else {
        vec![]
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    type Case = (&'static str, &'static str, &'static str, &'static [(&'static str, &'static [i64])]);

    const CASES: &[Case] = &[
        (
            "swift",
            "a.swift",
            "// 😀 İ\nCircle()\n  .fill(.indigo.opacity(0.4))\n  .blur(radius: 60)\nEllipse().foregroundStyle(Color(red: 0.4, green: 0.2, blue: 0.9)).blur(radius: 10)",
            &[("decorative-blob", &[8])],
        ),
        (
            "kotlin",
            "a.kt",
            "// KK\nBox(Modifier.size(240.dp).blur(80.dp).background(Color(0xFF6366F1), CircleShape))\nBox(Modifier.blur(40.dp).clip(RoundedCornerShape(999)).background(Color.Purple))",
            &[("decorative-blob", &[6, 88])],
        ),
        (
            "dart",
            "a.dart",
            "ImageFiltered(imageFilter: ImageFilter.blur(sigmaX: 60, sigmaY: 60), child: Container(decoration: BoxDecoration(shape: BoxShape.circle, color: Colors.purple)))\n// é",
            &[("decorative-blob", &[0])],
        ),
        (
            "js",
            "a.tsx",
            "const Glow = styled.div`\n  position: absolute;\n  border-radius: 9999px;\n  filter: blur(80px);\n  background: #8b5cf6;\n`;\nconst X = styled(Box).attrs({ a: 1 })`position:fixed;border-radius:50%;filter:blur(60px);background:rgb(124,58,237);`;\n// 😀",
            &[
                ("decorative-blob", &[27, 158]),
                ("transition-all", &[]),
                ("hover-scale", &[]),
                ("decorative-pulse", &[]),
                ("reduced-motion", &[]),
                ("entrance-everywhere", &[]),
            ],
        ),
        (
            "js",
            "a.tsx",
            "<style jsx>{`\n.hero::before { position: absolute; border-radius: 50%; filter: blur(64px); background: #ec4899; }\n`}</style><div className=\"absolute rounded-full blur-3xl bg-purple-500/30\" /> İ",
            &[
                ("decorative-blob", &[138, 14]),
                ("transition-all", &[]),
                ("hover-scale", &[]),
                ("decorative-pulse", &[]),
                ("reduced-motion", &[]),
                ("entrance-everywhere", &[]),
            ],
        ),
        (
            "js",
            "a.tsx",
            "<div className={cn(\"absolute rounded-full\", \"blur-[60px] bg-gradient-to-r from-[#ff80b5] to-[#9089fc]\")}/><p className='fixed rounded-full blur-2xl bg-[#8b5cf6]/30'>é</p>",
            &[
                ("decorative-blob", &[19, 119]),
                ("transition-all", &[]),
                ("hover-scale", &[]),
                ("decorative-pulse", &[]),
                ("reduced-motion", &[]),
                ("entrance-everywhere", &[]),
            ],
        ),
        (
            "css",
            "a.css",
            ".glow { @apply absolute rounded-full bg-purple-500 blur-3xl; }\n.a::before,.a::after{position:absolute;border-radius:50%;filter:blur(60px)}\n.a::before{background:#a855f7}\n/* 😀 */",
            &[
                ("decorative-blob", &[8, 139]),
                ("transition-all", &[]),
                ("hover-scale", &[]),
                ("decorative-pulse", &[]),
                ("reduced-motion", &[]),
            ],
        ),
        (
            "web",
            "a.vue",
            "<template><div v-motion :hovered=\"{ scale: 1.05 }\">x</div><motion.div :whileHover=\"{ y: '-4px' }\">y</motion.div><div v-motion :hovered='{ \"y\": -2, scale: 1 }'>İ</div></template>",
            &[
                ("decorative-blob", &[]),
                ("transition-all", &[]),
                ("hover-scale", &[24, 70, 126]),
                ("decorative-pulse", &[]),
                ("reduced-motion", &[]),
                ("entrance-everywhere", &[]),
            ],
        ),
        (
            "js",
            "a.tsx",
            "<motion.div whileHover={{ scale: 1.05 }} className=\"hover:-translate-y-1 group-hover/card:scale-105\" />\nconst s = { '&:hover': { transform: 'scale(1.1)' } };\n.card:hover { @apply -translate-y-1; } 😀",
            &[
                ("decorative-blob", &[]),
                ("transition-all", &[]),
                ("hover-scale", &[12, 52, 73, 116, 163]),
                ("decorative-pulse", &[]),
                ("reduced-motion", &[]),
                ("entrance-everywhere", &[]),
            ],
        ),
        (
            "css",
            "a.css",
            ".card:hover, .x:focus-visible { scale: 105%; }\n.b:hover{translate: 0 -4px}\n.c:hover { transform: translate(0, -2px) }\n.d { transition: .3s ease }",
            &[
                ("decorative-blob", &[]),
                ("transition-all", &[123]),
                ("hover-scale", &[5, 49, 77]),
                ("decorative-pulse", &[]),
                ("reduced-motion", &[]),
            ],
        ),
        (
            "js",
            "a.tsx",
            "theme.transitions.create()\n<Box transition=\"all 0.2s\" /> İ",
            &[
                ("decorative-blob", &[]),
                ("transition-all", &[6]),
                ("hover-scale", &[]),
                ("decorative-pulse", &[]),
                ("reduced-motion", &[]),
                ("entrance-everywhere", &[]),
            ],
        ),
        (
            "js",
            "a.tsx",
            "<span className=\"animate-ping bg-green-500\" /><div class:animate-bounce={x}/>\nconst a = css`.dot{animation: pulse 2s infinite}`;\n<style>{`.dot2 { animation: ping 1s infinite; }`}</style> 😀",
            &[
                ("decorative-blob", &[]),
                ("transition-all", &[]),
                ("hover-scale", &[]),
                ("decorative-pulse", &[16, 51, 138, 92]),
                ("reduced-motion", &[16]),
                ("entrance-everywhere", &[]),
            ],
        ),
        (
            "css",
            "skeleton-x.css",
            ".x { @apply animate-pulse; }\n.y { @apply animate-[ping_1s_infinite]; }\n@keyframes glow { to { opacity: .5 } } .z { animation: glow 2s infinite }",
            &[
                ("decorative-blob", &[]),
                ("transition-all", &[]),
                ("hover-scale", &[]),
                ("decorative-pulse", &[110]),
                ("reduced-motion", &[5]),
            ],
        ),
        (
            "web",
            "a.svelte",
            "<div transition:fly={{ y: 20 }}>x</div><p in:slide>é</p>",
            &[
                ("decorative-blob", &[]),
                ("transition-all", &[]),
                ("hover-scale", &[]),
                ("decorative-pulse", &[]),
                ("reduced-motion", &[5]),
                ("entrance-everywhere", &[]),
            ],
        ),
        (
            "css",
            "a.css",
            ".spinner { animation: spin 1s linear infinite } @keyframes spin { to { transform: rotate(1turn) } } .b { animation-name: bounce; animation-duration: 1s }",
            &[
                ("decorative-blob", &[]),
                ("transition-all", &[]),
                ("hover-scale", &[]),
                ("decorative-pulse", &[]),
                ("reduced-motion", &[105]),
            ],
        ),
        (
            "js",
            "a.tsx",
            "<div className={cn('animate-bounce', 'motion-safe:animate-none')} /><div className=\"animate-[wiggle_1s_ease-in-out_infinite]\" /> İ",
            &[
                ("decorative-blob", &[]),
                ("transition-all", &[]),
                ("hover-scale", &[]),
                ("decorative-pulse", &[19]),
                ("reduced-motion", &[83]),
                ("entrance-everywhere", &[]),
            ],
        ),
        (
            "js",
            "a.tsx",
            "import { Slide, Fade } from 'react-awesome-reveal';\n<Slide>a</Slide><Fade direction=\"up\">b</Fade><Fade bottom>c</Fade>\n<MotiView from={{ opacity: 0, translateY: 24 }} animate={{ opacity: 1 }} />\ngsap.from('.x', { opacity: 0, y: 20 }); gsap.fromTo(el, { autoAlpha: 0, yPercent: 10 }, {});\n<Animated.View entering={FadeInDown.delay(100)} />😀",
            &[
                ("decorative-blob", &[]),
                ("transition-all", &[]),
                ("hover-scale", &[]),
                ("decorative-pulse", &[]),
                ("reduced-motion", &[]),
                ("entrance-everywhere", &[52]),
            ],
        ),
        (
            "web",
            "a.html",
            "<section data-aos=\"fade-up\">a</section><section data-aos=fade-left>b</section><div class=\"animate__animated animate__fadeInUp\">c</div><div class=\"wow fadeInLeft\">d</div><div class=\"intersect:animate-fade-up\">e</div>",
            &[
                ("decorative-blob", &[]),
                ("transition-all", &[]),
                ("hover-scale", &[]),
                ("decorative-pulse", &[]),
                ("reduced-motion", &[180]),
                ("entrance-everywhere", &[0]),
            ],
        ),
        (
            "js",
            "a.tsx",
            "<AnimatePresence><motion.div initial={{ opacity: 0, y: 20 }} /></AnimatePresence><motion.section initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1 }} /><m.div initial={{ opacity: 0, x: -10 }}/><div className=\"animate-in fade-in slide-in-from-bottom-4\" /><div className=\"animate-in fade-in-50 slide-in-from-left\">İ</div>",
            &[
                ("decorative-blob", &[]),
                ("transition-all", &[]),
                ("hover-scale", &[]),
                ("decorative-pulse", &[]),
                ("reduced-motion", &[212]),
                ("entrance-everywhere", &[81]),
            ],
        ),
        (
            "web",
            "a.vue",
            "<div v-motion :initial=\"{ opacity: 0, y: 40 }\">a</div><div v-motion-slide-left>b</div><motion.div :initial=\"{ opacity: 0, y: 10 }\">c</motion.div>{#if x}<p in:fly={{y:5}}>d</p>{/if}<p in:fly={{y:5}}>e</p>",
            &[
                ("decorative-blob", &[]),
                ("transition-all", &[]),
                ("hover-scale", &[]),
                ("decorative-pulse", &[]),
                ("reduced-motion", &[]),
                ("entrance-everywhere", &[0]),
            ],
        ),
    ];

    fn rule(id: &str) -> fn(&Ctx) -> Vec<i64> {
        match id {
            "decorative-blob" => decorative_blob,
            "transition-all" => transition_all,
            "hover-scale" => hover_scale,
            "decorative-pulse" => decorative_pulse,
            "reduced-motion" => reduced_motion,
            "entrance-everywhere" => entrance_everywhere,
            _ => unreachable!(),
        }
    }

    #[test]
    fn matches_js_on_hand_cases() {
        for &(stack, file, code, expected) in CASES {
            let code = s(code);
            let file = s(file);
            let ctx = Ctx {
                code: &code,
                stack,
                file: &file,
            };
            for &(id, want) in expected {
                assert_eq!(rule(id)(&ctx), want.to_vec(), "{id} on {}", lossy(&code));
            }
        }
    }
}
