// The Rhizomatic tour: a narrated, interactive walk through the format. Every widget on this
// page runs the real, tested library — the same code that passes the conformance vectors.
// This file is DOM glue only. The logic lives in tour-logic.ts; all semantics come from the
// packages under packages/.

import { claimsToJson } from "../../packages/algebra/src/delta/json-profile.js";
import { syncBoth } from "../../packages/peer/src/federation/peer.js";
import { resolveView, type View } from "../../packages/algebra/src/resolve-kernel/resolution.js";
import { DeltaSet, makeDelta } from "../../packages/algebra/src/delta/set.js";
import {
  ANAKIN,
  ROOT,
  SCHEMAS,
  atomBytes,
  atomClaims,
  historyText,
  hviewAt,
  makeDerivation,
  makeWorldA,
  makeWorldB,
  okStr,
  packRoundTrip,
  paneFor,
  parseValue,
  perspectiveClaims,
  retract,
  runConformance,
  runRustConformance,
  shuffledReplay,
  valueOf,
  type RustResponse,
  type RustWitness,
  type TourVectors,
} from "./tour-logic.js";

// The committed conformance vectors, bundled in at build time. CI's docs-freshness gate
// rebuilds this bundle, so the page can never drift from the vectors the witnesses pass.
import keysJson from "../../../../vectors/keys/keys.json" with { type: "json" };
import deltasJson from "../../../../vectors/l0-delta/deltas.json" with { type: "json" };
import signedJson from "../../../../vectors/l0-delta/deltas-signed.json" with { type: "json" };
import setDigestJson from "../../../../vectors/l0-delta/set-digest.json" with { type: "json" };
import evalBasicJson from "../../../../vectors/l1-eval/eval-basic.json" with { type: "json" };
import evalHviewJson from "../../../../vectors/l1-eval/eval-hview.json" with { type: "json" };
import evalExpandJson from "../../../../vectors/l1-eval/eval-expand.json" with { type: "json" };
import evalResolveJson from "../../../../vectors/l1-eval/eval-resolve.json" with { type: "json" };
import evalHolesJson from "../../../../vectors/l1-eval/eval-holes.json" with { type: "json" };
import evalAliasedJson from "../../../../vectors/l1-eval/eval-aliased.json" with { type: "json" };

const VECTORS: TourVectors = {
  keys: keysJson,
  deltas: deltasJson,
  signed: signedJson,
  setDigest: setDigestJson,
  evalBasic: evalBasicJson,
  evalHview: evalHviewJson,
  evalExpand: evalExpandJson,
  evalResolve: evalResolveJson,
  evalHoles: evalHolesJson,
  evalAliased: evalAliasedJson,
};

// --- DOM helpers --------------------------------------------------------------------------------

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: Array<Node | string>
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else node.setAttribute(k, v);
  }
  node.append(...children);
  return node;
}

const $ = (id: string): HTMLElement => document.getElementById(id)!;

function labeled(text: string, input: HTMLElement): HTMLElement {
  return el("label", { class: "field" }, el("span", {}, text), input);
}

function flash(node: HTMLElement): void {
  node.classList.remove("flash");
  void node.offsetWidth; // restart the animation
  node.classList.add("flash");
}

// --- §1 the atom: a live delta builder -----------------------------------------------------------

