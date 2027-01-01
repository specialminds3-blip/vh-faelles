/* Vores Hverdag: kalenderforbindelser. Ingen kalenderdata sendes til relæet i klartekst. */
(function(){
'use strict';
const KEY='vh-beskeder-calendar-v1';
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
function load(){try{const v=JSON.parse(localStorage.getItem(KEY)||'null');return v?validate(v.url,v.key):null;}catch(e){return null;}}
function same(a,b){return (!a&&!b)||!!a&&!!b&&a.url===b.url&&a.key===b.key;}
function save(v){
 const data=validate(v.url,v.key),old=load();
 if(!same(old,data)){
   localStorage.setItem(KEY,JSON.stringify(data));
   try{localStorage.removeItem('vh-portal-message-seen-v1')}catch(e){}
   window.dispatchEvent(new Event('vh-calendar-changed'));
 }
 return data;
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
async function request(v,signal){
 v=validate(v.url,v.key);
 const c=new AbortController(),timer=setTimeout(()=>c.abort(),15000);
 const abort=()=>c.abort();
 if(signal){if(signal.aborted)c.abort();else signal.addEventListener('abort',abort,{once:true});}
 try{
  const r=await fetch(v.url,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({key:v.key}),credentials:'omit',cache:'no-store',redirect:'follow',signal:c.signal});
  if(!r.ok)throw Error('Kalenderen svarede ikke korrekt.');
  const data=await r.json();
  if(!Array.isArray(data))throw Error(data?.error==='Adgang afvist'?'Adgang afvist. Kontrollér ACCESS_KEY og link.':'Kalenderen kunne ikke indlæses. Kontrollér Apps Script.');
  return data;
 }catch(e){if(e.name==='AbortError')throw Error('Forbindelsen blev afbrudt eller tog for lang tid.');if(e instanceof TypeError)throw Error('Ingen forbindelse til kalenderen. Kontrollér internet og Apps Script-udrulning.');throw e;}
 finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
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
 const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(code)},k,enc.encode(JSON.stringify({version:1,calendar:validate(v.url,v.key),verify})));
 return {payload:{pub:await pub(pair),iv:to64(iv),ciphertext:to64(ct)},verify};
}
async function decrypt(payload,privateKey,code){
 const k=await aes(privateKey,payload.pub);
 const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(payload.iv),additionalData:aad(code)},k,from64(payload.ciphertext));
 const v=JSON.parse(dec.decode(bytes));
 if(v.version!==1||!/^\d{6}$/.test(v.verify))throw Error('Ugyldig kalenderoverførsel.');
 return {calendar:validate(v.calendar.url,v.calendar.key),verify:v.verify};
}
window.VHCalendar={KEY,validate,load,save,same,pack,unpack,request,copy,generateAccessKey,relayAvailable,relay,keyPair,pub,randomToken,encrypt,decrypt};
})();
