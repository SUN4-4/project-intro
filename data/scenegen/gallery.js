const grid=document.querySelector('#grid'), filter=document.querySelector('#category'), search=document.querySelector('#search'), count=document.querySelector('#count');
let tasks=[];
function draw(){
 const q=search.value.trim().toLowerCase();
 const selected=tasks.filter(t=>(!filter.value||t.capability===filter.value)&&(!q||[t.bm_id,t.display_name,t.instruction,t.dimension].join(' ').toLowerCase().includes(q)));
 count.textContent=`${selected.length} / ${tasks.length}`;
 grid.replaceChildren(...selected.map(t=>{
  const card=document.createElement('article'),image=document.createElement('img'),title=document.createElement('h2'),text=document.createElement('p'),status=document.createElement('small');
  image.src=t.overview.src;image.alt=t.display_name;image.loading='lazy';
  title.textContent=`${t.bm_id} · ${t.display_name}`;
  text.textContent=t.instruction;
  status.textContent=`${t.capability_label||'抓取与放置类'} · ${t.dimension} · 场景验收通过；策略执行结果请查看 BM 主目录`;
  card.append(image,title,text,status);return card;
 }));
}
fetch('tasks.json').then(r=>{if(!r.ok)throw Error('读取目录失败');return r.json()}).then(c=>{
 tasks=c.tasks;
 const categories=new Map(tasks.map(t=>[t.capability||'grasp_place',t.capability_label||'抓取与放置类']));
 for(const [id,label] of categories){const option=document.createElement('option');option.value=id;option.textContent=label;filter.append(option)}
 draw();
}).catch(e=>{count.textContent=e.message});
filter.onchange=draw;search.oninput=draw;
