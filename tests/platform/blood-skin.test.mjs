// Original procedural inputs. No skin pack, scanned mesh or portrait needed.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {engine,input,invoke,output,request} from '../../src/blood.js'
import {bodyPatchMap} from '../../src/skin/body-variation.js'
import {reliefTile} from '../../src/skin/relief-tile.js'
import {integrateProfile} from '../../src/skin/diffusion.js'
import {skinControls,skinDefaults,readSkin,applyFinish} from '../../src/skin/parameters.js'
import {toneSwatch,estimateTone,matchTone,restSwatch} from '../../src/skin/tone.js'
import {skinValues,readSkinFile} from '../../src/skin/file.js'
import {mapSize,packFaceMap,unpackFaceMap} from '../../src/skin/face-map.js'
import {packSample} from '../../src/skin/library.js'
import {bindSkinActions} from '../../src/skin/motion.js'
import {posedMaps} from '../../src/studio/posed-maps.js'

const cli=fileURLToPath(new URL('../../output/humanoit'+(process.platform==='win32'?'.exe':''),import.meta.url))
function both(op,fields={}){
  const result=request('skin.'+op,fields)
  const text=execFileSync(cli,['invoke','skin.'+op],{input:JSON.stringify(fields),encoding:'utf8',maxBuffer:2500000})
  assert.deepEqual(JSON.parse(text),result)
  return result
}
const digest=data=>createHash('sha256').update(data).digest('hex')

test('the editor and CLI agree on settings, omitted controls and custom tones',()=>{
  const {groups}=both('schema')
  assert.equal(groups.length,13)
  const values=Object.fromEntries(skinControls.map(({id,min,max},i)=>[id,i%2?min-11:max+3]))
  values.skinSpeckSeed=42.5
  values.skinSpeckHue=null
  const settings=readSkin(values)
  assert.deepEqual(both('read',values),settings)
  assert.equal(settings.skinSpeckSeed,43)
  assert.equal(settings.skinSpeckHue,skinDefaults.skinSpeckHue)
  const look={skinSpeckHue:141,skinMelanin:50}
  applyFinish(look,'Weathered')
  assert.equal(look.skinSpeckHue,141)
  assert.equal(look.skinMelanin,50)
  assert.equal(look.skinDry,65)
  assert.equal(toneSwatch(.51,.4),'#c88e6c')
  assert.deepEqual(both('estimate',{target:'#c7b189'}),estimateTone('#c7b189'))
  const s={...skinDefaults,skinPheo:42,skinMelanin:13,skinOxygen:64,skinSaturation:118}
  assert.equal(restSwatch('#d8c39c',s),'#c9ad76')
  const fit=matchTone('#c7b189',s)
  assert.equal(fit.base,'#f0c6ae')
  assert.equal(fit.swatch,'#e1ae87')
  assert.throws(()=>toneSwatch(NaN,0))
  assert.throws(()=>estimateTone('red'))
})

test('skin envelopes keep editable maps and exclude references and inspection state',()=>{
  const bytes=Uint8Array.from({length:mapSize*mapSize*3},(_,i)=>(i*41+i%19)&255)
  const faceMap=packFaceMap(bytes)
  assert.equal(faceMap,Buffer.from(bytes).toString('base64'))
  assert.deepEqual(unpackFaceMap(faceMap),bytes)
  const look={skin:'#efa644',skinMotion:false,skinMotionColor:205,skinLocalEyeLTone:-45,faceMap,
    faceFidelity:true,reference:'unrelated',skinMotionDiagnostic:3}
  const skin=skinValues(look)
  assert.deepEqual(skin,both('capture',{skin:look,library:[]}))
  assert.equal(skin.skinMotionColor,200)
  for(const id of ['faceFidelity','reference','skinMotionDiagnostic','lipMap'])assert.ok(!(id in skin))
  for(const format of ['humanoit-skin-1','forma-skin-1']){
    assert.deepEqual(readSkinFile({format,skin}),skin)
    assert.deepEqual(both('file',{format,skin,library:[]}),skin)
  }
  assert.throws(()=>packFaceMap(bytes.subarray(1)),/size/)
  assert.throws(()=>unpackFaceMap('!'+faceMap.slice(1)),/encoding/)
  const invalid=patch=>readSkinFile({format:'humanoit-skin-1',skin:{...skin,...patch}})
  assert.throws(()=>invalid({skinPorePattern:1.5}),/skinPorePattern/)
  for(const value of ['true',{},[],null,undefined,NaN])assert.throws(()=>invalid({skinMotion:value}),/expression/)
  assert.throws(()=>invalid({skinMotionRelief:201}),/strength/)
  assert.throws(()=>invalid({skinLibrary:'missing'}),/library/)
  assert.throws(()=>invalid({lipMap:'bad'}),/lip/)
})

