const $=id=>document.getElementById(id), DB={}; let R=null;
const roll=(x,n,f)=>x.map((_,i)=>i<n-1?null:f(x.slice(i-n+1,i+1)));
const ind={
 sma:(x,n)=>roll(x,n,w=>w.reduce((s,v)=>s+v,0)/n),
 ema:(x,n)=>{let e;return x.map((v,i)=>{e=i?e+(v-e)*2/(n+1):v;return i<n-1?null:e})},
 max:(x,n)=>roll(x,n,w=>Math.max(...w)), min:(x,n)=>roll(x,n,w=>Math.min(...w)),
 std:(x,n)=>roll(x,n,w=>{const m=w.reduce((s,v)=>s+v,0)/n;return Math.sqrt(w.reduce((s,v)=>s+(v-m)**2,0)/n)}),
 rsi:(x,n)=>{let g=0,l=0;return x.map((v,i)=>{if(!i)return null;const d=v-x[i-1],k=Math.min(i,n);g+=(Math.max(d,0)-g)/k;l+=(Math.max(-d,0)-l)/k;return i<n?null:l?100-100/(1+g/l):100})}
};
const P={
"Cruzamento de médias":[9,21,`const r = ind.sma(d.c, p.a), l = ind.sma(d.c, p.b);
return {
  comprar: i => l[i-1] !== null && r[i] > l[i] && r[i-1] <= l[i-1],
  vender:  i => r[i] < l[i]
};`],
"IFR (RSI) reversão":[2,70,`const r = ind.rsi(d.c, p.a);
return {
  comprar: i => r[i] !== null && r[i] < 25,
  vender:  i => r[i] > p.b
};`],
"Rompimento Donchian":[20,10,`const h = ind.max(d.h, p.a), l = ind.min(d.l, p.b);
return {
  comprar: i => h[i-1] !== null && d.c[i] > h[i-1],
  vender:  i => l[i-1] !== null && d.c[i] < l[i-1]
};`],
"Bandas de Bollinger":[20,2,`const m = ind.sma(d.c, p.a), s = ind.std(d.c, p.a);
return {
  comprar: i => m[i] !== null && d.c[i] < m[i] - p.b*s[i],
  vender:  i => d.c[i] > m[i]
};`]};
for(const k in P)$('preset').add(new Option(k));
$('preset').onchange=()=>{const[a,b,c]=P[$('preset').value];$('a').value=a;$('b').value=b;$('code').value=c};$('preset').onchange();
const say=t=>$('msg').textContent=t;
function add(n,rows){if(!rows.length)return;DB[n]=rows;if(![...$('sym').options].some(o=>o.value===n))$('sym').add(new Option(n))}
const obj=r=>({t:r.map(x=>x[0]),o:r.map(x=>x[1]),h:r.map(x=>x[2]),l:r.map(x=>x[3]),c:r.map(x=>x[4]),v:r.map(x=>x[5])});
async function load(n){if(DB[n])return;const r=await fetch(`data/${n}.json`);if(!r.ok)throw Error('Sem dados para '+n);DB[n]=await r.json()}
fetch('data/index.json').then(r=>r.json()).then(j=>{j.ativos.forEach(n=>$('sym').add(new Option(n)));say(`${j.ativos.length} ativos, atualizados em ${j.atualizado}.`)}).catch(()=>say('Ainda não há dados. Rode o workflow no GitHub, importe um CSV ou use a demonstração.'));
$('csv').onchange=async e=>{for(const f of e.target.files){
 const rows=(await f.text()).trim().split(/\r?\n/).map(l=>{const sep=l.includes(';')?';':',';const c=l.split(sep);let t=c[0];if(t.includes('/'))t=t.split('/').reverse().join('-');return[t,...c.slice(1,6).map(v=>+(sep===';'?v.replace(/\./g,'').replace(',','.'):v))]}).filter(r=>r[4]>0).sort((a,b)=>a[0].localeCompare(b[0]));
 add(f.name.replace(/\.csv$/i,'').toUpperCase(),rows)}say('CSV importado.')};
$('demo').onclick=()=>{['DEMO1','DEMO2','DEMO3'].forEach(n=>{let c=30,rows=[],d=new Date();d.setFullYear(d.getFullYear()-5);
 while(d<new Date()){if(d.getDay()%6){const o=c;c*=1+(Math.random()-.49)*.04;rows.push([d.toISOString().slice(0,10),o,Math.max(o,c)*1.01,Math.min(o,c)*.99,c,1e6])}d.setDate(d.getDate()+1)}add(n,rows)});say('Dados fictícios carregados. Selecione DEMO1, DEMO2 ou DEMO3.')};
