import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { hex, sha, unhex } from "./hand.ts";
import { BODY, choice, DEST_PIN, H, ORIGINAL, PATHS, PIN, REF, table, THREE, ZERO32, type Choice } from "./publication-fixture.ts";
import {
  admitPublication, isPublication, isSelection, Publication, publicationAuthor, publicationBytes, publicationContents, publicationPin, publicationPointer, publicationRef, Selection, selectionArrivals, selectionBody, selectionGraph, selectionLink, selectionLinks, selectionPath, selectionPublication, selectPublications, type SelectResult,
} from "../src/publication.ts";

const u = unhex;
const outcome = (r: SelectResult) => (r.ok ? "ok" : "site" in r ? `${r.reason} at ${JSON.stringify(r.site)}` : r.reason);
const fresh = (): Choice[] => ORIGINAL.map((name, i) => choice([...PATHS[i]!], BODY[name].slice(), DEST_PIN[i]!));
const NEVER = () => {
  throw new Error("no lookup is expected");
};

function selected(r: SelectResult): Selection {
  assert.ok(r.ok);
  return r.selection;
}
function admitted(body: Uint8Array, pin: string): Publication {
  const r = admitPublication(body, u(sha(body)), u(pin));
  assert.ok(r.ok);
  return r.publication;
}

describe("byte views", () => {
  test("offset and overlapping views give an owned copy", () => {
    const kp = BODY.KP;
    const buffer = new ArrayBuffer(7 + kp.length + 64);
    const all = new Uint8Array(buffer);
    all.set(kp, 7);
    all.set(u(REF.KP), 7 + kp.length);
    all.set(u(PIN.P), 7 + kp.length + 32);
    const body = new Uint8Array(buffer, 7, kp.length);
    const ref = new Uint8Array(buffer, 7 + kp.length, 32);
    const pin = Buffer.from(buffer, 7 + kp.length + 32, 32);
    const r = admitPublication(body, ref, pin);
    assert.ok(r.ok);
    all.fill(0);
    assert.equal(hex(publicationBytes(r.publication)), hex(kp));
    assert.equal(hex(publicationRef(r.publication)), REF.KP);
    assert.equal(hex(publicationPin(r.publication)), PIN.P);
    // The Ref read from inside the assertion itself: an overlapping view of the wrong 32 octets.
    const self = kp.slice();
    assert.equal(admitPublication(self, self.subarray(0, 32), u(PIN.P)).ok, false);
  });

  test("misuse throws TypeError: wrong lengths, non-views and a non-function lookup", () => {
    assert.throws(() => admitPublication(BODY.KP, u(REF.KP).subarray(1), u(PIN.P)), TypeError);
    assert.throws(() => admitPublication(BODY.KP, u(REF.KP), u(PIN.P + "00")), TypeError);
    assert.throws(() => admitPublication([...BODY.KP] as unknown as Uint8Array, u(REF.KP), u(PIN.P)), TypeError);
    assert.throws(() => admitPublication(BODY.KP, u(REF.KP), new DataView(new ArrayBuffer(32)) as unknown as Uint8Array), TypeError);
    assert.throws(() => selectPublications(u(PIN.BR), null as unknown as () => [], []), TypeError);
    assert.throws(() => selectPublications(u(PIN.BR).subarray(1), table(THREE), []), TypeError);
  });
});

describe("the choice list", () => {
  const bad = (c: unknown): Choice[] => [...fresh().slice(0, 3), c as Choice];
  test("misuse throws TypeError before any admission, even after a choice that would fail admission", () => {
    const first = choice([], BODY.KB, PIN.BR, ZERO32);
    const cases: [string, unknown][] = [
      ["three items", [[1n, 0n], u(REF.DP), u(PIN.P)]],
      ["five items", [[1n, 0n], u(REF.DP), u(PIN.P), BODY.DP, null]],
      ["a number ordinal", [[1, 0n], u(REF.DP), u(PIN.P), BODY.DP]],
      ["a negative ordinal", [[1n, -1n], u(REF.DP), u(PIN.P), BODY.DP]],
      ["a path that is not an array", ["10", u(REF.DP), u(PIN.P), BODY.DP]],
      ["a hole in the path", [[1n, , 0n], u(REF.DP), u(PIN.P), BODY.DP]],
      ["a Ref of 31 octets", [[1n, 0n], u(REF.DP).subarray(1), u(PIN.P), BODY.DP]],
      ["a pin that is not a view", [[1n, 0n], u(REF.DP), [...u(PIN.P)], BODY.DP]],
      ["a choice that is not an array", { 0: [1n, 0n], 1: u(REF.DP), 2: u(PIN.P), 3: BODY.DP, length: 4 }],
      ["a duplicate path", [[0n], u(REF.JH), u(PIN.H), BODY.JH]],
    ];
    for (const [what, c] of cases) {
      const log: string[] = [];
      assert.throws(() => selectPublications(u(PIN.BR), table(THREE, log), [first, ...bad(c).slice(1)]), TypeError, what);
      assert.deepEqual(log, [], what);
    }
    // A hole in the list itself.
    const holes = fresh();
    delete (holes as unknown as Choice[])[1];
    assert.throws(() => selectPublications(u(PIN.BR), table(THREE), holes), TypeError);
  });

  test("mutation during lookup changes neither the snapshot nor a refusal", () => {
    const choices = fresh();
    const r = selectPublications(u(PIN.BR), (pin) => {
      for (const [path, ref, p, bytes] of choices) {
        (path as bigint[]).push(9n);
        ref.fill(0);
        p.fill(0);
        bytes.fill(0);
      }
      return table(THREE)(pin);
    }, choices);
    const s = selected(r);
    for (let i = 0; i < 4; i += 1) {
      assert.deepEqual(selectionPath(s, i), [...PATHS[i]!]);
      assert.equal(hex(publicationBytes(selectionPublication(s, i))), hex(BODY[ORIGINAL[i]!]));
    }
  });

  test("hostile lookup replies follow the resolver's rules and throws propagate unchanged", () => {
    const error = new Error("hostile");
    assert.throws(() => selectPublications(u(PIN.BR), () => { throw error; }, fresh()), (e) => e === error);
    assert.throws(() => selectPublications(u(PIN.BR), () => "no" as unknown as [], fresh()), TypeError);
    assert.throws(() => selectPublications(u(PIN.BR), () => [new Uint16Array(4)] as unknown as Uint8Array[], fresh()), TypeError);
    // Unequal copies at one pin are nonunique: a fault at the import, never a winner.
    const lookup = (pin: Uint8Array) => (hex(pin) === PIN.H ? [H, H.slice(0, -1)] : table(THREE)(pin));
    assert.equal(outcome(selectPublications(u(PIN.BR), lookup, fresh())), 'invalid-program at [["imports",0]]');
  });
});

