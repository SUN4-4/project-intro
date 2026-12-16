const header = document.querySelector("[data-header]");
const nav = document.querySelector("[data-nav]");
const navToggle = document.querySelector("[data-nav-toggle]");
const navLinks = [...document.querySelectorAll('.site-nav a[href^="#"]')];
const year = document.querySelector("[data-current-year]");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

if (year) {
  year.textContent = new Date().getFullYear();
}

function closeNavigation() {
  if (!nav || !navToggle) return;

  nav.classList.remove("is-open");
  navToggle.setAttribute("aria-expanded", "false");
  navToggle.setAttribute("aria-label", "打开导航菜单");
}

navToggle?.addEventListener("click", () => {
  const willOpen = navToggle.getAttribute("aria-expanded") !== "true";

  nav?.classList.toggle("is-open", willOpen);
  navToggle.setAttribute("aria-expanded", String(willOpen));
  navToggle.setAttribute("aria-label", willOpen ? "关闭导航菜单" : "打开导航菜单");
});

navLinks.forEach((link) => link.addEventListener("click", closeNavigation));

document.addEventListener("click", (event) => {
  if (!nav?.classList.contains("is-open")) return;
  if (nav.contains(event.target) || navToggle?.contains(event.target)) return;

  closeNavigation();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeNavigation();
});

function updateHeader() {
  header?.classList.toggle("is-scrolled", window.scrollY > 24);
}

let scrollTicking = false;
window.addEventListener(
  "scroll",
  () => {
    if (scrollTicking) return;

    scrollTicking = true;
    window.requestAnimationFrame(() => {
      updateHeader();
      updateActiveNavigation();
      scrollTicking = false;
    });
  },
  { passive: true },
);

updateHeader();

const sections = navLinks
  .map((link) => document.querySelector(link.getAttribute("href")))
  .filter(Boolean);

function updateActiveNavigation() {
  const marker = window.innerHeight * 0.36;
  let currentSection = null;

  sections.forEach((section) => {
    if (section.getBoundingClientRect().top <= marker) {
      currentSection = section;
    }
  });

  navLinks.forEach((link) => {
    const isActive = currentSection
      ? link.getAttribute("href") === `#${currentSection.id}`
      : false;

    link.classList.toggle("is-active", isActive);

    if (isActive) {
      link.setAttribute("aria-current", "location");
    } else {
      link.removeAttribute("aria-current");
    }
  });
}

updateActiveNavigation();

const revealItems = [...document.querySelectorAll("[data-reveal]")];

if (reduceMotion.matches || !("IntersectionObserver" in window)) {
  revealItems.forEach((item) => item.classList.add("is-visible"));
} else {
  const revealObserver = new IntersectionObserver(
    (entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;

        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      });
    },
    {
      rootMargin: "0px 0px -8% 0px",
      threshold: 0.12,
    },
  );

  revealItems.forEach((item) => revealObserver.observe(item));
}

const taskGroupsRoot = document.querySelector("[data-task-groups]");
const taskSearchInput = document.querySelector("[data-task-search]");
const taskStatus = document.querySelector("[data-task-status]");
const taskEmpty = document.querySelector("[data-task-empty]");
const benchmarkFilters = [...document.querySelectorAll("[data-benchmark-filter]")];
const benchmarkData = Array.isArray(window.BM_CATALOG?.groups)
  ? window.BM_CATALOG.groups
  : Array.isArray(window.BENCHMARK_TASKS)
    ? window.BENCHMARK_TASKS
    : [];

// Verified Panda discovery panel, seeds 15–24. Preserve standard BM outcomes.
const nativeWins = {
  "Door": 8,
  "Lift": 10,
  "NutAssembly": 4,
  "PickPlace": 8,
  "Stack": 9,
  "ToolHang": 2,
  "TwoArmHandover": 9,
  "TwoArmLift": 10,
  "TwoArmPegInHole": 8,
  "TwoArmTransport": 8,
  "Wipe": 10
};
function discoveryWins(task) {
  return task.benchmark === "robosuite" ? nativeWins[task.id] : undefined;
}

