import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

globalThis.window = {};
await import("../assets/tasks.js");

const catalog = globalThis.window.BM_CATALOG;
const groups = catalog.groups;
const allTasks = catalog.tasks;

const expectedCounts = {
  libero: 130,
  robotwin: 50,
  "libero-plus": 40,
  robocasa: 65,
  robosuite: 11,
  robodojo: 42,
  scenegen: JSON.parse(readFileSync(new URL("../data/scenegen/tasks.json", import.meta.url))).tasks.length,
};
const expectedTotal = Object.values(expectedCounts).reduce((sum, count) => sum + count, 0);

function localPath(relativePath) {
  return fileURLToPath(new URL(`../${relativePath}`, import.meta.url));
}

test("BM catalog covers every deployed benchmark", () => {
  assert.equal(catalog.name, "BM");
  assert.equal(catalog.total, expectedTotal);
  assert.ok(Array.isArray(groups));
  assert.deepEqual(
    Object.fromEntries(groups.map((group) => [group.benchmark, group.tasks.length])),
    expectedCounts,
  );
  assert.equal(allTasks.length, expectedTotal);
  assert.match(catalog.catalog_revision, /^[a-f0-9]{64}$/);
});

test("every task has stable unique identities and BM ids", () => {
  const ids = allTasks.map((task) => task.bm_id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(new Set(allTasks.map((task) => task.task_uid)).size, allTasks.length);
  allTasks.forEach((task) => {
    assert.match(task.bm_id, /^BM-\d+$/);
    assert.equal(task.bm_seq, Number(task.bm_id.slice(3)));
    assert.match(task.task_uid, /^task-[a-f0-9]{20}$/);
    assert.match(task.catalog_revision, /^[a-f0-9]{64}$/);
    assert.ok(expectedCounts[task.benchmark], `${task.bm_id}: benchmark`);
  });
});

test("every BM task exposes one of three explicit public states", () => {
  const allowed = new Set(["success", "failure", "untested"]);
  for (const task of allTasks) {
    assert.ok(allowed.has(task.bm_status), `${task.bm_id}: invalid bm_status`);
    assert.ok(
      ["成功", "失败", "未测试"].includes(task.bm_status_label),
      `${task.bm_id}: invalid status label`,
    );
    assert.ok(task.bm_status_detail?.trim(), `${task.bm_id}: missing status detail`);
  }
});

test("every task has a normalized overview and media list", () => {
  const missing = [];
  for (const task of allTasks) {
    assert.ok(task.id, "task id is required");
    assert.ok(task.bm_id, `${task.id}: BM id is required`);
    assert.ok(task.name, `${task.id}: name is required`);
    assert.ok(task.instruction?.trim(), `${task.id}: instruction is required`);
    assert.ok(task.overview?.src, `${task.id}: overview src is required`);
    for (const field of ["view", "state", "camera_profile", "width", "height", "provenance", "fallback", "alt"]) {
      assert.notEqual(task.overview[field], undefined, `${task.id}: overview ${field}`);
    }
    assert.equal(typeof task.overview.fallback, "boolean");
    assert.ok(task.overview.original_image_kind, `${task.id}: original image kind`);
    assert.ok(Array.isArray(task.media), `${task.id}: media is required`);
    task.media.forEach((item) => assert.ok(
      ["official", "reference", "scene_demo", "result"].includes(item.kind),
      `${task.id}: media kind ${item.kind}`,
    ));
    if (!existsSync(localPath(task.overview.src))) {
      missing.push(task.overview.src);
    }
  }
  assert.deepEqual(missing, []);
});

test("MuJoCo-backed tasks use the shared third-person overview profile", () => {
  const supported = new Set(["libero", "robotwin", "robosuite", "robodojo", "scenegen"]);
  for (const task of allTasks) {
    if (!supported.has(task.benchmark)) continue;
    assert.equal(task.overview.fallback, false, `${task.id}: unexpected fallback`);
    assert.equal(task.overview.view, "third_person", `${task.id}: overview view`);
    assert.equal(task.overview.state, "settled_initial", `${task.id}: overview state`);
    assert.equal(task.overview.camera_profile, "decep_overview_v1", `${task.id}: profile`);
    assert.equal(task.overview.width, 640, `${task.id}: overview width`);
    assert.equal(task.overview.height, 360, `${task.id}: overview height`);
  }
});

test("source catalogs stay clean and staged overlays remain auditable", () => {
  if (catalog.results_summary === undefined) {
    for (const task of allTasks) {
      assert.equal(task.exec_status, undefined, `${task.bm_id}: exec status`);
      assert.equal(task.agent_status, undefined, `${task.bm_id}: agent status`);
      assert.equal(task.success_video_url, undefined, `${task.bm_id}: video URL`);
      assert.equal(task.failure_video_url, undefined, `${task.bm_id}: failure URL`);
    }
    return;
  }

  assert.equal(catalog.results_summary.total, catalog.total);
  assert.match(catalog.results_summary.scope, /latest known closed-loop result per task/);
  assert.equal(typeof catalog.results_summary.unverified_candidate_success, "number");
  for (const task of allTasks) {
    assert.ok(task.task_uid, `${task.bm_id}: overlay task identity`);
    assert.ok(task.catalog_revision, `${task.bm_id}: overlay catalog identity`);
  }
});

test("robosuite keeps 11 task families and records merged variants", () => {
  const robosuite = allTasks.filter((task) => task.benchmark === "robosuite");
  assert.equal(robosuite.length, 11);

  const byId = Object.fromEntries(robosuite.map((task) => [task.id, task]));
  assert.deepEqual(byId.NutAssembly.variants, [
    "NutAssemblySingle",
    "NutAssemblySquare",
    "NutAssemblyRound",
  ]);
  assert.deepEqual(byId.PickPlace.variants, [
    "PickPlaceSingle",
    "PickPlaceMilk",
    "PickPlaceBread",
    "PickPlaceCereal",
    "PickPlaceCan",
  ]);
  assert.deepEqual(byId.PickPlace.source_ids, [
    "PickPlace",
    "PickPlaceSingle",
    "PickPlaceMilk",
    "PickPlaceBread",
    "PickPlaceCereal",
    "PickPlaceCan",
  ]);
});

test("active additions use fixed layout variants and atomic kitchen tasks", () => {
  assert.ok(!allTasks.some(t => t.benchmark === "behavior"));
  const plus = allTasks.filter(t => t.benchmark === "libero-plus");
  assert.equal(new Set(plus.map(t => t.base_task)).size, 40);
  for (const suite of ["libero_spatial", "libero_object", "libero_goal", "libero_10"]) {
    assert.equal(plus.filter(t => t.suite === suite && t.category === "Objects Layout").length, 10);
  }
  assert.equal(allTasks.filter(t => t.benchmark === "robocasa" && t.suite === "atomic").length, 65);
});

test("scenegen tasks retain goals and use one selected execution video", () => {
  const scenegen = allTasks.filter((task) => task.benchmark === "scenegen");
  assert.equal(scenegen.length, expectedCounts.scenegen);
  for (const task of scenegen) {
    assert.equal(task.image_kind, "generated_render", `${task.id}: image kind`);
    assert.ok(task.suite_label, `${task.id}: suite label missing`);
    assert.ok(task.display_name, `${task.id}: display name missing`);
    assert.ok(task.instruction?.trim(), `${task.id}: instruction missing`);
    assert.ok(task.goal_raw, `${task.id}: goal_raw missing`);
    assert.ok(task.goal_summary, `${task.id}: goal_summary missing`);
    if (task.suite.startsWith("cap_")) {
      assert.equal(task.media.length, 0);
      assert.equal(task.validation.solvability_verified, false);
    } else {
      assert.equal(task.media.length, 1);
      assert.equal(task.media[0].kind, "result");
    }
    const group = groups.find((item) => item.benchmark === "scenegen");
    assert.equal(group.label, "DECEPscene");
  }
});

test("household SceneGen 200 is grouped into forty concrete scene types", () => {
  const plan = JSON.parse(
    readFileSync(new URL("../data/scenegen/household-200-plan.json", import.meta.url)),
  );
  assert.equal(plan.total, 200);
  assert.equal(plan.counts.families, 10);
  assert.equal(plan.counts.scene_types, 40);

  assert.equal(new Set(plan.tasks.map((task) => task.scene_type)).size, 40);
});

test("DECEPscene retains sixty scenes with stable BM evidence identities", () => {
  const atlas = allTasks.filter(t => t.benchmark === "scenegen" && t.atlas);
  assert.equal(atlas.length, 60);
  assert.deepEqual(atlas.map(t => t.atlas.number), Array.from({length: 60}, (_, i) => i + 1));
  const migration = JSON.parse(readFileSync(new URL("../data/scenegen/curation.json", import.meta.url)));
  assert.equal(migration.removed.length, 40);
  assert.ok(atlas.every(t => !migration.removed.includes(t.id)));
  for (const t of atlas) {
    const mapping = migration.kept.find(row => row.source_id === t.id);
    assert.equal(t.bm_seq, 680 + mapping.previous_number);
    assert.equal(t.validation.passed, true);
    assert.equal(t.validation.synthetic_predicate_check, true);
    assert.equal(t.validation.solvability_verified, false);
    const base = "data/scenegen/images/" + String(t.atlas.number).padStart(3, "0");
    for (const camera of ["native","agent"]) {
      assert.ok(existsSync(localPath(base+"-"+camera+".jpg")));
    }
    if (t.atlas.cycles) assert.ok(existsSync(localPath("data/scenegen/"+t.atlas.cycles)));
  }
});

test("generated JSON catalog matches the browser catalog", () => {
  const json = JSON.parse(readFileSync(localPath("data/bm/tasks.json"), "utf8"));
  assert.equal(json.schema, "decep.bm_catalog.v2");
  assert.equal(json.catalog_revision, catalog.catalog_revision);
  assert.equal(json.total, catalog.total);
  assert.deepEqual(
    json.tasks.map((task) => task.bm_id),
    allTasks.map((task) => task.bm_id),
  );
});

test("runtime video URLs stay inside the staged data directory", () => {
  for (const task of allTasks) {
    for (const field of [
      "success_video_url",
      "failure_video_url",
      "agent_success_video_url",
      "agent_last_failure_video_url",
    ]) {
      if (!task[field]) continue;
      assert.match(task[field], /^data\/(videos|trajectories)\//, `${task.bm_id}: ${field}`);
      assert.doesNotMatch(task[field], /\.\./, `${task.bm_id}: ${field}`);
    }
  }
});

test("recorded tasks keep EX1 evidence and new capability tasks remain untested", () => {
  const records = readFileSync(localPath("data/ex1/episodes.csv"), "utf8").trim().split(/\r?\n/);
  const keys = records.shift().split(",");
  const rows = records.map(line => Object.fromEntries(line.split(",").map((v, i) => [keys[i], v])));
  const selected = new Set();
  for (const task of allTasks) {
    const runs = rows.filter(r => r.bm_id === task.bm_id).sort((a, b) => b.slot - a.slot);
    if (task.suite.startsWith("cap_")) {
      assert.equal(runs.length, 0);
      assert.equal(task.media.length, 0);
      assert.equal(task.bm_status, "untested");
      continue;
    }
    assert.equal(runs.length, 5);
    const last = runs.find(r => r.outcome === "success") || runs[0];
    assert.equal(task.media.length, 1);
    const [clip] = task.media;
    assert.equal(clip.pair_id, last.pair_id);
    assert.equal(clip.outcome, last.outcome);
    assert.equal(clip.seed, Number(last.seed));
    assert.equal(clip.src, 'data/videos/ex1/' + last.pair_id + '.mp4');
    assert.deepEqual(groups.flatMap(g => g.tasks).find(t => t.bm_id === task.bm_id).media, task.media);
    selected.add(clip.src);
  }
  assert.equal(selected.size, allTasks.filter(t => !t.suite.startsWith("cap_")).length);
});


test("DECEPscene capability catalog has seven validated forty-task modules under canonical BM IDs", () => {
  const scenes=allTasks.filter(t=>t.benchmark==="scenegen");
  assert.equal(scenes.length,340);
  for(const category of ["motion","contact","mechanism","precision","perception","understanding","multistep"]){
    const tasks=scenes.filter(t=>t.suite==="cap_"+category);
    assert.equal(tasks.length,40);
    assert.equal(new Set(tasks.map(t=>t.task_type)).size,8);
    assert.ok(tasks.every(t=>t.validation.passed && !t.validation.solvability_verified));
    assert.ok(tasks.every(t=>/^BM-\d+$/.test(t.bm_id) && !t.scene_id));
  }
});
