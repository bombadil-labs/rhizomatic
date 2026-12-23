// Runs coverage §7 identity-conflict cases through public runBasis in a fresh process where
// position.ts's Encounters import forwards to ../symbolic-encounters.ts.

import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const at = (path: string) => new URL(path, import.meta.url).href;
const POSITION = at("../../src/internal/decisions/position.ts");
const IDENTITY = at("../../src/internal/identity.ts");
const FORWARD = at("../symbolic-encounters.ts");

let redirected = 0;
const hooks = registerHooks({
  resolve(specifier, context, next) {
    const resolved = next(specifier, context);
    if (context.parentURL === POSITION && resolved.url === IDENTITY) {
      redirected += 1;
      return { ...resolved, url: FORWARD, shortCircuit: true };
    }
    return resolved;
  },
});

const { runPublicSteps } = await import("./public-reads.ts");
const { column, coords, offer, pinOf, store } = await import("./columns.ts");
const { keys, refK, SCHEMA } = await import("./strict.ts");
const { during, Experiment, hexOf } = await import("../symbolic-experiment.ts");
const {
  a, A, A_SPEC, author, b, B, B_SPEC, clean, COVERAGE, header, HEADER_T, J, K, OBSERVATION, observation,
  pointer, POINTER_T, qHex, receipt, REF_KEY_T, refKey, response, row, sha, tg, unhex, wrap,
} = await import("../hand.ts");
hooks.deregister();

assert.equal(redirected, 1, "redirected position.ts -> identity.ts once");

const D_COORDS = coords("53", "01", "50");
const B_COORDS = coords("54", "01", "50");
const QD = qHex("53", "01", "50", null, "body", REF_KEY_T, refKey(a));
const QV = qHex("53", "01", "50", null, "pointers", REF_KEY_T, refKey(a));
const QA54 = qHex("54", "01", "50", null, "body", REF_KEY_T, refKey(a));
const QB53 = qHex("53", "01", "50", null, "body", REF_KEY_T, refKey(b));
const H_BODY = response(REF_KEY_T, HEADER_T, [row(refKey(a), header(a, A_SPEC))]);
const HB_BODY = response(REF_KEY_T, HEADER_T, [row(refKey(b), header(b, B_SPEC))]);
const E_BODY = response(REF_KEY_T, HEADER_T, []);
const PARTIAL = response(REF_KEY_T, POINTER_T, [row(refKey(b), pointer(null, 0, b, "x", tg.num(-3, 5)))]);
const C_REC = wrap(K, COVERAGE, receipt(QD, "02", sha(H_BODY)));
const O_OBS = wrap(J, OBSERVATION, observation(QD, K, "07", [sha(C_REC)]));
const U2 = wrap(K, COVERAGE, receipt(QV, "02", null));
const Y2 = wrap(J, OBSERVATION, observation(QV, K, "10", [sha(U2)]));
assert.deepEqual([unhex(PARTIAL).length, sha(PARTIAL)], [185, "8126dca48eed490ec0825aba68320f99c94e81aff1db6eeb7bcf2fc27182e7ff"]);

let tok = 0x7000;
const nextTok = () => (++tok).toString(16).padStart(4, "0");

function colOf(name: string, cs: ReturnType<typeof coords>, s: ReturnType<typeof store>, choice = 1) {
  return { ...column(name, cs, s, []), trust: { authority: Uint8Array.of(0x54), choice: Uint8Array.of(choice) } };
}
function offerCov(s: ReturnType<typeof store>, q: string, resp: string | null, cands: Uint8Array[]) {
  const z = wrap(K, COVERAGE, receipt(q, "02", resp === null ? null : sha(resp)));
  const o = wrap(J, OBSERVATION, observation(q, K, nextTok(), [sha(z)]));
  offer(s, q, { o, z, pin: sha(o) }, resp, cands);
  return { o, z };
}
function pairLabel(first: string, second: string) {
  const target = unhex(second);
  return (ref: Uint8Array) => (hexOf(ref) === first ? new Uint8Array(target) : ref);
}
function runWith(
  label: ((ref: Uint8Array) => Uint8Array) | null,
  cols: ReturnType<typeof colOf>[],
  steps: Parameters<typeof runPublicSteps>[2],
) {
  return during(new Experiment({ label }), () => runPublicSteps(null, cols, steps));
}

