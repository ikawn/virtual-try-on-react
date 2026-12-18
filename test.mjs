import test from 'node:test';
import assert from 'node:assert/strict';
import {createTryOnController} from './controller.mjs';
import {mirrorSessionRoute} from './session-route.mjs';
function fixture(overrides={}) {
  const calls={stops:0,disconnects:0,changes:[],reports:[]};
  const stream={getTracks:()=>[{stop:()=>calls.stops++}]};
  const live={disconnect:async()=>calls.disconnects++,set:async v=>calls.changes.push(v)};
  const video={srcObject:null,play:async()=>{}};
  const sdk={prepareMirrorRuntime:async()=>{},createMirrorClient:()=>({connect:async(s,o)=>{o.onRemoteStream(stream);return live;}})};
  const c=createTryOnController({loadSDK:async()=>sdk,getCamera:async()=>stream,video,sessionProvider:async()=>({}),report:(...x)=>calls.reports.push(x),...overrides});
  return {c,calls,video,stream,live};
}
test('normal session, duplicate start, product switch, stop and repeated cleanup',async()=>{
  const f=fixture();await f.c.start('first');await f.c.start('duplicate');await f.c.change('next');
  assert.equal(f.video.srcObject,f.stream);assert.deepEqual(f.calls.changes,[{referenceImage:'next'}]);
  await f.c.stop();await f.c.stop();assert.equal(f.calls.disconnects,1);assert.equal(f.calls.stops,1);assert.equal(f.video.srcObject,null);
});
test('camera permission resolving after cancellation never connects and stops track',async()=>{
  let resolve;const pending=new Promise(r=>resolve=r);const f=fixture({getCamera:()=>pending});
  const start=f.c.start('product');await f.c.stop();resolve(f.stream);await start;assert(f.calls.stops>=1);assert.equal(f.calls.disconnects,0);
});
test('connection failure releases camera',async()=>{
  const f=fixture({loadSDK:async()=>({prepareMirrorRuntime:async()=>{},createMirrorClient:()=>({connect:async()=>{throw Error('failed');}})})});
  await f.c.start('product');assert.equal(f.calls.stops,1);assert(f.calls.reports.some(x=>x[0]==='error'));
});
test('permission denied produces actionable error without a session',async()=>{
  const f=fixture({getCamera:async()=>{throw Error('Camera permission denied');}});await f.c.start('product');assert.equal(f.calls.disconnects,0);assert.equal(f.calls.reports.at(-1)[0],'error');
});
test('cancel during admission disconnects a late admitted session',async()=>{
  let resolve,connecting;const admitted=new Promise(r=>resolve=r), reached=new Promise(r=>connecting=r);
  const f=fixture({loadSDK:async()=>({prepareMirrorRuntime:async()=>{},createMirrorClient:()=>({connect:async()=>{connecting();return admitted;}})})});
  const start=f.c.start('product');await reached;await f.c.stop();resolve(f.live);await start;assert.equal(f.calls.disconnects,1);assert.equal(f.video.srcObject,null);
});
function response(){return {code:200,headers:{},set(k,v){this.headers[k]=v;return this;},status(v){this.code=v;return this;},json(v){this.body=v;return this;}};}
test('proxy fails closed without security dependencies',()=>assert.throws(()=>mirrorSessionRoute({apiKey:'test'})));
test('proxy rejects cross-origin request without calling provider',async()=>{
 const route=mirrorSessionRoute({apiKey:'test',allowedOrigin:'https://shop.example',authorize:async()=>({id:1}),consumeQuota:async()=>true,request:async()=>{throw Error('must not call')}});
 const r=response();await route({get:()=> 'https://bad.example'},r);assert.equal(r.code,403);
});
test('proxy preserves queued response and keeps key upstream only',async()=>{
 let sent;const payload={status:'queued',id:'example'};
 const route=mirrorSessionRoute({apiKey:'test-secret',allowedOrigin:'https://shop.example',authorize:async()=>({id:1}),consumeQuota:async()=>true,request:async(u,o)=>{sent=o;return {ok:true,status:202,json:async()=>payload};}});
 const r=response();await route({get:n=>n==='origin'?'https://shop.example':'example-key-123',body:{capability:'tryon',queue:true}},r);
 assert.equal(r.code,202);assert.deepEqual(r.body,payload);assert.equal(sent.headers.Authorization,'Bearer test-secret');assert(!JSON.stringify(r.body).includes('test-secret'));
});

test('only local messages reach the interface for start, update and stream errors',async()=>{
  const failure = new Error('private runtime details');
  const a = fixture({loadSDK:async()=>{throw failure;}});
  await a.c.start('first');
  assert.equal(a.calls.reports.at(-1)[0],'error');
  let streamError;
  const b = fixture({loadSDK:async()=>({prepareMirrorRuntime(){},createMirrorClient({onError}){
    streamError=onError;
    return {connect:async()=>({set:async()=>{throw failure;},disconnect:async()=>{}})};
  }})});
  await b.c.start('first');
  await b.c.change('next');
  assert.equal(b.calls.reports.at(-1)[0],'update-error');
  streamError(failure);
  assert.ok(b.calls.reports.some(([state])=>state==='error'));
  for (const f of [a,b]) assert.ok(!JSON.stringify(f.calls.reports).includes(failure.message));
});
