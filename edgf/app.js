const $=id=>document.getElementById(id);
const keys=['setting','family','status'];
const groups=new Map();
for (const r of library) {
 if(!groups.has(r.setting))groups.set(r.setting,[]);
 groups.get(r.setting).push(r);
}
const sorted=[...groups.values()].sort((a,b)=>b.length-a.length);
const order=Array.from({length:Math.max(...sorted.map(g=>g.length))},(_,i)=>sorted.map(g=>g[i]).filter(Boolean)).flat();
for(const key of keys){
 for(const val of new Set(order.map(r=>r[key])))$(key).add(new Option(key==='setting'?groups.get(val)[0].environment:val,val));
 $(key).onchange=()=>render(true);
}
let limit=18;
function details(r){
 $('name').textContent=r.environment+'　#'+r.id;
 $('instruction').textContent=r.instruction;
 $('label').textContent=r.family+'　/　'+r.status+'　/　'+r.steps.join(' → ');
 $('modes').replaceChildren();
 for(const [name,tag] of [['高清展示',''],['仿真全景','-sim'],['机器人视角','-task']]){
  const b=document.createElement('button'); b.textContent=name;
  b.onclick=()=>{for(const other of $('modes').children)other.classList.toggle('active',other===b);$('photo').src='images/'+r.id+tag+'.webp'};
  $('modes').append(b);
 }
 $('modes').firstChild.click();$('detail').showModal()
}
function render(reset){
 if(reset)limit=18;
 const search=$('search').value.trim().toLowerCase();
 const rows=order.filter(r=>keys.every(k=>!$(k).value||r[k]===$(k).value)&&[r.id,r.environment,r.family,r.task,r.setting,r.instruction].join(' ').toLowerCase().includes(search));
 $('cards').replaceChildren();
 for(const r of rows.slice(0,limit)){
  const node=document.createElement('article');
  node.innerHTML='<button><img loading="lazy" src="images/'+r.id+'.webp" alt="'+r.environment+'"><div><small>#'+r.id+'　'+r.family+'　·　'+r.status+'</small><b>'+r.environment+'</b><p></p></div></button>';
  node.querySelector('p').textContent=r.instruction.replace(/^\[.*?\] /,'');
  node.firstChild.onclick=()=>details(r);$('cards').append(node);
 }
 $('count').textContent=rows.length+' 个场景';$('more').hidden=limit>=rows.length
}
$('close').onclick=()=>$('detail').close();
$('clear').onclick=()=>{for(const k of [...keys,'search'])$(k).value='';render(true)};
$('more').onclick=()=>{limit+=24;render(false)};
$('search').oninput=()=>render(true);render(true);
for (const r of library.filter(r=>r.clip)){
 const el=document.createElement('article');
 el.innerHTML='<video controls playsinline preload="none" poster="images/'+r.id+'-task.webp" src="clips/'+r.id+'.mp4"></video><div>#'+r.id+'　'+r.environment+'　·　'+r.task+'</div>';
 $('reels').append(el)
}
for(const [id,label] of [['new','新增 500'],['retained','精选 30'],['full','全部 530']]){
 const [a,q]=results.filter(x=>x.cohort===id);
 $('metrics').insertAdjacentHTML('beforeend','<tr><td>'+label+'</td><td>'+a.solve_pass+'/'+a.N+' ('+a.solve_pct+'%)</td><td>'+a.replay_pass+'/'+a.replay_n+'</td><td>'+q.solve_pass+'/'+q.N+'</td></tr>')
}
