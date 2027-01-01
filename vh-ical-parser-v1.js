/* Afgrænset iCal-pilot: tidsbestemte enkeltaftaler og almindelig daglig/ugentlig gentagelse. */
(function(root){
'use strict';
const DAY=86400000, ZONE='Europe/Copenhagen', weekdays=['SU','MO','TU','WE','TH','FR','SA'];
const formatting=new Map();
function fmt(zone){if(!formatting.has(zone))formatting.set(zone,new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}));return formatting.get(zone);}
function wall(ms,zone){const a={};for(const p of fmt(zone).formatToParts(new Date(ms)))if(p.type!=='literal')a[p.type]=Number(p.value);return {y:a.year,m:a.month,d:a.day,h:a.hour,n:a.minute,s:a.second};}
function dayNumber(y,m,d){const t=Date.UTC(y,m-1,d),a=new Date(t);if(y<1900||y>2100||a.getUTCFullYear()!==y||a.getUTCMonth()!==m-1||a.getUTCDate()!==d)throw Error('Ugyldig dato');return t/DAY;}
function ymd(ordinal){const x=new Date(ordinal*DAY);return {y:x.getUTCFullYear(),m:x.getUTCMonth()+1,d:x.getUTCDate()};}
function pad(n){return String(n).padStart(2,'0');}
function iso(v){return v.y+'-'+pad(v.m)+'-'+pad(v.d);}
function wallUTC(v){return Date.UTC(v.y,v.m-1,v.d,v.h||0,v.n||0,v.s||0);}
function epoch(v){
 if(v.zone==='UTC')return wallUTC(v);
 const desired=wallUTC(v);
 let guess=desired;
 for(let i=0;i<5;i++){
  const diff=desired-wallUTC(wall(guess,v.zone));if(diff===0){
   // Første forekomst ved gentaget lokal klokkeslæt ved vintertid.
   for(const shift of [7200000,5400000,3600000,1800000])if(wallUTC(wall(guess-shift,v.zone))===desired)return guess-shift;
   return guess;
  }guess+=diff;
 }
 // Ikke-eksisterende lokal tid (sommertid) må ikke vises som en anden aftale.
 throw Error('Ikke-eksisterende lokal tid');
}
function readDate(value,params={},defaultZone=ZONE){
 const m=/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(value||'');
 if(!m)throw Error('Datoformat ikke understøttet');
 const v={y:+m[1],m:+m[2],d:+m[3],h:+(m[4]||0),n:+(m[5]||0),s:+(m[6]||0),dateOnly:!m[4]||params.VALUE==='DATE',zone:m[7]?'UTC':params.TZID||defaultZone};
 v.day=dayNumber(v.y,v.m,v.d);
 if(v.h>23||v.n>59||v.s>59)throw Error('Ugyldigt klokkeslæt');
 if(!v.dateOnly)fmt(v.zone);
 return v;
}
function dateKey(value){return value.dateOnly?'D:'+value.day:'T:'+epoch(value);}
function lineProp(line){
 let pos=-1,quoted=false;
 for(let i=0;i<line.length;i++){if(line[i]==='"')quoted=!quoted;else if(line[i]===':'&&!quoted){pos=i;break;}}
 if(pos<1)return null;
 const left=line.slice(0,pos),segments=left.match(/(?:[^;"]|"[^"]*")+/g)||[];
 const name=(segments.shift()||'').toUpperCase(),params={};
 for(const seg of segments){const i=seg.indexOf('=');if(i>0)params[seg.slice(0,i).toUpperCase()]=seg.slice(i+1).replace(/^"|"$/g,'');}
 return {name,params,value:line.slice(pos+1)};
}
function readText(t){return String(t??'').replace(/\\([nN,;\\])/g,(_,v)=>v==='n'||v==='N'?'\n':v).slice(0,1200);}
function parseEntries(text){
 if(typeof text!=='string'||text.length>2*1024*1024)throw Error('Kalenderen er for stor til testen.');
 const lines=text.replace(/^\uFEFF/,'').replace(/\r\n|\r/g,'\n').replace(/\n[ \t]/g,'').split('\n');
 if(lines[0].toUpperCase()!=='BEGIN:VCALENDAR')throw Error('Ugyldig kalenderfil.');
 const events=[];let event=null,depth=0,ended=false,calendarZone=ZONE;
 for(const line of lines){
  const upper=line.toUpperCase();
  if(upper==='END:VCALENDAR')ended=true;
  if(upper==='BEGIN:VEVENT'){if(!event){event={};depth=0;}continue;}
  if(event&&upper==='END:VEVENT'&&depth===0){events.push(event);event=null;if(events.length>2000)throw Error('For mange aftaler i testkalenderen.');continue;}
  if(!event){if(upper.startsWith('X-WR-TIMEZONE:'))calendarZone=line.slice(line.indexOf(':')+1);continue;}
  if(upper.startsWith('BEGIN:')){depth++;continue;}
  if(upper.startsWith('END:')){depth=Math.max(0,depth-1);continue;}
  if(depth)continue;
  const p=lineProp(line);if(p)(event[p.name]??=[]).push(p);
 }
 if(!ended||event)throw Error('Kalenderfilen er ufuldstændig.');
 return {events,calendarZone};
}
const first=(e,name)=>e[name]?.[0];
function ruleOf(p){
 const rule={};for(const part of p.value.split(';')){const [key,v,...extra]=part.split('=');if(!key||!v||extra.length||rule[key]!==undefined)throw Error('Gentagelsesregel ikke understøttet');rule[key]=v;}
 for(const key of Object.keys(rule))if(!['FREQ','INTERVAL','BYDAY','COUNT','UNTIL','WKST'].includes(key))throw Error('Denne gentagelsesregel er ikke understøttet i testen');
 if(!['DAILY','WEEKLY'].includes(rule.FREQ))throw Error('Kun daglig og ugentlig gentagelse understøttes i testen');
 const integer=(s,def,max)=>s===undefined?def:/^[1-9]\d*$/.test(s)&&Number(s)<=max?Number(s):NaN;
 const interval=integer(rule.INTERVAL,1,3650),count=integer(rule.COUNT,Infinity,1000000);
 if(!Number.isFinite(interval)||Number.isNaN(count)||(rule.COUNT&&rule.UNTIL))throw Error('Gentagelsesregel ikke understøttet');
 let byday=rule.BYDAY?rule.BYDAY.split(','):null;
 if(byday&&byday.some(x=>!weekdays.includes(x)))throw Error('Ugedagsregel ikke understøttet');
 const wkst=weekdays.indexOf(rule.WKST||'MO');if(wkst<0)throw Error('Ugyldig ugestart');
 return {freq:rule.FREQ,interval,count,byday,wkst,until:rule.UNTIL};
}
function dayWeek(d){return new Date(d*DAY).getUTCDay();}
function weekStart(day,wkst){return day-((dayWeek(day)-wkst+7)%7);}
function replaceDay(v,d){return {...v,...ymd(d),day:d};}
function parseIcal(text,targetDate){
 const dateMatch=/^(\d{4})-(\d{2})-(\d{2})$/.exec(targetDate);
 if(!dateMatch)throw Error('Ugyldig testdato.');
 const target=dayNumber(+dateMatch[1],+dateMatch[2],+dateMatch[3]),{events,calendarZone}=parseEntries(text);
 const warnings=new Set(),entries=[],overrides=new Map(),outputKeys=new Set();
 const warn=reason=>warnings.add(reason);
 const getUID=e=>first(e,'UID')?.value||'';
 for(const e of events){
  const ri=first(e,'RECURRENCE-ID');if(!ri)continue;
  const uid=getUID(e);
  try{
   if(ri.params.RANGE)throw Error('Ændringer af alle efterfølgende gentagelser understøttes ikke');
   if(!uid)throw Error('Ændret gentagelse mangler kalender-ID');
   const start=first(e,'DTSTART'),fallback=start?.params.TZID||calendarZone;
   const key=dateKey(readDate(ri.value,ri.params,fallback));
   if(!overrides.has(uid))overrides.set(uid,new Set());
   overrides.get(uid).add(key);
  }catch(err){warn(err.message);if(uid)overrides.set(uid,null);}
 }
 let iterations=0;
 function add(e,v,uid,key){
  if(v.dateOnly)return;
  const time=epoch(v),w=wall(time,ZONE);if(iso(w)!==targetDate)return;
  const dedup=JSON.stringify([uid||'no-uid',key,time,first(e,'SUMMARY')?.value||'']);
  if(outputKeys.has(dedup))return;
  outputKeys.add(dedup);
  entries.push({start:pad(w.h)+':'+pad(w.n),title:readText(first(e,'SUMMARY')?.value)||'Aftale'});
 }
 for(const e of events){
  if(first(e,'STATUS')?.value.toUpperCase()==='CANCELLED')continue;
  const start=first(e,'DTSTART');if(!start){warn('En aftale mangler starttidspunkt');continue;}
  try{
   const v=readDate(start.value,start.params,calendarZone),uid=getUID(e);
   if(v.dateOnly)continue; // Samme valg som den eksisterende Beskeder-app.
   const ri=first(e,'RECURRENCE-ID');
   if(ri){if(ri.params.RANGE||overrides.get(uid)===null)continue;add(e,v,uid,dateKey(readDate(ri.value,ri.params,v.zone)));continue;}
   if(overrides.get(uid)===null)continue;
   if(e.EXRULE)throw Error('EXRULE er ikke understøttet i testen');
   const excluded=new Set(overrides.get(uid)||[]);
   for(const p of e.EXDATE||[])for(const val of p.value.split(','))excluded.add(dateKey(readDate(val,p.params,v.zone)));
   const include=x=>{const key=dateKey(x);if(!excluded.has(key))add(e,x,uid,key);};
   if((e.RRULE||[]).length>1)throw Error('Flere gentagelsesregler per aftale understøttes ikke');
   if(!first(e,'RRULE'))include(v);
   else{
    const rule=ruleOf(first(e,'RRULE')),until=rule.until?readDate(rule.until,{},v.zone):null;
    const allowed=rule.byday?.map(x=>weekdays.indexOf(x))||(rule.freq==='WEEKLY'?[dayWeek(v.day)]:null);
    if(allowed&&!allowed.includes(dayWeek(v.day)))throw Error('Startdato passer ikke til gentagelsesreglen');
    const end=Math.min(target+2,until?.dateOnly?until.day:Infinity),anchor=weekStart(v.day,rule.wkst);
    let count=0;
    const loopStart=rule.count===Infinity?Math.max(v.day,target-2):v.day;
    for(let d=loopStart;d<=end;d++){
     if(++iterations>40000)throw Error('For mange gentagelser til denne test');
     if(rule.freq==='DAILY'&&(d-v.day)%rule.interval!==0)continue;
     if(rule.freq==='WEEKLY'&&((weekStart(d,rule.wkst)-anchor)/7)%rule.interval!==0)continue;
     if(allowed&&!allowed.includes(dayWeek(d)))continue;
     const x=replaceDay(v,d);let stamp;
     try{stamp=epoch(x);}catch(err){if(err.message==='Ikke-eksisterende lokal tid')continue;throw err;}
     if(until&&!until.dateOnly&&stamp>epoch(until))break;
     if(++count>rule.count)break;
     if(d>=target-2&&!excluded.has('T:'+stamp))add(e,x,uid,'T:'+stamp);
     if(count===rule.count)break;
    }
   }
   for(const p of e.RDATE||[])for(const val of p.value.split(','))include(readDate(val,p.params,v.zone));
  }catch(err){warn(err.message||'En aftale kunne ikke vises');}
 }
 entries.sort((a,b)=>a.start.localeCompare(b.start)||a.title.localeCompare(b.title,'da'));
 return {entries,warnings:[...warnings]};
}
const api={parseIcal,dayToday:()=>iso(wall(Date.now(),ZONE))};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.VHIcalParser=api;
})(typeof globalThis!=='undefined'?globalThis:this);
