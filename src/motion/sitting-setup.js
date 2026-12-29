import {request} from '../blood.js'

export function setupSitting(s){
  const defaults=request('seated.defaults')
  const {look,pose,amount,correctives}=defaults,footDetail={}
  for(const side of ['left','right']){
    footDetail[side]=Object.fromEntries(look.foot_detail[side].map(({key,value})=>[key,value]))
    Object.assign(s.digits[side]??={},defaults['digits_'+side])
  }
  Object.assign(s.look,{nailColor:look.nail_color,nailTint:look.nail_tint,footDetail,shade:look.shade})
  Object.assign(s,{pose,angles:{},translations:{},amount,poseOffsets:null,correctives})
  delete s.poseGround
  delete s.fittedArms
  delete s.keepRootHeight
  delete s.footContact
}

export function sittingView(camera,scale=1){
  return request('seated.sitting_view',{fov:camera?.fov||20,scale})
}