test('tone chart, body patch field, cavity tile and diffusion LUT retain their sample bytes',()=>{
  // Reference bytes from the same procedural inputs before the Blood port.
  const chart=new Uint8Array(320*112*4)
  invoke(engine.humanoit_skin_palette,320,112,output(Uint8Array,chart))
  assert.equal(digest(chart),'141839ea0a757542875e35f4213f12615eea491c1fc58825158c7fefd84f60ad')
  assert.equal(digest(bodyPatchMap()),'c1ca99cf5d98f59577a498fe046ad639c50e9c60c01e105dcb0ab93bc78ea426')
  assert.equal(digest(reliefTile(7,128)),'f67228dd918d4d37fd2392b0e2e8dec7768b0e65babdbf1a02d89635a957eb1c')
  assert.equal(digest(integrateProfile()),'f9e4c9506283baf8f1fef7b98917a8982e010c082859f11bd4442e7c5bdaee5a')
  assert.throws(()=>reliefTile(2,-1),RangeError)
  assert.throws(()=>invoke(engine.humanoit_skin_palette,2,3,output(Uint8Array,new Uint8Array(3))),RangeError)
  const packed=Uint8Array.of(0,255,255,0,51,51),attr=new Float32Array(6)
  invoke(engine.humanoit_skin_optics,input(Uint8Array,packed),output(Float32Array,attr))
  assert.deepEqual(attr,Float32Array.of(0,32,.5,0,.1,6.4))
})

test('the packed library sample keeps both slopes and wraps its gray gradient',()=>{
  const data=new Uint8Array(8*8*4)
  for(let i=0;i<64;i++)data.set([34,82,245,255],4*i)
  const gray=data.slice()
  for(let i=0;i<64;i++)gray[i*4+1]=i*4
  const sample=packSample(data,gray,data,8,2)
  const {width,data:pixels,mean}=sample
  const plane=width*width*4
  assert.equal(width,6)
  assert.equal(mean[0],34/255)
  for(let i=0;i<36;i++){
    const at=4*i,src=at+3
    assert.deepEqual([...pixels.subarray(at,at+3)],[34,82,245])
    const left=src+(i%6?-4:20),right=src+(i%6===5?-20:4)
    const dx=128+2*(pixels[right]-pixels[left])
    assert.equal(pixels[plane+at+2],Math.max(0,Math.min(255,dx)))
  }
  assert.throws(()=>packSample(data,gray,data,8,4),/dimensions/)
})

test('chart packing and posed skin respect side overrides, mask polarity and a return to rest',()=>{
  const slot=id=>({id,width:32,height:32,collar:false})
  const plan=both('layers',{limit:128,images:[slot('posedSmileColor'),slot('posedSmileMask'),slot('posedCombinedMask')]})
  assert.equal(plan.grid,4)
  assert.equal(plan.depth,1)
  assert.deepEqual(plan.indices,{posedSmileColor:0,posedSmileMask:1,posedCombinedMask:2})
  const decode=bindSkinActions(['mouthCornerPull','mouthCornerPullL','eyeSquintInnerL'])
  const weights=decode([.2,.75,.5])
  assert.equal(weights.left.combined,.375)
  assert.equal(weights.right.combined,0)
  const pose=posedMaps(),look={faceFidelity:true,posedMaps:true,posedSmileMaskInverted:true,posedSmileStrength:50}
  pose.use(plan.indices,plan.grid)
  pose.update(look,weights)
  assert.equal(pose.uniforms.poseCount.value,2)
  assert.deepEqual(pose.uniforms.poseLayers.value[0].toArray(),[0,-1,1,1])
  assert.deepEqual(pose.uniforms.poseBlend.value[0].toArray(),[.375,.1,0,1])
  const copy=pose.fork()
  copy.update(look,decode([NaN,Infinity,-4]))
  assert.equal(copy.uniforms.poseCount.value,0)
  assert.equal(pose.uniforms.poseCount.value,2)
})
