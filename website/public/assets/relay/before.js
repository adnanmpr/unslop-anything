const $=id=>document.getElementById(id);
let current='All';
function route(j){return '<svg viewBox="0 0 400 130" aria-label="Route sketch"><path d="M20 110 L80 50 H180 L215 90 H315 L380 20" stroke="#a04bf8" stroke-width="7" fill="none"/><circle cx="315" cy="90" r="10" fill="#ff41ca"/><text x="12" y="42">Depot</text><text x="290" y="15">'+j.area+'</text></svg>'}
function contact(j){return '<a class="action" href="#call" data-call="' + j.id + '">Call '+j.driver+'</a>'}
function render(){
 const matches=jobs.filter(j=>(current==='All'||j.status===current)&&[j.id,j.name,j.area,j.driver].join(' ').toLowerCase().includes($('query').value.trim().toLowerCase()));
 $('rows').innerHTML=matches.map(j=>`<article><b>#${j.id}</b><div>${j.name}<small>${j.area}</small></div><span>${j.driver}</span><span>${j.due}</span><em>${j.status}</em><button class="action" data-job="${j.id}">View details ✨</button></article>`).join('')||'<p>No shipments found.</p>';
}
let trigger
function detail(j, button){
 trigger=button
 $('info').innerHTML=`<button id="back">← Back</button><section><h1>📦 Shipment #${j.id}</h1><p>${j.name} • ${j.area}</p><p>${j.status} • Due ${j.due} • ETA ${j.eta}</p>${route(j)}<p>👤 ${j.driver} • ${j.phone}</p>${contact(j)}</section>`;
 $('board').hidden=true;$('info').hidden=false;scrollTo(0,0);$('back').focus();
}
function home(){ $('board').hidden=false;$('info').hidden=true;scrollTo(0,0) }
document.addEventListener('click',e=>{
 const b=e.target.closest('button'); if(!b)return;
 if(b.dataset.job)detail(jobs.find(j=>j.id==b.dataset.job), b);
 if(b.id==='dash'||b.id==='back'){home();if(b.id==='back')trigger?.focus()}
 if(b.id==='go'||b.id==='loads'){home();$('queue').scrollIntoView();$('query').focus()}
 if(b.dataset.filter){current=b.dataset.filter;document.querySelectorAll('[data-filter]').forEach(el=>el.setAttribute('aria-pressed',el===b));render()}
});
$('query').oninput=render;
document.querySelector('.stats').innerHTML=['Total shipments','Delivered','On time','Late'].map((label,i)=>`<div class="stat" style="--accent:${['#864bf5','#16b88c','#3895fd','#f9418c'][i]}"><i>${['📦','✅','🚛','⏰'][i]}</i><strong>${i?jobs.filter(j=>j.status===label).length:jobs.length}</strong>${label}</div>`).join('');
document.querySelector('.bars').innerHTML = [8,9,10,11,12].map(hour => {
  const stops = jobs.filter(job => parseInt(job.due) === hour).length
  return `<span role="img" aria-label="${hour}:00, ${stops} stops" style="height:${stops * 40}%">${hour}h</span>`
}).join('')
render()
