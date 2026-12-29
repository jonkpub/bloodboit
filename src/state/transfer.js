// State transfers carry a little-endian status and payload length.
// Consumers copy mutable data before the WASM allocation is released.
export const decoder=new TextDecoder('utf-8',{fatal:true})
export const view=data=>new Uint8Array(data.buffer??data,data.byteOffset||0,data.byteLength)

export function response(bytes){
  if(bytes.length<8)throw Error('Engine returned an invalid state response.')
  const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const status=dv.getUint32(0,true),length=dv.getUint32(4,true)
  if(length+8>bytes.length)throw Error('Engine returned an invalid state response.')
  const body=bytes.subarray(8,8+length)
  if(status===0)return body
  const message=decoder.decode(body)
  if(status===2)throw new TypeError(message)
  throw Error(message)
}
