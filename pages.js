import * as M from './model.js';
import * as S from './storage.js';
import {runWeeks} from './training-data.js';
import {$,esc,icon,btn,iconBtn,heading,rowLink,sections,input,action,modal,close,notify,confirmAction,download} from './ui.js';
import {sessions,measuredText} from './logging.js';

let ctx;
let runWeek = 0;
let historyLimit = 12;

function historyList(logs) {
  return `<div class="history">${logs.map(log => {
    const title = M.LIFTS[log.liftKey] || log.title || log.type || 'Edzés';
    return `<button type="button" class="entry" data-act="entry" data-val="${esc(log.id)}">
      <span><small>${esc(M.fullDate(log.date))}</small><strong>${esc(title)}</strong><span>${esc(measuredText(log))}</span></span>${icon('right')}
    </button>`;
  }).join('')}</div>`;
}

function chart(points,unit){
  const min=Math.min(...points.map(p=>p.value)),max=Math.max(...points.map(p=>p.value));
  const first=+M.utc(points[0].date),last=+M.utc(points.at(-1).date);
  const xy=points.map((p,i)=>[first===last?(points.length===1?160:18+i*284/(points.length-1)):18+(+M.utc(p.date)-first)*284/(last-first),min===max?52:82-(p.value-min)*62/(max-min)]);
  const title=`${M.fmtDate(points[0].date)} – ${M.fmtDate(points.at(-1).date)}, ${M.nfmt(min)}–${M.nfmt(max)} ${unit}`;
  return `<figure><svg class="chart" viewBox="0 0 320 102" role="img" aria-label="${esc(title)}"><path class="axis" d="M18 82h284M18 51h284M18 20h284"/><polyline class="plot" points="${xy.map(p=>p.join(',')).join(' ')}"/>
  ${xy.filter((_,i)=>points.length<=32||i===0||i===points.length-1).map(([x,y])=>`<circle cx="${x}" cy="${y}" r="3.6"/>`).join('')}</svg>
  <figcaption class="axislabels"><span>${esc(M.fmtDate(points[0].date))}</span><span>${esc(M.fmtDate(points.at(-1).date))}</span></figcaption></figure>`;
}
function liftSummary(logs, key) {
  const last = logs.find(log => log.liftKey === key);
  const scheme = M.schemaFor(last);
  const amrap = scheme === 'w531';
  const set = M.setsOf(last).at(-1);
  const label = amrap ? 'Becsült egyismétléses maximum' : 'Munkasúly';
  // Compare only like sets from the same scheme. A deload is still a valid log entry.
  const points = amrap ? M.series(logs,key,scheme,'estimate') :
    scheme !== 'w531' && set ? M.series(logs,key,scheme,'weight',set.reps) : [];
  const point = points.at(-1);
  const reference = !amrap && set ? ` · ${set.reps} ismétlés` : '';
  const latestSet = last.week !== 4 && amrap && M.validKg(last.amrapKg) ? measuredText(last) :
    set ? `${M.nfmt(set.kg)} kg × ${set.reps} ism.` : measuredText(last);
  return `<details class="lift-result"><summary><span><b>${esc(M.LIFTS[key])}</b>
    <small>${esc(M.fmtDate(last.date))} · ${esc(latestSet)}</small></span></summary>
    <div class="stack">${point ? `<p>${label}${reference} · <strong>${M.nfmt(point.value)} kg</strong>
      <small>(${esc(M.fmtDate(point.date))})</small></p>` : ''}
    ${points.length > 1 ? chart(points,'kg') : ''}
    ${amrap && !points.length ? '<p class="muted">A becsléshez 1–10 ismétléses sorozat szükséges.</p>' : ''}
    ${btn('Bejegyzés megnyitása','entry',last.id,'linkbtn')}</div></details>`;
}

