
const articles=window.DEADLINE_ARTICLES||[];
const countries=window.DEADLINE_COUNTRIES||[];
const topicNames={politics:'Politics',economics:'Economics',history:'History',philosophy:'Philosophy',psychology:'Psychology'};

function normalizeCountryName(value){
  return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/gi,'').toLowerCase();
}
const countryAliases={
  usa:'US',unitedstatesofamerica:'US',uk:'GB',greatbritain:'GB',russia:'RU',southkorea:'KR',northkorea:'KP',
  ivorycoast:'CI',czechia:'CZ',democraticrepublicofthecongo:'CD',drc:'CD',congokinshasa:'CD',congobrazzaville:'CG',
  palestinianterritories:'PS',easttimor:'TL',capeverde:'CV',vatican:'VA',macedonia:'MK',burma:'MM'
};
const countriesByCode=new Map(countries.map(country=>[country.code,country]));
const countriesByName=new Map(countries.map(country=>[normalizeCountryName(country.name),country]));
function countryByCode(code){return countriesByCode.get(String(code||'').toUpperCase())}
function countryForName(name){
  const normalized=normalizeCountryName(name);
  const alias=countryAliases[normalized];
  return alias?countryByCode(alias):countriesByName.get(normalized);
}
function countryForArticle(article){return countryByCode(article.country_code)||countryForName(article.country)}
function isRealArticle(article){return !article.is_placeholder}
function countryUrl(country){return DeadlineRoutes.countryUrl(country)}
function articleUrl(article){return DeadlineRoutes.articleUrl(article)}
function regionUrl(name){return DeadlineRoutes.regionUrl(name)}
function realArticlesForCountry(country){return articles.filter(article=>isRealArticle(article)&&countryForArticle(article)?.code===country.code)}

function articleTopics(article){
  const topics=Array.isArray(article.topics)?article.topics:[];
  return [...new Set(topics.map(topic=>String(topic).toLowerCase()).filter(topic=>topicNames[topic]))];
}
function topicMeta(article,withLeadingSeparator=false){
  return articleTopics(article).map((topic,index)=>
    `${index||withLeadingSeparator?'<span class="topic-separator"> · </span>':''}<span class="topic-label topic-${topic}">${topicNames[topic]}</span>`
  ).join('');
}
function articleMeta(article,linkCountry=false){
  const country=linkCountry?countryForArticle(article):null;
  const countryLabel=country
    ? `<a class="country-label country-transition-link" href="${countryUrl(country)}" aria-label="View ${country.name} stories">${article.country}</a>`
    : `<span class="country-label">${article.country}</span>`;
  return `${countryLabel}${topicMeta(article,true)}`;
}

