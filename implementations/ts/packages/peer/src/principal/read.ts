// Principal evidence reads (SPEC-14). A pinned root is an input, never discovered from the set.
//
// Every read here asks the source for `targets(root)`, then `get` and `negators` on those members
// and on their negation chains. That is the scope S({root}) (SPEC-17 §4), so a source fetched for
// the one entity `root` answers the same as the whole set.
import { computeId } from "rhizomatic-algebra";
import type { Delta, Pointer, Primitive } from "rhizomatic-algebra";
import { negationPredicate, type Suppression } from "rhizomatic-algebra";
import type { DeltaSource } from "rhizomatic-algebra";
import {
  ownField,
  validBefore,
  validUntilOf,
  verifyCanonicalDelta,
} from "rhizomatic-algebra/internal";

export type ScopePolicy = "exact" | "prefix" | ((edgeScope: string, request: string) => boolean);
export type PrincipalSuppression = "sameAuthor" | "rootOrSameAuthor" | Suppression;
export type AssociationGrade = "unresolved" | "claimed" | "rooted" | "disputed";

export interface PrincipalReadOptions {
  readonly at: number;
  readonly now: number;
  readonly scope: string;
  readonly scopePolicy: ScopePolicy;
  readonly suppression: PrincipalSuppression;
}

export interface PrincipalResult {
  readonly grade: AssociationGrade;
  readonly associationPaths: readonly (readonly string[])[];
  readonly authorized: boolean;
  readonly delegable: boolean;
  readonly authorityPaths: readonly (readonly string[])[];
  readonly authors: readonly string[];
}

export interface AssociatedKey {
  readonly key: string;
  readonly via: readonly string[];
  readonly intervals: readonly {
    readonly validFrom: number;
    readonly validUntil?: number;
  }[];
  readonly negated: boolean;
}

type Evidence =
  | { readonly kind: "root"; readonly delta: Delta }
  | { readonly kind: "binding"; readonly delta: Delta; readonly key: string }
  | {
      readonly kind: "succession";
      readonly delta: Delta;
      readonly previous: string;
      readonly key: string;
    }
  | {
      readonly kind: "delegation";
      readonly delta: Delta;
      readonly key: string;
      readonly scope: string;
      readonly delegable: boolean;
    }
  | { readonly kind: "locator"; readonly delta: Delta; readonly address: string };

const AUTHOR = /^ed25519:[0-9a-f]{64}$/;
const isAuthor = (value: unknown): value is string =>
  typeof value === "string" && AUTHOR.test(value);
const validAt = (delta: Delta, at: number): boolean =>
  delta.claims.validFrom <= at && validBefore(delta.claims, at);

// Signature verification is costly on a hot authority read. Cache only a successful verdict for
// this exact object/id/signature, and recheck its content address each time: a caller that mutates
// a held object cannot carry an old signature verdict into a new principal claim.
//
// The verdict is the whole SPEC-1 §5 rule. Evidence, a revocation or a counter-negation with its
// signature or author key in upper-case hex does not count (SPEC-14 ERRATA P2, issue #275); the
// legacy `verifyDelta` would accept it.
const verifiedEvidence = new WeakMap<Delta, { readonly id: string; readonly sig: string }>();

function evidenceSignatureHolds(delta: Delta): boolean {
  const cached = verifiedEvidence.get(delta);
  if (
    cached?.id === delta.id &&
    cached.sig === ownField(delta, "sig") &&
    computeId(delta.claims) === delta.id
  )
    return true;
  if (verifyCanonicalDelta(delta) !== "verified") return false;
  verifiedEvidence.set(delta, { id: delta.id, sig: ownField(delta, "sig")! });
  return true;
}

function primitive(pointer: Pointer | undefined): Primitive | undefined {
  return pointer?.target.kind === "primitive" ? pointer.target.value : undefined;
}

