(function(){
  'use strict';
  window.VHHeader={mount:function(target,options){
    const o=options||{}; const header=document.createElement('header'); header.className='vh-shared-header';
    const back=document.createElement('button'); back.type='button'; back.className='vh-shared-back'; back.setAttribute('aria-label','Tilbage til forsiden'); back.innerHTML='<svg viewBox="0 0 120 120" aria-hidden="true" focusable="false"><path d="M25 47 L60 17 L95 47" fill="none" stroke="#204956" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><path d="M35 42 V77 H52 V57 H68 V77 H85 V42 L60 23Z" fill="#204956"/><path d="M83 96 H36 M49 84 L36 96 L49 108" fill="none" stroke="#419e83" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>'; back.hidden=typeof o.onBack!=='function'; back.addEventListener('click',()=>o.onBack?.());
    const title=document.createElement('h1'); title.textContent=o.title||'';
    const logo=document.createElement('button'); logo.type='button'; logo.className='vh-shared-logo'; logo.setAttribute('aria-label','Administration: tre tryk');
    const img=document.createElement('img'); img.src=o.logoUrl||'https://specialminds3-blip.github.io/vh-faelles/vh-logo.png'; img.alt='VH'; logo.append(img);
    let taps=0,last=0; logo.addEventListener('click',()=>{const now=Date.now(); taps=now-last>900?1:taps+1;last=now;if(taps===3){taps=0;o.onAdmin?.();}});
    header.append(back,title,logo);target.replaceChildren(header);return {setTitle:value=>{title.textContent=value;},element:header};
  }};
})();