function backtest(names,p){
 const g=id=>+$(id).value, fee=g('fee')/100, slip=g('slip')/100, cap=g('cap'), size=g('size')/100, stop=g('stop')/100, alvo=g('alvo')/100, de=$('de').value, ate=$('ate').value||'9999';
 const make=new Function('d','p','ind',$('code').value);
 const S=names.map(n=>{const d=obj(DB[n]);return{n,d,s:make(d,p,ind),ix:new Map(d.t.map((t,i)=>[t,i])),pos:null,ord:null,last:0,first:0,marks:[]}});
 const dates=[...new Set(S.flatMap(x=>x.d.t))].filter(t=>t>=de&&t<=ate).sort();
 let cash=cap,eq=[],bh=[],trades=[],prev=cap,expo=0;
 const sell=(x,price,t,why)=>{const q=x.pos,pr=price*(1-slip),net=q.q*pr*(1-fee);cash+=net;trades.push({a:x.n,in:q.t,pin:q.p,out:t,pout:pr,q:q.q,res:net-q.cost,pct:(net/q.cost-1)*100,why});x.marks.push([t,pr,0]);x.pos=null};
 for(const t of dates){
  const day=S.filter(x=>x.ix.has(t));
  for(const x of day)if(x.ord==='v'&&x.pos){sell(x,x.d.o[x.ix.get(t)],t,'sinal');x.ord=null}
  for(const x of day){const i=x.ix.get(t);if(x.ord==='c'&&!x.pos){const pr=x.d.o[i]*(1+slip),q=Math.floor(Math.min(prev*size,cash)/(pr*(1+fee)));if(q>0){const cost=q*pr*(1+fee);cash-=cost;x.pos={q,p:pr,t,cost};x.marks.push([t,pr,1])}}x.ord=null}
  for(const x of day){const i=x.ix.get(t),{o,h,l,c}=x.d;
   if(x.pos){const s=x.pos.p*(1-stop),a=x.pos.p*(1+alvo);if(stop&&l[i]<=s)sell(x,Math.min(o[i],s),t,'stop');else if(alvo&&h[i]>=a)sell(x,Math.max(o[i],a),t,'alvo')}
   x.last=c[i];x.first=x.first||c[i];
   if(i>0){if(x.pos){if(x.s.vender(i))x.ord='v'}else if(x.s.comprar(i))x.ord='c'}}
  const inv=S.reduce((s,x)=>s+(x.pos?x.pos.q*x.last:0),0);prev=cash+inv;expo+=inv/prev;eq.push(prev);
  bh.push(S.reduce((s,x)=>s+cap/S.length*(x.first?x.last/x.first:1),0));
 }
 if(!dates.length)throw Error('Nenhum pregão no período.');
 for(const x of S)if(x.pos){const net=x.pos.q*x.last;trades.push({a:x.n,in:x.pos.t,pin:x.pos.p,out:'aberta',pout:x.last,q:x.pos.q,res:net-x.pos.cost,pct:(net/x.pos.cost-1)*100,why:'aberta'})}
 let peak=cap;const dd=eq.map(v=>{peak=Math.max(peak,v);return(v/peak-1)*100});
 const ret=eq.map((v,i)=>v/(i?eq[i-1]:cap)-1),mu=ret.reduce((s,v)=>s+v,0)/ret.length,sd=Math.sqrt(ret.reduce((s,v)=>s+(v-mu)**2,0)/ret.length);
 const fim=eq.at(-1),yrs=Math.max((new Date(dates.at(-1))-new Date(dates[0]))/31557600000,1/365),closed=trades.filter(x=>x.why!=='aberta');
 const win=closed.filter(x=>x.res>0),gp=win.reduce((s,x)=>s+x.res,0),gl=-closed.filter(x=>x.res<=0).reduce((s,x)=>s+x.res,0);
 return{dates,eq,bh,dd,trades,S,m:{lucro:fim-cap,ret:(fim/cap-1)*100,cagr:((fim/cap)**(1/yrs)-1)*100,mdd:Math.min(...dd),sharpe:sd?mu/sd*Math.sqrt(252):0,n:closed.length,win:closed.length?win.length/closed.length*100:0,pf:gl?gp/gl:0,med:closed.length?closed.reduce((s,x)=>s+x.pct,0)/closed.length:0,expo:expo/dates.length*100,bh:(bh.at(-1)/cap-1)*100}}
}
function draw(id,series,marks=[]){const c=$(id),w=c.width=c.clientWidth,h=c.height=240,x=c.getContext('2d'),all=series.flatMap(s=>s[0]).concat(marks.map(m=>m[1])),lo=Math.min(...all),hi=Math.max(...all),n=series[0][0].length;
 const X=i=>i/(n-1||1)*(w-8)+4,Y=v=>h-18-(v-lo)/(hi-lo||1)*(h-34);
 for(const[s,col]of series){x.beginPath();x.strokeStyle=col;s.forEach((v,i)=>x[i?'lineTo':'moveTo'](X(i),Y(v)));x.stroke()}
 for(const[i,v,buy]of marks){x.fillStyle=buy?'#12a36f':'#e03131';x.fillText(buy?'▲':'▼',X(i)-4,Y(v)+(buy?12:-4))}
 x.fillStyle='#8593a5';x.fillText(hi.toFixed(2),4,10);x.fillText(lo.toFixed(2),4,h-6)}
