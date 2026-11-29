# How the Workbench Assesses a Case

This note explains how the case assessment cards (AI Recommendation, Financial Cover Exposure, Premium Impact and Risk Score) are produced, and which rules sit behind them.

## 1. The process

1. **Extract.** The AI reads each uploaded document (medical report, financial document, KYC form, Aadhaar, PAN) and pulls out values such as BMI, HbA1c, blood pressure, annual income and existing cover. Every value keeps a link to the page it came from.
2. **Check against rules.** A configured rule set compares those values with set thresholds. Each rule either triggers, does not trigger, or cannot be evaluated because the evidence is missing.
3. **Score and recommend.** The risk score adds up the points of the triggered rules. The recommendation depends on which kinds of rules triggered.
4. **Underwriter decides.** The system never approves or declines a case. The underwriter reviews the evidence and records the final decision.

The scoring is rule-based and transparent. Every point in the score traces back to a named rule and a cited document page.

## 2. The rules

| # | Rule | What is checked | Source document | Points | Outcome |
|---|---|---|---|---|---|
| 1 | HIV screening reactive | HIV screening result is reactive or positive | Medical report | 40 | Refer |
| 2 | BMI above 35 | BMI greater than 35 | Medical report | 25 | Refer |
| 3 | HbA1c 6.5% or higher | HbA1c of 6.5% or more | Medical report | 25 | Refer |
| 4 | High systolic blood pressure | Systolic reading above 160 mmHg | Medical report | 20 | Refer |
| 5 | Cover above 20× income | (Proposed sum assured + existing cover) ÷ annual income is greater than 20 | Product selection + financial document | 20 | Refer |
| 6 | Identity mismatch | Aadhaar or PAN details do not match the KYC form | KYC form, Aadhaar, PAN | 15 | Refer |
| 7 | High sum assured | Proposed sum assured above ₹2 crore | Product selection | 10 | Refer |
| 8 | Tobacco use declared | Any tobacco use stated (anything other than "No", "None", "Never" or "Non-smoker") | Medical report | 10 | Advisory |
| 9 | Several flagged lab values | 3 or more lab results flagged High, Low or Abnormal by the report | Medical report | 10 | Advisory |

**Outcome types**
- **Refer:** the finding needs an underwriter's judgement before a decision.
- **Advisory:** the finding is highlighted for attention but does not require a referral on its own.

## 3. Risk score

**Risk score = the sum of the points of every triggered rule, capped at 100.**

| Score | Band | Meaning |
|---|---|---|
| 0–19 | Low | No significant adverse rule triggered. |
| 20–49 | Moderate | Some adverse rules triggered; review the evidence. |
| 50–100 | High | Several or severe rules triggered; detailed review needed. |

The score is not assessed at all when no rule can be evaluated with the evidence available.

## 4. AI Recommendation

| Situation | Recommendation |
|---|---|
| At least one **Refer** rule triggered | **Refer to underwriter** |
| Only **Advisory** rules triggered | **Review highlighted findings** |
| No rule triggered | **No adverse rule triggered** (this is not an approval) |
| No documents processed yet | **Awaiting evidence** |

The recommendation text also reports:
- the number of rules that could not be evaluated for lack of evidence, and
- the number of open review exceptions (HILT) still pending.

## 5. Financial Cover Exposure

**Total exposure = proposed sum assured + existing life cover**

- The proposed sum assured comes from the product selected when the case was created.
- Existing life cover comes from the uploaded financial document.
- The cover-to-income multiple, used by rule 5, is the total exposure ÷ the annual income stated in the financial document.

## 6. Premium

The proposed premium is calculated from the product catalogue when the case is created.

| Product | Pricing method | Applicant details needed |
|---|---|---|
| Health Secure | Rate per ₹1,000 of cover by age band | Age |
| Term Shield | Rate per ₹1,000 of cover by age band, gender and smoking status | Age, gender, smoking status |
| Savings Builder | Fixed premium table by sum assured and frequency | None |

**Health Secure rates**

| Age | Rate per ₹1,000 |
|---|---|
| 18–35 | ₹12 |
| 36–45 | ₹16 |
| 46–55 | ₹24 |
| 56–65 | ₹36 |

**Formula:** (sum assured ÷ 1,000) × rate, then 18% tax is added.

**Premium Impact** (a revised premium after assessment) shows "Not Available" until an approved pricing rule for revised premiums is configured. The system does not estimate it.

## 7. Worked example

A case with:
- Proposed sum assured ₹10,00,000 (Health Secure, applicant aged 30)
- Existing life cover ₹50,00,000
- Annual income ₹15,60,000
- HbA1c at or above 6.5% in the medical report

| Card | Result | Why |
|---|---|---|
| Premium | ₹14,160 per year | 1,000 × ₹12 = ₹12,000, plus 18% tax |
| Financial Cover Exposure | ₹60,00,000 | ₹10,00,000 + ₹50,00,000 |
| Cover-to-income rule | Not triggered | ₹60,00,000 ÷ ₹15,60,000 ≈ 3.8×, below 20× |
| HbA1c rule | Triggered, 25 points | HbA1c of 6.5% or higher |
| Risk Score | 35 / 100 (Moderate) | 25 (HbA1c) + 10 (one advisory rule: tobacco or flagged labs) |
| AI Recommendation | Refer to underwriter | A Refer rule (HbA1c) triggered |

## 8. Safeguards

- **Missing evidence is never guessed.** A rule without the data it needs is marked "could not be evaluated" and adds no points.
- **Everything is traceable.** Each triggered rule links to the extracted value and the document page it came from.
- **Every result is versioned and audited.** Each assessment is saved as a version, along with the rule set version and checksum, so past results can be reproduced.
- **The human makes the decision.** The assessment is decision support only. The underwriter records the final decision.

## 9. Configuring the rules

The rules, points, thresholds and bands are held in one configuration file (`config/underwriting/demo-rules.v1.json`), and product pricing is in `config/products/`. They can be replaced with the insurer's own underwriting guidelines and rate tables without changing any code.

**Before live use**, the thresholds, points and rates above must be reviewed and replaced by the insurer's underwriting and actuarial teams. The values in this document are the current configured sample.
