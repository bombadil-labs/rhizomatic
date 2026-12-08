// Issue #215: the exact-definition reader decodes each definition blob through the CBOR reader.
// A text string with a leading U+FEFF must survive that decode, so a valid definition reads.
import { describe, expect, it } from "vitest";
import { authorForSeed, signClaims } from "../packages/algebra/src/delta/sign.js";
import { readCommandDefinition } from "../packages/algebra/src/schema-load/command-definitions.js";
import {
  publishHyperSchemaClaims,
  publishSchemaClaims,
} from "../packages/algebra/src/schema-load/schema-deltas.js";
import { parseSchema, parseTerm } from "../packages/algebra/src/syntax/term-json.js";

const SEED = "0101010101010101010101010101010101010101010101010101010101010101";
const TAG = "﻿tag";

describe("exact-definition reader keeps a leading U+FEFF (issue #215)", () => {
  it("reads a signed alg 1 HyperSchema whose body matches the string U+FEFF tag", () => {
    const body = parseTerm({
      op: "select",
      pred: { hasPointer: { role: { exact: TAG }, context: { exact: TAG } } },
      in: "input",
    });
    const delta = signClaims(
      publishHyperSchemaClaims({ name: TAG, alg: 1, body }, "bom-gather", authorForSeed(SEED), 1),
      SEED,
    );
    const read = readCommandDefinition(delta, 1);
    expect(read).toEqual({ id: delta.id, kind: "hyper", hyper: { name: TAG, alg: 1, body } });
  });

  it("reads a signed resolution Schema with a property named U+FEFF tag", () => {
    const body = parseSchema({
      props: { [TAG]: { all: { order: { byTimestamp: "asc" } } } },
      default: { pick: { order: { byTimestamp: "desc" } } },
    });
    const delta = signClaims(
      publishSchemaClaims({ ...body, name: TAG, alg: 1 }, "bom-reading", authorForSeed(SEED), 1),
      SEED,
    );
    const read = readCommandDefinition(delta, 1);
    expect(read.kind).toBe("reading");
    if (read.kind !== "reading") return;
    expect([...read.reading.props.keys()]).toEqual([TAG]);
    expect(read.reading).toEqual({ ...body, name: TAG, alg: 1 });
  });
});
