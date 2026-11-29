import { describe, expect, it, vi } from "vitest";

import type { EvidenceField, Workspace } from "./types";

vi.mock("./api", () => ({
  ApiError: class ApiError extends Error {
    problem = { detail: "not found" };
  },
  loadCaseAssessment: vi.fn(async () => ({
    case_id: "UW-1",
    latest: {
      result: {
        financial: {
          exposure: {
            currency: "INR",
            proposed_sum_assured: 1000000,
            existing_cover: { status: "declared", amount: 500000, reason: null, citations: [] },
            total_exposure: 1500000,
          },
        },
      },
    },
  })),
  loadIdentitySummary: vi.fn(async () => {
    throw new Error("identity service down");
  }),
  loadProposal: vi.fn(async () => ({ case_id: "UW-1", sections: [] })),
}));

const { buildCaseExport, caseExportFilename } = await import("./caseExport");

const field = {
  id: "f1",
  document_id: "d1",
  field_path: "agent.name",
  label: "Agent name",
  effective_value: "Anil Kumar",
  candidate_value: "Anil Kumar",
  unit: null,
  review_state: "pending",
  extraction_status: "found",
  confidence: 0.9,
  citations: [],
} as unknown as EvidenceField;

const workspace = {
  case: { external_case_id: "UW-1" },
  documents: [{ id: "d1", filename: "agent.pdf", status: "completed" }],
  runs: [],
  fields: [field],
  additional_facts: [],
  counts: {},
  case_review: { exceptions: [] },
} as unknown as Workspace;

describe("case JSON export", () => {
  it("includes every underwriting tab and marks failed sections as unavailable", async () => {
    const data = await buildCaseExport(workspace, { "Agent report": [field] });

    expect(data.export_format).toBe("mmil-case-export");
    expect(data.underwriting["Agent report"]).toEqual([
      expect.objectContaining({ label: "Agent name", value: "Anil Kumar", filename: "agent.pdf" }),
    ]);
    expect(data.underwriting["Reinsurance"]).toEqual(expect.objectContaining({ total_exposure: 1500000 }));
    expect(data.underwriting["Fraud review"]).toEqual(expect.objectContaining({ identity_checks: "unavailable" }));
    expect(data.identity).toEqual({ status: "unavailable", error: "identity service down" });
    expect(data.proposal).toEqual({ status: "loaded", data: { case_id: "UW-1", sections: [] } });
    expect(data.workspace.fields).toHaveLength(1);
  });

  it("builds a safe, timestamped filename", () => {
    expect(caseExportFilename("UW 1/2", new Date("2026-11-28T15:04:00Z"))).toBe(
      "UW_1_2-underwriting-export-20261128-1504.json",
    );
  });
});
