(() => {
'use strict';
const API='https://script.google.com/macros/s/AKfycbx5EPKuoSLjsOj94G1Dufnq1PzZwuNo0cMUQ8ZMMns9fbKO67HFDgHr0zu7lkAAWOPI/exec',SESSION_KEY='shopSongbookProfileSessionV2',TIMEOUT_MS=25000;
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=v=>{if(!v)return'—';const d=new Date(v);return isNaN(d)?String(v):d.toLocaleString();};
const session=()=>{try{const s=JSON.parse(localStorage.getItem(SESSION_KEY)||'null');return s&&!s.needsReauth&&s.sessionToken?s:null;}catch{return null;}};
class TransportError extends Error{constructor(kind){super(kind);this.kind=kind;}}
let data={tickets:[],requests:[],profiles:[],statuses:{report:[],idea:[],request:[],profile:['Active','Suspended']}},selectedTicket='',selectedRequest='',selectedProfile='',dirty=false,requestEditorRevision=0,epoch=0,activeTab='tickets',bootstrapPromise=null;
const pendingWrites=new Set(),needsVerification=new Map(),reads=new Map(),sectionCache=new Map(),TTL={tickets:60000,requests:30000,profiles:60000};
let activeWrite=null;
function setDirty(value){dirty=!!value;}
function safeAdminCount(value){const n=Number(value);return Number.isSafeInteger(n)&&n>=0?n:0;}
function feedback(id,message='',state='',retry){const box=$(id);if(!box)return;box.dataset.state=state;box.textContent=message;if(retry){const b=document.createElement('button');b.className='btn';b.type='button';b.textContent='Retry';b.onclick=retry;box.append(b);}}
function readMessage(e){return e.kind==='timeout'?'The request timed out. Try again.':e.kind==='response'?'The server did not return a usable response.':e.kind==='connection'?'Could not reach the server.':e.message||'Try again.';}
function writeUnknown(e){return ['timeout','response','connection','superseded'].includes(e.kind);}
function writeMessage(e,check){return writeUnknown(e)?'No confirmation was received. The change may have been applied. '+check+' before trying again.':e.message;}
function requireSuccess(r,fallback){if(!r?.success){const e=Error(r?.message||fallback);e.code=r?.code;throw e;}return r;}
function requireRecord(r,name,matches){requireSuccess(r,'The server rejected the save.');if(!matches(r[name]))throw new TransportError('response');return r[name];}
function working(button,on){if(button){button.disabled=on;button.setAttribute('aria-busy',String(on));}}
function beginLoading(surface,label){const el=$(surface+'Loading')||$('profileDialogLoading');if(el)el.textContent=label;return ()=>{if(el&&el.textContent===label)el.textContent='';};}
function notice(message,type=''){const el=$('notice');el.textContent=message;el.className='status show '+type;}
function optionList(el,values,all){el.replaceChildren();if(all){const o=document.createElement('option');o.value='';o.textContent=all;el.append(o);}values.forEach(v=>{const o=document.createElement('option');o.value=v;o.textContent=v;el.append(o);});}
function invalidateAdminAudit(){} // Audit is server-owned; no local audit cache in Community.
function invalidateAttentionCache(){} // Overview preview is independently fetched when opened.
function syncLoading(){}
async function api(action,payload={},signal){
 const s=session();if(!s)throw new TransportError('superseded');const ctl=new AbortController();let reason='',rejectInterrupt;
 const interrupt=new Promise((_,reject)=>{rejectInterrupt=kind=>{if(reason)return;reason=kind;ctl.abort();reject(new TransportError(kind));};});
 const timer=setTimeout(()=>rejectInterrupt('timeout'),TIMEOUT_MS),abort=()=>rejectInterrupt('superseded');signal?.addEventListener('abort',abort,{once:true});
 try{const r=await Promise.race([interrupt,(async()=>{let response;try{response=await fetch(API,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action,sessionToken:s.sessionToken,...payload}),signal:ctl.signal,cache:'no-store'});}catch(e){throw new TransportError('connection');}if(!response.ok)throw new TransportError('response');let body;try{body=await response.json();}catch{throw new TransportError('response');}if(typeof body?.success!=='boolean')throw new TransportError('response');return body;})()]);
 if(signal?.aborted||session()?.sessionToken!==s.sessionToken)throw new TransportError('superseded');return r;
 }catch(e){if(!reason&&!e.kind&&e instanceof Error)throw e;throw new TransportError(reason||e.kind||'connection');}finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
