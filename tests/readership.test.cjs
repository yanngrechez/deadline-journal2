const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),config=require('../content/readership.json');
const {parsePublicReadership,readershipResponse}=new Function('readershipConfig',fs.readFileSync(path.join(root,'readership-worker.js'),'utf8')+'\nreturn {parsePublicReadership,readershipResponse}')(config);
function exported(total,changes={}){
 const insight={short_id:config.insight_short_id,last_refresh:'2026-12-19T13:00:00Z',query:{source:{dateRange:{date_from:'all'},filterTestAccounts:true,series:[{event:'$pageview',math:'total'}],properties:[{key:'$current_url',operator:'regex',value:'^https?://(www\\.)?deadlinejournal\\.org/'}]}},result:[{aggregated_value:total}],...changes};
 return '<script id="posthog-exported-data" type="application/json">'+JSON.stringify(JSON.stringify({insight}))+'</script>';
}
function storage(){const map=new Map();return {async match(key){return map.get(key.url)?.clone()},async put(key,value){map.set(key.url,value.clone())}};}
const request=()=>new Request('https://deadlinejournal.org/api/readership');
test('only the approved production all-time aggregate is accepted',()=>{
 assert.equal(parsePublicReadership(exported(2499)).total,2499);
 assert.throws(()=>parsePublicReadership(exported(2500,{short_id:'wrong'})));
 assert.throws(()=>parsePublicReadership(exported(-1)));
 assert.throws(()=>parsePublicReadership(exported(null)));
 assert.throws(()=>parsePublicReadership('<html>Login</html>'));
 assert.throws(()=>parsePublicReadership(exported(2500,{query:{source:{series:[{event:'$pageview',math:'total'}],dateRange:{date_from:'-7d'},filterTestAccounts:true}}})));
});
test('an hourly refresh advances the public lower bound and ignores client query parameters',async()=>{
 const cache=storage();let total=2499,calls=0;
 const fetch=async(url,options)=>{calls++;assert.equal(url,config.source_url);assert.equal(options.headers.Accept,'*/*');assert(!options.headers.Authorization);return new Response(exported(total))};
 let response=await readershipResponse(new Request('https://deadlinejournal.org/api/readership?url=https://invalid.example'),{cache,fetch,now:10000000});
 assert.equal(response.headers.get('X-Readership-Status'),'fresh');
 assert.deepEqual(await response.json(),{page_views:2400,updated_at:'2026-12-19T13:00:00Z'});
 total=2587;
 response=await readershipResponse(request(),{cache,fetch,now:10000001});assert.equal((await response.json()).page_views,2400);assert.equal(calls,1);assert.equal(response.headers.get('X-Readership-Status'),'cached');
 response=await readershipResponse(request(),{cache,fetch,now:13600001});assert.equal((await response.json()).page_views,2500);assert.equal(calls,2);
});
test('provider outages preserve the latest verified count, with a working initial fallback',async()=>{
 const cache=storage(),fetch=async()=>new Response(exported(2710));
 await readershipResponse(request(),{cache,fetch,now:10000000});
 const failed=async()=>{throw Error('Timeout')};
 const response=await readershipResponse(request(),{cache,fetch:failed,now:13600001});assert.equal((await response.json()).page_views,2700);
 const baseline=await readershipResponse(request(),{cache:storage(),fetch:failed,now:13600001});assert.equal((await baseline.json()).page_views,2300);
 assert.equal(baseline.headers.get('Cache-Control'),'public, max-age=60');assert.equal(baseline.headers.get('X-Readership-Status'),'fallback');
});
test('the endpoint reveals only the aggregate and supports safe HTTP methods',async()=>{
 const options={cache:storage(),fetch:async()=>new Response(exported(2400)),now:10000000};
 const response=await readershipResponse(request(),options);assert.deepEqual(Object.keys(await response.json()).sort(),['page_views','updated_at']);
 const head=await readershipResponse(new Request(request(),{method:'HEAD'}),options);assert.equal(await head.text(),'');
 const blocked=await readershipResponse(new Request(request(),{method:'POST'}),{fetch:()=>{throw Error('Must not fetch')}});assert.equal(blocked.status,405);
});
