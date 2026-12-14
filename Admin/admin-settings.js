(() => {
'use strict';
const API='https://script.google.com/macros/s/AKfycbx5EPKuoSLjsOj94G1Dufnq1PzZwuNo0cMUQ8ZMMns9fbKO67HFDgHr0zu7lkAAWOPI/exec',SESSION_KEY='shopSongbookProfileSessionV2',TIMEOUT_MS=25000;
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const session=()=>{try{const s=JSON.parse(localStorage.getItem(SESSION_KEY)||'null');return s&&!s.needsReauth&&s.sessionToken?s:null;}catch{return null;}};
class TransportError extends Error{constructor(kind){super(kind);this.kind=kind;}}
let data=null,activeTab='settings',epoch=0,bootstrapPromise=null,noticeTimer=null;
const pendingWrites=new Set(),v160Reviews=new Map(),reads=new Map();
function feedback(id,message='',state='',retry){const box=$(id);if(!box)return;box.dataset.state=state;box.textContent=message;if(retry){const b=document.createElement('button');b.type='button';b.className='btn';b.textContent='Retry';b.addEventListener('click',retry);box.append(b);}}
function readMessage(e){return e?.kind==='timeout'?'The request timed out. Try again.':e?.kind==='response'?'The server response could not be verified.':e?.kind==='connection'?'Could not reach the server.':e?.message||'Request failed.';}
function writeUnknown(e){return ['timeout','response','connection','superseded'].includes(e?.kind);}
function writeMessage(e,check){return writeUnknown(e)?'No confirmation was received. The change may have been applied. '+check+' before trying again.':e?.message||'Request failed.';}
function requireSuccess(r,message){if(!r?.success){const e=new Error(r?.message||message);e.code=r?.code;throw e;}return r;}
function working(button,on){if(button){button.disabled=!!on;button.setAttribute('aria-busy',String(!!on));}}
function busy(target,on){(typeof target==='string'?$(target):target)?.setAttribute('aria-busy',String(!!on));}
function notice(message,tone=''){const n=$('notice');clearTimeout(noticeTimer);n.textContent=message;n.className='status show '+tone;noticeTimer=setTimeout(()=>{n.className='status';n.textContent='';},5000);}
function beginLoading(surface,label,content){const el=$(surface+'Loading');if(el)el.textContent=label;const target=typeof content==='string'?$(content):content;if(target)busy(target,true);return ()=>{if(el&&el.textContent===label)el.textContent='';if(target)busy(target,false);};}
async function api(action,payload={},signal){
 const identity=session();if(!identity)throw new TransportError('superseded');
 const ctl=new AbortController();let reason='',interrupt;
 const stopped=new Promise((_,reject)=>{interrupt=kind=>{if(reason)return;reason=kind;ctl.abort();reject(new TransportError(kind));};});
 const timer=setTimeout(()=>interrupt('timeout'),TIMEOUT_MS),abort=()=>interrupt('superseded');signal?.addEventListener('abort',abort,{once:true});
 try{const result=await Promise.race([stopped,(async()=>{let r;try{r=await fetch(API,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action,sessionToken:identity.sessionToken,...payload}),signal:ctl.signal,cache:'no-store'});}catch{throw new TransportError('connection');}if(!r.ok)throw new TransportError('response');let body;try{body=await r.json();}catch{throw new TransportError('response');}if(typeof body?.success!=='boolean')throw new TransportError('response');return body;})()]);
 if(signal?.aborted||session()?.sessionToken!==identity.sessionToken)throw new TransportError('superseded');return result;
 }catch(e){throw new TransportError(reason||e.kind||(e instanceof SyntaxError?'response':'connection'));}
 finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
