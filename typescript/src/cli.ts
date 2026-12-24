#!/usr/bin/env node
// Command-line entry for the local alg 2 store and offline file exchange.

import { createPrivateKey, createPublicKey, randomBytes, sign as edSign } from "node:crypto";
import { chmodSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { encodeAssertion, GENERATION, PROFILE, signAssertion, type AssertionBody, type Pointer, type Target } from "./assertion.ts";
import { decodeEvidence, encodeRequest, inspectRequest, makeRequest, type Request, type RosterEntry } from "./coverage.ts";
import { exportReplay, inspectFile } from "./file.ts";
import { checkProgram, graphProgram, identityArgument, identityArguments, invocationAt, invocationBatch, invocationCandidates, invocationComponent, invocationComponents, invocationLevel, invocationOutputs, invocationPin, invocationPublication, invocationPublications, invocationRestriction, invocationRestrictions, invocationSlots, programImport, programInstruction, programInterface, programOutput, runCalls, selectionGraph, selectPublications, type Assignment, type Clock, type ContextColumn, type OperandLink, type ProgramPlan, type PublicationChoice, type Restriction, type Retained, type RootColumn } from "./program.ts";
import { basisDigest, basisRequest, calculateBasis, checkBasisInputs, evaluationContext, evaluationRequest, evaluationRequests, evaluationRevision, evaluationRevisions, inputsInstance, projectBasis, replayItemDigest, replayRecordReplay, runBasis, runReplay, verifyReplay } from "./replay.ts";
import { compareSupport, encodeObservation, observationField, observationFields, resultDigest, resultField, resultFields, SUPPORT_CHANGES, supportDigest, supportOutcome, verifySupport, type PortableResult, type SupportSideInput } from "./result.ts";
import { localStore, storeColumn, type ContainerId, type CoverageSigner, type KeySigner } from "./store.ts";
import { inspectValue, makeValue, type Value, type ValueInput, type ValueType } from "./value.ts";
import { extractChanges, fieldOf, heldAt, hexOf, indexDeliveries, interruption, made, resolveReplayItems, Results, rowRefs, sameBytes, sha256, short } from "./cli/offline.ts";

// --- Validation, keys, config & JSON codecs ---

class CliError extends Error { readonly code: 1 | 2; constructor(m: string, code: 1 | 2 = 1) { super(m); this.code = code; } }
function fail(message: string, code: 1 | 2 = 1): never { throw new CliError(message, code); }
const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s);
const PKCS8_PREFIX = Uint8Array.from(Buffer.from("302e020100300506032b657004220420", "hex"));
const msg = (e: unknown): string => e instanceof Error ? e.message : String(e);

function edSigner(seed: Uint8Array): KeySigner & { readonly seed: Uint8Array } {
  const der = new Uint8Array(PKCS8_PREFIX.length + 32);
  der.set(PKCS8_PREFIX); der.set(seed, PKCS8_PREFIX.length);
  const sk = createPrivateKey({ key: Buffer.from(der), format: "der", type: "pkcs8" });
  der.fill(0);
  return { seed: new Uint8Array(seed), key: new Uint8Array(createPublicKey(sk).export({ format: "der", type: "spki" }).subarray(12)), sign: (m) => new Uint8Array(edSign(null, m, sk)) };
}
function parseHex(raw: unknown, what: string, exactOctets?: number): Uint8Array {
  if (typeof raw !== "string" || raw.length === 0 || raw.length % 2 !== 0 || !/^[0-9a-f]+$/.test(raw)) fail(`${what} must be nonempty lowercase hex`);
  const b = new Uint8Array(Buffer.from(raw, "hex"));
  if (exactOctets !== undefined && b.length !== exactOctets) fail(`${what} must be ${exactOctets} octets`);
  return b;
}
function parseBigInt(raw: unknown, what: string): bigint {
  if (typeof raw === "number" && Number.isSafeInteger(raw)) return BigInt(raw);
  if (typeof raw === "string" && /^-?[0-9]+$/.test(raw)) return BigInt(raw);
  fail(`${what} must be an integer or decimal integer string`);
}
function reqStr(raw: unknown, what: string, allowEmpty = false): string {
  if (typeof raw !== "string" || (!allowEmpty && raw.length === 0)) fail(`${what} must be a ${allowEmpty ? "" : "nonempty "}string`);
  return raw;
}
function asObj(raw: unknown, what: string, allowed?: readonly string[]): Record<string, unknown> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) fail(`${what} must be a JSON object`);
  const o = raw as Record<string, unknown>;
  if (allowed !== undefined) for (const k of Object.keys(o)) if (!allowed.includes(k)) fail(`unknown field "${k}" in ${what}`);
  return o;
}
function readJson(filePath: string, what: string): unknown {
  let text: string;
  try { text = readFileSync(filePath, "utf8"); } catch (e) { fail(`cannot read ${what} (${filePath}): ${msg(e)}`); }
  try { return JSON.parse(text); } catch (e) { fail(`invalid JSON in ${what} (${filePath}): ${msg(e)}`); }
}
function readBin(filePath: string, what: string): Uint8Array {
  try { return new Uint8Array(readFileSync(filePath)); } catch (e) { fail(`cannot read ${what} (${filePath}): ${msg(e)}`); }
}

type Role = "author" | "issuer" | "observer";
type KeyBundle = Record<Role, KeySigner & { readonly seed: Uint8Array }>;
interface Config {
  readonly store: string | null; readonly keys: string | null; readonly containers: ReadonlyMap<string, ContainerId>;
  readonly trust: { readonly authority: Uint8Array; readonly choice: Uint8Array; readonly accepted: readonly { readonly issuer: Uint8Array; readonly observer: Uint8Array }[] };
}

