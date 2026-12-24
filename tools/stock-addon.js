/* ===== Couplo Stock add-on START (built by tools/make-live.py from tools/stock-addon.js - edit there) ===== */
const STOCK_PAGE='stock/?embed=1';
const STOCK_API='https://ikogfuvgtsxqaqhveujo.supabase.co/functions/v1/stock-api';
let STK=null,STK_AT=0,STK_LINES=new Set(),STK_ITEMS=[],STK_BANNERS=new Set();
const stkToken=()=>adminPin||(me&&me.id&&me.pin?'m:'+me.id+':'+me.pin:'');
async function stockLoad(force,doSync){
  if(!force&&STK&&Date.now()-STK_AT<60000)return STK;
  const t=stkToken();if(!t)return null;
  try{const r=await fetch(STOCK_API,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:doSync&&adminPin?'sync':'overview',adminPin:t})});
    const j=await r.json();if(!j.ok)return null;STK={};STK_ITEMS=j.items.filter(i=>i.active!==false);j.items.forEach(i=>STK[i.id]=(i.storage||0)+(i.production||0)-(i.booked||0));STK_AT=Date.now();
    STK_BANNERS.forEach(b=>{if(!b.isConnected)STK_BANNERS.delete(b);else fillStockBanner(b)});
    STK_LINES.forEach(r=>{if(!r.box||!r.box.isConnected)STK_LINES.delete(r);else stockHint(r)});return STK}
  catch(e){return null}
}
/* which stock pieces one product uses: [label, item ids (sizes are summed), part of the set?] */
function stockParts(name,type){
  const n=pkey(name),A=type==='affordable';
  const T=[['6–12M','ts-0612m'],['1–2Y','ts-12y'],['3–4Y','ts-34y'],['4–5Y','ts-45y'],['5–6Y','ts-56y'],['7–8Y','ts-78y'],['9–10Y','ts-910y']];
  if(A&&n.includes('HALF'))return{sizes:[['S','a-half-s'],['M','a-half-m']]};
  if(A&&n.includes('FULL'))return{sizes:[['S','a-full-s'],['M','a-full-m']]};
  if(n.includes('HALF'))return{set:[['Romber','p-half'],['Boots','boots'],['Mittens','mittens']]};
  if(n.includes('FULL'))return{set:[['Romber','p-full']],extra:[['Mittens','mittens']]};
  if(n.includes('PANT'))return{set:[['Romber','p-pant'],['Boots','boots']],extra:[['Mittens','mittens']]};
  if(n.includes('CODSET')||n.includes('CO-ORD'))return{sizes:T.slice(0,3),extra:[['Shorts S','sh-small'],['Shorts B','sh-big']]};
  if(n.includes('T SHIRT')||n.includes('TSHIRT')||n.includes('T-SHIRT'))return{sizes:T};
  if(n.includes('SHORTS'))return{set:[n.includes('BIG')?['Shorts Big','sh-big']:['Shorts Small','sh-small']]};
  if(n.includes('SKIRT'))return{sizes:[['Plain','sk-plain'],['Frill','sk-frill'],['Layer','sk-layer']]};
  if(n.includes('FROCK'))return{set:[['Frock','frock']]};
  if(n.includes('TURKEY'))return{set:[['Turkey','turkey']]};
  if(n.includes('LEG'))return{set:[['Leg socks','leg-socks']]};
  return null;
}
function stockHint(r){
  STK_LINES.add(r);
  if(!r.stk){r.stk=el('div',{style:'font-size:13px;line-height:1.5;padding:6px 10px;border-radius:8px;background:var(--sunk);'});r.other.after(r.stk)}
  const name=r.pr.value==='__other'?'':r.pr.value,p=name&&stockParts(name,r.type);
  if(!p){r.stk.hidden=true;return}
  r.stk.hidden=false;
  if(!STK){r.stk.textContent='Checking stock…';stockLoad();return}
  const q=id=>STK[id]??0, chip=(l,v)=>`<span style="white-space:nowrap;${v<=0?'color:#c0392b;font-weight:600':''}">${l} ${v}</span>`;
  let head='',bits=[];
  if(p.set){const main=q(p.set[0][1]),low=p.set.slice(1).filter(([,id])=>q(id)<=0).map(([l])=>l);
    head=main<=0?`<b style="color:#c0392b">✕ Out of stock</b>`:low.length?`<b style="color:#b4690e">⚠ ${main} available · no ${low.join(', ')}</b>`:`<b style="color:#1e7e4a">✓ ${main} available</b>`;
    if(p.set.length>1)bits=p.set.map(([l,id])=>chip(l,q(id)))}
  if(p.sizes){const tot=p.sizes.reduce((a,[,id])=>a+q(id),0);
    head=tot>0?`<b style="color:#1e7e4a">✓ In stock</b>`:`<b style="color:#c0392b">✕ Out of stock</b>`;bits=p.sizes.map(([l,id])=>chip(l,q(id)))}
  if(p.extra)bits.push(...p.extra.map(([l,id])=>chip(l,q(id))));
  r.stk.innerHTML=head+(bits.length?'<br>'+bits.join(' · '):'');
}
function viewStock(){
  try{sessionStorage.setItem('stk_t',stkToken())}catch(e){}
  return[el('iframe',{src:STOCK_PAGE,title:'Stock',allow:'camera',style:'width:100%;height:calc(100vh - 170px);min-height:560px;border:0;border-radius:12px;background:var(--bg)'})];
}

/* low stock alert at the top of the admin pages: items at or below their "Low alert at" number */
function stockBanner(){
  const b=el('div',{hidden:true,style:'border-radius:12px;padding:10px 12px;margin:0 0 12px;font-size:14px;line-height:1.5;cursor:pointer;background:#FBEBD0;color:#6B3F00'});
  b.onclick=()=>{adminView='stock';renderAdmin()};
  STK_BANNERS.add(b);if(STK)fillStockBanner(b);stockLoad(true,true);return b;
}
function fillStockBanner(b){
  const nm=i=>i.name+(i.size?' '+i.size:'');
  const av=i=>(i.storage||0)+(i.production||0)-(i.booked||0);
  const low=STK_ITEMS.filter(i=>(i.min_storage||0)+(i.min_production||0)>0&&av(i)<=(i.min_storage||0)+(i.min_production||0));
  if(!low.length||adminView==='stock'){b.hidden=true;return}
  const out=low.filter(i=>av(i)<=0),few=low.filter(i=>av(i)>0);
  b.hidden=false;
  b.innerHTML='<b>⚠ Low stock · '+low.length+' item'+(low.length>1?'s':'')+'</b>'+
    (out.length?'<br><span style="color:#B3261E;font-weight:600">Out: </span>'+out.map(nm).join(', '):'')+
    (few.length?'<br>Low: '+few.map(i=>nm(i)+' '+av(i)).join(', '):'')+
    '<br><span style="font-size:12px;opacity:.8">Tap to open Stock</span>';
}
/* ===== Couplo Stock add-on END ===== */
