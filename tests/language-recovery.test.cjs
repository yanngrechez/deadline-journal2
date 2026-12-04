const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
// Exercise the actual browser loader with controlled HTTP responses, including
// the old-hashed-asset 404 readers encounter across a deployment.
const source=fs.readFileSync(path.join(__dirname,'../journal-language.js'),'utf8');
const loader=source.slice(source.indexOf('const localeLoads=new Map();'),source.indexOf('\nconst labels='));
function fixture({changed=false,status=404}={}){
 const calls=[],current={shared:{de:'/old-shared.json'},article:{de:'/article.json'},coverage:['de'],sourceHash:'same-source'},latest={shared:{de:'/new-shared.json'},article:{de:'/new-article.json'},coverage:['de'],sourceHash:changed?'new-source':'same-source'};
 const context={resources:current,languages:['en','es','fr','de'],catalog:new Map(),norm:value=>value,location:{href:'https://deadlinejournal.org/france-macron',origin:'https://deadlinejournal.org'},document:{getElementById:id=>id==='articlePage'?{}:null},URL,AbortController,setTimeout,clearTimeout};
 context.DOMParser=class{parseFromString(text){return {getElementById:id=>id==='journal-language-resources'?{textContent:text}:null}}};
 context.fetch=async (url,options)=>{
  const path=new URL(url,context.location.href).pathname;calls.push({path,options});
  if(path==='/old-shared.json')return {ok:false,status};
  if(path==='/france-macron')return {ok:true,text:async()=>JSON.stringify(latest)};
  return {ok:true,json:async()=>[[path.includes('shared')?'About':'Paragraph',null,null,'Übersetzt']]};
 };
 vm.createContext(context);vm.runInContext(loader+'\nglobalThis.load=loadLocale;',context);return {context,calls};
}
test('a removed hashed asset refreshes the manifest once and retries an unchanged article',async()=>{
 const {context,calls}=fixture();await context.load('de');
 assert.equal(calls.filter(call=>call.path==='/france-macron').length,1);
 assert.equal(calls.find(call=>call.path==='/france-macron').options.cache,'no-store');
 assert.equal(context.catalog.get('about')[3],'Übersetzt');assert.equal(context.catalog.get('paragraph')[3],'Übersetzt');
 const count=calls.length;await context.load('de');assert.equal(calls.length,count,'loaded locale is reused');
});
test('recovery cannot mix a new article revision into an already-open article',async()=>{
 const {context,calls}=fixture({changed:true});await assert.rejects(context.load('de'),/Article updated/);
 assert.equal(context.catalog.size,0);assert(!calls.some(call=>call.path==='/new-shared.json'));
});
test('non-404 failures do not refresh or loop and remain retryable',async()=>{
 const {context,calls}=fixture({status:503});await assert.rejects(context.load('de'),/could not load/);
 assert(!calls.some(call=>call.path==='/france-macron'));const count=calls.length;
 await assert.rejects(context.load('de'),/could not load/);assert(calls.length>count);
});
test('translation bundles must stay on the journal origin',async()=>{
 const {context,calls}=fixture();context.resources.shared.de='https://other.example/catalog.json';await assert.rejects(context.load('de'),/Invalid translation resource/);assert(!calls.some(call=>call.path==='/catalog.json'));
});
