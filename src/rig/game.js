// Keep the fitted A-pose. Profile names identify homologous joints for
// retargeting, while the local bind frames still belong to this character.
import {engine,input,output,invoke} from '../blood.js'
const mixamo={pelvis:'mixamorigHips',spine_01:'mixamorigSpine',spine_03:'mixamorigSpine1',spine_05:'mixamorigSpine2',
  neck_01:'mixamorigNeck',head:'mixamorigHead'}
const godot={pelvis:'Hips',spine_01:'Spine',spine_03:'Chest',spine_05:'UpperChest',neck_01:'Neck',head:'Head'}
const ue5={pelvis:'pelvis',spine_01:'spine_01',spine_03:'spine_03',spine_05:'spine_05',neck_01:'neck_01',head:'head'}
const twistBase=['upperarm_twist_01','lowerarm_twist_01','thigh_twist_01','calf_twist_01']
const godotTwists={upperarm_twist_01:'UpperArmTwist',lowerarm_twist_01:'LowerArmTwist',
  thigh_twist_01:'UpperLegTwist',calf_twist_01:'LowerLegTwist'}
const mixamoTwists={upperarm_twist_01:'ArmTwist',lowerarm_twist_01:'ForeArmTwist',
  thigh_twist_01:'UpLegTwist',calf_twist_01:'LegTwist'}
const godotPhalanx={Thumb:['Metacarpal','Proximal','Distal'],default:['Proximal','Intermediate','Distal']}

for(const [side,s] of [['Left','l'],['Right','r']]){
  const mixamoLimbs={clavicle:'Shoulder',upperarm:'Arm',lowerarm:'ForeArm',hand:'Hand',thigh:'UpLeg',calf:'Leg',foot:'Foot',ball:'ToeBase'}
  const godotLimbs={clavicle:'Shoulder',upperarm:'UpperArm',lowerarm:'LowerArm',hand:'Hand',thigh:'UpperLeg',calf:'LowerLeg',foot:'Foot',ball:'Toes'}
  for(const [source,target] of Object.entries(mixamoLimbs)){
    const key=source+'_'+s
    mixamo[key]='mixamorig'+side+target
    godot[key]=side+godotLimbs[source]
    ue5[key]=key
  }
  for(const digit of ['Thumb','Index','Middle','Ring','Pinky']){
    const phalanx=godotPhalanx[digit]??godotPhalanx.default
    const godotDigit=digit==='Pinky'?'Little':digit
    for(let j=1;j<=3;j++){
      const key=digit.toLowerCase()+'_0'+j+'_'+s
      mixamo[key]='mixamorig'+side+'Hand'+digit+j
      godot[key]=side+godotDigit+phalanx[j-1]
      ue5[key]=key
    }
  }
}

// Mixamo's own FBX files separate the prefix with a colon. Three.js removes
// it from animation paths, so the colon-free names stay the default.
const withColon=names=>Object.fromEntries(Object.entries(names).map(([key,name])=>[key,name.replace('mixamorig','mixamorig:')]))
const mixamoTwistNames=Object.fromEntries(
  ['l','r'].flatMap(s=>twistBase.map(t=>[t+'_'+s,'mixamorig'+(s==='l'?'Left':'Right')+mixamoTwists[t]])))
export const gameRigProfiles={
  mixamo:{id:'mixamo',naming:'Mixamo',names:mixamo,twists:mixamoTwistNames},
  mixamoColon:{id:'mixamoColon',naming:'Mixamo (mixamorig: prefix)',names:withColon(mixamo),twists:withColon(mixamoTwistNames)},
  godot:{id:'godot',naming:'Godot Humanoid',names:godot,twists:Object.fromEntries(
    ['l','r'].flatMap(s=>twistBase.map(t=>[t+'_'+s,(s==='l'?'Left':'Right')+godotTwists[t]])))},
  ue5:{id:'ue5',naming:'UE5 Mannequin',names:ue5,twists:Object.fromEntries(
    ['l','r'].flatMap(s=>twistBase.map(t=>[t+'_'+s,t+'_'+s])))}
}

const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true})
const MESSAGES=new Uint8Array(256)

