import {engine,input,inOut,invoke,output} from '../blood.js'
import {tissueActivity,regionalDrive} from './tissue-activity.js'
import {calfCage,embedCage} from './calf-cage.js'
import {tissueMesh} from './tissue-mesh.js'
import {bindSamples,contactInput} from './calf-contact.js'

const values=a=>input(Float64Array,a)
const xyz=v=>[v.x,v.y,v.z]

export function calfVolume(leg,padding=0,{sides=16,rows=16,sliding=false}={}){
  const {section,points}=leg
  const cage=calfCage(leg,padding,sides,rows,sliding)
  const {nodes,cells,node}=cage
  const sites=embedCage(cage,points)
  const mesh=tissueMesh(nodes,cells)
  const samples=new Float64Array(points.length*13)
  // Flux includes the doubled area of each adjacent triangle. Coincident
  // seam copies share the contribution of a single material vertex.
  for(const [i,{k,flux}] of points.entries()){
    const {ids,w}=sites[i]
    samples.set([k,Math.abs(flux)/6,0,0,0,...ids,...w],i*13)
  }
  function simulate(positions,space,ankle,{stiffness=1,previous,dt=0,probe,obstacles,
    acceleration=[0,0,0],iterations=45,refine=false}={}){
    const frame=[...xyz(space.ankle),...xyz(space.out),...xyz(space.up),...xyz(space.front),space.length]
    const {activation,strain}=regionalDrive(nodes,tissueActivity(ankle))
    let tool,controls=[]
    if(probe){
      const {angle=0,t=.63}=probe
      const [cx,cz]=section(t)
      controls=[cx,cz,t,angle]
    }
    const axes=new Float64Array(6)
    invoke(engine.humanoit_volume_samples,values(frame),values(positions),values(controls),
      inOut(Float64Array,samples),output(Float64Array,axes))
    if(probe)tool={radius:.027,...probe,origin:axes.subarray(0,3),axis:axes.subarray(3)}
    const contact=bindSamples(samples,mesh.rest.length,tool,obstacles,previous)
    const solution=mesh.solve({activation,strain,stiffness,contact,iterations,refine,previous,dt,acceleration})
    const peak=new Float64Array(1)
    invoke(engine.humanoit_volume_surface,values(frame),values(samples),values(solution.displacement),
      values(contactInput(contact).support),solution.contact.depth??0,inOut(Float64Array,positions),output(Float64Array,peak))
    solution.peak=peak[0]
    return solution
  }
  return {simulate,mesh,nodes,node,sides,rows}
}
