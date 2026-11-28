import { useEffect, useState } from "react";

import { ApiError, loadIdentitySummary } from "../api";
import type { AssessmentCitation, Citation, IdentitySummary, Workspace } from "../types";
import { formatMoney, useCaseAssessment } from "./CaseAssessment";

function messageFor(error: unknown): string {
  if (error instanceof ApiError) return error.problem.detail;
  return error instanceof Error ? error.message : "The data could not be loaded.";
}

function CitationButtons({
  citations,
  onCitation,
}: {
  citations: AssessmentCitation[];
  onCitation: (citation: Citation) => void;
}) {
  if (!citations.length) return null;
  return (
    <div className="field-actions">
      {citations.slice(0, 2).map((citation, index) => (
        <button
          type="button"
          className="text-button"
          key={`${citation.document_id}-${citation.page}-${index}`}
          onClick={() => onCitation({ ...citation, bbox: null })}
        >
          View source (page {citation.page})
        </button>
      ))}
    </div>
  );
}

export interface FraudSignal {
  id: string;
  title: string;
  detail: string;
  status: string;
  tone: "warning" | "neutral" | "success";
}

/** Inconsistencies the platform already detects, used by the Fraud review tab and the JSON export. */
export function buildFraudSignals(workspace: Workspace, identity: IdentitySummary | null): FraudSignal[] {
  const signals: FraudSignal[] = [];
  for (const exception of workspace.case_review.exceptions) {
    if (exception.kind !== "cross_document_conflict") continue;
    signals.push({
      id: `conflict-${exception.id}`,
      title: exception.title,
      detail: exception.message || "Values for the same field differ between documents.",
      status: exception.status === "resolved" ? "Reviewed" : "Needs review",
      tone: exception.status === "resolved" ? "success" : "warning",
    });
  }
  for (const row of identity?.matches ?? []) {
    if (row.match_status !== "mismatch" && row.match_status !== "review_required") continue;
    const values = [
      row.kyc_value ? `KYC: ${row.kyc_value}` : null,
      row.aadhaar_value ? `Aadhaar: ${row.aadhaar_value}` : null,
      row.pan_value ? `PAN: ${row.pan_value}` : null,
    ].filter(Boolean).join(" | ");
    signals.push({
      id: `identity-${row.field}`,
      title: `${row.label} ${row.match_status === "mismatch" ? "does not match" : "needs review"} across identity documents`,
      detail: [values, row.explanation].filter(Boolean).join(". "),
      status: identity?.review.status === "completed" ? "Reviewed" : "Needs review",
      tone: identity?.review.status === "completed" ? "success" : "warning",
    });
  }
  for (const issue of identity?.issues ?? []) {
    if (!["invalid_format", "verification_failed"].includes(issue.category)) continue;
    signals.push({
      id: `identity-issue-${issue.code}-${issue.subject ?? ""}-${issue.field ?? ""}`,
      title: issue.category === "invalid_format" ? "Identity number format is invalid" : "Identity verification failed",
      detail: issue.message,
      status: issue.severity === "error" ? "Needs review" : "Advisory",
      tone: "warning",
    });
  }
  return signals;
}

/**
 * Consistency signals for fraud review. These are inconsistencies the platform already detects;
 * they are prompts for human review, never a fraud finding.
 */
