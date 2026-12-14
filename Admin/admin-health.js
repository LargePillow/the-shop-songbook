(() => {
'use strict';
const API='https://script.google.com/macros/s/AKfycbx5EPKuoSLjsOj94G1Dufnq1PzZwuNo0cMUQ8ZMMns9fbKO67HFDgHr0zu7lkAAWOPI/exec',SESSION_KEY='shopSongbookProfileSessionV2',TIMEOUT_MS=25000;
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=v=>{if(!v)return '—';const d=new Date(v);return isNaN(d)?String(v):d.toLocaleString()};
const session=()=>{try{const s=JSON.parse(localStorage.getItem(SESSION_KEY)||'null');return s&&!s.needsReauth&&s.sessionToken?s:null;}catch{return null;}};
class TransportError extends Error{constructor(kind){super(kind);this.kind=kind;}}
let data=null,activeTab='health',activeHealthView='storage',bootstrapPromise=null,epoch=0,notificationHealthRequestId=0;
const pendingWrites=new Set(),reads=new Map(),v160Reviews=new Map();
const v160ReviewKinds={diagnostics:{preview:'adminDiagnosticsPreview',commit:'adminDiagnosticsCommit',control:'diagnosticActions',content:'diagnosticRows',loading:'Rebuilding the public catalog cache…',reload:loadDiagnostics}};
let recoveryEntries=[],recoveryPage=0,recoverySequence=0,recoverySaving=false,reconcileSequence=0,reconcilePreviewState=null,reconcileSaving=false;
let auditLoadedAt=0,auditLoadedToken=null,storageHealthAt=0,storageHealthToken=null,storageHealthInFlight=null,storageHealthEpoch=0;
const AUDIT_REUSE_MS=20000,STORAGE_HEALTH_REUSE_MS=15000;
function safeAdminCount(value){const n=typeof value==='number'?value:(typeof value==='string'&&/^\d+$/.test(value.trim())?Number(value.trim()):NaN);return Number.isSafeInteger(n)&&n>=0?n:0;}
function feedback(id,message='',state='',retry){const box=$(id);if(!box)return;box.dataset.state=state;box.textContent=message;if(retry){const b=document.createElement('button');b.type='button';b.className='btn';b.textContent='Retry';b.addEventListener('click',retry);box.append(b);}}
function readMessage(e){return e?.kind==='timeout'?'The request timed out. Try again.':e?.kind==='response'?'The server response could not be verified.':e?.kind==='connection'?'Could not reach the server.':e?.message||'Request failed.';}
function writeUnknown(e){return ['timeout','response','connection','superseded'].includes(e?.kind);}
function writeMessage(e,check){return writeUnknown(e)?'No confirmation was received. The operation may have succeeded. '+check+' before trying again.':e?.message||'Request failed.';}
function requireSuccess(r,message){if(!r?.success){const e=new Error(r?.message||message);e.code=r?.code;throw e;}return r;}
function working(button,on){if(button){button.disabled=!!on;button.setAttribute('aria-busy',String(!!on));}}
function busy(button,on){(typeof button==='string'?$(button):button)?.setAttribute('aria-busy',String(!!on));}
function notice(message,tone=''){const n=$('notice');n.textContent=message;n.className='status show '+tone;}
function beginLoading(surface,label,content){const node=$(surface+'Loading');if(node)node.textContent=label;const target=typeof content==='string'?$(content):content;if(target)busy(target,true);return ()=>{if(node&&node.textContent===label)node.textContent='';if(target)busy(target,false);};}
async function api(action,payload={},signal){
 const identity=session();if(!identity)throw new TransportError('superseded');
 const ctl=new AbortController();let reason='',interrupt;
 const stopped=new Promise((_,reject)=>{interrupt=kind=>{if(reason)return;reason=kind;ctl.abort();reject(new TransportError(kind));};});
 const timer=setTimeout(()=>interrupt('timeout'),TIMEOUT_MS),abort=()=>interrupt('superseded');signal?.addEventListener('abort',abort,{once:true});
 try{const result=await Promise.race([stopped,(async()=>{let r;try{r=await fetch(API,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action,sessionToken:identity.sessionToken,...payload}),signal:ctl.signal,cache:'no-store'});}catch{throw new TransportError('connection');}if(!r.ok)throw new TransportError('response');let body;try{body=await r.json();}catch{throw new TransportError('response');}if(typeof body?.success!=='boolean')throw new TransportError('response');return body;})()]);
 if(signal?.aborted||session()?.sessionToken!==identity.sessionToken)throw new TransportError('superseded');
 if(result.code==='SESSION_REQUIRED'){localStorage.removeItem(SESSION_KEY);gate('Session expired. Sign in on Songbook Profiles.');}
 return result;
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
function invalidateAttentionCache(){} // Overview owns its independent attention cache.
function renderHealth(){$('build').textContent='Build: '+data.health.build+' · Backend admin '+(data.health.adminVersion||'version not reported');$('healthGrid').innerHTML=data.health.sheets.map(s=>`<div class="card health ${s.exists?'':'missing'}"><strong>${esc(s.name)}</strong><div class="meta">${s.exists?safeAdminCount(s.rows)+' records':'Missing sheet'}</div></div>`).join('')}

function invalidateAuditView(){auditLoadedAt=0;auditLoadedToken=null;}

function invalidateAdminAudit(){
  invalidateAuditView();cancelRead('audit');$('auditRows').replaceChildren();if(activeTab==='audit'&&session())loadAudit();}

function loadAudit(force=false){
  const token=session()?.sessionToken;
  if(!token)return;
  if(!force&&auditLoadedToken===token&&Date.now()-auditLoadedAt<AUDIT_REUSE_MS)return Promise.resolve();
  return read('audit','latest',{status:'auditFeedback',content:'auditRows',button:$('loadAudit'),label:'Loading the audit log…',retry:loadAudit,request:signal=>api('adminAudit',{},signal),render:r=>{
  auditLoadedToken=token;auditLoadedAt=Date.now();
  if(r.releaseAuditUnavailable)feedback('auditFeedback','Some patch note audit entries could not be loaded. Other entries are shown below.','error',loadAudit);
  $('auditRows').innerHTML=r.rows.map(x=>`<tr><td>${fmt(x.when)}<div class="meta">${esc(x.admin)}</div></td><td>${esc(x.action)}</td><td>${esc(x.type)} · ${esc(x.id)}</td><td>${esc(x.summary)}</td></tr>`).join('')||'<tr><td colspan="4" class="empty">No admin actions yet.</td></tr>';
}});}

function loadRecoveryPreview(page=0){
  if(recoverySaving||pendingWrites.size)return;
  const prior=reads.get('recovery');if(prior?.key===page)return prior.promise;
  const sequence=++recoverySequence,list=$('recoveryList');
  recoveryEntries=[];list.replaceChildren();
  return read('recovery',page,{status:'recoveryStatus',content:list,label:'Inspecting uncertain ticket history…',retry:()=>loadRecoveryPreview(page),request:signal=>api('adminRecoveryPreview',{page},signal),render:r=>{
    recoveryPage=r.page;recoveryEntries=r.entries||[];
    feedback('recoveryStatus',safeAdminCount(recoveryEntries.length)+' shown of '+safeAdminCount(r.total)+' uncertain changes · Page '+safeAdminCount(recoveryPage+1));
    list.innerHTML=recoveryEntries.map((x,i)=>`<div class="stack-item"><strong>${esc(x.changeId||'Unknown change')}</strong><div class="meta">${esc(x.type||'')} ${esc(x.id||'')} · ${x.safe?'Verified':'Manual review required'}</div><p>${esc(x.reason||'')}</p>${(x.checks||[]).map(c=>`<p class="note">${esc(c.field)}: ${c.privateField?'Private field, cannot auto-verify':c.matches?'Matches current ticket':'Does not match current ticket'}</p>`).join('')}${x.safe?`<button class="btn" data-recover="${i}">Confirm history only</button>`:''}</div>`).join('')||'<p class="empty">No uncertain history entries.</p>';
    list.querySelectorAll('[data-recover]').forEach(b=>b.onclick=()=>{if(sequence===recoverySequence)commitRecovery(recoveryEntries[Number(b.dataset.recover)],sequence,b)});
    if(r.hasOlder){const older=document.createElement('button');older.className='btn';older.textContent='Load older uncertain changes';older.onclick=()=>{if(sequence===recoverySequence)loadRecoveryPreview(recoveryPage+1)};list.append(older);}
  }});
}

async function commitRecovery(item,sequence,button){
  if(sequence!==recoverySequence||!item||!item.safe||recoverySaving||button.disabled||!confirm('Commit verified history for '+item.id+'? This will not change the ticket.'))return;
  recoverySaving=true;pendingWrites.add('recovery');working(button,true);feedback('recoveryStatus');
  const release=beginLoading('recovery','Confirming verified history…','recoveryList');
  let reload=false;
  try{
    const r=await api('adminRecoveryCommit',{changeId:item.changeId,fingerprint:item.fingerprint});requireSuccess(r,'Recovery was not confirmed.');
    notice(r.auditFinalized?'History confirmed. Ticket unchanged.':(r.warning||'History committed; audit finalization needs review.'),r.auditFinalized?'good':'error');
    invalidateAdminAudit();reload=sequence===recoverySequence&&activeTab==='recovery';
    if(!reload)feedback('recoveryStatus');
  }catch(e){
    const message=writeMessage(e,'Preview recovery again and check Audit Log');
    recoverySequence++;$('recoveryList').replaceChildren();recoveryEntries=[];
    feedback('recoveryStatus',message,'error');notice(message,'error');invalidateAdminAudit();
  }finally{
    recoverySaving=false;pendingWrites.delete('recovery');working(button,false);
    try{if(reload)loadRecoveryPreview(0);}finally{release();}
  }
}

function invalidateReconciliation(message){
  reconcileSequence++;reconcilePreviewState=null;cancelRead('reconcile');feedback('reconcileResult',message);
}

function reconciliationIsCurrent(preview){
  return preview===reconcilePreviewState&&preview.sequence===reconcileSequence&&$('reconcileId').value.trim()===preview.payload.changeId;
}

function syncReconciliationButton(){
  const b=$('reconcileConfirm');if(b)working(b,reconcileSaving);
}

function previewReconciliation(){
  const changeId=$('reconcileId').value.trim();
  if(reads.get('reconcile')?.key===changeId)return reads.get('reconcile').promise;
  invalidateReconciliation(changeId?'':'Enter a Change ID.');
  const sequence=reconcileSequence;
  if(!changeId)return;
  return read('reconcile',changeId,{status:'reconcileResult',content:'reconcileResult',button:$('reconcilePreview'),label:'Checking for a missing completion audit…',retry:previewReconciliation,request:signal=>api('adminReconciliationPreview',{changeId},signal),render:r=>{
    const x=r.entry;
    if(!x||x.changeId!==changeId)throw Error('Returned Change ID does not match.');
    const preview=Object.freeze({sequence,payload:Object.freeze({changeId,fingerprint:x.fingerprint})});
    const canConfirm=x.safe&&typeof x.fingerprint==='string'&&!!x.fingerprint;
    reconcilePreviewState=canConfirm?preview:null;
    $('reconcileResult').innerHTML=`<p><strong>${esc(changeId)}</strong> · ${esc(x.id)} · ${esc(x.reason)}</p><p>History states: ${esc(x.states.join(', '))} · Original audit: ${esc(x.originalAuditCount)} · Attempts: ${esc(x.attemptCount)} · Completions: ${esc(x.completionCount)}</p>${canConfirm?'<button class="btn" id="reconcileConfirm">Confirm completion audit only</button>':''}`;
    const b=$('reconcileConfirm');if(b)b.onclick=()=>commitReconciliation(preview);
    syncReconciliationButton();
  }});
}

async function commitReconciliation(preview){
  if(reconcileSaving||!preview||!reconciliationIsCurrent(preview))return;
  const payload=preview.payload;
  if(!confirm('Append the missing completion audit for '+payload.changeId+'? Ticket and history will not change.')||!reconciliationIsCurrent(preview))return;
  reconcileSaving=true;pendingWrites.add('reconcile');syncReconciliationButton();feedback('reconcileWriteStatus');
  const button=$('reconcileConfirm'),release=beginLoading('recovery','Appending the completion audit…','reconcileResult');
  try{
    const r=await api('adminReconciliationCommit',payload);
    if(!r.success)throw Error(r.message||'Reconciliation failed');
    invalidateAdminAudit();feedback('reconcileWriteStatus');notice(r.message||'Completion audit reconciled.','good');
    if(reconciliationIsCurrent(preview))previewReconciliation();
  }catch(e){
    const message=writeMessage(e,'Preview this Change ID again and check Audit Log');feedback('reconcileWriteStatus',message,'error');
    if(reconciliationIsCurrent(preview))invalidateReconciliation('Preview the current Change ID before confirming.');
    invalidateAdminAudit();notice(message,'error');
  }finally{release();reconcileSaving=false;pendingWrites.delete('reconcile');working(button,false);syncReconciliationButton();}
}

function clearHealthCache(){storageHealthEpoch++;storageHealthAt=0;storageHealthToken=null;storageHealthInFlight=null;}

function loadStorageHealth(force=false){
  const token=session()?.sessionToken;
  if(!token||data?.admin?.role==='Moderator')return;
  if(!force&&storageHealthToken===token&&Date.now()-storageHealthAt<STORAGE_HEALTH_REUSE_MS){renderHealth();return Promise.resolve();}
  if(storageHealthInFlight)return storageHealthInFlight;
  const epoch=storageHealthEpoch;
  const release=beginLoading('health','Loading storage health…','healthGrid');
  const promise=(async()=>{
    try{
      const r=requireSuccess(await api('adminStorageHealth',{}),'Storage health unavailable.');
      if(epoch!==storageHealthEpoch||session()?.sessionToken!==token)return;
      if(!r.health||!Array.isArray(r.health.sheets))throw new Error('Incomplete storage health response.');
      data.health=r.health;storageHealthAt=Date.now();storageHealthToken=token;renderHealth();
    }catch(e){if(epoch===storageHealthEpoch&&session()?.sessionToken===token)feedback('healthFeedback',readMessage(e),'error',()=>loadStorageHealth(true));}
    finally{release();if(storageHealthInFlight===promise)storageHealthInFlight=null;}
  })();storageHealthInFlight=promise;return promise;
}

function workerHeartbeatPresentation(item,installed,now){if(!installed)return{label:'Not installed',tone:'worker-failed'};if(!item||!item.lastStartedAt)return{label:'Not recorded',tone:'worker-warning'};const started=Date.parse(item.lastStartedAt),success=Date.parse(item.lastSuccessAt||'');if(item.lastStatus==='failure')return{label:'Failed',tone:'worker-failed'};if(!Number.isFinite(started)||started>now)return{label:'Unknown',tone:'worker-warning'};if(item.lastStatus==='running'&&now-started>900000)return{label:'Stalled',tone:'worker-failed'};if(!Number.isFinite(success)||success>now||now-success>900000)return{label:'Delayed',tone:'worker-warning'};return{label:'Healthy',tone:'worker-healthy'};}

function renderWorkerHeartbeats(container,health){const records=Array.isArray(health.workerHeartbeats)?health.workerHeartbeats:null,installed=health.workers||{},now=Date.now(),heading=document.createElement('h4');heading.textContent='Scheduled worker heartbeats';container.append(heading);if(!records){const note=document.createElement('p');note.className='note';note.textContent='Worker heartbeat details are unavailable in this API response. Check the deployed Diagnostics.gs version.';container.append(note);return;}const grid=document.createElement('div');grid.className='worker-heartbeat-grid';for(const worker of ['email','broadcast']){const item=records.find(x=>x&&x.worker===worker)||null,state=workerHeartbeatPresentation(item,!!installed[worker],now),card=document.createElement('section');card.className='card worker-heartbeat';const head=document.createElement('div');head.className='worker-heartbeat-head';const title=document.createElement('strong');title.textContent=worker==='email'?'Email worker':'Broadcast worker';const badge=document.createElement('span');badge.className='badge '+state.tone;badge.textContent=state.label;head.append(title,badge);card.append(head);const dl=document.createElement('dl');const values=[['Last success',item?.lastSuccessAt?fmt(item.lastSuccessAt):'Not recorded'],['Last started',item?.lastStartedAt?fmt(item.lastStartedAt):'Not recorded'],['Last failure',item?.lastFailureAt?fmt(item.lastFailureAt):'None recorded'],['Duration',item?.lastCompletedAt?safeAdminCount(item.lastDurationMs)+' ms':'Not recorded'],['Consecutive failures',item?safeAdminCount(item.consecutiveFailures):'Not recorded']];for(const [label,value] of values){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=String(value);dl.append(dt,dd);}card.append(dl);grid.append(card);}container.append(grid);const note=document.createElement('p');note.className='note';note.textContent='Healthy means a successful heartbeat within 15 minutes. Worker completion does not confirm an email was sent.';container.append(note);}

function notificationHealthViewCurrent(role,token){
  const current=session();
  if(!current||current.sessionToken!==token||$('app').classList.contains('hidden'))return false;
  if(data?.admin?.role!==role)return false;
  if(role==='Moderator')return activeTab==='notifications';
  return activeTab==='health'&&activeHealthView==='delivery';
}

async function loadNotificationHealth(){
  const button=$('notificationHealthReload'),target=$('notificationHealthResults');
  if(button.disabled)return;
  const role=data?.admin?.role,token=session()?.sessionToken;
  if(!token||!role||!notificationHealthViewCurrent(role,token))return;
  const requestId=++notificationHealthRequestId;
  const isCurrent=()=>requestId===notificationHealthRequestId&&notificationHealthViewCurrent(role,token);
  button.disabled=true;target.textContent='Checking notification delivery health…';
  feedback('notificationHealthFeedback');
  try{
    const r=requireSuccess(await api('adminNotificationHealth',{}),'Could not retrieve notification health.');
    if(!isCurrent())return;
    const h=r.health||{},a=r.audit||{},q=h.queue||{},old=h.olderThan24Hours||{},workers=h.workers||{};
    const lines=[
      ['Email worker',workers.email?'Installed':'Not installed'],
      ['Broadcast worker',workers.broadcast?'Installed':'Not installed'],
      ['Pending emails',q.Pending||0],['Sending (manual review)',q.Sending||0],
      ['Sent',q.Sent||0],['Skipped',q.Skipped||0],['Cancelled',q.Cancelled||0],
      ['Pending over 24 hours',old.pending||0],['Sending over 24 hours',old.sending||0],
      ['Duplicate queue pairs',a.duplicatePairs||0],['Orphaned queue entries',a.orphaned||0],
      ['Unknown queue statuses',a.unknownStatuses||0]
    ];
    target.replaceChildren();
    const grid=document.createElement('div');grid.className='notification-health-metrics';
    lines.forEach(([label,value])=>{const card=document.createElement('div');card.className='card';const heading=document.createElement('strong');heading.textContent=label;const detail=document.createElement('p');detail.textContent=String(value);card.append(heading,detail);grid.appendChild(card);});
    target.appendChild(grid);renderWorkerHeartbeats(target,h);
    const timestamp=document.createElement('p');timestamp.className='note';timestamp.textContent='Checked: '+String(h.checkedAt||'Unknown');target.appendChild(timestamp);
  }catch(e){
    if(isCurrent()){
      target.textContent='Health diagnostics unavailable.';
      feedback('notificationHealthFeedback',writeMessage(e,'Could not retrieve notification health.'),'error');
    }
  }finally{
    if(requestId===notificationHealthRequestId)button.disabled=false;
  }
}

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
  if(surface==='diagnostics'&&activeTab==='health'&&activeHealthView==='diagnostics'&&session()){await spec.reload();feedback(status,msg,mode);}else feedback(status,msg,mode);
}

