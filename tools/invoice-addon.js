/* ===== Couplo Invoice add-on (built from tools/invoice-addon.js) =====
   One picture per order, made on the phone: Couplo logo for premium, "Print & Trend" for affordable-only orders.
   Not a GST tax invoice (Couplo is not GST registered). Share straight to WhatsApp, or save it. */
const INV_W=1080;
function invLoadImg(src){return new Promise(ok=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>ok(null);i.src=src})}
async function invoicePng(o){
  const items=(itemsOf(o).length?itemsOf(o):[{product:o.product,qty:+o.qty||1,amount:+o.amount||0,type:o.type}]).map(x=>({product:x.product,qty:+x.qty||1,amount:+x.amount||0,type:x.type||o.type}));
  const premium=items.some(x=>x.type!=='affordable');
  const cod=o.payment==='cod',sub=items.reduce((a,x)=>a+x.amount,0),disc=Math.max(0,+o.discount||0),fee=codFee(o),tot=sub-disc+fee,adv=Math.max(0,+o.advance||0);
  const bal=Math.max(0,tot-adv);
  const rows=items.length,H=820+rows*70+(disc?60:0)+(cod?120:0);
  const c=document.createElement('canvas');c.width=INV_W;c.height=H;const g=c.getContext('2d');
  const ink='#2b1a33',muted='#6b6170',plum=premium?'#541f50':'#0f5c5c',line='#e6e0e8';
  g.fillStyle='#fff';g.fillRect(0,0,INV_W,H);
  g.fillStyle=plum;g.fillRect(0,0,INV_W,14);
  let y=60;
  if(premium){const lg=await invLoadImg('icons/logo.png')||await invLoadImg('../icons/logo.png');
    if(lg){const w=420,h=w*lg.height/lg.width;g.drawImage(lg,60,y,w,h);y+=h}else{g.fillStyle=plum;g.font='700 64px Georgia,serif';g.fillText('COUPLO',60,y+60);y+=80}}
  else{g.fillStyle=plum;g.font='800 62px system-ui,sans-serif';g.fillText('Print & Trend',60,y+56);y+=76}
  g.fillStyle=muted;g.font='26px system-ui,sans-serif';
  g.fillText(premium?'Couplo Design Studio · Vengara, Malappuram':'Customised baby sets',60,y+40);
  if(premium)g.fillText('couplobabyset.in · @couplo.babyset',60,y+76);
  g.textAlign='right';g.fillStyle=ink;g.font='700 44px system-ui,sans-serif';g.fillText('INVOICE',INV_W-60,100);
  g.font='28px system-ui,sans-serif';g.fillStyle=muted;
  g.fillText('No. '+(o.orderNo||'—'),INV_W-60,145);g.fillText(new Date((o.date||ymd(new Date())).slice(0,10)+'T00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}),INV_W-60,182);g.textAlign='left';
  y=Math.max(y+110,250);
  g.fillStyle='#f6f2f7';g.fillRect(60,y,INV_W-120,110);g.fillStyle=muted;g.font='24px system-ui,sans-serif';g.fillText('Bill to',84,y+38);
  g.fillStyle=ink;g.font='600 32px system-ui,sans-serif';g.fillText(String(o.customer||'Customer').slice(0,40),84,y+80);
  g.textAlign='right';g.font='28px system-ui,sans-serif';g.fillText([o.phone,o.district].filter(Boolean).join(' · ').slice(0,40),INV_W-84,y+80);g.textAlign='left';
  y+=160;
  g.fillStyle=muted;g.font='600 24px system-ui,sans-serif';g.fillText('ITEM',60,y);g.textAlign='right';g.fillText('QTY',760,y);g.fillText('AMOUNT',INV_W-60,y);g.textAlign='left';
  y+=20;g.fillStyle=line;g.fillRect(60,y,INV_W-120,2);
  items.forEach(x=>{y+=56;g.fillStyle=ink;g.font='30px system-ui,sans-serif';g.fillText(String(x.product).slice(0,34),60,y);
    g.textAlign='right';g.fillText(String(x.qty),760,y);g.fillText(rs(x.amount),INV_W-60,y);g.textAlign='left';y+=14;g.fillStyle=line;g.fillRect(60,y,INV_W-120,1)});
  const line2=(l,v,bold,col)=>{y+=56;g.fillStyle=col||ink;g.font=(bold?'700 ':'')+'32px system-ui,sans-serif';g.fillText(l,520,y);g.textAlign='right';g.fillText(v,INV_W-60,y);g.textAlign='left'};
  y+=10;line2('Subtotal',rs(sub));
  if(disc)line2('Discount','− '+rs(disc),false,'#1e7e4a');
  if(fee)line2('COD charge','+ ₹100');
  line2('Total',rs(tot),true);
  line2('Advance paid',rs(adv),false,'#1e7e4a');
  line2(cod?'Balance (COD)':'Balance to pay',rs(bal),true,bal?'#b3261e':'#1e7e4a');
  if(cod){y+=46;g.fillStyle=muted;g.font='24px system-ui,sans-serif';g.fillText('Cash on delivery: pay the balance to India Post when the parcel arrives.',60,y)}
  y=H-70;g.fillStyle=muted;g.font='24px system-ui,sans-serif';g.textAlign='center';
  g.fillText('Thank you for your order! · This is not a GST invoice.',INV_W/2,y);g.textAlign='left';
  g.fillStyle=plum;g.fillRect(0,H-14,INV_W,14);
  return await new Promise(ok=>c.toBlob(ok,'image/png'));
}
async function shareInvoice(o){
  try{
    const blob=await invoicePng(o),name='Invoice_'+(o.orderNo||'order')+'.png',file=new File([blob],name,{type:'image/png'});
    if(navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file],title:'Invoice '+(o.orderNo||'')});return}
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),4000);toast('Invoice saved. Send it on WhatsApp.');
  }catch(e){if(e&&e.name==='AbortError')return;toast('Could not make the invoice: '+e.message)}
}
/* ===== Couplo Invoice add-on END ===== */
