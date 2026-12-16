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
# Money tab (ERP): test copy only until the owner says go
rep("['stock','📦 Stock'],","['stock','📦 Stock'],['money','💰 Money'],")
rep("else if(adminView==='stock')parts.push(...viewStock());","else if(adminView==='stock')parts.push(...viewStock());\n  else if(adminView==='money')parts.push(...viewMoney());")
parse=open(os.path.join(R,'tools','money-parse.js'),encoding='utf-8').read().replace("if(typeof module!=='undefined')module.exports={parseStatement,mpDate,mpParty,mpLines};","")
money=open(os.path.join(R,'tools','money-addon.js'),encoding='utf-8').read()
end=app.rstrip().rfind('})();')
app=app[:end]+parse+money+'/* ===== Couplo Money add-on END ===== */\n'+'window.__stockTest={orderForm,viewStock,stockBanner,viewMoney,parseStatement,setPin:v=>{adminPin=v}};\n'+app[end:]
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