function parseEvidence(delta: Delta, root: string): Evidence | undefined {
  if (!evidenceSignatureHolds(delta)) return undefined;
  const fields = new Map<string, Pointer>();
  for (const pointer of delta.claims.pointers) {
    if (fields.has(pointer.role)) return undefined;
    fields.set(pointer.role, pointer);
  }
  const principal = fields.get("principal")?.target;
  if (
    principal?.kind !== "entity" ||
    principal.entity.id !== root ||
    ownField(principal.entity, "context") !== "rhizomatic.principal"
  )
    return undefined;
  const kind = primitive(fields.get("kind"));
  const exact = (...roles: string[]) =>
    fields.size === roles.length + 2 &&
    roles.every((role) => fields.has(role)) &&
    [...fields.keys()].every(
      (role) => role === "principal" || role === "kind" || roles.includes(role),
    );
  switch (kind) {
    case "root":
      return exact() ? { kind, delta } : undefined;
    case "binding": {
      const key = primitive(fields.get("key"));
      return exact("key") && isAuthor(key) ? { kind, delta, key } : undefined;
    }
    case "succession": {
      const previous = primitive(fields.get("previous"));
      const key = primitive(fields.get("key"));
      return exact("previous", "key") && isAuthor(previous) && isAuthor(key) && previous !== key
        ? { kind, delta, previous, key }
        : undefined;
    }
    case "delegation": {
      const key = primitive(fields.get("key"));
      const scope = primitive(fields.get("scope"));
      const delegable = primitive(fields.get("delegable"));
      return exact("key", "scope", "delegable") &&
        isAuthor(key) &&
        typeof scope === "string" &&
        scope.length > 0 &&
        typeof delegable === "boolean"
        ? { kind, delta, key, scope, delegable }
        : undefined;
    }
    case "locator": {
      const address = primitive(fields.get("address"));
      return exact("address") && typeof address === "string" && address.length > 0
        ? { kind, delta, address }
        : undefined;
    }
    default:
      return undefined;
  }
}

function evidence(source: DeltaSource, root: string): Evidence[] {
  const out: Evidence[] = [];
  for (const id of source.targets(root)) {
    const delta = source.get(id);
    const parsed = delta === undefined ? undefined : parseEvidence(delta, root);
    if (parsed !== undefined) out.push(parsed);
  }
  return out;
}

function policyAllows(policy: ScopePolicy, edgeScope: string, request: string): boolean {
  if (typeof policy === "function") return policy(edgeScope, request);
  if (edgeScope === "*") return true;
  if (request === "*") return false;
  return edgeScope === request || (policy === "prefix" && request.startsWith(`${edgeScope}:`));
}

function suppressionFor(root: string, policy: PrincipalSuppression): Suppression {
  if (typeof policy === "function") return policy;
  if (policy !== "sameAuthor" && policy !== "rootOrSameAuthor") {
    throw new Error("unknown principal suppression profile");
  }
  return (negation, target) =>
    evidenceSignatureHolds(negation) &&
    (negation.claims.author === target.claims.author ||
      (policy === "rootOrSameAuthor" && negation.claims.author === root));
}

function comparePaths(left: readonly string[], right: readonly string[]): number {
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    if (left[i]! < right[i]!) return -1;
    if (left[i]! > right[i]!) return 1;
  }
  return left.length - right.length;
}

function checkRootAndTime(root: string, at: number): void {
  if (!isAuthor(root)) throw new Error("root must be a lowercase Ed25519 author id");
  if (!Number.isFinite(at)) throw new Error("read time must be finite");
}

interface AssociationPath {
  readonly key: string;
  readonly ids: readonly string[];
}

