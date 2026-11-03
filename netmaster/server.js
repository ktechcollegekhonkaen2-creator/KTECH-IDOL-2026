const http=require('http'),fs=require('fs'),path=require('path'),os=require('os');
const {Server}=require('socket.io'),QRCode=require('qrcode'),Q=require('./questions.js');
const PUB=path.join(__dirname,'public'),PORT=process.env.PORT||3000,DUR=20;
const server=http.createServer((req,res)=>{
  let u=decodeURIComponent(req.url.split('?')[0]);if(u==='/')u='/index.html';
  const f=path.join(PUB,path.normalize(u));
  if(!f.startsWith(PUB))return res.writeHead(403).end();
  fs.readFile(f,(e,d)=>{if(e)return res.writeHead(404).end('Not found');
    const ty={'.html':'text/html; charset=utf-8','.css':'text/css'}[path.extname(f)]||'text/plain';
    res.writeHead(200,{'Content-Type':ty});res.end(d)});
});
const io=new Server(server);const rooms={};
const shuf=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a};
const board=r=>Object.values(r.players).sort((a,b)=>b.score-a.score||a.ms-b.ms).map(p=>({name:p.name,score:p.score}));
const plist=r=>Object.values(r.players).map(p=>p.name);
function question(code){
  const r=rooms[code];r.phase='question';r.start=Date.now();
  const q=Q[r.ord[r.q]],meta={n:r.q+1,total:r.ord.length,text:q.q,t:q.t,dur:DUR};
  io.to(r.host).emit('question',{...meta,opts:q.o.map((t,i)=>({i,t}))});
  for(const [id,p] of Object.entries(r.players)){p.ans=null;
    io.to(id).emit('question',{...meta,opts:shuf(q.o.map((t,i)=>({i,t})))})}
  clearTimeout(r.timer);r.timer=setTimeout(()=>reveal(code),DUR*1000+300);
}
function reveal(code){
  const r=rooms[code];if(!r||r.phase!=='question')return;
  clearTimeout(r.timer);r.phase='reveal';const q=Q[r.ord[r.q]],b=board(r);
  io.to(r.host).emit('reveal',{correct:q.a,answer:q.o[q.a],e:q.e,board:b.slice(0,5)});
  for(const [id,p] of Object.entries(r.players)){
    const ok=!!p.ans&&p.ans.i===q.a;
    io.to(id).emit('reveal',{ok,answered:!!p.ans,pts:p.ans?p.ans.pts:0,answer:q.o[q.a],e:q.e,
      score:p.score,rank:b.findIndex(x=>x.name===p.name)+1,total:b.length})}
}
io.on('connection',s=>{
  s.on('host:create',({origin})=>{
    let code;do code=String(1000+Math.random()*9000|0);while(rooms[code]);
    rooms[code]={host:s.id,players:{},phase:'lobby',q:0,ord:[]};s.data.code=code;s.data.host=true;
    const link=origin+'/play.html?room='+code;
    QRCode.toDataURL(link,{margin:1,width:320}).then(qr=>s.emit('created',{code,link,qr}));
  });
  s.on('player:join',({code,name})=>{
    const r=rooms[code];if(!r)return s.emit('err','ไม่พบห้อง ตรวจสอบรหัสห้องอีกครั้ง');
    if(r.phase!=='lobby')return s.emit('err','เกมเริ่มไปแล้ว');
    name=String(name||'').trim().slice(0,20)||'ผู้เล่น';
    if(plist(r).includes(name))name+=' '+(Math.random()*90+10|0);
    r.players[s.id]={name,score:0,correct:0,ms:0,ans:null};s.data.code=code;
    s.emit('joined',{name});io.to(r.host).emit('players',plist(r));
  });
  s.on('host:start',()=>{const r=rooms[s.data.code];if(!r||r.host!==s.id||!plist(r).length)return;
    r.ord=shuf(Q.map((_,i)=>i));r.q=0;question(s.data.code)});
  s.on('host:skip',()=>{const r=rooms[s.data.code];if(r&&r.host===s.id)reveal(s.data.code)});
  s.on('host:next',()=>{const c=s.data.code,r=rooms[c];if(!r||r.host!==s.id||r.phase!=='reveal')return;
    if(r.q+1<r.ord.length){r.q++;question(c)}else{r.phase='end';io.to(c);
      io.to(r.host).emit('end',{board:board(r).slice(0,10)});
      for(const [id,p] of Object.entries(r.players))io.to(id).emit('end',{board:board(r).slice(0,10),score:p.score,correct:p.correct,total:r.ord.length})}});
  s.on('host:reset',()=>{const r=rooms[s.data.code];if(!r||r.host!==s.id)return;clearTimeout(r.timer);
    r.phase='lobby';for(const p of Object.values(r.players)){p.score=0;p.correct=0;p.ms=0;p.ans=null}
    io.to(r.host).emit('players',plist(r));io.to(r.host).emit('lobby');
    for(const id of Object.keys(r.players))io.to(id).emit('lobby')});
  s.on('player:answer',({i})=>{const r=rooms[s.data.code],p=r&&r.players[s.id];
    if(!p||r.phase!=='question'||p.ans)return;
    const el=Date.now()-r.start;if(el>DUR*1000+1000)return;
    const q=Q[r.ord[r.q]],ok=i===q.a;let pts=0;
    if(ok){pts=1000+Math.round(500*Math.max(0,1-el/(DUR*1000)))+(q.t==='boss'?500:0);p.score+=pts;p.correct++;p.ms+=el}
    p.ans={i,pts};s.emit('ack');
    const n=Object.values(r.players).filter(x=>x.ans).length,t=Object.keys(r.players).length;
    io.to(r.host).emit('count',{n,t});if(n>=t)reveal(s.data.code)});
  s.on('disconnect',()=>{const c=s.data.code,r=rooms[c];if(!r)return;
    if(s.data.host){clearTimeout(r.timer);io.to(c);for(const id of Object.keys(r.players))io.to(id).emit('err','ครูปิดห้องแล้ว');delete rooms[c]}
    else if(r.players[s.id]&&r.phase==='lobby'){delete r.players[s.id];io.to(r.host).emit('players',plist(r))}});
});
server.listen(PORT,()=>{console.log('NET MASTER CHALLENGE: http://localhost:'+PORT);
  for(const l of Object.values(os.networkInterfaces()).flat())if(l.family==='IPv4'&&!l.internal)console.log('  ในเครือข่ายเดียวกัน (ให้ครูเปิดหน้านี้): http://'+l.address+':'+PORT)});
