/* Authorized Admin Console shortcut in the existing sidebar. */
(()=>{'use strict';
const sidebar=document.querySelector('.sidebar'),utility=sidebar?.querySelector('.utility-nav');
if(!utility)return;
const issue=[...utility.querySelectorAll('a')].find(a=>a.textContent.includes('Issues & Ideas'));
const link=document.createElement('a');link.className='sb-admin-link';link.href='admin.html';link.hidden=true;
const icon=document.createElement('span');icon.className='ico';icon.setAttribute('aria-hidden','true');icon.textContent='⚙';link.append(icon,document.createTextNode(' Admin Console'));
if(issue)issue.after(link);else utility.append(link);
const style=document.createElement('style');style.textContent='.sb-admin-link[hidden]{display:none!important}.sb-admin-link{font-size:12px!important;min-height:36px!important;margin-top:6px!important;opacity:.9}.sb-admin-link .ico{font-size:16px}.sb-admin-link:focus-visible{outline:2px solid var(--cyan,#20c9ff);outline-offset:2px}';document.head.append(style);
const KEY='shopSongbookProfileSessionV2';
const API='https://script.google.com/macros/s/AKfycbx5EPKuoSLjsOj94G1Dufnq1PzZwuNo0cMUQ8ZMMns9fbKO67HFDgHr0zu7lkAAWOPI/exec';
function token(){try{const s=JSON.parse(localStorage.getItem(KEY)||'null');return s&&!s.needsReauth&&typeof s.sessionToken==='string'?s.sessionToken:''}catch{return ''}}
let checked='',generation=0,controller=null,lastCheck=0;
function authorized(data){return data?.success===true&&!!(data.admin?.role||data.actor?.role||data.role)}
async function verify(force=false){
 const t=token();if(!force&&t===checked&&Date.now()-lastCheck<300000)return;
 checked=t;lastCheck=Date.now();const n=++generation;
 if(controller)controller.abort();link.hidden=true;
 if(!t){console.info('[Songbook Admin sidebar] No signed-in Songbook profile session.');return}
 controller=new AbortController();const active=controller,timer=setTimeout(()=>active.abort(),15000);
 async function call(action){const response=await fetch(API,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action,sessionToken:t}),cache:'no-store',signal:active.signal});if(!response.ok)throw Error('HTTP '+response.status);return response.json()}
 try{
  let data=await call('adminSidebarAccess');
  if(!authorized(data)&&n===generation&&t===token())data=await call('adminBootstrap');
  if(n!==generation||t!==token())return;
  if(authorized(data))link.hidden=false;
  else console.info('[Songbook Admin sidebar] Authorization not confirmed; shortcut hidden.');
 }catch(e){if(n===generation){link.hidden=true;if(e.name!=='AbortError')console.warn('[Songbook Admin sidebar] Authorization check failed:',e.message)}}
 finally{clearTimeout(timer);if(controller===active)controller=null}
}
verify(true);window.addEventListener('songbook:session-changed',()=>verify(true));window.addEventListener('storage',e=>{if(e.key===KEY||e.key===null)verify(true)});window.addEventListener('focus',()=>verify(true));setInterval(()=>verify(false),300000);
})();
