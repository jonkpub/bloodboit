// Exercise the packaged worker before WASM has warmed up, then mount the
// live inspector with the same synthetic lower legs as the platform tests.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {readdir,readFile} from 'node:fs/promises'
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {webServer} from '../../deploy/web.mjs'

const root='output/web/assets/'
const assets=await readdir(root)
const workers=assets.filter(name=>/^calf-replay-worker-.*\.js$/.test(name))
const engines=assets.filter(name=>/^humanoit-.*\.wasm$/.test(name))
assert.equal(workers.length,1,'Build the web app before running this check')
assert.equal(engines.length,1)
const wasm=await readFile(root+engines[0])
assert.ok(wasm.equals(await readFile('output/blood/humanoit.wasm')),'Rebuild the stale web engine')
const script=await build({
  stdin:{resolveDir:process.cwd(),contents:`
    export {calfFixture} from './tests/fixtures/calf.mjs'
    export {lowerLeg} from './src/extremities/lower-leg.js'
    export {mountCalfLab} from './src/app/calf-lab.js'
    export {calfReplay} from './src/dynamics/calf-solid.js'
    export {replayFit} from './src/app/calf-replay.js'
    export {buildCage} from './src/dynamics/calf-cage.js'
    export {projectCalf} from './src/dynamics/calf-projection.js'
    export {Quaternion,Vector3} from 'three'
  `},
  format:'esm',bundle:true,write:false,loader:{'.css':'empty'}
})
const css=await readFile('src/app/calf-lab.css','utf8')
const server=webServer()
server.listen(0,'127.0.0.1')
await once(server,'listening')
let browser
try{
  const {address,port}=server.address()
  const origin=`http://${address}:${port}`
  browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']})
  const page=await browser.newPage({viewport:{width:1360,height:910}})
  const errors=[],requests=[]
  page.on('pageerror',e=>errors.push(String(e)))
  await page.context().route('**/*',route=>{
    const {origin:host,pathname}=new URL(route.request().url())
    if(host===origin){
      if(pathname==='/')return route.fulfill({contentType:'text/html',
        body:`<!doctype html><style>${css}</style><dialog></dialog>`})
      if(pathname==='/lab.js')return route.fulfill({contentType:'text/javascript',body:script.outputFiles[0].text})
      if(pathname==='/output/blood/humanoit.wasm')return route.fulfill({contentType:'application/wasm',body:wasm})
      if([workers[0],engines[0]].some(name=>pathname==='/assets/'+name)){
        requests.push(pathname)
        return route.continue()
      }
    }
    errors.push(`Unexpected request: ${pathname}`)
    return route.abort()
  })
  await page.goto(origin)
  const result=await page.evaluate(async url=>{
    const {calfFixture,lowerLeg,mountCalfLab,calfReplay,replayFit,buildCage,projectCalf,Quaternion,Vector3}=await import('/lab.js')
    const {body,rest,frame}=calfFixture()
    const leg=lowerLeg(body,rest,1)
    const {shape,finish}=calfReplay(leg)
    const worker=new Worker(url,{type:'module'})
    const sent=performance.now()
    const next=()=>new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Calf worker did not answer')),30000)
      worker.onerror=event=>{clearTimeout(timer);reject(Error(event.message))}
      worker.onmessage=event=>{clearTimeout(timer);resolve(event.data)}
      worker.postMessage(shape)
    })
    let modes=0,values=0
    const timings=[]
    try{
      const first=await next()
      timings.push(performance.now()-sent)
      const expected=projectCalf(buildCage(shape),true)
      const started=performance.now()
      const second=await next()
      timings.push(performance.now()-started)
      for(const fit of [first,second]){
        if(!fit||fit.n!==expected.n||!finish(fit))throw Error('Missing fitted replay')
        if(new Set(fit.modes.map(m=>m.buffer)).size!==fit.n)throw Error('Shared transfer buffer')
        for(const [i,field] of [fit.free,...fit.modes].entries()){
          const ref=i?expected.modes[i-1]:expected.free
          if(field.constructor!==ref.constructor||field.length!==ref.length||field.some((x,k)=>x!==ref[k]))
            throw Error('Worker and main-thread fits differ')
          values+=field.length
        }
        modes+=fit.n
      }
    }finally{worker.terminate()}
    // Use the hashed worker from the web build. Record the original job
    // handlers so a late event can be delivered deterministically.
    const ActualWorker=window.Worker,jobs=[]
    let paints=0,accepted=0
    const fit=replayFit(()=>paints++)
    try{
      window.Worker=class extends ActualWorker{
        constructor(source,options){
          if(!source.pathname.endsWith('/calf-replay-worker.js'))throw Error('Unexpected worker')
          super(url,options)
          this.addEventListener('message',()=>{this.answered=true})
          jobs.push(this)
        }
        terminate(){this.closed=true;super.terminate()}
      }
      const stale=()=>{throw Error('Stale replay accepted')}
      if(!fit.start(leg,stale))throw Error('Replay failed to start')
      const late=jobs[0].onmessage
      fit.cancel()
      fit.cancel()
      const other=lowerLeg(body,rest,0)
      if(!fit.start(other,stale))throw Error('Replacement failed to start')
      const replaced=jobs[1].onerror
      await new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error('Replacement worker did not answer')),30000)
        const accept=field=>{
          clearTimeout(timer)
          if(!field||field.keys.length!==modes/2)reject(Error('Missing replacement modes'))
          else{accepted++;resolve()}
        }
        if(!fit.start(leg,accept)||!fit.start({...leg},accept)||jobs.length!==3)throw Error('Wrong replay job count')
        late({data:null})
        replaced(new Event('error',{cancelable:true}))
        if(accepted||paints||jobs[2].closed)throw Error('A stale job disturbed the current one')
      })
      jobs[2].onmessage({data:null})
      if(!jobs[2].answered||paints!==1||accepted!==1||jobs.some(job=>!job.closed))throw Error('Replay cleanup failed')
    }finally{
      fit.cancel()
      window.Worker=ActualWorker
    }
    const x=new Vector3(1,0,0)
    function sample(t){
      const lift=(1-Math.cos(.5*Math.PI*t))*.5
      frame.joints[22]=.04-.055*lift
      frame.joints[23]=.14-.035*lift
      new Quaternion().setFromAxisAngle(x,.46*lift).toArray(frame.rotations,24)
      return frame
    }
    const dialog=document.querySelector('dialog')
    dialog.showModal()
    const lab=mountCalfLab(dialog,{body,rest,side:'right',digits:{},sample})
    dialog.addEventListener('close',()=>lab.dispose(),{once:true})
    return {modes,values,paints,jobs:jobs.length,timings:timings.map(Math.round)}
  },'/assets/'+workers[0])
  assert.ok(result.modes>0&&result.values>0)
  assert.equal(result.paints,1)
  assert.equal(result.jobs,3)
  assert.ok(requests.includes('/assets/'+engines[0]))
  const numbers=page.locator('.cl-numbers')
  const reaction=()=>numbers.locator('b').nth(1).textContent()
  assert.ok(Math.abs(parseFloat(await reaction())-12)<.1)
  const seek=k=>page.getByLabel('Test frame').evaluate((e,k)=>{
    e.value=k;e.dispatchEvent(new Event('input'))
  },k)
  await seek(60)
  assert.equal(parseFloat(await reaction()),0)
  await seek(0)
  assert.ok(Math.abs(parseFloat(await reaction())-12)<.1)
  const view=async name=>{
    const button=page.locator(`[data-view="${name}"]`)
    await button.click()
    assert.equal(await button.getAttribute('aria-pressed'),'true')
  }
  for(const name of ['anatomy','delta','skin','slice'])await view(name)
  const mode=key=>page.locator(`[data-mode="${key}"]`).click()
  await mode('lift')
  assert.match(await numbers.innerText(),/Ankle moment/i)
  await mode('drive')
  assert.match(await numbers.innerText(),/Excitation/i)
  await seek(40)
  await page.getByRole('button',{name:'Play',exact:true}).click()
  await page.waitForFunction(()=>+document.querySelector('.cl-time input').value>40)
  await page.getByRole('button',{name:'Pause',exact:true}).click()
  assert.doesNotMatch(await numbers.innerText(),/NaN|Infinity/)
  assert.match(await page.locator('.cl-status').innerText(),/Force residual/)
  await page.locator('dialog').evaluate(d=>d.close())
  assert.deepEqual(errors,[])
  console.log('Calf replay and inspector passed',result)
}finally{
  await browser?.close()
  server.close()
}
