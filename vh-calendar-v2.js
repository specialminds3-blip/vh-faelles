/* Vores Hverdag: kalenderforbindelser. Ingen kalenderdata sendes til relæet i klartekst. */
(function(){
'use strict';
const KEY='vh-beskeder-calendar-v1';
const ICAL_KEY='vh-beskeder-ical-v1', SOURCE_KEY='vh-beskeder-source-v1';
const KEYS=[KEY,ICAL_KEY,SOURCE_KEY];
const PREFIX='VH-CAL-1.';
const enc=new TextEncoder(), dec=new TextDecoder('utf-8',{fatal:true});
function to64(bytes){return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function from64(s){if(typeof s!=='string'||!s.length||s.length>12000||!/^[A-Za-z0-9_-]+$/.test(s)||s.length%4===1)throw Error('Ugyldig kode.');return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));}
function validate(url,key){
 url=String(url??'').trim();key=String(key??'').trim();
 let u;
 try{u=new URL(url)}catch(e){throw Error('Indtast et gyldigt Apps Script-link.');}
 if(u.origin!=='https://script.google.com'||u.username||u.password||u.search||u.hash||!/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(u.pathname)||url.length>1024)throw Error('Linket skal være fra script.google.com og slutte på /exec.');
 if(key.length<32||key.length>512||/[\r\n\x00-\x1f]/.test(key))throw Error('ACCESS_KEY skal være mellem 32 og 512 tegn.');
 return {url:u.href,key};
}
function validateIcal(url){
 const s=String(url??'').trim();
 const m=/^https:\/\/calendar\.google\.com\/calendar\/ical\/([A-Za-z0-9._+@%-]{1,512})\/private-([A-Za-z0-9_-]{16,128})\/basic\.ics$/.exec(s);
 if(!m)throw Error('Indsæt den hemmelige iCal-adresse fra Google Kalender (ikke kalender-ID eller offentlig adresse).');
 let id;try{id=decodeURIComponent(m[1]);}catch(e){throw Error('Ugyldig kalenderadresse.');}
 if(!/^[A-Za-z0-9._+-]{1,250}@[A-Za-z0-9.-]{1,100}$/.test(id))throw Error('Ugyldigt kalender-ID i linket.');
 return 'https://calendar.google.com/calendar/ical/'+encodeURIComponent(id)+'/private-'+m[2]+'/basic.ics';
}
function validateConfig(v){
 if(v?.kind==='ical')return {kind:'ical',url:validateIcal(v.url)};
 return validate(v?.url,v?.key);
}
function load(){try{const v=JSON.parse(localStorage.getItem(KEY)||'null');return v?validate(v.url,v.key):null;}catch(e){return null;}}
function loadIcal(){try{const v=localStorage.getItem(ICAL_KEY);return v?{kind:'ical',url:validateIcal(v)}:null;}catch(e){return null;}}
function source(){try{return localStorage.getItem(SOURCE_KEY)==='ical'?'ical':'script';}catch(e){return 'script';}}
function active(){return source()==='ical'?loadIcal():load();}
function same(a,b){return (!a&&!b)||!!a&&!!b&&(a.kind||'script')===(b.kind||'script')&&a.url===b.url&&((a.kind==='ical')||a.key===b.key);}
function changed(){try{localStorage.removeItem('vh-portal-message-seen-v1')}catch(e){}window.dispatchEvent(new Event('vh-calendar-changed'));}
function select(kind){
 if(kind!=='ical'&&kind!=='script')throw Error('Ugyldig kalenderkilde.');
 if(!(kind==='ical'?loadIcal():load()))throw Error('Denne kalenderforbindelse er ikke gemt endnu.');
 const before=source();
 localStorage.setItem(SOURCE_KEY,kind);
 if(before!==kind)changed();
}
function save(v){
 const data=validateConfig(v),old=active(),oldSource=source(),kind=data.kind==='ical'?'ical':'script';
 // Never touch the other stored connection. A source change is explicit.
 if(kind==='ical')localStorage.setItem(ICAL_KEY,data.url);
 else localStorage.setItem(KEY,JSON.stringify(data));
 localStorage.setItem(SOURCE_KEY,kind);
 if(oldSource!==kind||!same(old,data))changed();
 return data;
}
function clearIcal(){
 const wasActive=source()==='ical';
 localStorage.removeItem(ICAL_KEY);
 // Removing an iCal connection does NOT silently choose another calendar.
 if(wasActive)changed();
}
function pack(v){return PREFIX+to64(enc.encode(JSON.stringify(validate(v.url,v.key))));}
function unpack(text){
 const s=String(text??'').trim();
 if(s.length>10000)throw Error('Kalenderkoden er for lang.');
 if(s.startsWith(PREFIX)){
  try{const v=JSON.parse(dec.decode(from64(s.slice(PREFIX.length))));return validate(v.url,v.key);}catch(e){throw Error('Kalenderkoden er ikke gyldig. Kopiér hele koden.');}
 }
 // Også to linjer fra mail/noter: exec-link og ACCESS_KEY (evt. med etiketter).
 const lines=s.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 const urlRe=/https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec(?=$|\s)/;
 const index=lines.findIndex(x=>urlRe.test(x));
 if(index<0)throw Error('Indsæt hele VH-koden eller Apps Script-link og ACCESS_KEY på hver sin linje.');
 const keyLine=lines.find((x,i)=>i!==index&&/^\s*(ACCESS_KEY|adgangsnøgle|nøgle)\s*[:=]/i.test(x))||(lines.length===2?lines[1-index]:null);
 if(!keyLine)throw Error('Adgangsnøglen mangler. Indsæt ACCESS_KEY, ikke Google Kalender-ID.');
 return validate(lines[index].match(urlRe)[0],keyLine.replace(/^\s*(ACCESS_KEY|adgangsnøgle|nøgle)\s*[:=]\s*/i,''));
}
async function request(v,signal,date){
 if(v?.kind==='ical')return requestIcal(v,signal,date);
 v=validate(v.url,v.key);
 const c=new AbortController(),timer=setTimeout(()=>c.abort(),15000);
 const abort=()=>c.abort();
 if(signal){if(signal.aborted)c.abort();else signal.addEventListener('abort',abort,{once:true});}
 try{
  const r=await fetch(v.url,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({key:v.key,...(date?{date}: {})}),credentials:'omit',cache:'no-store',redirect:'follow',signal:c.signal});
  if(!r.ok)throw Error('Kalenderen svarede ikke korrekt.');
  const data=await r.json();
  if(!Array.isArray(data))throw Error(data?.error==='Adgang afvist'?'Adgang afvist. Kontrollér ACCESS_KEY og link.':'Kalenderen kunne ikke indlæses. Kontrollér Apps Script.');
  return data;
 }catch(e){if(e.name==='AbortError')throw Error('Forbindelsen blev afbrudt eller tog for lang tid.');if(e instanceof TypeError)throw Error('Ingen forbindelse til kalenderen. Kontrollér internet og Apps Script-udrulning.');throw e;}
 finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
async function requestIcal(v,signal,date){
 const url=validateIcal(v.url);
 date=date||window.VHIcalParser?.dayToday();
 if(!date||!window.VHIcalParser)throw Error('iCal-modulet mangler. Opdatér portalen.');
 const c=new AbortController(),timer=setTimeout(()=>c.abort(),16000);
 const abort=()=>c.abort();
 if(signal){if(signal.aborted)c.abort();else signal.addEventListener('abort',abort,{once:true});}
 try{
  if(!relayAvailable())throw Error('iCal-forbindelsen kræver voreshverdagapp.dk via HTTPS.');
  const r=await fetch(new URL('/vh-portal/ical-feed.php',location.origin).href,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url}),credentials:'omit',cache:'no-store',redirect:'error',signal:c.signal});
  let data;try{data=await r.json();}catch(e){throw Error('Kalenderserveren svarer ikke. Kontrollér filerne på Simply.');}
  if(!r.ok||!data?.ok||typeof data.ical!=='string'){const e=Error(data?.error||'Kalenderen kunne ikke indlæses.');e.status=r.status;throw e;}
  const parsed=window.VHIcalParser.parseIcal(data.ical,date);
  return Object.assign(parsed.entries,{warnings:parsed.warnings});
 }catch(e){if(e.name==='AbortError')throw Error('Forbindelsen blev afbrudt eller tog for lang tid.');if(e instanceof TypeError)throw Error('Ingen forbindelse til kalenderserveren.');throw e;}
 finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
