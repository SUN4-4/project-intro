// Geometry comes exclusively from the recorded MuJoCo rollout, in millimetres.
(() => {
  const dialog = document.getElementById("detail");
  const trace = document.getElementById("trace");
  let generation = 0,
    animation = 0;
  const stop = () => {
    generation++;
    cancelAnimationFrame(animation);
  };
  dialog.addEventListener("close", () => {
    if (!dialog.open) stop();
  });
  function element(parent, tag, text, cls) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    parent.append(node);
    return node;
  }
  function player(row) {
    const frames = row.frames;
    const title = element(trace, "div", undefined, "plot-heading");
    element(title, "b", say("3D arm trajectory", "机械臂三维轨迹"));
    const home = element(title, "button", say("Reset view", "复位视角"));
    const canvas = element(trace, "canvas");
    canvas.width = 1080;
    canvas.height = 704;
    canvas.tabIndex = 0;
    canvas.setAttribute(
      "aria-label",
      say(
        "3D path. Arrow keys rotate, plus and minus zoom, Home resets.",
        "三维轨迹。方向键旋转，加减键缩放，Home 键复位。",
      ),
    );
    const hint = element(trace, "div", undefined, "orbit-hint");
    element(
      hint,
      "span",
      say(
        "Drag to rotate · Scroll or pinch to zoom",
        "拖动旋转 · 滚轮或双指缩放",
      ),
    );
    const unit = element(hint, "span");
    const ctx = canvas.getContext("2d");
    const bar = element(trace, "div", undefined, "playbar");
    const play = element(bar, "button", say("Play", "播放"));
    const slider = element(bar, "input");
    slider.type = "range";
    slider.min = 0;
    slider.max = frames.length - 1;
    slider.value = slider.max;
    slider.setAttribute("aria-label", say("Trajectory step", "轨迹步数"));
    const out = element(bar, "output");
    const legend = element(trace, "div", undefined, "key");
    element(legend, "span", say("Arm", "机械臂"));
    element(legend, "span", say("End effector", "末端路径"));
    const xyz = element(legend, "code");
    const color = row.success ? "#04786d" : "#ba5022";
    const poses = frames.map((f) =>
      [1, 4, 7, 10].map((k) => f.slice(k, k + 3)),
    );
    const all = poses.flat();
    const dims = [0, 1, 2];
    const bounds = dims.map((k) => {
      const values = all.map((p) => p[k]);
      return [Math.min(...values), Math.max(...values)];
    });
    const range = Math.max(...bounds.map(([a, b]) => b - a), 100);
    const grid =
      [20, 50, 100, 200, 500, 1000].find((s) => s >= range / 8) || 2000;
    const lo = bounds.map(([a]) => grid * Math.floor((a - 15) / grid));
    const hi = bounds.map(([, b], k) =>
      Math.max(lo[k] + 2 * grid, grid * Math.ceil((b + 15) / grid)),
    );
    const center = lo.map((v, k) => (v + hi[k]) / 2);
    const corners = Array.from({ length: 8 }, (_, i) =>
      dims.map((k) => (i & (1 << k) ? hi[k] : lo[k])),
    );
    let yaw, pitch, zoom, scale, points;
    let project;
    function reset() {
      yaw = -2.58;
      pitch = 0.56;
      zoom = 1;
      updateCamera();
    }
    function updateCamera() {
      const ca = Math.cos(yaw),
        sa = Math.sin(yaw),
        ce = Math.cos(pitch),
        se = Math.sin(pitch);
      function rotate(p) {
        const [x, y, z] = p.map((n, k) => n - center[k]);
        return [ca * x + sa * y, se * (sa * x - ca * y) - ce * z];
      }
      // Keep the floor, axes and full motion in frame without following the moving arm.
      const projected = [...corners.slice(0, 5), ...all].map(rotate);
      const limits = [0, 1].map((k) => {
        const coords = projected.map((p) => p[k]);
        return [Math.min(...coords), Math.max(...coords)];
      });
      const mid = limits.map(([a, b]) => (a + b) / 2);
      scale =
        zoom *
        Math.min(
          ...limits.map(([a, b], k) => (k ? 570 : 940) / Math.max(1, b - a)),
        );
      project = (p) => {
        const [x, y] = rotate(p);
        return [540 + scale * (x - mid[0]), 352 + scale * (y - mid[1])];
      };
      points = poses.map((pose) => pose.map(project));
      draw();
    }
    function axes() {
      const line = (a, b, c, w) => stroke([project(a), project(b)], c, w);
      const ground = (p) => [p[0], p[1], lo[2]];
      const base = [...lo];
      ctx.beginPath();
      for (const j of [0, 1, 3, 2]) ctx.lineTo(...project(corners[j]));
      ctx.closePath();
      ctx.fillStyle = "#e1edf1";
      ctx.fill();
      for (const k of [0, 1]) {
        for (let v = lo[k]; v <= hi[k]; v += grid) {
          const a = [...base],
            b = [...base];
          a[k] = b[k] = v;
          b[1 - k] = hi[1 - k];
          line(a, b, "#aec6d0", 2);
        }
      }
      for (let v = lo[2]; v <= hi[2]; v += grid) {
        const a = project([lo[0], lo[1], v]);
        stroke(
          [
            [a[0] - 7, a[1]],
            [a[0] + 7, a[1]],
          ],
          "#7597ac",
          2,
        );
      }
      const origin = project(base);
      ctx.font = "bold 31px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const k of dims) {
        const c = ["#c44c40", "#168357", "#2769cb"][k];
        const end = project(corners[1 << k]);
        const angle = Math.atan2(end[1] - origin[1], end[0] - origin[0]);
        const offset = (length, width = 0) => [
          end[0] + length * Math.cos(angle) - width * Math.sin(angle),
          end[1] + length * Math.sin(angle) + width * Math.cos(angle),
        ];
        stroke([origin, offset(14)], c, 4);
        stroke([offset(-1, 7), offset(14), offset(-1, -7)], c, 4);
        ctx.fillStyle = c;
        ctx.fillText("XYZ"[k], ...offset(40));
      }
      const tip = poses[Number(slider.value)][3];
      ctx.setLineDash([8, 8]);
      line(tip, ground(tip), color, 3);
      ctx.setLineDash([]);
      dot(project(ground(tip)), color, 6);
    }
    function stroke(list, c, width) {
      ctx.strokeStyle = c;
      ctx.lineWidth = width;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      list.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }
    function dot([x, y], c, r) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fillStyle = c;
      ctx.fill();
    }
    function draw() {
      const i = Number(slider.value),
        f = frames[i],
        arm = points[i];
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      axes();
      const path = points.map((p) => p[3]);
      stroke(path, "#b3c7cc", 5);
      stroke(path.slice(0, i + 1), color, 7);
      stroke(arm, "#263f55", 13);
      for (const pt of arm) {
        dot(pt, "#263f55", 16);
        dot(pt, "#fff", 8);
      }
      dot(arm[3], color, 20);
      dot(arm[3], "white", 8);
      xyz.textContent = "XYZ (" + f.slice(-3).join(", ") + ") mm";
      out.textContent = f[0] + " / " + row.steps;
    }
    function pause() {
      cancelAnimationFrame(animation);
      animation = 0;
      play.textContent = say("Play", "播放");
    }
    slider.oninput = () => {
      pause();
      draw();
    };
    const pointers = new Map();
    function magnify(factor) {
      zoom = Math.min(4, Math.max(0.55, zoom * factor));
      updateCamera();
    }
    canvas.onpointerdown = (e) => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
    };
    canvas.onlostpointercapture = (e) => pointers.delete(e.pointerId);
    canvas.onpointermove = (e) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const next = [e.clientX, e.clientY];
      pointers.set(e.pointerId, next);
      if (pointers.size === 2) {
        const other = [...pointers.values()].find((p) => p !== next);
        const distance = (p) =>
          Math.max(1, Math.hypot(p[0] - other[0], p[1] - other[1]));
        magnify(distance(next) / distance(prev));
      } else if (pointers.size === 1) {
        yaw += (next[0] - prev[0]) * 0.01;
        pitch = Math.min(
          1.36,
          Math.max(0.12, pitch + (next[1] - prev[1]) * 0.009),
        );
        updateCamera();
      }
    };
    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        magnify(Math.exp(-e.deltaY * 0.0015));
      },
      { passive: false },
    );
    canvas.onkeydown = (e) => {
      if (
        ![
          "ArrowLeft",
          "ArrowRight",
          "ArrowUp",
          "ArrowDown",
          "+",
          "=",
          "-",
          "Home",
        ].includes(e.key)
      )
        return;
      e.preventDefault();
      if (e.key === "Home") return reset();
      if (["+", "=", "-"].includes(e.key))
        return magnify(e.key === "-" ? 0.85 : 1.15);
      yaw += e.key === "ArrowRight" ? 0.12 : e.key === "ArrowLeft" ? -0.12 : 0;
      pitch = Math.max(
        0.12,
        Math.min(
          1.36,
          pitch +
            (e.key === "ArrowUp" ? 0.09 : e.key === "ArrowDown" ? -0.09 : 0),
        ),
      );
      updateCamera();
    };
    home.onclick = reset;
    canvas.ondblclick = reset;

    play.onclick = () => {
      if (animation) {
        pause();
        return;
      }
      if (slider.value === slider.max) slider.value = 0;
      const start =
        performance.now() - (Number(slider.value) / Number(slider.max)) * 6500;
      play.textContent = say("Pause", "暂停");
      function tick(time) {
        slider.value = Math.round(
          (Math.max(0, time - start) / 6500) * Number(slider.max),
        );
        draw();
        if (slider.value === slider.max) pause();
        else animation = requestAnimationFrame(tick);
      }
      animation = requestAnimationFrame(tick);
    };
    unit.textContent = say("Grid: ", "每格 ") + grid + " mm";
    reset();
  }
  async function load(id) {
    stop();
    const current = generation;
    trace.textContent = say("Loading recorded outcome…", "加载执行记录…");
    try {
      const base = "edgf/paths/" + id;
      const response = await fetch(base + ".json");
      if (!response.ok) throw Error(response.status);
      const row = await response.json();
      if (current !== generation) return;
      if (row.id !== id || !row.frames?.length) throw Error(id);
      trace.replaceChildren();
      const header = element(trace, "div", undefined, "outcome");
      element(
        header,
        "strong",
        row.query
          ? say("Report passed", "状态问答通过")
          : row.success
            ? say("Success", "执行成功")
            : say("Failed", "执行失败"),
        row.success ? "win" : "loss",
      );
      element(header, "span", row.steps + say(" recorded steps", " 个执行步"));
      if (row.report) {
        for (const r of row.report) {
          const value = Array.isArray(r.value)
            ? r.value.map((v) => Number(v.toFixed(4))).join(", ")
            : String(r.value);
          element(
            trace,
            "div",
            say("Submitted answer", "提交答案") +
              " · " +
              (zh
                ? { cone: "圆锥体", open: "打开", closed: "关闭" }[value] ||
                  value
                : value),
            "answer",
          );
        }
      }
      if (!row.query || row.steps > 31) player(row);
      element(
        trace,
        "p",
        row.query
          ? say(
              "Scored against simulator state. This is a report, not a physical task success.",
              "依据仿真状态核验，仅计入问答结果，不计为动作成功。",
            )
          : say(
              "Sampled from replay of the recorded actions. Playback time is normalized.",
              "由原始动作回放采样，播放时长已归一化。",
            ),
        "note",
      );
      const files = element(trace, "div", undefined, "trace-download");
      for (const [ext, label] of [
        ["npz", say("Raw actions", "原始动作")],
        ["json", say("Record", "执行记录")],
      ]) {
        const link = element(
          files,
          "a",
          label + " · " + ext.toUpperCase() + " ↓",
        );
        link.href = base + "." + ext;
        link.download = id + "." + ext;
      }
    } catch (e) {
      if (current === generation)
        trace.textContent = say(
          "Record unavailable. Please reopen this task.",
          "执行记录暂时无法读取，请重新打开任务。",
        );
    }
  }
  window.addEventListener("scene-open", (e) => load(e.detail));
  if (dialog.open && /^#scene=\d{4}$/.test(location.hash))
    load(location.hash.slice(7));
})();