function cancelRead(slot){const job=reads.get(slot);if(job){job.controller.abort();reads.delete(slot);}}
function read(slot,key,{status,content,label,retry,request,render,fail}){
 const existing=reads.get(slot);if(existing?.key===key)return existing.promise;cancelRead(slot);
 const ctl=new AbortController(),token=session()?.sessionToken,release=beginLoading(slot==='history'?'tickets':slot,label),job={key,controller:ctl};reads.set(slot,job);feedback(status);
 job.promise=(async()=>{try{const r=requireSuccess(await request(ctl.signal),'Request failed.');if(reads.get(slot)!==job||session()?.sessionToken!==token)return;await render(r);}catch(e){if(reads.get(slot)===job&&e.kind!=='superseded'){fail?.();feedback(status,readMessage(e),'error',retry);}}finally{release();if(reads.get(slot)===job)reads.delete(slot);}})();return job.promise;
}
function gate(message){$('app').classList.add('hidden');$('gate').hidden=false;feedback('gateText',message);}
function show(){ $('gate').hidden=true;$('app').classList.remove('hidden'); }
function invalidateSection(name){sectionCache.delete(name);}
function filteredTickets(){const q=$('ticketSearch').value.toLowerCase(),type=$('ticketType').value,status=$('ticketStatus').value,priority=$('ticketPriority').value,assignee=$('ticketAssignee').value.toLowerCase(),tag=$('ticketTag').value.toLowerCase();return data.tickets.filter(t=>(!type||t.type===type)&&(!status||t.status===status)&&(!priority||t.priority===priority)&&(!assignee||(t.assignedTo||'').toLowerCase().includes(assignee))&&(!tag||(t.tags||'').toLowerCase().includes(tag))&&(!q||[t.id,t.title,t.submitter,t.profileId].join(' ').toLowerCase().includes(q)))}
function safeAdminCount(value){const n=typeof value==='number'?value:(typeof value==='string'&&/^\d+$/.test(value.trim())?Number(value.trim()):NaN);return Number.isSafeInteger(n)&&n>=0?n:0;}
function renderTickets(){if(!sectionCache.has('tickets')&&reads.has('tickets')){$('ticketList').innerHTML='<div class="empty" role="status">Loading tickets…</div>';return;}const rows=filteredTickets();$('ticketList').innerHTML=rows.length?rows.map(t=>`<button class="item ${selectedTicket===t.type+':'+t.id?'active':''}" data-ticket="${esc(t.type+':'+t.id)}"><div class="item-head"><span class="item-title">${esc(t.title)}</span><span class="badge">${esc(t.status)}</span></div><div class="meta">${esc(t.id)} · ${esc(t.submitter)} · ${esc(t.priority||'Normal')} · ${safeAdminCount(t.boosts)} Boost${safeAdminCount(t.boosts)===1?'':'s'}</div></button>`).join(''):'<div class="empty">No matching tickets.</div>';document.querySelectorAll('[data-ticket]').forEach(b=>b.onclick=()=>showTicket(b.dataset.ticket))}
function showTicket(key,withHistory=true){if(dirty&&!confirm('Discard unsaved changes?'))return;setDirty(false);cancelRead('history');selectedTicket=key;renderTickets();const [type,id]=key.split(':'),t=data.tickets.find(x=>x.type===type&&x.id===id);if(!t)return;const statuses=data.statuses[type];$('ticketDetail').innerHTML=`<h2>${esc(t.title)}</h2><p class="meta"><span class="copy" data-copy="${esc(t.id)}">${esc(t.id)}</span> · ${esc(type)} · ${fmt(t.submitted)}</p><div class="detail-grid"><div><small>Submitter</small><span>${esc(t.submitter)}${t.profileId?' · '+esc(t.profileId):''}</span></div><div><small>Contact</small><span>${esc(t.email||'Not provided')}</span></div><div><small>Status</small><span>${esc(t.status)}</span></div><div><small>Boosts</small><span>${safeAdminCount(t.boosts)}</span></div></div><h3>Submission</h3><p>${esc(t.description)||'No description provided.'}</p>${Object.entries(t.details||{}).filter(x=>x[1]).map(x=>`<p><strong>${esc(x[0])}:</strong> ${esc(x[1])}</p>`).join('')}<div class="editor"><label>Status<select id="editTicketStatus">${statuses.map(s=>`<option${s===t.status?' selected':''}>${esc(s)}</option>`).join('')}</select></label><div class="editor-row"><label>Priority<select id="editTicketPriority">${['Low','Normal','High','Critical'].map(v=>`<option${v===(t.priority||'Normal')?' selected':''}>${v}</option>`).join('')}</select></label><label>Assigned profile<select id="editTicketAssignee"><option value="">Unassigned</option>${data.profiles.filter(p=>p.status==='Active').map(p=>`<option value="${esc(p.profileId)}"${p.profileId===t.assignedTo?' selected':''}>${esc(p.displayName)} · ${esc(p.profileId)}</option>`).join('')}</select></label></div><label>Tags<small>Comma-separated, up to eight.</small><input id="editTicketTags" maxlength="250" value="${esc(t.tags||'')}"></label><label>Related ticket IDs<small>Comma-separated RPT- or IDEA- IDs.</small><input id="editRelatedTickets" maxlength="250" value="${esc(t.relatedTickets||'')}"></label><p class="note">Resolved: ${fmt(t.resolvedAt)}</p><label>Public reply<small>Visible to users on the ticket.</small><textarea id="editPublicReply" maxlength="2000">${esc(t.publicReply)}</textarea></label><label>Private admin notes<small>Stored for admins only.</small><textarea id="editPrivateNotes" maxlength="4000">${esc(t.privateNotes)}</textarea></label><div id="ticketSaveFeedback" class="feedback" role="status"></div><button id="saveTicket" class="btn primary">Save ticket</button></div><div class="ticket-history"><h3>Ticket activity</h3><div id="ticketHistoryFeedback" class="feedback" role="status"></div><div id="ticketHistory" class="note"></div></div>`;$('saveTicket').onclick=saveTicket;syncWrite('ticket:'+key,'saveTicket','ticketSaveFeedback');if(withHistory)loadTicketHistory(type,id);document.querySelector('[data-copy]').onclick=e=>navigator.clipboard?.writeText(e.currentTarget.dataset.copy)}
function syncWrite(key,button,status){
  const b=$(button);if(!b)return;
  const pending=pendingWrites.has(key),message=needsVerification.get(key);
  working(b,pending);b.disabled=pending||!!message;
  feedback(status,message||'',message?'error':'');
}
// An uncertain write is NEVER retried. Read the saved record from the backend
// and confirm every submitted field before reporting success.
function sameSavedValue(field,actual,expected){
 const clean=v=>String(v??'').replace(/\r\n/g,'\n').trim();
 if(field==='tags'||field==='relatedTickets'){
  const tokens=v=>clean(v).split(',').map(x=>x.trim()).filter(Boolean);
  const a=tokens(actual),b=tokens(expected);
  return a.length===b.length&&a.every((v,i)=>v===b[i]);
 }
 return clean(actual)===clean(expected);
}
async function verifyUncertainCommunityWrite(section,id,type,fields){
 const r=requireSuccess(await api('adminSectionData',{section}),'Could not verify the saved change.');
 if(r.section!==section||!Array.isArray(r[section]))throw new TransportError('response');
 const saved=r[section].find(x=>x.id===id&&(section!=='tickets'||x.type===type));
 if(!saved)return {verified:false,reason:'The updated record was not returned.'};
 const mismatches=Object.entries(fields).filter(([name,value])=>
  !Object.prototype.hasOwnProperty.call(saved,name)||!sameSavedValue(name,saved[name],value)
 ).map(([name])=>name);
 if(mismatches.length)return {verified:false,reason:'Could not confirm: '+mismatches.join(', ')+'.'};
 // Only verified records enter the normal page cache.
 data[section]=r[section];Object.assign(data.statuses,r.statuses||{});
 sectionCache.set(section,{token:session()?.sessionToken,at:Date.now(),records:r[section],statuses:r.statuses||{}});
 return {verified:true,saved};
}
async function saveTicket(){
    if(activeWrite)return;activeWrite='saveTicket';try{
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
    invalidateSection('tickets');invalidateAttentionCache();invalidateAdminAudit();notice(r.unchanged?'No ticket changes to save.':'Ticket saved.','good');
  }catch(e){
      message=writeMessage(e,'Refresh this section and check the ticket activity or History Recovery');
      if(writeUnknown(e)||e.code==='PARTIAL_UPDATE'){
        notice('No confirmation received. Checking the saved ticket…');
        feedback('ticketSaveFeedback','Verifying saved ticket…');
        try{
          const check=await verifyUncertainCommunityWrite('tickets',id,type,Object.fromEntries(Object.keys(fields).map(name=>[name,payload[name]])));
          if(check.verified){
            needsVerification.delete(writeKey);message='';setDirty(false);
            invalidateAttentionCache();invalidateAdminAudit();
            notice('Ticket changes saved and verified.','good');
            if(selectedTicket===key)showTicket(key,activeTab==='tickets');else renderTickets();
          }else{
            message+=' '+check.reason;
            needsVerification.set(writeKey,message);invalidateAdminAudit();notice(message,'error');
          }
        }catch(verificationError){
          message+=' Verification also failed: '+readMessage(verificationError);
          needsVerification.set(writeKey,message);invalidateAdminAudit();notice(message,'error');
        }
      }else{
        if(/needs verification before retrying/i.test(message))needsVerification.set(writeKey,message);
        notice(message,'error');
      }
  }finally{release();pendingWrites.delete(writeKey);working(b,false);if(selectedTicket===key){syncWrite(writeKey,'saveTicket','ticketSaveFeedback');if(message)feedback('ticketSaveFeedback',message,'error');}}
}finally{activeWrite=null;}
}
function filteredRequests(){const q=$('requestSearch').value.toLowerCase(),status=$('requestStatus').value;return data.requests.filter(r=>(!status||r.status===status)&&(!q||[r.id,r.artist,r.title,r.displayName,r.profileId].join(' ').toLowerCase().includes(q)))}
function renderRequests(){const rows=filteredRequests();$('requestList').innerHTML=rows.length?rows.map(r=>`<button class="item ${selectedRequest===r.id?'active':''}" data-request="${esc(r.id)}"><div class="item-head"><span class="item-title">${esc(r.artist)} — ${esc(r.title)}</span><span class="badge">${esc(r.status)}</span></div><div class="meta">${esc(r.id)} · ${safeAdminCount(r.requests)} request${safeAdminCount(r.requests)===1?'':'s'}</div></button>`).join(''):'<div class="empty">No matching requests.</div>';document.querySelectorAll('[data-request]').forEach(b=>b.onclick=()=>showRequest(b.dataset.request))}
function showRequest(id){if(dirty&&!confirm('Discard unsaved changes?'))return;setDirty(false);requestEditorRevision++;selectedRequest=id;renderRequests();const r=data.requests.find(x=>x.id===id);if(!r)return;$('requestDetail').innerHTML=`<h2>${esc(r.artist)} — ${esc(r.title)}</h2><p class="meta">${esc(r.id)} · ${fmt(r.submitted)}</p><div class="detail-grid"><div><small>Requester</small><span>${esc(r.displayName)}${r.profileId?' · '+esc(r.profileId):''}</span></div><div><small>Request count</small><span>${safeAdminCount(r.requests)}</span></div><div><small>Arrangements</small><span>${esc((r.arrangements||[]).join(', ')||'Not specified')}</span></div><div><small>Added date</small><span>${fmt(r.addedDate)}</span></div></div><div class="editor"><label>Status<select id="editRequestStatus">${data.statuses.request.map(s=>`<option${s===r.status?' selected':''}>${esc(s)}</option>`).join('')}</select></label><label>Outcome / public status note<textarea id="editOutcome" maxlength="1000">${esc(r.outcome)}</textarea></label><div id="requestSaveFeedback" class="feedback" role="status"></div><button id="saveRequest" class="btn primary">Save request</button></div>`;$('saveRequest').onclick=saveRequest;syncWrite('request:'+id,'saveRequest','requestSaveFeedback')}
async function saveRequest(){
    if(activeWrite)return;activeWrite='saveRequest';try{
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
    invalidateSection('requests');invalidateAttentionCache();invalidateAdminAudit();notice('Request saved.','good');
    }catch(e){
      message=writeMessage(e,'Refresh this section and verify the request');
      if(writeUnknown(e)||e.code==='PARTIAL_UPDATE'){
        notice('No confirmation received. Checking the saved request…');
        feedback('requestSaveFeedback','Verifying saved request…');
        try{
          const check=await verifyUncertainCommunityWrite('requests',id,null,{status:payload.status,outcome:payload.outcome});
          if(check.verified){
            needsVerification.delete(key);message='';setDirty(false);
            invalidateAttentionCache();invalidateAdminAudit();
            notice('Request changes saved and verified.','good');
            if(selectedRequest===id)showRequest(id);else renderRequests();
          }else{message+=' '+check.reason;needsVerification.set(key,message);invalidateAdminAudit();notice(message,'error');}
        }catch(verificationError){
          message+=' Verification also failed: '+readMessage(verificationError);
          needsVerification.set(key,message);invalidateAdminAudit();notice(message,'error');
        }
      }else notice(message,'error');
    }
  finally{release();pendingWrites.delete(key);working(b,false);if(selectedRequest===id){syncWrite(key,'saveRequest','requestSaveFeedback');if(message)feedback('requestSaveFeedback',message,'error');}}
}finally{activeWrite=null;}
}
let profileScores=new Map(),profileScoreEpoch=0;function profileScoreLabel(id){return profileScores.has(id)?(profileScores.get(id)===null?'Unavailable':Number(profileScores.get(id)).toLocaleString()):'…';}
async function loadProfileScores(){if(data.admin?.role!=='Owner')return;const seq=++profileScoreEpoch,ids=data.profiles.map(p=>p.profileId);for(const id of ids){if(seq!==profileScoreEpoch)return;try{const result=requireSuccess(await api('adminContributions',{profileId:id}),'Could not load points');profileScores.set(id,result.stats.score);}catch(e){profileScores.set(id,null);}if(seq===profileScoreEpoch&&activeTab==='profiles')renderProfiles();}}
function renderProfiles(){
  const all=data.profiles||[],q=$('profileSearch').value.toLowerCase(),status=$('profileStatus').value;
  const rows=all.filter(p=>(!status||p.status===status)&&(!q||[p.profileId,p.displayName,p.email].join(' ').toLowerCase().includes(q)));
  const summary=$('profileSummary');summary.replaceChildren();
  const totals=[['Total profiles',all.length],['Active',all.filter(p=>p.status==='Active').length],['Suspended',all.filter(p=>p.status==='Suspended').length],['Other statuses',all.filter(p=>!['Active','Suspended'].includes(p.status)).length]];
  for(const [label,count] of totals){const card=document.createElement('div');card.className='card profile-summary-card';const name=document.createElement('span'),value=document.createElement('strong');name.textContent=label;value.textContent=String(count);card.append(name,value);summary.append(card);}
  $('profileResultCount').textContent=rows.length+' of '+all.length+' profiles shown';
  $('profileRows').innerHTML=rows.length?rows.map(p=>`<tr data-profile="${esc(p.profileId)}"><td><button type="button" class="btn" aria-label="Manage profile ${esc(p.displayName)}">${esc(p.defaultEmoji||'♫')} <strong>${esc(p.displayName)}</strong></button><div class="meta">${esc(p.profileId)}</div></td><td>${esc(p.email)}</td><td><span class="badge">${esc(p.status)}</span></td><td>${fmt(p.created)}</td><td>${profileScoreLabel(p.profileId)}</td><td><span class="meta">Coming soon</span></td></tr>`).join(''):'<tr><td colspan="6" class="empty">No matching profiles.</td></tr>';
  $('profileRows').querySelectorAll('[data-profile]').forEach(r=>r.onclick=()=>showProfile(r.dataset.profile));
}

