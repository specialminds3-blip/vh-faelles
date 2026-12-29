(function(){
  'use strict';

  // Fælles logoadgang. Skift kun denne værdi, hvis holdetiden skal ændres.
  const HOLD_MS=5000, MOVE_MARGIN=24;
  const bindings=new WeakMap();
  let gesture=null, timer=null, suppressClick=false;
  const SVG_NS='http://www.w3.org/2000/svg';
  const scriptUrl=document.currentScript?.src;
  const defaultLogo=scriptUrl ? new URL('vh-logo.png',scriptUrl).href : '../vh-faelles/vh-logo.png';
  const touchOptions={capture:true,passive:false};

  function getBinding(target){
    for(let node=target;node;node=node.parentElement){
      const config=bindings.get(node);
      if(config)return {logo:node,config};
    }
    return null;
  }
  function canStart(binding){
    if(!binding||!binding.logo.isConnected||document.hidden)return false;
    if(binding.logo.getClientRects&&binding.logo.getClientRects().length===0)return false;
    return binding.config.canStart?.()!==false;
  }
  function clearTimer(g){
    clearTimeout(timer);timer=null;
    g?.logo.classList.remove('vh-logo-holding');
  }
  function begin(binding,kind,id){
    if(gesture||!canStart(binding))return false;
    suppressClick=false;
    const g={...binding,kind,id,rect:binding.logo.getBoundingClientRect(),state:'holding'};
    gesture=g;g.logo.classList.add('vh-logo-holding');
    timer=setTimeout(()=>{
      if(gesture!==g||g.state!=='holding')return;
      g.state='fired';suppressClick=true;clearTimer(g);
      // Åbn med det samme. Behold gesturen indtil løft, så der ikke klikkes i administrationen.
      if(canStart(g))g.config.onHold();
    },HOLD_MS);
    return true;
  }
  function inside(g,x,y){
    const r=g.rect,m=MOVE_MARGIN;
    return x>=r.left-m&&x<=r.right+m&&y>=r.top-m&&y<=r.bottom+m;
  }
  function cancel(){
    if(!gesture)return;
    if(gesture.state==='holding')gesture.state='cancelled';
    suppressClick=true;clearTimer(gesture);
  }
  function finish(allowTap){
    const g=gesture;if(!g)return;
    const shortTap=allowTap&&g.state==='holding'&&canStart(g);
    gesture=null;clearTimer(g);suppressClick=true;
    if(g.kind==='pointer'){
      try{if(g.logo.hasPointerCapture(g.id))g.logo.releasePointerCapture(g.id)}catch(_){}
    }
    // Et kort tryk kan stadig bruges til Hjem i portalen. Underlogoer har ingen kort-tryk-admin.
    if(shortTap)g.logo.click();
  }
  function findTouch(list,id){
    for(let i=0;i<list.length;i++)if(list[i].identifier===id)return list[i];
    return null;
  }
  document.addEventListener('touchstart',e=>{
    if(gesture){
      if(e.touches.length>1||gesture.kind!=='touch')cancel();
      if(e.cancelable)e.preventDefault();
      return;
    }
    if(e.touches.length===1)suppressClick=false;
    if(e.touches.length!==1)return;
    const binding=getBinding(e.target),t=e.changedTouches[0];
    if(binding&&t&&begin(binding,'touch',t.identifier)&&e.cancelable)e.preventDefault();
  },touchOptions);
  document.addEventListener('touchmove',e=>{
    const g=gesture;if(!g||g.kind!=='touch')return;
    if(e.cancelable)e.preventDefault();
    const t=findTouch(e.touches,g.id);
    if(!t||e.touches.length!==1||!inside(g,t.clientX,t.clientY))cancel();
  },touchOptions);
  document.addEventListener('touchend',e=>{
    const g=gesture;if(!g||g.kind!=='touch')return;
    if(e.cancelable)e.preventDefault();
    if(findTouch(e.changedTouches,g.id)||!findTouch(e.touches,g.id))finish(true);
  },touchOptions);
  document.addEventListener('touchcancel',e=>{
    const g=gesture;if(!g||g.kind!=='touch')return;
    if(e.cancelable)e.preventDefault();
    if(findTouch(e.changedTouches,g.id)||!findTouch(e.touches,g.id)){cancel();finish(false);}
  },touchOptions);

  // Rigtige touch-events ejer fingerholdet, også hvis browserens touch-pointer bliver annulleret.
  document.addEventListener('pointerdown',e=>{
    if(e.pointerType==='touch')return;
    if(gesture){
      if(e.pointerId!==gesture.id||gesture.kind!=='pointer')cancel();
      return;
    }
    if(e.isPrimary)suppressClick=false;
    if(!e.isPrimary||e.button!==0)return;
    const binding=getBinding(e.target);
    if(binding&&begin(binding,'pointer',e.pointerId)){
      if(e.cancelable)e.preventDefault();
      try{binding.logo.setPointerCapture(e.pointerId)}catch(_){}
    }
  },true);
  document.addEventListener('pointermove',e=>{
    const g=gesture;
    if(g?.kind==='pointer'&&e.pointerId===g.id&&!inside(g,e.clientX,e.clientY))cancel();
  },true);
  document.addEventListener('pointerup',e=>{
    const g=gesture;
    if(g?.kind==='pointer'&&e.pointerId===g.id){if(e.cancelable)e.preventDefault();finish(true);}
  },true);
  document.addEventListener('pointercancel',e=>{
    const g=gesture;
    if(g?.kind==='pointer'&&e.pointerId===g.id){cancel();finish(false);}
  },true);
  document.addEventListener('lostpointercapture',e=>{
    const g=gesture;
    if(g?.kind==='pointer'&&e.pointerId===g.id&&g.state==='holding')cancel();
  },true);
  document.addEventListener('click',e=>{
    if(suppressClick&&e.detail!==0){suppressClick=false;e.preventDefault();e.stopImmediatePropagation();}
  },true);
  function leave(){
    if(gesture){cancel();finish(false);}
  }
  window.addEventListener('blur',leave);
  window.addEventListener('pagehide',leave);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)leave();});

  function bind(logo,options){
    if(!logo||typeof options?.onHold!=='function')return;
    const wasBound=bindings.has(logo);
    bindings.set(logo,options);
    logo.classList.add('vh-logo-holdable');
    logo.style.setProperty('--vh-logo-hold-duration',HOLD_MS+'ms');
    let ring=logo.querySelector('.vh-logo-hold-ring');
    if(!ring){
      ring=document.createElementNS(SVG_NS,'svg');
      ring.setAttribute('class','vh-logo-hold-ring');
      ring.setAttribute('viewBox','0 0 100 100');
      ring.setAttribute('aria-hidden','true');
      ring.setAttribute('focusable','false');
      const path=document.createElementNS(SVG_NS,'path');
      path.setAttribute('pathLength','100');
      path.setAttribute('d','M50 3 H81 Q97 3 97 19 V81 Q97 97 81 97 H19 Q3 97 3 81 V19 Q3 3 19 3 H50');
      ring.append(path);logo.append(ring);
    }
    // Skjul også ved en kortvarig uoverensstemmelse mellem cachede CSS/JS-versioner.
    // Den fælles CSS viser ringen med display:block!important under holdet.
    ring.style.display='none';
    if(!wasBound){
      logo.addEventListener('contextmenu',e=>e.preventDefault());
      logo.addEventListener('dragstart',e=>e.preventDefault());
    }
  }
  window.VHLogo={bind,holdMs:HOLD_MS};

  // Eksisterende header-API bevares, så alle nuværende onAdmin- og onBack-funktioner virker som før.
  window.VHHeader={mount:function(target,options){
    const o=options||{}; const header=document.createElement('header'); header.className='vh-shared-header';
    const back=document.createElement('button'); back.type='button'; back.className='vh-shared-back'; back.setAttribute('aria-label','Tilbage til forsiden'); back.innerHTML='<svg viewBox="0 0 120 120" aria-hidden="true" focusable="false"><path d="M25 47 L60 17 L95 47" fill="none" stroke="#204956" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><path d="M35 42 V77 H52 V57 H68 V77 H85 V42 L60 23Z" fill="#204956"/><path d="M83 96 H36 M49 84 L36 96 L49 108" fill="none" stroke="#419e83" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>'; back.hidden=typeof o.onBack!=='function'; back.addEventListener('click',()=>o.onBack?.());
    const title=document.createElement('h1'); title.textContent=o.title||'';
    const logo=document.createElement('button'); logo.type='button'; logo.className='vh-shared-logo';
    const img=document.createElement('img'); img.src=o.logoUrl||defaultLogo; img.alt='Vores Hverdag'; img.draggable=false; logo.append(img);
    if(typeof o.onAdmin==='function'){
      logo.setAttribute('aria-label','Administration: hold logoet i '+(HOLD_MS/1000)+' sekunder');
      bind(logo,{onHold:()=>o.onAdmin()});
    }else{
      logo.setAttribute('aria-label','Vores Hverdag');
      logo.tabIndex=-1;
    }
    header.append(back,title,logo);target.replaceChildren(header);
    return {setTitle:value=>{title.textContent=value;},element:header};
  }};
})();