function loadKeys(filePath: string): KeyBundle {
  let mode: number;
  try { mode = statSync(filePath).mode & 0o777; } catch (e) { fail(`cannot stat key file (${filePath}): ${msg(e)}`); }
  if (mode !== 0o600) fail(`key file (${filePath}) has mode ${mode.toString(8).padStart(4, "0")}; expected 0600`);
  const obj = asObj(readJson(filePath, "key file"), "key file", ["rehearsal", "author", "issuer", "observer"]);
  const load = (role: Role) => {
    const e = asObj(obj[role], `key file "${role}"`, ["seed", "public"]), s = edSigner(parseHex(e.seed, `key file ${role}.seed`, 32));
    if (e.public !== undefined && !sameBytes(s.key, parseHex(e.public, `key file ${role}.public`, 32))) fail(`key file ${role}.public mismatches seed`);
    return s;
  };
  return { author: load("author"), issuer: load("issuer"), observer: load("observer") };
}
function loadConfig(configPath: string | undefined, need: { store?: boolean; keys?: boolean }): Config {
  const abs = resolve(configPath ?? fail("missing required --config <file>", 2)), base = dirname(abs);
  const obj = asObj(readJson(abs, "config"), "config", ["store", "keys", "containers", "trust"]);
  const t = asObj(obj.trust, "config.trust", ["authority", "choice", "accepted"]);
  const authority = utf8(reqStr(t.authority, "config.trust.authority")), choice = parseHex(t.choice, "config.trust.choice");
  if (!Array.isArray(t.accepted) || t.accepted.length === 0) fail("config.trust.accepted must name at least one accepted coverage authority");
  const accepted = t.accepted.map((a, i) => {
    const ao = asObj(a, `config.trust.accepted[${i}]`, ["issuer", "observer"]);
    return { issuer: parseHex(ao.issuer, `accepted[${i}].issuer`, 32), observer: parseHex(ao.observer, `accepted[${i}].observer`, 32) };
  });
  const containers = new Map<string, ContainerId>(obj.containers === undefined ? [] : Object.entries(asObj(obj.containers, "config.containers")).map(([name, raw]) => {
    const co = asObj(raw, `config.containers.${name}`, ["source", "boundary"]);
    return [name, { source: utf8(reqStr(co.source, `containers.${name}.source`)), boundary: parseHex(co.boundary, `containers.${name}.boundary`) }] as const;
  }));
  const optPath = (v: unknown, f: string, req?: boolean) => v === undefined ? (req ? fail(`config.${f} is required`) : null) : resolve(base, reqStr(v, `config.${f}`));
  return { store: optPath(obj.store, "store", need.store), keys: optPath(obj.keys, "keys", need.keys), containers, trust: { authority, choice, accepted } };
}
const requireContainer = (cfg: Config, name: string): ContainerId =>
  cfg.containers.get(name) ?? fail(`unknown container "${name}" (configured: ${[...cfg.containers.keys()].join(", ") || "none"})`);

const TARGET_FIELDS: Readonly<Record<string, readonly string[]>> = {
  bool: ["kind", "value"], number: ["kind", "numerator", "denominator"], text: ["kind", "value"],
  bytes: ["kind", "media", "contents"], time: ["kind", "microseconds"], entity: ["kind", "name"],
  ref: ["kind", "address"], key: ["kind", "key"], external: ["kind", "scheme", "locator", "version"],
  occurrence: ["kind", "address", "position"],
};

function parseTarget(raw: unknown, what: string): Target {
  const o = asObj(raw, what), allowed = typeof o.kind === "string" ? TARGET_FIELDS[o.kind] : undefined;
  if (allowed === undefined) fail(`unknown target kind ${JSON.stringify(o.kind)} in ${what}`);
  asObj(o, what, allowed);
  switch (o.kind as Target["kind"]) {
    case "bool": if (typeof o.value !== "boolean") fail(`${what}.value must be boolean`); return { kind: "bool", value: o.value };
    case "number": return { kind: "number", numerator: parseBigInt(o.numerator, `${what}.numerator`), denominator: o.denominator === undefined ? 1n : parseBigInt(o.denominator, `${what}.denominator`) };
    case "text": return { kind: "text", value: reqStr(o.value, `${what}.value`, true) };
    case "bytes": return { kind: "bytes", media: reqStr(o.media, `${what}.media`), contents: o.contents === "" ? new Uint8Array(0) : parseHex(o.contents, `${what}.contents`) };
    case "time": return { kind: "time", microseconds: parseBigInt(o.microseconds, `${what}.microseconds`) };
    case "entity": return { kind: "entity", name: parseHex(o.name, `${what}.name`) };
    case "ref": return { kind: "ref", address: parseHex(o.address, `${what}.address`, 32) };
    case "key": return { kind: "key", key: parseHex(o.key, `${what}.key`, 32) };
    case "external": return { kind: "external", scheme: reqStr(o.scheme, `${what}.scheme`, true), locator: reqStr(o.locator, `${what}.locator`, true), version: reqStr(o.version, `${what}.version`, true) };
    case "occurrence": return { kind: "occurrence", address: parseHex(o.address, `${what}.address`, 32), position: parseBigInt(o.position, `${what}.position`) };
  }
}

function parseValueInput(raw: unknown, ty: ValueType, what: string): ValueInput {
  if (ty.kind === "target") return parseTarget(raw, what);
  if (ty.kind === "option") {
    if (raw === null) return { kind: "none" };
    const o = asObj(raw, what);
    if (o.kind === "none") { asObj(o, what, ["kind"]); return { kind: "none" }; }
    if (o.kind === "some") { asObj(o, what, ["kind", "value"]); return { kind: "some", value: parseValueInput(o.value, ty.of, `${what}.value`) }; }
    fail(`${what} option must be null, {"kind":"none"} or {"kind":"some","value":...}`);
  }
  if (ty.kind === "list" || ty.kind === "set") return Array.isArray(raw) ? raw.map((x, i) => parseValueInput(x, ty.of, `${what}[${i}]`)) : fail(`${what} must be a JSON array`);
  if (ty.kind === "tuple") return Array.isArray(raw) && raw.length === ty.items.length ? ty.items.map((t, i) => parseValueInput(raw[i], t, `${what}[${i}]`)) : fail(`${what} must be an array of length ${ty.items.length}`);
  if (ty.kind === "record") {
    const o = asObj(raw, what, ty.fields.map(([n]) => n));
    return ty.fields.map(([n, t]) => n in o ? [n, parseValueInput(o[n], t, `${what}.${n}`)] as const : fail(`missing field "${n}" in ${what}`));
  }
  const wrap = typeof raw === "object" && raw !== null && "kind" in raw ? raw
    : ty.kind === "bool" || ty.kind === "text" ? { kind: ty.kind, value: raw } : ty.kind === "ref" ? { kind: "ref", address: raw }
    : ty.kind === "key" ? { kind: "key", key: raw } : ty.kind === "entity" ? { kind: "entity", name: raw }
    : ty.kind === "time" ? { kind: "time", microseconds: raw } : ty.kind === "number" ? { kind: "number", numerator: raw, denominator: 1 } : raw;
  const target = parseTarget(wrap, what);
  return target.kind === ty.kind ? target : fail(`${what} expected kind "${ty.kind}", got "${target.kind}"`);
}

