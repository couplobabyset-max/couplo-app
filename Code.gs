/**
 * Couplo Attendance — Google Sheet server
 * Paste this whole file into Extensions → Apps Script of a new Google Sheet,
 * run setup() once, then Deploy → New deployment → Web app
 * (Execute as: Me, Who has access: Anyone).
 */
var TZ = 'Asia/Kolkata';
var SHEETS = {
  Staff:      ['id','name','role','salary','pin','sales','active','order','email','access'],  // access = admin tabs this person may open with their own PIN (e.g. orders,register,staff)
  Attendance: ['key','date','staffId','status','in','out','note','lateReason','earlyReason'],
  Sales:      ['key','date','staffId','leads','premium','affordable','amount','calls','answered','missed','called'],
  Pay:        ['key','month','staffId','advance','extra','note'],
  Orders:     ['id','orderNo','date','staffId','type','customer','phone','district','pincode','product','qty','amount','dispatched','note','createdAt','items','designDoneAt','dispatchedAt','payment','codStatus','courier','awb','designStartAt','trackBy','trackAt','ipStatus','ipLast','ipAt','codAt','delayNote','discount','advance','crm'],  /* delayNote = why it is not dispatched yet (typed in Dispatch) */  // items = JSON list when one order has several products; designDoneAt / dispatchedAt = when Hiba / Jaseera finished it
  Products:   ['id','name','type','price','active','order'],
  Tasks:      ['id','category','name','kind','order','active','options'],
  Work:       ['key','date','staffId','taskId','value','updatedAt'],
  Settings:   ['key','value'],
  Capi:       ['id','status','sentAt','orderNo','value','note'],   // Meta Conversions API log — one row per order sent
  CrmSync:    ['id','orderNo','phone','leadId','status','was','tries','at'],   // one row per order whose lead was set to "Ordered" in Leadvyne (status done | already | missing | error)
  FirstMsg:   ['phone','date','staffId','updatedAt'],   // first WhatsApp message date typed by staff after checking WhatsApp, for customers not in the CRM sheet
  EditLog:    ['time','action','staff','date','before','after'],   // every admin change to attendance / attendance settings (cannot be changed from the app)
  /* ---- Weekly Arena (Nov 2026) ---- */
  Media:      ['id','date','staffId','product','concept','title','status','reedits','igLink','createdAt','decidedAt'], // one video / post; status pending | approved | reedit
  Happy:      ['key','date','staffId','count','by','updatedAt'],   // happy customer moments per sales person per day (Mashida enters)
  Accounts:   ['key','date','staffId','banks','cash','expenses','mismatch','fixed','vendors','note','submittedAt'], // Mashida's daily balance report
  Issues:     ['id','date','orderNo','kind','blame','note','by','status','createdAt'],  // reprint / damage / rework; blame = staff id; status pending | approved | rejected
  Bonus:      ['id','date','staffId','points','note','createdAt'],  // admin +/- points (top reel, mistakes…)
  CallLog:    ['id','date','time','staffId','phone','outcome'],   // sales staff tap Called / No answer / Not interested on their 📞 Call first list
  AdSpend:    ['date','amount','note'],   // Meta ad spend per day (owner only) — split over sales staff by their leads in the Leads tab
  Content:    ['id','date','title','type','who','notes','script','shoot','edit','posted','updatedAt'],   // content calendar: one row per planned post; each stage = "NAME · yyyy-MM-dd HH:mm" when done
  CashSplit:  ['id','date','amt','cod','cx','mode','B','C','D','E','F','by','createdAt']   // daily money split: amount received in A · Sales → B Stock, C Salary, D Ads, E Common, F Gold loan
};
/* daily work items. category = a staff category (Media, Production, Office) OR one staff id (e.g. jaseera).
   kind: count = a number, yesno = done / not done, colours = colour + how many, items = fixed list + how many, text = short note */
var TASK_SEED = [
  // Jaseera — printing production
  ['orders-received','Printing','ORDERS RECEIVED TODAY','count',''],
  ['printed-items','Printing','PRINTED (BY PRODUCT)','items','PHR:PREMIUM HALF ROMBER,PFR:PREMIUM FULL ROMBER,PPR:PREMIUM PANT ROMBER,AFR:AFFORDABLE FULL ROMBER,AHR:AFFORDABLE HALF ROMBER,T SHIRT,TURKEY,CAP'],
  ['printed-orders','Printing','PRINTED ORDER NOs','text',''],
  ['reprint','Printing','REPRINT (ORDER NOs)','text',''],
  ['washing','Printing','WASHING','count',''],
  ['balance-printing','Printing','BALANCE ORDERS FOR PRINTING','count',''],
  ['damage','Printing','DAMAGE','count',''],
  ['print-remarks','Printing','REMARKS','text',''],
  // Rahila — accessories (add-ons) and design (taken over from Hiba, Oct 2026)
  ['bows','rahila','BOWS','colours',''],['leg-socks','rahila','LEG SOCKS','count',''],['hair-bows','rahila','HAIR BOWS','count',''],
  ['boots','rahila','BOOTS','count',''],['mittens','rahila','MITTENS','count',''],['designs','rahila','DESIGNS DONE','count',''],
  // Media
  ['video-editing','Media','VIDEO EDITING','count',''],['reels','Media','REELS UPLOADING','count',''],['stories','Media','STORIES UPLOADING','yesno',''],
  ['shooting','Media','SHOOTING','count',''],['printing','Media','PRINTING','count',''],['ch-couplo','Media','COUPLO CHANNEL','yesno',''],
  ['ch-print-trend','Media','PRINT AND TREND CHANNEL','yesno',''],['ch-photos','Media','PHOTOS CHANNEL','yesno','']
];
var KINDS = ['count', 'yesno', 'colours', 'items', 'text'];
/* starter product list (admin can edit in the app: Admin → Products) */
var PRODUCT_SEED = [
  ['FULL ROMBER','premium',''],['HALF ROMBER','premium',''],['PANT TYPE ROMBER','premium',''],
  ['SKIRTS','premium',''],['CODSET','premium',''],['T SHIRT','premium',''],
  ['FULL ROMBER','affordable',''],['HALF ROMBER','affordable',''],['CODSET','affordable','']
];

/* ---------- one-time setup ---------- */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SHEETS).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    sh.getRange(1, 1, sh.getMaxRows(), SHEETS[name].length).setNumberFormat('@'); // keep times/dates as text
    sh.getRange(1, 1, 1, SHEETS[name].length).setValues([SHEETS[name]]).setFontWeight('bold');
    sh.setFrozenRows(1);
  });
  var def = ss.getSheetByName('Sheet1'); if (def && ss.getSheets().length > 1) ss.deleteSheet(def);
  var set = ss.getSheetByName('Settings'), have = {};
  if (set.getLastRow() >= 2) set.getRange(2, 1, set.getLastRow() - 1, 1).getValues().forEach(function (r) { have[r[0]] = 1; });
  [['lateAfter', '09:40'], ['minHours', '8'], ['reportOn', 'TRUE'], ['reportHour', '19'], ['reportEmail', Session.getEffectiveUser().getEmail()]].forEach(function (kv) { if (!have[kv[0]]) set.appendRow(kv); });
  var staff = ss.getSheetByName('Staff');
  if (staff.getLastRow() < 2) {
    staff.getRange(2, 1, 6, 8).setValues([
      ['vinaya','VINAYA','Sales','12000','','TRUE','TRUE','1'],
      ['rahila','RAHILA','Media','9000','','FALSE','TRUE','2'],
      ['hiba','HIBA','Production','8000','','FALSE','TRUE','3'],
      ['reshma','RESHMA','Sales','7000','','TRUE','TRUE','4'],
      ['jaseera','JASEERA','Production','9000','','FALSE','TRUE','5'],
      ['mashida','MASHIDA','Office','7000','','FALSE','TRUE','6']
    ]);
  }
  // Fida (sales) — added once if missing
  if (!rows_('Staff').some(function (r) { return r.id === 'fida'; }))
    staff.getRange(staff.getLastRow() + 1, 1, 1, 9).setNumberFormat('@').setValues([['fida', 'FIDA', 'Sales', '', '1234', 'TRUE', 'TRUE', '7', 'couplodesign@gmail.com']]);
  forget_('Staff');
  // fill staff emails the owner gave (only where empty)
  var EMAILS = { VINAYA: 'vinayacouplo@gmail.com', RESHMA: 'reshmacouplo@gmail.com', RAHILA: 'rahilacouplo@gmail.com',
                 JASEERA: 'jaseeracouplo@gmail.com', FIDA: 'couplodesign@gmail.com' };
  rows_('Staff').forEach(function (r) {
    var e = EMAILS[String(r.name).trim().toUpperCase()];
    if (e && !r.email) staff.getRange(r._row, 9).setValue(e);
    var fix = { RAHILA: 'Media', HIBA: 'Regular', JASEERA: 'Printing' }[String(r.name).trim().toUpperCase()];
    if (fix && !bool_(r.sales) && ['', 'office', 'tele caller'].indexOf(String(r.role).trim().toLowerCase()) >= 0) r.role = fix; // owner's categories
    staff.getRange(r._row, 3).setValue(cats_(r.role, bool_(r.sales)).join(',')); // fixed categories: Sales / Office / Media / Printing / Add-ons / Regular
    if (!r.pin) staff.getRange(r._row, 5).setNumberFormat('@').setValue('1234'); // default PIN, staff can change it
  });
  var prod = ss.getSheetByName('Products');
  if (prod.getLastRow() < 2) PRODUCT_SEED.forEach(function (x, i) {
    upsert_('Products', { id: (x[1] === 'affordable' ? 'a-' : 'p-') + x[0].toLowerCase().replace(/[^a-z0-9]+/g, '-'), name: x[0], type: x[1], price: x[2], active: 'TRUE', order: i + 1 });
  });
  // work list — version 2 (printing for Jaseera, accessories for Hiba). Runs once; later changes in the app are kept.
  if (setting_('tasksVersion') !== '3') {
    TASK_SEED.forEach(function (x, i) { upsert_('Tasks', { id: x[0], category: x[1], name: x[2], kind: x[3], order: i + 1, active: 'TRUE', options: x[4] }); });
    upsert_('Settings', { key: 'tasksVersion', value: '3' });
  }
  // old daily work from the media and printing sheets (Sep 1 – Oct 8) — only rows not already in the sheet
  if (setting_('workSeed') !== '2') {
    var WORK_SEED = [["2026-10-01","hiba","bows","{\"NAVY BLUE\":6,\"RED\":2,\"BLUE\":7,\"GOLD\":1}"],["2026-10-01","rahila","video-editing","1"],["2026-10-01","rahila","stories","TRUE"],["2026-10-01","rahila","reels","1"],["2026-10-01","rahila","printing","3"],["2026-10-01","rahila","ch-couplo","TRUE"],["2026-10-01","rahila","ch-print-trend","TRUE"],["2026-10-01","rahila","ch-photos","TRUE"],["2026-10-02","hiba","bows","{\"NAVY BLUE\":1,\"GOLD\":6}"],["2026-10-02","rahila","video-editing","4"],["2026-10-02","rahila","stories","TRUE"],["2026-10-02","rahila","reels","1"],["2026-10-02","rahila","printing","3"],["2026-10-02","rahila","ch-couplo","TRUE"],["2026-10-02","rahila","ch-print-trend","TRUE"],["2026-10-02","rahila","ch-photos","TRUE"],["2026-10-03","hiba","bows","{\"RED\":1,\"GOLD\":1,\"PINK\":6}"],["2026-10-03","rahila","video-editing","4"],["2026-10-03","rahila","stories","TRUE"],["2026-10-03","rahila","reels","1"],["2026-10-03","rahila","printing","3"],["2026-10-03","rahila","ch-couplo","TRUE"],["2026-10-03","rahila","ch-print-trend","TRUE"],["2026-10-03","rahila","ch-photos","TRUE"],["2026-10-05","hiba","leg-socks","1"],["2026-10-05","hiba","hair-bows","2"],["2026-10-05","hiba","bows","{\"RED\":7,\"BROWN\":4,\"PEPSI BLUE\":7}"],["2026-10-05","rahila","stories","TRUE"],["2026-10-05","rahila","printing","3"],["2026-10-05","rahila","ch-couplo","TRUE"],["2026-10-05","rahila","ch-print-trend","TRUE"],["2026-10-05","rahila","ch-photos","TRUE"],["2026-10-06","hiba","bows","{\"PEPSI BLUE\":1,\"BLUE\":4,\"CARBON\":1,\"RED\":4,\"BROWN\":3}"],["2026-10-06","rahila","video-editing","1"],["2026-10-06","rahila","stories","TRUE"],["2026-10-06","rahila","reels","1"],["2026-10-06","rahila","printing","2"],["2026-10-06","rahila","ch-couplo","TRUE"],["2026-10-06","rahila","ch-print-trend","TRUE"],["2026-10-06","rahila","ch-photos","TRUE"],["2026-10-07","hiba","leg-socks","3"],["2026-10-07","hiba","bows","{\"RED\":6,\"CARBON\":10,\"GOLD\":5,\"PINK\":10}"],["2026-10-07","rahila","video-editing","2"],["2026-10-07","rahila","stories","TRUE"],["2026-10-07","rahila","reels","1"],["2026-10-07","rahila","printing","2"],["2026-10-07","rahila","ch-couplo","TRUE"],["2026-10-07","rahila","ch-print-trend","TRUE"],["2026-10-07","rahila","ch-photos","TRUE"],["2026-10-08","hiba","leg-socks","2"],["2026-10-08","hiba","bows","{\"BLACK\":6,\"BLUE\":4,\"GREEN\":1,\"GOLD\":22,\"PINK\":3}"],["2026-10-08","rahila","video-editing","2"],["2026-10-08","rahila","stories","TRUE"],["2026-10-08","rahila","reels","1"],["2026-10-08","rahila","printing","1"],["2026-10-08","rahila","ch-couplo","TRUE"],["2026-10-08","rahila","ch-print-trend","TRUE"],["2026-10-08","rahila","ch-photos","TRUE"],["2026-09-01","jaseera","printed-items","{\"PHR\":2,\"PFR\":3,\"PPR\":2,\"AFR\":4}"],["2026-09-01","jaseera","printed-orders","VAG91, VAG90, VAG92, SP1A, SP1B, PSEP 1, AAG 25, BSEP1, VSEP1, VSEP 2, VSEP3"],["2026-09-02","jaseera","printed-items","{\"PHR\":1,\"PFR\":1,\"AFR\":2}"],["2026-09-02","jaseera","printed-orders","SP2, RSE1, VSEP4, BAG 23"],["2026-09-03","jaseera","printed-items","{\"PHR\":4,\"PFR\":2,\"PPR\":2,\"AFR\":2,\"AHR\":2}"],["2026-09-03","jaseera","printed-orders","VSEP6, NSP1, SP3, SP4, VSEP5, PSEP 2, VSEP 8, VSEP 12, BSP 3, VSEP7, PSEP3, VSEP13"],["2026-09-04","jaseera","printed-items","{\"PHR\":1,\"PFR\":2,\"AFR\":1,\"AHR\":2}"],["2026-09-04","jaseera","printed-orders","VSEP15, VSEP16, PSEP4, VSEP14, SP5, PSEP5"],["2026-09-05","jaseera","printed-items","{\"PHR\":3,\"PFR\":4,\"PPR\":3,\"AFR\":2,\"AHR\":2,\"CAP\":1}"],["2026-09-05","jaseera","printed-orders","VSEP18, VSEP9, VSEP21, SP6, VSEP10, BSP2, VSEP20, PSEP6, BSP4, PSEP7, VSEP19, VSEP23, VSEP22, BSP5, BSP6"],["2026-09-07","jaseera","printed-items","{\"PHR\":1,\"PFR\":2,\"PPR\":3,\"AFR\":6,\"T SHIRT\":2}"],["2026-09-07","jaseera","printed-orders","PSEP9, SP7, VSEP26, VSEP25, PSEP8, BSP7, RSP2, VSEP27, VSEP28, VSEP30, VSEP31, PSEP 11, PSEP10"],["2026-09-08","jaseera","printed-items","{\"PHR\":2,\"PFR\":3,\"PPR\":4,\"AFR\":1,\"AHR\":1,\"T SHIRT\":1}"],["2026-09-08","jaseera","printed-orders","VSEP11, VSEP35, VSEP32, VSEP33, VSEP37, BSP8, VSEP34, VSEP 36, PSEP 12, BSP9, RSP3A, RSP3 B"],["2026-09-09","jaseera","printed-items","{\"PPR\":3,\"AFR\":4,\"AHR\":2}"],["2026-09-09","jaseera","printed-orders","PSEP13, VSEP24, VSEP39, RSP4 A, RSP 4B, PSEP14, PSEP15, VSEP38A, VSEP38B"],["2026-09-10","jaseera","printed-items","{\"PHR\":3,\"PPR\":1,\"AHR\":1}"],["2026-09-10","jaseera","printed-orders","VSEP40, PSEP16, VSEP 42, BSP10, VSEP41"],["2026-09-11","jaseera","printed-items","{\"PHR\":1,\"PFR\":2,\"T SHIRT\":1}"],["2026-09-11","jaseera","printed-orders","VSEP45, VSEP46 A, VSEP46 B, VSE P47"],["2026-09-12","jaseera","printed-items","{\"PHR\":2,\"PFR\":1,\"PPR\":3,\"AHR\":1}"],["2026-09-12","jaseera","printed-orders","RSP5, VSEP49, VSEP48, BSP13, VSEP51, BSP14, BSP11"],["2026-09-14","jaseera","printed-items","{\"PFR\":4,\"PPR\":2,\"AHR\":1}"],["2026-09-14","jaseera","printed-orders","BSP15, RSP7, VSEP44, VSEP50, BSP17, VSEP52, BSP16"],["2026-09-15","jaseera","printed-items","{\"PFR\":3,\"AFR\":2,\"T SHIRT\":1}"],["2026-09-15","jaseera","printed-orders","VSEP 54 A, VSEP 54 B, VSEP55, BSP12, PSEP A, PSEP B"],["2026-09-16","jaseera","printed-items","{\"PHR\":4,\"PFR\":3,\"PPR\":1,\"AFR\":3,\"AHR\":2}"],["2026-09-16","jaseera","printed-orders","VSEP 59, SP8, RSP 8, VSEP 56, RSP9, BSP19, SBSP20, VSEP57, BSP18, PSEP18, VSEP61, VSEP60, PSEP19"],["2026-09-17","jaseera","printed-items","{\"PHR\":2,\"PFR\":2,\"AFR\":2,\"AHR\":2,\"T SHIRT\":1}"],["2026-09-17","jaseera","printed-orders","SP10, VSEP64, SP9, VSEP63, SP11, VSEP58, VSEP62, NSP2, SP12"],["2026-09-18","jaseera","printed-items","{\"PHR\":1,\"PPR\":1,\"AHR\":2}"],["2026-09-18","jaseera","printed-orders","PSEP20, BSP21, BSP22, SP13"],["2026-09-21","jaseera","printed-orders","RSP10A, RSP10B, BSP23, BSP24, VSEP65, PSEP23, PSEP22"],["2026-09-22","jaseera","printed-orders","SP15, SP14, VSEP66, RSP11, BSP30, VSEP67, BSP26, BSP35"],["2026-09-23","jaseera","printed-orders","VSP69, VSEP68, BSP31, PSEP25, PSEP70"],["2026-09-24","jaseera","printed-items","{\"PFR\":2,\"PPR\":4,\"AFR\":2,\"AHR\":1}"],["2026-09-24","jaseera","printed-orders","SP16, BSP 34, RSP 12, RSP 13, BSP 33, VSEP75, VDEP71, VSEP73, VSEP72"],["2026-09-25","jaseera","printed-items","{\"PHR\":2,\"PPR\":4,\"AFR\":2,\"AHR\":1}"],["2026-09-25","jaseera","printed-orders","VSEP 74, BSP35, BSP 28, PSEP27, BSP29, RSP14, BSP 37, VSEP76, BSP 38"],["2026-09-26","jaseera","printed-items","{\"PFR\":2,\"PPR\":1,\"AFR\":3}"],["2026-09-26","jaseera","printed-orders","BSP40, VSEP80, PSEP28, NSP5, RSP15, PSEP26"],["2026-09-28","jaseera","printed-items","{\"PHR\":4,\"PFR\":1,\"AHR\":1}"],["2026-09-28","jaseera","printed-orders","BSP41, BSP42, VSEP81, VSEP78, VSEP82, PSEP29"],["2026-09-29","jaseera","printed-items","{\"PHR\":3,\"PFR\":1,\"PPR\":4,\"T SHIRT\":2}"],["2026-09-29","jaseera","printed-orders","VSEP 79, BSP45, VSEP 84, BSP47, BSP43, VSEP86, VSEP77, VSEP88 A, VSEP88 B, VSEP87"],["2026-09-30","jaseera","printed-orders","SP18, SP19, VSEP90, VSEP92, PVSEP32"],["2026-10-01","jaseera","printed-items","{\"PHR\":2,\"PFR\":2,\"AFR\":3}"],["2026-10-01","jaseera","printed-orders","SP17, PSEP31, VSEP 91, BOC 1, BOC 2, PSEP30, VOC 1"],["2026-10-02","jaseera","printed-items","{\"PFR\":1,\"PPR\":1,\"AHR\":2,\"T SHIRT\":3}"],["2026-10-02","jaseera","printed-orders","VSEP83, PSEP33, BOC 3, AOC 01 A, AOC 01 B, AOC 01 C, AOC 01 D"],["2026-10-03","jaseera","printed-items","{\"PHR\":2,\"PFR\":2,\"PPR\":1,\"AFR\":2}"],["2026-10-03","jaseera","printed-orders","POC01, NOC1, NSP8, POC 2, BOC 4, BOC 5, NSP6, POC 2"],["2026-10-03","jaseera","print-remarks","OVER PRINTED  CAP"],["2026-10-05","jaseera","printed-orders","BOC8, VOC 6, ROC 3, VSEP83"],["2026-10-05","jaseera","reprint","VSEP91"],["2026-10-06","jaseera","printed-items","{\"PHR\":1,\"PFR\":3,\"PPR\":2,\"AFR\":4}"],["2026-10-06","jaseera","printed-orders","ROC 3, ROC2, POC4, VOC 5, NSP7, OC3, VOC4, BOC9, SP20, VOC 7, POC5"],["2026-10-06","jaseera","print-remarks","CHANGE IN PRODUCT"],["2026-10-07","jaseera","printed-items","{\"PHR\":3,\"PFR\":2,\"PPR\":3,\"AFR\":1,\"AHR\":2,\"T SHIRT\":2}"],["2026-10-07","jaseera","printed-orders","POC4, VOC9, VOC 8A, VOC8B, VOC8C, BOC7, PVOC 7, BOC12, POC6, BOC11, VOC12, BOC10, VOC10"],["2026-10-07","jaseera","print-remarks","CHANGE IN PRODUCT"],["2026-10-08","jaseera","printed-items","{\"PFR\":2,\"PPR\":3,\"AFR\":1,\"AHR\":2,\"T SHIRT\":1}"],["2026-10-08","jaseera","printed-orders","OC4, BOC13, POC8, BOC14, BOC15, VOC13, OC2, OLD OREDER HAJARA, VOC14"],["2026-10-08","jaseera","print-remarks","CHANGE IN PRODUCT"]];
    var wk = ss.getSheetByName('Work'), haveW = {};
    rows_('Work').forEach(function (r) { haveW[r.key] = 1; });
    var add = WORK_SEED.filter(function (r) { return !haveW[r[0] + '__' + r[1] + '__' + r[2]]; })
      .map(function (r) { return [r[0] + '__' + r[1] + '__' + r[2], r[0], r[1], r[2], r[3], r[0] + ' 18:00']; });
    if (add.length) wk.getRange(wk.getLastRow() + 1, 1, add.length, 6).setNumberFormat('@').setValues(add);
    upsert_('Settings', { key: 'workSeed', value: '2' });
  }
  // prices are not used any more
  var pr2 = ss.getSheetByName('Products'); if (pr2.getLastRow() >= 2) pr2.getRange(2, 4, pr2.getLastRow() - 1, 1).clearContent();
  MEMO_ = {}; // setup wrote straight into the sheets above
  migrate_();
  MailApp.getRemainingDailyQuota(); // asks for e-mail permission once, so slips can be e-mailed
  scheduleReport_();
}

/* ---------- daily report e-mail ---------- */
function scheduleReport_() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'dailyReport') ScriptApp.deleteTrigger(t); });
  if (String(setting_('reportOn')).toUpperCase() !== 'FALSE')
    ScriptApp.newTrigger('dailyReport').timeBased().atHour(Number(setting_('reportHour') || 19)).everyDays(1).inTimezone(TZ).create();
}
function dailyReport(forceDate) {
  var n = now_(), day = typeof forceDate === 'string' ? forceDate : n.date, month = day.slice(0, 7);
  var to = setting_('reportEmail'); if (!to) return { ok: false, error: 'No report e-mail set' };
  var staff = staffList_(), byId = {}; staff.forEach(function (s) { byId[s.id] = s; });
  var att = rows_('Attendance').filter(function (r) { return r.date === day; });
  var attBy = {}; att.forEach(function (r) { attBy[r.staffId] = r; });
  var orders = rows_('Orders'), today = orders.filter(function (o) { return o.date === day; }),
      mtd = orders.filter(function (o) { return o.date.indexOf(month) === 0 && o.date <= day; });
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); };
  var rs = function (v) { return 'Rs. ' + Math.round(v || 0).toLocaleString('en-IN'); };
  var td = 'style="padding:6px 10px;border-bottom:1px solid #eee"', th = 'style="padding:6px 10px;background:#f3ebf3;color:#511F52;text-align:left"';
  var table = function (head, rows) { return '<table style="border-collapse:collapse;font-size:13px;margin:6px 0 18px">' + '<tr>' + head.map(function (h) { return '<th ' + th + '>' + h + '</th>'; }).join('') + '</tr>' +
    (rows.length ? rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td ' + td + '>' + c + '</td>'; }).join('') + '</tr>'; }).join('') : '<tr><td ' + td + ' colspan="' + head.length + '">None</td></tr>') + '</table>'; };
  // attendance
  var active = staff.filter(function (s) { return s.active; }), attRows = [], notIn = [];
  active.forEach(function (s) {
    var r = attBy[s.id];
    if (!r) { notIn.push(esc(s.name)); return; }
    var st = r.status === 'leave' ? 'Leave' : r.status === 'wfh' ? 'Work from home' : (r.in || '?') + ' – ' + (r.out || 'no OUT');
    var why = [r.lateReason ? 'Late: ' + esc(r.lateReason) : '', r.earlyReason ? 'Early: ' + esc(r.earlyReason) : '', esc(r.note)].filter(String).join('<br>');
    attRows.push([esc(s.name), st, why]);
  });
  // orders by staff
  var sumBy = function (list) { var g = {}; list.forEach(function (o) { var k = o.staffId; g[k] = g[k] || { n: 0, p: 0, a: 0, amt: 0 }; g[k].n++; o.type === 'affordable' ? g[k].a++ : g[k].p++; g[k].amt += Number(o.amount) || 0; }); return g; };
  var gT = sumBy(today), gM = sumBy(mtd);
  var salesRows = staff.filter(function (s) { return s.sales || gT[s.id] || gM[s.id]; }).map(function (s) {
    var t = gT[s.id] || { n: 0, p: 0, a: 0, amt: 0 }, m = gM[s.id] || { n: 0, amt: 0 };
    return [esc(s.name), t.n, t.p, t.a, rs(t.amt), m.n, rs(m.amt)]; });
  var tot = today.reduce(function (t, o) { return t + (Number(o.amount) || 0); }, 0), totM = mtd.reduce(function (t, o) { return t + (Number(o.amount) || 0); }, 0);
  var topOf = function (key) { var g = {}; var src = key === 'product' ? [].concat.apply([], today.map(orderItems_)) : today;
    src.forEach(function (o) { var k = o[key] || '—'; g[k] = (g[k] || 0) + (key === 'product' ? (Number(o.qty) || 1) : 1); }); return Object.keys(g).sort(function (a, b) { return g[b] - g[a]; }).slice(0, 8).map(function (k) { return [esc(k), g[k]]; }); };
  // daily work (media / production)
  var tasks = {}; taskList_().forEach(function (t) { tasks[t.id] = t; });
  var wb = {}; workRows_(day.slice(0, 7)).filter(function (w) { return w.date === day; }).forEach(function (w) { (wb[w.staffId] = wb[w.staffId] || []).push(w); });
  var workRows = Object.keys(wb).map(function (sid) {
    var txt = wb[sid].map(function (w) { var t = tasks[w.taskId] || { name: w.taskId, kind: 'count' };
      if (t.kind === 'yesno') return esc(t.name) + ': ' + (w.value === 'TRUE' ? 'Done' : 'Not done');
      if (t.kind === 'text') return esc(t.name) + ': ' + esc(w.value);
      var lab = {}; String(t.options || '').split(',').forEach(function (x) { var q = x.split(':'); lab[q[0].trim().toUpperCase()] = (q[1] || q[0]).trim(); });
      if (t.kind === 'colours' || t.kind === 'items') { var o = JSON.parse(w.value || '{}'), tot = 0, parts = Object.keys(o).map(function (c) { tot += o[c]; return esc(lab[c] || c) + ' ' + o[c]; }); return '<b>' + esc(t.name) + ' ' + tot + '</b> (' + parts.join(', ') + ')'; }
      return esc(t.name) + ': <b>' + esc(w.value) + '</b>'; }).join('<br>');
    return [esc((byId[sid] || {}).name || sid), txt]; });
  var html = '<div style="font-family:Arial,sans-serif;color:#1c2630;max-width:720px">' +
    '<div style="background:#511F52;color:#fff;padding:16px 20px;border-radius:10px 10px 0 0"><b style="font-size:18px">COUPLO DESIGN STUDIO</b><br>Daily report · ' + day + '</div><div style="padding:16px 4px">' +
    '<p style="font-size:15px"><b>' + today.length + '</b> orders today · <b>' + rs(tot) + '</b> &nbsp;|&nbsp; This month: <b>' + mtd.length + '</b> orders · <b>' + rs(totM) + '</b></p>' +
    '<h3 style="color:#511F52">Sales staff</h3>' + table(['Staff', 'Orders today', 'Premium', 'Affordable', 'Sales today', 'Orders this month', 'Sales this month'], salesRows) +
    '<h3 style="color:#511F52">Today\'s products</h3>' + table(['Product', 'Orders'], topOf('product')) +
    '<h3 style="color:#511F52">Today\'s districts</h3>' + table(['District', 'Orders'], topOf('district')) +
    '<h3 style="color:#511F52">Daily work (printing, accessories, media)</h3>' + table(['Staff', 'Work done'], workRows) +
    editLogHtml_(day, esc, table) +
    '<h3 style="color:#511F52">Attendance</h3>' + (notIn.length ? '<p style="color:#9a5b00"><b>No attendance:</b> ' + notIn.join(', ') + '</p>' : '') + table(['Staff', 'In – Out', 'Reasons / notes'], attRows) +
    '<p style="color:#888;font-size:12px">Sent automatically by the Couplo Attendance app. Change the time or turn this off in Admin → Staff → Daily report.</p></div></div>';
  MailApp.sendEmail({ to: to, subject: 'Couplo daily report · ' + day + ' · ' + today.length + ' orders · ' + rs(tot), htmlBody: html, name: 'Couplo Attendance' });
  return { ok: true, to: to };
}

/* ---------- edit log: every admin change to attendance is written to the EditLog sheet and e-mailed
   straight away to the owner (the Google account this script runs as — it cannot be changed from the app) ---------- */
function attText_(r) {
  if (!r) return 'nothing';
  if (r.status === 'leave') return 'Leave' + (r.note ? ' (' + r.note + ')' : '');
  if (r.status === 'wfh') return 'Work from home' + (r.note ? ' (' + r.note + ')' : '');
  return 'IN ' + (r.in || '?') + ' – OUT ' + (r.out || 'none') + [r.lateReason ? ' · late: ' + r.lateReason : '', r.earlyReason ? ' · early: ' + r.earlyReason : '', r.note ? ' · note: ' + r.note : ''].join('');
}
function logEdit_(action, staffId, date, before, after) {
  if (before === after && action.indexOf('changed') > 0) return; // saved without changing anything
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('EditLog');
    if (!sh) { sh = ss.insertSheet('EditLog'); sh.getRange(1, 1, 1, SHEETS.EditLog.length).setValues([SHEETS.EditLog]).setFontWeight('bold'); sh.setFrozenRows(1); }
    var who = staffId ? ((staffList_().filter(function (x) { return x.id === staffId; })[0] || {}).name || staffId) : '';
    var t = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm');
    sh.getRange(sh.getLastRow() + 1, 1, 1, 6).setNumberFormat('@').setValues([[t, action, who, date || '', before || '', after || '']]);
    var owner = Session.getEffectiveUser().getEmail();
    if (owner) MailApp.sendEmail({ to: owner, name: 'Couplo Attendance', subject: 'Attendance edit: ' + action + (who ? ' · ' + who : '') + (date ? ' · ' + date : ''),
      htmlBody: '<div style="font-family:Arial,sans-serif;font-size:14px;color:#1c2630"><b>' + action + '</b> in the admin panel at ' + t + '<br><br>' +
        (who ? 'Staff: <b>' + who + '</b><br>' : '') + (date ? 'Day: <b>' + date + '</b><br>' : '') +
        (before ? 'Before: ' + before + '<br>' : '') + (after ? 'After: <b>' + after + '</b><br>' : '') +
        '<br><span style="color:#888;font-size:12px">Every attendance change is also kept in the EditLog sheet of the attendance Google Sheet.</span></div>' });
  } catch (e) { /* never block the save because of the log */ }
}
function editLogHtml_(day, esc, table) {
  var sh = sh_('EditLog'); if (!sh || sh.getLastRow() < 2) return '';
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 6).getDisplayValues().filter(function (r) { return String(r[0]).indexOf(day) === 0; });
  if (!rows.length) return '';
  return '<h3 style="color:#b42318">Changes made in the admin panel today (' + rows.length + ')</h3>' +
    table(['Time', 'Change', 'Staff', 'Day', 'Before', 'After'], rows.map(function (r) { return [esc(r[0].slice(11)), esc(r[1]), esc(r[2]), esc(r[3]), esc(r[4]), '<b>' + esc(r[5]) + '</b>']; }));
}

