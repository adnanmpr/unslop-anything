use std::collections::HashSet;

use indexmap::{IndexMap, IndexSet};

use super::Ctx;
use crate::detect::helpers::*;
use crate::js::*;
use crate::re;

fn self_closing(attributes: &[u16]) -> bool {
    re!(r"\/\s*$").is_match(attributes)
}

pub fn nested_cards(ctx: &Ctx) -> Vec<i64> {
    let raw = ctx.code;
    let stack = ctx.stack;
    let file = ctx.file;
    let mut hits = Vec::new();
    let budget = Budget::new();
    let source = lower_html_names(raw, file);
    let code = mask_strings(&source, stack);
    let code = &code[..];
    if stack == "js" || stack == "web" {
        let card_name = re!(
            r"^(Card\.Root|Card|IonCard|ion-card|VCard|v-card|mat-card|QCard|q-card|ElCard|el-card|NCard|n-card|ACard|a-card|p-card|nz-card|sl-card|fast-card|FastCard|TCard|t-card|UCard|u-card|BCard|b-card)$"
        );
        let is_card = |name: &[u16], attributes: &[u16]| card_name.is_match(name) || is_class_card(name, attributes);
        for m in matches(
            &re!(
                r"<(Card\.Root|Card|IonCard|ion-card|VCard|v-card|mat-card|QCard|q-card|ElCard|el-card|NCard|n-card|ACard|a-card|p-card|nz-card|sl-card|fast-card|FastCard|TCard|t-card|UCard|u-card|BCard|b-card)(?=[\s/>])"
            ),
            code,
        ) {
            if budget.get() > SCAN_BUDGET {
                break;
            }
            let after = m.end as i64;
            let end = budgeted_tag_end(code, after, &budget, None);
            if end == -1 {
                continue;
            }
            if self_closing(sub(code, after, end)) {
                continue;
            }
            if contains_nested_tag(code, end + 1, m.g(1).unwrap_or_default(), TagNames::Test(&is_card), None, false, 0) {
                hits.push(m.idx());
            }
        }
        for m in matches(&re!(r"<([A-Za-z][\w:.-]*)(?=\s)"), code) {
            if budget.get() > SCAN_BUDGET {
                break;
            }
            let after = m.end as i64;
            let end = budgeted_tag_end(code, after, &budget, None);
            if end == -1 {
                continue;
            }
            let attributes = sub(code, after, end);
            let name = m.g(1).unwrap_or_default();
            if self_closing(attributes) || !is_class_card(name, attributes) {
                continue;
            }
            if contains_nested_tag(code, end + 1, name, TagNames::Test(&is_card), None, false, 0) {
                hits.push(m.idx());
            }
        }
    } else if stack == "xml" {
        let is_view_card = |name: &[u16], _attributes: &[u16]| re!(r"(?:^|\.)(?:MaterialCardView|CardView)$").is_match(name);
        for m in matches(&re!(r"<((?:[A-Za-z]\w*\.)*(?:MaterialCardView|CardView))(?=[\s/>])"), code) {
            if budget.get() > SCAN_BUDGET {
                break;
            }
            let after = m.end as i64;
            let end = budgeted_tag_end(code, after, &budget, None);
            if end == -1 {
                continue;
            }
            if self_closing(sub(code, after, end)) {
                continue;
            }
            if contains_nested_tag(
                code,
                end + 1,
                m.g(1).unwrap_or_default(),
                TagNames::Test(&is_view_card),
                None,
                false,
                0,
            ) {
                hits.push(m.idx());
            }
        }
    } else if stack == "swift" {
        let mut outer_end: i64 = -1;
        let len = code.len() as i64;
        for m in matches(&re!(r"\bGroupBox\s*[({]"), code) {
            if budget.get() > SCAN_BUDGET {
                break;
            }
            let open = m.end as i64 - 1;
            let end = close_of(code, open);
            if end == -1 {
                budget.add(len - open);
                continue;
            }
            let mut body: Option<(i64, i64)> = None;
            if is(code, open, '(') {
                if let Some(trailing) = re!(r"^\s*\{").exec(sub_from(code, end)) {
                    let at = end + trailing.len() as i64 - 1;
                    body = Some((at, at));
                } else if let Some(argument) = re!(r"\bcontent\s*:\s*\{").exec(sub(code, open, end)) {
                    let at = open + argument.idx() + argument.len() as i64 - 1;
                    body = Some((at, at));
                }
            } else {
                body = Some((open, open));
            }
            let Some(body) = body else {
                budget.add(end - open);
                continue;
            };
            let inner = close_of(code, body.0);
            if inner == -1 {
                budget.add(len - open);
                continue;
            }
            budget.add(inner - open);
            if !re!(r"\bGroupBox\s*[({]").is_match(sub(code, body.0 + 1, inner)) {
                continue;
            }
            if m.idx() < outer_end {
                continue;
            }
            outer_end = inner;
            hits.push(m.idx());
        }
    } else {
        let card = re!(r"\b(?:Elevated|Outlined|Filled)?Card(?:\.(?:filled|outlined))?\s*[({]");
        for m in matches(&card, code) {
            if budget.get() > SCAN_BUDGET {
                break;
            }
            let open = m.end as i64 - 1;
            let mut end = close_of(code, open);
            let lambda = re!(r"^\s*\{").exec(sub_from(code, end));
            if is(code, open, '(')
                && let Some(lambda) = lambda
            {
                end = close_of(code, end + lambda.len() as i64 - 1);
            }
            budget.add(end - open);
            if card.is_match(sub(code, open + 1, end - 1)) {
                hits.push(m.idx());
            }
        }
    }
    hits
}

