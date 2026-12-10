"""Render Maven Failsafe's actual per-test results in the Actions job summary."""

import os
from pathlib import Path
import xml.etree.ElementTree as ET


def render(results: Path) -> tuple[str, bool]:
    lines = ["## PostgreSQL integration tests", ""]
    cases = [
        case
        for report in sorted(results.glob("TEST-*.xml"))
        for case in ET.parse(report).getroot().iter("testcase")
    ]
    if not cases:
        return "\n".join(lines + ["No integration test report was produced. Check the Maven step log.", ""]), False

    labels = {"passed": "Passed", "failure": "Failed", "error": "Error", "skipped": "Skipped"}
    counts = dict.fromkeys(labels, 0)
    rows = []
    for case in cases:
        status = next((name for name in ("error", "failure", "skipped") if case.find(name) is not None), "passed")
        counts[status] += 1
        name = case.attrib.get("name", "").replace("|", "&#124;").replace("\n", " ")
        rows.append(f"| {name} | {labels[status]} |")
    lines.extend([" · ".join(f"{labels[status]} {count}" for status, count in counts.items()), "",
                  "| Test | Result |", "| --- | --- |", *rows, ""])
    return "\n".join(lines), counts["passed"] == len(cases)


if __name__ == "__main__":
    summary, passed = render(Path("erp/target/failsafe-reports"))
    if summary_path := os.environ.get("GITHUB_STEP_SUMMARY"):
        with Path(summary_path).open("a", encoding="utf-8") as output:
            output.write(summary)
    else:
        print(summary)
    raise SystemExit(0 if passed else 1)