let contributionState=null,contributionReview=null,contributionBusy=false,contributionSequence=0;
function contributionFeedback(message,state=''){feedback('contributionStatus',message,state);}
function contributionWorking(on,stage='preview'){
 const preview=$('contributionPreview'),commit=$('contributionCommit');
 preview.disabled=on;commit.disabled=on;const categoryButton=$('contributionCategoryPreview');if(categoryButton){categoryButton.disabled=on;categoryButton.setAttribute('aria-busy',String(on));categoryButton.textContent=on&&stage==='preview'?'Previewing…':'Preview historical contributions';}
 preview.setAttribute('aria-busy',String(on));commit.setAttribute('aria-busy',String(on));
 preview.textContent=on&&stage==='preview'?'Previewing…':'Preview adjustment';
 commit.textContent=on&&stage==='commit'?'Saving…':'Confirm and save';
}
function contributionUncertain(e){return writeUnknown(e)||e.code==='PARTIAL_UPDATE';}

function contributionClearReview(){contributionReview=null;$('contributionReview').hidden=true;}
async function contributionOpen(id){const seq=++contributionSequence;contributionClearReview();$('profileContributionPanel').hidden=true;
 if(data.admin?.role!=='Owner')return;$('profileContributionPanel').hidden=false;contributionFeedback('Loading contribution history…');
 try{const response=requireSuccess(await api('adminContributions',{profileId:id}),'Could not load contributions.');if(seq!==contributionSequence||selectedProfile!==id||!$('profileDialog').open)return;
 contributionState=response;profileScores.set(id,response.stats.score);if(activeTab==='profiles')renderProfiles();$('contributionScore').textContent=String(response.stats.score);$('contributionTier').textContent=response.stats.tier;
 const list=$('contributionEntries');list.replaceChildren();for(const entry of response.entries){const row=document.createElement('div');row.className='contribution-entry';const text=document.createElement('span');text.textContent=entry.category+' · '+entry.points+' points · '+entry.status+' · '+entry.reason;row.append(text);
 if(entry.status.toLowerCase()==='active'){const button=document.createElement('button');button.className='btn danger';button.type='button';button.textContent='Reverse';button.addEventListener('click',()=>contributionPreviewChange('reverse',entry.sourceKey));row.append(button);}list.append(row);}if(!response.entries.length)list.textContent='No contribution records yet.';
 contributionFeedback('Contribution history loaded.','good');}catch(e){if(seq===contributionSequence)contributionFeedback(readMessage(e),'error');}}
