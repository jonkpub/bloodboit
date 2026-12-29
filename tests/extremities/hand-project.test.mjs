// The project reader loads the installed character tables. Keep this
// integration test separate from the portable identity tests.
import test from 'node:test'
import assert from 'node:assert/strict'
import {captureHands,applyHands,sameHands} from '../../src/extremities/hand-presets.js'
import {handFields} from '../../src/extremities/hand-detail.js'
import {digitControls} from '../../src/extremities/controls.js'
import {project} from '../../src/app/models.js'
import {normalizeProject} from '../../src/app/storage.js'

const field=handFields[0]

test('each registered hand dimension and plate setting survives transfer, serialization and reload',()=>{
  const s=project('asian')
  for(const {area,kind,id,min,max} of digitControls){
    if(area!=='Hands'||kind!=='shape')continue
    s.digits.left[id]=min
    s.digits.right[id]=max
  }
  s.look.handDetail={left:{[field.id]:field.min},right:{[field.id]:field.max}}
  const identity=captureHands(s)
  const next=project('asian')
  applyHands(next,identity)
  const restored=normalizeProject(JSON.parse(JSON.stringify(next)))
  assert.deepEqual(captureHands(restored),identity)
  assert.equal(sameHands(restored,identity),true)
  for(const {id,area,kind,min,max} of digitControls){
    if(area!=='Hands'||kind!=='shape')continue
    assert.equal(restored.digits.left[id],min,id)
    assert.equal(restored.digits.right[id],max,id)
  }
})
