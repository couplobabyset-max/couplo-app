/* ===== Bank statement reader (shared by the Money tab and its tests) =====
   Input: the text pieces of each PDF page ({str, x, y}). Output: rows {date, dir, amount, balance, text, party, ref}.
   Works on most Indian bank PDFs (HDFC, SBI, ICICI, Axis, Federal, Kotak…): a row starts with a date, the last amount
   on the row is the balance, and "money out / money in" is read from the column headers or from how the balance moved. */
const MP_MON={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};
function mpDate(s){
  s=String(s||'').trim();let m;
  const y4=y=>(y.length===2?'20'+y:y),p=n=>String(n).padStart(2,'0');
  if((m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)))return m[1]+'-'+p(m[2])+'-'+p(m[3]);
  if((m=s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2}|\d{4})$/)))return +m[2]>=1&&+m[2]<=12?y4(m[3])+'-'+p(m[2])+'-'+p(m[1]):null;
  if((m=s.match(/^(\d{1,2})[\s\-\/]([A-Za-z]{3})[a-z]*[\s\-\/,]+(\d{2}|\d{4})$/))&&MP_MON[m[2].toLowerCase()])return y4(m[3])+'-'+p(MP_MON[m[2].toLowerCase()])+'-'+p(m[1]);
  return null;
}
const MP_AMT=/^-?(?:\d{1,3}(?:,\d{2,3})+|\d+)\.\d{2}(?:\s*\(?(?:cr|dr)\)?)?$/i;
const mpNum=s=>Number(String(s).replace(/[^\d.\-]/g,''));
/* group pieces into lines (same y), left to right */
function mpLines(pages){
  const out=[];
  pages.forEach((items,pi)=>{
    const rows=[];
    items.filter(t=>String(t.str).trim()).forEach(t=>{let r=rows.find(r=>Math.abs(r.y-t.y)<3);if(!r){r={y:t.y,page:pi,items:[]};rows.push(r)}r.items.push({str:String(t.str).trim(),x:t.x})});
    rows.sort((a,b)=>b.y-a.y).forEach(r=>{r.items.sort((a,b)=>a.x-b.x);
      /* join pieces that a PDF split inside one word or number, e.g. "1,23" + "4.00" */
      const it=[];r.items.forEach(t=>{const l=it[it.length-1];if(l&&/[\d,]$/.test(l.str)&&/^[\d,.]/.test(t.str)&&MP_AMT.test(l.str+t.str)&&!MP_AMT.test(l.str))l.str+=t.str;else it.push({...t})});
      r.items=it;r.text=it.map(t=>t.str).join(' ');out.push(r)});
  });
  return out;
}
const MP_STOP=/^(page \d|statement of account|statement summary|account summary|opening balance|closing balance|total|grand total|\*+ *end of|this is a (system|computer)|generated on|legends?\b)/i;
const MP_NOISE=new Set(['UPI','DR','CR','NEFT','IMPS','RTGS','TO','BY','TRANSFER','TRF','P2A','P2M','PAYMENT','FROM','MB','IB','INB','ACH','NACH','ECS','CMS','POS','ATM','UPIOUT','UPIIN','REV','SENT','RECEIVED','PAY','PAID','COLLECT','REQ','NA','NULL','OTHERS','YBL','OKAXIS','OKSBI','OKHDFCBANK','OKICICI','PAYTM','APL','IBL','AXL','HDFC','SBI','ICICI','AXIS','KOTAK','FEDERAL','BANK','LTD','LIMITED','PVT','INDIA','CHQ','VIA','SUP','ACC','REF','NO','MOB','ONLINE']);
function mpParty(t){
  const T=String(t||'').toUpperCase().replace(/\s+/g,' ');
  const m=T.match(/UPI\/(?:CR|DR)\/\d+\/([^\/]{2,})\//)||T.match(/IMPS-(?:CR|DR)\/([^\/]{2,})\//)||T.match(/(?:NEFT|RTGS)[\/\- ](?:CR|DR)?[\/\- ]?[A-Z0-9]*[\/\-]([A-Z][A-Z .]{2,})/);
  if(m){const w=m[1].trim().split(' ').filter(x=>x&&!MP_NOISE.has(x)&&!/\d/.test(x));if(w.join('').length>=2)return w.join(' ').slice(0,40).toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase())}
  const parts=String(t||'').toUpperCase().split(/[\/\-:|*]+|\s{2,}/).map(s=>s.trim()).filter(Boolean);
  for(const p of parts){
    if(p.includes('@')||/^[\d\s]+$/.test(p))continue;
    const w=p.split(/\s+/).filter(x=>!MP_NOISE.has(x)&&!/\d/.test(x)&&!/^X+$/.test(x)&&x.length>1);
    if(w.join('').length>=3)return w.join(' ').replace(/\b\w/g,c=>c).slice(0,40).toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase());
  }
  return '';
}
function mpHash(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return (h>>>0).toString(36)}
function parseStatement(pages){
  const L=mpLines(pages);
  let xDr=null,xCr=null,opening=null;
  for(const r of L){
    const t=r.text.toLowerCase();
    if(xDr==null&&/(withdrawal|debit|dr\b)/.test(t)&&/(deposit|credit|cr\b)/.test(t)){
      r.items.forEach(i=>{const s=i.str.toLowerCase();if(/withdrawal|debit|^dr\b/.test(s))xDr=i.x;if(/deposit|credit|^cr\b/.test(s))xCr=i.x})}
    if(opening==null&&/opening balance/.test(t)){const a=r.items.filter(i=>MP_AMT.test(i.str));if(a.length)opening=mpNum(a[a.length-1].str)}
  }
  /* a row = a line that starts with a date. The other lines of the row sit either under it (most banks) or above it
     (Canara ePassbook). Both ways are tried; the one where UPI/CR and UPI/DR agree with money in / out wins. */
  const isHead=r=>/(withdrawal|debit)/i.test(r.text)&&/(deposit|credit)/i.test(r.text);
  const dateOf=r=>{const f=r.items[0]?r.items[0].str:'',two=r.items.length>1?f+' '+r.items[1].str:'',three=r.items.length>2?two+' '+r.items[2].str:'';return mpDate(f)||mpDate(two)||mpDate(three)};
  const below=[],above=[];let cur=null,pend=[];
  for(const r of L){
    const d=dateOf(r);
    if(d){cur={date:d,items:[...r.items]};below.push(cur);above.push({date:d,items:[...pend,...r.items]});pend=[];continue}
    if(MP_STOP.test(r.text)||isHead(r)){cur=null;pend=[];continue}
    if(cur&&r.items.filter(i=>MP_AMT.test(i.str)).length>=2){cur=null;pend=[];continue}
    pend.push(...r.items);
    if(cur)cur.items.push(...r.items);
  }
  const build=blocks=>{
    const rows=[];let prev=opening;
    for(const b of blocks){
      const amts=b.items.filter(i=>MP_AMT.test(i.str));
      if(!amts.length)continue;
      let bal=null,tx;
      if(amts.length>=2){const last=amts.reduce((a,c)=>c.x>a.x?c:a);bal=mpNum(last.str);tx=amts.filter(a=>a!==last&&mpNum(a.str)!==0)}
      else tx=amts;
      if(!tx.length)continue;
      const a=tx[tx.length-1],amt=Math.abs(mpNum(a.str));
      if(!(amt>0))continue;
      let dir=null;
      if(prev!=null&&bal!=null){if(Math.abs(prev-amt-bal)<0.02)dir='out';else if(Math.abs(prev+amt-bal)<0.02)dir='in'}
      if(!dir&&xDr!=null&&xCr!=null)dir=Math.abs(a.x-xDr)<=Math.abs(a.x-xCr)?'out':'in';
      if(!dir&&/\bcr\b/i.test(a.str))dir='in';
      if(!dir&&/\bdr\b/i.test(a.str))dir='out';
      if(!dir)dir='out';
      const words=b.items.filter(i=>!MP_AMT.test(i.str)&&!mpDate(i.str)).map(i=>i.str);
      while(words.length&&mpDate(words.slice(0,2).join(' ')))words.splice(0,2);
      while(words.length&&mpDate(words.slice(0,3).join(' ')))words.splice(0,3);
      const text=words.join(' ').replace(/\s+/g,' ').trim().slice(0,300);
      rows.push({date:b.date,dir,amount:amt,balance:bal,text,party:mpParty(text)});
      if(bal!=null)prev=bal;
    }
    return rows;
  };
  const score=rows=>rows.reduce((s,r)=>{const m=r.text.toUpperCase().match(/(?:^|[\/\-\s])(CR|DR)(?=[\/\-\s])/);return m?s+((m[1]==='CR')===(r.dir==='in')?1:-1):s},0);
  const rb=build(below),ra=build(above);
  const rows=score(ra)>score(rb)?ra:rb;
  const seen={};
  rows.forEach(r=>{const k=r.date+'|'+r.dir+'|'+r.amount+'|'+(r.balance==null?'|'+r.text:r.balance);   /* balance makes a row unique, so a better reading of the same PDF later still matches */seen[k]=(seen[k]||0)+1;r.ref=mpHash(k)+'-'+seen[k]});
  return rows;
}

