import { Vector3 } from 'three'
import { engine, invoke, input, output, withHeap, receive } from '../blood.js'

export const TAU = Math.PI * 2
export const smooth = engine.humanoit_skirt_smooth
export const basis = () => ({
  n: new Vector3(), x: new Vector3(), z: new Vector3(), o: new Vector3()
})

const PROFILE_FLOATS = 24
const FRAME_FLOATS = 12
const BONE_NAMES = ['thigh_l','thigh_r','calf_l','calf_r','foot_l','foot_r','pelvis','spine_03']

function withTyped(Type, data, run) {
  if (!data || typeof data.length !== 'number' || !Number.isSafeInteger(data.length) || data.length < 0)
    throw new RangeError('Invalid skirt buffer length.')
  const bytes = data.length * Type.BYTES_PER_ELEMENT
  return withHeap(bytes, start => {
    if (data.length) new Type(engine.memory.buffer, start, data.length).set(data)
    return run(start, data.length)
  })
}

function readBones(bones) {
  const result = new Array(BONE_NAMES.length)
  for (let i = 0; i < BONE_NAMES.length; i++) {
    const value = bones?.[BONE_NAMES[i]]
    if (!Number.isInteger(value) || value < 0 || value > 0xffffffff)
      throw new RangeError('Invalid skirt bone index: ' + BONE_NAMES[i])
    result[i] = value
  }
  return result
}

function readFitEdges(anchor, triangles, long) {
  return withTyped(Float32Array, anchor, (anchorPtr, anchorLen) =>
    withTyped(Uint32Array, triangles, (triPtr, triLen) =>
      receive(1024,
        (outPtr, capacity) =>
          engine.humanoit_skirt_fit_edges(anchorPtr, anchorLen, triPtr, triLen, long ? 1 : 0, outPtr, capacity),
        bytes => {
          if (bytes.byteLength < 16 || bytes.byteLength % 4 !== 0)
            throw new RangeError('Invalid skirt fit edges response.')
          const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
          const count = view.getUint32(0, true)
          const trunkLen = view.getUint32(4, true)
          const armsLen = view.getUint32(8, true)
          const idsLen = view.getUint32(12, true)
          if (16 + 4 * (trunkLen + armsLen + idsLen) !== bytes.byteLength)
            throw new RangeError('Invalid skirt fit edges dimensions.')
          if (trunkLen % 2 !== 0 || armsLen % 2 !== 0 || idsLen > count)
            throw new RangeError('Invalid skirt fit edges dimensions.')
          const trunk = new Uint32Array(trunkLen)
          const arms = new Uint32Array(armsLen)
          const ids = new Uint32Array(idsLen)
          let offset = 4
          for (let i = 0; i < trunkLen; i++, offset++) {
            const value = view.getUint32(offset * 4, true)
            if (value >= count) throw new RangeError('Invalid skirt fit edge vertex.')
            trunk[i] = value
          }
          for (let i = 0; i < armsLen; i++, offset++) {
            const value = view.getUint32(offset * 4, true)
            if (value >= count) throw new RangeError('Invalid skirt fit edge vertex.')
            arms[i] = value
          }
          for (let i = 0; i < idsLen; i++, offset++) {
            const value = view.getUint32(offset * 4, true)
            if (value >= count) throw new RangeError('Invalid skirt fit edge vertex.')
            ids[i] = value
          }
          return { count, trunk, arms, ids }
        },
        code => {
          const reasons = {
            '-1': 'anchor is not a triangle list',
            '-2': 'anchor contains a non-finite coordinate',
            '-3': 'triangles are not a triangle list',
            '-4': 'triangle vertex is out of range'
          }
          throw new RangeError('Invalid skirt body: ' + (reasons[String(code)] || 'engine rejected input') + '.')
        }
      )
    )
  )
}

function readPose(m, count, minJoints) {
  if (!m || typeof m !== 'object') throw new TypeError('Invalid skirt pose.')
  const positions = m.positions
  const joints = m.joints
  if (!positions || typeof positions.length !== 'number') throw new TypeError('Invalid skirt pose positions.')
  if (!joints || typeof joints.length !== 'number') throw new TypeError('Invalid skirt pose joints.')
  if (!m.samples) throw new TypeError('Invalid skirt pose samples.')
  const tape = m.samples[4]
  if (!tape || typeof tape.length !== 'number') throw new TypeError('Invalid skirt waist samples.')
  if (!Number.isSafeInteger(positions.length) || positions.length !== count * 3)
    throw new RangeError('Invalid skirt pose positions length.')
  if (!Number.isSafeInteger(joints.length) || joints.length < minJoints)
    throw new RangeError('Invalid skirt pose joints length.')
  const n = tape.length
  if (!Number.isSafeInteger(n) || n <= 0 || n > 0x100000 || !Number.isSafeInteger(3 * n))
    throw new RangeError('Invalid skirt waist sample count.')
  const indices = new Uint32Array(3 * n)
  const weights = new Float64Array(3 * n)
  for (let s = 0; s < n; s++) {
    const sample = tape[s]
    if (!sample || sample.length !== 6) throw new RangeError('Invalid skirt waist sample.')
    for (let q = 0; q < 3; q++) {
      const index = sample[q]
      if (!Number.isInteger(index) || index < 0 || index >= count)
        throw new RangeError('Invalid skirt waist sample index.')
      indices[3 * s + q] = index
    }
    weights[3 * s] = sample[3]
    weights[3 * s + 1] = sample[4]
    weights[3 * s + 2] = sample[5]
    if (!Number.isFinite(weights[3 * s]) || !Number.isFinite(weights[3 * s + 1]) ||
        !Number.isFinite(weights[3 * s + 2]))
      throw new RangeError('Invalid skirt waist sample weight.')
  }
  const stature = +m.stature
  if (!Number.isFinite(stature)) throw new RangeError('Invalid skirt pose stature.')
  return { positions, joints, indices, weights, count: n, stature }
}