function valueToJson(v: Value | ValueInput): unknown {
  const x = typeof v === "object" && v !== null && !Array.isArray(v) && !("kind" in v) ? inspectValue(v as Value).value : v as ValueInput;
  if (Array.isArray(x)) {
    return x.length > 0 && Array.isArray(x[0]) && x[0].length === 2 && typeof x[0][0] === "string"
      ? Object.fromEntries((x as readonly (readonly [string, ValueInput])[]).map(([k, val]) => [k, valueToJson(val)]))
      : x.map((item) => valueToJson(item as ValueInput));
  }
  const o = x as { kind: string } & Record<string, unknown>;
  switch (o.kind) {
    case "none": return null;
    case "some": return valueToJson(o.value as ValueInput);
    case "bool": case "text": return o.value;
    case "number": { const n = o.numerator as bigint, d = o.denominator as bigint; return d === 1n ? (n >= -9007199254740991n && n <= 9007199254740991n ? Number(n) : n.toString()) : `${n}/${d}`; }
    case "time": return (o.microseconds as bigint).toString();
    case "ref": case "key": case "entity": return hexOf((o.address ?? o.key ?? o.name) as Uint8Array);
    case "bytes": return { media: o.media, contents: hexOf(o.contents as Uint8Array) };
    case "external": return { scheme: o.scheme, locator: o.locator, version: o.version };
    case "occurrence": return { address: hexOf(o.address as Uint8Array), position: Number(o.position) };
    default: return o;
  }
}

// --- Commands ---

function cmdKeys(opts: Map<string, string[]>): unknown {
  const abs = resolve(opts.get("--out")?.[0] ?? fail("missing required --out <file>", 2));
  const mk = () => { const s = edSigner(new Uint8Array(randomBytes(32))); return { seed: hexOf(s.seed), public: hexOf(s.key) }; };
  const payload = { rehearsal: true, author: mk(), issuer: mk(), observer: mk() };
  writeFileSync(abs, `${JSON.stringify(payload, null, 2)}\n`, { mode: 0o600 });
  chmodSync(abs, 0o600);
  process.stderr.write(`Rehearsal keys written to ${abs} (mode 0600). Keep outside the store.\n`);
  return { file: abs, rehearsal: true, publicKeys: { author: payload.author.public, issuer: payload.issuer.public, observer: payload.observer.public } };
}
function cmdImport(opts: Map<string, string[]>): unknown {
  const containerName = opts.get("--container")?.[0] ?? fail("missing required --container <name>", 2);
  const draftPath = opts.get("--draft")?.[0], filePath = opts.get("--file")?.[0];
  if ((draftPath === undefined) === (filePath === undefined)) fail("provide exactly one of --draft <json> or --file <cbor>", 2);
  const cfg = loadConfig(opts.get("--config")?.[0], { store: true, keys: draftPath !== undefined });
  const container = requireContainer(cfg, containerName), items: Uint8Array[] = [], refs: string[] = [];
  if (draftPath !== undefined) {
    const keys = loadKeys(cfg.keys!), raw = readJson(resolve(draftPath), "draft");
    if (!Array.isArray(raw) || raw.length === 0) fail("draft must be a nonempty JSON array of assertions");
    const roleKey = (r: unknown, w: string) => r === "author" || r === "issuer" || r === "observer" ? keys[r] : fail(`${w} must be "author", "issuer" or "observer"`);
    for (let i = 0; i < raw.length; i += 1) {
      const what = `draft[${i}]`, d = asObj(raw[i], what, ["author", "authored", "lower", "upper", "pointers", "sign", "signer", "cosigners"]);
      if (d.author === undefined) fail(`missing "author" in ${what}`);
      const author = d.author === "author" || d.author === "issuer" || d.author === "observer" ? keys[d.author].key : parseHex(d.author, `${what}.author`, 32);
      const optT = (v: unknown, f: string) => v == null ? null : parseBigInt(v, `${what}.${f}`);
      if (!Array.isArray(d.pointers)) fail(`${what}.pointers must be an array`);
      const pointers: Pointer[] = d.pointers.map((p, j) => {
        const pw = `${what}.pointers[${j}]`, po = asObj(p, pw, ["role", "target", "context"]);
        if (po.target === undefined) fail(`missing "target" in ${pw}`);
        if (po.context != null && typeof po.context !== "string") fail(`${pw}.context must be string or null`);
        return { role: reqStr(po.role, `${pw}.role`), target: parseTarget(po.target, `${pw}.target`), context: (po.context as string | null | undefined) ?? null };
      });
      const enc = encodeAssertion({ generation: GENERATION, profile: PROFILE, author, authored: optT(d.authored, "authored"), lower: optT(d.lower, "lower"), upper: optT(d.upper, "upper"), pointers } satisfies AssertionBody);
      if (!enc.ok) fail(`${what} failed encoding (${enc.reason})`);
      items.push(enc.bytes); refs.push(hexOf(enc.ref));
      const addSig = (mode: "author" | "co-sign", seed: Uint8Array) => { const s = signAssertion(enc.bytes, mode, seed); if (!s.ok) fail(`${what} failed ${mode} signing (${s.reason})`); items.push(s.proof); };
      const mode = d.sign ?? "author";
      if (mode === "author") { const s = [keys.author, keys.issuer, keys.observer].find((k) => sameBytes(k.key, author)) ?? fail(`${what}: no key in ${cfg.keys} matches author ${hexOf(author)}`); addSig("author", s.seed); }
      else if (mode === "co-sign") addSig("co-sign", roleKey(d.signer, `${what}.signer`).seed);
      else if (mode !== "none") fail(`${what}.sign must be "author", "co-sign" or "none"`);
      if (d.cosigners !== undefined) { if (!Array.isArray(d.cosigners)) fail(`${what}.cosigners must be an array`); for (const r of d.cosigners) addSig("co-sign", roleKey(r, `${what}.cosigners`).seed); }
    }
  } else {
    const inspected = inspectFile(readBin(resolve(filePath!), "import file"));
    if (!inspected.ok) fail(`invalid chapter 16 file (${filePath}): ${inspected.reason}`);
    for (const m of inspected.members) {
      if (m.outcome.kind === "refused") fail(`member ${m.position} in ${filePath} refused: ${m.outcome.reason}`);
      if (m.outcome.kind !== "body" && m.outcome.kind !== "proof") fail(`member ${m.position} in ${filePath} has unsupported kind "${m.outcome.kind}"`);
      items.push(m.bytes); if (m.outcome.kind === "body") refs.push(hexOf(m.outcome.ref));
    }
  }
  const store = localStore(cfg.store!);
  try {
    const res = store.importItems(container, items);
    if (!res.ok) fail(`import refused (${res.reason}${res.member === null ? "" : ` at member ${res.member}`})`);
    const revHex = hexOf(res.revision);
    process.stderr.write(`${containerName}: rev ${res.rev} (${short(revHex)}), created=${res.created}, +${res.bodiesAdded} bodies, +${res.proofsAdded} proofs\n`);
    return { container: containerName, rev: res.rev, revision: revHex, created: res.created, bodiesAdded: res.bodiesAdded, proofsAdded: res.proofsAdded, refs };
  } finally { store.close(); }
}

