(() => {
'use strict';
const API='https://script.google.com/macros/s/AKfycbx5EPKuoSLjsOj94G1Dufnq1PzZwuNo0cMUQ8ZMMns9fbKO67HFDgHr0zu7lkAAWOPI/exec',KEY='shopSongbookProfileSessionV2';
const $=id=>document.getElementById(id);
let epoch=0,role='',page=1,pages=1,query='',filter='',catalogRequest=0,releaseRequest=0,view='catalog',catalogTimer=null;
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
async function catalog(force=false){
 if(!role)return;const id=++catalogRequest,seq=epoch;const source=filter==='source'||filter==='source-unmatched';
 text('contentCatalogStatus','Loading catalog…');$('contentCatalogRows').replaceChildren();
 try{const r=await api('adminCatalogSearch',{catalogView:source?'source':'published',page,pageSize:100,query,filter:filter==='source'?'':filter==='source-unmatched'?'unmatched':filter});if(seq!==epoch||id!==catalogRequest)return;
  if(!Array.isArray(r.rows)||!Number.isInteger(r.page)||!Number.isInteger(r.totalPages))throw Error('Incomplete catalog response.');
  page=r.page;pages=Math.max(1,r.totalPages);const body=$('contentCatalogRows');body.replaceChildren();
  for(const item of r.rows){const tr=document.createElement('tr');cell(tr,source?item.row:item.id);cell(tr,item.artist);cell(tr,item.title);cell(tr,item.tuning);cell(tr,item.arrangement);body.append(tr);}
  text('contentCatalogStatus',r.rows.length+' records on this page. Editing is available in the legacy Admin Console.');text('contentPage','Page '+page+' of '+pages);$('contentPrevious').disabled=page<=1;$('contentNext').disabled=page>=pages;
 }catch(e){if(seq===epoch&&id===catalogRequest)text('contentCatalogStatus','Catalog unavailable: '+error(e));}
}
async function releases(){
 if(!role)return;const id=++releaseRequest,seq=epoch;text('contentReleasesStatus','Loading releases…');$('contentReleaseList').replaceChildren();
 try{const r=await api('adminReleaseList');if(seq!==epoch||id!==releaseRequest)return;if(!Array.isArray(r.entries))throw Error('Incomplete release list.');
  const list=$('contentReleaseList');list.replaceChildren();
  for(const item of r.entries){const box=document.createElement('div');box.className='card detail';const title=document.createElement('strong'),meta=document.createElement('p');title.textContent=String(item.title||item.version||item.id||'Release');meta.className='note';meta.textContent=[item.product,item.version,item.state||item.status].filter(Boolean).join(' · ');box.append(title,meta);list.append(box);}
  text('contentReleasesStatus',r.entries.length+' release records. Use the legacy Admin Console to edit or publish.');
 }catch(e){if(seq===epoch&&id===releaseRequest)text('contentReleasesStatus','Releases unavailable: '+error(e));}
}
function switchView(next){view=next==='releases'?'releases':'catalog';$('contentCatalog').hidden=view!=='catalog';$('contentReleases').hidden=view!=='releases';document.querySelectorAll('[data-content-view]').forEach(b=>{const selected=b.dataset.contentView===view;b.classList.toggle('active',selected);b.setAttribute('aria-selected',String(selected));});if(role)(view==='catalog'?catalog():releases());}
async function bootstrap(){const seq=++epoch;role='';if(!session()){gate('Sign in through Songbook Profiles first.');return;}gate('Checking Administrator access…');
 try{const result=await api('adminSidebarAccess');if(seq!==epoch)return;if(!['Owner','Administrator'].includes(result.admin?.role)){gate('Administrator access required.');return;}role=result.admin.role;text('adminRole',role);show();switchView(location.hash==='#releases'?'releases':'catalog');}
 catch(e){if(seq===epoch)gate('Could not load Content Management: '+error(e));}}
$('retry').addEventListener('click',bootstrap);$('refresh').addEventListener('click',bootstrap);
$('contentCatalogRefresh').addEventListener('click',()=>catalog(true));$('contentReleasesRefresh').addEventListener('click',releases);
$('contentSearch').addEventListener('input',()=>{clearTimeout(catalogTimer);catalogTimer=setTimeout(()=>{query=$('contentSearch').value;page=1;catalog();},300);});
$('contentFilter').addEventListener('change',()=>{filter=$('contentFilter').value;page=1;catalog();});
$('contentPrevious').addEventListener('click',()=>{if(page>1){page--;catalog();}});$('contentNext').addEventListener('click',()=>{if(page<pages){page++;catalog();}});
document.querySelectorAll('[data-content-view]').forEach(b=>b.addEventListener('click',()=>switchView(b.dataset.contentView)));
window.addEventListener('hashchange',()=>switchView(location.hash==='#releases'?'releases':'catalog'));
const toggle=$('adminMobileMenu'),backdrop=$('adminNavBackdrop');function close(){document.body.classList.remove('admin-nav-open');document.documentElement.classList.remove('admin-mobile-menu-open');toggle.setAttribute('aria-expanded','false');backdrop.hidden=true;}
toggle.addEventListener('click',()=>{const open=toggle.getAttribute('aria-expanded')!=='true';document.body.classList.toggle('admin-nav-open',open);document.documentElement.classList.toggle('admin-mobile-menu-open',open);toggle.setAttribute('aria-expanded',String(open));backdrop.hidden=!open;});backdrop.addEventListener('click',close);document.addEventListener('keydown',e=>{if(e.key==='Escape')close();});window.addEventListener('storage',e=>{if(e.key===KEY){close();bootstrap();}});
bootstrap();
})();