export function resultsPage() {
  const logs = [...S.member.logs].sort(M.byRecent);
  const back = btn('Vissza az edzéshez','nav','training','linkbtn');
  const title = heading('Eredményeim');
  if (!logs.length) {
    return `${back}${title}<section class="blank-day"><h2>Még nincs mentett eredményed.</h2>
      <p class="muted">Válassz egy napot az Edzés lapon, majd koppints az Eredmény feljegyzése gombra.</p></section>`;
  }
  const measured = logs.filter(l => Object.hasOwn(M.LIFTS,l.liftKey) &&
    (M.setsOf(l).length || (M.schemaFor(l) === 'w531' && M.validKg(l.amrapKg) && l.amrapReps === 0)));
  const lifts = [...new Set(measured.map(l => l.liftKey))];
  const body = historyList(logs.slice(0,historyLimit)) + (logs.length > historyLimit ? btn('További bejegyzések','more-history') : '');
  return `${back}${title}${lifts.length ? `<section class="card"><h2>Főgyakorlatok</h2>
    <div>${lifts.map(key => liftSummary(measured,key)).join('')}</div></section>
    <details class="card" id="history"><summary>Edzésnapló (${logs.length})</summary>${body}</details>` :
    `<section class="card"><h2>Edzésnapló</h2>${body}</section>`}`;
}

function testComparison(logs) {
  const tests = logs.filter(l => l.part === 'run' && l.test5kSec > 0).sort(M.byRecent);
  if (!tests.length) return '';
  const [last, before] = tests;
  const diff = before ? last.test5kSec - before.test5kSec : 0;
  let change = '';
  if (before) change = diff ? ` · ${M.clock(Math.abs(diff))} perccel ${diff < 0 ? 'gyorsabb' : 'lassabb'}` : ' · az előzővel azonos idő';
  return `<details class="card"><summary>5 km-es teszt · ${M.clock(last.test5kSec)}</summary>
    <p class="muted">${esc(M.fmtDate(last.date))}${change}</p>
    ${S.member.runTimes.t5 !== M.clock(last.test5kSec) ? btn('Használom az 5 km-es időmet','use-test',last.id,'linkbtn') : ''}</details>`;
}

function pace(session) {
  const t5 = M.parseClock(S.member.runTimes.t5);
  const t2 = M.parseClock(S.member.runTimes.t2);
  if (!t2 || !t5 || t2 / 2 >= t5 / 5 || !session.pace || session.test) return '';
  return `${M.clock(Math.round(t5 / 5 + (session.pace === 'tempo' ? 18 : 0)))} /km`;
}

export function runPage() {
  const logs = S.member.logs.filter(l => l.part === 'run').sort(M.byRecent);
  const done = new Map(logs.filter(l => l.refId).map(l => [l.refId,l]));
  const next = sessions.find(s => !done.has(s.id));
  const week = runWeeks[(runWeek || next?.week || runWeeks.length) - 1];
  const recent = M.weekLogs(logs,M.today()).filter(l => l.distanceKm > 0 && l.durationSec > 0);
  const km = recent.reduce((sum,l) => sum+l.distanceKm,0);
  const sessionsHtml = week.sessions.map((s,i) => {
    const saved = done.get(s.id);
    return `<details class="divider run-session"><summary><span><small>${i+1}. futás · ${M.nfmt(s.totalM/1000)} km${saved ? ' · Mentve' : ''}</small>
      <b>${esc(s.title)}</b></span></summary>
      <dl class="run-steps"><dt>Bemelegítés</dt><dd>${esc(s.warmup)}</dd><dt>Főrész</dt><dd>${esc(s.blocks.join('\n'))}</dd>
      <dt>Levezetés</dt><dd>${esc(s.cooldown)}</dd></dl>
      <p class="muted small">${esc(pace(s) || s.effort)}</p>
      ${saved ? `<p class="recorded">${icon('check')}${esc(measuredText(saved))}</p>` : ''}
      ${btn(saved ? 'Eredmény javítása' : 'Futás rögzítése','run-log',s.id,'action primary')}</details>`;
  }).join('');
  return `${heading('Futás','',btn('Egyéb futás','run-log','','action','plus'))}
    <section class="card"><div class="row"><div><p class="eyebrow">10 hetes futóprogram</p><h2>${week.week}. hét</h2></div>
      <div class="arrows">${week.week>1 ? iconBtn('Előző programhét','run-week',week.week-1,'left') : ''}
      ${week.week<runWeeks.length ? iconBtn('Következő programhét','run-week',week.week+1,'right') : ''}</div></div>
      ${sessionsHtml}</section>
    ${recent.length ? `<p class="muted">Ezen a héten <b>${M.nfmt(km)} km</b> · ${recent.length} mentett futás</p>` : ''}
    ${testComparison(logs)}`;
}

