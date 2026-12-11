(function(){
const types={request_updates:'My song requests',report_updates:'My reports',idea_updates:'My ideas',new_followers:'New followers',following_reports:'Followed users: reports',following_ideas:'Followed users: ideas',following_favorites:'Followed users: favorites',following_follows:'Followed users: follows',new_songs:'New songs added',songbook_releases:'Songbook releases',admin_releases:'Admin releases',site_announcements:'Site announcements'};
const $=id=>document.getElementById(id),box=$('notifyCategories'),list=$('notifyList');let current='',epoch=0,busy=false,refreshing=false;
Object.entries(types).forEach(([key,label])=>{const row=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.dataset.notify=key;row.append(input,document.createTextNode(label));box.append(row)});
function session(){try{const s=JSON.parse(localStorage.getItem('shopSongbookProfileSessionV2')||'null');return s&&!s.needsReauth&&s.sessionExpires>Date.now()?s:null}catch(_){return null}}
function api(action,extra){const s=session();if(!s) return Promise.reject(Error('Sign in to manage notifications.'));return fetch('https://script.google.com/macros/s/AKfycbx5EPKuoSLjsOj94G1Dufnq1PzZwuNo0cMUQ8ZMMns9fbKO67HFDgHr0zu7lkAAWOPI/exec',{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action,sessionToken:s.sessionToken,...extra})}).then(r=>r.json()).then(r=>{if(!r.success)throw Error(r.message||'Request failed');return r})}
function status(t){$('notifyStatus').textContent=t}
let confirmationTimer=0;
function showConfirmation(message,kind='success'){
 let banner=$('notifyConfirmation');
 if(!banner){
   banner=document.createElement('div');banner.id='notifyConfirmation';
   banner.setAttribute('role','status');banner.setAttribute('aria-live','polite');
   const actions=$('notifySave').parentElement;
   actions.insertAdjacentElement('afterend',banner);
 }
 clearTimeout(confirmationTimer);
 banner.className='profile-status show '+(kind==='error'?'error':'success');
 banner.textContent=(kind==='error'?'!  ':'✓  ')+message;
 confirmationTimer=setTimeout(()=>{banner.className='profile-status';banner.textContent=''},6000);
}

function working(id,on,label){const button=$(id);if(!button)return;if(!button.dataset.idleLabel)button.dataset.idleLabel=button.textContent;button.disabled=on;button.classList.toggle('is-busy',on);button.setAttribute('aria-busy',String(on));button.textContent=on?label:button.dataset.idleLabel}

const controls=$('notifyPreferencesControls'),skeleton=$('notifyPreferencesSkeleton'),retry=$('notifyRetry');
let loadedToken='',loadingToken='',loadingPromise=null;
const preferenceInputs=()=>[$('notifyEmail'),$('notifyInApp'),$('notifyFrequency'),...box.querySelectorAll('[data-notify]')];
function preferenceView(state,message=''){
 const ready=state==='ready';
 skeleton.hidden=state!=='loading';controls.hidden=!ready;
 controls.setAttribute('aria-busy',String(!ready));
 retry.hidden=state!=='error';
 preferenceInputs().forEach(input=>input.disabled=!ready);
 $('notifySave').disabled=!ready||busy;
 status(message);
}
function sessionKey(){const s=session();return s?s.profileId+':'+s.sessionToken:'';}
function paintPreferences(r){
 const p=r&&r.preferences;
 if(!p||typeof p!=='object'||!p.categories||typeof p.categories!=='object'||typeof p.emailEnabled!=='boolean'||typeof p.inAppEnabled!=='boolean'||!['immediate','daily','weekly'].includes(p.frequency))throw Error('Incomplete notification preferences. Please retry.');
 $('notifyEmail').checked=p.emailEnabled;$('notifyInApp').checked=p.inAppEnabled;$('notifyFrequency').value=p.frequency;
 box.querySelectorAll('[data-notify]').forEach(el=>el.checked=p.categories[el.dataset.notify]===true);
}
async function load(manual=false){
 const token=sessionKey();
 if(!token){epoch++;loadedToken='';loadingToken='';loadingPromise=null;preferenceView('error','Sign in to manage notification preferences.');return;}
 if(loadingPromise&&loadingToken===token)return loadingPromise;
 const seq=++epoch;loadedToken='';loadingToken=token;
 preferenceView('loading','');
 const task=(async()=>{
  try{
   const r=await api('getNotificationCenter',{});
   if(seq!==epoch||sessionKey()!==token)return;
   paintPreferences(r);loadedToken=token;preferenceView('ready');
   if(manual)showConfirmation('Notification preferences refreshed successfully.');
  }catch(e){if(seq===epoch&&sessionKey()===token){loadedToken='';preferenceView('error','Could not load saved preferences: '+e.message);}}
  finally{if(seq===epoch){loadingToken='';loadingPromise=null;}}
 })();
 loadingPromise=task;return task;
}
$('notifyRefresh').onclick=()=>load(true);
retry.onclick=()=>load(true);
$('notifySave').onclick=async()=>{
 const token=sessionKey();
 if(busy||!token||loadedToken!==token||controls.hidden)return;
 busy=true;working('notifySave',true,'Saving preferences…');
 const categories={};box.querySelectorAll('[data-notify]').forEach(el=>categories[el.dataset.notify]=el.checked);
 status('Saving…');
 try{
  await api('saveNotificationPreferences',{preferences:{emailEnabled:$('notifyEmail').checked,inAppEnabled:$('notifyInApp').checked,frequency:$('notifyFrequency').value,categories}});
  if(sessionKey()!==token)return;
  status('');showConfirmation('Notification preferences saved successfully.');
 }catch(e){if(sessionKey()===token){status('');showConfirmation('Could not save preferences: '+e.message,'error');}}
 finally{busy=false;working('notifySave',false);$('notifySave').disabled=loadedToken!==sessionKey()||controls.hidden;}
};
function resetPreferences(){epoch++;loadedToken='';loadingToken='';loadingPromise=null;preferenceView('loading','');}
document.getElementById('signOutBtn').addEventListener('click',resetPreferences);
$('profileSettings').addEventListener('toggle',()=>{if($('profileSettings').open)load()});
window.addEventListener('storage',e=>{if(e.key==='shopSongbookProfileSessionV2'){resetPreferences();if($('profileSettings').open)load();}});
preferenceView('loading','');
})();
