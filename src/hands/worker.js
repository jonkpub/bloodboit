// One worker owns its WASM heap. A reply transfers a copy, never a live
// reference into engine memory. Only freshly generated GLBs reach Three.js.
import {handFile} from './files.js'

self.onmessage=({data:{id,design,format,name,namespace,target}})=>{
  try{
    const bytes=handFile(design,format,name,namespace,target)
    self.postMessage({id,bytes},[bytes.buffer])
  }catch(error){self.postMessage({id,error:error.message})}
}