function cancelRead(slot){const job=reads.get(slot);if(job){reads.delete(slot);job.controller.abort();job.stop();}}
function read(slot,key,{surface=slot,status,content,label,button,retry,request,render,fail}){
 if(reads.get(slot)?.key===key)return reads.get(slot).promise;
 cancelRead(slot);const controller=new AbortController(),token=session()?.sessionToken,release=beginLoading(surface,label,content);
 const job={key,controller,stop:()=>{release();working(button,false);}};reads.set(slot,job);working(button,true);feedback(status);
 const current=()=>reads.get(slot)===job&&session()?.sessionToken===token;
 job.promise=(async()=>{try{const result=await request(controller.signal);if(current()){requireSuccess(result,'Unable to load data.');await render(result);}}catch(e){if(current()&&e.kind!=='superseded'){fail?.();feedback(status,readMessage(e),'error',retry);}}finally{if(reads.get(slot)===job){reads.delete(slot);job.stop();}}})();return job.promise;
}
function gate(message){$('app').classList.add('hidden');$('gate').hidden=false;feedback('gateText',message);}
function show(){ $('gate').hidden=true;$('app').classList.remove('hidden'); }
function invalidateAdminAudit(){} // Audit data is retrieved afresh on the separate System Health page.
const v160ReviewKinds={settings:{preview:'adminSettingsPreview',commit:'adminSettingsCommit',control:'settingControls',content:'settingsRows',loading:'Saving site setting…',reload:loadSettings},roles:{preview:'adminRolesPreview',commit:'adminRolesCommit',control:'roleControls',content:'roleRows',loading:'Saving access role…',reload:loadRoles}};
function clearV160Review(surface){
  cancelRead(surface+'Review');v160Reviews.delete(surface);
  $(surface+'ReviewText').textContent='';$(surface+'ReviewPanel').hidden=true;
}

function previewV160(surface,payload,label,summary){
  if(pendingWrites.has(surface+'Review'))return;
  const spec=v160ReviewKinds[surface],status=surface+'WriteFeedback';clearV160Review(surface);feedback(status);
  return read(surface+'Review',JSON.stringify(payload),{surface,status,content:spec.control,label,request:signal=>api(spec.preview,payload,signal),render:r=>{
    if(!r.review||!r.review.fingerprint||!Number.isSafeInteger(r.review.expires))throw new Error('The server did not return a usable review.');
    v160Reviews.set(surface,{payload,...r.review});$(surface+'ReviewText').textContent=summary(r);
    $(surface+'ReviewPanel').hidden=false;$(surface+'Confirm').focus();
  }});
}

async function commitV160(surface){
  const spec=v160ReviewKinds[surface],review=v160Reviews.get(surface),key=surface+'Review',status=surface+'WriteFeedback';
  if(!review||pendingWrites.has(key))return;
  clearV160Review(surface);cancelRead(surface);pendingWrites.add(key);$(spec.control).disabled=true;
  const stop=beginLoading(surface,spec.loading,spec.content);feedback(status);
  let msg='',mode='';
  try{
    const r=await api(spec.commit,{...review.payload,expires:review.expires,fingerprint:review.fingerprint,confirmed:true});
    msg=[r.message,r.warning].filter(Boolean).join(' ')||'The operation was not confirmed.';
    mode=r.success&&!r.warning?'good':'error';invalidateAdminAudit();
  }catch(e){msg=writeMessage(e,'Refresh this section and verify the result');mode='error';if(writeUnknown(e))invalidateAdminAudit();}
  finally{stop();pendingWrites.delete(key);$(spec.control).disabled=false;}
  if(activeTab===surface&&session()){await spec.reload();feedback(status,msg,mode);}else feedback(status,msg,mode);
}

function loadSettings(){
  if(pendingWrites.has('settingsReview'))return;
  clearV160Review('settings');
  return read('settings','latest',{status:'settingsFeedback',content:'settingsRows',label:'Loading site settings…',retry:loadSettings,request:signal=>api('adminSiteSettings',{},signal),fail:()=>$('settingsRows').replaceChildren(),render:r=>{
    $('settingsRows').innerHTML=r.items.map(item=>`<div class="stack-item"><label for="switch-${esc(item.key)}"><strong>${esc(item.label)}</strong></label><p class="note">${esc(item.help)} · ${esc(item.source)}</p>${item.editable?`<div class="actions"><select id="switch-${esc(item.key)}"><option value="true" ${item.enabled?'selected':''}>Enabled</option><option value="false" ${!item.enabled?'selected':''}>Disabled</option></select> <button class="btn" type="button" data-preview-switch="${esc(item.key)}">Preview change</button></div>`:'<p class="note">Read-only until the source is fixed.</p>'}</div>`).join('');
    $('settingsRows').querySelectorAll('select').forEach(select=>select.onchange=()=>clearV160Review('settings'));
    $('settingsRows').querySelectorAll('[data-preview-switch]').forEach(b=>b.onclick=()=>{
      const key=b.dataset.previewSwitch;return previewV160('settings',{key,enabled:$('switch-'+key).value==='true'},'Previewing setting…',r=>`${r.label}: ${r.before?'Enabled':'Disabled'} → ${r.after?'Enabled':'Disabled'}. Review before confirming.`);
    });
  }});
}

