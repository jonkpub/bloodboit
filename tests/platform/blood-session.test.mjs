// Use the same query entrypoints as editor.js, the native CLI and project history.
import test from 'node:test'
import assert from 'node:assert/strict'
import {request} from '../../src/blood.js'

test('history budgets, branch replacement and unavailable moves share one policy',()=>{
  let undo=0,redo=0
  const step=action=>{
    const result=request('workspace.timeline',{action,undo,redo})
    if(result)({undo,redo}=result)
    return result
  }
  assert.equal(step('undo'),null)
  for(let i=0;i<200;i++){
    assert.equal(step('commit').evict,i>=90)
    assert.equal(undo,Math.min(i+1,90))
  }
  for(let i=0;i<90;i++){
    assert.equal(step('undo').backward,true)
    assert.equal(redo,i+1)
  }
  assert.equal(step('undo'),null)
  assert.equal(step('redo').backward,false)
  assert(!step('commit').evict)
  assert.deepEqual({undo,redo},{undo:2,redo:0})
  assert.equal(step('redo'),null)
  assert.throws(()=>step('replace'),/Invalid engine request/)
})

test('interactive previews are limited to static shape and pose gestures',()=>{
  const tabs=['Body','Face','Eyes','Hands','Feet','Pose','Style','Clothing','Animation']
  for(const engine of ['momentum','epic']){
    const pages=request('editor.pages',{engine})
    for(const tab of tabs)for(const page of pages[tab]){
      const digit=tab==='Hands'||tab==='Feet'
      const pose=tab==='Pose'&&['Preview','Posture','Skeleton'].includes(page)
      const transforming=pose||(digit&&page==='Pose')
      const face=tab==='Face'||tab==='Eyes'
      const modeling=face||tab==='Body'||digit&&page==='Shape'
      assert.equal(request('editor.pose_page',{tab,page}),pose)
      const gesture=overrides=>request('editor.gesture',{engine,tab,page,drag:true,...overrides})
      const preview=transforming||engine==='epic'&&modeling
      assert.equal(gesture().preview,preview)
      assert.equal(gesture({neck:true}).previewPose,false)
      assert.equal(gesture().previewFace,preview&&face)
      for(const mode of [{active:true},{dynamic:true},{scene:false},{drag:false}]){
        assert.equal(gesture(mode).preview,false)
      }
      const release=gesture({drag:false,measure:true})
      assert.equal(release.supports,transforming)
      assert.equal(release.aim,transforming||tab==='Body')
      assert.equal(release.adjust,true)
    }
  }
})

test('only unlayered, unlinked reference bodies request background fitting',()=>{
  const solve=inputs=>request('editor.gesture',{
    tab:'Body',drag:true,measure:true,reference:true,fatPinned:true,fatChanged:true,...inputs
  })
  assert(solve().sample&&solve().stableFat&&solve().fatOnly)
  assert(solve({creatorFit:true}).sample&&!solve({creatorFit:true}).stableFat)
  assert(!solve({fatPinned:false}).fatOnly)
  for(const flag of ['linked','layered','resetFit'])assert(!solve({[flag]:true}).sample)
})

test('mounting a snapshot chooses a legal tab and page, restores motion and clears stale tools',()=>{
  for(const engine of ['momentum','epic']){
    const pages=request('editor.pages',{engine})
    for(const [tab,entries] of Object.entries(pages)){
      const allowed=request('editor.available',{engine,tab})
      const target=allowed?tab:'Body'
      const selected=request('editor.mount',{engine,tab,page:entries.at(-1),stage:true,restore:true})
      assert.equal(selected.tab,target)
      assert.equal(selected.page,pages[target].includes(entries.at(-1))?entries.at(-1):pages[target][0])
      assert(!selected.changeEngine&&!selected.clearTools)
      const remembered=request('editor.mount',{engine,previousTab:tab,previousPage:entries[0]})
      assert.equal(remembered.tab,target)
      assert(remembered.changeEngine&&remembered.clearTools)
    }
  }
  const restored=request('editor.mount',{dynamic:true,restore:true,previousTab:'Body',stage:true})
  assert(restored.continuing&&!restored.resume&&!restored.leaveTextures)
  const face=request('editor.mount',{tab:'Face',page:'Sculpt',restore:true,dynamic:true})
  assert(face.resume&&face.enablePicking&&face.leaveTextures)
  const switched=request('editor.mount',{tab:'Face',newProject:true,dynamic:true})
  assert(!switched.resume&&switched.clearInspector)
})
