// The explanation of a verified One at Withdraw (docs/alg2/4-22-check-one.md, "What comes from the
// delivery" item 3). It runs only after verifyReplay has returned true, and only with T's
// permission to disclose. It reads the received Basis through the public calculation of ./src
// (checkBasisInputs, then calculateBasis) and follows the stored links: union rows to their uses,
// uses to table entries, entries to the evaluation's pins, pins to the delivered observation and
// receipt bodies and to the recorded author proofs. Nothing here is a second check, and nothing
// here can change the verification result. It makes no claim about Start or Restore.
//
// The instruction numbers are One's, from handoff §2: 2 reads O1's pointers, 7 reads E's, 11 keeps
// a pair over budget, 13 reads the incoming mapping keys, 18 and 19 read the mapping headers and
// proofs, 24 is the negates correction, 25 keeps the surviving acts, 27 counts them and 28 keeps a
// count that meets the threshold.

import { basisRequest, basisRequests, projectBasis } from "../../src/basis.ts";
import {
  type BasisCalculation, calculateBasis, calculationContributors, calculationCorrection, calculationCorrections, calculationEndpointRead,
  calculationEndpointUse, calculationIncomingRow, calculationIncomingUse, calculationInstruction, calculationMember, calculationPair,
  calculationRead, calculationReads, calculationUse, calculationUseKind, calculationUses, calculationVertex,
} from "../../src/calculation.ts";
import { decodeEvidence } from "../../src/evidence.ts";
import { checkBasisInputs } from "../../src/inputs.ts";
import { graphProgram, programBytes, programCounts, type ProgramGraph } from "../../src/program.ts";
import { evaluationAuthentication, evaluationAuthentications, evaluationRequest } from "../../src/replay.ts";
import { encodeRequest, makeRequest } from "../../src/request.ts";
import { resultBytes, resultField, resultFields } from "../../src/result.ts";
import { encodeValue, inspectValue, type Value, type ValueInput } from "../../src/value.ts";
import type { Choices } from "./choices.ts";
import { fieldOf, hexOf, type Index, type Items, type Location, type Lookups, rowRefs } from "./check.ts";

export interface Located {
  readonly ref: Uint8Array;
  /** Every place the delivery holds these exact bytes; empty when it holds none. */
  readonly at: readonly Location[];
}
export interface EntryEvidence {
  readonly position: number;
  readonly name: string;
  readonly index: string;
  /** The complete question rebuilt from T's binding and the entry's index and key. */
  readonly q: Uint8Array;
  /** The standalone response recovered from the Basis's embedded pair. */
  readonly response: Uint8Array;
  readonly empty: boolean;
  /** One body per response row, in typed row order, copies kept. */
  readonly rows: readonly Located[];
  readonly observation: Located;
  /** Authentication positions of the evaluation naming this observation. */
  readonly observationProofs: readonly number[];
  readonly receipts: readonly { readonly body: Located; readonly proofs: readonly number[]; readonly answer: Uint8Array | null }[];
}
export interface Reading {
  readonly entry: number;
  readonly use: number;
  readonly role: string;
  readonly position: string;
  readonly value: string;
  readonly milliseconds: bigint;
  readonly claimedAuthor: Uint8Array;
  readonly body: Located;
}
export interface Mapping {
  readonly ref: Uint8Array;
  readonly measurement: { readonly entry: number; readonly use: number; readonly position: string };
  readonly budget: { readonly entry: number; readonly use: number; readonly position: string };
  readonly header: { readonly entry: number; readonly author: Uint8Array };
  readonly proof: { readonly entry: number; readonly signer: Uint8Array };
  readonly standing: boolean;
  readonly kept: boolean;
}
export interface Withdrawal {
  readonly source: Uint8Array;
  readonly target: Uint8Array;
  readonly disposition: string;
  readonly effective: boolean;
  /** The incoming row behind the pair: its use and table entry. */
  readonly incoming: { readonly use: number; readonly entry: number };
  /** Each endpoint field the rule read, with its uses and entries in slot order (M, then A). */
  readonly fields: readonly { readonly field: string; readonly index: string; readonly ref: Uint8Array; readonly entries: readonly number[]; readonly empty: readonly number[] }[];
}
/** One root instruction's actual result: its relation, or a call's or correction's selected ports. */
export interface InstructionResult {
  readonly instruction: number;
  readonly executed: boolean;
  readonly operation: string | null;
  /** The typed bytes of each result relation (one value, or each port in port order). */
  readonly values: readonly Uint8Array[];
  /** Rows of each of those relations. */
  readonly rows: readonly number[];
}
export interface Explanation {
  /** The root program's exact bytes, from the verified closure. */
  readonly program: Uint8Array;
  /** Every root instruction's actual result, in root instruction order, empty relations included. */
  readonly results: readonly InstructionResult[];
  readonly answer: Uint8Array;
  readonly candidates: Uint8Array;
  readonly verdicts: readonly { readonly report: Uint8Array; readonly budget: Uint8Array; readonly verdict: boolean }[];
  readonly support: readonly Uint8Array[];
  /** Every logical use in execution order: its kind and table entry. */
  readonly uses: readonly { readonly kind: string; readonly entry: number }[];
  readonly entries: readonly EntryEvidence[];
  readonly reportProof: { readonly entry: number; readonly signer: Uint8Array };
  readonly reading: Reading;
  readonly limit: Reading;
  readonly over: boolean;
  readonly mappings: readonly Mapping[];
  readonly withdrawal: Withdrawal;
  /** The incoming negates questions at n: every use, its entry and its row count. */
  readonly atN: readonly { readonly use: number; readonly entry: number; readonly rows: number }[];
  readonly count: string;
  readonly enough: boolean;
  readonly mapperAccepted: boolean;
}

