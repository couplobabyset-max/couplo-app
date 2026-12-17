"""Builds app-test/ from the live index.html + app.js (which carry the Stock add-on, see make-live.py).
Run again after every change to the live app so the test copy stays the same as live plus stock."""
import os,re,sys
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
app=open(os.path.join(R,'app.js'),encoding='utf-8').read()
def rep(old,new,count=1):
    global app
    if app.count(old)!=count: sys.exit('patch failed: '+old[:70])
    app=app.replace(old,new)
if 'Couplo Stock add-on START' not in app: sys.exit('run tools/make-live.py first')
rep("const STOCK_PAGE='stock/?embed=1';","const STOCK_PAGE='../stock-test/?embed=1';")
rep("if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).catch(()=>{});","/* test copy: no service worker */")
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
    "advBtns.replaceChildren(...(cod?[b('none','No advance'),b('cod','₹200')]:[b('half','Usual 50% · '+rs(half)),b('full','Full · '+rs(n))]),el('span',{style:'font-size:13px;color:var(--muted)',text:'or type:'}),advI);advI.hidden=false;")
rep("advI.oninput=()=>__payBox.draw();","advI.oninput=()=>{advMode='other';__payBox.draw()};")
# Money tab (ERP): test copy only until the owner says go
rep("['stock','📦 Stock'],","['stock','📦 Stock'],['money','💰 Money'],")
rep("else if(adminView==='stock')parts.push(...viewStock());","else if(adminView==='stock')parts.push(...viewStock());\n  else if(adminView==='money')parts.push(...viewMoney());")
parse=open(os.path.join(R,'tools','money-parse.js'),encoding='utf-8').read().replace("if(typeof module!=='undefined')module.exports={parseStatement,mpDate,mpParty,mpLines};","")
money=open(os.path.join(R,'tools','money-addon.js'),encoding='utf-8').read()+open(os.path.join(R,'tools','invoice-addon.js'),encoding='utf-8').read()+open(os.path.join(R,'tools','picker-addon.js'),encoding='utf-8').read()
end=app.rstrip().rfind('})();')
app=app[:end]+parse+money+'/* ===== Couplo Money add-on END ===== */\n'+'window.__stockTest={orderForm,viewStock,stockBanner,viewMoney,parseStatement,invoicePng,shareInvoice,setProducts:v=>{products=v},setMgr:v=>{mgrAccess=v},setPin:v=>{adminPin=v}};\n'+app[end:]
html=open(os.path.join(R,'index.html'),encoding='utf-8').read()
for a,b in [('href="manifest.webmanifest"','href="../manifest.webmanifest"'),('href="icons/','href="../icons/'),('src="icons/','src="../icons/'),
            ('<title>Couplo Attendance</title>','<title>Couplo TEST</title><meta name="robots" content="noindex">')]:
    if a not in html: sys.exit('html patch failed: '+a)
    html=html.replace(a,b)
html=re.sub(r'<script src="app\.js\?v=\d+"></script>','<script src="app.js?v=t'+str(abs(hash(app))%100000)+'"></script>',html)
html=html.replace('<body>','<body>\n<div style="background:#E3A21A;color:#2A1B00;text-align:center;font:600 13px system-ui;padding:6px">TEST COPY · orders saved here are REAL orders</div>',1)
os.makedirs(os.path.join(R,'app-test'),exist_ok=True)
open(os.path.join(R,'app-test','app.js'),'w',encoding='utf-8').write(app)
open(os.path.join(R,'app-test','index.html'),'w',encoding='utf-8').write(html)
print('app-test built')