const pageTransitionKey='deadline-page-transition';
const transitionMotion=matchMedia('(prefers-reduced-motion: reduce)');
let activePageTransition=null;
const transitionPrefetches=new Set();
function savePageTransition(transition){
  const value=JSON.stringify({kind:transition.kind,name:transition.name,path:transition.url.pathname+transition.url.search,flags:transition.flags||[],atlas:transition.atlas===true,time:Date.now()});
  try{sessionStorage.setItem(pageTransitionKey,value)}catch{}
  return value;
}
function takePageTransition(){
  let value=window.__DEADLINE_TRANSITION_BOOT?JSON.stringify(window.__DEADLINE_TRANSITION_BOOT):null;
  delete window.__DEADLINE_TRANSITION_BOOT;
  try{value=value||sessionStorage.getItem(pageTransitionKey);sessionStorage.removeItem(pageTransitionKey)}catch{}
  const prefix='#deadline-transition=';
  if(location.hash.startsWith(prefix)){
    if(!value){try{value=decodeURIComponent(location.hash.slice(prefix.length))}catch{}}
    history.replaceState(history.state,'',location.pathname+location.search);
  }
  try{return JSON.parse(value||'null')}catch{return null}
}
function transitionDestination(link){
  const url=new URL(link.href,location.href);
  if(url.origin!==location.origin||url.pathname===location.pathname&&url.search===location.search)return null;
  const route=DeadlineRoutes.resolve(url,articles);
  if(route.kind==='region'){
    const name=route.name;
    const flags=countries.filter(country=>country.region===name).map(country=>country.flag);
    return name?{kind:'region',name:window.journalTranslate?.(name)||name,url,flags,atlas:name==='Beyond Borders'}:null;
  }
  if(route.kind==='country'){
    const country=countryByCode(route.code);
    return country?{kind:'country',name:window.journalTranslate?.(country.name)||country.name,url}:null;
  }
  return null;
}
function preparePageTransition(link){
  if(transitionMotion.matches||navigator.connection?.saveData||link.target==='_blank'||link.hasAttribute('download'))return;
  const destination=transitionDestination(link);
  if(!destination)return;
  const href=destination.url.origin+destination.url.pathname+destination.url.search;
  // Warm only an intended destination, not every country on the map.
  if(!transitionPrefetches.has(href)&&transitionPrefetches.size<12){
    transitionPrefetches.add(href);
    const hint=document.createElement('link');hint.rel='prefetch';hint.as='document';hint.href=href;
    document.head.appendChild(hint);
  }
  if(destination.flags?.length)window.prepareDeadlineFlags?.();
}
function clearPageTransition(expected){
  if(expected&&activePageTransition!==expected)return;
  const active=activePageTransition;activePageTransition=null;
  if(active){clearTimeout(active.timer);active.animations.forEach(animation=>animation.cancel());}
  clearTimeout(window.__DEADLINE_TRANSITION_TIMER);
  document.body.classList.remove('page-transition-outgoing','page-transition-arriving');
  document.querySelectorAll('.page-transition-target').forEach(target=>target.classList.remove('page-transition-target'));
  document.querySelectorAll('.page-transition-layer').forEach(layer=>layer.remove());
}
function startPageTransition(event,link,transition){
  if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||link.target&&link.target!=='_self'||link.hasAttribute('download'))return;
  if(transitionMotion.matches||!Element.prototype.animate)return;
  if(activePageTransition?.phase==='outgoing'){event.preventDefault();return;}
  clearPageTransition();
  preparePageTransition(link);
  const source=link.closest('svg')&&event.clientX
    ? {left:event.clientX,top:event.clientY,width:1,height:1}
    : (link.querySelector('strong')||link).getBoundingClientRect();
  // Only take over the link after an overlay is successfully constructed.
  let title;
  try{title=window.createDeadlineTitle(transition.name,transition.kind==='region'?transition.flags:[],transition.atlas)}catch{clearPageTransition();return;}
  event.preventDefault();
  const {layer,backdrop,word,flagFrame}=title;
  const hero=word.getBoundingClientRect();
  const scale=Math.min(.45,Math.max(.12,source.width/hero.width));
  const x=source.left+source.width/2-innerWidth/2,y=source.top+source.height/2-innerHeight/2;
  const active=activePageTransition={phase:'outgoing',animations:[],timer:null};
  document.body.classList.add('page-transition-outgoing');
  const navigationUrl=new URL(transition.url.href);
  const navigate=()=>{
    if(activePageTransition!==active||active.navigated)return;
    active.navigated=true;
    clearTimeout(active.timer);
    navigationUrl.hash=`deadline-transition=${encodeURIComponent(savePageTransition(transition))}`;
    active.timer=setTimeout(()=>clearPageTransition(active),5000);
    try{location.assign(navigationUrl.href)}catch{clearPageTransition(active)}
  };
  const timing={duration:transition.atlas?700:440,easing:'cubic-bezier(.22,.7,.22,1)',fill:'forwards'};
  try{
    active.animations.push(backdrop.animate([{opacity:0},{opacity:1}],timing));
    const expand=word.animate([
      {transform:`translate(calc(-50% + ${x}px),calc(-50% + ${y}px)) scale(${scale})`,opacity:0},
      {opacity:1,offset:.2},
      {transform:'translate(-50%,-50%) scale(1)',opacity:1}
    ],timing);
    active.animations.push(expand);
    if(flagFrame){
      // Read frame geometry once, before starting any animation writes.
      const width=flagFrame.offsetWidth,height=flagFrame.offsetHeight;
      const flags=[...flagFrame.querySelectorAll('.page-transition-flag')];
      flags.forEach((flag,index)=>{
        const dx=(parseFloat(flag.style.left)/width-.5)*-20,dy=(parseFloat(flag.style.top)/height-.5)*-20;
        active.animations.push(flag.animate([
          {opacity:0,transform:`translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) scale(.8)`},
          {opacity:1,transform:'translate(-50%,-50%) scale(1)'}
        ],{duration:280,delay:35+index/Math.max(1,flags.length-1)*100,easing:'cubic-bezier(.22,.7,.22,1)',fill:'both'}));
      });
    }
    expand.finished.then(navigate,()=>{});
    // A cancelled or unavailable animation must never trap the reader.
    active.timer=setTimeout(navigate,transition.atlas?1100:800);
  }catch{navigate();}
}
async function showArrivalTransition(){
  const saved=takePageTransition();
  if(transitionMotion.matches||!Element.prototype.animate){clearPageTransition();return;}
  const route=DeadlineRoutes.resolve(new URL(location.href),articles);
  if(!window.validDeadlineTransition?.(saved)||route.kind!==saved.kind){clearPageTransition();return;}
  const active=activePageTransition={phase:'waiting',animations:[],timer:null};
  // Saved languages load on demand. Measure the final translated heading rather
  // than the English placeholder, but never hold navigation behind a slow fetch.
  if(window.journalLanguageReady){
    let waiting;
    await Promise.race([Promise.resolve(window.journalLanguageReady).catch(()=>{}),new Promise(resolve=>{waiting=setTimeout(resolve,750)})]);
    clearTimeout(waiting);
    if(activePageTransition!==active)return;
  }
  const destinationName=saved.kind==='region'?route.name:countryByCode(route.code)?.name;
  if((window.journalTranslate?.(destinationName)||destinationName)!==saved.name){clearPageTransition(active);return;}
  const target=saved.kind==='region'?document.getElementById('regionName'):document.querySelector('.country-page-head h1');
  if(!target){clearPageTransition(active);return;}
  active.phase='arrival';
  clearTimeout(window.__DEADLINE_TRANSITION_TIMER);
  active.timer=setTimeout(()=>clearPageTransition(active),1200);
  try{
    const layer=document.querySelector('[data-transition-boot]')||window.createDeadlineTitle(saved.name,saved.kind==='region'?saved.flags:[],saved.atlas).layer;
    const word=layer.querySelector('.page-transition-word'),backdrop=layer.querySelector('.page-transition-backdrop'),frame=layer.querySelector('.page-transition-flag-frame');
    const style=getComputedStyle(target),wordStyle=getComputedStyle(word);
    const heroFont=parseFloat(wordStyle.fontSize),scale=parseFloat(style.fontSize)/heroFont;
    const color=wordStyle.color;
    const destinations=[],walker=document.createTreeWalker(target,NodeFilter.SHOW_TEXT);
    let node;
    while((node=walker.nextNode())){
      let i=0;
      for(const letter of node.textContent){
        if(letter.trim()){
          const range=document.createRange();range.setStart(node,i);range.setEnd(node,i+letter.length);
          destinations.push(range.getBoundingClientRect());
        }
        i+=letter.length;
      }
    }
    const glyphs=[...word.querySelectorAll('.page-transition-glyph')].filter(glyph=>glyph.textContent.trim());
    if(glyphs.length!==destinations.length||!glyphs.length){clearPageTransition(active);return;}
    const starts=glyphs.map(glyph=>glyph.getBoundingClientRect());
    const fragment=document.createDocumentFragment();
    const clones=glyphs.map((glyph,i)=>{
      const clone=glyph.cloneNode(true),start=starts[i];
      Object.assign(clone.style,{position:'fixed',left:`${start.left}px`,top:`${start.top}px`,fontFamily:style.fontFamily,fontWeight:style.fontWeight,fontSize:`${heroFont}px`,lineHeight:'normal',color,transformOrigin:'0 0',whiteSpace:'pre',willChange:'transform'});
      fragment.appendChild(clone);return clone;
    });
    layer.appendChild(fragment);
    // Batch reads and writes: one layout pass instead of one per character.
    const offsets=clones.map(clone=>{
      const range=document.createRange();range.selectNodeContents(clone);
      const rect=range.getBoundingClientRect(),box=clone.getBoundingClientRect();
      return {x:rect.left-box.left,y:rect.top-box.top};
    });
    clones.forEach((clone,i)=>{
      clone.style.left=`${starts[i].left-offsets[i].x}px`;
      clone.style.top=`${starts[i].top-offsets[i].y}px`;
    });
    target.classList.add('page-transition-target');
    backdrop.style.opacity='1';word.style.visibility='hidden';
    const timing={duration:500,easing:'cubic-bezier(.4,0,.2,1)',fill:'forwards'};
    clones.forEach((clone,i)=>{
      const start=starts[i],end=destinations[i],offset=offsets[i];
      active.animations.push(clone.animate([{transform:'translate(0,0) scale(1)'},{transform:`translate(${end.left-start.left+offset.x*(1-scale)}px,${end.top-start.top+offset.y*(1-scale)}px) scale(${scale})`,color:style.color}],timing));
    });
    active.animations.push(backdrop.animate([{opacity:1},{opacity:0}],timing));
    const atlas=layer.querySelector('.page-transition-atlas');
    if(atlas)active.animations.push(atlas.animate([{opacity:1,transform:'translate(-50%,-50%) scale(1)'},{opacity:0,transform:'translate(-50%,-50%) scale(.82)'}],{...timing,duration:440}));
    if(frame)active.animations.push(frame.animate([{opacity:1},{opacity:0}],{...timing,duration:260}));
    Promise.all(active.animations.map(animation=>animation.finished)).then(()=>clearPageTransition(active),()=>clearPageTransition(active));
  }catch{clearPageTransition(active);}
}
let transitionIntent=null;
document.addEventListener('pointerover',event=>{
  const link=event.target.closest?.('a[href]');
  if(event.pointerType!=='mouse'||!link||(event.relatedTarget instanceof Node&&link.contains(event.relatedTarget)))return;
  clearTimeout(transitionIntent);
  // Brief intent delay avoids downloading country pages while crossing the map.
  transitionIntent=setTimeout(()=>preparePageTransition(link),120);
},{passive:true});
document.addEventListener('pointerout',event=>{
  const link=event.target.closest?.('a[href]');
  if(link&&!(event.relatedTarget instanceof Node&&link.contains(event.relatedTarget)))clearTimeout(transitionIntent);
},{passive:true});
for(const type of ['focusin','touchstart'])document.addEventListener(type,event=>{
  const link=event.target.closest?.('a[href]');
  if(link&&(type==='focusin'||!link.closest('svg')))preparePageTransition(link);
},{passive:true});
// Geometry changes invalidate the measured destination; reveal the real heading.
for(const type of ['resize','scroll','journal:languagechange'])window.addEventListener(type,()=>{if(activePageTransition?.phase==='arrival')clearPageTransition();},{passive:true});
transitionMotion.addEventListener('change',()=>{if(activePageTransition?.phase==='arrival')clearPageTransition();});

