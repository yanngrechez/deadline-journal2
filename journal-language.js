(()=>{
'use strict';
// Saved editorial and DeepL translations. No API requests or credentials in the browser.
const languages=['en','es','fr','de','nl','hu','pt-BR','cs','ko','uk','sr','bg','tr','zh-CN','fa','fa-AF','ar'];
const availableLanguages=languages;
const key='deadline-language';let language='en',preferredLanguage='en';try{const saved=localStorage.getItem(key);if(availableLanguages.includes(saved))preferredLanguage=saved}catch{}
let resources=null;try{const manifest=document.getElementById('journal-language-resources');if(manifest)resources=JSON.parse(manifest.textContent)}catch{}
const decode=document.createElement('textarea');
const plain=html=>{
 const text=String(html).replace(/<[^>]*>/g,'');
 if(!text.includes('&'))return text;
 decode.innerHTML=text;return decode.value;
};
const norm=s=>plain(s).replace(/\s+/g,' ').trim();
const catalog=new Map((window.JOURNAL_LANGUAGE_CATALOG||[]).map(row=>[norm(row[0]).toLowerCase(),row]));
const countryNames=new Map((window.DEADLINE_COUNTRIES||[]).map(c=>[c.name.toLowerCase(),c.code]));
const originals=new WeakMap(),attributes=new WeakMap(),blocks=new WeakMap();
const renderedText=new WeakMap(),renderedBlocks=new WeakMap(),renderedAttributes=new WeakMap();
const formatters=new Map();
function formatter(kind,locale=language){
 const id=kind+':'+locale;if(formatters.has(id))return formatters.get(id);
 const tag=locale==='nl'?'nl-NL':locale;
 const value=kind==='country'?new Intl.DisplayNames([tag],{type:'region'}):kind==='plural'?new Intl.PluralRules(tag):kind==='sort'?new Intl.Collator(tag):new Intl.DateTimeFormat(tag,{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
 formatters.set(id,value);return value;
}
const localeLoads=new Map();
let resourceRefresh;
async function refreshLanguageResources(signal){
 // Deployments replace hashed files. An already-open page may still hold their
 // old URLs; recover from fresh HTML without executing it or mixing article versions.
 if(!resourceRefresh)resourceRefresh=(async()=>{
  const response=await fetch(location.href.split('#')[0],{cache:'no-store',credentials:'same-origin',signal});
  if(!response.ok)throw new Error('Translation resources could not refresh');
  const page=new DOMParser().parseFromString(await response.text(),'text/html');
  const manifest=page.getElementById('journal-language-resources');
  const latest=manifest&&JSON.parse(manifest.textContent);
  if(!latest?.shared||!latest?.article||!Array.isArray(latest.coverage))throw new Error('Invalid translation resources');
  if(document.getElementById('articlePage')&&(!resources.sourceHash||resources.sourceHash!==latest.sourceHash)){const error=new Error('Article updated; reload this page');error.reloadRequired=true;throw error}
  resources=latest;
 })();
 try{await resourceRefresh}finally{resourceRefresh=null}
}
async function loadLocale(locale){
 if(locale==='en'||!resources)return;
 if(localeLoads.has(locale))return localeLoads.get(locale);
 const task=(async()=>{
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
  async function readGroups(){
   const paths=[resources.shared?.[locale],resources.article?.[locale]].filter(Boolean);
   if(!paths.length)throw new Error('Translation is unavailable');
   return Promise.all(paths.map(async path=>{
    const url=new URL(path,location.href);if(url.origin!==location.origin)throw new Error('Invalid translation resource');
    const response=await fetch(url.href,{signal:controller.signal,credentials:'same-origin'});
    if(!response.ok){const error=new Error('Translation could not load');error.resourceMissing=response.status===404;throw error}
    const rows=await response.json(),index=languages.indexOf(locale);
    if(!Array.isArray(rows)||rows.some(row=>!Array.isArray(row)||typeof row[0]!=='string'||typeof row[index]!=='string'))throw new Error('Invalid translation data');
    return rows;
   }));
  }
  try{
   let groups;
   try{groups=await readGroups()}catch(error){
    if(!error.resourceMissing)throw error;
    await refreshLanguageResources(controller.signal);
    groups=await readGroups();
   }
   for(const rows of groups)for(const row of rows){
    const id=norm(row[0]).toLowerCase(),merged=[...(catalog.get(id)||[])];
    row.forEach((value,index)=>{if(typeof value==='string'&&value)merged[index]=value});catalog.set(id,merged);
   }
  }finally{clearTimeout(timeout)}
 })();
 localeLoads.set(locale,task);
 try{await task}catch(error){localeLoads.delete(locale);throw error}
}

const labels={
 'zh-CN':{Languages:'语言',About:'关于我们',Write:'投稿',Search:'搜索',By:'作者',Desk:'国家报道',article:'篇文章',articles:'篇文章',from:'',flag:'国旗',view:'查看文章',country:'个国家',countries:'个国家'},
 fa:{Languages:'زبان‌ها',About:'درباره ما',Write:'برای ما بنویسید',Search:'جستجو',By:'نویسنده',Desk:'گزارش‌های کشور',article:'مقاله',articles:'مقاله',from:'از',flag:'پرچم',view:'مشاهده مقاله‌ها',country:'کشور',countries:'کشور'},
 'fa-AF':{Languages:'زبان‌ها',About:'درباره ما',Write:'برای ما بنویسید',Search:'جستجو',By:'نویسنده',Desk:'گزارش‌های کشور',article:'مقاله',articles:'مقاله',from:'از',flag:'بیرق',view:'دیدن مقاله‌ها',country:'کشور',countries:'کشور'},
 ar:{Languages:'اللغات',About:'من نحن',Write:'اكتب لنا',Search:'بحث',By:'الكاتب',Desk:'ملف البلد',article:'مقال',articles:'مقالات',from:'من',flag:'علم',view:'عرض المقالات',country:'بلد',countries:'بلدان'},
sr:{"Languages":"Језици","About":"О нама","Write":"Пишите за нас","Search":"Претрага","By":"Аутор:","Desk":"РУБРИКА ЗЕМЉЕ","article":"чланак","articles":"чланака","from":"из","flag":"Застава","view":"Погледајте текстове","country":"земља","countries":"земаља"},
bg:{"Languages":"Езици","About":"За нас","Write":"Пишете за нас","Search":"Търсене","By":"Автор:","Desk":"РУБРИКА ЗА ДЪРЖАВАТА","article":"статия","articles":"статии","from":"от","flag":"Знаме","view":"Вижте материалите","country":"държава","countries":"държави"},
tr:{"Languages":"Diller","About":"Hakkımızda","Write":"Bizim için yazın","Search":"Ara","By":"Yazar:","Desk":"ÜLKE DOSYASI","article":"makale","articles":"makale","from":"","flag":"Bayrak","view":"Yazıları görüntüle","country":"ülke","countries":"ülke"},
 en:{Languages:'Languages',About:'About',Write:'Write for Us',Search:'Search',By:'By',Desk:'COUNTRY DESK',article:'article',articles:'articles',from:'from',flag:'flag',view:'View stories',country:'country',countries:'countries'},
 es:{Languages:'Idiomas',About:'Acerca de',Write:'Colabora',Search:'Buscar',By:'Por',Desk:'SECCIÓN DEL PAÍS',article:'artículo',articles:'artículos',from:'de',flag:'Bandera',view:'Ver artículos',country:'país',countries:'países'},
 fr:{Languages:'Langues',About:'À propos',Write:'Contribuer',Search:'Rechercher',By:'Par',Desk:'RUBRIQUE PAYS',article:'article',articles:'articles',from:'de',flag:'Drapeau',view:'Voir les articles',country:'pays',countries:'pays'},
 de:{Languages:'Sprachen',About:'Über uns',Write:'Mitmachen',Search:'Suche',By:'Von',Desk:'LÄNDERRUBRIK',article:'Artikel',articles:'Artikel',from:'aus',flag:'Flagge',view:'Artikel ansehen',country:'Land',countries:'Ländern'},
 nl:{Languages:'Talen',About:'Over ons',Write:'Schrijf mee',Search:'Zoeken',By:'Door',Desk:'LANDENRUBRIEK',article:'artikel',articles:'artikelen',from:'uit',flag:'Vlag',view:'Artikelen bekijken',country:'land',countries:'landen'},
 hu:{Languages:'Nyelvek',About:'Rólunk',Write:'Írj nekünk',Search:'Keresés',By:'Szerző:',Desk:'ORSZÁGROVAT',article:'cikk',articles:'cikk',from:'',flag:'Zászló',view:'Cikkek megtekintése',country:'országból',countries:'országból'},
 'pt-BR':{Languages:'Idiomas',About:'Sobre',Write:'Escreva para nós',Search:'Buscar',By:'Por',Desk:'SEÇÃO DO PAÍS',article:'artigo',articles:'artigos',from:'de',flag:'Bandeira',view:'Ver artigos',country:'país',countries:'países'},
 cs:{Languages:'Jazyky',About:'O nás',Write:'Pište pro nás',Search:'Hledat',By:'Autor:',Desk:'RUBRIKA ZEMĚ',article:'článek',articles:'článků',from:'z',flag:'Vlajka',view:'Zobrazit články',country:'země',countries:'zemí'},
 ko:{Languages:'언어',About:'소개',Write:'기고하기',Search:'검색',By:'글쓴이:',Desk:'국가별 기사',article:'편',articles:'편',from:'',flag:'국기',view:'기사 보기',country:'개국',countries:'개국'},
 uk:{Languages:'Мови',About:'Про нас',Write:'Пишіть для нас',Search:'Пошук',By:'Автор:',Desk:'РОЗДІЛ КРАЇНИ',article:'стаття',articles:'статей',from:'з',flag:'Прапор',view:'Переглянути статті',country:'країни',countries:'країн'}
};
const notices={
 'zh-CN':'译文由人工智能生成，可能存在错误或不准确之处。',
 fa:'ترجمه‌ها به‌صورت خودکار تولید می‌شوند و ممکن است حاوی خطا یا مطالب نادقیق باشند.',
 'fa-AF':'ترجمه‌ها به‌صورت خودکار تولید می‌شوند و ممکن است دارای اشتباه یا نادرستی باشند.',
 ar:'تُنشأ الترجمات آليًا وقد تتضمن أخطاء أو معلومات غير دقيقة.',
 sr:'Преводи се генеришу аутоматски и могу садржати грешке или нетачности.',
 bg:'Преводите се генерират автоматично и може да съдържат грешки или неточности.',
 tr:'Çeviriler otomatik olarak oluşturulur ve hata veya yanlışlık içerebilir.',
 en:'Translations are generated automatically and may contain errors or inaccuracies.',
 es:'Las traducciones se generan automáticamente y pueden contener errores o imprecisiones.',
 fr:'Les traductions sont générées automatiquement et peuvent contenir des erreurs ou des inexactitudes.',
 de:'Die Übersetzungen werden automatisch erstellt und können Fehler oder Ungenauigkeiten enthalten.',
 nl:'De vertalingen worden automatisch gegenereerd en kunnen fouten of onnauwkeurigheden bevatten.',
 hu:'A fordítások automatikusan készülnek, és hibákat vagy pontatlanságokat tartalmazhatnak.',
 'pt-BR':'As traduções são geradas automaticamente e podem conter erros ou imprecisões.',
 cs:'Překlady jsou generovány automaticky a mohou obsahovat chyby nebo nepřesnosti.',
 ko:'번역은 자동으로 생성되며 오류나 부정확한 내용이 포함될 수 있습니다.',
 uk:'Переклади створюються автоматично й можуть містити помилки або неточності.'
};
function translate(value){
 if(typeof value!=='string'||language==='en'||!value.trim())return value;
 const trimmed=norm(value),ui=labels[language];
 const shortcut={'languages':ui.Languages,'about':ui.About,'write for us':ui.Write,'search':ui.Search};
 if(shortcut[trimmed.toLowerCase()])return shortcut[trimmed.toLowerCase()];
 const entry=catalog.get(trimmed.toLowerCase());
 if(entry?.[languages.indexOf(language)])return plain(entry[languages.indexOf(language)]);
 const editionLabel=trimmed.match(/^(.+) — (Deadline Journal edition|Edition) (\d+)$/i);
 if(editionLabel){const word={en:'Edition',es:'Edición',fr:'Édition',de:'Ausgabe',nl:'Editie',hu:'Szám','pt-BR':'Edição',cs:'Vydání',ko:'호',uk:'Випуск',sr:'Издање',bg:'Брой',tr:'Sayı','zh-CN':'期',fa:'شماره','fa-AF':'شماره',ar:'العدد'}[language];return `${editionLabel[1]} — ${editionLabel[2].toLowerCase().startsWith('deadline')?'Deadline Journal, ':''}${language==='ko'?'제'+editionLabel[3]+'호':language==='zh-CN'?'第'+editionLabel[3]+'期':language==='hu'?editionLabel[3]+'. '+word:word+' '+editionLabel[3]}`;}
 const code=countryNames.get(trimmed.toLowerCase());
 if(code)return formatter('country').of(code);
 let m;
 if((m=trimmed.match(/^Voices from (\d+) countr(?:y|ies), and counting\.$/))){
 const n=m[1];return {'zh-CN':`来自${n}个国家的声音，还在不断增加。`,fa:`روایت‌هایی از ${n} کشور، و این شمار رو به افزایش است.`,'fa-AF':`صداهایی از ${n} کشور؛ و این شمار رو به افزایش است.`,ar:`أصوات من ${n==='1'?'دولة واحدة':n==='2'?'دولتين':n+' '+(Number(n)>=3&&Number(n)<=10?'دول':'دولة')}، والعدد في ازدياد.`,sr:`Гласови из ${n} земаља — и све их је више.`,bg:`Гласове от ${n} държави — и стават все повече.`,tr:`${n} ülkeden sesler, sayıları giderek artıyor.`,es:`Voces de ${n} ${n==='1'?'país':'países'}, y seguimos sumando.`,fr:`Des voix de ${n} pays, et ce n’est qu’un début.`,de:`Stimmen aus ${n} ${n==='1'?'Land':'Ländern'} – und es werden mehr.`,nl:`Stemmen uit ${n} ${n==='1'?'land':'landen'}, en er komen er meer bij.`,hu:`Hangok ${n} országból – és egyre több helyről.`, 'pt-BR':`Vozes de ${n} ${n==='1'?'país':'países'}, e contando.`, cs:`Hlasy z ${n} zemí — a přibývají další.`, ko:`${n}개국의 목소리, 그리고 계속 늘어납니다.`, uk:`Голоси з ${n} країн — і їх стає більше.`}[language]||value;
 }
 if((m=trimmed.match(/^(\d+) (?:story|stories|article|articles)$/))){
 const count=Number(m[1]),form=formatter('plural').select(count);
 const forms={ar:{zero:'مقالات',one:'مقال',two:'مقالان',few:'مقالات',many:'مقالًا',other:'مقال'},sr:{one:'чланак',few:'чланка',other:'чланака'},cs:{one:'článek',few:'články',other:'článků'},uk:{one:'стаття',few:'статті',many:'статей',other:'статті'}};
 return language==='ko'?`기사 ${count}편`:`${count} ${forms[language]?.[form]||(count===1?ui.article:ui.articles)}`;
 }
 if((m=trimmed.match(/^(\d+) stories? from (.+)$/)))return `${translate(m[1]+' stories')} · ${translate(m[2])}`;
 if((m=trimmed.match(/^(.+) — (\d+) articles?$/)))return `${translate(m[1])} — ${translate(m[2]+' articles')}`;
 if((m=trimmed.match(/^View (.+) stories$/)))return `${ui.view}: ${translate(m[1])}`;
 if((m=trimmed.match(/^(.+) flag$/)))return `${ui.flag}: ${translate(m[1])}`;
 if((m=trimmed.match(/^BY\s+(.+)$/i)))return ui.By+' '+translate(m[1]);
 if(trimmed.startsWith('COUNTRY DESK ·'))return ui.Desk+' · ';
 if(trimmed.includes(' | Deadline Journal'))return translate(trimmed.replace(' | Deadline Journal',''))+' | Deadline Journal';
 const date=trimmed.match(/\b(\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December) (\d{4})\b/);
 if(date){const formatted=formatter('date').format(new Date(`${date[2]} ${date[1]}, ${date[3]} 12:00:00 GMT`));return trimmed.replace(date[0],formatted).replace(/^BY /,ui.By+' ')}
 return value;
}
window.journalTranslate=translate;
const utility=document.querySelector('.utility-links');
if(!utility)return;
const chooser=document.createElement('div');chooser.className='journal-languages';chooser.dataset.noTranslate='true';
chooser.innerHTML=`<button class="language-toggle" type="button" aria-expanded="false" aria-controls="journalLanguagePanel"><svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><circle cx="10" cy="10" r="8"/><ellipse cx="10" cy="10" rx="3.4" ry="8"/><path d="M2 10h16M4 5.5h12M4 14.5h12"/></svg><span class="language-toggle-label">Languages</span><svg class="language-chevron" viewBox="0 0 10 6" width="8" height="5" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><path d="m1 1 4 4 4-4"/></svg></button><div class="language-panel" id="journalLanguagePanel" hidden><div class="language-panel-title">Languages</div><div class="language-options" role="group" aria-label="Journal language"><button type="button" lang="en" data-choice="en"><span>English</span><small class="english-origin">Original</small><span class="language-check" aria-hidden="true">✓</span></button><button type="button" lang="es" data-choice="es"><span>Español</span><span class="language-check" aria-hidden="true">✓</span></button><button type="button" lang="fr" data-choice="fr"><span>Français</span><span class="language-check" aria-hidden="true">✓</span></button><button type="button" lang="de" data-choice="de"><span>Deutsch</span><span class="language-check" aria-hidden="true">✓</span></button><button type="button" lang="nl-NL" data-choice="nl"><span>Nederlands <small>(Nederland)</small></span><span class="language-check" aria-hidden="true">✓</span></button><button type="button" lang="hu" data-choice="hu"><span>Magyar</span><span class="language-check" aria-hidden="true">✓</span></button><button type="button" lang="pt-BR" data-choice="pt-BR"><span>Português <small>(Brasil)</small></span><span class="language-check" aria-hidden="true">✓</span></button><button type="button" lang="cs" data-choice="cs"><span>Čeština</span><span class="language-check" aria-hidden="true">✓</span></button><button type="button" lang="ko" data-choice="ko"><span>한국어</span><span class="language-check" aria-hidden="true">✓</span></button><button type="button" lang="uk" data-choice="uk"><span>Українська</span><span class="language-check" aria-hidden="true">✓</span></button><button type="button" lang="sr" data-choice="sr"><span>Српски</span><span class="language-check" aria-hidden="true">✓</span></button><button type="button" lang="bg" data-choice="bg"><span>Български</span><span class="language-check" aria-hidden="true">✓</span></button><button type="button" lang="tr" data-choice="tr"><span>Türkçe</span><span class="language-check" aria-hidden="true">✓</span></button><button type="button" lang="zh-CN" data-choice="zh-CN"><span>简体中文</span><span class="language-check" aria-hidden="true">✓</span></button><button type="button" lang="fa" data-choice="fa"><span dir="rtl">فارسی</span><span class="language-check" aria-hidden="true">✓</span></button><button type="button" lang="fa-AF" data-choice="fa-AF"><span dir="rtl">دری</span><span class="language-check" aria-hidden="true">✓</span></button><button type="button" lang="ar" data-choice="ar"><span dir="rtl">العربية</span><span class="language-check" aria-hidden="true">✓</span></button></div><p class="language-panel-status" role="status" hidden></p><p class="language-panel-note"></p></div>`;
utility.append(chooser);
chooser.querySelectorAll('[data-choice]').forEach(button=>{if(!availableLanguages.includes(button.dataset.choice)){button.disabled=true;button.title='Coming soon';}});
const trigger=chooser.querySelector('.language-toggle'),panel=chooser.querySelector('.language-panel');

const live=document.createElement('div');live.className='visually-hidden';live.setAttribute('role','status');live.setAttribute('aria-live','polite');live.dataset.noTranslate='true';document.body.append(live);
const excluded='script,style,noscript,template,cite,.article-sources-content,[translate="no"],[data-no-translate],.page-transition-layer,.edition-transition-layer';
function visit(el){
 if(el.nodeType===Node.TEXT_NODE){
   if(!originals.has(el)||(renderedText.has(el)&&renderedText.get(el)!==el.nodeValue))originals.set(el,el.nodeValue);
   const source=originals.get(el),replacement=translate(source);
   const next=replacement===source?source:(source.match(/^\s*/)[0]+replacement+source.match(/\s*$/)[0]);
   if(el.nodeValue!==next)el.nodeValue=next;renderedText.set(el,next);
   return;
 }
 if(el.nodeType!==Node.ELEMENT_NODE||el.matches(excluded))return;
 if(el===article&&!articleTranslationAvailable(language)&&language!=='en'){const selected=language;language='en';visit(el);language=selected;return;}
 for(const name of ['placeholder','aria-label','title','alt','data-tooltip'])if(el.hasAttribute(name)){
   let saved=attributes.get(el);if(!saved){saved={};attributes.set(el,saved)}
   let rendered=renderedAttributes.get(el);if(!rendered){rendered={};renderedAttributes.set(el,rendered)}
   if(!(name in saved)||(name in rendered&&rendered[name]!==el.getAttribute(name)))saved[name]=el.getAttribute(name);
   const next=translate(saved[name]);if(el.getAttribute(name)!==next)el.setAttribute(name,next);rendered[name]=next;
 }
 // Whole paragraphs can contain emphasis; use a curated HTML translation, preserving citations separately.
 if(['P','H1','H2','H3','H4','H5','H6','LI'].includes(el.tagName)){
   if(!blocks.has(el)||(renderedBlocks.has(el)&&renderedBlocks.get(el)!==el.innerHTML))blocks.set(el,el.innerHTML);
   const source=blocks.get(el),entry=catalog.get(norm(source).toLowerCase());
   if(entry){const next=language==='en'?source:(entry[languages.indexOf(language)]||source);if(el.innerHTML!==next)el.innerHTML=next;renderedBlocks.set(el,next);return;}
 }
 for(const child of [...el.childNodes])visit(child);
}
const sourceDocumentTitle=document.title;
const article=document.getElementById('articlePage');
const articleSlug=typeof DeadlineRoutes!=='undefined'?DeadlineRoutes.resolve(new URL(location.href),window.DEADLINE_ARTICLES||[]).slug:null;
const articleTranslationAvailable=locale=>locale==='en'||(resources?.coverage||window.JOURNAL_ARTICLE_LANGUAGES?.[articleSlug]||[]).includes(locale);
const missingTranslation={'zh-CN':'本文尚无此语言的译文，现显示英文原文。',fa:'ترجمه این مقاله به این زبان موجود نیست. متن اصلی انگلیسی نمایش داده می‌شود.','fa-AF':'ترجمه این مقاله به این زبان موجود نیست. متن اصلی انگلیسی نمایش داده می‌شود.',ar:'ترجمة هذا المقال بهذه اللغة غير متاحة. يُعرض النص الأصلي بالإنجليزية.',sr:'Превод ове верзије још није доступан. Приказан је оригинални чланак на енглеском.',bg:'Преводът на тази версия все още не е наличен. Показана е оригиналната статия на английски.',tr:'Bu sürümün çevirisi henüz mevcut değil. İngilizce özgün makale gösteriliyor.',es:'La traducción de esta versión aún no está disponible. Se muestra el artículo original en inglés.',fr:'La traduction de cette version n’est pas encore disponible. L’article original en anglais est affiché.',de:'Die Übersetzung dieser Fassung ist noch nicht verfügbar. Der englische Originaltext wird angezeigt.',nl:'De vertaling van deze versie is nog niet beschikbaar. Het oorspronkelijke Engelse artikel wordt weergegeven.',hu:'Ennek a változatnak a fordítása még nem érhető el. Az eredeti angol cikk jelenik meg.','pt-BR':'A tradução desta versão ainda não está disponível. O artigo original em inglês é exibido.',cs:'Překlad této verze zatím není dostupný. Zobrazuje se původní článek v angličtině.',ko:'이 버전의 번역은 아직 제공되지 않습니다. 영어 원문이 표시됩니다.',uk:'Переклад цієї версії ще недоступний. Показано оригінальну статтю англійською.'};
let articleNotice;
if(article){articleNotice=document.createElement('p');articleNotice.className='translation-availability';articleNotice.dataset.noTranslate='true';article.before(articleNotice);}
let observer;const pendingRoots=new Set();let mutationFrame=null;
const observe=()=>{if(language!=='en'&&observer&&document.body)observer.observe(document.body,{childList:true,subtree:true,characterData:true})};
// Preserve map/grid coordinates while giving translated prose its own direction.
const readingSelector='p,h1,h2,h3,h4,h5,h6,.dek,.article-dek,.footer-note,.edition-description,.kicker,.meta,.country-label,.region-label,.map-key-note,.map-tooltip,.country-stories-head,.form label,.form textarea,.form input[placeholder]:not([type="email"])';
function setReadingDirection(root){
 const element=root?.nodeType===Node.ELEMENT_NODE?root:root?.parentElement;if(!element)return;
 const direction=['fa','fa-AF','ar'].includes(language)?'rtl':'ltr';
 for(const el of [...(element.matches(readingSelector)?[element]:[]),...element.querySelectorAll(readingSelector)]){
  if(el.closest('.article-sources-content,[translate="no"],[data-no-translate],.page-transition-layer,.edition-transition-layer'))continue;
  el.dir=article?.contains(el)&&!articleTranslationAvailable(language)?'ltr':direction;
 }
}
function translateRoot(root){
 if(!root?.isConnected)return;
 const element=root.nodeType===Node.ELEMENT_NODE?root:root.parentElement;
 if(element?.closest(excluded))return;
 // A missing article translation must remain wholly in English, including new media.
 const selected=language;if(article?.contains(root)&&!articleTranslationAvailable(selected))language='en';
 try{visit(root);setReadingDirection(root)}finally{language=selected}
}
function flushTranslations(){
 mutationFrame=null;observer?.disconnect();
 try{
  for(const root of pendingRoots){
   let ancestor=root.parentNode;
   while(ancestor&&!pendingRoots.has(ancestor))ancestor=ancestor.parentNode;
   if(!ancestor)translateRoot(root);
  }
 }
 finally{pendingRoots.clear();observe()}
}

function apply(announce=false,initial=false){
 observer?.disconnect();pendingRoots.clear();if(mutationFrame!==null){cancelAnimationFrame(mutationFrame);mutationFrame=null}document.documentElement.lang=language==='nl'?'nl-NL':language;
 if(article){article.lang=articleTranslationAvailable(language)?(language==='nl'?'nl-NL':language):'en';article.dir=['fa','fa-AF','ar'].includes(article.lang)?'rtl':'ltr';}
 if(articleNotice){articleNotice.hidden=articleTranslationAvailable(language);articleNotice.textContent=missingTranslation[language]||'';}
 // The server already rendered English. Capture originals on the first change.
 if(!initial){visit(document.body);setReadingDirection(document.body);}
 document.querySelectorAll('.article-sources-content').forEach(el=>{el.setAttribute('translate','no')});
 const selectedName={en:'English',es:'Español',fr:'Français',de:'Deutsch',nl:'Nederlands',hu:'Magyar','pt-BR':'Português',cs:'Čeština',ko:'한국어',uk:'Українська',sr:'Српски',bg:'Български',tr:'Türkçe','zh-CN':'简体中文',fa:'فارسی','fa-AF':'دری',ar:'العربية'}[language];
 chooser.querySelector('.language-toggle-label').textContent=selectedName;
 trigger.setAttribute('aria-label',labels[language].Languages+': '+selectedName);
 chooser.querySelector('.language-panel-title').textContent=translate('Languages');
 chooser.querySelector('.language-panel-note').textContent=notices[language];
 chooser.querySelector('.english-origin').textContent={en:'Original',es:'Original',fr:'Original',de:'Original',nl:'Origineel',hu:'Eredeti','pt-BR':'Original',cs:'Originál',ko:'원문',uk:'Оригінал',sr:'Оригинал',bg:'Оригинал',tr:'Orijinal','zh-CN':'原文',fa:'متن اصلی','fa-AF':'متن اصلی',ar:'الأصل'}[language];
 chooser.querySelector('.language-options').setAttribute('aria-label',labels[language].Languages);
 chooser.querySelectorAll('[data-choice]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.choice===language)));
 if(announce)live.textContent=labels[language].Languages+': '+chooser.querySelector('[data-choice="'+language+'"] span').textContent;
 document.title=translate(sourceDocumentTitle);
 observe();
}
function close(focus=false){panel.hidden=true;trigger.setAttribute('aria-expanded','false');if(focus)trigger.focus()}
trigger.addEventListener('click',()=>{const opening=panel.hidden;panel.hidden=!opening;trigger.setAttribute('aria-expanded',String(opening))});
trigger.addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();panel.hidden=false;trigger.setAttribute('aria-expanded','true');panel.querySelector('button').focus()}});
chooser.addEventListener('keydown',e=>{if(e.key==='Escape'){close(true);e.preventDefault()}});
document.addEventListener('click',e=>{if(!chooser.contains(e.target))close()});
chooser.addEventListener('focusout',event=>{if(event.relatedTarget&&!chooser.contains(event.relatedTarget))close()});
const loadingMessages={'zh-CN':'正在加载译文…',fa:'در حال بارگذاری ترجمه…','fa-AF':'ترجمه در حال بارگذاری است…',ar:'جارٍ تحميل الترجمة…',en:'Loading translation…',es:'Cargando traducción…',fr:'Chargement de la traduction…',de:'Übersetzung wird geladen…',nl:'Vertaling laden…',hu:'Fordítás betöltése…','pt-BR':'Carregando tradução…',cs:'Načítání překladu…',ko:'번역을 불러오는 중…',uk:'Завантаження перекладу…',sr:'Учитавање превода…',bg:'Зареждане на превода…',tr:'Çeviri yükleniyor…'};
const failureMessages={'zh-CN':'无法加载译文，请重试。',fa:'ترجمه بارگذاری نشد. لطفاً دوباره تلاش کنید.','fa-AF':'ترجمه بارگذاری نشد. لطفاً دوباره کوشش کنید.',ar:'تعذّر تحميل الترجمة. يُرجى المحاولة مجددًا.',en:'The translation could not load. Please try again.',es:'No se pudo cargar la traducción. Inténtalo de nuevo.',fr:'La traduction n’a pas pu être chargée. Réessayez.',de:'Die Übersetzung konnte nicht geladen werden. Bitte erneut versuchen.',nl:'De vertaling kon niet worden geladen. Probeer het opnieuw.',hu:'A fordítást nem sikerült betölteni. Próbálja újra.','pt-BR':'Não foi possível carregar a tradução. Tente novamente.',cs:'Překlad se nepodařilo načíst. Zkuste to znovu.',ko:'번역을 불러오지 못했습니다. 다시 시도해 주세요.',uk:'Не вдалося завантажити переклад. Спробуйте ще раз.',sr:'Превод није могао да се учита. Покушајте поново.',bg:'Преводът не можа да се зареди. Опитайте отново.',tr:'Çeviri yüklenemedi. Lütfen tekrar deneyin.'};
const reloadMessages={'zh-CN':'本文已更新。请刷新页面以翻译最新版本。',fa:'این مقاله به‌روزرسانی شده است. برای ترجمه نسخه جدید، صفحه را دوباره بارگذاری کنید.','fa-AF':'این مقاله به‌روز شده است. برای ترجمه نسخه تازه، صفحه را دوباره بارگذاری کنید.',ar:'تم تحديث هذا المقال. أعد تحميل الصفحة لترجمة النسخة الأحدث.',en:'This article was updated. Reload the page to translate the latest version.',es:'Este artículo se ha actualizado. Recarga la página para traducir la última versión.',fr:'Cet article a été mis à jour. Rechargez la page pour traduire la dernière version.',de:'Dieser Artikel wurde aktualisiert. Laden Sie die Seite neu, um die aktuelle Fassung zu übersetzen.',nl:'Dit artikel is bijgewerkt. Herlaad de pagina om de nieuwste versie te vertalen.',hu:'Ez a cikk frissült. A legújabb változat fordításához töltse újra az oldalt.','pt-BR':'Este artigo foi atualizado. Recarregue a página para traduzir a versão mais recente.',cs:'Tento článek byl aktualizován. Pro překlad nejnovější verze znovu načtěte stránku.',ko:'이 기사가 업데이트되었습니다. 최신 버전을 번역하려면 페이지를 새로고침해 주세요.',uk:'Цю статтю оновлено. Перезавантажте сторінку, щоб перекласти останню версію.',sr:'Овај чланак је ажуриран. Поново учитајте страницу да бисте превели најновију верзију.',bg:'Тази статия е обновена. Презаредете страницата, за да преведете последната версия.',tr:'Bu makale güncellendi. Son sürümü çevirmek için sayfayı yeniden yükleyin.'};
const loadingStatus=chooser.querySelector('.language-panel-status');let selectionRequest=0;
async function selectLanguage(next,{announce=true,persist=true}={}){
 if(!availableLanguages.includes(next))return false;
 const request=++selectionRequest;
 loadingStatus.hidden=next==='en'||!resources;loadingStatus.textContent=loadingMessages[next]||loadingMessages.en;
 chooser.querySelectorAll('[data-choice]').forEach(button=>button.toggleAttribute('data-loading',next!=='en'&&!!resources&&button.dataset.choice===next));
 try{await loadLocale(next)}catch(error){
  if(request!==selectionRequest)return false;
  chooser.querySelectorAll('[data-choice]').forEach(button=>button.removeAttribute('data-loading'));
  loadingStatus.textContent=error.reloadRequired?(reloadMessages[next]||reloadMessages.en):(failureMessages[next]||failureMessages.en);loadingStatus.hidden=false;
  if(announce)live.textContent=loadingStatus.textContent;return false;
 }
 if(request!==selectionRequest)return false;
 chooser.querySelectorAll('[data-choice]').forEach(button=>button.removeAttribute('data-loading'));
 loadingStatus.hidden=true;language=next;
 if(persist)try{localStorage.setItem(key,language)}catch{}
 apply(announce);sortCountries();if(announce)close(true);
 window.dispatchEvent(new CustomEvent('journal:languagechange',{detail:{language}}));
 return true;
}
chooser.querySelectorAll('[data-choice]').forEach(button=>button.addEventListener('click',()=>selectLanguage(button.dataset.choice)));
function sortCountries(){
 const list=document.getElementById('countryDirectory');if(!list)return;
 const current=[...list.children],sorted=[...current].sort((a,b)=>formatter('sort').compare(a.querySelector('strong').textContent,b.querySelector('strong').textContent));
 if(sorted.every((item,index)=>item===current[index]))return;
 observer?.disconnect();list.append(...sorted);observe();
}
// Match translated headlines in search without changing canonical content or routes.
let searchLocale,searchIndex;
function matchingArticles(query){
 if(searchLocale!==language){
  searchLocale=language;
  searchIndex=(window.DEADLINE_ARTICLES||[]).map(article=>{
   const fields=[article.title,article.country,article.author,article.region,article.dek,...(article.topics||[])];
   const text=fields.flatMap(x=>[x,translate(String(x||''))]).join(' ').toLocaleLowerCase(language);
   return {article,text};
  });
 }
 return searchIndex.filter(row=>row.text.includes(query)).map(row=>row.article);
}
window.renderSearch=function(q){
 const t=(q||'').trim().toLocaleLowerCase(language),out=document.getElementById('searchResults');if(!out)return;const escape=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 out.innerHTML=(t?matchingArticles(t):(window.getSearchSuggestions?.()||[])).map(a=>`<a class="search-result" href="${articleUrl(a)}"><div><span>${escape(a.country)}</span> · <span>${escape(a.region)}</span></div><h3>${escape(a.title)}</h3><p>${escape(a.dek)}</p></a>`).join('');if(!out.children.length){const empty=document.createElement('p');empty.className='search-empty';empty.setAttribute('role','status');empty.textContent=translate('No articles found. Try another search.');out.append(empty);}if(language!=='en'){observer?.disconnect();translateRoot(out);observe()}
};
apply(false,true);sortCountries();
observer=new MutationObserver(records=>{
 for(const record of records){
  const target=record.target.nodeType===Node.ELEMENT_NODE?record.target:record.target.parentElement;
  if(!target||target.closest(excluded))continue;
  // Only process added content or an edited paragraph, never animation removals.
  if(record.type==='characterData')pendingRoots.add(target);
  else for(const node of record.addedNodes){
   if(node.nodeType===Node.TEXT_NODE)pendingRoots.add(target);
   else if(node.nodeType===Node.ELEMENT_NODE&&!node.matches(excluded))pendingRoots.add(node);
  }
 }
 if(pendingRoots.size&&mutationFrame===null)mutationFrame=requestAnimationFrame(flushTranslations);
});observe();
window.journalLanguageReady=preferredLanguage==='en'?Promise.resolve(true):selectLanguage(preferredLanguage,{announce:false,persist:false});
})();
