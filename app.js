import * as M from './model.js';
import * as S from './storage.js';
import {$,btn,heading,iconBtn,icon,action,initUI,esc,editing,safeURL} from './ui.js';
import {existingStrength,noteOf,strengthEditor,noteEditor,measuredText,plannedHTML,initLogging} from './logging.js';
import {initCoach,coachScreen,isCoach} from './coach.js';
import {initPages,runPage,homePage,resultsPage,settingsPage} from './pages.js';
let page='training',date=M.today(),selected='',preview=false,lastDay=date;
const nav=[['training','Edzés','calendar'],['results','Eredményeim','chart'],['running','Futás','run'],['home','Otthon','house']];
const doc=()=>preview&&isCoach()?S.projected():S.remote;
const groups=d=>M.groupsFor(M.visibleClasses(doc()).filter(c=>c.date===d));
const group=()=>groups(date).find(g=>g.some(c=>c.id===selected))||groups(date)[0]||[];
function training(){
 const g=group(),c=g[0],all=M.visibleClasses(doc()),now=M.nowHu(),start=M.weekStart(date),cancelled=all.filter(c=>c.date===date&&c.status==='cancelled');
 const days=Array.from({length:7},(_,i)=>{const d=M.addDays(start,i),has=all.some(c=>c.date===d);return `<button class="day ${d===date?'selected':''} ${d===M.today()?'today':''}" data-act="date" data-val="${d}" aria-label="${M.fullDate(d)}${has?' · edzés':''}" aria-pressed="${d===date}"><small>${['H','K','Sze','Cs','P','Szo','V'][i]}</small><b>${Number(d.slice(-2))}</b><span class="dot">${d===M.today()?'Ma':has?'●':''}</span></button>`;}).join('');
 let html=heading('Edzés',M.fullDate(date))+`<section class="card week"><div class="row"><b>Heti órarend</b><div class="arrows">${iconBtn('Előző hét','date',M.addDays(date,-7),'left')}${btn('Ma','date',M.today(),'quiet')}${iconBtn('Következő hét','date',M.addDays(date,7),'right')}</div></div><div class="days">${days}</div></section>`;
 for(const n of doc().announcements.map(x=>M.visible(x)).filter(n=>n&&n.startAt<=now&&n.endAt>now))html+=`<aside class="notice ${n.kind==='cancel'?'cancel':''}"><b>${esc(n.title)}</b><p>${esc(n.body)}</p></aside>`;
 for(const x of cancelled)html+=`<aside class="notice cancel"><b>A ${esc(x.time)}-os ${esc(x.type)} elmarad.</b><p>${esc(x.changeNote)}</p></aside>`;
 const gs=groups(date);if(gs.length>1)html+=`<div class="chips">${gs.map(a=>`<button data-act="group" data-val="${esc(a[0].id)}" aria-pressed="${g[0]?.id===a[0].id}">${esc(a[0].type)} · ${esc(a[0].time)}</button>`).join('')}</div>`;
 if(c)html+=`<div class="slots"><b>${esc(c.type)}</b>${g.map(x=>safeURL(x.bookingUrl)?`<a href="${esc(safeURL(x.bookingUrl))}" target="_blank" rel="noopener noreferrer">${esc(x.time)} · foglalás</a>`:`<span>${esc(x.time)}</span>`).join('')}</div>`;
 for(const x of g.filter(x=>x.changeNote))html+=`<p class="notice">${esc(x.time+' · '+x.changeNote)}</p>`;
 const wod=c?c.wod:S.legacyWods[date]||S.member.dailyWods[date],old=c&&existingStrength(date,g,c),note=noteOf(date,g),can=date<=M.today()&&!preview;
 if(c||wod){
 html+='<div class="columns">';
 if(c?.liftKey){const rows=M.planRows(c,S.member,date);html+=`<section class="dark"><div class="row"><p class="eyebrow">Főgyakorlat</p><span class="tag">${esc(M.SCHEMES[c.strengthScheme||'w531'])}</span></div><h2>${esc(M.LIFTS[c.liftKey])}</h2>${plannedHTML(c,rows)}${c.strength?`<p class="pre">${esc(c.strength)}</p>`:''}${old?`<div class="saved"><b>Mentve · ${esc(measuredText(old))}</b>${can?btn('Módosítás','strength','','quiet'):''}</div>`:can?btn('Eredmény rögzítése','strength','','action primary','plus'):''}${rows.length&&!rows.some(x=>x.kg)&&!preview?btn('Saját súly megadása','weights',c.liftKey,'linkbtn'):''}</section>`;}
 html+=`<section class="card"><p class="eyebrow">Napi edzés</p><h2>${esc(c?.title||'WOD')}</h2><div class="wod-board">${esc(wod||'A WOD még nem jelent meg.')}</div>${c?.alternatives?`<details><summary>Skálázási lehetőségek</summary><p class="pre">${esc(c.alternatives)}</p></details>`:''}${note?`<p class="saved">Saját megjegyzés · ${esc(note.note||note.details)}</p>`:''}${can&&wod?btn(note?'Megjegyzés módosítása':'Másképp végeztem','note','','linkbtn'):''}</section></div>`;
 }else{const next=all.find(x=>x.date>date&&x.status!=='cancelled');html+=`<section class="card"><h2>${cancelled.length?'Nincs több óra ezen a napon':'Erre a napra még nincs kiírt edzés'}</h2><p class="muted">A közzétett órákat pont jelöli a heti naptárban.</p>${next?btn('Következő edzés · '+M.fmtDate(next.date),'date',next.date,'action primary'):''}</section>`;}
 if(S.feedState==='offline')html+=`<p class="hint">Az órarendet most nem sikerült frissíteni.${S.remoteTime?' A legutóbb letöltött terv látható.':''} ${btn('Újrapróbálás','refresh','','quiet')}</p>`;
 return html;
}
function render(){
 const views={training,results:resultsPage,running:runPage,home:homePage,settings:settingsPage,coach:coachScreen};
 $('#content').innerHTML=`<p id="page-error" class="error" role="alert" tabindex="-1" ${S.memberIssue?'':'hidden'}>${esc(S.memberIssue)}</p>`+(preview?`<div class="notice row">Edzői előnézet ${btn('Vissza a szerkesztéshez','coach-back')}</div>`:'')+views[page]();
 $('#nav').innerHTML=nav.map(([id,title,i])=>`<button data-act="nav" data-val="${id}" ${page===id?'aria-current="page"':''}>${icon(i)}${title}</button>`).join('');
}
function go(p){if(p==='coach'&&!isCoach())return;page=p;render();window.scrollTo(0,0);$('#content').focus({preventScroll:true});}
async function refresh(){const before=JSON.stringify([S.remote,S.feedState,S.ghSent]);await S.refreshFeed();if(isCoach()&&!editing())S.reconcile();if(!editing()&&before!==JSON.stringify([S.remote,S.feedState,S.ghSent]))render();}
const context={render,go,date:()=>date,preview:b=>{preview=b;},refresh,groupFor:l=>groups(l.date).find(g=>g.some(c=>c.id===l.classId))||[]};
initUI();initLogging(context);initCoach(context);initPages(context);
action('nav',p=>{preview=false;go(p);});action('date',d=>{if(M.isDate(d)){date=d;selected='';render();}});action('group',id=>{selected=id;render();});
action('strength',()=>{const g=group();if(g.length&&!preview)strengthEditor(g[0],date,g,existingStrength(date,g,g[0]));});
action('note',()=>{const g=group();if(!preview)noteEditor(date,g,noteOf(date,g));});action('refresh',refresh);
render();refresh();S.refreshLegacy().then(()=>{if(page==='training'&&!editing())render();});
function resume(){if(document.hidden||editing())return;const d=M.today();if(lastDay!==d){date=d;selected='';lastDay=d;render();}refresh();}
document.addEventListener('visibilitychange',resume);window.addEventListener('online',resume);setInterval(resume,60000);
window.addEventListener('storage',e=>{if(e.key===M.MEMBER){S.reloadMember();if(!editing())render();}});
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
