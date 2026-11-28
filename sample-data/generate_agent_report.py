"""Generate a synthetic agent report PDF for local demos of the Agent report tab."""

from __future__ import annotations

from pathlib import Path

import pymupdf

# Each line uses a label that config/document-types/agent-report.v1.json recognises.
LINES = [
    "SYNTHETIC DEMO - NOT A REAL PERSON OR AGENT",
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
    "End of synthetic report",
]


def generate(output: Path) -> Path:
    output.parent.mkdir(parents=True, exist_ok=True)
    document = pymupdf.open()
    page = document.new_page(width=595, height=842)
    y = 72
    for index, line in enumerate(LINES):
        size = 13 if index < 2 else 11
        font = "hebo" if index < 2 else "helv"
        page.insert_text((56, y), line, fontsize=size, fontname=font, color=(0.1, 0.1, 0.1))
        y += 32 if index < 2 else 26
    document.set_metadata(
        {
            "title": "Synthetic agent report for IDP testing",
            "author": "Generated test fixture",
            "subject": "Contains no real personal information",
        }
    )
    document.save(output, garbage=4, deflate=True)
    document.close()
    return output


if __name__ == "__main__":
    target = Path(__file__).with_name("synthetic-agent-report.pdf")
    print(generate(target))