/* ===== Pasted text (Dec 2026): statement rows copied from a PDF / bank app, or bank SMS forwarded on WhatsApp =====
   1) table text: each line becomes PDF-like pieces (column = position in the line) and goes through parseStatement.
   2) bank messages: "Rs 500.00 debited from A/c XX1234 on 18-12-26 to VPA abc@ybl … Avl Bal Rs 1,234.00".
   The reading that finds more rows wins. */
const MP_WA=/^\s*\[?\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4},?\s+\d{1,2}[:.]\d{2}(?:[:.]\d{2})?\s*(?:[ap]\.?\s?m\.?)?\]?\s*(?:-\s*)?[^:\n]{1,40}:\s*/i;
function mpTextTable(text){
  const lines=String(text||'').replace(/\r/g,'').split('\n').map(l=>l.replace(MP_WA,'').replace(/\u00a0/g,' '));
  const items=[];let y=100000;
  lines.forEach(l=>{if(!l.trim())return;y-=12;
    const re=/\t|\s{2,}/.test(l)?/[^\t]+?(?=\t|\s{2,}|$)/g:/\S+/g;let m;
    while((m=re.exec(l))){const s=m[0].trim();if(s)items.push({str:s,x:m.index*6,y})}});
  return items.length?parseStatement([items]):[];
}
function mpSmsDate(s){
  const m=s.match(/\b(\d{1,2}[\/\-.](?:\d{1,2}|[A-Za-z]{3})[\/\-.]\d{2,4})\b/)||s.match(/\b(\d{1,2}\s[A-Za-z]{3}[a-z]*,?\s\d{2,4})\b/)||s.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  return m?mpDate(m[1].replace(/\s+/g,' ').replace(',','')):null;
}
function mpTextSms(text,fallbackDate){
  const T=String(text||'').replace(/\r/g,'');
  /* one message = one WhatsApp line (with its continuation lines) or one paragraph */
  const msgs=[];let cur=null;
  const starts=l=>/(?:rs\.?|inr|₹)\s*[\d,]+/i.test(l)&&/(debited|credited|withdrawn|deposited|sent|received|paid|spent)/i.test(l);
  T.split('\n').forEach(l=>{const wa=MP_WA.test(l);if(wa||!l.trim()||!cur||starts(l)){if(cur)msgs.push(cur);cur=l.trim()?{date:wa?mpSmsDate(l.match(MP_WA)[0]):null,text:l.replace(MP_WA,'').trim()}:null}else cur.text+=' '+l.trim()});
  if(cur)msgs.push(cur);
  const rows=[];
  msgs.forEach(g=>{const t=g.text.replace(/\s+/g,' ');
    const am=t.match(/(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i);if(!am)return;
    const amt=mpNum(am[1]);if(!(amt>0))return;
    let dir=null;
    if(/\b(debited|debit|withdrawn|sent|paid|spent|transferred to|dr\b)/i.test(t))dir='out';
    if(/\b(credited|credit|received|deposited|cr\b)/i.test(t)&&(!dir||t.search(/credited|received|deposited/i)<t.search(/debited|sent|paid|withdrawn/i)))dir='in';
    if(!dir)return;
    const bm=t.match(/(?:avl\.?|avail(?:able)?|a\/c|clear|total)?\s*bal(?:ance)?\.?\s*(?:is|:)?\s*(?:rs\.?|inr|₹)?\s*(-?[\d,]+\.\d{2})/i);
    const date=mpSmsDate(t)||g.date||fallbackDate;if(!date)return;
    const END='(?=\\s+(?:on|ref|upi|via|a\\/c|avl|bal|if|not|for)\\b|[.,;(]|$)',BAD=/^(your|a\/c|ac|account|upi|vpa|the|you)\b/i;
    const tries=(dir==='in'?['from','by(?:\\s+upi)?(?:\\s+from)?','vpa','to']:['vpa','to','towards','at','info[:\\s]']).map(w=>new RegExp('\\b'+w+'\\s+([A-Za-z][A-Za-z0-9 .&@\\-]{1,40}?)'+END,'i'));
    let pm=null;for(const re of tries){const x=t.match(re);if(x&&!BAD.test(x[1].trim())){pm=x;break}}
    const rf=t.match(/(?:ref(?:erence)?(?:\s*no)?|utr|upi(?:\s*ref)?)\.?\s*[:#]?\s*(\d{9,})/i);
    rows.push({date,dir,amount:amt,balance:bm?mpNum(bm[1]):null,text:t.slice(0,300),party:pm?pm[1].replace(/@.*/,'').trim().slice(0,40).toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase()):mpParty(t),upi:rf?rf[1]:''});
  });
  const seen={};
  rows.forEach(r=>{const k=r.upi?'upi|'+r.upi:r.date+'|'+r.dir+'|'+r.amount+'|'+(r.balance==null?'|'+r.text:r.balance);seen[k]=(seen[k]||0)+1;r.ref=mpHash(k)+'-'+seen[k];delete r.upi});
  return rows;
}
function parseStatementText(text,fallbackDate){
  const a=mpTextTable(text),b=mpTextSms(text,fallbackDate);
  return b.length>a.length?b:a;
}
if(typeof module!=='undefined')module.exports={parseStatement,parseStatementText,mpTextSms,mpTextTable,mpDate,mpParty,mpLines};
