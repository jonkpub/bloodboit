// The L1 packet is a transferable Int16Array. Blood handles sparse masks,
// shared rows, verbatim floats and the bounds checks for each tagged row.
import {engine,input,invoke,output,request,withHeap} from '../../blood.js'

const {width,maxLocks}=request('seated.lock_config')

export function packLockMotion(motion,rig){
  const count=motion.length/width
  if(!(motion instanceof Float32Array)||!Number.isInteger(count)||count<1||count>maxLocks)
    throw Error('Invalid lock motion size')
  const representatives=rig?.parentRepresentatives,parent=representatives?rig.parent:[]
  if(representatives&&parent?.length!==count)throw Error('Lock motion does not match rig')
  const leaders=representatives??[]
  if(leaders.length>maxLocks||!leaders.every(Number.isInteger)||!parent.every(Number.isInteger))
    throw Error('Invalid lock motion leader')
  const capacity=2+count*(2*width+1)
  const bytes=motion.byteLength+4*(leaders.length+parent.length)+2*capacity
  return withHeap(bytes,start=>{
    const groups=start+motion.byteLength,ids=groups+4*parent.length,out=ids+4*leaders.length
    const {buffer}=engine.memory
    new Float32Array(buffer,start,motion.length).set(motion)
    new Uint32Array(buffer,groups,parent.length).set(parent)
    new Uint32Array(buffer,ids,leaders.length).set(leaders)
    const size=engine.humanoit_lock_pack(start,motion.length,groups,parent.length,ids,leaders.length,out,capacity)
    if(size<0){
      if(!motion.every(Number.isFinite))throw Error('Non-finite lock motion')
      throw Error('Invalid lock motion leader')
    }
    return new Int16Array(engine.memory.buffer,out,size).slice()
  })
}

function invalid(){throw Error('Invalid lock motion packet')}

export function lockMotionLength(packet){
  if(!(packet instanceof Int16Array)||packet.length<2)invalid()
  const length=engine.humanoit_lock_length(packet[0],packet[1],packet.length)
  if(length<0)invalid()
  return length
}

export function unpackLockMotion(packet,out){
  const length=lockMotionLength(packet)
  out??=new Float32Array(length)
  if(!(out instanceof Float32Array)||out.length!==length||out.buffer===packet.buffer)invalid()
  try{invoke(engine.humanoit_lock_unpack,input(Int16Array,packet),output(Float32Array,out))}
  catch(cause){
    if(cause instanceof RangeError)invalid()
    throw cause
  }
  return out
}
