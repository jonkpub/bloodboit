import {applyFeet} from '../extremities/foot-presets.js'
import {createFootDetail} from '../extremities/foot-detail.js'
import {syncToePlates,disposeToePlates} from '../extremities/toe-plates.js'
import {digitThumbnail,thumbnailFrame} from './digit-thumbnail.js'

export function footThumbnailCamera(anchor,positions,side){
  return thumbnailFrame('foot',{anchor},positions,side).camera
}

const recipe={
  part:'foot',apply:applyFeet,detail:createFootDetail,sync:syncToePlates,dispose:disposeToePlates,
  frame(body,positions,side,mesh,light){
    const frame=thumbnailFrame('foot',body,positions,side)
    light.key.target.position.copy(frame.light_target)
    light.setMood('nocturne',frame.mood)
    return frame.camera
  }
}
export function footThumbnail(ctx,item){return digitThumbnail(ctx,item,recipe)}
