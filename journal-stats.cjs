// Count published work only; drafts, placeholders and upcoming issues are excluded.
function journalStats(articles, editions) {
  const published = articles.filter(article => article.status === 'published' && !article.is_placeholder);
  const authors = new Set(published.map(article => String(article.author || '')
    .normalize('NFKC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('en')).filter(Boolean));
  return {
    articles: new Set(published.map(article => article.slug)).size,
    contributors: authors.size,
    editions: editions.filter(edition => edition.status === 'published').length
  };
}
module.exports = {journalStats};
