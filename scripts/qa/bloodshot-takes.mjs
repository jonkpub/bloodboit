// Exercise the actual take panel, Web Audio decoder, Blood WASM encoder,
// consent dialog and ZIP download with entirely synthetic recordings.
// Stub storage, live camera capture and the character rig at module boundaries.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {unzipSync,strFromU8} from 'fflate'
import {shotBundle} from '../../src/bloodshot.js'
import {performanceGlb,testRecording} from '../../tests/fixtures/bloodshot.mjs'

function voicePack(wav){
  const header=Buffer.alloc(16),names=Buffer.from('["jawOpen"]')
  header.write('UHV1')
  header.writeUInt32LE(32000,4)
  header.writeUInt32LE(names.length,8)
  header.writeUInt32LE(1,12)
  const curves=Buffer.alloc(200)
  curves.writeUInt16LE(65535,100)
  return Buffer.concat([header,names,curves,wav])
}

const script=await build({
  stdin:{resolveDir:process.cwd(),contents:`export {voiceLibrary} from './src/app/voice-panel.js'`},
  define:{'import.meta.env.MODE':'"web"'},external:['*/storage.js','*/rig/local.js','*/face-capture.js'],
  format:'esm',bundle:true,write:false,loader:{'.css':'empty'}
})
const glb=await performanceGlb()
const wav=unzipSync(shotBundle(glb,'take',null,testRecording()))['bloodshot/src/examples/studies/take.wav']
const pack=voicePack(wav)
const curves=Buffer.from('time,jawOpen\r\n'+Array.from({length:61},(_,i)=>[i/30,i===30?1:0].join(',')).join('\r\n')+'\r\n')
const wasm=await readFile('output/blood/humanoit.wasm')
const browser=await chromium.launch({headless:true})
try{
  const page=await browser.newPage({acceptDownloads:true})
  const errors=[],unexpected=[],requested=[],downloads=[]
  page.on('download',file=>downloads.push(file.suggestedFilename()))
  page.setDefaultTimeout(15000)
  page.on('pageerror',e=>errors.push(String(e)))
  const js=body=>({body,contentType:'text/javascript'})
  const assets={
    '/':{body:'<title>Takes</title><main></main>',contentType:'text/html'},
    '/panel.js':js(script.outputFiles[0].text),
    '/output/blood/humanoit.wasm':{body:wasm,contentType:'application/wasm'},
    '/take':{body:pack},'/face':{body:curves},'/model':{body:Buffer.from(glb)},
    '/face-capture.js':js(`export function faceCapture(){throw Error('Unexpected capture')}`),
    '/storage.js':js(`export function saveAsset(){throw Error('Unexpected write')}
      export async function getAsset(id){return (await fetch(id[0]==='a'?'/take':'/face')).arrayBuffer()}`),
    '/rig/local.js':js(`async function rig(ctx,name,clip){
      if(clip.length!==2||clip.sampler()(1).raw[0]<.99)throw Error('Unexpected baked curves')
      return new Uint8Array(await (await fetch('/model')).arrayBuffer())
    }
    export {rig as exportVoice,rig as exportPerformance}`)
  }
  await page.route('**/*',route=>{
    const url=new URL(route.request().url())
    const asset=url.origin==='https://editor.test'&&assets[url.pathname]
    if(['/take','/face'].includes(url.pathname))requested.push(url.pathname)
    if(asset)return route.fulfill(asset)
    unexpected.push(url.pathname)
    return route.abort()
  })
  await page.goto('https://editor.test/')
  async function mount(face,duration=2){
    await page.evaluate(async({face,duration})=>{
      const {voiceLibrary}=await import('/panel.js')
      const id=(face?'b':'a').repeat(64)
      const item={id,duration,peaks:Array(96).fill(10),name:face?'Move.csv':'Talk.wav'}
      const ctx={
        s:{look:face?{}:{hair:'studio',groom:{cut:'custom',strandOnly:true}},attachments:{[(face?'performance_':'voice_')+id]:item}},
        stage:{figure:{}},body:{head:{rawControls:['jawOpen']}},runtime:{root:{}},
        task:(_,run)=>run(),eyes:{still:run=>run()},motion:{stop(){}}
      }
      const area=document.querySelector('main')
      area.replaceChildren()
      voiceLibrary(ctx).panel(area,{})
    },{face,duration})
  }
  const action=page.getByRole('button',{name:'Export Bloodshot film + WAV'})
  await mount(false,181)
  assert.ok(await action.isDisabled())
  await mount(false)
  await action.click()
  const cancel=async()=>{
    await page.getByRole('button',{name:'Cancel'}).click()
    await page.getByRole('dialog').waitFor({state:'detached'})
    assert.equal(requested.length,0,'Consent must precede reading any recording')
    assert.equal(downloads.length,0)
  }
  await cancel()
  const accept=page.getByRole('button',{name:'I agree and download'})
  await action.click()
  await accept.click()
  await page.getByRole('dialog',{name:'Portrait hair terms'}).waitFor()
  await cancel()
  async function save(button,agreement){
    const pending=page.waitForEvent('download')
    await button.click()
    if(agreement)await accept.click()
    const download=await pending
    const id=download.suggestedFilename().replace(/\.zip$/,'')
    const files=unzipSync(await readFile(await download.path()))
    const stem='bloodshot/src/examples/studies/'+id
    assert.deepEqual(Buffer.from(files[stem+'.glb']),Buffer.from(glb))
    return {files,stem,source:strFromU8(files[stem+'.blood'])}
  }
  const voice=await save(action,true)
  assert.match(strFromU8(voice.files['bloodshot/TERMS.txt']),/Epic Games/)
  assert.match(strFromU8(voice.files['bloodshot/TERMS.txt']),/Internal noncommercial research only/)
  assert.match(voice.source,/name: "voice", domain: \.Audio, initial: true/)
  assert.deepEqual(voice.files[voice.stem+'.wav'],wav)
  await mount(true)
  const face=await save(page.getByRole('button',{name:'Export Bloodshot film',exact:true}),false)
  assert.equal(face.files[face.stem+'.wav'],undefined)
  assert.match(face.source,/name: "voice", domain: \.Audio, initial: false/)
  assert.deepEqual(requested,['/take','/face'])
  assert.equal(downloads.length,2)
  assert.deepEqual(errors,[])
  assert.deepEqual(unexpected,[])
  console.log('Bloodshot takes: consent, duration limit, Web Audio, 96,000 stereo frames and silent face export passed.')
}finally{
  await browser.close()
}
