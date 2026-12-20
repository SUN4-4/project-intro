(() => {
  const byId = (id) => document.getElementById(id);
  if (zh) {
    document
      .querySelectorAll("[data-zh]")
      .forEach((el) => (el.textContent = el.dataset.zh));
    byId("stages").options[0].text = "全部阶段数";
    for (const [id, label] of Object.entries({
      prev: "上一个场景",
      next: "下一个场景",
      round: "检查点",
      stages: "阶段数",
    }))
      byId(id).setAttribute("aria-label", label);
  }
  const slides = ["0789", "0365", "0212", "1289", "0514", "0464"];
  let index = 0;
  function show(i) {
    index = (i + slides.length) % slides.length;
    const id = slides[index];
    const row = library.find((s) => s.id === id);
    byId("vista").src = "edgf/images/" + id + ".webp";
    byId("place").textContent = say(siteCopy[row.environment], row.environment);
    byId("scene-id").textContent =
      say("SCENE ", "场景 ") +
      id +
      say("  /  SHOWCASE RENDER", "  /  展示渲染");
    byId("showcase").href = "#scene=" + id;
    byId("which").value = String(index + 1).padStart(2, "0");
    document.querySelector(".track div").style.width =
      ((index + 1) * 100) / slides.length + "%";
  }
  show(0);
  byId("prev").onclick = () => show(index - 1);
  byId("next").onclick = () => show(index + 1);
  const tabs = [...document.querySelectorAll("[data-study]")];
  function study(key) {
    for (const tab of tabs) {
      const active = tab.dataset.study === key;
      tab.setAttribute("aria-pressed", active);
      byId(tab.dataset.study).hidden = !active;
    }
  }
  for (const tab of tabs) tab.onclick = () => study(tab.dataset.study);
  function routeStudy() {
    const key = location.hash.slice(1);
    if (["ex1", "ex1-agent", "history", "quality", "rsi"].includes(key)) {
      study(key.startsWith("ex1") ? "history" : key);
      byId("audit").scrollIntoView();
    }
  }
  window.addEventListener("hashchange", routeStudy);
  routeStudy();
  const curve = window.edgfCurve;
  function plot() {
    const i = Number(byId("round").value);
    const r = curve[i];
    const x = (n) => 52 + n * 47;
    const y = (v) => 208 - (v - 30) * 9;
    const line = (arm, c) =>
      '<polyline fill="none" stroke="' +
      c +
      '" stroke-width="3.5" points="' +
      curve.map((d, j) => x(j) + "," + y(d[arm])).join(" ") +
      '"/>' +
      curve
        .map(
          (d, j) =>
            '<circle cx="' +
            x(j) +
            '" cy="' +
            y(d[arm]) +
            '" r="' +
            (i === j ? 6 : 3.4) +
            '" stroke="white" fill="' +
            c +
            '"/>',
        )
        .join("");
    byId("chart").innerHTML =
      '<svg viewBox="0 0 550 248" role="img" aria-label="' +
      say("First-attempt success by round", "各回合首试成功率") +
      '">' +
      [30, 35, 40, 45, 50]
        .map(
          (v) =>
            '<path d="M52 ' +
            y(v) +
            'h470" stroke="#dae3e6"/><text x="4" y="' +
            (y(v) + 5) +
            '">' +
            v +
            "%</text>",
        )
        .join("") +
      curve
        .map(
          (d, j) =>
            '<text text-anchor="middle" x="' +
            x(j) +
            '" y="235">' +
            d.episodes +
            "</text>",
        )
        .join("") +
      '<path stroke="#8496a3" stroke-dasharray="4 4" d="M' +
      x(i) +
      ' 22v186"/>' +
      line("control", "#536489") +
      line("rsi", "#008377") +
      "</svg>";
    byId("readout").innerHTML =
      say("Round ", "回合 ") +
      r.episodes +
      "　<b>" +
      say("Control ", "对照 ") +
      Number(r.control).toFixed(2) +
      "%</b>　<b>" +
      say("RSI ", "闭环 ") +
      Number(r.rsi).toFixed(2) +
      "%</b>";
  }
  byId("round").oninput = plot;
  plot();
  const view = JSON.parse(sessionStorage.getItem("edgf-view") || "null");
  if (view) {
    sessionStorage.removeItem("edgf-view");
    if (view.slide) show(Number(view.slide) - 1);
    if (view.study) study(view.study);
    if (view.round) {
      byId("round").value = view.round;
      plot();
    }
    if (view.pane) switchPane(view.pane);
    ["batch", "setting", "family", "status", "stages"].forEach(
      (id, i) => (byId(id).selectedIndex = view.filters[i] || 0),
    );
    byId("search").value = view.search || "";
    byId("search").oninput();
    window.addEventListener("load", () =>
      window.scrollTo({ top: view.scroll, behavior: "instant" }),
    );
  }
})();
