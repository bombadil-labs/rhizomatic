// Slice 4.27 (docs/alg2/4-27-loose.md), evidence 1: Connect at 01 from a run whose routes closed, the
// two additional inputs from the stipulated holdings and test proofs, and Loose from the recipient's
// own fork, all in a child process that cannot read any of the four committed files. Every
// expectation is derived in ./fork-loose-fixture.ts, by hand, before that child runs.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";
import { inspectFile } from "../src/file.ts";
import { verifyProof } from "../src/proof.ts";
import { inspectCoverage } from "../src/coverage.ts";
import { type ReplayRecord, replayRecordEntry } from "../src/retain.ts";
import { membersOf, PREFIX } from "./export-fixture.ts";
import {
  BODIES, BODY_ORDER, choices, committed, connectRun, deliver, EMPTY_RESPONSE, EXTRA, extraFile, extraMembers, extraUse, FILES, handTable, hex, hopsOf,
  J, K, pinRows, places, positionIn, sha, TOOLS, unhex, walkOf, type Which,
} from "./fork-loose-fixture.ts";
import { forkOffline } from "./fork-loose-recipient.ts";
import { followLinks } from "./retain-fixture.ts";
import { exportWith } from "./reuse-fixture.ts";

const BOTH: readonly Which[] = ["connect", "loose"];
const HERE = new URL(".", import.meta.url);
const BLOCKED = "[\\\\/]files[\\\\/](?:connect-01|loose-01|incoming-b-e|incoming-b-s)\\.cbor$";
const child = (args: string[]) => spawnSync(process.execPath, args, {
  cwd: fileURLToPath(HERE), encoding: "utf8", timeout: 120_000, maxBuffer: 8 << 20, env: { ...process.env, NODE_OPTIONS: "--max-old-space-size=1500", REUSE_BLOCKED: BLOCKED },
});
const GUARD = fileURLToPath(new URL("reuse-guard.ts", HERE));
const sized = (b: Uint8Array) => [b.length, sha(b)];

interface Told {
  readonly file: string; readonly digest: string; readonly positions: number[];
  readonly asked: { replay: string; position: number; count: number; octets: number; digest: string }[]; readonly meter: Record<string, number>;
}

describe("evidence 1: the hand derivations against files §8, before any run", () => {
  test("walks: 71 and 75 selections of 53 and 57 members, 38,182 and 40,793 octets with copies, 24 rows of six bodies", () => {
    for (const w of BOTH) {
      const f = FILES[w];
      const hops = hopsOf(w);
      const distinct = new Map(hops.map((h) => [h.digest, h.octets] as const));
      const sum = (xs: Iterable<number>) => [...xs].reduce((a, b) => a + b, 0);
      assert.deepEqual([hops.length, sum(hops.map((h) => h.octets)), distinct.size, sum(distinct.values())], [f.appearances, f.appearanceOctets, f.members, f.memberOctets], w);
      const rows = hops.filter((h) => h.reason.startsWith("row"));
      assert.deepEqual([rows.length, sum(rows.map((h) => h.octets)), new Set(rows.map((h) => h.digest)).size], [24, 3_265, 6], w);
      assert.equal(sum(BODY_ORDER.map((y) => BODIES[y]!.length)), 741);
      assert.deepEqual([hops.filter((h) => h.reason.startsWith("obs")).length, hops.filter((h) => h.reason.startsWith("rec")).length], w === "connect" ? [21, 21] : [23, 23]);
    }
  });

  test("positions, member keys and pins: the three published strings, and the six bodies' places in both files", () => {
    for (const w of BOTH) {
      const f = FILES[w];
      const place = places(w);
      assert.equal(place.size, f.members);
      assert.equal(sha(Uint8Array.from(hopsOf(w).map((h) => place.get(h.digest)!))), f.positions, `${w} positions`);
      assert.deepEqual(sized(unhex([...place.keys()].join(""))), [32 * f.members, f.keys], `${w} keys`);
      const pins = handTable(w).map((e) => sha(e.ev.o)).join("");
      assert.deepEqual(sized(unhex(pins)), [32 * f.deliveries.length, f.pins], `${w} pins`);
      assert.deepEqual(BODY_ORDER.map((y) => place.get(sha(BODIES[y]!))), f.bodies, `${w} bodies`);
    }
  });

  test("first uses: two tools §3's order of the questions gives §8's entry positions", () => {
    for (const w of BOTH) {
      const table = handTable(w);
      const uses = pinRows(w).map(([comp, q]) => table.findIndex((e) => e.comp === comp && e.q === q));
      assert.deepEqual(uses, FILES[w].deliveries, w);
    }
    assert.deepEqual(TOOLS.map((t) => positionIn(handTable("loose"), extraUse(t))), [10, 17]);
  });

  test("the additional inputs: each item and file at its published length and digest; only the response is common", () => {
    for (const t of TOOLS) {
      const [response, , , observation, receipt, q] = extraMembers(t);
      const x = EXTRA[t];
      assert.deepEqual([response!, observation!, receipt!, q!].map(sized), [[...EMPTY_RESPONSE], [308, x.observation], [269, x.receipt], [119, x.q]], t);
      assert.deepEqual(sized(extraFile(t)), [1_187, x.file], t);
    }
    const [e, s] = TOOLS.map((t) => extraMembers(t).map(sha));
    assert.deepEqual(e!.flatMap((d, i) => (d === s![i] ? [i] : [])), [0]);
  });
});

