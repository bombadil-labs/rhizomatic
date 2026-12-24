// Tests for program declarations as assertions, gather.cbor fixed point, assembly, CLI --drafts and census vector.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { decodeAssertion, encodeAssertion, GENERATION, PROFILE, sha256, signAssertion, type Pointer, type Target } from "../src/assertion.ts";
import { E, encodeProgram, Op, parseTarget, programDrafts, Red, rel, Rule, T, type AssertionDraft, type ProgramSpec } from "../src/author.ts";
import { assembleProgram, CBOR_MEDIA, DECL_ROLE, PIN_MEDIA, type DeclarationRow } from "../src/internal/program/assemble.ts";
import { gatherProgram, gatherProgramBytes } from "../src/internal/store/gather.ts";
import { encodeExpression, encodeType } from "../src/internal/program/encode.ts";
import { Writer } from "../src/internal/restricted.ts";
import { localStore, type ContainerId, type CoverageSigner, type StoreColumnConfig } from "../src/store.ts";
import { makeKey, withTempDir } from "./helpers/store.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const PROGRAMS = fileURLToPath(new URL("../programs/", import.meta.url));
const VECTOR = join(ROOT, "vectors", "alg2", "program-assertions.json");
const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const hex = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");
const fromHex = (h: string) => Uint8Array.from(Buffer.from(h, "hex"));
const readProg = (name: string) => new Uint8Array(readFileSync(join(PROGRAMS, `${name}.cbor`)));
const readSpec = (name: string) => JSON.parse(readFileSync(join(PROGRAMS, `${name}.json`), "utf8")) as ProgramSpec;
const utf8 = (s: string) => new TextEncoder().encode(s);

function pointersOf(draft: AssertionDraft): Pointer[] {
  return draft.pointers.map((p) => {
    const t = parseTarget(p.target);
    assert.equal(t.ok, true, t.ok ? "" : t.reason);
    return { role: p.role, target: t.target, context: p.context };
  });
}

function signDrafts(drafts: readonly AssertionDraft[], keys: Record<string, ReturnType<typeof makeKey>>): { items: Uint8Array[]; refs: Uint8Array[]; rows: DeclarationRow[] } {
  const items: Uint8Array[] = [], refs: Uint8Array[] = [], rows: DeclarationRow[] = [];
  for (const d of drafts) {
    const k = keys[d.author];
    assert.ok(k, `missing key ${d.author}`);
    const pointers = pointersOf(d);
    const enc = encodeAssertion({ generation: GENERATION, profile: PROFILE, author: k.key, authored: null, lower: null, upper: null, pointers });
    assert.equal(enc.ok, true, enc.ok ? "" : enc.reason);
    const sig = signAssertion(enc.bytes, "author", k.seed);
    assert.equal(sig.ok, true, sig.ok ? "" : sig.reason);
    items.push(enc.bytes, sig.proof);
    refs.push(enc.ref);
    rows.push({ ref: enc.ref, author: k.key, pointers });
  }
  return { items, refs, rows };
}

function signPointers(pointers: readonly Pointer[], key: ReturnType<typeof makeKey>, signerKey = key) {
  const enc = encodeAssertion({ generation: GENERATION, profile: PROFILE, author: key.key, authored: null, lower: null, upper: null, pointers });
  assert.equal(enc.ok, true, enc.ok ? "" : enc.reason);
  const sig = signAssertion(enc.bytes, signerKey === key ? "author" : "co-sign", signerKey.seed);
  assert.equal(sig.ok, true, sig.ok ? "" : sig.reason);
  return { body: enc.bytes, proof: sig.proof, ref: enc.ref };
}

function makeEnv(dir: string) {
  const author = makeKey(), author2 = makeKey(), outsider = makeKey(), issuer = makeKey(), observer = makeKey();
  const store = localStore(join(dir, "prog.sqlite"));
  const container: ContainerId = { source: utf8("lab"), boundary: Uint8Array.of(0x01) };
  const signer: CoverageSigner = { issuer, observer };
  const trust: StoreColumnConfig["trust"] = { authority: utf8("reader"), choice: Uint8Array.of(0x01), accepted: [{ issuer: issuer.key, observer: observer.key }] };
  return { author, author2, outsider, issuer, observer, store, container, signer, trust };
}