async function test(v,signal){
 const data=await request(v,signal);
 // Never silently accept a partial calendar for reminders.
 if(data.warnings?.length)throw Error('Nogle aftaler kan ikke læses: '+data.warnings.join('; ')+'. Brug enkeltaftaler eller almindelige daglige/ugentlige gentagelser.');
 return data;
}
async function copy(t){
 try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(t);return true;}}catch(e){}
 const el=document.createElement('textarea');el.value=t;el.style.cssText='position:fixed;left:0;top:0;opacity:0;width:1px;height:1px;';document.body.append(el);el.focus();el.select();let ok=false;try{ok=document.execCommand('copy');}catch(e){}el.remove();return ok;
}
function randomToken(){return to64(crypto.getRandomValues(new Uint8Array(32)));}
function randomCode(){let x;do{x=crypto.getRandomValues(new Uint32Array(1))[0]}while(x>=4294000000);return String(x%1000000).padStart(6,'0');}
function generateAccessKey(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');}
function relayAvailable(){return location.protocol==='https:'&&['voreshverdagapp.dk','www.voreshverdagapp.dk'].includes(location.hostname)&&!!window.crypto?.subtle;}
async function relay(action,data={},signal){
 if(!relayAvailable())throw Error('Overførsel kræver Vores Hverdag på Simply (HTTPS). Brug eventuelt den samlede kalenderkode.');
 const c=new AbortController(), timer=setTimeout(()=>c.abort(),10000);
 const abort=()=>c.abort();if(signal){if(signal.aborted)c.abort();else signal.addEventListener('abort',abort,{once:true});}
 try{
  const r=await fetch('./calendar-transfer.php',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...data}),cache:'no-store',credentials:'omit',redirect:'error',signal:c.signal});
  let v;try{v=await r.json();}catch(e){throw Error('Overførselsserveren svarer ikke. Kontrollér at PHP-filen er lagt på Simply.');}
  if(!r.ok||!v.ok){const e=Error(v.error||'Overførsel mislykkedes.');e.status=r.status;throw e;}return v;
 }catch(e){if(e.name==='AbortError'||e instanceof TypeError)throw Error('Ingen forbindelse til overførselsserveren. Prøv igen.');throw e;}
 finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
