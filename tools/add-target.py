"""Puts the Target Plan tab into an app.js. Usage: add-target.py test | live
test: app-test/app.js only. live: app.js + version bumps (then run make-test.py). Safe to run again.
Also patches Staff (people who left), Money (Expenses tab) and Cash split (fresh start): run it again after make-live.py."""
import os,re,sys
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P=lambda *x:os.path.join(R,*x)
rd=lambda p:open(p,encoding='utf-8').read()
def wr(p,s): open(p,'w',encoding='utf-8').write(s)
mode=sys.argv[1] if len(sys.argv)>1 else ''
if mode not in('test','live'): sys.exit(__doc__)
D=(lambda *x:P('app-test',*x)) if mode=='test' else P
app=orig=rd(D('app.js'))
def rep(old,new):
    global app
    if new in app: return
    if app.count(old)!=1: sys.exit('patch failed: '+old[:70])
    app=app.replace(old,new)
rep("[['dash','Dashboard'],['crm',","[['dash','Dashboard'],['plan','🎯 Target Plan'],['crm',")
rep("const can=t=>!mgrAccess||(t!=='ads'&&(","const can=t=>!mgrAccess||(t!=='ads'&&t!=='plan'&&(")
rep("v!=='couriers'&&v!=='ads').map(","v!=='couriers'&&v!=='ads'&&v!=='plan'&&v!=='expense').map(")
rep("  else if(adminView==='crm')parts.push(...viewCrm());","  else if(adminView==='plan')parts.push(...viewPlan());\n  else if(adminView==='crm')parts.push(...viewCrm());")
# staff who left
rep("const activeStaff=()=>staff.filter(s=>s.active!==false).sort(byOrder);","const activeStaff=()=>staff.filter(s=>s.left?!staffGone(s,adminMonth||ymOf(new Date())):s.active!==false).sort(byOrder);")
rep("const salesStaff=()=>staff.filter(s=>s.sales).sort(byOrder);","const salesStaff=()=>staff.filter(s=>s.sales&&!staffGone(s,adminMonth||ymOf(new Date()))).sort(byOrder);")
rep("const payStaff=()=>staff.filter(s=>s.payFixed?","const payStaff=()=>staff.filter(s=>staffGone(s,adminMonth||ymOf(new Date()))?false:s.payFixed?")
rep("salesStaff().concat(staff.filter(s=>!s.sales&&base.some(o=>o.staffId===s.id)))","salesStaff().concat(staff.filter(s=>!salesStaff().includes(s)&&base.some(o=>o.staffId===s.id)))")
rep("const ss=el('select',{id:'o-st'},...salesStaff().map(","const ss=el('select',{id:'o-st'},...salesStaff().concat(o?staff.filter(s=>s.id===o.staffId&&!salesStaff().includes(s)):[]).map(")
rep("  const all=[...staff].sort(byOrder);\n  const staffPanel=","  const sorted=[...staff].sort(byOrder),isLeft=s=>!!s.left||staffGone(s,todayStr.slice(0,7)),all=sorted.filter(s=>!isLeft(s)),gone=sorted.filter(isLeft);\n  const staffPanel=")
rep("el('button',{class:'btn',type:'button',text:'Edit',onclick:()=>editStaff(s)}))))):el('div',{class:'empty',text:'No staff yet.'}));",
    "el('button',{class:'btn',type:'button',text:'Edit',onclick:()=>editStaff(s)}),mgrAccess?null:el('button',{class:'btn',type:'button',text:'Left',title:'Mark as left Couplo',onclick:()=>leaveSheet(s)}))))):el('div',{class:'empty',text:'No staff yet.'}),\n    gone.length?el('details',{},el('summary',{style:'cursor:pointer;font-weight:600;padding:10px 0',text:'📁 People who left ('+gone.length+')'}),...gone.map(s=>el('div',{class:'staffrow'},el('div',{},el('div',{style:'font-weight:600'},staffLink(s)),el('div',{class:'meta',text:s.left?'Last day '+dm(s.left)+'/'+s.left.slice(0,4):'Last day not set'})),el('div',{class:'row',style:'flex-wrap:nowrap'},el('button',{class:'btn',type:'button',text:'Details',onclick:()=>staffDetail(s)}),mgrAccess?null:el('button',{class:'btn',type:'button',text:s.left?'Change':'Set last day',onclick:()=>leaveSheet(s)}))))):null);")
