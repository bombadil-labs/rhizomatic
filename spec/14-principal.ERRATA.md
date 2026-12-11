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
- One breadth-first walk computes it. The walk takes the signers of each layer in witness path
  order and each signer's edges in id order, so the first visit of a key is its witness. The
  walk takes each key and each edge at most once, after one sort of the edges by id. The output
  is bounded but not linear: with F final edges and K keys, the paths hold at most F × K delta
  ids. A chain of n keys followed by n parallel final edges returns Θ(n²) ids. Rust's
  ordered-map lookups add a log factor.
- `authorsForPrincipal` now builds no paths at all.

Pinned by six cases of `vectors/principal/evidence.json`:

- `authority-paths-one-per-final-edge` and `authority-paths-for-the-root`: a small graph with
  parallel edges, a longer route, a self-delegation and an edge into the root. The old readers
  listed 10 and 4 paths. The rule lists 3 and 2.
- `witness-path-skips-a-shorter-nondelegable-route` and
  `a-key-with-a-nondelegable-direct-edge-and-a-delegable-route`: the root's direct edge to a key
  cannot delegate, and a longer route can. The witness path takes the longer route. The key
  keeps both final edges and is `delegable`. Added after the independent review of #270.
- `dense-delegation-graph`: five keys, each delegating to each other key. The old readers listed
  more than 26 million paths. Here a longer path sorts before a direct edge, so the case pins
  "shortest first".
- `self-delegation-cycle`: twelve self-delegations. The old readers listed about 1.3 billion
  paths.

### Open: association paths are not bounded yet (issue #273)

This entry does not bound association paths. `resolvePrincipal`'s `associationPaths` and the
`associatedKeys` history query still list every path of bindings and successions.

- Only the root signs binding and succession evidence. So only the root can build parallel
  association routes.
- The number of association paths is exponential in the number of parallel succession pairs.
  Five pairs give 32 paths, and each more pair doubles it.
- `associatedKeys` lists every historical path, also those that a negation ended.
- A delegate can make revoked routes active again, under a suppression policy that honors the
  delegate's counter-negation. The independent review of #270 built this: the root revokes the
  binding under five pairs, one delegate-signed counter-negation restores it, and
  `resolvePrincipal` goes from 0 to 32 association paths. The portable `sameAuthor` and
  `rootOrSameAuthor` profiles do not honor that counter-negation. A caller-supplied policy can.

So this read still breaks SPEC-17 P7. Issue #273 tracks the bound. §4 promises the history query
one row per supporting path, so the bound needs its own decision.
