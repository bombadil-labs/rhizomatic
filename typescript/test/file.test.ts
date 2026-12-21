// Slice 1B.3 (docs/alg2/1b-3-files.md): exchange one signed claim in files.
//
// The corpus check runs the full claim-1 suite of 101 rows through the command. Expected octets,
// lengths and digests below are transcribed from vectors/alg2/files.md, vectors/alg2/proofs.md,
// vectors/alg2/claim.md and the brief, never computed by the witness. Test files are assembled
// here by hand from those literal headers and members, in the order the vectors state.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";
import { decodeAssertion } from "../src/assertion.ts";
import {
  BodyIndex,
  encodeFile,
  exportClaim,
  inspectFile,
  inspectMember,
  readFile,
  receiveClaim,
  Work,
  type ReceiveResult,
} from "../src/file.ts";
import { framed } from "../src/restricted.ts";
import { CORPUS, corpusRows, dir, inventoryFailures, raw, runner, suite, write, type Row } from "./claim-corpus.ts";

const h = (text: string): Uint8Array => new Uint8Array(Buffer.from(text.replace(/\s+/g, ""), "hex"));
const hx = (bytes: Uint8Array): string => Buffer.from(bytes).toString("hex");
const text = (value: string): string => hx(Buffer.from(value, "ascii"));
const cat = (...parts: (Uint8Array | string)[]): Uint8Array =>
  new Uint8Array(Buffer.concat(parts.map((part) => (typeof part === "string" ? h(part) : part))));

const K = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a";
const J = "3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c";
const A_HEAD = `88 74 7268697a6f6d617469632e617373657274696f6e 02 69 707265766965772e31
  5820 ${K} f6 f6 f6 81 83 6178`;
const A = h(`${A_HEAD} 82 00 f5 f6`);
const A_REF = "e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655";
const B = h(`88 74 7268697a6f6d617469632e617373657274696f6e 02 69 707265766965772e31
  5820 ${K} 20 00 0a 82 83 6178 83 01 22 05 f6 83 62746f 82 05 4141 6163`);
const B_REF = "66c21fbb9063a8a18a406f9f546d392ebf10a2904658a5c0f19eab82b7cbbc36";
const ABSENT_REF = "00".repeat(32);

const BINDING = "02 69 707265766965772e31";
const proof = (key: string, ref: string, signature: string): Uint8Array =>
  h(`86 74 7268697a6f6d617469632e7369676e6174757265 ${BINDING} 5820 ${key} 5820 ${ref} 5840 ${signature}`);
const SIG_P = `7b64af536257beea0c20c1382d49bf6dd4201562d04e8fba8e7968c9ccd9f8a4
  bc8029eb5174c2d417777f82cdfdbaf134e3602e933c2e4e28eb3c68e959c206`;
const P = proof(K, A_REF, SIG_P);
/** P with the last bit of its signature flipped (files.md §1). */
const BAD_P = proof(K, A_REF, SIG_P.replace(/06$/, "07"));
const Q = proof(K, B_REF, `8e05a96ba2c1ea74353b48af4af690eefbf840e70e708c1877bedbb1199c7de0
  ece15344be83dfba9ce272eafb1d8b791b572622514517be666816c6ca30be04`);
const C = proof(J, A_REF, `aff3b3f9c1570c06e4351f63409ca66f4c0729f17d1a5a588f92a5e0ba5a36f3
  61985db3d4e2e17acc8855c5a7157fb1ea9a7008d82c61216704158ac2538409`);
const P2 = proof(K, A_REF, `ef4f62f8479733ad879cfaced3c89a9c39dd4fc795ef2efa1c3eafe4d729a081
  ac5de3f1fcd441aca0106c4012275d1ccaa6f2187592b146be659b52587d900f`);
/** The signing input for A under K (02 §3): not a member of any domain in 16 §2. */
const MESSAGE = h(`85 70 7268697a6f6d617469632e70726f6f66 ${BINDING} 5820 ${K} 5820 ${A_REF}`);

/** The 28-octet prefix of files.md, ending just before the items array. */
const PREFIX = "84 6f 7268697a6f6d617469632e66696c65 02 69 707265766965772e31";
const FILE_DOMAIN = "6f 7268697a6f6d617469632e66696c65";
const head = (major: number, n: number): string =>
  n < 24
    ? hx(Uint8Array.of((major << 5) | n))
    : n < 0x100
      ? hx(Uint8Array.of((major << 5) | 24, n))
      : n < 0x10000
        ? hx(Uint8Array.of((major << 5) | 25, n >> 8, n & 0xff))
        : hx(Uint8Array.of((major << 5) | 26, n >>> 24, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff));
/** A file of these members in exactly the order given. No sorting: the test states the order. */
const fileOf = (...members: Uint8Array[]): Uint8Array =>
  cat(PREFIX, head(4, members.length), ...members.flatMap((m) => [head(2, m.length), m]));

/**
 * Program P of program-bytes.md §1 with one batch slot ["s","batch"] in place of its empty slot
 * section: 81 82 6173 65 6261746368 (ten octets) replaces 80, 110 + 9 = 119 octets. A batch slot was the
 * last deferred program form of this witness (11 §1 lists the mode); superseded slice 4.21 checked every
 * domain, so it was the genuine local stop that replaced the earlier unimplemented member checks
 * below. Slice 3.65 (docs/alg2/3-65-census.md) checks batch slots: this member is now an accepted
 * program, and no program member of this witness stops locally.
 */
const BATCH_P = h(`88 72 ${text("rhizomatic.program")} ${BINDING}
  81 83 61 72 68 72656c6174696f6e 820d 820e 81 82 626f6b 00
  81 82 6173 65 6261746368
  80 81 82 6166 83 65 7768657265 81 6172 83 65 6669656c64 81 63 726f77 62 6f6b
  81 83 64 6b656570 820d 820e 81 82 626f6b 00 82 6166 64 726f7773`);

