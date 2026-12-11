(() => {
'use strict';
const API='https://script.google.com/macros/s/AKfycbx5EPKuoSLjsOj94G1Dufnq1PzZwuNo0cMUQ8ZMMns9fbKO67HFDgHr0zu7lkAAWOPI/exec',SESSION_KEY='shopSongbookProfileSessionV2',TIMEOUT=25000,CACHE_MS=60000;
const $=id=>document.getElementById(id);
let generation=0,controller=null,role=null,analytics=null,usage=null,analyticsAt=0,usageAt=0,analyticsDays=null,usageDays=null,view='operations',dataSequence=0;
function session(){try{const s=JSON.parse(localStorage.getItem(SESSION_KEY)||'null');return s&&!s.needsReauth&&typeof s.sessionToken==='string'&&s.sessionToken?s:null;}catch{return null;}}
function errText(e){return e?.name==='AbortError'?'Request timed out or was canceled.':String(e?.message||'Request failed.');}
async function api(action,payload={},signal){
 const identity=session();if(!identity)throw Error('Sign in on Songbook Profiles first.');
 const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),TIMEOUT),abort=()=>ctl.abort();signal?.addEventListener('abort',abort,{once:true});
 try{
  const response=await fetch(API,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action,sessionToken:identity.sessionToken,...payload}),signal:ctl.signal,cache:'no-store'});
  if(!response.ok)throw Error('Server response unavailable.');const data=await response.json();
  if(typeof data?.success!=='boolean')throw Error('Invalid server response.');
  if(session()?.sessionToken!==identity.sessionToken)throw Error('Session changed.');
  if(!data.success)throw Error(data.message||'Request failed.');return data;
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
function status(id,text){$(id).textContent=text||'';}
function gate(text){$('app').classList.add('hidden');$('gate').hidden=false;status('gateText',text);}
function show(){ $('gate').hidden=true;$('app').classList.remove('hidden'); }
function safeCount(n){const v=Number(n);return Number.isSafeInteger(v)&&v>=0?v:0;}
function escapeHtml(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function stat(label,value){return `<div class="stat"><small>${escapeHtml(label)}</small><b>${escapeHtml(value??'—')}</b></div>`;}
function bars(rows){if(!Array.isArray(rows)||!rows.length)return '<p class="note">No recorded data.</p>';const max=Math.max(1,...rows.map(x=>safeCount(x.count)));return rows.slice(0,12).map(x=>`<div class="bar-row"><span title="${escapeHtml(x.label)}">${escapeHtml(x.label)}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.max(2,Math.round(safeCount(x.count)/max*100))}%"></div></div><strong>${safeCount(x.count)}</strong></div>`).join('');}
function monthly(rows){if(!Array.isArray(rows)||!rows.length)return '<p class="note">No recorded data.</p>';const items=rows.slice(-12),max=Math.max(1,...items.map(x=>safeCount(x.count)));return '<div class="monthly-columns" role="img" aria-label="Monthly recorded counts">'+items.map(x=>{const n=safeCount(x.count),height=n?Math.max(5,Math.round(n/max*100)):0;return `<div class="monthly-column"><strong>${n}</strong><div class="monthly-column-track"><div class="monthly-column-fill" style="height:${height}%"></div></div><small title="${escapeHtml(x.label)}">${escapeHtml(x.label)}</small></div>`;}).join('')+'</div>';}
function entries(rows){return Array.isArray(rows)&&rows.length?rows.map(x=>`<div class="stack-item">${escapeHtml(x.label||x.title||x.id)}<div class="meta">${escapeHtml(x.id||'')}${x.ageDays!=null?' · '+safeCount(x.ageDays)+' days':''}${x.when?' · '+escapeHtml(new Date(x.when).toLocaleString()):''}</div></div>`).join(''):'<div class="empty">Nothing to show.</div>';}
function renderAnalytics(){
 if(!analytics)return;
 const m=analytics.metrics,c=analytics.catalog;
 $('analyticsStats').innerHTML=[['Songs',m.songs],['Artists',m.artists],['Profiles',m.profiles],['New profiles',m.newProfiles],['Requests',m.requests],['Reports',m.reports],['Ideas',m.ideas],['Favorites',m.favorites],['Following links',m.follows],['Source Spotify IDs',m.spotifyCoverage+'%']].map(x=>stat(...x)).join('');
 $('analyticsCharts').innerHTML=Object.entries(analytics.trends).map(([key,rows])=>`<div class="card detail"><h2>${escapeHtml(key[0].toUpperCase()+key.slice(1))} by month</h2>${monthly(rows.map(x=>({label:x.month,count:x.count})))}</div>`).join('');
 $('analyticsNotes').innerHTML='<h2>Data limitations</h2>'+analytics.limitations.map(x=>`<p class="note">${escapeHtml(x)}</p>`).join('');
 $('insightStats').innerHTML=[['Favorites',m.favorites],['Following links',m.follows],['New profiles',m.newProfiles],['Ideas submitted',m.ideas]].map(x=>stat(...x)).join('');
 $('insightArtists').innerHTML=bars(c.topArtists);$('insightTunings').innerHTML=bars(c.tunings);$('insightArrangements').innerHTML=bars(c.arrangements);$('insightFavorites').innerHTML=bars((analytics.topFavorites||[]).filter(x=>x.label!==x.songId));$('activityList').innerHTML=entries(analytics.activity);
}
const usageFeatures={search:'Search',filters:'Filters',randomizer:'Random song',spotify_click:'Spotify button clicks'};
function renderUsage(){
 if(!usage)return;const r=usage,traffic=r.traffic;
 const rank=(result,label)=>result?.available?(result.items?.length?bars(result.items.map(label)):'<p class="note">No matching active records.</p>'):'<p class="note">This ranking could not be verified from its source sheets.</p>';
 const daily=traffic.days?.length?bars(traffic.days.map(x=>({label:x.day+(x.limited?' (capped)':''),count:x.browsers}))):'<p class="note">No opted-in activity recorded for this period. Unobserved dates are not shown.</p>';
 const features=traffic.features?.length?bars(traffic.features.map(x=>({label:usageFeatures[x.key]||x.key,count:x.count}))):'<p class="note">No feature telemetry recorded yet.</p>';
 $('usagePanels').innerHTML=`<div class="card detail"><h2>Visitors by day</h2><p class="note">Approximate unique daily browsers · ${escapeHtml(traffic.scope)} · up to ${safeCount(traffic.windowDays)} days. No data before collection. Capped days can undercount.</p>${daily}</div><div class="card detail"><h2>Most-used index features</h2><p class="note">Approximate opted-in browser-days using each feature; not total actions. Spotify clicks are not plays.</p>${features}</div><div class="card detail"><h2>Most-followed public profiles</h2><p class="note">Current active follower links, counted once per follower.</p>${rank(r.followers,x=>({label:x.name,count:x.count}))}</div><div class="card detail"><h2>Top favorited songs</h2><p class="note">Current active favorites matched to published songs, counted once per profile.</p>${rank(r.favorites,x=>({label:[x.artist,x.title,x.tuning].filter(Boolean).join(' — '),count:x.count}))}</div>`;
}
function selectView(next){
 if(!['operations','insights','activity'].includes(next))next='operations';view=next;
 document.querySelectorAll('[data-analytics-view]').forEach(b=>{const active=b.dataset.analyticsView===next;b.classList.toggle('active',active);b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1;});
 document.querySelectorAll('[data-analytics-panel]').forEach(p=>p.hidden=p.dataset.analyticsPanel!==next);
 if(role)loadData();
}
async function loadData(force=false){
 if(!role)return;
 const days=Number($('analyticsPeriod').value),token=session()?.sessionToken,seq=generation,requestId=++dataSequence;
 if(force){controller?.abort();controller=new AbortController();analyticsAt=usageAt=0;}
 const signal=controller?.signal;
 if(!analytics||analyticsDays!==days||Date.now()-analyticsAt>=CACHE_MS){
  status('analyticsFeedback','Loading reporting data…');$('reloadAnalytics').disabled=true;
  try{const r=await api('adminAnalytics',{days},signal);if(seq!==generation||requestId!==dataSequence||session()?.sessionToken!==token)return;
   if(!r.metrics||!r.catalog||!r.trends||!Array.isArray(r.limitations)||!Array.isArray(r.activity))throw Error('Incomplete analytics response.');
   analytics=r;analyticsDays=days;analyticsAt=Date.now();renderAnalytics();status('analyticsFeedback','');
  }catch(e){if(seq===generation&&requestId===dataSequence)status('analyticsFeedback','Analytics unavailable: '+errText(e));}
  finally{if(requestId===dataSequence)$('reloadAnalytics').disabled=false;}
 }else renderAnalytics();
 if(view==='operations'){
  const usageWindow=days===7?7:30;
  if(!usage||usageDays!==usageWindow||Date.now()-usageAt>=CACHE_MS){
   status('usageFeedback','Loading usage data…');
   try{const r=await api('adminUsageAnalytics',{days:usageWindow},signal);if(seq!==generation||requestId!==dataSequence||session()?.sessionToken!==token)return;
    if(!r.traffic||!r.followers||!r.favorites)throw Error('Incomplete usage response.');
    usage=r;usageDays=usageWindow;usageAt=Date.now();renderUsage();status('usageFeedback','');
   }catch(e){if(seq===generation&&requestId===dataSequence)status('usageFeedback','Usage analytics unavailable: '+errText(e));}
  }else renderUsage();
 }
}
async function bootstrap(){
 const seq=++generation;dataSequence++;controller?.abort();controller=new AbortController();role=null;
 if(!session()){gate('Sign in on Songbook Profiles, then return here.');return;}
 const token=session().sessionToken;gate('Checking Admin access…');
 try{
  const access=await api('adminSidebarAccess',{},controller.signal);if(seq!==generation)return;
  if(!['Owner','Administrator'].includes(access.admin?.role)){gate('Administrator access is required for Analytics.');return;}
  role=access.admin.role;$('adminRole').textContent=role;show();await loadData();
 }catch(e){if(seq===generation)gate('Could not load Analytics: '+errText(e));}
}
$('retry').addEventListener('click',bootstrap);$('refresh').addEventListener('click',bootstrap);
$('reloadAnalytics').addEventListener('click',()=>loadData(true));$('analyticsPeriod').addEventListener('change',()=>{analyticsAt=0;loadData();});
document.querySelectorAll('[data-analytics-view]').forEach(b=>b.addEventListener('click',()=>selectView(b.dataset.analyticsView)));
const toggle=$('adminMobileMenu'),sidebar=$('adminSidebar'),backdrop=$('adminNavBackdrop');
function closeMenu(){document.body.classList.remove('admin-nav-open');document.documentElement.classList.remove('admin-mobile-menu-open');toggle.setAttribute('aria-expanded','false');backdrop.hidden=true;}
toggle.addEventListener('click',()=>{const open=toggle.getAttribute('aria-expanded')!=='true';document.body.classList.toggle('admin-nav-open',open);document.documentElement.classList.toggle('admin-mobile-menu-open',open);toggle.setAttribute('aria-expanded',String(open));backdrop.hidden=!open;});backdrop.addEventListener('click',closeMenu);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&toggle.getAttribute('aria-expanded')==='true'){closeMenu();toggle.focus();}});
window.addEventListener('storage',e=>{if(e.key===SESSION_KEY){closeMenu();bootstrap();}});
bootstrap();
})();
