const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {journalStats}=require('../journal-stats.cjs');
const root=path.resolve(__dirname,'..');

test('totals exclude drafts and placeholders, deduplicate authors and round verified readership down',()=>{
 const articles=[
  {slug:'one',author:'  Alex  Smith ',status:'published'},
  {slug:'two',author:'ALEX SMITH',status:'published'},
  {slug:'three',author:'Sam',status:'published'},
  {slug:'draft',author:'Draft author',status:'draft'},
  {slug:'placeholder',author:'Placeholder author',status:'published',is_placeholder:true}
 ];
 const readership={last_known_total:2399};
 assert.deepEqual(journalStats(articles,readership),{articles:3,authors:2,pageViews:2300});
 assert.deepEqual(journalStats([...articles,{slug:'four',author:'New author',status:'published'}],{last_known_total:2456}),{articles:4,authors:3,pageViews:2400});
});

test('homepage contains final accurate totals below the map before Worth reading',()=>{
 const read=folder=>fs.readdirSync(path.join(root,folder)).filter(f=>f.endsWith('.json')).map(f=>JSON.parse(fs.readFileSync(path.join(root,folder,f))));
 const totals=journalStats(read('content/articles'));
 const html=fs.readFileSync(path.join(root,'dist/index.html'),'utf8');
 assert(html.indexOf('id="journalStats"')>html.indexOf('id="worldMapShell"'));
 assert(html.indexOf('id="journalStats"')<html.indexOf('id="worthReadingSection"'));
 for(const count of Object.values(totals))assert(html.includes(`data-count="${count}"`));
 assert(html.includes('>Articles</dt>'));assert(html.includes('>Authors</dt>'));assert(html.includes('>Page views</dt>'));
 assert(html.replace(/<\/?em>/g,'').includes('Local Voices, Global Audience'));assert(!html.includes('The journal, in numbers'));
 assert(html.includes('data-page-views-label translate="no">2,300+</span>'));
});

function animation(reduced=false,withViews=false,newTotal=2400){
 const source=fs.readFileSync(path.join(root,'index.html'),'utf8').split('// A single short count-up when the totals enter view; final totals remain in the')[1].split('</script>')[0];
 const classes=()=>{const values=new Set();return {add:(...names)=>names.forEach(n=>values.add(n)),remove:(...names)=>names.forEach(n=>values.delete(n)),toggle:(name,on)=>on?values.add(name):values.delete(name),contains:name=>values.has(name)}};
 const cards=[0,1,2].map(()=>({classList:classes()}));
 const row={classList:classes()};
 const numbers=[37,29,2300].map((n,index)=>({dataset:{count:String(n)},textContent:String(n),closest:()=>cards[index]}));
 const accessible={textContent:'2,300+'};
 numbers[2].textContent='2,300';
 row.querySelectorAll=()=>numbers;
 row.querySelector=selector=>withViews?(selector==='[data-page-views]'?numbers[2]:accessible):null;
 const frames=new Map();let sequence=0,intersect,prefetch,fetchOptions;
 const motion={matches:reduced,addEventListener(){}};
 const context={AbortSignal,fetch:async(url,options)=>{assert.equal(url,'/api/readership');fetchOptions=options;return {ok:true,json:async()=>({page_views:newTotal})}},document:{hidden:false,getElementById:()=>row,addEventListener(){}},window:{IntersectionObserver:true,addEventListener(){}},matchMedia:()=>motion,IntersectionObserver:class{constructor(callback,options){if(options?.rootMargin)prefetch=callback;else intersect=callback}observe(){}disconnect(){}},requestAnimationFrame:callback=>{frames.set(++sequence,callback);return sequence},cancelAnimationFrame:id=>frames.delete(id)};
 vm.runInNewContext(source,context);
 return {numbers,cards,row,frames,accessible,refresh:async()=>{prefetch([{isIntersecting:true}]);await new Promise(setImmediate);return fetchOptions},enter:()=>intersect([{isIntersecting:true}]),step:time=>{const callbacks=[...frames.values()];frames.clear();callbacks.forEach(callback=>callback(time));}};
}
test('totals build individually in order and do not replay when scrolling back',()=>{
 const a=animation();const values=()=>a.numbers.map(x=>x.textContent);
 assert.deepEqual(values(),['37','29','2,300']);assert.equal(a.frames.size,0);
 a.enter();a.step(0);assert.deepEqual(values(),['0','0','0']);
 a.step(600);assert(Number(values()[0])>0&&Number(values()[0])<37);assert.deepEqual(values().slice(1),['0','0']);
 assert(a.cards[0].classList.contains('is-active'));assert(!a.cards[1].classList.contains('is-active'));
 a.step(1200);assert.deepEqual(values(),['37','0','0']);assert(a.cards[0].classList.contains('is-complete'));
 a.step(1800);assert.equal(values()[0],'37');assert(Number(values()[1])>0&&Number(values()[1])<29);assert.equal(values()[2],'0');
 a.step(2420);assert.deepEqual(values(),['37','29','0']);
 a.step(2700);assert.equal(values()[0],'37');assert.equal(values()[1],'29');assert(Number(values()[2].replace(/,/g,''))>0&&Number(values()[2].replace(/,/g,''))<2300);
 a.step(3390);assert.deepEqual(values(),['37','29','2,300']);assert.equal(a.frames.size,0);assert(!a.row.classList.contains('is-counting'));
 a.enter();assert.equal(a.frames.size,0);
});
test('reduced motion presents the final totals immediately without scheduling animation',()=>{
 const a=animation(true);assert.deepEqual(a.numbers.map(x=>x.textContent),['37','29','2,300']);assert.equal(a.frames.size,0);
});

test('automatic readership refresh updates both the animated target and accessible total',async()=>{
 const a=animation(false,true);const options=await a.refresh();assert.equal(options.credentials,'omit');
 assert.equal(a.numbers[2].dataset.count,'2400');assert.equal(a.numbers[2].textContent,'2,400');assert.equal(a.accessible.textContent,'2,400+');
 a.enter();a.step(0);a.step(3390);assert.equal(a.numbers[2].textContent,'2,400');
 const growing=animation(false,true,10000);
 growing.enter();growing.step(0);growing.step(2700);await growing.refresh();growing.step(3390);
 assert.equal(growing.numbers[2].textContent,'10,000');assert.equal(growing.accessible.textContent,'10,000+');
 const bad=animation(false,true,2451);await bad.refresh();assert.equal(bad.numbers[2].dataset.count,'2300');
});
