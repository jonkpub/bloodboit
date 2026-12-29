import {performanceSettings} from '../head/performance.js'
import {faceSettings} from '../head/catalog.js'
export {faceSettings}
import {activeDetail} from '../epic/breasts.js'
import {loadEpic} from '../epic/index.js'
import {studioLook} from '../studio/fabric.js'
import {usesFootContact,requireFootContact} from '../extremities/foot-contact.js'

import {engine as core,request,input,output,inOut,invoke} from '../blood.js'
export {names,order,presetsFor,defaultPresetFor,engines} from './studio-presets.js'

export function lookFor(key,engine){
  return {...studioLook,...request('editor.look',{engine,preset:key})}
}
export function project(key,engine='epic'){
  const state=request('editor.project',{engine,preset:key})
  state.head=faceSettings()
  state.look={...studioLook,...state.look}
  return state
}

const cache={}
export function getEngine(key,onProgress){
  if(!cache[key])cache[key]=Promise.resolve().then(async()=>{
    if(key==='epic'){
      const b=await loadEpic({native:false,onProgress:f=>onProgress?.(f*.59)})
      if(typeof window!=='undefined'){
        await Promise.all([b.enableReference(),!location.pathname.endsWith('/lab.html')&&b.enableHead({onProgress:f=>onProgress?.(.59+f*.39)})])
      }
      onProgress?.(1)
      return b
    }
    const {loadBody,controls,defaults,presets,poses}=await import('../body/index.js')
    const data=await loadBody({onProgress})
    return {...data,engine:'momentum',controls:controls.map(c=>({...c,metric:c.id==='height',group:c.group==='Body'?'Global':c.group})),defaults,presets,poses,
      triangles:data.indices}
  }).catch(e=>{delete cache[key];throw e})
  return cache[key]
}

// Both solvers normally put the lowest vertex on the floor. Lifting both
// feet would therefore pull the pelvis down by the height of the lift.
// Keep the starting ground correction relative to the fitted root. Still
// allow the floor to push up, and preserve explicit root translations.
export function calculate(body,s,extra={}) {
  const source=body?.contactBody??body
  // Preserve dormant digit settings when the character has no soles.
  const savedDigits=source&&!source.soles?null:s.digits
  const digits='digits' in extra?extra.digits:savedDigits
  if(s.footContact||usesFootContact(digits))requireFootContact(source,s.engine)
  const m=evaluate(body,s,extra,digits)
  if(s.poseGround!=null&&!s.keepRootHeight&&Object.keys(s.angles).length){
    const translation=s.translations[s.engine==='epic'?'root':'body_world']?.[1]??0
    const lift=core.humanoit_lift(s.poseGround,translation,m.restJoints[1],m.joints[1])
    if(lift>0){
      for(const a of [m.positions,m.joints])invoke(core.humanoit_raise,inOut(Float64Array,a),lift)
      if(m.localTRS)m.localTRS[1]+=lift
    }
  }
  return m
}

function evaluate(body,s,extra,digits) {
  // Only the survey's Studio pose was calibrated with the optional
  // contact relaxation. The rest pose, the A-pose and the other poses retain
  // their original skeleton-reproducible surfaces.
  if(s.engine==='epic')return body.evaluate(s.targets,s.pose,{
    surfaceRelief:s.pose==='study'&&s.custom&&s.detail?.survey?true:undefined,
    fittedArms:s.fittedArms===true&&s.pose==='relaxed'&&s.detail?.proportionVersion===2,
    reference:s.reference,creatorFit:s.ranges?.creatorFit===true,source:s.preset,blend:s.blend,detail:activeDetail(s),prior:s.prior,
    clean:s.custom!==false&&s.clean,bodyDelta:s.bodyDelta??1,sourceRaw:s.sourceRaw,solved:s.solved,digits:s.digits,head:performanceSettings(s),...extra,
    ground:!(s.poseOffsets&&s.keepRootHeight===true),footContact:s.footContact,
    correctives:s.correctives,amount:s.amount/100,poseOffsets:s.poseOffsets,translations:s.translations,
    angles:Object.keys(s.angles).length?s.angles:undefined
  })
  const values={...body.defaults,...s.targets}
  const degrees=new Float64Array(130),poseDeltas=new Float32Array(130)
  for(const [key,v] of Object.entries(s.angles))if(+key>=0&&+key<degrees.length)degrees[+key]=Number(v)
  invoke(core.humanoit_pose_deltas,input(Float64Array,degrees),output(Float32Array,poseDeltas))
  const contact=body.soles?{digits,footContact:s.footContact,ground:!(s.poseOffsets&&s.keepRootHeight===true)}:null
  const m=body.evaluate(values,s.pose,{...contact,correctives:s.correctives,poseDeltas,angles:s.angles,translations:s.translations,posePreview:extra.posePreview})
  return {...m,values,stature:values.height}
}

// Sitting is still used by saved projects and the seated motion clip.
export const poseChoices=poses=>Object.entries(poses).filter(([id])=>id!=='sitting')

export const epicPoseControls=request('editor.controls',{engine:'epic'})
export const momentumPoseControls=request('editor.controls',{engine:'momentum'})
export function poseLabels(engine){
  return engine==='epic'?epicPoseControls:momentumPoseControls
}