const EMPTY = fileOf();
const BODY_ONLY = fileOf(A);
const PROOF_ONLY = fileOf(P);
const CLAIM = fileOf(P, A);
const ALL_THREE = fileOf(C, P, P2, A);
const CLAIM_SHA256 = "29ee20fc955845ec79daa16e763112c6e1f21817d24d532c4a37f0f4d32a2bfa";
const CLAIM_CBOR = new Uint8Array(readFileSync(new URL("../../vectors/alg2/files/claim.cbor", import.meta.url)));

/** The portable fields of a receive success, or the refusal with its location. */
function portable(result: ReceiveResult): unknown {
  if (!result.ok) return [result.reason, result.file, result.member];
  return ["ok", result.verified.map(hx), result.signers.map(hx), result.author];
}
const received = (files: Uint8Array[], ref = A_REF): ReceiveResult => receiveClaim(files, h(ref));
const exported = (body: Uint8Array, proofs: Uint8Array[]): string => {
  const result = exportClaim(body, proofs);
  return result.ok ? hx(result.bytes) : result.reason;
};
const fileOutcome = (bytes: Uint8Array, pin?: string): unknown => {
  const result = inspectFile(bytes, pin === undefined ? undefined : h(pin));
  if (!result.ok) return result.reason;
  return result.members.map(({ outcome }) => (outcome.kind === "refused" ? outcome.reason : outcome.kind));
};

// ---------------------------------------------------------------------------------------------

describe("the full claim-1 suite through the command", () => {
  const expectedRows = corpusRows.map(([id, , , expected]) => [id, expected]);

  test("the distributed inventory holds: raw digest, six counts and 101 rows", () => {
    assert.deepEqual(inventoryFailures(raw), []);
  });

  test("the actual claim.json gives all 101 ordered rows and exits 0", () => {
    const run = runner(fileURLToPath(CORPUS));
    assert.equal(run.status, 0, run.stderr);
    const actual = JSON.parse(run.stdout) as [string, unknown][];
    assert.equal(actual.length, 101);
    assert.deepEqual(actual, expectedRows);
    const tally = (operation: string): Record<string, number> => {
      const counts: Record<string, number> = {};
      actual.forEach(([, result], i) => {
        if (corpusRows[i]![1] !== operation) return;
        const key = typeof result === "string" ? result : "ok";
        counts[key] = (counts[key] ?? 0) + 1;
      });
      return counts;
    };
    assert.deepEqual(tally("file"), {
      ok: 10,
      "invalid-encoding": 3,
      unsupported: 1,
      "invalid-file": 4,
      "address-mismatch": 1,
    });
    assert.deepEqual(tally("export"), { ok: 2, unavailable: 4 });
    assert.deepEqual(tally("receive"), { ok: 6 });
  });

  test("file rows alone, export rows alone, receive rows alone and the reversed suite agree", () => {
    for (const [name, rows] of [
      ["file", corpusRows.filter(([, op]) => op === "file")],
      ["export", corpusRows.filter(([, op]) => op === "export")],
      ["receive", corpusRows.filter(([, op]) => op === "receive")],
      ["reversed", [...corpusRows].reverse()],
    ] as const) {
      const run = runner(write(`only-${name}.json`, suite(rows)));
      assert.equal(run.status, 0, `${name}: ${run.stderr}`);
      assert.deepEqual(
        JSON.parse(run.stdout),
        rows.map(([id, , , expected]) => [id, expected]),
      );
    }
  });

  test("every accepted file row re-encodes from all its members, refused ones included", () => {
    let accepted = 0;
    for (const [id, operation, [fileHex, pin]] of corpusRows) {
      if (operation !== "file") continue;
      const result = inspectFile(h(fileHex as string), pin === null ? undefined : h(pin as string));
      if (!result.ok) continue;
      accepted += 1;
      assert.equal(hx(encodeFile(result.members.map(({ bytes }) => bytes)).bytes), fileHex, id);
    }
    assert.equal(accepted, 10);
  });
});

