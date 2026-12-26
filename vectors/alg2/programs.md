# Programs and calls · preview.1

Astra derived these cases by hand for [chapter 09](../../spec/alg2/09-programs.md).
All programs, permissions and data are synthetic. Unless varied, every pin has exactly one
matching program, every expected interface agrees, all required authority is established,
all slots are indexed and reads have complete coverage. Each variant starts afresh.
When changing a program, update the importing pins and interfaces through the root unless
the test specifically breaks that link. These symbols abbreviate abstract declarations.

A site such as instructions[1]/instructions[2] means the third instruction in the child
called at parent instruction 1, with both ordinals counted from zero.
The empty path is written root. Every refusal below has no partial answer.

## 1. Fork one published policy

Inputs are an already admitted relation links(link Ref, finding Ref) and an already admitted
relation challenges(finding Ref). The case starts after the mapping and challenge checks.
It asks whether the reader can change the acceptance policy without changing either input.

Policy Any takes links and challenges, in that order, and has no slots or imports.
Its one output, review, has row type (finding Ref). Its instructions are

| Ordinal | Name | Operation |
|---|---|---|
| 0 | relevant | Present match links against challenges on finding |
| 1 | ids | Project relevant.rows to (finding) |

Export ids.rows as review. With links = {(z,x),(w,x),(v,y)} and challenges = {(x)},
review is {(x)} and both z and w contribute.

Fork the policy as Both with the same interface. Keep instruction 0. Replace instruction 1
by projection of relevant.rows to (key = finding). Then

| Ordinal | Name | Operation |
|---|---|---|
| 2 | totals | Summarize relevant.rows on finding with instruction 1 as domain and reducer count named n |
| 3 | enough | Keep totals.rows with n ≥ 2 |
| 4 | selected | Project enough.rows to (finding = key) |

Export selected.rows as review. This counts distinct link Refs for each challenged finding.
It makes no independence claim about authors. A parent imports the policy, passes the two
relations to a call at instructions[0] selecting review and exports that result as queue.

| Input | Parent pinned to Any | Parent fork pinned to Both |
|---|---|---|
| As given | {(x)} | {(x)} |
| Deliver (z,x) twice and omit (w,x) | {(x)} | ∅ |
| Omit challenges entirely from the binding | invalid-binding at parameters[1] | invalid-binding at parameters[1] |
| Supply a typed empty challenges relation | ∅ | ∅ |

The parent declares the same parameters in the same order. Replacing only the supplied
body under Any's old pin with Both fails invalid-program at imports[0]. Changing the pin
creates a distinct parent even in the first row where queue is unchanged. Publishing Any
again under another author and choosing that authorized publication changes the invocation
while preserving program content. A mapping row carrying the bytes of Both cannot switch
the selected policy.

## 2. Evidence for an additional output

Program Inspect takes relation keys(ref Ref) and slot catalog. It exports present(ref Ref)
and marked(ref Ref), in that order. The marker here is an assertion's own pointer with role
"published" and target Bool(true). This toy rule checks only the marker.

| Ordinal | Operation |
|---|---|
| 0 | read catalog.body at keys |
| 1 | Project instruction 0 to (ref = value.ref) |
| 2 | read catalog.pointers at instruction 1 |
| 3 | Keep rows of 2 where value.role equals "published" and value.target equals the Bool(true) Target |
| 4 | Project instruction 3 to (ref = value.ref) |

Export 1 as present and 4 as marked. Take keys = {(x),(y)}. The snapshot has body x
carrying the marker. The body lookup at y is a covered miss. Both body responses are
supplied. Withhold the pointers(x) response even though the marker is visible on the witness
of body(x). It cannot establish coverage for another request.

| Selection or change | Demanded instructions in order | Outcome |
|---|---|---|
| present | 0,1 | present = {(x)} |
| marked | 0,1,2,3,4 | incomplete at instructions[2] |
| marked and present | 0,1,2,3,4 | same refusal, no present list |
| Both, now supply pointers(x) | 0,1,2,3,4 | present = {(x)}, marked = {(x)} |
| Both, instead supply empty keys | 0,1,2,3,4 | both empty, zero requests |

A parent with parameter keys and slot evidence imports Inspect. Instruction 0 calls it with
keys and catalog mapped to evidence. The only parent output queue exports the call's present.
With the original missing response, selecting only present **in the call** succeeds. Selecting
both in the call refuses incomplete at instructions[0]/instructions[2]. Selecting marked
alone while still exporting present fails invalid-program at outputs[0] before any access.

Deny the key flow to catalog.pointers at instruction 2, leaving the body lookup authorized.
Selecting only present in Inspect now gives invalid-binding at instructions[2]. Selecting
only present in the parent's call gives invalid-binding at instructions[0]/instructions[2].
Neither run sends a key. With authorization restored, the missing pointers response alone
does not prevent either present-only selection from succeeding.

## 3. The cost of supplying an argument

Child Echo has two relation parameters first and second of row type (ref Ref), no slots
and no instructions. Its output kept exports first directly. The parent declares parameter
keys of that same type and slot catalog. It imports Echo and declares

| Ordinal | Operation |
|---|---|
| 0 | read catalog.body at keys |
| 1 | Project 0 to (ref = value.ref) |
| 2 | Call Echo selecting kept with first = keys and second = 1.rows |

