// Square expression charts have their own slots, separate from body UVs.
import {request} from '../blood.js'

const schema=request('skin.pose_schema')
export const {actions:posedActions,channels:posedChannels,slots:posedSlots,defaults:posedDefaults}=schema
export const poseKey=id=>'posed'+id[0].toUpperCase()+id.slice(1)

export function normalizePosed(look={}){
  const values={}
  for(const id of Object.keys(posedDefaults)){
    const v=look[id]
    if(typeof v==='boolean'||Number.isFinite(v))values[id]=v
  }
  return request('skin.posed',values)
}

export function validatePoseCharts(items){
  const charts={}
  for(const id of posedSlots){
    if(!items[id])continue
    const {width,height}=items[id]
    charts[id]={width:Number.isFinite(width)?width:null,height:Number.isFinite(height)?height:null}
  }
  const error=request('skin.charts',charts)
  if(error)throw Error(error)
}
