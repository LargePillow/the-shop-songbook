(() => {
'use strict';
const API='https://script.google.com/macros/s/AKfycbx5EPKuoSLjsOj94G1Dufnq1PzZwuNo0cMUQ8ZMMns9fbKO67HFDgHr0zu7lkAAWOPI/exec',KEY='shopSongbookProfileSessionV2';
const $=id=>document.getElementById(id);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const SESSION_KEY=KEY;
let epoch=0,role='',page=1,pages=1,query='',filter='',catalogRequest=0,releaseRequest=0,view='catalog',catalogTimer=null,catalogRows=[],catalogRowsToken='';
function session(){try{const s=JSON.parse(localStorage.getItem(KEY)||'null');return s&&!s.needsReauth&&s.sessionToken?s:null;}catch{return null;}}
function error(e){return e?.name==='AbortError'?'Request timed out.':String(e?.message||'Request failed.');}
async function api(action,params={}){
 const s=session();if(!s)throw Error('Sign in to Songbook first.');const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),25000);
 try{const response=await fetch(API,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action,sessionToken:s.sessionToken,...params}),cache:'no-store',signal:ctl.signal});if(!response.ok)throw new TransportError('response');const result=await response.json();if(session()?.sessionToken!==s.sessionToken)throw Error('Session changed.');if(!result?.success){const err=new Error(result?.message||'Request failed.');err.code=result?.code;err.kind=result?.kind;throw err;}return result;}catch(e){if(e?.name==='AbortError')throw new TransportError('timeout');throw e;}finally{clearTimeout(timer);}
}
function gate(text){$('app').classList.add('hidden');$('gate').hidden=false;$('gateText').textContent=text;}
function show(){ $('gate').hidden=true;$('app').classList.remove('hidden');}
function text(id,value){$(id).textContent=String(value??'');}
function cell(row,value){const td=document.createElement('td');td.textContent=String(value??'');row.append(td);}
function renderCatalogCoverage(r){
 const target=$('contentCatalogSummary');if(!target)return;target.replaceChildren();
 const c=r.coverage,source=r.sourceSummary;
 const stats=r.source?(source?.available?[
 ['Source rows',source.total],['Artists',source.artists],['Missing artist/title',source.missingTotal],
 ['Repeated source artist/title',source.duplicateTotal],['With source Spotify ID',source.spotify?.verified],
 ['Missing source Spotify ID',source.spotify?.unmatched],['Source Spotify ID coverage',source.spotify?.coverage==null?null:source.spotify.coverage+'%']
 ]:[]):r.available&&c?[
 ['Published songs',c.songs],['Artists',c.artists],['With Spotify ID',c.withId],
 ['Missing Spotify ID',c.missing],['Spotify coverage',c.percent==null?null:c.percent+'%']
 ]:[];
 for(const [label,value] of stats){if(value==null)continue;const card=document.createElement('div');card.className='coverage-stat';
 const title=document.createElement('div');title.className='coverage-label';title.textContent=label;
 const amount=document.createElement('div');amount.className='coverage-value';amount.textContent=String(value);card.append(title,amount);target.append(card);}
}

