const $=s=>document.querySelector(s),app=$('#app');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const lb=b=>'<table class="lb">'+b.map((p,i)=>`<tr><td>${i+1}</td><td>${esc(p.name)}</td><td>${p.score}</td></tr>`).join('')+'</table>';
let endAt=0,dur=20;
function startTimer(d){dur=d;endAt=Date.now()+d*1000}
setInterval(()=>{const l=Math.max(0,endAt-Date.now()),t=$('#tm'),b=$('#bar');
  if(t)t.textContent=Math.ceil(l/1000)+' วิ';if(b)b.style.width=l/(dur*1000)*100+'%'},200);
const SH='▲◆●■';
