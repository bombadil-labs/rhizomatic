// The Rhizomatic playground: the reference demo, but clickable. Three sovereign peers in one
// browser tab — author claims, retract them, sync selectively, and watch the same data resolve
// to different truths under different policies, at any point in claimed time.
// This file is DOM glue only. The logic lives in playground-logic.ts; all semantics come from
// the tested library.

import { makeNegationClaims } from "../../packages/algebra/src/delta/set.js";
import { makePlayground, seedClaim, valueOf, viewText } from "./playground-logic.js";

const W = makePlayground();

// --- DOM helpers ------------------------------------------------------------------------------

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

// --- rendering --------------------------------------------------------------------------------

function renderPeers(): void {
  for (const [name, peer] of Object.entries(W.peers)) {
    const card = $(`peer-${name}`);
    card.replaceChildren();
    card.append(
      el("h2", {}, name),
      el(
        "div",
        { class: "meta" },
        `${peer.reactor.size} deltas · digest ${peer.reactor.digest().slice(4, 12)}…`,
      ),
    );
    // own claims with retract buttons
    const list = el("div", { class: "claims" });
    for (const d of peer.reactor.arrivalLog()) {
      if (d.claims.author !== peer.author) continue;
      if (d.claims.pointers.some((p) => p.role === "negates")) continue;
      const alreadyRetracted = peer.reactor.negationsOf(d.id).length > 0;
      const subject = d.claims.pointers.find((p) => p.target.kind === "entity");
      const ctx = subject?.target.kind === "entity" ? (subject.target.entity.context ?? "?") : "?";
      const row = el(
        "div",
        { class: `claim${alreadyRetracted ? " retracted" : ""}` },
        `t=${d.claims.timestamp} ${ctx} = ${valueOf(d.claims)} `,
      );
      if (!alreadyRetracted) {
        const btn = el("button", { class: "small" }, "retract");
        btn.onclick = () => {
          const neg = makeNegationClaims(peer.author, W.tick(), d.id, "retracted in playground");
          peer.authorClaims({
            timestamp: neg.timestamp,
            validFrom: neg.timestamp,
            pointers: [...neg.pointers],
          });
          refresh();
        };
        row.append(btn);
      }
      list.append(row);
    }
    card.append(list);
    // author form
    const entity = el("input", { value: "movie:blade_runner", title: "entity" });
    const ctx = el("input", { placeholder: "property (context)", title: "context" });
    const val = el("input", { placeholder: "value", title: "value" });
    const add = el("button", {}, "claim");
    add.onclick = () => {
      if (!ctx.value || !val.value) return;
      const num = Number(val.value);
      const value = Number.isFinite(num) && val.value.trim() !== "" ? num : val.value;
      peer.authorClaims(seedClaim(W, entity.value, ctx.value, value));
      ctx.value = "";
      val.value = "";
      refresh();
    };
    card.append(el("div", { class: "form" }, entity, ctx, val, add));
    // sync buttons
    const syncRow = el("div", { class: "sync" }, "sync ⇄ ");
    for (const other of Object.keys(W.peers)) {
      if (other === name) continue;
      const btn = el("button", { class: "small" }, other);
      btn.onclick = () => {
        // pull both ways (anti-entropy)
        peer.pullFrom(W.peers[other]!);
        W.peers[other]!.pullFrom(peer);
        refresh();
      };
      syncRow.append(btn);
    }
    card.append(syncRow);
  }
}

function renderView(): void {
  const root = ($("root") as HTMLInputElement).value;
  const viewer = ($("viewer") as HTMLSelectElement).value;
  const schemaKind = ($("schema") as HTMLSelectElement).value;
  const audit = ($("audit") as HTMLInputElement).checked;
  const asOfRaw = ($("asof") as HTMLInputElement).value;
  const clock = W.clock();
  const asOf = Number(asOfRaw) >= clock ? undefined : Number(asOfRaw);
  ($("asof") as HTMLInputElement).max = String(clock);
  $("asof-label").textContent = asOf === undefined ? "now" : `t≤${asOf}`;

  const text = viewText(W, { root, viewer, schemaKind, audit, asOf });
  $("view-output").textContent = text.output;
  $("provenance").textContent = text.provenance;
}

function refresh(): void {
  renderPeers();
  renderView();
}

// --- wire up ----------------------------------------------------------------------------------

for (const id of ["root", "viewer", "schema", "audit", "asof"]) {
  $(id).addEventListener("input", renderView);
}
refresh();
