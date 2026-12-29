import { engine, invoke, input, inOut, withHeap } from '../blood.js'

function sequence(value) {
  return Array.isArray(value) || (ArrayBuffer.isView(value) && !(value instanceof DataView))
}

function aligned(bytes) {
  return Math.max(16, Math.ceil(bytes / 16) * 16)
}

export function makeForefoot(base) {
  if (!sequence(base)) throw new TypeError('Expected base array')
  if (base.length % 3 !== 0) throw new RangeError('Expected a multiple of 3 base entries')
  const n = base.length / 3
  const baseBytes = aligned(base.length * 4)
  const grooveBytes = aligned(n * 4)
  const nailBytes = aligned(n * 4)
  const correctionCount = n * 4
  const correctionBytes = aligned(correctionCount * 8)
  const total = baseBytes + grooveBytes + nailBytes + correctionBytes
  if (!Number.isSafeInteger(total) || total < 0 || total >= 0x80000000)
    throw new RangeError('Forefoot mesh exceeds the engine memory limit.')
  const groove = new Float32Array(n)
  const nail = new Float32Array(n)
  let packed = new Float64Array(0)
  withHeap(total, (start) => {
    const basePtr = start
    const groovePtr = basePtr + baseBytes
    const nailPtr = groovePtr + grooveBytes
    const corrPtr = nailPtr + nailBytes
    new Float32Array(engine.memory.buffer, basePtr, base.length).set(base)
    const written = engine.humanoit_body_forefoot(
      basePtr,
      base.length,
      groovePtr,
      n,
      nailPtr,
      n,
      corrPtr,
      correctionCount
    )
    if (written < 0) throw new RangeError('Invalid forefoot dimensions.')
    groove.set(new Float32Array(engine.memory.buffer, groovePtr, n))
    nail.set(new Float32Array(engine.memory.buffer, nailPtr, n))
    packed = new Float64Array(written)
    if (written > 0) packed.set(new Float64Array(engine.memory.buffer, corrPtr, written))
  })
  function refine(shape) {
    if (!sequence(shape)) throw new TypeError('Expected shape array')
    if (shape.length !== base.length)
      throw new RangeError('Expected ' + base.length + ' shape entries')
    if (packed.length === 0) return
    invoke(engine.humanoit_body_refine_foot, inOut(Float32Array, shape), input(Float64Array, packed))
  }
  return { groove, nail, refine }
}