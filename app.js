import * as M from './model.js';
import * as S from './storage.js';
import { $, action, btn, close, editing, esc, icon, iconBtn, initUI, safeURL } from './ui.js';
import { existingStrength, initLogging, measuredText, noteEditor, noteOf, plannedHTML, strengthEditor } from './logging.js';
import { coachScreen, initCoach, isCoach } from './coach.js';
import { homePage, initPages, resultsPage, runPage, settingsPage } from './pages.js';

const navigation = [
  ['training', 'Edzés', 'calendar'],
  ['results', 'Eredményeim', 'chart'],
  ['settings', 'Továbbiak', 'settings']
];
const routes = {training:'edzes', results:'eredmenyek', running:'futas', home:'otthon', settings:'beallitasok'};
const routePage = () => Object.keys(routes).find(key => routes[key] === location.hash.slice(1)) || 'training';
let page = routePage();
const linkedDay = new URLSearchParams(location.search).get('nap');
let date = M.isDate(linkedDay) ? linkedDay : M.today();
let selected = '';
let preview = false;
let lastDay = M.today();

const plan = () => preview && isCoach() ? S.projected() : S.remote;
const legacyWod = day => !preview ? S.legacyWods[day] : '';
const groups = day => M.groupsFor(M.visibleClasses(plan()).filter(c => c.date === day));
const selectedGroup = items => items.find(g => g.some(c => c.id === selected)) || items[0] || [];

// Tuesday of each planned 5/3/1 training week.
const cycleDays = new Map();
for (const [tuesday, week] of [
  ['2026-12-08',3], ['2026-12-15',4], ['2026-12-22',1],
  ['2026-12-29',2], ['2027-01-05',3], ['2027-01-12',4]
]) {
  for (const [offset, liftKey] of ['bp','bp','dl','dl'].entries()) {
    cycleDays.set(M.addDays(tuesday, offset), {liftKey, strengthScheme:'w531', strengthWeek:week});
  }
}
function daySession(group, day) {
  const planned = cycleDays.get(day);
  const c = group[0];
  if (c) return !c.liftKey && !M.isCustom(c) && planned ? {...c,...planned} : c;
  const archived = archiveSession(day);
  return planned ? {...archived,...planned} : archived;
}

function calendar(classes, today) {
  const start = M.weekStart(date);
  const days = Array.from({length:7}, (_, i) => {
    const key = M.addDays(start, i);
    const scheduled = classes.filter(c => c.date === key);
    const active = scheduled.some(c => c.status !== 'cancelled');
    const hasPlan = active || (!scheduled.length && (legacyWod(key) || cycleDays.has(key)));
    const label = [M.fullDate(key), key === today && 'ma', hasPlan && 'edzés', !active && scheduled.length > 0 && 'elmarad'].filter(Boolean).join(' · ');
    return `<button type="button" class="day${key === date ? ' selected' : ''}${key === today ? ' today' : ''}"
      data-act="date" data-val="${key}" aria-label="${esc(label)}" aria-pressed="${key === date}">
      <span>${['H','K','Sze','Cs','P','Szo','V'][i]}</span><b>${Number(key.slice(-2))}</b>
      <span class="day-mark" aria-hidden="true">${hasPlan ? '•' : ''}</span></button>`;
  }).join('');
  return `<section class="week" aria-label="Heti órarend">
    <div class="row"><div><h1>${date === today ? 'Mai edzés' : 'Edzés'}</h1><p class="muted">${M.fullDate(date)}</p></div>
    <div class="arrows">${iconBtn('Előző hét','date',M.addDays(date,-7),'left')}
    ${date !== today ? btn('Ma','date',today,'quiet') : ''}
    ${iconBtn('Következő hét','date',M.addDays(date,7),'right')}</div></div>
    <div class="days">${days}</div></section>`;
}