async function contributionPreviewChange(kind,sourceKey=''){if(contributionBusy||data.admin?.role!=='Owner'||!selectedProfile)return;
 const points=Number($('contributionPoints').value),reason=$('contributionReason').value.trim();if(reason.length<8){contributionFeedback('Enter a reason of at least 8 characters.','error');return;}
 if(kind==='adjust'&&(!$('contributionPoints').value||!Number.isSafeInteger(points)||points===0||false)){contributionFeedback('Enter a nonzero safe whole-number adjustment.','error');return;}
 const category=$('contributionCategory').value,quantity=Number($('contributionQuantity').value),rate={song:10,idea:15,bug:20}[category];if(kind==='category'&&(!$('contributionQuantity').value||!rate||!Number.isSafeInteger(quantity)||quantity<=0||!Number.isSafeInteger(quantity*rate))){contributionFeedback('Enter a positive whole-number quantity.','error');return;}
 const payload={profileId:selectedProfile,kind,reason,points:kind==='adjust'?points:0,category:kind==='category'?category:'',quantity:kind==='category'?quantity:0,sourceKey};contributionBusy=true;contributionClearReview();contributionWorking(true,'preview');contributionFeedback('Previewing contribution adjustment…');
 try{const response=requireSuccess(await api('adminContributionsPreview',payload),'Preview failed.');if(!response.review?.fingerprint)throw Error('Invalid review.');contributionReview={payload,review:response.review};$('contributionReviewText').textContent=response.summary+' for '+selectedProfile+'. Reason: '+reason;$('contributionReview').hidden=false;contributionFeedback('Preview ready. Review the change before confirming.','good');}
 catch(e){contributionFeedback(readMessage(e),'error');}finally{contributionBusy=false;contributionWorking(false);}}
