const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const source=fs.readFileSync(path.join(__dirname,'..','analytics.js'),'utf8');

// Simulate the production hostname, recording SDK requests without sending any.
function visit(saved,privacyControl=false){
  const scripts=[],footer=[];
  const storage=new Map([['deadline-analytics-consent-v1',saved]]);
  const element=()=>({
    attrs:{},listeners:{},hidden:false,
    setAttribute(name,value){this.attrs[name]=value;},
    addEventListener(name,fn){this.listeners[name]=fn;},
    click(){this.listeners.click();},
    focus(){document.activeElement=this;},
    after(node){footer.push(node);}
  });
  const choices=['declined','accepted'].map(choice=>({...element(),dataset:{choice}}));
  const document={
    readyState:'complete',
    head:{appendChild(node){scripts.push(node.src);}},
    querySelector(selector){if(selector==='footer')return {appendChild(node){footer.push(node);}};},
    createElement(tag){
      if(tag!=='section')return element();
      return {...element(),contains:node=>choices.includes(node),
        querySelectorAll:()=>choices,
        querySelector:selector=>selector==='p'?{}:selector.includes('accepted')?choices[1]:choices[0]};
    }
  };
  vm.runInNewContext(source,{
    location:new URL('https://deadlinejournal.org/'),URL,URLSearchParams,document,
    navigator:{globalPrivacyControl:privacyControl},window:{addEventListener(){}},
    localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)}
  });
  const [toggle,panel]=footer;
  return {toggle,panel,document,scripts,decline:choices[0],accept:choices[1],storage};
}

test('new readers see no consent bar and only explicit opt-in requests analytics',()=>{
  const {toggle,panel,document,scripts,accept,decline,storage}=visit();
  assert(panel.hidden);
  assert.equal(toggle.attrs['aria-expanded'],'false');
  toggle.click();
  assert(!panel.hidden);
  assert.equal(document.activeElement,decline);
  panel.listeners.keydown({key:'Escape'});
  assert(panel.hidden);
  assert.equal(document.activeElement,toggle);
  toggle.click();
  decline.click();
  assert(panel.hidden);
  assert.equal(storage.get('deadline-analytics-consent-v1'),'declined');
  assert.equal(scripts.length,0);
  toggle.click();
  accept.click();
  assert(panel.hidden);
  assert.equal(storage.get('deadline-analytics-consent-v1'),'accepted');
  assert.equal(scripts.length,1);
});

test('saved choices remain in effect and privacy signals override prior consent',()=>{
  assert.equal(visit('accepted').scripts.length,1);
  assert.equal(visit('declined').scripts.length,0);
  const optedOut=visit('accepted',true);
  assert(optedOut.panel.hidden);
  optedOut.toggle.click();
  assert(optedOut.accept.hidden);
  assert.equal(optedOut.scripts.length,0);
});