function cmdRun(opts: Map<string, string[]>): unknown {
  const progPath = opts.get("--program")?.[0] ?? fail("missing required --program <cbor>", 2);
  const inputPath = opts.get("--input")?.[0] ?? fail("missing required --input <json>", 2);
  const exportPath = opts.get("--export")?.[0];
  const level = (opts.get("--level")?.[0] ?? (exportPath !== undefined ? "replay" : "answer")) as "answer" | "candidates" | "basis" | "replay";
  if (!["answer", "candidates", "basis", "replay"].includes(level)) fail(`invalid --level ${JSON.stringify(level)}`, 2);
  if (exportPath !== undefined && level !== "replay") fail("--export requires --level replay", 2);
  const cfg = loadConfig(opts.get("--config")?.[0], { store: true, keys: true }), keys = loadKeys(cfg.keys!);
  const progBytes = readBin(resolve(progPath), "program"), checked = checkProgram(progBytes);
  if (!checked.ok) fail(`program (${progPath}) failed checkProgram: ${checked.reason}`);
  const rootPin = sha256(progBytes), iface = programInterface(checked.plan), inputAbs = resolve(inputPath);
  const inputObj = asObj(readJson(inputAbs, "run input"), "run input", ["arguments", "slots", "answers", "candidates", "batch", "at", "context", "imports", "revisions"]);
  const extra = new Map<string, Uint8Array>([[hexOf(rootPin), progBytes]]);
  for (const p of [...(Array.isArray(inputObj.imports) ? inputObj.imports.map((x) => resolve(dirname(inputAbs), String(x))) : []), ...(opts.get("--import") ?? []).map((x) => resolve(x))]) {
    const b = readBin(p, "imported program"), c = checkProgram(b);
    if (!c.ok) fail(`imported program (${p}) failed checkProgram: ${c.reason}`);
    extra.set(hexOf(sha256(b)), b);
  }
  const sel = selectPublications(rootPin, (pin) => { const b = extra.get(hexOf(pin)); return b === undefined ? [] : [b]; }, []);
  if (!sel.ok) fail(`program closure refused: ${sel.reason}`);
  const argsObj = inputObj.arguments === undefined ? {} : asObj(inputObj.arguments, "run input.arguments", iface.parameters.map((p) => p.name));
  const args: [string, Value][] = iface.parameters.map((p) => {
    if (!(p.name in argsObj)) fail(`missing program argument "${p.name}" in run input.arguments`);
    const v = makeValue(p.type, parseValueInput(argsObj[p.name], p.type, `arguments.${p.name}`));
    return v.ok ? [p.name, v.value] : fail(`invalid value for argument "${p.name}" (${v.reason})`);
  });
  const strList = (v: unknown, f: string, def: string[]) => v === undefined ? def : (Array.isArray(v) && v.every((s) => typeof s === "string") ? v : fail(`run input.${f} must be a string array`));
  const answers = strList(inputObj.answers, "answers", iface.outputs.map((o) => o.name)), candidates = strList(inputObj.candidates, "candidates", []);
  const batch = Boolean(inputObj.batch), clock: Clock = inputObj.at == null ? null : parseBigInt(inputObj.at, "run input.at");
  const context = inputObj.context == null ? made({ kind: "record", fields: [] }, [])
    : made({ kind: "record", fields: [["terms", { kind: "bytes" }]] }, [["terms", { kind: "bytes", media: "text/plain", contents: utf8(reqStr(inputObj.context, "run input.context", true)) }]]);
  const revOverrides = new Map<string, Uint8Array>();
  if (inputObj.revisions !== undefined) for (const [k, v] of Object.entries(asObj(inputObj.revisions, "run input.revisions"))) { requireContainer(cfg, k); revOverrides.set(k, parseHex(v, `revisions.${k}`)); }
  for (const spec of opts.get("--rev") ?? []) {
    const eq = spec.indexOf("=");
    if (eq <= 0 || eq === spec.length - 1) fail(`invalid --rev ${JSON.stringify(spec)} (expected <container>=<hex>)`, 2);
    const name = spec.slice(0, eq); requireContainer(cfg, name); revOverrides.set(name, parseHex(spec.slice(eq + 1), `--rev ${name}`));
  }
  const slotsObj = inputObj.slots === undefined ? {} : asObj(inputObj.slots, "run input.slots"), colIndex = new Map<string, number>(), colNames: string[] = [];
  const assignments: Assignment[] = iface.slots.map((s) => {
    const list = slotsObj[s.name];
    if (!Array.isArray(list) || list.length === 0 || !list.every((x) => typeof x === "string")) fail(`missing or empty container list for slot "${s.name}" in run input.slots`);
    return [s.name, list.map((name) => { requireContainer(cfg, name); return colIndex.get(name) ?? (colIndex.set(name, colNames.length), colNames.push(name) - 1); })];
  });
  const store = localStore(cfg.store!);
  try {
    const signer: CoverageSigner = { issuer: keys.issuer, observer: keys.observer }, revisions: Record<string, string> = {}, lacked: string[] = [];
    const probeKey = made({ kind: "record", fields: [["ref", { kind: "ref" }]] }, [["ref", { kind: "ref", address: new Uint8Array(32) }]]);
    const table: (RootColumn & ContextColumn)[] = colNames.map((name) => {
      const cid = requireContainer(cfg, name);
      let rev = revOverrides.get(name);
      if (rev !== undefined) {
        const q = makeRequest({ generation: GENERATION, profile: PROFILE, source: cid.source, revision: rev, boundary: cid.boundary, cutoffs: [], at: null, index: "body", key: probeKey });
        if (!q.ok || store.query([q.request])[0]?.kind === "missing") fail(`revision ${hexOf(rev)} is not committed in container "${name}"`);
      } else { const h = store.head(cid) ?? fail(`container "${name}" has no committed revision`); rev = h.revision; }
      revisions[name] = hexOf(rev);
      const col = storeColumn(store, { name, source: cid.source, revision: rev, boundary: cid.boundary, trust: cfg.trust }, signer);
      const track = (q: Request) => { const f = inspectRequest(q); lacked.push(`${name}.${f.index}(${JSON.stringify(valueToJson(f.key))})`); };
      return { ...col, pins: (q) => { const o = col.pins(q); if (o.every((r) => r.pin === null)) track(q); return o; }, answer: (q) => { const o = col.answer!(q); if (o.response === null) track(q); return o; } };
    });
    const obsJson = (obs: Parameters<typeof observationFields>[0], kind: "answer" | "candidates") =>
      Object.fromEntries(Array.from({ length: observationFields(obs, kind) }, (_, i) => { const f = observationField(obs, kind, i); return [f.label, valueToJson(f.value)]; }));
    function refuseRun(reason: string, site: readonly (readonly [string, number])[]): never {
      fail(`run refused (${reason} at ${site.map(([s, i]) => `${s}[${i}]`).join("/") || "root"})${lacked.length === 0 ? "" : `; lacked evidence for ${lacked.join(", ")}`}`);
    }
    let digestHex: string, obs: Parameters<typeof observationFields>[0], exportedInfo: { file: string; digest: string; octets: number } | undefined;
    if (level === "replay") {
      const r = runReplay(sel.selection, args, answers, candidates, "replay", batch, clock, table, assignments, [], () => true, context);
      if (!r.outcome.ok || r.record === null) refuseRun(r.outcome.ok ? "incomplete" : r.outcome.reason, r.outcome.ok ? [] : r.outcome.site);
      obs = r.outcome.observation; digestHex = hexOf(replayItemDigest(replayRecordReplay(r.record)));
      if (exportPath !== undefined) {
        const exp = exportReplay(r.record, () => true);
        if (!exp.ok) fail(`exportReplay refused (${exp.reason})`);
        const abs = resolve(exportPath); writeFileSync(abs, exp.bytes);
        exportedInfo = { file: abs, digest: hexOf(exp.digest), octets: exp.bytes.length };
      }
    } else if (level === "basis") {
      const r = runBasis(sel.selection, args, answers, candidates, "basis", batch, clock, table, assignments, [], () => true);
      if (!r.outcome.ok || r.basis === null) refuseRun(r.outcome.ok ? "incomplete" : r.outcome.reason, r.outcome.ok ? [] : r.outcome.site);
      obs = r.outcome.observation; digestHex = hexOf(basisDigest(r.basis));
    } else {
      const r = runCalls(sel.selection, args, answers, candidates, level, batch, clock, table, assignments, [], () => true);
      if (!r.outcome.ok) refuseRun(r.outcome.reason, r.outcome.site);
      obs = r.outcome.observation; digestHex = hexOf(resultDigest(encodeObservation(obs)));
    }
    const answerObj = obsJson(obs, "answer"), candObj = level === "answer" ? undefined : obsJson(obs, "candidates");
    process.stderr.write(`run ${level}: pin ${short(rootPin)}, revisions ${Object.entries(revisions).map(([k, v]) => `${k}=${short(v)}`).join(", ")}, digest ${short(digestHex)}${exportedInfo ? ` (exported ${exportedInfo.octets} octets)` : ""}\n`);
    return { level, programPin: hexOf(rootPin), revisions, digest: digestHex, result: candObj === undefined ? { answer: answerObj } : { answer: answerObj, candidates: candObj }, ...(exportedInfo === undefined ? {} : { export: exportedInfo }) };
  } finally { store.close(); }
}

