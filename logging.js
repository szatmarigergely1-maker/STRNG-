import * as M from './model.js';
import * as S from './storage.js';
import {runWeeks} from './training-data.js';
import {$,esc,icon,btn,modal,close,notify,action,input,area,select,opt,minutesFields,confirmAction} from './ui.js';
export const sessions=runWeeks.flatMap(w=>w.sessions.map(s=>({...s,week:w.week})));
const session=id=>sessions.find(s=>s.id===id);
const numAttrs='inputmode="decimal" maxlength="8" placeholder="kg"';
const repAttrs='inputmode="numeric" pattern="[0-9]*" maxlength="3"';
const homeName='Kitörés · V-up · Burpee';

let ctx;
export const logOf=id=>S.member.logs.find(l=>l.id===id);
export const groupRef=g=>g.length?(M.isCustom(g[0])?'custom:'+g[0].id:'daily'):'daily';
export function sameGroup(l,g){
  if(l.groupKey)return l.groupKey===groupRef(g)||g.some(c=>l.groupKey==='custom:'+c.id);
  return l.classId ? g.some(c=>c.id===l.classId) : !g.length||!M.isCustom(g[0]);
}
export function existingStrength(date,g,c){
  return S.member.logs.find(l=>l.date===date&&['strength','lift'].includes(l.part)&&sameGroup(l,g)&&
    (l.assignedLift===c.liftKey||l.liftKey===c.liftKey));
}
export const noteOf=(date,g)=>S.member.logs.find(l=>l.part==='group'&&l.date===date&&sameGroup(l,g));
function sessionCommit(old,stamp){
  return (row,message='Eredmény elmentve.')=>{
    if(row.date>M.today()||!M.isDate(row.date))throw Error('Mai vagy korábbi dátumot válassz.');
    S.commitMember(s=>{
      if(old){const i=s.logs.findIndex(l=>l.id===old.id);if(i<0)throw Error('A bejegyzést időközben törölték.');s.logs[i]={...s.logs[i],...row};}
      else s.logs.unshift(row);
      return s;
    },{expected:stamp});
    close();ctx.render();notify(message);
  };
}
const base=(old,date)=>({id:old?.id||M.uid(),createdAt:old?.createdAt||Date.now(),date});
export function measuredText(l){
  if(l.part==='strength'&&l.week!==4&&M.validKg(l.amrapKg))return `${M.nfmt(l.amrapKg)} kg × ${l.amrapReps} ism.`;
  const sets=M.setsOf(l);
  if(sets.length)return sets.map(s=>`${(s.count||1)>1?s.count+' × ':''}${M.nfmt(s.kg)} kg × ${s.reps}`).join(' · ');
  if(l.part==='run'&&l.distanceKm&&l.durationSec)return `${M.nfmt(l.distanceKm)} km · ${M.clock(l.durationSec)}`;
  if(l.score)return l.score;
  return (l.note||l.details||'Elmentett edzés').split('\n')[0];
}
const rowsLabel=s=>`${s.count>1?s.count+' × ':''}${s.reps}${s.amrap?'+':''} ism.`;
export function plannedHTML(c,rows){
  if(!rows.length)return '';
  return `<div class="sets">${rows.map(s=>`<div><b>${esc(rowsLabel(s))}</b><small>${s.kg?M.nfmt(s.kg)+' kg':s.pct?s.pct+'% edzésmax':'saját súly'}</small></div>`).join('')}</div>`;
}
function singleRow(s,i,manual){
  return `<div class="formrow" data-set-row>
    <div>${manual?input('count'+i,'Sorozat',s.count??1,repAttrs):`<b>${i+1}. sor</b>`}</div>
    ${input('kg'+i,'Súly (kg)',s.kg??'',numAttrs)}
    ${input('rep'+i,'Ismétlés',s.reps??'',repAttrs)}</div>`;
}
export function strengthEditor(c,date,g,old=null,swap=false){
  const stamp=S.memberVersion(),save=sessionCommit(old,stamp);
  const key=old?.liftKey||c.liftKey,sch=swap?'manual':old?M.schemaFor(old):(c.strengthScheme||'w531');
  const week=old?.week||Number(c.strengthWeek)||1,plan=M.planRows({...c,liftKey:key,strengthWeek:week,strengthScheme:sch},S.member,date);
  if(!c||!M.LIFTS[key])throw Error('Ehhez a naphoz nincs főgyakorlat.');
  if(date>M.today())throw Error('Eredményt az edzés napjától menthetsz.');
  const isAmrap=sch==='w531'&&week!==4,manual=sch==='manual',prior=M.setsOf(old);
  const common={...base(old,date),liftKey:key,assignedLift:old?.assignedLift||c.liftKey,
    groupKey:old?.groupKey||groupRef(g),classId:old?.classId||g[0]?.id||'',week,strengthScheme:sch,
    type:'Főgyakorlat',prog:['w531','basic'].includes(sch)?sch:'class',part:['w531','basic'].includes(sch)?'strength':'lift'};
  const alt=swap||manual?select('lift','Gyakorlat',Object.entries(M.LIFTS).map(([v,t])=>opt(v,t,key)).join('')):'';
  const change=!manual&&!old?`<details><summary>Más gyakorlatot végeztem</summary>${btn('Gyakorlat kiválasztása','swap-lift')}</details>`:'';
  const title=swap?'Másik főgyakorlat':M.LIFTS[key];
  const kg=old?.amrapKg||plan.at(-1)?.kg||'';
  const note=old?.note||'';
  if(isAmrap){
    modal(title,`<p class="muted">${M.fmtDate(date)} · az utolsó sorozat eredménye</p>
      <div class="twocol">${input('kg','Használt súly (kg)',kg,numAttrs)}${input('reps','Hány ismétlés sikerült?',old?.amrapReps??'',repAttrs)}</div>
      <details${note?' open':''}><summary>Megjegyzés</summary>${area('note','Saját megjegyzés',note,2)}</details>${change}`,
      {submit:'Eredmény mentése',focus:kg?'[name=reps]':'[name=kg]',onSave:f=>{
        const k=M.number(f.kg),r=M.number(f.reps);
        if(!M.validKg(k))throw Error('Írd be a használt súlyt kilogrammban.');
        if(!f.reps.trim()||!Number.isInteger(r)||r<0||r>100)throw Error('Írd be, hány ismétlés sikerült (0–100).');
        save({...common,title:`5/3/1 · ${M.LIFTS[key]}`,amrapKg:k,amrapReps:r,sets:r?[{kg:k,reps:r,count:1}]:[],note:f.note.trim(),details:`AMRAP: ${M.nfmt(k)} kg × ${r}`});
      }});
    action('swap-lift',()=>strengthEditor(c,date,g,null,true));
    return;
  }
  const rows=manual?(prior.length?prior:[{kg:'',reps:'',count:1}]):plan.map((p,i)=>({...p,kg:old?(prior[i]?.kg??''):p.kg,reps:prior[i]?.reps??p.reps,count:prior[i]?.count||p.count}));
  if(!manual&&prior.length>rows.length)rows.push(...prior.slice(rows.length));
  const all=!old&&!manual&&rows.length&&rows.every(p=>M.validKg(p.kg));
  const rowUI=`<div id="set-rows" class="stack">${rows.map((s,i)=>singleRow(s,i,manual)).join('')}</div>`;
  modal(title,`${alt}<p class="muted">${M.fmtDate(date)} · ${esc(M.SCHEMES[sch])}${sch==='w531'?' · könnyített hét':''}</p>
    ${all?`<div class="strongrows">${rows.map(s=>`<div class="row"><span>${esc(rowsLabel(s))}</span><b>${M.nfmt(s.kg)} kg</b></div>`).join('')}</div>
      <details><summary>Más súllyal vagy ismétléssel dolgoztam</summary>${rowUI}</details>`:rowUI}
    ${manual?btn('Újabb sorozat','add-set','','action','plus'):''}
    ${!all&&!manual?'<small>A teljesített sorokhoz írd be a súlyt. A kihagyott sorok súlymezőjét hagyd üresen.</small>':''}
    <details${note?' open':''}><summary>Megjegyzés</summary>${area('note','Saját megjegyzés',note,2)}</details>${change}`,
    {submit:all?'Ezekkel teljesítettem':'Sorozatok mentése',onShow:form=>{
      form.querySelector('details #set-rows')?.closest('details')?.addEventListener('toggle',()=>{
        if(form.querySelector('#set-rows')?.closest('details')?.open)form.querySelector('[type=submit]').textContent='Sorozatok mentése';
      });
    },onSave:(f,form)=>{
      const sets=[],els=[...form.querySelectorAll('[data-set-row]')];
      for(let i=0;i<els.length;i++){
        const kgText=f['kg'+i].trim(),repText=f['rep'+i].trim();
        if(!kgText&&(!manual&&!repText||!manual&&Number(repText)===plan[i]?.reps||manual&&!repText))continue;
        const s={kg:M.number(kgText),reps:M.number(repText),count:manual?M.number(f['count'+i]):(rows[i]?.count||1)};
        if(!M.validSet(s))throw Error(`${i+1}. sor: pozitív súlyt és egész ismétlésszámot adj meg.`);
        sets.push(s);
      }
      if(!sets.length)throw Error('Legalább egy teljesített sorozatot adj meg.');
      const k=f.lift||key;if(!M.LIFTS[k])throw Error('Válassz gyakorlatot.');
      save({...common,liftKey:k,title:`${M.SCHEMES[sch]} · ${M.LIFTS[k]}`,sets,amrapKg:0,amrapReps:0,note:f.note.trim(),details:sets.map(s=>`${s.count} × ${s.reps} · ${M.nfmt(s.kg)} kg`).join('\n')});
    }});
  action('add-set',()=>{const box=$('#set-rows');if(box.children.length>=30)throw Error('Legfeljebb 30 sor rögzíthető.');
    const i=box.children.length;box.insertAdjacentHTML('beforeend',singleRow({kg:'',reps:'',count:1},i,true));box.lastElementChild.querySelector('[name^=kg]').focus();});
  action('swap-lift',()=>strengthEditor(c,date,g,null,true));
}
export function noteEditor(date,g,old){
  const save=sessionCommit(old,S.memberVersion());
  modal('Edzéseredmény',area('note','Eredményed (idő, kör, ismétlés vagy súly)',old?.note||old?.details||'',3),{submit:'Mentés',focus:'textarea',onSave:f=>{
    const note=f.note.trim();if(!note)throw Error('Írd be az eredményed.');
    save({...base(old,date),part:'group',type:'Csoportos WOD',title:'Csoportos edzés',groupKey:old?.groupKey||groupRef(g),classId:old?.classId||g[0]?.id||'',note,details:old?.note && old.details!==old.note ? old.details : note},'Eredmény elmentve.');
  }});
}
export function runEditor(ref='',old=null){
  const s=session(old?.refId||ref),isTest=s?.test||old?.test5kSec>0;
  const save=sessionCommit(old,S.memberVersion());
  modal(s?s.title:'Egyéb futás',`${input('date','Futás napja',old?.date||M.today(),`type="date" max="${M.today()}"`)}
    ${input('km','Megtett teljes táv (km)',old?.distanceKm||'','inputmode="decimal" maxlength="8" placeholder="pl. 4,5"')}
    <fieldset><legend>Teljes futóidő</legend>${minutesFields('time',old?.durationSec)}</fieldset>
    ${isTest?`<fieldset><legend>Az 5 km-es teszt ideje</legend>${minutesFields('test',old?.test5kSec)}<small>Csak a mért 5 km idejét írd ide.</small></fieldset>`:''}
    <details${old?.note?' open':''}><summary>Megjegyzés</summary>${area('note','Saját megjegyzés',old?.note||'',2)}</details>`,
    {submit:'Futás mentése',onSave:f=>{
      const km=M.number(f.km),sec=M.duration(f.timeMin,f.timeSec),ts=isTest?M.duration(f.testMin,f.testSec,14400):0;
      if(!Number.isFinite(km)||km<=0||km>500||!sec)throw Error('Add meg a megtett távot és a teljes futóidőt. A másodperc 0–59 lehet.');
      if(isTest&&(!ts||km<5||ts>sec))throw Error('Az 5 km ideje legfeljebb a teljes idő lehet, a megtett táv legalább 5 km.');
      if(!old&&s&&S.member.logs.some(l=>l.part==='run'&&l.refId===s.id))throw Error('Ezt a futást már elmentetted. A meglévő eredményt módosíthatod.');
      save({...base(old,f.date),part:'run',type:'Futás',runSource:s?'program':old?.runSource||'free',refId:s?.id||old?.refId||'',title:s?`${s.week}. hét · ${s.title}`:old?.title||'Egyéb futás',distanceKm:km,durationSec:sec,test5kSec:ts,note:f.note.trim(),details:`${M.nfmt(km)} km · ${M.clock(sec)}`});
    }});
}
export function homeEditor(id,old=null){
  const save=sessionCommit(old,S.memberVersion());
  const title=old?.title || (id===M.HOME_ID ? homeName : 'Otthoni edzés');
  modal(title,`${input('date','Edzés napja',old?.date||M.today(),`type="date" max="${M.today()}"`)}
    <fieldset><legend>Teljes idő</legend>${minutesFields('time',M.parseClock(old?.score))}</fieldset>${area('note','Súly és megjegyzés (opcionális)',old?.note||'',2)}`,
    {submit:'Eredmény mentése',onSave:f=>{
      const sec=M.duration(f.timeMin,f.timeSec),note=f.note.trim();
      if(id===M.HOME_ID&&!sec||!sec&&!note)throw Error(id===M.HOME_ID?'Írd be az edzés teljes idejét.':'Adj meg egy eredményt vagy megjegyzést.');
      save({...base(old,f.date),part:'metcon',type:'Otthoni edzés',refId:id,title,score:sec?M.clock(sec):'',scoreType:sec?'time':'other',note,details:sec?M.clock(sec)+(note?' · '+note:''):note});
    }});
}
export function weightEditor(key='sq',mode='w531'){
  let k=M.CORE.includes(key)?key:'sq';
  const stamp=S.memberVersion();
  modal('Saját súlyaim',`${select('key','Gyakorlat',M.CORE.map(v=>opt(v,M.LIFTS[v],k)).join(''))}
    ${input('rm','Ismert egyismétléses maximum (kg)',S.member.oneRMs[k]||'',numAttrs)}
    <small>Ha nincs maximumod, az edzés után közvetlenül beírhatod a használt súlyt.</small>
    <details${mode==='basic'||mode==='w531'&&S.member.tm[k]&&!S.member.oneRMs[k]?' open':''}><summary>Edzővel megadott munkasúlyok</summary><div class="stack">
    ${input('tm','5/3/1 edzésmaximum (kg)',S.member.tm[k]||'',numAttrs)}${input('work','Kezdő 5×5 munkasúly (kg)',S.member.work[k]||'',numAttrs)}</div></details>`,
    {submit:'Súlyok mentése',onShow:form=>{
      const fill=()=>{k=form.elements.key.value;form.elements.rm.value=S.member.oneRMs[k]||'';form.elements.tm.value=S.member.tm[k]||'';form.elements.work.value=S.member.work[k]||'';};
      form.elements.key.addEventListener('change',fill);
    },onSave:f=>{
      if(!M.CORE.includes(f.key))throw Error('Válassz gyakorlatot.');
      const vals={oneRMs:f.rm,tm:f.tm,work:f.work};
      for(const v of Object.values(vals))if(v.trim()&&!M.validKg(M.number(v)))throw Error('Pozitív, legfeljebb 1000 kg-os súlyt adj meg.');
      S.commitMember(s=>{for(const [map,val] of Object.entries(vals)){if(val.trim())s[map][f.key]=M.number(val);else delete s[map][f.key];}return s;},{expected:stamp});
      close();ctx.render();notify('Saját súlyok elmentve.');
    }});
}
export function paceEditor(){
  const stamp=S.memberVersion(),r=S.member.runTimes;
  modal('Futótempó beállítása',`<fieldset><legend>Legutóbbi 5 km ideje</legend>${minutesFields('five',M.parseClock(r.t5))}</fieldset>
    <fieldset><legend>Legutóbbi 2 km ideje</legend>${minutesFields('two',M.parseClock(r.t2))}</fieldset>
    <small>A személyes céltempóhoz mindkét idő szükséges.</small>`,
    {submit:'Idők mentése',onSave:f=>{
      const five=M.duration(f.fiveMin,f.fiveSec,14400),two=M.duration(f.twoMin,f.twoSec,7200);
      if((f.fiveMin||f.fiveSec)&&!five||(f.twoMin||f.twoSec)&&!two)throw Error('Ellenőrizd a megadott időket.');
      if(five&&two&&two/2>=five/5)throw Error('A 2 km-es átlagtempónak gyorsabbnak kell lennie az 5 km-esnél.');
      S.commitMember(s=>{s.runTimes={t5:five?M.clock(five):'',t2:two?M.clock(two):''};return s;},{expected:stamp});
      close();ctx.render();notify('Tempóbeállítás elmentve.');
    }});
}
function isTextEntry(log) {
  return ['legacy','custom'].includes(log.part) || !log.part ||
    log.part === 'metcon' && log.refId !== M.HOME_ID ||
    log.part === 'run' && !log.durationSec && !session(log.refId);
}
function textEntryEditor(log) {
  const save = sessionCommit(log, S.memberVersion());
  modal('Korábbi bejegyzés', input('title','Edzés neve',log.title || log.type || 'Edzés','maxlength="200"')
    + area('details','Edzésleírás és eredmény',log.details || '',4)
    + (log.score ? input('score','Saját eredmény',log.score) : '')
    + (log.note ? area('note','Megjegyzés',log.note,2) : ''), {
    submit:'Módosítások mentése',
    onSave: f => {
      const title = f.title.trim();
      if (!title) throw Error('Adj nevet az edzésnek.');
      save({...log, title, details:f.details.trim(), score:f.score?.trim() ?? log.score, note:f.note?.trim() ?? log.note});
    }
  });
}
export function detail(l){
  if(!l)return;
  const canEdit=isTextEntry(l) || ['run','metcon','group'].includes(l.part) || ['lift','strength'].includes(l.part) && Object.hasOwn(M.LIFTS,l.liftKey);
  modal(l.title||l.type||'Korábbi edzés',`<p class="muted">${esc(M.fullDate(l.date))}</p><b>${esc(measuredText(l))}</b>
    ${l.details&&l.details!==measuredText(l)?`<p class="pre">${esc(l.details)}</p>`:''}${l.note&&!l.details?.includes(l.note)?`<p class="pre">${esc(l.note)}</p>`:''}
    <div class="actions">${canEdit?btn('Módosítás','edit-entry',l.id,'action primary','edit'):''}${btn('Törlés','remove-entry',l.id,'action danger')}</div>`,{watch:false});
}
export function initLogging(context){
  ctx=context;
  action('entry',id=>detail(logOf(id)));
  action('edit-entry',id=>{const l=logOf(id);if(!l)return;
    if(isTextEntry(l))return textEntryEditor(l);
    const group=ctx.groupFor(l);
    if(l.part==='run')return runEditor(l.refId,l);if(l.part==='metcon')return homeEditor(l.refId,l);if(l.part==='group')return noteEditor(l.date,group,l);
    strengthEditor({liftKey:l.assignedLift||l.liftKey,strengthWeek:l.week||1,strengthScheme:M.schemaFor(l)},l.date,group,l);
  });
  action('remove-entry',id=>{
    const l=logOf(id),stamp=S.memberVersion();if(!l)return;
    confirmAction('Törlöd ezt az eredményt?',`${M.fullDate(l.date)} · ${l.title||l.type}\nA Beállításokban visszaállíthatod.`, 'Törlés',()=>{
      S.commitMember(s=>{s.logs=s.logs.filter(x=>x.id!==id);s.trash.unshift({log:l,deletedAt:Date.now()});return s;},{expected:stamp});
      close();ctx.render();notify('Eredmény a törölt bejegyzések között.');
    });
  });
  action('weights',k=>weightEditor(k||'sq'));action('paces',paceEditor);
  action('run-log',id=>runEditor(id,S.member.logs.find(l=>id&&l.part==='run'&&l.refId===id)||null));
  action('home-log',id=>homeEditor(id));
}
