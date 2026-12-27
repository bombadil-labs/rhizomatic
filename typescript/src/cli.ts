#!/usr/bin/env -S node --disable-warning=ExperimentalWarning
// Command-line entry for the local alg 2 store and offline file exchange.

import { randomBytes } from "node:crypto";
import { readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { encodeAssertion, GENERATION, PROFILE, signAssertion, type AssertionBody, type Pointer } from "./assertion.ts";
import { authorReference, encodeProgram, expandProgram, parseTarget, parseValue, programDrafts, reviseProgramDrafts } from "./author.ts";
import { encodeRequest, makeRequest, type RosterEntry } from "./coverage.ts";
import { exportReplay, inspectFile } from "./file.ts";
import { DEFAULT_LIMITS, ExecutionLimit, type Limits } from "./limits.ts";
import { checkProgram, formatType, graphProgram, identityArgument, identityArguments, invocationAt, invocationBatch, invocationComponent } from "./program.ts";
import { invocationComponents, invocationLevel, invocationPin, invocationPublication, invocationPublications, invocationRestriction } from "./program.ts";
import { invocationRestrictions, invocationSlots, programImport, programImportCount, programInterface, refusalWhy, safeText } from "./program.ts";
import { selectionGraph, selectPublications, type Assignment, type Clock, type ContextColumn, type PublicationChoice } from "./program.ts";
import { type Restriction, type Retained, type RootColumn } from "./program.ts";
import {
  evaluationContext, evaluationRequest, evaluationRequests, evaluationRevision, evaluationRevisions,
  projectBasis, replayItemDigest, replayRecordReplay, runReplay, verifyReplay,
} from "./replay.ts";
import { compareSupport, SUPPORT_CHANGES, supportChange, supportDigest, supportOutcome, type SupportSideInput } from "./telemetry.ts";
import { observationField, observationFields, type PortableResult } from "./result.ts";
import { gatherProgram, localStore, standingPublications, storeColumn, type ContainerId, type CoverageSigner, type KeySigner, type Store } from "./store.ts";
import { localSigner, skippedProofs, storeStanding, type SkippedProofs } from "./store.ts";
import { inspectValue, setSize, type Value, type ValueInput, type ValueType } from "./value.ts";
import { calculateExport, exportOutputs, findAdditions, findWithdrawals, formatTyped, formatValue, heldAt, hexOf, indexDeliveries } from "./cli/offline.ts";
import { interruption, made, resolveReplayItems, safeName, sameBytes, sha256, short, traceOutputRow, type ExportOutput } from "./cli/offline.ts";
import { publicationPointers, resolvePublishedClosure } from "./cli/publish.ts";
import { findWithdrawnMatches, planSync, RESERVED_ROLE_PREFIX, type PreparedDraft, type WithdrawnMatch } from "./cli/sync.ts";

type ExitCode = 1 | 2 | 3 | 4;
class CliError extends Error {
  readonly code: ExitCode; readonly result?: unknown;
  constructor(m: string, c: ExitCode = 1, r?: unknown) { super(m); this.code = c; this.result = r; }
}
function fail(message: string, code: ExitCode = 1, result?: unknown): never { throw new CliError(message, code, result); }
const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s);
const textOf = (b: Uint8Array): string => new TextDecoder().decode(b);
const msg = (e: unknown): string => e instanceof Error ? e.message : String(e);
const MAX_OCTETS = DEFAULT_LIMITS.suppliedOctets;
function parseHex(raw: unknown, what: string, exactOctets?: number): Uint8Array {
  const expect = exactOctets === undefined ? "nonempty lowercase hex" : `${exactOctets} octets (${exactOctets * 2} lowercase hex chars)`;
  if (typeof raw !== "string" || raw.length === 0 || raw.length % 2 !== 0 || !/^[0-9a-f]+$/.test(raw)) fail(`${what} must be ${expect}`);
  const b = new Uint8Array(Buffer.from(raw, "hex"));
  return exactOctets !== undefined && b.length !== exactOctets ? fail(`${what} must be ${expect}, got ${b.length} octets`) : b;
}
function parseBigInt(raw: unknown, what: string): bigint {
  if (typeof raw === "number" && Number.isSafeInteger(raw)) return BigInt(raw);
  if (typeof raw === "string" && /^-?[0-9]+$/.test(raw)) return BigInt(raw);
  fail(`${what} must be an integer or decimal integer string`);
}
const reqStr = (raw: unknown, what: string, allowEmpty = false): string =>
  typeof raw !== "string" || (!allowEmpty && raw.length === 0) ? fail(`${what} must be a ${allowEmpty ? "" : "nonempty "}string`)
    : raw.isWellFormed() ? raw : fail(`${what} contains a lone surrogate`);
function asObj(raw: unknown, what: string, allowed?: readonly string[]): Record<string, unknown> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) fail(`${what} must be a JSON object`);
  const o = raw as Record<string, unknown>;
  if (allowed !== undefined) for (const k of Object.keys(o)) if (!allowed.includes(k)) fail(`unknown field "${k}" in ${what}`);
  return o;
}
function checkSize(filePath: string, what: string, limits?: Limits): number {
  let st: ReturnType<typeof statSync>;
  try { st = statSync(filePath); } catch (e) { fail(`cannot stat ${what} (${filePath}): ${msg(e)}`); }
  if (!st.isFile()) fail(`${what} (${filePath}) is not a regular file`);
  const max = limits?.suppliedOctets ?? MAX_OCTETS;
  if (st.size > max) {
    fail(`${what} (${filePath}) exceeds suppliedOctets limit (reached ${st.size}, limit ${max}; counts ${ExecutionLimit.counts.suppliedOctets})`);
  }
  return st.mode & 0o777;
}
function readJson(filePath: string, what: string): unknown {
  checkSize(filePath, what);
  try { return JSON.parse(readFileSync(filePath, "utf8")); } catch (e) { fail(`cannot read/parse JSON in ${what} (${filePath}): ${msg(e)}`); }
}
function readBin(filePath: string, what: string, limits?: Limits): Uint8Array {
  checkSize(filePath, what, limits);
  try { return new Uint8Array(readFileSync(filePath)); } catch (e) { fail(`cannot read ${what} (${filePath}): ${msg(e)}`); }
}
function writeExclusive(filePath: string, data: string | Uint8Array, mode?: number): void {
  try { writeFileSync(filePath, data, mode === undefined ? { flag: "wx" } : { flag: "wx", mode }); }
  catch (e) { fail((e as NodeJS.ErrnoException).code === "EEXIST" ? `refusing to overwrite existing file: ${filePath}` : `cannot write ${filePath}: ${msg(e)}`); }
}

type NamedKey = { readonly signer: KeySigner; readonly key: Uint8Array };
type KeyBundle = { readonly author: NamedKey; readonly issuer: NamedKey; readonly observer: NamedKey; readonly byName: ReadonlyMap<string, NamedKey> };
interface Config {
  readonly store: string | null; readonly keys: string | null; readonly containers: ReadonlyMap<string, ContainerId>;
  readonly trust: { readonly authority: Uint8Array; readonly choice: Uint8Array; readonly accepted: readonly { readonly issuer: Uint8Array; readonly observer: Uint8Array }[] };
  readonly limits?: Limits; readonly verifyLimits?: Limits;
}

function loadKeys(filePath: string): KeyBundle {
  const mode = checkSize(filePath, "key file");
  if (mode !== 0o600) fail(`key file (${filePath}) has mode ${mode.toString(8).padStart(4, "0")}; expected 0600`);
  const obj = asObj(readJson(filePath, "key file"), "key file");
  const byName = new Map<string, NamedKey>();
  for (const [role, raw] of Object.entries(obj)) {
    if (role === "rehearsal") { if (typeof raw !== "boolean") fail("key file rehearsal must be boolean"); continue; }
    const e = asObj(raw, `key file "${role}"`, ["seed", "public"]);
    const signer = localSigner(parseHex(e.seed, `key file ${role}.seed`, 32)), key = signer.key;
    if (e.public !== undefined && !sameBytes(key, parseHex(e.public, `key file ${role}.public`, 32))) fail(`key file ${role}.public does not match seed`);
    byName.set(role, { signer, key });
  }
  const req = (r: string) => byName.get(r) ?? fail(`key file (${filePath}) missing required "${r}" key`);
  return { author: req("author"), issuer: req("issuer"), observer: req("observer"), byName };
}

function parseLimits(raw: unknown, field: string): Limits | undefined {
  if (raw === undefined) return undefined;
  const lo = asObj(raw, field), out: Record<string, number> = {};
  for (const [k, v] of Object.entries(lo)) {
    if (!Object.hasOwn(DEFAULT_LIMITS, k)) {
      fail(`unknown limit ${safeName(k)} in ${field} (allowed: ${Object.keys(DEFAULT_LIMITS).join(", ")})`);
    }
    if (typeof v !== "number" || !Number.isFinite(v) || !Number.isInteger(v) || v <= 0) fail(`${field}.${k} must be a positive integer`);
    const max = ExecutionLimit.ceilings[k as keyof Limits];
    if (v > max) fail(`${field}.${k} (${v}) exceeds ceiling ${max}`);
    out[k] = v;
  }
  return Object.keys(out).length === 0 ? undefined : (out as Limits);
}

function opLimits(base: Limits | undefined, hook?: Limits, label = "limits"): Limits | undefined {
  const eff = base === undefined ? hook : hook === undefined ? base : { ...hook, ...base };
  if (eff !== undefined) {
    const changed = (Object.keys(DEFAULT_LIMITS) as (keyof Limits)[])
      .filter((k) => eff[k] !== undefined && eff[k] !== DEFAULT_LIMITS[k])
      .map((k) => `${k}=${eff[k]} (default ${DEFAULT_LIMITS[k]})`);
    if (changed.length > 0) process.stderr.write(`${label}: ${changed.join(", ")}\n`);
  }
  return eff;
}

function loadConfig(configPath: string | undefined, need: { store?: boolean; keys?: boolean }): Config {
  const abs = resolve(configPath ?? fail("missing required --config <file>", 2)), base = dirname(abs);
  const obj = asObj(readJson(abs, "config"), "config", ["store", "keys", "containers", "trust", "limits", "verifyLimits"]);
  const limits = parseLimits(obj.limits, "config.limits"), verifyLimits = parseLimits(obj.verifyLimits, "config.verifyLimits");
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
  const cfg: Config = {
    store: optPath(obj.store, "store", need.store), keys: optPath(obj.keys, "keys", need.keys), containers,
    trust: { authority, choice, accepted }, ...(limits ? { limits } : {}), ...(verifyLimits ? { verifyLimits } : {}),
  };
  return cfg;
}
const requireContainer = (cfg: Config, name: string): ContainerId =>
  cfg.containers.get(name) ?? fail(`unknown container ${safeName(name)} (configured: ${[...cfg.containers.keys()].join(", ") || "none"})`);
