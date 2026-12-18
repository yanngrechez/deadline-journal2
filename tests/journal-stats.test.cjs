const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {journalStats}=require('../journal-stats.cjs');
const root=path.resolve(__dirname,'..');

test('totals exclude drafts, placeholder stories and upcoming editions, and deduplicate authors',()=>{
 const articles=[
  {slug:'one',author:'  Alex  Smith ',status:'published'},
  {slug:'two',author:'ALEX SMITH',status:'published'},
  {slug:'three',author:'Sam',status:'published'},
  {slug:'draft',author:'Draft author',status:'draft'},
  {slug:'placeholder',author:'Placeholder author',status:'published',is_placeholder:true}
 ];
 const editions=[{status:'published'},{status:'coming-soon'},{status:'draft'}];
 assert.deepEqual(journalStats(articles,editions),{articles:3,contributors:2,editions:1});
 assert.deepEqual(journalStats([...articles,{slug:'four',author:'New contributor',status:'published'}],[...editions,{status:'published'}]),{articles:4,contributors:3,editions:2});
});

test('homepage contains final accurate totals below the map before Worth reading',()=>{
 const read=folder=>fs.readdirSync(path.join(root,folder)).filter(f=>f.endsWith('.json')).map(f=>JSON.parse(fs.readFileSync(path.join(root,folder,f))));
 const totals=journalStats(read('content/articles'),read('content/editions'));
 const html=fs.readFileSync(path.join(root,'dist/index.html'),'utf8');
 assert(html.indexOf('id="journalStats"')>html.indexOf('id="worldMapShell"'));
 assert(html.indexOf('id="journalStats"')<html.indexOf('id="worthReadingSection"'));
 for(const count of Object.values(totals))assert(html.includes(`data-count="${count}" translate="no" aria-hidden="true">${count}</span><span class="visually-hidden" translate="no">${count}</span>`));
});

function animation(reduced=false){
 const source=fs.readFileSync(path.join(root,'index.html'),'utf8').split('// A single short count-up when the totals enter view; final totals remain in the')[1].split('</script>')[0];
 const numbers=[36,29,4].map(n=>({dataset:{count:String(n)},textContent:String(n)}));
 const frames=new Map();let sequence=0,intersect;
 const motion={matches:reduced,addEventListener(){}};
 const context={document:{hidden:false,getElementById:()=>({querySelectorAll:()=>numbers}),addEventListener(){}},window:{IntersectionObserver:true,addEventListener(){}},matchMedia:()=>motion,IntersectionObserver:class{constructor(callback){intersect=callback}observe(){}disconnect(){}},requestAnimationFrame:callback=>{frames.set(++sequence,callback);return sequence},cancelAnimationFrame:id=>frames.delete(id)};
 vm.runInNewContext(source,context);
 return {numbers,frames,enter:()=>intersect([{isIntersecting:true}]),step:time=>{const callbacks=[...frames.values()];frames.clear();callbacks.forEach(callback=>callback(time));}};
}
test('count-up runs only on entry, progresses to the true totals and does not repeat on scrolling',()=>{
 const a=animation();assert.deepEqual(a.numbers.map(x=>x.textContent),['36','29','4']);assert.equal(a.frames.size,0);
 a.enter();a.step(0);assert.deepEqual(a.numbers.map(x=>x.textContent),['0','0','0']);
 a.step(475);assert(Number(a.numbers[0].textContent)>0&&Number(a.numbers[0].textContent)<36);
 a.step(950);assert.deepEqual(a.numbers.map(x=>x.textContent),['36','29','4']);assert.equal(a.frames.size,0);
 a.enter();assert.equal(a.frames.size,0);
});
test('reduced motion presents the final totals immediately without scheduling animation',()=>{
 const a=animation(true);assert.deepEqual(a.numbers.map(x=>x.textContent),['36','29','4']);assert.equal(a.frames.size,0);
});
