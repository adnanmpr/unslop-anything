#![allow(unused_variables, unused_imports, dead_code)]

use std::cell::{Cell, RefCell};
use std::collections::{HashMap, HashSet};

use indexmap::IndexMap;

use super::Ctx;
use crate::detect::helpers::*;
use crate::js::*;
use crate::re;

fn cu(x: char) -> u16 {
    x as u16
}

pub fn unverified_claim(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let re = re!(
        r#"\b(?:trusted|loved|used) by (?:over |more than )?[\d,.]+\s*[kKM]?\+?\s*(?:[A-Za-z]+\s+)?(?:teams|companies|developers|users|customers|people|businesses|engineers|startups|founders|organi[sz]ations|brands|designers|makers|members|students|marketers|subscribers|readers|clients)\b|\bjoin (?:over |more than )?[\d,.]+\s*[kKM]?\+?\s+(?:[A-Za-z]+\s+)?(?:teams|companies|developers|users|customers|people|businesses|others|creators|engineers|startups|founders|organi[sz]ations|brands|designers|makers|members|students|marketers|subscribers|readers|clients)\b|\b(?:trusted|loved|used) by (?:the world(?:\\?['\u2019])s (?:best|leading|top)\s+(?:teams|companies|developers|users|customers|people|businesses|creators)\b|(?:thousands|millions) of (?:[A-Za-z]+\s+)?(?:teams|companies|developers|users|customers|people|businesses|creators)\b|teams\s+at\b|developers everywhere\b)|\bjoin (?:thousands|millions|hundreds) of (?:[A-Za-z]+\s+)?(?:teams|companies|developers|users|customers|people|businesses|creators)\b|\b(?:trusted|loved|used) by (?:millions|thousands|hundreds|billions)\b|\b[\d,.]+\s*(?:[kK]|[mM])\+?\s+(?:[A-Za-z]+\s+)?(?:teams|companies|developers|users|customers|people|businesses|engineers|startups|founders|organi[sz]ations|brands|designers|makers|members|students|marketers|subscribers|readers|clients|downloads|installs)\b|\b[\d,.]+\+\s+(?:[A-Za-z]+\s+)?(?:teams|companies|developers|users|customers|people|businesses|engineers|startups|founders|organi[sz]ations|brands|designers|makers|members|students|marketers|subscribers|readers|clients|downloads|installs)\b|\b\d+(?:\.\d+)?(?:\s?[x×]|\s+times) (?:faster|better|more productive|cheaper)\b|(?:\bup\s+to\s+|(?<![\w.-])(?:(?:\d+(?:\.\d+)?|\.\d+)[ \t]*-[ \t]*)?)(?:0*[1-9]\d*(?:\.\d+)?|0*\.0*[1-9]\d*)\s*%\s+(?:faster|better|more\s+productive|cheaper)\b|\brated\s+\d+(?:\.\d+)?\s*\/\s*5\b|\b[1-5](?:\.\d+)?\s*\/\s*5(?![\w/])(?=(?:\s+[^\s<>{}]+){0,3}?\s+(?:stars?|ratings?|reviews?)\b)|\b\d\.\d+\s+out of 5\b|\b[1-5]\s+out of 5 stars\b|(?<![★⭐]\uFE0F?)(?:[★⭐]\uFE0F?){4,5}(?![★⭐])"#,
        "i"
    );
    let mut hits = Vec::new();
    let budget = Budget::new();
    let mut enclosing_tags: Option<EnclosingElementTracker> = None;
    let mut string_around: Option<StringLiteralFinder> = None;
    let mut star_template: Option<StarTemplateChecker> = None;
    let mut template_open: i64 = -1;
    let mut template_result = false;
    for m in matches(&re, code) {
        let mi = m.idx();
        let m0 = m.s();
        let mlen = m0.len() as i64;
        if re!(r"^[\d,.]+\s*(?:[kKmM]\+?|\+)\s").test(m0) && re!(r"\bup\s+to\s*$", "i").test(sub(code, 0.max(mi - 12), mi)) {
            continue;
        }
        if re!(r"^[★⭐]").test(m0) {
            if enclosing_tags.is_none() {
                enclosing_tags = Some(enclosing_element_tracker(code));
                string_around = Some(string_literal_finder(code));
                star_template = Some(star_template_checker(code, &budget));
            }
            let entry = enclosing_tags.as_mut().unwrap().at(mi);
            if inside_rating_input(entry.as_deref()) {
                continue;
            }
            let str = string_around.as_mut().unwrap().find(mi, mi + mlen);
            if let Some(q) = str
                && q.open != template_open
            {
                template_open = q.open;
                template_result = star_template.as_mut().unwrap().check(q);
            }
            if str.is_some() && template_result {
                continue;
            }
        }
        if re!(r"teams\s+at$", "i").test(m0) {
            let after = sub_from(code, mi + mlen);
            let next = re!(r"^\s*([A-Za-z][\w-]*(?:\.[\w-]+)*)").exec(after);
            let mut stopwords = re!(
                r"^(?:the|a|an|each|every|all|any|some|no|this|that|these|those|same|such|other|another|its|it|our|their|his|her|my|your|one|first|last|next|new|own|more|most|less|least|few|many|much|several|both|either|neither|what|which|who|whom|whose|when|where|why|how|and|or|but|if|then|than|so|as|at|by|for|from|in|into|of|on|to|with|without)$",
                "i"
            );
            match next {
                None => continue,
                Some(n) => {
                    if stopwords.test(n.g(1).unwrap_or_default()) {
                        continue;
                    }
                }
            }
        }
        hits.push(mi);
    }
    hits
}

