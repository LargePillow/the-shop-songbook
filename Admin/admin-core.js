const API='https://script.google.com/macros/s/AKfycbx5EPKuoSLjsOj94G1Dufnq1PzZwuNo0cMUQ8ZMMns9fbKO67HFDgHr0zu7lkAAWOPI/exec',SESSION_KEY='shopSongbookProfileSessionV2';let data=null,selectedTicket='',selectedRequest='',selectedProfile='';const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),fmt=v=>{if(!v)return'—';const d=new Date(v);return isNaN(d)?esc(v):d.toLocaleString()},session=()=>{try{const s=JSON.parse(localStorage.getItem(SESSION_KEY)||'null');return s&&!s.needsReauth&&s.sessionToken?s:null}catch(_){return null}};
const TIMEOUT_MS=25000;
class TransportError extends Error{constructor(kind){super(kind);this.kind=kind}}
async function api(action,payload={},readSignal){
  const s=session(),controller=new AbortController();let reason,stop;
  const interrupted=new Promise((_,reject)=>{stop=kind=>{if(reason)return;reason=kind;controller.abort();reject(new TransportError(kind));}});
  const supersede=()=>stop('superseded');
  if(readSignal?.aborted)throw new TransportError('superseded');
  readSignal?.addEventListener('abort',supersede,{once:true});
  const timer=setTimeout(()=>stop('timeout'),TIMEOUT_MS);
  try{
    const result=await Promise.race([interrupted,(async()=>{
      const r=await fetch(API,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action,sessionToken:s?s.sessionToken:'',...payload}),signal:controller.signal,cache:'no-store'});
      if(r.ok===false)throw new TransportError('response');
      let result;try{result=await r.json();}catch{throw new TransportError('response');}
      if(typeof result?.success!=='boolean')throw new TransportError('response');
      return result;
    })()]);
    if(readSignal?.aborted||(session()?.sessionToken||'')!==(s?.sessionToken||''))throw new TransportError('superseded');
    if(result.code==='SESSION_REQUIRED')expireSession();
    return result;
  }catch(e){throw new TransportError(reason||e.kind||(e instanceof SyntaxError?'response':'connection'));}
  finally{clearTimeout(timer);readSignal?.removeEventListener('abort',supersede);}
}
function busy(target,on){(typeof target==='string'?$(target):target)?.setAttribute?.('aria-busy',String(on));}
function working(button,on){if(!button)return;button.disabled=on;busy(button,on);}
const dialogs=['globalSearchDialog','profileDialog','catalogDialog'];
const loadingJobs=new Set(),busyContent=new Map();
let displayedLoading;
function syncLoading(){
  const surface=$('app').classList.contains('hidden')?'gate':dialogs.find(id=>$(id).open)||activeTab;
  // Latest operation on the visible surface wins; an older pending job resumes when it finishes.
  let latest;for(const job of loadingJobs)if(job.surface===surface)latest=job;
  const next=latest&&$(surface+'Loading');
  if(displayedLoading&&displayedLoading!==next)displayedLoading.textContent='';
  if(next&&next.textContent!==latest.label)next.textContent=latest.label;
  displayedLoading=next;
}
function beginLoading(surface,label,content){
  const target=typeof content==='string'?$(content):content,job={surface,label};
  if(target){
    const count=busyContent.get(target)||0;
    busyContent.set(target,count+1);if(!count)busy(target,true);
  }
  loadingJobs.add(job);syncLoading();
  return ()=>{
    if(!loadingJobs.delete(job))return;
    if(target){
      const count=busyContent.get(target)-1;
      if(count)busyContent.set(target,count);
      else{busyContent.delete(target);busy(target,false);}
    }
    syncLoading();
  };
}
function expireSession(){
  invalidateAuditView();
  invalidateAttentionCache();
  clearHealthCache();
  clearAdminSectionCache();
  adminFullDataLoaded=false;
  clearStagedAdminGate();
  notificationHealthRequestId++;
  $('notificationHealthReload').disabled=false;
  localStorage.removeItem(SESSION_KEY);
  clearAnalyticsReuse();
  clearCatalogPageCache();
  $('app').classList.add('hidden');$('gate').classList.remove('hidden');
  bootstrapController?.abort();
  cancelGlobalSearch();discardCatalogEditor();if(activeTab==='releases')leaveReleaseNotes();for(const surface of Object.keys(v160ReviewKinds))clearV160Review(surface);visibleNotifications=[];$('notificationList').replaceChildren();$('notificationCount').textContent='';
  for(const slot of scheduledReads.keys())cancelScheduledRead(slot);
  for(const slot of reads.keys())cancelRead(slot);
  for(const id of dialogs)if($(id).open)$(id).close();
  syncLoading();feedback('gateText','Your session expired. Sign in again on Profiles.');
}
function feedback(id,message='',state='',retry){
  const box=$(id);if(!box)return;
  box.dataset.state=state;box.textContent=message;
  if(retry){const b=document.createElement('button');b.type='button';b.className='btn';b.textContent='Retry';b.onclick=retry;box.append(b);}
}
function readMessage(e){return e.kind==='timeout'?'The request timed out. Try again.':e.kind==='response'?'The server did not return a usable response. Try again.':e.kind==='connection'?'Could not reach the server. Check your connection and try again.':e.message||'Try again.';}
function writeUnknown(e){return ['timeout','response','connection','superseded'].includes(e.kind);}
function writeMessage(e,check){return writeUnknown(e)?`${e.kind==='timeout'?'The response timed out.':'No confirmation was received.'} The change may have been applied. ${check} before trying again.`:e.message;}
function requireRecord(r,name,matches){requireSuccess(r,'The server rejected the save.');if(!matches(r[name]))throw new TransportError('response');return r[name];}
function requireSuccess(r,fallback){if(!r.success){const e=Error(r.message||fallback);e.code=r.code;throw e;}return r;}
const reads=new Map(),scheduledReads=new Map(),readSurfaces={history:'tickets',reconcile:'recovery',search:'globalSearchDialog'};
function cancelScheduledRead(slot){
  const job=scheduledReads.get(slot);if(!job)return;
  scheduledReads.delete(slot);clearTimeout(job.timer);job.stop();
}
function scheduleRead(slot,delay,label,content,request){
  const stop=beginLoading(readSurfaces[slot]||slot,label,content);
  cancelScheduledRead(slot);cancelRead(slot);
  const job={stop,timer:setTimeout(()=>{try{request();}finally{if(scheduledReads.get(slot)===job)cancelScheduledRead(slot);}},delay)};
  scheduledReads.set(slot,job);
}
function cancelRead(slot){const job=reads.get(slot);if(!job)return;reads.delete(slot);job.controller.abort();job.stop();}
function read(slot,key,{surface=readSurfaces[slot]||slot,status,content,label,button,retry,request,render,fail}){
  if(reads.get(slot)?.key===key)return reads.get(slot).promise;
  const release=beginLoading(surface,label,content);
  cancelScheduledRead(slot);
  cancelRead(slot);
  const controller=new AbortController(),job={key,controller,stop:()=>{release();working(button,false);feedback(status);}};
  reads.set(slot,job);const token=session()?.sessionToken;
  const current=()=>reads.get(slot)===job&&session()?.sessionToken===token;
  working(button,true);feedback(status);
  job.promise=(async()=>{
    try{const r=await request(controller.signal);if(current()){requireSuccess(r,'The data could not be loaded.');await render(r);}}
    catch(e){if(current()&&e.kind!=='superseded'){fail?.();feedback(status,readMessage(e),'error',retry);}}
    finally{if(reads.get(slot)===job){const stale=!current();reads.delete(slot);release();working(button,false);if(stale)feedback(status);}}
  })();
  return job.promise;
}
let noticeTimer;
function notice(message,type=''){
  const n=$('notice');if(type!=='error'&&n.className.includes('error'))return;clearTimeout(noticeTimer);n.textContent=message;n.className='status show '+type;
  if(type==='error'){const b=document.createElement('button');b.className='btn';b.textContent='Dismiss';b.onclick=()=>{n.className='status';n.textContent='';};n.append(b);}
  else noticeTimer=setTimeout(()=>{n.className='status';n.textContent='';},5000);
}
function optionList(el,values,all){el.innerHTML='';if(all){const o=document.createElement('option');o.value='';o.textContent=all;el.append(o)}values.forEach(v=>{const o=document.createElement('option');o.value=v;o.textContent=v;el.append(o)})}
let bootstrapPromise,bootstrapController,joinBootstrap,activeTab='overview',editorInputRevision=0;
const pendingWrites=new Set(),needsVerification=new Map();
function load(){return bootstrap(true);}
function stagedAdminGate(message,failed=false){
  const gate=$('adminStagedGate');
  $('adminStagedTitle').textContent=failed?'Dashboard unavailable':'Access verified';
  $('adminStagedMessage').textContent=message;
  $('adminStagedRetry').classList.toggle('hidden',!failed);
  gate.classList.remove('hidden');
  $('app').inert=true;
}
function clearStagedAdminGate(){
  $('adminStagedGate').classList.add('hidden');
  $('adminStagedRetry').classList.add('hidden');
  $('app').inert=false;
}
$('adminStagedRetry').addEventListener('click',()=>bootstrap(!data));
let adminFullDataLoaded=false;
const adminSectionCache=new Map();
const adminSectionInFlight=new Map();
const adminSectionGeneration=new Map();
let adminSectionEpoch=0;
const ADMIN_SECTION_TTL={tickets:60000,requests:30000,profiles:60000};
function clearAdminSectionCache(){
  adminSectionEpoch++;
  adminSectionCache.clear();adminSectionInFlight.clear();adminSectionGeneration.clear();
  document.querySelectorAll('.section').forEach(section=>{section.inert=false;});
}
function loadAdminSection(name,force=false){
  if(!Object.prototype.hasOwnProperty.call(ADMIN_SECTION_TTL,name)||!data||data.admin?.role==='Moderator')return;
  const token=session()?.sessionToken;if(!token)return;
  const cached=adminSectionCache.get(name),now=Date.now();
  if(!force&&cached&&cached.token===token&&now-cached.at<ADMIN_SECTION_TTL[name]
     &&Array.isArray(cached.records)&&cached.statuses&&typeof cached.statuses==='object'){
    // A cache hit must restore the same records and status options it represents.
    // Never trust a timestamp alone: another section or bootstrap may have
    // replaced the in-memory dataset or cleared the rendered DOM.
    data[name]=cached.records;
    Object.assign(data.statuses,cached.statuses);
    renderAll();
    feedback(name+'Feedback');
    return Promise.resolve();
  }
  const existing=adminSectionInFlight.get(name);
  if(existing&&!force)return existing;
  // Force starts a new request. The older response cannot overwrite it.
  const generation=(adminSectionGeneration.get(name)||0)+1;
  adminSectionGeneration.set(name,generation);
  const epoch=adminSectionEpoch,section=$(name),status=name+'Feedback';
  const isLatest=()=>epoch===adminSectionEpoch&&adminSectionGeneration.get(name)===generation&&session()?.sessionToken===token;
  if(section)section.inert=true;
  const release=beginLoading(name,'Loading '+name+'…',({tickets:'ticketList',requests:'requestList',profiles:'profileRows'})[name]);
  feedback(status);
  const promise=(async()=>{
    try{
      const r=requireSuccess(await api('adminSectionData',{section:name}),'Could not load '+name+'.');
      if(!isLatest()||r.section!==name)return;
      if(!Array.isArray(r[name]))throw new Error('Incomplete '+name+' response.');
      const records=r[name],statuses=r.statuses||{};
      data[name]=records;Object.assign(data.statuses,statuses);
      // Store the exact successful response snapshot, not just its timestamp.
      // A later cache hit can rehydrate data before rendering the section.
      adminSectionCache.set(name,{token:token,at:Date.now(),records:records,statuses:{...statuses}});
      renderAll();
    }catch(e){
      if(isLatest()){
        feedback(status,readMessage(e),'error',()=>loadAdminSection(name,true));
      }
    }finally{
      release();
      if(isLatest()&&section)section.inert=false;
      if(adminSectionInFlight.get(name)===promise)adminSectionInFlight.delete(name);
    }
  })();
  adminSectionInFlight.set(name,promise);return promise;
}