describe("the claim runner command with file, export and receive rows", () => {
  const refused = (name: string, rows: readonly Row[], pattern: RegExp) => {
    const run = runner(write(name, suite(rows)));
    assert.equal(run.status, 2, run.stderr);
    assert.equal(run.stdout, "");
    assert.match(run.stderr, pattern);
  };
  const changed = (id: string, change: (row: Row) => void): Row[] => {
    const rows = structuredClone(corpusRows);
    const row = rows.find(([rowId]) => rowId === id);
    assert.ok(row, `row ${id} exists`);
    change(row);
    return rows;
  };

  test("a changed expected signer list on co is a mismatch that reports all 101 actual rows", () => {
    const run = runner(write("signers.json", suite(changed("co", (row) => ((row[3] as unknown[])[2] = [K, J])))));
    assert.equal(run.status, 1);
    assert.match(run.stderr, /^mismatch: co$/m);
    const actual = JSON.parse(run.stdout) as [string, unknown][];
    assert.deepEqual(
      actual.map(([id]) => id),
      corpusRows.map(([id]) => id),
    );
    assert.deepEqual((actual.find(([id]) => id === "co")![1] as unknown[])[2], [J]);
  });

  test("a changed member result and a changed export file are mismatches", () => {
    const run = runner(write("member.json", suite(changed("whole", (row) => ((row[3] as unknown[])[1] = ["body", "proof"])))));
    assert.equal(run.status, 1);
    assert.match(run.stderr, /^mismatch: whole$/m);
    const file = runner(write("export.json", suite(changed("signed", (row) => ((row[3] as unknown[])[1] = hx(CLAIM).slice(2))))));
    assert.equal(file.status, 1);
    assert.match(file.stderr, /^mismatch: signed$/m);
  });

  test("malformed file, export and receive shapes are refused before any row runs", () => {
    refused("member-result.json", changed("whole", (row) => ((row[3] as unknown[][])[1]![0] = "accepted")), /unknown member result/);
    refused("member-list.json", changed("whole", (row) => ((row[3] as unknown[])[1] = "proof")), /expected an array/);
    refused("file-ok.json", changed("whole", (row) => (row[3] as unknown[]).pop()), /expected an array of 2/);
    refused("file-refusal.json", changed("reverse", (row) => (row[3] = "invalid-body")), /unknown result/);
    refused("file-pin.json", changed("whole", (row) => (row[2][1] = (row[2][1] as string).slice(2))), /invalid hex/);
    refused("export-refusal.json", changed("no-proof", (row) => (row[3] = "invalid-body")), /unknown result/);
    refused("export-proofs.json", changed("no-proof", (row) => (row[2][1] = null)), /expected an array/);
    refused("export-file.json", changed("signed", (row) => ((row[3] as unknown[])[1] = "ABC")), /invalid hex/);
    refused("receive-refusal.json", changed("co", (row) => (row[3] = "unavailable")), /unknown result/);
    refused("receive-signer.json", changed("co", (row) => ((row[3] as string[][])[2]![0] = J.slice(2))), /invalid hex/);
    refused("receive-author.json", changed("co", (row) => ((row[3] as unknown[])[3] = "false")), /expected author/);
    refused("receive-arity.json", changed("co", (row) => (row[3] as unknown[]).pop()), /expected an array of 4/);
    refused("receive-files.json", changed("co", (row) => (row[2][0] = hx(CLAIM))), /expected an array/);
    refused("receive-ref.json", changed("co", (row) => (row[2][1] = A_REF.slice(2))), /invalid hex/);
  });

  test("a missing file is refused with no rows", () => {
    const run = runner(join(dir, "absent.json"));
    assert.equal(run.status, 2);
    assert.equal(run.stdout, "");
  });

  test("a late failed export or receive precondition fails the run with no rows", () => {
    refused("late-export.json", changed("other-body", (row) => (row[2][0] = hx(A.subarray(0, 77)))), /export input body is refused/);
    refused("late-receive.json", changed("three", (row) => (row[2][0] = [hx(CLAIM), `${hx(CLAIM)}f6`])), /refused \(invalid-encoding at file 1\)/);
    refused(
      "late-member.json",
      changed("three", (row) => (row[2][0] = [hx(fileOf(h("86"), A))])),
      /refused \(invalid-encoding at file 0 member 0\)/,
    );
  });

  // Superseded by slice 4.21 (docs/alg2/4-21-file-members.md): every domain is checked, so the
  // former unimplemented program member is now the ordinary refusal invalid-program at the root.
  // The late host stop kept a genuine deferred form, a program with a batch slot, until slice 3.65
  // (docs/alg2/3-65-census.md) checked batch slots. That member is now an accepted program, a row
  // that differs from the claim-1 expectation; no program member reaches the late host stop.
  test("a batch program member in a file row is an accepted program, a mismatch against the claim-1 expectation (3.65)", () => {
    assert.equal(BATCH_P.length, 119);
    const run = runner(write("program.json", suite(changed("whole", (row) => (row[2] = [hx(fileOf(BATCH_P, A)), null])))));
    assert.equal(run.status, 1, run.stderr);
    assert.match(run.stderr, /^mismatch: whole$/m);
    const actual = JSON.parse(run.stdout) as [string, unknown][];
    assert.deepEqual(actual.find(([id]) => id === "whole")![1], ["ok", ["program", "body"]]);
  });

  test("a short program member is an ordinary refusal row, a mismatch against the claim-1 expectation", () => {
    const program = h(`83 72 ${text("rhizomatic.program")} ${BINDING}`);
    const run = runner(write("short-program.json", suite(changed("whole", (row) => (row[2] = [hx(fileOf(program, A)), null])))));
    assert.equal(run.status, 1, run.stderr);
    assert.match(run.stderr, /^mismatch: whole$/m);
    const actual = JSON.parse(run.stdout) as [string, unknown][];
    assert.deepEqual(actual.find(([id]) => id === "whole")![1], ["ok", ["invalid-program", "body"]]);
  });

  test("removing one row runs in isolation but fails the distributed inventory", () => {
    const shortened = corpusRows.filter(([id]) => id !== "three");
    const run = runner(write("short.json", suite(shortened)));
    assert.equal(run.status, 0, run.stderr);
    assert.equal((JSON.parse(run.stdout) as unknown[]).length, 100);
    const copy = new Uint8Array(Buffer.from(suite(shortened)));
    assert.deepEqual(inventoryFailures(copy), ["digest", "receive count", "total"]);
  });
});

// ---------------------------------------------------------------------------------------------

