"""Generate the 100-task household SceneGen catalog for the website BM build.

Produces, for each of the five household suites (20 tasks each):

- a unified-MuJoCo scene pack under ``~/.decep/mujoco/v1/tasks/scenegen/``
- a head-camera thumbnail under ``website/data/scenegen/images/``
- ``website/data/scenegen/tasks.json`` for the BM builder

Generation is fully deterministic: a suite pins a template and a base seed, so
task ``scenegen/<suite>/<n>`` always rebuilds to the same scene, instruction
and thumbnail:

    ~/DECEP/.venv/bin/python website/data/scripts/export_scenegen.py \
        --out website/data/scenegen

Skip existing packs with ``--resume`` (thumbnails are only rendered when the
corresponding pack was just built or the image is missing).
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

from decep.environments.sim.scene_gen import TaskGenerator
from decep.environments.sim.scene_gen.render import (
    goal_text,
    render_scene_demo,
    render_thumbnail_bytes,
)
from decep.environments.sim.scene_gen.templates import SUITES
from decep.environments.sim.unified_mujoco.backend import UnifiedMujocoBackend
from decep.environments.sim.unified_mujoco.catalog import pack_root


def _tasks_for_suite(suite: str, generated: dict[str, dict]) -> list[dict]:
    definition = SUITES[suite]
    tasks: list[dict] = []
    for index in range(int(definition["count"])):
        task_id = f"scenegen/{suite}/{index}"
        manifest = generated.get(task_id)
        if manifest is None:
            raise RuntimeError(f"{task_id} was not generated")
        bm_seq = (
            334
            + sum(
                int(SUITES[earlier]["count"])
                for earlier in SUITES
                if earlier != suite and list(SUITES).index(earlier) < list(SUITES).index(suite)
            )
            + index
        )
        goal_raw, goal_summary = goal_text(manifest)
        tasks.append(
            {
                "id": task_id,
                "benchmark": "scenegen",
                "suite": suite,
                "suite_label": str(definition["label"]),
                "index": index,
                "name": f"{suite}_{index}",
                "display_name": f"{definition['label']} {index + 1}",
                "instruction": str(manifest["instruction"]),
                "image": f"images/{suite}_{index}.jpg",
                "image_kind": "generated_render",
                "dimension": str(definition["dimension"]),
                "goal_raw": goal_raw,
                "goal_summary": goal_summary,
                "scene_demo_video_url": (f"data/videos/scenegen/BM-{bm_seq:03d}-scene-demo.mp4"),
                "demo_video_label": "场景演示视频",
                "variants": [],
                "source_ids": [task_id],
            }
        )
    return tasks


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", default="website/data/scenegen")
    parser.add_argument(
        "--root",
        default=str(pack_root()),
        help="unified-MuJoCo pack root",
    )
    parser.add_argument("--suite", action="append", default=None)
    parser.add_argument(
        "--resume",
        action="store_true",
        help="skip suites/packs that already exist",
    )
    parser.add_argument("--no-thumbnails", action="store_true")
    parser.add_argument("--no-videos", action="store_true")
    args = parser.parse_args(argv)

    out_dir = Path(args.out).resolve()
    existing_catalog = out_dir / "tasks.json"
    if existing_catalog.exists():
        existing = json.loads(existing_catalog.read_text())
        if existing.get("generated_by") == "scripts/curate_decepscene.py":
            parser.error("DECEPscene has been curated; the legacy 100-task exporter cannot overwrite it")
    images_dir = out_dir / "images"
    images_dir.mkdir(parents=True, exist_ok=True)
    root = Path(args.root).resolve()
    videos_dir = Path(__file__).resolve().parents[2] / "data" / "videos" / "scenegen"
    videos_dir.mkdir(parents=True, exist_ok=True)

    suites = args.suite or list(SUITES)
    generator = TaskGenerator(root=root)
    catalog = generator.catalog()
    robots = catalog.get("robots") or {}
    objects = catalog.get("objects") or {}
    if "unitree_g1_d_brainco" not in robots or not objects:
        print(
            "scene-gen asset library is incomplete; run "
            "`decep scene-gen assets --clone-menagerie --ingest-ycbv` first",
            file=sys.stderr,
        )
        return 2

    backend = UnifiedMujocoBackend(root=root)
    generated: dict[str, dict] = {}
    started = time.monotonic()
    for suite in suites:
        if suite not in SUITES:
            print(f"unknown suite {suite!r}", file=sys.stderr)
            return 2
        definition = SUITES[suite]
        for index in range(int(definition["count"])):
            task_id = f"scenegen/{suite}/{index}"
            suite_dir = root / "tasks" / "scenegen" / suite
            pack_dir = suite_dir / f"{index:03d}"
            if args.resume and (pack_dir / "task.json").is_file():
                payload = json.loads((pack_dir / "task.json").read_text())
                generated[task_id] = payload
                built = False
            else:
                result = generator.generate_suite(suite, offset=index, count=1)[0]
                generated[task_id] = result["manifest"]
                built = True
            image_path = images_dir / f"{suite}_{index}.jpg"
            if not args.no_thumbnails and (built or not image_path.is_file()):
                image_path.write_bytes(render_thumbnail_bytes(backend, task_id))
            global_index = (
                sum(
                    int(SUITES[earlier]["count"])
                    for earlier in SUITES
                    if list(SUITES).index(earlier) < list(SUITES).index(suite)
                )
                + index
            )
            video_path = videos_dir / f"BM-{334 + global_index:03d}-scene-demo.mp4"
            if not args.no_videos and not video_path.is_file():
                render_scene_demo(backend, task_id, video_path)
            print(
                f"[{task_id}] "
                f"{'generated' if built else 'resumed'} · "
                f"{generated[task_id]['instruction']}",
                flush=True,
            )
    print(
        f"generated {len(generated)} packs in "
        f"{time.monotonic() - started:.1f}s under {root / 'tasks' / 'scenegen'}"
    )

    payload = {
        "benchmark": "scenegen",
        "label": "DECEPscene",
        "generated_by": "website/data/scripts/export_scenegen.py",
        "canonical_tasks": len(generated),
        "description": (
            "自生成家庭场景任务：场景生成 agent 基于 MuJoCo Menagerie 与 YCB-V "
            "资产库在 MuJoCo 中生成的 100 个可执行家庭任务（厨房放置/堆叠、"
            "食品储藏分类、餐厅布置、客厅整理），每任务含指令、目标谓词、渲染图"
            "与场景演示视频。"
        ),
        "tasks": [],
    }
    for suite in SUITES:
        payload["tasks"].extend(_tasks_for_suite(suite, generated))
    (out_dir / "tasks.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"wrote {out_dir / 'tasks.json'} with {len(payload['tasks'])} tasks")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
