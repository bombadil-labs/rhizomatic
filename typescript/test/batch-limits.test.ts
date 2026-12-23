import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Limits } from "../src/limits.ts";
import { reportsValue } from "../src/internal/probe.ts";
import { runProbe, runProgramContext } from "../src/internal/program.ts";
import { runReplay } from "../src/replay.ts";
import { ExecutionLimit } from "../src/limits.ts";
import { claimOfItems, itemsOf } from "./accord-fixture.ts";
import { calc } from "./calculation-fixture.ts";
import { allBodies, allResp, CENSUS, censusInputs, censusRun, holdAt, qAll, storesAt, unavailableAt, type CensusRun } from "./census-fixture.ts";
import { valueNodeCount } from "./helpers/values.ts";
import { INVENTORY, offline } from "./inventory-fixture.ts";
import { check } from "./listed-fixture.ts";
import { ask, itemsOf as decoded } from "./question-fixture.ts";
import { READY } from "./ready-fixture.ts";
import { answersOf, transport, verifyClaim } from "./reproduce-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { emptyContext, type RetainInputs } from "./retain-fixture.ts";
import { offer, stipulated, type Call } from "./rows-fixture.ts";
import { DETAIL_L, SURVEY, surveyInputs, surveyRun } from "./survey-fixture.ts";

const CENSUS_GRAPH = graphOf(CENSUS, []);
const SURVEY_GRAPH = graphOf(SURVEY, [CENSUS, READY]);
const kinds = (log: readonly unknown[], kind: string) => log.filter((c) => (c as Call).kind === kind).length;

function execute(i: RetainInputs, limits?: Limits) {
  const log: unknown[] = [];
  const r = runReplay(i.selection(), i.args(), i.answers, i.candidates ?? [], "replay", i.batch ?? false, null, i.table(log) as never, i.assignments ?? [],
    i.restrictions ?? [], () => true, emptyContext(), limits);
  return { r, log };
}
function repeat(claim: ReturnType<typeof claimOfItems>, i: RetainInputs, rev: string, limits?: Limits, answered: number[] = []) {
  const stores = storesAt(rev, unavailableAt(rev));
  const t = transport([stores.L, stores.R], ["L", "R"], claim.evaluation);
  const held = (p: number) => {
    answered.push(p);
    return t.held(p);
  };
  return verifyClaim(claim, i as never, { rosters: t.rosters, bodies: t.bodies, held, ...(limits === undefined ? {} : { limits }) });
}

const CENSUS_ITEMS = itemsOf(censusRun());
const SURVEY_ITEMS = itemsOf(surveyRun());
const DETAIL_L_ITEMS = itemsOf(surveyRun({ restrictions: [DETAIL_L] }));

describe("limits of Census (§54)", () => {
  test("execution: 17-node report Set and callbacks", () => {
    const { r, log } = execute(censusInputs());
    assert.ok(r.outcome.ok, refusal(r.outcome));
    assert.equal(valueNodeCount(reportsValue(runProbe(r.outcome.run, 0).reports)), 17);
    assert.deepEqual([kinds(log, "pins"), kinds(log, "answer")], [2, 2]);
  });

  test("empty keys make no callbacks", () => {
    const empty = execute(censusInputs({ singleton: false }));
    assert.ok(empty.r.outcome.ok);
    assert.equal(empty.log.length, 0);
  });

  test("calculation: default passes; lowered keyColumns, outputOctets and steps stop", () => {
    assert.ok(calc(CENSUS_ITEMS.basis, CENSUS_GRAPH).ok);
    for (const l of [{ keyColumns: 3 }, { outputOctets: 19 }, { steps: 5 }] as Limits[]) {
      assert.throws(() => calc(CENSUS_ITEMS.basis, CENSUS_GRAPH, l), ExecutionLimit, JSON.stringify(l));
    }
  });

  test("execution: lowered steps and keyColumns stop", () => {
    assert.throws(() => execute(censusInputs(), { steps: 5 }), ExecutionLimit);
    assert.throws(() => execute(censusInputs(), { keyColumns: 3 }), ExecutionLimit);
  });

  test("offline repetition: default passes; lowered keyColumns and outputOctets stop before delivery", () => {
    const claim = claimOfItems(CENSUS_ITEMS);
    const i = censusInputs();
    const fit = repeat(claim, i, "04");
    assert.equal(fit.r.ok, true);
    assert.deepEqual(answersOf(fit.log), [0, 1]);
    for (const l of [{ keyColumns: 3 }, { outputOctets: 191 }] as Limits[]) {
      const answered: number[] = [];
      assert.throws(() => repeat(claim, i, "04", l, answered), ExecutionLimit, JSON.stringify(l));
      assert.deepEqual(answered, [], JSON.stringify(l));
    }
  });
});