export function homePage() {
  const latest = S.member.logs.filter(l => l.refId === M.HOME_ID).sort(M.byRecent)[0];
  const loggedToday = latest?.date === M.today();
  return `${heading('Otthoni edzés')}<section class="card home-workout">
    <h2>3 kör időre</h2>
    <table><caption class="sr-only">Ismétlések körönként</caption>
    <thead><tr><th scope="col">Gyakorlat</th>${[1,2,3].map(n => `<th scope="col">${n}. kör</th>`).join('')}</tr></thead>
    <tbody>${[['Váltott kitörés súllyal',40,30,20],['V-up',40,30,20],['Burpee',20,15,10]].map(([name,...counts]) =>
      `<tr><th scope="row">${name}</th>${counts.map(n => `<td>${n}</td>`).join('')}</tr>`).join('')}</tbody></table>
    <p class="small muted">A kitörésnél a két láb ismétlései összeadódnak.</p>
    ${latest ? `<p class="recorded">${icon('check')} Legutóbb · ${esc(M.fmtDate(latest.date))} · ${esc(measuredText(latest))}</p>` : ''}
    ${btn(loggedToday ? 'Mai idő javítása' : 'Idő rögzítése',loggedToday ? 'edit-entry' : 'home-log',loggedToday ? latest.id : M.HOME_ID,'action primary')}
  </section>`;
}

export function settingsPage() {
  const trash = S.member.trash;
  const deleted = trash.length ? `<details><summary>Törölt bejegyzések (${trash.length})</summary>
    ${trash.map(x => rowLink(M.fmtDate(x.log.date)+' · '+(x.log.title || x.log.type)+' · visszaállítás','undelete',x.log.id)).join('')}</details>` : '';
  return `${heading('Továbbiak')}<section class="card stack tight">${btn('Futás','nav','running')}${btn('Otthoni edzés','nav','home')}</section><section class="card stack tight" aria-label="Edzésbeállítások">
    ${rowLink('Saját edzéssúlyok','weights')}${rowLink('Futótempó','paces')}</section>
    ${sections('Napló és biztonsági mentés',`<p class="muted">Az eredményeid ebben a böngészőben maradnak. Telefoncsere előtt készíts mentést.</p>
      ${rowLink('Napló letöltése','backup')}${rowLink('Visszaállítás fájlból','restore')}
      ${S.recovery() ? rowLink('Előző napló visszaállítása','recover') : ''}${deleted}`)}
    ${sections('Mi történik az adataimmal?', `<p>Az eredményeidet, edzéssúlyaidat és megjegyzéseidet ez a böngésző tárolja. Az edző sem kapja meg őket automatikusan. Közös eszközön más is megnyithatja a naplódat.</p>
      <p>A naplót a „Napló és biztonsági mentés” alatt letöltheted. A törölt bejegyzések helyben visszaállíthatók. Ha a böngésződben törlöd a webhely összes adatát, a helyi naplót és a visszaállítható bejegyzéseket is elveszíted. A letöltött mentés külön fájl marad.</p>
      <p>Az üzemeltető Szatmári Gergely E.V. A vendégnézet nem használ hirdetési vagy látogatottságmérő követőkódot. A tárhelyet adó GitHub Pages biztonsági célból naplózza a látogatók IP-címét. <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement">A GitHub adatvédelmi tájékoztatója</a></p>`)}
    <div class="settings-footer">${btn('Edzői belépés','coach-login','','linkbtn','lock')}</div>`;
}

export function initPages(context){
  ctx=context;
  action('more-history', () => {
    const shown = historyLimit;
    historyLimit += 20;
    ctx.render();
    if ($('#history')) $('#history').open = true;
    document.querySelectorAll('.entry')[shown]?.focus();
  });
  action('run-week', value => {
    const week = Number(value);
    if (!runWeeks.some(w => w.week === week)) return;
    runWeek = week;
    ctx.render();
    document.querySelector('.run-session summary')?.focus({preventScroll:true});
  });
  action('use-test', id => {
    const test = S.member.logs.find(l => l.id === id);
    if (!test?.test5kSec) return;
    S.commitMember(s => { s.runTimes.t5 = M.clock(test.test5kSec); return s; });
    ctx.render();
    notify('Az 5 km-es idő elmentve.');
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