function bootstrap(initial=false){
  if(bootstrapPromise){if(!initial&&session())joinBootstrap(activeTab);return bootstrapPromise;}
  if(!session()){feedback('gateText','Sign in on the Profiles page, then return here.');return;}
  const sessionToken=session().sessionToken;
  let verifiedRole=null;
  const tab=activeTab,revision=editorInputRevision,views=new Map(),controller=bootstrapController=new AbortController();
  joinBootstrap=(tab,gate=false)=>{
    const surface=gate?'gate':tab;if(views.has(surface))return;
    const status=gate?'gateText':tab+'Feedback',button=gate?$('retry'):null;
    const content=gate?null:({overview:'stats',tickets:'ticketList',requests:'requestList',profiles:'profileRows',health:'healthGrid'})[tab];
    const release=beginLoading(surface,gate?'Checking admin authorization…':'Refreshing admin records…',content);
    views.set(surface,{status,button,release});feedback(status);working(button,true);
  };
  joinBootstrap(tab,initial);
  bootstrapPromise=(async()=>{
    const bootstrapStartedAt=performance.now();let bootstrapApiMs=null,bootstrapOutcome='unknown';
    try{
      // Initial access is authorized independently of expensive dashboard reads.
      if(initial){
        const authStarted=performance.now();
        const access=requireSuccess(await api('adminSidebarAccess',{},controller.signal),'Admin access could not be verified.');
        if(controller.signal.aborted||session()?.sessionToken!==sessionToken)return;
        if(!['Owner','Administrator','Moderator'].includes(access.admin?.role))throw new Error('Admin role not recognized.');
        console.info('[Songbook Admin authorization timing]',{elapsedMs:Math.round(performance.now()-authStarted)});
        $('gate').classList.add('hidden');$('app').classList.remove('hidden');
        verifiedRole=access.admin.role;
        $('adminRole').textContent=verifiedRole;
        stagedAdminGate('Your access is verified. Dashboard information is loading securely.');
      }
      const apiStartedAt=performance.now();const lightweight=initial&&verifiedRole!=='Moderator';const r=await api(lightweight?'adminOverview':'adminBootstrap',{},controller.signal);
      bootstrapApiMs=Math.round(performance.now()-apiStartedAt);
      requireSuccess(r,'Admin access could not be verified.');
      if(controller.signal.aborted||session()?.sessionToken!==sessionToken)return;
      if(initial&&r.admin?.role!==verifiedRole)throw new Error('Admin permissions changed during loading. Please sign in again.');
      bootstrapOutcome='success';
      if(!initial&&dirty&&revision!==editorInputRevision){
        for(const {status} of views.values())feedback(status,'Refresh paused to keep your newer draft. Save or discard the draft, then refresh again.');
        return;
      }
      setDirty(false);
      if(lightweight){
        data={success:true,admin:r.admin,summary:r.summary,statuses:{report:[],idea:[],request:[],profile:['Active','Suspended']},tickets:[],requests:[],profiles:[],health:{build:'Not loaded',adminVersion:'Not loaded',sheets:[]}};
        adminFullDataLoaded=false;
      }else{clearAdminSectionCache();data=r;adminFullDataLoaded=true;}
      needsVerification.clear();$('gate').classList.add('hidden');$('app').classList.remove('hidden');syncLoading();
      applyAdminRole();clearStagedAdminGate();
      document.querySelectorAll('.section').forEach(section=>{section.inert=false;});
      if(r.admin?.role==='Moderator'){loadNotifications();loadNotificationHealth();return;}renderAll();if(!lightweight&&initial&&activeTab!=='overview'&&activeTab!=='tickets')loadPane(activeTab);
    }catch(e){
      bootstrapOutcome=e.kind==='timeout'?'timeout':e.kind==='superseded'?'superseded':'error';
      if(initial&&!controller.signal.aborted&&session()?.sessionToken===sessionToken&&$('gate').classList.contains('hidden')&&!adminFullDataLoaded){
        stagedAdminGate('Dashboard loading failed. No management controls are available until the authorized data loads. '+readMessage(e),true);
      }
      if(e.kind!=='superseded'&&session())for(const {status} of views.values())feedback(status,readMessage(e),'error',initial?undefined:()=>refreshActive());
    }
    finally{console.info('[Songbook Admin bootstrap timing]',{outcome:bootstrapOutcome,apiElapsedMs:bootstrapApiMs,totalElapsedMs:Math.round(performance.now()-bootstrapStartedAt),clientTimeoutMs:TIMEOUT_MS});for(const {release,button} of views.values()){release();working(button,false);}bootstrapPromise=bootstrapController=joinBootstrap=null;}
  })();return bootstrapPromise;
}
let dirty=false,requestEditorRevision=0;function setDirty(value){dirty=!!value}window.addEventListener('beforeunload',e=>{if(dirty||pendingWrites.size){e.preventDefault();e.returnValue=''}});
// Phase 2: derive Overview from the existing authorized bootstrap response.
// No new API requests, private data storage, or inferred health claims.
function renderOverviewDashboard(){
  if(!data||data.admin?.role==='Moderator')return;
  const songbook=document.querySelector('meta[name="songbook-version"]')?.content||'';
  const admin=document.querySelector('meta[name="songbook-file-revision"]')?.content||'';
  $('overviewSongbookVersion').textContent=songbook.replace(/^Songbook-/,'')||'Not reported';
  $('overviewAdminVersion').textContent=admin.replace(/^admin-/,'')||'Not reported';
  const health=data.health||{},sheets=Array.isArray(health.sheets)?health.sheets:[];
  $('overviewBackendBuild').textContent='Backend build: '+String(health.build||'Not reported')+' · Backend Admin: '+String(health.adminVersion||'Not reported');
  const missing=sheets.filter(x=>!x.exists).length;
  const rows=[
    ['Admin API','Connected','good'],
    ['Storage',sheets.length?(missing?missing+' missing sheet'+(missing===1?'':'s'):sheets.length+' sheets available'):'Not reported',sheets.length?(missing?'bad':'good'):'warn'],
    ['Access',String(data.admin?.role||'Not reported'),'good'],
    ['Notification delivery','Open System Health for live status','warn']
  ];
  const status=$('overviewSystemStatus');status.replaceChildren();
  for(const [label,value,tone] of rows){const row=document.createElement('div');row.className='overview-status-row';const name=document.createElement('strong'),detail=document.createElement('span');name.textContent=label;detail.textContent=value;detail.className=tone;row.append(name,detail);status.append(row);}
  // Compact preview owns its own rendering and request lifecycle.

}
// Overview preview uses the lightweight attentionPreview backend, independently of bootstrap.
let overviewPreviewData=null,overviewPreviewAt=0,overviewPreviewToken='',overviewPreviewGeneration=0,overviewPreviewInFlight=null,overviewPreviewFilter='all';
function renderOverviewPreview(){
 const p=overviewPreviewData;if(!p)return;
 const items=Array.isArray(p.items?.[overviewPreviewFilter])?p.items[overviewPreviewFilter].slice(0,3):[];
 const total=Object.values(p.counts||{}).reduce((sum,n)=>sum+safeAdminCount(n),0);
 const fresh=Object.values(p.newCounts||{}).reduce((sum,n)=>sum+safeAdminCount(n),0);
 $('overviewAttentionNew').textContent=fresh+' New';
 $('overviewAttentionNew').title='New means an open item with New or Requested status, not a per-admin unread count.';
 document.querySelectorAll('[data-attention-preview-filter]').forEach(b=>{const on=b.dataset.attentionPreviewFilter===overviewPreviewFilter;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
 const count=overviewPreviewFilter==='all'?total:safeAdminCount(p.counts?.[overviewPreviewFilter]);
 $('overviewAttentionStatus').textContent=count+' actionable items';
 const list=$('overviewPriorities');list.replaceChildren();
 if(!items.length){const empty=document.createElement('p');empty.className='note';empty.textContent='No items in this category.';list.append(empty);}
 items.forEach(item=>{
  const row=document.createElement('div');row.className='overview-attention-item';
  const info=document.createElement('div');info.className='overview-attention-item-info';
  const title=document.createElement('strong');title.textContent=String(item.title||item.id||'Untitled');
  const detail=document.createElement('span');detail.className='note';detail.textContent=(item.type==='request'?'Song Request':item.type==='idea'?'Idea':'Report')+' · '+String(item.status||'')+' · '+String(item.id||'');
  info.append(title,detail);
  if(item.isNew){const badge=document.createElement('span');badge.className='badge';badge.textContent='New';info.append(badge);}
  const review=document.createElement('button');review.type='button';review.className='btn';review.textContent='Review';review.addEventListener('click',()=>reviewOverviewPreviewItem(item));
  row.append(info,review);list.append(row);
 });
 $('overviewAttentionMore').textContent='Showing '+items.length+' of '+count+' · Open Community to see all.';
}
async function loadOverviewPreview(force=false){
 const token=session()?.sessionToken;if(!token||data?.admin?.role==='Moderator')return;
 if(!force&&overviewPreviewData&&overviewPreviewToken===token&&Date.now()-overviewPreviewAt<30000){renderOverviewPreview();return;}
 if(!force&&overviewPreviewInFlight)return overviewPreviewInFlight;
 const generation=++overviewPreviewGeneration,list=$('overviewPriorities');list.replaceChildren();
 $('overviewAttentionStatus').textContent='Loading the latest items…';
 for(let i=0;i<3;i++){const ghost=document.createElement('div');ghost.className='overview-attention-ghost';ghost.setAttribute('aria-hidden','true');list.append(ghost);}
 const job=(async()=>{
  try{
   const r=requireSuccess(await api('adminSectionData',{section:'attentionPreview'}),'Preview unavailable');
   if(generation!==overviewPreviewGeneration||session()?.sessionToken!==token)return;
   if(r.section!=='attentionPreview'||!r.preview?.items||!r.preview?.counts)throw Error('Incomplete preview response');
   overviewPreviewData=r.preview;overviewPreviewAt=Date.now();overviewPreviewToken=token;renderOverviewPreview();
  }catch(e){if(generation!==overviewPreviewGeneration||session()?.sessionToken!==token)return;list.replaceChildren();$('overviewAttentionStatus').textContent='Preview unavailable: '+readMessage(e)+'. Use Refresh preview to retry.';}
  finally{if(overviewPreviewInFlight===job)overviewPreviewInFlight=null;}
 })();overviewPreviewInFlight=job;return job;
}
async function reviewOverviewPreviewItem(item){
 const target=item.type==='request'?'requests':'tickets';
 if(!adminTab(target))return;
 await loadAdminSection(target);
 if(activeTab!==target||!session())return;
 if(target==='tickets'){
  const key=item.type+':'+item.id;
  if(!data.tickets?.some(t=>t.type+':'+t.id===key)){feedback('ticketsFeedback','Record not found in the latest data.','error');return;}
  showTicket(key);$('ticketDetail').scrollIntoView({block:'start'});
 }else{
  if(!data.requests?.some(r=>r.id===item.id)){feedback('requestsFeedback','Record not found in the latest data.','error');return;}
  showRequest(item.id);$('requestDetail').scrollIntoView({block:'start'});
 }
}
document.querySelectorAll('[data-attention-preview-filter]').forEach(b=>b.addEventListener('click',()=>{overviewPreviewFilter=b.dataset.attentionPreviewFilter;renderOverviewPreview();}));
$('overviewAttentionRefresh').addEventListener('click',()=>loadOverviewPreview(true));
// Existing adminTab enforces visibility and unsaved-edit safeguards.
document.querySelectorAll('[data-overview-destination]').forEach(button=>{
  button.addEventListener('click',()=>{const destination=button.dataset.overviewDestination;if(adminTab(destination))loadPane(destination);});
});
function renderAll(){syncHealthDeliveryPlacement();const s=data.summary;renderOverviewDashboard();
  if(activeTab==='overview')loadOverviewPreview();$('stats').innerHTML=[['Open reports',s.openReports],['Open ideas',s.openIdeas],['Open requests',s.openRequests],['Profiles',s.profiles]].map(x=>`<div class="stat"><small>${x[0]}</small><b>${safeAdminCount(x[1])}</b></div>`).join('');const filters=['ticketStatus','requestStatus','profileStatus'].map(id=>$(id).value);optionList($('ticketStatus'),Array.from(new Set(data.tickets.map(x=>x.status))).sort(),'All statuses');optionList($('requestStatus'),Array.from(new Set(data.requests.map(x=>x.status))).sort(),'All statuses');optionList($('profileStatus'),data.statuses.profile,'All account statuses');['ticketStatus','requestStatus','profileStatus'].forEach((id,i)=>{if(filters[i]&&Array.from($(id).options).some(o=>o.value===filters[i]))$(id).value=filters[i]});renderTickets();renderRequests();renderProfiles();renderHealth();if(selectedTicket){if(data.tickets.some(x=>x.type+':'+x.id===selectedTicket))showTicket(selectedTicket,activeTab==='tickets');else{selectedTicket='';$('ticketDetail').textContent='Select a ticket.'}}if(selectedRequest){if(data.requests.some(x=>x.id===selectedRequest))showRequest(selectedRequest);else{selectedRequest='';$('requestDetail').textContent='Select a request.'}}}
function filteredTickets(){const q=$('ticketSearch').value.toLowerCase(),type=$('ticketType').value,status=$('ticketStatus').value,priority=$('ticketPriority').value,assignee=$('ticketAssignee').value.toLowerCase(),tag=$('ticketTag').value.toLowerCase();return data.tickets.filter(t=>(!type||t.type===type)&&(!status||t.status===status)&&(!priority||t.priority===priority)&&(!assignee||(t.assignedTo||'').toLowerCase().includes(assignee))&&(!tag||(t.tags||'').toLowerCase().includes(tag))&&(!q||[t.id,t.title,t.submitter,t.profileId].join(' ').toLowerCase().includes(q)))}
function safeAdminCount(value){const n=typeof value==='number'?value:(typeof value==='string'&&/^\d+$/.test(value.trim())?Number(value.trim()):NaN);return Number.isSafeInteger(n)&&n>=0?n:0;}
function renderTickets(){const rows=filteredTickets();$('ticketList').innerHTML=rows.length?rows.map(t=>`<button class="item ${selectedTicket===t.type+':'+t.id?'active':''}" data-ticket="${esc(t.type+':'+t.id)}"><div class="item-head"><span class="item-title">${esc(t.title)}</span><span class="badge">${esc(t.status)}</span></div><div class="meta">${esc(t.id)} · ${esc(t.submitter)} · ${esc(t.priority||'Normal')} · ${safeAdminCount(t.boosts)} Boost${safeAdminCount(t.boosts)===1?'':'s'}</div></button>`).join(''):'<div class="empty">No matching tickets.</div>';document.querySelectorAll('[data-ticket]').forEach(b=>b.onclick=()=>showTicket(b.dataset.ticket))}
function showTicket(key,withHistory=true){if(dirty&&!confirm('Discard unsaved changes?'))return;setDirty(false);cancelRead('history');selectedTicket=key;renderTickets();const [type,id]=key.split(':'),t=data.tickets.find(x=>x.type===type&&x.id===id);if(!t)return;const statuses=data.statuses[type];$('ticketDetail').innerHTML=`<h2>${esc(t.title)}</h2><p class="meta"><span class="copy" data-copy="${esc(t.id)}">${esc(t.id)}</span> · ${esc(type)} · ${fmt(t.submitted)}</p><div class="detail-grid"><div><small>Submitter</small><span>${esc(t.submitter)}${t.profileId?' · '+esc(t.profileId):''}</span></div><div><small>Contact</small><span>${esc(t.email||'Not provided')}</span></div><div><small>Status</small><span>${esc(t.status)}</span></div><div><small>Boosts</small><span>${safeAdminCount(t.boosts)}</span></div></div><h3>Submission</h3><p>${esc(t.description)||'No description provided.'}</p>${Object.entries(t.details||{}).filter(x=>x[1]).map(x=>`<p><strong>${esc(x[0])}:</strong> ${esc(x[1])}</p>`).join('')}<div class="editor"><label>Status<select id="editTicketStatus">${statuses.map(s=>`<option${s===t.status?' selected':''}>${esc(s)}</option>`).join('')}</select></label><div class="editor-row"><label>Priority<select id="editTicketPriority">${['Low','Normal','High','Critical'].map(v=>`<option${v===(t.priority||'Normal')?' selected':''}>${v}</option>`).join('')}</select></label><label>Assigned profile<select id="editTicketAssignee"><option value="">Unassigned</option>${data.profiles.filter(p=>p.status==='Active').map(p=>`<option value="${esc(p.profileId)}"${p.profileId===t.assignedTo?' selected':''}>${esc(p.displayName)} · ${esc(p.profileId)}</option>`).join('')}</select></label></div><label>Tags<small>Comma-separated, up to eight.</small><input id="editTicketTags" maxlength="250" value="${esc(t.tags||'')}"></label><label>Related ticket IDs<small>Comma-separated RPT- or IDEA- IDs.</small><input id="editRelatedTickets" maxlength="250" value="${esc(t.relatedTickets||'')}"></label><p class="note">Resolved: ${fmt(t.resolvedAt)}</p><label>Public reply<small>Visible to users on the ticket.</small><textarea id="editPublicReply" maxlength="2000">${esc(t.publicReply)}</textarea></label><label>Private admin notes<small>Stored for admins only.</small><textarea id="editPrivateNotes" maxlength="4000">${esc(t.privateNotes)}</textarea></label><div id="ticketSaveFeedback" class="feedback" role="status"></div><button id="saveTicket" class="btn primary">Save ticket</button></div><div class="ticket-history"><h3>Ticket activity</h3><div id="ticketHistoryFeedback" class="feedback" role="status"></div><div id="ticketHistory" class="note"></div></div>`;$('saveTicket').onclick=saveTicket;syncWrite('ticket:'+key,'saveTicket','ticketSaveFeedback');if(withHistory)loadTicketHistory(type,id);document.querySelector('[data-copy]').onclick=e=>navigator.clipboard?.writeText(e.currentTarget.dataset.copy)}
function syncWrite(key,button,status){
  const b=$(button);if(!b)return;
  const pending=pendingWrites.has(key),message=needsVerification.get(key);
  working(b,pending);b.disabled=pending||!!message;
  feedback(status,message||'',message?'error':'');
}
async function saveTicket(){
  const key=selectedTicket,[type,id]=key.split(':'),writeKey='ticket:'+key,t=data.tickets.find(x=>x.type===type&&x.id===id),b=$('saveTicket');
  if(!t||!b||b.disabled||bootstrapPromise)return;
  const fields={status:'editTicketStatus',publicReply:'editPublicReply',privateNotes:'editPrivateNotes',priority:'editTicketPriority',assignedTo:'editTicketAssignee',tags:'editTicketTags',relatedTickets:'editRelatedTickets'};
  const payload={type,id,expectedUpdated:t.updated};for(const [field,input] of Object.entries(fields))payload[field]=$(input).value;
  pendingWrites.add(writeKey);syncWrite(writeKey,'saveTicket','ticketSaveFeedback');let message='';
  const release=beginLoading('tickets','Saving ticket…','ticketDetail');
  try{
    const r=await api('adminUpdateTicket',payload),saved=requireRecord(r,'ticket',x=>x?.id===id&&x?.type===type);
    const i=data.tickets.indexOf(t);if(i>=0)data.tickets[i]=saved;
    if(i>=0&&b===$('saveTicket')&&Object.entries(fields).every(([field,input])=>$(input).value===payload[field])){setDirty(false);showTicket(key,activeTab==='tickets');}
    else renderTickets();
    adminSectionCache.delete('tickets');invalidateAttentionCache();invalidateAdminAudit();notice(r.unchanged?'No ticket changes to save.':'Ticket saved.','good');
  }catch(e){
    message=writeMessage(e,'Refresh this section and check the ticket activity or History Recovery');
    if(writeUnknown(e)||e.code==='PARTIAL_UPDATE'||/needs verification before retrying/i.test(message)){needsVerification.set(writeKey,message);invalidateAdminAudit();}
    notice(message,'error');
  }finally{release();pendingWrites.delete(writeKey);working(b,false);if(selectedTicket===key){syncWrite(writeKey,'saveTicket','ticketSaveFeedback');if(message)feedback('ticketSaveFeedback',message,'error');}}
}
function filteredRequests(){const q=$('requestSearch').value.toLowerCase(),status=$('requestStatus').value;return data.requests.filter(r=>(!status||r.status===status)&&(!q||[r.id,r.artist,r.title,r.displayName,r.profileId].join(' ').toLowerCase().includes(q)))}
function renderRequests(){const rows=filteredRequests();$('requestList').innerHTML=rows.length?rows.map(r=>`<button class="item ${selectedRequest===r.id?'active':''}" data-request="${esc(r.id)}"><div class="item-head"><span class="item-title">${esc(r.artist)} — ${esc(r.title)}</span><span class="badge">${esc(r.status)}</span></div><div class="meta">${esc(r.id)} · ${safeAdminCount(r.requests)} request${safeAdminCount(r.requests)===1?'':'s'}</div></button>`).join(''):'<div class="empty">No matching requests.</div>';document.querySelectorAll('[data-request]').forEach(b=>b.onclick=()=>showRequest(b.dataset.request))}
function showRequest(id){if(dirty&&!confirm('Discard unsaved changes?'))return;setDirty(false);requestEditorRevision++;selectedRequest=id;renderRequests();const r=data.requests.find(x=>x.id===id);if(!r)return;$('requestDetail').innerHTML=`<h2>${esc(r.artist)} — ${esc(r.title)}</h2><p class="meta">${esc(r.id)} · ${fmt(r.submitted)}</p><div class="detail-grid"><div><small>Requester</small><span>${esc(r.displayName)}${r.profileId?' · '+esc(r.profileId):''}</span></div><div><small>Request count</small><span>${safeAdminCount(r.requests)}</span></div><div><small>Arrangements</small><span>${esc((r.arrangements||[]).join(', ')||'Not specified')}</span></div><div><small>Added date</small><span>${fmt(r.addedDate)}</span></div></div><div class="editor"><label>Status<select id="editRequestStatus">${data.statuses.request.map(s=>`<option${s===r.status?' selected':''}>${esc(s)}</option>`).join('')}</select></label><label>Outcome / public status note<textarea id="editOutcome" maxlength="1000">${esc(r.outcome)}</textarea></label><div id="requestSaveFeedback" class="feedback" role="status"></div><button id="saveRequest" class="btn primary">Save request</button></div>`;$('saveRequest').onclick=saveRequest;syncWrite('request:'+id,'saveRequest','requestSaveFeedback')}
async function saveRequest(){
  const id=selectedRequest,key='request:'+id,b=$('saveRequest'),submitted=data.requests.find(x=>x.id===id);
  if(!b||!submitted||b.disabled||bootstrapPromise)return;
  const payload={id,status:$('editRequestStatus').value,outcome:$('editOutcome').value,expectedUpdated:submitted.adminUpdated},revision=requestEditorRevision;
  pendingWrites.add(key);syncWrite(key,'saveRequest','requestSaveFeedback');let message='';
  const release=beginLoading('requests','Saving request…','requestDetail');
  try{
    const r=await api('adminUpdateRequest',payload),saved=requireRecord(r,'request',x=>x?.id===id);
    const i=data.requests.indexOf(submitted);if(i>=0)data.requests[i]=saved;
    if(i>=0&&selectedRequest===id&&revision===requestEditorRevision&&b===$('saveRequest')&&$('editRequestStatus').value===payload.status&&$('editOutcome').value===payload.outcome){setDirty(false);showRequest(id);}
    else renderRequests();
    adminSectionCache.delete('requests');invalidateAttentionCache();invalidateAdminAudit();notice('Request saved.','good');
  }catch(e){message=writeMessage(e,'Refresh this section and verify the request');if(writeUnknown(e)||e.code==='PARTIAL_UPDATE'){needsVerification.set(key,message);invalidateAdminAudit();}notice(message,'error');}
  finally{release();pendingWrites.delete(key);working(b,false);if(selectedRequest===id){syncWrite(key,'saveRequest','requestSaveFeedback');if(message)feedback('requestSaveFeedback',message,'error');}}
}
function renderProfiles(){
  const all=data.profiles||[],q=$('profileSearch').value.toLowerCase(),status=$('profileStatus').value;
  const rows=all.filter(p=>(!status||p.status===status)&&(!q||[p.profileId,p.displayName,p.email].join(' ').toLowerCase().includes(q)));
  const summary=$('profileSummary');summary.replaceChildren();
  const totals=[['Total profiles',all.length],['Active',all.filter(p=>p.status==='Active').length],['Suspended',all.filter(p=>p.status==='Suspended').length],['Other statuses',all.filter(p=>!['Active','Suspended'].includes(p.status)).length]];
  for(const [label,count] of totals){const card=document.createElement('div');card.className='card profile-summary-card';const name=document.createElement('span'),value=document.createElement('strong');name.textContent=label;value.textContent=String(count);card.append(name,value);summary.append(card);}
  $('profileResultCount').textContent=rows.length+' of '+all.length+' profiles shown';
  $('profileRows').innerHTML=rows.length?rows.map(p=>`<tr data-profile="${esc(p.profileId)}"><td><button type="button" class="btn" aria-label="Manage profile ${esc(p.displayName)}">${esc(p.defaultEmoji||'♫')} <strong>${esc(p.displayName)}</strong></button><div class="meta">${esc(p.profileId)}</div></td><td>${esc(p.email)}</td><td><span class="badge">${esc(p.status)}</span></td><td>${fmt(p.created)}</td><td>${fmt(p.updated)}</td></tr>`).join(''):'<tr><td colspan="5" class="empty">No matching profiles.</td></tr>';
  $('profileRows').querySelectorAll('[data-profile]').forEach(r=>r.onclick=()=>showProfile(r.dataset.profile));
}
function showProfile(id){
  if(bootstrapPromise)return;if(dirty&&!confirm('Discard unsaved changes?'))return;
  setDirty(false);selectedProfile=id;const p=data.profiles.find(x=>x.profileId===id);if(!p)return;
  $('profileInfo').innerHTML=`<h2>${esc(p.displayName)}</h2><p>${esc(p.profileId)} · ${esc(p.email)}</p><p class="note">Created ${fmt(p.created)} · Updated ${fmt(p.updated)}</p>`;
  optionList($('editProfileStatus'),data.statuses.profile);$('editProfileStatus').value=p.status;
  syncWrite('profile:'+id,'saveProfile','profileFeedback');$('profileDialog').showModal();syncLoading();
}
function closeProfile(){
  if(pendingWrites.has('profile:'+selectedProfile))return;
  if(dirty&&!confirm('Discard unsaved changes?'))return;
  setDirty(false);$('profileDialog').close();syncLoading();
}
async function saveProfile(){
  const b=$('saveProfile'),profile=data.profiles.find(x=>x.profileId===selectedProfile),nextStatus=$('editProfileStatus').value;
  if(!profile||b.disabled||bootstrapPromise)return;
  if(nextStatus===profile.status){notice('No account status changes to save.','good');return;}
  if(nextStatus==='Suspended'&&profile.status!=='Suspended'&&!confirm('Suspend this profile and revoke all active sessions?'))return;
  const id=profile.profileId,key='profile:'+id,status=$('editProfileStatus'),close=$('profileDialog').querySelector('.close');
  const payload={profileId:id,status:nextStatus,expectedUpdated:profile.updated};
  pendingWrites.add(key);status.disabled=close.disabled=true;syncWrite(key,'saveProfile','profileFeedback');let message='';
  const release=beginLoading('profileDialog','Saving profile…','profileEditControls');
  try{
    const r=await api('adminUpdateProfile',payload),saved=requireRecord(r,'profile',x=>x?.profileId===id);
    const i=data.profiles.indexOf(profile);if(i>=0)data.profiles[i]=saved;
    $('profileDialog').close();renderProfiles();setDirty(false);adminSectionCache.delete('profiles');invalidateAdminAudit();notice('Profile saved.','good');
  }catch(e){message=writeMessage(e,'Close this dialog, refresh Profiles and verify the account');if(writeUnknown(e)||e.code==='PARTIAL_UPDATE'){needsVerification.set(key,message);invalidateAdminAudit();}notice(message,'error');}
  finally{release();pendingWrites.delete(key);status.disabled=close.disabled=false;syncWrite(key,'saveProfile','profileFeedback');if(message)feedback('profileFeedback',message,'error');}
}

function renderHealth(){$('build').textContent='Build: '+data.health.build+' · Console v1.6.1 · Backend admin '+(data.health.adminVersion||'version not reported');$('healthGrid').innerHTML=data.health.sheets.map(s=>`<div class="card health ${s.exists?'':'missing'}"><strong>${esc(s.name)}</strong><div class="meta">${s.exists?safeAdminCount(s.rows)+' records':'Missing sheet'}</div></div>`).join('')}
function invalidateAdminAudit(){
  invalidateAuditView();cancelRead('audit');$('auditRows').replaceChildren();if(activeTab==='audit'&&session())loadAudit();}
const AUDIT_REUSE_MS=20000;
let auditLoadedAt=0,auditLoadedToken=null;
function invalidateAuditView(){auditLoadedAt=0;auditLoadedToken=null;}
function loadAudit(force=false){
  const token=session()?.sessionToken;
  if(!token)return;
  if(!force&&auditLoadedToken===token&&Date.now()-auditLoadedAt<AUDIT_REUSE_MS)return Promise.resolve();
  return read('audit','latest',{status:'auditFeedback',content:'auditRows',button:$('loadAudit'),label:'Loading the audit log…',retry:loadAudit,request:signal=>api('adminAudit',{},signal),render:r=>{
  auditLoadedToken=token;auditLoadedAt=Date.now();
  if(r.releaseAuditUnavailable)feedback('auditFeedback','Some patch note audit entries could not be loaded. Other entries are shown below.','error',loadAudit);
  $('auditRows').innerHTML=r.rows.map(x=>`<tr><td>${fmt(x.when)}<div class="meta">${esc(x.admin)}</div></td><td>${esc(x.action)}</td><td>${esc(x.type)} · ${esc(x.id)}</td><td>${esc(x.summary)}</td></tr>`).join('')||'<tr><td colspan="4" class="empty">No admin actions yet.</td></tr>';
}});}
document.addEventListener('input',e=>{if(e.target.closest('.editor')){editorInputRevision++;setDirty(true);}if(e.target.id==='editRequestStatus'||e.target.id==='editOutcome')requestEditorRevision++});const headings={releases:['Patch Notes','Draft, preview and explicitly publish Songbook release notes.'],analytics:['Analytics','Trends and metrics from recorded Songbook activity.'],catalog:['Song Catalog','Search published songs and review display labels, arrangement availability, and Spotify overrides.'],insights:['Community Insights','Catalog and aggregate community trends.'],attention:['Needs Attention','Find aging reports, ideas and requests.'],activity:['Recent Activity','Latest recorded submissions and registrations.'],settings:['Site Settings','Inspect current backend configuration.'],roadmap:['More Tools','Management modules requiring additional infrastructure.'],overview:['Overview','Manage the Songbook without editing spreadsheet rows.'],tickets:['Issues & Ideas','Reply, update statuses, and keep private notes.'],requests:['Song Requests','Manage request outcomes and lifecycle status.'],profiles:['Profiles','Moderate account and avatar status.'],health:['Health','Check core storage and build information.'],recovery:['History Recovery','Review uncertain ticket history before confirming.'],audit:['Audit Log','Review recent admin changes.']};document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{const name=b.dataset.tab;if(name===activeTab||!adminTab(name))return;loadPane(name);});$('retry').onclick=load;$('refresh').onclick=refreshActive;$('saveProfile').onclick=saveProfile;$('profileDialog').querySelector('.close').onclick=closeProfile;$('profileDialog').addEventListener('cancel',e=>{e.preventDefault();closeProfile()});['ticketSearch','ticketType','ticketStatus','ticketPriority','ticketAssignee','ticketTag'].forEach(id=>$(id).addEventListener('input',renderTickets));['requestSearch','requestStatus'].forEach(id=>$(id).addEventListener('input',renderRequests));['profileSearch','profileStatus'].forEach(id=>$(id).addEventListener('input',renderProfiles));$('loadAudit').onclick=()=>loadAudit(true);let analytics=null,analyticsDays=null;
let analyticsLoadedAt=0,analyticsLoadedToken=null;
const ANALYTICS_REUSE_MS=60000;
function clearAnalyticsReuse(){
  analytics=null;analyticsDays=null;analyticsLoadedAt=0;analyticsLoadedToken=null;
  usageAnalyticsLoadedAt=0;usageAnalyticsLoadedDays=null;usageAnalyticsLoadedToken=null;
}
const statHtml=(label,value)=>`<div class="stat"><small>${esc(label)}</small><b>${esc(value??'—')}</b></div>`;function bars(rows){if(!rows||!rows.length)return'<p class="note">No recorded data.</p>';const max=Math.max(...rows.map(x=>safeAdminCount(x.count)),1);return rows.slice(0,12).map(x=>`<div class="bar-row"><span title="${esc(x.label)}">${esc(x.label)}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.max(2,Math.round(safeAdminCount(x.count)/max*100))}%"></div></div><strong>${safeAdminCount(x.count)}</strong></div>`).join('')}function entries(rows){return rows&&rows.length?rows.map(x=>`<div class="stack-item">${esc(x.label||x.title||x.id)}<div class="meta">${esc(x.id||'')} ${x.ageDays!=null?' · '+safeAdminCount(x.ageDays)+' days':''} ${x.when?' · '+fmt(x.when):''}</div></div>`).join(''):'<div class="empty">Nothing to show.</div>'}function ensureAnalytics(force=false,tab='analytics'){
  const days=Number($('analyticsPeriod').value),status=tab+'Feedback';
  const token=session()?.sessionToken||'';
  if(!force&&token&&analytics&&analyticsDays===days&&analyticsLoadedToken===token&&Date.now()-analyticsLoadedAt<ANALYTICS_REUSE_MS){feedback(status);renderAnalytics();return Promise.resolve();}
  const areas=['analyticsStats','analyticsCharts','analyticsNotes','insightStats','insightArtists','insightTunings','insightArrangements','insightFavorites','activityList'];
  if(analyticsDays!==days)areas.forEach(id=>$(id).replaceChildren());
  return read('analytics','period:'+days,{surface:'analytics',status,content:tab==='analytics'?'analyticsStats':tab==='insights'?'insightStats':'activityList',label:tab==='activity'?'Loading recent activity…':tab==='insights'?'Loading community insights…':'Loading analytics…',button:tab==='analytics'?$('reloadAnalytics'):null,retry:()=>ensureAnalytics(true,tab),request:signal=>api('adminAnalytics',{days},signal),render:r=>{analytics=r;analyticsDays=days;analyticsLoadedAt=Date.now();analyticsLoadedToken=token;renderAnalytics();},fail:()=>{clearAnalyticsReuse();areas.forEach(id=>$(id).replaceChildren());}});
}

let activeAnalyticsView='operations';
function showAnalyticsView(view){
  if(!['operations','insights','activity'].includes(view))view='operations';
  activeAnalyticsView=view;
  document.querySelectorAll('[data-analytics-view]').forEach(button=>{
    const selected=button.dataset.analyticsView===view;
    button.classList.toggle('active',selected);
    button.setAttribute('aria-selected',String(selected));
    button.tabIndex=selected?0:-1;
  });
  document.querySelectorAll('[data-analytics-panel]').forEach(panel=>{panel.hidden=panel.dataset.analyticsPanel!==view;});
  // Fetch only the selected reporting view. Existing read() deduplicates requests.
  if(activeTab==='analytics'&&session()&&data?.admin?.role!=='Moderator'){
    if(view==='operations'){
      ensureAnalytics(false,'analytics');
      loadUsageAnalytics(false);
    }else ensureAnalytics(false,'analytics');
  }
}
document.querySelectorAll('[data-analytics-view]').forEach(button=>button.addEventListener('click',()=>showAnalyticsView(button.dataset.analyticsView)));
showAnalyticsView('operations');
// Column charts show only recorded monthly counts; no synthetic points.
function monthlyColumns(rows){
  if(!rows||!rows.length)return '<p class="note">No recorded data.</p>';
  const items=rows.slice(-12),max=Math.max(1,...items.map(x=>safeAdminCount(x.count)));
  return '<div class="monthly-columns" role="img" aria-label="Monthly recorded counts">'+items.map(x=>{
    const count=safeAdminCount(x.count),height=count?Math.max(5,Math.round(count/max*100)):0;
    return `<div class="monthly-column"><strong>${count}</strong><div class="monthly-column-track"><div class="monthly-column-fill" style="height:${height}%"></div></div><small title="${esc(x.label)}">${esc(x.label)}</small></div>`;
  }).join('')+'</div>';
}
function renderAnalytics(){if(!analytics)return;const m=analytics.metrics,c=analytics.catalog;$('analyticsStats').innerHTML=[['Songs',m.songs],['Artists',m.artists],['Profiles',m.profiles],['New profiles',m.newProfiles],['Requests',m.requests],['Reports',m.reports],['Ideas',m.ideas],['Favorites',m.favorites],['Following links',m.follows],['Source Spotify IDs',m.spotifyCoverage+'%']].map(x=>statHtml(...x)).join('');$('analyticsCharts').innerHTML=Object.entries(analytics.trends).map(([k,rows])=>`<div class="card detail"><h2>${esc(k[0].toUpperCase()+k.slice(1))} by month</h2>${monthlyColumns(rows.map(x=>({label:x.month,count:x.count})))}</div>`).join('');$('analyticsNotes').innerHTML='<h2>Data limitations</h2>'+analytics.limitations.map(x=>`<p class="note">${esc(x)}</p>`).join('');$('insightStats').innerHTML=[['Favorites',m.favorites],['Following links',m.follows],['New profiles',m.newProfiles],['Ideas submitted',m.ideas]].map(x=>statHtml(...x)).join('');$('insightArtists').innerHTML=bars(c.topArtists);$('insightTunings').innerHTML=bars(c.tunings);$('insightArrangements').innerHTML=bars(c.arrangements);$('insightFavorites').innerHTML=bars((analytics.topFavorites||[]).filter(x=>x.label!==x.songId));$('activityList').innerHTML=entries(analytics.activity)}
$('analyticsPeriod').onchange=()=>{clearAnalyticsReuse();loadPane('analytics',true);};$('reloadAnalytics').onclick=()=>loadPane('analytics',true);

let historyEvents=[];
function loadTicketHistory(type,id,page=0){
  const box=$('ticketHistory');if(!box)return;
  if(page===0){historyEvents=[];box.replaceChildren();}
  const older=$('olderTicketHistory');
  return read('history',`${type}:${id}:${page}`,{status:'ticketHistoryFeedback',content:box,button:older,label:page?'Loading older ticket activity…':'Loading ticket activity…',retry:()=>loadTicketHistory(type,id,page),request:signal=>api('adminTicketHistory',{type,id,page},signal),render:r=>{
    historyEvents=page===0?r.events:historyEvents.concat(r.events);
    box.innerHTML=historyEvents.length?historyEvents.map(e=>`<div class="stack-item"><strong>${esc(e.event)}</strong><div class="meta">${fmt(e.when)} · ${esc(e.admin)}</div>${e.event==='Public Reply'?`<p>${esc(e.publicReply)}</p>`:`<p>${esc(e.before)} → ${esc(e.after)}</p>`}</div>`).join(''):'No recorded admin history for this ticket yet.';
    if(r.hasOlder){const next=document.createElement('button');next.id='olderTicketHistory';next.className='btn';next.textContent='Load older activity';next.onclick=()=>loadTicketHistory(type,id,page+1);box.append(next);}
  },fail:()=>{if(older)older.remove();}});
}
let recoveryEntries=[],recoveryPage=0,recoverySequence=0,recoverySaving=false;
function loadRecoveryPreview(page=0){
  if(recoverySaving)return;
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
$('recoveryRefresh').onclick=()=>loadRecoveryPreview(0);
let reconcileSequence=0,reconcilePreviewState=null,reconcileSaving=false;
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
$('reconcileId').addEventListener('input',()=>invalidateReconciliation('Preview the current Change ID before confirming.'));
$('reconcilePreview').onclick=previewReconciliation;
// Global search: authorized backend query, bounded categorized results.
let searchResult=null,attentionData=null;
function adminTab(name){
  if(name==='diagnostics'){const ok=adminTab('health');if(ok)showHealthView('diagnostics');return ok;}
  if(name==='insights'||name==='activity'){const ok=adminTab('analytics');if(ok)showAnalyticsView(name);return ok;}
  const b=document.querySelector('[data-tab="'+name+'"]');if(!b||b.hidden||$('app').classList.contains('hidden'))return false;
  if(name===activeTab)return true;
  if(activeTab==='health'||activeTab==='notifications'){notificationHealthRequestId++;$('notificationHealthReload').disabled=false;}
  if(activeTab==='releases'&&releaseWriting){notice('Wait for the release note operation to finish.','error');return false;}
  if(dirty&&!confirm('Discard unsaved changes?'))return false;
  if(dirty&&data){setDirty(false);if(activeTab==='tickets'&&selectedTicket)showTicket(selectedTicket,false);if(activeTab==='requests'&&selectedRequest)showRequest(selectedRequest);}
  setDirty(false);requestEditorRevision++;
  if(activeTab==='releases')leaveReleaseNotes();
  if(activeTab==='catalog'){cancelScheduledRead('catalog');cancelRead('catalog');}
  if(['analytics','insights','activity'].includes(activeTab))cancelRead('analytics');
  if(activeTab==='analytics')cancelRead('usageAnalytics');
  if(v160ReviewKinds[activeTab])clearV160Review(activeTab);
  if(activeTab==='settings')cancelRead('otherSettings');
  if(['notifications','roles','diagnostics'].includes(activeTab))cancelRead(activeTab);
  if(activeTab==='tickets')cancelRead('history');
  if(activeTab==='recovery'){cancelRead('recovery');invalidateReconciliation('');}
  if(['attention','settings','audit'].includes(activeTab))cancelRead(activeTab);
  activeTab=name;
  if(name==='overview')loadOverviewPreview();
  document.querySelectorAll('[data-tab]').forEach(x=>{x.classList.toggle('active',x===b);if(x===b)x.setAttribute('aria-current','page');else x.removeAttribute('aria-current');});
  document.querySelectorAll('.section').forEach(x=>x.classList.toggle('active',x.id===name));
    b.closest('.nav-group')?.setAttribute('open','');
  [ $('heading').textContent,$('subheading').textContent]=headings[name];syncLoading();
  if(!adminFullDataLoaded&&name!=='overview'&&data?.admin?.role!=='Moderator'){
    // Keep the access-verification overlay exclusive to initial authentication.
    // The selected section loads in place; incomplete management controls stay inert.
    if(['tickets','requests','profiles'].includes(name))loadAdminSection(name);
    else if(name==='attention')loadAttention();
    else if(name==='health')loadPane('health');
    else if(['analytics','catalog','releases','audit','recovery','settings','roles'].includes(name))loadPane(name);
    else bootstrap(false);
  }
  return true;
}
let storageHealthAt=0,storageHealthToken=null,storageHealthInFlight=null,storageHealthEpoch=0;
const STORAGE_HEALTH_REUSE_MS=15000;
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
function loadPane(name,force=false){
  if(name==='health')return activeHealthView==='storage'?loadStorageHealth(force):activeHealthView==='delivery'?loadNotificationHealth():loadDiagnostics();
  if(['tickets','requests','profiles'].includes(name)&&!adminFullDataLoaded)return loadAdminSection(name,force);
  if(!adminFullDataLoaded&&data?.admin?.role!=='Moderator'&&name!=='overview'&&!['tickets','requests','profiles','analytics','catalog','releases','audit','recovery','settings','roles'].includes(name))return bootstrap(false);
  if(name==='analytics'){
    if(activeAnalyticsView==='operations')return Promise.all([loadUsageAnalytics(force),ensureAnalytics(force,'analytics')]);
    return ensureAnalytics(force,'analytics');
  }
  if(['insights','activity'].includes(name))return ensureAnalytics(force,name);
  if(name==='notifications')return loadNotifications();
  if(name==='diagnostics')return loadDiagnostics();
  if(name==='roles')return loadRoles();
  if(name==='catalog')return loadCatalog(catalogPage,force);
  if(name==='attention')return loadAttention(force);
  if(name==='settings')return loadSettings();
  if(name==='recovery')return loadRecoveryPreview(0);
  if(name==='audit')return loadAudit(force);
  if(name==='releases')return loadReleaseNotes(force);
  if(force&&name!=='roadmap'){
    if(bootstrapPromise)return bootstrap();
    if(pendingWrites.size){notice('Wait for the current save to finish before refreshing.','error');return;}
    if(dirty&&!confirm('Discard unsaved changes and refresh?'))return;
    return bootstrap();
  }
  if(name==='tickets'&&selectedTicket){const [type,id]=selectedTicket.split(':');return loadTicketHistory(type,id);}
}
function refreshActive(){if(activeTab==='roadmap'){notice('More Tools contains links and does not load server data.');return;}return loadPane(activeTab,true);}
function openGlobalSearch(){if($('globalSearchOpen').hidden||dialogs.some(id=>$(id).open)||$('app').classList.contains('hidden'))return;cancelGlobalSearch();$('globalSearchDialog').showModal();syncLoading();if(!searchResult)queryGlobalSearch();$('globalSearchInput').focus();$('globalSearchInput').select()}
function cancelGlobalSearch(){cancelScheduledRead('search');cancelRead('search');}
function closeGlobalSearch(){$('globalSearchDialog').close();cancelGlobalSearch();syncLoading();}
function queryGlobalSearch(){
  if(!$('globalSearchDialog').open)return;
  const q=$('globalSearchInput').value.trim();
  if(q.length<2){feedback('globalSearchStatus','Type at least two characters to search.');return;}
  return read('search',q,{status:'globalSearchStatus',content:'globalSearchResults',label:'Searching the Songbook…',retry:queryGlobalSearch,request:signal=>api('adminGlobalSearch',{query:q},signal),render:r=>{searchResult=r;renderGlobalSearch();}});
}
function renderGlobalSearch(){const r=searchResult;feedback('globalSearchStatus',r.total?safeAdminCount(r.total)+' matching results. Showing up to eight per category.':'No matching records.');$('globalSearchResults').innerHTML=(r.groups||[]).map(g=>`<div class="search-group"><h3>${esc(g.type)} · ${safeAdminCount(g.total)}</h3>${g.items.map(item=>`<button class="search-result" data-result-type="${esc(item.type)}" data-result-id="${esc(item.id)}" data-result-title="${esc(item.title)}"><strong>${esc(item.title)}</strong><small>${esc(item.subtitle)}</small></button>`).join('')}</div>`).join('');$('globalSearchResults').querySelectorAll('[data-result-type]').forEach(b=>b.onclick=()=>openAdminResult(b.dataset.resultType,b.dataset.resultId,b.dataset.resultTitle))}
function openAdminResult(type,id,title){const tab=type==='report'||type==='idea'?'tickets':type==='request'?'requests':type==='profile'?'profiles':'catalog';if(tab===activeTab&&dirty&&!confirm('Discard unsaved changes?'))return;if(!adminTab(tab))return;setDirty(false);closeGlobalSearch();if(tab==='tickets'){const key=type+':'+id;$('ticketType').value='';$('ticketStatus').value='';$('ticketSearch').value='';showTicket(key);$('ticketDetail').scrollIntoView({behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});}else if(tab==='requests'){$('requestStatus').value='';$('requestSearch').value='';showRequest(id);$('requestDetail').scrollIntoView({behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});}else if(tab==='profiles'){showProfile(id);}else{$('catalogSearch').value=type==='artist'?id:title;$('catalogFilter').value='source';loadCatalog(1);}}
let attentionLoadedAt=0,attentionLoadedToken=null;
const ATTENTION_REUSE_MS=30000;
function invalidateAttentionCache(){attentionLoadedAt=0;attentionLoadedToken=null;}
function loadAttention(force=false){
  const token=session()?.sessionToken;
  if(!token)return;
  if(!force&&attentionData&&attentionLoadedToken===token&&Date.now()-attentionLoadedAt<ATTENTION_REUSE_MS){renderAttention();return Promise.resolve();}
  attentionData=null;$('attentionCounts').replaceChildren();$('attentionList').replaceChildren();
  return read('attention','latest',{status:'attentionStatus',content:'attentionList',button:$('attentionRefresh'),label:'Loading the attention queue…',retry:loadAttention,request:signal=>api('adminAttentionQueue',{},signal),render:r=>{attentionData=r;attentionLoadedToken=token;attentionLoadedAt=Date.now();renderAttention();}});
}
function renderAttention(){
  if(!attentionData)return;
  const r=attentionData,category=$('attentionFilter').value,q=$('attentionSearch').value.trim().toLowerCase(),sort=$('attentionSort').value;
  const items=(r.items||[]).filter(x=>(!category||x.category===category)&&(!q||[x.title,x.id,x.reason,x.status,x.type].join(' ').toLowerCase().includes(q))).slice();
  if(sort==='oldest')items.sort((a,b)=>(b.ageDays||0)-(a.ageDays||0));
  else if(sort==='boosts')items.sort((a,b)=>(b.boosts||0)-(a.boosts||0));
  else items.sort((a,b)=>(b.priority||0)-(a.priority||0));
  const categories=r.categories||[];
  $('attentionCounts').innerHTML=categories.map(c=>`<button type="button" class="attention-count ${category===c.id?'active':''}" data-attention-category="${esc(c.id)}" aria-pressed="${String(category===c.id)}"><span>${esc(c.label)}</span><b>${safeAdminCount(r.counts?.[c.id])}</b></button>`).join('');
  $('attentionCounts').querySelectorAll('[data-attention-category]').forEach(b=>b.onclick=()=>{$('attentionFilter').value=$('attentionFilter').value===b.dataset.attentionCategory?'':b.dataset.attentionCategory;renderAttention()});
  $('attentionStatus').textContent=safeAdminCount(items.length)+' matching attention items'+(r.limited?' · First 150 items shown; narrow the category to review the queue.':'')+' · Updated '+fmt(r.generatedAt);
  $('attentionList').innerHTML=items.length?items.map(x=>{
    const label=(categories.find(c=>c.id===x.category)||{}).label||x.category;
    const age=Number.isFinite(Number(x.ageDays))&&Number(x.ageDays)>=0?Math.floor(Number(x.ageDays))+'d old':'';
    const count=safeAdminCount(x.boosts),kind=x.type==='request'?'Song request':x.type==='ticket'?'Community ticket':'Item';
    return `<article class="attention-item attention-work-item"><div class="attention-work-main"><div class="attention-work-tags"><span class="attention-tag ${x.category==='urgent'?'urgent':''}">${esc(label)}</span><span class="attention-work-kind">${esc(kind)}</span>${age?`<span class="attention-work-age">${esc(age)}</span>`:''}</div><strong>${esc(x.title)}</strong><p>${esc(x.id)} · ${esc(x.status)} · ${esc(x.reason)}${count?' · '+count+' Boosts/requests':''}</p></div><div class="attention-actions"><button type="button" class="btn" data-attention-open="${esc(x.type+':'+x.id)}">Review ${x.type==='request'?'Request':'Ticket'}</button></div></article>`;
  }).join(''):'<div class="empty">Nothing needs attention for these filters.</div>';
  $('attentionList').querySelectorAll('[data-attention-open]').forEach(b=>b.onclick=()=>{const v=b.dataset.attentionOpen,i=v.indexOf(':'),type=v.slice(0,i),id=v.slice(i+1);openAdminResult(type,id,'')});
}

$('globalSearchDialog').addEventListener('cancel',e=>{e.preventDefault();closeGlobalSearch();});
$('globalSearchDialog').addEventListener('close',()=>{if(!$('globalSearchDialog').open){cancelGlobalSearch();syncLoading();}});
$('profileDialog').addEventListener('close',syncLoading);
$('globalSearchOpen').onclick=openGlobalSearch;$('globalSearchClose').onclick=closeGlobalSearch;
$('globalSearchInput').addEventListener('input',()=>{
  searchResult=null;$('globalSearchResults').replaceChildren();
  if($('globalSearchInput').value.trim().length<2){cancelGlobalSearch();feedback('globalSearchStatus','Type at least two characters to search.');}
  else{feedback('globalSearchStatus');scheduleRead('search',300,'Searching the Songbook…','globalSearchResults',queryGlobalSearch);}
});
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openGlobalSearch()}});$('attentionRefresh').onclick=()=>loadAttention(true);['attentionFilter','attentionSort','attentionSearch'].forEach(id=>$(id).addEventListener('input',renderAttention));
let catalogPage=1,catalogResult=null,catalogEdit=null,catalogEditSequence=0;
const catalogSessionToken=()=>session()?.sessionToken||'';
function resetCatalogResults(){
  catalogResult=null;$('catalogSummary').replaceChildren();$('catalogRows').replaceChildren();
  $('catalogPage').textContent='';$('catalogPrev').disabled=$('catalogNext').disabled=true;
}
// Session-scoped catalog page reuse. The backend already pages results at 100.
const CATALOG_REUSE_MS=45000;
const catalogPageCache=new Map();
let catalogCacheEpoch=0;
function clearCatalogPageCache(){catalogCacheEpoch++;catalogPageCache.clear();}
function catalogCacheKey(token,page,mode,query,quality){return JSON.stringify([token,page,mode,query,quality]);}
function loadCatalog(page=1,force=false){
  const mode=$('catalogFilter').value,query=$('catalogSearch').value;
  const source=['source','source-unmatched','missing'].includes(mode),filter=mode==='source'?'':mode==='source-unmatched'?'unmatched':mode;
  const quality=!source&&$('catalogSort').value==='quality';
  $('catalogSort').classList[source?'add':'remove']('hidden');
  $('catalogQualityHelp').classList[quality?'remove':'add']('hidden');
  catalogPage=Math.max(1,page);const requestedPage=catalogPage;
  const token=session()?.sessionToken;
  if(!token)return;
  const cacheKey=catalogCacheKey(token,requestedPage,mode,query,quality);
  const cached=catalogPageCache.get(cacheKey);
  if(!force&&cached&&Date.now()-cached.at<CATALOG_REUSE_MS){
    cancelRead('catalog');
    catalogResult=cached.result;catalogPage=cached.result.page;renderCatalog();
    feedback('catalogNotice');
    return Promise.resolve();
  }
  resetCatalogResults();
  const cacheEpoch=catalogCacheEpoch;
  return read('catalog',JSON.stringify([requestedPage,mode,query,quality]),{status:'catalogNotice',content:'catalogRows',label:'Loading catalog results…',retry:()=>loadCatalog(requestedPage),request:signal=>api('adminCatalogSearch',{catalogView:source?'source':'published',page:requestedPage,pageSize:100,query,filter,...(quality?{sort:'quality'}:{})},signal),render:r=>{
    if(!source&&!r.coverage)throw Error('Published songs and editing require the v1.5 backend. Choose a Setlist source filter to continue.');
    if(quality&&r.catalogSort!=='quality')throw Error('Catalog quality requires the v1.5.6 backend. Choose Setlist order to continue.');
    if(r.page>r.totalPages&&requestedPage>Math.max(1,r.totalPages))return loadCatalog(r.totalPages);
    catalogResult={...r,source,quality};catalogPage=r.page;
     if(cacheEpoch===catalogCacheEpoch&&session()?.sessionToken===token){
       catalogPageCache.set(cacheKey,{at:Date.now(),result:catalogResult});
       while(catalogPageCache.size>8)catalogPageCache.delete(catalogPageCache.keys().next().value);
     }
     renderCatalog();
  }});
}
const catalogQualityLabels=new Map([
  ['duplicate-id','Duplicate stable song ID'],
  ['invalid-id','Missing or invalid stable song ID'],
  ['possible-duplicate','Possible duplicate'],
  ['missing-overall-tuning','Missing or unknown overall tuning'],
  ['missing-lead-tuning','Missing or unknown Lead tuning'],
  ['missing-rhythm-tuning','Missing or unknown Rhythm tuning'],
  ['missing-bass-tuning','Missing or unknown Bass tuning'],
  ['no-spotify','No effective Spotify match']
]);
function catalogQualityBadges(issues){
  const labels=Array.isArray(issues)?issues.map(key=>catalogQualityLabels.get(key)).filter(Boolean):[];
  return labels.length?`<div class="catalog-issues">${labels.map(label=>`<span class="badge">${esc(label)}</span>`).join('')}</div>`:'';
}
function renderCatalog(){
  const r=catalogResult;if(!r)return;
  const c=r.coverage,source=r.sourceSummary;
  const stats=r.source?(source?.available?[['Source rows',source.total],['Artists',source.artists],['Missing artist/title',source.missingTotal],['Repeated source artist/title',source.duplicateTotal],['With source Spotify ID',source.spotify.verified],['Missing source Spotify ID',source.spotify.unmatched],['Source Spotify ID coverage',source.spotify.coverage+'%']]:[]):r.available?[['Published songs',c.songs],['Artists',c.artists],['With Spotify ID',c.withId],['Missing Spotify ID',c.missing],['Spotify coverage',c.percent+'%']]:[];
  $('catalogSummary').innerHTML=stats.map(x=>statHtml(...x)).join('');
  $('catalogIdHeading').textContent=r.source?'Source row':'Song ID';
  $('catalogTuningHeading').textContent=r.source?'Tuning':'Tuning label';
  $('catalogRows').innerHTML=r.rows.map((x,i)=>`<tr><td>${esc(r.source?x.row:x.id||'—')}</td><td>${esc(catalogLabel(x,'artist'))}</td><td>${esc(catalogLabel(x,'title'))}</td><td>${esc(catalogLabel(x,'tuning'))}</td><td>${esc(x.arrangement)}</td><td>${x.spotify?(r.source?'ID present':x.spotifySource==='override'?'Manual override':'Inherited match'):'Missing'}</td><td>${r.quality?catalogQualityBadges(x.qualityIssues):''}${!r.source&&x.reviewable?`<button class="btn" type="button" data-catalog-index="${i}">Review song</button>`:r.source?'—':'Review unavailable'}</td></tr>`).join('')||'<tr><td colspan="7" class="empty">No matching songs.</td></tr>';
  $('catalogPage').textContent=`Page ${safeAdminCount(r.page)} of ${safeAdminCount(r.totalPages)} · ${safeAdminCount(r.total)} ${r.source?'matching source rows':'matching songs'}`;
  $('catalogNotice').textContent=r.source?'These are original Setlist values, without manual overrides. Catalog quality applies only to published songs.':!r.available?'The published Setlist is not available.':'Display labels and other overrides apply only to the selected song ID.';
  $('catalogPrev').disabled=r.page<=1;$('catalogNext').disabled=r.page>=r.totalPages;
}
const catalogDisplayInputs={artist:'catalogDisplayArtist',title:'catalogDisplayTitle',tuning:'catalogDisplayTuning'};
const catalogLabel=(song,field)=>song['display'+field[0].toUpperCase()+field.slice(1)]??song[field];
const catalogSongLabel=song=>catalogLabel(song,'title')+' — '+catalogLabel(song,'artist')+' · '+song.id;
function catalogDisplayChanges(edit){
  const changes={};
  for(const [field,id] of Object.entries(catalogDisplayInputs)){
    const value=$(id).value.trim(),saved=edit.overrides[field]||'';
    if(value!==saved&&(saved||value!==edit.inherited[field]))changes[field]=value||null;
  }
  return changes;
}
const catalogArrangementOptions={lead:'catalogLead',rhythm:'catalogRhythm',bass:'catalogBass'};
const catalogInstrumentTuningInputs={lead:'catalogLeadTuning',rhythm:'catalogRhythmTuning',bass:'catalogBassTuning'};
function renderCatalogInstrumentTuning(id,part){
  $(id).value=(part.override||part.source).join(' | ');
  $(id+'State').textContent=`Setlist: ${part.source.join(' | ')||'No source tuning'}. Effective: ${part.available?part.effective.join(' | '):'Unavailable (not shown publicly)'}.`+
    (part.stale?' Saved tuning does not match the current source. Preview a new override or restore Setlist.':'')+
    (!part.canSet&&part.available?' Review the saved availability before setting a tuning.':'')+
    (part.override&&!part.stale?(part.canSet?' Manual override.':' Saved override is not applied.'):'');
}
const catalogSelectedArrangements=()=>Object.keys(catalogArrangementOptions).filter(v=>$(catalogArrangementOptions[v]).checked);
const catalogTrackSource=value=>({override:'Manual override',inherited:'Inherited match',none:'None'}[value]||value);
function syncCatalogEditor(){
  const e=catalogEdit;
  const ready=!!(e?.song&&!e.finished&&!e.saving);
  const trackReady=ready&&!e.spotifyProblem,arrangementReady=ready&&!!e?.arrangement,displayReady=ready&&!!e?.display;
  for(const [field,id] of Object.entries(catalogDisplayInputs)){
    $(id).disabled=!displayReady;
    $(id+'Restore').disabled=!displayReady||!$(id).value;
  }
  $('catalogPreviewDisplay').disabled=!displayReady||!!e?.previewing||!Object.keys(catalogDisplayChanges(e.display)).length;
  $('catalogTrackInput').disabled=!trackReady;
  $('catalogPreviewTrack').disabled=!trackReady||!!e?.previewing||!$('catalogTrackInput').value.trim();
  $('catalogRemoveTrack').disabled=!trackReady||!!e?.previewing||!e?.override;
  Object.entries(catalogArrangementOptions).forEach(([v,id])=>{$(id).disabled=!arrangementReady||!e.arrangement.choices.includes(v)});
  const selected=catalogSelectedArrangements();
  $('catalogPreviewArrangement').disabled=!arrangementReady||!!e?.previewing||(selected.length===e.arrangement.selected.length&&selected.every(v=>e.arrangement.selected.includes(v)));
  $('catalogRestoreArrangement').disabled=!arrangementReady||!!e?.previewing||!e.arrangement.override;
  for(const [v,id] of Object.entries(catalogInstrumentTuningInputs)){
    const part=e?.instrumentTunings?.[v],value=$(id).value.trim();
    $(id).disabled=!ready||!part?.canSet;
    $(id+'Preview').disabled=!ready||e.previewing||!part?.canSet||!value||(!part.stale&&value===(part.override||part.source).join(' | '));
    $(id+'Restore').disabled=!ready||e.previewing||!part?.override;
    for(const action of ['Preview','Restore'])busy(id+action,!!e?.previewing&&e.previewButton===id+action);
  }
  $('catalogConfirm').disabled=!ready||!!e?.previewing||!e?.review;
  $('catalogEditClose').disabled=!!e?.saving;busy('catalogConfirm',!!e?.saving);
  ['catalogPreviewTrack','catalogRemoveTrack','catalogPreviewArrangement','catalogRestoreArrangement','catalogPreviewDisplay'].forEach(id=>busy(id,!!e?.previewing&&e.previewButton===id));
}
function catalogEditorIsCurrent(e,seq){return e===catalogEdit&&e.seq===seq&&e.token===catalogSessionToken()&&$('catalogDialog').open;}
function openCatalogEditor(row){
  if(!row?.reviewable||dialogs.some(id=>$(id).open))return;
  discardCatalogEditor();
  const e={id:row.id,seq:++catalogEditSequence,token:catalogSessionToken()};catalogEdit=e;
  $('catalogEditSong').textContent=catalogSongLabel(row);
  ['catalogEditTuning','catalogArrangementProblem','catalogInstrumentTuningProblem','catalogDisplayProblem','catalogEditCurrent'].forEach(id=>$(id).textContent='');
  $('catalogTrackInput').value='';$('catalogPreviewValues').replaceChildren();
  ['catalogEditControls','catalogArrangementControls','catalogInstrumentTuningControls','catalogDisplayControls'].forEach(id=>$(id).classList.add('hidden'));
  Object.values(catalogArrangementOptions).forEach(id=>$(id).checked=false);
  Object.values(catalogDisplayInputs).forEach(id=>$(id).value='');
  $('catalogDialog').showModal();return loadCatalogSong(e);
}
async function loadCatalogSong(e){
  if(e.loading||!catalogEditorIsCurrent(e,e.seq))return;
  const seq=e.seq;e.controller=new AbortController();e.loading=true;
  const release=e.release=beginLoading('catalogDialog','Checking song metadata…','catalogEditPane');
  feedback('catalogEditStatus');syncCatalogEditor();
  try{
    const r=await api('adminCatalogSong',{songId:e.id,includeArrangement:true,includeDisplay:true,includeInstrumentTunings:true},e.controller.signal);if(!catalogEditorIsCurrent(e,seq))return;
    requireSuccess(r,'This song could not be opened.');
    if(r.song?.id!==e.id)throw new TransportError('response');
    e.song=r.song;e.override=r.overrideTrackId;e.spotifyProblem=r.spotifyProblem;
    const d=r.displayEdit;
    if(d&&Object.keys(catalogDisplayInputs).every(field=>typeof d.inherited?.[field]==='string'&&d.overrides&&(d.overrides[field]===undefined||typeof d.overrides[field]==='string'))){
      e.display=d;
      for(const [field,id] of Object.entries(catalogDisplayInputs)){
        const inherited=d.inherited[field],override=d.overrides[field];
        $(id).value=override??'';
        $(id+'Base').textContent=`Inherited: ${inherited}. Current: ${override??inherited} (${override===undefined?'inherited':'display override'}).`;
      }
      $('catalogDisplayControls').classList.remove('hidden');
    }else $('catalogDisplayProblem').textContent=r.displayProblem||'Display label editing requires the v1.5.4 backend.';
    const a=r.arrangementEdit;
    if(a&&Array.isArray(a.choices)&&Array.isArray(a.selected)){
      e.arrangement=a;
      Object.entries(catalogArrangementOptions).forEach(([v,id])=>{$(id).checked=a.selected.includes(v)});
      $('catalogArrangementCurrent').textContent=`Effective: ${r.song.arrangement||'None'} (${a.source==='override'?'manual override':'Setlist'}).`;
      if(a.source!=='override'&&a.override)$('catalogArrangementProblem').textContent='The saved override is no longer compatible with Setlist. Restore Setlist arrangements to remove it.';
      $('catalogArrangementControls').classList.remove('hidden');
    }else $('catalogArrangementProblem').textContent=r.arrangementProblem||'Arrangement editing requires the v1.5.3 backend.';
    const parts=r.instrumentTuningEdit;
    if(parts&&Object.keys(catalogInstrumentTuningInputs).every(v=>validCatalogInstrumentTuning(parts[v]))){
      e.instrumentTunings=parts;
      for(const [v,id] of Object.entries(catalogInstrumentTuningInputs))renderCatalogInstrumentTuning(id,parts[v]);
      $('catalogInstrumentTuningControls').classList.remove('hidden');
    }else $('catalogInstrumentTuningProblem').textContent=r.instrumentTuningProblem||'Instrument tuning editing requires the v1.5.5 backend.';
    $('catalogEditTuning').textContent=`Setlist tuning summary: ${r.song.tuning||'Unknown Tuning'}. Instrument tunings and the overall display label are handled separately below without changing this Setlist value.`;
    $('catalogEditSong').textContent=catalogSongLabel(r.song);
    $('catalogEditCurrent').textContent=r.spotifyProblem||`Effective ID: ${r.effectiveTrackId||'None'} (${catalogTrackSource(r.source)}). Inherited ID: ${r.inheritedTrackId||'None'}.`;
    if(!r.spotifyProblem)$('catalogEditControls').classList.remove('hidden');feedback('catalogEditStatus');
  }catch(err){if(catalogEditorIsCurrent(e,seq))feedback('catalogEditStatus',readMessage(err),'error',()=>loadCatalogSong(e));}
  finally{release();if(catalogEditorIsCurrent(e,seq)){e.loading=false;syncCatalogEditor();}}
}
function resetCatalogReview(e){
  e.controller?.abort();e.release?.();
  e.seq=++catalogEditSequence;e.review=null;e.previewing=false;$('catalogPreviewValues').replaceChildren();feedback('catalogEditStatus');syncCatalogEditor();return e.seq;
}
function previewCatalogTrack(remove){
  const changes=remove?{removeSpotifyOverride:true}:{spotifyTrackId:$('catalogTrackInput').value};
  return previewCatalogChange(remove?'catalogRemoveTrack':'catalogPreviewTrack',changes,'spotify',()=>previewCatalogTrack(remove));
}
function previewCatalogArrangement(restore){
  const changes=restore?{removeArrangementOverride:true}:{availableArrangements:catalogSelectedArrangements()};
  return previewCatalogChange(restore?'catalogRestoreArrangement':'catalogPreviewArrangement',changes,'arrangement',()=>previewCatalogArrangement(restore));
}
function validCatalogInstrumentTuning(part){
  return part&&typeof part.available==='boolean'&&typeof part.canSet==='boolean'&&typeof part.stale==='boolean'&&[part.source,part.effective,...(part.override===null?[]:[part.override])].every(a=>Array.isArray(a)&&a.every(x=>typeof x==='string'));
}
function previewCatalogInstrumentTuning(instrument,restore){
  const id=catalogInstrumentTuningInputs[instrument];
  return previewCatalogChange(id+(restore?'Restore':'Preview'),{instrumentTunings:{[instrument]:restore?null:$(id).value}},'instrument-tuning',()=>previewCatalogInstrumentTuning(instrument,restore));
}
function previewCatalogDisplay(){
  const e=catalogEdit;if(!e?.display)return;
  return previewCatalogChange('catalogPreviewDisplay',{displayLabels:catalogDisplayChanges(e.display)},'display',previewCatalogDisplay);
}
async function previewCatalogChange(button,changes,kind,retry){
  const e=catalogEdit;if(!e?.song||e.finished||e.saving||e.previewing||$(button).disabled)return;
  const seq=resetCatalogReview(e);e.previewing=true;e.previewButton=button;e.controller=new AbortController();syncCatalogEditor();
  const release=e.release=beginLoading('catalogDialog','Preparing the before and after values…','catalogEditPane');
  try{
    const r=await api('adminCatalogPreview',{songId:e.id,changes},e.controller.signal);if(!catalogEditorIsCurrent(e,seq))return;
    if(!r.success)throw Error(r.message||'The change could not be previewed.');
    if(r.song?.id!==e.id||typeof r.fingerprint!=='string'||!Array.isArray(r.changes)||((r.kind||(kind==='spotify'?'spotify':''))!==kind))throw Error('This review could not be verified.');
    e.review=r;
    $('catalogPreviewValues').innerHTML='<strong>Review before saving</strong>'+r.changes.map(x=>`<div class="stack-item"><strong>${esc(x.field)}</strong><br>Before: ${esc(x.field==='Track ID source'?catalogTrackSource(x.before):x.before||'None')}<br>After: ${esc(x.field==='Track ID source'?catalogTrackSource(x.after):x.after||'None')}</div>`).join('')+(kind==='display'?'<p class="note">Display only. Setlist and actual instrument tunings will not change.</p>':'')+(r.removesInheritedPreview?'<p class="note">The inherited audio preview will not be used with the new track ID.</p>':'');
    feedback('catalogEditStatus','Check the values, then choose Confirm and save.');
  }catch(err){if(catalogEditorIsCurrent(e,seq))feedback('catalogEditStatus',readMessage(err),'error',retry);}
  finally{release();if(catalogEditorIsCurrent(e,seq)){e.previewing=false;syncCatalogEditor();}}
}
async function saveCatalogTrack(){
  const e=catalogEdit;if(!e?.review||e.finished||e.saving||e.previewing||!catalogEditorIsCurrent(e,e.seq))return;
  const seq=e.seq;e.saving=true;syncCatalogEditor();feedback('catalogEditStatus');
  const release=e.release=beginLoading('catalogDialog','Saving the reviewed override…','catalogEditPane');
  try{
    const r=await api('adminCatalogCommit',{fingerprint:e.review.fingerprint,confirmed:true});if(!catalogEditorIsCurrent(e,seq))return;
    if(r.status==='committed'&&e.review.kind==='instrument-tuning'&&Object.hasOwn(catalogInstrumentTuningInputs,r.instrument)&&validCatalogInstrumentTuning(r.instrumentTuning)){
      e.instrumentTunings[r.instrument]=r.instrumentTuning;renderCatalogInstrumentTuning(catalogInstrumentTuningInputs[r.instrument],r.instrumentTuning);
    }
    if(r.status==='committed'||r.status==='uncertain'||r.code==='CONFLICT'){
      e.finished=true;clearCatalogPageCache();loadCatalog(catalogPage,true);invalidateAdminAudit();
    }else if(r.code!=='BUSY'){e.review=null;$('catalogPreviewValues').replaceChildren();}
    if(!r.status&&!['CONFLICT','FORBIDDEN','SESSION_REQUIRED'].includes(r.code))throw new TransportError('response');
    if(r.status==='uncertain')notice(r.message||'Verify the catalog change in Audit Log before trying again.','error');
    feedback('catalogEditStatus',(r.message||'The save could not be confirmed.')+(r.code==='CONFLICT'?' Close and reopen the song before previewing again.':''),r.success&&(!r.audit||r.audit==='written')&&(!r.cache||r.cache==='invalidated')?'':'error');
  }catch(err){
    if(!catalogEditorIsCurrent(e,seq))return;
    e.finished=true;clearCatalogPageCache();loadCatalog(catalogPage,true);invalidateAdminAudit();
    const message=writeMessage(err,'Reopen the refreshed song and check Audit Log');feedback('catalogEditStatus',message,'error');notice(message,'error');
  }finally{release();if(catalogEdit===e){e.saving=false;syncCatalogEditor();}}
}
function discardCatalogEditor(){
  const e=catalogEdit;if(!e)return;
  catalogEdit=null;catalogEditSequence++;e.controller?.abort();e.release?.();syncCatalogEditor();feedback('catalogEditStatus');
}
function closeCatalogEditor(){
  if(catalogEdit?.saving)return;
  $('catalogDialog').close();discardCatalogEditor();syncLoading();
}
$('catalogSearch').oninput=()=>{catalogPage=1;resetCatalogResults();scheduleRead('catalog',250,'Loading catalog results…','catalogRows',()=>loadCatalog(1));feedback('catalogNotice');};
$('catalogFilter').onchange=()=>loadCatalog(1);
$('catalogSort').onchange=()=>loadCatalog(1);
$('catalogPrev').onclick=()=>loadCatalog(catalogPage-1);$('catalogNext').onclick=()=>loadCatalog(catalogPage+1);
$('catalogRows').addEventListener('click',e=>{const b=e.target.closest('[data-catalog-index]');if(b&&catalogResult&&!catalogResult.source)openCatalogEditor(catalogResult.rows[Number(b.dataset.catalogIndex)]);});
$('catalogTrackInput').addEventListener('input',()=>{if(catalogEdit?.song&&!catalogEdit.saving)resetCatalogReview(catalogEdit)});
Object.values(catalogArrangementOptions).forEach(id=>$(id).addEventListener('change',()=>{if(catalogEdit?.song&&!catalogEdit.saving)resetCatalogReview(catalogEdit)}));
for(const [v,id] of Object.entries(catalogInstrumentTuningInputs)){
  $(id).addEventListener('input',()=>{if(catalogEdit?.instrumentTunings&&!catalogEdit.saving)resetCatalogReview(catalogEdit)});
  $(id+'Preview').onclick=()=>previewCatalogInstrumentTuning(v,false);$(id+'Restore').onclick=()=>previewCatalogInstrumentTuning(v,true);
}
Object.values(catalogDisplayInputs).forEach(id=>{
  $(id).addEventListener('input',()=>{if(catalogEdit?.display&&!catalogEdit.saving)resetCatalogReview(catalogEdit)});
  $(id+'Restore').onclick=()=>{if(catalogEdit?.display&&!catalogEdit.saving){$(id).value='';resetCatalogReview(catalogEdit);$(id).focus();}};
});
$('catalogPreviewDisplay').onclick=previewCatalogDisplay;
$('catalogPreviewArrangement').onclick=()=>previewCatalogArrangement(false);$('catalogRestoreArrangement').onclick=()=>previewCatalogArrangement(true);
$('catalogPreviewTrack').onclick=()=>previewCatalogTrack(false);$('catalogRemoveTrack').onclick=()=>previewCatalogTrack(true);$('catalogConfirm').onclick=saveCatalogTrack;
$('catalogEditClose').onclick=closeCatalogEditor;
$('catalogDialog').addEventListener('cancel',e=>{e.preventDefault();closeCatalogEditor()});
$('catalogDialog').addEventListener('close',()=>{if(!$('catalogDialog').open){discardCatalogEditor();syncLoading();}});
window.addEventListener('beforeunload',e=>{if(catalogEdit?.saving){e.preventDefault();e.returnValue=''}});

