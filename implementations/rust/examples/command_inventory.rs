//! Language-aware public symbol and dependency inventory for host and WASM source.
//! This examines every source AST, including cfg-gated nodes and known macro arguments.
//! Unknown macro/import forms fail closed; this is not compiler trait-resolution evidence.
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet};
use std::{env, fs, path::Path};
use syn::parse::{Parse, ParseStream, Parser};
use syn::visit::{self, Visit};
use syn::{Expr, Token};
use syn::{Item, UseTree, Visibility};

fn uses(tree: &UseTree, prefix: String, out: &mut Vec<(String, String)>) {
    match tree {
        UseTree::Path(p) => uses(&p.tree, format!("{prefix}{}::", p.ident), out),
        UseTree::Name(n) if n.ident == "self" => {
            let path = prefix.trim_end_matches("::");
            out.push((
                path.rsplit("::").next().unwrap_or("self").to_string(),
                path.to_string(),
            ));
        }
        UseTree::Name(n) => out.push((n.ident.to_string(), format!("{prefix}{}", n.ident))),
        UseTree::Rename(n) => out.push((
            n.rename.to_string(),
            if n.ident == "self" {
                prefix.trim_end_matches("::").to_string()
            } else {
                format!("{prefix}{}", n.ident)
            },
        )),
        UseTree::Glob(_) => out.push(("*".into(), format!("{prefix}*"))),
        UseTree::Group(g) => {
            for t in &g.items {
                uses(t, prefix.clone(), out)
            }
        }
    }
}
fn owner(module: &str, symbol: &str) -> &'static str {
    match module {
        "command_data" | "materialization_data" => "command-data",
        "command"
        | "materialization_command"
        | "materialization_result"
        | "materialization_input"
        | "materialization_values"
        | "materialization_basis"
        | "materialization_evidence"
        | "materialization_lifecycle" => "command",
        "types" | "cbor" | "delta" | "hash" | "sign" | "json_profile" | "b64u" | "set" => "delta",
        "pred"
        | "term_io"
        | "term_json"
        | "evidence_codec"
        | "reading_appearance"
        | "reading_budget"
        | "reading_wire_budget" => "syntax",
        "parse_error" if symbol.starts_with("diagnose_") => "syntax",
        "parse_error" | "strict" => "delta",
        "schema" => "schema",
        "schema_deltas" if symbol == "VOCAB_PREFIX" => "delta",
        "schema_deltas" | "lens_binding" => "schema-load",
        "evaluation_budget" | "anchored" => "resolve",
        "eval" => {
            if matches!(
                symbol,
                "Term"
                    | "SchemaRef"
                    | "MaskPolicy"
                    | "PruneKeep"
                    | "GroupKey"
                    | "term_contains_in_view"
            ) {
                "syntax"
            } else {
                "resolve"
            }
        }
        "resolution" => {
            if matches!(symbol, "View" | "MergeFn" | "Order" | "Policy" | "Schema") {
                "syntax"
            } else {
                "resolve-kernel"
            }
        }
        "resolve_evidence" => "resolve",
        "materialization_source" | "materialization_peer" => "federation",
        "materialization_control" => "reactor",
        "materialization_store" => "storage",
        "hview" | "hview_envelope" => "algebra",
        "alias" => "delta",
        "reactor" if matches!(symbol, "manifest_member_ids" | "make_manifest_claims") => "delta",
        "reactor" | "materialize" | "store_read" | "store_views" => "reactor",
        "principal" => "principal",
        "pack"
        | "store"
        | "memory_store"
        | "store_open"
        | "store_conformance"
        | "store_digest"
        | "store_fresh"
        | "store_follow"
        | "store_held"
        | "store_admission"
        | "store_with_snapshot" => "storage",
        "derivation" => "derivation",
        "arrival"
        | "durable_state"
        | "entry"
        | "erasure_filter"
        | "ordinary_journal"
        | "ordinary_journal_peer"
        | "ordinary_quota"
        | "peer"
        | "peer_identity"
        | "peer_state"
        | "permanent_journal"
        | "preflight"
        | "signed_loose_admission"
        | "single_peer"
        | "http" => "federation",
        // Each internal function has the owner of the item it forwards to.
        "algebra_internal" => match symbol {
            "anchored_read" => "resolve",
            "without_verified_ids" => "delta",
            _ => "syntax",
        },
        "store_internal" => "storage",
        "peer_internal" => "federation",
        "lib" => "delta",
        "wasm" => "federation",
        _ => "unclassified",
    }
}
fn public(v: &Visibility) -> bool {
    matches!(v, Visibility::Public(_))
}
fn cfg(attrs: &[syn::Attribute]) -> Vec<String> {
    attrs
        .iter()
        .filter(|a| a.path().is_ident("cfg"))
        .map(|a| format!("{:?}", a.meta))
        .collect()
}
fn module_path_attribute(attrs: &[syn::Attribute]) -> bool {
    fn path(meta: &syn::Meta) -> bool {
        if meta.path().is_ident("path") {
            return true;
        }
        if let syn::Meta::List(list) = meta {
            if list.path.is_ident("cfg_attr") {
                return syn::punctuated::Punctuated::<syn::Meta, Token![,]>::parse_terminated
                    .parse2(list.tokens.clone())
                    .map(|items| items.iter().any(path))
                    .unwrap_or(true);
            }
        }
        false
    }
    attrs.iter().any(|a| path(&a.meta))
}
// Attribute expansion is intentionally unsupported. Only these inert built-in forms
// participate in the source inventory; conditional branches are all visited.
fn attribute_meta(meta: &syn::Meta) -> Result<(), String> {
    fn members(list: &syn::MetaList) -> Result<Vec<syn::Meta>, String> {
        syn::punctuated::Punctuated::<syn::Meta, Token![,]>::parse_terminated
            .parse2(list.tokens.clone())
            .map(|v| v.into_iter().collect())
            .map_err(|e| format!("unsupported attribute tokens: {e}"))
    }
    fn literal(value: &syn::Expr) -> bool {
        matches!(value, Expr::Lit(_))
    }
    fn predicate(meta: &syn::Meta) -> Result<(), String> {
        match meta {
            syn::Meta::Path(p) if p.get_ident().is_some() => Ok(()),
            syn::Meta::NameValue(v) if v.path.get_ident().is_some() && literal(&v.value) => Ok(()),
            syn::Meta::List(l) if ["all", "any", "not"].iter().any(|n| l.path.is_ident(n)) => {
                for p in members(l)? {
                    predicate(&p)?;
                }
                Ok(())
            }
            _ => Err("unsupported nonliteral cfg predicate".into()),
        }
    }
    if meta.path().is_ident("test") && matches!(meta, syn::Meta::Path(_)) {
        return Ok(());
    }
    if meta.path().is_ident("cfg") {
        let syn::Meta::List(l) = meta else {
            return Err("unsupported cfg attribute shape".into());
        };
        let ps = members(l)?;
        if ps.len() != 1 {
            return Err("unsupported cfg attribute shape".into());
        }
        return predicate(&ps[0]);
    }
    if meta.path().is_ident("cfg_attr") {
        let syn::Meta::List(l) = meta else {
            return Err("unsupported cfg_attr shape".into());
        };
        let ps = members(l)?;
        if ps.len() < 2 {
            return Err("unsupported cfg_attr shape".into());
        }
        predicate(&ps[0])?;
        for a in &ps[1..] {
            attribute_meta(a)?;
        }
        return Ok(());
    }
    if meta.path().is_ident("derive") {
        let syn::Meta::List(l) = meta else {
            return Err("unsupported derive shape".into());
        };
        let paths = syn::punctuated::Punctuated::<syn::Path, Token![,]>::parse_terminated
            .parse2(l.tokens.clone())
            .map_err(|e| format!("unsupported derive tokens: {e}"))?;
        for p in paths {
            if ![
                "Debug",
                "Clone",
                "Copy",
                "Default",
                "PartialEq",
                "Eq",
                "PartialOrd",
                "Ord",
                "Hash",
            ]
            .iter()
            .any(|n| p.is_ident(n))
            {
                return Err("unsupported procedural derive macro".into());
            }
        }
        return Ok(());
    }
    if meta.path().is_ident("doc") {
        return match meta {
            syn::Meta::NameValue(v) if matches!(&v.value, Expr::Lit(l) if matches!(l.lit, syn::Lit::Str(_))) => {
                Ok(())
            }
            syn::Meta::List(l)
                if members(l)?
                    .iter()
                    .all(|m| matches!(m, syn::Meta::Path(p) if p.is_ident("hidden"))) =>
            {
                Ok(())
            }
            _ => Err("unsupported nonliteral doc attribute".into()),
        };
    }
    // `allow` and `forbid` take lint names, and an optional literal `reason`. `forbid` is the
    // crate root's `#![forbid(deprecated)]`; neither runs code.
    if meta.path().is_ident("allow") || meta.path().is_ident("forbid") {
        let syn::Meta::List(l) = meta else {
            return Err("unsupported allow shape".into());
        };
        for m in members(l)? {
            if !matches!(&m, syn::Meta::Path(_))
                && !matches!(&m, syn::Meta::NameValue(v) if v.path.is_ident("reason") && literal(&v.value))
            {
                return Err("unsupported nonliteral allow attribute".into());
            }
        }
        return Ok(());
    }
    // `deprecated` alone, `= "note"`, or `(since = "…", note = "…")` with literal strings only.
    if meta.path().is_ident("deprecated") {
        return match meta {
            syn::Meta::Path(_) => Ok(()),
            syn::Meta::NameValue(v) if literal(&v.value) => Ok(()),
            syn::Meta::List(l)
                if members(l)?.iter().all(|m| {
                    matches!(m, syn::Meta::NameValue(v)
                        if (v.path.is_ident("note") || v.path.is_ident("since")) && literal(&v.value))
                }) =>
            {
                Ok(())
            }
            _ => Err("unsupported nonliteral deprecated attribute".into()),
        };
    }
    if matches!(meta, syn::Meta::Path(p) if p.is_ident("no_mangle")) {
        return Ok(());
    }
    Err("unsupported procedural or unknown production attribute macro".into())
}
struct JsonMacroExpressions(Vec<Expr>);
impl Parse for JsonMacroExpressions {
    fn parse(input: ParseStream<'_>) -> syn::Result<Self> {
        fn value(input: ParseStream<'_>, out: &mut Vec<Expr>) -> syn::Result<()> {
            if input.peek(syn::token::Brace) {
                let inner;
                syn::braced!(inner in input);
                while !inner.is_empty() {
                    out.push(inner.parse::<Expr>()?);
                    inner.parse::<Token![:]>()?;
                    value(&inner, out)?;
                    if inner.is_empty() {
                        break;
                    }
                    inner.parse::<Token![,]>()?;
                }
            } else if input.peek(syn::token::Bracket) {
                let inner;
                syn::bracketed!(inner in input);
                while !inner.is_empty() {
                    value(&inner, out)?;
                    if inner.is_empty() {
                        break;
                    }
                    inner.parse::<Token![,]>()?;
                }
            } else {
                out.push(input.parse::<Expr>()?);
            }
            Ok(())
        }
        let mut out = Vec::new();
        value(input, &mut out)?;
        Ok(Self(out))
    }
}
fn macro_expressions(m: &syn::Macro) -> Result<Vec<Expr>, String> {
    let name = m
        .path
        .segments
        .last()
        .ok_or("empty macro path")?
        .ident
        .to_string();
    let args = m.tokens.to_string();
    match name.as_str() {
        "json" => syn::parse2::<JsonMacroExpressions>(m.tokens.clone())
            .map(|v| v.0)
            .map_err(|e| e.to_string()),
        "vec" => syn::parse_str::<Expr>(&format!("[{args}]"))
            .map(|e| vec![e])
            .map_err(|e| e.to_string()),
        "matches" => {
            // Parse the expression and pattern independently; the guard remains a Rust expression.
            let parser = |input: ParseStream<'_>| -> syn::Result<Vec<Expr>> {
                let expr: Expr = input.parse()?;
                input.parse::<Token![,]>()?;
                let pattern: syn::Pat = input.call(syn::Pat::parse_multi)?;
                let mut node: syn::ExprMatch = match syn::parse_str::<Expr>("match () { _ => () }")?
                {
                    Expr::Match(m) => m,
                    _ => unreachable!(),
                };
                node.expr = Box::new(expr);
                node.arms[0].pat = pattern;
                if input.peek(Token![if]) {
                    input.parse::<Token![if]>()?;
                    node.arms[0].guard =
                        Some((Default::default(), Box::new(input.parse::<Expr>()?)));
                }
                if input.peek(Token![,]) {
                    input.parse::<Token![,]>()?;
                }
                Ok(vec![Expr::Match(node)])
            };
            parser.parse2(m.tokens.clone()).map_err(|e| e.to_string())
        }
        "format" | "println" | "assert" | "assert_eq" | "assert_ne" | "panic" | "unreachable" => {
            syn::punctuated::Punctuated::<Expr, Token![,]>::parse_terminated
                .parse2(m.tokens.clone())
                .map(|v| v.into_iter().collect())
                .map_err(|e| e.to_string())
        }
        "include_str" => syn::parse2::<syn::LitStr>(m.tokens.clone())
            .map(|_| Vec::new())
            .map_err(|e| format!("unsupported nonliteral include_str: {e}")),
        _ => Err(format!("unsupported production macro {name}")),
    }
}
// The modules of every crate of the workspace, and the library names of the other workspace
// crates. A module name is unique in the workspace, so `crate::<module>` names one file, and a
// path through another workspace crate (`rhizomatic_algebra::types`) is the same edge as
// `crate::types`.
#[derive(Clone, Default)]
struct Names {
    modules: BTreeSet<String>,
    workspace: BTreeSet<String>,
}
struct Paths {
    aliases: BTreeMap<String, String>,
    module: String,
    names: Names,
    symbol: String,
    impl_name: Option<String>,
    paths: BTreeSet<(String, String)>,
    imports: BTreeSet<(String, String)>,
    macros: BTreeSet<(String, String)>,
    unsupported: Vec<String>,
}
fn module_path(path: &str, module: &str, names: &Names) -> Result<String, String> {
    let parts: Vec<_> = path.split("::").collect();
    if names.workspace.contains(parts[0]) {
        if parts.len() < 2 {
            return Err(format!(
                "unsupported path to a whole workspace crate {path}"
            ));
        }
        return Ok(format!("crate::{}", parts[1..].join("::")));
    }
    let modules = &names.modules;
    match parts.first().copied().unwrap_or("") {
        "self" => Ok(format!("crate::{module}::{}", parts[1..].join("::"))),
        "super" if parts.get(1) == Some(&"super") => {
            Err(format!("unsupported relative path {path}"))
        }
        "super" => Ok(format!("crate::{}", parts[1..].join("::"))),
        first if modules.contains(first) => Ok(format!("crate::{path}")),
        first => {
            let prelude = match first {
                "Vec" => Some("std::vec::Vec"),
                "Box" => Some("std::boxed::Box"),
                "String" => Some("std::string::String"),
                "Default" => Some("std::default::Default"),
                "Option" => Some("std::option::Option"),
                "Result" => Some("std::result::Result"),
                "str" | "bool" | "char" | "u8" | "u16" | "u32" | "u64" | "u128" | "usize"
                | "i8" | "i16" | "i32" | "i64" | "i128" | "isize" | "f32" | "f64" => {
                    return Ok(format!("core::primitive::{path}"));
                }
                _ => None,
            };
            Ok(prelude
                .map(|p| {
                    format!(
                        "{p}{}",
                        if parts.len() > 1 {
                            format!("::{}", parts[1..].join("::"))
                        } else {
                            String::new()
                        }
                    )
                })
                .unwrap_or_else(|| path.to_string()))
        }
    }
}
impl Paths {
    fn extern_crate(&mut self, x: &syn::ItemExternCrate) {
        if public(&x.vis) {
            self.unsupported
                .push("unsupported public extern crate reexport".into());
        }
        let target = x.ident.to_string();
        let alias = x
            .rename
            .as_ref()
            .map(|(_, n)| n.to_string())
            .unwrap_or_else(|| target.clone());
        self.imports.insert((self.symbol.clone(), target.clone()));
        self.aliases.insert(alias, target);
    }
    fn import(&mut self, u: &syn::ItemUse) {
        let mut imports = Vec::new();
        uses(&u.tree, String::new(), &mut imports);
        for (alias, path) in imports {
            if alias == "*" {
                self.unsupported.push("unsupported glob import".into());
                continue;
            }
            let mut segments = path.split("::");
            let first = segments.next().unwrap_or("");
            let tail = segments.collect::<Vec<_>>().join("::");
            let path = if let Some(target) = self.aliases.get(first) {
                if tail.is_empty() {
                    target.clone()
                } else {
                    format!("{target}::{tail}")
                }
            } else {
                path
            };
            match module_path(&path, &self.module, &self.names) {
                Ok(path) => {
                    self.imports.insert((self.symbol.clone(), path.clone()));
                    self.aliases.insert(alias, path);
                }
                Err(e) => self.unsupported.push(e),
            }
        }
    }
}
impl<'ast> Visit<'ast> for Paths {
    fn visit_attribute(&mut self, a: &'ast syn::Attribute) {
        if let Err(e) = attribute_meta(&a.meta) {
            self.unsupported.push(e);
        }
    }
    fn visit_path(&mut self, p: &'ast syn::Path) {
        let parts: Vec<String> = p.segments.iter().map(|s| s.ident.to_string()).collect();
        if let Some(first) = parts.first() {
            let path = if let Some(a) = self.aliases.get(first) {
                format!(
                    "{}{}",
                    a,
                    if parts.len() > 1 {
                        format!("::{}", parts[1..].join("::"))
                    } else {
                        String::new()
                    }
                )
            } else {
                parts.join("::")
            };
            if parts.len() > 1 || self.aliases.contains_key(first) {
                match module_path(&path, &self.module, &self.names) {
                    Ok(path) => {
                        self.paths.insert((self.symbol.clone(), path));
                    }
                    Err(e) => self.unsupported.push(e),
                }
            }
        }
        visit::visit_path(self, p);
    }
    fn visit_macro(&mut self, m: &'ast syn::Macro) {
        self.macros.insert((
            self.symbol.clone(),
            m.path
                .segments
                .iter()
                .map(|s| s.ident.to_string())
                .collect::<Vec<_>>()
                .join("::"),
        ));
        match macro_expressions(m) {
            Ok(expressions) => {
                for expr in expressions {
                    self.visit_expr(&expr);
                }
            }
            Err(error) => self.unsupported.push(error),
        }
        visit::visit_macro(self, m);
    }
    fn visit_item_extern_crate(&mut self, x: &'ast syn::ItemExternCrate) {
        self.extern_crate(x);
    }
    fn visit_item_foreign_mod(&mut self, _: &'ast syn::ItemForeignMod) {
        self.unsupported
            .push("unsupported foreign production interface".into());
    }
    fn visit_item_use(&mut self, u: &'ast syn::ItemUse) {
        self.import(u);
        visit::visit_item_use(self, u);
    }
    fn visit_block(&mut self, b: &'ast syn::Block) {
        let saved = self.aliases.clone();
        // Rust block items, including use declarations, are in scope throughout the block.
        for statement in &b.stmts {
            if let syn::Stmt::Item(item) = statement {
                if let Item::Use(u) = item {
                    self.import(u);
                }
                if let Item::ExternCrate(x) = item {
                    self.extern_crate(x);
                }
                let name = match item {
                    Item::Fn(i) => Some(i.sig.ident.to_string()),
                    Item::Struct(i) => Some(i.ident.to_string()),
                    Item::Enum(i) => Some(i.ident.to_string()),
                    Item::Union(i) => Some(i.ident.to_string()),
                    Item::Type(i) => Some(i.ident.to_string()),
                    _ => None,
                };
                if let Some(name) = name {
                    self.aliases
                        .insert(name.clone(), format!("crate::{}::{name}", self.module));
                }
            }
        }
        visit::visit_block(self, b);
        self.aliases = saved;
    }
    fn visit_item_fn(&mut self, f: &'ast syn::ItemFn) {
        let saved = std::mem::replace(&mut self.symbol, f.sig.ident.to_string());
        visit::visit_item_fn(self, f);
        self.symbol = saved;
    }
    fn visit_item_impl(&mut self, i: &'ast syn::ItemImpl) {
        let saved = self.impl_name.clone();
        let aliases = self.aliases.clone();
        if let syn::Type::Path(p) = i.self_ty.as_ref() {
            if let Some(name) = p.path.segments.last() {
                self.impl_name = Some(name.ident.to_string());
                self.aliases.insert(
                    "Self".into(),
                    format!("crate::{}::{}", self.module, name.ident),
                );
            }
        }
        visit::visit_item_impl(self, i);
        self.impl_name = saved;
        self.aliases = aliases;
    }
    fn visit_impl_item_fn(&mut self, f: &'ast syn::ImplItemFn) {
        let name = self.impl_name.as_deref().unwrap_or("<impl>");
        let saved = std::mem::replace(&mut self.symbol, format!("{name}::{}", f.sig.ident));
        visit::visit_impl_item_fn(self, f);
        self.symbol = saved;
    }
    fn visit_impl_item_const(&mut self, c: &'ast syn::ImplItemConst) {
        let name = self.impl_name.as_deref().unwrap_or("<impl>");
        let saved = std::mem::replace(&mut self.symbol, format!("{name}::{}", c.ident));
        visit::visit_impl_item_const(self, c);
        self.symbol = saved;
    }
    fn visit_item_trait(&mut self, t: &'ast syn::ItemTrait) {
        let saved = self.impl_name.replace(t.ident.to_string());
        visit::visit_item_trait(self, t);
        self.impl_name = saved;
    }
    fn visit_trait_item_fn(&mut self, f: &'ast syn::TraitItemFn) {
        let name = self.impl_name.as_deref().unwrap_or("<trait>");
        let saved = std::mem::replace(&mut self.symbol, format!("{name}::{}", f.sig.ident));
        visit::visit_trait_item_fn(self, f);
        self.symbol = saved;
    }
    fn visit_item_mod(&mut self, m: &'ast syn::ItemMod) {
        if module_path_attribute(&m.attrs) {
            self.unsupported
                .push("unsupported production module path attribute".into());
        }
        if m.content.is_some() {
            self.unsupported
                .push("unsupported inline production module".into());
        }
        visit::visit_item_mod(self, m);
    }
}
fn semantics(owner: &str, module: &str, symbol: &str, kind: &str) -> String {
    format!("{owner} owns the existing {module}::{symbol} {kind}; native callers supply the declared inputs and policy parameters. No command-profile capability is inferred from this export.")
}
fn record(
    exports: &mut Vec<Value>,
    module: &str,
    symbol: &str,
    source: &str,
    kind: &str,
    attrs: &[syn::Attribute],
) {
    let o = owner(module, symbol);
    let portable = matches!(module, "command_data" | "command") || symbol == "decode_view";
    exports.push(json!({"id":format!("rust:{module}:{symbol}"),"owner":o,"symbol":symbol,"source":source,"definition":kind,"contract":format!("rhizomatic.{o}/native-api/1"),"classification":if portable{"portable_contract"}else{"native_extension"},"semantics":semantics(o, module, symbol, kind),"cfg":cfg(attrs)}));
}
// Where a row comes from: its file, module, item, source region and package.
struct Position<'a> {
    source: &'a str,
    module: &'a str,
    symbol: &'a str,
    region: &'a str,
    package: &'a str,
}
// The item that a crate path names, through the public re-exports of modules: a re-export of an
// item by another module is followed to the module that defines it.
fn definition(path: &str, reexports: &BTreeMap<(String, String), String>) -> String {
    let mut path = path.to_string();
    for _ in 0..16 {
        let parts: Vec<String> = path
            .trim_start_matches("crate::")
            .split("::")
            .map(str::to_string)
            .collect();
        let Some(target) = parts
            .get(1)
            .and_then(|name| reexports.get(&(parts[0].clone(), name.clone())))
        else {
            break;
        };
        path = format!(
            "{target}{}",
            parts[2..]
                .iter()
                .map(|p| format!("::{p}"))
                .collect::<String>()
        );
    }
    path
}
fn dependency_record(
    dependencies: &mut Vec<Value>,
    at: &Position,
    path: &str,
    import: bool,
    aggregate: &BTreeMap<String, String>,
    external: &BTreeSet<String>,
    reexports: &BTreeMap<(String, String), String>,
) -> Result<(), String> {
    let Position {
        source,
        module,
        symbol,
        region,
        package,
    } = *at;
    if let Some(path_tail) = path.strip_prefix("crate::") {
        let parts: Vec<_> = path_tail.split("::").collect();
        let resolved = if let Some(target) = parts.first().and_then(|first| aggregate.get(*first)) {
            format!(
                "{}{}",
                target,
                if parts.len() > 1 {
                    format!("::{}", parts[1..].join("::"))
                } else {
                    String::new()
                }
            )
        } else {
            path_tail.to_string()
        };
        let parts: Vec<_> = resolved.trim_start_matches("crate::").split("::").collect();
        let target_owner = owner(
            parts.first().copied().unwrap_or(""),
            parts.get(1).copied().unwrap_or(""),
        );
        let defined = definition(&format!("crate::{resolved}"), reexports);
        let defined_parts: Vec<_> = defined.trim_start_matches("crate::").split("::").collect();
        let definition_owner = owner(
            defined_parts.first().copied().unwrap_or(""),
            defined_parts.get(1).copied().unwrap_or(""),
        );
        if target_owner == "unclassified" || definition_owner == "unclassified" {
            return Err(format!(
                "unclassified internal dependency {source}: {symbol} -> {path}"
            ));
        }
        dependencies.push(json!({"source":source,"crate":package,"symbol":symbol,"owner":owner(module,symbol),"target":format!("crate::{resolved}"),"rawTarget":path,"resolvedTarget":format!("crate::{resolved}"),"targetOwner":target_owner,"route":parts.first().copied().unwrap_or(""),"definedAt":defined,"definitionOwner":definition_owner,"form":if import {"syn-import"}else{"syn-resolved-path"},"sourceRegion":region}));
    } else if path
        .split("::")
        .next()
        .is_some_and(|prefix| external.contains(prefix))
    {
        dependencies.push(json!({"source":source,"crate":package,"symbol":symbol,"owner":owner(module,symbol),"target":path,"form":if import {"syn-external-import"}else{"syn-external-path"},"sourceRegion":region}));
    } else if import {
        return Err(format!(
            "unsupported unresolved import {source}: {symbol} -> {path}"
        ));
    } else {
        return Err(format!(
            "unsupported unresolved qualified path {source}: {symbol} -> {path}"
        ));
    }
    Ok(())
}
// A package of the workspace: its name, its library name and root file, whether it is the facade
// (the package at the workspace root), the workspace packages it depends on (ordinary ones, and
// those of every kind: ordinary, build and dev), and its external crates.
struct Crate {
    package: String,
    lib: String,
    root: std::path::PathBuf,
    facade: bool,
    dependencies: Vec<String>,
    every_kind: Vec<String>,
    external: BTreeSet<String>,
}
struct Source {
    krate: usize,
    module: String,
    source: String,
    region: &'static str,
    ast: syn::File,
}
fn relative(root: &Path, path: &Path) -> Result<String, String> {
    path.strip_prefix(root)
        .map(|p| {
            p.components()
                .map(|c| c.as_os_str().to_string_lossy().into_owned())
                .collect::<Vec<_>>()
                .join("/")
        })
        .map_err(|_| format!("{} is outside the repository", path.display()))
}
fn hidden(attrs: &[syn::Attribute]) -> bool {
    attrs.iter().any(|a| {
        a.path().is_ident("doc")
            && matches!(&a.meta, syn::Meta::List(l) if l.tokens.to_string() == "hidden")
    })
}
// One public item of a module: its name, the item that defines it, its kind, cfg and doc(hidden).
type Public = (String, String, String, Vec<String>, bool);
// The public items of one file, each reachable by a path whose every segment is public: an item,
// an enum variant, a trait item of a public trait, an item of an inherent impl of a public type
// of the same file (defined or re-exported there), and a public re-export. The root of the facade
// gives its own items; its `pub mod` and `pub use` lines are read by `facade_record`. A trait
// impl adds no path. A macro definition is refused: the record does not read macro paths.
fn module_items(
    s: &Source,
    names: &Names,
    reexports: &BTreeMap<(String, String), String>,
) -> Result<Vec<Public>, String> {
    let module = s.module.as_str();
    let root = module == "lib";
    let base = if root {
        "crate".to_string()
    } else {
        format!("crate::{module}")
    };
    let mut types = BTreeSet::new();
    let mut defined = BTreeSet::new();
    for i in &s.ast.items {
        match i {
            Item::Struct(x) => defined.insert(x.ident.to_string()),
            Item::Enum(x) => defined.insert(x.ident.to_string()),
            Item::Union(x) => defined.insert(x.ident.to_string()),
            Item::Type(x) => defined.insert(x.ident.to_string()),
            _ => false,
        };
    }
    for i in &s.ast.items {
        match i {
            Item::Struct(x) if public(&x.vis) => {
                types.insert(x.ident.to_string());
            }
            Item::Enum(x) if public(&x.vis) => {
                types.insert(x.ident.to_string());
            }
            Item::Union(x) if public(&x.vis) => {
                types.insert(x.ident.to_string());
            }
            Item::Type(x) if public(&x.vis) => {
                types.insert(x.ident.to_string());
            }
            Item::Use(x) if public(&x.vis) && !root => {
                let mut paths = Vec::new();
                uses(&x.tree, String::new(), &mut paths);
                types.extend(paths.into_iter().map(|(alias, _)| alias));
            }
            _ => {}
        }
    }
    let mut out = Vec::new();
    let mut reexported = Vec::new();
    let mut item = |name: String, kind: &str, attrs: &[&[syn::Attribute]]| {
        let cfgs = attrs.iter().flat_map(|a| cfg(a)).collect();
        let hide = attrs.iter().any(|a| hidden(a));
        out.push((
            name.clone(),
            format!("{base}::{name}"),
            kind.to_string(),
            cfgs,
            hide,
        ));
    };
    for i in &s.ast.items {
        match i {
            Item::Fn(x) if public(&x.vis) => item(x.sig.ident.to_string(), "function", &[&x.attrs]),
            Item::Struct(x) if public(&x.vis) => item(x.ident.to_string(), "struct", &[&x.attrs]),
            Item::Enum(x) if public(&x.vis) => {
                item(x.ident.to_string(), "enum", &[&x.attrs]);
                for v in &x.variants {
                    item(
                        format!("{}::{}", x.ident, v.ident),
                        "variant",
                        &[&x.attrs, &v.attrs],
                    );
                }
            }
            Item::Union(x) if public(&x.vis) => item(x.ident.to_string(), "union", &[&x.attrs]),
            Item::Const(x) if public(&x.vis) => item(x.ident.to_string(), "constant", &[&x.attrs]),
            Item::Static(x) if public(&x.vis) => item(x.ident.to_string(), "static", &[&x.attrs]),
            Item::Type(x) if public(&x.vis) => item(x.ident.to_string(), "type", &[&x.attrs]),
            Item::Macro(x) if x.ident.is_some() => {
                return Err(format!(
                    "unsupported macro definition in {} for the facade record",
                    s.source
                ));
            }
            Item::Trait(x) if public(&x.vis) => {
                item(x.ident.to_string(), "trait", &[&x.attrs]);
                for t in &x.items {
                    let (name, kind, attrs) = match t {
                        syn::TraitItem::Fn(f) => {
                            (f.sig.ident.to_string(), "trait-method", &f.attrs)
                        }
                        syn::TraitItem::Type(t) => (t.ident.to_string(), "trait-type", &t.attrs),
                        syn::TraitItem::Const(c) => {
                            (c.ident.to_string(), "trait-constant", &c.attrs)
                        }
                        _ => continue,
                    };
                    item(format!("{}::{name}", x.ident), kind, &[&x.attrs, attrs]);
                }
            }
            Item::Impl(x) if x.trait_.is_none() => {
                let syn::Type::Path(p) = x.self_ty.as_ref() else {
                    continue;
                };
                let Some(ty) = p.path.segments.last() else {
                    continue;
                };
                // A public item of an inherent impl has a path through its type. The record reads
                // it only where the type is defined, so an impl elsewhere with a public item is
                // refused. No such impl exists today.
                let local = p.path.segments.len() == 1 && defined.contains(&ty.ident.to_string());
                let has_public = x.items.iter().any(|i| match i {
                    syn::ImplItem::Fn(f) => public(&f.vis),
                    syn::ImplItem::Const(c) => public(&c.vis),
                    syn::ImplItem::Type(t) => public(&t.vis),
                    _ => false,
                });
                if has_public && !local {
                    return Err(format!(
                        "{}: an inherent impl with a public item for a type that the file does not define; the facade record reads public methods only beside their type",
                        s.source
                    ));
                }
                if !types.contains(&ty.ident.to_string()) {
                    continue;
                }
                for i in &x.items {
                    let (member, kind, attrs, vis) = match i {
                        syn::ImplItem::Fn(f) => {
                            (f.sig.ident.to_string(), "method", &f.attrs, &f.vis)
                        }
                        syn::ImplItem::Const(c) => {
                            (c.ident.to_string(), "associated-constant", &c.attrs, &c.vis)
                        }
                        syn::ImplItem::Type(t) => {
                            (t.ident.to_string(), "associated-type", &t.attrs, &t.vis)
                        }
                        _ => continue,
                    };
                    if public(vis) {
                        item(format!("{}::{member}", ty.ident), kind, &[&x.attrs, attrs]);
                    }
                }
            }
            Item::Use(x) if public(&x.vis) && !root => {
                let mut paths = Vec::new();
                uses(&x.tree, String::new(), &mut paths);
                for (alias, path) in paths {
                    let defined = definition(&module_path(&path, module, names)?, reexports);
                    reexported.push((
                        alias,
                        defined,
                        String::new(),
                        cfg(&x.attrs),
                        hidden(&x.attrs),
                    ));
                }
            }
            _ => {}
        }
    }
    out.extend(reexported);
    Ok(out)
}
// SPEC-19 stage D §5: every path of the facade, the item that defines it, its kind, its cfg and
// whether it is doc(hidden). A path is a public module of the facade root (`pub mod m`, or a
// `pub use` of a module), each path of that module that `module_items` gives, a root item (`pub
// use` of an item), or an item declared in the root. The methods and variants of a type that
// another path re-exports are not listed; the type is.
fn facade_record(
    sources: &[Source],
    crates: &[Crate],
    names: &Names,
    reexports: &BTreeMap<(String, String), String>,
) -> Result<Vec<Value>, String> {
    let mut items = BTreeMap::new();
    for s in sources
        .iter()
        .filter(|s| s.module != "lib" || s.region == "compatibility-aggregate")
    {
        items.insert(s.module.clone(), module_items(s, names, reexports)?);
    }
    let mut kinds: BTreeMap<String, String> = names
        .modules
        .iter()
        .map(|m| (format!("crate::{m}"), "module".to_string()))
        .collect();
    for list in items.values() {
        for (_, defined, kind, _, _) in list {
            if !kind.is_empty() {
                kinds.insert(defined.clone(), kind.clone());
            }
        }
    }
    let kind = |defined: &str, path: &str| {
        kinds.get(defined).cloned().ok_or_else(|| {
            format!("the facade path {path} resolves to {defined}, which no module defines")
        })
    };
    let facade = crates
        .iter()
        .position(|c| c.facade)
        .ok_or("no facade package")?;
    let name = &crates[facade].lib;
    let root = sources
        .iter()
        .find(|s| s.krate == facade && s.region == "compatibility-aggregate")
        .ok_or("the facade has no root file")?;
    let mut out = Vec::new();
    let module = |out: &mut Vec<Value>,
                  alias: &str,
                  m: &str,
                  attrs: &[syn::Attribute]|
     -> Result<(), String> {
        let cfgs = cfg(attrs);
        let hide = hidden(attrs);
        out.push(json!({"path":format!("{name}::{alias}"),"defines":format!("crate::{m}"),"kind":"module","cfg":cfgs,"hidden":hide}));
        for (symbol, defined, _, c, h) in items.get(m).map(Vec::as_slice).unwrap_or_default() {
            let path = format!("{name}::{alias}::{symbol}");
            let k = kind(defined, &path)?;
            let all = [cfgs.clone(), c.clone()].concat();
            let hide = hide || *h;
            out.push(json!({"path":path,"defines":defined,"kind":k,"cfg":all,"hidden":hide}));
        }
        Ok(())
    };
    for (symbol, defined, k, c, h) in items.get("lib").map(Vec::as_slice).unwrap_or_default() {
        out.push(json!({"path":format!("{name}::{symbol}"),"defines":defined,"kind":k,"cfg":c,"hidden":h}));
    }
    for i in &root.ast.items {
        match i {
            Item::Mod(x) if public(&x.vis) => module(
                &mut out,
                &x.ident.to_string(),
                &x.ident.to_string(),
                &x.attrs,
            )?,
            Item::Use(x) if public(&x.vis) => {
                let mut paths = Vec::new();
                uses(&x.tree, String::new(), &mut paths);
                for (alias, path) in paths {
                    let target = module_path(&path, "lib", names)?;
                    let tail = target.trim_start_matches("crate::");
                    if names.modules.contains(tail) {
                        module(&mut out, &alias, tail, &x.attrs)?;
                    } else {
                        let defined = definition(&target, reexports);
                        let path = format!("{name}::{alias}");
                        let k = kind(&defined, &path)?;
                        out.push(json!({"path":path,"defines":defined,"kind":k,"cfg":cfg(&x.attrs),"hidden":hidden(&x.attrs)}));
                    }
                }
            }
            _ => {}
        }
    }
    out.sort_by(|a, b| a["path"].as_str().cmp(&b["path"].as_str()));
    Ok(out)
}
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let root = fs::canonicalize(env::args().nth(1).unwrap_or_else(|| "../..".into()))?;
    let metadata = std::process::Command::new(env!("CARGO"))
        .args([
            "metadata",
            "--format-version",
            "1",
            "--no-deps",
            "--manifest-path",
        ])
        .arg(root.join("implementations/rust/Cargo.toml"))
        .output()?;
    if !metadata.status.success() {
        return Err("Cargo dependency metadata failed".into());
    }
    let metadata: Value = serde_json::from_slice(&metadata.stdout)?;
    let workspace_root = fs::canonicalize(
        metadata["workspace_root"]
            .as_str()
            .ok_or("Cargo workspace root missing")?,
    )?;
    let members: BTreeSet<&str> = metadata["workspace_members"]
        .as_array()
        .ok_or("Cargo workspace members missing")?
        .iter()
        .filter_map(Value::as_str)
        .collect();
    let packages: Vec<&Value> = metadata["packages"]
        .as_array()
        .ok_or("Cargo packages missing")?
        .iter()
        .filter(|p| p["id"].as_str().is_some_and(|id| members.contains(id)))
        .collect();
    let member_names: BTreeSet<&str> = packages.iter().filter_map(|p| p["name"].as_str()).collect();
    let mut crates = Vec::new();
    for p in &packages {
        let package = p["name"].as_str().ok_or("Cargo package name missing")?;
        let lib = p["targets"]
            .as_array()
            .ok_or("Cargo targets missing")?
            .iter()
            .find(|t| {
                t["kind"]
                    .as_array()
                    .is_some_and(|k| k.iter().any(|k| k == "lib" || k == "rlib"))
            })
            .ok_or_else(|| format!("the workspace package {package} has no library"))?;
        let manifest = fs::canonicalize(
            p["manifest_path"]
                .as_str()
                .ok_or("Cargo manifest missing")?,
        )?;
        let mut external: BTreeSet<String> = ["std", "core", "alloc"]
            .into_iter()
            .map(str::to_string)
            .collect();
        let mut dependencies = Vec::new();
        let mut every_kind = Vec::new();
        for dependency in p["dependencies"]
            .as_array()
            .ok_or("Cargo dependencies missing")?
        {
            let name = dependency["name"]
                .as_str()
                .ok_or("Cargo dependency name missing")?;
            if member_names.contains(name) && name != package {
                if dependency["kind"].is_null() {
                    dependencies.push(name.to_string());
                }
                every_kind.push(name.to_string());
                continue;
            }
            external.insert(
                dependency["rename"]
                    .as_str()
                    .unwrap_or(name)
                    .replace('-', "_"),
            );
        }
        dependencies.sort();
        dependencies.dedup();
        every_kind.sort();
        every_kind.dedup();
        crates.push(Crate {
            package: package.to_string(),
            lib: lib["name"]
                .as_str()
                .ok_or("Cargo library name missing")?
                .to_string(),
            root: fs::canonicalize(
                lib["src_path"]
                    .as_str()
                    .ok_or("Cargo library path missing")?,
            )?,
            facade: manifest == workspace_root.join("Cargo.toml"),
            dependencies,
            every_kind,
            external,
        });
    }
    crates.sort_by(|a, b| a.package.cmp(&b.package));
    if crates.iter().filter(|c| c.facade).count() != 1 {
        return Err(
            "the package at the workspace root is the facade, and there must be one".into(),
        );
    }
    let mut names = Names {
        workspace: crates.iter().map(|c| c.lib.clone()).collect(),
        ..Names::default()
    };
    let mut sources = Vec::new();
    for (index, krate) in crates.iter().enumerate() {
        let dir = krate.root.parent().ok_or("a crate root has no directory")?;
        let mut files = fs::read_dir(dir)?
            .map(|e| e.map(|e| e.path()))
            .collect::<Result<Vec<_>, _>>()?;
        files.sort();
        for file in files {
            if file.is_dir() {
                return Err(format!(
                    "unsupported nested production module directory {}",
                    file.display()
                )
                .into());
            }
            if file.extension().is_none_or(|e| e != "rs") {
                continue;
            }
            let module = file.file_stem().unwrap().to_str().unwrap().to_string();
            let source = relative(&root, &file)?;
            if owner(&module, "") == "unclassified" {
                return Err(format!("unclassified production module {source}").into());
            }
            let ast = syn::parse_file(&fs::read_to_string(&file)?)?;
            let region = if file == krate.root {
                for item in &ast.items {
                    if let Item::Mod(m) = item {
                        if !names.modules.insert(m.ident.to_string()) {
                            return Err(format!(
                                "the module {} is declared twice in the workspace",
                                m.ident
                            )
                            .into());
                        }
                    }
                }
                if krate.facade {
                    "compatibility-aggregate"
                } else {
                    // D-4 and D-6: a member root declares its modules and brings lower names
                    // into its crate with private `use` lines. It has no other item, and only
                    // the facade root re-exports.
                    for item in &ast.items {
                        let allowed = match item {
                            Item::Mod(_) => true,
                            Item::Use(u) => {
                                !public(&u.vis) && matches!(u.vis, Visibility::Inherited)
                            }
                            _ => false,
                        };
                        if !allowed {
                            return Err(format!(
                                "the member root {source} may hold only `mod` declarations and private `use` lines; only the facade root re-exports"
                            )
                            .into());
                        }
                    }
                    "crate-root"
                }
            } else if krate.facade && module == "wasm" {
                "host-adapter"
            } else {
                "semantic-owner"
            };
            sources.push(Source {
                krate: index,
                module,
                source,
                region,
                ast,
            });
        }
    }
    // The root aliases of each crate: the facade's public `use` items, and every `use` item of a
    // member's root, which brings the modules and items of lower crates into that crate.
    let mut root_aliases = vec![BTreeMap::new(); crates.len()];
    let mut reexports = BTreeMap::new();
    for s in &sources {
        let at_root = s.region == "compatibility-aggregate" || s.region == "crate-root";
        for item in &s.ast.items {
            let Item::Use(u) = item else { continue };
            let mut paths = Vec::new();
            uses(&u.tree, String::new(), &mut paths);
            if at_root && (public(&u.vis) || s.region == "crate-root") {
                for (name, path) in &paths {
                    root_aliases[s.krate].insert(
                        name.clone(),
                        module_path(path, "lib", &names)?
                            .trim_start_matches("crate::")
                            .to_string(),
                    );
                }
            } else if !at_root && public(&u.vis) {
                for (name, path) in paths {
                    reexports.insert(
                        (s.module.clone(), name),
                        module_path(&path, &s.module, &names)?,
                    );
                }
            }
        }
    }
    let mut exports = Vec::new();
    let mut dependencies = Vec::new();
    for s in &sources {
        let (module, source, region, ast) =
            (s.module.as_str(), s.source.as_str(), s.region, &s.ast);
        let package = crates[s.krate].package.as_str();
        let aggregate = &root_aliases[s.krate];
        let external = &crates[s.krate].external;
        let first_export = exports.len();
        for attribute in &ast.attrs {
            attribute_meta(&attribute.meta)?;
        }
        let mut aliases = BTreeMap::new();
        for item in &ast.items {
            let name = match item {
                Item::Fn(i) => Some(i.sig.ident.to_string()),
                Item::Struct(i) => Some(i.ident.to_string()),
                Item::Enum(i) => Some(i.ident.to_string()),
                Item::Union(i) => Some(i.ident.to_string()),
                Item::Trait(i) => Some(i.ident.to_string()),
                Item::Type(i) => Some(i.ident.to_string()),
                Item::Const(i) => Some(i.ident.to_string()),
                _ => None,
            };
            if let Some(name) = name {
                aliases.insert(name.clone(), format!("crate::{module}::{name}"));
            }
        }
        for item in &ast.items {
            if let Item::ExternCrate(x) = item {
                let target = x.ident.to_string();
                let alias = x
                    .rename
                    .as_ref()
                    .map(|(_, n)| n.to_string())
                    .unwrap_or_else(|| target.clone());
                aliases.insert(alias, target);
            }
            if let Item::Use(u) = item {
                let mut paths = Vec::new();
                uses(&u.tree, String::new(), &mut paths);
                for (a, p) in paths {
                    if a == "*" {
                        return Err(format!("unsupported glob import in {source}").into());
                    }
                    aliases.insert(a, module_path(&p, module, &names)?);
                }
            }
        }
        for item in &ast.items {
            match item {
                Item::Mod(x) => {
                    if module_path_attribute(&x.attrs) {
                        return Err(format!(
                            "unsupported production module path attribute in {source}"
                        )
                        .into());
                    }
                    if x.content.is_some() {
                        return Err(
                            format!("unsupported inline production module in {source}").into()
                        );
                    }
                    if public(&x.vis) {
                        record(
                            &mut exports,
                            &x.ident.to_string(),
                            &x.ident.to_string(),
                            source,
                            "module",
                            &x.attrs,
                        );
                    }
                }
                Item::Fn(x) if public(&x.vis) => record(
                    &mut exports,
                    module,
                    &x.sig.ident.to_string(),
                    source,
                    "function",
                    &x.attrs,
                ),
                Item::Struct(x) if public(&x.vis) => record(
                    &mut exports,
                    module,
                    &x.ident.to_string(),
                    source,
                    "struct",
                    &x.attrs,
                ),
                Item::Enum(x) if public(&x.vis) => record(
                    &mut exports,
                    module,
                    &x.ident.to_string(),
                    source,
                    "enum",
                    &x.attrs,
                ),
                Item::Union(x) if public(&x.vis) => record(
                    &mut exports,
                    module,
                    &x.ident.to_string(),
                    source,
                    "union",
                    &x.attrs,
                ),
                Item::Trait(x) if public(&x.vis) => {
                    record(
                        &mut exports,
                        module,
                        &x.ident.to_string(),
                        source,
                        "trait",
                        &x.attrs,
                    );
                    for item in &x.items {
                        let (name, kind, attrs) = match item {
                            syn::TraitItem::Fn(f) => {
                                (f.sig.ident.to_string(), "trait-method", &f.attrs)
                            }
                            syn::TraitItem::Type(t) => {
                                (t.ident.to_string(), "trait-type", &t.attrs)
                            }
                            syn::TraitItem::Const(c) => {
                                (c.ident.to_string(), "trait-constant", &c.attrs)
                            }
                            _ => continue,
                        };
                        record(
                            &mut exports,
                            module,
                            &format!("{}::{name}", x.ident),
                            source,
                            kind,
                            attrs,
                        );
                    }
                }
                Item::Const(x) if public(&x.vis) => record(
                    &mut exports,
                    module,
                    &x.ident.to_string(),
                    source,
                    "constant",
                    &x.attrs,
                ),
                Item::Static(x) if public(&x.vis) => record(
                    &mut exports,
                    module,
                    &x.ident.to_string(),
                    source,
                    "static",
                    &x.attrs,
                ),
                Item::Type(x) if public(&x.vis) => record(
                    &mut exports,
                    module,
                    &x.ident.to_string(),
                    source,
                    "type",
                    &x.attrs,
                ),
                Item::Use(x) if public(&x.vis) => {
                    let mut paths = Vec::new();
                    uses(&x.tree, String::new(), &mut paths);
                    for (a, p) in paths {
                        record(&mut exports, module, &a, source, "reexport", &x.attrs);
                        if let Some(e) = exports.last_mut() {
                            let p = module_path(&p, module, &names)?;
                            let parts: Vec<_> = p.split("::").filter(|v| *v != "crate").collect();
                            let target_owner = owner(
                                parts.first().copied().unwrap_or(""),
                                parts.get(1).copied().unwrap_or(""),
                            );
                            e["owner"] = json!(target_owner);
                            e["contract"] =
                                json!(format!("rhizomatic.{target_owner}/native-api/1"));
                            e["target"] = json!(p);
                            e["semantics"] = json!(semantics(target_owner, module, &a, "reexport"));
                            e["classification"] = json!("compatibility_reexport");
                        }
                    }
                }
                Item::Impl(x) => {
                    let name = match x.self_ty.as_ref() {
                        syn::Type::Path(p) => p
                            .path
                            .segments
                            .last()
                            .map(|s| s.ident.to_string())
                            .unwrap_or_default(),
                        _ => return Err(format!("unsupported impl type in {source}").into()),
                    };
                    for i in &x.items {
                        let (member, kind, attrs, vis) = match i {
                            syn::ImplItem::Fn(f) => {
                                (f.sig.ident.to_string(), "method", &f.attrs, &f.vis)
                            }
                            syn::ImplItem::Const(c) => {
                                (c.ident.to_string(), "associated-constant", &c.attrs, &c.vis)
                            }
                            syn::ImplItem::Type(t) => {
                                (t.ident.to_string(), "associated-type", &t.attrs, &t.vis)
                            }
                            _ => continue,
                        };
                        if public(vis) {
                            record(
                                &mut exports,
                                module,
                                &format!("{name}::{member}"),
                                source,
                                kind,
                                attrs,
                            );
                        }
                    }
                }
                _ => {}
            }
            let symbol = match item {
                Item::Fn(x) => x.sig.ident.to_string(),
                Item::Struct(x) => x.ident.to_string(),
                Item::Enum(x) => x.ident.to_string(),
                Item::Union(x) => x.ident.to_string(),
                Item::Const(x) => x.ident.to_string(),
                Item::Static(x) => x.ident.to_string(),
                Item::Type(x) => x.ident.to_string(),
                Item::Impl(x) => match x.self_ty.as_ref() {
                    syn::Type::Path(p) => p.path.segments.last().unwrap().ident.to_string(),
                    _ => String::new(),
                },
                Item::Use(_) => "<import>".into(),
                _ => String::new(),
            };
            let mut visitor = Paths {
                aliases: aliases.clone(),
                module: module.into(),
                names: names.clone(),
                symbol,
                impl_name: None,
                paths: BTreeSet::new(),
                imports: BTreeSet::new(),
                macros: BTreeSet::new(),
                unsupported: Vec::new(),
            };
            visitor.visit_item(item);
            if !visitor.unsupported.is_empty() {
                return Err(format!("{source}: {}", visitor.unsupported.join("; ")).into());
            }
            for (symbol, path) in visitor.imports {
                dependency_record(
                    &mut dependencies,
                    &Position {
                        source,
                        module,
                        symbol: &symbol,
                        region,
                        package,
                    },
                    &path,
                    true,
                    aggregate,
                    external,
                    &reexports,
                )?;
            }
            for (symbol, path) in visitor.paths {
                dependency_record(
                    &mut dependencies,
                    &Position {
                        source,
                        module,
                        symbol: &symbol,
                        region,
                        package,
                    },
                    &path,
                    false,
                    aggregate,
                    external,
                    &reexports,
                )?;
            }
            for (symbol, name) in visitor.macros {
                dependencies.push(json!({"source":source,"crate":package,"symbol":symbol,"owner":owner(module,&symbol),"form":"macro-region","macros":[name],"status":"parsed-known-macro-arguments"}));
            }
        }
        for e in &mut exports[first_export..] {
            e["crate"] = json!(package);
        }
    }
    exports.sort_by(|a, b| a["id"].as_str().cmp(&b["id"].as_str()));
    let facade = facade_record(&sources, &crates, &names, &reexports)?;
    let crates: Vec<Value> = crates
        .iter()
        .map(|c| {
            Ok(json!({"package":c.package,"root":relative(&root, &c.root)?,"facade":c.facade,"dependencies":c.dependencies,"allDependencies":c.every_kind}))
        })
        .collect::<Result<_, String>>()?;
    println!(
        "{}",
        serde_json::to_string_pretty(
            &json!({"format":"rhizomatic-semantic-api-inventory/1","witness":"rust","analysis":"syn-2 AST; all source cfg regions; crate paths and imported aliases; known macro arguments parsed as Rust/JSON syntax; unknown macro/import forms fail closed; no compiler trait-resolution proof","exports":exports,"dependencies":dependencies,"crates":crates,"facade":facade})
        )?
    );
    Ok(())
}