async function contributionCommitChange(){
 if(contributionBusy||!contributionReview||data.admin?.role!=='Owner')return;
 const saved=contributionReview,id=saved.payload.profileId;
 if(id!==selectedProfile)return;
 if(saved.payload.reason!==$('contributionReason').value.trim()||
    (saved.payload.kind==='adjust'&&saved.payload.points!==Number($('contributionPoints').value))||
      (saved.payload.kind==='category'&&(saved.payload.category!==$('contributionCategory').value||saved.payload.quantity!==Number($('contributionQuantity').value)))){
  contributionClearReview();contributionFeedback('The adjustment changed. Preview again before saving.','error');return;
 }
 contributionBusy=true;contributionWorking(true,'commit');contributionFeedback('Saving contribution adjustment…');
 try{
  const payload={...saved.payload,expires:saved.review.expires,fingerprint:saved.review.fingerprint,confirmed:true};
  const response=requireSuccess(await api('adminContributionsCommit',payload),'Contribution save failed.');
  contributionClearReview();
  // Reload without overwriting the confirmed success message.
  await contributionOpen(id);
  if(selectedProfile===id&&$('profileDialog').open)contributionFeedback(response.message||'Contribution saved successfully.','good');
 }catch(e){
  contributionClearReview();
  if(contributionUncertain(e)){
   contributionFeedback('No save confirmation received. The adjustment may have succeeded. Close and reopen this profile to check the ledger before attempting another adjustment.','error');
   $('contributionPreview').disabled=true;
  }else contributionFeedback(readMessage(e),'error');
 }finally{contributionBusy=false;contributionWorking(false);if($('contributionPreview').disabled&&$('contributionStatus').dataset.state==='error')$('contributionPreview').disabled=true;}
}
$('contributionPreview').addEventListener('click',()=>contributionPreviewChange('adjust'));
$('contributionCategoryPreview').addEventListener('click',()=>contributionPreviewChange('category'));
function updateContributionEstimate(){const qty=Number($('contributionQuantity').value),rate={song:10,idea:15,bug:20}[$('contributionCategory').value];$('contributionCategoryEstimate').textContent=$('contributionQuantity').value&&Number.isSafeInteger(qty)&&qty>0&&Number.isSafeInteger(qty*rate)?qty+' × '+rate+' = '+(qty*rate).toLocaleString()+' points':'Enter a positive whole-number quantity to calculate points.';}
$('contributionCategory').addEventListener('change',()=>{contributionClearReview();updateContributionEstimate();});
$('contributionQuantity').addEventListener('input',()=>{contributionClearReview();updateContributionEstimate();});
$('contributionCommit').addEventListener('click',contributionCommitChange);
$('contributionCancel').addEventListener('click',()=>{contributionClearReview();contributionFeedback('No changes saved.');});
for(const id of ['contributionPoints','contributionReason'])$(id).addEventListener('input',contributionClearReview);