/* ---------- helpers ---------- */
function sh_(name) { return SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name); }
function str_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, v.getFullYear() < 1900 ? 'HH:mm' : 'yyyy-MM-dd');
  return v == null ? '' : String(v);
}
/* SPEED: each sheet is read at most once per request (MEMO_), and writes keep that copy up to date,
   so a request never reads the same sheet again and again. */
var MEMO_ = {};
function forget_(name) { delete MEMO_[name]; }
function rowObj_(cols, r, row) { var o = { _row: row }; cols.forEach(function (c, j) { o[c] = str_(r[j]); }); return o; }
function rows_(name) {
  if (MEMO_[name]) return MEMO_[name];
  var sh = sh_(name), cols = SHEETS[name], n = sh.getLastRow();
  if (n < 2) return (MEMO_[name] = []);
  return (MEMO_[name] = sh.getRange(2, 1, n - 1, cols.length).getValues().map(function (r, i) { return rowObj_(cols, r, i + 2); }));
}
/* only the last `count` rows — enough for "today" on the check-in screen without reading the whole year */
function rowsTail_(name, count) {
  if (MEMO_[name]) return MEMO_[name].slice(-count);
  var sh = sh_(name), cols = SHEETS[name], n = sh.getLastRow();
  if (n < 2) return [];
  var from = Math.max(2, n - count + 1);
  return sh.getRange(from, 1, n - from + 1, cols.length).getValues().map(function (r, i) { return rowObj_(cols, r, from + i); });
}
/* finds one row by its key (first column) without reading the whole sheet */
function findRow_(name, key) {
  var cols = SHEETS[name], list = MEMO_[name], i;
  if (list) { for (i = 0; i < list.length; i++) if (list[i][cols[0]] === key) return list[i]; return null; }
  var sh = sh_(name), n = sh.getLastRow();
  if (n < 2 || key === '' || key == null) return null;
  var cells = sh.getRange(2, 1, n - 1, 1).createTextFinder(String(key)).matchEntireCell(true).matchCase(true).findAll();
  for (i = 0; i < cells.length; i++) {
    var row = cells[i].getRow(), o = rowObj_(cols, sh.getRange(row, 1, 1, cols.length).getValues()[0], row);
    if (o[cols[0]] === String(key)) return o;
  }
  return null;
}
function upsert_(name, obj) {
  var sh = sh_(name), cols = SHEETS[name], key = String(obj[cols[0]]);
  var found = findRow_(name, key);
  var vals = [cols.map(function (c) { return obj[c] == null ? '' : String(obj[c]); })];
  var row = found ? found._row : sh.getLastRow() + 1;
  if (found) sh.getRange(row, 1, 1, cols.length).setValues(vals);
  else sh.getRange(row, 1, 1, cols.length).setNumberFormat('@').setValues(vals);
  var list = MEMO_[name];
  if (list) { var o = rowObj_(cols, vals[0], row), at = found ? list.indexOf(found) : -1; if (at >= 0) list[at] = o; else list.push(o); }
}
/* One customer, one day = ONE order. Checked here, under the script lock, so a double tap on Save or slow internet can never add a second row.
   Same phone (last 10 digits) + same order date = the same order, whichever staff entered it. No phone: same staff, name, product and amount. */
function dupOrder_(o, date, staffId) {
  var ph = function (v) { var d = String(v || '').replace(/\D/g, ''); return d.length >= 7 ? d.slice(-10) : ''; };
  var nm = function (v) { return String(v || '').trim().toUpperCase(); }, p = ph(o.phone);
  return rows_('Orders').filter(function (x) {
    if (x.date !== date) return false;
    if (p) return ph(x.phone) === p;
    return !ph(x.phone) && nm(o.customer) !== '' && x.staffId === staffId && nm(x.customer) === nm(o.customer) && nm(x.product) === nm(o.product) && Number(x.amount) === Number(o.amount);
  })[0] || null;
}
function dupOrderMsg_(x, staffId) {
  var s = staffList_().filter(function (y) { return y.id === x.staffId; })[0], no = x.orderNo || 'this order';
  return 'Already saved as ' + no + (x.staffId !== staffId ? ' by ' + (s ? s.name : x.staffId) : '') + '. One customer, one day = one order. More products? Open ' + no + ', tap Edit and add the product there.';
}
function remove_(name, key) {
  var found = findRow_(name, key);
  if (found) { sh_(name).deleteRow(found._row); forget_(name); }
}
function holidays_() { try { return JSON.parse(setting_('holidays') || '{}') || {}; } catch (e) { return {}; } }
function setting_(k) { var r = rows_('Settings').filter(function (x) { return x.key === k; })[0]; return r ? r.value : ''; }
/* unlock requests: a sales staff asks admin to open older order dates; admin gets an e-mail with a one-tap Approve link */
function unlockReq_(id, n) { var v = setting_('unlockReq_' + id); if (!v) return null; try { var r = JSON.parse(v); return r.date === n.date ? r : null; } catch (e) { return null; } }
function unlockReqs_(n) { var o = {}; staffList_().filter(function (s) { return s.sales; }).forEach(function (s) { var r = unlockReq_(s.id, n); if (r && !unlocked_(s.id, n)) o[s.id] = { name: s.name, time: r.time, note: r.note || '' }; }); return o; }
function unlocked_(id, n) { return setting_('unlock_' + id) === n.date; } // admin unlock lasts only for the day it was given
function bool_(v) { return String(v).toUpperCase() === 'TRUE'; }
/* staff who left (Dec 2026): Settings "staffLeft" = {"staffId": "yyyy-MM-dd"} (last working day). Their data stays; they cannot log in after that day. */
function staffLeft_() { try { return JSON.parse(setting_('staffLeft') || '{}') || {}; } catch (e) { return {}; } }
function hasLeft_(s, today) { return !!(s && s.left && s.left < today); }
/* a request with a staff ID + PIN (check-in, own page, orders) from someone who has left */
function leftGuard_(b, n) {
  if (b.adminPin || b.pin == null || !b.staffId) return null;
  var k = String(b.staffId).trim().toLowerCase();
  var s = staffList_().filter(function (x) { return x.id.toLowerCase() === k || String(x.name).trim().toLowerCase() === k; })[0];
  return hasLeft_(s, n.date) ? { ok: false, error: 'This login is closed. Only current staff can log in.' } : null;
}
function staffList_() {
  var hm = staffHours_(), pc = staffPay_(), lf = staffLeft_();
  return rows_('Staff').map(function (s) {
    return { id: s.id, name: s.name, role: s.role, salary: Number(s.salary) || 0, pin: s.pin,
             sales: bool_(s.sales), active: s.active === '' ? true : bool_(s.active), left: lf[s.id] || '', order: s.order === '' ? null : Number(s.order), email: s.email || '',
             access: String(s.access || '').split(',').map(function (x) { return x.trim(); }).filter(String), hours: Number(hm[s.id]) || 0,
             payFixed: !!(pc[s.id] && pc[s.id].fixed), fixedFrom: (pc[s.id] && pc[s.id].from) || '', fixedTo: (pc[s.id] && pc[s.id].to) || '', allowanceName: (pc[s.id] && pc[s.id].allowanceName) || '', allowHist: allowHist_(pc[s.id]) };
  });
}
/* pay setup per person (Settings → staffPay = {"staffId": {"fixed": true, "allowance": 3000, "allowanceName": "HR allowance"}}).
   fixed = full monthly salary whatever the attendance (e.g. work-from-home staff); allowance = fixed amount added every month on top */
/* fixed extra can change over time: [{from: '2026-11', amount: 3000}, {from: '2027-02', amount: 5000}] — each amount runs from its month until the next one */
function allowHist_(c) {
  if (!c) return [];
  var h = Array.isArray(c.allow) ? c.allow : (Number(c.allowance) > 0 ? [{ from: '2026-11', amount: Number(c.allowance) }] : []);
  return h.filter(function (x) { return /^\d{4}-\d{2}$/.test(String(x.from)); }).map(function (x) { return { from: String(x.from), amount: Math.max(0, Math.round(Number(x.amount) || 0)) }; })
    .sort(function (a, b) { return a.from < b.from ? -1 : 1; });
}
function staffPay_() { try { return JSON.parse(setting_('staffPay') || '{}') || {}; } catch (e) { return {}; } }
/* hours a day for one person when it differs from the office rule (Settings → staffHours = {"staffId": 9.5}). 0 = office rule */
function staffHours_() { try { return JSON.parse(setting_('staffHours') || '{}') || {}; } catch (e) { return {}; } }
function minHoursOf_(s) { return (s && Number(s.hours) > 0) ? Number(s.hours) : Number(setting_('minHours') || 8); }
/* Salman works 9:30 AM – 7:00 PM = 9.5 hours (Nov 2026). Runs once; later changes are made in Admin → Staff → Edit */
function hoursSetup_() {
  if (setting_('hoursVersion') === '1') return;
  var h = staffHours_();
  rows_('Staff').forEach(function (r) { if (String(r.name).trim().toLowerCase().indexOf('salman') === 0 && !h[r.id]) h[r.id] = 9.5; });
  upsert_('Settings', { key: 'staffHours', value: JSON.stringify(h) });
  upsert_('Settings', { key: 'hoursVersion', value: '1' });
}
/* Printing = printing production, Add-ons = bows / socks / boots…, HR = enters daily leads for sales staff, Regular = does every kind of work (attendance only, no work list) */
var CATS = ['Sales', 'Office', 'Media', 'Printing', 'Add-ons', 'HR', 'Design', 'Accounts', 'Regular'];
function cat_(role, sales) {
  if (sales) return 'Sales';
  var r = String(role || '').trim().toLowerCase();
  if (r === 'production') return 'Printing'; // old name
  for (var i = 1; i < CATS.length; i++) if (CATS[i].toLowerCase() === r) return CATS[i];
  return 'Office';
}
/* one person can have several categories, saved as "Media,Add-ons". Regular stands alone (attendance only). */
function cats_(role, sales) {
  var out = [];
  if (sales) out.push('Sales');
  String(role || '').split(',').forEach(function (x) { if (!String(x).trim() || String(x).trim().toLowerCase() === 'sales') return; var c = cat_(x, false); if (out.indexOf(c) < 0) out.push(c); });
  if (!out.length) out.push('Office');
  if (out.indexOf('Regular') >= 0) out = sales ? ['Sales'] : ['Regular'];
  return out;
}
function taskList_() {
  if (!sh_('Tasks')) return [];
  return rows_('Tasks').map(function (t) {
    return { id: t.id, category: t.category, name: t.name, kind: KINDS.indexOf(t.kind) >= 0 ? t.kind : 'count', options: t.options || '',
             order: t.order === '' ? 999 : Number(t.order), active: t.active === '' ? true : bool_(t.active) };
  }).sort(function (a, b) { return a.order - b.order; });
}
function workRows_(month, staffId) {
  if (!sh_('Work')) return [];
  return rows_('Work').filter(function (w) { return w.date.indexOf(month) === 0 && (!staffId || w.staffId === staffId); });
}
function cleanWorkValue_(kind, v) {
  if (kind === 'yesno') return v === true || v === 'TRUE' ? 'TRUE' : (v === false || v === 'FALSE' ? 'FALSE' : '');
  if (kind === 'text') return String(v == null ? '' : v).trim().slice(0, 500);
  if (kind === 'colours' || kind === 'items') {
    var o = {}, src = typeof v === 'string' ? (v ? JSON.parse(v) : {}) : (v || {});
    Object.keys(src).forEach(function (k) { var c = String(k).trim().toUpperCase(), q = Number(src[k]) || 0; if (c && q > 0) o[c] = (o[c] || 0) + q; });
    return Object.keys(o).length ? JSON.stringify(o) : '';
  }
  return v === '' || v == null || isNaN(Number(v)) ? '' : String(Number(v));
}
/* daily work: if REPRINT or DAMAGE is filled, REPRINT / DAMAGE REASON must be filled too. Returns an error text or '' */
function workReasonError_(items) {
  var v = {}; (items || []).forEach(function (it) { v[it.taskId] = it.value; });
  var reprint = String(v['reprint'] == null ? '' : v['reprint']).trim(), damage = Number(v['damage']) || 0;
  if (!(reprint || damage > 0) || !('reprint-reason' in v) && !taskList_().some(function (t) { return t.id === 'reprint-reason' && t.active; })) return '';
  return String(v['reprint-reason'] == null ? '' : v['reprint-reason']).trim().length < 10 ? 'Write the reason for the reprint / damage (which order and why)' : '';
}
function reasonSetup_() {
  if (setting_('reasonVersion') === '1') return;
  var tl = taskList_(), dmg = tl.filter(function (t) { return t.id === 'damage'; })[0];
  if (!tl.some(function (t) { return t.id === 'reprint-reason'; }))
    upsert_('Tasks', { id: 'reprint-reason', category: dmg ? dmg.category : 'Printing', name: 'REPRINT / DAMAGE REASON', kind: 'text', order: dmg ? Number(dmg.order) + 0.5 : 99, active: 'TRUE', options: '' });
  upsert_('Settings', { key: 'reasonVersion', value: '1' });
}
function saveWork_(staffId, date, items, n) {
  var tasks = {}; taskList_().forEach(function (t) { tasks[t.id] = t; });
  (items || []).forEach(function (it) {
    var t = tasks[it.taskId]; if (!t) return;
    var key = date + '__' + staffId + '__' + t.id, val = cleanWorkValue_(t.kind, it.value);
    if (val === '') remove_('Work', key);
    else upsert_('Work', { key: key, date: date, staffId: staffId, taskId: t.id, value: val, updatedAt: n.date + ' ' + n.time });
  });
}
function hrLeadsData_(month) { // sales staff + this month's lead rows + order counts, for the HR leads box
  var st = staffList_().filter(function (s) { return s.sales && s.active; })
    .sort(function (a, b) { return (a.order == null ? 999 : a.order) - (b.order == null ? 999 : b.order); })
    .map(function (s) { return { id: s.id, name: s.name }; });
  var orders = {}; rows_('Orders').forEach(function (o) { if (o.date.indexOf(month) === 0) { var k = o.date + '__' + o.staffId; orders[k] = (orders[k] || 0) + 1; } });
  return { staff: st, leads: rows_('Sales').filter(function (r) { return r.date.indexOf(month) === 0; }).map(function (r) { return { date: r.date, staffId: r.staffId, leads: Number(r.leads) || 0 }; }), orders: orders };
}
function productList_() {
  if (!sh_('Products')) return [];
  return rows_('Products').map(function (p) {
    return { id: p.id, name: p.name, type: p.type === 'affordable' ? 'affordable' : 'premium', price: Number(p.price) || 0,
             active: p.active === '' ? true : bool_(p.active), order: p.order === '' ? 999 : Number(p.order) };
  }).sort(function (a, b) { return a.order - b.order; });
}
function cleanOrder_(o) {
  o = o || {};
  var t = function (v) { return String(v == null ? '' : v).trim(); };
  var r = { type: t(o.type) === 'affordable' ? 'affordable' : 'premium', customer: t(o.customer).toUpperCase(),
    phone: phoneNorm_(o.phone), district: t(o.district).toUpperCase(), pincode: t(o.pincode).replace(/\D/g, '').slice(0, 6),
    product: t(o.product).toUpperCase(), qty: Number(o.qty) || 1, amount: Number(o.amount) || 0, note: t(o.note), items: '',
    payment: t(o.payment) === 'cod' || t(o.payment) === 'prepaid' ? t(o.payment) : '',   // Prepaid / COD from the order form
    discount: Math.max(0, Number(o.discount) || 0) || '', advance: Math.max(0, Number(o.advance) || 0) || '',
    crm: crmClean_(o.crm) };   // Dec 2026: discount (premium only) + advance received
  /* several products in one order: keep the list, and product / qty / amount become the joined name and the totals */
  var it = Array.isArray(o.items) ? o.items : [];
  if (typeof o.items === 'string') { try { it = JSON.parse(o.items || '[]'); } catch (e) { it = []; } }
  it = it.map(function (x) { var y = { product: t(x && x.product).toUpperCase(), qty: Math.max(1, Number(x && x.qty) || 1), amount: Number(x && x.amount) || 0 };
    var ty = t(x && x.type); if (ty === 'premium' || ty === 'affordable') y.type = ty; return y; })   // Premium + Affordable in ONE order: each line keeps its type
    .filter(function (x) { return x.product; });
  if (it.length > 1) {
    r.items = JSON.stringify(it);
    r.product = it.map(function (x) { return x.product; }).join(' + ');
    r.qty = it.reduce(function (a, x) { return a + x.qty; }, 0);
    r.amount = it.reduce(function (a, x) { return a + x.amount; }, 0);
  }
  ordersHeader_();
  return r;
}
/* Customer source (2 Jan 2027, in the "crm" column). The app looks the phone number up by itself in the Leadvyne leads sheet; staff never open the CRM.
   'crm' = the number is in the CRM. Not in the CRM → staff choose: insta, old, ref, direct, web, shop, 'other:<text>', or 'other_no:<number>' (chatted from
   another number, which must be in the CRM). Older marks: 'done' (staff said CRM updated), 'none' (staff said not in the CRM).
   New orders dated from CRM_FROM need it. Edits and older orders are never stopped. */
var CRM_FROM = '2027-01-01', CRM_SRC = { crm: 1, done: 1, none: 1, insta: 1, old: 1, ref: 1, direct: 1, web: 1, shop: 1 };
function crmClean_(v) {
  v = String(v == null ? '' : v).trim(); if (CRM_SRC[v]) return v;
  var m = v.match(/^other_no:(.*)$/); if (m) { var d = m[1].replace(/\D/g, ''); return d.length >= 10 && d.length <= 13 ? 'other_no:' + d : ''; }
  m = v.match(/^other:([\s\S]*)$/); if (m) { var x = m[1].replace(/\s+/g, ' ').trim().slice(0, 80); return x.length >= 3 ? 'other:' + x : ''; }
  return '';
}
function crmPhone_(v) { var d = String(v == null ? '' : v).replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : ''; }
/* one number in the Leadvyne leads sheet → { name, who, date } (newest row) or null. Found is kept 6 hours, not found only 1 minute (the lead may come in any time) */
function crmLook_(phone) {
  var p = crmPhone_(phone); if (!p) return null;
  var cache = CacheService.getScriptCache(), ck = 'crmf_' + p, hit = cache.get(ck);
  if (hit) return hit === '-' ? null : JSON.parse(hit);
  var sh = SpreadsheetApp.openById(LEAD_CRM_ID).getSheetByName('Sheet1'), last = sh.getLastRow(), w = sh.getLastColumn(), best = null;
  var head = sh.getRange(1, 1, 1, w).getValues()[0].map(function (h) { return String(h).trim().toLowerCase(); });
  var cP = head.indexOf('phone'), cN = head.indexOf('name'), cW = head.indexOf('assigned to'), cD = head.indexOf('date');
  if (cP < 0) throw new Error('CRM sheet: Phone column not found');
  if (last > 1) sh.getRange(2, cP + 1, last - 1, 1).createTextFinder(p).findAll().forEach(function (c) {
    var r = sh.getRange(c.getRow(), 1, 1, w).getValues()[0]; if (crmPhone_(r[cP]) !== p) return;
    var d = cD >= 0 ? r[cD] : ''; if (d && !(d instanceof Date)) d = new Date(String(d).trim().replace(' ', 'T'));
    var ds = d && !isNaN(d) ? Utilities.formatDate(d, TZ, 'yyyy-MM-dd') : '';
    if (!best || ds > best.date) best = { name: cN >= 0 ? String(r[cN] || '').slice(0, 60) : '', who: cW >= 0 ? String(r[cW] || '') : '', date: ds };
  });
  cache.put(ck, best ? JSON.stringify(best) : '-', best ? 21600 : 60);
  return best;
}
/* order form: is this number in the CRM, and did it order before? */
function crmFind_(phone, skipId) {
  var p = crmPhone_(phone); if (!p) return { ok: false, error: 'Type the full phone number' };
  var days = {}, last = '';
  rows_('Orders').forEach(function (o) { if (o.id !== skipId && crmPhone_(o.phone) === p && o.date) { days[o.date] = 1; if (o.date > last) last = o.date; } });
  return { ok: true, lead: crmLook_(p), old: Object.keys(days).length, oldLast: last };
}
/* sets o.crm from the real CRM sheet; gives back an error text when a NEW order still needs the staff's answer. If the CRM sheet cannot be read, the staff's answer is used */
function crmResolve_(o, date, isNew, old) {
  if (old && !o.crm) o.crm = old.crm || '';
  if (date < CRM_FROM) return '';
  if (old && o.crm === (old.crm || '') && crmPhone_(o.phone) === crmPhone_(old.phone)) return '';
  var ask = 'This number is not in the CRM. Choose where the customer came from. If you cannot see the choices, close the app fully and open it again.';
  var hit = null, read = true;
  try { hit = crmLook_(o.phone); } catch (e) { read = false; }
  if (hit) { o.crm = 'crm'; return ''; }
  if (!isNew) return '';
  if (!o.crm) return ask;
  if (!read) return '';
  if (o.crm === 'crm' || o.crm === 'done') return ask;
  if (o.crm.indexOf('other_no:') === 0) { var h2 = null; try { h2 = crmLook_(o.crm.slice(9)); } catch (e) { return ''; }
    if (!h2) return 'The other number is not in the CRM either. Check it, or choose where the customer came from.'; }
  return '';
}
/* one product line per entry — old orders have no items, so they give themselves back */
function orderItems_(o) {
  var it = []; try { it = JSON.parse(o.items || '[]'); } catch (e) {}
  if (!it || !it.length) return [{ product: o.product, qty: Number(o.qty) || 1, amount: Number(o.amount) || 0 }];
  return it;
}
/* adds any missing headings (items, designDoneAt, dispatchedAt, payment…) to the Orders sheet the first time they are needed */
function ordersHeader_() {
  var sh = sh_('Orders'), cols = SHEETS.Orders; if (!sh) return;
  var head = sh.getRange(1, 1, 1, cols.length).getValues()[0];
  cols.forEach(function (c, i) { if (!head[i]) sh.getRange(1, i + 1).setValue(c).setFontWeight('bold'); });
}
/* the Orders sheet must have a column for every field (delayNote was added Dec 2026) — runs once per new field */
function ordersColsFix_() {
  var need = String(SHEETS.Orders.length);
  if (setting_('ordersCols') === need) return;
  var sh = sh_('Orders'); if (!sh) return;
  var miss = SHEETS.Orders.length - sh.getMaxColumns();
  if (miss > 0) sh.insertColumnsAfter(sh.getMaxColumns(), miss);
  ordersHeader_();
  upsert_('Settings', { key: 'ordersCols', value: need });
}
/* delete every row of a sheet that matches — bottom first so row numbers stay right */
function deleteWhere_(name, fn) {
  if (!sh_(name)) return 0;
  var sh = sh_(name), hit = rows_(name).filter(fn).map(function (r) { return r._row; }).sort(function (a, b) { return b - a; });
  hit.forEach(function (row) { sh.deleteRow(row); });
  forget_(name);
  return hit.length;
}
/* one-time change (Oct 2026): Production split into Printing + Add-ons, Hiba becomes Regular, Hiba's work goes to Rahila */
function migrate_() {
  if (setting_('catVersion') === '1') return;
  var st = sh_('Staff');
  rows_('Staff').forEach(function (r) {
    if (r.id === 'hiba') st.getRange(r._row, 3).setValue('Regular'); // Hiba does every kind of work → attendance only
    else if (String(r.role).trim().toLowerCase() === 'production') st.getRange(r._row, 3).setValue('Printing');
  });
  var tk = sh_('Tasks');
  if (tk) rows_('Tasks').forEach(function (t) {
    if (t.category === 'hiba') tk.getRange(t._row, 2).setValue('rahila');
    else if (t.category === 'jaseera') tk.getRange(t._row, 2).setValue('Printing');
  });
  forget_('Staff'); forget_('Tasks');
  upsert_('Settings', { key: 'catVersion', value: '1' });
}
function now_() { var d = new Date(); return { date: Utilities.formatDate(d, TZ, 'yyyy-MM-dd'), time: Utilities.formatDate(d, TZ, 'HH:mm') }; }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ---------- API ---------- */
function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.state && (p.code || p.error)) return lvBack_(p); // Leadvyne sends the owner back here after Allow
  if (p.a === 'unlock') {
    var lock = LockService.getScriptLock(); lock.waitLock(25000);
    try {
      var n = now_(), r = unlockReq_(p.s, n), s = staffList_().filter(function (x) { return x.id === p.s; })[0];
      var msg;
      if (!s) msg = 'Staff not found.';
      else if (unlocked_(s.id, n)) msg = s.name + ' is already unlocked for today.';
      else if (!r || !p.t || r.token !== p.t) msg = 'This link is old or already used. Open the admin panel to unlock.';
      else { upsert_('Settings', { key: 'unlock_' + s.id, value: n.date }); upsert_('Settings', { key: 'unlockReq_' + s.id, value: '' }); msg = '✅ ' + s.name + ' can enter older orders (up to 4 days back) today. It locks again tomorrow.'; }
      return HtmlService.createHtmlOutput('<div style="font-family:Arial,sans-serif;font-size:20px;padding:40px;text-align:center">' + msg + '</div>').setTitle('Couplo unlock');
    } finally { lock.releaseLock(); }
  }
  return out_({ ok: true, app: 'couplo-attendance' });
}

/* actions that only read: they never wait in the queue, so the check-in screen refresh
   and reports don't slow down people who are saving */
var READ_ONLY = { ipPincode: 1, ipTariff: 1, logError: 1, publicTrack: 1, kiosk: 1, portalStaff: 1, salesStaff: 1, portalLogin: 1, myData: 1, staffLogin: 1, myOrders: 1, myCustomers: 1, myCallList: 1, adminCheck: 1, month: 1, allOrders: 1, leadMatch: 1, crmFind: 1, myCrmFind: 1, lvStatus: 1, lvStart: 1, lvSyncNow: 1, adSpendByAd: 1, crmCenter: 1, arenaMe: 1, arenaAdmin: 1, aiAsk: 1, opAlerts: 1 };
/* these only read unless b.set is sent, so looking at them does not hold up someone who is saving an order */
var READ_UNLESS_SET = { couriers: 1, planCfg: 1, dispatchDays: 1, reportSettings: 1 };
function onlyReads_(b) { return !!READ_ONLY[b.action] || (!!READ_UNLESS_SET[b.action] && !b.set) || (b.action === 'unlockDates' && !b.staffId); }
function doPost(e) {
  var lock = null;
  try {
    var b = JSON.parse(e.postData.contents || '{}');
    if (!onlyReads_(b)) { lock = LockService.getScriptLock(); lock.waitLock(25000); } // the admin's unlock check only reads
    return out_(handle_(b));
  } catch (err) {
    return out_({ ok: false, error: String(err && err.message || err) });
  } finally { try { if (lock) lock.releaseLock(); } catch (x) {} }
}