describe("limits of Survey (§55): one shared allowance across both calls", () => {
  test("execution: 12 pins and 10 answers", () => {
    const { r, log } = execute(surveyInputs());
    assert.ok(r.outcome.ok, refusal(r.outcome));
    assert.deepEqual([kinds(log, "pins"), kinds(log, "answer")], [12, 10]);
  });

  test("detail restricted to L fits on both paths", () => {
    assert.ok(execute(surveyInputs({ restrictions: [DETAIL_L] })).r.outcome.ok);
    assert.ok(calc(DETAIL_L_ITEMS.basis, SURVEY_GRAPH, {}).ok);
  });

  test("calculation: default passes; lowered keyColumns, outputOctets and steps stop", () => {
    assert.ok(calc(SURVEY_ITEMS.basis, SURVEY_GRAPH).ok);
    for (const l of [{ keyColumns: 21 }, { outputOctets: 829 }, { steps: 20 }] as Limits[]) {
      assert.throws(() => calc(SURVEY_ITEMS.basis, SURVEY_GRAPH, l), ExecutionLimit, JSON.stringify(l));
    }
  });

  test("execution: lowered steps and keyColumns stop", () => {
    assert.throws(() => execute(surveyInputs(), { steps: 20 }), ExecutionLimit);
    assert.throws(() => execute(surveyInputs(), { keyColumns: 21 }), ExecutionLimit);
  });

  test("offline repetition: default passes; lowered keyColumns and outputOctets stop", () => {
    const claim = claimOfItems(SURVEY_ITEMS);
    const i = surveyInputs();
    const fit = repeat(claim, i, "04");
    assert.equal(fit.r.ok, true);
    for (const l of [{ keyColumns: 21 }, { keyColumns: 3 }, { outputOctets: 1865 }] as Limits[]) {
      assert.throws(() => repeat(claim, i, "04", l), ExecutionLimit, JSON.stringify(l));
    }
  });
});

describe("the older context entry has no batch input", () => {
  test("runProgramContext refuses Census's batch root slot at slots[0] before any callback, even with every decision granted", () => {
    const i = censusInputs();
    const log: Call[] = [];
    const r = runProgramContext(CENSUS_GRAPH, i.args(), ["catalog", "reports"], null, i.table(log) as never, i.assignments ?? [], [], () => true);
    assert.equal(refusal(r as never), 'invalid-binding [["slots",0]]');
    assert.equal(log.length, 0);
  });
});

