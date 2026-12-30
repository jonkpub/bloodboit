import {Vector2,Vector4} from 'three'
import {engine,input,invoke,output,request} from '../blood.js'
import {posedActions} from './posed-settings.js'
import {inheritSource} from '../studio/material-slots.js'
import {fidelitySettings} from '../portrait/fidelity-settings.js'

// Bind the rig once. Side-specific channels override shared channels in Blood.
const messages=request('skin.motion_messages')
const keys=[...posedActions,'depress']
export function bindSkinActions(names){
  const bindings=Int32Array.from(request('skin.bind',{names:names??[]}))
  const values=new Float64Array(keys.length*2)
  function side(start){
    const result={}
    for(let i=0;i<keys.length;i++)result[keys[i]]=values[start+i]
    return result
  }
  return raw=>{
    const samples=Array.isArray(raw)?raw.map(v=>Number.isFinite(v)?v:0):raw??[]
    invoke(engine.humanoit_skin_actions,input(Int32Array,bindings),input(Float64Array,samples),output(Float64Array,values))
    return {left:side(0),right:side(keys.length)}
  }
}

function unavailable(look,s,names){
  const creator=look.creatorMaterials
  const features=(s.faceFidelity?1:0)|(s.skinMotion?2:0)|
    (look.shade==='studio'&&look.renderStyle!=='anime'?4:0)|(inheritSource(look)?8:0)|
    (!creator?.enabled||['LOD0','LOD1','LOD2'].includes(creator.lod)?16:0)|(names?.length?32:0)
  return engine.humanoit_skin_unavailable(features,s.skinMotionColor??0,s.skinMotionRelief??0)
}
export function skinMotionUnavailable(look,settings,names){
  return messages[unavailable(look,settings,names)]
}

// Everything, including the diagnostic view and the artist layers, belongs
// to a single figure. Never keep results or raw arrays on shared rig data.
export function skinMotion(posed){
  const uniforms={
    skinMotionGain:{value:new Vector4(0,0,0,0)},skinMotionView:{value:0},
    motionDepress:{value:new Vector2()},
    motionUpperL:{value:new Vector4()},motionUpperR:{value:new Vector4()},
    motionLowerL:{value:new Vector4()},motionLowerR:{value:new Vector4()}
  }
  const gain=new Float64Array(5)
  let look={},names,decode,weights,active=false,reason=''
  function write(upper,lower,{raise,frown,squint,smile,sneer,purse,open,combined}){
    upper.value.set(raise,frown,squint,smile)
    lower.value.set(sneer,purse,open,combined)
  }
  function frame(raw,controls=names,next=look){
    if(controls!==names||!decode){
      names=controls
      decode=bindSkinActions(names)
    }
    weights=decode(raw)
    update(next)
  }
  function update(next){
    look=next
    if(!weights)weights=bindSkinActions()()
    const s=fidelitySettings(look)
    const status=unavailable(look,s,names)
    posed.update(look,status?null:weights)
    const moving=Object.values(weights.left).some(Boolean)||Object.values(weights.right).some(Boolean)
    const flags=(s.skinMotionProcedural?1:0)|(moving?2:0)|(posed.uniforms.poseCount.value?4:0)
    invoke(engine.humanoit_skin_motion,status,flags,s.skinMotionColor,s.skinMotionRelief,output(Float64Array,gain))
    reason=messages[gain[4]]
    active=!reason
    uniforms.motionDepress.value.set(weights.left.depress,weights.right.depress)
    write(uniforms.motionUpperL,uniforms.motionLowerL,weights.left)
    write(uniforms.motionUpperR,uniforms.motionLowerR,weights.right)
    uniforms.skinMotionGain.value.fromArray(gain)
  }
  return {uniforms,frame,update,get enabled(){return look.faceFidelity===true},get active(){return active},get reason(){return reason},get weights(){return weights}}
}

// Skip diagnostic colors for photos, thumbnails and exported comparisons.
// Return a cleanup so a failed render leaves the inspector exactly as it was.
export function suspendSkinInspection(...figures){
  // Check both surfaces before temporarily changing either inspector.
  for(const figure of figures){
    if(figure?.surface?.motion?.enabled&&figure.surface.overrides?.pending)
      throw Error('Skin maps are still loading. Retry the capture once the preview is ready.')
  }
  const restore=[]
  for(const figure of figures){
    const u=figure?.surface?.uniforms
    if(!u)continue
    const view=u.skinMotionView,light=u.skinLight?.value
    if(view?.value){
      const saved=view.value
      view.value=0
      restore.push(()=>{view.value=saved})
    }
    if(light?.z&&figure.surface.motion?.enabled){
      const saved=light.z
      light.z=0
      restore.push(()=>{light.z=saved})
    }
  }
  return ()=>{for(const undo of restore)undo()}
}
