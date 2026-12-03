"""Render the shared third-person overview profile for exported MuJoCo tasks."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from roborsi.environments.sim.scene_gen.render import (
    OVERVIEW_CAMERA_PROFILE,
    OVERVIEW_HEIGHT,
    OVERVIEW_WIDTH,
    render_thumbnail_bytes,
)
from roborsi.environments.sim.unified_mujoco.backend import UnifiedMujocoBackend
from roborsi.environments.sim.unified_mujoco.catalog import load_index

WEB_ROOT = Path(__file__).resolve().parents[2]


def _source_id(benchmark: str, task_id: str) -> str:
    prefix = f"{benchmark}/"
    return task_id.removeprefix(prefix) if benchmark != "libero" else task_id


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", default=None, help="unified MuJoCo pack root")
    parser.add_argument("--benchmark", action="append", default=None)
    parser.add_argument("--only", action="append", default=None)
    parser.add_argument("--skip-existing", action="store_true")
    args = parser.parse_args(argv)

    selected = set(args.benchmark or [])
    only = set(args.only or [])
    index = load_index(args.root)
    backend = UnifiedMujocoBackend(root=args.root, image_size=OVERVIEW_WIDTH)
    catalogs: dict[str, tuple[Path, dict, dict[str, dict]]] = {}
    failures: list[dict[str, str]] = []
    written = 0

    for entry in index.get("tasks") or []:
        benchmark = str(entry["benchmark"])
        task_id = str(entry["task_id"])
        if selected and benchmark not in selected:
            continue
        if only and task_id not in only:
            continue
        if benchmark not in catalogs:
            path = WEB_ROOT / "data" / benchmark / "tasks.json"
            if not path.is_file():
                continue
            payload = json.loads(path.read_text(encoding="utf-8"))
            tasks = payload if isinstance(payload, list) else payload.get("tasks") or []
            catalogs[benchmark] = (path, payload, {str(task["id"]): task for task in tasks})
        _, _, by_id = catalogs[benchmark]
        task = by_id.get(_source_id(benchmark, task_id)) or by_id.get(task_id)
        if task is None:
            failures.append({"task_id": task_id, "error": "source catalog identity missing"})
            continue
        safe = task_id.replace("/", "__")
        relative = f"overviews/{safe}.jpg"
        destination = WEB_ROOT / "data" / benchmark / relative
        try:
            if not (args.skip_existing and destination.is_file()):
                destination.parent.mkdir(parents=True, exist_ok=True)
                destination.write_bytes(render_thumbnail_bytes(backend, task_id))
            task["overview"] = {
                "src": relative,
                "view": "third_person",
                "state": "settled_initial",
                "camera_profile": OVERVIEW_CAMERA_PROFILE,
                "width": OVERVIEW_WIDTH,
                "height": OVERVIEW_HEIGHT,
                "seed": 0,
                "provenance": "unified_mujoco_render",
                "fallback": False,
                "alt": f"第三视角任务概况：{task.get('instruction') or task_id}",
            }
            written += 1
        except Exception as exc:  # noqa: BLE001 - batch report must continue
            failures.append({"task_id": task_id, "error": f"{type(exc).__name__}: {exc}"})

    for path, payload, _ in catalogs.values():
        path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    report = {"profile": OVERVIEW_CAMERA_PROFILE, "written": written, "failures": failures}
    report_path = WEB_ROOT / "data" / "bm" / "overview-render-report.json"
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"written": written, "failures": len(failures)}))
    return 0 if not failures else 1


if __name__ == "__main__":
    raise SystemExit(main())