function handle_(b) {
  migrate_();
  arenaSetup_();
  accessSetup_();
  aiSetup_();
  reasonSetup_();
  hoursSetup_();
  ordersColsFix_();
  var n = now_();
  var lg = leftGuard_(b, n); if (lg) return lg;
  switch (b.action) {
    case 'kiosk': {
      var att = {};
      rowsTail_('Attendance', 400).forEach(function (r) { if (r.date === n.date) att[r.staffId] = r; });
      return { ok: true, today: n.date, time: n.time, lateAfter: setting_('lateAfter') || '09:40', minHours: Number(setting_('minHours') || 8),
        staff: staffList_().filter(function (s) { return s.active; })
          .map(function (s) { return { id: s.id, name: s.name, role: s.role, order: s.order, hasPin: !!s.pin, hours: s.hours }; }),
        att: att };
    }
    case 'punch': {
      var s = staffList_().filter(function (x) { return x.id === b.staffId; })[0];
      if (!s) return { ok: false, error: 'Staff not found' };
      if (s.pin && String(s.pin) !== String(b.pin)) return { ok: false, error: 'Wrong PIN' };
      var key = n.date + '__' + s.id;
      var rec = findRow_('Attendance', key);
      if (rec && (rec.status === 'leave' || rec.status === 'wfh')) return { ok: false, error: 'Today is marked as ' + rec.status };
      var kind, reason = String(b.reason || '').trim(); if (reason.length < 10) reason = '';
      var toMin = function (t) { var p = String(t).split(':'); return Number(p[0]) * 60 + Number(p[1]); };
      if (!rec || !rec.in) {
        if (toMin(n.time) > toMin(setting_('lateAfter') || '09:40') && !reason) return { ok: false, needReason: 'late', time: n.time };
        rec = { key: key, date: n.date, staffId: s.id, status: 'present', in: n.time, out: '', note: '', lateReason: reason, earlyReason: '' }; kind = 'in';
      } else if (rec.out) {
        return { ok: false, error: 'OUT already marked at ' + rec.out + '. Only admin can change it.' };
      } else {
        if (toMin(n.time) - toMin(rec.in) < minHoursOf_(s) * 60 && !reason) return { ok: false, needReason: 'early', time: n.time, in: rec.in, minHours: minHoursOf_(s) };
        rec.out = n.time; rec.earlyReason = reason; kind = 'out';
      }
      upsert_('Attendance', rec);
      return { ok: true, kind: kind, time: n.time, rec: rec };
    }
    case 'logError': { // app errors from any phone → Errors sheet (append only, no lock)
      var es = errSheet_(), msg = String(b.msg || '').slice(0, 500);
      if (!msg) return { ok: true };
      es.appendRow([n.date + ' ' + n.time, String(b.who || '').slice(0, 40), String(b.where || '').slice(0, 60), msg, String(b.ua || '').slice(0, 120)]);
      return { ok: true };
    }
    case 'publicTrack': { // customer tracking page (track.html): search by mobile number; order no. optional to narrow. Only shipping facts go back — no name, address or amount
      var on = String(b.orderNo || '').replace(/\s+/g, '').toUpperCase(), ph = String(b.phone || '').replace(/\D/g, '').slice(-10);
      if (ph.length !== 10) return { ok: false, error: 'Enter your 10-digit mobile number.' };
      var since = Utilities.formatDate(new Date(Date.now() - 120 * 864e5), TZ, 'yyyy-MM-dd'); // last ~4 months only
      var hit = rows_('Orders').filter(function (o) { return String(o.phone || '').replace(/\D/g, '').slice(-10) === ph && String(o.date || '') >= since && (!on || String(o.orderNo || '').replace(/\s+/g, '').toUpperCase() === on); })
        .sort(function (x, y) { return String(y.date) < String(x.date) ? -1 : String(y.date) > String(x.date) ? 1 : 0; }).slice(0, 10);
      if (!hit.length) return { ok: false, error: 'No recent order found for this mobile number. Use the number you gave when ordering, or message us on WhatsApp.' };
      return { ok: true, orders: hit.map(function (o) { return { orderNo: o.orderNo, date: o.date, product: o.product, cod: o.payment === 'cod',
        designDone: !!o.designDoneAt, dispatched: o.dispatched === 'TRUE', dispatchedAt: String(o.dispatchedAt || '').slice(0, 10), courier: o.payment === 'cod' ? 'India Post' : (o.courier || ''), awb: o.awb || '', codStatus: o.codStatus || '', ipStatus: o.ipStatus || '' }; }) };
    }
    case 'portalStaff':
      return { ok: true, staff: staffList_().filter(function (s) { return (s.active || s.sales) && !hasLeft_(s, n.date); })
        .map(function (s) { return { id: s.id, name: s.name, order: s.order, hasPin: !!s.pin, sales: s.sales }; }) };
    case 'setMyPin': case 'changeMyPin': {
      var q = staffList_().filter(function (x) { return x.id === b.staffId; })[0];
      if (!q) return { ok: false, error: 'Staff ID not found' };
      if (!/^\d{4}$/.test(String(b.newPin))) return { ok: false, error: 'PIN must be 4 digits' };
      if (b.action === 'setMyPin' && q.pin) return { ok: false, error: 'PIN already set. Ask HR to reset it.' };
      if (b.action === 'changeMyPin' && String(q.pin) !== String(b.pin)) return { ok: false, error: 'Wrong PIN' };
      var row = rows_('Staff').filter(function (r) { return r.id === q.id; })[0];
      sh_('Staff').getRange(row._row, 5).setNumberFormat('@').setValue(String(b.newPin)); forget_('Staff');
      return { ok: true, staffId: q.id, name: q.name, sales: q.sales };
    }
    case 'portalLogin': case 'myData': {
      var key = String(b.staffId || '').trim().toLowerCase();
      var p = staffList_().filter(function (x) { return x.id.toLowerCase() === key || String(x.name).trim().toLowerCase() === key; })[0];
      if (!p) return { ok: false, error: 'Staff ID not found' };
      if (!p.pin) return { ok: false, needPin: true, staffId: p.id, name: p.name };
      if (String(p.pin) !== String(b.pin)) return { ok: false, error: 'Wrong PIN' };
      if (b.action === 'portalLogin') return { ok: true, staffId: p.id, name: p.name, sales: p.sales, access: p.access };
      var myCats = cats_(p.role, p.sales), myCat = myCats.join(' + ');
      var mm = /^\d{4}-\d{2}$/.test(String(b.month)) ? String(b.month) : n.date.slice(0, 7);
      return { ok: true, today: n.date, month: mm, name: p.name, sales: p.sales, products: productList_().filter(function (x) { return x.active; }), lateAfter: setting_('lateAfter') || '09:40', minHours: minHoursOf_(p),
        att: rows_('Attendance').filter(function (r) { return r.staffId === p.id && r.date.indexOf(mm) === 0; }),
        orders: p.sales ? rows_('Orders').filter(function (o) { return o.staffId === p.id && o.date.indexOf(mm) === 0; }) : [],
        prize: p.sales ? { min: arenaNum_('prizeMin') || 30, amount: arenaNum_('prizeAmount'), who: arenaSet_('prizeWho') === 'top' ? 'top' : 'all' } : null,
        category: myCat, tasks: myCat === 'Regular' ? [] : taskList_().filter(function (t) { return t.active && (myCats.indexOf(t.category) >= 0 || t.category === p.id); }), work: workRows_(mm, p.id),
        hr: myCats.indexOf('HR') >= 0 ? hrLeadsData_(mm) : null, content: contentStaff_(p), callList: !!p.sales && crmCfg_().mods.calls, access: p.access, unlocked: unlocked_(p.id, n), unlockAsked: !!unlockReq_(p.id, n), myLeads: rows_('Sales').filter(function (r) { return r.staffId === p.id && r.date >= ad_(n.date, -40); }).map(function (r) { return { date: r.date, leads: Number(r.leads) || 0 }; }) };
    }
    case 'hrSaveLeads': { // HR staff type the daily lead count for each sales person (same rows the admin Leads tab saves)
      var hr = staffList_().filter(function (x) { return x.id === b.staffId; })[0];
      if (!hr || !hr.pin || String(hr.pin) !== String(b.pin)) return { ok: false, error: 'Wrong PIN' };
      if (cats_(hr.role, hr.sales).indexOf('HR') < 0) return { ok: false, error: 'Only HR can enter leads' };
      var ld = String(b.date || ''), oldestL = Utilities.formatDate(new Date(new Date().getTime() - 45 * 864e5), TZ, 'yyyy-MM-dd');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(ld) || ld > n.date || ld < oldestL) return { ok: false, error: 'Pick today or a day in the last 45 days' };
      var salesIds = {}; staffList_().forEach(function (x) { if (x.sales) salesIds[x.id] = 1; });
      var haveL = {}; rows_('Sales').forEach(function (x) { haveL[x.key] = x; });
      (b.rows || []).forEach(function (r) {
        if (!salesIds[r.staffId]) return;
        var v = Math.max(0, Math.round(Number(r.leads) || 0)), k = ld + '__' + r.staffId, was = haveL[k] || {};
        upsert_('Sales', { key: k, date: ld, staffId: r.staffId, leads: v, premium: '', affordable: '', amount: '',
          calls: was.calls || '', answered: was.answered || '', missed: was.missed || '', called: was.called || '' });
      });
      return { ok: true, hr: hrLeadsData_(ld.slice(0, 7)) };
    }
    case 'saveMyWork': {
      var w = staffList_().filter(function (x) { return x.id === b.staffId; })[0];
      if (!w || String(w.pin) !== String(b.pin)) return { ok: false, error: 'Wrong PIN' };
      var wd = String(b.date || '');
      var oldest = Utilities.formatDate(new Date(new Date().getTime() - 3 * 864e5), TZ, 'yyyy-MM-dd');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(wd) || wd > n.date || wd < oldest) return { ok: false, error: 'You can only fill today or the last 3 days. Ask HR for older days.' };
      var we = workReasonError_(b.items); if (we) return { ok: false, error: we };
      saveWork_(w.id, wd, b.items, n);
      return { ok: true, work: workRows_(wd.slice(0, 7), w.id) };
    }
    case 'ipPincode': return ipPincodeAction_(b);   // India Post: pincode check in the order form (sales staff or admin)
    case 'salesStaff':
      return { ok: true, staff: staffList_().filter(function (s) { return s.sales && !hasLeft_(s, n.date); })
        .map(function (s) { return { id: s.id, name: s.name, order: s.order, hasPin: !!s.pin }; }) };
    case 'staffLogin': case 'addOrder': case 'myOrders': case 'editOrder': case 'askUnlock': case 'myCustomers': case 'editCustomer': case 'setFirstMsg': case 'myCallList': case 'logCall': case 'myCrmFind': {
      var me = staffList_().filter(function (x) { return x.id === b.staffId && x.sales; })[0];
      if (!me) return { ok: false, error: 'Not a sales staff' };
      if (me.pin && String(me.pin) !== String(b.pin)) return { ok: false, error: 'Wrong PIN' };
      var month = n.date.slice(0, 7);
      if (b.action === 'staffLogin') return { ok: true, name: me.name };
      if (b.action === 'myCallList') return crmCallList_(me, n);
      if (b.action === 'logCall') return crmLogCall_(me, b, n);
      if (b.action === 'myCrmFind') return crmFind_(b.phone, b.id);
      if (b.action === 'askUnlock') {
        if (unlocked_(me.id, n)) return { ok: true, unlocked: true };
        var prev = unlockReq_(me.id, n); if (prev) return { ok: true, asked: true, again: true };
        var tok = Utilities.getUuid().replace(/-/g, '');
        upsert_('Settings', { key: 'unlockReq_' + me.id, value: JSON.stringify({ date: n.date, time: n.time, token: tok, note: String(b.note || '').slice(0, 200) }) });
        var to = setting_('reportEmail') || Session.getEffectiveUser().getEmail(), url = ScriptApp.getService().getUrl();
        if (to) MailApp.sendEmail({ to: to, name: 'Couplo App', subject: '🔓 ' + me.name + ' asks to enter older orders',
          htmlBody: '<div style="font-family:Arial,sans-serif;font-size:15px;color:#1c2630"><b>' + me.name + '</b> wants to enter orders older than yesterday (asked at ' + n.time + ').' +
            (b.note ? '<br>Reason: <i>' + String(b.note).replace(/</g, '&lt;') + '</i>' : '') +
            '<br><br><a href="' + url + '?a=unlock&s=' + encodeURIComponent(me.id) + '&t=' + tok + '" style="background:#7b3fa0;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold">Approve for today</a>' +
            '<br><br><span style="color:#888;font-size:12px">Opens dates up to 4 days back for today only. Ignore this mail to say no.</span></div>' });
        return { ok: true, asked: true };
      }
      if (b.action === 'myOrders')
        return { ok: true, today: n.date, orders: rows_('Orders').filter(function (o) { return o.staffId === me.id && o.date.indexOf(month) === 0; }) };
      if (b.action === 'setFirstMsg') { // only for a phone that is in this staff's own orders
        var fp = String(b.phone || '').replace(/\D/g, '').slice(-10);
        if (!rows_('Orders').some(function (o) { return o.staffId === me.id && String(o.phone || '').replace(/\D/g, '').slice(-10) === fp; })) return { ok: false, error: 'Not your customer' };
        return fmSave_(fp, b.date, me.id, n);
      }
      if (b.action === 'myCustomers') { // all-time orders of this sales staff only — the app groups them into customers
        var crmFirst = {}; try { var lm = leadMatch_(true).leads; Object.keys(lm).forEach(function (p) { crmFirst[p] = [lm[p][0][0].slice(0, 10), lm[p][0][3] === 'manual' ? 'manual' : 'crm']; }); } catch (x) {}
        var minePh = {}, myOs = rows_('Orders').filter(function (o) { return o.staffId === me.id; });
        myOs.forEach(function (o) { var q = String(o.phone || '').replace(/\D/g, ''); if (q.length >= 7) { q = q.slice(-10); if (crmFirst[q]) minePh[q] = crmFirst[q]; } });
        return { ok: true, firstMsg: minePh, orders: myOs.map(function (o) {
          return { id: o.id, orderNo: o.orderNo, date: o.date, customer: o.customer, phone: o.phone, district: o.district, pincode: o.pincode, product: o.product, amount: o.amount, payment: o.payment, dispatched: o.dispatched, codStatus: o.codStatus, courier: o.courier, awb: o.awb }; }) };
      }
      if (b.action === 'editCustomer') { // fix a customer's name / phone / place on ALL of this staff's orders for them (never other staff's orders)
        var key = String(b.key || ''), nc = b.c || {};
        var keyOf = function (o) { var d = String(o.phone || '').replace(/\D/g, ''); if (d.length > 10) d = d.slice(-10); if (d.length >= 7) return 'p:' + d; var nm = String(o.customer || '').trim().toLowerCase(); return nm ? 'n:' + nm : 'id:' + o.id; }; // same as custKey in app.js
        var name = String(nc.customer || '').trim().toUpperCase(), ph = String(nc.phone || '').replace(/[^\d+]/g, ''), dist = String(nc.district || '').trim().toUpperCase(), pin = String(nc.pincode || '').replace(/\D/g, '');
        if (!name) return { ok: false, error: 'Enter the customer name' };
        if (ph && ph.replace(/\D/g, '').length < 8) return { ok: false, error: 'Phone number looks too short' };
        if (pin && pin.length !== 6) return { ok: false, error: 'Pincode must be 6 digits' };
        var mineC = rows_('Orders').filter(function (o) { return o.staffId === me.id && keyOf(o) === key; });
        if (!mineC.length) return { ok: false, error: 'Customer not found in your orders' };
        var before = { customer: mineC[0].customer, phone: mineC[0].phone, district: mineC[0].district, pincode: mineC[0].pincode };
        mineC.forEach(function (o) { o.customer = name; o.phone = ph; o.district = dist; o.pincode = pin; upsert_('Orders', o); });
        try { // kept in EditLog (no email) so the owner can see who changed a customer
          var el_ = sh_('EditLog');
          if (el_) el_.getRange(el_.getLastRow() + 1, 1, 1, 6).setNumberFormat('@').setValues([[n.date + ' ' + n.time, 'Customer edited (' + mineC.length + ' orders)', me.name, '',
            [before.customer, before.phone, before.district, before.pincode].join(' | '), [name, ph, dist, pin].join(' | ')]]);
        } catch (x) {}
        return { ok: true, changed: mineC.length };
      }
      var o = cleanOrder_(b.order);
      if (!o.phone && !o.customer) return { ok: false, error: 'Enter customer name or phone' };
      // staff may pick today or yesterday as the order date; when admin unlocks them for today, 3 more days back
      var oldestOd = ad_(n.date, unlocked_(me.id, n) ? -4 : -1);
      var pickD = String(b.order.date || '');
      var okD = /^\d{4}-\d{2}-\d{2}$/.test(pickD) && pickD <= n.date && pickD >= oldestOd;
      if (pickD && !okD && b.action === 'addOrder') return { ok: false, error: 'Orders older than yesterday need admin to unlock dates for you today.' };
      if (b.action === 'addOrder') {
        var od = okD ? pickD : n.date;
        var noCrm = crmResolve_(o, od, true, null); if (noCrm) return { ok: false, error: noCrm };
        var dupO = dupOrder_(o, od, me.id); if (dupO) return { ok: false, error: dupOrderMsg_(dupO, me.id) };
        var mine = rows_('Orders').filter(function (x) { return x.staffId === me.id && x.date === od; }).length;
        o.id = 'o' + new Date().getTime().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
        o.orderNo = String(b.order.orderNo || '').trim().toUpperCase() || (me.name.charAt(0) + (o.type === 'affordable' ? 'A' : 'P') + od.slice(5, 7) + od.slice(8, 10) + '-' + (mine + 1));
        o.date = od; o.staffId = me.id; o.dispatched = b.order.dispatched ? 'TRUE' : 'FALSE'; o.createdAt = n.date + ' ' + n.time;
        o.designDoneAt = ''; o.dispatchedAt = o.dispatched === 'TRUE' ? n.date + ' ' + n.time : '';
        upsert_('Orders', o);
        opAuto_(o, me.name, n);
        return { ok: true, order: o };
      }
      var old = rows_('Orders').filter(function (x) { return x.id === b.order.id; })[0];
      if (!old || old.staffId !== me.id) return { ok: false, error: 'Order not found' };
      if (old.date.indexOf(month) !== 0) return { ok: false, error: 'Only this month\'s orders can be changed' };
      crmResolve_(o, old.date, false, old);
      o.id = old.id; o.orderNo = String(b.order.orderNo || '').trim().toUpperCase() || old.orderNo; o.date = okD ? pickD : old.date; o.staffId = old.staffId; o.dispatched = b.order.dispatched ? 'TRUE' : 'FALSE'; o.createdAt = old.createdAt;
      keepStages_(o, old, n);
      upsert_('Orders', o);
      opAuto_(o, me.name, n);
      return { ok: true, order: o };
    }
    case 'adminCheck':
      return { ok: true, needSetup: !setting_('adminPin'), valid: !!setting_('adminPin') && String(b.adminPin) === setting_('adminPin') };
    case 'setAdminPin': {
      var cur = setting_('adminPin');
      if (cur && String(b.adminPin) !== cur) return { ok: false, error: 'Wrong admin PIN' };
      if (!/^\d{4}$/.test(String(b.newPin))) return { ok: false, error: 'PIN must be 4 digits' };
      upsert_('Settings', { key: 'adminPin', value: String(b.newPin) });
      if (cur) logEdit_('Admin PIN changed', '', '', '', '');
      return { ok: true };
    }
  }
  var ar = arenaStaffAction_(b, n); if (ar) return ar;
  var cs = contentStaffAction_(b, n); if (cs) return cs;
  var ops = outprodStaffAction_(b, n); if (ops) return ops;
  /* everything below needs the admin PIN */
  var pin = setting_('adminPin');
  var mgr = null; // null = owner with the admin PIN (everything). Otherwise a staff member opening only the tabs ticked for them.
  if (!pin || String(b.adminPin) !== pin) {
    mgr = mgrOf_(b.adminPin);
    if (!mgr) return { ok: false, error: 'Admin PIN needed' };
    var need = ACTION_TAB[b.action];
    if (b.action === 'reportSettings' && b.set) need = null;           // only the owner changes office rules
    if (!need || (need !== '*' && mgr.access.indexOf(need) < 0)) return { ok: false, error: 'No access for ' + mgr.name };
  }
  var can = function (tab) { return !mgr || mgr.access.indexOf(tab) >= 0; };
  var aa = arenaAdminAction_(b, n); if (aa) return aa;
  var ca = contentAdminAction_(b, n); if (ca) return ca;
  var cx = cashAction_(b, n, mgr); if (cx) return cx;
  var opa = outprodAdminAction_(b, n, mgr); if (opa) return opa;
  switch (b.action) {
    case 'month': {
      var m = String(b.month); // yyyy-MM
      var stf = staffList_();
      if (mgr) stf = stf.map(function (x) { var c = JSON.parse(JSON.stringify(x)); c.hasPin = !!c.pin; c.pin = ''; c.access = [];
        if (!can('salary')) c.salary = 0; return c; });
      return { ok: true, today: n.date, prize: { min: arenaNum_('prizeMin') || 30, amount: arenaNum_('prizeAmount'), who: arenaSet_('prizeWho') === 'top' ? 'top' : 'all' }, unlockReqs: mgr ? {} : unlockReqs_(n), staff: stf, products: productList_(), tasks: taskList_(), work: workRows_(m),
        att: rows_('Attendance').filter(function (r) { return r.date.indexOf(m) === 0; }),
        sales: can('sales') ? rows_('Sales').filter(function (r) { return r.date.indexOf(m) === 0; }) : [],
        pay: can('salary') ? rows_('Pay').filter(function (r) { return r.month === m; }) : [],
        orders: rows_('Orders').filter(function (r) { return r.date.indexOf(m) === 0; }), holidays: holidays_(),
        adspend: mgr ? [] : (sh_('AdSpend') ? rows_('AdSpend').filter(function (r) { return r.date.indexOf(m) === 0; }) : []),
        me: mgr ? { id: mgr.id, name: mgr.name, access: mgr.access } : null };
    }
    case 'saveHoliday': { // office holidays: { 'yyyy-MM-dd': 'name' } — Sundays are holidays anyway
      var h = holidays_(), d = String(b.date || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return { ok: false, error: 'Pick a date' };
      if (b.name) h[d] = String(b.name).trim().slice(0, 60); else delete h[d];
      upsert_('Settings', { key: 'holidays', value: JSON.stringify(h) });
      return { ok: true, holidays: h };
    }
    case 'allOrders': return { ok: true, orders: rows_('Orders') };
    case 'ipTrack': return ipTrackAction_(b, n);     // India Post: live tracking for one order
    case 'ipTariff': return ipTariffAction_(b);      // India Post: shipping charge
    case 'ipSync': return ipSyncNow_(n);             // India Post: check all open India Post parcels now
    case 'ipStatus': return ipStatusAction_();       // India Post: is the API connected
    case 'aiAsk': return aiAsk_(b, mgr, can, n);
    case 'leadMatch': return leadMatch_();
    case 'crmFind': return crmFind_(b.phone, b.id);
    case 'saveFirstMsg': return fmSave_(b.phone, b.date, 'admin', n);
    case 'adSpendByAd': return adSpendByAd_(String(b.from || ''), String(b.to || ''));
    case 'crmCenter': return crmCenter_(mgr, n);
    case 'planCfg': { // owner only (not in ACTION_TAB): Target Plan costs and settings, same on every phone. b.set saves them
      if (b.set) { var pj = JSON.stringify(b.set); if (pj.length > 40000) return { ok: false, error: 'Too much to save' }; upsert_('Settings', { key: 'planCfg', value: pj }); }
      var pv = {}; try { pv = JSON.parse(setting_('planCfg') || '{}') || {}; } catch (e) { pv = {}; }
      return { ok: true, cfg: pv };
    }
    case 'lvStatus': return lvStatus_();      // these five: owner only (not in ACTION_TAB)
    case 'lvStart': return lvStart_();
    case 'lvSyncNow': return lvSyncNow_();
    case 'lvSwitch': return lvSwitch_(!!b.on);
    case 'lvOff': return lvOff_();
    case 'crmSettings': { // owner only (not in ACTION_TAB): which CRM Center parts show, and the monthly sales target in rupees
      var cc = crmCfg_(), inp = b.cfg || {};
      CRM_MODS.forEach(function (k) { if (inp.mods && k in inp.mods) cc.mods[k] = !!inp.mods[k]; });
      if (inp.revTarget != null) { var rt = Math.round(Number(inp.revTarget)); if (!(rt >= 0)) return { ok: false, error: 'Type the target in rupees' }; cc.revTarget = rt; }
      upsert_('Settings', { key: 'crmCfg', value: JSON.stringify(cc) });
      return { ok: true, cfg: cc };
    }
    case 'saveOrder': {
      var so = cleanOrder_(b.order); so.id = b.order.id || ('o' + new Date().getTime().toString(36));
      /* staff: discount only on premium, up to ₹50 */
      if (mgr) { var hasPrem = so.type === 'premium' || String(so.items).indexOf('"premium"') >= 0; so.discount = hasPrem ? Math.min(50, Number(so.discount) || 0) || '' : ''; }
      ['orderNo','date','staffId','createdAt'].forEach(function (k) { so[k] = String(b.order[k] || ''); });
      so.dispatched = (b.order.dispatched === true || b.order.dispatched === 'TRUE') ? 'TRUE' : 'FALSE';
      if (!so.date) so.date = n.date;
      var isNew = !b.order.id;
      if (isNew) { var dupS = dupOrder_(so, so.date, so.staffId); if (dupS) return { ok: false, error: dupOrderMsg_(dupS, so.staffId) }; }
      if (isNew) { var noCrmS = crmResolve_(so, so.date, true, null); if (noCrmS) return { ok: false, error: noCrmS }; }
      if (isNew && !so.createdAt) so.createdAt = n.date + ' ' + n.time;
      var oldS = isNew ? null : rows_('Orders').filter(function (x) { return x.id === so.id; })[0];
      if (oldS) crmResolve_(so, oldS.date, false, oldS);
      keepStages_(so, oldS, n);
      upsert_('Orders', so);
      opAuto_(so, mgr ? mgr.name : 'Admin', n);
      return { ok: true, order: so };
    }
    case 'deleteOrder': remove_('Orders', b.id); return { ok: true };
    case 'setDispatched': {
      var od = rows_('Orders').filter(function (x) { return x.id === b.id; })[0];
      if (!od) return { ok: false, error: 'Order not found' };
      od.dispatched = b.value ? 'TRUE' : 'FALSE'; od.dispatchedAt = b.value ? (od.dispatchedAt || n.date + ' ' + n.time) : ''; upsert_('Orders', od); return { ok: true };
    }
    case 'setDelay': { // Dispatch tab: why this order is not dispatched yet (the team's answer). Empty text clears it
      var dl = rows_('Orders').filter(function (x) { return x.id === b.id; })[0];
      if (!dl) return { ok: false, error: 'Order not found' };
      var why = String(b.note || '').trim().slice(0, 300);
      ordersHeader_(); dl.delayNote = why ? why + ' · ' + (mgr ? mgr.name : 'Admin') + ' ' + n.date.slice(8) + '/' + n.date.slice(5, 7) + ' ' + n.time : '';
      upsert_('Orders', dl); return { ok: true, delayNote: dl.delayNote };
    }
    case 'dispatchDays': { // target working days from order to dispatch: { premium, affordable }. Only the owner changes it
      if (b.set) {
        if (mgr) return { ok: false, error: 'Only the owner can change the dispatch days' };
        var pd = Math.max(1, Math.min(30, Math.floor(Number(b.premium) || 0))), ad = Math.max(1, Math.min(30, Math.floor(Number(b.affordable) || 0)));
        upsert_('Settings', { key: 'dispatchDays', value: JSON.stringify({ premium: pd, affordable: ad }) });
      }
      return { ok: true, days: dispatchDays_(), holidays: holidays_() };
    }
    case 'couriers': { // courier list for Dispatch / tracking dropdowns. b.set + b.list saves the whole list
      if (b.set) {
        var before = JSON.stringify(couriers_()), list = cleanCouriers_(b.list);
        upsert_('Settings', { key: 'couriers', value: JSON.stringify(list) });
        logEdit_('Courier list changed', '', n.date, before, JSON.stringify(list));
      }
      return { ok: true, couriers: couriers_() };
    }
    case 'unlockDates': { // admin lets a sales staff enter older orders (up to 4 days back) — only for today
      if (b.staffId && !b.reject) upsert_('Settings', { key: 'unlock_' + b.staffId, value: b.off ? '' : n.date });
      if (b.staffId) upsert_('Settings', { key: 'unlockReq_' + b.staffId, value: '' }); // request handled (approved, locked or declined)
      var st = {}; staffList_().filter(function (s) { return s.sales; }).forEach(function (s) { st[s.id] = unlocked_(s.id, n); });
      return { ok: true, unlocked: st, requests: unlockReqs_(n) };
    }
    case 'setCod': { // COD tab: courier, tracking no. and status (shipped → delivered → paid, or returned)
      var co = rows_('Orders').filter(function (x) { return x.id === b.id; })[0];
      if (!co) return { ok: false, error: 'Order not found' };
      var cs = String(b.codStatus || ''); if (['', 'shipped', 'delivered', 'paid', 'returned'].indexOf(cs) < 0) return { ok: false, error: 'Bad status' };
      var awb0 = co.awb; if (String(co.codStatus || '') !== cs) co.codAt = cs ? n.date + ' ' + n.time : ''; co.codStatus = cs; co.courier = String(b.courier || '').trim(); co.awb = String(b.awb || '').trim().toUpperCase(); if (co.awb !== awb0) { co.ipStatus = ''; co.ipLast = ''; co.ipAt = ''; }
      if (cs && cs !== 'returned' && co.dispatched !== 'TRUE') { co.dispatched = 'TRUE'; co.dispatchedAt = co.dispatchedAt || n.date + ' ' + n.time; }
      ordersHeader_(); upsert_('Orders', co);
      return { ok: true, order: co };
    }
    case 'setTrack': { // Dispatch tab: courier + tracking no. for any order (prepaid or COD); a tracking no. marks it dispatched. Shown to customers on track.html
      var tk = rows_('Orders').filter(function (x) { return x.id === b.id; })[0];
      if (!tk) return { ok: false, error: 'Order not found' };
      var awb1 = tk.awb; tk.awb = String(b.awb || '').replace(/\s+/g, '').toUpperCase(); if (tk.awb !== awb1) { tk.ipStatus = ''; tk.ipLast = ''; tk.ipAt = ''; }
      tk.courier = tk.payment === 'cod' ? 'India Post' : String(b.courier || '').trim();
      if (tk.awb && !tk.courier) return { ok: false, error: 'Pick the courier.' };
      if (tk.awb && tk.dispatched !== 'TRUE') { tk.dispatched = 'TRUE'; tk.dispatchedAt = tk.dispatchedAt || n.date + ' ' + n.time; }
      if (tk.awb && tk.payment === 'cod' && !tk.codStatus) tk.codStatus = 'shipped';
      tk.trackBy = mgr ? mgr.name : 'Owner'; tk.trackAt = n.date + ' ' + n.time; // who saved the tracking no. (Dispatch app or Dispatch tab)
      ordersHeader_(); upsert_('Orders', tk);
      return { ok: true, order: tk };
    }
    case 'saveAtt': { var a = b.rec; a.key = a.date + '__' + a.staffId; var was = findRow_('Attendance', a.key); was = was ? JSON.parse(JSON.stringify(was)) : null;
      upsert_('Attendance', a); logEdit_(was ? 'Attendance changed' : 'Attendance added', a.staffId, a.date, attText_(was), attText_(a)); return { ok: true }; }
    case 'deleteAtt': { var dk = b.date + '__' + b.staffId, dw = findRow_('Attendance', dk); dw = dw ? JSON.parse(JSON.stringify(dw)) : null;
      remove_('Attendance', dk); if (dw) logEdit_('Attendance deleted', b.staffId, b.date, attText_(dw), 'nothing'); return { ok: true }; }
    case 'saveSales':
      var haveS = {}; rows_('Sales').forEach(function (x) { haveS[x.key] = x; });
      (b.rows || []).forEach(function (r) { r.key = r.date + '__' + r.staffId; var was = haveS[r.key] || {};
        ['calls', 'answered', 'missed', 'called'].forEach(function (c) { if (r[c] == null) r[c] = was[c] || ''; }); upsert_('Sales', r); });
      return { ok: true };
    case 'saveAdSpend': { // owner only (not in ACTION_TAB): one total per day
      var ad = String(b.date || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(ad)) return { ok: false, error: 'Pick a date' };
      if (!sh_('AdSpend')) adSetup_();
      if (b.amount === '' || b.amount == null) remove_('AdSpend', ad);
      else upsert_('AdSpend', { date: ad, amount: String(Math.max(0, Math.round(Number(b.amount) * 100) / 100)), note: String(b.note || '') });
      return { ok: true };
    }
    case 'savePay': { var p = b.pay; p.key = p.month + '__' + p.staffId; upsert_('Pay', p); return { ok: true }; }
    case 'saveStaff': {
      var st = b.staff, prev = staffList_().filter(function (x) { return x.id === st.id; })[0];
      var acc = Array.isArray(st.access) ? st.access : String(st.access || '').split(',');
      acc = acc.map(function (x) { return String(x).trim(); }).filter(function (x) { return TABS.indexOf(x) >= 0; });
      if (mgr) { // a staff manager cannot change PINs, salary (without Salary access), tab access, or their own categories
        st.pin = prev ? prev.pin : '';
        acc = prev ? prev.access : [];
        if (!can('salary')) st.salary = prev ? prev.salary : 0;
        if (prev && prev.id === mgr.id) { st.role = prev.role; st.sales = prev.sales; }
      }
      upsert_('Staff', { id: st.id, name: st.name, role: cats_(st.role, st.sales).join(','), salary: st.salary, pin: st.pin || '',
        sales: st.sales ? 'TRUE' : 'FALSE', active: st.active ? 'TRUE' : 'FALSE', order: st.order == null ? '' : st.order,
        email: String(st.email || '').trim(), access: acc.join(',') });
      if (!mgr && st.hours !== undefined) { // owner only: this person's hours a day (empty = office rule)
        var hh = staffHours_(), hv = Number(st.hours) || 0;
        if (hv > 0 && hv <= 16) hh[st.id] = hv; else delete hh[st.id];
        upsert_('Settings', { key: 'staffHours', value: JSON.stringify(hh) }); forget_('Staff');
      }
      if (st.left !== undefined) { // last working day (empty = still working)
        var lf = staffLeft_(), lv = String(st.left || '');
        if (/^\d{4}-\d{2}-\d{2}$/.test(lv)) lf[st.id] = lv; else delete lf[st.id];
        upsert_('Settings', { key: 'staffLeft', value: JSON.stringify(lf) }); forget_('Staff');
      }
      if ((!mgr || can('salary')) && st.payFixed !== undefined) { // fixed monthly salary / fixed allowance
        var pp = staffPay_(), ah = allowHist_({ allow: st.allowHist || [] });
        var ym = function (v) { v = String(v || ''); return /^\d{4}-\d{2}$/.test(v) ? v : ''; };
        if (st.payFixed || ah.length) pp[st.id] = { fixed: !!st.payFixed, from: st.payFixed ? ym(st.fixedFrom) : '', to: st.payFixed ? ym(st.fixedTo) : '', allow: ah, allowanceName: String(st.allowanceName || '').trim().slice(0, 40) }; else delete pp[st.id];
        upsert_('Settings', { key: 'staffPay', value: JSON.stringify(pp) }); forget_('Staff');
      }
      if (mgr) logEdit_('Staff changed by ' + mgr.name, st.id, n.date, prev ? prev.name : 'new', st.name);
      return { ok: true };
    }
    case 'deleteStaff': {
      var did = String(b.id || ''), ds = staffList_().filter(function (x) { return x.id === did; })[0];
      if (!ds) return { ok: false, error: 'Staff not found' };
      var mineOf = function (r) { return r.staffId === did; };
      var has = { att: rows_('Attendance').filter(mineOf).length, orders: rows_('Orders').filter(mineOf).length,
        work: sh_('Work') ? rows_('Work').filter(mineOf).length : 0, sales: rows_('Sales').filter(mineOf).length, pay: rows_('Pay').filter(mineOf).length };
      if (!b.withData && (has.att + has.orders + has.work + has.sales + has.pay) > 0) return { ok: false, error: 'This staff has saved data', hasData: has };
      if (has.att) logEdit_('Staff deleted with all data', did, '', has.att + ' attendance days, ' + has.orders + ' orders', 'deleted');
      ['Attendance', 'Orders', 'Work', 'Sales', 'Pay'].forEach(function (nm) { deleteWhere_(nm, mineOf); });
      deleteWhere_('Tasks', function (t) { return t.category === did; }); // work items only for this person
      remove_('Staff', did);
      return { ok: true };
    }
    case 'saveProduct': {
      var pr = b.product || {}, nm = String(pr.name || '').trim().toUpperCase();
      if (!nm) return { ok: false, error: 'Enter the product name' };
      var ty = pr.type === 'affordable' ? 'affordable' : 'premium';
      upsert_('Products', { id: pr.id || ((ty === 'affordable' ? 'a-' : 'p-') + nm.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + new Date().getTime().toString(36).slice(-3)),
        name: nm, type: ty, price: Number(pr.price) || '', active: pr.active === false ? 'FALSE' : 'TRUE', order: pr.order == null || pr.order === '' ? 999 : Number(pr.order) });
      return { ok: true, products: productList_() };
    }
    case 'saveWork': { var we2 = workReasonError_(b.items); if (we2) return { ok: false, error: we2 }; } saveWork_(b.staffId, b.date, b.items, n); return { ok: true, work: workRows_(String(b.date).slice(0, 7)) };
    case 'saveTask': {
      var tt = b.task || {}, tn = String(tt.name || '').trim().toUpperCase();
      if (!tn) return { ok: false, error: 'Enter the work name' };
      upsert_('Tasks', { id: tt.id || (tn.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + new Date().getTime().toString(36).slice(-3)),
        category: CATS.indexOf(tt.category) >= 0 || staffList_().some(function (x) { return x.id === tt.category; }) ? tt.category : 'Office', name: tn, kind: KINDS.indexOf(tt.kind) >= 0 ? tt.kind : 'count',
        options: String(tt.options || '').split(',').map(function (x) { return x.split(':').map(function (y) { return y.trim(); }).filter(String).join(':').toUpperCase(); }).filter(String).join(','),
        order: tt.order === '' || tt.order == null ? 999 : Number(tt.order), active: tt.active === false ? 'FALSE' : 'TRUE' });
      return { ok: true, tasks: taskList_() };
    }
    case 'deleteTask': remove_('Tasks', b.id); return { ok: true, tasks: taskList_() };
    case 'deleteProduct': remove_('Products', b.id); return { ok: true, products: productList_() };
    case 'reportSettings': {
      if (b.set) {
        var old = { on: String(setting_('reportOn')).toUpperCase() !== 'FALSE' ? 'on' : 'off', email: setting_('reportEmail'), lateAfter: setting_('lateAfter') || '09:40', minHours: String(setting_('minHours') || 8) };
        var neu = { on: b.set.on ? 'on' : 'off', email: String(b.set.email || '').trim(), lateAfter: b.set.lateAfter ? String(b.set.lateAfter) : old.lateAfter, minHours: b.set.minHours ? String(b.set.minHours) : old.minHours };
        var chg = Object.keys(old).filter(function (k) { return old[k] !== neu[k]; });
        if (chg.length) logEdit_('Settings changed', '', '', chg.map(function (k) { return k + ': ' + old[k]; }).join(', '), chg.map(function (k) { return k + ': ' + neu[k]; }).join(', '));
        upsert_('Settings', { key: 'reportOn', value: b.set.on ? 'TRUE' : 'FALSE' });
        upsert_('Settings', { key: 'reportHour', value: String(Math.max(0, Math.min(23, Number(b.set.hour) || 19))) });
        upsert_('Settings', { key: 'reportEmail', value: String(b.set.email || '').trim() });
        if (b.set.lateAfter) upsert_('Settings', { key: 'lateAfter', value: String(b.set.lateAfter) });
        if (b.set.minHours) upsert_('Settings', { key: 'minHours', value: String(b.set.minHours) });
        scheduleReport_();
      }
      return { ok: true, on: String(setting_('reportOn')).toUpperCase() !== 'FALSE', hour: Number(setting_('reportHour') || 19), email: setting_('reportEmail'),
        lateAfter: setting_('lateAfter') || '09:40', minHours: Number(setting_('minHours') || 8) };
    }
    case 'sendReportNow': return dailyReport(n.date);
    case 'emailStaffPdf': { // attendance / hours / overtime / work PDF to each staff — no salary amount in the mail (owner's rule, Dec 2026)
      var lst = staffList_(), snt = [], skp = [];
      (b.items || []).forEach(function (it) {
        var p2 = lst.filter(function (x) { return x.id === it.staffId; })[0];
        if (!p2 || !p2.email) { skp.push(p2 ? p2.name : it.staffId); return; }
        MailApp.sendEmail({ to: p2.email, subject: 'Attendance ' + it.monthLabel + ' - Couplo Design Studio',
          htmlBody: 'Hi ' + p2.name + ',<br><br>Your attendance, working hours, overtime and work for <b>' + it.monthLabel + '</b> are attached.<br>If anything looks wrong, please tell HR.<br><br>Couplo Design Studio, Vengara',
          name: 'Couplo Design Studio',
          attachments: [Utilities.newBlob(Utilities.base64Decode(it.pdf), 'application/pdf', it.filename)] });
        snt.push(p2.name);
      });
      return { ok: true, sent: snt, skipped: skp };
    }
    case 'emailSlips': {
      var list = staffList_(), sent = [], skipped = [];
      (b.items || []).forEach(function (it) {
        var s2 = list.filter(function (x) { return x.id === it.staffId; })[0];
        if (!s2 || !s2.email) { skipped.push(s2 ? s2.name : it.staffId); return; }
        MailApp.sendEmail({ to: s2.email, subject: 'Salary slip ' + it.monthLabel + ' - Couplo Design Studio',
          htmlBody: 'Hi ' + s2.name + ',<br><br>Your salary slip for <b>' + it.monthLabel + '</b> is attached.<br>Net salary: <b>Rs. ' + it.net + '</b><br><br>Couplo Design Studio, Vengara',
          name: 'Couplo Design Studio',
          attachments: [Utilities.newBlob(Utilities.base64Decode(it.pdf), 'application/pdf', it.filename)] });
        sent.push(s2.name);
      });
      return { ok: true, sent: sent, skipped: skipped };
    }
  }
  return { ok: false, error: 'Unknown action' };
}


