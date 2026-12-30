// The joints and rings in this test are synthetic. The numeric reference
// values come from the Humanoit 1.4.0 editor using the same rig.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {request} from '../../src/blood.js'
import {digitControls,digitPresets} from '../../src/extremities/controls.js'
import {digitAngles} from '../../src/extremities/angles.js'
import {createDigitSculpt} from '../../src/extremities/sculpt.js'

function near(actual,expected,epsilon=2e-7){
  assert.equal(actual.length,expected.length)
  for(let i=0;i<expected.length;i++)
    assert.ok(Math.abs(actual[i]-expected[i])<epsilon,`component ${i}: ${actual[i]} vs ${expected[i]}`)
}

test('the fitted editor shares the editable OK controls with Hand Studio',()=>{
  const ok=digitPresets.ok
  assert.equal(ok.label,'OK')
  assert.equal(ok.area,'Hands')
  assert.deepEqual(ok.values,request('hands.preset_values').ok)
  for(const [id,value] of Object.entries(ok.values)){
    const control=digitControls.find(c=>c.id===id&&c.area==='Hands')
    assert.ok(control&&control.kind==='pose'&&value>=control.min&&value<=control.max,id)
  }
  const pose=digitAngles(ok.values)
  for(const side of ['l','r']){
    near(pose['thumb_01_'+side],[-21,9,9])
    near(pose['index_01_'+side],[-9,8.82,28])
    near(pose['index_02_'+side],[0,0,47])
    near(pose['middle_02_'+side],[0,0,-13])
  }
})

test('gesture deltas preserve base joint rotations and an explicit zero on one hand',()=>{
  const base={hand_l:[-8,12,40],index_01_r:[5,-2,1]}
  const pose=digitAngles({grip:48,pinch:19,palmCup:22,wristDeviation:9,fingerSpread:30,
    left:{grip:0,indexPip:32},right:{thumbOpposition:11,ringRoll:-4}},base,'study',.75)
  near(pose.hand_l,[-8,21,40])
  near(pose.hand_r,[0,9,0])
  near(pose.thumb_02_l,[0,0,1.71])
  near(pose.index_01_r,[5,3.7288,31.15])
  near(pose.index_02_l,[0,0,46.345])
  near(pose.ring_01_r,[-4,-2.604,28.43])
  near(pose.pinky_03_l,[0,0,.2166])
  assert.deepEqual(base,{hand_l:[-8,12,40],index_01_r:[5,-2,1]})
})

test('fitted palm, finger and web edits are repeatable and keep the input rig intact',()=>{
  const {data,rest,samples}=handFixture()
  const original=structuredClone(rest)
  const sculpt=createDigitSculpt(data)
  const shape={indexLength:8,palmWidth:5,thumbWebDepth:1,
    left:{indexLength:0,palmWidth:-2},right:{wristWidth:5}}
  const fit=values=>sculpt(rest,values,{deferCalves:true})
  assert.equal(fit({}),rest)
  const mesh=fit(shape)
  const xyz=(arr,i)=>arr.subarray(3*i,3*i+3)
  near(xyz(mesh.joints,samples.left.index.tip),[.52156,1,.157])
  near(xyz(mesh.joints,samples.right.index.tip),[-.5231,1,.16156])
  near(xyz(mesh.joints,samples.right.thumb.first),[-.55494171,1.014,.032])
  near(xyz(mesh.joints,samples.left.pinky.hinge),[.45884,1,.126])
  near(xyz(mesh.positions,198),[.52466148,.99354738,.158])
  near(xyz(mesh.positions,602),[.51186371,1,.018])
  near(xyz(mesh.positions,825),[-.53066450,.99587566,.14862880])
  near(xyz(mesh.positions,1071),[-.47031650,1,.155])
  assert.equal(mesh.normals.length,rest.positions.length)
  assert.ok(mesh.normals.every(Number.isFinite))
  const saved=structuredClone(mesh)
  fit({palmDepth:12,ringLength:-6})
  assert.deepEqual(fit(shape),saved)
  assert.deepEqual(rest,original)
  assert.deepEqual(data.anchor,original.positions)
})

function handFixture(){
  const jointNames=['root'],joints=[0,0,0],rotations=[0,0,0,1]
  const positions=[],triangles=[],offsets=[0],jointIds=[],weights=[],samples={}
  function vertex(x,y,z,id,second){
    positions.push(x,y,z)
    jointIds.push(id)
    weights.push(second ? .82 : 1)
    if(second){jointIds.push(second);weights.push(.18)}
    offsets.push(jointIds.length)
  }
  for(const sign of [1,-1]){
    const side=sign>0?'left':'right',tag='_'+side[0],s=Math.SQRT1_2
    const make=(key,x,y,z)=>{
      const id=jointNames.length
      jointNames.push(key+tag)
      joints.push(sign*(.50+x),1+y,z)
      if(sign>0)rotations.push(0,-s,0,s)
      else rotations.push(s,0,-s,0)
      return id
    }
    const wrist=make('hand',0,0,0)
    make('wrist_twist',-.002,0,.013)
    samples[side]={}
    for(const [d,name] of ['thumb','index','middle','ring','pinky'].entries()){
      const x=[.052,.022,0,-.021,-.042][d],y=d===0?.014:0
      const root=d===0?.032:.1-Math.max(0,d-2)*.003
      const first=make(name+'_01',x,y,root)
      const hinge=make(name+'_02',x,y,root+.032)
      const tip=make(name+'_03',x,y,root+.057)
      make(name+'_02_half',x+1e-7,y,root+.032-1e-7)
      const base=positions.length/3
      samples[side][name]={first,hinge,tip,base}
      const rings=[-.004,.006,.016,.026,.030,.035,.045,.058,.063,.070,.078,.083]
      for(const [i,z] of rings.entries()){
        for(let k=0;k<10;k++){
          const t=k*Math.PI/5,r=.0092-.021*z
          vertex(sign*(.5+x+r*Math.cos(t)+.012*z),1+y+.85*r*Math.sin(t),root+z,
            i<5?first:i<8?hinge:tip,i<2?wrist:0)
          if(i){
            const a=base+(i-1)*10+k,b=base+(i-1)*10+(k+1)%10
            triangles.push(a,b,a+10,b,b+10,a+10)
          }
        }
      }
    }
    const bridge=positions.length/3
    for(let iy=0;iy<6;iy++)for(let ix=0;ix<6;ix++){
      vertex(sign*(.49+.011*ix),1+.003*iy,.018+.012*iy,
        samples[side].index.first,samples[side].thumb.hinge)
      if(ix&&iy){
        const p=bridge+6*iy+ix
        triangles.push(p-7,p-1,p,p-6,p-7,p)
      }
    }
  }
  const anchor=Float32Array.from(positions)
  const data={jointNames,anchor,triangles:Uint32Array.from(triangles),offsets:Uint32Array.from(offsets),
    jointIds:Uint16Array.from(jointIds),weights:Float32Array.from(weights)}
  return {data,rest:{positions:anchor.slice(),joints:Float32Array.from(joints),rotations:Float32Array.from(rotations)},samples}
}
