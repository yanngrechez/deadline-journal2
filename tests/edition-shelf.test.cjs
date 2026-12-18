const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
function shelf({width=860,card=200,gap=20,count=8,reduced=false}={}){
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 const start=html.indexOf('(()=>{',html.indexOf('// Edition shelf:'));
 const source=html.slice(start,html.indexOf('// A single short count-up',start));
 const previous={handlers:{},addEventListener(type,callback){this.handlers[type]=callback}},next={handlers:{},addEventListener(type,callback){this.handlers[type]=callback}};
 const controls={hidden:true,querySelector:selector=>selector.includes('previous')?previous:next};
 const calls=[],frames=[];
 const gallery={clientWidth:width,scrollWidth:count*card+(count-1)*gap,scrollLeft:0,handlers:{},firstElementChild:{getBoundingClientRect:()=>({width:card})},addEventListener(type,callback){this.handlers[type]=callback},scrollBy(options){calls.push(options);this.scrollLeft=Math.max(0,Math.min(this.scrollWidth-this.clientWidth,this.scrollLeft+options.left));this.handlers.scroll();}};
 vm.runInNewContext(source,{document:{getElementById:()=>gallery,querySelector:()=>controls},window:{addEventListener(){}},matchMedia:()=>({matches:reduced}),getComputedStyle:()=>({columnGap:String(gap)}),requestAnimationFrame:callback=>{frames.push(callback);return frames.length}});
 return {gallery,controls,previous,next,calls,flush:()=>{while(frames.length)frames.shift()();}};
}
test('arrows advance a visible group and stop at either end',()=>{
 const s=shelf();assert.equal(s.controls.hidden,false);assert.equal(s.previous.disabled,true);assert.equal(s.next.disabled,false);
 s.next.handlers.click();s.flush();assert.equal(s.gallery.scrollLeft,880);assert.equal(s.next.disabled,true);assert.equal(s.previous.disabled,false);
 s.previous.handlers.click();s.flush();assert.equal(s.gallery.scrollLeft,0);assert.equal(s.previous.disabled,true);
});
test('mobile paging advances two covers and leaves no blank tail after the final edition',()=>{
 const s=shelf({width:302,card:142,gap:18,count:5});
 s.next.handlers.click();s.flush();assert.equal(s.gallery.scrollLeft,320);
 s.next.handlers.click();s.flush();assert.equal(s.gallery.scrollLeft,480);assert.equal(s.next.disabled,true);
});
test('native horizontal scrolling updates arrows; a shelf that fits hides them',()=>{
 const s=shelf();s.gallery.scrollLeft=200;s.gallery.handlers.scroll();s.flush();assert.equal(s.previous.disabled,false);assert.equal(s.next.disabled,false);
 assert.deepEqual(Object.keys(s.gallery.handlers),['scroll']);
 assert.equal(shelf({count:4}).controls.hidden,true);
});
test('reduced motion pages without a smooth animation',()=>{
 const s=shelf({reduced:true});s.next.handlers.click();assert.equal(s.calls[0].behavior,'auto');
});
