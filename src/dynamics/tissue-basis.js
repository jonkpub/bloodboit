import {engine,input,inOut,invoke,output} from '../blood.js'
import {fitCage} from './calf-fit.js'

export const rowStart=(i,width)=>engine.humanoit_band_start(i,width)

// Overlapping right-hand sides share a range in the transfer buffer.
// Independent subarrays of a large workspace only copy their own spans.
function packColumns(columns,n){
  const groups=new Map(),layout=new Uint32Array(columns.length)
  for(const [i,b] of columns.entries()){
    if(b.length!==n)throw RangeError('Invalid band column')
    const key=b.buffer??b
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push({i,start:(b.byteOffset??0)/(b.BYTES_PER_ELEMENT??1)})
  }
  let total=0
  for(const group of groups.values()){
    let end=0
    for(const {i,start} of group.sort((a,b)=>a.start-b.start)){
      const offset=total-Math.max(0,end-start)
      layout[i]=2*offset+(columns[i] instanceof Float32Array?1:0)
      total=offset+n
      end=start+n
    }
  }
  const data=new Float64Array(total)
  for(const [i,col] of columns.entries())data.set(col,layout[i]>>>1)
  return {layout,data}
}

export function solve(a,n,width,columns,factored=false){
  if(!Number.isInteger(n)||n<0||!Number.isInteger(width)||width<1||a.length!==n*width)
    throw RangeError('Invalid stiffness band')
  const list=Array.from(columns),{layout,data}=packColumns(list,n)
  let status
  invoke((...args)=>status=engine.humanoit_fitted_band(...args),n,width,
    (factored?1:0)+(a instanceof Float32Array?2:0),input(Uint32Array,layout),
    inOut(Float64Array,a),inOut(Float64Array,data))
  for(const [i,col] of list.entries()){
    const k=layout[i]>>>1
    if(col.set)col.set(data.subarray(k,k+n))
    else for(let j=0;j<n;j++)col[j]=data[k+j]
  }
  return status===1
}

export function restTangent(cage){
  return fitCage(cage,0)
}

export function strain(e,{ids,grad},free,mode){
  const values=new Float64Array(12)
  for(let i=0;i<4;i++)values.set(grad[i],3*i)
  invoke(engine.humanoit_fitted_strain,input(Uint32Array,ids),input(Float64Array,values),
    input(Int32Array,free),input(Float64Array,mode),output(Float64Array,e))
}