function allocateState(size) {
  if (!Number.isSafeInteger(size) || size < 0 || size >= 0x80000000)
    throw new RangeError('Data exceeds the engine memory limit.')
  const start = engine.blood_alloc(Math.max(size, 16), 16) >>> 0
  if (!start) throw new RangeError('Unable to allocate Blood engine memory.')
  return start
}

const finalizer = typeof FinalizationRegistry === 'function'
  ? new FinalizationRegistry(({ start, size }) => {
      try { engine.blood_free(start, size) } catch {}
    })
  : null

function makeState(count) {
  const cells = engine.humanoit_skirt_grid_cells() >>> 0
  if (!Number.isSafeInteger(cells) || cells <= 0 || cells > 0x1000000)
    throw new RangeError('Invalid skirt grid size.')
  const profileOffset = 0
  const frameOffset = profileOffset + PROFILE_FLOATS * 8
  const baseOffset = frameOffset + FRAME_FLOATS * 8
  const limitOffset = baseOffset + cells * 8
  const size = limitOffset + cells * 8
  const start = allocateState(size)
  const view = new Uint8Array(engine.memory.buffer, start, size)
  view.fill(0)
  const state = {
    start, size, cells,
    profilePtr: start + profileOffset,
    framePtr: start + frameOffset,
    basePtr: start + baseOffset,
    limitPtr: start + limitOffset
  }
  finalizer?.register(state, { start, size })
  return state
}

function makeProfile(state, scratch) {
  const values = new Float64Array(PROFILE_FLOATS)
  const top = new Vector3(scratch[0], scratch[1], scratch[2])
  const finish = new Vector3(scratch[3], scratch[4], scratch[5])
  const up = new Vector3(scratch[8], scratch[9], scratch[10])
  const bottomUp = new Vector3(scratch[11], scratch[12], scratch[13])
  values.set(scratch)
  let profile
  const frame = (t, out) => {
    const { n, x, z, o } = out
    values[0] = profile.top.x
    values[1] = profile.top.y
    values[2] = profile.top.z
    values[3] = profile.finish.x
    values[4] = profile.finish.y
    values[5] = profile.finish.z
    values[6] = profile.span
    values[7] = profile.scale
    values[8] = profile.up.x
    values[9] = profile.up.y
    values[10] = profile.up.z
    values[11] = profile.bottomUp.x
    values[12] = profile.bottomUp.y
    values[13] = profile.bottomUp.z
    values[14] = profile.flex
    values[15] = profile.seat
    new Float64Array(engine.memory.buffer, state.profilePtr, PROFILE_FLOATS).set(values)
    if (!engine.humanoit_skirt_frame(state.profilePtr, PROFILE_FLOATS, +t, state.framePtr, FRAME_FLOATS))
      throw new RangeError('Invalid skirt profile.')
    const r = new Float64Array(engine.memory.buffer, state.framePtr, FRAME_FLOATS)
    n.set(r[0], r[1], r[2])
    x.set(r[3], r[4], r[5])
    z.set(r[6], r[7], r[8])
    o.set(r[9], r[10], r[11])
    return out
  }
  profile = {
    frame, top, finish,
    span: scratch[6], scale: scratch[7], up, bottomUp,
    flex: scratch[14], seat: scratch[15]
  }
  return profile
}

export function makeFit(body, bones, long = false) {
  if (!body || typeof body !== 'object') throw new TypeError('Invalid skirt body.')
  const { anchor, triangles } = body
  if (!anchor || !triangles) throw new TypeError('Invalid skirt body.')
  const edges = readFitEdges(anchor, triangles, long)
  const boneList = readBones(bones)
  const maxBone = Math.max(...boneList)
  const minJoints = (maxBone + 1) * 3
  const state = makeState(edges.count)
  const scratchProfile = new Float64Array(PROFILE_FLOATS)
  const scratchBase = new Float64Array(state.cells)
  const scratchLimit = new Float64Array(state.cells)

  function update(m, length, volume = 0) {
    const pose = readPose(m, edges.count, minJoints)
    const len = +length
    const vol = +volume
    if (!Number.isFinite(len) || !Number.isFinite(vol))
      throw new RangeError('Invalid skirt fit amount.')
    invoke(engine.humanoit_skirt_fit_update,
      input(Uint32Array, edges.trunk), input(Uint32Array, edges.arms), input(Uint32Array, edges.ids), edges.count,
      boneList[0], boneList[1], boneList[2], boneList[3],
      boneList[4], boneList[5], boneList[6], boneList[7],
      long ? 1 : 0,
      input(Float32Array, pose.positions), input(Float32Array, pose.joints),
      input(Uint32Array, pose.indices), input(Float64Array, pose.weights), pose.count,
      pose.stature, len, vol,
      output(Float64Array, scratchProfile), output(Float64Array, scratchBase), output(Float64Array, scratchLimit)
    )
    new Float64Array(engine.memory.buffer, state.profilePtr, PROFILE_FLOATS).set(scratchProfile)
    new Float64Array(engine.memory.buffer, state.basePtr, state.cells).set(scratchBase)
    new Float64Array(engine.memory.buffer, state.limitPtr, state.cells).set(scratchLimit)
    return makeProfile(state, scratchProfile)
  }

  function radial(t, a, gather) {
    return engine.humanoit_skirt_fit_radial(
      state.basePtr, state.cells, state.limitPtr, state.cells, +t, +a, +gather)
  }

  return { update, radial }
}
