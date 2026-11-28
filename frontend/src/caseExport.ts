import { ApiError, loadCaseAssessment, loadIdentitySummary, loadProposal } from "./api";
import { buildFraudSignals } from "./components/UnderwritingSignals";
import type { EvidenceField, IdentitySummary, Workspace } from "./types";

export const CASE_EXPORT_FORMAT = "mmil-case-export";
export const CASE_EXPORT_VERSION = "1.0.0";

type Loaded<T> = { status: "loaded"; data: T } | { status: "unavailable"; error: string };

function messageFor(error: unknown): string {
  if (error instanceof ApiError) return error.problem.detail;
  return error instanceof Error ? error.message : "Could not be loaded.";
}

async function settle<T>(promise: Promise<T>): Promise<Loaded<T>> {
  try {
    return { status: "loaded", data: await promise };
  } catch (error) {
    return { status: "unavailable", error: messageFor(error) };
  }
}

function exportField(field: EvidenceField, filenames: Map<string, string>) {
  return {
    label: field.label,
    field_path: field.field_path,
    value: field.effective_value,
    extracted_value: field.candidate_value,
    unit: field.unit,
    review_state: field.review_state,
    extraction_status: field.extraction_status,
    confidence: field.confidence,
    document_id: field.document_id,
    filename: filenames.get(field.document_id) ?? null,
    citations: field.citations,
  };
}

/**
 * Builds the full case output: every underwriting tab, the case assessment, identity checks,
 * proposal details and the raw workspace. Sections that fail to load are marked unavailable
 * instead of failing the whole export.
 */
export async function buildCaseExport(workspace: Workspace, areaFields: Record<string, EvidenceField[]>) {
  const caseId = workspace.case.external_case_id;
  const [assessment, identity, proposal] = await Promise.all([
    settle(loadCaseAssessment(caseId)),
    settle(loadIdentitySummary(caseId)),
    settle(loadProposal(caseId)),
  ]);
  const identityData: IdentitySummary | null = identity.status === "loaded" ? identity.data : null;
  const filenames = new Map(workspace.documents.map((item) => [item.id, item.filename]));
  const latestAssessment = assessment.status === "loaded" ? assessment.data.latest : null;

  const underwriting: Record<string, unknown> = {};
  for (const [area, fields] of Object.entries(areaFields)) {
    underwriting[area] = fields.map((field) => exportField(field, filenames));
  }
  underwriting["Fraud review"] = {
    note: "Inconsistencies for human review. Not a fraud finding.",
    identity_checks: identity.status,
    signals: buildFraudSignals(workspace, identityData).map(({ tone: _tone, ...signal }) => signal),
  };
  underwriting["Reinsurance"] = latestAssessment
    ? {
        ...latestAssessment.result.financial.exposure,
        retention_limit: { status: "not_assessed", reason: "No retention limit or reinsurance treaty is configured." },
      }
    : { status: "not_available", reason: "The case assessment has not been generated." };

  return {
    export_format: CASE_EXPORT_FORMAT,
    export_version: CASE_EXPORT_VERSION,
    exported_at: new Date().toISOString(),
    disclaimer: "Decision support only. Extracted values may need human review. No underwriting decision is inferred.",
    case: workspace.case,
    documents: workspace.documents,
    underwriting,
    assessment: assessment.status === "loaded" ? assessment.data : assessment,
    identity,
    proposal,
    workspace: {
      runs: workspace.runs,
      fields: workspace.fields,
      additional_facts: workspace.additional_facts,
      counts: workspace.counts,
      case_review: workspace.case_review,
    },
  };
}

export function caseExportFilename(caseId: string, at = new Date()): string {
  const safeId = caseId.replace(/[^A-Za-z0-9._-]+/g, "_") || "case";
  const stamp = at.toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-");
  return `${safeId}-underwriting-export-${stamp}.json`;
}

/** Saves the export as a .json file through the browser's download. */
export function saveJson(data: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
