// Diagnostic-only refusal reasons carried out of band (never enter canonical bytes, pins or vectors).

import { KINDS, LIST, OPTION, RECORD, SET, TARGET, TUPLE, type Ty, type ValueType } from "./value/rep.ts";

const whys = new WeakMap<object, string>();
const CTRL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
const MAX_NAME = 64, MAX_TYPE = 512, MAX_WHY = 512;

export function safeText(s: string, max = MAX_NAME): string {
  let out = "", n = 0;
  for (const ch of s) {
    if (n === max) { out += "…"; break; }
    n += 1;
    out += ch === "\\" || ch === "\"" ? `\\${ch}`
      : CTRL.test(ch) ? `\\u${ch.codePointAt(0)!.toString(16).padStart(4, "0")}` : ch;
  }
  return out;
}
export const safeName = (s: string): string => `"${safeText(s)}"`;
export const showAtom = (x: unknown): string => typeof x === "string" ? safeName(x) : safeText(String(x));

export function withWhy<const T extends object>(result: T, why: string | undefined): T {
  if (why !== undefined) whys.set(result, why.length > MAX_WHY ? `${why.slice(0, MAX_WHY)}…` : why);
  return result;
}
export function refusalWhy(result: unknown): string | undefined {
  return typeof result === "object" && result !== null ? whys.get(result) : undefined;
}

export function fmtType(root: ValueType | Ty, limit = MAX_TYPE): string {
  let out = "", cut = false;
  const put = (s: string): boolean => {
    if (cut) return false;
    if (out.length + s.length > limit) { out += `${s.slice(0, Math.max(0, limit - out.length))}…`; cut = true; return false; }
    out += s;
    return true;
  };
  const walk = (t: ValueType | Ty): void => {
    if (cut) return;
    if ("k" in t) {
      if (t.k === OPTION || t.k === LIST || t.k === SET) { if (put(t.k === OPTION ? "Option(" : t.k === LIST ? "List(" : "Set(")) { walk((t as { of: Ty }).of); put(")"); } }
      else if (t.k === TUPLE) { if (!put("(")) return; const ts = (t as { types: readonly Ty[] }).types; for (let i = 0; i < ts.length && !cut; i += 1) { if (i > 0 && !put(", ")) break; walk(ts[i]!); } put(")"); }
      else if (t.k === RECORD) { if (!put("{")) return; const r = t as Extract<Ty, { k: typeof RECORD }>; for (let i = 0; i < r.names.length && !cut; i += 1) { if (i > 0 && !put(", ")) break; if (put(`${safeText(r.names[i]!)}: `)) walk(r.types[i]!); } put("}"); }
      else { const k = t.k === TARGET ? "target" : KINDS[t.k]!; put(k[0]!.toUpperCase() + k.slice(1)); }
      return;
    }
    if (t.kind === "option" || t.kind === "list" || t.kind === "set") { if (put(t.kind === "option" ? "Option(" : t.kind === "list" ? "List(" : "Set(")) { walk(t.of); put(")"); } }
    else if (t.kind === "tuple") { if (!put("(")) return; for (let i = 0; i < t.items.length && !cut; i += 1) { if (i > 0 && !put(", ")) break; walk(t.items[i]!); } put(")"); }
    else if (t.kind === "record") { if (!put("{")) return; for (let i = 0; i < t.fields.length && !cut; i += 1) { if (i > 0 && !put(", ")) break; if (put(`${safeText(t.fields[i]![0])}: `)) walk(t.fields[i]![1]); } put("}"); }
    else put(t.kind[0]!.toUpperCase() + t.kind.slice(1));
  };
  walk(root);
  return out;
}
export const formatType = (t: ValueType): string => fmtType(t);
