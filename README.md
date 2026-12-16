# EDD 展示页（Project Intro）

> 项目里两个网页的固定称呼：**展示页**（本目录，公网 GitHub Pages）与
> **复盘页**（本地 `analysis-site/`，故障详情分析，不上公网）。
> 本目录已归并到 EDD 仓库的 `website/`，由 `website-subagent` 对应的网站工作流维护。
> 预览、测试与归属说明见 [`../docs/WEBSITE.md`](../docs/WEBSITE.md)。

当前目录包含 7 组共 438 项任务。实验一保留 333 项，每项一个录像。新增的 40 个 LIBERO-Plus 布局变体和 65 个 RoboCasa365 原子任务展示重置画面，暂未评测。历史记录保存在 `docs/paper/ex1`。

RoboTwin 结果通过 `scripts/merge_robotwin_results.py` 合并进发布用的
artifact 覆盖层（exec 状态、成功/失败视频、results.json），再随
`scripts/publish-website` 一起发布。

## 发布

公网地址：<https://sun4-4.github.io/project-intro/>

`website/` 是源文件。任何修改 `website/` 的 commit 都会触发
`.githooks/post-commit`，由 `scripts/publish-website` 同步到
`SUN4-4/project-intro` GitHub Pages 镜像，作为阶段性成果自动发布。
新克隆仓库后运行一次：

```bash
./scripts/install-website-publish-hook
```

手动发布：`./scripts/publish-website`。发布日志在
`~/.cache/edd/website-publish.log`。

## BM 任务目录

438 个 BM 任务由 `data/scripts/build_tasks_js.py` 统一生成。
既有任务保留原编号，新任务追加分配，写入
`data/bm/tasks.json`，并同步生成 `assets/tasks.js`。

源码目录只保存任务定义；`build_tasks_js.py` 的源构建不会写入执行状态。执行状态、
尝试次数、失败原因、视频和轨迹位于：

```text
$EDD_ARTIFACT_DIR/website/data/
```

发布会把外部 artifact 临时叠加到源码后再生成完整站点，因此运行 campaign
不会把结果写回这个 checkout。

```bash
python3 data/scripts/build_tasks_js.py
```

## 测试

```bash
node --test tests/*.test.mjs
```

## 内容替换

- 项目标题、页面描述和站点名称：`index.html` 顶部及页头
- 首页主标题和介绍：搜索 `hero__lead`
- BM 任务板块：搜索 `id="benchmarks"`
- 结尾说明：搜索 `id="contact"`

视觉变量集中放在 `assets/styles.css` 顶部。修改 `--accent`、`--lime`、`--blue` 和字体栈，就可以整体调整页面风格。

## 目录

```text
.
├── index.html
├── assets/
│   ├── brand-mark.svg
│   ├── main.js
│   ├── styles.css
│   └── tasks.js
├── data/
│   ├── bm/tasks.json        # 438 个 BM 任务的统一编号目录
│   ├── libero/
│   ├── robotwin/
│   ├── robodojo/            # RoboDojo 42 个标准任务 + 缩略图
│   ├── robosuite/
│   ├── libero-plus/
│   ├── robocasa/
│   ├── scenegen/
│   └── scripts/
├── tests/
│   ├── site.test.mjs
│   └── tasks.test.mjs
└── README.md
```
