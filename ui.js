export const $=q=>document.querySelector(q);
export const esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const paths={
  settings:'<path d="M4 6h16M4 12h16M4 18h16m-11-15v6m8 0v6m-5 0v6"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-14 4h3"/>',
  chart:'<path d="M3 3v17h18M6 15l4-5 4 2 6-7"/>',run:'<circle cx="15" cy="4" r="2"/><path d="m9 9 4-2 4 5h4M4 12l5-3 3 6-5 6m5-6 5 5"/>',
  house:'<path d="m3 10 9-7 9 7M5 9v12h14V9M9 21v-7h6v7"/>',left:'<path d="m14 6-6 6 6 6"/>',
  right:'<path d="m10 6 6 6-6 6"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',check:'<path d="m4 12 5 5L20 6"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',edit:'<path d="m4 16-1 5 5-1L20 8l-4-4L4 16Zm9-9 4 4"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',weight:'<path d="M3 10v4m3-8v12m3-9v6m0-3h6m0-3v6m3-9v12m3-8v4"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.5"/>'
};
export const icon=k=>`<svg viewBox="0 0 24 24" aria-hidden="true">${paths[k]||''}</svg>`;
export function btn(text,action,val='',cls='action',symbol=''){
  return `<button type="button" class="${cls}" data-act="${esc(action)}" data-val="${esc(val)}">${symbol?icon(symbol):''}${esc(text)}</button>`;
}
export const iconBtn=(name,a,v,i)=>`<button type="button" class="iconbtn" aria-label="${esc(name)}" data-act="${esc(a)}" data-val="${esc(v)}">${icon(i)}</button>`;
export const opt=(val,label,chosen)=>`<option value="${esc(val)}"${String(val)===String(chosen)?' selected':''}>${esc(label)}</option>`;
export const input=(name,label,value='',attrs='')=>`<label>${esc(label)}<input name="${esc(name)}" value="${esc(value)}" ${attrs}></label>`;
export const area=(name,label,value='',rows=3)=>`<label>${esc(label)}<textarea name="${esc(name)}" rows="${rows}" maxlength="20000">${esc(value)}</textarea></label>`;
export const select=(name,label,opts)=>`<label>${esc(label)}<select name="${esc(name)}">${opts}</select></label>`;
export const minutesFields=(prefix,sec=0)=>`<div class="fieldunit">${input(prefix+'Min','Perc',sec?Math.floor(sec/60):'','inputmode="numeric" pattern="[0-9]*" maxlength="5" placeholder="0"')}${input(prefix+'Sec','Másodperc',sec?String(sec%60).padStart(2,'0'):'','inputmode="numeric" pattern="[0-9]*" maxlength="2" placeholder="00"')}</div>`;
export const heading=(title,sub='',right='')=>`<div class="heading"><div>${sub?`<p class="eyebrow">${esc(sub)}</p>`:''}<h1>${esc(title)}</h1></div>${right}</div>`;
export const sections=(title,body)=>`<details class="card"><summary>${esc(title)}</summary>${body}</details>`;
export const rowLink=(label,a,v='')=>`<button type="button" class="sectionlink" data-act="${esc(a)}" data-val="${esc(v)}">${esc(label)}${icon('right')}</button>`;
export const textBlock=(s,cls='pre')=>s?`<p class="${cls}">${esc(s)}</p>`:'';
export function download(name,raw){
  const url=URL.createObjectURL(new Blob([raw],{type:'application/json;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export function safeURL(s){
  try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}
}
export const actions=new Map();
export function action(name,fn){actions.set(name,fn);}
let toastTimer,formJob=null,dirty=false,working=false,lastFocus=null,returnAction=null;
const dlg=()=>$('#dialog');
export const editing=()=>dlg().open;
export function notify(message){
  const node=$('#status');node.textContent=message;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{node.textContent='';},3800);
}
export function errorMessage(e){
  if(e?.name==='AbortError'||e instanceof TypeError&&/fetch|network|load failed/i.test(e.message))return 'A kapcsolat megszakadt. Próbáld újra, amikor van internet.';
  return e?.message||'Nem sikerült a művelet. Próbáld újra.';
}
export function fail(e){
  const message=errorMessage(e),err=$('#dialog-error')||$('#page-error');
  if(err){err.hidden=false;err.textContent=message;err.focus({preventScroll:true});err.scrollIntoView({block:'nearest'});}else notify(message);
}
export function close(force=true){
  if(!editing())return;
  if(!force&&working)return;
  if(!force&&dirty){
    const box=$('#discard');box.hidden=false;box.querySelector('button').focus();return;
  }
  dlg().close();document.body.classList.remove('modal');$('#dialog-body').replaceChildren();
  formJob=null;dirty=false;working=false;
  const original=lastFocus,ret=returnAction;lastFocus=null;returnAction=null;
  const target=original?.isConnected?original:[...document.querySelectorAll('button[data-act]')].find(b=>ret&&b.dataset.act===ret[0]&&b.dataset.val===ret[1]);
  (target||$('#content')).focus({preventScroll:true});
}
export function modal(title,body,{submit='',onSave=null,onShow=null,focus='',cancel='Mégse',watch=true}={}){
  if(!editing()){
    lastFocus=document.activeElement;
    returnAction=lastFocus?.dataset?.act?[lastFocus.dataset.act,lastFocus.dataset.val]:null;
  }
  formJob=onSave;dirty=false;working=false;
  $('#dialog-body').innerHTML=`<div class="dialog-head"><h2 id="dialog-title">${esc(title)}</h2>${iconBtn('Bezárás','close','','close')}</div>
  <form class="form" data-watch="${watch?'yes':'no'}" novalidate>${body}
  <p id="dialog-error" class="error" role="alert" tabindex="-1"></p>
  ${submit?`<div class="actions">${btn(cancel,'close')}<button class="action primary" type="submit">${esc(submit)}</button></div>`:''}</form>
  <div id="discard" class="confirmbox" hidden><p>Elveted a beírt változtatásokat?</p><div class="actions">${btn('Folytatom','keep')}${btn('Elvetés','discard')}</div></div>`;
  if(!editing())dlg().showModal();
  document.body.classList.add('modal');
  if(onShow)onShow($('#dialog form'));
  const target=focus?dlg().querySelector(focus):$('#dialog-title');
  if(target){if(target.tagName==='H2')target.tabIndex=-1;target.focus({preventScroll:true});}
  dlg().scrollTop=0;
}
export function confirmAction(title,body,submit,fn){modal(title,`<p class="pre">${esc(body)}</p>`,{submit,onSave:fn,watch:false});}
export const fields=form=>Object.fromEntries(new FormData(form).entries());
export function initUI(){
  $('.skip').addEventListener('click', event => {
    event.preventDefault();
    $('#content').focus();
    $('#content').scrollIntoView({block:'start'});
  });
  document.addEventListener('click',async e=>{
    const b=e.target.closest('button[data-act]');if(!b||b.disabled||!actions.has(b.dataset.act))return;
    try{await actions.get(b.dataset.act)(b.dataset.val||'',b);}catch(err){fail(err);}
  });
  dlg().addEventListener('cancel',e=>{e.preventDefault();close(false);});
  dlg().addEventListener('input',e=>{if(e.target.closest('form')?.dataset.watch==='yes')dirty=true;});
  dlg().addEventListener('submit',async e=>{
    e.preventDefault();if(!formJob||working)return;
    const job=formJob,form=e.target,submit=e.submitter;
    try{working=true;if(submit)submit.disabled=true;$('#dialog-error').textContent='';await job(fields(form),form);}
    catch(err){fail(err);}finally{working=false;if(submit?.isConnected)submit.disabled=false;}
  });
  action('close',()=>close(false));action('discard',()=>close(true));action('keep',()=>{$('#discard').hidden=true;$('#dialog form input,#dialog form textarea,#dialog form button')?.focus();});
}
