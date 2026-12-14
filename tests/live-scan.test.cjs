const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const test=require('node:test')
const source=fs.readFileSync(require('node:path').join(__dirname,'../assets/live-scan.js'),'utf8')
const hit=JSON.stringify({id:'7286819f-6c57-4503-898c-528786ad86e9',oracle:'ca16b32c-3f1e-4f8d-821a-064f922c45d8',score:.91})
function setup() {
 const feedback=[],timers=[]
 let requests=0
 const Android={hasCollector:()=>true,startLive(){},liveFeedback:v=>feedback.push(v),nextLiveFrame:()=>requests++}
 const window={Android}
 vm.runInNewContext(source,{window,Android,setTimeout:fn=>timers.push(fn)})
 const scan=window.ManaLive
 scan.start();scan.event('ready','')
 return {feedback,event:scan.event,tick:()=>timers.shift()(),requests:()=>requests}
}
test('camera without a frame keeps polling for a live image',()=>{
 const s=setup()
 s.tick()
 s.event('cv-waiting','')
 s.tick()
 assert.equal(s.requests(),2)
 assert.deepEqual(s.feedback,[])
})
test('confirms just once when the same card remains; allows explicit new copy',()=>{
 const s=setup()
 s.event('cv-result',hit)
 assert.deepEqual(s.feedback,[])
 for(let i=0;i<5;i++)s.event('cv-result',hit)
 assert.deepEqual(s.feedback,['+Carta reconhecida · 1 na sessão'])
 s.event('rearm','')
 s.event('cv-result',hit)
 s.event('cv-result',hit)
 assert.deepEqual(s.feedback,['+Carta reconhecida · 1 na sessão','+Carta reconhecida · 2 na sessão'])
})
test('moving the camera away before confirmation cannot admit a single hit',()=>{
 const s=setup()
 s.event('cv-result',hit)
 s.event('cv-waiting','')
 s.event('cv-result',hit)
 assert.deepEqual(s.feedback,[])
 s.event('cv-result',hit)
 assert.deepEqual(s.feedback,['+Carta reconhecida · 1 na sessão'])
})
