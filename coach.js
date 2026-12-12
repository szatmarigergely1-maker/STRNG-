import * as M from './model.js';
import * as S from './storage.js';
import {$,esc,icon,btn,iconBtn,opt,input,select,area,sections,rowLink,heading,action,modal,close,notify,download,confirmAction,fail} from './ui.js';

const ADMIN_DIGEST='bf3e641ab2fa57f355ab62ec127f7461202285333cbc90e09236f88ec725b0d1';
const defaults=['16:00','17:00','18:00','19:00'];
let ctx,unlocked=false,lastUse=0,failures=0,retryAt=0,week=M.weekStart(M.today()),adminTimer;
export const isCoach=()=>unlocked;
function ensure(){if(!unlocked||Date.now()-lastUse>15*60000)throw Error('Lépj be újra az edzői felületre.');}
function lock(){
  unlocked=false;S.disconnect();clearInterval(adminTimer);close();ctx.preview(false);ctx.go('training');
}
function enter(){
  S.openCoach();unlocked=true;lastUse=Date.now();week=M.weekStart(ctx.date());close();ctx.go('coach');
  clearInterval(adminTimer);adminTimer=setInterval(()=>{if(Date.now()-lastUse>15*60000&&!S.busy())lock();},15000);
}
function login(){
  if(unlocked){lastUse=Date.now();ctx.go('coach');return;}
  modal('Edzői belépés',input('pw','Edzői jelszó','','type="password" inputmode="text" autocomplete="current-password"'),{submit:'Belépés',focus:'input',watch:false,onSave:async f=>{
    if(Date.now()<retryAt)throw Error('Egy perc múlva újra próbálkozhatsz.');
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(f.pw));
    const hex=Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
    if(hex!==ADMIN_DIGEST){if(++failures>=5){retryAt=Date.now()+60000;failures=0;}throw Error('Hibás edzői jelszó.');}
    failures=0;enter();
  }});
}
const dayItems=d=>S.coach.classes.filter(x=>M.edited(x)?.date===d).sort((a,b)=>M.edited(a).time.localeCompare(M.edited(b).time));
const defaultProg=d=>({liftKey:M.patternLift(d,'A')||'sq',strengthScheme:'w531',strengthWeek:1});
const fmtWeek=d=>`${M.fmtDate(d)} – ${M.fmtDate(M.addDays(d,6))}`;
const daySource=d=>dayItems(d).map(M.edited).find(c=>!M.isCustom(c));
const liftOptions=(scheme,k)=>Object.entries(M.LIFTS).filter(([v])=>scheme==='manual'||M.CORE.includes(v)&&!(scheme==='ladder'&&v==='pc')).map(([v,t])=>opt(v,t,k)).join('');
const schemeOptions=k=>Object.entries(M.SCHEMES).map(([v,t])=>opt(v,t,k||'w531')).join('');
function saved(message){close();ctx.render();notify(message||'Piszkozat elmentve.');}
function editDay(date,id='',custom=false,seed=null){
  ensure();if(!M.isDate(date))throw Error('Érvénytelen nap.');
  const item=id?S.coach.classes.find(x=>x.id===id):null;
  const old=M.edited(item),common=daySource(date),p=seed||old||common||defaultProg(date);
  const peers=dayItems(date).map(M.edited).filter(c=>!M.isCustom(c)),stamp=S.coachVersion();
  const times=peers.length?peers.map(c=>c.time):defaults;
  modal(custom?'Egyedi csoport programja':'Napi program',`<p class="muted">${esc(M.fullDate(date))}</p>
    ${custom?`<div class="twocol">${input('type','Csoport neve',old?.type||'START','maxlength="70"')}${input('time','Kezdés',old?.time||'18:00','type="time"')}</div>`:''}
    <div class="twocol">${select('scheme','Erőprogram',schemeOptions(p.strengthScheme))}${select('lift','Főgyakorlat',liftOptions(p.strengthScheme,p.liftKey))}</div>
    <div id="sw-field">${select('sw','Erőprogram hete',[1,2,3,4].map(v=>opt(v,v+'. hét',p.strengthWeek||1)).join(''))}</div>
    ${area('wod','WOD',p.wod||'',5)}
    ${custom?'':`<p class="hint">Közös edzés · ${esc(times.join(' · '))}</p>`}
    <details><summary>Időpontok és részletek</summary><div class="stack">
      ${custom?'':input('times','Csoportidőpontok',times.join(', '))}${area('strength','Erőrész megjegyzése',p.strength||'',2)}
      ${area('alternatives','Skálázási lehetőségek',p.alternatives||'',2)}${input('title','Edzés neve (opcionális)',p.title||'','maxlength="150"')}
      ${custom?input('link','Foglalási link (opcionális)',old?.bookingUrl||'','type="url"'):''}
    </div></details>`,
    {submit:'Napi terv mentése',onShow:form=>{
      const sync=()=>{const sc=form.elements.scheme.value;form.elements.lift.innerHTML=liftOptions(sc,form.elements.lift.value||p.liftKey);
        $('#sw-field').hidden=['manual','ladder'].includes(sc);};
      sync();form.elements.scheme.addEventListener('change',sync);
    },onSave:f=>{
      ensure();const sc=f.scheme,lift=f.lift,sw=Number(f.sw);
      if(!Object.hasOwn(M.SCHEMES,sc)||!Object.hasOwn(M.LIFTS,lift)||sc!=='manual'&&!M.CORE.includes(lift)||sc==='ladder'&&lift==='pc')throw Error('Ellenőrizd a gyakorlat és a program párosítását.');
      if(custom&&(!f.type.trim()||!f.time||f.link&&!/^https:\/\/[^\s]+$/i.test(f.link)))throw Error('A csoportnév és az időpont szükséges. A foglalási link https:// címmel kezdődjön.');
      const ts=M.parseTimes(custom?f.time:f.times);
      const program={strengthScheme:sc,liftKey:lift,strengthWeek:sw,title:f.title.trim(),wod:f.wod.trim(),strength:f.strength.trim(),alternatives:f.alternatives.trim()};
      if(custom)program.bookingUrl=f.link.trim();
      if(!custom&&peers.some(c=>!ts.includes(c.time)))throw Error('Meglévő időpont kivételéhez használd az Időpont módosítása menüt. Így a vendégek látják az elmaradást.');
      S.editCoach(d=>M.setDay(d,{date,times:ts,program,type:custom?f.type.trim():'',...(custom?{customId:id}:{})}),stamp);
      saved(f.wod.trim()?'Napi terv mentve. Közzététel után a vendégek is látják.':'Piszkozat mentve. Közzétételhez írd be a WOD-ot.');
    }});
}
function slotEditor(id){
  ensure();const item=S.coach.classes.find(x=>x.id===id),c=M.edited(item);if(!c)return;
  const stamp=S.coachVersion();
  modal(`${c.time} · ${c.type||'Csoport'}`,`<p>${esc(M.fullDate(c.date))}</p>
    ${select('status','Óra állapota',opt('scheduled','Megtartva / terv szerint',c.status||'scheduled')+opt('cancelled','Elmarad',c.status))}
    ${area('change','Üzenet a vendégeknek',c.changeNote||'',2)}
    ${input('link','Foglalási link (opcionális)',c.bookingUrl||'','type="url"')}
    ${btn('Csak ennek a csoportnak külön program','coach-custom',id)}
    ${M.isCustom(c)&&daySource(c.date)?btn('Vissza a közös napi programhoz','coach-rejoin',id):''}`,
    {submit:'Időpont mentése',onSave:f=>{
      ensure();if(f.link&&!/^https:\/\/[^\s]+$/i.test(f.link))throw Error('Érvényes https:// foglalási linket adj meg.');
      S.editCoach(d=>M.draftItem(d,'classes',{...c,status:f.status,changeNote:f.change.trim(),bookingUrl:f.link.trim(),publishAt:M.nowHu()}),stamp);
      saved(f.status==='cancelled'?'Elmaradás mentve. A piros értesítés közzététel után jelenik meg.':'Időpont módosítva.');
    }});
}
function noticeEditor(id){
  ensure();const existing=id?S.coach.announcements.find(x=>x.id===id):null,n=M.edited(existing)||{},stamp=S.coachVersion();
  const today=M.today(), selected=ctx.date();
  const day=week===M.weekStart(selected)&&selected>=today?selected:week>today?week:today;
  modal('Közlemény',`${input('title','Kiemelt üzenet',n.title||'','maxlength="220" placeholder="Pl. Ma 19 órakor összevont edzés lesz."')}${select('kind','Kiemelés',opt('cancel','Piros · elmaradás / fontos változás',n.kind||'cancel')+opt('event','Zöld · tájékoztatás',n.kind))}
    <div class="twocol">${input('start','Megjelenés kezdete',n.startAt||(day===today?M.nowHu():day+'T00:00'),'type="datetime-local"')}${input('end','Lejárat',n.endAt||M.addDays(day,1)+'T00:00','type="datetime-local"')}</div>${area('body','Részletek (opcionális)',n.body||'',2)}`,
    {submit:'Piszkozat mentése',onShow:form=>{
      const {start,end}=form.elements;
      let autoEnd=!existing;
      end.addEventListener('input',()=>{autoEnd=false;});
      start.addEventListener('change',()=>{
        if(autoEnd&&M.isDate(start.value.slice(0,10)))end.value=M.addDays(start.value.slice(0,10),1)+'T00:00';
      });
    },onSave:f=>{
      ensure();if(!f.title.trim()||!f.start||!f.end||f.end<=f.start)throw Error('Adj meg egy üzenetet és a kezdésnél későbbi lejáratot.');
      if(f.end<=M.nowHu())throw Error('Ez a közlemény már lejárt. Adj meg későbbi lejáratot.');
      S.editCoach(d=>M.draftItem(d,'announcements',{...n,id:id||M.uid(),title:f.title.trim(),kind:f.kind,startAt:f.start,endAt:f.end,body:f.body.trim(),publishAt:M.nowHu()}),stamp);
      close();ctx.render();
      modal('Piszkozat mentve',`<p>A közleményt csak ezen az eszközön mentetted. A vendégeknek közzé kell tenned.</p>
        <p>Megjelenés magyar idő szerint<br>${esc(f.start.replace('T',' '))} – ${esc(f.end.replace('T',' '))}</p>
        <div class="actions">${btn('Előnézet','coach-preview',f.start.slice(0,10))}${btn('Közzététel…','coach-publish','','action primary')}</div>`,{watch:false});
    }});
}
function patternEditor(){
  ensure();const stamp=S.coachVersion();
  modal('Heti főgyakorlatok',`<p>${esc(fmtWeek(week))}</p>${select('pattern','Heti beosztás',opt('A','A · guggolás / guggolás / nyomás / nyomás / felhúzás')+opt('B','B · fekvenyomás / fekvenyomás / guggolás / felhúzás / felhúzás')+opt('C','C · hetente forgó, négy alapgyakorlat'))}
    ${select('sw','Erőprogram hete',[1,2,3,4].map(v=>opt(v,v+'. hét')).join(''))}
    <p class="muted">A közös órák főgyakorlatát állítja be hétfőtől péntekig. Az egyedi órák külön szerkeszthetők.</p>`,
    {submit:'Beosztás alkalmazása',onSave:f=>{
      ensure();S.editCoach(d=>{for(let i=0;i<5;i++){
        const date=M.addDays(week,i),items=dayItems(date).map(M.edited),list=items.filter(c=>!M.isCustom(c));
        if(list.length){for(const c of list)M.draftItem(d,'classes',{...c,liftKey:M.patternLift(date,f.pattern),strengthWeek:Number(f.sw),publishAt:M.nowHu()});}
        else{const free=defaults.filter(t=>!items.some(c=>c.time===t));if(free.length)M.setDay(d,{date,times:free,program:{...defaultProg(date),liftKey:M.patternLift(date,f.pattern),strengthWeek:Number(f.sw),wod:''}});}
      }},stamp);saved('Heti főgyakorlatok mentve.');
    }});
}
function copyDay(date,whole=false){
  ensure();const stamp=S.coachVersion();
  modal(whole?'Hét másolása':'Nap másolása',`${input('target',whole?'Célhét egyik napja':'Új edzésnap',M.addDays(date,whole?7:1),'type="date"')}<p class="muted">Üres napra másolható. A csoportok a másolatban megtartott óraként indulnak.</p>`,{submit:'Másolás',onSave:f=>{
    ensure();if(!M.isDate(f.target))throw Error('Válassz céldátumot.');
    const target=whole?M.weekStart(f.target):f.target,days=whole?7:1;
    if(target===date)throw Error('Másik dátumot válassz.');
    S.editCoach(d=>{
      let count=0;
      for(let i=0;i<days;i++){const from=M.addDays(date,i),to=M.addDays(target,i),items=dayItems(from);
        if(items.length&&dayItems(to).length)throw Error(M.fmtDate(to)+' már tartalmaz órát.');
        for(const x of items){const c=M.edited(x);M.draftItem(d,'classes',{...c,id:M.uid(),date:to,publishAt:M.nowHu(),status:'scheduled',changeNote:'',bookingUrl:''});count++;}
      }
      if(!count)throw Error('Nincs másolható óra.');
    },stamp);week=M.weekStart(target);saved('Másolat piszkozatként elmentve.');
  }});
}
function repositoryForm(){
  ensure();const def=S.repoDefaults();
  modal('GitHub-kapcsolat',`<p class="muted">A kulcsot csak erre az edzői belépésre használja az app. Válaszd ki a saját tárolódat, és add meg hozzá a Contents olvasási és írási jogot.</p>
    <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">Korlátozott hozzáférésű kulcs létrehozása a GitHubon ↗</a>
    ${input('secret','GitHub hozzáférési kulcs','','type="password" autocomplete="off" spellcheck="false"')}
    <div class="twocol">${input('owner','GitHub-tulajdonos',def.owner)}${input('repo','Tároló neve',def.repo)}</div>
    <details><summary>Pages ág és mappa</summary><div class="twocol">${input('branch','Közzétételi ág',def.branch)}${input('folder','Mappa az ágon',def.folder,'placeholder="gyökér"')}</div></details>`,
    {submit:'Kapcsolat beállítása',onSave:f=>{ensure();S.connect({owner:f.owner.trim(),repo:f.repo.trim(),branch:f.branch.trim(),folder:f.folder.trim()},f.secret.trim());publishPanel();}});
}
function publishPanel(){
  ensure();const partial=S.incompleteCount(),drafts=S.draftCount();
  const text=drafts?`${drafts} módosításból ${drafts-partial} közzétehető.${partial?' Az üres WOD-ok piszkozatban maradnak.':''}`:'A telefonon előkészített teljes órarendet küldheted el.';
  modal('Közzététel',`<p>${esc(text)}</p><p>A teljes tervet küldöd el, minden közzétehető órával és közleménnyel együtt.</p>
    ${S.connected()?`<p class="hint">${esc(S.repoDefaults().owner+'/'+S.repoDefaults().repo+' · '+S.repoDefaults().branch)}</p>`:btn('GitHub-kapcsolat beállítása','coach-connect','','action primary')}
    <details${S.connected()?'':' open'}><summary>Közzététel fájllal</summary><div class="stack"><p>Töltsd le a tervet, és tedd a GitHubon az index.html mellé. Utána ellenőrizheted a vendégeknek megjelenő változatot.</p>${btn('strng-plan.json letöltése','coach-export')}${btn('Élő terv ellenőrzése','coach-verify')}</div></details>`,
    {submit:S.connected()?'Közzététel GitHubra':'',watch:false,onSave:async()=>{
      ensure();await S.publishGitHub();saved('A GitHub átvette a tervet. Az élő megjelenést külön ellenőrizheted.');await ctx.refresh();
    }});
}
function restrict(name,fn){action('coach-'+name,(...args)=>{ensure();lastUse=Date.now();return fn(...args);});}
export function coachScreen(){
  const n=S.draftCount(),missing=S.incompleteCount(),match=S.onlineMatch();
  const status=S.coachIssue||(S.ghSent?'GitHubra elküldve · az élő oldal frissülésére vár.':n?`${n} piszkozat${missing?' · '+missing+' órához még WOD szükséges':''}`:match?'A vendégek a mentett tervet látják.':'Helyi terv · a vendégnézet közzététel után frissül.');
  const now=M.nowHu();
  const notices=S.coach.announcements.filter(x=>M.edited(x)).sort((a,b)=>M.edited(a).startAt.localeCompare(M.edited(b).startAt));
  const noticeRow=x=>{
    const item=M.edited(x);
    const live=S.feedState==='fresh'&&S.remote.announcements.some(y=>y.id===item.id&&JSON.stringify(y.published)===JSON.stringify(item));
    const state=item.endAt<=now?'Lejárt':x.draft?'Piszkozat':!live?'Közzététel ellenőrzése szükséges':item.startAt>now?'Időzítve':'Aktív';
    return `<div>${rowLink(item.title,'coach-notice',item.id)}<small>${state} · ${esc(item.startAt.replace('T',' '))} – ${esc(item.endAt.replace('T',' '))}</small>
      ${item.endAt>now?btn('Előnézet','coach-preview',item.startAt.slice(0,10),'quiet'):''}</div>`;
  };
  const current=notices.filter(x=>M.edited(x).endAt>now),expired=notices.filter(x=>M.edited(x).endAt<=now);
  return `${heading('Edzői felület','Órarend',btn('Kilépés','coach-lock','','quiet'))}
    <section class="card"><div class="row wrap"><b>${esc(status)}</b>${btn('Közzététel','coach-publish','','action primary')}</div><div class="actions">${btn('Vendégelőnézet','coach-preview')}${btn('Új közlemény','coach-notice','','action','plus')}</div></section>
    ${current.length?`<section class="card"><h2>Közlemények</h2>${current.map(noticeRow).join('')}</section>`:''}
    <div class="row"><h2>${esc(fmtWeek(week))}</h2><div class="arrows">${iconBtn('Előző hét','coach-week','-7','left')}${btn('Ma','coach-week','0','quiet')}${iconBtn('Következő hét','coach-week','7','right')}</div></div>
    <div class="stack">${Array.from({length:7},(_,i)=>{
      const date=M.addDays(week,i),items=dayItems(date),cs=items.map(M.edited),c=daySource(date),customs=cs.filter(M.isCustom);
      return `<section class="card"><div class="row wrap"><h3>${esc(M.fullDate(date))}</h3>${btn(c?'Napi program szerkesztése':'Napi program írása','coach-day',date,'action',c?'edit':'plus')}</div>
        ${c?`<div><b>${esc(M.LIFTS[c.liftKey]||'Főgyakorlat egyeztetés alatt')}</b><p class="muted">${esc((c.wod||'WOD még nincs megadva.').split('\\n').join(' ').split('\n')[0])}</p></div>`:''}
        ${cs.length?`<div class="slots">${cs.map(c=>`<span>${esc(c.time)}${M.isCustom(c)?' '+esc(c.type):''}${c.status==='cancelled'?' · elmarad':''}</span>`).join('')}</div>`:''}
        <details><summary>Időpontok és egyedi csoportok</summary><div class="stack">${cs.map(c=>rowLink(c.time+' · '+c.type+(c.status==='cancelled'?' · elmarad':''),'coach-slot',c.id)).join('')}
        ${customs.map(c=>btn(c.time+' · '+c.type+' programja','coach-custom',c.id)).join('')}${btn('Egyedi csoport hozzáadása','coach-new-custom',date)}${items.length?btn('Nap másolása','coach-copy-day',date):''}</div></details></section>`;
    }).join('')}</div>
    ${expired.length?sections('Lejárt közlemények',expired.map(noticeRow).join('')):''}
    ${sections('Edzői eszközök',rowLink('Heti A / B / C beosztás','coach-pattern')+rowLink('Hét másolása','coach-copy-week')+
      rowLink('Edzői terv biztonsági mentése','coach-backup')+rowLink('Edzői terv visszaállítása fájlból','coach-restore')+rowLink('Élő terv ellenőrzése','coach-verify')+
      rowLink('Online terv betöltése szerkesztésre','coach-reload')+(S.connected()?rowLink('GitHub-kulcs elfelejtése','coach-disconnect'):'')+
      (S.coach.templates.length?`<p class="eyebrow">Mentett sablonok</p>${S.coach.templates.map((t,i)=>rowLink(t.name||t.title||'Edzéssablon','coach-template',String(i))).join('')}`:''))}`;
}
export function initCoach(context){
  ctx=context;action('coach-login',login);
  document.addEventListener('input',()=>{if(unlocked)lastUse=Date.now();});
  document.addEventListener('click',()=>{if(unlocked)lastUse=Date.now();});
  restrict('lock',lock);restrict('day',date=>editDay(date));restrict('new-custom',d=>editDay(d,'',true));
  restrict('custom',id=>{const c=M.edited(S.coach.classes.find(x=>x.id===id));if(c)editDay(c.date,id,true);});
  restrict('slot',slotEditor);restrict('notice',noticeEditor);restrict('pattern',patternEditor);
  restrict('rejoin',id=>{const c=M.edited(S.coach.classes.find(x=>x.id===id)),p=daySource(c.date);if(!p)return;
    confirmAction('Közös napi program használata',c.time+' órától a csoport is a napi főgyakorlatot és WOD-ot kapja.','Átvétel',()=>{
      ensure();S.editCoach(d=>M.draftItem(d,'classes',{...c,...Object.fromEntries(M.classFields.map(k=>[k,p[k]])),type:p.type||'CROSS',programMode:'daily',publishAt:M.nowHu()}));saved();
    });
  });
  restrict('copy-day',d=>copyDay(d));restrict('copy-week',()=>copyDay(week,true));
  restrict('template',i=>{const t=S.coach.templates[Number(i)];if(t)editDay(ctx.date(),'',false,t.content||t.program||t.data||t);});
  restrict('week',n=>{week=Number(n)?M.addDays(week,Number(n)):M.weekStart(M.today());ctx.render();});
  restrict('preview',day=>{close();ctx.preview(true,day&&day<M.today()?M.today():day);ctx.go('training');});restrict('back',()=>{ctx.preview(false);ctx.go('coach');});
  restrict('publish',publishPanel);restrict('connect',repositoryForm);restrict('disconnect',()=>{S.disconnect();ctx.render();notify('GitHub-kapcsolat lezárva.');});
  restrict('export',()=>{const raw=S.planText();if(new Blob([raw]).size>2*1024*1024)throw Error('A nyilvános tervfájl meghaladja a 2 MB-ot.');download('strng-plan.json',raw);notify('Az órarendfájl letöltése elindult.');});
  restrict('backup',()=>download('strng-edzoi-mentes-'+M.today()+'.json',S.coachBackup()));
  restrict('restore',()=>modal('Edzői terv visszaállítása',`<p>A mostani tervből helyi másolat készül a visszaállítás előtt.</p>${input('file','Edzői mentés','','type="file" accept=".json,application/json"')}`,{submit:'Visszaállítás',onSave:async f=>{
    ensure();if(!f.file?.size||f.file.size>12*1024*1024)throw Error('Válassz érvényes edzői mentést.');
    const raw=await f.file.text();ensure();S.restoreCoach(raw);saved('Edzői terv visszaállítva.');
  }}));
  restrict('verify',async()=>{await ctx.refresh();ensure();if(S.feedState!=='fresh')throw Error('Az élő strng-plan.json még nem olvasható. Ellenőrizd a feltöltést, majd próbáld újra.');
    S.reconcile();close();ctx.render();notify(S.onlineMatch()?'Ellenőrizve: az élő terv egyezik.':'Az élő oldalon eltérő terv látszik.');});
  restrict('reload',()=>confirmAction('Online terv betöltése','Az edzői eszközök között előbb letöltheted a piszkozatokat. A betöltés lecseréli a helyi szerkesztést az élő órarendre.','Online terv betöltése',async()=>{await S.refreshFeed();ensure();S.loadOnlineInstead();saved('Élő órarend betöltve.');}));
}