const okRowT = T.record([["ok", T.bool]]);
const okSetT = T.set(okRowT);
const filterSpec: ProgramSpec = {
  parameters: [{ name: "r", kind: "relation", type: okSetT }],
  instructions: [{ name: "f", ...Op.where(rel("r"), E.field(E.row, "ok")) }],
  outputs: [{ name: "keep", type: okSetT, relation: rel("f", "rows") }],
};
const forkedFilterSpec: ProgramSpec = {
  parameters: [{ name: "r", kind: "relation", type: okSetT }],
  instructions: [{ name: "f", ...Op.where(rel("r"), E.not(E.field(E.row, "ok"))) }],
  outputs: [{ name: "keep", type: okSetT, relation: rel("f", "rows") }],
};

describe("Proof 1: round trip for all seven programs (including gather fixed point), all 15 ops, vector and CLI", () => {
  for (const name of ["gather", "census", "policy", "one", "two", "connect", "loose"] as const) {
    test(`${name}: spec -> drafts -> sign -> SQLite store -> gather.cbor -> assemble === shipped ${name}.cbor`, () => {
      withTempDir((dir) => {
        const env = makeEnv(dir);
        try {
          const want = readProg(name), spec = readSpec(name);
          const drafted = programDrafts(spec, { program: name });
          assert.equal(drafted.ok, true, drafted.ok ? "" : drafted.reason);
          assert.equal(hex(drafted.pin), hex(sha256(want)));
          const { items } = signDrafts(drafted.drafts, { author: env.author });
          const imp = env.store.importItems(env.container, items);
          assert.equal(imp.ok, true, imp.ok ? "" : imp.reason);
          assert.equal(imp.bodiesAdded, drafted.drafts.length);

          const gathered = gatherProgram({
            store: env.store, container: env.container, revision: imp.revision,
            program: name, authors: [env.author.key], signer: env.signer, trust: env.trust,
          });
          assert.equal(gathered.ok, true, gathered.ok ? "" : `${name}: ${gathered.reason}`);
          assert.equal(Buffer.compare(gathered.bytes, want), 0, `${name} bytes differ from shipped ${name}.cbor`);
          assert.equal(hex(gathered.pin), hex(sha256(want)));
          if (name === "gather") {
            assert.equal(Buffer.compare(gathered.bytes, gatherProgramBytes()), 0);
            assert.equal(drafted.drafts.length, 19);
          }
          if (name === "census") assert.equal(drafted.drafts.length, 8);
          const direct = assembleProgram(gathered.declarations!);
          assert.equal(direct.ok, true, direct.ok ? "" : direct.reason);
          assert.equal(Buffer.compare(direct.bytes, want), 0);
        } finally { env.store.close(); }
      });
    });
  }

  test("vectors/alg2/program-assertions.json: 8 census assertions decode, gather and assemble to exact pin", () => {
    const vec = JSON.parse(readFileSync(VECTOR, "utf8")) as {
      program: string; programIdHex: string; authorPublicKey: string; gatherPin: string; expectedPin: string; expectedProgramHex: string;
      declarations: { section: string; order: string; name: string; ref: string; bodyHex: string; proofHex: string; draft: AssertionDraft }[];
    };
    assert.equal(vec.declarations.length, 8);
    assert.equal(vec.expectedPin, "665138f7647d731e9b2fe80fea1e44ca59379012f13f5449b54df3b341eb4023");
    assert.equal(vec.gatherPin, hex(sha256(gatherProgramBytes())));
    assert.equal(Buffer.compare(fromHex(vec.expectedProgramHex), readProg("census")), 0);

    const drafted = programDrafts(readSpec("census"), { program: vec.program });
    assert.equal(drafted.ok, true);
    assert.deepEqual(vec.declarations.map((d) => d.draft), drafted.drafts);

    const directRows: DeclarationRow[] = [];
    const storeItems: Uint8Array[] = [];
    for (const d of vec.declarations) {
      const body = fromHex(d.bodyHex), proof = fromHex(d.proofHex);
      const dec = decodeAssertion(body, fromHex(d.ref));
      assert.equal(dec.ok, true, dec.ok ? "" : dec.reason);
      assert.equal(hex(dec.body.author), vec.authorPublicKey);
      directRows.push({ ref: dec.ref, author: dec.body.author, pointers: dec.body.pointers });
      storeItems.push(body, proof);
    }
    const direct = assembleProgram(directRows);
    assert.equal(direct.ok, true, direct.ok ? "" : direct.reason);
    assert.equal(hex(direct.pin), vec.expectedPin);
    assert.equal(hex(direct.bytes), vec.expectedProgramHex);

    withTempDir((dir) => {
      const env = makeEnv(dir);
      try {
        const imp = env.store.importItems(env.container, storeItems);
        assert.equal(imp.ok, true, imp.ok ? "" : imp.reason);
        const gathered = gatherProgram({
          store: env.store, container: env.container, revision: imp.revision,
          program: fromHex(vec.programIdHex), authors: [fromHex(vec.authorPublicKey)], signer: env.signer, trust: env.trust,
        });
        assert.equal(gathered.ok, true, gathered.ok ? "" : gathered.reason);
        assert.equal(hex(gathered.pin), vec.expectedPin);
        assert.equal(hex(gathered.bytes), vec.expectedProgramHex);
      } finally { env.store.close(); }
    });
  });

  test("all 15 operations (including empty values, multi-row values, discover, multi-selected call) round-trip identically", () => {
    const refT = T.set(T.record([["ref", T.ref]])), roleT = T.set(T.record([["role", T.text]]));
    const seedT = T.set(T.record({ vertex: T.ref })), edgeT = T.set(T.record({ from: T.ref, to: T.ref }));
    const childSpec = readSpec("policy"), childEnc = encodeProgram(childSpec);
    assert.equal(childEnc.ok, true);
    const allOpsSpec: ProgramSpec = {
      parameters: [
        { name: "r1", kind: "relation", type: refT }, { name: "r2", kind: "relation", type: refT },
        { name: "roles", kind: "relation", type: roleT }, { name: "seeds", kind: "relation", type: seedT },
        { name: "edges", kind: "relation", type: edgeT }, { name: "g", kind: "value", type: childEnc.interface.parameters[1]!.type },
      ],
      slots: [{ name: "s", mode: "batch" }],
      imports: [{ name: "pol", pin: hex(childEnc.pin), interface: childEnc.interface }],
      instructions: [
        { name: "v0", ...Op.values(T.record([["key", T.number]]), []) },
        { name: "v2", ...Op.values(T.record([["k", T.number]]), [E.record({ k: E.literal(T.number, 2) }), E.record({ k: E.literal(T.number, 1) })]) },
        { name: "un", ...Op.union(rel("r1"), rel("r2")) },
        { name: "wk", ...Op.walk(rel("seeds"), rel("edges")) },
        { name: "ex", ...Op.expand(rel("v2", "rows"), E.list(T.number, [E.field(E.row, "k")])) },
        { name: "at", ...Op.attach(rel("r1"), rel("r2"), E.field(E.row, "ref"), E.field(E.row, "ref")) },
        { name: "jn", ...Op.join(rel("r1"), rel("r2"), E.field(E.row, "ref"), E.field(E.row, "ref")) },
        { name: "mt", ...Op.match(rel("r1"), rel("r2"), E.field(E.row, "ref"), E.field(E.row, "ref"), "absent") },
        { name: "ds", ...Op.discover("s", rel("un", "rows"), rel("roles"), "whole-and-parts") },
        { name: "sm", ...Op.summarize(rel("v0", "rows"), rel("v2", "rows"), E.field(E.row, "k"), [["c", Red.count()], ["s", Red.sum(E.field(E.row, "k"))]]) },
        { name: "cr", ...Op.correct(rel("un", "rows"), "s", rel("roles"), "s", "s", Rule.rule([Rule.when(Rule.matching(E.literal(T.bool, true)), "suppress")], "ignore")) },
        { name: "cl", ...Op.call("pol", [{ name: "q", kind: "relation", argument: rel("cr", "survivors") }, { name: "g", kind: "value", argument: E.param("g") }], [["s", "s"]], ["verdicts", "support"]) },
      ],
      outputs: [
        { name: "v", type: childEnc.interface.outputs[0]!.type, relation: rel("cl", "verdicts") },
        { name: "sup", type: childEnc.interface.outputs[1]!.type, relation: rel("cl", "support") },
        { name: "d", type: T.set(T.record({ context: T.option(T.text), position: T.number, ref: T.ref, role: T.text, target: T.target })), relation: rel("ds", "rows") },
        { name: "w", type: seedT, relation: rel("wk", "rows") },
      ],
    };
    const enc = encodeProgram(allOpsSpec);
    assert.equal(enc.ok, true, enc.ok ? "" : enc.reason);
    const drafted = programDrafts(allOpsSpec, { program: "all-ops" });
    assert.equal(drafted.ok, true, drafted.ok ? "" : drafted.reason);
    const { rows } = signDrafts(drafted.drafts, { author: makeKey() });
    const assembled = assembleProgram(rows);
    assert.equal(assembled.ok, true, assembled.ok ? "" : assembled.reason);
    assert.equal(Buffer.compare(assembled.bytes, enc.bytes), 0);
  });

  test("CLI author --spec --drafts --program-id writes importable drafts, refuses overwrite and validates flags", () => {
    withTempDir((dir) => {
      const draftsOut = join(dir, "census-drafts.json");
      const r = spawnSync(process.execPath, [CLI, "author", "--spec", join(PROGRAMS, "census.json"), "--drafts", draftsOut, "--program-id", "census"], { cwd: dir, encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      const out = JSON.parse(r.stdout) as { file: string; programId: string; pin: string; declarations: number };
      assert.equal(out.programId, "census");
      assert.equal(out.pin, "665138f7647d731e9b2fe80fea1e44ca59379012f13f5449b54df3b341eb4023");
      assert.equal(out.declarations, 8);

      // Overwrite and symlink overwrite refused.
      assert.notEqual(spawnSync(process.execPath, [CLI, "author", "--spec", join(PROGRAMS, "census.json"), "--drafts", draftsOut, "--program-id", "census"], { cwd: dir, encoding: "utf8" }).status, 0);
      const sym = join(dir, "sym.json"); symlinkSync(draftsOut, sym);
      assert.notEqual(spawnSync(process.execPath, [CLI, "author", "--spec", join(PROGRAMS, "census.json"), "--drafts", sym, "--program-id", "census"], { cwd: dir, encoding: "utf8" }).status, 0);

      // Flag errors.
      assert.equal(spawnSync(process.execPath, [CLI, "author", "--spec", join(PROGRAMS, "census.json"), "--drafts", join(dir, "x.json")], { cwd: dir, encoding: "utf8" }).status, 2);
      assert.equal(spawnSync(process.execPath, [CLI, "author", "--spec", join(PROGRAMS, "census.json"), "--out", join(dir, "x.cbor"), "--program-id", "census"], { cwd: dir, encoding: "utf8" }).status, 2);
      assert.equal(spawnSync(process.execPath, [CLI, "author", "--spec", join(PROGRAMS, "census.json"), "--out", join(dir, "x.cbor"), "--drafts", join(dir, "y.json"), "--program-id", "census"], { cwd: dir, encoding: "utf8" }).status, 2);

      // Feed the written drafts directly into `rhizomatic import --draft`, then gather and assemble.
      const keysOut = join(dir, "keys.json"), cfgOut = join(dir, "config.json");
      const kr = spawnSync(process.execPath, [CLI, "keys", "--out", keysOut], { cwd: dir, encoding: "utf8" });
      assert.equal(kr.status, 0, kr.stderr);
      const pub = JSON.parse(kr.stdout).publicKeys as { author: string; issuer: string; observer: string };
      writeFileSync(cfgOut, JSON.stringify({
        store: "./lab.sqlite", keys: "./keys.json",
        containers: { lab: { source: "lab", boundary: "01" } },
        trust: { authority: "reader", choice: "01", accepted: [{ issuer: pub.issuer, observer: pub.observer }] },
      }));
      const ir = spawnSync(process.execPath, [CLI, "import", "--config", cfgOut, "--container", "lab", "--draft", draftsOut], { cwd: dir, encoding: "utf8" });
      assert.equal(ir.status, 0, ir.stderr);
      assert.equal((JSON.parse(ir.stdout) as { bodiesAdded: number }).bodiesAdded, 8);
    });
  });
});

describe("Proof 2: order independence and rational order sorting", () => {
  test("connect imported in three different orders and across two revisions assembles to exact connect.cbor", () => {
    const want = readProg("connect"), drafted = programDrafts(readSpec("connect"), { program: "connect" });
    assert.equal(drafted.ok, true);
    const n = drafted.drafts.length;
    const evens = Array.from({ length: n }, (_, i) => i).filter((i) => i % 2 === 0);
    const odds = Array.from({ length: n }, (_, i) => i).filter((i) => i % 2 === 1).reverse();
    const orders: number[][] = [
      Array.from({ length: n }, (_, i) => i),
      Array.from({ length: n }, (_, i) => n - 1 - i),
      [...odds, ...evens],
    ];
    assert.equal(new Set(orders[2]).size, n);
    for (const perm of orders) {
      withTempDir((dir) => {
        const env = makeEnv(dir);
        try {
          const ordered = perm.map((i) => drafted.drafts[i]!);
          const mid = Math.floor(ordered.length / 2);
          const part1 = signDrafts(ordered.slice(0, mid), { author: env.author });
          const part2 = signDrafts(ordered.slice(mid), { author: env.author });
          const r1 = env.store.importItems(env.container, part1.items);
          assert.equal(r1.ok, true);
          const r2 = env.store.importItems(env.container, part2.items);
          assert.equal(r2.ok, true);
          assert.equal(r2.rev, 2);

          const gathered = gatherProgram({
            store: env.store, container: env.container, revision: r2.revision,
            program: "connect", authors: [env.author.key], signer: env.signer, trust: env.trust,
          });
          assert.equal(gathered.ok, true, gathered.ok ? "" : gathered.reason);
          assert.equal(Buffer.compare(gathered.bytes, want), 0);
        } finally { env.store.close(); }
      });
    }
  });

  test("rational orders (including fractions and negatives) sort by mathematical value", () => {
    const drafted = programDrafts(readSpec("census"), { program: "census" });
    assert.equal(drafted.ok, true);
    // Re-number census's 3 instructions: check = -1/2, fetch = 1/3, refs = 1/2, supplied in reverse order.
    const customOrders = [[-1n, 2n], [1n, 3n], [1n, 2n]] as const;
    let insIdx = 0;
    const rows: DeclarationRow[] = drafted.drafts.map((d) => {
      const pointers = pointersOf(d);
      const sec = (pointers.find((p) => p.role === "section")!.target as { value: string }).value;
      if (sec === "instruction") {
        const [num, den] = customOrders[insIdx++]!;
        const replaced = pointers.map((p) => p.role === "order" ? { ...p, target: { kind: "number" as const, numerator: num, denominator: den } } : p);
        return { ref: sha256(utf8(`ins-${insIdx}`)), pointers: replaced };
      }
      return { ref: sha256(utf8(JSON.stringify(d))), pointers };
    }).reverse();
    const assembled = assembleProgram(rows);
    assert.equal(assembled.ok, true, assembled.ok ? "" : assembled.reason);
    assert.equal(Buffer.compare(assembled.bytes, readProg("census")), 0);
  });
});

describe("Proof 3: withdrawal, fork, and author-set enforcement", () => {
  test("withdrawal + replacement by a second accepted author forks the program; outsider withdrawal/declaration ignored", () => {
    withTempDir((dir) => {
      const env = makeEnv(dir);
      try {
        const origEnc = encodeProgram(filterSpec), forkEnc = encodeProgram(forkedFilterSpec);
        assert.equal(origEnc.ok, true); assert.equal(forkEnc.ok, true);
        const origDrafts = programDrafts(filterSpec, { program: "flt" });
        const forkDrafts = programDrafts(forkedFilterSpec, { program: "flt", author: "author2" });
        assert.equal(origDrafts.ok, true); assert.equal(forkDrafts.ok, true);

        const orig = signDrafts(origDrafts.drafts, { author: env.author });
        const r1 = env.store.importItems(env.container, orig.items);
        assert.equal(r1.ok, true);

        // Outsider declares a conflicting instruction at order 0 and attempts to withdraw the original instruction.
        const origInsRef = orig.refs[1]!; // parameter 0, instruction 1, output 2
        const outDecl = signPointers(pointersOf(forkDrafts.drafts[1]!), env.outsider);
        const outNeg = signPointers([{ role: "negates", target: { kind: "ref", address: origInsRef }, context: null }], env.outsider);
        // Outsider also tries to forge author's key with only a co-signature.
        const forgedNeg = signPointers([{ role: "negates", target: { kind: "ref", address: origInsRef }, context: null }], env.author, env.outsider);
        const r2 = env.store.importItems(env.container, [outDecl.body, outDecl.proof, outNeg.body, outNeg.proof, forgedNeg.body, forgedNeg.proof]);
        assert.equal(r2.ok, true);

        // Still gathers the exact original program under accepted authors [author, author2].
        const g2 = gatherProgram({
          store: env.store, container: env.container, revision: r2.revision,
          program: "flt", authors: [env.author.key, env.author2.key], signer: env.signer, trust: env.trust,
        });
        assert.equal(g2.ok, true, g2.ok ? "" : g2.reason);
        assert.equal(hex(g2.pin), hex(origEnc.pin));
        assert.equal(Buffer.compare(g2.bytes, origEnc.bytes), 0);

        // Second accepted author withdraws original instruction and adds replacement at the same order 0.
        const validNeg = signPointers([{ role: "negates", target: { kind: "ref", address: origInsRef }, context: null }], env.author2);
        const repl = signPointers(pointersOf(forkDrafts.drafts[1]!), env.author2);
        const r3 = env.store.importItems(env.container, [validNeg.body, validNeg.proof, repl.body, repl.proof]);
        assert.equal(r3.ok, true);

        const g3 = gatherProgram({
          store: env.store, container: env.container, revision: r3.revision,
          program: "flt", authors: [env.author.key, env.author2.key], signer: env.signer, trust: env.trust,
        });
        assert.equal(g3.ok, true, g3.ok ? "" : g3.reason);
        assert.equal(hex(g3.pin), hex(forkEnc.pin));
        assert.notEqual(hex(g3.pin), hex(origEnc.pin));
        assert.equal(Buffer.compare(g3.bytes, forkEnc.bytes), 0);

        // Under only [author], author2's withdrawal and replacement are ignored -> original program stands.
        const gOnly1 = gatherProgram({
          store: env.store, container: env.container, revision: r3.revision,
          program: "flt", authors: [env.author.key], signer: env.signer, trust: env.trust,
        });
        assert.equal(gOnly1.ok, true, gOnly1.ok ? "" : gOnly1.reason);
        assert.equal(hex(gOnly1.pin), hex(origEnc.pin));
      } finally { env.store.close(); }
    });
  });
});

describe("Proof 4: conflict refusals name both Refs", () => {
  test("two standing declarations at the same (section, order) refuse naming both Refs", () => {
    withTempDir((dir) => {
      const env = makeEnv(dir);
      try {
        const d1 = programDrafts(filterSpec, { program: "conf" }), d2 = programDrafts(forkedFilterSpec, { program: "conf", author: "author2" });
        assert.equal(d1.ok, true); assert.equal(d2.ok, true);
        const s1 = signDrafts(d1.drafts, { author: env.author });
        // Distinct name ("f2") at the exact same (section="instruction", order=0/1) isolates the order-conflict check from name-conflict.
        const distinctNamePtrs = pointersOf(d2.drafts[1]!).map((p) => p.role === "name" ? { ...p, target: { kind: "text" as const, value: "f2" } } : p);
        const dupIns = signPointers(distinctNamePtrs, env.author2);
        const imp = env.store.importItems(env.container, [...s1.items, dupIns.body, dupIns.proof]);
        assert.equal(imp.ok, true);

        const res = gatherProgram({
          store: env.store, container: env.container, revision: imp.revision,
          program: "conf", authors: [env.author.key, env.author2.key], signer: env.signer, trust: env.trust,
        });
        assert.equal(res.ok, false);
        assert.match(res.reason, /conflicting instruction order/);
        assert.deepEqual([...(res.refs ?? [])].sort(), [hex(s1.refs[1]!), hex(dupIns.ref)].sort());
      } finally { env.store.close(); }
    });
  });

  test("duplicate local declaration name and duplicate output name refuse naming both Refs", () => {
    const d = programDrafts(filterSpec, { program: "dup" });
    assert.equal(d.ok, true);
    const { rows } = signDrafts(d.drafts, { author: makeKey() });

    // Duplicate local name: second instruction also named "f" at order 1.
    const dupLocalPtrs = rows[1]!.pointers.map((p) => p.role === "order" ? { ...p, target: { kind: "number" as const, numerator: 1n, denominator: 1n } } : p);
    const dupLocalRef = sha256(utf8("dup-local"));
    const rLocal = assembleProgram([...rows, { ref: dupLocalRef, pointers: dupLocalPtrs }]);
    assert.equal(rLocal.ok, false);
    assert.deepEqual([...(rLocal.refs ?? [])].sort(), [hex(rows[1]!.ref), hex(dupLocalRef)].sort());

    // Duplicate output name: second output also named "keep" at order 1.
    const dupOutPtrs = rows[2]!.pointers.map((p) => p.role === "order" ? { ...p, target: { kind: "number" as const, numerator: 1n, denominator: 1n } } : p);
    const dupOutRef = sha256(utf8("dup-out"));
    const rOut = assembleProgram([...rows, { ref: dupOutRef, pointers: dupOutPtrs }]);
    assert.equal(rOut.ok, false);
    assert.deepEqual([...(rOut.refs ?? [])].sort(), [hex(rows[2]!.ref), hex(dupOutRef)].sort());

    // Cross-section local collision: slot named "r" collides with parameter "r".
    const dupSlotRef = sha256(utf8("dup-slot"));
    const dupSlot: DeclarationRow = {
      ref: dupSlotRef,
      pointers: [
        { role: DECL_ROLE, target: { kind: "entity", name: utf8("dup") }, context: null },
        { role: "section", target: { kind: "text", value: "slot" }, context: null },
        { role: "order", target: { kind: "number", numerator: 0n, denominator: 1n }, context: null },
        { role: "name", target: { kind: "text", value: "r" }, context: null },
        { role: "mode", target: { kind: "text", value: "indexed" }, context: null },
      ],
    };
    const rCross = assembleProgram([...rows, dupSlot]);
    assert.equal(rCross.ok, false);
    assert.deepEqual([...(rCross.refs ?? [])].sort(), [hex(rows[0]!.ref), hex(dupSlotRef)].sort());
  });
});

describe("Proof 5: hostile parts refuse with Ref, never throw, never build a program", () => {
  const baseDrafts = programDrafts(filterSpec, { program: "hostile" });
  assert.equal(baseDrafts.ok, true);
  const { rows: baseRows } = signDrafts(baseDrafts.drafts, { author: makeKey() });
  const targetRef = baseRows[1]!.ref, targetRefHex = hex(targetRef);
  const validExpr = encodeExpression(E.field(E.row, "ok"));
  const validType = encodeType(T.bool);

  const mutateRow = (idx: number, fn: (ps: readonly Pointer[]) => Pointer[]): DeclarationRow[] =>
    baseRows.map((r, i) => i === idx ? { ...r, pointers: fn(r.pointers) } : r);
  const withExpr = (contents: Uint8Array, media = CBOR_MEDIA) =>
    mutateRow(1, (ps) => ps.map((p) => p.role === "expr" ? { ...p, target: { kind: "bytes", media, contents } } : p));
  const withType = (contents: Uint8Array) =>
    mutateRow(0, (ps) => ps.map((p) => p.role === "type" ? { ...p, target: { kind: "bytes", media: CBOR_MEDIA, contents } } : p));

  const concat = (...parts: Uint8Array[]) => {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out;
  };
  const cbor = (fn: (w: Writer) => void) => { const w = new Writer(); fn(w); return w.finish(); };

  // Build deep nested CBOR expression ["not", ["not", ... ["row"]]] of depth 30.
  const deepExprBytes = (() => {
    let b = encodeExpression(E.row);
    for (let i = 0; i < 30; i += 1) b = cbor((w) => w.head(4, 2).text("not").raw(b));
    return b;
  })();
  // Build deep nested CBOR type Option(Option(...Bool)) of depth 30.
  const deepTypeBytes = (() => {
    let b = validType;
    for (let i = 0; i < 30; i += 1) b = cbor((w) => w.head(4, 2).head(0, 11).raw(b));
    return b;
  })();

  const cases: readonly [string, DeclarationRow[], string, { depth?: number; itemOctets?: number }?][] = [
    ["two CBOR items in one expr part", withExpr(concat(validExpr, validExpr)), targetRefHex],
    ["two CBOR items in one type part", withType(concat(validType, validType)), hex(baseRows[0]!.ref)],
    ["trailing octets on expr part", withExpr(concat(validExpr, Uint8Array.of(0x00))), targetRefHex],
    ["trailing octets on type part", withType(concat(validType, Uint8Array.of(0xff))), hex(baseRows[0]!.ref)],
    ["non-minimal integer in type part (0x18 0x06)", withType(Uint8Array.of(0x18, 0x06)), hex(baseRows[0]!.ref)],
    ["non-minimal integer in expr part", withExpr(Uint8Array.of(0x98, 0x01, 0x63, 0x72, 0x6f, 0x77)), targetRefHex],
    ["part of wrong kind: type where expr belongs", withExpr(encodeType(okSetT)), targetRefHex],
    ["part of wrong kind: expr where type belongs", withType(validExpr), hex(baseRows[0]!.ref)],
    ["rule-only form matching inside non-rule expr", withExpr(encodeExpression(Rule.matching(E.literal(T.bool, true)))), targetRefHex],
    ["expr nested past depth limit", withExpr(deepExprBytes), targetRefHex, { depth: 16 }],
    ["type nested past depth limit", withType(deepTypeBytes), hex(baseRows[0]!.ref), { depth: 16 }],
    ["expr part past itemOctets limit", withExpr(encodeExpression(E.literal(T.text, "a".repeat(120)))), targetRefHex, { itemOctets: 64 }],
    ["valid CBOR item that is not a valid expression (unknown tag)", withExpr(cbor((w) => w.head(4, 2).text("bogus").head(0, 1))), targetRefHex],
    ["valid CBOR item that is not a valid expression (wrong arity)", withExpr(cbor((w) => w.head(4, 2).text("eq").raw(encodeExpression(E.row)))), targetRefHex],
    ["valid CBOR item that is not a valid expression (unsorted record fields)", withExpr(cbor((w) => w.head(4, 2).text("record").head(4, 2).head(4, 2).text("b").raw(encodeExpression(E.row)).head(4, 2).text("a").raw(encodeExpression(E.row)))), targetRefHex],
    ["valid CBOR item that is not a valid expression (empty tuple)", withExpr(cbor((w) => w.head(4, 2).text("tuple").head(4, 0))), targetRefHex],
    ["order is not a Number (Text)", mutateRow(1, (ps) => ps.map((p) => p.role === "order" ? { ...p, target: { kind: "text", value: "0" } } : p)), targetRefHex],
    ["order is unreduced rational (2/4)", mutateRow(1, (ps) => ps.map((p) => p.role === "order" ? { ...p, target: { kind: "number", numerator: 2n, denominator: 4n } } : p)), targetRefHex],
    ["missing required role (expr)", mutateRow(1, (ps) => ps.filter((p) => p.role !== "expr")), targetRefHex],
    ["missing required role (name)", mutateRow(1, (ps) => ps.filter((p) => p.role !== "name")), targetRefHex],
    ["missing required role (section)", mutateRow(1, (ps) => ps.filter((p) => p.role !== "section")), targetRefHex],
    ["missing required role (order)", mutateRow(1, (ps) => ps.filter((p) => p.role !== "order")), targetRefHex],
    ["unknown role on declaration", mutateRow(1, (ps) => [...ps, { role: "extra", target: { kind: "text", value: "x" }, context: null }]), targetRefHex],
    ["repeated single role (name)", mutateRow(1, (ps) => [...ps, { role: "name", target: { kind: "text", value: "f2" }, context: null }]), targetRefHex],
    ["wrong media type on CBOR part", withExpr(validExpr, "text/plain"), targetRefHex],
    ["non-null context on pointer", mutateRow(1, (ps) => ps.map((p) => p.role === DECL_ROLE ? { ...p, context: "ctx" } : p)), targetRefHex],
    ["import pin with wrong media or length", [
      ...baseRows,
      {
        ref: sha256(utf8("bad-pin")),
        pointers: [
          { role: DECL_ROLE, target: { kind: "entity", name: utf8("hostile") }, context: null },
          { role: "section", target: { kind: "text", value: "import" }, context: null },
          { role: "order", target: { kind: "number", numerator: 0n, denominator: 1n }, context: null },
          { role: "name", target: { kind: "text", value: "im" }, context: null },
          { role: "pin", target: { kind: "bytes", media: PIN_MEDIA, contents: new Uint8Array(31) }, context: null },
          { role: "interface", target: { kind: "bytes", media: CBOR_MEDIA, contents: cbor((w) => w.head(4, 3).head(4, 0).head(4, 0).head(4, 1).head(4, 2).text("o").raw(encodeType(okSetT))) }, context: null },
        ],
      },
    ], hex(sha256(utf8("bad-pin")))],
  ];

  for (const [label, rows, expectedRef, limits] of cases) {
    test(label, () => {
      const res = assembleProgram(rows, limits);
      assert.equal(res.ok, false, `expected refusal for ${label}`);
      assert.ok(res.refs?.includes(expectedRef), `expected refusal refs ${JSON.stringify(res.refs)} to include ${expectedRef}`);
    });
  }

  test("checkProgram semantic refusal passes through with site", () => {
    // Missing output section -> checkProgram refuses at root [].
    const noOutputs = baseRows.slice(0, 2);
    const res = assembleProgram(noOutputs);
    assert.deepEqual(res, { ok: false, reason: "invalid-program", site: [] });
  });
});
