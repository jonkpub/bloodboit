import * as T from 'three'
import {applyHands} from '../extremities/hand-presets.js'
import {createHandDetail} from '../extremities/hand-detail.js'
import {syncFingerNails,disposeFingerNails} from '../extremities/finger-nails.js'
import {digitThumbnail,thumbnailFrame} from './digit-thumbnail.js'

// Three.js resolves each raised plate's world transform. The neutral
// rig and all posed vertices then use the same Blood framing calculation.
function handFrame(body,positions,side,mesh){
  const points=[],v=new T.Vector3()
  mesh?.updateMatrixWorld()
  mesh?.traverse(node=>{
    if(node.userData.fingerJoint==null||!node.isMesh)return
    const attr=node.geometry.attributes.position
    for(let i=0;i<attr.count;i++){
      v.fromBufferAttribute(attr,i).applyMatrix4(node.matrixWorld)
      points.push(v.x,v.y,v.z)
    }
  })
  return thumbnailFrame('hand',body,positions,side,points)
}

export function handThumbnailCamera(body,positions,side,mesh){
  return handFrame(body,positions,side,mesh).camera
}

const recipe={
  part:'hand',apply:applyHands,detail:createHandDetail,sync:syncFingerNails,dispose:disposeFingerNails,
  frame(body,positions,side,mesh,light){
    const frame=handFrame(body,positions,side,mesh)
    const {key,fill}=light
    key.target.position.copy(frame.key_target)
    light.setMood('nocturne',frame.mood)
    key.position.copy(frame.key_offset).add(key.target.position)
    fill.position.copy(frame.fill_offset).add(fill.target.position)
    return frame.camera
  }
}
export function handThumbnail(ctx,item){return digitThumbnail(ctx,item,recipe)}
