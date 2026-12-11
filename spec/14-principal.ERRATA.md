# ERRATA & Decisions — SPEC-14 (Principal Evidence)

Decisions that fill gaps or fix contradictions in SPEC-14, pinned by `vectors/principal/`. Same
rules as the SPEC-1 ERRATA: explicit, revisitable, never silently encoded in one implementation.

## P1 — Authority evidence is one witness path per final edge

Found 2026-12-10 by the whole-surface sweep (#237). Filed as issue #242.

SPEC-14 §4 asked for "the supporting delta-id paths sorted by id", with no bound. Both witnesses
listed every path whose delta ids do not repeat. A key could repeat on such a path. A delegate
that signs m delegations to its own key made one read build floor(e * m!) paths. Twelve signed
deltas were enough to stall a host. `authorsForPrincipal`, every `actsFor` lowering and every
principal materialization refresh ran that read. This broke SPEC-17 P7.

Decision: the read lists one path for each final edge into the queried key. The path is the
signer's witness path, then the edge. A witness path is the shortest effective path from the
root in which every edge is `delegable: true`. Among the shortest, the least sequence of delta
ids is the witness. The root's witness path is empty, and a read for the root also lists the
empty path. §4 now states the rule.

Why this rule:

- It changes no decision. `grade`, `authorized`, `delegable` and `authors` do not depend on the
  paths. Every case of `vectors/principal/evidence.json` that existed before keeps its answer.
- It keeps every final edge. Loam reads `authorityPaths` for the paths whose every edge is
  `delegable: false`. Only a root-signed edge into the key can make such a path, and its path is
  that one edge under both rules. So Loam's `keyActsFor` and `standingDelegationIds` answer the
  same.
- It is deterministic and independent of ingest order.
- One breadth-first visit of the keys computes it. The visit takes the signers of each layer in
  witness path order and each signer's edges in id order, so the first visit of a key is its
  witness. The work is linear in the edges, after one sort by id.
- `authorsForPrincipal` now builds no paths at all.

Pinned by four cases of `vectors/principal/evidence.json`:

- `authority-paths-one-per-final-edge` and `authority-paths-for-the-root`: a small graph with
  parallel edges, a longer route, a self-delegation and an edge into the root. The old readers
  listed 10 and 4 paths. The rule lists 3 and 2.
- `dense-delegation-graph`: five keys, each delegating to each other key. The old readers listed
  more than 26 million paths. Here a longer path sorts before a direct edge, so the case pins
  "shortest first".
- `self-delegation-cycle`: twelve self-delegations. The old readers listed about 1.3 billion
  paths.

### Open: association paths are not bounded yet

`resolvePrincipal`'s `associationPaths` and the `associatedKeys` history query still list every
path of root-signed bindings and successions. Only the pinned root can sign that evidence, so no
delegate can grow it. A root that signs a ladder of doubled successions still makes these reads
grow as 2^n. §4 promises the history query one row per supporting path, so a bound there needs
its own decision.