describe("the envelope of 16 §1", () => {
  test("the five files of files.md §1 have the published lengths and digests", () => {
    const table: [Uint8Array, Uint8Array[], number, string][] = [
      [EMPTY, [], 29, "815fd8fd9260fb5d7c9322e8c7eaa1ee78aae5d9bb68dd15079ab4ce9d7640d6"],
      [BODY_ONLY, [A], 109, "2fe92f7706c8179345fbd8c451051e5462d7259aaed2db4d06185fba59c0dfbf"],
      [PROOF_ONLY, [P], 198, "e8051e23f15d643b414fd1199f786d0bef8e4f3cc8a3e00020bd8c22f8930bb7"],
      [CLAIM, [A, P], 278, CLAIM_SHA256],
      [ALL_THREE, [A, P2, C, P], 616, "945a61db6505f3e969691d58e923500b2d84880ffc589272142e30e454ec8c20"],
    ];
    for (const [file, members, length, digest] of table) {
      assert.equal(file.length, length);
      const written = encodeFile(members);
      assert.equal(hx(written.bytes), hx(file));
      assert.equal(hx(written.digest), digest);
      const read = readFile(file, h(digest));
      assert.ok(read.ok);
      assert.equal(hx(read.digest), digest);
    }
    assert.equal(hx(CLAIM_CBOR), hx(CLAIM), "the distributed claim.cbor");
  });

  test("duplicate input collapses; the writer sorts by member octets, not by length", () => {
    assert.equal(hx(encodeFile([A, P, A, P, P]).bytes), hx(CLAIM));
    // 01 02 is longer than 02 but sorts first; 01 is a proper prefix of 01 00 and sorts first.
    assert.equal(hx(encodeFile([h("02"), h("0102")]).bytes), hx(fileOf(h("0102"), h("02"))));
    assert.equal(hx(encodeFile([h("0100"), h("01")]).bytes), hx(fileOf(h("01"), h("0100"))));
    assert.deepEqual(fileOutcome(fileOf(h("02"), h("0102"))), "invalid-file");
    assert.deepEqual(fileOutcome(fileOf(h("0100"), h("01"))), "invalid-file");
    assert.deepEqual(fileOutcome(fileOf(h("01"), h("01"))), "invalid-file");
  });

  test("the writer refuses misuse: an empty member, a non-array or a non-byte member", () => {
    assert.throws(() => encodeFile([A, new Uint8Array(0)]), TypeError);
    assert.throws(() => encodeFile(A as never), TypeError);
    assert.throws(() => encodeFile(["88"] as never), TypeError);
    assert.throws(() => readFile(hx(CLAIM) as never), TypeError);
    assert.throws(() => readFile(CLAIM, new Uint8Array(31)), TypeError);
  });

  test("an extra file field is invalid-file before member inspection", () => {
    const extra = cat("85", hx(CLAIM).slice(2), "f6");
    assert.equal(fileOutcome(extra), "invalid-file");
    // Even when a member would be inspected (formerly a local stop, 3.65 accepts it), nothing is inspected.
    assert.equal(fileOutcome(cat("85", hx(fileOf(BATCH_P)).slice(2), "f6")), "invalid-file");
  });

  test("each edit of claim.cbor gives its first outcome (brief table)", () => {
    const lastDomain = new Uint8Array(CLAIM);
    assert.equal(lastDomain[16], 0x65);
    lastDomain[16] = 0x66;
    const profile2 = new Uint8Array(CLAIM);
    assert.equal(profile2[27], 0x31);
    profile2[27] = 0x32;
    const items = hx(CLAIM).slice(PREFIX.replace(/\s+/g, "").length);
    const table: [Uint8Array, string][] = [
      [lastDomain, "invalid-encoding"],
      [profile2, "unsupported"],
      [h(`81 ${FILE_DOMAIN}`), "unsupported"],
      [h(`85 ${FILE_DOMAIN} 03 69 707265766965772e31 ${items} f6`), "unsupported"],
      [h(`83 ${FILE_DOMAIN} ${BINDING}`), "invalid-file"],
      [h(`${PREFIX} f6`), "invalid-file"],
      [h(`${PREFIX} 40`), "invalid-file"],
      [h(`${PREFIX} 42 5858`), "invalid-file"],
    ];
    for (const [bytes, expected] of table) assert.equal(fileOutcome(bytes), expected, hx(bytes));
  });

  test("the envelope and member decisions of files.md §3", () => {
    const pHeader = hx(CLAIM).indexOf("58a786");
    const message = fileOf(MESSAGE, A);
    const genP = new Uint8Array(P);
    assert.equal(genP[22], 0x02);
    genP[22] = 0x03;
    const gen3 = (bytes: Uint8Array) => h(hx(bytes).replace(/^(846f7268697a6f6d617469632e66696c65)02/, "$103"));
    const table: [Uint8Array, unknown, string?][] = [
      [cat(CLAIM, "f6"), "invalid-encoding"],
      [gen3(CLAIM).subarray(0, 277), "invalid-encoding"],
      [h(hx(CLAIM).slice(0, pHeader) + "5900a7" + hx(CLAIM).slice(pHeader + 4)), "invalid-encoding"],
      [gen3(fileOf(A, P)), "unsupported"],
      [fileOf(A, P), "invalid-file"],
      [fileOf(P, P, A), "invalid-file"],
      [cat(PREFIX, "83 40", hx(fileOf(P, A)).slice(58)), "invalid-file"],
      [cat(PREFIX, "81", A), "invalid-file"],
      [EMPTY, "address-mismatch", CLAIM_SHA256],
      [fileOf(h("86"), A), ["invalid-encoding", "body"]],
      [fileOf(genP, A), ["unsupported", "body"]],
      [message, ["invalid-encoding", "body"]],
      [fileOf(CLAIM), ["invalid-encoding"]],
    ];
    for (const [bytes, expected, pin] of table) assert.deepEqual(fileOutcome(bytes, pin), expected, hx(bytes));
  });

  test("a wrong pin on a valid envelope with a malformed member gives address-mismatch", () => {
    assert.equal(fileOutcome(fileOf(h("86"), A), CLAIM_SHA256), "address-mismatch");
  });

  test("a bad envelope with a wrong pin fails before the pin", () => {
    assert.equal(fileOutcome(cat(CLAIM, "f6"), CLAIM_SHA256), "invalid-encoding");
    assert.equal(fileOutcome(fileOf(A, P), CLAIM_SHA256), "invalid-file");
    assert.equal(fileOutcome(h(`81 ${FILE_DOMAIN}`), CLAIM_SHA256), "unsupported");
  });

  test("huge advertised lengths and counts are refused without allocating from them", () => {
    const before = process.memoryUsage().arrayBuffers;
    assert.equal(fileOutcome(h(`${PREFIX} 9bffffffffffffffff`)), "invalid-encoding");
    assert.equal(fileOutcome(h(`${PREFIX} 9affffffff`)), "invalid-encoding");
    assert.equal(fileOutcome(h(`${PREFIX} 81 5bffffffffffffffff`)), "invalid-encoding");
    assert.equal(fileOutcome(h(`${PREFIX} 81 5affffffff 00`)), "invalid-encoding");
    assert.ok(process.memoryUsage().arrayBuffers - before < 1 << 20);
  });

  test("a read shares no memory with its input, which can then change freely", () => {
    const input = new Uint8Array(CLAIM);
    const read = readFile(input);
    assert.ok(read.ok);
    input.fill(0);
    assert.deepEqual(read.members.map(hx), [hx(P), hx(A)]);
    assert.equal(hx(read.digest), CLAIM_SHA256);
  });

  test("a file in a SharedArrayBuffer is read from a stable copy", () => {
    const shared = new Uint8Array(new SharedArrayBuffer(CLAIM.length));
    shared.set(CLAIM);
    const read = readFile(shared, h(CLAIM_SHA256));
    assert.ok(read.ok);
    assert.deepEqual(read.members.map(hx), [hx(P), hx(A)]);
  });
});

