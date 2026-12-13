// A delta source over rows that are already held. It checks no signature, as the rows of an old
// journal are not checked again (SPEC-1 ERRATA D19). A reactor refuses such a row at ingest, so
// only a source like this one shows what a principal read does with it (SPEC-14 ERRATA P2).

import { compareUtf8 } from "../../packages/algebra/src/delta/cbor.js";
import type { DeltaSource } from "../../packages/algebra/src/delta/source.js";
import type { Delta, Pointer } from "../../packages/algebra/src/delta/types.js";

export function heldRows(rows: readonly Delta[]): DeltaSource {
  const byId = new Map(rows.map((row) => [row.id, row]));
  if (byId.size !== rows.length) throw new Error("a source holds one row for each id");
  const pointing = (matches: (pointer: Pointer) => boolean): string[] =>
    [...byId.values()]
      .filter((row) => row.claims.pointers.some(matches))
      .map((row) => row.id)
      .sort(compareUtf8);
  return {
    get: (id) => byId.get(id),
    targets: (entity) =>
      pointing(({ target }) => target.kind === "entity" && target.entity.id === entity),
    negators: (id) =>
      pointing(
        ({ role, target }) =>
          role === "negates" && target.kind === "delta" && target.deltaRef.delta === id,
      ),
  };
}
