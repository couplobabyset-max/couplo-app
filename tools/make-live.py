"""Puts the Stock add-on into the LIVE Couplo app (app.js, index.html, sw.js) and copies stock-test/ to stock/.
Safe to run again: patches already in place are skipped, and the add-on block is replaced with the newest tools/stock-addon.js.
After this, run make-test.py to rebuild the test copy."""
import os,re,sys
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P=lambda *x:os.path.join(R,*x)
app=open(P('app.js'),encoding='utf-8').read();orig=app
def rep(old,new):
    global app
    if new in app: return
    if app.count(old)!=1: sys.exit('patch failed: '+old[:70])
    app=app.replace(old,new)
rep("['products','Products'],","['products','Products'],['stock','📦 Stock'],")
rep("const can=t=>!mgrAccess||(t!=='ads'&&hasTab(mgrAccess,t));",
    "const can=t=>!mgrAccess||(t!=='ads'&&(hasTab(mgrAccess,t)||(t==='stock'&&(hasTab(mgrAccess,'products')||hasTab(mgrAccess,'orders')))));")
rep("else if(adminView==='products')parts.push(...viewProducts());",
    "else if(adminView==='products')parts.push(...viewProducts());\n  else if(adminView==='stock')parts.push(...viewStock());")
rep("er.data=j;throw er}\n  return j;","er.data=j;throw er}\n  if(/^(saveOrder|addOrder|editOrder|deleteOrder|setDispatched|dispatchDone)$/.test(action))setTimeout(()=>stockLoad(true,true),300);\n  return j;")
rep("const ob=opBanner();if(ob)parts.push(ob);","const ob=opBanner();if(ob)parts.push(ob);\n  if(!mgrAccess)parts.push(stockBanner());")
rep("r.pr.onchange=()=>{r.other.hidden=r.pr.value!=='__other';if(!r.other.hidden)r.other.focus();autoPrice(r)};",
    "r.pr.onchange=()=>{r.other.hidden=r.pr.value!=='__other';if(!r.other.hidden)r.other.focus();autoPrice(r);stockHint(r)};")
rep("drawLT();fillLine(r);lines.push(r);","drawLT();fillLine(r);lines.push(r);stockHint(r);")
rep("onclick:()=>{if(r.type===v)return;r.type=v;drawLT();fillLine(r);","onclick:()=>{if(r.type===v)return;r.type=v;drawLT();fillLine(r);stockHint(r);")
rep("function orderForm(o,onSave,extra){\n  o=o||{};","function orderForm(o,onSave,extra){\n  o=o||{};stockLoad(true);")
addon=open(P('tools','stock-addon.js'),encoding='utf-8').read()
m=re.search(r'/\* ===== Couplo Stock add-on START.*?/\* ===== Couplo Stock add-on END ===== \*/\n',app,re.S)
if m: app=app[:m.start()]+addon+app[m.end():]
else:
    end=app.rstrip().rfind('})();')
    if end<0: sys.exit('end of app not found')
    app=app[:end]+addon+app[end:]
