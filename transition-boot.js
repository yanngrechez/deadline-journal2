(function(){
  function validState(state,path,now=Date.now()){
    return !!state&&['region','country'].includes(state.kind)&&typeof state.name==='string'&&state.name.length>0&&state.name.length<=160&&
      state.path===path&&Number.isFinite(state.time)&&now-state.time>=0&&now-state.time<30000&&
      Array.isArray(state.flags)&&state.flags.length<=250&&state.flags.every(src=>typeof src==='string'&&/^\/flags\/[a-z]{2}\.svg$/.test(src));
  }
  function flagLayout(count,width,height){
    if(!count)return {positions:[],gap:0};
    const lengths=[width,height,width,height],intervals=[1,1,1,1];
    for(let remaining=count-4;remaining>0;remaining--){
      let side=0;
      for(let i=1;i<4;i++)if(lengths[i]/intervals[i]>lengths[side]/intervals[side])side=i;
      intervals[side]++;
    }
    const positions=[];
    intervals.forEach((n,side)=>{for(let step=0;step<n;step++){
      const t=step/n;
      positions.push(side===0?[width*t,0]:side===1?[width,height*t]:side===2?[width*(1-t),height]:[0,height*(1-t)]);
    }});
    return {positions:positions.slice(0,count),gap:Math.min(...lengths.map((length,i)=>length/intervals[i]))};
  }
  if(typeof module!=='undefined'&&module.exports)module.exports={validState,flagLayout};
  if(typeof window==='undefined')return;
  window.validDeadlineTransition=state=>validState(state,location.pathname+location.search);
  const flagSprite='/transition-flags.webp';
  let flagImage,flagReady;
  window.prepareDeadlineFlags=function(){
    if(!flagReady){
      flagImage=new Image();flagImage.decoding='async';flagImage.src=flagSprite;
      flagReady=flagImage.decode?flagImage.decode():new Promise(resolve=>{flagImage.onload=resolve;flagImage.onerror=resolve});
      flagReady=flagReady.catch(()=>{flagReady=null;});
    }
    return flagReady;
  };
  const warmFlags=()=>{if(!matchMedia('(prefers-reduced-motion: reduce)').matches&&!navigator.connection?.saveData&&!navigator.connection?.effectiveType?.includes('2g'))window.prepareDeadlineFlags();};
  addEventListener('load',()=>{if('requestIdleCallback' in window)requestIdleCallback(warmFlags,{timeout:1500});else setTimeout(warmFlags,500);},{once:true});

  // Shared geometry keeps the outgoing and first destination frame identical.
  window.createDeadlineTitle=function(name,flags=[],atlas=false){
    const layer=document.createElement('div');
    layer.className='page-transition-layer';
    layer.setAttribute('aria-hidden','true');
    layer.setAttribute('data-no-translate','true');
    layer.innerHTML='<span class="page-transition-backdrop"></span>';
    const word=document.createElement('span');
    word.className='page-transition-word is-centered';
    const localizedBreaks={'Oriente Medio y Norte de África':'Oriente Medio y\nNorte de África','Moyen-Orient et Afrique du Nord':'Moyen-Orient et\nAfrique du Nord','África subsahariana':'África\nsubsahariana','Afrique subsaharienne':'Afrique\nsubsaharienne'};
    Object.assign(localizedBreaks,{"Naher Osten und Nordafrika": "Naher Osten und\nNordafrika", "Midden-Oosten en Noord-Afrika": "Midden-Oosten en\nNoord-Afrika", "Közel-Kelet és Észak-Afrika": "Közel-Kelet és\nÉszak-Afrika", "Noord- en Zuid-Amerika": "Noord- en\nZuid-Amerika", "Ázsia és a csendes-óceáni térség": "Ázsia és a\ncsendes-óceáni térség"});
    const display=localizedBreaks[name]|| (name==='Middle East & North Africa'?'Middle East &\nNorth Africa':name==='Sub-Saharan Africa'?'Sub-Saharan\nAfrica':name);
    // Keep contextual letter forms, kerning and right-to-left shaping intact.
    word.dir='auto';
    word.textContent=display;
    const available=atlas?Math.min(440,innerWidth*.78,innerHeight*.78)*.8:Math.min(660,innerWidth-96);
    const longest=Math.max(...display.split('\n').map(line=>line.length));
    const maxHeight=Math.min(220,innerHeight*.36)-38;
    const lines=display.includes('\n')||(!atlas&&longest>19)?2:1;
    const lineLength=display.includes('\n')?longest:Math.ceil(longest/lines);
    const maxSize=atlas?48:90;
    word.style.fontSize=Math.max(16,Math.min(maxSize,Math.max(28,innerWidth*.07),available/(lineLength*.59),maxHeight/(lines*1.12)))+'px';
    layer.appendChild(word);
    if(atlas){
      const globe=document.createElementNS('http://www.w3.org/2000/svg','svg');
      globe.setAttribute('class','page-transition-atlas');
      globe.setAttribute('viewBox','0 0 400 400');
      globe.innerHTML='<circle cx="200" cy="200" r="176"/><g opacity=".65"><ellipse cx="200" cy="200" rx="78" ry="176"/><ellipse cx="200" cy="200" rx="176" ry="64"/><path d="M24 200H376"/></g>';
      for(const path of globe.querySelectorAll('circle,ellipse,path'))path.setAttribute('pathLength','1');
      layer.insertBefore(globe,word);
    }
    document.body.appendChild(layer);
    let frame=null;
    if(flags.length&&!atlas){
      frame=document.createElement('span');
      frame.className='page-transition-flag-frame is-visible';
      layer.appendChild(frame);
      const {width,height}=frame.getBoundingClientRect();
      const {positions,gap}=flagLayout(flags.length,width,height);
      const widthLimit=innerWidth<=700?19:28;
      const size=Math.min(widthLimit,gap*.58),tileHeight=size/1.4;
      frame.style.setProperty('--flag-sprite','url("'+flagSprite+'")');
      frame.style.setProperty('--flag-width',size+'px');
      frame.style.setProperty('--flag-height',tileHeight+'px');
      frame.style.setProperty('--flag-sheet',size*26+'px '+tileHeight*26+'px');
      flags.forEach((flag,index)=>{
        const image=document.createElement('span');
        image.className='page-transition-flag';image.dataset.flag=flag;
        const code=flag.match(/\/([a-z]{2})\.svg$/)?.[1];
        if(!code)return;
        const [x,y]=positions[index];
        image.style.left=x+'px';image.style.top=y+'px';
        image.style.backgroundPosition=-(code.charCodeAt(0)-97)*size+'px '+-(code.charCodeAt(1)-97)*tileHeight+'px';
        frame.appendChild(image);
      });
      // The entire border uses one image, so each tile paints together. Never
      // hide a cached sheet while a second decode promise settles on arrival.
      window.prepareDeadlineFlags();
    }
    return {layer,word,backdrop:layer.firstElementChild,flagFrame:frame};
  };
  // Consume the hand-off once, before the first paint. Reloads and history
  // restores should always show their real page and saved scroll position.
  const key='deadline-page-transition';
  const prefix='#deadline-transition=';
  let raw;
  try{raw=sessionStorage.getItem(key);if(raw)sessionStorage.removeItem(key)}catch{}
  // Accept links from an older tab during a rolling deployment.
  if(location.hash.startsWith(prefix)){
    try{raw=decodeURIComponent(location.hash.slice(prefix.length))}catch{}
    try{history.replaceState(history.state,'',location.pathname+location.search)}catch{}
  }
  if(!raw||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const navigationType=performance.getEntriesByType?.('navigation')[0]?.type;
  if(navigationType&&navigationType!=='navigate')return;
  let state;
  try{state=JSON.parse(raw)}catch{return}
  if(!window.validDeadlineTransition(state))return;
  window.__DEADLINE_TRANSITION_BOOT=state;
  const {layer,backdrop}=window.createDeadlineTitle(state.name,state.kind==='region'?state.flags:[],state.atlas===true);
  layer.dataset.transitionBoot='true';
  backdrop.style.opacity='1';
  // Recover if a destination script fails to load.
  window.__DEADLINE_TRANSITION_TIMER=window.setTimeout(()=>{
    delete window.__DEADLINE_TRANSITION_BOOT;
    layer.remove();
  },2000);
})();