describe("members under 16 §2", () => {
  const unimplemented = (domain: string, generation = "02") =>
    h(`83 ${hx(Uint8Array.of(0x60 + domain.length))} ${text(domain)} ${generation} 69 707265766965772e31`);

  // Superseded by slice 4.21: each of the ten later domains reaches its own standalone reader.
  // files.md §4, "Check order", gives the short-item refusals in table order (vectors, not witness).
  test("the ten later domains: a short item reaches its reader; a wrong or missing binding is unsupported", () => {
    const shortRefusals: Record<string, string> = {
      "rhizomatic.value": "invalid-value",
      "rhizomatic.request": "invalid-request",
      "rhizomatic.program": "invalid-program",
      "rhizomatic.result": "invalid-result",
      "rhizomatic.support": "invalid-comparison",
      "rhizomatic.invocation": "invalid-invocation",
      "rhizomatic.call": "invalid-invocation",
      "rhizomatic.basis": "invalid-basis",
      "rhizomatic.evaluation": "invalid-evaluation",
      "rhizomatic.replay": "invalid-replay",
    };
    for (const domain of [
      "rhizomatic.value",
      "rhizomatic.request",
      "rhizomatic.program",
      "rhizomatic.result",
      "rhizomatic.support",
      "rhizomatic.invocation",
      "rhizomatic.call",
      "rhizomatic.basis",
      "rhizomatic.evaluation",
      "rhizomatic.replay",
    ]) {
      const outcome = inspectMember(unimplemented(domain));
      assert.equal(outcome.kind === "refused" && outcome.reason, shortRefusals[domain], domain);
      if (domain === "rhizomatic.program") assert.deepEqual(outcome, { kind: "refused", reason: "invalid-program", site: [] });
      assert.deepEqual(inspectMember(unimplemented(domain, "03")), { kind: "refused", reason: "unsupported" }, domain);
      assert.deepEqual(
        inspectMember(h(`81 ${hx(Uint8Array.of(0x60 + domain.length))} ${text(domain)}`)),
        { kind: "refused", reason: "unsupported" },
        domain,
      );
    }
  });

  test("a signing input, a nested file, an unknown domain and a truncated member are invalid-encoding", () => {
    const refusal = { kind: "refused", reason: "invalid-encoding" };
    assert.deepEqual(inspectMember(MESSAGE), refusal);
    assert.deepEqual(inspectMember(CLAIM), refusal);
    assert.deepEqual(inspectMember(unimplemented("rhizomatic.values")), refusal);
    assert.deepEqual(inspectMember(A.subarray(0, 77)), refusal);
    assert.deepEqual(inspectMember(h("00")), refusal);
  });

  test("a body supplies its Ref; a proof supplies only its shape and stated Ref", () => {
    const body = inspectMember(A);
    assert.equal(body.kind, "body");
    assert.equal(hx((body as { ref: Uint8Array }).ref), A_REF);
    assert.deepEqual(inspectMember(BAD_P), { kind: "proof", ref: h(A_REF), signer: h(K) });
    assert.deepEqual(inspectMember(Q), { kind: "proof", ref: h(B_REF), signer: h(K) });
    assert.deepEqual(inspectMember(cat("87", hx(P).slice(2), "f6")), { kind: "refused", reason: "invalid-proof" });
  });

  test("a malformed program payload inside an ordinary assertion stays opaque", () => {
    const payload = `82 72 ${text("rhizomatic.program")}`; // two items promised, one present
    const media = text("application/cbor");
    const published = h(`${A_HEAD} 83 03 70 ${media} 54 ${payload} f6`);
    assert.equal(published.length, 78 - 3 + 40);
    assert.equal(inspectMember(published).kind, "body");
    assert.deepEqual(fileOutcome(fileOf(P, published)), ["proof", "body"]);
  });

  test("inspection continues past member refusals and keeps each position and its original octets", () => {
    const result = inspectFile(fileOf(h("86"), genP3(), A));
    assert.ok(result.ok);
    assert.deepEqual(
      result.members.map(({ position, bytes, outcome }) => [position, hx(bytes), outcome.kind === "refused" ? outcome.reason : outcome.kind]),
      [
        [0, "86", "invalid-encoding"],
        [1, hx(genP3()), "unsupported"],
        [2, hx(A), "body"],
      ],
    );
  });

  // Superseded by slice 4.21: the short program is an ordinary refusal, and BATCH_P was the stop.
  // Slice 3.65 (docs/alg2/3-65-census.md) accepts BATCH_P as a program member.
  test("00 then a batch program: receive stops at the first member; inspection accepts the program (3.65)", () => {
    const file = fileOf(h("00"), BATCH_P);
    assert.deepEqual(portable(receiveClaim([file], h(A_REF))), ["invalid-encoding", 0, 0]);
    const inspected = inspectFile(file);
    assert.ok(inspected.ok);
    assert.deepEqual(inspected.members.map(({ outcome }) => (outcome.kind === "refused" ? outcome.reason : outcome.kind)), ["invalid-encoding", "program"]);
    // After accepted members the batch program is one more accepted member: the answer for A is unchanged.
    assert.deepEqual(portable(receiveClaim([CLAIM, fileOf(BATCH_P)], h(A_REF))), portable(receiveClaim([CLAIM], h(A_REF))));
    // The short program after accepted members is the first refusal, with its site.
    const short = receiveClaim([CLAIM, fileOf(unimplemented("rhizomatic.program"))], h(A_REF));
    assert.deepEqual(short, { ok: false, reason: "invalid-program", file: 1, member: 0, site: [] });
  });

  test("a deep wrapper member is an invalid body, and truncated, an invalid encoding", () => {
    const deep = h(`${A_HEAD} ${"81".repeat(100_000)} f4 f6`);
    assert.equal(deep.length, 78 - 2 + 100_000);
    assert.deepEqual(fileOutcome(fileOf(P, deep)), ["proof", "invalid-body"]);
    assert.deepEqual(inspectMember(deep.subarray(0, deep.length - 1)), { kind: "refused", reason: "invalid-encoding" });
  });
});

