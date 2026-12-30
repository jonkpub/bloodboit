import {engine,input,inOut,invoke,output} from '../blood.js'
import {tissueMesh,tissueInput} from './tissue-mesh.js'
import {regionalDrive} from './tissue-activity.js'
import {materialInput} from './calf-material.js'

const values=a=>input(Float64Array,a)
const update=a=>inOut(Float64Array,a)

export function corrector(cage,{M,n},material){
  const mesh=tissueMesh(cage.nodes,cage.cells)
  const {plan:topology,state}=tissueInput(mesh)
  const {plan,modes}=materialInput(material)
  const gradient=new Float64Array(n)
  function prepare(activity,stiffness){
    const {strain,activation}=regionalDrive(cage.nodes,activity)
    mesh.prepare(strain,activation,stiffness)
  }
  function correct(q,l,inertia,external,iterations,tool){
    if(!Number.isInteger(iterations)||iterations<0||iterations>4096)throw RangeError('Invalid correction budget')
    const probe=tool?[tool.target,tool.series,tool.compliance,...tool.load,...tool.response]:[]
    const out=new Float64Array(4)
    invoke(engine.humanoit_fitted_correct,values(plan),values(modes),values(M),values(topology),
      values(state),values(l),values(external),values(probe),inertia,iterations,
      update(q),update(material.positions),update(gradient),output(Float64Array,out))
    const [steps,energy,decrease,residual]=out
    return {steps,energy,decrease,residual}
  }
  return {prepare,correct}
}
