"""Export only public EX1 counts and episode outcomes, without local artifact paths."""

import csv
import json
from collections import defaultdict
from pathlib import Path

SITE = Path(__file__).resolve().parents[2]
SOURCE = SITE.parent / "docs/paper/ex1"
DEST = SITE / "data/ex1"


def main():
    DEST.mkdir(exist_ok=True)
    with (SOURCE / "episodes.csv").open() as f:
        rows = list(csv.DictReader(f))
    with (SOURCE / "summary.csv").open() as f:
        summary = {r["benchmark"]: r for r in csv.DictReader(f)}
    catalog = json.loads((SITE / "data/bm/tasks.json").read_text())
    tasks = {t["bm_id"]: t["id"] for t in catalog["tasks"]}
    groups = defaultdict(list)
    for r in rows:
        if tasks[r["bm_id"]] != r["task"]:
            raise ValueError(r["bm_id"])
        groups[r["bm_id"]].append(r)
    if groups.keys() != tasks.keys() or len({r["pair_id"] for r in rows}) != 5 * len(tasks):
        raise ValueError("Catalog mismatch")
    data = {}
    for key, group in groups.items():
        if len(group) != 5 or len({r["seed"] for r in group}) != 5:
            raise ValueError(key)
        data[key] = [
            sum(r["outcome"] == "success" for r in group),
            sum(r["replay"] == "pass" for r in group),
            sum(r["outcome"] == "incomplete" for r in group),
            sum(r["replay"] == "unknown" for r in group),
            sum(r["replay"] == "fail" for r in group),
        ]
    for name, s in summary.items():
        subset = [
            r
            for r in rows
            if name == "all"
            or name == r["benchmark"]
            or (name == "native" and r["benchmark"] != "scenegen")
        ]
        if len(subset) != int(s["planned"]) or any(
            sum(r["outcome"] == k for r in subset) != int(s[k])
            for k in ("success", "failure", "incomplete")
        ):
            raise ValueError(name)
    (SITE / "assets/ex1.js").write_text(
        "window.EX1 = " + json.dumps(data, separators=(",", ":")) + ";\n"
    )
    with (DEST / "summary.csv").open("w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(summary["all"]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(summary.values())
    with (DEST / "episodes.csv").open("w", newline="") as f:
        writer = csv.DictWriter(
            f,
            fieldnames="benchmark bm_id task pair_id slot seed outcome replay source baseline".split(),
            extrasaction="ignore",
            lineterminator="\n",
        )
        writer.writeheader()
        writer.writerows(rows)


if __name__ == "__main__":
    main()