describe("meters and allowances", () => {
  test("nested and successive calls get fresh allowances", () => {
    const limits = { suppliedOctets: 1_500 };
    let inner: SelectResult | null = null;
    const lookup = (pin: Uint8Array) => {
      if (inner === null) inner = selectPublications(u(PIN.BR), table(THREE), [choice([], BODY.KB, PIN.BR)], limits);
      return table(THREE)(pin);
    };
    const outer = selectPublications(u(PIN.BR), lookup, [choice([], BODY.KB, PIN.BR)], limits);
    assert.equal(outcome(outer), "ok");
    assert.equal(outcome(inner!), "ok");
    const again = selectPublications(u(PIN.BR), table(THREE), [choice([], BODY.KB, PIN.BR)], limits);
    assert.equal(outcome(again), "ok");
  });
});

describe("handles and inspection", () => {
  test("forged handles throw TypeError; bad positions throw RangeError", () => {
    const s = selected(selectPublications(u(PIN.BR), table(THREE), fresh()));
    const p = selectionPublication(s, 0);
    for (const forged of [{}, Object.create(Publication.prototype), s]) {
      assert.throws(() => publicationBytes(forged as Publication), TypeError);
      assert.equal(isPublication(forged), false);
    }
    for (const forged of [{}, Object.create(Selection.prototype), p]) {
      assert.throws(() => selectionLinks(forged as Selection), TypeError);
      assert.equal(isSelection(forged), false);
    }
    assert.throws(() => new (Publication as unknown as new () => unknown)(), TypeError);
    for (const i of [-1, 4, 1.5, "0", NaN]) {
      assert.throws(() => selectionPath(s, i as number), RangeError);
      assert.throws(() => selectionPublication(s, i as number), RangeError);
      assert.throws(() => selectionBody(s, i as number), RangeError);
      assert.throws(() => selectionLink(s, i as number), RangeError);
    }
    assert.throws(() => selectionArrivals(s, 3), RangeError);
    assert.ok(Object.isFrozen(s) && Object.isFrozen(p));
  });

  test("inspection returns fresh copies and calls nothing", () => {
    const armed = { throws: false };
    const s = selected(selectPublications(u(PIN.BR), table(THREE, [], armed), fresh()));
    armed.throws = true;
    const p = selectionPublication(s, 3);
    for (const get of [publicationBytes, publicationRef, publicationAuthor, publicationContents, publicationPin]) {
      const a = get(p);
      a.fill(0xff);
      assert.notEqual(hex(get(p)), hex(a));
    }
    assert.equal(publicationPointer(p), 1);
    const path = selectionPath(s, 3);
    path.push(4n);
    assert.deepEqual(selectionPath(s, 3), [1n, 0n]);
    const link = selectionLink(s, 3);
    link.importPath[0] = 5n;
    assert.deepEqual(selectionLink(s, 3).importPath, [1n, 0n]);
    const arrivals = selectionArrivals(s, 2);
    arrivals.pop();
    assert.deepEqual(selectionArrivals(s, 2), [2, 3]);
    assert.equal(selectionGraph(s), selectionGraph(s));
    assert.equal(selectionPublication(s, 3), selectionPublication(s, 3));
  });

  test("a refusal exposes only its reason and, for a site, the site", () => {
    const keys = (r: unknown) => Object.keys(r as object).sort();
    assert.deepEqual(keys(selectPublications(u(PIN.BR), NEVER, [choice([], BODY.KB, PIN.BR, ZERO32)])), ["ok", "reason"]);
    assert.deepEqual(keys(admitPublication(BODY.KP, u(REF.KP), u(PIN.Q))), ["ok", "reason"]);
    const binding = selectPublications(u(PIN.BR), table(THREE), [choice([2n], BODY.KP, PIN.P)]);
    assert.deepEqual(binding, { ok: false, reason: "invalid-binding", site: [] });
    assert.ok(Object.isFrozen(binding));
    const program = selectPublications(u(PIN.BR), table([BR_ONLY]), []);
    assert.deepEqual(keys(program), ["ok", "reason", "site"]);
  });
});

const BR_ONLY = THREE[0];
