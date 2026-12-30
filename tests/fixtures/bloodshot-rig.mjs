// A synthetic articulated figure. Exercise the same joint count as an editor
// rig and the real Blood game reduction and sparse GLB compaction paths.
// All dimensions, vertex colors, shape deltas and motion are authored here.
import * as T from 'three'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {reduceGameRig} from '../../src/rig/game.js'
import {compactGlb} from '../../src/rig/sparse.js'
import {readBlobs} from './bloodshot.mjs'

export function figureParts(count){
  const group=new T.Group(),root=new T.Group(),bones=[],segments=[],anchors=new Map()
  group.userData.ultrahuman={joints:1185,shapes:51}
  group.add(root)
  const position=(x,y,z=0)=>new T.Vector3(x,y,z)
  function joint(parent,name,x,y,z=0){
    const bone=new T.Bone(),p=position(x,y,z)
    bone.name=name
    bone.position.copy(p).sub(anchors.get(parent)??position(0,0))
    anchors.set(bone,p)
    parent.add(bone)
    bones.push(bone)
    return bone
  }
  const teal=0x1b9b9b,ink=0x172942,ivory=0xffe9c8,orange=0xff7436
  const up=position(0,1),point=new T.Vector3()
  let vertices=0
  const cheeks=[]
  function segment(bone,geometry,color,face=false){
    const n=geometry.attributes.position.count,ids=new Uint16Array(n*4),weights=new Float32Array(n*4)
    const tint=new Float32Array(n*3),rgb=new T.Color(color)
    for(let i=0;i<n;i++){
      ids[i*4]=bones.indexOf(bone)
      weights[i*4]=1
      rgb.toArray(tint,i*3)
      if(face){
        point.fromBufferAttribute(geometry.attributes.position,i)
        if(point.z>.10&&point.y<1.69)cheeks.push(vertices+i)
      }
    }
    geometry.deleteAttribute('uv')
    geometry.setAttribute('skinIndex',new T.BufferAttribute(ids,4))
    geometry.setAttribute('skinWeight',new T.BufferAttribute(weights,4))
    geometry.setAttribute('color',new T.BufferAttribute(tint,3))
    segments.push(geometry)
    vertices+=n
  }
  function ball(bone,p,a,b,c,color,face=false){
    segment(bone,new T.SphereGeometry(1,face?28:12,face?20:8)
      .scale(a,b,c).translate(...p),color,face)
  }
  function link(a,b,r,color){
    const p=anchors.get(a),q=anchors.get(b),v=q.clone().sub(p)
    const middle=p.clone().lerp(q,.5)
    const geometry=new T.CapsuleGeometry(r,Math.max(.001,v.length()-r*1.45),3,10)
    geometry.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,v.normalize()))
    segment(a,geometry.translate(...middle),color)
  }
  const hips=joint(joint(root,'root',0,0),'pelvis',0,.90)
  const spine=[0,1,2,3,4].reduce((parent,i)=>joint(parent,'spine_0'+(i+1),0,.98+.095*i),hips)
  const neck=joint(spine,'neck_01',0,1.49)
  const head=joint(joint(neck,'neck_02',0,1.55),'head',0,1.59)
  ball(hips,[0,.92,0],.188,.132,.133,ink)
  ball(hips,[0,1.025,0],.152,.082,.122,orange)
  ball(spine,[0,1.23,0],.194,.245,.138,teal)
  ball(spine,[0,1.29,.126],.066,.066,.017,ivory)
  ball(spine,[0,1.29,.14],.035,.035,.014,orange)
  link(neck,head,.062,ink)
  ball(head,[0,1.72,0],.175,.172,.162,ivory,true)
  ball(head,[0,1.734,.100],.162,.091,.080,ink)
  const arms=[]
  for(const [side,s] of [['l',1],['r',-1]]){
    const at=(parent,name,x,y,z=0)=>joint(parent,name+'_'+side,s*x,y,z)
    ball(head,[s*.165,1.727,0],.037,.068,.052,orange)
    ball(head,[s*.060,1.742,.173],.016,.028,.010,0x9ff9ed)
    const collar=at(spine,'clavicle',.085,1.405)
    const arm=at(collar,'upperarm',.227,1.365)
    const elbow=at(arm,'lowerarm',.415,1.13)
    const wrist=at(elbow,'hand',.543,.909,.058)
    arms.push({arm,elbow,wrist})
    ball(arm,[s*.225,1.365,0],.085,.09,.087,orange)
    link(arm,elbow,.060,ivory)
    ball(elbow,[s*.415,1.13,0],.057,.057,.057,ink)
    link(elbow,wrist,.055,teal)
    ball(wrist,[s*.56,.866,.058],.043,.067,.025,ink)
    for(const [i,digit] of ['thumb','index','middle','ring','pinky'].entries()){
      const a=i?i*.018+.516:.525,dx=i?.006*i-.005:-.014
      const y=i?.835:.877,h=i?.03-Math.abs(i-2)*.003:.024
      let prev=wrist
      for(let k=1;k<=3;k++){
        const tip=at(prev,digit+'_0'+k,a+dx*(k-1),y-h*(k-1),.066)
        if(k>1)link(prev,tip,.009,ivory)
        prev=tip
      }
    }
    const thigh=at(hips,'thigh',.108,.87)
    const calf=at(thigh,'calf',.145,.482,.03)
    const foot=at(calf,'foot',.165,.126)
    at(foot,'ball',.165,.07,.113)
    link(thigh,calf,.084,ivory)
    ball(calf,[s*.145,.482,.03],.076,.076,.076,ink)
    link(calf,foot,.073,teal)
    ball(foot,[s*.165,.078,.050],.092,.078,.159,ink)
    ball(foot,[s*.165,.069,.136],.092,.055,.09,orange)
  }
  // Non-deforming helpers exercise palette sizes and high joint indices.
  while(bones.length<count)joint(head,'Helper_'+bones.length,0,1.62)
  return {group,root,bones,anchors,geometry:mergeGeometries(segments),vertices,cheeks,arms,head,spine,up,position}
}