const parsePosInt = (raw: string, what: string) => /^[1-9][0-9]*$/.test(raw) ? Number(raw) : fail(`invalid ${what} ${JSON.stringify(raw)} (expected positive integer)`, 2);
const resolveKey = (raw: string, keys: KeyBundle, what: string) => keys.byName.get(raw)?.key ?? (/^[0-9a-f]{64}$/.test(raw) ? parseHex(raw, what, 32) : fail(`unknown key "${raw}" in ${what} (expected key name in your key file or 64-char lowercase hex public key)`));
const requireRev = (store: Store, cid: ContainerId, name: string, want?: number) => want === undefined ? (store.head(cid) ?? fail(`container "${name}" has no committed revisions`)) : (store.revision(cid, want) ?? (() => { const h = store.head(cid); fail(h === null ? `container "${name}" has no committed revisions` : `revision ${want} is not committed: ${name} has revisions 1 to ${h.rev}`); })());

let pendingSkipped: { entries: SkippedProofs[]; cfg: Config | null; active: string[] } | null = null;
function warnBadProofs(entries: readonly SkippedProofs[], cfg: Config, active: readonly string[]): void {
  const byName = new Map<string, { proofs: Set<string>; refs: Map<string, string> }>();
  const pl = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  for (const s of entries) {
    const is = (n: string) => { const c = cfg.containers.get(n); return !!c && sameBytes(c.source, s.source) && sameBytes(c.boundary, s.boundary); };
    const name = active.find(is) ?? [...cfg.containers.keys()].find(is) ?? textOf(s.source);
    const acc = byName.get(name) ?? { proofs: new Set(), refs: new Map() }; byName.set(name, acc);
    for (const p of s.proofs) acc.proofs.add(p); for (const [r, role] of s.refs) acc.refs.set(r, role);
  }
  for (const [name, acc] of [...byName.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const refs = [...acc.refs.entries()].sort((a, b) => a[0].localeCompare(b[0])), more = refs.length > 5 ? `, +${refs.length - 5} more` : "";
    const shown = refs.slice(0, 5).map(([r, role]) => `${short(r)} [${safeText(role)}]`).join(", ");
    const w = `${pl(acc.proofs.size, "stored proof")} on ${pl(refs.length, "assertion")} in container ${safeName(name)}`;
    process.stderr.write(`warning: ${w} did not verify and ${acc.proofs.size === 1 ? "was" : "were"} ignored (refs: ${shown}${more}). `
      + "An assertion with no other valid proof by its author is treated as unsigned. "
      + "A withdrawal that rests on such a proof does not count, so what it withdrew stands.\n");
  }
}
function openStore(cfg: Config, active: readonly string[], create = false): Store {
  const s = localStore(cfg.store!, { create }); let closed = false;
  return { ...s, close: () => {
    if (closed) return; closed = true; s.close();
    const sk = skippedProofs(s); if (sk.length === 0) return;
    if (pendingSkipped !== null) { pendingSkipped.cfg ??= cfg; pendingSkipped.entries.push(...sk); pendingSkipped.active.push(...active); }
    else warnBadProofs(sk, cfg, active);
  } };
}

// --- Commands ---

function cmdKeys(opts: Map<string, string[]>): unknown {
  const abs = resolve(opts.get("--out")?.[0] ?? fail("missing required --out <file>", 2));
  const mk = () => { const seed = new Uint8Array(randomBytes(32)); return { seed: hexOf(seed), public: hexOf(localSigner(seed).key) }; };
  const payload = { rehearsal: true, author: mk(), issuer: mk(), observer: mk() };
  writeExclusive(abs, `${JSON.stringify(payload, null, 2)}\n`, 0o600);
  process.stderr.write(`Rehearsal keys written to ${abs} (mode 0600). Keep outside the store.\n`);
  return { file: abs, rehearsal: true, publicKeys: { author: payload.author.public, issuer: payload.issuer.public, observer: payload.observer.public } };
}
function cmdList(opts: Map<string, string[]>): unknown {
  const count = opts.has("--count"), dump = opts.has("--dump"), containerName = opts.get("--container")?.[0];
  const wantRev = opts.get("--rev")?.[0], roleFilter = opts.get("--role")?.[0], authorRaw = opts.get("--author")?.[0], limitRaw = opts.get("--limit")?.[0];
  const dumpOnly = roleFilter !== undefined || authorRaw !== undefined || limitRaw !== undefined;
  if (count && dump) fail("provide at most one of --count or --dump", 2);
  if (!count && !dump && (containerName !== undefined || wantRev !== undefined || dumpOnly)) fail("container/dump options require --count or --dump", 2);
  if (count && dumpOnly) fail("--role, --author and --limit require --dump", 2);
  const revNum = wantRev === undefined ? undefined : parsePosInt(wantRev, "--rev");
  const limit = limitRaw === undefined ? null : (/^[0-9]+$/.test(limitRaw) ? Number(limitRaw) : fail(`invalid --limit ${JSON.stringify(limitRaw)}`, 2));
  const needKeys = authorRaw !== undefined && !/^[0-9a-f]{64}$/.test(authorRaw), cfg = loadConfig(opts.get("--config")?.[0], { store: true, keys: needKeys });
  const authorKey = authorRaw === undefined ? null : (needKeys ? resolveKey(authorRaw, loadKeys(cfg.keys!), "--author") : parseHex(authorRaw, "--author", 32));
  const store = openStore(cfg, containerName ? [containerName] : []);
  try {
    if (!count && !dump) {
      const containers = [...cfg.containers.entries()].map(([name, cid]) => {
        const h = store.head(cid), revisions = h === null ? [] : Array.from({ length: h.rev }, (_, i) => {
          const r = store.revision(cid, i + 1)!; return { rev: r.rev, revision: hexOf(r.revision) };
        });
        process.stderr.write(`${name}: ${h === null ? "empty" : `head rev ${h.rev} (${short(h.revision)})`}\n`);
        return { name, head: h?.rev ?? null, revisions };
      });
      return { store: cfg.store, containers };
    }
    const name = containerName ?? fail("missing required --container <name>", 2), cid = requireContainer(cfg, name);
    const info = revNum !== undefined ? requireRev(store, cid, name, revNum) : store.head(cid);
    if (info === null) {
      process.stderr.write(`${safeText(name)}: empty\n`);
      return count ? { container: name, rev: null, revision: null, standing: 0, withdrawn: 0, byRole: {}, byAuthor: {} } : [];
    }
    const st = storeStanding({ store, container: cid, revision: info.revision, all: true }); if (!st.ok) fail(`list refused (${st.reason})`);
    if (count) {
      const roles = new Map<string, number>(), authors = new Map<string, number>(), withdrawn = st.existing.length - st.standing.length;
      const inc = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
      for (const a of st.standing) { inc(roles, a.pointers[0]?.role ?? ""); inc(authors, short(a.author)); }
      const sortObj = (m: Map<string, number>) => Object.fromEntries([...m.entries()].sort((a, b) => a[0].localeCompare(b[0])));
      const byRole = sortObj(roles), byAuthor = sortObj(authors);
      process.stderr.write(`${safeText(name)}@${info.rev} (${short(info.revision)}): ${st.standing.length} standing, ${withdrawn} withdrawn\n`);
      for (const [r, n] of Object.entries(byRole)) process.stderr.write(`  role ${safeText(r)}: ${n}\n`);
      for (const [au, n] of Object.entries(byAuthor)) process.stderr.write(`  author ${au}: ${n}\n`);
      return { container: name, rev: info.rev, revision: hexOf(info.revision), standing: st.standing.length, withdrawn, byRole, byAuthor };
    }
    const roleOk = (r: string) => roleFilter !== undefined ? r === roleFilter : r !== "negates" && !r.startsWith(RESERVED_ROLE_PREFIX);
    const filtered = st.standing.filter((a) => roleOk(a.pointers[0]?.role ?? "") && (authorKey === null || sameBytes(a.author, authorKey)))
      .map((a) => ({ ref: hexOf(a.ref), a })).sort((x, y) => x.ref.localeCompare(y.ref));
    const shown = limit === null ? filtered : filtered.slice(0, limit), omitted = filtered.length - shown.length;
    const rows = shown.map(({ ref, a }) => ({
      ref, author: hexOf(a.author), ...(a.authored === null ? {} : { authored: a.authored.toString() }),
      pointers: a.pointers.map((p) => ({ role: p.role, target: formatTyped({ kind: "target" }, p.target), context: p.context })),
    }));
    const rTag = roleFilter ? ` with role "${safeText(roleFilter)}"` : "";
    const tag = `${safeText(name)}@${info.rev}: ${shown.length} of ${filtered.length} standing assertion(s)${rTag}`;
    if (omitted > 0) fail(`${tag} shown; ${omitted} left out by --limit ${limit}`, 4, rows);
    process.stderr.write(`${tag}\n`); return rows;
  } finally { store.close(); }
}
const fmtSite = (s?: readonly (readonly [string, number])[]) => s ? ` at ${s.map(([k, i]) => `${k}[${i}]`).join("/") || "root"}` : "";
const whyOf = (x: unknown) => { const w = refusalWhy(x); return w === undefined ? "" : `: ${w}`; };
const siteOf = (x: unknown) => fmtSite(typeof x === "object" && x !== null && "site" in x ? (x as { readonly site?: readonly (readonly [string, number])[] }).site : undefined);

function cmdDescribe(programFile: string | undefined, limits?: Limits): unknown {
  const abs = resolve(programFile ?? fail("missing required <program.cbor> argument", 2));
  const bytes = readBin(abs, "program"), checked = checkProgram(bytes, limits);
  if (!checked.ok) fail(`program (${programFile}) failed checkProgram: ${checked.reason}${siteOf(checked)}${whyOf(checked)}`);
  const pin = hexOf(sha256(bytes)), iface = programInterface(checked.plan);
  const imports = Array.from({ length: programImportCount(checked.plan) }, (_, i) => { const im = programImport(checked.plan, i); return { name: im.name, pin: hexOf(im.pin) }; });
  process.stderr.write(`describe ${short(pin)}: ${iface.parameters.length} param(s), ${iface.slots.length} slot(s), ${iface.outputs.length} output(s), ${imports.length} import(s)\n`);
  return { file: abs, pin, parameters: iface.parameters, slots: iface.slots, outputs: iface.outputs, imports };
}
function gatherFromStore(opts: Map<string, string[]>, containerName: string, programId: string, verb: string, limits?: Limits) {
  if (programId.length === 0 || !programId.isWellFormed()) fail("--program-id must be nonempty text", 2);
  const wantRev = opts.get("--rev")?.[0] === undefined ? undefined : parsePosInt(opts.get("--rev")![0]!, "--rev");
  const cfg = loadConfig(opts.get("--config")?.[0], { store: true, keys: true }), keys = loadKeys(cfg.keys!);
  const signer: CoverageSigner = { issuer: keys.issuer.signer, observer: keys.observer.signer };
  if (!cfg.trust.accepted.some((a) => sameBytes(a.issuer, keys.issuer.key) && sameBytes(a.observer, keys.observer.key))) fail("config trust.accepted does not accept this store's coverage keys (issuer/observer in key file)");
  const c = requireContainer(cfg, containerName), rawAuthors = opts.get("--authors")?.flatMap((s) => s.split(","));
  const authors = rawAuthors === undefined ? [keys.author.key] : !rawAuthors.length || rawAuthors.some((s) => !s) ? fail("--authors must name one or more keys", 2) : rawAuthors.map((a) => resolveKey(a, keys, "--authors"));
  const eff = opLimits(cfg.limits, limits), store = openStore(cfg, [containerName]);
  try {
    const info = requireRev(store, c, containerName, wantRev);
    const g = gatherProgram({
      store, container: c, revision: info.revision, program: programId, authors, signer, trust: cfg.trust, ...(eff ? { limits: eff } : {}),
    });
    const declCount = g.declarations ? (inspectValue(g.declarations).value as readonly unknown[]).length : -1;
    if (!g.ok) fail(declCount === 0 ? `no declarations for program id ${JSON.stringify(programId)} by ${authors.map(hexOf).join(", ")} at ${containerName}@${info.rev}` : `${verb} refused (${g.reason}${fmtSite(g.site)})${g.message ? `: ${g.message}` : whyOf(g)}${g.refs?.length ? ` [refs: ${g.refs.join(", ")}]` : ""}`);
    return { store, cfg, keys, signer, c, info, g, declCount, authors, eff };
  } catch (e) { store.close(); throw e; }
}
function cmdAuthor(opts: Map<string, string[]>, limits?: Limits): unknown {
  const specPath = opts.get("--spec")?.[0] ?? fail("missing required --spec <json>", 2);
  const outPath = opts.get("--out")?.[0], expand = opts.has("--expand"), draftsPath = opts.get("--drafts")?.[0], programId = opts.get("--program-id")?.[0], against = opts.get("--against")?.[0];
  if (Number(outPath !== undefined) + Number(expand) + Number(draftsPath !== undefined) !== 1) fail("provide exactly one of --out <cbor>, --expand, or --drafts <json-out>", 2);
  if ((draftsPath !== undefined) !== (programId !== undefined)) fail("--drafts and --program-id must be given together", 2);
  if (against !== undefined && draftsPath === undefined) fail("--against requires --drafts and --program-id", 2);
  if (against === undefined && (opts.has("--config") || opts.has("--rev") || opts.has("--authors"))) fail("--config, --rev and --authors require --against", 2);
  const raw = readJson(resolve(specPath), "program spec");
  if (expand) {
    const exp = expandProgram(raw, limits);
    if (!exp.ok) fail(`program spec (${specPath}) refused: ${exp.reason}`);
    return exp.spec;
  }
  if (draftsPath !== undefined) {
    if (against !== undefined) {
      const ctx = gatherFromStore(opts, against, programId!, "gather", limits);
      try {
        if (!ctx.authors.some((a) => sameBytes(a, ctx.keys.author.key))) fail(`--against refused: signing key "author" (${hexOf(ctx.keys.author.key)}) is not in --authors`);
        const res = reviseProgramDrafts(raw, ctx.g.declarations!, { program: programId! }, ctx.eff);
        if (!res.ok) fail(`program spec (${specPath}) refused: ${res.reason}${fmtSite(res.site)}${res.message ? `: ${res.message}` : whyOf(res)}`);
        const abs = resolve(draftsPath), pin = hexOf(res.pin); writeExclusive(abs, `${JSON.stringify(res.drafts, null, 2)}\n`);
        process.stderr.write(`author --against ${against}@${ctx.info.rev} -> ${short(pin)}: ${res.withdrawals} withdrawal(s), ${res.additions} addition(s), ${res.unchanged} unchanged -> ${abs}\n`);
        return { file: abs, programId, against: { container: against, rev: ctx.info.rev, revision: hexOf(ctx.info.revision), pin: hexOf(ctx.g.pin) }, pin, withdrawals: res.withdrawals, additions: res.additions, unchanged: res.unchanged, declarations: res.drafts.length };
      } finally { ctx.store.close(); }
    }
    const res = programDrafts(raw, { program: programId! }, limits);
    if (!res.ok) fail(`program spec (${specPath}) refused: ${res.reason}${fmtSite(res.site)}${whyOf(res)}`);
    const abs = resolve(draftsPath), pin = hexOf(res.pin); writeExclusive(abs, `${JSON.stringify(res.drafts, null, 2)}\n`);
    process.stderr.write(`author --drafts ${short(pin)}: ${res.drafts.length} assertion(s) written to ${abs}\n`);
    return { file: abs, programId, pin, declarations: res.drafts.length };
  }
  const encoded = encodeProgram(raw, limits);
  if (!encoded.ok) fail(`program spec (${specPath}) refused: ${encoded.reason}${fmtSite(encoded.site)}${whyOf(encoded)}`);
  const abs = resolve(outPath!), pin = hexOf(encoded.pin), iface = encoded.interface; writeExclusive(abs, encoded.bytes);
  process.stderr.write(`author ${short(pin)}: ${encoded.bytes.length} octets written to ${abs}\n`);
  return { file: abs, pin, octets: encoded.bytes.length, parameters: iface.parameters, slots: iface.slots, outputs: iface.outputs };
}
function cmdImport(opts: Map<string, string[]>, limits?: Limits): unknown {
  const containerName = opts.get("--container")?.[0] ?? fail("missing required --container <name>", 2);
  const draftPath = opts.get("--draft")?.[0], filePath = opts.get("--file")?.[0], rolesPath = opts.get("--roles")?.[0];
  const sync = opts.has("--sync"), dryRun = opts.has("--dry-run"), allowW = opts.has("--allow-withdrawn"), allowM = opts.has("--allow-mass-withdrawal");
  if ((draftPath === undefined) === (filePath === undefined)) fail("provide exactly one of --draft <json> or --file <cbor>", 2);
  if (rolesPath !== undefined && draftPath === undefined) fail("--roles requires --draft", 2);
  if (filePath !== undefined && (sync || dryRun || allowW || allowM)) fail("sync/withdrawn flags require --draft", 2);
  if (!sync && (dryRun || allowM)) fail("--dry-run and --allow-mass-withdrawal require --sync", 2);
  if (sync && allowW) fail("--allow-withdrawn cannot be used with --sync", 2);
  const cfg = loadConfig(opts.get("--config")?.[0], { store: true, keys: draftPath !== undefined });
  const container = requireContainer(cfg, containerName), items: Uint8Array[] = [], refs: string[] = [], drafts: PreparedDraft[] = [];
  let keys: KeyBundle | undefined, syncAuthor: NamedKey | null = null;
  if (draftPath !== undefined) {
    let allowedRoles: ReadonlySet<string> | null = null;
    if (rolesPath !== undefined) {
      const rr = readJson(resolve(rolesPath), "roles");
      if (!Array.isArray(rr) || !rr.every((x) => typeof x === "string" && x.length > 0)) fail("--roles file must be a JSON array of nonempty strings");
      allowedRoles = new Set(rr);
    }
    keys = loadKeys(cfg.keys!); const raw = readJson(resolve(draftPath), "draft"), keyNames = [...keys.byName.keys()].join(", ");
    if (!Array.isArray(raw) || (!sync && raw.length === 0)) fail("draft must be a nonempty JSON array of assertions");
    const byHex = new Map([...keys.byName.values()].map((k) => [hexOf(k.key), k] as const));
    const lookupKey = (name: unknown, w: string) => typeof name === "string"
      ? (keys!.byName.get(name) ?? byHex.get(name) ?? fail(`unknown key "${name}" in ${w} (available: ${keyNames})`))
      : fail(`${w} must name a key in ${cfg.keys} (available: ${keyNames})`);
    for (let i = 0; i < raw.length; i += 1) {
      const what = `draft[${i}]`, d = asObj(raw[i], what, ["author", "authored", "pointers", "cosigners", "ref"]);
      const authorKey = lookupKey(d.author, `${what}.author`), authored = d.authored == null ? null : parseBigInt(d.authored, `${what}.authored`);
      if (sync) { if (syncAuthor === null) syncAuthor = authorKey; else if (!sameBytes(syncAuthor.key, authorKey.key)) fail("--sync requires one author"); }
      if (!Array.isArray(d.pointers) || d.pointers.length === 0) fail(`${what}.pointers must be a nonempty array`);
      const pointers: Pointer[] = d.pointers.map((p, j) => {
        const pw = `${what}.pointers[${j}]`, po = asObj(p, pw, ["role", "target", "context"]);
        if (po.target === undefined) fail(`missing "target" in ${pw}`);
        const t = parseTarget(po.target, `${pw}.target`, limits), role = reqStr(po.role, `${pw}.role`);
        if (!t.ok) fail(t.reason);
        if (allowedRoles !== null && !allowedRoles.has(role)) fail(`unknown role ${safeName(role)} at ${pw}`);
        const ctx = po.context == null ? null : reqStr(po.context, `${pw}.context`);
        if (ctx !== null && t.target.kind !== "entity" && t.target.kind !== "ref" && t.target.kind !== "occurrence")
          fail(`${pw}.context is only allowed on entity, ref, or occurrence targets (got ${t.target.kind})`);
        return { role, target: t.target, context: ctx };
      });
      const enc = encodeAssertion({ generation: GENERATION, profile: PROFILE, author: authorKey.key, authored, lower: null, upper: null, pointers } satisfies AssertionBody);
      if (!enc.ok) fail(`${what} failed encoding (${enc.reason})`);
      const draftItems: Uint8Array[] = [enc.bytes], refHex = hexOf(enc.ref);
      const addSig = (mode: "author" | "co-sign", signer: KeySigner) => {
        const s = signAssertion(enc.bytes, mode, signer); if (!s.ok) fail(`${what} failed ${mode} signing (${s.reason})`); draftItems.push(s.proof);
      };
      addSig("author", authorKey.signer);
      if (d.cosigners !== undefined) {
        if (!Array.isArray(d.cosigners)) fail(`${what}.cosigners must be an array`);
        for (const r of d.cosigners) addSig("co-sign", lookupKey(r, `${what}.cosigners`).signer);
      }
      items.push(...draftItems); refs.push(refHex);
      drafts.push({ index: i, ref: enc.ref, refHex, author: authorKey.key, headRole: pointers[0]?.role ?? "", items: draftItems });
    }
  } else {
    const inspected = inspectFile(readBin(resolve(filePath!), "import file"), undefined, limits);
    if (!inspected.ok) fail(`invalid chapter 16 file (${filePath}): ${inspected.reason}`);
    for (const m of inspected.members) {
      if (m.outcome.kind === "refused") fail(`member ${m.position} in ${filePath} refused: ${m.outcome.reason}`);
      if (m.outcome.kind !== "body" && m.outcome.kind !== "proof") fail(`member ${m.position} in ${filePath} has unsupported kind "${m.outcome.kind}"`);
      items.push(m.bytes); if (m.outcome.kind === "body") refs.push(hexOf(m.outcome.ref));
    }
  }
  const store = openStore(cfg, [containerName], true);
  try {
    const head = store.head(container);
    if (sync) {
      const plan = (allow: boolean) => planSync(store, container, head, drafts, (syncAuthor ?? keys!.author).signer, allow, limits);
      const strict = plan(allowM), planned = !strict.ok && dryRun ? plan(true) : strict, wouldRefuse = strict.ok ? null : strict.reason;
      if (!planned.ok) fail(planned.reason);
      const { additions, revivals, withdrawals, items: syncItems } = planned.plan, base = { container: containerName, additions, revivals, withdrawals };
      const counts = `+${additions.length} additions, ${revivals.length} revivals, -${withdrawals.length} withdrawals`, hr = head ? hexOf(head.revision) : null;
      if (dryRun) {
        process.stderr.write(`${safeText(containerName)}: sync (dry-run) ${counts}\n`);
        for (const [k, xs] of [["add", additions], ["revive", revivals]] as const) for (const r of xs) process.stderr.write(`  ${k} ${r}\n`);
        for (const w of withdrawals) process.stderr.write(`  withdraw ${w.ref} [${safeText(w.role)}] ${safeText(w.summary, 128)}\n`);
        if (wouldRefuse !== null) process.stderr.write(`  a run without --dry-run stops: ${wouldRefuse}\n`);
        return { ...base, rev: head?.rev ?? null, revision: hr, dryRun: true, wouldWrite: syncItems.length > 0, wouldRefuse };
      }
      if (syncItems.length === 0) {
        process.stderr.write(`${safeText(containerName)}: sync no-op (${head ? `rev ${head.rev}` : "empty"})\n`);
        return { ...base, rev: head?.rev ?? null, revision: hr, created: false, bodiesAdded: 0, proofsAdded: 0 };
      }
      const res = store.importItems(container, syncItems, undefined, head?.revision ?? null);
      if (!res.ok) fail(res.reason === "head-changed" ? "container changed, run again" : `sync refused (${res.reason})`);
      const revHex = hexOf(res.revision);
      process.stderr.write(`${safeText(containerName)}: sync rev ${res.rev} (${short(revHex)}), ${counts}\n`);
      return { ...base, rev: res.rev, revision: revHex, created: res.created, bodiesAdded: res.bodiesAdded, proofsAdded: res.proofsAdded };
    }
    let withdrawnMatches: readonly WithdrawnMatch[] = [];
    if (draftPath !== undefined && head !== null) {
      const wm = findWithdrawnMatches(store, container, head, drafts); if (!wm.ok) fail(`withdrawn check refused (${wm.reason})`);
      withdrawnMatches = wm.matches;
      for (const m of withdrawnMatches) {
        process.stderr.write(`warning: draft[${m.index}] (${m.ref}) withdrawn in ${safeText(containerName)} by ${m.withdrawnBy.join(", ")}\n`);
      }
      if (withdrawnMatches.length > 0 && !allowW) {
        const r0 = { container: containerName, rev: head.rev, revision: hexOf(head.revision), created: false, bodiesAdded: 0, proofsAdded: 0 };
        fail(`refusing import: ${withdrawnMatches.length} draft(s) match withdrawn assertion(s)`, 3, { ...r0, refs, withdrawnMatches });
      }
    }
    const res = store.importItems(container, items, limits);
    if (!res.ok) fail(`import refused (${res.reason}${res.member === null ? "" : ` at member ${res.member}`})`);
    const revHex = hexOf(res.revision), out = { container: containerName, rev: res.rev, revision: revHex, created: res.created };
    process.stderr.write(`${containerName}: rev ${res.rev} (${short(revHex)}), created=${res.created}, +${res.bodiesAdded} bodies, +${res.proofsAdded} proofs\n`);
    return { ...out, bodiesAdded: res.bodiesAdded, proofsAdded: res.proofsAdded, refs, ...(withdrawnMatches.length > 0 ? { withdrawnMatches } : {}) };
  } finally { store.close(); }
}

function cmdPublish(opts: Map<string, string[]>, limits?: Limits): unknown {
  const containerName = opts.get("--container")?.[0] ?? fail("missing required --container <name>", 2);
  const programId = opts.get("--program-id")?.[0] ?? fail("missing required --program-id <text>", 2);
  const dryRun = opts.has("--dry-run");
  const { store, cfg, keys, signer, c, info, g, declCount, eff } = gatherFromStore(opts, containerName, programId, "publish", limits);
  try {
    const head = store.head(c)!, pubIn = {
      store, container: c, revision: head.revision, publishers: [keys.author.key], signer, trust: cfg.trust, ...(eff ? { limits: eff } : {}),
    };
    const existing = standingPublications({ ...pubIn, pin: g.pin });
    if (!existing.ok) fail(`publish refused (${existing.reason})${whyOf(existing)}`);
    const cp = checkProgram(g.bytes, eff);
    if (cp.ok) for (let i = 0; i < programImportCount(cp.plan); i += 1) {
      const im = programImport(cp.plan, i), r = standingPublications({ ...pubIn, pin: im.pin });
      if (r.ok && r.publications.length === 0) {
        process.stderr.write(`warning: import "${im.name}" (${hexOf(im.pin)}) has no standing publication by ${short(keys.author.key)} in ${containerName}\n`);
      }
    }
    let rev = info.rev, revHex = hexOf(info.revision), pubRefHex: string, created = false;
    const wouldCreate = existing.publications.length === 0;
    if (!wouldCreate) pubRefHex = hexOf(existing.publications[0]!.ref);
    else {
      const enc = encodeAssertion({ generation: GENERATION, profile: PROFILE, author: keys.author.key, authored: null, lower: null, upper: null, pointers: publicationPointers(g.bytes, g.pin, utf8(programId)) });
      if (!enc.ok) fail(`publication encoding refused (${enc.reason})`);
      const sig = signAssertion(enc.bytes, "author", keys.author.signer);
      if (!sig.ok) fail(`publication signing refused (${sig.reason})`);
      pubRefHex = hexOf(enc.ref);
      if (!dryRun) {
        const imp = store.importItems(c, [enc.bytes, sig.proof], eff);
        if (!imp.ok) fail(`publication import refused (${imp.reason})`);
        rev = imp.rev; revHex = hexOf(imp.revision); created = imp.created;
      }
    }
    const pinHex = hexOf(g.pin), publisher = hexOf(keys.author.key);
    process.stderr.write(`publish${dryRun ? " (dry-run)" : ""}: ${containerName}@${rev} (${short(revHex)}), pin ${short(pinHex)}, pub ${short(pubRefHex)}, ${declCount} declaration(s), ${dryRun ? `wouldCreate=${wouldCreate}` : `created=${created}`}\n`);
    return { container: containerName, rev, revision: revHex, pin: pinHex, publisher, publicationRef: pubRefHex, declarations: declCount, interface: g.interface, ...(dryRun ? { dryRun: true, wouldCreate } : { created }) };
  } finally { store.close(); }
}

function cmdRun(opts: Map<string, string[]>, limits?: Limits): unknown {
  const progPath = opts.get("--program")?.[0], pinRaw = opts.get("--pin")?.[0], fromRaw = opts.get("--from")?.[0], pubRefsRaw = opts.get("--publication"), pubKeysRaw = opts.get("--publisher");
  if ((progPath === undefined) === (pinRaw === undefined)) fail("provide exactly one of --program <cbor> or --pin <64-hex>", 2);
  if (progPath !== undefined && (fromRaw !== undefined || pubRefsRaw !== undefined || pubKeysRaw !== undefined)) fail("--from, --publisher and --publication require --pin", 2);
  const inputPath = opts.get("--input")?.[0] ?? fail("missing required --input <json>", 2);
  const exportPath = opts.get("--export")?.[0];
  const cfg = loadConfig(opts.get("--config")?.[0], { store: true, keys: true }), keys = loadKeys(cfg.keys!);
  if (!cfg.trust.accepted.some((a) => sameBytes(a.issuer, keys.issuer.key) && sameBytes(a.observer, keys.observer.key))) {
    fail("config trust.accepted does not accept this store's coverage keys (issuer/observer in key file)");
  }
  const baseLimits = limits;
  limits = opLimits(cfg.limits, limits);
  const inputAbs = resolve(inputPath), inputObj = asObj(readJson(inputAbs, "run input"), "run input", ["arguments", "slots", "answers", "candidates", "batch", "at", "imports"]);
  let rootPin: Uint8Array, sel: ReturnType<typeof selectPublications>, fromOut: { container: string; rev: number; revision: string } | undefined, pubsOut: { path: number[]; pin: string; ref: string }[] | undefined;
  if (progPath !== undefined) {
    const progBytes = readBin(resolve(progPath), "program"), checked = checkProgram(progBytes, limits);
    if (!checked.ok) fail(`program (${progPath}) failed checkProgram: ${checked.reason}${siteOf(checked)}${whyOf(checked)}`);
    rootPin = sha256(progBytes);
    const extra = new Map<string, Uint8Array>([[hexOf(rootPin), progBytes]]);
    if (inputObj.imports !== undefined) {
      if (!Array.isArray(inputObj.imports) || !inputObj.imports.every((x) => typeof x === "string")) fail("run input.imports must be a string array");
      for (const rel of inputObj.imports) {
        const p = resolve(dirname(inputAbs), rel), b = readBin(p, "imported program"), c = checkProgram(b, limits);
        if (!c.ok) fail(`imported program (${p}) failed checkProgram: ${c.reason}${siteOf(c)}${whyOf(c)}`); extra.set(hexOf(sha256(b)), b);
      }
    }
    sel = selectPublications(rootPin, (pin) => { const b = extra.get(hexOf(pin)); return b === undefined ? [] : [b]; }, [], limits);
  } else {
    rootPin = parseHex(pinRaw, "--pin", 32);
    if (!fromRaw || !pubKeysRaw?.length) fail(!fromRaw ? "missing required --from <container>[@<rev>]" : "missing required --publisher <key-name|64-hex> (default accepts none)", 2);
    if (inputObj.imports !== undefined) fail("run input.imports cannot be used with --pin (imports resolve from --from)");
    const at = fromRaw.indexOf("@"), fromName = at < 0 ? fromRaw : fromRaw.slice(0, at), fromWant = at < 0 ? undefined : parsePosInt(fromRaw.slice(at + 1), "--from revision");
    const fromCid = fromName ? requireContainer(cfg, fromName) : fail(`invalid --from ${JSON.stringify(fromRaw)} (expected <container>[@<rev>])`, 2);
    const pubStore = openStore(cfg, [fromName]);
    try {
      const fromInfo = requireRev(pubStore, fromCid, fromName, fromWant), cov = { issuer: keys.issuer.signer, observer: keys.observer.signer };
      const pubs = pubKeysRaw.map((p) => resolveKey(p, keys, "--publisher")), chosen = (pubRefsRaw ?? []).map((r) => parseHex(r, "--publication", 32));
      const closed = resolvePublishedClosure(pubStore, fromCid, fromInfo.revision, rootPin, pubs, cov, cfg.trust, chosen, limits);
      if (!closed.ok) fail(`publication resolution refused (${closed.reason})${closed.pin ? ` for pin ${hexOf(closed.pin)}` : ""}${closed.path?.length ? ` at import path ${closed.path.map(String).join("/")}` : closed.pin ? " at root" : ""}${closed.refs?.length ? ` [refs: ${closed.refs.map(hexOf).join(", ")}]` : ""}${closed.why ? `: ${closed.why}` : ""}`);
      sel = selectPublications(rootPin, (pin) => { const b = closed.programs.get(hexOf(pin)); return b === undefined ? [] : [b]; }, closed.choices, limits);
      fromOut = { container: fromName, rev: fromInfo.rev, revision: hexOf(fromInfo.revision) }; pubsOut = closed.choices.map(([path, ref, pin]) => ({ path: path.map(Number), pin: hexOf(pin), ref: hexOf(ref) }));
    } finally { pubStore.close(); }
  }
  if (!sel.ok) fail(`program closure refused: ${sel.reason}${siteOf(sel)}${whyOf(sel)}`);
  const iface = programInterface(graphProgram(selectionGraph(sel.selection), 0));

  const argsObj = inputObj.arguments === undefined ? {} : asObj(inputObj.arguments, "run input.arguments", iface.parameters.map((p) => p.name));
  const args: [string, Value][] = iface.parameters.map((p) => {
    if (!(p.name in argsObj)) fail(`missing program argument "${p.name}" in run input.arguments`);
    const v = parseValue(p.type, argsObj[p.name], `arguments.${p.name}`, limits);
    return v.ok ? [p.name, v.value] : fail(`invalid value for argument "${p.name}" (${v.reason})`);
  });
  const outNames = iface.outputs.map((o) => o.name);
  const checkLabels = (v: unknown, f: string, def: string[]) => {
    if (v === undefined) return def;
    if (!Array.isArray(v) || !v.every((s) => typeof s === "string")) fail(`run input.${f} must be a string array`);
    for (const l of v) if (!outNames.includes(l)) fail(`unknown output "${l}" in run input.${f} (program outputs: ${outNames.join(", ")})`);
    return v;
  };
  const answers = checkLabels(inputObj.answers, "answers", outNames), candidates = checkLabels(inputObj.candidates, "candidates", []);
  if (inputObj.batch !== undefined && typeof inputObj.batch !== "boolean") fail("run input.batch must be a JSON boolean");
  const batch = inputObj.batch ?? false, clock: Clock = inputObj.at == null ? null : parseBigInt(inputObj.at, "run input.at");
  const context = made({ kind: "record", fields: [] }, []);

  const slotsObj = inputObj.slots === undefined ? {} : asObj(inputObj.slots, "run input.slots", iface.slots.map((s) => s.name));
  const colIndex = new Map<string, number>(), colNames: string[] = [];
  const assignments: Assignment[] = iface.slots.map((s) => {
    const list = slotsObj[s.name];
    if (!Array.isArray(list) || list.length === 0 || !list.every((x) => typeof x === "string")) fail(`missing or empty container list for slot "${s.name}" in run input.slots`);
    return [s.name, list.map((name) => { requireContainer(cfg, name); return colIndex.get(name) ?? (colIndex.set(name, colNames.length), colNames.push(name) - 1); })];
  });
  const revOverrides = new Map<string, number>();
  for (const spec of opts.get("--rev") ?? []) {
    const eq = spec.indexOf("=");
    if (eq <= 0 || eq === spec.length - 1) fail(`invalid --rev ${JSON.stringify(spec)} (expected <container>=<n>)`, 2);
    const name = spec.slice(0, eq), rawN = spec.slice(eq + 1);
    requireContainer(cfg, name);
    if (!colIndex.has(name)) fail(`--rev ${name} is not used by any slot in run input`);
    revOverrides.set(name, parsePosInt(rawN, `revision number for "${name}"`));
  }

  const store = colNames.length ? openStore(cfg, colNames) : null;
  try {
    const signer: CoverageSigner = { issuer: keys.issuer.signer, observer: keys.observer.signer }, revisions: Record<string, string> = {};
    const table: (RootColumn & ContextColumn)[] = store === null ? [] : colNames.map((name) => {
      const cid = requireContainer(cfg, name), info = requireRev(store, cid, name, revOverrides.get(name));
      revisions[name] = hexOf(info.revision);
      const opt = limits ? { limits } : {};
      return storeColumn(store, { name, source: cid.source, revision: info.revision, boundary: cid.boundary, trust: cfg.trust, ...opt }, signer);
    });
    const r = runReplay(sel.selection, args, answers, candidates, "replay", batch, clock, table, assignments, [], () => true, context, limits);
    if (!r.outcome.ok || r.record === null) fail(`run refused (${r.outcome.ok ? "incomplete" : r.outcome.reason}${r.outcome.ok ? " at root" : fmtSite(r.outcome.site)})${r.outcome.ok ? "" : whyOf(r.outcome)}`);
    const obs = r.outcome.observation, digestHex = hexOf(replayItemDigest(replayRecordReplay(r.record)));
    const obsJson = (kind: "answer" | "candidates") => Object.fromEntries(Array.from({ length: observationFields(obs, kind) }, (_, i) => { const f = observationField(obs, kind, i); return [f.label, formatValue(f.value)]; }));
    let exportedInfo: { file: string; digest: string; octets: number } | undefined;
    if (exportPath !== undefined) {
      const exp = exportReplay(r.record, () => true, limits);
      if (!exp.ok) fail(`exportReplay refused (${exp.reason})`);
      const abs = resolve(exportPath); writeExclusive(abs, exp.bytes);
      exportedInfo = { file: abs, digest: hexOf(exp.digest), octets: exp.bytes.length };
    }
    const pubLog = fromOut && pubsOut ? `, from ${fromOut.container}@${fromOut.rev} (${short(fromOut.revision)}), ${pubsOut.length} publication(s)` : "";
    process.stderr.write(`run: pin ${short(rootPin)}${pubLog}, revisions ${Object.entries(revisions).map(([k, v]) => `${k}=${short(v)}`).join(", ")}, digest ${short(digestHex)}${exportedInfo ? ` (exported ${exportedInfo.octets} octets)` : ""}\n`);
    const usage = ExecutionLimit.usage(r), high = usage.filter((u) => u.used > u.limit / 2);
    if (high.length > 0) process.stderr.write(`limit usage (>50%): ${high.map((u) => `${u.name} ${u.used}/${u.limit}`).join(", ")}\n`);
    const defOf = (k: keyof Limits) => baseLimits?.[k] ?? DEFAULT_LIMITS[k];
    const risk = usage.filter((u) => u.used > defOf(u.name) / 2);
    if (risk.length > 0) {
      const list = risk.map((u) => `${u.name} ${u.used}/${defOf(u.name)}`).join(", ");
      process.stderr.write(`warning: ${list} exceeds half of default; verify under default limits may refuse this export (set verifyLimits)\n`);
    }
    return { programPin: hexOf(rootPin), ...(fromOut ? { from: fromOut, publications: pubsOut } : {}), revisions, digest: digestHex, result: { answer: obsJson("answer"), candidates: obsJson("candidates") }, ...(exportedInfo === undefined ? {} : { export: exportedInfo }) };
  } finally { store?.close(); }
}

/** Loads a chapter 16 Replay export and prepares offline verification inputs without running verifyReplay yet. */
function loadExport(filePath: string, cfg: Config, limits?: Limits) {
  const idx = indexDeliveries([readBin(resolve(filePath), "export file", limits)], undefined, undefined, limits);
  if (!idx.ok) fail(`export file (${filePath}) is not a valid chapter 16 file: ${idx.reason}`);
  const replays = idx.index.allOf("replay");
  if (replays.length !== 1) fail(`export file (${filePath}) must contain exactly 1 Replay item, found ${replays.length}`);
  const digest = replays[0]!.digest, resolved = resolveReplayItems(digest, idx.index);
  if (!resolved.ok) fail(`export file (${filePath}): ${resolved.reason}`);
  const { items } = resolved, rootPin = invocationPin(items.invocation);
  const pubChoices: PublicationChoice[] = Array.from({ length: invocationPublications(items.invocation) }, (_, i) => {
    const p = invocationPublication(items.invocation, i), hit = idx.index.lookup(p.ref);
    if (hit.length !== 1) fail(`export file (${filePath}) lacks publication ${short(p.ref)}`);
    let cur = rootPin;
    for (const step of p.importPath) {
      const h = idx.index.lookup(cur)[0], cp = h === undefined ? null : checkProgram(h.bytes, limits);
      if (cp === null) fail(`export file (${filePath}) lacks program ${short(cur)}`);
      if (!cp.ok) fail(`export file (${filePath}) program ${short(cur)} refused: ${cp.reason}${siteOf(cp)}${whyOf(cp)}`);
      cur = programImport(cp.plan, Number(step)).pin;
    }
    return [p.importPath, p.ref, cur, hit[0]!.bytes];
  });
  const sel = selectPublications(rootPin, (pin) => idx.index.lookup(pin).map((x) => x.bytes), pubChoices, limits);
  if (!sel.ok) fail(`export file (${filePath}) program closure failed: ${sel.reason}${siteOf(sel)}${whyOf(sel)}`);
  const graph = selectionGraph(sel.selection), iface = programInterface(graphProgram(graph, 0));
  const revByName = new Map(Array.from({ length: evaluationRevisions(items.evaluation) }, (_, i) => { const r = evaluationRevision(items.evaluation, i); return [r.name, r.revision] as const; }));
  const colIndex = new Map<string, number>(), table: RootColumn[] = [], assignments: Assignment[] = [];
  for (let s = 0; s < invocationSlots(items.invocation); s += 1) {
    const cols: number[] = [];
    for (let j = 0; j < invocationComponents(items.invocation, s); j += 1) {
      const c = invocationComponent(items.invocation, s, j);
      if (!sameBytes(c.trust.authority, cfg.trust.authority) || !sameBytes(c.trust.choice, cfg.trust.choice)) {
        fail(`export (${filePath}) trust "${textOf(c.trust.authority)}"/${hexOf(c.trust.choice)} does not match config trust "${textOf(cfg.trust.authority)}"/${hexOf(cfg.trust.choice)}`);
      }
      let ci = colIndex.get(c.name);
      if (ci === undefined) {
        const rev = revByName.get(c.name) ?? fail(`missing revision for component "${c.name}" in evaluation`);
        ci = table.length; colIndex.set(c.name, ci);
        table.push({ name: c.name, source: c.source, revision: rev, boundary: c.boundary, cutoffs: c.cutoffs.map(([op, t, u]) => [Number(op), t, u] as const), generation: GENERATION, profile: PROFILE, trust: { authority: cfg.trust.authority, choice: cfg.trust.choice } });
      }
      cols.push(ci);
    }
    assignments.push([iface.slots[s]!.name, cols]);
  }
  const restrictions: Restriction[] = Array.from({ length: invocationRestrictions(items.invocation) }, (_, i) => {
    const r = invocationRestriction(items.invocation, i);
    return [r.callPath.map(Number), Number(r.slot), r.retained.map((e): Retained => "name" in e ? [Number(e.parent), colIndex.get(e.name) ?? 0] : [Number(e.parent)])];
  });
  const at = invocationAt(items.invocation), pinMap = new Map<string, RosterEntry[]>(), reqCount = evaluationRequests(items.evaluation);
  let unaccepted = false, missingIssuer = false;
  for (let p = 0; p < reqCount; p += 1) {
    const er = evaluationRequest(items.evaluation, p), col = table[colIndex.get(er.name) ?? -1];
    if (col === undefined) continue;
    const req = {
      generation: col.generation, profile: col.profile, source: col.source, revision: evaluationRevision(items.evaluation, er.revision).revision,
      boundary: col.boundary, cutoffs: col.cutoffs, at, index: er.index, key: er.key,
    };
    const q = makeRequest(req, limits);
    if (!q.ok) continue;
    let answered = false;
    pinMap.set(`${er.name}\0${hexOf(encodeRequest(q.request))}`, cfg.trust.accepted.map((acc) => {
      const hit = er.authorities.find((a) => sameBytes(a.issuer, acc.issuer));
      if (hit === undefined) missingIssuer = true;
      else {
        const obs = idx.index.lookup(hit.observation)[0];
        if (obs === undefined || obs.outcome.kind !== "body" || sameBytes(obs.outcome.body.author, acc.observer)) answered = true;
      }
      return { issuer: acc.issuer, pin: hit === undefined ? null : { observer: acc.observer, observation: hit.observation } };
    }));
    if (!answered) unaccepted = true;
  }
  const args: [string, Value][] = Array.from({ length: identityArguments(items.invocation) }, (_, i) => [iface.parameters[i]!.name, identityArgument(items.invocation, i)]);
  const revisions = Object.fromEntries([...revByName.entries()].map(([k, rv]) => [k, hexOf(rv)]));
  const publications = pubChoices.map(([path, ref, pin]) => ({ path: path.map(Number), pin: hexOf(pin), ref: hexOf(ref) }));
  const outputs = exportOutputs(items.basis);
  return {
    filePath, fileDigest: hexOf(idx.intake.deliveries[0]!.digest), members: idx.intake.deliveries[0]!.members, requests: reqCount,
    digest, items, graph, revisions, publications, outputs, index: idx.index,
    verify: () => {
      const v = verifyReplay(
        digest, items.replay, items.evaluation, items.basis, items.invocation, sel.selection, args,
        outputs.filter((o) => o.kind === "answer").map((o) => o.label),
        outputs.filter((o) => o.kind === "candidates").map((o) => o.label),
        invocationLevel(items.invocation), invocationBatch(items.invocation), at, table, assignments, restrictions,
        () => true, evaluationContext(items.evaluation),
        (col, q) => pinMap.get(`${table[col]!.name}\0${hexOf(encodeRequest(q))}`) ?? null,
        (ref) => { const h = idx.index.lookup(ref); return h.length === 0 ? null : h.map((x) => x.bytes); },
        (pos) => heldAt(items.basis, pos, idx.index, undefined, limits),
        limits,
      );
      if (!v.ok) fail(unaccepted
        ? `verification failed for replay ${short(digest)} in ${filePath}: no coverage authority accepted by config.trust.accepted answered`
        : `verification failed for replay ${short(digest)} in ${filePath}` +
          (missingIssuer ? ": missing observation for an issuer in config.trust.accepted" : ""));
    },
  };
}
function verifyExport(filePath: string, cfg: Config, limits?: Limits) { const loaded = loadExport(filePath, cfg, limits); loaded.verify(); return loaded; }

function cmdVerify(opts: Map<string, string[]>, limits?: Limits): unknown {
  const filePath = opts.get("--file")?.[0] ?? fail("missing required --file <export.cbor>", 2);
  const cfg = loadConfig(opts.get("--config")?.[0], {}), lim = opLimits(cfg.verifyLimits, limits, "verify limits");
  const loaded = verifyExport(filePath, cfg, lim);
  process.stderr.write(`VERIFIED replay ${short(loaded.digest)} (${loaded.members} members, ${loaded.requests} requests, ${loaded.publications.length} publications)\n`);
  return { verified: true, fileDigest: loaded.fileDigest, replay: hexOf(loaded.digest), programPin: hexOf(invocationPin(loaded.items.invocation)), publications: loaded.publications, revisions: loaded.revisions, requests: loaded.requests, members: loaded.members };
}

function cmdCompare(opts: Map<string, string[]>, limits?: Limits): unknown {
  const oneOpt = (flag: string) => { const vs = opts.get(flag); if (vs !== undefined && vs.length > 1) fail(`option ${flag} may be given at most once`, 2); return vs?.[0]; };
  const configPath = oneOpt("--config") ?? fail("missing required --config <file>", 2);
  const afterConfigPath = oneOpt("--after-config");
  const beforePath = oneOpt("--before") ?? fail("missing required --before <export.cbor>", 2);
  const afterPath = oneOpt("--after") ?? fail("missing required --after <export.cbor>", 2);
  const verdictOpt = oneOpt("--verdict"), supportOpt = oneOpt("--support");
  if (verdictOpt !== undefined && verdictOpt.length === 0) fail("--verdict must be nonempty", 2);
  if (supportOpt !== undefined && supportOpt.length === 0) fail("--support must be nonempty", 2);
  if (verdictOpt !== undefined && supportOpt !== undefined && verdictOpt === supportOpt) fail("--verdict and --support must name distinct outputs", 2);
  const cfg = loadConfig(configPath, {}), afterCfg = afterConfigPath === undefined ? cfg : loadConfig(afterConfigPath, {});
  // Chapter 15 §2. Verify each roster separately. Shared work must respect both readers' limits.
  const caps = afterCfg === cfg ? cfg.verifyLimits : Object.fromEntries((Object.keys(DEFAULT_LIMITS) as (keyof Limits)[]).map(k => {
    const fallback = limits?.[k] ?? DEFAULT_LIMITS[k];
    return [k, Math.min(cfg.verifyLimits?.[k] ?? fallback, afterCfg.verifyLimits?.[k] ?? fallback)];
  }));
  const lim = opLimits(caps, limits, "verify limits");
  const before = loadExport(beforePath, cfg, lim), after = loadExport(afterPath, afterCfg, lim);
  const bRes = projectBasis(before.items.basis, "candidates", lim), aRes = projectBasis(after.items.basis, "candidates", lim);
  const shapeHint = "compare requires a verdict output Set({question: Q, verdict: V}) (--verdict)"
    + " and a support output Set({question: Q, verdict: V, witness: W}) (--support)";
  const refuseMissing = (s: ReturnType<typeof loadExport>, which: string, flag: string, kind: "answer" | "candidates", label: string): never => {
    let ok = false; try { s.verify(); ok = true; } catch (e) { if (!(e instanceof CliError)) throw e; }
    const n = s.outputs.filter((o) => o.kind === kind).length;
    const detail = ok ? `available: ${s.outputs.map((o) => o.label).join(", ") || "none"}` : `${n} ${kind} output(s)`;
    fail(`unknown ${flag} ${safeName(label)} in ${which} export (${detail})`);
  };
  const pickLabel = (flag: string, kind: "answer" | "candidates", given: string | undefined) => {
    const bKind = before.outputs.filter((o) => o.kind === kind);
    const label = given ?? (bKind.length === 1 ? bKind[0]!.label
      : fail(`missing ${flag} <label> (before export has ${bKind.length} ${kind} output(s); ${shapeHint})`, 2));
    if (!before.outputs.some((o) => o.label === label)) refuseMissing(before, "before", flag, kind, label);
    if (!after.outputs.some((o) => o.label === label)) refuseMissing(after, "after", flag, kind, label);
    return label;
  };
  const verdictLabel = pickLabel("--verdict", "answer", verdictOpt), supportLabel = pickLabel("--support", "candidates", supportOpt);
  if (verdictLabel === supportLabel) fail("--verdict and --support must name distinct outputs", 2);
  before.verify(); after.verify();
  const unit = "witness", bPin = invocationPin(before.items.invocation), aPin = invocationPin(after.items.invocation);
  const side = (pin: Uint8Array, res: PortableResult): SupportSideInput => ({ expectedPin: pin, verdictLabel, supportLabel, unit, actualPin: pin, observation: res });
  const report = compareSupport(side(bPin, bRes), side(aPin, aRes), lim), outcome = supportOutcome(report);
  if (outcome !== "changes") {
    if (outcome === "incompatible-comparison") {
      const sh = (outs: readonly ExportOutput[], l: string) => formatType(inspectValue(outs.find((o) => o.label === l)!.value).type);
      const desc = (tag: string, outs: readonly ExportOutput[]) =>
        `${tag} --verdict ${safeName(verdictLabel)} = ${sh(outs, verdictLabel)}, --support ${safeName(supportLabel)} = ${sh(outs, supportLabel)}`;
      fail(`cannot compare exports: incompatible-comparison: compare requires verdict output Set({question: Q, verdict: V}) and support output `
        + `Set({question: Q, verdict: V, witness: W}) with matching field types across both exports; `
        + `got ${desc("before", before.outputs)}; ${desc("after", after.outputs)}`);
    }
    fail(`cannot compare exports: ${outcome}`);
  }
  const changes = Object.fromEntries(SUPPORT_CHANGES.map((name) => [name, formatValue(supportChange(report, name))]));
  const remV = supportChange(report, "removedVerdicts"), remS = supportChange(report, "removedSupport");
  const addV = supportChange(report, "addedVerdicts"), addS = supportChange(report, "addedSupport");
  const needCalc = setSize(remV) > 0 || setSize(remS) > 0 || setSize(addV) > 0 || setSize(addS) > 0;
  const afterCalc = needCalc ? calculateExport(after.items.basis, after.graph, lim) : undefined;
  const withdrawals = findWithdrawals(before, after, verdictLabel, supportLabel, remV, remS, afterCalc, lim);
  const additions = findAdditions(before.index, after, verdictLabel, supportLabel, addV, addS, afterCalc, lim);
  const wLog = withdrawals.length === 0 ? "" : `; withdrawn: ${withdrawals.map((w) => `${w.withdrawn} by ${w.by}`).join(", ")}`;
  const aLog = additions.length === 0 ? "" : `; added: ${additions.map((a) => a.added).join(", ")}`;
  process.stderr.write(`compare: changes (${SUPPORT_CHANGES.map((k) => `${k}=${(changes[k] as unknown[]).length}`).join(", ")})${wLog}${aLog}\n`);
  return { before: { file: resolve(beforePath), replay: hexOf(before.digest), programPin: hexOf(bPin), revisions: before.revisions }, after: { file: resolve(afterPath), replay: hexOf(after.digest), programPin: hexOf(aPin), revisions: after.revisions }, verdictLabel, supportLabel, unit, outcome, reportDigest: hexOf(supportDigest(report)), changes, ...(withdrawals.length === 0 ? {} : { withdrawals }), ...(additions.length === 0 ? {} : { additions }) };
}

function cmdExplain(opts: Map<string, string[]>, limits?: Limits): unknown {
  const cfg = loadConfig(opts.get("--config")?.[0], {}), lim = opLimits(cfg.verifyLimits, limits, "verify limits");
  const filePath = opts.get("--file")?.[0] ?? fail("missing required --file <export.cbor>", 2);
  const loaded = verifyExport(filePath, cfg, lim), calc = calculateExport(loaded.items.basis, loaded.graph, lim);
  const outs = exportOutputs(loaded.items.basis, calc), avail = outs.map((o) => o.label);
  const outName = opts.get("--output")?.[0] ?? (avail.length === 1 ? avail[0]! : fail(`missing --output <label> (available: ${avail.join(", ")})`, 2));
  const res = outs.find((o) => o.label === outName) ?? fail(`unknown output ${safeName(outName)} (available: ${avail.join(", ")})`);
  const inspected = inspectValue(res.value), outRows = inspected.value as readonly ValueInput[], rowRaw = opts.get("--row")?.[0] ?? "0";
  if (!/^[0-9]+$/.test(rowRaw)) fail(`invalid --row ${JSON.stringify(rowRaw)} (must be a non-negative integer)`, 2);
  const rowIndex = Number(rowRaw);
  if (rowIndex >= outRows.length) fail(`row ${rowIndex} out of range for output "${outName}" (${outRows.length} rows)`);
  const { reads, refs } = traceOutputRow(calc, loaded.graph, loaded.items.basis, res.output, rowIndex);
  const rowType = (inspected.type as { readonly of: ValueType }).of;
  process.stderr.write(`explain ${outName}[${rowIndex}]: ${reads.length} read(s), ${reads.reduce((n, r) => n + r.contributors.length, 0)} contributor(s), ${refs.length} assertion ref(s)\n`);
  return { file: resolve(filePath), replay: hexOf(loaded.digest), output: outName, rowIndex, row: formatTyped(rowType, outRows[rowIndex]!), reads, refs };
}

// --- Help & dispatch ---

const HELP = `rhizomatic — alg 2 local store and offline file exchange CLI

Commands:
  keys     --out <file>
           Create disposable REHEARSAL Ed25519 keys (author, issuer, observer), mode 0600,
           outside SQLite. Refuses to overwrite existing files.
  import   --config <json> --container <name> (--draft <json> [--roles <json>] [--allow-withdrawn | --sync [--dry-run] [--allow-mass-withdrawal]] |
           --file <cbor>)
           Sign and ADD a JSON draft (exits 3 on withdrawn match unless --allow-withdrawn), or import a ch. 16 file. --sync signs with the draft's author
           key, acts only on non-"negates"/non-"rhizomatic.*" head roles (refuses those; use author/publish for rhizomatic.*), and refuses empty files or
           withdrawing 2 or more that are half or more, or > 10 that are > 20%, of this author's standing non-reserved assertions unless
           --allow-mass-withdrawal is passed (look at the plan with --dry-run first).
  list     --config <json> [--container <name> [--rev <n>] (--count | --dump [--role <role>] [--author <key>] [--limit <n>])]
           List configured containers and revisions, or count/dump standing assertions (no default --limit; --limit cutting rows prints them and exits 4).
  describe <program.cbor>
           Print a program's pin, parameters (with types), slots (indexed/batch), outputs, imports.
  author   --spec <json> --out <cbor> | --reference | --spec <json> --expand | --spec <json> --drafts <json-out> --program-id <text> [--against <container> --config <json> [--rev <n>] [--authors <key,...>]]
           Validate and encode a JSON program description (with optional "records" section) to CBOR or assertion
           drafts (refuses overwrite), expand records with --expand, revise a published program with --against,
           or print the JSON reference of operations, enums, row shapes, records, compare and index schemas.
  publish  --config <json> --container <name> --program-id <text> [--rev <n>] [--authors <key,...>] [--dry-run]
           Gather & assemble declarations (default rev: head; default --authors: "author" in keys.json), sign and import one idempotent publication. --dry-run writes nothing (reports wouldCreate).
  run      --config <json> (--program <cbor> | --pin <64-hex> --from <container>[@<rev>] --publisher <key>... [--publication <ref>]...) --input <json> [--rev <container>=<n>]... [--export <cbor>]
           Run across one or more containers (union or multi-slot), no store writes. Default rev: head. With --pin, --publisher is required (repeatable; default accepts none; normally lowercase 64-hex, or a key name in your own key file); --publication is repeatable and picks a candidate for whichever pin (root or import) it publishes. Signs coverage with keys.json (every store reader needs it). --export refuses overwrite.
  verify   --config <json> --file <export.cbor>
           Verify a Replay export offline (config needs "trust" only; never opens store or keys).
  compare  --config <json> [--after-config <json>] --before <export.cbor> --after <export.cbor> [--verdict <l>] [--support <l>]
           Verify each export and compare verdicts and support. Support changes cover only continuing question and verdict pairs.
  explain  --config <json> --file <export.cbor> [--output <label>] [--row <index>]
           Verify export under config trust and trace one result row to reads, contributors and Refs.

Keys: every key created by "keys" or shown in the TypeScript guide is a disposable REHEARSAL key anyone can use.
  To add a named key (e.g. curator J) to keys.json, add "<name>": { "seed": "<64-hex>" } (optional "public").
Roles & shipped programs (typescript/programs/): the store holds any role; programs define meaning.
  one.cbor / two.cbor (imports policy.cbor): res/lab holds O1 (elapsedMs at pos 1); eng/engineering holds
  E (limitSeconds at pos 0); eng/maps holds measurement (pos 0) & budget (pos 1); changes holds negates (pos 0);
  mappings & withdrawals signed by curator J=3d4017c3...; outputs: verdicts, support.
  connect.cbor / loose.cbor: maps/negates on slots catalog, tools. census.cbor: batch slot u.
Lossless JSON (breaking for readers of answer JSON): bool, text and safe integers stay plain JSON; every other
  scalar value (entity, ref, key, time, non-safe or rational number, bytes, external, occurrence) and every target
  prints as {"kind", ...} matching drafts (entity keeps "name" hex and adds "text" when clean UTF-8; numbers use
  "numerator"/"denominator"; times use "microseconds"). Options print as null or {"some":...}; records as objects;
  sets/lists/tuples as arrays. Every printed value parses back as an argument in --input. No env vars or default trust.
Config (--config; verify/compare/explain need only "trust"; "limits" for run/publish/author --against, "verifyLimits" for verify/compare/explain):
  { "store": "./lab.sqlite", "keys": "./keys.json", "containers": { "eng": { "source": "eng", "boundary": "01" } },
    "trust": { "authority": "reader", "choice": "01", "accepted": [{ "issuer": "<64-hex>", "observer": "<64-hex>" }] } }
Draft (--draft array; ADDS assertions; author & optional cosigners name keys in keys.json):
  [{ "author": "author", "authored": 1700000000000000, "cosigners": ["observer"],
     "pointers": [{ "role": "limitSeconds", "target": { "kind": "number", "numerator": 4, "denominator": 5 }, "context": null }] }]
  Targets: bool, number (numerator, denominator!=0), text, bytes (media, contents hex), time ({"kind":"time","microseconds":...}),
  entity (name hex or text UTF-8), ref (address 64-hex), key (key 64-hex), external (scheme, locator, version), occurrence (address, position).
Output: results go to stdout as JSON only; messages and warnings go to stderr.
Run input (--input; example for one.cbor with O1 in res and E, mappings in eng):
  { "imports": ["./policy.cbor"], "arguments": { "report": "<64-hex>", "budget": "<64-hex>", "g": { ... } },
    "slots": { "lab": ["res"], "engineering": ["eng"], "maps": ["eng"], "changes": ["eng", "res"] },
    "answers": ["verdicts"], "candidates": ["support"], "batch": false, "at": null }
`;

const FLAGS: Readonly<Record<string, readonly string[]>> = {
  keys: ["--out"],
  list: ["--config", "--container", "--rev", "--count", "--dump", "--role", "--author", "--limit"],
  import: ["--config", "--container", "--draft", "--file", "--roles", "--allow-withdrawn", "--sync", "--dry-run", "--allow-mass-withdrawal"],
  author: ["--spec", "--out", "--expand", "--drafts", "--program-id", "--against", "--config", "--rev", "--authors"],
  publish: ["--config", "--container", "--program-id", "--rev", "--authors", "--dry-run"], verify: ["--config", "--file"],
  run: ["--config", "--program", "--pin", "--from", "--publisher", "--publication", "--input", "--rev", "--export"],
  compare: ["--config", "--after-config", "--before", "--after", "--verdict", "--support"],
  explain: ["--config", "--file", "--output", "--row"],
};

const EXAMPLES: Readonly<Record<string, string>> = {
  keys: "rhizomatic keys --out ./keys.json",
  import: "rhizomatic import --config ./config.json --container lab --draft ./draft.json",
  list: "rhizomatic list --config ./config.json",
  describe: "rhizomatic describe ./program.cbor",
  author: "rhizomatic author --spec ./prog.json --out ./prog.cbor",
  publish: "rhizomatic publish --config ./config.json --container director --program-id alert",
  run: "rhizomatic run --config ./config.json --program ./prog.cbor --input ./in.json --export ./out.cbor",
  verify: "rhizomatic verify --config ./verify.json --file ./out.cbor",
  compare: "rhizomatic compare --config ./verify.json --before ./r1.cbor --after ./r2.cbor --verdict verdicts --support support",
  explain: "rhizomatic explain --config ./verify.json --file ./out.cbor --output support --row 0",
};
function commandHelp(cmd: string): string | null {
  if (!Object.hasOwn(EXAMPLES, cmd)) return null;
  const lines = HELP.split("\n"), start = lines.findIndex((l) => l.startsWith(`  ${cmd} `) || l === `  ${cmd}`);
  if (start < 0) return null;
  let end = start + 1;
  while (end < lines.length && lines[end]!.startsWith("   ")) end += 1;
  const usage = lines.slice(start, end).map((l) => l.trim()).join("\n  ");
  const opts = cmd === "describe" ? "<program.cbor>" : (FLAGS[cmd] ?? []).join(" ");
  const extra = cmd === "run"
    ? "\nLimits (stop hostile or oversized input before exhausting the machine; called programs share the budget of the run that calls them):\n"
      + `${ExecutionLimit.table()}\n`
      + "Optional config \"limits\": { \"<name>\": <positive integer> } lets an operator set limits (below or above default, up to each ceiling)\n"
      + "  for local run, publish, and author --against. It applies to everything those commands read, including programs or data written by\n"
      + "  another party or passed on the command line; hostile input can then use up to the value set. Ceilings bound typing errors, not\n"
      + "  memory (~100 KB/assertion; runs near a ceiling can hit a Node OOM abort with no export). Config \"limits\" never applies to verify,\n"
      + "  compare, explain, or import. Exports made under raised limits can be refused by verify under defaults (on size, nesting, candidates,\n"
      + "  or other work limits); verify can need more than the run did (up to about twice in the case measured), so copying \"limits\" into\n"
      + "  \"verifyLimits\" may not be enough, and a run past half of default candidates, suppliedOctets, or keyColumns can write an export that\n"
      + "  default verify refuses. The verifier sets separate \"verifyLimits\" to decide how much work to spend on a file from elsewhere.\n"
      + "  Non-default limits print one stderr line; exceeding half of a default limit prints a verify warning naming verifyLimits.\n"
      + "Usage line (>50%) reports the evaluation budget only; it omits separate budgets for program check, --input parsing, publication lookup and\n"
      + "  item sizing (so itemOctets, valueNodes, suppliedOctets or outputOctets there may not appear). To stay under a limit: pass fewer keys per\n"
      + "  read or split a slot (keyColumns); shorten call chains/nesting (callInstances, depth); use smaller input sets or split the program\n"
      + "  (steps, runNodes, valueNodes, itemOctets, outputOctets, candidates, suppliedOctets); use smaller big integers (arithmetic).\n"
      + "\nProofs: a stored proof whose signature does not verify is ignored by the proof index, as the spec requires; commands that read it warn on\n"
      + "  stderr with the container, counts, and up to 5 Refs with their first role. An assertion with no other valid proof by its author is treated\n"
      + "  as unsigned, and a withdrawal resting on such a proof does not count (what it withdrew stands). With \"signed\": true and \"missing\": true,\n"
      + "  such an assertion also appears as \"unsigned\" in <name>_missing, which today cannot tell no proof from a proof that did not verify.\n"
    : cmd === "verify" || cmd === "compare" || cmd === "explain"
      ? "\nChecker limits: optional config \"verifyLimits\": { \"<name>\": <positive integer> } (same names and ceilings as \"limits\") lets the\n"
        + "  verifier decide how much work to spend on a file from elsewhere; a hostile export can cost up to the value set, while defaults spend\n"
        + "  little. verify can need more than the run did (up to about twice in the case measured), so copying \"limits\" into \"verifyLimits\" may\n"
        + "  not be enough; a run past half of default candidates, suppliedOctets, or keyColumns can write an export that default verify refuses.\n"
        + "  Config \"limits\" is ignored here; non-default checker limits print one stderr line.\n"
        + (cmd === "compare" ? "  --after-config selects independent trust for --after. Both files use the stricter limit for each resource.\n" : "")
    : cmd === "import" ? "\nFractions in drafts are reduced on the way in (gcd, sign on the numerator), so 18/1000 is stored and printed as 9/500."
      + " Canonical files passed to --file are not changed: unreduced fractions in canonical bytes stay refused.\n" : "";
  const out = "Output: results go to stdout as JSON only; messages and warnings go to stderr.";
  return `Usage:\n  rhizomatic ${usage}\nOptions: ${opts}\nExample:\n  ${EXAMPLES[cmd]}\n${out}\n${extra}`;
}

const BOOL_FLAGS = new Set(["--dry-run", "--expand", "--sync", "--allow-withdrawn", "--allow-mass-withdrawal", "--count", "--dump"]);
const HANDLERS: Readonly<Record<string, (opts: Map<string, string[]>, limits?: Limits) => unknown>> = {
  keys: cmdKeys, list: cmdList, import: cmdImport, author: cmdAuthor, publish: cmdPublish, run: cmdRun, verify: cmdVerify, compare: cmdCompare, explain: cmdExplain,
};
export function runCli(argv: readonly string[], limits?: Limits): 0 | ExitCode {
  if (argv.length === 0 || argv[0] === "--help" || argv[0] === "-h") { process.stdout.write(HELP); return 0; }
  const cmd = argv[0]!;
  if (argv.includes("--help") || argv.includes("-h")) {
    const sub = commandHelp(cmd);
    if (sub !== null) { process.stdout.write(sub); return 0; }
    process.stderr.write(`unknown command ${safeName(cmd)}\nRun with --help for usage.\n`); return 2;
  }
  const prevPending = pendingSkipped; pendingSkipped = { entries: [], cfg: null, active: [] };
  try {
    let result: unknown;
    if (cmd === "describe") {
      if (argv.length !== 2 || argv[1]!.startsWith("-")) fail("usage: describe <program.cbor>", 2); result = cmdDescribe(argv[1], limits);
    }
    else if (cmd === "author" && argv.includes("--reference")) { if (argv.length !== 2) fail("usage: author --reference", 2); result = authorReference(); }
    else {
      const allowed = FLAGS[cmd];
      if (allowed === undefined) { process.stderr.write(`unknown command ${safeName(cmd)}\nRun with --help for usage.\n`); return 2; }
      const opts = new Map<string, string[]>();
      for (let i = 1; i < argv.length;) {
        const a = argv[i]!; if (!allowed.includes(a)) fail(`unknown option ${JSON.stringify(a)} for "${cmd}"`, 2);
        if (BOOL_FLAGS.has(a)) { opts.set(a, ["true"]); i += 1; continue; }
        const v = argv[i + 1]; if (v === undefined || v.startsWith("--")) fail(`option ${a} requires a value`, 2);
        const list = opts.get(a) ?? []; list.push(v); opts.set(a, list); i += 2;
      }
      result = HANDLERS[cmd]!(opts, limits);
    }
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`); return 0;
  } catch (e) {
    if (e instanceof CliError) {
      if (e.result !== undefined) process.stdout.write(`${JSON.stringify(e.result, null, 2)}\n`);
      process.stderr.write(`error: ${e.message}\n`); return e.code;
    }
    const i = interruption(e);
    process.stderr.write(i !== null ? `interrupted (${i.kind}): ${i.message}\n` : `error: ${msg(e)}\n`);
    return i !== null ? 2 : 1;
  } finally {
    const p = pendingSkipped; pendingSkipped = prevPending;
    if (p.cfg !== null && p.entries.length > 0) warnBadProofs(p.entries, p.cfg, p.active);
  }
}

if (process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = runCli(process.argv.slice(2));
}
