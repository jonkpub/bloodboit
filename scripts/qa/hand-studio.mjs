// Build first with npm run build:web. Chromium loads only the local static site.
// The tests never open a character archive, start Companion or need an account.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {readFile} from 'node:fs/promises'
import {chromium} from 'playwright-core'
import {unzipSync} from 'fflate'
import {webServer} from '../../deploy/web.mjs'
import {readHand} from '../../src/hands/files.js'

const server=webServer()
server.listen(0,'127.0.0.1')
await once(server,'listening')
const origin=`http://127.0.0.1:${server.address().port}`
const errors=[],unexpected=[]
let browser
try{
  browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']})
  const context=await browser.newContext({acceptDownloads:true,viewport:{width:1380,height:900}})
  context.on('page',page=>{
    page.setDefaultTimeout(60000)
    page.on('pageerror',e=>errors.push(String(e)))
  })
  await context.route('**/*',route=>{
    const u=new URL(route.request().url())
    if(u.origin===origin&&!/^\/(character|library|packages|companion)\//.test(u.pathname))return route.continue()
    unexpected.push(u.pathname.split('/')[1])
    return route.abort()
  })
  const launcher=await context.newPage()
  await launcher.goto(origin+'/')
  const opened=context.waitForEvent('page')
  await launcher.getByRole('button',{name:'Hand Studio',exact:true}).click()
  const page=await opened
  const el=s=>page.locator(s)
  const ready=async()=>{
    await page.waitForFunction(()=>document.querySelector('.viewport')?.getAttribute('aria-busy')==='false'
      &&document.getElementById('loading')?.hidden)
    assert.equal(await el('#error').textContent(),'')
  }
  await ready()
  assert.equal(new URL(page.url()).pathname,'/hands.html')
  assert.equal(await el('#poses button').count(),8)
  assert.equal(await el('#controls input[type=range]').count(),122)
  assert.equal(await el('#hand').isVisible(),true)
  assert.match(await el('#metrics').innerText(),/mm.*triangles/)
  const download=async selector=>{
    const pending=page.waitForEvent('download')
    await el(selector).click()
    const file=await pending
    return {name:file.suggestedFilename(),buffer:await readFile(await file.path())}
  }
  await el('[data-side=left]').click()
  for(const preset of ['neutral','relaxed','open','fan','point','hold','fist','pinch']){
    await el(`[data-preset=${preset}]`).click()
    await ready()
    assert.equal(await el(`[data-preset=${preset}]`).getAttribute('aria-pressed'),'true')
    assert.match(await el('#caption').innerText(),new RegExp(preset,'i'))
  }
  await el('#search').fill('indexLength')
  await el('label[for=indexLength]+input').fill('7.5')
  await el('label[for=indexLength]+input').press('Enter')
  await ready()
  assert.equal(await el('#caption').innerText(),'Left hand · Pinch')
  await el('#undo').click()
  assert.equal(await el('#indexLength').inputValue(),'0')
  await el('#redo').click()
  await el('#search').fill('')
  await el('#landmarks').click()
  await el('[data-view=palm]').click()
  await el('#plus').click()
  await el('#hand').press('ArrowLeft')
  await el('#hand').press('Home')
  await ready()
  assert.equal(await el('#landmarks').getAttribute('aria-pressed'),'true')
  const recipe=await download('#save')
  const design=readHand(recipe.buffer)
  assert.equal(design.preset,'pinch')
  assert.equal(design.side,'left')
  assert.equal(design.controls.indexLength,7.5)
  await el('#export').click()
  await el('#name').fill('ui_hand')
  const pack=await download('#download')
  assert.equal(pack.name,'ui_hand.zip')
  const files=unzipSync(pack.buffer)
  const mesh=Buffer.from(files['bloodshot/src/examples/studies/ui_hand.glb'])
  assert.deepEqual(readHand(mesh),design)
  await el('[data-preset=fist]').click()
  await el('#file').setInputFiles({name:'ui_hand.glb',mimeType:'model/gltf-binary',buffer:mesh})
  await page.waitForFunction(()=>document.querySelector('[data-preset=pinch]').getAttribute('aria-pressed')==='true')
  await ready()
  const saved=await download('#save')
  assert.deepEqual(readHand(saved.buffer),design)
  await el('#file').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{}')})
  await el('#error').waitFor({state:'visible'})
  assert.deepEqual(readHand((await download('#save')).buffer),design)
  for(const width of [1024,840,390,320]){
    await page.setViewportSize({width,height:800})
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth))
    assert.ok(await el('#export').isVisible())
  }
  const flat=await context.newPage()
  await flat.addInitScript(()=>{
    const get=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(name,...args){
      return name==='webgl2'?null:get.call(this,name,...args)
    }
  })
  await flat.goto(origin+'/hands.html')
  await flat.waitForFunction(()=>document.querySelector('#still')?.naturalWidth===1024)
  assert.ok(await flat.locator('#still').isVisible())
  assert.ok(await flat.locator('#hand').isHidden())
  assert.deepEqual(errors,[])
  assert.deepEqual(unexpected,[])
  console.log('Hand Studio: launcher, 3D, editing, history, ZIP and GLB round trip, narrow layout and PNG fallback passed.')
}finally{
  await browser?.close()
  server.closeAllConnections()
  server.close()
}
