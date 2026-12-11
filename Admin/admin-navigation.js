
/* Shared sidebar state: URL is the navigation source of truth. */
(()=>{'use strict';
const defaults={ 'content.html':'', 'community.html':'tickets', 'health.html':'health', 'settings.html':'settings' };
const aliases={'content.html':new Set(['','releases']),'community.html':new Set(['tickets','requests','profiles']),'health.html':new Set(['health','audit','recovery']),'settings.html':new Set(['settings','roles'])};
function update(){
 const current=location.pathname.split('/').pop()||'overview.html';
 const raw=decodeURIComponent(location.hash.slice(1));const hash=aliases[current]?.has(raw)?raw:(defaults[current]||'');
 const key=current+(hash?'#'+hash:'');
 const links=[...document.querySelectorAll('#adminSidebar nav a[href]')];
 for(const a of links){const url=new URL(a.getAttribute('href'),location.href);const target=url.pathname.split('/').pop()+(url.hash||'');
  const active=target===key || (current==='content.html'&&hash===''&&target==='content.html');
  a.classList.toggle('active',active);if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
 }
 const active=links.find(a=>a.classList.contains('active'));if(active){const group=active.closest('details.nav-group');if(group)group.open=true;}
}
window.addEventListener('hashchange',()=>queueMicrotask(update));
window.addEventListener('pageshow',update);update();
})();