/* ---------- Leadvyne CRM → app leads (auto) ----------
   Reads the "COUPLO LEADS CRM" sheet (Leadvyne export), counts leads per sales person per day (IST)
   and writes them into the Sales sheet's "leads" column — the same numbers HR used to type by hand.
   All CRM dates from Settings "leadSyncFrom" (default 2026-09-01 = full CRM history) are written; this replaces HR's manual numbers for those days.
   Run setupLeadSync() once: it syncs now and then every hour. */
var LEAD_CRM_ID = '1eCcse_bsNzvCC0fNAmdKHaH5pZ_I3mkfNAqfW0_ev0k';
function leadName_(s) { return String(s || '').trim().toLowerCase().replace(/[^a-z]/g, '').replace(/(.)\1+$/, '$1'); } // "reshmaa" → "reshma"
function syncLeadvyneLeads() {
  /* the big CRM sheet is read BEFORE taking the lock, so check-ins don't wait for it */
  var data = SpreadsheetApp.openById(LEAD_CRM_ID).getSheetByName('Sheet1').getDataRange().getValues();
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var from = setting_('leadSyncFrom') || '2026-09-01';
    var head = data.shift().map(function (h) { return String(h).trim().toLowerCase(); });
    var cDate = head.indexOf('date'), cWho = head.indexOf('assigned to');
    if (cDate < 0 || cWho < 0) throw new Error('CRM sheet: Date / Assigned To column not found');
    var byName = {}; staffList_().forEach(function (s) { byName[leadName_(s.name)] = s.id; byName[leadName_(s.id.split('-')[0])] = s.id; });
    var count = {}, unknown = {};
    data.forEach(function (r) {
      var d = r[cDate]; if (!d) return;
      if (!(d instanceof Date)) d = new Date(String(d).trim().replace(' ', 'T'));
      if (isNaN(d)) return;
      var day = Utilities.formatDate(d, TZ, 'yyyy-MM-dd'); if (day < from) return;
      var id = byName[leadName_(r[cWho])];
      if (!id) { unknown[String(r[cWho])] = (unknown[String(r[cWho])] || 0) + 1; return; }
      var k = day + '__' + id; count[k] = (count[k] || 0) + 1;
    });
    /* SPEED: all changes are written in one go (not row by row), so the lock is held for a moment
       and check-ins / order saves don't wait behind the hourly sync */
    var have = {}; rows_('Sales').forEach(function (r) { have[r.key] = r; });
    var cols = SHEETS.Sales, sh = sh_('Sales'), cL = cols.indexOf('leads') + 1, adds = [];
    var lastRow = sh.getLastRow(), leadCol = lastRow >= 2 ? sh.getRange(2, cL, lastRow - 1, 1).getValues() : [], changed = false;
    Object.keys(count).forEach(function (k) {
      var old = have[k], p = k.split('__');
      if (old) { if (String(old.leads) !== String(count[k])) { leadCol[old._row - 2][0] = String(count[k]); changed = true; } return; }
      var o = { key: k, date: p[0], staffId: p[1], leads: count[k] };
      adds.push(cols.map(function (c) { return o[c] == null ? '' : String(o[c]); }));
    });
    if (changed) sh.getRange(2, cL, leadCol.length, 1).setNumberFormat('@').setValues(leadCol);
    if (adds.length) sh.getRange(lastRow + 1, 1, adds.length, cols.length).setNumberFormat('@').setValues(adds);
    forget_('Sales');
    upsert_('Settings', { key: 'leadSyncLast', value: now_().date + ' ' + now_().time });
    return { ok: true, days: Object.keys(count).length, notMatched: unknown };
  } finally { lock.releaseLock(); }
}
/* ---------- Leadvyne CRM: an order in the app sets the customer's lead to "Ordered" (2 Jan 2027) ----------
   Uses Leadvyne's own connection (MCP + OAuth). The owner connects it once: CRM Center → Connect CRM → Allow on Leadvyne's page.
   This code uses only two of its tools: find a lead by phone, and change a lead's stage to Ordered. It never sends messages and never changes anything else.
   The login keys stay in Script Properties on the server; no phone ever gets them. Every 5 minutes lvSync() takes the new orders whose number is in the CRM. */
var LV_URL = 'https://leadvyne-api-proxy.leadvyne.workers.dev', LV_STAGE = 'won'; // "won" is shown as Ordered
function lvP_() { return PropertiesService.getScriptProperties(); }
function lvB64_(bytes) { return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, ''); }
function lvRand_() { return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); }
function lvApp_() { return setting_('appUrl') || 'https://script.google.com/macros/s/AKfycbxUUZvu5SU3GLEFSZSFeUFdrLXy0WrOfPlFVGlL_gKnX2oK84mGf08HiD30jdDs4OEX/exec'; }
function lvPost_(path, form, json) {
  var r = UrlFetchApp.fetch(LV_URL + path, { method: 'post', contentType: json ? 'application/json' : 'application/x-www-form-urlencoded', payload: json ? JSON.stringify(form) : form, muteHttpExceptions: true });
  var j = {}; try { j = JSON.parse(r.getContentText()); } catch (e) {}
  return { code: r.getResponseCode(), j: j, why: String(j.error_description || j.error || ('code ' + r.getResponseCode())).slice(0, 200) };
}
function lvStart_() {
  var back = lvApp_(), cl = lvP_().getProperty('LV_CLIENT');
  if (!cl) {
    var r = lvPost_('/oauth/register', { client_name: 'Couplo app', redirect_uris: [back], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' }, true);
    if (!r.j.client_id) return { ok: false, error: 'Leadvyne did not accept the Couplo app: ' + r.why };
    cl = r.j.client_id; lvP_().setProperty('LV_CLIENT', cl);
  }
  var st = lvRand_(), ver = lvRand_(), ch = lvB64_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, ver, Utilities.Charset.US_ASCII));
  lvP_().setProperty('LV_STATE', JSON.stringify({ s: st, v: ver, t: Date.now() }));
  var q = { response_type: 'code', client_id: cl, redirect_uri: back, scope: 'leadvyne.read leadvyne.write', state: st, code_challenge: ch, code_challenge_method: 'S256', resource: LV_URL + '/mcp' };
  return { ok: true, url: LV_URL + '/oauth/authorize?' + Object.keys(q).map(function (k) { return k + '=' + encodeURIComponent(q[k]); }).join('&') };
}
function lvKeep_(j) {
  var o = { LV_ACCESS: j.access_token, LV_EXP: String(Date.now() + (Number(j.expires_in) || 3600) * 1000) };
  if (j.refresh_token) o.LV_REFRESH = j.refresh_token;
  lvP_().setProperties(o, false);
}
function lvBack_(p) {
  var say = function (ok, t) { return HtmlService.createHtmlOutput('<div style="font-family:Arial,sans-serif;font-size:20px;padding:40px;text-align:center">' + (ok ? '✅ ' : '⚠️ ') + String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</div>').setTitle('Couplo CRM'); };
  var s = {}; try { s = JSON.parse(lvP_().getProperty('LV_STATE') || '{}'); } catch (e) {}
  if (!s.s || s.s !== p.state || Date.now() - s.t > 20 * 60000) return say(false, 'This link is old. Open the Couplo app → CRM Center → Connect CRM again.');
  lvP_().deleteProperty('LV_STATE');
  if (p.error) return say(false, 'Not connected: ' + String(p.error_description || p.error).slice(0, 200));
  var r = lvPost_('/oauth/token', { grant_type: 'authorization_code', code: p.code, redirect_uri: lvApp_(), client_id: lvP_().getProperty('LV_CLIENT'), code_verifier: s.v, resource: LV_URL + '/mcp' });
  if (!r.j.access_token) return say(false, 'Not connected: ' + r.why);
  lvKeep_(r.j);
  try {
    var me = lvTool_('leadvyne_get_account', {}), w = /change/i.test(String(me.claude_access || ''));
    lvP_().setProperties({ LV_WHO: String(me.business || ''), LV_WRITE: w ? '1' : '', LV_ERR: '' }, false);
    if (!w) { lvSwitch_(false); return say(false, 'Connected to ' + (me.business || 'Leadvyne') + ', but only to view. To set orders to Ordered, connect again and choose "View and make changes".'); }
    lvSwitch_(true);
    return say(true, 'Connected to ' + (me.business || 'Leadvyne') + '. New orders will be set to Ordered in the CRM by themselves. You can close this page.');
  } catch (e) { return say(false, 'Allowed, but the CRM did not answer: ' + String(e.message || e).slice(0, 200)); }
}
function lvToken_() {
  var get = function () { return lvP_().getProperties(); }, p = get();
  if (!p.LV_REFRESH && !p.LV_ACCESS) throw new Error('CRM is not connected');
  if (p.LV_ACCESS && Number(p.LV_EXP) > Date.now() + 60000) return p.LV_ACCESS;
  var lk = LockService.getUserLock(); lk.waitLock(20000); // one refresh at a time: the refresh key may change each time
  try {
    p = get(); if (p.LV_ACCESS && Number(p.LV_EXP) > Date.now() + 60000) return p.LV_ACCESS;
    if (!p.LV_REFRESH) throw new Error('CRM login ended. Connect it again');
    var r = lvPost_('/oauth/token', { grant_type: 'refresh_token', refresh_token: p.LV_REFRESH, client_id: p.LV_CLIENT, resource: LV_URL + '/mcp' });
    if (!r.j.access_token) { if (r.code === 400 || r.code === 401) { lvP_().deleteProperty('LV_REFRESH'); lvP_().deleteProperty('LV_ACCESS'); throw new Error('CRM login ended. Connect it again'); } throw new Error('CRM login: ' + r.why); }
    lvKeep_(r.j); return r.j.access_token;
  } finally { lk.releaseLock(); }
}
var LV_SID_ = null, LV_TOOLS = { leadvyne_get_account: 1, leadvyne_search_leads: 1, leadvyne_update_lead: 1 };
function lvRpc_(method, params, id) {
  var h = { Authorization: 'Bearer ' + lvToken_(), Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18' }; if (LV_SID_) h['Mcp-Session-Id'] = LV_SID_;
  var body = { jsonrpc: '2.0', method: method, params: params || {} }; if (id) body.id = id;
  var r = UrlFetchApp.fetch(LV_URL + '/mcp', { method: 'post', contentType: 'application/json', headers: h, payload: JSON.stringify(body), muteHttpExceptions: true });
  var c = r.getResponseCode(), t = r.getContentText(), hd = r.getHeaders(), sid = hd['Mcp-Session-Id'] || hd['mcp-session-id']; if (sid) LV_SID_ = sid;
  if (c >= 400) throw new Error('CRM answered with code ' + c);
  if (!id) return null;
  var j = null; if (/^\s*\{/.test(t)) j = JSON.parse(t); else t.split(/\r?\n/).forEach(function (l) { if (l.indexOf('data:') === 0) { try { var x = JSON.parse(l.slice(5)); if (x.id === id) j = x; } catch (e) {} } });
  if (!j) throw new Error('CRM gave an empty answer'); if (j.error) throw new Error('CRM: ' + String(j.error.message || '').slice(0, 200));
  return j.result;
}
var LV_READY_ = false;
function lvTool_(name, args) {
  if (!LV_TOOLS[name]) throw new Error('Not allowed');
  if (!LV_READY_) { lvRpc_('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Couplo app', version: '1' } }, 1); try { lvRpc_('notifications/initialized', {}); } catch (e) {} LV_READY_ = true; }
  var r = lvRpc_('tools/call', { name: name, arguments: args }, 2), txt = ((r.content || [])[0] || {}).text || '';
  if (r.isError) throw new Error('CRM: ' + txt.slice(0, 200));
  return r.structuredContent || JSON.parse(txt);
}
/* one customer → Ordered. Only an exact number match counts */
function lvOrdered_(phone) {
  var p = crmPhone_(phone), l = (lvTool_('leadvyne_search_leads', { query: p, limit: 10 }).leads || []).filter(function (x) { return crmPhone_(x.phone) === p; })[0];
  if (!l) return { status: 'missing', leadId: '', was: '' };
  if (String(l.stage).toLowerCase() === LV_STAGE) return { status: 'already', leadId: l.lead_id, was: l.stage };
  lvTool_('leadvyne_update_lead', { lead_id: l.lead_id, stage: LV_STAGE });
  return { status: 'done', leadId: l.lead_id, was: l.stage || '' };
}
function lvSheet_() {
  var sh = sh_('CrmSync'); if (sh) return sh;
  sh = SpreadsheetApp.getActiveSpreadsheet().insertSheet('CrmSync');
  sh.getRange(1, 1, 1, SHEETS.CrmSync.length).setValues([SHEETS.CrmSync]).setFontWeight('bold'); sh.setFrozenRows(1); return sh;
}
/* orders entered since the switch went on, whose number (or the other number) is in the CRM, and not finished yet */
function lvTodo_() {
  var since = setting_('lvSince'), log = {}; if (!since) return [];
  if (sh_('CrmSync')) rows_('CrmSync').forEach(function (r) { log[r.id] = r; });
  return rows_('Orders').filter(function (o) {
    var c = String(o.crm || ''); if (String(o.createdAt || '') < since || !(c === 'crm' || c === 'done' || c.indexOf('other_no:') === 0)) return false;
    var r = log[o.id]; return !r || (r.status !== 'done' && r.status !== 'already' && Number(r.tries || 0) < 10);
  }).map(function (o) { return { o: o, r: log[o.id] || null, phone: String(o.crm).indexOf('other_no:') === 0 ? String(o.crm).slice(9) : o.phone }; });
}
function lvSync() { // runs every 5 minutes
  if (setting_('lvOn') !== 'TRUE') return { done: 0, left: 0 };
  var lk = LockService.getDocumentLock(); if (lk && !lk.tryLock(1000)) return { done: 0, left: 0, busy: true };
  var done = 0, t0 = Date.now(), todo = [], err = '';
  try {
    todo = lvTodo_(); if (todo.length) lvSheet_();
    for (var i = 0; i < todo.length && Date.now() - t0 < 120000; i++) {
      var x = todo[i], n = now_(), res;
      try { res = lvOrdered_(x.phone); } catch (e) { err = String(e.message || e); if (/not connected|login/i.test(err)) break; res = { status: 'error', leadId: '', was: '' }; }
      if (res.status === 'done' || res.status === 'already') done++;
      upsert_('CrmSync', { id: x.o.id, orderNo: x.o.orderNo, phone: crmPhone_(x.phone), leadId: res.leadId, status: res.status, was: res.was, tries: Number(x.r && x.r.tries || 0) + 1, at: n.date + ' ' + n.time });
    }
    if (todo.length) lvP_().setProperty('LV_ERR', err);
  } finally { if (lk) lk.releaseLock(); }
  return { done: done, left: todo.length - done, error: err };
}
function lvSyncNow_() { var r = lvSync(); if (r.busy) return { ok: false, error: 'Already working. Try again in a minute.' }; delete MEMO_.CrmSync; var s = lvStatus_(); s.justDone = r.done; return s; }
function lvSwitch_(on) {
  if (on) { var p = lvP_().getProperties(); if (!p.LV_REFRESH && !p.LV_ACCESS) return { ok: false, error: 'Connect the CRM first' }; if (!p.LV_WRITE) return { ok: false, error: 'Connect again and choose "View and make changes"' }; }
  upsert_('Settings', { key: 'lvOn', value: on ? 'TRUE' : 'FALSE' });
  if (on && !setting_('lvSince')) upsert_('Settings', { key: 'lvSince', value: now_().date + ' 00:00' });
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'lvSync') ScriptApp.deleteTrigger(t); });
  if (on) ScriptApp.newTrigger('lvSync').timeBased().everyMinutes(5).create();
  return lvStatus_();
}
function lvOff_() {
  var p = lvP_().getProperties();
  try { if (p.LV_REFRESH) lvPost_('/oauth/revoke', { token: p.LV_REFRESH, client_id: p.LV_CLIENT }); } catch (e) {}
  ['LV_REFRESH', 'LV_ACCESS', 'LV_EXP', 'LV_WHO', 'LV_WRITE', 'LV_ERR', 'LV_STATE'].forEach(function (k) { lvP_().deleteProperty(k); });
  return lvSwitch_(false);
}
function lvStatus_() {
  var p = lvP_().getProperties(), l = sh_('CrmSync') ? rows_('CrmSync') : [], td = lvTodo_();
  return { ok: true, connected: !!(p.LV_REFRESH || p.LV_ACCESS), who: p.LV_WHO || '', write: !!p.LV_WRITE, on: setting_('lvOn') === 'TRUE', error: p.LV_ERR || '',
    done: l.filter(function (r) { return r.status === 'done' || r.status === 'already'; }).length, waiting: td.length, last: l.slice(-5).reverse().map(function (r) { return { orderNo: r.orderNo, status: r.status, at: r.at }; }) };
}
/* ---------- Customers tab: when did each customer first message us, and from which ad ----------
   Reads the Leadvyne CRM sheet ("COUPLO LEADS CRM": Phone, Date, Ad ID, Assigned To) and returns, per phone
   (last 10 digits), every lead row as [date "yyyy-MM-dd HH:mm" IST, Ad ID]. Ad names come from the Meta
   Marketing API with META_ADS_TOKEN (same token as ad spend) and are kept 6 hours in the cache.
   Read only — nothing is written. */
/* FirstMsg sheet: made the first time someone saves a date */
function fmSheet_() {
  var sh = sh_('FirstMsg'); if (sh) return sh;
  sh = SpreadsheetApp.getActiveSpreadsheet().insertSheet('FirstMsg');
  sh.getRange(1, 1, 1, SHEETS.FirstMsg.length).setValues([SHEETS.FirstMsg]).setFontWeight('bold'); sh.setFrozenRows(1); return sh;
}
function fmAll_() { if (!sh_('FirstMsg')) return {}; var m = {}; rows_('FirstMsg').forEach(function (r) { if (r.phone && r.date) m[String(r.phone)] = String(r.date).slice(0, 10); }); return m; }
function fmSave_(phone, date, staffId, n) {
  var p = String(phone || '').replace(/\D/g, ''); if (p.length < 7) return { ok: false, error: 'This customer has no phone number' }; p = p.slice(-10);
  var d = String(date || '').trim();
  if (d && (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d > n.date)) return { ok: false, error: 'Pick a valid date (not in the future)' };
  fmSheet_();
  if (!d) { remove_('FirstMsg', p); return { ok: true, phone: p, date: '' }; }
  upsert_('FirstMsg', { phone: p, date: d, staffId: staffId || '', updatedAt: n.date + ' ' + n.time });
  return { ok: true, phone: p, date: d };
}
function leadMatch_(noAds) { // noAds: skip the Meta ad-name lookup (staff list only needs dates)
  var data = SpreadsheetApp.openById(LEAD_CRM_ID).getSheetByName('Sheet1').getDataRange().getValues();
  var head = data.shift().map(function (h) { return String(h).trim().toLowerCase(); });
  var cPh = head.indexOf('phone'), cDate = head.indexOf('date'), cAd = head.indexOf('ad id'), cWho = head.indexOf('assigned to');
  if (cPh < 0 || cDate < 0) throw new Error('CRM sheet: Phone / Date column not found');
  var leads = {}, adIds = {}, byName = {};
  staffList_().forEach(function (s) { byName[leadName_(s.name)] = s.id; byName[leadName_(s.id.split('-')[0])] = s.id; });
  data.forEach(function (r) {
    var p = String(r[cPh] || '').replace(/\D/g, ''); if (p.length < 7) return; p = p.slice(-10);
    var d = r[cDate]; if (!d) return;
    if (!(d instanceof Date)) d = new Date(String(d).trim().replace(' ', 'T'));
    if (isNaN(d)) return;
    var ad = cAd >= 0 ? String(r[cAd] || '').trim().replace(/\.0+$/, '') : '';
    if (ad) adIds[ad] = 1;
    (leads[p] = leads[p] || []).push([Utilities.formatDate(d, TZ, 'yyyy-MM-dd HH:mm'), ad, cWho >= 0 ? (byName[leadName_(r[cWho])] || '') : '']);
  });
  Object.keys(leads).forEach(function (p) { leads[p].sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; }); });
  var fm = fmAll_(); // dates staff typed after checking WhatsApp — only used when the CRM sheet has no message for that number
  Object.keys(fm).forEach(function (p) { if (!leads[p]) leads[p] = [[fm[p] + ' 00:00', '', '', 'manual']]; });
  var ads = {}, note = '';
  if (!noAds) try { ads = adNames_(Object.keys(adIds)); } catch (e) { note = String(e.message || e); }
  return { ok: true, leads: leads, ads: ads, note: note, synced: setting_('leadSyncLast') || '' };
}
/* owner only: spend per ad from Meta for since..until (yyyy-MM-dd), all ad accounts; kept 1 hour in the cache */
function adSpendByAd_(since, until) {
  if (!/^\d{4}-\d\d-\d\d$/.test(since) || !/^\d{4}-\d\d-\d\d$/.test(until)) throw new Error('Bad dates');
  var cache = CacheService.getScriptCache(), ck = 'adsp_' + since + '_' + until, hit = cache.get(ck);
  if (hit) return { ok: true, ads: JSON.parse(hit), cached: true };
  var c = adSpendProps_();
  if (!c.token || !c.accounts.length) throw new Error('Add META_ADS_TOKEN and META_AD_ACCOUNT in Script properties first');
  var out = {};
  c.accounts.forEach(function (acc) {
    var url = 'https://graph.facebook.com/' + c.version + '/act_' + acc + '/insights?level=ad&fields=ad_id,ad_name,campaign_name,spend&limit=200' +
              '&time_range=' + encodeURIComponent(JSON.stringify({ since: since, until: until })) + '&access_token=' + encodeURIComponent(c.token);
    while (url) {
      var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true }), j = JSON.parse(res.getContentText() || '{}');
      if (res.getResponseCode() !== 200) throw new Error('Meta (act_' + acc + '): ' + ((j.error && j.error.message) || res.getResponseCode()));
      (j.data || []).forEach(function (r) { var o = out[r.ad_id] = out[r.ad_id] || { name: r.ad_name, campaign: r.campaign_name, spend: 0 }; o.spend += Number(r.spend) || 0; });
      url = j.paging && j.paging.next ? j.paging.next : '';
    }
  });
  var js = JSON.stringify(out); if (js.length < 90000) cache.put(ck, js, 3600);
  return { ok: true, ads: out };
}
function adNames_(ids) {
  var out = {}, cache = CacheService.getScriptCache(), need = [];
  ids.forEach(function (id) { var c = cache.get('adn_' + id); if (c) out[id] = JSON.parse(c); else need.push(id); });
  if (!need.length) return out;
  var c = adSpendProps_(); if (!c.token) throw new Error('Ad names need META_ADS_TOKEN in Script properties');
  for (var i = 0; i < need.length; i += 50) {
    var part = need.slice(i, i + 50);
    var url = 'https://graph.facebook.com/' + c.version + '/?ids=' + part.join(',') + '&fields=name,created_time,effective_status,campaign{name},adset{name}&access_token=' + encodeURIComponent(c.token);
    var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true }), j = JSON.parse(res.getContentText() || '{}');
    if (res.getResponseCode() !== 200) {
      /* one bad id makes Meta refuse the whole batch — then ask one by one */
      part.forEach(function (id) {
        var r1 = UrlFetchApp.fetch('https://graph.facebook.com/' + c.version + '/' + id + '?fields=name,created_time,effective_status,campaign{name},adset{name}&access_token=' + encodeURIComponent(c.token), { muteHttpExceptions: true });
        if (r1.getResponseCode() === 200) j[id] = JSON.parse(r1.getContentText());
      });
    }
    part.forEach(function (id) {
      var a = j[id]; if (!a || !a.name) return;
      out[id] = { name: a.name, campaign: a.campaign ? a.campaign.name : '', adset: a.adset ? a.adset.name : '', created: String(a.created_time || '').slice(0, 10), status: a.effective_status || '' };
      cache.put('adn_' + id, JSON.stringify(out[id]), 21600);
    });
  }
  return out;
}
function setupLeadSync() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'syncLeadvyneLeads') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('syncLeadvyneLeads').timeBased().everyHours(1).create();
  var res = syncLeadvyneLeads(); Logger.log(JSON.stringify(res)); return res;
}

