import { engine, withHeap, receive } from '../blood.js'

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true })

function sequence(value) {
  return Array.isArray(value) || (ArrayBuffer.isView(value) && !(value instanceof DataView))
}

function packStrings(values, name) {
  if (!sequence(values)) throw new TypeError('Expected ' + name)
  const offsets = new Uint32Array(values.length + 1)
  const chunks = []
  let total = 0
  for (let i = 0; i < values.length; i++) {
    const value = values[i]
    if (typeof value !== 'string') throw new TypeError('Expected string in ' + name)
    const bytes = encoder.encode(value)
    offsets[i] = total
    total += bytes.length
    if (total > 0xffffffff) throw new RangeError('Rig metadata is too large')
    chunks.push(bytes)
  }
  offsets[values.length] = total
  const bytes = new Uint8Array(total)
  let at = 0
  for (const chunk of chunks) {
    bytes.set(chunk, at)
    at += chunk.length
  }
  return { bytes, offsets }
}

function u16Values(values, name) {
  if (!sequence(values)) throw new TypeError('Expected ' + name)
  const out = new Uint16Array(values.length)
  for (let i = 0; i < values.length; i++) {
    const value = values[i]
    if (!Number.isInteger(value) || value < 0 || value > 0xffff)
      throw new RangeError('Expected u16 values in ' + name)
    out[i] = value
  }
  return out
}

function layout(fields) {
  let size = 0
  for (const field of fields) {
    field.offset = size
    size += Math.max(16, Math.ceil((field.count * field.type.BYTES_PER_ELEMENT) / 16) * 16)
  }
  return size
}

function decode(data) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  let at = 0
  function u32() {
    if (at + 4 > data.byteLength) throw new Error('Invalid rig control reply')
    const value = view.getUint32(at, true)
    at += 4
    return value
  }
  function f64() {
    if (at + 8 > data.byteLength) throw new Error('Invalid rig control reply')
    const value = view.getFloat64(at, true)
    at += 8
    return value
  }
  function u8() {
    if (at + 1 > data.byteLength) throw new Error('Invalid rig control reply')
    const value = view.getUint8(at)
    at += 1
    return value
  }
  function text() {
    const length = u32()
    if (at + length > data.byteLength) throw new Error('Invalid rig control reply')
    const value = decoder.decode(data.subarray(at, at + length))
    at += length
    return value
  }
  const count = u32()
  const out = new Array(count)
  for (let index = 0; index < count; index++) {
    const min = f64()
    const max = f64()
    const locked = u8() !== 0
    const targetCount = u32()
    const name = text()
    const group = text()
    const unit = text()
    const targets = new Array(targetCount)
    for (let t = 0; t < targetCount; t++) {
      const joint = u32()
      const factor = f64()
      const axis = text()
      const jointName = text()
      targets[t] = Object.freeze({ joint, name: jointName, axis, factor })
    }
    Object.freeze(targets)
    out[index] = Object.freeze({ index, name, group, unit, min, max, locked, targets })
  }
  return Object.freeze(out)
}

export function describeRig(data) {
  if (data === null || data === undefined || typeof data !== 'object')
    throw new TypeError('Expected rig data')
  const { parameterNames, limits, jointNames, paramRow, paramCol, paramData } = data
  if (!sequence(parameterNames)) throw new TypeError('Expected parameter names')
  if (!sequence(limits)) throw new TypeError('Expected limits')
  if (limits.length < 2 * parameterNames.length)
    throw new RangeError('Expected two limits per parameter')
  if (!sequence(paramRow) || !sequence(paramCol) || !sequence(paramData))
    throw new TypeError('Expected sparse target arrays')
  if (paramRow.length !== paramData.length || paramCol.length !== paramData.length)
    throw new RangeError('Expected aligned sparse target arrays')
  const parameters = packStrings(parameterNames, 'parameter names')
  const joints = packStrings(jointNames, 'joint names')
  const limitData = new Float64Array(limits)
  const rowData = u16Values(paramRow, 'paramRow')
  const colData = u16Values(paramCol, 'paramCol')
  const valueData = new Float64Array(paramData)
  const fields = [
    { type: Uint8Array, data: parameters.bytes, count: parameters.bytes.length },
    { type: Uint32Array, data: parameters.offsets, count: parameters.offsets.length },
    { type: Float64Array, data: limitData, count: limitData.length },
    { type: Uint8Array, data: joints.bytes, count: joints.bytes.length },
    { type: Uint32Array, data: joints.offsets, count: joints.offsets.length },
    { type: Uint16Array, data: rowData, count: rowData.length },
    { type: Uint16Array, data: colData, count: colData.length },
    { type: Float64Array, data: valueData, count: valueData.length },
  ]
  const size = layout(fields)
  let packed
  withHeap(size, (start) => {
    for (const field of fields) {
      new field.type(engine.memory.buffer, start + field.offset, field.count).set(field.data)
    }
    const args = []
    for (const field of fields) args.push(start + field.offset, field.count)
    receive(
      65536,
      (out, capacity) => engine.humanoit_body_describe_rig(...args, out, capacity),
      (view) => {
        packed = view.slice()
      },
      (code) => new RangeError('Invalid rig control metadata (' + code + ')')
    )
  })
  return decode(packed)
}