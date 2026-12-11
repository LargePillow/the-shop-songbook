(() => {
'use strict';
const API='https://script.google.com/macros/s/AKfycbx5EPKuoSLjsOj94G1Dufnq1PzZwuNo0cMUQ8ZMMns9fbKO67HFDgHr0zu7lkAAWOPI/exec',KEY='shopSongbookProfileSessionV2';
const $=id=>document.getElementById(id);
let epoch=0,role='',page=1,pages=1,query='',filter='',sort='',catalogRequest=0,releaseRequest=0,view='catalog',catalogTimer=null,catalogRows=[],catalogRowsToken='';
function session(){try{const s=JSON.parse(localStorage.getItem(KEY)||'null');return s&&!s.needsReauth&&s.sessionToken?s:null;}catch{return null;}}
function error(e){return e?.name==='AbortError'?'Request timed out.':String(e?.message||'Request failed.');}
async function api(action,params={}){
 const s=session();if(!s)throw Error('Sign in to Songbook first.');const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),25000);
 try{const response=await fetch(API,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action,sessionToken:s.sessionToken,...params}),cache:'no-store',signal:ctl.signal});if(!response.ok)throw Error('Backend unavailable.');const result=await response.json();if(session()?.sessionToken!==s.sessionToken)throw Error('Session changed.');if(!result?.success)throw Error(result?.message||'Request failed.');return result;}finally{clearTimeout(timer);}
}
function gate(text){$('app').classList.add('hidden');$('gate').hidden=false;$('gateText').textContent=text;}
function show(){ $('gate').hidden=true;$('app').classList.remove('hidden');}
function text(id,value){$(id).textContent=String(value??'');}
function cell(row,value){const td=document.createElement('td');td.textContent=String(value??'');row.append(td);}
const qualityLabels={'duplicate-id':'Duplicate stable song ID','invalid-id':'Missing or invalid stable song ID','possible-duplicate':'Possible duplicate','missing-overall-tuning':'Missing or unknown overall tuning','missing-lead-tuning':'Missing or unknown Lead tuning','missing-rhythm-tuning':'Missing or unknown Rhythm tuning','missing-bass-tuning':'Missing or unknown Bass tuning','no-spotify':'No effective Spotify match'};
function renderCatalogStats(r,source){
 const c=r.coverage,ss=r.sourceSummary;
 const stats=source?(ss?.available?[['Source rows',ss.total],['Artists',ss.artists],['Missing artist/title',ss.missingTotal],['Repeated source artist/title',ss.duplicateTotal],['With source Spotify ID',ss.spotify?.verified],['Missing source Spotify ID',ss.spotify?.unmatched],['Source Spotify ID coverage',(ss.spotify?.coverage??'—')+'%']]:[]):r.available&&c?[['Published songs',c.songs],['Artists',c.artists],['With Spotify ID',c.withId],['Missing Spotify ID',c.missing],['Spotify coverage',c.percent+'%']]:[];
 const area=$('contentCatalogSummary');area.replaceChildren();for(const [label,value] of stats){const el=document.createElement('div');el.className='stat';const small=document.createElement('small'),big=document.createElement('b');small.textContent=label;big.textContent=String(value??'—');el.append(small,big);area.append(el);}
}
async function catalog(force=false){
 if(!role)return;const id=++catalogRequest,seq=epoch;const source=['source','source-unmatched','missing'].includes(filter),quality=!source&&sort==='quality';
 $('contentSort').classList.toggle('hidden',source);$('contentQualityHelp').classList.toggle('hidden',!quality);
 catalogRows=[];catalogRowsToken='';discardCatalogEditor();if($('catalogDialog').open)$('catalogDialog').close();text('contentCatalogStatus','Loading catalog…');$('contentCatalogRows').replaceChildren();
 try{const r=await api('adminCatalogSearch',{catalogView:source?'source':'published',page,pageSize:100,query,filter:filter==='source'?'':filter==='source-unmatched'?'unmatched':filter,...(quality?{sort:'quality'}:{})});if(seq!==epoch||id!==catalogRequest)return;
  if(!Array.isArray(r.rows)||!Number.isInteger(r.page)||!Number.isInteger(r.totalPages)||(!source&&!r.coverage)||(quality&&r.catalogSort!=='quality'))throw Error('Incomplete catalog response.');
  page=r.page;pages=Math.max(1,r.totalPages);renderCatalogStats(r,source);catalogRows=r.rows;catalogRowsToken=session()?.sessionToken||'';const body=$('contentCatalogRows');body.replaceChildren();
  for(const [index,item] of r.rows.entries()){
   const tr=document.createElement('tr');cell(tr,source?item.row:item.id);cell(tr,catalogLabel(item,'artist'));cell(tr,catalogLabel(item,'title'));cell(tr,catalogLabel(item,'tuning'));cell(tr,item.arrangement);
   cell(tr,item.spotify?(source?'ID present':item.spotifySource==='override'?'Manual override':'Inherited match'):'Missing');
   const action=document.createElement('td');
   if(quality&&Array.isArray(item.qualityIssues)){const badges=document.createElement('div');badges.className='catalog-issues';for(const issue of item.qualityIssues){const b=document.createElement('span');b.className='badge';b.textContent=qualityLabels[issue]||issue;badges.append(b);}action.append(badges);}
   if(!source&&item.reviewable===true){const button=document.createElement('button');button.className='btn';button.type='button';button.textContent='Review song';button.addEventListener('click',()=>{if(catalogRowsToken===session()?.sessionToken&&catalogRows[index]===item)openCatalogEditor(item);});action.append(button);}else if(!action.childElementCount)action.textContent=source?'—':'Review unavailable';tr.append(action);body.append(tr);
  }
  text('contentCatalogStatus',source?'These are original Setlist values without manual overrides.':'Display labels and other overrides apply only to the selected song ID.');text('contentPage','Page '+page+' of '+pages);$('contentPrevious').disabled=page<=1;$('contentNext').disabled=page>=pages;
 }catch(e){if(seq===epoch&&id===catalogRequest)text('contentCatalogStatus','Catalog unavailable: '+error(e));}
}
let releaseEntries=[],releaseEntry=null,releaseSequence=0;
function releaseBadge(entry){return entry?.badgeOverride??entry?.legacy?.badge??'';}
function releaseRenderText(entry,container){
 const area=$(container);area.replaceChildren();if(!entry)return;
 const title=document.createElement('h3');title.textContent=entry.title||'';const meta=document.createElement('p');meta.className='note';meta.textContent=[entry.version,entry.product,releaseBadge(entry)].filter(Boolean).join(' · ');area.append(title,meta);
 const body=document.createElement('div');body.className='release-text';body.textContent=entry.notes||'';area.append(body);
}
function showReleaseReadOnly(entry){releaseEntry=entry;$('releaseForm').classList.toggle('hidden',!entry);$('releaseLive').classList.add('hidden');$('releaseReview').classList.add('hidden');
 if(!entry)return;
 for(const [field,id] of Object.entries({version:'releaseVersion',title:'releaseTitle',notes:'releaseNotes'}))$(id).value=entry[field]||'';
 $('releaseProduct').value=entry.product==='admin'?'admin':'songbook';$('releaseBadge').value=releaseBadge(entry);$('releaseDate').value=entry.releaseDateOverride||'';
 $('releaseState').textContent='Draft revision '+(entry.revision||0)+' · Published revision '+(entry.publishedRevision||0)+' · Read-only migration';
 $('releaseFields').disabled=true;
 if(entry.published||entry.archiveFallback){$('releaseLive').classList.remove('hidden');releaseRenderText(entry.published||entry.archiveFallback,'releaseLiveContent');}
}
async function selectReleaseReadOnly(id){const seq=++releaseSequence;showReleaseReadOnly(null);if(!id)return;
 text('releaseEditorStatus','Loading saved release…');try{const r=await api('adminReleaseGet',{id});if(seq!==releaseSequence)return;if(r.entry?.id!==id)throw Error('Release record mismatch.');showReleaseReadOnly(r.entry);text('releaseEditorStatus','');}
 catch(e){if(seq===releaseSequence)text('releaseEditorStatus','Release unavailable: '+error(e));}}
