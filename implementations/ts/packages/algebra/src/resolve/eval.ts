import {
  EvaluationBudget,
  type LogicalTreeSummary,
  type MaterializationEvaluationLimits,
} from "./evaluation-budget.js";
// Term evaluation: select/union/mask over DSet (SPEC-2 §4.1-4.3), group into HView (§4.4),
// prune over HView (§4.6). eval is a pure function; order-blind; deterministic (SPEC-2 §5).
// Sorts are checked at evaluation time in v0 (ERRATA-2 E9).

import { array, encode, map, tstr } from "../delta/cbor.js";
import { bytesToHex } from "../delta/hash.js";
import { hviewCanonicalHex, type HVEntry, type HView } from "../algebra/hview.js";
import {
  refuseAliasedReading,
  resolveView,
  viewCanonicalHex,
  type Schema,
  type View,
} from "../resolve-kernel/resolution.js";
export { firstByOrder } from "../resolve-kernel/resolution.js";
import {
  comparePrimitives,
  evalPredOn,
  strMatch,
  substituteHoles,
  type Bindings,
  type InViewExtract,
  type Pred,
  type StrMatch,
} from "../syntax/pred.js";
import { VOCAB_PREFIX } from "../delta/vocab.js";
import { bindReadingVariables } from "../syntax/bind-reading.js";
import { SchemaRegistry } from "../schema/schema.js";
import { DeltaSet, fork, merge } from "../delta/set.js";
import type { Delta } from "../delta/types.js";

/** The authors a governed read accepts, chosen by the caller rather than the delta set. */
export type AuthorSelection = ReadonlySet<string> | ((author: string) => boolean);

/**
 * The validity and author slice for a governed read. It does not resolve competing claims or
 * suppress negations; callers choose those rules separately. Iteration keeps input order.
 */
export function governedDeltas(input: DeltaSet, now: number, authors: AuthorSelection): DeltaSet {
  if (!Number.isFinite(now)) throw new Error("now must be a finite number");
  const admits = typeof authors === "function" ? authors : (author: string) => authors.has(author);
  return fork(
    input,
    (d) => admits(d.claims.author) && d.claims.validFrom <= now && validBefore(d.claims, now),
  );
}

/**
 * Pick the latest signed creation claim per caller-projected key after governance and validity.
 * This helper DOES NOT apply a negation mask. Pass already-masked candidates when negations
 * matter; otherwise a newer negated claim can win. Equal timestamps choose the smaller id.
 */