function encodeNames(names){
  const parts=[],offsets=new Uint32Array(names.length+1)
  let total=0
  for(let i=0;i<names.length;i++){
    const bytes=encoder.encode(names[i])
    parts.push(bytes)
    offsets[i]=total
    total+=bytes.length
  }
  offsets[names.length]=total
  const bytes=new Uint8Array(total)
  for(let i=0;i<parts.length;i++)bytes.set(parts[i],offsets[i])
  return {bytes,offsets}
}

// Several helper joints can map to the same parent. Merge those weights
// and pad unused slots with zeroes as required by glTF. The scene graph,
// weight remapping and profile naming all execute in humanoit.rig.
export function reduceGameRig(out,{root,bones,skeleton,segmentDrivers},{profile='mixamo',preserveTwists=false}={}){
  const spec=gameRigProfiles[profile]
  if(!spec)throw Error('Unsupported game rig profile: '+profile)
  const objects=[]
  out.traverse(obj=>objects.push(obj))
  const indices=new Map(objects.map((obj,i)=>[obj,i]))
  const rootIndex=indices.get(root)
  if(rootIndex===undefined||!Array.isArray(bones)&&!ArrayBuffer.isView(bones))
    throw RangeError('Invalid game skeleton graph.')
  const nodeCount=objects.length
  const names=encodeNames(objects.map(obj=>String(obj.name??'')))
  const nodeParent=new Int32Array(nodeCount)
  const xforms=new Float64Array(nodeCount*10)
  const isBone=new Uint8Array(nodeCount)
  for(let i=0;i<nodeCount;i++){
    const obj=objects[i]
    nodeParent[i]=obj.parent&&indices.has(obj.parent)?indices.get(obj.parent):-1
    const o=i*10,p=obj.position,q=obj.quaternion,s=obj.scale
    xforms[o]=p.x;xforms[o+1]=p.y;xforms[o+2]=p.z
    xforms[o+3]=q.x;xforms[o+4]=q.y;xforms[o+5]=q.z;xforms[o+6]=q.w
    xforms[o+7]=s.x;xforms[o+8]=s.y;xforms[o+9]=s.z
    isBone[i]=obj.isBone?1:0
  }
  const rigBones=new Uint32Array(bones.length)
  for(let i=0;i<bones.length;i++){
    const id=indices.get(bones[i])
    if(id===undefined)throw RangeError('Invalid game skeleton graph.')
    rigBones[i]=id
  }
  const drivers=new Int32Array(bones.length).fill(-1)
  if(segmentDrivers)for(let i=0;i<bones.length;i++){
    const d=segmentDrivers[i]
    if(Number.isInteger(d))drivers[i]=d
  }
  const meshes=[]
  const geometryIds=new Map()
  let totalSkin=0
  out.traverse(obj=>{
    if(!obj.isSkinnedMesh)return
    const geometry=obj.geometry
    const attributes=geometry?.attributes
    const skinIndex=attributes?.skinIndex,skinWeight=attributes?.skinWeight
    if(!skinIndex||!skinWeight)throw TypeError('Invalid game skin attributes.')
    const ids=skinIndex.array,weights=skinWeight.array
    if(!ids||!weights||typeof ids.length!=='number'||typeof weights.length!=='number')
      throw TypeError('Invalid game skin attributes.')
    if(skinIndex.itemSize===4&&skinWeight.itemSize===4&&
      (ids.length!==weights.length||ids.length%4!==0))
      throw Error('Invalid game skin influence.')
    let gid=geometryIds.get(geometry)
    if(gid===undefined){gid=geometryIds.size;geometryIds.set(geometry,gid)}
    const meta={skinned:1,skeleton:obj.skeleton===skeleton?0:1,geometry:gid,
      indexItem:skinIndex.itemSize,weightItem:skinWeight.itemSize,ids,weights,offset:totalSkin}
    totalSkin+=ids.length
    if(!Number.isSafeInteger(totalSkin)||totalSkin>0xffffffff)
      throw RangeError('Invalid game skin attributes.')
    meshes.push(meta)
  })
  if(meshes.some(m=>m.ids.length!==m.weights.length))throw Error('Invalid game skin influence.')
  const meshMeta=new Uint32Array(meshes.length*5)
  const meshOffsets=new Uint32Array(meshes.length+1)
  const skinIndices=new Uint32Array(totalSkin)
  const skinWeights=new Float32Array(totalSkin)
  let offset=0
  for(let i=0;i<meshes.length;i++){
    const m=meshes[i],o=i*5
    meshMeta[o]=m.skinned;meshMeta[o+1]=m.skeleton;meshMeta[o+2]=m.geometry
    meshMeta[o+3]=m.indexItem;meshMeta[o+4]=m.weightItem
    meshOffsets[i]=offset
    skinIndices.set(m.ids,offset)
    skinWeights.set(m.weights,offset)
    offset+=m.ids.length
  }
  meshOffsets[meshes.length]=offset
  const outParent=new Int32Array(nodeCount)
  const outXforms=new Float64Array(nodeCount*10)
  const outBones=new Uint32Array(bones.length)
  const outNames=new Uint8Array(Math.max(128*bones.length,1))
  const outNameOffsets=new Uint32Array(bones.length+1)
  const outSkinIndices=new Uint32Array(totalSkin)
  const outSkinWeights=new Float32Array(totalSkin)
  const status=new Uint32Array(4)
  invoke(engine.humanoit_rig_game_reduce,
    input(Uint8Array,names.bytes),input(Uint32Array,names.offsets),
    input(Int32Array,nodeParent),input(Float64Array,xforms),input(Uint8Array,isBone),
    input(Uint32Array,rigBones),input(Int32Array,drivers),
    input(Uint32Array,meshMeta),input(Uint32Array,meshOffsets),
    input(Uint32Array,skinIndices),input(Float32Array,skinWeights),
    input(Uint8Array,encoder.encode(profile)),Number(Boolean(preserveTwists)),
    0,rootIndex,
    output(Int32Array,outParent),output(Float64Array,outXforms),
    output(Uint32Array,outBones),output(Uint8Array,outNames),output(Uint32Array,outNameOffsets),
    output(Uint32Array,outSkinIndices),output(Float32Array,outSkinWeights),
    output(Uint8Array,MESSAGES),output(Uint32Array,status))
  if(status[0]){
    const length=Math.min(status[1],MESSAGES.length)
    throw Error(decoder.decode(MESSAGES.subarray(0,length)))
  }
  const keptCount=status[1],nameBytes=status[2]
  // Apply parent changes and local transforms computed in Blood, preserving
  // the identity of every Three.js object.
  for(let i=1;i<nodeCount;i++){
    if(outParent[i]===nodeParent[i])continue
    const obj=objects[i]
    if(outParent[i]>=0){
      objects[outParent[i]].add(obj)
      const o=i*10
      obj.position.set(outXforms[o],outXforms[o+1],outXforms[o+2])
      obj.quaternion.set(outXforms[o+3],outXforms[o+4],outXforms[o+5],outXforms[o+6])
      obj.scale.set(outXforms[o+7],outXforms[o+8],outXforms[o+9])
    }
  }
  for(let i=1;i<nodeCount;i++){
    if(outParent[i]<0)objects[i].removeFromParent()
  }
  const kept=[]
  for(let i=0;i<keptCount;i++){
    const node=outBones[i],bone=objects[node]
    kept.push(bone)
    const start=outNameOffsets[i],end=outNameOffsets[i+1]
    if(end<=nameBytes&&end>=start)bone.name=decoder.decode(outNames.subarray(start,end))
  }
  const geometryApplied=new Set()
  for(let i=0;i<meshes.length;i++){
    const m=meshes[i]
    if(geometryApplied.has(m.geometry))continue
    geometryApplied.add(m.geometry)
    const start=meshOffsets[i],end=meshOffsets[i+1]
    const ids=m.ids,weights=m.weights
    const nextIds=outSkinIndices.subarray(start,end)
    const nextWeights=outSkinWeights.subarray(start,end)
    if(ids.set){ids.set(nextIds);weights.set(nextWeights)}
    else for(let k=0;k<ids.length;k++){ids[k]=nextIds[k];weights[k]=nextWeights[k]}
  }
  root.updateMatrixWorld(true)
  skeleton.bones=kept
  skeleton.boneInverses=[]
  skeleton.init()
  Object.assign(out.userData.ultrahuman,{
    preset:'game',profile:spec.id,naming:spec.naming,up:'Y',joints:kept.length,body:kept.length,face:0,shared:0,
    limitations:['Retarget animation to the fitted A-pose','Facial animation uses blendshapes only','No independent Mouth Close pose','No tongueRoll channel']
  })
}