pub fn glass_everywhere(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let base: Vec<M> = matches(
        &re!(r#"\.(?:ultraThin|thin|regular|thick|ultraThick)Material\b|<BlurView\b|(?<![\w$])<GlassView\b|\bUIBlurEffect\(|\bUIGlassEffect\(|(?<![\w$])<VibrancyView\b|(?:(?<![\w-])|(?<=(?<![\w-])-webkit-))backdrop-filter(?!\s*:\s*none\b)|BackdropFilter\(|ImageFilter\.blur|\.glassEffect\(|\.hazeEffect\(|\.hazeChild\(|(?<![\w-])backdrop-blur(?!-(?:none|0)\b)|\bbackdropFilter\b(?!["']?\s*:\s*["'`]none["'`])"#),
        code,
    )
    .collect();
    let mut all = base;
    if stack == "swift" {
        let blanked = blank_literals(code, stack, false);
        let in_string = |idx: i64| ch(&blanked, idx) != ch(code, idx);
        let swift_materials: Vec<M> = matches(&re!(r"\bMaterial\.(?:ultraThin|thin|regular|thick|ultraThick)\b"), code)
            .filter(|m| !in_string(m.idx()))
            .collect();
        let mut next: Vec<M> = all
            .into_iter()
            .filter(|m| !(ends_with(m.s(), w!("Material")) && in_string(m.idx())) && !(eq(m.s(), "UIGlassEffect(") && in_string(m.idx())))
            .chain(swift_materials)
            .collect();
        sort_by(&mut next, |a, b| a.index as f64 - b.index as f64);
        all = next;
    }
    let backdrops: Vec<(i64, i64)> = all
        .iter()
        .filter(|m| eq(m.s(), "BackdropFilter("))
        .map(|m| (m.idx(), close_of(code, m.end as i64 - 1)))
        .collect();
    let surfaces: Vec<&M> = all
        .iter()
        .filter(|m| {
            let idx = m.idx();
            let end = m.end as i64;
            if eq(m.s(), "ImageFilter.blur")
                && re!(r"\bfilter:\s*(?:\w+\.)?$").is_match(sub(code, 0.max(idx - 100), idx))
                && backdrops.iter().any(|&(start, end)| idx > start && idx < end)
            {
                return false;
            }
            if re!(r"supports-\[$|@supports\b[^{};]*$").is_match(sub(code, 0.max(idx - 300), idx)) {
                return false;
            }
            if eq(m.s(), "backdrop-filter") && !re!(r#"^["'`]?\s*:"#).is_match(sub(code, end, end + 20)) {
                return false;
            }
            if eq(sub(code, idx - 8, idx), "-webkit-") {
                return !re!(r"(?<!-webkit-)backdrop-filter\s*:(?!\s*none\b)[^{}<]*$").is_match(sub(code, 0, idx - 8));
            }
            !re!(r"-webkit-backdrop-filter\s*:(?!\s*none\b)[^{}<]*$").is_match(sub(code, 0, idx))
        })
        .collect();
    if surfaces.len() >= 3 { vec![surfaces[0].idx()] } else { vec![] }
}

fn sparkle_symbol() -> Re {
    let style = "(?:baseline|solid|outline|outlined|fill|filled|bold|duotone|light|thin|line|sharp|round|rounded|twotone)";
    let name = [
        "(?:",
        style,
        r"-)?(?:sparkles?|wand-sparkles|auto-awesome)(?:-\d+)?(?:-",
        style,
        ")?",
    ]
    .concat();
    let source = [
        r"^(?:sparkles?(?:\.[a-z0-9._-]+)?|wand\.and\.(?:stars|sparkles)(?:\.[a-z0-9._-]+)?|[a-z0-9-]+:",
        &name,
        "|i-[a-z0-9-]+-",
        &name,
        "|wand-magic-sparkles)$",
    ]
    .concat();
    Re::new(&s(&source), "")
}

pub fn sparkle_icon(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let symbol = sparkle_symbol();
    let mdi = re!(
        r#"(?<![\w-])mdi-creation(?:-outline)?(?![\w-])|\bmdiCreation(?:Outline)?\b|(?<![\w:-])(name|icon)(?![\w:-])\s*=\s*(?:["']creation(?:-outline)?["']|\{\s*["']creation(?:-outline)?["']\s*\})"#
    );
    let ionicons = re!(
        r#"(?<![\w:-])(\[(?:name|icon)\]|(?:name|icon))(?![\w:-])\s*=\s*(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`|\{[^{}]*\})"#
    );
    let ionicons_import = re!(r#"\bimport\s*\{([^}]*)\}\s*from\s*["']ionicons\/icons["']"#);
    let re = if includes(code, w!("auto_fix_")) {
        re!(
            r"\bauto_awesome(?:_(?:rounded|outlined|sharp))?\b|\bAutoAwesome(?:Outlined|Rounded|Sharp|TwoTone)?(?:Icon)?\b|\bSparkles\b|\bCupertinoIcons\.sparkles\b|\bLucideIcons\.sparkles?\b|\bPhosphorIcons(?:Regular|Bold|Fill|Light|Thin|Duotone)?\.sparkle\b|\bFontAwesomeIcons\.wandMagicSparkles\b|\bSparklesIcon\b|\bSparkle\b|\bSparkleIcon\b|\bSparkles?FillIcon\b|\bSparks(?:Solid)?\b|\bIconSparkles(?:Filled|Outline|Sharp|Rounded|TwoTone|Duotone|Bold|Light|Thin)?\b|\bWandSparkles\b|\bWandSparklesIcon\b|✨|\b(?:Hi(?:Outline|Mini)?|Lu|Tb|Pi|Ph|Bs|Io|Ri|Gi)Sparkles?(?:Fill|Line|Outline|Sharp|Bold|Duotone|Light|Thin)?\b|\bRiSparkling(?:2)?(?:Fill|Line)?\b|\bMd(?:Outline|Round|Sharp|TwoTone)?AutoAwesome\b|\b[Ff]a(?:WandMagic)?Sparkles\b|(?<![\w-])fa-(?:wand-magic-|wand-)?sparkles(?![\w-])|(?<![\w-])mdi-sparkles(?![\w-])|(?<![\w-])ph-sparkle(?![\w-])|(?<![\w-])ri-sparkling(?:-2)?-(?:line|fill)(?![\w-])|\bBsStars\b|(?<![\w-])bi-stars(?![\w-])|\bSparkle(?:\d{2})?(?:Regular|Filled)\b|\bWand2(?:Icon)?\b|\bStarsIcon\b|\bLucideStars\b|\bAutoFix(?:High|Normal|Off)(?:Outlined|Rounded|Sharp|TwoTone)?(?:Icon)?\b|\bMd(?:Outline|Round|Sharp|TwoTone)?AutoFix(?:High|Normal|Off)\b|(?<!\b(?:const|let|var|final)\s+)\bauto_fix_(?:high|normal|off)(?:_(?:rounded|outlined|sharp))?\b(?!\??\s*(?::|=(?!=)))|(?<![\w-])x-(?:heroicon-[a-z]|lucide)-sparkles?(?![\w-])"
        )
    } else {
        re!(
            r"\bauto_awesome(?:_(?:rounded|outlined|sharp))?\b|\bAutoAwesome(?:Outlined|Rounded|Sharp|TwoTone)?(?:Icon)?\b|\bSparkles\b|\bCupertinoIcons\.sparkles\b|\bLucideIcons\.sparkles?\b|\bPhosphorIcons(?:Regular|Bold|Fill|Light|Thin|Duotone)?\.sparkle\b|\bFontAwesomeIcons\.wandMagicSparkles\b|\bSparklesIcon\b|\bSparkle\b|\bSparkleIcon\b|\bSparkles?FillIcon\b|\bSparks(?:Solid)?\b|\bIconSparkles(?:Filled|Outline|Sharp|Rounded|TwoTone|Duotone|Bold|Light|Thin)?\b|\bWandSparkles\b|\bWandSparklesIcon\b|✨|\b(?:Hi(?:Outline|Mini)?|Lu|Tb|Pi|Ph|Bs|Io|Ri|Gi)Sparkles?(?:Fill|Line|Outline|Sharp|Bold|Duotone|Light|Thin)?\b|\bRiSparkling(?:2)?(?:Fill|Line)?\b|\bMd(?:Outline|Round|Sharp|TwoTone)?AutoAwesome\b|\b[Ff]a(?:WandMagic)?Sparkles\b|(?<![\w-])fa-(?:wand-magic-|wand-)?sparkles(?![\w-])|(?<![\w-])mdi-sparkles(?![\w-])|(?<![\w-])ph-sparkle(?![\w-])|(?<![\w-])ri-sparkling(?:-2)?-(?:line|fill)(?![\w-])|\bBsStars\b|(?<![\w-])bi-stars(?![\w-])|\bSparkle(?:\d{2})?(?:Regular|Filled)\b|\bWand2(?:Icon)?\b|\bStarsIcon\b|\bLucideStars\b|\bAutoFix(?:High|Normal|Off)(?:Outlined|Rounded|Sharp|TwoTone)?(?:Icon)?\b|\bMd(?:Outline|Round|Sharp|TwoTone)?AutoFix(?:High|Normal|Off)\b|(?<![\w-])x-(?:heroicon-[a-z]|lucide)-sparkles?(?![\w-])"
        )
    };
    let swift_import = re!(r"^[ \t]*(?:@\w+[ \t]+)*(?:(?:public|package|internal|fileprivate|private)[ \t]+)?import[ \t]+$");
    let mut hits: Vec<i64> = matches(&re, code)
        .filter(|m| {
            !(stack == "swift"
                && eq(m.s(), "Sparkle")
                && re!(r"^[ \t]*(?:;[ \t]*)?(?:\/\/[^\n]*)?(?:\r?\n|$)").is_match(sub(code, m.end as i64, m.end as i64 + 200))
                && swift_import.is_match(sub(code, last_index_of_from(code, w!("\n"), m.idx() - 1) + 1, m.idx())))
        })
        .map(|m| m.idx())
        .collect();
    let sheets = stylesheets(code, stack);
    for m in matches(&re!(r"(?<![\w-])(?:ti-sparkles|lucide-(?:wand-)?sparkles)(?![\w-])"), code) {
        let idx = m.idx();
        if sheets.iter().any(|s| idx >= s.offset && idx < s.offset + s.text.len() as i64) {
            continue;
        }
        hits.push(idx);
    }
    let drawable = re!(
        r"(?<=@drawable\/|\bR\.drawable\.)(?:ic_)?(?:(?:baseline|outline|round|sharp|twotone)_)?auto_(?:awesome|fix_(?:high|normal|off))(?:_\d+)?\b"
    );
    for m in matches(&drawable, code) {
        if !hits.contains(&m.idx()) {
            hits.push(m.idx());
        }
    }
    let lucide_import = re!(
        r#"\bimport\s*\{([^}]*)\}\s*from\s*["'](?:lucide-(?:react|react-native|vue-next|svelte|angular|preact|solid)|@lucide\/[\w-]+)["']"#
    );
    let mut lucide_stars = false;
    for m in matches(&lucide_import, code) {
        let mut offset = index_of(m.s(), w!("{")) + 1;
        for specifier in split(m.g(1).unwrap_or_default(), w!(",")) {
            if let Some(star) = re!(r"^\s*Stars(?:\s+as\s+([\w$]+))?\s*$").exec(&specifier) {
                hits.push(m.idx() + offset + search(&specifier, &re!(r"\S")));
                if star.g(1).is_none() {
                    lucide_stars = true;
                }
            }
            offset += specifier.len() as i64 + 1;
        }
    }
    if lucide_stars {
        for m in matches(&re!(r"<Stars(?![\w.:-])"), code) {
            hits.push(m.idx());
        }
    }
    let mut owners = 0;
    for (is_mdi, pattern) in [(true, &mdi), (false, &ionicons)] {
        for m in matches(pattern, code) {
            let group = m.g(1);
            if !is_mdi {
                let whole = m.s();
                let value = slice_from(whole, index_of(whole, w!("=")) + 1);
                if !exact_ionicon_sparkle_value(&value, starts_with(group.unwrap_or_default(), w!("["))) {
                    continue;
                }
            }
            if if is_mdi { group.is_some_and(|g| eq(g, "name")) } else { true } {
                if !is_mdi {
                    owners += 1;
                    if owners > 100 {
                        continue;
                    }
                }
                let tag_name: Option<S> = if !is_mdi {
                    owner_tag_name(code, m.idx())
                } else {
                    let window = sub(code, 0.max(m.idx() - 2000), m.idx());
                    match_all(window, &re!(r"<([A-Za-z][\w.:-]*)", "g"))
                        .pop()
                        .and_then(|t| t.g(1).map(<[u16]>::to_vec))
                };
                if !re!(r"icon", "i").is_match(tag_name.as_deref().unwrap_or_default()) {
                    continue;
                }
            }
            hits.push(m.idx());
        }
    }
    for m in matches(&ionicons_import, code) {
        let mut offset = index_of(m.s(), w!("{")) + 1;
        for specifier in split(m.g(1).unwrap_or_default(), w!(",")) {
            if re!(r"^\s*sparkles(?:Outline|Sharp)?(?:\s+as\s+[\w$]+)?\s*$").is_match(&specifier) {
                hits.push(m.idx() + offset + search(&specifier, &re!(r"\S")));
            }
            offset += specifier.len() as i64 + 1;
        }
    }

    for literal in string_literals(code, stack, StringLiteralsOpts::default()) {
        if symbol.is_match(&literal.contents) {
            hits.push(literal.start);
        }
    }

    hits.sort();
    hits
}

fn pascal(name: &[u16]) -> S {
    replace_fn(name, &mut re!(r"(?:^|-)([a-z])", "g"), |m| to_upper(m.g(1).unwrap_or_default()))
}

struct ActiveTag {
    start: i64,
    end: i64,
    name: S,
    attributes_start: i64,
}

fn keep_expression(code: &[u16], kept: &mut Vec<(i64, i64)>, open: i64, close: i64) {
    if re!(r"<[A-Za-z]").is_match(sub(code, open, close)) {
        kept.push((open, close));
    }
}

fn fill(marks: &mut [u8], value: u8, start: i64, end: i64) {
    let len = marks.len() as i64;
    let a = start.clamp(0, len) as usize;
    let b = end.clamp(0, len) as usize;
    if a < b {
        marks[a..b].fill(value);
    }
}

pub fn default_lucide(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let len = code.len() as i64;
    let plain_svg = re!(
        r"<(?:svg|g|path|circle|rect|line|polyline|polygon|ellipse|use|image|text|tspan|textPath|symbol|marker|defs|clipPath|mask|pattern)(?=[\s/>])"
    );
    let mut data_lucide: IndexMap<i64, S> = IndexMap::new();
    let mut lucide_svgs: HashSet<i64> = HashSet::new();
    let stock_lucide = re!(r"^(?:zap|rocket|shield|shield-check|trending-up|target|award|layers|cpu)$");
    let mut tag_start_pattern = re!(r"<([A-Za-z][\w:.-]*)(?=[\s/>])", "y");
    let mut seen_tags: HashSet<i64> = HashSet::new();
    let mut attribute_scan: i64 = 0;
    let candidates: Vec<M> = if includes(code, w!("data-lucide")) {
        matches(&re!(r"\bdata-lucide\b"), code).collect()
    } else {
        Vec::new()
    };
    let mut tag_cursor: i64 = 0;
    let mut active_tag: Option<ActiveTag> = None;
    for candidate in &candidates {
        let ci = candidate.idx();
        if active_tag.as_ref().is_none_or(|t| ci < t.start || ci >= t.end) {
            active_tag = None;
            while tag_cursor <= ci {
                let start = index_of_from(code, w!("<"), tag_cursor);
                if start < 0 || start > ci {
                    tag_cursor = ci + 1;
                    break;
                }
                tag_start_pattern.last_index = start as usize;
                let Some(tag) = tag_start_pattern.exec(code) else {
                    tag_cursor = start + 1;
                    continue;
                };
                let end = tag_end(code, start + tag.len() as i64, None);
                attribute_scan += (if end < 0 { len } else { end }) - start;
                if attribute_scan > SCAN_BUDGET {
                    break;
                }
                tag_cursor = if end < 0 { len } else { end + 1 };
                if end >= 0 && ci < end {
                    active_tag = Some(ActiveTag {
                        start,
                        end,
                        name: tag.g(1).unwrap_or_default().to_vec(),
                        attributes_start: start + tag.len() as i64,
                    });
                    break;
                }
            }
        }
        if attribute_scan > SCAN_BUDGET {
            break;
        }
        let Some(active) = active_tag.as_ref() else { continue };
        if seen_tags.contains(&active.start) {
            continue;
        }
        seen_tags.insert(active.start);
        let start = active.start;
        let attrs = sub(code, active.attributes_start, active.end);
        let mut attribute = re!(r#"([^\s=\/>\{\}]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?"#, "g");
        while let Some(attr) = attribute.exec(attrs) {
            let value = attr.g(2).or(attr.g(3)).or(attr.g(4));
            if eq(attr.g(1).unwrap_or_default(), "data-lucide")
                && let Some(value) = value
                && !value.is_empty()
                && stock_lucide.is_match(value)
            {
                data_lucide.insert(start, pascal(value));
                if eq(&to_lower(&active.name), "svg") {
                    lucide_svgs.insert(start);
                }
                break;
            }
        }
    }
    let copied_budget = Budget::new();
    for m in matches(&re!(r"<svg(?=[\s>])"), code) {
        if copied_budget.get() > SCAN_BUDGET {
            break;
        }

        let mut end = jsx_tag_end(code, m.idx() + 1, None);
        if end == -1 {
            end = budgeted_tag_end(code, m.idx() + 4, &copied_budget, None);
        } else {
            copied_budget.add(end - m.idx());
        }
        if end == -1 || copied_budget.get() > SCAN_BUDGET {
            break;
        }

        let tag = sub(code, m.idx(), end);
        let name = re!(r#"\s(?:class|className)\s*=\s*(?:\{\s*)?["'`](?:[^"'`]*\s)?lucide-(zap|rocket|shield|shield-check|trending-up|target|award|layers|cpu)(?=["'`\s])"#).exec(tag);
        if let Some(name) = name
            && !re!(r#"\sstroke-?[wW]idth\s*=\s*\{?\s*["']?(?!2(?:\.0)?\b)\d"#).is_match(tag)
        {
            data_lucide.insert(m.idx(), pascal(name.g(1).unwrap_or_default()));
        }
    }

    let budget = Budget::new();
    let mut blanked: Option<Vec<u8>> = None;
    for m in matches(&plain_svg, code) {
        if budget.get() > SCAN_BUDGET {
            break;
        }
        if lucide_svgs.contains(&m.idx()) {
            continue;
        }
        let mut kept: Vec<(i64, i64)> = Vec::new();
        let mut end = {
            let mut keep = |open: i64, close: i64| keep_expression(code, &mut kept, open, close);
            jsx_tag_end(code, m.idx() + 1, Some(&mut keep))
        };
        budget.add((if end == -1 { len } else { end }) - m.idx());
        if end == -1 {
            kept.clear();
            end = {
                let mut keep = |open: i64, close: i64| keep_expression(code, &mut kept, open, close);
                budgeted_tag_end(code, m.idx() + 1, &budget, Some(&mut keep))
            };
        }
        if end == -1 {
            break;
        }
        let marks = blanked.get_or_insert_with(|| vec![0u8; code.len()]);
        fill(marks, 1, m.idx(), end);
        for &(open, close) in &kept {
            fill(marks, 0, open, close);
        }
    }
    let strokes: S = match &blanked {
        Some(marks) => code
            .iter()
            .zip(marks.iter())
            .map(|(&c, &b)| if b != 0 { u16::from(b' ') } else { c })
            .collect(),
        None => code.to_vec(),
    };
    if re!(r"(?<![\w-])(?:strokeWidth|stroke-width|absoluteStrokeWidth)(?![\w-])").is_match(&strokes) {
        return vec![];
    }
    let iconify = re!(r"^(?:i-lucide-|lucide:)(zap|rocket|shield|shield-check|trending-up|target|award|layers|cpu)$");
    let feature = re!(r"^(?:Lucide)?(Zap|Rocket|Shield|ShieldCheck|TrendingUp|Target|Award|Layers|Cpu)(?:Icon)?$");
    let re = re!(
        r#"\bimport\s+(?:type\s+)?(?:[\w$]+\s*,\s*)?\{([^}]*)\}\s*from\s*["'](?:lucide-(?:react|react-native|vue-next|svelte|angular|preact|solid)|@lucide\/(?:vue|svelte|astro))["']|\b(?:const|let|var)\s+\{([^}]*)\}\s*=\s*require\s*\(\s*["'](?:lucide-(?:react|react-native|vue-next|svelte|angular|preact|solid)|@lucide\/(?:vue|svelte|astro))["']\s*\)"#
    );
    let mut names: IndexSet<S> = IndexSet::new();
    let mut first: i64 = -1;
    for m in matches(&re, code) {
        let list = m.g(1).or(m.g(2)).unwrap_or_default();
        for specifier in split(list, w!(",")) {
            let name = re!(r"^\s*(?:type\s+)?([\w$]+)")
                .exec(&specifier)
                .and_then(|n| n.g(1).map(<[u16]>::to_vec));
            let base = name.and_then(|n| feature.find(&n).and_then(|f| f.g(1).map(<[u16]>::to_vec)));
            if let Some(base) = base {
                names.insert(base);
                if first == -1 || m.idx() < first {
                    first = m.idx();
                }
            }
        }
    }
    for literal in string_literals(code, stack, StringLiteralsOpts::default()) {
        let Some(found) = iconify.find(&literal.contents) else { continue };
        let Some(name) = found.g(1) else { continue };
        names.insert(pascal(name));
        if first == -1 || literal.start < first {
            first = literal.start;
        }
    }
    for (&index, name) in &data_lucide {
        names.insert(name.clone());
        if first == -1 || index < first {
            first = index;
        }
    }
    if names.len() >= 3 { vec![first] } else { vec![] }
}

pub fn emoji_icon(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let value = r"(?:\d[\d,.]*|\\\([^)\n]{1,40}\)|\$\{[^}\n]{1,40}\}|\{[^{}\n]{1,40}\})[-\s]?\p{L}{2,}";
    let emoji = "(\\p{Emoji_Presentation}|\\p{Extended_Pictographic}\u{fe0f})";
    let source = [
        r"(?<!\p{L})",
        emoji,
        r"\s?(?:\p{L}{2,}|",
        value,
        r")|\p{L}{2,}\s?",
        emoji,
        r"|<span\b[^<>]*>\s*",
        emoji,
        r"\s*</span>\s*(?:\p{L}{2,}|",
        value,
        r")|\p{L}\p{L}\s*<span\b[^<>]*>\s*",
        emoji,
        r"\s*</span>",
    ]
    .concat();
    let re = Re::new(&s(&source), "u");
    let sparkles = w!("\u{2728}");
    let mut hits = Vec::new();
    if !re!(r"\p{Emoji_Presentation}|\p{Extended_Pictographic}", "u").is_match(code) {
        return hits;
    }
    for m in matches(&re, code) {
        let first = m.g(1).or(m.g(2)).or(m.g(3)).or(m.g(4));
        if first == Some(sparkles) {
            continue;
        }
        if inside_log_call(code, m.idx(), stack) {
            continue;
        }
        let line_start = last_index_of_from(code, w!("\n"), m.idx()) + 1;
        if re!(r"new Response\s*\(").is_match(sub(code, line_start, m.idx())) {
            continue;
        }
        if m.g(4).is_some()
            && re!(r"Welcome to (?:SvelteKit|Astro|Remix|SolidStart|Solid|Qwik|Analog)$").is_match(sub(code, line_start, m.idx() + 2))
        {
            continue;
        }
        hits.push(m.idx());
    }
    let one = "(?:\\p{Extended_Pictographic}|\\p{Emoji_Presentation})(?:\u{fe0f}|\\p{Emoji_Modifier})*";
    let field_source = [
        r#"(?<![\w$-])(?:["']?icon["']?\s*:\s*|icon\s*=\s*(?:\{\s*)?)(["'`])("#,
        one,
        "(?:\u{200d}",
        one,
        r")*)\1",
    ]
    .concat();
    let field = Re::new(&s(&field_source), "u");
    for m in matches(&field, code) {
        let glyph: S = m.g(2).unwrap_or_default().iter().copied().filter(|&c| c != 0xfe0f).collect();
        if glyph == sparkles {
            continue;
        }
        if inside_log_call(code, m.idx(), stack) {
            continue;
        }
        hits.push(m.idx());
    }
    hits.sort();
    hits
}

pub fn unvirtualized_list(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let mut hits = Vec::new();
    if stack == "js" && re!(r"ScrollView").is_match(code) {
        let budget = Budget::new();
        let code = blank_literals(code, stack, false);
        let code = &code[..];
        for m in matches(&re!(r"(?<![\w.])<(?:Animated\.)?(?:KeyboardAware|BottomSheet)?ScrollView\b"), code) {
            if budget.get() > SCAN_BUDGET {
                break;
            }
            let after = m.end as i64;
            let open_end = budgeted_tag_end(code, after, &budget, None);
            if open_end == -1 {
                continue;
            }
            if self_closing(sub(code, after, open_end)) {
                continue;
            }
            let props = sub(code, m.idx(), open_end + 1);
            if re!(r"\bhorizontal\b(?!\s*=\s*\{\s*(?:false|undefined|null)\s*\})").is_match(props) {
                continue;
            }
            if own_scroll_view_maps(code, open_end + 1, &budget) {
                hits.push(m.idx());
            }
        }
    }
    let mut spent: i64 = 0;
    if stack == "swift" {
        let swift_code = blank_literals(code, stack, false);
        let swift_code = &swift_code[..];
        let mut head = re!(r"\bScrollView\b", "g");
        let mut stop = re!(r"[{\n]", "g");
        let mut body = re!(r"\{\s*(\w+)", "y");
        while let Some(h) = head.exec(swift_code) {
            if spent > SCAN_BUDGET {
                break;
            }
            stop.last_index = head.last_index;
            let Some(s) = stop.exec(swift_code) else { break };
            head.last_index = s.index;
            if !eq(s.s(), "{") {
                continue;
            }
            body.last_index = s.index;
            let Some(b) = body.exec(swift_code) else { continue };
            head.last_index = body.last_index;
            if !eq(b.g(1).unwrap_or_default(), "VStack")
                && re!(r"\.horizontal\b").is_match(sub(swift_code, h.idx(), body.last_index as i64))
            {
                continue;
            }
            let open = s.idx();
            let close = close_of(swift_code, open);
            spent += close - open;
            let lazy_budget = Budget::new();
            let rows = without_lazy_bodies(sub(swift_code, open, close), Some(&lazy_budget));
            spent += lazy_budget.get();
            if spent > SCAN_BUDGET {
                break;
            }
            if re!(r"\bForEach\b").is_match(&rows) {
                hits.push(h.idx());
            }
        }
    }
    if stack == "kotlin" {
        for m in matches(&re!(r"\bColumn\s*\("), code) {
            if spent > SCAN_BUDGET {
                break;
            }
            let head_end = close_of(code, m.end as i64 - 1);
            spent += head_end - m.idx();
            let head = sub(code, m.idx(), head_end);
            if !re!(r"verticalScroll").is_match(head) {
                continue;
            }
            let head_stop = m.idx() + head.len() as i64;
            let body_open = index_of_from(code, w!("{"), head_stop);
            if body_open == -1 || body_open - head_stop > 5 {
                continue;
            }
            let body_end = close_of(code, body_open);
            spent += body_end - body_open;
            let rows = top_level_only(
                &blank_effect_blocks(&blank_literals(sub(code, body_open, body_end), stack, false)),
                Some('('),
            );
            if re!(r"\.(?:forEach|fastForEach)(?:Indexed)?\b|\bfor(?:\s|\()|(?<![.\w])repeat\s*\{").is_match(&rows) {
                hits.push(m.idx());
            }
        }
    }
    if stack == "dart" {
        let dart_scrollers = re!(
            r"\bCustomScrollView\s*\(|\bSingleChildScrollView\s*\(|\bListView\s*\(|\bGridView(?:\.(?:count|extent))?\s*\(",
            "g"
        );
        for m in matches(&dart_scrollers, code) {
            if spent > SCAN_BUDGET {
                break;
            }
            let open = m.end as i64 - 1;
            let close = close_of(code, open);
            spent += close - open;
            let mut body = slice(code, open, close);
            if has_horizontal_arg(&body) {
                continue;
            }
            let inners: Vec<M> = matches(&dart_scrollers, &body).collect();
            for inner in inners.iter().rev() {
                let inner_open = inner.end as i64 - 1;
                let inner_end = close_of(&body, inner_open);
                spent += inner_end - inner.idx();
                if spent > SCAN_BUDGET {
                    break;
                }
                if has_horizontal_arg(sub(&body, inner_open, inner_end)) {
                    let blank: S = sub(&body, inner.idx(), inner_end)
                        .iter()
                        .map(|&c| if c == u16::from(b'\n') { c } else { u16::from(b' ') })
                        .collect();
                    body = cat(&[sub(&body, 0, inner.idx()), &blank, sub_from(&body, inner_end)]);
                }
            }
            if starts_with(m.s(), w!("CustomScrollView")) {
                if eager_custom_scroll_sliver(&body) {
                    hits.push(m.idx());
                }
                continue;
            }
            if (re!(r"children:").is_match(&body) && eager_dart_children(&body)) || shrink_wrap_dart_builder(&body) {
                hits.push(m.idx());
            }
        }
    }
    hits
}

fn dyn_rank(name: &[u16]) -> i64 {
    let names = [
        "xSmall",
        "small",
        "medium",
        "large",
        "xLarge",
        "xxLarge",
        "xxxLarge",
        "accessibility1",
        "accessibility2",
        "accessibility3",
        "accessibility4",
        "accessibility5",
    ];
    names.iter().position(|n| eq(name, n)).map_or(-1, |p| p as i64)
}

fn dyn_size() -> Re {
    re!(r"^(?:DynamicTypeSize\s*\.\s*|\.)(xSmall|small|medium|large|xLarge|xxLarge|xxxLarge|accessibility[1-5])\b$")
}

fn missing_stack_regex() -> ! {
    throw("Cannot read properties of undefined (reading 'source')")
}

pub fn fixed_text_size(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    if stack == "css" || stack == "web" {
        return matches(&re!(r"(?:-webkit-)?text-size-adjust\s*:\s*none\b", "gi"), code)
            .map(|m| m.idx())
            .collect();
    }
    if stack == "swift" {
        if mac_only_swift(code) {
            return vec![];
        }
        let scaled: HashSet<S> = matches(
            &re!(
                r"@ScaledMetric(?:\([^)]*\))?\s+(?:(?:private|fileprivate|internal|public)\s+)?(?:var|let)\s+(\w+)",
                "g"
            ),
            code,
        )
        .map(|m| m.g(1).unwrap_or_default().to_vec())
        .collect();
        let mut hits: Vec<i64> = matches(
            &re!(r#"\.system\(\s*size:|\.custom\(\s*(?:"[^"]*"|[\w.]+)\s*,\s*(?:size:\s*(?:\d[\d.]*|[A-Za-z_][\w.]*)\s*\)|fixedSize:)"#),
            code,
        )
        .filter(|m| {
            let size = re!(r"size:\s*([A-Za-z_][\w.]*)\s*\)$").exec(m.s());
            match size {
                None => true,
                Some(size) => {
                    let parts = split(size.g(1).unwrap_or_default(), w!("."));
                    !parts.last().is_some_and(|last| scaled.contains(last))
                }
            }
        })
        .map(|m| m.idx())
        .collect();
        let adjusts_off = re!(r"adjustsFontForContentSizeCategory\s*=\s*false").is_match(code);
        if !re!(r"UIFontMetrics").is_match(code) && (adjusts_off || !re!(r"adjustsFontForContentSizeCategory").is_match(code)) {
            for m in matches(
                &re!(
                    r"(?:UIFont|(?<![\w)\]]))\.(?:systemFont|boldSystemFont|italicSystemFont|monospacedSystemFont|monospacedDigitSystemFont)\(\s*ofSize:|UIFont\(\s*name:"
                ),
                code,
            ) {
                hits.push(m.idx());
            }
        }
        let large = dyn_rank(w!("large"));
        let mut previews: Vec<(i64, i64)> = Vec::new();
        let mut preview = re!(r"#Preview\b[^{\n]{0,200}\{|:\s*PreviewProvider\b[^{\n]{0,200}\{", "g");
        while let Some(p) = preview.exec(code) {
            let end = close_of(code, p.end as i64 - 1);
            previews.push((p.idx(), end));
            preview.last_index = end as usize;
        }
        let in_preview = |i: i64| previews.iter().any(|&(a, b)| i > a && i < b);
        for m in matches(&re!(r"\.dynamicTypeSize\s*\(([^()\n]{0,200})\)"), code) {
            if in_preview(m.idx()) {
                continue;
            }
            let args = trim(m.g(1).unwrap_or_default());
            let Some(range_op) = re!(r"\.\.\.|\.\.<").exec(args) else {
                if dyn_size().is_match(args) {
                    hits.push(m.idx());
                }
                continue;
            };
            let after = trim(sub_from(args, range_op.idx() + range_op.len() as i64));
            let Some(upper) = dyn_size().exec(after) else { continue };
            let rank = dyn_rank(upper.g(1).unwrap_or_default());
            let effective = if eq(range_op.s(), "..<") { rank - 1 } else { rank };
            if effective <= large {
                hits.push(m.idx());
            }
        }
        for m in matches(
            &re!(
                r"\.environment\s*\(\s*\\\.sizeCategory\s*,\s*(?:ContentSizeCategory\s*\.\s*|\.)(?:extraSmall|small|medium|large|extraLarge|extraExtraLarge|extraExtraExtraLarge|accessibilityMedium|accessibilityLarge|accessibilityExtraLarge|accessibilityExtraExtraLarge|accessibilityExtraExtraExtraLarge)\s*\)|\.environment\s*\(\s*\\\.dynamicTypeSize\s*,\s*(?:DynamicTypeSize\s*\.\s*|\.)(?:xSmall|small|medium|large|xLarge|xxLarge|xxxLarge|accessibility[1-5])\s*\)"
            ),
            code,
        ) {
            if !in_preview(m.idx()) {
                hits.push(m.idx());
            }
        }
        return hits;
    }
    let re = match stack {
        "js" => re!(
            r#"(?<![\w$-])(["']?)allowFontScaling\1\s*[=:]\s*\{?\s*false|(?<![\w$-])(["']?)maxFontSizeMultiplier\2\s*[=:]\s*\{?\s*1(?:\.0+)?(?![\d.])|(?:-webkit-)?text-size-adjust\s*:\s*none\b|(?<![\w$-])["']?(?:WebkitTextSizeAdjust|textSizeAdjust|-webkit-text-size-adjust|text-size-adjust)["']?\s*:\s*["'`]none["'`]"#,
            "i"
        ),
        "dart" => re!(
            r"textScaleFactor:\s*1(?:\.0+)?(?![\d.])|MediaQuery\.withNoTextScaling\s*\(|TextScaler\.noScaling|textScaler:\s*(?:const\s+)?TextScaler\.linear\(\s*1(?:\.0+)?\s*\)"
        ),
        "xml" => re!(r#"android:textSize(?:=["']|["'][^<>]{0,200}>\s*)\d+(?:\.\d+)?(?:dp|px|dip|pt|mm|in)\s*["'<]"#),
        "kotlin" => re!(
            r"\bfontScale(?<!@\w*Preview\s*\([^()]{0,300}fontScale)\s*=\s*1(?:\.0+)?[fF]\b|(?:\.|(?<![\w.]))dp\s*\.\s*toSp\s*\(|(?:\.|(?<![\w.]))setTextSize\s*\(\s*(?:TypedValue\s*\.\s*)?COMPLEX_UNIT_(?:DIP|PX|PT|MM|IN)\b"
        ),
        _ => missing_stack_regex(),
    };
    let blanked_source;
    let source: &[u16] = if stack == "kotlin" {
        blanked_source = blank_literals(code, stack, false);
        &blanked_source
    } else {
        code
    };
    let mut hits: Vec<i64> = matches(&re, source).map(|m| m.idx()).collect();
    if stack == "js" {
        for i in font_size_divided_by_scale(code, stack) {
            hits.push(i);
        }
    }
    if stack == "kotlin" {
        let scale_division = re!(r"\/(?![\/*=])\s*\(*\s*(?:[\w$]+(?:\(\))?\s*\??\.\s*)*fontScale(?![\w$])");
        let cleaned = blank_literals(&blank_comments(code, stack, None), stack, false);
        for m in matches(&scale_division, &cleaned) {
            hits.push(m.idx());
        }
        let previews: Vec<(i64, i64)> = matches(&re!(r"@\w*Preview\s*\("), source)
            .map(|m| (m.idx(), close_of(source, m.end as i64 - 1)))
            .collect();
        let mut spent: i64 = 0;
        for m in matches(&re!(r"\bDensity\s*\("), source) {
            let open = m.end as i64 - 1;
            let close = close_of(source, open);
            spent += close - open;
            if spent > SCAN_BUDGET || previews.iter().any(|&(a, b)| m.idx() > a && m.idx() < b) {
                continue;
            }
            let args = expression_items(source, open + 1, close - 1, None);
            if args.len() == 2 && re!(r"^\s*1(?:\.0+)?[fF]\s*$").is_match(&args[1]) {
                hits.push(m.idx());
            }
        }
    }
    if stack == "dart" {
        let dart_source = blank_literals(code, stack, false);
        let dart_source = &dart_source[..];
        let mut spent: i64 = 0;
        for m in matches(&re!(r"(?:MediaQuery\.withClampedTextScaling|\.clamp)\s*\("), dart_source) {
            if spent > SCAN_BUDGET {
                break;
            }
            let open = m.end as i64 - 1;
            let close = close_of(dart_source, open);
            spent += close - open;
            let args = sub(dart_source, open + 1, close);
            if re!(r"\bmaxScaleFactor\s*:\s*1(?:\.0+)?(?![\d.])").is_match(args) {
                hits.push(m.idx());
            }
        }
    }
    hits
}

fn empty_body(code: &[u16], open: i64) -> bool {
    re!(r"^\s*$").is_match(sub(code, open + 1, close_of(code, open) - 1))
}

fn skip_type_space(dart_code: &[u16], mut index: i64) -> i64 {
    while re!(r"\s").is_match(&ch(dart_code, index).map(|c| vec![c]).unwrap_or_default()) {
        index += 1;
    }
    index
}

pub fn back_gesture(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let re = match stack {
        "swift" => re!(
            r"interactivePopGestureRecognizer[?!]?\.isEnabled\s*=\s*false\b|\.navigationBarBackButtonHidden\(\s*(?:true)?\s*\)|(?:\bnavigationItem\s*\.\s*|(?<![\w.]))(?:hidesBackButton\s*=\s*true\b|setHidesBackButton\(\s*true\s*,)"
        ),
        "js" => re!(
            r#"(?:(["'])(?:gestureEnabled|headerBackVisible)\1|\b(?:gestureEnabled|headerBackVisible))\s*[:=]\s*\{?\s*false\b|(?:(["'])swipeBackEnabled\2|\bswipeBackEnabled)\s*:\s*false\b|\bBackHandler\s*\.\s*addEventListener\s*\(\s*(["'])hardwareBackPress\3\s*,\s*(?:\(\s*\)\s*=>\s*(?:true|\{\s*return[ \t]+true\s*;?\s*\})|function(?:\s+[A-Za-z_$][\w$]*)?\s*\(\s*\)\s*\{\s*return[ \t]+true\s*;?\s*\})\s*,?\s*\)|(?:(["'])headerLeft\4|\bheaderLeft)\s*:\s*\(\s*\)\s*=>\s*null\b(?!\s*(?:\|\||\?\?))"#
        ),
        "kotlin" => re!(r"override\s+fun\s+onBackPressed\s*\("),
        "dart" => re!(r"\bWillPopScope\s*\("),
        "xml" => re!(r#"android:enableOnBackInvokedCallback="false""#),
        "web" => re!(r#"(?:(["'])swipeBackEnabled\1|\bswipeBackEnabled)\s*:\s*false\b"#),
        _ => missing_stack_regex(),
    };
    let mut hits: Vec<i64> = matches(&re, code).map(|m| m.idx()).collect();
    if stack == "kotlin" {
        let mut key_handler = re!(
            r"\boverride\s+fun\s+onKey(?:Down|Up)\s*\([^(){}]*\)\s*:\s*Boolean\s*(?:=[^{}=;\n]*)?\{",
            "g"
        );
        while let Some(m) = key_handler.exec(code) {
            let end = close_of(code, m.end as i64 - 1);
            if re!(r"\bKEYCODE_BACK\b").is_match(sub(code, m.idx(), end)) {
                hits.push(m.idx());
            }
            key_handler.last_index = key_handler.last_index.max(end as usize);
        }
        let mut empty = re!(
            r"\bBackHandler\s*(\([^(){}]*\))?\s*\{|\bfun\s+handleOnBackPressed\s*\(\s*\)\s*(?::\s*Unit\s*)?\{|\baddCallback\s*\([^(){}]*\)\s*\{|\baddCallback\s*\{",
            "g"
        );
        while let Some(m) = empty.exec(code) {
            let open = m.end as i64 - 1;
            if empty_body(code, open) && !re!(r"\benabled\s*=\s*false\b").is_match(m.g(1).unwrap_or_default()) {
                hits.push(m.idx());
            }
        }
        hits.sort();
    }
    if stack == "js" {
        let mut cap_back = re!(
            r#"\b(?:App|CapacitorApp)\s*\.\s*addListener\s*\(\s*(["'])backButton\1\s*,\s*(?:async\s*)?(?:function\s*\w*\s*\([^()]*\)|\([^()]*\)\s*=>|\w+\s*=>)\s*\{"#,
            "g"
        );
        while let Some(m) = cap_back.exec(code) {
            let open = m.end as i64 - 1;
            if empty_body(code, open) {
                hits.push(m.idx());
            }
        }
        hits.sort();
    }
    if stack == "dart" {
        let dart_code = mask_strings(code, "dart");
        let dart_code = &dart_code[..];
        let len = dart_code.len() as i64;
        let mut pop_scope = re!(r"\bPopScope\b", "g");
        while let Some(m) = pop_scope.exec(dart_code) {
            let mut open = skip_type_space(dart_code, pop_scope.last_index as i64);
            if is(dart_code, open, '<') {
                let mut depth = 1;
                open += 1;
                while open < len {
                    if is(dart_code, open, '<') {
                        depth += 1;
                    } else if is(dart_code, open, '>') {
                        depth -= 1;
                        if depth == 0 {
                            open += 1;
                            break;
                        }
                    }
                    open += 1;
                }
                if depth != 0 {
                    continue;
                }
                open = skip_type_space(dart_code, open);
            }
            if !is(dart_code, open, '(') {
                continue;
            }
            pop_scope.last_index = (open + 1) as usize;
            let args: Vec<S> = expression_items(dart_code, open + 1, close_of(dart_code, open) - 1, None)
                .iter()
                .map(|a| trim(a).to_vec())
                .collect();
            let can_pop_false = args.iter().any(|a| re!(r"^canPop\s*:\s*false$").is_match(a));
            let has_callback = args.iter().any(|a| {
                let Some(m) = re!(r"^onPopInvoked(?:WithResult)?\s*:\s*([\s\S]*)$").exec(a) else {
                    return false;
                };
                let body = trim(m.g(1).unwrap_or_default());
                let block = re!(r"^(?:\([^)]*\)|\w+)?\s*(?:=>\s*)?\{([\s\S]*)\}$").exec(body);
                match block {
                    None => true,
                    Some(block) => !re!(r"^\s*$").is_match(block.g(1).unwrap_or_default()),
                }
            });
            if can_pop_false && !has_callback {
                hits.push(m.idx());
            }
        }
        hits.sort();
    }
    if stack == "js" || stack == "web" {
        let attribute = re!(
            r#"(?<![\w-])(?:swipeGesture\s*=\s*\{\s*false\s*\}|\[swipeGesture\]\s*=\s*["']\s*false\s*["']|(?::|v-bind:)?swipe-gesture\s*=\s*["']\s*false\s*["'])"#
        );
        for m in matches(&attribute, code) {
            let owner = owner_tag_name(code, m.idx());
            if re!(r"^(?:ion-router-outlet|ion-nav|IonRouterOutlet|IonNav)$").is_match(owner.as_deref().unwrap_or_default()) {
                hits.push(m.idx());
            }
        }
        let ionic: Vec<S> = matches(
            &re!(r"(?<![\w$])([A-Za-z_$][\w$]*)\s*[!?]?\s*(?::\s*|=\s*inject\s*\(\s*)(?:IonRouterOutlet|IonNav)\b"),
            code,
        )
        .map(|m| m.g(1).unwrap_or_default().to_vec())
        .collect();
        if !ionic.is_empty() {
            let executable = blank_literals(code, "js", false);
            let unique: IndexSet<S> = ionic.into_iter().collect();
            let escaped: Vec<S> = unique.iter().map(|n| replace_all_str(n, w!("$"), w!(r"\$"))).collect();
            let names = join(&escaped, w!("|"));
            let source = cat(&[
                w!(r"(?<![\w$.])(?:this\s*\.\s*)?(?:"),
                &names,
                w!(r")\s*\??\.\s*(swipeGesture\s*=(?!=)\s*false)\s*(?=[;,})\n]|$)"),
            ]);
            let assign = Re::new(&source, "");
            for m in matches(&assign, &executable) {
                hits.push(m.idx() + index_of(m.s(), m.g(1).unwrap_or_default()));
            }
        }
        hits.sort();
    }
    hits
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(id: &str, stack: &str, file: &str, code: &str) -> Vec<i64> {
        let code = s(code);
        let file = s(file);
        let ctx = Ctx {
            code: &code,
            stack,
            file: &file,
        };
        match id {
            "nested-cards" => nested_cards(&ctx),
            "glass-everywhere" => glass_everywhere(&ctx),
            "sparkle-icon" => sparkle_icon(&ctx),
            "default-lucide" => default_lucide(&ctx),
            "emoji-icon" => emoji_icon(&ctx),
            "unvirtualized-list" => unvirtualized_list(&ctx),
            "fixed-text-size" => fixed_text_size(&ctx),
            "back-gesture" => back_gesture(&ctx),
            _ => unreachable!(),
        }
    }

    #[test]
    fn matches_js() {
        let cases: &[(&str, &str, &str, &str, &[i64])] = &[
            (
                "nested-cards",
                "js",
                "a.tsx",
                "<Card className=\"p-4\"><Card>inner</Card></Card>",
                &[0],
            ),
            (
                "nested-cards",
                "js",
                "a.tsx",
                "<div className=\"rounded-lg border shadow\"><ion-card>x</ion-card></div>",
                &[0],
            ),
            (
                "nested-cards",
                "js",
                "a.tsx",
                "<Card />\n<Card>\u{e9} \u{1f680} <p>\u{130} K</p></Card>",
                &[],
            ),
            (
                "nested-cards",
                "web",
                "a.vue",
                "<v-card><v-card-text><v-card>\u{130}</v-card></v-card-text></v-card>",
                &[0],
            ),
            (
                "nested-cards",
                "xml",
                "a.xml",
                "<com.google.android.material.card.MaterialCardView a=\"b\">\n<androidx.cardview.widget.CardView/>\n<CardView>x</CardView></com.google.android.material.card.MaterialCardView>",
                &[0],
            ),
            (
                "nested-cards",
                "swift",
                "a.swift",
                "GroupBox(\"Plan \u{1f680}\") { GroupBox { Text(\"\u{130}\") } }\nGroupBox(content: { GroupBox {} }, label: {})\nGroupBox(\"x\")",
                &[0, 47],
            ),
            (
                "nested-cards",
                "kotlin",
                "a.kt",
                "Card(onClick = {}) { Text(\"K\") ; ElevatedCard { } }\nOutlinedCard { }",
                &[0],
            ),
            (
                "nested-cards",
                "dart",
                "a.dart",
                "Card.filled(child: Card(child: Text('\u{1f600}')))",
                &[0],
            ),
            (
                "glass-everywhere",
                "js",
                "a.tsx",
                "<div className=\"backdrop-blur-md\"/><div className=\"backdrop-blur\"/><div style={{backdropFilter: \"blur(4px)\"}}/> \u{1f680}",
                &[16],
            ),
            (
                "glass-everywhere",
                "css",
                "a.css",
                ".a{-webkit-backdrop-filter: blur(2px); backdrop-filter: blur(2px)}\n.b{backdrop-filter: blur(1px)}\n.c{backdrop-filter:blur(3px)} .d{transition: backdrop-filter 1s}\n@supports (backdrop-filter: blur(1px)) {}",
                &[11],
            ),
            (
                "glass-everywhere",
                "swift",
                "a.swift",
                ".background(.ultraThinMaterial)\nlet s = \"Material.thin \u{130}\"\n.background(Material.thick)\nUIBlurEffect(style: .dark)\nlet t = \".thinMaterial\"",
                &[12],
            ),
            (
                "glass-everywhere",
                "dart",
                "a.dart",
                "BackdropFilter(filter: ImageFilter.blur(sigmaX: 1))\nBackdropFilter(filter: ui.ImageFilter.blur())\nImageFilter.blur()\nImageFilter.blur() \u{1f600}",
                &[0],
            ),
            (
                "sparkle-icon",
                "js",
                "a.tsx",
                "import { Sparkles, Stars as S2, Stars } from \"lucide-react\";\n<Stars /> <Sparkles/> \"\u{2728} new\" <ion-icon name=\"sparkles-outline\"></ion-icon> <v-icon name=\"creation\"/> <input name=\"creation\"/> 'mdi-creation' \"ph:sparkle-fill\" \"i-heroicons-sparkles-20-solid\" 'sparkles.rectangle.stack'",
                &[9, 19, 32, 61, 72, 84, 101, 145, 189, 203, 221, 253],
            ),
            (
                "sparkle-icon",
                "swift",
                "a.swift",
                "import Sparkle\n@testable import Sparkle // note\nImage(systemName: \"wand.and.stars\")\nlet x = Sparkle()\n\u{130} K \u{1f680}",
                &[66, 92],
            ),
            (
                "sparkle-icon",
                "web",
                "a.html",
                "<style>.ti-sparkles::before{}</style><i class=\"ti ti-sparkles\"></i><svg class=\"lucide lucide-wand-sparkles\"></svg>",
                &[50, 86],
            ),
            (
                "sparkle-icon",
                "kotlin",
                "a.kt",
                "painterResource(R.drawable.ic_auto_awesome_24)\nIcons.Filled.AutoAwesome\nval auto_fix_high = 1\nauto_fix_high",
                &[27, 60, 94],
            ),
            (
                "sparkle-icon",
                "js",
                "a.ts",
                "import { sparkles, sparklesOutline as so, star } from 'ionicons/icons';\n<IonIcon icon={sparkles} />\n<ion-icon [name]=\"'sparkles'\"></ion-icon>",
                &[9, 19, 81, 110],
            ),
            (
                "default-lucide",
                "js",
                "a.tsx",
                "import { Zap, Rocket, ShieldCheck } from \"lucide-react\";\n<Zap/>",
                &[0],
            ),
            (
                "default-lucide",
                "js",
                "a.tsx",
                "import { Zap, Rocket, ShieldCheck } from \"lucide-react\";\n<Zap strokeWidth={1.5}/>",
                &[],
            ),
            (
                "default-lucide",
                "js",
                "a.tsx",
                "import { Zap, Rocket, ShieldCheck } from \"lucide-react\";\n<svg stroke-width=\"2\"><path d=\"M0\"/></svg>",
                &[0],
            ),
            (
                "default-lucide",
                "web",
                "a.html",
                "<i data-lucide=\"zap\"></i><svg data-lucide=\"rocket\" x=\"\u{130}\"></svg><span data-lucide='cpu'>\u{1f680}</span>",
                &[0],
            ),
            (
                "default-lucide",
                "web",
                "a.html",
                "<svg class=\"lucide lucide-zap\" stroke-width=\"2\"></svg><svg class=\"lucide lucide-target\"></svg>\"i-lucide-award\" 'lucide:layers'",
                &[0],
            ),
            (
                "default-lucide",
                "js",
                "a.js",
                "const { Target, LucideAward, CpuIcon } = require(\"lucide-react\");",
                &[0],
            ),
            (
                "emoji-icon",
                "js",
                "a.tsx",
                "<p>\u{1f680} Fast deploys</p><p>Video \u{1f4fa}</p><p>\u{1f525} 0-day streak</p><span>\u{1f680}</span> Fast <b>\u{2728} New</b>",
                &[3, 25, 40, 59],
            ),
            (
                "emoji-icon",
                "js",
                "a.tsx",
                "const f = [{ icon: \"\u{1f680}\", title: \"Fast\" }, { emoji: \"\u{1f389}\" }, { icon: '\u{2764}\u{fe0f}' }, { icon: \"\u{2728}\" }, { icon: \"\u{1f44d}\u{1f3fd}\" }]\nconsole.log(\"\u{1f680} Started\")",
                &[13, 61, 92],
            ),
            (
                "emoji-icon",
                "swift",
                "a.swift",
                "Text(\"\u{1f525} \\(streak)-day streak\")\nText(\"\u{130}stanbul \u{1f1f9}\u{1f1f7}\")\nprint(\"\u{1f680} launch\")",
                &[6, 38],
            ),
            (
                "emoji-icon",
                "web",
                "a.html",
                "<h1>Welcome to SvelteKit <span>\u{1f44b}</span></h1><p>ab <span class=\"e\">\u{1f389}</span></p>",
                &[48],
            ),
            (
                "unvirtualized-list",
                "js",
                "a.tsx",
                "<ScrollView>{items.map((i) => <Row key={i}/>)}</ScrollView>\n<ScrollView horizontal>{items.map(i => <Row/>)}</ScrollView>\n<KeyboardAwareScrollView>{a.map(x => <X/>)}</KeyboardAwareScrollView> \u{1f680}",
                &[0, 121],
            ),
            (
                "unvirtualized-list",
                "swift",
                "a.swift",
                "ScrollView {\n  Text(\"\u{130}\")\n  ForEach(items) { Row($0) }\n}\nScrollView(.horizontal) { HStack { ForEach(a) { X($0) } } }\nScrollView { LazyVStack { ForEach(a) { X($0) } } }",
                &[0],
            ),
            (
                "unvirtualized-list",
                "kotlin",
                "a.kt",
                "Column(Modifier.verticalScroll(s)) {\n  items.forEach { Row(it) }\n}\nColumn(Modifier.verticalScroll(s)) { Button(onClick = { for (i in a) {} }) {} }\nColumn(Modifier.verticalScroll(s)) { repeat(3) { Text(\"K\") } }",
                &[0, 147],
            ),
            (
                "unvirtualized-list",
                "dart",
                "a.dart",
                "ListView(children: items.map((i) => Row()).toList())\nSingleChildScrollView(child: Column(children: [for (final i in items) Row()]))\nListView(scrollDirection: Axis.horizontal, children: [])\nCustomScrollView(slivers: [SliverList(delegate: SliverChildListDelegate([for (var i in a) X()]))])",
                &[0, 53, 189],
            ),
            (
                "fixed-text-size",
                "css",
                "a.css",
                "html { -webkit-text-size-adjust: none; TEXT-SIZE-ADJUST: None }",
                &[7, 39],
            ),
            (
                "fixed-text-size",
                "swift",
                "a.swift",
                "@ScaledMetric var titleSize = 17\n.font(.system(size: 14))\n.font(.custom(\"A\", size: titleSize))\n.font(.custom(\"A\", size: Theme.body))\nUIFont.systemFont(ofSize: 12)\n.dynamicTypeSize(.large)\n.dynamicTypeSize(...DynamicTypeSize.xxLarge)\n.dynamicTypeSize(.small..<.xLarge)\n#Preview { V().dynamicTypeSize(.small) }\n.environment(\\.sizeCategory, .large)\n// \u{130} \u{1f680}",
                &[39, 101, 133, 163, 233, 309],
            ),
            (
                "fixed-text-size",
                "js",
                "a.tsx",
                "<Text allowFontScaling={false}>\u{130}</Text>\n<Text maxFontSizeMultiplier={1}/>\nconst s = { \"fontSize\": 14 / PixelRatio.getFontScale(), textSizeAdjust: 'none' }",
                &[6, 46, 130, 86],
            ),
            (
                "fixed-text-size",
                "kotlin",
                "a.kt",
                "val d = Density(density, 1f)\nval e = Density(1F)\n@Preview(fontScale = 1f)\nfun P() {}\nCompositionLocalProvider(LocalDensity provides Density(2f, 1.0f)) {}\n(14 / LocalDensity.current.fontScale).sp\nsetTextSize(TypedValue.COMPLEX_UNIT_DIP, 14f)\nval s = \"fontScale = 1f\"",
                &[195, 158, 8, 132],
            ),
            (
                "fixed-text-size",
                "dart",
                "a.dart",
                "MediaQuery.withClampedTextScaling(maxScaleFactor: 1.0, child: x)\ntextScaler: TextScaler.linear(1)\nscaler.clamp(maxScaleFactor: 1.5)\nTextScaler.noScaling",
                &[65, 132, 0],
            ),
            (
                "fixed-text-size",
                "xml",
                "a.xml",
                "<TextView android:textSize=\"14dp\"/>\n<item name=\"android:textSize\">12px</item>\n<TextView android:textSize=\"14sp\"/>",
                &[10, 48],
            ),
            (
                "back-gesture",
                "swift",
                "a.swift",
                "navigationController?.interactivePopGestureRecognizer?.isEnabled = false\n.navigationBarBackButtonHidden()\nnavigationItem.hidesBackButton = true\n// \u{130} \u{1f680}",
                &[22, 73, 106],
            ),
            (
                "back-gesture",
                "js",
                "a.tsx",
                "options={{ gestureEnabled: false, headerLeft: () => null }}\nBackHandler.addEventListener('hardwareBackPress', () => true)\nApp.addListener('backButton', () => {})\nApp.addListener(\"backButton\", (e) => { go() })\n<IonRouterOutlet swipeGesture={false}/>\n<Foo swipeGesture={false}/>\nclass A { constructor(private routerOutlet: IonRouterOutlet) { this.routerOutlet.swipeGesture = false; } }",
                &[11, 34, 60, 122, 226, 358],
            ),
            (
                "back-gesture",
                "kotlin",
                "a.kt",
                "override fun onBackPressed() {}\noverride fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {\n if (keyCode == KeyEvent.KEYCODE_BACK) return true\n return false }\nBackHandler {}\nBackHandler(enabled = false) {}\nobject : OnBackPressedCallback(true) { override fun handleOnBackPressed() { } }",
                &[0, 32, 165, 260],
            ),
            (
                "back-gesture",
                "dart",
                "a.dart",
                "WillPopScope(onWillPop: f)\nPopScope(canPop: false, child: x)\nPopScope<Object?>(canPop: false, onPopInvokedWithResult: (didPop, r) {}, child: x)\nPopScope(canPop: false, onPopInvoked: (d) { save(); }, child: x)\nText('\u{130} \u{1f680}')",
                &[0, 27, 61],
            ),
            (
                "back-gesture",
                "web",
                "a.vue",
                "<ion-router-outlet :swipe-gesture=\"false\"></ion-router-outlet>\nIonicVue, { swipeBackEnabled: false }",
                &[19, 75],
            ),
            (
                "back-gesture",
                "xml",
                "a.xml",
                "<application android:enableOnBackInvokedCallback=\"false\"/>",
                &[13],
            ),
        ];
        for (id, stack, file, code, want) in cases {
            assert_eq!(run(id, stack, file, code), want.to_vec(), "{id} {stack} {code:?}");
        }
    }

    #[test]
    fn emoji_icon_skips_long_letter_runs_without_emoji() {
        let code = format!("<p data-hash=\"{}\">x</p>\n", "a".repeat(200_000));
        assert_eq!(run("emoji-icon", "web", "index.html", &code), Vec::<i64>::new());
    }

    #[test]
    fn sparkle_icon_on_long_blank_runs() {
        let code = format!("const a = \"Oops\";\n{}", " ".repeat(200_000));
        assert_eq!(run("sparkle-icon", "js", "a.ts", &code), Vec::<i64>::new());
    }
}
