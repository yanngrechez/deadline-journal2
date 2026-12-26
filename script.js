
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
}
// SVG links expose an animated href object on the map. Read the actual URL.
function localDestination(link){
  const href=link.getAttribute('href'),target=link.getAttribute('target');
  if(!href||href.startsWith('#')||link.hasAttribute('download')||(target&&target!=='_self'))return null;
  let url;
  try{url=new URL(href,location.href)}catch{return null}
  if(url.origin!==location.origin||url.pathname===location.pathname&&url.search===location.search)return null;
  return url;
}
function transitionDestination(url){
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
  if(navigator.connection?.saveData||navigator.connection?.effectiveType?.includes('2g'))return;
  const url=localDestination(link);
  if(!url)return;
  const route=DeadlineRoutes.resolve(url,articles);
  if(!['region','country','article','edition'].includes(route.kind))return;
  const href=url.origin+url.pathname+url.search;
  // Warm only an intended destination, not every country on the map.
  if(!transitionPrefetches.has(href)&&transitionPrefetches.size<12){
    transitionPrefetches.add(href);
    const hint=document.createElement('link');hint.rel='prefetch';hint.as='document';hint.href=href;
    document.head.appendChild(hint);
  }
  if(!transitionMotion.matches&&route.kind==='region'&&route.name!=='Beyond Borders')window.prepareDeadlineFlags?.();
}
const motionCurve='cubic-bezier(.22,.72,.24,1)';
const centeredTitle='translate(-50%,-50%)';
function clearPageTransition(expected){
  if(expected&&activePageTransition!==expected)return;
  const active=activePageTransition;activePageTransition=null;
  if(active){clearTimeout(active.timer);active.animations.forEach(animation=>animation.cancel());}
  clearTimeout(window.__DEADLINE_TRANSITION_TIMER);
  delete window.__DEADLINE_TRANSITION_BOOT;
  document.body.classList.remove('page-transition-outgoing');
  document.querySelectorAll('.page-transition-layer').forEach(layer=>layer.remove());
}
function startPageTransition(event,link,transition){
  if(transitionMotion.matches||!Element.prototype.animate)return;
  if(activePageTransition?.phase==='outgoing'){event.preventDefault();return;}
  if(activePageTransition||window.__DEADLINE_TRANSITION_BOOT)clearPageTransition();
  preparePageTransition(link);
  const source=link.closest('svg')&&event.clientX
    ? {left:event.clientX,top:event.clientY,width:1,height:1}
    : (link.querySelector('strong')||link).getBoundingClientRect();
  let title;
  try{title=window.createDeadlineTitle(transition.name,transition.flags,transition.atlas)}catch{clearPageTransition();return;}
  event.preventDefault();
  const {backdrop,word,flagFrame}=title;
  const scale=Math.min(.52,Math.max(.24,source.width/word.offsetWidth));
  const x=source.left+source.width/2-innerWidth/2,y=source.top+source.height/2-innerHeight/2;
  const active=activePageTransition={phase:'outgoing',animations:[],timer:null};
  document.body.classList.add('page-transition-outgoing');
  const navigate=active.navigate=()=>{
    if(activePageTransition!==active||active.navigated)return;
    active.navigated=true;
    clearTimeout(active.timer);
    if(!transitionMotion.matches)savePageTransition(transition);
    active.timer=setTimeout(()=>clearPageTransition(active),4000);
    try{location.assign(transition.url.href)}catch{clearPageTransition(active)}
  };
  const timing={duration:transition.atlas?430:320,easing:motionCurve,fill:'both'};
  try{
    active.animations.push(backdrop.animate([{opacity:0},{opacity:1}],{...timing,duration:185}));
    const expand=word.animate([
      {transform:centeredTitle+' translate('+x+'px,'+y+'px) scale('+scale+')',opacity:0},
      {opacity:1,offset:.36},
      {transform:centeredTitle+' translate(0,0) scale(1)',opacity:1}
    ],timing);
    active.animations.push(expand);
    const atlas=title.layer?.querySelector('.page-transition-atlas');
    if(atlas)active.animations.push(atlas.animate([{opacity:0},{opacity:1}],{...timing,duration:180}));
    // One composited frame for the whole region, independent of flag count.
    if(flagFrame)active.animations.push(flagFrame.animate([
      {opacity:0,transform:centeredTitle+' scale(.95)'},
      {opacity:1,transform:centeredTitle+' scale(1)'}
    ],{...timing,duration:265,delay:45}));
    expand.finished.then(navigate,navigate);
    active.timer=setTimeout(navigate,timing.duration+150);
  }catch{navigate();}
}
function textBounds(element){
  const range=document.createRange();
  range.selectNodeContents(element);
  return range.getBoundingClientRect();
}
async function showArrivalTransition(){
  const saved=window.__DEADLINE_TRANSITION_BOOT;
  if(!saved||activePageTransition)return;
  delete window.__DEADLINE_TRANSITION_BOOT;
  const route=DeadlineRoutes.resolve(new URL(location.href),articles);
  if(transitionMotion.matches||!Element.prototype.animate||!window.validDeadlineTransition?.(saved)||route.kind!==saved.kind){
    clearPageTransition();return;
  }
  const active=activePageTransition={phase:'waiting',animations:[],timer:null};
  // Give a saved locale a moment to settle without waiting for a slow network.
  let waiting;
  await Promise.race([Promise.resolve(window.journalLanguageReady).catch(()=>{}),new Promise(resolve=>{waiting=setTimeout(resolve,240)})]);
  clearTimeout(waiting);
  if(activePageTransition!==active)return;
  const layer=document.querySelector('[data-transition-boot]');
  if(!layer){clearPageTransition(active);return;}
  active.phase='arrival';
  clearTimeout(window.__DEADLINE_TRANSITION_TIMER);
  active.timer=setTimeout(()=>clearPageTransition(active),650);
  try{
    const target=saved.kind==='region'?document.getElementById('regionName'):document.querySelector('.country-page-head h1');
    const word=layer.querySelector('.page-transition-word');
    const backdrop=layer.querySelector('.page-transition-backdrop');
    const decoration=layer.querySelector('.page-transition-flag-frame,.page-transition-atlas');
    const timing={duration:350,easing:'cubic-bezier(.34,0,.18,1)',fill:'both'};
    const start=textBounds(word),end=target&&textBounds(target);
    // Move only the fixed, clipped title. Transforming the page's full-width
    // heading can widen the document during arrival and shift the scrollbar.
    const singleLine=(box,el)=>box.height<parseFloat(getComputedStyle(el).fontSize)*1.6;
    if(start.width&&end?.width&&end.bottom>0&&end.top<innerHeight&&target.textContent.trim()===saved.name&&
       singleLine(start,word)&&singleLine(end,target)){
      const dx=end.left+end.width/2-start.left-start.width/2;
      const dy=end.top+end.height/2-start.top-start.height/2;
      const scale=end.width/start.width;
      // These offsets follow eased progress. Fade only in the final 1% of
      // travel so the real heading stays still and never stretches the page.
      const landing=.99;
      active.animations.push(word.animate([
        {transform:centeredTitle+' translate(0,0) scale(1)',opacity:1},
        {opacity:1,offset:landing},
        {transform:centeredTitle+' translate('+dx+'px,'+dy+'px) scale('+scale+')',opacity:0}
      ],timing));
      active.animations.push(target.animate([{opacity:0},{opacity:0,offset:landing},{opacity:1}],timing));
    }else{
      active.animations.push(word.animate([{opacity:1},{opacity:0,transform:centeredTitle+' translateY(-10px)'}],{...timing,duration:190}));
    }
    // Keep photography quiet behind the moving title until it clears the grid.
    active.animations.push(backdrop.animate([
      {opacity:1},{opacity:.94,offset:.32},{opacity:0}
    ],{...timing,easing:'ease-in-out',duration:320}));
    if(decoration)active.animations.push(decoration.animate([{opacity:1},{opacity:0}],{...timing,duration:180}));
    const done=()=>clearPageTransition(active);
    Promise.all(active.animations.map(animation=>animation.finished)).then(done,done);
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
document.addEventListener('focusin',event=>{
  const link=event.target.closest?.('a[href]');
  if(link&&link.matches(':focus-visible'))preparePageTransition(link);
});
// Geometry changes invalidate the measured destination; reveal the real heading.
for(const type of ['resize','scroll','journal:languagechange'])window.addEventListener(type,()=>{if(activePageTransition?.phase==='arrival')clearPageTransition();},{passive:true});
transitionMotion.addEventListener('change',()=>{
  if(!transitionMotion.matches)return;
  activePageTransition?.navigate?.();
  clearPageTransition();
});
window.addEventListener('pagehide',()=>{
  clearTimeout(transitionIntent);
  clearPageTransition();
});

// Ordinary navigations stay native. A fine rule only appears for slower loads.
window.navigation?.addEventListener('navigate',event=>{
  if(event.hashChange||event.downloadRequest!=null||event.navigationType!=='push')return;
  const url=new URL(event.destination.url);
  if(url.origin!==location.origin||url.pathname===location.pathname)return;
  const root=document.documentElement;
  const timer=setTimeout(reset,4500);
  function reset(){
    clearTimeout(timer);
    root.classList.remove('journal-loading');
    window.removeEventListener('pagehide',reset);
    event.signal.removeEventListener('abort',reset);
  }
  root.classList.add('journal-loading');
  event.signal.addEventListener('abort',reset,{once:true});
  window.addEventListener('pagehide',reset,{once:true});
});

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
  initializeJournalMenu();
  if(window.__DEADLINE_TRANSITION_BOOT)requestAnimationFrame(showArrivalTransition);
});
document.addEventListener('click',event=>{
  const link=event.target.closest?.('a[href]');
  if(!link||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  const url=localDestination(link);
  const transition=url&&transitionDestination(url);
  if(transition)startPageTransition(event,link,transition);
});
window.addEventListener('pageshow',event=>{if(event.persisted)clearPageTransition();});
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


// Move the existing controls so search, locale selection and subscriptions each
// retain one set of event handlers, including across orientation changes.
function initializeJournalMenu(){
  const menu=document.getElementById('journalMenu');
  const trigger=document.querySelector('.menu-trigger');
  const links=document.querySelector('.utility-links');
  if(!menu?.showModal||!trigger||!links)return;
  const home=links.parentElement;
  const phone=matchMedia('(max-width:700px)');
  const bell=links.querySelector('.newsletter-bell');
  if(bell){
    const label=document.createElement('span');
    label.className='menu-email-label';
    label.textContent='Email updates';
    bell.append(label);
  }
  function dismiss(){
    if(menu.open){
      menu.close();
      if(phone.matches)trigger.focus({preventScroll:true});
    }
    trigger.setAttribute('aria-expanded','false');
    const panel=menu.querySelector('.language-panel');
    if(panel){
      panel.hidden=true;
      menu.querySelector('.language-toggle').setAttribute('aria-expanded','false');
    }
    menu.scrollTop=0;
  }
  function placeLinks(){
    dismiss();
    const parent=phone.matches?menu:home;
    if(links.parentElement!==parent)parent.append(links);
    trigger.hidden=!phone.matches;
  }
  trigger.addEventListener('click',()=>{
    menu.showModal();
    trigger.setAttribute('aria-expanded','true');
  });
  menu.querySelector('.menu-close').addEventListener('click',dismiss);
  menu.addEventListener('cancel',event=>{event.preventDefault();dismiss()});
  menu.addEventListener('click',event=>{
    // Return focus to the trigger before another dialog stores its opener.
    if(event.target.closest('a,.newsletter-bell'))dismiss();
    if(event.target===menu&&event.clientX>=menu.getBoundingClientRect().right)dismiss();
  },true);
  window.addEventListener('pagehide',dismiss);
  phone.addEventListener('change',placeLinks);
  placeLinks();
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
  nav.addEventListener('click',event=>{
    if(event.target.closest('a'))requestAnimationFrame(()=>{if(!event.defaultPrevented)close()});
  });
  window.addEventListener('pagehide',close);
  document.addEventListener('click',event=>{if(!wrap.contains(event.target))close()});
  wrap.addEventListener('focusout',event=>{if(event.relatedTarget&&!wrap.contains(event.relatedTarget))close()});
  matchMedia('(max-width:700px)').addEventListener('change',close);
}

// Deferred scripts already have the complete header, before the locale and
// analytics enhancements run. DOMContentLoaded remains the parser-time fallback.
if(document.readyState!=='loading')initializeMobileNavigation();

// A zoomed map gets native touch panning. A mouse can drag without trapping wheel scrolling.
function initializeMapZoom(){
  const shell=document.getElementById('worldMapShell'),svg=document.getElementById('worldMap');
  const controls=document.querySelector('.map-controls');
  if(!shell||!svg||!controls)return;
  controls.hidden=false;
  const mobile=matchMedia('(max-width:700px)');
  const touch=matchMedia('(hover: none), (any-pointer: coarse)');
  let zoom=1,drag=null,suppressClick=false,dragFrame=null;
  const updatePanning=()=>shell.classList.toggle('is-pan-enabled',zoom>1&&touch.matches);
  touch.addEventListener('change',updatePanning);
  const tooltip=document.getElementById('mapTooltip');
  const reduceZoom=matchMedia('(prefers-reduced-motion: reduce)');
  let zoomAnimation;
  const stopZoom=()=>{zoomAnimation?.cancel();zoomAnimation=null;};
  reduceZoom.addEventListener('change',stopZoom);
  const hideTooltip=()=>{if(tooltip?.getAttribute('aria-hidden')!=='true')tooltip?.setAttribute('aria-hidden','true')};
  const note=document.querySelector('.map-key-note');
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
  shell.addEventListener('pointerdown',event=>{
    suppressClick=false;
    stopZoom();
    if(!event.isPrimary||zoom===1||event.button!==0)return;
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
    if(event.key==='Escape'&&zoom>1){setZoom(1);controls.querySelector('[data-map-zoom="in"]').focus();return;}
    if(event.target!==shell||zoom===1)return;
    const steps={ArrowLeft:[-60,0],ArrowRight:[60,0],ArrowUp:[0,-60],ArrowDown:[0,60]};
    const step=steps[event.key];if(!step)return;
    event.preventDefault();shell.scrollLeft+=step[0];shell.scrollTop+=step[1];
  });
  window.addEventListener('blur',endDrag);
  const setZoom=next=>{
    endDrag();
    const animate=next!==zoom&&!reduceZoom.matches&&typeof svg.animate==='function';
    // Sample an in-flight zoom before cancelling so rapid clicks stay continuous.
    const before=animate&&svg.getBoundingClientRect();
    stopZoom();
    const x=(shell.scrollLeft+shell.clientWidth/2)/(shell.clientWidth*zoom);
    const y=(shell.scrollTop+shell.clientHeight/2)/(shell.clientHeight*zoom);
    zoom=Math.max(1,Math.min(4,next));
    svg.style.width=zoom===1?'':`${zoom*100}%`;
    shell.classList.toggle('is-zoomed',zoom>1);
    updatePanning();
    shell.scrollLeft=x*shell.clientWidth*zoom-shell.clientWidth/2;
    shell.scrollTop=y*shell.clientHeight*zoom-shell.clientHeight/2;
    controls.querySelector('[data-map-zoom="out"]').disabled=zoom===1;
    controls.querySelector('[data-map-zoom="reset"]').disabled=zoom===1;
    controls.querySelector('[data-map-zoom="in"]').disabled=zoom===4;
    if(note)note.textContent=zoom>1?'Drag to explore.':'Zoom in to explore, or select a country.';
    shell.tabIndex=zoom>1?0:-1;
    hideTooltip();
    if(before?.width){
      // Change layout once. Only the transform interpolates between the two views.
      const after=svg.getBoundingClientRect();
      if(after.width){
        const transform='translate('+(before.left-after.left)+'px,'+(before.top-after.top)+'px) scale('+before.width/after.width+')';
        zoomAnimation=svg.animate([{transform},{transform:'none'}],{duration:225,easing:motionCurve});
      }
    }
  };
  controls.addEventListener('click',event=>{const button=event.target.closest('[data-map-zoom]');if(!button)return;setZoom(button.dataset.mapZoom==='reset'?1:zoom+(button.dataset.mapZoom==='in'?1:-1))});
  shell.addEventListener('scroll',hideTooltip,{passive:true});
  mobile.addEventListener('change',()=>setZoom(1));
  setZoom(1);
}


// One delegated tooltip and one animation-frame update replace hundreds of
// per-country handlers. Text changes only when the hovered country changes.
function initializeMapTooltips(svg,tooltip,shell){
 let active=null,point=null,frame=null,measured=null,width=0,height=0;
 const hide=()=>{active=null;point=null;if(frame!==null)cancelAnimationFrame(frame);frame=null;if(tooltip.getAttribute('aria-hidden')!=='true')tooltip.setAttribute('aria-hidden','true');};
 const update=()=>{
  frame=null;if(!active||!point||shell.classList.contains('is-dragging'))return;
  const bounds=shell.getBoundingClientRect();
  if(measured!==active||tooltip.getAttribute('aria-hidden')==='true'){
   measured=active;
   const label=window.journalTranslate?.(active.dataset.tooltip)||active.dataset.tooltip;
   if(tooltip.textContent!==label)tooltip.textContent=label;
   tooltip.setAttribute('aria-hidden','false');
   width=tooltip.offsetWidth;height=tooltip.offsetHeight;
  }
  const left=Math.max(8,Math.min(bounds.width-width-8,point.x-bounds.left+12));
  const y=point.y-bounds.top;
  const top=y<height+20?y+14:y-height-12;
  tooltip.style.transform='translate('+(shell.scrollLeft+left)+'px,'+(shell.scrollTop+top)+'px)';
 };
 const show=(link,x,y)=>{active=link;point={x,y};if(frame===null)frame=requestAnimationFrame(update);};
 svg.addEventListener('pointermove',event=>{
  if(event.pointerType!=='mouse'||shell.classList.contains('is-dragging')){hide();return;}
  const link=event.target.closest('.map-country-link');if(link)show(link,event.clientX,event.clientY);else hide();
 });
 svg.addEventListener('pointerleave',hide);
 window.addEventListener('journal:languagechange',hide);
 window.addEventListener('resize',hide,{passive:true});
 svg.addEventListener('focusin',event=>{
  const link=event.target.closest('.map-country-link');if(!link)return;
  const bounds=link.getBoundingClientRect();show(link,bounds.left+bounds.width/2,bounds.top);
 });
 svg.addEventListener('focusout',hide);shell.addEventListener('scroll',hide,{passive:true});
}