describe("a scan probe independent of the counters", () => {
  function iterations<T>(f: () => T): { value: T; count: number } {
    const protos = [Map.prototype, Set.prototype] as const;
    const saved: [object, string | symbol, PropertyDescriptor][] = [];
    let count = 0;
    for (const p of protos) {
      for (const k of ["entries", "values", "keys", "forEach", Symbol.iterator] as const) {
        const d = Object.getOwnPropertyDescriptor(p, k)!;
        saved.push([p, k, d]);
        const original = d.value as (...a: unknown[]) => unknown;
        Object.defineProperty(p, k, { ...d, value: function (this: unknown, ...a: unknown[]) { count += 1; return original.apply(this, a); } });
      }
    }
    try {
      return { value: f(), count };
    } finally {
      for (const [p, k, d] of saved) Object.defineProperty(p, k, d);
    }
  }
  test("probe-only Census: equal iterations whether each store holds its own bodies or all five", () => {
    const o: CensusRun = { answers: ["reports"], candidates: [] };
    const small = iterations(() => censusRun(o));
    const big = iterations(() => censusRun({ ...o, vary: (s) => {
      for (const comp of ["L", "R"] as const) {
        const h = holdAt("04")[comp];
        const all = { ...h, holds: ["f", "a", "g", "h", "j"] };
        offer(s[comp]!, qAll(h), stipulated(qAll(h), allResp(all)), allResp(all), allBodies(all));
      }
    } }));
    assert.ok(small.value.r.outcome.ok && big.value.r.outcome.ok);
    assert.equal(small.count, big.count);
  });
});

const ROUTES = ["entries", "keys", "values", "forEach", Symbol.iterator] as const;
type Path = "execution" | "listed" | "repetition";
interface Watched {
  readonly questions: Set<number>; readonly positions: Set<number>;
  readonly written: string[]; readonly lookups: string[];
}
const latin1 = (h: string) => Buffer.from(h, "hex").toString("latin1");
const INVENTORY_KEYS = Object.entries(INVENTORY).map(([name, h]) => [name, latin1(h)] as const);
function guardMaps<T>(f: () => T, path: (map: object, kind: string) => Path, repeated: (map: Map<unknown, unknown>, at: Path) => void = () => {}): { value: T; seen: Record<Path, Watched> } {
  const fresh = (): Watched => ({ questions: new Set(), positions: new Set(), written: [], lookups: [] });
  const seen: Record<Path, Watched> = { execution: fresh(), listed: fresh(), repetition: fresh() };
  const watched = new WeakMap<object, string>();
  const proto = Map.prototype;
  const { set, get } = proto;
  const saved = ROUTES.map((k) => [k, Object.getOwnPropertyDescriptor(proto, k)!] as const);
  const inventory = (key: unknown) => (typeof key === "string" ? INVENTORY_KEYS.find(([, k]) => k === key)?.[0] : undefined);
  const shown = new Set<Path>();
  try {
    proto.set = function (key: unknown, value: unknown) {
      if (typeof value === "number" && key && typeof key === "object" &&
          "mode" in key && key.mode === "strict" && "request" in key && "coverage" in key && "response" in key) {
        watched.set(this, "strict positions");
        seen[path(this, "strict positions")].positions.add(value);
      }
      if (typeof key === "number" && value && typeof value === "object" &&
          "sample" in value && "next" in value && "end" in value && "entry" in value && typeof value.entry === "number") {
        watched.set(this, "question index");
        if (value.entry >= 0) seen[path(this, "question index")].questions.add(value.entry);
      }
      const name = inventory(key);
      if (name !== undefined) {
        watched.set(this, "inventories");
        seen[path(this, "inventories")].written.push(name);
      }
      return set.call(this, key, value);
    };
    proto.get = function (key: unknown) {
      const name = inventory(key);
      if (name !== undefined) {
        const at = path(this, "inventories");
        seen[at].lookups.push(name);
        if (!shown.has(at) && this.has(key)) {
          shown.add(at);
          repeated(this, at);
        }
      }
      return get.call(this, key);
    };
    for (const [k, d] of saved) {
      Object.defineProperty(proto, k, { ...d, value: function (this: object, ...args: unknown[]) {
        const name = watched.get(this);
        if (name) assert.fail("scan of " + name);
        return Reflect.apply(d.value, this, args);
      } });
    }
    return { value: f(), seen };
  } finally {
    proto.set = set;
    proto.get = get;
    for (const [k, d] of saved) Object.defineProperty(proto, k, d);
  }
}
const UNSEEN: Watched = { questions: new Set(), positions: new Set(), written: [], lookups: [] };
const RAN: Watched = {
  questions: new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]), positions: new Set([0, 1, 2, 3, 4, 5, 8, 9, 10, 11]),
  written: ["L", "R"], lookups: ["L", "R", "L", "R", "L", "R", "L", "R", "L", "R", "L", "R"],
};
const LISTED: Watched = { ...UNSEEN, written: ["L", "R"], lookups: ["L", "L", "L", "L", "L", "L", "R", "R", "R", "R", "R", "R"] };

