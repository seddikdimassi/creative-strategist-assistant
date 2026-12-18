import { describe, expect, it } from "vitest";
import { EPISTEMIC_STATUSES } from "./epistemic.js";

describe("EPISTEMIC_STATUSES", () => {
  it("contient exactement les 5 statuts du contrat", () => {
    expect(EPISTEMIC_STATUSES).toEqual(["fact", "claim", "inference", "hypothesis", "unknown"]);
  });
});
