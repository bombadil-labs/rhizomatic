// Input preparation for a received Basis: spec/alg2/14-basis.md §3 step 1.

import type { BasisItem } from "./basis.ts";
import type { ProgramGraph } from "./program.ts";
import { checkInputsWith, INPUTS_LIMITS, InputsWork, type CheckInputs } from "./internal/inputs.ts";

export {
  BasisInputs, InputsWork, INPUTS_LIMITS, inputsArgument, inputsBasis, inputsChild, inputsComponent, inputsComponents, inputsEntry, inputsField,
  inputsGraph, inputsInstance, inputsInstances, inputsMember, inputsPublication, inputsSlot, isBasisInputs,
  type CheckInputs, type InputsComponentFields, type InputsInstanceFields, type InputsLimits,
} from "./internal/inputs.ts";

export function checkBasisInputs(basis: BasisItem, graph: ProgramGraph, meter: InputsWork = new InputsWork()): CheckInputs {
  return checkInputsWith(basis, graph, meter, INPUTS_LIMITS);
}