const releaseInputs={version:'releaseVersion',title:'releaseTitle',notes:'releaseNotes'};
let releaseEntry=null,releaseReview=null,releaseWriting=false,releaseNeedsRefresh=false,releaseListReady=false,releaseSequence=0;
function releaseBadge(snapshot){return snapshot?.badgeOverride??snapshot?.legacy?.badge??'';}
const releaseDateFormat=new Intl.DateTimeFormat('en-US',{year:'numeric',month:'long',day:'numeric',timeZone:'UTC'});
function releasePublicDate(snapshot){
  if(snapshot.releaseDateOverride)return releaseDateFormat.format(new Date(snapshot.releaseDateOverride+'T00:00:00.000Z'));
  if(snapshot.legacy)return snapshot.legacy.date;
  const when=snapshot.releasedAt??snapshot.published?.releasedAt??snapshot.publishedAt;
  return when?releaseDateFormat.format(new Date(when)):'First publication date (set when published)';
}
function releaseValues(){
  const values=Object.fromEntries(Object.entries(releaseInputs).map(([field,id])=>[field,$(id).value]));
  values.product=$('releaseProduct').value;

  const badge=$('releaseBadge').value;
  if(badge!==releaseBadge(releaseEntry))values.badgeOverride=badge;
  const date=$('releaseDate').value;
  if(date!==(releaseEntry.releaseDateOverride??''))values.releaseDateOverride=date;
  return values;
}
function parseReleaseBlocks(text){
  return text.split(/\n[ \t]*\n(?:[ \t]*\n)*/).filter(Boolean).map(block=>{
    const lines=block.split('\n');
    if(lines.length===1&&/^#{2,3} \S/.test(block)){
      const pos=block.indexOf(' ');return ['h'+pos,block.slice(pos+1)];
    }
    if(lines.every(line=>/^(?:- |  - )\S/.test(line))){
      const roots=[],stack=[];
      lines.forEach(line=>{
        const child=line.startsWith('  - '),value=line.slice(child?4:2);
        if(child&&stack.length)stack[stack.length-1].children.push({text:value,children:[]});
        else{const item={text:value,children:[]};roots.push(item);stack.length=0;stack.push(item);}
      });
      return ['nested-ul',roots];
    }
    return ['p',block];
  });
}
function makeReleaseList(items,make){
  const ul=make('ul');
  items.forEach(item=>{
    const li=make('li');li.textContent=item.text;
    if(item.children.length)li.append(makeReleaseList(item.children,make));
    ul.append(li);
  });
  return ul;
}

