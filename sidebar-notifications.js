/* Shared sidebar notification bell and inbox. */
(()=>{'use strict';
const API='https://script.google.com/macros/s/AKfycbx5EPKuoSLjsOj94G1Dufnq1PzZwuNo0cMUQ8ZMMns9fbKO67HFDgHr0zu7lkAAWOPI/exec';
const KEY='shopSongbookProfileSessionV2';
const $=(id)=>document.getElementById(id);
const css=`
.sb-profile-row{display:flex;align-items:stretch;gap:6px}.sb-profile-row>a{flex:1;min-width:0}.sb-bell{position:relative;display:flex;align-items:center;justify-content:center;flex:0 0 44px;min-height:44px;padding:0;border:1px solid var(--line,#1e4a73);border-radius:10px;background:transparent;color:var(--text,#f4f8ff);cursor:pointer;font-size:19px}.sb-bell:hover,.sb-bell[aria-expanded=true]{background:var(--active-bg,#103656);border-color:var(--cyan,#20c9ff)}.sb-bell:focus-visible{outline:2px solid var(--cyan,#20c9ff);outline-offset:2px}.sb-bell-count{position:absolute;top:-5px;right:-5px;min-width:18px;padding:2px 4px;border-radius:20px;background:var(--cyan,#20c9ff);color:#04182b;font:800 10px/1.2 system-ui;text-align:center}.sb-inbox{position:fixed;z-index:10050;top:72px;left:min(285px,calc(100vw - 365px));width:min(365px,calc(100vw - 24px));max-height:min(75vh,650px);display:flex;flex-direction:column;border:1px solid var(--line,#1e4a73);border-radius:14px;background:#061b30;color:#f4f8ff;box-shadow:0 18px 55px #000a;overflow:hidden}.sb-inbox[hidden]{display:none!important}.sb-inbox-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:14px 16px;border-bottom:1px solid #245078}.sb-inbox-head strong{font-size:15px}.sb-inbox button{cursor:pointer}.sb-inbox-close,.sb-inbox-refresh{background:#0b2c49;border:1px solid #2b638a;border-radius:8px;color:#e7f6ff;min-height:32px;padding:5px 10px}.sb-inbox-content{overflow-y:auto;min-height:70px;padding:12px;display:grid;gap:9px}.sb-inbox-item{padding:12px;border:1px solid #245078;border-radius:10px;background:#0a263f;display:grid;gap:7px}.sb-inbox-item.unread{border-left:3px solid #20c9ff}.sb-inbox-item strong{font-size:13px}.sb-inbox-item p{margin:0;color:#bbd3e7;font-size:12px;line-height:1.5}.sb-inbox-item a{color:#62d8ff;font-size:12px}.sb-inbox-actions{display:flex;gap:8px;flex-wrap:wrap}.sb-inbox-actions button{background:#103450;color:#e7f6ff;border:1px solid #2b638a;border-radius:7px;padding:6px 9px;font-size:12px}.sb-inbox-footer{padding:10px 14px;border-top:1px solid #245078;display:flex;justify-content:flex-end}.sb-inbox-note{color:#bbd3e7;font-size:13px;line-height:1.5;margin:0}.sb-admin-inline{display:inline-flex;align-items:center;gap:8px;margin-left:8px;color:#9bdfff;font-size:12px}
@media(max-width:820px){.sb-inbox{top:64px;left:12px;right:12px;width:auto;max-height:calc(100dvh - 85px)}}`;
const style=document.createElement('style');style.textContent=css;document.head.append(style);
function session(){try{const s=JSON.parse(localStorage.getItem(KEY)||'null');return s&&!s.needsReauth&&typeof s.sessionToken==='string'&&s.sessionToken?s:null}catch{return null}}
let identity='',sequence=0,opened=false,loading=false,requestGeneration=0;
function token(){return session()?.sessionToken||''}
async function request(action,params={},signal){const t=token();if(!t)throw Error('Sign in to view notifications.');const controller=new AbortController();if(signal){if(signal.aborted)controller.abort();else signal.addEventListener('abort',()=>controller.abort(),{once:true})}const timer=setTimeout(()=>controller.abort(),18000);try{const r=await fetch(API,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action,sessionToken:t,...params}),signal:controller.signal,cache:'no-store'});if(!r.ok)throw Error('Notification service unavailable.');const result=await r.json();if(!result||result.success!==true)throw Error(result?.message||'Request could not be completed.');return result}finally{clearTimeout(timer)}}
const sidebar=document.querySelector('.sidebar');const profileLink=sidebar?.querySelector('.page-nav a[href^="profiles.html"]');
let bell;
if(profileLink){const row=document.createElement('div');row.className='sb-profile-row';profileLink.replaceWith(row);row.append(profileLink);bell=document.createElement('button');bell.type='button';bell.className='sb-bell';bell.setAttribute('aria-label','Open notifications');bell.setAttribute('aria-expanded','false');bell.textContent='🔔';row.append(bell)}
if(!bell){const back=[...document.querySelectorAll('a[href="profiles.html"]')][0];if(back){bell=document.createElement('button');bell.type='button';bell.className='sb-bell';bell.style.display='inline-flex';bell.style.verticalAlign='middle';bell.style.marginLeft='8px';bell.setAttribute('aria-label','Open notifications');bell.setAttribute('aria-expanded','false');bell.textContent='🔔';back.after(bell)}}
if(!bell)return;
const panel=document.createElement('section');panel.className='sb-inbox';panel.id='sbInbox';panel.hidden=true;panel.setAttribute('aria-label','Notifications');panel.innerHTML='<div class="sb-inbox-head"><strong>🔔 Notifications</strong><button class="sb-inbox-close" type="button" aria-label="Close notifications">✕</button></div><div class="sb-inbox-content" role="status" aria-live="polite"></div><div class="sb-inbox-footer"><button class="sb-inbox-refresh" type="button">Refresh</button></div>';document.body.append(panel);
const content=panel.querySelector('.sb-inbox-content');function message(text){content.replaceChildren();const p=document.createElement('p');p.className='sb-inbox-note';p.textContent=text;content.append(p)}
function reset(){sequence++;if(activeController){activeController.abort();activeController=null}loading=false;lastItems=[];identity=token();if(bell.querySelector('.sb-bell-count'))bell.querySelector('.sb-bell-count').remove();message(identity?'Open the bell to load your notifications.':'Sign in through Profiles to view your notifications.');}
function close(){opened=false;panel.hidden=true;bell.setAttribute('aria-expanded','false')}
function allowedLink(value){try{if(!value||String(value).startsWith('//'))return null;const url=new URL(String(value),location.href);return url.origin===location.origin&&/^\/(?!\/)/.test(url.pathname)?url.href:null}catch{return null}}
function render(items){content.replaceChildren();if(!items.length){message('No notifications yet.');return}items.forEach(item=>{const card=document.createElement('article');card.className='sb-inbox-item'+(!item.read?' unread':'');const title=document.createElement('strong');title.textContent=String(item.title||'Notification');const msg=document.createElement('p');msg.textContent=String(item.message||'');card.append(title,msg);const actions=document.createElement('div');actions.className='sb-inbox-actions';const href=allowedLink(item.link);if(href){const a=document.createElement('a');a.href=href;a.textContent='View update';actions.append(a)}if(!item.read){const read=document.createElement('button');read.type='button';read.textContent='Mark read';read.addEventListener('click',()=>change(item,false,read));actions.append(read)}const dismiss=document.createElement('button');dismiss.type='button';dismiss.textContent='Dismiss';dismiss.addEventListener('click',()=>change(item,true,dismiss));actions.append(dismiss);card.append(actions);content.append(card)})}
let lastItems=[];
function updateBadge(unread){bell.querySelector('.sb-bell-count')?.remove();if(unread>0){const badge=document.createElement('span');badge.className='sb-bell-count';badge.textContent=unread>99?'99+':String(unread);bell.append(badge)}}
async function change(item,dismiss,button){
 if(loading||button.disabled)return;
 button.disabled=true;const old=button.textContent;button.textContent='Working…';
 const t=token(),n=sequence;
 try{await request('markNotificationRead',{notificationId:item.id,dismiss});if(t!==token()||n!==sequence)return;await load(true)}
 catch(e){if(t===token()&&n===sequence)message(e.message)}
 finally{button.disabled=false;button.textContent=old}
}
async function load(force=false){
 const t=token();if(!t){reset();return}
 if(loading&&!force)return;
 const n=++sequence;if(activeController)activeController.abort();const controller=new AbortController();activeController=controller;identity=t;loading=true;
 if(opened)message('Loading notifications…');
 try{const r=await request('getNotificationCenter',{},controller.signal);if(n!==sequence||t!==token())return;
   lastItems=Array.isArray(r.items)?r.items:[];
   updateBadge(Number(r.unread||0));if(opened)render(lastItems);
 }catch(e){if(n===sequence&&t===token()&&opened)message(e.message)}
 finally{if(n===sequence){loading=false;if(activeController===controller)activeController=null}}
}
bell.addEventListener('click',()=>{if(opened){close();return}opened=true;panel.hidden=false;bell.setAttribute('aria-expanded','true');load()});panel.querySelector('.sb-inbox-close').addEventListener('click',close);panel.querySelector('.sb-inbox-refresh').addEventListener('click',load);document.addEventListener('keydown',e=>{if(e.key==='Escape'&&opened)close()});document.addEventListener('click',e=>{if(opened&&!panel.contains(e.target)&&!bell.contains(e.target))close()});
reset();load();window.addEventListener('songbook:session-changed',()=>{close();reset();load()});window.addEventListener('storage',e=>{if(e.key===KEY){close();reset();load()}});window.addEventListener('focus',()=>{if(identity!==token()){close();reset();load()}else load()});setInterval(()=>{if(identity!==token()){close();reset();load()}},2000);setInterval(()=>{if(token()&&!loading)load()},60000);
})();