export async function figureGlb(profile){
  const {group,root,bones,geometry,vertices,cheeks,arms,head,spine,up,position}=figureParts(1185)
  const targets=[]
  for(let i=0;i<51;i++){
    const a=new Float32Array(vertices*3)
    for(let j=i;j<cheeks.length;j+=51)a[3*cheeks[j]+2]=.008
    targets.push(new T.BufferAttribute(a,3))
  }
  geometry.morphAttributes.position=targets
  geometry.morphTargetsRelative=true
  for(const i of cheeks)geometry.attributes.skinIndex.setX(i,bones.length-1)
  const body=new T.SkinnedMesh(geometry,new T.MeshStandardMaterial({vertexColors:true,roughness:.48}))
  body.name='Figure'
  group.updateMatrixWorld(true)
  const skeleton=new T.Skeleton(bones)
  body.bind(skeleton)
  group.add(body)
  if(profile)reduceGameRig(group,{root,bones,skeleton},{profile})
  const keys=[0,.4,.85,1.2,1.55,2,2.4],tracks=[]
  function turn(bone,axis,angles){
    const quat=new T.Quaternion(),values=[]
    for(const angle of angles)values.push(...quat.setFromAxisAngle(axis,angle*Math.PI/180).toArray())
    tracks.push(new T.QuaternionKeyframeTrack(bone.uuid+'.quaternion',keys,values))
  }
  const front=position(0,0,1)
  turn(arms[0].arm,front,[0,29,64,64,64,29,0])
  turn(arms[0].elbow,front,[0,47,97,97,97,47,0])
  turn(arms[0].wrist,front,[0,0,14,-28,14,0,0])
  turn(arms[1].arm,front,[0,8,12,14,12,8,0])
  turn(head,up,[0,5,16,12,16,5,0])
  turn(spine,front,[0,-2,-6,-7,-6,-2,0])
  const smile=keys.flatMap((_,i)=>targets.map(()=>[0,0,.85,1,.85,0,0][i]))
  tracks.push(new T.NumberKeyframeTrack(body.uuid+'.morphTargetInfluences',keys,smile))
  const animations=[new T.AnimationClip('Wave',-1,tracks)]
  const scene=new T.Scene()
  scene.add(root,body)
  const data=await readBlobs(()=>new GLTFExporter().parseAsync(scene,{binary:true,trs:true,animations}))
  return compactGlb(new Uint8Array(data))
}
