// Everything the voice agent says, per supported language. Lines are fixed, reviewed text with values from
// engine state slotted in; no model ever writes or translates them, so a translation can never turn
// "not confirmed" into "confirmed". A language is supported only when it has a full catalog here AND veto
// words, number words and eval cases in relay.mjs / test/fixtures. Anything else fails closed (see relay.mjs).
// ponytail: catalogs are code; move to reviewed JSON files when a non-developer translator maintains them.
import {profiles,staff,slots} from './engine.mjs';

// Twilio `text` message `lang` tag per supported language (ElevenLabs speaks it).
// Language a technician's offer call opens in. The call then follows what they actually speak.
export const staffLang={iman:'ms',mei:'en',kai:'zh'};
// Deepgram's per-utterance tag -> supported language, or null. Spoken Malay is usually tagged "id".
// Cantonese (zh-HK) is not Mandarin: its negation words (唔, 冇) differ, so it is unsupported, not mapped.
// Deepgram's tags are noisy on short turns (live: "我们的冷藏库不冷了" tagged en, "Chiller kami tak sejuk" tagged
// es, "没错" tagged multi). Two deterministic corrections: Han characters are Chinese whatever the tag (Cantonese
// keeps its zh-HK/yue tag and stays unsupported); an unsupported tag on text with two or more common Malay words
// is Malay (safe: the Malay veto words cover it). Anything else unknown is unsupported.
const MALAY=/\b(saya|kami|kita|awak|tak|tidak|sudah|dah|belum|ini|itu|betul|tolong|boleh|sejuk|rosak|terima|kasih|lagi|nak|ada|tiada)\b/g;
export function langOf(tag,text=''){const t=String(tag||'').toLowerCase(),x=String(text).toLowerCase();
 if(/^(zh-hk|yue)/.test(t))return null;
 if(/\p{Script=Han}/u.test(x))return 'zh';
 if(/^en\b/.test(t))return 'en';if(/^(ms|id)\b/.test(t))return 'ms';if(/^(zh(-cn|-hans|-sg)?|cmn)$/.test(t))return 'zh';
 if(new Set(x.match(MALAY)).size>=2)return 'ms';return null}
// Only a real sentence moves the reply language: "ok", "ya", "bye" are shared across languages.
export const sentence=text=>String(text).trim().split(/\s+/).filter(w=>/\p{L}/u.test(w)).length>=2||(String(text).match(/\p{Script=Han}/gu)||[]).length>=3;

const digits=d=>d.split('').join(' ');
// Domain words from engine state. Site names are proper nouns and stay as they are.
export const TERMS={
 ms:{'Walk-in chiller':'bilik sejuk walk-in','Till terminal':'terminal kaunter','Air handler':'unit pengendali udara','Monitoring gateway':'gateway pemantauan',
  'Evaporator fan':'kipas penyejat','Terminal PSU':'bekalan kuasa terminal','Fan drive':'pemacu kipas','Interface module':'modul antara muka',
  'Walk-in chiller temperature is rising during lunch service.':'Suhu bilik sejuk walk-in naik semasa waktu makan tengah hari.',
  'Checkout terminal does not start before opening.':'Terminal kaunter tidak dapat dihidupkan sebelum kedai dibuka.',
  'Air handler has stopped during operating hours.':'Unit pengendali udara berhenti semasa waktu operasi.',
  'Gateway is offline; plant readings are unavailable.':'Gateway di luar talian; bacaan loji tidak tersedia.',
  'Today, 9:00 pm MYT':'hari ini, 9 malam','Tomorrow, 10:00 am MYT':'esok, 10 pagi','Day after tomorrow, 10:00 am MYT':'lusa, 10 pagi',
  'Parts and labour covered':'Alat ganti dan upah dilindungi waranti','Inspection covered; parts billed separately':'Pemeriksaan dilindungi waranti; alat ganti dicaj berasingan'},
 zh:{'Walk-in chiller':'冷藏库','Till terminal':'收银终端','Air handler':'空气处理机','Monitoring gateway':'监控网关',
  'Evaporator fan':'蒸发器风扇','Terminal PSU':'终端电源','Fan drive':'风扇驱动器','Interface module':'接口模块',
  'Walk-in chiller temperature is rising during lunch service.':'午餐时段冷藏库温度在上升。',
  'Checkout terminal does not start before opening.':'收银终端在开店前无法启动。',
  'Air handler has stopped during operating hours.':'空气处理机在营业时间停止运行。',
  'Gateway is offline; plant readings are unavailable.':'网关离线，无法读取工厂数据。',
  'Today, 9:00 pm MYT':'今天晚上9点','Tomorrow, 10:00 am MYT':'明天上午10点','Day after tomorrow, 10:00 am MYT':'后天上午10点',
  'Parts and labour covered':'零件和人工在保修范围内','Inspection covered; parts billed separately':'检查在保修范围内，零件另外收费'}};
