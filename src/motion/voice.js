// Keep the attachment in the project. Blood validates the UHV1 layout once
// and interpolates adjacent curve rows without copying audio for each frame.
import {engine,input,invoke,output,request} from '../blood.js'

const config=request('motioncapture.voice.config')
export const {voiceRate,voiceFps,maxVoiceSeconds,maxVoiceBytes}=config
export const voiceSlot=key=>typeof key==='string'&&key.length===70&&
  request('motioncapture.voice.slot',{key})

export function checkVoice(slot,item){
  try{
    const {id,name,duration,mime,peaks}=item
    request('motioncapture.voice.check',{slot,id,name,duration,mime,peaks})
  }catch(cause){throw Error('Invalid voice recording.',{cause})}
}

export function waveform(samples){
  const peaks=new Uint8Array(96)
  try{
    invoke(engine.humanoit_voice_waveform,input(Float64Array,samples),output(Uint8Array,peaks))
  }catch(cause){
    if(cause instanceof RangeError)throw Error('The recording is silent. Choose a file with speech.',{cause})
    throw cause
  }
  return Array.from(peaks)
}

export function readVoice(bytes,names,meta=null){
  let layout
  try{
    if(meta&&!Number.isFinite(meta.duration))throw Error('Missing duration.')
    const size=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(8,true)
    layout=request('motioncapture.voice.layout',{
      header:Array.from(bytes.subarray(0,16+Math.min(16384,size))),
      total:bytes.length,names:names.slice(0,config.controls),duration:meta?.duration,
    })
  }catch(cause){
    throw Error('The voice bake is incomplete or incompatible. Import the recording again.',{cause})
  }
  const {frames,fps,length,start,end,width}=layout
  const ids=Uint32Array.from(layout.ids)
  const face={frames,fps,length}
  return {...face,face,id:'Voice',audioBytes:bytes.subarray(end),sampler(){
    const raw=new Float32Array(config.controls)
    return t=>{
      const position=Math.max(0,Math.min(frames-1,Number.isNaN(t)?0:t*fps))
      const frame=Math.floor(position),a=start+frame*width*2
      const rows=bytes.subarray(a,Math.min(a+width*4,end))
      invoke(engine.humanoit_voice_pose,input(Uint8Array,rows),input(Uint32Array,ids),
        position-frame,output(Float32Array,raw))
      return {raw}
    }
  }}
}