const rows = (v: Value): readonly ValueInput[] => inspectValue(v).value as readonly ValueInput[];
const target = (x: ValueInput): string => {
  const t = x as { readonly kind: string; readonly numerator?: bigint; readonly denominator?: bigint; readonly value?: string };
  if (t.kind === "number") return t.denominator === 1n ? `${t.numerator}` : `${t.numerator}/${t.denominator}`;
  if (t.kind === "text") return JSON.stringify(t.value);
  return t.kind;
};
const num = (x: ValueInput): string => target(x);
const refOf = (x: ValueInput): Uint8Array => (x as { readonly address: Uint8Array }).address;
const keyOf = (x: ValueInput): Uint8Array => (x as { readonly key: Uint8Array }).key;
const same = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && Buffer.compare(a, b) === 0;

function readAt(c: BasisCalculation, instruction: number): number {
  for (let r = 0; r < calculationReads(c); r += 1) {
    const x = calculationRead(c, r);
    if (x.instance === 0 && x.instruction === instruction) return r;
  }
  throw new Error(`One reads at instruction ${instruction}`);
}

/** The union rows of read r with their single contributing use. */
function unionRows(c: BasisCalculation, r: number) {
  const x = calculationRead(c, r);
  return rows(x.value).map((row, i) => {
    const from = calculationContributors(c, r, i);
    if (from.length !== 1) throw new Error("each row of One's reads has one contributor");
    return { row, use: from[0]!.use, entry: calculationUse(c, from[0]!.use).entry };
  });
}