const IMAGE_KIND_LABELS = {
  reset: "仿真重置画面",
  source_image: "来源图像",
  scene_layout: "场景平面图",
  demo_thumbnail: "官方演示截图",
  generated_render: "生成场景渲染图",
};

const IMAGE_KIND_ALT = {
  reset: "仿真重置画面",
  scene_layout: "场景平面图",
  demo_thumbnail: "官方演示截图",
  generated_render: "生成场景渲染图",
};

const taskCards = [];
const taskGroupElements = [];
let activeBenchmark = "all";
let lastDialogTrigger = null;

function appendPanel(parent, task) {
  const agent = window.EX1_AGENT?.tasks?.[task.bm_id];
  if (agent) {
    const label = ({success: "成功", failure: "失败", incomplete: "未完成", infra: "基础设施错误", implementation_error: "执行接口错误"})[agent.outcome] || "未完成";
    appendText(parent, "p", "task-card__instruction ex1-task", "实验一 · Astra 原生程序 · " + label + " · 成功 " + (agent.success ?? 0) + "/" + (agent.attempts ?? 1));
  }
  const result = window.EX1?.[task.bm_id];
  if (!result) return;
  const [wins, , incomplete] = result;
  const line = appendText(parent, "p", "task-card__instruction ex1-task", "实验一 · 固定控制器 · ");
  appendText(line, "span", wins === 0 ? "ex1-task__zero" : "", "成功 " + wins + "/5");
  line.append(
    (incomplete ? " · 未完成 " + incomplete : ""));
}

function executionPresentation(task) {
  const agent = window.EX1_AGENT?.tasks?.[task.bm_id];
  if (agent) {
    return {
      status: agent.outcome === "success" ? "success" : agent.outcome === "failure" ? "failure" : "incomplete",
      label: agent.outcome === "success" ? "Agent 成功" : agent.outcome === "failure" ? "Agent 失败" : "Agent 未完成",
      detail: "实验一 · Astra 编写并冻结原生程序 · 每任务五次执行，独立记录新增任务结果",
    };
  }
  const result = window.EX1?.[task.bm_id];
  if (result) {
    const [wins, , incomplete] = result;
    return {
      status: wins ? "success" : incomplete === 5 ? "incomplete" : "failure",
      label: wins >= 4 ? "稳定完成" : wins ? "部分成功" : incomplete === 5 ? "未完成" : "未成功",
      detail: "成功 " + wins + " 次 · 明确失败 " + (5 - wins - incomplete) + " 次 · 未完成 " + incomplete + " 次",
    };
  }
  const wins = discoveryWins(task);
  if (wins && (!task.bm_status || task.bm_status === "untested")) {
    return {
      status: "discovery",
      label: "真值探索成功",
      detail: `Panda 在 10 个新种子中成功 ${wins} 次，成功轨迹已重放验证。标准评测待执行。`,
    };
  }
  const status = ["success", "failure", "untested"].includes(task.bm_status)
    ? task.bm_status
    : "untested";
  return {
    status,
    label: task.bm_status_label || ({ success: "成功", failure: "失败", untested: "未测试" })[status],
    detail: task.bm_status_detail || "任务尚未执行测试。",
  };
}

function appendText(parent, tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = text;
  parent.append(node);
  return node;
}

const recordingFilters = [...document.querySelectorAll("[data-recording]")];
let recording = "all";

function recordingType(item) {
  return item.outcome || "";
}

