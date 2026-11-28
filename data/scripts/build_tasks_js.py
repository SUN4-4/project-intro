"""Regenerate the BM catalog and website/assets/tasks.js.

    ~/RoboRSI/.venv/bin/python website/data/scripts/build_tasks_js.py

BM = RoboRSI Embodied Brain task Goal set. Every deployed benchmark task gets
one stable BM id (BM-001 ...), a video placeholder, and the original task ids
needed to resolve it back to the simulator.

The main gallery is intentionally static JS so it works from a plain static
host (including GitHub Pages) without a fetch on first paint. The same catalog
is also written to data/bm/tasks.json for non-browser tooling.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

WEB_ROOT = Path(__file__).resolve().parents[2]
SOURCE_ROOT = WEB_ROOT
OUTPUT_ROOT = WEB_ROOT
ARTIFACT_ROOT: Path | None = None
GROUPS = (
    ("libero", "LIBERO"),
    ("robotwin", "RoboTwin"),
    ("behavior", "BEHAVIOR-1K"),
    ("robosuite", "robosuite"),
    ("robodojo", "RoboDojo"),
    ("scenegen", "自生成 · SceneGen"),
)

# robosuite registers 19 environments, but eight are object/layout variants of
# two task families. Keep one BM task per semantic family and record the
# variants underneath it.
ROBOSUITE_FAMILIES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("Door", ()),
    ("Lift", ()),
    ("NutAssembly", ("NutAssemblySingle", "NutAssemblySquare", "NutAssemblyRound")),
    (
        "PickPlace",
        (
            "PickPlaceSingle",
            "PickPlaceMilk",
            "PickPlaceBread",
            "PickPlaceCereal",
            "PickPlaceCan",
        ),
    ),
    ("Stack", ()),
    ("ToolHang", ()),
    ("TwoArmHandover", ()),
    ("TwoArmLift", ()),
    ("TwoArmPegInHole", ()),
    ("TwoArmTransport", ()),
    ("Wipe", ()),
)

BM_DESCRIPTION = (
    "RoboRSI 需要让具身大脑完成的任务目标集合。每个任务一个 BM 编号，"
    "成功视频、执行记录和技能后续都挂在该编号下。"
)


def _load_tasks(benchmark: str) -> list[dict]:
    path = SOURCE_ROOT / "data" / benchmark / "tasks.json"
    payload = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(payload, list):
        return payload
    return payload.get("tasks") or []


def _robosuite_family_tasks(tasks: list[dict]) -> list[dict]:
    by_id = {task["id"]: task for task in tasks}
    family_tasks: list[dict] = []
    for family, variants in ROBOSUITE_FAMILIES:
        if family not in by_id:
            raise SystemExit(f"missing robosuite task: {family}")
        task = dict(by_id[family])
        task["variants"] = list(variants)
        task["source_ids"] = [family, *variants]
        family_tasks.append(task)
    return family_tasks


def _previous_video_state() -> dict[str, dict]:
    """Keep video slots attached to their BM id across catalog rebuilds."""
    path = SOURCE_ROOT / "data" / "bm" / "tasks.json"
    if ARTIFACT_ROOT is not None:
        artifact_state = ARTIFACT_ROOT / "data" / "bm" / "tasks.json"
        if artifact_state.is_file():
            path = artifact_state
    if not path.exists():
        return {}
    payload = json.loads(path.read_text(encoding="utf-8"))
    return {task["bm_id"]: task for task in payload.get("tasks") or [] if task.get("bm_id")}


def _previous_results_summary() -> dict | None:
    path = SOURCE_ROOT / "data" / "bm" / "tasks.json"
    if not path.exists():
        return None
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    summary = payload.get("results_summary")
    return summary if isinstance(summary, dict) else None


def _catalog_results_summary(
    tasks: list[dict],
    previous: dict | None = None,
) -> dict:
    """Summarize the latest known result attached to every catalog task."""
    statuses = Counter(
        str(task.get("exec_status") or task.get("agent_status") or "pending") for task in tasks
    )
    success = statuses["success"] + statuses.get("passed", 0)
    failure = statuses["failure"]
    valid = success + failure
    clean = sum(
        1
        for task in tasks
        if task.get("exec_status") == "success" and task.get("agent_clean_success") is True
    )
    confirmed = sum(
        1
        for task in tasks
        if task.get("exec_status") == "success" and task.get("agent_confirmed_success") is True
    )
    prior = dict(previous or {})
    prior.update(
        {
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "scope": "333 BM tasks · latest known closed-loop result per task",
            "total": len(tasks),
            "success": success,
            "failure": failure,
            "infra": statuses["infra"],
            "blocked": statuses["blocked"],
            "pending": statuses["pending"] + statuses.get("not_run", 0),
            "running": statuses["running"],
            "clean_success": clean,
            "soft_success": max(0, success - clean),
            "confirmed_success": confirmed,
            "valid_verdicts": valid,
            "success_rate": success / valid if valid else None,
            "clean_success_rate": clean / valid if valid else None,
        }
    )
    return prior


def _versioned_asset_references() -> None:
    """Bust CDN/browser caches whenever generated browser assets change."""
    index_path = SOURCE_ROOT / "index.html"
    if not index_path.is_file():
        return
    html = index_path.read_text(encoding="utf-8")
    for asset in ("tasks.js", "main.js"):
        path = SOURCE_ROOT / "assets" / asset
        if not path.is_file():
            continue
        version = hashlib.sha256(path.read_bytes()).hexdigest()[:12]
        html = re.sub(
            rf"assets/{re.escape(asset)}(?:\?v=[^\"']*)?",
            f"assets/{asset}?v={version}",
            html,
        )
    index_path.write_text(html, encoding="utf-8")


_EXEC_FIELDS = (
    "failure_video_url",
    "failure_video_status",
    "video_kind",
    "exec_status",
    "exec_success_rate",
    "exec_attempts",
    "exec_rounds",
    "exec_duration_s",
    "exec_failure_reason",
    "exec_note",
    "exec_checked_at",
    "agent_success_videos",
    "agent_success_count",
    "agent_loop_updated_at",
    "success_video_label",
    "agent_status",
    "agent_attempts",
    "agent_rounds",
    "agent_started_at",
    "agent_finished_at",
    "agent_duration_s",
    "agent_failure_reason",
    "agent_failure_primary",
    "agent_failure_contributing",
    "agent_failed_phase",
    "agent_runtime_summary",
    "agent_runtime_events_path",
    "agent_analysis",
    "agent_success_video_url",
    "agent_last_failure_video_url",
    "agent_clean_success",
    "agent_success_kind",
    "agent_success_note",
    "agent_clean_grasp_trajectory_url",
    "agent_confirmed_success",
    "agent_replay_status",
    "agent_replay_success",
    "agent_replay_video_url",
    "agent_replay_failure_video_url",
    "agent_replay_attempts",
    "agent_replay_finished_at",
    "agent_replay_note",
    "agent_thinking_s",
    "agent_time_breakdown",
    "agent_tool_counts",
    "agent_thinking",
    "agent_reflections",
    "agent_failure_counts",
    "agent_mode",
    "agent_tool_calls",
)


def _prepare_task(
    task: dict,
    benchmark: str,
    benchmark_label: str,
    seq: int,
    previous: dict[str, dict],
) -> dict:
    prepared = dict(task)
    bm_id = f"BM-{seq:03d}"
    prepared["bm_id"] = bm_id
    prepared["bm_seq"] = seq
    prepared["benchmark"] = benchmark
    prepared["benchmark_label"] = benchmark_label

    prior = (previous.get(bm_id) or {}) if ARTIFACT_ROOT is not None else {}
    for field in ("video_status", "success_video_url"):
        if field in prior:
            prepared[field] = prior[field]
    for field in _EXEC_FIELDS:
        if field in prior:
            prepared[field] = prior[field]

    success = str(prepared.get("exec_status") or prepared.get("agent_status") or "") == "success"
    artifact_root = os.environ.get("ROBORSI_SITE_ARTIFACT_DIR")
    if artifact_root:
        video_dir = Path(artifact_root).expanduser() / "data/videos/agent"
        success_path = video_dir / f"{bm_id}-success.mp4"
        failure_path = video_dir / f"{bm_id}-last-failure.mp4"
        if success_path.is_file():
            prepared["success_video_url"] = f"data/videos/agent/{success_path.name}"
            prepared["agent_success_video_url"] = prepared["success_video_url"]
            prepared["video_status"] = "published"
            label = str(prepared.get("success_video_label") or "")
            if not label or "等待" in label or "失败" in label:
                prepared["success_video_label"] = (
                    "Agent 成功视频（仿真谓词确认，干净抓取）"
                    if prepared.get("agent_clean_success") is True
                    else "Agent 成功视频（soft success）"
                )
            prepared["agent_success_videos"] = [prepared["success_video_url"]]
            prepared["failure_video_url"] = None
            prepared["agent_last_failure_video_url"] = None
            prepared["agent_replay_failure_video_url"] = None
            prepared["failure_video_status"] = "not_applicable"
        if not success and failure_path.is_file():
            prepared["failure_video_url"] = f"data/videos/agent/{failure_path.name}"
            prepared["agent_last_failure_video_url"] = prepared["failure_video_url"]
            prepared["failure_video_status"] = "published"

    if "video_url" in prepared:
        prepared["demo_video_url"] = prepared.pop("video_url")
    return prepared


def main() -> int:
    groups: list[dict] = []
    flat_tasks: list[dict] = []
    previous = _previous_video_state()
    seq = 0

    for benchmark, label in GROUPS:
        tasks = _load_tasks(benchmark)
        if benchmark == "robosuite":
            tasks = _robosuite_family_tasks(tasks)

        prepared_tasks = []
        for task in tasks:
            seq += 1
            prepared_tasks.append(_prepare_task(task, benchmark, label, seq, previous))

        group = {
            "benchmark": benchmark,
            "label": label,
            "dataDir": f"data/{benchmark}",
            "bm_start": prepared_tasks[0]["bm_id"],
            "bm_end": prepared_tasks[-1]["bm_id"],
            "tasks": prepared_tasks,
        }
        groups.append(group)
        flat_tasks.extend(prepared_tasks)

    catalog = {
        "schema": "roborsi.bm_catalog.v1",
        "name": "BM",
        "description": BM_DESCRIPTION,
        "total": len(flat_tasks),
        "groups": groups,
        "tasks": flat_tasks,
    }
    if ARTIFACT_ROOT is not None:
        catalog["results_summary"] = _catalog_results_summary(
            flat_tasks,
            _previous_results_summary(),
        )

    catalog_path = OUTPUT_ROOT / "data" / "bm" / "tasks.json"
    catalog_path.parent.mkdir(parents=True, exist_ok=True)
    catalog_path.write_text(
        json.dumps(catalog, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    output = OUTPUT_ROOT / "assets" / "tasks.js"
    body = json.dumps(catalog, ensure_ascii=False, separators=(",", ":"))
    output.write_text(
        "// Generated by data/scripts/build_tasks_js.py; do not edit by hand.\n"
        f"window.BM_CATALOG = {body};\n"
        "window.BENCHMARK_TASKS = window.BM_CATALOG.groups;\n"
        "window.BM_TASKS = window.BM_CATALOG.tasks;\n",
        encoding="utf-8",
    )
    _versioned_asset_references()

    print(
        f"wrote {output} and {catalog_path} with {len(groups)} groups and "
        f"{len(flat_tasks)} BM tasks"
    )
    return 0


def _parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-root", default=str(WEB_ROOT))
    parser.add_argument("--output-root", default=None)
    parser.add_argument(
        "--artifact-root",
        default=os.environ.get("ROBORSI_SITE_ARTIFACT_DIR"),
    )
    return parser.parse_args(argv)


if __name__ == "__main__":
    args = _parse_args()
    SOURCE_ROOT = Path(args.source_root).expanduser().resolve()
    OUTPUT_ROOT = Path(args.output_root).expanduser().resolve() if args.output_root else SOURCE_ROOT
    ARTIFACT_ROOT = Path(args.artifact_root).expanduser().resolve() if args.artifact_root else None
    raise SystemExit(main())
