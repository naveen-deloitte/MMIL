"""Agent report extraction with a synthetic document."""

from __future__ import annotations

from fastapi.testclient import TestClient

from test_proposal import create_case, pdf, process_all, upload

CASE = "UW-AGENT-1"
H = {"X-Demo-Cases": CASE}

AGENT_LINES = [
    "AGENT'S CONFIDENTIAL REPORT",
    "Agent Name: Anil Kumar",
    "Agent Code: AG-10234",
    "Report Date: 12/11/2026",
    "Relationship with Life Assured: Family friend",
    "Years Known: 6",
    "Met Life Assured in Person: Yes",
    "Occupation: Software engineer",
    "Estimated Annual Income: 1600000",
    "Health Observations: No visible health concerns",
    "Lifestyle: Non-smoker, no hazardous hobbies",
    "Recommendation: Recommend standard acceptance",
]


def test_agent_report_fields_are_extracted_locally(client: TestClient, app) -> None:
    create_case(client, CASE)
    document = upload(client, pdf(AGENT_LINES), "agent_report", "agent-1", case_id=CASE)
    assert document["document_type"] == "agent_report"
    process_all(app)

    workspace = client.get(f"/api/v1/cases/{CASE}/workspace", headers=H).json()
    run = next(r for r in workspace["runs"] if r["document_id"] == document["id"])
    assert run["provider"] == "deterministic-local"
    values = {
        field["field_path"]: field["candidate_value"]
        for field in workspace["fields"]
        if field["document_id"] == document["id"]
    }
    assert values["agent.name"] == "Anil Kumar"
    assert values["agent.code"] == "AG-10234"
    assert values["agent.report_date"] == "2026-11-12"
    assert values["agent.relationship"] == "Family friend"
    assert values["agent.years_known"] == 6
    assert values["agent.met_in_person"] == "Yes"
    assert values["agent.observed_occupation"] == "Software engineer"
    assert float(values["agent.estimated_income"]) == 1600000
    assert values["agent.health_observations"] == "No visible health concerns"
    assert values["agent.lifestyle_observations"] == "Non-smoker, no hazardous hobbies"
    assert values["agent.recommendation"] == "Recommend standard acceptance"