rep("...all.filter(s=>r.unlocked&&s.id in r.unlocked)","...all.filter(s=>r.unlocked&&s.id in r.unlocked&&!isLeft(s))")
# Dashboard: a line for each sales person
rep("return[head,viewWeek(),head2,staffOne(R0),","return[head,viewWeek(),head2,staffLines(),staffOne(R0),")
# Expenses tab (the Money access opens it)
rep("['money','💰 Money'],","['money','💰 Money'],['expense','🧾 Expenses'],")
rep("t!=='plan'&&(hasTab(mgrAccess,t)||","t!=='plan'&&(hasTab(mgrAccess,t)||(t==='expense'&&hasTab(mgrAccess,'money'))||")
rep("  else if(adminView==='money')parts.push(...viewMoney());","  else if(adminView==='money')parts.push(...viewMoney());\n  else if(adminView==='expense')parts.push(...viewExpense());")
rep("||adminView==='outprod'?null:monthPicker()","||adminView==='outprod'||adminView==='expense'?null:monthPicker()")
rep("  const R=MNY.root;if(!R)return;\n","  const R=MNY.root;if(!R)return;\n  if(adminView==='expense'){expDraw();return}\n")
rep("function mnyEntrySheet(e){","function mnyEntrySheet(e,pre){")
rep("cat:e?e.category_id:null,acc:e?","cat:e?e.category_id:(pre&&pre.cat)||null,acc:e?")
rep("const note=inp(e?e.note:'','text',","const note=inp(e?e.note:(pre&&pre.note)||'','text',")
# Cash split: fresh start
rep("return{from:ym+'-01',to:","return{from:maxD(ym+'-01',CASH_START),to:")
rep("cashFrom=t.slice(0,8)+'01';cashTo=t}","cashFrom=maxD(t.slice(0,8)+'01',CASH_START);cashTo=t}")
rep("['This month',td.slice(0,8)+'01',td],['Last month',","...(CASH_START>=td.slice(0,8)+'01'?[]:[['Since '+dm(CASH_START),CASH_START,td]]),['This month',maxD(td.slice(0,8)+'01',CASH_START),td],['Last month',")
rep("some(v=>v===false)&&x.date<td),df=rows.filter(x=>L.day","some(v=>v===false)&&x.date<td&&x.date>=CASH_START),df=rows.filter(x=>x.date>=CASH_START&&L.day")
rep("filter(d=>!have.has(d)&&L.day[d]>=1).sort();","filter(d=>d>=CASH_START&&!have.has(d)&&L.day[d]>=1).sort();")
rep("const todo=days.filter(d=>by[d]>=1);","const todo=days.filter(d=>d>=CASH_START&&by[d]>=1);")
if 'cashGuide(),cashOpening()' not in app: rep("box.replaceChildren(el('div',{class:'grid2'},form,transfers),logBox)}","box.replaceChildren(cashOpening(),el('div',{class:'grid2'},form,transfers),logBox)}")
rep("box.replaceChildren(cashOpening(),el('div',{class:'grid2'},form,transfers),logBox)}","box.replaceChildren(cashGuide(),cashOpening(),el('div',{class:'grid2'},form,transfers),logBox)}")
rep("color:var(--muted);font-weight:600',text:MON_GRP[g]||g}),","color:var(--muted);font-weight:600',text:payName(g)}),")
# Cash split: ticks that stay, and the total of the ticked days
if 'const sel=new Set(),editRow' not in app:
    for _a,_b in [
        ("let mode='normal',done={},editId=null,editMode=null;",
         "let mode='normal',done={},editId=null,editMode=null;const sel=new Set(),editRow=()=>editId&&((cashData&&cashData.rows)||[]).find(x=>x.id===editId)||null;"),
        ("const rows=CASH_ACC.map(a=>{const v=a.k==='B'?r.toB:r.parts[a.k],on=!!done[a.k];",
         "const er=editRow(),bank=er?cashLinkSent(cashData.rows)[er.id]||{}:{};\n    const rows=CASH_ACC.map(a=>{const v=a.k==='B'?r.toB:r.parts[a.k],same=!!er&&v===er[a.k],inBank=same&&bank[a.k]===true,on=inBank||!!done[a.k];"),
        ('onclick:()=>{done[a.k]=!done[a.k];render()}}))});',
         "onclick:()=>{if(ex){toast('Type the amount first');return}if(inBank){toast('Already found in the bank statement');return}done[a.k]=!done[a.k];if(same){cashTkPut({[er.id]:{[a.k]:done[a.k]?v:0}});drawLog()}render()}}))});"),
        ('dateI.value=x.date;done={};\n',
         'dateI.value=x.date;done={};CASH_ACC.forEach(a=>{if(cashTicked(x,a.k))done[a.k]=true});\n'),
        ("msg.textContent='Change the numbers, then tap Save changes.'",
         "msg.textContent='Ticks are saved at once. If you change the numbers, tap Save changes.'"),
        ("save.disabled=true;msg.textContent='Saving…';\n    const wasEdit=!!editId,ok=",
         "save.disabled=true;msg.textContent='Saving…';\n    const tk=Object.assign({},done),eid=editId,dv=dateI.value,cc=cashCalc(amt,num(codI),num(cxI),editId?editMode:mode),had=new Set(((cashData&&cashData.rows)||[]).map(x=>x.id));\n    const wasEdit=!!editId,ok="),
        ('if(ok){clearForm();msg.textContent=wasEdit?',
         "if(ok){const nr=eid?{id:eid}:(cashData.rows||[]).find(x=>!had.has(x.id)&&x.date===dv&&x.amt===amt);\n      if(nr&&cc&&(eid||Object.values(tk).some(Boolean))){const set={};CASH_ACC.forEach(a=>set[a.k]=tk[a.k]?(a.k==='B'?cc.toB:cc.parts[a.k]):0);cashTkPut({[nr.id]:set})}\n      clearForm();drawLog();msg.textContent=wasEdit?"),
        ('const S=cashLinkSent(rows),ns=',
         'const S=cashSentAll(rows),ns='),
        ("text:'✅ Every saved split is found in the statement'",
         "text:'✅ Every saved split is sent'"),
        ('S=(cashLinkSent(rows)[x.id])||{},off=',
         'S=SA[x.id]||{},off='),
        ("rows.length?el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...['Date','Received',",
         "rows.length?selBox:'',\n      rows.length?el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},el('th',{},allC),...['Received',"),
        ("return el('tr',{},el('td',{text:dm(x.date)}),el('td',{class:'mono',style:'font-weight:700',text:fmt(x.amt)}),",
         "const ck=el('input',{type:'checkbox',style:'width:22px;height:22px;accent-color:var(--accent);flex:none','aria-label':'Tick '+dm(x.date)});ck.checked=sel.has(x.id);const tr=el('tr',{},el('td',{},el('label',{style:'display:flex;align-items:center;gap:8px;min-height:36px;cursor:pointer;white-space:nowrap'},ck,dm(x.date))),el('td',{class:'mono',style:'font-weight:700',text:fmt(x.amt)}),"),
        ("text:x.id===editId?'Editing…':'Edit',onclick:()=>startEdit(x)}),del(x)))}))))",
         "text:x.id===editId?'Editing…':'Edit',onclick:()=>startEdit(x)}),del(x)));const paint=()=>{tr.style.background=ck.checked?'var(--accent-soft)':''};cks.push([x,ck,paint]);ck.onchange=()=>{ck.checked?sel.add(x.id):sel.delete(x.id);paint();drawSel()};paint();return tr}))))"),
        ("    logBox.replaceChildren(el('h3',{text:'Log · '+label}),",
         "    /* tick days: the total of A–F of the ticked days, and one button to mark a part as sent for all of them */\n    const SA=cashSentAll(rows),cks=[],selBox=el('div',{style:'background:var(--surface);border:2px solid var(--accent);border-radius:12px;padding:10px;display:grid;gap:8px'});\n    [...sel].forEach(id=>{if(!rows.some(x=>x.id===id))sel.delete(id)});\n    const allC=el('input',{type:'checkbox',style:'width:22px;height:22px;accent-color:var(--accent)','aria-label':'Tick all days'});\n    const pick=f=>{cks.forEach(([x,c,paint])=>{c.checked=f(x);c.checked?sel.add(x.id):sel.delete(x.id);paint()});drawSel()};\n    allC.onchange=()=>pick(()=>allC.checked);\n    const open=(x,k)=>!SA[x.id]||!SA[x.id][k];\n    function drawSel(){const R=rows.filter(x=>sel.has(x.id)),sm=f=>R.reduce((t,x)=>t+f(x),0);allC.checked=R.length>0&&R.length===rows.length;allC.indeterminate=R.length>0&&R.length<rows.length;\n      const mini={class:'btn',type:'button',style:'flex:0 1 auto;padding:7px 10px;font-size:13px'};\n      selBox.replaceChildren(el('div',{style:'display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap'},el('b',{text:R.length?R.length+' day'+(R.length>1?'s':'')+' ticked':'Tick days to see their total'}),\n          el('div',{style:'display:flex;gap:6px'},el('button',{...mini,text:'Tick not sent',onclick:()=>pick(x=>CASH_ACC.some(a=>x[a.k]>0&&open(x,a.k)))}),el('button',{...mini,text:'Clear',onclick:()=>pick(()=>false)}))),\n        el('div',{style:'display:grid;grid-template-columns:repeat(auto-fit,minmax(96px,1fr));gap:6px'},\n          el('div',{style:'border-top:4px solid var(--accent);background:var(--bg);border-radius:8px;padding:6px 8px'},el('div',{class:'hint',style:'margin:0;font-size:12px',text:'A · Received'}),el('b',{class:'mono',style:'font-size:17px',text:fmt(sm(x=>x.amt))})),\n          ...CASH_ACC.map(a=>{const T=R.filter(x=>x[a.k]>0&&open(x,a.k)),left=T.reduce((t,x)=>t+x[a.k],0),tot=sm(x=>x[a.k]);\n            return el('div',{style:'border-top:4px solid '+a.c+';background:var(--bg);border-radius:8px;padding:6px 8px;display:grid;gap:3px;align-content:start'},el('div',{class:'hint',style:'margin:0;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis',text:a.k+' · '+a.n}),el('b',{class:'mono',style:'font-size:17px',text:fmt(tot)}),\n              R.length?el('small',{style:'font-weight:600;color:'+(left?'#b4690e':'var(--ok)'),text:left===tot&&tot?'⏳ not sent':left?'⏳ '+fmt(left)+' left':'✓ sent'}):'',\n              left?el('button',{class:'btn',type:'button',style:'padding:6px 4px;font-size:12.5px;width:100%','aria-label':'Mark '+a.k+' sent for the ticked days',text:'✓ Mark sent',onclick:()=>{const set={};T.forEach(x=>set[x.id]={[a.k]:x[a.k]});cashTkPut(set);if(editId&&set[editId])done[a.k]=true;toast(a.k+' · '+fmt(left)+' marked sent');render();drawLog()}}):'')})))}\n    logBox.replaceChildren(el('h3',{text:'Log · '+label}),"),
        ("      :el('p',{class:'empty',text:'No splits saved for these dates.'}));\n  }",
         "      :el('p',{class:'empty',text:'No splits saved for these dates.'}),\n      cashTkSync==='phone'&&rows.length?el('p',{class:'hint',style:'margin:0',text:'⚠️ Ticks are saved only on this device for now. Another phone will not show them.'}):'');\n    drawSel();\n  }"),
        ('  function draw(){if(cashData.mode&&',
         '  function draw(){cashTkGot(cashData);if(cashData.mode&&'),
        ("' from the statement');else drawLog()});",
         "' from the statement');else{if(editId)render();drawLog()}});"),
    ]: rep(_a,_b)
# Daily cover: each day's pay from calcPay
rep("  return{...info,wb,nd,paid,","  return{...info,val,wb,nd,paid,")
add=rd(P('tools','target-addon.js'))
m=re.search(r'/\* ===== Couplo Target Plan START.*?/\* ===== Couplo Target Plan END ===== \*/\n',app,re.S)
if m: app=app[:m.start()]+add+app[m.end():]
else:
    end=app.rstrip().rfind('})();'); app=app[:end]+add+app[end:]
if app==orig: sys.exit('already up to date')
wr(D('app.js'),app)
h=rd(D('index.html'))
if mode=='test': h=re.sub(r'app\.js\?v=t(\d+)',lambda x:'app.js?v=t%d'%(int(x[1])+1),h)
else:
    h=re.sub(r'app\.js\?v=(\d+)',lambda x:'app.js?v=%d'%(int(x[1])+1),h)
    wr(P('sw.js'),re.sub(r'couplo-att-v(\d+)',lambda x:'couplo-att-v%d'%(int(x[1])+1),re.sub(r'app\.js\?v=(\d+)',lambda x:'app.js?v=%d'%(int(x[1])+1),rd(P('sw.js')))))
wr(D('index.html'),h); print(mode,'done')