describe("evidence 1: the four files, with the committed ones unavailable to their maker", () => {
  test("the guard blocks each of the four paths and no other file of the folder", () => {
    const read = (path: string) => child(["--import", GUARD, "--input-type=module", "-e",
      `import { readFileSync } from "node:fs"; readFileSync(new URL(${JSON.stringify(new URL(`../../vectors/alg2/${path}`, HERE).href)}));`]);
    for (const path of [FILES.connect.path, FILES.loose.path, EXTRA.E.path, EXTRA.S.path]) {
      const r = read(path);
      assert.notEqual(r.status, 0, path);
      assert.match(r.stderr, /blocked: readFileSync/);
    }
    assert.equal(read("files/filter.cbor").status, 0);
  });

  const r = child(["--import", GUARD, fileURLToPath(new URL("fork-loose-generate.ts", HERE))]);
  const generated = (): Record<Which, Told> & Record<"E" | "S", string> & { blocked: string[] } => {
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };

  test("no blocked read was attempted; all four equal the committed bytes, at §8's lengths and digests", () => {
    const g = generated();
    assert.deepEqual(g.blocked, []);
    for (const w of BOTH) {
      assert.deepEqual([...sized(unhex(g[w].file)), g[w].digest], [FILES[w].octets, FILES[w].digest, FILES[w].digest], w);
      assert.equal(g[w].file, hex(committed(FILES[w].path)), w);
    }
    for (const t of TOOLS) assert.equal(g[t], hex(committed(EXTRA[t].path)), t);
  });

  test("every selection of the actual walk: its position, its member's digest and length and its reason, copies included", () => {
    const g = generated();
    for (const w of BOTH) {
      const members = membersOf(unhex(g[w].file));
      const place = places(w);
      const hops = hopsOf(w);
      assert.equal(g[w].positions.length, FILES[w].appearances, w);
      g[w].positions.forEach((p, i) => {
        assert.deepEqual([p, sha(members[p]!), members[p]!.length], [place.get(hops[i]!.digest), hops[i]!.digest, hops[i]!.octets], `${w} ${hops[i]!.reason}`);
      });
      assert.equal(sha(Uint8Array.from(g[w].positions)), FILES[w].positions, w);
      assert.deepEqual(sized(unhex(members.map((m) => sha(m)).join(""))), [32 * FILES[w].members, FILES[w].keys], w);
    }
  });

  test("framing: 28 octets, a two-octet head for the array, two or three for each member; the small files 43 in all", () => {
    const g = generated();
    const framing = (file: Uint8Array) => {
      const members = membersOf(file);
      assert.equal(hex(file.subarray(0, 28)), PREFIX);
      return 28 + (members.length < 24 ? 1 : 2) + members.reduce((n, m) => n + (m.length < 256 ? 2 : 3), 0);
    };
    for (const w of BOTH) {
      const file = unhex(g[w].file);
      assert.equal(framing(file), FILES[w].octets - FILES[w].memberOctets, w);
    }
    for (const t of TOOLS) assert.deepEqual([framing(unhex(g[t])), 1_187 - 43], [43, membersOf(unhex(g[t])).reduce((n, m) => n + m.length, 0)], t);
  });

  test("intersections: Connect and Loose share their 42 coverage bodies and six row bodies; the additional inputs share two each with Loose", () => {
    const g = generated();
    const digests = (h: string) => new Set(membersOf(unhex(h)).map((m) => sha(m)));
    const [connect, loose, e, s] = [digests(g.connect.file), digests(g.loose.file), digests(g.E), digests(g.S)];
    const common = (a: Set<string>, b: Set<string>) => [...a].filter((d) => b.has(d)).sort();
    const expected = [...handTable("connect").flatMap((x) => [sha(x.ev.o), sha(x.ev.z)]), ...BODY_ORDER.map((y) => sha(BODIES[y]!))].sort();
    assert.equal(expected.length, 48);
    assert.deepEqual(common(connect, loose), expected);
    assert.deepEqual(common(e, s), [EMPTY_RESPONSE[1]]);
    assert.deepEqual([common(e, connect), common(s, connect)], [[], []]);
    // The export adds no standalone response, proof or request: only each tool's two coverage bodies.
    assert.deepEqual(common(e, loose), [EXTRA.E.observation, EXTRA.E.receipt].sort());
    assert.deepEqual(common(s, loose), [EXTRA.S.observation, EXTRA.S.receipt].sort());
  });

  test("disclosure: one decision per distinct member in file order, at its Replay, length and digest; the counters", () => {
    const g = generated();
    for (const w of BOTH) {
      const f = FILES[w];
      const members = membersOf(unhex(g[w].file));
      assert.deepEqual(g[w].asked, members.map((m, position) => ({ replay: f.items[5]![1], position, count: f.members, octets: m.length, digest: sha(m) })), w);
      const m = g[w].meter;
      assert.deepEqual([m.selections, m.selectedOctets, m.entries, m.issuers, m.rows], [f.appearances, f.appearanceOctets, f.deliveries.length, f.deliveries.length, 24], w);
      assert.deepEqual([m.members, m.memberOctets, m.decisions, m.copies, m.hashes, m.hashedOctets, m.writtenOctets],
        [f.members, f.memberOctets, f.members, f.members, f.members + 1, f.memberOctets + f.octets, f.octets], w);
    }
  });

  test("the six members of each additional file: response, J's proof, K's proof, J's observation, K's receipt, request", () => {
    const g = generated();
    for (const t of TOOLS) {
      const expected = extraMembers(t);
      const i = inspectFile(unhex(g[t]), unhex(EXTRA[t].file));
      assert.ok(i.ok);
      assert.deepEqual(i.members.map((m) => m.outcome.kind), ["value", "proof", "proof", "body", "body", "request"], t);
      assert.deepEqual(i.members.map((m) => hex(m.bytes)), expected.map(hex), t);
      for (const [proof, body, signer] of [[1, 3, J], [2, 4, K]] as const) {
        const v = verifyProof(i.members[body]!.bytes, i.members[proof]!.bytes);
        assert.ok(v.ok);
        assert.equal(hex(v.signer), signer, `${t} member ${proof}`);
      }
    }
  });
});