async function keyPair(){return crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},false,['deriveKey']);}
async function pub(pair){return to64(await crypto.subtle.exportKey('raw',pair.publicKey));}
async function aes(privateKey,other){const p=await crypto.subtle.importKey('raw',from64(other),{name:'ECDH',namedCurve:'P-256'},false,[]);return crypto.subtle.deriveKey({name:'ECDH',public:p},privateKey,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
function aad(code){return enc.encode('VH-CALENDAR-TRANSFER-1:'+code);}
async function encrypt(v,receiverPublic,code){
 const pair=await keyPair(), k=await aes(pair.privateKey,receiverPublic), iv=crypto.getRandomValues(new Uint8Array(12)), verify=randomCode();
 const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(code)},k,enc.encode(JSON.stringify({version:1,calendar:validateConfig(v),verify})));
 return {payload:{pub:await pub(pair),iv:to64(iv),ciphertext:to64(ct)},verify};
}
async function decrypt(payload,privateKey,code){
 const k=await aes(privateKey,payload.pub);
 const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(payload.iv),additionalData:aad(code)},k,from64(payload.ciphertext));
 const v=JSON.parse(dec.decode(bytes));
 if(v.version!==1||!/^\d{6}$/.test(v.verify))throw Error('Ugyldig kalenderoverførsel.');
 return {calendar:validateConfig(v.calendar),verify:v.verify};
}
window.VHCalendar={KEY,ICAL_KEY,SOURCE_KEY,KEYS,validate,validateIcal,validateConfig,load,loadIcal,source,active,select,save,clearIcal,same,pack,unpack,request,test,copy,generateAccessKey,relayAvailable,relay,keyPair,pub,randomToken,encrypt,decrypt};
})();