const ka = keys(SCHEMA.ref, [refK(a)]);
const kab = keys(SCHEMA.ref, [refK(a), refK(b)]);

// 1a. Probe V (encounters U2) followed by D with its pin removed and A supplied: identity-conflict; incomplete with real Refs.
{
  const make = () => {
    const s = store();
    s.pins.set(clean(QD), () => [pinOf(K, J, null)]);
    s.answers.set(clean(QD), () => ({ response: unhex(H_BODY), candidates: [A] }));
    offer(s, QV, { o: Y2, z: U2, pin: sha(Y2) }, null, []);
    return [colOf("L", D_COORDS, s)];
  };
  const steps = [
    { mode: "probe" as const, index: "pointers" as const, keyT: REF_KEY_T, keys: ka, slot: [0] },
    { mode: "read" as const, index: "body" as const, keyT: REF_KEY_T, keys: ka, slot: [0] },
  ];
  const sym = runWith(pairLabel(a, sha(U2)), make(), steps);
  assert.equal(sym.ok ? "ok" : sym.reason, "identity-conflict", "V then D pin removed");
  const real = runWith(null, make(), steps);
  assert.equal(real.ok ? "ok" : real.reason, "incomplete", "V then D pin removed real");
}

// 1b. Within one step, D's pin removed with A supplied beside a covered sibling column (encounters z2): identity-conflict in both slot orders.
for (const slot of [[0, 1], [1, 0]] as const) {
  const s0 = store();
  s0.pins.set(clean(QD), () => [pinOf(K, J, null)]);
  s0.answers.set(clean(QD), () => ({ response: unhex(H_BODY), candidates: [A] }));
  const s1 = store();
  const ev = offerCov(s1, QA54, E_BODY, []);
  const cols = [colOf("L", D_COORDS, s0, 1), colOf("R", B_COORDS, s1, 2)];
  const step = [{ mode: "read" as const, index: "body" as const, keyT: REF_KEY_T, keys: ka, slot: [...slot] }];
  const sym = runWith(pairLabel(a, sha(ev.z)), cols, step);
  assert.equal(sym.ok ? "ok" : sym.reason, "identity-conflict", `D pin removed beside covered sibling, slot=${slot.join(",")}`);
  const real = runWith(null, cols, step);
  assert.equal(real.ok ? "ok" : real.reason, "incomplete", `D pin removed real, slot=${slot.join(",")}`);
}

// 2. Within one demand: K's proof on C omitted; pin removed with A; pin removed with A and B (both orders).
{
  const s = store();
  offer(s, QD, { o: O_OBS, z: C_REC, pin: sha(O_OBS) }, H_BODY, [A], { o: [author(O_OBS)], z: [] });
  const step = [{ mode: "read" as const, index: "body" as const, keyT: REF_KEY_T, keys: ka, slot: [0] }];
  const sym = runWith(pairLabel(a, sha(C_REC)), [colOf("L", D_COORDS, s)], step);
  assert.equal(sym.ok ? "ok" : sym.reason, "identity-conflict", "K proof on C omitted");
  const real = runWith(null, [colOf("L", D_COORDS, s)], step);
  assert.equal(real.ok ? "ok" : real.reason, "incomplete", "K proof on C omitted real");
}
{
  const makeNoPin = (cands: Uint8Array[]) => {
    const s = store();
    s.pins.set(clean(QD), () => [pinOf(K, J, null)]);
    s.answers.set(clean(QD), () => ({ response: unhex(H_BODY), candidates: cands }));
    return [colOf("L", D_COORDS, s)];
  };
  const step = [{ mode: "read" as const, index: "body" as const, keyT: REF_KEY_T, keys: ka, slot: [0] }];
  const rA = runWith(pairLabel(a, sha(C_REC)), makeNoPin([A]), step);
  assert.equal(rA.ok ? "ok" : rA.reason, "incomplete", "no pin, C never reached");
  for (const cands of [[A, B], [B, A]]) {
    const r = runWith(pairLabel(a, b), makeNoPin(cands), step);
    assert.equal(r.ok ? "ok" : r.reason, "identity-conflict", "no pin, A and B");
    const real = runWith(null, makeNoPin(cands), step);
    assert.equal(real.ok ? "ok" : real.reason, "incomplete", "no pin, A and B real");
  }
}