async function catalog(force=false){
 if(!role)return;const id=++catalogRequest,seq=epoch;const source=filter==='source'||filter==='source-unmatched';
 catalogRows=[];catalogRowsToken='';$('contentCatalogSummary').replaceChildren();if(!catalogEdit?.saving){discardCatalogEditor();if($('catalogDialog').open)$('catalogDialog').close();}text('contentCatalogStatus','Loading catalog…');$('contentCatalogRows').replaceChildren();
 try{const r=await api('adminCatalogSearch',{catalogView:source?'source':'published',page,pageSize:100,query,filter:filter==='source'?'':filter==='source-unmatched'?'unmatched':filter});if(seq!==epoch||id!==catalogRequest)return;
  if(!Array.isArray(r.rows)||!Number.isInteger(r.page)||!Number.isInteger(r.totalPages))throw Error('Incomplete catalog response.');
  renderCatalogCoverage(r);page=r.page;pages=Math.max(1,r.totalPages);catalogRows=r.rows;catalogRowsToken=session()?.sessionToken||'';const body=$('contentCatalogRows');body.replaceChildren();
  for(const [index,item] of r.rows.entries()){const tr=document.createElement('tr');cell(tr,source?item.row:item.id);cell(tr,catalogLabel(item,'artist'));cell(tr,catalogLabel(item,'title'));cell(tr,catalogLabel(item,'tuning'));cell(tr,item.arrangement);const action=document.createElement('td');if(!source&&item.reviewable===true){const button=document.createElement('button');button.className='btn';button.type='button';button.textContent='Review song';button.addEventListener('click',()=>{if(catalogRowsToken===session()?.sessionToken&&catalogRows[index]===item)openCatalogEditor(item);});action.append(button);}else action.textContent=source?'Source only':'Review unavailable';tr.append(action);body.append(tr);}
  text('contentCatalogStatus',r.rows.length+' records on this page. Select Review song to edit and save changes.');text('contentPage','Page '+page+' of '+pages);$('contentPrevious').disabled=page<=1;$('contentNext').disabled=page>=pages;
 }catch(e){if(seq===epoch&&id===catalogRequest)text('contentCatalogStatus','Catalog unavailable: '+error(e));}
}

let dirty=false,editorInputRevision=0;
const reads=new Set(),releaseReadControllers=new Map();
function setDirty(v){dirty=!!v;}
function optionList(select,items,label){select.replaceChildren();const option=document.createElement('option');option.value='';option.textContent=label;select.append(option);}
function notice(message,state){feedback(view==='releases'?'releaseWriteStatus':'catalogEditStatus',message,state||'');}
function invalidateAdminAudit(){} // Audit is server-owned; no audit cache exists on this isolated page.
function writeUnknown(e){return ['timeout','response','connection','superseded'].includes(e?.kind)||e?.name==='AbortError';}
function writeMessage(e,check){return writeUnknown(e)?'No confirmation was received. The operation may have succeeded. '+check:error(e);}
function beginLoading(surface,label,content){const el=$(surface+'Loading')||$('releasesLoading')||$('catalogDialogLoading');if(el)el.textContent=label;return ()=>{if(el)el.textContent='';};}
function cancelRead(key){releaseReadControllers.get(key)?.abort();releaseReadControllers.delete(key);reads.delete(key);}
class TransportError extends Error{constructor(kind){super(kind==='response'?'The server response could not be verified.':kind);this.kind=kind;}}
function requireRecord(r,key,predicate){if(!predicate(r?.[key]))throw new TransportError('response');return r[key];}
function read(key,signature,options){
 const current=session()?.sessionToken,seq=epoch,ctrl=new AbortController();
 const old=releaseReadControllers.get(key);old?.abort();releaseReadControllers.set(key,ctrl);reads.add(key);
 const stop=beginLoading(options.surface||'releases',options.label||'Loading…',options.content);
 const run=(async()=>{
  try{const result=await options.request(ctrl.signal);if(ctrl.signal.aborted||seq!==epoch||session()?.sessionToken!==current)return;options.render?.(result);}
  catch(e){if(!ctrl.signal.aborted&&seq===epoch){feedback(options.status||'releaseListStatus',error(e),'error');options.fail?.(e);}}
  finally{reads.delete(key);if(releaseReadControllers.get(key)===ctrl)releaseReadControllers.delete(key);stop();releaseControls();}
 })();return run;
}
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
$('releaseRefresh').onclick=()=>loadReleaseNotes(true);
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


