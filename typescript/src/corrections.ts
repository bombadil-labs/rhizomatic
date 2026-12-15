// The finite correction operation of spec/alg2/corrections.md.
//
// evaluateCorrections judges candidates against an indexed incoming relation. It reads the
// relation only at reached IDs. indexIncoming builds that relation from pointer occurrences.

/** The bound decision on one correction edge. */
export type Disposition = "allow" | "dispute";

/** One correction edge n → t, as seen from its target t. */
export interface IncomingEdge {
  /** The correcting assertion n, within the evidence scope S. */
  readonly source: string;
  /** The bound decision. An absent decision is not a dispute: it makes the result incomplete. */
  readonly decision?: Disposition | undefined;
}

/**
 * The caller's incoming correction relation within S.
 *
 * get(t) returns the complete set of incoming edges of t, which may be empty, or undefined when
 * the caller has not supplied it. A ReadonlyMap satisfies this interface.
 */
export interface IncomingRelation {
  get(target: string): readonly IncomingEdge[] | undefined;
}

/** The direct causes of one reached ID. Both sets hold standing sources only, in no set order. */
export interface Causes {
  readonly suppressors: readonly string[];
  readonly disputes: readonly string[];
}

export type CorrectionResult =
  | {
      readonly outcome: "ok";
      /** The standing candidates, distinct, in no set order. */
      readonly survivors: readonly string[];
      /** One entry for each reached ID. */
      readonly causes: ReadonlyMap<string, Causes>;
    }
  | { readonly outcome: "incomplete" }
  | { readonly outcome: "cycle" };

interface Node {
  readonly id: string;
  /** Distinct incoming edges by source. */
  readonly sources: Map<string, { readonly from: Node; readonly decision: Disposition }>;
  /** The reached nodes that this node corrects. */
  readonly targets: Node[];
  /** Sources not yet judged. */
  pending: number;
  standing: boolean;
}

const INCOMPLETE: CorrectionResult = { outcome: "incomplete" };
const CYCLE: CorrectionResult = { outcome: "cycle" };

/**
 * Judges the candidates D against the incoming corrections within S.
 *
 * The walk starts at D and follows incoming edges, disputes included, until every reached ID
 * has been examined once. An omitted incoming set or decision yields incomplete; a reachable
 * cycle then yields cycle. Otherwise the graph is judged from the outermost corrections inward.
 * Work and space are linear in reached IDs and edges, given constant-time lookups.
 */
export function evaluateCorrections(
  candidates: Iterable<string>,
  incoming: IncomingRelation,
): CorrectionResult {
  const nodes = new Map<string, Node>();
  const work: Node[] = [];
  const reach = (id: string): Node => {
    let node = nodes.get(id);
    if (node === undefined) {
      node = { id, sources: new Map(), targets: [], pending: 0, standing: true };
      nodes.set(id, node);
      work.push(node);
    }
    return node;
  };

  for (const id of candidates) reach(id);
  const roots = work.length;

  // Discover the reached graph and check its completeness before anything else.
  for (let next = 0; next < work.length; next += 1) {
    const node = work[next]!;
    const edges = incoming.get(node.id);
    if (edges === undefined) return INCOMPLETE;
    for (const { source, decision } of edges) {
      if (decision === undefined) return INCOMPLETE;
      const prior = node.sources.get(source);
      if (prior === undefined) {
        const from = reach(source);
        from.targets.push(node);
        node.sources.set(source, { from, decision });
      } else if (prior.decision !== decision) {
        throw new RangeError(`conflicting decisions for the edge ${source} → ${node.id}`);
      }
    }
    node.pending = node.sources.size;
  }

  // Judge each node once all of its sources are judged, starting from the uncorrected ones.
  const causes = new Map<string, Causes>();
  const ready = work.filter((node) => node.pending === 0);
  while (ready.length > 0) {
    const node = ready.pop()!;
    const suppressors: string[] = [];
    const disputes: string[] = [];
    for (const [source, { from, decision }] of node.sources) {
      if (!from.standing) continue;
      if (decision === "allow") suppressors.push(source);
      else disputes.push(source);
    }
    node.standing = suppressors.length === 0;
    causes.set(node.id, { suppressors, disputes });
    for (const target of node.targets) {
      target.pending -= 1;
      if (target.pending === 0) ready.push(target);
    }
  }

  // A node left unjudged waits on a cycle among the reached nodes.
  if (causes.size < work.length) return CYCLE;

  const survivors = work
    .slice(0, roots)
    .filter((node) => node.standing)
    .map((node) => node.id);
  return { outcome: "ok", survivors, causes };
}

/** One pointer occurrence of a source assertion. Only role `negates` with kind `ref` corrects. */
export interface Pointer {
  readonly source: string;
  readonly role: string;
  readonly kind: string;
  readonly target: string;
}

/** A caller's bound decision for the ordered pair (source, target). */
export interface Decision {
  readonly source: string;
  readonly target: string;
  readonly disposition: Disposition;
}

export interface CorrectionEvidence {
  /** The evidence scope S. */
  readonly evidence: Iterable<string>;
  /** The targets whose incoming pointers within S are supplied completely. */
  readonly complete: Iterable<string>;
  readonly pointers: Iterable<Pointer>;
  readonly decisions: Iterable<Decision>;
}

/**
 * Builds the incoming relation from pointer occurrences in one pass over the supplied data.
 *
 * Each complete target gets an entry, empty when nothing corrects it. Targets not listed as
 * complete stay omitted. Other roles, other kinds and sources outside S are ignored. Repeated
 * edges count once. An edge with no decision keeps an absent decision; decisions for other pairs
 * are ignored. Two different decisions for one pair are a caller fault and throw.
 */
export function indexIncoming(input: CorrectionEvidence): Map<string, IncomingEdge[]> {
  const scope = new Set(input.evidence);

  const decided = new Map<string, Map<string, Disposition>>();
  for (const { source, target, disposition } of input.decisions) {
    let bySource = decided.get(target);
    if (bySource === undefined) decided.set(target, (bySource = new Map()));
    const prior = bySource.get(source);
    if (prior !== undefined && prior !== disposition) {
      throw new RangeError(`conflicting decisions for the edge ${source} → ${target}`);
    }
    bySource.set(source, disposition);
  }

  const edges = new Map<string, Map<string, IncomingEdge>>();
  for (const target of input.complete) {
    if (!edges.has(target)) edges.set(target, new Map());
  }
  for (const { source, role, kind, target } of input.pointers) {
    if (role !== "negates" || kind !== "ref" || !scope.has(source)) continue;
    const bySource = edges.get(target);
    if (bySource === undefined || bySource.has(source)) continue;
    bySource.set(source, { source, decision: decided.get(target)?.get(source) });
  }

  const relation = new Map<string, IncomingEdge[]>();
  for (const [target, bySource] of edges) relation.set(target, [...bySource.values()]);
  return relation;
}
