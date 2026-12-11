const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {writeLanguageAssets,allLocales:locales}=require('../build-translations.cjs');
const {prepareImages}=require('../build-images.cjs');
const root=path.resolve(__dirname,'..');
const dist=path.join(root,'dist');

test('language bundles contain only the selected locale and retain stable, content-addressed URLs',t=>{
 const fixture=fs.mkdtempSync(path.join(os.tmpdir(),'journal-language-assets-'));
 t.after(()=>fs.rmSync(fixture,{recursive:true,force:true}));
 const row=source=>[source,...locales.map(locale=>locale+': '+source)];
 fs.writeFileSync(path.join(fixture,'journal-language-data.js'),'window.JOURNAL_LANGUAGE_CATALOG='+JSON.stringify([row('About')]));
 const compiled={globalRows:[row('Example headline')],articleRows:{example:[row('A translated paragraph.')]},coverage:{example:['es','tr']}};
 const resources=writeLanguageAssets({root:fixture,dist:path.join(fixture,'dist'),compiled});
 const manifest=resources('example');
 assert.deepEqual(Object.keys(manifest.shared),locales);
 assert.deepEqual(Object.keys(manifest.article),['es','tr']);
 assert.deepEqual(manifest.coverage,['es','tr']);
 const read=url=>JSON.parse(fs.readFileSync(path.join(fixture,'dist',url)));
 for(const locale of locales){
  const index=locales.indexOf(locale)+1;
  const rows=read(manifest.shared[locale]);
  const examples=rows.filter(entry=>['About','Example headline'].includes(entry[0]));
  assert.equal(examples.length,2);
  for(const entry of examples)assert.equal(entry[index],locale+': '+entry[0]);
  for(const entry of rows)assert.equal(entry.filter(Boolean).length,2);
  assert.match(manifest.shared[locale],/^\/static\/language-[\w-]+\.[a-f0-9]{12}\.json$/);
 }
 assert.equal(read(manifest.article.es)[0][1],'es: A translated paragraph.');
 assert.equal(read(manifest.article.tr)[0][12],'tr: A translated paragraph.');
 assert.deepEqual(resources(),{shared:manifest.shared,article:{},coverage:[]});
 const repeat=writeLanguageAssets({root:fixture,dist:path.join(fixture,'dist'),compiled});
 assert.deepEqual(repeat('example'),manifest);
 compiled.globalRows[0][1]='Updated Spanish headline';
 const changed=writeLanguageAssets({root:fixture,dist:path.join(fixture,'dist'),compiled})('example');
 assert.notEqual(changed.shared.es,manifest.shared.es);
 assert.equal(changed.shared.tr,manifest.shared.tr);
 assert.equal(changed.article.es,manifest.article.es);
});

test('responsive images include lightweight thumbnail sizes while retaining dimensions and original uploads',async t=>{
 const fixture=fs.mkdtempSync(path.join(os.tmpdir(),'journal-responsive-images-'));
 t.after(()=>fs.rmSync(fixture,{recursive:true,force:true}));
 const sharp=require('sharp');
 const original=await sharp({create:{width:960,height:640,channels:3,background:'#5B2A86'}}).png().toBuffer();
 fs.mkdirSync(path.join(fixture,'media'));fs.writeFileSync(path.join(fixture,'media/example.png'),original);
 const image=await prepareImages({root:fixture,dist:path.join(fixture,'dist'),articles:[{hero_image:'/media/example.png',status:'published'}]});
 const info=image.manifest['/media/example.png'];
 assert.deepEqual(info.variants.map(item=>item.width),[240,320,480,640,800,960]);
 const markup=image('/media/example.png',{sizes:'112px'});
 assert.match(markup,/width="960" height="640"/);
 assert.match(markup,/sizes="auto, 112px"/);
 assert.match(markup,/loading="lazy"/);
 assert.match(markup,/240w/);assert.match(markup,/320w/);
 assert.match(image('/media/example.png',{priority:true}),/loading="eager" decoding="async" fetchpriority="high"/);
 assert.deepEqual(fs.readFileSync(path.join(fixture,'media/example.png')),original);
});

test('built pages keep translation catalogs out of the initial English load and reference existing immutable language bundles',()=>{
 const articles=JSON.parse(fs.readFileSync(path.join(dist,'data.js'),'utf8').replace(/^window.DEADLINE_ARTICLES=/,'').replace(/;\s*$/,''));
 const pages=['index.html','about/index.html','write/index.html','europe/index.html','spain/index.html','editions/nuance/index.html',...articles.map(article=>article.slug+'/index.html')];
 for(const name of pages){
  const html=fs.readFileSync(path.join(dist,name),'utf8');
  const scriptSources=[...html.matchAll(/<script\b[^>]*\ssrc="([^"]+)"/g)].map(match=>match[1]);
  assert(!scriptSources.some(src=>/journal-language-data|article-translations/.test(src)),name);
  const raw=html.match(/<script type="application\/json" id="journal-language-resources">([\s\S]*?)<\/script>/)?.[1];
  assert(raw,name+' translation manifest');
  const manifest=JSON.parse(raw);
  assert.deepEqual(Object.keys(manifest.shared),locales,name);
  if(articles.some(article=>name===article.slug+'/index.html'))assert.match(manifest.sourceHash,/^[a-f0-9]{64}$/,name+' source identity for safe deployment recovery');
  for(const url of [...Object.values(manifest.shared),...Object.values(manifest.article)]){
   assert.match(url,/^\/static\/[\w.-]+\.[a-f0-9]{12}\.json$/);
   assert(fs.existsSync(path.join(dist,url)),name+' '+url);
   assert(Array.isArray(JSON.parse(fs.readFileSync(path.join(dist,url)))));
  }
  assert(raw.length<4000,name+' should carry URLs, not a full translation catalog');
 }
 const home=fs.readFileSync(path.join(dist,'index.html'),'utf8');
 assert(!/<script\b[^>]*\ssrc="[^"]*world-map-data/.test(home),'the below-fold map must not compete with the cover');
 assert.match(home,/<script[^>]+id="worldMapSource"[^>]+data-src="\/static\/world-map-data\.[a-f0-9]+\.js"/);
});

test('edition covers have single intrinsic dimensions and retain their morph name',()=>{
 for(const name of ['index.html','editions/change/index.html','editions/nuance/index.html']){
  const html=fs.readFileSync(path.join(dist,name),'utf8');
  const covers=[...html.matchAll(/<img\b[^>]*class="edition-cover-image"[^>]*>/g)].map(m=>m[0]);
  assert(covers.length,name);
  for(const image of covers){
   for(const attribute of ['width','height','style'])assert.equal((image.match(new RegExp('\\s'+attribute+'="','g'))||[]).length,1,name+' '+attribute);
   assert.match(image,/view-transition-name:edition-cover-/);
   assert.match(image,/--image-ratio:/);
  }
 }
});