pub fn clickable_div(ctx: &Ctx) -> Vec<i64> {
    let code_owned = lower_html_names(ctx.code, ctx.file);
    let code: &[u16] = &code_owned;
    let mut hits = Vec::new();
    let budget = Budget::new();
    let mut quoted: Vec<(i64, i64)> = Vec::new();
    let mut quoted_idx = 0usize;
    for m in matches(
        &re!(
            r"<(?:div|span|li|ul|ol|dl|dt|dd|td|th|tr|img|a|article|section|h[1-6]|p|header|footer|figure|small|strong|em|b|i|svg|mark|code|time|blockquote|abbr|cite|kbd|samp|sub|sup|del|ins|Box|Stack|HStack|VStack|Center|Text|Group|Flex|Grid|Typography|Card|Paper|Avatar|Chip|List\.Item|Card\.Body|Tabs\.Tab|Menu\.Item|Accordion\.Item)(?=[\s/>])"
        ),
        code,
    ) {
        let mi = m.idx();
        let m0 = m.s();
        let mlen = m0.len() as i64;
        while quoted_idx < quoted.len() && quoted[quoted_idx].1 <= mi {
            quoted_idx += 1;
        }
        if quoted_idx < quoted.len() && mi >= quoted[quoted_idx].0 {
            continue;
        }
        if budget.get() > SCAN_BUDGET {
            break;
        }
        let end = budgeted_tag_end(code, mi + mlen, &budget, None);
        if end == -1 {
            break;
        }
        let tag = slice(code, mi, end);
        let mut top: S = m0.to_vec();
        let mut quote_start: i64 = -1;
        {
            let mut f = |i: i64, quote: Option<u16>| {
                if quote.is_some() {
                    if quote_start == -1 {
                        quote_start = i;
                    }
                } else {
                    if quote_start != -1 {
                        quoted.push((quote_start, i));
                        quote_start = -1;
                    }
                    top.extend(ch_str(code, i));
                }
            };
            walk_tag(code, mi + mlen, Some(&mut f), None);
        }
        if quote_start != -1 {
            quoted.push((quote_start, if end == -1 { code.len() as i64 } else { end }));
        }
        let handlers = match_all(
            &top,
            &re!(
                r"\s(?:(on[cC]lick\$?|@click|v-on:click|x-on:click|on:click|wire:click)((?:\.[\w-]+|\|\w+)*)|\(click\))\s*=",
                "g"
            ),
        );
        if handlers.is_empty() {
            continue;
        }
        let clicked_elsewhere = |h: &M| {
            let name = h.g(1);
            (name.is_some_and(|n| eq(n, "@click")) || name.is_some_and(|n| eq(n, "x-on:click")))
                && re!(r"\.(?:outside|away)(?![\w-])").test(&h.g(2).map_or_else(|| s("undefined"), <[u16]>::to_vec))
        };
        if handlers.iter().all(clicked_elsewhere) {
            continue;
        }
        if re!(r"^<a\b").test(&tag) && re!(r"(?:^|[\s{:[])(?:href|attr\.href|routerLink)\]?\s*=").test(&top) {
            continue;
        }
        if re!(r"^<(?:Box|Stack|HStack|VStack|Center|Text|Group|Flex|Grid|Typography|Card|Paper|Avatar|Chip)\b").test(&tag)
            && re!(r"\s(?:component|as)\s*=").test(&top)
            && !re!(r"\s(?:component|as)\s*=[^<>]*?\{\s*\.\.\.").test(&tag)
            && (re!(r#"\s(?:component|as)\s*=\s*(?:["'`]button["'`]|\{\s*["'`]button["'`]\s*\})"#).test(&tag)
                || re!(r"\s(?:component|as)\s*=\s*\{\s*(?:\w*(?:Button|ButtonBase|Link)|CardActionArea|\w+\.button)\s*\}").test(&tag)
                || (re!(r#"\s(?:component|as)\s*=\s*(?:["'`]a["'`]|\{\s*["'`]a["'`]\s*\})"#).test(&tag) && re!(r"\shref\s*=").test(&top)))
        {
            continue;
        }
        let own: RefCell<S> = RefCell::new(S::new());
        let names: RefCell<S> = RefCell::new(S::new());
        let role_value = Cell::new(false);
        {
            let tag_ref: &[u16] = &tag;
            let mut on_own = |i: i64, quote: Option<u16>| {
                let cc = ch(tag_ref, i);
                if quote.is_some() {
                    if role_value.get() || cc == quote {
                        own.borrow_mut().extend(ch_str(tag_ref, i));
                    }
                    return;
                }
                if cc == Some(cu('"')) || cc == Some(cu('\'')) {
                    role_value.set(re!(r"(?<![\w-])(?:role|aria-hidden)\s*=\s*$").test(&own.borrow()));
                }
                own.borrow_mut().extend(ch_str(tag_ref, i));
                names.borrow_mut().extend(ch_str(tag_ref, i));
            };
            let mut on_expr = |open: i64, close: i64| {
                if re!(r"(?<![\w-])(?:role|aria-hidden)\s*=\s*\{$").test(&own.borrow()) {
                    own.borrow_mut().extend_from_slice(sub(tag_ref, open, close));
                }
                own.borrow_mut().push(cu('}'));
                names.borrow_mut().push(cu('}'));
            };
            walk_tag(tag_ref, mlen, Some(&mut on_own), Some(&mut on_expr));
        }
        let own = own.into_inner();
        let names = names.into_inner();
        if re!(r#"(?<![\w-])role\s*=\s*["'{`]*\s*(?:button|link|checkbox|menuitem(?:checkbox|radio)?|option|radio|switch|tab|textbox|combobox|gridcell|searchbox|slider|spinbutton|treeitem|listbox|menu|menubar|tablist|radiogroup|tree|treegrid|grid)(?![\w-])"#, "i").test(&own)
            && re!(r"(?<![\w-])tab[iI]ndex\s*=").test(&names)
        {
            continue;
        }
        if is_empty_backdrop(code, sub_from(m0, 1), end, &own) {
            continue;
        }
        hits.push(mi);
    }
    hits
}

fn keeps_focus_style(around: &[u16]) -> bool {
    let without_match = replace(
        around,
        &mut re!(r"(?<![\w:-])(?:[\w-]+:)*!?outline-(?:none|hidden|0)(?![\w./-])!?", "g"),
        w!(""),
    );
    let without_removals = replace(
        &without_match,
        &mut re!(
            r"(?<![\w:-])(?:[\w-]+:)*(?:focus|focus-visible):!?(?:ring-(?:0|transparent)|shadow-none|border-(?:transparent|0|none)|outline-0)(?![\w.-])!?",
            "g"
        ),
        w!(""),
    );
    let without_removals = replace(
        &without_removals,
        &mut re!(
            r#"(?<![\w:-])(?:[\w-]+:)*(?:focus|focus-visible):(?:-?z-|ring-offset-|cursor-|placeholder-)[^\s"'`]+"#,
            "g"
        ),
        w!(""),
    );
    re!(r"\b(?:focus|focus-visible|focus-within|group-focus-visible|peer-focus-visible):|data-\[(?:highlighted|selected|focus|focused)|aria-selected:|data-\[state=").test(&without_removals)
}

struct FocusTag {
    at: i64,
    close: i64,
    kept: Option<bool>,
}

struct CssRuleEntry {
    prelude: S,
    conditions: Vec<S>,
    parts: Vec<S>,
    body: S,
    start: i64,
    end: i64,
}

fn rule_at(css_rules: &[CssRuleEntry], at: i64) -> Option<usize> {
    let mut lo = 0usize;
    let mut hi = css_rules.len();
    while lo < hi {
        let mid = (lo + hi) >> 1;
        if css_rules[mid].start <= at {
            lo = mid + 1;
        } else {
            hi = mid;
        }
    }
    if lo == 0 {
        return None;
    }
    let r = &css_rules[lo - 1];
    if at < r.end { Some(lo - 1) } else { None }
}

fn last_match(tail: &[u16], re: Re) -> Option<M> {
    match_all(tail, &re).pop()
}

fn restores_outline(code: &[u16], at: i64, end: i64) -> bool {
    let tail = slice(code, at + 1, end);
    let later = re!(r"(?<![\w-])outline\s*:\s*([^;]*)", "i").exec(&tail);
    if let Some(l) = &later {
        let g1 = l.g(1).unwrap_or_default();
        if re!(r"\b(?:solid|dashed|dotted|double|groove|ridge|inset|outset|auto)\b", "i").test(g1)
            && !re!(r"^(?:0+(?:\.0*)?|\.0+)(?:[a-z]+)?(?![\w.])|\btransparent\b", "i").test(g1)
        {
            return true;
        }
    }
    let style = last_match(&tail, re!(r"(?<![\w-])outline-style\s*:\s*([^;]*)", "gi"));
    match &style {
        None => return false,
        Some(st) => {
            if !re!(r"\b(?:solid|dashed|dotted|double|groove|ridge|inset|outset|auto)\b", "i").test(st.g(1).unwrap_or_default()) {
                return false;
            }
        }
    }
    let width = last_match(&tail, re!(r"(?<![\w-])outline-width\s*:\s*([^;]*)", "gi"));
    let mut zero_width = re!(r"outline\s*:\s*[0.]|outline-?width", "iy");
    zero_width.last_index = at as usize;
    let zero = match &width {
        Some(wd) => re!(r"^(?:0+(?:\.0*)?|\.0+)(?:[a-z]+)?(?![\w.])").test(trim(wd.g(1).unwrap_or_default())),
        None => zero_width.test(code),
    };
    if zero {
        return false;
    }
    let color = last_match(&tail, re!(r"(?<![\w-])outline-color\s*:\s*([^;]*)", "gi"));
    if let Some(cl) = &color
        && re!(r"\btransparent\b", "i").test(cl.g(1).unwrap_or_default())
    {
        return false;
    }
    true
}

fn polyfilled(s: &[u16]) -> bool {
    re!(r"(?:\.js-focus-visible|\[data-js-focus-visible\])(?![\w-])").test(s)
        && re!(r":not\((?:[^)]*,)?\s*(?:\.focus-visible(?![\w-])|\[data-focus-visible-added\])\s*(?:,[^)]*)?\)").test(s)
}

pub fn focus_removed(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let mut hits = Vec::new();
    let calls = tailwind_call_scopes(code);
    let mut call_state = CallState { next: 0 };
    let mut lt: i64 = -1;
    let mut next_lt = index_of(code, w!("<"));
    let mut tag: Option<FocusTag> = None;
    for m in matches(
        &re!(r#"["'`][^"'`\n]*(?<![\w/-])outline-(?:none|hidden|0)(?![\w./-])[^"'`\n]*["'`]"#),
        code,
    ) {
        let mi = m.idx();
        let mlen = m.s().len() as i64;
        let call = call_holding(&calls, mi, &mut call_state);
        let kept;
        if let Some(call) = call {
            if call.memo.get().is_none() {
                call.memo.set(Some(keeps_focus_style(sub(code, call.open, call.end))));
            }
            kept = call.memo.get().unwrap();
        } else {
            while next_lt != -1 && next_lt < mi {
                lt = next_lt;
                next_lt = index_of_from(code, w!("<"), lt + 1);
            }
            if tag.as_ref().is_none_or(|t| t.at != lt) {
                let name = if lt == -1 {
                    None
                } else {
                    re!(r"^<[A-Za-z][\w:.-]*").exec(sub(code, lt, lt + 80))
                };
                tag = Some(FocusTag {
                    at: lt,
                    close: match &name {
                        Some(n) => tag_end(code, lt + n.s().len() as i64, None),
                        None => -1,
                    },
                    kept: None,
                });
            }
            let t = tag.as_mut().unwrap();
            if t.close > mi {
                if t.kept.is_none() {
                    t.kept = Some(keeps_focus_style(sub(code, lt, t.close + 1)));
                }
                kept = t.kept.unwrap();
            } else {
                kept = keeps_focus_style(sub(code, 0.max(mi - 400), mi + mlen + 400));
            }
        }
        if !kept {
            hits.push(mi);
        }
    }
    let mut removals: Vec<i64> = Vec::new();
    for m in matches(
        &re!(
            r#"(?<![\w$-])(["']?)outline\1\s*:\s*(?:["'`]?none["'`]?|["'`]?(?:0+(?:\.0*)?|\.0+)(?:[a-z]+)?(?![\w.])["'`]?)"#,
            "i"
        ),
        code,
    ) {
        removals.push(m.idx());
    }
    for m in matches(
        &re!(
            r#"(?:(?<![\w-])outline-style|(?<![\w$])(["']?)outlineStyle\1)\s*:\s*["'`]?none\b["'`]?"#,
            "i"
        ),
        code,
    ) {
        removals.push(m.idx());
    }
    for m in matches(
        &re!(
            r#"(?:(?<![\w-])outline-width|(?<![\w$])(["']?)outlineWidth\1)\s*:\s*["'`]?(?:0+(?:\.0*)?|\.0+)(?:[a-z]+)?(?![\w.])["'`]?"#,
            "i"
        ),
        code,
    ) {
        removals.push(m.idx());
    }
    if stack == "js" || stack == "web" {
        for m in matches(
            &re!(
                r#"(?<![\w-])(?:outline|outlineStyle)\s*=\s*(?:["']none["']|\{\s*["'`]none["'`]\s*\})|(?<![\w-])(?:outline|outlineWidth)\s*=\s*(?:["']0(?:px)?["']|\{\s*(?:0|["'`]0(?:px)?["'`])\s*\})"#
            ),
            code,
        ) {
            removals.push(m.idx());
        }
    }
    let sheets = stylesheets(code, stack);
    let mut css_rules: Vec<CssRuleEntry> = Vec::new();
    if !sheets.iter().any(|sheet| nests_rules(&sheet.text)) {
        for sheet in &sheets {
            for r in style_rules(&sheet.text, false) {
                css_rules.push(CssRuleEntry {
                    parts: split_css_value(&r.prelude, ','),
                    body: slice(&sheet.text, r.start, r.end),
                    start: sheet.offset + r.start,
                    end: sheet.offset + r.end,
                    prelude: r.prelude,
                    conditions: r.conditions,
                });
            }
        }
    }
    let mut mixins: IndexMap<S, S> = IndexMap::new();
    for r in &css_rules {
        let name = replace(&r.prelude, &mut re!(r"^@mixin\s+"), w!(""));
        let name = replace(&name, &mut re!(r"\s*\([\s\S]*$"), w!(""));
        let name = trim(&name).to_vec();
        if !mixins.contains_key(&name) {
            mixins.insert(name, r.body.clone());
        }
    }
    let mut unreplaced_removal_rules: HashSet<usize> = HashSet::new();
    for &at in &removals {
        let Some(ri) = rule_at(&css_rules, at) else { continue };
        let rule = &css_rules[ri];
        if rule.parts.iter().all(|s| includes(s, w!(":focus"))) && draws_focus_indicator(&rule.body, &mixins) {
            continue;
        }
        if restores_outline(code, at, rule.end) {
            continue;
        }
        unreplaced_removal_rules.insert(ri);
    }
    let mut visible_for: IndexMap<S, IndexMap<S, Vec<S>>> = IndexMap::new();
    for (ri, r) in css_rules.iter().enumerate() {
        if unreplaced_removal_rules.contains(&ri) {
            continue;
        }
        for s in &r.parts {
            if !re!(r"(?<!:not\():focus-visible").test(s) {
                continue;
            }
            let target = focus_target(s, true);
            let key = if re!(r"^(?:(?:html|body|\*:root) )?\*$").test(&target) {
                w!("*").to_vec()
            } else {
                target
            };
            visible_for
                .entry(key)
                .or_default()
                .insert(join(&r.conditions, w!("\n")), r.conditions.clone());
        }
    }
    let covers = |key: &[u16], rule: &CssRuleEntry| -> bool {
        match visible_for.get(key) {
            None => false,
            Some(map) => map
                .values()
                .any(|conditions| conditions.iter().all(|c| rule.conditions.iter().any(|rc| rc == c))),
        }
    };
    let file_has_focus_visible = re!(r"focus-visible").test(code);
    for &at in &removals {
        let Some(ri) = rule_at(&css_rules, at) else {
            if !file_has_focus_visible {
                hits.push(at);
            }
            continue;
        };
        let rule = &css_rules[ri];
        if rule.parts.iter().all(|s| includes(s, w!(":focus"))) && draws_focus_indicator(&rule.body, &mixins) {
            continue;
        }
        if restores_outline(code, at, rule.end) {
            continue;
        }
        if covers(w!("*"), rule)
            || rule.parts.iter().all(|s| {
                re!(r":not\((?:[^)]*,)?\s*:focus-visible\s*(?:,[^)]*)?\)").test(s) || polyfilled(s) || covers(&focus_target(s, false), rule)
            })
        {
            continue;
        }
        hits.push(at);
    }
    for m in apply_directives(code, stack) {
        let at = search(&m.text, &re!(r"(?<![\w/-])outline-(?:none|hidden|0)(?![\w./-])"));
        if at == -1 {
            continue;
        }
        let open = last_index_of_from(code, w!("{"), m.index);
        let close = index_of_from(code, w!("}"), m.index);
        let sel = slice(code, last_index_of_from(code, w!("}"), open) + 1, open);
        let region = if close == -1 {
            slice_from(code, open + 1)
        } else {
            slice(code, open + 1, close)
        };
        let applied_parts: Vec<S> = match_all(&region, &re!(r"@apply\b([^;{}]*)", "g"))
            .iter()
            .map(|a| a.g(1).map_or_else(|| s("undefined"), <[u16]>::to_vec))
            .collect();
        let applied = join(&applied_parts, w!(" "));
        if keeps_focus_style(&applied) {
            continue;
        }
        if re!(r":focus").test(&sel) && re!(r"(?<![\w:-])(?:ring|border|shadow|outline)-(?!none\b|0\b|hidden\b|offset)").test(&applied) {
            continue;
        }
        hits.push(m.index + at);
    }
    hits
}

pub fn img_no_alt(ctx: &Ctx) -> Vec<i64> {
    let code_owned = lower_html_names(ctx.code, ctx.file);
    let code: &[u16] = &code_owned;
    let stack = ctx.stack;
    let file = ctx.file;
    let mut hits = Vec::new();
    let evaluates_brace_attrs = stack == "js" || re!(r"\.(?:svelte|astro)$", "i").test(file);
    let budget = Budget::new();
    for m in matches(
        &re!(
            r"<(?:img|enhanced:img|Image|Picture|NuxtImg|NuxtPicture|nuxt-img|nuxt-picture|v-img|VImg|b-img|b-img-lazy|BImg|ion-img|IonImg|q-img|QImg|el-image|ElImage|StaticImage|GatsbyImage|p-image|n-image|NImage|a-image|AImage|t-image|TImage|van-image|VanImage|amp-img|AmpImg|AvatarImage|AvatarPrimitive\.Image|Avatar\.Image|Avatar|CardMedia|CldImage|LazyLoadImage|input)(?=[\s/>])"
        ),
        code,
    ) {
        if budget.get() > SCAN_BUDGET {
            break;
        }
        let mi = m.idx();
        let mlen = m.s().len() as i64;
        let end = budgeted_tag_end(code, mi, &budget, None);
        let tag = if end == -1 { slice_from(code, mi) } else { slice(code, mi, end) };
        let rn_file = re!(r#"\breact-native\b|\bStyleSheet\.create\b|\bfrom\s+["']expo-image["']"#).test(code);
        let rn_source = stack != "web" && rn_file && re!(r"\ssource\s*=").test(&tag);
        if (starts_with(&tag, w!("<Image")) || starts_with(&tag, w!("<Picture"))) && !re!(r"\ssrc\s*=").test(&tag) && !rn_source {
            continue;
        }
        if starts_with(&tag, w!("<Avatar.Image")) && re!(r"\ssource\s*=").test(&tag) && !re!(r"\ssrc\s*=").test(&tag) {
            continue;
        }
        if starts_with(&tag, w!("<Avatar")) && !starts_with(&tag, w!("<Avatar.")) && !re!(r"\ssrc\s*=").test(&tag) {
            continue;
        }
        if starts_with(&tag, w!("<CardMedia")) && !re!(r#"\scomponent\s*=\s*(?:"img"|'img'|\{\s*["'`]img["'`]\s*\})"#).test(&tag) {
            continue;
        }
        if starts_with(&tag, w!("<input"))
            && !re!(r#"\stype\s*=\s*(?:"image"|'image'|\{\s*["'`]image["'`]\s*\}|image(?![\w-]))"#, "i").test(&tag)
        {
            continue;
        }
        let raw_stripped = replace(&tag, &mut re!(r#"=\s*(?:"[^"]*"|'[^']*')"#, "g"), w!("=\"\""));
        let stripped = if evaluates_brace_attrs {
            replace(&raw_stripped, &mut re!(r"\salt\s*=\s*\{\s*undefined\s*\}(?=[\s/>]|$)", "g"), w!(""))
        } else {
            raw_stripped
        };
        let mut has_alt_shorthand = false;
        let mut has_spread = false;
        {
            let tag_ref: &[u16] = &tag;
            let mut on_expr = |open: i64, close: i64| {
                let expression = trim(sub(tag_ref, open, close));
                let before = trim_end(sub(tag_ref, 0, open - 1));
                if eq(expression, "alt") && !ends_with(before, w!("=")) {
                    has_alt_shorthand = true;
                }
                if starts_with(expression, w!("...")) {
                    has_spread = true;
                }
            };
            walk_tag(tag_ref, mlen, None, Some(&mut on_expr));
        }
        let alt_undefined = (evaluates_brace_attrs
            && re!(r#"[\s:]alt\s*=\s*\{\s*(?:undefined|null|(["'`])\s+\1)\s*\}(?![\w])"#).test(&tag))
            || (stack == "web" && re!(r#"\s(?:v-bind)?:alt\s*=\s*(?:"\s*(?:undefined|null)\s*"|'\s*(?:undefined|null)\s*')"#).test(&tag))
            || re!(r#"[\s:]alt\s*=\s*["']\s+["']"#).test(&tag);
        let has_alt = (!alt_undefined && re!(r"[\s:\[.]alt\]?\s*=").test(&stripped))
            || has_alt_shorthand
            || has_spread
            || (stack == "web"
                && re!(r#"\bv-bind\s*=\s*(?:"[^"]*\{\s*[^"]*\balt\s*(?::|[,}])[^"]*"|'[^']*\{\s*[^']*\balt\s*(?::|[,}])[^']*')"#)
                    .test(&tag))
            || (stack == "web" && re!(r#"(?<![\w:-])v-bind\s*=\s*(?:"\s*[^\s"{][^"]*"|'\s*[^\s'{][^']*')"#).test(&tag))
            || (stack == "web" && re!(r"\s:?alt(?=[\s/>]|$)").test(&stripped))
            || (rn_source && re!(r"\saccessibilityLabel\s*=").test(&tag))
            || avatar_name(&tag, code);
        let role_attr = re!(r#"(?<=\s)role\s*=\s*("[^"]*"|'[^']*'|\{[^}]*\}|[^\s/>"'{=]+)"#, "i").exec(&tag);
        let decorative = role_attr.as_ref().is_some_and(|r| {
            re!(r#"^\s*(?:"\s*(?:presentation|none)\s*"|'\s*(?:presentation|none)\s*'|\{\s*["'`]\s*(?:presentation|none)\s*["'`]\s*\}|(?:presentation|none))\s*$"#, "i")
                .test(r.g(1).unwrap_or_default())
        });
        let hidden_from_at = re!(r#"\baccessible\s*=\s*\{\s*false\s*\}|\bimportantForAccessibility\s*=\s*["']no["']|\baccessibilityElementsHidden\b|\baccessibilityHidden\s*\(\s*true\s*\)"#).test(&tag);
        if !has_alt && !decorative && !(rn_source && hidden_from_at) && !has_image_aria_alternative(&tag, mlen, stack) {
            hits.push(mi);
        }
    }
    hits
}

fn empty_label() -> Re {
    re!(r#"^(?:null|undefined|false|(["'`])\s*\1)$"#)
}

fn attr_value(v: &[u16]) -> S {
    replace(v, &mut re!(r#"^[{"'\s]+|[}"'\s]+$"#, "g"), w!(""))
}

fn label_key(v: &[u16]) -> S {
    let literal = re!(r#"^\{\s*(["'`])([^"'`]*)\1\s*\}$"#).exec(trim(v));
    if let Some(l) = literal {
        return cat(&[w!("lit:"), l.g(2).unwrap_or_default()]);
    }
    let prefix: &[u16] = if re!(r"^\s*\{").test(v) { w!("expr:") } else { w!("lit:") };
    cat(&[prefix, &attr_value(v)])
}

fn has_label_value(value: &[u16], bound: bool) -> bool {
    let literal = re!(r#"^(?:"([^"]*)"|'([^']*)')"#).exec(value);
    let inner: S = trim(literal.as_ref().and_then(|l| l.g(1).or(l.g(2))).unwrap_or_default()).to_vec();
    let jsx = re!(r"^\{\s*([^{}]*?)\s*\}").exec(value);
    if let Some(j) = &jsx {
        let inner_jsx = trim(j.g(1).unwrap_or_default());
        if inner_jsx.is_empty() || empty_label().test(inner_jsx) {
            return false;
        }
        let jsx_literal = re!(r#"^(["'`])([^"'`]*)\1$"#).exec(inner_jsx);
        if let Some(jl) = &jsx_literal
            && trim(jl.g(2).unwrap_or_default()).is_empty()
        {
            return false;
        }
    }
    !value.is_empty() && (literal.is_none() || (!inner.is_empty() && (!bound || !empty_label().test(&inner))))
}

fn statically_hidden(attrs: &[u16]) -> bool {
    let mut own = own_tag_attribute_scanner(attrs, 0);
    for m in matches(&re!(r#"(?<=\s)v-(?:if|show)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))"#), attrs) {
        if !own.own(m.idx()) {
            continue;
        }
        let value = trim(m.g(1).or(m.g(2)).or(m.g(3)).unwrap_or_default());
        if eq(value, "0") || empty_label().test(value) {
            return true;
        }
    }
    false
}

fn has_quasar_label_slot(code: &[u16], attrs: &[u16], mut from: i64, budget: &Budget) -> bool {
    let Some(prop) = own_tag_attribute(
        attrs,
        &re!(r#"(?<=\s)(v-bind:|:)?(?:label-slot|labelSlot)(?=[\s=/]|$)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?"#),
    ) else {
        return false;
    };
    let value = trim(prop.g(2).or(prop.g(3)).or(prop.g(4)).unwrap_or_default()).to_vec();
    let rejected = if prop.g(1).is_some_and(|g| !g.is_empty()) {
        !eq(&value, "true")
    } else {
        !value.is_empty() && !eq(&value, "label-slot")
    };
    if rejected {
        return false;
    }
    let mut tags = re!(r"<(\/?)([A-Za-z][\w:.-]*)(?=[\s/>])", "g");
    let mut open: Vec<S> = Vec::new();
    let mut visible_from: i64 = -1;
    let mut hidden_depth: i64 = -1;
    let mut visible: Vec<S> = Vec::new();
    tags.last_index = from as usize;
    while budget.get() <= SCAN_BUDGET {
        let Some(t) = tags.exec(code) else { break };
        let start = tags.last_index as i64;
        let end = budgeted_tag_end(code, start, budget, None);
        budget.add(start - from);
        if end == -1 || budget.get() > SCAN_BUDGET {
            return false;
        }
        from = end + 1;
        tags.last_index = (end + 1) as usize;
        let t1 = t.g(1).unwrap_or_default();
        let t2 = t.g(2).unwrap_or_default().to_vec();
        if !t1.is_empty() {
            if open.pop().as_deref() != Some(t2.as_slice()) {
                return false;
            }
            if open.len() as i64 == hidden_depth {
                visible_from = end + 1;
                hidden_depth = -1;
            }
            if visible_from != -1 && open.is_empty() {
                visible.push(slice(code, visible_from, t.idx()));
                let body = join(&visible, w!(" "));
                return re!(r"\S").test(&shown_text(&body, Some(budget)))
                    || matches(&re!(r"\{\{([\s\S]*?)\}\}"), &body).collect::<Vec<M>>().iter().any(|m| {
                        let expr = trim(m.g(1).unwrap_or_default());
                        !expr.is_empty() && !empty_label().test(expr)
                    });
            }
        } else if !is(code, end - 1, '/') && !void_tag().test(&t2) {
            if open.is_empty() && eq(&t2, "template") {
                let slot_attrs = slice(code, start, end);
                if own_tag_attribute(&slot_attrs, &re!(r"(?<=\s)(?:#|v-slot:)label(?=[\s=]|$)")).is_some()
                    && !statically_hidden(&slot_attrs)
                {
                    visible_from = end + 1;
                }
            } else if visible_from != -1 && hidden_depth == -1 && statically_hidden(sub(code, start, end)) {
                visible.push(slice(code, visible_from, t.idx()));
                hidden_depth = open.len() as i64;
            }
            open.push(t2);
        }
    }
    false
}

pub fn placeholder_label(ctx: &Ctx) -> Vec<i64> {
    let code_owned = lower_html_names(ctx.code, ctx.file);
    let code: &[u16] = &code_owned;
    let _pin = crate::js::pin(code);
    let placeholder_attr = re!(r"(?:[\s:]placeholder|\[(?:attr\.)?placeholder\])\s*=");
    let mantine_text = matches(&re!(r#"import\s*\{([^{}]*)\}\s*from\s*["']@mantine\/core["']"#), code)
        .collect::<Vec<M>>()
        .iter()
        .any(|m| re!(r"\bTextInput\b").test(m.g(1).unwrap_or_default()));
    let vue_input_names = "el-input|ElInput|q-input|QInput|a-input|AInput|n-input|NInput|InputText";
    let field_names = format!(
        "input|textarea|Input|Textarea|Field(?:\\.Input)?|FastField|NumberInput|PasswordInput|DateInput|TimeInput|Input\\.(?:TextArea|Search)|TextareaAutosize|InputBase|OutlinedInput|FilledInput|InputTextarea|TextField|v-text-field|VTextField|v-textarea|VTextarea|{}{}",
        vue_input_names,
        if mantine_text { "|TextInput" } else { "" }
    );
    let mut labelled_by: HashSet<S> = HashSet::new();
    let mut wrapped: Vec<(i64, i64)> = Vec::new();
    for m in matches(&re!(r"<([lL]abel|FieldLabel|FormLabel|InputLabel)(?=[\s/>])"), code) {
        let mi = m.idx();
        let tag_close = tag_end(code, mi + m.s().len() as i64, None);
        let open_tag = if tag_close == -1 {
            slice_from(code, mi)
        } else {
            slice(code, mi, tag_close)
        };
        let for_attr = re!(r#"\s:?(?:htmlFor|for)\s*=\s*("[^"]+"|'[^']+'|\{[^{}]+\})"#).exec(&open_tag);
        if let Some(f) = &for_attr {
            labelled_by.insert(label_key(f.g(1).unwrap_or_default()));
        }
        if tag_close == -1 || is(code, tag_close - 1, '/') {
            continue;
        }
        let close = index_of_from(code, &cat(&[w!("</"), m.g(1).unwrap_or_default(), w!(">")]), tag_close + 1);
        if close != -1 {
            wrapped.push((mi, close));
        }
    }
    let field_budget = Budget::new();
    let field_re = Re::new(&s(&format!("<(?:{field_names})(?=[\\s/>])")), "");
    for m in matches(&re!(r"<(FormControl|FormItem|Field\.Root|Field|mat-form-field)(?=[\s/>])"), code) {
        if field_budget.get() > SCAN_BUDGET {
            break;
        }
        let mi = m.idx();
        let tag_close = budgeted_tag_end(code, mi + m.s().len() as i64, &field_budget, None);
        if tag_close == -1 || is(code, tag_close - 1, '/') {
            continue;
        }
        let mut depth = 1;
        let mut close: i64 = -1;
        let name = m.g(1).unwrap_or_default();
        let escaped = replace_str(name, w!("."), w!("\\."));
        let inner_re = Re::new(&cat(&[w!("<(/?)"), &escaped, w!("(?=[\\s/>])")]), "");
        for t in matches(&inner_re, sub_from(code, tag_close)) {
            if field_budget.get() > SCAN_BUDGET {
                break;
            }
            if t.g(1).is_some_and(|g| !g.is_empty()) {
                depth -= 1;
                if depth == 0 {
                    close = tag_close + t.idx();
                    break;
                }
            } else {
                let end = budgeted_tag_end(code, tag_close + t.idx() + t.s().len() as i64, &field_budget, None);
                if end != -1 && !is(code, end - 1, '/') {
                    depth += 1;
                }
            }
        }
        field_budget.add((if close == -1 { code.len() as i64 } else { close }) - tag_close);
        if close == -1 {
            continue;
        }
        let body = sub(code, tag_close, close);
        if !re!(r"<(?:FormLabel|Field\.Label|mat-label|InputLabel|Label)(?=[\s/>])").test(body) {
            continue;
        }
        let fields: Vec<M> = matches(&field_re, body)
            .filter(|f| placeholder_attr.is_match(sub(body, f.idx(), tag_end(body, f.idx() + f.s().len() as i64, None))))
            .collect();
        if fields.len() == 1 {
            wrapped.push((mi, close));
        }
    }
    for m in matches(&re!(r"<(ion-item|IonItem)(?=[\s/>])", "g"), code) {
        if field_budget.get() > SCAN_BUDGET {
            break;
        }
        let mi = m.idx();
        let tag_close = budgeted_tag_end(code, mi + m.s().len() as i64, &field_budget, None);
        if tag_close == -1 || is(code, tag_close - 1, '/') {
            continue;
        }
        let close = index_of_from(code, &cat(&[w!("</"), m.g(1).unwrap_or_default(), w!(">")]), tag_close + 1);
        field_budget.add(if close == -1 { code.len() as i64 } else { close - tag_close });
        if close != -1 && re!(r"<(?:ion-label|IonLabel)(?=[\s/>])").test(sub(code, tag_close, close)) {
            wrapped.push((mi, close));
        }
    }
    let form_items = re!(
        r"<(Form\.Item|FormItem|Field|el-form-item|ElFormItem|a-form-item|AFormItem|n-form-item|NFormItem|t-form-item|TFormItem|Input\.Wrapper)(?=[\s/>])",
        "g"
    );
    let vue_controls = "(?:el|a|n|t)-(?:select|date-picker|time-picker|input-number|cascader|switch|checkbox(?:-group)?|radio(?:-group)?|slider)|(?:El|A|N|T)(?:Select|DatePicker|TimePicker|InputNumber|Cascader|Switch|Checkbox(?:Group)?|Radio(?:Group)?|Slider)";
    let bound_form_fields = Re::new(&s(&format!("<(?:{field_names}|select|{vue_controls})(?=[\\s/>])")), "");
    for m in matches(&form_items, code) {
        if field_budget.get() > SCAN_BUDGET {
            break;
        }
        let mi = m.idx();
        let tag_close = budgeted_tag_end(code, mi + m.s().len() as i64, &field_budget, None);
        if tag_close == -1 || is(code, tag_close - 1, '/') {
            continue;
        }
        let tag = sub(code, mi, tag_close);
        let Some(label) = own_tag_attribute(tag, &re!(r"(?<=\s)(v-bind:|:)?label\s*=\s*")) else {
            continue;
        };
        let label_bound = label.g(1).is_some_and(|g| !g.is_empty());
        if !has_label_value(sub_from(tag, label.idx() + label.s().len() as i64), label_bound) {
            continue;
        }
        let close = index_of_from(code, &cat(&[w!("</"), m.g(1).unwrap_or_default(), w!(">")]), tag_close + 1);
        field_budget.add(if close == -1 { code.len() as i64 } else { close - tag_close });
        if close == -1 {
            continue;
        }
        if label_bound {
            let body = sub(code, tag_close + 1, close);
            let mut fields = matches(&bound_form_fields, body);
            if fields.next().is_none() || fields.next().is_some() {
                continue;
            }
            let nested = matches(&form_items, body).collect::<Vec<M>>().iter().any(|f| {
                field_budget.get() > SCAN_BUDGET
                    || !is(
                        body,
                        budgeted_tag_end(body, f.idx() + f.s().len() as i64, &field_budget, None) - 1,
                        '/',
                    )
            });
            if nested {
                continue;
            }
        }
        wrapped.push((mi, close));
    }
    let mut hits = Vec::new();
    let budget = Budget::new();
    let mut label_attr = re!(
        r"(?:(?:v-bind:|:)?aria-label(?:ledby)?|\[attr\.aria-label(?:ledby)?\]|((?:v-bind:|:)?label))\s*=",
        "y"
    );
    let main_re = Re::new(
        &s(&format!(
            "<(?:{field_names}|IonInput|IonTextarea|ion-input|ion-textarea)(?=[\\s/>])"
        )),
        "",
    );
    for m in matches(&main_re, code) {
        if budget.get() > SCAN_BUDGET {
            break;
        }
        let mi = m.idx();
        let m0 = m.s();
        let mlen = m0.len() as i64;
        let end = budgeted_tag_end(code, mi, &budget, None);
        let tag = if end == -1 { slice_from(code, mi) } else { slice(code, mi, end) };
        if !placeholder_attr.is_match(&tag) {
            continue;
        }
        let component = !eq(m0, "<input") && !eq(m0, "<textarea");
        let quasar_input = re!(r"^<(?:q-input|QInput)$").test(m0);
        let uses_label_prop = component && !re!(r"^<(?:el-input|ElInput|a-input|AInput|n-input|NInput|InputText)$").test(m0);
        let mut labelled = false;
        let mut previous: Option<u16> = None;
        {
            let tag_ref: &[u16] = &tag;
            let ws = re!(r"\s");
            let mut f = |i: i64, quote: Option<u16>| {
                if labelled || ws.is_match(&ch_str(tag_ref, i)) {
                    return;
                }
                let after_equals = previous == Some(cu('='));
                previous = ch(tag_ref, i);
                if quote.is_some() || after_equals || !ws.is_match(&ch_str(tag_ref, i - 1)) {
                    return;
                }
                label_attr.last_index = i as usize;
                let attr = label_attr.exec(tag_ref);
                if let Some(a) = &attr {
                    let a1 = a.g(1);
                    if a1.is_none()
                        || (uses_label_prop
                            && (!quasar_input
                                || has_label_value(
                                    trim_start(sub_from(tag_ref, i + a.s().len() as i64)),
                                    !a1.is_some_and(|g| eq(g, "label")),
                                )))
                    {
                        labelled = true;
                    }
                }
            };
            walk_tag(tag_ref, mlen, Some(&mut f), None);
        }
        if labelled {
            continue;
        }
        if quasar_input && end != -1 && !is(code, end - 1, '/') && has_quasar_label_slot(code, sub_from(&tag, mlen), end + 1, &budget) {
            continue;
        }
        if component && re!(r#"["']aria-label(?:ledby)?["']\s*:"#).test(&tag) {
            continue;
        }
        let type_m = re!(r#"[\s:]type\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*"([^"]*)"\s*\}|\{\s*'([^']*)'\s*\})"#).exec(&tag);
        let type_val = to_lower(
            type_m
                .as_ref()
                .and_then(|t| t.g(1).or(t.g(2)).or(t.g(3)).or(t.g(4)))
                .unwrap_or_default(),
        );
        if eq(&type_val, "hidden") || eq(&type_val, "submit") {
            continue;
        }
        if re!(r"\{\s*\.\.\.").test(&tag) {
            continue;
        }
        if re!(r"\s\[(?:attr\.)?id\]\s*=").test(&tag) {
            continue;
        }
        let id = re!(r#"[\s:]id\s*=\s*("[^"]+"|'[^']+'|\{[^{}]+\})"#).exec(&tag);
        if let Some(id) = &id
            && labelled_by.contains(&label_key(id.g(1).unwrap_or_default()))
        {
            continue;
        }
        if wrapped.iter().any(|&(start, close)| mi > start && mi < close) {
            continue;
        }
        hits.push(mi);
    }
    hits
}

fn cancels(text: &[u16]) -> bool {
    re!(r"\.\s*preventDefault\s*\(").test(text)
}

fn pinches(text: &[u16]) -> bool {
    let Some(check) = re!(r"\.\s*(?:scale\s*(?:!==|!=|>)\s*1(?![\d.])|touches\s*\.\s*length\s*>\s*1(?!\d))").exec(text) else {
        return false;
    };
    let mut cancel = re!(r"\.\s*preventDefault\s*\(", "g");
    cancel.last_index = check.end;
    cancel.test(text)
}

pub fn zoom_disabled(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let mut hits: Vec<i64> = Vec::new();
    for sheet in stylesheets(code, stack) {
        let text = &sheet.text;
        let offset = sheet.offset;
        if !re!(r"touch-action", "i").test(text) {
            continue;
        }
        let css = blank_literals(&blank_comments(text, "css", None), "css", false);
        for rule in style_rules(&css, true) {
            if !rule.parents.is_empty()
                || !split_css_value(&rule.prelude, ',')
                    .iter()
                    .any(|s| re!(r"^(?:html|body|:root|\*)$", "i").test(s))
            {
                continue;
            }
            for &(start, end) in rule.ranges.as_deref().unwrap_or_default() {
                let body = sub(&css, start, end);
                for m in matches(
                    &re!(r"(^\s*|;\s*)touch-action\s*:\s*([^;!]+?)\s*(?:!\s*important\s*)?(?=;|$)", "i"),
                    body,
                ) {
                    if re!(
                        r"^(?:none|pan-(?:x|left|right)(?:\s+pan-(?:y|up|down))?|pan-(?:y|up|down)(?:\s+pan-(?:x|left|right))?)$",
                        "i"
                    )
                    .test(m.g(2).unwrap_or_default())
                    {
                        hits.push(offset + start + m.idx() + m.g(1).unwrap_or_default().len() as i64);
                    }
                }
            }
        }
    }
    if stack == "css" {
        return hits;
    }
    let viewport = matches(
        &re!(
            r"(?<![\w-])(?:user-scalable\s*=\s*(?:no|false|0(?!\d))|maximum-scale\s*=\s*(?:1(?:\.0+)?|0(?:\.\d+)?|\.\d+)(?![\d.e]))",
            "i"
        ),
        code,
    );
    let props = matches(
        &re!(
            r#"(?<![\w$.])(["']?)userScalable\1\s*:\s*(?:false\b|0(?![\d.])|(["'`])(?:no|false|0)\2)|(?<![\w$.])(["']?)maximumScale\3\s*:\s*(?:(?:1(?:\.0+)?|0(?:\.\d+)?|\.\d+)(?![\d.e])|(["'`])(?:1(?:\.0+)?|0(?:\.\d+)?|\.\d+)\4)"#,
            "i"
        ),
        code,
    );
    let mut gestures: Vec<M> = Vec::new();
    let mut executable: Option<S> = None;
    for m in matches(
        &re!(
            r#"(?<![\w$.])(?:document(?:\.(?:body|documentElement))?|window)\s*\.\s*addEventListener\s*\(\s*(["'`])(?:gesture(?:start|change|end)|touchmove)\1\s*,"#
        ),
        code,
    ) {
        if executable.is_none() {
            executable = Some(blank_literals(code, "js", false));
        }
        let exe: &[u16] = executable.as_deref().unwrap();
        let mi = m.idx();
        let m0 = m.s();
        let open = index_of_from(code, w!("("), mi + index_of(m0, w!("addEventListener")));
        let close = close_index(code, open, true);
        if close < 0 {
            continue;
        }
        let call = sub(exe, open, close);
        let named = re!(r"^\s*([A-Za-z_$][\w$]*)\s*[,)]").exec(sub(exe, mi + m0.len() as i64, close + 1));
        let handler: S = if cancels(call) {
            call.to_vec()
        } else if let Some(n) = &named {
            handler_body(exe, n.g(1).unwrap_or_default())
        } else {
            S::new()
        };
        let ok = if re!(r"touchmove").test(m0) {
            pinches(&handler)
        } else {
            cancels(&handler)
        };
        if ok {
            gestures.push(m);
        }
    }
    let mut out = hits;
    out.extend(viewport.chain(props).map(|m| m.idx()));
    out.extend(gestures.iter().map(M::idx));
    sort_by(&mut out, |a, b| (*a - *b) as f64);
    out
}

pub fn oops_error(ctx: &Ctx) -> Vec<i64> {
    let code = ctx.code;
    let stack = ctx.stack;
    let mut hits = Vec::new();
    let edge = |i: i64| -> bool {
        let x = ch(code, i);
        matches!(x, Some(v) if v == cu('<') || v == cu('>') || v == cu('"') || v == cu('`') || v == cu('{') || v == cu('}'))
            || (x == Some(cu('\'')) && !prose_apostrophe(code, i))
    };
    let mut answered = re!(
        r"\b(?:check(?:ing)?|contact|reach out|reload|refresh|restart|reconnect|(?:sign|log) (?:back in|in again)|go back|your (?:changes|work|data|draft|files?|progress) (?:is|are|was|were|has|have|will)|nothing (?:was|is|has been) lost|because|server|connection|offline|network|internet|timed out|expired|maintenance)\b",
        "i"
    );
    let mut answered_other = re!(
        r"revisa|inténtalo|intenta|recarga|neu lad|lade[^.]{0,20}\bneu\b|aktualisier|recharg|actualis|contacta|kontaktier|überprüf|versuch|vérifi|réessay|contactez|probeer (?:het )?opnieuw|spróbuj ponownie|tekrar dene|попробуйте|повторите|请重试|重试|检查|联系|再試行|確認|接続",
        "i"
    );
    for m in matches(
        &re!(
            r#"\b(?:wh)?oops\b|something(?: went| has gone|['\u2019]s gone)(?: (?:very|so|[a-z]+ly))? wrong|\boh no\b|\buh[- ]?oh\b|\ban (?:unexpected |unknown )?error (?:has )?occurred\b|\balgo (?:sali[oó]|ha salido) mal\b|\bse ha producido un error\b|\betwas ist schief(?:ge)?laufen\b|\bein fehler ist aufgetreten\b|\balgo deu errado\b|\bqualcosa è andato storto\b|\bune erreur est survenue\b|\ber is iets misgegaan\b|\bcoś poszło nie tak\b|\bbir şeyler ters gitti\b|(?<![а-яё])что-то пошло не так(?![а-яё])|\bquelque chose s[’']est mal pass[ée](?![a-z])|出错了|发生错误(?!时)|出现了一个错误|エラーが発生しました|問題が発生しました|(?<=[>"'`{]\s{0,3})There(?: (?:was|has been)|['\u2019]s been) (?:a problem|an error)\b|(?<=[>"'`{]\s{0,3})Something odd happened\b"#,
            "i"
        ),
        code,
    ) {
        let mi = m.idx();
        let m0 = m.s();
        let mlen = m0.len() as i64;
        if inside_log_call(code, mi, stack) {
            continue;
        }
        if re!(r"^(?:wh)?oops$", "i").test(m0) {
            let after = sub(code, mi + mlen, mi + mlen + 2);
            let prev = ch(code, mi - 1);
            if prev.is_some_and(|p| p == cu('/') || p == cu('.') || p == cu('-')) || re!(r"^[/-]|^\.[a-z]").test(after) {
                continue;
            }
        }
        let mut start = mi;
        while start > 0 && mi - start < 300 && !edge(start - 1) {
            start -= 1;
        }
        let mut end = mi + mlen;
        let len = code.len() as i64;
        while end < len && end - mi < 300 && !edge(end) {
            end += 1;
        }
        let around = cat(&[sub(code, start, mi), w!(" "), sub(code, mi + mlen, end)]);
        if answered.test(&around) || answered_other.test(&around) {
            continue;
        }
        hits.push(mi);
    }
    hits
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(find: fn(&Ctx) -> Vec<i64>, code: &str, stack: &str, file: &str) -> Vec<i64> {
        let code = s(code);
        let file = s(file);
        find(&Ctx {
            code: &code,
            stack,
            file: &file,
        })
    }

    #[test]
    fn unverified_claim_1() {
        assert_eq!(
            run(
                unverified_claim,
                "<p>🎉 Trusted by 10,000+ developers</p>\n<span>★★★★★</span> İ K",
                "js",
                "a.tsx"
            ),
            Vec::<i64>::from([6, 46])
        );
    }

    #[test]
    fn unverified_claim_2() {
        assert_eq!(
            run(
                unverified_claim,
                "<button onClick={() => setRating(5)}>⭐️⭐️⭐️⭐️⭐️</button> Used by teams at Google 😀",
                "js",
                "a.tsx"
            ),
            Vec::<i64>::from([57])
        );
    }

    #[test]
    fn unverified_claim_3() {
        assert_eq!(
            run(
                unverified_claim,
                "Used by teams at the start. up to 10k users. 𝒳 3x faster",
                "web",
                "a.html"
            ),
            Vec::<i64>::from([48])
        );
    }

    #[test]
    fn clickable_div_1() {
        assert_eq!(
            run(
                clickable_div,
                "<div onClick={go}>😀 İ</div><div role=\"button\" tabIndex={0} onClick={go}>x</div><a href=\"/x\" onClick={go}>K</a>",
                "js",
                "a.tsx"
            ),
            Vec::<i64>::from([0])
        );
    }

    #[test]
    fn clickable_div_2() {
        assert_eq!(
            run(
                clickable_div,
                "<span title=\"<div onclick=x>\" @click.outside=\"close\">x</span><Box component=\"button\" onClick={f}/>",
                "web",
                "a.vue"
            ),
            Vec::<i64>::new()
        );
    }

    #[test]
    fn focus_removed_1() {
        assert_eq!(
            run(
                focus_removed,
                "<button className=\"focus:outline-none 😀\">x</button>\n<input className=\"outline-none focus:ring-2\"/>",
                "js",
                "a.tsx"
            ),
            Vec::<i64>::from([18])
        );
    }

    #[test]
    fn focus_removed_2() {
        assert_eq!(
            run(
                focus_removed,
                "a:focus { outline: none; }\n.x { outline: 0; }\n:focus-visible { outline: 2px solid İ; }\n.b{outline-style:none}",
                "css",
                "a.css"
            ),
            Vec::<i64>::new()
        );
    }

    #[test]
    fn focus_removed_3() {
        assert_eq!(
            run(
                focus_removed,
                ".btn { @apply outline-none; }\n.k:focus { @apply outline-none ring-2; } /* K */",
                "css",
                "a.css"
            ),
            Vec::<i64>::from([14])
        );
    }

    #[test]
    fn img_no_alt_1() {
        assert_eq!(
            run(
                img_no_alt,
                "<img src=\"a.png\"><img src=\"😀.png\" alt=\"İ\"><Image src={x} alt={undefined}/><img role=\"presentation\" src=y>",
                "js",
                "a.tsx"
            ),
            Vec::<i64>::from([0, 43])
        );
    }

    #[test]
    fn img_no_alt_2() {
        assert_eq!(
            run(
                img_no_alt,
                "<img src=\"a\" :alt=\"t\"><input type=\"image\" src=\"k.png\"><v-img src=\"x\" v-bind=\"attrs\">",
                "web",
                "a.vue"
            ),
            Vec::<i64>::from([22])
        );
    }

    #[test]
    fn placeholder_label_1() {
        assert_eq!(
            run(
                placeholder_label,
                "<input placeholder=\"Email 😀\"><label for=\"e\">E</label><input id=\"e\" placeholder=\"İ\"><Input placeholder=\"x\" aria-label=\"y\"/>",
                "js",
                "a.tsx"
            ),
            Vec::<i64>::from([0])
        );
    }

    #[test]
    fn placeholder_label_2() {
        assert_eq!(
            run(
                placeholder_label,
                "<Form.Item label=\"Name\"><Input placeholder=\"x\"/></Form.Item><q-input label-slot placeholder=\"a\"><template #label>K</template></q-input>",
                "web",
                "a.vue"
            ),
            Vec::<i64>::new()
        );
    }

    #[test]
    fn zoom_disabled_1() {
        assert_eq!(
            run(
                zoom_disabled,
                "<meta name=\"viewport\" content=\"width=device-width, maximum-scale=1, user-scalable=no\">\n<style>body { touch-action: pan-x pan-y; } /* 😀 */</style>",
                "web",
                "a.html"
            ),
            Vec::<i64>::from([51, 68, 101])
        );
    }

    #[test]
    fn zoom_disabled_2() {
        assert_eq!(
            run(
                zoom_disabled,
                "document.addEventListener('gesturestart', (e) => e.preventDefault());\nconst v = { userScalable: false }; // İ\nwindow.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); });",
                "js",
                "a.ts"
            ),
            Vec::<i64>::from([0, 82, 110])
        );
    }

    #[test]
    fn oops_error_1() {
        assert_eq!(
            run(
                oops_error,
                "<p>Oops! Something went wrong 😀</p><p>Uh oh, check your connection</p><img src=\"/oops.svg\">",
                "js",
                "a.tsx"
            ),
            Vec::<i64>::from([3, 9])
        );
    }

    #[test]
    fn oops_error_2() {
        assert_eq!(
            run(
                oops_error,
                "<p>что-то пошло не так</p><p>İ 出错了</p>\nconsole.error('Oops')\n<p>There was a problem</p>",
                "web",
                "a.html"
            ),
            Vec::<i64>::from([3, 31, 64])
        );
    }
}
