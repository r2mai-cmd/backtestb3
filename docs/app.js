const $=id=>document.getElementById(id), state={catalog:[],intradayCatalog:[],cache:new Map(),result:null,imported:[]};
const fmt=(v,d=2)=>Number(v||0).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d});
const money=v=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:0});
const setStatus=s=>{$('status').textContent=s};
const parseNum=v=>{if(typeof v==='number')return v;let s=String(v??'').trim().replace(/R\$|%|\s/g,'');if(s.includes(',')&&s.includes('.'))s=s.replace(/\./g,'').replace(',','.');else if(s.includes(','))s=s.replace(',','.');return Number(s)||0};
function isoDate(v){let s=String(v||'').trim();if(/^\d{4}-\d\d-\d\d/.test(s))return /[ T]\d{2}:\d{2}/.test(s)?s.replace('T',' ').slice(0,19):s.slice(0,10);const m=s.match(/^(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})/);return m?m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'):s.slice(0,10)}
function parseCSV(text){const lines=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/);if(lines.length<2)throw Error('CSV sem linhas de dados');const sep=(lines[0].match(/;/g)||[]).length>(lines[0].match(/,/g)||[]).length?';':',';const split=s=>s.split(sep).map(x=>x.trim().replace(/^"|"$/g,''));const h=split(lines[0]).map(x=>x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''));const find=(keys,idx)=>{let i=h.findIndex(x=>keys.some(k=>x===k||x.includes(k)));return i<0?idx:i};const ix={date:find(['date','data','pregao'],0),open:find(['open','abertura'],1),high:find(['high','maxima','maxima'],2),low:find(['low','minima'],3),close:find(['close','fechamento','ultimo'],4),volume:find(['volume','vol.'],5)};const out=[];for(const line of lines.slice(1)){if(!line.trim())continue;const c=split(line),r={date:isoDate(c[ix.date]),open:parseNum(c[ix.open]),high:parseNum(c[ix.high]),low:parseNum(c[ix.low]),close:parseNum(c[ix.close]),volume:parseNum(c[ix.volume])};if(r.date&&r.close>0&&r.open>0&&r.high>0&&r.low>0)out.push(r)}out.sort((a,b)=>a.date.localeCompare(b.date));return out}
function normaliseData(rows){if(!Array.isArray(rows))return[];if(rows.length&&Array.isArray(rows[0]))return rows.map(r=>({date:isoDate(r[0]),open:+r[1],high:+r[2],low:+r[3],close:+r[4],volume:+r[5]||0})).filter(r=>r.date&&r.close>0);return rows.map(r=>({date:isoDate(r.date||r.Date),open:+(r.open??r.Open),high:+(r.high??r.High),low:+(r.low??r.Low),close:+(r.close??r.Close),volume:+(r.volume??r.Volume)||0})).filter(r=>r.date&&r.close>0).sort((a,b)=>a.date.localeCompare(b.date))}
async function loadCatalog(){try{const r=await fetch('data/index.json?ts='+Date.now());if(!r.ok)throw Error('catalog');const j=await r.json();state.catalog=(j.assets||j.ativos||[]).map(x=>typeof x==='string'?{ticker:x,name:x,rows:0}:x).filter(x=>x.ticker);$('dataSource').textContent='Catálogo Lummios · '+(j.source||'CC BY 4.0')+' · '+(j.updated||j.atualizado||'sem data');$('dataState').textContent=state.catalog.length+' ativos no catálogo';$('assetCount').textContent=state.catalog.filter(x=>x.rows>=900).length+' ativos com 3+ anos · '+state.catalog.filter(x=>x.rows>=30&&x.rows<900).length+' com histórico parcial';$('dataMetrics').innerHTML='<article><small>3+ ANOS DE HISTÓRICO</small><b>'+state.catalog.filter(x=>x.rows>=900).length+'</b><em>Prontos para janela de 3 anos</em></article><article><small>HISTÓRICO PARCIAL</small><b>'+state.catalog.filter(x=>x.rows>=30&&x.rows<900).length+'</b><em>Menos de 900 pregões</em></article><article><small>INSUFICIENTE</small><b>'+state.catalog.filter(x=>x.rows<30).length+'</b><em>Ocultos do seletor</em></article>';try{const ir=await fetch('data/intraday/index.json?ts='+Date.now());if(ir.ok){const ij=await ir.json();state.intradayCatalog=ij.assets||[];$('dataState').textContent=state.catalog.length+' ativos · '+state.intradayCatalog.length+' com intradiário';}}catch(_e){}}catch(e){state.catalog=['PETR4','VALE3','ITUB4','BOVA11'].map(ticker=>({ticker,name:ticker,rows:0}));$('dataState').textContent='Catálogo indisponível';$('assetCount').textContent='Importe CSVs para começar';}renderAssets();renderDataTable();if(typeof updateTimeframeHint==='function')updateTimeframeHint()}
function renderAssets(filter=''){const sel=$('assets'),prior=[...sel.selectedOptions].map(o=>o.value),intraday=!!TIMEFRAMES[$('timeframe').value]?.intraday,availableIntraday=new Set(state.intradayCatalog.map(x=>x.ticker));sel.innerHTML='';state.catalog.filter(x=>x.rows>=30&&(!intraday||availableIntraday.has(x.ticker))&&((x.ticker+' '+(x.name||'')).toLowerCase().includes(filter.toLowerCase()))).forEach(x=>{const o=new Option(x.ticker+(x.name&&x.name!==x.ticker?' · '+x.name:''),x.ticker);o.selected=prior.includes(x.ticker);sel.add(o)});if(!sel.selectedOptions.length&&sel.options.length){let i=[...sel.options].findIndex(o=>o.value==='PETR4');sel.options[i<0?0:i].selected=true}}
$('assetSearch').addEventListener('input',e=>renderAssets(e.target.value));
function selected(){const a=[...$('assets').selectedOptions].map(o=>o.value);if(!a.length)throw Error('Selecione pelo menos um ativo.');if(a.length>30)throw Error('Limite de 30 ativos por backtest para manter o processamento rápido.');return a}
async function loadAsset(t,timeframe="1d"){
  const intraday=/^(5|10|15|30|60|120)m$/.test(timeframe);
  const cacheKey=t+(intraday?"|intraday5m":"|daily");
  if(state.cache.has(cacheKey))return state.cache.get(cacheKey);
  const path=intraday?"data/intraday/"+encodeURIComponent(t)+"_5m.csv":"data/"+encodeURIComponent(t)+".csv";
  const r=await fetch(path+"?v="+(intraday?"intraday":"daily"));
  if(!r.ok){
    if(intraday)throw Error("Não há histórico intradiário de 5 minutos para "+t+". A coleta pode não ter cobertura desse ativo; tente outro ticker ou importe um CSV intradiário.");
    throw Error("Não há CSV para "+t+". Importe um arquivo ou aguarde a coleta.");
  }
  const d=parseCSV(await r.text());
  if(d.length<(intraday?100:30))throw Error("Histórico insuficiente para "+t+" nesta periodicidade.");
  state.cache.set(cacheKey,d);
  return d;
}
const sma=(a,n)=>a.map((_,i)=>i<n-1?null:a.slice(i-n+1,i+1).reduce((s,v)=>s+v,0)/n);
function ema(a,n){let e=null;return a.map((v,i)=>{e=e===null?v:e+2/(n+1)*(v-e);return i<n-1?null:e})}
function rsi(a,n){let g=0,l=0;return a.map((v,i)=>{if(!i)return null;const ch=v-a[i-1],k=Math.min(n,i);g+=(Math.max(ch,0)-g)/k;l+=(Math.max(-ch,0)-l)/k;return i<n?null:l===0?100:100-100/(1+g/l)})}
function rolling(a,n,fn){return a.map((_,i)=>i<n-1?null:fn(a.slice(i-n+1,i+1)))}
function strategySignals(d,p){const c=d.map(x=>x.close),h=d.map(x=>x.high),l=d.map(x=>x.low),r=rsi(c,p.a),m=sma(c,p.a),m2=sma(c,p.b),sd=rolling(c,p.a,w=>Math.sqrt(w.reduce((s,v)=>s+v*v,0)/w.length-(w.reduce((s,v)=>s+v,0)/w.length)**2)),hh=rolling(h,p.a,w=>Math.max(...w)),ll=rolling(l,p.b,w=>Math.min(...w));const roc=c.map((v,i)=>i>=p.a?(v/c[i-p.a]-1)*100:null);return{buy:i=>{if(p.kind==='rsi')return r[i]!==null&&r[i]<=p.entry;if(p.kind==='cross')return m[i]!==null&&m2[i]!==null&&m[i]>m2[i]&&m[i-1]<=m2[i-1];if(p.kind==='donchian')return hh[i-1]!==null&&c[i]>hh[i-1];if(p.kind==='bollinger')return m[i]!==null&&c[i]<m[i]-p.b*sd[i];if(p.kind==='momentum')return roc[i]!==null&&roc[i]>p.entry;return false},sell:i=>{if(p.kind==='rsi')return r[i]!==null&&r[i]>=p.b;if(p.kind==='cross')return m[i]!==null&&m2[i]!==null&&m[i]<m2[i];if(p.kind==='donchian')return ll[i-1]!==null&&c[i]<ll[i-1];if(p.kind==='bollinger')return m[i]!==null&&c[i]>m[i];if(p.kind==='momentum')return roc[i]!==null&&roc[i]<p.b;return false}}}
const TIMEFRAMES={
  "1d":{label:"Diário (1D)",bars:252,hint:"Um candle por pregão"},
  "1w":{label:"Semanal (1S)",bars:52,hint:"Candles agregados por semana"},
  "1mo":{label:"Mensal (1M)",bars:12,hint:"Candles agregados por mês"},
  "3mo":{label:"Trimestral (1T)",bars:4,hint:"Candles agregados por trimestre"},
  "5m":{label:"5 minutos",bars:24192,intraday:true,minutes:5},
  "10m":{label:"10 minutos",bars:12096,intraday:true,minutes:10},
  "15m":{label:"15 minutos",bars:8064,intraday:true,minutes:15},
  "30m":{label:"30 minutos",bars:4032,intraday:true,minutes:30},
  "60m":{label:"60 minutos (1 hora)",bars:2016,intraday:true,minutes:60},
  "120m":{label:"120 minutos (2 horas)",bars:1008,intraday:true,minutes:120}
};
function aggregateIntradayBars(rows,timeframe){
  const target=TIMEFRAMES[timeframe].minutes;
  if(target===5)return rows;
  const buckets=new Map();
  for(const row of rows){
    const day=row.date.slice(0,10),clock=row.date.slice(11,16);
    const parts=clock.split(":").map(Number);
    if(parts.length!==2||!Number.isFinite(parts[0])||!Number.isFinite(parts[1]))continue;
    const minuteOfDay=parts[0]*60+parts[1];
    const elapsed=minuteOfDay-600;
    if(elapsed<0||elapsed>=480)continue;
    const bucket=Math.floor(elapsed/target);
    const key=day+"|"+bucket;
    if(!buckets.has(key))buckets.set(key,[]);
    buckets.get(key).push(row);
  }
  return [...buckets.values()].map(group=>({
    date:group[0].date,
    open:group[0].open,
    high:Math.max(...group.map(x=>x.high)),
    low:Math.min(...group.map(x=>x.low)),
    close:group[group.length-1].close,
    volume:group.reduce((sum,x)=>sum+(x.volume||0),0)
  }));
}
function aggregateBars(rows,timeframe){
  if(TIMEFRAMES[timeframe]?.intraday)return aggregateIntradayBars(rows,timeframe);
  if(timeframe==="1d")return rows;
  const buckets=new Map();
  for(const row of rows){
    const dt=new Date(row.date+"T12:00:00Z");
    let key;
    if(timeframe==="1w"){
      const monday=new Date(Date.UTC(dt.getUTCFullYear(),dt.getUTCMonth(),dt.getUTCDate()-((dt.getUTCDay()+6)%7)));
      key=monday.toISOString().slice(0,10);
    }else if(timeframe==="1mo"){
      key=dt.getUTCFullYear()+"-"+String(dt.getUTCMonth()+1).padStart(2,"0");
    }else{
      key=dt.getUTCFullYear()+"-T"+(Math.floor(dt.getUTCMonth()/3)+1);
    }
    if(!buckets.has(key))buckets.set(key,[]);
    buckets.get(key).push(row);
  }
  return [...buckets.values()].map(group=>({
    date:group[group.length-1].date,
    open:group[0].open,
    high:Math.max(...group.map(x=>x.high)),
    low:Math.min(...group.map(x=>x.low)),
    close:group[group.length-1].close,
    volume:group.reduce((sum,x)=>sum+(x.volume||0),0)
  }));
}
function localISODate(d){
  return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
}
function earliestIntradayDate(){
  const d=new Date();d.setDate(d.getDate()-59);return localISODate(d);
}
function updateTimeframeHint(){
  const tf=TIMEFRAMES[$("timeframe").value]||TIMEFRAMES["1d"];
  if(tf.intraday){
    const min=earliestIntradayDate(),today=localISODate(new Date());
    $("startDate").min=min;
    $("endDate").max=today;
    if(!$("startDate").value||$("startDate").value<min)$("startDate").value=min;
    if(!$("endDate").value||$("endDate").value>today)$("endDate").value=today;
    $("timeframeHint").textContent="Intradiário · base de 5 min · últimos 60 dias · "+state.intradayCatalog.length+" ativos com dados";
  }else{
    $("startDate").removeAttribute("min");
    $("endDate").removeAttribute("max");
    $("timeframeHint").textContent=tf.hint+" · "+tf.bars+" períodos/ano";
  }
}
function params(){return{kind:$('strategy').value,a:Math.max(2,+$('p1').value||2),b:Math.max(.1,+$('p2').value||20),entry:+$('entry').value,stop:Math.max(0,+$('stop').value||0)/100,target:Math.max(0,+$('target').value||0)/100}}
function runOne(t,d,allocation,p,settings){const sig=strategySignals(d,p),fee=settings.fee,slip=settings.slip;let cash=allocation,pos=null,pending=null,peak=allocation;const curve=new Map(),bh=new Map(),trades=[];let firstClose=null;for(let i=0;i<d.length;i++){const x=d[i],date=x.date;if(date<settings.start)continue;if(date>settings.end)break;firstClose=firstClose||x.close;
if(pending==='sell'&&pos){const raw=x.open*(1-slip),price=raw;const net=pos.q*price*(1-fee),profit=net-pos.cost;cash+=net;trades.push({ticker:t,entry:pos.date,exit:date,qty:pos.q,entryPrice:pos.price,exitPrice:price,profit,ret:profit/pos.cost*100,reason:'Sinal'});pos=null;pending=null}
if(pending==='buy'&&!pos){const price=x.open*(1+slip),budget=Math.min(cash,allocation*settings.position),q=Math.floor(budget/(price*(1+fee)));if(q>0){const cost=q*price*(1+fee);cash-=cost;pos={q,price,date,cost};}pending=null}
if(pos){const stop=pos.price*(1-p.stop),target=pos.price*(1+p.target);let exit=null,reason='';if(p.stop&&x.low<=stop){exit=Math.min(x.open,stop);reason='Stop'}else if(p.target&&x.high>=target){exit=Math.max(x.open,target);reason='Alvo'}if(exit!==null){const price=exit*(1-slip),net=pos.q*price*(1-fee),profit=net-pos.cost;cash+=net;trades.push({ticker:t,entry:pos.date,exit:date,qty:pos.q,entryPrice:pos.price,exitPrice:price,profit,ret:profit/pos.cost*100,reason});pos=null;pending=null}}
const eq=cash+(pos?pos.q*x.close:0);curve.set(date,eq);bh.set(date,allocation*(x.close/firstClose));
if(i<d.length-1){if(pos){if(sig.sell(i))pending='sell'}else if(sig.buy(i))pending='buy'}}
if(pos){const last=d.findLast(x=>x.date<=settings.end);if(last){const net=pos.q*last.close*(1-fee);trades.push({ticker:t,entry:pos.date,exit:'Aberta',qty:pos.q,entryPrice:pos.price,exitPrice:last.close,profit:net-pos.cost,ret:(net/pos.cost-1)*100,reason:'Aberta'})}}
return{curve,bh,trades}}
function runPortfolio(names,datas,p,settings){const alloc=settings.cap/names.length,parts=names.map((t,i)=>runOne(t,datas[i],alloc,p,settings)),dates=[...new Set(parts.flatMap(x=>[...x.curve.keys()]))].sort();if(!dates.length)throw Error('Não há candles no intervalo selecionado.');const eq=[],bench=[];for(const date of dates){let a=0,b=0;for(const part of parts){let lastA=alloc,lastB=alloc;for(const [dt,v] of part.curve){if(dt>date)break;lastA=v}for(const [dt,v] of part.bh){if(dt>date)break;lastB=v}a+=lastA;b+=lastB}eq.push(a);bench.push(b)}
let high=settings.cap;const dd=eq.map(v=>{high=Math.max(high,v);return(v/high-1)*100}),ret=eq.slice(1).map((v,i)=>v/eq[i]-1);const mean=ret.reduce((s,v)=>s+v,0)/(ret.length||1),sd=Math.sqrt(ret.reduce((s,v)=>s+(v-mean)**2,0)/(ret.length||1));const final=eq.at(-1),years=Math.max((Date.parse(dates.at(-1))-Date.parse(dates[0]))/31557600000,1/365),closed=parts.flatMap(x=>x.trades).filter(t=>t.reason!=='Aberta'),wins=closed.filter(t=>t.profit>0),grossWin=wins.reduce((s,t)=>s+t.profit,0),grossLoss=-closed.filter(t=>t.profit<=0).reduce((s,t)=>s+t.profit,0);const m={profit:final-settings.cap,ret:(final/settings.cap-1)*100,cagr:(Math.pow(final/settings.cap,1/years)-1)*100,mdd:Math.min(...dd),sharpe:sd?mean/sd*Math.sqrt(settings.barsPerYear||252):0,pf:grossLoss?grossWin/grossLoss:grossWin?Infinity:0,win:closed.length?wins.length/closed.length*100:0,trades:closed.length};return{dates,eq,bench,dd,trades:parts.flatMap(x=>x.trades).sort((a,b)=>a.entry.localeCompare(b.entry)),m,parts}}
function getSettings(){const names=selected(),timeframe=$('timeframe').value,tf=TIMEFRAMES[timeframe]||TIMEFRAMES['1d'],intraday=!!tf.intraday,startValue=$('startDate').value,endValue=$('endDate').value,minDate=earliestIntradayDate();if(!startValue||!endValue||startValue>endValue)throw Error('Informe um intervalo de datas válido.');if(intraday&&startValue<minDate)throw Error('Para candles intradiários, a fonte permite somente os últimos 60 dias. Ajuste a data inicial para '+minDate+' ou uma data posterior.');return{names,start:intraday?startValue+' 00:00:00':startValue,end:intraday?endValue+' 23:59:59':endValue,timeframe,intraday,barsPerYear:tf.bars,cap:Math.max(1000,+$('capital').value||100000),position:Math.max(1,Math.min(100,+$('positionSize').value||100))/100,fee:Math.max(0,+$('commission').value||0)/100,slip:Math.max(0,+$('slippage').value||0)/100}}
async function execute(p=params()){setStatus('Carregando cotações...');const s=getSettings(),raw=await Promise.all(s.names.map(t=>loadAsset(t,s.timeframe))),datas=raw.map(d=>aggregateBars(d,s.timeframe));const result=runPortfolio(s.names,datas,p,s);state.result={...result,settings:s,p};drawLine('equity',[{v:result.eq,c:'#61a9ff',label:'Estratégia'},{v:result.bench,c:'#8495ac',label:'Compra e manutenção'}],result.dates);drawLine('drawdown',[{v:result.dd,c:'#fa7182',label:'Drawdown'}],result.dates,true);renderMetrics(result.m);renderTrades(result.trades);$('runInfo').textContent=s.names.join(', ')+' · '+result.dates.length+' candles · '+TIMEFRAMES[s.timeframe].label;setStatus('Backtest concluído · '+result.trades.length+' operações totais · '+TIMEFRAMES[s.timeframe].label);return result}
function renderMetrics(m){const cards=[['LUCRO LÍQUIDO',money(m.profit),'Resultado líquido após custos'],['RETORNO TOTAL',fmt(m.ret)+'%','Retorno acumulado'],['CAGR',fmt(m.cagr)+'%','Retorno anualizado'],['DRAWDOWN MÁXIMO',fmt(m.mdd)+'%','Queda desde o pico'],['ÍNDICE DE SHARPE',fmt(m.sharpe),'Retorno ajustado ao risco'],['FATOR DE LUCRO',Number.isFinite(m.pf)?fmt(m.pf):'∞','Lucros divididos pelas perdas'],['TAXA DE ACERTO',fmt(m.win)+'%','Operações vencedoras'],['OPERAÇÕES',m.trades,'Operações encerradas']];$('metrics').innerHTML=cards.map(([a,b,c])=>'<article><small>'+a+'</small><b class="'+(String(b).startsWith('-')?'neg':'')+'">'+b+'</b><em>'+c+'</em></article>').join('')}
function drawLine(id,series,dates,percent=false){const c=$(id),ctx=c.getContext('2d'),w=c.clientWidth||700,h=205,dpr=window.devicePixelRatio||1;c.width=w*dpr;c.height=h*dpr;ctx.scale(dpr,dpr);ctx.clearRect(0,0,w,h);const all=series.flatMap(s=>s.v).filter(Number.isFinite);let min=Math.min(...all),max=Math.max(...all);if(percent){max=Math.max(0,max);min=Math.min(0,min)}if(max===min){max+=1;min-=1}const left=58,right=12,top=12,bottom=24,iw=w-left-right,ih=h-top-bottom,X=i=>left+i/(Math.max(1,series[0].v.length-1))*iw,Y=v=>top+(max-v)/(max-min)*ih;ctx.font='11px system-ui';ctx.fillStyle='#8092aa';ctx.strokeStyle='#223249';ctx.lineWidth=1;for(let k=0;k<5;k++){const y=top+k*ih/4,val=max-k*(max-min)/4;ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(w-right,y);ctx.stroke();ctx.fillText(percent?fmt(val,1)+'%':Math.round(val).toLocaleString('pt-BR'),3,y+3)}for(const s of series){ctx.beginPath();ctx.strokeStyle=s.c;ctx.lineWidth=2;s.v.forEach((v,i)=>{const x=X(i),y=Y(v);if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y)});ctx.stroke()}ctx.fillStyle='#8193aa';if(dates.length){ctx.fillText(dates[0].length>10?dates[0].slice(5,16):dates[0],left,h-6);ctx.fillText(dates.at(-1).length>10?dates.at(-1).slice(5,16):dates.at(-1),Math.max(left+10,w-right-100),h-6)}}
function renderTrades(trades){const body=$('trades').querySelector('tbody');body.innerHTML='';const closed=trades.slice().reverse().slice(0,300);if(!closed.length){body.innerHTML='<tr><td colspan="9" class="empty">Nenhuma operação no período.</td></tr>';return}closed.forEach(t=>{const r=body.insertRow();const vals=[t.ticker,t.entry,t.exit,t.qty,fmt(t.entryPrice,2),fmt(t.exitPrice,2),money(t.profit),fmt(t.ret)+'%',t.reason];vals.forEach(v=>{const c=r.insertCell();c.textContent=v;if(typeof v==='string'&&v.includes('%'))c.className=t.ret>=0?'pos':'neg'});r.cells[6].className=t.profit>=0?'pos':'neg'})}
function range(text){const v=text.split(':').map(Number);if(v.length!==3||!Number.isFinite(v[0])||v[2]<=0||v[1]<v[0])throw Error('Informe mínimo:máximo:passo.');const a=[];for(let n=v[0];n<=v[1]+1e-9;n+=v[2])a.push(Math.round(n*1000)/1000);return a}
async function optimize(){try{const A=range($('rangeA').value),B=range($('rangeB').value);if(A.length*B.length>150)throw Error('O limite é de 150 combinações por execução.');const s=getSettings(),raw=await Promise.all(s.names.map(t=>loadAsset(t,s.timeframe))),datas=raw.map(d=>aggregateBars(d,s.timeframe)),objective=$('objective').value,res=[];setStatus('Otimizando '+A.length*B.length+' combinações...');for(const a of A)for(const b of B){const p=params();p.a=a;p.b=b;try{const r=runPortfolio(s.names,datas,p,s);res.push({a,b,...r.m,p})}catch(e){}}const score=x=>x[objective]??-Infinity;res.sort((x,y)=>score(y)-score(x));const body=$('optTable').querySelector('tbody');body.innerHTML='';res.slice(0,60).forEach((x,i)=>{const r=body.insertRow();[i+1,x.a,x.b,fmt(x.cagr)+'%',fmt(x.ret)+'%',fmt(x.mdd)+'%',fmt(x.sharpe),Number.isFinite(x.pf)?fmt(x.pf):'∞',x.trades,'Aplicar'].forEach((v,j)=>{const c=r.insertCell();if(j===9){const b=document.createElement('button');b.className='btn small';b.textContent='Aplicar';b.onclick=()=>{$('p1').value=x.a;$('p2').value=x.b;document.querySelector('[data-view="research"]').click();$('run').click()};c.append(b)}else c.textContent=v});});$('optInfo').textContent=res.length+' combinações · classificação: '+({cagr:'CAGR',return:'retorno total',sharpe:'Índice de Sharpe',pf:'fator de lucro'}[objective]||objective);setStatus('Otimização concluída.')}catch(e){setStatus('Falha na otimização: '+e.message)}}
function renderDataTable(){const body=$('dataTable').querySelector('tbody');body.innerHTML='';const q=$('dataFilter').value.toLowerCase();const items=state.catalog.filter(x=>(x.ticker+' '+(x.name||'')).toLowerCase().includes(q));items.slice(0,700).forEach(x=>{const r=body.insertRow();[x.ticker,x.name||'—',x.start||'—',x.end||'—',x.rows||0,x.rows>=900?'3+ anos':x.rows>=30?'Parcial':'Insuficiente'].forEach((v,i)=>{const c=r.insertCell();c.textContent=v;if(i===5)c.className=x.rows?'pos':'muted'})});}
$('dataFilter').addEventListener('input',renderDataTable);
document.querySelectorAll('.nav').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('.nav').forEach(x=>x.classList.toggle('active',x===b));document.querySelectorAll('.view').forEach(x=>x.classList.add('hidden'));$('view-'+b.dataset.view).classList.remove('hidden');$('pageTitle').textContent=b.dataset.view==='research'?'Laboratório de estratégias':b.dataset.view==='optimizer'?'Otimizador de parâmetros':'Dados de mercado'}));
$('run').onclick=async()=>{try{await execute()}catch(e){setStatus('Backtest não executado: '+e.message)}};
$('optimize').onclick=optimize;
$('strategy').onchange=()=>{const k=$('strategy').value;$('entryField').classList.toggle('hidden',!['rsi','momentum'].includes(k));if(k==='rsi'){$('p1').value=2;$('p2').value=70;$('entry').value=25;$('entryLabel').textContent='RSI COMPRA';$('p1Label').textContent='PERÍODO RSI';$('p2Label').textContent='RSI SAÍDA';$('rangeA').value='2:14:2';$('rangeB').value='55:85:5'}else if(k==='cross'){$('p1').value=20;$('p2').value=50;$('entry').value=0;$('p1Label').textContent='MÉDIA RÁPIDA';$('p2Label').textContent='MÉDIA LENTA';$('rangeA').value='5:40:5';$('rangeB').value='20:200:20'}else if(k==='donchian'){$('p1').value=20;$('p2').value=10;$('p1Label').textContent='ROMPIMENTO';$('p2Label').textContent='SAÍDA DONCHIAN';$('rangeA').value='5:60:5';$('rangeB').value='5:60:5'}else if(k==='bollinger'){$('p1').value=20;$('p2').value=2;$('entry').value=2;$('p1Label').textContent='PERÍODO';$('p2Label').textContent='DESVIOS PADRÃO';$('rangeA').value='10:50:5';$('rangeB').value='1:3:0.25'}else{$('p1').value=20;$('p2').value=2;$('entry').value=5;$('entryLabel').textContent='ROC ENTRADA (%)';$('p1Label').textContent='ROC LOOKBACK';$('p2Label').textContent='SAÍDA ROC (%)';$('rangeA').value='5:60:5';$('rangeB').value='1:10:1'}};$('strategy').onchange();
$('timeframe').addEventListener('change',()=>{updateTimeframeHint();renderAssets($('assetSearch').value);if(state.result)setStatus('Periodicidade alterada. Execute novamente o backtest para atualizar os resultados.');});
updateTimeframeHint();
$('startDate').addEventListener('change',()=>{if(TIMEFRAMES[$('timeframe').value]?.intraday)updateTimeframeHint()});
$('endDate').addEventListener('change',()=>{if(TIMEFRAMES[$('timeframe').value]?.intraday)updateTimeframeHint()});
$('refreshData').onclick=()=>{state.cache.clear();loadCatalog();setStatus('Catálogo atualizado; as cotações serão carregadas ao executar o backtest.')};
$('csvFiles').onchange=async e=>{for(const f of e.target.files){try{const d=parseCSV(await f.text());const t=f.name.replace(/\.(csv|txt)$/i,'').toUpperCase();if(d.length<20)throw Error('Menos de 20 barras.');state.cache.set(t,d);if(!state.catalog.some(x=>x.ticker===t))state.catalog.push({ticker:t,name:'Importado',rows:d.length,start:d[0].date,end:d.at(-1).date});renderAssets();renderDataTable();setStatus(t+': '+d.length+' barras importadas.')}catch(err){setStatus(f.name+': '+err.message)}}};
$('exportTrades').onclick=()=>{if(!state.result)return setStatus('Execute um backtest primeiro.');const ts=state.result.trades,head=['ativo','entrada','saida','quantidade','preco_entrada','preco_saida','resultado','retorno_pct','motivo'];const rows=ts.map(t=>[t.ticker,t.entry,t.exit,t.qty,t.entryPrice,t.exitPrice,t.profit,t.ret,t.reason]);const csv=[head,...rows].map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(';')).join('\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));a.download='b3lab-operacoes.csv';a.click();URL.revokeObjectURL(a.href)};
const now=new Date(),start=new Date();start.setFullYear(now.getFullYear()-3);$('startDate').value=start.toISOString().slice(0,10);$('endDate').value=now.toISOString().slice(0,10);loadCatalog();
