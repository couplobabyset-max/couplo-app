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
if app!=orig:
    open(P('app.js'),'w',encoding='utf-8').write(app)
    h=open(P('index.html'),encoding='utf-8').read()
    v=int(re.search(r'app\.js\?v=(\d+)',h).group(1))+1
    open(P('index.html'),'w',encoding='utf-8').write(re.sub(r'app\.js\?v=\d+','app.js?v=%d'%v,h))
    s=open(P('sw.js'),encoding='utf-8').read()
    c=int(re.search(r"couplo-att-v(\d+)",s).group(1))+1
    open(P('sw.js'),'w',encoding='utf-8').write(re.sub(r"couplo-att-v\d+","couplo-att-v%d"%c,s))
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
