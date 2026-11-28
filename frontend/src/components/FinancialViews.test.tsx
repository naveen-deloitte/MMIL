import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { DocumentSummary, EvidenceField } from "../types";
import { FinancialViews } from "./FinancialViews";

let next = 0;
function field(path: string, label: string, value: unknown, unit: string | null = "INR", group = "Income evidence"): EvidenceField {
  next += 1;
  return {
    id: `f${next}`,
    document_id: "d1",
    run_id: "r1",
    field_path: path,
    label,
    ui_section: "bank_details",
    ui_group: group,
    source_literal: value === null ? null : String(value),
    candidate_value: value,
    effective_value: value,
    data_type: typeof value === "number" ? "decimal" : "text",
    unit,
    extraction_status: value === null ? "not_found" : "found",
    confidence: value === null ? null : 0.9,
    validations: [],
    citations: [],
    review_state: "pending",
    review_version: 0,
    latest_review: null,
  } as EvidenceField;
}

const fields = [
  field("financial.document_kind", "Financial document kind", "FINANCIAL UNDERWRITING & INCOME EVIDENCE REPORT", null, "Document"),
  field("financial.annual_income", "Annual income (evidenced)", 1560000),
  field("financial.declared_income", "Annual income (declared on proposal)", 1800000),
  field("financial.employer_compensation", "Employer fixed compensation (annual)", 1560000),
  field("financial.annualised_net_credits", "Annualised net salary credits", 1440000),
  field("financial.monthly_salary_credit", "Average monthly salary credit (bank)", 120000),
  field("financial.income_difference", "Declared vs evidenced income difference", 240000, "INR", "Income reconciliation"),
  field("financial.income_difference_pct", "Declared income above evidence", 15.4, "%", "Income reconciliation"),
  field("financial.monthly_emi", "Monthly loan EMI", 28000, "INR", "Existing insurance & liabilities"),
  field("financial.proposed_annual_premium", "Proposed annual premium", 20000, "INR", "Premium & affordability"),
  field("financial.existing_policy_count", "Existing in-force policies", null, null, "Existing insurance & liabilities"),
  field("financial.flag_fin_001", "Flag FIN-001", "Declared income INR 18L vs ITR INR 15.6L. Request explanation.", null, "Financial underwriting flags"),
  field("financial.flag_fin_005", "Flag FIN-005", null, null, "Financial underwriting flags"),
];

describe("financial report view", () => {
  it("shows a structured report with reconciliation, affordability and flags", () => {
    render(
      <FinancialViews
        document={{ filename: "report.pdf" } as DocumentSummary}
        fields={fields}
        emptyMessage="none"
        onCitation={vi.fn()}
        onReview={vi.fn()}
      />,
    );

    expect(screen.getByRole("heading", { name: "Financial Underwriting & Income Evidence Report" })).toBeInTheDocument();
    expect(screen.getByText("Declared is 15.4% higher")).toBeInTheDocument();

    const reconciliation = screen.getByRole("region", { name: "Declared vs evidenced income" });
    const itrRow = within(reconciliation).getByText("Tax / income evidence (ITR)").closest("tr")!;
    expect(itrRow).toHaveTextContent("15.4% higher");
    expect(within(reconciliation).getByText("Annualised net bank salary credits").closest("tr")).toHaveTextContent("25.0% higher");

    const affordability = screen.getByRole("region", { name: "Affordability ratios" });
    expect(affordability).toHaveTextContent("1.39%");
    expect(affordability).toHaveTextContent("23.3%");

    const flags = screen.getByRole("region", { name: "Financial underwriting flags" });
    expect(flags).toHaveTextContent("Request explanation.");
    expect(flags).not.toHaveTextContent("FIN-005");

    const missing = screen.getByText("Not detected:").parentElement!;
    expect(missing).toHaveTextContent("Existing in-force policies");
    expect(missing).not.toHaveTextContent("Flag FIN-005");
  });
});
