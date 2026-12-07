const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {compile,sourceHash,contentHash,locales,articleLocales,allLocales,writeLanguageAssets,checkHTML}=require('../build-translations.cjs');
const root=path.resolve(__dirname,'..');
const assignments={
 'spain-elections':'es','south-korea-nuclear-weapons':'ko','ukraine-land-swap':'uk','hungary-roma':'hu','china-west':'zh-CN','iran-sanctions':'fa','afghanistan-hazara':'fa-AF','syria-refugees':'ar'
};
test('each geographic Nuance article has a complete current translation in its country language',()=>{
 const articles=fs.readdirSync(path.join(root,'content/articles')).map(f=>JSON.parse(fs.readFileSync(path.join(root,'content/articles',f)))).filter(a=>a.edition==='nuance'&&a.status==='published');
 const result=compile({root,articles});
 for(const a of articles){
  if(a.slug==='human-rights')continue; // Global subject, without a single country language.
  const locale=assignments[a.slug];assert(locale,'Explicit country-language choice for '+a.slug);
  assert(result.coverage[a.slug].includes(locale),a.slug+' complete current '+locale);
  const t=JSON.parse(fs.readFileSync(path.join(root,'content/translations',locale,a.slug+'.json')));
  for(const key of ['title','dek','body'])assert.notEqual(t[key],a[key],a.slug+' '+key);
  const texts=[[a.body,t.body],...(a.sections||[]).filter(s=>s.type==='text').map((s,i)=>[s.body,t.sections.filter(s=>s.type==='text')[i].body])];
  for(const [original,translated]of texts)checkHTML(original,translated,a.slug+'/'+locale);
 }
});
test('new article-only languages preserve existing columns and do not demand site-wide backfills',t=>{
 const fixture=fs.mkdtempSync(path.join(os.tmpdir(),'journal-native-language-'));t.after(()=>fs.rmSync(fixture,{recursive:true,force:true}));
 assert.equal(locales.indexOf('tr'),11);assert.deepEqual(allLocales.slice(0,12),locales);
 const a={slug:'sample',title:'A title',body:'<p>A paragraph with <a href="https://example.org">a source</a>.</p>',sections:[]};
 const tFile={slug:a.slug,language:'fa',sourceHash:sourceHash(a),contentHash:contentHash(a),title:'یک عنوان',body:'<p>یک پاراگراف با <a href="https://example.org">منبع</a>.</p>',sections:[]};
 fs.mkdirSync(path.join(fixture,'content/translations/fa'),{recursive:true});fs.writeFileSync(path.join(fixture,'content/translations/fa/sample.json'),JSON.stringify(tFile));
 const result=compile({root:fixture,articles:[a]});assert.deepEqual(result.coverage.sample,['fa']);assert.equal(result.issues.length,locales.length);
 fs.copyFileSync(path.join(root,'journal-language-data.js'),path.join(fixture,'journal-language-data.js'));
 const resource=writeLanguageAssets({root:fixture,dist:path.join(fixture,'dist'),compiled:result})('sample');
 assert.deepEqual(Object.keys(resource.shared),allLocales);assert(resource.article.fa);assert(!resource.article.ar);
 const rows=JSON.parse(fs.readFileSync(path.join(fixture,'dist',resource.article.fa)));assert(rows.some(row=>row[allLocales.indexOf('fa')+1]===tFile.body.slice(3,-4)));
 assert.equal(articleLocales.length,4);
});
