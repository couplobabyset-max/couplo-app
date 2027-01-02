(function(){
const $=s=>document.querySelector(s);
const pad2=n=>String(n).padStart(2,'0');
const DAYS=['SUNDAY','MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY'];
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const ymd=d=>d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-'+pad2(d.getDate());
const ymOf=d=>d.getFullYear()+'-'+pad2(d.getMonth()+1);
const hm=d=>pad2(d.getHours())+':'+pad2(d.getMinutes());
const toMin=t=>{if(!t)return null;const[a,b]=String(t).split(':').map(Number);return a*60+b};
/* AM/PM slip: IN is always morning, OUT always later. If IN is later than OUT (e.g. IN 21:35, OUT 17:38) the IN was typed as PM → use 09:35.
   If OUT is earlier than IN and before noon (e.g. IN 09:30, OUT 05:40) the OUT was typed as AM → use 17:40. */
const hhmm=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
function fixAmPm(inT,outT){const a=toMin(inT),b=toMin(outT);if(a==null||b==null||a<=b)return{in:inT,out:outT,fixed:false};
  if(a>=720&&a-720<b)return{in:hhmm(a-720),out:outT,fixed:true};if(b<720&&b+720>a)return{in:inT,out:hhmm(b+720),fixed:true};return{in:inT,out:outT,fixed:false}}
const fixRec=r=>{if(!r||!r.in||!r.out)return r;const f=fixAmPm(r.in,r.out);return f.fixed?{...r,in:f.in,out:f.out,amPmFixed:true}:r};
/* from 14 Nov 2026: working hours start at 9:30 AM — coming in earlier still counts from 9:30 (hours, half day, overtime).
   Days before that keep their real IN time, so old records stay exactly as they were. */
const WORK_START='09:30',RULE_FROM='2026-11-14',OT_FROM='2026-11-01',OT_MIN_DAYS=20; /* overtime counted from 1 Nov 2026; OT is added only when the person worked at least 20 days that month (full + half + paid WFH) */const inMin=(t,ds)=>{const m=toMin(t);return m==null?null:(ds||'')>=RULE_FROM?Math.max(m,toMin(WORK_START)):m};
const fmtMin=m=>m==null?'':Math.floor(m/60)+'h '+pad2(m%60)+'m';
const t12=t=>{if(!t)return '';let[h,m]=String(t).split(':').map(Number);const ap=h>=12?'PM':'AM';h=h%12||12;return h+':'+pad2(m)+' '+ap};
const rs=n=>'₹'+Math.round(n||0).toLocaleString('en-IN');
const rsPlain=n=>'Rs. '+Math.round(n||0).toLocaleString('en-IN');
function el(tag,attrs,...kids){const e=document.createElement(tag);for(const k in (attrs||{})){const v=attrs[k];if(k==='class')e.className=v;else if(k==='text')e.textContent=v;else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(v!==false&&v!=null)e.setAttribute(k,v===true?'':v)}for(const c of kids){if(c==null)continue;e.append(c.nodeType?c:document.createTextNode(c))}return e}

/* ---------- server link (Google Apps Script) ---------- */
const LS={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){try{localStorage.setItem(k,v)}catch(e){}},del(k){try{localStorage.removeItem(k)}catch(e){}}};
let API=(window.COUPLO_API||'').trim()||LS.get('couplo_api')||'';
/* send app errors to the Errors sheet (max 15 per visit; PIN / validation messages are not errors) */
let errSent=0;
function reportErr(msg,where){try{msg=String(msg||'');if(!msg||errSent>=15||!API)return;if(/Wrong PIN|PIN|Enter |Pick |Type |Choose |not found|already|Only |No access|Admin PIN needed|older than yesterday|Reason needed|Create your PIN/i.test(msg))return;errSent++;
  fetch(API,{method:'POST',body:JSON.stringify({action:'logError',msg,where:where||(typeof adminView!=='undefined'&&adminOpen?'admin:'+adminView:(typeof portalTab!=='undefined'?'staff:'+portalTab:'')),who:(typeof me!=='undefined'&&me&&me.name)||(typeof adminOpen!=='undefined'&&adminOpen?'admin':''),ua:navigator.userAgent})}).catch(()=>{})}catch(e){}}
window.addEventListener('error',e=>reportErr((e.message||'JS error')+(e.filename?' @'+String(e.filename).split('/').pop()+':'+e.lineno:'')));
window.addEventListener('unhandledrejection',e=>reportErr('Promise: '+((e.reason&&e.reason.message)||e.reason)));
async function call(action,data){
  if(!API)throw new Error('No server link');
  let res,j;const t0=Date.now();
  try{res=await fetch(API,{method:'POST',body:JSON.stringify({action,...(data||{})})});j=await res.json()}
  catch(e){reportErr('Network/server: '+e.message+' ('+action+', '+Math.round((Date.now()-t0)/1000)+'s)');throw new Error('Cannot reach the sheet. Check the internet and try again.')}
  if(!j.ok&&j.error&&!/Wrong PIN|not found|PIN|Only |No access|Admin PIN/i.test(j.error))reportErr('Server: '+j.error+' ('+action+')');
  if(Date.now()-t0>20000&&action!=='logError')reportErr('Slow: '+action+' took '+Math.round((Date.now()-t0)/1000)+'s');
  if(!j.ok){const er=new Error(j.error||(j.needReason?'Reason needed':j.needPin?'Create your PIN':'Server error'));if(j.needPin){er.needPin=true;er.staffId=j.staffId;er.name=j.name}if(j.needReason){er.need=j.needReason;er.time=j.time;er.inTime=j.in}er.data=j;throw er}
  if(/^(saveOrder|addOrder|editOrder|deleteOrder|setDispatched|dispatchDone)$/.test(action))setTimeout(()=>stockLoad(true,true),300);
  return j;
}

function toast(msg){const t=$('#toast');t.textContent=msg;t.hidden=false;clearTimeout(toast._t);toast._t=setTimeout(()=>t.hidden=true,2800)}
function banner(msg){const b=$('#banner');b.textContent=msg||'';b.hidden=!msg}
function closeOv(){$('#ov').hidden=true;$('#sheet').replaceChildren()}
function openOv(...kids){$('#sheet').style.maxWidth='';$('#sheet').replaceChildren(...kids.filter(k=>k!=null&&k!==''));$('#ov').hidden=false}
$('#ov').addEventListener('click',e=>{if(e.target.id==='ov')closeOv()});

/* ---------- first-time link setup ---------- */
function askServer(){
  const inp=el('input',{id:'api',type:'url',placeholder:'https://script.google.com/macros/s/…/exec',value:API});
  const save=async()=>{const v=inp.value.trim();if(!/^https:\/\/script\.google(usercontent)?\.com\//.test(v)){toast('Paste the Web app link from Apps Script (it starts with https://script.google.com/).');return}
    API=v;try{await call('kiosk');LS.set('couplo_api',v);closeOv();toast('Connected');boot()}catch(e){toast('That link did not answer. Check the deployment is "Anyone".')}};
  openOv(el('h2',{text:'Connect to your sheet'}),el('p',{text:'Paste the Web app link you copied from Google Apps Script. You do this once on each phone.'}),
    el('label',{class:'f',for:'api'},'Web app link',inp),el('div',{class:'row'},el('button',{class:'btn primary',type:'button',text:'Connect',onclick:save})));
}

/* ---------- clock ---------- */
function tick(){const n=new Date();$('#clk').textContent=t12(hm(n));$('#dte').textContent=DAYS[n.getDay()].charAt(0)+DAYS[n.getDay()].slice(1).toLowerCase()+', '+n.getDate()+' '+MON[n.getMonth()]+' '+n.getFullYear()}
tick();setInterval(tick,15000);

/* ---------- one site, one login: home (login) · kiosk (office IN/OUT) · orders (staff page) · admin ---------- */
let adminOpen=false, adminPin=null, view='home';
/* staff who were given some admin tabs (Staff → Edit → Admin tabs) open them with their own PIN. mgrAccess=null means the owner (admin PIN, everything) */
let mgrAccess=null;
/* unlock requests from sales staff (owner only): shown as a banner on every admin tab, checked every minute */
let unlockReqs={},unlockSeen=null,unlockTimer=null;
function notifyAdmin(title,body){try{if(!('Notification' in window)||Notification.permission!=='granted')return;
  if(navigator.serviceWorker&&navigator.serviceWorker.ready)navigator.serviceWorker.ready.then(r=>r.showNotification(title,{body,icon:'icons/icon-192.png',tag:'unlock'})).catch(()=>new Notification(title,{body}));else new Notification(title,{body})}catch(e){}}
function pollUnlock(){if(unlockTimer||mgrAccess)return;unlockTimer=setInterval(async()=>{if(!adminOpen||mgrAccess||document.hidden)return;
  try{const r=await call('unlockDates',{adminPin});const q=r.requests||{},fresh=Object.keys(q).filter(id=>!(id in unlockReqs));unlockReqs=q;
    if(fresh.length){fresh.forEach(id=>{notifyAdmin('🔓 '+q[id].name+' asks to enter older orders',(q[id].note||'Tap to open the admin panel'));toast(q[id].name+' asks to unlock older dates')});renderAdmin()}}catch(e){}},180000)}
function unlockBanner(){if(mgrAccess)return null;const ids=Object.keys(unlockReqs||{});if(!ids.length)return null;
  const act=(id,reject)=>async e=>{e.target.disabled=true;try{const r=await call('unlockDates',{adminPin,staffId:id,reject});unlockReqs=r.requests||{};toast(reject?'Declined':unlockReqsName(id)+' unlocked for today');renderAdmin()}catch(x){toast(x.message);e.target.disabled=false}};
  return el('div',{class:'panel',style:'border:2px solid #7b3fa0'},el('h3',{text:'🔓 Unlock requests · '+ids.length}),
    ...ids.map(id=>{const q=unlockReqs[id];return el('div',{class:'staffrow'},el('div',{},el('div',{style:'font-weight:600',text:q.name+' wants to enter older orders'}),el('div',{class:'meta',text:'Asked at '+q.time+(q.note?' · '+q.note:'')})),
      el('div',{class:'row'},el('button',{class:'btn primary',type:'button',text:'Approve for today',onclick:act(id,false)}),el('button',{class:'btn',type:'button',text:'Decline',onclick:act(id,true)})))}))}
function unlockReqsName(id){const s=(staff||[]).find(x=>x.id===id);return s?s.name:id}
/* Dispatch tab opens for anyone who has Orders (or Dispatch) — ticking dispatched is an Orders action on the server */
const hasTab=(acc,t)=>(acc||[]).includes(t)||((t==='dispatch'||t==='daily'||t==='cod'||t==='customers'||t==='couriers')&&(acc||[]).includes('orders'));
const can=t=>!mgrAccess||(t!=='ads'&&t!=='plan'&&(hasTab(mgrAccess,t)||(t==='expense'&&hasTab(mgrAccess,'money'))||(t==='stock'&&(hasTab(mgrAccess,'products')||hasTab(mgrAccess,'orders'))))); /* Ads (spend) is owner only */
/* drops the Leads column (index i) from a header/row list for people without the Leads tab */
const xL=(a,i)=>can('sales')?a:a.filter((_,j)=>j!==i);
const ADMIN_TABS=[['dash','Dashboard'],['plan','🎯 Target Plan'],['crm','📊 CRM Center'],['arena','Arena'],['reports','Reports'],['register','Register'],['orders','Orders'],['customers','Customers'],['dispatch','Dispatch'],['couriers','🚚 Couriers'],['daily','Daily sold'],['cod','COD'],['outprod','🧵 Outside production'],['products','Products'],['stock','📦 Stock'],['money','💰 Money'],['expense','🧾 Expenses'],['work','Work'],['content','🎬 Content'],['sales','Leads'],['ads','Ads'],['cash','💸 Cash split'],['salary','Salary'],['staff','Staff'],['ai','✨ AI Assistant']];
const TITLES={home:'Couplo Team',kiosk:'Check in / out',orders:'My page',admin:'Admin'};
let aiChat=[],aiBusy=false; /* declared before show() uses it (fixes 'Cannot access aiChat before initialization') */
function show(v){view=v;adminOpen=v==='admin';['home','kiosk','admin','orders'].forEach(id=>{$('#'+id).hidden=id!==v});
  document.querySelector('.brand h1').textContent=TITLES[v];banner('');
  if(v!=='kiosk')loadKioskStop();if(v!=='admin'){$('#admin').replaceChildren();adminPin=null;mgrAccess=null;aiChat=[]}window.scrollTo(0,0)}
function goHome(prefill){me=null;LS.del('couplo_me');myForget();show('home');renderHome(prefill)}
function openKiosk(){show('kiosk');loadKiosk()}
function renderHome(prefill){
  const idI=el('input',{id:'lg-id',type:'text',autocomplete:'username',autocapitalize:'none',spellcheck:'false',placeholder:'Your name, e.g. vinaya',value:prefill||LS.get('couplo_last_id')||''});
  const pinI=el('input',{id:'lg-pin',type:'password',inputmode:'numeric',maxlength:'4',autocomplete:'current-password',placeholder:'4 digits'});
  const btn=el('button',{class:'btn primary big',type:'button',text:'Log in'});
  const staffDone=(r,pin)=>{me={id:r.staffId,name:r.name,pin,sales:r.sales};LS.set('couplo_me',JSON.stringify(me));LS.set('couplo_last_id',idI.value.trim());closeOv();portalTab='auto';show('orders');ordersHome()};
  const createPin=(sid,name)=>{let first=null;
    const ask=()=>pinSheet({title:first?'Repeat your new PIN':'Hi '+name+'! Create your PIN',sub:first?'Type the same 4 digits again':'Choose 4 digits only you know. You will use it to log in and to mark IN/OUT.',onDone:async v=>{
      if(!first){first=v;setTimeout(ask,150);return}
      if(v!==first){first=null;toast('PINs did not match. Try again.');setTimeout(ask,150);return}
      try{const r=await call('setMyPin',{staffId:sid,newPin:v});toast('PIN created');staffDone(r,v)}catch(e){closeOv();toast(e.message)}}});
    ask()};
  btn.onclick=async()=>{const id=idI.value.trim(),pin=pinI.value.trim();
    if(!id){toast('Type your ID.');idI.focus();return}
    btn.disabled=true;btn.textContent='Checking…';
    try{
      if(id.toLowerCase()==='admin'){
        const c=await call('adminCheck',{adminPin:pin});
        if(c.needSetup){askAdminPin()}
        else if(c.valid){adminPin=pin;mgrAccess=null;LS.set('couplo_last_id','admin');openAdmin()}
        else toast('Wrong admin PIN.');
      }else{
        if(!/^\d{4}$/.test(pin)&&pin!==''){toast('PIN is 4 digits.');}
        else{const r=await call('portalLogin',{staffId:id,pin});staffDone(r,pin)}
      }
    }catch(e){if(e.needPin)createPin(e.staffId,e.name);else toast(e.message==='Wrong PIN'?'Wrong PIN. Try again.':e.message==='Staff ID not found'?'No staff with that ID. Use your name, e.g. vinaya.':e.message)}
    btn.disabled=false;btn.textContent='Log in'};
  [idI,pinI].forEach(i=>i.addEventListener('keydown',e=>{if(e.key==='Enter')btn.click()}));
  const keep=el('input',{id:'kiosk-keep',type:'checkbox'});keep.checked=LS.get('couplo_mode')==='kiosk';
  keep.onchange=()=>{keep.checked?LS.set('couplo_mode','kiosk'):LS.del('couplo_mode');toast(keep.checked?'This phone will open the check-in screen first':'This phone will open the login page first')};
  $('#home').replaceChildren(
    el('div',{class:'panel homecard'},el('h3',{text:'Log in'}),
      el('label',{class:'f',for:'lg-id'},'ID',idI),el('label',{class:'f',for:'lg-pin'},'PIN',pinI),btn,
      el('p',{class:'hint',text:'Staff: your name and your PIN (first PIN is 1234). Owner / HR: type admin and the admin PIN. Forgot your PIN? Ask HR.'})),
    el('div',{class:'panel homecard'},el('h3',{text:'Office check-in'}),
      el('p',{class:'hint',text:'For the office phone: everyone taps their name to mark IN and OUT.'}),
      el('button',{class:'btn big',type:'button',text:'Open check-in screen (IN / OUT)',onclick:openKiosk}),
      el('label',{for:'kiosk-keep',style:'display:flex;gap:8px;align-items:center;font-weight:500'},keep,'Always open the check-in screen on this phone')));
}

$('#kiosk-login').onclick=()=>{show('home');renderHome()};

/* ---------- PIN pad ---------- */
function pinSheet({title,sub,len=4,onDone}){
  let v='',busy=false;const dots=el('div',{class:'dots'});
  const draw=bad=>{dots.replaceChildren(...Array.from({length:len},(_,i)=>el('span',{class:i<v.length?'f':''})));dots.classList.toggle('bad',!!bad)};
  draw();
  const press=async k=>{if(busy)return;if(k==='⌫'){v=v.slice(0,-1);draw();return}if(k==='✕'){closeOv();return}if(v.length>=len)return;v+=k;draw();
    if(v.length===len){busy=true;const ok=await onDone(v);busy=false;if(ok===false){setTimeout(()=>{v='';draw(true)},200)}}};
  const keys=['1','2','3','4','5','6','7','8','9','✕','0','⌫'];
  openOv(el('h2',{text:title}),sub?el('p',{text:sub}):null,dots,el('div',{class:'pad'},...keys.map(k=>el('button',{type:'button',text:k,'aria-label':k==='⌫'?'Delete':k==='✕'?'Cancel':k,onclick:()=>press(k)}))));
}

/* ---------- kiosk ---------- */
let kStaff=[], kAtt={}, kTimer=null, kCfg={lateAfter:'09:40',minHours:8};
function statusOf(r){
  if(!r)return{cls:'none',txt:'Not checked in'};
  if(r.status==='leave')return{cls:'leave',txt:'Leave'};
  if(r.status==='wfh')return{cls:'wfh',txt:'Work from home'};
  if(r.in&&!r.out)return{cls:'in',txt:'IN since '+t12(r.in)};
  if(r.in&&r.out)return{cls:'out',txt:'OUT at '+t12(r.out)};
  return{cls:'none',txt:'Not checked in'};
}
const byOrder=(a,b)=>(a.order??99)-(b.order??99)||a.name.localeCompare(b.name);
/* SPEED: the last list is kept on the phone, so names show at once; fresh data comes in behind it */
function kioskApply(j){kStaff=j.staff.sort(byOrder);kAtt=Object.assign({},j.att||{});for(const id in kPend)if(kPend[id].rec)kAtt[id]=kPend[id].rec;kCfg={lateAfter:j.lateAfter||'09:40',minHours:Number(j.minHours)||8}}
let kPend={};
async function loadKiosk(){
  clearTimeout(kTimer);
  if(!kStaff.length){try{const c=JSON.parse(LS.get('couplo_kiosk')||'null');if(c&&c.staff){if(c.today!==ymd(new Date()))c.att={};kioskApply(c);renderTiles()}}catch(e){}}
  try{const j=await call('kiosk');LS.set('couplo_kiosk',JSON.stringify(j));kioskApply(j);banner('');renderTiles()}
  catch(e){banner('Cannot reach the sheet. Check the internet connection.')}
  if(view==='kiosk')kTimer=setTimeout(loadKiosk,60000);
}
function loadKioskStop(){clearTimeout(kTimer)}
function renderTiles(){
  const g=$('#tiles');
  if(!kStaff.length){g.replaceChildren(el('div',{class:'empty',text:'No staff yet. Open Admin → Staff to add your team.'}));return}
  g.replaceChildren(...kStaff.map(s=>{const st=kPend[s.id]?{cls:'wfh',txt:'Saving '+kPend[s.id].kind+'…'}:statusOf(kAtt[s.id]);
    return el('button',{class:'tile',type:'button',onclick:()=>startPunch(s)},
      el('div',{},el('div',{class:'nm',text:s.name}),s.role?el('div',{class:'role',text:roleText(s.role)}):null),
      el('span',{class:'chip '+st.cls,text:st.txt}))}));
}
function startPunch(s){
  if(kPend[s.id]){toast(s.name+': still saving, wait a moment.');return}
  if(s.hasPin)pinSheet({title:s.name,sub:'Enter your 4-digit PIN',onDone:v=>{punchSheet(s,v)}});
  else punchSheet(s,'');
}
function punchSheet(s,pin){
  const r=kAtt[s.id], now=hm(new Date());
  const kids=[el('h2',{text:s.name}),el('p',{text:'Time now: '+t12(now)})];
  if(r&&(r.status==='leave'||r.status==='wfh')){kids.push(el('p',{text:'Today is marked as '+(r.status==='leave'?'leave':'work from home')+'. Ask HR to change it if you are here.'}),el('button',{class:'btn',type:'button',text:'Close',onclick:closeOv}));openOv(...kids);return}
  /* SPEED: the screen closes at once and the tile shows "Saving…"; the sheet is updated in the background.
     If the PIN was wrong or the internet failed, the tile goes back and a message says so. */
  const send=async(reason)=>{
    const kind=(!r||!r.in)?'IN':'OUT', t=hm(new Date());
    kPend[s.id]={kind};renderTiles();closeOv();toast(s.name+' · '+kind+' at '+t12(t)+' · saving…');
    try{const j=await call('punch',{staffId:s.id,pin,reason:reason||''});
      delete kPend[s.id];kAtt[s.id]=j.rec;renderTiles();toast('✓ '+s.name+' · '+(j.kind==='in'?'IN':'OUT')+' at '+t12(j.time)+' saved'+(reason?' · reason saved':''))}
    catch(e){delete kPend[s.id];renderTiles();
      if(e.need){reasonSheet(s,e.need,e.time,e.inTime,async rs=>{closeOv();await send(rs)});return}
      toast(e.message==='Wrong PIN'?'✕ '+s.name+': wrong PIN. Not saved — try again.':'✕ '+s.name+': not saved. Check the internet and try again.')}
  };
  /* late / early is checked on the phone, so there is no extra trip to the sheet */
  const go=(btn)=>{btn.disabled=true;const t=hm(new Date());
    if((!r||!r.in)&&toMin(t)>toMin(kCfg.lateAfter)){reasonSheet(s,'late',t,null,send);return}
    if(r&&r.in&&!r.out&&toMin(t)-toMin(r.in)<(Number(s.hours)||kCfg.minHours)*60){reasonSheet(s,'early',t,r.in,send);return}
    send('')};
  let label;
  if(!r||!r.in)label='IN  ·  '+t12(now);
  else if(!r.out){kids.push(el('p',{text:'You came in at '+t12(r.in)+'.'}));label='OUT  ·  '+t12(now)}
  else{kids.push(el('p',{text:'Today: IN '+t12(r.in)+', OUT '+t12(r.out)+'. OUT is already marked and cannot be changed here. If it is wrong, ask admin.'}),el('button',{class:'btn',type:'button',text:'Close',onclick:closeOv}));openOv(...kids);return}
  const b=el('button',{class:'btn primary big',type:'button',text:label});b.onclick=()=>go(b);
  kids.push(b,el('button',{class:'btn',type:'button',text:'Cancel',onclick:closeOv}));
  openOv(...kids);
}

function reasonSheet(s,kind,time,inTime,send){
  const late=kind==='late';
  const txt=el('textarea',{id:'reason',rows:'3',placeholder:'Write the real reason in your own words…',style:'font:500 15px var(--f-body);padding:10px 12px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--ink);width:100%'});
  const ok=el('button',{class:'btn primary big',type:'button',text:(late?'IN':'OUT')+'  ·  '+t12(time)});
  ok.onclick=async()=>{const r=txt.value.trim();if(r.length<10){toast('Please write the full reason (at least 10 letters).');txt.focus();return}ok.disabled=true;ok.textContent='Saving…';
    try{await send(r)}catch(e){closeOv();toast('Could not save. Check the internet and try again.')}};
  const worked=inTime?Math.max(0,toMin(time)-inMin(inTime,ymd(new Date()))):0;
  openOv(el('h2',{text:s.name}),
    el('p',{text:late?('You are coming in at '+t12(time)+'. Why are you late?'):('You came at '+t12(inTime)+' and worked '+fmtMin(worked)+' (less than '+(Number(s.hours)||kCfg.minHours)+' hours). Why are you leaving early?')}),
    txt,ok,el('button',{class:'btn',type:'button',text:'Cancel',onclick:closeOv}));
  setTimeout(()=>txt.focus(),50);
}

/* ---------- admin ---------- */
let adminAd={}; /* Meta ad spend per day (owner only) */
let adminMonth=null, adminView='dash', salesDate=null, staff=[], adminRecs={}, adminSales={}, adminPay={}, drafts={}, todayStr=ymd(new Date());
function askAdminPin(){
  call('adminCheck',{adminPin:''}).then(j=>{
    if(j.needSetup){let first=null;
      const ask=()=>pinSheet({title:first?'Repeat admin PIN':'Set an admin PIN',sub:'Only the owner and HR should know this PIN.',onDone:async v=>{
        if(!first){first=v;setTimeout(ask,150);return}
        if(v!==first){first=null;toast('PINs did not match. Try again.');setTimeout(ask,150);return}
        try{await call('setAdminPin',{newPin:v});adminPin=v;closeOv();openAdmin()}catch(e){toast(e.message)}}});
      ask();return}
    pinSheet({title:'Admin',sub:'Enter the admin PIN',onDone:async v=>{const c=await call('adminCheck',{adminPin:v});if(!c.valid)return false;adminPin=v;closeOv();openAdmin()}});
  }).catch(()=>toast('Cannot reach the sheet.'));
}
function openAdmin(){closeOv();show('admin');if(window.__shared&&can('money')){adminView='money';MNY.view='up';MNY.sharedChecked=false;window.__shared=0}salesDate=ymd(new Date());call('reportSettings',{adminPin}).then(r=>{const h=Number(r&&r.minHours);if(h>0&&h!==adminMinH){adminMinH=h;if(adminMonth)renderAdmin()}}).catch(()=>{});loadMonth(ymOf(new Date()))}
async function loadMonth(m){
  adminMonth=m;
  if(salesDate&&salesDate.slice(0,7)!==m)salesDate=m+'-01';
  $('#admin').replaceChildren(el('div',{class:'empty',text:'Loading '+m+'…'}));
  try{const j=await call('month',{adminPin,month:m});todayStr=j.today;staff=j.staff;if(j.products)products=j.products;if(j.tasks)tasks=j.tasks;adminWork=j.work||[];if(j.holidays)holidays=j.holidays;unlockReqs=j.unlockReqs||{};pollUnlock();loadOpAlerts();
    adminRecs={};j.att.forEach(r=>adminRecs[r.date+'__'+r.staffId]=r);
    adminSales={};const sx=k=>adminSales[k]=adminSales[k]||{leads:0,premium:0,affordable:0,amount:0};
    j.sales.forEach(r=>{const x=sx(r.date+'__'+r.staffId);x.leads=+r.leads||0;x.calls=+r.calls||0;x.answered=+r.answered||0;x.missed=+r.missed||0;x.called=+r.called||0});
    adminAd={};(j.adspend||[]).forEach(r=>adminAd[r.date]=+r.amount||0);adminOrders=j.orders||[];adminOrders.forEach(o=>{const x=sx(o.date+'__'+o.staffId);if(o.type==='affordable')x.affordable++;else x.premium++;x.amount+=(+o.amount||0)});
    rpCache[m]=j;prizeRule=j.prize||prizeRule;adminPay={};j.pay.forEach(r=>adminPay[r.staffId]={advance:+r.advance||0,extra:+r.extra||0,note:r.note||''});
    renderAdmin()}
  catch(e){$('#admin').replaceChildren(el('div',{class:'empty',text:'Could not load: '+e.message}))}
}
const reload=()=>loadMonth(adminMonth);
function monthDates(m){const[y,mo]=m.split('-').map(Number);const n=new Date(y,mo,0).getDate();return Array.from({length:n},(_,i)=>new Date(y,mo-1,i+1))}
const activeStaff=()=>staff.filter(s=>s.left?!staffGone(s,adminMonth||ymOf(new Date())):s.active!==false).sort(byOrder);
const salesStaff=()=>staff.filter(s=>s.sales&&!staffGone(s,adminMonth||ymOf(new Date()))).sort(byOrder);
/* fixed-salary staff are paid only between their start month and stop month (Staff → Edit) */
const fixedOn=(s,m)=>!!s.payFixed&&(!s.fixedFrom||m>=s.fixedFrom)&&(!s.fixedTo||m<=s.fixedTo);
const payStaff=()=>staff.filter(s=>staffGone(s,adminMonth||ymOf(new Date()))?false:s.payFixed?fixedOn(s,adminMonth||ymOf(new Date())):(s.active!==false||s.sales||(s.allowHist||[]).some(x=>x.amount>0))).sort(byOrder);
/* fixed extra (e.g. HR allowance) for a month: the latest amount set from that month or before. 0 before the first one */
const allowFor=(s,m)=>{let a=0;(s&&s.allowHist||[]).forEach(x=>{if(x.from<=m)a=Number(x.amount)||0});return a};
function ordersOn(ds,sid){const x=adminSales[ds+'__'+sid];return x?x.premium+x.affordable:0}
/* overtime (admin only): time worked beyond the office minimum hours (Settings → minHours, default 8). Under 15 min is ignored. */
let adminMinH=8;
function otMin(r){r=fixRec(r);if(!r||r.status==='leave'||r.status==='wfh'||(r.date||'')<OT_FROM)return 0;const a=inMin(r.in,r.date),b=toMin(r.out);if(a==null||b==null)return 0;const x=b-a-hoursOf(r.staffId)*60;return x>=15?x:0}
/* hours a day for one person (Admin → Staff → Edit), else the office rule */
function hoursOf(id){const p=(typeof staff!=='undefined'&&staff||[]).find(x=>x.id===id);return (p&&Number(p.hours)>0)?Number(p.hours):adminMinH}
function cellInfo(r){
  if(!r)return null;r=fixRec(r);
  if(r.status==='leave')return{txt:'LEAVE',cls:'leave'};
  if(r.status==='wfh')return{txt:'WFH',cls:'wfh'};
  const a=inMin(r.in,r.date),b=toMin(r.out);
  return{txt:(r.in?t12(r.in):'?')+' – '+(r.out?t12(r.out):'no OUT'),hrs:(a!=null&&b!=null)?b-a:null,noOut:!r.out};
}
/* Couplo salary rules: salary ÷ days in month; Sundays paid unless leave/absent on both the Saturday before and Monday after;
   6h+ = full day, under 6h = half day; a sales person's WFH day is paid only if orders were entered for that day.
   A sales person marked LEAVE (not Sunday) who still entered orders that day is counted as a paid work-from-home day. */
/* Weekly bonus money for one sales person in month m: every Mon–Sun week whose Sunday is in that month. Goes into the Bonus column by itself. */
const bonusPrev=m=>{const f=m+'-01',mon=addDays(f,-((new Date(f+'T12:00:00').getDay()+6)%7));return maxD(mon,PRIZE_START)<f&&m+'-31'>=PRIZE_START?mon.slice(0,7):null};
const bonusReady=m=>{const q=bonusPrev(m);return !q||!!rpCache[q]};
const bonusLoad=async m=>{const q=bonusPrev(m);if(q&&!rpCache[q])rpCache[q]=await call('month',{adminPin,month:q})};
function weeklyBonus(m,s){
  const out={amount:0,weeks:[]};if(!s.sales||m+'-31'<PRIZE_START)return out;
  const R=prizeRule||PRIZE_DEF,min=+R.min||PRIZE_DEF.min,amt=+R.amount||PRIZE_DEF.amount,q=bonusPrev(m);
  const all=(adminOrders||[]).concat(q&&rpCache[q]?rpCache[q].orders||[]:[]),of1=id=>all.filter(o=>o.staffId===id),mine=of1(s.id);
  monthDates(m).filter(d=>d.getDay()===0).forEach(d=>{const to=ymd(d),from=maxD(addDays(to,-6),PRIZE_START);if(to<PRIZE_START)return;
    const n=prizeCount(mine,from,to);if(n<min)return;
    if(R.who==='top'&&salesStaff().some(x=>x.id!==s.id&&prizeCount(of1(x.id),from,to)>n))return;
    out.amount+=amt;out.weeks.push({from,to,n})});
  return out}
function calcPay(m,s){
  const dates=monthDates(m), td=todayStr, nd=dates.length;
  const val={}, info={full:0,half:0,leave:0,absent:0,wfhPaid:0,wfhUnpaid:0,leaveWfh:0,sunPaid:0,sunCut:0,noOut:0,mins:0,ot:0};
  for(const d of dates){const ds=ymd(d);if(ds>td){val[ds]=null;continue}if(d.getDay()===0)continue;
    const r=fixRec(adminRecs[ds+'__'+s.id]);
    if(!r){val[ds]=ds===td?null:0;if(ds!==td)info.absent++;continue}
    if(r.status==='leave'){if(s.sales&&ordersOn(ds,s.id)>0){val[ds]=1;info.wfhPaid++;info.leaveWfh++}else{val[ds]=0;info.leave++}continue}
    if(r.status==='wfh'){if(s.sales){const ok=ordersOn(ds,s.id)>0;val[ds]=ok?1:0;ok?info.wfhPaid++:info.wfhUnpaid++}else{val[ds]=1;info.wfhPaid++}continue}
    const a=inMin(r.in,r.date),b=toMin(r.out);
    if(a!=null&&b!=null){const h=b-a;info.mins+=h;info.ot=(info.ot||0)+otMin(r);if(h>=360){val[ds]=1;info.full++}else{val[ds]=.5;info.half++}}
    else if(a!=null){val[ds]=1;info.full++;if(ds!==td)info.noOut++}
    else{val[ds]=0;info.absent++}}
  for(const d of dates){if(d.getDay()!==0)continue;const ds=ymd(d);if(ds>td){val[ds]=null;continue}
    const nb=[-1,1].map(o=>{const x=new Date(d);x.setDate(x.getDate()+o);return ymd(x)}).filter(x=>x in val&&val[x]!==null);
    const cut=nb.length>0&&nb.every(x=>val[x]===0);val[ds]=cut?0:1;cut?info.sunCut++:info.sunPaid++}
  info.worked=info.full+info.half+info.wfhPaid;info.otRaw=info.ot;info.otCut=info.worked<OT_MIN_DAYS&&info.ot>0;if(info.worked<OT_MIN_DAYS)info.ot=0;
  const paid=Object.values(val).reduce((t,v)=>t+(v||0),0);
  const fixed=!!s.payFixed, fixedActive=fixed&&fixedOn(s,m), salary=fixed&&!fixedActive?0:(Number(s.salary)||0), perDay=salary/nd, earned=fixed?salary:Math.round(perDay*paid);
  if(fixed){info.ot=0;info.otCut=false} /* fixed monthly: no per-day or overtime money */
  const allow=Math.round(allowFor(s,m)), allowName=s.allowanceName||'Allowance';
  const perHour=perDay/hoursOf(s.id), otPay=Math.round(perHour*(info.ot||0)/60);
  const p=adminPay[s.id]||{}; const adv=p.advance||0, wb=weeklyBonus(m,s), extra=(p.extra||0)+wb.amount;
  return{...info,val,wb,nd,paid,salary,perDay,perHour,otPay,earned,adv,extra,fixed,allow,allowName,net:earned+allow+otPay+extra-adv,note:p.note||'',future:dates.some(d=>ymd(d)>td)};
}
function adminNav(){
  const views=ADMIN_TABS.filter(([v])=>can(v));
  if(mgrAccess&&me){/* staff with given tabs: their own tabs and the given tabs sit in one bar, on one page */
    const own=(me.portalTabs||[['arena','🏆 Arena'],['att','My attendance']]).map(([v,t])=>el('button',{role:'tab',type:'button','aria-selected':'false',text:t,onclick:()=>{portalTab=v;show('orders');ordersHome()}}));
    return el('nav',{class:'tabs',role:'tablist'},...own,...views.map(([v,t])=>el('button',{role:'tab',type:'button','aria-selected':String(adminView===v),text:t,onclick:()=>{adminView=v;renderAdmin()}})));
  }
  return el('nav',{class:'tabs',role:'tablist'},...views.map(([v,t])=>el('button',{role:'tab',type:'button','aria-selected':String(adminView===v),text:t,onclick:()=>{adminView=v;renderAdmin()}})));
}
function monthPicker(){
  const now=new Date(),opts=[];for(let i=0;i<12;i++){const d=new Date(now.getFullYear(),now.getMonth()-i,1);opts.push(el('option',{value:ymOf(d),selected:ymOf(d)===adminMonth,text:MON[d.getMonth()]+' '+d.getFullYear()}))}
  return el('select',{id:'mpick','aria-label':'Month',onchange:e=>loadMonth(e.target.value)},...opts);
}
function renderAdmin(){
  if(!adminOpen)return;
  if(!can(adminView))adminView=(ADMIN_TABS.find(([v])=>can(v))||['orders'])[0];
  courLoad();
  const back=null;
  const parts=[el('div',{class:'toolbar'},el('div',{class:'row'},adminView==='dash'||adminView==='customers'||adminView==='content'||adminView==='cash'||adminView==='outprod'||adminView==='expense'?null:monthPicker(),el('button',{class:'btn',type:'button',text:'Refresh',onclick:reload}),back,el('button',{class:'btn',type:'button',text:'Log out',onclick:()=>goHome()})),themeBtn())];
  const ub=unlockBanner();if(ub)parts.push(ub);
  const ob=opBanner();if(ob)parts.push(ob);
  if(!mgrAccess)parts.push(stockBanner());
  if(adminView==='dash')parts.push(...viewDashboard());
  else if(adminView==='plan')parts.push(...viewPlan());
  else if(adminView==='crm')parts.push(...(mgrAccess?[]:[lvPanel()]),...viewCrm());
  else if(adminView==='arena')parts.push(...viewArena());
  else if(adminView==='reports')parts.push(...viewReports());
  else if(adminView==='register')parts.push(...viewRegister());
  else if(adminView==='orders')parts.push(...viewOrders());
  else if(adminView==='customers')parts.push(...viewCustomers());
  else if(adminView==='dispatch')parts.push(...viewDashboard(true));
  else if(adminView==='couriers')parts.push(...viewCouriers());
  else if(adminView==='daily')parts.push(...viewDailySold());
  else if(adminView==='cod')parts.push(...viewCod());
  else if(adminView==='products')parts.push(...viewProducts());
  else if(adminView==='stock')parts.push(...viewStock());
  else if(adminView==='money')parts.push(...viewMoney());
  else if(adminView==='expense')parts.push(...viewExpense());
  else if(adminView==='work')parts.push(...viewWork());
  else if(adminView==='sales')parts.push(...viewSales());
  else if(adminView==='ads')parts.push(...viewAds());
  else if(adminView==='salary')parts.push(...viewSalary());
  else if(adminView==='ai')parts.push(...viewAi());
  else if(adminView==='content')parts.push(...viewContent());
  else if(adminView==='cash')parts.push(...viewCash());
  else if(adminView==='outprod')parts.push(...viewOutprod());
  else parts.push(...viewStaff());
  /* tabs: a menu on the left on wide screens, a wrapping bar on top on phones (CSS .adm) */
  $('#admin').replaceChildren(el('div',{class:'adm'},adminNav(),el('div',{class:'admmain'},...parts)));
}
/* Light / Dark / Auto (follows the phone or computer setting) — remembered on this device */
const THEMES=[['auto','Theme: Auto'],['light','Theme: Light'],['dark','Theme: Dark']];
function applyTheme(t){if(t==='light'||t==='dark')document.documentElement.dataset.theme=t;else delete document.documentElement.dataset.theme}
function themeBtn(){const cur=LS.get('theme')||'auto',i=Math.max(0,THEMES.findIndex(x=>x[0]===cur));
  return el('button',{class:'btn',type:'button',text:THEMES[i][1],title:'Change theme','aria-label':'Theme: '+THEMES[i][0]+'. Tap to change',onclick:()=>{const n=THEMES[(i+1)%THEMES.length][0];LS.set('theme',n);applyTheme(n);renderAdmin()}})}
function viewRegister(){
  const m=adminMonth, list=activeStaff(), td=todayStr;
  let inN=0,outN=0,noneN=0,lvN=0;
  list.forEach(s=>{const st=statusOf(adminRecs[td+'__'+s.id]).cls;if(st==='in')inN++;else if(st==='out')outN++;else if(st==='leave'||st==='wfh')lvN++;else noneN++});
  const todayPanel=m===td.slice(0,7)?el('div',{class:'panel'},el('h3',{text:'Today'}),el('div',{class:'stats'},
    el('div',{},el('b',{class:'mono',text:String(inN)}),el('span',{text:'In office'})),
    el('div',{},el('b',{class:'mono',text:String(outN)}),el('span',{text:'Gone home'})),
    el('div',{},el('b',{class:'mono',text:String(lvN)}),el('span',{text:'Leave / WFH'})),
    el('div',{},el('b',{class:'mono',text:String(noneN)}),el('span',{text:'Not in yet'})))):null;
  const dates=monthDates(m);
  const thead=el('thead',{},el('tr',{},el('th',{text:'Date'}),...list.map(s=>el('th',{},staffLink(s)))));
  const tbody=el('tbody');
  dates.forEach(d=>{const ds=ymd(d);const sun=d.getDay()===0;
    const tr=el('tr',{class:sun?'sun':''},el('th',{},el('span',{class:'mono',text:pad2(d.getDate())}),' '+DAYS[d.getDay()].slice(0,3)));
    list.forEach(s=>{const r=adminRecs[ds+'__'+s.id];const ci=cellInfo(r);
      const c=el('td',{class:'cell',title:'Edit '+s.name+' on '+ds,onclick:()=>editCell(s,ds,r)});
      if(ci){if(ci.cls)c.append(el('span',{class:'chip '+ci.cls,text:ci.txt}));else{c.append(el('span',{class:'mono'+(ci.noOut&&ds!==td?' flag':''),text:ci.txt}));if(ci.hrs!=null)c.append(el('div',{class:'c-hrs mono',text:fmtMin(ci.hrs)+(ci.hrs<360?' · half day':'')}));{const ot=otMin(r);if(ot)c.append(el('div',{class:'c-hrs mono',style:'color:#0a7a3d;font-weight:600',text:'OT '+fmtMin(ot)}))}if(r.lateReason)c.append(el('div',{class:'c-hrs flag',text:'Late: '+r.lateReason}));if(r.earlyReason)c.append(el('div',{class:'c-hrs flag',text:'Early: '+r.earlyReason}))}}
      else c.append(el('span',{class:'c-hrs',text:sun?'':'—'}));
      tr.append(c)});
    tbody.append(tr)});
  const otTot=list.map(s=>calcPay(adminMonth,s));
  const tfoot=el('tfoot',{},el('tr',{},el('th',{text:'OT total'}),...otTot.map(c=>c.otCut?el('td',{class:'mono',style:'color:#999',title:'Only '+c.worked+' working days — OT is added from '+OT_MIN_DAYS+' days',text:'0 (under '+OT_MIN_DAYS+' days)'}):el('td',{class:'mono',style:c.ot?'color:#0a7a3d;font-weight:700':'',text:c.ot?fmtMin(c.ot):'—'}))));
  const reg=el('div',{class:'panel'},
    el('div',{class:'toolbar'},el('h3',{text:'Monthly register'}),el('button',{class:'btn primary',type:'button',text:'Download Excel',onclick:()=>exportXlsx(m)})),
    el('p',{class:'hint',text:'Tap a name for full details. Tap any cell to fix a time or mark leave / work from home. Under 6 hours shows as a half day. Red means OUT was not tapped. From 14 Nov: hours count from 9:30 AM even if someone comes earlier. Green OT = overtime: time worked beyond '+adminMinH+' hours. Overtime is added only if the person worked at least '+OT_MIN_DAYS+' days in the month.'}),
    list.length?el('div',{class:'scroll'},el('table',{},thead,tbody,tfoot)):el('div',{class:'empty',text:'Add staff in the Staff tab to see the register.'}));
  return[todayPanel,reg];
}
/* Ads dashboard (owner only): Meta spend (AdSpend sheet, filled every morning) against leads, orders and sales of the month */
function viewAds(){
  const m=adminMonth, list=salesStaff(), td=todayStr;
  const dates=monthDates(m).filter(d=>ymd(d)<td); /* till yesterday: today's spend comes in tomorrow morning */
  if(!dates.length)return[el('div',{class:'empty',text:'Nothing yet for this month — numbers show from the 2nd (till yesterday).'})];
  const day=dates.map(d=>{const ds=ymd(d);let L=0,O=0,Am=0;list.forEach(s=>{const x=adminSales[ds+'__'+s.id];if(x){L+=x.leads||0;O+=(x.premium||0)+(x.affordable||0);Am+=x.amount||0}});return{d,ds,Sp:adminAd[ds]||0,L,O,Am}});
  const sum=a=>a.reduce((t,r)=>({Sp:t.Sp+r.Sp,L:t.L+r.L,O:t.O+r.O,Am:t.Am+r.Am}),{Sp:0,L:0,O:0,Am:0});
  const T=sum(day), last7=sum(day.slice(-7)), prev7=sum(day.slice(-14,-7));
  const per=(a,b)=>a&&b?rs(a/b):'—', roas=(am,sp)=>sp?(am/sp).toFixed(1)+'x':'—';
  /* good: 1 = higher is better, -1 = lower is better, 0 = neither */
  const chg=(a,b,good)=>{if(!a||!b)return'';const p=Math.round((a-b)/b*100);return(p>=0?'▲ ':'▼ ')+Math.abs(p)+'% vs week before'+(good&&p&&(p>0)===(good>0)?' 👍':'')};
  const kpi=(v,l,sub,cls)=>el('div',{class:'kpi'+(cls?' '+cls:'')},el('span',{text:l}),el('b',{class:'mono',text:String(v)}),sub?el('small',{text:sub}):null);
  const cpl7=last7.L?last7.Sp/last7.L:0, cplP=prev7.L?prev7.Sp/prev7.L:0;
  const month=el('div',{class:'panel'},el('h3',{text:'This month · '+monFull(m)}),el('div',{class:'kpis'},
    kpi(rs(T.Sp),'Ad spend',m===td.slice(0,7)?'till yesterday':''),kpi(rs(T.Sp*(1+GST_RATE)),'Ad spend + GST',rs(T.Sp)+' + '+rs(T.Sp*GST_RATE)+' GST (18%)'),kpi(T.L,'Leads'),kpi(per(T.Sp,T.L),'Cost / lead'),kpi(T.O,'Orders',T.L?Math.round(T.O/T.L*100)+'% of leads':''),
    kpi(per(T.Sp,T.O),'Cost / order'),kpi(rs(T.Am),'Sales'),kpi(roas(T.Am,T.Sp),'ROAS','sales ÷ ad spend')));
  const week=el('div',{class:'panel'},el('h3',{text:'Last 7 days'+(m===td.slice(0,7)?' (till yesterday)':' of the month')}),el('div',{class:'kpis'},
    kpi(rs(last7.Sp),'Ad spend',chg(last7.Sp,prev7.Sp,0)),kpi(last7.L,'Leads',chg(last7.L,prev7.L,1)),kpi(cpl7?rs(cpl7):'—','Cost / lead',chg(cpl7,cplP,-1)),
    kpi(last7.O,'Orders',chg(last7.O,prev7.O,1)),kpi(per(last7.Sp,last7.O),'Cost / order'),kpi(roas(last7.Am,last7.Sp),'ROAS')));
  const lbl=r=>({label:String(r.d.getDate()),sun:r.d.getDay()===0});
  const ch=(t,cols,note)=>el('div',{class:'panel'},el('h3',{text:t}),note?el('p',{class:'hint',text:note}):null,el('div',{class:'scroll chartscroll'},colChart(cols,true)));
  const charts=[
    ch('Ad spend per day (₹)',day.map(r=>({...lbl(r),p:Math.round(r.Sp),a:0,tip:r.ds+': '+rs(r.Sp)}))),
    ch('Leads per day',day.map(r=>({...lbl(r),p:r.L,a:0,tip:r.ds+': '+r.L+' leads'}))),
    ch('Cost per lead per day (₹)',day.map(r=>({...lbl(r),p:r.Sp&&r.L?Math.round(r.Sp/r.L):0,a:0,tip:r.ds+': '+per(r.Sp,r.L)})),'Lower is better.')];
  const rows=day.slice().reverse();
  const table=el('div',{class:'panel'},el('h3',{text:'Day by day'}),el('div',{class:'scroll'},el('table',{},
    el('thead',{},el('tr',{},...['Date','Ad spend','Leads','Cost / lead','Orders','Cost / order','Sales','ROAS'].map(t=>el('th',{text:t})))),
    el('tbody',{},...rows.map(r=>el('tr',{},el('th',{},el('span',{class:'mono',text:pad2(r.d.getDate())}),' '+DAYS[r.d.getDay()].slice(0,3)),
      el('td',{class:'mono',text:r.Sp?rs(r.Sp):'—'}),el('td',{class:'mono',text:String(r.L)}),el('td',{class:'mono',text:per(r.Sp,r.L)}),
      el('td',{class:'mono',text:String(r.O)}),el('td',{class:'mono',text:per(r.Sp,r.O)}),el('td',{class:'mono',text:rs(r.Am)}),el('td',{class:'mono',text:roas(r.Am,r.Sp)})))),
    el('tfoot',{},el('tr',{},el('th',{text:'Total'}),el('td',{class:'mono',text:rs(T.Sp)}),el('td',{class:'mono',text:String(T.L)}),el('td',{class:'mono',text:per(T.Sp,T.L)}),
      el('td',{class:'mono',text:String(T.O)}),el('td',{class:'mono',text:per(T.Sp,T.O)}),el('td',{class:'mono',text:rs(T.Am)}),el('td',{class:'mono',text:roas(T.Am,T.Sp)}))))),
    el('p',{class:'hint',text:'Ad spend comes from Meta ("print and trend" account) every morning at 7. Leads come from the Leads tab; orders and sales from the orders entered in the app. Orders often come from leads of earlier days, so judge cost and ROAS over a week or month, not one day.'}));
  return[m===td.slice(0,7)?actionPlan(day,last7,prev7,T,list):null,month,week,...charts,table].filter(Boolean);
}
/* 🎯 Action plan (owner, current month): what each sales person must do and what ad budget the target needs.
   Worked out from the numbers (targets from Arena, leads/orders from the Leads tab, spend from Meta) — no AI cost. */
function actionPlan(day,last7,prev7,T,list){
  const box=el('div',{class:'panel',style:'border:2px solid var(--accent)'},el('h3',{text:'🎯 Action plan'}),el('div',{class:'hint',text:'Working it out…'}));
  (async()=>{try{
    const A=await call('arenaAdmin',{adminPin,day:todayStr,period:'month'});
    const sales=A.board.filter(r=>r.section==='Sales'), dl=Math.max(1,A.team.daysLeft||1);
    const tLeft=Math.max(0,A.team.monthTarget-A.team.month), needDay=tLeft/dl;
    const last7days=day.slice(-7).map(r=>r.ds), f1=x=>Math.round(x*10)/10;
    const pace=id=>last7days.reduce((t,ds)=>{const x=adminSales[ds+'__'+id];return t+(x?(x.premium||0)+(x.affordable||0):0)},0)/Math.max(1,last7days.length);
    const teamPace=sales.reduce((t,r)=>t+pace(r.id),0);
    const li=(icon,txt,sub)=>el('div',{style:'display:flex;gap:10px;align-items:flex-start;padding:8px 0;border-top:1px solid var(--line)'},el('span',{style:'font-size:18px;line-height:1.3',text:icon}),
      el('div',{},el('div',{style:'font-weight:600',text:txt}),sub?el('div',{class:'hint',style:'margin:0',text:sub}):null));
    const items=[];
    /* team */
    items.push(tLeft?li(teamPace>=needDay?'✅':'⚠️','Team: '+tLeft+' orders left in '+dl+' working days → need '+f1(needDay)+' a day',
        'Last 7 days the team did '+f1(teamPace)+' a day. '+(teamPace>=needDay?'On track — keep this speed.':'Short by '+f1(needDay-teamPace)+' orders a day.'))
      :li('🏆','Team target crossed: '+A.team.month+' of '+A.team.monthTarget+' orders','Everything from here is incentive.'));
    /* each sales person, biggest gap first */
    sales.map(r=>({r,need:r.left/dl,p:pace(r.id)})).sort((x,y)=>(y.need-y.p)-(x.need-x.p)).forEach(({r,need,p})=>{
      items.push(!r.left?li('🔥',r.name+': target crossed (+'+r.incentive+')','Last 7 days: '+f1(p)+' orders a day.')
        :li(p>=need?'✅':'👉',r.name+': '+r.left+' orders left → '+f1(need)+' a day',
          'Doing '+f1(p)+' a day now'+(p>=need?' — on track.':' — needs +'+f1(need-p)+' a day.')+(r.conv!=null?' Conversion '+r.conv+'% of '+r.leads+' leads.':'')))});
    /* ads budget */
    const conv=T.L?T.O/T.L:0, cpl7=last7.L?last7.Sp/last7.L:0, spDay=last7.Sp/Math.max(1,last7days.length);
    if(tLeft&&conv&&cpl7){
      const leadsNeed=Math.ceil(tLeft/conv), budDay=leadsNeed*cpl7/dl, chg=budDay-spDay;
      items.push(li(chg>spDay*0.1?'📈':chg<-spDay*0.1?'💰':'👌',
        chg>spDay*0.1?'Ads: raise the daily budget from '+rs(spDay)+' to about '+rs(budDay)+' (+'+rs(chg)+' a day)'
          :chg<-spDay*0.1?'Ads: the current '+rs(spDay)+' a day is more than the target needs ('+rs(budDay)+')'
          :'Ads: keep the daily budget at about '+rs(spDay),
        'To get '+tLeft+' more orders at '+f1(conv*100)+'% conversion you need ~'+leadsNeed+' leads; at '+rs(cpl7)+' a lead that is '+rs(leadsNeed*cpl7)+' over '+dl+' days.'+(chg<-spDay*0.1?' Keep it if you want to beat the target.':'')+(budDay>spDay*1.5?' That is a big jump — raise it step by step (about +25% every 3 days) and push conversion at the same time; better conversion lowers the budget needed.':'')));
    }
    const aov=T.O?T.Am/T.O:0, cpo=T.O?T.Sp/T.O:0;
    if(aov&&cpo)items.push(li(cpo<=aov*0.3?'💵':'⚠️','Each order costs '+rs(cpo)+' in ads and brings '+rs(aov)+' in sales',
      cpo<=aov*0.3?'Ads are paying back well ('+Math.round(cpo/aov*100)+'% of sales).':'Ads take '+Math.round(cpo/aov*100)+'% of each sale — work on conversion before raising budget.'));
    const cplP=prev7.L?prev7.Sp/prev7.L:0;
    if(cpl7&&cplP&&cpl7>cplP*1.2)items.push(li('🔎','Cost per lead went up '+Math.round((cpl7/cplP-1)*100)+'% this week ('+rs(cplP)+' → '+rs(cpl7)+')','Try a fresh creative or check which ad set got costlier.'));
    if(last7days.length&&!(adminAd[last7days[last7days.length-1]]))items.push(li('⛔','No ad spend yesterday','Check if the Meta ads are paused or the payment failed.'));
    box.replaceChildren(el('h3',{text:'🎯 Action plan'}),...items,el('p',{class:'hint',style:'margin:0',text:'Worked out from this month\'s targets, leads, orders and Meta spend. Refresh after new orders.'}));
  }catch(e){box.replaceChildren(el('h3',{text:'🎯 Action plan'}),el('div',{class:'hint',text:'Could not work it out: '+e.message}))}})();
  return box;
}
/* one line: is the Leadvyne CRM connected? Leads come in every hour; nothing to press here */
function lvPanel(){
  const t=String((crmData&&crmData.synced)||''),m=t.match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})/);
  const old=m?(Date.now()-new Date(m[1]+'T'+m[2]+':00+05:30').getTime())/36e5:null,newest=((crmData&&crmData.leads)||[]).reduce((a,l)=>String(l[1]||'')>a?String(l[1]):a,''),ok=old!==null&&old<4&&newest.slice(0,10)>=new Date(Date.now()-864e5+198e5).toISOString().slice(0,10);
  const wait=!crmData&&!crmErr;
  return el('div',{class:'panel',id:'lv-panel',style:'display:grid;gap:4px'},
    el('p',{role:'status',style:'margin:0;font-weight:700;color:'+(wait?'var(--muted)':ok?'var(--ok)':'var(--warn)'),text:wait?'Checking the CRM…':ok?'✓ CRM connected':m?'⚠ CRM leads are not coming in':'⚠ Could not check the CRM'}),
    wait?null:el('p',{class:'hint',style:'margin:0',text:m?'Leads updated '+dm(m[1])+', '+t12(m[2])+(ok?'. Orders move to Ordered every evening.':'. Ask Claude to check the CRM.'):'Tap Reload CRM to try again.'}));
}
/* 📊 CRM Center: leads from the Leadvyne CRM sheet, orders only from the app (matched by phone, last 10 digits).
   Five parts, each switched on/off by the owner (⚙️ at the bottom). Loaded once; Refresh loads it again. */
let crmData=null,crmBusy=false,crmErr='';
const CRM_PARTS=[['target','🎯 Target meter & top 3'],['funnel','🔻 Lead → order funnel'],['timing','🕒 When leads come'],['speed','⏱️ Days from first message to order'],['mix','🗣️ Language, bot score & product asked'],['calls','📞 Staff call list (Call first)']];
/* new Code.gs has crmCenter; until it is deployed, build the same data from the old leadMatch + allOrders (no language / bot score / product) */
async function crmLoad(){
  try{return await call('crmCenter',{adminPin})}
  catch(e){if(!/Unknown action/i.test(e.message))throw e}
  const[L,O]=await Promise.all([call('leadMatch',{adminPin}),call('allOrders',{adminPin})]);
  const leads=[];Object.entries(L.leads||{}).forEach(([p,rows])=>rows.forEach(r=>{if(r[3]!=='manual')leads.push([p,r[0],r[2]||'','','',-1])}));
  const orders=(O.orders||[]).map(o=>[String(o.phone||'').replace(/\D/g,'').slice(-10),String(o.date||''),o.staffId||'',+o.amount||0,(String(o.dispatched).toUpperCase()==='TRUE'||o.awb)?1:0,o.type==='affordable'?'A':'P']);
  let cfg=null;try{cfg=JSON.parse(LS.get('crmCfg')||'null')}catch(x){}
  cfg=cfg&&cfg.mods?cfg:{mods:{calls:false},revTarget:500000};
  return{ok:true,old:true,today:todayStr,cfg,leads,ints:[],orders,orderTarget:0,adspend:mgrAccess?[]:Object.entries(adminAd||{}),synced:L.synced||''};
}
/* 📞 Call first (sales staff): own CRM leads of the last 7 days with no order yet, best chances first (server ranks them) */
function myCallView(){
  const H=t=>el('h3',{text:t});
  const box=el('div',{class:'panel'},H('📞 Call first'),el('div',{class:'empty',text:'Loading your leads…'}));
  (async()=>{
    let j;try{j=await call('myCallList',{staffId:me.id,pin:me.pin})}
    catch(e){box.replaceChildren(H('📞 Call first'),el('div',{class:'empty',text:/Unknown action/i.test(e.message)?'Update the sheet script (Code.gs) first.':e.message}));return}
    const OUT={called:'✅ Called',noans:'📵 No answer',not:'🚫 Not interested'};
    const when=(d,t)=>(d===j.today?'today':dm(d))+' '+t12(t);
    const icon=(href,t,lbl)=>el('a',{href,target:href.startsWith('http')?'_blank':null,rel:'noopener','aria-label':lbl,text:t,style:'flex:0 0 auto;width:46px;height:46px;border-radius:50%;display:grid;place-items:center;background:var(--accent-soft);text-decoration:none;font-size:20px'});
    const card=x=>{
      const st=el('small',{style:'display:block;font-size:12.5px;'+(x.last?'color:var(--muted)':'color:var(--warn);font-weight:600'),text:x.last?OUT[x.last.outcome]+' · '+when(x.last.date,x.last.time):'Not called yet'});
      const wa=waLink(x.phone);let wrap;
      const btn=(oc,t)=>el('button',{class:'btn',type:'button',text:t,style:'flex:1 1 0;min-width:0;padding:10px 6px;font-size:13.5px',onclick:async e=>{const b=e.currentTarget;b.disabled=true;
        try{const r=await call('logCall',{staffId:me.id,pin:me.pin,phone:x.phone,outcome:oc});x.last={outcome:oc,date:r.date,time:r.time};
          if(oc==='not'){wrap.remove();toast('Removed from your list')}else{st.textContent=OUT[oc]+' · just now';st.style.color='var(--muted)';st.style.fontWeight='400';toast('Saved')}}
        catch(er){toast(er.message)}b.disabled=false}});
      wrap=el('div',{style:'border:1px solid var(--line);border-radius:14px;padding:12px;background:var(--surface);display:flex;flex-direction:column;gap:8px'},
        el('div',{style:'display:flex;gap:10px;align-items:center'},
          el('div',{style:'flex:1;min-width:0'},el('b',{style:'display:block;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis',text:x.name||'No name'}),
            el('small',{class:'mono',style:'display:block;color:var(--muted);font-size:12.5px',text:'+'+x.phone+' · came '+when(x.at.slice(0,10),x.at.slice(11))}),st),
          icon('tel:+'+x.phone,'📞','Call '+(x.name||'')),wa?icon(wa,'💬','WhatsApp '+(x.name||'')):null),
        (x.why.length||x.look)?el('div',{style:'display:flex;flex-wrap:wrap;gap:6px'},...x.why.map(w=>el('span',{class:'chip',style:'background:var(--accent-soft);color:var(--accent)',text:w})),
          x.look?el('span',{class:'chip',style:'background:var(--sunk);color:var(--ink);white-space:normal',text:'Wants: '+x.look}):null):null,
        el('div',{style:'display:flex;gap:6px'},btn('called','✅ Called'),btn('noans','📵 No answer'),btn('not','🚫 Not int.')));
      return wrap};
    const notYet=j.notCalled!=null?j.notCalled:j.list.filter(x=>!x.last).length;
    box.replaceChildren(H('📞 Call first'),
      el('div',{class:'stats'},el('div',{},el('b',{class:'mono',text:String(j.total)}),el('span',{text:'Leads, no order yet'})),el('div',{},el('b',{class:'mono',text:String(notYet)}),el('span',{text:'Not called yet'}))),
      el('p',{class:'hint',text:'Your CRM leads from the last 7 days who have not ordered. Top of the list = best chance: answered the bot, baby 1–6 months, asked for several items, came in the last 1–3 days. After each call, tap what happened.'}),
      j.list.length?el('div',{style:'display:flex;flex-direction:column;gap:10px'},...j.list.map(card)):el('div',{class:'empty',text:'No leads waiting. 🎉'}),
      j.total>j.list.length?el('p',{class:'hint',text:'Showing the top '+j.list.length+' of '+j.total+'.'}):null);
  })();
  return[box];
}
function viewCrm(){
  if(!crmData){
    if(!crmBusy&&!crmErr){crmBusy=true;crmLoad().then(j=>{crmData=j}).catch(e=>{crmErr=/Unknown action/i.test(e.message)?'Update the sheet script (Code.gs) first, then deploy a new version.':e.message}).finally(()=>{crmBusy=false;if(adminView==='crm')renderAdmin()})}
    return[el('div',{class:'panel'},el('h3',{text:'📊 CRM Center'}),el('div',{class:'empty',text:crmErr||'Reading the CRM sheet… (takes a few seconds)'}),crmErr?el('button',{class:'btn',type:'button',text:'Try again',onclick:()=>{crmErr='';renderAdmin()}}):null)];
  }
  const J=crmData,m=adminMonth,td=J.today||todayStr,cfg=J.cfg,on=k=>cfg.mods[k]!==false;
  const daysIn=monthDates(m).length,mEnd=m+'-'+pad2(daysIn);
  const name=id=>{const s=(staff||[]).find(x=>x.id===id);return s?s.name:(id||'Not assigned')};
  const pct=(a,b)=>b?Math.round(a/b*100)+'%':'—';
  const kpi=(v,l,sub,cls)=>el('div',{class:'kpi'+(cls?' '+cls:'')},el('span',{text:l}),el('b',{class:'mono',text:String(v)}),sub?el('small',{text:sub}):null);
  const tbl=(head,rows,foot)=>el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...head.map(t=>el('th',{text:t})))),
    el('tbody',{},...rows.map(r=>el('tr',{},el('th',{text:String(r[0])}),...r.slice(1).map(v=>el('td',{class:'mono',text:String(v)}))))),
    foot?el('tfoot',{},el('tr',{},el('th',{text:String(foot[0])}),...foot.slice(1).map(v=>el('td',{class:'mono',text:String(v)})))):null));
  /* orders by phone; month orders */
  const byPh={};J.orders.forEach(o=>{if(o[0].length>=7)(byPh[o[0]]=byPh[o[0]]||[]).push(o)});
  const mOrd=J.orders.filter(o=>o[1].slice(0,7)===m);
  /* first lead ever per phone, and this month's leads per phone (first lead of the month decides staff / time) */
  const first={},mon={};let rowsM=0;
  J.leads.forEach(l=>{const p=l[0],day=l[1].slice(0,10);if(!first[p]||l[1]<first[p])first[p]=l[1];
    if(day.slice(0,7)!==m)return;rowsM++;
    const x=mon[p];if(!x||l[1]<x.t)mon[p]={t:l[1],day,staff:l[2],sc:x?best(x.sc,l[3]):l[3],lg:l[4]||(x&&x.lg)||'',it:l[5]>=0?l[5]:(x?x.it:-1)};
    else{x.sc=best(x.sc,l[3]);if(x.it<0&&l[5]>=0)x.it=l[5];if(!x.lg&&l[4])x.lg=l[4]}});
  function best(a,b){const r={H:3,W:2,C:1};return(r[b]||0)>(r[a]||0)?b:a}
  const U=Object.entries(mon).map(([p,x])=>{const os=(byPh[p]||[]).filter(o=>o[1]>=x.day);return{p,...x,os,ord:os.length>0,amt:os.reduce((t,o)=>t+o[3],0),disp:os.some(o=>o[4])}});
  const parts=[];
  const sync=el('p',{class:'hint',style:'margin:0',text:'Leads: Leadvyne CRM sheet'+(J.synced?' (synced '+J.synced+')':'')+'. Orders: only from this app, matched by phone number. CRM "stage" is not used.'});
  /* ---- 1. target meter + top 3 ---- */
  if(on('target')){
    const rev=mOrd.reduce((t,o)=>t+o[3],0),cnt=mOrd.length,tgt=cfg.revTarget||0,ot=J.orderTarget||0;
    const elapsed=m===td.slice(0,7)?+td.slice(8):(m<td.slice(0,7)?daysIn:0),proj=elapsed?rev/elapsed*daysIn:0;
    const p=tgt?Math.min(1,rev/tgt):0,R=80,cx=100,cy=95,ang=Math.PI*(1-p),x2=cx+R*Math.cos(ang),y2=cy-R*Math.sin(ang);
    const arc=`<path d="M20 95 A80 80 0 0 1 180 95" fill="none" stroke="var(--line)" stroke-width="16" stroke-linecap="round"/>`+(p>0?`<path d="M20 95 A80 80 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}" fill="none" stroke="${p>=1?'var(--ok)':'var(--accent)'}" stroke-width="16" stroke-linecap="round"/>`:'')+
      `<text x="100" y="78" text-anchor="middle" style="font:700 26px var(--f-display)">${tgt?Math.round(rev/tgt*100):0}%</text><text x="100" y="96" text-anchor="middle" class="ax">of ${esc(rs(tgt))}</text>`;
    const gauge=svgBox(`<svg viewBox="0 0 200 105" width="100%" style="max-width:260px">${arc}</svg>`,'Sales against target');
    const bySt={};mOrd.forEach(o=>{const s=bySt[o[2]]=bySt[o[2]]||{id:o[2],n:0,amt:0};s.n++;s.amt+=o[3]});
    const top=Object.values(bySt).filter(s=>s.id).sort((a,b)=>b.amt-a.amt).slice(0,3);
    const medal=['🥇','🥈','🥉'];
    const podium=el('div',{style:'display:grid;grid-template-columns:repeat(3,1fr);gap:8px'},...top.map((s,i)=>el('div',{class:'kpi',style:'text-align:center;align-items:center'+(i===0?';border:2px solid var(--accent)':'')},
      el('div',{style:'font-size:26px',text:medal[i]}),el('b',{style:'font-size:16px',text:name(s.id)}),el('small',{text:s.n+' orders'}),el('small',{class:'mono',style:'font-weight:600;color:var(--ink)',text:rs(s.amt)}))));
    /* cumulative sales vs a straight target line */
    const cum=[];let run=0;for(let d=1;d<=daysIn;d++){const ds=m+'-'+pad2(d);run+=mOrd.filter(o=>o[1]===ds).reduce((t,o)=>t+o[3],0);cum.push(ds<=td?run:null)}
    const W=320,H=150,L=8,B=18,mx=niceMax(Math.max(1,tgt,run)),X=d=>L+(W-L-8)*(d-1)/Math.max(1,daysIn-1),Y=v=>H-B-(H-B-8)*v/mx;
    const pts=cum.map((v,i)=>v==null?null:X(i+1).toFixed(1)+','+Y(v).toFixed(1)).filter(Boolean).join(' ');
    const line=svgBox(`<svg viewBox="0 0 ${W} ${H}" width="100%">`+
      `<line x1="${L}" x2="${W-8}" y1="${H-B}" y2="${H-B}" class="gl"/>`+(tgt?`<line x1="${X(1)}" y1="${Y(tgt/daysIn)}" x2="${X(daysIn)}" y2="${Y(tgt)}" stroke="var(--muted)" stroke-dasharray="4 4" stroke-width="1.5"/>`:'')+
      (pts?`<polyline points="${pts}" fill="none" stroke="var(--accent)" stroke-width="2.5"/>`:'')+
      [1,8,15,22,daysIn].map(d=>`<text x="${X(d)}" y="${H-4}" text-anchor="middle" class="ax">${d}</text>`).join('')+`</svg>`,'Sales so far against target');
    parts.push(el('div',{class:'panel'},el('h3',{text:'🎯 Target · '+monFull(m)}),
      el('div',{style:'display:flex;flex-wrap:wrap;gap:16px;align-items:center'},el('div',{style:'flex:1 1 220px;max-width:280px'},gauge),
        el('div',{class:'kpis',style:'flex:2 1 260px'},kpi(rs(rev),'Sales so far',cnt+' orders'),kpi(elapsed&&elapsed<daysIn?rs(proj):'—','Month-end at this speed',elapsed&&elapsed<daysIn?(tgt?(proj>=tgt?'✅ will cross target':'short by '+rs(tgt-proj)):''):''),
          kpi(tgt?rs(Math.max(0,tgt-rev)):'—','Left to target',elapsed<daysIn&&tgt>rev?rs((tgt-rev)/Math.max(1,daysIn-elapsed))+' a day':''),kpi(ot?cnt+' / '+ot:cnt,'Orders',ot?'team order target (Arena)':''))),
      el('h3',{style:'margin-top:14px',text:'Top 3 this month'}),top.length?podium:el('div',{class:'empty',text:'No orders yet this month.'}),
      el('h3',{style:'margin-top:14px',text:'Sales so far vs target line'}),line,
      el('div',{class:'legend'},el('span',{},el('i',{class:'sw',style:'background:var(--accent)'}),'Sales so far'),tgt?el('span',{},el('i',{class:'sw',style:'background:var(--muted)'}),'Where the target needs you'):null)));
  }
  /* ---- 2. funnel ---- */
  if(on('funnel')){
    const n=U.length,o=U.filter(u=>u.ord).length,d=U.filter(u=>u.disp).length;
    const fromLead=mOrd.filter(x=>first[x[0]]&&first[x[0]].slice(0,10)<=x[1]).length;
    const bar=(lbl,v,base,cls)=>el('div',{style:'margin:6px 0'},el('div',{style:'display:flex;justify-content:space-between;font-size:14px'},el('b',{text:lbl}),el('span',{class:'mono',text:v+(base?' · '+pct(v,base):'')})),
      el('div',{style:'height:14px;background:var(--sunk);border-radius:7px;overflow:hidden'},el('div',{style:`height:100%;width:${n?Math.max(2,v/n*100):0}%;background:var(${cls});border-radius:7px`})));
    const sp=!mgrAccess?(J.adspend||[]).filter(a=>a[0].slice(0,7)===m).reduce((t,a)=>t+a[1],0):0;
    const st={};U.forEach(u=>{const s=st[u.staff]=st[u.staff]||{L:0,O:0,A:0,W:0};s.L++;if(u.ord){s.O++;s.A+=u.amt}else if(u.day<=addDays(td,-3))s.W++});
    const ids=Object.keys(st).sort((a,b)=>st[b].L-st[a].L);
    parts.push(el('div',{class:'panel'},el('h3',{text:'🔻 Lead → order funnel · '+monFull(m)}),
      bar('Leads (people)',n,0,'--c-one'),bar('Ordered',o,n,'--accent'),bar('Dispatched',d,n,'--ok'),
      el('p',{class:'hint',text:rowsM+' CRM rows this month = '+n+' different phone numbers. '+fromLead+' of '+mOrd.length+' orders this month came from a CRM lead; the rest are organic / old customers.'+(sp&&o?' Ad spend per ordered lead: '+rs(sp/o)+'.':'')}),
      el('h3',{style:'margin-top:10px',text:'By sales staff (who the CRM assigned)'}),
      tbl(['Staff','Leads','Ordered','Conversion','Sales','No order 3+ days'],ids.map(id=>{const s=st[id];return[name(id),s.L,s.O,pct(s.O,s.L),rs(s.A),s.W]}),
        ['Total',n,o,pct(o,n),rs(U.reduce((t,u)=>t+u.amt,0)),ids.reduce((t,id)=>t+st[id].W,0)]),
      el('p',{class:'hint',text:'"Ordered" counts a lead when that phone number has an order in the app on or after the day it first messaged this month — whoever took the order.'})));
  }
  /* ---- 3. when leads come ---- */
  if(on('timing')){
    const hr=Array.from({length:24},()=>({n:0,o:0})),wd=Array.from({length:7},()=>({n:0,o:0}));
    const band={office:{n:0,o:0},eve:{n:0,o:0},night:{n:0,o:0}};
    U.forEach(u=>{const h=+u.t.slice(11,13),mi=h*60+ +u.t.slice(14,16),w=new Date(u.day+'T12:00:00').getDay();
      hr[h].n++;wd[w].n++;const b=mi>=570&&mi<1050?'office':mi>=1050&&mi<1320?'eve':'night';band[b].n++;if(u.ord){hr[h].o++;wd[w].o++;band[b].o++}});
    const hl=h=>h===0?'12a':h<12?h+'a':h===12?'12p':(h-12)+'p';
    const bk=[['office','Office time (9:30 AM – 5:30 PM)'],['eve','Evening (5:30 – 10 PM)'],['night','Night (10 PM – 9:30 AM)']];
    parts.push(el('div',{class:'panel'},el('h3',{text:'🕒 When leads come · '+monFull(m)}),
      tbl(['Time','Leads','Share','Ordered','Conversion'],bk.map(([k,t])=>[t,band[k].n,pct(band[k].n,U.length),band[k].o,pct(band[k].o,band[k].n)])),
      el('h3',{style:'margin-top:12px',text:'Leads by hour'}),el('div',{class:'scroll chartscroll'},colChart(hr.map((x,h)=>({label:hl(h),p:x.n,a:0,sun:h<9||h>=18,tip:hl(h)+': '+x.n+' leads, '+x.o+' ordered'})),true)),
      el('h3',{style:'margin-top:12px',text:'By day of the week'}),
      tbl(['Day','Leads','Ordered','Conversion'],[1,2,3,4,5,6,0].map(w=>[DAYS[w].charAt(0)+DAYS[w].slice(1,3).toLowerCase(),wd[w].n,wd[w].o,pct(wd[w].o,wd[w].n)])),
      el('p',{class:'hint',text:'Time is when the customer first messaged this month (India time). Coloured hours are outside office time.'})));
  }
  /* ---- 4. days from first message to order ---- */
  if(on('speed')){
    const B=[['Same day',0,0],['Next day',1,1],['2–3 days',2,3],['4–7 days',4,7],['8–30 days',8,30],['More than 30 days',31,1e9]],cnt=B.map(()=>0),ds=[];let none=0;
    mOrd.forEach(o=>{const f=first[o[0]];if(!f||f.slice(0,10)>o[1]){none++;return}const d=Math.round((new Date(o[1]+'T12:00:00')-new Date(f.slice(0,10)+'T12:00:00'))/864e5);ds.push(d);cnt[B.findIndex(b=>d>=b[1]&&d<=b[2])]++});
    ds.sort((a,b)=>a-b);const med=ds.length?ds[Math.floor(ds.length/2)]:null,avg=ds.length?ds.reduce((t,v)=>t+v,0)/ds.length:null;
    parts.push(el('div',{class:'panel'},el('h3',{text:'⏱️ First message → order · '+monFull(m)}),
      el('div',{class:'kpis'},kpi(med==null?'—':med+(med===1?' day':' days'),'Usual time (median)'),kpi(avg==null?'—':avg.toFixed(1)+' days','Average'),kpi(pct(cnt[0],ds.length),'Order the same day'),kpi(none,'Orders with no CRM lead','organic / old customers')),
      el('div',{style:'margin-top:10px'},hBars(B.map((b,i)=>[b[0],cnt[i]]))),
      el('p',{class:'hint',text:'For each order this month: days since that phone number first messaged the CRM number (first message ever, not just this month).'})));
  }
  /* ---- 5. language, bot score, product asked ---- */
  if(on('mix')&&J.old)parts.push(el('div',{class:'panel'},el('h3',{text:'🗣️ Language, bot score & product asked'}),el('div',{class:'empty',text:'This part needs the new sheet script (Code.gs). Update it in Apps Script and it shows here.'})));
  if(on('mix')&&!J.old){
    const grp=f=>{const g={};U.forEach(u=>{const k=f(u);if(k==null)return;const x=g[k]=g[k]||{n:0,o:0};x.n++;if(u.ord)x.o++});return g};
    const lg=grp(u=>u.lg==='ml'?'Malayalam':u.lg==='en'?'English':u.lg?'Other':'Not known');
    const sc=grp(u=>u.sc==='H'?'🔥 Hot':u.sc==='W'?'🌤️ Warm':u.sc==='C'?'❄️ Cold':'Not scored');
    const it=grp(u=>u.it>=0?J.ints[u.it]:null);
    const rows=(g,order)=>(order||Object.keys(g).sort((a,b)=>g[b].n-g[a].n)).filter(k=>g[k]).map(k=>[k,g[k].n,g[k].o,pct(g[k].o,g[k].n)]);
    const itRows=rows(it).slice(0,12);
    parts.push(el('div',{class:'panel'},el('h3',{text:'🗣️ Language, bot score & product asked · '+monFull(m)}),
      el('h3',{style:'margin-top:6px',text:'Language the customer wrote in'}),tbl(['Language','Leads','Ordered','Conversion'],rows(lg,['Malayalam','English','Other','Not known'])),
      el('h3',{style:'margin-top:12px',text:'Bot score (Leadvyne)'}),tbl(['Score','Leads','Ordered','Conversion'],rows(sc,['🔥 Hot','🌤️ Warm','❄️ Cold','Not scored'])),
      el('p',{class:'hint',text:'If Hot leads do not convert better than Cold, the bot score is not worth following.'}),
      el('h3',{style:'margin-top:12px',text:'Product / question the customer picked in the bot'}),itRows.length?tbl(['Asked for','Leads','Ordered','Conversion'],itRows):el('div',{class:'empty',text:'No product picked in the bot this month.'}),
      el('p',{class:'hint',text:Object.values(it).reduce((t,x)=>t+x.n,0)+' of '+U.length+' leads picked something in the bot menu.'})));
  }
  if(on('calls')){
    if(J.old)parts.push(el('div',{class:'panel'},el('h3',{text:'📞 Staff calls'}),el('div',{class:'empty',text:'The staff call list needs the new sheet script (Code.gs). Update it in Apps Script and it shows here.'})));
    else{const cs=J.calls||[],ids=[...new Set(salesStaff().map(s=>s.id).concat(cs.map(c=>c[1])))];
      const row=id=>{const mine=cs.filter(c=>c[1]===id),t=mine.filter(c=>c[0]===td),k=o=>t.filter(c=>c[3]===o).length,mm=mine.filter(c=>c[0].slice(0,7)===m);
        return[name(id),t.length,k('called'),k('noans'),k('not'),mm.length,new Set(mm.map(c=>c[2])).size]};
      const rows=ids.map(row).filter(r=>r.slice(1).some(Number));
      parts.push(el('div',{class:'panel'},el('h3',{text:'📞 Staff calls (tapped in Call first)'}),
        rows.length?tbl(['Staff','Today','✅ Called','📵 No answer','🚫 Not int.',monFull(m),'People'],rows):el('div',{class:'empty',text:'No calls tapped yet.'}),
        el('p',{class:'hint',text:'Sales staff see a 📞 Call first list on their page (their own CRM leads with no order, best chances first) and tap what happened after each call. These counts come from those taps.'})));}
  }
  if(!parts.length)parts.push(el('div',{class:'empty',text:'All parts are switched off. Turn them on in ⚙️ Settings below.'}));
  /* ---- ⚙️ owner switches ---- */
  if(!mgrAccess){
    const chk={};const tI=el('input',{id:'crm-tgt',type:'number',min:'0',inputmode:'numeric',value:String(cfg.revTarget||'')});
    const save=async e=>{e.target.disabled=true;const mods={};CRM_PARTS.forEach(([k])=>mods[k]=chk[k].checked);
      const want={mods,revTarget:tI.value===''?0:+tI.value};
      try{const r=await call('crmSettings',{adminPin,cfg:want});crmData.cfg=r.cfg;toast('Saved');renderAdmin()}
      catch(x){if(/Unknown action/i.test(x.message)){LS.set('crmCfg',JSON.stringify(want));crmData.cfg=want;toast('Saved on this phone (until Code.gs is updated)');renderAdmin();return}toast(x.message);e.target.disabled=false}};
    parts.push(el('details',{class:'panel'},el('summary',{style:'cursor:pointer;font-weight:600',text:'⚙️ Settings — switch parts on / off'}),
      ...CRM_PARTS.map(([k,t])=>{chk[k]=el('input',{type:'checkbox',id:'crm-'+k,checked:on(k)});return el('label',{for:'crm-'+k,style:'display:flex;gap:10px;align-items:center;padding:8px 0;font-size:15px'},chk[k],t)}),
      el('label',{class:'f',for:'crm-tgt'},'Monthly sales target (₹)',tI),
      el('div',{class:'row'},el('button',{class:'btn primary',type:'button',text:'Save',onclick:save}))));
  }
  return[el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:'📊 CRM Center'}),el('button',{class:'btn',type:'button',text:'Reload CRM',onclick:()=>{crmData=null;crmErr='';renderAdmin()}})),sync),...parts];
}
/* 📅 Weekly report (Leads tab): pick a week (Mon–Sun) — target progress, leads, orders, conversion, ad spend with / without GST,
   per sales person, compared with the week before. Data: Leads tab + orders in the app + Meta spend; targets from Arena settings. */
const GST_RATE=0.18;
let wkPick='';
function weeklyReport(list,owner){
  const box=el('div',{class:'panel',style:'border:2px solid var(--accent)'},el('h3',{text:'📅 Weekly report'}),el('div',{class:'hint',text:'Loading the week…'}));
  const addD=(ds,n)=>{const d=new Date(ds+'T12:00:00');d.setDate(d.getDate()+n);return ymd(d)};
  const monday=ds=>addD(ds,-((new Date(ds+'T12:00:00').getDay()+6)%7));
  const m=adminMonth, td=todayStr, lastDay=ymd(monthDates(m).slice(-1)[0]);
  const weeks=[];for(let w=monday(m+'-01');w<=lastDay&&w<=td;w=addD(w,7))weeks.push(w);
  if(!weeks.length){box.replaceChildren(el('h3',{text:'📅 Weekly report'}),el('div',{class:'empty',text:'No week of this month has started yet.'}));return box}
  if(!weeks.includes(wkPick))wkPick=weeks.includes(monday(td))?monday(td):weeks[weeks.length-1];
  (async()=>{try{
    /* the months these weeks (and the week before the first one) touch */
    const from=addD(weeks[0],-7), to=addD(weeks[weeks.length-1],6);
    const months=[...new Set([from,m+'-01',to].map(d=>d.slice(0,7)))].filter(x=>x<=td.slice(0,7));
    const js=await Promise.all(months.map(async x=>rpCache[x]||(rpCache[x]=await call('month',{adminPin,month:x}))));
    const S={},AD={},ids=new Set(list.map(s=>s.id));
    const sx=k=>S[k]=S[k]||{L:0,O:0,Am:0};
    js.forEach(j=>{(j.sales||[]).forEach(r=>{if(ids.has(r.staffId))sx(r.date+'__'+r.staffId).L=+r.leads||0});
      (j.adspend||[]).forEach(r=>AD[r.date]=+r.amount||0);
      (j.orders||[]).forEach(o=>{if(!ids.has(o.staffId))return;const x=sx(o.date+'__'+o.staffId);x.O++;x.Am+=(+o.amount||0)})});
    /* one week: totals and per person; ad spend split by each person's share of that day's leads */
    const wk=w=>{const days=[...Array(7)].map((_,i)=>addD(w,i)).filter(d=>d<=td);
      const per={};list.forEach(s=>per[s.id]={L:0,O:0,Am:0,Sp:0});const day=[];
      days.forEach(d=>{const L=list.reduce((t,s)=>t+((S[d+'__'+s.id]||{}).L||0),0),sp=AD[d]||0;let O=0;
        list.forEach(s=>{const x=S[d+'__'+s.id];if(!x)return;const p=per[s.id];p.L+=x.L;p.O+=x.O;p.Am+=x.Am;O+=x.O;if(sp&&L)p.Sp+=sp*x.L/L});
        day.push({d,L,O,Sp:sp})});
      const T=Object.values(per).reduce((a,p)=>({L:a.L+p.L,O:a.O+p.O,Am:a.Am+p.Am}),{L:0,O:0,Am:0});T.Sp=day.reduce((t,r)=>t+r.Sp,0);
      return{w,days,day,per,T}};
    const cur=wk(wkPick), prev=wk(addD(wkPick,-7));
    /* targets from Arena (owner, or staff with the Arena tab) */
    let A=null;try{A=await call('arenaAdmin',{adminPin,day:wkPick<td?(addD(wkPick,6)<td?addD(wkPick,6):td):td,period:'week'})}catch(e){}
    const nSales=A?Math.max(1,A.board.filter(r=>r.section==='Sales').length):list.length;
    const wTgt=A?A.team.weekTarget:0, perW=wTgt?Math.round(wTgt/nSales):0;
    /* helpers */
    const f1=x=>Math.round(x*10)/10, pc=(a,b)=>b?Math.round(a/b*100)+'%':'—', per=(a,b)=>a&&b?rs(a/b):'—', gst=x=>x*(1+GST_RATE);
    const chg=(a,b,good)=>{if(!b)return a?'new this week':'';const p=Math.round((a-b)/b*100);if(!p)return'same as last week';return(p>0?'▲ ':'▼ ')+Math.abs(p)+'% vs last week'+(good&&(p>0)===(good>0)?' 👍':'')};
    const kpi=(v,l,sub)=>el('div',{class:'kpi'},el('span',{text:l}),el('b',{class:'mono',text:String(v)}),sub?el('small',{text:sub}):null);
    const dlabel=w=>{const a=new Date(w+'T12:00:00'),b=new Date(addD(w,6)+'T12:00:00'),mn=d=>d.toLocaleString('en-IN',{month:'short'});return a.getDate()+(a.getMonth()===b.getMonth()?'':' '+mn(a))+'–'+b.getDate()+' '+mn(b)};
    const prog=(lbl,v,tgt,expect)=>{const p=tgt?Math.min(100,v/tgt*100):0,e=tgt&&expect!=null?Math.min(100,expect/tgt*100):null,ok=expect==null||v>=expect;
      return el('div',{style:'margin:10px 0'},el('div',{style:'display:flex;justify-content:space-between;gap:8px;font-size:14px'},el('b',{text:lbl}),el('span',{class:'mono',text:v+' / '+tgt+' · '+pc(v,tgt)})),
        el('div',{style:'position:relative;height:16px;background:var(--sunk);border-radius:8px;overflow:hidden'},
          el('div',{style:`height:100%;width:${Math.max(v?2:0,p)}%;background:var(${v>=tgt?'--ok':ok?'--accent':'--warn'});border-radius:8px`}),
          e!=null?el('div',{title:'Where you should be by today',style:`position:absolute;top:0;bottom:0;left:${e}%;width:2px;background:var(--ink,#000)`}):null),
        expect!=null&&v<tgt?el('div',{class:'hint',style:'margin:2px 0 0',text:(ok?'✅ Ahead of pace':'⚠️ Behind pace')+' — should be at '+Math.round(expect)+' by today (black line).'}):null)};
    /* working days (Mon–Sat) passed in the picked week */
    const wd=[...Array(6)].map((_,i)=>addD(wkPick,i)), wdDone=wd.filter(d=>d<td).length+(wd.includes(td)?0.5:0), wdLeft=wd.filter(d=>d>=td).length;
    const parts=[];
    /* ---- week picker ---- */
    parts.push(el('div',{style:'display:flex;gap:6px;overflow-x:auto;padding-bottom:4px'},...weeks.map(w=>el('button',{class:'btn'+(w===wkPick?' primary':''),type:'button',style:'white-space:nowrap',text:dlabel(w),onclick:()=>{wkPick=w;renderAdmin()}}))));
    /* ---- 1. target ---- */
    if(A){
      const tparts=[el('h3',{style:'margin-top:8px',text:'🎯 Target'})];
      tparts.push(prog('Team this week',cur.T.O,wTgt,wkPick===monday(td)?wTgt*wdDone/6:null));
      if(wkPick===monday(td)&&cur.T.O<wTgt&&wdLeft)tparts.push(el('p',{class:'hint',style:'margin:0',text:'Need '+(wTgt-cur.T.O)+' more orders in '+wdLeft+' working day'+(wdLeft>1?'s':'')+' → '+f1((wTgt-cur.T.O)/wdLeft)+' a day.'}));
      if(m===td.slice(0,7)){const mWd=monthDates(m).filter(d=>d.getDay()!==0).map(ymd),mDone=mWd.filter(d=>d<td).length+(mWd.includes(td)?0.5:0);
        tparts.push(prog('Team this month',A.team.month,A.team.monthTarget,A.team.monthTarget*mDone/mWd.length));}
      if(perW){tparts.push(el('h3',{style:'margin-top:10px',text:'Each person this week (target '+perW+')'}));
        list.forEach(s=>tparts.push(prog(s.name,cur.per[s.id].O,perW,wkPick===monday(td)?perW*wdDone/6:null)))}
      parts.push(el('div',{},...tparts));
    }else parts.push(el('p',{class:'hint',text:'Targets show for people who can open the Arena tab.'}));
    /* ---- 2. numbers vs last week ---- */
    const c=cur.T,p=prev.T;
    parts.push(el('h3',{style:'margin-top:10px',text:'📊 This week vs last week'}),el('div',{class:'kpis'},
      kpi(c.L,'Leads',chg(c.L,p.L,1)),kpi(c.O,'Orders',chg(c.O,p.O,1)),kpi(pc(c.O,c.L),'Conversion',p.L?'last week '+pc(p.O,p.L):''),kpi(rs(c.Am),'Sales',chg(c.Am,p.Am,1)),
      ...(owner?[kpi(rs(c.Sp),'Ad spend (no GST)',chg(c.Sp,p.Sp,0)),kpi(rs(gst(c.Sp)),'Ad spend + GST',rs(c.Sp)+' + '+rs(c.Sp*GST_RATE)+' GST'),
        kpi(per(gst(c.Sp),c.L),'Cost / lead (+GST)',p.L&&p.Sp?'last week '+per(gst(p.Sp),p.L):''),kpi(per(gst(c.Sp),c.O),'Cost / order (+GST)',p.O&&p.Sp?'last week '+per(gst(p.Sp),p.O):''),
        kpi(c.Sp?(c.Am/gst(c.Sp)).toFixed(1)+'x':'—','ROAS (+GST)','sales ÷ spend with GST')]:[])));
    if(owner&&c.Sp){const g=c.Sp*GST_RATE,row=(a,b,bold)=>el('div',{style:'display:flex;justify-content:space-between;gap:10px;padding:4px 0'+(bold?';border-top:1px solid var(--line);font-weight:700':'')},el('span',{text:a}),el('span',{class:'mono',text:b}));
      parts.push(el('div',{style:'margin-top:10px;padding:10px 12px;background:var(--sunk);border-radius:12px'},el('b',{text:'🧮 Ad spend calculation · '+dlabel(wkPick)}),
        row('Ad spend (Meta, without GST)',rs(c.Sp)),row('GST 18%  ('+rs(c.Sp)+' × 18%)',rs(g)),row('Total paid (with GST)',rs(c.Sp+g),1),
        c.L?row('Cost / lead  ('+rs(c.Sp+g)+' ÷ '+c.L+' leads)',rs((c.Sp+g)/c.L)):null,c.O?row('Cost / order  ('+rs(c.Sp+g)+' ÷ '+c.O+' orders)',rs((c.Sp+g)/c.O)):null))}
    /* ---- 3. per person ---- */
    const head=['Name','Leads','Orders','Last week','Conversion','Sales'].concat(perW?['Target']:[]).concat(owner?['Ad spend','+ GST','Cost / lead','Cost / order']:[]);
    parts.push(el('h3',{style:'margin-top:12px',text:'👥 Each sales person'}),el('div',{class:'scroll'},el('table',{},
      el('thead',{},el('tr',{},...head.map(t=>el('th',{text:t})))),
      el('tbody',{},...list.map(s=>{const x=cur.per[s.id],y=prev.per[s.id],d=x.O-y.O;
        return el('tr',{},el('th',{text:s.name}),el('td',{class:'mono',text:String(x.L)}),el('td',{class:'mono',text:String(x.O)}),
          el('td',{class:'mono',style:d>0?'color:var(--ok)':d<0?'color:var(--warn)':'',text:y.O+(d?' ('+(d>0?'+':'')+d+')':'')}),
          el('td',{class:'mono',text:pc(x.O,x.L)}),el('td',{class:'mono',text:rs(x.Am)}),
          ...(perW?[el('td',{class:'mono',text:pc(x.O,perW)})]:[]),
          ...(owner?[el('td',{class:'mono',text:x.Sp?rs(x.Sp):'—'}),el('td',{class:'mono',text:x.Sp?rs(gst(x.Sp)):'—'}),el('td',{class:'mono',text:per(gst(x.Sp),x.L)}),el('td',{class:'mono',text:per(gst(x.Sp),x.O)})]:[]))})),
      el('tfoot',{},el('tr',{},el('th',{text:'Total'}),el('td',{class:'mono',text:String(c.L)}),el('td',{class:'mono',text:String(c.O)}),el('td',{class:'mono',text:String(p.O)}),
        el('td',{class:'mono',text:pc(c.O,c.L)}),el('td',{class:'mono',text:rs(c.Am)}),...(perW?[el('td',{class:'mono',text:pc(c.O,wTgt)})]:[]),
        ...(owner?[el('td',{class:'mono',text:rs(c.Sp)}),el('td',{class:'mono',text:rs(gst(c.Sp))}),el('td',{class:'mono',text:per(gst(c.Sp),c.L)}),el('td',{class:'mono',text:per(gst(c.Sp),c.O)})]:[]))))));
    /* ---- 4. charts ---- */
    const D3=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
    parts.push(el('h3',{style:'margin-top:12px',text:'📈 Day by day · leads and orders'}),legend('Leads','Orders'),
      el('div',{class:'scroll chartscroll'},pairChart([...Array(7)].map((_,i)=>{const d=addD(wkPick,i),r=cur.day.find(x=>x.d===d)||{L:0,O:0};
        return{label:D3[i],a:r.L,b:r.O,sun:i===6,tip:d+': '+r.L+' leads, '+r.O+' orders'}}))));
    const wkRows=weeks.map(w=>({w,O:wk(w).T.O}));
    parts.push(el('h3',{style:'margin-top:12px',text:'📆 Orders week by week'+(wTgt?' · target '+wTgt:'')}),
      el('div',{class:'scroll chartscroll'},targetChart(wkRows.map(r=>({label:dlabel(r.w),v:r.O,on:r.w===wkPick,tip:dlabel(r.w)+': '+r.O+' orders'})),wTgt)));
    if(owner)parts.push(el('p',{class:'hint',text:'Ad spend from Meta is without GST; "+ GST" adds 18% — the amount actually paid. Cost / lead, cost / order and ROAS here use the amount with GST. Each person\'s spend = each day\'s spend split by their share of that day\'s leads.'}));
    box.replaceChildren(el('h3',{text:'📅 Weekly report · '+dlabel(wkPick)}),...parts);
  }catch(e){box.replaceChildren(el('h3',{text:'📅 Weekly report'}),el('div',{class:'hint',text:'Could not load: '+e.message}))}})();
  return box;
}
/* two bars per column (a = first colour, b = second), for leads vs orders */
function pairChart(cols){
  const n=cols.length,cw=44,L=30,T=14,ch=150,W=L+n*cw+6,H=T+ch+26,mx=niceMax(Math.max(1,...cols.map(c=>Math.max(c.a,c.b))));
  let s='';for(let i=0;i<=4;i++){const y=T+ch-ch*i/4;s+=`<line x1="${L}" x2="${W-4}" y1="${y}" y2="${y}" class="gl"/><text x="${L-5}" y="${y+3.5}" text-anchor="end" class="ax">${Math.round(mx*i/4)}</text>`}
  cols.forEach((c,i)=>{const x=L+i*cw+5,w=(cw-12)/2,ha=ch*c.a/mx,hb=ch*c.b/mx;
    s+=`<g><title>${esc(c.tip)}</title><rect x="${x}" y="${T+ch-ha}" width="${w}" height="${ha}" class="c-prem" rx="2"/><rect x="${x+w+2}" y="${T+ch-hb}" width="${w}" height="${hb}" class="c-aff" rx="2"/>`;
    if(c.a)s+=`<text x="${x+w/2}" y="${T+ch-ha-3}" text-anchor="middle" class="vl">${c.a}</text>`;
    if(c.b)s+=`<text x="${x+w*1.5+2}" y="${T+ch-hb-3}" text-anchor="middle" class="vl">${c.b}</text>`;
    s+=`<text x="${x+w+1}" y="${T+ch+14}" text-anchor="middle" class="ax${c.sun?' sun':''}">${esc(c.label)}</text></g>`});
  return svgBox(`<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${s}</svg>`,'Leads and orders per day')}
/* columns with a dashed target line */
function targetChart(cols,tgt){
  const n=cols.length,cw=70,L=30,T=16,ch=150,W=L+n*cw+6,H=T+ch+26,mx=niceMax(Math.max(1,tgt||0,...cols.map(c=>c.v)));
  let s='';for(let i=0;i<=4;i++){const y=T+ch-ch*i/4;s+=`<line x1="${L}" x2="${W-4}" y1="${y}" y2="${y}" class="gl"/><text x="${L-5}" y="${y+3.5}" text-anchor="end" class="ax">${Math.round(mx*i/4)}</text>`}
  cols.forEach((c,i)=>{const x=L+i*cw+10,w=cw-20,h=ch*c.v/mx;
    s+=`<g><title>${esc(c.tip)}</title><rect x="${x}" y="${T+ch-h}" width="${w}" height="${h}" class="c-one" rx="3" style="opacity:${c.on?1:.55}"/>`;
    if(c.v)s+=`<text x="${x+w/2}" y="${T+ch-h-3}" text-anchor="middle" class="vl">${c.v}</text>`;
    s+=`<text x="${x+w/2}" y="${T+ch+14}" text-anchor="middle" class="ax" style="font-weight:${c.on?700:400}">${esc(c.label)}</text></g>`});
  if(tgt){const y=T+ch-ch*tgt/mx;s+=`<line x1="${L}" x2="${W-4}" y1="${y}" y2="${y}" stroke="var(--warn)" stroke-width="2" stroke-dasharray="5 4"/><text x="${W-6}" y="${y-4}" text-anchor="end" class="vl" style="fill:var(--warn)">target ${tgt}</text>`}
  return svgBox(`<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${s}</svg>`,'Orders per week against target')}
function viewSales(){
  const list=salesStaff(), m=adminMonth;
  if(!list.length)return[el('div',{class:'empty',text:'No sales staff yet. In the Staff tab, edit a person and set "Sales staff" to Yes.'})];
  const dInp=el('input',{id:'sdate',type:'date',value:salesDate,min:m+'-01',max:ymd(monthDates(m).slice(-1)[0]),onchange:e=>{salesDate=e.target.value;renderAdmin()}});
  const rows=list.map(s=>{const x=adminSales[salesDate+'__'+s.id]||{};const id='sl-'+salesDate+'-'+s.id;
    return{s,x,leads:el('input',{id,type:'number',min:'0',inputmode:'numeric',placeholder:'0',value:(id in drafts?drafts[id]:(x.leads||'')),style:'width:100%',oninput:e=>{drafts[id]=e.target.value}})}});
  /* Meta ad spend — only the owner (admin PIN) sees or types it. Each day's spend is split over the sales staff by their share of that day's leads */
  const owner=!mgrAccess;
  const dayLeads=ds=>list.reduce((t,s)=>t+((adminSales[ds+'__'+s.id]||{}).leads||0),0);
  const share=(ds,sid)=>{const sp=adminAd[ds]||0,L=dayLeads(ds);return sp&&L?sp*((adminSales[ds+'__'+sid]||{}).leads||0)/L:0};
  const per=(a,b)=>b?rs(a/b):'—', roas=(sales,sp)=>sp?(sales/sp).toFixed(1)+'x':'—';
  const spI=owner?el('input',{id:'sl-spend',type:'number',min:'0',step:'any',inputmode:'decimal',placeholder:'e.g. 850',value:adminAd[salesDate]!=null?adminAd[salesDate]:'',style:'max-width:160px'}):null;
  const saveBtn=el('button',{class:'btn primary',type:'button',text:'Save leads for this day'});
  saveBtn.onclick=async()=>{const out=rows.filter(r=>r.leads.value!=='').map(r=>({staffId:r.s.id,date:salesDate,leads:Number(r.leads.value)||0,premium:'',affordable:'',amount:''}));
    const spChanged=owner&&String(spI.value)!==String(adminAd[salesDate]!=null?adminAd[salesDate]:'');
    if(!out.length&&!spChanged){toast('Type the lead numbers first.');return}
    saveBtn.disabled=true;saveBtn.textContent='Saving…';
    try{if(out.length)await call('saveSales',{adminPin,rows:out});if(spChanged)await call('saveAdSpend',{adminPin,date:salesDate,amount:spI.value});drafts={};toast('Saved for '+salesDate);reload()}catch(e){toast('Could not save: '+e.message);saveBtn.disabled=false;saveBtn.textContent='Save leads for this day'}};
  const head=['Name','Leads','Orders (auto)','Sales ₹ (auto)'].concat(owner?['Ad spend','Cost / lead','Cost / order','ROAS']:[]);
  const entry=el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:'Daily leads'}),dInp),
    el('p',{class:'hint',text:'HR types how many new leads each sales person got. Orders and sales amount come in automatically from the orders staff enter in the app.'+(owner?' Ad spend is only shown to you (admin): it fills in automatically from Meta every morning at 7 (you can still type over it), and it is split by each person\'s share of the leads.':'')}),
    owner?el('label',{class:'f',for:'sl-spend'},'Meta ad spend this day (₹)',spI):null,
    el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...head.map(t=>el('th',{text:t})))),
      el('tbody',{},...rows.map(r=>{const o=(r.x.premium||0)+(r.x.affordable||0),sp=share(salesDate,r.s.id);
        return el('tr',{},el('th',{text:r.s.name}),el('td',{},r.leads),el('td',{class:'mono',text:String(o)}),el('td',{class:'mono',text:rs(r.x.amount||0)}),
          ...(owner?[el('td',{class:'mono',text:sp?rs(sp):'—'}),el('td',{class:'mono',text:sp?per(sp,r.x.leads||0):'—'}),el('td',{class:'mono',text:sp?per(sp,o):'—'}),el('td',{class:'mono',text:roas(r.x.amount||0,sp)})]:[]))})))),
    el('div',{class:'row'},saveBtn));
  const dates=monthDates(m);
  const tot=list.map(s=>{let L=0,P=0,Af=0,Am=0,Sp=0;dates.forEach(d=>{const ds=ymd(d),x=adminSales[ds+'__'+s.id];if(x){L+=x.leads;P+=x.premium;Af+=x.affordable;Am+=x.amount}Sp+=share(ds,s.id)});return{s,L,P,Af,O:P+Af,Am,Sp}});
  const all=tot.reduce((a,t)=>({L:a.L+t.L,O:a.O+t.O,Am:a.Am+t.Am}),{L:0,O:0,Am:0});
  const spMonth=dates.reduce((t,d)=>t+(adminAd[ymd(d)]||0),0);
  const pct=(o,l)=>l?Math.round(o/l*100)+'%':'—';
  const stat2=(v,t)=>el('div',{},el('b',{class:'mono',text:v}),el('span',{text:t}));
  const report=el('div',{class:'panel'},el('h3',{text:'This month'}),
    el('div',{class:'stats'},stat2(String(all.L),'Leads'),stat2(String(all.O),'Orders'),stat2(pct(all.O,all.L),'Conversion'),stat2(rs(all.Am),'Sales'),
      ...(owner?[stat2(rs(spMonth),'Ad spend (no GST)'),stat2(rs(spMonth*(1+GST_RATE)),'Ad spend + GST'),stat2(per(spMonth,all.O),'Cost / order'),stat2(roas(all.Am,spMonth),'ROAS')]:[])),
    owner?el('p',{class:'hint',text:'Ad spend per person = each day\'s Meta spend split by their share of that day\'s leads. Orders often come from leads of earlier days, so read cost and ROAS over the month, not one day.'}):null,
    el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...['Name','Leads','Premium','Affordable','Orders','Conversion','Sales'].concat(owner?['Ad spend','Cost / lead','Cost / order','ROAS']:[]).map(t=>el('th',{text:t})))),
      el('tbody',{},...tot.map(t=>el('tr',{},el('th',{text:t.s.name}),...[t.L,t.P,t.Af,t.O].map(v=>el('td',{class:'mono',text:String(v)})),el('td',{class:'mono',text:pct(t.O,t.L)}),el('td',{class:'mono',text:rs(t.Am)}),
        ...(owner?[el('td',{class:'mono',text:t.Sp?rs(t.Sp):'—'}),el('td',{class:'mono',text:t.Sp?per(t.Sp,t.L):'—'}),el('td',{class:'mono',text:t.Sp?per(t.Sp,t.O):'—'}),el('td',{class:'mono',text:roas(t.Am,t.Sp)})]:[])))))));
  const days=dates.filter(d=>list.some(s=>adminSales[ymd(d)+'__'+s.id]));
  const daily=el('div',{class:'panel'},el('h3',{text:'Day by day (orders · sales)'}),days.length?el('div',{class:'scroll'},el('table',{},
    el('thead',{},el('tr',{},el('th',{text:'Date'}),...list.map(s=>el('th',{text:s.name})),el('th',{text:'Total'}))),
    el('tbody',{},...days.map(d=>{const ds=ymd(d);let tO=0,tA=0;
      return el('tr',{},el('th',{},el('span',{class:'mono',text:pad2(d.getDate())}),' '+DAYS[d.getDay()].slice(0,3)),...list.map(s=>{const x=adminSales[ds+'__'+s.id];if(!x)return el('td',{class:'c-hrs',text:'—'});const o=x.premium+x.affordable;tO+=o;tA+=x.amount;return el('td',{class:'mono',text:o+' · '+rs(x.amount)})}),el('td',{class:'mono',text:tO+' · '+rs(tA)}))})))):el('div',{class:'empty',text:'No sales entered this month yet.'}));
  /* leads + calls per day (all staff together), like the Leadvyne report */
  const all2=list.concat(staff.filter(s=>s.id==='team-leads'&&!list.includes(s)));
  const dayRows=dates.map(d=>{const ds=ymd(d);const r={d,L:0,C:0,A:0,M:0,K:0,O:0};all2.forEach(s=>{const x=adminSales[ds+'__'+s.id];if(x){r.L+=x.leads;r.C+=x.calls||0;r.A+=x.answered||0;r.M+=x.missed||0;r.K+=x.called||0;r.O+=x.premium+x.affordable}});return r}).filter(r=>r.L||r.C||r.O).reverse();
  const T=dayRows.reduce((a,r)=>({L:a.L+r.L,C:a.C+r.C,A:a.A+r.A,M:a.M+r.M,K:a.K+r.K,O:a.O+r.O}),{L:0,C:0,A:0,M:0,K:0,O:0});
  const lc=el('div',{class:'panel'},el('h3',{text:'Day by day · leads & calls'}),
    el('p',{class:'hint',text:'New leads and calls from Leadvyne, orders from the app. Calls made counts every call; customers called counts each person once that day.'}),
    dayRows.length?el('div',{class:'scroll'},el('table',{},
      el('thead',{},el('tr',{},...['Date','New leads','Calls made','Answered','Missed','Customers called','Orders','Conversion'].map(t=>el('th',{text:t})))),
      el('tbody',{},...dayRows.map(r=>el('tr',{},el('th',{},el('span',{class:'mono',text:pad2(r.d.getDate())}),' '+DAYS[r.d.getDay()].slice(0,3)),
        ...[r.L,r.C,r.A].map(v=>el('td',{class:'mono',text:String(v)})),el('td',{class:'mono',style:r.M?'color:#c0392b':'',text:String(r.M)}),el('td',{class:'mono',text:String(r.K)}),el('td',{class:'mono',text:String(r.O)}),el('td',{class:'mono',text:pct(r.O,r.L)})))),
      el('tfoot',{},el('tr',{},el('th',{text:'Total'}),...[T.L,T.C,T.A,T.M,T.K,T.O].map(v=>el('td',{class:'mono',text:String(v)})),el('td',{class:'mono',text:pct(T.O,T.L)}))))):el('div',{class:'empty',text:'No leads entered this month yet.'}));
  return[weeklyReport(list,owner),entry,report,lc,daily];
}
const wbText=c=>c.wb.weeks.length?'Weekly bonus: '+c.wb.weeks.map(w=>dm(w.from)+'–'+dm(w.to)+' ('+w.n+' orders)').join(', '):'';
function viewSalary(){
  const m=adminMonth, list=payStaff();const[y,mo]=m.split('-').map(Number);
  if(!list.length)return[el('div',{class:'empty',text:'Add staff first.'})];
  if(!bonusReady(m)){bonusLoad(m).then(()=>{if(adminMonth===m&&adminView==='salary')renderAdmin()}).catch(()=>toast('Could not load the weekly bonus. Open Salary again.'));return[el('div',{class:'empty',text:'Loading salary…'})]}
  const calc=list.map(s=>({s,c:calcPay(m,s)}));
  const total=calc.reduce((t,x)=>t+x.c.net,0);
  const warn=[];
  const noSal=calc.filter(x=>!x.c.salary).map(x=>x.s.name);if(noSal.length)warn.push('No monthly salary set for: '+noSal.join(', ')+'. Add it in the Staff tab.');
  const miss=calc.filter(x=>x.c.noOut).map(x=>x.s.name+' ('+x.c.noOut+')');if(miss.length)warn.push('Missing OUT (counted as full day until fixed): '+miss.join(', ')+'.');
  if(calc[0]&&calc[0].c.future)warn.push('This month is not over yet. Days after today are not counted.');
  const tbl=el('table',{},el('thead',{},el('tr',{},...['Name','Salary','Full','Half','WFH paid','WFH no order','Leave','Absent','Sun paid','Sun cut','OT hours','Paid days','Earned','Allowance','OT pay','Bonus','Advance','Net pay',''].map(t=>el('th',{text:t})))),
    el('tbody',{},...calc.map(({s,c})=>el('tr',{},el('th',{},staffLink(s)),el('td',{class:'mono',text:rs(c.salary)}),
      ...[c.full,c.half,c.wfhPaid,c.wfhUnpaid,c.leave,c.absent,c.sunPaid,c.sunCut].map(v=>el('td',{class:'mono',text:String(v)})),c.otCut?el('td',{class:'mono',style:'color:#999',title:fmtMin(c.otRaw)+' not added — only '+c.worked+' working days',text:'0 (under '+OT_MIN_DAYS+' days)'}):el('td',{class:'mono',style:c.ot?'color:#0a7a3d;font-weight:600':'',text:c.ot?fmtMin(c.ot):'—'}),
      el('td',{class:'mono',text:c.fixed?'Fixed':c.paid+' / '+c.nd}),el('td',{class:'mono',text:rs(c.earned)}),el('td',{class:'mono',title:c.allow?c.allowName:'',text:c.allow?'+ '+rs(c.allow):'—'}),el('td',{class:'mono',style:c.otPay?'color:#0a7a3d;font-weight:600':'',text:c.otPay?'+ '+rs(c.otPay):'—'}),el('td',{class:'mono',style:c.wb.amount?'color:#0a7a3d;font-weight:600':'',title:wbText(c),text:c.extra?rs(c.extra):'—'}),el('td',{class:'mono',text:c.adv?'− '+rs(c.adv):'—'}),
      el('td',{class:'mono',style:'font-weight:700',text:rs(c.net)}),el('td',{},el('div',{class:'row',style:'flex-wrap:nowrap'},el('button',{class:'btn',type:'button',text:'Advance',onclick:()=>editPay(s,m)}),el('button',{class:'btn',type:'button',text:'📄 Slip',title:'Download '+s.name+'\'s salary slip',onclick:()=>exportSlip(m,s,c)}),el('button',{class:'btn',type:'button',text:'📤 Send',title:'Send '+s.name+' attendance, hours, overtime and work (no salary) on WhatsApp',onclick:()=>sendStaffPdf(m,s,c)})))))),
    el('tfoot',{},el('tr',{},el('th',{text:'Total'}),...Array(9).fill(0).map(()=>el('td')),el('td',{class:'mono',text:(t=>t?fmtMin(t):'—')(calc.reduce((t,x)=>t+x.c.ot,0))}),el('td'),el('td'),el('td',{class:'mono',text:rs(calc.reduce((t,x)=>t+x.c.allow,0))}),el('td',{class:'mono',text:rs(calc.reduce((t,x)=>t+x.c.otPay,0))}),el('td'),el('td'),el('td',{class:'mono',text:rs(total)}),el('td'))));
  return[el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:'Salary · '+MON[mo-1]+' '+y}),el('div',{class:'row'},
      el('button',{class:'btn',type:'button',text:'Salary Excel',onclick:()=>exportSalary(m,calc)}),el('button',{class:'btn',type:'button',text:'Salary slips (PDF)',onclick:()=>exportSlips(m,calc)}),el('button',{class:'btn primary',type:'button',text:'Email attendance to staff',title:'Each staff gets their attendance, hours, overtime and work — no salary amounts',onclick:()=>emailSlips(m,calc)}))),
    ...warn.map(w=>el('div',{class:'banner',text:w})),
    el('div',{class:'scroll'},tbl),
    ...calc.filter(x=>x.c.wb.amount).map(x=>el('div',{style:'font-weight:600;color:var(--ok)',text:'💰 '+x.s.name+': '+rs(x.c.wb.amount)+' added in Bonus · '+wbText(x.c)})),
    el('p',{class:'hint',text:'Rules: per day = salary ÷ days in the month. "Fixed" staff (Staff → Edit → Salary type) get the full salary every month whatever the attendance (no per-day cut, no overtime), only between their start and stop month. A fixed extra (e.g. HR allowance) is added in full every month. Sundays are paid, but a Sunday with leave or absence on both the Saturday before and the Monday after is cut. 6 hours or more is a full day, less is a half day. A sales person\'s work-from-home day is paid only if orders were entered for that day in Sales. A sales person on LEAVE who still entered orders that day is paid for that day as work from home. Tap a name to see full details. OT hours = time worked beyond '+adminMinH+' hours a day (or the person\'s own hours). OT pay = per-hour rate (per day ÷ daily hours) × OT hours, added to the net pay. Weekly bonus: a sales person with '+((prizeRule||PRIZE_DEF).min||30)+' or more orders in a week (Monday to Sunday) gets '+rs((prizeRule||PRIZE_DEF).amount||500)+' in Bonus by itself, in the month where that week ends; do not type it again. OT is added only when the person worked at least '+OT_MIN_DAYS+' days in the month (full + half + paid WFH days); under that, OT is 0.'}))];
}
function editPay(s,m){
  const p=adminPay[s.id]||{};
  const adv=el('input',{id:'p-adv',type:'number',min:'0',value:p.advance||'',placeholder:'0'});
  const ex=el('input',{id:'p-ex',type:'number',min:'0',value:p.extra||'',placeholder:'0'});
  const nt=el('input',{id:'p-nt',type:'text',value:p.note||'',placeholder:'e.g. Advance on 15 Sep'});
  const save=async()=>{try{await call('savePay',{adminPin,pay:{month:m,staffId:s.id,advance:Number(adv.value)||0,extra:Number(ex.value)||0,note:nt.value.trim()}});closeOv();toast('Saved');reload()}catch(e){toast('Could not save: '+e.message)}};
  openOv(el('h2',{text:s.name}),el('p',{text:'Amounts for this month only.'}),el('label',{class:'f',for:'p-adv'},'Advance to deduct (₹)',adv),el('label',{class:'f',for:'p-ex'},'Other bonus / extra (₹) · weekly bonus is added by itself',ex),el('label',{class:'f',for:'p-nt'},'Note (shows on the slip)',nt),
    el('div',{class:'row'},el('button',{class:'btn primary',type:'button',text:'Save',onclick:save}),el('button',{class:'btn',type:'button',text:'Cancel',onclick:closeOv})));
}
function viewStaff(){
  const sorted=[...staff].sort(byOrder),isLeft=s=>!!s.left||staffGone(s,todayStr.slice(0,7)),all=sorted.filter(s=>!isLeft(s)),gone=sorted.filter(isLeft);
  const staffPanel=el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:'Staff'}),el('button',{class:'btn',type:'button',text:'+ Add staff',onclick:()=>editStaff(null)})),
    all.length?el('div',{},...all.map(s=>el('div',{class:'staffrow'},
      el('div',{},el('div',{style:'font-weight:600'},staffLink(s),s.active===false?' (not on check-in)':''),el('div',{class:'meta',text:['ID: '+s.id,catOf(s),Number(s.hours)>0?s.hours+' h a day':null,can('salary')?(s.salary?rs(s.salary)+'/month'+(s.payFixed?' (fixed'+(s.fixedFrom?' from '+MON[+s.fixedFrom.slice(5)-1]+' '+s.fixedFrom.slice(0,4):'')+(s.fixedTo?' till '+MON[+s.fixedTo.slice(5)-1]+' '+s.fixedTo.slice(0,4):'')+')':''):'No salary set'):null,can('salary')&&allowFor(s,ymOf(new Date()))>0?'+ '+rs(allowFor(s,ymOf(new Date())))+' '+(s.allowanceName||'allowance')+' now':null,((s.pin||s.hasPin)?'PIN set':'No PIN'),!mgrAccess&&(s.access||[]).length?'Admin tabs: '+s.access.map(a=>(ADMIN_TABS.find(t=>t[0]===a)||[a,a])[1]).join(', '):null,(s.email||'No email')].filter(Boolean).join(' · ')})),
      el('div',{class:'row',style:'flex-wrap:nowrap'},el('button',{class:'btn',type:'button',text:'Details',onclick:()=>staffDetail(s)}),el('button',{class:'btn',type:'button',text:'Edit',onclick:()=>editStaff(s)}),mgrAccess?null:el('button',{class:'btn',type:'button',text:'Left',title:'Mark as left Couplo',onclick:()=>leaveSheet(s)}))))):el('div',{class:'empty',text:'No staff yet.'}),
    gone.length?el('details',{},el('summary',{style:'cursor:pointer;font-weight:600;padding:10px 0',text:'📁 People who left ('+gone.length+')'}),...gone.map(s=>el('div',{class:'staffrow'},el('div',{},el('div',{style:'font-weight:600'},staffLink(s)),el('div',{class:'meta',text:s.left?'Last day '+dm(s.left)+'/'+s.left.slice(0,4):'Last day not set'})),el('div',{class:'row',style:'flex-wrap:nowrap'},el('button',{class:'btn',type:'button',text:'Details',onclick:()=>staffDetail(s)}),mgrAccess?null:el('button',{class:'btn',type:'button',text:s.left?'Change':'Set last day',onclick:()=>leaveSheet(s)}))))):null);
  const setPanel=el('div',{class:'panel'},el('h3',{text:'Settings'}),
    el('p',{class:'hint',text:'The office phone opens the normal link and shows only check-in. Add #admin to the end of the link on the owner\'s or HR\'s phone to see these tabs. Everything is saved in your Google Sheet.'}),
    el('div',{class:'row'},el('button',{class:'btn',type:'button',text:'Change admin PIN',onclick:changeAdminPin}),
      el('button',{class:'btn',type:'button',text:'Change sheet link',onclick:askServer}),
      el('button',{class:'btn',type:'button',text:'Log out',onclick:()=>goHome()})));
  if(mgrAccess)return[staffPanel];
  const ul=el('div',{class:'panel'},el('h3',{text:'Allow older order dates'}),el('div',{class:'empty',text:'Loading…'}));
  const drawUl=r=>ul.replaceChildren(el('h3',{text:'Allow older order dates'}),
    el('p',{class:'hint',text:'Sales staff can enter orders for today and yesterday only. Unlock lets one person also enter orders up to 4 days back — for today only. It closes by itself tomorrow. When staff tap "Ask admin", you get an e-mail with an Approve button, and a request box shows at the top of the admin panel.'}),
    ('Notification' in window)&&Notification.permission!=='granted'?el('button',{class:'btn',type:'button',style:'margin-bottom:8px',text:'🔔 Turn on notifications on this phone',onclick:async()=>{try{const p=await Notification.requestPermission();toast(p==='granted'?'Notifications on (while the admin panel is open)':'Notifications blocked in the browser settings')}catch(e){toast('This browser cannot show notifications')}}}):'',
    ...all.filter(s=>r.unlocked&&s.id in r.unlocked&&!isLeft(s)).map(s=>{const on=r.unlocked[s.id];
      return el('div',{class:'staffrow'},el('div',{},el('div',{style:'font-weight:600',text:s.name}),el('div',{class:'meta',text:on?'Unlocked today':'Today + yesterday only'})),
        el('button',{class:'btn'+(on?'':' primary'),type:'button',text:on?'Lock again':'Unlock for today',onclick:async e=>{e.target.disabled=true;try{drawUl(await call('unlockDates',{adminPin,staffId:s.id,off:on}));toast(on?s.name+' locked':s.name+' can enter older orders today')}catch(x){toast(/Unknown action/i.test(x.message)?'Update the sheet script (Code.gs) first.':x.message);e.target.disabled=false}}}))}));
  call('unlockDates',{adminPin}).then(drawUl).catch(e=>ul.replaceChildren(el('h3',{text:'Allow older order dates'}),el('p',{class:'hint',text:/Unknown action/i.test(e.message)?'Update the sheet script (Code.gs) first.':'Could not load.'})));
  const rp=el('div',{class:'panel'},el('h3',{text:'Daily report & office rules'}),el('div',{class:'empty',text:'Loading…'}));
  call('reportSettings',{adminPin}).then(r=>{
    const on=el('select',{id:'r-on'},el('option',{value:'1',text:'On, send every day',selected:r.on}),el('option',{value:'0',text:'Off',selected:!r.on}));
    const hr=el('select',{id:'r-hr'},...Array.from({length:24},(_,h)=>el('option',{value:String(h),text:t12(pad2(h)+':00'),selected:r.hour===h})));
    const em=el('input',{id:'r-em',type:'email',value:r.email||'',placeholder:'office@gmail.com'});
    const la=el('input',{id:'r-la',type:'time',value:r.lateAfter||'09:40'});
    const mh=el('input',{id:'r-mh',type:'number',min:'1',max:'12',step:'0.5',value:r.minHours||8});
    const save=el('button',{class:'btn primary',type:'button',text:'Save'});
    save.onclick=async()=>{save.disabled=true;try{await call('reportSettings',{adminPin,set:{on:on.value==='1',hour:Number(hr.value),email:em.value.trim(),lateAfter:la.value,minHours:Number(mh.value)||8}});toast('Saved')}catch(e){toast('Could not save: '+e.message)}save.disabled=false};
    const now=el('button',{class:'btn',type:'button',text:'Send today\'s report now'});
    now.onclick=async()=>{now.disabled=true;now.textContent='Sending…';try{const j=await call('sendReportNow',{adminPin});toast('Report sent to '+j.to)}catch(e){toast('Could not send: '+e.message)}now.disabled=false;now.textContent='Send today\'s report now'};
    rp.replaceChildren(el('h3',{text:'Daily report & office rules'}),
      el('p',{class:'hint',text:'Every day the office mail gets one report: orders and sales of each sales staff, products, districts, and who was late, left early or did not come, with reasons.'}),
      el('div',{class:'form2'},el('label',{class:'f',for:'r-on'},'Daily report e-mail',on),el('label',{class:'f',for:'r-hr'},'Send at',hr),el('label',{class:'f',for:'r-em'},'Send to',em),
        el('label',{class:'f',for:'r-la'},'Late after',la),el('label',{class:'f',for:'r-mh'},'Minimum hours (early-leave reason)',mh)),
      el('div',{class:'row'},save,now));
  }).catch(e=>rp.replaceChildren(el('h3',{text:'Daily report & office rules'}),el('div',{class:'empty',text:'Update Code.gs in Apps Script to use this. ('+e.message+')'})));
  return[el('div',{class:'split'},staffPanel,setPanel),ul,rp];
}
function changeAdminPin(){let first=null;
  const ask=()=>pinSheet({title:first?'Repeat new PIN':'New admin PIN',onDone:async v=>{
    if(!first){first=v;setTimeout(ask,150);return}
    if(v!==first){first=null;toast('PINs did not match.');setTimeout(ask,150);return}
    try{await call('setAdminPin',{adminPin,newPin:v});adminPin=v;closeOv();toast('Admin PIN changed')}catch(e){toast(e.message)}}});
  ask()}
function editCell(s,ds,r){
  const st=el('select',{id:'e-st'},...[['present','Present (times below)'],['leave','Leave'],['wfh','Work from home']].map(([v,t])=>el('option',{value:v,text:t,selected:(r?.status||'present')===v})));
  const tin=el('input',{id:'e-in',type:'time',value:r?.in||''});const tout=el('input',{id:'e-out',type:'time',value:r?.out||''});
  const note=el('input',{id:'e-note',type:'text',placeholder:'Note (optional)',value:r?.note||''});
  const lr=el('input',{id:'e-lr',type:'text',placeholder:'—',value:r?.lateReason||''});const er=el('input',{id:'e-er',type:'text',placeholder:'—',value:r?.earlyReason||''});
  const save=async()=>{const status=st.value;const rec={staffId:s.id,date:ds,status,in:status==='present'?(tin.value||''):'',out:status==='present'?(tout.value||''):'',note:note.value||'',lateReason:lr.value.trim(),earlyReason:er.value.trim()};
    if(status==='present'&&!rec.in){toast('Enter the IN time, or choose Leave / WFH.');return}
    if(rec.in&&rec.out){const f=fixAmPm(rec.in,rec.out);if(f.fixed){rec.in=f.in;rec.out=f.out;tin.value=f.in;tout.value=f.out;toast('AM/PM corrected: IN '+t12(f.in)+', OUT '+t12(f.out))}}
    if(rec.in&&rec.out&&toMin(rec.out)<=toMin(rec.in)){toast('OUT time must be after IN time.');return}
    try{await call('saveAtt',{adminPin,rec});closeOv();toast('Saved');reload()}catch(e){toast('Could not save: '+e.message)}};
  const clear=async()=>{try{await call('deleteAtt',{adminPin,date:ds,staffId:s.id});closeOv();toast('Cleared');reload()}catch(e){toast('Could not clear.')}};
  openOv(el('h2',{text:s.name}),el('p',{text:ds}),el('label',{class:'f',for:'e-st'},'Status',st),
    el('div',{class:'row'},el('label',{class:'f',style:'flex:1',for:'e-in'},'IN',tin),el('label',{class:'f',style:'flex:1',for:'e-out'},'OUT',tout)),
    el('label',{class:'f',for:'e-note'},'Note',note),el('label',{class:'f',for:'e-lr'},'Late reason',lr),el('label',{class:'f',for:'e-er'},'Early leaving reason',er),
    el('div',{class:'row'},el('button',{class:'btn primary',type:'button',text:'Save',onclick:save}),r?el('button',{class:'btn danger',type:'button',text:'Clear day',onclick:clear}):null,el('button',{class:'btn',type:'button',text:'Cancel',onclick:closeOv})));
}
function editStaff(s){
  const nm=el('input',{id:'s-nm',type:'text',value:s?.name||'',placeholder:'Name'});
  const sal=el('input',{id:'s-sal',type:'number',min:'0',value:s?.salary||'',placeholder:'e.g. 9000'});
  const em=el('input',{id:'s-em',type:'email',value:s?.email||'',placeholder:'name@gmail.com'});
  const ymOpts=(()=>{const o=[],now=new Date();for(let i=-12;i<12;i++){const d=new Date(now.getFullYear(),now.getMonth()-i,1);o.push(ymOf(d))}return o.sort().reverse()})();
  const ymSel=(id,val,emptyTxt)=>el('select',{id},el('option',{value:'',text:emptyTxt,selected:!val}),...ymOpts.map(v=>el('option',{value:v,selected:v===val,text:MON[+v.slice(5)-1]+' '+v.slice(0,4)})));
  const fFrom=ymSel('s-ff',s?.fixedFrom||'','From the start'),fTo=ymSel('s-ft',s?.fixedTo||'','Still working (no stop)');
  const fixBox=el('div',{class:'row'},el('label',{class:'f',style:'flex:1;min-width:140px',for:'s-ff'},'Salary starts (month)',fFrom),el('label',{class:'f',style:'flex:1;min-width:140px',for:'s-ft'},'Salary stops after (month)',fTo));
  const pt=el('select',{id:'s-pt',onchange:()=>{fixBox.style.display=pt.value==='fixed'?'':'none'}},el('option',{value:'att',text:'By attendance (leave days are cut)',selected:!s?.payFixed}),el('option',{value:'fixed',text:'Fixed monthly — full salary every month (e.g. work from home)',selected:!!s?.payFixed}));
  /* fixed extra changes over time: set the amount and the month it starts from; earlier months keep their old amount */
  const hist=(s?.allowHist||[]).map(x=>({...x}));const curM=adminMonth||ymOf(new Date());
  fixBox.style.display=s?.payFixed?'':'none';
  const alw=el('input',{id:'s-al',type:'number',min:'0',inputmode:'numeric',value:allowFor(s,curM)||'',placeholder:'0'});
  const mOpts=[];{const now=new Date();for(let i=-3;i<12;i++){const d=new Date(now.getFullYear(),now.getMonth()-i,1);mOpts.push(ymOf(d))}}if(!mOpts.includes('2026-11'))mOpts.push('2026-11');
  const alFrom=el('select',{id:'s-alf'},...[...new Set(mOpts)].sort().reverse().map(v=>el('option',{value:v,selected:v===curM,text:MON[+v.slice(5)-1]+' '+v.slice(0,4)})));
  const histBox=el('div',{class:'hint'});
  const drawHist=()=>histBox.replaceChildren(...(hist.length?[el('div',{style:'font-weight:600;margin-top:4px',text:'Amount history'}),...hist.slice().sort((a,b)=>a.from<b.from?-1:1).map(x=>el('div',{style:'display:flex;gap:8px;align-items:center'},el('span',{style:'flex:1',text:'From '+MON[+x.from.slice(5)-1]+' '+x.from.slice(0,4)+': '+rs(x.amount)}),el('button',{class:'btn',type:'button',text:'Remove',onclick:()=>{hist.splice(hist.indexOf(x),1);drawHist()}})))]:[el('span',{text:'No fixed extra yet.'})]));
  drawHist();
  const setAl=()=>{const v=Math.max(0,Math.round(Number(alw.value)||0)),f=alFrom.value;const ex=hist.find(x=>x.from===f);if(ex)ex.amount=v;else hist.push({from:f,amount:v});drawHist()};
  alw.addEventListener('change',setAl);alFrom.addEventListener('change',()=>{if(alw.value!=='')setAl()});
  const alN=el('input',{id:'s-aln',type:'text',maxlength:'40',value:s?.allowanceName||'',placeholder:'e.g. HR allowance'});
  const pn=el('input',{id:'s-pn',type:'text',inputmode:'numeric',maxlength:'4',value:s?.pin||'',placeholder:'4 digits'});
  const hrs=el('input',{id:'s-hr',type:'number',min:'1',max:'16',step:'0.5',inputmode:'decimal',value:s&&Number(s.hours)>0?s.hours:'',placeholder:'Office rule'});
  const od=el('input',{id:'s-od',type:'number',value:s?.order??'',placeholder:'1, 2, 3…'});
  /* one person can have more than one category (e.g. Media + Add-ons). Regular = attendance only, so it stands alone */
  const cur=s?catsOf(s):['Office'];
  const boxes=CATS.map(c=>{const b=el('input',{type:'checkbox',value:c,style:'width:20px;height:20px;margin:0'});b.checked=cur.includes(c);return b});
  boxes.forEach(b=>b.addEventListener('change',()=>{if(!b.checked)return;if(b.value==='Regular')boxes.forEach(x=>{if(x!==b)x.checked=false});else boxes.forEach(x=>{if(x.value==='Regular')x.checked=false})}));
  const sl=el('div',{id:'s-sl',style:'display:flex;flex-direction:column;gap:6px;padding:4px 0'},...boxes.map(b=>el('label',{style:'display:flex;align-items:center;gap:10px;font-weight:500;cursor:pointer'},b,el('span',{},b.value,el('span',{class:'hint',text:CAT_NOTE[b.value]||''})))));
  const picked=()=>boxes.filter(b=>b.checked).map(b=>b.value);
  const ac=el('select',{id:'s-ac'},el('option',{value:'1',text:'Shown on check-in screen',selected:s?.active!==false}),el('option',{value:'0',text:'Not on check-in (left, or works outside)',selected:s?.active===false}));
  /* admin tabs this person may open with their own PIN — only the owner sets this */
  const curA=s?.access||[];
  const aBoxes=ADMIN_TABS.filter(([v])=>v!=='dispatch'&&v!=='daily'&&v!=='cod'&&v!=='couriers'&&v!=='ads'&&v!=='plan'&&v!=='expense').map(([v,t])=>{const b=el('input',{type:'checkbox',value:v,style:'width:20px;height:20px;margin:0'});b.checked=curA.includes(v);return el('label',{style:'display:flex;align-items:center;gap:10px;font-weight:500;cursor:pointer'},b,t)});
  const accBox=mgrAccess?null:el('div',{class:'f'},el('span',{},'Admin tabs this person can open (with their own PIN)'),el('p',{class:'hint',text:'Leave all empty for normal staff. Ticked tabs open from an "Admin panel" button on their page, and they can edit there. Leads, Salary and Staff show money and private data.'}),
    el('div',{style:'display:flex;flex-wrap:wrap;gap:6px 16px;padding:4px 0'},...aBoxes));
  const save=async()=>{if(can('salary')&&alw.value!==''&&allowFor({allowHist:hist},alFrom.value)!==Math.round(Number(alw.value)||0))setAl();const name=nm.value.trim().toUpperCase();if(!name){toast('Enter a name.');return}
    const cats=picked();if(!cats.length){toast('Tick at least one category.');return}
    const pin=pn.value.trim();if(pin&&!/^\d{4}$/.test(pin)){toast('PIN must be exactly 4 digits.');return}
    const id=s?.id||name.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'-'+Date.now().toString(36).slice(-4);
    const access=mgrAccess?(s?.access||[]):aBoxes.map(l=>l.firstChild).filter(b=>b.checked).map(b=>b.value);
    try{await call('saveStaff',{adminPin,staff:{id,name,role:cats.join(','),salary:Number(sal.value)||0,...(can('salary')?{payFixed:pt.value==='fixed',fixedFrom:pt.value==='fixed'?fFrom.value:'',fixedTo:pt.value==='fixed'?fTo.value:'',allowHist:hist.filter(x=>x.amount>0||hist.some(y=>y.from<x.from)),allowanceName:alN.value.trim()}:{}),pin,order:od.value===''?null:Number(od.value),sales:cats.includes('Sales'),active:ac.value==='1',email:em.value.trim(),access,...(mgrAccess?{}:{hours:hrs.value===''?0:Number(hrs.value)})}});closeOv();toast('Saved '+name);reload()}catch(e){toast('Could not save: '+e.message)}};
  openOv(el('h2',{text:s?'Edit staff':'Add staff'}),el('label',{class:'f',for:'s-nm'},'Name',nm),can('salary')?el('label',{class:'f',for:'s-sal'},'Monthly salary (₹)',sal):null,can('salary')?el('label',{class:'f',for:'s-pt'},'Salary type',pt):null,can('salary')?fixBox:null,
    can('salary')?el('div',{class:'f'},el('span',{},'Fixed extra every month (e.g. HR allowance)'),el('p',{class:'hint',text:'Type the amount and pick the month it starts. It stays the same every month until you set a new amount from a later month. Earlier months keep their old amount. 0 = stop from that month.'}),
      el('div',{class:'row'},el('label',{class:'f',style:'flex:1;min-width:110px',for:'s-al'},'Amount (₹)',alw),el('label',{class:'f',style:'flex:1;min-width:120px',for:'s-alf'},'From month',alFrom),el('label',{class:'f',style:'flex:1;min-width:130px',for:'s-aln'},'Name on slip',alN)),histBox):null,el('label',{class:'f',for:'s-em'},'Email (for salary slips)',em),
    mgrAccess?el('p',{class:'hint',text:s?((s.hasPin||s.pin)?'PIN is set. Only the owner can reset a PIN.':'No PIN yet: the staff makes their own PIN at first login.'):'The new staff makes their own PIN at first login.'}):el('label',{class:'f',for:'s-pn'},'PIN (4 digits). Leave empty so the staff can create their own PIN',pn),
    el('div',{class:'f'},el('span',{},'Category (tick one or more)'),sl),mgrAccess?null:el('label',{class:'f',for:'s-hr'},'Work hours a day (from 9:30 AM). Empty = office rule. e.g. 9.5 = till 7:00 PM',hrs),el('label',{class:'f',for:'s-od'},'Order on screen',od),el('label',{class:'f',for:'s-ac'},'Check-in',ac),accBox,
    el('div',{class:'row'},el('button',{class:'btn primary',type:'button',text:'Save',onclick:save}),s&&!mgrAccess?delStaffBtn(s):null,el('button',{class:'btn',type:'button',text:'Cancel',onclick:closeOv})));
}
/* Delete: staff with no saved data go straight away; staff with data get a second screen (hide instead, or delete everything) */
function delStaffBtn(s){
  const b=el('button',{class:'btn danger',type:'button',text:'Delete'});
  b.onclick=async()=>{if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='Tap again to delete';return}
    b.disabled=true;b.textContent='Deleting…';
    try{await call('deleteStaff',{adminPin,id:s.id});closeOv();toast('Deleted '+s.name);reload()}
    catch(e){const h=e.data&&e.data.hasData;if(h){delStaffData(s,h);return}b.disabled=false;b.dataset.sure='';b.textContent='Delete';toast('Could not delete: '+e.message)}};
  return b}
function delStaffData(s,h){
  const parts=[[h.att,'attendance day'],[h.orders,'order'],[h.work,'work entry','work entries'],[h.sales,'lead entry','lead entries'],[h.pay,'advance / extra entry','advance / extra entries']].filter(x=>x[0]>0).map(x=>x[0]+' '+(x[0]===1?x[1]:(x[2]||x[1]+'s')));
  const hide=el('button',{class:'btn primary',type:'button',text:'Hide from check-in (keep data)',onclick:async()=>{
    try{await call('saveStaff',{adminPin,staff:{...s,active:false}});closeOv();toast(s.name+' hidden');reload()}catch(e){toast('Could not save: '+e.message)}}});
  const all=el('button',{class:'btn danger',type:'button',text:'Delete with all data'});
  all.onclick=async()=>{if(all.dataset.sure!=='1'){all.dataset.sure='1';all.textContent='Sure? Tap again — this cannot be undone';return}
    all.disabled=true;all.textContent='Deleting…';
    try{await call('deleteStaff',{adminPin,id:s.id,withData:true});closeOv();toast('Deleted '+s.name+' and all data');reload()}catch(e){all.disabled=false;toast('Could not delete: '+e.message)}};
  openOv(el('h2',{text:'Delete '+s.name+'?'}),
    el('p',{text:s.name+' has saved data: '+parts.join(', ')+'.'}),
    el('p',{class:'hint',text:'If this was a test / sample entry, delete with all data. If this person really worked here, hide them instead — salary, sales and order reports stay correct.'}),
    el('div',{class:'row'},hide,all,el('button',{class:'btn',type:'button',text:'Cancel',onclick:closeOv})));
}

/* ---------- shared lists ---------- */
const DISTRICTS=['MALAPPURAM','KOZHIKODE','PALAKKAD','THRISSUR','ERNAKULAM','KANNUR','KASARAGOD','WAYANAD','KOLLAM','THIRUVANANTHAPURAM','ALAPPUZHA','KOTTAYAM','IDUKKI','PATHANAMTHITTA','CHENNAI','COIMBATORE','MADURAI','TIRUCHIRAPPALLI','SALEM','TIRUNELVELI','KANYAKUMARI','THANJAVUR','DINDIGUL','NILGIRIS','PUDUCHERRY','KARNATAKA','TAMILNADU','OTHER STATE'];
/* product list comes from the Products tab of the sheet; this is only used until the sheet answers */
let products=[['FULL ROMBER','premium',1350],['HALF ROMBER','premium',899],['PANT TYPE ROMBER','premium',1050],['SKIRTS','premium',1500],['CODSET','premium',800],['T SHIRT','premium',650],
  ['FULL ROMBER','affordable',810],['HALF ROMBER','affordable',650],['CODSET','affordable',0]].map(([name,type,price],i)=>({id:(type[0])+'-'+i,name,type,price,active:true,order:i+1}));
const pkey=v=>String(v||'').trim().toUpperCase();
/* COD: since 18 Dec 2026 the order amount is the product price only and ₹100 COD charge is added on top.
   Older COD orders already have the ₹100 inside the amount staff typed, so nothing is added to them. */
const codFee=o=>o&&o.payment==='cod'&&String(o.createdAt||o.date||'9').slice(0,10)>='2026-12-18'?100:0;
/* what India Post collects from the customer = the amount on the COD slip */
const codCollect=o=>Math.max(0,(+o.amount||0)-(+o.discount||0)+codFee(o)-(+o.advance||0));
const payTxt=o=>o.payment==='cod'?'COD':o.payment==='prepaid'?'Prepaid':'—';
/* one order can hold several products (e.g. HALF + FULL + PANT). They are kept in o.items as JSON;
   old orders have only product/qty/amount. linesOf gives one entry per product so product reports count each piece. */
const itemsOf=o=>{let it=o&&o.items;if(typeof it==='string'){try{it=JSON.parse(it||'[]')}catch(e){it=[]}}return Array.isArray(it)?it.filter(x=>x&&x.product):[]};
const linesOf=o=>{const it=itemsOf(o);return it.length?it.map((x,i)=>({...o,product:x.product,qty:+x.qty||1,amount:+x.amount||0,type:x.type==='affordable'||x.type==='premium'?x.type:o.type,_line:i})):[o]};
/* one customer, one day = ONE order. Premium + Affordable products can sit in the same order: each product line keeps its own type.
   Such a mixed order counts as one order (under Premium in order counts); product reports count each line by its own type. */
const typesOf=o=>o&&o._line!=null?[o.type==='affordable'?'affordable':'premium']:[...new Set(linesOf(o).map(l=>l.type==='affordable'?'affordable':'premium'))];
const isMixO=o=>typesOf(o).length>1;
const typeTxt=o=>isMixO(o)?'Premium + Affordable':typesOf(o)[0]==='affordable'?'Affordable':'Premium';
const typeTag=o=>isMixO(o)?' (P+A)':typesOf(o)[0]==='affordable'?' (A)':'';
const orderLines=os=>os.flatMap(linesOf);
/* repeat customer = ordered on 2+ different days. Several orders on the same day (VNB02A / VNB02B, or Premium + Affordable split)
   are one purchase, not a repeat. */
const visitDays=os=>new Set(os.map(o=>String(o.date||'').slice(0,10)).filter(Boolean)).size;
function datalist(id,items){let d=document.getElementById(id);if(!d){d=el('datalist',{id});document.body.append(d)}d.replaceChildren(...[...new Set(items)].map(v=>el('option',{value:v})));return id}
/* ---------- copy a phone number / WhatsApp (staff do not open the CRM from the app: the app checks it by itself) ---------- */
const CRM_FROM='2027-01-01';
const onPhone=()=>!!(window.matchMedia&&matchMedia('(pointer:coarse)').matches);
const waChat=t=>{const d=t.length===10?'91'+t:t;return onPhone()?'https://wa.me/'+d:'https://web.whatsapp.com/send?phone='+d};
function waBtn(get,style){return el('a',{class:'btn',href:'https://wa.me/',target:'_blank',rel:'noopener',style:'text-align:center;text-decoration:none;'+(style||''),text:'WhatsApp',onclick:e=>{const t=get();if(!t){e.preventDefault();return}if(t.length<10){e.preventDefault();toast('Check the phone number — it is too short.');return}e.currentTarget.href=waChat(t)}})}
/* copies at once (works even when the tap also opens another page); falls back to the newer clipboard way */
function copyText(t){let ok=false;const a=document.activeElement,x=el('textarea',{readonly:true,'aria-hidden':'true',style:'position:fixed;top:0;left:0;opacity:0;font-size:16px'});x.value=t;document.body.append(x);
  try{x.select();x.setSelectionRange(0,t.length);ok=document.execCommand('copy')}catch(e){}x.remove();if(a&&a.focus&&a!==document.body)try{a.focus({preventScroll:true})}catch(e){}
  if(!ok&&navigator.clipboard)navigator.clipboard.writeText(t).catch(()=>toast('Could not copy — hold the number to copy it'));else if(!ok)toast('Could not copy — hold the number to copy it');return ok}
function copyBtn(get,cls){const b=el('button',{class:'btn'+(cls==null?' primary':cls),type:'button',style:'flex:0 0 auto;min-width:84px',text:'Copy',onclick:()=>{const t=get();if(!t)return;copyText(t);b.textContent='Copied ✓';clearTimeout(b._t);b._t=setTimeout(()=>b.textContent='Copy',1800)}});return b}
/* where the customer came from: 'crm' is found by the app itself (number in the Leadvyne leads sheet); the rest staff choose */
const CRM_SRCS=[['other_no','Chatted from another number'],['insta','Instagram'],['old','Old customer'],['ref','Referral'],['direct','Direct WhatsApp / call'],['web','Website / Google'],['shop','Shop visit'],['other','Other']];
const crmTxt=v=>{v=String(v||'');if(!v)return '';if(v==='crm'||v==='done')return 'In CRM';if(v==='none')return 'Not in CRM';if(v.startsWith('other_no'))return 'CRM (other number)';if(v.startsWith('other'))return 'Other: '+v.slice(6);return (CRM_SRCS.find(x=>x[0]===v)||['',v])[1]};
function orderForm(o,onSave,extra){
  o=o||{};stockLoad(true);
  const f=(id,label,attrs)=>{const i=el('input',{id,...attrs});return[i,el('label',{class:'f',for:id},label,i)]};
  const [nm,lnm]=f('o-nm','Customer name',{type:'text',value:o.customer||'',autocomplete:'off'});
  /* country: India by default; GCC numbers are saved with their code (e.g. 971501234567) */
  const CC=[['91','🇮🇳 +91',10],['971','🇦🇪 +971',9],['966','🇸🇦 +966',9],['974','🇶🇦 +974',8],['968','🇴🇲 +968',8],['965','🇰🇼 +965',8],['973','🇧🇭 +973',8]];
  const p0=String(o.phone||'').replace(/\D/g,'');const cc0=CC.find(c=>c[0]!=='91'&&p0.startsWith(c[0])&&p0.length===c[0].length+c[2]);
  const ccs=el('select',{id:'o-cc','aria-label':'Country code',style:'flex:0 0 auto;width:auto'},...CC.map(c=>el('option',{value:c[0],text:c[1]})));
  ccs.value=cc0?cc0[0]:'91';
  const ph=el('input',{id:'o-ph',type:'tel',inputmode:'numeric',maxlength:'14',autocomplete:'off',style:'flex:1;min-width:0',value:cc0?p0.slice(cc0[0].length):p0});
  const phHint=()=>{const c=CC.find(c=>c[0]===ccs.value);ph.placeholder=c[2]+' digits'};phHint();ccs.onchange=phHint;
  /* one tap: copy the number, or open the customer's WhatsApp */
  const phNow=()=>{const d=ph.value.replace(/\D/g,'').replace(/^0+/,'');if(!d){toast('Type the phone number first.');ph.focus();return''}return ccs.value==='91'?d:(d.startsWith(ccs.value)?d:ccs.value+d)};
  const lph=el('div',{class:'f',style:'grid-column:1/-1;display:grid;gap:4px'},el('label',{for:'o-ph',style:'font-size:13px;color:var(--muted);font-weight:500',text:'Phone'}),el('div',{style:'display:flex;gap:6px'},ccs,ph,copyBtn(phNow)),waBtn(phNow,'margin-top:6px;display:block'));
  const [di,ldi]=f('o-di','District',{type:'text',value:o.district||'',list:datalist('dl-dist',DISTRICTS),autocomplete:'off'});
  const [pc,lpc]=f('o-pc','Pincode',{type:'text',inputmode:'numeric',maxlength:'6',value:o.pincode||''});
  /* India Post pincode check: shows the post office + state under the box; fills District if it is empty */
  const pcInfo=el('small',{class:'hint',style:'display:block;margin:4px 0 0;font-weight:600'});lpc.append(pcInfo);
  const pcCheck=async()=>{const v=pc.value.replace(/\D/g,'');pcInfo.style.color='';if(v.length!==6){pcInfo.textContent='';return}
    pcInfo.textContent='Checking pincode…';try{const j=await ipPincode(v);if(pc.value.replace(/\D/g,'')!==v)return;
      if(!j.valid){pcInfo.style.color='#c0392b';pcInfo.textContent='⚠ India Post does not know this pincode — check it with the customer.';return}
      const po=(j.offices||[]).find(x=>x.delivery)||(j.offices||[])[0]||{};
      pcInfo.style.color='#1e7e4a';pcInfo.textContent='✓ '+[po.office,j.taluk,j.district,j.state].filter(Boolean).filter((x,i,a)=>a.indexOf(x)===i).join(' · ');
      if(!di.value.trim()&&j.district){const dd=pkey(j.district);di.value=DISTRICTS.find(x=>x===dd||dd.includes(x))||dd}}
    catch(e){pcInfo.textContent=/not set|Unknown action/i.test(e.message)?'':'Pincode check: '+e.message}};
  pc.addEventListener('input',()=>{clearTimeout(pcCheck._t);pcCheck._t=setTimeout(pcCheck,350)});if(o.pincode)setTimeout(pcCheck,0);
  /* One or more products. Each product line has its own Premium / Affordable, qty and ₹; the total adds up by itself.
     Premium and Affordable products can go in the same order — it is saved as ONE order (one customer, one day = one order). */
  const type0=o.type==='affordable'?'affordable':'premium';
  const lines=[], linesBox=el('div',{style:'display:grid;gap:10px'});
  const totalEl=el('b',{class:'mono',style:'font-size:18px'});
  const total=()=>lines.reduce((t,r)=>t+(Number(r.am.value)||0),0);
  const showTotal=()=>{totalEl.textContent=rs(total());if(window.__payBox)__payBox.draw()};
  const priceOf=(name,ty)=>{const p=products.find(p=>p.type===ty&&pkey(p.name)===name);return p?+p.price||0:0};
  const mixNote=el('p',{class:'hint',style:'font-weight:600;color:#b4690e;margin:0',hidden:true,text:'Premium + Affordable in this order → saved as ONE order (Premium + Affordable).'});
  /* Order No. = staff letter + month (2 letters) + number, e.g. VNB0102 (V = staff, NB = November). Nothing after the number:
     no space, no A / B. Premium + Affordable → ONE order. */
  const noBox={ready:false};
  const tName=t=>t==='affordable'?'Affordable':'Premium';
  const isMixed=()=>new Set(lines.map(r=>r.type)).size>1;
  const firstType=()=>o.id?type0:'premium', otherType=()=>firstType()==='premium'?'affordable':'premium';
  const showMix=()=>{const m=isMixed();mixNote.hidden=!m;if(!noBox.ready)return;
    lon.firstChild.textContent='Order No.';lon2.hidden=true;lon2.firstChild.textContent=tName(otherType())+' order No.';
};
  const fillLine=r=>{
    const list=products.filter(p=>p.type===r.type&&p.active!==false);
    const opts=[el('option',{value:'',text:'— Choose '+(r.type==='affordable'?'affordable':'premium')+' product —'}),...list.map(p=>el('option',{value:pkey(p.name),text:p.name}))];
    const keep=r.cur&&r.type===r.type0;
    if(keep&&!list.some(p=>pkey(p.name)===r.cur))opts.push(el('option',{value:r.cur,text:r.cur}));
    opts.push(el('option',{value:'__other',text:'Other (type name)…'}));
    r.pr.replaceChildren(...opts);r.pr.value=keep?r.cur:'';r.other.hidden=true};
  const renum=()=>lines.forEach((r,i)=>{r.num.textContent='Product '+(i+1);r.rm.hidden=lines.length<2});
  const autoPrice=r=>{const pz=priceOf(r.pr.value,r.type),lock=!!(mgrAccess&&pz);r.am.readOnly=lock;r.am.style.background=lock?'var(--sunk)':'';if(lock)r.touched=false;if(r.touched)return;if(pz){r.am.value=pz*(Number(r.qt.value)||1);showTotal()}else if(mgrAccess&&!r.touched){r.am.value='';showTotal()}};
  const addLine=(x,focus)=>{x=x||{};
    const n=lines.length;
    const ty=x.type==='affordable'||x.type==='premium'?x.type:(n?lines[n-1].type:type0);
    const r={cur:pkey(x.product),touched:!!x.amount,type:ty,type0:ty,tyBox:el('div',{class:'seg',role:'radiogroup','aria-label':'Type',style:'margin:0'}),
      pr:el('select',{id:'o-pr'+(n?'-'+n:''),'aria-label':'Product'}),
      other:el('input',{type:'text',placeholder:'Type the product name',autocomplete:'off',hidden:true,'aria-label':'Product name'}),
      qt:el('input',{type:'number',min:'1',inputmode:'numeric',value:x.qty||1,'aria-label':'Qty'}),
      am:el('input',{type:'number',min:'0',inputmode:'numeric',value:x.amount||'',placeholder:'₹','aria-label':'Amount ₹'}),
      num:el('b',{})};
    r.rm=el('button',{class:'btn',type:'button',text:'✕ Remove',style:'padding:6px 10px;font-size:13px',onclick:()=>{lines.splice(lines.indexOf(r),1);r.box.remove();renum();showTotal();showMix()}});
    const drawLT=()=>{r.tyBox.replaceChildren(...[['premium','Premium'],['affordable','Affordable']].map(([v,t])=>el('button',{type:'button',role:'radio','aria-checked':String(r.type===v),class:'segbtn'+(r.type===v?' on':''),text:t,
      onclick:()=>{if(r.type===v)return;r.type=v;drawLT();fillLine(r);stockHint(r);if(!r.touched){r.am.value='';showTotal()}showMix()}})));r.box&&(r.box.style.borderColor=r.type==='affordable'?'#b4690e':'')};
    r.pr.onchange=()=>{r.other.hidden=r.pr.value!=='__other';if(!r.other.hidden)r.other.focus();autoPrice(r);stockHint(r)};
    r.qt.oninput=()=>autoPrice(r);
    r.am.oninput=()=>{r.touched=true;showTotal()};
    r.box=el('div',{style:'border:1px solid var(--line);border-radius:12px;padding:10px;display:grid;gap:6px'},
      el('div',{style:'display:flex;justify-content:space-between;align-items:center'},r.num,r.rm),
      r.tyBox,r.pr,r.other,
      el('div',{style:'display:grid;grid-template-columns:90px 1fr;gap:8px'},
        el('label',{class:'f'},'Qty',r.qt),el('label',{class:'f'},'Amount ₹',r.am)));
    drawLT();fillLine(r);lines.push(r);stockHint(r);{const pz=priceOf(r.pr.value,r.type);if(mgrAccess&&pz){r.am.readOnly=true;r.am.style.background='var(--sunk)'}}linesBox.append(r.box);renum();showTotal();showMix();if(focus)r.pr.focus()};
  /* new order: no empty line; products come only from the buttons above */
  const start=itemsOf(o).length?itemsOf(o):o.product?[{product:o.product,qty:+o.qty||1,amount:+o.amount||0}]:[];
  start.forEach(x=>addLine(x));
  const addBtn=el('button',{class:'btn',type:'button',text:'+ Other product (not in the list)',onclick:()=>addLine({},true)});
  let pay=o.payment==='cod'||o.payment==='prepaid'?o.payment:'';
  const payBox=el('div',{class:'seg',role:'radiogroup','aria-label':'Payment'});
  const drawPay=()=>payBox.replaceChildren(...[['prepaid','Prepaid'],['cod','COD (cash on delivery)']].map(([v,t])=>el('button',{type:'button',role:'radio','aria-checked':String(pay===v),class:'segbtn'+(pay===v?' on':''),text:t,onclick:()=>{pay=v;drawPay();if(window.__payBox)__payBox.draw()}})));
  drawPay();
  /* discount (premium only, staff up to ₹50) + advance received → net total and balance */
      const disc=el('input',{id:'o-disc',type:'number',inputmode:'numeric',min:'0',max:'50',value:+o.discount||'',placeholder:'0',style:'width:80px'});
      const advI=el('input',{id:'o-adv',type:'number',inputmode:'numeric',min:'0',value:+o.advance||'',placeholder:'₹',style:'width:120px'});
      let advMode=+o.advance?'other':(o.payment==='cod'?'none':'');
      const advBtns=el('div',{style:'display:flex;gap:6px;flex-wrap:wrap;align-items:center'}),sumBox=el('div',{style:'display:grid;gap:2px;font-size:14px'});
      const discOk=()=>lines.some(r=>r.type==='premium');
      const net=()=>Math.max(0,total()-(discOk()?(Number(disc.value)||0):0));
      window.__payBox={draw:()=>{
        discRow.hidden=!discOk()||!discOpen;discLink.hidden=!discOk()||discOpen;
        const cod=pay==='cod',fee=codFee({payment:pay,createdAt:o.createdAt,date:o.id?o.date:''}),n=net()+fee,half=Math.ceil(n/2/10)*10;
        if(cod&&(!advMode||advMode==='half'||advMode==='full'))advMode='none';if(!cod&&(advMode==='cod'||advMode==='none'))advMode='';
        if(advMode==='half')advI.value=half;if(advMode==='full')advI.value=n;if(advMode==='cod')advI.value=200;if(advMode==='none')advI.value=0;
        const b=(m,t)=>el('button',{type:'button',class:'segbtn'+(advMode===m?' on':''),style:'flex:0 0 auto',text:t,onclick:()=>{advMode=m;__payBox.draw();if(m==='other')advI.focus()}});
        /* keep the typing box in place (moving it closes the phone keyboard): only the buttons around it are redrawn */
        [...advBtns.children].forEach(c=>{if(c!==advI)c.remove()});if(!advI.parentNode)advBtns.append(advI);
        advI.before(...(cod?[b('none','No advance'),b('cod','₹200')]:[b('half','Usual 50% · '+rs(half)),b('full','Full · '+rs(n))]),el('span',{style:'font-size:13px;color:var(--muted)',text:'or type:'}));advI.hidden=false;
        const adv=Number(advI.value)||0,bal=Math.max(0,n-adv);
        sumBox.replaceChildren(fee?el('div',{style:'display:flex;justify-content:space-between'},el('span',{text:'COD charge'}),el('b',{class:'mono',text:'+ ₹100'})):'',
          el('div',{style:'display:flex;justify-content:space-between'},el('span',{text:'Customer pays in all'}),el('b',{class:'mono',text:rs(n)})),
          el('div',{style:'display:flex;justify-content:space-between;color:'+(bal?'#b3261e':'#1e7e4a')},el('span',{text:cod?'Balance (India Post collects)':'Balance before dispatch'}),el('b',{class:'mono',text:rs(bal)})));
      }};
      disc.oninput=()=>{if(mgrAccess&&Number(disc.value)>50){disc.value=50;toast('Discount up to ₹50 only (premium)')}__payBox.draw()};
      advI.oninput=()=>{advMode='other';__payBox.draw()};
      let discOpen=!!(+o.discount);
      const discRow=el('div',{style:'display:flex;justify-content:space-between;align-items:center;gap:8px'},el('span',{text:'Discount ₹ (max ₹50)'}),el('div',{style:'display:flex;gap:4px;align-items:center;flex-wrap:wrap;justify-content:flex-end'},...[10,20,50].map(v=>el('button',{type:'button',class:'btn',style:'padding:6px 10px;font-size:13px',text:'₹'+v,onclick:()=>{disc.value=v;__payBox.draw()}})),disc),
        el('button',{type:'button',class:'btn',style:'padding:6px 10px;font-size:13px',text:'✕',title:'Remove discount',onclick:()=>{disc.value='';discOpen=false;__payBox.draw()}}));
      const discLink=el('button',{type:'button',style:'all:unset;cursor:pointer;color:var(--muted);font-size:13px;text-decoration:underline;justify-self:start',text:'+ Add discount (only if agreed)',onclick:()=>{discOpen=true;__payBox.draw();disc.focus()}});
      const lpr=el('div',{class:'f',style:'grid-column:1/-1'},'Products',productPicker({addLine,lines,showTotal,priceOf}),linesBox,mixNote,
        el('div',{style:'display:flex;justify-content:space-between;align-items:center;margin-top:4px'},el('span',{text:'Total amount'}),totalEl),
        discLink,discRow,el('div',{style:'display:grid;gap:6px'},el('span',{text:'Advance received'}),advBtns),sumBox);
      setTimeout(()=>__payBox.draw(),0);
  const [nt,lnt]=f('o-nt','Note (optional)',{type:'text',value:o.note||''});
  const [on,lon]=f('o-no','Order No.',{type:'text',value:o.orderNo||'',placeholder:'e.g. FNB12',autocomplete:'off',autocapitalize:'characters',spellcheck:'false',style:'text-transform:uppercase'});
  const [on2,lon2]=f('o-no2','Affordable order No.',{type:'text',value:'',placeholder:'e.g. MNB07',autocomplete:'off',autocapitalize:'characters',spellcheck:'false',style:'text-transform:uppercase'});
  lon2.hidden=true;
  /* Order No. = staff's own letters (3–4) + number: FNB12, MNB07, PSNB15. No space, no A / B after the number. */
  const noErr=(v,old)=>{if(o.id&&v===String(old||'').toUpperCase()&&v)return '';  /* old numbers (e.g. BNB37 A) stay as they are when not changed */
    if(!v)return 'Enter the order number (e.g. FNB12).';
    if(/\s/.test(v))return 'Remove the space in the order number — like FNB12, nothing after the number.';
    if(!/^[A-Z]{3,4}\d+$/.test(v))return 'Order No. must be letters + number only, like FNB12 or PSNB15 — no A / B or anything after the number.';
    return ''};
  noBox.ready=true;showMix();
  const dp=el('input',{id:'o-dp',type:'checkbox'});dp.checked=o.dispatched==='TRUE'||o.dispatched===true;
  const ldp=el('label',{for:'o-dp',style:'display:flex;gap:8px;align-items:center;font-weight:500'},dp,'Dispatched');
  /* Customer source: the app looks the number up in the CRM by itself. In the CRM → nothing to choose. Not in the CRM → staff must choose where from */
  const srcHide=!!o.id&&String(o.date||'')<CRM_FROM;
  let src=String(o.crm||''),srcMore='',srcAuto=false,look={st:'idle'},lookSeq=0,lookJob=null;
  if(src.startsWith('other')){const k=src.indexOf(':');srcMore=src.slice(k+1);src=src.slice(0,k)}if(src==='crm'||src==='done'||src==='none')src='';
  const srcNow=()=>look.st==='in'?'crm':!src?'':src==='other_no'||src==='other'?src+':'+srcMore.trim():src;
  const lookBox=el('div',{id:'o-look',role:'status',hidden:true,style:'margin-top:6px;border-radius:10px;padding:9px 12px;display:grid;gap:1px'});lph.append(lookBox);
  const srcErr=el('p',{role:'alert',style:'margin:8px 0 0;font-weight:600;color:#b42318',hidden:true});
  const srcBtns=el('div',{role:'radiogroup','aria-label':'Where did this customer come from?',style:'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:4px'});
  const srcIn=el('input',{id:'o-src-more',autocomplete:'off',style:'margin-top:8px;width:100%',oninput:e=>{srcMore=e.target.value;srcErr.hidden=true}});
  const crmBox=el('fieldset',{id:'o-crm',hidden:true,style:'margin:0;border:1.5px solid var(--line);border-radius:12px;padding:4px 12px 12px;min-width:0'},el('legend',{style:'font-weight:700;padding:0 4px',text:'Where did this customer come from? *'}),srcBtns,srcIn,srcErr);
  const drawSrc=()=>{
    srcBtns.replaceChildren(...CRM_SRCS.map(([v,t])=>el('button',{type:'button',role:'radio','aria-checked':String(src===v),'data-src':v,class:'segbtn'+(src===v?' on':''),style:'min-height:46px;border:1.5px solid '+(src===v?'var(--accent)':'var(--line)')+';border-radius:10px;white-space:normal;line-height:1.25',text:t,
      onclick:()=>{if(src!==v)srcMore='';src=v;srcAuto=false;srcErr.hidden=true;crmBox.style.borderColor='var(--line)';drawSrc();if(!srcIn.hidden)srcIn.focus()}})));
    srcIn.hidden=src!=='other'&&src!=='other_no';srcIn.type=src==='other_no'?'tel':'text';srcIn.placeholder=src==='other_no'?'Number they chatted from':'Type where they came from';srcIn.setAttribute('aria-label',srcIn.placeholder);if(srcIn.value!==srcMore)srcIn.value=srcMore;
    const L=look,dd=d=>d?d.slice(8)+'/'+d.slice(5,7)+'/'+d.slice(2,4):'';
    const V={checking:['Checking the CRM…','','var(--sunk)','var(--ink)'],
      in:['✓ In CRM',L.lead?[L.lead.name,leadWho(L.lead.who),L.lead.date?'came '+dd(L.lead.date):''].filter(Boolean).join(' · '):'','var(--ok-soft)','var(--ok)'],
      out:['Not in CRM'+(L.old?' · Old customer':''),L.old?L.old+' order'+(L.old>1?'s':'')+' before, last '+dd(L.oldLast):'This number is not in the CRM. Choose below where they came from.',L.old?'var(--warn-soft)':'#fbe9e7',L.old?'var(--warn)':'#9b1c12'],
      fail:['Could not check the CRM','Choose below where they came from.','var(--warn-soft)','var(--warn)']}[L.st];
    lookBox.hidden=srcHide||!V;if(V){lookBox.style.background=V[2];lookBox.style.color=V[3];lookBox.replaceChildren(el('b',{text:V[0]}),V[1]?el('span',{style:'font-size:13px',text:V[1]}):'')}
    crmBox.hidden=srcHide||!(L.st==='out'||L.st==='fail'||L.st==='ask')};
  const leadWho=w=>{w=String(w||'');const x=w.toLowerCase().slice(0,5);const s=x&&(staff||[]).find(s=>String(s.name).toLowerCase().slice(0,5)===x);return s?s.name:w==='Unassigned'?'':w};
  const lookUp=()=>{if(srcHide||!extra||!extra.find)return;const p=fullPhone(),n=++lookSeq;clearTimeout(lookUp._t);
    if(srcAuto){src='';srcAuto=false}
    if(!p){look={st:'idle'};lookJob=null;drawSrc();return}
    look={st:'checking'};drawSrc();
    lookJob=new Promise(done=>{lookUp._t=setTimeout(done,200)}).then(()=>n===lookSeq?extra.find(p,o.id||''):null).then(j=>{if(n!==lookSeq||!j)return;
      look=j.lead?{st:'in',lead:j.lead}:{st:'out',old:j.old||0,oldLast:j.oldLast};if(look.st==='out'&&look.old&&!src){src='old';srcAuto=true}drawSrc()},()=>{if(n!==lookSeq)return;look={st:'fail'};drawSrc()})};
  ph.addEventListener('input',()=>lookUp());ccs.addEventListener('change',()=>lookUp());
  const btn=el('button',{class:'btn primary big',type:'button',text:o.id?'Save changes':'Save order'});
  /* '' = no phone; null = wrong length; India → 10 digits, GCC → code + number */
  const fullPhone=()=>{let d=ph.value.replace(/\D/g,'').replace(/^0+/,'');if(!d)return '';const c=CC.find(c=>c[0]===ccs.value);
    if(d.length===c[0].length+c[2]&&d.startsWith(c[0]))d=d.slice(c[0].length);
    if(d.length!==c[2])return null;return c[0]==='91'?d:c[0]+d};
  drawSrc();if(o.phone)setTimeout(lookUp,0);
  btn.onclick=async()=>{
    const items=lines.map(r=>({product:r.pr.value==='__other'?pkey(r.other.value):r.pr.value,qty:Math.max(1,Number(r.qt.value)||1),amount:Number(r.am.value)||0,type:r.type}));
    if(!items.length){toast('Add a product: tap a button under Products.');return}
    if(items.some(i=>!i.product)){toast('Choose the product in every line (or remove the empty one).');return}
    /* ONE order, whatever the types: each product line keeps its own Premium / Affordable */
    const types=[...new Set(items.map(i=>i.type))], mixed=types.length>1;
    const no1=on.value.toUpperCase();
    const e1=noErr(no1,o.orderNo);if(e1){toast(e1);on.focus();return}
    const data={...o,orderNo:no1,dispatched:dp.checked,customer:nm.value.trim(),phone:fullPhone(),district:di.value.trim().toUpperCase(),pincode:pc.value.replace(/\D/g,''),
      product:items.map(i=>i.product).join(' + '),qty:items.reduce((t,i)=>t+i.qty,0),amount:items.reduce((t,i)=>t+i.amount,0),
      items:items.length>1?items:[],type:mixed?'premium':types[0],payment:pay,note:nt.value.trim(),
      discount:items.some(i=>i.type==='premium')?Math.max(0,Math.min(mgrAccess?50:1e9,Number(disc.value)||0)):0,advance:Math.max(0,Number(advI.value)||0)};
    if(!advI.value&&!advMode){toast('Choose the advance received (50%, Full or Other).');return}
    if(!pay){toast('Choose Prepaid or COD.');return}
    if(!data.customer&&!data.phone){toast('Enter the customer name or phone.');return}
    if(data.phone===null){const c=CC.find(c=>c[0]===ccs.value);toast('Phone number needs '+c[2]+' digits for '+c[1].split(' ')[1]+'.');return}
    if(data.pincode&&data.pincode.length!==6){toast('Pincode needs 6 digits.');return}
    /* the order date is picked outside this form: a new order counts as today or yesterday, an old one keeps its own date */
    const crmDate=(extra&&extra.date&&extra.date())||o.date||ymd(new Date());
    const srcStop=m=>{srcErr.textContent='Not saved. '+m;srcErr.hidden=false;crmBox.hidden=false;crmBox.style.borderColor='#b42318';crmBox.scrollIntoView({block:'center'});toast(m)};
    if(!o.id&&crmDate>=CRM_FROM){
      if(look.st==='checking'&&lookJob){btn.disabled=true;btn.textContent='Checking the CRM…';await lookJob;btn.disabled=false;btn.textContent='Save order'}
      if(look.st==='idle'){look={st:'ask'};drawSrc()}
      if(look.st!=='in'){
        if(!src){srcStop('Choose where the customer came from.');return}
        if(src==='other_no'&&srcMore.replace(/\D/g,'').length<10){srcStop('Type the full number they chatted from.');return}
        if(src==='other'&&srcMore.trim().length<3){srcStop('Type where they came from.');return}}}
    data.crm=srcNow()||(o.id?o.crm||'':'');
    btn.disabled=true;btn.textContent='Saving…';
    try{await onSave(data)}
    catch(e){toast('Could not save: '+e.message)}finally{btn.disabled=false;btn.textContent=o.id?'Save changes':'Save order'}
  };
  return el('div',{class:'panel'},el('div',{style:'display:flex;justify-content:space-between;align-items:center;gap:8px'},el('h3',{text:o.id?'Edit order '+(o.orderNo||''):'New order'}),o.id?el('button',{class:'btn',type:'button',text:'🧾 Invoice',onclick:()=>shareInvoice(o)}):''),
    el('div',{class:'f'},'Payment',payBox),
    el('div',{class:'form2'},lpr,lon,lon2,lnm,lph,ldi,lpc),lnt,ldp,crmBox,btn);
}

/* ---------- daily work (media / production) ---------- */
let tasks=[], adminWork=[], adminWorkDate=null;
const CATS=['Sales','Office','Media','Printing','Add-ons','HR','Regular'];
const CAT_NOTE={Sales:' (enters orders)',Printing:' (printing production)','Add-ons':' (bows, socks, boots…)',HR:' (enters daily leads)',Regular:' (all work · attendance only)'};
const roleCat=r=>{const x=String(r||'').trim();if(x.toLowerCase()==='production')return'Printing';return CATS.includes(x)?x:'Office'};
/* role can hold several categories: "Media,Add-ons" */
const catsOf=s=>{const l=String(s.role||'').split(',').map(x=>x.trim()).filter(Boolean).map(roleCat);if(s.sales&&!l.includes('Sales'))l.unshift('Sales');const u=[...new Set(l)];return u.length?u:['Office']};
const roleText=r=>String(r||'').split(',').map(x=>x.trim()).filter(Boolean).join(' + ');
const isRegular=s=>!!s&&catsOf(s).includes('Regular'); /* Regular = does every kind of work; attendance + salary only, no work list */
const catOf=s=>catsOf(s).join(' + ');
const KINDS=[['count','Number (how many)'],['yesno','Done / not done'],['colours','Colour + how many (bows)'],['items','Fixed list + how many (e.g. PHR, PFR…)'],['text','Short note / order numbers']];
const tasksFor=s=>isRegular(s)?[]:tasks.filter(t=>t.active!==false&&(catsOf(s).includes(t.category)||t.category===s.id));
/* options like "PHR:PREMIUM HALF ROMBER" → saved as PHR, shown with the full name */
const optList=t=>(t.options||'').split(',').map(x=>x.trim()).filter(Boolean).map(x=>{const[c,l]=x.split(':').map(y=>y.trim());return{code:c.toUpperCase(),label:l||c}});
const optLabel=(t,c)=>{const o=optList(t).find(x=>x.code===c);return o?o.label:c};
const forLabel=c=>{const s=staff.find(x=>x.id===c);return s?s.name:c};
const COLOURS=['RED','BLUE','NAVY BLUE','PEPSI BLUE','GREEN','GOLD','BROWN','PINK','CARBON','BLACK','WHITE','CREAM','YELLOW','PEACH','LAVENDER','MAROON'];
const colTotal=v=>{try{return Object.values(JSON.parse(v||'{}')).reduce((a,b)=>a+(+b||0),0)}catch(e){return 0}};
const colParse=v=>{try{return JSON.parse(v||'{}')}catch(e){return{}}};
function fmtWork(t,v){if(v==null||v==='')return'';if(t.kind==='yesno')return v==='TRUE'?'✓ Done':'✗ Not done';if(t.kind==='text')return String(v);
  if(t.kind==='colours'||t.kind==='items'){const o=colParse(v);return colTotal(v)+' ('+Object.entries(o).map(([c,q])=>optLabel(t,c).toLowerCase()+' '+q).join(', ')+')'}return String(v)}
/* one form for a day's work; rows = existing Work rows of that staff+date */
function workForm(list,rows,onSave){
  const val=id=>(rows.find(r=>r.taskId===id)||{}).value||'';
  datalist('dl-col',COLOURS);
  const getters=list.map(t=>{const id='w-'+t.id;
    if(t.kind==='yesno'){const sel=el('select',{id},el('option',{value:'',text:'—'}),el('option',{value:'TRUE',text:'Done',selected:val(t.id)==='TRUE'}),el('option',{value:'FALSE',text:'Not done',selected:val(t.id)==='FALSE'}));
      return{node:el('label',{class:'f',for:id},t.name,sel),get:()=>sel.value}}
    if(t.kind==='text'){const inp=el('textarea',{id,rows:'2',placeholder:'Type here…',style:'width:100%;font:inherit;padding:10px;border-radius:10px;border:1px solid var(--line);background:var(--sunk);color:var(--ink)'});inp.value=val(t.id);
      return{wide:true,node:el('label',{class:'f',for:id},t.name,inp),get:()=>inp.value.trim()}}
    if(t.kind==='items'){const opts=optList(t);const cur=colParse(val(t.id));const tot=el('span',{class:'hint'});
      const inps=opts.map(o=>el('input',{type:'number',min:'0',inputmode:'numeric',value:cur[o.code]||'',placeholder:'0','aria-label':o.label}));
      const upd=()=>{tot.textContent='Total: '+inps.reduce((a,i)=>a+(+i.value||0),0)};inps.forEach(i=>i.addEventListener('input',upd));upd();
      return{wide:true,node:el('div',{class:'f'},el('div',{class:'toolbar'},el('b',{text:t.name}),tot),el('div',{class:'itemgrid'},...opts.map((o,k)=>el('label',{class:'f'},el('span',{},o.label,o.label!==o.code?el('span',{class:'c-hrs',text:' ('+o.code+')'}):null),inps[k])))),
        get:()=>{const r={};opts.forEach((o,k)=>{if(+inps[k].value>0)r[o.code]=+inps[k].value});return r}}}
    if(t.kind==='colours'){const box=el('div',{class:'colrows'});const tot=el('span',{class:'hint'});
      const upd=()=>{let n=0;box.querySelectorAll('input[type=number]').forEach(i=>n+=+i.value||0);tot.textContent='Total: '+n};
      const addRow=(c,q)=>{const ci=el('input',{type:'text',list:'dl-col',value:c||'',placeholder:'Colour',autocomplete:'off','aria-label':'Colour',style:'text-transform:uppercase'});
        const qi=el('input',{type:'number',min:'0',inputmode:'numeric',value:q||'',placeholder:'0','aria-label':'How many',oninput:upd});
        const rm=el('button',{class:'btn',type:'button','aria-label':'Remove colour',text:'✕',onclick:()=>{r.remove();upd()}});
        const r=el('div',{class:'colrow'},ci,qi,rm);box.append(r);upd();return ci};
      const ex=Object.entries(colParse(val(t.id)));ex.length?ex.forEach(([c,q])=>addRow(c,q)):addRow();
      return{node:el('div',{class:'f'},el('div',{class:'toolbar'},el('b',{text:t.name}),tot),box,el('button',{class:'btn',type:'button',text:'+ Add colour',onclick:()=>addRow().focus()})),
        wide:true,get:()=>{const o={};box.querySelectorAll('.colrow').forEach(r=>{const[c,q]=r.querySelectorAll('input');const k=c.value.trim().toUpperCase();if(k&&+q.value>0)o[k]=(o[k]||0)+(+q.value)});return o}}}
    const inp=el('input',{id,type:'number',min:'0',inputmode:'numeric',value:val(t.id),placeholder:'0'});
    return{node:el('label',{class:'f',for:id},t.name,inp),get:()=>inp.value}});
  const btn=el('button',{class:'btn primary big',type:'button',text:'Save work',style:'width:100%;margin-top:12px'});
  btn.onclick=async()=>{btn.disabled=true;btn.textContent='Saving…';
    try{await onSave(list.map((t,i)=>({taskId:t.id,value:getters[i].get()})))}catch(e){toast('Could not save: '+e.message)}
    btn.disabled=false;btn.textContent='Save work'};
  /* keep the sheet's order; small fields sit two per row, big ones take a full row */
  const out=[];let run=[];const flush=()=>{if(run.length){out.push(el('div',{class:'form2'},...run));run=[]}};
  getters.forEach(g=>{if(g.wide){flush();out.push(g.node)}else run.push(g.node)});flush();
  return el('div',{},...out,btn);
}
function myWorkView(d){
  const td=d.today;const days=[0,1,2,3].map(i=>{const x=new Date(td+'T12:00:00');x.setDate(x.getDate()-i);return ymd(x)});
  if(!workDate||!days.includes(workDate))workDate=td;
  const sel=el('select',{id:'wdate','aria-label':'Day',onchange:e=>{workDate=e.target.value;ordersHome()}},...days.map((ds,i)=>el('option',{value:ds,selected:ds===workDate,text:(i===0?'Today':i===1?'Yesterday':'')+' '+ds.slice(8)+'/'+ds.slice(5,7)})));
  const rows=myWork.filter(w=>w.date===workDate);
  const form=el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:'Today\'s work · '+d.category}),sel),
    prnWorkNote(rows),
    workForm(myTasks.filter(t=>t.id!==PRN_TASK),rows,async items=>{const j=await call('saveMyWork',{staffId:me.id,pin:me.pin,date:workDate,items});toast('Work saved');if(workDate.slice(0,7)===d.month)myWork=j.work;ordersHome()}));
  const dates=[...new Set(myWork.map(w=>w.date))].sort().reverse();
  const hist=el('div',{class:'panel'},el('h3',{text:'This month'}),dates.length?el('div',{class:'scroll'},el('table',{},
    el('thead',{},el('tr',{},el('th',{text:'Date'}),...myTasks.map(t=>el('th',{text:t.name})))),
    el('tbody',{},...dates.map(ds=>el('tr',{},el('th',{class:'mono',text:ds.slice(8)+'/'+ds.slice(5,7)}),...myTasks.map(t=>{const w=myWork.find(x=>x.date===ds&&x.taskId===t.id);return el('td',{text:w?fmtWork(t,w.value):''})})))),
    el('tfoot',{},el('tr',{},el('th',{text:'Total'}),...myTasks.map(t=>el('td',{class:'mono',text:workTotal(t,myWork.filter(w=>w.taskId===t.id))})))))):el('div',{class:'empty',text:'No work saved this month yet.'}));
  return[form,hist];
}
/* HR: type how many new leads each sales person got. Same rows as the admin Leads tab; orders come in by themselves. */
function hrLeadsView(d){
  const H=d.hr,td=d.today,lo=new Date(td+'T12:00:00');lo.setDate(lo.getDate()-45);
  const mFirst=d.month+'-01',mLast=ymd(new Date(+d.month.slice(0,4),+d.month.slice(5,7),0));
  const min=[ymd(lo),mFirst].sort()[1],max=[td,mLast].sort()[0];
  if(min>max)return[el('div',{class:'empty',text:'Leads can be entered only for the last 45 days. Pick this month above.'})];
  if(!hrDate||hrDate<min||hrDate>max)hrDate=max;
  const leadOf=(ds,id)=>{const r=H.leads.find(x=>x.date===ds&&x.staffId===id);return r?r.leads:''};
  const ordOf=(ds,id)=>H.orders[ds+'__'+id]||0;
  const dInp=el('input',{id:'hrdate',type:'date',value:hrDate,min,max,onchange:e=>{if(e.target.value){hrDate=e.target.value;ordersHome()}}});
  const rows=H.staff.map(s=>({s,inp:el('input',{type:'number',min:'0',inputmode:'numeric',placeholder:'0',value:String(leadOf(hrDate,s.id)),style:'width:100%','aria-label':'Leads for '+s.name})}));
  const btn=el('button',{class:'btn primary',type:'button',text:'Save leads'});
  btn.onclick=async()=>{const out=rows.filter(r=>r.inp.value!=='').map(r=>({staffId:r.s.id,leads:Number(r.inp.value)||0}));
    if(!out.length){toast('Type the lead numbers first.');return}
    btn.disabled=true;btn.textContent='Saving…';
    try{await call('hrSaveLeads',{staffId:me.id,pin:me.pin,date:hrDate,rows:out});toast('Leads saved for '+dm(hrDate));ordersHome()}
    catch(e){toast('Could not save: '+e.message);btn.disabled=false;btn.textContent='Save leads'}};
  const form=el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:'Daily leads'}),dInp),
    el('p',{class:'hint',text:'Count the new leads given to each sales person in Leadvyne for this day and type them here. Orders come in by themselves from the orders staff enter.'}),
    el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...['Name','Leads','Orders (auto)'].map(t=>el('th',{text:t})))),
      el('tbody',{},...rows.map(r=>el('tr',{},el('th',{text:r.s.name}),el('td',{},r.inp),el('td',{class:'mono',text:String(ordOf(hrDate,r.s.id))})))))),
    el('div',{class:'row'},btn));
  const pct=(o,l)=>l?Math.round(o/l*100)+'%':'—';
  const tot=H.staff.map(s=>{const L=H.leads.filter(x=>x.staffId===s.id).reduce((a,x)=>a+x.leads,0);const O=Object.keys(H.orders).filter(k=>k.endsWith('__'+s.id)).reduce((a,k)=>a+H.orders[k],0);return{s,L,O}});
  const all=tot.reduce((a,t)=>({L:a.L+t.L,O:a.O+t.O}),{L:0,O:0});
  const sum=el('div',{class:'panel'},el('h3',{text:'This month'}),
    el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...['Name','Leads','Orders','Conversion'].map(t=>el('th',{text:t})))),
      el('tbody',{},...tot.map(t=>el('tr',{},el('th',{text:t.s.name}),el('td',{class:'mono',text:String(t.L)}),el('td',{class:'mono',text:String(t.O)}),el('td',{class:'mono',text:pct(t.O,t.L)})))),
      el('tfoot',{},el('tr',{},el('th',{text:'Total'}),el('td',{class:'mono',text:String(all.L)}),el('td',{class:'mono',text:String(all.O)}),el('td',{class:'mono',text:pct(all.O,all.L)}))))));
  const days=[...new Set(H.leads.map(x=>x.date))].sort().reverse();
  const missing=[];for(let x=new Date(min+'T12:00:00');ymd(x)<=max;x.setDate(x.getDate()+1)){const ds=ymd(x);if(x.getDay()!==0&&!days.includes(ds))missing.push(ds)}
  const miss=missing.length?el('div',{class:'banner'},'Leads not entered: '+missing.slice(-10).map(dm).join(', ')+(missing.length>10?' and '+(missing.length-10)+' more':'')):null;
  return[miss,form,sum].filter(Boolean);
}
function workTotal(t,list){if(!list.length)return'';if(t.kind==='yesno')return list.filter(w=>w.value==='TRUE').length+' days';if(t.kind==='text')return list.length+' days';if(t.kind==='colours'||t.kind==='items')return String(list.reduce((a,w)=>a+colTotal(w.value),0));return String(list.reduce((a,w)=>a+(+w.value||0),0))}
function viewWork(){
  const m=adminMonth;if(!adminWorkDate||adminWorkDate.slice(0,7)!==m)adminWorkDate=m===todayStr.slice(0,7)?todayStr:m+'-01';
  const people=[...staff].sort(byOrder).filter(s=>tasksFor(s).length&&(s.active!==false||adminWork.some(w=>w.staffId===s.id)));
  const dI=el('input',{id:'wdate-a',type:'date',value:adminWorkDate,min:m+'-01',max:ymd(monthDates(m).slice(-1)[0]),onchange:e=>{adminWorkDate=e.target.value;renderAdmin()}});
  const day=el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:'Work on this day'}),dI),
    people.length?el('div',{},...people.map(s=>{const list=tasksFor(s);const rows=adminWork.filter(w=>w.staffId===s.id&&w.date===adminWorkDate);
      return el('div',{class:'staffrow'},el('div',{},el('div',{style:'font-weight:600',text:s.name+' · '+catOf(s)}),
        el('div',{class:'meta',text:rows.length?list.filter(t=>rows.some(r=>r.taskId===t.id)).map(t=>t.name.toLowerCase()+': '+fmtWork(t,rows.find(r=>r.taskId===t.id).value)).join(' · '):'Nothing saved'})),
        el('button',{class:'btn',type:'button',text:'Edit',onclick:()=>{const old=adminWorkDate;const wd=el('input',{id:'w-move',type:'date',value:old,max:todayStr});
          openOv(el('h2',{text:s.name}),el('label',{class:'f',for:'w-move'},'Date (change it to move this work to another day)',wd),workForm(list,rows,async items=>{const nd=wd.value||old;
            let j=await call('saveWork',{adminPin,staffId:s.id,date:nd,items});
            if(nd!==old){j=await call('saveWork',{adminPin,staffId:s.id,date:old,items:rows.map(r=>({taskId:r.taskId,value:''}))});adminWorkDate=nd;closeOv();toast('Moved to '+dm(nd));if(nd.slice(0,7)!==old.slice(0,7)){loadMonth(nd.slice(0,7));return}reload();return}
            adminWork=j.work;closeOv();toast('Saved');renderAdmin()}),el('div',{class:'row'},el('button',{class:'btn',type:'button',text:'Close',onclick:closeOv})));$('#sheet').style.maxWidth='560px'}}))})):
      el('div',{class:'empty',text:'No work list for any staff yet. Add work below.'}));
  const totals=people.map(s=>{const list=tasksFor(s);const mine=adminWork.filter(w=>w.staffId===s.id);
    return el('div',{class:'panel'},el('h3',{text:s.name+' · '+MON[+m.slice(5)-1]+' total · '+new Set(mine.map(w=>w.date)).size+' days filled'}),
      el('div',{class:'scroll'},el('table',{},el('tbody',{},...list.filter(t=>t.kind!=='text').map(t=>el('tr',{},el('th',{text:t.name}),el('td',{class:'mono',text:workTotal(t,mine.filter(w=>w.taskId===t.id))||'—'})))))))});
  const colTasks=tasks.filter(t=>t.kind==='colours'||t.kind==='items');
  const colPanels=colTasks.map(t=>{const g={};adminWork.filter(w=>w.taskId===t.id).forEach(w=>Object.entries(colParse(w.value)).forEach(([c,q])=>g[c]=(g[c]||0)+(+q||0)));const rowsC=Object.entries(g).sort((a,b)=>b[1]-a[1]);if(!rowsC.length)return null;
    return el('div',{class:'panel'},el('h3',{text:t.name+(t.kind==='colours'?' by colour · ':' · ')+MON[+m.slice(5)-1]}),el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},el('th',{text:t.kind==='colours'?'Colour':'Item'}),el('th',{text:'Total'}))),
      el('tbody',{},...rowsC.map(([c,q])=>el('tr',{},el('th',{text:optLabel(t,c)}),el('td',{class:'mono',text:String(q)})))),el('tfoot',{},el('tr',{},el('th',{text:'Total'}),el('td',{class:'mono',text:String(rowsC.reduce((a,r)=>a+r[1],0))}))))))}).filter(Boolean);
  const groups=[...new Set(tasks.map(t=>t.category))];
  const manage=el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:'Work list (who fills what)'}),el('button',{class:'btn',type:'button',text:'+ Add work',onclick:()=>editTask({category:'Printing',kind:'count'})})),
    el('p',{class:'hint',text:'A work item can be for a whole category (everyone in Media sees it) or for one person (only Jaseera sees it).'}),
    ...groups.map(c=>{const list=tasks.filter(t=>t.category===c);return el('div',{},el('div',{class:'hint',style:'margin-top:10px;font-weight:600',text:'For '+forLabel(c)}),...list.map(t=>el('div',{class:'staffrow'},el('div',{},el('div',{style:'font-weight:600',text:t.name+(t.active===false?' (hidden)':'')}),el('div',{class:'meta',text:(KINDS.find(k=>k[0]===t.kind)||KINDS[0])[1]+(t.options?' · '+t.options:'')})),el('button',{class:'btn',type:'button',text:'Edit',onclick:()=>editTask(t)}))))}));
  return[day,...colPanels,...totals,manage];
}
function editTask(t){
  const nm=el('input',{id:'t-nm',type:'text',value:t.name||'',placeholder:'e.g. VIDEO EDITING',style:'text-transform:uppercase'});
  const ct=el('select',{id:'t-ct'},el('optgroup',{label:'Everyone in a category'},...CATS.filter(c=>c!=='Sales'&&c!=='Regular').map(c=>el('option',{value:c,text:c,selected:t.category===c}))),
    el('optgroup',{label:'Only one person'},...[...staff].sort(byOrder).filter(x=>!x.sales&&!isRegular(x)).map(x=>el('option',{value:x.id,text:x.name,selected:t.category===x.id}))));
  const op=el('input',{id:'t-op',type:'text',value:t.options||'',placeholder:'e.g. PHR, PFR, PPR'});
  const kd=el('select',{id:'t-kd'},...KINDS.map(([v,x])=>el('option',{value:v,text:x,selected:t.kind===v})));
  const od=el('input',{id:'t-od',type:'number',value:t.order&&t.order!==999?t.order:'',placeholder:'1, 2, 3…'});
  const ac=el('select',{id:'t-ac'},el('option',{value:'1',text:'Shown to staff',selected:t.active!==false}),el('option',{value:'0',text:'Hidden',selected:t.active===false}));
  const save=async()=>{if(!nm.value.trim()){toast('Enter the work name.');return}
    try{const j=await call('saveTask',{adminPin,task:{id:t.id,name:nm.value,category:ct.value,kind:kd.value,options:op.value,order:od.value,active:ac.value==='1'}});tasks=j.tasks;closeOv();toast('Saved');renderAdmin()}catch(e){toast('Could not save: '+e.message)}};
  const del=t.id?el('button',{class:'btn danger',type:'button',text:'Delete',onclick:async()=>{if(del.dataset.sure!=='1'){del.dataset.sure='1';del.textContent='Tap again to delete';return}
    try{const j=await call('deleteTask',{adminPin,id:t.id});tasks=j.tasks;closeOv();toast('Deleted');renderAdmin()}catch(e){toast('Could not delete.')}}}):null;
  openOv(el('h2',{text:t.id?'Edit work':'Add work'}),el('label',{class:'f',for:'t-nm'},'Work name',nm),el('label',{class:'f',for:'t-ct'},'For',ct),el('label',{class:'f',for:'t-kd'},'How it is filled',kd),el('label',{class:'f',for:'t-op'},'List (only for "Fixed list"), separated by commas. Short form + full name: PHR:PREMIUM HALF ROMBER',op),
    el('label',{class:'f',for:'t-od'},'Order in the list',od),el('label',{class:'f',for:'t-ac'},'Show',ac),
    el('div',{class:'row'},el('button',{class:'btn primary',type:'button',text:'Save',onclick:save}),del,el('button',{class:'btn',type:'button',text:'Cancel',onclick:closeOv})));
}

/* ---------- admin: reports (dashboard) — any period: production work, sales, products, attendance; PDF + Excel ---------- */
let rp={preset:'today',from:'',to:''}, rpCache={}, rpLoading=false;
const addDays=(ds,n)=>{const d=new Date(ds+'T12:00:00');d.setDate(d.getDate()+n);return ymd(d)};
const dm=ds=>ds.slice(8)+'/'+ds.slice(5,7);
function rpRange(st){st=st||rp;const td=todayStr;
  if(st.preset==='today')return[td,td];
  if(st.preset==='yesterday'){const y=addDays(td,-1);return[y,y]}
  if(st.preset==='week')return[addDays(td,-6),td];
  if(st.preset==='w8')return[addDays(td,-55),td];
  if(st.preset==='month')return[td.slice(0,7)+'-01',td];
  if(st.preset==='lastmonth'){const d=new Date(td.slice(0,7)+'-01T12:00:00');d.setMonth(d.getMonth()-1);const m=ymOf(d);return[m+'-01',ymd(monthDates(m).slice(-1)[0])]}
  if(st.preset==='year')return[td.slice(0,4)+'-01-01',td];
  if(st.preset==='lastyear'){const y=+td.slice(0,4)-1;return[y+'-01-01',y+'-12-31']}
  let f=st.from||td,t=st.to||td;if(f>t)[f,t]=[t,f];return[f,t]}
const rpLabel=(f,t)=>f===t?dm(f)+'/'+f.slice(0,4):dm(f)+'/'+f.slice(0,4)+' to '+dm(t)+'/'+t.slice(0,4);
function rangeDays(f,t){const out=[];for(let d=f;d<=t;d=addDays(d,1))out.push(d);return out}
function rpMonths(f,t){const out=[];let m=f.slice(0,7);while(m<=t.slice(0,7)&&out.length<14){out.push(m);const d=new Date(m+'-01T12:00:00');d.setMonth(d.getMonth()+1);m=ymOf(d)}return out}
async function rpLoad(months){rpLoading=true;
  try{await Promise.all(months.filter(m=>!rpCache[m]).map(async m=>{rpCache[m]=await call('month',{adminPin,month:m})}))}
  catch(e){toast('Could not load: '+e.message)}
  rpLoading=false;renderAdmin()}
function rpData(st){
  const[f,t]=rpRange(st);const months=rpMonths(f,t);
  if(months.length>12)return{f,t,tooLong:true};
  const miss=months.filter(m=>!rpCache[m]);if(miss.length){if(!rpLoading)rpLoad(miss);return{f,t,loading:true}}
  const inR=x=>x.date>=f&&x.date<=t, pick=k=>months.flatMap(m=>rpCache[m][k]||[]).filter(inR);
  return{f,t,days:rangeDays(f,t),work:pick('work'),orders:pick('orders'),att:pick('att'),sales:pick('sales')};
}
function rpBuild(D){
  const all=[...staff].sort(byOrder), amt=o=>+o.amount||0, isPrem=o=>o.type!=='affordable';
  const sum={orders:D.orders.length,amount:D.orders.reduce((a,o)=>a+amt(o),0),premium:D.orders.filter(isPrem).length,affordable:D.orders.filter(o=>!isPrem(o)).length,
    leads:D.sales.reduce((a,r)=>a+(+r.leads||0),0),noAmt:D.orders.filter(o=>!amt(o)).length};
  const sales=all.filter(s=>s.sales||D.orders.some(o=>o.staffId===s.id)).map(s=>{const os=D.orders.filter(o=>o.staffId===s.id);
    const pp={};orderLines(os).forEach(o=>{const c=prodCode(o)||'NOT WRITTEN';const r=pp[c]=pp[c]||{c,q:0,amt:0};r.q+=(+o.qty||1);r.amt+=amt(o)});
    return{s,os:os.slice().sort((a,b)=>(a.date+(a.createdAt||'')).localeCompare(b.date+(b.createdAt||''))),prods:Object.values(pp).sort((a,b)=>b.q-a.q),n:os.length,p:os.filter(isPrem).length,a:os.filter(o=>!isPrem(o)).length,amt:os.reduce((x,o)=>x+amt(o),0),leads:D.sales.filter(r=>r.staffId===s.id).reduce((a,r)=>a+(+r.leads||0),0)}})
    .filter(r=>r.n||r.leads||r.s.active!==false);
  /* days a person came (IN or WFH) but saved no work — so you can see who skipped filling */
  const workDays=D.days.filter(ds=>ds<todayStr&&new Date(ds+'T12:00:00').getDay()!==0);
  const work=all.filter(s=>tasksFor(s).length||D.work.some(w=>w.staffId===s.id)).map(s=>{
    const mine=D.work.filter(w=>w.staffId===s.id&&w.value!=='');const own=tasksFor(s);
    const list=own.concat(tasks.filter(t=>!own.includes(t)&&mine.some(w=>w.taskId===t.id)));
    const dates=[...new Set(mine.map(w=>w.date))].sort();
    const totals=list.map(t=>{const ws=mine.filter(w=>w.taskId===t.id);let parts=null,notes=null;
      if(t.kind==='colours'||t.kind==='items'){const g={};ws.forEach(w=>Object.entries(colParse(w.value)).forEach(([c,q])=>g[c]=(g[c]||0)+(+q||0)));parts=Object.entries(g).sort((a,b)=>b[1]-a[1]).map(([c,q])=>[optLabel(t,c),q])}
      if(t.kind==='text')notes=ws.filter(w=>w.value).sort((a,b)=>a.date.localeCompare(b.date)).map(w=>[w.date,w.value]);
      return{t,total:t.kind==='text'?(notes.length?(D.days.length>1?notes.length+' day'+(notes.length>1?'s':''):'✓'):''):workTotal(t,ws),parts,notes}});
    const missing=workDays.filter(ds=>{const a=D.att.find(r=>r.staffId===s.id&&r.date===ds);return a&&(a.in||a.status==='wfh')&&a.status!=='leave'&&!dates.includes(ds)});
    return{s,list,dates,mine,totals,missing}}).filter(r=>r.s.active!==false||r.mine.length);
  const pg={};orderLines(D.orders).forEach(o=>{const c=prodCode(o);if(!c)return;const r=pg[c]=pg[c]||{c,p:0,a:0,q:0,amt:0};const q=+o.qty||1;isPrem(o)?r.p+=q:r.a+=q;r.q+=q;r.amt+=amt(o)});
  const products=Object.values(pg).sort((a,b)=>b.q-a.q);
  const att=all.filter(s=>s.active!==false||D.att.some(r=>r.staffId===s.id)).map(s=>{const l=D.att.filter(r=>r.staffId===s.id);
    return{s,present:l.filter(r=>r.in&&r.status!=='leave'&&r.status!=='wfh').length,wfh:l.filter(r=>r.status==='wfh').length,leave:l.filter(r=>r.status==='leave').length,
      late:l.filter(r=>r.lateReason).length,early:l.filter(r=>r.earlyReason).length,ot:l.reduce((t,r)=>t+otMin(r),0),noOut:l.filter(r=>r.in&&!r.out&&r.date<todayStr).length}});
  return{...D,sum,sales,work,products,att};
}
const workDetail=x=>x.parts?x.parts.map(([c,q])=>c.toLowerCase()+' '+q).join(', '):x.notes?x.notes.map(([d,v])=>dm(d)+': '+v).join(' · '):'';
function viewReports(){
  const D=rpData();
  const presets=[['today','Today'],['yesterday','Yesterday'],['week','Last 7 days'],['month','This month'],['lastmonth','Last month'],['custom','Pick dates']];
  const ps=el('select',{id:'rp-p','aria-label':'Period',onchange:e=>{rp.preset=e.target.value;if(rp.preset==='custom'&&!rp.from){rp.from=D.f;rp.to=D.t}renderAdmin()}},...presets.map(([v,t])=>el('option',{value:v,text:t,selected:rp.preset===v})));
  const ready=!D.loading&&!D.tooLong, R=ready?rpBuild(D):null;
  const head=el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:'Report · '+rpLabel(D.f,D.t)}),el('div',{class:'row'},ps,
      el('button',{class:'btn',type:'button',text:'Reload',onclick:()=>{rpMonths(D.f,D.t).forEach(m=>delete rpCache[m]);renderAdmin()}}))),
    rp.preset==='custom'?el('div',{class:'form2'},
      el('label',{class:'f',for:'rp-f'},'From',el('input',{id:'rp-f',type:'date',value:rp.from,max:todayStr,onchange:e=>{rp.from=e.target.value;renderAdmin()}})),
      el('label',{class:'f',for:'rp-t'},'To',el('input',{id:'rp-t',type:'date',value:rp.to,max:todayStr,onchange:e=>{rp.to=e.target.value;renderAdmin()}}))):null,
    el('div',{class:'row'},el('button',{class:'btn primary',type:'button',text:'Download PDF',disabled:!ready,onclick:()=>rpPdf(R)}),
      el('button',{class:'btn',type:'button',text:'Download Excel',disabled:!ready,onclick:()=>rpXlsx(R)})));
  if(D.tooLong)return[head,el('div',{class:'empty',text:'Pick up to 12 months at a time.'})];
  if(!ready)return[head,el('div',{class:'empty',text:'Loading the report…'})];
  const stat=(v,l)=>el('div',{},el('b',{class:'mono',text:String(v)}),el('span',{text:l}));
  const summary=el('div',{class:'panel'},el('h3',{text:'Summary'}),el('div',{class:'stats'},stat(R.sum.orders,'Orders'),stat(rs(R.sum.amount),'Sales'),stat(R.sum.premium,'Premium'),stat(R.sum.affordable,'Affordable'),can('sales')?stat(R.sum.leads,'Leads'):null),
    R.sum.noAmt?el('p',{class:'hint',text:R.sum.noAmt+' orders have no amount written, so sales ₹ is lower than real.'}):null);
  const tbl=(cols,rows,foot)=>el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...cols.map(c=>el('th',{text:c})))),
    el('tbody',{},...rows.map(r=>el('tr',{},...r.map((c,i)=>i?el('td',{class:typeof c==='number'?'mono':'',text:String(c)}):el('th',{text:String(c)}))))),
    foot?el('tfoot',{},el('tr',{},...foot.map((c,i)=>i?el('td',{class:'mono',text:String(c)}):el('th',{text:String(c)})))):null));
  const amt0=o=>+o.amount||0;
  const multi=R.days.length>1;
  const workPanels=R.work.map(w=>{const shown=w.totals.filter(x=>x.total);
    const dayCols=w.list.filter(t=>t.kind!=='text');
    return el('div',{class:'panel'},el('h3',{text:w.s.name+' · '+catOf(w.s)}),
      el('p',{class:'hint',text:w.dates.length?(multi?'Work saved on '+w.dates.length+' day'+(w.dates.length>1?'s':''):'Work saved'):'No work saved in this period.'}),
      shown.length?tbl(['Work',multi?'Total':'Done','Details'],shown.map(x=>[x.t.name,x.total,workDetail(x)])):null,
      multi&&w.dates.length&&dayCols.length?el('details',{},el('summary',{text:'Day by day'}),tbl(['Date',...dayCols.map(t=>t.name)],
        w.dates.map(ds=>[dm(ds)+' '+DAYS[new Date(ds+'T12:00:00').getDay()].slice(0,3),...dayCols.map(t=>{const x=w.mine.find(m=>m.date===ds&&m.taskId===t.id);return x?fmtWork(t,x.value):''})]))):null,
      w.missing.length?el('p',{class:'hint',style:'color:var(--accent)',text:'Came but did not fill work on: '+w.missing.map(dm).join(', ')}):null)});
  const salesP=el('div',{class:'panel'},el('h3',{text:'Sales staff'}),R.sales.length?tbl(xL(['Name','Leads','Premium','Affordable','Orders','Sales'],1),
    R.sales.map(r=>xL([r.s.name,r.leads,r.p,r.a,r.n,rs(r.amt)],1)),xL(['Total',R.sum.leads,R.sum.premium,R.sum.affordable,R.sum.orders,rs(R.sum.amount)],1)):el('div',{class:'empty',text:'No sales staff.'}),
    ...R.sales.filter(r=>r.n).map(r=>el('details',{},el('summary',{text:r.s.name+' · '+r.n+' orders · '+rs(r.amt)}),
      el('p',{class:'hint',text:'Products: '+r.prods.map(x=>(CODE_NAMES[x.c]||x.c).toLowerCase()+' '+x.q).join(', ')}),
      tbl(['Date','No.','Customer','Phone','District','Product','Type','Amount'],r.os.map(o=>[dm(o.date),o.orderNo||'',o.customer||'—',o.phone||'',o.district||'',o.product||'—',typeTxt(o),amt0(o)?rs(amt0(o)):'—'])))));
  const prodP=el('div',{class:'panel'},el('h3',{text:'Products sold'}),R.products.length?tbl(['Product','Premium','Affordable','Total','Sales'],
    R.products.map(r=>[CODE_NAMES[r.c]||r.c,r.p,r.a,r.q,r.amt?rs(r.amt):'—'])):el('div',{class:'empty',text:'No orders with a product in this period.'}));
  const attP=el('div',{class:'panel'},el('h3',{text:'Attendance'}),tbl(['Name','Came','WFH','Leave','Late','Left early','No OUT','Overtime'],R.att.map(r=>[r.s.name,r.present,r.wfh,r.leave,r.late,r.early,r.noOut,r.ot?fmtMin(r.ot):'—'])));
  return[head,summary,el('h2',{class:'sect',text:'Production & work'}),...workPanels,salesP,prodP,attP];
}
const pdfTxt=v=>String(v==null?'':v).replace(/₹/g,'Rs. ').replace(/[✓✗]/g,'').replace(/[–—]/g,'-').replace(/[^\x20-\x7E\xA0-\xFF\n]/g,'').trim();
function rpPdf(R){
  const J=window.jspdf&&window.jspdf.jsPDF;if(!J){toast('PDF tool did not load. Check the internet and reload.');return}
  const doc=new J({unit:'pt',format:'a4'});const W=doc.internal.pageSize.getWidth(),H=doc.internal.pageSize.getHeight(),M=32,TW=W-2*M;let y=0;
  const header=()=>{doc.setFillColor(81,31,82);doc.rect(0,0,W,62,'F');doc.setTextColor(255);doc.setFont('helvetica','bold');doc.setFontSize(15);doc.text('COUPLO DESIGN STUDIO',M,29);
    doc.setFont('helvetica','normal');doc.setFontSize(9.5);doc.text('Work & sales report  |  '+rpLabel(R.f,R.t),M,46);doc.setTextColor(30);y=86};
  const newPage=()=>{doc.addPage();header()};
  const title=t=>{if(y>100)y+=8;if(y+46>H-40)newPage();doc.setFont('helvetica','bold');doc.setFontSize(12);doc.setTextColor(81,31,82);doc.text(pdfTxt(t),M,y);doc.setTextColor(30);y+=14};
  const note=(t,red)=>{doc.setFont('helvetica','normal');doc.setFontSize(8.5);const ls=doc.splitTextToSize(pdfTxt(t),TW);if(y+ls.length*11>H-40)newPage();
    if(red)doc.setTextColor(170,30,60);doc.text(ls,M,y+4);doc.setTextColor(30);y+=ls.length*11+6};
  const table=(cols,rows,widths,foot)=>{const ws=widths||cols.map(()=>1/cols.length);const xs=[];let x=M;ws.forEach(w=>{xs.push(x);x+=w*TW});
    const row=(cells,bold,fill)=>{doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(8.5);
      const lines=cells.map((c,i)=>doc.splitTextToSize(pdfTxt(c),ws[i]*TW-8));const h=Math.max(1,...lines.map(l=>l.length))*10.5+7;
      if(y+h>H-40){newPage();if(!bold)row(cols,true,[243,235,243]);doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(8.5)}
      if(fill){doc.setFillColor(...fill);doc.rect(M,y,TW,h,'F')}
      lines.forEach((l,i)=>doc.text(l,xs[i]+4,y+11.5));doc.setDrawColor(222);doc.line(M,y+h,M+TW,y+h);y+=h};
    if(y+40>H-40)newPage();row(cols,true,[243,235,243]);rows.forEach(r=>row(r,false));if(foot)row(foot,true,[248,244,248]);y+=14};
  header();
  title('Summary');table(xL(['Orders','Premium','Affordable','Sales','Leads'],4),[xL([R.sum.orders,R.sum.premium,R.sum.affordable,rsPlain(R.sum.amount),R.sum.leads],4)]);
  if(R.sum.noAmt)note(R.sum.noAmt+' orders have no amount written, so sales is lower than real.');
  const multi=R.days.length>1;
  title('Production & work');y+=2;
  R.work.forEach(w=>{title(w.s.name+'  |  '+catOf(w.s)+(multi?'  |  work saved on '+w.dates.length+' day(s)':''));
    const shown=w.totals.filter(x=>x.total);
    if(!shown.length)note('No work saved in this period.');
    else table(['Work',multi?'Total':'Done','Details'],shown.map(x=>[x.t.name,x.total,workDetail(x)]),[.3,.14,.56]);
    const dayCols=w.list.filter(t=>t.kind!=='text');
    if(multi&&w.dates.length&&dayCols.length){const n=dayCols.length;table(['Date',...dayCols.map(t=>t.name)],w.dates.map(ds=>[dm(ds),...dayCols.map(t=>{const x=w.mine.find(m=>m.date===ds&&m.taskId===t.id);return x?(t.kind==='yesno'?(x.value==='TRUE'?'Done':'Not done'):(t.kind==='colours'||t.kind==='items')?colTotal(x.value):x.value):''})]),[.1,...dayCols.map(()=>.9/n)])}
    if(w.missing.length)note('Came but did not fill work on: '+w.missing.map(dm).join(', '),true)});
  title('Sales staff');table(xL(['Name','Leads','Premium','Affordable','Orders','Sales'],1),R.sales.map(r=>xL([r.s.name,r.leads,r.p,r.a,r.n,rsPlain(r.amt)],1)),can('sales')?[.26,.12,.14,.16,.12,.2]:[.3,.16,.18,.14,.22],xL(['Total',R.sum.leads,R.sum.premium,R.sum.affordable,R.sum.orders,rsPlain(R.sum.amount)],1));
  R.sales.filter(r=>r.n).forEach(r=>{title(r.s.name+'  |  '+r.n+' orders  |  '+rsPlain(r.amt));
    table(['Product','Pieces','Sales'],r.prods.map(x=>[CODE_NAMES[x.c]||x.c,x.q,x.amt?rsPlain(x.amt):'-']),[.5,.2,.3]);
    table(['Date','No.','Customer','District','Product','Type','Amount'],r.os.map(o=>[dm(o.date),o.orderNo||'',o.customer||'-',o.district||'',o.product||'-',typeTxt(o),+o.amount?rsPlain(+o.amount):'-']),[.09,.11,.2,.17,.2,.11,.12])});
  if(R.products.length){title('Products sold');table(['Product','Premium','Affordable','Total','Sales'],R.products.map(r=>[CODE_NAMES[r.c]||r.c,r.p,r.a,r.q,r.amt?rsPlain(r.amt):'-']),[.36,.14,.16,.14,.2])}
  title('Attendance');table(['Name','Came','WFH','Leave','Late','Left early','No OUT','Overtime'],R.att.map(r=>[r.s.name,r.present,r.wfh,r.leave,r.late,r.early,r.noOut,r.ot?fmtMin(r.ot):'-']),[.24,.1,.1,.1,.1,.12,.1,.14]);
  const pages=doc.getNumberOfPages();for(let i=1;i<=pages;i++){doc.setPage(i);doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(140);doc.text('Page '+i+' of '+pages,W-M,H-18,{align:'right'})}
  saveFile('COUPLO_REPORT_'+R.f+(R.f===R.t?'':'_to_'+R.t)+'.pdf',doc.output('arraybuffer'),'application/pdf');
}
function rpXlsx(R){
  if(typeof XLSX==='undefined'){toast('Excel tool did not load. Check the internet and reload.');return}
  const wb=XLSX.utils.book_new(),add=(name,rows,w)=>{const ws=XLSX.utils.aoa_to_sheet(rows);ws['!cols']=(w||rows[1]||rows[0]).map((_,i)=>({wch:i?14:22}));XLSX.utils.book_append_sheet(wb,ws,name)};
  add('SUMMARY',[['COUPLO REPORT '+rpLabel(R.f,R.t)],xL(['ORDERS','PREMIUM','AFFORDABLE','SALES','LEADS'],4),xL([R.sum.orders,R.sum.premium,R.sum.affordable,R.sum.amount,R.sum.leads],4)]);
  const wt=[['STAFF','CATEGORY','WORK','TOTAL','DETAILS']];R.work.forEach(w=>w.totals.filter(x=>x.total).forEach(x=>wt.push([w.s.name,catOf(w.s),x.t.name,x.total,workDetail(x)])));add('WORK TOTALS',wt);
  const wd=[['DATE','STAFF','WORK','VALUE']];R.work.forEach(w=>w.mine.slice().sort((a,b)=>a.date.localeCompare(b.date)).forEach(m=>{const t=w.list.find(x=>x.id===m.taskId)||{name:m.taskId,kind:'count'};wd.push([m.date,w.s.name,t.name,pdfTxt(fmtWork(t,m.value))])}));add('WORK DAY BY DAY',wd);
  add('SALES',[xL(['NAME','LEADS','PREMIUM','AFFORDABLE','ORDERS','SALES'],1),...R.sales.map(r=>xL([r.s.name,r.leads,r.p,r.a,r.n,r.amt],1))]);
  add('ORDERS BY STAFF',[['STAFF','DATE','ORDER NO','CUSTOMER','PHONE','DISTRICT','PINCODE','PRODUCT','TYPE','QTY','AMOUNT','DISPATCHED'],...R.sales.flatMap(r=>r.os.map(o=>[r.s.name,o.date,o.orderNo||'',o.customer||'',o.phone||'',o.district||'',o.pincode||'',o.product||'',typeTxt(o).toUpperCase(),+o.qty||1,+o.amount||0,o.dispatched==='TRUE'?'YES':'NO']))]);
  add('PRODUCTS BY STAFF',[['STAFF','PRODUCT','PIECES','SALES'],...R.sales.flatMap(r=>r.prods.map(x=>[r.s.name,CODE_NAMES[x.c]||x.c,x.q,x.amt]))]);
  add('PRODUCTS',[['PRODUCT','PREMIUM','AFFORDABLE','TOTAL','SALES'],...R.products.map(r=>[CODE_NAMES[r.c]||r.c,r.p,r.a,r.q,r.amt])]);
  add('ATTENDANCE',[['NAME','CAME','WFH','LEAVE','LATE','LEFT EARLY','NO OUT','OVERTIME (H:MM)'],...R.att.map(r=>[r.s.name,r.present,r.wfh,r.leave,r.late,r.early,r.noOut,r.ot?Math.floor(r.ot/60)+':'+pad2(r.ot%60):''])]);
  saveFile('COUPLO_REPORT_'+R.f+(R.f===R.t?'':'_to_'+R.t)+'.xlsx',XLSX.write(wb,{bookType:'xlsx',type:'array'}),XLSXT);
}

/* ---------- admin: dashboard (filters: today / dates / month / year) ---------- */
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const WEEKS=[[1,7,'1st week'],[8,14,'2nd week'],[15,21,'3rd week'],[22,31,'4th week']];
const wkOf=ds=>{const d=+ds.slice(8);return d<=7?0:d<=14?1:d<=21?2:3};
let dsh={preset:'month',from:'',to:''};
function svgBox(html,label){const d=el('div',{class:'chart',role:'img','aria-label':label});d.innerHTML=html;return d}
function niceMax(v){if(v<=5)return 5;const p=Math.pow(10,Math.floor(Math.log10(v))),n=v/p;return(n<=1?1:n<=2?2:n<=5?5:10)*p}
/* stacked columns: cols = [{k,label,p,a,sun,tip}] (a may be 0 for single-colour charts) */
function colChart(cols,one){
  const n=cols.length,cw=n>16?26:40,L=30,T=14,ch=150,W=L+n*cw+6,H=T+ch+26;
  const mx=niceMax(Math.max(1,...cols.map(c=>c.p+c.a)));
  let s='';for(let i=0;i<=4;i++){const v=mx*i/4,y=T+ch-ch*i/4;s+=`<line x1="${L}" x2="${W-4}" y1="${y}" y2="${y}" class="gl"/><text x="${L-5}" y="${y+3.5}" text-anchor="end" class="ax">${Math.round(v)}</text>`}
  cols.forEach((c,i)=>{const x=L+i*cw+4,w=cw-8,hp=ch*c.p/mx,ha=ch*c.a/mx;
    s+=`<g><title>${esc(c.tip)}</title>`;
    if(c.a)s+=`<rect x="${x}" y="${T+ch-ha}" width="${w}" height="${ha}" class="c-aff" rx="2"/>`;
    if(c.p)s+=`<rect x="${x}" y="${T+ch-ha-hp}" width="${w}" height="${hp}" class="${one?'c-one':'c-prem'}" rx="2"/>`;
    if(c.p+c.a)s+=`<text x="${x+w/2}" y="${T+ch-ha-hp-3}" text-anchor="middle" class="vl">${c.p+c.a}</text>`;
    s+=`<text x="${x+w/2}" y="${T+ch+14}" text-anchor="middle" class="ax${c.sun?' sun':''}">${esc(c.label)}</text></g>`});
  return svgBox(`<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${s}</svg>`,'Column chart')}
/* horizontal bars: rows of [label, premium, affordable] (stacked) or [label, value] */
function hBars(rows,stacked){
  if(!rows.length)return el('div',{class:'empty',text:'Nothing in this period.'});
  const LW=stacked?96:190,BW=stacked?280:240,RH=30,W=LW+BW+56,H=rows.length*RH+4;
  const mx=Math.max(1,...rows.map(r=>stacked?r[1]+r[2]:r[1]));let s='';
  rows.forEach((r,i)=>{const y=i*RH+4,tot=stacked?r[1]+r[2]:r[1],wp=BW*r[1]/mx,wa=stacked?BW*r[2]/mx:0;
    s+=`<g><title>${esc(r[0])}: ${stacked?r[1]+' premium, '+r[2]+' affordable':tot}</title><text x="${LW-8}" y="${y+15}" text-anchor="end" class="lb">${esc(String(r[0]).slice(0,stacked?12:24))}</text>`;
    if(wp)s+=`<rect x="${LW}" y="${y+3}" width="${wp}" height="18" class="${stacked?'c-prem':'c-one'}" rx="3"/>`;
    if(wa)s+=`<rect x="${LW+wp}" y="${y+3}" width="${wa}" height="18" class="c-aff" rx="3"/>`;
    s+=`<text x="${LW+wp+wa+6}" y="${y+16}" class="vl">${tot}</text></g>`});
  return svgBox(`<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px">${s}</svg>`,'Bar chart')}
const legend=(a,b)=>el('div',{class:'legend'},el('span',{},el('i',{class:'sw c-prem'}),a||'Premium'),el('span',{},el('i',{class:'sw c-aff'}),b||'Affordable'));
const orderNos=v=>String(v||'').split(/[,\n]+/).map(x=>x.trim()).filter(Boolean);
const monLabel=m=>MON[+m.slice(5)-1]+' '+m.slice(2,4);
function dashData(R){
  const os=R.orders, days=R.days, oneMonth=R.f.slice(0,7)===R.t.slice(0,7), byMonth=days.length>62;
  const people=[...staff].filter(s=>s.sales||os.some(o=>o.staffId===s.id)).sort(byOrder);
  const isP=o=>o.type!=='affordable', amt=o=>+o.amount||0, sent=o=>o.dispatched==='TRUE'||o.dispatched===true;
  /* buckets: weeks inside one month, months for longer ranges */
  const bucketKeys=oneMonth?WEEKS.map((_,i)=>i):rpMonths(R.f,R.t);
  const bOf=ds=>oneMonth?wkOf(ds):ds.slice(0,7);
  const mLen=monthDates(R.f.slice(0,7)).length, bLabel=k=>oneMonth?WEEKS[k][2]+' ('+WEEKS[k][0]+'–'+Math.min(WEEKS[k][1],mLen)+')':monLabel(k);
  const byDay={},grid={},bk={};
  os.forEach(o=>{const d=byDay[o.date]=byDay[o.date]||{p:0,a:0};isP(o)?d.p++:d.a++;
    const g=grid[o.staffId+'|'+o.date]=grid[o.staffId+'|'+o.date]||{p:0,a:0};isP(o)?g.p++:g.a++;
    const k=o.staffId+'|'+bOf(o.date),w=bk[k]=bk[k]||{p:0,a:0};isP(o)?w.p++:w.a++});
  const per=people.map(s=>{const mine=os.filter(o=>o.staffId===s.id);return{s,p:mine.filter(isP).length,a:mine.filter(o=>!isP(o)).length,amt:mine.reduce((x,o)=>x+amt(o),0),sent:mine.filter(sent).length,leads:R.sales.filter(r=>r.staffId===s.id).reduce((t,r)=>t+(+r.leads||0),0)}});
  /* printing — from Jaseera's daily work */
  const W=R.work.filter(w=>w.value!==''&&w.value!=null), wOf=id=>W.filter(w=>w.taskId===id);
  const pItems={},pDay={};wOf('printed-items').forEach(w=>Object.entries(colParse(w.value)).forEach(([c,q])=>{q=+q||0;pItems[c]=(pItems[c]||0)+q;pDay[w.date]=(pDay[w.date]||0)+q}));
  const pOrders=wOf('printed-orders').reduce((t,w)=>t+orderNos(w.value).length,0);
  const reprints=wOf('reprint').flatMap(w=>orderNos(w.value).map(no=>({date:w.date,no})));
  const num=id=>wOf(id).reduce((t,w)=>t+(+w.value||0),0);
  const bal=wOf('balance-printing').sort((a,b)=>b.date.localeCompare(a.date))[0];
  const remarks=wOf('print-remarks').sort((a,b)=>a.date.localeCompare(b.date));
  const print={items:Object.entries(pItems).sort((a,b)=>b[1]-a[1]),pieces:Object.values(pItems).reduce((a,b)=>a+b,0),pDay,orders:pOrders,reprints,
    received:num('orders-received'),washing:num('washing'),damage:num('damage'),bal,remarks,any:W.some(w=>['printed-items','printed-orders','reprint','damage','washing','orders-received','balance-printing'].includes(w.taskId))};
  return{...R,os,people,byDay,grid,bk,bucketKeys,bLabel,oneMonth,byMonth,per,isP,amt,sent,print,
    total:os.length,p:os.filter(isP).length,a:os.filter(o=>!isP(o)).length,sales:os.reduce((x,o)=>x+amt(o),0),
    dispatched:os.filter(sent).length,leads:R.sales.reduce((t,r)=>t+(+r.leads||0),0)};
}
/* ---------- this week: which week we are in, holidays, what was missed ---------- */
let prnAsked=new Set();
let holidays={}, wkSel=null, hasHolidayApi=null, dspF={staff:'',show:'pending',q:''};
const openDsp=new Set();
/* dispatch target: working days from the order date (Sundays and office holidays don't count) */
let dspDays=null,dspDaysAsked=false;
function loadDspDays(){if(dspDaysAsked)return;dspDaysAsked=true;call('dispatchDays',{adminPin}).then(r=>{dspDays=r.days;if(r.holidays)holidays=r.holidays;if(adminView==='dispatch')renderAdmin()}).catch(()=>{dspDaysAsked=false})}
function workDays(from,to){if(!from||!to||to<=from)return 0;let n=0;const d=new Date(from+'T12:00:00'),end=new Date(to+'T12:00:00');
  for(d.setDate(d.getDate()+1);d<=end;d.setDate(d.getDate()+1)){const k=ymd(d);if(d.getDay()!==0&&!(holidays&&holidays[k]))n++}return n}
const dspTarget=o=>{const t=dspDays||{premium:5,affordable:3};return typesOf(o).includes('premium')?t.premium:t.affordable};
const dspAge=(o,sent)=>workDays(o.date,sent?String(o.dispatchedAt||'').slice(0,10)||o.date:todayStr);
const dspLate=(o,sent)=>!sent&&dspAge(o,false)>dspTarget(o);
const isHoliday=ds=>new Date(ds+'T12:00:00').getDay()===0||!!holidays[ds];
const holName=ds=>holidays[ds]||(new Date(ds+'T12:00:00').getDay()===0?'Sunday':'');
function weekRange(m,i){const n=monthDates(m).length,[a,b]=WEEKS[i];const out=[];for(let d=a;d<=Math.min(b,n);d++)out.push(m+'-'+pad2(d));return out}
function weekStep(dir){let{m,i}=wkSel;i+=dir;if(i<0){const d=new Date(m+'-01T12:00:00');d.setMonth(d.getMonth()-1);m=ymOf(d);i=3}else if(i>3){const d=new Date(m+'-01T12:00:00');d.setMonth(d.getMonth()+1);m=ymOf(d);i=0}
  if(m>todayStr.slice(0,7))return;wkSel={m,i};renderAdmin()}
function weekMissed(days,J){
  const past=days.filter(ds=>ds<todayStr&&!isHoliday(ds)), att=J.att||[], os=J.orders||[], work=(J.work||[]).filter(w=>w.value!==''&&w.value!=null), sales=J.sales||[];
  const A=(sid,ds)=>att.find(r=>r.staffId===sid&&r.date===ds);
  const out=[];
  [...staff].filter(s=>s.active!==false).sort(byOrder).forEach(s=>{const items=[];
    past.forEach(ds=>{const r=A(s.id,ds);
      if(!r){items.push([ds,'Absent — no check-in, leave not marked','bad']);return}
      if(r.status==='leave'){items.push([ds,'Leave','lv']);return}
      if(r.in&&!r.out&&r.status!=='wfh')items.push([ds,'OUT not tapped','bad']);
      if(s.sales&&!os.some(o=>o.staffId===s.id&&o.date===ds))items.push([ds,'No orders entered','bad']);
      if(tasksFor(s).length&&!work.some(w=>w.staffId===s.id&&w.date===ds))items.push([ds,'Daily work not filled','bad'])});
    if(items.length)out.push({s,items})});
  const noLeads=past.filter(ds=>!sales.some(r=>r.date===ds&&+r.leads>0));
  const oldPend=os.filter(o=>o.dispatched!=='TRUE'&&o.date<=addDays(todayStr,-3)&&days.includes(o.date));
  return{out,noLeads,oldPend,past};
}
function holidaySheet(){
  const d=el('input',{id:'hd-d',type:'date',value:todayStr}),nm=el('input',{id:'hd-n',type:'text',placeholder:'e.g. Onam, Office closed'});
  const list=()=>{const ks=Object.keys(holidays).sort().reverse();return ks.length?el('div',{},...ks.slice(0,40).map(k=>el('div',{class:'staffrow'},el('div',{},el('b',{text:dm(k)+'/'+k.slice(0,4)+' · '+DAYS[new Date(k+'T12:00:00').getDay()].slice(0,3)}),el('div',{class:'meta',text:holidays[k]})),
    el('button',{class:'btn danger',type:'button',text:'Remove',onclick:()=>save(k,'')})))):el('p',{text:'No holidays added yet. Sundays are always holidays.'})};
  const box=el('div',{},list());
  const save=async(date,name)=>{try{const j=await call('saveHoliday',{adminPin,date,name});holidays=j.holidays||{};hasHolidayApi=true;box.replaceChildren(list());toast(name?'Holiday added':'Holiday removed');renderAdmin()}
    catch(e){toast(/action|Unknown|Admin PIN needed/i.test(e.message)?'Update the Apps Script first (see note).':'Could not save: '+e.message)}};
  openOv(el('h2',{text:'Holidays'}),el('p',{text:'Days the office is closed. They are not counted as missed days. Sundays are holidays automatically.'}),
    el('div',{class:'form2'},el('label',{class:'f',for:'hd-d'},'Date',d),el('label',{class:'f',for:'hd-n'},'Name',nm)),
    el('div',{class:'row'},el('button',{class:'btn primary',type:'button',text:'Add holiday',onclick:()=>{if(!nm.value.trim()){toast('Type a name for the holiday.');nm.focus();return}save(d.value,nm.value.trim()).then(()=>{nm.value=''})}})),
    box,el('div',{class:'row'},el('button',{class:'btn',type:'button',text:'Close',onclick:closeOv})));$('#sheet').style.maxWidth='480px'}
function viewWeek(){
  if(!wkSel)wkSel={m:todayStr.slice(0,7),i:wkOf(todayStr)};
  const{m,i}=wkSel, J=rpCache[m];
  if(!J){if(!rpLoading)rpLoad([m]);return el('div',{class:'panel'},el('div',{class:'empty',text:'Loading the week…'}))}
  if(J.holidays)holidays={...J.holidays,...holidays};
  const days=weekRange(m,i), isNow=m===todayStr.slice(0,7)&&i===wkOf(todayStr);
  const work=days.filter(ds=>!isHoliday(ds)), passed=work.filter(ds=>ds<todayStr).length, left=work.filter(ds=>ds>todayStr).length+(work.includes(todayStr)?1:0);
  const hol=days.filter(isHoliday);
  const os=(J.orders||[]).filter(o=>days.includes(o.date)), isP=o=>o.type!=='affordable';
  const label=WEEKS[i][2]+' of '+MON[+m.slice(5)-1]+' · '+(+days[0].slice(8))+'–'+(+days[days.length-1].slice(8))+' '+MON[+m.slice(5)-1];
  /* last week, same number of days, for comparison */
  const prevKey=i?{m,i:i-1}:(()=>{const d=new Date(m+'-01T12:00:00');d.setMonth(d.getMonth()-1);return{m:ymOf(d),i:3}})();
  const PJ=rpCache[prevKey.m];const pDays=weekRange(prevKey.m,prevKey.i);const pn=PJ?(PJ.orders||[]).filter(o=>pDays.includes(o.date)).length:null;
  const strip=el('div',{class:'daystrip'},...days.map(ds=>{const dt=new Date(ds+'T12:00:00'),n=os.filter(o=>o.date===ds).length,h=isHoliday(ds);
    const cls='day'+(h?' hol':'')+(ds===todayStr?' now':ds>todayStr?' later':'');
    return el('div',{class:cls,title:h?holName(ds):n+' orders'},el('span',{class:'dw',text:DAYS[dt.getDay()].slice(0,3)}),el('b',{class:'mono',text:String(+ds.slice(8))}),
      el('span',{class:'dn',text:h?holName(ds):ds>todayStr?'':n+' ord'}))}));
  const stat=(v,l,sub)=>el('div',{class:'kpi'},el('span',{text:l}),el('b',{class:'mono',text:String(v)}),sub?el('small',{text:sub}):null);
  const kp=el('div',{class:'kpis'},stat(os.length,'Orders this week',pn!=null?(pn?((os.length>=pn?'▲ ':'▼ ')+Math.abs(Math.round((os.length-pn)/pn*100))+'% vs last week'):'last week 0'):''),
    stat(os.filter(isP).length+' · '+os.filter(o=>!isP(o)).length,'Premium · Affordable'),
    stat(work.length,'Working days',passed+' done · '+left+' left'),stat(hol.length,'Holidays',hol.map(ds=>holName(ds)+' '+(+ds.slice(8))).join(', ')));
  const M=weekMissed(days,J);
  const mi=M.out.length||(can('sales')&&M.noLeads.length)||M.oldPend.length;
  const missP=el('div',{class:'missbox'},el('h3',{class:'sub',text:M.past.length?'Missed this week (till yesterday)':'Nothing to check yet — the week has just started'}),
    M.past.length&&!mi?el('p',{class:'hint',style:'color:var(--ok)',text:'✓ Nothing missed. Everyone checked in, orders and work are filled.'}):null,
    ...M.out.map(r=>el('div',{class:'missrow'},el('b',{text:r.s.name}),el('div',{class:'misslist'},...r.items.map(([ds,t,c])=>el('span',{class:'chip '+(c==='lv'?'leave':'miss'),text:dm(ds)+' · '+t}))))),
    M.noLeads.length&&can('sales')?el('div',{class:'missrow'},el('b',{text:'Leads (HR)'}),el('div',{class:'misslist'},...M.noLeads.map(ds=>el('span',{class:'chip miss',text:dm(ds)+' · Leads not entered'})))):null,
    M.oldPend.length?el('div',{class:'missrow'},el('b',{text:'Dispatch'}),el('div',{class:'misslist'},el('span',{class:'chip miss',text:M.oldPend.length+' orders older than 3 days not dispatched'}))):null);
  const nav=el('div',{class:'row'},el('button',{class:'btn',type:'button',text:'◀ Previous week',onclick:()=>weekStep(-1)}),
    isNow?null:el('button',{class:'btn',type:'button',text:'This week',onclick:()=>{wkSel=null;renderAdmin()}}),
    isNow?null:el('button',{class:'btn',type:'button',text:'Next week ▶',onclick:()=>weekStep(1)}),
    el('button',{class:'btn',type:'button',text:'Holidays',onclick:holidaySheet}));
  if(!PJ&&!rpLoading)rpLoad([prevKey.m]);
  return el('div',{class:'panel weekp'},el('div',{class:'toolbar'},el('h3',{text:(isNow?'This week · ':'')+label}),el('span',{class:'wkbadge w'+i,text:WEEKS[i][2].toUpperCase()})),
    strip,kp,missP,nav);
}

/* A wide table in its own box: scrolls up/down and sideways inside the box (not the whole page).
   Header row and first column stay visible; ‹ › buttons appear when there is more to the side; drag with the mouse to scroll. */
function scrollBox(table){
  const sc=el('div',{class:'scroll'},table);
  const L=el('button',{type:'button',class:'sbtn l','aria-label':'Scroll left',text:'‹',onclick:()=>sc.scrollBy({left:-sc.clientWidth*.7,behavior:'smooth'})});
  const R=el('button',{type:'button',class:'sbtn r','aria-label':'Scroll right',text:'›',onclick:()=>sc.scrollBy({left:sc.clientWidth*.7,behavior:'smooth'})});
  const box=el('div',{class:'tbx'},sc,L,R);
  const upd=()=>{box.classList.toggle('can-l',sc.scrollLeft>4);box.classList.toggle('can-r',sc.scrollLeft+sc.clientWidth<sc.scrollWidth-4)};
  sc.addEventListener('scroll',upd,{passive:true});
  try{new ResizeObserver(upd).observe(sc)}catch(e){}setTimeout(upd,0);
  let d=null,moved=false;
  sc.addEventListener('pointerdown',e=>{if(e.pointerType!=='mouse'||e.button!==0||e.target===sc||!e.target.closest('table')||e.target.closest('input,select,textarea,button,a,label'))return; /* not on the scrollbars */d={x:e.clientX,y:e.clientY,l:sc.scrollLeft,t:sc.scrollTop};moved=false});
  window.addEventListener('pointermove',e=>{if(!d)return;const dx=e.clientX-d.x,dy=e.clientY-d.y;if(!moved&&Math.abs(dx)+Math.abs(dy)<6)return;moved=true;sc.classList.add('drag');sc.scrollLeft=d.l-dx;sc.scrollTop=d.t-dy});
  window.addEventListener('pointerup',()=>{if(!d)return;d=null;setTimeout(()=>sc.classList.remove('drag'),0)});
  sc.addEventListener('click',e=>{if(moved){e.stopPropagation();e.preventDefault();moved=false}},true); // a drag is not a tap on a row
  return box}
/* Sideways bar on TOP of every wide table: ‹ [slider] › — it stays at the top of the screen while the page scrolls down the table,
   so nobody has to go to the bottom of the table to move sideways. Shows only when the table is wider than the screen. Added to every table by itself. */
function topBar(sc){
  if(sc._tb||sc.classList.contains('chartscroll')||!sc.parentNode)return;sc._tb=true;
  const go=d=>sc.scrollBy({left:d*sc.clientWidth*.7,behavior:'smooth'});
  const L=el('button',{type:'button','aria-label':'Scroll table left',text:'‹',onclick:()=>go(-1)}),R=el('button',{type:'button','aria-label':'Scroll table right',text:'›',onclick:()=>go(1)});
  const th=el('div',{class:'hth'}),tr=el('div',{class:'htr'},th),bar=el('div',{class:'hbar'},L,tr,R);bar.hidden=true;
  let host=sc.parentNode;
  if(!host.classList.contains('tbx')){const w=el('div',{class:'hwrap'});host.insertBefore(w,sc);w.append(sc);host=w}
  host.insertBefore(bar,sc);
  const max=()=>sc.scrollWidth-sc.clientWidth;
  const upd=()=>{const m=max();bar.hidden=m<=4;if(bar.hidden)return;
    const W=tr.clientWidth,t=Math.max(44,W*sc.clientWidth/sc.scrollWidth);th.style.width=t+'px';th.style.transform='translateX('+Math.max(0,Math.min(1,sc.scrollLeft/m))*(W-t)+'px)';
    L.disabled=sc.scrollLeft<=4;R.disabled=sc.scrollLeft>=m-4};
  sc.addEventListener('scroll',upd,{passive:true});
  try{const ro=new ResizeObserver(upd);ro.observe(sc);if(sc.firstElementChild)ro.observe(sc.firstElementChild)}catch(e){}
  let grab=null;
  const move=e=>{const r=tr.getBoundingClientRect(),t=th.offsetWidth;if(r.width>t)sc.scrollLeft=(e.clientX-r.left-grab)/(r.width-t)*max()};
  tr.addEventListener('pointerdown',e=>{if(e.button)return;const b=th.getBoundingClientRect();grab=e.clientX>=b.left&&e.clientX<=b.right?e.clientX-b.left:b.width/2;try{tr.setPointerCapture(e.pointerId)}catch(x){}move(e);e.preventDefault()});
  tr.addEventListener('pointermove',e=>{if(grab!=null)move(e)});
  ['pointerup','pointercancel','lostpointercapture'].forEach(n=>tr.addEventListener(n,()=>{grab=null}));
  upd()}
new MutationObserver(ms=>ms.forEach(m=>m.addedNodes.forEach(n=>{if(n.nodeType!==1||!n.isConnected)return;if(n.classList.contains('scroll'))topBar(n);n.querySelectorAll('.scroll').forEach(topBar)}))).observe(document.body,{childList:true,subtree:true});
/* Dispatch tab: courier + tracking no. for every order (prepaid too). Customers see it on track.html by their phone number.
   COD always goes by India Post; prepaid picks the courier. Saving a tracking no. also marks the order dispatched. */
const TRACK_COURIERS=['Speed and Safe','ST Courier','DTDC','India Post'];
function trackCell(o,onSent){
  const cod=o.payment==='cod';
  const cr=cod?el('span',{class:'hint',style:'margin:0;white-space:nowrap',text:'India Post'}):el('select',{'aria-label':'Courier '+(o.orderNo||'')},el('option',{value:'',text:'Courier…'}),...TRACK_COURIERS.map(c=>el('option',{value:c,text:c,selected:(o.courier||'India Post')===c})));
  const aw=el('input',{type:'text',value:o.awb||'',placeholder:'Tracking no.','aria-label':'Tracking '+(o.orderNo||''),style:'min-width:120px;text-transform:uppercase'});
  pasteScan(aw);
  const scb=el('span',{style:'white-space:nowrap'},el('button',{class:'btn',type:'button',text:'📷',title:'Scan with camera','aria-label':'Scan tracking '+(o.orderNo||''),onclick:()=>scanCode(t=>{aw.value=t;toast('Scanned: '+t)})}),photoBtn(t=>{aw.value=t},'🖼'));
  const sv=el('button',{class:'btn primary',type:'button',text:'Save',onclick:async()=>{
    const courier=cod?'India Post':cr.value;
    if(aw.value.trim()&&!courier){toast('Pick the courier.');cr.focus();return}
    sv.disabled=true;try{const j=await call('setTrack',{adminPin,id:o.id,courier,awb:aw.value});Object.assign(o,j.order||{});toast((o.orderNo||'Order')+(o.awb?' · tracking saved':' saved'));if(o.awb&&onSent)onSent()}
    catch(e){toast(/Unknown action|No access/i.test(e.message)?'Update the sheet script (Code.gs) first.':'Could not save: '+e.message)}sv.disabled=false}});
  const by=o.trackBy?el('span',{class:'hint',style:'margin:0;font-size:11px;white-space:nowrap',text:'by '+o.trackBy+(o.trackAt?' · '+String(o.trackAt).slice(8,10)+'/'+String(o.trackAt).slice(5,7)+' '+String(o.trackAt).slice(11):'')}):null;
  return el('div',{style:'display:flex;gap:6px;align-items:center;flex-wrap:wrap'},cr,aw,scb,sv,...(by?[by]:[]),...[ipBadge(o),ipCheckBtn(o)].filter(Boolean))}
/* COD — only cash-on-delivery orders: courier, tracking no., shipped → delivered → cash received (or returned) */
let codF={preset:'w8',from:'',to:'',show:'open',q:''};
const COD_ST=[['','Not shipped'],['shipped','Shipped'],['delivered','Delivered (cash pending)'],['paid','Cash received'],['returned','Returned (RTO)']];
const codSt=o=>o.codStatus||(String(o.dispatched).toUpperCase()==='TRUE'?'shipped':'');
function viewCod(){
  const R0=rpData(codF);
  const presets=[['week','Last 7 days'],['w8','Last 8 weeks'],['month','This month'],['lastmonth','Last month'],['year','This year'],['custom','Pick dates']];
  const ps=el('select',{id:'cod-p','aria-label':'Period',onchange:e=>{codF.preset=e.target.value;if(codF.preset==='custom'&&!codF.from){codF.from=R0.f;codF.to=R0.t}renderAdmin()}},...presets.map(([v,t])=>el('option',{value:v,text:t,selected:codF.preset===v})));
  const head=el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:'COD dashboard · '+rpLabel(R0.f,R0.t)}),el('div',{class:'row'},ps,
      el('button',{class:'btn',type:'button',text:'Reload',onclick:()=>{rpMonths(R0.f,R0.t).forEach(m=>delete rpCache[m]);renderAdmin()}}))),
    codF.preset==='custom'?el('div',{class:'form2'},
      el('label',{class:'f',for:'cod-f'},'From',el('input',{id:'cod-f',type:'date',value:codF.from,max:todayStr,onchange:e=>{codF.from=e.target.value;renderAdmin()}})),
      el('label',{class:'f',for:'cod-t'},'To',el('input',{id:'cod-t',type:'date',value:codF.to,max:todayStr,onchange:e=>{codF.to=e.target.value;renderAdmin()}}))):null);
  if(R0.tooLong)return[head,el('div',{class:'empty',text:'Pick up to 12 months at a time.'})];
  if(R0.loading)return[head,el('div',{class:'empty',text:'Loading…'})];
  const all=(R0.orders||[]).filter(o=>o.payment==='cod'), amt=codCollect, sum=a=>a.reduce((t,o)=>t+amt(o),0);
  const by=st=>all.filter(o=>codSt(o)===st);
  const nm=id=>(staff.find(s=>s.id===id)||{name:id||'—'}).name;
  const stat=(v,l,sub,cls)=>el('div',{class:'kpi'+(cls?' '+cls:'')},el('span',{text:l}),el('b',{class:'mono',text:String(v)}),sub?el('small',{text:sub}):null);
  const pendCash=all.filter(o=>['','shipped','delivered'].includes(codSt(o)));
  /* money flow: total COD − cash received − returned = still to come (with courier + at post office) */
  const T=sum(all),P=sum(by('paid')),Rt=sum(by('returned')),toDeliver=by('').concat(by('shipped')),atPO=by('delivered');
  const line=(l,v,n,cls)=>el('div',{class:'codline'+(cls?' '+cls:'')},el('span',{text:l}),el('small',{text:n}),el('b',{class:'mono',text:v}));
  const flow=el('div',{class:'panel'},el('h3',{text:'COD money'}),
    line('Total COD orders',rs(T),all.length+' orders'),
    line('− Cash received (ticket 2 ✓)','− '+rs(P),by('paid').length+' orders','minus'),
    line('− Returned (RTO)','− '+rs(Rt),by('returned').length+' orders','minus'),
    line('= Still to come',rs(T-P-Rt),pendCash.length+' orders','total'),
    el('div',{class:'kpis',style:'margin-top:12px'},
      stat(toDeliver.length,'📦 To be delivered',rs(sum(toDeliver))+' · '+by('').length+' not shipped'),
      stat(atPO.length,'🏤 Collect from post office',rs(sum(atPO))+' · delivered, cash not with us',atPO.length?'warnk':''),
      stat(by('paid').length,'✅ Cash with us',rs(P))),
    !all.length?el('p',{class:'hint',text:'Orders show here once staff pick "COD" in the order form.'}):null);
  /* COD share of sales + week by week */
  const os=R0.orders||[],sumA=a=>a.reduce((t,o)=>t+(+o.amount||0),0),pct=(x,y)=>y?Math.round(x*100/y)+'%':'—';
  const share=el('div',{class:'panel'},el('h3',{text:'How much of our sales is COD'}),el('div',{class:'kpis'},
    stat(pct(all.length,os.length),'COD share (orders)',all.length+' of '+os.length+' orders'),
    stat(pct(sumA(all),sumA(os)),'COD share (amount)',rs(sumA(all))+' of '+rs(sumA(os))),
    stat(pct(by('returned').length,all.length),'COD return rate',by('returned').length+' returned',by('returned').length?'warnk':''),
    stat(all.length?rs(sumA(all)/all.length):'—','Average COD order')));
  const wkOf=d=>{const x=new Date(d+'T12:00:00');x.setDate(x.getDate()-((x.getDay()+6)%7));return ymd(x)};
  const wk={};os.forEach(o=>{const k=wkOf(o.date);const w=wk[k]=wk[k]||{n:0,c:0,ca:0,dl:0,pd:0,rt:0};w.n++;if(o.payment==='cod'){w.c++;w.ca+=amt(o);const st=codSt(o);if(st==='delivered'||st==='paid')w.dl++;if(st==='paid')w.pd++;if(st==='returned')w.rt++}});
  const wks=Object.keys(wk).sort().reverse(),maxP=Math.max(1,...wks.map(k=>wk[k].n?wk[k].c/wk[k].n:0));
  const weekly=wks.length?el('div',{class:'panel'},el('h3',{text:'COD orders week by week'}),el('p',{class:'hint',text:'Week starts Monday. Delivered and Cash received count the COD orders placed that week.'}),el('div',{class:'scroll'},el('table',{},
    el('thead',{},el('tr',{},...['Week','All orders','COD','COD %','','COD amount','Delivered','Cash received','Returned'].map(t=>el('th',{text:t})))),
    el('tbody',{},...wks.map(k=>{const w=wk[k],p=w.n?w.c/w.n:0;return el('tr',{},el('td',{class:'mono',text:dm(k)+' – '+dm(addDays(k,6))}),el('td',{class:'mono',text:String(w.n)}),el('td',{class:'mono',style:'font-weight:700',text:String(w.c)}),
      el('td',{class:'mono',text:pct(w.c,w.n)}),el('td',{style:'min-width:90px'},el('div',{class:'codbar'},el('i',{style:'width:'+Math.round(p*100/maxP)+'%'}))),el('td',{class:'mono',text:rs(w.ca)}),
      el('td',{class:'mono',text:String(w.dl)}),el('td',{class:'mono',text:String(w.pd)}),el('td',{class:'mono',text:String(w.rt)}))}))))):null;
  /* COD by staff: every stage with count + money, so it reads at a glance */
  const STG=[['all','Total COD',null],['','📦 To send',null],['shipped','🚚 On the way',null],['delivered','🏤 At post office','#b4690e'],['paid','✅ Cash collected','#0a7a3d'],['returned','↩️ Returned','#c0392b']];
  const bs={};os.forEach(o=>{const k=o.staffId||'';const r=bs[k]=bs[k]||{k,n:0,st:{}};r.n++;if(o.payment!=='cod')return;
    [ 'all',codSt(o)].forEach(x=>{const c=r.st[x]=r.st[x]||{n:0,a:0};c.n++;c.a+=amt(o)})});
  const sl=Object.values(bs).filter(r=>r.st.all).sort((x,y)=>y.st.all.a-x.st.all.a);
  const tot={k:'',n:sl.reduce((t,r)=>t+r.n,0),st:{}};sl.forEach(r=>STG.forEach(([k])=>{const c=r.st[k];if(!c)return;const T=tot.st[k]=tot.st[k]||{n:0,a:0};T.n+=c.n;T.a+=c.a}));
  const cell=(c,col,bold)=>el('td',{style:'line-height:1.25'},el('div',{class:'mono',style:'font-weight:700;'+(c&&c.n&&col?'color:'+col:''),text:c&&c.n?String(c.n):'—'}),c&&c.n?el('small',{class:'mono',style:'color:var(--muted,#777)'+(bold?';font-weight:700':''),text:rs(c.a)}):null);
  const rowOf=(r,name,isTot)=>el('tr',isTot?{style:'border-top:2px solid var(--line,#ddd);background:rgba(0,0,0,.03)'}:{},el('th',{text:name}),...STG.map(([k,,col])=>cell(r.st[k],col,isTot)),
    el('td',{class:'mono',text:pct((r.st.all||{}).n||0,r.n)}),el('td',{class:'mono',style:(r.st.returned||{}).n?'color:#c0392b;font-weight:600':'',text:pct((r.st.returned||{}).n||0,(r.st.all||{}).n||0)}));
  const byStaff=sl.length?el('div',{class:'panel'},el('h3',{text:'COD by staff'}),
    el('p',{class:'hint',text:'Each box: number of orders on top, money below. 📦 To send = not shipped yet · 🚚 On the way = with India Post · 🏤 At post office = delivered to the customer, cash still with the post office (collect it) · ✅ Cash collected = money with us · ↩️ Returned = parcel came back.'}),
    el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},el('th',{text:'Staff'}),...STG.map(([,t])=>el('th',{text:t})),el('th',{text:'COD % of orders'}),el('th',{text:'Return %'}))),
      el('tbody',{},...sl.map((r,i)=>rowOf(r,(i===0?'🥇 ':'')+nm(r.k))),sl.length>1?rowOf(tot,'Total',true):null)))):null;
  /* cash collected in a period — by the day it was marked "Cash received" (older ones without that date use the order date) */
  const wkStart=ds=>{const x=new Date(ds+'T12:00:00');x.setDate(x.getDate()-((x.getDay()+6)%7));return ymd(x)};
  const mStart=todayStr.slice(0,8)+'01',lmEnd=addDays(mStart,-1),lmStart=lmEnd.slice(0,8)+'01',tw=wkStart(todayStr);
  const CP={week:['This week',tw,todayStr],lweek:['Last week',addDays(tw,-7),addDays(tw,-1)],month:['This month',mStart,todayStr],lmonth:['Last month',lmStart,lmEnd],all:['All loaded','0000','9999']};
  if(!CP[codF.cp])codF.cp='month';
  const [cpL,cpF,cpT]=CP[codF.cp],paidD=o=>String(o.codAt||o.date||'').slice(0,10);
  const got=by('paid').filter(o=>{const d=paidD(o);return d>=cpF&&d<=cpT});
  const gs={};got.forEach(o=>{const r=gs[o.staffId||'']=gs[o.staffId||'']||{k:o.staffId||'',n:0,a:0};r.n++;r.a+=amt(o)});
  const gl=Object.values(gs).sort((x,y)=>y.a-x.a),noDate=by('paid').filter(o=>!o.codAt).length;
  const cash=el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:'💰 Cash collected · '+cpL}),
      el('div',{class:'fchips'},...Object.entries(CP).map(([k,[t]])=>el('button',{type:'button',class:'fchip'+(codF.cp===k?' on':''),text:t,onclick:()=>{codF.cp=k;renderAdmin()}})))),
    el('div',{class:'kpis'},stat(rs(sum(got)),'Collected '+cpL.toLowerCase(),got.length+' orders','') ,stat(rs(sum(atPO)),'🏤 Still at post office',atPO.length+' orders — collect',atPO.length?'warnk':''),stat(rs(sum(toDeliver)),'📦🚚 Not delivered yet',toDeliver.length+' orders')),
    gl.length?el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...['Staff','Orders','Amount collected'].map(t=>el('th',{text:t})))),
      el('tbody',{},...gl.map(r=>el('tr',{},el('th',{text:nm(r.k)}),el('td',{class:'mono',text:String(r.n)}),el('td',{class:'mono',style:'font-weight:700;color:#0a7a3d',text:rs(r.a)})))))):el('p',{class:'hint',text:'No cash collected in this period.'}),
    el('p',{class:'hint',text:'Counted by the day an order was marked "Cash received".'+(noDate?' '+noDate+' older orders have no such date, so they use the order date.':'')+' Only orders inside the period picked at the top are loaded — for older orders pick a longer period.'}));
  const kpis=el('div',{},flow,cash,byStaff,share,weekly);const courP=null;
  /* list */
  const box=el('div');
  const draw=()=>{
    const q=codF.q.trim().toUpperCase(), qn=q.replace(/[₹,\s]|RS\.?/g,'');
    /* amount: 1099, ₹1,099 or Rs 1099 → exact COD amount */
    const base=all.filter(o=>!q||(/^\d+$/.test(qn)&&String(Math.round(amt(o)))===qn)||[o.orderNo,o.customer,o.phone,o.district,o.pincode,o.awb,o.courier].some(v=>String(v||'').toUpperCase().includes(q)));
    const groups={open:o=>['','shipped','delivered'].includes(codSt(o)),'':o=>codSt(o)==='',shipped:o=>codSt(o)==='shipped',delivered:o=>codSt(o)==='delivered',delivall:o=>['delivered','paid'].includes(codSt(o)),paid:o=>codSt(o)==='paid',returned:o=>codSt(o)==='returned',all:()=>true};
    const rows=base.filter(groups[codF.show]).sort((a,b)=>a.date.localeCompare(b.date));
    const chip=(k,t)=>el('button',{type:'button',class:'fchip'+(codF.show===k?' on':''),text:t+' ('+base.filter(groups[k]).length+')',onclick:()=>{codF.show=k;draw()}});
    const chips=el('div',{class:'fchips'},chip('open','All open'),chip('','Not shipped'),chip('shipped','On the way'),chip('delivall','✅ Delivered (all)'),chip('delivered','At post office'),chip('paid','Cash received'),chip('returned','Returned'),chip('all','All'));
    const qI=el('input',{id:'cod-q',type:'search',placeholder:'Search order no, customer, phone, amount, tracking…',value:codF.q,oninput:e=>{codF.q=e.target.value;clearTimeout(draw._t);draw._t=setTimeout(()=>{draw();const i=$('#cod-q');if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length)}},250)}});
    const xl=el('button',{class:'btn',type:'button',text:'Download Excel ('+rows.length+')',disabled:!rows.length,onclick:()=>{
      const aoa=[['DATE','ORDER NO','CUSTOMER','PHONE','DISTRICT','PINCODE','PRODUCT','QTY','COD AMOUNT','STAFF','COURIER','TRACKING NO','STATUS']].concat(rows.map(o=>[o.date,o.orderNo||'',o.customer||'',o.phone||'',o.district||'',o.pincode||'',o.product||'',+o.qty||1,amt(o),nm(o.staffId),COD_COURIER,o.awb||'',(COD_ST.find(x=>x[0]===codSt(o))||['',''])[1]]));
      const wb=XLSX.utils.book_new(),ws=XLSX.utils.aoa_to_sheet(aoa);ws['!cols']=aoa[0].map(()=>({wch:16}));XLSX.utils.book_append_sheet(wb,ws,'COD');
      saveFile('COUPLO_COD_'+R0.f+'_to_'+R0.t+'.xlsx',XLSX.write(wb,{bookType:'xlsx',type:'array'}),XLSXT)}});
    const tbl=rows.length?scrollBox(el('table',{class:'disptbl'},
      el('thead',{},el('tr',{},...['Date','No.','Customer','Phone','Place','Staff','COD to collect','Courier','Tracking no.','① Delivered','② Cash received',''].map(t=>el('th',{text:t})))),
      el('tbody',{},...rows.slice(0,400).map(o=>{
        const cr=el('input',{type:'text',value:COD_COURIER,readonly:true,title:'COD orders always go by India Post','aria-label':'Courier '+(o.orderNo||''),style:'min-width:110px;background:#f3f0f7'});
        const aw=el('input',{type:'text',value:o.awb||'',placeholder:'Tracking no.','aria-label':'Tracking '+(o.orderNo||''),style:'min-width:120px;text-transform:uppercase'});
        pasteScan(aw);
        const scb=el('span',{style:'white-space:nowrap'},el('button',{class:'btn',type:'button',text:'📷',title:'Scan with camera','aria-label':'Scan tracking '+(o.orderNo||''),onclick:()=>scanCode(t=>{aw.value=t;toast('Scanned: '+t)})}),photoBtn(t=>{aw.value=t},'🖼'));
        const put=async(cs,btns)=>{btns.forEach(x=>x.disabled=true);try{const j=await call('setCod',{adminPin,id:o.id,codStatus:cs,courier:COD_COURIER,awb:aw.value});Object.assign(o,j.order||{codStatus:cs,courier:COD_COURIER,awb:aw.value.trim().toUpperCase()});toast((o.orderNo||'Order')+' · '+(COD_ST.find(x=>x[0]===cs)||['',''])[1]);renderAdmin()}
          catch(e){toast(/Unknown action|No access/i.test(e.message)?'Update the sheet script (Code.gs) first.':'Could not save: '+e.message);btns.forEach(x=>x.disabled=false)}};
        const cs0=codSt(o),dOn=cs0==='delivered'||cs0==='paid',pOn=cs0==='paid',rt=cs0==='returned';
        const tick=(on,t,fn)=>el('button',{type:'button',class:'codtick'+(on?' on':''),role:'checkbox','aria-checked':String(on),text:(on?'✓ ':'')+t,disabled:rt,onclick:fn});
        let t1,t2,rb;
        t1=tick(dOn,'Delivered',()=>put(dOn?(o.awb||aw.value.trim()?'shipped':''):'delivered',[t1,t2,rb]));
        t2=tick(pOn,'Cash received',()=>put(pOn?'delivered':'paid',[t1,t2,rb]));
        rb=el('button',{type:'button',class:'btn',style:'font-size:12px;padding:6px 8px;min-height:32px',text:rt?'Undo RTO':'↩ RTO',title:'Parcel came back (returned)',onclick:()=>put(rt?(o.awb||aw.value.trim()?'shipped':''):'returned',[t1,t2,rb])});
        const sv=el('button',{class:'btn primary',type:'button',text:'Save',title:'Save tracking no.',onclick:async()=>{
          sv.disabled=true;try{const cs=aw.value.trim()&&!codSt(o)?'shipped':(o.codStatus||'');const j=await call('setCod',{adminPin,id:o.id,codStatus:cs,courier:COD_COURIER,awb:aw.value});Object.assign(o,j.order||{codStatus:cs,courier:COD_COURIER,awb:aw.value.trim().toUpperCase()});toast((o.orderNo||'Order')+' saved');draw()}
          catch(e){toast(/Unknown action|No access/i.test(e.message)?'Update the sheet script (Code.gs) first.':'Could not save: '+e.message);sv.disabled=false}}});
        return el('tr',{class:codSt(o)==='paid'?'sent':''},el('td',{class:'mono',text:dm(o.date)}),el('td',{class:'mono',text:o.orderNo||''}),el('td',{text:o.customer||'—'}),el('td',{class:'mono',text:o.phone||''}),
          el('td',{text:[o.district,o.pincode].filter(Boolean).join(' ')}),el('td',{text:nm(o.staffId)}),el('td',{class:'mono',style:'font-weight:700',text:amt(o)?rs(amt(o)):'—'}),
          el('td',{},cr),el('td',{style:'white-space:nowrap'},aw,scb,sv),el('td',{},t1),el('td',{},t2),el('td',{style:'white-space:nowrap'},rb,trackBtns(o),ipBadge(o),ipCheckBtn(o,draw)))})))):el('div',{class:'empty',text:'No COD orders here.'});
    const cours=[...new Set(COURIERS.concat(all.map(o=>o.courier).filter(Boolean)))];
    box.replaceChildren(...[el('datalist',{id:'dl-cour'},...cours.map(c=>el('option',{value:c}))),chips,el('div',{class:'row'},qI,xl),tbl,rows.length>400?el('p',{class:'hint',text:'Showing first 400. Search to narrow.'}):null].filter(Boolean))};
  draw();
  const list=el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:'COD orders'}),el('div',{class:'row'},ipSyncBtn(),el('button',{class:'btn',type:'button',text:'📮 Shipping charge',onclick:()=>ipTariffSheet()}),el('button',{class:'btn primary',type:'button',text:'📄 Read slip photos',onclick:slipReader}))),el('p',{class:'hint',text:'"COD to collect" is the amount on the slip: product price + ₹100 COD charge − advance. All COD orders go by India Post. Scan or type the tracking no. and Save. Then tick ① Delivered when the customer gets the parcel (cash is now with the post office), and ② Cash received when the post office pays the money to us.'}),box);
  return[head,kpis,courP,list].filter(Boolean);
}
/* Daily sold — which products were sold on a day and by whom (for Mashida's daily count; admin sees it too) */
let dslDay=null;
function viewDailySold(){
  if(!dslDay)dslDay=todayStr;
  const day=dslDay, R0=rpData({preset:'custom',from:day,to:day});
  const go=d=>{if(d>todayStr)return;dslDay=d;renderAdmin()};
  const head=el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:'Daily sold · '+dm(day)}),
    el('div',{class:'row'},el('button',{class:'btn',type:'button',text:'◀ Prev day',onclick:()=>go(addDays(day,-1))}),
      el('input',{id:'dsl-d',type:'date','aria-label':'Day',value:day,max:todayStr,onchange:e=>e.target.value&&go(e.target.value)}),
      el('button',{class:'btn',type:'button',text:'Next day ▶',disabled:day>=todayStr,onclick:()=>go(addDays(day,1))}),
      day!==todayStr?el('button',{class:'btn',type:'button',text:'Today',onclick:()=>go(todayStr)}):null,
      el('button',{class:'btn',type:'button',text:'Reload',onclick:()=>{delete rpCache[day.slice(0,7)];renderAdmin()}}))));
  if(R0.loading)return[head,el('div',{class:'empty',text:'Loading…'})];
  const os=(R0.orders||[]).filter(o=>o.date===day), lines=orderLines(os);
  if(!os.length)return[head,el('div',{class:'empty',text:'No orders saved for '+dm(day)+'.'})];
  const nm=id=>(staff.find(s=>s.id===id)||{name:id||'—'}).name;
  const sids=[...new Set(os.map(o=>o.staffId))].sort((a,b)=>nm(a).localeCompare(nm(b)));
  const pname=o=>(pkey(o.product)||'(NO PRODUCT)')+(o.type==='affordable'?' (A)':' (P)');
  const g={};lines.forEach(o=>{const k=pname(o);g[k]=g[k]||{};g[k][o.staffId]=(g[k][o.staffId]||0)+(+o.qty||1)});
  const prods=Object.keys(g).sort((a,b)=>{const ta=Object.values(g[a]).reduce((x,y)=>x+y,0),tb=Object.values(g[b]).reduce((x,y)=>x+y,0);return tb-ta||a.localeCompare(b)});
  const rowT=k=>sids.reduce((t,id)=>t+(g[k][id]||0),0), colT=id=>prods.reduce((t,k)=>t+(g[k][id]||0),0), all=prods.reduce((t,k)=>t+rowT(k),0);
  const prem=os.filter(o=>o.type!=='affordable').length;
  const stat=(v,l)=>el('div',{class:'kpi'},el('span',{text:l}),el('b',{class:'mono',text:String(v)}));
  const kpis=el('div',{class:'panel'},el('div',{class:'kpis'},stat(os.length,'Orders'),stat(all,'Pieces sold'),stat(prem,'Premium orders'),stat(os.length-prem,'Affordable orders'),stat(os.filter(o=>o.payment==='prepaid').length,'Prepaid'),stat(os.filter(o=>o.payment==='cod').length,'COD'),stat(sids.length,'Staff who sold')));
  const ordN=id=>os.filter(o=>o.staffId===id).length;
  /* who sold today: one small card per sales person. Pieces are counted per product line, so Prepaid + COD and Premium + Affordable each add up to the pieces. */
  const byStaff=sids.map(id=>{const l=lines.filter(o=>o.staffId===id),q=f=>l.filter(f).reduce((t,o)=>t+(+o.qty||1),0);
    return{id,n:q(()=>true),pre:q(o=>o.payment==='prepaid'),cod:q(o=>o.payment==='cod'),pm:q(o=>o.type!=='affordable'),af:q(o=>o.type==='affordable')}}).sort((a,b)=>b.n-a.n||nm(a.id).localeCompare(nm(b.id)));
  const noSale=staff.filter(s=>s.sales&&!staffGone(s,day.slice(0,7))&&!sids.includes(s.id)).map(s=>s.name);
  const staffP=el('div',{class:'panel',id:'dsl-staff'},el('h3',{text:'Sold by staff'}),
    el('div',{class:'kpis',style:'grid-template-columns:repeat(auto-fill,minmax(150px,1fr))'},...byStaff.map(r=>el('div',{class:'kpi'},el('span',{text:nm(r.id)}),
      el('b',{style:'font-size:18px',text:r.n+(r.n===1?' product':' products')}),el('small',{text:ordN(r.id)+(ordN(r.id)===1?' order':' orders')}),
      el('small',{text:'Prepaid '+r.pre+' · COD\u00a0'+r.cod+(r.n>r.pre+r.cod?' · Not\u00a0set\u00a0'+(r.n-r.pre-r.cod):'')}),el('small',{text:'Premium '+r.pm+' · Affordable\u00a0'+r.af})))),
    noSale.length?el('p',{class:'hint',style:'font-size:13px',text:'No orders yet: '+noSale.join(', ')}):null);
  const grid=el('div',{class:'panel'},el('h3',{text:'Products × staff'}),el('p',{class:'hint',text:'Pieces sold of each product, by who sold it. (P) = Premium, (A) = Affordable.'}),
    el('div',{class:'scroll'},el('table',{},
      el('thead',{},el('tr',{},el('th',{text:'Product'}),...sids.map(id=>el('th',{text:nm(id)})),el('th',{text:'Total'}))),
      el('tbody',{},...prods.map(k=>el('tr',{},el('th',{text:k}),...sids.map(id=>el('td',{class:'mono',text:g[k][id]?String(g[k][id]):'—'})),el('td',{class:'mono',style:'font-weight:700',text:String(rowT(k))})))),
      el('tfoot',{},el('tr',{},el('th',{text:'Total pieces'}),...sids.map(id=>el('td',{class:'mono',text:String(colT(id))})),el('td',{class:'mono',text:String(all)})),
        el('tr',{},el('th',{text:'Orders'}),...sids.map(id=>el('td',{class:'mono',text:String(ordN(id))})),el('td',{class:'mono',text:String(os.length)}))))));
  const txt=()=>['DAILY SOLD · '+dm(day),'Orders: '+os.length+' · Pieces: '+all,'Prepaid: '+os.filter(o=>o.payment==='prepaid').length+' · COD: '+os.filter(o=>o.payment==='cod').length,'',...prods.map(k=>k+': '+rowT(k)+'  ('+sids.filter(id=>g[k][id]).map(id=>nm(id)+' '+g[k][id]).join(', ')+')'),'',
    'BY STAFF',...sids.map(id=>nm(id)+': '+ordN(id)+' orders, '+colT(id)+' pieces')].join('\n');
  const copyB=el('button',{class:'btn primary',type:'button',text:'Copy count (for WhatsApp)',onclick:async()=>{try{await navigator.clipboard.writeText(txt());toast('Copied')}catch(e){prompt('Copy this:',txt())}}});
  const list=el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:'Orders of the day · '+os.length}),copyB),
    el('div',{class:'scroll'},el('table',{},
      el('thead',{},el('tr',{},...['No.','Staff','Customer','Product','Qty','Type','Payment','District'].map(t=>el('th',{text:t})))),
      el('tbody',{},...lines.slice().sort((a,b)=>nm(a.staffId).localeCompare(nm(b.staffId))||String(a.orderNo||'').localeCompare(String(b.orderNo||''))).map(o=>el('tr',{},
        el('td',{class:'mono',text:o.orderNo||''}),el('td',{text:nm(o.staffId)}),el('td',{text:o.customer||'—'}),el('td',{text:o.product||'—'}),
        el('td',{class:'mono',text:String(+o.qty||1)}),el('td',{text:typeTxt(o)}),el('td',{text:payTxt(o)}),el('td',{text:o.district||''})))))));
  return[head,kpis,staffP,grid,list];
}
function dspDayCell(o,sent){const n=dspAge(o,sent),t=dspTarget(o);
  if(sent)return el('td',{class:'mono',title:'Working days from order to dispatch',style:n>t?'color:#b42318':'',text:'took '+n+'d'});
  const late=n>t,due=n===t;
  return el('td',{class:'mono',title:'Working days since the order · target '+t,style:'white-space:nowrap;font-weight:700;color:'+(late?'#b42318':due?'#c77700':'var(--ok)'),text:n+'/'+t+'d'+(late?' · '+(n-t)+' late':due?' · today':'')})}
function dspWhyCell(o,sent){const cur=o.delayNote||'';if(sent&&!cur)return el('span',{class:'hint',text:'—'});
  if(!sent&&!dspLate(o,false)&&!cur)return el('span',{class:'hint',text:'—'});
  const i=el('input',{type:'text',placeholder:'Reason from the team…','aria-label':'Why late '+(o.orderNo||''),value:cur.replace(/ · [^·]*$/,''),style:'min-width:170px'});
  const meta=el('div',{class:'hint',style:'font-size:12px',text:cur?'Saved: '+cur.split(' · ').slice(-1)[0]:''});
  const b=el('button',{class:'btn',type:'button',text:'Save',style:'padding:6px 10px;font-size:13px',onclick:async()=>{b.disabled=true;try{const r=await call('setDelay',{adminPin,id:o.id,note:i.value});o.delayNote=r.delayNote;meta.textContent=r.delayNote?'Saved: '+r.delayNote.split(' · ').slice(-1)[0]:'';toast('Reason saved')}catch(e){toast(/Unknown action/i.test(e.message)?'Server not updated yet':e.message)}b.disabled=false}});
  return el('div',{style:'display:flex;flex-direction:column;gap:4px'},el('div',{class:'row',style:'flex-wrap:nowrap;gap:6px'},i,b),meta)}
function dspTargetBar(redraw){const t=dspDays||{premium:5,affordable:3};
  if(mgrAccess)return el('p',{class:'hint',text:'Target: premium '+t.premium+' · affordable '+t.affordable+' working days (Sundays and holidays not counted). Late orders need a reason.'});
  const p=el('input',{type:'number',min:'1',max:'30',inputmode:'numeric',value:String(t.premium),'aria-label':'Premium days',style:'width:70px'}),a=el('input',{type:'number',min:'1',max:'30',inputmode:'numeric',value:String(t.affordable),'aria-label':'Affordable days',style:'width:70px'});
  const b=el('button',{class:'btn',type:'button',text:'Save',onclick:async()=>{b.disabled=true;try{const r=await call('dispatchDays',{adminPin,set:true,premium:p.value,affordable:a.value});dspDays=r.days;toast('Dispatch days saved');redraw()}catch(e){toast(/Unknown action/i.test(e.message)?'Server not updated yet':e.message);b.disabled=false}}});
  return el('div',{class:'row',style:'flex-wrap:wrap;gap:8px;align-items:center'},el('b',{text:'⏱️ Dispatch within'}),el('span',{text:'Premium'}),p,el('span',{text:'Affordable'}),a,el('span',{text:'working days'}),(b.style.flex='0 0 auto',b),
    el('span',{class:'hint',style:'flex-basis:100%',text:'Days = working days since the order date (Sundays and office holidays not counted). Green = on time, orange = last day, red = late. Type the team\'s reason in "Why late?".'}))}
function viewDashboard(onlyDisp){
  const R0=rpData(dsh);
  const presets=[['today','Today'],['yesterday','Yesterday'],['week','Last 7 days'],['month','This month'],['lastmonth','Last month'],['year','This year'],['lastyear','Last year'],['custom','Pick dates']];
  const ps=el('select',{id:'ds-p','aria-label':'Period',onchange:e=>{dsh.preset=e.target.value;if(dsh.preset==='custom'&&!dsh.from){dsh.from=R0.f;dsh.to=R0.t}renderAdmin()}},...presets.map(([v,t])=>el('option',{value:v,text:t,selected:dsh.preset===v})));
  const ready=!R0.loading&&!R0.tooLong, D=ready?dashData(R0):null;
  const head=el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:(onlyDisp?'Dispatch · ':'Dashboard · ')+rpLabel(R0.f,R0.t)}),el('div',{class:'row'},ps,
      el('button',{class:'btn',type:'button',text:'Reload',onclick:()=>{rpMonths(R0.f,R0.t).forEach(m=>delete rpCache[m]);renderAdmin()}}))),
    dsh.preset==='custom'?el('div',{class:'form2'},
      el('label',{class:'f',for:'ds-f'},'From',el('input',{id:'ds-f',type:'date',value:dsh.from,max:todayStr,onchange:e=>{dsh.from=e.target.value;renderAdmin()}})),
      el('label',{class:'f',for:'ds-t'},'To',el('input',{id:'ds-t',type:'date',value:dsh.to,max:todayStr,onchange:e=>{dsh.to=e.target.value;renderAdmin()}}))):null,
    onlyDisp?null:el('div',{class:'row'},el('button',{class:'btn primary',type:'button',text:'Download Excel',disabled:!ready,onclick:()=>dashXlsx(D)})));
  if(R0.tooLong)return[head,el('div',{class:'empty',text:'Pick up to 12 months at a time.'})];
  if(!ready)return[head,el('div',{class:'empty',text:'Loading…'})];
  const pc=(a,b)=>b?Math.round(a/b*100)+'%':'';
  const stat=(v,l,sub,cls)=>el('div',{class:'kpi'+(cls?' '+cls:'')},el('span',{text:l}),el('b',{class:'mono',text:String(v)}),sub?el('small',{text:sub}):null);
  const elapsed=D.days.filter(ds=>ds<=todayStr).length||1;
  const kpis=el('div',{class:'kpis'},
    stat(D.total,'Orders placed',D.days.length>1?(D.total/elapsed).toFixed(1)+' per day':''),
    stat(rs(D.sales),'Sales',D.total?'avg '+rs(D.sales/D.total)+' / order':''),
    stat(D.p,'Premium',pc(D.p,D.total)),stat(D.a,'Affordable',pc(D.a,D.total)),
    stat(D.dispatched,'Dispatched',pc(D.dispatched,D.total)+' of orders'),
    stat(D.total-D.dispatched,'Not dispatched','waiting',D.total-D.dispatched?'warnk':''),
    stat(D.print.pieces,'Printed pieces',D.print.orders?D.print.orders+' order nos':''),
    stat(D.print.reprints.length,'Reprints',D.print.damage?D.print.damage+' damage':'',D.print.reprints.length?'warnk':''),
    D.leads?stat(pc(D.total,D.leads),'Conversion',D.leads+' leads'):null);
  const head2=el('div',{class:'panel'},kpis,
    D.os.some(o=>!+o.amount)?el('p',{class:'hint',text:D.os.filter(o=>!+o.amount).length+' orders have no amount written, so sales ₹ is lower than real.'}):null);
  /* sales staff */
  const staffP=el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:'Orders placed by each sales person'}),legend()),
    D.total?hBars(D.per.map(r=>[r.s.name,r.p,r.a]),true):el('div',{class:'empty',text:'No orders in this period.'}),
    el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...['Staff','Leads','Premium','Affordable','Orders','Share','Dispatched','Sales'].map(t=>el('th',{text:t})))),
      el('tbody',{},...D.per.map(r=>el('tr',{},el('th',{text:r.s.name}),...[r.leads||'—',r.p,r.a,r.p+r.a].map(v=>el('td',{class:'mono',text:String(v)})),
        el('td',{class:'mono',text:pc(r.p+r.a,D.total)||'—'}),el('td',{class:'mono',text:r.sent+' / '+(r.p+r.a)}),el('td',{class:'mono',text:rs(r.amt)})))),
      el('tfoot',{},el('tr',{},el('th',{text:'Total'}),...[D.leads||'—',D.p,D.a,D.total,'100%',D.dispatched+' / '+D.total,rs(D.sales)].map(v=>el('td',{class:'mono',text:String(v)})))))));
  /* week-by-week (one month) or month-by-month (longer) — same layout as the order sheet */
  const ks=D.bucketKeys, sub=['P','A','Total'];
  const brow=(name,get)=>{const cells=[];let mp=0,ma=0;ks.forEach(k=>{const x=get(k);mp+=x.p;ma+=x.a;cells.push(x.p,x.a,x.p+x.a)});cells.push(mp,ma,mp+ma);
    return el('tr',{},el('th',{text:name}),...cells.map((v,i)=>el('td',{class:'mono'+(i%3===2?' wt':'')+(i>=ks.length*3?' me':' b'+(Math.floor(i/3)%4)),text:String(v)})))};
  const sumK=k=>D.people.reduce((t,s)=>{const x=D.bk[s.id+'|'+k]||{p:0,a:0};return{p:t.p+x.p,a:t.a+x.a}},{p:0,a:0});
  const bucketP=D.days.length>7?el('div',{class:'panel'},el('h3',{text:D.oneMonth?'Week by week':'Month by month'}),
    el('p',{class:'hint',text:'P = Premium, A = Affordable — same as the monthly order sheet.'}),
    el('div',{class:'scroll'},el('table',{class:'wk'},
      el('thead',{},el('tr',{},el('th',{rowspan:'2',text:'Staff'}),...ks.map((k,j)=>el('th',{colspan:'3',class:'wh h'+(j%4),text:D.bLabel(k)})),el('th',{colspan:'3',class:'wh me-h',text:'Total'})),
        el('tr',{},...[...ks,'t'].flatMap((k,i)=>sub.map(s=>el('th',{class:i===ks.length?'me-h':'h'+(i%4),text:s}))))),
      el('tbody',{},...D.people.map(s=>brow(s.name,k=>D.bk[s.id+'|'+k]||{p:0,a:0}))),
      el('tfoot',{},brow('Total',sumK)))),
    hBars(ks.map(k=>{const x=sumK(k);return[D.oneMonth?WEEKS[k][2]:monLabel(k),x.p,x.a]}),true)):null;
  /* orders over time */
  const cols=D.byMonth?rpMonths(D.f,D.t).map(m=>{const x=D.os.filter(o=>o.date.slice(0,7)===m);const p=x.filter(D.isP).length;return{label:MON[+m.slice(5)-1],p,a:x.length-p,tip:monLabel(m)+': '+p+' premium, '+(x.length-p)+' affordable'}})
    :D.days.map(ds=>{const b=D.byDay[ds]||{p:0,a:0},dt=new Date(ds+'T12:00:00');return{label:String(+ds.slice(8)),p:b.p,a:b.a,sun:dt.getDay()===0,tip:dm(ds)+': '+b.p+' premium, '+b.a+' affordable'}});
  const timeP=D.days.length>1?el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:D.byMonth?'Orders per month':'Orders per day'}),legend()),el('div',{class:'scroll chartscroll'},colChart(cols))):null;
  /* dispatch — filter by staff / status / search, tick right here */
  const nm=id=>(staff.find(s=>s.id===id)||{name:id}).name;
  const dispList=el('div',{class:'displist'});
  /* printed ticks: from the order month up to today, because an order can be printed the month after it came */
  if(onlyDisp){const need=rpMonths(D.f>addDays(todayStr,-120)?D.f:addDays(todayStr,-120),todayStr).filter(m=>!rpCache[m]&&!prnAsked.has(m));if(need.length&&!rpLoading){need.forEach(m=>prnAsked.add(m));setTimeout(()=>rpLoad(need),0)}}
  const PM=prnMap(Object.values(rpCache).flatMap(j=>j.work||[]));
  const drawDisp=()=>{
    const F=dspF, q=F.q.trim().toUpperCase();
    const base=D.os.filter(o=>(!F.staff||o.staffId===F.staff)&&(!q||[o.orderNo,o.customer,o.phone,o.district,o.product].some(v=>String(v||'').toUpperCase().includes(q))));
    const pendN=base.filter(o=>!D.sent(o)).length, doneN=base.length-pendN;
    if(onlyDisp)loadDspDays();const lateN=base.filter(o=>dspLate(o,D.sent(o))).length;
    const toPrint=o=>!D.sent(o)&&!prnOf(PM,o).on,prnWait=o=>!D.sent(o)&&!!prnOf(PM,o).on;
    const rows=base.filter(o=>F.show==='all'||(F.show==='toprint'?toPrint(o):F.show==='printed'?prnWait(o):F.show==='late'?dspLate(o,D.sent(o)):(F.show==='pending')===!D.sent(o))).sort((a,b)=>F.show==='done'?b.date.localeCompare(a.date):a.date.localeCompare(b.date));
    const chip=(on,txt,fn)=>el('button',{type:'button',class:'fchip'+(on?' on':''),text:txt,onclick:fn});
    const staffChips=el('div',{class:'fchips'},chip(!F.staff,'All staff ('+D.os.filter(o=>!D.sent(o)).length+' left)',()=>{F.staff='';drawDisp()}),
      ...D.per.filter(r=>r.p+r.a).map(r=>{const left=r.p+r.a-r.sent;return chip(F.staff===r.s.id,r.s.name+' ('+left+' left)',()=>{F.staff=r.s.id;drawDisp()})}));
    const repB=onlyDisp?el('button',{class:'btn primary',type:'button',text:'📄 Delay report',onclick:()=>{const old=$('#dsp-report');if(old)old.remove();dispList.prepend(dspReport(D,rpLabel(R0.f,R0.t)))}}):null;
    const showChips=el('div',{class:'fchips'},chip(F.show==='pending','Not dispatched ('+pendN+')',()=>{F.show='pending';drawDisp()}),chip(F.show==='toprint','🖨️ Not printed ('+base.filter(toPrint).length+')',()=>{F.show='toprint';drawDisp()}),chip(F.show==='printed','✅ Printed, not sent ('+base.filter(prnWait).length+')',()=>{F.show='printed';drawDisp()}),chip(F.show==='done','Dispatched ('+doneN+')',()=>{F.show='done';drawDisp()}),chip(F.show==='all','All ('+base.length+')',()=>{F.show='all';drawDisp()}),chip(F.show==='late','⚠️ Late ('+lateN+')',()=>{F.show='late';drawDisp()}));
    const qI=el('input',{id:'dsp-q',type:'search',placeholder:'Search order no, customer, phone…',value:F.q,oninput:e=>{F.q=e.target.value;clearTimeout(drawDisp._t);drawDisp._t=setTimeout(()=>{drawDisp();const i=$('#dsp-q');if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length)}},250)}});
    const tickAll=rows.length&&(F.show==='pending'||F.show==='late'||F.show==='printed')?el('button',{class:'btn',type:'button',text:'Tick all '+rows.length+' shown as dispatched',onclick:async e=>{
      if(!confirm('Mark these '+rows.length+' orders as dispatched?'))return;e.target.disabled=true;let ok=0;
      for(const o of rows){if(mgrAccess&&dspLate(o,false)&&!o.delayNote)continue;try{await call('setDispatched',{adminPin,id:o.id,value:true});o.dispatched='TRUE';ok++}catch(x){}}
      toast(ok+' marked dispatched');renderAdmin()}}):null;
    /* one card per order, so nothing needs a sideways swipe: tick + the main things outside, the rest under Details */
    const field=(k,v)=>el('div',{class:'dsp-f'},el('span',{class:'k',text:k}),el('div',{},v));
    const card=o=>{const cb=el('input',{type:'checkbox',class:'bigcb','aria-label':'Dispatched '+(o.orderNo||'')});cb.checked=D.sent(o);
      const mark=on=>{box.classList.toggle('sent',on);cb.nextSibling.textContent=on?'Sent':'Tick'};
      const n=dspAge(o,D.sent(o)),t=dspTarget(o),days=el('span',{class:'dsp-days',style:'color:'+(n>t?'#b42318':D.sent(o)?'var(--muted)':n===t?'#c77700':'var(--ok)'),
        text:D.sent(o)?'took '+n+'d':n+'/'+t+'d'+(n>t?' · '+(n-t)+' late':n===t?' · today':'')});
      const more=el('details',{class:'dsp-more',open:openDsp.has(o.id),ontoggle:e=>{e.target.open?openDsp.add(o.id):openDsp.delete(o.id)}},el('summary',{text:'Details'}),
        field('Order date',dm(o.date)),field('Phone',o.phone?el('a',{href:'tel:'+o.phone,text:o.phone}):'—'),field('District',o.district||'—'),
        field('Amount',+o.amount?rs(+o.amount):'—'),field('Payment',payTxt(o)));
      const box=el('div',{class:'dsp-card'+(D.sent(o)?' sent':'')},
        el('div',{class:'dsp-top'},el('label',{class:'cbwrap'},cb,el('span',{text:D.sent(o)?'Sent':'Tick'})),
          el('div',{class:'dsp-main'},el('div',{class:'dsp-line'},el('b',{class:'mono',text:o.orderNo||'—'}),days),
            el('div',{text:o.customer||'—'}),el('div',{class:'hint',style:'margin:0',text:(o.product||'—')+typeTag(o)+' · '+nm(o.staffId)}),D.sent(o)&&!prnOf(PM,o).on?null:el('div',{style:'margin-top:4px'},prnChip(prnOf(PM,o))))),
        (dspLate(o,D.sent(o))||o.delayNote)?el('div',{class:'dsp-why'},el('span',{class:'k',text:'Why late?'}),dspWhyCell(o,D.sent(o))):null,
        el('div',{class:'dsp-why'},el('span',{class:'k',text:'Tracking'+(o.payment==='cod'?' · COD':o.payment==='prepaid'?' · Prepaid':'')}),trackCell(o,()=>{cb.checked=true;mark(true)})),more);
      cb.onchange=async()=>{if(cb.checked&&mgrAccess&&dspLate(o,false)&&!o.delayNote){cb.checked=false;toast('Type why it is late and tap Save first');return}cb.disabled=true;try{await call('setDispatched',{adminPin,id:o.id,value:cb.checked});o.dispatched=cb.checked?'TRUE':'FALSE';mark(cb.checked);toast(cb.checked?(o.orderNo||'Order')+' dispatched':(o.orderNo||'Order')+' marked not sent')}catch(e){cb.checked=!cb.checked;toast('Could not save.')}cb.disabled=false};
      return box};
    const tbl=rows.length?el('div',{class:'dsp-cards'},...rows.slice(0,400).map(card)):el('div',{class:'empty',text:F.show==='pending'?'Nothing left to dispatch here. ✓':'No orders match.'});
    dispList.replaceChildren(...[onlyDisp?dspTargetBar(drawDisp):null,staffChips,showChips,el('div',{class:'row'},qI,repB,tickAll,el('button',{class:'btn',type:'button',text:'⚡ Quick tracking',onclick:quickTrack}),el('button',{class:'btn',type:'button',text:'📄 Slip photos',onclick:slipReader})),tbl,rows.length>400?el('p',{class:'hint',text:'Showing first 400. Pick a staff or search to narrow.'}):null].filter(Boolean))};
  drawDisp();
  const dispP=el('div',{class:'panel',id:'dispatch'},el('div',{class:'toolbar'},el('h3',{text:'Dispatch'}),legend('Dispatched','Not dispatched')),
    D.total?hBars(D.per.filter(r=>r.p+r.a).map(r=>[r.s.name,r.sent,r.p+r.a-r.sent]),true):el('div',{class:'empty',text:'No orders in this period.'}),
    D.total?dispList:null);
  /* printing (Jaseera's daily work) */
  const P=D.print;
  const printP=el('div',{class:'panel'},el('h3',{text:'Printing'}),
    P.any?el('div',{class:'kpis'},stat(P.pieces,'Pieces printed'),stat(P.orders,'Order nos printed'),stat(P.received,'Orders received'),stat(P.reprints.length,'Reprints','',P.reprints.length?'warnk':''),stat(P.damage,'Damage'),stat(P.washing,'Washing'),
      P.bal?stat(+P.bal.value||0,'Balance to print','on '+dm(P.bal.date)):null):el('div',{class:'empty',text:'No printing work saved in this period.'}),
    P.items.length?el('h3',{class:'sub',text:'Printed by product'}):null,P.items.length?hBars(P.items.map(([c,q])=>[CODE_NAMES[c]||c,q]),false):null,
    D.days.length>1&&Object.keys(P.pDay).length&&!D.byMonth?el('div',{class:'scroll chartscroll'},colChart(D.days.map(ds=>({label:String(+ds.slice(8)),p:P.pDay[ds]||0,a:0,sun:new Date(ds+'T12:00:00').getDay()===0,tip:dm(ds)+': '+(P.pDay[ds]||0)+' printed'})),true)):null,
    P.reprints.length?el('details',{},el('summary',{text:'Reprint order numbers ('+P.reprints.length+')'}),el('p',{class:'hint',text:P.reprints.map(r=>dm(r.date)+' '+r.no).join(' · ')})):null,
    P.remarks.length?el('details',{},el('summary',{text:'Printing remarks ('+P.remarks.length+')'}),el('p',{class:'hint',text:P.remarks.map(r=>dm(r.date)+': '+r.value).join(' · ')})):null);
  const cnt=(key,src)=>{const g={};(src||D.os).forEach(o=>{const k=key(o);if(k)g[k]=(g[k]||0)+(+o.qty||1)});return Object.entries(g).sort((a,b)=>b[1]-a[1]).slice(0,8)};
  const prodP=el('div',{class:'panel'},el('h3',{text:'Top products sold'}),hBars(cnt(o=>{const c=prodCode(o);return c?(CODE_NAMES[c]||c):''},orderLines(D.os)),false));
  const distP=el('div',{class:'panel'},el('h3',{text:'Top districts'}),hBars(cnt(o=>String(o.district||'').trim().toUpperCase()),false));
  const ph={};D.os.forEach(o=>{const k=String(o.phone||'').replace(/\D/g,'').slice(-10);if(k.length>=10)(ph[k]=ph[k]||[]).push(o)});
  const rep=Object.values(ph).filter(l=>visitDays(l)>1);
  const repP=rep.length?el('div',{class:'panel'},el('h3',{text:'Repeat customers ('+rep.length+')'}),el('details',{},el('summary',{text:'Show list'}),el('div',{class:'scroll'},el('table',{},
    el('thead',{},el('tr',{},...['Customer','Phone','Orders','Sales'].map(t=>el('th',{text:t})))),
    el('tbody',{},...rep.sort((a,b)=>b.length-a.length).map(l=>el('tr',{},el('th',{text:l[0].customer||'—'}),el('td',{class:'mono',text:l[0].phone||''}),
      el('td',{class:'mono',text:String(l.length)}),el('td',{class:'mono',text:rs(l.reduce((t,o)=>t+(+o.amount||0),0))})))))))):null;
  /* day grid in the same layout as the MONTH-ODERS sheet: dates across, PREMIUM / AFFORDABLE under each date, staff down */
  const gDays=D.days.length<=62?D.days:[];
  const gc=(v,cls)=>el('td',{class:'mono '+cls,text:v?String(v):''});
  const gridP=gDays.length>1&&D.total?el('div',{class:'panel'},el('h3',{text:(D.oneMonth?'MONTH-ODERS-'+MON[+D.f.slice(5,7)-1].toUpperCase()+'-'+D.f.slice(0,4):'Day by day')}),
    el('p',{class:'hint',text:'Same as the order sheet. Blue = Premium, white = Affordable. Scroll sideways to see all dates.'}),
    el('div',{class:'scroll'},el('table',{class:'sheetg'},
      el('thead',{},el('tr',{},el('th',{class:'stk',text:'DATE'}),...gDays.map(ds=>el('th',{colspan:'2',class:'dh'+(isHoliday(ds)?' hd':''),title:holName(ds),text:D.oneMonth?String(+ds.slice(8)):dm(ds)}))),
        el('tr',{},el('th',{class:'stk'}),...gDays.flatMap(()=>[el('th',{class:'vp'},el('span',{text:'PREMIUM'})),el('th',{class:'va'},el('span',{text:'AFFORDOBLE'}))]))),
      el('tbody',{},...D.people.map(s=>el('tr',{},el('th',{class:'stk',text:s.name.toUpperCase()}),...gDays.flatMap(ds=>{const g=D.grid[s.id+'|'+ds]||{};return[gc(g.p,'cp'),gc(g.a,'ca')]})))),
      el('tfoot',{},el('tr',{},el('th',{class:'stk',text:'TOTAL'}),...gDays.flatMap(ds=>{const b=D.byDay[ds]||{};return[gc(b.p,'cp'),gc(b.a,'ca')]}))))),
    el('details',{},el('summary',{text:'Day list with printing'}),el('div',{class:'scroll'},el('table',{},
      el('thead',{},el('tr',{},el('th',{text:'Date'}),el('th',{text:'Orders'}),el('th',{text:'Premium'}),el('th',{text:'Affordable'}),el('th',{text:'Printed'}))),
      el('tbody',{},...gDays.filter(ds=>ds<=todayStr||D.byDay[ds]).map(ds=>{const dt=new Date(ds+'T12:00:00'),b=D.byDay[ds]||{p:0,a:0};
        return el('tr',{class:isHoliday(ds)?'sun':''},el('th',{},el('span',{class:'mono',text:dm(ds)}),' '+DAYS[dt.getDay()].slice(0,3)+(holidays[ds]?' · '+holidays[ds]:'')),
          el('td',{class:'mono',text:String(b.p+b.a)}),el('td',{class:'mono',text:String(b.p)}),el('td',{class:'mono',text:String(b.a)}),el('td',{class:'mono',text:P.pDay[ds]?String(P.pDay[ds]):'—'}))})))))):null;
  if(onlyDisp)return[head,prnAdminPanel(nm),dispP];
  return[head,viewWeek(),head2,staffLines(),staffOne(R0),staffP,bucketP,gridP,timeP,dispP,printP,el('div',{class:'split'},prodP,distP),repP];
}
/* dashboard: one staff at a time — attendance, hours, overtime, orders/leads, work — for the chosen period */
let dshStaff='';
function staffOne(R0){
  const B=rpBuild(R0);
  const people=[...staff].sort(byOrder).filter(s=>s.active!==false||R0.att.some(r=>r.staffId===s.id)||R0.orders.some(o=>o.staffId===s.id)||R0.work.some(w=>w.staffId===s.id));
  if(!people.length)return null;
  if(!people.some(s=>s.id===dshStaff))dshStaff=people[0].id;
  const s=people.find(x=>x.id===dshStaff);
  const chips=el('div',{class:'fchips'},...people.map(x=>el('button',{type:'button',class:'fchip'+(x.id===dshStaff?' on':''),text:x.name,onclick:()=>{dshStaff=x.id;renderAdmin()}})));
  const stat=(v,l,sub,cls)=>el('div',{class:'kpi'+(cls?' '+cls:'')},el('span',{text:l}),el('b',{class:'mono',text:String(v)}),sub?el('small',{text:sub}):null);
  const att=R0.att.filter(r=>r.staffId===s.id), byDay={};att.forEach(r=>byDay[r.date]=r);
  const past=R0.days.filter(ds=>ds<todayStr&&!isHoliday(ds));
  const absent=past.filter(ds=>!byDay[ds]).length;
  let mins=0,ot=0,full=0,half=0;att.forEach(r=>{if(r.status==='leave'||r.status==='wfh')return;const a=inMin(r.in,r.date),b=toMin(r.out);if(a!=null&&b!=null){mins+=b-a;b-a>=360?full++:half++}ot+=otMin(r)});
  const A=B.att.find(x=>x.s.id===s.id)||{present:0,wfh:0,leave:0,late:0,early:0,noOut:0};
  const attK=el('div',{class:'kpis'},stat(A.present,'Came',full+' full · '+half+' half'),stat(A.wfh,'Work from home'),stat(A.leave,'Leave'),stat(absent,'Absent','no IN, not leave',absent?'warnk':''),
    stat(A.late,'Late',A.late?'gave a reason':'',A.late?'warnk':''),stat(A.early,'Left early','',A.early?'warnk':''),stat(fmtMin(mins)||'0h 00m','Hours worked',(full+half)?'avg '+fmtMin(Math.round(mins/(full+half)))+' / day':''),
    stat(ot?fmtMin(ot):'—','Overtime','beyond '+adminMinH+' h a day'),A.noOut?stat(A.noOut,'No OUT','fix in Register','warnk'):null);
  const S=B.sales.find(x=>x.s.id===s.id);
  const os=R0.orders.filter(o=>o.staffId===s.id), sent=os.filter(o=>String(o.dispatched).toUpperCase()==='TRUE').length;
  const salesK=S&&(S.n||S.leads||s.sales)?el('div',{},el('h3',{class:'sub',text:'Sales'}),el('div',{class:'kpis'},stat(S.n,'Orders',S.p+' premium · '+S.a+' affordable'),stat(rs(S.amt),'Sales',S.n?'avg '+rs(S.amt/S.n):''),
    stat(S.leads||'—','Leads'),S.leads?stat(Math.round(S.n/S.leads*100)+'%','Conversion'):null,stat(sent+' / '+S.n,'Dispatched','',S.n-sent?'warnk':''),
    stat(past.length?(S.n/Math.max(1,past.filter(ds=>byDay[ds]&&byDay[ds].status!=='leave').length)).toFixed(1):'—','Orders per working day')),
    S.prods.length?el('p',{class:'hint',text:'Products: '+S.prods.slice(0,10).map(x=>(CODE_NAMES[x.c]||x.c).toLowerCase()+' '+x.q).join(', ')}):null):null;
  const W=B.work.find(x=>x.s.id===s.id);
  const workK=W&&W.totals.some(t=>t.total)?el('div',{},el('h3',{class:'sub',text:'Work done'}),el('div',{class:'kpis'},...W.totals.filter(t=>t.total&&t.t.kind!=='text').map(t=>stat(t.total,t.t.name,t.parts?t.parts.slice(0,4).map(([c,q])=>c.toLowerCase()+' '+q).join(', '):''))),
    W.missing.length?el('p',{class:'hint',text:'Came but saved no work on: '+W.missing.map(dm).join(', ')}):null,
    ...W.totals.filter(t=>t.notes&&t.notes.length).map(t=>el('details',{},el('summary',{text:t.t.name+' ('+t.notes.length+')'}),el('p',{class:'hint',text:t.notes.map(([d,v])=>dm(d)+': '+v).join(' · ')})))):null;
  const wk={};R0.work.filter(w=>w.staffId===s.id&&w.value!=='').forEach(w=>{const t=tasks.find(x=>x.id===w.taskId);if(!t||t.kind==='text')return;const v=t.kind==='yesno'?(w.value==='TRUE'?'✓':''):(t.kind==='colours'||t.kind==='items')?colTotal(w.value):w.value;if(v!==''&&v!==0)(wk[w.date]=wk[w.date]||[]).push(t.name+' '+v)});
  const rows=R0.days.filter(ds=>ds<=todayStr).slice().reverse().map(ds=>{const dt=new Date(ds+'T12:00:00'),r=byDay[ds],n=os.filter(o=>o.date===ds).length;let st,cls='',hrs='',o='';
    if(!r){st=isHoliday(ds)?(holidays[ds]||'Sunday'):ds===todayStr?'Not in yet':'Absent';cls=isHoliday(ds)||ds===todayStr?'c-hrs':'flag'}
    else if(r.status==='leave')st='Leave';else if(r.status==='wfh')st='Work from home';
    else{const a=inMin(r.in,r.date),b=toMin(r.out);st=t12(r.in)+' – '+(r.out?t12(r.out):'no OUT');if(a!=null&&b!=null){hrs=fmtMin(b-a)+(b-a<360?' (half)':'')}else if(ds!==todayStr)cls='flag';const x=otMin(r);if(x)o=fmtMin(x)}
    const why=r?[r.lateReason?'Late: '+r.lateReason:'',r.earlyReason?'Early: '+r.earlyReason:'',r.note||''].filter(Boolean).join(' · '):'';
    return el('tr',{class:isHoliday(ds)?'sun':''},el('th',{},el('span',{class:'mono',text:dm(ds)}),' '+DAYS[dt.getDay()].slice(0,3)),el('td',{class:'mono '+cls,text:st}),el('td',{class:'mono',text:hrs}),
      el('td',{class:'mono',style:o?'color:#0a7a3d;font-weight:600':'',text:o}),el('td',{class:'mono',text:n?String(n):''}),el('td',{class:'c-hrs',text:(wk[ds]||[]).join(', ')}),el('td',{class:'c-hrs',text:why}))});
  const dayT=el('details',{open:R0.days.length<=7},el('summary',{text:'Day by day'}),el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...['Date','In – Out','Hours','OT','Orders','Work','Reason / note'].map(t=>el('th',{text:t})))),el('tbody',{},...rows))));
  return el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:'Each staff · '+s.name}),el('span',{class:'c-hrs',text:catOf(s)+(s.active===false?' · not on check-in':'')})),
    chips,el('h3',{class:'sub',text:'Attendance'}),attK,salesK,workK,dayT);
}
function dashXlsx(D){
  if(typeof XLSX==='undefined'){toast('Excel tool did not load. Check the internet and reload.');return}
  const wb=XLSX.utils.book_new(), label=D.oneMonth?MON[+D.f.slice(5,7)-1].toUpperCase()+'-'+D.f.slice(0,4):D.f+'_to_'+D.t;
  const title='MONTH-ODERS-'+label, days=D.days, n=days.length;
  /* sheet 1: same layout as the order sheet */
  const r2=['DATE'],r3=[''];days.forEach(ds=>{r2.push(D.oneMonth?+ds.slice(8):dm(ds),'');r3.push('PREMIUM','AFFORDABLE')});
  const rows=[[title],r2,r3];
  D.people.forEach(s=>{const r=[s.name.toUpperCase()];days.forEach(ds=>{const g=D.grid[s.id+'|'+ds];r.push(g&&g.p?g.p:'',g&&g.a?g.a:'')});rows.push(r)});
  const tr=['TOTAL'];days.forEach(ds=>{const b=D.byDay[ds];tr.push(b&&b.p?b.p:'',b&&b.a?b.a:'')});rows.push(tr);
  rows.push([],[]);const ws0=rows.length,ks=D.bucketKeys;
  rows.push(['',...ks.flatMap(k=>[(D.oneMonth?WEEKS[k][2]:monLabel(k)).toUpperCase(),'','']),'TOTAL','','']);
  rows.push(['',...[...ks,'t'].flatMap(()=>['PREMIUM','AFFORDABLE','TOTAL'])]);
  const wr=(name,get)=>{const r=[name];let mp=0,ma=0;ks.forEach(k=>{const x=get(k);mp+=x.p;ma+=x.a;r.push(x.p,x.a,x.p+x.a)});r.push(mp,ma,mp+ma);return r};
  D.people.forEach(s=>rows.push(wr(s.name.toUpperCase(),k=>D.bk[s.id+'|'+k]||{p:0,a:0})));
  rows.push(wr('TOTAL',k=>D.people.reduce((t,s)=>{const x=D.bk[s.id+'|'+k]||{p:0,a:0};return{p:t.p+x.p,a:t.a+x.a}},{p:0,a:0})));
  const ws=XLSX.utils.aoa_to_sheet(rows);
  ws['!merges']=[{s:{r:0,c:0},e:{r:0,c:Math.max(1,n*2)}},...days.map((_,i)=>({s:{r:1,c:1+i*2},e:{r:1,c:2+i*2}})),...[...ks,'t'].map((_,i)=>({s:{r:ws0,c:1+i*3},e:{r:ws0,c:3+i*3}}))];
  ws['!cols']=[{wch:12},...Array(n*2).fill({wch:5})];XLSX.utils.book_append_sheet(wb,ws,'ORDERS');
  const add=(name,aoa)=>{const s=XLSX.utils.aoa_to_sheet(aoa);s['!cols']=(aoa[0]||[]).map((_,i)=>({wch:i?14:22}));XLSX.utils.book_append_sheet(wb,s,name)};
  add('SALES STAFF',[['STAFF','LEADS','PREMIUM','AFFORDABLE','ORDERS','DISPATCHED','NOT DISPATCHED','SALES'],...D.per.map(r=>[r.s.name,r.leads,r.p,r.a,r.p+r.a,r.sent,r.p+r.a-r.sent,r.amt]),['TOTAL',D.leads,D.p,D.a,D.total,D.dispatched,D.total-D.dispatched,D.sales]]);
  const nm=id=>(staff.find(s=>s.id===id)||{name:id}).name;
  add('ALL ORDERS',[['DATE','STAFF','ORDER NO','CUSTOMER','PHONE','DISTRICT','PINCODE','PRODUCT','TYPE','QTY','AMOUNT','DISPATCHED'],...D.os.slice().sort((a,b)=>a.date.localeCompare(b.date)).map(o=>[o.date,nm(o.staffId),o.orderNo||'',o.customer||'',o.phone||'',o.district||'',o.pincode||'',o.product||'',typeTxt(o).toUpperCase(),+o.qty||1,+o.amount||0,D.sent(o)?'YES':'NO'])]);
  const P=D.print;
  add('PRINTING',[['ITEM','COUNT'],['PIECES PRINTED',P.pieces],['ORDER NOS PRINTED',P.orders],['ORDERS RECEIVED',P.received],['REPRINTS',P.reprints.length],['DAMAGE',P.damage],['WASHING',P.washing],['BALANCE TO PRINT (LATEST)',P.bal?+P.bal.value||0:''],[],['PRODUCT','PIECES PRINTED'],...P.items.map(([c,q])=>[CODE_NAMES[c]||c,q]),[],['DATE','REPRINT ORDER NO'],...P.reprints.map(r=>[r.date,r.no])]);
  add('PRINTED BY DAY',[['DATE','PIECES PRINTED'],...days.filter(ds=>P.pDay[ds]).map(ds=>[ds,P.pDay[ds]])]);
  saveFile('COUPLO_DASHBOARD_'+(D.f===D.t?D.f:D.f+'_to_'+D.t)+'.xlsx',XLSX.write(wb,{bookType:'xlsx',type:'array'}),XLSXT);
}

/* ---------- admin: product list ---------- */
function viewProducts(){
  const cnt={};orderLines(adminOrders).forEach(o=>{const k=o.type+'|'+pkey(o.product);cnt[k]=(cnt[k]||0)+1});
  const block=(type,title)=>{const list=products.filter(p=>p.type===type);
    return el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:title+' ('+list.length+')'}),el('button',{class:'btn',type:'button',text:'+ Add '+title.toLowerCase()+' product',onclick:()=>editProduct({type})})),
      list.length?el('div',{},...list.map(p=>el('div',{class:'staffrow'},
        el('div',{},el('div',{style:'font-weight:600',text:p.name+(p.active===false?' (hidden)':'')}),el('div',{class:'meta',text:(+p.price?rs(+p.price)+' · ':'⚠ No price · ')+(cnt[type+'|'+pkey(p.name)]||0)+' orders this month'})),
        el('button',{class:'btn',type:'button',text:'Edit',onclick:()=>editProduct(p)})))):el('div',{class:'empty',text:'No products yet.'}))};
  return[el('p',{class:'hint',text:'Sales staff choose from this list when they make an order. Hide a product instead of deleting it if old orders use it.'}),
    el('div',{class:'split'},block('premium','Premium'),block('affordable','Affordable'))];
}
function editProduct(p){
  const nm=el('input',{id:'p-nm',type:'text',value:p.name||'',placeholder:'e.g. FULL ROMBER',style:'text-transform:uppercase'});
  const ty=el('select',{id:'p-ty'},el('option',{value:'premium',text:'Premium',selected:p.type!=='affordable'}),el('option',{value:'affordable',text:'Affordable',selected:p.type==='affordable'}));
  const od=el('input',{id:'p-od',type:'number',value:p.order&&p.order!==999?p.order:'',placeholder:'1, 2, 3…'});
  const pz=el('input',{id:'p-pz',type:'number',inputmode:'numeric',value:p.price||'',placeholder:'Selling price ₹ (sales staff cannot change it)'});
  const ac=el('select',{id:'p-ac'},el('option',{value:'1',text:'Shown in order form',selected:p.active!==false}),el('option',{value:'0',text:'Hidden (not sold now)',selected:p.active===false}));
  const save=async()=>{if(!nm.value.trim()){toast('Enter the product name.');return}
    try{const j=await call('saveProduct',{adminPin,product:{id:p.id,name:nm.value,type:ty.value,price:pz.value,order:od.value,active:ac.value==='1'}});products=j.products;closeOv();toast('Saved');renderAdmin()}catch(e){toast('Could not save: '+e.message)}};
  const del=p.id?el('button',{class:'btn danger',type:'button',text:'Delete',onclick:async()=>{if(del.dataset.sure!=='1'){del.dataset.sure='1';del.textContent='Tap again to delete';return}
    try{const j=await call('deleteProduct',{adminPin,id:p.id});products=j.products;closeOv();toast('Deleted');renderAdmin()}catch(e){toast('Could not delete.')}}}):null;
  openOv(el('h2',{text:p.id?'Edit product':'Add product'}),el('label',{class:'f',for:'p-nm'},'Product name',nm),el('label',{class:'f',for:'p-ty'},'Type',ty),
    el('label',{class:'f',for:'p-pz'},'Price ₹ (fixed in the order form)',pz),el('label',{class:'f',for:'p-od'},'Order in the list',od),el('label',{class:'f',for:'p-ac'},'Show',ac),
    el('div',{class:'row'},el('button',{class:'btn primary',type:'button',text:'Save',onclick:save}),del,el('button',{class:'btn',type:'button',text:'Cancel',onclick:closeOv})));
}

/* ---------- staff portal (#me): each staff logs in with name + PIN ---------- */
let me=null;
try{me=JSON.parse(LS.get('couplo_me')||'null')}catch(e){me=null}
let portalTab='auto', portalMonth=null, myTasks=[], myWork=[], workDate=null, hrDate=null;

/* ===================== WEEKLY ARENA (Nov 2026) ===================== */
const SEC_LABEL={Sales:'Sales',Design:'Design',Printing:'Production',Media:'Media',Accounts:'Accounts'};
const CONCEPTS=['Customer review','Unboxing','Name printing','Offer','How to order','Styling','Behind the scenes','Other'];
const medal=i=>i===0?'🥇':i===1?'🥈':i===2?'🥉':String(i+1);
const ptsTxt=p=>(p>0?'+':'')+p;
function ring(pct,big,sub,col){const r=34,C=2*Math.PI*r,p=Math.max(0,Math.min(1,pct||0));
  return svgBox('<svg viewBox="0 0 88 88" width="88" height="88"><circle cx="44" cy="44" r="'+r+'" fill="none" stroke="var(--sunk)" stroke-width="9"/><circle cx="44" cy="44" r="'+r+'" fill="none" stroke="'+(col||'var(--accent)')+'" stroke-width="9" stroke-linecap="round" stroke-dasharray="'+C.toFixed(1)+'" stroke-dashoffset="'+(C*(1-p)).toFixed(1)+'" transform="rotate(-90 44 44)"/><text x="44" y="46" text-anchor="middle" font-size="17" font-weight="700" fill="var(--ink)">'+big+'</text><text x="44" y="61" text-anchor="middle" font-size="9.5" fill="var(--muted)">'+(sub||'')+'</text></svg>',big+' '+(sub||''))}
function bar(n,t,col){const p=t?Math.min(100,Math.round(n/t*100)):0;return el('div',{style:'height:10px;background:var(--sunk);border-radius:6px;overflow:hidden;margin:6px 0'},el('div',{style:'height:100%;width:'+p+'%;background:'+(col||'var(--accent)')+';border-radius:6px'}))}
const wkLabel=w=>dm(w.from)+' – '+dm(w.to);
let arenaPeriod='week';
const perWord=A=>A.period==='month'?'month':'week';
const monFull=m=>MON[+m.slice(5)-1]+" "+m.slice(0,4);
function periodSeg(onChange){return el('div',{class:'seg',role:'group','aria-label':'Week or month'},...[['week','This week'],['month','This month']].map(([v,t])=>el('button',{type:'button',class:'segbtn'+(arenaPeriod===v?' on':''),'aria-pressed':String(arenaPeriod===v),text:t,onclick:()=>{arenaPeriod=v;onChange()}})))}
function arenaTeam(A){const t=A.team;
  const mo=A.period==='month';
  return el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:'🏆 Arena · '+(mo?monFull(A.month):wkLabel(A.week))})),
    mo?el('div',{class:'stats'},el('div',{},el('b',{class:'mono',text:t.month+' / '+t.monthTarget}),el('span',{text:'Team orders this month'})),el('div',{},el('b',{class:'mono',text:String(Math.max(0,t.monthTarget-t.month))}),el('span',{text:'Left for the month'})),el('div',{},el('b',{class:'mono',text:String(t.daysLeft)}),el('span',{text:'Working days left'})))
      :el('div',{class:'stats'},el('div',{},el('b',{class:'mono',text:t.week+' / '+t.weekTarget}),el('span',{text:'Team orders this week'})),el('div',{},el('b',{class:'mono',text:t.month+' / '+t.monthTarget}),el('span',{text:'Team orders this month'})),el('div',{},el('b',{class:'mono',text:String(Math.max(0,t.weekTarget-t.week))}),el('span',{text:'Left for the week'}))),
    mo?bar(t.month,t.monthTarget,t.month>=t.monthTarget?'var(--ok)':'var(--c-aff)'):bar(t.week,t.weekTarget,t.week>=t.weekTarget?'var(--ok)':'var(--c-aff)'))}
function arenaBoardList(A,meId,admin){
  const open={};
  const box=el('div',{class:'panel'},el('h3',{text:'Leaderboard · points this '+perWord(A)}));
  const list=el('div');
  const draw=()=>list.replaceChildren(...A.board.map((r,i)=>{
    const mine=r.id===meId, top=A.board[0]&&A.board[0].pts>0?A.board[0].pts:1;
    const head=el('button',{type:'button',class:'staffrow',style:'width:100%;display:flex;align-items:center;gap:10px;padding:10px;border:1px solid var(--line);border-radius:10px;background:'+(mine?'var(--accent-soft)':'var(--surface)')+';margin-bottom:6px;text-align:left;cursor:pointer;color:var(--ink)',onclick:()=>{open[r.id]=!open[r.id];draw()}},
      el('span',{style:'font-size:20px;width:30px;text-align:center',text:r.pts>0?medal(i):String(i+1)}),
      el('div',{style:'flex:1;min-width:0'},el('div',{style:'font-weight:600',text:r.name+(mine?' (you)':'')}),el('div',{class:'hint',style:'margin:0',text:SEC_LABEL[r.section]+(r.section==='Sales'?' · '+r.month+'/'+r.target+' orders this month':'')}),
        el('div',{style:'height:6px;background:var(--sunk);border-radius:4px;margin-top:4px;overflow:hidden'},el('div',{style:'height:100%;width:'+Math.max(0,Math.round(r.pts/top*100))+'%;background:var(--accent)'}))),
      el('b',{class:'mono',style:'font-size:18px',text:String(r.pts)}));
    const lines=(open[r.id]&&(admin||mine||true))?el('div',{style:'margin:-2px 0 10px 40px'},...(r.lines.length?r.lines.slice().sort((a,b)=>a.date.localeCompare(b.date)).map(l=>el('div',{class:'hint',style:'margin:2px 0;display:flex;gap:8px'},el('span',{class:'mono',text:dm(l.date)}),el('span',{style:'flex:1',text:l.why}),el('b',{class:'mono',style:'color:'+(l.pts<0?'#B3261E':'var(--ok)'),text:ptsTxt(l.pts)}))):[el('div',{class:'hint',text:'No points yet this '+perWord(A)+'. Normal work = 0; points come for work above normal.'})])):null;
    return el('div',{},head,lines)}));
  draw();box.append(list);return box}
/* 💰 Weekly prize (Dec 2026): best sales person each week (Mon–Sun) + prize money for everyone who reaches the minimum orders.
   One customer on one day = one order. The money is added to the salary by itself (weeklyBonus), so nothing is marked as paid here. */
function arenaPrize(A,reload){
  const P=A.prize;
  if(!P)return el('div',{class:'panel'},el('h3',{text:'💰 Weekly prize'}),el('p',{class:'hint',text:'Update the sheet script (Code.gs) and deploy it to switch on the weekly prize.'}));
  if(!P.amount)P.amount=PRIZE_DEF.amount;
  const amt=rs(P.amount);
  const cur=P.weeks[0],past=P.weeks.slice(1);
  const wl=w=>dm(w.from)+' – '+dm(w.to);
  /* first week: only orders from 1 Dec count; weeks before that are not in the offer */
  const decO=(rpCache[PRIZE_START.slice(0,7)]||{}).orders||[];
  past.filter(w=>w.from<PRIZE_START).forEach(w=>w.rows.forEach(r=>{r.wins=w.to>=PRIZE_START&&prizeCount(decO.filter(o=>o.staffId===r.id),PRIZE_START,w.to)>=P.min}));
  const inSal=w=>'added to '+MON[+w.to.slice(5,7)-1]+' salary';
  const row=(r,i,w)=>el('div',{style:'display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--line);flex-wrap:wrap'},
    el('span',{style:'font-size:20px;width:28px;text-align:center',text:r.orders?medal(i):String(i+1)}),
    el('div',{style:'flex:1;min-width:150px'},el('div',{style:'font-weight:600',text:r.name+(r.best?' ⭐ Best':'')}),
      el('div',{class:'hint',style:'margin:0',text:r.orders+' orders · '+rs(r.sales)+(r.orders?' · '+Math.round(r.premium/r.orders*100)+'% premium':'')}),
      w.current?bar(r.orders,P.min,r.orders>=P.min?'var(--ok)':'var(--accent)'):null),
    w.current?el('b',{class:'mono',style:'white-space:nowrap',text:r.orders>=P.min?'🏆 '+r.orders+'/'+P.min:(P.min-r.orders)+' more'})
      :r.wins?el('div',{style:'display:flex;gap:6px;align-items:center;flex-wrap:wrap'},el('b',{style:'color:var(--ok)',text:'🏆 '+amt+' · '+inSal(w)})):el('span',{class:'hint',style:'margin:0',text:w.from<PRIZE_START?'before the offer':'below '+P.min}));
  const curBox=el('div',{},el('h3',{class:'sub',text:'This week · '+wl(cur)}),...cur.rows.map((r,i)=>row(r,i,cur)));
  const pastBox=el('details',{open:past.some(w=>w.rows.some(r=>r.wins))},el('summary',{text:'Past weeks'}),
    ...past.map(w=>{const winners=w.rows.filter(r=>r.wins),best=w.rows.find(r=>r.best);
      return el('div',{style:'margin:10px 0'},el('div',{style:'font-weight:600',text:wl(w)+(best?' · ⭐ '+best.name+' ('+best.orders+')':' · no orders')}),
        winners.length?el('div',{},...winners.map(r=>row(r,w.rows.indexOf(r),w))):el('p',{class:'hint',style:'margin:2px 0',text:w.to<PRIZE_START?'Before the offer (it started on 1 Dec 2026).':'Nobody reached '+P.min+' orders'+(w.from<PRIZE_START?' (counted from 1 Dec)':'')+'.'}))}));
  return el('div',{class:'panel',style:'border:2px solid var(--accent)'},el('h3',{text:'💰 Weekly prize · '+P.min+' orders a week'}),
    el('p',{class:'hint',text:'Prize: '+amt+' · '+(P.who==='top'?'only the best sales person, if they reach '+P.min:'everyone who reaches '+P.min+' orders')+'. Week = Monday to Sunday; one customer on one day = one order. The money goes into the Bonus column of the salary by itself. Change it in Arena rules below.'}),
    curBox,pastBox)}
function arenaMine(A,meId){
  const r=A.board.find(x=>x.id===meId);if(!r)return el('div',{class:'panel'},el('p',{class:'hint',text:'You are not in the Arena yet. Ask admin to set your section.'}));
  const rank=A.board.indexOf(r);
  const kids=[el('div',{style:'display:flex;gap:16px;align-items:center;flex-wrap:wrap'},
    el('div',{},el('div',{class:'hint',style:'margin:0',text:'My points this '+perWord(A)}),el('div',{style:'font:700 34px var(--f-display)',text:String(r.pts)}),el('div',{class:'hint',style:'margin:0',text:'Rank '+medal(rank)+' of '+A.board.length})),
    r.section==='Sales'?ring(r.month/r.target,String(r.month),'of '+r.target,r.month>=r.target?'var(--ok)':'var(--accent)'):null,
    r.section==='Sales'?el('div',{},el('div',{style:'font-weight:600',text:r.left?r.left+' orders left this month':'🔥 Incentive zone: '+r.incentive+' above target'}),el('div',{class:'hint',style:'margin:2px 0',text:r.left?'Need ~'+r.perDay+' orders a day ('+A.team.daysLeft+' working days left)':'Every order now counts for incentive.'}),el('div',{class:'hint',style:'margin:0',text:'This week: '+r.week+' orders'+(r.conv!=null?' · conversion '+r.conv+'%':'')}),r.prizeMin?el('div',{style:'font-weight:600;margin-top:4px;color:'+(r.prizeWeek>=r.prizeMin?'var(--ok)':'var(--ink)'),text:r.prizeWeek>=r.prizeMin?'💰 Weekly prize reached: '+r.prizeWeek+' orders this week!':'💰 Weekly prize: '+r.prizeWeek+' / '+r.prizeMin+' orders this week ('+(r.prizeMin-r.prizeWeek)+' more)'}):null):null)];
  return el('div',{class:'panel'},...kids)}

/* ---- staff: media (Rahila) ---- */
function arenaMedia(d,reload){
  const td=ymd(new Date());
  const ds=el('select',{id:'md-d','aria-label':'Date'},...[0,1,2].map(i=>{const x=addDays(td,-i);return el('option',{value:x,text:(i?i===1?'Yesterday':'2 days ago':'Today')+' · '+dm(x)})}));
  const pr=el('select',{id:'md-p'},el('option',{value:'',text:'— Product —'}),...(products||[]).filter(p=>p.active!==false).map(p=>el('option',{value:p.name,text:p.name})));
  const cp=el('select',{id:'md-c'},...CONCEPTS.map(c=>el('option',{value:c,text:c})));
  const tt=el('input',{id:'md-t',type:'text',placeholder:'Short name (optional)',autocomplete:'off'});
  const save=el('button',{class:'btn primary',type:'button',text:'+ Video done',onclick:async()=>{save.disabled=true;try{await call('mediaAdd',{staffId:me.id,pin:me.pin,date:ds.value,product:pr.value,concept:cp.value,title:tt.value});toast('Saved — waiting for admin approval');reload()}catch(e){toast(e.message);save.disabled=false}}});
  const today=(d.media||[]).filter(m=>m.date===td);
  const st={pending:['Pending','chip none'],approved:['Approved','chip in'],reedit:['Re-edit','chip miss']};
  const rows=(d.media||[]).map(m=>{const li=el('input',{type:'url',placeholder:'Instagram link (after posting)',value:m.igLink||'',style:'flex:1;min-width:0'});
    return el('div',{style:'border:1px solid var(--line);border-radius:10px;padding:10px;margin-bottom:8px'},
      el('div',{style:'display:flex;justify-content:space-between;gap:8px;align-items:center'},el('div',{},el('b',{text:dm(m.date)+' · '+[m.product,m.concept].filter(Boolean).join(' · ')}),m.title?el('div',{class:'hint',style:'margin:0',text:m.title}):null),el('span',{class:(st[m.status]||st.pending)[1],text:(st[m.status]||st.pending)[0]+(+m.reedits?' · re-edit ×'+m.reedits:'')})),
      el('div',{style:'display:flex;gap:6px;margin-top:8px'},li,el('button',{class:'btn',type:'button',text:'Save link',onclick:async()=>{try{await call('mediaLink',{staffId:me.id,pin:me.pin,id:m.id,igLink:li.value});toast('Link saved')}catch(e){toast(e.message)}}})))});
  return[el('div',{class:'panel'},el('h3',{text:'🎬 My videos · today '+today.filter(m=>m.status==='approved').length+' approved / '+today.length+' added (minimum 2)'}),
      el('div',{class:'form2'},el('label',{class:'f',for:'md-d'},'Date',ds),el('label',{class:'f',for:'md-p'},'Product',pr),el('label',{class:'f',for:'md-c'},'Concept',cp),el('label',{class:'f',for:'md-t'},'Name',tt)),
      el('p',{class:'hint',text:'Post the video in the WhatsApp group with the same name. Admin marks Approved or Re-edit here. Only approved videos count. After posting a reel or post on Instagram, paste its link. Stories are not needed.'}),save),
    el('div',{class:'panel'},el('h3',{text:'Last 30 days'}),rows.length?el('div',{},...rows):el('div',{class:'empty',text:'No videos yet.'}))]}

/* ---- Print checklist ----
   Jaseera ticks each order as Printed. The ticks are kept in her daily work "PRINTED ORDER NOs", so numbers typed there count too
   and nothing is entered twice. Dispatch reads the same list for its Not printed / Printed, not sent filters. */
const PRN_TASK='printed-orders',PRN_RE=/([A-Z]{2,5})\s*0*(\d{1,4})\s*([A-F])?(?![A-Z0-9])/g;
const prnNos=v=>[...String(v||'').toUpperCase().matchAll(PRN_RE)].map(m=>({base:m[1]+m[2],sfx:m[3]||'',raw:m[0]}));
function prnMap(work){const M={};(work||[]).filter(w=>w.taskId===PRN_TASK).forEach(w=>prnNos(w.value).forEach(x=>{const e=M[x.base]=M[x.base]||{};if(!e[x.sfx]||w.date<e[x.sfx])e[x.sfx]=w.date}));return M}
/* {on:date printed, part:'A'} — an order with no A/B in its number needs the number itself, or both A and B */
function prnOf(M,o){const k=prnNos(o.orderNo)[0];if(!k)return{on:'',part:''};const e=M[k.base];if(!e)return{on:'',part:''};
  if(k.sfx)return{on:e[k.sfx]||e['']||'',part:''};
  if(e[''])return{on:e[''],part:''};
  const ks=Object.keys(e).sort();return ks.length>1?{on:ks.map(x=>e[x]).sort().pop(),part:''}:{on:'',part:ks[0]}}
const prnChip=r=>r.on?el('span',{class:'chip in',text:'🖨️ Printed '+dm(r.on)}):el('span',{class:'chip none',text:r.part?'Part printed ('+r.part+')':'Not printed'});
let prnWork=[],prnToday='',prnSync=0,prnF={show:'todo',q:'',day:'today',prod:''},prnAF={show:'printed',q:'',day:'today',prod:''},prnPend=new Map(),prnTimer=null,prnBusy=Promise.resolve();
const prnPut=(month,rows)=>{prnWork=prnWork.filter(w=>w.date.slice(0,7)!==month).concat(rows||[])};
async function prnLoad(){const now=new Date(),a=ymOf(now),b=ymOf(new Date(now.getFullYear(),now.getMonth()-1,1));
  const [x,y]=await Promise.all([a,b].map(m=>call('myData',{staffId:me.id,pin:me.pin,month:m})));
  prnWork=[];prnPut(a,x.work);prnPut(b,y.work);prnToday=x.today;prnSync=Date.now()}
const prnSaveDay=async(date,value)=>{const j=await call('saveMyWork',{staffId:me.id,pin:me.pin,date,items:[{taskId:PRN_TASK,value}]});prnPut(date.slice(0,7),j.work);if(portalMonth===date.slice(0,7))myWork=j.work};
/* ticks made close together go to the sheet in one save */
function prnFlush(redraw){clearTimeout(prnTimer);prnBusy=prnBusy.then(async()=>{
  if(!prnPend.size)return;const batch=[...prnPend.values()];prnPend=new Map();
  try{
    if(Date.now()-prnSync>45000||prnToday!==ymd(new Date()))await prnLoad();
    const add=batch.filter(x=>x.on&&!prnOf(prnMap(prnWork),x.o).on),off=batch.filter(x=>!x.on);
    if(add.length){const cur=(prnWork.find(w=>w.taskId===PRN_TASK&&w.date===prnToday)||{}).value||'',v=[cur.trim().replace(/,\s*$/,''),...add.map(x=>x.o.orderNo.trim())].filter(Boolean).join(', ');
      if(v.length>490)throw new Error('Today\'s printed list is full. Tell the admin.');await prnSaveDay(prnToday,v)}
    for(const x of off){const k=prnNos(x.o.orderNo)[0],hit=n=>n.base===k.base&&(!k.sfx||n.sfx===k.sfx||!n.sfx);
      for(const w of prnWork.filter(w=>w.taskId===PRN_TASK&&prnNos(w.value).some(hit))){
        if(w.date<addDays(prnToday,-3))throw new Error(x.o.orderNo+' was printed on '+dm(w.date)+'. Ask the admin to change older days.');
        await prnSaveDay(w.date,w.value.split(/[,\n]+/).map(t=>t.trim()).filter(t=>t&&!prnNos(t).some(hit)).join(', '))}}
    toast(add.length?(add.length===1?add[0].o.orderNo:add.length+' orders')+' marked printed':off.length?'Tick removed':'Saved')
  }catch(e){toast('Not saved: '+e.message)}
  redraw()})}
const prnState=(M,o)=>{const p=prnPend.get(o.id);return p?{on:p.on?(prnToday||todayStr):'',part:'',wait:true}:prnOf(M,o)};
/* ---- orders + pieces ----
   A piece = something that is printed: romber, T-shirt, turkey, cap. Bows, shorts, socks, extra printing, shipping… are not pieces; skirts are hand work. */
const PRN_KINDS=[['HALF','Half romber'],['FULL','Full romber'],['PANT','Pant romber'],['T SHIRT','T-shirt'],['TURKEY','Turkey'],['CAP','Cap'],['OTHER','Other'],['SKIRT','Skirt']];
function prnKind(l){const p=pkey(l.product);if(!p)return'';
  if(/SKIRT|SKERT/.test(p))return'SKIRT';if(/T.?SHIRT|COD ?SET|JERSEY/.test(p))return'T SHIRT';if(/PANT/.test(p))return'PANT';if(/HALF/.test(p))return'HALF';if(/FULL/.test(p))return'FULL';
  if(/TURKEY|TARKY/.test(p))return'TURKEY';if(/\bCAP\b/.test(p))return'CAP';
  return /EXTRA|BOW|SHORTS|SHORST|MITTEN|SOCKS|HAIR|SHIP|SHPING|BOOT|COURIER|CHARGE/.test(p)?'':'OTHER'}
const prnPcs=o=>{const r={};if(!o.unknown)linesOf(o).forEach(l=>{const k=prnKind(l);if(k)r[k]=(r[k]||0)+(+l.qty||1)});return r};
const prnSum=rows=>{const by={};rows.forEach(o=>Object.entries(prnPcs(o)).forEach(([k,q])=>by[k]=(by[k]||0)+q));
  return{orders:rows.length,pieces:Object.entries(by).reduce((t,[k,q])=>t+(k==='SKIRT'?0:q),0),by,unknown:rows.filter(o=>o.unknown).length}};
const prnN=(n,w)=>n+' '+w+(n===1?'':'s');
const prnSumTxt=x=>prnN(x.orders,'order')+' · '+prnN(x.pieces,'piece');
const prnByTxt=x=>PRN_KINDS.filter(([k])=>x.by[k]).map(([k,t])=>t+' '+x.by[k]).join(', ');
/* orders this phone has seen in the list. When one is dispatched the server stops sending it, but it can still be ticked and counted here. */
const PRN_SEEN='couplo-prn-seen';
const prnSeenGet=()=>{try{return JSON.parse(localStorage.getItem(PRN_SEEN)||'{}')||{}}catch(e){return{}}};
let prnOrders=[];
function prnRemember(d){const seen=prnSeenGet(),now=new Set(),old=addDays(todayStr,-45);
  const keep=(o,sent,at)=>{now.add(o.id);seen[o.id]={id:o.id,orderNo:o.orderNo,date:o.date,staffId:o.staffId,product:o.product,type:o.type,items:o.items||'',dispatched:sent?'TRUE':'FALSE',dispatchedAt:at||''}};
  (d.queue||[]).forEach(o=>keep(o,false));(d.sentRecent||[]).forEach(o=>keep(o,true,o.dispatchedAt));
  Object.values(seen).forEach(o=>{if(o.date<old)delete seen[o.id];else if(!now.has(o.id)&&o.dispatched!=='TRUE'){o.dispatched='TRUE';o.dispatchedAt=todayStr}});
  try{localStorage.setItem(PRN_SEEN,JSON.stringify(seen))}catch(e){}
  prnOrders=(d.queue||[]).concat(Object.values(seen).filter(o=>o.dispatched==='TRUE'))}
/* every ticked number that matches no order we know: shown, counted as an order, pieces not known */
function prnUnknown(work,orders){const have=new Set(orders.flatMap(o=>prnNos(o.orderNo).map(x=>x.base))),M=prnMap(work);
  return Object.keys(M).filter(b=>!have.has(b)).map(b=>({id:'num-'+b,orderNo:b,date:Object.values(M[b]).sort().pop(),product:'',unknown:true,dispatched:''}))}
const PRN_DAYS=[['today','Today'],['yday','Yesterday'],['week','Last 7 days'],['month','This month']];
const prnIn=(on,day,td)=>!!on&&on<=td&&(day==='today'?on===td:day==='yday'?on===addDays(td,-1):day==='week'?on>addDays(td,-7):on.slice(0,7)===td.slice(0,7));
/* My work: the order numbers come from the ticks, no typing */
function prnWorkNote(rows){if(!myTasks.some(t=>t.id===PRN_TASK))return null;const v=(rows.find(r=>r.taskId===PRN_TASK)||{}).value||'';
  const known=Object.values(prnSeenGet()).concat(prnOrders),bases=[...new Set(prnNos(v).map(x=>x.base))];
  const x=prnSum(bases.map(b=>known.find(o=>prnNos(o.orderNo).some(y=>y.base===b))||{orderNo:b,unknown:true}));
  const typed=colTotal((rows.find(r=>r.taskId==='printed-items')||{}).value||'')||0;
  return el('div',{class:'f',style:'background:var(--sunk);border-radius:10px;padding:10px;margin-bottom:12px'},el('b',{text:'🖨️ Printed: '+prnSumTxt(x)}),
    x.pieces?el('div',{text:prnByTxt(x)}):null,x.unknown?el('div',{class:'hint',style:'margin:0',text:'Pieces not known for '+prnN(x.unknown,'order')+'.'}):null,
    el('div',{class:'mono',style:'overflow-wrap:anywhere',text:v||'None yet'}),
    !x.unknown&&typed>x.pieces?el('div',{style:'color:#b42318;font-weight:600',text:'You wrote '+typed+' pieces, but the ticked orders have '+x.pieces+'. Tick the other printed orders in the checklist.'}):null,
    el('span',{class:'hint',style:'margin:0',text:'No typing needed. This fills by itself when you tick orders in Printing work.'}),
    el('button',{class:'btn',type:'button',style:'justify-self:start;margin-top:6px',text:'Open checklist',onclick:()=>{portalTab='design';ordersHome()}}))}
/* one screen for Jaseera (ticks) and the admin (view only): what is done, what is left, by day and product */
function prnBoard({orders,work,nm,F,td,tick,sentBtn}){
  const list=el('div',{class:'dsp-cards',style:'margin-top:10px'}),top=el('div',{style:'display:flex;flex-direction:column;gap:8px'});
  const qI=el('input',{type:'search',placeholder:'Search order no, customer, product…','aria-label':'Search orders',value:F.q,oninput:()=>{F.q=qI.value;draw()}});
  const sent=o=>o.dispatched==='TRUE'||o.dispatched===true;
  const draw=()=>{const W=work(),M=prnMap(W),Q=orders().concat(prnUnknown(W,orders())),S=new Map(Q.map(o=>[o.id,tick?prnState(M,o):prnOf(M,o)])),s=F.q.trim().toUpperCase();
    const on=o=>S.get(o.id).on,needs=o=>o.unknown||Object.keys(prnPcs(o)).some(k=>k!=='SKIRT');
    const G={todo:Q.filter(o=>!o.unknown&&!sent(o)&&!on(o)),printed:Q.filter(o=>prnIn(on(o),F.day,td)),done:Q.filter(o=>!o.unknown&&!sent(o)&&on(o)),
      missed:Q.filter(o=>!o.unknown&&sent(o)&&!on(o)&&needs(o)&&String(o.dispatchedAt||'').slice(0,10)>'2027-01-01'&&String(o.dispatchedAt).slice(0,10)>addDays(td,-15)),all:Q.filter(o=>!o.unknown&&!sent(o))};
    if(F.show==='missed'&&!G.missed.length)F.show=tick?'todo':'printed';
    const chip=(hit,t,fn,c)=>el('button',{type:'button',class:'fchip'+(c||'')+(hit?' on':''),'aria-pressed':String(!!hit),text:t,onclick:fn});
    const st=(k,t,c)=>chip(F.show===k,t+' ('+G[k].length+')',()=>{F.show=k;F.prod='';draw()},c);
    const pool=G[F.show],kinds=PRN_KINDS.filter(([k])=>pool.some(o=>prnPcs(o)[k]));if(F.prod&&!kinds.some(([k])=>k===F.prod))F.prod='';
    const rows=pool.filter(o=>(!F.prod||prnPcs(o)[F.prod])&&(!s||[o.orderNo,o.customer,o.product].some(v=>String(v||'').toUpperCase().includes(s))))
      .sort((a,b)=>F.show==='printed'?String(on(b)).localeCompare(String(on(a))):a.date.localeCompare(b.date));
    const T=prnSum(Q.filter(o=>on(o)===td)),L=prnSum(G.todo),X=prnSum(rows);
    const big=(t,x,c)=>el('div',{class:'kpi'},el('span',{text:t}),el('b',{class:'mono',style:c?'color:'+c:'',text:prnSumTxt(x)}),el('small',{text:prnByTxt(x)||'—'}));
    top.replaceChildren(...[el('h3',{text:tick?'🖨️ Print checklist':'🖨️ Printing'}),
      el('p',{class:'hint',style:'margin:0',text:tick?'New orders come here by themselves. Tick an order when its printing is finished.':'From the ticks in the print checklist. View only.'}),
      el('div',{class:'kpis',style:'grid-template-columns:repeat(auto-fit,minmax(150px,1fr))'},big('Printed today',T,'var(--ok)'),big('Left to print',L)),
      el('div',{class:'fchips'},st('todo','Not printed'),st('printed','✅ Printed'),st('done','Printed, not sent'),G.missed.length?st('missed','⚠️ Sent, not ticked',' warnchip'):null,st('all','All not sent')),
      F.show==='printed'?el('div',{class:'fchips'},...PRN_DAYS.map(([k,t])=>chip(F.day===k,t,()=>{F.day=k;F.prod='';draw()}))):null,
      kinds.length>1?el('div',{class:'fchips'},chip(!F.prod,'All products',()=>{F.prod='';draw()}),...kinds.map(([k,t])=>chip(F.prod===k,t+' ('+pool.reduce((n,o)=>n+(prnPcs(o)[k]||0),0)+')',()=>{F.prod=k;draw()}))):null,
      F.show==='missed'?el('p',{class:'hint',style:'margin:0',text:tick?'These were dispatched without a printed tick. Tick the ones you printed today.':'These were dispatched without a printed tick.'}):null,
      el('b',{style:'margin-top:2px',text:'Showing: '+(F.prod?prnN(X.orders,'order')+' · '+prnN(X.by[F.prod]||0,'piece')+' of '+PRN_KINDS.find(k=>k[0]===F.prod)[1]:prnSumTxt(X))+(X.by.SKIRT&&!F.prod?' + '+prnN(X.by.SKIRT,'skirt'):'')+(X.unknown?' (pieces not known for '+X.unknown+')':'')})].filter(Boolean));
    list.replaceChildren(...(rows.length?rows.slice(0,300).map(o=>{const r=S.get(o.id),n=dspAge(o,sent(o)),t=dspTarget(o),pc=prnSum([o]);
      const cb=tick?el('input',{type:'checkbox',class:'bigcb','aria-label':'Printed '+(o.orderNo||'')}):null;
      if(cb){cb.checked=!!r.on;cb.disabled=!prnNos(o.orderNo).length;cb.onchange=()=>{prnPend.set(o.id,{o,on:cb.checked});clearTimeout(prnTimer);prnTimer=setTimeout(()=>prnFlush(draw),900);draw()}}
      const days=o.unknown||sent(o)?el('span',{class:'dsp-days',style:'color:var(--muted)',text:sent(o)?'Sent':''}):el('span',{class:'dsp-days',style:'color:'+(n>t?'#b42318':n===t?'#c77700':'var(--ok)'),text:n+'/'+t+'d'+(n>t?' · '+(n-t)+' late':n===t?' · today':'')});
      return el('div',{class:'dsp-card'},el('div',{class:'dsp-top'},cb?el('label',{class:'cbwrap'},cb,el('span',{text:r.on?'Printed':'Tick'})):null,
        el('div',{class:'dsp-main'},el('div',{class:'dsp-line'},el('b',{class:'mono',text:(o.orderNo||'—')+(pc.pieces?' · '+prnN(pc.pieces,'piece'):'')}),days),
          ...(o.unknown?[el('div',{class:'hint',style:'margin:0',text:'Number ticked or typed; order details not available here'})]:linesOf(o).map(l=>el('div',{text:(l.product||'—')+(+l.qty>1?' × '+l.qty:'')}))),
          o.unknown?null:el('div',{class:'hint',style:'margin:0',text:[o.customer,nm(o.staffId),dm(o.date)].filter(Boolean).join(' · ')+typeTag(o)}),
          el('div',{style:'display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px'},r.wait?el('span',{class:'chip none',text:'Saving…'}):prnChip(r),r.on&&!r.wait&&sentBtn&&!sent(o)&&!o.unknown?sentBtn(o):null))))})
      :[el('div',{class:'empty',text:s||F.prod?'No orders match.':F.show==='todo'?'Everything is printed ✓':F.show==='printed'?'Nothing ticked as printed in this period.':'Nothing here.'})]))};
  draw();return{top,qI,list,draw}}
function prnPanel(q,nm,sentBtn){
  const B=prnBoard({orders:()=>prnOrders,work:()=>prnWork,nm,F:prnF,td:prnToday||todayStr,tick:true,sentBtn}),draw=B.draw;
  /* printed before the sales staff entered it: add the number here, it matches by itself when the order comes */
  const nI=el('input',{type:'text',placeholder:'e.g. BDC108','aria-label':'Order number not in the list',autocapitalize:'characters',style:'flex:1;min-width:0;text-transform:uppercase'});
  const nB=el('button',{class:'btn',type:'button',text:'Add as printed',style:'flex:0 0 auto',onclick:()=>{const no=nI.value.trim().toUpperCase(),k=prnNos(no);if(k.length!==1){toast('Type one order number, like BDC108');nI.focus();return}
    const o=prnOrders.find(x=>prnNos(x.orderNo).some(y=>y.base===k[0].base&&y.sfx===k[0].sfx))||{id:'typed-'+no,orderNo:no};prnPend.set(o.id,{o,on:true});nI.value='';prnFlush(draw);draw()}});
  return el('div',{class:'panel',style:'border:2px solid var(--accent)'},B.top,el('div',{style:'margin-top:8px'},B.qI),B.list,el('details',{style:'margin-top:10px'},el('summary',{style:'cursor:pointer;font-weight:600;padding:8px 0',text:'Order not in the list?'}),el('div',{style:'display:flex;gap:8px'},nI,nB)))}
/* admin (Murshid, Mashida): same board in Dispatch, view only */
function prnAdminPanel(nm){const js=Object.values(rpCache),seen=new Set(),O=js.flatMap(j=>j.orders||[]).filter(o=>!seen.has(o.id)&&seen.add(o.id)),W=js.flatMap(j=>j.work||[]);
  const B=prnBoard({orders:()=>O,work:()=>W,nm,F:prnAF,td:todayStr,tick:false});
  return el('details',{class:'panel',id:'prn-admin',open:prnAF.open!==false,ontoggle:e=>{prnAF.open=e.target.open}},el('summary',{style:'cursor:pointer;font-weight:700;padding:4px 0',text:'🖨️ Printing: orders and pieces'}),B.top,el('div',{style:'margin-top:8px'},B.qI),el('div',{style:'max-height:60vh;overflow:auto'},B.list))}

/* ---- staff: design (Hiba) & production (Jaseera) ---- */
function arenaQueue(d,reload){
  const out=[], nm=id=>{const s=(d.staffNames||[]).find(x=>x.id===id);return s?s.name:id};
  const q=(d.queue||[]).slice().sort((a,b)=>a.date.localeCompare(b.date));
  if(d.cats.includes('Printing'))prnRemember(d);
  if(d.dsp){dspDays=d.dsp.days;holidays=d.dsp.holidays||{}}
  const why={};
  const rowOf=(o,btn)=>[el('tr',{},el('td',{},btn),el('td',{class:'mono',text:dm(o.date)}),el('td',{class:'mono',text:o.orderNo}),el('td',{text:o.product+typeTag(o)}),el('td',{text:(o.customer||'')}),el('td',{text:nm(o.staffId)})),
    el('tr',{},el('td',{colspan:'6',style:'padding-top:0'},staffDelayLine(o,d.dsp?why:null)))];
  const tbl=(rows,head)=>rows.length?el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...[head,'Date','No.','Product','Customer','Sales'].map(t=>el('th',{text:t})))),el('tbody',{},...rows.flat()))):el('div',{class:'empty',text:'Nothing pending 🎉'});
  if(d.dsp){const need=q.filter(o=>dspLate(o,false)&&!o.delayNote);
    if(need.length)out.push(el('div',{class:'panel',style:'border:2px solid #b42318'},el('b',{style:'color:#b42318',text:'⚠️ '+need.length+' late order'+(need.length>1?'s need':' needs')+' a reason'}),
      el('p',{class:'hint',style:'margin:4px 0 0',text:'Pick a reason in the box under the order and tap Save. A late order cannot be marked done without a reason.'})))}
  /* a late order without a saved reason cannot be marked done */
  const blocked=o=>{if(!d.dsp||!dspLate(o,false)||o.delayNote)return false;toast('Type why it is late and tap Save first');if(why[o.id])why[o.id].focus();return true};
  if(d.cats.includes('Design')){const todo=q.filter(o=>!o.designDoneAt),notStarted=todo.filter(o=>!o.designStartAt);
    const hm=t=>String(t||'').slice(11,16);
    const startBtn=ids=>async e=>{e.target.disabled=true;try{await call('designStart',{staffId:me.id,pin:me.pin,orderIds:ids});toast(ids.length>1?ids.length+' orders started':'Design started');reload()}catch(x){toast(/Unknown action/i.test(x.message)?'Update the sheet script (Code.gs) first.':x.message);e.target.disabled=false}};
    const doneBtn=o=>el('button',{class:'btn primary',type:'button',text:'Design done',onclick:async e=>{if(blocked(o))return;e.target.disabled=true;try{await call('designDone',{staffId:me.id,pin:me.pin,orderId:o.id});toast(o.orderNo+' sent to printing');reload()}catch(x){toast(x.message);e.target.disabled=false}}});
    const cell=o=>o.designStartAt?el('div',{style:'display:flex;gap:6px;align-items:center;white-space:nowrap'},el('span',{class:'chip in',text:'Started '+hm(o.designStartAt)}),doneBtn(o))
      :el('button',{class:'btn',type:'button',text:'▶ Start',onclick:startBtn([o.id])});
    out.push(el('div',{class:'panel'},el('h3',{text:'🎨 Design pending · '+todo.length}),
      el('p',{class:'hint',text:'Work only from this list. Tap ▶ Start when you actually begin a design, and Design done when it goes to printing. Design the same day or next day; late design = −5.'}),
      notStarted.length>1?el('button',{class:'btn',type:'button',style:'margin-bottom:8px',text:'▶ Start all '+notStarted.length,onclick:startBtn(notStarted.map(o=>o.id))}):null,
      tbl(todo.map(o=>rowOf(o,cell(o))),'')))}
  if(d.cats.includes('Printing')){const old3=q.filter(o=>o.date<=addDays(todayStr,-3));
    out.push(prnPanel(q,nm,o=>el('button',{class:'btn',type:'button',style:'padding:6px 12px;font-size:13px;flex:0 0 auto',text:'Mark dispatched',onclick:async e=>{if(blocked(o))return;e.target.disabled=true;try{await call('dispatchDone',{staffId:me.id,pin:me.pin,orderId:o.id});toast(o.orderNo+' dispatched');reload()}catch(x){toast(x.message);e.target.disabled=false}}})));
    const card=o=>{const n=Math.round((new Date(todayStr+'T12:00:00')-new Date(o.date+'T12:00:00'))/864e5);
      return el('div',{style:'border:1px solid var(--line);border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:6px'},
        el('div',{style:'display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap'},el('b',{class:'mono',text:(o.orderNo||'—')+' · '+dm(o.date)}),el('b',{class:'mono',style:'color:#b42318',text:n+' days waiting'})),
        el('div',{text:(o.product||'—')+typeTag(o)+(o.customer?' · '+o.customer:'')}),
        el('div',{class:'hint',style:'margin:0',text:'Sales: '+nm(o.staffId)+' · '+(o.designDoneAt?'Design done':'Design not done yet')}),
        whyPick(o,{why,dispatch:true,onDone:reload}))};
    if(old3.length)out.push(el('div',{class:'panel',style:'border:2px solid #b42318'},el('h3',{text:'📦 Not dispatched after 3 days · '+old3.length}),
      el('p',{class:'hint',text:'For each order pick why it has not gone, or pick "Already dispatched" if it has left. Other reason = type it yourself.'}),
      el('div',{style:'display:flex;flex-direction:column;gap:10px'},...old3.map(card))));
  }
  return out}
/* second line under each order, kept in view on a phone while the table scrolls sideways */
function staffDelayLine(o,why){
  const n=dspAge(o,false),t=dspTarget(o),late=n>t;
  const days=el('b',{class:'mono',style:'color:'+(late?'#b42318':n===t?'#c77700':'var(--ok)'),text:'⏱️ '+n+' of '+t+' days'+(late?' · '+(n-t)+' late':n===t?' · dispatch today':'')});
  return el('div',{style:'position:sticky;left:0;display:flex;flex-direction:column;gap:4px;max-width:min(520px,calc(100vw - 72px))'},days,why&&(late||o.delayNote)?staffWhyCell(o,why):null)}
function staffWhyCell(o,why){return whyPick(o,{why})}
/* reason dropdown: 3 reasons + Other (typed) + Already dispatched (printing staff only). Saves on Save. */
const WHY_PICK=['Design not ready','Printing pending','Waiting for customer reply'];
function whyPick(o,{why,dispatch,onDone}={}){
  const cur=(o.delayNote||'').replace(/ · [^·]*$/,''),isStd=WHY_PICK.includes(cur);
  const sel=el('select',{'aria-label':'Reason '+(o.orderNo||''),style:'flex:1;min-width:0'},el('option',{value:'',text:'— Pick a reason —'}),
    dispatch?el('option',{value:'__sent',text:'✅ Already dispatched'}):null,
    ...WHY_PICK.map(v=>el('option',{value:v,text:v,selected:cur===v})),el('option',{value:'__other',text:'Other reason…',selected:!!cur&&!isStd}));
  const other=el('input',{type:'text',placeholder:'Type the reason','aria-label':'Other reason '+(o.orderNo||''),value:cur&&!isStd?cur:''});
  other.hidden=sel.value!=='__other';
  if(why)why[o.id]=sel;
  const meta=el('div',{class:'hint',style:'font-size:12px;margin:0',text:o.delayNote?'Saved: '+o.delayNote:''});
  const b=el('button',{class:'btn primary',type:'button',text:'Save',style:'padding:6px 12px;font-size:13px;flex:0 0 auto'});
  sel.onchange=()=>{other.hidden=sel.value!=='__other';b.textContent=sel.value==='__sent'?'Mark dispatched':'Save';if(!other.hidden)other.focus()};
  b.onclick=async()=>{const v=sel.value;
    if(!v){toast('Pick a reason first');sel.focus();return}
    if(v==='__other'&&other.value.trim().length<5){toast('Type the reason (at least 5 letters)');other.focus();return}
    b.disabled=true;
    try{if(v==='__sent'){await call('dispatchDone',{staffId:me.id,pin:me.pin,orderId:o.id});o.dispatched='TRUE';toast((o.orderNo||'Order')+' marked dispatched');if(onDone)onDone();return}
      const r=await call('delayNote',{staffId:me.id,pin:me.pin,orderId:o.id,note:v==='__other'?other.value.trim():v});o.delayNote=r.delayNote;meta.textContent='Saved: '+r.delayNote;toast('Reason saved')}
    catch(e){toast(/Unknown action/i.test(e.message)?'Server not updated yet':e.message)}b.disabled=false};
  return el('div',{style:'display:flex;flex-direction:column;gap:6px'},el('div',{style:'display:flex;gap:6px'},sel,b),other,meta)}
const WHY_LATE=['Product is still being made','Design not ready','Printing pending','Material / dress out of stock','Waiting for customer reply','Courier delay'];
/* ---- owner: delay report (screen + PDF) ---- */
const dspWhyTxt=o=>o.delayNote||'No reason typed';
function dspReport(D,period){
  const late=D.os.filter(o=>dspLate(o,D.sent(o))).sort((a,b)=>a.date.localeCompare(b.date)),nm=id=>(staff.find(s=>s.id===id)||{name:id}).name;
  const none=late.filter(o=>!o.delayNote).length;
  const rows=late.map(o=>[o.orderNo||'',dm(o.date),dspAge(o,false)+' days ('+(dspAge(o,false)-dspTarget(o))+' late)',(o.product||'—')+typeTag(o),nm(o.staffId),dspWhyTxt(o)]);
  const sum=late.length+' late order'+(late.length===1?'':'s')+' not dispatched · '+none+' without a reason';
  const heads=['No.','Date','Days','Product','Sales','Why late?'];
  return el('div',{class:'panel',id:'dsp-report'},el('div',{class:'toolbar'},el('h3',{text:'Delay report · '+period}),
      el('div',{class:'row'},el('button',{class:'btn primary',type:'button',text:'Download PDF',disabled:!late.length,onclick:()=>dspPdf(heads,rows,period,sum)}),
        el('button',{class:'btn',type:'button',text:'Close',onclick:e=>e.target.closest('#dsp-report').remove()}))),
    el('p',{class:'hint',text:sum}),
    late.length?el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...heads.map(t=>el('th',{text:t})))),el('tbody',{},...rows.map(r=>el('tr',{},...r.map(v=>el('td',{text:v})))))))
      :el('div',{class:'empty',text:'No late orders in this period. ✓'}))}
/* drawn on a canvas so Malayalam reasons print correctly (the PDF fonts have no Malayalam) */
function dspPdf(heads,rows,period,sum){
  const J=window.jspdf&&window.jspdf.jsPDF;if(!J){toast('PDF tool did not load. Check the internet and reload.');return}
  const W=1190,H=1684,M=50,cols=[.11,.08,.15,.2,.12,.34].map(w=>w*(W-2*M)),pages=[];let c,x,y;
  const font=b=>{x.font=(b?'700 ':'400 ')+'19px system-ui,"Noto Sans Malayalam",sans-serif'};
  const wrap=(t,w)=>{const out=[];let line='';for(const word of String(t).split(' ')){let test=line?line+' '+word:word;if(x.measureText(test).width<=w){line=test;continue}
    if(line)out.push(line);line=word;while(x.measureText(line).width>w&&line.length>1){let k=line.length-1;while(k>1&&x.measureText(line.slice(0,k)).width>w)k--;out.push(line.slice(0,k));line=line.slice(k)}}
    out.push(line);return out};
  const row=(cells,bold,fill)=>{font(bold);const ls=cells.map((v,i)=>wrap(v,cols[i]-14)),h=Math.max(...ls.map(l=>l.length))*27+16;
    if(y+h>H-M){newPage();row(cells,bold,fill);return}
    if(fill){x.fillStyle=fill;x.fillRect(M,y,W-2*M,h)}let cx=M;ls.forEach((l,i)=>{x.fillStyle=i===5&&cells[i]==='No reason typed'?'#b42318':'#111';l.forEach((s,j)=>x.fillText(s,cx+7,y+28+j*27));cx+=cols[i]});
    x.fillStyle='#ddd';x.fillRect(M,y+h-1,W-2*M,1);y+=h};
  const newPage=()=>{c=document.createElement('canvas');c.width=W;c.height=H;x=c.getContext('2d');pages.push(c);x.fillStyle='#fff';x.fillRect(0,0,W,H);
    x.fillStyle='#511f52';x.fillRect(0,0,W,110);x.fillStyle='#fff';x.font='700 30px system-ui,sans-serif';x.fillText('COUPLO DESIGN STUDIO',M,50);x.font='400 20px system-ui,sans-serif';x.fillText('Delay report  |  '+period+'  |  made on '+dm(todayStr),M,86);
    x.fillStyle='#111';x.fillText(sum,M,148);y=170;row(heads,true,'#f3ebf3')};
  newPage();rows.forEach(r=>row(r,false));
  const doc=new J({unit:'pt',format:'a4'}),pw=doc.internal.pageSize.getWidth(),ph=doc.internal.pageSize.getHeight();
  pages.forEach((p,i)=>{if(i)doc.addPage();doc.addImage(p.toDataURL('image/jpeg',.9),'JPEG',0,0,pw,ph)});
  saveFile('COUPLO_DELAY_REPORT_'+todayStr+'.pdf',doc.output('arraybuffer'),'application/pdf');
}
function arenaIssueForm(d,reload){
  const no=el('input',{id:'is-no',type:'text',placeholder:'Order no.',autocomplete:'off'});
  const kd=el('select',{id:'is-k'},el('option',{value:'reprint',text:'Reprint'}),el('option',{value:'damage',text:'Damaged product'}),el('option',{value:'rework',text:'Rework'}));
  const bl=el('select',{id:'is-b'},el('option',{value:'',text:'Whose mistake? (admin decides)'}),...(d.staffNames||[]).filter(s=>s.section).map(s=>el('option',{value:s.id,text:s.name+' · '+SEC_LABEL[s.section]})));
  const nt=el('input',{id:'is-n',type:'text',placeholder:'What exactly went wrong and why',autocomplete:'off'});
  const go=el('button',{class:'btn',type:'button',text:'Report',onclick:async()=>{if(nt.value.trim().length<10){toast('Write the full reason (at least 10 letters)');nt.focus();return}
    go.disabled=true;try{await call('issueAdd',{staffId:me.id,pin:me.pin,orderNo:no.value,kind:kd.value,blame:bl.value,note:nt.value});toast('Reported — admin will check');reload()}catch(e){toast(e.message);go.disabled=false}}});
  const list=(d.issues||[]).slice(0,10).map(x=>el('div',{class:'hint',style:'margin:2px 0',text:dm(x.date)+' · '+x.orderNo+' · '+x.kind+' · '+(x.note||'')+' · '+x.status}));
  return el('div',{class:'panel'},el('h3',{text:'⚠️ Report reprint / damage / rework'}),el('div',{class:'form2'},el('label',{class:'f',for:'is-no'},'Order',no),el('label',{class:'f',for:'is-k'},'Type',kd),el('label',{class:'f',for:'is-b'},'Mistake by',bl),el('label',{class:'f',for:'is-n'},'Reason',nt)),go,...list)}

/* ---- staff: accounts (Mashida) ---- */
function arenaAccounts(d,reload){
  const td=ymd(new Date()), last=(d.accounts||[]).slice().sort((a,b)=>b.date.localeCompare(a.date));
  const ds=el('select',{id:'ac-d'},...[0,1,2].map(i=>{const x=addDays(td,-i);return el('option',{value:x,text:(i?i===1?'Yesterday':'2 days ago':'Today')+' · '+dm(x)})}));
  let banks=[];try{banks=JSON.parse((last[0]||{}).banks||'[]')}catch(e){}if(!banks.length)banks=[{name:'Bank 1',amount:''}];
  const bankBox=el('div');
  const drawBanks=()=>bankBox.replaceChildren(...banks.map((b,i)=>el('div',{style:'display:flex;gap:6px;margin-bottom:6px'},el('input',{type:'text',value:b.name,'aria-label':'Bank name',style:'flex:1;min-width:0',oninput:e=>b.name=e.target.value}),el('input',{type:'number',inputmode:'decimal',value:b.amount,placeholder:'Balance ₹','aria-label':'Balance',style:'width:130px',oninput:e=>b.amount=e.target.value}),el('button',{class:'btn',type:'button',text:'✕','aria-label':'Remove bank',onclick:()=>{banks.splice(i,1);drawBanks()}}))),el('button',{class:'btn',type:'button',text:'+ Bank',onclick:()=>{banks.push({name:'',amount:''});drawBanks()}}));
  const fill=()=>{const r=(d.accounts||[]).find(x=>x.date===ds.value);if(r){try{banks=JSON.parse(r.banks||'[]')}catch(e){}cash.value=r.cash;exp.value=r.expenses;mm.checked=r.mismatch==='TRUE';fx.checked=r.fixed==='TRUE';vd.checked=r.vendors==='TRUE';nt.value=r.note}else{banks.forEach(b=>b.amount='');cash.value='';exp.value='';mm.checked=fx.checked=vd.checked=false;nt.value=''}drawBanks()};
  const cash=el('input',{id:'ac-c',type:'number',inputmode:'decimal'}),exp=el('input',{id:'ac-e',type:'number',inputmode:'decimal'}),nt=el('input',{id:'ac-n',type:'text'});
  const cb=(id,t)=>{const c=el('input',{type:'checkbox',id});return[c,el('label',{for:id,style:'display:flex;gap:8px;align-items:center;margin:6px 0'},c,t)]};
  const [mm,lmm]=cb('ac-m','Mismatch found (bank / cash vs Vyapar)'),[fx,lfx]=cb('ac-f','Mismatch fixed today'),[vd,lvd]=cb('ac-v','Weekly vendor balance checked and reported');
  ds.onchange=fill;
  const save=el('button',{class:'btn primary',type:'button',text:'Submit report',onclick:async()=>{save.disabled=true;try{await call('accountsSave',{staffId:me.id,pin:me.pin,date:ds.value,banks:banks.filter(b=>b.name||b.amount),cash:cash.value,expenses:exp.value,mismatch:mm.checked,fixed:fx.checked,vendors:vd.checked,note:nt.value});toast('Report saved');reload()}catch(e){toast(e.message);save.disabled=false}}});
  fill();
  /* happy customer moments — same layout as the sheet: date × sales staff */
  const hs=(d.salesStaff||[]).filter(s=>s.active!==false||s.id==='fida').sort(byOrder);
  const hd=el('select',{id:'hp-d'},...[0,1,2,3].map(i=>{const x=addDays(td,-i);return el('option',{value:x,text:(i?i+' day'+(i>1?'s':'')+' ago':'Today')+' · '+dm(x)})}));
  const cnt={};const grid=el('div');
  const drawH=()=>{hs.forEach(s=>{const h=(d.happy||[]).find(x=>x.date===hd.value&&x.staffId===s.id);cnt[s.id]=h?+h.count:0});
    grid.replaceChildren(...hs.map(s=>{const v=el('b',{class:'mono',style:'min-width:28px;text-align:center',text:String(cnt[s.id])});const set=k=>{cnt[s.id]=Math.max(0,cnt[s.id]+k);v.textContent=cnt[s.id]};
      return el('div',{style:'display:flex;align-items:center;gap:8px;margin-bottom:6px'},el('span',{style:'flex:1',text:s.name}),el('button',{class:'btn',type:'button',text:'−','aria-label':'Less',onclick:()=>set(-1)}),v,el('button',{class:'btn',type:'button',text:'+','aria-label':'More',onclick:()=>set(1)}))}))};
  hd.onchange=drawH;drawH();
  const hsave=el('button',{class:'btn primary',type:'button',text:'Save happy moments',onclick:async()=>{hsave.disabled=true;try{const j=await call('happySave',{staffId:me.id,pin:me.pin,date:hd.value,counts:cnt});d.happy=j.happy;toast('Saved');hsave.disabled=false}catch(e){toast(e.message);hsave.disabled=false}}});
  const mon=td.slice(0,7),tot={};(d.happy||[]).filter(h=>h.date.indexOf(mon)===0).forEach(h=>tot[h.staffId]=(tot[h.staffId]||0)+(+h.count||0));
  return[el('div',{class:'panel'},el('h3',{text:'🏦 Daily balance report'}),el('label',{class:'f',for:'ac-d'},'Date',ds),el('div',{class:'hint',text:'Bank balances'}),bankBox,
      el('div',{class:'form2'},el('label',{class:'f',for:'ac-c'},'Cash balance ₹',cash),el('label',{class:'f',for:'ac-e'},'Today\'s expenses ₹',exp)),lmm,lfx,lvd,el('label',{class:'f',for:'ac-n'},'Note',nt),
      el('p',{class:'hint',text:'Submit before 5:30 PM every working day. Once submitted, the time is kept even if you correct it later.'}),save),
    el('div',{class:'panel'},el('h3',{text:'😊 Happy customer moments'}),el('label',{class:'f',for:'hp-d'},'Date',hd),grid,hsave,
      el('p',{class:'hint',text:'This month: '+hs.map(s=>s.name+' '+(tot[s.id]||0)).join(' · ')}))]}

/* ---- staff portal tab ---- */
/* ---- 💰 weekly bonus for sales staff (from 1 Dec 2026; November orders never count): 30 orders or more in a week (Mon–Sun) = ₹500,
   added by itself to the Bonus column of the salary (see weeklyBonus) of the month in which that week's Sunday falls.
   Shown on top of every page of the sales staff app. Counts like the admin's Weekly prize: one customer on one day = one order.
   Rules come from Arena rules (d.prize) once Code.gs is deployed; until then these numbers are used. */
const PRIZE_DEF={min:30,amount:500,who:'all'},PRIZE_START='2026-12-01';
let prizeRule=null; /* owner's rules from the sheet script, when it sends them */
const maxD=(x,y)=>x>y?x:y;
function prizeCount(orders,from,to){const s=new Set();
  orders.forEach(o=>{const ds=String(o.date).slice(0,10);if(ds<from||ds>to)return;
    s.add(ds+'|'+(String(o.phone||'').replace(/\D/g,'').slice(-10)||String(o.orderNo||'').toUpperCase().replace(/\s+/g,'')))});
  return s.size}
function prizeBanner(d){
  const R={min:+(d.prize&&d.prize.min)||PRIZE_DEF.min,amount:+(d.prize&&d.prize.amount)||PRIZE_DEF.amount,who:(d.prize&&d.prize.who)||PRIZE_DEF.who};
  const td=d.today||ymd(new Date()),mon=addDays(td,-((new Date(td+'T12:00:00').getDay()+6)%7)),from=maxD(mon,PRIZE_START),to=addDays(mon,6),pt=addDays(mon,-1),pf=maxD(addDays(mon,-7),PRIZE_START);
  const showLast=pt>=PRIZE_START,box=el('div',{id:'prize-banner',role:'status'}),top=R.who==='top';
  const draw=orders=>{const n=prizeCount(orders,from,to),won=n>=R.min,left=R.min-n,days=Math.round((new Date(to+'T12:00:00')-new Date(td+'T12:00:00'))/864e5)+1;
    const last=showLast?prizeCount(orders,pf,pt):0;
    box.replaceChildren(el('div',{class:'panel',style:'border:2px solid '+(won?'var(--ok)':'var(--c-aff)')+';background:'+(won?'var(--ok-soft)':'var(--warn-soft)')+';gap:4px'},
      el('div',{style:'display:flex;justify-content:space-between;align-items:baseline;gap:10px'},
        el('div',{style:'font:700 '+(won?'24':'19')+'px var(--f-display);line-height:1.2;color:'+(won?'var(--ok)':'var(--ink)'),text:won?(top?'🎉 '+R.min+' orders reached!':'🎉 Achieved '+rs(R.amount)+' this week!'):'💰 Weekly bonus '+rs(R.amount)}),
        el('b',{class:'mono',style:'font-size:20px;white-space:nowrap',text:n+' / '+R.min})),
      bar(n,R.min,won?'var(--ok)':'var(--c-aff)'),
      el('div',{style:'font-weight:600',text:won?(top?'The best sales person of the week wins '+rs(R.amount)+'.':n+' orders done. '+rs(R.amount)+' will be added to your salary. Keep going!'):left+' more order'+(left>1?'s':'')+' to win '+rs(R.amount)+(days>1?' · '+days+' days left':' · last day today!')}),
      el('div',{class:'hint',style:'margin:0',text:'Week '+dm(from)+' – '+dm(to)+' · one customer in one day = 1 order'}),
      last>=R.min&&!top?el('div',{style:'font-weight:600;color:var(--ok);margin-top:4px',text:'✅ Last week ('+dm(pf)+' – '+dm(pt)+'): '+last+' orders · '+rs(R.amount)+' added to your salary'}):null))};
  /* the screen holds one month; a week that starts in the month before (or another month picked on top) needs that month too */
  const need=[...new Set([(showLast?pf:from).slice(0,7),from.slice(0,7),td.slice(0,7)])].filter(m=>m!==d.month);
  if(!need.length)draw(d.orders||[]);
  else Promise.all(need.map(m=>call('myData',{staffId:me.id,pin:me.pin,month:m}))).then(x=>draw((d.orders||[]).concat(...x.map(y=>y.orders||[])))).catch(()=>{});
  return box}
/* ---- sales staff: first screen after login — today and this month against target, in plain words ----
   Today's target = what is still needed for the month ÷ working days left (so it goes up when behind).
   Uses the Arena month numbers (orders, target, leads) and the person's own orders for the day-by-day strip. */
function myDayView(d){
  const box=el('div',{style:'display:flex;flex-direction:column;gap:14px'},el('div',{class:'empty',text:'Loading your day…'}));
  (async()=>{try{
    const a=await call('arenaMe',{staffId:me.id,pin:me.pin,period:'month'}),A=a.arena,td=A.today||d.today;
    const r=A.board.find(x=>x.id===a.me);
    if(!r||r.section!=='Sales'){box.replaceChildren(el('div',{class:'empty',text:'No sales target set for you yet.'}));return}
    const mine=d.month===td.slice(0,7)?d.orders:[];
    const cnt={};mine.forEach(o=>cnt[o.date]=(cnt[o.date]||0)+1);
    const todayN=cnt[td]||0, daysLeft=Math.max(1,A.team.daysLeft||1);
    const mDates=monthDates(td.slice(0,7)), work=mDates.filter(x=>x.getDay()!==0), totalW=work.length||1;
    const base=Math.max(1,Math.ceil(r.target/totalW));                       /* normal day */
    const needToday=r.month>=r.target?base:Math.max(base,Math.ceil((r.left+todayN)/daysLeft)); /* goes up when behind */
    const doneW=work.filter(x=>ymd(x)<td).length, expected=Math.round(r.target*doneW/totalW);
    const sales=A.board.filter(x=>x.section==='Sales').sort((x,y)=>y.month-x.month), rank=sales.findIndex(x=>x.id===r.id)+1;
    const teamL=sales.reduce((t,x)=>t+(x.leads||0),0), teamO=sales.reduce((t,x)=>t+(x.leads?x.month:0),0), teamConv=teamL?Math.round(teamO/teamL*1000)/10:null;
    const card=(tone,big,line,sub)=>el('div',{class:'panel',style:'border-width:2px;border-color:'+(tone==='ok'?'var(--ok)':tone==='warn'?'var(--c-aff)':'var(--line)')+';background:'+(tone==='ok'?'var(--ok-soft)':tone==='warn'?'var(--warn-soft)':'var(--surface)')},
      el('div',{style:'font:700 26px var(--f-display);line-height:1.2',text:big}),el('div',{style:'font-weight:600;font-size:16px',text:line}),sub?el('div',{class:'hint',style:'margin:0',text:sub}):null);
    const hi=['Hi '+r.name.split(' ')[0]+' 👋'];
    /* today */
    const todayCard=todayN>=needToday+3?card('ok','🔥 Outstanding day!',todayN+' orders today, target was '+needToday+'.','You are way above today\'s target. Superb work!')
      :todayN>=needToday?card('ok','🎉 Today\'s target done!',todayN+' of '+needToday+' orders today.','Excellent performance today. Every extra order is a bonus.')
      :card(todayN?'':'warn','Today: '+todayN+' of '+needToday+' orders',(needToday-todayN)+' more order'+(needToday-todayN>1?'s':'')+' to hit today\'s target 💪',needToday>base?'Today\'s target is higher because the month is behind.':'You can do it!');
    /* month */
    const monthMsg=r.month>=r.target?card('ok','🏆 Monthly target crossed!',r.month+' orders this month (target '+r.target+').','+'+r.incentive+' orders in the incentive zone. Amazing work, keep going!')
      :r.month>=expected?card('ok','✅ On track this month',r.month+' of '+r.target+' orders · '+r.left+' left.',(r.month>expected?'Ahead of plan by '+(r.month-expected)+'. ':'')+'Keep ~'+Math.ceil(r.left/daysLeft)+' a day for '+daysLeft+' working days.')
      :card('warn','⚠️ Behind your target',r.month+' of '+r.target+' orders · '+(expected-r.month)+' behind plan.','You need ~'+Math.ceil(r.left/daysLeft)+' orders a day for the next '+daysLeft+' working days to finish the target.');
    const ringRow=el('div',{class:'panel'},el('div',{style:'display:flex;gap:18px;align-items:center;flex-wrap:wrap'},
      ring(r.month/r.target,String(r.month),'of '+r.target,r.month>=r.target?'var(--ok)':'var(--accent)'),
      el('div',{style:'display:flex;flex-direction:column;gap:4px'},
        el('div',{style:'font-weight:600',text:'#'+rank+' in the sales team this month'+(rank===1?' 🥇':rank===2?' 🥈':rank===3?' 🥉':'')}),
        el('div',{class:'hint',style:'margin:0',text:'This week: '+r.week+' orders'}),
        r.conv!=null?el('div',{class:'hint',style:'margin:0',text:'Conversion: '+r.conv+'% of '+r.leads+' leads'+(teamConv!=null?' (team '+teamConv+'%)':'')+(teamConv!=null&&r.conv>=teamConv?' 👍':'')}):null)));
    /* leads: per day this month (from the Leads tab — HR / CRM sync), with orders and conversion */
    const L={},hasL=!!d.myLeads;(d.myLeads||[]).forEach(x=>L[x.date]=(L[x.date]||0)+x.leads);
    const t=new Date(td+'T12:00:00'),mon=new Date(t);mon.setDate(t.getDate()-((t.getDay()+6)%7));const wFrom=ymd(mon),m0=td.slice(0,7);
    const sumL=f=>Object.keys(L).filter(f).reduce((a,k)=>a+L[k],0);
    const lT=L[td]||0,lW=sumL(k=>k>=wFrom&&k<=td),lM=sumL(k=>k.slice(0,7)===m0&&k<=td);
    const cv=(o,l)=>l?Math.round(o/l*1000)/10:null, cvT=(o,l)=>l?cv(o,l)+'%':'—';
    const myConv=cv(r.month,lM);
    let leadsP=null,chartP=null;
    if(hasL){
      const big=(n,lbl,o)=>el('div',{class:'kpi',style:'border-color:var(--accent);background:var(--accent-soft)'},el('span',{text:lbl}),
        el('b',{class:'mono',style:'font-size:34px',text:String(n)}),el('small',{style:'color:var(--ink);font-size:13px',text:'leads'}),
        el('small',{text:o+' order'+(o===1?'':'s')+' · '+cvT(o,n)+' conversion'}));
      const vsTeam=myConv==null||teamConv==null?null:myConv>=teamConv
        ?el('div',{class:'chip',style:'background:var(--ok-soft);color:var(--ok)',text:'✅ Your conversion '+myConv+'% is above the team ('+teamConv+'%)'})
        :el('div',{class:'chip',style:'background:var(--warn-soft);color:var(--warn)',text:'⚠️ Your conversion '+myConv+'% is below the team ('+teamConv+'%)'});
      const tip=myConv!=null&&teamConv!=null&&myConv<teamConv?'Tip: reply to every new lead within 5 minutes, send photos and price quickly, and follow up the same evening.'
        :lT===0?'No leads counted for you yet today.':'';
      leadsP=el('div',{class:'panel',style:'border:2px solid var(--accent)'},el('h3',{text:'📞 My leads'}),
        el('div',{class:'kpis'},big(lT,'Today',todayN),big(lW,'This week',r.week),big(lM,'This month',r.month)),vsTeam,
        tip?el('p',{class:'hint',style:'margin:0',text:tip}):null);
      const mdays=mDates.filter(x=>ymd(x)<=td);
      chartP=el('div',{class:'panel'},el('h3',{text:'Leads per day · '+monFull(m0)}),
        el('div',{class:'scroll chartscroll'},colChart(mdays.map(x=>{const ds=ymd(x);return{label:String(x.getDate()),sun:x.getDay()===0,p:L[ds]||0,a:0,tip:ds+': '+(L[ds]||0)+' leads, '+(cnt[ds]||0)+' orders'}}),true)))}
    /* day by day: leads, orders, conversion, target ✓ — newest first */
    const rowsD=mDates.filter(x=>{const ds=ymd(x);return ds<=td&&(x.getDay()!==0||L[ds]||cnt[ds])}).reverse();
    let streak=0;for(const x of rowsD){const ds=ymd(x);if(x.getDay()===0)continue;if(ds===td&&(cnt[ds]||0)<base)continue;if((cnt[ds]||0)>=base)streak++;else break}
    let best=null;rowsD.forEach(x=>{const ds=ymd(x),l=L[ds]||0,c=cv(cnt[ds]||0,l);if(l>=5&&c!=null&&(!best||c>best.c))best={ds,c}});
    const tbl=el('div',{class:'panel'},el('h3',{text:'Day by day'}),el('div',{class:'scroll'},el('table',{},
      el('thead',{},el('tr',{},...['Day'].concat(hasL?['Leads']:[],['Orders'],hasL?['Conv.']:[],['✓']).map(x=>el('th',{text:x})))),
      el('tbody',{},...rowsD.map(x=>{const ds=ymd(x),l=L[ds]||0,o=cnt[ds]||0,c=cv(o,l),ok=o>=base,isT=ds===td;
        return el('tr',{style:isT?'background:var(--accent-soft)':''},el('th',{},el('span',{class:'mono',text:pad2(x.getDate())}),' '+DAYS[x.getDay()].slice(0,3)),
          ...(hasL?[el('td',{class:'mono',style:'font-weight:700',text:String(l)})]:[]),el('td',{class:'mono',text:String(o)}),
          ...(hasL?[el('td',{class:'mono',style:c!=null&&myConv!=null&&c>=myConv?'color:var(--ok);font-weight:600':'',text:(c!=null?c+'%':'—')+(best&&best.ds===ds?' ⭐':'')})]:[]),
          el('td',{text:x.getDay()===0?'':ok?'✓':isT?'…':'—',style:ok?'color:var(--ok);font-weight:700':''}))})),
      el('tfoot',{},el('tr',{},el('th',{text:'Month'}),...(hasL?[el('td',{class:'mono',text:String(lM)})]:[]),el('td',{class:'mono',text:String(r.month)}),...(hasL?[el('td',{class:'mono',text:cvT(r.month,lM)})]:[]),el('td',{text:''}))))),
      el('div',{class:'hint',style:'margin:0',text:'✓ = '+base+' or more orders. '+(best?'⭐ = your best conversion day. ':'')+(streak>=2?'🔥 '+streak+' good days in a row!':'')}));
    box.replaceChildren(el('div',{style:'font:600 18px var(--f-display);margin:2px 0',text:hi[0]}),todayCard,leadsP,monthMsg,chartP,tbl,ringRow);
  }catch(e){box.replaceChildren(el('div',{class:'empty',text:e.message||'Cannot load'}))}})();
  return[box]}
/* Design / printing staff: their order queue on its own tab (Start → Design done → Dispatched) */
function myDesignView(){
  const box=el('div',{},el('div',{class:'empty',text:'Loading orders…'}));
  const load=async()=>{try{await prnBusy;const [d]=await Promise.all([call('arenaMe',{staffId:me.id,pin:me.pin,period:arenaPeriod}),prnLoad()]);
    box.replaceChildren(...(d.queue?arenaQueue(d,load):[el('div',{class:'empty',text:'No orders.'})]),arenaIssueForm(d,load))}catch(e){box.replaceChildren(el('div',{class:'empty',text:e.message||'Cannot load orders'}))}};
  load();return[box]}
function myArenaView(){
  const box=el('div',{},el('div',{class:'empty',text:'Loading Arena…'}));
  const load=async()=>{try{const d=await call('arenaMe',{staffId:me.id,pin:me.pin,period:arenaPeriod});const A=d.arena;
    const parts=[periodSeg(load),arenaMine(A,d.me),arenaTeam(A)];
    if(d.media)parts.push(...arenaMedia(d,load));
    if(d.accounts)parts.push(...arenaAccounts(d,load));
    parts.push(arenaBoardList(A,d.me,false));
    box.replaceChildren(...parts)}catch(e){box.replaceChildren(el('div',{class:'empty',text:e.message||'Cannot load Arena'}))}};
  load();return[box]}

/* ---- admin tab ---- */
let arenaDay=null;
function viewArena(){
  const box=el('div',{},el('div',{class:'empty',text:'Loading Arena…'}));
  arenaDay=arenaDay||ymd(new Date());
  const load=async()=>{let A;try{A=await call('arenaAdmin',{adminPin,day:arenaDay,period:arenaPeriod})}catch(e){box.replaceChildren(el('div',{class:'empty',text:e.message}));return}
    const nm=id=>{const s=A.staffNames.find(x=>x.id===id);return s?s.name:id||'—'};
    const mo=A.period==='month',mStep=k=>{const d=new Date(A.month+'-01T12:00:00');d.setMonth(d.getMonth()+k);return ymd(d)};
    const nav=el('div',{class:'row'},periodSeg(load),el('button',{class:'btn',type:'button',text:mo?'← Month':'← Week',onclick:()=>{arenaDay=mo?mStep(-1):addDays(A.week.from,-7);load()}}),el('b',{text:mo?monFull(A.month):wkLabel(A.week)}),el('button',{class:'btn',type:'button',text:mo?'Month →':'Week →',onclick:()=>{arenaDay=mo?mStep(1):addDays(A.week.from,7);load()}}));
    const sales=A.board.filter(r=>r.section==='Sales');
    const tbl=el('div',{class:'panel'},el('h3',{text:'Sales targets · '+monFull(A.month)}),el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...['Staff','Month','Target','Left','Per day','This week','Leads','Conv.','Incentive'].map(t=>el('th',{text:t})))),
      el('tbody',{},...sales.map(r=>el('tr',{},el('td',{text:r.name}),el('td',{class:'mono',text:String(r.month)}),el('td',{class:'mono',text:String(r.target)}),el('td',{class:'mono',text:String(r.left)}),el('td',{class:'mono',text:r.left?String(r.perDay):'✓'}),el('td',{class:'mono',text:String(r.week)}),el('td',{class:'mono',text:r.leads?String(r.leads):r.id==='fida'?'organic':'0'}),el('td',{class:'mono',text:r.conv!=null?r.conv+'%':'—'}),el('td',{class:'mono',text:r.incentive?'+'+r.incentive:''})))))),
      el('p',{class:'hint',text:'Fida works organic customers (no CRM leads), so she has no conversion.'}));
    /* approvals */
    const pm=A.pendingMedia.map(m=>el('div',{style:'display:flex;gap:8px;align-items:center;border-bottom:1px solid var(--line);padding:8px 0;flex-wrap:wrap'},el('div',{style:'flex:1;min-width:180px'},el('b',{text:nm(m.staffId)+' · '+dm(m.date)}),el('div',{class:'hint',style:'margin:0',text:[m.product,m.concept,m.title].filter(Boolean).join(' · ')+(+m.reedits?' · re-edited ×'+m.reedits:'')})),
      el('button',{class:'btn primary',type:'button',text:'✅ Approved',onclick:async()=>{await call('mediaDecide',{adminPin,id:m.id,status:'approved'}).catch(e=>toast(e.message));load()}}),el('button',{class:'btn',type:'button',text:'🔁 Re-edit (−5)',onclick:async()=>{await call('mediaDecide',{adminPin,id:m.id,status:'reedit'}).catch(e=>toast(e.message));load()}})));
    const pi=A.pendingIssues.map(x=>{const bl=el('select',{'aria-label':'Mistake by'},el('option',{value:'',text:'— whose mistake —'}),...A.staffNames.filter(s=>s.section).map(s=>el('option',{value:s.id,selected:s.id===x.blame,text:s.name+' · '+SEC_LABEL[s.section]})));
      return el('div',{style:'display:flex;gap:8px;align-items:center;border-bottom:1px solid var(--line);padding:8px 0;flex-wrap:wrap'},el('div',{style:'flex:1;min-width:180px'},el('b',{text:x.kind.toUpperCase()+' · '+x.orderNo}),el('div',{class:'hint',style:'margin:0',text:dm(x.date)+' · reported by '+nm(x.by)+(x.note?' · '+x.note:'')})),bl,
        el('button',{class:'btn primary',type:'button',text:'Confirm (−10)',onclick:async()=>{if(!bl.value){toast('Pick whose mistake');return}await call('issueDecide',{adminPin,id:x.id,status:'approved',blame:bl.value}).catch(e=>toast(e.message));load()}}),el('button',{class:'btn',type:'button',text:'Reject',onclick:async()=>{await call('issueDecide',{adminPin,id:x.id,status:'rejected'}).catch(e=>toast(e.message));load()}}))});
    const appr=el('div',{class:'panel'},el('h3',{text:'Waiting for you · '+(pm.length+pi.length)}),pm.length||pi.length?el('div',{},...pm,...pi):el('div',{class:'empty',text:'Nothing to approve.'}));
    /* bonus */
    const bs=el('select',{id:'bn-s'},...A.board.map(r=>el('option',{value:r.id,text:r.name}))),bp=el('input',{id:'bn-p',type:'number',value:'20',style:'width:90px'}),bnote=el('input',{id:'bn-n',type:'text',placeholder:'e.g. Top reel of the week'});
    const bonus=el('div',{class:'panel'},el('h3',{text:'Bonus / minus points'}),el('div',{class:'form2'},el('label',{class:'f',for:'bn-s'},'Staff',bs),el('label',{class:'f',for:'bn-p'},'Points (minus allowed)',bp),el('label',{class:'f',for:'bn-n'},'Reason',bnote)),
      el('button',{class:'btn primary',type:'button',text:'Add',onclick:async()=>{try{await call('bonusAdd',{adminPin,staffId:bs.value,points:bp.value,note:bnote.value,date:todayStr<=A.range.to&&todayStr>=A.range.from?todayStr:A.range.to});toast('Added');load()}catch(e){toast(e.message)}}}),
      ...A.bonus.map(x=>el('div',{class:'hint',style:'display:flex;gap:8px;align-items:center'},el('span',{style:'flex:1',text:dm(x.date)+' · '+nm(x.staffId)+' · '+ptsTxt(+x.points)+' · '+(x.note||'')}),el('button',{class:'btn',type:'button',text:'Delete',onclick:async()=>{await call('bonusDelete',{adminPin,id:x.id});load()}}))));
    /* media log + accounts */
    const media=el('div',{class:'panel'},el('h3',{text:'Videos · last 14 days'}),A.recentMedia.length?el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...['Date','Staff','Video','Status','Instagram'].map(t=>el('th',{text:t})))),el('tbody',{},...A.recentMedia.map(m=>el('tr',{},el('td',{class:'mono',text:dm(m.date)}),el('td',{text:nm(m.staffId)}),el('td',{text:[m.product,m.concept,m.title].filter(Boolean).join(' · ')}),el('td',{text:m.status+(+m.reedits?' ×'+m.reedits:'')}),el('td',{},m.igLink?el('a',{href:m.igLink,target:'_blank',rel:'noopener',text:'Open'}):'')))))):el('div',{class:'empty',text:'No videos yet.'}));
    const acc=el('div',{class:'panel'},el('h3',{text:'Daily balance reports'}),A.accounts.length?el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...['Date','Banks','Cash','Expenses','Mismatch','Sent at'].map(t=>el('th',{text:t})))),el('tbody',{},...A.accounts.map(r=>{let b=[];try{b=JSON.parse(r.banks||'[]')}catch(e){}
      return el('tr',{},el('td',{class:'mono',text:dm(r.date)}),el('td',{text:b.map(x=>x.name+' '+rs(x.amount)).join(' · ')}),el('td',{class:'mono',text:rs(r.cash)}),el('td',{class:'mono',text:rs(r.expenses)}),el('td',{text:r.mismatch==='TRUE'?(r.fixed==='TRUE'?'Fixed':'⚠️ Open'):'—'}),el('td',{class:'mono',text:(r.submittedAt||'').slice(5)}))})))):el('div',{class:'empty',text:'No reports yet.'}));
    /* settings */
    const S=A.settings,inp={};const lbl={salesDailyMin:'Sales: normal orders a day',salesMonthTarget:'Sales: orders a month (target)',teamWeekTarget:'Team: orders a week',premiumPts:'Points per premium order',mediaDailyMin:'Media: approved videos a day',accountsBy:'Accounts report by (HH:MM)',prizeMin:'Weekly prize: minimum orders a week',prizeAmount:'Weekly prize: amount (₹)',prizeWho:'Weekly prize goes to'};
    const set=el('div',{class:'panel'},el('h3',{text:'Arena rules'}),el('div',{class:'form2'},...Object.keys(lbl).filter(k=>S[k]!==undefined).map(k=>{inp[k]=k==='prizeWho'?el('select',{id:'ar-'+k},el('option',{value:'all',text:'Everyone who reaches the minimum',selected:S[k]!=='top'}),el('option',{value:'top',text:'Only the best sales person',selected:S[k]==='top'})):el('input',{id:'ar-'+k,type:k==='prizeAmount'||k==='prizeMin'?'number':'text',inputmode:k==='prizeAmount'||k==='prizeMin'?'numeric':null,value:k==='prizeAmount'?(S[k]||PRIZE_DEF.amount):S[k]});return el('label',{class:'f',for:'ar-'+k},lbl[k],inp[k])})),
      el('button',{class:'btn',type:'button',text:'Save rules',onclick:async()=>{const s={};Object.keys(inp).forEach(k=>s[k]=inp[k].value);try{await call('arenaSettings',{adminPin,settings:s});toast('Rules saved');load()}catch(e){toast(e.message)}}}));
    box.replaceChildren(el('div',{class:'toolbar'},el('h3',{text:'Weekly Arena'}),nav),arenaTeam(A),arenaPrize(A,load),appr,arenaBoardList(A,null,true),tbl,bonus,media,acc,set)};
  load();return[box]}

function portalOut(){goHome()}
async function ordersBoot(){show('orders');if(!me){goHome();return}ordersHome(null,1)}
let myOrders=[];
function openMgr(access,tab){adminPin='m:'+me.id+':'+me.pin;mgrAccess=access.slice();adminView=tab||(ADMIN_TABS.find(([v])=>can(v))||['orders'])[0];openAdmin();adminPin='m:'+me.id+':'+me.pin;mgrAccess=access.slice();document.querySelector('.brand h1').textContent=me.name}
/* SPEED (Jan 2027): the last copy of my page is kept on this phone (until log out) and shown at once; the sheet is read behind it.
   quick=1 → show the saved copy first. Only tabs that do not save old typed values back use it (MY_QUICK); work / leads / design / content
   always wait for the sheet. While someone is typing, the new data is kept but the page is not redrawn, so nothing typed is lost. */
const MY_QUICK=['day','arena','att','orders','cust'],MY_FRESH=60000;
let myCache=null,mySeq=0,myDirty=false;
try{myCache=JSON.parse(LS.get('couplo_my')||'null')}catch(e){myCache=null}
function myForget(){myCache=null;mySeq++;LS.del('couplo_my')}
function myKeep(d,id){myCache={id,month:d.month,at:Date.now(),d};LS.set('couplo_my',JSON.stringify(myCache))}
/* an order just saved goes into the saved copy, so it shows at once */
function myPut(o){const c=myCache;if(!o||!o.id||!c||!me||c.id!==me.id||String(o.date||'').slice(0,7)!==c.month)return;
  const l=c.d.orders||(c.d.orders=[]),i=l.findIndex(x=>x.id===o.id);if(i>=0)l[i]={...l[i],...o};else l.push(o);c.at=0;LS.set('couplo_my',JSON.stringify(c))}
['input','change'].forEach(t=>$('#orders').addEventListener(t,()=>{myDirty=true},true));
$('#orders').addEventListener('click',e=>{if(e.target.closest&&e.target.closest('.panel button'))myDirty=true},true);
async function ordersHome(edit,quick){
  const box=$('#orders');
  portalMonth=portalMonth||ymOf(new Date());
  const who=me,seq=++mySeq,c=myCache;
  const have=quick&&c&&c.id===me.id&&c.month===portalMonth&&c.d.today===ymd(new Date())&&(MY_QUICK.includes(portalTab)||(portalTab==='auto'&&me.sales));
  if(have){myDraw(box,c.d,edit);if(Date.now()-c.at<MY_FRESH)return}
  let d;
  try{d=await call('myData',{staffId:me.id,pin:me.pin,month:portalMonth})}
  catch(e){if(me!==who||seq!==mySeq)return;if(/PIN|not found|login is closed/i.test(e.message)){toast(e.message);portalOut();return}if(have){toast('Slow internet — showing the last saved copy');return}box.replaceChildren(el('div',{class:'empty',text:'Cannot reach the sheet. Check the internet.'}));return}
  if(me!==who||seq!==mySeq)return; /* logged out, or a newer load has started */
  d.orders=(d.orders||[]).sort(mySort);
  const same=have&&JSON.stringify(c.d.orders)===JSON.stringify(d.orders)&&c.d.unlocked===d.unlocked&&c.d.unlockAsked===d.unlockAsked&&JSON.stringify(c.d.att)===JSON.stringify(d.att)&&JSON.stringify(c.d.products)===JSON.stringify(d.products)&&JSON.stringify(c.d.myLeads)===JSON.stringify(d.myLeads);
  myKeep(d,me.id);
  if(same||(have&&(portalTab==='arena'||portalTab==='cust'))){myOrders=d.orders;return} /* nothing new, or the tab reads its own data */
  if(have&&(edit||myDirty)){myOrders=d.orders;if(d.products)products=d.products;return} /* someone is typing: leave the form alone */
  myDraw(box,d,edit);
}
const mySort=(a,b)=>(b.createdAt||b.date).localeCompare(a.createdAt||a.date);
function myDraw(box,d,edit){
  myDirty=false;
  me.sales=d.sales;if(d.products)products=d.products;
  myOrders=d.orders.sort(mySort);
  const now=new Date(),opts=[0,1,2].map(i=>{const x=new Date(now.getFullYear(),now.getMonth()-i,1);return el('option',{value:ymOf(x),selected:ymOf(x)===portalMonth,text:MON[x.getMonth()]+' '+x.getFullYear()})});
  const head=el('div',{class:'toolbar'},el('div',{style:'font:600 22px var(--f-display)',text:me.name}),
    el('div',{class:'row'},el('select',{id:'pm','aria-label':'Month',onchange:e=>{portalMonth=e.target.value;ordersHome()}},...opts),el('button',{class:'btn',type:'button',text:'Change PIN',onclick:changeMyPin}),el('button',{class:'btn',type:'button',text:'Log out',onclick:portalOut})));
  myTasks=d.tasks||[];myWork=d.work||[];
  if(d.category==='Regular'&&!me.sales){myTasks=[];myWork=[]} /* Regular staff see only attendance */
  const isProd=/Design|Printing/.test(d.category||'');
  const tabList=(isProd?[['design',/Design/.test(d.category)?'🎨 Design work':'🖨️ Printing work']]:[]).concat(me.sales?[['day','⭐ My day']]:[]).concat(me.sales&&d.callList?[['call','📞 Call first']]:[]).concat([['arena','🏆 Arena'],['att','My attendance']]).concat(me.sales?[['orders','My orders'],['cust','👥 My customers']]:[]).concat(myTasks.length?[['work','My work']]:[]).concat(d.hr?[['leads','Daily leads']]:[]).concat(d.content?[['content','🎬 Content']]:[]).concat(me.sales||isProd?[['op','🧵 Outside work']]:[]);
  if(portalTab==='auto')portalTab=d.content?'content':isProd?'design':me.sales?'day':myTasks.length?'work':'att';
  if(!tabList.some(t=>t[0]===portalTab))portalTab='att';
  me.portalTabs=tabList;const given=ADMIN_TABS.filter(([v])=>hasTab(d.access,v));
  const tabs=el('nav',{class:'tabs',role:'tablist'},...tabList.map(([v,t])=>el('button',{role:'tab',type:'button','aria-selected':String(portalTab===v),text:t,onclick:()=>{portalTab=v;ordersHome(null,1)}})),
    ...given.map(([v,t])=>el('button',{role:'tab',type:'button','aria-selected':'false',text:t,onclick:()=>openMgr(d.access,v)})));
  const body=portalTab==='content'?myContentView():portalTab==='design'?myDesignView():portalTab==='day'?myDayView(d):portalTab==='call'?myCallView():portalTab==='arena'?myArenaView():portalTab==='att'?myAttendance(d):portalTab==='work'?myWorkView(d):portalTab==='leads'?hrLeadsView(d):portalTab==='cust'?myCustomersView():portalTab==='op'?myOpView():myOrdersView(edit,d);
  const warn=me.pin==='1234'?el('div',{class:'banner'},'You are using the default PIN 1234. ',el('button',{class:'btn',type:'button',text:'Change PIN now',onclick:changeMyPin})):null;
  box.replaceChildren(...[head,warn,d.sales?prizeBanner(d):null,tabs,...body].filter(Boolean));
}
function changeMyPin(){let first=null;
  const ask=()=>pinSheet({title:first?'Repeat new PIN':'New PIN',onDone:async v=>{
    if(!first){first=v;setTimeout(ask,150);return}
    if(v!==first){first=null;toast('PINs did not match.');setTimeout(ask,150);return}
    try{await call('changeMyPin',{staffId:me.id,pin:me.pin,newPin:v});me.pin=v;LS.set('couplo_me',JSON.stringify(me));closeOv();toast('PIN changed')}catch(e){closeOv();toast(e.message)}}});
  ask()}
function myAttendance(d){
  const recs={};d.att.forEach(r=>recs[r.date]=r);
  if(Number(d.minHours)>0)adminMinH=Number(d.minHours);
  const dates=monthDates(d.month).filter(x=>ymd(x)<=d.today);
  let full=0,half=0,leave=0,wfh=0,late=0,early=0,absent=0,mins=0,otT=0;
  const rows=dates.slice().reverse().map(x=>{const ds=ymd(x),sun=x.getDay()===0,r=recs[ds];let st,cls='',hrs='',ot=0;
    if(!r){if(sun){st='Sunday';cls='c-hrs'}else if(ds===d.today){st='Not checked in yet';cls='c-hrs'}else{st='Absent';cls='flag';absent++}}
    else if(r.status==='leave'){st='Leave';leave++}
    else if(r.status==='wfh'){st='Work from home';wfh++}
    else{const a=inMin(r.in,r.date),b=toMin(r.out);st=t12(r.in)+' – '+(r.out?t12(r.out):'no OUT');if(a!=null&&b!=null){const h=b-a;mins+=h;hrs=fmtMin(h);if(h>=360)full++;else half++;ot=otMin(r);otT+=ot}else if(ds!==d.today){cls='flag'}else full+=0;if(r.lateReason)late++;if(r.earlyReason)early++}
    return el('tr',{class:sun?'sun':''},el('th',{},el('span',{class:'mono',text:pad2(x.getDate())}),' '+DAYS[x.getDay()].slice(0,3)),el('td',{class:'mono '+cls,text:st}),el('td',{class:'mono c-hrs',text:hrs}),el('td',{class:'mono',style:ot?'color:#0a7a3d;font-weight:600':'',text:ot?fmtMin(ot):''}),
      el('td',{class:'c-hrs',text:r?[r.lateReason?'Late: '+r.lateReason:'',r.earlyReason?'Early: '+r.earlyReason:'',r.note||''].filter(Boolean).join(' · '):''}))});
  const stat=(n,l)=>el('div',{},el('b',{class:'mono',text:String(n)}),el('span',{text:l}));
  return[el('div',{class:'panel'},el('h3',{text:'Summary'}),el('div',{class:'stats'},stat(full,'Full days'),stat(half,'Half days'),stat(leave,'Leave'),stat(absent,'Absent'),stat(wfh,'WFH'),stat(late,'Late'),stat(early,'Left early'),stat(fmtMin(mins),'Total hours'),(full+half+wfh)<OT_MIN_DAYS&&otT?stat('0h 00m','Overtime (needs '+OT_MIN_DAYS+' working days, you have '+(full+half+wfh)+')'):stat(otT?fmtMin(otT):'0h 00m','Overtime')),
      el('p',{class:'hint',text:'Office rule: in by '+t12(d.lateAfter)+', at least '+d.minHours+' hours a day. From 14 Nov, hours count from 9:30 AM even if you come earlier. Under 6 hours counts as a half day. Overtime = time worked beyond '+d.minHours+' hours a day, and it is added only if you work at least '+OT_MIN_DAYS+' days in the month. If something is wrong, tell HR.'})),
    el('div',{class:'panel'},el('h3',{text:'Day by day'}),el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...['Date','In – Out','Hours','OT','Reason / note'].map(t=>el('th',{text:t})))),el('tbody',{},...rows))))];
}
function myOrdersView(edit,d){
  const td=ymd(new Date());const today=myOrders.filter(o=>o.date===td);
  const sum=a=>a.reduce((t,o)=>t+(+o.amount||0),0);
  const thisMonth=d.month===ymOf(new Date());
  const info=el('p',{class:'hint',text:'Today: '+today.length+' orders · '+rs(sum(today))+'  ·  '+MON[+d.month.slice(5)-1]+': '+myOrders.length+' orders · '+rs(sum(myOrders))});
  /* order date: today or yesterday; when admin unlocks dates for today, up to 4 days back */
  const backDays=(d.unlocked?[0,1,2,3,4]:[0,1]).map(i=>addDays(td,-i)), minD=backDays[backDays.length-1];
  const lockD=!!(edit&&edit.date<minD);
  const dLabel=(ds,i)=>(i===0?'Today':i===1?'Yesterday':i+' days ago')+' · '+ds.slice(8)+'/'+ds.slice(5,7);
  const odt=el('select',{id:'o-sdt','aria-label':'Order date'},...(lockD?[el('option',{value:edit.date,text:edit.date.slice(8)+'/'+edit.date.slice(5,7)})]:backDays.map((ds,i)=>el('option',{value:ds,selected:ds===(edit?edit.date:td),text:dLabel(ds,i)}))));
  if(lockD)odt.disabled=true;
  const why=el('input',{id:'o-why',type:'text',placeholder:'Which orders / why late (optional)',autocomplete:'off',style:'flex:1;min-width:0'});
  const ask=d.unlocked?null:d.unlockAsked?el('p',{class:'hint',style:'font-weight:600',text:'⏳ Asked admin to unlock older dates — waiting. Tap Refresh after admin approves.'})
    :el('div',{class:'row',style:'flex-wrap:nowrap'},why,el('button',{class:'btn',type:'button',text:'🔓 Ask admin',onclick:async e=>{e.target.disabled=true;try{const j=await call('askUnlock',{staffId:me.id,pin:me.pin,note:why.value});toast(j.unlocked?'Already unlocked':'Sent to admin');ordersHome()}catch(x){toast(/Unknown action|Not a sales/i.test(x.message)?'Ask admin directly (app update pending).':x.message);e.target.disabled=false}}}));
  const dateBox=thisMonth?el('div',{class:'panel'},el('label',{class:'f',for:'o-sdt'},'Order date (which day did the customer order?)',odt),el('p',{class:'hint',text:d.unlocked?'Admin has opened older dates for you today only (up to 4 days back).':'Enter every order the same day. Forgot one from yesterday? Pick Yesterday. Older than that — ask admin to unlock.'}),ask):null;
  const form=thisMonth?orderForm(edit,async data=>{
    const want=lockD?edit.date:(odt.value||td);data.date=want;
    const dup=sameDayOrder(myOrders,data,me.id,want);if(dup)throw new Error(dupMsg(dup));
    let j;
    if(data.id){j=await call('editOrder',{staffId:me.id,pin:me.pin,order:data});toast('Order updated')}
    else{j=await call('addOrder',{staffId:me.id,pin:me.pin,order:data});toast('Saved · '+j.order.orderNo+(want!==td?' · '+want.slice(8)+'/'+want.slice(5,7):''))}
    if(j&&j.order&&j.order.date!==want)toast('Saved with date '+j.order.date+' — the sheet script (Code.gs) needs the new version. Tell Murshid.');
    myPut(j&&j.order);ordersHome(null,1)},{date:()=>lockD?edit.date:odt.value,find:(p,id)=>call('myCrmFind',{staffId:me.id,pin:me.pin,phone:p,id})}):null;
  /* tracking + COD status of my own orders, so sales can answer "where is my parcel?" and send the tracking link */
  const cods=myOrders.filter(o=>o.payment==='cod'),stName=o=>(COD_ST.find(x=>x[0]===codSt(o))||['',''])[1];
  const trk=o=>o.awb?el('div',{},el('div',{class:'hint',style:'font-size:12px;margin:0',text:(courOf(o)?courOf(o)+' · ':'')+o.awb}),trackBtns(o)):el('span',{class:'hint',text:o.dispatched==='TRUE'?'Sent · no tracking yet':'Not sent'});
  const mq={v:'',all:false},tb=el('div',{class:'mycards'});
  const crmChip=o=>o.crm?el('span',{class:'chip',style:'background:var(--ok-soft);color:var(--ok)',text:crmTxt(o.crm)}):o.date>=CRM_FROM?el('span',{class:'chip',style:'background:var(--warn-soft);color:var(--warn)',text:'Source not set'}):null;
  const myCard=o=>{const num=String(o.phone||'').replace(/\D/g,'');
    return el('div',{class:'mycard'},
      el('div',{style:'display:flex;justify-content:space-between;gap:8px;align-items:baseline'},el('b',{text:o.orderNo+(o.customer?' · '+o.customer:'')}),el('span',{class:'hint mono',style:'font-size:13px',text:o.date.slice(8)+'/'+o.date.slice(5,7)})),
      num?el('div',{style:'display:flex;gap:6px;align-items:center'},el('span',{class:'mono',style:'flex:1;min-width:0;font-size:16px',text:num}),copyBtn(()=>num,'')):null,
      num?waBtn(()=>num):null,
      el('div',{class:'hint',style:'font-size:13.5px'},[o.district,o.product+typeTag(o)].filter(Boolean).join(' · ')),
      el('div',{style:'display:flex;gap:6px;flex-wrap:wrap;align-items:center'},el('b',{class:'mono',text:o.amount?rs(o.amount):'—'}),el('span',{text:payTxt(o)}),o.payment==='cod'?el('span',{class:'hint',style:'font-size:13px;font-weight:600',text:stName(o)}):null,crmChip(o)),
      el('div',{style:'display:flex;justify-content:space-between;gap:8px;align-items:flex-end;flex-wrap:wrap'},trk(o),thisMonth?el('button',{class:'btn',type:'button',text:'Edit',onclick:()=>{ordersHome(o,1);window.scrollTo(0,0)}}):null))};
  const drawMy=()=>{const q=mq.v.trim().toUpperCase(),hit=myOrders.filter(o=>!q||[o.orderNo,o.customer,o.phone,o.awb,o.district].some(v=>String(v||'').toUpperCase().includes(q))),shown=mq.all?hit:hit.slice(0,30);
    tb.replaceChildren(...shown.map(myCard),...(hit.length>shown.length?[el('button',{class:'btn',type:'button',text:'Show all '+hit.length+' orders',onclick:()=>{mq.all=true;drawMy()}})]:[]),...(hit.length?[]:[el('div',{class:'empty',text:'No order matches.'})]))};
  drawMy();
  const codLine=cods.length?el('p',{class:'hint',style:'font-weight:600',text:'COD: '+cods.length+' orders · on the way '+cods.filter(o=>codSt(o)==='shipped').length+' · delivered, cash pending '+cods.filter(o=>codSt(o)==='delivered').length+' · cash received '+cods.filter(o=>codSt(o)==='paid').length+' · returned '+cods.filter(o=>codSt(o)==='returned').length}):null;
  const list=el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:'My orders'}),el('input',{type:'search',placeholder:'Search no., customer, phone, tracking…',oninput:e=>{mq.v=e.target.value;drawMy()}})),codLine,
    el('p',{class:'hint',text:'Tracking shows here once dispatch adds it. Use Send on WhatsApp to give the customer the tracking details.'}),
    myOrders.length?tb:el('div',{class:'empty',text:'No orders in this month.'}));
  return[info,dateBox,form,list];
}

/* Sales staff: their own customers only (built from their own orders, all time). Tap a customer to call / WhatsApp,
   see their orders, or fix name / phone / district / pincode — the fix goes to all of this staff's orders for that customer. */
let myCustQ='',myCustMiss=false;
function myCustomersView(){
  const box=el('div',{class:'panel'},el('h3',{text:'My customers'}),el('div',{class:'empty',text:'Loading your customers…'}));
  (async()=>{
    let j;try{j=await call('myCustomers',{staffId:me.id,pin:me.pin})}
    catch(e){box.replaceChildren(el('h3',{text:'My customers'}),el('div',{class:'empty',text:/Unknown action/i.test(e.message)?'Update the sheet script (Code.gs) first.':e.message}));return}
    const by={};j.orders.forEach(o=>{const k=custKey(o)||'id:'+o.id;(by[k]=by[k]||[]).push(o)});
    const list=Object.entries(by).map(([k,os])=>{os.sort((a,b)=>String(a.date).localeCompare(String(b.date)));const l=os[os.length-1];
      const fp=String(l.phone||'').replace(/\D/g,'').slice(-10);return{key:k,os,fm:(j.firstMsg||{})[fp]||null,name:l.customer||'—',phone:l.phone||'',district:l.district||'',pincode:l.pincode||'',n:os.length,v:visitDays(os),amt:os.reduce((t,o)=>t+(+o.amount||0),0),first:os[0].date,last:l.date}})
      .sort((a,b)=>b.last.localeCompare(a.last));
    const rep=list.filter(c=>c.v>1).length;
    const tb=el('tbody',{}),cnt=el('span',{class:'hint',style:'margin:0'}),cards=el('div',{class:'ccards'}),phone=matchMedia('(max-width:640px)').matches;
    const draw=()=>{const q=myCustQ.trim().toUpperCase();const rows=list.filter(c=>(!myCustMiss||!c.fm)&&(!q||[c.name,c.phone,c.district,c.pincode,...c.os.map(o=>o.orderNo)].some(v=>String(v||'').toUpperCase().includes(q))));
      cnt.textContent=rows.length+' of '+list.length;
      if(phone){cards.replaceChildren(...rows.slice(0,300).map(c=>{const wa=waLink(c.phone);return el('div',{class:'ccard'+(c.fm?'':' miss'),onclick:()=>myCustSheet(c)},
        el('div',{class:'who'},el('b',{text:c.name+(c.v>1?' ⟳':'')}),el('small',{text:[c.phone,c.district].filter(Boolean).join(' · ')}),el('small',{text:c.n+' order'+(c.n>1?'s':'')+' · '+(c.amt?rs(c.amt):'—')+' · last '+dm(c.last)+'/'+c.last.slice(2,4)}),el('small',{style:c.fm?'':'color:var(--warn);font-weight:600',text:c.fm?'First message '+dm(c.fm[0])+'/'+c.fm[0].slice(2,4):'⚠ First message date missing'})),
        c.phone?el('a',{class:'ic',href:'tel:'+String(c.phone).replace(/[^\d+]/g,''),'aria-label':'Call '+c.name,text:'📞',onclick:e=>e.stopPropagation()}):null,
        wa?el('a',{class:'ic',href:wa,target:'_blank',rel:'noopener','aria-label':'WhatsApp '+c.name,text:'💬',onclick:e=>e.stopPropagation()}):null)}));return}
      tb.replaceChildren(...rows.slice(0,300).map(c=>el('tr',{class:c.fm?'':'miss',style:'cursor:pointer',onclick:()=>myCustSheet(c)},el('th',{text:c.name+(c.v>1?' ⟳':'')}),el('td',{class:'mono',text:c.phone}),el('td',{text:c.district}),el('td',{class:'mono',text:c.pincode}),
        el('td',{class:'mono',text:String(c.n)}),el('td',{class:'mono',text:c.amt?rs(c.amt):'—'}),el('td',{style:c.fm?'':'color:var(--warn);font-weight:600',text:c.fm?dm(c.fm[0])+'/'+c.fm[0].slice(2,4):'Missing'}),el('td',{text:dm(c.first)+'/'+c.first.slice(2,4)}),el('td',{text:dm(c.last)+'/'+c.last.slice(2,4)}))))};
    const qI=el('input',{id:'mc-q',type:'search',placeholder:'Search name, phone, place, order no…',value:myCustQ,oninput:e=>{myCustQ=e.target.value;draw()}});
    const chA=el('button',{type:'button',class:'fchip',text:'All ('+list.length+')'}),chM=el('button',{type:'button',class:'fchip warnchip',text:'⚠ First message missing ('+list.filter(c=>!c.fm).length+')'});
    const setMiss=v=>{myCustMiss=v;chA.classList.toggle('on',!v);chM.classList.toggle('on',v);draw()};chA.onclick=()=>setMiss(false);chM.onclick=()=>setMiss(true);
    setMiss(myCustMiss);
    box.replaceChildren(el('div',{class:'toolbar'},el('h3',{text:'My customers ('+list.length+')'}),cnt),
      el('div',{class:'stats'},el('div',{},el('b',{class:'mono',text:String(list.length)}),el('span',{text:'Customers'})),el('div',{},el('b',{class:'mono',text:String(rep)}),el('span',{text:'Repeat ⟳'})),el('div',{},el('b',{class:'mono',text:String(j.orders.length)}),el('span',{text:'Orders'}))),
      qI,
      el('div',{class:'fchips'},chA,chM),
      !list.length?el('div',{class:'empty',text:'No customers yet.'}):phone?cards:scrollBox(el('table',{},el('thead',{},el('tr',{},...['Customer','Phone','District','Pincode','Orders','Total','First message','First order','Last order'].map(h=>el('th',{text:h})))),tb)),
      el('p',{class:'hint',text:'Only your own customers. Tap a customer to call, WhatsApp, see their orders or fix their details. ⟳ = ordered more than once.'}))})();
  return[box]}
function myFmRow(c){
  const fp=String(c.phone||'').replace(/\D/g,'').slice(-10);
  if(c.fm&&c.fm[1]==='crm')return el('p',{class:'hint',style:'margin:0'},'First message: ',el('b',{text:dm(c.fm[0])+'/'+c.fm[0].slice(2,4)}),' (from CRM)');
  if(!fp)return null;
  const save=async v=>{await call('setFirstMsg',{staffId:me.id,pin:me.pin,phone:c.phone,date:v});c.fm=v?[v,'manual']:null};
  return el('div',{class:'row',style:'align-items:center;gap:8px'},
    c.fm?el('span',{},'First message: ',el('b',{text:dm(c.fm[0])+'/'+c.fm[0].slice(2,4)})):el('span',{style:'color:var(--warn);font-weight:600',text:'⚠ First message date missing'}),
    el('button',{class:'btn',type:'button',text:c.fm?'Change':'+ Add date',onclick:()=>fmDateSheet(c.name,c.phone,c.fm?c.fm[0]:'',c.first,async v=>{await save(v);setTimeout(()=>{myCustSheet(c);ordersHome()},50)})}))}
function myCustSheet(c){
  const wa=waLink(c.phone);
  const f=(id,label,val,attrs)=>el('label',{class:'f',for:id},label,el('input',Object.assign({id,type:'text',value:val||'',autocomplete:'off'},attrs||{})));
  const save=el('button',{class:'btn primary',type:'button',text:'Save changes',onclick:async()=>{
    const nc={customer:$('#mc-n').value,phone:$('#mc-p').value,district:$('#mc-d').value,pincode:$('#mc-pc').value};
    if(!nc.customer.trim()){toast('Enter the customer name.');return}
    save.disabled=true;try{const r=await call('editCustomer',{staffId:me.id,pin:me.pin,key:c.key,c:nc});closeOv();toast('Saved · updated in '+r.changed+' order'+(r.changed>1?'s':''));ordersHome()}
    catch(e){toast(/Unknown action/i.test(e.message)?'Update the sheet script (Code.gs) first.':e.message);save.disabled=false}}});
  openOv(el('h3',{text:c.name}),
    el('div',{class:'row'},c.phone?el('a',{class:'btn',href:'tel:'+String(c.phone).replace(/[^\d+]/g,''),text:'📞 Call'}):null,wa?el('a',{class:'btn',href:wa,target:'_blank',rel:'noopener',text:'WhatsApp'}):null),
    el('p',{class:'hint',style:'margin:0'},c.n+' order'+(c.n>1?'s':'')+' · '+(c.amt?rs(c.amt):'—')+' · first '+dm(c.first)+'/'+c.first.slice(2,4)+' · last '+dm(c.last)+'/'+c.last.slice(2,4)),
    myFmRow(c),
    el('details',{},el('summary',{text:'✏️ Edit customer details'}),
      el('div',{class:matchMedia('(max-width:640px)').matches?'form1':'form2',style:'margin-top:10px'},f('mc-n','Name',c.name==='—'?'':c.name,{style:'text-transform:uppercase'}),f('mc-p','Phone',c.phone,{type:'tel',inputmode:'tel'}),
        f('mc-d','District',c.district,{style:'text-transform:uppercase'}),f('mc-pc','Pincode',c.pincode,{inputmode:'numeric',maxlength:'6'})),
      el('p',{class:'hint',text:'Saving changes these details in all '+c.n+' of your order'+(c.n>1?'s':'')+' for this customer. Changes are logged.'}),save),
    el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...['Date','No.','Product','₹','Pay','Status'].map(h=>el('th',{text:h})))),
      el('tbody',{},...c.os.slice().reverse().map(o=>el('tr',{},el('th',{text:dm(o.date)+'/'+o.date.slice(2,4)}),el('td',{class:'mono',text:o.orderNo||''}),el('td',{text:o.product||'—'}),el('td',{class:'mono',text:+o.amount?rs(+o.amount):'—'}),
        el('td',{text:o.payment==='cod'?'COD':o.payment==='prepaid'?'Prepaid':'—'}),el('td',{text:/delivered|paid/.test(o.codStatus||'')?'Delivered':o.awb?'Shipped · '+o.awb:o.dispatched==='TRUE'?'Sent':'Not sent'})))))),
    el('div',{class:'row'},el('button',{class:'btn',type:'button',text:'Close',onclick:closeOv})))}

/* ---------- admin: orders & reports ---------- */
let adminOrders=[], allOrdersCache=null, orderScope='month', orderSearch='', of={staff:'',type:'',district:'',product:'',sent:'',pay:'',from:'',to:''};
/* which printing code an order belongs to: PHR, PFR, PPR, AFR, AHR, T SHIRT… (others keep their own name) */
function prodCode(o){const p=pkey(o.product),a=o.type==='affordable'?'A':'P';
  if(!p)return'';if(/T.?SHIRT/.test(p))return'T SHIRT';if(/TURKEY|TARKY/.test(p))return'TURKEY';if(/\bCAP\b/.test(p))return'CAP';
  if(/PANT/.test(p))return a+'PR';if(/HALF/.test(p))return a+'HR';if(/FULL/.test(p))return a+'FR';return p}
const CODE_NAMES={PHR:'PREMIUM HALF ROMBER',PFR:'PREMIUM FULL ROMBER',PPR:'PREMIUM PANT ROMBER',AHR:'AFFORDABLE HALF ROMBER',AFR:'AFFORDABLE FULL ROMBER',APR:'AFFORDABLE PANT ROMBER'};
function productReport(src,m,showPrinted){
  const g={};orderLines(src).forEach(o=>{const c=prodCode(o);if(!c)return;const r=g[c]=g[c]||{c,n:0,q:0,a:0,p:0,af:0};r.n++;r.q+=(+o.qty||1);r.a+=(+o.amount||0);o.type==='affordable'?r.af+=(+o.qty||1):r.p+=(+o.qty||1)});
  const printed={};if(showPrinted)adminWork.filter(w=>w.taskId==='printed-items').forEach(w=>Object.entries(colParse(w.value)).forEach(([c,q])=>printed[c]=(printed[c]||0)+(+q||0)));
  Object.keys(printed).forEach(c=>{g[c]=g[c]||{c,n:0,q:0,a:0,p:0,af:0}});
  const order=['PHR','PFR','PPR','AHR','AFR','APR','T SHIRT','TURKEY','CAP'];
  const rows=Object.values(g).sort((x,y)=>{const i=order.indexOf(x.c),j=order.indexOf(y.c);return(i<0?99:i)-(j<0?99:j)||y.q-x.q});
  const tot=rows.reduce((t,r)=>({p:t.p+r.p,af:t.af+r.af,q:t.q+r.q,a:t.a+r.a,pr:t.pr+(printed[r.c]||0)}),{p:0,af:0,q:0,a:0,pr:0});
  const head=['Product','Premium','Affordable','Total sold','Sales ₹'].concat(showPrinted?['Printed']:[]);
  return el('div',{class:'panel'},el('h3',{text:'Products sold'+(showPrinted?' & printed':'')+' · '+(orderScope==='all'?'all time':MON[+m.slice(5)-1]+' '+m.slice(0,4))}),
    el('p',{class:'hint',text:'Pieces sold of each product, from the orders. '+(showPrinted?'"Printed" comes from Jaseera\'s daily work, so you can see if printing is keeping up. ':'')+'The filters above apply here too (except Printed).'}),
    rows.length?el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...head.map(h=>el('th',{text:h})))),
      el('tbody',{},...rows.map(r=>el('tr',{},el('th',{},CODE_NAMES[r.c]||r.c,CODE_NAMES[r.c]?el('span',{class:'c-hrs',text:' ('+r.c+')'}):null),
        el('td',{class:'mono',text:r.p?String(r.p):'—'}),el('td',{class:'mono',text:r.af?String(r.af):'—'}),el('td',{class:'mono',style:'font-weight:700',text:String(r.q)}),el('td',{class:'mono',text:r.a?rs(r.a):'—'}),
        ...(showPrinted?[el('td',{class:'mono',text:printed[r.c]?String(printed[r.c]):'—'})]:[])))),
      el('tfoot',{},el('tr',{},el('th',{text:'Total'}),el('td',{class:'mono',text:String(tot.p)}),el('td',{class:'mono',text:String(tot.af)}),el('td',{class:'mono',text:String(tot.q)}),el('td',{class:'mono',text:rs(tot.a)}),...(showPrinted?[el('td',{class:'mono',text:String(tot.pr)})]:[]))))):
      el('div',{class:'empty',text:'No orders with a product in this period.'}));
}
/* ---------- courier tracking ---------- */
const COURIERS=['Speed and Safe','ST Courier','DTDC','India Post'];
/* All COD orders go by India Post — courier is fixed for them */
const COD_COURIER='India Post';
const courOf=o=>o&&o.payment==='cod'?COD_COURIER:((o&&o.courier)||'');
/* Each courier's own tracking site. Official sites ask for the number (some with a captcha), so Track copies the number to paste.
   Speed and Safe = Sree Gokulam Speed & Safe. Any other courier keeps 17TRACK with the number filled in. */
const IP_SITE='https://www.indiapost.gov.in/';
const COURIER_SITES_BASE=[[/india\s*post|speed\s*post|\bems\b/i,'India Post',IP_SITE],[/dtdc/i,'DTDC','https://www.dtdc.com/track-your-shipment/'],[/\bst\b|st\s*courier/i,'ST Courier','https://stcourier.com/'],[/speed\s*(and|&)\s*safe|gokulam/i,'Speed and Safe','https://www.gokulamspeedandsafe.com/speedandsafe-tracking/']];
const isPost=o=>/^[A-Z]{2}\d{9}IN$/i.test(String(o&&o.awb||'').trim())||/india\s*post|speed\s*post/i.test(String(o&&o.courier||''))||(o&&o.payment==='cod');
let COURIER_SITES=COURIER_SITES_BASE.slice();
function courierSite(o){if(isPost(o))return['India Post',IP_SITE];const c=String(o&&o.courier||'');const hit=COURIER_SITES.find(([re])=>re.test(c));return hit?[hit[1],hit[2]]:null}
const t17=awb=>'https://t.17track.net/en#nums='+encodeURIComponent(String(awb||'').trim());
const trackUrl=(awb,o)=>{const cs=o?courierSite(o):(/^[A-Z]{2}\d{9}IN$/i.test(String(awb||'').trim())?['India Post',IP_SITE]:null);return cs?cs[1]:t17(awb)};
function trackMsg(o){return 'Hi '+(o.customer?String(o.customer).split(' ')[0]:'')+', your Couplo order'+(o.orderNo?' '+o.orderNo:'')+' has been shipped'+(o.courier?' via '+o.courier:'')+'.\nTracking no: '+o.awb+(courierSite(o)?'\nTrack on '+courierSite(o)[0]+': '+courierSite(o)[1]+' (type the tracking no. in the Track box)':'\nTrack here: '+trackUrl(o.awb,o))+'\nOrder status anytime: https://couplobabyset-max.github.io/couplo-app/track.html'+'\n\nThank you for choosing Couplo Design Studio 💜'}

/* ---------- Couriers tab (Dec 2026): the courier list lives in the sheet (Settings → couriers).
   Owner and staff with Orders access (Mashida) add / edit couriers here; Dispatch, COD and Track use the active ones. ---------- */
let courList=null,courAsked=false,courErr='';
const reEsc=t=>String(t).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function courApply(list){
  courList=list||[];
  const act=courList.filter(c=>c.active!==false);
  const main=act.filter(c=>c.kind!=='sometimes').map(c=>c.name),some=act.filter(c=>c.kind==='sometimes').map(c=>c.name);
  const names=main.concat(some);if(!names.length)return;
  COURIERS.splice(0,COURIERS.length,...names);TRACK_COURIERS.splice(0,TRACK_COURIERS.length,...names);
  COURIER_SITES=courList.filter(c=>c.link&&!/india\s*post/i.test(c.name)).map(c=>[new RegExp('^\\s*'+reEsc(c.name)+'\\s*$','i'),c.name,c.link]).concat(COURIER_SITES_BASE);
}
function courLoad(force){
  if((courAsked&&!force)||!adminPin)return;courAsked=true;
  call('couriers',{adminPin}).then(j=>courJoin(j.couriers)).then(l=>{courErr='';courLocal=false;courApply(l);if(adminView==='couriers'||adminView==='dispatch')renderAdmin()})
    .catch(e=>{if(courOld(e)){courErr='';courLocal=true;courApply(courMine()||COURIER_START.map(c=>({...c})))}else courErr=e.message;if(adminView==='couriers'||(courLocal&&adminView==='dispatch'))renderAdmin()});
}
/* The sheet script on the server is older than the Couriers tab: keep the list on this phone, and send it to the sheet once the script is updated.
   (An old script answers "Unknown action" to the owner and "No access" to staff.) */
let courLocal=false;
const courOld=e=>/Unknown action|No access/i.test(e&&e.message||'');
const COURIER_START=[['Speed and Safe','https://www.gokulamspeedandsafe.com/speedandsafe-tracking/','main'],['India Post','https://www.indiapost.gov.in/','main'],['ST Courier','https://stcourier.com/','sometimes'],['DTDC','https://www.dtdc.com/track-your-shipment/','sometimes'],['Professional Couriers','https://www.tpcindia.com/','sometimes']].map(([name,link,kind])=>({name,person:'',phone:'',link,kind,active:true}));
const courMine=()=>{try{const l=JSON.parse(LS.get('courList')||'null');return Array.isArray(l)&&l.length?l:null}catch(e){return null}};
async function courJoin(srv){
  const mine=courMine();if(!mine)return srv;
  const key=c=>[c.name,c.person,c.phone,c.link,c.kind,c.active!==false].join('|'),fresh=srv.map(key).join()===COURIER_START.map(key).join();
  let l=mine;
  if(!fresh){l=srv.map(c=>{const m=mine.find(x=>x.name.toLowerCase()===c.name.toLowerCase());return m?{...c,person:c.person||m.person,phone:c.phone||m.phone,link:c.link||m.link}:c});
    mine.forEach(m=>{if(!l.some(c=>c.name.toLowerCase()===m.name.toLowerCase()))l.push(m)})}
  try{const j=await call('couriers',{adminPin,set:true,list:l});LS.set('courList','');return j.couriers}catch(e){return l}
}
async function courSave(list,msg){
  if(courLocal){const l=list.map(c=>({...c,link:c.link&&!/^https?:\/\//i.test(c.link)?'https://'+c.link:c.link}));LS.set('courList',JSON.stringify(l));courApply(l);toast((msg||'Saved')+' on this phone');renderAdmin();return}
  const j=await call('couriers',{adminPin,set:true,list});courApply(j.couriers);toast(msg||'Saved');renderAdmin();
}
function viewCouriers(){
  if(courErr)return[el('div',{class:'panel'},el('p',{class:'hint',style:'color:#b42318',text:'Could not load the courier list: '+courErr}),el('button',{class:'btn',type:'button',text:'Try again',onclick:()=>{courErr='';courLoad(true);renderAdmin()}}))];
  if(!courList)return[el('div',{class:'empty',text:'Loading couriers…'})];
  const used={};(allOrdersCache||adminOrders||[]).forEach(o=>{const c=courOf(o);if(c&&o.awb)used[c]=(used[c]||0)+1});
  const row=(c,i)=>el('div',{class:'staffrow'},
    el('div',{},
      el('div',{style:'font-weight:600',text:c.name+(c.active===false?' (hidden)':'')}),
      el('div',{class:'meta',text:[c.person,c.phone].filter(Boolean).join(' · ')||'No contact added'}),
      el('div',{class:'meta',text:(used[c.name]||0)+' parcels this month'+(c.link?'':' · no tracking link')})),
    el('span',{style:'display:inline-flex;gap:6px;flex-wrap:wrap'},
      c.phone?el('a',{class:'btn',href:'tel:'+c.phone.replace(/\s/g,''),text:'📞 Call'}):null,
      c.phone?el('a',{class:'btn',href:'https://wa.me/'+(c.phone.replace(/\D/g,'').length===10?'91':'')+c.phone.replace(/\D/g,''),target:'_blank',rel:'noopener',text:'WhatsApp'}):null,
      el('button',{class:'btn',type:'button',text:'Edit',onclick:()=>editCourier(c,i)})));
  const main=courList.map((c,i)=>[c,i]).filter(([c])=>c.kind!=='sometimes'),some=courList.map((c,i)=>[c,i]).filter(([c])=>c.kind==='sometimes');
  const block=(title,arr)=>el('div',{class:'panel'},el('h3',{text:title+' ('+arr.length+')'}),arr.length?el('div',{},...arr.map(([c,i])=>row(c,i))):el('div',{class:'empty',text:'None.'}));
  return[el('div',{class:'toolbar'},el('p',{class:'hint',style:'margin:0',text:'The couriers shown when you add tracking in Dispatch and COD. Hide a courier you no longer use instead of deleting it. India Post always stays (all COD goes by India Post).'}),
      el('button',{class:'btn primary',type:'button',text:'+ Add courier',onclick:()=>editCourier({kind:'sometimes',active:true},-1)})),
    ...(courLocal?[el('p',{class:'hint',style:'margin:0',text:'Changes here stay on this phone for now. They go to every phone by themselves after the sheet script (Code.gs) is updated.'})]:[]),
    el('div',{class:'split'},block('Main couriers (free shipping)',main),block('Sometimes',some))];
}
function editCourier(c,i){
  const isIP=/india\s*post/i.test(c.name||'');
  const nm=el('input',{id:'cr-nm',type:'text',value:c.name||'',placeholder:'e.g. Speed and Safe',disabled:isIP});
  const ps=el('input',{id:'cr-ps',type:'text',value:c.person||'',placeholder:'Contact person (pickup / office)'});
  const ph=el('input',{id:'cr-ph',type:'tel',inputmode:'tel',value:c.phone||'',placeholder:'Phone number'});
  const ln=el('input',{id:'cr-ln',type:'url',value:c.link||'',placeholder:'https://… tracking page'});
  const kd=el('select',{id:'cr-kd'},el('option',{value:'main',text:'Main (free shipping)',selected:c.kind!=='sometimes'}),el('option',{value:'sometimes',text:'Sometimes (urgent / outside)',selected:c.kind==='sometimes'}));
  const ac=el('select',{id:'cr-ac',disabled:isIP},el('option',{value:'1',text:'Shown in Dispatch',selected:c.active!==false}),el('option',{value:'0',text:'Hidden (not used now)',selected:c.active===false}));
  const save=async()=>{const name=nm.value.replace(/\s+/g,' ').trim();if(!name){toast('Type the courier name.');nm.focus();return}
    if(courList.some((x,j)=>j!==i&&x.name.toLowerCase()===name.toLowerCase())){toast(name+' is already in the list.');return}
    const rec={name,person:ps.value.trim(),phone:ph.value.trim(),link:ln.value.trim(),kind:kd.value,active:ac.value==='1'};
    const list=courList.slice();if(i>=0)list[i]=rec;else list.push(rec);
    sv.disabled=true;try{await courSave(list,'Courier saved');closeOv()}catch(e){sv.disabled=false;toast('Could not save: '+e.message)}};
  const sv=el('button',{class:'btn primary',type:'button',text:'Save',onclick:save});
  const del=i>=0&&!isIP?el('button',{class:'btn danger',type:'button',text:'Delete',onclick:async()=>{if(del.dataset.sure!=='1'){del.dataset.sure='1';del.textContent='Tap again to delete';return}
    try{await courSave(courList.filter((x,j)=>j!==i),'Courier deleted');closeOv()}catch(e){toast('Could not delete: '+e.message)}}}):null;
  openOv(el('h2',{text:i>=0?'Edit courier':'Add courier'}),
    el('label',{class:'f',for:'cr-nm'},'Courier name',nm),el('label',{class:'f',for:'cr-ps'},'Contact person',ps),el('label',{class:'f',for:'cr-ph'},'Phone',ph),
    el('label',{class:'f',for:'cr-ln'},'Tracking link (Track button opens this)',ln),el('label',{class:'f',for:'cr-kd'},'Type',kd),el('label',{class:'f',for:'cr-ac'},'Show',ac),
    el('div',{class:'row'},sv,del,el('button',{class:'btn',type:'button',text:'Cancel',onclick:closeOv})));
}
/* ---- India Post API (Nov 2026): pincode check, live tracking, shipping charge. Server: ip* actions in Code.gs ---- */
const ipCache={};
function ipSyncBtn(){return el('button',{class:'btn',type:'button',text:'📮 Update all India Post',title:'Checks every open India Post parcel now (it also runs by itself every hour)',onclick:async e=>{const b=e.currentTarget;b.disabled=true;b.textContent='Checking…';
  try{const j=await call('ipSync',{adminPin});toast(j.checked?j.checked+' checked · '+j.delivered+' delivered · '+j.returned+' returned'+(j.error?' · '+j.error:''):'No open India Post parcels');Object.keys(rpCache).forEach(k=>delete rpCache[k]);renderAdmin()}
  catch(er){toast(/not set/i.test(er.message)?'India Post login is not set in Apps Script yet.':/Unknown action|No access/i.test(er.message)?'Update the sheet script (Code.gs) first.':'India Post: '+er.message)}b.disabled=false;b.textContent='📮 Update all India Post'}})}
const ipAuth=()=>adminOpen&&adminPin?{adminPin}:me?{staffId:me.id,pin:me.pin}:{adminPin};
async function ipPincode(pc){if(ipCache[pc])return ipCache[pc];const j=await call('ipPincode',{...ipAuth(),pincode:pc});return ipCache[pc]=j}
const isIP=o=>!!o.awb&&(o.payment==='cod'||/india\s*post/i.test(o.courier||'')||/^[A-Z]{2}\d{9}IN$/.test(o.awb));
function ipBadge(o){if(!isIP(o)||!o.ipStatus)return null;const st=o.ipStatus,c=/^delivered$/i.test(st)?'#1e7e4a':/^returned$/i.test(st)?'#c0392b':'#7b3fa0';
  return el('span',{title:(o.ipLast||'')+(o.ipAt?'\nChecked '+o.ipAt:''),style:'display:inline-block;font-size:11px;font-weight:700;color:#fff;background:'+c+';border-radius:10px;padding:2px 8px;white-space:nowrap',text:'📮 '+st})}
function ipCheckBtn(o,after){if(!isIP(o)||!adminOpen)return null;
  return el('button',{class:'btn',type:'button',text:'📮 Check',title:'Live status from India Post',onclick:async e=>{const b=e.currentTarget;b.disabled=true;
    try{const j=await call('ipTrack',{adminPin,id:o.id});if(j.order)Object.assign(o,j.order);ipShow(o,j);if(after)after()}
    catch(er){toast(/not set/i.test(er.message)?'India Post login is not set in Apps Script yet.':/Unknown action|No access/i.test(er.message)?'Update the sheet script (Code.gs) first.':'India Post: '+er.message)}b.disabled=false}})}
function ipShow(o,j){
  const t=j.tracking,box=el('div',{class:'panel'},el('h3',{text:'📮 India Post · '+(o.awb||'')}),
    !j.found?el('p',{class:'hint',text:'India Post has no record of this number yet. It shows after the parcel is booked at the post office.'}):
    el('div',{},el('p',{style:'font-size:17px;font-weight:700;margin:4px 0',text:t.status||'—'}),
      t.eta?el('p',{class:'hint',text:'Expected: '+t.eta}):null,
      el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...['When','Where','What'].map(x=>el('th',{text:x})))),
        el('tbody',{},...t.history.slice().reverse().map(h=>el('tr',{},el('td',{class:'mono',text:String(h.time).slice(0,16).replace('T',' ')}),el('td',{text:h.place}),el('td',{text:h.status}))))))),
    o.payment==='cod'&&o.codStatus?el('p',{class:'hint',text:'COD status now: '+((COD_ST.find(x=>x[0]===o.codStatus)||['',''])[1])}):null,
    el('button',{class:'btn primary',type:'button',text:'Close',onclick:()=>closeOv()}));
  openOv(box)}
/* shipping charge calculator (Business Parcel / Speed Post from our pincode) */
function ipTariffSheet(o){o=o||{};
  const f=(id,l,a)=>{const i=el('input',{id,...a});return[i,el('label',{class:'f',for:id},l,i)]};
  const [pc,lpc]=f('ipt-pc','To pincode',{inputmode:'numeric',maxlength:'6',value:o.pincode||''}),[g,lg]=f('ipt-g','Weight (grams)',{inputmode:'numeric',value:'500'}),
    [ca,lca]=f('ipt-c','COD amount (₹, empty = prepaid)',{inputmode:'numeric',value:o.payment==='cod'?String(codCollect(o)||''):''});
  const sv=el('select',{id:'ipt-s'},el('option',{value:'bp',text:'Business Parcel'}),el('option',{value:'speed',text:'Speed Post'}));
  const outB=el('div',{style:'margin-top:10px'});
  const go=el('button',{class:'btn primary',type:'button',text:'Get charge',onclick:async()=>{go.disabled=true;outB.textContent='Asking India Post…';
    try{const j=await call('ipTariff',{adminPin,pincode:pc.value,grams:g.value,codAmount:ca.value,service:sv.value});
      outB.replaceChildren(el('p',{style:'font-size:22px;font-weight:800;margin:4px 0',class:'mono',text:rs(j.total)}),
        el('p',{class:'hint',text:j.service+' · '+j.from+' → '+j.to+' · '+j.chargeable+' g'+(j.deliveryType?' · '+j.deliveryType:'')}),
        el('p',{class:'hint',text:'Postage '+rs(j.base)+(j.cod?' · COD charge '+rs(j.cod):'')+' · GST '+rs(j.tax)}))}
    catch(e){outB.textContent=/not set/i.test(e.message)?'India Post login is not set in Apps Script yet.':'India Post: '+e.message}go.disabled=false}});
  openOv(el('div',{class:'panel'},el('h3',{text:'📮 India Post shipping charge'}),el('div',{class:'form2'},lpc,lg,lca,el('label',{class:'f',for:'ipt-s'},'Service',sv)),
    el('div',{class:'row'},go,el('button',{class:'btn',type:'button',text:'Close',onclick:()=>closeOv()})),outB))}
function trackBtns(o){if(!o.awb)return null;const wa=waLink(o.phone);
  return el('span',{style:'display:inline-flex;gap:6px;flex-wrap:wrap'},el('a',{class:'btn',href:trackUrl(o.awb,o),target:'_blank',rel:'noopener',text:courierSite(o)?'Track ('+courierSite(o)[0]+')':'Track',onclick:()=>{const cs=courierSite(o);if(cs){try{navigator.clipboard.writeText(o.awb);toast(o.awb+' copied — paste it in the '+cs[0]+' Track box')}catch(e){}}}}),
    wa?el('a',{class:'btn',href:wa+'?text='+encodeURIComponent(trackMsg(o)),target:'_blank',rel:'noopener',text:'Send on WhatsApp'}):null,
    el('button',{class:'btn',type:'button',text:'Copy',onclick:()=>{try{navigator.clipboard.writeText(trackMsg(o));toast('Tracking message copied')}catch(e){toast('Could not copy')}}}))}
/* Scan a barcode / QR from the courier receipt with the phone camera. Uses the phone's own barcode reader
   (Android Chrome); on iPhone / other browsers it loads a small scanner library the first time. */
function awbFrom(t){t=String(t||'').trim();const ip=t.match(/[A-Z]{2}\d{9}IN/i);if(ip)return ip[0].toUpperCase();
  if(/^https?:/i.test(t)){const runs=(t.split(/[?#]/).slice(1).join('&').match(/[A-Z0-9]{7,16}/gi)||[]).concat(t.split('?')[0].split('/').filter(x=>/^[A-Z0-9]{7,16}$/i.test(x)));return(runs.sort((a,b)=>/\d/.test(b)-/\d/.test(a)||b.length-a.length)[0]||t).toUpperCase()}
  return t.replace(/\s+/g,'').toUpperCase()}
let scanLib=null;
function loadScanLib(){return scanLib=scanLib||new Promise((ok,no)=>{const sc=document.createElement('script');sc.src='https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js';sc.onload=()=>ok(window.Html5Qrcode);sc.onerror=()=>{scanLib=null;no(new Error('Scanner did not load. Check the internet.'))};document.head.append(sc)})}
async function scanCode(onDone){
  const box=el('div',{id:'scanbox',style:'width:100%;max-width:420px;aspect-ratio:3/4;background:#000;border-radius:14px;overflow:hidden;position:relative'});
  const msg=el('p',{style:'color:#fff;margin:0;text-align:center',text:'Point the camera at the barcode or QR on the courier slip'});
  let stop=()=>{};const close=()=>{try{stop()}catch(e){}wrap.remove()};
  const wrap=el('div',{style:'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.92);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:16px'},
    box,msg,el('button',{class:'btn',type:'button',text:'Cancel',onclick:close}));
  document.body.append(wrap);
  let done=false;const hit=t=>{if(done||!t)return;done=true;try{navigator.vibrate&&navigator.vibrate(80)}catch(e){}close();onDone(awbFrom(t))};
  try{
    if('BarcodeDetector' in window){
      const fm=await BarcodeDetector.getSupportedFormats();const det=new BarcodeDetector({formats:fm});
      const st=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
      const v=el('video',{playsinline:true,muted:true,autoplay:true,style:'width:100%;height:100%;object-fit:cover'});v.srcObject=st;box.append(v);await v.play();
      let alive=true;stop=()=>{alive=false;st.getTracks().forEach(t=>t.stop())};
      const loop=async()=>{if(!alive||done)return;try{const r=await det.detect(v);if(r&&r.length){hit(r[0].rawValue);return}}catch(e){}setTimeout(loop,200)};loop();
    }else{
      const H=await loadScanLib();const q=new H('scanbox');stop=()=>{q.stop().catch(()=>{})};
      await q.start({facingMode:'environment'},{fps:10,qrbox:(w,h)=>({width:Math.floor(w*.85),height:Math.floor(h*.4)})},t=>hit(t),()=>{});
    }
  }catch(e){msg.textContent=/Permission|NotAllowed/i.test(e.name+e.message)?'Camera permission was refused. Allow the camera for this site in the browser settings.':'Could not start the camera: '+e.message}
}
/* read a barcode / QR from a photo (file, or an image pasted with Ctrl+V) */
async function scanImage(file){
  if('BarcodeDetector' in window){try{const fm=await BarcodeDetector.getSupportedFormats();const r=await new BarcodeDetector({formats:fm}).detect(await createImageBitmap(file));if(r&&r.length)return awbFrom(r[0].rawValue)}catch(e){}}
  const H=await loadScanLib();let d=document.getElementById('scanfile');if(!d){d=el('div',{id:'scanfile',style:'display:none'});document.body.append(d)}
  const q=new H('scanfile');try{return awbFrom(await q.scanFile(file,false))}catch(e){throw new Error('No barcode or QR found in this photo. Try a clearer, straight photo.')}finally{try{q.clear()}catch(e){}}
}
/* tracking no. from a photo / screenshot: barcode first; if none (small WhatsApp photo), read the printed text */
async function trkFromFile(file){
  try{return await scanImage(file)}catch(e){}
  toast('Reading the text on the photo… (few seconds)');
  const f=await readSlip(file,()=>{});if(f&&f.awb)return f.awb;
  throw new Error('No tracking number found in this photo. Try a clearer photo or type it.')}
/* tracking no. from pasted / dropped text (e.g. a WhatsApp message): pick the number out of the sentence */
function trkFromText(t){t=String(t||'');const m=t.match(TRK_RE);if(m)return(m[1]+m[2]+m[3]).toUpperCase();
  if(!/\s/.test(t.trim()))return '';
  const runs=(t.match(/\b[A-Z0-9]{8,16}\b/gi)||[]).filter(x=>/\d/.test(x)&&!/^[6-9]\d{9}$/.test(x)&&!/^\d{6}$/.test(x));
  return runs.length?runs.sort((a,b)=>b.length-a.length)[0].toUpperCase():''}
function photoBtn(onDone,label){const inp=el('input',{type:'file',accept:'image/*',style:'display:none',onchange:async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;toast('Reading the photo…');try{const t=await trkFromFile(f);onDone(t);toast('Read: '+t)}catch(er){toast(er.message)}}});
  return el('span',{},inp,el('button',{class:'btn',type:'button',text:label||'🖼 From photo',title:'Pick a photo / screenshot of the slip',onclick:()=>inp.click()}))}
/* Ctrl+V a receipt photo into a tracking box */
/* tracking box: paste a photo (copied from WhatsApp), paste a whole WhatsApp message, or drag a photo / text onto it */
function pasteScan(input){
  const put=v=>{input.value=v;input.dispatchEvent(new Event('input'));toast('Read: '+v)};
  const fromFile=async f=>{toast('Reading the photo…');input.classList.add('busy');try{put(await trkFromFile(f))}catch(er){toast(er.message)}finally{input.classList.remove('busy')}};
  input.addEventListener('paste',async e=>{const cd=e.clipboardData||{};const it=[...(cd.items||[])].find(x=>x.type&&x.type.startsWith('image/'));
    if(it){e.preventDefault();fromFile(it.getAsFile());return}
    const t=trkFromText(cd.getData&&cd.getData('text'));if(t){e.preventDefault();put(t)}});
  input.addEventListener('dragover',e=>{e.preventDefault();input.style.outline='2px dashed var(--accent)'});
  input.addEventListener('dragleave',()=>{input.style.outline=''});
  input.addEventListener('drop',e=>{e.preventDefault();input.style.outline='';const dt=e.dataTransfer||{};
    const f=[...(dt.files||[])].find(x=>x.type&&x.type.startsWith('image/'));if(f){fromFile(f);return}
    const raw=dt.getData&&dt.getData('text');const t=trkFromText(raw)||awbFrom(raw);if(t)put(t)});
  if(!input.placeholder||/^Tracking/.test(input.placeholder))input.placeholder='Tracking no. · paste / drop photo';
}
/* ---------- Read courier slip photos (OCR) ----------
   A barcode in a WhatsApp photo is usually too small to scan, but the printed text can be read.
   Reads the tracking no. (India Post EL…IN etc.), the customer's phone numbers and the COD amount,
   then finds the order by phone so it can be saved in one tap. Several photos at once are fine. */
const OWN_PHONES=['8590288151','7994288151','9778452249','7736370175'];
let ocrLib=null,ocrWorker=null;
function loadOcr(){return ocrLib=ocrLib||new Promise((ok,no)=>{const sc=document.createElement('script');sc.src='https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';sc.onload=()=>ok(window.Tesseract);sc.onerror=()=>{ocrLib=null;no(new Error('Text reader did not load. Check the internet.'))};document.head.append(sc)})}
async function getOcr(){if(ocrWorker)return ocrWorker;const T=await loadOcr();ocrWorker=await T.createWorker('eng');return ocrWorker}
const TRK_RE=/\b([A-Z]{2})\s?(\d{9})\s?(IN)\b/i;
function slipFacts(t){t=String(t||'');const m=t.match(TRK_RE);const awb=m?(m[1]+m[2]+m[3]).toUpperCase():'';
  const phones=[...new Set((t.replace(/(\d)[ -](\d)/g,'$1$2').match(/(?<!\d)[6-9]\d{9}(?!\d)/g)||[]))].filter(p=>!OWN_PHONES.includes(p));
  const c=t.match(/COD[^0-9\n]{0,20}(\d[\d,]{1,7})/i);return{awb,phones,cod:c?+c[1].replace(/,/g,''):0}}
async function imgOf(file){const b=await createImageBitmap(file);return b}
function tileCanvas(bm,x,y,w,h,scale){const c=document.createElement('canvas');c.width=Math.round(w*scale);c.height=Math.round(h*scale);const g=c.getContext('2d');g.filter='grayscale(1) contrast(1.4)';g.imageSmoothingQuality='high';g.drawImage(bm,x,y,w,h,0,0,c.width,c.height);return c}
async function readSlip(file,progress){
  let bar='';try{if('BarcodeDetector' in window){const fm=await BarcodeDetector.getSupportedFormats();const r=await new BarcodeDetector({formats:fm}).detect(await createImageBitmap(file));if(r&&r.length)bar=r[0].rawValue}}catch(e){}
  const w=await getOcr(),bm=await imgOf(file);
  const full=tileCanvas(bm,0,0,bm.width,bm.height,Math.min(2,1800/bm.width));
  await w.setParameters({tessedit_pageseg_mode:'3'});progress&&progress('Reading text…');
  let text=(await w.recognize(full)).data.text, f=slipFacts(text+'\n'+bar);
  if(!f.awb&&bar&&!TRK_RE.test(bar))f.awb=awbFrom(bar);
  if(!f.awb){ /* small print next to the barcode: read the photo in overlapping pieces */
    await w.setParameters({tessedit_pageseg_mode:'11'});const n=14,th=bm.height/n,tw=bm.width/2,sc=Math.min(2.5,1400/tw);let k=0,tot=(n*2-1)*3;
    outer:for(let i=0;i<n*2-1;i++)for(let j=0;j<3;j++){k++;progress&&progress('Looking for the tracking no… '+Math.round(100*k/tot)+'%');
      const t=(await w.recognize(tileCanvas(bm,j*bm.width/4,i*th/2,tw,th,sc))).data.text;text+='\n'+t;const g=slipFacts(t);if(g.awb){f.awb=g.awb;break outer}}
    const g=slipFacts(text);f.phones=[...new Set(f.phones.concat(g.phones))];if(!f.cod)f.cod=g.cod}
  return f}
function slipReader(){
  if(!allOrdersCache)call('allOrders',{adminPin}).then(j=>{allOrdersCache=j.orders||[]}).catch(()=>{});
  const pool=()=>{const m={};(allOrdersCache||[]).concat(adminOrders||[]).forEach(o=>m[o.id]=o);return Object.values(m)};
  const last10=v=>String(v||'').replace(/\D/g,'').slice(-10);
  const rows=el('div',{});let busy=Promise.resolve(),n=0;
  const addFile=file=>{n++;const st=el('div',{class:'hint',text:'Waiting…'}),body=el('div',{});
    const card=el('div',{style:'border:1px solid var(--line);border-radius:10px;padding:10px;margin-bottom:8px'},el('b',{text:'Photo '+n}),st,body);rows.prepend(card);
    busy=busy.then(async()=>{try{const f=await readSlip(file,t=>st.textContent=t);
      const hits=pool().filter(o=>f.phones.includes(last10(o.phone))).sort((a,b)=>b.date.localeCompare(a.date));
      st.textContent='Tracking: '+(f.awb||'not found')+' · Phones: '+(f.phones.join(', ')||'—')+(f.cod?' · COD amount ₹'+f.cod:'');
      const aw=el('input',{type:'text',value:f.awb,placeholder:'Tracking no.',style:'text-transform:uppercase;min-width:150px'});
      const cs=el('select',{'aria-label':'Courier'},...COURIERS.map(c=>el('option',{value:c,text:c,selected:/IN$/i.test(f.awb)?c==='India Post':(hits[0]&&hits[0].courier===c)})));
      const sel=el('select',{},...hits.map(o=>el('option',{value:o.id,text:(o.orderNo||'')+' · '+dm(o.date)+' · '+(o.customer||'')+' · '+rs(o.payment==='cod'?codCollect(o):+o.amount||0)+(o.payment==='cod'?' · COD':'')+(o.awb?' · has '+o.awb:'')})),el('option',{value:'',text:'— Type order no. instead —'}));
      const on=el('input',{type:'text',placeholder:'Order no.',style:'text-transform:uppercase;width:110px;display:'+(hits.length?'none':'')});sel.onchange=()=>{on.style.display=sel.value?'none':''};
      const sv=el('button',{class:'btn primary',type:'button',text:'Save',onclick:async()=>{
        const awb=awbFrom(aw.value);if(!awb){toast('Type the tracking no.');aw.focus();return}
        const o=sel.value?pool().find(x=>x.id===sel.value):pool().find(x=>String(x.orderNo||'').replace(/\s/g,'').toUpperCase()===on.value.replace(/\s/g,'').toUpperCase());
        if(!o){toast('Order not found — pick or type the order no.');return}
        const cv=o.payment==='cod'?COD_COURIER:cs.value;
        sv.disabled=true;try{const j=await call('setCod',{adminPin,id:o.id,codStatus:o.codStatus||(o.payment==='cod'?'shipped':''),courier:cv,awb});Object.assign(o,j.order||{courier:cv,awb});
          if(o.dispatched!=='TRUE'){try{await call('setDispatched',{adminPin,id:o.id,value:true});o.dispatched='TRUE'}catch(e){}}
          body.replaceChildren(el('p',{style:'margin:6px 0;font-weight:600',text:'✅ Saved: '+(o.orderNo||'')+' · '+awb+(cv?' · '+cv:'')}),trackBtns(o))}catch(e){toast('Could not save: '+e.message);sv.disabled=false}}});
      body.replaceChildren(hits.length?null:el('p',{class:'hint',style:'margin:4px 0',text:'No order with these phone numbers — pick it by order no. (ask in the dispatch group).'}),
        el('div',{class:'row',style:'align-items:center'},aw,cs,hits.length?sel:null,on,sv))}
      catch(e){st.textContent='Could not read: '+e.message}})};
  const inp=el('input',{type:'file',accept:'image/*',multiple:true,style:'display:none',onchange:e=>{[...e.target.files].forEach(addFile);e.target.value=''}});
  const drop=el('div',{tabindex:'0',style:'border:2px dashed var(--line);border-radius:12px;padding:18px;text-align:center;cursor:pointer',onclick:()=>inp.click(),
    text:'Tap to pick courier slip photos (several at once is fine) — or click here and press Ctrl+V to paste a photo'});
  drop.addEventListener('paste',e=>{[...(e.clipboardData||{}).items||[]].filter(x=>x.type&&x.type.startsWith('image/')).forEach(x=>addFile(x.getAsFile()))});
  openOv(el('h3',{text:'📄 Read courier slip photos'}),
    el('p',{class:'hint',text:'Reads the tracking no., the customer phone and the COD amount from the slip photo, then finds the order by phone. Check the number, then Save. The first photo takes a little longer (the reader loads once).'}),
    inp,drop,rows,el('div',{class:'row'},el('button',{class:'btn',type:'button',text:'Close',onclick:()=>{closeOv();renderAdmin()}})));
  $('#sheet').style.maxWidth='760px';
}
/* Quick tracking: order no. (or phone) → tracking no. → saved, next. Built for a USB barcode scanner (it types + Enter). */
function quickTrack(){
  const pool=()=>{const m={};(allOrdersCache||[]).concat(adminOrders||[]).forEach(o=>m[o.id]=o);return Object.values(m)};
  if(!allOrdersCache)call('allOrders',{adminPin}).then(j=>{allOrdersCache=j.orders||[]}).catch(()=>{});
  const norm=v=>String(v||'').replace(/[^A-Z0-9]/gi,'').toUpperCase();
  const cr=el('select',{id:'qt-c'},...COURIERS.map(c=>el('option',{value:c,text:c,selected:(LS.get('qt_courier')||'India Post')===c})));cr.onchange=()=>LS.set('qt_courier',cr.value);
  const oi=el('input',{id:'qt-o',type:'text',placeholder:'Order no. or customer phone, then Enter',autocomplete:'off',style:'text-transform:uppercase'});
  const ai=el('input',{id:'qt-a',type:'text',placeholder:'Scan or type tracking no., then Enter',autocomplete:'off',disabled:true,style:'text-transform:uppercase'});pasteScan(ai);
  const info=el('div',{class:'hint',text:'Click the order box, then scan or type. Ctrl+V pastes a receipt photo into the tracking box.'});
  const doneT=el('tbody',{});let cur=null,n=0;
  const pick=o=>{cur=o;info.replaceChildren(el('b',{text:(o.orderNo||'')+' · '+(o.customer||'')+' · '+(o.phone||'')}),' · '+(o.product||'')+' · '+(o.district||'')+(o.payment==='cod'?' · COD → India Post':'')+(o.awb?' · already has '+o.awb+' (will be replaced)':''));ai.disabled=false;ai.value='';ai.focus()};
  oi.onkeydown=e=>{if(e.key!=='Enter')return;e.preventDefault();const q=norm(oi.value);if(!q)return;const all=pool();
    let hits=all.filter(o=>norm(o.orderNo)===q);if(!hits.length&&q.length>=7&&/^\d+$/.test(q))hits=all.filter(o=>norm(o.phone).slice(-10)===q.slice(-10));
    if(!hits.length&&q.length>=3)hits=all.filter(o=>norm(o.orderNo).includes(q));
    hits.sort((a,b)=>(!!a.awb-!!b.awb)||b.date.localeCompare(a.date));
    if(!hits.length){info.textContent='No order found for "'+oi.value+'".'+(allOrdersCache?'':' (Older orders are still loading — try again in a moment.)');cur=null;ai.disabled=true;return}
    if(hits.length===1){pick(hits[0]);return}
    cur=null;ai.disabled=true;info.replaceChildren('Several orders match — pick one: ',...hits.slice(0,8).map(o=>el('button',{class:'btn',type:'button',style:'margin:4px',text:(o.orderNo||'')+' · '+dm(o.date)+' · '+(o.customer||'')+(o.awb?' ✓':''),onclick:()=>pick(o)})))};
  const save=async()=>{const awb=awbFrom(ai.value);if(!cur||!awb)return;ai.disabled=true;const cv=cur.payment==='cod'?COD_COURIER:cr.value;
    try{const j=await call('setCod',{adminPin,id:cur.id,codStatus:cur.codStatus||'',courier:cv,awb});Object.assign(cur,j.order||{courier:cv,awb});
      if(cur.dispatched!=='TRUE'){try{await call('setDispatched',{adminPin,id:cur.id,value:true});cur.dispatched='TRUE'}catch(e){}}
      n++;doneT.prepend(el('tr',{},el('td',{class:'mono',text:cur.orderNo||''}),el('td',{text:cur.customer||''}),el('td',{text:cv}),el('td',{class:'mono',text:awb}),el('td',{},trackBtns(cur))));
      cnt.textContent='Saved this session: '+n;toast((cur.orderNo||'Order')+' saved');cur=null;oi.value='';ai.value='';info.textContent='Next order…';oi.focus()}
    catch(e){toast('Could not save: '+e.message);ai.disabled=false;ai.focus()}};
  ai.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();save()}};
  const cnt=el('b',{text:'Saved this session: 0'});
  openOv(el('h3',{text:'Quick tracking'}),el('label',{class:'f',for:'qt-c'},'Courier (stays the same until you change it — COD orders always go by India Post)',cr),
    el('label',{class:'f',for:'qt-o'},'1. Order',oi),info,
    el('label',{class:'f',for:'qt-a'},'2. Tracking number',el('div',{class:'row',style:'flex-wrap:nowrap'},ai,photoBtn(t=>{ai.value=t;if(cur)save()}),el('button',{class:'btn',type:'button',text:'📷',onclick:()=>scanCode(t=>{ai.value=t;if(cur)save()})}),el('button',{class:'btn primary',type:'button',text:'Save',onclick:save}))),
    cnt,el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...['No.','Customer','Courier','Tracking',''].map(h=>el('th',{text:h})))),doneT)),
    el('div',{class:'row'},el('button',{class:'btn',type:'button',text:'Close',onclick:()=>{closeOv();renderAdmin()}})));
  $('#sheet').style.maxWidth='760px';setTimeout(()=>oi.focus(),50);
}
function trackSheet(o){
  const known=[...new Set(COURIERS.concat((allOrdersCache||adminOrders||[]).map(x=>x.courier).filter(Boolean)))];
  const isCod=o.payment==='cod';
  const cr=el('select',{id:'tk-c',disabled:isCod},el('option',{value:'',text:'Pick courier'}),...known.map(c=>el('option',{value:c,text:c,selected:courOf(o)===c})));
  const aw=el('input',{id:'tk-a',type:'text',value:o.awb||'',placeholder:'Tracking / AWB no.',style:'text-transform:uppercase',autocomplete:'off'});pasteScan(aw);
  const sv=el('button',{class:'btn primary',type:'button',text:'Save',onclick:async()=>{
    if(!cr.value){toast('Pick the courier.');return}if(!aw.value.trim()){toast('Type the tracking number.');aw.focus();return}
    sv.disabled=true;try{const j=await call('setCod',{adminPin,id:o.id,codStatus:o.codStatus||'',courier:cr.value,awb:aw.value});Object.assign(o,j.order||{courier:cr.value,awb:aw.value.trim().toUpperCase()});
      if(o.dispatched!=='TRUE'){try{await call('setDispatched',{adminPin,id:o.id,value:true});o.dispatched='TRUE'}catch(e){}}
      closeOv();toast('Tracking saved');renderAdmin()}catch(e){toast('Could not save: '+e.message);sv.disabled=false}}});
  openOv(el('h3',{text:'Tracking · '+(o.orderNo||'')+' · '+(o.customer||'')}),
    el('label',{class:'f',for:'tk-c'},isCod?'Courier (COD — always India Post)':'Courier',cr),el('label',{class:'f',for:'tk-a'},'Tracking number',el('div',{class:'row',style:'flex-wrap:nowrap'},aw,
      el('button',{class:'btn primary',type:'button',text:'📷 Scan',onclick:()=>scanCode(t=>{aw.value=t;toast('Scanned: '+t)})}),photoBtn(t=>{aw.value=t}))),
    el('p',{class:'hint',text:'On a computer: use a USB barcode scanner (click the box, scan), pick a photo of the receipt, or copy a photo and press Ctrl+V in the box.'}),
    el('p',{class:'hint',text:'Saving also ticks the order as dispatched. Then use Track to see where it is, or Send on WhatsApp to give the customer the tracking link.'}),
    el('div',{class:'row'},sv,el('button',{class:'btn',type:'button',text:'Cancel',onclick:closeOv})),trackBtns(o));
}
function viewOrders(){
  const m=adminMonth, byId=Object.fromEntries(staff.map(s=>[s.id,s.name]));
  const base=orderScope==='all'?(allOrdersCache||[]):adminOrders;
  const src=base.filter(o=>(!of.staff||o.staffId===of.staff)&&(!of.type||typesOf(o).includes(of.type))&&(!of.district||o.district===of.district)&&(!of.product||linesOf(o).some(l=>pkey(l.product)===of.product))&&(!of.sent||(of.sent==='yes')===(o.dispatched==='TRUE'))&&(!of.pay||(of.pay==='none'?!(o.payment==='cod'||o.payment==='prepaid'):o.payment===of.pay))&&(!of.from||o.date>=of.from)&&(!of.to||o.date<=of.to));
  if(orderScope==='all'&&!allOrdersCache){call('allOrders',{adminPin}).then(j=>{allOrdersCache=j.orders;renderAdmin()}).catch(e=>toast(e.message));return[el('div',{class:'empty',text:'Loading all orders…'})]}
  const amt=o=>+o.amount||0, qty=o=>+o.qty||1;
  const group=(key,from)=>{const g={};(from||src).forEach(o=>{const k=(key(o)||'—');g[k]=g[k]||{k,n:0,q:0,a:0};g[k].n++;g[k].q+=qty(o);g[k].a+=amt(o)});return Object.values(g).sort((a,b)=>b.n-a.n||b.a-a.a)};
  const top=(title,rows,label)=>el('div',{class:'panel'},el('h3',{text:title}),rows.length?el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},el('th',{text:label}),el('th',{text:'Orders'}),el('th',{text:'Qty'}),el('th',{text:'Amount'}))),
    el('tbody',{},...rows.slice(0,10).map(r=>el('tr',{},el('th',{text:r.k}),el('td',{class:'mono',text:String(r.n)}),el('td',{class:'mono',text:String(r.q)}),el('td',{class:'mono',text:r.a?rs(r.a):'—'})))))):el('div',{class:'empty',text:'No orders.'}));
  const total=src.reduce((t,o)=>t+amt(o),0), withAmt=src.filter(o=>amt(o)).length;
  const custs={};src.forEach(o=>{const k=o.phone||o.customer;if(!k)return;const c=custs[k]=custs[k]||{name:'',phone:o.phone,n:0,a:0,prods:new Set(),days:new Set(),dist:o.district};c.n++;c.days.add(o.date);c.a+=amt(o);if(o.customer)c.name=o.customer;linesOf(o).forEach(l=>{if(l.product)c.prods.add(pkey(l.product))})});
  const repeat=Object.values(custs).filter(c=>c.days.size>1).sort((a,b)=>b.n-a.n||b.a-a.a);
  const scopeSel=el('select',{id:'oscope','aria-label':'Report period',onchange:e=>{orderScope=e.target.value;renderAdmin()}},el('option',{value:'month',text:'Selected month',selected:orderScope==='month'}),el('option',{value:'all',text:'All time',selected:orderScope==='all'}));
  const uniq=k=>[...new Set(base.map(o=>o[k]).filter(Boolean))].sort();
  const fsel=(key,label,opts)=>el('label',{class:'f',for:'of-'+key},label,el('select',{id:'of-'+key,onchange:e=>{of[key]=e.target.value;renderAdmin()}},el('option',{value:'',text:'All'}),...opts.map(([v,t])=>el('option',{value:v,text:t,selected:of[key]===v}))));
  const fdate=(key,label)=>el('label',{class:'f',for:'of-'+key},label,el('input',{id:'of-'+key,type:'date',value:of[key],onchange:e=>{of[key]=e.target.value;renderAdmin()}}));
  const active=Object.values(of).some(Boolean);
  const filters=el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:'Filter sales'}),active?el('button',{class:'btn',type:'button',text:'Clear filters',onclick:()=>{of={staff:'',type:'',district:'',product:'',sent:'',pay:'',from:'',to:''};renderAdmin()}}):null),
    el('div',{class:'form2'},fsel('staff','Staff',salesStaff().concat(staff.filter(s=>!salesStaff().includes(s)&&base.some(o=>o.staffId===s.id))).map(s=>[s.id,s.name])),fsel('type','Type',[['premium','Premium'],['affordable','Affordable']]),
      fsel('district','District',uniq('district').map(v=>[v,v])),fsel('product','Product',[...new Set(orderLines(base).map(o=>pkey(o.product)).filter(Boolean))].sort().map(v=>[v,v])),fsel('sent','Dispatched',[['yes','Sent'],['no','Not sent']]),fsel('pay','Payment',[['prepaid','Prepaid'],['cod','COD'],['none','Not marked']]),fdate('from','From date'),fdate('to','To date')));
  const summary=el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:'Order report'+(active?' (filtered)':'')}),el('div',{class:'row'},scopeSel,el('button',{class:'btn',type:'button',text:'🔗 Merge same-day',title:'Same customer, same day: all their orders → ONE order',onclick:mergeSheet}),el('button',{class:'btn primary',type:'button',text:'+ Add order',onclick:()=>adminOrderSheet(null)}))),
    el('div',{class:'stats'},el('div',{},el('b',{class:'mono',text:String(src.length)}),el('span',{text:'Orders'})),el('div',{},el('b',{class:'mono',text:rs(total)}),el('span',{text:'Sales'})),
      el('div',{},el('b',{class:'mono',text:String(src.filter(o=>o.type==='premium').length)}),el('span',{text:'Premium'})),el('div',{},el('b',{class:'mono',text:String(src.filter(o=>o.type==='affordable').length)}),el('span',{text:'Affordable'})),
      el('div',{},el('b',{class:'mono',text:String(Object.keys(custs).length)}),el('span',{text:'Customers'})),el('div',{},el('b',{class:'mono',text:String(repeat.length)}),el('span',{text:'Repeat customers'}))),
    withAmt<src.length?el('p',{class:'hint',text:(src.length-withAmt)+' orders have no amount or product written (mostly from the old sheets), so totals are lower than real sales.'}):null);
  const rep=el('div',{class:'panel'},el('h3',{text:'Repeat customers'}),repeat.length?el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...['Customer','Phone','District','Orders','Amount','Products'].map(t=>el('th',{text:t})))),
    el('tbody',{},...repeat.slice(0,30).map(c=>el('tr',{},el('th',{text:c.name||'—'}),el('td',{class:'mono',text:c.phone||''}),el('td',{text:c.dist||''}),el('td',{class:'mono',text:String(c.n)}),el('td',{class:'mono',text:c.a?rs(c.a):'—'}),el('td',{text:[...c.prods].join(', ')})))))):el('div',{class:'empty',text:'No repeat customers in this period.'}));
  const q=orderSearch.toLowerCase();
  const rows=src.filter(o=>!q||[o.customer,o.phone,o.district,o.pincode,o.product,o.orderNo,byId[o.staffId]].join(' ').toLowerCase().includes(q)).sort((a,b)=>(b.date+b.createdAt).localeCompare(a.date+a.createdAt));
  const search=el('input',{id:'osearch',type:'search',placeholder:'Search name, phone, district, product…',value:orderSearch,oninput:e=>{orderSearch=e.target.value;clearTimeout(viewOrders._t);viewOrders._t=setTimeout(()=>{renderAdmin();const i=$('#osearch');if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length)}},300)}});
  const list=el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:'All orders ('+rows.length+')'}),el('div',{class:'row'},el('button',{class:'btn primary',type:'button',text:'⚡ Quick tracking',onclick:quickTrack}),el('button',{class:'btn',type:'button',text:'📄 Slip photos',onclick:slipReader}),search)),el('div',{class:'scroll'},el('table',{},
    el('thead',{},el('tr',{},...['Date','Staff','Customer','Phone','District','Pincode','No.','Product','Type','₹','Pay','Sent','Tracking',''].map(t=>el('th',{class:t==='No.'?'onpin':'',text:t})))),
    el('tbody',{},...rows.slice(0,300).map(o=>{const cb=el('input',{type:'checkbox','aria-label':'Dispatched'});cb.checked=o.dispatched==='TRUE';cb.onchange=async()=>{try{await call('setDispatched',{adminPin,id:o.id,value:cb.checked});o.dispatched=cb.checked?'TRUE':'FALSE'}catch(e){cb.checked=!cb.checked;toast('Could not save.')}};
      return el('tr',{},el('td',{class:'mono',text:o.date}),el('td',{text:byId[o.staffId]||o.staffId}),el('td',{text:o.customer||'—'}),el('td',{class:'mono',text:o.phone||''}),el('td',{text:o.district||''}),el('td',{class:'mono',text:o.pincode||''}),el('td',{class:'mono onpin',text:o.orderNo||''}),el('td',{text:o.product||''}),el('td',{text:typeTxt(o)}),el('td',{class:'mono',text:amt(o)?rs(amt(o)):'—'}),el('td',{text:payTxt(o)}),el('td',{},cb),
        el('td',{},o.awb?el('div',{},el('div',{class:'hint',style:'font-size:12px',text:courOf(o)+' · '+o.awb}),trackBtns(o)):null,el('button',{class:'btn',type:'button',text:o.awb?'Change':'Add tracking',onclick:()=>trackSheet(o)})),
        el('td',{},el('button',{class:'btn',type:'button',text:'Edit',onclick:()=>adminOrderSheet(o)})))})))),
    rows.length>300?el('p',{class:'hint',text:'Showing the newest 300. Use search to find older ones.'}):null);
  return[filters,summary,productReport(src,m,orderScope==='month'),el('div',{class:'split'},top('Best products',group(o=>o.product?pkey(o.product)+(o.type==='affordable'?' (A)':' (P)'):'',orderLines(src)),'Product'),top('Top districts',group(o=>o.district),'District')),el('div',{class:'split'},top('Where customers came from (from 1 Jan)',group(o=>crmTxt(o.crm)||'Not set',src.filter(o=>o.date>=CRM_FROM)),'Source'),top('Top pincodes',group(o=>o.pincode),'Pincode'),top('By staff',group(o=>(staff.find(s=>s.id===o.staffId)||{}).name||o.staffId),'Staff')),rep,list];
}
/* ---------- merge same-day orders: same phone + same date + same staff → ONE order number (no A / B / C) ----------
   Premium and Affordable lines go into that ONE order; each line keeps its own type.
   Also cleans a single order that still has a letter after the number (NNB27A → NNB27). Different tracking numbers inside one type = separate parcels, not merged. */
const baseNo=n=>{const x=String(n||'').toUpperCase().replace(/[\s\-]+/g,''),m=x.match(/^([A-Z]{3,4}\d+)[A-Z,]*$/);return m?m[1]:x};
function mergeGroups(all){
  const cl={};all.forEach(o=>{const k=custKey(o);if(!k||k[0]!=='p'||!o.date)return;const key=k+'|'+o.date+'|'+(o.staffId||'');(cl[key]=cl[key]||[]).push(o)});
  const out=[];
  Object.values(cl).forEach(c=>{
    c.sort((a,b)=>baseNo(a.orderNo).localeCompare(baseNo(b.orderNo))||String(a.createdAt||'').localeCompare(String(b.createdAt||'')));
    const no=baseNo((c.find(o=>/^[A-Z]{3,4}\d+/.test(baseNo(o.orderNo)))||c[0]).orderNo);
    {const os=c;
      if(os.length===1&&String(os[0].orderNo||'').trim().toUpperCase()===no)return;   /* already clean */
      const awbs=[...new Set(os.map(o=>String(o.awb||'').trim().toUpperCase()).filter(Boolean))];
      const keep=os.find(o=>o.awb)||os.find(o=>o.designDoneAt)||os[0];
      const items=os.flatMap(o=>linesOf(o).map(l=>({product:pkey(l.product),qty:+l.qty||1,amount:+l.amount||0,type:l.type==='affordable'?'affordable':'premium'}))).filter(i=>i.product);
      const mixT=new Set(items.map(i=>i.type)).size>1;
      const first=f=>(os.find(o=>o[f])||{})[f]||'';
      const data=os.length===1?{...keep,orderNo:no}:{...keep,orderNo:no,customer:keep.customer||first('customer'),phone:keep.phone||first('phone'),district:keep.district||first('district'),pincode:keep.pincode||first('pincode'),
        product:items.map(i=>i.product).join(' + '),qty:items.reduce((t,i)=>t+i.qty,0),amount:items.reduce((t,i)=>t+i.amount,0),items:items.length>1?items:[],type:mixT?'premium':(items[0]||{}).type||keep.type,
        payment:os.some(o=>o.payment==='cod')?'cod':(keep.payment||first('payment')),dispatched:os.some(o=>String(o.dispatched).toUpperCase()==='TRUE'),
        note:[...new Set(os.map(o=>String(o.note||'').trim()).filter(Boolean))].join(' · ')};
      out.push({os,keep,data,drop:os.filter(o=>o!==keep),block:awbs.length>1?'Different tracking numbers — separate parcels, not merged.':'',staffName:''})}});
  return out.sort((a,b)=>b.keep.date.localeCompare(a.keep.date));
}
async function mergeOne(G){
  await call('saveOrder',{adminPin,order:G.data});
  for(const o of G.drop)await call('deleteOrder',{adminPin,id:o.id});
}
function mergeSheet(){
  const body=el('div',{},el('div',{class:'empty',text:'Loading all orders…'}));
  openOv(el('h2',{text:'Merge same-day orders'}),
    el('p',{class:'hint',text:'Same customer (phone), same day, same staff → ONE order with all its products (Premium and Affordable together), one order number, no A / B / C. Extra rows are deleted. A single order with a letter after the number (NNB27A) is changed to NNB27.'}),
    body,el('div',{class:'row'},el('button',{class:'btn',type:'button',text:'Close',onclick:()=>{closeOv();allOrdersCache=null;reload()}})));
  $('#sheet').style.maxWidth='760px';
  const nm=id=>(staff.find(s=>s.id===id)||{name:id||'—'}).name;
  const draw=()=>{
    const G=mergeGroups(allOrdersCache||[]),ok=G.filter(g=>!g.block);
    if(!G.length){body.replaceChildren(el('div',{class:'empty',text:'Nothing to merge — every order already has one clean number.'}));return}
    const all=el('button',{class:'btn primary',type:'button',text:'Merge all ('+ok.length+')',disabled:!ok.length,onclick:async()=>{
      if(all.dataset.sure!=='1'){all.dataset.sure='1';all.textContent='Tap again — merge '+ok.length+' groups';return}
      all.disabled=true;let n=0;try{for(const g of ok){all.textContent='Merging '+(++n)+' / '+ok.length+'…';await mergeOne(g)}toast('Merged '+ok.length+' groups')}
      catch(e){toast('Stopped at group '+n+': '+e.message)}
      try{allOrdersCache=(await call('allOrders',{adminPin})).orders||[]}catch(e){}draw()}});
    body.replaceChildren(el('div',{class:'toolbar'},el('b',{text:G.length+' groups · '+G.reduce((t,g)=>t+g.os.length,0)+' orders → '+G.length+' orders'}),all),
      ...G.slice(0,200).map(g=>{
        const btn=g.block?el('span',{class:'hint',style:'color:#c0392b;font-weight:600;margin:0',text:g.block}):el('button',{class:'btn',type:'button',text:'Merge',onclick:async()=>{
          if(btn.dataset.sure!=='1'){btn.dataset.sure='1';btn.textContent='Tap again to merge';return}
          btn.disabled=true;btn.textContent='Merging…';try{await mergeOne(g);toast('Merged → '+g.data.orderNo);allOrdersCache=allOrdersCache.filter(o=>!g.drop.includes(o));Object.assign(g.keep,g.data,{items:JSON.stringify(g.data.items),dispatched:g.data.dispatched?'TRUE':'FALSE'});draw()}
          catch(e){toast('Could not merge: '+e.message);btn.disabled=false;btn.textContent='Merge'}}});
        return el('div',{class:'panel',style:'margin:8px 0;padding:10px'},
          el('div',{class:'toolbar'},el('b',{text:dm(g.keep.date)+'/'+g.keep.date.slice(2,4)+' · '+(g.data.customer||'—')+' · '+(g.data.phone||'')+' · '+(g.keep.type==='affordable'?'Affordable':'Premium')}),btn),
          el('div',{class:'scroll'},el('table',{},el('tbody',{},...g.os.map(o=>el('tr',{},el('td',{class:'mono',text:o.orderNo||'—'}),el('td',{text:o.product||'—'}),el('td',{class:'mono',text:+o.amount?rs(+o.amount):'—'}),el('td',{text:nm(o.staffId)}),el('td',{class:'mono',text:o.awb||''})))))),
          el('p',{class:'hint',style:'margin:4px 0 0;font-weight:600',text:'→ '+g.data.orderNo+' · '+g.data.product+' · '+rs(g.data.amount)+' · '+nm(g.keep.staffId)}))}),
      G.length>200?el('p',{class:'hint',text:'Showing 200. Merge these, then open again for the rest.'}):null)};
  (allOrdersCache?Promise.resolve():call('allOrders',{adminPin}).then(j=>{allOrdersCache=j.orders||[]})).then(draw).catch(e=>body.replaceChildren(el('div',{class:'empty',text:'Could not load: '+e.message})));
}
/* same customer (phone), same day, same staff already has an order → add the product to that order instead of a new one */
const sameDayOrder=(list,d,sid,date)=>{if(d.id)return null;const k=custKey(d);if(!k||k[0]!=='p')return null;return (list||[]).find(x=>x.id!==d.id&&x.staffId===sid&&x.date===date&&custKey(x)===k)||null};
const dupMsg=x=>'This customer already has order '+(x.orderNo||'')+' on this day. One customer, one day = one order — tap Edit on '+(x.orderNo||'that order')+' and add the product there.';
function adminOrderSheet(o){
  const ss=el('select',{id:'o-st'},...salesStaff().concat(o?staff.filter(s=>s.id===o.staffId&&!salesStaff().includes(s)):[]).map(s=>el('option',{value:s.id,text:s.name,selected:o?o.staffId===s.id:false})));
  const dt=el('input',{id:'o-dt',type:'date',value:o?o.date:todayStr});
  const form=orderForm(o,async data=>{data.staffId=ss.value;data.date=dt.value||todayStr;
    const dup=sameDayOrder(adminOrders,data,data.staffId,data.date);if(dup)throw new Error(dupMsg(dup));await call('saveOrder',{adminPin,order:data});closeOv();toast('Order saved');allOrdersCache=null;reload()},{date:()=>dt.value||todayStr,find:(p,id)=>call('crmFind',{adminPin,phone:p,id})});
  const del=o?el('button',{class:'btn danger',type:'button',text:'Delete order',onclick:async()=>{if(del.dataset.sure!=='1'){del.dataset.sure='1';del.textContent='Tap again to delete';return}try{await call('deleteOrder',{adminPin,id:o.id});closeOv();toast('Deleted');allOrdersCache=null;reload()}catch(e){toast('Could not delete.')}}}):null;
  openOv(el('div',{class:'row'},el('label',{class:'f',for:'o-st',style:'flex:1'},'Sales staff',ss),el('label',{class:'f',for:'o-dt',style:'flex:1'},'Date',dt)),form,el('div',{class:'row'},del,el('button',{class:'btn',type:'button',text:'Close',onclick:closeOv})));
  $('#sheet').style.maxWidth='560px';
}

/* ---------- downloads ---------- */
/* phones (and the home-screen app) often ignore a plain download link, so there the file goes to the share sheet
   (Save to Files / Drive / WhatsApp); computers download it directly */
async function saveFile(filename,data,type){
  const blob=new Blob([data],{type});
  const phone=window.matchMedia&&matchMedia('(pointer:coarse)').matches;
  if(phone&&navigator.canShare){try{const f=new File([blob],filename,{type});if(navigator.canShare({files:[f]})){await navigator.share({files:[f],title:filename});return}}catch(e){if(e&&e.name==='AbortError')return}}
  const url=URL.createObjectURL(blob);
  const a=el('a',{href:url,download:filename,target:'_blank',rel:'noopener'});document.body.append(a);a.click();a.remove();
  toast('Downloaded '+filename);setTimeout(()=>URL.revokeObjectURL(url),60000);
}
const XLSXT='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
function exportXlsx(m){
  if(typeof XLSX==='undefined'){toast('Excel tool did not load. Check the internet and reload.');return}
  const list=activeStaff(), dates=monthDates(m);const[y,mo]=m.split('-').map(Number);
  const r2=['DATE','DAY'],r3=['',''];
  list.forEach(s=>{r2.push(s.name,'','','','','');r3.push('CHECK IN','CHECK OUT','HOURS','OT','STATUS','REASON')});
  const rows=[['ATTENDANCE REGISTER '+MON[mo-1].toUpperCase()+' '+y],r2,r3];
  dates.forEach(d=>{const ds=ymd(d);const row=[ds,DAYS[d.getDay()]];
    list.forEach(s=>{const r=adminRecs[ds+'__'+s.id];
      if(!r){row.push('','','','','','');return}
      if(r.status==='leave'){row.push('LEAVE','LEAVE','','','LEAVE',r.note||'');return}
      if(r.status==='wfh'){row.push('WFH','WFH','','','WFH',r.note||'');return}
      const a=inMin(r.in,r.date),b=toMin(r.out);const h=(a!=null&&b!=null)?b-a:null;
      const ot=otMin(r);row.push(r.in||'',r.out||'',h!=null?Math.floor(h/60)+':'+pad2(h%60):'',ot?Math.floor(ot/60)+':'+pad2(ot%60):'',h==null?'NO OUT':h>=360?'FULL':'HALF',[r.lateReason?'Late: '+r.lateReason:'',r.earlyReason?'Early: '+r.earlyReason:'',r.note||''].filter(Boolean).join(' | '))});
    rows.push(row)});
  const ws=XLSX.utils.aoa_to_sheet(rows);
  ws['!merges']=[{s:{r:0,c:0},e:{r:0,c:5}}].concat(list.map((_,i)=>({s:{r:1,c:2+i*6},e:{r:1,c:7+i*6}})));
  ws['!cols']=[{wch:12},{wch:11}].concat(list.flatMap(()=>[{wch:9},{wch:10},{wch:7},{wch:6},{wch:8},{wch:22}]));
  const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'ATTENDANCE');
  saveFile('ATTENDANCE_'+MON[mo-1].toUpperCase()+'_'+y+'.xlsx',XLSX.write(wb,{bookType:'xlsx',type:'array'}),XLSXT);
}
function exportSalary(m,calc){
  if(typeof XLSX==='undefined'){toast('Excel tool did not load. Check the internet and reload.');return}
  const[y,mo]=m.split('-').map(Number);
  const rows=[['SALARY '+MON[mo-1].toUpperCase()+' '+y],['NAME','ROLE','MONTHLY SALARY','FULL DAYS','HALF DAYS','WFH PAID','WFH NO ORDER','LEAVE','ABSENT','SUNDAYS PAID','SUNDAYS CUT','OT HOURS','PAID DAYS','DAYS IN MONTH','PER DAY','EARNED','ALLOWANCE','OT PAY','BONUS','ADVANCE','NET PAY','NOTE']];
  calc.forEach(({s,c})=>rows.push([s.name,roleText(s.role),c.salary,c.full,c.half,c.wfhPaid,c.wfhUnpaid,c.leave,c.absent,c.sunPaid,c.sunCut,c.ot?Math.floor(c.ot/60)+':'+pad2(c.ot%60):(c.otCut?'0 (under '+OT_MIN_DAYS+' days)':''),c.paid,c.nd,Math.round(c.perDay*100)/100,c.earned,c.allow,c.otPay,c.extra,c.adv,c.net,c.note]));
  rows.push(['TOTAL','',calc.reduce((t,x)=>t+x.c.salary,0),'','','','','','','','',(t=>t?Math.floor(t/60)+':'+pad2(t%60):'')(calc.reduce((t,x)=>t+x.c.ot,0)),'','','',calc.reduce((t,x)=>t+x.c.earned,0),calc.reduce((t,x)=>t+x.c.allow,0),calc.reduce((t,x)=>t+x.c.otPay,0),calc.reduce((t,x)=>t+x.c.extra,0),calc.reduce((t,x)=>t+x.c.adv,0),calc.reduce((t,x)=>t+x.c.net,0),'']);
  const ws=XLSX.utils.aoa_to_sheet(rows);ws['!cols']=rows[1].map((h,i)=>({wch:i<2?14:Math.max(9,h.length+2)}));
  const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'SALARY');
  saveFile('SALARY_'+MON[mo-1].toUpperCase()+'_'+y+'.xlsx',XLSX.write(wb,{bookType:'xlsx',type:'array'}),XLSXT);
}
function slipDoc(m,list){
  const J=window.jspdf&&window.jspdf.jsPDF;if(!J)return null;
  const[y,mo]=m.split('-').map(Number);const doc=new J({unit:'pt',format:'a5'});const W=doc.internal.pageSize.getWidth(),H=doc.internal.pageSize.getHeight();
  list.forEach(({s,c},i)=>{if(i)doc.addPage();
    doc.setFillColor(81,31,82);doc.rect(0,0,W,78,'F');doc.setTextColor(255);doc.setFont('helvetica','bold');doc.setFontSize(16);doc.text('COUPLO DESIGN STUDIO',26,36);
    doc.setFont('helvetica','normal');doc.setFontSize(9);doc.text('Vengara, Malappuram',26,52);doc.setFont('helvetica','bold');doc.setFontSize(11);doc.text('SALARY SLIP',W-26,36,{align:'right'});
    doc.setFont('helvetica','normal');doc.setFontSize(9);doc.text(MON[mo-1]+' '+y,W-26,52,{align:'right'});
    doc.setTextColor(30);let yy=108;doc.setFontSize(9);doc.text('Employee',26,yy);doc.text('Role',W/2,yy);doc.setFont('helvetica','bold');doc.setFontSize(12);doc.text(s.name,26,yy+15);doc.text(roleText(s.role)||'-',W/2,yy+15);yy+=44;
    const sect=t=>{doc.setFillColor(243,235,243);doc.rect(26,yy-11,W-52,17,'F');doc.setFont('helvetica','bold');doc.setFontSize(9.5);doc.setTextColor(81,31,82);doc.text(t,32,yy);doc.setTextColor(30);yy+=19};
    const line=(a,b,bold)=>{doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(9.5);doc.text(a,32,yy);doc.text(String(b),W-32,yy,{align:'right'});yy+=15};
    if(c.fixed){sect('ATTENDANCE');line('Salary type','Fixed monthly (not by attendance)');line('Days in month',c.nd,true);yy+=6}else{sect('ATTENDANCE');line('Days in month',c.nd);line('Full days worked',c.full);line('Half days',c.half);if(c.wfhPaid||c.wfhUnpaid)line('Work from home (paid / no orders)',c.wfhPaid+' / '+c.wfhUnpaid);
    line('Leave / absent',c.leave+c.absent);line('Sundays paid / cut',c.sunPaid+' / '+c.sunCut);if(c.ot)line('Overtime hours',fmtMin(c.ot));line('Total paid days',c.paid,true);yy+=6;}
    sect('SALARY');if(c.fixed){line('Monthly salary (fixed)',rsPlain(c.salary))}else{line('Monthly salary',rsPlain(c.salary));line('Per day','Rs. '+(Math.round(c.perDay*100)/100).toFixed(2));line('Deduction for leave / half days','- '+rsPlain(c.salary-c.earned));line('Earned salary',rsPlain(c.earned))}if(c.allow)line(c.allowName+' (fixed)','+ '+rsPlain(c.allow));if(c.otPay)line('Overtime ('+fmtMin(c.ot)+')','+ '+rsPlain(c.otPay));
    if(c.wb.amount)line('Weekly order bonus ('+c.wb.weeks.length+' week'+(c.wb.weeks.length>1?'s':'')+')','+ '+rsPlain(c.wb.amount));if(c.extra-c.wb.amount)line('Bonus / extra','+ '+rsPlain(c.extra-c.wb.amount));if(c.adv)line('Advance','- '+rsPlain(c.adv));yy+=4;
    doc.setFillColor(81,31,82);doc.rect(26,yy-14,W-52,24,'F');doc.setTextColor(255);doc.setFont('helvetica','bold');doc.setFontSize(12);doc.text('NET SALARY',32,yy+2);doc.text(rsPlain(c.net),W-32,yy+2,{align:'right'});doc.setTextColor(30);yy+=30;
    if(c.note){doc.setFont('helvetica','normal');doc.setFontSize(8.5);doc.text(doc.splitTextToSize('Note: '+c.note,W-52),26,yy)}
    doc.setDrawColor(120);doc.line(26,H-60,150,H-60);doc.line(W-150,H-60,W-26,H-60);doc.setFont('helvetica','normal');doc.setFontSize(9);doc.text('Employee signature',26,H-47);doc.text('For Couplo Design Studio',W-26,H-47,{align:'right'})});
  return doc;
}
/* one person's attendance for the month as PDF pages (IN / OUT / hours, overtime in green, leave in red) */
function attPages(doc,m,s,c,newPage){
  const[y,mo]=m.split('-').map(Number);const W=doc.internal.pageSize.getWidth(),H=doc.internal.pageSize.getHeight();
  if(newPage)doc.addPage();
  const head=()=>{doc.setFillColor(81,31,82);doc.rect(0,0,W,62,'F');doc.setTextColor(255);doc.setFont('helvetica','bold');doc.setFontSize(14);doc.text('COUPLO DESIGN STUDIO',26,28);
    doc.setFont('helvetica','normal');doc.setFontSize(9);doc.text('Attendance · '+MON[mo-1]+' '+y,26,44);doc.setFont('helvetica','bold');doc.setFontSize(11);doc.text(s.name,W-26,28,{align:'right'});
    doc.setFont('helvetica','normal');doc.setFontSize(8.5);doc.text(roleText(s.role)||'',W-26,44,{align:'right'});doc.setTextColor(30)};
  head();
  const X=[26,70,104,152,200,248,W-26];/* date, day, in, out, hours, ot, status (right) */
  let yy=84;const th=()=>{doc.setFillColor(243,235,243);doc.rect(22,yy-10,W-44,15,'F');doc.setFont('helvetica','bold');doc.setFontSize(8);doc.setTextColor(81,31,82);
    ['DATE','DAY','IN','OUT','HOURS','OT'].forEach((t,i)=>doc.text(t,X[i],yy));doc.text('STATUS',X[6],yy,{align:'right'});doc.setTextColor(30);yy+=15};
  th();
  monthDates(m).filter(d=>ymd(d)<=todayStr).forEach(d=>{const ds=ymd(d),sun=d.getDay()===0,raw=adminRecs[ds+'__'+s.id],r=fixRec(raw),o=ordersOn(ds,s.id);
    if(yy>H-60){doc.addPage();head();yy=84;th()}
    if(sun){doc.setFillColor(248,246,248);doc.rect(22,yy-9,W-44,12,'F')}
    let IN='',OUT='',HRS='',OT='',ST='',col=[30,30,30];
    if(r&&r.status==='leave'){if(s.sales&&o>0&&!sun){ST='Leave > paid as WFH ('+o+' orders)';col=[10,122,61]}else{ST='Leave';col=[192,57,43]}}
    else if(r&&r.status==='wfh'){ST=s.sales?(o>0?'WFH ('+o+' orders)':'WFH · no orders'):'WFH';col=(s.sales&&!o)?[192,57,43]:[10,122,61]}
    else if(r){IN=r.in?t12(r.in):'';OUT=r.out?t12(r.out):'no OUT';const a=inMin(r.in,r.date),b=toMin(r.out);if(a!=null&&b!=null){HRS=fmtMin(b-a);ST=b-a>=360?'Full day':'Half day'}else ST=r.out?'':'OUT not tapped';const ot=otMin(raw);if(ot)OT=fmtMin(ot);if(r.amPmFixed)ST+=' (AM/PM fixed)'}
    else{ST=sun?'Sunday':(ds===todayStr?'':'Absent');if(!sun&&ds!==todayStr)col=[192,57,43]}
    doc.setFont('helvetica',sun?'bold':'normal');doc.setFontSize(8.5);doc.setTextColor(30);
    doc.text(pad2(d.getDate())+'/'+pad2(mo),X[0],yy);doc.text(DAYS[d.getDay()].slice(0,3),X[1],yy);doc.text(IN,X[2],yy);doc.text(OUT,X[3],yy);doc.text(HRS,X[4],yy);
    if(OT){doc.setTextColor(10,122,61);doc.setFont('helvetica','bold');doc.text(OT,X[5],yy);doc.setFont('helvetica','normal')}
    doc.setTextColor(...col);doc.text(ST,X[6],yy,{align:'right'});doc.setTextColor(30);yy+=12});
  yy+=8;if(yy>H-70){doc.addPage();head();yy=84}
  doc.setDrawColor(200);doc.line(22,yy-8,W-22,yy-8);doc.setFont('helvetica','bold');doc.setFontSize(9);
  const tot=['Full '+c.full,'Half '+c.half,'WFH paid '+c.wfhPaid,'Leave '+c.leave,'Absent '+c.absent,'Sundays paid '+c.sunPaid+' / cut '+c.sunCut];
  doc.text(tot.join('   ·   '),26,yy+4,{maxWidth:W-52});yy+=18;
  doc.setTextColor(10,122,61);doc.text('Overtime: '+(c.otCut?'0 (under '+OT_MIN_DAYS+' days worked)':(c.ot?fmtMin(c.ot):'—')),26,yy+4);doc.setTextColor(30);yy+=20;
  /* work done this month (from the Work tab) — no money anywhere on this page */
  const list=(typeof tasksFor==='function'?tasksFor(s):[]).filter(t=>t.kind!=='text'),mine=(adminWork||[]).filter(w=>w.staffId===s.id);
  const wr=list.map(t=>[t.name,workTotal(t,mine.filter(w=>w.taskId===t.id))]).filter(r=>r[1]);
  const myO=(adminOrders||[]).filter(o=>o.staffId===s.id);
  if(s.sales&&myO.length)wr.unshift(['Orders taken',String(myO.length)+' ('+myO.filter(o=>o.type!=='affordable').length+' premium, '+myO.filter(o=>o.type==='affordable').length+' affordable)']);
  if(wr.length){if(yy>H-60-wr.length*13){doc.addPage();head();yy=84}
    doc.setFillColor(243,235,243);doc.rect(22,yy-10,W-44,15,'F');doc.setFont('helvetica','bold');doc.setFontSize(8.5);doc.setTextColor(81,31,82);doc.text('WORK THIS MONTH',26,yy);doc.setTextColor(30);yy+=15;
    doc.setFont('helvetica','normal');wr.forEach(([a,b])=>{if(yy>H-40){doc.addPage();head();yy=84}doc.text(String(a),26,yy);doc.text(String(b),W-26,yy,{align:'right'});yy+=13})}
  return doc;
}
function attDoc(m,s,c){const J=window.jspdf&&window.jspdf.jsPDF;if(!J)return null;return attPages(new J({unit:'pt',format:'a5'}),m,s,c||calcPay(m,s),false)}
function exportAtt(m,s,c){const doc=attDoc(m,s,c);if(!doc){toast('PDF tool did not load. Check the internet and reload.');return}
  const[y,mo]=m.split('-').map(Number);saveFile('Attendance_'+MON[mo-1]+'_'+y+'_'+String(s.name).replace(/[^A-Za-z0-9]+/g,'_')+'.pdf',doc.output('arraybuffer'),'application/pdf')}
/* what goes to the staff member: attendance, working hours, overtime time and work done — never any salary amount (owner's rule, Dec 2026).
   Opens the phone's share sheet (WhatsApp etc.) */
async function sendStaffPdf(m,s,c){c=c||calcPay(m,s);const doc=attDoc(m,s,c);if(!doc){toast('PDF tool did not load. Check the internet and reload.');return}
  const[y,mo]=m.split('-').map(Number);const name='Attendance_'+MON[mo-1]+'_'+y+'_'+String(s.name).replace(/[^A-Za-z0-9]+/g,'_')+'.pdf';
  const f=new File([doc.output('arraybuffer')],name,{type:'application/pdf'});
  if(navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f],title:name,text:s.name+' — attendance and work, '+MON[mo-1]+' '+y});return}catch(e){if(e&&e.name==='AbortError')return}}
  saveFile(name,doc.output('arraybuffer'),'application/pdf');toast('Sharing is not available here — the PDF was downloaded. Send it on WhatsApp from Downloads.')}
function exportSlip(m,s,c){
  const doc=slipDoc(m,[{s,c:c||calcPay(m,s)}]);if(!doc){toast('PDF tool did not load. Check the internet and reload.');return}
  const[y,mo]=m.split('-').map(Number);
  saveFile('Salary_Slip_'+MON[mo-1]+'_'+y+'_'+String(s.name).replace(/[^A-Za-z0-9]+/g,'_')+'.pdf',doc.output('arraybuffer'),'application/pdf');
}
/* Staff details: one tap on a name (Register, Salary, Staff) opens everything about that person for the month */
function staffLink(s){return el('button',{class:'linkbtn',type:'button',title:'Full details of '+s.name,text:s.name,onclick:e=>{e.stopPropagation();staffDetail(s)}})}
/* add bonus / extra, advance and a note right inside the staff details panel */
function payEdit(s,m){
  const p=adminPay[s.id]||{};
  const ex=el('input',{id:'d-ex',type:'number',min:'0',inputmode:'numeric',value:p.extra||'',placeholder:'0'});
  const adv=el('input',{id:'d-adv',type:'number',min:'0',inputmode:'numeric',value:p.advance||'',placeholder:'0'});
  const nt=el('input',{id:'d-nt',type:'text',value:p.note||'',placeholder:'e.g. Diwali bonus'});
  const btn=el('button',{class:'btn primary',type:'button',text:'Save bonus / advance'});
  btn.onclick=async()=>{btn.disabled=true;try{await call('savePay',{adminPin,pay:{month:m,staffId:s.id,advance:Number(adv.value)||0,extra:Number(ex.value)||0,note:nt.value.trim()}});toast('Saved for '+s.name);await loadMonth(m);staffDetail(staff.find(x=>x.id===s.id)||s)}catch(e){toast('Could not save: '+e.message);btn.disabled=false}};
  return el('div',{class:'panel',style:'margin-top:10px'},el('div',{class:'row'},
      el('label',{class:'f',style:'flex:1;min-width:120px',for:'d-ex'},'Other bonus / extra (₹) · weekly bonus is added by itself',ex),
      el('label',{class:'f',style:'flex:1;min-width:120px',for:'d-adv'},'Advance to deduct (₹)',adv)),
    el('label',{class:'f',for:'d-nt'},'Note (shows on the slip)',nt),btn);
}
function staffDetail(s){
  if(can('salary')&&s.sales&&!bonusReady(adminMonth)){const mm=adminMonth;toast('Loading…');bonusLoad(mm).then(()=>{if(adminMonth===mm)staffDetail(s)}).catch(e=>toast(e.message));return}
  const m=adminMonth,[y,mo]=m.split('-').map(Number),td=todayStr,c=calcPay(m,s),showPay=can('salary');
  const myOrders=(adminOrders||[]).filter(o=>o.staffId===s.id);
  const prem=myOrders.filter(o=>o.type!=='affordable').length,aff=myOrders.length-prem,amt=myOrders.reduce((t,o)=>t+(+o.amount||0),0);
  const leads=monthDates(m).reduce((t,d)=>t+((adminSales[ymd(d)+'__'+s.id]||{}).leads||0),0);
  const list=tasksFor(s),mine=adminWork.filter(w=>w.staffId===s.id);
  const stat=(v,l)=>el('div',{},el('b',{class:'mono',text:String(v)}),el('span',{text:l}));
  const sect=t=>el('h3',{style:'margin:16px 0 6px',text:t});
  const att=el('div',{class:'stats'},stat(c.full,'Full days'),stat(c.half,'Half days'),stat(c.wfhPaid,'WFH paid'+(c.leaveWfh?' ('+c.leaveWfh+' from leave)':'')),stat(c.wfhUnpaid,'WFH no order'),stat(c.leave,'Leave'),stat(c.absent,'Absent'),stat(c.sunPaid+' / '+c.sunCut,'Sundays paid / cut'),stat(c.otCut?'0':(c.ot?fmtMin(c.ot):'—'),'Overtime'));
  const pay=showPay?el('div',{},sect('Salary'),el('div',{class:'scroll'},el('table',{},el('tbody',{},
    ...[...(c.fixed?[['Monthly salary (fixed)',rs(c.salary)]]:[['Monthly salary',rs(c.salary)],['Per day',rs(c.perDay)],['Paid days',c.paid+' / '+c.nd],['Earned',rs(c.earned)]]),...(c.allow?[[c.allowName+' (fixed)','+ '+rs(c.allow)]]:[]),['Overtime pay',c.otPay?'+ '+rs(c.otPay)+' ('+fmtMin(c.ot)+')':(c.otCut?'0 (under '+OT_MIN_DAYS+' days)':'—')],['Bonus / extra',c.extra?rs(c.extra)+(c.wb.amount?' (weekly bonus '+rs(c.wb.amount)+')':''):'—'],['Advance',c.adv?'− '+rs(c.adv):'—']].map(([a,b])=>el('tr',{},el('th',{text:a}),el('td',{class:'mono',text:b}))),
    el('tr',{},el('th',{text:'Net pay'}),el('td',{class:'mono',style:'font-weight:700',text:rs(c.net)}))))),payEdit(s,m)):null;
  const sales=s.sales?el('div',{},sect('Sales'),el('div',{class:'stats'},stat(myOrders.length,'Orders'),stat(prem,'Premium'),stat(aff,'Affordable'),stat(rs(amt),'Order value'),stat(leads,'Leads'))):null;
  const work=list.length?el('div',{},sect('Work this month · '+new Set(mine.map(w=>w.date)).size+' days filled'),el('div',{class:'scroll'},el('table',{},el('tbody',{},
    ...list.filter(t=>t.kind!=='text').map(t=>el('tr',{},el('th',{text:t.name}),el('td',{class:'mono',text:workTotal(t,mine.filter(w=>w.taskId===t.id))||'—'}))))))):null;
  const rows=monthDates(m).filter(d=>ymd(d)<=td).map(d=>{const ds=ymd(d),r=adminRecs[ds+'__'+s.id],sun=d.getDay()===0,o=ordersOn(ds,s.id);
    let st;if(r&&r.status==='leave')st=s.sales&&o>0&&!sun?'LEAVE → WFH (orders)':'LEAVE';else if(r&&r.status==='wfh')st=s.sales?(o>0?'WFH':'WFH · no orders'):'WFH';
    else if(r){const ci=cellInfo(r);st=ci.txt+(ci.hrs!=null?' · '+fmtMin(ci.hrs)+(ci.hrs<360?' (half)':''):'')}else st=sun?'Sunday':(ds===td?'—':'Absent');
    const w=mine.filter(x=>x.date===ds);const wTxt=w.length?list.filter(t=>w.some(x=>x.taskId===t.id)).map(t=>t.name.toLowerCase()+': '+fmtWork(t,w.find(x=>x.taskId===t.id).value)).join(' · '):'';
    return el('tr',{class:sun?'sun':''},el('th',{},el('span',{class:'mono',text:pad2(d.getDate())}),' '+DAYS[d.getDay()].slice(0,3)),el('td',{text:st,style:/LEAVE$|Absent|no orders/.test(st)?'color:#c0392b':(/WFH/.test(st)?'color:#0a7a3d':'')}),
      s.sales?el('td',{class:'mono',text:o?String(o):'—'}):null,list.length?el('td',{class:'meta',text:wTxt||'—'}):null)});
  const days=el('div',{},sect('Day by day'),el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},el('th',{text:'Date'}),el('th',{text:'Attendance'}),s.sales?el('th',{text:'Orders'}):null,list.length?el('th',{text:'Work'}):null)),el('tbody',{},...rows))));
  openOv(el('div',{class:'toolbar'},el('h2',{style:'margin:0',text:s.name}),el('span',{class:'meta',text:MON[mo-1]+' '+y})),
    el('p',{class:'meta',text:[roleText(s.role)||catOf(s),s.email||null,s.active===false?'Not on check-in':null].filter(Boolean).join(' · ')}),
    ...[sect('Attendance'),att,pay,sales,work,days].filter(Boolean),
    el('div',{class:'row',style:'margin-top:14px'},el('button',{class:'btn primary',type:'button',text:'📤 Send to staff',title:'Opens WhatsApp / share with a PDF of attendance, hours, overtime and work — no salary amounts',onclick:()=>sendStaffPdf(m,s,c)}),el('button',{class:'btn',type:'button',text:'🗓 Attendance PDF',onclick:()=>exportAtt(m,s,c)}),showPay?el('button',{class:'btn',type:'button',text:'📄 Salary slip (office copy)',onclick:()=>exportSlip(m,s,c)}):null,el('button',{class:'btn',type:'button',text:'Close',onclick:closeOv})));
  $('#sheet').style.maxWidth='680px';
}
function exportSlips(m,calc){
  const doc=slipDoc(m,calc);if(!doc){toast('PDF tool did not load. Check the internet and reload.');return}
  const[y,mo]=m.split('-').map(Number);
  saveFile('SALARY_SLIPS_'+MON[mo-1].toUpperCase()+'_'+y+'.pdf',doc.output('arraybuffer'),'application/pdf');
}
function emailSlips(m,calc){
  const[y,mo]=m.split('-').map(Number);const label=MON[mo-1]+' '+y;
  const withMail=calc.filter(x=>x.s.email), without=calc.filter(x=>!x.s.email).map(x=>x.s.name);
  if(!withMail.length){toast('No staff has an email yet. Add emails in the Staff tab.');return}
  if(!(window.jspdf&&window.jspdf.jsPDF)){toast('PDF tool did not load. Check the internet and reload.');return}
  const go=el('button',{class:'btn primary big',type:'button',text:'Send to '+withMail.length+' staff'});
  go.onclick=async()=>{go.disabled=true;go.textContent='Sending…';
    try{const items=withMail.map(({s,c})=>{const d=attDoc(m,s,c);return{staffId:s.id,monthLabel:label,filename:'Attendance_'+MON[mo-1]+'_'+y+'_'+s.name+'.pdf',pdf:d.output('datauristring').split(',')[1]}});
      let j;try{j=await call('emailStaffPdf',{adminPin,items})}catch(x){if(/Unknown action/i.test(x.message)){go.disabled=false;go.textContent='Try again';toast('Update the sheet script (Code.gs) first.');return}throw x}closeOv();toast('Sent to '+j.sent.length+' staff'+(j.skipped.length?' · skipped '+j.skipped.join(', '):''))}
    catch(e){go.disabled=false;go.textContent='Try again';toast('Could not send: '+e.message)}};
  openOv(el('h2',{text:'Email attendance to staff'}),el('p',{text:label+': attendance, working hours, overtime and work. No salary amounts are sent. It will go to:'}),
    el('div',{},...withMail.map(({s})=>el('div',{class:'staffrow'},el('div',{},el('div',{style:'font-weight:600',text:s.name}),el('div',{class:'meta',text:s.email}))))),
    without.length?el('p',{text:'No email for: '+without.join(', ')+'. They will not get it.'}):null,
    go,el('button',{class:'btn',type:'button',text:'Cancel',onclick:closeOv}));
}

/* ---------- boot ---------- */
/* ---------- admin: customers — one row per customer (by phone), filter by the date they came, plus customer reports ---------- */
let leadCache=null,leadLoading=false,adSpendCache={},adSpendLoading='';
let cu={preset:'month',from:'',to:'',by:'first',q:'',district:'',staff:'',addby:'',src:'',kind:'',ptype:'',ad:'',camp:'',sort:'new',show:100,quiet:90};
/* same customer = same phone (last 10 digits); orders with no phone are joined by name */
const custKey=o=>{let d=String(o.phone||'').replace(/\D/g,'');if(d.length>10)d=d.slice(-10);if(d.length>=7)return'p:'+d;const n=String(o.customer||'').trim().toLowerCase();return n?'n:'+n:''};
const waLink=p=>{let d=String(p||'').replace(/\D/g,'');if(d.length===10)d='91'+d;return d.length>=11?'https://wa.me/'+d:''};
/* lead rows for a phone: [[ 'yyyy-MM-dd HH:mm', adId ], ...] oldest first (from the Leadvyne CRM sheet) */
const leadsOf=ph=>{if(!leadCache||!leadCache.leads)return[];let d=String(ph||'').replace(/\D/g,'');if(d.length<7)return[];return leadCache.leads[d.slice(-10)]||[]};
const adKeyOf=L=>!L?'~none':L.ad||'~noad';
const campOk=k=>!cu.camp||(k&&k[0]!=='~'&&(adCamp(k)||'~nocamp')===cu.camp);
/* where the customer came from: the CRM lead (by phone) behind the order — Meta ad / CRM without ad / number not in the CRM */
const SRC_NAMES={ad:'Meta ad',crm:'CRM, no ad',direct:'Organic (Instagram / staff number / old customer)'};
const srcOfKey=k=>k==='~none'?'direct':k==='~noad'?'crm':'ad';
const adLabel=id=>{if(!id)return'';const a=leadCache&&leadCache.ads&&leadCache.ads[id];if(a)return a.name;for(const k in adSpendCache){const x=adSpendCache[k][id];if(x&&x.name)return x.name}return'Ad '+id};
const adCamp=id=>{if(!id)return'';const a=leadCache&&leadCache.ads&&leadCache.ads[id];if(a&&a.campaign)return a.campaign;for(const k in adSpendCache){const x=adSpendCache[k][id];if(x&&x.campaign)return x.campaign}return''};
/* the message that led to an order = the newest lead on or before the order day; its ad, or failing that
   the newest ad seen on this number in the 30 days before the order */
function leadFor(rows,ds){if(!rows.length)return null;let r=null;for(const x of rows){if(x[0].slice(0,10)<=ds)r=x;else break}
  if(!r)return null;let ad=r[1];if(!ad){const lim=addDays(ds,-30);for(let i=rows.length-1;i>=0;i--){const x=rows[i];if(x[0].slice(0,10)>ds)continue;if(x[0].slice(0,10)<lim)break;if(x[1]){ad=x[1];break}}}
  const day=r[0].slice(0,10);return{at:r[0],day,ad,manual:r[3]==='manual',days:Math.round((new Date(ds+'T12:00:00')-new Date(day+'T12:00:00'))/864e5)}}
function custBuild(all){
  const g={};
  all.forEach(o=>{if(!o.date)return;const k=custKey(o);if(!k)return;(g[k]=g[k]||{k,os:[]}).os.push(o)});
  return Object.values(g).map(c=>{
    const os=c.os.sort((a,b)=>(a.date+(a.createdAt||'')).localeCompare(b.date+(b.createdAt||'')));
    const lastWith=f=>{for(let i=os.length-1;i>=0;i--)if(os[i][f])return os[i][f];return''};
    const lr=leadsOf(lastWith('phone'));os.forEach(o=>{o._lead=leadFor(lr,o.date)});
    return{k:c.k,os,leads:lr,firstMsg:lr.length?lr[0][0]:'',lead1:os[0]._lead,name:lastWith('customer')||'—',phone:lastWith('phone'),district:lastWith('district'),
      first:os[0].date,last:os[os.length-1].date,n:os.length,v:visitDays(os),amt:os.reduce((a,o)=>a+(+o.amount||0),0),
      staffId:os[0].staffId,firstProd:linesOf(os[0]).map(prodCode).filter(Boolean)};
  });
}
function custRange(){
  if(cu.preset==='all'){const f=(allOrdersCache||[]).reduce((m,o)=>o.date&&o.date<m?o.date:m,todayStr);return[f,todayStr]}
  return rpRange({preset:cu.preset==='year'?'year':cu.preset,from:cu.from,to:cu.to});
}
function custData(){
  const[f,t]=custRange(),C=custBuild(allOrdersCache||[]);
  const inR=d=>d>=f&&d<=t, sName=Object.fromEntries(staff.map(s=>[s.id,s.name]));
  const q=cu.q.trim().toLowerCase(),qd=q.replace(/\D/g,'');
  const list=C.filter(c=>(cu.by==='first'?inR(c.first):c.os.some(o=>inR(o.date)))
    &&(!cu.district||c.district===cu.district)&&(!cu.staff||c.staffId===cu.staff)
    &&(!cu.kind||(cu.kind==='repeat')===(c.v>1))
    &&(!cu.ptype||(()=>{const p=c.os.some(o=>typesOf(o).includes('premium')),a=c.os.some(o=>typesOf(o).includes('affordable'));return cu.ptype==='premium'?p&&!a:cu.ptype==='affordable'?a&&!p:cu.ptype==='both'?p&&a:cu.ptype==='anyP'?p:a})())
    &&(!cu.ad||adKeyOf(cu.by==='first'?c.lead1:(c.os.filter(o=>inR(o.date)).slice(-1)[0]||{})._lead)===cu.ad)
    &&campOk(adKeyOf(cu.by==='first'?c.lead1:(c.os.filter(o=>inR(o.date)).slice(-1)[0]||{})._lead))
    &&(!cu.src||srcOfKey(adKeyOf(cu.by==='first'?c.lead1:(c.os.filter(o=>inR(o.date)).slice(-1)[0]||{})._lead))===cu.src)
    &&(!cu.addby||c.os.some(o=>inR(o.date)&&o.staffId===cu.addby))
    &&(!q||c.name.toLowerCase().includes(q)||(qd.length>=3&&String(c.phone).replace(/\D/g,'').includes(qd))))
    .map(c=>{const po=c.os.filter(o=>inR(o.date));const sk=srcOfKey(adKeyOf(cu.by==='first'?c.lead1:(po.slice(-1)[0]||{})._lead));
      return{...c,pn:po.length,pamt:po.reduce((a,o)=>a+(+o.amount||0),0),staffName:sName[c.staffId]||'',src:sk,srcName:SRC_NAMES[sk],addedBy:[...new Set(po.map(o=>sName[o.staffId]||'(removed staff)'))].join(', ')}});
  const sorts={new:(a,b)=>b.first.localeCompare(a.first),last:(a,b)=>b.last.localeCompare(a.last),sales:(a,b)=>b.amt-a.amt,orders:(a,b)=>b.n-a.n||b.amt-a.amt,name:(a,b)=>a.name.localeCompare(b.name)};
  list.sort(sorts[cu.sort]||sorts.new);
  /* reports */
  const sum={n:list.length,isNew:list.filter(c=>inR(c.first)).length,repeat:list.filter(c=>c.v>1).length,sales:list.reduce((a,c)=>a+c.pamt,0),orders:list.reduce((a,c)=>a+c.pn,0),
    ad:list.filter(c=>c.src==='ad').length,crm:list.filter(c=>c.src==='crm').length,direct:list.filter(c=>c.src==='direct').length};
  /* new vs returning, month by month (last 12 months up to the end date) */
  const months=[];{let d=new Date(t.slice(0,7)+'-01T12:00:00');for(let i=0;i<12;i++){months.unshift(ymOf(d));d.setMonth(d.getMonth()-1)}}
  const monthly=months.map(m=>{let nw=0,ret=0,sales=0,ords=0;C.forEach(c=>{const mo=c.os.filter(o=>o.date.startsWith(m));if(!mo.length)return;ords+=mo.length;sales+=mo.reduce((a,o)=>a+(+o.amount||0),0);if(c.first.startsWith(m))nw++;else ret++});
    return{m,nw,ret,ords,sales,rate:nw+ret?Math.round(ret/(nw+ret)*100):0}}).filter(r=>r.ords||r.m>=months[months.length-3]);
  const dg={};list.forEach(c=>{const k=c.district||'Not written';const r=dg[k]=dg[k]||{k,c:0,o:0,a:0,nw:0};r.c++;r.o+=c.pn;r.a+=c.pamt;if(inR(c.first))r.nw++});
  const districts=Object.values(dg).sort((a,b)=>b.c-a.c||b.a-a.a);
  const top=list.slice().sort((a,b)=>b.amt-a.amt||b.n-a.n).slice(0,15);
  const fp={};list.filter(c=>inR(c.first)).forEach(c=>(c.firstProd.length?c.firstProd:['NOT WRITTEN']).forEach(p=>{fp[p]=(fp[p]||0)+1}));
  const firstProds=Object.entries(fp).sort((a,b)=>b[1]-a[1]);
  const sg={};C.forEach(c=>{c.os.forEach((o,i)=>{if(!inR(o.date))return;const r=sg[o.staffId]=sg[o.staffId]||{id:o.staffId,nw:0,rep:0,a:0};if(o.date===c.first){if(o===c.os[0])r.nw++}else r.rep++;r.a+=(+o.amount||0)})});
  const staffRows=Object.values(sg).map(r=>({...r,name:sName[r.id]||'(removed staff)'})).sort((a,b)=>b.nw-a.nw||b.rep-a.rep);
  /* gone quiet: last order more than N days ago (up to 1 year), biggest buyers first */
  const cut=addDays(todayStr,-cu.quiet),floor=addDays(todayStr,-365);
  const quiet=C.filter(c=>c.last<=cut&&c.last>=floor&&(!cu.district||c.district===cu.district)).sort((a,b)=>b.amt-a.amt||b.n-a.n).map(c=>({...c,staffName:sName[c.staffId]||''}));
  /* which ad / which week of messages brought the orders in these dates (orders of the customers in the list) */
  const pOrders=list.flatMap(c=>c.os.filter(o=>inR(o.date)).map((o,i)=>({o,c,isNew:o.date===c.first})));
  const ag={};pOrders.forEach(({o,isNew})=>{const L=o._lead,k=!L?'~none':L.ad?L.ad:'~noad';
    const r=ag[k]=ag[k]||{k,name:k==='~none'?'Number not in CRM sheet':k==='~noad'?'In CRM, no ad ID (status ad / direct / old lead)':adLabel(k),camp:'',o:0,nw:0,a:0,days:[],first:'',last:''};
    if(k[0]!=='~')r.camp=adCamp(k);
    r.o++;r.a+=(+o.amount||0);if(isNew)r.nw++;if(L){r.days.push(L.days);if(!r.first||L.day<r.first)r.first=L.day;if(!r.last||L.day>r.last)r.last=L.day}});
  const med=a=>{if(!a.length)return null;const b=a.slice().sort((x,y)=>x-y);return b[Math.floor((b.length-1)/2)]};
  const adRows=Object.values(ag).map(r=>({...r,med:med(r.days)})).sort((a,b)=>(a.k[0]==='~')-(b.k[0]==='~')||b.o-a.o||b.a-a.a);
  const wkStart=ds=>{const d=new Date(ds+'T12:00:00');const w=(d.getDay()+6)%7;d.setDate(d.getDate()-w);return ymd(d)};
  const wg={};pOrders.forEach(({o})=>{const L=o._lead;const k=L?wkStart(L.day):'~';const r=wg[k]=wg[k]||{k,o:0,a:0,ads:{}};r.o++;r.a+=(+o.amount||0);if(L&&L.ad)r.ads[L.ad]=(r.ads[L.ad]||0)+1});
  const weekRows=Object.values(wg).sort((a,b)=>b.k.localeCompare(a.k)).map(r=>({...r,topAd:Object.entries(r.ads).sort((a,b)=>b[1]-a[1]).map(([id,n])=>adLabel(id)+' ('+n+')').slice(0,2).join(', ')}));
  const BK=[[0,0,'Same day'],[1,3,'1–3 days'],[4,7,'4–7 days'],[8,14,'8–14 days'],[15,30,'15–30 days'],[31,99999,'More than 30 days']];
  const lagRows=BK.map(([a,b,l])=>{const os=pOrders.filter(x=>x.o._lead&&x.o._lead.days>=a&&x.o._lead.days<=b);return{l,o:os.length,a:os.reduce((t,x)=>t+(+x.o.amount||0),0)}});
  const noLead=pOrders.filter(x=>!x.o._lead).length;
  const byPhone={};C.forEach(c=>{if(c.k.startsWith('p:'))byPhone[c.k.slice(2)]=c});
  const cg={};if(leadCache&&leadCache.leads)Object.entries(leadCache.leads).forEach(([p,rows])=>{const first=rows[0];if(!first||!inR(first[0].slice(0,10)))return;
    const ad=(rows.find(x=>x[1])||[])[1]||'';const k=ad||'~noad';if(cu.ad&&cu.ad!==k)return;if(!campOk(k))return;const r=cg[k]=cg[k]||{k,name:ad?adLabel(ad):'No ad ID (status ad / direct)',leads:0,ord:0,a:0,days:[],st:{}};r.leads++;const sid=first[2]||'';const ss=r.st[sid]=r.st[sid]||{l:0,o:0};ss.l++;
    const c=byPhone[p];if(!c)return;const os=c.os.filter(o=>o.date>=first[0].slice(0,10));if(!os.length)return;r.ord++;ss.o++;r.a+=os.reduce((t,o)=>t+(+o.amount||0),0);
    r.days.push(Math.round((new Date(os[0].date+'T12:00:00')-new Date(first[0].slice(0,10)+'T12:00:00'))/864e5))});
  const convRows=Object.values(cg).map(r=>({...r,pct:r.leads?Math.round(r.ord/r.leads*1000)/10:0,med:med(r.days)})).sort((a,b)=>(a.k[0]==='~')-(b.k[0]==='~')||b.leads-a.leads);
  const adKeys=[...new Set(C.map(c=>adKeyOf(c.lead1)).concat(Object.keys(leadCache&&leadCache.ads||{})))].filter(k=>k[0]!=='~');
  const campOpts=[...new Set(adKeys.map(k=>adCamp(k)).filter(Boolean))].sort().map(c=>[c,c]).concat(adKeys.some(k=>!adCamp(k))?[['~nocamp','Ad with no campaign name']]:[]);
  /* ad list follows the chosen campaign */
  const adOpts=adKeys.filter(k=>campOk(k)).map(k=>[k,adLabel(k)+(adCamp(k)&&!cu.camp?' · '+adCamp(k):'')]).sort((a,b)=>a[1].localeCompare(b[1]));
  /* ad × product, ad × district (orders in these dates) and ad × staff (leads in these dates) */
  const adName=k=>k==='~none'?'Organic (not in CRM)':k==='~noad'?'No ad ID':adLabel(k);
  const mix={};pOrders.forEach(({o})=>{const k=adKeyOf(o._lead);const r=mix[k]=mix[k]||{k,o:0,p:0,af:0,prod:{},dist:{}};r.o++;o.type==='affordable'?r.af++:r.p++;
    linesOf(o).forEach(l=>{const c=prodCode(l)||'NOT WRITTEN';r.prod[c]=(r.prod[c]||0)+(+l.qty||1)});const d=o.district||'Not written';r.dist[d]=(r.dist[d]||0)+1});
  const topOf=(m,n)=>Object.entries(m).sort((a,b)=>b[1]-a[1]).slice(0,n).map(([c,q])=>(CODE_NAMES[c]||c).toLowerCase()+' '+q).join(', ');
  const mixRows=Object.values(mix).sort((a,b)=>(a.k[0]==='~')-(b.k[0]==='~')||b.o-a.o).map(r=>({...r,name:adName(r.k),prods:topOf(r.prod,4),dists:topOf(r.dist,4)}));
  const sName2=Object.fromEntries(staff.map(x=>[x.id,x.name]));
  const staffConv=convRows.flatMap(r=>Object.entries(r.st).map(([sid,v])=>({ad:r.name,k:r.k,staff:sName2[sid]||'Not assigned',l:v.l,o:v.o,pct:v.l?Math.round(v.o/v.l*1000)/10:0}))).filter(x=>x.l).sort((a,b)=>(a.k[0]==='~')-(b.k[0]==='~')||a.ad.localeCompare(b.ad)||b.l-a.l);
  return{f,t,list,sum,monthly,districts,top,firstProds,staffRows,quiet,all:C,adRows,convRows,adOpts,campOpts,mixRows,staffConv,weekRows,lagRows,noLead,pOrders:pOrders.length};
}
function custSheet(c){
  const sName=Object.fromEntries(staff.map(s=>[s.id,s.name])),wa=waLink(c.phone);
  openOv(el('h3',{text:c.name}),
    el('p',{class:'hint',text:[c.phone,c.district].filter(Boolean).join(' · ')}),
    el('div',{class:'row'},c.phone?el('a',{class:'btn',href:'tel:'+String(c.phone).replace(/[^\d+]/g,''),text:'Call'}):null,wa?el('a',{class:'btn',href:wa,target:'_blank',rel:'noopener',text:'WhatsApp'}):null),
    el('div',{class:'stats'},...[[c.n,'Orders'],[rs(c.amt),'Total'],[dm(c.first)+'/'+c.first.slice(2,4),'First order'],[dm(c.last)+'/'+c.last.slice(2,4),'Last order']].map(([v,l])=>el('div',{},el('b',{class:'mono',text:String(v)}),el('span',{text:l})))),
    c.leads&&c.leads.length?el('details',{open:true},el('summary',{text:'Messages in CRM ('+c.leads.length+')'}),el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},el('th',{text:'When'}),el('th',{text:'Ad'}),el('th',{text:'Campaign'}))),
      el('tbody',{},...c.leads.map(([at,ad])=>el('tr',{},el('th',{text:dm(at.slice(0,10))+'/'+at.slice(2,4)+' '+t12(at.slice(11))}),el('td',{text:ad?adLabel(ad):'—'}),el('td',{text:ad&&leadCache.ads&&leadCache.ads[ad]?leadCache.ads[ad].campaign:''}))))))):
      el('p',{class:'hint',text:leadCache?'This number is not in the CRM sheet.':'Loading messages…'}),
    el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...['Date','No.','Product','Type','Amount','Staff','Sent','Came from'].map(h=>el('th',{text:h})))),
      el('tbody',{},...c.os.slice().reverse().map(o=>el('tr',{},el('th',{text:dm(o.date)+'/'+o.date.slice(2,4)}),el('td',{text:o.orderNo||''}),el('td',{text:linesOf(o).map(l=>(l.product||'—')+((+l.qty||1)>1?' ×'+l.qty:'')).join(', ')}),
        el('td',{text:typeTxt(o)}),el('td',{class:'mono',text:+o.amount?rs(+o.amount):'—'}),el('td',{text:sName[o.staffId]||''}),el('td',{text:o.dispatched==='TRUE'?'✓':''}),el('td',{text:o._lead?(o._lead.ad?adLabel(o._lead.ad)+' · ':'')+o._lead.days+'d after message':''})))))),
    el('div',{class:'row'},el('button',{class:'btn',type:'button',text:'Close',onclick:closeOv})));
}
function viewCustomers(){
  if(!allOrdersCache){call('allOrders',{adminPin}).then(j=>{allOrdersCache=j.orders||[];renderAdmin()}).catch(e=>toast('Could not load: '+e.message));return[el('div',{class:'empty',text:'Loading customers…'})]}
  if(!leadCache&&!leadLoading){leadLoading=true;call('leadMatch',{adminPin}).then(j=>{leadCache=j}).catch(e=>{leadCache={leads:{},ads:{},err:e.message}}).finally(()=>{leadLoading=false;renderAdmin()})}
  const R=custData(), set=(k,v)=>{cu[k]=v;if(k==='camp')cu.ad='';cu.show=100;renderAdmin()};
  const spKey=R.f+'_'+R.t, owner=!mgrAccess;
  if(owner&&!adSpendCache[spKey]&&adSpendLoading!==spKey){adSpendLoading=spKey;call('adSpendByAd',{adminPin,from:R.f,to:R.t}).then(j=>{adSpendCache[spKey]=j.ads||{}}).catch(e=>{adSpendCache[spKey]={__err:e.message}}).finally(()=>{adSpendLoading='';renderAdmin()})}
  const presets=[['today','Today'],['yesterday','Yesterday'],['week','Last 7 days'],['month','This month'],['lastmonth','Last month'],['year','This year'],['all','All time'],['custom','Pick dates']];
  const sel=(id,label,key,opts,all)=>el('label',{class:'f',for:id},label,el('select',{id,onchange:e=>{if(key==='preset'&&e.target.value==='custom'&&!cu.from){cu.from=R.f;cu.to=R.t}set(key,e.target.value)}},
    ...(all?[el('option',{value:'',text:all})]:[]),...opts.map(([v,t])=>el('option',{value:v,text:t,selected:String(cu[key])===String(v)}))));
  const dists=[...new Set(R.all.map(c=>c.district).filter(Boolean))].sort();
  const stIds=[...new Set(R.all.map(c=>c.staffId).filter(Boolean))];
  const stOpts=staff.filter(s=>stIds.includes(s.id)).sort(byOrder).map(s=>[s.id,s.name]);
  const active=cu.q||cu.district||cu.staff||cu.addby||cu.src||cu.kind||cu.ad||cu.camp||cu.ptype;
  const head=el('div',{class:'panel'},
    el('div',{class:'toolbar'},el('h3',{text:'Customers · '+rpLabel(R.f,R.t)}),el('div',{class:'row'},
      el('button',{class:'btn',type:'button',text:'Reload',onclick:()=>{allOrdersCache=null;leadCache=null;renderAdmin()}}),
      el('button',{class:'btn primary',type:'button',text:'Download Excel',onclick:()=>custXlsx(R)}))),
    el('div',{class:'form2'},
      sel('cu-p','Came',  'preset',presets),
      sel('cu-by','Date means','by',[['first','First order (new customers)'],['any','Any order in these dates']]),
      cu.preset==='custom'?el('label',{class:'f',for:'cu-f'},'From',el('input',{id:'cu-f',type:'date',value:cu.from,max:todayStr,onchange:e=>set('from',e.target.value)})):null,
      cu.preset==='custom'?el('label',{class:'f',for:'cu-t'},'To',el('input',{id:'cu-t',type:'date',value:cu.to,max:todayStr,onchange:e=>set('to',e.target.value)})):null,
      el('label',{class:'f',for:'cu-q'},'Search name / phone',el('input',{id:'cu-q',type:'search',value:cu.q,placeholder:'Name or number',onchange:e=>set('q',e.target.value)})),
      sel('cu-d','District','district',dists.map(v=>[v,v]),'All'),
      sel('cu-src','Came from','src',[['ad','📢 Meta ad'],['crm','💬 CRM, no ad (status / direct to bot / old lead)'],['direct','🌱 Organic (Instagram / staff number / old customer)']],'All sources'),
      sel('cu-s','Customer of (staff who took the first order)','staff',stOpts,'All'),
      sel('cu-ab','Order added by (in these dates)','addby',stOpts,'All'),
      sel('cu-c','Campaign','camp',R.campOpts,'All campaigns'),
      sel('cu-a','Ad','ad',[...R.adOpts].concat(cu.camp?[]:[['~noad','In CRM, no ad ID'],['~none','Organic (not in CRM)']]),'All ads'),
      sel('cu-k','Customer','kind',[['new','Not repeat'],['repeat','Repeat (came back another day)']],'All'),
      sel('cu-pt','Bought','ptype',[['anyP','Premium (any)'],['anyA','Affordable (any)'],['premium','Premium only'],['affordable','Affordable only'],['both','Both Premium + Affordable']],'All'),
      sel('cu-o','Sort','sort',[['new','Newest customer first'],['last','Last order first'],['sales','Most spent'],['orders','Most orders'],['name','Name A–Z']])),
    active?el('div',{class:'row'},el('button',{class:'btn',type:'button',text:'Clear filters',onclick:()=>{Object.assign(cu,{q:'',district:'',staff:'',addby:'',src:'',kind:'',ad:'',camp:'',ptype:''});renderAdmin()}})):null);
  const stat=(v,l)=>el('div',{},el('b',{class:'mono',text:String(v)}),el('span',{text:l}));
  const S=R.sum;
  const summary=el('div',{class:'panel'},el('div',{class:'stats'},stat(S.n,'Customers'),stat(S.isNew,'New'),stat(S.repeat,'Repeat (came back)'),stat(S.orders,'Orders in dates'),stat(rs(S.sales),'Sales in dates'),stat(S.n?rs(S.sales/S.n):'—','Per customer'),stat(leadCache?S.ad:'…','📢 From Meta ads'),stat(leadCache?S.crm:'…','💬 CRM, no ad'),stat(leadCache?S.direct:'…','🌱 Organic')),
    el('p',{class:'hint',text:'One row per customer, matched by phone number. "New" = first ever order falls in these dates. "Repeat" = ordered again on another day — several orders on the same day (A / B, Premium + Affordable) count as one purchase.'}));
  const tbl=(cols,rows)=>el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...cols.map(c=>el('th',{text:c})))),
    el('tbody',{},...rows.map(r=>el('tr',{},...r.map((c,i)=>i?el('td',{class:typeof c==='number'?'mono':'',text:String(c)}):el('th',{text:String(c)})))))));
  const shown=R.list.slice(0,cu.show);
  const listP=el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:'Customer list ('+R.list.length+')'}),R.list.length?el('div',{class:'row'},
      el('button',{class:'btn',type:'button',text:'📊 Excel',title:'This list (with your filters) as an Excel sheet',onclick:()=>custListXlsx(R)}),
      el('button',{class:'btn',type:'button',text:'📄 PDF',title:'This list (with your filters) as a PDF',onclick:()=>custListPdf(R)})):null),
    R.list.length?scrollBox(el('table',{},el('thead',{},el('tr',{},...['Customer','Phone','District','First message','First order','Days','Came from','Ad','Campaign','Last order','Orders','Total spent','Customer of','Added by'].map(h=>el('th',{text:h})))),
      el('tbody',{},...shown.map(c=>el('tr',{class:leadCache&&!c.lead1&&String(c.phone||'').replace(/\D/g,'').length>=7?'miss':'',style:'cursor:pointer',onclick:()=>custSheet(c)},el('th',{text:c.name+(c.v>1?' ⟳':'')}),el('td',{class:'mono',text:c.phone||''}),el('td',{text:c.district||''}),
        fmCell(c),el('td',{text:dm(c.first)+'/'+c.first.slice(2,4)}),el('td',{class:'mono',text:c.lead1?String(c.lead1.days):''}),el('td',{text:leadCache?c.srcName:'…'}),el('td',{text:c.lead1&&c.lead1.ad?adLabel(c.lead1.ad):''}),el('td',{text:c.lead1&&c.lead1.ad?adCamp(c.lead1.ad):''}),el('td',{text:dm(c.last)+'/'+c.last.slice(2,4)}),el('td',{class:'mono',text:String(c.n)}),el('td',{class:'mono',text:c.amt?rs(c.amt):'—'}),el('td',{text:c.staffName}),el('td',{text:c.addedBy})))))):
      el('div',{class:'empty',text:'No customers for these dates and filters.'}),
    R.list.length>cu.show?el('button',{class:'btn',type:'button',text:'Show more ('+(R.list.length-cu.show)+' left)',onclick:()=>{cu.show+=200;renderAdmin()}}):null,
    R.list.length?el('p',{class:'hint',text:'Tap a customer to see all their orders and messages, call or WhatsApp. ⟳ = repeat customer. First message / Ad / Campaign = the CRM lead (by phone) that led to their first order; Days = days from that message to the order. Came from: Meta ad = the number came in through a click-to-WhatsApp ad; CRM, no ad = in the CRM but without an ad ID; Organic = the order phone is not in the CRM sheet (Instagram or other customers handled on a staff number, old customers, or a different delivery number). Customer of = staff who took the first order; Added by = staff who entered orders in these dates.'}):null);
  const monthP=el('div',{class:'panel'},el('h3',{text:'New vs repeat customers · by month'}),
    tbl(['Month','New','Came back','Repeat %','Orders','Sales'],R.monthly.slice().reverse().map(r=>[MON[+r.m.slice(5)-1]+' '+r.m.slice(0,4),r.nw,r.ret,r.rate+'%',r.ords,rs(r.sales)])),
    el('p',{class:'hint',text:'"Came back" = ordered that month but their first order was in an earlier month. Not affected by the filters above.'}));
  const distP=el('div',{class:'panel'},el('h3',{text:'Districts'}),R.districts.length?tbl(['District','Customers','New','Orders in dates','Sales in dates'],R.districts.slice(0,25).map(r=>[r.k,r.c,r.nw,r.o,rs(r.a)])):el('div',{class:'empty',text:'No customers.'}));
  const topP=el('div',{class:'panel'},el('h3',{text:'Top customers (all-time spend)'}),R.top.length?tbl(['Customer','Phone','District','Orders','Total spent','Last order'],R.top.map(c=>[c.name,c.phone||'',c.district||'',c.n,rs(c.amt),dm(c.last)+'/'+c.last.slice(2,4)])):el('div',{class:'empty',text:'No customers.'}));
  const fpP=el('div',{class:'panel'},el('h3',{text:'What new customers buy first'}),R.firstProds.length?tbl(['Product','New customers'],R.firstProds.map(([p,n])=>[CODE_NAMES[p]||p,n])):el('div',{class:'empty',text:'No new customers in these dates.'}));
  const stP=el('div',{class:'panel'},el('h3',{text:'Staff · new and repeat customers'}),R.staffRows.length?tbl(['Staff','New customers','Repeat orders','Sales'],R.staffRows.map(r=>[r.name,r.nw,r.rep,rs(r.a)])):el('div',{class:'empty',text:'No orders in these dates.'}),
    el('p',{class:'hint',text:'New customers = their first ever order was taken by this person in these dates. Repeat orders = orders from customers who had ordered before.'}));
  const qShown=R.quiet.slice(0,50);
  const quietP=el('div',{class:'panel'},el('div',{class:'toolbar'},el('h3',{text:'Gone quiet — follow up ('+R.quiet.length+')'}),
      el('select',{id:'cu-qt','aria-label':'No order for',onchange:e=>{cu.quiet=+e.target.value;renderAdmin()}},...[[30,'No order 30+ days'],[60,'No order 60+ days'],[90,'No order 90+ days'],[180,'No order 180+ days']].map(([v,t])=>el('option',{value:v,text:t,selected:cu.quiet===v})))),
    R.quiet.length?el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...['Customer','Phone','District','Last order','Orders','Total spent','Staff'].map(h=>el('th',{text:h})))),
      el('tbody',{},...qShown.map(c=>el('tr',{style:'cursor:pointer',onclick:()=>custSheet(c)},el('th',{text:c.name}),el('td',{class:'mono',text:c.phone||''}),el('td',{text:c.district||''}),el('td',{text:dm(c.last)+'/'+c.last.slice(2,4)}),el('td',{class:'mono',text:String(c.n)}),el('td',{class:'mono',text:c.amt?rs(c.amt):'—'}),el('td',{text:c.staffName})))))):
      el('div',{class:'empty',text:'Nobody in this list.'}),
    el('p',{class:'hint',text:'Customers whose last order was within the past year but not in the chosen days — biggest buyers first'+(R.quiet.length>50?'; the first 50 are shown, Excel has all':'')+'. Good list for WhatsApp offers and calls.'}));
  const leadNote=!leadCache?el('p',{class:'hint',text:'Matching phone numbers with the Leadvyne CRM sheet…'}):leadCache.err?el('p',{class:'hint',style:'color:var(--accent)',text:/unknown action/i.test(leadCache.err)?'Message dates and ads will show once the new Code.gs is put in Apps Script and deployed.':'Could not read the CRM sheet: '+leadCache.err}):
    el('p',{class:'hint',text:'From the Leadvyne CRM sheet'+(leadCache.synced?' (lead sync '+leadCache.synced+')':'')+'. Ad ID comes only for click-to-WhatsApp ads, and only from when the CRM started filling it.'+(leadCache.note?' Ad names: '+leadCache.note:'')});
  const adP=el('div',{class:'panel'},el('h3',{text:'Which ad brought these orders'}),leadNote,
    R.adRows.length?tbl(['Ad','Campaign','Orders','New customers','Sales','Messages from','Usual days to order'],R.adRows.map(r=>[r.name,r.camp,r.o,r.nw,rs(r.a),r.first?dm(r.first)+' – '+dm(r.last):'',r.med==null?'':r.med+' days'])):el('div',{class:'empty',text:'No orders in these dates.'}),
    el('p',{class:'hint',text:'Orders in these dates, each joined to the message that started it. "Messages from" = when those customers first wrote. Usual days = the middle value, so one slow customer does not skew it.'}));
  const convP=el('div',{class:'panel'},el('h3',{text:'Leads → orders, by ad'}),R.convRows.length?tbl(['Ad','Leads','Ordered','Conversion','Sales','Usual days to order'],R.convRows.map(r=>[r.name,r.leads,r.ord,r.pct+'%',rs(r.a),r.med==null?'':r.med+' days'])):el('div',{class:'empty',text:leadCache?'No new leads in these dates.':'Loading…'}),
    el('p',{class:'hint',text:'People who first messaged in these dates (from the CRM sheet), grouped by the ad they came from, and how many of them have ordered so far. Recent dates look low because many have not ordered yet.'}));
  let spendP=null;
  if(owner){const SP=adSpendCache[spKey];
    if(!SP)spendP=el('div',{class:'panel'},el('h3',{text:'Ad spend & cost per order'}),el('p',{class:'hint',text:'Loading spend from Meta…'}));
    else if(SP.__err)spendP=el('div',{class:'panel'},el('h3',{text:'Ad spend & cost per order'}),el('p',{class:'hint',style:'color:var(--accent)',text:/unknown action/i.test(SP.__err)?'Needs the new Code.gs deployed.':'Could not read spend: '+SP.__err}));
    else{const ids=[...new Set(Object.keys(SP).concat(R.adRows.map(r=>r.k)).concat(R.convRows.map(r=>r.k)))].filter(k=>k[0]!=='~'&&(!cu.ad||cu.ad===k)&&campOk(k));
      const rows=ids.map(k=>{const sp=SP[k]||{},o=R.adRows.find(r=>r.k===k)||{},c=R.convRows.find(r=>r.k===k)||{};const spend=sp.spend||0,leads=c.leads||0,ord=o.o||0,sales=o.a||0;
        return{name:sp.name||adLabel(k),camp:sp.campaign||(leadCache&&leadCache.ads&&leadCache.ads[k]||{}).campaign||'',spend,leads,ord,sales,cpl:leads?spend/leads:null,cpo:ord?spend/ord:null,roas:spend?sales/spend:null}}).filter(r=>r.spend||r.ord||r.leads).sort((a,b)=>b.spend-a.spend||b.ord-a.ord);
      const T=rows.reduce((t,r)=>({spend:t.spend+r.spend,leads:t.leads+r.leads,ord:t.ord+r.ord,sales:t.sales+r.sales}),{spend:0,leads:0,ord:0,sales:0});
      const f2=v=>v==null?'—':rs(v),rx=v=>v==null?'—':(Math.round(v*10)/10)+'x';
      spendP=el('div',{class:'panel'},el('h3',{text:'Ad spend & cost per order (admin only)'}),rows.length?el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...['Ad','Campaign','Spend','Leads','Cost / lead','Orders','Cost / order','Sales','ROAS'].map(h=>el('th',{text:h})))),
        el('tbody',{},...rows.map(r=>el('tr',{},el('th',{text:r.name}),el('td',{text:r.camp}),el('td',{class:'mono',text:rs(r.spend)}),el('td',{class:'mono',text:String(r.leads)}),el('td',{class:'mono',text:f2(r.cpl)}),el('td',{class:'mono',text:String(r.ord)}),el('td',{class:'mono',text:f2(r.cpo)}),el('td',{class:'mono',text:rs(r.sales)}),el('td',{class:'mono',text:rx(r.roas)})))),
        el('tfoot',{},el('tr',{},el('th',{text:'Total'}),el('td',{text:''}),el('td',{class:'mono',text:rs(T.spend)}),el('td',{class:'mono',text:String(T.leads)}),el('td',{class:'mono',text:f2(T.leads?T.spend/T.leads:null)}),el('td',{class:'mono',text:String(T.ord)}),el('td',{class:'mono',text:f2(T.ord?T.spend/T.ord:null)}),el('td',{class:'mono',text:rs(T.sales)}),el('td',{class:'mono',text:rx(T.spend?T.sales/T.spend:null)}))))):el('div',{class:'empty',text:'No ad spend or ad orders in these dates.'}),
        el('p',{class:'hint',text:'Spend = Meta spend on each ad in these dates. Leads = people who first messaged from that ad in these dates. Orders and sales = orders placed in these dates whose message came from that ad (some messaged before these dates). Orders without an ad ID are not counted here, so real cost per order is lower.'}));
      R.spendRows=rows}}
  const mixP=el('div',{class:'panel'},el('h3',{text:'Ad × product & district'}),R.mixRows.length?tbl(['Ad','Orders','Premium','Affordable','Top products','Top districts'],R.mixRows.map(r=>[r.name,r.o,r.p,r.af,r.prods,r.dists])):el('div',{class:'empty',text:'No orders in these dates.'}));
  const scP=el('div',{class:'panel'},el('h3',{text:'Ad × staff · leads to orders'}),R.staffConv.length?tbl(['Ad','Staff','Leads','Ordered','Conversion'],R.staffConv.map(r=>[r.ad,r.staff,r.l,r.o,r.pct+'%'])):el('div',{class:'empty',text:leadCache?'No new leads in these dates.':'Loading…'}),
    el('p',{class:'hint',text:'Leads assigned to each person in Leadvyne (first message in these dates), and how many have ordered so far.'}));
  const wkP=el('div',{class:'panel'},el('h3',{text:'Week the customer messaged'}),R.weekRows.length?tbl(['Week (Mon–Sun)','Orders','Sales','Ads (orders)'],R.weekRows.map(r=>[r.k==='~'?'Organic (not in CRM)':dm(r.k)+'/'+r.k.slice(2,4)+' – '+dm(addDays(r.k,6)),r.o,rs(r.a),r.topAd])):el('div',{class:'empty',text:'No orders in these dates.'}),
    el('p',{class:'hint',text:'The orders placed in these dates, grouped by the week their message came in — so you can see which week\'s ads are paying off now.'}));
  const lagP=el('div',{class:'panel'},el('h3',{text:'Days from message to order'}),tbl(['Time taken','Orders','Sales'],R.lagRows.map(r=>[r.l,r.o,rs(r.a)]).concat(R.noLead?[['Organic (not in CRM)',R.noLead,'']]:[])));
  return[head,summary,listP,el('h2',{class:'sect',text:'Ads & messages'}),spendP,adP,convP,mixP,scP,wkP,lagP,el('h2',{class:'sect',text:'Customer reports'}),monthP,distP,topP,fpP,stP,quietP];
}
/* First message date for customers who are not in the CRM sheet: staff check the WhatsApp chat and type the date.
   (CRM dates can't be changed here.) */
function fmDateSheet(name,phone,cur,maxD,save){
  const inp=el('input',{id:'fm-d',type:'date',value:cur||'',max:maxD||ymd(new Date()),style:'font-size:17px'});
  const wa=waLink(phone);
  const go=async v=>{if(v&&maxD&&v>maxD){toast('First message must be on or before the first order ('+dm(maxD)+').');return}
    try{await save(v);closeOv();toast(v?'First message date saved':'Date removed')}catch(e){toast(/Unknown action/i.test(e.message)?'Update the sheet script (Code.gs) first.':e.message)}};
  openOv(el('h3',{text:'First message · '+name}),
    el('p',{class:'hint',text:'Open the WhatsApp chat, scroll to the very first message from this customer and pick that date.'}),
    wa?el('a',{class:'btn',href:wa,target:'_blank',rel:'noopener',text:'💬 Open WhatsApp chat'}):null,
    el('label',{class:'f',for:'fm-d'},'First message date',inp),
    el('div',{class:'row'},el('button',{class:'btn primary',type:'button',text:'Save',onclick:()=>{if(!inp.value){toast('Pick the date.');return}go(inp.value)}}),
      cur?el('button',{class:'btn',type:'button',text:'Remove',onclick:()=>go('')}):null,el('button',{class:'btn',type:'button',text:'Cancel',onclick:closeOv})))}
function fmCell(c){
  if(!leadCache)return el('td',{text:'…'});
  const L=c.lead1,p=String(c.phone||'').replace(/\D/g,'').slice(-10);
  const save=async v=>{await call('saveFirstMsg',{adminPin,phone:c.phone,date:v});if(leadCache.leads){if(v)leadCache.leads[p]=[[v+' 00:00','','','manual']];else delete leadCache.leads[p]}renderAdmin()};
  const open=e=>{e.stopPropagation();fmDateSheet(c.name,c.phone,L&&L.manual?L.day:'',c.first,save)};
  if(L&&!L.manual)return el('td',{text:dm(L.day)+'/'+L.day.slice(2,4)});
  if(L)return el('td',{style:'white-space:nowrap'},el('span',{title:'Typed by staff after checking WhatsApp',text:dm(L.day)+'/'+L.day.slice(2,4)+' ✎'}),' ',el('button',{class:'btn',type:'button',style:'padding:2px 8px;font-size:12px',text:'Edit',onclick:open}));
  if(!p)return el('td',{text:'—'});
  return el('td',{style:'white-space:nowrap'},el('a',{class:'btn',href:waLink(c.phone),target:'_blank',rel:'noopener',style:'padding:3px 8px;font-size:12px',title:'Open the WhatsApp chat',text:'💬',onclick:e=>e.stopPropagation()}),' ',
    el('button',{class:'btn',type:'button',style:'padding:3px 8px;font-size:12px',text:'+ Date',onclick:open}))}
/* Customer list only (same filters and order as on screen) — Excel or PDF */
const custRow=c=>[c.name+(c.v>1?' (repeat)':''),c.phone||'',c.district||'',c.lead1?dm(c.lead1.day)+'/'+c.lead1.day.slice(2,4):'',dm(c.first)+'/'+c.first.slice(2,4),c.lead1?c.lead1.days:'',c.srcName||'',c.lead1&&c.lead1.ad?adLabel(c.lead1.ad):'',c.lead1&&c.lead1.ad?adCamp(c.lead1.ad):'',dm(c.last)+'/'+c.last.slice(2,4),c.n,c.amt||0,c.staffName||'',c.addedBy||''];
const CUST_COLS=['Customer','Phone','District','First message','First order','Days','Came from','Ad','Campaign','Last order','Orders','Total spent','Customer of','Added by'];
/* the filters used, printed on top of the Excel / PDF so the file says what it holds */
function custFilterTxt(){const sn=id=>(staff.find(s=>s.id===id)||{}).name||id;const p=[];
  if(cu.src)p.push('Came from: '+SRC_NAMES[cu.src]);if(cu.staff)p.push('Customer of: '+sn(cu.staff));if(cu.addby)p.push('Added by: '+sn(cu.addby));
  if(cu.camp)p.push('Campaign: '+(cu.camp==='~nocamp'?'no campaign':cu.camp));if(cu.ad)p.push('Ad: '+(cu.ad==='~none'?'not in CRM':cu.ad==='~noad'?'no ad ID':adLabel(cu.ad)));
  if(cu.district)p.push('District: '+cu.district);if(cu.kind)p.push(cu.kind==='repeat'?'Repeat only':'Not repeat');if(cu.ptype)p.push('Bought: '+cu.ptype);if(cu.q)p.push('Search: '+cu.q);
  p.push(cu.by==='first'?'Date = first order':'Date = any order');return p.join('  |  ')}
function custListXlsx(R){
  if(typeof XLSX==='undefined'){toast('Excel tool did not load. Check the internet and reload.');return}
  const aoa=[['COUPLO CUSTOMERS  |  '+rpLabel(R.f,R.t)+'  |  '+R.list.length+' customers'],[custFilterTxt()],[],CUST_COLS.map(c=>c.toUpperCase())].concat(R.list.map(custRow));
  const wb=XLSX.utils.book_new(),ws=XLSX.utils.aoa_to_sheet(aoa);ws['!cols']=[24,13,16,12,12,6,22,30,34,12,7,11,14,18].map(w=>({wch:w}));
  XLSX.utils.book_append_sheet(wb,ws,'CUSTOMERS');
  saveFile('COUPLO_CUSTOMERS_'+R.f+(R.f===R.t?'':'_to_'+R.t)+'.xlsx',XLSX.write(wb,{bookType:'xlsx',type:'array'}),XLSXT)}
function custListPdf(R){
  const J=window.jspdf&&window.jspdf.jsPDF;if(!J){toast('PDF tool did not load. Check the internet and reload.');return}
  const doc=new J({unit:'pt',format:'a4',orientation:'landscape'});const W=doc.internal.pageSize.getWidth(),H=doc.internal.pageSize.getHeight(),M=24,TW=W-2*M;let y=0,pg=0;
  const ws=[.10,.07,.07,.055,.055,.03,.07,.145,.135,.055,.035,.06,.06,.06];const xs=[];let x=M;ws.forEach(w=>{xs.push(x);x+=w*TW});
  const header=()=>{pg++;doc.setFillColor(81,31,82);doc.rect(0,0,W,50,'F');doc.setTextColor(255);doc.setFont('helvetica','bold');doc.setFontSize(14);doc.text('COUPLO DESIGN STUDIO',M,24);
    doc.setFont('helvetica','normal');doc.setFontSize(9);doc.text('Customer list  |  '+rpLabel(R.f,R.t)+'  |  '+R.list.length+' customers',M,39);doc.setFontSize(7);doc.text(pdfTxt(custFilterTxt()).slice(0,170),W-M,24,{align:'right'});doc.setFontSize(9);doc.text('Page '+pg,W-M,39,{align:'right'});doc.setTextColor(30);y=66};
  const row=(cells,bold,fill)=>{doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(7.5);
    const lines=cells.map((c,i)=>doc.splitTextToSize(pdfTxt(c),ws[i]*TW-6));const h=Math.max(1,...lines.map(l=>l.length))*9+6;
    if(y+h>H-24){doc.addPage();header();if(!bold)row(CUST_COLS,true,[243,235,243]);doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(7.5)}
    if(fill){doc.setFillColor(...fill);doc.rect(M,y,TW,h,'F')}
    lines.forEach((l,i)=>doc.text(l,xs[i]+3,y+10));doc.setDrawColor(222);doc.line(M,y+h,M+TW,y+h);y+=h};
  header();row(CUST_COLS,true,[243,235,243]);
  R.list.forEach(c=>{const r=custRow(c);r[11]=r[11]?rsPlain(r[11]):'-';row(r,false)});
  const tot=R.list.reduce((a,c)=>a+(+c.amt||0),0),ords=R.list.reduce((a,c)=>a+(+c.n||0),0);
  row(['Total ('+R.list.length+')','','','','','','','','',ords,rsPlain(tot),''],true,[248,244,248]);
  saveFile('COUPLO_CUSTOMERS_'+R.f+(R.f===R.t?'':'_to_'+R.t)+'.pdf',doc.output('arraybuffer'),'application/pdf')}
function custXlsx(R){
  if(typeof XLSX==='undefined'){toast('Excel tool did not load. Check the internet and reload.');return}
  const wb=XLSX.utils.book_new(),add=(name,rows)=>{const ws=XLSX.utils.aoa_to_sheet(rows);ws['!cols']=(rows[1]||rows[0]).map((_,i)=>({wch:i?14:24}));XLSX.utils.book_append_sheet(wb,ws,name)};
  add('CUSTOMERS',[['CUSTOMER','PHONE','DISTRICT','FIRST MESSAGE','DAYS TO ORDER','AD','CAMPAIGN','FIRST ORDER','LAST ORDER','ORDERS (ALL TIME)','TOTAL SPENT','ORDERS IN DATES','SALES IN DATES','REPEAT','STAFF (FIRST ORDER)','FIRST PRODUCT'],
    ...R.list.map(c=>[c.name,c.phone||'',c.district||'',c.lead1?c.lead1.at:'',c.lead1?c.lead1.days:'',c.lead1&&c.lead1.ad?adLabel(c.lead1.ad):'',c.lead1&&c.lead1.ad?adCamp(c.lead1.ad):'',c.first,c.last,c.n,c.amt,c.pn,c.pamt,c.v>1?'YES':'NO',c.staffName,c.firstProd.join(', ')])]);
  add('ADS',[['AD','CAMPAIGN','AD ID','ORDERS','NEW CUSTOMERS','SALES','MESSAGES FROM','MESSAGES TO','USUAL DAYS TO ORDER'],...R.adRows.map(r=>[r.name,r.camp,r.k[0]==='~'?'':r.k,r.o,r.nw,r.a,r.first,r.last,r.med==null?'':r.med])]);
  add('LEADS TO ORDERS',[['AD','LEADS','ORDERED','CONVERSION %','SALES','USUAL DAYS TO ORDER'],...R.convRows.map(r=>[r.name,r.leads,r.ord,r.pct,r.a,r.med==null?'':r.med])]);
  if(R.spendRows)add('AD SPEND',[['AD','CAMPAIGN','SPEND','LEADS','COST PER LEAD','ORDERS','COST PER ORDER','SALES','ROAS'],...R.spendRows.map(r=>[r.name,r.camp,Math.round(r.spend),r.leads,r.cpl==null?'':Math.round(r.cpl),r.ord,r.cpo==null?'':Math.round(r.cpo),r.sales,r.roas==null?'':Math.round(r.roas*10)/10])]);
  add('AD X PRODUCT',[['AD','ORDERS','PREMIUM','AFFORDABLE','TOP PRODUCTS','TOP DISTRICTS'],...R.mixRows.map(r=>[r.name,r.o,r.p,r.af,r.prods,r.dists])]);
  add('AD X STAFF',[['AD','STAFF','LEADS','ORDERED','CONVERSION %'],...R.staffConv.map(r=>[r.ad,r.staff,r.l,r.o,r.pct])]);
  add('MESSAGE WEEK',[['WEEK STARTING','ORDERS','SALES','ADS'],...R.weekRows.map(r=>[r.k==='~'?'NOT IN CRM':r.k,r.o,r.a,r.topAd])]);
  add('DAYS TO ORDER',[['TIME TAKEN','ORDERS','SALES'],...R.lagRows.map(r=>[r.l,r.o,r.a])]);
  add('NEW VS REPEAT',[['MONTH','NEW','CAME BACK','REPEAT %','ORDERS','SALES'],...R.monthly.map(r=>[r.m,r.nw,r.ret,r.rate,r.ords,r.sales])]);
  add('DISTRICTS',[['DISTRICT','CUSTOMERS','NEW','ORDERS IN DATES','SALES IN DATES'],...R.districts.map(r=>[r.k,r.c,r.nw,r.o,r.a])]);
  add('TOP CUSTOMERS',[['CUSTOMER','PHONE','DISTRICT','ORDERS','TOTAL SPENT','LAST ORDER'],...R.top.map(c=>[c.name,c.phone||'',c.district||'',c.n,c.amt,c.last])]);
  add('FIRST PRODUCT',[['PRODUCT','NEW CUSTOMERS'],...R.firstProds.map(([p,n])=>[CODE_NAMES[p]||p,n])]);
  add('STAFF',[['STAFF','NEW CUSTOMERS','REPEAT ORDERS','SALES'],...R.staffRows.map(r=>[r.name,r.nw,r.rep,r.a])]);
  add('FOLLOW UP',[['CUSTOMER','PHONE','DISTRICT','LAST ORDER','ORDERS','TOTAL SPENT','STAFF'],...R.quiet.map(c=>[c.name,c.phone||'',c.district||'',c.last,c.n,c.amt,c.staffName])]);
  saveFile('COUPLO_CUSTOMERS_'+R.f+(R.f===R.t?'':'_to_'+R.t)+'.xlsx',XLSX.write(wb,{bookType:'xlsx',type:'array'}),XLSXT);
}

function boot(){
  applyTheme(LS.get('theme'));
  if(!API){show('home');$('#home').replaceChildren(el('div',{class:'empty',text:'Not connected to the Google Sheet yet.'}));askServer();return}
  if(/[?&]shared=1/.test(location.search)){window.__shared=1;history.replaceState(null,'',location.pathname+(me?'':'#admin'));if(me)setTimeout(()=>toast('Statement received · open 💰 Money (needs Money access)'),800)}
  const h=location.hash;
  if(h==='#admin'){history.replaceState(null,'',location.pathname);goHome('admin');setTimeout(()=>{const p=$('#lg-pin');if(p)p.focus()},50);return}
  if(h==='#me'||h==='#orders')history.replaceState(null,'',location.pathname);
  if(me){ordersBoot();return}
  if(LS.get('couplo_mode')==='kiosk'){openKiosk();return}
  goHome();
}
window.addEventListener('hashchange',()=>{if(location.hash==='#admin'){history.replaceState(null,'',location.pathname);goHome('admin')}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&view==='kiosk'&&API)loadKiosk()});
/* test copy: no service worker */
/* ---- AI Assistant (Nov 2026): ask questions about the app's data. Server: aiAsk in Code.gs (Google Gemini). ----
   The chat stays while you move between tabs; it clears on log out. Read only — it never changes data. */
function aiFmt(t){/* tiny safe markdown: **bold**, - lists, line breaks */
  const box=el('div',{class:'aitext'});
  String(t||'').split('\n').forEach(line=>{
    const li=/^\s*[-*•]\s+/.test(line), num=/^\s*\d+[.)]\s+/.test(line);
    const row=el('div',{style:(li||num)?'padding-left:14px;text-indent:-10px;margin:2px 0':'margin:2px 0;min-height:6px'});
    const txt=li?'• '+line.replace(/^\s*[-*•]\s+/,''):line;
    txt.split(/(\*\*[^*]+\*\*)/).forEach(seg=>{if(/^\*\*[^*]+\*\*$/.test(seg))row.append(el('b',{text:seg.slice(2,-2)}));else if(seg)row.append(document.createTextNode(seg.replace(/^#+\s*/,'')))});
    box.append(row)});
  return box}
function viewAi(){
  const log=el('div',{style:'display:flex;flex-direction:column;gap:10px;margin:10px 0'});
  const bubble=(m)=>el('div',{style:'max-width:92%;padding:10px 12px;border-radius:14px;line-height:1.45;white-space:normal;word-break:break-word;'+(m.role==='user'?'align-self:flex-end;background:#511F52;color:#fff':'align-self:flex-start;background:var(--card,#f4eef6);border:1px solid rgba(81,31,82,.18)')+(m.err?';border-color:#b3261e;color:#b3261e':'')},m.role==='user'?m.text:aiFmt(m.text));
  const draw=()=>{log.replaceChildren(...aiChat.map(bubble));if(aiBusy)log.append(el('div',{class:'meta',style:'align-self:flex-start',text:'Thinking…'}));setTimeout(()=>{const last=log.lastElementChild;if(last)last.scrollIntoView({block:'nearest'})},0)};
  const ta=el('textarea',{rows:'2',placeholder:'Ask anything about orders, staff, attendance… (Malayalam / English)',style:'width:100%;box-sizing:border-box;font:inherit;font-size:16px;padding:10px;border-radius:10px;border:1px solid #bbb;resize:vertical'});
  const sendB=el('button',{class:'btn primary',type:'button',text:'Ask'});
  const ask=async(q)=>{q=String(q||ta.value).trim();if(!q||aiBusy)return;ta.value='';
    const history=aiChat.filter(m=>!m.err).slice(-8).map(m=>({role:m.role,text:m.text}));
    aiChat.push({role:'user',text:q});aiBusy=true;sendB.disabled=true;draw();
    try{const r=await call('aiAsk',{adminPin,question:q,history});aiChat.push({role:'model',text:r.answer})}
    catch(e){aiChat.push({role:'model',text:/Unknown action|No access for/i.test(e.message)&&!mgrAccess?'Update the sheet script (Code.gs) first.':e.message,err:true})}
    aiBusy=false;sendB.disabled=false;draw()};
  sendB.onclick=()=>ask();
  ta.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&window.innerWidth>700){e.preventDefault();ask()}});
  const ideas=['How many orders today, by staff?','Top 5 products this month','Which district gave the most orders this month?','Who came late this week?','Orders not dispatched yet','Compare this month with last month'];
  const chips=el('div',{class:'row',style:'flex-wrap:wrap;gap:6px'},...ideas.map(t=>el('button',{class:'btn',type:'button',style:'font-size:13px;padding:6px 10px',text:t,onclick:()=>ask(t)})));
  draw();
  return [el('div',{class:'panel'},el('h3',{text:'✨ AI Assistant'}),
    el('p',{class:'hint',text:'Ask in Malayalam, Manglish or English. It reads the last 60 days of orders'+(can('register')?', attendance':'')+(can('work')?', work':'')+(can('sales')?', leads':'')+(!mgrAccess?', ad spend':'')+' and monthly totals. It cannot change anything. Customer names and phone numbers are not sent to the AI.'}),
    aiChat.length?null:chips,log,ta,
    el('div',{class:'row',style:'margin-top:8px'},sendB,aiChat.length?el('button',{class:'btn',type:'button',text:'New chat',onclick:()=>{aiChat=[];renderAdmin()}}):null))]}

/* ---------- Content calendar (Dec 2026): owner uploads each month's plan (Admin → 🎬 Content); only the content staff (Salman) see the tab and tick Script → Shoot → Edit → Posted ---------- */
const CSTG=[['script','Script'],['shoot','Shoot'],['edit','Edit'],['posted','Posted']];
const CMONTHS=['january','february','march','april','may','june','july','august','september','october','november','december'];
let cMonth=null,cFilter='all';
const cLabel=m=>{const d=new Date(m+'-01T00:00');return MON[d.getMonth()]+' '+d.getFullYear()};
const cLate=i=>i.date<ymd(new Date())&&!i.posted;
function cMonthNav(onChange){
  const d=new Date(cMonth+'-01T00:00'),mv=k=>{cMonth=ymOf(new Date(d.getFullYear(),d.getMonth()+k,1));onChange()};
  return el('div',{class:'row',style:'align-items:center'},el('button',{class:'btn',type:'button','aria-label':'Previous month',text:'‹',onclick:()=>mv(-1)}),
    el('b',{style:'min-width:90px;text-align:center',text:cLabel(cMonth)}),el('button',{class:'btn',type:'button','aria-label':'Next month',text:'›',onclick:()=>mv(1)}));
}
function contentBoard(items,opt){
  const wrap=el('div',{class:'cboard'});
  const draw=()=>{
    const td=ymd(new Date()),we=ymd(new Date(Date.now()+6*864e5));
    const F=[['all','All',items],['today','Today',items.filter(i=>i.date===td)],['week','Next 7 days',items.filter(i=>i.date>=td&&i.date<=we)],['late','Overdue',items.filter(cLate)],
      ['shoot','Shoot pending',items.filter(i=>!i.shoot)],['edit','Editing pending',items.filter(i=>i.shoot&&!i.edit)],['posted','Posted',items.filter(i=>i.posted)]];
    if(!F.some(f=>f[0]===cFilter))cFilter='all';
    const pct=items.length?Math.round(F[6][2].length/items.length*100):0;
    const kids=[el('div',{class:'cstrip'},...CSTG.map(([k,l])=>el('div',{},el('span',{text:l}),el('b',{text:String(items.filter(i=>i[k]).length)}),el('small',{text:' / '+items.length})))),
      el('div',{class:'cbar'},el('i',{style:'width:'+pct+'%'})),
      el('p',{class:'hint',text:items.length?pct+'% posted · '+F[3][2].length+' overdue · '+F[5][2].length+' waiting for editing':'No content planned for this month.'})];
    if(items.length)kids.push(el('div',{class:'cfil'},...F.map(([k,l,a])=>el('button',{type:'button','aria-pressed':String(cFilter===k),text:l+' '+a.length,onclick:()=>{cFilter=k;draw()}}))));
    const list=F.find(f=>f[0]===cFilter)[2];let last='';
    if(items.length&&!list.length)kids.push(el('div',{class:'empty',text:'Nothing in this list.'}));
    for(const it of list){
      if(it.date!==last){last=it.date;kids.push(el('div',{class:'cday',text:new Date(it.date+'T00:00').toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short'})+(it.date===td?' · Today':'')}))}
      const nx=(CSTG.find(([k])=>!it[k])||[])[0],late=cLate(it);
      const btns=CSTG.map(([k,l])=>{const b=el('button',{type:'button',class:(it[k]?'on':'')+(k===nx?' next':''),'aria-pressed':String(!!it[k]),title:it[k]||'',disabled:!opt.tick,text:(it[k]?'✓ ':'')+l,
        onclick:async()=>{b.disabled=true;try{items=await opt.tick(it,k,!it[k]);draw()}catch(e){toast(e.message);b.disabled=false}}});return b});
      const done=CSTG.filter(([k])=>it[k]).map(([k,l])=>l+': '+it[k]).join('  ·  ');
      kids.push(el('div',{class:'ccard'+(late?' late':!nx?' done':it.script?' going':'')},
        el('div',{class:'ctitle',text:it.title}),
        (it.type||it.who||late)?el('div',{class:'meta',text:[it.type,it.who,late?'Overdue':''].filter(Boolean).join(' · ')}):null,
        it.notes?el('div',{class:'meta',text:'Notes: '+it.notes}):null,
        el('div',{class:'cstg'},...btns),
        done?el('div',{class:'meta',text:done}):null,
        opt.del?el('div',{class:'row'},el('button',{class:'btn',type:'button',text:'Delete',onclick:async e=>{e.target.disabled=true;try{items=await opt.del(it);draw()}catch(er){toast(er.message);e.target.disabled=false}}})):null))}
    wrap.replaceChildren(...kids)};
  draw();return wrap;
}
/* file → rows: CSV here, Excel through SheetJS (loaded only when needed) */
function cCSV(t){const rows=[];let r=[],f='',q=false;for(let i=0;i<t.length;i++){const ch=t[i];if(q){if(ch==='"'){if(t[i+1]==='"'){f+='"';i++}else q=false}else f+=ch}else if(ch==='"')q=true;else if(ch===','){r.push(f);f=''}else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&t[i+1]==='\n')i++;r.push(f);rows.push(r);r=[];f=''}else f+=ch}if(f||r.length){r.push(f);rows.push(r)}return rows.filter(x=>x.some(y=>String(y).trim()))}
function cXLSX(){return new Promise((ok,no)=>{if(window.XLSX)return ok();const s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';s.onload=ok;s.onerror=()=>no(new Error('Could not load the Excel reader. Save the sheet as CSV and try again.'));document.head.appendChild(s)})}
async function cReadFile(f){if(/\.csv$/i.test(f.name))return cCSV(await f.text());await cXLSX();const wb=XLSX.read(await f.arrayBuffer(),{cellDates:true});return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:true,defval:''})}
function cDate(v){
  if(v instanceof Date&&!isNaN(v))return ymd(v);
  if(typeof v==='number'){const d=new Date(Math.round((v-25569)*864e5));return ymd(new Date(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate()))}
  const s=String(v||'').trim();let m;
  if(m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))return m[1]+'-'+pad2(+m[2])+'-'+pad2(+m[3]);
  if(m=s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/))return(m[3].length===2?'20'+m[3]:m[3])+'-'+pad2(+m[2])+'-'+pad2(+m[1]);
  return null}
function cParse(rows,fname){
  if(!rows.length)return[];
  const WD=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
  const hi=rows.slice(0,5).findIndex(r=>r.filter(c=>WD.includes(String(c||'').toLowerCase().trim())).length>=5);
  const mk=(date,title,type,who,notes)=>({date,title:String(title).trim(),type:String(type||'').trim(),who:String(who||'').trim(),notes:String(notes||'').trim()});
  if(hi>=0){ /* month grid: weekday header, then a row of day numbers and a row of content */
    const txt=(fname+' '+rows.slice(0,hi+1).flat().join(' ')).toLowerCase();
    let mi=CMONTHS.findIndex(m=>txt.includes(m)),y=(txt.match(/20\d\d/)||[])[0];
    if(mi<0)mi=CMONTHS.findIndex(m=>new RegExp('\\b'+m.slice(0,3)+'\\b').test(txt));
    const base=new Date(cMonth+'-01T00:00');if(mi<0)mi=base.getMonth();
    if(!y){const now=new Date();y=String(mi<now.getMonth()-6?now.getFullYear()+1:now.getFullYear())}
    const out=[];
    for(let r=hi+1;r<rows.length-1;r++){const nums=rows[r].map(v=>String(v??'').trim());if(!nums.some(v=>/^\d{1,2}$/.test(v)))continue;const con=rows[r+1]||[];
      nums.forEach((n,i)=>{const t=String(con[i]??'').trim();if(/^\d{1,2}$/.test(n)&&t&&+n>=1&&+n<=31)out.push(mk(y+'-'+pad2(mi+1)+'-'+pad2(+n),t))});r++}
    return out}
  const head=rows[0].map(h=>String(h||'').toLowerCase().trim()),col=(...ns)=>head.findIndex(h=>ns.some(n=>h.includes(n)));
  const c={d:col('date','day'),t:col('title','topic','content','idea'),ty:col('type','format'),w:col('assign','who','person','staff'),n:col('note','detail','brief')};
  if(c.d<0||c.t<0)throw new Error('Could not find Date and Title columns, or a Sunday–Saturday calendar.');
  return rows.slice(1).map(r=>{const d=cDate(r[c.d]),t=String(r[c.t]??'').trim();return d&&t?mk(d,t,c.ty>=0?r[c.ty]:'',c.w>=0?r[c.w]:'',c.n>=0?r[c.n]:''):null}).filter(Boolean);
}
/* ---- Cash split (Dec 2026): every rupee that lands in A · Sales goes out to B–F the same day.
   COD ₹100 per order + courier extra go straight to B; the rest is split by the mode. The server saves the log (CashSplit sheet). ---- */
const CASH_ACC=[{k:'B',n:'Stock',u:'Stock, packing, printing, courier',c:'#2a9d8f'},{k:'C',n:'Salary',u:'Salaries only',c:'#e07a5f'},
  {k:'D',n:'Ads',u:'Meta ads, Canva, content',c:'#7b61ff'},{k:'E',n:'Common expense',u:'Rent, current, EMI, software',c:'#e9a23b'},{k:'F',n:'Gold loan',u:'Weekly part payment',c:'#3a7d44'}];
const CASH_MODES={normal:{B:44,C:31,D:10,E:10,F:5},catch:{B:35,C:50,D:10,E:5,F:0}};
let cashMonth=null,cashData=null,cashFrom=null,cashTo=null;
function cashCalc(amt,cod,cx,mode){const p=CASH_MODES[mode],direct=cod*100+cx,base=amt-direct;if(base<0)return null;
  const parts={};let used=0;CASH_ACC.forEach(a=>{parts[a.k]=Math.floor(base*p[a.k]/100);used+=parts[a.k]});parts.B+=base-used;return{direct,base,parts,toB:parts.B+direct}}
function viewCash(){
  cashMonth=cashMonth||ymOf(new Date());if(!cashFrom){const t=ymd(new Date());cashFrom=maxD(t.slice(0,8)+'01',CASH_START);cashTo=t}
  const box=el('div',{style:'display:flex;flex-direction:column;gap:12px'},el('div',{class:'empty',text:'Loading cash split…'}));
  const load=async(action,body)=>{try{cashData=await call(action||'cashMonth',Object.assign({adminPin,month:cashMonth,from:cashFrom,to:cashTo},body||{}));draw();return true}
    catch(e){const m=/Unknown action/i.test(e.message||'')?'The sheet server is not updated yet. Paste the new Code.gs in Apps Script, then Deploy → Manage deployments → Edit → Version: New version → Deploy.':e.message;toast(/Unknown action/i.test(e.message||'')?'Server not updated yet':m);if(!cashData)box.replaceChildren(el('div',{class:'empty',text:m||'Cannot load'}));return false}};
  let mode='normal',done={},editId=null,editMode=null;const sel=new Set(),editRow=()=>editId&&((cashData&&cashData.rows)||[]).find(x=>x.id===editId)||null;
  const num=i=>{const v=parseFloat(i.value);return isFinite(v)&&v>0?Math.floor(v):0};
  const amtI=el('input',{id:'cs-amt',type:'number',inputmode:'numeric',min:'0',step:'1',placeholder:'10000',style:'font-size:26px;font-weight:700'});
  const codI=el('input',{id:'cs-cod',type:'number',inputmode:'numeric',min:'0',step:'1',placeholder:'0'});
  const cxI=el('input',{id:'cs-cx',type:'number',inputmode:'numeric',min:'0',step:'1',placeholder:'0'});
  const dateI=el('input',{id:'cs-date',type:'date',value:ymd(new Date()),max:ymd(new Date())});
  const out=el('div',{style:'display:flex;flex-direction:column;gap:10px'}),msg=el('p',{class:'hint',style:'margin:0;min-height:20px'});
  const modeBox=el('div',{class:'row'});
  const save=el('button',{class:'btn primary',type:'button',text:'Save to log'});
  const fmt=n=>rs(n);
  function render(){
    const typed=num(amtI),ex=!typed,amt=typed||10000,cod=ex?0:num(codI),cx=ex?0:num(cxI),md=editId?editMode:mode,r=cashCalc(amt,cod,cx,md),p=CASH_MODES[md];
    modeBox.replaceChildren(...[['normal','Normal','44 · 31 · 10 · 10 · 5']].concat(md==='catch'?[['catch','Salary catch-up (old)','35 · 50 · 10 · 5 · 0']]:[]).map(([m,t,sub])=>
      el('button',{class:'btn'+(md===m?' primary':''),type:'button','aria-pressed':String(md===m),onclick:()=>setMode(m)},t,el('small',{style:'display:block;font-weight:500;opacity:.85',text:sub}))));
    if(!r){out.replaceChildren(el('p',{class:'hint',style:'color:#b42318',text:'COD ₹100s and courier extra are more than the amount received.'}));save.disabled=true;return}
    const bar=el('div',{style:'display:flex;height:52px;border-radius:12px;overflow:hidden;background:var(--line)','aria-hidden':'true'},
      ...CASH_ACC.filter(a=>r.parts[a.k]>0).map(a=>el('div',{style:'display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:14px;overflow:hidden;white-space:nowrap;background:'+a.c+';flex-grow:'+r.parts[a.k],text:p[a.k]>=8?a.k+' '+p[a.k]+'%':''})));
    const er=editRow(),bank=er?cashLinkSent(cashData.rows)[er.id]||{}:{};
    const rows=CASH_ACC.map(a=>{const v=a.k==='B'?r.toB:r.parts[a.k],same=!!er&&v===er[a.k],inBank=same&&bank[a.k]===true,on=inBank||!!done[a.k];
      return el('div',{style:'display:grid;grid-template-columns:38px minmax(0,1fr) auto 44px;gap:10px;align-items:center;padding:10px 0;border-top:1px solid var(--line)'+(on?';opacity:.5':'')},
        el('span',{style:'width:38px;height:38px;border-radius:10px;color:#fff;font-weight:800;display:grid;place-items:center;font-size:17px;background:'+a.c,text:a.k}),
        el('div',{style:'min-width:0'},el('div',{style:'font-weight:600'+(on?';text-decoration:line-through':''),text:a.n}),el('div',{class:'hint',style:'margin:0;font-size:12.5px',text:a.u})),
        el('div',{style:'text-align:right'},el('b',{class:'mono',style:'font-size:19px;white-space:nowrap',text:fmt(v)}),el('div',{class:'hint',style:'margin:0;font-size:12px',text:p[a.k]+'%'+(a.k==='B'&&r.direct?' + direct':'')})),
        el('button',{type:'button','aria-pressed':String(on),'aria-label':'Moved to '+a.k,style:'width:44px;height:44px;border-radius:10px;border:2px solid '+(on?'var(--ok)':'var(--line)')+';background:'+(on?'var(--ok)':'var(--surface)')+';color:#fff;font-size:20px;cursor:pointer',text:on?'✓':'',onclick:()=>{if(ex){toast('Type the amount first');return}if(inBank){toast('Already found in the bank statement');return}done[a.k]=!done[a.k];if(same){cashTkPut({[er.id]:{[a.k]:done[a.k]?v:0}});drawLog()}render()}}))});
    out.replaceChildren(...[
      el('div',{style:'display:flex;justify-content:space-between;align-items:baseline;gap:10px;flex-wrap:wrap'},el('span',{class:'hint',style:'margin:0',text:ex?'Example · type today\'s amount':'To split'}),el('b',{class:'mono',style:'font-size:34px',text:fmt(r.base)})),
      bar,r.direct?el('p',{class:'hint',style:'margin:0',text:'Plus '+fmt(r.direct)+' straight to B (COD ₹100 × '+cod+(cx?' + courier extra '+fmt(cx):'')+'). Split this first.'}):null,
      el('div',{},...rows)].filter(Boolean));
    save.disabled=ex;save.textContent=editId?'Save changes':'Save to log';cancelB.hidden=!editId;editNote.hidden=!editId;
  }
  async function setMode(m){if(editId){editMode=m;render();return}if(m===mode)return;mode=m;render();await load('cashMode',{mode:m})}
  const editNote=el('p',{class:'chip',style:'background:var(--warn-soft);color:var(--warn)',hidden:true,text:'Editing a saved entry'});
  const clearForm=()=>{amtI.value='';codI.value='';cxI.value='';dateI.value=ymd(new Date());done={};editId=null;editMode=null};
  const cancelB=el('button',{class:'btn',type:'button',text:'Cancel edit',hidden:true,onclick:()=>{clearForm();msg.textContent='';render();drawLog()}});
  const startEdit=x=>{editId=x.id;editMode=CASH_MODES[x.mode]?x.mode:'normal';amtI.value=x.amt;codI.value=x.cod||'';cxI.value=x.cx||'';dateI.value=x.date;done={};CASH_ACC.forEach(a=>{if(cashTicked(x,a.k))done[a.k]=true});
    msg.textContent='Ticks are saved at once. If you change the numbers, tap Save changes.';render();drawLog();form.scrollIntoView({behavior:'smooth',block:'start'});amtI.focus({preventScroll:true})};
  [amtI,codI,cxI].forEach(i=>i.addEventListener('input',()=>{done={};render()}));
  save.onclick=async()=>{const amt=num(amtI);if(!amt)return;save.disabled=true;msg.textContent='Saving…';
    const tk=Object.assign({},done),eid=editId,dv=dateI.value,cc=cashCalc(amt,num(codI),num(cxI),editId?editMode:mode),had=new Set(((cashData&&cashData.rows)||[]).map(x=>x.id));
    const wasEdit=!!editId,ok=await load('cashSave',{id:editId||'',date:dateI.value,amt,cod:num(codI),cx:num(cxI),mode:editId?editMode:mode});
    if(ok){const nr=eid?{id:eid}:(cashData.rows||[]).find(x=>!had.has(x.id)&&x.date===dv&&x.amt===amt);
      if(nr&&cc&&(eid||Object.values(tk).some(Boolean))){const set={};CASH_ACC.forEach(a=>set[a.k]=tk[a.k]?(a.k==='B'?cc.toB:cc.parts[a.k]):0);cashTkPut({[nr.id]:set})}
      clearForm();drawLog();msg.textContent=wasEdit?'Changes saved. Fix the transfers if the amounts changed.':'Saved. Make the transfers if you have not already.';render()}else{msg.textContent='Could not save. Try again.';save.disabled=false}};
  const form=el('div',{class:'panel'},el('h3',{text:'💸 Cash split'}),el('p',{class:'hint',style:'margin:0',text:'Every rupee that lands in A · Sales goes out to B–F the same day.'}),
    editNote,el('label',{class:'f',for:'cs-amt'},'Amount received in A (₹)',amtI),el('p',{class:'hint',style:'margin:0',text:'Prepaid, advance, balance and COD remittance together.'}),
    el('div',{class:'form2'},el('label',{class:'f',for:'cs-cod'},'COD orders in it',codI),el('label',{class:'f',for:'cs-cx'},'Courier extra (₹)',cxI)),
    el('p',{class:'hint',style:'margin:0',text:'₹100 per COD order and the courier extra (ST / Professional charge paid by the customer) go straight to B.'}),
    el('label',{class:'f',for:'cs-date'},'Date',dateI),
    el('div',{class:'f'},el('span',{},'Split mode'),modeBox,el('p',{class:'hint',style:'margin:0',text:'Days from the A · Sales statement are added here by themselves (Money → Upload statement).'})));
  const transfers=el('div',{class:'panel'},el('h3',{text:'Transfers'}),out,save,cancelB,msg);
  const logBox=el('div',{class:'panel'});
  function drawLog(){
    const d=cashData,rows=d.rows||[],sum={amt:0,B:0,C:0,D:0,E:0,F:0};rows.forEach(x=>{sum.amt+=x.amt;CASH_ACC.forEach(a=>sum[a.k]+=x[a.k])});
    const td=ymd(new Date()),fI=el('input',{type:'date','aria-label':'From',value:cashFrom,max:td}),tI=el('input',{type:'date','aria-label':'To',value:cashTo,max:td});
    const go=(f,t)=>{cashFrom=f;cashTo=t;load()};
    fI.onchange=tI.onchange=()=>{if(fI.value&&tI.value){if(fI.value>tI.value){toast('From date is after To date');return}go(fI.value,tI.value)}};
    const dt=new Date(),mon=new Date(dt);mon.setDate(dt.getDate()-((dt.getDay()+6)%7));
    const lm1=new Date(dt.getFullYear(),dt.getMonth()-1,1),lm2=new Date(dt.getFullYear(),dt.getMonth(),0);
    const quick=[['Today',td,td],['Yesterday',addDays(td,-1),addDays(td,-1)],['This week',ymd(mon),td],...(CASH_START>=td.slice(0,8)+'01'?[]:[['Since '+dm(CASH_START),CASH_START,td]]),['This month',maxD(td.slice(0,8)+'01',CASH_START),td],['Last month',ymd(lm1),ymd(lm2)]];
    const qBtns=quick.map(([t,f,to])=>el('button',{class:'btn'+(cashFrom===f&&cashTo===to?' primary':''),type:'button',style:'flex:0 1 auto;padding:7px 12px;font-size:13px',text:t,onclick:()=>go(f,to)}));
    const out=CASH_ACC.reduce((t,a)=>t+sum[a.k],0);
    const label=cashFrom===cashTo?dm(cashFrom):dm(cashFrom)+' – '+dm(cashTo);
    const del=x=>el('button',{class:'btn',type:'button',style:'padding:6px 10px;font-size:13px',text:'Delete',onclick:async e=>{const b=e.target;
      if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='Sure?';b.style.background='#b42318';b.style.color='#fff';setTimeout(()=>{if(b.isConnected){b.dataset.sure='';b.textContent='Delete';b.style.background='';b.style.color=''}},3000);return}
      b.disabled=true;if(x.id===editId){clearForm();render()}if(await load('cashDelete',{id:x.id}))toast('Deleted')}});
    /* tick days: the total of A–F of the ticked days, and one button to mark a part as sent for all of them */
    const SA=cashSentAll(rows),cks=[],selBox=el('div',{style:'background:var(--surface);border:2px solid var(--accent);border-radius:12px;padding:10px;display:grid;gap:8px'});
    [...sel].forEach(id=>{if(!rows.some(x=>x.id===id))sel.delete(id)});
    const allC=el('input',{type:'checkbox',style:'width:22px;height:22px;accent-color:var(--accent)','aria-label':'Tick all days'});
    const pick=f=>{cks.forEach(([x,c,paint])=>{c.checked=f(x);c.checked?sel.add(x.id):sel.delete(x.id);paint()});drawSel()};
    allC.onchange=()=>pick(()=>allC.checked);
    const open=(x,k)=>!SA[x.id]||!SA[x.id][k];
    function drawSel(){const R=rows.filter(x=>sel.has(x.id)),sm=f=>R.reduce((t,x)=>t+f(x),0);allC.checked=R.length>0&&R.length===rows.length;allC.indeterminate=R.length>0&&R.length<rows.length;
      const mini={class:'btn',type:'button',style:'flex:0 1 auto;padding:7px 10px;font-size:13px'};
      selBox.replaceChildren(el('div',{style:'display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap'},el('b',{text:R.length?R.length+' day'+(R.length>1?'s':'')+' ticked':'Tick days to see their total'}),
          el('div',{style:'display:flex;gap:6px'},el('button',{...mini,text:'Tick not sent',onclick:()=>pick(x=>CASH_ACC.some(a=>x[a.k]>0&&open(x,a.k)))}),el('button',{...mini,text:'Clear',onclick:()=>pick(()=>false)}))),
        el('div',{style:'display:grid;grid-template-columns:repeat(auto-fit,minmax(96px,1fr));gap:6px'},
          el('div',{style:'border-top:4px solid var(--accent);background:var(--bg);border-radius:8px;padding:6px 8px'},el('div',{class:'hint',style:'margin:0;font-size:12px',text:'A · Received'}),el('b',{class:'mono',style:'font-size:17px',text:fmt(sm(x=>x.amt))})),
          ...CASH_ACC.map(a=>{const T=R.filter(x=>x[a.k]>0&&open(x,a.k)),left=T.reduce((t,x)=>t+x[a.k],0),tot=sm(x=>x[a.k]);
            return el('div',{style:'border-top:4px solid '+a.c+';background:var(--bg);border-radius:8px;padding:6px 8px;display:grid;gap:3px;align-content:start'},el('div',{class:'hint',style:'margin:0;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis',text:a.k+' · '+a.n}),el('b',{class:'mono',style:'font-size:17px',text:fmt(tot)}),
              R.length?el('small',{style:'font-weight:600;color:'+(left?'#b4690e':'var(--ok)'),text:left===tot&&tot?'⏳ not sent':left?'⏳ '+fmt(left)+' left':'✓ sent'}):'',
              left?el('button',{class:'btn',type:'button',style:'padding:6px 4px;font-size:12.5px;width:100%','aria-label':'Mark '+a.k+' sent for the ticked days',text:'✓ Mark sent',onclick:()=>{const set={};T.forEach(x=>set[x.id]={[a.k]:x[a.k]});cashTkPut(set);if(editId&&set[editId])done[a.k]=true;toast(a.k+' · '+fmt(left)+' marked sent');render();drawLog()}}):'')})))}
    logBox.replaceChildren(el('h3',{text:'Log · '+label}),
      el('div',{class:'row',style:'flex-wrap:wrap;gap:6px'},...qBtns),
      el('div',{class:'form2'},el('label',{class:'f'},'From',fI),el('label',{class:'f'},'To',tI)),
      el('div',{class:'kpis'},el('div',{class:'kpi',style:'border-top:4px solid var(--accent)'},el('span',{text:'Total came in (A)'}),el('b',{class:'mono',style:'font-size:22px',text:fmt(sum.amt)}),el('small',{text:rows.length+' day'+(rows.length===1?'':'s')+' saved'})),
        el('div',{class:'kpi',style:'border-top:4px solid var(--ink)'},el('span',{text:'Total sent out (B–F)'}),el('b',{class:'mono',style:'font-size:22px',text:fmt(out)}),el('small',{style:sum.amt===out?'color:var(--ok)':'color:#b42318',text:sum.amt===out?'✓ matches':'Diff '+fmt(sum.amt-out)}))),
      el('div',{class:'kpis'},
        ...CASH_ACC.map(a=>el('div',{class:'kpi',style:'border-top:4px solid '+a.c},el('span',{text:a.k+' · '+a.n}),el('b',{class:'mono',style:'font-size:20px',text:fmt(sum[a.k])})))),
      (()=>{const L=CASHLINK.data;if(!L)return el('p',{class:'hint',text:'Reading the statement…'});if(L.none)return el('p',{class:'hint',text:L.none});
        const S=cashSentAll(rows),ns=rows.filter(x=>S[x.id]&&Object.values(S[x.id]).some(v=>v===false)&&x.date<td&&x.date>=CASH_START),df=rows.filter(x=>x.date>=CASH_START&&L.day[x.date]!=null&&Math.abs(L.day[x.date]-x.amt)>1);
        return el('div',{style:'display:flex;flex-direction:column;gap:4px'},el('div',{class:'hint',style:'margin:0',text:'Linked to the A · Sales statement'+(L.last?' (till '+dm(L.last)+')':'')+'.'}),
          ns.length?el('b',{style:'color:#b4690e',text:'⏳ Not sent yet: '+ns.map(x=>dm(x.date)+' '+Object.keys(S[x.id]).filter(k=>S[x.id][k]===false).join('')).join(' · ')}):el('b',{style:'color:var(--ok)',text:'✅ Every saved split is sent'}),
          df.length?el('b',{style:'color:#b42318',text:'⚠ '+df.length+' day'+(df.length>1?'s':'')+' differ from the statement · tap “Use” in the list'}):'')})(),
      rows.length?selBox:'',
      rows.length?el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},el('th',{},allC),...['Received','Statement','B','C','D','E','F','By',''].map(t=>el('th',{text:t})))),
        el('tbody',{},...rows.map(x=>{const L=CASHLINK.data||{},sv=L.day?L.day[x.date]:undefined,S=SA[x.id]||{},off=sv!=null&&Math.abs(sv-x.amt)>1;const ck=el('input',{type:'checkbox',style:'width:22px;height:22px;accent-color:var(--accent);flex:none','aria-label':'Tick '+dm(x.date)});ck.checked=sel.has(x.id);const tr=el('tr',{},el('td',{},el('label',{style:'display:flex;align-items:center;gap:8px;min-height:36px;cursor:pointer;white-space:nowrap'},ck,dm(x.date))),el('td',{class:'mono',style:'font-weight:700',text:fmt(x.amt)}),
          el('td',{class:'mono',style:off?'color:#b42318;font-weight:700':'color:var(--ok)'},sv==null?'—':off?el('span',{},fmt(sv)+' ',el('button',{class:'btn',type:'button',style:'padding:4px 8px;font-size:12px',text:'Use',onclick:async()=>{if(await load('cashSave',{id:x.id,date:x.date,amt:Math.floor(sv),cod:x.cod,cx:x.cx,mode:'normal'}))toast('Updated to the statement amount')}})):'✓'),
          ...CASH_ACC.map(a=>el('td',{class:'mono',style:S[a.k]?'color:var(--ok);font-weight:600':S[a.k]===false?'color:#b4690e':'',text:(S[a.k]?'✓ ':S[a.k]===false?'⏳ ':'')+fmt(x[a.k])})),
          el('td',{text:String(x.by||'').replace(/^admin/,'Owner')}),el('td',{style:'white-space:nowrap'},el('button',{class:'btn',type:'button',style:'padding:6px 10px;font-size:13px;margin-right:6px',text:x.id===editId?'Editing…':'Edit',onclick:()=>startEdit(x)}),del(x)));const paint=()=>{tr.style.background=ck.checked?'var(--accent-soft)':''};cks.push([x,ck,paint]);ck.onchange=()=>{ck.checked?sel.add(x.id):sel.delete(x.id);paint();drawSel()};paint();return tr}))))
      :el('p',{class:'empty',text:'No splits saved for these dates.'}),
      cashTkSync==='phone'&&rows.length?el('p',{class:'hint',style:'margin:0',text:'⚠️ Ticks are saved only on this device for now. Another phone will not show them.'}):'');
    drawSel();
  }
  function draw(){cashTkGot(cashData);if(cashData.mode&&cashData.mode!==mode){mode=cashData.mode}render();drawLog();
    cashLinkLoad(cashFrom,cashTo,async()=>{const n=await cashLinkFill(cashData.rows||[],'normal',b=>load('cashSave',b));if(n)toast('Added '+n+' day'+(n>1?'s':'')+' from the statement');else{if(editId)render();drawLog()}});
    if(!box.contains(form))box.replaceChildren(cashGuide(),cashOpening(),el('div',{class:'grid2'},form,transfers),logBox)}
  render();load();
  return[box]}
function viewContent(){
  cMonth=cMonth||ymOf(new Date());
  const box=el('div',{class:'cwrap'});let cInfo={};
  const got=r=>{cInfo={link:r.link||'',syncErr:r.syncErr||''};cMonth=r.month||cMonth;draw(r.items,r.staff)};
  const linkPanel=()=>{
    const lm=el('p',{class:'hint'});
    const act=async(body,btn,ok)=>{btn.disabled=true;lm.textContent='Reading the sheet…';try{got(await call('contentLink',Object.assign({adminPin,month:cMonth},body)));toast(ok)}catch(er){lm.textContent=er.message;btn.disabled=false}};
    if(cInfo.link){
      const sync=el('button',{class:'btn',type:'button',text:'↻ Sync now',onclick:async e=>{e.target.disabled=true;lm.textContent='Syncing…';try{got(await call('contentMonth',{adminPin,month:cMonth,sync:true}));toast('Synced from the sheet')}catch(er){lm.textContent=er.message;e.target.disabled=false}}});
      const un=el('button',{class:'btn',type:'button',text:'Unlink',onclick:e=>{if(confirm('Stop syncing '+cLabel(cMonth)+' from the Google Sheet? Items already here stay.'))act({unlink:true},e.target,'Unlinked')}});
      return el('div',{class:'panel'},el('h3',{text:'🔗 Live Google Sheet'}),
        el('p',{class:'hint'},'Linked: ',el('a',{href:cInfo.link,target:'_blank',rel:'noopener',text:'open the sheet'}),'. Any change you make in that sheet shows here (and in Salman\'s tab) within a minute. Ticks stay when you edit a title.'),
        cInfo.syncErr?el('p',{class:'hint',style:'color:#b42318',text:cInfo.syncErr}):'',el('div',{class:'row'},sync,un),lm)}
    const inp=el('input',{type:'url',placeholder:'https://docs.google.com/spreadsheets/d/…',style:'flex:1;min-width:0'});
    const go=el('button',{class:'btn primary',type:'button',text:'Link sheet',onclick:e=>act({url:inp.value},e.target,'Sheet linked')});
    return el('div',{class:'panel'},el('h3',{text:'🔗 Link a Google Sheet (live)'}),
      el('p',{class:'hint',text:'Paste the month\'s calendar sheet link. The app reads it every time Content opens, so edits in the sheet show here automatically — no re-upload. The month is taken from the sheet name (e.g. "december content calendar").'}),
      el('div',{class:'row'},inp,go),lm)};
  const draw=(items,staffNames)=>{
    const msg=el('p',{class:'hint'}),ask=el('div',{class:'row'});
    const file=el('input',{type:'file',id:'cfile',accept:'.xlsx,.xls,.csv',style:'display:none',onchange:async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;ask.replaceChildren();msg.textContent='Reading '+f.name+'…';
      try{const list=cParse(await cReadFile(f),f.name);if(!list.length)throw new Error('No rows with a date and title were found.');
        const ms=[...new Set(list.map(i=>i.date.slice(0,7)))];
        msg.textContent='Found '+list.length+' items for '+ms.map(cLabel).join(', ')+'. Check the month is right, then upload.';
        const send=async rep=>{ask.replaceChildren();msg.textContent='Uploading…';try{const r=await call('contentUpload',{adminPin,items:list,replace:rep});toast('Uploaded '+list.length+' items');got(r)}catch(er){msg.textContent=er.message}};
        ask.replaceChildren(el('button',{class:'btn primary',type:'button',text:'Upload',onclick:()=>send(false)}),el('button',{class:'btn',type:'button',text:'Replace that month (clears ticks)',onclick:()=>send(true)}),el('button',{class:'btn',type:'button',text:'Cancel',onclick:()=>{ask.replaceChildren();msg.textContent=''}}))}
      catch(er){msg.textContent=er.message}}});
    box.replaceChildren(
      el('div',{class:'toolbar'},el('h3',{style:'margin:0;font:600 19px var(--f-display)',text:'Content calendar'}),cMonthNav(load)),
      el('p',{class:'hint',text:(staffNames&&staffNames.length?staffNames.join(', '):'Nobody yet')+' can see and tick this. Ticks show who did it and when.'}),
      contentBoard(items,{del:async it=>(await call('contentDelete',{adminPin,id:it.id,month:cMonth})).items}),
      linkPanel(),
      el('div',{class:'panel'},el('h3',{text:'Upload a month'}),
        el('p',{class:'hint',text:'Excel or CSV. Your usual month grid works (Sunday–Saturday header, a row of dates, then a row of content) — put the month in the file name, e.g. "January content calendar". A list with Date, Title, Type, Assigned, Notes columns also works.'}),
        el('div',{class:'row'},el('label',{class:'btn primary',for:'cfile',text:'Choose file'}),file),msg,ask))};
  const load=async()=>{box.replaceChildren(el('div',{class:'empty',text:'Loading '+cLabel(cMonth)+'…'}));
    try{got(await call('contentMonth',{adminPin,month:cMonth}))}
    catch(e){box.replaceChildren(el('div',{class:'empty',text:/Unknown action/i.test(e.message)?'Update the sheet script (Code.gs) first, then deploy a new version.':e.message}))}};
  load();return[box];
}
function myContentView(){
  cMonth=cMonth||ymOf(new Date());
  const box=el('div',{class:'cwrap'});
  const draw=items=>box.replaceChildren(el('div',{class:'toolbar'},el('h3',{style:'margin:0;font:600 19px var(--f-display)',text:'Content calendar'}),cMonthNav(load)),
    el('p',{class:'hint',text:'Tap a stage when it is done. Tap again to undo.'}),
    contentBoard(items,{tick:async(it,k,done)=>(await call('contentTick',{staffId:me.id,pin:me.pin,id:it.id,stage:k,done})).items}));
  const load=async()=>{box.replaceChildren(el('div',{class:'empty',text:'Loading '+cLabel(cMonth)+'…'}));
    try{draw((await call('contentMine',{staffId:me.id,pin:me.pin,month:cMonth})).items)}catch(e){box.replaceChildren(el('div',{class:'empty',text:e.message}))}};
  load();return[box];
}
/* ================= 🧵 Outside production tickets (Dec 2026) =================
   Hand work, skirts, jerseys go to outside workers. Staff raise a ticket → the admin gets an alert →
   admin taps "Given out" (who + by when) → "Received back". Late ones stay red until received. */
const OP_KINDS=['Hand work','Skirt','Jersey','Other'];
const OP_ST={open:['Waiting to give','leave'],given:['With outside worker','wfh'],back:['Received back','in'],cancel:['Cancelled','none']};
let opAlerts=null,opTimer=null,opData=null,opFilter='active';
async function loadOpAlerts(){if(!can('outprod'))return;try{const r=await call('opAlerts',{adminPin});setOpAlerts(r.alerts)}catch(e){}
  if(!opTimer)opTimer=setInterval(async()=>{if(!adminOpen||document.hidden||!can('outprod'))return;try{const r=await call('opAlerts',{adminPin});setOpAlerts(r.alerts)}catch(e){}},180000)}
function setOpAlerts(a){const was=opAlerts;opAlerts=a||null;if(!opAlerts)return;
  const seen=LS.get('opSeen')||'';
  if(opAlerts.newest&&opAlerts.newest>seen&&opAlerts.open){notifyAdmin('🧵 New outside production ticket',opAlerts.open+' waiting to be given out');toast('🧵 New outside production ticket');LS.set('opSeen',opAlerts.newest)}
  if(!was||was.open!==opAlerts.open||was.late!==opAlerts.late||was.dueToday!==opAlerts.dueToday)renderAdmin()}
function opBanner(){const a=opAlerts;if(!a||!can('outprod')||adminView==='outprod')return null;if(!a.open&&!a.late&&!a.dueToday)return null;
  const bits=[a.open?a.open+' waiting to give':'',a.late?a.late+' late (not back)':'',a.dueToday?a.dueToday+' due today':''].filter(Boolean).join(' · ');
  return el('div',{class:'panel',style:'border:2px solid '+(a.late?'#b42318':'#c77700')},el('div',{class:'staffrow',style:'border:0;padding:0'},
    el('div',{},el('div',{style:'font-weight:700',text:'🧵 Outside production'}),el('div',{class:'meta',text:bits})),
    el('button',{class:'btn primary',type:'button',text:'Open',onclick:()=>{adminView='outprod';renderAdmin()}})))}
const opLate=(t,td)=>t.status==='given'&&t.due&&t.due<td;
function opCard(t,td,actions){const st=OP_ST[t.status]||OP_ST.open,late=opLate(t,td);
  const what=t.kind==='Other'?(t.item||'Other'):t.kind+(t.item?' · '+t.item:'');
  const lines=[t.ticketNo+' · raised '+dm(t.date)+' by '+(t.raisedBy||'—'),t.orderNos?'Orders: '+t.orderNos:'',
    t.worker?'Given to '+t.worker+(t.givenAt?' on '+dm(t.givenAt.slice(0,10)):''):'',t.due?(late?'⚠️ Was due '+dm(t.due):'Due '+dm(t.due)):'',
    t.backQty?('Back: '+t.backQty+' of '+t.qty+(t.backAt?' on '+dm(t.backAt.slice(0,10)):'')):'',t.note?'Note: '+t.note:''].filter(Boolean);
  return el('div',{class:'panel',style:'gap:8px'+(late?';border:2px solid #b42318':t.status==='open'?';border:2px solid #c77700':'')},
    el('div',{class:'toolbar',style:'gap:8px'},el('div',{style:'font-weight:700;font-size:16px',text:what+' × '+t.qty}),el('span',{class:'chip '+(late?'leave':st[1]),text:late?'Late':st[0]})),
    ...lines.map(x=>el('div',{style:'font-size:13px;color:var(--muted)',text:x})),actions||null)}
function opKindPicker(get,set){const box=el('div',{class:'row',role:'radiogroup','aria-label':'Type',style:'flex-wrap:wrap'});
  const draw=()=>box.replaceChildren(...OP_KINDS.map(k=>el('button',{type:'button',role:'radio','aria-checked':String(get()===k),class:'segbtn'+(get()===k?' on':''),style:'flex:1 1 40%',text:k,onclick:()=>{set(k);draw()}})));draw();return box}
function viewOutprod(){
  const box=el('div',{style:'display:flex;flex-direction:column;gap:12px'},el('div',{class:'empty',text:'Loading tickets…'}));
  const load=async(action,body)=>{try{opData=await call(action||'opList',Object.assign({adminPin},body||{}));if(opData.alerts)opAlerts=opData.alerts;draw();return true}
    catch(e){const m=/Unknown action/i.test(e.message||'')?'The sheet server is not updated yet. Paste the new Code.gs in Apps Script, then Deploy → Manage deployments → Edit → Version: New version → Deploy.':e.message;toast(m);if(!opData)box.replaceChildren(el('div',{class:'empty',text:m||'Cannot load'}));return false}};
  let kind='Hand work',giveNow=true;
  const kindBox=opKindPicker(()=>kind,k=>kind=k);
  const item=el('input',{id:'op-i',type:'text',placeholder:'e.g. Bow hand work, frock skirt'}),qty=el('input',{id:'op-q',type:'number',inputmode:'numeric',min:'1'}),
    ords=el('input',{id:'op-o',type:'text',placeholder:'e.g. RDC0012, SDC0040'}),worker=el('input',{id:'op-w',type:'text',placeholder:'Outside worker / unit'}),
    due=el('input',{id:'op-d',type:'date'}),note=el('input',{id:'op-n',type:'text'});
  const gn=el('input',{type:'checkbox',id:'op-g',style:'width:20px;height:20px;margin:0'});gn.checked=giveNow;
  const wl=el('label',{class:'f',for:'op-w'},'Given to',worker);
  gn.onchange=()=>{giveNow=gn.checked;wl.hidden=!giveNow};
  const save=el('button',{class:'btn primary',type:'button',text:'Create ticket',onclick:async()=>{save.disabled=true;
    const ok=await load('opSave',{kind,item:item.value,qty:qty.value,orderNos:ords.value,due:due.value,note:note.value,giveNow,worker:worker.value});
    save.disabled=false;if(ok){toast('Ticket created');[item,qty,ords,worker,due,note].forEach(x=>x.value='')}}});
  const form=el('div',{class:'panel'},el('h3',{text:'➕ New ticket'}),kindBox,
    el('div',{class:'form2'},el('label',{class:'f',for:'op-i'},'What to make',item),el('label',{class:'f',for:'op-q'},'Pieces',qty)),
    el('label',{class:'f',for:'op-o'},'Order nos (optional)',ords),
    el('label',{style:'display:flex;align-items:center;gap:10px;font-weight:500;cursor:pointer'},gn,'I am giving it out now'),
    el('div',{class:'form2'},wl,el('label',{class:'f',for:'op-d'},'Must come back by',due)),el('label',{class:'f',for:'op-n'},'Note',note),save);
  const listBox=el('div',{style:'display:flex;flex-direction:column;gap:10px'});
  function actionsFor(t){
    if(t.status==='open'){const w=el('input',{type:'text',placeholder:'Given to (name)','aria-label':'Given to',style:'flex:1 1 140px;min-width:0'}),d=el('input',{type:'date','aria-label':'Must come back by',value:t.due||'',style:'flex:1 1 140px'});
      return el('div',{style:'display:flex;flex-direction:column;gap:8px'},el('div',{class:'row'},w,d),el('div',{class:'row'},
        el('button',{class:'btn primary',type:'button',text:'✅ Given out',onclick:async e=>{e.target.disabled=true;if(await load('opGive',{id:t.id,worker:w.value,due:d.value}))toast('Marked given');else e.target.disabled=false}}),
        el('button',{class:'btn',type:'button',text:'Cancel ticket',onclick:async e=>{if(!confirm('Cancel '+t.ticketNo+'?'))return;e.target.disabled=true;await load('opCancel',{id:t.id})}})))}
    if(t.status==='given'){const left=Math.max(1,t.qty),q=el('input',{type:'number',inputmode:'numeric',min:'1',value:String(left),'aria-label':'Pieces received',style:'flex:0 1 110px'}),nt=el('input',{type:'text',placeholder:'Note (damage, short…)','aria-label':'Note',style:'flex:1 1 140px;min-width:0'});
      return el('div',{class:'row'},q,nt,el('button',{class:'btn primary',type:'button',text:'📦 Received back',onclick:async e=>{e.target.disabled=true;if(await load('opBack',{id:t.id,backQty:q.value,note:nt.value}))toast(Number(q.value)>=t.qty?'Received — ticket closed':'Part received, still open');else e.target.disabled=false}}))}
    return el('div',{class:'row'},el('button',{class:'btn',type:'button',text:'Reopen',onclick:async e=>{e.target.disabled=true;await load('opReopen',{id:t.id})}}),
      mgrAccess?null:el('button',{class:'btn',type:'button',text:'Delete',onclick:async e=>{if(!confirm('Delete '+t.ticketNo+' for good?'))return;e.target.disabled=true;await load('opDelete',{id:t.id})}}))}
  function draw(){const d=opData,td=d.today,all=d.tickets||[];
    const open=all.filter(t=>t.status==='open'),given=all.filter(t=>t.status==='given'),late=given.filter(t=>opLate(t,td)),
      backM=all.filter(t=>t.status==='back'&&String(t.backAt).slice(0,7)===td.slice(0,7));
    const kpi=(v,l,sub,cls)=>el('div',{class:'kpi'+(cls?' '+cls:'')},el('span',{text:l}),el('b',{class:'mono',text:String(v)}),sub?el('small',{text:sub}):null);
    const pcs=a=>a.reduce((s,t)=>s+(t.qty||0),0)+' pcs';
    const kpis=el('div',{class:'kpis'},kpi(open.length,'⏳ To give out',pcs(open),open.length?'warnk':''),kpi(given.length,'🧵 With workers',pcs(given)),
      kpi(late.length,'⚠️ Late',late.length?'past due date':'none late',late.length?'warnk':''),kpi(backM.length,'📦 Back this month',pcs(backM)));
    const F=[['active','Open + given'],['open','To give'],['given','With workers'],['late','Late'],['back','Received'],['cancel','Cancelled'],['all','All']];
    const fBar=el('div',{class:'row',style:'flex-wrap:wrap;gap:6px'},...F.map(([v,t])=>el('button',{class:'btn'+(opFilter===v?' primary':''),type:'button',style:'flex:0 1 auto;padding:7px 12px;font-size:13px',text:t,onclick:()=>{opFilter=v;draw()}})));
    const pick=opFilter==='active'?all.filter(t=>t.status==='open'||t.status==='given'):opFilter==='late'?late:opFilter==='all'?all.slice():all.filter(t=>t.status===opFilter);
    const rank=t=>t.status==='open'?0:opLate(t,td)?1:t.status==='given'?2:3;
    pick.sort((a,b)=>rank(a)-rank(b)||String(a.due||'9').localeCompare(String(b.due||'9')));
    listBox.replaceChildren(...(pick.length?pick.map(t=>opCard(t,td,actionsFor(t))):[el('div',{class:'empty',text:'No tickets here.'})]));
    const want=new Set(d.opProducts||[]),names=[...new Set([...(d.productNames||[]),...want])];
    const chips=names.map(nm=>el('button',{type:'button',role:'checkbox','aria-checked':String(want.has(nm)),class:'btn'+(want.has(nm)?' primary':''),style:'flex:0 1 auto;padding:7px 12px;font-size:13px',text:(want.has(nm)?'✓ ':'')+nm,
      onclick:async e=>{e.target.disabled=true;want.has(nm)?want.delete(nm):want.add(nm);if(await load('opProducts',{products:[...want]}))toast(want.has(nm)?nm+': tickets will come by themselves':nm+' removed');else e.target.disabled=false}}));
    const autoP=el('div',{class:'panel'},el('h3',{text:'⚡ Auto ticket products'}),
      el('p',{class:'hint',text:'Tick the products made outside. When any staff picks one of these in an order, a ticket comes here by itself and you get the alert. Untick to stop.'}),
      names.length?el('div',{class:'row',style:'flex-wrap:wrap;gap:6px'},...chips):el('p',{class:'hint',text:'No products yet. Add them in the Products tab.'}));
    if(box.contains(form)){box.querySelector('[data-op=auto]').replaceWith(autoP)}autoP.dataset.op='auto';
    if(!box.contains(form))box.replaceChildren(kpis,el('div',{class:'grid2'},el('div',{style:'display:flex;flex-direction:column;gap:12px;min-width:0'},autoP,form),el('div',{class:'panel'},el('h3',{text:'Tickets'}),
      el('p',{class:'hint',text:'Staff raise a ticket from their page (🧵 Outside work) and you get an alert. Tap ✅ Given out when you hand it to the outside worker, then 📦 Received back when it comes back. Late = past the due date and not back yet.'}),fBar,listBox)));
    else{box.firstChild.replaceWith(kpis);const p=listBox.parentNode;p.replaceChild(fBar,p.children[2])}}
  load();return[box]}
/* staff page: raise a ticket + see its status */
function myOpView(){
  const box=el('div',{style:'display:flex;flex-direction:column;gap:12px'});
  let kind='Hand work';
  const kindBox=opKindPicker(()=>kind,k=>kind=k);
  const item=el('input',{id:'mo-i',type:'text',placeholder:'e.g. Bow hand work, frock skirt'}),qty=el('input',{id:'mo-q',type:'number',inputmode:'numeric',min:'1'}),
    ords=el('input',{id:'mo-o',type:'text',placeholder:'e.g. RDC0012'}),due=el('input',{id:'mo-d',type:'date'}),note=el('input',{id:'mo-n',type:'text',placeholder:'Size, colour, design…'});
  const list=el('div',{style:'display:flex;flex-direction:column;gap:10px'},el('div',{class:'empty',text:'Loading…'}));
  const got=r=>{const td=r.today;list.replaceChildren(...(r.tickets.length?r.tickets.map(t=>opCard(t,td)):[el('div',{class:'empty',text:'No tickets yet.'})]))};
  const send=el('button',{class:'btn primary',type:'button',text:'Send ticket to admin',onclick:async()=>{send.disabled=true;
    try{got(await call('opRaise',{staffId:me.id,pin:me.pin,kind,item:item.value,qty:qty.value,orderNos:ords.value,due:due.value,note:note.value}));toast('Ticket sent to admin');[item,qty,ords,due,note].forEach(x=>x.value='')}
    catch(e){toast(/Unknown action/i.test(e.message)?'Server not updated yet — tell admin':e.message)}send.disabled=false}});
  box.replaceChildren(el('div',{class:'panel'},el('h3',{text:'🧵 Outside production ticket'}),
    el('p',{class:'hint',text:'For hand work, skirts, jerseys and other items made outside. Admin gets an alert and marks when it is given out and received back.'}),kindBox,
    el('div',{class:'form2'},el('label',{class:'f',for:'mo-i'},'What to make',item),el('label',{class:'f',for:'mo-q'},'Pieces',qty)),
    el('div',{class:'form2'},el('label',{class:'f',for:'mo-o'},'Order nos',ords),el('label',{class:'f',for:'mo-d'},'Needed by',due)),
    el('label',{class:'f',for:'mo-n'},'Note',note),send),el('div',{class:'panel'},el('h3',{text:'My tickets'}),list));
  call('opMine',{staffId:me.id,pin:me.pin}).then(got).catch(e=>list.replaceChildren(el('div',{class:'empty',text:/Unknown action/i.test(e.message)?'Server not updated yet — tell admin.':e.message})));
  return[box]}

boot();
/* ===== Couplo Stock add-on START (built by tools/make-live.py from tools/stock-addon.js - edit there) ===== */
const STOCK_PAGE='../stock-test/?embed=1';
const STOCK_API='https://ikogfuvgtsxqaqhveujo.supabase.co/functions/v1/stock-api';
let STK=null,STK_AT=0,STK_LINES=new Set(),STK_ITEMS=[],STK_BANNERS=new Set();
const stkToken=()=>adminPin||(me&&me.id&&me.pin?'m:'+me.id+':'+me.pin:'');
async function stockLoad(force,doSync){
  if(!force&&STK&&Date.now()-STK_AT<60000)return STK;
  const t=stkToken();if(!t)return null;
  try{const r=await fetch(STOCK_API,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:doSync&&adminPin?'sync':'overview',adminPin:t})});
    const j=await r.json();if(!j.ok)return null;STK={};STK_ITEMS=j.items.filter(i=>i.active!==false);j.items.forEach(i=>STK[i.id]=(i.storage||0)+(i.production||0)-(i.booked||0));STK_AT=Date.now();
    STK_BANNERS.forEach(b=>{if(!b.isConnected)STK_BANNERS.delete(b);else fillStockBanner(b)});
    STK_LINES.forEach(r=>{if(!r.box||!r.box.isConnected)STK_LINES.delete(r);else stockHint(r)});return STK}
  catch(e){return null}
}
/* which stock pieces one product uses: [label, item ids (sizes are summed), part of the set?] */
function stockParts(name,type){
  const n=pkey(name),A=type==='affordable';
  const T=[['6–12M','ts-0612m'],['1–2Y','ts-12y'],['3–4Y','ts-34y'],['4–5Y','ts-45y'],['5–6Y','ts-56y'],['7–8Y','ts-78y'],['9–10Y','ts-910y']];
  if(A&&n.includes('HALF'))return{sizes:[['S','a-half-s'],['M','a-half-m']]};
  if(A&&n.includes('FULL'))return{sizes:[['S','a-full-s'],['M','a-full-m']]};
  if(n.includes('HALF'))return{set:[['Romber','p-half'],['Boots','boots'],['Mittens','mittens']]};
  if(n.includes('FULL'))return{set:[['Romber','p-full']],extra:[['Mittens','mittens']]};
  if(n.includes('PANT'))return{set:[['Romber','p-pant'],['Boots','boots']],extra:[['Mittens','mittens']]};
  if(n.includes('CODSET')||n.includes('CO-ORD'))return{sizes:T.slice(0,3),extra:[['Shorts S','sh-small'],['Shorts B','sh-big']]};
  if(n.includes('T SHIRT')||n.includes('TSHIRT')||n.includes('T-SHIRT'))return{sizes:T};
  if(n.includes('SHORTS'))return{set:[n.includes('BIG')?['Shorts Big','sh-big']:['Shorts Small','sh-small']]};
  if(n.includes('SKIRT'))return{sizes:[['Plain','sk-plain'],['Frill','sk-frill'],['Layer','sk-layer']]};
  if(n.includes('FROCK'))return{set:[['Frock','frock']]};
  if(n.includes('TURKEY'))return{set:[['Turkey','turkey']]};
  if(n.includes('LEG'))return{set:[['Leg socks','leg-socks']]};
  return null;
}
function stockHint(r){
  STK_LINES.add(r);
  if(!r.stk){r.stk=el('div',{style:'font-size:13px;line-height:1.5;padding:6px 10px;border-radius:8px;background:var(--sunk);'});r.other.after(r.stk)}
  const name=r.pr.value==='__other'?'':r.pr.value,p=name&&stockParts(name,r.type);
  if(!p){r.stk.hidden=true;return}
  r.stk.hidden=false;
  if(!STK){r.stk.textContent='Checking stock…';stockLoad();return}
  const q=id=>STK[id]??0, chip=(l,v)=>`<span style="white-space:nowrap;${v<=0?'color:#c0392b;font-weight:600':''}">${l} ${v}</span>`;
  let head='',bits=[];
  if(p.set){const main=q(p.set[0][1]),low=p.set.slice(1).filter(([,id])=>q(id)<=0).map(([l])=>l);
    head=main<=0?`<b style="color:#c0392b">✕ Out of stock</b>`:low.length?`<b style="color:#b4690e">⚠ ${main} available · no ${low.join(', ')}</b>`:`<b style="color:#1e7e4a">✓ ${main} available</b>`;
    if(p.set.length>1)bits=p.set.map(([l,id])=>chip(l,q(id)))}
  if(p.sizes){const tot=p.sizes.reduce((a,[,id])=>a+q(id),0);
    head=tot>0?`<b style="color:#1e7e4a">✓ In stock</b>`:`<b style="color:#c0392b">✕ Out of stock</b>`;bits=p.sizes.map(([l,id])=>chip(l,q(id)))}
  if(p.extra)bits.push(...p.extra.map(([l,id])=>chip(l,q(id))));
  r.stk.innerHTML=head+(bits.length?'<br>'+bits.join(' · '):'');
}
function viewStock(){
  try{sessionStorage.setItem('stk_t',stkToken())}catch(e){}
  return[el('iframe',{src:STOCK_PAGE,title:'Stock',allow:'camera',style:'width:100%;height:calc(100vh - 170px);min-height:560px;border:0;border-radius:12px;background:var(--bg)'})];
}

/* low stock alert at the top of the admin pages: items at or below their "Low alert at" number */
function stockBanner(){
  const b=el('div',{hidden:true,style:'border-radius:12px;padding:10px 12px;margin:0 0 12px;font-size:14px;line-height:1.5;cursor:pointer;background:#FBEBD0;color:#6B3F00'});
  b.onclick=()=>{adminView='stock';renderAdmin()};
  STK_BANNERS.add(b);if(STK)fillStockBanner(b);stockLoad(true,true);return b;
}
function fillStockBanner(b){
  const nm=i=>i.name+(i.size?' '+i.size:'');
  const av=i=>(i.storage||0)+(i.production||0)-(i.booked||0);
  const low=STK_ITEMS.filter(i=>(i.min_storage||0)+(i.min_production||0)>0&&av(i)<=(i.min_storage||0)+(i.min_production||0));
  if(!low.length||adminView==='stock'){b.hidden=true;return}
  const out=low.filter(i=>av(i)<=0),few=low.filter(i=>av(i)>0);
  b.hidden=false;
  b.innerHTML='<b>⚠ Low stock · '+low.length+' item'+(low.length>1?'s':'')+'</b>'+
    (out.length?'<br><span style="color:#B3261E;font-weight:600">Out: </span>'+out.map(nm).join(', '):'')+
    (few.length?'<br>Low: '+few.map(i=>nm(i)+' '+av(i)).join(', '):'')+
    '<br><span style="font-size:12px;opacity:.8">Tap to open Stock</span>';
}
/* ===== Couplo Stock add-on END ===== */
/* ===== Couplo Money block START (built by tools/make-live.py) ===== */
/* ===== Bank statement reader (shared by the Money tab and its tests) =====
   Input: the text pieces of each PDF page ({str, x, y}). Output: rows {date, dir, amount, balance, text, party, ref}.
   Works on most Indian bank PDFs (HDFC, SBI, ICICI, Axis, Federal, Kotak…): a row starts with a date, the last amount
   on the row is the balance, and "money out / money in" is read from the column headers or from how the balance moved. */
const MP_MON={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};
function mpDate(s){
  s=String(s||'').trim();let m;
  const y4=y=>(y.length===2?'20'+y:y),p=n=>String(n).padStart(2,'0');
  if((m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)))return m[1]+'-'+p(m[2])+'-'+p(m[3]);
  if((m=s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2}|\d{4})$/)))return +m[2]>=1&&+m[2]<=12?y4(m[3])+'-'+p(m[2])+'-'+p(m[1]):null;
  if((m=s.match(/^(\d{1,2})[\s\-\/]([A-Za-z]{3})[a-z]*[\s\-\/,]+(\d{2}|\d{4})$/))&&MP_MON[m[2].toLowerCase()])return y4(m[3])+'-'+p(MP_MON[m[2].toLowerCase()])+'-'+p(m[1]);
  return null;
}
const MP_AMT=/^-?(?:\d{1,3}(?:,\d{2,3})+|\d+)\.\d{2}(?:\s*\(?(?:cr|dr)\)?)?$/i;
const mpNum=s=>Number(String(s).replace(/[^\d.\-]/g,''));
/* group pieces into lines (same y), left to right */
function mpLines(pages){
  const out=[];
  pages.forEach((items,pi)=>{
    const rows=[];
    items.filter(t=>String(t.str).trim()).forEach(t=>{let r=rows.find(r=>Math.abs(r.y-t.y)<3);if(!r){r={y:t.y,page:pi,items:[]};rows.push(r)}r.items.push({str:String(t.str).trim(),x:t.x})});
    rows.sort((a,b)=>b.y-a.y).forEach(r=>{r.items.sort((a,b)=>a.x-b.x);
      /* join pieces that a PDF split inside one word or number, e.g. "1,23" + "4.00" */
      const it=[];r.items.forEach(t=>{const l=it[it.length-1];if(l&&/[\d,]$/.test(l.str)&&/^[\d,.]/.test(t.str)&&MP_AMT.test(l.str+t.str)&&!MP_AMT.test(l.str))l.str+=t.str;else it.push({...t})});
      r.items=it;r.text=it.map(t=>t.str).join(' ');out.push(r)});
  });
  return out;
}
const MP_STOP=/^(page \d|statement of account|statement summary|account summary|opening balance|closing balance|total|grand total|\*+ *end of|this is a (system|computer)|generated on|legends?\b)/i;
const MP_NOISE=new Set(['UPI','DR','CR','NEFT','IMPS','RTGS','TO','BY','TRANSFER','TRF','P2A','P2M','PAYMENT','FROM','MB','IB','INB','ACH','NACH','ECS','CMS','POS','ATM','UPIOUT','UPIIN','REV','SENT','RECEIVED','PAY','PAID','COLLECT','REQ','NA','NULL','OTHERS','YBL','OKAXIS','OKSBI','OKHDFCBANK','OKICICI','PAYTM','APL','IBL','AXL','HDFC','SBI','ICICI','AXIS','KOTAK','FEDERAL','BANK','LTD','LIMITED','PVT','INDIA','CHQ','VIA','SUP','ACC','REF','NO','MOB','ONLINE']);
function mpParty(t){
  const T=String(t||'').toUpperCase().replace(/\s+/g,' ');
  const m=T.match(/UPI\/(?:CR|DR)\/\d+\/([^\/]{2,})\//)||T.match(/IMPS-(?:CR|DR)\/([^\/]{2,})\//)||T.match(/(?:NEFT|RTGS)[\/\- ](?:CR|DR)?[\/\- ]?[A-Z0-9]*[\/\-]([A-Z][A-Z .]{2,})/);
  if(m){const w=m[1].trim().split(' ').filter(x=>x&&!MP_NOISE.has(x)&&!/\d/.test(x));if(w.join('').length>=2)return w.join(' ').slice(0,40).toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase())}
  const parts=String(t||'').toUpperCase().split(/[\/\-:|*]+|\s{2,}/).map(s=>s.trim()).filter(Boolean);
  for(const p of parts){
    if(p.includes('@')||/^[\d\s]+$/.test(p))continue;
    const w=p.split(/\s+/).filter(x=>!MP_NOISE.has(x)&&!/\d/.test(x)&&!/^X+$/.test(x)&&x.length>1);
    if(w.join('').length>=3)return w.join(' ').replace(/\b\w/g,c=>c).slice(0,40).toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase());
  }
  return '';
}
function mpHash(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return (h>>>0).toString(36)}
function parseStatement(pages){
  const L=mpLines(pages);
  let xDr=null,xCr=null,opening=null;
  for(const r of L){
    const t=r.text.toLowerCase();
    if(xDr==null&&/(withdrawal|debit|dr\b)/.test(t)&&/(deposit|credit|cr\b)/.test(t)){
      r.items.forEach(i=>{const s=i.str.toLowerCase();if(/withdrawal|debit|^dr\b/.test(s))xDr=i.x;if(/deposit|credit|^cr\b/.test(s))xCr=i.x})}
    if(opening==null&&/opening balance/.test(t)){const a=r.items.filter(i=>MP_AMT.test(i.str));if(a.length)opening=mpNum(a[a.length-1].str)}
  }
  /* a row = a line that starts with a date. The other lines of the row sit either under it (most banks) or above it
     (Canara ePassbook). Both ways are tried; the one where UPI/CR and UPI/DR agree with money in / out wins. */
  const isHead=r=>/(withdrawal|debit)/i.test(r.text)&&/(deposit|credit)/i.test(r.text);
  const dateOf=r=>{const f=r.items[0]?r.items[0].str:'',two=r.items.length>1?f+' '+r.items[1].str:'',three=r.items.length>2?two+' '+r.items[2].str:'';return mpDate(f)||mpDate(two)||mpDate(three)};
  const below=[],above=[];let cur=null,pend=[];
  for(const r of L){
    const d=dateOf(r);
    if(d){cur={date:d,items:[...r.items]};below.push(cur);above.push({date:d,items:[...pend,...r.items]});pend=[];continue}
    if(MP_STOP.test(r.text)||isHead(r)){cur=null;pend=[];continue}
    if(cur&&r.items.filter(i=>MP_AMT.test(i.str)).length>=2){cur=null;pend=[];continue}
    pend.push(...r.items);
    if(cur)cur.items.push(...r.items);
  }
  const build=blocks=>{
    const rows=[];let prev=opening;
    for(const b of blocks){
      const amts=b.items.filter(i=>MP_AMT.test(i.str));
      if(!amts.length)continue;
      let bal=null,tx;
      if(amts.length>=2){const last=amts.reduce((a,c)=>c.x>a.x?c:a);bal=mpNum(last.str);tx=amts.filter(a=>a!==last&&mpNum(a.str)!==0)}
      else tx=amts;
      if(!tx.length)continue;
      const a=tx[tx.length-1],amt=Math.abs(mpNum(a.str));
      if(!(amt>0))continue;
      let dir=null;
      if(prev!=null&&bal!=null){if(Math.abs(prev-amt-bal)<0.02)dir='out';else if(Math.abs(prev+amt-bal)<0.02)dir='in'}
      if(!dir&&xDr!=null&&xCr!=null)dir=Math.abs(a.x-xDr)<=Math.abs(a.x-xCr)?'out':'in';
      if(!dir&&/\bcr\b/i.test(a.str))dir='in';
      if(!dir&&/\bdr\b/i.test(a.str))dir='out';
      if(!dir)dir='out';
      const words=b.items.filter(i=>!MP_AMT.test(i.str)&&!mpDate(i.str)).map(i=>i.str);
      while(words.length&&mpDate(words.slice(0,2).join(' ')))words.splice(0,2);
      while(words.length&&mpDate(words.slice(0,3).join(' ')))words.splice(0,3);
      const text=words.join(' ').replace(/\s+/g,' ').trim().slice(0,300);
      rows.push({date:b.date,dir,amount:amt,balance:bal,text,party:mpParty(text)});
      if(bal!=null)prev=bal;
    }
    return rows;
  };
  const score=rows=>rows.reduce((s,r)=>{const m=r.text.toUpperCase().match(/(?:^|[\/\-\s])(CR|DR)(?=[\/\-\s])/);return m?s+((m[1]==='CR')===(r.dir==='in')?1:-1):s},0);
  const rb=build(below),ra=build(above);
  const rows=score(ra)>score(rb)?ra:rb;
  const seen={};
  rows.forEach(r=>{const k=r.date+'|'+r.dir+'|'+r.amount+'|'+(r.balance==null?'|'+r.text:r.balance);   /* balance makes a row unique, so a better reading of the same PDF later still matches */seen[k]=(seen[k]||0)+1;r.ref=mpHash(k)+'-'+seen[k]});
  return rows;
}

/* ===== Pasted text (Dec 2026): statement rows copied from a PDF / bank app, or bank SMS forwarded on WhatsApp =====
   1) table text: each line becomes PDF-like pieces (column = position in the line) and goes through parseStatement.
   2) bank messages: "Rs 500.00 debited from A/c XX1234 on 18-12-26 to VPA abc@ybl … Avl Bal Rs 1,234.00".
   The reading that finds more rows wins. */
const MP_WA=/^\s*\[?\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4},?\s+\d{1,2}[:.]\d{2}(?:[:.]\d{2})?\s*(?:[ap]\.?\s?m\.?)?\]?\s*(?:-\s*)?[^:\n]{1,40}:\s*/i;
function mpTextTable(text){
  const lines=String(text||'').replace(/\r/g,'').split('\n').map(l=>l.replace(MP_WA,'').replace(/\u00a0/g,' '));
  const items=[];let y=100000;
  lines.forEach(l=>{if(!l.trim())return;y-=12;
    const re=/\t|\s{2,}/.test(l)?/[^\t]+?(?=\t|\s{2,}|$)/g:/\S+/g;let m;
    while((m=re.exec(l))){const s=m[0].trim();if(s)items.push({str:s,x:m.index*6,y})}});
  return items.length?parseStatement([items]):[];
}
function mpSmsDate(s){
  const m=s.match(/\b(\d{1,2}[\/\-.](?:\d{1,2}|[A-Za-z]{3})[\/\-.]\d{2,4})\b/)||s.match(/\b(\d{1,2}\s[A-Za-z]{3}[a-z]*,?\s\d{2,4})\b/)||s.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  return m?mpDate(m[1].replace(/\s+/g,' ').replace(',','')):null;
}
function mpTextSms(text,fallbackDate){
  const T=String(text||'').replace(/\r/g,'');
  /* one message = one WhatsApp line (with its continuation lines) or one paragraph */
  const msgs=[];let cur=null;
  const starts=l=>/(?:rs\.?|inr|₹)\s*[\d,]+/i.test(l)&&/(debited|credited|withdrawn|deposited|sent|received|paid|spent)/i.test(l);
  T.split('\n').forEach(l=>{const wa=MP_WA.test(l);if(wa||!l.trim()||!cur||starts(l)){if(cur)msgs.push(cur);cur=l.trim()?{date:wa?mpSmsDate(l.match(MP_WA)[0]):null,text:l.replace(MP_WA,'').trim()}:null}else cur.text+=' '+l.trim()});
  if(cur)msgs.push(cur);
  const rows=[];
  msgs.forEach(g=>{const t=g.text.replace(/\s+/g,' ');
    const am=t.match(/(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i);if(!am)return;
    const amt=mpNum(am[1]);if(!(amt>0))return;
    let dir=null;
    if(/\b(debited|debit|withdrawn|sent|paid|spent|transferred to|dr\b)/i.test(t))dir='out';
    if(/\b(credited|credit|received|deposited|cr\b)/i.test(t)&&(!dir||t.search(/credited|received|deposited/i)<t.search(/debited|sent|paid|withdrawn/i)))dir='in';
    if(!dir)return;
    const bm=t.match(/(?:avl\.?|avail(?:able)?|a\/c|clear|total)?\s*bal(?:ance)?\.?\s*(?:is|:)?\s*(?:rs\.?|inr|₹)?\s*(-?[\d,]+\.\d{2})/i);
    const date=mpSmsDate(t)||g.date||fallbackDate;if(!date)return;
    const END='(?=\\s+(?:on|ref|upi|via|a\\/c|avl|bal|if|not|for)\\b|[.,;(]|$)',BAD=/^(your|a\/c|ac|account|upi|vpa|the|you)\b/i;
    const tries=(dir==='in'?['from','by(?:\\s+upi)?(?:\\s+from)?','vpa','to']:['vpa','to','towards','at','info[:\\s]']).map(w=>new RegExp('\\b'+w+'\\s+([A-Za-z][A-Za-z0-9 .&@\\-]{1,40}?)'+END,'i'));
    let pm=null;for(const re of tries){const x=t.match(re);if(x&&!BAD.test(x[1].trim())){pm=x;break}}
    const rf=t.match(/(?:ref(?:erence)?(?:\s*no)?|utr|upi(?:\s*ref)?)\.?\s*[:#]?\s*(\d{9,})/i);
    rows.push({date,dir,amount:amt,balance:bm?mpNum(bm[1]):null,text:t.slice(0,300),party:pm?pm[1].replace(/@.*/,'').trim().slice(0,40).toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase()):mpParty(t),upi:rf?rf[1]:''});
  });
  const seen={};
  rows.forEach(r=>{const k=r.upi?'upi|'+r.upi:r.date+'|'+r.dir+'|'+r.amount+'|'+(r.balance==null?'|'+r.text:r.balance);seen[k]=(seen[k]||0)+1;r.ref=mpHash(k)+'-'+seen[k];delete r.upi});
  return rows;
}
function parseStatementText(text,fallbackDate){
  const a=mpTextTable(text),b=mpTextSms(text,fallbackDate);
  return b.length>a.length?b:a;
}

/* ===== Couplo Money add-on START (ERP: expenses, bank statements, profit) - built from tools/money-addon.js + tools/money-parse.js ===== */
/* Who: the owner, and staff whose "Money" tab is ticked in Staff. Data sits in the same secure database as Stock.
   A bank statement PDF is opened here in the browser with the password typed each time; the password and the PDF are
   never saved or sent anywhere. Only the rows (date, amount, details) are sent. */
const MON_GRP={A:'Money in',B:'Stock & production',C:'Salary',D:'Ads & content',E:'Common expense',F:'Gold loan',X:'Owner personal',T:'Transfers between own accounts'};
let MNY={ym:null,data:null,view:'sum',filter:'all',acc:'',busy:false,preview:null};
const mnyRange=ym=>{const [y,m]=ym.split('-').map(Number),last=new Date(y,m,0).getDate();return{from:maxD(ym+'-01',CASH_START),to:ym+'-'+String(last).padStart(2,'0')}};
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
  if(adminView==='expense'){expDraw();return}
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
  groups.forEach(g=>{box.append(el('div',{style:'font-size:12px;color:var(--muted);font-weight:600',text:payName(g)}),
    el('div',{style:'display:flex;flex-wrap:wrap;gap:6px'},...cats.filter(c=>c.grp===g).map(c=>el('button',{type:'button',text:c.name,
      style:`font:600 13px var(--f-body);padding:8px 12px;border-radius:999px;cursor:pointer;border:1px solid ${c.id===cur?'var(--accent)':'var(--line)'};background:${c.id===cur?'var(--accent)':'var(--surface)'};color:${c.id===cur?'var(--accent-ink)':'var(--ink)'}`,
      onclick:()=>onPick(c.id)}))))});
  if(!mgrAccess){const w=el('div'),add=()=>w.replaceChildren(el('button',{type:'button',class:'btn',style:'border-style:dashed;padding:8px 14px;font-size:13px',text:'+ New category',onclick:()=>
    w.replaceChildren(el('div',{style:'border:1px solid var(--line);border-radius:12px;padding:12px;color:var(--ink)'},mnyCatForm(null,dir,id=>onPick(id),add)))}));add();box.append(w)}
  return box;
}
function mnyEntrySheet(e,pre){
  const bank=e&&e.source==='statement',isNew=!e;
  const st={dir:e?e.dir:'out',cat:e?e.category_id:(pre&&pre.cat)||null,acc:e?e.account_id:(MNY.data.accounts.find(a=>a.active)||{}).id||null};
  const inp=(v,type,ph)=>el('input',{type:type||'text',value:v==null?'':v,placeholder:ph||'',style:'width:100%;box-sizing:border-box;padding:12px;border-radius:12px;border:1px solid var(--line);font:16px var(--f-body);background:var(--surface);color:var(--ink)'});
  const amt=inp(e?e.amount:'','number','₹ Amount');amt.inputMode='decimal';
  const dt=inp(e?e.txn_date:ymd(new Date()),'date');
  const party=inp(e?e.party:'','text',st.dir==='in'?'Received from':'Paid to (shop / person)');
  const note=inp(e?e.note:(pre&&pre.note)||'','text','What was it for? e.g. Boots 50 pcs, Jaseera salary');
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
  const todo=days.filter(d=>d>=CASH_START&&by[d]>=1);if(!todo.length)return;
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
  const have=new Set(rows.map(r=>r.date)),miss=Object.keys(L.day).filter(d=>d>=CASH_START&&!have.has(d)&&L.day[d]>=1).sort();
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
/* ===== Couplo Invoice add-on (built from tools/invoice-addon.js) =====
   One picture per order, made on the phone: Couplo logo for premium, "Print & Trend" for affordable-only orders.
   Not a GST tax invoice (Couplo is not GST registered). Share straight to WhatsApp, or save it. */
const INV_W=1080;
function invLoadImg(src){return new Promise(ok=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>ok(null);i.src=src})}
async function invoicePng(o){
  const items=(itemsOf(o).length?itemsOf(o):[{product:o.product,qty:+o.qty||1,amount:+o.amount||0,type:o.type}]).map(x=>({product:x.product,qty:+x.qty||1,amount:+x.amount||0,type:x.type||o.type}));
  const premium=items.some(x=>x.type!=='affordable');
  const cod=o.payment==='cod',sub=items.reduce((a,x)=>a+x.amount,0),disc=Math.max(0,+o.discount||0),fee=codFee(o),tot=sub-disc+fee,adv=Math.max(0,+o.advance||0);
  const bal=Math.max(0,tot-adv);
  const rows=items.length,H=820+rows*70+(disc?60:0)+(cod?120:0);
  const c=document.createElement('canvas');c.width=INV_W;c.height=H;const g=c.getContext('2d');
  const ink='#2b1a33',muted='#6b6170',plum=premium?'#541f50':'#0f5c5c',line='#e6e0e8';
  g.fillStyle='#fff';g.fillRect(0,0,INV_W,H);
  g.fillStyle=plum;g.fillRect(0,0,INV_W,14);
  let y=60;
  if(premium){const lg=await invLoadImg('icons/logo.png')||await invLoadImg('../icons/logo.png');
    if(lg){const w=420,h=w*lg.height/lg.width;g.drawImage(lg,60,y,w,h);y+=h}else{g.fillStyle=plum;g.font='700 64px Georgia,serif';g.fillText('COUPLO',60,y+60);y+=80}}
  else{g.fillStyle=plum;g.font='800 62px system-ui,sans-serif';g.fillText('Print & Trend',60,y+56);y+=76}
  g.fillStyle=muted;g.font='26px system-ui,sans-serif';
  g.fillText(premium?'Couplo Design Studio · Vengara, Malappuram':'Customised baby sets',60,y+40);
  if(premium)g.fillText('couplobabyset.in · @couplo.babyset',60,y+76);
  g.textAlign='right';g.fillStyle=ink;g.font='700 44px system-ui,sans-serif';g.fillText('INVOICE',INV_W-60,100);
  g.font='28px system-ui,sans-serif';g.fillStyle=muted;
  g.fillText('No. '+(o.orderNo||'—'),INV_W-60,145);g.fillText(new Date((o.date||ymd(new Date())).slice(0,10)+'T00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}),INV_W-60,182);g.textAlign='left';
  y=Math.max(y+110,250);
  g.fillStyle='#f6f2f7';g.fillRect(60,y,INV_W-120,110);g.fillStyle=muted;g.font='24px system-ui,sans-serif';g.fillText('Bill to',84,y+38);
  g.fillStyle=ink;g.font='600 32px system-ui,sans-serif';g.fillText(String(o.customer||'Customer').slice(0,40),84,y+80);
  g.textAlign='right';g.font='28px system-ui,sans-serif';g.fillText([o.phone,o.district].filter(Boolean).join(' · ').slice(0,40),INV_W-84,y+80);g.textAlign='left';
  y+=160;
  g.fillStyle=muted;g.font='600 24px system-ui,sans-serif';g.fillText('ITEM',60,y);g.textAlign='right';g.fillText('QTY',760,y);g.fillText('AMOUNT',INV_W-60,y);g.textAlign='left';
  y+=20;g.fillStyle=line;g.fillRect(60,y,INV_W-120,2);
  items.forEach(x=>{y+=56;g.fillStyle=ink;g.font='30px system-ui,sans-serif';g.fillText(String(x.product).slice(0,34),60,y);
    g.textAlign='right';g.fillText(String(x.qty),760,y);g.fillText(rs(x.amount),INV_W-60,y);g.textAlign='left';y+=14;g.fillStyle=line;g.fillRect(60,y,INV_W-120,1)});
  const line2=(l,v,bold,col)=>{y+=56;g.fillStyle=col||ink;g.font=(bold?'700 ':'')+'32px system-ui,sans-serif';g.fillText(l,520,y);g.textAlign='right';g.fillText(v,INV_W-60,y);g.textAlign='left'};
  y+=10;line2('Subtotal',rs(sub));
  if(disc)line2('Discount','− '+rs(disc),false,'#1e7e4a');
  if(fee)line2('COD charge','+ ₹100');
  line2('Total',rs(tot),true);
  line2('Advance paid',rs(adv),false,'#1e7e4a');
  line2(cod?'Balance (COD)':'Balance to pay',rs(bal),true,bal?'#b3261e':'#1e7e4a');
  if(cod){y+=46;g.fillStyle=muted;g.font='24px system-ui,sans-serif';g.fillText('Cash on delivery: pay the balance to India Post when the parcel arrives.',60,y)}
  y=H-70;g.fillStyle=muted;g.font='24px system-ui,sans-serif';g.textAlign='center';
  g.fillText('Thank you for your order! · This is not a GST invoice.',INV_W/2,y);g.textAlign='left';
  g.fillStyle=plum;g.fillRect(0,H-14,INV_W,14);
  return await new Promise(ok=>c.toBlob(ok,'image/png'));
}
async function shareInvoice(o){
  try{
    const blob=await invoicePng(o),name='Invoice_'+(o.orderNo||'order')+'.png',file=new File([blob],name,{type:'image/png'});
    if(navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file],title:'Invoice '+(o.orderNo||'')});return}
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),4000);toast('Invoice saved. Send it on WhatsApp.');
  }catch(e){if(e&&e.name==='AbortError')return;toast('Could not make the invoice: '+e.message)}
}
/* ===== Couplo Invoice add-on END ===== */
/* ===== Couplo product picker (built into orderForm of the test copy by tools/make-test.py) =====
   Tap a category → tap the product (price shows) → add-ons (bows, mittens, hair band, leg socks) → "Add".
   Each pick becomes normal order lines, so saving, stock and invoice work as before.
   Price comes from Products (owner sets it); if none is set there, the price below is used. 0 = staff types it. */
const PICK_CAT=[
  {k:'prem',label:'Premium romber',type:'premium',add:['bows','mittens','hairband'],items:[['HALF ROMBER',899,'Romber + cap + boots + mittens'],['FULL ROMBER',999,'Romber + cap'],['PANT TYPE ROMBER',999,'Romber + cap + boots']]},
  {k:'hand',label:'Hand work',type:'premium',add:['bows','hairband'],items:[['HALF ROMBER HAND WORK',1800],['FULL ROMBER HAND WORK',1800],['PANT TYPE HAND WORK',1800]]},
  {k:'aff',label:'Affordable',type:'affordable',add:['bows'],items:[['HALF ROMBER (S)',650],['HALF ROMBER (M)',650],['FULL ROMBER (S)',750],['FULL ROMBER (M)',750]]},
  {k:'skirt',label:'Skirt & Frock',type:'premium',add:['legsocks','bows','hairband'],items:[['PLAIN SKIRT',1350],['FRILL SKIRT',1470],['LAYER SKIRT',1510],['FROCK',0]]},
  {k:'tee',label:'T-shirt & Shorts',type:'premium',add:['shorts','bows'],items:[['T SHIRT 6-12M',499],['T SHIRT 1-2Y',499],['T SHIRT 3-4Y',499],['T SHIRT 4-5Y',499],['T SHIRT 5-6Y',549],['T SHIRT 7-8Y',549],['T SHIRT 9-10Y',549]]},
  {k:'more',label:'Accessories',type:'auto',add:[],items:[['TURKEY',300],['CAP PREMIUM',0],['MITTENS',50,'Hand socks, extra pair'],['HAIR BAND',180],['LEG SOCKS',150]]},
  /* charges that change per customer: staff types the price agreed with the customer */
  {k:'print',label:'Printing & extra',type:'auto',add:[],items:[['EXTRA PRINTING',0,'Extra name / design on our product'],['PRINTING SERVICE',0,"Printing on the customer's own cloth"],['__OTHER',0,'Anything else: type the name']]}];
const PICK_ADD={mittens:['MITTENS',50],hairband:['HAIR BAND',180],legsocks:['LEG SOCKS',150]};
/* T-shirt + shorts (was "Codset"): two shorts sizes, any of them with any T-shirt (a small 5-year-old can take Big, or Small).
   Price: SHORTS SMALL / SHORTS BIG in Products if the owner set it, else what makes T-shirt + shorts the codset price (₹750). */
const PICK_SHORTS=[['small','SHORTS SMALL','Small','6M–2Y','sh-small'],['big','SHORTS BIG','Big','2–5Y','sh-big']];
const bowPrice=n=>n>=6?50*n:60*n;
const BOW_COLOURS=['Red','Pink','Black','Gold','Green','Navy','Purple','Sky Blue','Lavender','Carbon Blue','Peach','Maroon','Coffee Brown','Pepsi Blue','Peacock','Yellow','Beetroot Red','Grey','Muddy Pink','White','Cream'];
function productPicker(ctx){
  /* ctx: {addLine, lines, showTotal, priceOf} from orderForm */
  const st={cat:null,item:null,bows:0,bowBy:{},mittens:false,hairband:false,legsocks:false,shorts:'',qty:1,amt:null,nm:null};
  /* the type of a charge line follows the order (so an Affordable order does not become Premium + Affordable) */
  const typeOf=c=>c.type==='auto'?((ctx.lines[0]&&ctx.lines[0].type)||'premium'):c.type;
  let addBtnEl=null;
  const box=el('div',{style:'display:grid;gap:8px;border:1px solid var(--line);border-radius:14px;padding:10px;background:var(--sunk)'});
  const priceFor=(name,type,def)=>ctx.priceOf(name,type)||def||0;
  const shortsPrice=nm=>{const sh=PICK_SHORTS.find(x=>x[0]===st.shorts)||PICK_SHORTS[0],own=ctx.priceOf(sh[1],'premium');if(own)return own;
    const tee=priceFor(nm,'premium',499),young=/6-12M|1-2Y|3-4Y|4-5Y/.test(nm),set=ctx.priceOf(nm.replace('T SHIRT','CODSET'),'premium')||750;return young&&set>tee?set-tee:251};
  const chip=(on,t,f,sub)=>el('button',{type:'button',onclick:f,style:`text-align:left;font:600 14px var(--f-body);padding:9px 12px;border-radius:12px;cursor:pointer;border:1px solid ${on?'var(--accent)':'var(--line)'};background:${on?'var(--accent)':'var(--surface)'};color:${on?'var(--accent-ink)':'var(--ink)'}`},
    el('div',{text:t}),sub?el('div',{style:'font-size:12px;font-weight:500;opacity:.8',text:sub}):'');
  const step=(label,val,set)=>el('div',{style:'display:flex;align-items:center;gap:8px'},el('span',{style:'flex:1;font-size:14px',text:label}),
    el('button',{type:'button',class:'btn',style:'padding:4px 12px',text:'−',onclick:()=>{set(Math.max(0,val-1));draw()}}),el('b',{class:'mono',style:'min-width:24px;text-align:center',text:String(val)}),
    el('button',{type:'button',class:'btn',style:'padding:4px 12px',text:'+',onclick:()=>{set(val+1);draw()}}));
  const tick=(label,on,set)=>el('label',{style:'display:flex;align-items:center;gap:10px;font-size:14px;cursor:pointer'},
    (()=>{const c=el('input',{type:'checkbox',style:'width:20px;height:20px;margin:0'});c.checked=on;c.onchange=()=>{set(c.checked);draw()};return c})(),label);
  const pickLines=()=>{const c=PICK_CAT.find(c=>c.k===st.cat);if(!c||!st.item)return[];
    const [nm0,def]=st.item,ty=typeOf(c);const legs=st.legsocks&&c.add.includes('legsocks')&&nm0!=='FROCK';
    const base0=priceFor(nm0,ty,def),typed=!base0&&!legs?Math.max(0,Number(st.amt&&st.amt.value)||0):0;
    const name=nm0==='__OTHER'?pkey(st.nm&&st.nm.value):legs?nm0+' SET':nm0,base=base0||typed,unit=legs?(priceFor(name,ty,0)||(base?base+150:0)):base;
    const L=[{product:name,type:ty,qty:st.qty,amount:unit*st.qty,fixed:unit,free:!!typed}];
    const nb=Object.values(st.bowBy).reduce((a,n)=>a+n,0),rate=nb>=6?50:60;
    Object.keys(st.bowBy).filter(k=>st.bowBy[k]>0).forEach(k=>L.push({product:'BOW '+k.toUpperCase(),type:c.type,qty:st.bowBy[k],amount:rate*st.bowBy[k],fixed:rate}));
    if(st.shorts&&c.add.includes('shorts')){const u=shortsPrice(nm0);L.push({product:PICK_SHORTS.find(x=>x[0]===st.shorts)[1],type:ty,qty:st.qty,amount:u*st.qty,fixed:u})}
    if(st.mittens&&c.add.includes('mittens')&&nm0==='FULL ROMBER')L.push({product:'MITTENS',type:c.type,qty:st.qty,amount:priceFor('MITTENS',c.type,50)*st.qty,fixed:priceFor('MITTENS',c.type,50)});
    if(st.hairband&&c.add.includes('hairband'))L.push({product:'HAIR BAND',type:c.type,qty:1,amount:priceFor('HAIR BAND',c.type,180),fixed:priceFor('HAIR BAND',c.type,180)});
    return L};
  function draw(){
    const c=PICK_CAT.find(c=>c.k===st.cat);
    const kids=[el('b',{style:'font-size:14px',text:'Add a product'}),
      el('div',{style:'display:flex;gap:6px;flex-wrap:wrap'},...PICK_CAT.map(x=>chip(st.cat===x.k,x.label,()=>{st.cat=st.cat===x.k?null:x.k;st.item=null;st.bows=0;st.bowBy={};st.mittens=st.hairband=st.legsocks=false;st.shorts='';st.qty=1;draw()})))];
    if(c){
      kids.push(el('div',{style:'display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:6px'},...c.items.map(it=>{const p=priceFor(it[0],typeOf(c),it[1]);
        return chip(st.item&&st.item[0]===it[0],it[0]==='__OTHER'?'OTHER':it[0],()=>{st.item=it;st.amt=st.nm=null;draw()},(p?rs(p):'Type price')+(it[2]?' · '+it[2]:''))})));
      if(st.item){
        const ad=el('div',{style:'display:grid;gap:8px;background:var(--surface);border-radius:12px;padding:10px'});
        ad.append(step('Qty',st.qty,v=>st.qty=Math.max(1,v)));
        /* no fixed price: type the price agreed with the customer (the boxes are kept, so the keyboard stays open) */
        if(!priceFor(st.item[0],typeOf(c),st.item[1])){const fs='width:100%;box-sizing:border-box;padding:10px;border-radius:10px;border:1px solid var(--line);font:16px var(--f-body);background:var(--surface);color:var(--ink)';
          if(st.item[0]==='__OTHER'){if(!st.nm)st.nm=el('input',{type:'text',placeholder:'What is it? e.g. GIFT BOX',autocomplete:'off',style:fs+';text-transform:uppercase',oninput:()=>upd()});ad.append(el('label',{style:'display:grid;gap:4px;font-size:13px;font-weight:600'},'Name',st.nm))}
          if(!st.amt)st.amt=el('input',{type:'number',inputmode:'numeric',min:'0',placeholder:'₹ agreed with the customer',style:fs,oninput:()=>upd()});
          ad.append(el('label',{style:'display:grid;gap:4px;font-size:13px;font-weight:600'},'Price for one ₹',st.amt))}
        if(c.add.includes('legsocks')&&st.item[0]!=='FROCK')ad.append(tick('With leg socks (full set, +₹150)',st.legsocks,v=>st.legsocks=v));
        if(c.add.includes('shorts')){const left=id=>STK&&STK[id]!=null?' · '+Math.max(0,STK[id])+' left':'',u=shortsPrice(st.item[0]);
          ad.append(el('div',{style:'display:grid;gap:6px'},el('span',{style:'font-size:14px',text:'Shorts: tap only if needed (+'+rs(u)+')'}),
            el('div',{style:'display:grid;grid-template-columns:repeat(2,1fr);gap:6px'},
              ...PICK_SHORTS.map(x=>chip(st.shorts===x[0],x[2],()=>{st.shorts=st.shorts===x[0]?'':x[0];draw()},x[3]+left(x[4]))))))}
        if(c.add.includes('bows')){const nb=Object.values(st.bowBy).reduce((a,n)=>a+n,0),max=c.k==='hand'?7:c.k==='aff'?99:6,full=nb>=max;
          /* tap a colour = +1 (up to the set's limit); the − next to a picked colour takes one away; Clear empties all */
          ad.append(el('div',{style:'display:grid;gap:6px'},
            el('div',{style:'display:flex;justify-content:space-between;align-items:center;font-size:14px'},el('span',{text:'Bows: tap a colour to add one'+(nb?' · '+nb+(max<99?' of '+max:'')+' · '+rs(bowPrice(nb)):'')}),
              nb?el('button',{type:'button',class:'btn',style:'padding:6px 12px;font-size:13px',text:'Clear all',onclick:()=>{st.bowBy={};draw()}}):''),
            el('div',{style:'display:flex;flex-wrap:wrap;gap:6px'},...BOW_COLOURS.map(k=>{const n=st.bowBy[k]||0;
              const add=el('button',{type:'button',onclick:()=>{if(full){toast('Maximum '+max+' bows for this set');return}st.bowBy[k]=n+1;draw()},oncontextmenu:e=>{e.preventDefault();if(n)st.bowBy[k]=n-1;draw()},
                style:`font:600 13px var(--f-body);padding:8px 11px;border-radius:999px;cursor:pointer;border:1px solid ${n?'var(--accent)':'var(--line)'};background:${n?'var(--accent)':'var(--surface)'};color:${n?'var(--accent-ink)':'var(--ink)'};opacity:${full&&!n?'.45':'1'}`,
                text:k+(n?' × '+n:'')});
              return n?el('span',{style:'display:inline-flex;align-items:center;gap:3px'},add,el('button',{type:'button','aria-label':'One less '+k,onclick:()=>{st.bowBy[k]=n-1;draw()},
                style:'font:700 16px var(--f-body);width:32px;height:32px;border-radius:50%;border:1px solid var(--line);background:var(--surface);color:var(--ink);cursor:pointer',text:'−'})):add})),
            el('span',{class:'hint',style:'font-size:12px',text:(max<99?'Up to '+max+' bows for this set. ':'')+'Tap − to take one away. 1–5 bows ₹60 each · 6 or more ₹50 each.'})))}
        if(c.add.includes('mittens')&&st.item[0]==='FULL ROMBER')ad.append(tick('Mittens (+₹50)',st.mittens,v=>st.mittens=v));
        if(c.add.includes('hairband'))ad.append(tick('Hair band (+₹180)',st.hairband,v=>st.hairband=v));
        kids.push(ad);
        const L=pickLines(),sum=L.reduce((a,x)=>a+x.amount,0);
        kids.push(addBtnEl=el('button',{class:'btn primary',type:'button',text:'Add to order'+(sum?' · '+rs(sum):''),onclick:()=>{
          const L=pickLines();
          if(!L[0].product){toast('Type the name');st.nm&&st.nm.focus();return}
          if(!L[0].amount&&L[0].free!==undefined&&st.amt){toast('Type the price');st.amt.focus();return}
          L.forEach(x=>{const empty=ctx.lines.find(r=>!r.pr.value&&!(r.other&&r.other.value));
            if(empty){empty.box.remove();ctx.lines.splice(ctx.lines.indexOf(empty),1)}
            ctx.addLine({product:x.product,type:x.type,qty:x.qty,amount:x.amount||''});
            const r=ctx.lines[ctx.lines.length-1];compactLine(r,x)});
          st.item=null;st.bows=0;st.bowBy={};st.mittens=st.hairband=st.legsocks=false;st.shorts='';st.qty=1;st.amt=st.nm=null;ctx.showTotal();draw()}}));
      }
    }
    box.replaceChildren(...kids);
  }
  function upd(){if(!addBtnEl)return;const s=pickLines().reduce((a,x)=>a+x.amount,0);addBtnEl.textContent='Add to order'+(s?' · '+rs(s):'')}
  /* a picked line shows like an invoice row: name · qty · ₹ · ✕ (price locked for staff when known) */
  function compactLine(r,x){
    const lock=!!(x.fixed&&x.fixed!==0)&&!x.free&&!!mgrAccess,unit=x.fixed>0?x.fixed:0;r.compact=true;
    r.am.readOnly=lock;r.am.style.cssText='width:96px;text-align:right'+(lock?';background:var(--sunk)':'');
    r.qt.style.cssText='width:56px;text-align:center';
    r.qt.oninput=()=>{const q=Math.max(1,Number(r.qt.value)||1);if(unit)r.am.value=unit*q;ctx.showTotal()};
    const rm=el('button',{type:'button',class:'btn',style:'padding:6px 10px',text:'✕',onclick:()=>{ctx.lines.splice(ctx.lines.indexOf(r),1);r.box.remove();ctx.showTotal()}});
    r.box.replaceChildren(el('div',{style:'display:flex;align-items:center;gap:8px'},
      el('div',{style:'flex:1;min-width:0'},el('div',{style:'font-weight:600;font-size:14px',text:x.product}),
        el('div',{style:'font-size:12px;color:var(--muted)',text:x.type==='affordable'?'Affordable':'Premium'})),
      r.qt,r.am,rm),el('div',{hidden:true},r.pr,r.other,r.tyBox));
    r.box.style.padding='8px 10px';
  }
  draw();
  /* lines already in the order (editing): show them the same short way */
  setTimeout(()=>ctx.lines.forEach(r=>{if(r.compact)return;const nm=r.pr.value==='__other'?pkey(r.other.value):r.pr.value;if(!nm)return;
    const q=Math.max(1,Number(r.qt.value)||1),fx=ctx.priceOf(nm,r.type);compactLine(r,{product:nm,type:r.type,fixed:fx||Math.round((Number(r.am.value)||0)/q),free:!fx})}),0);
  return box;
}
/* ===== Couplo Money block END ===== */
/* ===== Couplo Target Plan START (tools/target-addon.js, put in by tools/add-target.py) ===== */
/* 🎯 Target Plan (owner only): the month's target broken into weeks and days — orders, leads, follow-ups, ad budget, engagement.
   What is left is spread again every morning. Orders over working days (no Sundays / holidays), leads and ads over all days.
   Order target: Arena settings. Conversion, order value and cost per lead: the app's own last 30 days, or the owner's own numbers. */
/* what each ₹100 of ad spend brought: Meta "print and trend", the three WhatsApp campaigns, 28 days till 22 Dec 2026 */
const TP_META={views:4030,eng:716,clicks:25};
let tpSpan='day',tpView='plan',tpMoreOpen=false;
/* 👥 Sales staff: which days are shown. k: 'd30' (till yesterday), 'month', 'week' (Mon–Sun, like the weekly prize) or 'day'; at = any day inside it ('' = now); m = the month picked at the top */
let tpPer={k:'d30',at:'',m:''};
const tpVs=d=>d>0?'▲ '+d+' more than ':d<0?'▼ '+(-d)+' fewer than ':'Same as ';
function tpRange(k,at){
  const td=todayStr,sh=(d,n)=>{const x=new Date(d+'T12:00:00');x.setDate(x.getDate()+n);return ymd(x)},len=(a,b)=>Math.round((new Date(b)-new Date(a))/864e5)+1,wd=d=>DAYS[new Date(d+'T12:00:00').getDay()].slice(0,3);
  if(k==='d30')return{k,from:sh(td,-30),to:sh(td,-1),p0:sh(td,-60),p1:sh(td,-31),than:'30 days before',name:'last 30 days',now:true,days:30,end:sh(td,-1)};
  at=!at||at>td?td:at;let from,end,p0,pe,than,name;
  if(k==='month'){const m=at.slice(0,7),q=sh(m+'-01',-1).slice(0,7);from=m+'-01';end=ymd(monthDates(m).slice(-1)[0]);p0=q+'-01';pe=ymd(monthDates(q).slice(-1)[0]);name=monFull(m)}
  else if(k==='week'){from=sh(at,-((new Date(at+'T12:00:00').getDay()+6)%7));end=sh(from,6);p0=sh(from,-7);pe=sh(from,-1);name='week '+dm(from)+' to '+dm(end)}
  else{from=end=at;p0=sh(at,-1);for(let i=0;i<10&&isHoliday(p0);i++)p0=sh(p0,-1);pe=p0;name=(at===td?'today, ':'')+wd(at)+' '+dm(at)}
  /* not finished yet: compare with the same number of days before, not with the full month or week */
  const now=end>=td,to=now?td:end,n=len(from,to);let p1=now?sh(p0,n-1):pe;if(p1>pe)p1=pe;
  than=k==='day'?wd(p0)+' '+dm(p0):dm(p0)+' to '+dm(p1);
  return{k,from,to,end,p0,p1,than,name,now,days:n,prev:sh(from,-1),next:now?'':sh(end,1)};
}
const tpCfg=()=>{let c={};try{c=JSON.parse(LS.get('targetPlan')||'{}')||{}}catch(e){}return c};
/* settings live on this phone and, once the new Code.gs is in, in the sheet too (same on every phone; the newest save wins) */
let tpSync='';
function tpPut(o){const c=Object.assign(tpCfg(),o,{at:Date.now()});LS.set('targetPlan',JSON.stringify(c));call('planCfg',{adminPin,set:c}).then(()=>{tpSync='sheet'}).catch(()=>{tpSync='phone'});return c}
function tpPull(){if(tpSync)return;tpSync='…';call('planCfg',{adminPin}).then(j=>{tpSync='sheet';const a=j.cfg||{},b=tpCfg();if((a.at||0)>(b.at||0)){LS.set('targetPlan',JSON.stringify(a));if(adminView==='plan')renderAdmin()}else if(b.at||Object.keys(b).length)tpPut({})}).catch(()=>{tpSync='phone';if(adminView==='plan'&&tpView==='profit')renderAdmin()})}
function viewPlan(){
  tpPull();
  const m=adminMonth,td=todayStr,H=t=>el('h3',{text:'🎯 '+t});
  const tabs=el('div',{class:'seg',role:'group',style:'flex-wrap:wrap','aria-label':'Target Plan pages'},...[['plan','🎯 Plan'],['daily','📅 Daily cover'],['goal','🚀 Big goal'],['profit','💰 Profit'],['buy','🛒 Purchase prices'],['past','📖 Last month'],['staff','👥 Sales staff']].map(([v,t])=>el('button',{type:'button',style:'flex:1 1 40%',class:'segbtn'+(tpView===v?' on':''),'aria-pressed':String(tpView===v),text:t,onclick:()=>{tpView=v;renderAdmin()}})));
  if(tpView==='profit')return[tabs,...tpProfit()];
  if(tpView==='daily')return[tabs,...tpDaily()];
  if(tpView==='buy')return[tabs,...tpBuy()];
  if(tpView!=='plan')return[tabs,tpMore(tpView)];
  const box=el('div',{style:'display:flex;flex-direction:column;gap:12px'},el('div',{class:'panel'},H('Target Plan'),el('div',{class:'hint',text:'Working it out…'})));
  const shift=(ds,n)=>{const d=new Date(ds+'T12:00:00');d.setDate(d.getDate()+n);return ymd(d)};
  (async()=>{try{
    const pm=shift(m+'-01',-1).slice(0,7);
    const[A,P,C]=await Promise.all([call('arenaAdmin',{adminPin,day:m===td.slice(0,7)?td:ymd(monthDates(m).slice(-1)[0]),period:'month'}),
      rpCache[pm]||call('month',{adminPin,month:pm}).then(j=>rpCache[pm]=j),
      m===td.slice(0,7)?call('contentMonth',{adminPin,month:m}).catch(()=>null):null]);
    if(m!==adminMonth||adminView!=='plan'||tpView!=='plan')return;
    tpDraw(box,m,td,A,P,C,shift);
  }catch(e){box.replaceChildren(el('div',{class:'panel'},H('Target Plan'),el('div',{class:'hint',text:'Could not work it out: '+e.message})))}})();
  return[tabs,box];
}
function tpDraw(box,m,td,A,P,C,shift){
  const cfg=tpCfg(),save=o=>{tpPut(o);tpDraw(box,m,td,A,P,C,shift)};
  const cur=rpCache[m]||{sales:[],adspend:[],orders:adminOrders};
  const f1=x=>Math.round(x*10)/10,num=x=>Math.round(x).toLocaleString('en-IN'),sum=(a,f)=>a.reduce((t,x)=>t+(f(x)||0),0);
  const now=m===td.slice(0,7),orders=cur.orders||[],days=monthDates(m).map(ymd);
  const kpi=(v,l,sub)=>el('div',{class:'kpi'},el('span',{text:l}),el('b',{class:'mono',text:String(v)}),sub?el('small',{text:sub}):null);
  /* ---- the last 30 days (till yesterday) ---- */
  const wTo=now?shift(td,-1):days[days.length-1],wFrom=shift(wTo,-29),inW=r=>r.date>=wFrom&&r.date<=wTo;
  const R={L:sum([...(P.sales||[]),...(cur.sales||[])].filter(inW),r=>+r.leads),Sp:sum([...(P.adspend||[]),...(cur.adspend||[])].filter(inW),r=>+r.amount)};
  const ro=[...(P.orders||[]),...orders].filter(inW);R.O=ro.length;R.Am=sum(ro,o=>+o.amount);
  const auto={conv:R.L?R.O/R.L*100:0,aov:R.O?R.Am/R.O:0,cpl:R.L?R.Sp/R.L:0};
  const conv=(+cfg.conv||auto.conv)/100,aov=+cfg.aov||auto.aov,cpl=+cfg.cpl||auto.cpl;
  /* ---- target ---- */
  const bySales=cfg.mode==='sales',rev=+cfg.rev||(crmData&&crmData.cfg&&crmData.cfg.revTarget)||500000;
  const done=orders.length,sales=sum(orders,o=>+o.amount),before=orders.filter(o=>o.date<td).length,salesB=sum(orders.filter(o=>o.date<td),o=>+o.amount);
  const tgt=bySales?(aov?before+Math.ceil(Math.max(0,rev-salesB)/aov):0):A.team.monthTarget;
  const work=days.filter(d=>!isHoliday(d)),workLeft=now?work.filter(d=>d>=td):[],calLeft=now?days.filter(d=>d>=td):[];
  const left=Math.max(0,tgt-before),leadsLeft=conv?Math.ceil(left/conv):0;
  /* spread: always rounded up from today on, so the total is exactly what is left */
  const need={},lead={},spread=(o,ds,n)=>ds.forEach((d,i)=>o[d]=Math.ceil(n*(i+1)/ds.length)-Math.ceil(n*i/ds.length));
  spread(need,workLeft,left);spread(lead,calLeft,leadsLeft);
  const oDay=d=>orders.filter(o=>o.date===d).length,lDay=d=>sum((cur.sales||[]).filter(r=>r.date===d),r=>+r.leads);
  const parts=[];
  /* ---- 1. month ---- */
  const seg=(opts,on,fn,lbl)=>el('div',{class:'seg',role:'group','aria-label':lbl},...opts.map(([v,t])=>el('button',{type:'button',class:'segbtn'+(on===v?' on':''),'aria-pressed':String(on===v),text:t,onclick:()=>fn(v)})));
  const p7=[...Array(7)].map((_,i)=>shift(td,-7+i)),all=[...(P.orders||[]),...orders];
  const wd7=Math.max(1,p7.filter(d=>!isHoliday(d)).length),pace=all.filter(o=>p7.includes(o.date)).length/wd7,needDay=workLeft.length?left/workLeft.length:0;
  const shown=bySales?[sales,rev]:[done,tgt],over=shown[1]>0&&shown[0]>=shown[1],oNow=done-before;
  /* expected orders on a day at the last 7 days' speed (today: at least what already came) */
  const exp=d=>d===td?Math.max(isHoliday(d)?0:pace,oNow):isHoliday(d)?0:pace,fin=Math.round(before+sum(calLeft,exp));
  /* ---- a missed day: the plan of the whole month (same for every working day), what is behind, and over which days to make it up ---- */
  const PT=bySales?(aov?Math.ceil(rev/aov):0):tgt,plan={};spread(plan,work,PT);
  const big=now&&shown[0]<shown[1]&&pace>0&&needDay>pace*1.5,step=Math.ceil(pace*1.25),lastW=work.filter(d=>d<td).pop();   /* far behind: aim 25% above the present speed first */
  const gapAll=left-sum(workLeft,d=>plan[d]),gap=big?Math.max(0,lastW?step-oDay(lastW):0):Math.max(0,gapAll),base=d=>big?step:plan[d]||0;
  const sunD=shift(td,(7-new Date(td+'T12:00:00').getDay())%7),wkD=workLeft.filter(d=>d<=sunD),cDays={d3:workLeft.slice(0,3),week:wkD.length?wkD:workLeft.slice(0,1),month:workLeft};
  const best=Math.max(0,...days.concat(monthDates(shift(m+'-01',-1).slice(0,7)).map(ymd)).filter(d=>d>=wFrom&&d<td).map(d=>all.filter(o=>o.date===d).length));
  const cPlan=k=>{const x={};spread(x,cDays[k],gap);const g={};workLeft.forEach(d=>g[d]=base(d)+(x[d]||0));return{x,g,top:Math.max(0,...workLeft.map(d=>g[d]))}};
  const cK=['d3','week','month'],cMin=Math.min(...cK.map(k=>cPlan(k).top)),cAuto=cK.find(k=>cPlan(k).top<=Math.max(best,cMin)),cKey=cDays[cfg.catchup]?cfg.catchup:cAuto,cp=cPlan(cKey);
  if(now&&gap>0&&!big)workLeft.forEach(d=>need[d]=cp.g[d]);
  const more=[],say=(t,st)=>el('p',{style:'margin:0;font-size:16px;line-height:1.5'+(st?';'+st:''),text:t}),leftN=Math.max(0,tgt-done),goal=big?(cp.g[td]||0):(need[td]||0),scale=needDay?goal/needDay:1,todo=now?Math.max(0,goal-oNow):0;
  parts.push(el('div',{class:'panel',style:'border:2px solid var(--accent)'},el('h3',{text:'🎯 '+monFull(m)}),
    el('b',{style:'font-size:24px;line-height:1.25',text:bySales?rs(sales)+' of '+rs(rev):done+' of '+tgt+' orders done'}),bar(shown[0],shown[1],over?'var(--ok)':'var(--accent)'),
    over?say('🏆 Target reached. Everything from here is extra.','font-weight:600;color:var(--ok)'):now?say((bySales?rs(Math.max(0,rev-sales))+' (about '+leftN+' orders)':leftN+' orders')+' left, '+workLeft.length+' working day'+(workLeft.length===1?'':'s')+' left.'):say((bySales?rs(Math.max(0,rev-sales)):leftN+' orders')+' short of the target.'),
    now&&!over&&!isHoliday(td)?say(todo?'👉 Today: get '+goal+' orders'+(oNow?' ('+todo+' more)':'')+'.':'✅ Today is done ('+oNow+' orders).','font-size:19px;font-weight:700'):null,
    big?say('The full target needs '+Math.ceil(needDay)+' a day and we get '+f1(pace)+' now. That is too far for one day, so go up step by step.','font-size:14px;color:var(--muted)'):null));
  more.push(el('div',{class:'panel'},el('h3',{text:'Count the target by'}),seg([['orders','Orders'],['sales','Sales ₹']],bySales?'sales':'orders',v=>save({mode:v}),'Plan by')));
  if(now&&!over&&PT&&workLeft.length)parts.push(tpCatch({td,days,work,workLeft,plan,oDay,big,step,gap,gapAll,cDays,cKey,cAuto,cp,best,conv,cpl,aov,pace,before,tgt,PT,A,lastW,save,
    open7:sum((P.sales||[]).concat(cur.sales||[]).filter(r=>p7.includes(r.date)),r=>+r.leads)-(ids=>all.filter(o=>p7.includes(o.date)&&ids.has(o.staffId)).length)(new Set((cur.sales||[]).filter(r=>+r.leads).map(r=>r.staffId))),m}));
  if(now){
    /* ---- where we will end: this week and this month ---- */
    const wEnd=shift(td,(7-new Date(td+'T12:00:00').getDay())%7),wk=days.filter(d=>d<=wEnd&&d>=shift(wEnd,-6)),wB=sum(wk.filter(d=>d<td),oDay),wL=wk.filter(d=>d>=td),mE=days[days.length-1];
    const end=(t,d,have,will,want)=>{const ok=will>=want;return el('div',{class:'kpi',style:'border:2px solid var('+(ok?'--ok':'--warn')+')'},el('span',{text:t+' · '+dm(d)}),el('b',{class:'mono',style:'font-size:30px',text:String(will)}),
      el('small',{text:'orders · '+rs(will*aov)}),el('small',{text:'We have '+have+' now. Target: '+want}),el('small',{style:'font-weight:700;color:var('+(ok?'--ok':'--warn')+')',text:ok?'✅ We will reach it':'⚠️ '+(want-will)+' orders too few'}))};
    let e=wB,n=wB;const wRows=wL.map((d,i)=>{e+=exp(d);n+=need[d]||0;const x=Math.round(e);
      return el('tr',{style:i===0?'background:var(--accent-soft);font-weight:700':''},el('th',{text:(i===0?'Today':i===1?'Tomorrow':DAYS[new Date(d+'T12:00:00').getDay()].slice(0,3))+' '+dm(d)+(isHoliday(d)?' · off':'')}),
        el('td',{class:'mono',text:String(x)}),el('td',{class:'mono',text:String(n)}),el('td',{class:'mono',style:'color:var('+(x>=n?'--ok':'--warn')+')',text:x>=n?'✓':'−'+(n-x)}))});
    parts.push(el('div',{class:'panel'},el('h3',{text:'🔮 If we go on like this'}),el('div',{class:'kpis'},end('This week',wk[wk.length-1],wB+oNow,Math.round(e),n),end('This month',mE,done,fin,tgt)),
      el('p',{class:'hint',style:'margin:0',text:'Big number = orders we will have on that day at the speed of the last 7 days ('+f1(pace)+' a day).'})));
    more.push(el('div',{class:'panel'},el('h3',{text:'This week, night by night'}),
      el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...['By night of','Will be','Needed','Gap'].map(t=>el('th',{text:t})))),el('tbody',{},...wRows)))));
    /* ---- 2. today ---- */
    const oT=oDay(td),lT=lDay(td),nT=isHoliday(td)?0:goal,lN=Math.ceil((lead[td]||0)*scale),bT=lN*cpl,off=isHoliday(td);
    const task=(icon,t,sub,ok)=>el('div',{style:'display:flex;gap:10px;align-items:flex-start;padding:9px 0;border-top:1px solid var(--line)'},el('span',{style:'font-size:18px;line-height:1.3',text:ok?'✅':icon}),
      el('div',{style:'min-width:0'},el('div',{style:'font-weight:600',text:t}),sub?el('div',{class:'hint',style:'margin:0',text:sub}):null));
    const post=C&&C.items?C.items.filter(i=>i.date===td):null;
    parts.push(el('div',{class:'panel'},el('h3',{text:'☀️ Do this today · '+dm(td)}),el('div',{},
      off?task('🌙','No order target today ('+holName(td)+')','Ads keep running. Next working day: '+(workLeft[0]?need[workLeft[0]]+' orders on '+dm(workLeft[0]):'none left this month')+'.')
        :task('🛍️',nT+' orders','Got '+oT+' so far.',oT>=nT),
      conv?task('💬',num(lN)+' new leads (WhatsApp enquiries)','Got '+lT+' so far. About '+f1(1/conv)+' enquiries give one order.',lT>=lN):task('💬','Leads: no numbers yet','Type your conversion in ⚙️ below.'),
      conv&&!off&&lN?task('📲',num(lN*2)+' WhatsApp follow-ups and '+num(lN)+' calls','Message each old enquiry twice, then call once.'):null,
      cpl&&lN?task('📣','Spend '+rs(bT)+' on Meta ads',rs(bT*(1+GST_RATE))+' with GST. One enquiry costs about '+rs(cpl)+'.'):null,
      cpl&&lN?task('❤️','Ads should get about '+num(bT/100*TP_META.eng)+' engagements','Likes, comments, saves, shares and video views together.'):null,
      post?task('🎬',post.length?post.length+' content to post':'No content planned for today',post.length?post.map(i=>(i.posted?'✓ ':'')+i.title).join(' · '):'Add it in the Content tab.',post.length>0&&post.every(i=>i.posted)):null)));
    /* ---- 3. what the target needs: day / week / month ---- */
    const sun=shift(td,(7-new Date(td+'T12:00:00').getDay())%7),span={day:[td],week:calLeft.filter(d=>d<=sun),month:calLeft}[tpSpan];
    const o=sum(span,d=>need[d]),l=sum(span,d=>lead[d]),b=l*cpl,rows=[['❤️ Ad views',b/100*TP_META.views],['👆 Engagements',b/100*TP_META.eng],['🔗 Link clicks',b/100*TP_META.clicks],['💬 Leads',l],['🛍️ Orders',o]];
    more.push(el('div',{class:'panel'},el('h3',{text:'🔻 From ad to order: how many of each'}),seg([['day','Today'],['week','Rest of week'],['month','Rest of month']],tpSpan,v=>{tpSpan=v;tpDraw(box,m,td,A,P,C,shift)},'Period'),
      el('div',{},...rows.map(([t,v],i)=>el('div',{style:'margin:0 auto 6px;padding:9px 12px;border-radius:10px;display:flex;justify-content:space-between;gap:8px;width:'+(100-i*8)+'%;background:'+(i===4?'var(--accent);color:var(--accent-ink)':'var(--sunk)')},el('span',{text:t}),el('b',{class:'mono',text:v||i===4?num(v):'—'})))),
      el('div',{class:'kpis'},kpi(rs(b),'Ad budget',rs(b*(1+GST_RATE))+' with GST'),kpi(rs(o*aov),'Sales it brings',rs(aov)+' an order'))));
    /* two ways to close the gap */
    const l7=sum([...(P.sales||[]),...(cur.sales||[])].filter(r=>p7.includes(r.date)),r=>+r.leads)/7;
    if(left&&conv&&l7&&leadsLeft/calLeft.length>l7*1.1){const lpd=leadsLeft/calLeft.length,nc=left/(l7*calLeft.length)*100;
      more.push(el('div',{class:'panel'},el('h3',{text:'💡 Two ways to close the gap'}),
        el('p',{style:'margin:0',text:'1. More leads: '+num(l7)+' → '+num(lpd)+' a day at the same '+f1(conv*100)+'% conversion.'}),
        el('p',{style:'margin:0',text:nc>100?'2. Better conversion alone cannot do it now: more leads are needed too.':'2. Better conversion: '+f1(conv*100)+'% → '+f1(nc)+'% with the same '+num(l7)+' leads a day.'+(nc>conv*200?' That is more than double, so it needs both.':'')}),
        lpd>l7*1.5?el('p',{class:'hint',style:'margin:0',text:'Do not raise the ad budget in one jump. Go up about 25% every 3 days.'}):null))}
  }
  /* ---- 4. week by week, 5. day by day ---- */
  const mon=d=>shift(d,-((new Date(d+'T12:00:00').getDay()+6)%7)),weeks=[...new Set(days.map(mon))].map(w=>days.filter(d=>mon(d)===w));
  const planOf=d=>now&&d>=td?(need[d]||0):isHoliday(d)?0:tgt/Math.max(1,work.length);
  const T=(head,rows)=>el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...head.map(t=>el('th',{text:t})))),el('tbody',{},...rows)));
  const td_=(t,st)=>el('td',{class:'mono',style:st||'',text:String(t)});
  const line=(name,ds,isNow)=>{const past=ds[ds.length-1]<td||!now,dn=sum(ds,oDay),lb=sum(ds.filter(d=>!now||d<td),lDay);
    const pl=Math.round(sum(ds,d=>now&&d<td&&!past?oDay(d):planOf(d))),ln=lb+sum(ds.filter(d=>now&&d>=td),d=>lead[d]),bu=sum(ds.filter(d=>now&&d>=td),d=>lead[d])*cpl;
    const started=!now||ds[0]<=td;
    return el('tr',{style:isNow?'background:var(--accent-soft);font-weight:700':''},el('th',{text:name}),td_(pl),td_(started?dn:'—',past&&pl?'color:var('+(dn>=pl?'--ok':'--warn')+')':''),td_(num(ln)),td_(past?'—':rs(bu)))};
  more.push(el('div',{class:'panel'},el('h3',{text:'📆 Week by week'}),T(['Week','Orders plan','Done','Leads',now?'Ad budget left':'Ad budget'],weeks.map(w=>line(+w[0].slice(8)+'–'+(+w[w.length-1].slice(8)),w,now&&w.includes(td)))),
    el('p',{class:'hint',style:'margin:0',text:'Finished weeks: the even share of the target against what came. This week and later: what is really needed now, after counting what is done.'})));
  more.push(el('details',{class:'panel'},el('summary',{style:'cursor:pointer;font-weight:600',text:'🗓️ Day by day'}),el('div',{style:'margin-top:10px'},T(['Date','Orders plan','Done','Leads','Ad budget'],days.map(d=>line(+d.slice(8)+' '+DAYS[new Date(d+'T12:00:00').getDay()].slice(0,3)+(isHoliday(d)?' · off':''),[d],now&&d===td))))));
  /* ---- 6. each sales person ---- */
  if(now){const k=A.team.monthTarget?tgt/A.team.monthTarget:1;
    const rows=A.board.filter(r=>r.section==='Sales').map(r=>{const mine=orders.filter(o=>o.staffId===r.id),t=Math.ceil(r.target*k),lf=Math.max(0,t-mine.filter(o=>o.date<td).length);
      const n=isHoliday(td)||!workLeft.length?0:Math.ceil(lf/workLeft.length),c=r.leads?r.month/r.leads:0;return{r,t,mine:mine.length,today:mine.filter(o=>o.date===td).length,n,ld:c&&r.leads>=20?Math.ceil(lf/c/calLeft.length):null}}).sort((x,y)=>y.n-x.n);
    more.push(el('div',{class:'panel'},el('h3',{text:'👥 Each sales person'}),T(['Name','Today','Month','Leads a day'],rows.map(x=>el('tr',{},el('th',{text:x.r.name}),
      td_(x.today+' / '+x.n,x.today>=x.n?'color:var(--ok)':''),td_(x.mine+' / '+x.t),td_(x.ld==null?'—':num(x.ld))))),
      el('p',{class:'hint',style:'margin:0',text:'Today = orders done / needed. Leads a day uses each person\'s own conversion this month; "—" means too few CRM leads to work it out.'})))}
  /* ---- 7. the numbers behind it ---- */
  const inp=(k,lbl,a,unit)=>{const i=el('input',{id:'tp-'+k,type:'number',min:'0',step:'any',inputmode:'decimal',placeholder:'Auto: '+a,value:cfg[k]||''});return[i,el('label',{class:'f',for:'tp-'+k},lbl,i),k]};
  const F=[inp('conv','Conversion % (leads → orders)',f1(auto.conv)),inp('aov','Average order value ₹',Math.round(auto.aov)),inp('cpl','Cost per lead ₹ (without GST)',f1(auto.cpl)),inp('rev','Monthly sales target ₹',rev)];
  more.push(el('details',{class:'panel'},el('summary',{style:'cursor:pointer;font-weight:600',text:'⚙️ Numbers used'}),
    el('p',{class:'hint',text:'Last 30 days: '+num(R.L)+' leads, '+R.O+' orders, '+rs(R.Am)+' sales, '+rs(R.Sp)+' ad spend. Leave a box empty to use these by itself. '}),
    el('div',{style:'display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px'},...F.map(x=>x[1])),
    el('div',{class:'row',style:'margin-top:10px'},el('button',{class:'btn primary',type:'button',text:'Save',onclick:()=>{const o={};F.forEach(([i,,k])=>o[k]=+i.value>0?+i.value:'');if(o.conv>100){toast('Conversion is a % up to 100');return}save(o);toast('Saved')}}),
      el('button',{class:'btn',type:'button',text:'Change order target (Arena)',onclick:()=>{adminView='arena';renderAdmin()}})),
    el('p',{class:'hint',text:'Views, engagements and clicks: every ₹100 on your WhatsApp ads brought about '+num(TP_META.views)+' views, '+TP_META.eng+' engagements and '+TP_META.clicks+' clicks (Meta, 28 days till 22 Dec 2026). They are estimates. Orders with no CRM lead also count in the conversion. A lead often orders 2–3 days later, so bring leads early.'})));
  parts.push(el('details',{open:tpMoreOpen,ontoggle:ev=>{tpMoreOpen=ev.currentTarget.open}},el('summary',{class:'btn',style:'cursor:pointer;display:flex;justify-content:center;font-weight:600',text:'More details: weeks, days, each person, settings'}),el('div',{style:'display:flex;flex-direction:column;gap:12px;margin-top:12px'},...more)));
  box.replaceChildren(...parts);
}
/* 📖 Last month (what happened, why, what to do now) and 👥 Sales staff (orders against leads, weak spot, next step).
   Plain rules on the app's own numbers, no AI. Staff: the app shows facts and a next step; the owner decides. */
/* 🩹 a day was missed: how many, which days, and the new goal of every coming day */
function tpCatch(z){
  const T=(a,st)=>el('p',{style:'margin:0;font-size:15px;line-height:1.5'+(st?';'+st:''),text:a}),num=x=>Math.round(x).toLocaleString('en-IN'),s1=(n,w)=>num(n)+' '+w+(n===1?'':'s');
  const dn=d=>DAYS[new Date(d+'T12:00:00').getDay()].slice(0,3)+' '+dm(d),col=v=>'color:var('+(v>=0?'--ok':'--warn')+')',sg=v=>v>0?'+'+v:v<0?'−'+-v:'0',past=z.days.filter(d=>d<z.td);
  const box=el('div',{class:'panel'},el('h3',{text:'🩹 Missed a day? Make it up'}));
  if(z.gap<=0&&!z.big)box.append(T(z.gapAll<0?'✅ Nothing to make up. We are '+s1(-z.gapAll,'order')+' ahead of the plan.':'✅ Nothing to make up. We are exactly on the plan.','font-weight:600;color:var(--ok)'));
  else{
    if(z.big)box.append(T(z.gapAll>0?'We are '+s1(z.gapAll,'order')+' behind the month plan. That is too many for the '+s1(z.workLeft.length,'working day')+' left, so do not push it all on one day. Goal for now: '+z.step+' a day.':'The target is far above our present speed, so go up step by step. Goal for now: '+z.step+' a day.'),
      z.lastW?T(z.gap?'Last working day ('+dn(z.lastW)+') got '+z.oDay(z.lastW)+' of '+z.step+', so '+z.gap+' to make up.':'✅ Last working day ('+dn(z.lastW)+') got '+z.oDay(z.lastW)+'. Nothing to make up from it.','font-weight:600'):'');
    else box.append(T('We are '+s1(z.gap,'order')+' behind the plan till yesterday.','font-weight:600'));
    if(z.gap&&z.workLeft.length>1){
      box.append(el('div',{class:'hint',style:'margin:0',text:'Make it up in:'}),el('div',{class:'seg',role:'group','aria-label':'Make it up in'},...[['d3','3 days'],['week','This week'],['month','This month']].map(([k,t])=>el('button',{type:'button',class:'segbtn'+(z.cKey===k?' on':''),'aria-pressed':String(z.cKey===k),text:t+(k===z.cAuto?' ⭐':''),onclick:()=>z.save({catchup:k})}))),
        el('div',{class:'hint',style:'margin:0',text:'⭐ = the quickest one we can manage. Our best day of the last 30 days: '+z.best+' orders.'+(z.cp.top>z.best&&z.cKey===z.cAuto?' This asks for more than that, so it needs more enquiries too.':'')}));
      if(z.cKey!==z.cAuto&&z.cp.top>z.best)box.append(T('⚠️ This asks for '+z.cp.top+' orders in one day. Our best day was '+z.best+'.','color:var(--warn);font-weight:600'))}
    const rows=z.workLeft.map(d=>[d,z.cp.g[d]-(z.cp.x[d]||0),z.cp.x[d]||0,z.cp.g[d]]);
    const tbl=(h,rs)=>el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...h.map(t=>el('th',{text:t})))),el('tbody',{},...rs)));
    const line=([d,p,x,g])=>el('tr',{style:d===z.td?'background:var(--accent-soft);font-weight:700':''},el('th',{text:d===z.td?'Today':dn(d)}),el('td',{class:'mono',text:String(p)}),el('td',{class:'mono',text:x?'+'+x:'—'}),el('td',{class:'mono',style:'font-weight:700',text:String(g)}));
    box.append(tbl(['Day','Goal','Make up','New goal'],rows.slice(0,6).map(line)));
    if(rows.length>6)box.append(el('details',{},el('summary',{text:'The other '+s1(rows.length-6,'day')}),tbl(['Day','Goal','Make up','New goal'],rows.slice(6).map(line))));
    if(z.big){const e=z.before+rows.reduce((t,r)=>t+r[3],0);box.append(T('If we do this every day: about '+num(e)+' orders at month end'+(e<z.tgt?', still '+num(z.tgt-e)+' short of '+num(z.tgt)+'. Going on as now gives about '+num(z.before+z.pace*z.workLeft.length)+'.':'.'))) }
    if(z.gap){const L=z.conv?Math.ceil(z.gap/z.conv):0,rest=z.pace*z.workLeft.length,W=[];
      if(z.open7>0)W.push(['📲 Old enquiries first','About '+num(z.open7)+' enquiries of the last 7 days have not ordered. '+(z.open7>=z.gap?'If 1 in every '+num(Math.floor(z.open7/z.gap))+' orders, it is done.':'They alone are not enough.')+' No ad money needed.']);
      if(L)W.push(['💬 Or new enquiries',num(L)+' extra enquiries'+(z.cpl?', about '+rs(L*z.cpl*(1+GST_RATE))+' of ads with GST':'')+'.']);
      if(z.aov&&rest>=1)W.push(['🎁 Or bigger orders','To cover only the money: '+rs(Math.ceil(z.gap*z.aov/rest))+' more on each coming order (a second set, bow, mittens).']);
      box.append(el('b',{text:'Where '+(z.gap===1?'this 1 order':'these '+z.gap+' orders')+' can come from'}),el('div',{},...W.map(([t,b])=>el('div',{style:'padding:8px 0;border-top:1px solid var(--line)'},el('div',{style:'font-weight:600',text:t}),el('div',{class:'hint',style:'margin:0',text:b})))))}
  }
  const tb=(h,rs)=>el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...h.map(t=>el('th',{text:t})))),el('tbody',{},...rs)));
  const rw=(t,p,g,x)=>el('tr',{},el('th',{text:t}),el('td',{class:'mono',text:String(p)}),el('td',{class:'mono',text:g==null?'—':String(g)}),el('td',{class:'mono',style:g==null?'':col(x),text:g==null?'':sg(x)}));
  const wk=[0,1,2,3].map(i=>{const D=weekRange(z.m,i),p=D.reduce((t,d)=>t+(z.plan[d]||0),0),b=D.filter(d=>d<z.td);if(!b.length)return rw('Week '+(i+1),p,null);const g=b.reduce((t,d)=>t+z.oDay(d),0),pp=b.reduce((t,d)=>t+(z.plan[d]||0),0);return rw('Week '+(i+1)+(b.length<D.length?' (till yesterday)':''),pp,g,g-pp)});
  if(past.length)box.append(el('details',{},el('summary',{text:'Which weeks and days were missed'}),el('p',{class:'hint',text:'Plan: '+num(z.PT)+' orders over '+z.work.length+' working days.'}),tb(['Week','Plan','Got','Gap'],wk),el('div',{style:'height:12px'}),
    tb(['Day','Plan','Got','Gap'],past.slice().reverse().map(d=>{const g=z.oDay(d),p=z.plan[d]||0;return rw(dn(d)+(isHoliday(d)?' · off':''),p,g,g-p)}))));
  const B=(z.A.board||[]).filter(b=>+b.target>0);
  if(z.lastW&&B.length)box.append(el('details',{},el('summary',{text:'Who was short on '+dn(z.lastW)}),tb(['Staff','Plan','Got','Gap'],B.map(b=>{const p=Math.ceil(b.target/z.work.length),g=((rpCache[z.m]||{}).orders||adminOrders).filter(o=>o.date===z.lastW&&o.staffId===b.id).length;return rw(b.name,p,g,g-p)}))));
  return box;
}
function tpMore(kind){
  const box=el('div',{style:'display:flex;flex-direction:column;gap:12px'},el('div',{class:'panel'},el('div',{class:'hint',text:'Reading the last months…'})));
  const pm=x=>{const d=new Date(x+'-01T12:00:00');d.setMonth(d.getMonth()-1);return ymOf(d)},nowM=todayStr.slice(0,7),ref=adminMonth<nowM?adminMonth:pm(nowM);
  /* the month picker at the top also works here: another month there shows that month */
  if(kind==='staff'&&tpPer.m!==adminMonth){if(tpPer.m||adminMonth!==nowM)tpPer=adminMonth===nowM?{k:tpPer.k==='d30'?'d30':'month',at:'',m:adminMonth}:{k:'month',at:adminMonth+'-01',m:adminMonth};else tpPer.m=adminMonth}
  let turn=0,A0=null;
  const load=async()=>{const me=++turn;try{
    const ms=kind==='past'?[nowM,ref,pm(ref),pm(pm(ref)),pm(pm(pm(ref))),pm(pm(pm(pm(ref))))]:[nowM,pm(nowM),pm(pm(nowM)),pm(pm(pm(nowM)))];
    if(kind==='goal')for(let x=pm(tpGoalCfg().from);x<ms[0];x=addDays(x+'-28',7).slice(0,7))if(!ms.includes(x))ms.push(x);
    if(kind==='staff'){const r=tpRange(tpPer.k,tpPer.at);[r.from,r.to,r.p0,r.p1].forEach(d=>{const x=d.slice(0,7);if(!ms.includes(x))ms.push(x)});if(ms.some(x=>!rpCache[x])&&A0)box.style.opacity='.5'}
    const[A]=await Promise.all([A0||call('arenaAdmin',{adminPin,day:todayStr,period:'month'}),...ms.map(x=>rpCache[x]||call('month',{adminPin,month:x}).then(j=>rpCache[x]=j))]);
    if(me!==turn||adminView!=='plan'||tpView!==kind)return;A0=A;box.style.opacity='';
    box.replaceChildren(...(kind==='past'?tpPast(ms,A):kind==='goal'?tpGoal(ms):tpStaff(ms,A,load)).filter(Boolean));
  }catch(e){if(me!==turn)return;box.style.opacity='';box.replaceChildren(el('div',{class:'panel'},el('div',{class:'hint',text:'Could not load: '+e.message}),kind==='staff'?el('button',{class:'btn',type:'button',text:'Try again',onclick:load}):null))}};
  load();
  return box;
}
const tpU={f1:x=>Math.round(x*10)/10,num:x=>Math.round(x).toLocaleString('en-IN'),sum:(a,f)=>a.reduce((t,x)=>t+(+f(x)||0),0),
  kpi:(v,l,sub)=>el('div',{class:'kpi'},el('span',{text:l}),el('b',{class:'mono',text:String(v)}),sub?el('small',{text:sub}):null),
  li:(icon,t,sub)=>el('div',{style:'display:flex;gap:10px;align-items:flex-start;padding:9px 0;border-top:1px solid var(--line)'},el('span',{style:'font-size:18px;line-height:1.3',text:icon}),el('div',{style:'min-width:0'},el('div',{style:'font-weight:600',text:t}),sub?el('div',{class:'hint',style:'margin:0',text:sub}):null)),
  tbl:(head,rows)=>el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...head.map(t=>el('th',{text:t})))),el('tbody',{},...rows.map(r=>el('tr',{},...r.map((c,i)=>i?el('td',{class:'mono',text:String(c)}):el('th',{text:String(c)})))))))};
function tpPast(ms,A){
  const{f1,num,sum,kpi,li,tbl}=tpU,[nowM,ref,p1]=ms,td=todayStr,nm=id=>unlockReqsName(id);
  const stat=(x,to)=>{const j=rpCache[x],ok=r=>!to||r.date<=to,ds=monthDates(x).map(ymd).filter(d=>(!to||d<=to)&&d<td),O=(j.orders||[]).filter(ok),L=sum((j.sales||[]).filter(ok),r=>r.leads),Sp=sum((j.adspend||[]).filter(ok),r=>r.amount),Am=sum(O,o=>o.amount),wd=ds.filter(d=>!isHoliday(d));
    return{x,ds,wd,O,o:O.length,L,Sp,Am,conv:L?O.length/L:0,aov:O.length?Am/O.length:0,cpl:L?Sp/L:0,day:wd.length?O.length/wd.length:0}};
  const R=stat(ref),Q=stat(p1),hist=ms.slice(1).map(x=>stat(x)).filter(s=>s.o),tgt=A.team.monthTarget,short=Math.max(0,tgt-R.o),pct=x=>f1(x*100)+'%';
  if(!R.o)return[el('div',{class:'panel'},el('h3',{text:'📖 '+monFull(ref)}),el('div',{class:'empty',text:'No orders of this month are in the app.'}))];
  const out=[];
  out.push(el('div',{class:'panel',style:'border:2px solid var(--accent)'},el('h3',{text:'📖 '+monFull(ref)+' · what happened'}),
    el('b',{class:'mono',style:'font-size:22px',text:R.o+' / '+tgt+' orders'}),bar(R.o,tgt,short?'var(--c-aff)':'var(--ok)'),
    el('p',{style:'margin:0;font-weight:600;color:var('+(short?'--warn':'--ok')+')',text:short?'⚠️ '+short+' orders short of the target.':'🏆 Target reached.'}),
    el('div',{class:'kpis'},kpi(rs(R.Am),'Sales',rs(R.aov)+' an order'),kpi(num(R.L),'Leads',R.L?pct(R.conv)+' became orders':''),kpi(rs(R.Sp),'Ad spend',R.L?rs(R.cpl)+' a lead':''),kpi(f1(R.day),'Orders a day','working days')),
    el('p',{class:'hint',style:'margin:0',text:'Measured against the target set in Arena today ('+tgt+'). Old targets are not kept in the app.'})));
  /* ---- why ---- */
  const why=[],add=(w,icon,t,sub,fix)=>why.push({w,icon,t,sub,fix});
  if(short&&R.L){const nl=Math.ceil(tgt/R.conv);add(1e6,'🧮','The target needed '+num(nl)+' leads, '+num(R.L)+' came','Or, with those '+num(R.L)+' leads, '+pct(tgt/R.L)+' had to become orders. It was '+pct(R.conv)+'.')}
  if(Q.o&&Q.L&&R.L){const dl=Math.round((R.L-Q.L)*Q.conv),dc=Math.round((R.conv-Q.conv)*R.L);
    if(dl<0)add(-dl,'💬','Fewer leads than '+monFull(p1)+' cost about '+(-dl)+' orders',num(Q.L)+' → '+num(R.L)+' leads','Leads: keep at least '+num(Q.L/Q.ds.length)+' a day, as in '+monFull(p1)+'.');
    if(dc<0)add(-dc,'📉','Lower conversion than '+monFull(p1)+' cost about '+(-dc)+' orders',pct(Q.conv)+' → '+pct(R.conv),'Conversion: bring it back to '+pct(Q.conv)+'. Check that every lead gets its 1st, 2nd (WhatsApp) and 3rd (call) follow-up.');
    if(dl>0||dc>0)add(0.5,'👍','What went better than '+monFull(p1),[dl>0?'more leads (about +'+dl+' orders)':'',dc>0?'better conversion (about +'+dc+' orders)':''].filter(Boolean).join(', '))}
  const cnt=(S,d)=>S.O.filter(o=>o.date===d).length,low=R.wd.filter(d=>cnt(R,d)<R.day/2),lost=Math.round(sum(low,d=>R.day-cnt(R,d)));
  if(low.length&&lost)add(lost,'🕳️',low.length+' very slow working days, about '+lost+' orders lost',low.map(d=>dm(d)+' ('+cnt(R,d)+')').join(', '),'Slow days: check the count at 3 PM. If it is under half of the day\'s need, the team goes back to old leads the same day.');
  const noAd=R.ds.filter(d=>!sum((rpCache[ref].adspend||[]).filter(r=>r.date===d),r=>r.amount));
  if(R.Sp&&noAd.length){const l=Math.round(noAd.length*R.day*R.wd.length/R.ds.length);add(l*.5,'⛔',noAd.length+' days with no ad spend',noAd.slice(0,8).map(dm).join(', ')+(noAd.length>8?'…':''),'Ads: no day without ads. Check the Meta balance every Saturday.')}
  const mon=d=>{const x=new Date(d+'T12:00:00');x.setDate(x.getDate()-((x.getDay()+6)%7));return ymd(x)},wk=[...new Set(R.ds.map(mon))].map(w=>{const d=R.ds.filter(z=>mon(z)===w),k=d.filter(z=>!isHoliday(z)).length,n=sum(d,z=>cnt(R,z)),l=sum((rpCache[ref].sales||[]).filter(r=>d.includes(r.date)),r=>r.leads);return{d,k,n,l,a:k?n/k:0}}),fw=wk.filter(w=>w.k>=3),bad=fw.slice().sort((a,b)=>a.a-b.a)[0],good=fw.slice().sort((a,b)=>b.a-a.a)[0],wn=w=>+w.d[0].slice(8)+'–'+(+w.d[w.d.length-1].slice(8));
  if(bad&&good&&good.a>bad.a*1.3)add(Math.round((R.day-bad.a)*bad.k),'📆','Weakest week: '+wn(bad)+' ('+f1(bad.a)+' orders a day)','Best week: '+wn(good)+' ('+f1(good.a)+' a day). Leads: '+num(bad.l)+' against '+num(good.l)+'.','Best week as the model: see which ad, content and offer ran on '+wn(good)+' '+monFull(ref)+' and use it again.');
  const per=A.board.filter(r=>r.section==='Sales').map(r=>({n:r.name,g:r.target-R.O.filter(o=>o.staffId===r.id).length,c:R.O.filter(o=>o.staffId===r.id).length,t:r.target})).filter(x=>x.g>0).sort((a,b)=>b.g-a.g);
  if(per.length)add(2,'👥','Orders short, person by person',per.map(x=>x.n+' '+x.c+'/'+x.t).join(' · ')+'. Someone who joined late or gets few leads will also show here; see 👥 Sales staff.');
  why.sort((a,b)=>b.w-a.w);
  out.push(el('div',{class:'panel'},el('h3',{text:short?'❓ Why the target was missed':'🔍 What stood out'}),el('div',{},...(why.length?why.map(x=>li(x.icon,x.t,x.sub)):[li('✅','Nothing unusual in the numbers')]))));
  /* ---- this month: against the same days, and what to do ---- */
  if(ref!==nowM&&+td.slice(8)>1&&ms[1]===ref&&adminMonth===nowM){
    const y=ymd(new Date(new Date(td+'T12:00:00')-864e5)),N=stat(nowM,y),last=monthDates(ref).length,S=stat(ref,ref+'-'+pad2(Math.min(last,+y.slice(8)))),d=N.o-S.o;
    const wl=monthDates(nowM).map(ymd).filter(z=>z>=td&&!isHoliday(z)).length,beat=Math.max(0,R.o+1-N.o),todo=why.filter(x=>x.fix).slice(0,4);
    out.push(el('div',{class:'panel'},el('h3',{text:'🚀 This month: how to beat '+monFull(ref)}),
      tbl(['1–'+(+y.slice(8)),MON[+ref.slice(5)-1],MON[+nowM.slice(5)-1]],[['Orders',S.o,N.o],['Leads',num(S.L),num(N.L)],['Conversion',S.L?pct(S.conv):'—',N.L?pct(N.conv):'—'],['Sales',rs(S.Am),rs(N.Am)],['Ad spend',rs(S.Sp),rs(N.Sp)],['An order',rs(S.aov),rs(N.aov)]]),
      el('p',{style:'margin:0;font-weight:600;color:var('+(d>=0?'--ok':'--warn')+')',text:d>=0?'▲ '+d+' orders ahead of the same days last month.':'▼ '+(-d)+' orders behind the same days last month.'}),
      el('div',{},li('🎯',beat?'To beat '+R.o+' orders: '+beat+' more, '+f1(beat/Math.max(1,wl))+' a working day':'Last month is already beaten ('+N.o+' against '+R.o+')',N.conv&&beat?'That is about '+num(beat/N.conv)+' more leads at this month\'s '+pct(N.conv)+' conversion.':''),
        ...todo.map(x=>li('👉',x.fix,'')))))}
  /* ---- every month: up or down, and why (each against the month before it) ---- */
  if(hist.length>1){const rows=hist.slice().reverse(),N=x=>MON[+x.slice(5)-1],real=x=>x.L>=x.o,S=x=>new Set(x.O.map(o=>o.staffId)).size,pr=x=>x.O.filter(o=>o.type!=='affordable').length/x.o;
    const cause=(s,q)=>{const c=[],p=(w,t)=>c.push({w,t});
      if(real(s)&&real(q)){const dl=Math.round((s.L-q.L)*q.conv),dc=Math.round((s.conv-q.conv)*s.L);
        p(dl,'Leads '+num(q.L)+' → '+num(s.L)+' (about '+(dl>=0?'+':'')+dl+' orders)');p(dc,'Conversion '+pct(q.conv)+' → '+pct(s.conv)+' (about '+(dc>=0?'+':'')+dc+' orders)')}
      if(s.Sp&&q.Sp&&Math.abs(s.Sp/q.Sp-1)>.1)p(Math.sign(s.Sp-q.Sp)*3,'Ad spend '+rs(q.Sp)+' → '+rs(s.Sp));
      if(s.wd.length!==q.wd.length)p(Math.round((s.wd.length-q.wd.length)*q.day),'Working days '+q.wd.length+' → '+s.wd.length);
      if(S(s)!==S(q))p(Math.sign(S(s)-S(q))*2,'People taking orders '+S(q)+' → '+S(s));
      if(Math.abs(s.aov/q.aov-1)>.05)p(Math.sign(s.aov-q.aov),'An order '+rs(q.aov)+' → '+rs(s.aov)+' (changes sales, not the order count)');
      if(Math.abs(pr(s)-pr(q))>.08)p(Math.sign(pr(s)-pr(q))*.5,'Premium share '+pct(pr(q))+' → '+pct(pr(s)));
      return c.sort((a,b)=>Math.abs(b.w)-Math.abs(a.w))};
    const top=hist.slice().sort((a,b)=>b.o-a.o)[0],lo=hist.slice().sort((a,b)=>a.o-b.o)[0];
    out.push(el('div',{class:'panel'},el('h3',{text:'🏅 Best and weakest month'}),
      el('div',{class:'kpis'},kpi(monFull(top.x),'Best',top.o+' orders · '+rs(top.Am)),kpi(monFull(lo.x),'Weakest',lo.o+' orders · '+rs(lo.Am))),
      top!==lo?el('div',{},el('b',{text:'What '+N(top.x)+' had that '+N(lo.x)+' did not'}),el('ul',{style:'margin:6px 0 0;padding-left:20px'},...cause(top,lo).filter(c=>c.w>0).slice(0,5).map(c=>el('li',{text:c.t})))):null));
    out.push(el('div',{class:'panel'},el('h3',{text:'📚 Month by month: up or down, and why'}),
      el('div',{class:'scroll chartscroll'},targetChart(rows.map(s=>({label:N(s.x),v:s.o,on:s===top,tip:monFull(s.x)+': '+s.o+' orders'})),tgt)),
      ...rows.slice(1).map((s,i)=>{const q=rows[i],d=s.o-q.o,c=cause(s,q),same=c.filter(x=>x.w*d>0),other=c.filter(x=>x.w*d<=0);
        return el('div',{style:'border-top:1px solid var(--line);padding:9px 0'},el('b',{style:'color:var('+(d>=0?'--ok':'--warn')+')',text:monFull(s.x)+': '+s.o+' orders · '+(d>=0?'▲ ':'▼ ')+Math.abs(d)+(d>=0?' more than ':' fewer than ')+N(q.x)}),
          same.length?el('div',{style:'margin-top:4px;font-size:14px',text:(d>=0?'Why it went up: ':'Why it went down: ')+same.slice(0,3).map(x=>x.t).join(' · ')}):null,
          other.length?el('div',{class:'hint',style:'margin:2px 0 0',text:(d>=0?'What held it back: ':'What still went well: ')+other.slice(0,3).map(x=>x.t).join(' · ')}):null,
          !c.length?el('div',{class:'hint',style:'margin:2px 0 0',text:'The numbers in the app do not show a clear reason.'}):null,
          !(real(s)&&real(q))?el('div',{class:'hint',style:'margin:2px 0 0',text:'Leads were not fully recorded in one of these months, so leads and conversion are left out.'}):null)}),
      tbl(['Month','Orders','Leads','Conversion','Sales','Ad spend','An order'],rows.map(s=>[N(s.x),s.o,num(s.L),real(s)?pct(s.conv):'—',rs(s.Am),rs(s.Sp),rs(s.aov)]))))}
  out.push(el('div',{class:'panel'},el('h3',{text:'📆 '+monFull(ref)+' week by week'}),tbl(['Week','Orders','A day','Leads'],wk.map(w=>[wn(w),w.n,f1(w.a),num(w.l)])),
    el('p',{class:'hint',style:'margin:0',text:'The reasons come from the numbers in this app. Price, product and season reasons are not in the numbers: ask the sales team. "Cost about" figures are estimates and can overlap, so do not add them up.'})));
  return out;
}
function tpStaff(ms,A,redraw){
  const{f1,num,sum,kpi,li}=tpU,td=todayStr,cat=k=>ms.flatMap(x=>rpCache[x][k]||[]),O=cat('orders'),L=cat('sales'),AT=cat('att'),SP=cat('adspend');
  const V=tpRange(tpPer.k,tpPer.at),d30=V.k==='d30',gm=d30?td.slice(0,7):V.to.slice(0,7),w1=[V.from,V.to],w0=[V.p0,V.p1],inW=w=>r=>r.date>=w[0]&&r.date<=w[1];
  const T0=(A.board.find(r=>r.section==='Sales')||{target:100}).target,bd=A.board.filter(r=>r.section==='Sales');
  /* also sales people who are not on check-in (e.g. work outside) */
  const list=bd.filter(r=>!staffGone(staff.find(s=>s.id===r.id)||{},gm)).concat(staff.filter(s=>s.sales&&!bd.some(r=>r.id===s.id)&&!staffGone(s,gm)).map(s=>({id:s.id,name:s.name,section:'Sales',target:T0}))),ids=new Set(list.map(r=>r.id)),cfg=tpCfg(),pc=x=>f1(x*100)+'%';
  const dl={};L.forEach(r=>{if(ids.has(r.staffId))dl[r.date]=(dl[r.date]||0)+(+r.leads||0)});
  const attDays=new Set(AT.map(r=>r.date));
  const calc=(id,w,seen)=>{const o=O.filter(x=>x.staffId===id).filter(inW(w)),l=L.filter(x=>x.staffId===id).filter(inW(w)),n=o.length,ld=sum(l,x=>x.leads),am=sum(o,x=>x.amount),od={};o.forEach(x=>od[x.date]=(od[x.date]||0)+1);
    let work=0,off=0,zero=0;for(let d=w[0];d<=w[1];){if(d>=seen&&!isHoliday(d)&&attDays.has(d)&&(d<td||od[d])){const a=AT.find(x=>x.staffId===id&&x.date===d),here=od[d]||(a&&(a.in||a.status==='wfh'));if(here){work++;if(!od[d])zero++}else off++}const z=new Date(d+'T12:00:00');z.setDate(z.getDate()+1);d=ymd(z)}
    const ad=sum(SP.filter(inW(w)),s=>dl[s.date]?(+s.amount||0)*sum(l.filter(x=>x.date===s.date),x=>x.leads)/dl[s.date]:0)*(1+GST_RATE);
    return{n,ld,am,work,off,zero,ad,conv:ld>=30?n/ld:null,aov:n?am/n:0,prem:n?o.filter(x=>x.type!=='affordable').length/n:0,ret:o.filter(x=>x.codStatus==='returned').length}};
  const P=list.map(r=>{const s=staff.find(x=>x.id===r.id)||{},seen=O.concat(AT).filter(x=>x.staffId===r.id&&(x.in||x.orderNo!=null)).map(x=>x.date).sort()[0]||td,a=calc(r.id,w1,seen),b=calc(r.id,w0,seen);return{r,s,a,b,seen,days:Math.round((new Date(td)-new Date(seen))/864e5)}}).filter(p=>d30||p.seen<=V.to);
  const lp=P.filter(p=>p.a.ld>=30),tL=sum(lp,p=>p.a.ld),tC=tL?sum(lp,p=>p.a.n)/tL:0,aL=lp.length?tL/lp.length:0,tN=sum(P,p=>p.a.n),tAov=tN?sum(P,p=>p.a.am)/tN:0,tPrem=tN?sum(P,p=>p.a.prem*p.a.n)/tN:0,best=lp.slice().sort((x,y)=>y.a.conv-x.a.conv)[0],mg=+cfg.cost||0;
  const HOW={
    conv:p=>['Turning leads into orders','Training: sit together with 5 of this person\'s lost chats'+(best&&best!==p?' and 5 good chats of '+best.r.name:'')+'. Practise: ask the baby\'s age and the date needed, send 2 fitting photos, then ask for the order. Check the 3 follow-ups on every lead.'],
    off:()=>['Days away from work','Talk about the reason first. Training does not fix this.'],
    leads:()=>['Too few leads given','Not the person\'s fault. Give the same number of leads as the others before judging.'],
    aov:()=>['Smaller orders than the others','Training: show premium first, then offer bows, hair band and leg socks on every order.'],
    zero:()=>['Many days with no order','Every day at 3 PM: go back to leads of the last 3 days if there is no order yet.'],
    ret:()=>['COD parcels coming back','Training: confirm address, amount and date by phone before sending COD.']};
  /* target of the shown days: a month = Arena target, a week (Mon–Sun) = the weekly prize number, a day = month target over its working days */
  const wDays=(x,y)=>{let n=0;for(let d=x;d<=y;){if(!isHoliday(d))n++;const z=new Date(d+'T12:00:00');z.setDate(z.getDate()+1);d=ymd(z)}return n},yest=(z=>{z.setDate(z.getDate()-1);return ymd(z)})(new Date(td+'T12:00:00'));
  const goalOf=r=>{const t=+r.target||T0;if(V.k==='week')return +r.prizeMin||+(bd.find(x=>+x.prizeMin)||{}).prizeMin||30;if(V.k==='day')return isHoliday(V.from)?0:Math.ceil(t/Math.max(1,monthDates(gm).filter(d=>!isHoliday(ymd(d))).length));return t};
  const wAll=wDays(V.from,V.end),wGone=V.now?wDays(V.from,yest):wAll,wLeft=V.now&&!d30?wDays(td,V.end):0,payPart=V.k==='month'&&!V.now?1:Math.min(1,V.days/30);
  const cards=P.map(p=>{const{a,b,r,s}=p,t=d30?r.target||1:goalOf(r),g=a.n/t,g0=b.n/t,org=d30?a.ld<30:!a.ld,fair=!org&&a.ld>=aL*.6;
    const weak=[];
    if(a.conv!=null&&a.conv<tC*.85)weak.push(['conv',(tC-a.conv)*a.ld,pc(a.conv)+' of leads became orders, team '+pc(tC)]);
    if(a.off>=(V.k==='week'?2:4))weak.push(['off',a.off*a.n/Math.max(1,a.work),a.off+' working days away']);
    if(!org&&a.ld<aL*.6)weak.push(['leads',(aL-a.ld)*(a.conv||tC),num(a.ld)+' leads, others about '+num(aL)]);
    if(a.n>=5&&a.aov<tAov*.88)weak.push(['aov',(tAov-a.aov)*a.n/Math.max(1,tAov),rs(a.aov)+' an order, team '+rs(tAov)+' · premium '+pc(a.prem)+', team '+pc(tPrem)]);
    if(a.work>=10&&a.zero/a.work>.25)weak.push(['zero',a.zero*.5,a.zero+' of '+a.work+' days worked had no order']);
    if(a.ret>=3)weak.push(['ret',a.ret,a.ret+' COD orders returned']);
    weak.sort((x,y)=>y[1]-x[1]);
    if(V.k==='day')weak.length=0;
    const st=p.days<45?'new':g>=1?'star':g>=.75?'good':!fair||a.work<12&&attDays.size?'wait':g<.5&&g0<.5&&p.days>=60&&(b.work>=12||!attDays.size)&&b.ld>=30?'review':'train';
    const S={new:['🆕','New: too early to judge','--c-one',5],star:['⭐','Doing very well','--ok',4],good:['✅','Good','--ok',3],wait:['⏸️','Cannot judge fairly yet','--off',2],train:['🟡','Needs training','--warn',1],review:['🔴','Your decision needed','#b42318',0]}[st],col0=S[2][0]==='#'?S[2]:'var('+S[2]+')';
    /* month, week, day: only how far the target is. Keep / train / let go is judged on 30 days, never on a few days */
    const lf=Math.max(0,t-a.n),paceOk=a.n>=t*wGone/Math.max(1,wAll),away=V.k==='day'&&a.off>0;
    const F=d30?null:!t?['🌙','Office closed','var(--off)',a.n+' orders on a day without a target.']:lf<=0?['🏆','Target reached','var(--ok)',a.n>t?(a.n-t)+' orders above the target of '+t+'.':'Exactly the target of '+t+'.']
      :away?['⏸️','Not at work','var(--off)','No check-in and no order on this day.']
      :V.now?(wLeft?[paceOk?'🟢':'🟡',V.k==='day'?lf+' more to go':paceOk?'On the way':'Behind the plan',paceOk?'var(--ok)':'var(--warn)',V.k==='day'?lf+' more order'+(lf===1?'':'s')+' today for the target of '+t+'.':lf+' more orders in '+wLeft+' working day'+(wLeft===1?'':'s')+' (today counted): '+Math.ceil(lf/wLeft)+' a day.']:['🟡',lf+' short','var(--warn)','No working days left. '+lf+' short of the target of '+t+'.'])
      :[g>=.75?'🟡':'🔴',lf+' short',g>=.75?'var(--warn)':'#b42318',lf+' orders short of the target of '+t+'.'];
    const col=F?F[2]:col0;
    const next={new:'Started '+p.days+' days ago in the app. Teach the product, prices and follow-up steps. Judge after 45 days.',
      star:'Keep this person. '+(a.n>t?(a.n-t)+' orders above the target in 30 days: agree an extra amount for each order above it. ':'')+'Say it in front of the team, and let this person train the others.',
      good:Math.ceil(t-a.n)+' orders away from the full target. The weekly prize and one clear goal can take this person there.',
      wait:org?'Works with own customers, without ad leads, so the same target is not a fair measure. Agree a separate order target for this person.':!fair?'Give fair leads for 30 days, then look again.':'Only '+a.work+' days worked in these 30 days. Look again after a full month.',
      train:(weak.length?'Train on the weak spot below':'Same strengths as the team, only fewer orders: more leads or quicker follow-up')+', set a goal of '+Math.ceil(a.n*1.25)+' orders for the next 30 days, and check every week.',
      review:'Under half of the target for 60 days with fair leads. First talk and hear the reason. Then give a written 30-day plan: training, fair leads, a goal of '+Math.ceil(t*.6)+' orders, a check every week. If the goal is missed after that, deciding to stop is fair. Check the agreement and notice period before that.'};
    const sal=+s.salary||0,cost=sal*payPart+a.ad,left=mg?a.am*(1-mg/100)-cost:null,d=a.n-b.n;
    const full=el('details',{},el('summary',{style:'cursor:pointer;font-weight:600;padding:6px 0',text:'All numbers'}),tpU.tbl(['',d30?'Last 30 days':V.k==='day'?dm(V.from):dm(V.from)+' to '+dm(V.to),d30?'30 days before':V.than],[['Orders',a.n,b.n],['Leads',num(a.ld),num(b.ld)],['Conversion',a.conv==null?'—':pc(a.conv),b.conv==null?'—':pc(b.conv)],['Sales',rs(a.am),rs(b.am)],['An order',rs(a.aov),rs(b.aov)],['Premium',pc(a.prem),pc(b.prem)],['Days worked',a.work,b.work],['Days away',a.off,b.off],['Days with no order',a.zero,b.zero],['COD returned',a.ret,b.ret],['Ads used (+GST)',rs(a.ad),rs(b.ad)]]));
    return{k:F?0:S[3],g:F?-a.n:g,name:r.name,S:F||S,o:a.n,t,node:el('div',{class:'panel',style:'border-left:5px solid '+col},el('div',{style:'display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:baseline'},el('h3',{text:r.name}),el('b',{style:'color:'+col,text:F?F[0]+' '+F[1]:S[0]+' '+S[1]})),
      el('div',{class:'kpis'},kpi(t?a.n+' / '+t:a.n,'Orders',tpVs(d)+V.than),kpi(org?'—':num(a.ld),'Leads',org?(d30?'own customers, no CRM leads':'no CRM leads in these days'):a.conv!=null?pc(a.conv)+' became orders':''),
        kpi(sal&&a.n?rs(cost/a.n):'—','Cost an order',sal?'salary + ads':'salary not set'),left!=null&&sal?kpi(rs(left),'Left for Couplo',d30?'in 30 days':'in these days'):kpi(rs(a.am),'Sales',sal&&a.am?'salary + ads = '+pc(cost/a.am):'')),
      el('div',{},F?li(F[0],F[1],F[3]):li('➡️','Next step',next[st]),...weak.slice(0,2).map(w=>{const h=HOW[w[0]](p);return li('🔧',h[0]+': '+w[2],h[1])}),weak.length||V.k==='day'||V.k==='week'?null:li('👌','No weak spot against the team','')),full)}}).sort((x,y)=>x.k-y.k||x.g-y.g);
  const ci=el('input',{id:'tp-cost',type:'number',min:'0',max:'100',inputmode:'decimal',value:cfg.cost||'',placeholder:'e.g. 50'});
  const go=o=>{tpPer=Object.assign({},tpPer,o);redraw()},cap=x=>x[0].toUpperCase()+x.slice(1),dayI=V.k==='day'?el('input',{type:'date',id:'tp-day','aria-label':'Day',value:V.from,max:td,style:'flex:1;min-width:0;text-align:center',onchange:e=>{if(e.target.value)go({at:e.target.value})}}):null;
  const arrow=(t,l,to)=>el('button',{class:'btn',type:'button',style:'min-width:48px;min-height:44px',text:t,'aria-label':l,disabled:!to,onclick:()=>go({at:to})});
  const pick=el('div',{},el('div',{class:'seg',role:'group','aria-label':'Show'},...[['day','Day'],['week','Week'],['month','Month'],['d30','30 days']].map(([k,t])=>el('button',{type:'button',class:'segbtn'+(V.k===k?' on':''),'aria-pressed':String(V.k===k),text:t,onclick:()=>go({k,at:k==='d30'||V.now?'':V.to})}))),
    d30?null:el('div',{style:'display:flex;gap:8px;align-items:center;margin-top:8px'},arrow('◀','Before',V.prev),dayI||el('b',{style:'flex:1;text-align:center','aria-live':'polite',text:(V.now?'This '+V.k+': ':'')+(V.k==='week'?dm(V.from)+' to '+dm(V.end):cap(V.name))}),arrow('▶','Next',V.next)));
  const tO=sum(P,p=>p.a.n),tG=sum(cards,c=>c.t),tO0=sum(P,p=>p.b.n);
  return[el('div',{class:'panel',style:'border:2px solid var(--accent)'},el('h3',{text:'👥 Sales staff · '+V.name}),pick,
      el('div',{class:'hint',style:'margin:0',text:(d30?dm(w1[0])+' to '+dm(w1[1])+', compared with the 30 days before.':'Compared with '+V.than+'.')+(V.now&&!d30?' Today is not finished: orders are often typed in the evening.':'')+' Only you see this page.'}),
      d30?null:el('div',{class:'kpis'},kpi(tG?tO+' / '+tG:tO,'Orders, all together',tpVs(tO-tO0)+V.than),kpi(num(sum(P,p=>p.a.ld)),'Leads',''),kpi(rs(sum(P,p=>p.a.am)),'Sales','')),
      cards.length?null:el('div',{class:'empty',text:'No sales staff in these days.'}),
      el('div',{},...cards.map(c=>el('div',{style:'display:flex;justify-content:space-between;gap:8px;padding:7px 0;border-top:1px solid var(--line)'},el('b',{text:c.name}),el('span',{text:(d30?'':c.o+(c.t?' / '+c.t:'')+' · ')+c.S[0]+' '+c.S[1]}))))),...cards.map(c=>c.node),
    tpLeft(ms.slice().sort().reverse(),O,L),
    el('details',{class:'panel'},el('summary',{style:'cursor:pointer;font-weight:600',text:'⚙️ See what is left for Couplo'}),el('label',{class:'f',style:'margin-top:10px',for:'tp-cost'},'Product, printing, packing and courier: % of sales',ci),
      el('div',{class:'row',style:'margin-top:10px'},el('button',{class:'btn primary',type:'button',text:'Save',onclick:()=>{const v=+ci.value||0;if(v>100){toast('Up to 100%');return}tpPut({cost:v||''});toast('Saved');renderAdmin()}})),
      el('p',{class:'hint',text:'Then each person shows sales − these costs − salary − ads. Rent and other salaries are not in it.'})),
    el('div',{class:'panel'},el('h3',{text:'How it is judged'}),d30?null:el('p',{class:'hint',style:'margin:0 0 8px',text:'Target: month = the Arena target of each person, week (Monday to Sunday) = the weekly prize number, day = the month target over the working days. To decide about a person, look at 30 days:'}),el('p',{class:'hint',style:'margin:0',text:'⭐ full Arena target in 30 days · ✅ 75% or more · 🟡 below that · 🔴 under half for 60 days, with fair leads · ⏸️ too few leads or days worked · 🆕 under 45 days in the app. The numbers do not show lead quality, health or home reasons, help given to others, or orders entered late or under another name. Hear the person before any decision.'}))];
}
/* 🚀 Big goal (owner, Dec 2026): ₹50,000 average sales a day by June/July 2027. Real orders of the app, all calendar days, counted till yesterday.
   Steps: every month grows by the same rate from the month before the start (its real average) to the goal in the last month. */
const tpGoalCfg=()=>{const c=tpCfg();return{day:+c.goalDay||50000,by:/^\d{4}-\d{2}$/.test(c.goalBy||'')?c.goalBy:'2027-07',from:'2027-01'}};
function tpGoal(ms){
  const{f1,num,sum,kpi}=tpU,td=todayStr,nowM=td.slice(0,7),G=tpGoalCfg(),y=addDays(td,-1),nx=x=>addDays(x+'-28',7).slice(0,7),base=addDays(G.from+'-01',-1).slice(0,7);
  const all=k=>ms.flatMap(x=>(rpCache[x]||{})[k]||[]),O=all('orders'),L=all('sales'),SP=all('adspend'),bet=(a,b)=>r=>r.date>=a&&r.date<=b,amt=a=>sum(a,o=>o.amount);
  const avg=n=>amt(O.filter(bet(addDays(td,-n),y)))/n,a7=avg(7),a30=avg(30),today=amt(O.filter(o=>o.date===td));
  /* a month: sales a day, counted till yesterday */
  const mon=x=>{const ds=monthDates(x).map(ymd).filter(d=>d<td),o=O.filter(r=>r.date.slice(0,7)===x&&r.date<td);return{n:ds.length,day:ds.length?amt(o)/ds.length:0,s:amt(o)}};
  const steps=[];for(let x=G.from;x<=G.by&&steps.length<36;x=nx(x))steps.push(x);
  const b0=mon(base).day||a30,want={};steps.forEach((x,i)=>want[x]=b0>0&&b0<G.day?b0*Math.pow(G.day/b0,(i+1)/steps.length):G.day);
  const w30=bet(addDays(td,-30),y),o30=O.filter(w30),aov=o30.length?amt(o30)/o30.length:0,l30=sum(L.filter(w30),r=>r.leads),s30=sum(SP.filter(w30),r=>r.amount),conv=l30?o30.length/l30:0,cpl=l30?s30/l30*(1+GST_RATE):0;
  const need=d=>{const o=aov?d/aov:0,l=conv?o/conv:0;return{o,l,ad:l*cpl}},r10=v=>rs(Math.round(v/10)*10),pct=Math.round(a7/G.day*100),p=t=>el('p',{style:'margin:0;font-size:15px;line-height:1.5',text:t}),hint=t=>el('p',{class:'hint',style:'margin:0',text:t});
  const done=a30>=G.day,cur=nowM<G.from?G.from:nowM>G.by?G.by:nowM,C=need(want[cur]||G.day),Z=need(G.day),out=[];
  out.push(el('div',{class:'panel',style:'border:2px solid var(--accent)'},el('h3',{text:'🚀 '+rs(G.day)+' sales every day · by '+monFull(G.by)}),
    el('div',{},el('b',{class:'mono',style:'font-size:30px;line-height:1.2',text:r10(a7)}),el('span',{class:'hint',text:' a day now (last 7 days)'})),bar(a7,G.day,done?'var(--ok)':'var(--accent)'),
    p(done?'🏆 Goal reached: '+r10(a30)+' a day over the last 30 days.':pct+'% of the goal. '+(a7>0?'We need '+f1(G.day/a7)+' times the present sales.':'')),
    el('div',{class:'kpis'},kpi(rs(today),'Today so far','orders are often typed in the evening'),kpi(r10(a30),'Last 30 days, a day',''),kpi(num(O.filter(w30).length/30*10)/10,'Orders a day','last 30 days'))));
  /* this month's step */
  if(!done){const m0=mon(cur),on=nowM>=G.from&&m0.n,ds=monthDates(cur).length,t=want[cur],left=ds-m0.n,rest=Math.max(0,t*ds-m0.s);
    out.push(el('div',{class:'panel'},el('h3',{text:'👉 '+(nowM<G.from?'First step':'This month')+' · '+monFull(cur)}),el('b',{class:'mono',style:'font-size:24px',text:r10(t)+' a day'}),
      p('That is '+num(Math.ceil(C.o))+' orders a day'+(C.l?', from about '+num(C.l)+' enquiries':'')+'. '+rs(Math.round(t*ds/1000)*1000)+' in the month.'),
      on?p((m0.day>=t?'✅ ':'⚠️ ')+'So far '+r10(m0.day)+' a day.'+(m0.day<t&&left>0?' The '+left+' days left need '+r10(rest/left)+' a day.':'')):null))}
  /* the road: past months and steps */
  const past=[];for(let x=addDays(nowM+'-01',-1).slice(0,7),i=0;i<3;i++,x=addDays(x+'-01',-1).slice(0,7))past.unshift(x);
  const road=[...new Set([...past,nowM,...steps])].sort(),top=Math.max(G.day,...road.map(x=>x<=nowM?mon(x).day:0));
  out.push(el('div',{class:'panel'},el('h3',{text:'🪜 Month by month, sales a day'}),el('div',{},...road.map(x=>{const real=x<=nowM&&mon(x).n>0,v=real?mon(x).day:0,t=want[x],ok=real&&t&&v>=t;
    return el('div',{style:'padding:8px 0;border-top:1px solid var(--line)'},el('div',{style:'display:flex;justify-content:space-between;gap:8px;font-size:15px'+(x===nowM?';font-weight:700':'')},el('span',{text:monFull(x)+(x===nowM?' (now)':'')}),
      el('span',{class:'mono',text:(real?r10(v):'')+(t?(real?' / ':'step ')+r10(t)+(real&&x<nowM?(ok?' ✅':' ⚠️'):''):'')||'—'})),
      el('div',{style:'height:10px;border-radius:6px;background:var(--sunk);margin-top:5px;position:relative;overflow:hidden'},t?el('div',{style:'position:absolute;inset:0 auto 0 0;border-radius:6px;opacity:.3;background:var(--accent);width:'+t/top*100+'%'}):null,real?el('div',{style:'position:absolute;inset:0 auto 0 0;border-radius:6px;background:'+(t&&!ok?'var(--warn)':'var(--accent)')+';width:'+v/top*100+'%'}):null))})),
    hint('Full colour = what really came. Light colour = the step to reach. The steps grow at the same rate each month, starting from the average of '+monFull(base)+(nowM<=base?' (not finished, so they can still move a little)':'')+'.')));
  /* what the goal needs */
  if(aov&&!done){const N=need(a30),row=(t,a,b)=>[t,a,b];
    out.push(el('div',{class:'panel'},el('h3',{text:'🔎 What '+rs(G.day)+' a day needs'}),tpU.tbl(['A day','Now','Goal'],[row('Orders',f1(N.o),num(Math.ceil(Z.o))),...(conv?[row('Enquiries',num(l30/30),num(Z.l)),row('Ads with GST',rs(s30/30*(1+GST_RATE)),rs(Z.ad))]:[]),row('One order',rs(aov),rs(aov))]),
      p('Bigger orders make it easier: at '+rs(Math.round(aov*1.3/10)*10)+' an order (a bow, leg socks or a second set) '+num(Math.ceil(G.day/(aov*1.3)))+' orders a day are enough.'),
      hint('Uses the last 30 days: '+rs(aov)+' an order'+(conv?', '+f1(conv*100)+'% of enquiries became orders':'')+'. Orders without a CRM enquiry are counted too. Do not raise ads in one jump: about 25% every 3 days. Printing and packing must also be able to handle this many orders.')))}
  const gi=el('input',{id:'tp-gday',type:'number',min:'1',inputmode:'numeric',value:G.day}),bi=el('input',{id:'tp-gby',type:'month',min:G.from,value:G.by});
  out.push(el('details',{class:'panel'},el('summary',{style:'cursor:pointer;font-weight:600',text:'⚙️ Change the goal'}),el('div',{class:'form2',style:'margin-top:10px'},el('label',{class:'f',for:'tp-gday'},'Sales a day ₹',gi),el('label',{class:'f',for:'tp-gby'},'Reach it in',bi)),
    el('div',{class:'row',style:'margin-top:10px'},el('button',{class:'btn primary',type:'button',text:'Save',onclick:()=>{const d=+gi.value,b=bi.value;if(!(d>0)){toast('Type the sales a day');return}if(!/^\d{4}-\d{2}$/.test(b)||b<G.from){toast('Pick a month from '+monFull(G.from));return}tpPut({goalDay:d,goalBy:b});toast('Saved');renderAdmin()}}))));
  return out;
}
/* 💰 Profit: is there money left after product, delivery and ads, and does it cover the fixed costs? (month picked at the top)
   Costs: the owner's own figures (Dec 2026: ₹469 product an order, ₹45 courier, ₹1,50,000 fixed a month), changeable in ⚙️. */
const TP_COST={cost:469,del:45};
const TP_FIX=[['salary','Staff salary (sales, design, video, accounts, printing)',120000],['me','Your own salary',0],['rent','Rent',8000],['power','Electricity',6000],['water','Water',1000],['wifi','WiFi',500],['recharge','Mobile recharge (all phones)',0],['soft','CRM, Canva and other software',4797],['editor','Video editor (monthly contract)',0],['food','Tea and food',0],['travel','Travel and allowances',0],['office','Books, A4 paper, ink',0],['repair','Maintenance',2000],['wear','Machines and tables (price ÷ months they last)',0],['interest','Loan interest (only the interest part)',0],['other','Everything else',12500]];
/* the owner's own extra items: name and ₹ a month (added on the Daily cover page, counted on the Profit page too) */
const tpOwn=c=>(Array.isArray(c.fxx)?c.fxx:[]).filter(x=>x&&x.n&&+x.a>0).map(x=>({n:String(x.n),a:+x.a}));
const tpFix=c=>{const f=c.fx||{};return TP_FIX.reduce((t,[k,,d])=>t+(+(f[k]??d)||0),0)+tpOwn(c).reduce((t,x)=>t+x.a,0)};
/* same for every product, set once. A piece: print + tag. A parcel: box (premium sets), cover, small things, courier */
const TP_COM=[['print','Printing, for one piece (DTF or vinyl, with wastage)',90],['tag','Tag inside (₹30 sheet ÷ 20)',1.5],['box','Box (premium sets)',15],['cover','Courier cover',6],['del','Courier: Speed and Safe / India Post',45],['small','Small things: sticker, padding, slip, damage',20]];
const tpCom=c=>{const o={},v=c.com||{};TP_COM.forEach(([k,,d])=>o[k]=+(v[k]??(k==='del'&&+c.pfDel||d))||0);return o};
const tpBoxed=(k,x)=>x&&x.boxed!=null?!!x.boxed:!/^Affordable |T SHIRT|CODSET|TURKEY|CAP/.test(k);
/* things that go in the set with the main piece (cap, boots, mittens…): name, cost of one, how many */
const tpExtra=x=>(Array.isArray(x&&x.extras)?x.extras:[]).reduce((t,e)=>t+(+e.c||0)*(+e.q||1),0);
const tpPiece=(x,K)=>(+x.buy||0)+(+x.bring||0)+(+x.work||0)+tpExtra(x)+(x.noprint?0:K.print)+K.tag;
const tpPack=(boxed,K)=>(boxed?K.box:0)+K.cover+K.small;
const r0=v=>(v<0?'−':'')+'₹'+(Math.round(Math.abs(v)*10)/10).toLocaleString('en-IN');
/* the price that leaves pct % of itself as profit after a full cost; ends in 9, never below */
const tpAsk=(full,pct)=>{const x=full/(1-Math.min(80,Math.max(0,pct))/100);return Math.ceil((x+1)/10)*10-1};
const tpPct=(price,full)=>price>0?(price-full)/price*100:0;
/* after a price change from p0 to p1: how much the orders may change before the money left is the same. v = cost that comes with every order */
function tpMove(p0,p1,v){if(!(p0>v)||!(p1>v)||Math.round(p0)===Math.round(p1))return'';const k=(p0-v)/(p1-v);
  return p1>p0?'From '+rs(p0)+' to '+rs(p1)+': even if '+Math.floor((1-k)*100)+'% fewer people buy, you do not lose.':'From '+rs(p0)+' to '+rs(p1)+': you need '+Math.ceil((k-1)*100)+'% more orders to earn the same.'}
const tpTone=(price,full,v,pct)=>price<=v?['⛔ Loss on every order','#b42318']:price<full?['🟠 Pays its own cost, not its share of salary and rent','var(--warn)']:tpPct(price,full)+.05<pct?['🟡 Profit, but under your '+pct+'%','var(--warn)']:['✅ Gives your '+pct+'%','var(--ok)'];
/* env: average price in the orders, profit % wanted, ads an order, fixed share an order */
function tpCostSheet(k,env){
  const c=tpCfg(),K=tpCom(c),old=(c.pmake||{})[k]||{},x={buy:old.buy||'',bring:old.bring||'',work:old.work||'',boxed:tpBoxed(k,old),noprint:!!old.noprint,price:+old.price||Math.round(env.price),extras:(Array.isArray(old.extras)?old.extras:[]).map(e=>({n:e.n||'',c:+e.c||'',q:+e.q||1}))},out=el('div'),res=el('div'),exBox=el('div',{style:'display:grid;gap:8px'});let pct=env.pct;
  const EX_QUICK=['Cap','Boots','Mittens','Bow','Hair band','Leg socks'];
  const exDraw=()=>{exBox.replaceChildren(...x.extras.map((e,i)=>{const nI=el('input',{type:'text',value:e.n,placeholder:'Item','aria-label':'Item name',style:'min-width:0'}),cI=el('input',{type:'number',min:'0',step:'any',inputmode:'decimal',value:String(e.c||''),placeholder:'₹ one','aria-label':e.n+' cost of one',style:'min-width:0'}),qI=el('input',{type:'number',min:'1',step:'1',inputmode:'numeric',value:String(e.q||1),'aria-label':e.n+' how many',style:'min-width:0'});
      nI.oninput=()=>{e.n=nI.value;draw()};cI.oninput=()=>{e.c=+cI.value||0;draw()};qI.oninput=()=>{e.q=Math.max(1,Math.round(+qI.value||1));draw()};
      return el('div',{style:'display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr) 58px 40px;gap:6px;align-items:center'},nI,cI,qI,el('button',{class:'btn',type:'button',style:'padding:6px 0',text:'✕','aria-label':'Remove '+(e.n||'item'),onclick:()=>{x.extras.splice(i,1);exDraw();draw()}}))}),
      x.extras.length?el('div',{class:'hint',style:'margin:0;display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr) 58px 40px;gap:6px'},el('span',{text:'Item'}),el('span',{text:'Cost of one'}),el('span',{text:'How many'}),el('span')):null,
      el('div',{class:'row',style:'flex-wrap:wrap;gap:6px'},...EX_QUICK.filter(q=>!x.extras.some(e=>e.n.toLowerCase()===q.toLowerCase())).map(q=>el('button',{class:'btn',type:'button',style:'padding:6px 10px;font-size:13px',text:'+ '+q,onclick:()=>{x.extras.push({n:q,c:'',q:1});exDraw();draw();const ins=exBox.querySelectorAll('input[type=number]');if(ins.length>1)ins[ins.length-2].focus()}})),
        el('button',{class:'btn',type:'button',style:'padding:6px 10px;font-size:13px',text:'+ Other',onclick:()=>{x.extras.push({n:'',c:'',q:1});exDraw();draw()}})))};
  const prI=el('input',{id:'pc-price',type:'number',min:'0',inputmode:'numeric',value:String(x.price)}),pcI=el('input',{id:'pc-pct',type:'number',min:'0',max:'80',step:'any',inputmode:'decimal'});
  const num=(id,lbl)=>{const i=el('input',{id:'pc-'+id,type:'number',min:'0',step:'any',inputmode:'decimal',value:String(x[id]||''),placeholder:'₹'});i.oninput=()=>{x[id]=+i.value||0;draw()};return el('label',{class:'f',for:'pc-'+id},lbl,i)};
  const tick=(id,lbl,on,set)=>{const i=el('input',{type:'checkbox',id:'pc-'+id,style:'width:22px;height:22px;margin:0'});i.checked=on;i.onchange=()=>{set(i.checked);draw()};return el('label',{for:'pc-'+id,style:'display:flex;gap:10px;align-items:center;font-size:15px'},i,lbl)};
  const line=(t,v,b)=>el('div',{style:'display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-top:1px solid var(--line)'+(b?';font-weight:700':'')},el('span',{text:t}),el('span',{class:'mono',text:r0(v)}));
  const draw=()=>{const mk=tpPiece(x,K)+tpPack(x.boxed,K),ad=mk+K.del+env.ads,all=ad+env.fix,left=x.price-all,tone=tpTone(x.price,all,ad,env.pct);if(document.activeElement!==pcI)pcI.value=Math.round(tpPct(x.price,all)*10)/10;
    pcI.oninput=()=>{pct=+pcI.value||0;x.price=tpAsk(all,pct);prI.value=x.price;draw()};prI.oninput=()=>{x.price=+prI.value||0;draw()};
    res.replaceChildren(el('b',{style:'color:'+tone[1],text:tone[0]}),el('p',{class:'hint',style:'margin:4px 0 0',text:tpMove(env.price,x.price,ad)}),
      el('div',{class:'scroll',style:'margin-top:8px'},el('table',{},el('thead',{},el('tr',{},...['Profit','Tap a price','You keep'].map(t=>el('th',{text:t})))),el('tbody',{},...[0,5,10,15,20,25,30].map(q=>{const a=tpAsk(all,q);return el('tr',{style:q===env.pct?'background:var(--accent-soft);font-weight:700':''},el('th',{text:q+'%'}),el('td',{},el('button',{class:'btn'+(x.price===a?' primary':''),type:'button',style:'padding:6px 12px;font-size:14px',text:rs(a),onclick:()=>{x.price=a;prI.value=a;draw()}})),el('td',{class:'mono',text:r0(Math.round(a-all))}))})))));
    out.replaceChildren(line('Plain product',(+x.buy||0)+(+x.bring||0)),...x.extras.filter(e=>+e.c).map(e=>line((e.n||'Item')+((+e.q||1)>1?' ×'+e.q:''),(+e.c||0)*(+e.q||1))),...(+x.work?[line('Extra work',+x.work)]:[]),...(x.noprint?[]:[line('Printing',K.print)]),line('Tag',K.tag),...(x.boxed?[line('Box',K.box)]:[]),line('Courier cover',K.cover),line('Small things',K.small),line('= Ready to send',mk,1),line('Courier',K.del),line('Ads for one order',env.ads),line('= Never sell below this',ad,1),line('Share of salary, rent, etc.',env.fix),line('= Full cost',all,1),line('Selling price',x.price),line(left>=0?'✅ Real profit on one':'⚠️ Real loss on one',left,1))};
  openOv(el('h2',{text:'🧮 '+k}),el('div',{class:'form2'},num('buy','Plain product: what the supplier takes'),num('bring','Bringing it to the shop, for one piece'),num('work','Stitching or hand work, for one piece')),
    el('b',{text:'Also in the set (cap, boots, mittens…)'}),el('p',{class:'hint',style:'margin:0',text:'What each extra item costs you. Leave empty if this product goes alone.'}),exBox,
    tick('box','Goes in a box',x.boxed,v=>x.boxed=v),tick('print','Has printing',!x.noprint,v=>x.noprint=!v),
    el('div',{class:'panel',style:'border:2px solid var(--accent)'},el('div',{class:'form2'},el('label',{class:'f',for:'pc-price'},'Selling price ₹',prI),el('label',{class:'f',for:'pc-pct'},'Profit %',pcI)),el('p',{class:'hint',style:'margin:0',text:'Change either one, the other follows. Average in the orders now: '+rs(env.price)+'.'}),res),
    el('b',{text:'Where the money goes'}),el('div',{class:'panel',style:'background:var(--bg);gap:0'},out),el('p',{class:'hint',style:'margin:0',text:'Printing, tag, box, cover, courier and small things are the common costs. Change them once in "Common costs", for all products.'}),
    el('div',{class:'row'},el('button',{class:'btn primary',type:'button',text:'Save',onclick:()=>{if(!(+x.buy>0)){toast('Type what the plain product costs');$('#pc-buy').focus();return}x.extras=x.extras.filter(e=>String(e.n).trim()&&+e.c>0).map(e=>({n:String(e.n).trim(),c:+e.c,q:+e.q||1}));const n=tpCfg(),pm=Object.assign({},n.pmake,{[k]:Object.assign({},old,x)}),acc=(Array.isArray(n.acc)?n.acc:[]).map(a=>Object.assign({},a));x.extras.forEach(e=>{const a=acc.find(b=>b.n.toLowerCase()===e.n.toLowerCase());if(a)a.c=e.c;else acc.push({n:e.n,c:e.c});Object.keys(pm).forEach(j=>{if(j!==k&&Array.isArray(pm[j].extras))pm[j]=Object.assign({},pm[j],{extras:pm[j].extras.map(q=>q.n.toLowerCase()===e.n.toLowerCase()?Object.assign({},q,{c:e.c}):q)})})});tpPut({pmake:pm,acc});tpBuyD=null;closeOv();toast('Saved');renderAdmin()}}),el('button',{class:'btn',type:'button',text:'Cancel',onclick:closeOv})));
  exDraw();draw();
}
const tpProd=l=>{const n=pkey(l.product).replace(/\s*\((S|M|L)\)\s*$/,'').replace(/\s+\d+\s*-\s*\d+\s*[MY]$/,'').trim();return!n||/^(BOW|MITTENS|EXTRA PRINTING|PRINTING|HAIR BAND|LEG SOCKS|SHORTS|SHI?PP?ING|SHPING|CAP)\b/.test(n)?'':(l.type==='affordable'?'Affordable ':'')+n};
/* product cost of one order (same rule on the Profit and Daily cover pages) */
/* bows, caps, shorts… sold as their own line in the order: what they cost, from the price list of set items */
const tpAddName=p=>{const n=pkey(p);return/^BOW/.test(n)?'Bow':/^MITTENS/.test(n)?'Mittens':/^HAIR BAND/.test(n)?'Hair band':/^LEG SOCKS/.test(n)?'Leg socks':/^CAP/.test(n)?'Cap':/^SHORTS/.test(n)?(/BIG/.test(n)?'Shorts big':'Shorts small'):''};
const tpAccCost=(c,n)=>+((Array.isArray(c.acc)?c.acc:[]).find(a=>a.n.toLowerCase()===String(n).toLowerCase())||{}).c||0;
const tpAddons=(o,c)=>linesOf(o).reduce((t,l)=>{const a=tpAddName(l.product);return a?t+tpAccCost(c,a)*(+l.qty||1):t},0);
function tpOrderCost(o,cfg){
  const K=tpCom(cfg),PM=cfg.pmake||{},L=linesOf(o).map(l=>({k:tpProd(l),q:+l.qty||1})).filter(x=>x.k);
  return L.length&&L.every(x=>+(PM[x.k]||{}).buy>0)?tpU.sum(L,x=>tpPiece(PM[x.k],K)*x.q)+tpAddons(o,cfg)+tpPack(L.some(x=>tpBoxed(x.k,PM[x.k])),K):(+cfg.pfCost||TP_COST.cost);
}
/* 📅 Daily cover: profit or loss of each day. Orders − product − courier − ads − that day's staff salary (from attendance) − a small share of every common cost.
   Monthly amounts are shared over the working days, so Sundays and holidays need nothing. */
let tpDayPick='';
/* salaries of people who are not on check-in: only this page needs them (the Profit page has one salary amount for everybody) */
const TP_OUT=[['me','Your own salary',25000],['fida','Fida salary',15000]];
/* the common costs, ₹ a month: k = key, own = the owner's own item */
/* how often a cost is paid. The amount is typed as it is paid (WiFi: 6 months at once) and divided by itself. per[k]={v,p}: v = typed amount, p = months it covers, 'd' = every working day */
const TP_PER=[['d','Daily'],['1','1 month'],['2','2 months'],['3','3 months'],['6','6 months'],['12','1 year']];
const tpMonthly=(v,p)=>p==='d'?(+v||0)*26:(+v||0)/(+p||1);
function tpItems(c){const f=c.fx||{},x=c.dx||{},pr=c.per||{};
  /* the typed amount is used only while it still matches the monthly amount (it can also be changed on the Profit page) */
  const mk=o=>{const q=o.q;delete o.q;return Object.assign(o,q&&Math.abs(tpMonthly(q.v,q.p)-o.a)<1?{v:+q.v,p:String(q.p)}:{v:o.a,p:'1'})};
  return[...TP_OUT.map(([k,t,d])=>mk({k,t,out:1,a:+(x[k]??((k==='me'&&+f.me)||d))||0,q:pr['o-'+k]})),...TP_FIX.filter(([k])=>k!=='salary'&&k!=='me').map(([k,t,d])=>mk({k,t,a:+(f[k]??d)||0,q:pr[k]})),...(Array.isArray(c.fxx)?c.fxx:[]).filter(o=>o&&o.n&&+o.a>0).map(o=>mk({own:1,t:String(o.n),a:+o.a,q:o.p?{v:o.v,p:o.p}:null}))]}
const tpDayOf=(x,wd)=>x.p==='d'?+x.v||0:tpMonthly(x.v,x.p)/wd;
/* what the staff cost on each day of the month: the day's pay from attendance, plus a share of the paid Sundays, HR amount and weekly bonus */
function tpPayDays(m,days,wd,cfg){
  const has=days.some(d=>staff.some(s=>adminRecs[d+'__'+s.id])),list=payStaff(),off=days.filter(d=>new Date(d+'T12:00:00').getDay()===0).length;
  if(!has){const v=+((cfg.fx||{}).salary??TP_FIX[0][2])||0,o=sumOut();return{att:false,full:Math.max(0,v-o)/wd,day:()=>({v:Math.max(0,v-o)/wd,who:[]})}}
  function sumOut(){return tpItems(cfg).filter(x=>x.out).reduce((t,x)=>t+x.a,0)}
  const P=staff.filter(s=>list.includes(s)||days.some(d=>adminRecs[d+'__'+s.id])).map(s=>{const c=calcPay(m,s),on=list.includes(s);return{s,c,on,base:on?(c.fixed?c.salary/wd:c.salary*off/c.nd/wd)+(c.allow+c.wb.amount)/wd:0}}).filter(p=>p.c.salary||p.c.allow);
  return{att:true,full:P.filter(p=>p.on).reduce((t,p)=>t+p.base+(p.c.fixed?0:p.c.perDay),0),
    day:d=>{const who=P.map(p=>{const v=p.c.val[d],part=p.c.fixed?1:v==null?(p.on?1:0):v,ot=p.c.ot&&!p.c.fixed?otMin(adminRecs[d+'__'+p.s.id])/60*p.c.perHour:0;
        return{n:p.s.name,part,wait:!p.c.fixed&&v==null,fixed:p.c.fixed,v:p.base+(p.c.fixed?0:p.c.perDay*part)+ot}}).filter(x=>x.v>0);
      return{v:who.reduce((t,x)=>t+x.v,0),who}}};
}
/* the whole list, A to Z: what every order costs, then what comes again and again */
function tpItemSheet(){
  const cfg=tpCfg(),K=tpCom(cfg),wd=Math.max(1,monthDates(adminMonth).map(ymd).filter(d=>!isHoliday(d)).length),L=tpItems(cfg).map(x=>({...x})),box=el('div',{style:'display:grid;gap:0'}),tot=el('b',{class:'mono'}),otot=el('b',{class:'mono'});
  const packed=K.print+K.tag+K.box+K.cover+K.small,ORD=[['plain','Plain product (average)',Math.max(0,Math.round(((+cfg.pfCost||TP_COST.cost)-packed)*10)/10)],...TP_COM.filter(([k])=>k!=='del').map(([k,t])=>[k,t,K[k]]),['del','Courier for free shipping',K.del]];
  const O=ORD.map(([k,t,v])=>{const i=el('input',{id:'ti-'+k,type:'number',min:'0',step:'any',inputmode:'decimal',value:String(v||''),placeholder:'₹'});i.oninput=()=>oSum();return{k,i,row:el('label',{for:'ti-'+k,style:'display:grid;grid-template-columns:minmax(0,1fr) 100px;gap:8px;align-items:center;padding:6px 0;border-top:1px solid var(--line);font-size:14px'},el('span',{text:t}),i)}});
  const oSum=()=>otot.textContent=r0(O.reduce((t,x)=>t+(+x.i.value||0),0));oSum();
  const total=()=>tot.textContent=rs(Math.round(L.reduce((t,x)=>t+tpDayOf(x,wd),0)))+' a day';
  const draw=()=>{box.replaceChildren(...L.map((x,i)=>{const day=el('b',{class:'mono',style:'text-align:right;font-size:14px'}),sd=()=>day.textContent=+x.v?rs(Math.round(tpDayOf(x,wd)))+'/day':'—';sd();
      const a=el('input',{type:'number',min:'0',step:'any',inputmode:'numeric',value:String(x.v||''),placeholder:'₹','aria-label':(x.t||'New item')+' amount',style:'min-width:0'});a.oninput=()=>{x.v=+a.value||0;sd();total()};
      const per=el('select',{'aria-label':(x.t||'New item')+' paid for',style:'min-width:0'},...TP_PER.map(([v,t])=>el('option',{value:v,selected:String(x.p)===v,text:t})));per.onchange=()=>{x.p=per.value;sd();total()};
      const name=x.own?el('div',{style:'display:flex;gap:6px'},(()=>{const n=el('input',{type:'text',value:x.t,placeholder:'Name of the cost','aria-label':'Item name',style:'min-width:0;flex:1'});n.oninput=()=>x.t=n.value;return n})(),el('button',{class:'btn',type:'button',style:'padding:6px 12px',text:'✕','aria-label':'Remove '+(x.t||'item'),onclick:()=>{L.splice(i,1);draw()}})):el('span',{style:'font-size:14px;font-weight:600',text:x.t});
      return el('div',{style:'display:grid;gap:6px;padding:9px 0;border-top:1px solid var(--line)'},name,el('div',{style:'display:grid;grid-template-columns:minmax(0,1fr) 122px 78px;gap:8px;align-items:center'},a,per,day))}));total()};
  draw();
  const ln=el('input',{id:'ti-loan',type:'number',min:'0',inputmode:'numeric',value:String(+(cfg.loan??15000)||0)});
  openOv(el('h2',{text:'🧾 All costs'}),
    el('div',{},el('h3',{text:'📦 On every order'}),el('p',{class:'hint',style:'margin:0 0 6px',text:'Counted once for each order that comes.'}),...O.map(x=>x.row),el('p',{style:'margin:8px 0 0'},'One order costs: ',otot)),
    el('div',{},el('h3',{text:'🗓️ Comes again and again'}),el('p',{class:'hint',style:'margin:0 0 6px',text:'Type what you pay and how long it lasts. The app divides it over the working days ('+wd+' this month).'}),box,
      el('button',{class:'btn',type:'button',style:'width:100%;margin-top:6px',text:'+ Add another cost',onclick:()=>{L.push({own:1,t:'',v:0,p:'1'});draw();const n=box.querySelectorAll('input[type=text]');n[n.length-1].focus()}}),el('p',{style:'margin:8px 0 0'},'Total: ',tot)),
    el('div',{},el('h3',{text:'✨ Comes by itself'}),el('p',{class:'hint',style:'margin:0',text:'Staff salary from attendance, and Meta ads with GST. Nothing to type.'})),
    el('label',{class:'f',for:'ti-loan'},'EMI and loan payments, ₹ a month (shown apart, not a cost)',ln),
    el('p',{class:'hint',style:'margin:0',text:'When you type something that was inside "Everything else", make that one smaller.'}),
    el('div',{class:'row'},el('button',{class:'btn primary',type:'button',text:'Save',onclick:()=>{if(L.some(x=>x.own&&+x.v>0&&!x.t.trim())){toast('Type a name for the new cost');return}
        const fx=Object.assign({},cfg.fx),dx={},per={},com={};let all=0;O.forEach(({k,i})=>{const v=+i.value||0;if(k!=='plain')com[k]=v;if(k!=='del')all+=v});
        L.forEach(x=>{const a=tpMonthly(x.v,x.p);if(x.own)return;if(x.out)dx[x.k]=a;else fx[x.k]=a;per[(x.out?'o-':'')+x.k]={v:+x.v||0,p:x.p}});
        tpPut({fx,dx,per,com,pfCost:Math.round(all*10)/10,loan:+ln.value||0,fxx:L.filter(x=>x.own&&x.t.trim()&&+x.v>0).map(x=>({n:x.t.trim(),a:tpMonthly(x.v,x.p),v:+x.v,p:x.p}))});closeOv();toast('Saved');renderAdmin()}}),el('button',{class:'btn',type:'button',text:'Cancel',onclick:closeOv})));
}
function tpDaily(){
  const{sum,kpi}=tpU,m=adminMonth,td=todayStr,now=m===td.slice(0,7),cfg=tpCfg(),K=tpCom(cfg),loan=+(cfg.loan??15000)||0;
  if(m>td.slice(0,7))return[el('div',{class:'panel'},el('div',{class:'empty',text:'This month has not started yet.'}))];
  const days=monthDates(m).map(ymd),seen=now?days.filter(d=>d<=td):days,wd=Math.max(1,days.filter(d=>!isHoliday(d)).length),mny=x=>(Math.round(x)<0?'−':'')+rs(Math.abs(Math.round(x))),wn=d=>DAYS[new Date(d+'T12:00:00').getDay()].slice(0,3)+' '+dm(d);
  const items=tpItems(cfg).filter(x=>x.a>0),com=sum(items,x=>tpDayOf(x,wd)),pay=tpPayDays(m,days,wd,cfg),share=com+pay.full;
  /* today's ad spend comes in tomorrow morning: until then use the average of the last working days */
  const spent=seen.filter(d=>d<td&&adminAd[d]>1).slice(-7),avgAd=spent.length?sum(spent,d=>adminAd[d])/spent.length:0;
  const calc=d=>{const O=(adminOrders||[]).filter(o=>o.date===d),ok=O.filter(o=>o.codStatus!=='returned'),off=isHoliday(d),guess=d===td&&!adminAd[d]&&!off&&avgAd>0;
    const S=sum(ok,o=>(+o.amount||0)-(+o.discount||0)),P=sum(O,o=>tpOrderCost(o,cfg)),D=sum(O,o=>o.codStatus==='returned'?K.del*2:K.del),ads=(guess?avgAd:adminAd[d]||0)*(1+GST_RATE),left=S-P-D-ads,sal=off?{v:0,who:[]}:pay.day(d),cm=off?0:com;
    return{d,n:O.length,S,P,D,ads,guess,left,sal,cm,need:sal.v+cm,diff:left-sal.v-cm,off}};
  const R=seen.map(calc),done=R.filter(x=>!now||x.d<td),work=done.filter(x=>!x.off),hit=work.filter(x=>x.diff>=0).length;
  const x=R.find(x=>x.d===tpDayPick)||R[R.length-1],col=v=>v>=0?'var(--ok)':'#b42318';
  const Sm=sum(R,x=>x.S),Gm=sum(R,x=>x.S-x.P-x.D),nm=sum(R,x=>x.n),per=nm?Gm/nm:0,rate=Sm>0?Gm/Sm:0,adDay=avgAd*(1+GST_RATE);
  const line=(t,v,b,c)=>el('div',{style:'display:flex;justify-content:space-between;gap:8px;padding:7px 0;border-top:1px solid var(--line)'+(b?';font-weight:700':'')},el('span',{text:t}),el('span',{class:'mono',style:c?'color:'+c:'',text:mny(v)}));
  const small=(t,v)=>el('div',{style:'display:flex;justify-content:space-between;gap:8px;padding:4px 0 4px 12px;font-size:14px;color:var(--muted)'},el('span',{text:t}),el('span',{class:'mono',text:rs(Math.round(v))}));
  const fold=(t,v,rows)=>el('details',{open:tpFold.has(t),ontoggle:e=>{e.currentTarget.open?tpFold.add(t):tpFold.delete(t)},style:'border-top:1px solid var(--line);padding:7px 0'},el('summary',{style:'cursor:pointer'},el('span',{style:'display:inline-flex;justify-content:space-between;gap:8px;width:calc(100% - 20px);vertical-align:top'},el('span',{text:t}),el('span',{class:'mono',text:mny(-v)}))),...rows);
  const out=[],isT=x.d===td,more=per>0&&x.diff<0?Math.ceil(-x.diff/per):0;
  out.push(el('div',{class:'panel',id:'tp-cover',style:'border:2px solid '+col(x.diff)},el('h3',{text:'📅 '+(isT?'Today, ':'')+wn(x.d)}),
    el('b',{style:'font-size:24px;line-height:1.3;color:'+col(x.diff),text:x.off&&!x.n?'🌙 Day off':x.diff>=0?'✅ Profit '+rs(Math.round(x.diff)):(isT?'⚠️ Loss so far ':'⛔ Loss ')+rs(Math.round(-x.diff))}),
    x.need?bar(Math.max(0,x.left),x.need,x.diff>=0?'var(--ok)':'var(--warn)'):null,
    more?el('p',{class:'hint',style:'margin:0',text:'About '+more+' more order'+(more>1?'s':'')+(isT?' will cover the day.':' would have covered the day.')}):null,
    el('div',{},line('Sales ('+x.n+' order'+(x.n===1?'':'s')+')',x.S,1),line('− Product and packing',-x.P),line('− Courier',-x.D),line('− Meta ads with GST'+(x.guess?' (estimate)':''),-x.ads),line('= Left from the orders',x.left,1),
      ...(x.off?[]:[pay.att?fold('− Staff salary, from attendance',x.sal.v,x.sal.who.map(w=>small(w.n+(w.fixed?' · fixed':w.wait?' · not marked yet':w.part===0?' · leave (Sunday share)':w.part<1?' · half day':''),w.v))):line('− Staff salary (monthly amount)',-x.sal.v),
        fold('− Common costs, one day',x.cm,items.map(i=>small(i.t,tpDayOf(i,wd))))]),line(x.diff>=0?'= Profit':'= Loss',x.diff,1,col(x.diff))),
    x.guess?el('p',{class:'hint',style:'margin:0',text:'Today\'s real ad spend comes in tomorrow morning. This is the average of the last days.'}):null));
  out.push(el('div',{class:'panel'},el('h3',{text:'🧾 Set aside every working day'}),el('div',{},pay.att?line('Staff salary (all present)',pay.full):line('Staff salary',pay.full),...items.map(i=>line(i.t,tpDayOf(i,wd))),line('= One day',share,1)),
    loan?el('p',{class:'hint',style:'margin:0',text:'EMI and loans are not a cost, but to pay them keep '+rs(Math.round(loan/wd))+' more a day from the profit.'}):null,
    el('button',{class:'btn primary',type:'button',text:'✏️ All costs: change or add',onclick:tpItemSheet})));
  if(rate>0){const a=Sm/nm,s0=(share+adDay)/rate,s1=s0+loan/wd/rate;
    out.push(el('div',{class:'panel'},el('h3',{text:'🎯 Sales one day needs'}),el('div',{class:'kpis'},kpi(rs(Math.round(s0)),'No loss','about '+Math.ceil(s0/a)+' orders'),...(loan?[kpi(rs(Math.round(s1)),'With EMI and loans too','about '+Math.ceil(s1/a)+' orders')]:[])),
      el('p',{class:'hint',style:'margin:0',text:'From this month\'s orders: '+rs(Math.round(a))+' an order, '+rs(Math.round(per))+' of it stays after product, packing and courier. Ads are counted at '+rs(Math.round(adDay))+' a day.'})))}
  /* 📣 how much to put in Meta ads a day: for each budget, the orders a day that are needed for no loss */
  if(per>0&&avgAd>0&&work.length){const f1=tpU.f1,od=sum(done,x=>x.n)/work.length,ao=sum(done,x=>x.ads)/Math.max(1,sum(done,x=>x.n)),need=b=>Math.ceil((share+b*(1+GST_RATE))/per),r50=v=>Math.round(v/50)*50,next=r50(avgAd*1.25),room=ao<per/2;
    const opts=[['Now',r50(avgAd)],['+25%',next],['+50%',r50(avgAd*1.5)],['Double',r50(avgAd*2)]];
    out.push(el('div',{class:'panel'},el('h3',{text:'📣 How much for ads a day'}),
      el('p',{style:'margin:0;font-weight:600',text:room?'👉 Next step: '+rs(next)+' a day for 3 days. Keep it only if about '+need(next)+' orders a day come.':'👉 Keep '+rs(r50(avgAd))+' a day. Ads already take more than half of what an order leaves.'}),
      el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...['Budget','In Meta','With GST','Orders needed'].map(t=>el('th',{text:t})))),el('tbody',{},...opts.map(([t,b],i)=>el('tr',{style:i===0?'background:var(--accent-soft)':''},el('th',{text:t}),el('td',{class:'mono',text:rs(b)}),el('td',{class:'mono',text:rs(Math.round(b*(1+GST_RATE)))}),el('td',{class:'mono',text:need(b)+'/day'})))))),
      el('p',{class:'hint',style:'margin:0',text:'We get '+f1(od)+' orders a working day now, and ads take '+rs(Math.round(ao))+' of each order. The most an order can take for ads is '+rs(Math.round(per))+', and then nothing is left for salary and rent.'})))}
  if(done.length){const T=sum(done,x=>x.diff);out.push(el('div',{class:'panel'},el('h3',{text:'🗓️ '+monFull(m)+(now?' till yesterday':'')}),
    el('div',{class:'kpis'},kpi(hit+' / '+work.length,'Working days in profit'),kpi(mny(T),T>=0?'Profit so far':'Loss so far'))))}
  out.push(el('div',{class:'panel'},el('h3',{text:'Day by day'}),el('p',{class:'hint',style:'margin:0',text:'Tap a day to see how it was worked out.'}),el('div',{},...R.slice().reverse().filter(y=>!y.off||y.n||y.ads>1).map(y=>el('button',{type:'button','aria-pressed':String(y===x),style:'all:unset;box-sizing:border-box;cursor:pointer;width:100%;display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 8px;border-top:1px solid var(--line)'+(y===x?';background:var(--accent-soft)':''),onclick:()=>{tpDayPick=y.d===td?'':y.d;renderAdmin();const c=$('#tp-cover');if(c)c.scrollIntoView({block:'start',behavior:'smooth'})}},
    el('span',{},el('b',{text:(y.diff>=0?'✅ ':y.d===td?'⏳ ':'⛔ ')+wn(y.d)+(y.off?' · off':'')}),el('span',{class:'hint',style:'display:block;margin:0',text:y.n+' order'+(y.n===1?'':'s')+' · '+rs(Math.round(y.S))})),
    el('b',{class:'mono',style:'color:'+col(y.diff),text:(y.diff>=0?'+':'')+mny(y.diff)}))))));
  out.push(el('p',{class:'hint',style:'margin:0',text:'Product cost: '+(Object.values(cfg.pmake||{}).some(p=>+p.buy>0)?'your typed prices, or '+rs(+cfg.pfCost||TP_COST.cost)+' an order where none is typed':rs(+cfg.pfCost||TP_COST.cost)+' an order')+'. Courier '+rs(K.del)+'. The Profit page uses one monthly salary amount, so its total can differ a little. Orders entered late change the day they belong to.'}));
  return out;
}
const tpFold=new Set();
/* what the product cost of these orders is made of: same rule as tpOrderCost, split in parts */
function tpCostParts(O,cfg){
  const K=tpCom(cfg),PM=cfg.pmake||{},T={plain:0,set:0,add:0,print:0,tag:0,box:0,cover:0,small:0},pf=+cfg.pfCost||TP_COST.cost,packed=K.print+K.tag+K.box+K.cover+K.small;let typed=0;
  O.forEach(o=>{const L=linesOf(o).map(l=>({k:tpProd(l),q:+l.qty||1})).filter(x=>x.k);
    if(L.length&&L.every(x=>+(PM[x.k]||{}).buy>0)){typed++;L.forEach(x=>{const m=PM[x.k],pr=m.noprint?0:K.print;const ex=tpExtra(m);T.plain+=(tpPiece(m,K)-pr-K.tag-ex)*x.q;T.set+=ex*x.q;T.print+=pr*x.q;T.tag+=K.tag*x.q});if(L.some(x=>tpBoxed(x.k,PM[x.k])))T.box+=K.box;T.cover+=K.cover;T.small+=K.small;T.add+=tpAddons(o,cfg)}
    else if(pf<packed)T.plain+=pf;
    else{T.plain+=pf-packed;['print','tag','box','cover','small'].forEach(k=>T[k]+=K[k])}});
  return{T,typed,usual:O.length-typed,pf};
}
/* small sheet to change a few numbers. F = [[key, name, amount, own]]; own = the owner's own item, its name can change too */
function tpNumSheet(title,hint,F,o){
  const L=F.map(([k,t,v,own])=>({k,t,v:+v||0,own})),box=el('div'),tot=el('b',{class:'mono'}),sumUp=()=>tot.textContent=r0(L.reduce((t,x)=>t+(+x.v||0),0))+(o.unit||'');
  const draw=()=>{box.replaceChildren(...L.map((x,i)=>{const a=el('input',{type:'number',min:'0',step:'any',inputmode:'decimal',value:String(x.v||''),placeholder:'₹','aria-label':(x.t||'New item')+' amount',style:'min-width:0'});a.oninput=()=>{x.v=+a.value||0;sumUp()};
      let n;if(x.own){n=el('input',{type:'text',value:x.t,placeholder:'Name of the cost','aria-label':'Item name',style:'min-width:0'});n.oninput=()=>x.t=n.value}else n=el('span',{text:x.t});
      return el('div',{style:'display:grid;grid-template-columns:minmax(0,1fr) 110px;gap:8px;align-items:center;padding:7px 0;border-top:1px solid var(--line);font-size:14px'},n,a)}));sumUp()};
  draw();
  openOv(el('h2',{text:title}),el('p',{class:'hint',style:'margin:0',text:hint}),box,
    o.add?el('button',{class:'btn',type:'button',style:'width:100%',text:'+ Add another cost',onclick:()=>{L.push({own:1,t:'',v:0});draw();const n=box.querySelectorAll('input[type=text]');n[n.length-1].focus()}}):null,
    el('p',{style:'margin:0'},'Total: ',tot),
    el('div',{class:'row'},el('button',{class:'btn primary',type:'button',text:'Save',onclick:()=>{if(L.some(x=>x.own&&+x.v>0&&!x.t.trim())){toast('Type a name for the new cost');return}o.save(L);closeOv();toast('Saved');renderAdmin()}}),el('button',{class:'btn',type:'button',text:'Cancel',onclick:closeOv})));
}
/* 🛒 Purchase prices: what each product and each item of a set costs to buy. Saved in the same place as the Profit page uses (pmake), so everything follows */
let tpBuyD=null;
const TP_ACC=['Cap','Boots','Mittens','Bow','Hair band','Leg socks','Shorts small','Shorts big'];
/* what goes in each set (owner, Dec 2026), used only until the product is saved once */
const TP_SET={'HALF ROMBER':['Cap','Boots','Mittens'],'FULL ROMBER':['Cap'],'PANT TYPE ROMBER':['Cap','Boots'],'Affordable HALF ROMBER':['Cap'],'Affordable FULL ROMBER':['Cap']};
function tpBuy(){
  const cfg=tpCfg(),PM=cfg.pmake||{},K=tpCom(cfg),sold={};
  (adminOrders||[]).filter(o=>o.codStatus!=='returned').forEach(o=>linesOf(o).forEach(l=>{const k=tpProd(l);if(k&&!/\+/.test(k))sold[k]=(sold[k]||0)+(+l.qty||1)}));
  const keys=[...new Set([...products.filter(p=>p.active!==false).map(p=>tpProd({product:p.name,type:p.type})),...Object.keys(sold),...Object.keys(PM)])].filter(Boolean).sort((a,b)=>(sold[b]||0)-(sold[a]||0));
  if(!tpBuyD){const acc=(Array.isArray(cfg.acc)?cfg.acc:[]).map(a=>({n:a.n,c:+a.c||0})),P={},add=(n,c)=>{const x=acc.find(a=>a.n.toLowerCase()===String(n).toLowerCase());if(!x)acc.push({n,c:+c||0});else if(!x.c&&+c)x.c=+c};
    TP_ACC.forEach(n=>add(n,0));Object.values(PM).forEach(m=>(Array.isArray(m.extras)?m.extras:[]).forEach(e=>e.n&&add(e.n,e.c)));
    keys.forEach(k=>{const m=PM[k];P[k]={buy:m&&+m.buy||0,set:(m&&Array.isArray(m.extras)?m.extras.map(e=>({n:e.n,q:+e.q||1})):(TP_SET[k]||[]).map(n=>({n,q:1})))}});tpBuyD={acc,P,dirty:0}}
  const D=tpBuyD;keys.forEach(k=>D.P[k]=D.P[k]||{buy:0,set:[]});
  const priceOf=n=>(D.acc.find(a=>a.n===n)||{}).c||0,draws=[],stat=el('div',{class:'hint',style:'margin:0;font-weight:600'}),bar=el('div',{hidden:!D.dirty,style:'position:sticky;bottom:78px;z-index:5'},el('button',{class:'btn primary',type:'button',style:'width:100%;box-shadow:0 6px 20px rgba(0,0,0,.25)',text:'Save purchase prices',onclick:()=>save()}));
  const all=()=>{draws.forEach(f=>f());const n=keys.filter(k=>D.P[k].buy>0).length;stat.textContent=n+' of '+keys.length+' products have a price';bar.hidden=!D.dirty},touch=()=>{D.dirty=1;all()};
  const numI=(v,lbl,f)=>{const i=el('input',{type:'number',min:'0',step:'any',inputmode:'decimal',value:v?String(v):'',placeholder:'₹','aria-label':lbl,style:'min-width:0;width:100%'});i.oninput=()=>{f(+i.value||0);touch()};return i};
  const save=()=>{if(D.acc.some(a=>a.c>0&&!a.n.trim())){toast('Type a name for the new item');return}
    const acc=D.acc.filter(a=>a.n.trim()).map(a=>({n:a.n.trim(),c:a.c})),now=tpCfg(),pm=Object.assign({},now.pmake);
    keys.forEach(k=>{const x=D.P[k];if(!(x.buy>0)&&!pm[k])return;pm[k]=Object.assign({},pm[k],{buy:x.buy,extras:x.set.filter(e=>acc.some(a=>a.n===e.n)).map(e=>({n:e.n,c:priceOf(e.n),q:e.q}))})});
    tpPut({pmake:pm,acc});tpBuyD=null;toast('Saved');renderAdmin()};
  const accBox=el('div'),accDraw=()=>accBox.replaceChildren(...D.acc.map((a,i)=>{const own=!TP_ACC.includes(a.n)||a.own;let n;
    if(own){a.own=1;n=el('input',{type:'text',value:a.n,placeholder:'Name of the item','aria-label':'Item name',style:'min-width:0;width:100%'});n.onchange=()=>{const was=a.n,to=n.value.trim();if(to&&D.acc.some(b=>b!==a&&b.n.toLowerCase()===to.toLowerCase())){toast(to+' is already in the list');n.value=was;return}a.n=to;Object.values(D.P).forEach(p=>p.set.forEach(e=>{if(e.n===was)e.n=to}));touch();cards()}}else n=el('span',{text:a.n});
    return el('div',{style:'display:grid;grid-template-columns:minmax(0,1fr) 110px;gap:8px;align-items:center;padding:7px 0;border-top:1px solid var(--line);font-size:15px'},n,numI(a.c,(a.n||'New item')+' price of one',v=>a.c=v))}));
  const list=el('div',{style:'display:grid;gap:10px'}),cards=()=>{draws.length=0;list.replaceChildren(...keys.map(k=>{const x=D.P[k],out=el('div',{style:'display:grid;gap:4px;font-size:14px'}),chips=el('div',{style:'display:flex;flex-wrap:wrap;gap:6px'});
      const dr=()=>{chips.replaceChildren(...D.acc.filter(a=>a.n.trim()).map(a=>{const e=x.set.find(s=>s.n===a.n);
          if(!e)return el('button',{class:'btn',type:'button',style:'padding:6px 10px;font-size:13px',text:'+ '+a.n,'aria-label':'Add '+a.n+' to '+k,onclick:()=>{x.set.push({n:a.n,q:1});touch()}});
          return el('span',{style:'display:inline-flex;align-items:center;border:2px solid var(--accent);background:var(--accent-soft);border-radius:10px;font-size:13px;font-weight:600'},el('button',{type:'button',style:'border:0;background:none;padding:6px 4px 6px 10px;font:inherit;color:inherit;min-height:36px',text:'✓ '+a.n+(e.q>1?' ×'+e.q:''),'aria-label':'One more '+a.n+' in '+k,onclick:()=>{e.q++;touch()}}),el('button',{type:'button',style:'border:0;background:none;padding:6px 10px 6px 6px;font:inherit;color:inherit;min-height:36px',text:'−','aria-label':'One less '+a.n+' in '+k,onclick:()=>{if(e.q>1)e.q--;else x.set=x.set.filter(s=>s!==e);touch()}}))}));
        const L=x.set.filter(e=>e.n),ex=L.reduce((t,e)=>t+priceOf(e.n)*e.q,0),miss=L.filter(e=>!priceOf(e.n)).map(e=>e.n),ln=(t,v,b)=>el('div',{style:'display:flex;justify-content:space-between;gap:8px'+(b?';font-weight:700;border-top:1px solid var(--line);padding-top:6px;font-size:15px':'')},el('span',{text:t}),el('span',{class:'mono',text:v}));
        const m=PM[k]||{},rest=(+m.bring||0)+(+m.work||0);
        out.replaceChildren(...(x.buy>0?[ln('Plain product',r0(x.buy)),...L.filter(e=>priceOf(e.n)).map(e=>ln(e.n+(e.q>1?' ×'+e.q:''),r0(priceOf(e.n)*e.q))),...(rest?[ln('Bringing and hand work',r0(rest))]:[]),ln('You buy it for',r0(x.buy+ex+rest),1)]:[el('span',{class:'hint',style:'margin:0',text:'Type the price to see what the full set costs you.'})]),
          ...(miss.length&&x.buy>0?[el('span',{class:'hint',style:'margin:0;font-weight:600',text:'⚠️ No price yet: '+miss.join(', ')+'. Type it at the top.'})]:[]))};
      draws.push(dr);
      return el('div',{class:'panel',style:'background:var(--bg);gap:10px;padding:12px'},el('div',{style:'display:grid;grid-template-columns:minmax(0,1fr) 110px;gap:10px;align-items:center'},el('div',{},el('b',{text:k}),el('div',{class:'hint',style:'margin:0',text:sold[k]?sold[k]+' sold this month':'Not sold this month'})),numI(x.buy,k+' purchase price',v=>x.buy=v)),el('div',{class:'hint',style:'margin:0',text:'Goes in the set (tap to add, − to take away):'}),chips,out)}));all()};
  accDraw();cards();
  return[el('div',{class:'panel'},el('h3',{text:'🛒 Purchase prices'}),el('p',{class:'hint',style:'margin:0',text:'Type what you really pay the supplier for one. The Profit and Daily cover pages use these prices by themselves. Do not add printing, box or courier here.'}),stat,
      tpSync==='phone'?el('p',{class:'hint',style:'margin:0;font-weight:600',text:'⚠️ Saved only on this device for now. Type the prices on one phone only.'}):''),
    el('div',{class:'panel'},el('h3',{text:'🧢 Items of a set'}),el('p',{class:'hint',style:'margin:0',text:'Price of one. Type once: it changes in every set.'}),accBox,el('button',{class:'btn',type:'button',style:'width:100%',text:'+ Add another item',onclick:()=>{D.acc.push({n:'',c:0,own:1});accDraw();const q=accBox.querySelectorAll('input[type=text]');q[q.length-1].focus()}})),
    el('div',{class:'panel'},el('h3',{text:'👶 Products'}),el('p',{class:'hint',style:'margin:0',text:'If the supplier gives the whole set for one price, type that price and take away the items below it.'}),list),bar];
}
function tpProfit(){
  const{f1,num,sum,kpi,li}=tpU,m=adminMonth,td=todayStr,now=m===td.slice(0,7),cfg=tpCfg(),K=tpCom(cfg),PM=cfg.pmake||{},has=k=>+(PM[k]||{}).buy>0,C={cost:+cfg.pfCost||TP_COST.cost,del:K.del,fix:tpFix(cfg)},loan=+(cfg.loan??15000)||0;
  const save=o=>{tpPut(o);renderAdmin()};
  const days=monthDates(m).map(ymd),past=now?days.filter(d=>d<td):days,/* COD not delivered yet: the customer has not paid, so the whole order (amount and its costs) waits */wait=o=>o.payment==='cod'&&!/^(delivered|paid|returned)$/.test(o.codStatus||''),O0=(adminOrders||[]).filter(o=>!now||o.date<td),W=O0.filter(wait),O=O0.filter(o=>!wait(o)),back=o=>o.codStatus==='returned',n=O.length;
  const sp=sum(past,d=>adminAd[d]),ads=sp*(1+GST_RATE);
  if(!n)return[el('div',{class:'panel'},el('h3',{text:'💰 Profit · '+monFull(m)}),el('div',{class:'empty',text:'No orders to count yet for this month (counted till yesterday).'}))];
  /* product cost: plain price + common costs when all products of the order have a plain price, else the usual cost of an order */
  const costOf=o=>tpOrderCost(o,cfg);
  const S=sum(O.filter(o=>!back(o)),o=>(+o.amount||0)-(+o.discount||0)),P=sum(O,costOf),D=sum(O,o=>back(o)?C.del*2:C.del),SG=sum(O.filter(o=>!back(o)),o=>+o.amount||0),SB=sum(O.filter(back),o=>+o.amount||0),SX=SG-S,SW=sum(W,o=>+o.amount||0),G=S-P-D,A=G-ads,fix=C.fix*past.length/days.length,R=A-fix,rt=O.filter(back).length;
  const aov=S/n,g1=G/n,a1=ads/n,be=G>0?S/G:0,roas=ads?S/ads:0,needO=A>0?Math.ceil(C.fix/(A/n)):0,wd=days.filter(d=>!isHoliday(d)).length,pace=Math.round(n/Math.max(1,past.filter(d=>!isHoliday(d)).length)*wd),pct=x=>f1(x*100)+'%',mny=x=>(x<0?'−':'')+rs(Math.abs(x));
  /* more = lines shown when the row is tapped: where the number comes from, and the button to change it */
  const row=(t,v,w,c,b,more)=>{const top=el(more?'summary':'div',{style:'list-style:none;'+(more?'cursor:pointer;min-height:36px':'')},el('div',{style:'display:flex;justify-content:space-between;gap:8px;font-size:14px'+(b?';font-weight:700':'')},el('span',{},t,more?el('span',{'aria-hidden':'true',style:'color:var(--muted)',text:'  ▾'}):''),el('span',{class:'mono',text:mny(v)})),
    el('div',{style:'height:12px;background:var(--sunk);border-radius:6px;overflow:hidden;margin-top:3px'},el('div',{style:`height:100%;width:${Math.min(100,Math.max(1,w/S*100))}%;background:${c};border-radius:6px`})));
    if(!more)return el('div',{style:'margin:7px 0'},top);
    const key=t.replace(/[^a-z]/gi,'').slice(0,8),d=el('details',{style:'margin:7px 0',open:tpFold.has(key)},top,el('div',{style:'background:var(--bg);border-radius:10px;padding:8px 12px;margin:6px 0 10px;display:grid;gap:6px;font-size:14px'},...more));d.ontoggle=()=>d.open?tpFold.add(key):tpFold.delete(key);return d};
  const ln2=(t,v,b)=>el('div',{style:'display:flex;justify-content:space-between;gap:10px'+(b?';font-weight:700;border-top:1px solid var(--line);padding-top:6px':'')},el('span',{text:t}),el('span',{class:'mono',style:'white-space:nowrap',text:v})),why=t=>el('div',{class:'hint',style:'margin:0',text:t}),edit=(t,f)=>el('button',{class:'btn',type:'button',style:'width:100%',text:(/^🛒/u.test(t)?'':'✏️ ')+t,onclick:f});
  const CP=tpCostParts(O,cfg),packed=K.print+K.tag+K.box+K.cover+K.small,NM={plain:'Plain product',set:'Cap, boots and others in the set',add:'Bows and add-ons sold',print:'Printing',tag:'Tag inside',box:'Box',cover:'Courier cover',small:'Small things (sticker, padding, damage)'};
  const FXL=[...TP_FIX.map(([k,t,d])=>[k,t,+((cfg.fx||{})[k]??d)||0]),...(Array.isArray(cfg.fxx)?cfg.fxx:[]).filter(x=>x&&x.n&&+x.a>0).map((x,i)=>['own'+i,String(x.n),+x.a,1])];
  const editProd=()=>tpNumSheet('✏️ Product cost of one order','For one order, before the courier. The courier is counted in Delivery, so do not add it here.',[['plain','Plain product (average)',Math.max(0,Math.round((C.cost-packed)*10)/10)],...TP_COM.filter(([k])=>k!=='del').map(([k,t])=>[k,t,K[k]])],{unit:' an order',save:L=>{const com=Object.assign({},cfg.com,{del:K.del});L.forEach(x=>{if(x.k!=='plain')com[x.k]=x.v});tpPut({com,pfCost:Math.round(L.reduce((t,x)=>t+x.v,0)*10)/10})}});
  const editDel=()=>tpNumSheet('✏️ Delivery of one order','What you pay for one parcel. If the courier is already inside your product cost, type 0 here, or it is counted two times.',[['del','Courier for one order',K.del]],{unit:' an order',save:L=>tpPut({com:Object.assign({},cfg.com,{del:L[0].v})})});
  const editFix=()=>tpNumSheet('✏️ Fixed costs of one month','What you pay every month, with or without orders. Do not add ads, product or courier here. EMI is kept apart.',FXL,{unit:' a month',add:1,save:L=>{const fx=Object.assign({},cfg.fx),old=Array.isArray(cfg.fxx)?cfg.fxx.filter(x=>x&&x.n&&+x.a>0):[],fxx=[];L.forEach(x=>{if(!x.own){fx[x.k]=x.v;return}if(!(x.v>0)||!x.t.trim())return;const was=/^own/.test(x.k||'')?old[+x.k.slice(3)]:null;fxx.push(was&&was.a===x.v?Object.assign({},was,{n:x.t.trim()}):{n:x.t.trim(),a:x.v,v:x.v,p:'1'})});tpPut({fx,fxx})}});
  const out=[];
  out.push(el('div',{class:'panel',style:'border:2px solid var('+(R>=0?'--ok':'--warn')+')'},el('h3',{text:'💰 Real profit · '+monFull(m)}),now?el('div',{class:'hint',style:'margin:0',text:'1 to '+past.length+' '+MON[+m.slice(5)-1]+' · '+n+' orders'}):el('div',{class:'hint',style:'margin:0',text:n+' orders'}),
    why('Tap a line to see where it comes from and to change it.'),
    el('div',{},row('Sales',S,S,'var(--c-prem)',1,[ln2('Amount of all '+O0.length+' orders',rs(SG+SB+SW)),W.length?ln2('− '+W.length+' COD not delivered yet',rs(SW)):'',rt?ln2('− '+rt+' returned COD',rs(SB)):'',SX?ln2('− Discounts given',rs(SX)):'',ln2('Total sales',rs(S),1),why('The real amount of every order in All orders, added one by one.'+(W.length?' COD orders on the way are left out, with their product and courier cost. They come in when the COD page shows Delivered.':'')+(now?' Counted till yesterday.':''))]),
      row('− Product cost',-P,P,'var(--c-aff)',0,[...Object.keys(NM).filter(k=>CP.T[k]>0).map(k=>ln2(NM[k],rs(CP.T[k]))),ln2('Total: '+n+' orders × '+rs(P/n),rs(P),1),why((CP.typed?CP.typed+' orders use the plain prices you typed for each product. ':'')+(CP.usual?CP.usual+' orders use the usual cost, '+rs(CP.pf)+' an order.':'')+' The courier is not in this.'),edit('Change product cost',editProd),edit('🛒 Open purchase prices',()=>{tpView='buy';renderAdmin()})]),
      row('− Delivery'+(rt?' + '+rt+' returned':''),-D,D,'var(--c-aff)',0,[ln2(n+' orders × '+rs(C.del),rs(n*C.del)),rt?ln2(rt+' came back (paid again)',rs(rt*C.del)):'',why('Courier you pay. If your product cost already has the courier in it, make this 0.'),edit('Change delivery',editDel)]),
      row('− Meta ads (+GST)',-ads,ads,'var(--c-one)',0,[ln2('Ad spend',rs(sp)),ln2('GST '+f1(GST_RATE*100)+'%',rs(ads-sp)),why('Comes by itself from Meta. Nothing to type.')]),
      row('= Left after ads',A,Math.abs(A),A>=0?'var(--ok)':'#b42318',1,[ln2('Sales',rs(S)),ln2('− Product, delivery, ads',rs(P+D+ads)),ln2('Left',mny(A),1),why('This money must pay salary, rent and the other fixed costs. It is '+mny(A/n)+' an order.')]),
      row('− Fixed costs ('+past.length+' days)',-fix,fix,'var(--muted)',0,[...FXL.filter(x=>x[2]>0).map(x=>ln2(x[1],rs(x[2]))),ln2('One month',rs(C.fix),1),ln2(past.length+' of '+days.length+' days',rs(fix)),edit('Change fixed costs',editFix)]),
      row('= Real profit',R,Math.abs(R),R>=0?'var(--ok)':'#b42318',1,[ln2('Left after ads',mny(A)),ln2('− Fixed costs',rs(fix)),ln2('Real profit',mny(R),1),loan?why('EMI and loans ('+rs(loan)+' a month) are not in this. For these days they need '+rs(loan*past.length/days.length)+(R>=loan*past.length/days.length?', and this profit covers it.':', so '+rs(loan*past.length/days.length-R)+' is short.')):''])),
    tpSync==='phone'?el('p',{class:'hint',style:'margin:0;font-weight:600',text:'⚠️ These costs are saved only on this device. Another phone or computer shows its own numbers.'}):'',
    el('p',{style:'margin:0;font-weight:600;color:var('+(R>=0?'--ok':'--warn')+')',text:G<=0?'⛔ Orders lose money even before ads. Fix the price or cost first.':A<0?'⛔ Ads take more than the orders leave. Do not raise the budget.':R<0?'⚠️ Ads pay for themselves, but the orders do not cover the fixed costs yet.':'✅ Ads and fixed costs are both covered.'})));
  out.push(el('div',{class:'panel'},el('h3',{text:'⚖️ Break-even'}),el('div',{class:'kpis'},kpi(needO||'—','Orders a month to cover all','at this speed: '+pace),...(loan&&A>0?[kpi(Math.ceil((C.fix+loan)/(A/n)),'To pay EMI and loans too',rs(loan)+' a month')]:[]),kpi(needO?f1(needO/wd):'—','Orders a day',wd+' working days'),
      kpi(roas?f1(roas)+'x':'—','Your ROAS','with GST, all sales'),kpi(be?f1(be)+'x':'—','Break-even ROAS','before fixed costs')),
    el('p',{class:'hint',style:'margin:0',text:'ROAS here divides all sales by ad spend, also orders from old customers and Instagram. So the ads alone do less than this number.'})));
  const lim=g1>0?a1/g1:9,room=G>0&&lim<.5;
  out.push(el('div',{class:'panel'},el('h3',{text:'📝 4 numbers before raising the budget'}),el('div',{},li('1️⃣','Selling price: '+rs(aov)+' an order',''),li('2️⃣','Product cost: '+rs(P/n),'Left after it: '+rs(aov-P/n)),li('3️⃣','Delivery and returns: '+rs(D/n),rt?rt+' COD orders came back ('+pct(rt/n)+' of orders)':'No returned COD order marked this month'),
      li('4️⃣','Most an order can take for ads: '+mny(g1),'Now it takes '+rs(a1)+' ('+(g1>0?pct(lim):'—')+' of that). Above '+rs(Math.max(0,g1))+' every order is a loss.')),
    el('p',{style:'margin:0;font-weight:600',text:!ads?'No ad spend is recorded for these days.':room?'👉 There is room: raise the budget about 25%, wait 3 days, and go on only if ad cost an order stays under '+rs(g1/2)+'.':'👉 Keep the budget. First improve conversion, price or product cost.'})));
  const cm=TP_COM.map(([k,t])=>{const i=el('input',{id:'tp-com-'+k,type:'number',min:'0',step:'any',inputmode:'decimal',value:String(K[k])});return[k,i,el('label',{class:'f',for:'tp-com-'+k},t,i)]});
  out.push(el('details',{class:'panel'},el('summary',{style:'cursor:pointer;font-weight:600',text:'📦 Common costs: '+r0(K.print+K.tag+K.box+K.cover+K.small+K.del)+' on a boxed product'}),
    el('p',{class:'hint',text:'The same for every product. Set them once. ₹90 for printing is about 2 sq ft of a ₹250 sheet. If the customer pays for the courier (DTDC, Professional), it is not your cost. If you often send those free, raise the small things a little.'}),
    el('div',{class:'form2'},...cm.map(x=>x[2])),el('button',{class:'btn primary',type:'button',style:'margin-top:10px',text:'Save common costs',onclick:()=>{const o={};cm.forEach(([k,i])=>o[k]=+i.value||0);save({com:o});toast('Saved')}})));
  /* product by product */
  const by={};O.filter(o=>!back(o)).forEach(o=>linesOf(o).forEach(l=>{const k=tpProd(l);if(!k||!(+l.amount>0))return;if(!itemsOf(o).length&&/\+/.test(l.product))return;const x=by[k]=by[k]||{q:0,a:0};x.q+=+l.qty||1;x.a+=+l.amount}));
  const mar=cfg.margin==null?15:+cfg.margin,fixO=C.fix/Math.max(1,pace),edits={},st0=PM;
  const pctI=el('input',{id:'tp-margin',type:'number',min:'0',max:'80',step:'any',inputmode:'decimal',value:String(mar),style:'width:90px'});
  const cards=Object.keys(by).sort((x,y)=>by[y].a-by[x].a).map(k=>{const x=by[k],avg=x.a/x.q,o=st0[k]||{},E=edits[k]={buy:+o.buy||0,price:+o.price||Math.round(avg)},res=el('div',{style:'display:grid;gap:4px'});
    const num=(id,lbl,v,ph)=>{const i=el('input',{type:'number',min:'0',inputmode:'numeric',value:v||'',placeholder:ph,style:'width:100%;min-width:0','aria-label':lbl+' of '+k});i.oninput=()=>{E[id]=+i.value||0;E.touch=1;draw()};return[i,el('label',{class:'f'},lbl,i)]};
    const b=num('buy','Plain price',E.buy,'₹ supplier'),p=num('price','Selling price',E.price,'₹');
    const draw=()=>{if(!(E.buy>0)){res.replaceChildren(el('span',{class:'hint',style:'margin:0',text:'Type the plain price to see the cost and the right selling price.'}));return}
      const y=Object.assign({},o,{buy:E.buy}),v=tpPiece(y,K)+tpPack(tpBoxed(k,y),K)+C.del+a1,all=v+fixO,g=E.price-all,want=Math.min(80,Math.max(0,+pctI.value||0)),ask=tpAsk(all,want),t=tpTone(E.price,all,v,want);
      res.replaceChildren(el('div',{style:'display:flex;justify-content:space-between;gap:8px'},el('span',{text:'Full cost, everything in'}),el('b',{class:'mono',text:rs(all)})),
        el('div',{style:'display:flex;justify-content:space-between;gap:8px'},el('span',{text:g>=0?'Profit on one':'Loss on one'}),el('b',{class:'mono',style:'color:'+(g>=0?'var(--ok)':'#b42318'),text:rs(Math.abs(g))+' ('+f1(tpPct(E.price,all))+'%)'})),
        el('b',{style:'font-size:14px;color:'+t[1],text:t[0]}),
        el('div',{style:'display:flex;justify-content:space-between;align-items:center;gap:8px;background:var(--accent-soft);border-radius:10px;padding:8px 10px'},el('span',{},'For '+want+'% profit: ',el('b',{class:'mono',text:rs(ask)})),E.price===ask?el('span',{text:'✓'}):el('button',{class:'btn',type:'button',style:'padding:6px 12px;font-size:13px',text:'Use',onclick:()=>{E.price=ask;E.touch=1;p[0].value=ask;draw()}})),
        ...(tpMove(avg,E.price,v)?[el('span',{class:'hint',style:'margin:0',text:tpMove(avg,E.price,v)})]:[]))};
    E.draw=draw;draw();
    return el('div',{class:'panel',style:'background:var(--bg);gap:10px;padding:12px'},el('div',{style:'display:flex;justify-content:space-between;gap:8px;align-items:center'},el('div',{},el('b',{text:k}),el('div',{class:'hint',style:'margin:0',text:x.q+' sold · average '+rs(avg)})),el('button',{class:'btn',type:'button',style:'padding:6px 10px;font-size:13px',text:'🧮 Details',onclick:()=>tpCostSheet(k,{price:avg,pct:Math.min(80,Math.max(0,+pctI.value||0)),ads:a1,fix:fixO})})),
      el('div',{style:'display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px'},b[1],p[1]),res)});
  pctI.oninput=()=>Object.values(edits).forEach(e=>e.draw());
  if(cards.length)out.push(el('div',{class:'panel'},el('h3',{text:'🏷️ Price and profit of each product'}),
    el('label',{for:'tp-margin',style:'display:flex;justify-content:space-between;align-items:center;gap:10px;font-weight:600'},'Profit you want %',pctI),
    el('p',{class:'hint',style:'margin:0',text:'Profit here is what stays after everything: product, print, packing, courier, ads, salary and rent. Prices typed here are for planning. They do not change the order form or old orders.'}),...cards,
    el('button',{class:'btn primary',type:'button',text:'Save prices and profit %',onclick:()=>{const o=Object.assign({},PM);Object.keys(edits).forEach(k=>{const e=edits[k];if(e.touch)o[k]=Object.assign({},o[k],{buy:e.buy,price:e.price})});save({pmake:o,margin:Math.min(80,Math.max(0,+pctI.value||0))});toast('Saved')}}),
    el('p',{class:'hint',style:'margin:0',text:'The share of salary and rent is '+rs(fixO)+' an order at '+pace+' orders a month. More orders make it smaller, and the price you need goes down.'})));
  const box=(id,t,v)=>{const i=el('input',{id:'tp-'+id,type:'number',min:'0',inputmode:'numeric',value:String(v)});return[id,i,el('label',{class:'f',for:'tp-'+id},t,i)]},fx=cfg.fx||{};
  const X=TP_FIX.map(([k,t,d])=>box('fx-'+k,t,fx[k]??d)),tot=el('b',{class:'mono'}),ownT=sum(tpOwn(cfg),x=>x.a),drawT=()=>tot.textContent=rs(sum(X,x=>x[1].value)+ownT)+(ownT?' (with '+rs(ownT)+' of your own items from Daily cover)':'');X.forEach(x=>x[1].oninput=drawT);drawT();const ln=box('loan','EMI and loan payments a month (cash you pay, not a cost)',loan);
  out.push(el('details',{class:'panel'},el('summary',{style:'cursor:pointer;font-weight:600',text:'🏠 Monthly costs: '+rs(C.fix)+' ('+rs(C.fix/Math.max(1,pace))+' on every order)'}),
    el('p',{class:'hint',text:'These come every month, with or without orders. More orders make the share of each order smaller. Meta ads, product, print, packing and courier are not here: they are counted by order.'}),el('div',{class:'form2'},...X.map(x=>x[2])),el('p',{},'Total a month: ',tot),ln[2],
    el('p',{class:'hint',text:'Paying back a loan is not a cost, only its interest is. But the money still has to come from the profit, so it is counted apart. A machine bought once is spread: ₹24,000 for 24 months = ₹1,000 a month.'}),
    el('button',{class:'btn primary',type:'button',text:'Save monthly costs',onclick:()=>{const o={};X.forEach(([k,i])=>o[k.slice(3)]=+i.value||0);save({fx:o,loan:+ln[1].value||0});toast('Saved')}})));
  const F=[box('pfCost','Usual product cost of an order ₹ (used until the plain prices are typed)',C.cost)];
  out.push(el('details',{class:'panel'},el('summary',{style:'cursor:pointer;font-weight:600',text:'⚙️ Other numbers used'}),el('div',{style:'display:grid;gap:10px;margin-top:10px'},...F.map(x=>x[2])),el('button',{class:'btn primary',type:'button',style:'margin-top:10px',text:'Save',onclick:()=>{const o={};F.forEach(([k,i])=>o[k]=+i.value||0);save(o);toast('Saved')}})));
  return out;
}
/* people who left: what they did, month by month (from the months loaded), to learn from */
function tpLeft(ms,O,L){
  const gone=staff.filter(s=>s.sales&&staffGone(s,todayStr.slice(0,7))),mm=ms.slice().reverse();
  const cards=gone.map(s=>{const rows=mm.map(m=>{const o=O.filter(x=>x.staffId===s.id&&x.date.slice(0,7)===m),l=tpU.sum(L.filter(x=>x.staffId===s.id&&x.date.slice(0,7)===m),x=>x.leads);return[MON[+m.slice(5)-1],o.length,tpU.num(l),l>=o.length&&l?tpU.f1(o.length/l*100)+'%':'—',rs(tpU.sum(o,x=>x.amount))]}).filter(r=>r[1]||r[2]!=='0');
    return rows.length?el('div',{style:'border-top:1px solid var(--line);padding:10px 0'},el('b',{text:s.name+(s.left?' · last day '+dm(s.left)+'/'+s.left.slice(0,4):'')}),tpU.tbl(['Month','Orders','Leads','Conversion','Sales'],rows)):null}).filter(Boolean);
  return cards.length?el('details',{class:'panel'},el('summary',{style:'cursor:pointer;font-weight:600',text:'📁 People who left ('+cards.length+')'}),...cards):'';
}
/* ---- staff who left: gone from this month's lists, kept in the months they worked ----
   s.left = last working day (needs the new Code.gs). Without it: a sales person who is not on check-in and has no order,
   lead or attendance in the shown month. */
function staffGone(s,m){
  if(!s||!m)return false;if(s.left)return s.left.slice(0,7)<m;
  if(s.active!==false||s.id==='fida')return false;
  const j=rpCache[m];if(!j)return true;
  return !['orders','att'].some(k=>(j[k]||[]).some(r=>r.staffId===s.id))&&!(j.sales||[]).some(r=>r.staffId===s.id&&+r.leads>0);
}
function leaveSheet(s){
  const back=!!s.left||s.active===false,d=el('input',{id:'lv-d',type:'date',value:s.left||todayStr,max:todayStr});
  const send=async(left,btn)=>{btn.disabled=true;
    try{await call('saveStaff',{adminPin,staff:{id:s.id,name:s.name,role:s.role,salary:s.salary,pin:s.pin||'',order:s.order,sales:s.sales,active:!left,left,email:s.email||'',access:left?[]:(s.access||[]),hours:s.hours||0,
        ...(can('salary')?{payFixed:!!s.payFixed,fixedFrom:s.fixedFrom||'',fixedTo:left&&s.payFixed?left.slice(0,7):(left?s.fixedTo||'':''),allowHist:s.allowHist||[],allowanceName:s.allowanceName||''}:{})}});
      closeOv();toast(left?s.name+' is marked as left':s.name+' is back');await reload();
      if(left&&!(staff.find(x=>x.id===s.id)||{}).left)toast('Hidden. The last day and login block need the new Code.gs')}
    catch(e){toast(e.message);btn.disabled=false}};
  openOv(el('h2',{text:s.name+' · left Couplo'}),el('p',{text:'After this, '+s.name+' does not show in check-in, this month\'s lists or the login. All old orders, leads, attendance and salary stay for the months worked.'}),
    el('label',{class:'f',for:'lv-d'},'Last working day',d),
    el('div',{class:'row'},el('button',{class:'btn primary',type:'button',text:s.left?'Save date':'Mark as left',onclick:e=>{if(!d.value){toast('Pick the last working day');return}send(d.value,e.currentTarget)}}),
      back?el('button',{class:'btn',type:'button',text:'Working again',onclick:e=>send('',e.currentTarget)}):null,el('button',{class:'btn',type:'button',text:'Cancel',onclick:closeOv})));
}
/* ---- 🧾 Expenses: the same entries as the Money tab, in one simple page. Categories and items (words) are shared:
   a word added here tags the matching bank rows now and in every later statement upload. ---- */
let EXPO=new Set();
function viewExpense(){
  if(!MNY.ym)MNY.ym=ymOf(new Date());
  const root=el('div',{style:'display:flex;flex-direction:column;gap:12px;max-width:760px'});MNY.root=root;mnyDraw();
  if(!MNY.data||MNY.data._ym!==MNY.ym)mnyLoad();return[root];
}
function expDraw(){
  const R=MNY.root,[y,m]=MNY.ym.split('-').map(Number),step=n=>{MNY.ym=ymOf(new Date(y,m-1+n,1));MNY.data=null;mnyDraw();mnyLoad()};
  const head=el('div',{class:'toolbar'},el('div',{class:'row'},el('button',{class:'btn',type:'button',text:'‹','aria-label':'Month before',disabled:MNY.ym<='2026-12',onclick:()=>step(-1)}),el('b',{style:'font-size:18px',text:MON[m-1]+' '+y}),el('button',{class:'btn',type:'button',text:'›','aria-label':'Next month',disabled:MNY.ym>=ymOf(new Date()),onclick:()=>step(1)})),
    el('button',{class:'btn primary',type:'button',text:'+ Add expense',onclick:()=>mnyEntrySheet(null)}));
  if(!MNY.data){R.replaceChildren(head,el('div',{class:'empty',text:MNY.busy?'Loading expenses…':(MNY.err||'Could not load')}));return}
  const D=MNY.data,E=D.entries.filter(mnyIsExp),sum=L=>L.reduce((a,e)=>a+Number(e.amount),0),un=E.filter(e=>!e.category_id),t=ymd(new Date()),yr=MNY.ym===ymOf(new Date());
  const kp=(l,v,s)=>el('div',{class:'kpi'},el('span',{text:l}),el('b',{class:'mono',text:v}),s?el('small',{text:s}):null);
  const out=[head,el('div',{class:'kpis'},kp('Spent this month',rs(sum(E)),E.length+' payments'),...(yr?[kp('Today',rs(sum(E.filter(e=>e.txn_date===t))))]:[]))];
  /* bank rows to settle: same name together, one choice for all of them */
  if(un.length){const g={};un.forEach(e=>{const k=(e.party||e.bank_text||'').trim().toLowerCase()||'#'+e.id;(g[k]=g[k]||[]).push(e)});
    const L=Object.values(g).sort((a,b)=>sum(b)-sum(a));
    out.push(el('div',{class:'panel',style:'border:2px solid var(--c-aff);gap:0'},el('h3',{text:'🏷️ Pick what these were for ('+un.length+')'}),el('p',{class:'hint',style:'margin:4px 0 8px',text:'From the bank statement. One choice settles every payment to the same name, and the next uploads too.'}),
      ...L.slice(0,12).map(v=>el('button',{type:'button',onclick:()=>mnyEntrySheet(v[0]),style:'all:unset;cursor:pointer;display:flex;gap:10px;align-items:center;padding:10px 0;border-top:1px solid var(--line)'},el('div',{style:'flex:1;min-width:0'},el('b',{style:'overflow-wrap:anywhere',text:v[0].party||(v[0].bank_text||'—').slice(0,40)}),el('div',{class:'hint',style:'margin:0',text:v.length+(v.length>1?' payments':' payment · '+dm(v[0].txn_date))})),el('b',{class:'mono',text:rs(sum(v))}),el('span',{class:'btn',style:'padding:6px 12px',text:'Pick'}))),
      L.length>12?el('p',{class:'hint',text:'+ '+(L.length-12)+' more names after these.'}):null))}
  const catBtn=mgrAccess?null:el('button',{class:'btn',type:'button',text:'+ New category',onclick:()=>mnyCatSheet(null)});
  out.push(el('div',{class:'toolbar'},el('h3',{style:'margin:0;font:600 19px var(--f-display)',text:'Categories'}),el('div',{class:'row'},el('button',{class:'btn',type:'button',text:'+ New item',onclick:()=>expItem('')}),catBtn)));
  ['B','C','D','E','F'].forEach(gr=>{const cs=D.categories.filter(c=>c.grp===gr&&c.kind==='out'&&(c.active||E.some(e=>e.category_id===c.id)));if(!cs.length)return;
    out.push(el('div',{class:'panel',style:'gap:0;padding:10px 14px'},el('div',{style:'display:flex;justify-content:space-between;gap:8px;padding:4px 0 8px'},el('b',{style:'color:var(--muted);font-size:13px',text:payName(gr)}),el('b',{class:'mono',text:rs(sum(E.filter(e=>cs.some(c=>c.id===e.category_id))))})),
      ...cs.map(c=>{const L=E.filter(e=>e.category_id===c.id),on=EXPO.has(c.id),words=(D.rules||[]).filter(r=>r.category_id===c.id),notes=[...new Set(L.map(e=>e.note).filter(Boolean))].filter(n=>!words.some(w=>w.pattern.toLowerCase()===n.toLowerCase())).slice(0,8);
        const chip=(txt,f)=>el('button',{type:'button',text:txt,onclick:f,style:'font:600 13px var(--f-body);padding:9px 12px;border-radius:999px;border:1px solid var(--line);background:var(--surface);color:var(--ink);cursor:pointer'});
        return el('div',{style:'border-top:1px solid var(--line)'},el('button',{type:'button','aria-expanded':String(on),onclick:()=>{on?EXPO.delete(c.id):EXPO.add(c.id);mnyDraw()},style:'all:unset;cursor:pointer;display:flex;justify-content:space-between;gap:8px;padding:12px 0;width:100%'},el('b',{text:(on?'▾ ':'▸ ')+c.name}),el('span',{class:'mono',text:L.length?rs(sum(L)):'—'})),
          on?el('div',{style:'padding-bottom:12px;display:flex;flex-direction:column;gap:8px'},el('div',{style:'display:flex;flex-wrap:wrap;gap:6px'},...words.map(w=>chip(w.pattern,()=>mnyEntrySheet(null,{cat:c.id,note:w.pattern}))),...notes.map(n=>chip(n,()=>mnyEntrySheet(null,{cat:c.id,note:n}))),chip('+ Item',()=>expItem(c.id)),mgrAccess?'':chip('✎ Rename',()=>mnyCatSheet(c))),
            ...L.slice(0,15).map(e=>el('button',{type:'button',onclick:()=>mnyEntrySheet(e),style:'all:unset;cursor:pointer;display:flex;justify-content:space-between;gap:8px;font-size:14px;padding:5px 0'},el('span',{style:'min-width:0;overflow-wrap:anywhere',text:dm(e.txn_date)+' · '+(e.note||e.party||(e.bank_text||'').slice(0,40)||'—')}),el('b',{class:'mono',text:rs(e.amount)}))),L.length>15?el('span',{class:'hint',text:'+ '+(L.length-15)+' more in Money → Cash out'}):''):'')})))});
  out.push(el('p',{class:'hint',text:'Tap an item to add an expense with it already filled. Transfers between your own accounts and Owner personal are not counted here. To upload a statement, open 💰 Money.'}));
  R.replaceChildren(...out.filter(Boolean));
}
function expItem(cat){
  const cs=MNY.data.categories.filter(c=>c.active&&c.kind==='out');
  const n=el('input',{id:'xi-n',maxlength:'60',placeholder:'e.g. KSEB, Airtel, tea shop name'}),c=el('select',{id:'xi-c'},el('option',{value:'',text:'Pick a category'}),...cs.map(x=>el('option',{value:x.id,text:x.name,selected:x.id===cat})));
  const save=el('button',{class:'btn primary',type:'button',text:'Add item',onclick:async()=>{const v=n.value.trim();if(v.length<4){toast('Type at least 4 letters, so other rows are not tagged by mistake');n.focus();return}if(!c.value){toast('Pick a category');return}
    save.disabled=true;try{const j=await mnyApi('moneySaveRule',{pattern:v,category_id:c.value});j._ym=MNY.ym;MNY.data=j;EXPO.add(c.value);closeOv();toast('Item added');mnyDraw()}catch(e){toast(e.message);save.disabled=false}}});
  openOv(el('h2',{text:'New expense item'}),el('p',{text:'Bank rows with this word in the name or details go to the category by themselves, now and in later statements. So type it the way the bank writes it.'}),
    el('label',{class:'f',for:'xi-n'},'Item, shop or person',n),el('label',{class:'f',for:'xi-c'},'Category',c),el('div',{class:'row'},save,el('button',{class:'btn',type:'button',text:'Cancel',onclick:closeOv})));setTimeout(()=>n.focus(),60);
}
/* ---- Cash split ticks (Dec 2026): "I sent this part" for each day and letter. Kept with the amount, so a tick goes
   away by itself when the amount changes. Saved on this phone, and in the sheet (Settings "cashTicks") once the new
   Code.gs is in. Changes the sheet has not got yet wait in cashTicksPend and are sent again later. ---- */
let cashTkSync='';
const cashTkRd=k=>{try{return JSON.parse(LS.get(k)||'{}')||{}}catch(e){return{}}};
const cashTkMix=(t,p)=>{Object.keys(p).forEach(id=>{t[id]=Object.assign({},t[id],p[id]);Object.keys(t[id]).forEach(k=>{if(!t[id][k])delete t[id][k]});if(!Object.keys(t[id]).length)delete t[id]});return t};
const cashTicked=(x,k)=>{const t=cashTkRd('cashTicks')[x.id];return!!t&&+t[k]>0&&+t[k]===+x[k]};
function cashTkPush(){if(cashTkSync==='phone')return;const p=cashTkRd('cashTicksPend');if(!Object.keys(p).length)return;const sent=JSON.stringify(p);
  call('cashTick',{adminPin,set:p}).then(()=>{cashTkSync='sheet';const now=cashTkRd('cashTicksPend'),was=JSON.parse(sent);
    Object.keys(was).forEach(id=>{Object.keys(was[id]).forEach(k=>{if(now[id]&&now[id][k]===was[id][k])delete now[id][k]});if(now[id]&&!Object.keys(now[id]).length)delete now[id]});LS.set('cashTicksPend',JSON.stringify(now))}).catch(()=>{})}
/* set = {rowId:{B:amount or 0 to untick}} */
function cashTkPut(set){LS.set('cashTicks',JSON.stringify(cashTkMix(cashTkRd('cashTicks'),set)));
  const p=cashTkRd('cashTicksPend');Object.keys(set).forEach(id=>p[id]=Object.assign({},p[id],set[id]));LS.set('cashTicksPend',JSON.stringify(p));cashTkPush()}
/* ticks that came with the saved days */
function cashTkGot(d){if(!d||!d.ticks){cashTkSync='phone';return}cashTkSync='sheet';LS.set('cashTicks',JSON.stringify(cashTkMix(d.ticks,cashTkRd('cashTicksPend'))));cashTkPush()}
/* sent = found in the statement, or ticked by hand. true / 'me' / false (not sent) / null (nothing to send) */
function cashSentAll(rows){const S=cashLinkSent(rows);rows.forEach(x=>{const s=S[x.id]=S[x.id]||{};CASH_ACC.forEach(a=>{if(s[a.k]!==true&&cashTicked(x,a.k))s[a.k]='me'})});return S}
/* ---- 💸 Cash split starts fresh: days before CASH_START are not added, not checked and not shown unless picked ---- */
const CASH_START='2026-12-21';
let cashOpen=null;
function cashOpening(){
  const T='🏦 All accounts start on '+dm(CASH_START),box=el('div',{class:'panel'},el('h3',{text:T}),el('div',{class:'hint',text:'Reading the bank balances…'}));
  (async()=>{try{
    const j=cashOpen||(cashOpen=await mnyApi('moneyOverview',{from:CASH_START,to:ymd(new Date())})),sum=(L,d)=>L.filter(e=>e.dir===d).reduce((t,e)=>t+Number(e.amount),0);
    const rows=(j.accounts||[]).filter(a=>a.active).sort((a,b)=>(a.letter||'Z')<(b.letter||'Z')?-1:1).map(a=>{
      const E=j.entries.filter(e=>e.account_id===a.id&&e.source==='statement'),o=(j.opening||[]).find(x=>x.account_id===a.id),b=E.filter(e=>e.balance!=null),f=b[b.length-1];   /* newest first, so the last one is the earliest */
      const op=o?Number(o.balance):f?Number(f.balance)-(f.dir==='in'?1:-1)*Number(f.amount):null,last=E.map(e=>e.txn_date).sort().pop();   /* no earlier statement: balance before the first row */
      return{a,op,i:sum(E,'in'),o:sum(E,'out'),last}});
    const ok=rows.filter(r=>r.op!=null),no=rows.filter(r=>r.op==null),tot=k=>ok.reduce((t,r)=>t+k(r),0);
    box.replaceChildren(el('h3',{text:T}),el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...['Account','Opening','In','Out','Now'].map(t=>el('th',{text:t})))),
        el('tbody',{},...rows.map(r=>el('tr',{},el('th',{text:(r.a.letter?r.a.letter+' · ':'')+r.a.name}),...(r.op==null?[el('td',{colspan:'4',style:'color:var(--warn)',text:'Upload the statement from '+dm(CASH_START)})]:[r.op,r.i,r.o,r.op+r.i-r.o].map((v,n)=>el('td',{class:'mono',style:n===3?'font-weight:700':'',text:rs(v)})))))),
        ok.length>1?el('tfoot',{},el('tr',{},el('th',{text:'Total'}),...[r=>r.op,r=>r.i,r=>r.o,r=>r.op+r.i-r.o].map(k=>el('td',{class:'mono',text:rs(tot(k))})))):'')),
      no.length&&can('money')?el('button',{class:'btn primary',type:'button',text:'Upload statements ('+no.length+' left)',onclick:()=>{adminView='money';MNY.view='up';renderAdmin()}}):'',
      el('p',{class:'hint',style:'margin:0',text:'Opening = the bank balance on the morning of '+dm(CASH_START)+', read from the statement. Money, Expenses and Cash split all count from this day. Older rows are kept, only not counted.'}));
  }catch(e){cashOpen=null;box.replaceChildren(el('h3',{text:T}),el('div',{class:'hint',text:e.message}))}})();
  return box;
}
/* ---- which account pays for what (Cash split guide; same letters as the split and the Money groups) ---- */
const PAY_FROM={
  B:['Anything that goes INTO the product or TO the customer',['Plain rompers, T-shirts, codsets, skirts','Caps, boots, mittens, bows, hair bands, leg socks','Hand work and stitching (Selva and others)','DTF sheets, vinyl sheets, print charge','Boxes, courier covers, tags, stickers, padding','A4 paper and ink for order slips','Delivery charge to bring stock to the shop','Courier to customers: India Post, Speed and Safe, ST, DTDC','COD parcels that came back','Reprint or replacement of a damaged piece']],
  C:['Money paid to PEOPLE for their work',['Staff salary: sales, design, video, accounts, printing','Salary advance and overtime','Weekly bonus and incentive','Video editor on monthly contract','Your own (owner) salary']],
  D:['Anything that BRINGS customers',['Meta ads and the GST on them','Boosted posts, influencer or collaboration payment','Canva, video and AI tools for content','Props and items for shoots']],
  E:['Keeping the SHOP running',['Rent','Electricity and water','WiFi, phone recharge','Leadvyne CRM and other office software','Tea, food, cleaning','Travel, petrol, trips to the unit','Books, pens, office paper','Repair and maintenance','Tables, machines and other equipment','EMI for phone, tab and bike','Bank charges']],
  F:['Only the GOLD LOAN',['Gold loan part payment','Gold loan interest']]};
const PAY_OTHER=[['Refund to a customer','A','Give it back from A before you split that day\'s money'],['House and family expenses','–','Take them from your own salary, not from A to F'],['Moving money between A to F','–','Not an expense. In Money, tag it "Transfer between own accounts"']];
let payOpen='';
/* group heading with the account it is paid from, e.g. "E · Common expense · fida indianbank" */
const payName=g=>{const a=(MNY.data&&MNY.data.accounts||[]).find(x=>x.letter===g&&x.active);return(/^[B-F]$/.test(g)?g+' · ':'')+(MON_GRP[g]||g)+(/^[B-F]$/.test(g)&&a?' · pay from '+a.name:'')};
function cashGuide(){
  const list=el('div'),q=el('input',{type:'search',id:'pg-q',placeholder:'Type the expense: tea, box, petrol…','aria-label':'Search an expense',style:'width:100%;padding:12px;border-radius:12px;border:1px solid var(--line);font:16px var(--f-body);background:var(--surface);color:var(--ink)'});
  const badge=k=>{const a=CASH_ACC.find(x=>x.k===k);return el('span',{style:'flex:0 0 36px;height:36px;border-radius:10px;color:#fff;font-weight:800;display:grid;place-items:center;font-size:17px;background:'+(a?a.c:'#6B7682'),text:k})};
  const row=(k,t,s)=>el('div',{style:'display:flex;gap:10px;align-items:center;padding:8px 0;border-top:1px solid var(--line)'},badge(k),el('div',{style:'min-width:0'},el('div',{style:'font-weight:600',text:t}),s?el('div',{class:'hint',style:'margin:0',text:s}):null));
  const draw=()=>{const w=q.value.trim().toLowerCase();
    if(w){const hit=[];CASH_ACC.forEach(a=>PAY_FROM[a.k][1].forEach(t=>{if(t.toLowerCase().includes(w))hit.push(row(a.k,t,'Pay from '+a.k+' · '+a.n))}));PAY_OTHER.forEach(([t,k,s])=>{if((t+' '+s).toLowerCase().includes(w))hit.push(row(k,t,s))});
      list.replaceChildren(...(hit.length?hit:[el('p',{class:'hint',style:'margin:0',text:'Not in the list. Ask: does it go into the product (B), to a person (C), to bring customers (D)? If none of these, it is E.'})]));return}
    list.replaceChildren(...CASH_ACC.map(a=>{const on=payOpen===a.k,[why,L]=PAY_FROM[a.k];return el('div',{style:'border-top:1px solid var(--line)'},
        el('button',{type:'button','aria-expanded':String(on),onclick:()=>{payOpen=on?'':a.k;draw()},style:'all:unset;cursor:pointer;display:flex;gap:10px;align-items:center;padding:10px 0;width:100%'},badge(a.k),el('div',{style:'flex:1;min-width:0'},el('b',{text:a.n}),el('div',{class:'hint',style:'margin:0',text:why})),el('span',{text:on?'▾':'▸'})),
        on?el('ul',{style:'margin:0 0 12px;padding-left:64px;line-height:1.7'},...L.map(t=>el('li',{text:t}))):null)}),...PAY_OTHER.map(([t,k,x])=>row(k,t,x)))};
  q.oninput=draw;draw();
  return el('div',{class:'panel'},el('h3',{text:'❓ Which account pays for this?'}),q,list,
    el('p',{class:'hint',style:'margin:0',text:'If an account is empty, wait for the next split. If you must take from another one, tag it as a transfer and put it back.'}));
}
/* ---- Dashboard: one line for each sales person, leads and orders day by day ---- */
let slDays=14,slOff=new Set(),slPick='';
const SL_COL=['var(--c-prem)','var(--c-aff)','var(--c-one)','var(--ok)','#D1495B','#7A6A58'],SL_DASH=['','7 4','2 4','10 3 2 3','',''];
function staffLines(){
  const box=el('div',{class:'panel'},el('h3',{text:'📈 Each sales person, day by day'}),el('div',{class:'hint',text:'Loading…'}));
  const td=todayStr,days=[...Array(slDays)].map((_,i)=>addDays(td,i-slDays+1)),ms=[...new Set(days.map(d=>d.slice(0,7)))];
  (async()=>{try{
    await Promise.all(ms.map(m=>rpCache[m]||call('month',{adminPin,month:m}).then(j=>rpCache[m]=j)));
    const P=salesStaff(),ix=new Map(days.map((d,i)=>[d,i])),L={},O={};P.forEach(s=>{L[s.id]=days.map(()=>0);O[s.id]=days.map(()=>0)});
    ms.forEach(m=>{(rpCache[m].sales||[]).forEach(x=>{if(L[x.staffId]&&ix.has(x.date))L[x.staffId][ix.get(x.date)]=+x.leads||0});(rpCache[m].orders||[]).forEach(o=>{if(O[o.staffId]&&ix.has(o.date))O[o.staffId][ix.get(o.date)]++})});
    const sum=a=>a.reduce((t,v)=>t+v,0),W=360,H=190,lf=26,rt=10,tp=10,bt=22,X=i=>lf+(W-lf-rt)*i/Math.max(1,days.length-1);
    const chart=(title,V,unit)=>{
      const who=P.map((s,i)=>({s,i,v:V[s.id]})).filter(x=>sum(x.v)>0);if(!who.length)return el('div',{},el('b',{text:title}),el('div',{class:'hint',text:'No '+unit+' in these days.'}));
      const on=who.filter(x=>!slOff.has(x.s.id)),top=Math.max(1,...on.flatMap(x=>x.v)),nt=top<=6?top:4,mx=top<=6?top:Math.ceil(top/4)*4,Y=v=>H-bt-(H-bt-tp)*v/mx,pk=ix.has(slPick)?ix.get(slPick):-1;let g='';
      for(let i=0;i<=nt;i++){const v=mx*i/nt,y=Y(v);g+=`<line x1="${lf}" x2="${W-rt}" y1="${y}" y2="${y}" class="gl"/><text x="${lf-4}" y="${y+3.5}" text-anchor="end" class="ax">${v}</text>`}
      const step=days.length>14?5:2;days.forEach((d,i)=>{if((days.length-1-i)%step===0)g+=`<text x="${X(i)}" y="${H-6}" text-anchor="middle" class="ax${isHoliday(d)?' sun':''}">${+d.slice(8)}</text>`});
      if(pk>=0)g+=`<line x1="${X(pk)}" x2="${X(pk)}" y1="${tp}" y2="${H-bt}" stroke="var(--muted)" stroke-width="1"/>`;
      on.forEach(x=>{const c=SL_COL[x.i%6];g+=`<polyline points="${x.v.map((v,i)=>X(i).toFixed(1)+','+Y(v).toFixed(1)).join(' ')}" fill="none" stroke="${c}" stroke-width="2.5" stroke-linejoin="round" stroke-dasharray="${SL_DASH[x.i%6]}"/>`;
        x.v.forEach((v,i)=>{if(days.length<=14||i===pk)g+=`<circle cx="${X(i)}" cy="${Y(v)}" r="${i===pk?4.5:2.8}" fill="${c}"/>`})});
      const cw=(W-lf-rt)/Math.max(1,days.length-1);days.forEach((d,i)=>g+=`<rect data-d="${d}" x="${X(i)-cw/2}" y="0" width="${cw}" height="${H}" fill="transparent" style="cursor:pointer"/>`);
      const svg=svgBox(`<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:760px;display:block">${g}</svg>`,title+', one line for each sales person');
      svg.addEventListener('click',e=>{const d=e.target.getAttribute&&e.target.getAttribute('data-d');if(d){slPick=slPick===d?'':d;draw()}});
      return el('div',{style:'display:grid;gap:8px'},el('b',{style:'font-size:16px',text:title}),svg,
        el('div',{style:'display:flex;flex-wrap:wrap;gap:6px'},...who.map(x=>{const off=slOff.has(x.s.id);return el('button',{type:'button',class:'btn','aria-pressed':String(!off),style:'padding:7px 11px;font-size:13px;display:flex;gap:7px;align-items:center'+(off?';opacity:.45':''),onclick:()=>{off?slOff.delete(x.s.id):slOff.add(x.s.id);draw()}},
          el('span',{style:'width:16px;height:4px;border-radius:2px;background:'+SL_COL[x.i%6]}),x.s.name+' ',el('b',{class:'mono',text:String(pk>=0?x.v[pk]:sum(x.v))}))})))};
    const draw=()=>box.replaceChildren(el('div',{class:'toolbar'},el('h3',{text:'📈 Each sales person, day by day'}),el('div',{class:'row'},...[[14,'14 days'],[30,'30 days']].map(([n,t])=>el('button',{class:'btn'+(slDays===n?' primary':''),type:'button',style:'padding:7px 12px;font-size:13px;white-space:nowrap',text:t,onclick:()=>{slDays=n;box.replaceWith(staffLines())}})))),
      el('p',{class:'hint',style:'margin:0',text:ix.has(slPick)?'Showing '+dm(slPick)+(isHoliday(slPick)?' ('+holName(slPick)+')':'')+'. Tap the same day again for the total.':'The number beside each name is the total of these days. Tap a day in the graph for that day only. Tap a name to hide or show it.'}),
      ...(can('sales')?[chart('💬 Leads',L,'leads')]:[]),chart('🛍️ Orders',O,'orders'),
      el('p',{class:'hint',style:'margin:0',text:'Today is not finished yet, so the last point can still go up. Someone with own customers only has no line in Leads.'}));
    draw();
  }catch(e){box.replaceChildren(el('h3',{text:'📈 Each sales person, day by day'}),el('div',{class:'hint',text:'Could not load: '+e.message}))}})();
  return box;
}
/* ===== Couplo Target Plan END ===== */
window.__stockTest={orderForm,viewStock,stockBanner,viewMoney,parseStatement,invoicePng,shareInvoice,setProducts:v=>{products=v},setMgr:v=>{mgrAccess=v},setPin:v=>{adminPin=v}};
})();
