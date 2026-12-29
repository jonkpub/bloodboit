// Convert editor bindings to one batch per hand. The Blood call reads the
// original surface and skeleton, then returns only the rows this site owns.
import {engine,request,input,output,invoke} from '../blood.js'

const shapeKeys=request('hands.shape_controls').map(c=>c.id)

export function bindHand({bone,names,root,vertices,joints,sign}){
  const bones=Uint32Array.from([root,...names.flatMap((name,d)=>
    (d?[1,2,3]:[2,3]).map(i=>bone(name+'_0'+i)))])
  const rows=[...vertices,...joints]
  const ids=Uint32Array.from(rows,r=>r.k/3)
  const weights=new Float32Array(rows.length*5)
  for(const [i,row] of rows.entries())for(const [d,w] of row.parts)weights[5*i+d]=w
  const changed=new Float64Array(3*ids.length)
  const values=new Float64Array(shapeKeys.length)
  return (rest,c,{offsets,neighbors},positions,jointPositions)=>{
    for(let i=0;i<values.length;i++)values[i]=c[shapeKeys[i]]??0
    invoke(engine.humanoit_hand_sculpt,
      input(Float64Array,rest.positions),input(Float64Array,rest.joints),input(Float64Array,rest.rotations),
      input(Uint32Array,offsets),input(Uint32Array,neighbors),input(Uint32Array,bones),
      input(Uint32Array,ids),input(Float32Array,weights),vertices.length,sign,
      input(Float64Array,values),output(Float64Array,changed))
    for(let i=0;i<ids.length;i++){
      const dest=i<vertices.length?positions:jointPositions,k=3*ids[i]
      dest[k]=changed[i*3];dest[k+1]=changed[i*3+1];dest[k+2]=changed[i*3+2]
    }
  }
}