function initializeReadingProgress(){
  const bar=document.getElementById('readingProgressBar');
  const article=document.getElementById('articlePage');
  if(!bar||!article)return;
  if(bar.dataset.initialized)return;
  bar.dataset.initialized='true';
  let scheduled=false,geometryDirty=true,articleStart=0,distance=1,lastProgress=-1;
  const update=()=>{
    scheduled=false;
    // Scrolling only writes a composited transform. Re-measure after content,
    // viewport or header changes, not on every scroll frame.
    if(geometryDirty){
      articleStart=article.getBoundingClientRect().top+window.scrollY;
      distance=Math.max(1,article.offsetHeight-window.innerHeight);
      geometryDirty=false;
    }
    const progress=Math.max(0,Math.min(1,(window.scrollY-articleStart)/distance));
    if(progress===lastProgress)return;
    lastProgress=progress;bar.style.transform=`scaleX(${progress})`;
    const percentage=String(Math.round(progress*100));
    if(bar.parentElement.dataset.progress!==percentage)bar.parentElement.dataset.progress=percentage;
  };
  const requestUpdate=()=>{
    if(!scheduled){scheduled=true;requestAnimationFrame(update)}
  };
  const invalidate=()=>{geometryDirty=true;requestUpdate()};
  update();
  window.addEventListener('scroll',requestUpdate,{passive:true});
  for(const type of ['resize','load','pageshow','journal:languagechange'])window.addEventListener(type,invalidate,{passive:true});
  if('ResizeObserver' in window){
    const observer=new ResizeObserver(invalidate);
    for(const element of [article,document.querySelector('.brand'),document.querySelector('.utility'),document.querySelector('.nav-wrap')])if(element)observer.observe(element);
  }
}

