# 2.1 · Bound fraction checks before AT intake

**Landed in [PR #283](https://github.com/bombadil-labs/rhizomatic/pull/283) · historical brief** of [unit 2](atproto.md#unit-2). One private TypeScript PR.
A reader asks for A. An unrelated assertion in the delivery can force a
long chain of large integer divisions before A is returned. Even one
inline AT record can carry such a fraction. Limit that work wherever
the witness checks a Number, before adding a new carrier.

## Local execution policy

Keep [01 §1](../../spec/alg2/01-values.md), [02 §4](../../spec/alg2/02-assertion-bytes.md#4-acceptance-and-cost)
and [16 §5](../../spec/alg2/16-files.md#5-bounds-and-uniqueness).
This policy belongs to the private witness. It changes no wire bytes,
semantic outcomes or portable cases.

- At the existing reduction check for (n,d), reject d ≤ 0 as before.
  Otherwise charge **width(n) × width(d)** before the first remainder.
  Width is the shortest unsigned magnitude length of the mathematical
  integer in octets, ignoring sign, with zero costing one octet. Use
  exact integers. Measuring a width should cost at most linear work in
  its representation. Avoid decimal conversion and repeated growing shifts.
- Allow **1,048,576** units inclusive. This pays for a pair of 1,024-octet
  operands or many small pairs. The product accounts for both large
  operands and potentially long division chains. It deliberately
  overcharges easy pairs. For example, 131,073 valid pairs with
  eight-octet numerators and denominator 1 exceed this local budget
  even in a body that fits the AT carrier. Report a host stop separately
  from carrier limits. This estimate gives no wall-clock guarantee.
- If the next charge exceeds what remains, throw the existing
  `ExecutionLimit` before doing the reduction. Keep earlier charges.
  Never round, skip the member, turn this into a refusal or return a
  partial answer. Compare before accumulating so a large product cannot
  overflow the counter. A charged pair stays charged even if unreduced.
- Extend `Work` to report the cumulative charge. Use one fresh budget per
  operation by default. A caller passing the same meter across operations
  shares its remaining budget. No global state. Share the budget across
  all pointers, members and files of one operation, including repeated
  deliveries when decoded again. No reset at a body boundary.
- Use the same check on typed encoding and byte decoding. Preserve existing
  calls. Allow tests to supply a meter to both. Signing, verification,
  export, member inspection, file inspection and receive must all propagate
  the stop. Envelope-only operations keep member bytes opaque. Preserve
  refusal order, including framing and binding before body validation.

## Evidence for merge

Use local tests with the following independently derived inputs. In
[assertion A](../../vectors/alg2/assertion-bytes.md#a--one-fact), replace
only the Bool target with `[1,n,d]` in the chapter 02 encoding. For each
large positive bignum use `c2 59`, two big-endian length octets and the
unsigned magnitude. Construct decoder inputs independently of the encoder.
Let x = 2^8184 and F(0) = 0, F(1) = 1 with F(k+2) = F(k+1) + F(k).

| Pair | Charge | Expected with a fresh meter |
|---|---|---|
| (−256, 3) | 2 | Success even though the CBOR argument for −256 fits in one octet |
| (0, 1) | 1 | Success |
| (1, 0) | 0 | `invalid-body` |
| (x, x+1) | 1,048,576 | Success, 2,133 octets, Ref below |
| (x, x+2) | 1,048,576 | `invalid-body` |
| (2^8192, 2^8192+2) | 1,050,625 requested | `ExecutionLimit`, zero spent, never `invalid-body` |
| (F(12000), F(12001)) | 1,085,764 requested | `ExecutionLimit`, zero spent |

The Ref for (x, x+1) is
`3db4442c20a42522f6e06481229bfe1052a502ddd19344c1abba155c1ecf28c8`.
Check both directions. The over-budget pair with gcd 2 has two
1,025-octet operands. Check the code as well as the outcome to confirm
the limit precedes the first remainder.

The Fibonacci pair is coprime. Each operand has
1,042 octets. Its 2,169-octet body also exercises the stop through the
proof and file operations above. Give the runner a valid first row and
then this body. Expect exit 2 with no rows. With the same large target
under generation 3, decoding gives `unsupported` and spends nothing.

Append a (1,1) pointer after the exact-budget pair. Expect a stop with
1,048,576 spent. Check the same boundary across two distinct members
of one file. Give the (1,1) body role "y" so that it sorts after the
exact-budget body. Expect 1,048,576 spent. With role "x" it sorts first,
and the stop leaves 1 spent. Across separate files, deliver the
exact-budget body first. Request an unrelated A in the receive tests.

Two deliveries of the same (2^4088, x+1) body cost exactly the budget together. One
more unit stops the batch. A new independent call can still recover A.
Use deterministic counters, never wall-clock thresholds.

Keep changes in `typescript/src/` and `typescript/test/`. No new dependency,
wire limit, generic quota framework, AT adapter, network or archive work.
Run `npm ci`, `npm run check` and the full [101 cases](../../vectors/alg2/claim.md)
on Node 24.0.0 and local Node 24. In a disposable copy show that resetting
the meter per body fails a named test. Use a timeout, bounded Node heap
and at most four workers. Restore from a saved copy. Report revision,
exits and remaining limits. This bounds fraction checks alone. Revisit
whole-request limits before server intake.