function widgetAtom(): void {
  const host = $("w-atom");
  const author = el("input", { value: "alice" });
  const ts = el("input", { value: "1", type: "number" });
  const entity = el("input", { value: "movie:blade_runner" });
  const role = el("input", { value: "movie" });
  const prop = el("input", { value: "director" });
  const val = el("input", { value: "Ridley Scott" });

  const claimsOut = el("pre", { class: "code" });
  const bytesOut = el("div", { class: "bytes mono" });
  const bytesMeta = el("div", { class: "meta" });
  const idOut = el("div", { class: "id mono" });
  const rustLine = el("div", { class: "meta", style: "margin-top:0.5em" });
  const err = el("div", { class: "error" });

  const render = (): void => {
    const claims = atomClaims({
      author: author.value,
      timestamp: Number(ts.value),
      entity: entity.value,
      role: role.value,
      prop: prop.value,
      value: val.value,
    });
    claimsOut.textContent = JSON.stringify(claimsToJson(claims), null, 2);
    try {
      const { hex, id } = atomBytes(claims);
      bytesOut.textContent = hex.replace(/(..)/g, "$1 ").trimEnd();
      bytesMeta.textContent = `${hex.length / 2} bytes of canonical CBOR — this IS the wire format`;
      idOut.textContent = id;
      err.textContent = "";
      flash(idOut);
      if (RUST !== null) {
        const r = RUST.call({ op: "canonical", claims: claimsToJson(claims) });
        const agree = okStr(r, "hex") === hex && okStr(r, "id") === id;
        rustLine.textContent = agree
          ? `🦀 the Rust witness (compiled to WebAssembly, also on this page) just computed the same ${hex.length / 2} bytes and the same id — two languages, zero coordination`
          : `🦀 RUST DISAGREES: ${r.err ?? "different bytes"} — this would be a P0 parity bug`;
        rustLine.className = agree ? "meta" : "error";
      } else {
        rustLine.textContent = rustFailed
          ? "(the Rust WASM witness couldn't load in this browser — CI still enforces byte parity)"
          : "loading the Rust witness (WASM)…";
      }
    } catch (e) {
      bytesOut.textContent = "—";
      bytesMeta.textContent = "";
      idOut.textContent = "—";
      rustLine.textContent = "";
      err.textContent = `the format refuses this delta: ${(e as Error).message}`;
    }
  };

  host.append(
    el(
      "div",
      { class: "controls" },
      labeled("author", author),
      labeled("timestamp", ts),
      labeled("entity", entity),
      labeled("its role", role),
      labeled("property (context)", prop),
      labeled("value", val),
    ),
    el("div", { class: "panel-title" }, "the claims, as data (JSON debug profile)"),
    claimsOut,
    el("div", { class: "panel-title" }, "canonical bytes"),
    bytesOut,
    bytesMeta,
    el("div", { class: "panel-title" }, "content-derived identity (blake3-256 multihash)"),
    idOut,
    rustLine,
    err,
  );
  for (const i of [author, ts, entity, role, prop, val]) i.addEventListener("input", render);
  rustReady.push(render);
  render();
}

// --- §2 every pointer is a perspective -------------------------------------------------------------

function widgetPerspectives(): void {
  const host = $("w-perspectives");
  const leftId = el("input", { value: "movie:blade_runner" });
  const leftCtx = el("input", { value: "director" });
  const rightId = el("input", { value: "person:ridley_scott" });
  const rightCtx = el("input", { value: "movies" });

  const deltaOut = el("pre", { class: "code" });
  const idOut = el("div", { class: "meta mono" });
  const leftPane = el("pre", { class: "code" });
  const rightPane = el("pre", { class: "code" });
  const leftTitle = el("div", { class: "panel-title" });
  const rightTitle = el("div", { class: "panel-title" });
  const err = el("div", { class: "error" });

  const render = (): void => {
    const claims = perspectiveClaims(leftId.value, leftCtx.value, rightId.value, rightCtx.value);
    deltaOut.textContent = JSON.stringify(claimsToJson(claims), null, 2);
    try {
      const delta = makeDelta(claims);
      const set = DeltaSet.from([delta]);
      idOut.textContent = `one delta · id ${delta.id.slice(0, 24)}…`;
      leftTitle.textContent = `the view at ${leftId.value}`;
      rightTitle.textContent = `the view at ${rightId.value}`;
      leftPane.textContent = paneFor(set, leftId.value);
      rightPane.textContent = paneFor(set, rightId.value);
      err.textContent = "";
    } catch (e) {
      leftPane.textContent = "—";
      rightPane.textContent = "—";
      err.textContent = `the format refuses this delta: ${(e as Error).message}`;
    }
  };

  host.append(
    el(
      "div",
      { class: "controls" },
      labeled("entity A (role: movie)", leftId),
      labeled("context at A", leftCtx),
      labeled("entity B (role: director)", rightId),
      labeled("context at B", rightCtx),
    ),
    el("div", { class: "panel-title" }, "the delta (JSON debug profile)"),
    deltaOut,
    idOut,
    el(
      "div",
      { class: "persp-grid" },
      el("div", { class: "persp-cell" }, leftTitle, leftPane),
      el("div", { class: "persp-cell" }, rightTitle, rightPane),
    ),
    err,
  );
  for (const i of [leftId, leftCtx, rightId, rightCtx]) i.addEventListener("input", render);
  render();
}

const A = makeWorldA();

// --- §2 superposition -----------------------------------------------------------------------------