function loadExport(filePath: string, expectedReplay?: Uint8Array) {
  const idx = indexDeliveries([readBin(resolve(filePath), "export file")]);
  if (!idx.ok) fail(`export file (${filePath}) is not a valid chapter 16 file: ${idx.reason}`);
  const replays = expectedReplay === undefined ? idx.index.allOf("replay") : [];
  if (expectedReplay === undefined && replays.length !== 1) fail(`export file (${filePath}) contains ${replays.length} Replay items${replays.length > 1 ? "; pass --replay <hex>" : ""}`);
  const digest = expectedReplay ?? replays[0]!.digest, resolved = resolveReplayItems(digest, idx.index);
  if (!resolved.ok) fail(`export file (${filePath}): ${resolved.reason}`);
  const { items } = resolved, rootPin = invocationPin(items.invocation);
  const pubChoices: PublicationChoice[] = Array.from({ length: invocationPublications(items.invocation) }, (_, i) => {
    const p = invocationPublication(items.invocation, i), hit = idx.index.lookup(p.ref);
    if (hit.length !== 1) fail(`export file (${filePath}) lacks publication ${short(p.ref)}`);
    let cur = rootPin;
    for (const step of p.importPath) { const h = idx.index.lookup(cur)[0], cp = h === undefined ? null : checkProgram(h.bytes); if (cp === null || !cp.ok) fail(`export file (${filePath}) lacks program ${short(cur)}`); cur = programImport(cp.plan, Number(step)).pin; }
    return [p.importPath, p.ref, cur, hit[0]!.bytes];
  });
  const sel = selectPublications(rootPin, (pin) => idx.index.lookup(pin).map((x) => x.bytes), pubChoices);
  if (!sel.ok) fail(`export file (${filePath}) program closure failed: ${sel.reason}`);
  const revisions = Object.fromEntries(Array.from({ length: evaluationRevisions(items.evaluation) }, (_, i) => { const r = evaluationRevision(items.evaluation, i); return [r.name, hexOf(r.revision)]; }));
  return { fileDigest: hexOf(idx.intake.deliveries[0]!.digest), members: idx.intake.deliveries[0]!.members, digest, items, index: idx.index, selection: sel.selection, revisions };
}

