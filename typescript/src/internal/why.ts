// Diagnostic-only refusal reasons carried out of band (never enter canonical bytes, pins or vectors).

import type { ValueType } from "../value.ts";

const whys = new WeakMap<object, string>();

export function withWhy<const T extends object>(result: T, why: string | undefined): T {
  if (why !== undefined) whys.set(result, why);
  return result;
}

export function refusalWhy(result: unknown): string | undefined {
  return typeof result === "object" && result !== null ? whys.get(result) : undefined;
}

export function showAtom(x: unknown): string {
  return typeof x === "string" ? JSON.stringify(x) : String(x);
}

export function fmtType(t: ValueType): string {
  switch (t.kind) {
    case "option": return `Option(${fmtType(t.of)})`;
    case "list": return `List(${fmtType(t.of)})`;
    case "set": return `Set(${fmtType(t.of)})`;
    case "tuple": return `(${t.items.map(fmtType).join(", ")})`;
    case "record": return `{${t.fields.map(([n, f]) => `${n}: ${fmtType(f)}`).join(", ")}}`;
    default: return t.kind[0]!.toUpperCase() + t.kind.slice(1);
  }
}
