// Google Tag Manager (cu GA4 în el), doar după acordul vizitatorului (decizia CL). Până la acord nu pleacă nicio cerere spre Google.
// Alegerea stă într-un cookie comun cu app.analyzator.ro; aplicația îl citește în apps/web/src/lib/usage.ts.
(function(){
  if(location.hostname!=='analyzator.ro') return; // adresa de probă și rulările locale nu se măsoară
  const GTM='GTM-TMJBTJGW', DOMAIN='; domain=analyzator.ro; path=/; secure; samesite=lax';
  const choice=()=>(document.cookie.match(/(?:^|; )az_consent=(da|nu)(?:;|$)/)||[])[1];
  let loaded=false, box=null;

  function load(){
    if(loaded) return; loaded=true;
    window.dataLayer=window.dataLayer||[];
    function gtag(){dataLayer.push(arguments);}
    gtag('consent','default',{analytics_storage:'granted',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
    gtag('js',new Date());
    const s=document.createElement('script'); s.async=true; s.src='https://www.googletagmanager.com/gtm.js?id='+GTM; document.head.append(s);
  }
  function choose(v){
    document.cookie='az_consent='+v+'; max-age=15552000'+DOMAIN; // 180 de zile
    box.remove(); box=null;
    if(v==='da') return load();
    for(const c of document.cookie.split('; ')){ const n=c.split('=')[0]; if(/^_ga(_|$)/.test(n)) document.cookie=n+'=; max-age=0'+DOMAIN; }
    if(loaded) location.reload(); // scriptul deja pornit se oprește doar cu pagina
  }
  function ask(focus){
    if(!box){
      box=document.createElement('section'); box.className='consent'; box.setAttribute('aria-label','Cookie-uri');
      box.innerHTML='<p>Folosim Google Analytics ca să vedem câți oameni intră pe site și ce citesc. Cookie-urile lui se pun doar dacă ești de acord.</p><div><button type="button" class="btn" value="nu">Refuz</button><button type="button" class="btn" value="da">Accept</button></div>';
      box.addEventListener('click',e=>{ const b=e.target.closest('button'); if(b) choose(b.value); });
      document.body.append(box);
    }
    if(focus) box.querySelector('button').focus();
  }

  if(choice()==='da') load();
  function ready(){
    const b=document.getElementById('cookies');
    if(b){ b.hidden=false; b.addEventListener('click',()=>ask(true)); }
    if(!choice()) ask(false);
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',ready); else ready();
})();