function renderSuperposition(): void {
  const host = $("w-superposition-list");
  host.replaceChildren();
  const hview = hviewAt(A.alice, undefined, false);
  const entries = hview.props.get("director") ?? [];
  for (const e of entries) {
    host.append(
      el(
        "div",
        { class: "entry" },
        el("span", { class: "mono val" }, valueOf(e.delta.claims)),
        el(
          "span",
          { class: "meta" },
          ` — claimed by ${A.whoIs(e.delta.claims.author)} at t=${e.delta.claims.timestamp} · `,
        ),
        el("span", { class: "mono dim" }, `${e.delta.id.slice(4, 16)}…`),
      ),
    );
  }
  host.append(
    el(
      "div",
      { class: "meta" },
      `${entries.length} claims about "director" coexist. None of them won. None of them had to.`,
    ),
  );
}

function widgetSuperposition(): void {
  const host = $("w-superposition");
  host.append(el("div", { class: "panel-title" }, 'the property "director", as stored'));
  host.append(el("div", { id: "w-superposition-list" }));
  const who = el("select", {});
  who.append(el("option", {}, "Alice"), el("option", {}, "Bob"));
  const val = el("input", { placeholder: "your candidate director" });
  const add = el("button", {}, "add a third opinion");
  add.onclick = () => {
    if (!val.value) return;
    const peer = who.value === "Alice" ? A.alice : A.bob;
    peer.authorClaims({
      timestamp: A.tick(),
      validFrom: A.tick(),
      pointers: [
        {
          role: "movie",
          target: { kind: "entity", entity: { id: ROOT, context: "director" } },
        },
        { role: "director", target: { kind: "primitive", value: parseValue(val.value) } },
      ],
    });
    syncBoth(A.alice, A.bob);
    val.value = "";
    refreshWorldA();
  };
  host.append(el("div", { class: "controls" }, labeled("as", who), labeled("value", val), add));
}

// --- §3 lenses ------------------------------------------------------------------------------------

function renderLenses(): void {
  const host = $("w-lens");
  host.replaceChildren();
  const hview = hviewAt(A.alice, undefined, false);
  for (const p of SCHEMAS) {
    const view: View = resolveView(p.make(A), hview);
    host.append(
      el(
        "div",
        { class: "lens-cell" },
        el("div", { class: "panel-title" }, p.label),
        el("div", { class: "meta" }, p.note),
        el("pre", { class: "code" }, JSON.stringify(view, null, 2)),
      ),
    );
  }
}

// --- §4 history: retraction, audit, time ----------------------------------------------------------

function renderHistory(): void {
  const host = $("w-history-claims");
  host.replaceChildren();
  const audit = ($("w-history-audit") as HTMLInputElement).checked;
  const slider = $("w-history-asof") as HTMLInputElement;
  slider.max = String(A.clock());
  if (slider.dataset["touched"] !== "yes") slider.value = slider.max;
  const asOf = Number(slider.value) >= A.clock() ? undefined : Number(slider.value);
  $("w-history-asof-label").textContent = asOf === undefined ? "now" : `as of t≤${asOf}`;

  // the full arrival log, append-only: claims AND the negations that retract them
  const describeTarget = (id: string): string => {
    const target = A.alice.reactor.get(id);
    if (target === undefined) return "?";
    const subject = target.claims.pointers.find((p) => p.target.kind === "entity");
    const ctx = subject?.target.kind === "entity" ? (subject.target.entity.context ?? "?") : "?";
    return `t=${target.claims.timestamp}'s ${ctx} = ${valueOf(target.claims)}`;
  };
  for (const d of A.alice.reactor.arrivalLog()) {
    const negPtr = d.claims.pointers.find((p) => p.role === "negates");
    if (negPtr !== undefined) {
      const targetId = negPtr.target.kind === "delta" ? negPtr.target.deltaRef.delta : "";
      host.append(
        el(
          "div",
          { class: "entry negation" },
          el("span", { class: "mono" }, `t=${d.claims.timestamp} `),
          `${A.whoIs(d.claims.author)} negates ${describeTarget(targetId)} `,
          el("span", { class: "meta" }, "— a new claim about an old claim; nothing was edited"),
        ),
      );
      continue;
    }
    const negIds = A.alice.reactor.negationsOf(d.id);
    const negAt = negIds
      .map((id) => A.alice.reactor.get(id)?.claims.timestamp)
      .filter((t): t is number => t !== undefined)
      .sort((x, y) => x - y)[0];
    const retracted = negAt !== undefined;
    const subject = d.claims.pointers.find((p) => p.target.kind === "entity");
    const ctx = subject?.target.kind === "entity" ? (subject.target.entity.context ?? "?") : "?";
    const row = el(
      "div",
      { class: `entry${retracted ? " retracted" : ""}` },
      el("span", { class: "mono" }, `t=${d.claims.timestamp} `),
      `${A.whoIs(d.claims.author)}: ${ctx} = `,
      el("span", { class: "mono val" }, valueOf(d.claims)),
      " ",
    );
    if (!retracted) {
      const btn = el("button", { class: "small" }, "retract");
      btn.onclick = () => {
        retract(A, d);
        refreshWorldA();
      };
      row.append(btn);
    } else {
      row.append(el("span", { class: "meta" }, ` [negated at t=${negAt} — still right here]`));
    }
    host.append(row);
  }

  $("w-history-out").textContent = historyText(A, asOf, audit);
}

