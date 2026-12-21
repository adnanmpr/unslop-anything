#![allow(dead_code)]

use std::cell::{Cell, OnceCell};
use std::collections::{HashMap, HashSet};
use std::rc::Rc;

use crate::js::{M, Re, S};

pub type Span = (i64, i64);

#[derive(Debug, Default)]
pub struct Budget {
    pub spent: Cell<i64>,
}

impl Budget {
    pub fn new() -> Budget {
        Budget { spent: Cell::new(0) }
    }
    pub fn get(&self) -> i64 {
        self.spent.get()
    }
    pub fn add(&self, n: i64) {
        self.spent.set(self.spent.get() + n);
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Hsl {
    pub h: f64,
    pub s: f64,
    pub l: f64,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct StrLit {
    pub start: i64,
    pub from: i64,
    pub contents: S,
    pub closed: bool,
}

#[derive(Default)]
pub struct StringLiteralsOpts<'a> {
    pub skip_js_regex: bool,
    pub regex_spans: Option<&'a mut HashMap<i64, i64>>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DirectiveMatch {
    pub index: i64,
    pub text: S,
}

#[derive(Clone, Copy)]
pub enum TagNames<'a> {
    List(&'a [&'a [u16]]),
    Test(&'a dyn Fn(&[u16], &[u16]) -> bool),
}

#[derive(Clone, Debug)]
pub struct OwnTagAttributeScanner<'a> {
    pub text: &'a [u16],
    pub depth: i64,
    pub quote: Option<u16>,
    pub i: i64,
}

#[derive(Debug)]
pub struct ElementEntry {
    pub name: S,
    pub tag: S,
    pub parent: Option<Rc<ElementEntry>>,
    pub rating_inside: Cell<Option<bool>>,
}

#[derive(Clone, Debug)]
pub struct TrackedTag {
    pub m: M,
    pub end: Option<i64>,
}

#[derive(Clone)]
pub struct EnclosingElementTracker<'a> {
    pub text: &'a [u16],
    pub tag_re: Re,
    pub stack: Option<Rc<ElementEntry>>,
    pub next: Option<TrackedTag>,
    pub done: bool,
    pub last: i64,
    pub spent: i64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct QuoteSpan {
    pub open: i64,
    pub close: i64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct QuoteAhead {
    pub from: i64,
    pub stop: i64,
}

#[derive(Clone, Debug)]
pub struct StringLiteralFinder<'a> {
    pub code: &'a [u16],
    pub cursor: i64,
    pub last_newline: i64,
    pub last_quote: [i64; 3],
    pub ahead: [Option<QuoteAhead>; 3],
}

#[derive(Clone, Debug)]
pub struct StarTemplateChecker<'a> {
    pub code: &'a [u16],
    pub budget: &'a Budget,
    pub cursor: i64,
    pub last_stop: i64,
    pub last_open: i64,
    pub last_close: i64,
    pub uses: HashMap<S, i64>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Sheet {
    pub text: S,
    pub offset: i64,
    pub prefix: i64,
    pub tagged: bool,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct CssTemplate {
    pub text: S,
    pub end: i64,
    pub interpolations: Vec<Span>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ButtonTemplate {
    pub text: S,
    pub offset: i64,
    pub end: i64,
    pub button: bool,
}
#[derive(Clone, Debug, PartialEq, Eq, Default)]
pub struct StyleRule {
    pub prelude: S,
    pub at: i64,
    pub start: i64,
    pub end: i64,
    pub conditions: Vec<S>,
    pub parents: Vec<S>,
    pub parent_at: Vec<i64>,
    pub ranges: Option<Vec<Span>>,
}

pub type CssDecl = (S, S);

#[derive(Clone, Debug, PartialEq, Eq, Default)]
pub struct SelectorDecls {
    pub decls: Vec<CssDecl>,
    pub rules: i64,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RevealTag {
    pub start: i64,
    pub text: S,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum UiTextKind {
    Markup,
    Resource,
    Literal,
    Key,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct UiTextRun {
    pub start: i64,
    pub text: S,
    pub tag: Option<S>,
    pub kind: UiTextKind,
    pub escapes: Option<bool>,
}

#[derive(Clone, Debug, Default)]
pub struct UiTextRunsCache {
    pub code: Option<S>,
    pub epoch: Option<u64>,
    pub stack: Option<String>,
    pub runs: Option<Rc<Vec<UiTextRun>>>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct CodeSampleEvents {
    pub code: Vec<(i64, bool)>,
    pub pre: Vec<(i64, bool)>,
}

#[derive(Clone, Debug, Default)]
pub struct CodeSampleCache {
    pub code: Option<S>,
    pub epoch: Option<u64>,
    pub events: Option<CodeSampleEvents>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct SkeletonArgs {
    pub starts: Vec<i64>,
    pub nested: Vec<f64>,
    pub neutral: bool,
}

#[derive(Clone, Debug, Default)]
pub struct CallScope {
    pub open: i64,
    pub end: i64,
    pub memo: Cell<Option<bool>>,
    pub skeleton: OnceCell<SkeletonArgs>,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct CallState {
    pub next: usize,
}

#[derive(Clone)]
pub struct TableHeaderLookup<'a> {
    pub code: &'a [u16],
    pub tag_pattern: Re,
    pub marks: Option<Vec<(i64, bool)>>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct AnimationItem {
    pub name: Option<S>,
    pub infinite: bool,
}

#[derive(Clone, Debug, Default)]
pub struct LoadingCssMotion {
    pub keyframes: HashSet<S>,
    pub animations: HashSet<i64>,
}

#[derive(Clone, Debug)]
pub struct TextBrushes<'a> {
    pub code: &'a [u16],
    pub open: Vec<i64>,
    pub answers: HashMap<i64, bool>,
    pub pos: i64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct LogCallScan {
    pub code: S,
    pub epoch: Option<u64>,
    pub stack: String,
    pub start: i64,
    pub pos: i64,
    pub open: Vec<bool>,
    pub quote: Option<u16>,
    pub escapes: bool,
    pub index: i64,
    pub line_start: i64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct SwiftModifier {
    pub name: S,
    pub arg: S,
}

#[derive(Clone, Debug, PartialEq)]
pub struct SwiftModifierChain {
    pub mods: Vec<SwiftModifier>,
    pub end: i64,
}