let searchReturnFocus=null,searchScrollY=0,searchBodyStyle=null,searchBackground=[];
function fitSearchViewport(){
  const overlay=document.getElementById('searchOverlay'),viewport=window.visualViewport;
  if(!overlay?.classList.contains('open'))return;
  if(!matchMedia('(max-width:700px)').matches){overlay.style.removeProperty('--search-height');overlay.style.removeProperty('--search-top');return;}
  overlay.style.setProperty('--search-height',(viewport?.height||innerHeight)+'px');
  overlay.style.setProperty('--search-top',(viewport?.offsetTop||0)+'px');
}
function openSearch(){
  if(document.getElementById('searchOverlay')?.classList.contains('open'))return;
  searchReturnFocus=document.activeElement;
  if(matchMedia('(max-width:700px)').matches){
    searchScrollY=scrollY;searchBodyStyle=document.body.getAttribute('style');
    Object.assign(document.body.style,{position:'fixed',top:-searchScrollY+'px',width:'100%',overflow:'hidden'});
  }
  const overlay=document.getElementById('searchOverlay');
  overlay?.classList.add('open');
  document.documentElement.classList.add('search-is-open');
  searchBackground=[...document.body.children].filter(el=>!el.contains(overlay)&&!['SCRIPT','STYLE'].includes(el.tagName)).map(el=>[el,el.inert]);
  searchBackground.forEach(([el])=>el.inert=true);
  fitSearchViewport();
  window.visualViewport?.addEventListener('resize',fitSearchViewport);
  window.visualViewport?.addEventListener('scroll',fitSearchViewport);
  const i=document.getElementById('searchInput');
  if(i){i.value='';getSearchSuggestions(true);i.focus({preventScroll:true});renderSearch('');}
}
function closeSearch(){
  const overlay=document.getElementById('searchOverlay');
  if(!overlay?.classList.contains('open'))return;
  overlay.classList.remove('open');
  document.documentElement.classList.remove('search-is-open');
  searchBackground.forEach(([el,inert])=>el.inert=inert);searchBackground=[];
  window.visualViewport?.removeEventListener('resize',fitSearchViewport);
  window.visualViewport?.removeEventListener('scroll',fitSearchViewport);
  overlay.style.removeProperty('--search-height');overlay.style.removeProperty('--search-top');
  if(document.body.style.position==='fixed'){
    if(searchBodyStyle===null)document.body.removeAttribute('style');else document.body.setAttribute('style',searchBodyStyle);
    window.scrollTo({top:searchScrollY,behavior:'instant'});
  }
  if(searchReturnFocus?.isConnected)searchReturnFocus.focus({preventScroll:true});
}
window.addEventListener('pageshow',event=>{if(event.persisted)closeSearch()});
document.addEventListener('keydown',event=>{
  const overlay=document.getElementById('searchOverlay');
  if(event.key!=='Tab'||!overlay?.classList.contains('open'))return;
  const controls=[...overlay.querySelectorAll('a[href],button,input')].filter(el=>!el.disabled&&el.getClientRects().length);
  const first=controls[0],last=controls[controls.length-1];
  if(event.shiftKey&&(document.activeElement===first||!overlay.contains(document.activeElement))){event.preventDefault();last?.focus()}
  else if(!event.shiftKey&&(document.activeElement===last||!overlay.contains(document.activeElement))){event.preventDefault();first?.focus()}
});
let searchSuggestions=null;
function getSearchSuggestions(refresh=false){
  if(refresh||!searchSuggestions){
    const pool=articles.filter(a=>(!a.status||a.status==='published')&&!a.is_placeholder&&(!a.published_at||Date.parse(a.published_at)<=Date.now()));
    for(let i=pool.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]];}
    searchSuggestions=pool.slice(0,5);
  }
  return searchSuggestions;
}
window.getSearchSuggestions=getSearchSuggestions;
function renderSearch(q){
  const t=(q||'').trim().toLowerCase(),o=document.getElementById('searchResults');
  if(!o)return;
  o.innerHTML=(t?articles.filter(a=>[a.title,a.country,articleTopics(a).join(' '),a.author,a.region,a.dek].join(' ').toLowerCase().includes(t)):getSearchSuggestions())
    .map(a=>`<a class="search-result" href="${articleUrl(a)}">
      <div>${articleMeta(a)}</div><h3>${a.title}</h3></a>`).join('');
  if(!o.children.length){const empty=document.createElement('p');empty.className='search-empty';empty.setAttribute('role','status');empty.textContent=window.journalTranslate?.('No articles found. Try another search.')||'No articles found. Try another search.';o.append(empty);}
}
document.addEventListener('DOMContentLoaded',()=>{
  const i=document.getElementById('searchInput');
  if(i)i.addEventListener('input',e=>renderSearch(e.target.value));
  initializeReadingProgress();
  initializeMobileNavigation();
  requestAnimationFrame(showArrivalTransition);
});
document.addEventListener('click',event=>{
  const link=event.target.closest?.('a[href]');
  const transition=link&&transitionDestination(link);
  if(transition)startPageTransition(event,link,transition);
});
window.addEventListener('pageshow',event=>{if(event.persisted){takePageTransition();clearPageTransition();}});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeSearch()});

