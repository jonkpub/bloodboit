// The drawing owns the cut callback. Blood supplies its exact sampling
// levels and interprets the runs and image in the same coordinate system.
import {engine,input,output,invoke} from '../../blood.js'

function numbers(fn,capacity,...fields){
  for(let attempt=0;attempt<2;attempt++){
    const result=new Float64Array(capacity)
    let count
    invoke((...args)=>{
      count=fn(...args)
      return count>=0
    },...fields,output(Float64Array,result))
    if(count===0)return
    if(count<=capacity)return result.subarray(0,count)
    capacity=count
  }
  throw Error('Inconsistent hand trace size.')
}

function unpack(data){
  if(!data)return
  const [tip,step,thumb,arm,bottom,profile]=data
  const rows=[]
  for(let at=10;at<data.length;at+=10){
    const row={y:data[at],lo:data[at+1],hi:data[at+2]}
    if(profile){
      if(data[at+3]===2)row.arm=true
      for(let j=6;j<10;j++)
        if(Number.isFinite(data[at+j]))(row.centers??=[]).push(data[at+j])
    }else{
      row.continuous=data[at+3]===1
      if(Number.isFinite(data[at+4])){
        row.thumb=data[at+4]
        row.finger=data[at+5]
      }
    }
    rows.push(row)
  }
  if(!profile)return {rows,tip,thumb,step}
  const ends=[]
  for(let i=0;i<4;i++)if(Number.isFinite(data[6+i]))ends[i]=data[6+i]
  return {profile:true,tip,step,rows,ends,arm:!!arm,bottom}
}

export function handTrace(view,sign,height,x,y){
  const params=input(Float64Array,[sign,height,x,y,view.pixel||0,view.stature??height,
    view.placement?.height??height,view.placement?.y??0,view.origin?.y??0])
  const levels=numbers(engine.humanoit_hand_levels,256,params)
  if(!levels)return
  const offsets=new Uint32Array(levels.length+1),pairs=[]
  for(const [i,t] of levels.entries()){
    for(const [lo,hi] of view.cuts(t)){
      if(pairs.length>=16_000_000)return
      pairs.push(lo,hi)
    }
    offsets[i+1]=pairs.length/2
  }
  return unpack(numbers(engine.humanoit_hand_trace,10*(levels.length+1),
    params,input(Uint32Array,offsets),input(Float64Array,pairs)))
}

export function handProfile(view,x,y,tip){
  if(!view?.ink)return
  const {w,h,origin,g,stature}=view.ink,{placement}=view
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>100000||h>100000||
    !g||g.length!==w*h||w*h>100_000_000)return
  const params=[w,h,origin.x,origin.y,stature,placement.x,placement.y,placement.height,x,y,tip]
  return unpack(numbers(engine.humanoit_hand_profile,8192,
    input(Float64Array,params),input(Uint8Array,g)))
}