# ---- Order form (category picker, fixed price, discount, advance, invoice) + Money tab: live from 18 Dec 2026 ----
if "productPicker({addLine" not in app:
    # Fixed prices, discount, advance, invoice: test copy only until the owner says go
    rep("const od=el('input',{id:'p-od',type:'number',value:p.order&&p.order!==999?p.order:'',placeholder:'1, 2, 3…'});",
        "const od=el('input',{id:'p-od',type:'number',value:p.order&&p.order!==999?p.order:'',placeholder:'1, 2, 3…'});\n  const pz=el('input',{id:'p-pz',type:'number',inputmode:'numeric',value:p.price||'',placeholder:'Selling price ₹ (sales staff cannot change it)'});")
    rep("product:{id:p.id,name:nm.value,type:ty.value,price:'',order:od.value,active:ac.value==='1'}","product:{id:p.id,name:nm.value,type:ty.value,price:pz.value,order:od.value,active:ac.value==='1'}")
    rep("const autoPrice=r=>{if(r.touched)return;const pz=priceOf(r.pr.value,r.type);if(pz){r.am.value=pz*(Number(r.qt.value)||1);showTotal()}};",
        "const autoPrice=r=>{const pz=priceOf(r.pr.value,r.type),lock=!!(mgrAccess&&pz);r.am.readOnly=lock;r.am.style.background=lock?'var(--sunk)':'';if(lock)r.touched=false;if(r.touched)return;if(pz){r.am.value=pz*(Number(r.qt.value)||1);showTotal()}else if(mgrAccess&&!r.touched){r.am.value='';showTotal()}};")
    rep("drawLT();fillLine(r);lines.push(r);stockHint(r);","drawLT();fillLine(r);lines.push(r);stockHint(r);{const pz=priceOf(r.pr.value,r.type);if(mgrAccess&&pz){r.am.readOnly=true;r.am.style.background='var(--sunk)'}}")
    rep("const showTotal=()=>{totalEl.textContent=rs(total())};","const showTotal=()=>{totalEl.textContent=rs(total());if(window.__payBox)__payBox.draw()};")
    rep("  const lpr=el('div',{class:'f',style:'grid-column:1/-1'},'Products',linesBox,addBtn,mixNote,\n    el('div',{style:'display:flex;justify-content:space-between;align-items:center;margin-top:4px'},el('span',{text:'Total amount'}),totalEl));",
    """  /* discount (premium only, staff up to ₹50) + advance received → net total and balance */
      const disc=el('input',{id:'o-disc',type:'number',inputmode:'numeric',min:'0',max:'50',value:+o.discount||'',placeholder:'0',style:'width:80px'});
      const advI=el('input',{id:'o-adv',type:'number',inputmode:'numeric',min:'0',value:+o.advance||'',placeholder:'₹',style:'width:120px'});
      let advMode=+o.advance?'other':(o.payment==='cod'?'none':'');
      const advBtns=el('div',{style:'display:flex;gap:6px;flex-wrap:wrap;align-items:center'}),sumBox=el('div',{style:'display:grid;gap:2px;font-size:14px'});
      const discOk=()=>lines.some(r=>r.type==='premium');
      const net=()=>Math.max(0,total()-(discOk()?(Number(disc.value)||0):0));
      window.__payBox={draw:()=>{
        discRow.hidden=!discOk()||!discOpen;discLink.hidden=!discOk()||discOpen;
        const cod=pay==='cod',n=net()+(cod?100:0),half=Math.ceil(n/2/10)*10;
        if(cod&&(!advMode||advMode==='half'||advMode==='full'))advMode='none';if(!cod&&(advMode==='cod'||advMode==='none'))advMode='';
        if(advMode==='half')advI.value=half;if(advMode==='full')advI.value=n;if(advMode==='cod')advI.value=200;if(advMode==='none')advI.value=0;
        const b=(m,t)=>el('button',{type:'button',class:'segbtn'+(advMode===m?' on':''),style:'flex:0 0 auto',text:t,onclick:()=>{advMode=m;__payBox.draw();if(m==='other')advI.focus()}});
        advBtns.replaceChildren(...(cod?[b('none','No advance'),b('cod','₹200')]:[b('half','50% · '+rs(half)),b('full','Full · '+rs(n))]),b('other','Other'),advI);advI.hidden=advMode!=='other';
        const adv=Number(advI.value)||0,bal=Math.max(0,n-adv);
        sumBox.replaceChildren(cod?el('div',{style:'display:flex;justify-content:space-between'},el('span',{text:'COD charge'}),el('b',{class:'mono',text:'+ ₹100'})):'',
          el('div',{style:'display:flex;justify-content:space-between'},el('span',{text:'Customer pays in all'}),el('b',{class:'mono',text:rs(n)})),
          el('div',{style:'display:flex;justify-content:space-between;color:'+(bal?'#b3261e':'#1e7e4a')},el('span',{text:cod?'Balance (India Post collects)':'Balance before dispatch'}),el('b',{class:'mono',text:rs(bal)})));
      }};
      disc.oninput=()=>{if(mgrAccess&&Number(disc.value)>50){disc.value=50;toast('Discount up to ₹50 only (premium)')}__payBox.draw()};
      advI.oninput=()=>__payBox.draw();
      let discOpen=!!(+o.discount);
      const discRow=el('div',{style:'display:flex;justify-content:space-between;align-items:center;gap:8px'},el('span',{text:'Discount ₹ (max ₹50)'}),el('div',{style:'display:flex;gap:4px;align-items:center;flex-wrap:wrap;justify-content:flex-end'},...[10,20,50].map(v=>el('button',{type:'button',class:'btn',style:'padding:6px 10px;font-size:13px',text:'₹'+v,onclick:()=>{disc.value=v;__payBox.draw()}})),disc),
        el('button',{type:'button',class:'btn',style:'padding:6px 10px;font-size:13px',text:'✕',title:'Remove discount',onclick:()=>{disc.value='';discOpen=false;__payBox.draw()}}));
      const discLink=el('button',{type:'button',style:'all:unset;cursor:pointer;color:var(--muted);font-size:13px;text-decoration:underline;justify-self:start',text:'+ Add discount (only if agreed)',onclick:()=>{discOpen=true;__payBox.draw();disc.focus()}});
      const lpr=el('div',{class:'f',style:'grid-column:1/-1'},'Products',linesBox,addBtn,mixNote,
        el('div',{style:'display:flex;justify-content:space-between;align-items:center;margin-top:4px'},el('span',{text:'Total amount'}),totalEl),
        discLink,discRow,el('div',{style:'display:grid;gap:6px'},el('span',{text:'Advance received'}),advBtns),sumBox);
      setTimeout(()=>__payBox.draw(),0);""")
    rep("onclick:()=>{pay=v;drawPay()}})));","onclick:()=>{pay=v;drawPay();if(window.__payBox)__payBox.draw()}})));")
    rep("      items:items.length>1?items:[],type:mixed?'premium':types[0],payment:pay,note:nt.value.trim()};",
        "      items:items.length>1?items:[],type:mixed?'premium':types[0],payment:pay,note:nt.value.trim(),\n      discount:items.some(i=>i.type==='premium')?Math.max(0,Math.min(mgrAccess?50:1e9,Number(disc.value)||0)):0,advance:Math.max(0,Number(advI.value)||0)};\n    if(!advI.value&&!advMode){toast('Choose the advance received (50%, Full or Other).');return}")
    rep("  return el('div',{class:'panel'},el('h3',{text:o.id?'Edit order '+(o.orderNo||''):'New order'}),",
        "  return el('div',{class:'panel'},el('div',{style:'display:flex;justify-content:space-between;align-items:center;gap:8px'},el('h3',{text:o.id?'Edit order '+(o.orderNo||''):'New order'}),o.id?el('button',{class:'btn',type:'button',text:'🧾 Invoice',onclick:()=>shareInvoice(o)}):''),")
    rep("el('label',{class:'f',for:'p-od'},'Order in the list',od),el('label',{class:'f',for:'p-ac'},'Show',ac),",
        "el('label',{class:'f',for:'p-pz'},'Price ₹ (fixed in the order form)',pz),el('label',{class:'f',for:'p-od'},'Order in the list',od),el('label',{class:'f',for:'p-ac'},'Show',ac),")
    rep("el('div',{class:'meta',text:(cnt[type+'|'+pkey(p.name)]||0)+' orders this month'})),",
        "el('div',{class:'meta',text:(+p.price?rs(+p.price)+' · ':'⚠ No price · ')+(cnt[type+'|'+pkey(p.name)]||0)+' orders this month'})),")
    # Category product picker + advance box always open (test copy only)
    rep("'Products',linesBox,addBtn,mixNote,","'Products',productPicker({addLine,lines,showTotal,priceOf}),linesBox,addBtn,mixNote,")
    rep("const addBtn=el('button',{class:'btn',type:'button',text:'+ Add product',onclick:()=>addLine({},true)});","const addBtn=el('button',{class:'btn',type:'button',text:'+ Other product (not in the list)',onclick:()=>addLine({},true)});")
    rep("advBtns.replaceChildren(...(cod?[b('none','No advance'),b('cod','₹200')]:[b('half','50% · '+rs(half)),b('full','Full · '+rs(n))]),b('other','Other'),advI);advI.hidden=advMode!=='other';",
        "/* keep the typing box in place (moving it closes the phone keyboard): only the buttons around it are redrawn */\n        [...advBtns.children].forEach(c=>{if(c!==advI)c.remove()});if(!advI.parentNode)advBtns.append(advI);\n        advI.before(...(cod?[b('none','No advance'),b('cod','₹200')]:[b('half','Usual 50% · '+rs(half)),b('full','Full · '+rs(n))]),el('span',{style:'font-size:13px;color:var(--muted)',text:'or type:'}));advI.hidden=false;")
    rep("advI.oninput=()=>__payBox.draw();","advI.oninput=()=>{advMode='other';__payBox.draw()};")
    # Money tab (ERP): test copy only until the owner says go
    rep("['stock','📦 Stock'],","['stock','📦 Stock'],['money','💰 Money'],")
    rep("else if(adminView==='stock')parts.push(...viewStock());","else if(adminView==='stock')parts.push(...viewStock());\n  else if(adminView==='money')parts.push(...viewMoney());")