function widgetHistory(): void {
  const host = $("w-history");
  const audit = el("input", { type: "checkbox", id: "w-history-audit" });
  const slider = el("input", {
    type: "range",
    id: "w-history-asof",
    min: "1",
    max: String(A.clock()),
    value: String(A.clock()),
  });
  slider.addEventListener("input", () => {
    slider.dataset["touched"] = "yes";
    renderHistory();
  });
  audit.addEventListener("input", renderHistory);
  host.append(
    el("div", { class: "panel-title" }, "every claim ever made (the arrival log)"),
    el("div", { id: "w-history-claims" }),
    el(
      "div",
      { class: "controls" },
      el("label", { class: "field row" }, audit, el("span", {}, "audit lens (see retractions)")),
      el(
        "label",
        { class: "field grow" },
        el("span", {}, "time travel"),
        slider,
        el("span", { id: "w-history-asof-label", class: "mono" }, "now"),
      ),
    ),
    el("div", { class: "panel-title" }, "the view, through your chosen lens"),
    el("pre", { class: "code", id: "w-history-out" }),
  );
}

function refreshWorldA(): void {
  renderSuperposition();
  renderLenses();
  renderHistory();
  renderStats();
}

// --- §5 federation: two sovereign peers ----------------------------------------------------------

const B = makeWorldB();

function renderFederation(): void {
  for (const [name, peer] of [
    ["Obi-Wan", B.kenobi],
    ["Vader", B.vader],
  ] as const) {
    const card = $(`w-fed-${name}`);
    card.replaceChildren();
    const digest = peer.reactor.digest();
    card.append(
      el("h3", {}, name),
      el(
        "div",
        { class: "digest mono", title: digest },
        `digest ${digest.slice(4, 16)}… · ${peer.reactor.size} deltas`,
      ),
    );
    const list = el("div", { class: "claims" });
    for (const d of peer.reactor.arrivalLog()) {
      const subject = d.claims.pointers.find((p) => p.target.kind === "entity");
      const ctx = subject?.target.kind === "entity" ? (subject.target.entity.context ?? "?") : "?";
      const own = d.claims.author === peer.author;
      list.append(
        el(
          "div",
          { class: "entry" },
          el("span", { class: "meta" }, own ? "(own) " : "(synced) "),
          `${ctx} = `,
          el("span", { class: "mono val" }, valueOf(d.claims)),
        ),
      );
    }
    card.append(list);
    const prop = el("input", { placeholder: "property" });
    const val = el("input", { placeholder: "value" });
    const add = el("button", { class: "small" }, "claim");
    add.onclick = () => {
      if (!prop.value || !val.value) return;
      peer.authorClaims({
        timestamp: B.tick(),
        validFrom: B.tick(),
        pointers: [
          {
            role: "person",
            target: { kind: "entity", entity: { id: ANAKIN, context: prop.value } },
          },
          { role: prop.value, target: { kind: "primitive", value: parseValue(val.value) } },
        ],
      });
      prop.value = "";
      val.value = "";
      renderFederation();
      renderStats();
    };
    card.append(el("div", { class: "form" }, prop, val, add));
  }
  const a = B.kenobi.reactor.digest();
  const b = B.vader.reactor.digest();
  const verdict = $("w-fed-verdict");
  verdict.replaceChildren();
  if (a === b) {
    verdict.append(
      el(
        "div",
        { class: "ok" },
        "✓ digests identical — the peers converged. Both points of view now travel together.",
      ),
    );
  } else {
    verdict.append(
      el("div", { class: "meta" }, "digests differ — the peers have diverged. Sync to converge."),
    );
  }
}

function widgetFederation(): void {
  const sync = $("w-fed-sync");
  sync.onclick = () => {
    syncBoth(B.kenobi, B.vader);
    renderFederation();
    renderStats();
  };
  renderFederation();
}