function loadDiagnostics(){
  if(pendingWrites.has('diagnosticsReview'))return;
  clearV160Review('diagnostics');
  return read('diagnostics','latest',{status:'diagnosticsFeedback',content:'diagnosticRows',button:$('diagnosticRefresh'),label:'Checking diagnostics…',retry:loadDiagnostics,request:signal=>api('adminDiagnostics',{},signal),render:r=>{
    $('diagnosticRows').innerHTML=r.checks.map(check=>`<div class="stack-item"><strong>${esc(check.label)}</strong> <span class="badge">${esc(check.status)}</span><p class="note">${esc(check.detail)}</p></div>`).join('');
  }});
}

function showHealthView(view){
  if(view!=='delivery'&&activeHealthView==='delivery'){notificationHealthRequestId++;$('notificationHealthReload').disabled=false;}
  if(!['storage','delivery','diagnostics'].includes(view))view='storage';
  activeHealthView=view;
  document.querySelectorAll('[data-health-view]').forEach(button=>{
    const selected=button.dataset.healthView===view;
    button.classList.toggle('active',selected);
    button.setAttribute('aria-selected',String(selected));
    button.tabIndex=selected?0:-1;
  });
  document.querySelectorAll('[data-health-panel]').forEach(panel=>{panel.hidden=panel.dataset.healthPanel!==view;});
  if(view==='storage'&&activeTab==='health'&&session()&&data?.admin?.role!=='Moderator')loadStorageHealth();
  if(view==='delivery'&&activeTab==='health'&&session()&&data?.admin?.role!=='Moderator')loadNotificationHealth();
  if(view==='diagnostics'&&session()&&data?.admin?.role!=='Moderator')loadDiagnostics();
}

