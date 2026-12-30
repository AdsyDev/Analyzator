// Harta din antet: curbe de nivel desenate pe canvas dintr-un relief cu cinci vârfuri, câte unul pentru fiecare dimensiune.
(function(){
  const cv=document.getElementById('map'); if(!cv||!cv.getContext) return;
  const ctx=cv.getContext('2d'), hero=cv.parentElement;
  const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const narrow=matchMedia('(max-width:980px)'); // aceeași limită ca în CSS
  // vârfuri: x, y (fracții din antet), rază x, rază y, rotație, înălțime
  const peaksWide=[[.67,.31,.12,.20,.4,1],[.85,.23,.11,.17,-.5,.82],[.75,.59,.12,.19,.3,.95],[.91,.74,.10,.16,-.2,.74],[.64,.83,.10,.15,.6,.66]];
  // pe ecrane înguste harta stă într-o bandă proprie, sub text
  const peaksNarrow=()=>[[.20,(H-120)/H,.30,96/H,.3,1],[.62,(H-152)/H,.26,84/H,-.4,.9],[.96,(H-66)/H,.22,70/H,.2,.78]];
  let W=0,H=0,dpr=1,cell=12,cols=0,rows=0,z=null,t=0,raf=0,seen=true;
  function size(){ const r=hero.getBoundingClientRect(); dpr=Math.min(2,window.devicePixelRatio||1); W=r.width; H=r.height; cv.width=Math.round(W*dpr); cv.height=Math.round(H*dpr); cell=W<700?10:12; cols=Math.ceil(W/cell)+1; rows=Math.ceil(H/cell)+1; z=new Float32Array(cols*rows); }
  function relief(){
    const wide=!narrow.matches, peaks=wide?peaksWide:peaksNarrow();
    for(let j=0;j<rows;j++){ const y=j*cell/H; for(let i=0;i<cols;i++){ const x=i*cell/W; let v=0;
      for(const p of peaks){ const c=Math.cos(p[4]),s=Math.sin(p[4]),dx=(x-p[0])*(W/H),dy=y-p[1]; const u=(c*dx+s*dy)/(p[2]*W/H),w=(-s*dx+c*dy)/p[3]; v+=p[5]*Math.exp(-(u*u+w*w)); }
      v+=.11*Math.sin(x*5.1+t*.9)*Math.cos(y*4.3-t*.7)+.06*Math.sin(x*9.7-t*.6+1.3)*Math.sin(y*8.1+t*.5);
      // relieful se stinge spre text și sub meniu, ca liniile să nu treacă prin cuvinte sau prin logo
      if(wide){ let r=Math.min(1,Math.max(0,(x-.50)/.12)); v*=r*r*(3-2*r); }
      { let q=wide?(j*cell-88)/96:(j*cell-(H-262))/96; q=Math.min(1,Math.max(0,q)); v*=q*q*(3-2*q); }
      z[j*cols+i]=v; } }
  }
  function draw(){
    relief(); ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,W,H); ctx.lineCap='round'; ctx.strokeStyle='#fff';
    const lv=[]; for(let l=.14;l<1.2;l+=.085) lv.push(l);
    lv.forEach((L,k)=>{ const idx=k%4===0; ctx.lineWidth=idx?2.2:1.1; ctx.globalAlpha=idx?.95:.6; ctx.beginPath();
      for(let j=0;j<rows-1;j++) for(let i=0;i<cols-1;i++){
        const a=z[j*cols+i],b=z[j*cols+i+1],c=z[(j+1)*cols+i+1],d=z[(j+1)*cols+i];
        const m=(a>L?8:0)|(b>L?4:0)|(c>L?2:0)|(d>L?1:0); if(m===0||m===15) continue;
        const x=i*cell,y=j*cell, T=[x+cell*(L-a)/(b-a),y], R=[x+cell,y+cell*(L-b)/(c-b)], B=[x+cell*(L-d)/(c-d),y+cell], Lf=[x,y+cell*(L-a)/(d-a)];
        const seg=(p,q)=>{ctx.moveTo(p[0],p[1]);ctx.lineTo(q[0],q[1]);};
        switch(m){case 1:case 14:seg(Lf,B);break;case 2:case 13:seg(B,R);break;case 3:case 12:seg(Lf,R);break;case 4:case 11:seg(T,R);break;case 6:case 9:seg(T,B);break;case 7:case 8:seg(Lf,T);break;case 5:seg(Lf,T);seg(B,R);break;case 10:seg(Lf,B);seg(T,R);break;}
      }
      ctx.stroke(); });
    ctx.globalAlpha=1;
  }
  function loop(){ if(seen){ t+=.006; draw(); } raf=requestAnimationFrame(loop); }
  size(); draw();
  const redraw=()=>{ size(); draw(); };
  if('ResizeObserver' in window) new ResizeObserver(redraw).observe(hero); else addEventListener('resize',redraw);
  if(!still){ if('IntersectionObserver' in window) new IntersectionObserver(e=>{seen=e[0].isIntersecting;}).observe(hero); loop(); }
})();
