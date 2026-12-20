(() => {
  const $ = (id) => document.getElementById(id);
  const scenes = library.map((r) => ({
    ...r,
    stages: String(r.steps.length),
    batch: Number(r.id) >= 840 ? "extension" : "original",
    environment: zh ? r.environment : siteCopy[r.environment],
    family: zh ? r.family : siteCopy[r.family],
    status: zh ? r.status : siteCopy[r.status],
    instruction: instructionText(r.instruction),
    steps: r.steps.map((k) =>
      zh
        ? {
            position: "位置",
            joint: "关节",
            pose: "位姿",
            report: "报告",
            view_change: "视角调整",
          }[k]
        : k.replaceAll("_", " "),
    ),
  }));
  const keys = ["setting", "family", "status", "stages"];
  const groups = new Map();
  for (const r of scenes) {
    if (!groups.has(r.setting)) groups.set(r.setting, []);
    groups.get(r.setting).push(r);
  }
  const sorted = [...groups.values()].sort((a, b) => b.length - a.length);
  const order = Array.from(
    { length: Math.max(...sorted.map((g) => g.length)) },
    (_, i) => sorted.map((g) => g[i]).filter(Boolean),
  ).flat();
  for (const key of keys) {
    for (const val of new Set(order.map((r) => r[key])))
      $(key).add(
        new Option(
          key === "setting" ? groups.get(val)[0].environment : val,
          val,
        ),
      );
    $(key).onchange = () => render(true);
  }
  keys.push("batch");
  $("batch").onchange = () => render(true);
  let limit = 6;
  function details(r) {
    if (!r) return;
    $("detail").dataset.scene = r.id;
    history.replaceState(null, "", "#scene=" + r.id);
    $("name").textContent = r.environment + "　#" + r.id;
    $("instruction").textContent = r.instruction;
    $("label").textContent =
      r.family + "　/　" + r.status + "　/　" + r.steps.join(" → ");
    $("photo").src = "edgf/images/" + r.id + ".webp";
    $("photo").alt = r.environment;
    window.dispatchEvent(new CustomEvent("scene-open", { detail: r.id }));
    $("detail").showModal();
  }
  function render(reset) {
    if (reset) limit = 6;
    const search = $("search").value.trim().toLowerCase();
    const rows = order.filter(
      (r) =>
        keys.every((k) => !$(k).value || r[k] === $(k).value) &&
        [r.id, r.environment, r.family, r.task, r.setting, r.instruction]
          .join(" ")
          .toLowerCase()
          .includes(search),
    );
    $("cards").replaceChildren();
    for (const r of rows.slice(0, limit)) {
      const node = document.createElement("article");
      node.innerHTML =
        '<button><img loading="lazy" src="edgf/images/' +
        r.id +
        '.webp" alt="' +
        r.environment +
        '"><div><small>#' +
        r.id +
        "　" +
        r.family +
        "　·　" +
        r.status +
        "</small><b>" +
        r.environment +
        "</b><p></p></div></button>";
      node.querySelector("p").textContent = r.instruction.replace(
        /^\[.*?\] /,
        "",
      );
      node.firstChild.onclick = () => details(r);
      $("cards").append(node);
    }
    $("count").textContent = rows.length + say(" scenes", " 个场景");
    $("more").hidden = limit >= rows.length;
  }
  $("close").onclick = () => $("detail").close();
  $("clear").onclick = () => {
    for (const k of [...keys, "search"]) $(k).value = "";
    render(true);
  };
  $("more").onclick = () => {
    limit += 24;
    render(false);
  };
  $("search").oninput = () => render(true);
  render(true);
  for (const [id, label] of [
    ["new", say("Initial · 500", "原生成 500")],
    ["retained", say("Retained · 30", "精选 30")],
    ["full", say("Original · 530", "原批次 530")],
  ]) {
    const [a, q] = results.filter((x) => x.cohort === id);
    $("metrics").insertAdjacentHTML(
      "beforeend",
      "<tr><td>" +
        label +
        "</td><td>" +
        a.solve_pass +
        "/" +
        a.N +
        " (" +
        a.solve_pct +
        "%)</td><td>" +
        a.replay_pass +
        "/" +
        a.replay_n +
        "</td><td>" +
        q.solve_pass +
        "/" +
        q.N +
        "</td></tr>",
    );
  }

  $("metrics").insertAdjacentHTML(
    "beforeend",
    "<tr><td>" +
      say("Extension · 500", "扩展批次 · 500") +
      "</td><td>127/500 (25.40%)</td><td>127/127</td><td>—</td></tr>",
  );
  function route() {
    if (location.hash.startsWith("#scene=")) {
      switchPane("gallery");
      details(scenes.find((r) => r.id === location.hash.slice(7)));
    } else if ($("detail").open) $("detail").close();
  }
  $("detail").onclose = () => {
    if (
      !$("detail").open &&
      location.hash === "#scene=" + $("detail").dataset.scene
    )
      history.replaceState(null, "", "#benchmarks");
  };
  window.addEventListener("hashchange", route);
  if (location.hash === "#movies") location.replace("#benchmarks");
  route();
})();
