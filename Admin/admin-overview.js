(() => {
'use strict';
const API='https://script.google.com/macros/s/AKfycbx5EPKuoSLjsOj94G1Dufnq1PzZwuNo0cMUQ8ZMMns9fbKO67HFDgHr0zu7lkAAWOPI/exec',SESSION_KEY='shopSongbookProfileSessionV2',TIMEOUT=25000;
const $=id=>document.getElementById(id);
let epoch=0,controller=null,profile=null,preview=null,filter='all',lastPreviewAt=0;
const count=v=>Number.isFinite(Number(v))?Math.max(0,Number(v)):0;
function session(){try{const s=JSON.parse(localStorage.getItem(SESSION_KEY)||'null');return s&&typeof s.sessionToken==='string'&&!s.needsReauth&&s.sessionToken?s:null;}catch{return null;}}
function message(error){return error?.name==='AbortError'?'Request canceled or timed out.':String(error?.message||'Request failed.');}
async function api(action,payload={},signal){
 const identity=session();if(!identity)throw Error('Sign in to Songbook first.');
 const local=new AbortController(),timer=setTimeout(()=>local.abort(),TIMEOUT);
 const abort=()=>local.abort();signal?.addEventListener('abort',abort,{once:true});
 try{
  const response=await fetch(API,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action,sessionToken:identity.sessionToken,...payload}),signal:local.signal,cache:'no-store'});
  if(!response.ok)throw Error('Server response unavailable.');
  const result=await response.json();if(typeof result?.success!=='boolean')throw Error('Invalid server response.');
  if(session()?.sessionToken!==identity.sessionToken)throw Error('Session changed.');
  if(!result.success)throw Error(result.message||'Request failed.');return result;
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
function showGate(text){$('app').classList.add('hidden');$('gate').hidden=false;$('gateText').textContent=text;}
function showApp(){ $('gate').hidden=true;$('app').classList.remove('hidden'); }
function setText(id,value){const e=$(id);if(e)e.textContent=String(value??'');}
function row(label,value,tone){const el=document.createElement('div');el.className='overview-status-row';const a=document.createElement('strong'),b=document.createElement('span');a.textContent=label;b.textContent=value;b.className=tone;el.append(a,b);return el;}
// Use the same public, paginated release feed as Songbook Patch Notes.
// Only an explicit Current release badge is authoritative. Never guess from
// version order, frontend build metadata, or a stale locally stored value.
const RELEASE_PAGE_LIMIT=100;
function currentReleaseVersions(notes){
 const winners={songbook:null,admin:null};
 for(const note of notes){
  if(!note||typeof note!=='object')continue;
  const product=note.product==='admin'?'admin':note.product==='songbook'?'songbook':null;
  if(!product||!/^current release$/i.test(String(note.badgeOverride||'').trim()))continue;
  if(typeof note.version!=='string'||!note.version.trim())continue;
  const time=Date.parse(note.publishedAt||'');if(!Number.isFinite(time))continue;
  if(!winners[product]||time>winners[product].time)winners[product]={version:note.version.trim(),time};
 }
 return {songbook:winners.songbook?.version||null,admin:winners.admin?.version||null};
}
async function fetchCurrentReleaseVersions(signal){
 const notes=[],seen=new Set();
 for(let page=0;page<RELEASE_PAGE_LIMIT;page++){
  const url=new URL(API);url.searchParams.set('action','getPublishedReleaseNotes');url.searchParams.set('page',String(page));
  const response=await fetch(url,{method:'GET',cache:'no-store',credentials:'omit',signal});
  if(!response.ok)throw Error('Release notes request failed.');
  const data=await response.json();
  if(data?.success!==true||data.page!==page||typeof data.hasOlder!=='boolean'||!Array.isArray(data.notes))throw Error('Invalid release notes response.');
  if(data.hasOlder&&!data.notes.length)throw Error('Incomplete release notes listing.');
  for(const note of data.notes){if(typeof note?.id!=='string'||seen.has(note.id))throw Error('Duplicate or invalid release entry.');seen.add(note.id);notes.push(note);}
  if(!data.hasOlder)return currentReleaseVersions(notes);
 }
 throw Error('Release notes pagination limit reached.');
}
async function loadCurrentReleaseVersions(generation,identity){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
 try{
  const versions=await fetchCurrentReleaseVersions(controller.signal);
  if(generation!==epoch||session()?.sessionToken!==identity)return;
  setText('overviewSongbookVersion',versions.songbook||'No current release marked');
  setText('overviewAdminVersion',versions.admin||'No current release marked');
 }catch(e){
  if(generation!==epoch||session()?.sessionToken!==identity)return;
  setText('overviewSongbookVersion','Unavailable');setText('overviewAdminVersion','Unavailable');
  $('overviewSongbookVersion').title=$('overviewAdminVersion').title='Could not load published release badges: '+message(e);
 }finally{clearTimeout(timer);}
}
function renderSummary(result){
 const summary=result.summary||{},health=result.health||{},sheets=Array.isArray(health.sheets)?health.sheets:[];
 // Versions are published release metadata, not build or HTML meta versions.
 setText('overviewSongbookVersion','Checking current release…');
 setText('overviewAdminVersion','Checking current release…');
 setText('overviewBackendBuild','Backend build: '+(health.build||'Not reported')+' · Backend Admin: '+(health.adminVersion||'Not reported'));
 const missing=sheets.filter(x=>!x.exists).length,status=$('overviewSystemStatus');status.replaceChildren();
 status.append(row('Admin API','Connected','good'),row('Storage',sheets.length?(missing?missing+' missing sheets':sheets.length+' sheets available'):'Not reported',missing?'bad':'good'),row('Access',result.admin?.role||'Not reported','good'),row('Notification delivery','Open System Health for live status','warn'));
 const stats=$('stats');stats.replaceChildren();
 [['Open reports',summary.openReports],['Open ideas',summary.openIdeas],['Open requests',summary.openRequests],['Profiles',summary.profiles]].forEach(([label,value])=>{const card=document.createElement('div');card.className='stat';const small=document.createElement('small'),big=document.createElement('b');small.textContent=label;big.textContent=count(value);card.append(small,big);stats.append(card);});
 setText('adminRole',result.admin?.role||'Administrator');
}
function renderPreview(){
 if(!preview)return;const items=Array.isArray(preview.items?.[filter])?preview.items[filter].slice(0,3):[];
 const total=Object.values(preview.counts||{}).reduce((a,b)=>a+count(b),0),fresh=Object.values(preview.newCounts||{}).reduce((a,b)=>a+count(b),0);
 setText('overviewAttentionNew',fresh+' New');$('overviewAttentionNew').title='New is based on record status, not per-admin unread tracking.';
 document.querySelectorAll('[data-attention-preview-filter]').forEach(b=>{const on=b.dataset.attentionPreviewFilter===filter;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
 const n=filter==='all'?total:count(preview.counts?.[filter]);setText('overviewAttentionStatus',n+' actionable items');
 const list=$('overviewPriorities');list.replaceChildren();
 if(!items.length){const empty=document.createElement('p');empty.className='note';empty.textContent='No items in this category.';list.append(empty);}
 for(const item of items){const el=document.createElement('div');el.className='overview-attention-item';const info=document.createElement('div');info.className='overview-attention-item-info';const title=document.createElement('strong'),detail=document.createElement('span');title.textContent=item.title||item.id||'Untitled';detail.className='note';detail.textContent=(item.type==='request'?'Song Request':item.type==='idea'?'Idea':'Report')+' · '+(item.status||'')+' · '+(item.id||'');info.append(title,detail);if(item.isNew){const badge=document.createElement('span');badge.className='badge';badge.textContent='New';info.append(badge);}const link=document.createElement('a');link.className='btn';link.textContent='Review';link.href='community.html#'+(item.type==='request'?'requests':'tickets');link.title='Open management console to locate '+item.id;el.append(info,link);list.append(el);}
 setText('overviewAttentionMore','Showing '+items.length+' of '+n+' · Open Community to review all records.');
}
async function loadPreview(force=false){
 if(!profile)return;if(!force&&preview&&Date.now()-lastPreviewAt<30000){renderPreview();return;}
 const generation=epoch,identity=session()?.sessionToken;
 setText('overviewAttentionStatus','Loading the latest items…');const list=$('overviewPriorities');list.replaceChildren();for(let i=0;i<3;i++){const ghost=document.createElement('div');ghost.className='overview-attention-ghost';ghost.setAttribute('aria-hidden','true');list.append(ghost);}
 try{const r=await api('adminSectionData',{section:'attentionPreview'});if(generation!==epoch||session()?.sessionToken!==identity)return;if(r.section!=='attentionPreview'||!r.preview?.items||!r.preview?.counts)throw Error('Incomplete preview response.');preview=r.preview;lastPreviewAt=Date.now();renderPreview();}
 catch(e){if(generation!==epoch)return;list.replaceChildren();setText('overviewAttentionStatus','Preview unavailable: '+message(e)+' Use Refresh preview to retry.');}
}
async function load(){
 epoch++;controller?.abort();controller=new AbortController();const generation=epoch,identity=session();profile=null;preview=null;
 if(!identity){showGate('Sign in to Songbook before opening Admin.');return;}
 showGate('Verifying Admin access…');
 try{
  const verify=await api('adminSidebarAccess',{},controller.signal);if(generation!==epoch)return;
  if(!['Owner','Administrator','Moderator'].includes(verify.admin?.role))throw Error('Admin access not confirmed.');
  if(verify.admin?.role==='Moderator'){showGate('This Overview requires Administrator access. Open the existing Admin Console for Moderator tools.');return;}
  const result=await api('adminOverview',{},controller.signal);if(generation!==epoch)return;
  if(!result.admin||result.admin.role!==verify.admin.role)throw Error('Administrator access not confirmed.');
  profile=identity.sessionToken;renderSummary(result);showApp();loadPreview();loadCurrentReleaseVersions(generation,identity.sessionToken);
 }catch(e){if(generation===epoch)showGate('Could not load Overview: '+message(e));}
}
$('retry').addEventListener('click',load);$('refresh').addEventListener('click',load);
$('overviewAttentionRefresh').addEventListener('click',()=>loadPreview(true));
document.querySelectorAll('[data-attention-preview-filter]').forEach(b=>b.addEventListener('click',()=>{filter=b.dataset.attentionPreviewFilter;renderPreview();}));
const toggle=$('adminMobileMenu'),sidebar=$('adminSidebar'),backdrop=$('adminNavBackdrop');
function closeMenu(){sidebar.classList.remove('open');toggle.setAttribute('aria-expanded','false');backdrop.hidden=true;}
toggle.addEventListener('click',()=>{const open=toggle.getAttribute('aria-expanded')!=='true';sidebar.classList.toggle('open',open);toggle.setAttribute('aria-expanded',String(open));backdrop.hidden=!open;});backdrop.addEventListener('click',closeMenu);
window.addEventListener('storage',e=>{if(e.key===SESSION_KEY){closeMenu();load();}});
load();
})();