function cmdVerify(opts: Map<string, string[]>): unknown {
  const filePath = opts.get("--file")?.[0] ?? fail("missing required --file <export.cbor>", 2);
  const cfg = loadConfig(opts.get("--config")?.[0], {});
  const expected = opts.get("--replay")?.[0] === undefined ? undefined : parseHex(opts.get("--replay")![0], "--replay", 32);
  const loaded = loadExport(filePath, expected), { items, index, selection, digest } = loaded;
  const iface = programInterface(graphProgram(selectionGraph(selection), 0));
  const revByName = new Map(Array.from({ length: evaluationRevisions(items.evaluation) }, (_, i) => { const r = evaluationRevision(items.evaluation, i); return [r.name, r.revision] as const; }));
  const colIndex = new Map<string, number>(), table: RootColumn[] = [], assignments: Assignment[] = [];
  for (let s = 0; s < invocationSlots(items.invocation); s += 1) {
    const cols: number[] = [];
    for (let j = 0; j < invocationComponents(items.invocation, s); j += 1) {
      const c = invocationComponent(items.invocation, s, j);
      let ci = colIndex.get(c.name);
      if (ci === undefined) {
        const rev = revByName.get(c.name) ?? fail(`missing revision for component "${c.name}" in evaluation`);
        ci = table.length; colIndex.set(c.name, ci);
        table.push({ name: c.name, source: c.source, revision: rev, boundary: c.boundary, cutoffs: c.cutoffs.map(([op, t, u]) => [Number(op), t, u] as const), generation: GENERATION, profile: PROFILE, trust: c.trust });
      }
      cols.push(ci);
    }
    assignments.push([iface.slots[s]!.name, cols]);
  }
  const restrictions: Restriction[] = Array.from({ length: invocationRestrictions(items.invocation) }, (_, i) => {
    const r = invocationRestriction(items.invocation, i);
    return [r.callPath.map(Number), Number(r.slot), r.retained.map((e): Retained => "name" in e ? [Number(e.parent), colIndex.get(e.name) ?? 0] : [Number(e.parent)])];
  });
  const at = invocationAt(items.invocation), pinMap = new Map<string, RosterEntry[]>();
  const reqCount = evaluationRequests(items.evaluation);
  for (let p = 0; p < reqCount; p += 1) {
    const er = evaluationRequest(items.evaluation, p), col = table[colIndex.get(er.name) ?? -1];
    if (col === undefined) continue;
    const q = makeRequest({ generation: col.generation, profile: col.profile, source: col.source, revision: evaluationRevision(items.evaluation, er.revision).revision, boundary: col.boundary, cutoffs: col.cutoffs, at, index: er.index, key: er.key });
    if (!q.ok) continue;
    pinMap.set(`${er.name}\0${hexOf(encodeRequest(q.request))}`, cfg.trust.accepted.map((acc) => {
      const hit = er.authorities.find((a) => sameBytes(a.issuer, acc.issuer) && sameBytes(a.observer, acc.observer));
      return { issuer: acc.issuer, pin: hit === undefined ? null : { observer: acc.observer, observation: hit.observation } };
    }));
  }
  const args: [string, Value][] = Array.from({ length: identityArguments(items.invocation) }, (_, i) => [iface.parameters[i]!.name, identityArgument(items.invocation, i)]);
  const v = verifyReplay(
    digest, items.replay, items.evaluation, items.basis, items.invocation, selection, args,
    invocationOutputs(items.invocation).map((o) => iface.outputs[Number(o)]!.name),
    invocationCandidates(items.invocation).map((o) => iface.outputs[Number(o)]!.name),
    invocationLevel(items.invocation), invocationBatch(items.invocation), at, table, assignments, restrictions,
    () => true, evaluationContext(items.evaluation),
    (col, q) => pinMap.get(`${table[col]!.name}\0${hexOf(encodeRequest(q))}`) ?? null,
    (ref) => { const h = index.lookup(ref); return h.length === 0 ? null : h.map((x) => x.bytes); },
    (pos) => heldAt(items.basis, pos, index),
  );
  if (!v.ok) {
    const missing: string[] = [];
    for (let p = 0; p < reqCount; p += 1) {
      const er = evaluationRequest(items.evaluation, p), tag = `request ${p} (${er.name}.${er.index})`, br = basisRequest(items.basis, p);
      const hits = cfg.trust.accepted.flatMap((acc) => er.authorities.filter((a) => sameBytes(a.issuer, acc.issuer) && sameBytes(a.observer, acc.observer)));
      if (hits.length === 0) missing.push(`${tag}: no accepted coverage authority`);
      for (const h of hits) {
        const obs = index.lookup(h.observation)[0];
        if (obs === undefined) missing.push(`${tag}: missing observation ${short(h.observation)}`);
        else { const dec = decodeEvidence(obs.bytes); if (dec.ok && dec.kind === "observation") for (const r of dec.observation.members) if (index.lookup(r).length === 0) missing.push(`${tag}: missing receipt ${short(r)}`); }
      }
      if (br.response.form === "rows") for (const ref of rowRefs(br.response.rows)) if (index.lookup(ref).length === 0) missing.push(`${tag}: missing response body ${short(ref)}`);
    }
    fail(`verification failed for replay ${short(digest)}${missing.length === 0 ? "" : `: ${missing.join("; ")}`}`);
  }
  process.stderr.write(`VERIFIED replay ${short(digest)} (${loaded.members} members, ${reqCount} requests)\n`);
  return { verified: true, fileDigest: loaded.fileDigest, replay: hexOf(digest), programPin: hexOf(invocationPin(items.invocation)), revisions: loaded.revisions, requests: reqCount, members: loaded.members };
}

