// Host bindings for the Blood WebAssembly build. No Node imports are needed
// by browsers or workers. The packaged Companion uses the same bytes offline.
const url=new URL('../output/blood/humanoit.wasm',import.meta.url)
async function load(){
  if(url.protocol==='file:'&&globalThis.process?.versions?.node){
    const fs='node:fs/promises'
    const {readFile}=await import(/* @vite-ignore */ fs)
    return WebAssembly.instantiate(await readFile(url))
  }
  const response=await fetch(url)
  if(!response.ok)throw Error(`Could not load the Humanoit engine (HTTP ${response.status}).`)
  return response.headers.get('content-type')?.split(';')[0]==='application/wasm'
    ?WebAssembly.instantiateStreaming(response)
    :WebAssembly.instantiate(await response.arrayBuffer())
}

// A posted message can arrive while a module worker is still waiting for
// top-level await. Finish loading before it dispatches the first message,
// as we do for the local solver tables in src/epic/tables.js.
function workerEngine(){
  const request=new XMLHttpRequest()
  request.open('GET',url,false)
  request.responseType='arraybuffer'
  request.send()
  if(request.status!==200)throw Error(`Could not load the worker engine (HTTP ${request.status}).`)
  return new WebAssembly.Instance(new WebAssembly.Module(request.response))
}
const dedicated=typeof DedicatedWorkerGlobalScope!=='undefined'&&globalThis instanceof DedicatedWorkerGlobalScope
export const engine=(dedicated?workerEngine():(await load()).instance).exports
engine.__wasm_call_ctors()

export function withHeap(bytes,run){
  if(!Number.isSafeInteger(bytes)||bytes<0||bytes>=0x80000000)
    throw RangeError('Data exceeds the engine memory limit.')
  const size=Math.max(bytes,16)
  const start=engine.blood_alloc(size,16)>>>0
  if(!start)throw RangeError('Unable to allocate Blood engine memory.')
  try{return run(start)}
  finally{engine.blood_free(start,size)}
}

export function withBytes(bytes,run){
  return withHeap(bytes.length,start=>{
    new Uint8Array(engine.memory.buffer,start,bytes.length).set(bytes)
    return run(start,bytes.length)
  })
}

const encoder=new TextEncoder()
export function withText(text,run){
  return withBytes(encoder.encode(text),run)
}

// Variable-size results report the necessary capacity if the first
// allocation is too small. Always refresh the view after a WASM call.
export function receive(capacity,write,consume,fail){
  for(let i=0;i<2;i++){
    let required
    const value=withHeap(capacity,pointer=>{
      required=write(pointer,capacity)
      if(required<=0)throw fail(required)
      if(required<=capacity)
        return consume(new Uint8Array(engine.memory.buffer,pointer,required))
    })
    if(required<=capacity)return value
    capacity=required
  }
  throw Error('Engine returned inconsistent buffer sizes.')
}

const decoder=new TextDecoder('utf-8',{fatal:true})
export function request(operation,data={},replacer){
  return withText(operation,(name,length)=>withText(JSON.stringify(data,replacer),(input,count)=>
    receive(Math.min(32_000_000,Math.max(1024,count+64)),(out,n)=>engine.humanoit_request(name,length,input,count,out,n),
      bytes=>JSON.parse(decoder.decode(bytes)),()=>Error('Invalid engine request: '+operation))))
}

// A call owns one aligned allocation. Never retain views into the heap:
// Blood can grow memory while constructing the result. Each worker has its
// own module instance, and these calls are synchronous and import-free.
export const input=(type,data)=>({type,data,count:data.length})
export const output=(type,dest,count=dest.length)=>({type,dest,count})
export const inOut=(type,dest)=>({...output(type,dest),data:dest})

export function invoke(fn,...fields){
  let size=0
  for(const field of fields){
    if(typeof field==='number')continue
    field.offset=size
    size+=Math.max(16,Math.ceil(field.count*field.type.BYTES_PER_ELEMENT/16)*16)
  }
  return withHeap(size,start=>{
    const args=[]
    for(const field of fields){
      if(typeof field==='number'){args.push(field);continue}
      const {type:Type,count,data,offset}=field
      if(data)new Type(engine.memory.buffer,start+offset,count).set(data)
      args.push(start+offset,count)
    }
    if(!fn(...args))throw RangeError('Invalid mesh dimensions or indices.')
    for(const {type:Type,dest,offset,count} of fields){
      if(!dest)continue
      const values=new Type(engine.memory.buffer,start+offset,count)
      if(dest.set)dest.set(values)
      else for(let i=0;i<count;i++)dest[i]=values[i]
    }
  })
}

// For variable-size typed results the last pair is the destination pointer
// and its element count. The export returns bytes, as for receive(). A
// retry reuses the input buffers. Only an owned copy escapes the heap.
export function collect(fn,Type,capacity,...fields){
  let result
  const size=Type.BYTES_PER_ELEMENT
  invoke((...args)=>{
    result=receive(size*capacity,
      (start,bytes)=>fn(...args,start,bytes/size),
      bytes=>{
        if(bytes.length%size)throw RangeError('Misaligned engine result.')
        return new Type(bytes.buffer,bytes.byteOffset,bytes.length/size).slice()
      },
      ()=>RangeError('Invalid mesh dimensions or indices.'))
    return true
  },...fields)
  return result
}