const f=v=>v.toLocaleString('pt-BR',{maximumFractionDigits:2});
function chart(){const s=R.S.find(x=>x.n===$('gs').value),idx=R.dates.filter(t=>s.ix.has(t)),pos=new Map(idx.map((t,i)=>[t,i]));draw('px',[[idx.map(t=>s.d.c[s.ix.get(t)]),'#3b8ee0']],s.marks.map(([t,p,b])=>[pos.get(t),p,b]))}
$('gs').onchange=chart;
function show(){const m=R.m;$('met').innerHTML=[['Lucro líquido (R$)',m.lucro],['Retorno (%)',m.ret],['Comprar e segurar (%)',m.bh],['Retorno anual (%)',m.cagr],['Drawdown máximo (%)',m.mdd],['Sharpe (sem CDI)',m.sharpe],['Operações encerradas',m.n],['Acerto (%)',m.win],['Fator de lucro',m.pf],['Média por operação (%)',m.med],['Exposição média (%)',m.expo]].map(([k,v])=>`<div>${k}<b class="${v<0?'d':''}">${f(v)}</b></div>`).join('');
 draw('eq',[[R.eq,'#3b8ee0'],[R.bh,'#8593a5']]);draw('dd',[[R.dd,'#e03131']]);
 $('gs').innerHTML='';R.S.forEach(x=>$('gs').add(new Option(x.n)));chart();
 $('tr').innerHTML='<tr><th>Ativo<th>Entrada<th>Preço<th>Saída<th>Preço<th>Qtd<th>Resultado<th>%<th>Motivo</tr>';
 for(const t of R.trades){const r=$('tr').insertRow();[t.a,t.in,f(t.pin),t.out,f(t.pout),t.q,f(t.res),f(t.pct),t.why].forEach(v=>r.insertCell().textContent=v);r.className=t.res>0?'u':'d'}}
async function chosen(){const n=[...$('sym').selectedOptions].map(o=>o.value);if(!n.length)throw Error('Selecione ao menos um ativo.');await Promise.all(n.map(load));return n}
const params=()=>({a:+$('a').value,b:+$('b').value});
$('run').onclick=async()=>{try{R=backtest(await chosen(),params());show();say(`Backtest concluído: ${R.dates.length} pregões.`)}catch(e){say('Erro: '+e.message)}};
$('opt').onclick=async()=>{try{const names=await chosen(),range=id=>{const[a,b,s]=$(id).value.split(':').map(Number);if(!(s>0&&b>=a))throw Error('Faixa inválida.');return Array.from({length:Math.floor((b-a)/s+1e-9)+1},(_,i)=>+(a+i*s).toFixed(4))},A=range('ra'),B=range('rb');
 if(A.length*B.length>400)throw Error('Máximo de 400 combinações.');say('Otimizando…');await new Promise(r=>setTimeout(r,30));
 const res=A.flatMap(a=>B.map(b=>({a,b,...backtest(names,{a,b}).m}))).sort((x,y)=>y.ret-x.ret).slice(0,30);
 $('ot').innerHTML='<tr><th>p.a<th>p.b<th>Retorno %<th>Drawdown %<th>Sharpe<th>Operações</tr>'+res.map(r=>`<tr><td>${r.a}<td>${r.b}<td>${f(r.ret)}<td>${f(r.mdd)}<td>${f(r.sharpe)}<td>${r.n}</tr>`).join('');say('Otimização pronta: veja a tabela no fim da página.')}catch(e){say('Erro: '+e.message)}};
$('exp').onclick=()=>{if(!R)return;const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['ativo;entrada;preco_entrada;saida;preco_saida;qtd;resultado;pct;motivo\n'+R.trades.map(t=>Object.values(t).map(v=>typeof v==='number'?String(+v.toFixed(4)).replace('.',','):v).join(';')).join('\n')]));a.download='operacoes.csv';a.click()};