// Append ordered CMS sections inside the same reading/progress container.
// Older articles continue to use their existing body without migration.
function appendArticleSections(body, sections) {
  if (!body || !Array.isArray(sections)) return;
  const content = document.createDocumentFragment();
  for (const section of sections) {
    if (!section || typeof section !== 'object') continue;
    if (section.type === 'text' && typeof section.body === 'string') {
      const template = document.createElement('template');
      template.innerHTML = section.body;
      content.append(template.content);
    } else if (section.type === 'video') {
      const template = document.createElement('template');
      template.innerHTML = window.DeadlineMedia.video(section);
      content.append(template.content);
    } else if (section.type === 'image' && typeof section.image === 'string' && section.image.trim()) {
      // Support the CMS media folder and HTTPS sources, never executable URLs.
      let source;
      try { source = new URL(section.image, location.origin); } catch { continue; }
      if (source.origin !== location.origin && source.protocol !== 'https:') continue;
      if (!['http:', 'https:'].includes(source.protocol)) continue;
      const figure = document.createElement('figure');
      figure.className = 'article-inline-image';
      const img = document.createElement('img');
      img.src = source.href;
      img.alt = typeof section.alt === 'string' ? section.alt : '';
      img.loading = 'lazy';
      img.decoding = 'async';
      figure.append(img);
      if (section.caption || section.credit) {
        const caption = document.createElement('figcaption');
        for (const [key, tag] of [['caption', 'span'], ['credit', 'cite']]) {
          if (!section[key]) continue;
          const text = document.createElement(tag);
          text.textContent = section[key];
          caption.append(text);
        }
        figure.append(caption);
      }
      content.append(figure);
    }
  }
  body.append(content);
}