function createTaskCard(task, dataDir) {
  const card = document.createElement("article");
  card.className = "task-card";
  card.dataset.benchmark = task.benchmark;
  card.dataset.bmId = task.bm_id;
  card.dataset.search = [
    task.bm_id,
    task.id,
    task.name,
    task.display_name,
    task.instruction,
    task.suite,
    task.suite_label,
    task.catalog_group,
    task.catalog_group_label,
    task.bm_status,
    task.bm_status_label,
    task.bm_status_detail,
    task.household_family,
    task.household_family_label,
    task.rooms,
    task.room_labels,
    task.variants,
    task.source_ids,
    task.goal_raw,
    task.goal_summary,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  const media = document.createElement("div");
  media.className = "task-card__media";

  const overview = task.overview || {
    src: `${dataDir}/${task.image}`,
    alt: `${task.name} ${IMAGE_KIND_ALT[task.image_kind] || "任务图像"}`,
    original_image_kind: task.image_kind,
  };
  if (overview.fallback && overview.original_image_kind) {
    const badge = document.createElement("span");
    badge.className = "task-card__badge";
    badge.textContent = IMAGE_KIND_LABELS[overview.original_image_kind] || overview.original_image_kind;
    if (task.note) badge.title = task.note;
    media.append(badge);
  }

  const image = document.createElement("img");
  image.src = overview.src;
  image.alt = overview.alt || `${task.name} ${IMAGE_KIND_ALT[task.image_kind] || "任务图像"}`;
  image.loading = "lazy";
  image.decoding = "async";
  image.width = overview.width || 512;
  image.height = overview.height || 512;
  media.append(image);
  const types = new Set((task.media || []).map(recordingType).filter(Boolean));
  card.dataset.recordings = [...types].join(" ");
  const labels = { success: "成功", failure: "失败", incomplete: "未完成" };
  if (types.size) appendText(media, "span", "clip-label",
    "▶ " + [...types].map(type => labels[type]).join(" / ") + "录像");

  const body = document.createElement("div");
  body.className = "task-card__body";

  const ids = document.createElement("div");
  ids.className = "task-card__ids";

  const id = document.createElement("span");
  id.className = "task-card__id";
  id.textContent = task.bm_id || task.id;

  const sourceId = document.createElement("span");
  sourceId.className = "task-card__source-id";
  sourceId.textContent = task.id;

  ids.append(id, sourceId);

  const name = document.createElement("h4");
  name.className = "task-card__name";
  name.textContent = task.display_name || task.name;

  const instruction = document.createElement("p");
  instruction.className = "task-card__instruction";
  instruction.textContent = task.instruction;

  body.append(ids, name, instruction);
  appendPanel(body, task);

  const presentation = executionPresentation(task);
  const exec = document.createElement("div");
  exec.className = `task-card__exec task-card__exec--${presentation.status}`;

  const badge = document.createElement("span");
  badge.className = "exec-badge";
  badge.textContent = presentation.label;
  exec.append(badge);

  const metrics = [];
  if (typeof task.exec_success_rate === "number") {
    metrics.push(`成功率 ${Math.round(task.exec_success_rate * 100)}%`);
  }
  const attempts = task.agent_attempts ?? task.exec_attempts;
  if (typeof attempts === "number") {
    metrics.push(`${attempts} 次尝试`);
  }
  const rounds = task.agent_rounds ?? task.exec_rounds;
  if (typeof rounds === "number") {
    metrics.push(`${rounds} 轮`);
  }
  const duration = task.agent_duration_s ?? task.exec_duration_s;
  if (typeof duration === "number") {
    metrics.push(`${Math.round(duration)}s`);
  }
  if (typeof task.agent_thinking_s === "number") {
    metrics.push(
      `${task.agent_mode === "single" ? "Agent" : "思考"} ${Math.round(task.agent_thinking_s)}s`
    );
  }
  if (typeof task.agent_tool_calls === "number") {
    metrics.push(`${task.agent_tool_calls} 工具`);
  }
  if (metrics.length) {
    const line = document.createElement("span");
    line.className = "task-card__exec-metrics";
    line.textContent = presentation.status === "discovery" ? `成功率 ${discoveryWins(task) * 10}% · 10 次尝试` : metrics.join(" · ");
    exec.append(line);
  }
  appendText(exec, "span", "task-card__status-detail", presentation.detail);
  if (!window.EX1?.[task.bm_id]) body.append(exec);

  const meta = [
    ...(task.room_labels || []),
    task.duration_seconds
      ? `${Math.round(task.duration_seconds / 60)} 分钟`
      : "",
  ].filter(Boolean);
  if (meta.length) {
    const metaLine = document.createElement("p");
    metaLine.className = "task-card__meta";
    metaLine.textContent = meta.join(" · ");
    body.append(metaLine);
  }

  if (task.variants?.length) {
    const variants = document.createElement("p");
    variants.className = "task-card__meta task-card__variants";
    variants.textContent = `同族变体：${task.variants.join(" / ")}`;
    body.append(variants);
  }

  const actions = document.createElement("div");
  actions.className = "task-card__actions";
  appendText(actions, "span", "task-card__media-count", task.media[0]?.label || "");
  const detail = appendText(actions, "button", "task-card__detail", task.media.length ? "观看回放" : "查看详情");
  detail.type = "button";
  detail.dataset.taskDetail = task.task_uid;
  detail.setAttribute("aria-haspopup", "dialog");
  body.append(actions);

  card.append(media, body);
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.setAttribute("aria-label", `查看 ${task.bm_id} ${task.display_name || task.name} 的任务详情`);
  card.addEventListener("click", (event) => {
    if (event.target.closest("button, a")) return;
    openTaskDialog(task, card);
  });
  card.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    openTaskDialog(task, card);
  });

  return card;
}

