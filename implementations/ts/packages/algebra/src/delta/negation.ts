// Negation readers over a delta source: which negations of a delta take effect at one time, under
// one suppression rule. They read `get` and `negators` and nothing else, so they answer the same
// over a reactor, a store snapshot or a fetched scope that holds the chain.

import type { DeltaSource } from "./source.js";
import type { Delta } from "./types.js";
import { validBefore } from "./own.js";

/** Whether a valid negation has authority to suppress its held target at this read. */
export type Suppression = (negation: Delta, target: Delta) => boolean;

// One open step of a walk: the delta, its negators still to read, the effective negations so
// far, and the negation whose own walk the step waits on.
interface Frame {
  readonly id: string;
  readonly target: Delta;
  readonly negators: Generator<string, void, undefined>;
  readonly effective: Delta[];
  waiting: Delta | undefined;
}

// The negators of one delta, read lazily. The `for...of` reads each `value` once. Closing this
// generator closes the source's iterator, as an interrupted `for...of` does.
function* negatorsOf(source: DeltaSource, id: string): Generator<string, void, undefined> {
  for (const negationId of source.negators(id)) yield negationId;
}

/**
 * Effective direct negations of each target at a caller-supplied time, ascending by negation id.
 * A negation is effective when the source holds it, it is valid at `now`, `suppression` grants it
 * authority over the target, and it has no effective negation of its own.
 *
 * A target the source does not hold answers an empty list. A source that holds only part of the
 * surface cannot tell "absent" from "not fetched": ask only about ids whose negation chains the
 * source holds, such as the members of a scope S(E) (SPEC-17 §4). The target's own validity is a
 * separate question: history readers can ask about an expired target.
 *
 * The reader memoizes chain walks for its whole life and never looks at the source again for an
 * id it has answered. Build a new reader when the source's membership or the suppression rule
 * changes. The suppression callback must not invoke this reader recursively; compute a trust set
 * in a prior pass.
 *
 * A source whose membership can change passes `epoch`, a counter that moves on each change. The
 * reader looks at it at every step of a walk and drops its memo when the value moved, also when
 * a suppression callback changed the source in the middle of a walk.
 *
 * The source must hold content-addressed deltas (`DeltaSource`). A negator the source lists but
 * cannot `get` is not counted. A negation cycle, which only a source with forged ids can hold,
 * throws.
 */
export function negationWitnesses(
  source: DeltaSource,
  now: number,
  suppression: Suppression,
  epoch?: () => number,
): (id: string) => readonly Delta[] {
  if (!Number.isFinite(now)) throw new Error("now must be a finite number");
  const memo = new Map<string, readonly Delta[]>();
  const visiting = new Set<string>();
  let seen = epoch?.();
  // True while a suppression callback runs: a walk that starts then is a re-entry.
  let inSuppression = false;
  const valid = (delta: Delta): boolean =>
    delta.claims.validFrom <= now && validBefore(delta.claims, now);
  // One step of the walk for `id`, as the recursive form would call it. Answers when the answer
  // is known; otherwise pushes a frame for `id` onto `stack` and answers undefined.
  const open = (id: string, stack: Frame[]): readonly Delta[] | undefined => {
    if (epoch !== undefined) {
      const current = epoch();
      if (current !== seen) {
        memo.clear();
        visiting.clear();
        seen = current;
      }
    }
    const cached = memo.get(id);
    if (cached !== undefined) return cached;
    const target = source.get(id);
    if (target === undefined) return [];
    if (visiting.has(id)) {
      if (inSuppression) throw new Error("negation reader re-entered during suppression");
      throw new Error(
        "negation cycle: the delta source holds deltas that are not content-addressed",
      );
    }
    // The frame goes on the stack before anything reads the source for it, so a failure always
    // finds the frame and clears its mark.
    stack.push({ id, target, negators: negatorsOf(source, id), effective: [], waiting: undefined });
    visiting.add(id);
    return undefined;
  };
  // The walk keeps its own stack, so a chain of any length does not grow the call stack (issue
  // #211). It makes the same calls on the source and the suppression rule, in the same order, as
  // the recursive form: each frame reads its negators in order and asks about each one in turn.
  // On a failure it closes the open frames as the recursive form did, inner first.
  const witnesses = (id: string): readonly Delta[] => {
    const stack: Frame[] = [];
    try {
      // The answer of the walk that just ended, for the negation that the top frame waits on.
      let answer = open(id, stack);
      while (stack.length > 0) {
        const frame = stack[stack.length - 1]!;
        if (answer !== undefined) {
          if (answer.length === 0) frame.effective.push(frame.waiting!);
          frame.waiting = undefined;
        }
        const next = frame.negators.next();
        if (next.done === true) {
          stack.pop();
          visiting.delete(frame.id);
          answer = Object.freeze(frame.effective);
          memo.set(frame.id, answer);
          continue;
        }
        answer = undefined;
        const negationId = next.value;
        const negation = source.get(negationId);
        if (negation === undefined || !valid(negation)) continue;
        const outer = inSuppression;
        inSuppression = true;
        let grants: boolean;
        try {
          grants = suppression(negation, frame.target);
        } finally {
          inSuppression = outer;
        }
        if (!grants) continue;
        frame.waiting = negation;
        answer = open(negationId, stack);
      }
      return answer!;
    } catch (error) {
      // Close each open frame, inner first: its iterator, then its in-progress mark. An error of
      // a cleanup does not replace the first error.
      while (stack.length > 0) {
        const frame = stack.pop()!;
        try {
          frame.negators.return(undefined);
        } catch {
          // The first error wins.
        }
        visiting.delete(frame.id);
      }
      throw error;
    }
  };
  return witnesses;
}

/** The yes/no form of `negationWitnesses`: is this id effectively negated? Same memo rules. */
export function negationPredicate(
  source: DeltaSource,
  now: number,
  suppression: Suppression,
  epoch?: () => number,
): (id: string) => boolean {
  const witnesses = negationWitnesses(source, now, suppression, epoch);
  return (id) => witnesses(id).length > 0;
}