// Native disclosure keeps references accessible with pointer, Enter, and Space.
function appendArticleSources(article, sources) {
  if (!article || typeof sources !== 'string') return;
  const template = document.createElement('template');
  template.innerHTML = sources;
  // Rich-text editors can save an empty paragraph when the field is cleared.
  if (!template.content.textContent.replace(/[\s\u200b]/g, '')) return;
  const details = document.createElement('details');
  details.className = 'article-sources';
  const summary = document.createElement('summary');
  summary.innerHTML = 'SOURCES <span class="sources-symbol" aria-hidden="true"></span>';
  const references = document.createElement('div');
  references.className = 'article-sources-content';
  references.append(template.content);
  details.append(summary, references);
  article.append(details);
}


// Retain the same crawlable region links in a compact disclosure on phones.
function initializeMobileNavigation(){
  const wrap=document.querySelector('.nav-wrap'),nav=wrap?.querySelector('.nav');
  if(!nav||wrap.classList.contains('mobile-nav-enhanced'))return;
  nav.id='journalRegions';
  const bar=document.createElement('div');bar.className='mobile-nav-bar';
  bar.innerHTML='<a href="/">Latest</a><button type="button" aria-expanded="false" aria-controls="journalRegions"><span>Regions</span><span class="disclosure-triangle" aria-hidden="true"></span></button>';
  wrap.prepend(bar);wrap.classList.add('mobile-nav-enhanced');
  const button=bar.querySelector('button');
  const close=()=>{wrap.classList.remove('is-open');button.setAttribute('aria-expanded','false')};
  button.addEventListener('click',()=>{const open=wrap.classList.toggle('is-open');button.setAttribute('aria-expanded',String(open))});
  wrap.addEventListener('keydown',event=>{if(event.key==='Escape'){close();button.focus()}});
  nav.addEventListener('click',event=>{if(event.target.closest('a'))requestAnimationFrame(close)});
  document.addEventListener('click',event=>{if(!wrap.contains(event.target))close()});
  wrap.addEventListener('focusout',event=>{if(event.relatedTarget&&!wrap.contains(event.relatedTarget))close()});
  matchMedia('(max-width:700px)').addEventListener('change',close);
}