function loadRoles(){
  if(pendingWrites.has('rolesReview'))return;
  clearV160Review('roles');
  return read('roles','latest',{status:'rolesFeedback',content:'roleRows',label:'Loading access roles…',retry:loadRoles,request:signal=>api('adminRoles',{},signal),render:r=>{
    $('roleRows').innerHTML=r.roles.map(row=>`<div class="stack-item"><strong>${esc(row.name)}</strong> <span class="badge">${esc(row.role)}</span><p class="note">${esc(row.profileId)} · ${row.active?'Active':'Inactive / unavailable'} · ${row.managed?'Managed here':'Configured in Apps Script'}</p>${row.managed?`<button type="button" class="btn" data-role-target="${esc(row.profileId)}" data-role-value="${esc(row.role)}">Select profile</button>`:''}</div>`).join('');
    $('roleRows').querySelectorAll('[data-role-target]').forEach(b=>b.onclick=()=>{
      if(pendingWrites.has('rolesReview'))return;
      clearV160Review('roles');$('roleProfile').value=b.dataset.roleTarget;$('roleValue').value=b.dataset.roleValue;$('roleValue').focus();
    });
  }});
}

function loadOtherSettings(){return read('otherSettings','latest',{surface:'settings',status:'otherSettingsFeedback',content:'otherSettingsRows',label:'Loading spreadsheet settings…',button:$('loadOtherSettings'),retry:loadOtherSettings,request:signal=>api('adminReadSettings',{},signal),render:r=>{
 $('otherSettingsRows').innerHTML=(r.settings||[]).map(x=>`<div class="stack-item"><strong>${esc(x.name)}</strong> <span class="badge">${esc(x.value)}</span><div class="meta">${esc(x.category)} · ${esc(x.description)}</div></div>`).join('')||'<p class="note">No other settings found.</p>';
 }});}