// --- §5b shuffle & replay -------------------------------------------------------------------------

function widgetReplay(): void {
  const btn = $("w-replay-btn");
  const out = $("w-replay-out");
  btn.onclick = () => {
    const {
      count,
      order: shuffled,
      original,
      replayed,
    } = shuffledReplay(B.kenobi.reactor, Math.random);
    const order = shuffled.join(", ");
    const same = original === replayed;
    out.textContent =
      `replayed ${count} deltas in order [${order}]\n` +
      `original digest  ${original.slice(4, 36)}…\n` +
      `replayed digest  ${replayed.slice(4, 36)}…\n` +
      (same ? "✓ byte-identical. Order never matters." : "✗ DIVERGED — file a bug, this is a P0");
    flash(out as HTMLElement);
  };
}

// --- the second witness: the Rust implementation, compiled to WASM --------------------------------
// Loaded over a hand-rolled (ptr, len) ABI — JSON request in, JSON response out. No wasm-bindgen,
// no generated glue: the same spirit as the hand-rolled CBOR encoders.

let RUST: RustWitness | null = null;
let rustFailed = false;
const rustReady: Array<() => void> = [];

async function loadRustWitness(): Promise<RustWitness | null> {
  try {
    const res = await fetch("rust-witness.wasm");
    if (!res.ok) return null;
    const { instance } = await WebAssembly.instantiate(await res.arrayBuffer(), {});
    const ex = instance.exports as unknown as {
      memory: WebAssembly.Memory;
      rhz_alloc(len: number): number;
      rhz_dealloc(ptr: number, len: number): void;
      rhz_call(ptr: number, len: number): bigint;
    };
    return {
      call(req: unknown): RustResponse {
        const bytes = new TextEncoder().encode(JSON.stringify(req));
        const ptr = ex.rhz_alloc(bytes.length);
        new Uint8Array(ex.memory.buffer).set(bytes, ptr);
        const packed = ex.rhz_call(ptr, bytes.length);
        ex.rhz_dealloc(ptr, bytes.length);
        const outPtr = Number(packed >> 32n);
        const outLen = Number(packed & 0xffffffffn);
        const out = new TextDecoder().decode(
          new Uint8Array(ex.memory.buffer.slice(outPtr, outPtr + outLen)),
        );
        ex.rhz_dealloc(outPtr, outLen);
        return JSON.parse(out) as RustResponse;
      },
    };
  } catch {
    return null;
  }
}

// --- §6 run the conformance vectors in the browser ------------------------------------------------

function widgetConformance(): void {
  const host = $("w-conformance");
  const btn = el("button", { class: "big" }, "▶ re-run the vectors");
  const out = el("div", { class: "suites" });
  const run = (): void => {
    const t0 = performance.now();
    const suites = runConformance(VECTORS);
    const rustSuites = RUST === null ? null : runRustConformance(RUST, VECTORS);
    const ms = Math.max(1, Math.round(performance.now() - t0));
    out.replaceChildren();
    let pass = 0;
    let total = 0;
    for (const s of suites) {
      const ok = s.cases.filter((c) => c.pass).length;
      pass += ok;
      total += s.cases.length;
      const rust = rustSuites?.get(s.label);
      let rustNote = "";
      if (rust !== undefined) {
        const rustOk = rust.filter((c) => c.pass).length;
        pass += rustOk;
        total += rust.length;
        rustNote = ` · Rust ${rustOk}/${rust.length}`;
      }
      const allGreen = ok === s.cases.length && (rust === undefined || rust.every((c) => c.pass));
      const row = el(
        "div",
        { class: "entry" },
        el("span", { class: allGreen ? "val" : "error" }, allGreen ? "✓ " : "✗ "),
        `${s.label} — TS ${ok}/${s.cases.length}${rustNote} `,
        el("span", { class: "meta mono" }, s.file),
      );
      for (const c of s.cases.filter((x) => !x.pass)) {
        row.append(el("div", { class: "error" }, `  ✗ TS: ${c.name}`));
      }
      for (const c of (rust ?? []).filter((x) => !x.pass)) {
        row.append(el("div", { class: "error" }, `  ✗ Rust: ${c.name}`));
      }
      out.append(row);
    }
    const witnesses =
      rustSuites === null
        ? rustFailed
          ? " (TypeScript only — the Rust WASM witness couldn't load in this browser; CI still enforces parity)"
          : " (TypeScript — the Rust WASM witness is still loading…)"
        : " across BOTH witnesses — TypeScript, and Rust compiled to WebAssembly";
    out.append(
      el(
        "div",
        { class: pass === total ? "ok" : "error", style: "margin-top:0.8em" },
        pass === total
          ? `✓ ${pass}/${total} green in ${ms} ms${witnesses}. Your browser is now a conformance witness.`
          : `✗ ${pass}/${total} — a vector failed; this page is out of sync with the suite.`,
      ),
    );
    flash(out);
  };
  btn.onclick = run;
  host.append(out, btn);
  rustReady.push(run);
  run();
}

