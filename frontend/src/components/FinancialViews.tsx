import type { DocumentSummary, EvidenceField } from "../types";
import { EvidenceRow } from "./EvidenceViews";

interface FinancialViewsProps {
  document: DocumentSummary | null;
  fields: EvidenceField[];
  emptyMessage: string;
  onCitation: (field: EvidenceField, citationIndex?: number) => void;
  onReview: (field: EvidenceField) => void;
}

/** Headline figures shown as cards at the top of the report. */
const SUMMARY_FIELDS = [
  "financial.annual_income",
  "financial.declared_income",
  "financial.income_difference",
  "financial.existing_life_cover",
  "financial.proposed_cover",
  "financial.combined_cover",
  "financial.monthly_emi",
  "financial.employer",
];

/** Annual income sources compared against the declared income. */
const RECONCILIATION_SOURCES: Array<{ path: string; label: string }> = [
  { path: "financial.annual_income", label: "Tax / income evidence (ITR)" },
  { path: "financial.employer_compensation", label: "Employer fixed compensation" },
  { path: "financial.annualised_net_credits", label: "Annualised net bank salary credits" },
];

const FLAG_PREFIX = "financial.flag_";
const INR = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

function isPresent(field: EvidenceField | undefined): boolean {
  return field !== undefined
    && field.candidate_value !== null
    && field.candidate_value !== undefined
    && field.candidate_value !== ""
    && field.review_state !== "rejected";
}

function amount(field: EvidenceField | undefined): number | null {
  if (!field || !isPresent(field)) return null;
  const value = Number(field.effective_value);
  return Number.isFinite(value) ? value : null;
}

function displayValue(field: EvidenceField): string {
  const value = field.effective_value;
  if (value === null || value === undefined || value === "") return "Not found";
  if (field.unit === "INR") {
    const number = Number(value);
    if (!Number.isNaN(number)) return INR.format(number);
  }
  if (field.unit === "%") return `${String(value)}%`;
  return String(value);
}

function percent(value: number): string {
  return `${value.toFixed(value < 10 ? 2 : 1)}%`;
}

/** Report titles are often printed in capitals; show them in sentence-friendly case. */
function titleFor(value: string): string {
  if (value !== value.toUpperCase()) return value;
  return value.toLowerCase().replace(/\b([a-z])/g, (letter) => letter.toUpperCase());
}