function switchView(next){
 next=next==='releases'?'releases':'catalog';
 if(view==='releases'&&next!=='releases'&&dirty&&!confirm('Discard unsaved Patch Notes changes?')){
  const expected=view==='releases'?'#releases':'#catalog';
  if(location.hash!==expected)history.replaceState(null,'',location.pathname+location.search+expected);
  return;
 }
 view=next;
 if(view==='catalog' && !location.hash)history.replaceState(null,'',location.pathname+location.search+'#catalog');
 const heading=document.querySelector('header.top h1');
 const subtitle=document.querySelector('header.top h1 + p');
 if(heading)heading.textContent=view==='releases'?'Patch Notes':'Song Catalog';
 if(subtitle)subtitle.textContent=view==='releases'?'Create, edit, preview and publish release notes.':'Manage Songbook catalog entries and song metadata.';
 document.title=(view==='releases'?'Patch Notes':'Song Catalog')+' | Songbook Admin';
 const sidebar=document.getElementById('adminSidebar');
 if(sidebar){for(const a of sidebar.querySelectorAll('nav a[href]')){
  const u=new URL(a.getAttribute('href'),location.href);
  const active=u.pathname.split('/').pop()==='content.html' && (view==='releases'?u.hash==='#releases':u.hash==='#catalog');
  a.classList.toggle('active',active);
  if(active){a.setAttribute('aria-current','page');const group=a.closest('details');if(group)group.open=true;}
  else a.removeAttribute('aria-current');
 }}
$('contentCatalog').hidden=view!=='catalog';$('contentReleases').hidden=view!=='releases';document.querySelectorAll('[data-content-view]').forEach(b=>{const selected=b.dataset.contentView===view;b.classList.toggle('active',selected);b.setAttribute('aria-selected',String(selected));});if(role)(view==='catalog'?catalog():loadReleaseNotes());}

let catalogEdit=null,catalogEditSequence=0;
const catalogSessionToken=()=>session()?.sessionToken||'';
const dialogs=['catalogDialog'];

function feedback(id,value='',state='',retry){const el=$(id);if(!el)return;el.replaceChildren();el.textContent=value;el.dataset.state=state;if(retry){const button=document.createElement('button');button.type='button';button.className='btn';button.textContent='Retry';button.addEventListener('click',retry);el.append(button);}}
function busy(id,value){const el=$(id);if(el)el.setAttribute('aria-busy',String(value));}
function beginLoading(surface,label){const el=$('catalogDialogLoading');el.textContent=label;return ()=>{el.textContent='';};}
function requireSuccess(r,fallback){if(!r?.success)throw Error(r?.message||fallback);return r;}
function readMessage(e){return error(e);}
function resetEditorPreview(){if(catalogEdit?.song&&!catalogEdit.saving)resetCatalogReview(catalogEdit);}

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
      e.finished=true;catalogRows=[];catalogRowsToken="";catalog(true);
    }else if(r.code!=='BUSY'){e.review=null;$('catalogPreviewValues').replaceChildren();}
    if(!r.status&&!['CONFLICT','FORBIDDEN','SESSION_REQUIRED'].includes(r.code))throw new TransportError('response');
    if(r.status==='uncertain')notice(r.message||'Verify the catalog change in Audit Log before trying again.','error');
    feedback('catalogEditStatus',(r.message||'The save could not be confirmed.')+(r.code==='CONFLICT'?' Close and reopen the song before previewing again.':''),r.success&&(!r.audit||r.audit==='written')&&(!r.cache||r.cache==='invalidated')?'':'error');
  }catch(err){
    if(!catalogEditorIsCurrent(e,seq))return;
    e.finished=true;catalogRows=[];catalogRowsToken="";catalog(true);
    const message=writeMessage(err,'Reopen the refreshed song and check Audit Log');feedback('catalogEditStatus',message,'error');notice(message,'error');
  }finally{release();if(catalogEdit===e){e.saving=false;syncCatalogEditor();}}
}
function discardCatalogEditor(){const e=catalogEdit;if(!e)return;catalogEdit=null;catalogEditSequence++;e.controller?.abort();e.release?.();feedback('catalogEditStatus');}
function closeCatalogEditor(){if(catalogEdit?.saving)return;$('catalogDialog').close();discardCatalogEditor();}
$('catalogConfirm').addEventListener('click',saveCatalogTrack);
$('catalogEditClose').addEventListener('click',closeCatalogEditor);
$('catalogDialog').addEventListener('cancel',e=>{e.preventDefault();closeCatalogEditor();});
$('catalogDialog').addEventListener('close',discardCatalogEditor);
$('catalogTrackInput').addEventListener('input',resetEditorPreview);
Object.values(catalogArrangementOptions).forEach(id=>$(id).addEventListener('change',resetEditorPreview));
for(const [instrument,id] of Object.entries(catalogInstrumentTuningInputs)){
 $(id).addEventListener('input',resetEditorPreview);
 $(id+'Preview').addEventListener('click',()=>previewCatalogInstrumentTuning(instrument,false));
 $(id+'Restore').addEventListener('click',()=>previewCatalogInstrumentTuning(instrument,true));
}
for(const id of Object.values(catalogDisplayInputs)){
 $(id).addEventListener('input',resetEditorPreview);
 $(id+'Restore').addEventListener('click',()=>{if(catalogEdit?.display&&!catalogEdit.saving){$(id).value='';resetEditorPreview();$(id).focus();}});
}
$('catalogPreviewDisplay').addEventListener('click',previewCatalogDisplay);
$('catalogPreviewArrangement').addEventListener('click',()=>previewCatalogArrangement(false));
$('catalogRestoreArrangement').addEventListener('click',()=>previewCatalogArrangement(true));
$('catalogPreviewTrack').addEventListener('click',()=>previewCatalogTrack(false));
$('catalogRemoveTrack').addEventListener('click',()=>previewCatalogTrack(true));
// Commit only the server-reviewed fingerprint after explicit confirmation.