export function latestByKey(
  input: DeltaSet,
  now: number,
  authors: AuthorSelection,
  keyOf: (delta: Delta) => string | undefined,
): ReadonlyMap<string, Delta> {
  const winners = new Map<string, Delta>();
  for (const delta of governedDeltas(input, now, authors)) {
    const key = keyOf(delta);
    if (key === undefined) continue;
    const current = winners.get(key);
    if (
      current === undefined ||
      delta.claims.timestamp > current.claims.timestamp ||
      (delta.claims.timestamp === current.claims.timestamp && delta.id < current.id)
    ) {
      winners.set(key, delta);
    }
  }
  return new Map([...winners].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

import type { GroupKey, SchemaRefT, Term } from "../syntax/model.js";
import { ownField, validBefore } from "../delta/own.js";
export type { GroupKey, MaskPolicy, SchemaRefT, Term } from "../syntax/model.js";
export { termContainsInView } from "../syntax/term-analysis.js";
import { checkGroupKey, unknownTermKind } from "../syntax/term-analysis.js";

interface DSetResult {
  readonly sort: "dset";
  readonly set: DeltaSet;
  // Negation tags from mask(annotate); consumed by group (E7) or surfaced at top level (E2).
  readonly negated: ReadonlySet<string>;
  readonly annotated: boolean;
}

interface HViewResult {
  readonly sort: "hview";
  readonly hview: HView;
}

// The terminal sort: no operator consumes a View (SPEC-2 §4.7, ERRATA-5 R7).
interface ViewResult {
  readonly sort: "view";
  readonly view: View;
}

export type EvalResult = DSetResult | HViewResult | ViewResult;

const dsetResult = (set: DeltaSet): DSetResult => ({
  sort: "dset",
  set,
  negated: new Set(),
  annotated: false,
});

function expectDSet(r: EvalResult, op: string): DSetResult {
  if (r.sort !== "dset") throw new Error(`${op} requires a DSet operand (E9)`);
  return r;
}

function expectHView(r: EvalResult, op: string): HViewResult {
  if (r.sort !== "hview") throw new Error(`${op} requires an HView operand (E9)`);
  return r;
}

// negated(d, D) per SPEC-2 §4.3, over candidate negations restricted by `trusted` (E4).
// Memoized with an in-progress default of "not negated" (E5 recursion guard).
// The walk keeps its own stack, so a chain of any length does not grow the call stack (issue
// #211). Each frame is one call of the recursive form `negators(id).some((n) => !negated(n))`:
// it visits the negators in order and stops at the first one that stands.
function computeNegated(d: DeltaSet, trusted?: (n: Delta) => boolean): Set<string> {
  const negators = new Map<string, string[]>(); // target delta id -> negation delta ids
  for (const n of d) {
    if (trusted !== undefined && !trusted(n)) continue;
    for (const ptr of n.claims.pointers) {
      if (ptr.role === "negates" && ptr.target.kind === "delta") {
        const list = negators.get(ptr.target.deltaRef.delta);
        if (list === undefined) negators.set(ptr.target.deltaRef.delta, [n.id]);
        else list.push(n.id);
      }
    }
  }
  const memo = new Map<string, boolean>();
  const isNegated = (start: string): boolean => {
    const cached = memo.get(start);
    if (cached !== undefined) return cached;
    // guard: cycles are impossible with verified ids, but degrade safely. An id in progress
    // answers "not negated" from the memo.
    memo.set(start, false);
    const stack = [{ id: start, negators: negators.get(start) ?? [], next: 0 }];
    // The answer of the frame that just ended, or of a memo hit, for the frame now on top.
    let answer: boolean | undefined;
    while (stack.length > 0) {
      const frame = stack[stack.length - 1]!;
      if (answer === false) {
        // A standing negator: this delta is negated, and its frame ends.
        memo.set(frame.id, true);
        stack.pop();
        answer = true;
        continue;
      }
      answer = undefined;
      if (frame.next === frame.negators.length) {
        memo.set(frame.id, false);
        stack.pop();
        answer = false;
        continue;
      }
      const nid = frame.negators[frame.next++]!;
      const known = memo.get(nid);
      if (known !== undefined) {
        answer = known;
        continue;
      }
      memo.set(nid, false);
      stack.push({ id: nid, negators: negators.get(nid) ?? [], next: 0 });
    }
    return memo.get(start)!;
  };
  const out = new Set<string>();
  for (const delta of d) if (isNegated(delta.id)) out.add(delta.id);
  return out;
}

// --- the aliased closure (SPEC-9 §4.1) -----------------------------------------------------------

const ALIAS_FRAGMENT = `${VOCAB_PREFIX}.alias.fragment`;
const ALIAS_SLOT = `${VOCAB_PREFIX}.alias.slot`;
const ALIAS_CONCEPT = `${VOCAB_PREFIX}.alias.concept`;

export interface AliasedSpec {
  readonly name: string;
  readonly via?: string;
  readonly trust?: Pred;
}

// closure(A, D): name → slots → fragments, one hop, computed against the AMBIENT evaluation
// input. The trust predicate restricts every participant — mappings, slot declarations, and the
// negations of both — and negation chains are walked within the trusted set only (mask(trust)
// semantics). Returns the closure sorted by the canonical string order; the name is always a
// member, so an aliased with no surviving mappings degrades to exact(name).
export function aliasClosure(input: DeltaSet, spec: AliasedSpec, root?: string): string[] {
  const trustPred = spec.trust;
  const trusted =
    trustPred === undefined ? undefined : (n: Delta) => evalPredOn(trustPred, n, root);
  const negated = computeNegated(input, trusted);
  const mappings: { fragment: string; slot: string }[] = [];
  const slotConcepts = new Map<string, Set<string>>();
  for (const d of input) {
    if (trusted !== undefined && !trusted(d)) continue;
    if (negated.has(d.id)) continue;
    const fragments: string[] = [];
    const slots: string[] = [];
    const concepts: string[] = [];
    for (const ptr of d.claims.pointers) {
      if (ptr.role === ALIAS_FRAGMENT && ptr.target.kind === "primitive") {
        if (typeof ptr.target.value === "string") fragments.push(ptr.target.value);
      } else if (ptr.role === ALIAS_SLOT && ptr.target.kind === "entity") {
        slots.push(ptr.target.entity.id);
      } else if (ptr.role === ALIAS_CONCEPT && ptr.target.kind === "entity") {
        concepts.push(ptr.target.entity.id);
      }
    }
    // Mapping claim: ≥1 fragment × ≥1 slot, cross product (SPEC-9 §3). Anything else with the
    // alias roles is not a mapping and is ignored here (graceful degradation).
    for (const fragment of fragments) for (const slot of slots) mappings.push({ fragment, slot });
    // Slot declaration: ≥1 slot × ≥1 concept (SPEC-9 §2).
    for (const slot of slots) {
      for (const concept of concepts) {
        let set = slotConcepts.get(slot);
        if (set === undefined) {
          set = new Set();
          slotConcepts.set(slot, set);
        }
        set.add(concept);
      }
    }
  }
  const eligible =
    spec.via === undefined
      ? mappings
      : mappings.filter((m) => slotConcepts.get(m.slot)?.has(spec.via!) ?? false);
  const slotsOfName = new Set(eligible.filter((m) => m.fragment === spec.name).map((m) => m.slot));
  const closure = new Set<string>([spec.name]);
  for (const m of eligible) if (slotsOfName.has(m.slot)) closure.add(m.fragment);
  return [...closure].sort(comparePrimitives);
}

// Expand an aliased StrMatch to its inSet form against the ambient input; other forms pass.
function expandStrMatch(m: StrMatch, input: DeltaSet, root: string | undefined): StrMatch {
  if (m.kind !== "aliased") return m;
  return { kind: "inSet", values: aliasClosure(input, m, root) };
}

// Expand every aliased StrMatch in a predicate (ppred role/context) against the ambient input.
// Applied where predicates meet data (select / mask-trust), after hole substitution (SPEC-9 §4.1).
export function expandAliased(pred: Pred, input: DeltaSet, root: string | undefined): Pred {
  switch (pred.kind) {
    case "true":
    case "false":
    case "match":
    case "actsFor":
      return pred;
    case "hasPointer": {
      const p = pred.ppred;
      const role = p.role === undefined ? undefined : expandStrMatch(p.role, input, root);
      const context = p.context === undefined ? undefined : expandStrMatch(p.context, input, root);
      if (role === p.role && context === p.context) return pred;
      return {
        kind: "hasPointer",
        ppred: {
          ...p,
          ...(role === undefined ? {} : { role }),
          ...(context === undefined ? {} : { context }),
        },
      };
    }
    case "and":
      return {
        kind: "and",
        left: expandAliased(pred.left, input, root),
        right: expandAliased(pred.right, input, root),
      };
    case "or":
      return {
        kind: "or",
        left: expandAliased(pred.left, input, root),
        right: expandAliased(pred.right, input, root),
      };
    case "not":
      return { kind: "not", pred: expandAliased(pred.pred, input, root) };
    case "inView":
      // Aliased matches inside the sub-term expand during its own evaluation.
      return pred;
  }
}

// --- reflective predicates (SPEC-2 §3.1) ----------------------------------------------------------

// The reflected string set: extract a facet from every delta of the sub-view.
function extractReflected(extract: InViewExtract, set: DeltaSet): string[] {
  const out = new Set<string>();
  for (const d of set) {
    if (extract.kind === "field") {
      out.add(extract.field === "author" ? d.claims.author : d.id);
      continue;
    }
    for (const ptr of d.claims.pointers) {
      if (ptr.role !== extract.role) continue;
      const t = ptr.target;
      if (t.kind === "entity") out.add(t.entity.id);
      else if (t.kind === "delta") out.add(t.deltaRef.delta);
      else if (typeof t.value === "string") out.add(t.value);
    }
  }
  return [...out].sort(comparePrimitives);
}

// Lower every inView to its inSet form: evaluate the sub-term against the AMBIENT input (not the
// enclosing operator's operand — a grant landing anywhere may flip a negation's standing), once
// per operator application. Applied where predicates meet data (select / mask-trust), beside hole
// substitution and alias expansion. The lowered predicate is inside the SPEC-2 §3 fragment.
function resolveReflective(
  pred: Pred,
  input: DeltaSet,
  root: string | undefined,
  registry: SchemaRegistry | undefined,
  bindings: Bindings | undefined,
  budget?: EvaluationBudget,
  memo?: ChildMemo,
): Pred {
  switch (pred.kind) {
    case "inView": {
      const sub = evalTermWithin(pred.term, input, root, registry, bindings, budget, memo);
      if (sub.sort !== "dset") throw new Error("inView.term must evaluate to a DSet (E9)");
      return {
        kind: "match",
        field: pred.field,
        cmp: "inSet",
        constant: extractReflected(pred.extract, sub.set),
      };
    }
    case "and":
      return {
        kind: "and",
        left: resolveReflective(pred.left, input, root, registry, bindings, budget, memo),
        right: resolveReflective(pred.right, input, root, registry, bindings, budget, memo),
      };
    case "or":
      return {
        kind: "or",
        left: resolveReflective(pred.left, input, root, registry, bindings, budget, memo),
        right: resolveReflective(pred.right, input, root, registry, bindings, budget, memo),
      };
    case "not":
      return {
        kind: "not",
        pred: resolveReflective(pred.pred, input, root, registry, bindings, budget, memo),
      };
    case "actsFor":
      throw new Error("actsFor requires an explicit principal resolver (SPEC-14)");
    default:
      return pred;
  }
}

// group(key, D) @ root — filing rules per ERRATA-2 E6; annotate tags thread into entries (E7).
function evalGroup(
  key: GroupKey,
  operand: DSetResult,
  root: string,
  budget?: EvaluationBudget,
): HView {
  checkGroupKey(key);
  let entries = 0;
  const buckets = new Map<string, Map<string, HVEntry>>(); // prop -> deltaId -> entry
  const file = (prop: string, d: Delta) => {
    let bucket = buckets.get(prop);
    if (bucket === undefined) {
      budget?.check({ nodes: 1, entries, maxBuckets: buckets.size + 1, depth: 1 });
      bucket = new Map();
      buckets.set(prop, bucket);
    }
    if (!bucket.has(d.id)) {
      budget?.check({ nodes: 1, entries: entries + 1, maxBuckets: buckets.size, depth: 1 });
      entries++;
      bucket.set(d.id, { delta: d, negated: operand.negated.has(d.id) });
    }
  };
  for (const d of operand.set) {
    for (const ptr of d.claims.pointers) {
      if (ptr.target.kind !== "entity" || ptr.target.entity.id !== root) continue;
      if (key.kind === "byTargetContext") {
        const ctx = ownField(ptr.target.entity, "context");
        if (ctx !== undefined) file(ctx, d);
      } else {
        file(ptr.role, d);
      }
    }
  }
  const props = new Map<string, HVEntry[]>();
  for (const [prop, bucket] of buckets) {
    props.set(
      prop,
      [...bucket.values()].sort((a, b) => (a.delta.id < b.delta.id ? -1 : 1)),
    );
  }
  const tree = { id: root, props };
  return budget ? budget.set(tree, { nodes: 1, entries, maxBuckets: props.size, depth: 1 }) : tree;
}

// Raw term evaluation is for machinery such as federation offers and storage inspection. It does
// not make a validity claim; callers rendering a view use evalTerm with an explicit `now`.
export function evalTermRaw(
  term: Term,
  input: DeltaSet,
  root?: string,
  registry?: SchemaRegistry,
  bindings?: Bindings,
): EvalResult {
  return evalTermWithin(term, input, root, registry, bindings);
}

// ERRATA-5 R11: check every reading that a resolve applies before it evaluates anything: its own,
// and the reading of each expand it reaches, through the registry. So the refusal of an aliased
// reading order depends on the term alone, never on the entries.
function refuseAliasedReadings(
  term: Term,
  registry: SchemaRegistry | undefined,
  seen: Set<string>,
): void {
  const body = (ref: SchemaRefT) => {
    const key = ref.kind === "name" ? `name:${ref.name}` : `hash:${ref.hash}`;
    if (seen.has(key)) return;
    seen.add(key);
    const schema = registry?.resolve(ref);
    if (schema !== undefined) refuseAliasedReadings(schema.body, registry, seen);
  };
  switch (term.kind) {
    case "input":
      return;
    case "select":
    case "mask":
    case "group":
    case "prune":
      refuseAliasedReadings(term.of, registry, seen);
      return;
    case "union":
    case "intersect":
      refuseAliasedReadings(term.left, registry, seen);
      refuseAliasedReadings(term.right, registry, seen);
      return;
    case "expand": {
      const reading =
        term.reading === undefined ? undefined : registry?.resolveReading(term.reading);
      if (reading !== undefined) refuseAliasedReading(reading);
      refuseAliasedReadings(term.of, registry, seen);
      body(term.schema);
      return;
    }
    case "fix":
      body(term.schema);
      return;
    case "resolve":
      refuseAliasedReading(term.schema);
      refuseAliasedReadings(term.of, registry, seen);
      return;
    default:
      unknownTermKind(term);
  }
}

function evalTermWithin(
  term: Term,
  input: DeltaSet,
  root?: string,
  registry?: SchemaRegistry,
  bindings?: Bindings,
  budget?: EvaluationBudget,
  memo?: ChildMemo,
): EvalResult {
  switch (term.kind) {
    case "input":
      return dsetResult(input);
    case "select": {
      const of = expectDSet(
        evalTermWithin(term.of, input, root, registry, bindings, budget, memo),
        "select",
      );
      const pred = resolveReflective(
        expandAliased(substituteHoles(term.pred, bindings), input, root),
        input,
        root,
        registry,
        bindings,
        budget,
        memo,
      );
      return dsetResult(fork(of.set, (d) => evalPredOn(pred, d, root)));
    }
    case "union": {
      const left = expectDSet(
        evalTermWithin(term.left, input, root, registry, bindings, budget, memo),
        "union",
      );
      const right = expectDSet(
        evalTermWithin(term.right, input, root, registry, bindings, budget, memo),
        "union",
      );
      return dsetResult(merge(left.set, right.set));
    }
    case "intersect": {
      // left ∩ right, keyed by content-addressed id (SPEC-2 §4.9). Plain DSet result: any
      // mask(annotate) tag channel on an operand is dropped, like select/union (E14).
      const left = expectDSet(
        evalTermWithin(term.left, input, root, registry, bindings, budget, memo),
        "intersect",
      );
      const right = expectDSet(
        evalTermWithin(term.right, input, root, registry, bindings, budget, memo),
        "intersect",
      );
      return dsetResult(fork(left.set, (d) => right.set.has(d.id)));
    }
    case "mask": {
      const of = expectDSet(
        evalTermWithin(term.of, input, root, registry, bindings, budget, memo),
        "mask",
      );
      switch (term.policy.kind) {
        case "drop": {
          const negated = computeNegated(of.set);
          return dsetResult(fork(of.set, (d) => !negated.has(d.id)));
        }
        case "annotate": {
          const negated = computeNegated(of.set);
          return { sort: "dset", set: of.set, negated, annotated: true };
        }
        case "trust": {
          const pred = resolveReflective(
            expandAliased(substituteHoles(term.policy.pred, bindings), input, root),
            input,
            root,
            registry,
            bindings,
            budget,
            memo,
          );
          const negated = computeNegated(of.set, (n) => evalPredOn(pred, n, root));
          return dsetResult(fork(of.set, (d) => !negated.has(d.id)));
        }
      }
      break;
    }
    case "group": {
      if (root === undefined) throw new Error("group requires an ambient root entity (E9)");
      const of = expectDSet(
        evalTermWithin(term.of, input, root, registry, bindings, budget, memo),
        "group",
      );
      return { sort: "hview", hview: evalGroup(term.key, of, root, budget) };
    }
    case "prune": {
      const of = expectHView(
        evalTermWithin(term.of, input, root, registry, bindings, budget, memo),
        "prune",
      );
      if (term.keep === "all") return of;
      const keep = expandStrMatch(term.keep, input, root);
      const props = new Map<string, readonly HVEntry[]>();
      for (const [prop, entries] of of.hview.props) {
        if (strMatch(keep, prop)) props.set(prop, entries);
      }
      const tree = { id: of.hview.id, props };
      if (budget) budget.set(tree, summaryOfProps(props, budget));
      return { sort: "hview", hview: tree };
    }
    case "expand": {
      const of = expectHView(
        evalTermWithin(term.of, input, root, registry, bindings, budget, memo),
        "expand",
      );
      const role = expandStrMatch(term.role, input, root);
      // Resolve the child's reading once, up front — an unknown reading fails the whole
      // evaluation loudly, exactly as an unknown gather schema does (issue #23).
      const reading =
        term.reading === undefined ? undefined : lookupReading(term.reading, registry, bindings);
      const props = new Map<string, readonly HVEntry[]>();
      const childSummaries = new Map<string, LogicalTreeSummary>();
      let ownEntries = 0;
      if (budget)
        for (const [prop, entries] of of.hview.props) {
          ownEntries += entries.length;
          entries.forEach((e, n) => {
            for (const [i, h] of e.expanded ?? [])
              childSummaries.set(JSON.stringify([prop, n, i]), budget.summary(h));
          });
        }
      for (const [prop, entries] of of.hview.props) {
        props.set(
          prop,
          entries.map((e, entryIndex) => {
            let expanded: Map<number, HView> | undefined;
            let readings: Map<number, Schema> | undefined;
            e.delta.claims.pointers.forEach((ptr, i) => {
              // Only role-matching EntityRef pointers expand; everything else passes through
              // as written (E11, SPEC-3 §7 graceful degradation).
              if (ptr.target.kind !== "entity" || !strMatch(role, ptr.role)) return;
              const childBudget = budget?.descend();
              const nested = evalSchema(
                term.schema,
                input,
                ptr.target.entity.id,
                registry,
                bindings,
                childBudget,
                memo,
              );
              if (budget && childBudget) {
                const key = JSON.stringify([prop, entryIndex, i]);
                childSummaries.set(key, childBudget.summary(nested));
                budget.check(
                  combinedSummary(of.hview.props.size, ownEntries, childSummaries.values()),
                );
                budget.summaries.set(nested, childBudget.summary(nested));
              }
              expanded = expanded ?? new Map(e.expanded ?? []);
              expanded.set(i, nested);
              if (reading !== undefined) {
                readings = readings ?? new Map(e.readings ?? []);
                readings.set(i, reading);
              }
            });
            return expanded === undefined ? e : { ...e, expanded, ...(readings && { readings }) };
          }),
        );
      }
      const tree = { id: of.hview.id, props };
      if (budget) budget.set(tree, summaryOfProps(props, budget));
      return { sort: "hview", hview: tree };
    }
    case "fix":
      // The invocation instruction: ambient root is set explicitly (E10); bindings, when
      // present, become the ambient hole environment for the invoked body (E15).
      return {
        sort: "hview",
        hview: evalSchema(
          term.schema,
          input,
          term.entity,
          registry,
          term.bindings ?? bindings,
          budget,
          memo,
        ),
      };
    case "resolve": {
      refuseAliasedReadings(term, registry, new Set());
      const of = expectHView(
        evalTermWithin(term.of, input, root, registry, bindings, budget, memo),
        "resolve",
      );
      return {
        sort: "view",
        view: resolveView(bindReadingVariables(term.schema, bindings), of.hview),
      };
    }
    default:
      return unknownTermKind(term);
  }
}

// Evaluate the claims whose signed validity intervals contain the caller's instant. The filter
// happens once at the boundary so every nested term, alias lookup, and negation sees the same
// effective delta set. A negation whose interval has ended cannot suppress its target.
export function evalTerm(
  term: Term,
  input: DeltaSet,
  now: number,
  root?: string,
  registry?: SchemaRegistry,
  bindings?: Bindings,
  memo?: ChildMemo,
): EvalResult {
  return evalTermWithHooks(
    term,
    input,
    now,
    { ...(memo === undefined ? {} : { memo }) },
    root,
    registry,
    bindings,
  );
}

/** What an evaluation may carry beside its input. */
export interface EvalHooks {
  /** Bounds the work of a materialization gather. Switches the memo off. */
  readonly budget?: EvaluationBudget;
  readonly memo?: ChildMemo;
}

/**
 * `evalTerm` with an explicit budget and memo. Not part of the package surface: the
 * materialization gather and the rails use it. A budget switches the memo off.
 */
export function evalTermWithHooks(
  term: Term,
  input: DeltaSet,
  now: number,
  hooks: EvalHooks,
  root?: string,
  registry?: SchemaRegistry,
  bindings?: Bindings,
): EvalResult {
  if (!Number.isFinite(now)) throw new Error("now must be a finite number");
  const valid = fork(input, (d) => d.claims.validFrom <= now && validBefore(d.claims, now));
  return evalTermWithin(term, valid, root, registry, bindings, hooks.budget, hooks.memo);
}

/**
 * A memo of child evaluations: one schema body evaluated at one root, as each `expand` child and
 * each `fix` body is. The evaluator asks `get` before it evaluates a child, and calls `put` with
 * each child it did evaluate. A hit replaces the whole evaluation below that child.
 *
 * The evaluator knows nothing about when a stored child stays right; the memo decides what it
 * keeps. The key the evaluator offers is the schema reference as written, the bindings object in
 * effect and the root. Everything else an evaluation reads (the input, `now`, the registry) is
 * the memo owner's to hold constant: the store-backed read keeps one memo per snapshot and stores
 * only final children (SPEC-18 §4.12 readings 21 to 26).
 */
export interface ChildMemo {
  get(schema: SchemaRefT, bindings: Bindings | undefined, root: string): HView | undefined;
  put(schema: SchemaRefT, bindings: Bindings | undefined, root: string, hview: HView): void;
}

// Evaluate a named schema at a root over the SAME delta set the enclosing evaluation received
// (SPEC-2 §4.5). Termination is the schema DAG's, enforced at registry build (SPEC-3 §3).
function evalSchema(
  ref: SchemaRefT,
  input: DeltaSet,
  root: string,
  registry: SchemaRegistry | undefined,
  bindings?: Bindings,
  budget?: EvaluationBudget,
  memo?: ChildMemo,
): HView {
  const label = ref.kind === "name" ? ref.name : `pinned:${ref.hash.slice(0, 12)}…`;
  if (registry === undefined)
    throw new Error(`schema ${label} referenced but no registry supplied (E10)`);
  const schema = registry.resolve(ref);
  if (schema === undefined) throw new Error(`unknown schema: ${label} (E10/E13)`);
  // A hit would return the child without the work the budget counts, so a budget turns it off.
  const memoized = budget === undefined ? memo : undefined;
  const kept = memoized?.get(ref, bindings, root);
  if (kept !== undefined) return kept;
  const result = evalTermWithin(schema.body, input, root, registry, bindings, budget, memoized);
  if (result.sort !== "hview") {
    throw new Error(`schema ${label} body must be an HView-sort term (E10)`);
  }
  memoized?.put(ref, bindings, root, result.hview);
  return result.hview;
}

// Look up an expand's reading — the child's resolution Schema (issue #23). Mirrors evalSchema's
// error discipline: unknown references fail loudly, never fall back.
function lookupReading(
  ref: SchemaRefT,
  registry: SchemaRegistry | undefined,
  bindings?: Bindings,
): Schema {
  const label = ref.kind === "name" ? ref.name : `pinned:${ref.hash.slice(0, 12)}…`;
  if (registry === undefined)
    throw new Error(`reading ${label} referenced but no registry supplied (issue #23)`);
  const schema = registry.resolveReading(ref);
  if (schema === undefined) throw new Error(`unknown reading: ${label} (issue #23)`);
  return bindReadingVariables(schema, bindings);
}

// Canonical serialization of an evaluation result (ERRATA-2 E2, E7).
export function resultCanonicalHex(result: EvalResult): string {
  if (result.sort === "view") return viewCanonicalHex(result.view);
  if (result.sort === "hview") return hviewCanonicalHex(result.hview);
  const ids = result.set.ids().map(tstr);
  if (!result.annotated) return bytesToHex(encode(array(ids)));
  const negated = [...result.negated].sort().map(tstr);
  return bytesToHex(
    encode(
      map([
        ["ids", array(ids)],
        ["negated", array(negated)],
      ]),
    ),
  );
}

function summaryOfProps(
  props: ReadonlyMap<string, readonly HVEntry[]>,
  budget: EvaluationBudget,
): LogicalTreeSummary {
  let nodes = 1,
    entries = 0,
    maxBuckets = props.size,
    depth = 1;
  for (const es of props.values())
    for (const e of es) {
      entries++;
      for (const h of e.expanded?.values() ?? []) {
        const s = budget.summary(h);
        nodes += s.nodes;
        entries += s.entries;
        maxBuckets = Math.max(maxBuckets, s.maxBuckets);
        depth = Math.max(depth, 1 + s.depth);
      }
    }
  return { nodes, entries, maxBuckets, depth };
}
/** Profile-specific operational bounds; legacy/native entry points retain their domain. */
export function evalMaterializationTerm(
  term: Term,
  input: DeltaSet,
  at: number,
  limits: MaterializationEvaluationLimits,
  root?: string,
  registry?: SchemaRegistry,
  bindings?: Bindings,
): EvalResult {
  if (!Number.isFinite(at)) throw Error("evaluation time must be finite");
  return evalTermWithHooks(
    term,
    input,
    at,
    { budget: new EvaluationBudget(limits) },
    root,
    registry,
    bindings,
  );
}

function combinedSummary(
  buckets: number,
  ownEntries: number,
  children: Iterable<LogicalTreeSummary>,
): LogicalTreeSummary {
  let nodes = 1,
    entries = ownEntries,
    maxBuckets = buckets,
    depth = 1;
  for (const s of children) {
    nodes += s.nodes;
    entries += s.entries;
    maxBuckets = Math.max(maxBuckets, s.maxBuckets);
    depth = Math.max(depth, 1 + s.depth);
  }
  return { nodes, entries, maxBuckets, depth };
}