/* ---------- Meta Conversions API (CAPI) ----------
   Every order saved in the app is sent to Meta as a "Purchase" event, so Meta Ads can
   see real sales (the Leadvyne CRM order data is not used).
   Orders are sent only CAPI_DELAY_HOURS after they were entered, so a wrong or duplicate order
   deleted (or an amount corrected) within that time never reaches Meta — Meta cannot delete events.
   One-time setup — Apps Script editor → Project Settings (gear) → Script properties → add:
     META_PIXEL_ID     = 1396011689261359  (dataset "couplo design studio" — the one Leadvyne also uses)
     META_CAPI_TOKEN   = Events Manager → that pixel → Settings → Conversions API → Generate access token
     META_TEST_CODE    = (optional) test code from Events Manager → Test events; delete it when testing is done
   Then run capiSetup() once from the editor. The token is kept only in Script properties —
   never paste it into this file (this file is in the GitHub repo).
   Every order sent is logged in the "Capi" sheet (status sent / error). capiSweep() runs every hour,
   sends orders older than CAPI_DELAY_HOURS and retries failures (Meta accepts events up to 7 days old). */
var CAPI_VERSION = 'v23.0';
var CAPI_DELAY_HOURS = 2;

function capiProps_() {
  var p = PropertiesService.getScriptProperties();
  return { pixel: String(p.getProperty('META_PIXEL_ID') || '').trim(), token: String(p.getProperty('META_CAPI_TOKEN') || '').trim(),
           test: String(p.getProperty('META_TEST_CODE') || '').trim(), version: String(p.getProperty('META_API_VERSION') || CAPI_VERSION).trim() };
}
function capiSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('Capi');
  if (!sh) {
    sh = ss.insertSheet('Capi');
    sh.getRange(1, 1, sh.getMaxRows(), SHEETS.Capi.length).setNumberFormat('@');
    sh.getRange(1, 1, 1, SHEETS.Capi.length).setValues([SHEETS.Capi]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}
/* Phone numbers: India is kept as 10 digits (as before); GCC numbers are kept with their country code,
   e.g. 971501234567. Works out the country so Meta gets the right code. */
var GCC_CODES = { '971': ['ae', 9], '966': ['sa', 9], '974': ['qa', 8], '968': ['om', 8], '965': ['kw', 8], '973': ['bh', 8] };
function phoneInfo_(v) {
  var d = String(v || '').replace(/\D/g, '').replace(/^0+/, '');
  for (var cc in GCC_CODES) {
    var g = GCC_CODES[cc];
    if (d.indexOf(cc) === 0 && d.length === cc.length + g[1]) return { stored: d, full: d, country: g[0] };
  }
  var in10 = d.slice(-10);
  return { stored: in10, full: in10.length === 10 ? '91' + in10 : '', country: 'in' };
}
var KERALA_DISTRICTS = ['malappuram','kozhikode','palakkad','thrissur','ernakulam','kannur','kasaragod','wayanad','kollam','thiruvananthapuram','alappuzha','kottayam','idukki','pathanamthitta'];
var TN_DISTRICTS = ['chennai','coimbatore','madurai','tiruchirappalli','salem','tirunelveli','kanyakumari','thanjavur','dindigul','nilgiris','tamilnadu'];
/* state from the district picked in the app (Meta wants lowercase, no spaces); unknown → not sent */
function stateOf_(district) {
  var d = String(district || '').toLowerCase().replace(/[^a-z]/g, '');
  if (KERALA_DISTRICTS.indexOf(d) >= 0) return 'kerala';
  if (TN_DISTRICTS.indexOf(d) >= 0) return 'tamilnadu';
  if (d === 'karnataka') return 'karnataka';
  if (d === 'puducherry') return 'puducherry';
  return '';
}
function phoneNorm_(v) { return phoneInfo_(v).stored; }
function sha256_(v) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, v, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
}
/* 'yyyy-MM-dd HH:mm' (India time) → unix seconds; falls back to now */
function capiTime_(o) {
  var m = String(o.createdAt || '').match(/^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}))?/) ||
          String(o.date || '').match(/^(\d{4})-(\d{2})-(\d{2})/); // old rows without createdAt: order date, noon
  var now = Math.floor(Date.now() / 1000);
  if (!m) return now;
  var t = Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 12), +(m[5] || 0)) / 1000) - 330 * 60; // IST = UTC+5:30
  return t > now ? now : t;
}
/* CTWA Click IDs from the Leadvyne CRM sheet ("CTWA Click ID" / "Ad ID" columns), by full phone number.
   When an order's phone has a Click ID, the Purchase goes to Meta as a WhatsApp (business_messaging)
   event carrying that ctwa_clid, so Meta can tie the sale to the exact click-to-WhatsApp ad.
   Leads from WhatsApp Status ads and leads that did not come from an ad have no Click ID — those
   orders are still sent the old way (action_source "chat"). Newest lead row wins. */
function ctwaMap_() {
  var map = {};
  try {
    var data = SpreadsheetApp.openById(LEAD_CRM_ID).getSheetByName('Sheet1').getDataRange().getValues();
    var head = data.shift().map(function (h) { return String(h).trim().toLowerCase(); });
    var cPh = head.indexOf('phone'), cClid = head.indexOf('ctwa click id'), cAd = head.indexOf('ad id'), cDate = head.indexOf('date');
    if (cPh < 0 || cClid < 0) return map;
    data.forEach(function (r) {
      var clid = String(r[cClid] || '').trim(); if (!clid) return;
      var full = phoneInfo_(r[cPh]).full; if (!full) return;
      var d = cDate >= 0 ? String(r[cDate] instanceof Date ? r[cDate].toISOString() : r[cDate] || '') : '';
      if (!map[full] || d > map[full].date) map[full] = { clid: clid, ad: cAd >= 0 ? String(r[cAd] || '').trim() : '', date: d };
    });
  } catch (e) { Logger.log('ctwaMap_: ' + e); }
  return map;
}
function capiEvent_(o, ctwa) {
  var pi = phoneInfo_(o.phone);
  var ud = { country: [sha256_(pi.country)] };
  var st = pi.country === 'in' ? stateOf_(o.district) : '';
  if (st) ud.st = [sha256_(st)];
  if (pi.full) { ud.ph = [sha256_(pi.full)]; ud.external_id = [sha256_(pi.full)]; }
  var first = String(o.customer || '').trim().toLowerCase().split(/\s+/)[0].replace(/[^a-z]/g, '');
  if (first) ud.fn = [sha256_(first)];
  var city = String(o.district || '').toLowerCase().replace(/[^a-z]/g, '');
  if (city && !/^(karnataka|tamilnadu|otherstate)$/.test(city)) ud.ct = [sha256_(city)];
  var pin = String(o.pincode || '').replace(/\D/g, '');
  if (pin.length === 6) ud.zp = [sha256_(pin)];
  var qty = Number(o.qty) || 1, value = Number(o.amount) || 0;
  var hit = ctwa && pi.full ? ctwa[pi.full] : null;
  var ev = {
    event_name: 'Purchase', event_time: capiTime_(o), event_id: 'order_' + o.id, action_source: 'chat', user_data: ud,
    custom_data: { currency: 'INR', value: value, order_id: String(o.orderNo || o.id), content_type: 'product',
      content_name: String(o.product || ''), content_category: o.type === 'affordable' ? 'affordable' : 'premium',
      contents: orderItems_(o).map(function (x) { var q = Number(x.qty) || 1; return { id: String(x.product || 'order').toLowerCase().replace(/[^a-z0-9]+/g, '-'), quantity: q, item_price: Math.round((Number(x.amount) || 0) / q) }; }),
      num_items: qty }
  };
  if (hit) {   // came from a click-to-WhatsApp ad → WhatsApp business-messaging event with the Click ID (not hashed)
    ev.action_source = 'business_messaging';
    ev.messaging_channel = 'whatsapp';
    ud.whatsapp_business_account_id = wabaId_();   // Meta requires the WhatsApp Business Account ID with ctwa_clid
    ud.ctwa_clid = hit.clid;
  }
  return ev;
}
/* Couplo's WhatsApp Business Account ID (not secret). Script property META_WABA_ID overrides it.
   The dataset (META_PIXEL_ID) must also be connected to this WhatsApp account in Business Settings →
   Data sources → Datasets → Connected assets, or Meta refuses the WhatsApp events. */
var WABA_ID = '891781476894871';
function wabaId_() { return String(PropertiesService.getScriptProperties().getProperty('META_WABA_ID') || WABA_ID).trim(); }
/* WhatsApp ad orders go to the dataset that belongs to the WhatsApp account (script property META_WA_DATASET_ID,
   filled in by waDatasetSetup). Until it is set they go to META_PIXEL_ID as before. */
function waToken_() { return String(PropertiesService.getScriptProperties().getProperty('META_WA_TOKEN') || '').trim(); }
function waProps_(c) {
  var id = String(PropertiesService.getScriptProperties().getProperty('META_WA_DATASET_ID') || '').trim();
  return id ? { pixel: id, token: waToken_() || c.token, test: c.test, version: c.version } : c;
}
/* run once from the editor: finds the WhatsApp account's own dataset, or creates it, and saves its ID.
   The token is sent in a header and never written to the log. */
function waDatasetSetup() {
  var c = capiProps_();
  c.token = waToken_() || c.token;   // META_WA_TOKEN: a token with WhatsApp permissions, used only for WhatsApp ad orders
  if (!c.token) throw new Error('META_WA_TOKEN not set');
  var url = 'https://graph.facebook.com/' + c.version + '/' + wabaId_() + '/dataset';
  function call(method) {
    var res = UrlFetchApp.fetch(url, { method: method, headers: { Authorization: 'Bearer ' + c.token }, muteHttpExceptions: true });
    var body = {}; try { body = JSON.parse(res.getContentText()); } catch (e) {}
    var id = body.id || (body.data && body.data[0] && body.data[0].id) || (body.dataset && body.dataset.id) || '';
    var er = body.error || {};
    Logger.log(method.toUpperCase() + ' dataset: HTTP ' + res.getResponseCode() + (id ? ' id ' + id : '') +
      (er.message ? ' error: ' + er.message + ' (code ' + er.code + ', subcode ' + (er.error_subcode || '-') + ')' : ''));
    return { id: String(id), error: er.message || '' };
  }
  var r = call('get');
  if (!r.id && !r.error) r = call('post');
  if (!r.id) { Logger.log('NOT LINKED, nothing changed'); return r; }
  PropertiesService.getScriptProperties().setProperty('META_WA_DATASET_ID', r.id);
  Logger.log('LINKED: WhatsApp dataset ' + r.id + ' saved');
  return r;
}
/* sends orders to Meta; returns { sent, failed, error } */
function capiPost_(orders) {
  var c = capiProps_();
  if (!c.pixel || !c.token) return { sent: 0, failed: orders.length, error: 'META_PIXEL_ID / META_CAPI_TOKEN not set in Script properties' };
  var ctwa = ctwaMap_();
  orders.forEach(function (o) { o._ctwa = !!ctwa[phoneInfo_(o.phone).full]; });
  var plain = orders.filter(function (o) { return !o._ctwa; }), wa = orders.filter(function (o) { return o._ctwa; });
  var per = {}, sent = 0, failed = 0, errors = [];
  function keep(list, r) {
    list.forEach(function (o) { per[o.id] = { error: r.error, note: r.note, test: r.test }; });
    sent += r.sent; failed += r.failed; if (r.error) errors.push(r.error);
  }
  if (plain.length) keep(plain, capiSend_(c, plain, null));
  /* WhatsApp (ctwa_clid) orders go one at a time, so one refused event cannot pull down the others.
     Safety net: if Meta refuses one, that order is sent the old way so no Purchase is lost;
     the Capi sheet note says why */
  wa.forEach(function (o) {
    var r = capiSend_(waProps_(c), [o], ctwa);
    if (r.error) {
      var why = r.error;
      o._ctwa = false;
      r = capiSend_(c, [o], null);
      if (!r.error) r.note = ('ctwa refused, sent as chat: ' + why).slice(0, 500);
    }
    keep([o], r);
  });
  return { sent: sent, failed: failed, error: errors[0], per: per, test: !!c.test };
}
/* run from the editor to check the WhatsApp (ctwa_clid) event without touching real data:
   add META_TEST_CODE (Events Manager → Test events) in Script properties first, run this, read the log,
   then delete META_TEST_CODE. Sends the newest order (last 7 days) whose phone has a Click ID, as a test event only.
   Nothing is written to the Capi sheet. */
function capiTestCtwa() {
  var c = capiProps_();
  if (!c.pixel || !c.token) throw new Error('META_PIXEL_ID / META_CAPI_TOKEN not set');
  if (!c.test) throw new Error('Add META_TEST_CODE in Script properties first, so this goes as a test event only');
  var ctwa = ctwaMap_(), oldest = Math.floor(Date.now() / 1000) - 7 * 86400;
  var o = rows_('Orders').filter(function (x) { return Number(x.amount) > 0 && capiTime_(x) > oldest && ctwa[phoneInfo_(x.phone).full]; })
    .sort(function (a, b) { return capiTime_(b) - capiTime_(a); })[0];
  if (!o) throw new Error('No order in the last 7 days whose phone has a Click ID in the CRM sheet');
  var r = capiSend_(waProps_(c), [o], ctwa);
  Logger.log('Order ' + o.orderNo + ' → ' + (r.error ? 'REFUSED: ' + r.error : 'OK — Meta accepted the WhatsApp (ctwa_clid) test event'));
  return r;
}
function capiSend_(c, orders, ctwa) {
  var payload = { data: orders.map(function (o) { return capiEvent_(o, ctwa); }), access_token: c.token };
  if (c.test) payload.test_event_code = c.test;
  var res = UrlFetchApp.fetch('https://graph.facebook.com/' + c.version + '/' + c.pixel + '/events',
    { method: 'post', contentType: 'application/json', payload: JSON.stringify(payload), muteHttpExceptions: true });
  var code = res.getResponseCode(), body = res.getContentText();
  if (code === 200) return { sent: orders.length, failed: 0, test: !!c.test };
  /* keep Meta's full reason (user title/message + subcode), not just "Invalid parameter",
     so the Capi sheet note says exactly why a WhatsApp (ctwa_clid) event was refused */
  var msg = body;
  try {
    var er = JSON.parse(body).error || {};
    msg = [er.message, er.error_user_title, er.error_user_msg].filter(function (x) { return x; }).join(' — ') +
          (er.error_subcode ? ' (subcode ' + er.error_subcode + ')' : '');
  } catch (e) {}
  return { sent: 0, failed: orders.length, error: 'HTTP ' + code + ': ' + msg };
}
function capiLog_(o, r) {
  if (r.per && r.per[o.id]) r = r.per[o.id];
  var n = now_();
  upsert_('Capi', { id: o.id, status: r.error ? 'error' : (r.test ? 'test' : 'sent'), sentAt: n.date + ' ' + n.time,
    orderNo: o.orderNo, value: o.amount, note: r.error ? String(r.error).slice(0, 500) : (o._ctwa ? 'whatsapp ad (ctwa_clid)' : String(r.note || '').slice(0, 500)) });
}
/* hourly: send orders entered 2+ hours ago (and within 7 days) that are not yet "sent" in the Capi sheet */
function capiSweep() {
  if (!capiProps_().token) return { ok: false, error: 'CAPI not set up' };
  capiSheet_();
  var done = {}; rows_('Capi').forEach(function (r) { if (r.status === 'sent') done[r.id] = 1; });
  var nowS = Math.floor(Date.now() / 1000), oldest = nowS - 7 * 86400 + 3600, newest = nowS - CAPI_DELAY_HOURS * 3600;
  var todo = rows_('Orders').filter(function (o) { var t = capiTime_(o); return !done[o.id] && Number(o.amount) > 0 && t > oldest && t <= newest; });
  var sent = 0, errors = [];
  for (var i = 0; i < todo.length; i += 50) {
    var batch = todo.slice(i, i + 50), r = capiPost_(batch);
    batch.forEach(function (o) { capiLog_(o, r); });
    sent += r.sent; if (r.error) errors.push(r.error);
  }
  Logger.log('CAPI sweep: ' + sent + ' sent of ' + todo.length + (errors.length ? ' — ' + errors[0] : ''));
  return { ok: !errors.length, sent: sent, total: todo.length, error: errors[0] };
}
/* run once from the editor after adding the Script properties: checks the settings,
   sends the last 7 days of orders, and turns on the hourly retry */
function capiSetup() {
  var c = capiProps_();
  if (!c.pixel || !c.token) throw new Error('Add META_PIXEL_ID and META_CAPI_TOKEN in Project Settings → Script properties first.');
  capiSheet_();
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'capiSweep') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('capiSweep').timeBased().everyHours(1).create();
  var r = capiSweep();
  Logger.log(JSON.stringify(r));
  if (r.error) throw new Error('Meta said: ' + r.error);
  return r;
}

/* =====================================================================
   WEEKLY ARENA (Nov 2026)
   Points only for work ABOVE normal; minus only for mistakes that cost money.
   Week = Monday to Sunday. Everything is worked out live from the sheets,
   so changing a rule here changes the whole board at once.
   ===================================================================== */
var ARENA_DEFAULTS = { salesDailyMin: '5', salesMonthTarget: '100', teamWeekTarget: '100', premiumPts: '5', mediaDailyMin: '2', accountsBy: '17:30', prizeMin: '30', prizeAmount: '500', prizeWho: 'all' };
function arenaSet_(k) { var v = setting_('arena_' + k); return v === '' ? ARENA_DEFAULTS[k] : v; }
function arenaNum_(k) { return Number(arenaSet_(k)) || 0; }

/* one-time: new sheets, the two new Orders columns, and Hiba → Design, Mashida → Accounts */
function arenaSetup_() {
  if (setting_('arenaVersion') === '1') return;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ['Media', 'Happy', 'Accounts', 'Issues', 'Bonus'].forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    sh.getRange(1, 1, sh.getMaxRows(), SHEETS[name].length).setNumberFormat('@');
    sh.getRange(1, 1, 1, SHEETS[name].length).setValues([SHEETS[name]]).setFontWeight('bold');
    sh.setFrozenRows(1);
  });
  var oc = SHEETS.Orders, os = sh_('Orders');
  os.getRange(1, 1, 1, oc.length).setValues([oc]).setFontWeight('bold');
  os.getRange(2, oc.length - 1, Math.max(1, os.getMaxRows() - 1), 2).setNumberFormat('@');
  var st = sh_('Staff');
  rows_('Staff').forEach(function (r) {
    if (r.id === 'hiba') st.getRange(r._row, 3).setValue('Design');
    else if (r.id === 'mashida') st.getRange(r._row, 3).setValue('Accounts');
  });
  forget_('Staff'); forget_('Orders');
  upsert_('Settings', { key: 'arenaVersion', value: '1' });
  if (!setting_('arenaStart')) upsert_('Settings', { key: 'arenaStart', value: now_().date }); // minus points only count from this day
}

/* Courier list (Dispatch → Couriers): name, contact person, phone, tracking link, main/sometimes, active.
   Owner and staff with Orders access can change it. India Post always stays (all COD goes by India Post). */
var COURIER_DEFAULT_ = [
  { name: 'Speed and Safe', person: '', phone: '', link: 'https://www.gokulamspeedandsafe.com/speedandsafe-tracking/', kind: 'main', active: true },
  { name: 'India Post', person: '', phone: '', link: 'https://www.indiapost.gov.in/', kind: 'main', active: true },
  { name: 'ST Courier', person: '', phone: '', link: 'https://stcourier.com/', kind: 'sometimes', active: true },
  { name: 'DTDC', person: '', phone: '', link: 'https://www.dtdc.com/track-your-shipment/', kind: 'sometimes', active: true },
  { name: 'Professional Couriers', person: '', phone: '', link: 'https://www.tpcindia.com/', kind: 'sometimes', active: true }
];
function couriers_() {
  try { var v = JSON.parse(setting_('couriers') || 'null'); if (v && v.length) return v; } catch (e) {}
  return COURIER_DEFAULT_;
}
function cleanCouriers_(list) {
  var out = [], seen = {};
  (list || []).slice(0, 40).forEach(function (c) {
    var nm = String(c && c.name || '').replace(/\s+/g, ' ').trim().slice(0, 40); if (!nm) return;
    var k = nm.toLowerCase(); if (seen[k]) return; seen[k] = 1;
    var ln = String(c.link || '').trim().slice(0, 300); if (ln && !/^https?:\/\//i.test(ln)) ln = 'https://' + ln;
    out.push({ name: nm, person: String(c.person || '').trim().slice(0, 60), phone: String(c.phone || '').replace(/[^\d+ ]/g, '').trim().slice(0, 20),
      link: ln, kind: c.kind === 'sometimes' ? 'sometimes' : 'main', active: c.active !== false });
  });
  var ip = out.filter(function (c) { return /india\s*post/i.test(c.name); })[0];
  if (!ip) out.unshift({ name: 'India Post', person: '', phone: '', link: 'https://www.indiapost.gov.in/', kind: 'main', active: true });
  else ip.active = true;
  return out;
}
function dispatchDays_() {
  var dd = { premium: 5, affordable: 3 };
  try { var sv = JSON.parse(setting_('dispatchDays') || '{}'); if (sv.premium) dd.premium = +sv.premium; if (sv.affordable) dd.affordable = +sv.affordable; } catch (e) {}
  return dd;
}
/* when an order is edited, keep the design / dispatch times it already had */
function keepStages_(o, old, n) {
  o.designDoneAt = old ? (old.designDoneAt || '') : '';
  o.designStartAt = old ? (old.designStartAt || '') : '';
  var was = old ? old.dispatchedAt || '' : '';
  o.dispatchedAt = o.dispatched === 'TRUE' ? (was || n.date + ' ' + n.time) : '';
  /* COD tracking (COD tab) is never wiped by an order edit */
  ['codStatus', 'courier', 'awb', 'trackBy', 'trackAt', 'ipStatus', 'ipLast', 'ipAt', 'codAt', 'delayNote'].forEach(function (k) { o[k] = old ? (old[k] || '') : ''; });
}

/* ---- dates ---- */
function ad_(ds, k) { var d = new Date(ds + 'T12:00:00'); d.setDate(d.getDate() + k); return Utilities.formatDate(d, TZ, 'yyyy-MM-dd'); }
function weekOf_(ds) { var d = new Date(ds + 'T12:00:00'), dow = (d.getDay() + 6) % 7; var from = ad_(ds, -dow); return { from: from, to: ad_(from, 6) }; }
function inRange_(ds, r) { ds = String(ds || '').slice(0, 10); return ds >= r.from && ds <= r.to; }
/* Mon–Sat that are not office holidays */
function workDays_(from, to) {
  var h = holidays_(), out = [];
  for (var d = from; d <= to; d = ad_(d, 1)) { if (new Date(d + 'T12:00:00').getDay() !== 0 && !h[d]) out.push(d); }
  return out;
}

/* ---- who is in which arena section ---- */
function arenaSection_(s) {
  var c = cats_(s.role, s.sales);
  if (c.indexOf('Sales') >= 0) return 'Sales';
  if (c.indexOf('Design') >= 0) return 'Design';
  if (c.indexOf('Printing') >= 0) return 'Printing';
  if (c.indexOf('Media') >= 0) return 'Media';
  if (c.indexOf('Accounts') >= 0) return 'Accounts';
  return '';
}
function arenaStaff_() {
  return staffList_().filter(function (s) { return s.active; }).map(function (s) {
    return { id: s.id, name: s.name, order: s.order, section: arenaSection_(s), cats: cats_(s.role, s.sales) };
  }).filter(function (s) { return s.section; });
}

/* ---- the scoring ---- returns { staffId: { pts, lines:[{date,why,pts}] } } */
function arenaScore_(wk, today) {
  var people = arenaStaff_(), res = {}, add = function (id, date, why, p) { if (!res[id] || !p) return; res[id].pts += p; res[id].lines.push({ date: date, why: why, pts: p }); };
  people.forEach(function (s) { res[s.id] = { pts: 0, lines: [] }; });
  var orders = rows_('Orders'), wkOrders = orders.filter(function (o) { return inRange_(o.date, wk); });
  var issues = rows_('Issues').filter(function (x) { return x.status === 'approved' && inRange_(x.date, wk); });
  var blamed = {}; issues.forEach(function (x) { (blamed[x.blame] = blamed[x.blame] || []).push(x); });
  var dmin = arenaNum_('salesDailyMin'), prem = arenaNum_('premiumPts');
  var leads = {}; rows_('Sales').forEach(function (r) { if (inRange_(r.date, wk)) leads[r.staffId] = (leads[r.staffId] || 0) + (Number(r.leads) || 0); });
  var best = null, start = setting_('arenaStart') || '2000-01-01';
  people.forEach(function (s) {
    var mine = blamed[s.id] || [];
    mine.forEach(function (x) { add(s.id, x.date, (x.kind || 'reprint').toUpperCase() + ' · ' + x.orderNo, -10); });
    if (s.section === 'Sales') {
      var my = wkOrders.filter(function (o) { return o.staffId === s.id; }), byDay = {}, late = 0;
      my.forEach(function (o) {
        byDay[o.date] = (byDay[o.date] || 0) + 1;
        if (o.type === 'premium') add(s.id, o.date, 'Premium order ' + o.orderNo, prem);
        if (o.date >= start && o.createdAt && o.createdAt.slice(0, 10) > o.date) { late++; add(s.id, o.date, 'Entered late ' + o.orderNo, -10); }
      });
      Object.keys(byDay).forEach(function (d) { if (byDay[d] > dmin) add(s.id, d, (byDay[d] - dmin) + ' orders above ' + dmin, (byDay[d] - dmin) * 10); });
      if (my.length && !late) add(s.id, wk.to, 'All orders entered on time', 10);
      var L = leads[s.id] || 0;
      if (L >= 20) { var conv = my.length / L; if (!best || conv > best.conv) best = { id: s.id, conv: conv }; }
    }
    if (s.section === 'Design') {
      var due = wkOrders.filter(function (o) { return o.date < today && o.date >= start; }), lateD = 0;
      due.forEach(function (o) {
        var dd = String(o.designDoneAt || '').slice(0, 10);
        if (!dd || dd > ad_(o.date, 1)) { lateD++; add(s.id, o.date, 'Design late ' + o.orderNo, -5); }
      });
      if (due.length && !lateD) add(s.id, wk.to, 'No pending design all week', 15);
      if (due.length && !mine.length) add(s.id, wk.to, 'Zero design mistakes', 20);
    }
    if (s.section === 'Printing') {
      var sent = orders.filter(function (o) { return inRange_(o.dispatchedAt, wk); });
      sent.forEach(function (o) { if (o.designDoneAt && o.dispatchedAt.slice(0, 10) === o.designDoneAt.slice(0, 10)) add(s.id, o.dispatchedAt.slice(0, 10), 'Same-day dispatch ' + o.orderNo, 2); });
      if (sent.length && !mine.length) add(s.id, wk.to, 'Zero print mistakes', 20);
    }
    if (s.section === 'Media' || s.cats.indexOf('Media') >= 0) {
      var media = rows_('Media').filter(function (m) { return m.staffId === s.id && inRange_(m.date, wk); }), ap = {};
      media.forEach(function (m) {
        var re = Number(m.reedits) || 0;
        if (re) add(s.id, m.date, 'Re-edit × ' + re + ' · ' + m.title, -5 * re);
        if (m.status === 'approved') { ap[m.date] = (ap[m.date] || 0) + 1; if (!re) add(s.id, m.date, 'Approved first time · ' + m.title, 3); }
      });
      var mmin = arenaNum_('mediaDailyMin');
      Object.keys(ap).forEach(function (d) { if (ap[d] > mmin) add(s.id, d, (ap[d] - mmin) + ' videos above ' + mmin, (ap[d] - mmin) * 10); });
    }
    if (s.section === 'Accounts') {
      var reps = {}; rows_('Accounts').forEach(function (r) { if (inRange_(r.date, wk)) reps[r.date] = r; });
      var by = arenaSet_('accountsBy'), days = workDays_(wk.from > start ? wk.from : start, today < wk.to ? ad_(today, -1) : wk.to), miss = 0, onTime = 0, vend = false;
      days.forEach(function (d) {
        var r = reps[d];
        if (!r) { miss++; add(s.id, d, 'Daily balance report missing', -5); return; }
        if (r.submittedAt.slice(0, 10) === d && r.submittedAt.slice(11, 16) <= by) onTime++;
      });
      Object.keys(reps).forEach(function (d) { var r = reps[d]; if (r.mismatch === 'TRUE' && r.fixed === 'TRUE') add(s.id, d, 'Mismatch found and fixed', 10); if (r.vendors === 'TRUE') vend = true; });
      if (days.length && !miss && onTime === days.length) add(s.id, wk.to, 'All reports before ' + by, 10);
      if (vend) add(s.id, wk.to, 'Vendor balance report', 10);
    }
  });
  if (best) add(best.id, wk.to, 'Best conversion of the week (' + Math.round(best.conv * 1000) / 10 + '%)', 20);
  rows_('Happy').forEach(function (h) { if (inRange_(h.date, wk) && Number(h.count)) add(h.staffId, h.date, h.count + ' happy customer moment(s)', 5 * Number(h.count)); });
  rows_('Bonus').forEach(function (x) { if (inRange_(x.date, wk)) add(x.staffId, x.date, x.note || 'Admin', Number(x.points) || 0); });
  return res;
}

/* month points = every week's points whose date falls in that month (week bonuses are dated on the week's Sunday) */
function arenaMonthScore_(month, today) {
  var from = month + '-01', to = Utilities.formatDate(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0), TZ, 'yyyy-MM-dd'), res = {};
  for (var w = weekOf_(from); w.from <= to; w = weekOf_(ad_(w.from, 7))) {
    if (w.from > today) break;
    var sc = arenaScore_(w, today);
    Object.keys(sc).forEach(function (id) {
      var r = res[id] = res[id] || { pts: 0, lines: [] };
      sc[id].lines.forEach(function (l) { if (l.date >= from && l.date <= to) { r.pts += l.pts; r.lines.push(l); } });
    });
  }
  return { range: { from: from, to: to }, sc: res };
}
/* ---- Weekly prize (Dec 2026): best sales person each week; whoever reaches prizeMin orders (Mon–Sun) gets prizeAmount.
   An order = one customer on one day (split rows of the same customer/day count once). prizeWho: 'all' = everyone who reaches it, 'top' = only the best. */
