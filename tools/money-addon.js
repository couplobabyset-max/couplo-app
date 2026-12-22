/* ===== Couplo Money add-on START (ERP: expenses, bank statements, profit) - built from tools/money-addon.js + tools/money-parse.js ===== */
/* Who: the owner, and staff whose "Money" tab is ticked in Staff. Data sits in the same secure database as Stock.
   A bank statement PDF is opened here in the browser with the password typed each time; the password and the PDF are
   never saved or sent anywhere. Only the rows (date, amount, details) are sent. */
const MON_GRP={A:'Money in',B:'Stock & production',C:'Salary',D:'Ads & content',E:'Common expense',F:'Gold loan',X:'Owner personal',T:'Transfers between own accounts'};
let MNY={ym:null,data:null,view:'sum',filter:'all',acc:'',busy:false,preview:null};
const mnyRange=ym=>{const [y,m]=ym.split('-').map(Number),last=new Date(y,m,0).getDate();return{from:ym+'-01',to:ym+'-'+String(last).padStart(2,'0')}};
async function mnyApi(action,extra){
  const r=await fetch(STOCK_API,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,adminPin:stkToken(),...mnyRange(MNY.ym||ymOf(new Date())),...(extra||{})})});
  const j=await r.json();if(!j.ok)throw new Error(j.error||'Could not reach the server');return j;
}
function viewMoney(){
  if(!MNY.ym){MNY.ym=ymOf(new Date())}
  const root=el('div',{style:'display:flex;flex-direction:column;gap:12px;max-width:760px'});
  MNY.root=root;mnyDraw();
  if(!MNY.data||MNY.data._ym!==MNY.ym)mnyLoad();
  return[root];
}
async function mnyLoad(){
  MNY.busy=true;mnyDraw();
  try{const j=await mnyApi('moneyOverview');j._ym=MNY.ym;MNY.data=j}catch(e){toast(e.message);MNY.err=e.message}
  MNY.busy=false;mnyDraw();
}
const mnyCat=id=>(MNY.data&&MNY.data.categories||[]).find(c=>c.id===id);
const mnyAcc=id=>(MNY.data&&MNY.data.accounts||[]).find(a=>a.id===Number(id));
const mnyIsExp=e=>{const c=mnyCat(e.category_id);return e.dir==='out'&&(!c||!['T','X'].includes(c.grp))};
function mnyDraw(){
  const R=MNY.root;if(!R)return;
  const [y,m]=MNY.ym.split('-').map(Number);
  const step=n=>{const d=new Date(y,m-1+n,1);MNY.ym=ymOf(d);MNY.data=null;MNY.preview=null;mnyDraw();mnyLoad()};
  const head=el('div',{class:'toolbar',style:'display:flex;align-items:center;gap:8px;flex-wrap:wrap'},
    el('button',{class:'btn',type:'button',text:'‹',disabled:MNY.ym<='2026-12',onclick:()=>step(-1)}),
    el('b',{style:'font-size:18px;min-width:110px;text-align:center',text:MON[m-1]+' '+y}),
    el('button',{class:'btn',type:'button',text:'›',disabled:MNY.ym>=ymOf(new Date()),onclick:()=>step(1)}),
    el('span',{style:'flex:1'}),
    el('button',{class:'btn primary',type:'button',text:'+ Add expense',onclick:()=>mnyEntrySheet(null)}));
  const behind=MNY.data?mnyCover().filter(c=>c.miss!==0).length:0;
  const tabs=el('nav',{class:'tabs'},...[['sum','Summary'],['out','Cash out'],['day','Day check'],['list','Entries'],['up','Upload statement'+(behind?' ('+behind+')':'')],['set','Settings']].map(([v,t])=>
    el('button',{type:'button','aria-selected':String(MNY.view===v),text:t,onclick:()=>{MNY.view=v;mnyDraw()}})));
  const body=el('div',{style:'display:flex;flex-direction:column;gap:12px'});
  R.replaceChildren(head,tabs,body);
  if(!MNY.data){body.append(el('div',{class:'empty',text:MNY.busy?'Loading money…':(MNY.err||'Could not load')}));return}
  if(MNY.view==='sum')body.append(...mnySummary());
  else if(MNY.view==='out')body.append(...mnyOut());
  else if(MNY.view==='list')body.append(...mnyList());
  else if(MNY.view==='up')body.append(...mnyUpload());
  else if(MNY.view==='day')body.append(...mnyDays());
  else body.append(...mnySettings());
}
function mnyBar(v,max){const p=max>0?Math.min(100,Math.round(v/max*100)):0;return el('div',{style:'height:6px;background:var(--sunk);border-radius:4px;overflow:hidden'},el('div',{style:`height:100%;width:${p}%;background:${v>max?'#c0392b':'var(--accent)'}`}))}
function mnySummary(){
  const E=MNY.data.entries,cats=MNY.data.categories;
  const spent=E.filter(mnyIsExp).reduce((a,e)=>a+Number(e.amount),0);
  const got=E.filter(e=>e.dir==='in'&&(mnyCat(e.category_id)||{}).grp==='A').reduce((a,e)=>a+Number(e.amount),0);
  const untag=E.filter(e=>!e.category_id).length;
  const tile=(l,v,c,click)=>el('div',{class:'panel',style:'flex:1;min-width:140px;gap:4px;'+(click?'cursor:pointer':''),onclick:click||null},el('span',{class:'hint',style:'font-size:13px',text:l}),el('b',{style:`font-size:22px;color:${c||'inherit'}`,text:v}));
  const out=[el('div',{style:'display:flex;gap:10px;flex-wrap:wrap'},
    tile('Spent this month ›',rs(spent),'#B3261E',()=>{MNY.view='out';mnyDraw()}),tile('Sales received',rs(got),'#1e7e4a'),tile('Profit (received − spent)',(got-spent<0?'−':'')+rs(Math.abs(got-spent)),got-spent>=0?'#1e7e4a':'#B3261E'),
    ...(untag?[tile('Not tagged yet',untag+' rows','#b4690e',()=>{MNY.view='list';MNY.filter='tag';mnyDraw()})]:[]))];
  if(untag)out.push(el('p',{class:'hint',text:'Profit is only right once every row has a tag. Tap "Not tagged yet".'}));
  {const late=mnyCover().filter(c=>c.miss!==0);if(late.length)out.unshift(el('button',{type:'button',class:'btn',style:'text-align:left;background:#FBEBD0;color:#6B3F00;border-color:#E3A21A',
    text:'📄 Statements to upload: '+late.map(c=>c.a.name+' '+(c.miss<0?'(none yet)':'('+c.miss+(c.miss===1?' day)':' days)'))).join(' · ')+' · tap to upload',onclick:()=>{MNY.view='up';mnyDraw()}}))}
  const byCat={};E.forEach(e=>{if(e.dir!=='out')return;const k=e.category_id||'_';byCat[k]=(byCat[k]||0)+Number(e.amount)});
  ['B','C','D','E','F'].forEach(g=>{
    const cs=cats.filter(c=>c.grp===g&&c.kind==='out');
    const tot=cs.reduce((a,c)=>a+(byCat[c.id]||0),0),bud=cs.reduce((a,c)=>a+Number(c.budget||0),0);
    const p=el('div',{class:'panel',style:'gap:8px'},el('div',{style:'display:flex;justify-content:space-between;gap:8px'},el('h3',{text:g+' · '+MON_GRP[g]}),el('b',{text:rs(tot)+(bud?' of '+rs(bud):'')})));
    if(bud)p.append(mnyBar(tot,bud));
    cs.filter(c=>byCat[c.id]||Number(c.budget)).forEach(c=>{const v=byCat[c.id]||0,b=Number(c.budget||0);
      p.append(el('div',{style:'display:flex;flex-direction:column;gap:3px;font-size:14px'},el('div',{style:'display:flex;justify-content:space-between;gap:8px'},el('span',{text:c.name}),el('span',{style:v>b&&b?'color:#c0392b;font-weight:600':'',text:rs(v)+(b?' / '+rs(b):'')})),b?mnyBar(v,b):''))});
    if(!tot&&!bud)p.append(el('span',{class:'hint',text:'Nothing yet'}));
    out.push(p);
  });
  const per=byCat.personal||0,un=byCat._||0;
  if(per||un)out.push(el('div',{class:'panel',style:'gap:6px;font-size:14px'},per?el('div',{text:'Owner personal (not counted as business expense): '+rs(per)}):'',un?el('div',{style:'color:#b4690e',text:'Money out not tagged yet: '+rs(un)}):''));
  /* each account: money out and in this month */
  const acc=MNY.data.accounts.filter(a=>a.active);
  if(acc.length)out.push(el('div',{class:'panel',style:'gap:6px'},el('h3',{text:'By account'}),...acc.map(a=>{
    const o=E.filter(e=>e.account_id===a.id&&e.dir==='out').reduce((s,e)=>s+Number(e.amount),0),i=E.filter(e=>e.account_id===a.id&&e.dir==='in').reduce((s,e)=>s+Number(e.amount),0);
    const last=E.filter(e=>e.account_id===a.id&&e.balance!=null)[0];
    return el('div',{style:'display:flex;justify-content:space-between;gap:8px;font-size:14px;flex-wrap:wrap'},el('b',{text:a.name}),el('span',{text:'Out '+rs(o)+' · In '+rs(i)+(last?' · Bal '+rs(last.balance):'')}))})));
  return out;
}
/* ---- Cash out: every rupee that went out, grouped by what it was for / day / who / account; tap a group to see its rows ---- */
let MOUT={by:'cat',from:'',to:'',q:'',open:new Set()};
function mnyOut(){
  const R=mnyRange(MNY.ym),t=ymd(new Date());
  if(MOUT.ym!==MNY.ym)Object.assign(MOUT,{ym:MNY.ym,from:R.from,to:R.to,open:new Set()});
  const inRange=MNY.data.entries.filter(e=>e.dir==='out'&&e.txn_date>=MOUT.from&&e.txn_date<=MOUT.to);
  const sum=L=>L.reduce((a,e)=>a+Number(e.amount),0),grp=e=>e.category_id?(mnyCat(e.category_id)||{}).grp:'';
  const btn=(on,x,f)=>el('button',{type:'button','aria-selected':String(on),text:x,onclick:f});
  const setR=(a,b)=>{MOUT.from=a;MOUT.to=b;mnyDraw()};
  const date=k=>{const i=el('input',{type:'date',value:MOUT[k],min:R.from,max:R.to,'aria-label':k==='from'?'From date':'To date',style:'flex:1;min-width:130px;padding:9px;border-radius:10px;border:1px solid var(--line);font:15px var(--f-body);background:var(--surface);color:var(--ink)'});
    i.onchange=()=>{if(!i.value)return;MOUT[k]=i.value;if(MOUT.from>MOUT.to)MOUT[k==='from'?'to':'from']=i.value;mnyDraw()};return i};
  const cur=MNY.ym===ymOf(new Date()),wk=addDays(t,-6)<R.from?R.from:addDays(t,-6),yd=addDays(t,-1);
  const out=[el('nav',{class:'tabs'},btn(MOUT.from===R.from&&MOUT.to===R.to,'Whole month',()=>setR(R.from,R.to)),
      ...(cur?[btn(MOUT.from===t&&MOUT.to===t,'Today',()=>setR(t,t)),...(yd>=R.from?[btn(MOUT.from===yd&&MOUT.to===yd,'Yesterday',()=>setR(yd,yd))]:[]),btn(MOUT.from===wk&&MOUT.to===t&&wk!==t,'Last 7 days',()=>setR(wk,t))]:[])),
    el('div',{style:'display:flex;gap:8px;align-items:center;flex-wrap:wrap'},date('from'),el('span',{text:'to'}),date('to'))];
  /* the parts below always add up to the total */
  const part=(l,L,c,f)=>L.length?el('div',{style:'display:flex;justify-content:space-between;gap:8px;font-size:14px;'+(c?'color:'+c+';font-weight:600;':'')+(f?'cursor:pointer':''),onclick:f||null},el('span',{text:l}),el('span',{class:'mono',text:rs(sum(L))})):'';
  const un=inRange.filter(e=>!e.category_id);
  out.push(el('div',{class:'panel',style:'gap:6px'},el('span',{class:'hint',style:'font-size:13px;margin:0',text:'Total cash out · '+inRange.length+' payments'}),el('b',{style:'font-size:28px;color:#B3261E',text:rs(sum(inRange))}),
    part('Business expense',inRange.filter(e=>e.category_id&&!['X','T'].includes(grp(e)))),part('Owner personal',inRange.filter(e=>grp(e)==='X')),part('Transfer between own accounts (not an expense)',inRange.filter(e=>grp(e)==='T')),
    part('Not tagged yet ('+un.length+') · tap to tag',un,'#b4690e',()=>{MNY.view='list';MNY.filter='tag';MNY.acc='';mnyDraw()})));
  const box=el('div',{style:'display:flex;flex-direction:column;gap:10px'});
  const name=e=>e.party||e.note||(e.bank_text||'').slice(0,40)||'—';
  const G={cat:e=>e.category_id||'',day:e=>e.txn_date,who:e=>(e.party||'').trim().toLowerCase(),acc:e=>String(e.account_id||'')};
  const title={cat:(k)=>k?(mnyCat(k)||{name:k}).name:'Not tagged yet',day:k=>new Date(k+'T00:00').toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short'}),who:(k,L)=>k?L[0].party:'No name',acc:k=>k?(mnyAcc(k)||{name:'Account'}).name:'Cash'};
  let shown=inRange;
  const draw=()=>{
    const q=MOUT.q.trim().toLowerCase(),all=sum(inRange);
    shown=!q?inRange:inRange.filter(e=>[e.party,e.note,e.bank_text,title.cat(e.category_id||''),String(Number(e.amount))].join(' ').toLowerCase().includes(q));
    const g={};shown.forEach(e=>{const k=G[MOUT.by](e);(g[k]=g[k]||[]).push(e)});
    const keys=Object.keys(g).sort((a,b)=>MOUT.by==='day'?(a<b?1:-1):sum(g[b])-sum(g[a]));
    box.replaceChildren(...(q?[el('b',{style:'font-size:14px',text:shown.length+' found · '+rs(sum(shown))})]:[]),...keys.map(k=>{const L=g[k],id=MOUT.by+'|'+k,on=!!q||MOUT.open.has(id),v=sum(L);
      const p=el('div',{class:'panel',style:'gap:0;padding:4px 12px'},el('button',{type:'button','aria-expanded':String(on),style:'all:unset;cursor:pointer;display:flex;flex-direction:column;gap:6px;padding:10px 0',onclick:()=>{MOUT.open.has(id)?MOUT.open.delete(id):MOUT.open.add(id);draw()}},
        el('div',{style:'display:flex;justify-content:space-between;gap:8px'},el('b',{style:'min-width:0;overflow-wrap:anywhere;'+(MOUT.by==='cat'&&!k?'color:#b4690e':''),text:(on?'▾ ':'▸ ')+title[MOUT.by](k,L)}),el('b',{class:'mono',style:'white-space:nowrap',text:rs(v)})),
        mnyBar(v,all),el('span',{style:'font-size:12px;color:var(--muted)',text:L.length+(L.length===1?' payment':' payments')+' · '+(all?Math.round(v/all*100):0)+'% of cash out'})));
      if(on)L.slice().sort((a,b)=>a.txn_date<b.txn_date?1:a.txn_date>b.txn_date?-1:b.id-a.id).forEach(e=>{const c=mnyCat(e.category_id),ac=mnyAcc(e.account_id);
        p.append(el('button',{type:'button',onclick:()=>mnyEntrySheet(e),style:'all:unset;cursor:pointer;display:flex;gap:10px;align-items:center;padding:9px 0;border-top:1px solid var(--line)'},
          el('div',{style:'flex:1;min-width:0'},el('div',{style:'font-weight:600;font-size:14px;overflow-wrap:anywhere',text:name(e)}),
            el('div',{style:'font-size:12px;color:var(--muted)',text:[dm(e.txn_date),c?c.name:'Not tagged',ac?ac.name:'Cash'].join(' · ')}),e.note&&e.party?el('div',{style:'font-size:13px',text:'📝 '+e.note}):''),
          el('b',{class:'mono',style:'white-space:nowrap;font-size:14px',text:rs(e.amount)})))});
      return p}));
    if(!keys.length)box.append(el('div',{class:'empty',text:q?'Nothing found.':'No money went out in these dates.'}));
  };
  const s=el('input',{type:'search',value:MOUT.q,placeholder:'Search name, note or amount',style:'flex:1;min-width:170px;padding:10px 12px;border-radius:10px;border:1px solid var(--line);font:16px var(--f-body);background:var(--surface);color:var(--ink)'});
  s.oninput=()=>{MOUT.q=s.value;draw()};
  out.push(el('nav',{class:'tabs'},...[['cat','By tag'],['day','By day'],['who','Paid to'],['acc','By account']].map(([k,x])=>btn(MOUT.by===k,x,()=>{MOUT.by=k;mnyDraw()}))),
    el('div',{style:'display:flex;gap:8px;flex-wrap:wrap'},s,el('button',{class:'btn',type:'button',text:'🖨 Print',onclick:()=>mnyPrint('',shown,'Couplo cash out · '+dm(MOUT.from)+' to '+dm(MOUT.to))})),box);
  draw();
  return out;
}
function mnyList(){
  const E=MNY.data.entries;
  const f=MNY.filter,a=MNY.acc;
  const rows=E.filter(e=>(f==='all'||(f==='tag'&&!e.category_id)||(f==='out'&&e.dir==='out')||(f==='in'&&e.dir==='in'))&&(!a||String(e.account_id)===a));
  const chip=(v,t)=>el('button',{type:'button','aria-selected':String(f===v),text:t,onclick:()=>{MNY.filter=v;mnyDraw()}});
  const accSel=el('select',{style:'padding:8px;border-radius:10px;border:1px solid var(--line);background:var(--surface);color:var(--ink)'},el('option',{value:'',text:'All accounts'}),...MNY.data.accounts.map(x=>{const o=el('option',{value:String(x.id),text:x.name});if(String(x.id)===a)o.selected=true;return o}),el('option',{value:'null',text:'Cash / no account'}));
  accSel.onchange=()=>{MNY.acc=accSel.value;mnyDraw()};
  const out=[el('div',{style:'display:flex;gap:8px;flex-wrap:wrap;align-items:center'},el('nav',{class:'tabs'},chip('all','All'),chip('tag','To tag ('+E.filter(e=>!e.category_id).length+')'),chip('out','Out'),chip('in','In')),accSel,
    el('button',{class:'btn',type:'button',text:'🖨 Print',onclick:()=>mnyPrint(a)}))];
  if(!rows.length){out.push(el('div',{class:'empty',text:f==='tag'?'Everything is tagged 👍':'No entries for this month yet. Add one or upload a statement.'}));return out}
  const days={};rows.forEach(e=>(days[e.txn_date]=days[e.txn_date]||[]).push(e));
  Object.keys(days).sort().reverse().forEach(d=>{
    const L=days[d],o=L.filter(mnyIsExp).reduce((s,e)=>s+Number(e.amount),0),i=L.filter(e=>e.dir==='in').reduce((s,e)=>s+Number(e.amount),0);
    const dt=new Date(d+'T00:00');
    const p=el('div',{class:'panel',style:'gap:0;padding:8px 12px'},el('div',{style:'display:flex;justify-content:space-between;padding:4px 0 8px;font-size:13px;color:var(--muted);font-weight:600'},
      el('span',{text:dt.toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short'})}),el('span',{text:(o?'Spent '+rs(o):'')+(o&&i?' · ':'')+(i?'In '+rs(i):'')})));
    L.forEach(e=>{const c=mnyCat(e.category_id),ac=mnyAcc(e.account_id);
      p.append(el('button',{type:'button',onclick:()=>mnyEntrySheet(e),style:'all:unset;cursor:pointer;display:flex;gap:10px;align-items:center;padding:9px 0;border-top:1px solid var(--line)'},
        el('div',{style:'flex:1;min-width:0'},
          el('div',{style:'font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis',text:e.party||e.note||(e.bank_text||'').slice(0,40)||'—'}),
          el('div',{style:'font-size:12px;color:var(--muted);display:flex;gap:6px;flex-wrap:wrap;margin-top:2px'},
            c?el('span',{style:'background:var(--accent-soft);color:var(--ink);padding:1px 8px;border-radius:999px',text:c.name}):el('span',{style:'background:#FBEBD0;color:#6B3F00;padding:1px 8px;border-radius:999px;font-weight:600',text:'Tag it'}),
            el('span',{text:ac?ac.name:'Cash'}),e.source==='manual'?el('span',{text:'by '+e.by_name}):''),
          e.note&&e.party?el('div',{style:'font-size:13px;margin-top:2px',text:'📝 '+e.note}):''),
        el('b',{style:`white-space:nowrap;color:${e.dir==='in'?'#1e7e4a':'inherit'}`,text:(e.dir==='in'?'+ ':'')+rs(e.amount)})))});
    out.push(p);
  });
  return out;
}
/* add / rename / hide a category (owner only): saved by the small money-cat function, which checks the PIN through stock-api */
async function mnyCatSave(category){
  const r=await fetch(STOCK_API.replace('stock-api','money-cat'),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({adminPin:stkToken(),category})});
  const j=await r.json();if(!j.ok)throw new Error(j.error||'Could not save');MNY.data.categories=j.categories;return j.id;
}
function mnyCatForm(c,dir,onDone,onClose){
  let grp=c?c.grp:null;const groups=dir==='in'?['A']:dir==='out'?['B','C','D','E','F','X']:['B','C','D','E','F','X','A'];if(groups.length===1)grp=groups[0];
  const n=el('input',{value:c?c.name:'',maxlength:'60',placeholder:'Category name, e.g. Packing tape','aria-label':'Category name',style:'width:100%;box-sizing:border-box;padding:12px;border-radius:12px;border:1px solid var(--line);font:16px var(--f-body);background:var(--surface);color:var(--ink)'});
  const act=el('input',{type:'checkbox',style:'width:20px;height:20px;margin:0'});act.checked=!c||c.active;
  const gBox=el('div',{style:'display:flex;gap:6px;flex-wrap:wrap'});
  const drawG=()=>gBox.replaceChildren(...groups.map(g=>el('button',{type:'button','aria-pressed':String(g===grp),text:MON_GRP[g],onclick:()=>{grp=g;drawG()},
    style:`font:600 13px var(--f-body);padding:8px 12px;border-radius:10px;cursor:pointer;border:1px solid ${g===grp?'var(--accent)':'var(--line)'};background:${g===grp?'var(--accent)':'var(--surface)'};color:${g===grp?'var(--accent-ink)':'var(--ink)'}`})));drawG();
  const save=el('button',{class:'btn primary',type:'button',text:c?'Save':'Add category',onclick:async()=>{
    if(!n.value.trim()){toast('Type a category name');n.focus();return}
    if(!grp){toast('Pick a group');return}
    save.disabled=true;
    try{const id=await mnyCatSave({id:c&&c.id,name:n.value,grp,active:act.checked});toast(c?'Saved':'Category added');onDone(id)}
    catch(e){toast(e.message);save.disabled=false}}});
  setTimeout(()=>n.focus(),50);
  return el('div',{style:'display:flex;flex-direction:column;gap:10px'},n,
    c?el('span',{class:'hint',style:'font-size:13px;margin:0',text:'Group: '+(MON_GRP[c.grp]||c.grp)}):groups.length>1?el('div',{style:'display:flex;flex-direction:column;gap:6px'},el('b',{style:'font-size:13px;color:var(--muted)',text:'Which group?'}),gBox):'',
    c?el('label',{style:'display:flex;gap:10px;align-items:center;font-size:14px'},act,'In use (untick to hide it from new entries)'):'',
    el('div',{class:'row'},el('button',{class:'btn',type:'button',text:'Cancel',onclick:onClose}),save));
}
const mnyCatSheet=c=>openOv(el('h2',{text:c?'Edit category':'New category'}),mnyCatForm(c,'',()=>{closeOv();mnyDraw()},closeOv));
/* category buttons, grouped like Cash split */
function mnyCatPicker(dir,cur,onPick){
  const box=el('div',{style:'display:flex;flex-direction:column;gap:8px'});
  const cats=MNY.data.categories.filter(c=>c.active&&(dir==='in'?(c.kind==='in'||c.kind==='move'):(c.kind==='out'||c.kind==='move')));
  const groups=[...new Set(cats.map(c=>c.grp))];
  groups.forEach(g=>{box.append(el('div',{style:'font-size:12px;color:var(--muted);font-weight:600',text:MON_GRP[g]||g}),
    el('div',{style:'display:flex;flex-wrap:wrap;gap:6px'},...cats.filter(c=>c.grp===g).map(c=>el('button',{type:'button',text:c.name,
      style:`font:600 13px var(--f-body);padding:8px 12px;border-radius:999px;cursor:pointer;border:1px solid ${c.id===cur?'var(--accent)':'var(--line)'};background:${c.id===cur?'var(--accent)':'var(--surface)'};color:${c.id===cur?'var(--accent-ink)':'var(--ink)'}`,
      onclick:()=>onPick(c.id)}))))});
  if(!mgrAccess){const w=el('div'),add=()=>w.replaceChildren(el('button',{type:'button',class:'btn',style:'border-style:dashed;padding:8px 14px;font-size:13px',text:'+ New category',onclick:()=>
    w.replaceChildren(el('div',{style:'border:1px solid var(--line);border-radius:12px;padding:12px;color:var(--ink)'},mnyCatForm(null,dir,id=>onPick(id),add)))}));add();box.append(w)}
  return box;
}
function mnyEntrySheet(e){
  const bank=e&&e.source==='statement',isNew=!e;
  const st={dir:e?e.dir:'out',cat:e?e.category_id:null,acc:e?e.account_id:(MNY.data.accounts.find(a=>a.active)||{}).id||null};
  const inp=(v,type,ph)=>el('input',{type:type||'text',value:v==null?'':v,placeholder:ph||'',style:'width:100%;box-sizing:border-box;padding:12px;border-radius:12px;border:1px solid var(--line);font:16px var(--f-body);background:var(--surface);color:var(--ink)'});
  const amt=inp(e?e.amount:'','number','₹ Amount');amt.inputMode='decimal';
  const dt=inp(e?e.txn_date:ymd(new Date()),'date');
  const party=inp(e?e.party:'','text',st.dir==='in'?'Received from':'Paid to (shop / person)');
  const note=inp(e?e.note:'','text','What was it for? e.g. Boots 50 pcs, Jaseera salary');
  const recent=[...new Set(MNY.data.entries.map(x=>x.note).filter(Boolean))].slice(0,6);
  const noteChips=el('div',{style:'display:flex;flex-wrap:wrap;gap:6px'},...recent.map(t=>el('button',{type:'button',text:t,style:'font:13px var(--f-body);padding:6px 10px;border-radius:999px;border:1px dashed var(--line);background:var(--surface);color:var(--ink);cursor:pointer',onclick:()=>{note.value=t}})));
  const sup=el('select',{style:'width:100%;padding:12px;border-radius:12px;border:1px solid var(--line);background:var(--surface);color:var(--ink);font:15px var(--f-body)'},el('option',{value:'',text:'Supplier (optional)'}),
    ...MNY.data.suppliers.map(s=>{const o=el('option',{value:s.id,text:s.name});if(e&&e.supplier_id===s.id)o.selected=true;return o}));
  const same=el('input',{type:'checkbox',style:'width:20px;height:20px;margin:0'});same.checked=true;
  const catBox=el('div'),dirBox=el('div'),accBox=el('div');
  const lab=(t,c)=>el('label',{style:'display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:var(--muted)'},t,c);
  const drawCat=()=>{catBox.replaceChildren(mnyCatPicker(st.dir,st.cat,id=>{st.cat=id;drawCat()}));sup.parentElement&&(sup.parentElement.hidden=!(st.cat&&(mnyCat(st.cat)||{}).grp==='B'))};
  const pill=(on,t,f)=>el('button',{type:'button',text:t,onclick:f,style:`flex:1;font:600 14px var(--f-body);padding:10px;border-radius:12px;cursor:pointer;border:1px solid ${on?'var(--accent)':'var(--line)'};background:${on?'var(--accent)':'var(--surface)'};color:${on?'var(--accent-ink)':'var(--ink)'}`});
  const drawDir=()=>dirBox.replaceChildren(el('div',{style:'display:flex;gap:8px'},pill(st.dir==='out','Money out',()=>{st.dir='out';st.cat=null;drawDir();drawCat()}),pill(st.dir==='in','Money in',()=>{st.dir='in';st.cat=null;drawDir();drawCat()})));
  const drawAcc=()=>accBox.replaceChildren(el('div',{style:'display:flex;gap:6px;flex-wrap:wrap'},...MNY.data.accounts.filter(a=>a.active).map(a=>pill(st.acc===a.id,a.name,()=>{st.acc=a.id;drawAcc()})),pill(!st.acc,'Cash',()=>{st.acc=null;drawAcc()})));
  const kids=[el('h2',{text:isNew?'Add expense':bank?'Bank row':'Edit entry'})];
  if(bank){const ac=mnyAcc(e.account_id);
    kids.push(el('div',{style:'background:var(--sunk);border-radius:12px;padding:10px 12px;font-size:14px;display:flex;flex-direction:column;gap:4px'},
      el('b',{style:`font-size:20px;color:${e.dir==='in'?'#1e7e4a':'inherit'}`,text:(e.dir==='in'?'In ':'Out ')+rs(e.amount)}),
      el('span',{text:new Date(e.txn_date+'T00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})+' · '+(ac?ac.name:'')}),
      el('span',{style:'color:var(--muted);word-break:break-all',text:e.bank_text||''})))}
  else{drawDir();drawAcc();kids.push(dirBox,lab('Amount',amt),lab('Date',dt),lab('Paid from',accBox))}
  kids.push(lab('What was it for?',el('div',{style:'display:flex;flex-direction:column;gap:6px'},note,recent.length?noteChips:'')),el('div',{style:'display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:var(--muted)'},'Category',catBox),lab('Name',party));
  const supWrap=lab('Supplier',sup);kids.push(supWrap);
  if(bank&&e.party)kids.push(el('label',{style:'display:flex;gap:10px;align-items:center;font-size:14px'},same,'Same tag for other untagged rows from "'+e.party+'" (and next uploads)'));
  const save=el('button',{class:'btn primary',type:'button',text:'Save',onclick:async()=>{
    if(!bank&&!(Number(amt.value)>0)){toast('Type the amount');amt.focus();return}
    if(!st.cat&&!bank){toast('Pick a tag');return}
    save.disabled=true;save.textContent='Saving…';
    try{const entry={id:e?e.id:undefined,category_id:st.cat,party:party.value.trim(),note:note.value.trim(),supplier_id:sup.value||null,applySame:bank&&same.checked};
      if(!bank)Object.assign(entry,{dir:st.dir,amount:Number(amt.value),txn_date:dt.value,account_id:st.acc});
      const j=await mnyApi('moneySaveEntry',{entry});j._ym=MNY.ym;MNY.data=j;closeOv();toast('Saved');mnyDraw();
      if(bank&&MNY.filter==='tag'){const nx=MNY.data.entries.find(x=>!x.category_id);if(nx)setTimeout(()=>mnyEntrySheet(nx),150)}}
    catch(err){toast(err.message);save.disabled=false;save.textContent='Save'}}});
  const btns=[el('button',{class:'btn',type:'button',text:'Close',onclick:closeOv}),save];
  if(e&&(!bank||!mgrAccess)){const rm=el('button',{class:'btn danger',type:'button',text:'Remove',onclick:async()=>{
    if(rm.dataset.sure!=='1'){rm.dataset.sure='1';rm.textContent='Tap again to remove';return}
    rm.disabled=true;try{const j=await mnyApi('moneyRemove',{id:e.id});j._ym=MNY.ym;MNY.data=j;closeOv();toast('Removed (kept in history)');mnyDraw()}catch(err){toast(err.message);rm.disabled=false}}});btns.unshift(rm)}
  kids.push(el('div',{class:'row'},...btns));
  openOv(...kids);$('#sheet').style.maxWidth='520px';
  drawCat();supWrap.hidden=!(st.cat&&(mnyCat(st.cat)||{}).grp==='B');
  catBox.addEventListener('click',()=>{supWrap.hidden=!(st.cat&&(mnyCat(st.cat)||{}).grp==='B')});
  if(isNew)setTimeout(()=>amt.focus(),100);
}
/* ---- statement upload: the PDF is read here; password typed each time and forgotten right after ---- */
let PDFJS=null;
function mnyPdfLib(){
  if(PDFJS)return PDFJS;
  PDFJS=new Promise((ok,bad)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js';
    s.onload=()=>{window.pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';ok(window.pdfjsLib)};
    s.onerror=()=>{PDFJS=null;bad(new Error('Could not load the PDF reader. Check the internet.'))};document.head.append(s)});
  return PDFJS;
}
async function mnyReadPdf(file,password){
  const data=new Uint8Array(await file.arrayBuffer());
  if(String.fromCharCode(...data.slice(0,1024)).indexOf('%PDF')<0)throw new Error('This file is not a PDF. Open the bank app, download the statement as PDF and pick that file.');
  const lib=await mnyPdfLib();
  let doc;
  try{doc=await lib.getDocument({data,password:password||undefined,isEvalSupported:false}).promise}
  catch(e){if(e&&e.name==='PasswordException')throw new Error(e.code===2?'Wrong password. Type it again.':'This PDF has a password. Type it and try again.');throw new Error('Could not open this PDF')}
  const pages=[];
  for(let i=1;i<=doc.numPages;i++){const pg=await doc.getPage(i);const tc=await pg.getTextContent();pages.push(tc.items.map(t=>({str:t.str,x:t.transform[4],y:t.transform[5]})))}
  await doc.destroy();
  return parseStatement(pages);
}
/* ---- statement status: for each bank account, the last day its statement covers and the days still to upload ---- */
function mnyCover(){
  const today=ymd(new Date()),day=86400000;
  return MNY.data.accounts.filter(a=>a.active).map(a=>{
    /* last day covered = latest of: upload "to" dates, and bank rows of this month */
    const U=(MNY.data.uploads||[]).filter(u=>u.account_id===a.id);
    const days=U.map(u=>u.to_date).concat(MNY.data.entries.filter(e=>e.account_id===a.id&&e.source==='statement').map(e=>e.txn_date)).filter(Boolean).sort();
    const sv=MNY.data.coverage&&MNY.data.coverage.find(x=>x.account_id===a.id);   /* server: last live bank row across all months */
    const last=sv?sv.last_day||null:(days.length?days[days.length-1]:null);
    const c=sv||{last_upload_at:U[0]&&U[0].created_at,last_upload_by:U[0]&&U[0].by_name};
    const miss=last?Math.max(0,Math.round((new Date(today+'T00:00')-new Date(last+'T00:00'))/day)):-1;
    const next=last?ymd(new Date(new Date(last+'T00:00').getTime()+day)):null;
    return{a,last,miss,next,today,at:c.last_upload_at||null,by:c.last_upload_by||''};
  }).sort((x,y)=>(y.miss<0?999:y.miss)-(x.miss<0?999:x.miss));
}
function mnyCoverPanel(onPick){
  const C=mnyCover();if(!C.length)return null;
  const behind=C.filter(c=>c.miss!==0);
  const p=el('div',{class:'panel',style:'gap:8px'},el('div',{style:'display:flex;justify-content:space-between;align-items:center;gap:8px'},
    el('h3',{text:'Statements to upload'}),el('span',{style:`font-weight:700;font-size:13px;color:${behind.length?'#b4690e':'var(--ok)'}`,text:behind.length?behind.length+' of '+C.length+' accounts behind':'All up to date ✓'})));
  C.forEach(c=>{
    const col=c.miss<0?'#B3261E':c.miss===0?'var(--ok)':c.miss<=2?'#b4690e':'#B3261E';
    const big=c.miss<0?'No statement yet':c.miss===0?'Up to date':c.miss+(c.miss===1?' day':' days')+' to upload';
    const sub=c.miss<0?'Upload the first statement for this account':
      'Statement till '+dm(c.last)+(c.miss>0?' · need '+(c.miss===1?dm(c.next):dm(c.next)+' to '+dm(c.today)):'')+(c.at?' · last upload '+new Date(c.at).toLocaleDateString('en-IN',{day:'numeric',month:'short'})+(c.by?' by '+c.by:''):'');
    p.append(el('button',{type:'button',onclick:onPick?()=>onPick(c.a.id):null,style:`all:unset;${onPick?'cursor:pointer;':''}display:flex;gap:10px;align-items:center;padding:10px 12px;border-radius:12px;background:var(--sunk);border-left:4px solid ${col}`},
      el('div',{style:'flex:1;min-width:0'},el('div',{style:'font-weight:700',text:(c.a.letter?c.a.letter+' · ':'')+c.a.name+(c.a.bank?' ('+String(c.a.bank).trim()+')':'')}),
        el('div',{style:'font-size:12px;color:var(--muted);margin-top:2px',text:sub})),
      el('b',{style:`white-space:nowrap;font-size:14px;color:${col}`,text:big})));
  });
  if(behind.length)p.append(el('p',{class:'hint',style:'font-size:12px;margin:0',text:'Download each bank\'s statement from the last date shown up to today and upload it below. Tap an account to pick it.'}));
  return p;
}
/* a PDF or text shared to the Couplo app (WhatsApp → Share → Couplo) waits in the cache until it is read here */
async function mnyTakeShared(){
  try{if(!('caches' in window))return null;const c=await caches.open('couplo-share');
    const fr=await c.match('./__shared-file'),tr=await c.match('./__shared-text');if(!fr&&!tr)return null;
    const out={};if(fr){const b=await fr.blob();out.file=new File([b],decodeURIComponent(fr.headers.get('x-name')||'statement.pdf'),{type:b.type||'application/pdf'})}
    if(tr)out.text=await tr.text();await c.delete('./__shared-file');await c.delete('./__shared-text');return out}catch(e){return null}}
function mnyUpload(){
  const A=MNY.data.accounts.filter(a=>a.active);
  if(!MNY.upAcc&&A.length)MNY.upAcc=A[0].id;
  const pill=(on,t,f)=>el('button',{type:'button',text:t,onclick:f,style:`font:600 14px var(--f-body);padding:10px 14px;border-radius:12px;cursor:pointer;border:1px solid ${on?'var(--accent)':'var(--line)'};background:${on?'var(--accent)':'var(--surface)'};color:${on?'var(--accent-ink)':'var(--ink)'}`});
  const accRow=el('div',{style:'display:flex;gap:6px;flex-wrap:wrap'},...A.map(a=>pill(MNY.upAcc===a.id,a.name+(a.last4?' ··'+a.last4:''),()=>{MNY.upAcc=a.id;MNY.preview=null;mnyDraw()})),
    el('button',{class:'btn',type:'button',text:'+ Add account',onclick:()=>mnyAccSheet(null)}));
  /* no file-type filter: some phone pickers grey out PDFs saved by WhatsApp; the file is checked when it is read */
  const file=el('input',{type:'file',style:'font-size:15px'});
  const picked=el('div',{style:'font-weight:600;font-size:14px',hidden:true});
  const setFile=f=>{MNY.upFile=f;picked.hidden=!f;picked.textContent=f?'📄 '+f.name:'';if(!f)file.value=''};
  file.onchange=()=>setFile(file.files&&file.files[0]||null);
  if(MNY.upFile)setFile(MNY.upFile);
  const showRows=(rows,name)=>{if(!rows.length)throw new Error('No rows found. Send this to Murshid to set up this bank.');MNY.preview={rows,file:name,acc:MNY.upAcc};MNY.pasteText='';setFile(null);mnyDraw()};
  const pw=el('input',{type:'password',autocomplete:'off',name:'stmt-'+Date.now(),placeholder:'PDF password (if it has one)','data-lpignore':'true',style:'width:100%;box-sizing:border-box;padding:12px;border-radius:12px;border:1px solid var(--line);font:16px var(--f-body);background:var(--surface);color:var(--ink)'});
  const go=el('button',{class:'btn primary',type:'button',text:'Read statement',onclick:async()=>{
    if(!MNY.upAcc){toast('Add the account first');return}
    const f=MNY.upFile||(file.files&&file.files[0]);if(!f){toast('Choose or paste the PDF');return}
    go.disabled=true;go.textContent='Reading…';
    try{const rows=await mnyReadPdf(f,pw.value);pw.value='';showRows(rows,f.name)}
    catch(e){toast(e.message);go.disabled=false;go.textContent='Read statement'}
    finally{pw.value=''}}});
  /* paste: statement text, bank messages copied from WhatsApp, or a copied PDF file */
  const ta=el('textarea',{rows:'6',placeholder:'Long-press here → Paste\n\nPaste the statement rows, or bank messages copied from WhatsApp (select the messages → Copy).',style:'width:100%;box-sizing:border-box;padding:12px;border-radius:12px;border:1px solid var(--line);font:15px var(--f-body);background:var(--surface);color:var(--ink);resize:vertical'});
  ta.value=MNY.pasteText||'';ta.oninput=()=>{MNY.pasteText=ta.value};
  const isPdf=f=>f&&(/pdf/i.test(f.type)||/\.pdf$/i.test(f.name||''));
  ta.addEventListener('paste',e=>{const fs=[...(e.clipboardData&&e.clipboardData.files||[])];const f=fs.find(isPdf)||fs[0];
    if(f){e.preventDefault();setFile(f);toast('PDF pasted · type the password if it has one, then tap Read statement');pw.focus()}});
  const readTxt=el('button',{class:'btn primary',type:'button',text:'Read pasted text',onclick:()=>{
    if(!MNY.upAcc){toast('Add the account first');return}
    if(!ta.value.trim()){toast('Paste the text first');return}
    try{showRows(parseStatementText(ta.value,ymd(new Date())),'Pasted text '+dm(ymd(new Date())))}catch(e){toast(e.message)}}});
  const clip=el('button',{class:'btn',type:'button',text:'📋 Paste',onclick:async()=>{
    try{if(navigator.clipboard&&navigator.clipboard.read){const items=await navigator.clipboard.read();
        for(const it of items){const t=it.types.find(x=>/pdf/i.test(x));if(t){const b=await it.getType(t);setFile(new File([b],'Pasted statement.pdf',{type:'application/pdf'}));toast('PDF pasted · tap Read statement');return}}}
      const t=navigator.clipboard&&navigator.clipboard.readText?await navigator.clipboard.readText():'';
      if(t){ta.value=t;MNY.pasteText=t;toast('Text pasted · tap Read pasted text')}else{ta.focus();toast('Long-press in the box and tap Paste')}}
    catch(e){ta.focus();toast('Long-press in the box and tap Paste')}}});
  const pastePanel=el('div',{class:'panel'},el('h3',{text:'Or paste'}),ta,el('div',{class:'row'},clip,readTxt),
    el('p',{class:'hint',style:'font-size:13px',text:'From WhatsApp: open the statement PDF in WhatsApp → Share → Couplo, and it comes here by itself. Bank messages: select them in WhatsApp → Copy → paste here.'}));
  /* drag a PDF from the computer onto this page */
  const dropOn=n=>{n.addEventListener('dragover',e=>{e.preventDefault()});n.addEventListener('drop',e=>{e.preventDefault();const f=[...(e.dataTransfer&&e.dataTransfer.files||[])][0];if(f){setFile(f);toast('PDF added · tap Read statement')}})};
  if(!MNY.sharedChecked){MNY.sharedChecked=true;mnyTakeShared().then(s=>{if(!s)return;if(s.file)MNY.upFile=s.file;if(s.text)MNY.pasteText=s.text;MNY.view='up';mnyDraw();toast(s.file?'Shared PDF ready · type the password, then Read statement':'Shared text ready · tap Read pasted text')})}
  const cov=mnyCoverPanel(id=>{MNY.upAcc=id;MNY.preview=null;mnyDraw()});
  const out=[...(cov?[cov]:[]),el('div',{class:'panel'},el('h3',{text:'1 · Which account?'}),A.length?accRow:el('div',{style:'display:flex;flex-direction:column;gap:8px'},el('p',{class:'hint',text:'No accounts yet. Add your first bank account.'}),accRow)),
    el('div',{class:'panel'},el('h3',{text:'2 · Statement PDF'}),file,picked,pw,
      el('p',{class:'hint',style:'font-size:13px',text:'🔒 The PDF is opened on this phone only. The password is not saved and the PDF is not uploaded, only the rows.'}),go),
    pastePanel];
  const P=MNY.preview;
  if(P&&P.acc===MNY.upAcc){
    const o=P.rows.filter(r=>r.dir==='out'),i=P.rows.filter(r=>r.dir==='in');
    const dates=P.rows.map(r=>r.date).sort();
    const add=el('button',{class:'btn primary',type:'button',text:'Add '+P.rows.length+' rows to '+(mnyAcc(P.acc)||{}).name,onclick:async()=>{
      add.disabled=true;add.textContent='Adding…';
      try{const j=await mnyApi('moneyImport',{account_id:P.acc,file_name:P.file,rows:P.rows});j._ym=MNY.ym;MNY.data=j;MNY.preview=null;
        toast('Added '+j.added+(j.skipped?' · '+j.skipped+' were already there':''));MNY.view='list';MNY.filter='tag';mnyDraw();
        mnyAutoSplit(P).catch(()=>{})}
      catch(e){toast(e.message);add.disabled=false;add.textContent='Try again'}}});
    out.push(el('div',{class:'panel'},el('h3',{text:'3 · Check and add'}),
      el('p',{style:'margin:0',text:P.rows.length+' rows · '+dm(dates[0])+' to '+dm(dates[dates.length-1])+' · Out '+rs(o.reduce((a,r)=>a+r.amount,0))+' ('+o.length+') · In '+rs(i.reduce((a,r)=>a+r.amount,0))+' ('+i.length+')'}),
      el('p',{class:'hint',style:'font-size:13px',text:'Rows already added before are skipped, so the same statement can be uploaded again safely.'}),
      el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...['Date','Name / details','Out','In','Balance'].map(t=>el('th',{text:t})))),
        el('tbody',{},...P.rows.slice(0,80).map(r=>el('tr',{},el('td',{class:'mono',text:dm(r.date)}),el('td',{style:'max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap',text:r.party||r.text}),
          el('td',{class:'mono',text:r.dir==='out'?rs(r.amount):''}),el('td',{class:'mono',style:'color:#1e7e4a',text:r.dir==='in'?rs(r.amount):''}),el('td',{class:'mono',text:r.balance==null?'':rs(r.balance)})))))),
      P.rows.length>80?el('p',{class:'hint',text:'+ '+(P.rows.length-80)+' more'}):'',
      el('div',{class:'row'},el('button',{class:'btn',type:'button',text:'Cancel',onclick:()=>{MNY.preview=null;mnyDraw()}}),add)));
  }
  out.forEach(dropOn);
  const U=MNY.data.uploads||[];
  if(U.length)out.push(el('div',{class:'panel',style:'gap:6px'},el('h3',{text:'Uploaded'}),...U.slice(0,10).map(u=>el('div',{style:'font-size:13px;display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap'},
    el('span',{text:((mnyAcc(u.account_id)||{}).name||'')+' · '+(u.from_date?dm(u.from_date)+'–'+dm(u.to_date):'')}),el('span',{class:'hint',text:u.rows_added+' added · '+u.rows_skipped+' skipped · '+u.by_name})))));
  return out;
}
/* ---- Daily split by itself (Dec 2026): after a statement of A · Sales is added, each day's money in is saved to 💸 Cash split
   (B–F by the current mode), only for days that have no Cash split entry yet. Same money-in rule as the Day check:
   rows tagged "Transfer between own accounts", refunds and other money in are not counted. COD / courier extra start at 0 (edit in Cash split). */
async function mnyAutoSplit(P){
  const acc=mnyAcc(P.acc);if(!acc||acc.letter!=='A'||typeof adminPin==='undefined'||!adminPin)return;
  const isT=c=>((mnyCat(c)||{}).grp==='T'),skip=c=>isT(c)||['refundin','otherin'].includes(c);
  const days=[...new Set(P.rows.map(r=>r.date))].sort(),by={};
  days.forEach(d=>{const E=MNY.data.entries.filter(e=>e.account_id===acc.id&&e.source==='statement'&&e.txn_date===d);
    by[d]=(E.length?E.filter(e=>e.dir==='in'&&!skip(e.category_id)):P.rows.filter(r=>r.date===d&&r.dir==='in')).reduce((t,r)=>t+Number(r.amount),0)});
  const todo=days.filter(d=>by[d]>=1);if(!todo.length)return;
  let have;try{have=await call('cashMonth',{adminPin,from:todo[0],to:todo[todo.length-1]})}
  catch(e){toast(/Unknown action/i.test(e.message)?'Daily split not saved: update the sheet script (Code.gs) first':/No access|PIN/i.test(e.message)?'Daily split not saved (needs Cash split access)':'Daily split not saved: '+e.message);return}
  const done=new Set((have.rows||[]).map(r=>r.date)),mode=have.mode||'normal',made=[];
  for(const d of todo){if(done.has(d))continue;
    try{await call('cashSave',{adminPin,date:d,amt:Math.floor(by[d]),cod:0,cx:0,mode});made.push(d)}catch(e){toast('Split for '+dm(d)+' not saved: '+e.message);break}}
  MNY.autoSplit={made,kept:todo.filter(d=>done.has(d)),at:Date.now()};
  if(made.length)toast('💸 Daily split saved for '+made.length+' day'+(made.length>1?'s':'')+' · see Cash split');
  mnyDraw();
}
/* ---- Cash split ↔ statement link (Dec 2026): the Cash split tab reads A · Sales from Money for its dates.
   - days with money in on the statement but no Cash split entry are added by themselves (only those; saved days are never changed)
   - a saved day whose amount differs from the statement shows the statement amount, with a button to use it
   - each of B–F shows ✓ when A has an out row of that amount (±₹2) on the day or up to 2 days later */
let CASHLINK={key:'',data:null,busy:false,adding:false};
async function cashLinkLoad(from,to,onDone){
  const key=from+'|'+to;if(CASHLINK.busy||(CASHLINK.key===key&&CASHLINK.data))return;
  CASHLINK.busy=true;
  try{const j=await mnyApi('moneyOverview',{from,to});
    const cat=id=>(j.categories||[]).find(c=>c.id===id)||{},acc=(j.accounts||[]).find(x=>x.letter==='A');
    if(!acc){CASHLINK.data={none:'No A · Sales account in Money yet.'}}
    else{const E=(j.entries||[]).filter(e=>e.account_id===acc.id&&e.source==='statement'&&!e.removed_at&&e.txn_date>=from&&e.txn_date<=addDays(to,2));
      const day={};E.forEach(e=>{if(e.txn_date>to||e.dir!=='in'||cat(e.category_id).grp==='T'||['refundin','otherin'].includes(e.category_id))return;day[e.txn_date]=(day[e.txn_date]||0)+Number(e.amount)});
      const last=E.map(e=>e.txn_date).sort().pop()||null;
      CASHLINK.data={day,outs:E.filter(e=>e.dir==='out'),last}}
    CASHLINK.key=key}
  catch(e){CASHLINK.data={none:'Could not read the statement: '+e.message};CASHLINK.key=key}
  CASHLINK.busy=false;onDone&&onDone();
}
/* which of B–F were sent for each saved Cash split row */
function cashLinkSent(rows){
  const L=CASHLINK.data,res={};if(!L||!L.outs)return res;const used=new Set();
  rows.slice().sort((x,y)=>x.date<y.date?-1:1).forEach(x=>{const s={};
    ['B','C','D','E','F'].forEach(k=>{const v=Number(x[k])||0;if(v<1){s[k]=null;return}
      const hit=L.outs.find(r=>!used.has(r.id)&&r.txn_date>=x.date&&r.txn_date<=addDays(x.date,2)&&Math.abs(Number(r.amount)-v)<=2);
      if(hit){used.add(hit.id);s[k]=true}else s[k]=false});res[x.id]=s});
  return res;
}
/* add the statement days that Cash split does not have yet */
async function cashLinkFill(rows,mode,save){
  const L=CASHLINK.data;if(!L||!L.day||CASHLINK.adding)return 0;
  const have=new Set(rows.map(r=>r.date)),miss=Object.keys(L.day).filter(d=>!have.has(d)&&L.day[d]>=1).sort();
  if(!miss.length)return 0;CASHLINK.adding=true;let n=0;
  try{for(const d of miss){if(!(await save({date:d,amt:Math.floor(L.day[d]),cod:0,cx:0,mode:mode||'normal'})))break;n++}}finally{CASHLINK.adding=false}
  return n;
}
/* ---- Day check: for each account and day, does the statement add up, is it tagged, and (A) what to split ---- */
const MNY_SPLIT={B:44,C:31,D:10,E:10,F:5};
function mnyDays(){
  const E=MNY.data.entries.filter(e=>e.source==='statement');
  const accs=MNY.data.accounts.filter(a=>E.some(e=>e.account_id===a.id));
  if(!accs.length)return[el('div',{class:'empty',text:'Upload a statement to see the day check.'})];
  if(!MNY.dayAcc||!accs.find(a=>a.id===MNY.dayAcc))MNY.dayAcc=(accs.find(a=>a.letter==='A')||accs[0]).id;
  const pill=(on,t,f)=>el('button',{type:'button',text:t,onclick:f,style:`font:600 14px var(--f-body);padding:8px 12px;border-radius:12px;cursor:pointer;border:1px solid ${on?'var(--accent)':'var(--line)'};background:${on?'var(--accent)':'var(--surface)'};color:${on?'var(--accent-ink)':'var(--ink)'}`});
  const out=[el('div',{style:'display:flex;gap:6px;flex-wrap:wrap'},...accs.map(a=>pill(MNY.dayAcc===a.id,(a.letter?a.letter+' · ':'')+a.name,()=>{MNY.dayAcc=a.id;mnyDraw()})))];
  const acc=mnyAcc(MNY.dayAcc),rows=E.filter(e=>e.account_id===acc.id).sort((a,b)=>a.txn_date<b.txn_date?-1:a.txn_date>b.txn_date?1:a.id-b.id);
  const op=(MNY.data.opening||[]).find(o=>o.account_id===acc.id);
  let prevClose=op?Number(op.balance):null;
  const days=[];
  [...new Set(rows.map(r=>r.txn_date))].forEach(d=>{
    const R=rows.filter(r=>r.txn_date===d),inn=R.filter(r=>r.dir==='in').reduce((a,r)=>a+Number(r.amount),0),outt=R.filter(r=>r.dir==='out').reduce((a,r)=>a+Number(r.amount),0);
    const last=[...R].reverse().find(r=>r.balance!=null),close=last?Number(last.balance):null;
    let open=prevClose;if(open==null&&R[0]&&R[0].balance!=null)open=Number(R[0].balance)+(R[0].dir==='out'?Number(R[0].amount):-Number(R[0].amount));
    const ok=open!=null&&close!=null&&Math.abs(open+inn-outt-close)<0.5;
    const untag=R.filter(r=>!r.category_id);
    const isT=r=>(mnyCat(r.category_id)||{}).grp==='T';
    const sales=R.filter(r=>r.dir==='in'&&!isT(r)&&!['refundin','otherin'].includes(r.category_id)).reduce((a,r)=>a+Number(r.amount),0);
    const moved=R.filter(r=>r.dir==='out'&&isT(r)).reduce((a,r)=>a+Number(r.amount),0);
    days.push({d,R,inn,outt,open,close,ok,untag,sales,moved});prevClose=close;
  });
  /* was the split actually sent? an out row of A on that day (or up to 2 days later) with the same amount (±₹2) = that part sent */
  const usedOut=new Set(),sentOf=(x,parts)=>{const res={};
    Object.keys(parts).forEach(k=>{if(parts[k]<1){res[k]=null;return}
      const hit=rows.find(r=>r.dir==='out'&&!usedOut.has(r.id)&&r.txn_date>=x.d&&r.txn_date<=ymd(new Date(new Date(x.d+'T12:00').getTime()+2*864e5))&&Math.abs(Number(r.amount)-parts[k])<=2);
      if(hit){usedOut.add(hit.id);res[k]=hit.txn_date}else res[k]=false});return res};
  const splitOf=x=>{const parts={};let used=0;Object.keys(MNY_SPLIT).forEach(k=>{parts[k]=Math.floor(x.sales*MNY_SPLIT[k]/100);used+=parts[k]});parts.B+=x.sales-used;return parts};
  const notSent=[];
  if(acc.letter==='A')days.forEach(x=>{if(x.sales>0){x.parts=splitOf(x);x.sent=sentOf(x,x.parts);x.miss=Object.keys(x.parts).filter(k=>x.sent[k]===false);if(x.miss.length&&x.d<ymd(new Date()))notSent.push(x)}});
  if(notSent.length)out.push(el('div',{class:'panel',style:'border:2px solid #b4690e;gap:4px'},el('b',{style:'color:#b4690e',text:'⏳ Split not sent for '+notSent.length+' day'+(notSent.length>1?'s':'')}),
    el('div',{class:'hint',style:'margin:0;font-size:13px',text:notSent.slice(-6).map(x=>dm(x.d)+': '+x.miss.join(', ')).join(' · ')})));
  days.reverse().forEach(x=>{
    const chk=(MNY.data.daychecks||[]).find(c=>c.account_id===acc.id&&c.day===x.d);
    const dt=new Date(x.d+'T00:00').toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short'});
    const p=el('div',{class:'panel',style:'gap:8px'+(chk?';opacity:.75':'')},
      el('div',{style:'display:flex;justify-content:space-between;align-items:center;gap:8px'},el('h3',{text:dt}),
        chk?el('span',{style:'color:var(--ok);font-weight:700;font-size:13px',text:'✓ Checked · '+chk.by_name}):x.ok&&!x.untag.length?el('span',{style:'color:var(--ok);font-weight:700;font-size:13px',text:'✅ All good'}):el('span',{style:'color:#b4690e;font-weight:700;font-size:13px',text:'⚠ Needs a look'})),
      el('div',{class:'mono',style:'font-size:14px;line-height:1.6'},
        el('div',{text:'Opening '+(x.open==null?'—':rs(x.open))}),el('div',{style:'color:#1e7e4a',text:'+ In '+rs(x.inn)+'  ('+x.R.filter(r=>r.dir==='in').length+')'}),
        el('div',{text:'− Out '+rs(x.outt)+'  ('+x.R.filter(r=>r.dir==='out').length+')'}),el('div',{style:'font-weight:700',text:'= Closing '+(x.close==null?'—':rs(x.close))+(x.ok?'  ✅ matches bank':'  ⚠ does not match')})));
    if(x.untag.length)p.append(el('button',{type:'button',class:'btn',style:'text-align:left',text:'⚠ '+x.untag.length+(x.untag.length===1?' row':' rows')+' not tagged · tap to tag',onclick:()=>mnyEntrySheet(x.untag[0])}));
    if(acc.letter==='A'&&x.sales>0){
      const parts=x.parts||splitOf(x),sent=x.sent||{},allSent=Object.keys(parts).every(k=>sent[k]!==false);
      p.append(el('div',{style:'background:var(--sunk);border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:4px;font-size:14px'},
        el('b',{text:'Split from this day\'s money in: '+rs(x.sales)}),
        el('div',{class:'mono',style:'display:flex;flex-wrap:wrap;gap:4px 12px'},...Object.keys(parts).map(k=>el('span',{style:sent[k]?'color:var(--ok);font-weight:700':sent[k]===false?'color:#b4690e':'',
          text:(sent[k]?'✓ ':sent[k]===false?'⏳ ':'')+k+' '+rs(parts[k])}))),
        el('b',{style:'font-size:13px;color:'+(allSent?'var(--ok)':'#b4690e'),text:allSent?'✅ Split sent (found in the statement)':'⏳ Not sent yet: '+Object.keys(parts).filter(k=>sent[k]===false).join(', ')+' · it shows ✓ by itself when the transfer is in the next statement'}),
        MNY.autoSplit&&MNY.autoSplit.made.includes(x.d)?el('b',{style:'color:var(--ok);font-size:13px',text:'✓ Saved to 💸 Cash split by itself'}):MNY.autoSplit&&MNY.autoSplit.kept.includes(x.d)?el('span',{class:'hint',style:'font-size:12px',text:'Cash split already had an entry for this day, so it was not changed.'}):'',
        el('span',{class:'hint',style:'font-size:12px',text:'Normal split 44·31·10·10·5. Rows tagged "Transfer between own accounts" are not counted as money in. Moved out as transfers this day: '+rs(x.moved)})));
    }
    p.append(el('button',{class:'btn'+(chk?'':' primary'),type:'button',text:chk?'Undo check':'✓ Mark day checked',onclick:async()=>{
      try{const j=await mnyApi('moneyDayCheck',{account_id:acc.id,day:x.d,undo:!!chk});j._ym=MNY.ym;MNY.data=j;mnyDraw()}catch(e){toast(e.message)}}}));
    out.push(p);
  });
  return out;
}
/* Printable statement: every row with what it was for (tag + note), per account, for the accounts check */
function mnyPrint(accFilter,only,heading){
  const E=(only||MNY.data.entries).filter(e=>!accFilter||String(e.account_id)===accFilter).slice().sort((a,b)=>a.txn_date<b.txn_date?-1:a.txn_date>b.txn_date?1:a.id-b.id);
  const esc=t=>String(t==null?'':t).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
  const [y,m]=MNY.ym.split('-').map(Number),title=heading||'Couplo money · '+MON[m-1]+' '+y;
  const groups={};E.forEach(e=>(groups[e.account_id||0]=groups[e.account_id||0]||[]).push(e));
  let html='<!doctype html><meta charset="utf-8"><title>'+esc(title)+'</title><style>body{font:12px Arial,sans-serif;margin:18px;color:#222}h1{font-size:18px;margin:0 0 4px}h2{font-size:14px;margin:18px 0 6px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #bbb;padding:4px 6px;text-align:left;vertical-align:top}th{background:#eee}td.n{text-align:right;white-space:nowrap}.s{color:#666;font-size:11px}tfoot td{font-weight:bold;background:#f6f6f6}@media print{button{display:none}}</style>';
  html+='<button onclick="print()" style="float:right;padding:8px 14px">Print</button><h1>'+esc(title)+'</h1><div class="s">Printed '+new Date().toLocaleString('en-IN')+'</div>';
  Object.keys(groups).forEach(k=>{const ac=mnyAcc(k),R=groups[k];let o=0,i=0;
    html+='<h2>'+esc(ac?ac.name+(ac.letter?' ('+ac.letter+')':''):'Cash / no account')+'</h2><table><thead><tr><th>Date</th><th>Name / details</th><th>What it was for</th><th>Out ₹</th><th>In ₹</th><th>Balance</th></tr></thead><tbody>';
    R.forEach(e=>{const c=mnyCat(e.category_id);if(e.dir==='out')o+=+e.amount;else i+=+e.amount;
      html+='<tr><td>'+esc(dm(e.txn_date))+'</td><td>'+esc(e.party||'')+'<div class="s">'+esc((e.bank_text||'').slice(0,90))+'</div></td><td>'+esc(c?c.name:'NOT TAGGED')+(e.note?'<div>'+esc(e.note)+'</div>':'')+'</td><td class="n">'+(e.dir==='out'?Number(e.amount).toLocaleString('en-IN'):'')+'</td><td class="n">'+(e.dir==='in'?Number(e.amount).toLocaleString('en-IN'):'')+'</td><td class="n">'+(e.balance==null?'':Number(e.balance).toLocaleString('en-IN'))+'</td></tr>'});
    html+='</tbody><tfoot><tr><td colspan="3">Total</td><td class="n">'+o.toLocaleString('en-IN')+'</td><td class="n">'+i.toLocaleString('en-IN')+'</td><td></td></tr></tfoot></table>'});
  const w=window.open('','_blank');if(!w){toast('Allow pop-ups to print');return}
  w.document.write(html);w.document.close();setTimeout(()=>{try{w.print()}catch(_){}} ,400);
}
function mnyAccSheet(a){
  const inp=(v,ph)=>el('input',{value:v||'',placeholder:ph,style:'width:100%;box-sizing:border-box;padding:12px;border-radius:12px;border:1px solid var(--line);font:16px var(--f-body);background:var(--surface);color:var(--ink)'});
  const n=inp(a&&a.name,'Name you call it, e.g. HDFC Current'),b=inp(a&&a.bank,'Bank, e.g. HDFC'),l=inp(a&&a.last4,'Last 4 digits (optional)');l.inputMode='numeric';l.maxLength=4;
  const act=el('input',{type:'checkbox',style:'width:20px;height:20px;margin:0'});act.checked=!a||a.active;
  let letter=a&&a.letter||'';const lBox=el('div');
  const drawL=()=>lBox.replaceChildren(el('div',{style:'display:flex;gap:6px;flex-wrap:wrap'},...['','A','B','C','D','E','F'].map(k=>el('button',{type:'button',text:k?k+' · '+(k==='A'?'Sales':MON_GRP[k]):'None',onclick:()=>{letter=k;drawL()},
    style:`font:600 13px var(--f-body);padding:8px 10px;border-radius:10px;cursor:pointer;border:1px solid ${letter===k?'var(--accent)':'var(--line)'};background:${letter===k?'var(--accent)':'var(--surface)'};color:${letter===k?'var(--accent-ink)':'var(--ink)'}`}))));drawL();
  const save=el('button',{class:'btn primary',type:'button',text:'Save',onclick:async()=>{
    if(!n.value.trim()){toast('Type a name');return}
    save.disabled=true;try{const j=await mnyApi('moneySaveAccount',{account:{id:a&&a.id,name:n.value,bank:b.value,last4:l.value.replace(/\D/g,''),active:act.checked,letter}});j._ym=MNY.ym;MNY.data=j;
      if(!a){const nw=j.accounts.find(x=>x.name===n.value.trim());if(nw)MNY.upAcc=nw.id}closeOv();toast('Saved');mnyDraw()}catch(e){toast(e.message);save.disabled=false}}});
  openOv(el('h2',{text:a?'Edit account':'Add account'}),n,b,l,el('div',{style:'display:flex;flex-direction:column;gap:6px'},el('b',{style:'font-size:13px;color:var(--muted)',text:'Cash split letter'}),lBox),a?el('label',{style:'display:flex;gap:10px;align-items:center'},act,'In use'):'',el('div',{class:'row'},el('button',{class:'btn',type:'button',text:'Close',onclick:closeOv}),save));
}
function mnySettings(){
  const out=[el('div',{class:'panel',style:'gap:8px'},el('h3',{text:'Bank accounts'}),
    ...MNY.data.accounts.map(a=>el('button',{type:'button',onclick:()=>mnyAccSheet(a),style:'all:unset;cursor:pointer;display:flex;justify-content:space-between;padding:8px 0;border-top:1px solid var(--line)'},
      el('span',{},a.letter?el('b',{style:'background:var(--accent);color:var(--accent-ink);border-radius:6px;padding:1px 7px;margin-right:6px',text:a.letter}):'',el('b',{text:a.name}),' ',el('span',{class:'hint',text:[a.bank,a.last4?'··'+a.last4:''].filter(Boolean).join(' ')})),el('span',{class:'hint',text:a.active?'Edit':'Not in use'}))),
    el('button',{class:'btn',type:'button',text:'+ Add account',onclick:()=>mnyAccSheet(null)}))];
  /* tag rules: a word in the bank details decides the tag, for every upload */
  const rp=el('div',{class:'panel',style:'gap:8px'},el('h3',{text:'Auto tag rules'}),el('p',{class:'hint',style:'font-size:13px',text:'If the bank details contain the word, the row gets the tag by itself. Also fixes rows not tagged yet.'}));
  (MNY.data.rules||[]).forEach(r=>{const c=mnyCat(r.category_id);rp.append(el('div',{style:'display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:14px;border-top:1px solid var(--line);padding-top:6px'},
    el('span',{},el('b',{class:'mono',text:r.pattern}),' → '+(c?c.name:r.category_id)),el('button',{class:'btn',type:'button',style:'padding:6px 10px;font-size:13px',text:'Remove',onclick:async()=>{try{const j=await mnyApi('moneySaveRule',{remove:r.id});j._ym=MNY.ym;MNY.data=j;mnyDraw()}catch(e){toast(e.message)}}})))});
  const rw=el('input',{placeholder:'Word, e.g. SADIQ',style:'flex:1;min-width:120px;padding:10px;border-radius:10px;border:1px solid var(--line);font:15px var(--f-body);background:var(--surface);color:var(--ink)'});
  const rc=el('select',{style:'flex:1;min-width:140px;padding:10px;border-radius:10px;border:1px solid var(--line);background:var(--surface);color:var(--ink)'},...MNY.data.categories.filter(c=>c.active).map(c=>el('option',{value:c.id,text:c.name})));
  rp.append(el('div',{style:'display:flex;gap:6px;flex-wrap:wrap'},rw,rc,el('button',{class:'btn primary',type:'button',text:'Add rule',onclick:async()=>{
    try{const j=await mnyApi('moneySaveRule',{pattern:rw.value,category_id:rc.value});j._ym=MNY.ym;MNY.data=j;toast('Rule saved');mnyDraw()}catch(e){toast(e.message)}}})));
  out.push(rp);
  if(mgrAccess)return out;
  out.push(el('div',{class:'panel',style:'gap:8px'},el('h3',{text:'Categories (owner only)'}),el('button',{class:'btn primary',type:'button',text:'+ New category',onclick:()=>mnyCatSheet(null)}),
    ...['B','C','D','E','F','X','A'].map(g=>{const cs=MNY.data.categories.filter(c=>c.grp===g);return cs.length?el('div',{style:'display:flex;flex-direction:column'},el('b',{style:'font-size:13px;color:var(--muted);padding:6px 0',text:MON_GRP[g]}),
      ...cs.map(c=>el('button',{type:'button',onclick:()=>mnyCatSheet(c),style:'all:unset;cursor:pointer;display:flex;justify-content:space-between;gap:8px;padding:9px 0;border-top:1px solid var(--line);font-size:14px'},el('span',{text:c.name}),el('span',{class:'hint',style:'margin:0',text:c.active?'Edit':'Hidden'})))):''})));
  const p=el('div',{class:'panel',style:'gap:8px'},el('h3',{text:'Monthly budget (owner only)'}),el('p',{class:'hint',style:'font-size:13px',text:'Set a limit per tag. The Summary turns red when a tag goes over.'}));
  MNY.data.categories.filter(c=>c.kind==='out'&&c.active&&!['X','T'].includes(c.grp)).forEach(c=>{
    const i=el('input',{type:'number',value:Number(c.budget)||'',placeholder:'₹ 0',style:'width:110px;padding:8px;border-radius:10px;border:1px solid var(--line);font:15px var(--f-body);background:var(--surface);color:var(--ink)'});i.inputMode='numeric';
    i.onchange=async()=>{try{const j=await mnyApi('moneySaveCategory',{category:{id:c.id,budget:Number(i.value)||0}});j._ym=MNY.ym;MNY.data=j;toast('Budget saved')}catch(e){toast(e.message)}};
    p.append(el('div',{style:'display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:14px'},el('span',{text:c.grp+' · '+c.name}),i))});
  out.push(p);
  return out;
}