/** P with generation 3. */
function genP3(): Uint8Array {
  const bytes = new Uint8Array(P);
  bytes[22] = 0x03;
  return bytes;
}

describe("the one-count framing of 02 §1", () => {
  const ok = (hex: string) => assert.equal(framed(h(hex)), true, hex);
  const no = (hex: string) => assert.equal(framed(h(hex)), false, hex);

  test("nested siblings and empty arrays", () => {
    ok("82 82 01 02 82 03 04");
    ok("83 80 80 80");
    ok("82 81 80 82 80 81 80");
    no("82 82 01 02 82 03"); // the last sibling is short
    no("82 82 01 02 82 03 04 05"); // a trailing item
    no("82 80"); // one child missing
    ok("80");
  });

  test("a bignum tag requires a canonical magnitude next", () => {
    ok("c2 49 010000000000000000");
    ok("82 c3 49 010000000000000000 c2 4a 01000000000000000000");
    no("c2"); // no magnitude at all
    no("81 c2"); // inside an array
    no("c2 f6"); // not a byte string
    no("c2 48 0100000000000000"); // below 2^64
    no("c2 49 000100000000000000"); // leading zero
    no("c4 49 010000000000000000"); // another tag
  });

  test("truncation and trailing bytes", () => {
    no("");
    no("83 01 02");
    no("62 41");
    no("01 01");
    no("80 80");
    no("58 05 0102");
  });

  test("a deep nest is framed in one pass with no depth cutoff", () => {
    ok(`${"81".repeat(200_000)} f6`);
    no(`${"81".repeat(200_000)}`);
    no(`${"81".repeat(200_000)} f6 f6`);
  });

  test("an advertised count beyond the remaining octets is refused before it is used", () => {
    no("9b ffffffffffffffff");
    no("82 9a ffffffff 00");
    no("83 00 00 5b ffffffffffffffff");
  });
});

// ---------------------------------------------------------------------------------------------

describe("export of one signed claim under 16 §3", () => {
  test("A with P exports exactly claim.cbor; P, C, P2 and P again export the three-proof file", () => {
    assert.equal(exported(A, [P]), hx(CLAIM));
    assert.equal(exported(A, [P, C, P2, P]), hx(ALL_THREE));
    const result = exportClaim(A, [P]);
    assert.ok(result.ok);
    assert.equal(hx(result.digest), CLAIM_SHA256);
  });

  test("only a co-signature, no proof, a bad extra or another body's proof is unavailable", () => {
    assert.equal(exported(A, [C]), "unavailable");
    assert.equal(exported(A, []), "unavailable");
    assert.equal(exported(A, [P, BAD_P]), "unavailable");
    assert.equal(exported(A, [BAD_P, P]), "unavailable");
    assert.equal(exported(A, [P, Q]), "unavailable");
    assert.equal(exported(A, [P, h("86")]), "unavailable");
    assert.equal(exported(A, [P, new Uint8Array(0)]), "unavailable");
  });

  test("a body refusal comes before the selection is checked", () => {
    assert.equal(exported(A.subarray(0, 77), []), "invalid-encoding");
    assert.equal(exported(A.subarray(0, 77), [P]), "invalid-encoding");
    assert.equal(exported(h(hx(A).replace("6e0269", "6e0369")), [P]), "unsupported");
    assert.equal(exported(h(hx(A).replace(/818361788200f5f6$/, "80")), [P]), "invalid-body");
    assert.equal(exported(P, [P]), "invalid-encoding");
  });

  test("a refused body never reads the selection", () => {
    const proofs = [P];
    Object.defineProperty(proofs, 0, { get: () => assert.fail("read after body refusal") });
    assert.equal(exported(h("00"), proofs), "invalid-encoding");
  });

  test("export writes the body it checked even if reading the selection changes the input", () => {
    const body = new Uint8Array(A);
    const proofs = [P];
    let reads = 0;
    Object.defineProperty(proofs, 0, {
      get() {
        reads++;
        body[0] = 0;
        return P;
      },
    });
    assert.equal(exported(body, proofs), hx(CLAIM));
    assert.equal(reads, 1);
  });

  test("an export is reproducible from a receipt: the body and verified proofs suffice", () => {
    const result = received([ALL_THREE]);
    assert.ok(result.ok && result.body !== null);
    assert.equal(exported(result.body, [...result.verified]), hx(ALL_THREE));
  });

  test("misuse throws", () => {
    assert.throws(() => exportClaim(A, P as never), TypeError);
    assert.throws(() => exportClaim(hx(A) as never, [P]), TypeError);
  });
});