export function explain(c: Choices, items: Items, graph: ProgramGraph, index: Index, lookups: Lookups): Explanation {
  const inputs = checkBasisInputs(items.basis, graph);
  if (!inputs.ok) throw new Error("a verified Basis fits its own closure");
  const calculated = calculateBasis(inputs.inputs);
  if (!calculated.ok) throw new Error("a verified Basis calculates");
  const k = calculated.calculation;
  const locate = (ref: Uint8Array): Located => ({ ref, at: index.lookup(ref, lookups).flatMap((x) => x.at) });

  // The results, projected from the verified Basis.
  const answer = projectBasis(items.basis, "answer");
  const candidates = projectBasis(items.basis, "candidates");
  const fieldNamed = (record: "answer" | "candidates", label: string): Value => {
    for (let i = 0; i < resultFields(candidates, record); i += 1) {
      const f = resultField(candidates, record, i);
      if (f.label === label) return f.value;
    }
    throw new Error(`no ${label}`);
  };
  const verdicts = rows(fieldNamed("answer", "verdicts")).map((r) => {
    const question = fieldOf(r, "question");
    return { report: refOf(fieldOf(question, "report")), budget: refOf(fieldOf(question, "budget")), verdict: (fieldOf(r, "verdict") as { value: boolean }).value };
  });
  const support = rows(fieldNamed("candidates", "support")).map((r) => refOf(fieldOf(r, "witness")));

  // Every use in execution order.
  const uses = Array.from({ length: calculationUses(k) }, (_, u) => {
    const kind = calculationUseKind(k, u);
    const entry = kind === "read" ? calculationUse(k, u).entry : kind === "incoming" ? calculationIncomingUse(k, u).entry : calculationEndpointUse(k, u).entry;
    return { kind, entry };
  });

  // Each table entry with its question, response, row bodies and coverage evidence.
  const proofsByRef = new Map<string, number[]>();
  for (let a = 0; a < evaluationAuthentications(items.evaluation); a += 1) {
    const key = hexOf(evaluationAuthentication(items.evaluation, a).ref);
    proofsByRef.set(key, [...(proofsByRef.get(key) ?? []), a]);
  }
  const entries: EntryEvidence[] = [];
  for (let p = 0; p < basisRequests(items.basis); p += 1) {
    const e = basisRequest(items.basis, p);
    const column = c.columns.find((x) => x.name === e.name)!;
    const q = makeRequest({
      generation: 2, profile: "preview.1", source: column.source, revision: column.revision, boundary: column.boundary, cutoffs: [], at: null,
      index: e.index, key: e.key,
    });
    if (!q.ok || e.response.form !== "rows") throw new Error("a verified entry has a question and rows");
    const pinned = evaluationRequest(items.evaluation, p).authorities[0]!.observation;
    const observation = locate(pinned);
    const held = index.lookup(pinned, lookups)[0];
    const decoded = held === undefined ? null : decodeEvidence(held.bytes);
    const receipts = decoded !== null && decoded.ok && decoded.kind === "observation"
      ? decoded.observation.members.map((ref) => {
        const r = index.lookup(ref, lookups)[0];
        const d = r === undefined ? null : decodeEvidence(r.bytes);
        return { body: locate(ref), proofs: proofsByRef.get(hexOf(ref)) ?? [], answer: d !== null && d.ok && d.kind === "receipt" ? d.receipt.answer : null };
      })
      : [];
    const refs = rowRefs(e.response.rows);
    entries.push({
      position: p, name: e.name, index: e.index, q: encodeRequest(q.request), response: encodeValue(e.response.rows).bytes, empty: refs.length === 0,
      rows: refs.map(locate), observation, observationProofs: proofsByRef.get(hexOf(pinned)) ?? [], receipts,
    });
  }

  // The policy reads the proof of the selected report from R. Its signer is observed
  // in the verified row, independently of T's choice of eligible roster members.
  const proof = entries.find((e) => e.name === "R" && e.index === "proof" && e.rows.some((r) => same(r.ref, c.report)));
  if (!proof) throw new Error("missing report proof in verified One");
  const response = basisRequest(items.basis, proof.position).response;
  if (response.form !== "rows") throw new Error("expected report proof rows");
  const authorProof = rows(response.rows).find((row) => same(refOf(fieldOf(fieldOf(row, "key"), "ref")), c.report));
  if (!authorProof) throw new Error("expected O1 proof");
  const reportProof = { entry: proof.position, signer: keyOf(fieldOf(fieldOf(authorProof, "value"), "signer")) };

  // The budget comparison: O1's reading at position 1 and E's limit at position 0.
  const reading = (instruction: number, position: string): Reading => {
    const found = unionRows(k, readAt(k, instruction)).find(({ row }) => num(fieldOf(fieldOf(row, "value"), "position")) === position);
    if (found === undefined) throw new Error(`no reading at position ${position}`);
    const v = fieldOf(found.row, "value");
    const role = (fieldOf(v, "role") as { value: string }).value;
    const amount = fieldOf(v, "target");
    if (!("kind" in amount) || amount.kind !== "number" || (role !== "elapsedMs" && role !== "limitSeconds")) {
      throw new Error("expected One's two numeric readings");
    }
    // Both values in this rehearsal are exact whole milliseconds.
    const scaled = amount.numerator * (role === "limitSeconds" ? 1000n : 1n);
    if (scaled % amount.denominator !== 0n) throw new Error("fractional millisecond in One");
    const ref = refOf(fieldOf(v, "ref"));
    const candidates = index.lookup(ref, lookups);
    const member = candidates[0]?.outcome;
    if (candidates.length !== 1 || member?.kind !== "body") throw new Error("expected one verified reading body");
    return {
      entry: found.entry, use: found.use, role, position, value: target(amount), milliseconds: scaled / amount.denominator,
      claimedAuthor: member.body.author, body: { ref, at: candidates[0]!.at },
    };
  };
  const over = calculationInstruction(k, 0, 11);
  // The mappings behind the incoming keys, their headers and proofs, and their standing.
  const incoming = unionRows(k, readAt(k, 13));
  const headers = unionRows(k, readAt(k, 18));
  const signers = unionRows(k, readAt(k, 19));
  const correction = calculationCorrection(k, 0);
  if (calculationCorrections(k) !== 1 || correction.instruction !== 24) throw new Error("One corrects once, at 24");
  const standing = new Map<string, boolean>();
  for (let v = 0; v < correction.reached; v += 1) {
    const x = calculationVertex(k, 0, v);
    standing.set(hexOf(x.ref), x.standing);
  }
  const keptSet = (instruction: number): Set<string> => {
    const x = calculationInstruction(k, 0, instruction);
    return new Set(x.executed && "value" in x ? rows(x.value).map((r) => hexOf(refOf(fieldOf(r, "ref")))) : []);
  };
  const acts = keptSet(29);
  const byRef = new Map<string, { measurement?: Mapping["measurement"]; budget?: Mapping["budget"] }>();
  for (const { row, use, entry } of incoming) {
    const v = fieldOf(row, "value");
    const key = hexOf(refOf(fieldOf(v, "ref")));
    const role = (fieldOf(v, "role") as { value: string }).value;
    const at = { entry, use, position: num(fieldOf(v, "position")) };
    const m = byRef.get(key) ?? {};
    if (role === "measurement") m.measurement = at;
    if (role === "budget") m.budget = at;
    byRef.set(key, m);
  }
  const mappings: Mapping[] = [];
  for (const [key, m] of byRef) {
    if (m.measurement === undefined || m.budget === undefined) continue;
    const h = headers.find(({ row }) => hexOf(refOf(fieldOf(fieldOf(row, "key"), "ref"))) === key);
    const s = signers.find(({ row }) => hexOf(refOf(fieldOf(fieldOf(row, "key"), "ref"))) === key);
    if (h === undefined || s === undefined) continue;
    mappings.push({
      ref: refOf(fieldOf(fieldOf(h.row, "key"), "ref")), measurement: m.measurement, budget: m.budget,
      header: { entry: h.entry, author: keyOf(fieldOf(fieldOf(h.row, "value"), "author")) },
      proof: { entry: s.entry, signer: keyOf(fieldOf(fieldOf(s.row, "value"), "signer")) },
      standing: standing.get(key) ?? true, kept: acts.has(key),
    });
  }

  // The withdrawal: the one pair of the correction, its incoming row and the endpoint reads.
  if (correction.pairs !== 1) throw new Error("One judges one pair at Withdraw");
  const pair = calculationPair(k, 0, 0);
  const member = calculationMember(k, 0, 0, 0).contributors[0]!;
  const back = calculationIncomingRow(k, member.use, member.row);
  if (back.pair !== 0) throw new Error("the incoming row belongs to the pair");
  const fieldNames = ["sourceHeader", "sourceSigners", "targetHeader", "targetSigners"];
  const fields = pair.reads.flatMap((read, f) => {
    if (read === null) return [];
    const x = calculationEndpointRead(k, 0, read);
    const list = Array.from({ length: x.width }, (_, i) => calculationEndpointUse(k, x.first + i));
    return [{ field: fieldNames[f]!, index: x.index, ref: x.ref, entries: list.map((u) => u.entry), empty: list.filter((u) => u.rows === 0).map((u) => u.entry) }];
  });
  // Every incoming use at n, the source of the pair.
  const atN: { use: number; entry: number; rows: number }[] = [];
  for (let v = 0; v < correction.reached; v += 1) {
    const x = calculationVertex(k, 0, v);
    if (!same(x.ref, pair.source)) continue;
    for (let u = x.first; u < x.first + x.uses; u += 1) {
      const i = calculationIncomingUse(k, u);
      atN.push({ use: u, entry: i.entry, rows: i.rows });
    }
  }
  const counts = calculationInstruction(k, 0, 27);
  const enough = calculationInstruction(k, 0, 28);
  const countRows = counts.executed && "value" in counts ? rows(counts.value) : [];
  const root = graphProgram(graph, 0);
  const results: InstructionResult[] = [];
  for (let i = 0; i < programCounts(root).instructions; i += 1) {
    const x = calculationInstruction(k, 0, i);
    const values = !x.executed ? [] : "value" in x ? [x.value] : x.ports;
    results.push({
      instruction: i, executed: x.executed, operation: x.executed ? x.operation : null,
      values: values.map((v) => encodeValue(v).bytes), rows: values.map((v) => rows(v).length),
    });
  }
  return {
    program: programBytes(root), results,
    answer: resultBytes(answer), candidates: resultBytes(candidates), verdicts, support, uses, entries,
    reportProof, reading: reading(2, "1"), limit: reading(7, "0"),
    over: over.executed && "value" in over && rows(over.value).length > 0,
    mappings,
    withdrawal: {
      source: pair.source, target: pair.target, disposition: pair.disposition, effective: pair.effective,
      incoming: { use: member.use, entry: calculationIncomingUse(k, member.use).entry }, fields,
    },
    atN,
    count: countRows.length === 1 ? num(fieldOf(countRows[0]!, "total")) : "none",
    enough: enough.executed && "value" in enough && rows(enough.value).length > 0,
    mapperAccepted: mappings.filter((m) => m.kept).every((m) => same(m.header.author, c.mapper) && same(m.proof.signer, c.mapper)),
  };
}
