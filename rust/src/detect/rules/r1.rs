use std::collections::{HashMap, HashSet};

use super::Ctx;
use crate::detect::helpers::*;
use crate::js::*;
use crate::re;

fn len(text: &[u16]) -> i64 {
    text.len() as i64
}

fn ws(text: &[u16], i: i64) -> bool {
    ch(text, i).is_some_and(is_space)
}

fn icon_stem(file: &[u16]) -> bool {
    let stem = replace(&path::basename(file), &mut re!(r"\.[^.]+$"), w!(""));
    let spaced = replace(&stem, &mut re!(r"([a-z\d])([A-Z])", "g"), w!("$1 $2"));
    let spaced = replace(&spaced, &mut re!(r"([A-Z]+)([A-Z][a-z])", "g"), w!("$1 $2"));
    let last_word = split_re(&spaced, &re!(r"[^A-Za-z\d]+")).into_iter().rfind(|p| !p.is_empty());
    re!(r"^(?:icons?|logos?|brands?)$", "i").is_match(&last_word.unwrap_or_default())
}

pub fn slop_gradient(ctx: &Ctx) -> Vec<i64> {
    let (code, stack, file) = (ctx.code, ctx.stack, ctx.file);
    if icon_stem(file) {
        return vec![];
    }
    let mut hits = Vec::new();
    let mut spent: i64 = 0;
    for m in matches(
        &re!(
            r"(?<!<\/)(?:LinearGradient|linearGradient|RadialGradient|radialGradient|SweepGradient|AngularGradient|angularGradient|ConicGradient|conicGradient|EllipticalGradient|ellipticalGradient|MeshGradient|Brush\.(?:linear|radial|horizontal|vertical|sweep)Gradient|linear-gradient|radial-gradient|conic-gradient|GradientDrawable|CAGradientLayer|<gradient\b)"
        ),
        code,
    ) {
        let line_start = last_index_of_from(code, w!("\n"), m.idx()) + 1;
        if re!(r"^\s*(?:import|export\s+\{|from)\b").is_match(sub(code, line_start, m.idx())) {
            continue;
        }
        {
            let start = last_index_of_from(code, w!(";"), m.idx() - 1)
                .max(last_index_of_from(code, w!("{"), m.idx() - 1))
                .max(last_index_of_from(code, w!("}"), m.idx() - 1));
            let before = sub(code, start + 1, m.idx());
            if re!(r"\s*--[\w-]+\s*:").is_match(before) {
                continue;
            }
        }
        let stops = gradient_scope(code, m.idx(), m.s());
        spent += len(&stops);
        if spent > SCAN_BUDGET {
            break;
        }
        let colors = [
            hex_colors(&stops, stack),
            css_function_colors(&stops),
            flutter_colors(&stops),
            swift_rgb_colors(&stops),
            compose_colors(&stops),
        ]
        .concat();
        if colors.iter().any(|c| is_slop_hue(c)) || slop_color_name().is_match(&stops) {
            hits.push(m.idx());
        }
    }
    if re!(r"\.swift$", "i").is_match(file) {
        for m in matches(
            &re!(r"(?<![\w.])(?:Color)?\.(?:purple|indigo|violet|pink|magenta|fuchsia)\.gradient\b"),
            code,
        ) {
            hits.push(m.idx());
        }
    }
    let mut tw_calls: Option<Vec<CallScope>> = None;
    let mut tw_state = CallState::default();
    for m in matches(
        &re!(r#"["'`][^"'`\n]*(?<![\w-])-?(?:tw-)?bg-(?:gradient-to-|linear-|(?:radial|conic)(?=[-/!\s"'`]))[^"'`\n]*["'`]"#),
        code,
    ) {
        let calls = tw_calls.get_or_insert_with(|| tailwind_call_scopes(code));
        let call = call_holding(calls, m.idx(), &mut tw_state);
        if let Some(call) = call
            && call.memo.get().is_none()
        {
            call.memo.set(Some(tailwind_slop_stops(sub(code, call.open, call.end), stack)));
        }
        let slop = match call {
            Some(call) => call.memo.get() == Some(true),
            None => tailwind_slop_stops(m.s(), stack),
        };
        if slop {
            hits.push(m.idx());
        }
    }
    for m in matches(&re!(r"(?<![\w-])bgGradient\s*="), code) {
        let Some(tag) = owner_tag(code, m.idx(), true) else {
            continue;
        };
        if tag.is_empty() {
            continue;
        }
        let parts: Vec<S> = match_all(&tag, &re!(r#"(?<![\w-])(?:bgGradient|gradientFrom|gradientVia|gradientTo)\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*(["'`])([^"'`]*)\3\s*\})"#, "g"))
            .iter()
            .map(|a| a.g(1).or(a.g(2)).or(a.g(4)).unwrap_or_default().to_vec())
            .collect();
        let stops = join(&parts, w!(" "));
        if re!(r"gradient\(", "i").is_match(&stops) {
            continue;
        }

        if slop_color_name().is_match(&stops)
            || [hex_colors(&stops, stack), css_function_colors(&stops)]
                .concat()
                .iter()
                .any(|c| is_slop_hue(c))
        {
            hits.push(m.idx());
        }
    }

    for sheet in stylesheets(code, stack) {
        for m in matches(&re!(r"@apply\b[^;}]*"), &sheet.text) {
            if re!(r"(?<![\w-])-?(?:tw-)?bg-(?:gradient-to-|linear-|(?:radial|conic)(?=[-/!\s]|$))").is_match(m.s())
                && tailwind_slop_stops(m.s(), stack)
            {
                hits.push(sheet.offset + m.idx());
            }
        }
    }
    hits
}

fn gradient_matches(code: &[u16]) -> Vec<M> {
    let mut before = re!(
        r#"<MaskedView|\bShaderMask\s*\(|\.foregroundStyle\(\s*(?:LinearGradient|\.linearGradient)"#,
        "g"
    );
    let mut after = re!(
        r#"\.foregroundStyle\((?:[^()]|\([^()]*\))*?\.gradient\b|background-clip:\s*text|-webkit-background-clip:\s*text|(?<![\w$-])["']?(?:WebkitBackgroundClip|backgroundClip|-webkit-background-clip)["']?\s*:\s*["'`]text["'`]|(?<![\w-])(?:tw-)?bg-clip-text(?![\w-])|\bforeground\s*:\s*\(?\s*Paint\(\s*\)(?:\s*\.\.(?!shader\b)\w+\s*=(?:[ \t]*\r?\n\s*(?=\S))?(?:[^;\n(),.\s]|[ \t]+(?!\s|\.\.)|\.(?!\.))*?(?:\((?:[^()]|\([^()]*\))*\)(?:[^;\n(),.\s]|[ \t]+(?!\s|\.\.)|\.(?!\.))*?)*?)*?\s*\.\.shader\s*=\s*\(?\s*(?:const\s+)?(?:\w+\.)?(?:(?:Linear|Radial|Sweep)Gradient\b|Gradient\.(?:linear|radial|sweep)\b)"#,
        "g"
    );
    let mut gradient = re!(r"\.foregroundStyle\([^)]*Gradient", "y");
    let mut heads = re!(r"\.foregroundStyle\(", "g");
    let mut failed: Option<(i64, i64)> = None;
    let mut close_known: Option<(i64, i64)> = None;
    let mut next_gradient = |from: usize| -> Option<M> {
        heads.last_index = from;
        while let Some(head) = heads.exec(code) {
            let e = head.end as i64;
            let close = match close_known {
                Some((at, found)) if at <= e && (found == -1 || e <= found) => found,
                _ => {
                    let found = index_of_from(code, w!(")"), e);
                    close_known = Some((e, found));
                    found
                }
            };
            if !failed.is_some_and(|(e0, close0)| e0 <= e && close0 == close) {
                gradient.last_index = head.index;
                if let Some(m) = gradient.exec(code) {
                    return Some(m);
                }
                failed = Some((e, close));
            }
            heads.last_index = head.index + 1;
        }
        None
    };
    let mut next: [Option<Option<M>>; 3] = [None, None, None];
    let mut found = Vec::new();
    let mut at = 0;
    loop {
        for (k, slot) in next.iter_mut().enumerate() {
            if slot.as_ref().is_some_and(|m| m.as_ref().is_some_and(|m| m.index < at)) || slot.is_none() {
                *slot = Some(match k {
                    0 => {
                        before.last_index = at;
                        before.exec(code)
                    }
                    1 => next_gradient(at),
                    _ => {
                        after.last_index = at;
                        after.exec(code)
                    }
                });
            }
        }
        let Some(k) = (0..3)
            .filter(|&k| next[k].as_ref().is_some_and(Option::is_some))
            .min_by_key(|&k| (next[k].as_ref().and_then(Option::as_ref).map_or(usize::MAX, |m| m.index), k))
        else {
            return found;
        };
        let m = next[k].take().flatten().expect("picked a match");
        at = m.end;
        found.push(m);
    }
}

pub fn gradient_text(ctx: &Ctx) -> Vec<i64> {
    let (code, stack) = (ctx.code, ctx.stack);
    let mut hits = Vec::new();
    for m in gradient_matches(code) {
        if re!(r"background-clip").is_match(m.s()) && inside_supports_condition(code, m.idx()) {
            continue;
        }
        if re!(r"^ShaderMask").is_match(m.s()) {
            let open = m.idx() + len(m.s()) - 1;
            let end = close_index(code, open, false);
            let textual = re!(r"^(?:const\s+)?(?:Text(?:\.rich)?|RichText|SelectableText)\s*\(");
            let wrapper = re!(r"^(?:const\s+)?(?:Padding|Center|Align|SizedBox|Container|FittedBox|Expanded|Flexible)\s*\(");
            let child_of = |from: i64, to: i64| -> Option<S> {
                for item in expression_items(code, from, to, None) {
                    if let Some(c) = re!(r"^\s*child\s*:\s*([\s\S]*)$").find(&item) {
                        return Some(c.g(1).unwrap_or_default().to_vec());
                    }
                }
                None
            };
            let mut child = if end == -1 { None } else { child_of(open + 1, end - 1) };
            let mut depth = 0;
            while let Some(c) = child.as_ref() {
                if !(end != -1 && depth < 2 && !textual.is_match(c) && wrapper.is_match(c)) {
                    break;
                }
                let at = index_of_from(code, c, open);
                let inner = if at == -1 { -1 } else { at + index_of(c, w!("(")) };
                let inner_end = if inner == -1 { -1 } else { close_index(code, inner, false) };
                child = if inner_end == -1 {
                    None
                } else {
                    child_of(inner + 1, inner_end - 1)
                };
                depth += 1;
            }
            if end != -1 && !child.as_ref().is_some_and(|c| textual.is_match(trim(c))) {
                continue;
            }
        }
        hits.push(m.idx());
    }
    for m in matches(
        &re!(r#"(?<![\w$-])(?:bgClip|backgroundClip)\s*=\s*(?:["']text["']|\{\s*["'`]text["'`]\s*\})"#),
        code,
    ) {
        let tag = owner_tag(code, m.idx(), false);
        if let Some(tag) = tag
            && !tag.is_empty()
            && re!(r"(?<![\w$-])bgGradient\s*=").is_match(&tag)
        {
            hits.push(m.idx());
        }
    }
    let mask_budget = Budget::new();
    for m in matches(
        &re!(r"\b(?:LinearGradient|RadialGradient|AngularGradient|EllipticalGradient)\s*\("),
        code,
    ) {
        if mask_budget.get() > SCAN_BUDGET {
            break;
        }
        let open = m.idx() + len(m.s()) - 1;
        let close = call_end(code, open, Some(open), Some(&mask_budget));
        if close <= open || !is(code, close - 1, ')') {
            continue;
        }
        let mut i = close;
        while ws(code, i) {
            i += 1;
        }
        if sub(code, i, i + 5) != w!(".mask") {
            continue;
        }
        i += 5;
        while ws(code, i) {
            i += 1;
        }
        if is(code, i, '{') {
            let mut j = i + 1;
            while ws(code, j) {
                j += 1;
            }
            if sub(code, j, j + 5) == w!("Text(") {
                hits.push(m.idx());
            }
            continue;
        }
        if !is(code, i, '(') {
            continue;
        }
        let mask_close = call_end(code, i, Some(i), Some(&mask_budget));
        if mask_close <= i || !is(code, mask_close - 1, ')') {
            continue;
        }
        let mut j = i + 1;
        while ws(code, j) {
            j += 1;
        }
        if sub(code, j, j + 5) == w!("Text(") {
            hits.push(m.idx());
            continue;
        }
        let mut k = mask_close;
        while ws(code, k) {
            k += 1;
        }
        if !is(code, k, '{') {
            continue;
        }
        k += 1;
        while ws(code, k) {
            k += 1;
        }
        if sub(code, k, k + 5) == w!("Text(") {
            hits.push(m.idx());
        }
    }
    let mut is_text_brush = text_brushes(code);
    for m in matches(&re!(r"brush\s*=\s*Brush\.\w+Gradient"), code) {
        if is_text_brush.check(m.idx()) {
            hits.push(m.idx());
        }
    }
    if stack == "kotlin" {
        for m in matches(
            &re!(
                r"(?<![\w$@]|\.\s*)(?:\w+(?:\?|!!)?\s*\.\s*)*?(?!this\b)\w+(?:\?|!!)?\s*\.\s*paint\s*\.\s*shader\s*=\s*(?:\w+\.)*(?:Linear|Radial|Sweep)Gradient\s*\("
            ),
            code,
        ) {
            hits.push(m.idx());
        }
    }
    let mantine_budget = Budget::new();
    for m in matches(
        &re!(r#"<(?:Text|Title)\b[^<>]*(?<![\w-])variant\s*=\s*(?:["'`]gradient["'`]|\{\s*["'`]gradient["'`]\s*\})"#),
        code,
    ) {
        if mantine_budget.get() > SCAN_BUDGET {
            break;
        }
        let from = m.idx() + if starts_with(m.s(), w!("<Title")) { 6 } else { 5 };
        let end = budgeted_tag_end(code, from, &mantine_budget, None);
        if end == -1 {
            continue;
        }
        mantine_budget.add(end - m.idx());
        if re!(r"(?<![\w-])gradient\s*=\s*\{\s*\{").is_match(sub(code, m.idx(), end)) {
            hits.push(m.idx());
        }
    }
    let gradient_vals: Vec<M> = matches(
        &re!(r"\bval\s+(\w+)(?:\s*:\s*[^=\n]{1,100})?\s*=\s*(?:remember\s*\{\s*)?Brush\.\w+Gradient\b"),
        code,
    )
    .collect();
    let mut declared: HashMap<S, i64> = HashMap::new();
    let mut next = 0usize;
    let mut spent: i64 = 0;
    let mut is_named_text_brush = text_brushes(code);
    for m in matches(&re!(r"brush\s*=\s*(\w+)(?![\w.(])"), code) {
        while next < gradient_vals.len() && gradient_vals[next].index < m.index {
            let name = gradient_vals[next].g(1).unwrap_or_default().to_vec();
            *declared.entry(name).or_insert(0) += 1;
            next += 1;
        }
        let name = m.g(1).unwrap_or_default();
        let count = declared.get(name).copied().unwrap_or(0);
        if count == 0 {
            continue;
        }
        spent += count * len(code);
        if spent > SCAN_BUDGET {
            break;
        }
        let variable_at = m.idx() + last_index_of(m.s(), name);
        if is_named_text_brush.check(m.idx()) && has_gradient_binding_at(code, name, variable_at) {
            hits.push(m.idx());
        }
    }
    hits
}

pub fn template_theme(ctx: &Ctx) -> Vec<i64> {
    let (code, stack, file) = (ctx.code, ctx.stack, ctx.file);
    let re = if stack == "xml" {
        re!(r"#(?:[fF]{2})?(?:6200[eE][eE]|3700[bB]3|[bB][bB]86[fF][cC])\b")
    } else {
        re!(
            r#"seedColor:\s*Colors\.deepPurple|0x[fF]{2}(?:6650[aA]4|[dD]0[bB][cC][fF][fF]|6200[eE][eE]|3700[bB]3|[bB][bB]86[fF][cC])\b|#(?:6200[eE][eE]|3700[bB]3|[bB][bB]86[fF][cC]|0[aA]7[eE][aA]4|2[fF]95[dD][cC]|646[cC][fF]{2}|535[bB][fF]2|[aA][aA]3[bB][fF]{2})\b|<HelloWave\b|<ParallaxScrollView\b|<NewAppScreen(?=[\s/>])|(?:from|import)\s*["'](?:@react-native\/new-app-screen|react-native\/Libraries\/NewAppScreen)["']|<(?:NuxtWelcome|nuxt-welcome)(?![\w-])|--color-theme-1\s*:\s*#[fF]{2}3[eE]00\b|--red-to-pink-to-purple-|Congratulations!\s*(?:\{\{[^}]*\}\}\s*)?Your app is running|Get started by editing|<h1>\s*Vite \+ React\s*<\/h1>|Welcome to Your Vue\.js App|hsla?\(\s*160\s*,\s*100%\s*,\s*37%\s*(?:,\s*1(?:\.0+)?\s*)?\)|You(?:[’']|&rsquo;|&#8217;)ve successfully created a project with|--bright-blue\s*:\s*oklch\(51\.01% 0\.274 263\.83\)|To get started, edit the|src\s*=\s*(?:\{\s*)?["'`]\/(?:next|vercel)\.svg["'`]|App-logo-spin|Edit\s*<code>\s*src\/App\.(?:js|jsx|ts|tsx)\s*<\/code>\s*and save to (?:reload|test)|Welcome to (?:SvelteKit|Astro|Remix|SolidStart|Solid|Qwik|Analog)(?=[ \t!.]*(?:[<\"'`{\r\n]|$))|Open up App\.(?:js|tsx|ts) to start working on your app|Edit\s*<code>\s*src\/[^<]+\s*<\/code>\s*and save to test\s*<code>\s*HMR\s*<\/code>"#
        )
    };
    let cra = if stack == "css" && !re!(r"icon|logo|brand", "i").is_match(&path::basename(file)) {
        Some(re!(r"#61[dD][aA][fF][bB]\b"))
    } else {
        None
    };
    let flutter_seed = if stack == "dart" {
        Some(re!(r"colorSchemeSeed:\s*Colors\.deepPurple"))
    } else {
        None
    };
    let hits: Vec<i64> = [Some(re), cra, flutter_seed]
        .into_iter()
        .flatten()
        .filter_map(|r| matches(&r, code).next())
        .map(|m| m.idx())
        .collect();
    hits.iter().min().map_or(vec![], |&h| vec![h])
}

fn accent(value: &[u16]) -> bool {
    if let Some(hex) = flat_css_color(value) {
        return is_default_accent(&hex);
    }

    let cleaned = replace(value, &mut re!(r"!important", "i"), w!(""));
    re!(r#"^(?:var\(\s*--color-(?:indigo|violet|purple)-[5-7]00\s*(?:,[^()]*)?\)|theme\(\s*["']?(?:colors\.(?:indigo|violet|purple)\.[5-7]00|--color-(?:indigo|violet|purple)-[5-7]00)["']?\s*\))$"#, "i").is_match(trim(&cleaned))
}

fn tw_accent(text: &[u16]) -> Option<M> {
    let tw = re!(r"(?<![\w-])(?:[\w-]+:){0,8}bg-(?:(?:indigo|violet|purple)-[5-7]00|\[(#[\da-fA-F]{3,8}|(?:rgba?|hsla?|oklch)\([^\]\s]+\))\])(?![\w-])").find(text)?;
    if let Some(g) = tw.g(1)
        && !g.is_empty()
        && !accent(&replace_all_str(g, w!("_"), w!(" ")))
    {
        return None;
    }

    if re!(r"(?<![\w-])(?:bg-(?:gradient|linear|radial|conic)|from|via|to)-|(?<![\w-])blur-").is_match(text) {
        return None;
    }

    Some(tw)
}

fn record(first: &mut Option<(i64, i64)>, position: i64, report_at: i64) {
    if first.is_none_or(|f| position < f.0) {
        *first = Some((position, report_at));
    }
}

pub fn default_accent(ctx: &Ctx) -> Vec<i64> {
    let (code, stack, file) = (ctx.code, ctx.stack, ctx.file);
    if icon_stem(file) {
        return vec![];
    }
    if !template_theme(&Ctx { code, stack, file }).is_empty() {
        return vec![];
    }
    let mut hits = Vec::new();
    let token = re!(
        r"(?<![\w-])--(?:color-|clr-|theme-)?(?:primary|accent|brand|main)(?:-color|-[5-7]00)?\s*:\s*([^;{}\n]+)",
        "i"
    );
    let mut sheets: Vec<Sheet> = if stack == "js" {
        let mut v = vec![Sheet {
            text: code.to_vec(),
            offset: 0,
            prefix: 0,
            tagged: false,
        }];
        for m in matches(&re!(r"<style\b[^>]*>([\s\S]*?)<\/style\s*>", "gi"), code) {
            v.push(Sheet {
                text: m.g(1).unwrap_or_default().to_vec(),
                offset: m.idx() + index_of(m.s(), w!(">")) + 1,
                prefix: 0,
                tagged: false,
            });
        }
        v
    } else {
        stylesheets(code, stack)
    };
    if stack == "js" && includes(code, w!("`")) {
        let mut plain: Vec<S> = Vec::new();
        let mut from = 0;
        for template in button_accent_templates(code) {
            plain.push(slice(code, from, template.offset));
            plain.push(
                sub(code, template.offset, template.end)
                    .iter()
                    .map(|&c| if c == 0x0a { c } else { 0x20 })
                    .collect(),
            );
            from = template.end;
            let prefix: &[u16] = if template.button { w!("button{") } else { w!("") };
            sheets.push(Sheet {
                text: if !prefix.is_empty() {
                    cat(&[prefix, &template.text, w!("}")])
                } else {
                    template.text.clone()
                },
                offset: template.offset,
                prefix: len(prefix),
                tagged: true,
            });
        }
        if !plain.is_empty() {
            sheets[0].text = cat(&[&join(&plain, w!("")), sub_from(code, from)]);
        }
    }
    let button_prelude = re!(r"(?:^|[\s>+~,(])button(?![\w-])|\.(?:[\w-]*[-_])?(?:btn|button|cta)(?!\w)", "i");
    for sheet in &sheets {
        let hit_at = |index: i64| sheet.offset + 0.max(index - sheet.prefix);
        let props = css_custom_properties(&sheet.text);
        let found = matches(&token, &sheet.text).find(|m| accent(&resolve_css_vars(m.g(1).unwrap_or_default(), &props)));
        if let Some(found) = found {
            hits.push(hit_at(found.idx()));
        }
        if stack == "js" && sheet.offset == 0 {
            continue;
        }
        let mut first: Option<(i64, i64)> = None;
        for rule in style_rules(&sheet.text, sheet.tagged) {
            let skip = if sheet.tagged {
                !tagged_button_selector(&rule)
            } else {
                !button_prelude.is_match(&rule.prelude)
            };
            if skip {
                continue;
            }
            let ranges = rule.ranges.clone().unwrap_or_else(|| vec![(rule.start, rule.end)]);
            for (start, end) in ranges {
                let body = sub(&sheet.text, start, end);
                for piece in matches(&re!(r"[^;]+", "g"), body) {
                    let decls = css_declarations(piece.s());
                    if let Some(decl) = decls.first()
                        && re!(r"^background(?:-color)?$").is_match(&decl.0)
                        && accent(&resolve_css_vars(&decl.1, &props))
                    {
                        record(&mut first, start + piece.idx() + search(piece.s(), &re!(r"\S")), rule.at);
                        break;
                    }
                }
                for m in matches(&re!(r"(?<![\w-])@apply\b[^;{}\n]*", "g"), body) {
                    if tw_accent(m.s()).is_some() {
                        record(&mut first, start + m.idx(), start + m.idx());
                        break;
                    }
                }
            }
            if first.is_some() && !sheet.tagged {
                break;
            }
        }
        if let Some(first) = first {
            hits.push(hit_at(first.1));
        }
    }
    if stack == "web" || stack == "js" {
        for m in matches(&re!(r"<meta\b[^<>]*>", "i"), code) {
            let content = re!(r#"\scontent\s*=\s*(?:["']([^"']*)["']|\{\s*["'`]([^"'`]*)["'`]\s*\})"#, "i").find(m.s());
            let val: Option<S> = content.as_ref().and_then(|c| c.g(1).or(c.g(2)).map(<[u16]>::to_vec));
            if re!(r#"\sname\s*=\s*(?:["']theme-color["']|\{\s*["'`]theme-color["'`]\s*\})"#, "i").is_match(m.s())
                && val.as_ref().is_some_and(|v| !v.is_empty() && accent(v))
            {
                hits.push(m.idx());
                break;
            }
        }
    }
    if stack == "js" {
        let key = re!(r#"(?<![\w$-])["']?(?:themeColor|theme_color|primary|accent|brand|main)["']?\s*:\s*["'`]([^"'`\n]{3,40})["'`]"#);
        let found = matches(&key, &sheets[0].text).find(|m| accent(m.g(1).unwrap_or_default()));
        if let Some(found) = found {
            hits.push(found.idx());
        }
    }
    if stack != "css" {
        let inline: &[u16] = if stack == "js" { &sheets[0].text } else { code };
        let mut cva_scopes: Vec<(i64, i64)> = Vec::new();
        for c in matches(&re!(r"\b([A-Za-z_$][\w$]*)\s*(?::[^=\n]{1,80})?=\s*(?:cva|tv)\s*\("), inline) {
            if !re!(r"(?:btn|button)", "i").is_match(c.g(1).unwrap_or_default()) {
                continue;
            }

            let open = index_of_from(inline, w!("("), c.idx());
            let close = close_of(inline, open);
            if close > open {
                cva_scopes.push((open, close));
            }
        }

        let in_action_tag = |at: i64| -> bool {
            let win_start = 0.max(at - 300);
            let before = sub(inline, win_start, at);
            let Some(owner) = matches(
                &re!(r"<(button|Button|a|Link|NuxtLink|RouterLink|router-link|nuxt-link)(?=[\s/>])"),
                before,
            )
            .last() else {
                return false;
            };

            let end = jsx_tag_end(inline, win_start + owner.idx() + 1, None);

            end == -1 || end >= at
        };

        for m in matches(&re!(r#""[^"\n]{0,300}"|'[^'\n]{0,300}'|`[^`\n]{0,300}`"#), inline) {
            let Some(tw) = tw_accent(m.s()) else { continue };
            let mut is_action = re!(r"(?<![\w-])(?:btn|button)(?![\w])").is_match(m.s());
            if !is_action && cva_scopes.iter().any(|&(s, e)| m.idx() > s && m.idx() < e) {
                is_action = true;
            }

            if !is_action {
                is_action = in_action_tag(m.idx());
            }

            if is_action {
                hits.push(m.idx() + 1 + tw.idx());
                break;
            }
        }

        for m in matches(&re!(r"(?<=[\s<])(?:class:|\[class\.)([^\s=/>\]]+)"), inline) {
            if tw_accent(m.g(1).unwrap_or_default()).is_some() && in_action_tag(m.idx()) {
                hits.push(m.idx());
                break;
            }
        }

        for m in matches(
            &re!(r#"(?<![\w$-])["']?(?:backgroundColor|background)["']?\s*:\s*["'`]([^"'`\n]{3,40})["'`]"#),
            inline,
        ) {
            if accent(m.g(1).unwrap_or_default()) && in_action_tag(m.idx()) {
                hits.push(m.idx());
                break;
            }
        }

        for m in matches(&re!(r#"(?<![\w-])style\s*=\s*(["'])([^"'\n]*)\1"#, "i"), inline) {
            if !in_action_tag(m.idx()) {
                continue;
            }

            if css_declarations(m.g(2).unwrap_or_default())
                .iter()
                .any(|(prop, value)| re!(r"^background(?:-color)?$").is_match(prop) && accent(value))
            {
                hits.push(m.idx());
                break;
            }
        }
    }
    hits.iter().min().map_or(vec![], |&h| vec![h])
}

fn add_family(inter: &mut Vec<i64>, others: &mut HashSet<S>, name: &[u16], index: i64) {
    let unquoted = replace(trim(name), &mut re!(r#"^(["'])(.*)\1$"#), w!("$2"));
    let family = to_lower(trim(&unquoted));
    if family.is_empty()
        || re!(r"^var\(|^(?:-apple-system|blinkmacsystemfont|system-ui|ui-[a-z-]+|serif|sans-serif|monospace|cursive|fantasy|math|emoji|inherit|initial|unset|revert|revert-layer)$").is_match(&family)
    {
        return;
    }
    if re!(r"^inter(?: var| ?variable| ?display)?$").is_match(&family) {
        inter.push(index);
    } else if !re!(r"(?:^|[^\p{L}\p{M}\p{N}])(?:mono|code)(?:$|[^\p{L}\p{M}\p{N}])", "u").is_match(&family)
        && !re!(r"^(?:material (?:icons(?: (?:outlined|round|sharp|two tone))?|symbols(?: (?:outlined|rounded|sharp))?)|font ?awesome)")
            .is_match(&family)
    {
        others.insert(family);
    }
}

fn first_family(value: &[u16]) -> S {
    let cleaned = replace(value, &mut re!(r"!\s*important\s*$", "i"), w!(""));
    replace(&cleaned, &mut re!(r"\s+", "g"), w!(" "))
}

pub fn default_font(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let mut inter: Vec<i64> = Vec::new();
    let mut others: HashSet<S> = HashSet::new();
    for m in matches(&re!(r#"\bimport\s*\{([^}]*)\}\s*from\s*["']next\/font\/google["']"#), code) {
        for name in split(m.g(1).unwrap_or_default(), w!(",")) {
            let name = replace(&name, &mut re!(r"^\s*type\s+"), w!(""));
            let name = replace(&name, &mut re!(r"\s+as\s+\w+\s*$"), w!(""));
            let name = replace(&name, &mut re!(r"_", "g"), w!(" "));
            add_family(&mut inter, &mut others, &name, m.idx());
        }
    }
    for _m in matches(&re!(r#"["']next\/font\/local["']"#), code) {
        others.insert(s("next/font/local"));
    }
    for m in matches(&re!(r#"["']@fontsource(?:-variable)?\/([\w-]+)(?:\/[^"'\n]*)?["']"#), code) {
        let name = replace(m.g(1).unwrap_or_default(), &mut re!(r"-", "g"), w!(" "));
        add_family(&mut inter, &mut others, &name, m.idx());
    }
    for m in matches(&re!(r#"fonts\.(?:googleapis\.com|bunny\.net)\/css2?\?[^"')\s]*"#), code) {
        for f in match_all(m.s(), &re!(r"(?:[?&]|&amp;)family=([^&]*)", "g")) {
            for name in split_re(f.g(1).unwrap_or_default(), &re!(r"\||%7C", "i")) {
                let head = split(&name, w!(":")).into_iter().next().unwrap_or_default();
                let name = replace(&head, &mut re!(r"\+|%20", "g"), w!(" "));
                add_family(&mut inter, &mut others, &name, m.idx());
            }
        }
    }
    for m in matches(&re!(r"(?<![\w.-])rsms\.me\/inter\/inter(?:-display)?\.css\b"), code) {
        add_family(&mut inter, &mut others, w!("Inter"), m.idx());
    }
    for m in matches(&re!(r#"(?<![\w-])font-family\s*:\s*("[^"\n]*"|'[^'\n]*'|[^,;{}"'<>]*)"#), code) {
        add_family(&mut inter, &mut others, &first_family(m.g(1).unwrap_or_default()), m.idx());
    }
    for m in matches(
        &re!(
            r#"(?<![\w$-])\$[\w-]*font(?![\w-]*?\b(?:size|weight|style|leading|line|height|spacing|scale|variant|stretch)\b[\w-]*\s*:)[\w-]*\s*:\s*(?![\s\d.$])("[^"\n]*"|'[^'\n]*'|[^,;{}"'<>]*)"#
        ),
        code,
    ) {
        add_family(&mut inter, &mut others, &first_family(m.g(1).unwrap_or_default()), m.idx());
    }
    let mut families_end = -1;
    for m in matches(&re!(r"\bgoogleFonts\s*:\s*\{[^{}]*?\bfamilies\s*:\s*\{"), code) {
        let open = m.idx() + len(m.s()) - 1;
        if open < families_end {
            continue;
        }
        families_end = close_of(code, open);
        for key in object_keys(code, open) {
            add_family(&mut inter, &mut others, &replace_all_str(&key, w!("+"), w!(" ")), m.idx());
        }
    }

    for m in matches(&re!(r"\{[^{}]*\}"), code) {
        if !re!(r#"\bprovider\s*:\s*(?:["'`](?:google|googleicons|bunny|fontshare|fontsource|adobe|npm|local)["'`]|fontProviders\s*\.)"#)
            .is_match(m.s())
        {
            continue;
        }
        if let Some(name) = re!(r#"\bname\s*:\s*(["'`])([^"'`\n]+)\1"#).find(m.s()) {
            add_family(&mut inter, &mut others, name.g(2).unwrap_or_default(), m.idx());
        }
    }

    for m in matches(&re!(r"fonts\.gstatic\.com\/s\/([\w-]+)\/", "g"), code) {
        let name = replace(m.g(1).unwrap_or_default(), &mut re!(r"-", "g"), w!(" "));
        add_family(&mut inter, &mut others, &name, m.idx());
    }
    let size_token = r"(?:[\d.]+(?:px|pt|pc|em|rem|ex|ch|vw|vh|vmin|vmax|%|cm|mm|in|q)|xx-small|x-small|small|medium|large|x-large|xx-large|xxx-large|smaller|larger)";
    let shorthand_family = Re::new(
        &s(&format!(r"(?:^|\s){size_token}(?:\s*\/\s*(?:[^\s,(]+(?:\([^)]*\))?))?\s+([^\n]+)")),
        "i",
    );
    for m in matches(&re!(r#"(?<![\w-])font\s*:\s*((?:[^;{}<>"']|"[^"\n]*"|'[^'\n]*')*)"#), code) {
        let value_owned = replace(m.g(1).unwrap_or_default(), &mut re!(r"!\s*important\s*$", "i"), w!(""));
        let value = trim(&value_owned);
        if re!(r"^var\(", "i").is_match(value) {
            continue;
        }
        let Some(size) = shorthand_family.find(value) else {
            continue;
        };
        let rest = trim(size.g(1).unwrap_or_default());
        let quote: Option<u16> = if is(rest, 0, '"') || is(rest, 0, '\'') { ch(rest, 0) } else { None };
        let close = match quote {
            Some(q) => index_of_from(rest, &[q], 1),
            None => -1,
        };
        let family_owned: S = if quote.is_some() && close != -1 {
            slice(rest, 0, close + 1)
        } else {
            let base: S = if quote.is_some() {
                rest.to_vec()
            } else {
                let a = split(rest, w!(",")).swap_remove(0);
                let b = split(&a, w!("\"")).swap_remove(0);
                split(&b, w!("'")).swap_remove(0)
            };
            replace(&base, &mut re!(r"\s+", "g"), w!(" "))
        };
        let family = trim(&family_owned);
        if !family.is_empty() {
            add_family(&mut inter, &mut others, family, m.idx());
        }
    }
    for m in matches(
        &re!(
            r#"(?<![\w-])--font-(?!family\s*:)(?![\w-]*--font-(?:feature|variation)-settings\s*:)(?![\w-]*?\b(?:size|weight|style|leading|line|spacing|scale|variant|stretch)\b[\w-]*\s*:)[\w-]*\s*:\s*(?![\d.])("[^"\n]*"|'[^'\n]*'|[^,;{}"'<>]*)"#
        ),
        code,
    ) {
        add_family(&mut inter, &mut others, &first_family(m.g(1).unwrap_or_default()), m.idx());
    }
    for m in matches(
        &re!(r#"(?<![\w$-])(?:(["']?)fontFamily\1\s*:\s*|fontFamily\s*=\s*(?:\{\s*)?)\[?\s*(?:"([^"\n]*)"|'([^'\n]*)'|`([^`\n]*)`)"#),
        code,
    ) {
        let value = m.g(2).or(m.g(3)).or(m.g(4)).unwrap_or_default();
        add_family(&mut inter, &mut others, &split(value, w!(",")).swap_remove(0), m.idx());
    }
    let keyed_family = re!(
        r#"(?<![\w$.-])(["']?)[\w$-]+\1\s*:\s*(?:\[\s*)*(?:"([^"\n]*)"|'([^'\n]*)'|`([^`\n]*)`)"#,
        "g"
    );
    let mut object_end = 0;
    for m in matches(&re!(r#"(?<![\w$])(["']?)fontFamily\1\s*:\s*\{"#), code) {
        if m.idx() < object_end {
            continue;
        }
        let open = m.idx() + len(m.s()) - 1;
        object_end = close_of(code, open);
        let body = top_level_only(sub(code, open + 1, object_end - 1), None);
        for k in match_all(&body, &keyed_family) {
            let value = k.g(2).or(k.g(3)).or(k.g(4)).unwrap_or_default();
            add_family(&mut inter, &mut others, &split(value, w!(",")).swap_remove(0), open + 1 + k.idx());
        }
    }
    object_end = 0;
    for m in matches(&re!(r#"(?<![\w$.])(["']?)fonts\1\s*:\s*\{"#), code) {
        if m.idx() < object_end {
            continue;
        }
        let open = m.idx() + len(m.s()) - 1;
        object_end = close_of(code, open);
        let body = top_level_only(sub(code, open + 1, object_end - 1), None);
        for k in match_all(&body, &keyed_family) {
            let value = k.g(2).or(k.g(3)).or(k.g(4)).unwrap_or_default();
            add_family(&mut inter, &mut others, &split(value, w!(",")).swap_remove(0), open + 1 + k.idx());
        }
    }
    if !inter.is_empty() && others.is_empty() {
        vec![*inter.iter().min().unwrap()]
    } else {
        vec![]
    }
}

#[derive(Clone)]
enum ShadowValue {
    Unknown,
    Text(S),
}

struct ShadowProperties {
    color: Option<ShadowValue>,
    blur_radius: Option<ShadowValue>,
}

fn static_shadow_properties(object: &[u16], depth: i64) -> Option<ShadowProperties> {
    let text = trim(object);
    if depth > 16 || !is(text, 0, '{') || close_index(text, 0, false) != len(text) {
        return None;
    }
    let mut properties = ShadowProperties {
        color: None,
        blur_radius: None,
    };
    for raw_property in expression_items(text, 1, len(text) - 1, None) {
        let property = trim(&raw_property);
        if starts_with(property, w!("...")) {
            let mut spread: S = trim(sub_from(property, 3)).to_vec();
            while is(&spread, 0, '(') && close_index(&spread, 0, false) == len(&spread) {
                spread = trim(sub(&spread, 1, -1)).to_vec();
            }
            match static_shadow_properties(&spread, depth + 1) {
                Some(spread_properties) => {
                    if let Some(v) = spread_properties.color {
                        properties.color = Some(v);
                    }
                    if let Some(v) = spread_properties.blur_radius {
                        properties.blur_radius = Some(v);
                    }
                }
                None => {
                    properties.color = Some(ShadowValue::Unknown);
                    properties.blur_radius = Some(ShadowValue::Unknown);
                }
            }
            continue;
        }
        if let Some(key) = re!(r#"^(?:(["'])(color|blurRadius)\1|(color|blurRadius))\s*:\s*"#).find(property) {
            let name = key.g(2).filter(|g| !g.is_empty()).or(key.g(3)).unwrap_or_default();
            let value = ShadowValue::Text(trim(sub_from(property, key.len() as i64)).to_vec());
            if eq(name, "color") {
                properties.color = Some(value);
            } else {
                properties.blur_radius = Some(value);
            }
        }
    }
    Some(properties)
}

pub fn glow_shadow(ctx: &Ctx) -> Vec<i64> {
    let (code, stack) = (ctx.code, ctx.stack);
    let mut hits = Vec::new();
    for m in matches(
        &re!(
            r#"\.shadow\(\s*(?:\.drop\(\s*)?color:\s*((?:[^,()]|\((?:[^()]|\([^()]*\))*\))+)|(?:shadowColor|textShadowColor|outlineSpotShadowColor|outlineAmbientShadowColor)["']?\s*[:=]\s*["']?((?:[^"',;\n}()]|\((?:[^()\n]|\([^()\n]*\))*\))+)|(?:ambientColor|spotColor)\s*=\s*((?:[^,()\n]|\((?:[^()\n]|\([^()\n]*\))*\))+)|\b(?:BoxShadow|Shadow)\(\s*color:\s*((?:[^,()\n]|\((?:[^()\n]|\([^()\n]*\))*\))+)|(?:(?<![\w-])|(?<=(?<![\w-])-(?:webkit|moz)-))(?:box|text)-shadow:\s*((?:[^;\n\]]|(?<=,[ \t\r]*)\n)+)|(?<![\w-])(?:drop-|text-|inset-)?shadow-((?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}|primary|destructive)(?![\w-])|(?<![\w-])(?:drop-|text-|inset-)?shadow-\[([^\]\n]+)\](?![\w-])|(?<![\w-])drop-shadow\(((?:[^()\n]|\([^()\n]*\))*)\)|\b(?:box|text)Shadow["']?\s*(?::|=\s*\{?)\s*(?:"([^"\n]*)"|'([^'\n]*)'|`([^`]*)`)"#
        ),
        code,
    ) {
        let set = |i: usize| m.g(i).is_some_and(|g| !g.is_empty());
        if set(6) {
            hits.push(m.idx());
            continue;
        }
        let raw: S = (1..=m.group_count())
            .filter_map(|i| m.g(i))
            .find(|g| !g.is_empty())
            .unwrap_or_default()
            .to_vec();
        let layers: Vec<S> = if set(5) || set(7) || set(9) || set(10) || set(11) {
            glow_layers(&replace_all_str(&raw, w!("_"), w!(" ")), stack)
        } else if !raw.is_empty() {
            vec![raw.clone()]
        } else {
            vec![]
        };
        if layers.iter().any(|value| is_glow_value(value, stack)) {
            hits.push(m.idx());
        }
    }
    if stack == "dart" || stack == "kotlin" {
        let masked = mask_strings(code, stack);
        let color_arg = re!(r"\s*color\s*[:=](?!=)\s*", "y");
        let mut color_first = re!(r"\(\s*color:", "y");
        let mut spent: i64 = 0;
        for m in matches(&re!(r"\b(?:BoxShadow|Shadow)\("), &masked) {
            if spent > SCAN_BUDGET {
                break;
            }
            let open = m.idx() + len(m.s()) - 1;
            let close = close_index(&masked, open, false);
            spent += (if close >= 0 { close } else { len(&masked) }) - open;
            color_first.last_index = open as usize;
            if close < 0 || color_first.test(&masked) {
                continue;
            }
            if is_glow_value(trim(&named_call_argument(&masked, open + 1, close - 1, Some(&color_arg))), stack) {
                hits.push(m.idx());
            }
        }
    }
    if stack == "js" || stack == "web" {
        for m in matches(&re!(r#"(?:\bboxShadow|(["'])boxShadow\1)\s*:\s*\["#), code) {
            let close = close_index(code, m.idx() + len(m.s()) - 1, false);
            if close < 0 {
                continue;
            }
            let array_open = m.idx() + len(m.s()) - 1;
            for raw_entry in expression_items(code, array_open + 1, close - 1, None) {
                let entry = trim(&raw_entry);
                let Some(properties) = static_shadow_properties(entry, 0) else {
                    continue;
                };
                let blur_text: S = match &properties.blur_radius {
                    Some(ShadowValue::Unknown) => continue,
                    Some(ShadowValue::Text(t)) => t.clone(),
                    None => S::new(),
                };
                if let Some(ShadowValue::Unknown) = properties.color {
                    continue;
                }
                let blur = re!(r"^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$").find(&blur_text);
                let mut color_text: S = match &properties.color {
                    Some(ShadowValue::Text(t)) => t.clone(),
                    _ => S::new(),
                };
                while is(&color_text, 0, '(') && close_index(&color_text, 0, false) == len(&color_text) {
                    color_text = trim(sub(&color_text, 1, -1)).to_vec();
                }
                let color = re!(r#"^(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|`((?:\\.|[^`\\])*)`)$"#).find(&color_text);
                let color_value = color.as_ref().and_then(|c| c.g(1).or(c.g(2)).or(c.g(3)));
                if let Some(blur) = &blur {
                    let n = to_number(blur.s());
                    if n.is_finite()
                        && n > 0.0
                        && let Some(color_value) = color_value
                        && !includes(color_value, w!("${"))
                        && is_glow_value(color_value, stack)
                    {
                        hits.push(m.idx());
                        break;
                    }
                }
            }
        }
    }
    hits
}

fn small(n: f64) -> bool {
    (3.0..=12.0).contains(&n)
}

fn js_px(n: f64, unit: &[u16]) -> f64 {
    if eq(unit, "rem") { n * 16.0 } else { n }
}

fn js_number(first: Option<&[u16]>, second: Option<&[u16]>) -> f64 {
    match first.filter(|g| !g.is_empty()).or(second) {
        Some(g) => to_number(g),
        None => f64::NAN,
    }
}

fn parse_js_dim(m: &M) -> f64 {
    js_px(js_number(m.g(2), m.g(4)), &to_lower(m.g(3).unwrap_or_default()))
}

fn js_round(m: Option<&M>, w: f64) -> bool {
    let Some(m) = m else {
        return false;
    };
    let n = js_number(m.g(2), m.g(4));
    let unit = to_lower(m.g(3).unwrap_or_default());
    if eq(&unit, "%") { n >= 50.0 } else { js_px(n, &unit) >= w / 2.0 }
}

fn tailwind_size(name: &str) -> Re {
    Re::new(&s(&format!(r"(?<![-\w]){name}-\[(\d+(?:\.\d+)?)(px|rem)\]")), "")
}

fn tailwind_px(m: Option<&M>) -> f64 {
    match m {
        Some(m) => {
            let n = to_number(m.g(1).unwrap_or_default());
            if m.g(2).is_some_and(|u| eq(u, "rem")) { n * 16.0 } else { n }
        }
        None => f64::NAN,
    }
}

const CSS_NUM: &str = r"(?:\d+(?:\.\d+)?|\.\d+)";

struct CssDeclValue {
    raw: S,
    important: bool,
}

fn parse_css_length(v: &[u16]) -> Option<(f64, S)> {
    let m = Re::new(&s(&format!(r"^({CSS_NUM})(px|rem|%)$")), "i").find(trim(v))?;
    Some((to_number(m.g(1).unwrap_or_default()), to_lower(m.g(2).unwrap_or_default())))
}

fn css_px(v: f64, unit: &[u16]) -> f64 {
    if eq(unit, "rem") { v * 16.0 } else { v }
}

fn effective(text: &[u16], prop: &str) -> Option<CssDeclValue> {
    let re = Re::new(&s(&format!(r"(?:^|[;{{])\s*(?<![-\w]){prop}\s*:\s*([^;}}]+)")), "gi");
    let mut best: Option<CssDeclValue> = None;
    for m in matches(&re, text) {
        let value = m.g(1).unwrap_or_default();
        let important = re!(r"!\s*important\b", "i").is_match(value);
        let d = CssDeclValue {
            raw: trim(&replace(value, &mut re!(r"!\s*important\b", "i"), w!(""))).to_vec(),
            important,
        };
        if best
            .as_ref()
            .is_none_or(|b| (d.important && !b.important) || d.important == b.important)
        {
            best = Some(d);
        }
    }
    best
}

fn measure(d: Option<&CssDeclValue>) -> f64 {
    let Some(d) = d else {
        return f64::NAN;
    };
    match parse_css_length(&d.raw) {
        Some((n, unit)) if !eq(&unit, "%") => css_px(n, &unit),
        _ => f64::NAN,
    }
}

struct CssScope {
    text: Option<S>,
    key: (u8, i64),
    open: Option<i64>,
    stop: Option<i64>,
}

fn css_scope(css: &[u16], index: i64, seen: &HashSet<(u8, i64)>) -> Option<CssScope> {
    let open = last_index_of_from(css, w!("{"), index);
    if open == -1 || last_index_of_from(css, w!("}"), index) > open {
        let a = last_index_of_from(css, w!("style="), index);
        if a == -1 {
            return None;
        }
        let q = ch(css, a + 6)?;
        if q != u16::from(b'"') && q != u16::from(b'\'') {
            return None;
        }
        let to = index_of_from(css, &[q], a + 7);
        if to == -1 || to < index {
            return None;
        }
        return Some(CssScope {
            text: Some(slice(css, a + 7, to)),
            key: (b's', a),
            open: None,
            stop: None,
        });
    }
    let key = (b'b', open);
    if seen.contains(&key) {
        return Some(CssScope {
            text: None,
            key,
            open: None,
            stop: None,
        });
    }
    let mut stop = open + 1;
    while stop < len(css) && !is(css, stop, '{') && !is(css, stop, '}') {
        stop += 1;
    }
    Some(CssScope {
        text: Some(slice(css, open + 1, stop)),
        key,
        open: Some(open),
        stop: Some(stop),
    })
}

fn round_corners(d: Option<CssDeclValue>, w: f64) -> bool {
    let Some(d) = d else {
        return false;
    };
    let groups: Vec<Vec<S>> = split(&d.raw, w!("/"))
        .iter()
        .map(|g| split_re(trim(g), &re!(r"\s+")).into_iter().filter(|p| !p.is_empty()).collect())
        .collect();
    if groups.is_empty() || groups.iter().any(|g| g.is_empty()) {
        return false;
    }
    groups.iter().all(|g| {
        let corners: Option<Vec<&S>> = match g.len() {
            1 => Some(vec![&g[0], &g[0], &g[0], &g[0]]),
            2 => Some(vec![&g[0], &g[1], &g[0], &g[1]]),
            3 => Some(vec![&g[0], &g[1], &g[2], &g[1]]),
            4 => Some(g.iter().collect()),
            _ => None,
        };
        corners.is_some_and(|corners| {
            corners.iter().all(|c| match parse_css_length(c) {
                None => false,
                Some((n, unit)) => {
                    if eq(&unit, "%") {
                        n >= 50.0
                    } else {
                        css_px(n, &unit) >= w / 2.0
                    }
                }
            })
        })
    })
}

fn scan_css(css: &[u16], offset: i64, hits: &mut Vec<i64>) {
    let width_rx = Re::new(&s(r#"(?:^|[;{"'])\s*(?<![-\w])(?:width|inline-size)\s*:\s*[^;}]+"#), "gi");
    let mut seen: HashSet<(u8, i64)> = HashSet::new();
    let mut around: Option<(i64, i64, (u8, i64))> = None;
    for m in matches(&width_rx, css) {
        let r = match around {
            Some((open, stop, key)) if m.idx() > open && m.idx() < stop => CssScope {
                text: None,
                key,
                open: Some(open),
                stop: Some(stop),
            },
            _ => match css_scope(css, m.idx(), &seen) {
                Some(r) => r,
                None => continue,
            },
        };
        if seen.contains(&r.key) {
            continue;
        }
        seen.insert(r.key);
        if let (Some(open), Some(stop)) = (r.open, r.stop) {
            around = Some((open, stop, r.key));
        }
        let text = r.text.unwrap_or_default();
        let w = measure(effective(&text, "width").or_else(|| effective(&text, "inline-size")).as_ref());
        if !small(w) {
            continue;
        }
        let h_decl = effective(&text, "height").or_else(|| effective(&text, "block-size"));
        let aspect = effective(&text, "aspect-ratio");
        let square = match &h_decl {
            Some(h) => measure(Some(h)) == w,
            None => aspect.as_ref().is_some_and(|a| re!(r"^1(?:\s*\/\s*1)?$", "i").is_match(&a.raw)),
        };
        if !square {
            continue;
        }
        if round_corners(effective(&text, "border-radius"), w) {
            hits.push(offset + m.idx() + search(m.s(), &re!(r"width|inline-size", "i")));
        }
    }
}

fn scan_tagged_css(code: &[u16], from: i64, to: i64, depth: i64, hits: &mut Vec<i64>) {
    let template_tag = re!(r"(?<![\w$.])(?:css|styled(?:\.[\w$]+|\s*\([^()\n]*\)))(?=[\s<]|$)");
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
            let end = if slash && is_regex_start(code, start, false) {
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
        let prefix = sub(code, from.max(start - 256), start);
        let tagged = matches(&template_tag, prefix).any(|m| {
            let suffix = trim_end(sub_from(prefix, m.idx() + len(m.s())));
            suffix.is_empty()
                || (starts_with(suffix, w!("<"))
                    && !includes(&top_level_only(suffix, None), w!(";"))
                    && skip_type_arguments(suffix, 0) == len(suffix))
        });
        if !tagged {
            continue;
        }
        scan_css(&cat(&[w!("{"), &template.text, w!("}")]), start, hits);
        if depth < 8 {
            for &(open, close) in &template.interpolations {
                scan_tagged_css(code, open, close, depth + 1, hits);
            }
        }
    }
}

fn dot_badges(code: &[u16]) -> Vec<i64> {
    let mut full = re!(
        r#"<(?:[aqvn]-badge|Badge|NBadge|Indicator)\b[^>]*?(?<=\s)dot(?:\s*=\s*(?:true|\{\s*true\s*\}|["']true["']))?(?![\w=:-])|<(?:el-badge|ElBadge)\b[^>]*?(?<=\s)(?:is-dot|isDot)(?:\s*=\s*(?:true|\{\s*true\s*\}|["']true["']))?(?![\w=:-])"#,
        "y"
    );
    let mut heads = re!(r"<(?:([aqvn]-badge|Badge|NBadge|Indicator)|el-badge|ElBadge)\b", "g");
    let mut failed: [Option<(i64, i64)>; 2] = [None, None];
    let mut gt_known: Option<(i64, i64)> = None;
    let mut hits = Vec::new();
    while let Some(head) = heads.exec(code) {
        let a = head.idx();
        let e = a + head.s().len() as i64;
        let kind = usize::from(head.g(1).is_none());
        let gt = match gt_known {
            Some((from, found)) if from <= e && (found == -1 || e <= found) => found,
            _ => {
                let found = index_of_from(code, w!(">"), e);
                gt_known = Some((e, found));
                found
            }
        };
        if failed[kind].is_some_and(|(e0, gt0)| e0 <= e && gt0 == gt) {
            heads.last_index = a as usize + 1;
            continue;
        }
        full.last_index = a as usize;
        match full.exec(code) {
            Some(m) => {
                hits.push(a);
                heads.last_index = m.end;
            }
            None => {
                failed[kind] = Some((e, gt));
                heads.last_index = a as usize + 1;
            }
        }
    }
    hits
}

pub fn status_dot(ctx: &Ctx) -> Vec<i64> {
    let (code, stack) = (ctx.code, ctx.stack);
    let mut hits = Vec::new();
    if stack == "js" || stack == "web" {
        for b in matches(&re!(r#"<Badge\b[^>]*(?<![\w-])variant\s*=\s*["']dot["']"#, "g"), code) {
            hits.push(b.idx());
        }
        hits.extend(dot_badges(code));
        for b in matches(
            &re!(r"<Indicator\b[^>]*(?<![\w-])size\s*=\s*\{\s*(?:[1-9]|1[0-2])\s*\}[^>]*\/>", "g"),
            code,
        ) {
            if !re!(r"(?<![\w-])label\s*=").is_match(b.s()) {
                hits.push(b.idx());
            }
        }
        for b in matches(
            &re!(
                r#"["'][^"'\n]*(?<![\w-])(?:ant-badge-status-dot|p-badge-dot|el-badge__content)(?![\w-])[^"'\n]*["']"#,
                "g"
            ),
            code,
        ) {
            hits.push(b.idx());
        }
        for b in matches(
            &re!(
                r#"<Box\b[^>]*(?<![\w-])boxSize\s*=\s*\{\s*2(?:\s*\.\s*0)?\s*\}[^>]*(?<![\w-])borderRadius\s*=\s*["']full["'][^>]*(?<![\w-])bg\s*=\s*["'](?:green|emerald|teal|blue|indigo|purple|red|orange|yellow|pink)\.\d{3}["']"#,
                "g"
            ),
            code,
        ) {
            hits.push(b.idx());
        }
        let daisy_dot_colors = [
            "badge-success",
            "badge-warning",
            "badge-error",
            "badge-info",
            "badge-primary",
            "badge-secondary",
            "badge-accent",
        ];
        let literals = if includes(code, w!("badge-xs")) {
            string_literals(code, stack, StringLiteralsOpts::default())
        } else {
            vec![]
        };
        for literal in literals {
            if !literal.closed || !includes(&literal.contents, w!("badge-xs")) {
                continue;
            }
            let tokens: HashSet<S> = split_re(&literal.contents, &re!(r"\s+")).into_iter().collect();
            if !tokens.contains(&s("badge-xs")) || !daisy_dot_colors.iter().any(|c| tokens.contains(&s(c))) {
                continue;
            }
            let end = literal.from + len(&literal.contents) + 1;
            if re!(r"^[^<>]*(?:\/>|>\s*<\/)").is_match(sub(code, end, end + 200)) {
                hits.push(literal.start);
            }
        }
        for b in matches(
            &re!(
                r#"<(?:Circle|Box)\b[^>]*\b(?:size|boxSize|w|width)\s*=\s*["'](?:8px|0\.5rem)["'][^>]*\b(?:bg|background)\s*=\s*["'][a-z]+\.\d{3}["']"#,
                "g"
            ),
            code,
        ) {
            hits.push(b.idx());
        }
    }
    if stack == "js" || stack == "web" {
        for m in matches(
            &re!(
                r#"<Badge\b[^>]*\bstatus\s*=\s*["'](?:success|processing|default|error|warning)["']"#,
                "g"
            ),
            code,
        ) {
            hits.push(m.idx());
        }
    }
    if stack == "js" || stack == "web" {
        let js_num = r"(?:\d+(?:\.\d+)?|\.\d+)";
        let js_dim_tok = format!(r#"(?:["'`]({js_num})(px|rem)?["'`]|({js_num}))"#);
        let js_rad_tok = format!(r#"(?:["'`]({js_num})(px|rem|%)["'`]|({js_num}))"#);
        let height_re = Re::new(&s(&format!(r#"(?<![\w$-])(["']?)height\1\s*:\s*{js_dim_tok}"#)), "gi");
        let radius_re = Re::new(&s(&format!(r#"(?<![\w$-])(["']?)borderRadius\1\s*:\s*{js_rad_tok}"#)), "i");
        for m in matches(&Re::new(&s(&format!(r#"(?<![\w$-])(["']?)width\1\s*:\s*{js_dim_tok}"#)), "g"), code) {
            let w = parse_js_dim(&m);
            if !small(w) {
                continue;
            }
            let around = slice(code, 0.max(m.idx() - 120), m.idx() + 200);
            let rad = radius_re.find(&around);
            if !js_round(rad.as_ref(), w) {
                continue;
            }
            let heights = match_all(&around, &height_re);
            let square = if !heights.is_empty() {
                heights.iter().any(|h| parse_js_dim(h) == w)
            } else {
                re!(r#"(?<![\w$-])(["']?)aspectRatio\1\s*:\s*(?:1(?![\d.])|(["'`])\s*1(?:\s*\/\s*1)?\s*\2)"#).is_match(&around)
            };
            if square {
                hits.push(m.idx());
            }
        }
        for m in matches(&re!(r#"["'`][^"'`\n]*\b(?:[wh]|size)-(?:1|1\.5|2|2\.5|3)\b[^"'`\n]*["'`]"#), code) {
            let dim = r"(?:1|1\.5|2|2\.5|3)(?![\w./])";
            let both = Re::new(&s(&format!(r"(?<![\w-])w-{dim}")), "").is_match(m.s())
                && Re::new(&s(&format!(r"(?<![\w-])h-{dim}")), "").is_match(m.s());
            if re!(r"(?<![\w-])animate-spin(?![\w-])").is_match(m.s()) {
                continue;
            }
            if re!(r"(?<![\w-])rounded-full(?![\w-])").is_match(m.s())
                && (both || Re::new(&s(&format!(r"(?<![\w-])size-{dim}")), "").is_match(m.s()))
            {
                hits.push(m.idx());
            }
        }
        for m in matches(
            &re!(r#"["'`][^"'`\n]*\b(?:[wh]|size)-\[\d+(?:\.\d+)?(?:px|rem)\][^"'`\n]*["'`]"#),
            code,
        ) {
            if !re!(r"(?<![\w-])rounded-full(?![\w-])").is_match(m.s()) || re!(r"(?<![\w-])animate-spin(?![\w-])").is_match(m.s()) {
                continue;
            }
            let w = tailwind_size("w").find(m.s());
            let h = tailwind_size("h").find(m.s());
            let sz = tailwind_size("size").find(m.s());
            let width = if w.is_some() {
                tailwind_px(w.as_ref())
            } else {
                tailwind_px(sz.as_ref())
            };
            let height = if h.is_some() {
                tailwind_px(h.as_ref())
            } else {
                tailwind_px(sz.as_ref())
            };
            if small(width) && width == height {
                hits.push(m.idx());
            }
        }
    }
    for m in apply_directives(code, stack) {
        let c = &m.text;
        if !re!(r"(?<![\w-])rounded-full(?![\w-])").is_match(c) || re!(r"(?<![\w-])animate-spin(?![\w-])").is_match(c) {
            continue;
        }
        let dim = r"(?:1|1\.5|2|2\.5|3)(?![\w./])";
        let both =
            Re::new(&s(&format!(r"(?<![\w:-])w-{dim}")), "").is_match(c) && Re::new(&s(&format!(r"(?<![\w:-])h-{dim}")), "").is_match(c);
        let size = Re::new(&s(&format!(r"(?<![\w:-])size-{dim}")), "").is_match(c);
        if both || size {
            hits.push(m.index);
        }
    }
    let style_blocks = stack == "js" && re!(r"<style\b", "i").is_match(code);
    let has_css_templates = stack == "js" && includes(code, w!("`")) && re!(r"\b(?:css|styled)\b").is_match(code);
    if stack == "css" || stack == "web" || has_css_templates || style_blocks {
        if style_blocks {
            for m in matches(&re!(r"<style\b[^>]*>([\s\S]*?)<\/style\s*>", "gi"), code) {
                scan_css(m.g(1).unwrap_or_default(), m.idx() + index_of(m.s(), w!(">")) + 1, &mut hits);
            }
        }
        if stack == "css" || stack == "web" {
            scan_css(code, 0, &mut hits);
        } else {
            scan_tagged_css(code, 0, len(code), 0, &mut hits);
        }
    }
    if stack == "xml" {
        let budget = Budget::new();
        let size_attr = |tag: &[u16], name: &str| -> f64 {
            match Re::new(&s(&format!(r#"\bandroid:{name}\s*=\s*"(\d+(?:\.\d+)?)dp""#)), "").find(tag) {
                Some(a) => to_number(a.g(1).unwrap_or_default()),
                None => f64::NAN,
            }
        };
        for m in matches(&re!(r"<shape(?=[\s/>])"), code) {
            if budget.get() > SCAN_BUDGET {
                break;
            }
            let end = budgeted_tag_end(code, m.idx() + len(m.s()), &budget, None);
            let tag = sub(code, m.idx(), end + 1);
            if !re!(r#"\bandroid:shape\s*=\s*"oval""#).is_match(tag) || re!(r"\/\s*>$").is_match(tag) {
                continue;
            }
            let close = index_of_from(code, w!("</shape>"), end + 1);
            if close == -1 {
                continue;
            }
            let Some(size) = re!(r"<size(?=[\s/>])[^>]*>").find(sub(code, end + 1, close)) else {
                continue;
            };
            let w = size_attr(size.s(), "width");
            if !small(w) || w != size_attr(size.s(), "height") {
                continue;
            }
            hits.push(m.idx());
        }
    }
    if stack == "swift" {
        for m in matches(&re!(r"\bCircle\(\)"), code) {
            let f = re!(r"^[\s\S]{0,200}?\.frame\(\s*width:\s*(\d+(?:\.\d+)?)\s*,\s*height:\s*(\d+(?:\.\d+)?)").find(sub(
                code,
                m.idx(),
                m.idx() + 260,
            ));
            if let Some(f) = f {
                let a = to_number(f.g(1).unwrap_or_default());
                if small(a) && a == to_number(f.g(2).unwrap_or_default()) {
                    hits.push(m.idx());
                }
            }
        }
    }
    if stack == "kotlin" {
        for m in matches(&re!(r"\.size\(\s*(\d+)\.dp\s*\)"), code) {
            if !small(to_number(m.g(1).unwrap_or_default())) {
                continue;
            }
            let mut depth = 0;
            let mut open = -1;
            let mut i = m.idx() - 1;
            while i >= 0.max(m.idx() - 600) {
                if is(code, i, ')') {
                    depth += 1;
                } else if is(code, i, '(') {
                    if depth == 0 {
                        open = i;
                        break;
                    }
                    depth -= 1;
                }
                i -= 1;
            }
            let args: S = if open == -1 {
                re!(r"^[^\n]*(?:\n\s*\.[^\n]*)*")
                    .find(sub(code, m.idx(), m.idx() + 400))
                    .map(|a| a.s().to_vec())
                    .unwrap_or_default()
            } else {
                let end = close_index(code, open, false);
                slice(code, open, if end == -1 { m.idx() + 160 } else { end })
            };
            if re!(r"CircleShape|RoundedCornerShape\(\s*(?:percent\s*=\s*)?50\s*\)").is_match(&args) {
                hits.push(m.idx());
            }
        }
    }
    if stack == "dart" {
        let dart = mask_strings(code, "dart");
        let budget = Budget::new();
        for m in matches(&re!(r"BoxShape\.circle"), code) {
            if budget.get() > SCAN_BUDGET {
                break;
            }

            let w = enclosing_dart_width(&dart, m.idx(), &budget);
            if let Some(w) = w
                && small(w)
            {
                hits.push(m.idx());
            }
        }

        if includes(code, w!("CircleAvatar")) {
            let radius_arg = re!(r"\s*radius\s*:\s*", "y");
            let avatar_content = re!(r"\s*(?:backgroundImage|foregroundImage|child)\s*:\s*", "y");
            let mut spent: i64 = 0;
            for m in matches(&re!(r"\bCircleAvatar\s*\("), &dart) {
                if spent > SCAN_BUDGET {
                    break;
                }
                let open = m.idx() + len(m.s()) - 1;
                let close = close_index(&dart, open, false);
                spent += (if close >= 0 { close } else { len(&dart) }) - open;
                if close < 0 {
                    continue;
                }
                let r_owned = named_call_argument(&dart, open + 1, close - 1, Some(&radius_arg));
                let r = trim(&r_owned);
                if !re!(r"^(?:\d+(?:\.\d+)?|\.\d+)$").is_match(r) || !small(to_number(r) * 2.0) {
                    continue;
                }
                if !trim(&named_call_argument(&dart, open + 1, close - 1, Some(&avatar_content))).is_empty() {
                    continue;
                }
                hits.push(m.idx());
            }
        }

        if includes(code, w!("Icons.")) {
            let size_arg = re!(r"\s*size\s*:\s*", "y");
            let mut spent: i64 = 0;
            for m in matches(&re!(r"\bIcon\s*\("), &dart) {
                if spent > SCAN_BUDGET {
                    break;
                }
                let open = m.idx() + len(m.s()) - 1;
                let close = close_index(&dart, open, false);
                spent += (if close >= 0 { close } else { len(&dart) }) - open;
                if close < 0 {
                    continue;
                }
                let icon_owned = named_call_argument(&dart, open + 1, close - 1, None);
                if !re!(r"^Icons\s*\.\s*(?:circle|fiber_manual_record)$").is_match(trim(&icon_owned)) {
                    continue;
                }
                let s_owned = named_call_argument(&dart, open + 1, close - 1, Some(&size_arg));
                let sz = trim(&s_owned);
                if !re!(r"^(?:\d+(?:\.\d+)?|\.\d+)$").is_match(sz) || !small(to_number(sz)) {
                    continue;
                }
                hits.push(m.idx());
            }
        }
    }
    hits
}

#[cfg(test)]
mod tests {
    use super::super::{Ctx, RULES};
    use crate::js::s;

    #[test]
    fn gradient_matches_agree_with_the_whole_regex() {
        let whole = crate::re!(
            r#"<MaskedView|\bShaderMask\s*\(|\.foregroundStyle\(\s*(?:LinearGradient|\.linearGradient)|\.foregroundStyle\([^)]*Gradient|\.foregroundStyle\((?:[^()]|\([^()]*\))*?\.gradient\b|background-clip:\s*text|-webkit-background-clip:\s*text|(?<![\w$-])["']?(?:WebkitBackgroundClip|backgroundClip|-webkit-background-clip)["']?\s*:\s*["'`]text["'`]|(?<![\w-])(?:tw-)?bg-clip-text(?![\w-])|\bforeground\s*:\s*\(?\s*Paint\(\s*\)(?:\s*\.\.(?!shader\b)\w+\s*=(?:[ \t]*\r?\n\s*(?=\S))?(?:[^;\n(),.\s]|[ \t]+(?!\s|\.\.)|\.(?!\.))*?(?:\((?:[^()]|\([^()]*\))*\)(?:[^;\n(),.\s]|[ \t]+(?!\s|\.\.)|\.(?!\.))*?)*?)*?\s*\.\.shader\s*=\s*\(?\s*(?:const\s+)?(?:\w+\.)?(?:(?:Linear|Radial|Sweep)Gradient\b|Gradient\.(?:linear|radial|sweep)\b)"#
        );
        let pieces = [
            ".foregroundStyle(",
            "a.b ",
            "Gradient",
            "LinearGradient",
            ".linearGradient",
            ".gradient",
            ")",
            "(",
            " ",
            "x",
            "\n",
            "<MaskedView",
            "ShaderMask(",
            "background-clip: text",
            "bg-clip-text",
            "foreground: Paint()..shader = LinearGradient",
            "..color = c",
            ";",
            "-webkit-background-clip:text",
            "backgroundClip: 'text'",
        ];
        let mut seed: u64 = 0x9e37_79b9_7f4a_7c15;
        let mut next = |n: u64| {
            seed ^= seed << 13;
            seed ^= seed >> 7;
            seed ^= seed << 17;
            seed % n
        };
        for _ in 0..20000 {
            let n = next(24) as usize;
            let text: String = (0..n).map(|_| pieces[next(pieces.len() as u64) as usize]).collect();
            let code = s(&text);
            let want: Vec<crate::js::M> = crate::js::matches(&whole, &code).collect();
            assert_eq!(super::gradient_matches(&code), want, "{text:?}");
        }
    }

    #[test]
    fn dot_badges_agree_with_the_plain_regex() {
        let pieces = [
            "<n-badge",
            "<el-badge",
            "<Badge",
            "<NBadge",
            "<Indicator",
            "<Badges",
            " dot",
            " is-dot",
            " isDot",
            "dot",
            "=\"true\"",
            "={true}",
            "=",
            " ",
            ">",
            "x",
            "\n",
            "-",
            "<a-badge dot",
            " dot=\"tru",
        ];
        let mut seed: u64 = 0x2545_f491_4f6c_dd1d;
        let mut next = |n: u64| {
            seed ^= seed << 13;
            seed ^= seed >> 7;
            seed ^= seed << 17;
            seed % n
        };
        let plain = crate::re!(
            r#"<(?:[aqvn]-badge|Badge|NBadge|Indicator)\b[^>]*?(?<=\s)dot(?:\s*=\s*(?:true|\{\s*true\s*\}|["']true["']))?(?![\w=:-])|<(?:el-badge|ElBadge)\b[^>]*?(?<=\s)(?:is-dot|isDot)(?:\s*=\s*(?:true|\{\s*true\s*\}|["']true["']))?(?![\w=:-])"#,
            "g"
        );
        for _ in 0..20000 {
            let n = next(30) as usize;
            let text: String = (0..n).map(|_| pieces[next(pieces.len() as u64) as usize]).collect();
            let code = s(&text);
            let want: Vec<i64> = crate::js::matches(&plain, &code).map(|m| m.idx()).collect();
            assert_eq!(super::dot_badges(&code), want, "{text:?}");
        }
    }

    fn run(id: &str, code: &str, stack: &str, file: &str) -> Vec<i64> {
        let rule = RULES.iter().find(|r| r.id == id).unwrap();
        let (code, file) = (s(code), s(file));
        (rule.find)(&Ctx {
            code: &code,
            stack,
            file: &file,
        })
    }

    #[test]
    fn matches_js() {
        let cases: &[(&str, &str, &str, &str, &[i64])] = &[
            (
                "slop-gradient",
                "\u{1f600} \u{130} .a { background: linear-gradient(90deg, #7c3aed, #db2777); }",
                "css",
                "src/a.css",
                &[22],
            ),
            (
                "slop-gradient",
                ".a { background: linear-gradient(90deg, #7c3aed, #db2777); }",
                "css",
                "src/BrandLogo.css",
                &[],
            ),
            (
                "slop-gradient",
                ":root { --hero-background-image: linear-gradient(#7c3aed, #db2777); }",
                "css",
                "a.css",
                &[],
            ),
            (
                "slop-gradient",
                "K\u{1f600} Circle().fill(Color.purple.gradient)",
                "swift",
                "V.swift",
                &[18],
            ),
            (
                "slop-gradient",
                "const a = <div className={cn(\"bg-gradient-to-r\", \"from-violet-600 to-fuchsia-500\")} />",
                "js",
                "a.jsx",
                &[29],
            ),
            (
                "slop-gradient",
                "<Box bgGradient=\"linear(to-r, purple.500, pink.500)\" />",
                "js",
                "a.jsx",
                &[5],
            ),
            (
                "slop-gradient",
                "<style>.x { @apply bg-gradient-to-r from-indigo-500 to-pink-500; }</style>",
                "web",
                "a.vue",
                &[12],
            ),
            (
                "gradient-text",
                "\u{1f600} .t { -webkit-background-clip: text; }",
                "css",
                "a.css",
                &[8],
            ),
            (
                "gradient-text",
                "ShaderMask(shaderCallback: (b) => g, child: Padding(padding: p, child: Text('\u{130}')))",
                "dart",
                "a.dart",
                &[0],
            ),
            (
                "gradient-text",
                "ShaderMask(shaderCallback: (b) => g, child: Image.asset('x'))",
                "dart",
                "a.dart",
                &[],
            ),
            (
                "gradient-text",
                "LinearGradient(colors: [.purple, .pink], startPoint: .leading, endPoint: .trailing).mask(Text(\"Hi \u{1f600}\"))",
                "swift",
                "a.swift",
                &[0],
            ),
            (
                "gradient-text",
                "LinearGradient(colors: c, startPoint: .a, endPoint: .b)\n  .mask(alignment: .center) { Text(\"x\") }",
                "swift",
                "a.swift",
                &[0],
            ),
            (
                "gradient-text",
                "Text(\"x\", style = TextStyle(brush = Brush.linearGradient(listOf(a, b))))",
                "kotlin",
                "a.kt",
                &[28],
            ),
            (
                "gradient-text",
                "titleView.paint.shader = LinearGradient(0f, 0f, w, 0f, a, b, Shader.TileMode.CLAMP)",
                "kotlin",
                "a.kt",
                &[0],
            ),
            (
                "gradient-text",
                "<Title order={1} variant=\"gradient\" gradient={{ from: 'indigo', to: 'cyan' }}>\u{130}</Title>",
                "js",
                "a.jsx",
                &[0],
            ),
            (
                "gradient-text",
                "val g = remember { Brush.linearGradient(listOf(a, b)) }\nText(\"x\", style = TextStyle(brush = g))",
                "kotlin",
                "a.kt",
                &[84],
            ),
            (
                "gradient-text",
                "<Box bgGradient=\"linear(to-r, a, b)\" bgClip=\"text\">x</Box>",
                "js",
                "a.jsx",
                &[37],
            ),
            ("template-theme", "\u{1f600} colors.primary = '#6200EE'", "js", "a.js", &[21]),
            ("template-theme", "a { color: #61dafb }", "css", "App.css", &[11]),
            ("template-theme", "a { color: #61dafb }", "css", "logo.css", &[]),
            (
                "template-theme",
                "ThemeData(colorSchemeSeed: Colors.deepPurple)",
                "dart",
                "a.dart",
                &[10],
            ),
            ("template-theme", "<color name=\"x\">#FF6200EE</color>", "xml", "colors.xml", &[16]),
            (
                "default-accent",
                "\u{130}\u{1f600} :root { --primary: #4f46e5; }",
                "css",
                "a.css",
                &[12],
            ),
            ("default-accent", ".btn { background: #4f46e5; }", "css", "a.css", &[0]),
            (
                "default-accent",
                "export const B = () => <button className=\"px-4 bg-indigo-600 text-white\">\u{1f600}</button>",
                "js",
                "a.jsx",
                &[48],
            ),
            (
                "default-accent",
                "<meta name=\"theme-color\" content=\"#6366f1\">",
                "web",
                "a.html",
                &[0],
            ),
            ("default-accent", "const theme = { primary: '#4f46e5' }", "js", "a.js", &[16]),
            (
                "default-accent",
                "const Btn = styled.button`\n  background: #4f46e5;\n`",
                "js",
                "a.jsx",
                &[26],
            ),
            (
                "default-accent",
                "<a href=\"/\" style=\"background-color: #7c3aed\">x</a>",
                "web",
                "a.html",
                &[12],
            ),
            ("default-accent", ".btn { background: #4f46e5; }", "css", "Icons.css", &[]),
            (
                "default-font",
                "\u{1f600} body { font-family: 'Inter', sans-serif; }",
                "css",
                "a.css",
                &[10],
            ),
            (
                "default-font",
                "body { font-family: Inter; } h1 { font-family: Fraunces; }",
                "css",
                "a.css",
                &[],
            ),
            ("default-font", "import { Inter } from 'next/font/google'", "js", "a.js", &[0]),
            (
                "default-font",
                "<link href=\"https://fonts.googleapis.com/css2?family=Inter:wght@400&family=JetBrains+Mono\">",
                "web",
                "a.html",
                &[20],
            ),
            (
                "default-font",
                "body { font: 600 1rem/1.4 \"Inter Variable\", sans-serif; }",
                "css",
                "a.css",
                &[7],
            ),
            (
                "default-font",
                "module.exports = { theme: { fontFamily: { sans: ['\u{130}nter', 'x'], display: ['Inter'] } } }",
                "js",
                "t.js",
                &[],
            ),
            (
                "default-font",
                "body { font-family: Inter; } h1 { font-family: \"\u{212a}arla\"; }",
                "css",
                "a.css",
                &[],
            ),
            (
                "default-font",
                "\u{212a}\u{1f600} h1 { font-family: \"Inter\"; }",
                "css",
                "a.css",
                &[9],
            ),
            (
                "glow-shadow",
                "\u{1f600} .a { box-shadow: 0 0 20px rgba(124, 58, 237, 0.5); }",
                "css",
                "a.css",
                &[8],
            ),
            ("glow-shadow", "<div className=\"shadow-violet-500/50\" />", "js", "a.jsx", &[16]),
            (
                "glow-shadow",
                "BoxShadow(blurRadius: 20, color: Colors.purple.withOpacity(0.5))",
                "dart",
                "a.dart",
                &[0],
            ),
            (
                "glow-shadow",
                "const s = { boxShadow: [{ offsetX: 0, blurRadius: 12, color: 'rgba(124,58,237,0.6)' }] }",
                "js",
                "a.js",
                &[12],
            ),
            (
                "glow-shadow",
                "const s = { boxShadow: [{ ...base, blurRadius: 12, color: 'rgba(124,58,237,0.6)' }] }",
                "js",
                "a.js",
                &[12],
            ),
            (
                "status-dot",
                "\u{1f600} <span className=\"h-2 w-2 rounded-full bg-green-500\" />",
                "js",
                "a.jsx",
                &[19],
            ),
            (
                "status-dot",
                "<span className=\"size-[8px] rounded-full bg-green-500\" />",
                "js",
                "a.jsx",
                &[16],
            ),
            (
                "status-dot",
                "const s = { width: 8, height: 8, borderRadius: 4 }",
                "js",
                "a.js",
                &[12],
            ),
            (
                "status-dot",
                "\u{130} .dot { width: 8px; height: 8px; border-radius: 50%; }",
                "css",
                "a.css",
                &[9],
            ),
            (
                "status-dot",
                "const Dot = styled.span`\n  width: 8px;\n  height: 8px;\n  border-radius: 4px;\n`",
                "js",
                "a.jsx",
                &[27],
            ),
            (
                "status-dot",
                "<shape android:shape=\"oval\"><size android:width=\"8dp\" android:height=\"8dp\"/></shape>",
                "xml",
                "dot.xml",
                &[0],
            ),
            (
                "status-dot",
                "Circle()\n  .fill(.green)\n  .frame(width: 8, height: 8)",
                "swift",
                "a.swift",
                &[0],
            ),
            (
                "status-dot",
                "Box(Modifier.size(8.dp).background(Color.Green, CircleShape))",
                "kotlin",
                "a.kt",
                &[12],
            ),
            (
                "status-dot",
                "CircleAvatar(radius: 4, backgroundColor: Colors.green)",
                "dart",
                "a.dart",
                &[0],
            ),
            (
                "status-dot",
                "Icon(Icons.circle, size: 10, color: Colors.green)",
                "dart",
                "a.dart",
                &[0],
            ),
            ("status-dot", "<Badge status=\"success\" text=\"ok\" />", "js", "a.jsx", &[0]),
            (
                "status-dot",
                "<span class=\"badge badge-xs badge-success\"></span>",
                "web",
                "a.html",
                &[12],
            ),
        ];
        for (id, code, stack, file, want) in cases {
            assert_eq!(run(id, code, stack, file), want.to_vec(), "{id} {code:?}");
        }
    }
}
