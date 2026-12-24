/* ===== Couplo product picker (built into orderForm of the test copy by tools/make-test.py) =====
   Tap a category → tap the product (price shows) → add-ons (bows, mittens, hair band, leg socks) → "Add".
   Each pick becomes normal order lines, so saving, stock and invoice work as before.
   Price comes from Products (owner sets it); if none is set there, the price below is used. 0 = staff types it. */
const PICK_CAT=[
  {k:'prem',label:'Premium romber',type:'premium',add:['bows','mittens','hairband'],items:[['HALF ROMBER',899,'Romber + cap + boots + mittens'],['FULL ROMBER',999,'Romber + cap'],['PANT TYPE ROMBER',999,'Romber + cap + boots']]},
  {k:'hand',label:'Hand work',type:'premium',add:['bows','hairband'],items:[['HALF ROMBER HAND WORK',1800],['FULL ROMBER HAND WORK',1800],['PANT TYPE HAND WORK',1800]]},
  {k:'aff',label:'Affordable',type:'affordable',add:['bows'],items:[['HALF ROMBER (S)',650],['HALF ROMBER (M)',650],['FULL ROMBER (S)',750],['FULL ROMBER (M)',750]]},
  {k:'skirt',label:'Skirt & Frock',type:'premium',add:['legsocks','bows','hairband'],items:[['PLAIN SKIRT',1350],['FRILL SKIRT',1470],['LAYER SKIRT',1510],['FROCK',0]]},
  {k:'tee',label:'T-shirt & Shorts',type:'premium',add:['shorts','bows'],items:[['T SHIRT 6-12M',499],['T SHIRT 1-2Y',499],['T SHIRT 3-4Y',499],['T SHIRT 4-5Y',499],['T SHIRT 5-6Y',549],['T SHIRT 7-8Y',549],['T SHIRT 9-10Y',549]]},
  {k:'more',label:'Accessories',type:'auto',add:[],items:[['TURKEY',300],['CAP PREMIUM',0],['MITTENS',50,'Hand socks, extra pair'],['HAIR BAND',180],['LEG SOCKS',150]]},
  /* charges that change per customer: staff types the price agreed with the customer */
  {k:'print',label:'Printing & extra',type:'auto',add:[],items:[['EXTRA PRINTING',0,'Extra name / design on our product'],['PRINTING SERVICE',0,"Printing on the customer's own cloth"],['__OTHER',0,'Anything else: type the name']]}];
const PICK_ADD={mittens:['MITTENS',50],hairband:['HAIR BAND',180],legsocks:['LEG SOCKS',150]};
/* T-shirt + shorts (was "Codset"): two shorts sizes, any of them with any T-shirt (a small 5-year-old can take Big, or Small).
   Price: SHORTS SMALL / SHORTS BIG in Products if the owner set it, else what makes T-shirt + shorts the codset price (₹750). */
