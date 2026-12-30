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