let contributionReviewEntries=[],contributionReviewEpoch=0;
function renderContributionReview(){
 const root=$('contributionReviewRows');root.replaceChildren();const filter=$('contributionReviewFilter').value;
 const entries=contributionReviewEntries.filter(x=>filter==='all'||x.awardState===filter);
 for(const item of entries){const card=document.createElement('article');card.className='contribution-review-entry';
  const title=document.createElement('strong');title.textContent=item.title||item.id;
  const meta=document.createElement('p');meta.className='contribution-review-meta';meta.textContent=item.type+' · '+item.status+' · '+item.points+' points · '+(item.submitter||item.profileId||'Unlinked submitter')+' · '+item.awardState;
  const actions=document.createElement('div');actions.className='actions';
  const ticket=document.createElement('button');ticket.type='button';ticket.className='btn';ticket.textContent='Open Ticket Section';ticket.onclick=()=>{location.hash=item.type==='request'?'#requests':'#tickets';switchView(item.type==='request'?'requests':'tickets');};actions.append(ticket);
  if(item.profileId&&data.profiles.some(p=>p.profileId===item.profileId)){
   const profile=document.createElement('button');profile.type='button';profile.className='btn';profile.textContent='View Profile';profile.onclick=()=>showProfile(item.profileId);actions.append(profile);
   if(item.awardState==='Missing'){
    const award=document.createElement('button');award.type='button';award.className='btn primary';award.textContent='Review Missing Award';award.onclick=()=>{showProfile(item.profileId);$('contributionPoints').value='';$('contributionReason').value='Verified historical ticket '+item.id+' ('+item.type+')';contributionFeedback('Ticket '+item.id+' is not credited in the ledger. Verify its original submitter and check for previous manual adjustments before entering points.');};actions.append(award);
   }
  }
  card.append(title,meta,actions);root.append(card);
 }
 if(!entries.length)root.textContent='No completed tickets match this filter.';
 $('contributionReviewStatus').textContent=entries.length+' completed tickets shown.';
}
async function loadContributionReview(){if(data.admin?.role!=='Owner'){$('contributionReviewStatus').textContent='Owner access required.';return;}
 const seq=++contributionReviewEpoch;$('contributionReviewStatus').textContent='Loading completed tickets…';
 try{const result=requireSuccess(await api('adminContributionReview'),'Could not load contribution review.');if(seq!==contributionReviewEpoch)return;contributionReviewEntries=result.entries||[];renderContributionReview();if(result.truncated)$('contributionReviewStatus').textContent+=' Showing first 500 of '+result.total+'.';}
 catch(e){if(seq===contributionReviewEpoch)$('contributionReviewStatus').textContent=readMessage(e);}
}
$('contributionReviewRefresh').addEventListener('click',loadContributionReview);
$('contributionReviewFilter').addEventListener('change',renderContributionReview);

