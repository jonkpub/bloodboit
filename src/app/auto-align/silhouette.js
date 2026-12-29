// The drawing or detection model supplies the pixel predicate. Sample it
// once, then reuse the mask and region boundaries for all candidate poses.
import {engine,input,output,invoke} from '../../blood.js'

const floats=values=>input(Float64Array,values)
const words=values=>input(Uint32Array,values)

export function silhouette({inside,ratio},triangles,{height=512,cuts=[]}={}){
  if(!inside||!Number.isInteger(height)||height<1||height>100000)return
  let w
  invoke((...args)=>{
    w=engine.humanoit_outline_width(...args)
    return true
  },ratio,height,floats(cuts))
  if(!w)return
  const h=height,mask=new Uint8Array(w*h)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)
    if(inside((x+.5-w/2)/h,.5-(y+.5)/h))mask[y*w+x]=1
  const ends=new Uint32Array(cuts.length+1),areas=new Uint32Array(ends.length)
  const image=input(Uint8Array,mask),faces=words(triangles)
  let length
  invoke((...args)=>{
    length=engine.humanoit_outline_bind(...args)
    return true
  },w,h,image,faces,floats(cuts),output(Uint32Array,ends),output(Uint32Array,areas))
  if(!length)return
  const scores=new Float64Array(ends.length+1)
  return (xy,placement,regions)=>{
    const {x,y,height}=placement
    if(xy.length<length)return NaN
    const pointField=floats(xy.length===length?xy:xy.subarray?.(0,length)??xy.slice(0,length))
    invoke(engine.humanoit_outline_score,w,h,image,faces,words(ends),words(areas),
      pointField,x,y,height,output(Float64Array,scores))
    if(regions)for(let i=0;i<ends.length;i++)
      regions[i]=Number.isFinite(scores[i+1])?scores[i+1]:null
    return scores[0]
  }
}

export function improvesOutline(before,after,baseline=before){
  const optional=values=>floats(Array.from(values,v=>v??NaN))
  let improves
  invoke((...args)=>{
    improves=engine.humanoit_outline_improves(...args)
    return true
  },optional(before),floats(after),optional(baseline))
  return !!improves
}