The parent exports keys as original and 2.kept as repeated. Use keys = {(x)} with the
response at x missing. Selecting original alone issues no request and returns {(x)}.
Selecting repeated demands 0 and 1 as argument dependencies even though Echo never uses
second. The outcome is incomplete at instructions[0]. With a complete miss at x, repeated
is {(x)}. The caller supplied an empty second argument and its basis retains the miss.
Omit the second assignment from the program instead. Even selecting original alone fails
invalid-program at instructions[2].

Keep both assignments but deny the argument flow to Echo at instruction 2. Even selecting
original alone gives invalid-binding at instructions[2], without a body request.

## 4. Authority across calls

Start from the parent in §2 selecting only present in the call. Use keys = {(x)}.
Bind evidence to Lab at revision r in history. Lab contains x. Change only the indicated input.

| Change | Outcome |
|---|---|
| Pass Lab unchanged | {(x)} using Lab's answer |
| Restrict catalog to authorized LabPublic excluding x, supply its covered miss | ∅ using LabPublic's answer |
| Same restriction, supply only Lab's response | incomplete at instructions[0]/instructions[0] |
| Change child revision to s or give it its own effective time | invalid-binding at instructions[0]/slots[0] |
| Narrow the boundary but retain the component name Lab | invalid-binding at instructions[0]/slots[0] |
| Supply a private component outside the parent binding for catalog | invalid-binding at instructions[0]/slots[0] |
| Direct the call to a private slot absent from the parent declarations | invalid-program at instructions[0] |
| Bind the parent slot to a union with an undefined component | invalid-binding at slots[0] |
| Same undefined component, also omit keys | invalid-binding at parameters[0] |
| Same two faults, also omit the invocation time mode | invalid-binding at root |
| Omit the parent slot binding | invalid-binding at slots[0] |
| Deny disclosure of keys to the child | invalid-binding at instructions[0] |

If evidence instead binds the ordered union (Lab,Archive), passing Archive alone is a
restriction. It requires Archive's own answer. An unauthorized combination is invalid-binding
even if each component is individually authorized.

In a separate program with one indexed slot and instruction 0 reading all with the singleton
empty-record key, expect invalid-program at instructions[0]. Changing read to probe gives
the same result. Declare the slot batch instead. Missing batch permission gives invalid-binding
at slots[0] of the root. With permission and full coverage, read yields all scoped headers.
Calling the batch program from an indexed slot is invalid-program at the call, even with
batch permission elsewhere. Passing a batch slot to an indexed child is legal.

## 5. Static checks precede binding and data

Each variant uses a root exporting a valid relation parameter. Other declarations are unused.
The two imports, where present, are named A and B in that order. No source is consulted.

| Fault | Reason | Site |
|---|---|---|
| A missing and B supplied with generation 3 | unsupported | imports[1] |
| A imports C with missing profile, B also unsupported | unsupported | imports[0]/imports[0] |
| A has two unequal supplied bodies under its pin, one correct, B supported | invalid-program | imports[0] |
| A missing, B supported, root argument absent | invalid-program | imports[0] |
| A has the right output type but a different parameter kind from the expected interface | invalid-program | imports[0] |
| A imports B and B imports A at ordinal 0 in each | invalid-program | imports[0]/imports[0]/imports[0] |
| A and B both import C at ordinal 0, C has a faulty first instruction | invalid-program | imports[0]/imports[0]/instructions[0] |
| Root instruction 0 names itself, root argument absent | invalid-program | instructions[0] |
| An unused instruction 0 reads the body index with a key record containing a Text ref | invalid-program | instructions[0] |
| Root parameter 1 repeats parameter 0's name | invalid-program | parameters[1] |
| Root output 1 repeats output 0's label | invalid-program | outputs[1] |
| Root argument 0 has the wrong type | invalid-binding | parameters[0] |
| Empty root selection or unknown selected output | invalid-binding | root |
| An unsupported body exists only as unrelated package data | success | No refusal |

The cycle uses symbolic pins. It asserts no way to create a cycle of real content hashes.

## 6. A shared program has distinct call sites

A parent takes keys = {(x)}. Its two calls to Inspect select present at instruction 0 and
marked at instruction 1. Use the same evidence slot and export one result from each.
Request both parent outputs. With §2's missing response the refusal is incomplete at
instructions[1]/instructions[2]. Selecting only the first gives {(x)}. A cache of present
cannot cover the second request.

Now use a parent with two declared slots, one per call. Supply a complete body(x) to
the first and bind the second to another component name for the same coordinates and clock. Give the second a separately covered empty body(x)
response under its own binding. In isolation it returns empty with no pointers requested.
After the first call, chapter 04's consistency test refuses incomplete at
instructions[1]/instructions[0]. Repeating the isolated answer from a cache must expose
the same contradiction. Change the second component to a genuinely narrower boundary that
excludes x and supply the new coverage. Both calls succeed, giving {(x)} and ∅.

Finally put a demanded ambiguous attach before a demanded call with missing evidence.
The attach refusal wins at its own site. Reverse the independent declarations and update
their references. The missing read inside the call wins at its nested site. Reversing the
order of requested outputs alone never changes either verdict.