export const term=(lang,x)=>TERMS[lang]?.[x]??x;

export const CATALOG={
 en:{
  greeting:'SambungOps service desk. This is a synthetic demo line, please do not share personal details. You can speak English, Bahasa Melayu or Mandarin. What is wrong with your equipment?',
  opened:a=>'Thank you, I have opened a service case for the '+a.toLowerCase()+'. Please read me the four digit serial number on the unit label.',
  held:d=>'I have '+digits(d)+'. Please go on.',
  readback:(p,d)=>'I heard serial '+p+' '+digits(d)+'. Is that correct?',
  reask:(p,d)=>'No problem, nothing is recorded yet. I heard serial '+p+' '+digits(d)+'. Is that correct? Please say yes or no.',
  askClose:'Just to be sure: is the equipment working again, and may I close the case? Please say yes or no.',
  reaskClose:'No problem, nothing is recorded yet. Is the equipment working again, and may I close the case? Please say yes or no.',
  closed:'Thank you. You confirmed the equipment is working, so the case is closed. Goodbye.',
  readAgain:'Okay, please read the four digit serial again, one digit at a time.',
  staysOpen:'Okay, the case stays open. The desk will follow up.',
  cannotClose:'I cannot close the case yet, because the technician has not recorded completed work. Here is what is confirmed.',
  standing:'Here is where things stand.',goodbye:'Goodbye.',
  notCaughtSerial:'Sorry, I did not catch that. Please read the four digit serial number on the unit label.',
  notCaughtOpen:'Sorry, I did not catch that. You can ask what is confirmed, or say goodbye.',
  locked:'The serial is locked because the desk has already started dispatch on it. Nothing was changed; a person will review any correction.',
  stale:'The case changed while we were talking, so nothing was recorded.',
  already:'That serial is already on the case.',
  tooManySerials:'I still cannot match the serial, so nothing has been recorded. A person from the service desk will check the unit with you and call you back. Goodbye.',
  unknownSerial:'I cannot find that serial in the vendor register, so nothing has been recorded. Please read the label again.',
  matched:'Thank you, the serial matches the vendor register.',
  callBack:'The service desk will call you back once a named technician accepts.',
  foreign:'Sorry, I can only confirm details in English, Bahasa Melayu or Mandarin. Nothing new has been recorded. A person from the service desk will call you back. Goodbye.',
  // Status, generated from engine state only.
  asset:(serial,cov)=>'Asset: '+serial+'. '+(cov||'Warranty has not been checked')+'.',
  visit:(name,slot)=>name+' accepted an inspection: '+slot+'.',noVisit:'No inspection appointment is confirmed.',
  quote:(rm,ok)=>'Repair quote: RM'+rm+'. '+(ok?'Approved for this quote only; no payment collected.':'Fresh manager approval is pending.'),
  partYes:p=>p+' is marked available.',partNo:p=>p+' is unavailable. Earliest estimate: tomorrow, not a delivery promise.',
  verified:'Customer verified restoration; case closed.',proofPending:'Technician reported restoration; customer confirmation pending.',notDone:'Repair is not confirmed complete.',
  // Technician leg.
  offerGone:'Hello, this is the SambungOps service desk. The visit we called about is no longer open, so there is nothing to accept. Goodbye.',
  offer:(name,no,site,asset,fault,slot)=>'Hello '+name+', this is the SambungOps service desk with inspection offer '+no+'. '+site+', '+asset.toLowerCase()+': '+fault+' The visit is '+slot+'. This is an inspection only, not an approved repair. Please say I accept, or I decline.',
  changed:'The offer changed while we were talking, so nothing was recorded. The desk will call you again if needed. Goodbye.',
  accepted:(no,slot,part)=>'Recorded: you accepted inspection '+no+', '+slot+'. No repair or charge is approved yet. Is the '+part.toLowerCase()+' available? Say part available, part unavailable, or goodbye.',
  declined:no=>'Recorded: you declined inspection '+no+'. Thank you. Goodbye.',
  sayWords:'To record it, please say the words I accept, or I decline.',
  byeNothing:'Nothing was recorded. The desk may call again. Goodbye.',
  sorryOffer:'Sorry, nothing has been recorded. Please say I accept, or I decline.',
  partRecorded:(p,yes)=>'Recorded: '+p+(yes?' is available.':' is unavailable. The customer will hear that tomorrow is an estimate, not a promise.')+' Anything else? Otherwise say goodbye.',
  thanksBye:'Thank you. Goodbye.',
  sorryPart:'Sorry, I did not catch that. Say part available, part unavailable, or goodbye.',
  // Negotiation with a technician: a new time is only proposed here; it is recorded when they accept it.
  counterOk:slot=>'I can move the visit to '+slot+'. That is inside the customer\'s service window, and the customer will be told. Do you accept '+slot+'? Please say I accept, or I decline.',
  counterLatest:(asked,slot)=>asked+' is outside the customer\'s 24 hour service window, so I cannot agree to it; I have noted it for the service desk. The latest I can agree is '+slot+'. Can you do '+slot+' instead?',
  cantThen:(slot,alt)=>'Understood, '+slot+' does not work for you. Could you do '+alt+' instead? Say yes, name another time, or say I decline.',
  timeOnly:slot=>'On this call I can only change the visit time. The terms stay as they are, and charges are never agreed by phone. The offer is for '+slot+'. Please say I accept, or I decline.',
  counterDesk:slot=>'That is outside the customer\'s service window, so only the service desk can agree it. The offer is still for '+slot+'. Please say I accept, or I decline.',
  whichTime:(a,b)=>'Sorry, which time can you do: '+a+', or '+b+'?',
  altFixed:slot=>'This request is only for '+slot+'; the customer already has a later visit booked. Can you do '+slot+'? Please say I accept, or I decline.',
  // The customer stays on the line while the agent dispatches.
  dispatching:(name,slot)=>'I am calling technician '+name+' now for '+slot+'. Please stay on the line; it usually takes about a minute.',
  techAccepted:(name,slot)=>'Good news: '+name+' accepted the inspection for '+slot+'. No repair or charge is approved yet.',
  techRetimed:(name,from,slot)=>name+' cannot make '+from+'. They accepted '+slot+', which is inside your service window. Do you want me to ask another technician for '+from+'? Please say yes or no.',
  tryingNext:(prev,name,slot)=>prev+' cannot take it. I am calling '+name+' for '+slot+' now.',
  altAccepted:(name,slot,prev)=>name+' accepted '+slot+'. That replaces '+prev+'\'s later visit, which is released.',
  altFailed:(name,prev,slot)=>name+' cannot do it. '+prev+', '+slot+', stays confirmed.',
  keepSlot:(name,slot)=>'All right. '+name+', '+slot+', stays confirmed.',
  noTech:'No technician has accepted yet. Nothing was confirmed; the service desk will call you back.',
  altPending:(name,slot)=>name+' has been asked for an earlier visit, '+slot+'. Not confirmed yet.'},
 ms:{
  greeting:'Meja servis SambungOps. Ini talian demo sintetik, jangan kongsi maklumat peribadi. Anda boleh bercakap dalam Bahasa Melayu, English atau Mandarin. Apakah masalah peralatan anda?',
  opened:a=>'Terima kasih, saya sudah buka kes servis untuk '+a+'. Sila bacakan nombor siri empat digit pada label unit.',
  held:d=>'Saya dapat '+digits(d)+'. Sila teruskan.',
  readback:(p,d)=>'Saya dengar nombor siri '+p+' '+digits(d)+'. Betul?',
  reask:(p,d)=>'Tak apa, belum ada apa-apa yang direkodkan. Saya dengar nombor siri '+p+' '+digits(d)+'. Betul? Sila jawab ya atau tidak.',
  askClose:'Untuk kepastian: adakah peralatan sudah berfungsi semula, dan boleh saya tutup kes ini? Sila jawab ya atau tidak.',
  reaskClose:'Tak apa, belum ada apa-apa yang direkodkan. Adakah peralatan sudah berfungsi semula, dan boleh saya tutup kes ini? Sila jawab ya atau tidak.',
  closed:'Terima kasih. Anda sahkan peralatan sudah berfungsi, jadi kes ini ditutup. Selamat tinggal.',
  readAgain:'Baik, sila bacakan semula nombor siri empat digit, satu demi satu.',
  staysOpen:'Baik, kes ini kekal terbuka. Meja servis akan menghubungi anda.',
  cannotClose:'Saya belum boleh tutup kes ini, kerana juruteknik belum merekodkan kerja yang siap. Ini perkara yang sudah disahkan.',
  standing:'Ini status terkini.',goodbye:'Selamat tinggal.',
  notCaughtSerial:'Maaf, saya kurang jelas. Sila bacakan nombor siri empat digit pada label unit.',
  notCaughtOpen:'Maaf, saya kurang jelas. Anda boleh tanya apa yang sudah disahkan, atau ucap selamat tinggal.',
  locked:'Nombor siri ini sudah dikunci kerana meja servis telah mula menghantar juruteknik. Tiada apa-apa diubah; seorang petugas akan menyemak sebarang pembetulan.',
  stale:'Kes ini berubah semasa kita bercakap, jadi tiada apa-apa direkodkan.',
  already:'Nombor siri itu sudah ada dalam kes ini.',
  tooManySerials:'Saya masih tidak dapat memadankan nombor siri, jadi tiada apa-apa direkodkan. Petugas meja servis akan menyemak unit bersama anda dan menghubungi anda semula. Selamat tinggal.',
  unknownSerial:'Saya tidak jumpa nombor siri itu dalam daftar vendor, jadi tiada apa-apa direkodkan. Sila baca label sekali lagi.',
  matched:'Terima kasih, nombor siri sepadan dengan daftar vendor.',
  callBack:'Meja servis akan menghubungi anda semula selepas juruteknik yang dinamakan menerima tugasan.',
  foreign:'Maaf, saya hanya boleh mengesahkan butiran dalam Bahasa Melayu, English atau Mandarin. Tiada apa-apa yang baru direkodkan. Petugas meja servis akan menghubungi anda semula. Selamat tinggal.',
  asset:(serial,cov)=>'Aset: '+serial+'. '+(cov||'Waranti belum disemak')+'.',
  visit:(name,slot)=>name+' telah menerima pemeriksaan: '+slot+'.',noVisit:'Belum ada temu janji pemeriksaan yang disahkan.',
  quote:(rm,ok)=>'Sebut harga pembaikan: RM'+rm+'. '+(ok?'Diluluskan untuk sebut harga ini sahaja; tiada bayaran dikutip.':'Kelulusan baharu daripada pengurus masih belum diterima.'),
  partYes:p=>p[0].toUpperCase()+p.slice(1)+' ada.',partNo:p=>p[0].toUpperCase()+p.slice(1)+' tiada. Anggaran paling awal: esok, bukan janji penghantaran.',
  verified:'Pelanggan sahkan peralatan berfungsi; kes ditutup.',proofPending:'Juruteknik melaporkan pembaikan siap; menunggu pengesahan pelanggan.',notDone:'Pembaikan belum disahkan siap.',
  offerGone:'Helo, ini meja servis SambungOps. Lawatan yang kami maksudkan sudah tidak dibuka, jadi tiada apa-apa untuk diterima. Selamat tinggal.',
  offer:(name,no,site,asset,fault,slot)=>'Helo '+name+', ini meja servis SambungOps dengan tawaran pemeriksaan '+no+'. '+site+', '+asset+': '+fault+' Lawatan pada '+slot+'. Ini pemeriksaan sahaja, bukan pembaikan yang diluluskan. Sila sebut saya terima, atau saya tolak.',
  changed:'Tawaran ini berubah semasa kita bercakap, jadi tiada apa-apa direkodkan. Meja servis akan menghubungi anda lagi jika perlu. Selamat tinggal.',
  accepted:(no,slot,part)=>'Direkodkan: anda menerima pemeriksaan '+no+', '+slot+'. Belum ada pembaikan atau caj yang diluluskan. Adakah '+part+' ada? Sebut alat ganti ada, alat ganti tiada, atau selamat tinggal.',
  declined:no=>'Direkodkan: anda menolak pemeriksaan '+no+'. Terima kasih. Selamat tinggal.',
  sayWords:'Untuk merekodkannya, sila sebut saya terima, atau saya tolak.',
  byeNothing:'Tiada apa-apa direkodkan. Meja servis mungkin menghubungi anda lagi. Selamat tinggal.',
  sorryOffer:'Maaf, tiada apa-apa direkodkan. Sila sebut saya terima, atau saya tolak.',
  partRecorded:(p,yes)=>'Direkodkan: '+p+(yes?' ada.':' tiada. Pelanggan akan dimaklumkan bahawa esok hanya anggaran, bukan janji.')+' Ada apa-apa lagi? Jika tiada, ucap selamat tinggal.',
  thanksBye:'Terima kasih. Selamat tinggal.',
  sorryPart:'Maaf, saya kurang jelas. Sebut alat ganti ada, alat ganti tiada, atau selamat tinggal.',
  counterOk:slot=>'Saya boleh tukar lawatan ke '+slot+'. Itu masih dalam tempoh servis pelanggan, dan pelanggan akan dimaklumkan. Adakah anda terima '+slot+'? Sila sebut saya terima, atau saya tolak.',
  counterLatest:(asked,slot)=>asked+' di luar tempoh servis 24 jam pelanggan, jadi saya tidak boleh bersetuju; saya sudah catat untuk meja servis. Paling lewat saya boleh setuju '+slot+'. Boleh anda datang '+slot+'?',
  cantThen:(slot,alt)=>'Faham, '+slot+' tidak sesuai untuk anda. Boleh anda datang '+alt+'? Sebut ya, sebut masa lain, atau sebut saya tolak.',
  timeOnly:slot=>'Dalam panggilan ini saya hanya boleh menukar masa lawatan. Terma kekal, dan caj tidak dipersetujui melalui telefon. Tawaran untuk '+slot+'. Sila sebut saya terima, atau saya tolak.',
  counterDesk:slot=>'Itu di luar tempoh servis pelanggan, jadi hanya meja servis boleh bersetuju. Tawaran masih untuk '+slot+'. Sila sebut saya terima, atau saya tolak.',
  whichTime:(a,b)=>'Maaf, masa mana yang anda boleh: '+a+', atau '+b+'?',
  altFixed:slot=>'Permintaan ini hanya untuk '+slot+'; pelanggan sudah ada lawatan yang lebih lewat. Boleh anda datang '+slot+'? Sila sebut saya terima, atau saya tolak.',
  dispatching:(name,slot)=>'Saya sedang menghubungi juruteknik '+name+' untuk '+slot+'. Sila kekal dalam talian; biasanya mengambil masa kira-kira seminit.',
  techAccepted:(name,slot)=>'Berita baik: '+name+' menerima pemeriksaan pada '+slot+'. Belum ada pembaikan atau caj yang diluluskan.',
  techRetimed:(name,from,slot)=>name+' tidak dapat datang '+from+'. Dia menerima '+slot+', yang masih dalam tempoh servis anda. Mahu saya tanya juruteknik lain untuk '+from+'? Sila jawab ya atau tidak.',
  tryingNext:(prev,name,slot)=>prev+' tidak dapat mengambil tugasan ini. Saya sedang menghubungi '+name+' untuk '+slot+'.',
  altAccepted:(name,slot,prev)=>name+' menerima '+slot+'. Ini menggantikan lawatan '+prev+' yang lebih lewat, yang kini dilepaskan.',
  altFailed:(name,prev,slot)=>name+' tidak dapat datang. '+prev+', '+slot+', kekal disahkan.',
  keepSlot:(name,slot)=>'Baik. '+name+', '+slot+', kekal disahkan.',
  noTech:'Belum ada juruteknik yang menerima. Tiada apa-apa disahkan; meja servis akan menghubungi anda semula.',
  altPending:(name,slot)=>name+' telah diminta untuk lawatan lebih awal, '+slot+'. Belum disahkan.'},
 zh:{
  greeting:'这里是SambungOps维修服务台。这是一条合成演示线路，请不要提供个人资料。您可以说中文、English或马来语。请问您的设备出了什么问题？',
  opened:a=>'谢谢，我已经为'+a+'开了维修个案。请读出设备标签上的四位序列号。',
  held:d=>'我记下了'+digits(d)+'。请继续。',
  readback:(p,d)=>'我听到的序列号是'+p+' '+digits(d)+'。对吗？',
  reask:(p,d)=>'没关系，目前还没有记录任何内容。我听到的序列号是'+p+' '+digits(d)+'。对吗？请回答对或不对。',
  askClose:'为了确认：设备已经恢复正常了吗？我可以关闭这个个案吗？请回答是或不是。',
  reaskClose:'没关系，目前还没有记录任何内容。设备已经恢复正常了吗？我可以关闭这个个案吗？请回答是或不是。',
  closed:'谢谢。您已确认设备恢复正常，个案已关闭。再见。',
  readAgain:'好的，请再读一次四位序列号，一个一个数字读。',
  staysOpen:'好的，个案继续保持开启，服务台会跟进。',
  cannotClose:'我暂时不能关闭个案，因为技术员还没有记录完成的工作。以下是已经确认的内容。',
  standing:'目前的情况如下。',goodbye:'再见。',
  notCaughtSerial:'抱歉，我没听清楚。请读出设备标签上的四位序列号。',
  notCaughtOpen:'抱歉，我没听清楚。您可以问目前确认了什么，或者说再见。',
  locked:'这个序列号已经锁定，因为服务台已经开始派工。没有做任何更改；如需更正，会有专人处理。',
  stale:'我们通话期间个案有变动，所以没有记录任何内容。',
  already:'这个序列号已经在个案里了。',
  tooManySerials:'序列号仍然无法匹配，所以没有记录任何内容。服务台的工作人员会和您一起核对设备，并回电给您。再见。',
  unknownSerial:'我在供应商的资产登记里找不到这个序列号，所以没有记录任何内容。请再看一次标签。',
  matched:'谢谢，序列号与供应商登记相符。',
  callBack:'指定的技术员接单后，服务台会回电给您。',
  foreign:'抱歉，我只能用中文、English或马来语确认资料。没有记录任何新内容。服务台的工作人员会回电给您。再见。',
  asset:(serial,cov)=>'资产：'+serial+'。'+(cov||'尚未核对保修')+'。',
  visit:(name,slot)=>name+'已接受检查安排：'+slot+'。',noVisit:'目前没有确认的检查预约。',
  quote:(rm,ok)=>'维修报价：RM'+rm+'。'+(ok?'只批准这一份报价，没有收取任何款项。':'还在等待经理重新批准。'),
  partYes:p=>p+'有货。',partNo:p=>p+'缺货。最早预计明天，不是交货承诺。',
  verified:'客户已确认恢复正常，个案已关闭。',proofPending:'技术员已报告修复完成，等待客户确认。',notDone:'维修尚未确认完成。',
  offerGone:'您好，这里是SambungOps服务台。我们来电要安排的上门检查已经取消，所以不需要接受。再见。',
  offer:(name,no,site,asset,fault,slot)=>'您好'+name+'，这里是SambungOps服务台，有一个检查工单，编号'+no+'。地点'+site+'，'+asset+'：'+fault+'上门时间是'+slot+'。这只是检查，不是已批准的维修。请说"我接受"或"我拒绝"。',
  changed:'我们通话期间工单有变动，所以没有记录任何内容。如有需要，服务台会再联系您。再见。',
  accepted:(no,slot,part)=>'已记录：您接受了检查工单'+no+'，'+slot+'。目前还没有批准任何维修或费用。'+part+'有货吗？请说"有货"、"没货"或"再见"。',
  declined:no=>'已记录：您拒绝了检查工单'+no+'。谢谢，再见。',
  sayWords:'要记录的话，请说"我接受"或"我拒绝"。',
  byeNothing:'没有记录任何内容。服务台可能会再联系您。再见。',
  sorryOffer:'抱歉，没有记录任何内容。请说"我接受"或"我拒绝"。',
  partRecorded:(p,yes)=>'已记录：'+p+(yes?'有货。':'缺货。客户会被告知明天只是预计，不是承诺。')+'还有其他事吗？没有的话请说再见。',
  thanksBye:'谢谢，再见。',
  sorryPart:'抱歉，我没听清楚。请说"有货"、"没货"或"再见"。',
  counterOk:slot=>'我可以把上门时间改到'+slot+'。这在客户的服务时限之内，我们会通知客户。您接受'+slot+'吗？请说"我接受"或"我拒绝"。',
  counterLatest:(asked,slot)=>asked+'超出了客户24小时的服务时限，我不能答应，已经记录给服务台。我最晚可以同意'+slot+'。您'+slot+'可以吗？',
  cantThen:(slot,alt)=>'明白，'+slot+'您不方便。'+alt+'可以吗？请说可以、说另一个时间，或说"我拒绝"。',
  timeOnly:slot=>'这通电话里我只能更改上门时间。条款不变，费用不会在电话里商定。工单时间是'+slot+'。请说"我接受"或"我拒绝"。',
  counterDesk:slot=>'这超出了客户的服务时限，只有服务台可以决定。工单仍然是'+slot+'。请说"我接受"或"我拒绝"。',
  whichTime:(a,b)=>'抱歉，您哪个时间可以：'+a+'，还是'+b+'？',
  altFixed:slot=>'这次只问'+slot+'；客户已经约了较晚的上门时间。您'+slot+'可以吗？请说"我接受"或"我拒绝"。',
  dispatching:(name,slot)=>'我现在为您联系技术员'+name+'，时间是'+slot+'。请不要挂断，通常大约需要一分钟。',
  techAccepted:(name,slot)=>'好消息：'+name+'已接受'+slot+'的检查。目前还没有批准任何维修或费用。',
  techRetimed:(name,from,slot)=>name+'无法在'+from+'上门，已接受'+slot+'，这在您的服务时限之内。需要我帮您问问其他技术员能否'+from+'上门吗？请回答要或不要。',
  tryingNext:(prev,name,slot)=>prev+'无法接单。我现在联系'+name+'，时间是'+slot+'。',
  altAccepted:(name,slot,prev)=>name+'接受了'+slot+'。这取代了'+prev+'较晚的上门安排，该安排已释放。',
  altFailed:(name,prev,slot)=>name+'无法上门。'+prev+'，'+slot+'，仍然确认。',
  keepSlot:(name,slot)=>'好的。'+name+'，'+slot+'，仍然确认。',
  noTech:'目前还没有技术员接单。没有确认任何内容；服务台会回电给您。',
  altPending:(name,slot)=>'已请'+name+'争取更早上门，'+slot+'。尚未确认。'}};

// The phrase for one key, with terms from engine state already translated by the caller.
export const t=(lang,key,...a)=>{const v=(CATALOG[lang]||CATALOG.en)[key];return typeof v==='function'?v(...a):v};

// What is confirmed, from engine state only (the spoken twin of engine.callbackLines).
export function statusLines(s,lang){const p=profiles[s.profile],T=k=>term(lang,k),l=[];
 if(s.serial)l.push(t(lang,'asset',s.serial,s.coverage&&T(s.coverage.label)));
 l.push(s.offer?.status==='accepted'?t(lang,'visit',staff[s.offer.tech],T(slots[s.offer.slot])):t(lang,'noVisit'));
 if(s.alt)l.push(t(lang,'altPending',staff[s.alt.tech],T(slots[s.alt.slot])));
 if(s.quote)l.push(t(lang,'quote',(s.quote.sen/100).toFixed(2),s.approval?.quoteNo===s.quote.no));
 if(s.part)l.push(t(lang,s.part.available?'partYes':'partNo',T(p.part)));
 l.push(t(lang,s.closed?'verified':s.proof?'proofPending':'notDone'));
 return l}