const runSummaryRoot = document.querySelector("[data-run-summary]");
const taskDialog = document.querySelector("[data-task-dialog]");
const taskDialogContent = document.querySelector("[data-task-dialog-content]");
const allCatalogTasks = Array.isArray(window.BM_CATALOG?.tasks) ? window.BM_CATALOG.tasks : [];
const tasksByUid = new Map(allCatalogTasks.map((task) => [task.task_uid, task]));

function evidenceValue(task, axis) {
  if (axis === "执行结果") return executionPresentation(task).label;
  if (axis === "验证") {
    return ({ pass: "回放通过", fail: "回放未通过", unknown: "待复核" })[task.media[0]?.replay] || "不适用";
  }
  if (axis === "产物") return task.media.length ? "执行录像" : "无录像";
  return "未评估";
}

function closeTaskDialog({ updateHash = true } = {}) {
  taskDialog?.querySelectorAll("video").forEach(video => video.pause());
  if (taskDialog?.open) taskDialog.close();
  if (updateHash && location.hash.startsWith("#task=")) {
    history.replaceState(null, "", `${location.pathname}${location.search}#benchmarks`);
  }
  lastDialogTrigger?.focus();
}

function openTaskDialog(task, trigger = null, { updateHash = true } = {}) {
  if (!taskDialog || !taskDialogContent || !task) return;
  lastDialogTrigger = trigger || lastDialogTrigger;
  taskDialogContent.replaceChildren();

  const header = document.createElement("header");
  header.className = "task-dialog__header";
  const heading = document.createElement("div");
  appendText(heading, "span", "task-dialog__id", `${task.bm_id} · ${task.id}`);
  const title = appendText(heading, "h2", "", task.display_name || task.name.replaceAll("_", " "));
  title.id = "task-dialog-title";
  const close = appendText(header, "button", "task-dialog__close", "关闭");
  close.type = "button";
  close.addEventListener("click", () => closeTaskDialog());
  header.prepend(heading);
  taskDialogContent.append(header);
  appendPanel(taskDialogContent, task);

  const publicStatus = executionPresentation(task);
  const statusPanel = document.createElement("section");
  statusPanel.className = `task-dialog__status task-dialog__status--${publicStatus.status}`;
  appendText(statusPanel, "span", "task-dialog__status-label", window.EX1?.[task.bm_id] ? "实验一 · 控制器基线" : "BM 任务状态");
  appendText(statusPanel, "strong", "", publicStatus.label);
  appendText(statusPanel, "p", "", publicStatus.detail);
  taskDialogContent.append(statusPanel);

  const overview = document.createElement("section");
  overview.className = "task-dialog__overview";
  const image = document.createElement("img");
  image.src = task.overview.src;
  image.alt = task.overview.alt;
  image.width = task.overview.width || 512;
  image.height = task.overview.height || 512;
  const copy = document.createElement("div");
  appendText(copy, "h3", "", "任务概况");
  appendText(copy, "p", "", task.instruction || "暂无 instruction");
  if (task.goal_summary) appendText(copy, "p", "task-dialog__muted", task.goal_summary);
  if (task.overview.fallback) {
    appendText(copy, "p", "task-dialog__notice", `当前没有真实第三视角概览，展示原始 ${IMAGE_KIND_LABELS[task.overview.original_image_kind] || task.overview.original_image_kind}。`);
  }
  overview.append(image, copy);
  taskDialogContent.append(overview);

  const evidence = document.createElement("section");
  appendText(evidence, "h3", "", "四轴证据状态");
  const evidenceList = document.createElement("dl");
  evidenceList.className = "task-dialog__evidence";
  ["执行结果", "验证", "产物", "训练可用性"].forEach((axis) => {
    const item = document.createElement("div");
    appendText(item, "dt", "", axis);
    appendText(item, "dd", "", evidenceValue(task, axis));
    evidenceList.append(item);
  });
  evidence.append(evidenceList);
  taskDialogContent.append(evidence);

  const mediaSection = document.createElement("section");
  const item = task.media[0];
  const mediaList = document.createElement("div");
  mediaList.className = "task-dialog__media";
  if (item?.kind === "official") {
    const row = document.createElement("div");
    const link = appendText(row, "a", "", item.label + " ↗");
    link.href = item.src;
    link.target = "_blank";
    link.rel = "noopener";
    mediaList.append(row);
  } else if (item) {
    appendText(mediaSection, "h3", "", item.outcome === "success" ? "最近一次成功" : "五次均未成功 · 最后一次执行");
    const row = document.createElement("div");
    const player = document.createElement("video");
    player.controls = true;
    player.playsInline = true;
    player.preload = "metadata";
    player.src = item.src;
    player.setAttribute("aria-label", item.label);
    player.addEventListener("error", () => {
      appendText(row, "p", "", "无法播放此录像，请尝试在新窗口打开。");
    }, { once: true });
    row.append(player);
    const source = task.benchmark === "libero" ? "记录状态重建" : "模拟器动作重放";
    appendText(row, "span", "", item.label + " · " + source);
    if (item.pair_id === "BM-332-5") {
      appendText(row, "p", "task-dialog__notice", "原记录在第 479 步失败，重放在第 467 步提前判定失败。");
    }
    const link = appendText(row, "a", "", "新窗口打开");
    link.href = item.src;
    link.target = "_blank";
    link.rel = "noopener";
    mediaList.append(row);
  }
  mediaSection.append(mediaList);
  if (item?.kind === "result") header.after(mediaSection);
  else statusPanel.after(mediaSection);

  const technical = document.createElement("details");
  technical.className = "task-dialog__technical";
  appendText(technical, "summary", "", "技术信息");
  appendText(technical, "pre", "", JSON.stringify({
    task_uid: task.task_uid,
    catalog_revision: task.catalog_revision,
    benchmark: task.benchmark,
    suite: task.suite,
    overview: task.overview,
    goal_raw: task.goal_raw,
    variants: task.variants,
    source_ids: task.source_ids,
  }, null, 2));
  taskDialogContent.append(technical);

  if (!taskDialog.open) taskDialog.showModal();
  close.focus();
  taskDialog.scrollTop = 0;
  if (updateHash) history.pushState(null, "", `#task=${encodeURIComponent(task.task_uid)}`);
}

