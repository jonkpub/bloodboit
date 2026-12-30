// Blood validates the envelope and writes the film for both hosts. Keep the
// binary GLB outside the WASM heap when packing large character exports.
import {zipSync,strToU8} from 'fflate'
import {engine,withBytes,withText,receive,input,output,invoke} from './blood.js'

const utf8=new TextDecoder('utf-8',{fatal:true})
const bad=()=>Error('Use a valid GLB and a lowercase Bloodshot film name.')

// Decode only when the user explicitly exports a voice film. Decode a copy:
// Web Audio can detach its input, which may share storage with baked curves.
export async function decodeTake(bytes,duration){
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>64*1024*1024||
    !(duration>0&&duration<=180))throw Error('Choose a recording up to 3 minutes.')
  const decoder=new OfflineAudioContext(2,1,48000)
  const copy=new Uint8Array(bytes)
  const audio=await decoder.decodeAudioData(copy.buffer).catch(()=>{
    throw Error('Could not decode the recording. Try a WAV file.')
  })
  if(Math.abs(audio.length/48000-duration)>1/60)
    throw Error('The recording and its baked motion have different lengths.')
  return audio
}

function recordingWave(audio){
  const {numberOfChannels:count,sampleRate,length}=audio
  if(sampleRate!==48000||![1,2].includes(count)||!Number.isSafeInteger(length)||length<1||length>180*48000)
    throw Error('Use a mono or stereo recording up to 3 minutes at 48 kHz.')
  const left=audio.getChannelData(0),right=count===2?audio.getChannelData(1):new Float32Array()
  if(left.length!==length||right.length!==(count===2?length:0))throw Error('Incomplete audio channels.')
  const bytes=new Uint8Array(44+2*count*length)
  try{
    invoke(engine.humanoit_shot_wav,input(Float32Array,left),input(Float32Array,right),output(Uint8Array,bytes))
  }catch(cause){throw Error('Could not encode the recording as a WAV file.',{cause})}
  return bytes
}

export function shotFiles(glb,name,recording){
  if(!(glb instanceof Uint8Array)||glb.length<32||glb.length>256_000_000||typeof name!=='string'||name.length>48)throw bad()
  const size=new DataView(glb.buffer,glb.byteOffset,20).getUint32(12,true)
  const header=glb.subarray(0,Math.min(16*1024*1024,size)+28)
  const {source,readme,problem}=withBytes(header,(p,n)=>withText(name,(key,len)=>
    receive(64*1024,(out,cap)=>engine.humanoit_shot_files(p,n,glb.length,key,len,recording?.length??0,out,cap),
      bytes=>JSON.parse(utf8.decode(bytes)),bad)))
  if(problem)throw Error(problem)
  const path=`bloodshot/src/examples/studies/${name}`
  return {
    'bloodshot/README.txt':strToU8(readme),
    [path+'.blood']:strToU8(source),
    [path+'.glb']:[glb,{level:0}],
    ...(recording?{[path+'.wav']:[recordingWave(recording),{level:0}]}:{})
  }
}

// Assemblies already store each GLB at the root. Generate sibling studies
// without copying large meshes or modifying the project and its notices.
export function assemblyStudies(files){
  const studies={}
  const models=files['animation.glb']?['character','animation']:['character']
  for(const name of models){
    const pair=shotFiles(files[name+'.glb'],name)
    studies[name+'.blood']=pair[`bloodshot/src/examples/studies/${name}.blood`]
    studies[`bloodshot/${name}.txt`]=pair['bloodshot/README.txt']
  }
  return studies
}

export function shotBundle(glb,name,terms,recording){
  const files=shotFiles(glb,name,recording)
  if(terms)files['bloodshot/TERMS.txt']=terms
  return zipSync(files,{level:6,mtime:new Date(1980,0,1)})
}

// A prefix keeps reserved words, platform device names and numeric titles
// usable. A letter at the end avoids Blood's reserved test-file suffixes.
export function shotName(title){
  const slug=String(title).toLowerCase().replace(/[^a-z0-9]+/g,'_').slice(0,35).replace(/^_+|_+$/g,'')
  return slug?`model_${slug}_study`:'model_study'
}
