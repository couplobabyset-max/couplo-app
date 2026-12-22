"""Puts the Target Plan tab into an app.js. Usage: add-target.py test | live
test: app-test/app.js only. live: app.js + version bumps (then run make-test.py). Safe to run again."""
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
rep("v!=='couriers'&&v!=='ads').map(","v!=='couriers'&&v!=='ads'&&v!=='plan').map(")
rep("  else if(adminView==='crm')parts.push(...viewCrm());","  else if(adminView==='plan')parts.push(...viewPlan());\n  else if(adminView==='crm')parts.push(...viewCrm());")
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
