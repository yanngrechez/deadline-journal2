'use strict';
const {hasEditionPage}=require('./editions.cjs');

// Render the journal's existing page components into the build output. Browser
// enhancements can hydrate this markup without hiding content from HTML readers.
const escapeHtml = value => String(value == null ? '' : value).replace(/[&<>"']/g,
  character => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[character]));
const topicNames = {politics:'Politics', economics:'Economics', history:'History', philosophy:'Philosophy',psychology:'Psychology'};
const regionLabels = {
  Europe:'EUROPE', Americas:'AMERICAS', 'Middle East & North Africa':'MENA',
  'Sub-Saharan Africa':'SUB-SAHARAN AFRICA', 'Asia-Pacific':'ASIA-PACIFIC', 'Beyond Borders':'BEYOND BORDERS'
};
const countryAliases = {
  usa:'US', unitedstatesofamerica:'US', uk:'GB', greatbritain:'GB', russia:'RU', southkorea:'KR', northkorea:'KP',
  ivorycoast:'CI', czechia:'CZ', democraticrepublicofthecongo:'CD', drc:'CD', congokinshasa:'CD', congobrazzaville:'CG',
  palestinianterritories:'PS', easttimor:'TL', capeverde:'CV', vatican:'VA', macedonia:'MK', burma:'MM', turkey:'TR', turkiye:'TR'
};
const normalizeCountryName = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
const timestamp = value => Number.isFinite(Date.parse(value)) ? Date.parse(value) : 0;
const newestFirst = (a, b) => timestamp(b.published_at) - timestamp(a.published_at);
function imageSource(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const source = new URL(value, 'https://deadlinejournal.org');
    if (source.protocol !== 'https:' && !(source.protocol === 'http:' && source.hostname === 'deadlinejournal.org')) return '';
    return value;
  } catch { return ''; }
}
function defaultImage(src, options = {}) {
  if (!imageSource(src)) return '';
  return `<img src="${escapeHtml(src)}" alt="${escapeHtml(options.alt || '')}" decoding="async"${options.priority ? ' fetchpriority="high"' : ''}${options.lazy ? ' loading="lazy"' : ''}>`;
}
function createRenderer({articles = [], countries = [], routes, image = defaultImage, authorUrl, frontCover = {}, editions = [], worthReading = []} = {}) {
  const byCode = new Map(countries.map(country => [String(country.code).toUpperCase(), country]));
  const byName = new Map(countries.map(country => [normalizeCountryName(country.name), country]));
  const countryForArticle = article => byCode.get(String(article.country_code || '').toUpperCase()) ||
    byCode.get(countryAliases[normalizeCountryName(article.country)]) || byName.get(normalizeCountryName(article.country));
  const articleRegion = article => article.region === 'Beyond Borders' ? 'Beyond Borders' : countryForArticle(article)?.region || article.region;
  const articleUrl = article => routes ? routes.articleUrl(article) : '/' + encodeURIComponent(article.slug);
  const regionUrl = name => routes ? routes.regionUrl(name) : '/' + ({Europe:'europe', Americas:'americas', 'Middle East & North Africa':'middle-east-north-africa', 'Sub-Saharan Africa':'sub-saharan-africa', 'Asia-Pacific':'asia-pacific', 'Beyond Borders':'beyond-borders'}[name] || '');
  const countryUrl = country => routes ? routes.countryUrl(country) : '/' + country.slug;
  const realArticlesForCountry = country => articles.filter(article => !article.is_placeholder && countryForArticle(article)?.code === country.code);
  const renderImage = (src, options = {}, className = '') => {
    if (!imageSource(src)) return '';
    const markup = image(src, options);
    return className ? markup.replace(/<img\b/, `<img class="${escapeHtml(className)}"`) : markup;
  };
  const topicMeta = (article, withLeadingSeparator = false) => {
    const topics = [...new Set((Array.isArray(article.topics) ? article.topics : []).map(value => String(value).toLowerCase()).filter(topic => Object.hasOwn(topicNames, topic)))];
    return topics.map((topic, index) => `${index || withLeadingSeparator ? '<span class="topic-separator"> · </span>' : ''}<span class="topic-label topic-${topic}">${topicNames[topic]}</span>`).join('');
  };
  const articleMeta = (article, linkCountry = false) => {
    const country = article.region === 'Beyond Borders' ? null : countryForArticle(article);
    const label = escapeHtml(country ? country.name.toUpperCase() : article.country);
    const markup = country && linkCountry
      ? `<a class="country-label country-transition-link" href="${escapeHtml(countryUrl(country))}" aria-label="View ${escapeHtml(country.name)} stories">${label}</a>`
      : `<span class="country-label">${label}</span>`;
    return markup + topicMeta(article, true);
  };
  const heroImage = (article, options = {}) => renderImage(article.hero_image, {alt:article.hero_alt || article.hero_caption || article.title || '', ...options});
  const caption = (explanation, credit) => explanation || credit
    ? `<figcaption>${explanation ? `<span>${escapeHtml(explanation)}</span>` : ''}${credit ? `<cite>${escapeHtml(credit)}</cite>` : ''}</figcaption>` : '';
  const sections = article => (Array.isArray(article.sections) ? article.sections : []).map(section => {
    if (!section || typeof section !== 'object') return '';
    if (section.type === 'text' && typeof section.body === 'string') return section.body;
    if (section.type === 'video') return require('./article-media.js').video(section);
    if (section.type !== 'image' || !imageSource(section.image)) return '';
    return `<figure class="article-inline-image">${renderImage(section.image, {alt:section.alt || '', lazy:true, sizes:'(max-width: 700px) calc(100vw - 36px), 660px'})}${caption(section.caption, section.credit)}</figure>`;
  }).join('');
  const sources = article => {
    if (typeof article.sources !== 'string' || !article.sources.replace(/<[^>]*>/g, '').replace(/&(?:nbsp|#160|#x0*a0);/gi, '').replace(/[\s\u200b]/g, '')) return '';
    return `<details class="article-sources"><summary>SOURCES <span class="sources-symbol" aria-hidden="true"></span></summary><div class="article-sources-content" translate="no">${article.sources}</div></details>`;
  };
  const cards = items => items.map(article => `<a class="region-card" href="${escapeHtml(articleUrl(article))}">${heroImage(article, {lazy:true, sizes:'(max-width: 700px) calc(100vw - 36px), (max-width: 1000px) 45vw, 30vw'})}<div class="kicker">${articleMeta(article)}</div><h2>${escapeHtml(article.title)}</h2><p>${escapeHtml(article.dek)}</p><div class="byline">${escapeHtml(article.author)}</div></a>`).join('');

  function home() {
    const byDate = [...articles].sort(newestFirst);
    const {hero,secondary,mids,extra,rails}=require('./cover.js').select(articles,frontCover);
    const heroColumn = (hero ? `<article class="hero"><a href="${escapeHtml(articleUrl(hero))}">${heroImage(hero, {alt:hero.hero_alt || hero.hero_caption || hero.title, priority:true, sizes:'(max-width: 700px) calc(100vw - 36px), (max-width: 1320px) calc(50.617vw - 56.69px), 612px'})}</a><div class="kicker" style="text-align:center">${articleMeta(hero)}</div><a href="${escapeHtml(articleUrl(hero))}"><h2 class="headline">${escapeHtml(hero.title)}</h2></a><p class="dek">${escapeHtml(hero.dek)}</p><div class="byline">${escapeHtml(hero.author)}</div></article>` : '') + (secondary ? `<a class="small-horizontal" href="${escapeHtml(articleUrl(secondary))}">${heroImage(secondary, {lazy:true, sizes:'(max-width: 700px) calc(100vw - 36px), (max-width: 1320px) calc(20.66vw - 29.4px), 243px'})}<div><div class="kicker">${articleMeta(secondary)}</div><h3 class="headline">${escapeHtml(secondary.title)}</h3><p>${escapeHtml(secondary.dek)}</p><div class="byline">${escapeHtml(secondary.author)}</div></div></a>` : '');
    const mediumStory = article => `<article class="medium-story"><a href="${escapeHtml(articleUrl(article))}">${heroImage(article, {alt:article.hero_alt || article.hero_caption || article.title, lazy:true, sizes:'(max-width: 700px) calc(100vw - 36px), (max-width: 1320px) calc(24.69vw - 27.66px), 299px'})}</a><div class="kicker">${articleMeta(article)}</div><a href="${escapeHtml(articleUrl(article))}"><h3 class="headline">${escapeHtml(article.title)}</h3></a><p class="dek">${escapeHtml(article.dek)}</p><div class="byline">${escapeHtml(article.author)}</div></article>`;
    const middleColumn = mids.map(mediumStory).join('');
    const railColumn = (extra ? mediumStory(extra) : '') + '<div class="headlines-under">' + rails.map(article => `<a class="rail-story" href="${escapeHtml(articleUrl(article))}"><h3 class="headline">${escapeHtml(article.title)}</h3><div class="meta">${articleMeta(article)} | ${escapeHtml(article.author)}</div></a>`).join('') + '</div>';
    const totals = require('./journal-stats.cjs').journalStats(articles);
    const statIcons = {
      articles:'M5 3h14v18H5z M8 7h8M8 11h8M8 15h5',
      authors:'M3 21l10-10M6 18l1-8 7-7a5 5 0 0 1 7 7l-4 4h-5l2 2-1 1z',
      pageViews:'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0'
    };
    const journalStats = [['articles','Articles'],['authors','Authors'],['pageViews','Page views']].map(([key,label]) => {
      const value = totals[key];
      const views=key==='pageViews',display=value.toLocaleString('en-GB');
      return `<div class="journal-stat${views?' is-page-views':''}"><dt dir="auto"><svg class="stat-symbol" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${statIcons[key]}"/></svg>${label}</dt><dd><span class="journal-stat-number" data-count="${value}"${views?' data-page-views':''} translate="no" aria-hidden="true">${display}</span>${views?'<span class="journal-stat-plus" aria-hidden="true">+</span>':''}<span class="visually-hidden"${views?' data-page-views-label':''} translate="no">${display}${views?'+':''}</span></dd></div>`;
    }).join('');
    return {heroColumn, middleColumn, railColumn, journalStats, editionsGallery:editionGallery(), worthReadingSection:worthReading.length?`<div class="container section"><h2 class="section-title"><span>Worth reading</span></h2><div class="worth-reading-grid">${worthReading.map(a=>`<a class="reading-card" href="${articleUrl(a)}">${heroImage(a,{lazy:true,sizes:"(max-width:700px) 112px, (max-width:1000px) 30vw, 18vw"})}<div class="reading-card-copy"><div class="kicker">${articleMeta(a)}</div><h3>${escapeHtml(a.title)}</h3><p class="reading-card-author">${escapeHtml(a.author)}</p></div></a>`).join('')}</div></div>`:''};
  }
  function article(value) {
    if (!value) return '<h1>Article not found</h1><p>This article may be a draft or may have been removed.</p>';
    const authorLink = typeof authorUrl === 'function' ? authorUrl(value.author) : null;
    const byline = authorLink ? `<a href="${escapeHtml(authorLink)}">${escapeHtml(value.author)}</a>` : escapeHtml(value.author);
    const published = new Date(value.published_at);
    const validDate = value.published_at && Number.isFinite(published.getTime());
    const date = validDate ? `<time datetime="${escapeHtml(String(value.published_at).slice(0,10))}">${escapeHtml(published.toLocaleDateString('en-GB', {day:'numeric', month:'long', year:'numeric', timeZone:'UTC'}))}</time>` : '';
    return `<div class="article-kicker">${articleMeta(value, true)}</div><h1>${escapeHtml(value.title)}</h1><div class="article-dek">${escapeHtml(value.dek)}</div><div class="article-meta"><span class="article-author">${byline}</span><span class="article-dates">${date}</span></div><figure class="article-hero">${heroImage(value, {priority:true, sizes:'(max-width: 860px) calc(100vw - 36px), 820px'})}${caption(value.hero_caption, value.hero_credit)}</figure><div class="body">${typeof value.body === 'string' ? value.body : ''}${sections(value)}</div>${sources(value)}`;
  }
  function region(name) {
    const items = articles.filter(article => articleRegion(article) === name).sort(newestFirst);
    const directory = countries.filter(country => country.region === name).sort((a, b) => a.name.localeCompare(b.name, 'en'));
    return {
      regionName:escapeHtml(name),
      deskLabel:name === 'Beyond Borders' ? 'GLOBAL AFFAIRS' : 'REGIONAL DESK',
      regionList:items.length ? cards(items) : '<p style="padding:30px 0">No published stories in this region yet.</p>',
      countryDirectory:directory.map(country => {
        const count = realArticlesForCountry(country).length;
        return `<a class="country-directory-link ${count ? 'has-stories' : ''}" href="${escapeHtml(countryUrl(country))}"><span><strong>${escapeHtml(country.name)}</strong><small>${count ? `${count} ${count === 1 ? 'story' : 'stories'}` : 'No stories yet'}</small></span>${renderImage(country.flag, {alt:country.name + ' flag', lazy:true, sizes:'30px'}, 'country-flag')}</a>`;
      }).join(''),
      hideCountryDirectory:name === 'Beyond Borders'
    };
  }
  function country(value) {
    if (!value) return '<section class="container country-empty"><div class="kicker">COUNTRY DESK</div><h1>Country not found</h1><a class="country-back" href="/#latest">Return to the world map</a></section>';
    const stories = realArticlesForCountry(value).sort(newestFirst);
    const heading = `<section class="country-page-head container"><div><div class="kicker">COUNTRY DESK · <a href="${escapeHtml(regionUrl(value.region))}">${escapeHtml(value.region)}</a></div><h1>${escapeHtml(value.name)}</h1></div>${renderImage(value.flag, {alt:value.name + ' flag', sizes:'96px'}, 'country-page-flag')}</section>`;
    if (!stories.length) return heading + '<section class="container country-empty"><p>No stories yet.</p><a class="cta" href="/write">Know this place? Write for Deadline</a></section>';
    return heading + `<section class="container country-stories"><div class="country-stories-head">${stories.length} ${stories.length === 1 ? 'story' : 'stories'} from ${escapeHtml(value.name)}</div>${stories.map(article => `<a class="country-story-card" href="${escapeHtml(articleUrl(article))}">${heroImage(article, {lazy:true, sizes:'(max-width: 700px) calc(100vw - 36px), 360px'})}<div><div class="kicker">${topicMeta(article)}</div><h2>${escapeHtml(article.title)}</h2><p>${escapeHtml(article.dek)}</p><div class="byline">${escapeHtml(article.author)}</div></div></a>`).join('')}</section>`;
  }
  function editionCover(e,lazy=true){
    const markup=renderImage(e.cover,{alt:e.title+' — Deadline Journal edition '+e.number,lazy,priority:!lazy,sizes:lazy?'(max-width:700px) calc(50vw - 27px), (max-width:1320px) 22vw, 280px':'(max-width:700px) 34vw, 380px'},'edition-cover-image');
    // Keep intrinsic dimensions and the transition name in a single style
    // attribute; duplicate attributes made the browser discard one of them.
    return markup.includes('style="')?markup.replace('style="',`style="view-transition-name:edition-cover-${e.slug};`):markup.replace('<img ',`<img style="view-transition-name:edition-cover-${e.slug}" `);
  }
  function editionLinks(issues, label) {
    const links = issues.filter(Boolean).map(issue =>
      `<a href="${routes.editionUrl(issue)}"><span>Edition</span> ${escapeHtml(issue.number)} · <span translate="no">${escapeHtml(issue.title)}</span></a>`
    );
    return links.length ? `<div class="archive-links">${label ? `<span>${label}</span>` : ''}${links.join('')}<a href="/#editions">All editions</a></div>` : '';
  }
  function editionGallery(){
    return editions.filter(e=>e.status!=='draft').map(e=>{
      const published=e.status==='published',openable=hasEditionPage(e);
      const cover=openable?editionCover(e):'<div class="edition-upcoming-cover"><span class="edition-upcoming-number" aria-hidden="true">'+String(e.number).padStart(2,'0')+'</span><span>Coming soon</span></div>';
      const inside=`<div class="edition-cover-wrap">${cover}${!published&&openable?'<span class="edition-soon-badge">Coming soon</span>':''}</div><div class="edition-card-meta"><span class="kicker"><span>Edition</span> <span>${String(e.number).padStart(2,'0')}</span></span>${openable?'<span class="edition-arrow" aria-hidden="true">↗</span>':''}</div>${e.title?`<h3 translate="no">${escapeHtml(e.title)}</h3>`:""}`;
      return openable?`<a class="edition-card${!published?' is-upcoming':''}" href="${routes.editionUrl(e)}" aria-label="${escapeHtml(e.title)} — Edition ${e.number}">${inside}</a>`:`<div class="edition-card edition-coming-soon">${inside}</div>`;
    }).join('');
  }
  function edition(e){
    const upcoming=e.status==='coming-soon';
    const items=upcoming?[]:articles.filter(a=>a.edition===e.slug).sort(newestFirst);
    const description=String(e.description||'').split(/\n\s*\n/).filter(p=>p.trim()).map(p=>`<p>${escapeHtml(p.trim())}</p>`).join('');
    return `<section class="edition-page-head container"><a class="edition-back" href="/#editions">← <span>All editions</span></a><div class="edition-page-cover">${editionCover(e,false)}</div><div class="edition-page-intro"><div class="edition-issue-line"><div class="kicker"><span>Edition</span> <span>${String(e.number).padStart(2,'0')}</span></div>${upcoming?'<span class="edition-soon-label">Coming soon</span>':`<time datetime="${escapeHtml(e.published_at)}">${new Date(e.published_at).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'})}</time>`}</div><h1 translate="no">${escapeHtml(e.title)}</h1></div>${description?`<div class="edition-description">${description}</div>`:''}</section>${upcoming?'':`<section class="container edition-contents"><h2 class="section-title"><span>In this edition</span><small><span>${items.length}</span> <span>articles</span></small></h2><div class="region-list edition-articles" id="editionArticles">${cards(items)}</div></section>`}`;
  }
  function continueReading(current){
    const stories=require('./related-articles.cjs').selectRelated(current,articles,editions);
    const issueLinks=editionLinks([editions.find(e=>e.slug===current.edition&&e.status==='published')], 'In this edition');
    if(!stories.length)return issueLinks;
    return `<section class="continue-reading" aria-labelledby="continueReadingTitle"><div class="continue-reading-head"><h2 id="continueReadingTitle">Continue reading</h2><p>From other editions</p></div><div class="continue-reading-grid">${stories.map(a=>{
      const issue=editions.find(e=>e.slug===a.edition);
      return `<a class="reading-card" href="${articleUrl(a)}">${heroImage(a,{sizes:'(max-width:389px) 96px, (max-width:700px) 112px, 220px',lazy:true})}<div class="reading-card-copy"><div class="reading-card-edition"><span>Edition</span> ${escapeHtml(issue.number)} · <span translate="no">${escapeHtml(issue.title)}</span></div><div class="kicker">${articleMeta(a)}</div><h3>${escapeHtml(a.title)}</h3><p class="reading-card-author">${escapeHtml(a.author)}</p></div></a>`;
    }).join('')}</div>${issueLinks}</section>`;
  }
  return {home, article, region, country, edition, continueReading};
}

module.exports = {createRenderer};
