const test=require('node:test'),assert=require('node:assert/strict');
const {validState,flagLayout}=require('../transition-boot.js');
const countries=require('../countries-data.js');
const now=Date.now();
const state={kind:'region',name:'Europe',path:'/europe',time:now,flags:['/flags/es.svg','/flags/tr.svg']};
test('only a fresh matching route with local flag assets can restore a transition',()=>{
 assert(validState(state,'/europe',now));
 for(const patch of [{time:now-30001},{time:now+1},{time:NaN},{kind:'article'},{name:''},{name:'x'.repeat(161)},{flags:['https://example.com/tracking.svg']},{flags:['/flags/../media/a.svg']}])assert(!validState({...state,...patch},'/europe',now));
 assert(!validState(state,'/americas',now));
 assert(!validState(null,'/europe',now));
});
test('every regional flag fits on a balanced frame at desktop and phone widths',()=>{
 for(const region of new Set(countries.map(c=>c.region))){
  const n=countries.filter(c=>c.region===region).length;
  for(const [width,height] of [[760,220],[362,170],[292,170]]){
   const {positions,gap}=flagLayout(n,width,height);
   assert.equal(positions.length,n,region);
   assert.equal(new Set(positions.map(p=>p.join(','))).size,n,region);
   for(const [x,y] of positions){assert(x>=0&&x<=width&&y>=0&&y<=height);assert(x===0||x===width||y===0||y===height);}
   if(n>=4)for(const corner of [[0,0],[width,0],[width,height],[0,height]])assert(positions.some(p=>p[0]===corner[0]&&p[1]===corner[1]));
   const flagWidth=Math.min(width<400?19:28,gap*.58);
   assert(flagWidth<gap);
  }
 }
 assert.deepEqual(flagLayout(0,760,220),{positions:[],gap:0});
 assert(countries.find(c=>c.code==='TR').region==='Europe');
});
test('the cached flag sheet contains the correct high-resolution country tiles',async()=>{
 const fs=require('node:fs'),path=require('node:path'),sharp=require('sharp');
 const root=path.resolve(__dirname,'..'),boot=fs.readFileSync(path.join(root,'dist/transition-boot.js'),'utf8');
 const sprite=boot.match(/\/static\/transition-flags\.[a-f0-9]+\.webp/)[0];
 for(const code of ['tr','de','jp','es']){
  const expected=await sharp(path.join(root,'node_modules/flag-icons/flags/4x3',code+'.svg')).resize(56,40,{fit:'fill'}).ensureAlpha().raw().toBuffer();
  const actual=await sharp(path.join(root,'dist',sprite)).extract({left:(code.charCodeAt(0)-97)*56,top:(code.charCodeAt(1)-97)*40,width:56,height:40}).ensureAlpha().raw().toBuffer();
  assert.deepEqual(actual,expected,code);
 }
});

const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');

test('only country and region pages block first paint for the title handoff',()=>{
 for(const route of ['europe','spain','beyond-borders','about','write','editions/nuance']){
  const html=read('dist/'+route+'/index.html');
  const restore=['europe','spain','beyond-borders'].includes(route);
  const scripts=html.match(/<script[^>]+src="\/static\/transition-boot\.[^"]+\.js">/g);
  assert.equal(scripts?.length,1,route);
  assert.equal(scripts[0].includes('defer'),!restore,route);
  if(restore)assert(html.includes('<link rel="preload" as="script" href="'+scripts[0].split('"')[1]+'">'));
 }
});

test('the first frame consumes a matching handoff once and never replays on history or reduced motion',()=>{
 const source=read('transition-boot.js');
 function boot({type='navigate',reduced=false,blocked=false}={}){
  const key='deadline-page-transition';
  const storage=new Map([[key,JSON.stringify({...state,time:Date.now(),flags:[]})]]);
  const frames=[];
  const context={
   innerWidth:375,innerHeight:790,addEventListener(){},matchMedia:()=>({matches:reduced}),
   location:{pathname:'/europe',search:'',hash:''},
   sessionStorage:{getItem:k=>{if(blocked)throw Error('disabled');return storage.get(k)},removeItem:k=>storage.delete(k)},
   performance:{getEntriesByType:()=>[{type}]},
   document:{
    body:{appendChild:layer=>frames.push(layer)},
    createElement:()=>({firstElementChild:{style:{}},style:{},dataset:{},setAttribute(){},appendChild(){},remove(){frames.pop()}})
   },
   window:{setTimeout:cb=>{context.expire=cb}}
  };
  const run=()=>vm.runInNewContext(source,context);
  run();
  return {run,storage,frames,context};
 }
 const {frames,run,context,storage}=boot();
 assert.equal(frames.length,1);assert.equal(storage.size,0);
 assert.equal(frames[0].firstElementChild.style.opacity,'1');
 context.expire();assert.equal(frames.length,0);run();assert.equal(frames.length,0);
 for(const options of [{type:'back_forward'},{type:'reload'},{reduced:true},{blocked:true}])assert.equal(boot(options).frames.length,0);
});

test('SVG links resolve normally, and double taps commit just one clean navigation',async()=>{
 const source=read('script.js');
 const assigned=[],animations=[],hints=[],saved=[];
 const context={
  URL,location:{href:'https://deadlinejournal.org/',origin:'https://deadlinejournal.org',pathname:'/',search:'',assign:url=>assigned.push(url)},
  sessionStorage:{setItem:(key,raw)=>saved.push(JSON.parse(raw))},
  document:{createElement:()=>({}),head:{appendChild:hint=>hints.push(hint)},body:{classList:{add(){}}}},
  matchMedia:()=>({matches:false}),Element:{prototype:{animate(){}}},
  navigator:{connection:{saveData:false}},innerWidth:1280,innerHeight:740,
  DeadlineRoutes:require('../routes.js'),articles:[],countries,clearTimeout(){},setTimeout(){}
 };
 const part={offsetWidth:640,animate(){
  const animation={finished:Promise.resolve(),cancel(){}};
  animations.push(animation);return animation;
 }};
 context.window={createDeadlineTitle:()=>({word:part,backdrop:part,flagFrame:part})};
 vm.runInNewContext(source.slice(source.indexOf('const pageTransitionKey='),source.indexOf('function textBounds(')),context);
 const link={href:{baseVal:'/europe'},getAttribute:key=>key==='href'?'/europe':null,hasAttribute:()=>false,closest:()=>true};
 const url=context.localDestination(link);
 const route=context.transitionDestination(url);
 assert.equal(route.name,'Europe');
 for(let i=0;i<2;i++)context.startPageTransition({clientX:200,clientY:120,preventDefault(){}},link,route);
 await Promise.resolve();
 assert.equal(animations.length,3);
 assert.deepEqual(assigned,['https://deadlinejournal.org/europe']);
 assert.equal(hints.length,1);assert.equal(saved[0].flags.length,countries.filter(c=>c.region==='Europe').length);
});