function releasePaint(snapshot,container){
  const version=document.createElement('div'),title=document.createElement('h4'),notes=document.createElement('p');
  version.className='note';version.textContent=snapshot.version;
  title.textContent=snapshot.title;
  const badge=releaseBadge(snapshot),meta=document.createElement('p');
  meta.className='note';meta.textContent=releasePublicDate(snapshot)+(badge?' · '+badge:'');
  if(snapshot.legacy){
    const {blocks}=snapshot.legacy;
    const content=blocks.map(([tag,value])=>{
      const node=document.createElement(['h2','h3','ul'].includes(tag)?tag:'p');
      if(tag==='ul'){
        for(const text of value){const li=document.createElement('li');li.textContent=text;node.append(li);}
      }else{node.textContent=value;if(tag==='p')node.className='release-text';}
      return node;
    });
    $(container).replaceChildren(version,title,meta,...content);
  }else{
    const blocks=parseReleaseBlocks(snapshot.notes).map(([tag,value])=>{
      if(tag==='nested-ul')return makeReleaseList(value,tag=>document.createElement(tag));
      const node=document.createElement(tag);
      node.textContent=value;
      if(tag==='p')node.className='release-text';
      return node;
    });
    $(container).replaceChildren(version,title,meta,...blocks);
  }
}
function releaseControls(){
  const has=!!releaseEntry,can=has&&!releaseWriting&&!releaseNeedsRefresh,reading=reads.has('releaseEditor');
  $('releaseNew').disabled=!releaseListReady||releaseWriting||releaseNeedsRefresh;
  $('releaseSelect').disabled=!releaseListReady||releaseWriting||releaseNeedsRefresh;
  $('releaseFields').disabled=!can;
  $('releaseSave').disabled=!can||(!dirty&&releaseEntry.revision>0);
  $('releasePreview').disabled=!can||dirty||reading||reads.has('releasePreview')||!!releaseEntry.archiveCollision||releaseEntry.revision<=releaseEntry.publishedRevision;
  $('releasePublish').disabled=!can||dirty||!releaseReview;
  $('releaseDelete').disabled=!can||reading||releaseEntry.revision<1;
}
function clearReleaseReview(){
  cancelRead('releasePreview');releaseReview=null;
  $('releaseReview').classList.add('hidden');$('releaseReviewContent').replaceChildren();
  feedback('releasePreviewStatus');
}
function showRelease(entry){
  clearReleaseReview();releaseEntry=entry;setDirty(false);
  $('releaseForm').classList.toggle('hidden',!entry);
  const live=entry?.published||entry?.archiveFallback;
  $('releaseLive').classList.toggle('hidden',!live);
  $('releaseLiveHeading').textContent=entry?.archiveFallback?'Original public archive entry':entry?.publishedArchiveCollision?'Stored snapshot (not shown on Patch Notes)':'Current public snapshot';
  $('releaseLive').open=false;$('releaseLiveContent').replaceChildren();
  $('releaseState').textContent=!entry?'':!entry.revision?'Unsaved draft':!entry.published?(entry.legacy?'Original archive remains live · private draft revision ':'Private draft · revision ')+entry.revision:
    'Public revision '+entry.publishedRevision+' · '+(entry.publishedRevision===entry.revision?'Draft matches the public version.':'Draft revision '+entry.revision+' has unpublished changes.');
  if(entry?.archiveCollision)$('releaseState').textContent+=' This record conflicts with the archive and cannot be published here as-is.';
  $('releaseVersion').readOnly=!!entry?.legacy;
  $('releaseHelp').textContent=entry?.legacy
    ?'Use ## major headings, ### subheadings, - bullets, and two spaces before - for nested bullets. Keep list lines together; separate sections with blank lines. Historical version labels are fixed.'
    :'Use ## headings, ### subheadings, - bullets, and two spaces before - for nested bullets. Separate blocks with blank lines. Preview before publishing.';
  for(const [field,id] of Object.entries(releaseInputs))$(id).value=entry?.[field]||'';
  $('releaseProduct').value=entry?.product==='admin'?'admin':'songbook';

  $('releaseBadge').value=releaseBadge(entry);
  $('releaseDate').value=entry?.releaseDateOverride??'';
  if(live)releasePaint(live,'releaseLiveContent');
  releaseControls();
}
function releaseSelectLabel(entry){
  if(entry.archiveCollision)return entry.version+' — '+entry.title+' (archive conflict)';
  return (entry.product==='admin'?'Admin':'Songbook')+' · '+entry.version+' — '+entry.title+(entry.publishedRevision===0?(entry.legacy?' (archive · draft)':' (draft)'):entry.revision!==entry.publishedRevision?' (unpublished changes)':' (published)');
}
function releaseList(entries){
  window.releaseProductEntries=entries;

  optionList($('releaseSelect'),[],'Choose a saved release');
  entries.forEach(entry=>{
    const option=document.createElement('option');option.value=entry.id;option.textContent=releaseSelectLabel(entry);$('releaseSelect').append(option);
  });
  if(releaseEntry?.revision)$('releaseSelect').value=releaseEntry.id;
  $('releaseProductFilter').dispatchEvent(new Event('change'));

}
function releaseUpsert(entry){
  let option=[...$('releaseSelect').options].find(o=>o.value===entry.id);
  if(!option){option=document.createElement('option');option.value=entry.id;$('releaseSelect').append(option);}
  option.textContent=releaseSelectLabel(entry);$('releaseSelect').value=entry.id;$('releaseEmpty').textContent='';
}
function selectRelease(id){
  const seq=++releaseSequence;
  cancelRead('releaseEditor');feedback('releaseEditorStatus');feedback('releaseWriteStatus');showRelease(null);
  $('releaseSelect').value=id;
  if(!id){$('releaseEmpty').textContent='Choose a saved release or start a new draft.';return;}
  $('releaseEmpty').textContent='';
  const request=read('releaseEditor',id,{surface:'releases',status:'releaseEditorStatus',content:'releaseForm',label:'Loading the saved release…',
    retry:()=>selectRelease(id),request:signal=>api('adminReleaseGet',{id},signal),render:r=>{
      if(seq!==releaseSequence)return;
      if(r.entry?.id!==id)throw new TransportError('response');
      showRelease(r.entry);releaseNeedsRefresh=false;
    }});
  releaseControls();return request.finally(releaseControls);
}
function leaveReleaseNotes(){
  releaseSequence++;cancelRead('releases');cancelRead('releaseEditor');releaseListReady=false;releaseNeedsRefresh=false;
  feedback('releaseListStatus');feedback('releaseWriteStatus');feedback('releaseEditorStatus');
  showRelease(null);releaseList([]);$('releaseEmpty').textContent='';
}
function loadReleaseNotes(force=false,sessionChanged=false){
  if(releaseWriting&&!sessionChanged){notice('Wait for the release note operation to finish before refreshing.','error');return;}
  if(force&&dirty&&!releaseNeedsRefresh&&!confirm('Discard unsaved changes and refresh?'))return;
  const id=releaseEntry?.id||$('releaseSelect').value;
  leaveReleaseNotes();
  return read('releases','list',{status:'releaseListStatus',content:'releaseSelect',label:'Loading release notes…',
    retry:()=>loadReleaseNotes(true),request:signal=>api('adminReleaseList',{},signal),render:r=>{
      if(!Array.isArray(r.entries))throw new TransportError('response');
      releaseListReady=true;releaseList(r.entries);releaseControls();
      if(id&&r.entries.some(e=>e.id===id))selectRelease(id);
      else $('releaseEmpty').textContent=r.entries.length?'Choose a saved release or start a new draft.':'No saved drafts yet. Start a new draft.';
    }});
}
function newRelease(){
  if(!releaseListReady||releaseWriting||releaseNeedsRefresh||dirty&&!confirm('Discard unsaved changes?'))return;
  const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
  const hex=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join(''),id='REL-'+[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
  selectRelease('');showRelease({id,revision:0,publishedRevision:0});$('releaseEmpty').textContent='';$('releaseVersion').focus();
}
function previewRelease(){
  if($('releasePreview').disabled)return;
  clearReleaseReview();feedback('releaseWriteStatus');
  const {id,revision}=releaseEntry,seq=releaseSequence;
  const request=read('releasePreview',id+':'+revision,{surface:'releases',status:'releasePreviewStatus',content:'releaseForm',label:'Preparing the public preview…',
    retry:previewRelease,request:signal=>api('adminReleasePreview',{id,revision},signal),render:r=>{
      if(dirty||seq!==releaseSequence)return;
      if(r.entry?.id!==id||r.entry.revision!==revision||typeof r.reviewToken!=='string')throw new TransportError('response');
      releaseReview=r.reviewToken;releasePaint(r.entry,'releaseReviewContent');
      $('releasePublishHelp').textContent=r.entry.published||r.entry.legacy?'This updates the existing card in place on Patch Notes. No notifications are sent.':'This makes the preview above public immediately. No notifications are sent.';
      $('releaseReview').classList.remove('hidden');releaseControls();$('releaseReviewHeading').focus();
    }});
  releaseControls();return request.finally(releaseControls);
}
async function writeRelease(publish){
  const button=$(publish?'releasePublish':'releaseSave');
  if(button.disabled||!releaseEntry||releaseWriting)return;
  const {id,revision}=releaseEntry,token=session()?.sessionToken,seq=releaseSequence,reviewToken=releaseReview;
  const values=releaseValues();
  if(!publish&&!$('releaseForm').reportValidity())return;
  releaseWriting=true;releaseControls();busy(button,true);feedback('releaseWriteStatus');
  const stop=beginLoading('releases',publish?'Publishing release notes…':'Saving the private draft…','releaseForm');
  const current=()=>seq===releaseSequence&&session()?.sessionToken===token;
  try{
    const r=publish?await api('adminReleasePublish',{reviewToken,confirmed:true}):await api('adminReleaseSave',{id,revision,...values});
    if(!current())return;
    const entry=requireRecord(r,'entry',x=>x?.id===id&&Number.isSafeInteger(x.revision)&&(publish?
      x.revision===revision&&x.publishedRevision===revision&&x.published&&releaseBadge(x.published)===releaseBadge(releaseEntry)&&
        (x.published.releaseDateOverride??'')===(releaseEntry.releaseDateOverride??''):
      x.revision>=revision&&x.revision<=revision+1&&(values.badgeOverride===undefined||x.badgeOverride===values.badgeOverride)&&
        (values.releaseDateOverride===undefined||x.releaseDateOverride===values.releaseDateOverride)));
    showRelease(entry);releaseUpsert(entry);
    if(publish)invalidateAdminAudit();
    feedback('releaseWriteStatus',publish?(r.unchanged?'This revision was already published.':'Published to Patch Notes.'):(r.unchanged?'The draft is already saved.':'Draft saved privately.'),'good');
  }catch(e){
    if(!current())return;
    const uncertain=writeUnknown(e)||e.code==='RELEASE_UNCERTAIN';
    if(uncertain||e.code==='CONFLICT'||e.code==='RELEASES_UNAVAILABLE'){
      releaseNeedsRefresh=true;clearReleaseReview();
      if(publish)invalidateAdminAudit();
    }
    feedback('releaseWriteStatus',writeMessage(e,'Use Refresh to verify the saved release'),'error');
  }finally{
    releaseWriting=false;stop();busy(button,false);releaseControls();
  }
}
async function deleteRelease(){
  const button=$('releaseDelete');
  if(button.disabled||!releaseEntry||releaseWriting)return;
  const {id,revision,publishedRevision,version,title,legacy}=releaseEntry;
  const consequence=legacy
    ? publishedRevision
      ? 'The published release and its original public archive entry will both be hidden.'
      : 'Even though this imported draft is private, deleting it also hides the matching original public archive entry.'
    : publishedRevision&&!releaseEntry.publishedArchiveCollision?'Its published note will also be removed from Patch Notes.':'This does not remove any original public archive entry.';
  const fallback=legacy?'\n\nBrowsers that have not received the deletion can still show the original archive if the feed is unavailable.':'';
  if(!confirm(`Delete ${version} — ${title}?\n\n${consequence}\n\nThis permanently hides the release from Admin; there is no undo. Saved content and history are retained in storage for audit.${fallback}${dirty?'\n\nUnsaved edits will be discarded.':''}`))return;
  const token=session()?.sessionToken,seq=releaseSequence;
  const current=()=>seq===releaseSequence&&session()?.sessionToken===token;
  clearReleaseReview();releaseWriting=true;releaseControls();busy(button,true);feedback('releaseWriteStatus');
  const stop=beginLoading('releases','Deleting the selected release…','releaseForm');
  try{
    const r=await api('adminReleaseDelete',{id,revision,publishedRevision,confirmed:true});
    if(!current())return;
    requireSuccess(r,'The server rejected the deletion.');
    if(r.id!==id||r.deleted!==true)throw new TransportError('response');
    showRelease(null);
    [...$('releaseSelect').options].find(o=>o.value===id)?.remove();
    $('releaseSelect').value='';
    $('releaseEmpty').textContent=$('releaseSelect').options.length>1?'Choose a saved release or start a new draft.':'No saved drafts yet. Start a new draft.';
    invalidateAdminAudit();
    feedback('releaseWriteStatus',r.unchanged?'This release was already deleted.':'Release deleted. Its history was kept for audit.','good');
    $('releaseSelect').disabled=false;$('releaseSelect').focus();
  }catch(e){
    if(!current())return;
    const uncertain=writeUnknown(e)||e.code==='RELEASE_UNCERTAIN';
    if(uncertain||e.code==='CONFLICT'||e.code==='RELEASES_UNAVAILABLE'){
      releaseNeedsRefresh=true;
      if(uncertain)invalidateAdminAudit();
    }
    feedback('releaseWriteStatus',writeMessage(e,'Use Refresh to verify whether the release is still listed'),'error');
  }finally{
    releaseWriting=false;stop();busy(button,false);releaseControls();
  }
}
$('releaseNew').onclick=newRelease;
$('releaseDelete').onclick=deleteRelease;
$('releaseProductFilter').onchange=()=>{const v=$('releaseProductFilter').value;[...$('releaseSelect').options].forEach(o=>{if(!o.value)return;const e=(window.releaseProductEntries||[]).find(x=>x.id===o.value);o.hidden=!!e&&v!=='all'&&(e.product||'songbook')!==v;});};
$('releaseSelect').onchange=()=>{
  if(dirty&&!confirm('Discard unsaved changes?')){$('releaseSelect').value=releaseEntry.revision?releaseEntry.id:'';return;}
  selectRelease($('releaseSelect').value);
};
$('releaseForm').onsubmit=e=>{e.preventDefault();writeRelease(false);};
$('releasePreview').onclick=previewRelease;
$('releasePublish').onclick=()=>writeRelease(true);
function markReleaseDirty(){
  if(releaseWriting||!releaseEntry)return;
  setDirty(true);editorInputRevision++;clearReleaseReview();feedback('releaseWriteStatus');releaseControls();
}
Object.values(releaseInputs).forEach(id=>$(id).addEventListener('input',markReleaseDirty));
$('releaseBadge').addEventListener('change',markReleaseDirty);
$('releaseProduct').addEventListener('change',markReleaseDirty);

$('releaseDate').addEventListener('input',markReleaseDirty);
window.addEventListener('beforeunload',e=>{if(releaseWriting){e.preventDefault();e.returnValue='';}});

window.addEventListener('storage',e=>{
  if((e.key===SESSION_KEY||e.key===null)&&activeTab==='releases'){
    leaveReleaseNotes();
    if(session())loadReleaseNotes(false,true);else expireSession();
  }
});
const v160Sections={
  notifications:['Notification Center','Recent submissions and maintenance status, read separately by each admin profile.'],
  diagnostics:['Diagnostics','Run bounded, read-only checks or review a guarded public cache rebuild.'],
  roles:['Access Roles','Manage explicitly granted roles without altering legacy administrator access.']
};
Object.assign(headings,v160Sections);

// Responsive drawer: keyboard accessible, closes on navigation, Escape and outside tap.
const adminMobileMenu=$('adminMobileMenu'),adminNavBackdrop=$('adminNavBackdrop'),adminSidebar=$('adminSidebar');
function setAdminMobileNav(open){
  const enabled=Boolean(open)&&window.matchMedia('(max-width:900px)').matches;
  document.body.classList.toggle('admin-nav-open',enabled);
  adminMobileMenu.setAttribute('aria-expanded',String(enabled));
  adminMobileMenu.setAttribute('aria-label',enabled?'Close Admin navigation':'Open Admin navigation');
  adminNavBackdrop.hidden=!enabled;
  document.documentElement.classList.toggle('admin-mobile-menu-open',enabled);
  if(enabled)adminSidebar.querySelector('button:not([hidden]),summary')?.focus();
}
adminMobileMenu.addEventListener('click',()=>setAdminMobileNav(!document.body.classList.contains('admin-nav-open')));
adminNavBackdrop.addEventListener('click',()=>setAdminMobileNav(false));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('admin-nav-open')){setAdminMobileNav(false);adminMobileMenu.focus();}});
window.addEventListener('resize',()=>{if(window.innerWidth>900)setAdminMobileNav(false);});
document.querySelectorAll('#adminSidebar [data-tab]').forEach(button=>button.addEventListener('click',()=>setAdminMobileNav(false)));
function applyAdminRole(){
  const role=data.admin?.role||'Administrator',moderator=role==='Moderator';
  document.querySelectorAll('[data-tab]').forEach(b=>{b.hidden=b.dataset.tab==='attention'||(b.dataset.tab==='roles'?role!=='Owner':moderator?b.dataset.tab!=='notifications':['notifications','diagnostics','roadmap'].includes(b.dataset.tab));});
  $('globalSearchOpen').hidden=moderator;
  $('adminRole').textContent=role;
    document.querySelectorAll('.nav-group').forEach(g=>{g.hidden=![...g.querySelectorAll('button[data-tab]')].some(b=>!b.hidden);});
  if((moderator&&activeTab!=='notifications')||(role!=='Owner'&&activeTab==='roles'))adminTab(moderator?'notifications':'overview');
}
const notificationLabels={report:'New report',idea:'New idea',request:'New song request',maintenance:'Maintenance failure'};
let visibleNotifications=[],notificationWriting=false;
function renderNotifications(r){
  visibleNotifications=r.items.filter(x=>!x.read).map(x=>x.key);
  $('markNotifications').disabled=!visibleNotifications.length||notificationWriting;
  $('notificationCount').textContent=r.unread?' ('+r.unread+')':'';
  $('notificationSources').textContent=r.sources.filter(x=>x.status!=='available').map(x=>`${notificationLabels[x.type]}: ${x.status==='limited'?'partial recent scan':x.status==='no-source'?'no source sheet yet':'source could not be read'}`).join(' · ');
  $('notificationList').innerHTML=r.items.map(x=>{
    const canOpen=data?.admin?.role!=='Moderator'&&x.type!=='maintenance';
    return `<div class="stack-item"><div class="item-head"><strong>${esc(notificationLabels[x.type])}</strong><span class="badge">${x.read?'Read':'Unread'}</span></div><p class="meta">${esc(x.id)} · ${fmt(x.date)} · ${x.kind==='record'?'Stored submission':'Inferred from a stored '+esc(x.status)+' run status'}</p>${canOpen?`<button class="btn" type="button" data-open-notification="${esc(x.type)}" data-notification-id="${esc(x.id)}">Open record</button>`:''}</div>`;
  }).join('')||'<p class="note">No recent notifications were found in the sources checked.</p>';
  $('notificationList').querySelectorAll('[data-open-notification]').forEach(b=>b.onclick=async()=>{
    const type=b.dataset.openNotification,id=b.dataset.notificationId;
    const found=()=>type==='request'?data?.requests?.some(x=>x.id===id):data?.tickets?.some(x=>x.type===type&&x.id===id);
    if(!found())await bootstrap();
    if(activeTab!=='notifications')return;
    if(found())openAdminResult(type,id,'');else feedback('notificationsFeedback','This record is no longer available in the Admin list.','error');
  });
}
function workerHeartbeatPresentation(item,installed,now){if(!installed)return{label:'Not installed',tone:'worker-failed'};if(!item||!item.lastStartedAt)return{label:'Not recorded',tone:'worker-warning'};const started=Date.parse(item.lastStartedAt),success=Date.parse(item.lastSuccessAt||'');if(item.lastStatus==='failure')return{label:'Failed',tone:'worker-failed'};if(!Number.isFinite(started)||started>now)return{label:'Unknown',tone:'worker-warning'};if(item.lastStatus==='running'&&now-started>900000)return{label:'Stalled',tone:'worker-failed'};if(!Number.isFinite(success)||success>now||now-success>900000)return{label:'Delayed',tone:'worker-warning'};return{label:'Healthy',tone:'worker-healthy'};}
function renderWorkerHeartbeats(container,health){const records=Array.isArray(health.workerHeartbeats)?health.workerHeartbeats:null,installed=health.workers||{},now=Date.now(),heading=document.createElement('h4');heading.textContent='Scheduled worker heartbeats';container.append(heading);if(!records){const note=document.createElement('p');note.className='note';note.textContent='Worker heartbeat details are unavailable in this API response. Check the deployed Diagnostics.gs version.';container.append(note);return;}const grid=document.createElement('div');grid.className='worker-heartbeat-grid';for(const worker of ['email','broadcast']){const item=records.find(x=>x&&x.worker===worker)||null,state=workerHeartbeatPresentation(item,!!installed[worker],now),card=document.createElement('section');card.className='card worker-heartbeat';const head=document.createElement('div');head.className='worker-heartbeat-head';const title=document.createElement('strong');title.textContent=worker==='email'?'Email worker':'Broadcast worker';const badge=document.createElement('span');badge.className='badge '+state.tone;badge.textContent=state.label;head.append(title,badge);card.append(head);const dl=document.createElement('dl');const values=[['Last success',item?.lastSuccessAt?fmt(item.lastSuccessAt):'Not recorded'],['Last started',item?.lastStartedAt?fmt(item.lastStartedAt):'Not recorded'],['Last failure',item?.lastFailureAt?fmt(item.lastFailureAt):'None recorded'],['Duration',item?.lastCompletedAt?safeAdminCount(item.lastDurationMs)+' ms':'Not recorded'],['Consecutive failures',item?safeAdminCount(item.consecutiveFailures):'Not recorded']];for(const [label,value] of values){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=String(value);dl.append(dt,dd);}card.append(dl);grid.append(card);}container.append(grid);const note=document.createElement('p');note.className='note';note.textContent='Healthy means a successful heartbeat within 15 minutes. Worker completion does not confirm an email was sent.';container.append(note);}
let notificationHealthRequestId=0;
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
$('notificationHealthReload').onclick=loadNotificationHealth;
function loadNotifications(){
  if(notificationWriting)return;
  return read('notifications','latest',{status:'notificationsFeedback',content:'notificationList',button:$('notificationReload'),label:'Loading notifications…',retry:loadNotifications,request:signal=>api('adminNotifications',{},signal),render:renderNotifications});
}
$('notificationReload').onclick=loadNotifications;
$('markNotifications').onclick=async()=>{
  if(notificationWriting||!visibleNotifications.length)return;
  cancelRead('notifications');notificationWriting=true;pendingWrites.add('notifications');
  const keys=visibleNotifications.slice(),stop=beginLoading('notifications','Marking visible notifications read…','notificationList');
  working($('markNotifications'),true);working($('notificationReload'),true);feedback('notificationsFeedback');
  try{const r=requireSuccess(await api('adminNotificationsRead',{keys}),'Could not mark the notifications read.');renderNotifications(r);feedback('notificationsFeedback','Visible notifications marked read.');}
  catch(e){feedback('notificationsFeedback',writeMessage(e,'Refresh Notifications to verify their read state'),'error');}
  finally{stop();pendingWrites.delete('notifications');notificationWriting=false;working($('markNotifications'),!visibleNotifications.length);working($('notificationReload'),false);}
};