/** Purpose-built review layout for financial documents (salary slip, ITR, Form 16, bank statement, financial report). */
export function FinancialViews({ document, fields, emptyMessage, onCitation, onReview }: FinancialViewsProps) {
  if (fields.length === 0) {
    return (
      <section className="card-section financial-view">
        <p className="data-note">{emptyMessage}</p>
      </section>
    );
  }

  const byPath = new Map(fields.map((field) => [field.field_path, field]));
  const kind = byPath.get("financial.document_kind");
  const kindLabel = kind && isPresent(kind) ? titleFor(String(kind.effective_value)) : "Financial document";
  const reviewStatus = byPath.get("financial.review_status");
  const found = fields.filter(isPresent);
  const missing = fields.filter((field) => !isPresent(field) && !field.field_path.startsWith(FLAG_PREFIX));
  const pending = fields.filter((field) => field.review_state === "pending").length;
  const flags = fields.filter((field) => field.field_path.startsWith(FLAG_PREFIX) && isPresent(field));

  const summary = SUMMARY_FIELDS
    .map((path) => byPath.get(path))
    .filter((field): field is EvidenceField => Boolean(field));
  const differencePct = byPath.get("financial.income_difference_pct");

  const declared = amount(byPath.get("financial.declared_income"));
  const reconciliation = RECONCILIATION_SOURCES
    .map((source) => ({ ...source, field: byPath.get(source.path), value: amount(byPath.get(source.path)) }))
    .filter((row) => row.value !== null);

  const premium = amount(byPath.get("financial.proposed_annual_premium"));
  const annualCredits = amount(byPath.get("financial.annualised_net_credits"));
  const monthlyCredit = amount(byPath.get("financial.monthly_salary_credit"));
  const emi = amount(byPath.get("financial.monthly_emi"));
  const affordability = [
    premium !== null && annualCredits ? { label: "Premium as share of annualised net credits", value: percent((premium / annualCredits) * 100) } : null,
    emi !== null && monthlyCredit ? { label: "Loan EMI as share of monthly net credit", value: percent((emi / monthlyCredit) * 100) } : null,
  ].filter((item): item is { label: string; value: string } => item !== null);

  const groups: Array<{ name: string; fields: EvidenceField[] }> = [];
  for (const field of found) {
    if (field.field_path.startsWith(FLAG_PREFIX)) continue;
    const name = field.ui_group || "Details";
    const group = groups.find((item) => item.name === name);
    if (group) group.fields.push(field);
    else groups.push({ name, fields: [field] });
  }

  return (
    <div className="financial-view" role="tabpanel" aria-label="Financial document review">
      <section className="kyc-hero">
        <div>
          <span className="eyebrow">Financial evidence · source-linked extraction</span>
          <h2>{kindLabel}</h2>
          <p>{document?.filename ?? "Financial document"}</p>
        </div>
        <div className="financial-hero-meta">
          <span className="tag neutral">{found.length} of {fields.length} found</span>
          {pending ? <span className="tag warning">{pending} to review</span> : null}
          {reviewStatus && isPresent(reviewStatus) ? <span className="tag warning">Report status: {String(reviewStatus.effective_value).toLowerCase()}</span> : null}
        </div>
      </section>

      <section className="financial-summary" aria-label="Financial summary">
        {summary.map((field) => (
          <article className={`financial-summary-card ${isPresent(field) ? "" : "missing"}`} key={field.id}>
            <span>{field.label}</span>
            <strong>{displayValue(field)}</strong>
            {field.field_path === "financial.income_difference" && differencePct && isPresent(differencePct) ? (
              <small>Declared is {String(differencePct.effective_value)}% higher</small>
            ) : null}
          </article>
        ))}
      </section>

      {declared !== null && reconciliation.length ? (
        <section className="card-section" aria-label="Declared vs evidenced income">
          <div className="section-heading">
            <div>
              <h3>Declared vs evidenced income</h3>
              <p>Declared annual income compared with each income source in this document. Differences are calculated from the extracted values.</p>
            </div>
          </div>
          <table className="financial-table">
            <thead>
              <tr><th scope="col">Source</th><th scope="col">Annual amount</th><th scope="col">Declared vs this source</th></tr>
            </thead>
            <tbody>
              <tr><td>Declared on proposal</td><td>{INR.format(declared)}</td><td>—</td></tr>
              {reconciliation.map((row) => {
                const gap = declared - (row.value as number);
                const share = row.value ? (gap / (row.value as number)) * 100 : 0;
                return (
                  <tr key={row.path}>
                    <td>{row.label}</td>
                    <td>{INR.format(row.value as number)}</td>
                    <td className={gap > 0 ? "financial-gap" : ""}>
                      {gap === 0 ? "Matches" : `${gap > 0 ? "+" : "−"}${INR.format(Math.abs(gap))} (${percent(Math.abs(share))} ${gap > 0 ? "higher" : "lower"})`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ) : null}

      {affordability.length ? (
        <section className="card-section" aria-label="Affordability ratios">
          <div className="section-heading">
            <div>
              <h3>Affordability ratios</h3>
              <p>Calculated from the extracted values. Context only, not an affordability decision.</p>
            </div>
          </div>
          <div className="financial-summary">
            {affordability.map((item) => (
              <article className="financial-summary-card" key={item.label}>
                <span>{item.label}</span>
                <strong>{item.value}</strong>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {flags.length ? (
        <section className="card-section" aria-label="Financial underwriting flags">
          <div className="section-heading">
            <div>
              <h3>Financial underwriting flags</h3>
              <p>Flags written in the report. Each needs underwriter review; none implies an automatic decision.</p>
            </div>
            <span className="tag warning">{flags.length} flag{flags.length === 1 ? "" : "s"}</span>
          </div>
          <div className="evidence-list">
            {flags.map((field) => (
              <EvidenceRow key={field.id} field={field} onCitation={onCitation} onReview={onReview} />
            ))}
          </div>
        </section>
      ) : null}

      {groups.map((group) => (
        <section className="card-section" key={group.name} aria-label={group.name}>
          <div className="section-heading">
            <h3>{group.name}</h3>
          </div>
          <div className="evidence-list">
            {group.fields.map((field) => (
              <EvidenceRow key={field.id} field={field} onCitation={onCitation} onReview={onReview} />
            ))}
          </div>
        </section>
      ))}

      {found.length === 0 ? (
        <section className="card-section">
          <p className="quiet-message">
            No financial details were detected. Values are matched only when labelled, for example "Annual Income: 1800000" or a table row label followed by its value.
          </p>
        </section>
      ) : null}

      {missing.length ? (
        <p className="financial-missing">
          <strong>Not detected:</strong> {missing.map((field) => field.label).join(", ")}
        </p>
      ) : null}

      <p className="data-note">Extracted values are used in the case assessment once reviewed.</p>
    </div>
  );
}