// --- §6c packs: the bytes at rest -------------------------------------------------------------------

function widgetPack(): void {
  const btn = $("w-pack-btn");
  const out = $("w-pack-out");
  btn.onclick = () => {
    const t = packRoundTrip(B.kenobi.reactor.snapshot());
    out.textContent =
      `packed ${t.size} deltas → ${t.bytes} bytes of canonical CBOR\n` +
      `packId   ${t.packId.slice(0, 32)}…  (same set ⇒ same bytes ⇒ same id)\n` +
      `unpacked → ${t.restored} deltas, digest ${t.match ? "IDENTICAL" : "MISMATCH"}\n` +
      (t.match
        ? "✓ rehydration is self-verifying — a corrupted pack fails, loudly."
        : "✗ round-trip diverged — file a bug, this is a P0");
    flash(out);
  };
}

// --- §7 computation is an author -------------------------------------------------------------------

function widgetDerivation(): void {
  const host = $("w-derivation");
  const d = makeDerivation();
  const ratingsOut = el("div", { class: "meta" });
  const receiptOut = el("pre", { class: "code" });
  const verifyOut = el("div", {});

  const render = (): void => {
    const ratings = d.ratings();
    ratingsOut.textContent = `${ratings.length} ratings on record: ${ratings.join(", ")}`;
    const receipt = d.receipt();
    if (receipt === undefined) {
      receiptOut.textContent = "(no emission yet — rate the movie)";
      return;
    }
    receiptOut.textContent = receipt.join("\n");
    verifyOut.replaceChildren();
  };

  const verify = (): void => {
    const result = d.verify();
    if (result === undefined) return;
    const { genuine, tampered } = result;
    verifyOut.replaceChildren(
      el(
        "div",
        { class: genuine ? "ok" : "error" },
        genuine
          ? "✓ replay verified — re-ran the function on the pinned input; the recomputed content address matches the claim's id, and the signature checks out"
          : "✗ replay FAILED — this receipt does not check out",
      ),
      el(
        "div",
        { class: tampered ? "error" : "ok" },
        tampered
          ? "✗ the tampered function ALSO verified — that would be a bug"
          : "✓ and a tampered function (+1 to every average) fails the same replay — forgery is detectable, not just discouraged",
      ),
    );
    flash(verifyOut);
  };

  const buttons = el("div", { class: "controls" });
  for (const n of [6, 7, 8, 9, 10]) {
    const b = el("button", {}, `rate ${n}`);
    b.onclick = () => {
      d.rate(n, "did:key:zYou");
      render();
    };
    buttons.append(b);
  }
  const verifyBtn = el(
    "button",
    { class: "big", style: "margin-top:0.8em" },
    "🔍 replay-verify the receipt",
  );
  verifyBtn.onclick = verify;

  host.append(
    el("div", { class: "panel-title" }, "rate the movie (as did:key:zYou)"),
    buttons,
    ratingsOut,
    el(
      "div",
      { class: "panel-title" },
      "the bot's latest claim — an ordinary signed delta, carrying its receipt",
    ),
    receiptOut,
    verifyBtn,
    verifyOut,
  );
  render();
}

// --- stats badge ----------------------------------------------------------------------------------

function renderStats(): void {
  const n =
    A.alice.reactor.size + A.bob.reactor.size + B.kenobi.reactor.size + B.vader.reactor.size;
  $("live-stats").textContent =
    `${n} signed deltas currently live in this tab — authored, hashed, and verified by the real implementation.`;
}

// --- boot -----------------------------------------------------------------------------------------

widgetAtom();
widgetPerspectives();
widgetSuperposition();
widgetHistory();
widgetFederation();
widgetReplay();
widgetPack();
widgetDerivation();
widgetConformance();
refreshWorldA();

// The second witness arrives asynchronously; widgets re-render when it lands.
void loadRustWitness().then((w) => {
  RUST = w;
  rustFailed = w === null;
  for (const cb of rustReady) cb();
});
