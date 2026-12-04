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

function paint(r){const p=r.preferences;$('notifyEmail').checked=p.emailEnabled;$('notifyInApp').checked=p.inAppEnabled;$('notifyFrequency').value=p.frequency;box.querySelectorAll('[data-notify]').forEach(el=>el.checked=p.categories[el.dataset.notify]===true);list.replaceChildren();if(!r.items.length){const empty=document.createElement('p');empty.className='helper';empty.textContent='No notifications yet.';list.append(empty)}r.items.forEach(item=>{const row=document.createElement('div');row.className='notify-item';const strong=document.createElement('strong');strong.textContent=item.title+(item.read?'':' • New');const p=document.createElement('p');p.textContent=item.message;row.append(strong,p);if(item.link&&/^(?:index|notes|profiles|requests|feedback|added)\.html(?:[?#][A-Za-z0-9_=&%-]*)?$/.test(item.link)){const a=document.createElement('a');a.href=item.link;a.textContent='View';row.append(a)}for(const [dismiss,label] of [[false,'Mark read'],[true,'Dismiss']]){const btn=document.createElement('button');btn.type='button';btn.className='profile-btn';btn.textContent=label;btn.onclick=()=>api('markNotificationRead',{notificationId:item.id,dismiss}).then(load).catch(e=>status(e.message));row.append(btn)}list.append(row)})}
async function load(manual=false){if(refreshing)return;refreshing=true;working('notifyRefresh',true,'Refreshing…');const s=session();if(!s){current='';list.replaceChildren();status('Sign in to view notifications.');working('notifyRefresh',false);refreshing=false;return}const token=s.profileId+':'+s.sessionToken,seq=++epoch;current=token;status('Loading notifications…');try{const r=await api('getNotificationCenter',{});if(seq!==epoch||!session()||session().profileId+':'+session().sessionToken!==token)return;paint(r);status('');if(manual)showConfirmation('Notifications refreshed successfully.')}catch(e){if(seq===epoch){status('');showConfirmation(e.message,'error')}}finally{working('notifyRefresh',false);refreshing=false}}
$('notifyRefresh').onclick=()=>load(true);
$('notifySave').onclick=async()=>{if(busy)return;busy=true;working('notifySave',true,'Saving preferences…');const categories={};box.querySelectorAll('[data-notify]').forEach(el=>categories[el.dataset.notify]=el.checked);status('Saving…');try{await api('saveNotificationPreferences',{preferences:{emailEnabled:$('notifyEmail').checked,inAppEnabled:$('notifyInApp').checked,frequency:$('notifyFrequency').value,categories}});status('');showConfirmation('Notification preferences saved successfully.');}catch(e){status('');showConfirmation('Could not save preferences: '+e.message,'error')}finally{busy=false;working('notifySave',false)}};
document.getElementById('signOutBtn').addEventListener('click',()=>{epoch++;list.replaceChildren();status('')});
$('profileSettings').addEventListener('toggle',()=>{if($('profileSettings').open)load()});window.addEventListener('storage',e=>{if(e.key==='shopSongbookProfileSessionV2'){epoch++;load()}});
})();
