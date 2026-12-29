import {silhouette} from './silhouette.js'
import {engine,input,output,invoke} from '../../blood.js'

function crop(view,trace,sign){
  const profile=sign===0
  const image=profile?view?.ink:view?.mask
  if(!image||!trace)return
  const {w,h}=image,{placement}=view
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>100000||h>100000||
    !trace.rows?.length||trace.rows.length>100000)return
  if(profile&&(!trace.arm||!image.g||image.g.length!==w*h||w*h>100_000_000))return
  const {origin,stature}=profile?image:view
  const params=[w,h,origin.x,origin.y,stature,placement.x,placement.y,placement.height,sign,
    trace.tip??0,trace.step??0,trace.bottom??0,+!!trace.arm]
  const rows=new Float64Array(7*trace.rows.length).fill(NaN)
  for(const [i,{lo,hi,y,centers}] of trace.rows.entries()){
    rows[7*i]=lo;rows[7*i+1]=hi;rows[7*i+2]=y??0
    if(centers)rows.set(centers.slice(0,4),7*i+3)
  }
  const offsets=new Uint32Array(profile?0:h+1),runs=[]
  if(!profile){
    if(!image.rows||image.rows.length!==h)return
    for(const [i,row] of image.rows.entries()){
      if(runs.length+row.length*2>16_000_000)return
      for(const [a,b] of row)runs.push(a,b)
      offsets[i+1]=runs.length/2
    }
  }
  const meta=new Int32Array(9)
  let capacity=Math.min(w*h,65536)
  for(let attempt=0;attempt<2;attempt++){
    const data=new Uint8Array(capacity)
    let size
    invoke((...args)=>{
      size=engine.humanoit_hand_mask(...args)
      return size>=0
    },input(Float64Array,params),input(Float64Array,rows),input(Uint8Array,profile?image.g:[]),
      input(Uint32Array,offsets),input(Float64Array,runs),output(Int32Array,meta),output(Uint8Array,data))
    if(!size)return
    if(size<=capacity){
      const [left,top,width,height,n]=meta
      return {pixels:data.slice(0,size),left,top,width,height,bands:Array.from(meta.subarray(5,5+n))}
    }
    capacity=size
  }
  throw Error('Inconsistent hand mask size.')
}

export const profileMask=(view,trace)=>crop(view,trace,0)
export const facingMask=(view,trace,sign)=>crop(view,trace,sign)

// The host provides the drawing camera, including custom point projections.
// Blood chooses the participating triangles and places the comparison frame.
export function armOverlap(body,view,crop,sign=1){
  if(!crop||!body.parents||!view.pointFor||!view.mask)return
  const root=body.jointNames.indexOf(sign===1?'upperarm_l':'upperarm_r')
  if(root<1)return
  const {width,height,top,left,pixels,bands}=crop
  const {placement,mask:{w,h}}=view
  const geometry=[w,h,placement.x,placement.y,placement.height,left,top,width,height]
  const indices=new Uint32Array(body.vertexCount),triangles=new Uint32Array(body.triangles.length)
  const result=new Float64Array(5)
  let ok
  invoke((...args)=>{
    ok=engine.humanoit_arm_patch(...args)
    return true
  },root,input(Int32Array,body.parents),input(Uint32Array,body.offsets),
    input(Uint32Array,body.jointIds),input(Float64Array,body.weights),input(Uint32Array,body.triangles),
    input(Float64Array,geometry),output(Uint32Array,indices),output(Uint32Array,triangles),
    output(Float64Array,result))
  if(!ok)return
  const ids=indices.slice(0,result[0]),faces=triangles.slice(0,result[1])
  const frame={x:result[2],y:result[3],height:result[4]}
  const mask={ratio:width/height,inside:(x,y)=>
    pixels[Math.floor((.5-y)*height)*width+Math.floor(width/2+x*height)]===1}
  const compare=silhouette(mask,faces,{height,cuts:bands.map(y=>y/height)})
  if(!compare)return

  const project=view.pointFor(),xy=new Float32Array(ids.length*2),point={}
  return model=>{
    for(let i=0;i<ids.length;i++){
      const p=project(model.positions,ids[i],point)
      xy[2*i]=p.x;xy[2*i+1]=p.y
    }
    const regions=[]
    const score=compare(xy,frame,regions)
    return {score,regions}
  }
}