taskDialog?.addEventListener("click", (event) => {
  if (event.target === taskDialog) closeTaskDialog();
});
taskDialog?.addEventListener("cancel", (event) => {
  event.preventDefault();
  closeTaskDialog();
});
document.addEventListener("click", (event) => {
  const trigger = event.target.closest("[data-task-detail]");
  if (trigger) openTaskDialog(tasksByUid.get(trigger.dataset.taskDetail), trigger);
});

function openTaskFromHash() {
  if (!location.hash.startsWith("#task=")) {
    if (taskDialog?.open) closeTaskDialog({ updateHash: false });
    return;
  }
  const uid = decodeURIComponent(location.hash.slice(6));
  if (tasksByUid.has(uid)) openTaskDialog(tasksByUid.get(uid), null, { updateHash: false });
}
window.addEventListener("hashchange", openTaskFromHash);

function renderRunSummary() {
  if (!runSummaryRoot) return;
  if (window.EX1) {
    runSummaryRoot.remove();
    return;
  }

  const all = Array.isArray(window.BM_CATALOG?.tasks)
    ? window.BM_CATALOG.tasks
    : [];
  if (!all.length) return;

  const statusOf = (task) => executionPresentation(task).status;
  const successes = all.filter((task) => statusOf(task) === "success");
  const failures = all.filter((task) => statusOf(task) === "failure");
  const untested = all.filter((task) => statusOf(task) === "untested");
  const rounds = [...successes, ...failures]
    .map((task) => task.exec_rounds)
    .filter((value) => typeof value === "number");
  const durations = [...successes, ...failures]
    .map((task) => task.exec_duration_s)
    .filter((value) => typeof value === "number");
  const avgRounds = rounds.length
    ? (rounds.reduce((sum, value) => sum + value, 0) / rounds.length).toFixed(1)
    : "—";
  const totalHours = durations.length
    ? (durations.reduce((sum, value) => sum + value, 0) / 3600).toFixed(1)
    : "—";

  const rows = [
    ["全部任务", `${all.length}`],
    ["成功", `${successes.length}`],
    ["失败", `${failures.length}`],
    ["真值探索成功", String(all.filter(t => statusOf(t) === "discovery").length)],
    ["未测试", `${untested.length}`],
    [
      "成功率（已测试）",
      successes.length + failures.length
        ? `${Math.round((successes.length / (successes.length + failures.length)) * 100)}%`
        : "—",
    ],
    ["平均迭代轮数", avgRounds],
    ["累计执行时长", `${totalHours} h`],
  ];

  runSummaryRoot.replaceChildren();
  const title = document.createElement("strong");
  title.textContent = "本轮真实执行结果";
  runSummaryRoot.append(title);

  const grid = document.createElement("dl");
  grid.className = "run-summary__grid";
  rows.forEach(([label, value]) => {
    const item = document.createElement("div");
    const dt = document.createElement("dt");
    dt.textContent = label;
    const dd = document.createElement("dd");
    dd.textContent = value;
    item.append(dt, dd);
    grid.append(item);
  });
  runSummaryRoot.append(grid);

  const note = document.createElement("p");
  note.className = "run-summary__note";
  note.textContent =
    `范围：${benchmarkData.length} 个 benchmark、${all.length} 个 BM 任务。真值探索成功单独统计，不计入标准评测成功率。` +
    "LIBERO 成功由环境谓词判定；RoboTwin 成功为 Agent 声明，详情中会明确说明。" +
    "pending、blocked、infra 和 unknown 均归为“未测试”，因为任务没有取得明确的有效判定。";
  runSummaryRoot.append(note);
}

