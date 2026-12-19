// The English HTML remains readable before scripts load. A shareable URL overrides the saved language.
const langURL = new URL(location.href);
let preferred = "en";
try { preferred = localStorage.getItem("edgf-language") || "en"; } catch {}
const zh = (langURL.searchParams.get("lang") || preferred) === "zh";
const say = (english, chinese) => zh ? chinese : english;
const reverseCopy = new Map(Object.entries(siteCopy).map(([c,e]) => [e,c]));
const languageButton = document.getElementById("language");
document.documentElement.lang = say("en","zh-CN");
if (zh) {
  const walk = document.createTreeWalker(document, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const node = walk.currentNode;
    const key = node.data.trim();
    if (reverseCopy.has(key)) node.data = node.data.replace(key, reverseCopy.get(key));
  }
  for (const el of document.querySelectorAll("[alt],[aria-label],[placeholder],meta[content]")) {
    for (const attr of ["alt","aria-label","placeholder","content"]) {
      const key = el.getAttribute(attr);
      if (reverseCopy.has(key)) el.setAttribute(attr, reverseCopy.get(key));
    }
  }
  languageButton.textContent = "English";
  languageButton.lang = "en";
}
languageButton.onclick = () => {
  const target = say("zh","en");
  try { localStorage.setItem("edgf-language",target); } catch {}
  const next = new URL(location.href);
  next.searchParams.set("lang",target);
  const pane = document.querySelector("[data-pane][aria-pressed=true]")?.dataset.pane;
  if (pane && !/^#(scene|task)=/.test(next.hash)) next.searchParams.set("pane",pane);
  location.assign(next);
};
function instructionText(original) {
  const raw = original.replace(/^\[.*?\] /,"");
  const [body,rule] = raw.split("；");
  const [goal,context] = body.split(" Consider only");
  if (zh) {
    const text = taskCopy[goal] && !/[一-龥]/.test(goal) ? taskCopy[goal] : goal;
    return text + (rule ? "；"+rule : "") + (context ? "仅考虑桌面上的四个测试物体，忽略背景陈设。提交包含 kind 和 value 的报告，物体从左到右标记为 item_a、item_b、item_c、item_d。" : "");
  }
  if (!rule) return /[一-龥]/.test(raw) ? taskCopy[raw] || raw : raw;
  const [constraint,yaw] = rule.split(" 目标偏航角 ");
  return (siteCopy[body]||body).replace(/\.$/,"") + ". " + (siteCopy[constraint]||constraint) +
    (yaw ? " Target yaw "+parseFloat(yaw)+" rad." : "");
}
for (const link of document.querySelectorAll('a[href^="native-rollouts.html"],a[href^="index.html"]')) {
  const url=new URL(link.href);
  url.searchParams.set("lang",say("en","zh"));
  link.href=url.href;
}
if (zh) {
  for (const link of document.querySelectorAll('a[href="edgf/figure3.pdf"]')) link.href="edgf/figure3-zh.pdf";
  const chart=document.querySelector('.fig img');
  if(chart) chart.src="edgf/figure3-zh.png";
}

function languageControl() {
  const button = languageButton.cloneNode(true);
  button.removeAttribute("id");
  button.className = "locale-toggle";
  button.onclick = languageButton.onclick;
  return button;
}
document.getElementById("close")?.before(languageControl());
