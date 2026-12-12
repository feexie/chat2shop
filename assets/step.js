// Stepped demo: elements with data-step="n" appear at step n; data-until="m" hides them after step m.
(function(){
  const qs=new URLSearchParams(location.search);
  if(qs.has('shot')) document.documentElement.classList.add('shot');
  const caps=window.CAPS||[];
  const max=caps.length-1;
  let k=Math.min(max,Math.max(0,parseInt(qs.get('step')||'0',10)));
  const els=[...document.querySelectorAll('[data-step]')];
  els.forEach(e=>{e.dataset.disp=e.style.display||'';});
  function show(n,animate){
    k=n;
    els.forEach(e=>{
      const s=+e.dataset.step, u=e.dataset.until!==undefined?+e.dataset.until:1e9;
      const vis=s<=n && n<=u;
      const was=e.style.display!=='none';
      e.style.display=vis?e.dataset.disp:'none';
      if(vis&&!was&&animate){e.classList.remove('pop');void e.offsetWidth;e.classList.add('pop');}
    });
    document.querySelectorAll('[data-scroll]').forEach(box=>{box.scrollTop=box.scrollHeight;
      // keep newest messages in view: trim from top
      const kids=[...box.children].filter(c=>c.style.display!=='none');
      kids.forEach(c=>c.style.removeProperty('margin-top'));
    });
    if(window.onStep) window.onStep(n);
    const cap=document.querySelector('.stepper .cap'); if(cap) cap.textContent=(n+1)+'/'+(max+1)+' · '+(caps[n]||'');
    fit();
  }
  // hide oldest visible bubbles until the newest fit (chat feel)
  function fit(){
    document.querySelectorAll('[data-fit]').forEach(box=>{
      box.querySelectorAll('[data-fit-hidden]').forEach(c=>{delete c.dataset.fitHidden; const s=c.dataset.step,u=c.dataset.until; const vis=(s===undefined||+s<=k)&&(u===undefined||k<=+u); c.style.display=vis?(c.dataset.disp||''):'none';});
      const kids=[...box.children].filter(c=>c.style.display!=='none');
      kids.forEach(c=>c.classList.remove('gone'));
      let i=0;
      while(box.scrollHeight>box.clientHeight+1 && i<kids.length-1){kids[i].style.display='none';kids[i].dataset.fitHidden='1';i++;}
    });
  }
  const bar=document.createElement('div'); bar.className='stepper';
  bar.innerHTML='<button class="ghost" data-a="p">Back</button><span class="cap"></span><button data-a="n">Next</button>';
  document.body.appendChild(bar);
  bar.addEventListener('click',e=>{const a=e.target.dataset.a; if(a==='n') show(k>=max?0:k+1,true); if(a==='p') show(Math.max(0,k-1),true);});
  window.addEventListener('keydown',e=>{if(e.key==='ArrowRight'||e.key===' ') show(k>=max?0:k+1,true); if(e.key==='ArrowLeft') show(Math.max(0,k-1),true);});
  window.c2sShow=show;
  show(k,false);
  const auto=qs.get('auto'); if(auto){setInterval(()=>show(k>=max?0:k+1,true),+auto||2600);}
})();