function associationPaths(records: readonly Evidence[], root: string): AssociationPath[] {
  const paths: AssociationPath[] = [{ key: root, ids: [] }];
  const bindings = records.filter(
    (record): record is Extract<Evidence, { kind: "binding" }> =>
      record.kind === "binding" && record.delta.claims.author === root,
  );
  for (const binding of bindings) paths.push({ key: binding.key, ids: [binding.delta.id] });
  const successions = records.filter(
    (record): record is Extract<Evidence, { kind: "succession" }> =>
      record.kind === "succession" && record.delta.claims.author === root,
  );
  for (let i = 0; i < paths.length; i++) {
    const parent = paths[i]!;
    for (const succession of successions) {
      if (succession.previous !== parent.key || parent.ids.includes(succession.delta.id)) continue;
      paths.push({ key: succession.key, ids: [...parent.ids, succession.delta.id] });
    }
  }
  return paths;
}

type Delegation = Extract<Evidence, { kind: "delegation" }>;

// The delegation edges of one authority read and the keys that may delegate (SPEC-14 §3, §4).
interface AuthorityGraph {
  /** Each effective delegation edge whose scope permits the request, sorted by delta id. */
  readonly edges: readonly Delegation[];
  /** Each key with a delegable path, and the last edge of its witness path. The root has none. */
  readonly witness: ReadonlyMap<string, Delegation | undefined>;
}

// Visit each key once, breadth first from the root. The first visit of a key gives its witness
// path: the shortest delegable path, then the least sequence of delta ids. The queue holds each
// layer in witness path order, and each signer's edges are in id order, so the first visit is the
// least. The walk takes each key and each edge at most once; it does not grow with the number of
// paths (issue #242).
function authorityGraph(
  records: readonly Evidence[],
  root: string,
  scope: string,
  policy: ScopePolicy,
): AuthorityGraph {
  // The source contract (SPEC-17 §3) already lists ids in ascending order. The sort guards a
  // source that breaks it, so the witness rule never rests on the source.
  const edges = records
    .filter(
      (record): record is Delegation =>
        record.kind === "delegation" && policyAllows(policy, record.scope, scope),
    )
    .sort((left, right) =>
      left.delta.id < right.delta.id ? -1 : left.delta.id > right.delta.id ? 1 : 0,
    );
  const bySigner = new Map<string, Delegation[]>();
  for (const edge of edges) {
    const group = bySigner.get(edge.delta.claims.author);
    if (group === undefined) bySigner.set(edge.delta.claims.author, [edge]);
    else group.push(edge);
  }
  const witness = new Map<string, Delegation | undefined>([[root, undefined]]);
  const queue = [root];
  for (let next = 0; next < queue.length; next++) {
    for (const edge of bySigner.get(queue[next]!) ?? []) {
      if (!edge.delegable || witness.has(edge.key)) continue;
      witness.set(edge.key, edge);
      queue.push(edge.key);
    }
  }
  return { edges, witness };
}

/** The witness path of a key that has a delegable path: delta ids from the root. */
function witnessPath(graph: AuthorityGraph, key: string): string[] {
  const ids: string[] = [];
  let edge = graph.witness.get(key);
  while (edge !== undefined) {
    ids.push(edge.delta.id);
    edge = graph.witness.get(edge.delta.claims.author);
  }
  return ids.reverse();
}

/** The root, each key with a delegable path, and each key that such a key delegates to. */
function authorsOf(graph: AuthorityGraph): string[] {
  const authors = new Set(graph.witness.keys());
  for (const edge of graph.edges) {
    if (graph.witness.has(edge.delta.claims.author)) authors.add(edge.key);
  }
  return [...authors].sort();
}

function checkReadOptions(root: string, key: string, options: PrincipalReadOptions): void {
  checkRootAndTime(root, options.at);
  if (!isAuthor(key)) throw new Error("key must be a lowercase Ed25519 author id");
  if (!Number.isFinite(options.now)) throw new Error("now must be finite");
  if (typeof options.scope !== "string" || options.scope.length === 0)
    throw new Error("scope must be nonempty");
  if (
    typeof options.scopePolicy !== "function" &&
    options.scopePolicy !== "exact" &&
    options.scopePolicy !== "prefix"
  ) {
    throw new Error("unknown principal scope policy");
  }
}

