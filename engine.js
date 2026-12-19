/* FXT1 engine - Scalping Classico XAU/USD - v1.0.0 (parametri provvisori da calibrare con il CSV) */
const STRATEGIES={FXT1:{id:'FXT1',version:'1.0.0',name:'Scalping Classico',
 p:{tfDefault:20,atrN:14,minLeg:25,legBars:18,wick:.35,seqRun:3,zoneBars:24,zone:.25,impBody:1.3,impZone:.2,
    emaN:20,retrMin:.2,retrMax:.6,tp:[9.3,11.6,15.8],slPad:.25,slMin:7,slMax:18,h0:1,h1:14,fwd:60}}};

function parseCSV(text){
  const lines=text.replace(/\r/g,'').split('\n').filter(l=>l.trim());
  const out=[];
  for(const ln of lines){
    const d=ln.indexOf('\t')>=0?'\t':ln.indexOf(';')>=0?';':',';
    const c=ln.split(d).map(x=>x.trim().replace(/^"|"$/g,''));
    let ds,tm,k;
    const m1=c[0].match(/^(\d{4})[.\-\/](\d{2})[.\-\/](\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
    if(!m1)continue;
    let H=0,M=0;
    if(m1[4]!==undefined){H=+m1[4];M=+m1[5];k=1;}
    else{const m2=(c[1]||'').match(/^(\d{2}):(\d{2})/);if(!m2)continue;H=+m2[1];M=+m2[2];k=2;}
    const o=parseFloat(c[k].replace(',','.')),h=parseFloat(c[k+1].replace(',','.')),l=parseFloat(c[k+2].replace(',','.')),cl=parseFloat(c[k+3].replace(',','.'));
    if(![o,h,l,cl].every(isFinite))continue;
    out.push({t:Date.UTC(+m1[1],+m1[2]-1,+m1[3],H,M),o,h,l,c:cl});
  }
  out.sort((a,b)=>a.t-b.t);
  return out;
}
function aggregate(bars,tf){
  if(tf<=1)return bars.slice();
  const ms=tf*60000,res=[];let cur=null;
  for(const b of bars){
    const k=Math.floor(b.t/ms)*ms;
    if(!cur||cur.t!==k){if(cur)res.push(cur);cur={t:k,o:b.o,h:b.h,l:b.l,c:b.c};}
    else{if(b.h>cur.h)cur.h=b.h;if(b.l<cur.l)cur.l=b.l;cur.c=b.c;}
  }
  if(cur)res.push(cur);
  return res;
}
function atr(b,i,n){
  if(i<n)return null;let s=0;
  for(let j=i-n+1;j<=i;j++){const pc=b[j-1].c;s+=Math.max(b[j].h-b[j].l,Math.abs(b[j].h-pc),Math.abs(b[j].l-pc));}
  return s/n;
}
function ema(b,i,n){
  const k=2/(n+1);let e=b[Math.max(0,i-n*3)].c;
  for(let j=Math.max(0,i-n*3)+1;j<=i;j++)e=b[j].c*k+e*(1-k);
  return e;
}
/* valuta la barra chiusa i. Restituisce verdetto e checklist */
function evaluate(b,i,P){
  P=P||STRATEGIES.FXT1.p;
  const need=Math.max(P.zoneBars,P.legBars,P.emaN*3)+2;
  const r={verdict:'WAIT',setup:null,checks:[],reason:'',i};
  if(i<need){r.reason='w_data';return r;}
  const x=b[i],hr=new Date(x.t).getUTCHours();
  const A=atr(b,i,P.atrN);
  const rng=x.h-x.l||1e-9,body=Math.abs(x.c-x.o),bull=x.c>x.o,bear=x.c<x.o;
  const up=x.h-Math.max(x.o,x.c),lo=Math.min(x.o,x.c)-x.l;
  let hi24=-1e9,lo24=1e9;
  for(let j=i-P.zoneBars+1;j<=i;j++){if(b[j].h>hi24)hi24=b[j].h;if(b[j].l<lo24)lo24=b[j].l;}
  const pos=(x.c-lo24)/((hi24-lo24)||1e-9);
  // gamba: massimo/minimo nelle ultime legBars e movimento prima di esso
  let hiI=i,loI=i;
  for(let j=i-P.legBars+1;j<=i;j++){if(b[j].h>=b[hiI].h)hiI=j;if(b[j].l<=b[loI].l)loI=j;}
  let minBefore=1e9,maxBefore=-1e9;
  for(let j=i-P.legBars+1;j<=hiI;j++)if(b[j].l<minBefore)minBefore=b[j].l;
  for(let j=i-P.legBars+1;j<=loI;j++)if(b[j].h>maxBefore)maxBefore=b[j].h;
  const legUp=b[hiI].h-minBefore,legDn=maxBefore-b[loI].l;
  // candele consecutive dello stesso colore prima dell'ultima
  let runUp=0,runDn=0;
  for(let j=i-1;j>i-8&&j>0;j--){if(b[j].c>b[j].o&&runDn===0)runUp++;else break;}
  for(let j=i-1;j>i-8&&j>0;j--){if(b[j].c<b[j].o&&runUp===0)runDn++;else break;}
  // impulso in corso
  const impUp=bull&&body>=P.impBody*A&&(x.c-x.l)/rng>=1-P.impZone;
  const impDn=bear&&body>=P.impBody*A&&(x.h-x.c)/rng>=1-P.impZone;
  const inWin=hr>=P.h0&&hr<P.h1;
  const C=(k,ok)=>r.checks.push({k,ok:!!ok});
  C('c_win',inWin);
  C('c_atr',A>(P.atrMin===undefined?0.5:P.atrMin));
  // Setup A: SELL esaurimento in alto
  const rejA=bear&&(up/rng>=P.wick||runUp>=P.seqRun);
  const a_ok=legUp>=P.minLeg&&pos>=1-P.zone&&rejA&&!impUp;
  // Setup B: BUY esaurimento in basso
  const rejB=bull&&(lo/rng>=P.wick||runDn>=P.seqRun);
  const b_ok=legDn>=P.minLeg&&pos<=P.zone&&rejB&&!impDn;
  // Setup C: continuazione
  const e0=ema(b,i,P.emaN),e1=ema(b,i-5,P.emaN);
  let c_dir=null,retr=0;
  if(e0-e1>0.2*A){ // trend su
    let L=i-12;for(let j=i-12;j<=i;j++)if(b[j].l<b[L].l)L=j;
    let H=L;for(let j=L;j<=i;j++)if(b[j].h>b[H].h)H=j;
    const imp=b[H].h-b[L].l;let mn=1e9;for(let j=H+1;j<=i;j++)if(b[j].l<mn)mn=b[j].l;
    if(H<i&&imp>=1.5*A&&mn<1e9){retr=(b[H].h-mn)/imp;if(retr>=P.retrMin&&retr<=P.retrMax&&bull&&x.c>b[i-1].h)c_dir='BUY';}
  }else if(e1-e0>0.2*A){
    let H=i-12;for(let j=i-12;j<=i;j++)if(b[j].h>b[H].h)H=j;
    let L=H;for(let j=H;j<=i;j++)if(b[j].l<b[L].l)L=j;
    const imp=b[H].h-b[L].l;let mx=-1e9;for(let j=L+1;j<=i;j++)if(b[j].h>mx)mx=b[j].h;
    if(L<i&&imp>=1.5*A&&mx>-1e9){retr=(mx-b[L].l)/imp;if(retr>=P.retrMin&&retr<=P.retrMax&&bear&&x.c<b[i-1].l)c_dir='SELL';}
  }
  let dir=null,setup=null;
  if(a_ok){dir='SELL';setup='A';}else if(b_ok){dir='BUY';setup='B';}else if(c_dir){dir=c_dir;setup='C';}
  C('c_leg',dir==='SELL'&&setup==='A'?legUp>=P.minLeg:dir==='BUY'&&setup==='B'?legDn>=P.minLeg:setup==='C');
  C('c_rej',setup==='A'?rejA:setup==='B'?rejB:setup==='C');
  C('c_zone',setup==='A'?pos>=1-P.zone:setup==='B'?pos<=P.zone:setup==='C'?retr>=P.retrMin&&retr<=P.retrMax:false);
  C('c_imp',!(impUp||impDn));
  if(!dir){r.reason=impUp||impDn?'w_imp':(pos>.25&&pos<.75?'w_mid':'w_none');return r;}
  if(!inWin){r.reason='w_win';r.setup=setup;r.dirHint=dir;return r;}
  if(!(A>(P.atrMin===undefined?0.5:P.atrMin))){r.reason='w_atr';return r;}
  const sgn=dir==='BUY'?1:-1,entry=x.c;
  let sl=dir==='BUY'?x.l-P.slPad*A:x.h+P.slPad*A;
  let d=Math.abs(entry-sl);d=Math.min(P.slMax,Math.max(P.slMin,d));
  sl=entry-sgn*d;
  r.verdict=dir;r.setup=setup;r.entry=entry;r.sl=sl;r.slDist=d;r.tp=P.tp.map(v=>entry+sgn*v);r.reason='r'+setup;r.atr=A;
  return r;
}
/* backtest sul dataset: TP1 prima di SL */
function backtest(b,P){
  P=P||STRATEGIES.FXT1.p;
  const s={n:0,tp1:0,sl:0,open:0,bySetup:{A:{n:0,w:0},B:{n:0,w:0},C:{n:0,w:0}},sumSL:0,sumR:0};
  let i=Math.max(P.zoneBars,P.legBars,P.emaN*3)+2;
  while(i<b.length-1){
    const r=evaluate(b,i,P);
    if(r.verdict==='WAIT'){i++;continue;}
    const sgn=r.verdict==='BUY'?1:-1;let res=0,j=i+1;
    for(;j<b.length&&j<=i+P.fwd;j++){
      const hitSL=sgn>0?b[j].l<=r.sl:b[j].h>=r.sl,hitTP=sgn>0?b[j].h>=r.tp[0]:b[j].l<=r.tp[0];
      if(hitSL){res=-1;break;}if(hitTP){res=1;break;}
    }
    s.n++;s.bySetup[r.setup].n++;s.sumSL+=r.slDist;
    if(res===1){s.tp1++;s.bySetup[r.setup].w++;s.sumR+=P.tp[0]/r.slDist;}
    else if(res===-1){s.sl++;s.sumR-=1;}else s.open++;
    i=Math.max(j,i+1);
  }
  s.rate=s.n-s.open>0?s.tp1/(s.n-s.open):0;
  s.avgSL=s.n?s.sumSL/s.n:0;
  s.be=s.n?s.avgSL/(s.avgSL+P.tp[0]):0;
  s.expR=s.n-s.open>0?s.sumR/(s.n-s.open):0;
  return s;
}
if(typeof module!=='undefined')module.exports={STRATEGIES,parseCSV,aggregate,evaluate,backtest};
