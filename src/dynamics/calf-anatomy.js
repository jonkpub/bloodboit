import {collect,engine,input,inOut,invoke} from '../blood.js'
import {createLowerLegAnatomy} from '../extremities/lower-leg-anatomy.js'

const values=a=>input(Float64Array,a)
const axes=({out,up,front})=>[...out,...up,...front]

// Bind all deformable parts together. Preserve the inspector's typed
// arrays, including their individual precision and object identities.
function embed({rows,sides,mesh,nodes},parts,basis){
  const fields=parts.filter(p=>p.kind!=='bone').map(p=>p.positions)
  const data=new Float64Array(fields.reduce((n,p)=>n+p.length,0))
  function gather(){
    let k=0
    for(const field of fields){
      data.set(field,k)
      k+=field.length
    }
    return data
  }
  const rings=nodes.length/((rows+1)*sides)
  const plan=collect(engine.humanoit_bind_calf_anatomy,Float64Array,2+17*(data.length/3),
    values([...axes(basis),...basis.ankle,sides,rows,rings]),values(mesh.rest),values(gather()))
  return (space,x)=>{
    invoke(engine.humanoit_fitted_anatomy,values(plan),values(axes(space)),values(x),inOut(Float64Array,gather()))
    let k=0
    for(const field of fields){
      field.set(data.subarray(k,k+field.length))
      k+=field.length
    }
  }
}

export function calfAnatomy(body,rest,side,leg){
  const model=createLowerLegAnatomy(body,side,rest,96)
  const passive={drive:{soleus:0,gastro:0,achilles:0,anterior:0,lateral:0,slide:0}}
  const calfMotion=[passive,passive]
  let bound,transfer
  function update(frame,after){
    if(!after){model.update(frame.source);return}
    if(bound!==frame.owner){
      model.update({...rest,calfMotion})
      transfer=embed(frame.owner,model.parts,leg.basis)
      bound=frame.owner
    }
    model.update({...frame.source,positions:frame.reference,calfMotion})
    transfer(frame.space,frame.tissue.displacement)
  }
  return {parts:model.parts,update}
}
