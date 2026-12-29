import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {eyeMotion,eyeChannels} from '../../src/portrait/eye-motion.js'
import {lashColor} from '../../src/portrait/lash-color.js'
import {lashPalette} from '../../src/app/lash-palette.js'
import {request,engine,invoke,input,output} from '../../src/blood.js'

function close(a,b,tolerance=1e-11){
  assert.equal(a.length,b.length)
  for(let i=0;i<a.length;i++)assert.ok(Math.abs(a[i]-b[i])<tolerance,`channel ${i}: ${a[i]} vs ${b[i]}`)
}

test('seeded glances, eyelid contact, cursor tracking and release follow the original clock',()=>{
  // Reference values from the Humanoit 1.4.0 generator at 60 Hz.
  const expected=new Map([
    [36,[.140812864936683,-.062634200393445,0,0,.001588739439299]],
    [137,[-.019250125211340,-.004809780643588,1,.904746652181692,.005169629131827]],
    [345,[.360271204295199,-.212661452614597,0,0,.011866273619240]],
    [546,[-.004612376730814,-.020792629745902,0,0,-.009485254040521]],
    [1366,[-.020488399357837,-.004461943332011,0,0,-.011550607196349]],
  ])
  const move=eyeMotion(188),idle=eyeMotion(188)
  let previous
  for(let i=0;i<=1366;i++){
    const frame=move(1/60,i>=313&&i<505?{x:.35,y:-.21}:null)
    if(previous)assert.equal(previous,frame)
    previous=frame
    const {x,y,blink,squeeze,pupil}=frame
    if(expected.has(i))close([x,y,blink,squeeze,pupil],expected.get(i))
    assert.equal(blink,idle(1/60).blink)
  }
})

test('eye offsets retain asymmetric lids, unbound controls and the authored pose',()=>{
  const names=['mouthOpen','eyeLookLeftL','eyeLookRightL','eyeBlinkL','eyeLookUpR','eyeCheekRaiseL','eyeLowerLidUpL']
  for(const Type of [Array,Float32Array,Float64Array]){
    const base=Type.from([.3,.2,.1,.65,.3,.4,.5])
    const before=base.slice(),apply=eyeChannels(names,base)
    const frame={x:.6,y:-.35,blink:.9,squeeze:.7}
    const changed=apply(frame)
    assert.equal(changed.constructor,Type)
    assert.equal(changed,apply(frame))
    close(changed,[.3,0,.11,.965,.3,.41764,.05196],1e-7)
    assert.deepEqual(base,before)
    assert.throws(()=>eyeChannels(names,base.slice(0,2))(frame),RangeError)
  }
})

test('gallery buffers reject malformed sizes and flip RGBA rows without changing the render target',()=>{
  assert.deepEqual(lashPalette(0),new Uint8ClampedArray())
  assert.deepEqual(lashPalette(1),Uint8ClampedArray.of(0,0,0,255))
  for(const bad of [-1,.5,Number.MAX_SAFE_INTEGER,NaN,Infinity])assert.throws(()=>lashPalette(bad),RangeError)
  close(lashColor({Melanin:.61,Redness:.78,DyeColor:[.1,.65,1]}),[.041558281144115,.002867898863359,.000172208078209])
  const {width,height}=request('digitpanel.settings')
  const pixels=Uint8Array.from({length:4*width*height},(_,i)=>i*13%251)
  const image=new Uint8ClampedArray(pixels.length)
  const before=pixels.slice()
  invoke(engine.humanoit_digit_pixels,input(Uint8Array,pixels),output(Uint8Array,image))
  assert.deepEqual(pixels,before)
  for(let i=0;i<height;i++){
    const row=4*width
    assert.deepEqual([...image.subarray(i*row,(i+1)*row)],[...before.subarray((height-i-1)*row,(height-i)*row)])
  }
  assert.throws(()=>invoke(engine.humanoit_digit_pixels,input(Uint8Array,pixels),output(Uint8Array,image,1)),RangeError)
})

async function viewport(){
  // The widget factory and stylesheet are the only browser-specific imports.
  // Exercise the real playback adapter, motion generator and WASM dispatch.
  const {outputFiles}=await build({
    entryPoints:['src/app/eye-playback.js'],write:false,bundle:true,format:'esm',loader:{'.css':'empty'},
    plugins:[{name:'viewport',setup(build){
      build.onResolve({filter:/\/blood\.js$/},()=>({path:new URL('../../src/blood.js',import.meta.url).href,external:true}))
      build.onResolve({filter:/\/ui\.js$/},()=>({path:'ui',namespace:'mock'}))
      build.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:`
        export const div=()=>({}),span=()=>({})
        export const choose=(label,choices)=>({children:choices.map(([id])=>({dataset:{id}}))})
        export const tool=(icon,label,click)=>({click})
        export function pressed(el,value){el.pressed=value}
      `}))
    }}],
  })
  return import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'))
}

test('viewport detaches pointer events, pauses nested stills and restores playback after an export error',async t=>{
  const {eyePlayback}=await viewport()
  const page=Object.assign(new EventTarget(),{hidden:false})
  const canvas=Object.assign(new EventTarget(),{getBoundingClientRect:()=>({left:0,top:0,width:100,height:100})})
  const frames=new Map(),drawn=[]
  let id=0
  const env={document:page,requestAnimationFrame:fn=>{frames.set(++id,fn);return id},cancelAnimationFrame:key=>frames.delete(key)}
  for(const [key,value] of Object.entries(env)){
    const descriptor=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{value,configurable:true})
    t.after(()=>descriptor?Object.defineProperty(globalThis,key,descriptor):Reflect.deleteProperty(globalThis,key))
  }
  const widget=eyePlayback(()=>canvas,v=>drawn.push(v?{...v}:null))
  const tick=now=>{
    assert.equal(frames.size,1)
    const [[key,callback]]=frames
    frames.delete(key)
    callback(now)
  }
  widget.set('unknown')
  assert.equal(widget.mode,'off')
  assert.equal(frames.size,0)
  widget.set('follow')
  assert.equal(widget.quick.pressed,true)
  canvas.dispatchEvent(Object.assign(new Event('pointermove'),{buttons:0,isPrimary:true,clientX:0,clientY:100}))
  for(let i=0;i<30;i++)tick(1000+i*20)
  assert.ok(drawn.at(-1).x>.6&&drawn.at(-1).y<-.4)
  await assert.rejects(widget.still(async()=>{
    assert.equal(drawn.at(-1),null)
    await widget.still(async()=>assert.equal(frames.size,0))
    assert.equal(frames.size,0)
    throw Error('synthetic export')
  }),/synthetic export/)
  tick(4000)
  page.hidden=true
  page.dispatchEvent(new Event('visibilitychange'))
  assert.equal(drawn.at(-1),null)
  assert.equal(frames.size,0)
  page.hidden=false
  page.dispatchEvent(new Event('visibilitychange'))
  tick(5000)
  widget.quick.click()
  assert.equal(widget.mode,'off')
  assert.equal(frames.size,0)
  widget.quick.click()
  assert.equal(widget.mode,'follow')
  widget.set('off')
})
