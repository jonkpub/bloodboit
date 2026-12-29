import { engine, invoke, input, inOut, output } from '../blood.js'

function sequence(value) {
  return Array.isArray(value) || (ArrayBuffer.isView(value) && !(value instanceof DataView))
}

function passesToCount(passes) {
  if (passes === undefined) return 18
  if (typeof passes === 'symbol') throw new TypeError('Invalid fairing pass count')
  const value = Number(passes)
  if (Number.isNaN(value) || value <= 0) return 0
  if (!Number.isFinite(value)) throw new RangeError('Invalid fairing pass count')
  const count = Math.ceil(value)
  if (count > 0xffffffff) throw new RangeError('Invalid fairing pass count')
  return count
}

export function makeFairing({ base, weights, jointIds }, triangles) {
  if (!sequence(base)) throw new TypeError('Expected base array')
  if (base.length % 3 !== 0) throw new RangeError('Expected a multiple of 3 base entries')
  const n = base.length / 3
  if (!sequence(weights) || weights.length < n * 8)
    throw new RangeError('Expected at least 8 weights per vertex')
  if (!sequence(jointIds) || jointIds.length < n * 8)
    throw new RangeError('Expected at least 8 joint ids per vertex')
  if (!sequence(triangles) || triangles.length % 3 !== 0)
    throw new RangeError('Expected triangle triples')
  for (let i = 0; i < triangles.length; i++) {
    const value = triangles[i]
    if (!Number.isInteger(value) || value < 0 || value >= n)
      throw new RangeError('Invalid triangle index')
  }
  const sizes = new Uint32Array(6)
  invoke(
    engine.humanoit_body_fairing_sizes,
    input(Float32Array, base),
    input(Float32Array, weights),
    input(Uint8Array, jointIds),
    input(Uint32Array, triangles),
    output(Uint32Array, sizes)
  )
  const active = new Uint32Array(sizes[0])
  const offsets = new Uint32Array(sizes[1])
  const coords = new Uint32Array(sizes[2])
  const baseBlends = new Float32Array(sizes[3])
  const articulated = sizes[4]
  const artSlots = new Uint32Array(articulated)
  const artJoints = new Uint8Array(articulated)
  const lips = sizes[5]
  const lipAt = new Uint32Array(lips)
  const lipShifts = new Float64Array(lips)
  invoke(
    engine.humanoit_body_fairing_data,
    input(Float32Array, base),
    input(Float32Array, weights),
    input(Uint8Array, jointIds),
    input(Uint32Array, triangles),
    output(Uint32Array, active),
    output(Uint32Array, offsets),
    output(Uint32Array, coords),
    output(Float32Array, baseBlends),
    output(Uint32Array, artSlots),
    output(Uint8Array, artJoints),
    output(Uint32Array, lipAt),
    output(Float64Array, lipShifts)
  )
  let maxJoint = -1
  for (let i = 0; i < artJoints.length; i++) if (artJoints[i] > maxJoint) maxJoint = artJoints[i]

  function alignLips(shape) {
    if (!sequence(shape)) throw new TypeError('Expected shape array')
    if (shape.length !== base.length)
      throw new RangeError('Expected ' + base.length + ' shape entries')
    if (lipAt.length === 0) return
    invoke(
      engine.humanoit_body_align_lips,
      inOut(Float32Array, shape),
      input(Uint32Array, lipAt),
      input(Float64Array, lipShifts)
    )
  }

  function fair(vertices, params, passes = 18) {
    if (!sequence(vertices)) throw new TypeError('Expected vertex array')
    if (vertices.length !== base.length)
      throw new RangeError('Expected ' + base.length + ' vertex entries')
    if (!sequence(params)) throw new TypeError('Expected parameter array')
    if (maxJoint >= 0 && params.length <= maxJoint)
      throw new RangeError('Expected at least ' + (maxJoint + 1) + ' parameter entries')
    const count = passesToCount(passes)
    invoke(
      engine.humanoit_body_fair,
      inOut(Float32Array, vertices),
      input(Float32Array, params),
      count,
      input(Uint32Array, active),
      input(Uint32Array, offsets),
      input(Uint32Array, coords),
      input(Float32Array, baseBlends),
      input(Uint32Array, artSlots),
      input(Uint8Array, artJoints)
    )
  }

  return { alignLips, fair }
}