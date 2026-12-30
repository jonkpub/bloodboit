import {collect,engine,input,invoke,output} from '../blood.js'

export function localNormals(count,indices,charts,includeNeighbors=true){
  const ids=[]
  for(const chart of charts)for(const {i} of chart)ids.push(i)
  return vertexNormals(count,indices,ids,includeNeighbors)
}

// Blood retains only affected faces in their original order. The caller
// owns the destination and may reuse the incoming authored normals.
export function vertexNormals(count,indices,ids,includeNeighbors=true){
  const plan=collect(engine.humanoit_normal_region,Uint32Array,3+Math.min(16*ids.length,count+indices.length),
    count,input(Uint32Array,indices),input(Uint32Array,ids),+includeNeighbors)
  const affected=plan[1],values=new Float32Array(affected*3)
  return function shade(positions,source,out){
    if(out.length!==count*3||source.length!==out.length)throw RangeError('Incorrect normal count.')
    invoke(engine.humanoit_normal_values,input(Uint32Array,plan),input(Float64Array,positions),
      output(Float64Array,values))
    if(source!==out)out.set(source)
    for(let i=0,j=0;i<affected;i++,j+=3){
      const k=3*plan[i+3]
      out[k]=values[j]
      out[k+1]=values[j+1]
      out[k+2]=values[j+2]
    }
  }
}
