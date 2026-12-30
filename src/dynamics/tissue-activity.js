import {engine,input,invoke,output} from '../blood.js'

const values=a=>input(Float64Array,a)
const result=a=>output(Float64Array,a)

export function tissueActivity({fibres}){
  const samples=new Float64Array(16)
  let mask=0
  for(let i=0;i<4;i++){
    const f=fibres[i]?.belly??fibres[i]
    if(!f)continue
    mask|=1<<i
    samples.set([f.ratio,f.activation,f.slack??0,f.fibre??0],4*i)
  }
  const strain=new Float64Array(8),activation=new Float64Array(8)
  invoke(engine.humanoit_fitted_activity,values(samples),mask,result(strain),result(activation))
  return {strain,activation}
}

export function regionalDrive(nodes,state){
  const size=state.strain.length
  if(size>64||size!==state.activation.length)throw RangeError('Invalid regional field dimensions')
  const weights=new Float64Array(size*nodes.length)
  for(let i=0;i<nodes.length;i++){
    const row=nodes[i].weights
    if(row.length>size)throw RangeError('Too many node weights')
    weights.set(row,i*size)
  }
  const strain=new Float64Array(nodes.length),activation=new Float64Array(nodes.length)
  invoke(engine.humanoit_fitted_drive,values(weights),values(state.strain),values(state.activation),
    result(strain),result(activation))
  return {strain,activation}
}