# Share to Couplo (WhatsApp → Share): open the Money upload with the shared PDF
rep("  const h=location.hash;\n  if(h==='#admin'){","  if(/[?&]shared=1/.test(location.search)){window.__shared=1;history.replaceState(null,'',location.pathname+(me?'':'#admin'));if(me)setTimeout(()=>toast('Statement received · open 💰 Money (needs Money access)'),800)}\n  const h=location.hash;\n  if(h==='#admin'){")
rep("function openAdmin(){closeOv();show('admin');","function openAdmin(){closeOv();show('admin');if(window.__shared&&can('money')){adminView='money';MNY.view='up';MNY.sharedChecked=false;window.__shared=0}")
# Cash split tab linked to the statement (Money): missing days added by themselves, statement amount shown, ✓ sent per account; Normal mode only
rep("  function draw(){if(cashData.mode&&cashData.mode!==mode){mode=cashData.mode}render();drawLog();",
    "  function draw(){if(cashData.mode&&cashData.mode!==mode){mode=cashData.mode}render();drawLog();\n    cashLinkLoad(cashFrom,cashTo,async()=>{const n=await cashLinkFill(cashData.rows||[],'normal',b=>load('cashSave',b));if(n)toast('Added '+n+' day'+(n>1?'s':'')+' from the statement');else drawLog()});")