function cmdCompare(opts: Map<string, string[]>): unknown {
  const beforePath = opts.get("--before")?.[0] ?? fail("missing required --before <export.cbor>", 2);
  const afterPath = opts.get("--after")?.[0] ?? fail("missing required --after <export.cbor>", 2);
  const before = loadExport(beforePath), after = loadExport(afterPath);
  const bRes = projectBasis(before.items.basis, "candidates"), aRes = projectBasis(after.items.basis, "candidates");
  const pickLabel = (flag: string, kind: "answer" | "candidates") => {
    const given = opts.get(flag)?.[0];
    if (given !== undefined) return given;
    const avail = Array.from({ length: resultFields(bRes, kind) }, (_, i) => resultField(bRes, kind, i).label);
    return avail.length === 1 ? avail[0]! : fail(`missing ${flag} <label> (available ${kind} labels: ${avail.join(", ") || "none"})`, 2);
  };
  const verdictLabel = pickLabel("--verdict", "answer"), supportLabel = pickLabel("--support", "candidates"), unit = opts.get("--unit")?.[0] ?? "witness";
  const bPin = invocationPin(before.items.invocation), aPin = invocationPin(after.items.invocation);
  const side = (pin: Uint8Array, res: PortableResult): SupportSideInput => ({ expectedPin: pin, verdictLabel, supportLabel, unit, actualPin: pin, observation: res });
  const exp = (pin: Uint8Array, res: PortableResult) => ({ expectedPin: pin, verdictLabel, supportLabel, unit, actualPin: pin, observation: { level: "candidates" as const, digest: resultDigest(res) } });
  const report = compareSupport(side(bPin, bRes), side(aPin, aRes)), table = new Results().add(bRes).add(aRes);
  const verified = verifySupport(report, exp(bPin, bRes), exp(aPin, aRes), (d) => table.lookup(d)) === "verified";
  const outcome = supportOutcome(report), changes = Object.fromEntries(extractChanges(report).map((c) => [c.name, c.rows.map((r) => valueToJson(r))]));
  process.stderr.write(`compare: ${outcome} (${outcome === "changes" ? SUPPORT_CHANGES.map((k) => `${k}=${(changes[k] as unknown[]).length}`).join(", ") : outcome})\n`);
  return { before: { file: resolve(beforePath), replay: hexOf(before.digest), programPin: hexOf(bPin), revisions: before.revisions }, after: { file: resolve(afterPath), replay: hexOf(after.digest), programPin: hexOf(aPin), revisions: after.revisions }, verdictLabel, supportLabel, unit, outcome, verified, reportDigest: hexOf(supportDigest(report)), changes };
}
function cmdExplain(opts: Map<string, string[]>): unknown {
  const filePath = opts.get("--file")?.[0] ?? fail("missing required --file <export.cbor>", 2);
  const loaded = loadExport(filePath), graph = selectionGraph(loaded.selection);
  const inputs = checkBasisInputs(loaded.items.basis, graph); if (!inputs.ok) fail("Basis inputs do not match program closure");
  const calculated = calculateBasis(inputs.inputs); if (!calculated.ok) fail("Basis calculation failed");
  const calc = calculated.calculation, rootPlan = graphProgram(graph, 0), iface = programInterface(rootPlan);
  const rootResults = [
    ...invocationOutputs(loaded.items.invocation).map((o, i) => ({ output: Number(o), value: calc.outputs[i]! })),
    ...invocationCandidates(loaded.items.invocation).map((o, i) => ({ output: Number(o), value: calc.candidates[i]! })),
  ];
  const avail = rootResults.map((r) => iface.outputs[r.output]!.name);
  const outName = opts.get("--output")?.[0] ?? (avail.length === 1 ? avail[0]! : fail(`missing --output <label> (available: ${avail.join(", ")})`, 2));
  const res = rootResults.find((r) => iface.outputs[r.output]!.name === outName) ?? fail(`unknown output "${outName}" (available: ${avail.join(", ")})`);
  const outRows = inspectValue(res.value).value as readonly ValueInput[], rowRaw = opts.get("--row")?.[0] ?? "0";
  if (!/^[0-9]+$/.test(rowRaw)) fail(`invalid --row ${JSON.stringify(rowRaw)} (must be a non-negative integer)`, 2);
  const rowIndex = Number(rowRaw);
  if (rowIndex >= outRows.length) fail(`row ${rowIndex} out of range for output "${outName}" (${outRows.length} rows)`);
  const planFor = new Map<number, ProgramPlan>([[0, rootPlan]]), refs = new Set<string>(), seen = new Set<string>();
  const readsMap = new Map<string, { instruction: number; component: string; index: string; entry: number; contributors: { use: number; row: number; ref: string | null }[] }>();
  const recUse = (ins: number, useIdx: number, localRow: number) => {
    const u = calc.uses[useIdx]!, q = calc.entries[u.entry]!.question, br = basisRequest(loaded.items.basis, u.entry);
    const list = br.response.form === "rows" ? rowRefs(br.response.rows) : [];
    const ref = localRow < list.length ? (refs.add(hexOf(list[localRow]!)), hexOf(list[localRow]!)) : null;
    const key = `${ins}:${u.entry}`, rec = readsMap.get(key) ?? (readsMap.set(key, { instruction: ins, component: q.name, index: q.index, entry: u.entry, contributors: [] }), readsMap.get(key)!);
    if (!rec.contributors.some((c) => c.use === useIdx && c.row === localRow)) rec.contributors.push({ use: useIdx, row: localRow, ref });
  };
  const traceLink = (inst: number, link: OperandLink, row: number) => {
    if (link.kind !== "instruction") return;
    const pi = programInstruction(planFor.get(inst)!, link.instruction);
    traceIns(inst, link.instruction, link.label === null ? 0 : Math.max(0, (pi.call?.labels ?? pi.correct?.labels ?? []).indexOf(link.label)), row);
  };
  const traceIns = (inst: number, ins: number, port: number, row: number) => {
    const key = `${inst}:${ins}:${port}:${row}`;
    if (seen.has(key)) return;
    seen.add(key);
    const ci = calc.instances[inst]!.instructions[ins]!;
    if (!ci.executed) return;
    const ops = programInstruction(planFor.get(inst)!, ins).operands;
    switch (ci.operation) {
      case "read": for (const c of calc.reads[ci.read]!.rows[row]!.contributors) recUse(ins, c.use, c.row); return;
      case "discover": for (const c of calc.discoveries[ci.discovery]!.rows[row]!.contributors) recUse(ins, c.use, c.row); return;
      case "probe": recUse(ins, calc.probes[ci.probe]!.reports[row]!.use, 0); return;
      case "where": { const l = ci.run.links(); if (l.kind === "where") traceLink(inst, ops[0]!, l.kept[row]!); return; }
      case "project": { const l = ci.run.links(); if (l.kind === "project") for (const r of l.contributors[row]!) traceLink(inst, ops[0]!, r); return; }
      case "expand": traceLink(inst, ops[0]!, ci.run.expansionSource(row)[0]); return;
      case "union": for (const [s, p] of ci.run.unionSources(row)) traceLink(inst, ops[s === "left" ? 0 : 1]!, p); return;
      case "match": { const l = ci.run.links(); if (l.kind === "match") { const left = l.kept[row]!, g = l.groups[left]; traceLink(inst, ops[0]!, left); if (g != null) for (const r of ci.run.group(g)) traceLink(inst, ops[1]!, r); } return; }
      case "join": { const [l, r] = ci.run.pairSources(row); traceLink(inst, ops[0]!, l); traceLink(inst, ops[1]!, r); return; }
      case "attach": { const [l, r] = ci.run.attachmentSources(row); traceLink(inst, ops[0]!, l); if (r !== null) traceLink(inst, ops[1]!, r); return; }
      case "summarize": traceLink(inst, ops[0]!, ci.run.request(row)); for (const r of ci.run.group(row)) traceLink(inst, ops[1]!, r); return;
      case "walk": { const w = ci.run.walkSources(row); if (w.seed !== null) traceLink(inst, ops[0]!, w.seed); for (const e of w.edges) traceLink(inst, ops[1]!, e); return; }
      case "correct": {
        const corr = calc.corrections[ci.correction]!;
        const targetRef = port === 0 ? (fieldOf((inspectValue(corr.ports[0]!).value as readonly ValueInput[])[row]!, "ref") as { readonly address: Uint8Array }).address
          : port === 1 ? corr.causes[row]!.target : null;
        const pairs = port === 2 ? [corr.pairs[corr.decisions[row]!]!] : corr.pairs.filter((p) => targetRef === null || sameBytes(p.target, targetRef));
        for (const p of pairs) {
          for (const m of p.members) for (const c of m.contributors) recUse(ins, c.use, c.row);
          for (const er of p.reads) if (er !== null) for (const r of corr.endpointReads[er]!.rows) for (const c of r.contributors) recUse(ins, c.use, c.row);
        }
        const seeds = inspectValue(corr.seeds).value as readonly ValueInput[];
        for (let i = 0; i < seeds.length; i += 1) if (targetRef === null || sameBytes((fieldOf(seeds[i]!, "ref") as { readonly address: Uint8Array }).address, targetRef)) traceLink(inst, corr.operands[0]!, i);
        return;
      }
      case "call": { const c = ci.child, p = graphProgram(graph, inputsInstance(calc.inputs, c).body); planFor.set(c, p); traceLink(c, programOutput(p, calc.instances[c]!.results[port]!.output).operand, row); return; }
      case "values": return;
    }
  };
  traceLink(0, programOutput(rootPlan, res.output).operand, rowIndex);
  const reads = [...readsMap.values()], sortedRefs = [...refs].sort();
  process.stderr.write(`explain ${outName}[${rowIndex}]: ${reads.length} read(s), ${reads.reduce((n, r) => n + r.contributors.length, 0)} contributor(s), ${sortedRefs.length} assertion ref(s)\n`);
  return { file: resolve(filePath), replay: hexOf(loaded.digest), output: outName, rowIndex, row: valueToJson(outRows[rowIndex]!), reads, refs: sortedRefs };
}