export function FraudReviewPanel({
  workspace,
  refreshKey,
  onOpenReview,
}: {
  workspace: Workspace;
  refreshKey: string;
  onOpenReview: () => void;
}) {
  const caseId = workspace.case.external_case_id;
  const [identity, setIdentity] = useState<IdentitySummary | null>(null);
  const [identityError, setIdentityError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setIdentityError(null);
    loadIdentitySummary(caseId)
      .then((summary) => { if (!cancelled) setIdentity(summary); })
      .catch((error: unknown) => { if (!cancelled) setIdentityError(messageFor(error)); });
    return () => { cancelled = true; };
  }, [caseId, refreshKey]);

  const signals = buildFraudSignals(workspace, identity);

  const processed = workspace.documents.filter((item) => ["completed", "review_required"].includes(item.status));
  return (
    <section className="card-section">
      <div className="section-heading">
        <div>
          <h3>Fraud review</h3>
          <p>Inconsistencies found across the uploaded documents and identity checks. These are prompts for review, not a fraud finding.</p>
        </div>
        {signals.some((signal) => signal.tone === "warning") ? (
          <button type="button" className="secondary-button compact" onClick={onOpenReview}>Open HITL review</button>
        ) : null}
      </div>
      {identityError ? <p className="data-note" role="status">Identity checks could not be loaded: {identityError}</p> : null}
      {signals.length ? (
        <div className="evidence-list">
          {signals.map((signal) => (
            <article className="evidence-row" key={signal.id}>
              <div className="evidence-value-block">
                <div className="evidence-label-line">
                  <h4>{signal.title}</h4>
                  <span className={`tag ${signal.tone}`}>{signal.status}</span>
                </div>
                <div className="field-value">{signal.detail}</div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="section-empty-state">
          <strong>{processed.length ? "No inconsistencies detected" : "No processed documents yet"}</strong>
          <p>
            {processed.length
              ? `Checked ${processed.length} processed document${processed.length === 1 ? "" : "s"} for cross-document conflicts and identity mismatches. This does not rule out fraud.`
              : "Upload and process case documents to run consistency checks."}
          </p>
        </div>
      )}
    </section>
  );
}

/**
 * Reinsurance view: total sum at risk from the proposed and existing cover. Whether the case
 * exceeds the insurer's retention limit is not decided here, because no retention limit is configured.
 */
export function ReinsurancePanel({
  workspace,
  refreshKey,
  onCitation,
}: {
  workspace: Workspace;
  refreshKey: string;
  onCitation: (citation: Citation) => void;
}) {
  const assessment = useCaseAssessment(workspace.case.external_case_id, refreshKey);
  const exposure = assessment.view?.latest?.result.financial.exposure ?? null;

  return (
    <section className="card-section">
      <div className="section-heading">
        <div>
          <h3>Reinsurance</h3>
          <p>Total sum at risk for this life, from the selected product and cover stated in the uploaded documents.</p>
        </div>
      </div>
      {assessment.loading && !assessment.view ? <p className="data-note" role="status">Loading exposure…</p> : null}
      {assessment.error && !assessment.view ? <p className="data-note" role="alert">{assessment.error}</p> : null}
      {exposure ? (
        <div className="evidence-list">
          <article className="evidence-row">
            <div className="evidence-value-block">
              <div className="evidence-label-line"><h4>Proposed sum assured</h4></div>
              <div className="field-value">{formatMoney(exposure.proposed_sum_assured, exposure.currency)}</div>
              <small className="muted">From the product selected for this case</small>
            </div>
          </article>
          <article className="evidence-row">
            <div className="evidence-value-block">
              <div className="evidence-label-line"><h4>Existing life cover</h4></div>
              <div className="field-value">{formatMoney(exposure.existing_cover.amount, exposure.currency)}</div>
              {exposure.existing_cover.reason ? <small className="muted">{exposure.existing_cover.reason}</small> : null}
            </div>
            <CitationButtons citations={exposure.existing_cover.citations} onCitation={onCitation} />
          </article>
          <article className="evidence-row">
            <div className="evidence-value-block">
              <div className="evidence-label-line"><h4>Total sum at risk</h4></div>
              <div className="field-value">{formatMoney(exposure.total_exposure, exposure.currency)}</div>
              {exposure.total_exposure === null ? (
                <small className="muted">Needs both the proposed sum assured and the existing cover.</small>
              ) : null}
            </div>
          </article>
          <article className="evidence-row">
            <div className="evidence-value-block">
              <div className="evidence-label-line"><h4>Retention limit and cession</h4><span className="tag neutral">Not assessed</span></div>
              <div className="field-value">No retention limit or reinsurance treaty is configured, so the system does not say whether this case needs facultative reinsurance.</div>
            </div>
          </article>
        </div>
      ) : !assessment.loading && !assessment.error ? (
        <div className="section-empty-state">
          <strong>No exposure calculated yet</strong>
          <p>The case assessment has not been generated. Process the case documents first.</p>
        </div>
      ) : null}
    </section>
  );
}