describe("receive and resolve one Ref", () => {
  const pendingOf = (result: ReceiveResult) => (result.ok ? result.pending.map(hx) : null);
  const failedOf = (result: ReceiveResult) => (result.ok ? result.failed.map(hx) : null);

  test("P alone is pending; A alone is unsigned; both together verify K", () => {
    const pending = received([PROOF_ONLY]);
    assert.deepEqual(portable(pending), ["ok", [], [], null]);
    assert.deepEqual(pendingOf(pending), [hx(P)]);
    assert.ok(pending.ok && pending.body === null);

    const unsigned = received([BODY_ONLY]);
    assert.deepEqual(portable(unsigned), ["ok", [], [], false]);
    assert.ok(unsigned.ok && unsigned.body !== null && hx(unsigned.body) === hx(A));

    const both = received([CLAIM]);
    assert.deepEqual(portable(both), ["ok", [hx(P)], [K], true]);
    assert.deepEqual(pendingOf(both), []);
    assert.deepEqual(failedOf(both), []);
  });

  test("C alone with A verifies J only and cannot export a signed claim", () => {
    assert.deepEqual(portable(received([fileOf(C, A)])), ["ok", [hx(C)], [J], false]);
    assert.equal(exported(A, [C]), "unavailable");
  });

  test("P and P2 are two proofs and one signer", () => {
    assert.deepEqual(portable(received([fileOf(P, P2, A)])), ["ok", [hx(P), hx(P2)], [K], true]);
  });

  test("a sorted invalid extra beside P leaves K verified, changes the digest and defeats that export", () => {
    const withBad = fileOf(P, BAD_P, A);
    const result = received([withBad]);
    assert.deepEqual(portable(result), ["ok", [hx(P)], [K], true]);
    assert.deepEqual(failedOf(result), [hx(BAD_P)]);
    const read = readFile(withBad);
    assert.ok(read.ok);
    assert.notEqual(hx(read.digest), CLAIM_SHA256);
    assert.equal(exported(A, [P, BAD_P]), "unavailable");
  });

  test("split, regrouped, repeated and reversed deliveries resolve alike", () => {
    for (const files of [
      [PROOF_ONLY, BODY_ONLY],
      [BODY_ONLY, PROOF_ONLY],
      [CLAIM],
      [CLAIM, CLAIM],
      [PROOF_ONLY, CLAIM, BODY_ONLY, PROOF_ONLY],
      [BODY_ONLY, BODY_ONLY, PROOF_ONLY],
    ]) {
      const result = received(files);
      assert.deepEqual(portable(result), ["ok", [hx(P)], [K], true]);
      assert.deepEqual(pendingOf(result), []);
      assert.ok(result.ok && result.body !== null && hx(result.body) === hx(A));
    }
    assert.deepEqual(portable(received([])), ["ok", [], [], null]);
  });

  test("an unrelated claim neither verifies nor disturbs the requested one", () => {
    const unrelated = fileOf(Q, B);
    const work = new Work();
    const result = receiveClaim([unrelated, CLAIM], h(A_REF), work);
    assert.deepEqual(portable(result), ["ok", [hx(P)], [K], true]);
    assert.equal(work.verifications, 1);
  });

  test("a local fork and a local removal leave the retained delivery as it was", () => {
    const retained = new Uint8Array(CLAIM);
    const fork = encodeFile([A]).bytes; // a reader forks out P
    assert.deepEqual(portable(received([fork])), ["ok", [], [], false]);
    assert.deepEqual(portable(received([PROOF_ONLY])), ["ok", [], [], null]); // and drops A locally
    assert.equal(hx(retained), hx(CLAIM));
    assert.deepEqual(portable(received([retained])), ["ok", [hx(P)], [K], true]);
  });

  test("results are stable after the inputs change, and share no memory with them", () => {
    const input = new Uint8Array(ALL_THREE);
    const ref = h(A_REF);
    const result = receiveClaim([input], ref);
    input.fill(0);
    ref.fill(0);
    assert.deepEqual(portable(result), ["ok", [hx(C), hx(P), hx(P2)], [J, K], true]);
    assert.ok(result.ok && result.body !== null && hx(result.body) === hx(A));
    const shared = new Uint8Array(new SharedArrayBuffer(CLAIM.length));
    shared.set(CLAIM);
    assert.deepEqual(portable(receiveClaim([shared], h(A_REF))), ["ok", [hx(P)], [K], true]);
  });

  test("P alone and no delivery agree in portable fields; only P alone has a pending proof", () => {
    const [p, none] = [received([PROOF_ONLY]), received([])];
    assert.deepEqual(portable(p), portable(none));
    assert.deepEqual([pendingOf(p), failedOf(p)], [[hx(P)], []]);
    assert.deepEqual([pendingOf(none), failedOf(none)], [[], []]);
  });

  test("A with bad P and A alone agree in portable fields; only the first has a failed proof", () => {
    const [bad, alone] = [received([fileOf(BAD_P, A)]), received([BODY_ONLY])];
    assert.deepEqual(portable(bad), portable(alone));
    assert.deepEqual([pendingOf(bad), failedOf(bad)], [[], [hx(BAD_P)]]);
    assert.deepEqual([pendingOf(alone), failedOf(alone)], [[], []]);
  });

  test("A with P and bad P and A with P agree in portable fields; only the first has a failed proof", () => {
    const [bad, good] = [received([fileOf(P, BAD_P, A)]), received([CLAIM])];
    assert.deepEqual(portable(bad), portable(good));
    assert.deepEqual([pendingOf(bad), failedOf(bad)], [[], [hx(BAD_P)]]);
    assert.deepEqual([pendingOf(good), failedOf(good)], [[], []]);
  });

  test("A, B and an absent Ref from one batch holding A, B, P and Q", () => {
    // Q names B's Ref, which sorts before A's; B's authored time 20 sorts before A's null.
    const batch = [fileOf(Q, P, B, A)];
    assert.deepEqual(portable(received(batch, A_REF)), ["ok", [hx(P)], [K], true]);
    assert.deepEqual(portable(received(batch, B_REF)), ["ok", [hx(Q)], [K], true]);
    const absent = received(batch, ABSENT_REF);
    assert.deepEqual(portable(absent), ["ok", [], [], null]);
    assert.deepEqual([pendingOf(absent), failedOf(absent)], [[], []]);
  });

  test("a refused delivery stops the batch with its location and no answer", () => {
    assert.deepEqual(portable(received([CLAIM, cat(CLAIM, "f6")])), ["invalid-encoding", 1, null]);
    assert.deepEqual(portable(received([fileOf(A, P)])), ["invalid-file", 0, null]);
    assert.deepEqual(portable(received([PROOF_ONLY, fileOf(genP3(), A)])), ["unsupported", 1, 0]);
    assert.deepEqual(portable(received([fileOf(P, A.subarray(0, 77))])), ["invalid-encoding", 0, 1]);
    assert.deepEqual(portable(received([fileOf(cat("87", hx(P).slice(2), "f6"))])), ["invalid-proof", 0, 0]);
  });

  test("a refused delivery never reads a later file", () => {
    for (const first of [h("00"), fileOf(h("00"))]) {
      const files = [first, CLAIM];
      Object.defineProperty(files, 1, { get: () => assert.fail("read after delivery refusal") });
      assert.deepEqual(portable(received(files)), ["invalid-encoding", 0, first.length === 1 ? null : 0]);
    }
  });

  test("misuse throws", () => {
    assert.throws(() => receiveClaim(CLAIM as never, h(A_REF)), TypeError);
    assert.throws(() => receiveClaim([CLAIM], h(A_REF).subarray(1)), TypeError);
    assert.throws(() => receiveClaim([hx(CLAIM)] as never, h(A_REF)), TypeError);
  });
});

