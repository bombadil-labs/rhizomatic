# Unit 0A · Common capabilities

Freeze these assumptions before the [paper trial](00-trial.md).
The conventional arm uses a relational database, text files and ordinary queries.
The Rhizomatic arm uses the proposed model. Neither gets a ready-made scientific interpretation.
Existing means available as ordinary tooling today. Proposed means an explicit convention or behavior to build.
Absent means neither arm may rely on it. These are paper assumptions, never a conformance claim.

| ID | Reusable behavior | Conventional | Rhizomatic |
|---|---|---|---|
| A | Read a supplied finite file and preserve the supplied scalar values and field names. | Existing | Existing |
| B | Select, project and join on explicitly named fields with exact typed equality. | Existing | Proposed |
| C | Group by an explicit key and count distinct supplied identifiers within each group. | Existing | Proposed |
| D | Combine sets by identity and ignore byte-identical retries while rejecting conflicting bodies for the same identity. | Proposed | Proposed |
| E | Retain each statement's issuer, identifier, labelled references and source version without transferring the issuer across a reference. | Proposed | Proposed |
| F | At a chosen snapshot, a valid cancellation of a specific act by its issuer disables just that act and preserves the original in history. | Proposed | Proposed |
| G | Carry a named, versioned decision with its inputs and allow an offline fork that leaves the original addressable. | Proposed | Proposed |
| H | Distinguish an omitted required input from a supplied, complete set with no qualifying evidence. | Proposed | Proposed |
| I | Retain the distinct supporting statement IDs per result and report additions and removals between snapshots. | Proposed | Proposed |
| J | Infer factual truth, authentic authorship or an unstated relationship from prose or a repository name. | Absent | Absent |

For F the exercise supplies issuer identities and valid cancellations as facts. No delegated cancellation or chains occur.
An identity here is a stable symbolic label. No encoding or signature design follows from the label.
The offline input names its snapshot, available fields and supplied rules. A fork has its own label and parent.
The same capabilities may be written as ordinary relations and views or expressed by a proposed finite program.
Any trial-specific condition inside a purported general capability still counts as a reader decision.
If a trace needs another capability, log and define it here for both arms before scoring.
Report used setup rows and proposed rows separately for each arm. Charge one per used proposed row in the sensitivity check.
Keep capabilities used solely for the pass/fail controls out of the winning margin in both counts.
