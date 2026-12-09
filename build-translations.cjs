'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const locales=['es','fr','de','nl','hu','pt-BR','cs','ko','uk','sr','bg','tr'];
const articleLocales=['zh-CN','fa','fa-AF','ar'];
const allLocales=[...locales,...articleLocales];
const fields=['title','dek','body','sections','hero_alt','hero_caption'];
function sorted(value){if(Array.isArray(value))return value.map(sorted);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,sorted(value[k])]));return value;}
function sourceHash(article){return crypto.createHash('sha256').update(JSON.stringify(sorted(Object.fromEntries(fields.map(k=>[k,article[k]??null]))))).digest('hex');}
// Whitespace-only CMS edits should not invalidate a reviewed translation.
function contentHash(article){
 const normalize=value=>typeof value==='string'?value.replace(/&nbsp;|\u00a0/g,' ').replace(/\s+/g,' ').replace(/>\s+</g,'><').replace(/(<(?:p|h[1-6]|li|blockquote)\b[^>]*>)\s+/gi,'$1').replace(/\s+(<\/(?:p|h[1-6]|li|blockquote)>)/gi,'$1').trim():Array.isArray(value)?value.map(normalize):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,v])=>[k,normalize(v)])):value;
 return sourceHash(normalize(article));
}
function blocks(html){return [...String(html||'').matchAll(/<(p|h[1-6]|li|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map(m=>m[2]);}
function checkHTML(source,target,label){
 const tags=s=>[...String(s||'').replace(/<(em|strong)>\s*<\/\1>/gi,'').matchAll(/<\/?([a-z][a-z0-9]*)\b[^>]*>/gi)].map(m=>m[0].replace(/\s[^>]*/,'').toLowerCase());
 // Emphasis follows translated word order; structural tags and links must remain.
 const structure=s=>tags(s).filter(tag=>!/^<\/?(?:em|strong)>$/.test(tag));
 if(JSON.stringify(structure(source))!==JSON.stringify(structure(target)))throw Error('Translation formatting mismatch: '+label);
 const stack=[];
 for(const match of String(target||'').matchAll(/<(\/?)([a-z][a-z0-9]*)\b[^>]*>/gi)){
  const tag=match[2].toLowerCase();
  if(/^(br|hr|img|input|source|wbr|area|base|col|embed|link|meta|param|track)$/.test(tag))continue;
  if(match[1]){if(stack.pop()!==tag)throw Error('Unbalanced translation HTML: '+label)}else stack.push(tag);
 }
 if(stack.length)throw Error('Unbalanced translation HTML: '+label);
 const hrefs=s=>[...String(s||'').matchAll(/\b(?:href|src)\s*=\s*(["'])(.*?)\1/gi)].map(m=>m[2]);
 if(JSON.stringify(hrefs(source))!==JSON.stringify(hrefs(target)))throw Error('Translation links changed: '+label);
 if(/<\s*(script|iframe|object)\b|\bon\w+\s*=/i.test(target||''))throw Error('Unsafe translation HTML: '+label);
 const text=value=>String(value||'').replace(/<[^>]*>/g,'').replace(/&nbsp;|&#160;|&#xA0;|\u00a0/gi,' ').trim();
 const translatedBlocks=blocks(target);
 blocks(source).forEach((value,index)=>{if(text(value)&&!text(translatedBlocks[index]))throw Error('Empty translated paragraph: '+label)});

}
function compile({root,articles,strict=false}){
 const globalRows=new Map(),articleRows={},coverage={},issues=[];
 function add(map,source,target,locale){if(!source||!String(source).trim())return;const row=map.get(source)||[source];row[allLocales.indexOf(locale)+1]=target;map.set(source,row);}
 for(const a of articles){
  const rows=new Map();coverage[a.slug]=[];
  for(const locale of [...locales,...articleLocales.filter(locale=>fs.existsSync(path.join(root,'content/translations',locale,a.slug+'.json')))]){
   const file=path.join(root,'content/translations',locale,a.slug+'.json');
   if(!fs.existsSync(file)){issues.push(`${a.slug}/${locale}: missing`);continue;}
   const t=JSON.parse(fs.readFileSync(file,'utf8'));
   if(t.sourceHash!==sourceHash(a)&&t.contentHash!==contentHash(a)){issues.push(`${a.slug}/${locale}: English source changed`);continue;}
   if(t.slug!==a.slug||t.language!==locale)throw Error('Incorrect translation identity: '+file);
   for(const key of ['title','dek','body','hero_alt','hero_caption']){
    if(a[key]&&(!t[key]||typeof t[key]!=='string'))throw Error(`Missing translation ${a.slug}/${locale}/${key}`);
    if(a[key])checkHTML(a[key],t[key],`${a.slug}/${locale}/${key}`);
   }
   if((a.sections||[]).length!==(t.sections||[]).length)throw Error('Translation section count mismatch: '+file);
   const pairs=[[a.body,t.body]];
   for(let i=0;i<(a.sections||[]).length;i++){
    const source=a.sections[i],translated=t.sections[i];
    for(const key of ['type','image','credit','video','poster','aspect_ratio','subtitles','subtitles_language'])if(JSON.stringify(source[key])!==JSON.stringify(translated[key]))throw Error(`Translation changed ${key}: ${file} section ${i}`);
    for(const key of ['body','heading','title','alt','caption'])if(source[key]){
     if(!translated[key])throw Error(`Missing section ${key}: ${file} section ${i}`);
     checkHTML(source[key],translated[key],file+' section '+i+' '+key);
     if(key==='body')pairs.push([source[key],translated[key]]);else add(rows,source[key],translated[key],locale);
    }
   }
   for(const key of ['title','dek','hero_alt','hero_caption'])add(globalRows,a[key],t[key],locale);
   for(const key of ['hero_alt','hero_caption'])add(rows,a[key],t[key],locale);
   for(const [source,target] of pairs){const from=blocks(source),to=blocks(target);if(from.length!==to.length)throw Error('Translation paragraph count mismatch: '+file);from.forEach((s,i)=>add(rows,s,to[i],locale));}
   coverage[a.slug].push(locale);
  }
  articleRows[a.slug]=[...rows.values()];
 }
 if(strict&&issues.length)throw Error('Incomplete translations:\n'+issues.join('\n'));
 return {globalRows:[...globalRows.values()],articleRows,coverage,issues};
}
// Deliver only the reader's chosen language. English HTML remains useful before
// JavaScript runs; translated search metadata is shared across every page.
function writeLanguageAssets({root,dist,compiled}){
 const context={window:{}};
 require('node:vm').runInNewContext(fs.readFileSync(path.join(root,'journal-language-data.js'),'utf8'),context,{timeout:1000});
 const sharedRows=[...(context.window.JOURNAL_LANGUAGE_CATALOG||[]),...compiled.globalRows];
 for(const [source,spanish] of Object.entries(require('./spanish-ui.cjs')))sharedRows.push([source,spanish]);
 for(const [source,french] of Object.entries(require('./french-ui.cjs')))sharedRows.push([source,null,french]);
 for(const [source,german] of Object.entries(require('./german-ui.cjs')))sharedRows.push([source,null,null,german]);
 for(const [source,dutch] of Object.entries(require('./dutch-ui.cjs')))sharedRows.push([source,null,null,null,dutch]);
 const additions=require('./article-language-ui.cjs');
 for(const [source,values] of Object.entries(additions)){const row=[source];articleLocales.forEach((locale,i)=>{row[allLocales.indexOf(locale)+1]=values[i]});sharedRows.push(row);}
 const output=path.join(dist,'static');fs.mkdirSync(output,{recursive:true});
 const write=(name,rows)=>{
  const body=JSON.stringify(rows),hash=crypto.createHash('sha256').update(body).digest('hex').slice(0,12);
  const filename=name+'.'+hash+'.json';fs.writeFileSync(path.join(output,filename),body);
  return '/static/'+filename;
 };
 // Keep the existing language-column indices so lazy and legacy catalogs use
 // the same translation lookup. Unselected languages never leave the server.
 const select=(rows,index)=>rows.filter(row=>typeof row[index]==='string'&&row[index].trim()).map(row=>{
  const selected=[row[0]];selected[index]=row[index];return selected;
 });
 const shared={},article={};
 allLocales.forEach((locale,i)=>{shared[locale]=write('language-'+locale,select(sharedRows,i+1));});
 for(const [slug,rows] of Object.entries(compiled.articleRows)){
  article[slug]={};
  for(const locale of compiled.coverage[slug]||[])article[slug][locale]=write('article-language-'+slug+'-'+locale,select(rows,allLocales.indexOf(locale)+1));
 }
 return slug=>({shared,article:article[slug]||{},coverage:compiled.coverage[slug]||[]});
}
module.exports={compile,sourceHash,contentHash,checkHTML,blocks,locales,articleLocales,allLocales,writeLanguageAssets};