function switchView(name){
 if(!['settings','roles'].includes(name))name='settings';
 if(pendingWrites.size){notice('Wait for the current save to finish.','error');return;}
 if(name!==activeTab){cancelRead(activeTab);clearV160Review(activeTab);activeTab=name;}
 document.querySelectorAll('[data-settings-view]').forEach(b=>{const on=b.dataset.settingsView===name;b.classList.toggle('active',on);b.setAttribute('aria-selected',String(on));});
 document.querySelectorAll('[data-settings-module]').forEach(p=>p.hidden=p.dataset.settingsModule!==name);
 const titles={settings:['Site Settings','Configure Songbook settings and administrative controls.'],roles:['Access Roles','Manage profile grants and role permissions.']};
 const heading=document.querySelector('#app header.top h1'),subtitle=document.querySelector('#app header.top h1 + p');if(heading)heading.textContent=titles[name][0];if(subtitle)subtitle.textContent=titles[name][1];document.title=titles[name][0]+' | Songbook Admin';
 if(location.hash!=='#'+name)history.replaceState(null,'',location.pathname+location.search+'#'+name);
 const sidebar=$('adminSidebar');if(sidebar)for(const link of sidebar.querySelectorAll('nav a[href]')){const u=new URL(link.getAttribute('href'),location.href),active=u.pathname.split('/').pop()==='settings.html'&&u.hash==='#'+name;link.classList.toggle('active',active);if(active){link.setAttribute('aria-current','page');const group=link.closest('details.nav-group');if(group)group.open=true;}else link.removeAttribute('aria-current');}

 if(name==='roles'){
  const allowed=data?.admin?.role==='Owner';
  const roleForm=$('roleForm'),permissionEditor=$('permissionEditor');
  roleForm.hidden=!allowed;permissionEditor.hidden=!allowed;
  const roleMessage=$('rolesWriteFeedback');
  if(!allowed){roleMessage.textContent='Only Owners can manage access roles. Your current role is '+(data?.admin?.role||'unverified')+'.';}
  else{roleMessage.textContent='';loadRoles();permissionLoad();}
 }else if(data?.admin)loadSettings();
}
async function bootstrap(){
 if(pendingWrites.size)return;const seq=++epoch;for(const slot of [...reads.keys()])cancelRead(slot);data=null;v160Reviews.clear();
 if(!session()){gate('Sign in on Songbook Profiles before opening Settings & Access.');return;}
 gate('Checking Admin access…');bootstrapPromise=(async()=>{try{
  const r=requireSuccess(await api('adminSidebarAccess'),'Admin access could not be verified.');if(seq!==epoch)return;
  if(!['Owner','Administrator'].includes(r.admin?.role)){gate('Administrator access required.');return;}
  data={admin:r.admin};$('adminRole').textContent=r.admin.role;show();
  const roleNav=document.querySelector('a[href="settings.html#roles"]');if(roleNav)roleNav.hidden=false;const roleTab=document.querySelector('[data-settings-view="roles"]');if(roleTab)roleTab.hidden=false;
  const requested=location.hash.slice(1);switchView(requested==='roles'?'roles':'settings');
 }catch(e){if(seq===epoch)gate('Settings unavailable: '+readMessage(e));}finally{bootstrapPromise=null;}})();return bootstrapPromise;
}
$('retry').addEventListener('click',bootstrap);
$('refresh').addEventListener('click',()=>{if(pendingWrites.size){notice('Wait for the current save to finish.','error');return;}activeTab==='settings'?loadSettings():loadRoles();});
$('loadOtherSettings').addEventListener('click',loadOtherSettings);
for(const surface of ['settings','roles']){
 $(surface+'Confirm').addEventListener('click',()=>commitV160(surface));
 $(surface+'Cancel').addEventListener('click',()=>{clearV160Review(surface);feedback(surface+'WriteFeedback','Review canceled. No change saved.');});
}
$('roleForm').addEventListener('submit',e=>{e.preventDefault();if(data?.admin?.role!=='Owner')return;return previewV160('roles',{profileId:$('roleProfile').value.trim().toUpperCase(),role:$('roleValue').value},'Previewing access change…',r=>`${r.name} (${r.profileId}): ${r.before} → ${r.after}. Confirm only if this is the intended account.`);});
$('roleForm').addEventListener('input',()=>clearV160Review('roles'));

// Owner-only granular permission editor. Existing role grant editor remains intact.
let permissionSnapshot=null,permissionReview=null,permissionBusy=false;
const permissionLabels={view:'View',edit:'Edit',manage:'Manage',moderate:'Moderate',publish:'Publish',delete:'Delete',commit:'Commit'};
function permissionStatus(message){$('permissionStatus').textContent=message;}
function clearPermissionReview(){permissionReview=null;$('permissionReview').hidden=true;}
function permissionValues(){const result={};document.querySelectorAll('#permissionGroups input[data-permission]').forEach(x=>result[x.dataset.permission]=x.checked);return result;}
function permissionRender(){
 if(!permissionSnapshot)return;
 const role=$('permissionRole').value,values=permissionSnapshot.matrix[role],root=$('permissionGroups');root.replaceChildren();
 const groups={};for(const key of permissionSnapshot.keys){const group=key.split('.')[0];(groups[group]??=[]).push(key);}
 for(const [group,keys] of Object.entries(groups)){
  const box=document.createElement('fieldset'),legend=document.createElement('legend');legend.textContent=group.replace(/(^|\s)\w/g,x=>x.toUpperCase());box.append(legend);
  for(const key of keys){const label=document.createElement('label'),text=document.createElement('span'),input=document.createElement('input');
   text.textContent=key.split('.')[1].replace(/(^|\s)\w/g,x=>x.toUpperCase());input.type='checkbox';input.dataset.permission=key;input.checked=values[key]===true;
   if(role==='Moderator'&&!key.startsWith('notifications.')){input.disabled=true;input.title='Existing Moderator route access is limited to notifications.';}
   input.addEventListener('change',()=>{clearPermissionReview();permissionStatus('Unsaved permission changes.');});label.append(text,input);box.append(label);
  }root.append(box);
 }
 clearPermissionReview();permissionStatus('Permissions loaded. Changes require preview and confirmation.');
}
async function permissionLoad(){if(data?.admin?.role!=='Owner')return;clearPermissionReview();permissionStatus('Loading permissions…');try{
 const response=requireSuccess(await api('adminPermissions'),'Unable to load permissions.');permissionSnapshot=response;permissionRender();
 }catch(e){permissionSnapshot=null;$('permissionGroups').replaceChildren();permissionStatus('Permission loading failed: '+readMessage(e));}}
