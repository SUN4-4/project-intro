"""Regenerate the BM catalog and website/assets/tasks.js.

    ~/DECEP/.venv/bin/python website/data/scripts/build_tasks_js.py

BM = DECEP Embodied Brain task Goal set. Every deployed benchmark task gets
one stable BM id (BM-001 ...), a video placeholder, and the original task ids
needed to resolve it back to the simulator.

The main gallery is intentionally static JS so it works from a plain static
host (including GitHub Pages) without a fetch on first paint. The same catalog
is also written to data/bm/tasks.json for non-browser tooling.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import re
import struct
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
    ("robosuite", "robosuite"),
    ("robodojo", "RoboDojo"),
    ("scenegen", "DECEPscene"),
    ("libero-plus", "LIBERO-Plus"),
    ("robocasa", "RoboCasa · Atomic"),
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
    "DECEP 需要让具身大脑完成的任务目标集合。每个任务一个 BM 编号，"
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


def _canonical_json(value: object) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def _source_identity(task: dict, benchmark: str | None = None) -> dict:
    benchmark = str(benchmark or task.get("benchmark") or "").strip()
    source_id = str(task.get("id") or "").strip()
    suite = str(task.get("suite") or "").strip()
    if source_id:
        return {"benchmark": benchmark, "suite": suite, "source_id": source_id}
    definition = {
        key: value
        for key, value in task.items()
        if key not in {"bm_id", "bm_seq", "task_uid", "catalog_revision", *_EXEC_FIELDS}
    }
    return {
        "benchmark": benchmark,
        "suite": suite,
        "canonical_hash": hashlib.sha256(_canonical_json(definition).encode()).hexdigest(),
    }


def _task_uid(task: dict, benchmark: str | None = None) -> str:
    identity = _source_identity(task, benchmark)
    if identity.get("source_id"):
        raw = "\0".join(
            (identity["benchmark"], identity.get("suite", ""), identity["source_id"])
        )
    else:
        raw = _canonical_json(identity)
    return f"task-{hashlib.sha256(raw.encode()).hexdigest()[:20]}"


def _same_identity(left: dict, right: dict, benchmark: str) -> bool:
    return _source_identity(left, left.get("benchmark") or benchmark) == _source_identity(
        right, right.get("benchmark") or benchmark
    )


def _previous_catalog() -> dict:
    """Load the last catalog used for stable BM allocation and optional overlays."""
    path = SOURCE_ROOT / "data" / "bm" / "tasks.json"
    if not path.is_file() and ARTIFACT_ROOT is not None:
        path = ARTIFACT_ROOT / "data" / "bm" / "tasks.json"
    if not path.exists():
        return {"tasks": []}
    payload = json.loads(path.read_text(encoding="utf-8"))
    return payload if isinstance(payload, dict) else {"tasks": []}


def _previous_indexes(payload: dict) -> tuple[dict[str, dict], dict[str, dict]]:
    by_uid: dict[str, dict] = {}
    by_bm: dict[str, dict] = {}
    for task in payload.get("tasks") or []:
        if not isinstance(task, dict):
            continue
        uid = str(task.get("task_uid") or _task_uid(task))
        if uid and uid not in by_uid:
            by_uid[uid] = task
        if task.get("bm_id"):
            by_bm[str(task["bm_id"])] = task
    return by_uid, by_bm


def _historical_results(root: Path | None) -> dict[str, dict]:
    """Project the last unified per-task results into catalog execution fields.

    ``data/bm/tasks.json`` can be a partial live campaign. It must not erase a
    prior closed verdict merely because most rows are pending or lack status.
    The per-task rows are authoritative over the older summary, whose totals
    are retained only as reported metadata.
    """
    if root is None:
        return {}
    path = root / "data" / "results.json"
    if not path.is_file():
        return {}
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    projected: dict[str, dict] = {}
    for row in payload.get("tasks") or []:
        if not isinstance(row, dict) or not row.get("bm_id"):
            continue
        status = str(row.get("status") or "pending")
        benchmark = str(row.get("benchmark") or "")
        task_outcome = (
            status if status in {"success", "failure"} else "unknown"
        )
        result = {
            "bm_id": str(row["bm_id"]),
            "id": row.get("id") or row.get("task"),
            "benchmark": benchmark,
            "exec_status": status,
            "agent_status": status,
            "agent_execution_status": (
                "completed" if status in {"success", "failure"} else status
            ),
            "agent_task_outcome": task_outcome,
            "exec_success_rate": row.get("success_rate"),
            "exec_attempts": row.get("attempts"),
            "agent_attempts": row.get("attempts"),
            "exec_rounds": row.get("rounds"),
            "agent_rounds": row.get("rounds"),
            "exec_duration_s": row.get("duration_s"),
            "agent_duration_s": row.get("duration_s"),
            "exec_failure_reason": row.get("reason"),
            "agent_failure_reason": row.get("reason"),
            "exec_checked_at": row.get("checked_at"),
            "result_provenance": "unified_historical_results",
        }
        if status in {"success", "failure"} and benchmark == "libero":
            result["agent_verified"] = True
            result["task_verification"] = "environment_predicate"
        elif status == "success":
            result["agent_success_kind"] = "soft"
            result["task_verification"] = "unverified_agent_claim"
        projected[result["bm_id"]] = result
    return projected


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
    candidate_success = statuses["success"] + statuses.get("passed", 0)
    success = sum(
        1
        for task in tasks
        if str(task.get("exec_status") or task.get("agent_status") or "") in {"success", "passed"}
        and (task.get("agent_verified") is True or task.get("agent_confirmed_success") is True)
    )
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
            "generated_at": os.environ.get("DECEP_GENERATED_AT")
            or datetime.now(timezone.utc).isoformat(),
            "scope": f"{len(tasks)} BM tasks · latest known closed-loop result per task",
            "total": len(tasks),
            "success": success,
            "unverified_candidate_success": max(0, candidate_success - success),
            "failure": failure,
            "infra": statuses["infra"],
            "blocked": statuses["blocked"],
            "pending": statuses["pending"] + statuses.get("not_run", 0),
            "running": statuses["running"],
            "unknown": statuses["unknown"],
            "clean_success": clean,
            "soft_success": max(0, candidate_success - clean),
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
    for asset in ("tasks.js", "main.js", "styles.css", "ex1.js"):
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
    "agent_execution_status",
    "agent_task_outcome",
    "agent_artifact_status",
    "agent_verified",
    "agent_success_for_training",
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


def _bm_status(task: dict, benchmark: str) -> dict[str, str]:
    """Collapse detailed run evidence into the three public BM states."""
    outcome = str(task.get("agent_task_outcome") or "").lower()
    status = str(task.get("exec_status") or task.get("agent_status") or "").lower()
    if outcome == "success" or status in {"success", "passed"}:
        if task.get("task_verification") == "environment_predicate":
            detail = "任务执行完成，环境谓词判定成功。"
        elif benchmark == "robotwin":
            detail = "任务执行完成，Agent 声明成功；RoboTwin 当前没有仿真谓词验证。"
        elif task.get("agent_verified") is True or task.get("agent_confirmed_success") is True:
            detail = "任务执行完成，成功结果已由独立证据确认。"
        else:
            detail = "任务执行完成并标记为成功，详细证据等级见任务详情。"
        return {"bm_status": "success", "bm_status_label": "成功", "bm_status_detail": detail}
    if outcome == "failure" or status in {"failure", "failed"}:
        reason = (
            task.get("exec_failure_reason")
            or task.get("agent_failure_reason")
            or task.get("agent_failure_primary")
        )
        detail = (
            f"任务明确失败：{reason}"
            if reason
            else "任务执行完成，但环境判定或执行结果明确为失败。"
        )
        return {"bm_status": "failure", "bm_status_label": "失败", "bm_status_detail": detail}
    if benchmark == "scenegen":
        detail = "场景已生成并通过场景验收，但尚未执行机器人任务测试。"
    elif status == "blocked":
        detail = "任务尚未测试：运行环境阻塞，没有取得有效判定。"
    elif status == "infra":
        detail = "任务尚未测试：基础设施异常，没有取得有效判定。"
    elif status == "unknown":
        detail = "任务尚未测试：测试未形成有效结论。"
    else:
        detail = "任务尚未执行测试。"
    return {"bm_status": "untested", "bm_status_label": "未测试", "bm_status_detail": detail}


def _image_dimensions(path: Path) -> tuple[int | None, int | None]:
    try:
        data = path.read_bytes()
    except OSError:
        return None, None
    if data.startswith(b"\x89PNG\r\n\x1a\n") and len(data) >= 24:
        return struct.unpack(">II", data[16:24])
    if not data.startswith(b"\xff\xd8"):
        return None, None
    offset = 2
    while offset + 9 < len(data):
        if data[offset] != 0xFF:
            offset += 1
            continue
        marker = data[offset + 1]
        offset += 2
        if marker in {0xD8, 0xD9}:
            continue
        if offset + 2 > len(data):
            break
        size = int.from_bytes(data[offset : offset + 2], "big")
        if marker in {0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF}:
            if offset + 7 <= len(data):
                return (
                    int.from_bytes(data[offset + 5 : offset + 7], "big"),
                    int.from_bytes(data[offset + 3 : offset + 5], "big"),
                )
            break
        if size < 2:
            break
        offset += size
    return None, None


def _definition_revision(task: dict, benchmark: str) -> str:
    definition_fields = (
        "id", "suite", "index", "name", "display_name", "instruction", "goal_raw",
        "goal_summary", "rooms", "room_labels", "duration_seconds", "dimension",
        "variants", "source_ids", "image", "image_kind", "image_source", "seed",
        "video_url", "demo_video_url", "scene_demo_video_url", "reference_video_url",
    )
    definition = {"benchmark": benchmark}
    definition.update({key: task[key] for key in definition_fields if key in task})
    return hashlib.sha256(_canonical_json(definition).encode()).hexdigest()


def _normalise_overview(task: dict, benchmark: str, data_dir: str) -> dict:
    existing = task.get("overview") if isinstance(task.get("overview"), dict) else {}
    image = str(existing.get("src") or task.get("image") or "")
    src = image if image.startswith(("data/", "http://", "https://")) else f"{data_dir}/{image}"
    image_path = SOURCE_ROOT / "data" / benchmark / image
    width, height = _image_dimensions(image_path)
    original_kind = str(task.get("image_kind") or existing.get("original_image_kind") or "source_image")
    has_true_overview = existing.get("fallback") is False and existing.get("view") == "third_person"
    fallback = not has_true_overview
    return {
        "src": src,
        "view": existing.get("view") or ("third_person" if has_true_overview else "source_view"),
        "state": existing.get("state") or ("available" if image else "missing"),
        "camera_profile": existing.get("camera_profile") or ("provided" if has_true_overview else "unknown"),
        "width": existing.get("width") or width,
        "height": existing.get("height") or height,
        "seed": existing.get("seed", task.get("seed")),
        "provenance": existing.get("provenance") or task.get("image_source") or "source_catalog",
        "fallback": fallback,
        "original_image_kind": original_kind,
        "alt": existing.get("alt") or f"{task.get('display_name') or task.get('name') or task.get('id')} 的任务概览（{original_kind}）",
    }


def _normalise_media(task: dict) -> list[dict]:
    media: list[dict] = []
    seen: set[tuple[str, str]] = set()

    def add(kind: str, src: object, label: str, status: str = "available") -> None:
        if not src:
            return
        key = (kind, str(src))
        if key in seen:
            return
        seen.add(key)
        media.append({"kind": kind, "src": str(src), "label": label, "status": status})

    existing = task.get("media") if isinstance(task.get("media"), list) else []
    for item in existing:
        if isinstance(item, dict) and item.get("kind") in {"official", "reference", "scene_demo", "result"}:
            add(str(item["kind"]), item.get("src"), str(item.get("label") or item["kind"]), str(item.get("status") or "available"))
    add("official", task.get("demo_video_url"), "官方演示视频")
    add("reference", task.get("reference_video_url"), "参考视频")
    add("scene_demo", task.get("scene_demo_video_url"), task.get("demo_video_label") or "场景演示视频")
    add("result", task.get("success_video_url") or task.get("agent_success_video_url"), task.get("success_video_label") or "执行结果视频")
    add("result", task.get("failure_video_url") or task.get("agent_last_failure_video_url"), "最后一次失败回放")
    return media


def _artifact_result_media(root: Path | None, bm_id: str) -> list[dict]:
    """Discover current and legacy result videos staged for one stable BM id."""
    if root is None:
        return []
    videos = root / "data" / "videos"
    candidates: list[tuple[Path, str]] = [
        (videos / "agent" / f"{bm_id}-success.mp4", "成功执行视频"),
        (videos / f"{bm_id}.mp4", "历史成功执行视频"),
        (videos / f"{bm_id}-agent-loop.mp4", "Agent 工具循环视频"),
        (videos / "agent" / f"{bm_id}-last-failure.mp4", "最后一次失败回放"),
        (videos / "agent" / f"{bm_id}-replay-failure.mp4", "独立复现失败视频"),
        (videos / "failures" / f"{bm_id}.mp4", "历史失败回放"),
    ]
    candidates.extend(
        (path, "RoboTwin 成功执行视频")
        for path in sorted((videos / "robotwin").glob(f"{bm_id}-*.mp4"))
    )
    media = []
    seen: set[str] = set()
    for path, label in candidates:
        if not path.is_file():
            continue
        relative = path.relative_to(root).as_posix()
        if relative in seen:
            continue
        seen.add(relative)
        media.append({"kind": "result", "src": relative, "label": label, "status": "available"})
    return media


def _prepare_task(
    task: dict,
    benchmark: str,
    benchmark_label: str,
    bm_id: str | int,
    previous_by_uid: dict[str, dict],
    previous_by_bm: dict[str, dict] | None = None,
    historical_by_bm: dict[str, dict] | None = None,
) -> dict:
    # Compatibility for internal callers from the v1 builder: the fourth
    # argument was a sequence number and the fifth was a BM-keyed overlay.
    if isinstance(bm_id, int):
        bm_id = f"BM-{bm_id:03d}"
        if previous_by_bm is None:
            previous_by_bm = previous_by_uid
            previous_by_uid = {}
    previous_by_bm = previous_by_bm or {}
    historical_by_bm = historical_by_bm or {}
    prepared = dict(task)
    if benchmark == "scenegen" and task.get("capability"):
        prepared["catalog_group"] = task["capability"]
        prepared["catalog_group_label"] = task["capability_label"]
    uid = _task_uid(task, benchmark)
    prepared["bm_id"] = bm_id
    prepared["bm_seq"] = int(bm_id.removeprefix("BM-"))
    prepared["task_uid"] = uid
    prepared["catalog_revision"] = _definition_revision(task, benchmark)
    prepared["benchmark"] = benchmark
    prepared["benchmark_label"] = benchmark_label

    artifact_root = os.environ.get("DECEP_SITE_ARTIFACT_DIR")
    historical = historical_by_bm.get(bm_id) or {}
    if historical and (
        str(historical.get("benchmark") or "") != benchmark
        or str(historical.get("id") or "") != str(task.get("id") or "")
    ):
        historical = {}
    for field in _EXEC_FIELDS:
        if field in historical and historical[field] is not None:
            prepared[field] = historical[field]
    for field in ("result_provenance", "task_verification"):
        if field in historical:
            prepared[field] = historical[field]

    prior = previous_by_uid.get(uid) or {}
    if not prior:
        bm_candidate = previous_by_bm.get(bm_id) or {}
        if bm_candidate and _same_identity(task, bm_candidate, benchmark):
            prior = bm_candidate
    if ARTIFACT_ROOT is None and not artifact_root:
        prior = {}
    for field in ("video_status", "success_video_url"):
        if field in prior:
            prepared[field] = prior[field]
    prior_status = str(prior.get("exec_status") or prior.get("agent_status") or "")
    prior_has_verdict = prior_status in {
        "success", "failure", "blocked", "infra", "unknown"
    }
    for field in _EXEC_FIELDS:
        if field not in prior:
            continue
        # A partial campaign's pending/running/empty row cannot erase an older
        # closed verdict. Media and diagnostics remain mergeable independently.
        if historical and field in {
            "exec_status", "agent_status", "agent_execution_status",
            "agent_task_outcome", "agent_verified", "exec_success_rate",
        } and not prior_has_verdict:
            continue
        if prior[field] is not None:
            prepared[field] = prior[field]

    success = str(prepared.get("exec_status") or prepared.get("agent_status") or "") == "success"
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
                    "Agent 成功视频（仿真谓词确认）"
                    if prepared.get("agent_clean_success") is True
                    else "Agent 成功视频（轨迹未认证）"
                )
            prepared["agent_success_videos"] = [prepared["success_video_url"]]
            prepared["failure_video_url"] = None
            prepared["agent_last_failure_video_url"] = None
            prepared["agent_replay_failure_video_url"] = None
            prepared["failure_video_status"] = "not_applicable"
        if not success_path.is_file() and not success and failure_path.is_file():
            prepared["failure_video_url"] = f"data/videos/agent/{failure_path.name}"
            prepared["agent_last_failure_video_url"] = prepared["failure_video_url"]
            prepared["failure_video_status"] = "published"

    if "video_url" in prepared:
        prepared["demo_video_url"] = prepared.pop("video_url")
    data_dir = f"data/{benchmark}"
    prepared["overview"] = _normalise_overview(prepared, benchmark, data_dir)
    prepared["media"] = _normalise_media(prepared)
    prepared.update(_bm_status(prepared, benchmark))
    media_root = ARTIFACT_ROOT
    if media_root is None and artifact_root:
        media_root = Path(artifact_root).expanduser()
    known_sources = {str(item.get("src")) for item in prepared["media"]}
    prepared["media"].extend(
        item
        for item in _artifact_result_media(media_root, bm_id)
        if item["src"] not in known_sources
    )
    return prepared


def apply_ex1_videos(catalog, episodes):
    """Select by attempt order, irrespective of file mtime or replay verdict."""
    groups = {}
    with episodes.open(encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            groups.setdefault(row["bm_id"], []).append(row)
    labels = {"success": "成功", "failure": "失败", "incomplete": "未完成"}
    for tasks in [catalog["tasks"], *(g["tasks"] for g in catalog["groups"])]:
        for task in tasks:
            rows = groups.get(task["bm_id"])
            if not rows:
                continue
            if (len(rows) != 5 or {r["slot"] for r in rows} != set("12345")
                    or any(r["task"] != task["id"] or r["benchmark"] != task["benchmark"]
                           or r["pair_id"] != task["bm_id"] + "-" + r["slot"]
                           or r["outcome"] not in labels for r in rows)):
                raise ValueError(task["bm_id"])
            pick = max(rows, key=lambda r: (r["outcome"] == "success", int(r["slot"])))
            outcome = pick["outcome"]
            if task["benchmark"] in {"libero-plus", "robocasa"}:
                wins = sum(row["outcome"] == "success" for row in rows)
                task["bm_status"] = "success" if wins else "failure"
                task["bm_status_label"] = "成功" if wins else "失败"
                task["bm_status_detail"] = f"实验一控制器基线，成功 {wins}/5"
            task["media"] = [dict(
                kind="result", status="available", outcome=outcome, pair_id=pick["pair_id"],
                slot=int(pick["slot"]), seed=int(pick["seed"]), replay=pick["replay"],
                src=f"data/videos/ex1/{pick['pair_id']}.mp4",
                label=f"第 {pick['slot']} 次 · {labels[outcome]} · 实例 {pick['seed']}",
            )]


def main() -> int:
    groups: list[dict] = []
    flat_tasks: list[dict] = []
    previous_catalog = _previous_catalog()
    previous_by_uid, previous_by_bm = _previous_indexes(previous_catalog)
    historical_by_bm = _historical_results(ARTIFACT_ROOT)
    # Allocate BM IDs from source; join runtime fields separately by stable identity.
    runtime_by_uid, runtime_by_bm = previous_by_uid, previous_by_bm
    if ARTIFACT_ROOT is not None:
        runtime_path = ARTIFACT_ROOT / "data" / "bm" / "tasks.json"
        if runtime_path.is_file():
            runtime_by_uid, runtime_by_bm = _previous_indexes(json.loads(runtime_path.read_text()))
    used_sequences: set[int] = set()
    previous_sequences = [
        int(match.group(1))
        for task in previous_by_uid.values()
        if (match := re.fullmatch(r"BM-(\d+)", str(task.get("bm_id") or "")))
    ]
    next_sequence = max(previous_sequences, default=0) + 1

    def allocate_bm_id(task: dict, benchmark: str) -> str:
        nonlocal next_sequence
        prior = previous_by_uid.get(_task_uid(task, benchmark))
        if prior and re.fullmatch(r"BM-\d+", str(prior.get("bm_id") or "")):
            sequence = int(str(prior["bm_id"])[3:])
            if sequence not in used_sequences:
                used_sequences.add(sequence)
                return f"BM-{sequence:03d}"
        while next_sequence in used_sequences:
            next_sequence += 1
        sequence = next_sequence
        used_sequences.add(sequence)
        next_sequence += 1
        return f"BM-{sequence:03d}"

    for benchmark, label in GROUPS:
        tasks = _load_tasks(benchmark)
        if benchmark == "robosuite":
            tasks = _robosuite_family_tasks(tasks)

        prepared_tasks = []
        for task in tasks:
            bm_id = allocate_bm_id(task, benchmark)
            prepared_tasks.append(
                _prepare_task(
                    task,
                    benchmark,
                    label,
                    bm_id,
                    runtime_by_uid,
                    runtime_by_bm,
                    historical_by_bm,
                )
            )

        group = {
            "benchmark": benchmark,
            "label": label,
            "dataDir": f"data/{benchmark}",
            "bm_start": min(prepared_tasks, key=lambda item: item["bm_seq"])["bm_id"],
            "bm_end": max(prepared_tasks, key=lambda item: item["bm_seq"])["bm_id"],
            "tasks": prepared_tasks,
        }
        groups.append(group)
        flat_tasks.extend(prepared_tasks)

    catalog_revision = hashlib.sha256(
        _canonical_json(
            [
                {"task_uid": task["task_uid"], "catalog_revision": task["catalog_revision"]}
                for task in flat_tasks
            ]
        ).encode()
    ).hexdigest()
    catalog = {
        "schema": "decep.bm_catalog.v2",
        "catalog_revision": catalog_revision,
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

    episodes = SOURCE_ROOT / "data/ex1/episodes.csv"
    if episodes.is_file():
        apply_ex1_videos(catalog, episodes)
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
        default=os.environ.get("DECEP_SITE_ARTIFACT_DIR"),
    )
    return parser.parse_args(argv)


if __name__ == "__main__":
    args = _parse_args()
    SOURCE_ROOT = Path(args.source_root).expanduser().resolve()
    OUTPUT_ROOT = Path(args.output_root).expanduser().resolve() if args.output_root else SOURCE_ROOT
    ARTIFACT_ROOT = Path(args.artifact_root).expanduser().resolve() if args.artifact_root else None
    raise SystemExit(main())
