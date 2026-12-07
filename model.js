// Domain rules and the on-device formats used by previous STRNG versions.
export const LIFTS = {
  sq:'Guggolás',bp:'Fekvenyomás',ohp:'Vállból nyomás',dl:'Felhúzás',pc:'Power clean',
  sumo:'Sumo deadlift',row:'Barbell row',pushpress:'Push press',closebench:'Close grip bench press',
  revlunge:'Reverse lunge rúddal',frontsq:'Front squat',pausesq:'Pause back squat',rdl:'Romanian deadlift',
  pausedl:'Pause deadlift',pendlay:'Pendlay row',inclinebp:'Incline bench press',floorpress:'Barbell floor press',
  hipthrust:'Barbell hip thrust',splitsq:'Front rack split squat',goodmorning:'Barbell good morning'
};
export const CORE = ['sq','bp','ohp','dl','pc'];
export const SCHEMES = {w531:'5/3/1',ladder:'10–8–6–4–2',basic:'Kezdő 5×5',manual:'Szabad program'};
export const MEMBER = 'strng_apple_v4', PUBLIC = 'strng_club_local', COACH = 'strng_club_admin_local';
export const HISTORY_LIMIT = 5 * 1024 * 1024;
export const EMPTY = () => ({classes:[],announcements:[],templates:[]});
export const HOME_ID = 'home-lunge-vup-burpee-01';
export const nfmt = n => Number(n).toLocaleString('hu-HU',{maximumFractionDigits:2});
export const number = v => Number(String(v ?? '').trim().replace(',','.'));
export const pad = n => String(n).padStart(2,'0');
export const clock = n => `${Math.floor(n/60)}:${pad(Math.round(n)%60)}`;
export function uid() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2,'0')).join('');
}
export const isDate = s => typeof s==='string' && /^\d{4}-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s+'T12:00Z')) && new Date(s+'T12:00Z').toISOString().slice(0,10)===s;
const localStamp = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Budapest',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export const nowHu = () => localStamp.format(new Date()).replace(' ','T');
export const today = () => nowHu().slice(0,10);
export const utc = d => new Date(d+'T12:00:00Z');
export const addDays = (d,n) => new Date(utc(d).getTime()+n*86400000).toISOString().slice(0,10);
export const weekStart = d => addDays(d,-((utc(d).getUTCDay()+6)%7));
export const fmtDate = (d,options={month:'short',day:'numeric'}) => utc(d).toLocaleDateString('hu-HU',{timeZone:'UTC',...options});
export const fullDate = d => fmtDate(d,{month:'long',day:'numeric',weekday:'long'});
export function parseClock(s) {
  const m=/^(\d{1,5}):([0-5]\d)$/.exec(s||'');
  return m ? Number(m[1])*60+Number(m[2]) : 0;
}
export function duration(min,sec,max=604800) {
  if(!/^\d{1,5}$/.test(String(min||'0'))||!/^\d{1,2}$/.test(String(sec||'0'))) return 0;
  const v=Number(min)*60+Number(sec);
  return Number(sec)<60 && v>0 && v<=max ? v : 0;
}
export function checkedJSON(raw,limit=HISTORY_LIMIT) {
  if(typeof raw!=='string'||raw.length>limit||new Blob([raw]).size>limit) throw Error('A fájl túl nagy.');
  let data;
  try { data=JSON.parse(raw); } catch { throw Error('A fájl tartalma nem olvasható.'); }
  function check(v,depth=0) {
    if(depth>15||typeof v==='string'&&v.length>22000||Array.isArray(v)&&v.length>20000) throw Error('Érvénytelen fájltartalom.');
    if(v && typeof v==='object') for(const [k,x] of Object.entries(v)) {
      if(['__proto__','constructor','prototype'].includes(k)) throw Error('Érvénytelen mező.');
      check(x,depth+1);
    }
  }
  check(data);
  return data;
}
export const validKg = n => Number.isFinite(n)&&n>0&&n<=1000;
export const validReps = n => Number.isInteger(n)&&n>0&&n<=100;
export function validSet(s) {
  return !!s&&validKg(s.kg)&&validReps(s.reps)&&Number.isInteger(s.count??1)&&(s.count??1)>0&&(s.count??1)<=30;
}
export const estimatedMax = (kg,reps) => validKg(kg)&&validReps(reps)&&reps<=10 ? (reps===1?kg:Math.round(kg*(1+reps/30))) : null;
export const baseMember = () => ({logs:[],trash:[],oneRMs:{},tm:{},work:{},runTimes:{t2:'',t5:''},dailyWods:{},lastBackup:0});
export function memberDoc(st) {
  if(!st||typeof st!=='object'||!Array.isArray(st.logs)||st.logs.length>20000) throw Error('Ez nem STRNG-edzésnapló.');
  const ids=new Set();
  const checkLog=l=>{
    if(!l||!isDate(l.date)||typeof l.id!=='string'||!l.id||l.id.length>128) throw Error('Hibás naplóbejegyzés.');
    if(l.liftKey&&!Object.hasOwn(LIFTS,l.liftKey)) throw Error('Ismeretlen gyakorlat a naplóban.');
    for(const f of ['sets','plannedSets']) if(l[f]!=null&&(!Array.isArray(l[f])||l[f].length>30||!l[f].every(validSet))) throw Error('Hibás sorozat az eredmények között.');
    for(const f of ['title','details','note']) if(l[f]!=null&&typeof l[f]!=='string') throw Error('Hibás edzésszöveg.');
    for(const f of ['durationSec','test5kSec','amrapReps','distanceKm','amrapKg']) if(l[f]!=null&&(!Number.isFinite(l[f])||l[f]<0)) throw Error('Hibás eredmény a naplóban.');
  };
  for(const l of st.logs) {checkLog(l);if(ids.has(l.id))throw Error('Ismétlődő bejegyzés a naplóban.');ids.add(l.id);}
  for(const k of ['tm','oneRMs','work']){
    const map=st[k]; if(map===undefined)continue;
    if(!map||typeof map!=='object'||Array.isArray(map)||Object.entries(map).some(([key,v])=>!Object.hasOwn(LIFTS,key)||(v!==null&&!validKg(v)))) throw Error('Hibás súlybeállítás.');
  }
  if(st.trash!==undefined){if(!Array.isArray(st.trash))throw Error('Hibás törlési előzmény.');st.trash.forEach(x=>checkLog(x?.log));}
  if(st.runTimes!==undefined&&(!st.runTimes||typeof st.runTimes!=='object'||Object.entries(st.runTimes).some(([k,v])=>!['t2','t5'].includes(k)||typeof v!=='string'||(v&&!parseClock(v))))) throw Error('Hibás futóidő.');
  if(st.dailyWods!==undefined&&(!st.dailyWods||typeof st.dailyWods!=='object'||Object.entries(st.dailyWods).some(([d,t])=>!isDate(d)||typeof t!=='string')))throw Error('Hibás napi WOD.');
  return {...baseMember(),...st};
}
export function readBackup(raw) {
  const o=checkedJSON(raw);
  if(o?.app!=='strng-training'||!Number.isInteger(o.v)||o.v<1||o.v>8)throw Error('Válaszd ki a STRNG-ből lementett naplófájlt.');
  return memberDoc(o.state);
}
export const backup = s => JSON.stringify({app:'strng-training',v:8,exported:new Date().toISOString(),state:s},null,2);
export const schemaFor = l => l.strengthScheme || (l.part==='strength'?(l.prog==='basic'?'basic':'w531'):'manual');
export function setsOf(l) {
  if(!l||!['strength','lift'].includes(l.part)) return [];
  if(l.sets?.length) return l.sets.filter(validSet);
  const s={kg:l.amrapKg,reps:l.amrapReps,count:1};
  return l.week!==4 && validSet(s) ? [s] : [];
}
export function planRows(c,st,date) {
  const key=c.liftKey,week=Math.min(4,Math.max(1,Number(c.strengthWeek)||1)),scheme=c.strengthScheme||'w531';
  const round=n=>Math.round(n/2.5)*2.5 || null;
  if(scheme==='manual') return [];
  if(scheme==='ladder'){
    const single=st.logs.filter(l=>l.liftKey===key&&l.date<=date).sort(byRecent).flatMap(l=>setsOf(l).filter(s=>s.reps===1).sort((a,b)=>b.kg-a.kg))[0];
    const max=st.oneRMs[key]||single?.kg||(st.tm[key]?st.tm[key]/.9:0);
    return [10,8,6,4,2].map((reps,i)=>({reps,count:1,pct:60+i*5,kg:max?Math.floor(max*(60+i*5)/250)*2.5||null:null}));
  }
  if(scheme==='basic'){
    const w=Math.min(week,3)-1;
    return [{reps:[5,4,3][w],count:[5,5,6][w],kg:st.work[key]?round(st.work[key]*[1,1.05,1.1][w]):null}];
  }
  const perc=[[65,75,85],[70,80,90],[75,85,95],[40,50,60]][week-1];
  const reps=key==='pc'?[3,3,3]:[[5,5,5],[3,3,3],[5,3,1],[5,5,5]][week-1];
  const tm=st.tm[key]|| (st.oneRMs[key]?round(st.oneRMs[key]*.9):0);
  return perc.map((pct,i)=>({pct,reps:reps[i],count:1,amrap:i===2&&week!==4,kg:tm?round(tm*pct/100):null}));
}
export const byRecent=(a,b)=>b.date.localeCompare(a.date)||(b.createdAt||0)-(a.createdAt||0);
export function series(logs,key,scheme,metric,ref) {
  return logs.filter(l=>l.liftKey===key&&['strength','lift'].includes(l.part)&&schemaFor(l)===scheme)
    .sort((a,b)=>-byRecent(a,b)).flatMap(l=>{
      if(scheme==='w531'){
        if(l.week===4||!validKg(l.amrapKg)||!validReps(l.amrapReps))return [];
        const value=metric==='estimate'?estimatedMax(l.amrapKg,l.amrapReps):metric==='reps'?(l.amrapKg===ref?l.amrapReps:null):l.amrapKg;
        return value===null?[]:[{date:l.date,value,kg:l.amrapKg,reps:l.amrapReps}];
      }
      const best=setsOf(l).filter(s=>s.reps===ref).sort((a,b)=>b.kg-a.kg)[0];
      return best?[{date:l.date,value:best.kg,kg:best.kg,reps:best.reps}]:[];
    });
}
export const weekLogs=(logs,date)=>logs.filter(l=>l.date>=weekStart(date)&&l.date<addDays(weekStart(date),7));
export const isCustom=c=>c?.programMode==='custom'||/^START\b/i.test(c?.type||'');
export const edited=x=>x?.draft||x?.published;
export const visible=(x,now=nowHu())=>[x?.published,x?.previous].find(c=>c?.publishAt&&c.publishAt<=now)||null;
export const visibleClasses=doc=>doc.classes.map(x=>visible(x)).filter(Boolean).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
export const classFields=['strengthScheme','title','liftKey','strengthWeek','strength','wod','alternatives'];
export function groupsFor(items) {
  const groups=new Map();
  for(const c of items.filter(x=>x.status!=='cancelled').sort((a,b)=>a.time.localeCompare(b.time))){
    const k=JSON.stringify([isCustom(c)?'custom:'+c.type:'daily',...classFields.map(p=>c[p]||'')]);
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(c);
  }
  return [...groups.values()].sort((a,b)=>Number(isCustom(a[0]))-Number(isCustom(b[0])));
}
export const patternLift=(date,p)=>{
  const i=(utc(date).getUTCDay()+6)%7;
  if(i>4)return '';
  if(p==='C'){const w=Math.round((utc(weekStart(date))-utc('2026-11-02'))/604800000);return ['sq','bp','dl','ohp'][((w+i)%4+4)%4];}
  return (p==='B'?['bp','bp','sq','dl','dl']:['sq','sq','ohp','ohp','dl'])[i];
};
export function parseTimes(text) {
  const vals=String(text).split(/[;\s,]+/).filter(Boolean).map(x=>/^\d{1,2}$/.test(x)?x.padStart(2,'0')+':00':x.length===4?'0'+x:x);
  const times=[...new Set(vals)].sort();
  if(!times.length||times.length>16||times.some(x=>!/^([01]\d|2[0-3]):[0-5]\d$/.test(x)))throw Error('Írd be az időpontokat, például 16:00, 17:00, 18:00.');
  return times;
}
const stampOk=s=>typeof s==='string'&&isDate(s.slice(0,10))&&/^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d$/.test(s);
export function validatePlan(doc) {
  if(!doc||!Array.isArray(doc.classes)||!Array.isArray(doc.announcements)||!Array.isArray(doc.templates)||doc.classes.length>3000||doc.announcements.length>500||doc.templates.length>200) throw Error('Hibás edzéstervfájl.');
  const ids=new Set();
  for(const type of ['classes','announcements'])for(const item of doc[type]){
    if(!item||typeof item.id!=='string'||!/^[\w-]{1,100}$/.test(item.id)||ids.has(item.id))throw Error('Hibás edzői azonosító.');
    ids.add(item.id);
    for(const v of [item.draft,item.published,item.previous].filter(Boolean)){
      if(v.id!==item.id||v.publishAt&&!stampOk(v.publishAt))throw Error('Hibás megjelenési idő vagy azonosító.');
      if(type==='classes'){
        if(!isDate(v.date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(v.time)||v.liftKey&&!Object.hasOwn(LIFTS,v.liftKey)||v.strengthScheme&&!Object.hasOwn(SCHEMES,v.strengthScheme)||v.strengthWeek&&![1,2,3,4].includes(v.strengthWeek))throw Error('Hibás óraidő vagy főgyakorlat.');
      }else if(!stampOk(v.startAt)||!stampOk(v.endAt)||v.endAt<=v.startAt)throw Error('Hibás közleményidő.');
      for(const k of ['wod','strength','title','type','alternatives','bookingUrl','changeNote','body']) if(v[k]!=null&&(typeof v[k]!=='string'||v[k].length>20000))throw Error('Hibás szöveg az edzéstervben.');
    }
  }
  return doc;
}
const publicKeys={
  classes:['id','date','time','type','status','changeNote','bookingUrl','programMode','programUpdatedAt','publishAt','revision',...classFields],
  announcements:['id','title','body','kind','startAt','endAt','classId','publishAt','revision']
};
function project(v,kind){return Object.fromEntries(publicKeys[kind].filter(k=>v[k]!==undefined).map(k=>[k,v[k]]));}
export const ready=(d,kind)=>!!d&&(kind==='announcements'||d.status==='cancelled'||!!d.wod?.trim());
export function publicDoc(doc,includeDrafts=false) {
  const out=EMPTY();
  for(const kind of ['classes','announcements'])for(const x of doc[kind]){
    const apply=includeDrafts&&ready(x.draft,kind);
    const current=apply?x.draft:x.published;
    if(!current)continue;
    const prev=apply?visible(x):x.previous;
    out[kind].push({id:x.id,published:project(current,kind),...(prev?{previous:project(prev,kind)}:{})});
  }
  return out;
}
export function signature(doc){
  return JSON.stringify(['classes','announcements'].map(k=>publicDoc(doc)[k].sort((a,b)=>a.id.localeCompare(b.id))));
}
export function publicFile(raw){
  const o=checkedJSON(raw,2*1024*1024);
  if(o.app!=='strng-public-plan'||o.version!==1||!Number.isFinite(Date.parse(o.publishedAt)))throw Error('Nem támogatott órarendfájl.');
  return {doc:publicDoc(validatePlan(o.doc)),publishedAt:Date.parse(o.publishedAt)};
}
export function draftItem(doc,kind,attrs) {
  let x=doc[kind].find(i=>i.id===attrs.id);
  if(!x){x={id:attrs.id};doc[kind].push(x);}
  x.draft={...attrs,publishAt:attrs.publishAt||nowHu(),revision:(Number(x.published?.revision)||0)+1};
  return x;
}
export function setDay(doc,{date,times,program,type,customId,now=nowHu(),defaultType='CROSS'}) {
  const same=doc.classes.filter(x=>edited(x)?.date===date);
  const stamp=new Date().toISOString();
  const set=(old,time,id,custom)=>draftItem(doc,'classes',{...old,...program,id,date,time,
    type:custom?type:old?.type||defaultType,programMode:custom?'custom':'daily',status:old?.status||'scheduled',
    publishAt:now,programUpdatedAt:stamp});
  if(customId!==undefined){
    const found=customId?same.find(x=>x.id===customId):same.find(x=>edited(x).time===times[0]);
    if(customId&&!found)throw Error('Ezt az órát időközben módosították.');
    if(same.some(x=>x!==found&&edited(x).time===times[0]&&edited(x).type?.toLowerCase()===type.toLowerCase()))throw Error('Már van ilyen csoport ebben az időpontban.');
    set(edited(found),times[0],found?.id||uid(),true);return;
  }
  const peers=same.filter(x=>!isCustom(edited(x)));
  for(const x of peers){const old=edited(x);set(old,old.time,x.id,false);}
  for(const time of times) if(!same.some(x=>edited(x).time===time))set(null,time,uid(),false);
  if(!peers.length&&times.every(time=>same.some(x=>edited(x).time===time)))throw Error('Ezek az időpontok egyedi csoporthoz tartoznak. Válassz szabad időpontot.');
}