async function permissionPreviewSave(commit){
 if(permissionBusy||!permissionSnapshot||data?.admin?.role!=='Owner')return;
 const role=$('permissionRole').value,permissions=permissionValues();permissionBusy=true;
 try{
  if(commit&&(!permissionReview||permissionReview.role!==role||JSON.stringify(permissionReview.permissions)!==JSON.stringify(permissions)))throw Error('Preview changes again.');
  const payload={role,permissions,revision:permissionSnapshot.revision};
  if(commit){payload.expires=permissionReview.review.expires;payload.fingerprint=permissionReview.review.fingerprint;payload.confirmed=true;}
  const response=requireSuccess(await api(commit?'adminPermissionsCommit':'adminPermissionsPreview',payload),commit?'Save failed.':'Preview failed.');
  if(commit){clearPermissionReview();permissionStatus(response.message||'Permissions saved.');await permissionLoad();}
  else if(response.unchanged){clearPermissionReview();permissionStatus(response.message||'No changes.');}
  else{permissionReview={role,permissions:{...permissions},review:response.review};$('permissionChanges').replaceChildren();for(const change of response.changes){const row=document.createElement('p');row.textContent=change.permission+': '+(change.before?'On':'Off')+' → '+(change.after?'On':'Off');$('permissionChanges').append(row);}$('permissionReview').hidden=false;permissionStatus('Review changes before saving.');}
 }catch(e){clearPermissionReview();permissionStatus(readMessage(e));}finally{permissionBusy=false;}
}
$('permissionRole').addEventListener('change',permissionRender);
$('permissionReload').addEventListener('click',permissionLoad);
$('permissionReset').addEventListener('click',permissionRender);
$('permissionPreview').addEventListener('click',()=>permissionPreviewSave(false));
$('permissionCommit').addEventListener('click',()=>permissionPreviewSave(true));
$('permissionCancel').addEventListener('click',()=>{clearPermissionReview();permissionStatus('Review canceled. No changes saved.');});

document.querySelectorAll('[data-settings-view]').forEach(b=>b.addEventListener('click',()=>{switchView(b.dataset.settingsView);if(activeTab===b.dataset.settingsView)history.replaceState(null,'','#'+activeTab);}));
window.addEventListener('hashchange',()=>switchView(location.hash.slice(1)));
window.addEventListener('storage',e=>{if(e.key===SESSION_KEY){if(pendingWrites.size)return;bootstrap();}});
window.addEventListener('beforeunload',e=>{if(pendingWrites.size){e.preventDefault();e.returnValue='';}});
const toggle=$('adminMobileMenu'),backdrop=$('adminNavBackdrop');function closeNav(){document.body.classList.remove('admin-nav-open');document.documentElement.classList.remove('admin-mobile-menu-open');toggle.setAttribute('aria-expanded','false');backdrop.hidden=true;}
toggle.addEventListener('click',()=>{const open=toggle.getAttribute('aria-expanded')!=='true';document.body.classList.toggle('admin-nav-open',open);document.documentElement.classList.toggle('admin-mobile-menu-open',open);toggle.setAttribute('aria-expanded',String(open));backdrop.hidden=!open;});backdrop.addEventListener('click',closeNav);document.addEventListener('keydown',e=>{if(e.key==='Escape')closeNav();});
bootstrap();
})();
