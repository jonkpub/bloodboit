// A length-prefixed sequence crosses the WASM boundary. All archive format,
// path checks, CRCs and size policy live in humanoit.project.
import {engine,withBytes,withHeap,receive} from '../blood.js'

const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true})

function problem(code){
  if(code===-2)return Error('This archive exceeds the local project budget')
  if(code===-3)return Error('The ZIP has no Humanoit project')
  return Error('The project archive is incomplete or invalid.')
}

export function packProject(files){
  let size=0
  const entries=Object.entries(files).map(([key,data])=>{
    const path=encoder.encode(key)
    if(path.length>255||!(data instanceof Uint8Array))throw problem(-1)
    size+=5+path.length+data.length
    return {path,data}
  })
  if(size>350e6+256*260||entries.length>256)throw problem(-2)
  return withHeap(size,start=>{
    const view=new DataView(engine.memory.buffer,start,size)
    const bytes=new Uint8Array(engine.memory.buffer,start,size)
    let at=0
    for(const {path,data} of entries){
      bytes[at++]=path.length
      bytes.set(path,at)
      at+=path.length
      view.setUint32(at,data.length,true)
      at+=4
      bytes.set(data,at)
      at+=data.length
    }
    const capacity=Math.min(size+300*entries.length+64,256e6)
    return receive(capacity,(out,n)=>engine.humanoit_project_pack(start,size,out,n),
      wire=>wire.slice(),problem)
  })
}

function decode(bytes){
  const files=Object.create(null)
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  let at=0
  while(at<bytes.length){
    const length=bytes[at++]
    const path=decoder.decode(bytes.subarray(at,at+length))
    at+=length
    const count=view.getUint32(at,true)
    at+=4
    if(at+count>bytes.length)throw problem(-1)
    files[path]=bytes.slice(at,at+count)
    at+=count
  }
  return files
}

export function unpackProject(bytes,{store=false,faceOnly=false,recovery=false}={}){
  const mode=store?0:faceOnly?2:recovery?3:1
  return withBytes(bytes,(start,size)=>receive(Math.min(size*3,16e6),
    (out,n)=>engine.humanoit_project_unpack(start,size,mode,out,n),decode,problem))
}
