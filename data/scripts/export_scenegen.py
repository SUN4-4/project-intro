"""Generate the 100-task household SceneGen catalog for the website BM build.

Produces, for each of the five household suites (20 tasks each):

- a unified-MuJoCo scene pack under ``~/.roborsi/mujoco/v1/tasks/scenegen/``
- a head-camera thumbnail under ``website/data/scenegen/images/``
- ``website/data/scenegen/tasks.json`` for the BM builder

Generation is fully deterministic: a suite pins a template and a base seed, so
task ``scenegen/<suite>/<n>`` always rebuilds to the same scene, instruction
and thumbnail:

    ~/RoboRSI/.venv/bin/python website/data/scripts/export_scenegen.py \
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

from roborsi.environments.sim.scene_gen import SceneGenAgent
from roborsi.environments.sim.scene_gen.templates import SUITES
from roborsi.environments.sim.unified_mujoco.backend import UnifiedMujocoBackend
from roborsi.environments.sim.unified_mujoco.catalog import pack_root

THUMBNAIL_SIZE = 512
DEMO_FPS = 15
DEMO_SECONDS = 6.0
DEMO_SIZE = 320


def _render_scene_demo(
    backend: UnifiedMujocoBackend,
    task_id: str,
    destination: Path,
) -> None:
    """Render a slow camera orbit around the settled scene (no policy claims:
    the arm holds its home pose while physics idles)."""
    import imageio.v2 as imageio
    import mujoco

    env = backend.make_env(task_id, {"camera_heights": DEMO_SIZE})
    try:
        env.reset(0)
        camera = mujoco.MjvCamera()
        camera.type = mujoco.mjtCamera.mjCAMERA_FREE
        camera.lookat[:] = [0.75, 0.0, 0.55]
        camera.distance = 1.9
        camera.elevation = -14.0
        frame_count = int(DEMO_SECONDS * DEMO_FPS)
        writer = imageio.get_writer(
            destination,
            fps=DEMO_FPS,
            codec="libx264",
            quality=7,
            pixelformat="yuv420p",
            macro_block_size=8,
        )
        try:
            for frame in range(frame_count):
                camera.azimuth = 180.0 - 360.0 * frame / frame_count
                image = env._render(None, orbit=camera)
                writer.append_data(image)
                if frame % 3 == 0:
                    env.step([0.0] * 8)
        finally:
            writer.close()
    finally:
        env.close()


def _suite_seed(suite: str, index: int) -> int:
    return int(SUITES[suite]["base_seed"]) + int(index)


def _render_thumbnail(backend: UnifiedMujocoBackend, task_id: str) -> bytes:
    import imageio.v2 as imageio
    import numpy as np

    env = backend.make_env(task_id, {"camera_heights": THUMBNAIL_SIZE})
    try:
        env.reset(0)
        views = env.render_views(size=THUMBNAIL_SIZE)
    finally:
        env.close()
    image = views.get("head_camera")
    if image is None:
        raise RuntimeError(f"{task_id} has no head camera frame")
    image = np.asarray(image, dtype=np.uint8)
    import io

    buffer = io.BytesIO()
    imageio.imwrite(buffer, image, format="JPEG", quality=88)
    return buffer.getvalue()


CATEGORY_LABELS = {
    "mug": "马克杯",
    "bowl": "碗",
    "pitcher": "水壶",
    "can": "罐头",
    "bottle": "瓶子",
    "box": "盒子",
    "block": "积木",
    "fruit": "香蕉",
    "marker": "马克笔",
    "tool": "工具",
    "tray": "托盘",
    "bin": "收纳箱",
    "table": "桌子",
}


def _goal_text(manifest: dict) -> tuple[str, str]:
    """Human-readable goal: (raw clause text, Chinese summary)."""
    entities = manifest.get("entities") or {}
    clauses = manifest.get("goal_state") or []
    raw = " ".join(f"({' '.join(str(part) for part in clause)})" for clause in clauses)
    parts: list[str] = []
    predicate_labels = {"place": "放到", "in": "放进", "stack": "叠到", "on": "放到"}
    for clause in clauses:
        if len(clause) < 3:
            continue
        predicate, child, target = clause[0], clause[1], clause[2]
        child_kind = (entities.get(child) or {}).get("category") or child
        target_kind = (entities.get(target) or {}).get("category") or target
        child_label = CATEGORY_LABELS.get(child_kind, child_kind)
        target_label = CATEGORY_LABELS.get(target_kind, target_kind)
        if predicate in predicate_labels:
            parts.append(
                f"{predicate_labels[predicate]}「{child_label}」"
                f"→「{target_label}」（{child} / {target}）"
            )
    summary = "；".join(parts) if parts else raw
    return raw, summary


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
        goal_raw, goal_summary = _goal_text(manifest)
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
    images_dir = out_dir / "images"
    images_dir.mkdir(parents=True, exist_ok=True)
    root = Path(args.root).resolve()
    videos_dir = Path(__file__).resolve().parents[2] / "data" / "videos" / "scenegen"
    videos_dir.mkdir(parents=True, exist_ok=True)

    suites = args.suite or list(SUITES)
    agent = SceneGenAgent(root=root)
    catalog = agent.catalog()
    robots = catalog.get("robots") or {}
    objects = catalog.get("objects") or {}
    if "franka_emika_panda" not in robots or not objects:
        print(
            "scene-gen asset library is incomplete; run "
            "`roborsi scene-gen assets --clone-menagerie --ingest-ycbv` first",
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
                result = agent.generate_suite(suite, offset=index, count=1)[0]
                generated[task_id] = result["manifest"]
                built = True
            image_path = images_dir / f"{suite}_{index}.jpg"
            if not args.no_thumbnails and (built or not image_path.is_file()):
                image_path.write_bytes(_render_thumbnail(backend, task_id))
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
                _render_scene_demo(backend, task_id, video_path)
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
        "label": "自生成 · SceneGen",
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
