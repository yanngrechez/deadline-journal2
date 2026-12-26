const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../script.js'),'utf8');
function fixture(touch=true,reduced=true){
 class Element{
  constructor(){this.listeners={};this.attrs={};this.style={};this.dataset={};this.classes=new Set();this.clientWidth=360;this.clientHeight=180;this.scrollLeft=0;this.scrollTop=0;this.captures=new Set();this.writes=0;this.classList={add:x=>this.classes.add(x),remove:x=>this.classes.delete(x),contains:x=>this.classes.has(x),toggle:(x,on)=>on?this.classes.add(x):this.classes.delete(x)};}
  addEventListener(type,fn,options){(this.listeners[type]??=[]).push({fn,options});}
  emit(type,props={}){const e={target:this,pointerId:1,isPrimary:true,button:0,pointerType:touch?'touch':'mouse',clientX:150,clientY:100,preventDefault(){this.prevented=true},stopImmediatePropagation(){this.stopped=true},...props,type};for(const {fn}of this.listeners[type]||[])fn(e);return e;}
  setAttribute(k,v){this.attrs[k]=v;this.writes++;}getAttribute(k){return this.attrs[k]??null;}
  append(el){this.child=el;}contains(el){return el===this;}focus(){this.focused=true;}
  hasPointerCapture(id){return this.captures.has(id);}setPointerCapture(id){this.captures.add(id);}releasePointerCapture(id){this.captures.delete(id);}
 }
 const shell=new Element(),svg=new Element(),controls=new Element(),note=new Element(),tooltip=new Element(),doc=new Element(),win=new Element();
 tooltip.setAttribute('aria-hidden','true');
 const buttons=Object.fromEntries(['in','out','reset'].map(k=>[k,new Element()]));
 controls.querySelector=q=>buttons[q.match(/"(.*?)"/)[1]];
 doc.getElementById=id=>({worldMapShell:shell,worldMap:svg,mapTooltip:tooltip})[id];
 doc.querySelector=s=>s==='.map-controls'?controls:note;doc.createElement=()=>new Element();
 const frames=new Map();let sequence=0;
 const context={document:doc,window:win,motionCurve:'ease-out',matchMedia:q=>({matches:q.includes('coarse')?touch:q.includes('reduced-motion')?reduced:true,addEventListener(){}}),requestAnimationFrame:fn=>{frames.set(++sequence,fn);return sequence},cancelAnimationFrame:id=>frames.delete(id)};
 vm.runInNewContext(source.slice(source.indexOf('function initializeMapZoom(){'),source.indexOf('// One delegated tooltip')),context);
 context.initializeMapZoom();
 const zoom=kind=>controls.emit('click',{target:{closest:()=>({dataset:{mapZoom:kind}})}});
 return{shell,svg,controls,tooltip,buttons,frames,zoom,flush(){for(const [id,fn]of frames){frames.delete(id);fn()}}};
}
test('mobile gestures stay native and passive, and cancelled pans do not activate countries',()=>{
 const f=fixture();
 assert(!f.shell.classes.has('is-pan-enabled'));
 f.zoom('in');assert(!f.controls.child);
 assert(f.shell.classes.has('is-pan-enabled'));
 const left=f.shell.scrollLeft,top=f.shell.scrollTop;
 f.shell.emit('pointerdown');const move=f.shell.emit('pointermove',{clientX:50,clientY:20});
 assert.equal(f.shell.scrollLeft,left);assert.equal(f.shell.scrollTop,top);
 assert.equal(f.frames.size,0);assert.equal(f.shell.captures.size,0);assert(!move.prevented);
 assert(f.shell.listeners.pointermove[0].options.passive);
 f.shell.emit('pointercancel');assert(!f.shell.emit('click',{detail:0}).prevented);assert(f.shell.emit('click').prevented);
 f.shell.emit('pointerdown');f.shell.emit('pointerup');assert(!f.shell.emit('click').prevented);
 f.zoom('out');assert(!f.shell.classes.has('is-pan-enabled'));
});
test('mouse movements coalesce into one frame and release flushes the last position',()=>{
 const f=fixture(false);f.zoom('in');const left=f.shell.scrollLeft;
 assert(!f.shell.classes.has('is-pan-enabled'),'mouse drag must leave wheel scrolling to the page');
 f.shell.emit('pointerdown');for(let i=1;i<=120;i++)f.shell.emit('pointermove',{clientX:150-i});
 assert.equal(f.frames.size,1);assert.equal(f.shell.scrollLeft,left);
 f.flush();assert.equal(f.shell.scrollLeft,left+120);
 f.shell.emit('pointermove',{clientX:20});f.shell.emit('pointerup');
 assert.equal(f.shell.scrollLeft,left+130);assert.equal(f.frames.size,0);assert.equal(f.shell.captures.size,0);
 assert(!f.shell.classes.has('is-dragging'));assert(f.shell.emit('click').prevented);
});
test('zoom reset restores page scrolling, keyboard movement and tooltip updates stay bounded',()=>{
 const f=fixture();f.zoom('in');
 const left=f.shell.scrollLeft;assert(f.shell.emit('keydown',{key:'ArrowRight'}).prevented);assert.equal(f.shell.scrollLeft,left+60);
 const writes=f.tooltip.writes;for(let i=0;i<100;i++)f.shell.emit('scroll');assert.equal(f.tooltip.writes,writes);
 f.zoom('reset');assert(!f.shell.classes.has('is-pan-enabled'));assert(!f.shell.classes.has('is-zoomed'));
 assert.equal(f.svg.style.width,'');assert(f.buttons.out.disabled);assert(f.buttons.reset.disabled);assert(!f.controls.child);
 assert(!f.shell.emit('keydown',{key:'ArrowDown'}).prevented);
});
test('rapid map zoom starts at the displayed frame, stops on drag and respects reduced motion',()=>{
 for(const reduced of [false,true]){
  const {svg,shell,zoom,buttons}=fixture(false,reduced);
  const frames=[];
  let displayed=null;
  svg.getBoundingClientRect=()=>displayed||{width:360*(parseFloat(svg.style.width)||100)/100,left:-shell.scrollLeft,top:-shell.scrollTop};
  svg.animate=keyframes=>{
   const frame={keyframes,cancel(){this.cancelled=true;displayed=null;}};
   frames.push(frame);return frame;
  };
  zoom('in');
  assert.equal(buttons.reset.disabled,false);
  if(reduced){assert.equal(frames.length,0);continue;}
  assert.equal(frames[0].keyframes[0].transform,'translate(180px,90px) scale(0.5)');
  displayed={width:540,left:-90,top:-45};
  zoom('in');
  assert(frames[0].cancelled);
  assert.equal(frames[1].keyframes[0].transform,'translate(270px,135px) scale(0.5)');
  shell.emit('pointerdown');
  assert(frames[1].cancelled);
 }
});
test('touch CSS delegates enabled pans to the browser and leaves ordinary page scrolling available',()=>{
 const css=fs.readFileSync(require('node:path').join(__dirname,'../styles.css'),'utf8');
 assert.match(css,/\.world-map-shell\.is-pan-enabled\{[^}]*overflow:auto;touch-action:pan-x pan-y pinch-zoom;overscroll-behavior:contain/);
 assert.match(css,/\.world-map-shell\{[^}]*overflow:hidden;overscroll-behavior:auto;touch-action:pan-y pinch-zoom/);
 assert(!css.includes('.world-map-shell.is-pan-enabled{touch-action:none}'));
});
