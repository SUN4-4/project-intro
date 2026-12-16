import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(join(projectRoot, "index.html"), "utf8");
const css = readFileSync(join(projectRoot, "assets/styles.css"), "utf8");
const js = readFileSync(join(projectRoot, "assets/main.js"), "utf8");

test("page includes required semantic structure and metadata", () => {
  assert.match(html, /^<!doctype html>/i);
  assert.match(html, /<html lang="zh-CN">/);
  assert.match(html, /name="viewport"/);
  assert.match(html, /name="description"/);
  assert.match(html, /<main id="main">/);
  assert.match(html, /<header class="site-header"/);
});

test("all local pages and assets referenced by the page exist", () => {
  const localReferences = [
    ...html.matchAll(/(?:href|src)="((?!https?:|#|mailto:|tel:)[^"]+)"/g),
  ].map((match) => match[1].split(/[?#]/, 1)[0]);

  localReferences.forEach((reference) => {
    assert.ok(
      existsSync(join(projectRoot, reference)),
      `Missing local resource: ${reference}`,
    );
  });
});

test("navigation targets and accessibility hooks are present", () => {
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]));
  const sectionLinks = [...html.matchAll(/href="#([^"]+)"/g)].map(
    (match) => match[1],
  );

  sectionLinks.forEach((id) => assert.ok(ids.has(id), `Missing anchor target: #${id}`));
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /class="skip-link"/);
});

test("responsive and motion-accessibility styles are defined", () => {
  assert.match(css, /@media \(max-width: 820px\)/);
  assert.match(css, /@media \(max-width: 620px\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /:focus-visible/);
});

test("navigation and progressive reveal behavior are initialized", () => {
  assert.match(js, /IntersectionObserver/);
  assert.match(js, /aria-expanded/);
  assert.match(js, /prefers-reduced-motion/);
  assert.match(js, /updateActiveNavigation/);
});

test("site introduces DECEP and reports the BM campaign", () => {
  assert.match(html, /DECEP/);
  assert.match(html, /data-catalog-total/);
  assert.match(html, /data-run-summary/);
  assert.match(js, /renderRunSummary/);
  assert.doesNotMatch(html, /433 个 BM 任务/);
  assert.doesNotMatch(
    html,
    /data-benchmark-filter="scenegen"[^>]*>[\s\S]*?data-filter-count="scenegen">100</,
  );
  assert.doesNotMatch(html, /arxiv|2610\.12424|论文/i);
});

test("site is scoped to the BM task catalog", () => {
  for (const id of ["idea", "direction", "progress", "about"]) {
    assert.doesNotMatch(html, new RegExp(`id="${id}"`));
  }
  const nav = html.match(/<nav class="site-nav"[\s\S]*?<\/nav>/)?.[0] ?? "";
  assert.equal([...nav.matchAll(/<a /g)].length, 1);
  assert.match(nav, /href="#benchmarks"/);
});

test("benchmark section renders catalog counts and task details dynamically", () => {
  assert.match(html, /data-catalog-total/);
  assert.match(html, /data-catalog-groups/);
  assert.match(html, /data-filter-count="robosuite">0/);
  assert.match(html, /data-filter-count="robodojo">0/);
  assert.match(html, /data-benchmark-filter="scenegen"/);
  assert.match(html, /data-task-dialog/);
  assert.match(js, /window\.BM_CATALOG/);
  assert.match(js, /task\.task_uid/);
  assert.match(js, /showModal/);
  assert.match(js, /#task=/);
  assert.match(js, /player.controls = true/);
  assert.match(js, /player.playsInline = true/);
  for (const type of ["success", "failure", "incomplete"]) {
    assert.ok(html.includes(`data-recording="${type}"`));
  }
  assert.doesNotMatch(js, /task-card__video-player/);
});

test("task status UI exposes only success, failure and untested", () => {
  assert.match(js, /bm_status/);
  assert.match(js, /未测试/);
  assert.match(js, /失败/);
  assert.match(js, /成功/);
  assert.doesNotMatch(js, /候选成功|基础设施异常|状态未知/);
});

test("EX1 highlights only evaluated zero-win scores on cards and in the dialog", async () => {
  const { runInNewContext } = await import("node:vm");
  const panel = js.slice(js.indexOf("function appendPanel("), js.indexOf("function executionPresentation("));
  const EX1 = { lost: [0, 0, 0], incomplete: [0, 0, 5], won: [1, 1, 0] };
  for (const bm_id of ["lost", "incomplete", "won", "pending"]) {
    const spans = [];
    const appendText = (_, tag, cls, text) => {
      if (tag === "span") spans.push([cls, text]);
      return { append() {} };
    };
    runInNewContext(panel + "\nappendPanel({}, {bm_id})", { window: { EX1 }, appendText, bm_id });
    if (bm_id === "pending") assert.deepEqual(spans, []);
    else if (bm_id === "won") assert.deepEqual(spans, [["", "成功 1/5"]]);
    else assert.deepEqual(spans, [["ex1-task__zero", "成功 0/5"]]);
  }
  assert.match(css, /\.ex1-task__zero\s*\{\s*color:\s*var\(--red\)/);
});
