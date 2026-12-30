// Fit once per rest shape. Blood owns the weighted joint solves, the
// floor and neighbor constraints, and the per-ray bend record.
import {collect,engine,input,inOut,invoke,output} from '../blood.js'
import {normals} from '../math/mesh.js'
import {digitSettings,digitValues} from '../dynamics/digit-settings.js'
import {bendKeys,springProfile} from '../dynamics/toe-spring.js'
import {toes} from './controls.js'
import {restProfile} from './rest-profile.js'
import {vertexNormals} from './local-normals.js'

const defaults=restProfile()
const encoder=new TextEncoder()
const json=value=>input(Uint8Array,encoder.encode(JSON.stringify(value)))
const scalars=value=>input(Float64Array,value)
const indices=value=>input(Uint32Array,value)
const tipKeys=toes.map(name=>name+'Dip')

function options({spring,floor,load,moving,curl,tip,applied}={}){
  const profile={floor:floor??0,load:load??0,moving:!!moving}
  if(spring){
    const {rest,strength,k,damping,friction,yieldM}=spring
    profile.spring={rest:Array.from(rest),strength,k,damping,friction,yield_m:yieldM}
  }else{
    profile.curl=defaults.curl.map((v,i)=>Number.isFinite(curl?.[i])?curl[i]:v)
    if(Number.isFinite(tip))profile.tip=tip
  }
  if(applied)profile.applied=digitValues(applied,bendKeys)
  return profile
}

function saveBends(angles,record){
  if(!record)return
  for(const [i,name] of toes.entries()){
    const k=i*4+1
    if(!angles[k])continue
    record[name+'Mtp']=angles[k+1]
    record[name+'Ip']=angles[k+2]
    if(i)record[name+'Dip']=angles[k+3]
  }
}

function bind(body,side,skin,rest,manual=false){
  const {positions,joints,rotations}=rest
  const plan=collect(engine.humanoit_bind_relax,Float64Array,4096,
    json({joint_names:body.jointNames}),+(side==='right'),scalars(positions),scalars(joints),
    scalars(rotations),indices(skin.offsets),indices(skin.jointIds),scalars(skin.weights),
    indices(manual?[]:body.triangles))
  const ids=plan.subarray(5,5+plan[4])
  const points=new Float64Array(3*ids.length),angles=new Float64Array(21)
  let shade
  return (source,out,amount,profile,record)=>{
    const p=source.positions
    if(p.length!==plan[0]*3||out.positions.length!==p.length)
      throw RangeError('Toe binding belongs to a different mesh.')
    for(let i=0,k=0;i<ids.length;i++,k+=3){
      const j=3*ids[i]
      points[k]=p[j]
      points[k+1]=p[j+1]
      points[k+2]=p[j+2]
    }
    const settings={amount,profile:options(profile??undefined),inspect:!!profile?.inspect,manual,
      narrow:out.positions instanceof Float32Array,digits:digitSettings(source.digits,tipKeys)}
    invoke(engine.humanoit_fitted_relax,scalars(plan),json(settings),scalars(source.poseEuler??[]),
      inOut(Float64Array,points),scalars(source.joints),scalars(source.rotations),
      output(Float64Array,out.joints),output(Float64Array,out.rotations),output(Float64Array,angles))
    if(!angles[0])return false
    if(p!==out.positions)out.positions.set(p)
    for(let i=0,k=0;i<ids.length;i++,k+=3){
      const j=3*ids[i]
      out.positions[j]=points[k]
      out.positions[j+1]=points[k+1]
      out.positions[j+2]=points[k+2]
    }
    if(!manual){
      if(profile?.spring&&source.normals){
        shade??=vertexNormals(plan[0],body.triangles,ids)
        shade(out.positions,source.normals,out.normals)
      }else normals(out.positions,body.triangles,out.normals)
    }
    saveBends(angles,record)
    return true
  }
}

// Return the incoming object on an idle frame. Each side owns scratch
// arrays; seeking always starts from the caller's unrelaxed pose.
export function createToeRelax(body,model){
  const feet={}
  const rest={positions:model.restPositions,joints:model.restJoints,rotations:model.restRotations}
  return (source,side,amount,profile,record)=>{
    if(!(amount>0))return source
    const {apply,out}=feet[side]??={
      apply:bind(body,side,model.skin,rest),
      out:{positions:model.positions.slice(),rotations:model.rotations.slice(),joints:model.joints.slice(),
        normals:new Float32Array(model.positions.length),skinMatrices:null,localTRS:null}
    }
    return apply(source,out,amount,profile,record)?{...source,...out}:source
  }
}

// Manual fitting owns fresh pose buffers and computes final normals later.
// Keep the skin palette and never annotate the reusable poser object.
export function manualSprings(body){
  const bound={}
  return (out,rest,digits)=>{
    if(!rest?.rotations||!out.skin||out.localTRS)return out
    const pose={}
    for(const side of ['left','right']){
      const spring=springProfile(digits,side)
      if(!spring)continue
      if(bound[side]?.rest!==rest.positions||bound[side].skin!==out.skin){
        bound[side]={rest:rest.positions,skin:out.skin,apply:bind(body,side,out.skin,rest,true)}
      }
      const load=(digits[side]?.padCompression??digits.padCompression??50)*.01
      bound[side].apply(out,out,1,{spring,load},pose[side]={})
    }
    return {...out,springPose:pose}
  }
}