// Wheel and touch scrolling belong to the page; panning requires a deliberate drag.
function initializeMapZoom(){
  const shell=document.getElementById('worldMapShell'),svg=document.getElementById('worldMap');
  const controls=document.querySelector('.map-controls');
  if(!shell||!svg||!controls)return;
  controls.hidden=false;
  const mobile=matchMedia('(max-width:700px)');
  const touchControls=matchMedia('(hover: none), (pointer: coarse)');
  let zoom=1,panMode=false,drag=null,suppressClick=false,dragFrame=null;
  const tooltip=document.getElementById('mapTooltip');
  const hideTooltip=()=>{if(tooltip?.getAttribute('aria-hidden')!=='true')tooltip?.setAttribute('aria-hidden','true')};
  const panButton=document.createElement('button');
  panButton.type='button';panButton.dataset.mapPan='';panButton.textContent='Enable map dragging';
  panButton.setAttribute('aria-pressed','false');panButton.setAttribute('aria-controls','worldMapShell');
  controls.append(panButton);
  const updateNote=()=>{
    const note=document.querySelector('.map-key-note');
    if(note)note.textContent=panMode?'Drag to move the map. Choose Done to scroll the page.':zoom>1?(touchControls.matches?'Choose Enable map dragging to explore.':'Drag to explore.'):'Zoom in to explore, or select a country.';
  };
  const setPanMode=active=>{
    panMode=active&&zoom>1;shell.classList.toggle('is-pan-enabled',panMode);
    panButton.textContent=panMode?'Done':'Enable map dragging';panButton.setAttribute('aria-pressed',String(panMode));updateNote();
  };
  // Touch panning is native: the browser owns momentum, coalescing and scrolling.
  // Only mouse dragging needs JS, with at most one scroll write per frame.
  const paintDrag=()=>{
    dragFrame=null;if(!drag||drag.touch||!drag.moved)return;
    shell.scrollLeft=drag.left-drag.dx;shell.scrollTop=drag.top-drag.dy;
  };
  const endDrag=()=>{
    if(dragFrame!==null){cancelAnimationFrame(dragFrame);paintDrag();}
    const previous=drag;drag=null;
    if(previous&&shell.hasPointerCapture(previous.id))shell.releasePointerCapture(previous.id);
    shell.classList.remove('is-dragging');
  };
  panButton.addEventListener('click',()=>{endDrag();setPanMode(!panMode)});
  shell.addEventListener('pointerdown',event=>{
    suppressClick=false;
    if(!event.isPrimary||zoom===1||event.button!==0||(event.pointerType!=='mouse'&&!panMode))return;
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,left:shell.scrollLeft,top:shell.scrollTop,dx:0,dy:0,moved:false,touch:event.pointerType!=='mouse'};
  },{passive:true});
  shell.addEventListener('pointermove',event=>{
    if(!drag||event.pointerId!==drag.id)return;
    drag.dx=event.clientX-drag.x;drag.dy=event.clientY-drag.y;
    if(!drag.moved&&Math.hypot(drag.dx,drag.dy)<6)return;
    suppressClick=true;
    if(drag.touch)return;
    if(!drag.moved){
      drag.moved=true;shell.setPointerCapture(event.pointerId);
      shell.classList.add('is-dragging');hideTooltip();
    }
    if(dragFrame===null)dragFrame=requestAnimationFrame(paintDrag);
  },{passive:true});
  for(const type of ['pointerup','pointercancel','lostpointercapture'])shell.addEventListener(type,event=>{
    if(event.pointerId!==drag?.id)return;
    if(event.type==='pointercancel')suppressClick=true;
    endDrag();
  },{passive:true});
  shell.addEventListener('dragstart',event=>event.preventDefault());
  shell.addEventListener('click',event=>{
    if(suppressClick&&event.detail!==0){suppressClick=false;event.preventDefault();event.stopImmediatePropagation()}
  },true);
  shell.addEventListener('keydown',event=>{
    if(event.key==='Escape'){endDrag();setPanMode(false);(panButton.hidden?shell:panButton).focus();return;}
    if(event.target!==shell||zoom===1)return;
    const steps={ArrowLeft:[-60,0],ArrowRight:[60,0],ArrowUp:[0,-60],ArrowDown:[0,60]};
    const step=steps[event.key];if(!step)return;
    event.preventDefault();shell.scrollLeft+=step[0];shell.scrollTop+=step[1];
  });
  document.addEventListener('pointerdown',event=>{
    if(!shell.contains(event.target)&&!controls.contains(event.target)){endDrag();setPanMode(false)}
  });
  window.addEventListener('blur',()=>{endDrag();setPanMode(false)});
  const setZoom=next=>{
    endDrag();
    const x=(shell.scrollLeft+shell.clientWidth/2)/(shell.clientWidth*zoom);
    const y=(shell.scrollTop+shell.clientHeight/2)/(shell.clientHeight*zoom);
    zoom=Math.max(1,Math.min(4,next));
    svg.style.width=zoom===1?'':`${zoom*100}%`;
    shell.classList.toggle('is-zoomed',zoom>1);
    shell.scrollLeft=x*shell.clientWidth*zoom-shell.clientWidth/2;
    shell.scrollTop=y*shell.clientHeight*zoom-shell.clientHeight/2;
    controls.querySelector('[data-map-zoom="out"]').disabled=zoom===1;
    controls.querySelector('[data-map-zoom="reset"]').hidden=zoom===1;
    controls.querySelector('[data-map-zoom="in"]').disabled=zoom===4;
    setPanMode(false);panButton.hidden=zoom===1||!touchControls.matches;
    shell.tabIndex=zoom>1?0:-1;
    hideTooltip();
  };
  controls.addEventListener('click',event=>{const button=event.target.closest('[data-map-zoom]');if(!button)return;setZoom(button.dataset.mapZoom==='reset'?1:zoom+(button.dataset.mapZoom==='in'?1:-1))});
  shell.addEventListener('scroll',hideTooltip,{passive:true});
  mobile.addEventListener('change',()=>setZoom(1));
  touchControls.addEventListener('change',()=>{endDrag();setPanMode(false);panButton.hidden=zoom===1||!touchControls.matches;});
  setZoom(1);
}


