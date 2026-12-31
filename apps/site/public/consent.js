// Google Tag Manager și acordul pentru cookie-uri (decizia CI-9).
// Containerul se cere de la Google doar după „Accept”. Fără acord nu pleacă nicio cerere și nu se pune niciun cookie.
(function(){
  const GTM='GTM-TMJBTJGW', KEY='analyzator-cookies', DAYS=180;
  window.dataLayer=window.dataLayer||[];
  function gtag(){ dataLayer.push(arguments); }
  // Reclamele rămân refuzate și după „Accept”: acordul se cere doar pentru statistici.
  gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'denied'});

  function saved(){
    try{
      const c=JSON.parse(localStorage.getItem(KEY));
      return c&&(c.choice==='yes'||c.choice==='no')&&Date.now()-c.at<DAYS*864e5?c.choice:null;
    }catch(e){ return null; }
  }
  function save(choice){ try{ localStorage.setItem(KEY,JSON.stringify({choice,at:Date.now()})); }catch(e){} }

  let loaded=false;
  function load(){
    if(loaded) return; loaded=true;
    gtag('consent','update',{analytics_storage:'granted'});
    dataLayer.push({'gtm.start':Date.now(),event:'gtm.js'});
    const s=document.createElement('script'); s.async=true; s.src='https://www.googletagmanager.com/gtm.js?id='+GTM;
    document.head.append(s);
  }
  function forget(){
    const domains=['','; domain='+location.hostname,'; domain=.'+location.hostname];
    for(const name of document.cookie.split('; ').map(c=>c.split('=')[0]).filter(n=>/^_ga(_|$)/.test(n)))
      for(const d of domains) document.cookie=name+'=; path=/; max-age=0'+d;
  }

  const el=(tag,text,cls)=>{ const e=document.createElement(tag); if(text) e.textContent=text; if(cls) e.className=cls; return e; };
  let box=null;
  function close(){ if(box){ box.remove(); box=null; } }
  function choose(choice){
    save(choice); close();
    if(choice==='yes'){ load(); return; }
    forget();
    // Containerul deja pornit se oprește doar cu pagina reîncărcată.
    if(loaded) location.reload();
  }
  function ask(focus){
    close();
    box=el('section','','cookies'); box.setAttribute('role','region'); box.setAttribute('aria-label','Cookie-uri');
    const more=el('details');
    more.append(el('summary','Ce cookie-uri sunt'),
      el('p','_ga și _ga_ZP7LMTXQGR, puse de Google Analytics. Deosebesc vizitatorii între ei și durează cel mult 2 ani. Datele sunt prelucrate de Google pentru Prodins SRL (AdSymphony) și nu sunt folosite pentru reclame.'),
      el('p','Alegerea ta se păstrează în browser 6 luni. Separat, numărăm vizitele fără cookie-uri, prin Cloudflare.'));
    const yes=el('button','Accept'), no=el('button','Refuz'), row=el('div','','cookies-row');
    yes.type=no.type='button';
    yes.addEventListener('click',()=>choose('yes')); no.addEventListener('click',()=>choose('no'));
    row.append(no,yes);
    box.append(el('h2','Cookie-uri pentru statistici'),
      el('p','Cu acordul tău, folosim Google Analytics ca să vedem ce se citește pe site și de unde vin vizitatorii. Fără acord, nu punem niciun cookie. Poți schimba alegerea oricând, din „Setări cookie-uri”, în josul paginii.'),
      more,row);
    document.body.append(box);
    if(focus) no.focus();
  }

  for(const b of document.querySelectorAll('[data-cookies]')){ b.hidden=false; b.addEventListener('click',()=>ask(true)); }
  const choice=saved();
  if(choice==='yes') load(); else if(!choice) ask(false);
})();