function prizeCount_(orders, staffId, wk) {
  var seen = {}, n = 0, amt = 0, prem = 0;
  orders.forEach(function (o) {
    if (o.staffId !== staffId || !inRange_(o.date, wk)) return;
    var k = String(o.date).slice(0, 10) + '|' + (String(o.phone || '').replace(/\D/g, '').slice(-10) || String(o.orderNo || '').toUpperCase().replace(/\s+/g, ''));
    amt += Number(o.amount) || 0;
    if (!seen[k]) { seen[k] = 1; n++; if (o.type !== 'affordable') prem++; }
  });
  return { orders: n, sales: amt, premium: prem };
}
function prizeWeeks_(today, nWeeks) {
  var orders = rows_('Orders'), sales = arenaStaff_().filter(function (s) { return s.section === 'Sales'; });
  var min = arenaNum_('prizeMin') || 30, amount = arenaNum_('prizeAmount'), who = arenaSet_('prizeWho') === 'top' ? 'top' : 'all';
  var paid = {}; rows_('Settings').forEach(function (r) { if (String(r.key).indexOf('prize_paid_') === 0 && r.value) paid[String(r.key).slice(11)] = r.value; });
  var weeks = [], wk = weekOf_(today);
  for (var i = 0; i < nWeeks; i++) {
    var rows = sales.map(function (s) { var c = prizeCount_(orders, s.id, wk); return { id: s.id, name: s.name, orders: c.orders, sales: c.sales, premium: c.premium }; })
      .sort(function (a, b) { return b.orders - a.orders || b.sales - a.sales; });
    var best = rows[0] && rows[0].orders ? rows[0].id : '';
    rows.forEach(function (r, j) {
      r.best = r.id === best;
      r.wins = r.orders >= min && (who === 'all' || j === 0);
      var pk = wk.from + '_' + r.id; if (paid[pk]) r.paid = paid[pk];
    });
    weeks.push({ from: wk.from, to: wk.to, current: today <= wk.to, rows: rows });
    wk = weekOf_(ad_(wk.from, -7));
  }
  return { min: min, amount: amount, who: who, weeks: weeks };
}
/* the whole board for one week (or one month) + order targets for the month */
function arenaBoard_(day, today, period) {
  var month = day.slice(0, 7), wk = weekOf_(day), people = arenaStaff_(), sc, range;
  if (period === 'month') { var ms = arenaMonthScore_(month, today); sc = ms.sc; range = ms.range; } else { sc = arenaScore_(wk, today); range = wk; }
  people.forEach(function (s) { sc[s.id] = sc[s.id] || { pts: 0, lines: [] }; });
  var orders = rows_('Orders');
  var mt = arenaNum_('salesMonthTarget'), wt = arenaNum_('teamWeekTarget');
  var mEnd = Utilities.formatDate(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0), TZ, 'yyyy-MM-dd');
  var left = workDays_(today > month + '-01' ? today : month + '-01', mEnd).length || 1;
  var leads = {}; rows_('Sales').forEach(function (r) { if (r.date.indexOf(month) === 0) leads[r.staffId] = (leads[r.staffId] || 0) + (Number(r.leads) || 0); });
  var board = people.map(function (s) {
    var r = { id: s.id, name: s.name, section: s.section, pts: sc[s.id].pts, lines: sc[s.id].lines };
    if (s.section === 'Sales') {
      var mo = orders.filter(function (o) { return o.staffId === s.id && o.date.indexOf(month) === 0; }).length;
      r.month = mo; r.target = mt; r.left = Math.max(0, mt - mo); r.perDay = Math.round(r.left / left * 10) / 10;
      r.week = orders.filter(function (o) { return o.staffId === s.id && inRange_(o.date, wk); }).length;
      r.leads = leads[s.id] || 0; r.conv = r.leads ? Math.round(mo / r.leads * 1000) / 10 : null;
      r.incentive = Math.max(0, mo - mt);
      r.prizeWeek = prizeCount_(orders, s.id, wk).orders; r.prizeMin = arenaNum_('prizeMin') || 30;
    }
    return r;
  }).sort(function (a, b) { return b.pts - a.pts; });
  var teamWeek = orders.filter(function (o) { return inRange_(o.date, wk); }).length;
  var teamMonth = orders.filter(function (o) { return o.date.indexOf(month) === 0; }).length;
  var nSales = people.filter(function (s) { return s.section === 'Sales'; }).length;
  return { period: period === 'month' ? 'month' : 'week', range: range, month: month, week: wk, today: today, board: board, team: { week: teamWeek, weekTarget: wt, month: teamMonth, monthTarget: mt * nSales, daysLeft: left } };
}

/* actions any logged-in staff can do (staffId + PIN) */
function arenaStaffAction_(b, n) {
  var A = { arenaMe: 1, mediaAdd: 1, mediaLink: 1, designStart: 1, designDone: 1, dispatchDone: 1, delayNote: 1, issueAdd: 1, happySave: 1, accountsSave: 1 };
  if (!A[b.action]) return null;
  var me = staffList_().filter(function (x) { return x.id === b.staffId; })[0];
  if (!me) return { ok: false, error: 'Staff not found' };
  if (me.pin && String(me.pin) !== String(b.pin)) return { ok: false, error: 'Wrong PIN' };
  var cats = cats_(me.role, me.sales), sec = arenaSection_(me), stamp = n.date + ' ' + n.time;
  var can = function (c) { return cats.indexOf(c) >= 0 || (c === 'Accounts' && sec === 'Accounts'); };
  var order = function () { return rows_('Orders').filter(function (o) { return o.id === b.orderId; })[0]; };
  switch (b.action) {
    case 'arenaMe': {
      var bd = arenaBoard_(/^\d{4}-\d{2}-\d{2}$/.test(String(b.day)) ? String(b.day) : n.date, n.date, b.period), out = { ok: true, me: me.id, section: sec, cats: cats, arena: bd };
      var recent = ad_(n.date, -30);
      if (can('Media')) out.media = rows_('Media').filter(function (m) { return m.staffId === me.id && m.date >= recent; }).reverse();
      if (can('Design') || can('Printing')) {
        out.queue = rows_('Orders').filter(function (o) { return o.date >= recent && o.dispatched !== 'TRUE'; })
          .map(function (o) { return { id: o.id, orderNo: o.orderNo, date: o.date, staffId: o.staffId, customer: o.customer, product: o.product, type: o.type, items: o.items || '', designStartAt: o.designStartAt || '', designDoneAt: o.designDoneAt || '', delayNote: o.delayNote || '' }; });
        /* print checklist: orders already dispatched, so they can still be ticked and their pieces counted */
        if (can('Printing')) out.sentRecent = rows_('Orders').filter(function (o) { return o.date >= recent && o.dispatched === 'TRUE'; })
          .map(function (o) { return { id: o.id, orderNo: o.orderNo, date: o.date, staffId: o.staffId, product: o.product, type: o.type, items: o.items || '', dispatchedAt: o.dispatchedAt || '' }; });
        out.dsp = { days: dispatchDays_(), holidays: holidays_() };
      }
      if (can('Printing') || can('Design')) out.issues = rows_('Issues').filter(function (x) { return x.date >= recent; }).reverse();
      if (can('Accounts')) {
        out.accounts = rows_('Accounts').filter(function (r) { return r.date >= recent; });
        out.happy = rows_('Happy').filter(function (h) { return h.date >= ad_(n.date, -40); });
        out.salesStaff = staffList_().filter(function (s) { return s.sales || s.id === 'foumidha'; }).map(function (s) { return { id: s.id, name: s.name, order: s.order, active: s.active }; });
      }
      out.staffNames = staffList_().map(function (s) { return { id: s.id, name: s.name, sales: s.sales, section: arenaSection_(s) }; });
      return out;
    }
    case 'mediaAdd': {
      if (!can('Media')) return { ok: false, error: 'Only media staff' };
      var m = { id: 'm' + new Date().getTime().toString(36) + Math.floor(Math.random() * 1e6).toString(36), date: /^\d{4}-\d{2}-\d{2}$/.test(String(b.date)) && b.date <= n.date && b.date >= ad_(n.date, -3) ? b.date : n.date, staffId: me.id,
        product: String(b.product || '').trim(), concept: String(b.concept || '').trim(), title: String(b.title || '').trim(), status: 'pending', reedits: '0', igLink: '', createdAt: stamp, decidedAt: '' };
      if (!m.product && !m.title) return { ok: false, error: 'Enter product or a name' };
      upsert_('Media', m); return { ok: true, item: m };
    }
    case 'mediaLink': {
      var mi = findRow_('Media', b.id);
      if (!mi || mi.staffId !== me.id) return { ok: false, error: 'Video not found' };
      var link = String(b.igLink || '').trim();
      if (link && !/^https?:\/\/(www\.)?instagram\.com\//i.test(link)) return { ok: false, error: 'Paste the Instagram post link' };
      mi.igLink = link; if (mi.status === 'reedit') mi.status = 'pending'; upsert_('Media', mi); return { ok: true, item: mi };
    }
    case 'designStart': { // Hiba taps Start when she actually begins the design (true start time, not the WhatsApp list time)
      if (!can('Design')) return { ok: false, error: 'Only design staff' };
      ordersHeader_();
      var ids = [].concat(b.orderIds || b.orderId || []), done = [];
      rows_('Orders').filter(function (x) { return ids.indexOf(x.id) >= 0; }).forEach(function (x) {
        x.designStartAt = b.undo ? '' : (x.designStartAt || stamp); upsert_('Orders', x); done.push(x);
      });
      if (!done.length) return { ok: false, error: 'Order not found' };
      return { ok: true, orders: done };
    }
    case 'designDone': {
      if (!can('Design')) return { ok: false, error: 'Only design staff' };
      var o = order(); if (!o) return { ok: false, error: 'Order not found' };
      ordersHeader_(); o.designDoneAt = b.undo ? '' : (o.designDoneAt || stamp); upsert_('Orders', o); return { ok: true, order: o };
    }
    case 'dispatchDone': {
      if (!can('Printing')) return { ok: false, error: 'Only printing staff' };
      var p = order(); if (!p) return { ok: false, error: 'Order not found' };
      p.dispatched = 'TRUE'; p.dispatchedAt = p.dispatchedAt || stamp; upsert_('Orders', p); return { ok: true, order: p };
    }
    case 'delayNote': { // design / printing staff: why this order is late
      if (!can('Design') && !can('Printing')) return { ok: false, error: 'Only design or printing staff' };
      var dn = order(); if (!dn) return { ok: false, error: 'Order not found' };
      var why = String(b.note || '').trim().slice(0, 300);
      if (why.length < 5) return { ok: false, error: 'Write the reason (at least 5 letters)' };
      ordersColsFix_(); dn.delayNote = why + ' · ' + me.name + ' ' + n.date.slice(8) + '/' + n.date.slice(5, 7) + ' ' + n.time;
      upsert_('Orders', dn); return { ok: true, delayNote: dn.delayNote };
    }
    case 'issueAdd': {
      var kinds = ['reprint', 'damage', 'rework'];
      if (kinds.indexOf(b.kind) < 0) return { ok: false, error: 'Pick reprint, damage or rework' };
      if (!String(b.orderNo || '').trim()) return { ok: false, error: 'Enter the order number' };
      var det = String(b.note || '').trim();
      if (det.length < 10) return { ok: false, error: 'Write the full reason (at least 10 letters)' };
      var x = { id: 'i' + new Date().getTime().toString(36) + Math.floor(Math.random() * 1e6).toString(36), date: n.date, orderNo: String(b.orderNo).trim().toUpperCase(), kind: b.kind, blame: String(b.blame || ''), note: det, by: me.id, status: 'pending', createdAt: stamp };
      upsert_('Issues', x); return { ok: true, issue: x };
    }
    case 'happySave': {
      if (!can('Accounts') && !can('HR')) return { ok: false, error: 'Only accounts staff' };
      var hd = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date)) && b.date <= n.date ? b.date : n.date, counts = b.counts || {};
      Object.keys(counts).forEach(function (sid) {
        var c = Math.max(0, Math.floor(Number(counts[sid]) || 0)), k = hd + '__' + sid, was = findRow_('Happy', k);
        if (!c && !was) return;
        upsert_('Happy', { key: k, date: hd, staffId: sid, count: String(c), by: me.id, updatedAt: stamp });
      });
      return { ok: true, happy: rows_('Happy').filter(function (h) { return h.date >= ad_(n.date, -40); }) };
    }
    case 'accountsSave': {
      if (!can('Accounts')) return { ok: false, error: 'Only accounts staff' };
      var ad = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date)) && b.date <= n.date ? b.date : n.date, k2 = ad + '__' + me.id, old = findRow_('Accounts', k2);
      var r = { key: k2, date: ad, staffId: me.id, banks: JSON.stringify(b.banks || []), cash: String(Number(b.cash) || 0), expenses: String(Number(b.expenses) || 0),
        mismatch: b.mismatch ? 'TRUE' : 'FALSE', fixed: b.fixed ? 'TRUE' : 'FALSE', vendors: b.vendors ? 'TRUE' : 'FALSE', note: String(b.note || '').trim(), submittedAt: old ? old.submittedAt : stamp };
      upsert_('Accounts', r); return { ok: true, report: r };
    }
  }
  return null;
}

/* admin-only arena actions (admin PIN already checked) */
function arenaAdminAction_(b, n) {
  switch (b.action) {
    case 'arenaAdmin': {
      var day = /^\d{4}-\d{2}-\d{2}$/.test(String(b.day)) ? String(b.day) : n.date;
      var out = arenaBoard_(day, n.date, b.period);
      out.ok = true;
      out.pendingMedia = rows_('Media').filter(function (m) { return m.status === 'pending'; });
      out.recentMedia = rows_('Media').filter(function (m) { return m.date >= ad_(n.date, -14); }).reverse();
      out.pendingIssues = rows_('Issues').filter(function (x) { return x.status === 'pending'; });
      out.accounts = rows_('Accounts').filter(function (r) { return r.date >= ad_(n.date, -14); }).reverse();
      out.bonus = rows_('Bonus').filter(function (x) { return inRange_(x.date, out.range); });
      out.settings = {}; Object.keys(ARENA_DEFAULTS).forEach(function (k) { out.settings[k] = arenaSet_(k); });
      out.prize = prizeWeeks_(n.date, 8);
      out.staffNames = staffList_().map(function (s) { return { id: s.id, name: s.name, sales: s.sales, section: arenaSection_(s) }; });
      return out;
    }
    case 'mediaDecide': {
      var m = findRow_('Media', b.id); if (!m) return { ok: false, error: 'Video not found' };
      if (b.status === 'approved') m.status = 'approved';
      else if (b.status === 'reedit') { m.status = 'reedit'; m.reedits = String((Number(m.reedits) || 0) + 1); }
      else return { ok: false, error: 'Pick Approved or Re-edit' };
      m.decidedAt = n.date + ' ' + n.time; upsert_('Media', m); return { ok: true, item: m };
    }
    case 'issueDecide': {
      var x = findRow_('Issues', b.id); if (!x) return { ok: false, error: 'Not found' };
      if (['approved', 'rejected'].indexOf(b.status) < 0) return { ok: false, error: 'Pick approve or reject' };
      x.status = b.status; if (b.blame != null) x.blame = String(b.blame); upsert_('Issues', x); return { ok: true, issue: x };
    }
    case 'bonusAdd': {
      var pts = Math.round(Number(b.points) || 0);
      if (!b.staffId || !pts) return { ok: false, error: 'Pick staff and points' };
      var bo = { id: 'b' + new Date().getTime().toString(36) + Math.floor(Math.random() * 1e6).toString(36), date: /^\d{4}-\d{2}-\d{2}$/.test(String(b.date)) ? b.date : n.date, staffId: String(b.staffId), points: String(pts), note: String(b.note || '').trim(), createdAt: n.date + ' ' + n.time };
      upsert_('Bonus', bo); return { ok: true, bonus: bo };
    }
    case 'bonusDelete': remove_('Bonus', b.id); return { ok: true };
    case 'prizePaid': { // mark / unmark the weekly prize as paid for one sales person
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.week)) || !b.staffId) return { ok: false, error: 'Pick the week and staff' };
      var val = b.paid ? JSON.stringify({ amount: Number(b.amount) || 0, at: n.date + ' ' + n.time }) : '';
      upsert_('Settings', { key: 'prize_paid_' + b.week + '_' + String(b.staffId), value: val });
      return { ok: true, value: val };
    }
    case 'arenaSettings': {
      var s = b.settings || {};
      Object.keys(ARENA_DEFAULTS).forEach(function (k) { if (s[k] != null && String(s[k]).trim() !== '') upsert_('Settings', { key: 'arena_' + k, value: String(s[k]).trim() }); });
      return { ok: true };
    }
  }
  return null;
}


/* ---------- tab access for staff (Nov 2026) ----------
   The owner keeps the admin PIN and sees everything. A staff member can be given some admin tabs
   (Admin → Staff → Edit → "Admin tabs this person can open"). They log in with their own name + PIN
   and only those tabs open; the server also refuses every other action, so hidden data never leaves the sheet. */
var TABS = ['dash', 'arena', 'reports', 'register', 'orders', 'products', 'work', 'sales', 'salary', 'staff', 'ai', 'cash'];
var ACTION_TAB = {
  month: '*', reportSettings: '*',
  allOrders: 'orders', ipTrack: 'orders', ipTariff: 'orders', ipSync: 'orders', ipStatus: 'orders', leadMatch: 'orders', crmFind: 'orders', saveFirstMsg: 'orders', setCod: 'orders', setTrack: 'orders', couriers: 'orders', saveOrder: 'orders', deleteOrder: 'orders', setDispatched: 'orders', setDelay: 'orders', dispatchDays: 'orders',
  saveAtt: 'register', deleteAtt: 'register', saveHoliday: 'register',
  saveSales: 'sales', savePay: 'salary', emailSlips: 'salary',
  saveStaff: 'staff',
  saveProduct: 'products', deleteProduct: 'products',
  saveWork: 'work', saveTask: 'work', deleteTask: 'work',
  aiAsk: 'ai',
  crmCenter: 'crm',
  arenaAdmin: 'arena', mediaDecide: 'arena', issueDecide: 'arena', bonusAdd: 'arena', bonusDelete: 'arena', arenaSettings: 'arena',
  contentMonth: 'content', contentUpload: 'content', contentDelete: 'content', contentLink: 'content',
  cashMonth: 'cash', cashSave: 'cash', cashDelete: 'cash', cashMode: 'cash', cashTick: 'cash',
  opList: 'outprod', opProducts: 'outprod', opAlerts: 'outprod', opSave: 'outprod', opGive: 'outprod', opBack: 'outprod', opCancel: 'outprod', opReopen: 'outprod', opDelete: 'outprod'
  /* not listed = owner only: deleteStaff, sendReportNow, setAdminPin, changing report settings */
};
/* token sent by a staff manager in place of the admin PIN: "m:<staffId>:<pin>" */
function mgrOf_(tok) {
  var p = String(tok || '').split(':');
  if (p[0] !== 'm' || p.length !== 3) return null;
  var s = staffList_().filter(function (x) { return x.id === p[1]; })[0];
  if (!s || !s.pin || String(s.pin) !== p[2] || !s.access.length || hasLeft_(s, now_().date)) return null;
  return s;
}
/* adds the "access" column to the Staff sheet once, and gives Mashida her tabs (orders + dispatch, attendance, staff, reports, products, work) */
function accessSetup_() {
  if (setting_('accessVersion') === '1') return;
  var st = sh_('Staff'), col = SHEETS.Staff.indexOf('access') + 1;
  st.getRange(1, col).setValue('access').setFontWeight('bold');
  st.getRange(2, col, Math.max(1, st.getMaxRows() - 1), 1).setNumberFormat('@');
  forget_('Staff');
  rows_('Staff').forEach(function (r) {
    if (String(r.name).trim().toLowerCase().indexOf('mashida') === 0 && !r.access)
      st.getRange(r._row, col).setValue('orders,register,staff,reports,products,work');
  });
  forget_('Staff');
  adSetup_();
  upsert_('Settings', { key: 'accessVersion', value: '1' });
}
function adSetup_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss.getSheetByName('AdSpend')) return;
  var sh = ss.insertSheet('AdSpend');
  sh.getRange(1, 1, sh.getMaxRows(), 3).setNumberFormat('@');
  sh.getRange(1, 1, 1, 3).setValues([SHEETS.AdSpend]).setFontWeight('bold'); sh.setFrozenRows(1);
}


/* ---------- Meta ad spend — filled in automatically every morning ----------
   One-time setup — Apps Script editor → Project Settings (gear) → Script properties → add:
     META_ADS_TOKEN  = a Meta token with the ads_read permission for the ad account
                       (Business settings → System users → Generate token → tick ads_read)
     META_AD_ACCOUNT = 1035098181891166   (the "print and trend" ad account; several = comma separated)
   Then run adSpendSetup() once from the editor. Every morning at 7 it writes the last 3 days' spend
   (yesterday included) into the AdSpend sheet, which the Leads tab already reads.
   A day you typed by hand in the app is never overwritten — only rows marked "auto" are updated.
   The token is kept only in Script properties — never paste it into this file (it is in the GitHub repo). */
function adSpendProps_() {
  var p = PropertiesService.getScriptProperties();
  return { token: String(p.getProperty('META_ADS_TOKEN') || '').trim(),
           accounts: String(p.getProperty('META_AD_ACCOUNT') || '').split(',').map(function (s) { return s.trim().replace(/^act_/, ''); }).filter(String),
           version: String(p.getProperty('META_API_VERSION') || CAPI_VERSION).trim() };
}
function adYmd_(d) { return Utilities.formatDate(d, TZ, 'yyyy-MM-dd'); }
/* reads spend per day for since..until (yyyy-MM-dd, both included) from every ad account, added up */
function metaSpendByDay_(since, until) {
  var c = adSpendProps_();
  if (!c.token || !c.accounts.length) throw new Error('Add META_ADS_TOKEN and META_AD_ACCOUNT in Script properties first');
  var out = {};
  c.accounts.forEach(function (acc) {
    var url = 'https://graph.facebook.com/' + c.version + '/act_' + acc + '/insights?fields=spend&level=account&time_increment=1&limit=100' +
              '&time_range=' + encodeURIComponent(JSON.stringify({ since: since, until: until })) + '&access_token=' + encodeURIComponent(c.token);
    while (url) {
      var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true }), j = JSON.parse(res.getContentText() || '{}');
      if (res.getResponseCode() !== 200) throw new Error('Meta (act_' + acc + '): ' + ((j.error && j.error.message) || res.getResponseCode()));
      (j.data || []).forEach(function (r) { out[r.date_start] = (out[r.date_start] || 0) + (Number(r.spend) || 0); });
      url = j.paging && j.paging.next ? j.paging.next : '';
    }
  });
  return out;
}
/* writes since..until into AdSpend; days typed by hand (note not "auto") are left as they are */
function fillAdSpend_(since, until) {
  if (since > until) return [];
  if (!sh_('AdSpend')) adSetup_();
  var spend = metaSpendByDay_(since, until), have = {}, done = [];
  rows_('AdSpend').forEach(function (r) { have[r.date] = r; });
  for (var d = new Date(since + 'T12:00:00'); adYmd_(d) <= until; d.setDate(d.getDate() + 1)) {
    var day = adYmd_(d), was = have[day];
    if (was && was.note !== 'auto') continue;
    var amt = Math.round((spend[day] || 0) * 100) / 100;
    if (!was && !amt) continue;
    upsert_('AdSpend', { date: day, amount: String(amt), note: 'auto' }); done.push(day + ' ₹' + amt);
  }
  upsert_('Settings', { key: 'adSpendSyncLast', value: now_().date + ' ' + now_().time });
  return done;
}
/* runs every morning: the last 3 days, so Meta's late corrections are picked up too */
function syncAdSpend() {
  var y = new Date(); y.setDate(y.getDate() - 1);
  var from = new Date(); from.setDate(from.getDate() - 3);
  return fillAdSpend_(adYmd_(from), adYmd_(y));
}
/* run once: fills from the 1st of this month to yesterday and starts the 7 am daily run */
function adSpendSetup() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'syncAdSpend') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('syncAdSpend').timeBased().atHour(7).everyDays(1).inTimezone(TZ).create();
  var y = new Date(); y.setDate(y.getDate() - 1);
  var done = fillAdSpend_(adYmd_(new Date()).slice(0, 8) + '01', adYmd_(y));
  Logger.log('Ad spend filled: ' + (done.join(', ') || 'nothing new')); return done;
}



/* ===================== Health check + backup (runs every morning) =====================
   setupHealth() once from the editor: daily 9:15 AM e-mail to the owner with
   speed of the app server, app errors of the last day, stuck orders, failed sync — and a copy of this
   Google Sheet in Drive folder "Couplo App Backups" (last 14 kept). */
function errSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('Errors');
  if (!sh) { sh = ss.insertSheet('Errors'); sh.getRange(1, 1, 1, 5).setValues([['time', 'who', 'where', 'error', 'device']]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}
function setupHealth() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'healthCheck') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('healthCheck').timeBased().atHour(9).nearMinute(15).everyDays(1).inTimezone(TZ).create();
  errSheet_(); DriveApp.getRootFolder(); // asks for Drive permission once (backups)
  return healthCheck();
}
function healthCheck() {
  var n = now_(), problems = [], lines = [];
  /* 1. speed: call the live app server like a phone does */
  var url = setting_('appUrl') || 'https://script.google.com/macros/s/AKfycbxUUZvu5SU3GLEFSZSFeUFdrLXy0WrOfPlFVGlL_gKnX2oK84mGf08HiD30jdDs4OEX/exec', t0 = Date.now(), ok = false;
  try { var r = UrlFetchApp.fetch(url, { method: 'post', payload: JSON.stringify({ action: 'salesStaff' }), muteHttpExceptions: true, followRedirects: true });
    ok = r.getResponseCode() === 200 && JSON.parse(r.getContentText()).ok; } catch (e) { ok = false; }
  var secs = Math.round((Date.now() - t0) / 100) / 10;
  lines.push('App server: ' + (ok ? 'working' : 'NOT answering') + ' · ' + secs + ' s');
  if (!ok) problems.push('App server is not answering');
  else if (secs > 8) problems.push('App is slow (' + secs + ' s for a simple request; normal is 2–3 s)');
  /* 2. app errors seen on phones in the last day */
  var since = ad_(n.date, -1) + ' ' + n.time, errs = [];
  var es = errSheet_(); if (es.getLastRow() >= 2) errs = es.getRange(2, 1, es.getLastRow() - 1, 4).getValues().filter(function (r) { return String(r[0]) >= since; });
  lines.push('App errors (last 24 h): ' + errs.length);
  if (errs.length) { problems.push(errs.length + ' app error(s) on staff phones');
    var top = {}; errs.forEach(function (r) { var k = r[3]; top[k] = (top[k] || []).concat(r[1] || '?'); });
    Object.keys(top).slice(0, 5).forEach(function (k) { lines.push('  • ' + k + ' — ' + top[k].length + '× (' + top[k].filter(function (v, i, a) { return a.indexOf(v) === i; }).join(', ') + ')'); }); }
  /* 3. orders: entered yesterday, stuck without dispatch */
  var ord = rows_('Orders'), yd = ad_(n.date, -1);
  var yCount = ord.filter(function (o) { return o.date === yd; }).length;
  var stuck = ord.filter(function (o) { return o.dispatched !== 'TRUE' && o.date && o.date <= ad_(n.date, -3) && o.date >= ad_(n.date, -30); });
  lines.push('Orders entered for yesterday: ' + yCount);
  lines.push('Orders 3+ days old, not dispatched: ' + stuck.length + (stuck.length ? ' (' + stuck.slice(0, 10).map(function (o) { return o.orderNo; }).join(', ') + (stuck.length > 10 ? '…' : '') + ')' : ''));
  if (stuck.length) problems.push(stuck.length + ' order(s) not dispatched after 3 days');
  /* 4. lead sync freshness */
  var leadsY = rows_('Sales').filter(function (r) { return r.date === yd; }).length;
  lines.push('Lead counts synced for yesterday: ' + (leadsY ? 'yes' : 'NO'));
  if (!leadsY && new Date().getDay() !== 1) problems.push('Leadvyne lead sync has no data for yesterday');
  /* CRM: orders → Ordered */
  var lv = lvStatus_(); if (lv.connected || lv.error) { lines.push('CRM auto Ordered: ' + (lv.on ? 'on' : 'off') + ' · ' + lv.done + ' done' + (lv.error ? ' · ' + lv.error : '')); if (lv.error) problems.push('CRM auto Ordered: ' + lv.error); }
  /* 5. backup */
  var b = backupSheet_(); lines.push('Backup: ' + b);
  if (/fail/i.test(b)) problems.push('Backup failed');
  var to = Session.getEffectiveUser().getEmail();
  var subject = (problems.length ? '⚠️ Couplo app: ' + problems.length + ' problem(s)' : '✅ Couplo app OK') + ' · ' + n.date;
  var html = '<div style="font-family:Arial,sans-serif;font-size:14px;color:#1c2630">' +
    (problems.length ? '<b style="color:#b3261e">Needs attention:</b><ul>' + problems.map(function (p) { return '<li>' + p + '</li>'; }).join('') + '</ul>' : '<b style="color:#1b7f3b">Everything looks fine.</b><br><br>') +
    lines.map(function (l) { return l.replace(/</g, '&lt;'); }).join('<br>') +
    '<br><br><span style="color:#888;font-size:12px">Full error list: "Errors" tab of the attendance Google Sheet. Sent every morning by healthCheck().</span></div>';
  if (to) MailApp.sendEmail({ to: to, subject: subject, htmlBody: html, name: 'Couplo App Health' });
  return { ok: true, problems: problems, lines: lines };
}
function backupSheet_() {
  try {
    var name = 'Couplo App Backups', it = DriveApp.getFoldersByName(name), folder = it.hasNext() ? it.next() : DriveApp.createFolder(name);
    var file = DriveApp.getFileById(SpreadsheetApp.getActiveSpreadsheet().getId());
    file.makeCopy('COUPLO ATANDENCE backup ' + Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'), folder);
    var all = [], fi = folder.getFiles(); while (fi.hasNext()) all.push(fi.next());
    all.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
    all.slice(14).forEach(function (f) { f.setTrashed(true); });
    return 'saved to Drive folder "' + name + '" (' + Math.min(all.length, 14) + ' kept)';
  } catch (e) { return 'FAILED — ' + e.message; }
}


/* ---------- AI assistant (Nov 2026) ----------
   Admin → "AI Assistant" tab. Ask questions about the app's data in Malayalam, Manglish or English.
   Uses Google Gemini. One-time setup — Apps Script editor → Project Settings (gear) → Script properties → add:
     GEMINI_API_KEY = key from https://aistudio.google.com/apikey  (free tier is enough)
     GEMINI_MODEL   = (optional) model name, default gemini-3.8-flash
   Who can use it: the owner (admin PIN) and staff who have the "AI Assistant" admin tab ticked.
   It only sees what that person may see: no leads / ad spend / salary unless they have those tabs.
   Customer names and phone numbers are never sent to Gemini — each customer gets a short code instead. */
var AI_DAYS = 60; // order / attendance rows sent in detail; older months go as monthly totals
function aiSetup_() {
  if (setting_('aiVersion') === '1') return;
  var st = sh_('Staff'), col = SHEETS.Staff.indexOf('access') + 1;
  rows_('Staff').forEach(function (r) {
    if (String(r.name).trim().toLowerCase().indexOf('mashida') !== 0) return;
    var acc = String(r.access || '').split(',').map(function (x) { return x.trim(); }).filter(String);
    if (acc.indexOf('ai') < 0) { acc.push('ai'); st.getRange(r._row, col).setValue(acc.join(',')); }
  });
  forget_('Staff');
  upsert_('Settings', { key: 'aiVersion', value: '1' });
}
function aiCustCode_(phone, name) {
  var k = String(phone || '').replace(/\D/g, '').slice(-10) || String(name || '').trim().toLowerCase();
  if (!k) return '';
  var h = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, 'couplo:' + k);
  return 'C' + h.slice(0, 3).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('').toUpperCase();
}
function aiCsv_(head, rows) {
  var c = function (v) { v = String(v == null ? '' : v).replace(/[\r\n]+/g, ' '); return /[",]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  return [head.join(',')].concat(rows.map(function (r) { return r.map(c).join(','); })).join('\n');
}
function aiContext_(mgr, can, n) {
  var from = ad_(n.date, -AI_DAYS), staff = staffList_(), nm = {};
  staff.forEach(function (s) { nm[s.id] = s.name; });
  var parts = [];
  parts.push('TODAY: ' + n.date + ' ' + n.time + ' (India time). Office hours 10:00–17:30, check-in 9:00–9:30, late after ' + (setting_('lateAfter') || '09:40') + '. Sundays are holidays.');
  parts.push('STAFF (id, name, categories, active, hours a day — work starts 9:30 AM, e.g. 9.5 h = till 7:00 PM):\n' + aiCsv_(['id', 'name', 'categories', 'active', 'hours_a_day'], staff.map(function (s) { return [s.id, s.name, cats_(s.role, s.sales).join('+'), s.active ? 'yes' : 'no', minHoursOf_(s)]; })));
  var hol = holidays_(); if (Object.keys(hol).length) parts.push('OFFICE HOLIDAYS: ' + JSON.stringify(hol));
  parts.push('PRODUCTS:\n' + aiCsv_(['name', 'type', 'active'], productList_().map(function (p) { return [p.name, p.type, p.active ? 'yes' : 'no']; })));

  var orders = rows_('Orders');
  if (can('orders') || can('reports') || can('dash')) {
    var recent = orders.filter(function (o) { return o.date >= from; }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    parts.push('ORDERS, last ' + AI_DAYS + ' days (one row per order; customer = anonymous code, same code = same customer; amount in Rs; type premium/affordable; payment prepaid/cod; dispatched yes/no; design_done/dispatched_at are timestamps):\n' +
      aiCsv_(['date', 'orderNo', 'staff', 'type', 'customer', 'district', 'pincode', 'products', 'qty', 'amount', 'payment', 'dispatched', 'codStatus', 'courier', 'design_done', 'dispatched_at'],
        recent.map(function (o) {
          var it = orderItems_(o).map(function (x) { return x.product + (Number(x.qty) > 1 ? ' x' + x.qty : ''); }).join(' + ');
          return [o.date, o.orderNo, nm[o.staffId] || o.staffId, o.type, aiCustCode_(o.phone, o.customer), o.district, o.pincode, it, o.qty, Math.round(Number(o.amount) || 0), o.payment, o.dispatched === 'TRUE' ? 'yes' : 'no', o.codStatus, o.courier, o.designDoneAt, o.dispatchedAt];
        })));
    var mon = {};
    orders.forEach(function (o) {
      var m = String(o.date).slice(0, 7); if (!/^\d{4}-\d{2}$/.test(m)) return;
      var k = m + '|' + (nm[o.staffId] || o.staffId || '-') + '|' + (o.type || '-');
      mon[k] = mon[k] || { n: 0, amt: 0 }; mon[k].n++; mon[k].amt += Number(o.amount) || 0;
    });
    parts.push('ORDER TOTALS BY MONTH (all history; month, staff, type, orders, amount Rs):\n' +
      aiCsv_(['month', 'staff', 'type', 'orders', 'amount'], Object.keys(mon).sort().map(function (k) { var q = k.split('|'); return [q[0], q[1], q[2], mon[k].n, Math.round(mon[k].amt)]; })));
    var repeat = {};
    // repeat = ordered on 2+ different days; several orders the same day (A/B numbers, Premium + Affordable split) are one purchase
    orders.forEach(function (o) { var c = aiCustCode_(o.phone, o.customer); if (c) { repeat[c] = repeat[c] || {}; repeat[c][String(o.date || '').slice(0, 10)] = 1; } });
    var rep = Object.keys(repeat).filter(function (c) { return Object.keys(repeat[c]).length > 1; });
    parts.push('REPEAT CUSTOMERS (all history): ' + rep.length + ' customers ordered again on a later day, out of ' + Object.keys(repeat).length + ' customers (same-day multiple orders count as one purchase).');
  }
  if (sh_('Issues') && (can('orders') || can('work') || can('arena'))) {
    var iss = rows_('Issues').filter(function (r) { return r.date >= from; });
    parts.push('REPRINT / DAMAGE / REWORK REPORTS, last ' + AI_DAYS + ' days (note = the reason the staff typed; status pending/approved/rejected; blame = whose mistake):\n' +
      aiCsv_(['date', 'orderNo', 'kind', 'reason_note', 'blame', 'reportedBy', 'status'], iss.map(function (r) { return [r.date, r.orderNo, r.kind, r.note, nm[r.blame] || r.blame, nm[r.by] || r.by, r.status]; })));
  }
  if (can('register')) {
    var att = rows_('Attendance').filter(function (r) { return r.date >= ad_(n.date, -35); });
    parts.push('ATTENDANCE, last 35 days (status in/leave/wfh; in/out times):\n' +
      aiCsv_(['date', 'staff', 'status', 'in', 'out', 'lateReason', 'earlyReason', 'note'], att.map(function (r) { return [r.date, nm[r.staffId] || r.staffId, r.status, r.in, r.out, r.lateReason, r.earlyReason, r.note]; })));
  }
  if (can('work')) {
    var tasks = {}; taskList_().forEach(function (t) { tasks[t.id] = t.name; });
    var wk = rows_('Work').filter(function (w) { return w.date >= ad_(n.date, -21); });
    parts.push('DAILY WORK LOG, last 21 days (value = count, TRUE/FALSE, text, or JSON of item:count):\n' +
      aiCsv_(['date', 'staff', 'task', 'value'], wk.map(function (w) { return [w.date, nm[w.staffId] || w.staffId, tasks[w.taskId] || w.taskId, w.value]; })));
  }
  if (can('sales')) {
    var ld = rows_('Sales').filter(function (r) { return r.date >= from; });
    parts.push('LEADS per sales staff per day, last ' + AI_DAYS + ' days (from Leadvyne CRM):\n' +
      aiCsv_(['date', 'staff', 'leads'], ld.map(function (r) { return [r.date, nm[r.staffId] || r.staffId, Number(r.leads) || 0]; })));
  }
  if (!mgr && sh_('AdSpend')) {
    var sp = rows_('AdSpend').filter(function (r) { return r.date >= from; });
    parts.push('META AD SPEND per day, last ' + AI_DAYS + ' days (Rs):\n' + aiCsv_(['date', 'amount'], sp.map(function (r) { return [r.date, r.amount]; })));
  }
  var hidden = [];
  if (!can('orders') && !can('reports') && !can('dash')) hidden.push('orders');
  if (!can('register')) hidden.push('attendance');
  if (!can('sales')) hidden.push('leads');
  if (mgr) hidden.push('ad spend', 'salary');
  if (hidden.length) parts.push('NOT AVAILABLE TO THIS USER: ' + hidden.join(', ') + '. If asked, say this person does not have access to it.');
  return parts.join('\n\n');
}
/* the data block is reused for 60 s per person, so follow-up questions answer faster (new orders show within a minute) */
function aiContextCached_(mgr, can, n) {
  var cache = CacheService.getScriptCache(), k = 'aiCtx_' + (mgr ? mgr.id : 'owner'), hit = null;
  try { var parts = cache.get(k + '_n'); if (parts) { var got = cache.getAll(Array.apply(null, Array(Number(parts))).map(function (_, i) { return k + '_' + i; })), out = []; for (var i = 0; i < Number(parts); i++) { if (got[k + '_' + i] == null) { out = null; break; } out.push(got[k + '_' + i]); } if (out) hit = out.join(''); } } catch (e) {}
  if (hit) return hit;
  var ctx = aiContext_(mgr, can, n);
  try { var size = 30000, m = {}, cnt = Math.ceil(ctx.length / size); for (var j = 0; j < cnt; j++) m[k + '_' + j] = ctx.slice(j * size, (j + 1) * size); m[k + '_n'] = String(cnt); cache.putAll(m, 60); } catch (e) {}
  return ctx;
}
function aiAsk_(b, mgr, can, n) {
  var key = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!key) return { ok: false, error: 'AI is not set up yet. Add GEMINI_API_KEY in Apps Script → Project Settings → Script properties.' };
  var q = String(b.question || '').trim().slice(0, 1500);
  if (!q) return { ok: false, error: 'Type a question' };
  var model = PropertiesService.getScriptProperties().getProperty('GEMINI_MODEL') || 'gemini-3.8-flash';
  var who = mgr ? mgr.name : 'Murshid (owner)';
  var sys = 'You are the AI assistant inside the Couplo Design Studio staff app (a baby clothing brand in Vengara, Malappuram, Kerala that sells custom name-printed newborn baby sets on WhatsApp). ' +
    'You are talking to ' + who + '. Answer ONLY from the data below. Count and add up carefully, row by row; when you give a number, say which dates it covers. ' +
    'If the data does not have the answer, say so plainly — never guess or invent numbers. Reply in the same language and script the user writes in (Malayalam script, Manglish, or English). ' +
    'Keep answers short and practical: lead with the answer, then a small list or table if useful. Use plain text with simple markdown (**bold**, "- " lists). ' +
    'Customers appear only as anonymous codes; never ask for or reveal names or phone numbers. You can only read data; you cannot change anything in the app.\n\n=== APP DATA ===\n' + aiContextCached_(mgr, can, n);
  var hist = (Array.isArray(b.history) ? b.history : []).slice(-8).map(function (h) {
    return { role: h.role === 'model' ? 'model' : 'user', parts: [{ text: String(h.text || '').slice(0, 4000) }] };
  });
  hist.push({ role: 'user', parts: [{ text: q }] });
  var body = { systemInstruction: { parts: [{ text: sys }] }, contents: hist, generationConfig: { temperature: 0.2, maxOutputTokens: 2048 } };
  /* Fast path: start with the model that worked last time (remembered 30 min). If a model is busy (503/500/429)
     or retired (404), move straight on to the next Gemini flash model — no waiting — so the answer comes quickly. */
  var cache = CacheService.getScriptCache(), good = cache.get('aiGoodModel'), lastErr = '';
  var models = [good, model].concat(aiFallbackModels_(key, model)).filter(function (x, i, a) { return x && a.indexOf(x) === i; });
  for (var mi = 0; mi < models.length && mi < 6; mi++) {
    var r = aiCall_(key, models[mi], body);
    if (r.code === 200) {
      var cand = (r.json.candidates || [])[0] || {}, txt = ((cand.content && cand.content.parts) || []).map(function (p) { return p.text || ''; }).join('').trim();
      if (!txt) return { ok: false, error: 'AI gave no answer' + (cand.finishReason ? ' (' + cand.finishReason + ')' : '') + '. Try asking another way.' };
      cache.put('aiGoodModel', models[mi], 1800);
      return { ok: true, answer: txt, model: models[mi] };
    }
    if (models[mi] === good) cache.remove('aiGoodModel');
    lastErr = 'AI error ' + r.code + ': ' + ((r.json.error && r.json.error.message) || 'no reply');
    if (r.code === 401 || /API key/i.test(lastErr)) break;
  }
  if (/\b(503|429|500)\b/.test(lastErr)) return { ok: false, error: 'Google AI is busy right now. Please try again in a minute.' };
  return { ok: false, error: lastErr };
}
function aiCall_(key, model, body) {
  var res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
    method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': key }, payload: JSON.stringify(body), muteHttpExceptions: true });
  var j = {}; try { j = JSON.parse(res.getContentText()); } catch (e) {}
  return { code: res.getResponseCode(), json: j };
}
/* other Gemini "flash" models this key can use (newest first), looked up from Google and remembered for 6 hours */
function aiFallbackModels_(key, skip) {
  var cache = CacheService.getScriptCache(), hit = cache.get('aiModels'), list;
  if (hit) list = JSON.parse(hit);
  else {
    list = [];
    try {
      var res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key }, muteHttpExceptions: true });
      ((JSON.parse(res.getContentText()) || {}).models || []).forEach(function (m) {
        var id = String(m.name || '').replace(/^models\//, '');
        if (/^gemini-[\d.]+-flash(-lite)?$/.test(id) && (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0) list.push(id);
      });
      var ver = function (x) { return parseFloat(x.split('-')[1]) || 0; };
      list.sort(function (a, b) { return (ver(b) - ver(a)) || (a.length - b.length); });
      cache.put('aiModels', JSON.stringify(list), 21600);
    } catch (e) {}
  }
  return list.filter(function (x) { return x !== skip; });
}


/* ---------- CRM Center (Nov 2026) ----------
   Leads come from the Leadvyne CRM sheet ("COUPLO LEADS CRM"); orders ONLY from the app (CRM stage / "won" is not trusted).
   A lead counts as converted when the same phone (last 10 digits) has an app order on or after the lead's day.
   Settings "crmCfg" = { mods: {target, funnel, timing, speed, mix}: true/false, revTarget: rupees a month } — the owner switches parts on/off.
   Read only. Sends slim rows; the app works out the numbers for any month. */
var CRM_MODS = ['target', 'funnel', 'timing', 'speed', 'mix', 'calls'];
function crmCfg_() {
  var c = {}; try { c = JSON.parse(setting_('crmCfg') || '{}') || {}; } catch (e) { c = {}; }
  var m = c.mods || {}, out = {};
  CRM_MODS.forEach(function (k) { out[k] = k === 'calls' ? m[k] === true : m[k] !== false; }); // staff call list stays OFF unless the owner turns it on (staff work only in Leadvyne)
  return { mods: out, revTarget: c.revTarget != null && c.revTarget !== '' ? Number(c.revTarget) || 0 : 500000 };
}
function crmCenter_(mgr, n) {
  var data = SpreadsheetApp.openById(LEAD_CRM_ID).getSheetByName('Sheet1').getDataRange().getValues();
  var head = data.shift().map(function (h) { return String(h).trim().toLowerCase(); });
  var c = function (name) { return head.indexOf(name); };
  var cPh = c('phone'), cDate = c('date'), cWho = c('assigned to'), cSc = c('score'), cLg = c('language'), cInt = c('booking time');
  if (cPh < 0 || cDate < 0) throw new Error('CRM sheet: Phone / Date column not found');
  var byName = {}; staffList_().forEach(function (s) { byName[leadName_(s.name)] = s.id; byName[leadName_(s.id.split('-')[0])] = s.id; });
  var ints = [], intIx = {}, leads = [];
  data.forEach(function (r) {
    var p = String(r[cPh] || '').replace(/\D/g, ''); if (p.length < 7) return; p = p.slice(-10);
    var d = r[cDate]; if (!d) return;
    if (!(d instanceof Date)) d = new Date(String(d).trim().replace(' ', 'T'));
    if (isNaN(d)) return;
    var it = cInt >= 0 ? String(r[cInt] || '').trim() : '';
    if (/^[A-Z0-9_]+$/.test(it) && it.indexOf('_') >= 0) it = ''; // bot codes like CHAT_ORDER_START are not products
    var ix = -1; if (it) { var k = it.toLowerCase(); if (!(k in intIx)) { intIx[k] = ints.length; ints.push(it.slice(0, 60)); } ix = intIx[k]; }
    var sc = cSc >= 0 ? String(r[cSc] || '').trim().charAt(0).toUpperCase() : '';
    var lg = cLg >= 0 ? String(r[cLg] || '').trim().toLowerCase() : '';
    leads.push([p, Utilities.formatDate(d, TZ, 'yyyy-MM-dd HH:mm'), cWho >= 0 ? (byName[leadName_(r[cWho])] || '') : '', sc, lg, ix]);
  });
  var orders = rows_('Orders').map(function (o) {
    return [String(o.phone || '').replace(/\D/g, '').slice(-10), String(o.date || ''), o.staffId || '', Number(o.amount) || 0,
            (String(o.dispatched).toUpperCase() === 'TRUE' || o.awb) ? 1 : 0, o.type === 'affordable' ? 'A' : 'P'];
  });
  var nSales = staffList_().filter(function (s) { return s.sales && s.active !== false; }).length;
  return { ok: true, today: n.date, cfg: crmCfg_(), leads: leads, ints: ints, orders: orders,
    orderTarget: arenaNum_('salesMonthTarget') * nSales,
    adspend: mgr ? [] : (sh_('AdSpend') ? rows_('AdSpend').map(function (r) { return [String(r.date), Number(r.amount) || 0]; }) : []),
    calls: sh_('CallLog') ? rows_('CallLog').map(function (r) { return [r.date, r.staffId, r.phone, r.outcome]; }) : [],
    synced: setting_('leadSyncLast') || '' };
}

/* ---------- 📞 Call first (sales staff, Nov 2026) ----------
   Each sales person sees only the CRM leads assigned to them in the last 7 days that have no app order yet,
   best chances first. Points come from November's real numbers (lead → order):
     answered the bot 4.9% vs 0.8% · baby 1–6 months 7–9%, newborn 3.7% · asked for several items 24% vs one item 2.6% ·
     bot "Warm" 13% · most orders come within 2–3 days of the first message.
   "Not interested" hides the lead; every tap is kept in the CallLog sheet so the owner sees calls per staff. */
function crmCallList_(me, n) {
  if (!crmCfg_().mods.calls) return { ok: false, error: 'Call list is switched off by admin' };
  var data = SpreadsheetApp.openById(LEAD_CRM_ID).getSheetByName('Sheet1').getDataRange().getValues();
  var head = data.shift().map(function (h) { return String(h).trim().toLowerCase(); });
  var c = function (k) { return head.indexOf(k); };
  var cPh = c('phone'), cNm = c('name'), cDate = c('date'), cWho = c('assigned to'), cSc = c('score'), cQ = c('qual answers');
  var from = ad_(n.date, -7), names = {}; names[leadName_(me.name)] = 1; names[leadName_(me.id.split('-')[0])] = 1;
  var ordered = {}; rows_('Orders').forEach(function (o) { var p = String(o.phone || '').replace(/\D/g, '').slice(-10); if (p.length === 10 && (!ordered[p] || o.date > ordered[p])) ordered[p] = o.date; });
  var last = {};
  if (sh_('CallLog')) rows_('CallLog').forEach(function (r) { var k = String(r.phone); if (!last[k] || (r.date + r.time) >= (last[k].date + last[k].time)) last[k] = r; });
  var out = [];
  data.forEach(function (r) {
    if (!names[leadName_(r[cWho])]) return;
    var full = String(r[cPh] || '').replace(/\D/g, ''); if (full.length < 10) return; var p = full.slice(-10);
    var d = r[cDate]; if (!d) return; if (!(d instanceof Date)) d = new Date(String(d).trim().replace(' ', 'T')); if (isNaN(d)) return;
    var day = Utilities.formatDate(d, TZ, 'yyyy-MM-dd'); if (day < from) return;
    if (ordered[p] && ordered[p] >= day) return;            // already ordered
    var lc = last[p]; if (lc && lc.outcome === 'not') return; // said not interested
    var q = {}; try { q = JSON.parse(String(cQ >= 0 ? r[cQ] : '') || '{}') || {}; } catch (e) { q = {}; }
    var age = String(q['Baby Age'] || '').trim(), look = String(q['Looking For'] || '').trim();
    var pts = 0, why = [];
    if (cQ >= 0 && String(r[cQ] || '').trim()) { pts += 2; why.push('Answered bot'); }
    var am = age.toLowerCase(), mo = parseFloat((am.match(/[\d.]+/) || [''])[0]);
    if (/new/.test(am)) { pts += 2; why.push('Newborn'); } else if (mo >= 1 && mo <= 6) { pts += 3; why.push('Baby ' + age); } else if (age) why.push('Baby ' + age);
    var items = look ? look.split(',').length : 0;
    if (items >= 2) { pts += 3; why.push('Asked ' + items + ' items'); } else if (items === 1) pts += 1;
    if (String(r[cSc] || '').trim().charAt(0).toUpperCase() === 'W') { pts += 1; why.push('Warm'); }
    var age_d = Math.round((new Date(n.date + 'T12:00:00') - new Date(day + 'T12:00:00')) / 864e5);
    if (age_d <= 1) pts += 2; else if (age_d <= 3) pts += 1;
    if (!lc) pts += 1;
    out.push({ phone: full, name: String(cNm >= 0 ? r[cNm] : '').replace(/^~/, '').trim(), at: Utilities.formatDate(d, TZ, 'yyyy-MM-dd HH:mm'),
      age: age, look: look, pts: pts, why: why, last: lc ? { outcome: lc.outcome, date: lc.date, time: lc.time } : null });
  });
  out.sort(function (a, b) { return b.pts - a.pts || (a.at < b.at ? 1 : -1); });
  return { ok: true, today: n.date, list: out.slice(0, 80), total: out.length, notCalled: out.filter(function (x) { return !x.last; }).length };
}
function crmLogCall_(me, b, n) {
  var oc = String(b.outcome || ''); if (['called', 'noans', 'not'].indexOf(oc) < 0) return { ok: false, error: 'Pick what happened' };
  var p = String(b.phone || '').replace(/\D/g, '').slice(-10); if (p.length !== 10) return { ok: false, error: 'No phone number' };
  var sh = sh_('CallLog');
  if (!sh) { sh = SpreadsheetApp.getActiveSpreadsheet().insertSheet('CallLog'); sh.getRange(1, 1, 1, SHEETS.CallLog.length).setValues([SHEETS.CallLog]).setFontWeight('bold'); sh.setFrozenRows(1); }
  sh.getRange(sh.getLastRow() + 1, 1, 1, 6).setNumberFormat('@').setValues([[Utilities.getUuid().slice(0, 8), n.date, n.time, me.id, p, oc]]);
  forget_('CallLog');
  return { ok: true, outcome: oc, date: n.date, time: n.time };
}

/* ============================================================
   India Post API (Nov 2026) — DOP developer portal (CEPT)
   Owner puts these in Apps Script → Project Settings → Script properties (never in the app files):
     INDIAPOST_USER   portal API username
     INDIAPOST_PASS   portal API password
     INDIAPOST_BASE   optional. Default = test server https://test.cept.gov.in/beextcustomer
                      (change to the live address India Post gives you after testing)
     INDIAPOST_FROM_PIN  optional. Our booking pincode (default 676304, Vengara)
   Then run indiaPostSetup() once from the editor: it tests the login and turns on the hourly tracking check.
   ============================================================ */
var IP_TEST_BASE = 'https://test.cept.gov.in/beextcustomer';
function ipCfg_() {
  var p = PropertiesService.getScriptProperties();
  return { user: String(p.getProperty('INDIAPOST_USER') || '').trim(), pass: String(p.getProperty('INDIAPOST_PASS') || ''),
           base: String(p.getProperty('INDIAPOST_BASE') || IP_TEST_BASE).trim().replace(/\/+$/, ''),
           fromPin: String(p.getProperty('INDIAPOST_FROM_PIN') || '676304').replace(/\D/g, '') };
}
/* access token lasts 15 min → kept 13 min in the script cache; refresh token (30 min) is tried before a full login */
function ipToken_(force) {
  var c = ipCfg_(), cache = CacheService.getScriptCache();
  if (!c.user || !c.pass) throw new Error('India Post login is not set. Add INDIAPOST_USER and INDIAPOST_PASS in Script properties.');
  if (!force) { var t = cache.get('ip_at'); if (t) return t; }
  var save = function (d) {
    if (!d || !d.access_token) return '';
    cache.put('ip_at', d.access_token, Math.max(60, Math.min(780, (Number(d.expires_in) || 900) - 120)));
    if (d.refresh_token) cache.put('ip_rt', d.refresh_token, Math.max(60, Math.min(1500, (Number(d.refresh_expires_in) || 1800) - 300)));
    return d.access_token;
  };
  var rt = cache.get('ip_rt');
  if (rt) {
    try {
      var r0 = UrlFetchApp.fetch(c.base + '/v1/access/TokenWithRtoken', { method: 'post', headers: { Authorization: 'Bearer ' + rt, accept: 'application/json' }, muteHttpExceptions: true });
      if (r0.getResponseCode() === 200) { var a0 = save((JSON.parse(r0.getContentText() || '{}') || {}).data); if (a0) return a0; }
    } catch (e) {}
  }
  var r = UrlFetchApp.fetch(c.base + '/v1/access/login', { method: 'post', contentType: 'application/json', headers: { accept: 'application/json' },
    payload: JSON.stringify({ username: c.user, password: c.pass }), muteHttpExceptions: true });
  var j = {}; try { j = JSON.parse(r.getContentText() || '{}'); } catch (e) {}
  var at = save(j.data);
  if (!at) throw new Error('India Post login failed (' + r.getResponseCode() + ')' + (j.message ? ': ' + j.message : '') + '. Check INDIAPOST_USER / INDIAPOST_PASS.');
  return at;
}
/* one API call; logs in again once if the token was refused */
function ipCall_(method, path, query, body) {
  var c = ipCfg_(), qs = query ? Object.keys(query).filter(function (k) { return query[k] !== '' && query[k] != null; })
    .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(query[k]); }).join('&') : '';
  var url = c.base + path + (qs ? '?' + qs : '');
  for (var tryN = 0; tryN < 2; tryN++) {
    var opt = { method: method, headers: { Authorization: 'Bearer ' + ipToken_(tryN > 0), accept: 'application/json' }, muteHttpExceptions: true };
    if (body) { opt.contentType = 'application/json'; opt.payload = JSON.stringify(body); }
    var r = UrlFetchApp.fetch(url, opt), code = r.getResponseCode(), txt = r.getContentText() || '';
    if (code === 401 && tryN === 0) { CacheService.getScriptCache().removeAll(['ip_at', 'ip_rt']); continue; }
    var j = {}; try { j = JSON.parse(txt); } catch (e) { j = { raw: txt.slice(0, 300) }; }
    j._code = code;
    return j;
  }
}
function ipErr_(j) { return (j && (j.message || j.error || (j.errors && JSON.stringify(j.errors)) || j.raw)) || ('India Post error ' + (j && j._code)); }

/* ---- pincode check (order form) ---- */
function ipPincodeAction_(b) {
  var okUser = false, pin = setting_('adminPin');
  if (pin && String(b.adminPin) === pin) okUser = true;
  else if (b.adminPin && mgrOf_(b.adminPin)) okUser = true;
  else { var s = staffList_().filter(function (x) { return x.id === b.staffId; })[0]; okUser = !!s && (!s.pin || String(s.pin) === String(b.pin)); }
  if (!okUser) return { ok: false, error: 'Wrong PIN' };
  var pc = String(b.pincode || '').replace(/\D/g, '');
  if (pc.length !== 6) return { ok: false, error: 'Pincode needs 6 digits.' };
  var cache = CacheService.getScriptCache(), hit = cache.get('ip_pc_' + pc);
  if (hit) return JSON.parse(hit);
  var j = ipCall_('get', '/v1/pincode-search', { pincode: pc, limit: 50 });
  if (j._code !== 200 && j._code !== 404) return { ok: false, error: ipErr_(j) };
  var list = (j.data || []).map(function (o) { return { office: o.office_name, type: o.office_type_code, delivery: o.delivery_office_flag === true, city: o.city_name, taluk: o.taluk_name, district: o.district_name || '', state: o.state_name }; });
  var out = { ok: true, pincode: pc, valid: list.length > 0, offices: list.slice(0, 20),
              state: list[0] ? list[0].state : '', district: list[0] ? (list[0].district || list[0].city || '') : '', taluk: list[0] ? list[0].taluk : '' };
  cache.put('ip_pc_' + pc, JSON.stringify(out), 21600);
  return out;
}

/* ---- shipping charge ---- */
function ipTariffAction_(b) {
  var c = ipCfg_(), to = String(b.pincode || '').replace(/\D/g, ''), g = Math.round(Number(b.grams) || 0);
  if (to.length !== 6) return { ok: false, error: 'Pincode needs 6 digits.' };
  if (!(g > 0)) return { ok: false, error: 'Type the weight in grams.' };
  var cod = Number(b.codAmount) > 0, j;
  if (b.service === 'speed') j = ipCall_('get', '/v1/speed-post/tariffs', { 'product-code': b.productCode || 'SP', weight: g, 'source-pincode': c.fromPin, 'destination-pincode': to,
      length: b.l || '', width: b.w || '', height: b.h || '' });
  else j = ipCall_('get', '/v1/business-parcel-tariff/calculate', { 'product-code': b.productCode || 'BP', weight: g, 'source-pincode': c.fromPin, 'destination-pincode': to,
      length: b.l || '', width: b.w || '', height: b.h || '', cod: cod ? 'true' : '', 'cod-amount': cod ? Math.round(Number(b.codAmount)) : '' });
  if (j._code !== 200 || j.success === false) return { ok: false, error: ipErr_(j) };
  var d = j.data && typeof j.data === 'object' && !Array.isArray(j.data) ? j.data : j;
  return { ok: true, from: c.fromPin, to: to, grams: g, service: b.service === 'speed' ? 'Speed Post' : 'Business Parcel',
    total: Number(d.final_amount || d.total_amount || d.totalAmount || d.total || 0), base: Number(d.base_tariff || 0), cod: Number(d.cod_charges || 0),
    tax: Number(d.total_tax || 0), chargeable: Number(d.chargeable_weight || g), deliveryType: d.delivery_type || '', raw: d };
}

/* ---- tracking ---- */
function ipIsIP_(o) { return !!o.awb && (o.payment === 'cod' || /india\s*post/i.test(o.courier || '') || /^[A-Z]{2}\d{9}IN$/.test(o.awb)); }
function ipFinal_(o) { return /^delivered$/i.test(o.ipStatus || '') || /^returned$/i.test(o.ipStatus || '') || o.codStatus === 'paid' || o.codStatus === 'returned'; }
/* sort one tracking reply into our words: delivered / returned / on the way */
function ipKind_(status, hist) {
  var txt = [status].concat((hist || []).slice(-2).map(function (h) { return h.status; })).join(' | ');
  if (/return|rts\b|sent back|redirect(ed)? to sender|to sender/i.test(txt)) return 'returned';
  if (/(^|[^n])delivered/i.test(String(status || '')) && !/not delivered|undelivered|non.?delivered|attempt/i.test(String(status || ''))) return 'delivered';
  return 'transit';
}
function ipNorm_(x) {
  if (!x || typeof x !== 'object') return null;
  var no = String(x.trackingNumber || x.tracking_number || x.article_number || x.articleNumber || x.barcode || x.consignment_number || '').toUpperCase();
  var hist = (x.history || x.events || x.tracking_details || x.trackingDetails || []).map(function (h) {
    return { time: String(h.timestamp || h.event_date || h.date || h.dateTime || ''), place: String(h.location || h.office || h.office_name || ''), status: String(h.status || h.event || h.event_description || h.description || '') }; });
  hist.sort(function (a, b) { return a.time < b.time ? -1 : a.time > b.time ? 1 : 0; });
  var st = String(x.currentStatus || x.current_status || x.status || x.booking_status || (hist.length ? hist[hist.length - 1].status : '') || '');
  return { awb: no, status: st, kind: ipKind_(st, hist), history: hist, origin: x.origin || '', destination: x.destination || '', eta: x.estimatedDelivery || '' };
}
/* save the result on the order; COD: shipped → delivered, or → returned. 'Cash received' is never changed by this */
function ipApply_(o, t, n) {
  var last = t.history.length ? t.history[t.history.length - 1] : null;
  o.ipStatus = t.kind === 'delivered' ? 'Delivered' : t.kind === 'returned' ? 'Returned' : (t.status || 'In transit').slice(0, 60);
  o.ipLast = last ? (String(last.time).slice(0, 16).replace('T', ' ') + ' · ' + last.place + ' · ' + last.status).slice(0, 180) : '';
  o.ipAt = n.date + ' ' + n.time;
  if (o.payment === 'cod' && o.codStatus !== 'paid') {
    if (t.kind === 'delivered' && (o.codStatus === '' || o.codStatus === 'shipped')) { o.codStatus = 'delivered'; o.codAt = n.date + ' ' + n.time; }
    if (t.kind === 'returned' && o.codStatus !== 'returned') { o.codStatus = 'returned'; o.codAt = n.date + ' ' + n.time; }
  }
  if (o.dispatched !== 'TRUE') { o.dispatched = 'TRUE'; o.dispatchedAt = o.dispatchedAt || n.date + ' ' + n.time; }
}
function ipTrackAction_(b, n) {
  var o = rows_('Orders').filter(function (x) { return x.id === b.id; })[0];
  var awb = String((o && o.awb) || b.awb || '').replace(/\s+/g, '').toUpperCase();
  if (!awb) return { ok: false, error: 'No tracking no.' };
  var j = ipCall_('get', '/v1/tracking/' + encodeURIComponent(awb));
  if (j._code === 404) return { ok: true, found: false, awb: awb };
  if (j._code !== 200 || j.success === false) return { ok: false, error: ipErr_(j) };
  var t = ipNorm_(j.data || j); if (!t) return { ok: false, error: 'India Post sent no tracking data.' };
  t.awb = t.awb || awb;
  if (o && o.awb === awb) { ordersHeader_(); ipApply_(o, t, n); upsert_('Orders', o); }
  return { ok: true, found: true, tracking: t, order: o || null };
}
/* bulk: every India Post order with a tracking no. that is not finished (last 60 days) */
function ipSyncNow_(n) {
  n = n || now_();
  var since = ad_(n.date, -60), open = rows_('Orders').filter(function (o) { return ipIsIP_(o) && !ipFinal_(o) && String(o.date) >= since; });
  if (!open.length) return { ok: true, checked: 0, changed: 0, delivered: 0, returned: 0 };
  var byAwb = {}; open.forEach(function (o) { (byAwb[o.awb] = byAwb[o.awb] || []).push(o); });
  var awbs = Object.keys(byAwb), changed = 0, dl = 0, rt = 0, errs = [];
  ordersHeader_();
  for (var i = 0; i < awbs.length; i += 50) {
    var part = awbs.slice(i, i + 50), j = ipCall_('post', '/v1/tracking/bulk', null, { bulk: part });
    if (j._code !== 200 || j.success === false) { errs.push(ipErr_(j)); continue; }
    var d = j.data, items = Array.isArray(d) ? d : (d && typeof d === 'object') ? (d.results || d.items || d.articles || Object.keys(d).map(function (k) { var v = d[k]; if (v && typeof v === 'object' && !v.trackingNumber) v.trackingNumber = k; return v; })) : [];
    items.forEach(function (x) {
      var t = ipNorm_(x); if (!t || !byAwb[t.awb]) return;
      byAwb[t.awb].forEach(function (o) {
        var before = o.ipStatus + '|' + o.codStatus; ipApply_(o, t, n); upsert_('Orders', o);
        if (before !== o.ipStatus + '|' + o.codStatus) { changed++; if (t.kind === 'delivered') dl++; if (t.kind === 'returned') rt++; }
      });
    });
  }
  upsert_('Settings', { key: 'ipLastSync', value: n.date + ' ' + n.time + ' · ' + awbs.length + ' checked' + (errs.length ? ' · error: ' + String(errs[0]).slice(0, 120) : '') });
  return { ok: !errs.length || changed > 0, error: errs[0] || '', checked: awbs.length, changed: changed, delivered: dl, returned: rt };
}
function syncIndiaPost() { // hourly trigger (office hours only)
  var n = now_(), h = Number(n.time.slice(0, 2));
  if (h < 8 || h > 21) return;
  var lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return;
  try { ipSyncNow_(n); } catch (e) { upsert_('Settings', { key: 'ipLastSync', value: n.date + ' ' + n.time + ' · error: ' + String(e.message || e).slice(0, 150) }); }
  finally { lock.releaseLock(); }
}
function ipStatusAction_() {
  var c = ipCfg_(), on = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'syncIndiaPost'; });
  return { ok: true, set: !!(c.user && c.pass), test: c.base === IP_TEST_BASE, base: c.base, fromPin: c.fromPin, hourly: on, lastSync: setting_('ipLastSync') || '' };
}
/* run once from the Apps Script editor after adding the Script properties */
function indiaPostSetup() {
  ipToken_(true);
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'syncIndiaPost') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('syncIndiaPost').timeBased().everyHours(1).create();
  Logger.log('India Post login OK (' + ipCfg_().base + '). Hourly tracking check is on.');
}

