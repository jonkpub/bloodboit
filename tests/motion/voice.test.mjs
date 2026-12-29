import test from 'node:test'
import assert from 'node:assert/strict'
import {checkVoice,readVoice,voiceSlot,waveform} from '../../src/motion/voice.js'

function pack(names=['jawOpen','blink']){
  const channels=Buffer.from(JSON.stringify(names))
  const header=Buffer.alloc(16)
  header.write('UHV1')
  header.writeUInt32LE(800,4) // two frames plus a 10 ms tail
  header.writeUInt32LE(channels.length,8)
  header.writeUInt32LE(2,12)
  return Buffer.concat([header,channels,Buffer.from([0,0,255,255,255,255,0,0])])
}
const controls=['blink','smile','jawOpen']
test('baked channels map by name, interpolate and hold through the audio tail',()=>{
  const audio=Buffer.from([1,3,5])
  const clip=readVoice(Buffer.concat([pack(),audio]),controls,{duration:.05})
  assert.equal(clip.frames,2)
  assert.deepEqual(clip.audioBytes,audio)
  const sample=clip.sampler()
  const pose=t=>Array.from(sample(t).raw.slice(0,3))
  assert.deepEqual(pose(-1),[1,0,0])
  assert.deepEqual(pose(.01),[.5,0,.5])
  assert.deepEqual(pose(.049),[0,0,1])
})
test('invalid curves, missing recordings and duration mismatches are rejected',()=>{
  for(const data of [pack().subarray(0,12),pack().subarray(0,-1),pack(['blink','blink']),pack(['unknown','blink'])])
    assert.throws(()=>readVoice(data,controls))
  assert.throws(()=>readVoice(pack(),controls,{duration:.05}))
  assert.throws(()=>readVoice(Buffer.concat([pack(),Buffer.of(1)]),controls,{duration:.04}))
})
test('voice metadata binds the waveform and recording to its project slot',()=>{
  const id='a'.repeat(64),slot='voice_'+id
  const item={id,name:'example.wav',mime:'audio/wav',duration:.05,peaks:waveform([-.25,1])}
  assert.equal(voiceSlot(slot),true)
  assert.equal(voiceSlot('voice_abc'),false)
  assert.equal(item.peaks[0],50)
  assert.equal(Math.max(...item.peaks),100)
  checkVoice(slot,item)
  for(const change of [{id:'b'.repeat(64)},{duration:601},{mime:'text/html'},{peaks:[1]}])
    assert.throws(()=>checkVoice(slot,{...item,...change}))
  assert.throws(()=>waveform([0,0]),/silent/)
})

test('recording names use UTF-16 units and waveform buckets round to nearest',()=>{
  const id='a'.repeat(64),slot='voice_'+id
  const peaks=waveform([.5,1])
  assert.equal(peaks[0],71)
  assert.equal(peaks[48],100)
  const item={id,name:'𐐀'.repeat(72),peaks,duration:.5,mime:'audio/wav'}
  checkVoice(slot,item)
  for(const name of [item.name+'a','  \uFEFF','　 ',null])
    assert.throws(()=>checkVoice(slot,{...item,name}),/Invalid voice recording/)
  for(const samples of [[],[NaN],[0,Infinity],[-1,NaN]])assert.throws(()=>waveform(samples),/silent/)
})

test('the sampler respects typed array offsets and holds the last pose',()=>{
  const padded=Buffer.concat([Buffer.alloc(17,1),pack(),Buffer.alloc(3,2)])
  const clip=readVoice(padded.subarray(17,-3),controls)
  const first=clip.sampler(),second=clip.sampler()
  const kept=first(.005).raw
  assert.deepEqual([...kept.slice(0,3)],[.75,0,.25])
  assert.deepEqual([...second(10).raw.slice(0,3)],[0,0,1])
  assert.equal(kept[0],.75)
  assert.equal(first(.01).raw,kept)
  assert.equal(kept[2],.5)
  assert.throws(()=>readVoice(pack(),controls,{duration:NaN}),/incomplete/)
  const malformed=pack()
  malformed.writeUInt32LE(0xffffffff,8)
  assert.throws(()=>readVoice(malformed,controls),/incomplete/)
})
