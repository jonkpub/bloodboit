import {BufferAttribute} from 'three'
import {HEAD} from '../head/archive.js'
import {multiWeights,pairs} from './weight-rows.js'

// The Blood solver returns normalized body rows followed by facial rows.
// Preserve lazy row access and the statistics of the exported meshes.
export function multiWeightLayout(rig,b,m){
  const rows=multiWeights(rig,m.skin),start=m.skin.offsets.length-1
  const cache=new Array(rows.offsets.length-1)
  let maximum=0,sets=1
  function body(id){
    if(cache[id])return cache[id]
    const row=pairs(rows,id)
    maximum=Math.max(maximum,row.length)
    return cache[id]=row
  }
  function face(id){
    if(cache[start+id])return cache[start+id]
    rig.influences(id)
    if(id<HEAD)body(id)
    return body(start+id)
  }
  function apply(g,name){
    const ids=rig.mapping.get(name)
    if(!ids)return
    const count=ids.length,selected=new Array(count)
    let n=1
    for(let i=0;i<count;i++){
      const row=ids[i]<0?body(b.baseIndex[i]):face(ids[i])
      selected[i]=row;n=Math.max(n,Math.ceil(row.length/4))
    }
    sets=Math.max(sets,n)
    for(let set=0;set<n;set++){
      const indices=new Uint16Array(4*count),values=new Float32Array(4*count)
      for(let i=0;i<count;i++){
        const row=selected[i]
        for(let j=0;j<4&&j+4*set<row.length;j++){
          const item=row[j+set*4]
          indices[4*i+j]=item[0];values[4*i+j]=item[1]
        }
      }
      g.setAttribute(set?'joints_'+set:'skinIndex',new BufferAttribute(indices,4))
      g.setAttribute(set?'weights_'+set:'skinWeight',new BufferAttribute(values,4))
    }
  }
  return {apply,face,get maximum(){return maximum},get sets(){return sets}}
}
