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
  navToggle.setAttribute("aria-label", say("Open navigation","打开导航菜单"));
}

navToggle?.addEventListener("click", () => {
  const willOpen = navToggle.getAttribute("aria-expanded") !== "true";

  nav?.classList.toggle("is-open", willOpen);
  navToggle.setAttribute("aria-expanded", String(willOpen));
  navToggle.setAttribute("aria-label", willOpen ? say("Close navigation","关闭导航菜单") : say("Open navigation","打开导航菜单"));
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
  reset: say("Reset frame","仿真重置画面"),
  source_image: "来源图像",
  scene_layout: "场景平面图",
  demo_thumbnail: "官方演示截图",
  generated_render: "生成场景渲染图",
};

const IMAGE_KIND_ALT = {
  reset: say("Reset frame","仿真重置画面"),
  scene_layout: "场景平面图",
  demo_thumbnail: "官方演示截图",
  generated_render: "生成场景渲染图",
};

const taskCards = [];
const taskGroupElements = [];
let archiveMode = false;
const archiveCount = benchmarkData.find(g=>g.benchmark==="scenegen").tasks.length;
const nativeCount = benchmarkData.reduce((n,g)=>n+g.tasks.length,0)-archiveCount;
const stats = {layouts:library.length, sites:new Set(library.map(r=>r.setting)).size,
  schemas:62, replays:results.find(x=>x.cohort==="full"&&x.task==="action").replay_pass,
  native:nativeCount, archive:archiveCount};
for (const el of document.querySelectorAll("[data-stat]")) el.textContent=stats[el.dataset.stat];
function switchPane(pane) {
  if (!["native","archive"].includes(pane)) pane="gallery";
  archiveMode=pane==="archive";
  document.getElementById("scene-view").hidden=pane!=="gallery";
  document.getElementById("task-view").hidden=pane==="gallery";
  document.querySelector(".task-filters").hidden=archiveMode;
  for (const btn of document.querySelectorAll("[data-pane]"))
    btn.setAttribute("aria-pressed",String(btn.dataset.pane===pane));
  recording="all";
  taskSearchInput.value="";
  benchmarkFilters[0].click();
}
document.querySelectorAll("[data-pane]").forEach(btn=>btn.onclick=()=>switchPane(btn.dataset.pane));
document.querySelectorAll('a[href="#benchmarks"]').forEach(a=>a.addEventListener("click",()=>switchPane("gallery")));
let activeBenchmark = "all";
let lastDialogTrigger = null;

function appendPanel(parent, task) {
  const agent = window.EX1_AGENT?.tasks?.[task.bm_id];
  if (agent) {
    const label = ({success: say("Success","成功"), failure: say("Failure","失败"), incomplete: say("Incomplete","未完成"), infra: "基础设施错误", implementation_error: "执行接口错误"})[agent.outcome] || say("Incomplete","未完成");
    appendText(parent, "p", "task-card__instruction ex1-task", say("Exp. 1 · Astra · ","实验一 · Astra 原生程序 · ") + label + say(" · Wins "," · 成功 ") + (agent.success ?? 0) + "/" + (agent.attempts ?? 1));
  }
  const result = window.EX1?.[task.bm_id];
  if (!result) return;
  const [wins, , incomplete] = result;
  const line = appendText(parent, "p", "task-card__instruction ex1-task", say("Exp. 1 · Fixed controller · ","实验一 · 固定控制器 · "));
  appendText(line, "span", wins === 0 ? "ex1-task__zero" : "", say("Wins ","成功 ") + wins + "/5");
  line.append(
    (incomplete ? say(" · Incomplete "," · 未完成 ") + incomplete : ""));
}

function executionPresentation(task) {
  const agent = window.EX1_AGENT?.tasks?.[task.bm_id];
  if (agent) {
    return {
      status: agent.outcome === "success" ? "success" : agent.outcome === "failure" ? "failure" : "incomplete",
      label: agent.outcome === "success" ? say("Agent succeeded","Agent 成功") : agent.outcome === "failure" ? say("Agent failed","Agent 失败") : say("Agent incomplete","Agent 未完成"),
      detail: say("Experiment 1 · Five trials per task with frozen Astra controllers.","实验一 · Astra 编写并冻结原生程序 · 每任务五次执行，独立记录新增任务结果"),
    };
  }
  const result = window.EX1?.[task.bm_id];
  if (result) {
    const [wins, , incomplete] = result;
    return {
      status: wins ? "success" : incomplete === 5 ? "incomplete" : "failure",
      label: wins >= 4 ? say("Consistent success","稳定完成") : wins ? say("Partial success","部分成功") : incomplete === 5 ? say("Incomplete","未完成") : say("No successes","未成功"),
      detail: say("Wins ","成功 ") + wins + say(" · Failures "," 次 · 明确失败 ") + (5 - wins - incomplete) + say(" · Incomplete "," 次 · 未完成 ") + incomplete + say(""," 次"),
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
    label: task.bm_status_label || ({ success: say("Success","成功"), failure: say("Failure","失败"), untested: "未测试" })[status],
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
    task.original, task.instruction,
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
    alt: `${task.name} ${IMAGE_KIND_ALT[task.image_kind] || say("Task image","任务图像")}`,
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
  image.alt = task.display_name || `${task.name} ${IMAGE_KIND_ALT[task.image_kind] || say("Task image","任务图像")}`;
  image.loading = "lazy";
  image.decoding = "async";
  image.width = overview.width || 512;
  image.height = overview.height || 512;
  media.append(image);
  const types = new Set((task.media || []).map(recordingType).filter(Boolean));
  card.dataset.recordings = [...types].join(" ");
  const labels = { success: say("Success","成功"), failure: say("Failure","失败"), incomplete: say("Incomplete","未完成") };
  if (types.size) appendText(media, "span", "clip-label",
    "▶ " + [...types].map(type => labels[type]).join(" / ") + say(" recording","录像"));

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

  body.append(ids, name);
  if (name.textContent !== instruction.textContent) body.append(instruction);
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
    variants.textContent = say("Variants · ","同族变体　")+task.variants.join(" / ");
    body.append(variants);
  }

  const actions = document.createElement("div");
  actions.className = "task-card__actions";
  appendText(actions, "span", "task-card__media-count", task.media[0]?.label || "");
  const detail = appendText(actions, "button", "task-card__detail", task.media.length ? say("Watch replay","观看回放") : say("Details","查看详情"));
  detail.type = "button";
  detail.dataset.taskDetail = task.task_uid;
  detail.setAttribute("aria-haspopup", "dialog");
  body.append(actions);

  card.append(media, body);
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.setAttribute("aria-label", `${task.bm_id} ${task.display_name || task.name}`);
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
    return ({ pass: say("Replay verified","回放通过"), fail: say("Replay failed","回放未通过"), unknown: say("Pending review","待复核") })[task.media[0]?.replay] || say("N/A","不适用");
  }
  if (axis === "产物") return task.media.length ? say("Recording","执行录像") : say("No recording","无录像");
  return say("Unevaluated","未评估");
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
  const close = appendText(header, "button", "task-dialog__close", say("Close","关闭"));
  close.type = "button";
  close.addEventListener("click", () => closeTaskDialog());
  header.prepend(heading);
  close.before(languageControl());
  taskDialogContent.append(header);
  appendPanel(taskDialogContent, task);

  const publicStatus = executionPresentation(task);
  const statusPanel = document.createElement("section");
  statusPanel.className = `task-dialog__status task-dialog__status--${publicStatus.status}`;
  appendText(statusPanel, "span", "task-dialog__status-label", window.EX1?.[task.bm_id] ? say("Experiment 1 · Controller baseline","实验一 · 控制器基线") : say("Task outcome","BM 任务状态"));
  appendText(statusPanel, "strong", "", publicStatus.label);
  appendText(statusPanel, "p", "", publicStatus.detail);
  taskDialogContent.append(statusPanel);

  const overview = document.createElement("section");
  overview.className = "task-dialog__overview";
  const image = document.createElement("img");
  image.src = task.overview.src;
  image.alt = task.display_name;
  image.width = task.overview.width || 512;
  image.height = task.overview.height || 512;
  const copy = document.createElement("div");
  appendText(copy, "h3", "", say("Task overview","任务概况"));
  if(task.original!==task.instruction) appendText(copy,"small","",say("Assisted translation · original in technical details","辅助翻译 · 原始指令见技术信息"));
  appendText(copy, "p", "", task.instruction || "暂无 instruction");
  if (zh && task.goal_summary && !task.original.includes("] ")) appendText(copy, "p", "task-dialog__muted", task.goal_summary);
  if (task.overview.fallback) {
    appendText(copy, "p", "task-dialog__notice", say("A third-person overview is unavailable. Showing the original simulator frame.","缺少第三视角概览，显示原始仿真画面。"));
  }
  overview.append(image, copy);
  taskDialogContent.append(overview);

  const evidence = document.createElement("section");
  appendText(evidence, "h3", "", say("Evidence","四轴证据状态"));
  const evidenceList = document.createElement("dl");
  evidenceList.className = "task-dialog__evidence";
  ["执行结果", "验证", "产物", "训练可用性"].forEach((axis) => {
    const item = document.createElement("div");
    appendText(item, "dt", "", zh?axis:({"执行结果":"Outcome","验证":"Validation","产物":"Artifacts","训练可用性":"Training readiness"})[axis]);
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
    appendText(mediaSection, "h3", "", item.outcome === "success" ? say("Latest successful trial","最近一次成功") : say("Final trial · No wins in five attempts","五次均未成功 · 最后一次执行"));
    const row = document.createElement("div");
    const player = document.createElement("video");
    player.controls = true;
    player.playsInline = true;
    player.preload = "metadata";
    player.src = item.src;
    player.setAttribute("aria-label", item.label);
    player.addEventListener("error", () => {
      appendText(row, "p", "", say("Playback failed. Open in a new tab.","无法播放此录像，请尝试在新窗口打开。"));
    }, { once: true });
    row.append(player);
    const source = task.benchmark === "libero" ? say("State reconstruction","记录状态重建") : say("Simulator replay","模拟器动作重放");
    appendText(row, "span", "", window.EX1_AGENT?.tasks?.[task.bm_id] ? item.label : item.label + " · " + source);
    if (item.pair_id === "BM-332-5") {
      appendText(row, "p", "task-dialog__notice", say("Failure at step 479 in the recording and step 467 in replay.","原记录在第 479 步失败，重放在第 467 步提前判定失败。"));
    }
    const link = appendText(row, "a", "", say("Open in new tab","新窗口打开"));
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
  appendText(technical, "summary", "", say("Technical details","技术信息"));
  appendText(technical, "pre", "", JSON.stringify({
    original_instruction: task.original,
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
  if (tasksByUid.has(uid)) {
    const task=tasksByUid.get(uid);
    switchPane(task.benchmark==="scenegen"?"archive":"native");
    openTaskDialog(task, null, { updateHash: false });
  }
}
window.addEventListener("hashchange", openTaskFromHash);

function renderTaskGroups() {
  if (!taskGroupsRoot) return;

  benchmarkData.forEach((group) => {
    const suites = new Map();

    group.tasks.forEach((task) => {
      const suite = task.catalog_group || task.suite || group.benchmark;
      if (!suites.has(suite)) suites.set(suite, []);
      const original=task.instruction;
      const rawName=task.display_name||task.name.replaceAll("_"," ");
      const generated = group.benchmark === "scenegen";
      const targetName = zh
        ? (generated ? rawName : (taskCopy[original] || taskCopy[rawName] || rawName))
        : (/[一-龥]/.test(rawName) ? (siteCopy[rawName] || taskCopy[rawName]) : rawName);
      const media=(window.EX1_AGENT?.tasks?.[task.bm_id]?.media||task.media).map(item=>({
        ...item,label: zh ? item.label : item.label.replace(/第 (\d+) 次/,"Trial $1").replace("实例","seed")
          .replace("未完成","incomplete").replace("成功","success").replace("失败","failure")
          .replace("Astra 原生程序 · 代表执行录像（关节状态重建）","Astra · joint state reconstruction")
      }));
      const shown={...task, original, media, benchmark:group.benchmark, display_name:zh && task.bm_id==="BM-145" ? "移开扑克牌" : targetName || rawName,
        instruction:zh && task.bm_id==="BM-145" ? "用机械臂拿起扑克牌，向远离桌面的方向移动。若牌在外侧，则继续向外移动。" : instructionText(original)};
      tasksByUid.set(task.task_uid,shown);
      suites.get(suite).push(shown);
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
        zh ? (tasks[0].catalog_group_label || tasks[0].suite_label || suite) :
        (siteCopy[tasks[0].catalog_group_label?.replace(/类$/,"")]||suite.replaceAll("_"," "));

      const label = document.createElement("small");
      label.textContent = `${group.benchmark==="scenegen"?say("Generated archive","历史生成集"):group.label} · ${tasks[0].bm_id}–${tasks[tasks.length - 1].bm_id}`;
      title.append(label);

      const count = document.createElement("span");
      count.className = "task-group__count";
      count.textContent = `${tasks.length} ${say("tasks","个任务")}`;

      summary.append(title, count);

      const grid = document.createElement("div");
      grid.className = "task-grid";

      tasks.forEach((task) => {
        
        const card = createTaskCard(task, group.dataDir);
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
    node.textContent = String(nativeCount + library.length);
  });
  document.querySelectorAll("[data-catalog-groups]").forEach((node) => {
    node.textContent = String(benchmarkData.length-1);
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
  counts.all = nativeCount;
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
      (card.dataset.benchmark === "scenegen") === archiveMode &&
      (activeBenchmark === "all" || card.dataset.benchmark === activeBenchmark);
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
    taskStatus.textContent = `${visible} / ${archiveMode?archiveCount:nativeCount} ${say("tasks","个任务")}`;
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
runSummaryRoot?.remove();
renderTaskGroups();
switchPane(langURL.searchParams.get("pane"));
openTaskFromHash();

function renderEx1AgentSummary(summary) {
  const node = document.querySelector('[data-ex1-agent-summary]');
  if (!node || !summary) return;
  const rate = summary.completed ? (100 * summary.success / summary.completed).toFixed(2) + '%' : '—';
  const episodes = summary.episode_counts;
  node.textContent = say(
    `${episodes.success} / ${summary.completed_episodes.toLocaleString("en")} successful trials · ${episodes.failure} failed · ${episodes.incomplete} incomplete. Solved ${summary.success}/${summary.completed} tasks (${rate}).`,
    `共执行 ${summary.completed_episodes} 次，成功 ${episodes.success} 次，失败 ${episodes.failure} 次，未完成 ${episodes.incomplete} 次。解决任务 ${summary.success}/${summary.completed}（${rate}）。`);
}
renderEx1AgentSummary(window.EX1_AGENT?.summary);