function activeNotices(now) {
  return plan().announcements.map(item => M.visible(item, now))
    .filter(n => {
      if (!n || n.endAt <= now) return false;
      // A scheduled message is private until its start, even on a future calendar day.
      if (!preview) return n.startAt <= now;
      return n.startAt < M.addDays(date, 1)+'T00:00' && n.endAt > date+'T00:00';
    });
}
function announcements(classes, now) {
  const active = activeNotices(now);
  const messages = active.map(n => `<aside class="notice${n.kind === 'cancel' ? ' cancel' : ''}">${n.startAt > now ? `<small>Időzítve · ${esc(n.startAt.replace('T',' '))}</small><br>` : ''}<b>${esc(n.title)}</b>${n.body ? `<p class="pre">${esc(n.body)}</p>` : ''}</aside>`);
  for (const c of classes.filter(c => c.status === 'cancelled')) {
    messages.push(`<aside class="notice cancel"><b>A ${esc(c.time)}-os ${esc(c.type)} elmarad.</b>${c.changeNote ? `<p>${esc(c.changeNote)}</p>` : ''}</aside>`);
  }
  return messages.join('');
}

function classTimes(group, choices) {
  const first = group[0];
  const options = choices.map(g => `<option value="${esc(g[0].id)}" ${g === group ? 'selected' : ''}>${esc(g[0].type)} · ${esc(g.map(c => c.time).join(', '))}</option>`).join('');
  const times = group.map(c => {
    const url = safeURL(c.bookingUrl);
    const label = c.type === first.type ? c.time : `${c.type} ${c.time}`;
    return url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} · Foglalás</a>` : `<time>${esc(label)}</time>`;
  }).join('');
  const booking = group.some(c => safeURL(c.bookingUrl));
  return `${choices.length > 1 ? `<label class="group-picker">Csoport<select id="group-picker">${options}</select></label>` : ''}
    ${choices.length === 1 || booking ? `<div class="slots">${choices.length === 1 ? `<b>${esc(first.type)}</b>` : ''}${times}</div>` : ''}
    ${group.filter(c => c.changeNote).map(c => `<p class="notice">${esc(c.time)} · ${esc(c.changeNote)}</p>`).join('')}`;
}

function strengthCard(c, group, canLog) {
  if (!c?.liftKey) return '';
  const rows = M.planRows(c, S.member, date);
  const old = existingStrength(date, group, c);
  return `<section class="strength-card" aria-labelledby="lift-title">
    <p class="eyebrow">Főgyakorlat${c.strengthScheme === 'w531' ? ' · '+c.strengthWeek+'. hét'+(c.strengthWeek === 4 ? ' · Deload' : '') : ''}</p><h2 id="lift-title">${esc(M.LIFTS[c.liftKey])}</h2>
    ${c.strengthScheme === 'w531' && M.CORE.includes(c.liftKey) && rows.every(row => !row.kg) ? btn('1RM megadása a kilókhoz','weights',c.liftKey,'action') : ''}
    ${plannedHTML(c, rows)}${c.strength ? `<p class="pre">${esc(c.strength)}</p>` : ''}
    ${old ? `<p class="recorded">${icon('check')} Mentve · ${esc(measuredText(old))}</p>` : ''}
    ${canLog ? btn(old ? 'Eredmény javítása' : 'Eredmény rögzítése','strength','','action primary') : ''}
  </section>`;
}

function wodCard(c, wod, group, canLog) {
  const note = noteOf(date, group);
  const title = wod && c?.title && !['wod','metcon'].includes(c.title.trim().toLowerCase()) ? 'Metcon · ' + c.title : 'Metcon';
  return `<section class="wod-card" aria-labelledby="wod-title"><h2 id="wod-title">${esc(title)}</h2>
    <p class="wod-board">${esc(wod || 'A metcon még nincs közzétéve.')}</p>
    ${c?.alternatives ? `<details><summary>Könnyítési lehetőségek</summary><p class="pre">${esc(c.alternatives)}</p></details>` : ''}
    ${note ? `<p class="saved pre">${esc(note.note || note.details)}</p>` : ''}
    ${wod && canLog ? btn(note ? 'Eredmény módosítása' : 'Eredmény feljegyzése','note','','action primary') : ''}
  </section>`;
}

// Earlier coach feeds recorded the lift and conditioning together as plain text.
function archiveSession(day) {
  const text = legacyWod(day);
  if (!text) return null;
  const [first, ...blocks] = text.trim().split(/\n\s*\n/);
  const [header, ...accessories] = first.split('\n');
  const lift = /^(Bench|DL)\s+3[’']s$/i.exec(header.trim());
  if (!lift) return {wod:text};
  return {
    liftKey:lift[1].toLowerCase() === 'bench' ? 'bp' : 'dl',
    strengthScheme:'manual',
    strength:['3 ismétléses sorozatok', ...accessories].join('\n'),
    wod:blocks.join('\n\n')
  };
}

function training() {
  const all = M.visibleClasses(plan());
  const today = M.today();
  const dayClasses = all.filter(c => c.date === date);
  const choices = M.groupsFor(dayClasses);
  const group = selectedGroup(choices);
  const c = group[0];
  const session = (c || !dayClasses.length) && daySession(group,date);
  const wod = session?.wod?.trim();
  let html = calendar(all, today) + announcements(dayClasses, M.nowHu());
  if (session) {
    if (c) html += classTimes(group, choices);
    const canLog = date <= today && !preview;
    html += `<div class="session-sheet">${strengthCard(session, group, canLog)}${wodCard(c, wod, group, canLog)}</div>`;
  } else if (S.feedState === 'loading' && !S.remoteTime && !preview) {
    html += '<p class="empty" role="status">Órarend betöltése…</p>';
  } else if (S.feedState !== 'offline' || S.remoteTime || preview) {
    const available = [...new Set([...cycleDays.keys(), ...Object.keys(S.legacyWods), ...all.map(x => x.date)])].filter(day => {
      const classes = all.filter(x => x.date === day);
      return !classes.length || classes.some(x => x.status !== 'cancelled');
    }).sort();
    const next = available.find(day => day > date);
    const title = dayClasses.length ? 'Erre a napra nincs több óra.' : 'Erre a napra még nincs kiírt edzés.';
    const previous = available.filter(day => day < date).pop();
    const nextStep = next ? btn('Következő edzés · '+M.fmtDate(next),'date',next,'action primary') : (previous ? btn('Legutóbbi edzés · '+M.fmtDate(previous),'date',previous,'action') : '');
    html += `<section class="blank-day"><h2>${title}</h2>${nextStep}</section>`;
  }
  if (S.feedState === 'offline' && !preview) {
    html += `<div class="hint row wrap"><span>${S.remoteTime ? 'A legutóbb letöltött órarendet látod.' : 'Az órarendet most nem sikerült letölteni.'}</span>${btn('Újrapróbálás','refresh','','quiet')}</div>`;
  }
  return html;
}

const views = {training, results:resultsPage, running:runPage, home:homePage, settings:settingsPage, coach:coachScreen};
let renderedFeed, renderedMember, noticeTimer;
function scheduleNotices() {
  clearTimeout(noticeTimer);
  if (page !== 'training') return;
  const now = M.nowHu();
  const next = plan().announcements.flatMap(x => [x.published,x.previous])
    .filter(Boolean).flatMap(n => [n.publishAt,n.startAt,n.endAt])
    .filter(t => t > now).sort()[0];
  if (!next) return;
  const delta = Date.parse(next+'Z') - Date.parse(now+'Z');
  if (delta > 60000) return; // resume checks every minute
  noticeTimer = setTimeout(() => {
    if (!document.hidden && page === 'training' && !editing()) render();
  }, 60000 - Date.now()%60000 + 25);
}
function render() {
  const active = document.activeElement;
  scheduleNotices();
  renderedFeed = feedSignature();
  renderedMember = S.member;
  $('#content').innerHTML = `<p id="page-error" class="error" role="alert" tabindex="-1" ${S.memberIssue ? '' : 'hidden'}>${esc(S.memberIssue)}</p>`
    + (preview ? `<div class="notice row">Edzői előnézet ${btn('Vissza a szerkesztéshez','coach-back')}</div>` : '')
    + views[page]();
  $('#nav').innerHTML = navigation.map(([id, title, symbol]) => {
    const current = page === id ? ' aria-current="page"' : (['running','home','coach'].includes(page) && id === 'settings') ? ' aria-current="location"' : '';
    return `<button type="button" data-act="nav" data-val="${id}"${current}>${icon(symbol)}${title}</button>`;
  }).join('');
  if (active?.dataset.act && !active.isConnected) {
    const target = Array.from(document.querySelectorAll('button[data-act]')).find(b =>
      b.dataset.act === active.dataset.act && b.dataset.val === active.dataset.val && b.getClientRects().length);
    (target || $('#content')).focus({preventScroll:true});
  }
}
function go(target, updateHistory = true) {
  if (!Object.hasOwn(views, target) || (target === 'coach' && !isCoach())) return;
  if (updateHistory && routes[target] && routePage() !== target) history.pushState(null, '', '#' + routes[target]);
  page = target;
  render();
  window.scrollTo(0, 0);
  $('#content').focus({preventScroll:true});
}
function changeDate(d) {
  if (!M.isDate(d)) return;
  date = d;
  selected = '';
  render();
  $('.day.selected')?.focus({preventScroll:true});
}

function feedSignature() {
  return JSON.stringify([M.visibleClasses(plan()), activeNotices(M.nowHu()).map(n => [n,n.startAt > M.nowHu()]), S.feedState, S.ghSent]);
}
async function refresh() {
  await S.refreshFeed();
  if (editing()) return;
  if (isCoach()) S.reconcile();
  if ((page === 'training' || page === 'coach') && renderedFeed !== feedSignature()) render();
  else scheduleNotices();
}
const context = {render, go, date:() => date, preview:(b,day) => {
    preview = b;
    if (b && M.isDate(day)) { date = day; selected = ''; }
  }, refresh,
  groupFor:log => groups(log.date).find(g => g.some(c => c.id === log.classId)) || []};
initUI();
initLogging(context);
initCoach(context);
initPages(context);
$('#dialog').addEventListener('close', () => {
  if (!editing() && (renderedMember !== S.member || renderedFeed !== feedSignature())) render();
});
action('nav', target => { preview = false; go(target); });
action('date', changeDate);
$('#content').addEventListener('change', event => {
  if (event.target.id !== 'group-picker') return;
  selected = event.target.value;
  render();
  $('#group-picker').focus({preventScroll:true});
});
action('strength', () => {
  const group = selectedGroup(groups(date));
  const lift = daySession(group,date);
  if (lift?.liftKey && !preview && date <= M.today()) strengthEditor(lift, date, group, existingStrength(date, group, lift));
});
action('note', () => {
  const group = selectedGroup(groups(date));
  if (!preview && date <= M.today()) noteEditor(date, group, noteOf(date, group));
});
action('refresh', refresh);
window.addEventListener('popstate', () => {
  if (editing()) {
    history.pushState(null, '', '#' + (routes[page] || routes.settings));
    close(false);
    return;
  }
  preview = false;
  go(routePage(), false);
});
render();
refresh();
const firstLegacy = S.legacyWods;
S.refreshLegacy().then(() => {
  if (page === 'training' && !editing() && JSON.stringify(firstLegacy) !== JSON.stringify(S.legacyWods)) render();
});
function resume() {
  if (document.hidden || editing()) return;
  const today = M.today();
  if (lastDay !== today) {
    if (date === lastDay) { date = today; selected = ''; }
    lastDay = today;
    render();
  }
  if (page === 'training' && renderedFeed !== feedSignature()) render();
  else scheduleNotices();
  refresh();
}
document.addEventListener('visibilitychange', resume);
window.addEventListener('online', resume);
setInterval(resume, 60000);
window.addEventListener('storage', event => {
  if (event.key === M.MEMBER || event.key === null) {
    S.reloadMember();
    if (!editing()) render();
  }
});
if (location.protocol !== 'file:' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
