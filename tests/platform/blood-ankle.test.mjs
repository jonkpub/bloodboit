import assert from 'node:assert/strict'
import test from 'node:test'
import {engine,input,output,invoke} from '../../src/blood.js'
import {ankleUnits,anklePath,solveAnkle,pedalStep,legBalance,segments} from '../../src/dynamics/ankle-mechanics.js'
import {equilibrium,availability} from '../../src/dynamics/series-fibre.js'

const near=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`)

test('a fitted motor keeps unit order, zero strength and timing through an irregular pedal sequence',()=>{
  const units=ankleUnits(.415,1.125,{medial:.013,soleus:-.016})
  units.reverse()
  units[1].max=0
  const state=solveAnkle(units,{angle:.17,knee:.13,time:0,command:0})
  const original=structuredClone(state)
  let previous=state,time=0
  for(let i=0;i<96;i++){
    const dt=[1/240,1/60,1/80,.04][i%4]
    const next=pedalStep(units,previous,{dt,command:i<45?.73:0,load:18,minimum:-.1,limit:.38,knee:.13})
    time+=dt
    near(next.time,time)
    near(next.omega,(next.angle-previous.angle)/dt)
    assert.ok(next.angle>=-.1&&next.angle<=.38)
    near(next.net,next.torque-18-3*next.omega-.22*(next.omega-(previous.omega??0))/dt)
    if(next.angle===-.1||next.angle===.38)near(next.net+next.stop,0)
    else assert.equal(next.stop,0)
    assert.deepEqual(next.fibres.map(f=>f.name),units.map(u=>u.name))
    assert.equal(next.fibres[1].force,0)
    previous=next
  }
  assert.deepEqual(state,original)
  for(const t of [time,time-.02,time+.13]){
    const pose={time:t,angle:.12,knee:.53,command:.48}
    assert.deepEqual(solveAnkle(units,pose,previous),solveAnkle(units,pose))
  }
})

test('segment differentiation uses the two adjacent sample intervals and forgets a seek',()=>{
  const links=segments(63,.15,.42)
  function sample(time,last){
    const x=time*time
    return legBalance(links,{time,ankle:[x,.1,0],knee:[x,.52,0],ball:[x+.13,.04,0],
      forward:x=>x,contacts:[{p:[x+.13,0,0],x:0,y:300}]},last)
  }
  const a=sample(0),b=sample(.01,a),c=sample(.04,b)
  near(c.distal.accel[0],2)
  near(c.proximal.accel[0],2)
  assert.deepEqual(sample(.01,c),sample(.01))
  assert.deepEqual(sample(.2,c),sample(.2))
})

test('invalid unit fields, history, pedal steps and buffer sizes fail before changing the caller',()=>{
  const units=ankleUnits(.42),pose={time:0,angle:.13,moment:10}
  const state=solveAnkle(units,pose)
  const args={dt:1/60,load:12,command:.3}
  for(const bad of [{dt:0},{dt:.041},{inertia:0},{minimum:.5},{load:Infinity},{command:NaN}]){
    assert.throws(()=>pedalStep(units,state,{...args,...bad}),RangeError)
  }
  for(const fibres of [[],state.fibres.slice(1),[...state.fibres,state.fibres[0]]]){
    assert.throws(()=>solveAnkle(units,{...pose,time:.01},{...state,fibres}),RangeError)
  }
  const [u]=units,path=anklePath(u,.1,.15)
  for(const delta of [{l0:0},{width:u.l0},{max:-1},{tendon:0},{scale:0}]){
    assert.throws(()=>solveAnkle([{...u,...delta}],pose),RangeError)
    assert.throws(()=>anklePath({...u,...delta},.1,.15))
  }
  assert.throws(()=>equilibrium(u,path,1.1))
  assert.throws(()=>availability(u,path,.1,{fibre:-1},.01))
  const raw=[u.l0,u.width,u.tendon,u.scale,u.max,1,1]
  const values=[0,.13,0,.4,u.l0,-1]
  for(const [fields,history,size] of [
    [raw,values,32],[raw,values.slice(1),33],[raw,[0,.13,0,.4,u.l0,2],33],
    [raw,[0,.13,0,NaN,u.l0,-1],33],[[...raw.slice(0,6),NaN],values,33],
    [[...raw.slice(0,6),2],values,33],[Array(65).fill(raw).flat(),[],1313]
  ]){
    const result=new Float64Array(size).fill(101)
    assert.throws(()=>invoke(engine.humanoit_fitted_ankle,input(Float64Array,fields),
      input(Float64Array,history),input(Float64Array,[.2,.1,10,.01,0]),output(Float64Array,result)),RangeError)
    assert.ok(result.every(x=>x===101))
  }
})
