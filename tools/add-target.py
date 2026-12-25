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
    wr(P('sw.js'),re.sub(r'couplo-att-v(\d+)',lambda x:'couplo-att-v%d'%(int(x[1])+1),rd(P('sw.js'))))
wr(D('index.html'),h); print(mode,'done')
