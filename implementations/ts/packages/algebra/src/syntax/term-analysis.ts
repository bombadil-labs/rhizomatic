import { predContainsInView } from "./pred.js";
import type { GroupKey, Term } from "./model.js";

// Any inView anywhere in the term? Parse-time stratification and the reactor's conservative
// dispatch (SPEC-4 §4.1) both hang off this walk. Schema bodies referenced by expand/fix are the
// caller's concern (the reactor walks its registry; the parser rejects per-body).
export function termContainsInView(t: Term): boolean {
  switch (t.kind) {
    case "input":
    case "fix":
      return false;
    case "select":
      return predContainsInView(t.pred) || termContainsInView(t.of);
    case "union":
    case "intersect":
      return termContainsInView(t.left) || termContainsInView(t.right);
    case "mask":
      return (
        (t.policy.kind === "trust" && predContainsInView(t.policy.pred)) || termContainsInView(t.of)
      );
    case "group":
    case "prune":
    case "expand":
    case "resolve":
      return termContainsInView(t.of);
    default:
      return unknownTermKind(t);
  }
}

// Every kind of the native Term, once. The record type makes the compiler refuse a missing kind.
const KINDS: Readonly<Record<Term["kind"], true>> = {
  input: true,
  select: true,
  union: true,
  intersect: true,
  mask: true,
  group: true,
  prune: true,
  expand: true,
  fix: true,
  resolve: true,
};
export const TERM_KINDS: ReadonlySet<string> = new Set(Object.keys(KINDS));

// A native Term whose kind is not in the algebra is refused, never read as a known one. A caller
// can pass such a node without the JSON parser, for example an AST built by an older release.
export function unknownTermKind(t: never): never {
  const kind = String((t as { kind?: unknown } | null | undefined)?.kind);
  throw new Error(
    kind === "difference"
      ? 'unknown term kind "difference": the operator was removed from the algebra (rhizomatic issue #202)'
      : `unknown term kind "${kind}"`,
  );
}

// A native group key outside the algebra is refused, never filed as another key (issue #202).
export function checkGroupKey(key: GroupKey): void {
  const kind = (key as { kind?: unknown } | null | undefined)?.kind;
  if (kind === "byTargetContext" || kind === "byRole") return;
  throw new Error(
    kind === "const"
      ? 'unknown group key kind "const": the key was removed from the algebra (rhizomatic issue #202)'
      : `unknown group key kind "${String(kind)}"`,
  );
}