// 3. Two strict demands in one step (body for a and b), A and B identified: conflict even with both responses or both pins missing, or unused B.
{
  const step = [{ mode: "read" as const, index: "body" as const, keyT: REF_KEY_T, keys: kab, slot: [0] }];
  const makeCol = (mode: "ok" | "no-resp" | "no-pin") => {
    const s = store();
    if (mode === "no-pin") {
      s.pins.set(clean(QD), () => [pinOf(K, J, null)]);
      s.answers.set(clean(QD), () => ({ response: unhex(H_BODY), candidates: [A] }));
      s.pins.set(clean(QB53), () => [pinOf(K, J, null)]);
      s.answers.set(clean(QB53), () => ({ response: unhex(HB_BODY), candidates: [B] }));
    } else if (mode === "no-resp") {
      offerCov(s, QD, H_BODY, [A]);
      s.answers.set(clean(QD), () => ({ response: null, candidates: [A] }));
      offerCov(s, QB53, HB_BODY, [B]);
      s.answers.set(clean(QB53), () => ({ response: null, candidates: [B] }));
    } else {
      offerCov(s, QD, H_BODY, [A]);
      offerCov(s, QB53, HB_BODY, [B]);
    }
    return [colOf("L", D_COORDS, s, 1)];
  };
  const okReal = runWith(null, makeCol("ok"), step);
  assert.ok(okReal.ok, "two strict demands pass with real Refs");
  for (const mode of ["ok", "no-resp", "no-pin"] as const) {
    const sym = runWith(pairLabel(a, b), makeCol(mode), step);
    assert.equal(sym.ok ? "ok" : sym.reason, "identity-conflict", `two strict demands (${mode})`);
  }
  const noPinReal = runWith(null, makeCol("no-pin"), step);
  assert.equal(noPinReal.ok ? "ok" : noPinReal.reason, "incomplete", "two strict demands no-pin real");

  // Covered empty response for absent x, with unused B still supplied beside A.
  const xRef = sha("00");
  const qx = qHex("53", "01", "50", null, "body", REF_KEY_T, refKey(xRef));
  const makeUnused = () => {
    const s = store();
    offerCov(s, QD, H_BODY, [A]);
    offerCov(s, qx, E_BODY, [B]);
    return [colOf("L", D_COORDS, s, 1)];
  };
  const kax = keys(SCHEMA.ref, [refK(a), refK(xRef)]);
  const stepX = [{ mode: "read" as const, index: "body" as const, keyT: REF_KEY_T, keys: kax, slot: [0] }];
  const unusedSym = runWith(pairLabel(a, b), makeUnused(), stepX);
  assert.equal(unusedSym.ok ? "ok" : unusedSym.reason, "identity-conflict", "unused B conflicts");
  const unusedReal = runWith(null, makeUnused(), stepX);
  assert.ok(unusedReal.ok, "unused B passes with real Refs");
}

process.stdout.write(`${JSON.stringify({ ok: true, checks: 16 })}\n`);
