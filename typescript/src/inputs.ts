// Input preparation for a received Basis: spec/alg2/14-basis.md §3 step 1.

import type { BasisItem } from "./basis.ts";
import { freshBudget, type Limits } from "./internal/budget.ts";
import type { ProgramGraph } from "./program.ts";
import { checkInputsIn, type CheckInputs } from "./internal/inputs.ts";

export {
  BasisInputs, inputsArgument, inputsBasis, inputsChild, inputsComponent, inputsComponents, inputsEntry, inputsField,
  inputsGraph, inputsInstance, inputsInstances, inputsMember, inputsPublication, inputsSlot, isBasisInputs,
  type CheckInputs, type InputsComponentFields, type InputsInstanceFields,
} from "./internal/inputs.ts";

export function checkBasisInputs(basis: BasisItem, graph: ProgramGraph, limits?: Limits): CheckInputs {
  return checkInputsIn(basis, graph, freshBudget(limits));
}