// --- Help & dispatch ---

const HELP = `rhizomatic — alg 2 local store and offline file exchange CLI

Commands:
  keys    --out <file>
          Create disposable REHEARSAL Ed25519 keys (author, issuer, observer), mode 0600,
          outside the store. Never put keys in SQLite.
  import  --config <json> --container <name> (--draft <json> | --file <cbor>)
          Sign and import a JSON assertion draft, or import a chapter 16 file.
  run     --config <json> --program <cbor> --input <json> [--import <cbor>]...
          [--rev <container>=<hex>]... [--level answer|candidates|basis|replay] [--export <cbor>]
          Run across one or more containers (union or multi-slot) with no store writes.
          Default rev: head. Default level: replay with --export, else answer.
  verify  --config <json> --file <export.cbor> [--replay <hex>]
          Verify a Replay export offline (uses config trust.accepted only; no store or keys).
  compare --before <export.cbor> --after <export.cbor> [--verdict <l>] [--support <l>] [--unit <t>]
          Compare two Replay exports using support comparison.
  explain --file <export.cbor> [--output <label>] [--row <index>]
          Explain one result row: reads, contributors, and assertion Refs.

No environment variables or default trust authorities are used.
Config JSON: { "store": "./lab.sqlite", "keys": "./keys.json",
  "containers": { "eng": { "source": "eng", "boundary": "01" } },
  "trust": { "authority": "reader", "choice": "01", "accepted": [{ "issuer": "<64-hex>", "observer": "<64-hex>" }] } }
Draft JSON (array): [{ "author": "author", "authored": 1700000000000000, "sign": "author", "cosigners": ["observer"],
  "pointers": [{ "role": "claim", "target": { "kind": "text", "value": "x" }, "context": null }] }]
  Target kinds: bool, number (numerator, denominator), text, bytes (media, contents hex), time (microseconds),
  entity (name hex), ref (address 64-hex), key (key 64-hex), external (scheme, locator, version), occurrence (address, position).
Run input JSON: { "arguments": { "<param>": <value> }, "slots": { "<slot>": ["eng", "res"] },
  "answers": ["verdicts"], "candidates": ["support"], "batch": false, "at": null }
`;

const FLAGS: Readonly<Record<string, readonly string[]>> = {
  keys: ["--out"], import: ["--config", "--container", "--draft", "--file"],
  run: ["--config", "--program", "--input", "--import", "--rev", "--level", "--export"],
  verify: ["--config", "--file", "--replay"], compare: ["--before", "--after", "--verdict", "--support", "--unit"],
  explain: ["--file", "--output", "--row"],
};

export function runCli(argv: readonly string[]): 0 | 1 | 2 {
  if (argv.length === 0 || argv.includes("--help") || argv.includes("-h")) { process.stdout.write(HELP); return 0; }
  const cmd = argv[0]!, allowed = FLAGS[cmd];
  if (allowed === undefined) { process.stderr.write(`unknown command ${JSON.stringify(cmd)}\nRun with --help for usage.\n`); return 2; }
  const opts = new Map<string, string[]>();
  try {
    for (let i = 1; i < argv.length; i += 2) {
      const a = argv[i]!, v = argv[i + 1];
      if (!allowed.includes(a)) fail(`unknown option ${JSON.stringify(a)} for "${cmd}"`, 2);
      if (v === undefined || v.startsWith("--")) fail(`option ${a} requires a value`, 2);
      const list = opts.get(a) ?? []; list.push(v); opts.set(a, list);
    }
    const fn = cmd === "keys" ? cmdKeys : cmd === "import" ? cmdImport : cmd === "run" ? cmdRun
      : cmd === "verify" ? cmdVerify : cmd === "compare" ? cmdCompare : cmdExplain;
    process.stdout.write(`${JSON.stringify(fn(opts), null, 2)}\n`);
    return 0;
  } catch (e) {
    if (e instanceof CliError) { process.stderr.write(`error: ${e.message}\n`); return e.code; }
    const i = interruption(e);
    if (i !== null) { process.stderr.write(`interrupted (${i.kind}): ${i.message}\n`); return 2; }
    process.stderr.write(`error: ${msg(e)}\n`);
    return 1;
  }
}

if (process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = runCli(process.argv.slice(2));
}