const v160ReviewKinds={
  settings:{preview:'adminSettingsPreview',commit:'adminSettingsCommit',control:'settingControls',content:'settingsRows',loading:'Saving site setting…',reload:loadSettings},
  diagnostics:{preview:'adminDiagnosticsPreview',commit:'adminDiagnosticsCommit',control:'diagnosticActions',content:'diagnosticRows',loading:'Rebuilding the public catalog cache…',reload:loadDiagnostics},
  roles:{preview:'adminRolesPreview',commit:'adminRolesCommit',control:'roleControls',content:'roleRows',loading:'Saving access role…',reload:loadRoles}
};
const v160Reviews=new Map();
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
  if(activeTab===surface&&session()){await spec.reload();feedback(status,msg,mode);}
}
for(const surface of Object.keys(v160ReviewKinds)){
  $(surface+'Confirm').onclick=()=>commitV160(surface);
  $(surface+'Cancel').onclick=()=>{clearV160Review(surface);feedback(surface+'WriteFeedback','Review canceled. No change saved.');};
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
$('loadOtherSettings').onclick=()=>read('otherSettings','latest',{surface:'settings',status:'otherSettingsFeedback',content:'otherSettingsRows',label:'Loading read-only settings…',button:$('loadOtherSettings'),request:signal=>api('adminReadSettings',{},signal),render:r=>{
  $('otherSettingsRows').innerHTML=(r.settings||[]).map(x=>`<div class="stack-item"><strong>${esc(x.name)}</strong> <span class="badge">${esc(x.value)}</span><div class="meta">${esc(x.category)} · ${esc(x.description)}</div></div>`).join('')||'<p class="note">No other settings found.</p>';
}});
function loadDiagnostics(){
  if(pendingWrites.has('diagnosticsReview'))return;
  clearV160Review('diagnostics');
  return read('diagnostics','latest',{status:'diagnosticsFeedback',content:'diagnosticRows',button:$('diagnosticRefresh'),label:'Checking diagnostics…',retry:loadDiagnostics,request:signal=>api('adminDiagnostics',{},signal),render:r=>{
    $('diagnosticRows').innerHTML=r.checks.map(check=>`<div class="stack-item"><strong>${esc(check.label)}</strong> <span class="badge">${esc(check.status)}</span><p class="note">${esc(check.detail)}</p></div>`).join('');
  }});
}
$('diagnosticRefresh').onclick=loadDiagnostics;
$('diagnosticPreview').onclick=()=>previewV160('diagnostics',{},'Validating catalog for rebuild…',r=>`Rebuild and verify the public catalog cache for ${r.count} songs. This will not modify any catalog or request rows.`);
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
$('roleForm').onsubmit=e=>{
  e.preventDefault();return previewV160('roles',{profileId:$('roleProfile').value.trim().toUpperCase(),role:$('roleValue').value},'Previewing access change…',r=>`${r.name} (${r.profileId}): ${r.before} → ${r.after}. Confirm only if this is the intended account.`);
};
$('roleForm').oninput=()=>clearV160Review('roles');

const usageFeatures={search:'Search',filters:'Filters',randomizer:'Random song',spotify_click:'Spotify button clicks'};
// Reuse the existing rendered usage panels for short return visits.
// Never persist authenticated Admin data; explicit Refresh always refetches.
let usageAnalyticsLoadedAt=0,usageAnalyticsLoadedDays=null,usageAnalyticsLoadedToken=null;
const USAGE_ANALYTICS_REUSE_MS=60000;
function loadUsageAnalytics(force=false){
  const days=$('analyticsPeriod').value==='7'?7:30;
  const token=session()?.sessionToken||'';
  if(!force&&token&&usageAnalyticsLoadedToken===token&&usageAnalyticsLoadedDays===days&&
     Date.now()-usageAnalyticsLoadedAt<USAGE_ANALYTICS_REUSE_MS&&$('usagePanels').childElementCount){
    feedback('usageFeedback');return Promise.resolve();
  }
  return read('usageAnalytics',String(days),{surface:'analytics',status:'usageFeedback',content:'usagePanels',label:'Loading Songbook usage…',retry:loadUsageAnalytics,request:signal=>api('adminUsageAnalytics',{days},signal),fail:()=>$('usagePanels').replaceChildren(),render:r=>{
    const traffic=r.traffic,rank=(result,label)=>result.available?(result.items.length?bars(result.items.map(label)):'<p class="note">No matching active records.</p>'):'<p class="note">This ranking could not be verified from its source sheets.</p>';
    const daily=traffic.days.length?bars(traffic.days.map(x=>({label:x.day+(x.limited?' (capped)':''),count:x.browsers}))):'<p class="note">No opted-in activity recorded for this period. Unobserved dates are not shown.</p>';
    const features=traffic.features.length?bars(traffic.features.map(x=>({label:usageFeatures[x.key]||x.key,count:x.count}))):'<p class="note">No feature telemetry recorded yet.</p>';
    $('usagePanels').innerHTML=`<div class="card detail"><h2>Visitors by day</h2><p class="note">Approximate unique daily browsers · ${esc(traffic.scope)} · up to ${safeAdminCount(traffic.windowDays)} days. No data before collection. Capped days can undercount.</p>${daily}</div><div class="card detail"><h2>Most-used index features</h2><p class="note">Approximate opted-in browser-days using each feature; not total actions. Spotify clicks are not plays.</p>${features}</div><div class="card detail"><h2>Most-followed public profiles</h2><p class="note">Current active follower links, counted once per follower.</p>${rank(r.followers,x=>({label:x.name,count:x.count}))}</div><div class="card detail"><h2>Top favorited songs</h2><p class="note">Current active favorites matched to published songs, counted once per profile.</p>${rank(r.favorites,x=>({label:[x.artist,x.title,x.tuning].filter(Boolean).join(' — '),count:x.count}))}</div>`;
    usageAnalyticsLoadedDays=days;usageAnalyticsLoadedToken=token;usageAnalyticsLoadedAt=Date.now();
  }});
}


// Phase 4: consolidate existing authorized health surfaces without altering
// notification delivery, backend actions, or moderator-only notifications.
let activeHealthView='storage';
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
function syncHealthDeliveryPlacement(){
  const card=$('notificationHealthResults')?.closest('.card');
  const destination=data?.admin?.role==='Moderator'?$('notificationList')?.parentElement:$('healthDeliveryPanel');
  if(card&&destination&&card.parentElement!==destination){destination.append(card);card.classList.add('health-delivery-card');}
}
function initializeHealthCenter(){
  // Keep delivery health in Notifications for the restricted Moderator role.
  // Administrators see the same original card in System Health after bootstrap.
  const diagnostics=$('diagnostics'),diagnosticsPanel=$('healthDiagnosticsPanel');
  if(diagnostics&&diagnosticsPanel){
    while(diagnostics.firstChild)diagnosticsPanel.append(diagnostics.firstChild);
    diagnostics.hidden=true;
  }
  document.querySelectorAll('[data-health-view]').forEach(button=>button.addEventListener('click',()=>showHealthView(button.dataset.healthView)));
  showHealthView('storage');
}
initializeHealthCenter();

load();
