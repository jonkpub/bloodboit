import {collect,engine,input,invoke,output} from '../blood.js'

const values=a=>input(Float64Array,a)

// Bind both rigid support surfaces once. Blood checks the moving femur
// against the tibia first, then solves the patella using that correction.
export function bindKneeClearance(bindings,{out,up,front,length,knee},pivots){
  const find=id=>bindings.find(b=>b.part.id===id)
  const f=find('femur'),t=find('tibia'),p=find('patella')
  if(!f||!t)return ()=>{}
  const basis=[...out,...up,...front,...knee,length]
  const surface=({bind,part},cap)=>collect(engine.humanoit_bind_plateau,Float64Array,168+bind.length+part.indices.length,
    values(bind),input(Uint32Array,part.indices),values(basis),+cap)
  const plateau=surface(t,false),cap=p?surface(p,true):[]
  const calf=pivots.get('calf'),thigh=pivots.get('thigh'),patella=pivots.get('patella')
  const shifts=new Float64Array(6)
  return ()=>{
    const pose=[...calf.q,...calf.shift,...thigh.q,...thigh.shift]
    if(p)pose.push(...patella.q,...patella.shift)
    invoke(engine.humanoit_knee_clearance,values(plateau),values(cap),values(f.bind),
      input(Uint32Array,f.part.indices),values(pose),output(Float64Array,shifts))
    thigh.shift.fromArray(shifts)
    if(p)patella.shift.fromArray(shifts,3)
  }
}