/* ---------- Content calendar (Dec 2026) ----------
   The owner uploads each month's plan in Admin → Content. Only the content staff see the 🎬 Content tab
   and tick Script → Shoot → Edit → Posted. Content staff = Settings "contentStaff" (staff ids, comma separated);
   when that is empty, the staff whose name starts with SALMAN. */
var CONTENT_STAGES = ['script', 'shoot', 'edit', 'posted'];
function contentSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('Content'), c = SHEETS.Content;
  if (!sh) {
    sh = ss.insertSheet('Content');
    sh.getRange(1, 1, sh.getMaxRows(), c.length).setNumberFormat('@');
    sh.getRange(1, 1, 1, c.length).setValues([c]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}
function contentStaff_(p) {
  if (!p) return false;
  var list = String(setting_('contentStaff') || '').toLowerCase().split(',').map(function (x) { return x.trim(); }).filter(String);
  if (list.length) return list.indexOf(String(p.id).toLowerCase()) >= 0;
  return String(p.name || '').trim().toLowerCase().indexOf('salman') === 0;
}
function contentRows_(month) {
  contentSheet_();
  try { contentSync_(month, false); } catch (e) {}
  return rows_('Content').filter(function (r) { return r.date.indexOf(month) === 0; })
    .sort(function (a, b) { return (a.date + a.title).localeCompare(b.date + b.title); })
    .map(function (r) { var o = {}; SHEETS.Content.forEach(function (c) { o[c] = r[c]; }); return o; });
}
function contentMonth_(b, n) { return /^\d{4}-\d{2}$/.test(String(b.month)) ? String(b.month) : n.date.slice(0, 7); }
function contentStaffAction_(b, n) {
  if (b.action !== 'contentMine' && b.action !== 'contentTick') return null;
  var me = staffList_().filter(function (x) { return x.id === b.staffId; })[0];
  if (!me || !me.pin || String(me.pin) !== String(b.pin)) return { ok: false, error: 'Wrong PIN' };
  if (!contentStaff_(me)) return { ok: false, error: 'Only the content team can open this' };
  var month = contentMonth_(b, n);
  if (b.action === 'contentTick') {
    var st = String(b.stage);
    if (CONTENT_STAGES.indexOf(st) < 0) return { ok: false, error: 'Unknown stage' };
    contentSheet_();
    var r = findRow_('Content', String(b.id));
    if (!r) return { ok: false, error: 'Content not found. Refresh.' };
    var o = {}; SHEETS.Content.forEach(function (c) { o[c] = r[c]; });
    o[st] = b.done ? me.name + ' · ' + n.date + ' ' + n.time : '';
    o.updatedAt = n.date + ' ' + n.time;
    upsert_('Content', o);
    month = o.date.slice(0, 7);
  }
  return { ok: true, month: month, items: contentRows_(month) };
}
function contentAdminAction_(b, n) {
  if (b.action !== 'contentMonth' && b.action !== 'contentUpload' && b.action !== 'contentDelete' && b.action !== 'contentLink') return null;
  var sh = contentSheet_(), month = contentMonth_(b, n), syncErr = '';
  if (b.action === 'contentLink') {
    var links = contentLinks_();
    if (b.unlink) { delete links[month]; upsert_('Settings', { key: 'contentLinks', value: JSON.stringify(links) }); }
    else {
      var sid = contentSheetId_(b.url);
      if (!sid) return { ok: false, error: 'Paste the Google Sheet link (docs.google.com/spreadsheets/d/…)' };
      var got;
      try { got = contentReadSheet_(sid, month); } catch (e) { return { ok: false, error: 'Could not open that sheet. Share it with couplobabyset@gmail.com and try again. (' + e.message + ')' }; }
      if (!got.items.length) return { ok: false, error: 'No dates with content were found in that sheet' };
      month = got.month; links[month] = sid;
      upsert_('Settings', { key: 'contentLinks', value: JSON.stringify(links) });
      syncErr = contentSync_(month, true);
    }
  }
  if (b.action === 'contentMonth' && b.sync) syncErr = contentSync_(month, true);
  if (b.action === 'contentUpload') {
    var good = (Array.isArray(b.items) ? b.items : []).filter(function (i) { return i && /^\d{4}-\d{2}-\d{2}$/.test(String(i.date)) && String(i.title || '').trim(); });
    if (!good.length) return { ok: false, error: 'No rows with a date and a title were found' };
    if (good.length > 400) return { ok: false, error: 'Too many rows (max 400 at a time)' };
    var months = {}; good.forEach(function (i) { months[String(i.date).slice(0, 7)] = 1; });
    if (b.replace) deleteWhere_('Content', function (r) { return months[r.date.slice(0, 7)]; });
    var stamp = n.date + ' ' + n.time, base = new Date().getTime().toString(36);
    var vals = good.map(function (i, k) {
      var o = { id: 'c' + base + '-' + k, date: String(i.date), title: String(i.title).trim().slice(0, 200), type: String(i.type || '').trim().slice(0, 40),
                who: String(i.who || '').trim().slice(0, 60), notes: String(i.notes || '').trim().slice(0, 1000), script: '', shoot: '', edit: '', posted: '', updatedAt: stamp };
      return SHEETS.Content.map(function (c) { return o[c]; });
    });
    sh.getRange(sh.getLastRow() + 1, 1, vals.length, SHEETS.Content.length).setNumberFormat('@').setValues(vals);
    forget_('Content');
    month = Object.keys(months).sort()[0];
  }
  if (b.action === 'contentDelete') remove_('Content', String(b.id));
  var lk = contentLinks_()[month];
  return { ok: true, month: month, items: contentRows_(month), link: lk ? 'https://docs.google.com/spreadsheets/d/' + lk + '/edit' : '', syncErr: syncErr || '',
           staff: staffList_().filter(function (s) { return s.active && contentStaff_(s); }).map(function (s) { return s.name; }) };
}

/* ---- Live link (Dec 2026): the owner links a month's Google Sheet calendar; every time the Content screens open
   (at most once a minute) the app re-reads that sheet, so any change in the sheet shows in the app.
   Settings "contentLinks" = { "2026-12": "<spreadsheet id>" }. Rows are matched by date, so ticks stay
   when a title is edited; a day emptied in the sheet disappears from the app. */
function contentLinks_() { try { return JSON.parse(setting_('contentLinks') || '{}') || {}; } catch (e) { return {}; } }
function contentSheetId_(u) {
  var s = String(u || '').trim(), m = s.match(/\/d\/([a-zA-Z0-9_-]{20,})/);
  return m ? m[1] : (/^[a-zA-Z0-9_-]{20,}$/.test(s) ? s : '');
}
var CMONTHS_ = ['january','february','march','april','may','june','july','august','september','october','november','december'];
var WEEKDAYS_ = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
/* month grid (weekday header, a row of day numbers, then a row of content) or a list with Date + Title columns */
function contentParse_(rows, name, fallbackMonth) {
  var out = [], tz = TZ;
  var hi = -1;
  for (var r0 = 0; r0 < Math.min(6, rows.length); r0++) {
    var hits = rows[r0].filter(function (c) { return WEEKDAYS_.indexOf(String(c).toLowerCase().trim()) >= 0; }).length;
    if (hits >= 5) { hi = r0; break; }
  }
  if (hi >= 0) {
    var txt = (name + ' ' + rows.slice(0, hi + 1).map(function (r) { return r.join(' '); }).join(' ')).toLowerCase();
    var mi = -1, i;
    for (i = 0; i < 12; i++) if (txt.indexOf(CMONTHS_[i]) >= 0) { mi = i; break; }
    if (mi < 0) for (i = 0; i < 12; i++) if (new RegExp('\\b' + CMONTHS_[i].slice(0, 3) + '\\b').test(txt)) { mi = i; break; }
    if (mi < 0) mi = Number(String(fallbackMonth).slice(5, 7)) - 1;
    var ym = txt.match(/20\d\d/), y;
    if (ym) y = ym[0];
    else { var now = new Date(), cm = now.getMonth(); y = String(mi < cm - 6 ? now.getFullYear() + 1 : now.getFullYear()); }
    for (var r = hi + 1; r < rows.length - 1; r++) {
      var nums = rows[r].map(function (v) { return String(v).trim(); });
      if (!nums.some(function (v) { return /^\d{1,2}$/.test(v); })) continue;
      var con = rows[r + 1] || [];
      nums.forEach(function (d, k) {
        var t = String(con[k] == null ? '' : con[k]).replace(/\s+/g, ' ').trim();
        if (/^\d{1,2}$/.test(d) && t && +d >= 1 && +d <= 31) out.push({ date: y + '-' + ('0' + (mi + 1)).slice(-2) + '-' + ('0' + d).slice(-2), title: t.slice(0, 200) });
      });
      r++;
    }
  } else if (rows.length) {
    var head = rows[0].map(function (h) { return String(h).toLowerCase().trim(); });
    var col = function (ns) { for (var j = 0; j < head.length; j++) for (var q = 0; q < ns.length; q++) if (head[j].indexOf(ns[q]) >= 0) return j; return -1; };
    var cd = col(['date', 'day']), ct = col(['title', 'topic', 'content', 'idea']), cy = col(['type', 'format']), cw = col(['assign', 'who', 'person', 'staff']), cn = col(['note', 'detail', 'brief']);
    if (cd >= 0 && ct >= 0) rows.slice(1).forEach(function (r) {
      var raw = r[cd], d = '';
      if (raw instanceof Date) d = Utilities.formatDate(raw, tz, 'yyyy-MM-dd');
      else { var s = String(raw).trim(), m;
        if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) d = m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
        else if ((m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/))) d = (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2); }
      var t = String(r[ct]).replace(/\s+/g, ' ').trim();
      if (d && t) out.push({ date: d, title: t.slice(0, 200), type: cy >= 0 ? String(r[cy]).trim().slice(0, 40) : '', who: cw >= 0 ? String(r[cw]).trim().slice(0, 60) : '', notes: cn >= 0 ? String(r[cn]).trim().slice(0, 1000) : '' });
    });
  }
  var months = {}; out.forEach(function (o) { months[o.date.slice(0, 7)] = (months[o.date.slice(0, 7)] || 0) + 1; });
  var best = Object.keys(months).sort(function (a, b) { return months[b] - months[a]; })[0] || fallbackMonth;
  return { month: best, items: out };
}
function contentReadSheet_(sid, fallbackMonth) {
  var ss = SpreadsheetApp.openById(sid), sh = ss.getSheets()[0];
  var vals = sh.getDataRange().getValues().map(function (r) { return r.map(function (v) { return v instanceof Date ? v : String(v); }); });
  return contentParse_(vals, ss.getName() + ' ' + sh.getName(), fallbackMonth);
}
/* returns '' when fine, or an error text for the admin screen */
function contentSync_(month, force) {
  var sid = contentLinks_()[month];
  if (!sid) return '';
  var cache = CacheService.getScriptCache(), ck = 'csync_' + month;
  if (!force && cache.get(ck)) return '';
  cache.put(ck, '1', 60);
  var got;
  try { got = contentReadSheet_(sid, month); } catch (e) { return 'Could not read the linked sheet: ' + e.message; }
  var want = got.items.filter(function (i) { return i.date.indexOf(month) === 0; });
  var have = rows_('Content').filter(function (r) { return r.date.indexOf(month) === 0; }).slice()
    .sort(function (a, b) { return a._row - b._row; });
  var byDate = {}; have.forEach(function (r) { (byDate[r.date] = byDate[r.date] || []).push(r); });
  var n = now_(), stamp = n.date + ' ' + n.time, base = new Date().getTime().toString(36), used = {}, adds = [], k = 0;
  var seen = {};
  want.forEach(function (w) {
    var at = seen[w.date] = (seen[w.date] || 0), old = (byDate[w.date] || [])[at];
    seen[w.date]++;
    if (old) {
      used[old.id] = 1;
      if (old.title !== w.title || (w.type != null && w.type !== '' && old.type !== w.type) || (w.who && old.who !== w.who) || (w.notes && old.notes !== w.notes)) {
        var o = {}; SHEETS.Content.forEach(function (c) { o[c] = old[c]; });
        o.title = w.title; if (w.type) o.type = w.type; if (w.who) o.who = w.who; if (w.notes) o.notes = w.notes; o.updatedAt = stamp;
        upsert_('Content', o);
      }
    } else adds.push({ id: 'g' + base + '-' + (k++), date: w.date, title: w.title, type: w.type || '', who: w.who || '', notes: w.notes || '', script: '', shoot: '', edit: '', posted: '', updatedAt: stamp });
  });
  var gone = have.filter(function (r) { return !used[r.id]; });
  if (gone.length) { var ids = {}; gone.forEach(function (r) { ids[r.id] = 1; }); deleteWhere_('Content', function (r) { return ids[r.id]; }); }
  if (adds.length) {
    var sh = contentSheet_();
    sh.getRange(sh.getLastRow() + 1, 1, adds.length, SHEETS.Content.length).setNumberFormat('@')
      .setValues(adds.map(function (o) { return SHEETS.Content.map(function (c) { return o[c]; }); }));
  }
  forget_('Content');
  return '';
}


/* ---------- Cash split (Dec 2026) ----------
   Every rupee that lands in A · Sales goes out to B–F the same day.
   COD ₹100 per order + courier extra go straight to B; the rest is split by the mode's percentages. */
var CASH_MODES = { normal: { B: 44, C: 31, D: 10, E: 10, F: 5 }, 'catch': { B: 35, C: 50, D: 10, E: 5, F: 0 } };
function cashSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('CashSplit'), c = SHEETS.CashSplit;
  if (!sh) {
    sh = ss.insertSheet('CashSplit');
    sh.getRange(1, 1, sh.getMaxRows(), c.length).setNumberFormat('@');
    sh.getRange(1, 1, 1, c.length).setValues([c]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}
function cashSplit_(amt, cod, cx, mode) {
  var p = CASH_MODES[mode] || CASH_MODES.normal, direct = cod * 100 + cx, base = amt - direct;
  if (base < 0) return null;
  var parts = {}, used = 0;
  ['B', 'C', 'D', 'E', 'F'].forEach(function (k) { parts[k] = Math.floor(base * p[k] / 100); used += parts[k]; });
  parts.B += base - used + direct;
  return parts;
}
function cashAction_(b, n, mgr) {
  var acts = { cashMonth: 1, cashSave: 1, cashDelete: 1, cashMode: 1, cashTick: 1 };
  if (!acts[b.action]) return null;
  cashSheet_();
  var month = /^\d{4}-\d{2}$/.test(String(b.month || '')) ? String(b.month) : n.date.slice(0, 7);
  if (b.action === 'cashMode') {
    if (!CASH_MODES[b.mode]) return { ok: false, error: 'Unknown mode' };
    upsert_('Settings', { key: 'cashMode', value: String(b.mode) });
  }
  /* "I sent this part" ticks: Settings "cashTicks" = {rowId: {B: amount}}. 0 takes a tick away. Ticks of deleted days are dropped. */
  var ticks = {}; try { ticks = JSON.parse(setting_('cashTicks') || '{}') || {}; } catch (e) { ticks = {}; }
  if (b.action === 'cashTick') {
    var set = b.set || {}, live = {}, keep = {};
    rows_('CashSplit').forEach(function (r) { live[r.id] = 1; });
    Object.keys(set).forEach(function (id) { var t = ticks[id] || {}; ['B', 'C', 'D', 'E', 'F'].forEach(function (k) { if (set[id] && set[id][k] != null) { var v = Math.floor(Number(set[id][k]) || 0); if (v > 0) t[k] = v; else delete t[k]; } }); ticks[id] = t; });
    Object.keys(ticks).forEach(function (id) { if (live[id] && Object.keys(ticks[id]).length) keep[id] = ticks[id]; });
    ticks = keep; upsert_('Settings', { key: 'cashTicks', value: JSON.stringify(ticks) });
  }
  if (b.action === 'cashSave') {
    var d = String(b.date || n.date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return { ok: false, error: 'Pick a date' };
    var amt = Math.floor(Number(b.amt) || 0), cod = Math.max(0, Math.floor(Number(b.cod) || 0)), cx = Math.max(0, Math.floor(Number(b.cx) || 0));
    var mode = CASH_MODES[b.mode] ? String(b.mode) : 'normal';
    if (amt <= 0) return { ok: false, error: 'Type the amount received' };
    var parts = cashSplit_(amt, cod, cx, mode);
    if (!parts) return { ok: false, error: 'COD ₹100s and courier extra are more than the amount received' };
    var was = b.id ? findRow_('CashSplit', String(b.id)) : null;
    if (b.id && !was) return { ok: false, error: 'That entry was deleted. Reload.' };
    upsert_('CashSplit', { id: was ? was.id : 'k' + new Date().getTime().toString(36), date: d, amt: amt, cod: cod, cx: cx, mode: mode,
      B: parts.B, C: parts.C, D: parts.D, E: parts.E, F: parts.F, by: (mgr ? mgr.name : 'admin') + (was ? ' (edited)' : ''), createdAt: was ? was.createdAt : n.date + ' ' + n.time });
    month = d.slice(0, 7);
  }
  if (b.action === 'cashDelete') remove_('CashSplit', String(b.id));
  var re = /^\d{4}-\d{2}-\d{2}$/, from = String(b.from || ''), to = String(b.to || '');
  var inRange = re.test(from) && re.test(to) ? function (d) { return d >= from && d <= to; } : function (d) { return d.indexOf(month) === 0; };
  var rows = rows_('CashSplit').filter(function (r) { return inRange(String(r.date)); })
    .map(function (r) { return { id: r.id, date: r.date, amt: +r.amt || 0, cod: +r.cod || 0, cx: +r.cx || 0, mode: r.mode, B: +r.B || 0, C: +r.C || 0, D: +r.D || 0, E: +r.E || 0, F: +r.F || 0, by: r.by, createdAt: r.createdAt }; })
    .sort(function (x, y) { return String(y.date + y.createdAt).localeCompare(String(x.date + x.createdAt)); });
  return { ok: true, month: month, from: from, to: to, today: n.date, mode: CASH_MODES[setting_('cashMode')] ? setting_('cashMode') : 'normal', rows: rows, ticks: ticks };
}

/* ================= Outside production tickets (Dec 2026) =================
   Hand work, skirts, jerseys… are made outside. A ticket is raised (by any staff from their page, or by the admin),
   the admin gets an alert, marks it "Given out" (to whom, by when), then "Received back".
   status: open (waiting to give) → given (with the outside worker) → back (received) · or cancel */
SHEETS.OutProd = ['id','ticketNo','date','kind','item','orderNos','qty','worker','due','status','raisedBy','givenAt','givenBy','backAt','backQty','note','createdAt','updatedAt','orderId'];  // orderId = the order that made this ticket by itself
var OP_KINDS = ['Hand work', 'Skirt', 'Jersey', 'Other'];
function opSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('OutProd'), c = SHEETS.OutProd;
  if (!sh) {
    sh = ss.insertSheet('OutProd');
    sh.getRange(1, 1, sh.getMaxRows(), c.length).setNumberFormat('@');
    sh.getRange(1, 1, 1, c.length).setValues([c]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}
function opClean_(r) {
  return { id: r.id, ticketNo: r.ticketNo, date: r.date, kind: r.kind, item: r.item, orderNos: r.orderNos, qty: Number(r.qty) || 0, worker: r.worker, due: r.due,
    status: r.status || 'open', raisedBy: r.raisedBy, givenAt: r.givenAt, givenBy: r.givenBy, backAt: r.backAt, backQty: Number(r.backQty) || 0, note: r.note, createdAt: r.createdAt, updatedAt: r.updatedAt, orderId: r.orderId || '' };
}
function opAlerts_(n) {
  var open = 0, late = 0, soon = 0, newest = '';
  rows_('OutProd').forEach(function (r) {
    if (r.status === 'open') { open++; if (r.createdAt > newest) newest = r.createdAt; }
    if (r.status === 'given' && r.due) { if (r.due < n.date) late++; else if (r.due === n.date) soon++; }
  });
  return { open: open, late: late, dueToday: soon, newest: newest };
}
function opNew_(b, n, by) {
  var t = function (v) { return String(v == null ? '' : v).trim(); };
  var kind = OP_KINDS.indexOf(t(b.kind)) >= 0 ? t(b.kind) : 'Other';
  var item = t(b.item).slice(0, 120), qty = Math.max(0, Math.floor(Number(b.qty) || 0));
  if (!item && kind === 'Other') return { error: 'Type what has to be made' };
  if (qty <= 0) return { error: 'Type how many pieces' };
  var ym = n.date.slice(2, 4) + n.date.slice(5, 7), seq = rows_('OutProd').filter(function (r) { return String(r.ticketNo).indexOf('OP' + ym + '-') === 0; }).length + 1;
  var stamp = n.date + ' ' + n.time;
  return { row: { id: 'p' + new Date().getTime().toString(36) + Math.floor(Math.random() * 1e3).toString(36), ticketNo: 'OP' + ym + '-' + (seq < 10 ? '0' : '') + seq, date: n.date,
    kind: kind, item: item, orderNos: t(b.orderNos).toUpperCase().slice(0, 200), qty: qty, worker: '', due: /^\d{4}-\d{2}-\d{2}$/.test(t(b.due)) ? t(b.due) : '',
    status: 'open', raisedBy: by, givenAt: '', givenBy: '', backAt: '', backQty: 0, note: t(b.note).slice(0, 300), createdAt: stamp, updatedAt: stamp } };
}
/* staff page: raise a ticket and see your own (production staff see all open ones) */
function outprodStaffAction_(b, n) {
  if (b.action !== 'opMine' && b.action !== 'opRaise') return null;
  var me = staffList_().filter(function (x) { return x.id === b.staffId; })[0];
  if (!me) return { ok: false, error: 'Staff not found' };
  if (me.pin && String(me.pin) !== String(b.pin)) return { ok: false, error: 'Wrong PIN' };
  opSheet_();
  if (b.action === 'opRaise') {
    var r = opNew_(b, n, me.name);
    if (r.error) return { ok: false, error: r.error };
    upsert_('OutProd', r.row);
  }
  var prod = cats_(me.role, me.sales).some(function (c) { return c === 'Production' || c === 'Printing' || c === 'Design'; });
  var since = ad_(n.date, -45);
  var list = rows_('OutProd').filter(function (x) { return x.date >= since && (x.raisedBy === me.name || (prod && x.status !== 'cancel')); })
    .map(opClean_).sort(function (x, y) { return String(y.createdAt).localeCompare(String(x.createdAt)); });
  return { ok: true, today: n.date, kinds: OP_KINDS, tickets: list };
}
/* admin (or staff with the "Outside production" tab) */
function outprodAdminAction_(b, n, mgr) {
  var A = { opList: 1, opProducts: 1, opAlerts: 1, opSave: 1, opGive: 1, opBack: 1, opCancel: 1, opReopen: 1, opDelete: 1 };
  if (!A[b.action]) return null;
  opSheet_();
  var stamp = n.date + ' ' + n.time, who = mgr ? mgr.name : 'Admin';
  if (b.action === 'opAlerts') return { ok: true, alerts: opAlerts_(n) };
  if (b.action === 'opProducts') {
    var pl = (Array.isArray(b.products) ? b.products : []).map(function (x) { return String(x || '').trim().toUpperCase(); }).filter(String);
    upsert_('Settings', { key: 'opProducts', value: JSON.stringify(pl) });
  }
  var get = function () { var r = findRow_('OutProd', String(b.id || '')); return r ? JSON.parse(JSON.stringify(r)) : null; };
  if (b.action === 'opSave') {
    if (b.id) {
      var e = get(); if (!e) return { ok: false, error: 'Ticket not found. Reload.' };
      var t = function (v) { return String(v == null ? '' : v).trim(); };
      e.kind = OP_KINDS.indexOf(t(b.kind)) >= 0 ? t(b.kind) : e.kind; e.item = t(b.item).slice(0, 120); e.orderNos = t(b.orderNos).toUpperCase().slice(0, 200);
      e.qty = Math.max(1, Math.floor(Number(b.qty) || e.qty)); e.note = t(b.note).slice(0, 300); e.worker = t(b.worker).slice(0, 80);
      e.due = /^\d{4}-\d{2}-\d{2}$/.test(t(b.due)) ? t(b.due) : ''; e.updatedAt = stamp; upsert_('OutProd', e);
    } else {
      var r = opNew_(b, n, who); if (r.error) return { ok: false, error: r.error };
      if (b.giveNow) {
        var w = String(b.worker || '').trim(); if (!w) return { ok: false, error: 'Type who you gave it to' };
        r.row.status = 'given'; r.row.worker = w.slice(0, 80); r.row.givenAt = stamp; r.row.givenBy = who;
      }
      upsert_('OutProd', r.row);
    }
  }
  if (b.action === 'opGive') {
    var g = get(); if (!g) return { ok: false, error: 'Ticket not found. Reload.' };
    var wk = String(b.worker || '').trim(); if (!wk) return { ok: false, error: 'Type who you gave it to' };
    g.status = 'given'; g.worker = wk.slice(0, 80); g.givenAt = stamp; g.givenBy = who; g.updatedAt = stamp;
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(b.due || ''))) g.due = String(b.due);
    upsert_('OutProd', g);
  }
  if (b.action === 'opBack') {
    var k = get(); if (!k) return { ok: false, error: 'Ticket not found. Reload.' };
    var q = Math.max(0, Math.floor(Number(b.backQty) || 0)); if (q <= 0) return { ok: false, error: 'Type how many pieces came back' };
    k.backQty = q; k.updatedAt = stamp;
    if (q >= (Number(k.qty) || 0)) { k.status = 'back'; k.backAt = stamp; }
    if (b.note) k.note = (k.note ? k.note + ' · ' : '') + String(b.note).trim().slice(0, 200);
    upsert_('OutProd', k);
  }
  if (b.action === 'opCancel' || b.action === 'opReopen') {
    var c = get(); if (!c) return { ok: false, error: 'Ticket not found. Reload.' };
    if (b.action === 'opCancel') { c.status = 'cancel'; } else { c.status = c.givenAt ? 'given' : 'open'; c.backAt = ''; }
    c.updatedAt = stamp; upsert_('OutProd', c);
  }
  if (b.action === 'opDelete') { if (mgr) return { ok: false, error: 'Only the owner can delete a ticket' }; remove_('OutProd', String(b.id)); }
  var since = ad_(n.date, -120);
  var list = rows_('OutProd').filter(function (x) { return x.date >= since || x.status === 'open' || x.status === 'given'; })
    .map(opClean_).sort(function (x, y) { return String(y.createdAt).localeCompare(String(x.createdAt)); });
  var names = {}; productList_().forEach(function (p) { if (p.active) names[String(p.name).trim().toUpperCase()] = 1; });
  return { ok: true, today: n.date, kinds: OP_KINDS, tickets: list, alerts: opAlerts_(n), opProducts: opProducts_(), productNames: Object.keys(names).sort() };
}

/* products the admin marked "made outside" (Outside production tab). Picking one in an order makes a ticket by itself. */
function opProducts_() { try { var v = JSON.parse(setting_('opProducts') || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
function opAuto_(o, by, n) {
  try {
    var want = opProducts_(); if (!want.length || !o || !o.id) return;
    opSheet_();
    var have = {}; rows_('OutProd').forEach(function (r) { if (r.orderId === o.id) have[String(r.kind).toUpperCase()] = 1; });
    var stamp = n.date + ' ' + n.time, ym = n.date.slice(2, 4) + n.date.slice(5, 7);
    orderItems_(o).forEach(function (it) {
      var pn = String(it.product || '').trim().toUpperCase();
      if (want.indexOf(pn) < 0 || have[pn]) return;
      have[pn] = 1;
      var seq = rows_('OutProd').filter(function (r) { return String(r.ticketNo).indexOf('OP' + ym + '-') === 0; }).length + 1;
      upsert_('OutProd', { id: 'p' + new Date().getTime().toString(36) + Math.floor(Math.random() * 1e4).toString(36), ticketNo: 'OP' + ym + '-' + (seq < 10 ? '0' : '') + seq,
        date: n.date, kind: pn, item: it.type || o.type || '', orderNos: String(o.orderNo || '').toUpperCase(), qty: Math.max(1, Number(it.qty) || 1), worker: '', due: '',
        status: 'open', raisedBy: by + ' (order)', givenAt: '', givenBy: '', backAt: '', backQty: 0, note: String(o.customer || ''), createdAt: stamp, updatedAt: stamp, orderId: o.id });
    });
  } catch (e) {}  // a ticket problem must never stop the order from saving
}
