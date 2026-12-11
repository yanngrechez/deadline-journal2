'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createRenderer } = require('../static-render.cjs');
const { escape } = require('../seo.cjs');
const root = path.resolve(__dirname, '..');
const context = JSON.parse(process.env.CMS_PAYLOAD).context;
if (context?.type !== 'entry' || context.name !== 'articles' ||
    !/^content\/articles\/[^/\\]+\.json$/.test(context.path)) {
  throw Error('Open a saved article entry in Pages CMS.');
}
const file = fs.realpathSync(path.join(root, context.path));
if (path.dirname(file) !== path.join(root, 'content/articles')) throw Error('Invalid entry path.');
const article = JSON.parse(fs.readFileSync(file, 'utf8'));
const renderer = createRenderer({ routes: require('../routes.js'), countries: require('../countries-data.js') });
const types = { jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', webp:'image/webp',
  gif:'image/gif', svg:'image/svg+xml', avif:'image/avif', mp4:'video/mp4', webm:'video/webm', vtt:'text/vtt' };

// Bundle the saved revision's images and video directly into its portable preview.
const body = renderer.article(article).replace(/\b(src|poster)="\/(media|assets)\/([^"]+)"/g,
  (attribute, key, directory, url) => {
    const folder = path.join(root, directory);
    const filename = fs.realpathSync(path.resolve(folder, decodeURIComponent(url.replace(/&amp;/g, '&'))));
    if (!filename.startsWith(folder + path.sep)) throw Error('Invalid article media path.');
    const mime = types[path.extname(filename).slice(1).toLowerCase()];
    if (!mime) throw Error('Unsupported article media: ' + url);
    return key + '="data:' + mime + ';base64,' + fs.readFileSync(filename).toString('base64') + '"';
  });
const policy = "default-src 'none'; style-src 'unsafe-inline'; img-src data: https:; media-src data: https:; base-uri https://deadlinejournal.org; form-action 'none'";
const html = fs.readFileSync(path.join(root, 'article.html'), 'utf8')
  .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
  .replace('<head>', '<head><meta http-equiv="Content-Security-Policy" content="' + policy + '"><base href="https://deadlinejournal.org/"><meta name="robots" content="noindex">')
  .replace('<title>Article | Deadline Journal</title>', () => '<title>Preview | ' + escape(article.title) + '</title>')
  .replace('<link rel="stylesheet" href="/styles.css">', () => '<style>' + fs.readFileSync(path.join(root, 'styles.css'), 'utf8') + '</style>')
  .replace('id="articlePage"></article>', () => 'id="articlePage">' + body + '</article>');
fs.writeFileSync('article-preview.html', html);
