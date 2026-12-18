import type { CreativeRun, RunAction } from "@jalgha/core";

/** Chaque étape reçoit le run et de quoi le modifier : elle ne calcule rien elle-même. */
export interface StepProps {
  readonly run: CreativeRun;
  readonly dispatch: (action: RunAction) => void;
}
