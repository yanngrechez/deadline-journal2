const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {compile,checkHTML}=require('../build-translations.cjs');
const {readArticles,valid}=require('../scripts/translate-deepl.cjs');
const root=path.resolve(__dirname,'..');
test('all published articles have complete current Spanish text, captions and unchanged reference URLs',()=>{
 const articles=readArticles(root);const result=compile({root,articles});assert(articles.length>=37);
 for(const a of articles){
  const t=JSON.parse(fs.readFileSync(path.join(root,'content/translations/es',a.slug+'.json')));
  assert(valid(a,t,'es'),a.slug);assert(result.coverage[a.slug].includes('es'),a.slug);
  for(const key of ['title','dek','body','hero_alt','hero_caption'])if(a[key])checkHTML(a[key],t[key],a.slug+' '+key);
  assert(!Object.hasOwn(t,'sources'),a.slug+' references stay in original language');
 }
});
test('every edition introduction and current global subject label is available in the Spanish bundle',()=>{
 const home=fs.readFileSync(path.join(root,'dist/index.html'),'utf8');const manifest=JSON.parse(home.match(/id="journal-language-resources">([\s\S]*?)<\/script>/)[1]);
 const rows=JSON.parse(fs.readFileSync(path.join(root,'dist',manifest.shared.es)));const normalize=s=>s.replace(/\s+/g,' ').trim().toLowerCase();const map=new Map(rows.map(r=>[normalize(r[0]),r[1]]));
 for(const f of fs.readdirSync(path.join(root,'content/editions'))){const e=JSON.parse(fs.readFileSync(path.join(root,'content/editions',f)));for(const paragraph of e.description.split(/\n\s*\n/)){const spanish=map.get(normalize(paragraph));assert(spanish,e.slug+' '+paragraph);assert.notEqual(spanish,paragraph);}}
 for(const label of ['Human Rights','Social Media'])assert(map.get(normalize(label)),label);
});