// One delegated tooltip and one animation-frame update replace hundreds of
// per-country handlers. Text changes only when the hovered country changes.
function initializeMapTooltips(svg,tooltip,shell){
 let active=null,point=null,frame=null;
 const hide=()=>{active=null;point=null;if(frame!==null)cancelAnimationFrame(frame);frame=null;if(tooltip.getAttribute('aria-hidden')!=='true')tooltip.setAttribute('aria-hidden','true');};
 const update=()=>{
  frame=null;if(!active||!point||shell.classList.contains('is-dragging'))return;
  const bounds=shell.getBoundingClientRect();
  const label=window.journalTranslate?.(active.dataset.tooltip)||active.dataset.tooltip;
  if(tooltip.textContent!==label)tooltip.textContent=label;
  tooltip.style.left=`${shell.scrollLeft+Math.max(8,Math.min(bounds.width-tooltip.offsetWidth-8,point.x-bounds.left+12))}px`;
  tooltip.style.top=`${shell.scrollTop+Math.max(8,point.y-bounds.top-38)}px`;
  tooltip.setAttribute('aria-hidden','false');
 };
 const show=(link,x,y)=>{active=link;point={x,y};if(frame===null)frame=requestAnimationFrame(update);};
 svg.addEventListener('pointermove',event=>{
  if(event.pointerType!=='mouse'||shell.classList.contains('is-dragging')){hide();return;}
  const link=event.target.closest('.map-country-link');if(link)show(link,event.clientX,event.clientY);else hide();
 });
 svg.addEventListener('pointerleave',hide);
 svg.addEventListener('focusin',event=>{
  const link=event.target.closest('.map-country-link');if(!link)return;
  const bounds=link.getBoundingClientRect();show(link,bounds.left+bounds.width/2,bounds.top);
 });
 svg.addEventListener('focusout',hide);shell.addEventListener('scroll',hide,{passive:true});
}
