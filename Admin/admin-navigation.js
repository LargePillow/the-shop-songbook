/* Shared Admin navigation. Replace admin-navigation.js with this file after migration. */
(() => {
  'use strict';
  if (window.__adminNavReady) return;
  window.__adminNavReady = true;
  // Shared Admin browser-tab favicon.
  const iconHref='../Songbook/favicon.png';
  let icon=document.head.querySelector('link[rel="icon"]');
  if(!icon){icon=document.createElement('link');icon.rel='icon';document.head.append(icon);}
  icon.type='image/png';icon.href=iconHref;
  const groups = [
    ['Main', [['Overview','overview.html'],['Analytics & Insights','analytics.html']]],
    ['Content Management', [['Song Catalog','content.html#catalog'],['Patch Notes','content.html#releases']]],
    ['Community', [['Issues & Ideas','community.html#tickets'],['Song Requests','community.html#requests'],['Profiles','community.html#profiles']]],
    ['System Health', [['System Overview','health.html#health'],['Audit Log','health.html#audit'],['History Recovery','health.html#recovery']]],
    ['Settings & Access', [['Site Settings','settings.html#settings'],['Access Roles','settings.html#roles']]]
  ];
  const titles = {
    'overview.html':['Overview','Manage the Songbook without editing spreadsheet rows.'],
    'analytics.html':['Analytics & Insights','Explore Songbook activity and trends.'],
    'content.html#catalog':['Song Catalog','Manage songs and catalog overrides.'],
    'content.html#releases':['Patch Notes','Create and publish release notes.'],
    'community.html#tickets':['Issues & Ideas','Review reports, feedback, and ideas.'],
    'community.html#requests':['Song Requests','Review and manage requested songs.'],
    'community.html#profiles':['Profiles','Manage Songbook profiles and account status.'],
    'health.html#health':['System Overview','Monitor storage, workers, and diagnostics.'],
    'health.html#audit':['Audit Log','Review administrative activity and changes.'],
    'health.html#recovery':['History Recovery','Review historical records and recovery options.'],
    'settings.html#settings':['Site Settings','Configure Songbook settings and administrative controls.'],
    'settings.html#roles':['Access Roles','Manage profile grants and role permissions.']
  };
  const defaults = {'content.html':'catalog','community.html':'tickets','health.html':'health','settings.html':'settings'};
  const make = (tag, cls, text) => { const x=document.createElement(tag);if(cls)x.className=cls;if(text)x.textContent=text;return x; };
  let sidebar, button, backdrop, priorFocus, open=false;
  const mobile=()=>window.matchMedia('(max-width:900px)').matches;
  function currentKey(){
    const file=location.pathname.split('/').pop()||'overview.html';
    let hash='';try{hash=decodeURIComponent(location.hash.slice(1));}catch(_){hash='';}
    const key=file+(hash?'#'+hash:'');
    if(titles[key])return key;
    return file+(defaults[file]?'#'+defaults[file]:'');
  }
  function refresh(){
    const key=currentKey();
    const root=sidebar||document.getElementById('adminSidebar');
    if(!root)return;
    for(const a of root.querySelectorAll('nav a[href]')){
      const u=new URL(a.getAttribute('href'),location.href);
      const target=u.pathname.split('/').pop()+u.hash;
      const active=target===key || (key==='content.html#catalog'&&target==='content.html');
      a.classList.toggle('active',active);
      if(active){a.setAttribute('aria-current','page');const d=a.closest('details.nav-group');if(d)d.open=true;}
      else a.removeAttribute('aria-current');
    }
    // Page modules continue to own their panels. Shared shell owns headings only on migrated pages.
    if(sidebar&&titles[key]){
      const heading=document.querySelector('#app header.top h1');
      const subtitle=document.querySelector('#app header.top h1 + p');
      if(heading)heading.textContent=titles[key][0];
      if(subtitle)subtitle.textContent=titles[key][1];
      document.title=titles[key][0]+' | Songbook Admin';
    }
  }
  function setOpen(next){
    if(!sidebar)return;
    open=Boolean(next)&&mobile();
    sidebar.classList.toggle('open',open);
    backdrop.hidden=!open;
    button.setAttribute('aria-expanded',String(open));
    document.documentElement.classList.toggle('admin-drawer-open',open);button.classList.toggle('is-open',open);
    if(open){priorFocus=document.activeElement;const first=sidebar.querySelector('nav a[href],nav summary');if(first)first.focus();}
    else if(priorFocus){priorFocus.focus();priorFocus=null;}
  }
  function init(){
    const mount=document.getElementById('adminSidebarMount');
    if(!mount){refresh();return;}
    if(mount.dataset.mounted==='true')return;
    mount.dataset.mounted='true';
    const style=make('style');style.id='admin-navigation-styles';
    style.textContent=`
      #adminSidebarMount{width:260px;min-width:0}
      #adminSidebar{position:sticky;top:0;width:260px;height:100dvh;overflow-y:auto;overflow-x:hidden;display:flex;flex-direction:column;box-sizing:border-box;padding:16px 12px;background:rgba(5,23,40,.93)!important;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border-right:1px solid var(--line,#24445e);color:var(--text,#eaf4ff);z-index:1102}
      #adminSidebar .nav-brand{display:flex;align-items:center;gap:10px;padding:13px 7px 14px;font-weight:800}
      #adminSidebar .nav-brand img{width:52px;height:52px;flex:0 0 52px;object-fit:contain}#adminSidebar .nav-brand-words{display:flex;flex-direction:column;gap:1px;color:#fff;font-weight:900;font-size:18px;line-height:1.02;letter-spacing:.01em;text-transform:uppercase}
      #adminSidebar nav{display:grid;grid-template-columns:minmax(0,1fr);gap:5px;flex:0 0 auto;width:100%}#adminSidebar .nav-footer{margin-top:auto;border-top:1px solid var(--line,#24445e);padding-top:14px;flex:0 0 auto;width:100%}
      #adminSidebar details{border-radius:9px}
      #adminSidebar summary{cursor:pointer;padding:12px;list-style:none;font-weight:800}
      #adminSidebar summary::-webkit-details-marker{display:none}
      #adminSidebar .nav-children{display:grid;gap:4px;padding:3px 0 8px 12px}
      #adminSidebar a{display:block;padding:11px 12px;border-radius:9px;text-decoration:none;color:var(--muted,#9fb6c9);font-size:13px;font-weight:700}
      #adminSidebar .admin-nav-icon{display:none!important}
      #adminSidebar nav a{display:flex;align-items:center;gap:0;min-width:0;white-space:normal;line-height:1.4}#adminSidebar nav a::before,#adminSidebar nav a::after{content:none!important;display:none!important}
      #adminSidebar a:hover,#adminSidebar a.active{background:var(--nav-active-bg,#10283d);color:var(--cyan,#22d3ee)}
      #adminSidebar a:focus-visible,#adminSidebar button:focus-visible,#adminNavButton:focus-visible{outline:2px solid var(--cyan,#22d3ee);outline-offset:2px}
      #adminSidebar summary{display:flex;justify-content:space-between;align-items:center;gap:10px}
      #adminSidebar summary::after{content:'+';color:var(--cyan,#22d3ee);font-size:18px;line-height:1}
      #adminSidebar details[open]>summary::after{content:'−'}
      #adminSidebar .nav-children{border-left:1px solid var(--line,#24445e);margin-left:14px;padding-left:8px}
      #adminSidebar .nav-brand{border-bottom:0!important;margin-bottom:12px;padding:13px 7px 14px;gap:10px}
      #adminSidebar .nav-footer a{font-size:13px;display:flex;align-items:center;gap:10px;padding:12px}#adminSidebar .nav-songbook-favicon{width:23px;height:23px;flex:0 0 23px;object-fit:contain}
      #adminNavButton,#adminNavBackdrop,.admin-mobile-header{display:none}
      .admin-mobile-header{box-sizing:border-box}
      .admin-mobile-title{display:block;color:#fff!important;font-weight:850;letter-spacing:0;line-height:1.1;text-transform:none;white-space:nowrap}
      .admin-mobile-logo{width:38px;height:38px;object-fit:contain}
      #adminSidebar .nav-children a{font-size:12px}
      #adminSidebar details summary{transition:background .16s ease,color .16s ease}
      #adminSidebar details summary:hover{background:var(--nav-active-bg,#10283d);color:var(--cyan,#22d3ee)}
      #adminNavButton .admin-menu-bars{display:block;position:relative;width:20px;height:20px;flex:0 0 20px}
      #adminNavButton .admin-menu-bars i{display:block;position:absolute;left:1px;width:18px;height:2px;border-radius:2px;background:currentColor;transform-origin:center;transition:top .2s ease,transform .2s ease,opacity .2s ease}
      #adminNavButton .admin-menu-bars i:nth-child(1){top:4px}
      #adminNavButton .admin-menu-bars i:nth-child(2){top:10px}
      #adminNavButton .admin-menu-bars i:nth-child(3){top:16px}
      #adminNavButton.is-open .admin-menu-bars i:nth-child(1){top:10px;transform:translateX(-6px) rotate(90deg)}
      #adminNavButton.is-open .admin-menu-bars i:nth-child(2){top:10px;opacity:1;transform:rotate(90deg)}
      #adminNavButton.is-open .admin-menu-bars i:nth-child(3){top:10px;transform:translateX(6px) rotate(90deg)}
      @media(max-width:900px){
        html.admin-drawer-open{overflow:hidden}
        #adminSidebarMount{width:0!important;min-width:0!important;flex:0 0 0!important}
        #adminSidebar{position:fixed!important;left:0!important;top:60px!important;bottom:0!important;width:min(300px,85vw)!important;height:calc(100dvh - 60px)!important;transform:translateX(-105%);visibility:hidden;transition:transform .18s ease;z-index:1102!important;box-shadow:10px 0 35px #0008}
        #adminSidebar.open{transform:translateX(0)!important;visibility:visible!important}
        #adminNavBackdrop:not([hidden]){display:block!important;position:fixed!important;inset:60px 0 0!important;background:#000a!important;z-index:1100!important}
        .admin-mobile-header{display:grid!important;grid-template-columns:44px minmax(0,1fr) 44px;align-items:center;gap:10px;position:fixed!important;top:0;left:0;right:0;height:60px;padding:0 12px;background:var(--bg,#06172a);border-bottom:1px solid var(--line,#24445e);z-index:1104!important}
        .admin-mobile-title{text-align:center;font-size:clamp(15px,4.2vw,18px);overflow:hidden;text-overflow:ellipsis}
        .admin-mobile-logo{justify-self:end;width:38px;height:38px}
        #adminNavButton{display:inline-flex!important;align-items:center;justify-content:center;position:relative!important;top:auto!important;left:auto!important;width:44px!important;height:42px!important;border:1px solid var(--line,#24445e)!important;border-radius:10px!important;background:var(--panel,#10283d)!important;color:#fff!important;z-index:auto!important;cursor:pointer;transition:background .16s ease,box-shadow .16s ease,border-color .16s ease}
        #adminNavButton:hover{background:var(--nav-active-bg,#163650)!important;border-color:#fff!important;box-shadow:0 0 0 2px #ffffff26}
        #adminNavButton:focus-visible{outline:2px solid #fff!important;outline-offset:2px}#adminNavButton:active{transform:scale(.97)}
        #app header.top{padding-left:0!important}
      }
      @media(prefers-reduced-motion:reduce){#adminSidebar{transition:none!important}}
    `;
    document.head.append(style);
    sidebar=make('aside');sidebar.id='adminSidebar';sidebar.setAttribute('aria-label','Admin navigation');
    const brand=make('div','nav-brand');const logo=make('img');logo.src='logo.png';logo.alt='';
    const brandWords=make('span','nav-brand-words');brandWords.append(make('span','','Songbook'),make('span','','Admin'));brand.append(logo,brandWords);
    sidebar.append(brand);
    const nav=make('nav');
    for(const [group,items] of groups){
      const parent=group==='Main'?nav:make('div','nav-children');
      for(const [label,href] of items){
        const a=make('a','',label);a.href=href;parent.append(a);
      }
      if(group!=='Main'){
        const details=make('details','nav-group');const summary=make('summary','',group);
        details.append(summary,parent);nav.append(details);
      }
    }
    sidebar.append(nav);
    const footer=make('div','nav-footer');
    const back=make('a','nav-songbook-link');back.href='../Songbook/index.html';
    const favicon=make('img','nav-songbook-favicon');favicon.src='../Songbook/favicon.png';favicon.alt='';
    back.append(favicon,make('span','','The Shop Songbook'));
    footer.append(back);sidebar.append(footer);mount.replaceChildren(sidebar);
    backdrop=make('div');backdrop.id='adminNavBackdrop';backdrop.hidden=true;
    button=make('button','admin-menu-animated');const bars=make('span','admin-menu-bars');for(let k=0;k<3;k++)bars.append(make('i'));button.append(bars);button.type='button';button.id='adminNavButton';button.setAttribute('aria-label','Open Admin navigation');button.setAttribute('aria-controls','adminSidebar');button.setAttribute('aria-expanded','false');
    const mobileHeader=make('header','admin-mobile-header');mobileHeader.id='adminMobileHeader';
    const mobileTitle=make('strong','admin-mobile-title','Songbook Admin');
    const mobileLogo=make('img','admin-mobile-logo');mobileLogo.src='logo.png';mobileLogo.alt='';
    mobileHeader.append(button,mobileTitle,mobileLogo);
    document.body.append(backdrop,mobileHeader);
    button.addEventListener('click',()=>setOpen(!open));backdrop.addEventListener('click',()=>setOpen(false));
    sidebar.addEventListener('click',e=>{if(e.target.closest('a[href]'))setOpen(false);});
    document.addEventListener('keydown',e=>{
      if(!open)return;
      if(e.key==='Escape'){e.preventDefault();setOpen(false);return;}
      if(e.key!=='Tab')return;
      const els=[...sidebar.querySelectorAll('button:not([disabled]),a[href],summary')].filter(x=>x.getClientRects().length);
      if(!els.length)return;
      if(e.shiftKey&&document.activeElement===els[0]){e.preventDefault();els[els.length-1].focus();}
      else if(!e.shiftKey&&document.activeElement===els[els.length-1]){e.preventDefault();els[0].focus();}
    });
    window.matchMedia('(max-width:900px)').addEventListener('change',()=>{if(!mobile())setOpen(false);});
    refresh();
  }
  window.addEventListener('hashchange',refresh);
  window.addEventListener('pageshow',refresh);
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
  window.SongbookAdminNavigation=Object.freeze({refresh,close:()=>setOpen(false)});
})();
