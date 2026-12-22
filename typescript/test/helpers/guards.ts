// Arrays that count and bound their reads, and program-form checks.

import assert from "node:assert/strict";
import { checkProgram, resolveProgram } from "../../src/program.ts";
import { checkExpression, type ParameterDeclaration } from "../../src/value.ts";
import { table } from "../calls-fixture.ts";
import { sha, unhex } from "../hand.ts";
import { refusal } from "../restrictions-helpers.ts";
import type { Ty } from "./types.ts";

/** An array whose listed indexes may each be read `allowed` times; every read is counted. */
export function guarded(items: readonly unknown[], indexes: readonly number[], allowed: number) {
  const reads = new Map<number, number>();
  const out: unknown[] = [...items];
  for (const i of indexes) {
    Object.defineProperty(out, i, {
      enumerable: true,
      get() {
        const n = (reads.get(i) ?? 0) + 1;
        reads.set(i, n);
        if (n > allowed) throw new Error(`index ${i} read ${n} times`);
        return items[i];
      },
    });
  }
  return { syntax: out, reads };
}

export function both(h: string, items: readonly string[] = []): string {
  const s = refusal(checkProgram(unhex(h)));
  assert.equal(refusal(resolveProgram(unhex(sha(h)), table([h, ...items]).lookup)), s, "the resolved root agrees");
  return s;
}
export const invalidX = (syntax: unknown, params: readonly ParameterDeclaration[] = [], row?: Ty, m?: string) =>
  assert.deepEqual(checkExpression(syntax, row, params), { ok: false, reason: "invalid-program" }, m);

/** Proxies that count each property read under `name.key`. */
export function countedReads() {
  const reads = new Map<string, number>();
  const watch = <T extends object>(name: string, o: T): T => new Proxy(o, {
    get(t, k, r) {
      const key = `${name}.${String(k)}`;
      reads.set(key, (reads.get(key) ?? 0) + 1);
      return Reflect.get(t, k, r);
    },
  });
  return { reads, watch };
}