/** Evidence that stands at `at`: inside its validity interval and not effectively negated. */
function activeEvidence(
  source: DeltaSource,
  root: string,
  options: PrincipalReadOptions,
): Evidence[] {
  const isNegated = negationPredicate(
    source,
    options.at,
    suppressionFor(root, options.suppression),
  );
  return evidence(source, root).filter(
    (record) => validAt(record.delta, options.at) && !isNegated(record.delta.id),
  );
}

/** Resolve signed association and effective authority without choosing a governing root. */
export function resolvePrincipal(
  source: DeltaSource,
  root: string,
  key: string,
  options: PrincipalReadOptions,
): PrincipalResult {
  checkReadOptions(root, key, options);
  const active = activeEvidence(source, root, options);
  const associations = associationPaths(active, root);
  const mine = associations.filter((path) => path.key === key);
  const successorGroups = new Map<string, Set<string>>();
  for (const record of active) {
    if (record.kind !== "succession" || record.delta.claims.author !== root) continue;
    const group = successorGroups.get(record.previous) ?? new Set<string>();
    group.add(record.key);
    successorGroups.set(record.previous, group);
  }
  const disputedIds = new Set(
    active
      .filter(
        (record): record is Extract<Evidence, { kind: "succession" }> =>
          record.kind === "succession" &&
          record.delta.claims.author === root &&
          (successorGroups.get(record.previous)?.size ?? 0) > 1,
      )
      .map((record) => record.delta.id),
  );
  const claimed = active.some(
    (record) =>
      (record.kind === "binding" || record.kind === "succession") &&
      record.key === key &&
      record.delta.claims.author !== root,
  );
  const grade: AssociationGrade =
    mine.length > 0
      ? mine.some((path) => path.ids.some((id) => disputedIds.has(id)))
        ? "disputed"
        : "rooted"
      : claimed
        ? "claimed"
        : "unresolved";
  // One path for each final edge into the key: the signer's witness path, then the edge. The
  // root's own read also has the empty path (SPEC-14 §4).
  const graph = authorityGraph(active, root, options.scope, options.scopePolicy);
  const authorityPaths = graph.edges
    .filter((edge) => edge.key === key && graph.witness.has(edge.delta.claims.author))
    .map((edge) => [...witnessPath(graph, edge.delta.claims.author), edge.delta.id]);
  if (key === root) authorityPaths.push([]);
  return {
    grade,
    associationPaths: mine.map((path) => path.ids).sort(comparePaths),
    authorized: authorityPaths.length > 0,
    delegable: graph.witness.has(key),
    authorityPaths: authorityPaths.sort(comparePaths),
    authors: authorsOf(graph),
  };
}

/** The author set a governed read can use, under the same explicit authority inputs. */
export function authorsForPrincipal(
  source: DeltaSource,
  root: string,
  options: PrincipalReadOptions,
): readonly string[] {
  checkReadOptions(root, root, options);
  const active = activeEvidence(source, root, options);
  return authorsOf(authorityGraph(active, root, options.scope, options.scopePolicy));
}

/** Historical associations remain visible after validity or negation ends their current effect. */
export function associatedKeys(
  source: DeltaSource,
  root: string,
  now: number,
  suppression: PrincipalSuppression,
): readonly AssociatedKey[] {
  checkRootAndTime(root, now);
  const records = evidence(source, root);
  const paths = associationPaths(records, root);
  const isNegated = negationPredicate(source, now, suppressionFor(root, suppression));
  return paths
    .map((path) => ({
      key: path.key,
      via: path.ids,
      intervals: path.ids.map((id) => {
        const claims = source.get(id)!.claims;
        return {
          validFrom: claims.validFrom,
          ...validUntilOf(claims),
        };
      }),
      negated: path.ids.some(isNegated),
    }))
    .sort((left, right) =>
      left.key < right.key ? -1 : left.key > right.key ? 1 : comparePaths(left.via, right.via),
    );
}
