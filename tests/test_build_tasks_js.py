import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).parents[1] / "data" / "scripts" / "build_tasks_js.py"
SPEC = importlib.util.spec_from_file_location("build_tasks_js", SCRIPT)
assert SPEC and SPEC.loader
build = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(build)


class CatalogIdentityTest(unittest.TestCase):
    def test_scenegen_groups_by_capability_without_changing_identity(self):
        task = {
            "id": "scenegen/kitchen/0", "suite": "kitchen", "suite_label": "厨房",
            "capability": "grasp_place", "capability_label": "抓取与放置类",
        }
        prepared = build._prepare_task(task, "scenegen", "DECEPscene", "BM-334", {})
        self.assertEqual(prepared["catalog_group"], "grasp_place")
        self.assertEqual(prepared["catalog_group_label"], "抓取与放置类")
        self.assertEqual(prepared["suite"], "kitchen")
        self.assertEqual(prepared["task_uid"], build._task_uid(task, "scenegen"))

    def test_source_ids_take_precedence_over_stale_runtime_catalog(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            original_source, original_artifact = build.SOURCE_ROOT, build.ARTIFACT_ROOT
            try:
                build.SOURCE_ROOT, build.ARTIFACT_ROOT = root / "source", root / "artifact"
                for folder, bm_id in [(build.SOURCE_ROOT, "BM-886"), (build.ARTIFACT_ROOT, "BM-781")]:
                    path = folder / "data/bm/tasks.json"
                    path.parent.mkdir(parents=True)
                    path.write_text(json.dumps({"tasks": [{"id": "scenegen/cap_motion/0", "bm_id": bm_id}]}))
                self.assertEqual(build._previous_catalog()["tasks"][0]["bm_id"], "BM-886")
            finally:
                build.SOURCE_ROOT, build.ARTIFACT_ROOT = original_source, original_artifact

    def test_uid_uses_benchmark_suite_and_source_id(self) -> None:
        task = {"id": "task/1", "suite": "suite", "instruction": "first"}
        self.assertEqual(
            build._task_uid(task, "benchmark"),
            build._task_uid({**task, "instruction": "changed"}, "benchmark"),
        )
        self.assertNotEqual(
            build._task_uid(task, "benchmark"),
            build._task_uid(task, "other"),
        )

    def test_bm_fallback_requires_matching_identity(self) -> None:
        task = {"id": "task/1", "suite": "suite"}
        self.assertTrue(build._same_identity(task, {**task, "benchmark": "bench"}, "bench"))
        self.assertFalse(
            build._same_identity(task, {"id": "task/2", "suite": "suite", "benchmark": "bench"}, "bench")
        )

    def test_revision_changes_with_task_definition(self) -> None:
        task = {"id": "task/1", "suite": "suite", "instruction": "first"}
        self.assertNotEqual(
            build._definition_revision(task, "bench"),
            build._definition_revision({**task, "instruction": "changed"}, "bench"),
        )

    def test_overlay_never_uses_bm_id_for_a_different_task(self) -> None:
        task = {"id": "task/1", "suite": "suite", "name": "one", "instruction": "do one", "image": "missing.jpg"}
        wrong = {
            "bm_id": "BM-001",
            "benchmark": "bench",
            "suite": "suite",
            "id": "task/2",
            "exec_status": "success",
        }
        original_artifact_root = build.ARTIFACT_ROOT
        build.ARTIFACT_ROOT = Path("/tmp")
        try:
            prepared = build._prepare_task(
                task,
                "bench",
                "Bench",
                "BM-001",
                {},
                {"BM-001": wrong},
            )
        finally:
            build.ARTIFACT_ROOT = original_artifact_root
        self.assertNotIn("exec_status", prepared)

    def test_legacy_result_videos_are_restored_as_task_media(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for relative in (
                "data/videos/BM-001.mp4",
                "data/videos/agent/BM-001-success.mp4",
                "data/videos/agent/BM-001-last-failure.mp4",
                "data/videos/failures/BM-001.mp4",
                "data/videos/robotwin/BM-001-task-rerun-success.mp4",
            ):
                path = root / relative
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(b"video")

            media = build._artifact_result_media(root, "BM-001")
            sources = {item["src"] for item in media}
            self.assertEqual(len(media), 5)
            self.assertIn("data/videos/BM-001.mp4", sources)
            self.assertIn("data/videos/agent/BM-001-success.mp4", sources)
            self.assertIn("data/videos/agent/BM-001-last-failure.mp4", sources)
            self.assertIn("data/videos/failures/BM-001.mp4", sources)
            self.assertIn(
                "data/videos/robotwin/BM-001-task-rerun-success.mp4", sources
            )

    def test_partial_pending_campaign_does_not_erase_historical_success(self) -> None:
        task = {
            "id": "libero_goal/1",
            "suite": "libero_goal",
            "name": "one",
            "instruction": "do one",
            "image": "missing.jpg",
        }
        prepared = build._prepare_task(
            task,
            "libero",
            "LIBERO",
            "BM-002",
            {},
            {"BM-002": {**task, "benchmark": "libero", "agent_status": "pending"}},
            {
                "BM-002": {
                    **task,
                    "benchmark": "libero",
                    "exec_status": "success",
                    "agent_status": "success",
                    "agent_verified": True,
                }
            },
        )
        self.assertEqual(prepared["exec_status"], "success")
        self.assertEqual(prepared["agent_status"], "success")
        self.assertTrue(prepared["agent_verified"])

    def test_public_bm_status_has_only_three_states(self) -> None:
        cases = (
            (
                "libero",
                {"exec_status": "success", "agent_task_outcome": "success",
                 "task_verification": "environment_predicate"},
                "success",
            ),
            (
                "libero",
                {"exec_status": "failure", "agent_task_outcome": "failure",
                 "exec_failure_reason": "MOTION_FAILED"},
                "failure",
            ),
            ("behavior", {"agent_status": "blocked"}, "untested"),
            ("robosuite", {"agent_status": "pending"}, "untested"),
            ("robotwin", {"agent_status": "infra"}, "untested"),
            ("scenegen", {}, "untested"),
        )
        for benchmark, fields, expected in cases:
            status = build._bm_status(fields, benchmark)
            self.assertEqual(status["bm_status"], expected)
            self.assertIn(status["bm_status_label"], {"成功", "失败", "未测试"})
            self.assertTrue(status["bm_status_detail"])


if __name__ == "__main__":
    unittest.main()