const PICK_SHORTS=[['small','SHORTS SMALL','Small','6M–2Y','sh-small'],['big','SHORTS BIG','Big','2–5Y','sh-big']];
const bowPrice=n=>n>=6?50*n:60*n;
const BOW_COLOURS=['Red','Pink','Black','Gold','Green','Navy','Purple','Sky Blue','Lavender','Carbon Blue','Peach','Maroon','Coffee Brown','Pepsi Blue','Peacock','Yellow','Beetroot Red','Grey','Muddy Pink','White','Cream'];
function productPicker(ctx){
  /* ctx: {addLine, lines, showTotal, priceOf} from orderForm */
  const st={cat:null,item:null,bows:0,bowBy:{},mittens:false,hairband:false,legsocks:false,shorts:'',qty:1,amt:null,nm:null};
  /* the type of a charge line follows the order (so an Affordable order does not become Premium + Affordable) */
  const typeOf=c=>c.type==='auto'?((ctx.lines[0]&&ctx.lines[0].type)||'premium'):c.type;
  let addBtnEl=null;
  const box=el('div',{style:'display:grid;gap:8px;border:1px solid var(--line);border-radius:14px;padding:10px;background:var(--sunk)'});
  const priceFor=(name,type,def)=>ctx.priceOf(name,type)||def||0;
  const shortsPrice=nm=>{const sh=PICK_SHORTS.find(x=>x[0]===st.shorts)||PICK_SHORTS[0],own=ctx.priceOf(sh[1],'premium');if(own)return own;
    const tee=priceFor(nm,'premium',499),young=/6-12M|1-2Y|3-4Y|4-5Y/.test(nm),set=ctx.priceOf(nm.replace('T SHIRT','CODSET'),'premium')||750;return young&&set>tee?set-tee:251};
  const chip=(on,t,f,sub)=>el('button',{type:'button',onclick:f,style:`text-align:left;font:600 14px var(--f-body);padding:9px 12px;border-radius:12px;cursor:pointer;border:1px solid ${on?'var(--accent)':'var(--line)'};background:${on?'var(--accent)':'var(--surface)'};color:${on?'var(--accent-ink)':'var(--ink)'}`},
    el('div',{text:t}),sub?el('div',{style:'font-size:12px;font-weight:500;opacity:.8',text:sub}):'');
  const step=(label,val,set)=>el('div',{style:'display:flex;align-items:center;gap:8px'},el('span',{style:'flex:1;font-size:14px',text:label}),
    el('button',{type:'button',class:'btn',style:'padding:4px 12px',text:'−',onclick:()=>{set(Math.max(0,val-1));draw()}}),el('b',{class:'mono',style:'min-width:24px;text-align:center',text:String(val)}),
    el('button',{type:'button',class:'btn',style:'padding:4px 12px',text:'+',onclick:()=>{set(val+1);draw()}}));
  const tick=(label,on,set)=>el('label',{style:'display:flex;align-items:center;gap:10px;font-size:14px;cursor:pointer'},
    (()=>{const c=el('input',{type:'checkbox',style:'width:20px;height:20px;margin:0'});c.checked=on;c.onchange=()=>{set(c.checked);draw()};return c})(),label);
  const pickLines=()=>{const c=PICK_CAT.find(c=>c.k===st.cat);if(!c||!st.item)return[];
    const [nm0,def]=st.item,ty=typeOf(c);const legs=st.legsocks&&c.add.includes('legsocks')&&nm0!=='FROCK';
    const base0=priceFor(nm0,ty,def),typed=!base0&&!legs?Math.max(0,Number(st.amt&&st.amt.value)||0):0;
    const name=nm0==='__OTHER'?pkey(st.nm&&st.nm.value):legs?nm0+' SET':nm0,base=base0||typed,unit=legs?(priceFor(name,ty,0)||(base?base+150:0)):base;
    const L=[{product:name,type:ty,qty:st.qty,amount:unit*st.qty,fixed:unit,free:!!typed}];
    const nb=Object.values(st.bowBy).reduce((a,n)=>a+n,0),rate=nb>=6?50:60;
    Object.keys(st.bowBy).filter(k=>st.bowBy[k]>0).forEach(k=>L.push({product:'BOW '+k.toUpperCase(),type:c.type,qty:st.bowBy[k],amount:rate*st.bowBy[k],fixed:rate}));
    if(st.shorts&&c.add.includes('shorts')){const u=shortsPrice(nm0);L.push({product:PICK_SHORTS.find(x=>x[0]===st.shorts)[1],type:ty,qty:st.qty,amount:u*st.qty,fixed:u})}
    if(st.mittens&&c.add.includes('mittens')&&nm0==='FULL ROMBER')L.push({product:'MITTENS',type:c.type,qty:st.qty,amount:priceFor('MITTENS',c.type,50)*st.qty,fixed:priceFor('MITTENS',c.type,50)});
    if(st.hairband&&c.add.includes('hairband'))L.push({product:'HAIR BAND',type:c.type,qty:1,amount:priceFor('HAIR BAND',c.type,180),fixed:priceFor('HAIR BAND',c.type,180)});
    return L};
  function draw(){
    const c=PICK_CAT.find(c=>c.k===st.cat);
    const kids=[el('b',{style:'font-size:14px',text:'Add a product'}),
      el('div',{style:'display:flex;gap:6px;flex-wrap:wrap'},...PICK_CAT.map(x=>chip(st.cat===x.k,x.label,()=>{st.cat=st.cat===x.k?null:x.k;st.item=null;st.bows=0;st.bowBy={};st.mittens=st.hairband=st.legsocks=false;st.shorts='';st.qty=1;draw()})))];
    if(c){
      kids.push(el('div',{style:'display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:6px'},...c.items.map(it=>{const p=priceFor(it[0],typeOf(c),it[1]);
        return chip(st.item&&st.item[0]===it[0],it[0]==='__OTHER'?'OTHER':it[0],()=>{st.item=it;st.amt=st.nm=null;draw()},(p?rs(p):'Type price')+(it[2]?' · '+it[2]:''))})));
      if(st.item){
        const ad=el('div',{style:'display:grid;gap:8px;background:var(--surface);border-radius:12px;padding:10px'});
        ad.append(step('Qty',st.qty,v=>st.qty=Math.max(1,v)));
        /* no fixed price: type the price agreed with the customer (the boxes are kept, so the keyboard stays open) */
        if(!priceFor(st.item[0],typeOf(c),st.item[1])){const fs='width:100%;box-sizing:border-box;padding:10px;border-radius:10px;border:1px solid var(--line);font:16px var(--f-body);background:var(--surface);color:var(--ink)';
          if(st.item[0]==='__OTHER'){if(!st.nm)st.nm=el('input',{type:'text',placeholder:'What is it? e.g. GIFT BOX',autocomplete:'off',style:fs+';text-transform:uppercase',oninput:()=>upd()});ad.append(el('label',{style:'display:grid;gap:4px;font-size:13px;font-weight:600'},'Name',st.nm))}
          if(!st.amt)st.amt=el('input',{type:'number',inputmode:'numeric',min:'0',placeholder:'₹ agreed with the customer',style:fs,oninput:()=>upd()});
          ad.append(el('label',{style:'display:grid;gap:4px;font-size:13px;font-weight:600'},'Price for one ₹',st.amt))}
        if(c.add.includes('legsocks')&&st.item[0]!=='FROCK')ad.append(tick('With leg socks (full set, +₹150)',st.legsocks,v=>st.legsocks=v));
        if(c.add.includes('shorts')){const left=id=>STK&&STK[id]!=null?' · '+Math.max(0,STK[id])+' left':'',u=shortsPrice(st.item[0]);
          ad.append(el('div',{style:'display:grid;gap:6px'},el('span',{style:'font-size:14px',text:'Shorts: tap only if needed (+'+rs(u)+')'}),
            el('div',{style:'display:grid;grid-template-columns:repeat(2,1fr);gap:6px'},
              ...PICK_SHORTS.map(x=>chip(st.shorts===x[0],x[2],()=>{st.shorts=st.shorts===x[0]?'':x[0];draw()},x[3]+left(x[4]))))))}
        if(c.add.includes('bows')){const nb=Object.values(st.bowBy).reduce((a,n)=>a+n,0),max=c.k==='hand'?7:c.k==='aff'?99:6,full=nb>=max;
          /* tap a colour = +1 (up to the set's limit); the − next to a picked colour takes one away; Clear empties all */
          ad.append(el('div',{style:'display:grid;gap:6px'},
            el('div',{style:'display:flex;justify-content:space-between;align-items:center;font-size:14px'},el('span',{text:'Bows: tap a colour to add one'+(nb?' · '+nb+(max<99?' of '+max:'')+' · '+rs(bowPrice(nb)):'')}),
              nb?el('button',{type:'button',class:'btn',style:'padding:6px 12px;font-size:13px',text:'Clear all',onclick:()=>{st.bowBy={};draw()}}):''),
            el('div',{style:'display:flex;flex-wrap:wrap;gap:6px'},...BOW_COLOURS.map(k=>{const n=st.bowBy[k]||0;
              const add=el('button',{type:'button',onclick:()=>{if(full){toast('Maximum '+max+' bows for this set');return}st.bowBy[k]=n+1;draw()},oncontextmenu:e=>{e.preventDefault();if(n)st.bowBy[k]=n-1;draw()},
                style:`font:600 13px var(--f-body);padding:8px 11px;border-radius:999px;cursor:pointer;border:1px solid ${n?'var(--accent)':'var(--line)'};background:${n?'var(--accent)':'var(--surface)'};color:${n?'var(--accent-ink)':'var(--ink)'};opacity:${full&&!n?'.45':'1'}`,
                text:k+(n?' × '+n:'')});
              return n?el('span',{style:'display:inline-flex;align-items:center;gap:3px'},add,el('button',{type:'button','aria-label':'One less '+k,onclick:()=>{st.bowBy[k]=n-1;draw()},
                style:'font:700 16px var(--f-body);width:32px;height:32px;border-radius:50%;border:1px solid var(--line);background:var(--surface);color:var(--ink);cursor:pointer',text:'−'})):add})),
            el('span',{class:'hint',style:'font-size:12px',text:(max<99?'Up to '+max+' bows for this set. ':'')+'Tap − to take one away. 1–5 bows ₹60 each · 6 or more ₹50 each.'})))}
        if(c.add.includes('mittens')&&st.item[0]==='FULL ROMBER')ad.append(tick('Mittens (+₹50)',st.mittens,v=>st.mittens=v));
        if(c.add.includes('hairband'))ad.append(tick('Hair band (+₹180)',st.hairband,v=>st.hairband=v));
        kids.push(ad);
        const L=pickLines(),sum=L.reduce((a,x)=>a+x.amount,0);
        kids.push(addBtnEl=el('button',{class:'btn primary',type:'button',text:'Add to order'+(sum?' · '+rs(sum):''),onclick:()=>{
          const L=pickLines();
          if(!L[0].product){toast('Type the name');st.nm&&st.nm.focus();return}
          if(!L[0].amount&&L[0].free!==undefined&&st.amt){toast('Type the price');st.amt.focus();return}
          L.forEach(x=>{const empty=ctx.lines.find(r=>!r.pr.value&&!(r.other&&r.other.value));
            if(empty){empty.box.remove();ctx.lines.splice(ctx.lines.indexOf(empty),1)}
            ctx.addLine({product:x.product,type:x.type,qty:x.qty,amount:x.amount||''});
            const r=ctx.lines[ctx.lines.length-1];compactLine(r,x)});
          st.item=null;st.bows=0;st.bowBy={};st.mittens=st.hairband=st.legsocks=false;st.shorts='';st.qty=1;st.amt=st.nm=null;ctx.showTotal();draw()}}));
      }
    }
    box.replaceChildren(...kids);
  }
  function upd(){if(!addBtnEl)return;const s=pickLines().reduce((a,x)=>a+x.amount,0);addBtnEl.textContent='Add to order'+(s?' · '+rs(s):'')}
  /* a picked line shows like an invoice row: name · qty · ₹ · ✕ (price locked for staff when known) */
  function compactLine(r,x){
    const lock=!!(x.fixed&&x.fixed!==0)&&!x.free&&!!mgrAccess,unit=x.fixed>0?x.fixed:0;r.compact=true;
    r.am.readOnly=lock;r.am.style.cssText='width:96px;text-align:right'+(lock?';background:var(--sunk)':'');
    r.qt.style.cssText='width:56px;text-align:center';
    r.qt.oninput=()=>{const q=Math.max(1,Number(r.qt.value)||1);if(unit)r.am.value=unit*q;ctx.showTotal()};
    const rm=el('button',{type:'button',class:'btn',style:'padding:6px 10px',text:'✕',onclick:()=>{ctx.lines.splice(ctx.lines.indexOf(r),1);r.box.remove();ctx.showTotal()}});
    r.box.replaceChildren(el('div',{style:'display:flex;align-items:center;gap:8px'},
      el('div',{style:'flex:1;min-width:0'},el('div',{style:'font-weight:600;font-size:14px',text:x.product}),
        el('div',{style:'font-size:12px;color:var(--muted)',text:x.type==='affordable'?'Affordable':'Premium'})),
      r.qt,r.am,rm),el('div',{hidden:true},r.pr,r.other,r.tyBox));
    r.box.style.padding='8px 10px';
  }
  draw();
  /* lines already in the order (editing): show them the same short way */
  setTimeout(()=>ctx.lines.forEach(r=>{if(r.compact)return;const nm=r.pr.value==='__other'?pkey(r.other.value):r.pr.value;if(!nm)return;
    const q=Math.max(1,Number(r.qt.value)||1),fx=ctx.priceOf(nm,r.type);compactLine(r,{product:nm,type:r.type,fixed:fx||Math.round((Number(r.am.value)||0)/q),free:!fx})}),0);
  return box;
}
