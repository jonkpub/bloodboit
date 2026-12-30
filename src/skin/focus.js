import {engine,input,output,invoke} from '../blood.js'

// Cache the template vertex. Read posed attributes through Three.js to
// support both normalized and interleaved buffers.
const cheeks=new WeakMap()
export function inspectCheek(stage,view){
  const {figure,camera,orbit}=stage
  const a=figure.body.anchor
  let vertex=cheeks.get(a)
  if(vertex===undefined){
    const index=new Uint32Array(1)
    invoke(engine.humanoit_skin_cheek,input(Float64Array,a),output(Uint32Array,index))
    vertex=index[0]
    cheeks.set(a,vertex)
  }
  const {position,normal}=figure.geometry.attributes
  const p=orbit.target.clone().fromBufferAttribute(position,vertex)
  const n=camera.position.clone().fromBufferAttribute(normal,vertex)
  const frame=new Array(6)
  invoke(engine.humanoit_skin_focus,camera.aspect,input(Float64Array,p.toArray()),input(Float64Array,n.toArray()),
    input(Float64Array,figure.group.position.toArray()),output(Float64Array,frame))
  view.restore({target:frame.slice(0,3),position:frame.slice(3)})
}
