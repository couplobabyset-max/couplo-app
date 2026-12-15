"""Builds app-test/ (a full copy of the Couplo app with the Stock add-on) from the live index.html + app.js.
Run again after every change to the live app so the test copy stays the same as live plus stock."""
import os,re,sys
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
app=open(os.path.join(R,'app.js'),encoding='utf-8').read()
def rep(old,new,count=1):
    global app
    if app.count(old)!=count: sys.exit('patch failed: '+old[:70])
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
rep("if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).catch(()=>{});","/* test copy: no service worker */")
addon=open(os.path.join(R,'tools','stock-addon.js'),encoding='utf-8').read()
end=app.rstrip().rfind('})();')
if end<0: sys.exit('end of app not found')
app=app[:end]+addon+'\nwindow.__stockTest={orderForm,viewStock,stockBanner,setPin:v=>{adminPin=v}};\n'+app[end:]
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