describe("Survey uses direct lookups in the question index, the strict position map and the inventories", () => {
  const claim = claimOfItems(SURVEY_ITEMS);
  const recipient = { ...surveyInputs(), level: "replay" as const };
  const execution = (repeated?: Parameters<typeof guardMaps>[2]) => guardMaps(() => surveyRun().r.outcome.ok, () => "execution", repeated);
  const listed = (repeated?: Parameters<typeof guardMaps>[2]) => {
    const a = ask(decoded(claim), recipient);
    assert.ok(a.r.ok);
    const d = a.r.description;
    const stores = storesAt("04", unavailableAt("04"));
    const t = transport([stores.L, stores.R], ["L", "R"], claim.evaluation);
    return guardMaps(() => check(d, t.rosters, { get: t.bodies }).r.ok, () => "listed", repeated);
  };
  const verification = (repeated?: Parameters<typeof guardMaps>[2]) => {
    let first: object | undefined;
    return guardMaps(() => offline(claim, recipient).r.ok, (map, kind) => {
      if (kind !== "inventories") return "repetition";
      if (first === undefined) first = map;
      return map === first ? "listed" : "repetition";
    }, repeated);
  };

  test("execution arms the guard on all three maps and never walks them", () => {
    assert.deepEqual(execution(), { value: true, seen: { execution: RAN, listed: UNSEEN, repetition: UNSEEN } });
  });
  test("the listed check alone arms it on the inventories and never walks them", () => {
    assert.deepEqual(listed(), { value: true, seen: { execution: UNSEEN, listed: LISTED, repetition: UNSEEN } });
  });
  test("repetition arms it again on all three maps after the listed check", () => {
    assert.deepEqual(verification(), { value: true, seen: { execution: UNSEEN, listed: LISTED, repetition: RAN } });
  });

  const WALKS: Record<string, (m: Map<unknown, unknown>) => unknown> = {
    entries: (m) => m.entries(), keys: (m) => m.keys(), values: (m) => m.values(), forEach: (m) => m.forEach(() => {}),
    iterator: (m) => m[Symbol.iterator](), "for of": (m) => { for (const x of m) return x; return null; }, spread: (m) => [...m], from: (m) => Array.from(m),
    copy: (m) => new Map(m),
  };
  test("every walk of the inventory map on every path trips the guard", () => {
    const native = [...ROUTES, "set" as const, "get" as const].map((k) => Object.getOwnPropertyDescriptor(Map.prototype, k)!.value as unknown);
    const paths = { execution: ["execution", execution], listed: ["listed", listed], repetition: ["repetition", verification] } as const;
    for (const [want, run] of Object.values(paths)) {
      const tripped: string[] = [];
      run((m, at) => {
        if (at !== want) return;
        for (const [name, walk] of Object.entries(WALKS)) {
          assert.throws(() => walk(m), { message: "scan of inventories" }, `${name} on ${at}`);
          tripped.push(name);
        }
      });
      assert.deepEqual(tripped, Object.keys(WALKS), want);
      assert.throws(() => run((m, at) => { if (at === want) m.keys(); }), { message: "scan of inventories" }, want);
      assert.deepEqual([...ROUTES, "set" as const, "get" as const].map((k) => Object.getOwnPropertyDescriptor(Map.prototype, k)!.value as unknown), native);
    }
  });
});