describe("unequal bodies at one Ref (01 §4), through the index receive uses", () => {
  // A symbolic address: two unequal bodies are filed under one Ref. No hash is faked.
  const SYMBOL = h("ab".repeat(32));
  const OTHER = h("cd".repeat(32));
  const typed = (bytes: Uint8Array) => {
    const result = decodeAssertion(bytes);
    assert.ok(result.ok);
    return result.body;
  };

  test("both arrival orders conflict on lookup; another Ref still resolves; equal copies resolve", () => {
    for (const order of [
      [A, B],
      [B, A],
    ]) {
      const index = new BodyIndex();
      for (const bytes of order) index.add(SYMBOL, bytes, typed(bytes));
      index.add(OTHER, A, typed(A));
      index.add(OTHER, new Uint8Array(A), typed(A));
      assert.deepEqual(index.lookup(SYMBOL), { kind: "conflict" });
      const other = index.lookup(OTHER);
      assert.equal(other.kind, "found");
      assert.equal(hx((other as { bytes: Uint8Array }).bytes), hx(A));
      assert.deepEqual(index.lookup(h(A_REF)), { kind: "absent" });
    }
  });
});

// ---------------------------------------------------------------------------------------------

describe("work on a small batch", () => {
  test("each delivered body is decoded once; each distinct relevant proof is checked once", () => {
    const work = new Work();
    const batch = [CLAIM, CLAIM, fileOf(Q, B), fileOf(C), PROOF_ONLY];
    const result = receiveClaim(batch, h(A_REF), work);
    assert.deepEqual(portable(result), ["ok", [hx(C), hx(P)], [J, K], true]);
    // Bodies: A twice and B once. Proofs: P and C, never Q, each once.
    assert.equal(work.bodies, 3);
    assert.equal(work.verifications, 2);
    // Each file is hashed once and each delivered body once.
    const files = batch.reduce((n, f) => n + f.length, 0);
    assert.equal(work.hashed, files + 2 * A.length + B.length);
    assert.equal(work.retained, A.length + C.length + P.length + 2 * 32);
    assert.ok(work.framed >= files);
    process.stdout.write(`# receive work: ${JSON.stringify(work)}\n`);
  });

  test("an export decodes and hashes its body once and checks each distinct proof once", () => {
    const work = new Work();
    assert.ok(exportClaim(A, [P, C, P, P2, C], work).ok);
    assert.equal(work.bodies, 1);
    assert.equal(work.verifications, 3);
    assert.equal(work.hashed, A.length + ALL_THREE.length);
    process.stdout.write(`# export work: ${JSON.stringify(work)}\n`);
  });

  test("no body leaves every proof unchecked", () => {
    const work = new Work();
    receiveClaim([PROOF_ONLY, fileOf(C), fileOf(Q, B)], h(A_REF), work);
    assert.equal(work.verifications, 0);
  });
});