function setView(view){
 if(!['health','audit','recovery'].includes(view))view='health';
 if(pendingWrites.size||recoverySaving||reconcileSaving){notice('Wait for the current operation to finish.','error');return;}
 if(activeTab!==view){if(activeTab==='recovery'){cancelRead('recovery');invalidateReconciliation('');}if(activeTab==='audit')cancelRead('audit');activeTab=view;}
   const labels={health:['System Overview','Monitor storage, workers, and system diagnostics.'],audit:['Audit Log','Review administrative activity and recorded changes.'],recovery:['History Recovery','Review uncertain history changes and recovery options.']};
   const heading=document.querySelector('#app header.top h1'),subtitle=document.querySelector('#app header.top h1 + p');
   if(heading)heading.textContent=labels[view][0];
   if(subtitle)subtitle.textContent=labels[view][1];
   document.title=labels[view][0]+' | Songbook Admin';
   if(location.hash!=='#'+view)history.replaceState(null,'',location.pathname+location.search+'#'+view);
   const sidebar=$('adminSidebar');
   if(sidebar){for(const a of sidebar.querySelectorAll('nav a[href]')){
    const u=new URL(a.getAttribute('href'),location.href);
    const selected=u.pathname.split('/').pop()==='health.html'&&u.hash==='#'+view;
    a.classList.toggle('active',selected);
    if(selected){a.setAttribute('aria-current','page');const group=a.closest('details.nav-group');if(group)group.open=true;}
    else a.removeAttribute('aria-current');
   }}
 document.querySelectorAll('[data-health-module-view]').forEach(b=>{const on=b.dataset.healthModuleView===view;b.classList.toggle('active',on);b.setAttribute('aria-selected',String(on));});
 document.querySelectorAll('[data-health-module]').forEach(panel=>panel.hidden=panel.dataset.healthModule!==view);
 if(!data?.admin)return;
 if(view==='health')showHealthView(activeHealthView);
 if(view==='audit')loadAudit();
 if(view==='recovery')loadRecoveryPreview(0);
}
async function bootstrap(){
 if(pendingWrites.size||recoverySaving||reconcileSaving)return;
 const seq=++epoch;for(const slot of [...reads.keys()])cancelRead(slot);data=null;clearHealthCache();invalidateAuditView();
 if(!session()){gate('Sign in on Songbook Profiles before opening System Health.');return;}
 gate('Verifying Administrator access…');bootstrapPromise=(async()=>{try{
  const access=requireSuccess(await api('adminSidebarAccess'),'Admin authorization unavailable.');if(seq!==epoch)return;
  if(!['Owner','Administrator'].includes(access.admin?.role)){gate('Administrator access required for System Health.');return;}
  data={admin:access.admin,health:{build:'Not loaded',adminVersion:'Not loaded',sheets:[]}};
  $('adminRole').textContent=access.admin.role;show();setView(location.hash.slice(1)||'health');
 }catch(e){if(seq===epoch)gate('System Health unavailable: '+readMessage(e));}finally{bootstrapPromise=null;}})();return bootstrapPromise;
}
$('retry').addEventListener('click',bootstrap);
$('refresh').addEventListener('click',()=>{if(activeTab==='health'){if(activeHealthView==='storage')loadStorageHealth(true);else if(activeHealthView==='delivery')loadNotificationHealth();else loadDiagnostics();}else if(activeTab==='audit')loadAudit(true);else loadRecoveryPreview(0);});
$('loadAudit').addEventListener('click',()=>loadAudit(true));
$('recoveryRefresh').addEventListener('click',()=>loadRecoveryPreview(0));
$('reconcileId').addEventListener('input',()=>invalidateReconciliation('Preview the current Change ID before confirming.'));
$('reconcilePreview').addEventListener('click',previewReconciliation);
$('notificationHealthReload').addEventListener('click',loadNotificationHealth);
$('diagnosticRefresh').addEventListener('click',loadDiagnostics);
$('diagnosticPreview').addEventListener('click',()=>previewV160('diagnostics',{},'Validating catalog for rebuild…',r=>`Rebuild and verify the public catalog cache for ${r.count} songs. This will not modify catalog or request rows.`));
$('diagnosticsConfirm').addEventListener('click',()=>commitV160('diagnostics'));
$('diagnosticsCancel').addEventListener('click',()=>{clearV160Review('diagnostics');feedback('diagnosticsWriteFeedback','Review canceled. No changes saved.');});
$('reconcilePreview').disabled=false;
document.querySelectorAll('[data-health-module-view]').forEach(b=>b.addEventListener('click',()=>{setView(b.dataset.healthModuleView);if(activeTab===b.dataset.healthModuleView)history.replaceState(null,'','#'+activeTab);}));
document.querySelectorAll('[data-health-panel]').forEach(p=>p.hidden=p.dataset.healthPanel!=='storage');
document.querySelectorAll('[data-health-view="storage"],[data-health-view="delivery"],[data-health-view="diagnostics"]').forEach(b=>b.addEventListener('click',()=>showHealthView(b.dataset.healthView)));
window.addEventListener('hashchange',()=>setView(location.hash.slice(1)));
window.addEventListener('storage',e=>{if(e.key===SESSION_KEY){if(pendingWrites.size||recoverySaving||reconcileSaving)return;bootstrap();}});
window.addEventListener('beforeunload',e=>{if(pendingWrites.size||recoverySaving||reconcileSaving){e.preventDefault();e.returnValue='';}});
const toggle=$('adminMobileMenu'),backdrop=$('adminNavBackdrop');
function closeNav(){document.body.classList.remove('admin-nav-open');document.documentElement.classList.remove('admin-mobile-menu-open');toggle.setAttribute('aria-expanded','false');backdrop.hidden=true;}
toggle.addEventListener('click',()=>{const open=toggle.getAttribute('aria-expanded')!=='true';document.body.classList.toggle('admin-nav-open',open);document.documentElement.classList.toggle('admin-mobile-menu-open',open);toggle.setAttribute('aria-expanded',String(open));backdrop.hidden=!open;});
backdrop.addEventListener('click',closeNav);document.addEventListener('keydown',e=>{if(e.key==='Escape')closeNav();});
bootstrap();
})();