rep("    modeBox.replaceChildren(...[['normal','Normal','44 · 31 · 10 · 10 · 5'],['catch','Salary catch-up','35 · 50 · 10 · 5 · 0']].map(",
    "    modeBox.replaceChildren(...[['normal','Normal','44 · 31 · 10 · 10 · 5']].concat(md==='catch'?[['catch','Salary catch-up (old)','35 · 50 · 10 · 5 · 0']]:[]).map(")
rep("el('p',{class:'hint',style:'margin:0',text:'Use catch-up only until this month\\'s salary is fully paid, then switch back. The mode is the same for everyone.'})",
    "el('p',{class:'hint',style:'margin:0',text:'Days from the A · Sales statement are added here by themselves (Money → Upload statement).'})")
rep("      rows.length?el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...['Date','Received','B','C','D','E','F','Mode','By',''].map(t=>el('th',{text:t})))),\n        el('tbody',{},...rows.map(x=>el('tr',{},el('td',{text:dm(x.date)}),el('td',{class:'mono',style:'font-weight:700',text:fmt(x.amt)}),...CASH_ACC.map(a=>el('td',{class:'mono',text:fmt(x[a.k])})),",
    "      (()=>{const L=CASHLINK.data;if(!L)return el('p',{class:'hint',text:'Reading the statement…'});if(L.none)return el('p',{class:'hint',text:L.none});\n        const S=cashLinkSent(rows),ns=rows.filter(x=>S[x.id]&&Object.values(S[x.id]).some(v=>v===false)&&x.date<td),df=rows.filter(x=>L.day[x.date]!=null&&Math.abs(L.day[x.date]-x.amt)>1);\n        return el('div',{style:'display:flex;flex-direction:column;gap:4px'},el('div',{class:'hint',style:'margin:0',text:'Linked to the A · Sales statement'+(L.last?' (till '+dm(L.last)+')':'')+'.'}),\n          ns.length?el('b',{style:'color:#b4690e',text:'⏳ Not sent yet: '+ns.map(x=>dm(x.date)+' '+Object.keys(S[x.id]).filter(k=>S[x.id][k]===false).join('')).join(' · ')}):el('b',{style:'color:var(--ok)',text:'✅ Every saved split is found in the statement'}),\n          df.length?el('b',{style:'color:#b42318',text:'⚠ '+df.length+' day'+(df.length>1?'s':'')+' differ from the statement · tap “Use” in the list'}):'')})(),\n      rows.length?el('div',{class:'scroll'},el('table',{},el('thead',{},el('tr',{},...['Date','Received','Statement','B','C','D','E','F','By',''].map(t=>el('th',{text:t})))),\n        el('tbody',{},...rows.map(x=>{const L=CASHLINK.data||{},sv=L.day?L.day[x.date]:undefined,S=(cashLinkSent(rows)[x.id])||{},off=sv!=null&&Math.abs(sv-x.amt)>1;return el('tr',{},el('td',{text:dm(x.date)}),el('td',{class:'mono',style:'font-weight:700',text:fmt(x.amt)}),\n          el('td',{class:'mono',style:off?'color:#b42318;font-weight:700':'color:var(--ok)'},sv==null?'—':off?el('span',{},fmt(sv)+' ',el('button',{class:'btn',type:'button',style:'padding:4px 8px;font-size:12px',text:'Use',onclick:async()=>{if(await load('cashSave',{id:x.id,date:x.date,amt:Math.floor(sv),cod:x.cod,cx:x.cx,mode:'normal'}))toast('Updated to the statement amount')}})):'✓'),\n          ...CASH_ACC.map(a=>el('td',{class:'mono',style:S[a.k]?'color:var(--ok);font-weight:600':S[a.k]===false?'color:#b4690e':'',text:(S[a.k]?'✓ ':S[a.k]===false?'⏳ ':'')+fmt(x[a.k])})),")
