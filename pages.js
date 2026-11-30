import * as M from './model.js';
import * as S from './storage.js';
import {workouts,runWeeks} from './training-data.js';
import {$,esc,icon,btn,iconBtn,heading,rowLink,sections,select,opt,input,action,modal,close,notify,confirmAction,download} from './ui.js';
import {sessions,measuredText,homeTitle} from './logging.js';

let ctx,historyFilter='all',limit=12,chartLift='',chartScheme='',metric='weight',ref=null,runWeek=0;
const types={strength:'Főgyakorlat',run:'Futás',group:'WOD',home:'Otthon',other:'Egyéb'};
const kind=l=>['lift','strength'].includes(l.part)?'strength':l.part==='metcon'?'home':['run','group'].includes(l.part)?l.part:'other';
const entry=l=>`<div class="entry"><div><small>${esc(M.fmtDate(l.date))} · ${esc(types[kind(l)])}</small>
  <strong>${esc(l.liftKey?M.LIFTS[l.liftKey]:l.title||l.type||'Edzés')}</strong><span>${esc(measuredText(l))}</span></div>${iconBtn('Bejegyzés megnyitása: '+(l.title||l.type||'Edzés'),'entry',l.id,'right')}</div>`;
const list=logs=>`<div class="history">${logs.map(entry).join('')}</div>`;
function chart(points,unit){
  const min=Math.min(...points.map(p=>p.value)),max=Math.max(...points.map(p=>p.value));
  const first=+M.utc(points[0].date),last=+M.utc(points.at(-1).date);
  const xy=points.map((p,i)=>[first===last?(points.length===1?160:18+i*284/(points.length-1)):18+(+M.utc(p.date)-first)*284/(last-first),min===max?52:82-(p.value-min)*62/(max-min)]);
  const title=`${M.fmtDate(points[0].date)} – ${M.fmtDate(points.at(-1).date)}, ${M.nfmt(min)}–${M.nfmt(max)} ${unit}`;
  return `<figure><svg class="chart" viewBox="0 0 320 102" role="img" aria-label="${esc(title)}"><path class="axis" d="M18 82h284M18 51h284M18 20h284"/><polyline class="plot" points="${xy.map(p=>p.join(',')).join(' ')}"/>
  ${xy.filter((_,i)=>points.length<=32||i===0||i===points.length-1).map(([x,y])=>`<circle cx="${x}" cy="${y}" r="3.6"/>`).join('')}</svg>
  <figcaption class="axislabels"><span>${esc(M.fmtDate(points[0].date))}</span><span>${esc(M.fmtDate(points.at(-1).date))}</span></figcaption></figure>`;
}
function progress(logs){
  const measured=logs.filter(l=>M.LIFTS[l.liftKey]&&M.setsOf(l).length&&
    (M.schemaFor(l)!=='w531'||l.week!==4&&M.validKg(l.amrapKg)&&M.validReps(l.amrapReps)));
  if(!measured.length)return '';
  const keys=[...new Set(measured.map(l=>l.liftKey))];
  if(!keys.includes(chartLift))chartLift=keys[0];
  const relevant=measured.filter(l=>l.liftKey===chartLift),schemes=[...new Set(relevant.map(M.schemaFor))];
  if(!schemes.includes(chartScheme))chartScheme=schemes[0];
  const logsOf=relevant.filter(l=>M.schemaFor(l)===chartScheme),is531=chartScheme==='w531';
  if(!is531)metric='weight';
  const refs=is531?[...new Set(logsOf.map(l=>l.amrapKg))]:[...new Set(logsOf.flatMap(l=>M.setsOf(l).map(s=>s.reps)))].sort((a,b)=>a-b);
  if(!refs.includes(ref))ref=is531?refs[0]:chartScheme==='ladder'&&refs.includes(2)?2:M.setsOf(logsOf[0]).at(-1).reps;
  const points=M.series(logs,chartLift,chartScheme,metric,ref),last=points.at(-1),prior=points.at(-2);
  const unit=metric==='reps'?'ism.':'kg';
  const fields=`<div class="${schemes.length>1?'twocol':''}">${select('graph-lift','Gyakorlat',keys.map(k=>opt(k,M.LIFTS[k],chartLift)).join(''))}
    ${schemes.length>1?select('graph-scheme','Program',schemes.map(k=>opt(k,M.SCHEMES[k],chartScheme)).join('')):''}</div>
    ${is531?select('graph-metric','Mit mutasson?',opt('weight','AMRAP-súly',metric)+opt('reps','Ismétlés azonos súllyal',metric)+opt('estimate','Becsült 1RM (1–10 ism.)',metric)):''}
    ${!is531||metric==='reps'?select('graph-ref',is531?'Összehasonlított súly':'Összehasonlított sorozat',refs.map(v=>opt(v,M.nfmt(v)+(is531?' kg':' ismétlés'),ref)).join('')):''}`;
  const label=is531?metric==='reps'?`${M.nfmt(ref)} kg · AMRAP-ismétlés`:metric==='estimate'?'Becsült egyismétléses maximum':'Az AMRAP-sorozat súlya':`${M.SCHEMES[chartScheme]} · ${ref} ismétlés súlya`;
  return `<section class="card"><div class="row"><h2>Fejlődésem</h2><span class="tag">${esc(M.LIFTS[chartLift])}</span></div>
    ${last?`<div><p class="muted">${esc(label)}</p><strong class="big">${M.nfmt(last.value)} ${unit}</strong>
    <p class="small muted">${esc(M.fmtDate(last.date))} · ${M.nfmt(last.kg)} kg × ${last.reps} ism.${prior&&metric==='reps'?' · '+(last.value-prior.value>0?'+':'')+(last.value-prior.value)+' ism. az előzőhöz képest':''}</p></div>
    ${points.length>1?chart(points,unit):'<p class="small muted">A következő összehasonlítható eredménnyel megjelenik a grafikon.</p>'}`:'<p class="muted">Ehhez a nézethez még nincs 1–10 ismétléses, mentett AMRAP-sorozat.</p>'}
    <details id="chart-choices"><summary>Gyakorlat és grafikon kiválasztása</summary><div class="form">${fields}</div></details>
    ${points.length>1?`<details><summary>Grafikon adatai</summary><table><thead><tr><th>Dátum</th><th>Sorozat</th><th class="value">Érték</th></tr></thead><tbody>${points.slice().reverse().map(p=>`<tr><td>${esc(M.fmtDate(p.date,{year:'numeric',month:'short',day:'numeric'}))}</td><td>${M.nfmt(p.kg)} kg × ${p.reps}</td><td class="value">${M.nfmt(p.value)} ${unit}</td></tr>`).join('')}</tbody></table></details>`:''}
  </section>`;
}
export function resultsPage(){
  const logs=[...S.member.logs].sort(M.byRecent),thisWeek=M.weekLogs(logs,M.today()),days=new Set(thisWeek.map(l=>l.date)).size;
  if(!logs.length)return `${heading('Eredményeim')}<section class="card"><h2>Itt találod majd az első eredményedet</h2><p class="muted">Az Edzés lapon nyisd meg a főgyakorlatot, és írd be a használt súlyt és az ismétlést.</p>${btn('Az edzéshez','nav','training','action primary','arrow')}</section>`;
  const filters=[...new Set(logs.map(kind))];if(!filters.includes(historyFilter))historyFilter='all';
  const filtered=logs.filter(l=>historyFilter==='all'||kind(l)===historyFilter);
  return `${heading('Eredményeim')}${days?`<p class="badge-ok">${icon('check')} Ezen a héten ${days} napot naplóztál.</p>`:''}
    ${progress(logs)}${testComparison(logs)}<section class="card"><div class="row"><h2>Edzésnapló</h2><small>${logs.length} bejegyzés</small></div>
    ${filters.length>1?select('history-filter','Edzéstípus',opt('all','Minden edzés',historyFilter)+filters.map(k=>opt(k,types[k],historyFilter)).join('')):''}
    ${list(filtered.slice(0,limit))}${filtered.length>limit?btn('Korábbi eredmények','more-history'):''}</section>`;
}
function testComparison(logs){
  const tests=logs.filter(l=>l.part==='run'&&l.test5kSec>0).sort(M.byRecent);
  if(!tests.length)return '';
  const a=tests[0],b=tests[1],diff=b?a.test5kSec-b.test5kSec:0;
  return `<section class="card"><h2>5 km-es teszt</h2><div><strong class="big">${M.clock(a.test5kSec)}</strong><p class="small muted">${esc(M.fmtDate(a.date))}${b?` · ${diff===0?'azonos idő':M.clock(Math.abs(diff))+' perccel '+(diff<0?'gyorsabb':'lassabb')} az előző teszthez képest`:''}</p></div>
    ${S.member.runTimes.t5!==M.clock(a.test5kSec)?btn('Használom a futótempóhoz','use-test',a.id):''}</section>`;
}
function pace(s){
  const t5=M.parseClock(S.member.runTimes.t5),t2=M.parseClock(S.member.runTimes.t2);
  const five=t5||(t2?Math.round(t2*Math.pow(2.5,1.06)):0);
  return five&&s.pace&&!s.test?`${M.clock(Math.round(five/5+(s.pace==='tempo'?18:0)))} /km · irányadó`:'';
}
export function runPage(){
  const logs=S.member.logs.filter(l=>l.part==='run'),wk=M.weekLogs(logs,M.today()).filter(l=>l.distanceKm>0&&l.durationSec>0);
  const done=new Map(logs.filter(l=>l.refId).map(l=>[l.refId,l]));
  const next=sessions.find(s=>!done.has(s.id)),number=runWeek||next?.week||10,w=runWeeks[number-1],km=wk.reduce((x,l)=>x+l.distanceKm,0);
  return `${heading('Futás', '',btn('Egyéb futás','run-log','','action','plus'))}
    ${wk.length?`<section class="dark"><p class="eyebrow">E heti össztáv</p><strong class="big">${M.nfmt(km)} km</strong><p class="muted">${wk.length} mentett futás</p></section>`:''}
    <section class="card"><div class="row"><div><p class="eyebrow">10 hetes futóprogram</p><h2>${number}. hét · ${esc(w.title)}</h2></div>
    <div class="arrows">${number>1?iconBtn('Előző programhét','run-week',number-1,'left'):''}${number<10?iconBtn('Következő programhét','run-week',number+1,'right'):''}</div></div>
    ${w.sessions.map((s,i)=>{
      const l=done.get(s.id);
      return `<details class="divider"${next?.id===s.id?' open':''}><summary><div><small>${i+1}. futás · ${M.nfmt(s.totalM/1000)} km terv${l?' · Mentve':''}</small><h3>${esc(s.title)}</h3></div></summary>
      <div class="stack"><div><div class="runline"><b>Bemelegítés</b><p>${esc(s.warmup)}</p></div>
      ${s.blocks.map((line,i)=>`<div class="runline"><b>${i?'':'Főrész'}</b><p>${esc(line)}</p></div>`).join('')}
      <div class="runline"><b>Levezetés</b><p>${esc(s.cooldown)}</p></div></div>
      <p class="small muted">${esc(pace(s)||s.effort)}</p>${l?`<p class="saved">Elmentve · ${esc(measuredText(l))}</p>`:''}
      ${btn(l?'Futás módosítása':'Futás rögzítése','run-log',s.id,l?'action':'action primary')}</div></details>`;
    }).join('')}</section>
    ${testComparison(logs)}${logs.some(l=>!l.refId)?`<section class="card"><h2>Legutóbbi egyéb futás</h2>${list(logs.filter(l=>!l.refId).sort(M.byRecent).slice(0,1))}</section>`:''}
    ${btn('Saját futóidők és tempók','paces','','linkbtn')}`;
}
const categories={beginner:'Kezdő',advanced:'Haladó',pump:'Functional Pump',core:'Törzs'};
export function homePage(){
  const latest=S.member.logs.filter(l=>l.refId===M.HOME_ID).sort(M.byRecent)[0];
  return `${heading('Otthon')}<section class="card"><p class="eyebrow">Időre · 3 kör</p><h2>${esc(homeTitle(M.HOME_ID))}</h2>
    <table><thead><tr><th>Gyakorlat</th><th>1. kör</th><th>2. kör</th><th>3. kör</th></tr></thead>
    <tbody><tr><td>Váltott kitörés súllyal</td><td>40</td><td>30</td><td>20</td></tr><tr><td>V-up</td><td>40</td><td>30</td><td>20</td></tr><tr><td>Burpee</td><td>20</td><td>15</td><td>10</td></tr></tbody></table>
    <p class="small muted">Körönként haladj. A kitöréseknél a két láb ismétlései összeadódnak.</p>${btn(latest?.date===M.today()?'Mai eredmény módosítása':'Eredmény rögzítése',latest?.date===M.today()?'edit-entry':'home-log',latest?.date===M.today()?latest.id:M.HOME_ID,'action primary')}
    ${latest?`<p class="saved">Legutóbb · ${esc(M.fmtDate(latest.date))} · ${esc(measuredText(latest))}</p>`:''}</section>
    ${sections('Korábbi edzések',workouts.map(w=>rowLink(w.title,'archive',w.id)).join(''))}`;
}
export function settingsPage(){
  const trash=S.member.trash||[];
  return `${heading('Beállítások')}<section class="card"><h2>Saját beállítások</h2>${rowLink('Saját súlyaim','weights')}${rowLink('Futóidők és tempók','paces')}</section>
  <section class="card"><h2>Napló mentése</h2><p class="muted">Az eredményeid ezen a készüléken és böngészőben vannak. Telefoncsere előtt mentsd le a naplódat.</p>
  ${btn('Biztonsági mentés letöltése','backup','','action primary')}${rowLink('Visszaállítás fájlból','restore')}
  ${S.recovery()?rowLink('Visszaállítás az előző állapotból','recover'):''}
  ${trash.length?`<details><summary>Törölt bejegyzések (${trash.length})</summary><div class="stack">${trash.map(x=>rowLink(M.fmtDate(x.log.date)+' · '+(x.log.title||x.log.type)+' · visszaállítás','undelete',x.log.id)).join('')}</div></details>`:''}</section>
  ${sections('Segítség',`<div class="stack"><p><b>A napi edzéshez</b> válassz napot a naptárban. Az időpontok és a teljes WOD ugyanott láthatók.</p><p><b>Az edzés végén</b> koppints az Eredmény rögzítésére. Az elmentett bejegyzést a Módosítás gombbal tudod javítani.</p><p><b>iPhone-on</b> a Safariban a Megosztás menüből válaszd a Főképernyőhöz adást. Utána ugyanonnan nyisd meg és használd az appot.</p></div>`)}
  ${btn('Edzői felület','coach-login','','action','lock')}`;
}
export function initPages(context){
  ctx=context;
  document.addEventListener('change',e=>{
    const el=e.target,graph=el.name?.startsWith('graph-');
    if(graph){if(el.name==='graph-lift'){chartLift=el.value;chartScheme='';ref=null;}
      if(el.name==='graph-scheme'){chartScheme=el.value;metric='weight';ref=null;}
      if(el.name==='graph-metric')metric=el.value;if(el.name==='graph-ref')ref=Number(el.value);
      ctx.render();$('#chart-choices').open=true;document.querySelector(`[name="${el.name}"]`)?.focus({preventScroll:true});}
    if(el.name==='history-filter'){historyFilter=el.value;limit=12;ctx.render();document.querySelector('[name=history-filter]')?.focus({preventScroll:true});}
  });
  action('more-history',()=>{limit+=20;ctx.render();});action('run-week',v=>{runWeek=Math.min(10,Math.max(1,Number(v)));ctx.render();});
  action('use-test',id=>{const l=S.member.logs.find(l=>l.id===id);if(!l?.test5kSec)return;
    S.commitMember(s=>{s.runTimes.t5=M.clock(l.test5kSec);const two=M.parseClock(s.runTimes.t2);if(two&&two/2>=l.test5kSec/5)s.runTimes.t2='';return s;});ctx.render();notify('Futótempó frissítve.');});
  action('archive',id=>{const w=workouts.find(x=>x.id===id);if(!w)return;
    modal(w.title,`<p class="muted">${esc(categories[w.cat])} · ${esc(w.format||w.duration)}</p><div class="stack">${['equipped','bodyweight'].filter(k=>w[k]?.length).map((k,i)=>`<details${!i?' open':''}><summary>${k==='equipped'?'Eszközökkel':'Saját testsúllyal'}</summary><p class="pre">${esc(w[k].join('\n'))}</p></details>`).join('')}</div>${btn('Eredmény rögzítése','home-log',id,'action primary')}`,{watch:false});
  });
  action('backup',()=>{download('strng-naplo-'+M.today()+'.json',S.memberIssue?S.rawMember():M.backup(S.member));
    if(!S.memberIssue)S.commitMember(s=>{s.lastBackup=Date.now();return s;});notify('Naplófájl letöltése elindult.');});
  const apply=(st,stamp)=>{S.commitMember(()=>st,{recover:true,expected:stamp});close();ctx.render();notify('Napló visszaállítva.');};
  action('restore',()=>{const stamp=S.memberVersion();
    modal('Napló visszaállítása',`${input('file','Naplómentés kiválasztása','','type="file" accept=".json,application/json"')}
      <p class="muted">A fájl tartalma kerül a készülékre. A mostani naplóról előtte helyi másolat készül.</p>`,{submit:'Fájl ellenőrzése',onSave:async f=>{
        if(!f.file?.size||f.file.size>M.HISTORY_LIMIT)throw Error('Válassz egy legfeljebb 5 MB-os STRNG-naplófájlt.');
        const st=M.readBackup(await f.file.text());confirmAction('Napló visszaállítása',`A fájlban ${st.logs.length} bejegyzés van. Lecseréled erre a jelenlegi naplót?`,'Visszaállítás',()=>apply(st,stamp));
      }});
  });
  action('recover',()=>{const raw=S.recovery(),stamp=S.memberVersion();if(!raw)return;
    const st=M.readBackup(raw);confirmAction('Előző napló visszaállítása',`${st.logs.length} mentett bejegyzés. Lecseréled a jelenlegi naplót?`,'Visszaállítás',()=>apply(st,stamp));});
  action('undelete',id=>{S.commitMember(s=>{const i=s.trash.findIndex(x=>x.log.id===id);if(i<0||s.logs.some(l=>l.id===id))throw Error('Ez a bejegyzés már szerepel a naplóban.');s.logs.unshift(s.trash[i].log);s.trash.splice(i,1);return s;});ctx.render();notify('Eredmény visszaállítva.');});
}