function renderTaskGroups() {
  if (!taskGroupsRoot) return;

  benchmarkData.forEach((group) => {
    const suites = new Map();

    group.tasks.forEach((task) => {
      const suite = task.catalog_group || task.suite || group.benchmark;
      if (!suites.has(suite)) suites.set(suite, []);
      suites.get(suite).push({ ...task, benchmark: group.benchmark });
    });

    suites.forEach((tasks, suite) => {
      const details = document.createElement("details");
      details.className = "task-group";
      details.open = true;
      details.dataset.benchmark = group.benchmark;

      const summary = document.createElement("summary");
      summary.className = "task-group__summary";

      const title = document.createElement("h3");
      title.className = "task-group__title";
      title.textContent =
        tasks[0].catalog_group_label || tasks[0].suite_label || suite;

      const label = document.createElement("small");
      label.textContent = `${group.label} · ${tasks[0].bm_id}–${tasks[tasks.length - 1].bm_id}`;
      title.append(label);

      const count = document.createElement("span");
      count.className = "task-group__count";
      count.textContent = `${tasks.length} 个任务`;

      summary.append(title, count);

      const grid = document.createElement("div");
      grid.className = "task-grid";

      tasks.forEach((task) => {
        const agentMedia = window.EX1_AGENT?.tasks?.[task.bm_id]?.media;
        const card = createTaskCard(agentMedia ? {...task, media: agentMedia} : task, group.dataDir);
        taskCards.push(card);
        grid.append(card);
      });

      details.append(summary, grid);
      taskGroupsRoot.append(details);
      taskGroupElements.push(details);
    });
  });
}

