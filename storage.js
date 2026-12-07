import { MEMBER, PUBLIC, COACH, EMPTY, HISTORY_LIMIT, checkedJSON, memberDoc, baseMember, publicDoc, publicFile, validatePlan, signature, ready, backup, parseClock } from './model.js';
const LEGACY='strng_apple_v3';
const FIRST_JOURNAL='strng_training_system_v2';
const appPath = new URL('.', location.href).pathname;
const GH_PREF = 'strng_github_destination:' + appPath;
const feedCache = PUBLIC + ':' + appPath;
const legacyCache = MEMBER + '_coach_wods:' + appPath;
const clone=x=>JSON.parse(JSON.stringify(x));
const tryGet=key=>{try{return localStorage.getItem(key);}catch{return null;}};
const parse=(s,otherwise)=>s?checkedJSON(s):otherwise;
export let member=baseMember(), remote=EMPTY(), coach=EMPTY(), legacyWods={};
export let memberIssue='',feedState='loading', remoteTime=0, coachIssue='', ghSent=false;
let memberSeen=tryGet(MEMBER),coachSeen=null,localMeta={},remoteKnown=false;
const previousJournal = () => tryGet(LEGACY) || tryGet(FIRST_JOURNAL);
function initialMember() {
  const recent = memberSeen || tryGet(LEGACY);
  if (recent) return memberDoc(checkedJSON(recent));
  const raw = tryGet(FIRST_JOURNAL);
  if (!raw) return baseMember();
  const old = checkedJSON(raw);
  const two = old.runTimes?.['2k'];
  const five = old.runTimes?.['5k'];
  return memberDoc({...old, runTimes:{t2:parseClock(two) ? two : '', t5:parseClock(five) ? five : ''}});
}
try{member=initialMember();}
catch{memberIssue='A meglévő napló nem olvasható. A Beállításokban letöltheted az eredeti adatot vagy visszaállíthatsz egy mentést.';}
try{const o=parse(tryGet(feedCache) ?? tryGet(PUBLIC),{});if(o.doc){remote=publicDoc(validatePlan(o.doc));remoteTime=Number(o.publishedAt)||0;remoteKnown=!!remoteTime;}}catch{}
function oldWods(obj){
  if(obj?.version!==1||!obj.wods||typeof obj.wods!=='object'||Array.isArray(obj.wods)||Object.keys(obj.wods).length>1500)throw Error();
  const entries=Object.entries(obj.wods);
  if(entries.some(([k,v])=>!/^\d{4}-\d\d-\d\d$/.test(k)||typeof v!=='string'||v.length>20000))throw Error();
  return Object.fromEntries(entries);
}
try{legacyWods=oldWods(parse(tryGet(legacyCache) ?? tryGet(MEMBER+'_coach_wods'),null));}catch{}
function sizeGuard(text,limit=HISTORY_LIMIT){if(new Blob([text]).size>limit)throw Error('Betelt a helyi napló. Készíts fájlmentést a Beállításokban.');}
function write(key,text){
  try{localStorage.setItem(key,text);}
  catch{throw Error('A telefon nem tudta elmenteni az adatokat. Ellenőrizd a tárhelyet és a böngésző adattárolási beállítását.');}
}
export const memberVersion=()=>memberSeen;
export function commitMember(change,{recover=false,expected=memberSeen}={}){
  if(memberIssue&&!recover)throw Error(memberIssue);
  const current=tryGet(MEMBER);
  if(current!==memberSeen||expected!==memberSeen)throw Error('Közben megváltozott a napló egy másik ablakban. Nyisd meg újra a bejegyzést.');
  const next=memberDoc(change(clone(member))),text=JSON.stringify(next);
  sizeGuard(text);
  if(recover)write(MEMBER+'_recovery',memberIssue?(current||previousJournal()||''):backup(member));
  write(MEMBER,text);memberSeen=text;member=next;memberIssue='';
}
export const recovery=()=>tryGet(MEMBER+'_recovery');
export const rawMember=()=>memberSeen||previousJournal()||'';
export function reloadMember(){
  const raw=tryGet(MEMBER);if(raw===memberSeen)return;
  try{member=raw?memberDoc(checkedJSON(raw)):baseMember();memberSeen=raw;memberIssue='';}
  catch{memberIssue='Hiba történt a telefonon tárolt adatok olvasásakor.';}
}
export const coachVersion=()=>coachSeen;
export const projected=()=>publicDoc(coach,true);
export const draftCount=()=>['classes','announcements'].reduce((n,k)=>n+coach[k].filter(x=>x.draft).length,0);
export const incompleteCount=()=>coach.classes.filter(x=>x.draft&&!ready(x.draft,'classes')).length;
export function openCoach(){
  coachSeen=tryGet(COACH);coachIssue='';
  try{localMeta=parse(coachSeen,{});coach=localMeta.doc?validatePlan(localMeta.doc):clone(remote);
    if(!localMeta.doc)localMeta={doc:coach,rev:0,base:remoteKnown?clone(remote):null};
    ghSent=!!localMeta.sent;
    if(localMeta.base)validatePlan(localMeta.base);
  }catch{coachIssue='Az edzői mentés nem olvasható. Töltsd le a másolatát az edzői eszközöknél.';localMeta={};coach=clone(remote);}
}
function persistCoach(doc,meta,expected=coachSeen) {
  if(tryGet(COACH)!==coachSeen||expected!==coachSeen)throw Error('Másik ablakban módosult az edzői terv. Nyisd meg újra az edzői felületet.');
  validatePlan(doc);
  const obj={...meta,doc,rev:(localMeta.rev||0)+1,updatedAt:Date.now()},text=JSON.stringify(obj);
  sizeGuard(text,12*1024*1024);write(COACH,text);localMeta=obj;coach=doc;coachSeen=text;ghSent=!!obj.sent;
}
export function editCoach(fn,expected=coachSeen){
  if(coachIssue)throw Error(coachIssue);
  const d=clone(coach);fn(d);persistCoach(d,{...localMeta,sent:false},expected);
}
export const coachBackup=()=>coachIssue?tryGet(COACH):JSON.stringify({app:'strng-coach-backup',v:1,doc:coach,base:localMeta.base||null},null,2);
export function restoreCoach(raw){
  const b=checkedJSON(raw,12*1024*1024);
  const doc=validatePlan(b.doc),base=b.base?publicDoc(validatePlan(b.base)):null;
  if(!['strng-coach-backup','strng-public-plan','strng-club'].includes(b.app)&&!('rev' in b))throw Error('Edzői mentést vagy órarendfájlt válassz.');
  if(coachSeen)write(COACH+'_recovery',coachSeen);
  persistCoach(doc,{base,sent:false});coachIssue='';
}
function adoptRemote(rc,src){
  const result=clone(src);
  for(const k of ['classes','announcements']){
    const publicIndex=new Map(rc[k].map(x=>[x.id,x]));
    result[k]=result[k].flatMap(x=>{
      const online=publicIndex.get(x.id);publicIndex.delete(x.id);
      const keep=x.draft&&!ready(x.draft,k)?{draft:x.draft}:{};
      return online?[{...online,...keep}] : keep.draft?[{id:x.id,...keep}]:[];
    });
    result[k].push(...publicIndex.values());
  }
  return result;
}
export function reconcile(){ // Only acknowledge an exact, actually served public file.
  if(coachIssue||!remoteKnown||!coachSeen)return;
  if(signature(projected())===signature(remote)){
    if(draftCount()>incompleteCount()||ghSent||!localMeta.base||signature(localMeta.base)!==signature(remote))
      persistCoach(adoptRemote(remote,coach),{...localMeta,base:clone(remote),sent:false});
  }else if(!ghSent&&!draftCount()&&localMeta.base&&signature(publicDoc(coach))===signature(localMeta.base)&&signature(remote)!==signature(localMeta.base)){
    persistCoach(adoptRemote(remote,coach),{...localMeta,base:clone(remote),sent:false});
  }
}
export const onlineMatch=()=>remoteKnown&&signature(projected())===signature(remote);
let reading=null;
async function fetchText(url,max,options={}){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
  try{
    const response=await fetch(url,{cache:'no-store',credentials:'omit',...options,signal:controller.signal});
    if(!response.ok){const error=Error('A kiszolgáló válasza: '+response.status);error.status=response.status;throw error;}
    const text=await response.text();sizeGuard(text,max);return text;
  }finally{clearTimeout(timer);}
}
export async function refreshFeed(){
  if(location.protocol==='file:'){feedState=remoteTime?'offline':'missing';return;}
  if(reading)return reading;
  reading=(async()=>{
    try{
      const r=publicFile(await fetchText('./strng-plan.json',2*1024*1024));
      if(r.publishedAt>=remoteTime||!remoteKnown){
        remote=r.doc;remoteTime=r.publishedAt;remoteKnown=true;
        try{write(feedCache,JSON.stringify({doc:remote,publishedAt:remoteTime}));}catch{}
      }
      feedState='fresh';
    }catch(e){
      if(e.status===404){
        remote=EMPTY();remoteTime=0;remoteKnown=false;feedState='missing';
        try{write(feedCache,'{}');}catch{}
      }else feedState='offline';
    }
    finally{reading=null;}
  })();return reading;
}
export async function refreshLegacy(){
  if(location.protocol==='file:')return;
  try{const txt=await fetchText('./coach-wods.json',1024*1024);
    legacyWods=oldWods(checkedJSON(txt,1024*1024));try{write(legacyCache,txt);}catch{}
  }catch(e){
    if(e.status===404){
      legacyWods={};
      try{write(legacyCache,'{"version":1,"wods":{}}');}catch{}
    }
  }
}
export const planText=(doc=projected())=>JSON.stringify({app:'strng-public-plan',version:1,publishedAt:new Date().toISOString(),doc},null,2);
export function repoDefaults(){
  const user=location.hostname.match(/^([a-z0-9-]+)\.github\.io$/i)?.[1]||'';
  const first=location.pathname.split('/').filter(Boolean)[0]||'';
  const repo=first&&!first.endsWith('.html')?first:user?user+'.github.io':'';
  try{return parse(tryGet(GH_PREF),{owner:user,repo,branch:'main',folder:''});}catch{return {owner:user,repo,branch:'main',folder:''};}
}
let token='',destination=null,publishing=false;
export const connected=()=>!!token;
export const busy=()=>publishing;
export function disconnect(){token='';destination=null;}
export function connect(input,secret){
  const {owner,repo,branch,folder}=input;
  if(!/^[A-Za-z0-9-]+$/.test(owner)||! /^[\w.-]+$/.test(repo)||repo==='.'||repo==='..'||!branch||branch.length>200||!/^[\w./-]+$/.test(branch)||folder&&(!/^[\w./-]+$/.test(folder)||folder.split('/').some(s=>!s||s==='.'||s==='..')))throw Error('Ellenőrizd a GitHub-tulajdonost, a tároló nevét, az ágat és a mappát.');
  if(!secret||secret.length<16)throw Error('Add meg a tárolóhoz létrehozott GitHub-kulcsot.');
  write(GH_PREF,JSON.stringify(input));destination={...input};token=secret;
}
function merged(base,local,online){
  const out=EMPTY();
  for(const k of ['classes','announcements']){
    const a=new Map((base?.[k]||[]).map(x=>[x.id,x])), b=new Map(local[k].map(x=>[x.id,x])), c=new Map(online[k].map(x=>[x.id,x]));
    for(const id of new Set([...a.keys(),...b.keys(),...c.keys()])){
      const old=a.get(id),mine=b.get(id),theirs=c.get(id);
      const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
      if(!same(mine,old)&&!same(theirs,old)&&!same(mine,theirs))throw Error('Ugyanaz az óra vagy közlemény a GitHubon is megváltozott. Ments edzői másolatot, majd töltsd be a friss online tervet az Eszközök alatt.');
      const pick=same(mine,old)?theirs:mine;if(pick)out[k].push(pick);
    }
  }
  return out;
}
const toBase64=str=>{const data=new TextEncoder().encode(str);let bin='';for(let i=0;i<data.length;i+=16384)bin+=String.fromCharCode(...data.subarray(i,i+16384));return btoa(bin);};
const fromBase64=str=>new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(str.replace(/\s/g,'')),x=>x.charCodeAt(0)));
export function loadOnlineInstead(){
  if(!remoteKnown||feedState!=='fresh')throw Error('Először frissítsd az online órarendet.');
  if(coachSeen)write(COACH+'_recovery',coachSeen);
  persistCoach(clone(remote),{base:clone(remote),sent:false});coachIssue='';
}
export async function publishGitHub(){
  if(publishing)throw Error('A közzététel folyamatban van.');
  if(!token||!destination)throw Error('Ehhez a közzétételhez először csatlakoztasd a GitHub-tárolót.');
  if(coachIssue)throw Error(coachIssue);
  publishing=true;
  const before=coachVersion(),{owner,repo,branch,folder}=destination;
  const url='https://api.github.com/repos/'+encodeURIComponent(owner)+'/'+encodeURIComponent(repo)+'/contents/'+(folder?folder.split('/').map(encodeURIComponent).join('/')+'/':'')+'strng-plan.json';
  const headers={Authorization:'Bearer '+token,Accept:'application/vnd.github+json'};
  try{
    let online=EMPTY(),sha=null;
    try{
      const f=JSON.parse(await fetchText(url+'?ref='+encodeURIComponent(branch),4*1024*1024,{headers,redirect:'error'}));
      sha=f.sha;
      let source;
      if(f.encoding==='base64'&&f.content)source=fromBase64(f.content);
      else source=await fetchText(url+'?ref='+encodeURIComponent(branch),2*1024*1024,{headers:{...headers,Accept:'application/vnd.github.raw+json'},redirect:'error'});
      online=publicFile(source).doc;
    }catch(e){if(e.status!==404)throw e;}
    if(!connected()||before!==tryGet(COACH))throw Error('A szerkesztés közben megváltozott. Nyisd meg újra a közzétételt.');
    const base=localMeta.base?publicDoc(localMeta.base):null;
    const mine=projected(),out=merged(base,mine,online);
    if(signature(out)!==signature(online)||!sha){
      const json=planText(out);sizeGuard(json,2*1024*1024);
      const payload={message:'STRNG – órarend frissítése',content:toBase64(json),branch,...(sha?{sha}:{})};
      await fetchText(url,5*1024*1024,{method:'PUT',headers:{...headers,'Content-Type':'application/json'},redirect:'error',body:JSON.stringify(payload)});
    }
    persistCoach(adoptRemote(out,coach),{...localMeta,base:clone(out),sent:true},before);
  }catch(e){
    if(e.status===401||e.status===403)throw Error('A GitHub elutasította a hozzáférést. Ellenőrizd a kulcs lejáratát és a tároló Contents írási jogát.');
    if(e.status===409||e.status===422)throw Error('A fájl vagy az ág közben megváltozott, vagy az ág védett. Frissítsd a tervet, majd ellenőrizd a célágat.');
    if(e.status===404)throw Error('Ez a tároló vagy ág ezzel a kulccsal nem érhető el.');
    throw e;
  }finally{publishing=false;}
}