function showProfile(id){
  if(bootstrapPromise)return;if(dirty&&!confirm('Discard unsaved changes?'))return;
  setDirty(false);selectedProfile=id;const p=data.profiles.find(x=>x.profileId===id);if(!p)return;
  $('profileInfo').innerHTML=`<h2>${esc(p.displayName)}</h2><p>${esc(p.profileId)} · ${esc(p.email)}</p><p class="note">Created ${fmt(p.created)} · Updated ${fmt(p.updated)}</p>`;
  optionList($('editProfileStatus'),data.statuses.profile);$('editProfileStatus').value=p.status;
  syncWrite('profile:'+id,'saveProfile','profileFeedback');$('profileDialog').showModal();syncLoading();contributionOpen(id);
}
function closeProfile(){
  if(pendingWrites.has('profile:'+selectedProfile))return;
  if(dirty&&!confirm('Discard unsaved changes?'))return;
  ++contributionSequence;contributionClearReview();setDirty(false);$('profileDialog').close();syncLoading();
}
async function saveProfile(){
    if(activeWrite)return;activeWrite='saveProfile';try{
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
    $('profileDialog').close();renderProfiles();setDirty(false);invalidateSection('profiles');invalidateAdminAudit();notice('Profile saved.','good');
  }catch(e){message=writeMessage(e,'Close this dialog, refresh Profiles and verify the account');if(writeUnknown(e)||e.code==='PARTIAL_UPDATE'){needsVerification.set(key,message);invalidateAdminAudit();}notice(message,'error');}
  finally{release();pendingWrites.delete(key);status.disabled=close.disabled=false;syncWrite(key,'saveProfile','profileFeedback');if(message)feedback('profileFeedback',message,'error');}
}finally{activeWrite=null;}
}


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

