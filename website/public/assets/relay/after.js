const $=id=>document.getElementById(id);
let current='All';

function route(j){
const x=400+(j.id%5)*12;
return `<div class="route"><svg role="img" aria-label="Illustrative route to ${j.area}" viewBox="0 0 620 270" preserveAspectRatio="xMidYMid slice">
<defs><pattern id="grid${j.id}" width="97" height="88" patternUnits="userSpaceOnUse" patternTransform="rotate(-18)"><rect width="97" height="88" fill="#f4f4e9"/><path d="M2 2h38v30H2z M44 2h51v30H44z M2 36h62v28H2z M68 36h27v50H68z M2 68h62v18H2z" fill="#dfdfd2" stroke="#d7d9cd"/></pattern></defs>
<rect width="620" height="270" fill="url(#grid${j.id})"/>
<path d="M0 0H186L76 103 0 74ZM508 178l106 -66v91l-82 35Z M152 252l33 -45 46 36 -34 27h-45Z" fill="#b5d5aa"/>
<path d="M-30 165 C105 149 179 221 279 141 S399 97 470 116 S545 59 660 47" fill="none" stroke="#8cc9d9" stroke-width="43"/>
<g fill="none" stroke="#fffdf5" stroke-width="8"><path d="M0 96L156 42 198 46 245 176 261 280M0 236L153 100 398 14 482 59 526 208 620 201M315 0L350 175 590 248M22 0L210 111 620 4M103 280L320 191 491 184 586 0M555 279L470 232 287 256 122 200"/></g>
<g font-family="Arial" font-size="12" font-weight="bold" fill="#55695c" letter-spacing="2"><text x="64" y="55">SOHO</text><text x="370" y="42">CITY</text><text x="99" y="239">WATERLOO</text></g>
<path d="M154 99L200 82 226 76 251 169 317 192 ${x} 183" fill="none" stroke="#14433d" stroke-linejoin="round" stroke-width="8"/><path d="M154 99L200 82 226 76 251 169 317 192 ${x} 183" fill="none" stroke="#dafa63" stroke-linejoin="round" stroke-width="3"/>
<circle cx="154" cy="99" r="7" fill="white" stroke="#123d38" stroke-width="4"/>
<g transform="translate(247 154) rotate(26)"><circle r="21" fill="#174238" stroke="white" stroke-width="4"/><path d="M-9 -7L12 0-9 7-4 0Z" fill="#e0fc5b"/></g>
<circle cx="${x}" cy="183" r="9" fill="#fc7142" stroke="white" stroke-width="4"/><rect x="${x-65}" y="130" width="130" height="35" rx="6" fill="#122c29"/><text x="${x}" y="153" text-anchor="middle" fill="white" font-size="16" font-family="Arial" font-weight="bold">${j.area}</text></svg><small>Illustrative route</small></div>`
}
function focusJob(j){
return `<div class="focus"><div class="brief"><div class="line"><span class="flag">${j.delay?j.delay+' min late':j.status}</span><span class="ref">#${j.id}</span></div><div><h2>${j.name}</h2><p>${j.status==='Delivered'?'Scheduled for '+j.due:'Due '+j.due+' &nbsp; / &nbsp; ETA '+j.eta}</p></div><div class="driver"><div class="identity"><span class="avatar">${j.driver.split(' ').map(w=>w[0]).join('')}</span><div><b>${j.driver}</b><small>${j.phone}</small></div></div><a class="contact" href="#call" data-call="${j.id}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3h5l2 5-3 2q2 5 7 7l2-3 5 2v5Q4 21 3 3Z"/></svg>Call ${j.driver.split(' ')[0]}</a></div></div>${route(j)}</div>`
}
document.querySelector('.headline h1').textContent=jobs.filter(j=>j.delay).length+' deliveries running late';
document.querySelector('.headline p').textContent='London / '+jobs.length+' stops today, '+jobs.filter(j=>j.status==='Delivered').length+' delivered';
const order=[...jobs].sort((a,b)=>b.delay-a.delay||Number(a.status==='Delivered')-Number(b.status==='Delivered')||a.due.localeCompare(b.due));
$('spot').innerHTML=focusJob(order[0]);
document.querySelector('.filters div').innerHTML=['All','Late','On time','Delivered'].map(t=>`<button data-filter="${t}" aria-pressed="${t==='All'}">${t} ${jobs.filter(j=>t==='All'||j.status===t).length}</button>`).join('');
document.querySelector('.metric').innerHTML=[8,9,10,11,12].map(h=>`<span>${h}:00 &nbsp; ${jobs.filter(j=>parseInt(j.due)===h).length}</span>`).join('');
function render(){
 const matches=order.filter(j=>(current==='All'||j.status===current)&&[j.id,j.name,j.area,j.driver].join(' ').toLowerCase().includes($('query').value.trim().toLowerCase()));
 $('rows').innerHTML=matches.map(j=>`<article><button data-job="${j.id}">${j.name}<small>#${j.id} / ${j.area}</small></button><span class="status ${j.delay?'late':j.status==='Delivered'?'done':''}">${j.delay?j.delay+' min late':j.status}</span><span>${j.driver}</span><span>${j.status==='Delivered'?'Due':'ETA'} ${j.eta}</span><a href="#call" data-call="${j.id}">Call ${j.driver.split(' ')[0]}</a></article>`).join('')||'<div class="empty">No matching shipments. <button id="clear">Clear filters</button></div>';
}
let last;
function detail(j,button){last=button; $('spot').replaceChildren();$('info').innerHTML=`<button id="back">Back to dispatch</button><h1>Shipment #${j.id}</h1>${focusJob(j)}`; $('board').hidden=true;$('info').hidden=false;$('back').focus();scrollTo(0,0)}
function home(){ $('board').hidden=false;$('info').hidden=true;$('info').replaceChildren();$('spot').innerHTML=focusJob(order[0]);scrollTo(0,0) }
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.job)detail(jobs.find(j=>j.id==b.dataset.job),b);
 if(b.id==='dash'||b.id==='back'){home();if(b.id==='back')last?.focus()}
 if(b.id==='go'||b.id==='loads'){home();$('queue').scrollIntoView();$('query').focus()}
 if(b.id==='clear'){$('query').value='';document.querySelector('[data-filter=All]').click();$('query').focus()}
 if(b.dataset.filter){current=b.dataset.filter;document.querySelectorAll('[data-filter]').forEach(el=>el.setAttribute('aria-pressed',el===b));render()}
});
$('query').oninput=render;render();
