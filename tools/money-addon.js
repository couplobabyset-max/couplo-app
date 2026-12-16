/* ===== Couplo Money add-on START (ERP: expenses, bank statements, profit) - built from tools/money-addon.js + tools/money-parse.js ===== */
/* Who: the owner, and staff whose "Money" tab is ticked in Staff. Data sits in the same secure database as Stock.
   A bank statement PDF is opened here in the browser with the password typed each time; the password and the PDF are
   never saved or sent anywhere. Only the rows (date, amount, details) are sent. */
const MON_GRP={A:'Money in',B:'Stock & production',C:'Salary',D:'Ads & content',E:'Common expense',F:'Gold loan',X:'Owner personal',T:'Transfers between own accounts'};
let MNY={ym:null,data:null,view:'sum',filter:'all',acc:'',busy:false,preview:null};
const mnyRange=ym=>{const [y,m]=ym.split('-').map(Number),last=new Date(y,m,0).getDate();return{from:ym+'-01',to:ym+'-'+String(last).padStart(2,'0')}};
async function mnyApi(action,extra){
  const r=await fetch(STOCK_API,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,adminPin:stkToken(),...mnyRange(MNY.ym),...(extra||{})})});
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
  const tabs=el('nav',{class:'tabs'},...[['sum','Summary'],['list','Entries'],['up','Upload statement'],['set','Accounts & budget']].map(([v,t])=>
    el('button',{type:'button','aria-selected':String(MNY.view===v),text:t,onclick:()=>{MNY.view=v;mnyDraw()}})));
  const body=el('div',{style:'display:flex;flex-direction:column;gap:12px'});
  R.replaceChildren(head,tabs,body);
  if(!MNY.data){body.append(el('div',{class:'empty',text:MNY.busy?'Loading money…':(MNY.err||'Could not load')}));return}
  if(MNY.view==='sum')body.append(...mnySummary());
  else if(MNY.view==='list')body.append(...mnyList());
  else if(MNY.view==='up')body.append(...mnyUpload());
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
    tile('Spent this month',rs(spent),'#B3261E'),tile('Sales received',rs(got),'#1e7e4a'),tile('Profit (received − spent)',(got-spent<0?'−':'')+rs(Math.abs(got-spent)),got-spent>=0?'#1e7e4a':'#B3261E'),
    ...(untag?[tile('Not tagged yet',untag+' rows','#b4690e',()=>{MNY.view='list';MNY.filter='tag';mnyDraw()})]:[]))];
  if(untag)out.push(el('p',{class:'hint',text:'Profit is only right once every row has a tag. Tap "Not tagged yet".'}));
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
function mnyList(){
  const E=MNY.data.entries;
  const f=MNY.filter,a=MNY.acc;
  const rows=E.filter(e=>(f==='all'||(f==='tag'&&!e.category_id)||(f==='out'&&e.dir==='out')||(f==='in'&&e.dir==='in'))&&(!a||String(e.account_id)===a));
  const chip=(v,t)=>el('button',{type:'button','aria-selected':String(f===v),text:t,onclick:()=>{MNY.filter=v;mnyDraw()}});
  const accSel=el('select',{style:'padding:8px;border-radius:10px;border:1px solid var(--line);background:var(--surface);color:var(--ink)'},el('option',{value:'',text:'All accounts'}),...MNY.data.accounts.map(x=>{const o=el('option',{value:String(x.id),text:x.name});if(String(x.id)===a)o.selected=true;return o}),el('option',{value:'null',text:'Cash / no account'}));
  accSel.onchange=()=>{MNY.acc=accSel.value;mnyDraw()};
  const out=[el('div',{style:'display:flex;gap:8px;flex-wrap:wrap;align-items:center'},el('nav',{class:'tabs'},chip('all','All'),chip('tag','To tag ('+E.filter(e=>!e.category_id).length+')'),chip('out','Out'),chip('in','In')),accSel)];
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
/* category buttons, grouped like Cash split */
function mnyCatPicker(dir,cur,onPick){
  const box=el('div',{style:'display:flex;flex-direction:column;gap:8px'});
  const cats=MNY.data.categories.filter(c=>c.active&&(dir==='in'?(c.kind==='in'||c.kind==='move'):(c.kind==='out'||c.kind==='move')));
  const groups=[...new Set(cats.map(c=>c.grp))];
  groups.forEach(g=>{box.append(el('div',{style:'font-size:12px;color:var(--muted);font-weight:600',text:MON_GRP[g]||g}),
    el('div',{style:'display:flex;flex-wrap:wrap;gap:6px'},...cats.filter(c=>c.grp===g).map(c=>el('button',{type:'button',text:c.name,
      style:`font:600 13px var(--f-body);padding:8px 12px;border-radius:999px;cursor:pointer;border:1px solid ${c.id===cur?'var(--accent)':'var(--line)'};background:${c.id===cur?'var(--accent)':'var(--surface)'};color:${c.id===cur?'var(--accent-ink)':'var(--ink)'}`,
      onclick:()=>onPick(c.id)}))))});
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
  kids.push(lab('What was it for?',el('div',{style:'display:flex;flex-direction:column;gap:6px'},note,recent.length?noteChips:'')),lab('Tag',catBox),lab('Name',party));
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
  const lib=await mnyPdfLib();
  const data=new Uint8Array(await file.arrayBuffer());
  let doc;
  try{doc=await lib.getDocument({data,password:password||undefined,isEvalSupported:false}).promise}
  catch(e){if(e&&e.name==='PasswordException')throw new Error(e.code===2?'Wrong password. Type it again.':'This PDF has a password. Type it and try again.');throw new Error('Could not open this PDF')}
  const pages=[];
  for(let i=1;i<=doc.numPages;i++){const pg=await doc.getPage(i);const tc=await pg.getTextContent();pages.push(tc.items.map(t=>({str:t.str,x:t.transform[4],y:t.transform[5]})))}
  await doc.destroy();
  return parseStatement(pages);
}
function mnyUpload(){
  const A=MNY.data.accounts.filter(a=>a.active);
  if(!MNY.upAcc&&A.length)MNY.upAcc=A[0].id;
  const pill=(on,t,f)=>el('button',{type:'button',text:t,onclick:f,style:`font:600 14px var(--f-body);padding:10px 14px;border-radius:12px;cursor:pointer;border:1px solid ${on?'var(--accent)':'var(--line)'};background:${on?'var(--accent)':'var(--surface)'};color:${on?'var(--accent-ink)':'var(--ink)'}`});
  const accRow=el('div',{style:'display:flex;gap:6px;flex-wrap:wrap'},...A.map(a=>pill(MNY.upAcc===a.id,a.name+(a.last4?' ··'+a.last4:''),()=>{MNY.upAcc=a.id;MNY.preview=null;mnyDraw()})),
    el('button',{class:'btn',type:'button',text:'+ Add account',onclick:()=>mnyAccSheet(null)}));
  const file=el('input',{type:'file',accept:'application/pdf,.pdf',style:'font-size:15px'});
  const pw=el('input',{type:'password',autocomplete:'off',name:'stmt-'+Date.now(),placeholder:'PDF password (if it has one)','data-lpignore':'true',style:'width:100%;box-sizing:border-box;padding:12px;border-radius:12px;border:1px solid var(--line);font:16px var(--f-body);background:var(--surface);color:var(--ink)'});
  const go=el('button',{class:'btn primary',type:'button',text:'Read statement',onclick:async()=>{
    if(!MNY.upAcc){toast('Add the account first');return}
    const f=file.files&&file.files[0];if(!f){toast('Choose the PDF');return}
    go.disabled=true;go.textContent='Reading…';
    try{const rows=await mnyReadPdf(f,pw.value);pw.value='';
      if(!rows.length)throw new Error('No rows found. Send this PDF to Murshid to set up this bank.');
      MNY.preview={rows,file:f.name,acc:MNY.upAcc};mnyDraw()}
    catch(e){toast(e.message);go.disabled=false;go.textContent='Read statement'}
    finally{pw.value=''}}});
  const out=[el('div',{class:'panel'},el('h3',{text:'1 · Which account?'}),A.length?accRow:el('div',{style:'display:flex;flex-direction:column;gap:8px'},el('p',{class:'hint',text:'No accounts yet. Add your first bank account.'}),accRow)),
    el('div',{class:'panel'},el('h3',{text:'2 · Statement PDF'}),file,pw,
      el('p',{class:'hint',style:'font-size:13px',text:'🔒 The PDF is opened on this phone only. The password is not saved and the PDF is not uploaded, only the rows.'}),go)];
  const P=MNY.preview;
  if(P&&P.acc===MNY.upAcc){
    const o=P.rows.filter(r=>r.dir==='out'),i=P.rows.filter(r=>r.dir==='in');
    const dates=P.rows.map(r=>r.date).sort();
    const add=el('button',{class:'btn primary',type:'button',text:'Add '+P.rows.length+' rows to '+(mnyAcc(P.acc)||{}).name,onclick:async()=>{
      add.disabled=true;add.textContent='Adding…';
      try{const j=await mnyApi('moneyImport',{account_id:P.acc,file_name:P.file,rows:P.rows});j._ym=MNY.ym;MNY.data=j;MNY.preview=null;
        toast('Added '+j.added+(j.skipped?' · '+j.skipped+' were already there':''));MNY.view='list';MNY.filter='tag';mnyDraw()}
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
  const U=MNY.data.uploads||[];
  if(U.length)out.push(el('div',{class:'panel',style:'gap:6px'},el('h3',{text:'Uploaded'}),...U.slice(0,10).map(u=>el('div',{style:'font-size:13px;display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap'},
    el('span',{text:((mnyAcc(u.account_id)||{}).name||'')+' · '+(u.from_date?dm(u.from_date)+'–'+dm(u.to_date):'')}),el('span',{class:'hint',text:u.rows_added+' added · '+u.rows_skipped+' skipped · '+u.by_name})))));
  return out;
}
function mnyAccSheet(a){
  const inp=(v,ph)=>el('input',{value:v||'',placeholder:ph,style:'width:100%;box-sizing:border-box;padding:12px;border-radius:12px;border:1px solid var(--line);font:16px var(--f-body);background:var(--surface);color:var(--ink)'});
  const n=inp(a&&a.name,'Name you call it, e.g. HDFC Current'),b=inp(a&&a.bank,'Bank, e.g. HDFC'),l=inp(a&&a.last4,'Last 4 digits (optional)');l.inputMode='numeric';l.maxLength=4;
  const act=el('input',{type:'checkbox',style:'width:20px;height:20px;margin:0'});act.checked=!a||a.active;
  const save=el('button',{class:'btn primary',type:'button',text:'Save',onclick:async()=>{
    if(!n.value.trim()){toast('Type a name');return}
    save.disabled=true;try{const j=await mnyApi('moneySaveAccount',{account:{id:a&&a.id,name:n.value,bank:b.value,last4:l.value.replace(/\D/g,''),active:act.checked}});j._ym=MNY.ym;MNY.data=j;
      if(!a){const nw=j.accounts.find(x=>x.name===n.value.trim());if(nw)MNY.upAcc=nw.id}closeOv();toast('Saved');mnyDraw()}catch(e){toast(e.message);save.disabled=false}}});
  openOv(el('h2',{text:a?'Edit account':'Add account'}),n,b,l,a?el('label',{style:'display:flex;gap:10px;align-items:center'},act,'In use'):'',el('div',{class:'row'},el('button',{class:'btn',type:'button',text:'Close',onclick:closeOv}),save));
}
function mnySettings(){
  const out=[el('div',{class:'panel',style:'gap:8px'},el('h3',{text:'Bank accounts'}),
    ...MNY.data.accounts.map(a=>el('button',{type:'button',onclick:()=>mnyAccSheet(a),style:'all:unset;cursor:pointer;display:flex;justify-content:space-between;padding:8px 0;border-top:1px solid var(--line)'},
      el('span',{},el('b',{text:a.name}),' ',el('span',{class:'hint',text:[a.bank,a.last4?'··'+a.last4:''].filter(Boolean).join(' ')})),el('span',{class:'hint',text:a.active?'Edit':'Not in use'}))),
    el('button',{class:'btn',type:'button',text:'+ Add account',onclick:()=>mnyAccSheet(null)}))];
  if(mgrAccess)return out;
  const p=el('div',{class:'panel',style:'gap:8px'},el('h3',{text:'Monthly budget (owner only)'}),el('p',{class:'hint',style:'font-size:13px',text:'Set a limit per tag. The Summary turns red when a tag goes over.'}));
  MNY.data.categories.filter(c=>c.kind==='out'&&!['X','T'].includes(c.grp)).forEach(c=>{
    const i=el('input',{type:'number',value:Number(c.budget)||'',placeholder:'₹ 0',style:'width:110px;padding:8px;border-radius:10px;border:1px solid var(--line);font:15px var(--f-body);background:var(--surface);color:var(--ink)'});i.inputMode='numeric';
    i.onchange=async()=>{try{const j=await mnyApi('moneySaveCategory',{category:{id:c.id,budget:Number(i.value)||0}});j._ym=MNY.ym;MNY.data=j;toast('Budget saved')}catch(e){toast(e.message)}};
    p.append(el('div',{style:'display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:14px'},el('span',{text:c.grp+' · '+c.name}),i))});
  out.push(p);
  return out;
}