async function bootstrap(){const seq=++epoch;role='';discardCatalogEditor();if($('catalogDialog').open)$('catalogDialog').close();if(!session()){gate('Sign in through Songbook Profiles first.');return;}gate('Checking Administrator access…');
 try{const result=await api('adminSidebarAccess');if(seq!==epoch)return;if(!['Owner','Administrator'].includes(result.admin?.role)){gate('Administrator access required.');return;}role=result.admin.role;text('adminRole',role);show();switchView(location.hash==='#releases'?'releases':'catalog');}
 catch(e){if(seq===epoch)gate('Could not load Content Management: '+error(e));}}
$('retry').addEventListener('click',bootstrap);$('refresh').addEventListener('click',bootstrap);
$('contentCatalogRefresh').addEventListener('click',()=>catalog(true));
$('contentSearch').addEventListener('input',()=>{clearTimeout(catalogTimer);catalogTimer=setTimeout(()=>{query=$('contentSearch').value;page=1;catalog();},300);});
$('contentFilter').addEventListener('change',()=>{filter=$('contentFilter').value;page=1;catalog();});
$('contentPrevious').addEventListener('click',()=>{if(page>1){page--;catalog();}});$('contentNext').addEventListener('click',()=>{if(page<pages){page++;catalog();}});
document.querySelectorAll('[data-content-view]').forEach(b=>b.addEventListener('click',()=>{const hash=b.dataset.contentView==='releases'?'#releases':'#catalog';if(location.hash!==hash)location.hash=hash;else switchView(b.dataset.contentView);}));
window.addEventListener('hashchange',()=>switchView(location.hash==='#releases'?'releases':'catalog'));
const toggle=$('adminMobileMenu'),backdrop=$('adminNavBackdrop');function close(){document.body.classList.remove('admin-nav-open');document.documentElement.classList.remove('admin-mobile-menu-open');toggle.setAttribute('aria-expanded','false');backdrop.hidden=true;}
toggle.addEventListener('click',()=>{const open=toggle.getAttribute('aria-expanded')!=='true';document.body.classList.toggle('admin-nav-open',open);document.documentElement.classList.toggle('admin-mobile-menu-open',open);toggle.setAttribute('aria-expanded',String(open));backdrop.hidden=!open;});backdrop.addEventListener('click',close);document.addEventListener('keydown',e=>{if(e.key==='Escape')close();});window.addEventListener('storage',e=>{if(e.key===KEY){close();leaveReleaseNotes();bootstrap();}});
bootstrap();
})();
