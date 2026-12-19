// Published articles and unique authors come from CMS; readership is a verified
// build-time fallback that the public aggregate endpoint refreshes automatically.
function journalStats(articles, readership = require('./content/readership.json')) {
  const published = articles.filter(article => article.status === 'published' && !article.is_placeholder);
  const authors = new Set(published.map(article => String(article.author || '')
    .normalize('NFKC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('en')).filter(Boolean));
  const total = readership.last_known_total;
  if (!Number.isSafeInteger(total) || total < 0) throw new Error('Invalid readership baseline');
  return {articles:new Set(published.map(article => article.slug)).size,authors:authors.size,pageViews:Math.floor(total / 100) * 100};
}
module.exports = {journalStats};