function renderCatalogCounts() {
  const total = window.BM_CATALOG?.total || allCatalogTasks.length;
  document.querySelectorAll("[data-catalog-total]").forEach((node) => {
    node.textContent = String(total);
  });
  document.querySelectorAll("[data-catalog-groups]").forEach((node) => {
    node.textContent = String(benchmarkData.length);
  });
  const overviewCount = allCatalogTasks.filter((task) => task.overview?.fallback === false).length;
  const fallbackCount = Math.max(0, allCatalogTasks.length - overviewCount);
  document.querySelectorAll("[data-overview-count]").forEach((node) => {
    node.textContent = String(overviewCount);
  });
  document.querySelectorAll("[data-fallback-count]").forEach((node) => {
    node.textContent = String(fallbackCount);
  });
  const counts = Object.fromEntries(
    benchmarkData.map((group) => [group.benchmark, group.tasks.length]),
  );
  counts.all = total;
  document.querySelectorAll("[data-filter-count]").forEach((node) => {
    node.textContent = String(counts[node.dataset.filterCount] || 0);
  });
}

function applyTaskFilters() {
  const query = (taskSearchInput?.value || "").trim().toLowerCase();
  recordingFilters.forEach(button => {
    const selected = button.dataset.recording === recording;
    button.classList.toggle("is-active", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  let visible = 0;

  taskCards.forEach((card) => {
    const matchesBenchmark =
      activeBenchmark === "all" || card.dataset.benchmark === activeBenchmark;
    const matchesQuery = !query || card.dataset.search.includes(query);
    const matchesRecording = recording === "all" || card.dataset.recordings.split(" ").includes(recording);
    const show = matchesBenchmark && matchesQuery && matchesRecording;

    card.hidden = !show;
    if (show) visible += 1;
  });

  taskGroupElements.forEach((group) => {
    const hasVisibleCard = [...group.querySelectorAll(".task-card")].some(
      (card) => !card.hidden,
    );
    group.hidden = !hasVisibleCard;
  });

  if (taskStatus) {
    taskStatus.textContent = `显示 ${visible} / ${taskCards.length} 个 BM 任务`;
  }

  if (taskEmpty) {
    taskEmpty.hidden = visible !== 0;
  }
}

benchmarkFilters.forEach((button) => {
  button.addEventListener("click", () => {
    activeBenchmark = button.dataset.benchmarkFilter || "all";

    benchmarkFilters.forEach((item) => {
      const isActive = item === button;
      item.classList.toggle("is-active", isActive);
      item.setAttribute("aria-pressed", String(isActive));
    });

    applyTaskFilters();
  });
});

recordingFilters.forEach(button => button.addEventListener("click", () => {
  recording = button.dataset.recording;
  applyTaskFilters();
}));
document.querySelectorAll("[data-jump]").forEach(link => link.addEventListener("click", () => {
  recording = link.dataset.jump;
  taskSearchInput.value = "";
  benchmarkFilters.find(button => button.dataset.benchmarkFilter === "all").click();
}));
taskSearchInput?.addEventListener("input", applyTaskFilters);


renderCatalogCounts();
renderRunSummary();
renderTaskGroups();
applyTaskFilters();
openTaskFromHash();

function renderEx1AgentSummary(summary) {
  const node = document.querySelector('[data-ex1-agent-summary]');
  if (!node || !summary) return;
  const rate = summary.completed ? (100 * summary.success / summary.completed).toFixed(2) + '%' : '—';
  const episodes = summary.episode_counts;
  const episodeText = episodes ? `执行次数 ${summary.completed_episodes}/${summary.planned_episodes}，成功 ${episodes.success} 次，失败 ${episodes.failure} 次，未完成 ${episodes.incomplete} 次。` : '';
  node.textContent = episodeText + `模型：${summary.model}。已结束 ${summary.completed}/${summary.planned}，成功 ${summary.success}，明确失败 ${summary.failure}，未完成 ${summary.incomplete}，基础设施错误 ${summary.infra}，执行接口错误 ${summary.implementation_error}。解决任务比率（成功 / 已结束）${rate}；待运行 ${summary.pending}。`;
}
renderEx1AgentSummary(window.EX1_AGENT?.summary);
if (location.protocol !== 'file:') {
  setInterval(() => fetch('data/ex1-agent/summary.json', {cache: 'no-store'})
    .then(response => response.ok ? response.json() : null)
    .then(renderEx1AgentSummary).catch(() => {}), 30000);
}
