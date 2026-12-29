// Per-point compatibility helpers. The editor uses the batched path in
// hand-sculpt.js for complete figures and these same fields in Blood.
import {engine,request,input,output,invoke} from '../blood.js'

const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true})
const chain=(lines,reach)=>lines.map(({origin,v,length})=>({
  origin,axis:v,length:Number.isFinite(length)?length:reach
}))

function apply(field){
  if(!field)return null
  return (p,delta,weight=1)=>{
    const {x,y,z}=request('hands.apply',{field,p,delta,weight})
    delta.set(x,y,z)
  }
}

export function thumbWeb(index,thumb,ip,axis,across,pad,depth){
  return apply(request('hands.web',{index,thumb,ip,axis,across,pad,depth}))
}

export function fingerProportions(lines,reach,lengthChange,first,last=0){
  return apply(request('hands.proportions',{lines:chain(lines,reach),reach,growth:lengthChange,first,last}))
}

export function fingerSections(positions,piece,adjacency,lines,lateral,reach,shaft,joint,distal=0,bias=0,definition=0){
  const settings=encoder.encode(JSON.stringify({
    lines:chain(lines,reach),lateral,reach,controls:{shaft,joint,distal,bias,definition}
  }))
  const bytes=new Uint8Array(4096)
  let size
  invoke((...args)=>{
    size=engine.humanoit_hand_sections(...args)
    return size>0&&size<=bytes.length
  },input(Uint8Array,settings),input(Float64Array,positions),
    input(Uint32Array,Uint32Array.from(piece,k=>k/3)),
    input(Uint32Array,adjacency.offsets),input(Uint32Array,adjacency.neighbors),output(Uint8Array,bytes))
  return apply(JSON.parse(decoder.decode(bytes.subarray(0,size))))
}
