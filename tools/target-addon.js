/* ===== Couplo Target Plan START (tools/target-addon.js, put in by tools/add-target.py) ===== */
/* 🎯 Target Plan (owner only): the month's target broken into weeks and days — orders, leads, follow-ups, ad budget, engagement.
   What is left is spread again every morning. Orders over working days (no Sundays / holidays), leads and ads over all days.
   Order target: Arena settings. Conversion, order value and cost per lead: the app's own last 30 days, or the owner's own numbers. */
/* what each ₹100 of ad spend brought: Meta "print and trend", the three WhatsApp campaigns, 28 days till 22 Dec 2026 */
const TP_META={views:4030,eng:716,clicks:25};
let tpSpan='day';
const tpCfg=()=>{let c={};try{c=JSON.parse(LS.get('targetPlan')||'{}')||{}}catch(e){}return c};
function viewPlan(){
  const m=adminMonth,td=todayStr,H=t=>el('h3',{text:'🎯 '+t});
  const box=el('div',{style:'display:flex;flex-direction:column;gap:12px'},el('div',{class:'panel'},H('Target Plan'),el('div',{class:'hint',text:'Working it out…'})));
  const shift=(ds,n)=>{const d=new Date(ds+'T12:00:00');d.setDate(d.getDate()+n);return ymd(d)};
  (async()=>{try{
    const pm=shift(m+'-01',-1).slice(0,7);
    const[A,P,C]=await Promise.all([call('arenaAdmin',{adminPin,day:m===td.slice(0,7)?td:ymd(monthDates(m).slice(-1)[0]),period:'month'}),
      rpCache[pm]||call('month',{adminPin,month:pm}).then(j=>rpCache[pm]=j),
      m===td.slice(0,7)?call('contentMonth',{adminPin,month:m}).catch(()=>null):null]);
    if(m!==adminMonth||adminView!=='plan')return;
    tpDraw(box,m,td,A,P,C,shift);
  }catch(e){box.replaceChildren(el('div',{class:'panel'},H('Target Plan'),el('div',{class:'hint',text:'Could not work it out: '+e.message})))}})();
  return[box];
}
function tpDraw(box,m,td,A,P,C,shift){
  const cfg=tpCfg(),save=o=>{LS.set('targetPlan',JSON.stringify(Object.assign(tpCfg(),o)));tpDraw(box,m,td,A,P,C,shift)};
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
  parts.push(el('div',{class:'panel',style:'border:2px solid var(--accent)'},el('h3',{text:'🎯 Target Plan · '+monFull(m)}),
    seg([['orders','By orders'],['sales','By sales ₹']],bySales?'sales':'orders',v=>save({mode:v}),'Plan by'),
    el('div',{style:'display:flex;justify-content:space-between;gap:8px;align-items:baseline;flex-wrap:wrap'},el('b',{class:'mono',style:'font-size:22px',text:(bySales?rs(sales):done)+' / '+(bySales?rs(rev):tgt)}),
      el('span',{text:(shown[1]?Math.round(shown[0]/shown[1]*100):0)+'% done'})),
    bar(shown[0],shown[1],over?'var(--ok)':'var(--accent)'),
    el('div',{class:'kpis'},kpi(bySales?rs(Math.max(0,rev-sales)):Math.max(0,tgt-done),'Still left',bySales?'about '+Math.max(0,tgt-done)+' orders':'orders'),
      ...(now?[kpi(workLeft.length,'Working days left','with today'),kpi(f1(needDay),'Needed a day','orders'),kpi(f1(pace),'Doing a day','last 7 days')]:[kpi(rs(sales),'Sales')])),
    now?el('p',{style:'margin:0;font-weight:600;color:var('+(over||pace>=needDay?'--ok':'--warn')+')',text:over?'🏆 Target crossed. Everything from here is extra.':pace>=needDay?'✅ On track: at this speed the month ends at about '+fin+' orders.'
      :'⚠️ Behind: at this speed the month ends at about '+fin+' orders, '+Math.max(0,tgt-fin)+' short.'}):null,
    now&&!over&&pace&&needDay>pace*1.5?el('p',{class:'hint',style:'margin:0',text:'That is a big jump from today\'s speed. First step: '+Math.ceil(pace*1.25)+' orders a day (25% more than now), then raise it.'}):null));
  if(now){
    /* ---- where we will end: this week and this month ---- */
    const wEnd=shift(td,(7-new Date(td+'T12:00:00').getDay())%7),wk=days.filter(d=>d<=wEnd&&d>=shift(wEnd,-6)),wB=sum(wk.filter(d=>d<td),oDay),wL=wk.filter(d=>d>=td),mE=days[days.length-1];
    const end=(t,d,have,will,want)=>{const ok=will>=want;return el('div',{class:'kpi',style:'border:2px solid var('+(ok?'--ok':'--warn')+')'},el('span',{text:t+' · '+dm(d)}),el('b',{class:'mono',style:'font-size:30px',text:String(will)}),
      el('small',{text:'orders · '+rs(will*aov)}),el('small',{text:'Now '+have+' · needed '+want}),el('small',{style:'font-weight:700;color:var('+(ok?'--ok':'--warn')+')',text:ok?'✅ will reach':'⚠️ '+(want-will)+' short'}))};
    let e=wB,n=wB;const wRows=wL.map((d,i)=>{e+=exp(d);n+=need[d]||0;const x=Math.round(e);
      return el('tr',{style:i===0?'background:var(--accent-soft);font-weight:700':''},el('th',{text:(i===0?'Today':i===1?'Tomorrow':DAYS[new Date(d+'T12:00:00').getDay()].slice(0,3))+' '+dm(d)+(isHoliday(d)?' · off':'')}),
        el('td',{class:'mono',text:String(x)}),el('td',{class:'mono',text:String(n)}),el('td',{class:'mono',style:'color:var('+(x>=n?'--ok':'--warn')+')',text:x>=n?'✓':'−'+(n-x)}))});
    parts.push(el('div',{class:'panel'},el('h3',{text:'🔮 Where we will end'}),el('div',{class:'kpis'},end('Week end',wk[wk.length-1],wB+oNow,Math.round(e),n),end('Month end',mE,done,fin,tgt)),
      el('h3',{style:'font-size:16px',text:'This week, night by night'}),
      el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...['By night of','Will be','Needed','Gap'].map(t=>el('th',{text:t})))),el('tbody',{},...wRows))),
      el('p',{class:'hint',style:'margin:0',text:'"Will be" = week total so far + '+f1(pace)+' orders each working day (the speed of the last 7 days). "Needed" = the week total that keeps the month target. Orders entered late change this.'})));
    /* ---- 2. today ---- */
    const oT=oDay(td),lT=lDay(td),nT=need[td]||0,lN=lead[td]||0,bT=lN*cpl,off=isHoliday(td);
    const task=(icon,t,sub,ok)=>el('div',{style:'display:flex;gap:10px;align-items:flex-start;padding:9px 0;border-top:1px solid var(--line)'},el('span',{style:'font-size:18px;line-height:1.3',text:ok?'✅':icon}),
      el('div',{style:'min-width:0'},el('div',{style:'font-weight:600',text:t}),sub?el('div',{class:'hint',style:'margin:0',text:sub}):null));
    const post=C&&C.items?C.items.filter(i=>i.date===td):null;
    parts.push(el('div',{class:'panel'},el('h3',{text:'☀️ Today · '+dm(td)}),el('div',{},
      off?task('🌙','No order target today ('+holName(td)+')','Ads keep running. Next working day: '+(workLeft[0]?need[workLeft[0]]+' orders on '+dm(workLeft[0]):'none left this month')+'.')
        :task('🛍️',nT+' orders','Done so far: '+oT+(oT<nT?' · '+(nT-oT)+' more to go':''),oT>=nT),
      conv?task('💬',num(lN)+' new leads','Came so far: '+lT+'. About '+f1(1/conv)+' leads make one order.',lT>=lN):task('💬','Leads: no numbers yet','Type your conversion in ⚙️ below.'),
      conv&&!off&&lN?task('📲','About '+num(lN*2)+' WhatsApp follow-ups and '+num(lN)+' calls','Each lead: 1st and 2nd follow-up on WhatsApp, 3rd by phone.'):null,
      cpl&&lN?task('📣',rs(bT)+' ad budget',rs(bT*(1+GST_RATE))+' with GST · '+rs(cpl)+' a lead'):null,
      cpl&&lN?task('❤️',num(bT/100*TP_META.eng)+' engagements from ads','About '+num(bT/100*TP_META.views)+' views and '+num(bT/100*TP_META.clicks)+' link clicks. Video views, likes, comments, saves and shares all count.'):null,
      post?task('🎬',post.length?post.length+' content to post':'No content planned for today',post.length?post.map(i=>(i.posted?'✓ ':'')+i.title).join(' · '):'Add it in the Content tab.',post.length>0&&post.every(i=>i.posted)):null)));
    /* ---- 3. what the target needs: day / week / month ---- */
    const sun=shift(td,(7-new Date(td+'T12:00:00').getDay())%7),span={day:[td],week:calLeft.filter(d=>d<=sun),month:calLeft}[tpSpan];
    const o=sum(span,d=>need[d]),l=sum(span,d=>lead[d]),b=l*cpl,rows=[['❤️ Ad views',b/100*TP_META.views],['👆 Engagements',b/100*TP_META.eng],['🔗 Link clicks',b/100*TP_META.clicks],['💬 Leads',l],['🛍️ Orders',o]];
    parts.push(el('div',{class:'panel'},el('h3',{text:'🔻 What it takes'}),seg([['day','Today'],['week','Rest of week'],['month','Rest of month']],tpSpan,v=>{tpSpan=v;tpDraw(box,m,td,A,P,C,shift)},'Period'),
      el('div',{},...rows.map(([t,v],i)=>el('div',{style:'margin:0 auto 6px;padding:9px 12px;border-radius:10px;display:flex;justify-content:space-between;gap:8px;width:'+(100-i*8)+'%;background:'+(i===4?'var(--accent);color:var(--accent-ink)':'var(--sunk)')},el('span',{text:t}),el('b',{class:'mono',text:v||i===4?num(v):'—'})))),
      el('div',{class:'kpis'},kpi(rs(b),'Ad budget',rs(b*(1+GST_RATE))+' with GST'),kpi(rs(o*aov),'Sales it brings',rs(aov)+' an order'))));
    /* two ways to close the gap */
    const l7=sum([...(P.sales||[]),...(cur.sales||[])].filter(r=>p7.includes(r.date)),r=>+r.leads)/7;
    if(left&&conv&&l7&&leadsLeft/calLeft.length>l7*1.1){const lpd=leadsLeft/calLeft.length,nc=left/(l7*calLeft.length)*100;
      parts.push(el('div',{class:'panel'},el('h3',{text:'💡 Two ways to close the gap'}),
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
  parts.push(el('div',{class:'panel'},el('h3',{text:'📆 Week by week'}),T(['Week','Orders plan','Done','Leads',now?'Ad budget left':'Ad budget'],weeks.map(w=>line(+w[0].slice(8)+'–'+(+w[w.length-1].slice(8)),w,now&&w.includes(td)))),
    el('p',{class:'hint',style:'margin:0',text:'Finished weeks: the even share of the target against what came. This week and later: what is really needed now, after counting what is done.'})));
  parts.push(el('details',{class:'panel'},el('summary',{style:'cursor:pointer;font-weight:600',text:'🗓️ Day by day'}),el('div',{style:'margin-top:10px'},T(['Date','Orders plan','Done','Leads','Ad budget'],days.map(d=>line(+d.slice(8)+' '+DAYS[new Date(d+'T12:00:00').getDay()].slice(0,3)+(isHoliday(d)?' · off':''),[d],now&&d===td))))));
  /* ---- 6. each sales person ---- */
  if(now){const k=A.team.monthTarget?tgt/A.team.monthTarget:1;
    const rows=A.board.filter(r=>r.section==='Sales').map(r=>{const mine=orders.filter(o=>o.staffId===r.id),t=Math.ceil(r.target*k),lf=Math.max(0,t-mine.filter(o=>o.date<td).length);
      const n=isHoliday(td)||!workLeft.length?0:Math.ceil(lf/workLeft.length),c=r.leads?r.month/r.leads:0;return{r,t,mine:mine.length,today:mine.filter(o=>o.date===td).length,n,ld:c&&r.leads>=20?Math.ceil(lf/c/calLeft.length):null}}).sort((x,y)=>y.n-x.n);
    parts.push(el('div',{class:'panel'},el('h3',{text:'👥 Each sales person'}),T(['Name','Today','Month','Leads a day'],rows.map(x=>el('tr',{},el('th',{text:x.r.name}),
      td_(x.today+' / '+x.n,x.today>=x.n?'color:var(--ok)':''),td_(x.mine+' / '+x.t),td_(x.ld==null?'—':num(x.ld))))),
      el('p',{class:'hint',style:'margin:0',text:'Today = orders done / needed. Leads a day uses each person\'s own conversion this month; "—" means too few CRM leads to work it out.'})))}
  /* ---- 7. the numbers behind it ---- */
  const inp=(k,lbl,a,unit)=>{const i=el('input',{id:'tp-'+k,type:'number',min:'0',step:'any',inputmode:'decimal',placeholder:'Auto: '+a,value:cfg[k]||''});return[i,el('label',{class:'f',for:'tp-'+k},lbl,i),k]};
  const F=[inp('conv','Conversion % (leads → orders)',f1(auto.conv)),inp('aov','Average order value ₹',Math.round(auto.aov)),inp('cpl','Cost per lead ₹ (without GST)',f1(auto.cpl)),inp('rev','Monthly sales target ₹',rev)];
  parts.push(el('details',{class:'panel'},el('summary',{style:'cursor:pointer;font-weight:600',text:'⚙️ Numbers used'}),
    el('p',{class:'hint',text:'Last 30 days: '+num(R.L)+' leads, '+R.O+' orders, '+rs(R.Am)+' sales, '+rs(R.Sp)+' ad spend. Leave a box empty to use these by itself. Your own numbers are kept on this phone only.'}),
    el('div',{style:'display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px'},...F.map(x=>x[1])),
    el('div',{class:'row',style:'margin-top:10px'},el('button',{class:'btn primary',type:'button',text:'Save',onclick:()=>{const o={};F.forEach(([i,,k])=>o[k]=+i.value>0?+i.value:'');if(o.conv>100){toast('Conversion is a % up to 100');return}save(o);toast('Saved on this phone')}}),
      el('button',{class:'btn',type:'button',text:'Change order target (Arena)',onclick:()=>{adminView='arena';renderAdmin()}})),
    el('p',{class:'hint',text:'Views, engagements and clicks: every ₹100 on your WhatsApp ads brought about '+num(TP_META.views)+' views, '+TP_META.eng+' engagements and '+TP_META.clicks+' clicks (Meta, 28 days till 22 Dec 2026). They are estimates. Orders with no CRM lead also count in the conversion. A lead often orders 2–3 days later, so bring leads early.'})));
  box.replaceChildren(...parts);
}
/* ===== Couplo Target Plan END ===== */