describe("evidence 1: the genuine runs behind both exports", () => {
  const sender = connectRun();
  const file = exportWith(sender.record).r;
  assert.ok(file.ok);
  const fork = forkOffline(deliver(file.bytes), choices());

  /** Every coverage body of the run: the claimed author's own accepted proof, checked again here. */
  function signatures(record: ReplayRecord, w: Which) {
    handTable(w).forEach((e, p) => {
      const { issuers } = inspectCoverage(replayRecordEntry(record, p).demand.coverage);
      assert.equal(issuers.length, 1);
      const { issuer, observer, observation, receipt } = issuers[0]!;
      assert.deepEqual([hex(issuer), hex(observer)], [K, J]);
      for (const [held, body, proof, signer] of [[observation, e.ev.o, e.ev.po, J], [receipt!, e.ev.z, e.ev.pz, K]] as const) {
        assert.deepEqual([hex(held.bytes), held.proofs.map(hex)], [hex(body), [hex(proof)]], `${w} entry ${p}`);
        const v = verifyProof(held.bytes, held.proofs[0]!);
        assert.ok(v.ok);
        assert.equal(hex(v.signer), signer, `${w} entry ${p}`);
      }
    });
  }

  test("signatures: J on every observation and K on every receipt, at each entry's actual coverage", () => {
    assert.equal(fork.stage, "success", fork.reason);
    signatures(sender.record, "connect");
    signatures(fork.record!, "loose");
    assert.deepEqual([followLinks(sender.record).length, followLinks(fork.record!).length], [42, 46]);
  });

  test("deny b on Loose's export: it stops at 51 after 52 decisions with no file; a fresh grant writes it", () => {
    const b = sha(BODIES.b!);
    const at = walkOf("loose").flatMap((e) => e.rows).filter((p) => p === FILES.loose.bodies[3]);
    assert.equal(at.length, 3, "incoming at R once, pointers(b) twice");
    const denied = exportWith(fork.record!, (m) => m.digest !== b);
    assert.deepEqual(denied.r, { ok: false, reason: "unavailable" });
    assert.deepEqual([denied.asked.length, denied.asked.at(-1)!.position, denied.asked.at(-1)!.digest], [52, 51, b]);
    assert.deepEqual([denied.meter.copies, denied.meter.writtenOctets, denied.meter.unavailable], [0, 0, 1]);
    const again = exportWith(fork.record!).r;
    assert.ok(again.ok);
    assert.deepEqual(sized(again.bytes), [FILES.loose.octets, FILES.loose.digest]);
  });
});