async function releases(){if(!role)return;const id=++releaseRequest,seq=epoch;releaseSequence++;text('releaseListStatus','Loading releases…');showReleaseReadOnly(null);
 try{const r=await api('adminReleaseList');if(seq!==epoch||id!==releaseRequest)return;if(!Array.isArray(r.entries))throw Error('Incomplete release list.');releaseEntries=r.entries;
 const select=$('releaseSelect');select.replaceChildren();const empty=document.createElement('option');empty.value='';empty.textContent='Choose a saved release';select.append(empty);
 for(const entry of r.entries){const opt=document.createElement('option');opt.value=entry.id;opt.textContent=(entry.product==='admin'?'Admin':'Songbook')+' · '+entry.version+' — '+entry.title;select.append(opt);}select.disabled=false;filterReleases();text('releaseListStatus',r.entries.length+' saved releases. Editing and publishing are disabled until guarded write testing.');}
 catch(e){if(seq===epoch&&id===releaseRequest)text('releaseListStatus','Releases unavailable: '+error(e));}}
function filterReleases(){const value=$('releaseProductFilter').value;for(const option of $('releaseSelect').options){if(!option.value)continue;const entry=releaseEntries.find(e=>e.id===option.value);option.hidden=!!entry&&value!=='all'&&entry.product!==value;}}
function switchView(next){view=next==='releases'?'releases':'catalog';$('contentCatalog').hidden=view!=='catalog';$('contentReleases').hidden=view!=='releases';document.querySelectorAll('[data-content-view]').forEach(b=>{const selected=b.dataset.contentView===view;b.classList.toggle('active',selected);b.setAttribute('aria-selected',String(selected));});if(role)(view==='catalog'?catalog():releases());}

