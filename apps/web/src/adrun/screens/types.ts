import type { AdAction, AdRun } from "@jalgha/core";

export interface ScreenProps {
  readonly run: AdRun;
  readonly dispatch: (action: AdAction) => void;
}
