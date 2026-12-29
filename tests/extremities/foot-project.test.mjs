// Loading a project requires separately installed character tables.
import test from 'node:test'
import assert from 'node:assert/strict'
import {captureFeet,applyFeet,sameFeet} from '../../src/extremities/foot-presets.js'
import {builtInFeet} from '../../src/content/foot-presets.js'
import {project} from '../../src/app/models.js'
import {normalizeProject} from '../../src/app/storage.js'
import {footIdentitySource as source} from './foot-identity-fixture.mjs'

test('one side mirrors onto either foot while two sides preserve independent styles across reload',()=>{
  const original=source()
  const left=captureFeet(original,'left')
  assert.deepEqual(left.left,left.right)
  assert.notEqual(left.left.relax.curl,left.right.relax.curl)
  assert.equal(left.right.digits.bigtoeWidth,0)
  assert.equal(left.right.digits.toePacking,30)
  assert.equal(left.right.digits.wristFlex,undefined)
  assert.equal(left.right.digits.grip,undefined)
  const pair=captureFeet(original)
  assert.equal(pair.right.digits.bigtoeWidth,6)
  assert.equal(pair.right.detail,null)
  const s=normalizeProject(project('asian'))
  for(const identity of [left,pair,...builtInFeet.map(item=>item.identity)]){
    applyFeet(s,identity)
    assert.equal(sameFeet(s,identity),true)
    const reload=normalizeProject(JSON.parse(JSON.stringify(s)))
    assert.deepEqual(captureFeet(reload),identity)
    assert.equal(sameFeet(reload,identity),true)
  }
})