function renderSection(name){
 if(name==='tickets'){if(!data.profiles.length)loadSection('profiles');const prev=$('ticketStatus').value;optionList($('ticketStatus'),[...new Set(data.tickets.map(x=>x.status))].sort(),'All statuses');if([...$('ticketStatus').options].some(x=>x.value===prev))$('ticketStatus').value=prev;renderTickets();if(selectedTicket&&!dirty&&data.tickets.some(x=>x.type+':'+x.id===selectedTicket))showTicket(selectedTicket,false);}
 if(name==='requests'){const prev=$('requestStatus').value;optionList($('requestStatus'),data.statuses.request,'All statuses');if([...$('requestStatus').options].some(x=>x.value===prev))$('requestStatus').value=prev;renderRequests();if(selectedRequest&&!dirty&&data.requests.some(x=>x.id===selectedRequest))showRequest(selectedRequest);}
 if(name==='profiles'){if(data.admin?.role==='Owner'&&data.profiles.some(p=>!profileScores.has(p.profileId)))loadProfileScores();const prev=$('profileStatus').value;optionList($('profileStatus'),data.statuses.profile,'All account statuses');if([...$('profileStatus').options].some(x=>x.value===prev))$('profileStatus').value=prev;renderProfiles();}
}
async function loadSection(name,force=false){
 if(!session()||!data.admin)return;const token=session().sessionToken,seq=epoch,cached=sectionCache.get(name);
 if(!force&&cached&&cached.token===token&&Date.now()-cached.at<TTL[name]){data[name]=cached.records;Object.assign(data.statuses,cached.statuses);renderSection(name);return;}
 const ctl=new AbortController(),old=reads.get(name);old?.controller.abort();const job={controller:ctl};reads.set(name,job);const stop=beginLoading(name,'Loading '+name+'…');feedback(name+'Feedback');if(name==='tickets'&&!sectionCache.has('tickets'))$('ticketList').innerHTML='<div class="empty" role="status">Loading tickets…</div>';
 try{const r=requireSuccess(await api('adminSectionData',{section:name},ctl.signal),'Could not load '+name);if(seq!==epoch||reads.get(name)!==job||session()?.sessionToken!==token)return;if(r.section!==name||!Array.isArray(r[name]))throw Error('Invalid '+name+' response.');data[name]=r[name];Object.assign(data.statuses,r.statuses||{});sectionCache.set(name,{token,at:Date.now(),records:r[name],statuses:r.statuses||{}});renderSection(name);}
 catch(e){if(seq===epoch&&reads.get(name)===job&&e.kind!=='superseded')feedback(name+'Feedback',readMessage(e),'error',()=>loadSection(name,true));}
 finally{stop();if(reads.get(name)===job)reads.delete(name);}
}
function switchView(name){
 if(!['tickets','requests','profiles'].includes(name))name='tickets';
 if(activeWrite){notice('Wait for the current save to finish.','error');history.replaceState(null,'',location.pathname+location.search+'#'+activeTab);return;}
 if(name!==activeTab&&dirty&&!confirm('Discard unsaved changes?')){history.replaceState(null,'',location.pathname+location.search+'#'+activeTab);return;}
 if(name!==activeTab){setDirty(false);cancelRead('history');}
 activeTab=name;
 if(location.hash!=='#'+name)history.replaceState(null,'',location.pathname+location.search+'#'+name);window.SongbookAdminNavigation?.refresh();
 const titles={tickets:['Issues & Ideas','Review reports, feedback, and ideas.'],requests:['Song Requests','Review and manage requested songs.'],profiles:['Profiles','Manage Songbook profiles and account status.']};
 const heading=document.querySelector('#app header.top h1'),subtitle=document.querySelector('#app header.top h1 + p');
 if(heading)heading.textContent=titles[name][0];if(subtitle)subtitle.textContent=titles[name][1];
 document.title=titles[name][0]+' | Songbook Admin';
 const sidebar=$('adminSidebar');
 for(const a of sidebar.querySelectorAll('nav a[href]')){
  const u=new URL(a.getAttribute('href'),location.href);
  const active=u.pathname.split('/').pop()==='community.html'&&u.hash==='#'+name;
  a.classList.toggle('active',active);
  if(active){a.setAttribute('aria-current','page');const group=a.closest('details.nav-group');if(group)group.open=true;}
  else a.removeAttribute('aria-current');
 }
 document.querySelectorAll('[data-community-view]').forEach(b=>{const selected=b.dataset.communityView===name;b.classList.toggle('active',selected);b.setAttribute('aria-selected',String(selected));});
 document.querySelectorAll('[data-community-panel]').forEach(p=>p.hidden=p.dataset.communityPanel!==name);
 if(data.admin)loadSection(name);
}
async function bootstrap(){
 const seq=++epoch;if(activeWrite)return;for(const job of reads.values())job.controller.abort();reads.clear();sectionCache.clear();data.admin=null;
 if(!session()){gate('Sign in on Songbook Profiles first.');return;}
 gate('Checking Admin access…');bootstrapPromise=(async()=>{try{const r=requireSuccess(await api('adminSidebarAccess'),'Admin access could not be verified.');if(seq!==epoch)return;if(!['Owner','Administrator'].includes(r.admin?.role)){gate('Administrator access required.');return;}data.admin=r.admin;$('adminRole').textContent=r.admin.role;show();switchView(location.hash.replace('#','')||'tickets');}catch(e){if(seq===epoch)gate('Could not load Community: '+readMessage(e));}finally{bootstrapPromise=null;}})();return bootstrapPromise;
}
$('retry').addEventListener('click',bootstrap);$('refresh').addEventListener('click',()=>{if(!activeWrite)loadSection(activeTab,true);});
for(const id of ['ticketSearch','ticketType','ticketStatus','ticketPriority','ticketAssignee','ticketTag'])$(id).addEventListener('input',renderTickets);
for(const id of ['requestSearch','requestStatus'])$(id).addEventListener('input',renderRequests);
for(const id of ['profileSearch','profileStatus'])$(id).addEventListener('input',renderProfiles);
$('saveProfile').addEventListener('click',saveProfile);$('profileDialog').querySelector('.close').addEventListener('click',closeProfile);
$('profileDialog').addEventListener('cancel',e=>{e.preventDefault();closeProfile();});
$('profileDialog').addEventListener('close',syncLoading);
$('ticketDetail').addEventListener('input',e=>{if(e.target.closest('.editor'))setDirty(true);});
$('requestDetail').addEventListener('input',e=>{if(e.target.closest('.editor')){setDirty(true);requestEditorRevision++;}});
$('profileDialog').addEventListener('change',e=>{if(e.target.id==='editProfileStatus')setDirty(true);});
document.querySelectorAll('[data-community-view]').forEach(b=>b.addEventListener('click',()=>{switchView(b.dataset.communityView);if(activeTab===b.dataset.communityView)history.replaceState(null,'','#'+activeTab);}));
window.addEventListener('hashchange',()=>switchView(location.hash.replace('#','')));
window.addEventListener('storage',e=>{if(e.key===SESSION_KEY){if(activeWrite)return;bootstrap();}});
window.addEventListener('beforeunload',e=>{if(dirty||pendingWrites.size){e.preventDefault();e.returnValue='';}});
bootstrap();
})();
