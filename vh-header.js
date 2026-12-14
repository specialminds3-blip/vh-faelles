(function(){
  'use strict';
  window.VHHeader={mount:function(target,options){
    const o=options||{}; const header=document.createElement('header'); header.className='vh-shared-header';
    const back=document.createElement('button'); back.type='button'; back.className='vh-shared-back'; back.textContent='🏠 Tilbage'; back.hidden=typeof o.onBack!=='function'; back.addEventListener('click',()=>o.onBack?.());
    const title=document.createElement('h1'); title.textContent=o.title||'';
    const logo=document.createElement('button'); logo.type='button'; logo.className='vh-shared-logo'; logo.setAttribute('aria-label','Administration: tre tryk');
    const img=document.createElement('img'); img.src=o.logoUrl||'https://specialminds3-blip.github.io/vh-faelles/vh-logo.png'; img.alt='VH'; logo.append(img);
    let taps=0,last=0; logo.addEventListener('click',()=>{const now=Date.now(); taps=now-last>900?1:taps+1;last=now;if(taps===3){taps=0;o.onAdmin?.();}});
    header.append(back,title,logo);target.replaceChildren(header);return {setTitle:value=>{title.textContent=value;},element:header};
  }};
})();