rep("          el('td',{text:x.mode==='catch'?'Catch-up':'Normal'}),el('td',{text:String(x.by||'').replace(/^admin/,'Owner')}),",
    "          el('td',{text:String(x.by||'').replace(/^admin/,'Owner')}),")
rep("startEdit(x)}),del(x)))))))","startEdit(x)}),del(x)))}))))")
mblock=open(P('tools','money-parse.js'),encoding='utf-8').read().replace("if(typeof module!=='undefined')module.exports={parseStatement,parseStatementText,mpTextSms,mpTextTable,mpDate,mpParty,mpLines};","")+open(P('tools','money-addon.js'),encoding='utf-8').read()+open(P('tools','invoice-addon.js'),encoding='utf-8').read()+open(P('tools','picker-addon.js'),encoding='utf-8').read()
mblock='/* ===== Couplo Money block START (built by tools/make-live.py) ===== */\n'+mblock+'/* ===== Couplo Money block END ===== */\n'
m=re.search(r'/\* ===== Couplo Money block START.*?/\* ===== Couplo Money block END ===== \*/\n',app,re.S)
if m: app=app[:m.start()]+mblock+app[m.end():]
else:
    end=app.rstrip().rfind('})();')
    app=app[:end]+mblock+app[end:]
if app!=orig:
    open(P('app.js'),'w',encoding='utf-8').write(app)
    h=open(P('index.html'),encoding='utf-8').read()
    v=int(re.search(r'app\.js\?v=(\d+)',h).group(1))+1
    open(P('index.html'),'w',encoding='utf-8').write(re.sub(r'app\.js\?v=\d+','app.js?v=%d'%v,h))
    s=open(P('sw.js'),encoding='utf-8').read()
    c=int(re.search(r"couplo-att-v(\d+)",s).group(1))+1
    open(P('sw.js'),'w',encoding='utf-8').write(re.sub(r"app\.js\?v=\d+",lambda m:"app.js?v=%d"%(int(m[0].split("=")[1])+1),re.sub(r"couplo-att-v\d+","couplo-att-v%d"%c,s)))
    print('live app.js patched, app v%d, cache v%d'%(v,c))
else: print('live app.js already up to date')
# live stock page = the tested stock page, without the TEST marks
st=open(P('stock-test','index.html'),encoding='utf-8').read()
for a,b in [('<title>Couplo Stock (test)</title>','<title>Couplo Stock</title>'),('Test version · same PIN as the Couplo app','Same PIN as the Couplo app'),
            ('<span class="tag">TEST</span>','')]:
    if a not in st: sys.exit('stock page patch failed: '+a)
    st=st.replace(a,b)
os.makedirs(P('stock'),exist_ok=True)
open(P('stock','index.html'),'w',encoding='utf-8').write(st)
print('stock/ copied')