let catalogEdit=null,catalogEditSequence=0;
const catalogSessionToken=()=>session()?.sessionToken||'';
const dialogs=['catalogDialog'];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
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
  $('catalogConfirm').disabled=true;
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


function discardCatalogEditor(){const e=catalogEdit;if(!e)return;catalogEdit=null;catalogEditSequence++;e.controller?.abort();e.release?.();feedback('catalogEditStatus');}
function closeCatalogEditor(){if(catalogEdit?.saving)return;$('catalogDialog').close();discardCatalogEditor();}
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
// No adminCatalogCommit invocation, handler, or writable confirmation button in Package 1.

async function bootstrap(){const seq=++epoch;role='';discardCatalogEditor();if($('catalogDialog').open)$('catalogDialog').close();if(!session()){gate('Sign in through Songbook Profiles first.');return;}gate('Checking Administrator access…');
 try{const result=await api('adminSidebarAccess');if(seq!==epoch)return;if(!['Owner','Administrator'].includes(result.admin?.role)){gate('Administrator access required.');return;}role=result.admin.role;text('adminRole',role);show();switchView(location.hash==='#releases'?'releases':'catalog');}
 catch(e){if(seq===epoch)gate('Could not load Content Management: '+error(e));}}
$('retry').addEventListener('click',bootstrap);$('refresh').addEventListener('click',bootstrap);
$('contentCatalogRefresh').addEventListener('click',()=>catalog(true));$('releaseProductFilter').addEventListener('change',filterReleases);$('releaseSelect').addEventListener('change',()=>selectReleaseReadOnly($('releaseSelect').value));$('releasePreview').addEventListener('click',()=>{});
$('contentSearch').addEventListener('input',()=>{clearTimeout(catalogTimer);catalogTimer=setTimeout(()=>{query=$('contentSearch').value;page=1;catalog();},300);});
$('contentFilter').addEventListener('change',()=>{filter=$('contentFilter').value;page=1;catalog();});$('contentSort').addEventListener('change',()=>{sort=$('contentSort').value;page=1;catalog();});
$('contentPrevious').addEventListener('click',()=>{if(page>1){page--;catalog();}});$('contentNext').addEventListener('click',()=>{if(page<pages){page++;catalog();}});
document.querySelectorAll('[data-content-view]').forEach(b=>b.addEventListener('click',()=>switchView(b.dataset.contentView)));
window.addEventListener('hashchange',()=>switchView(location.hash==='#releases'?'releases':'catalog'));
const toggle=$('adminMobileMenu'),backdrop=$('adminNavBackdrop');function close(){document.body.classList.remove('admin-nav-open');document.documentElement.classList.remove('admin-mobile-menu-open');toggle.setAttribute('aria-expanded','false');backdrop.hidden=true;}
toggle.addEventListener('click',()=>{const open=toggle.getAttribute('aria-expanded')!=='true';document.body.classList.toggle('admin-nav-open',open);document.documentElement.classList.toggle('admin-mobile-menu-open',open);toggle.setAttribute('aria-expanded',String(open));backdrop.hidden=!open;});backdrop.addEventListener('click',close);document.addEventListener('keydown',e=>{if(e.key==='Escape')close();});window.addEventListener('storage',e=>{if(e.key===KEY){close();bootstrap();}});
bootstrap();
})();
