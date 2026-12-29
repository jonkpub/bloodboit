import {request} from '../blood.js'
import {fingerNailGroup} from '../extremities/finger-nails.js'
import {fingerNailOverlaps} from '../extremities/finger-nail-overlap.js'

const pending=new WeakMap()

export function checkFingerNails(stage,output){
  pending.get(stage)?.()
  const {body,mesh,geometry}=stage.figure
  const hits=fingerNailOverlaps(body,geometry.attributes.position.array,fingerNailGroup(mesh))
  const status=request('digitpanel.nail.status',{hits,shade:stage.look?.shade??''})
  output.classList.toggle('overlap',status.overlap)
  output.textContent=status.text

  // A result applies to one pose. The next figure update only clears it.
  function clear(){
    output.textContent=''
    output.classList.remove('overlap')
    stage.onUpdate.delete(clear)
    pending.delete(stage)
  }
  pending.set(stage,clear)
  stage.onUpdate.add(clear)
}
