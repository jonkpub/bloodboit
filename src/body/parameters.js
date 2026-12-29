import { engine, invoke, input, inOut, request } from '../blood.js'

const table = request('body.tables', {})
const fieldIds = table.controls.map((control) => control.id)

export const defaults = Object.freeze(table.defaults)
export const presets = Object.freeze(table.presets)
export const controls = Object.freeze(table.controls.map((control) => Object.freeze(control)))
export const poses = Object.freeze(table.poses)

function sequence(value) {
  return Array.isArray(value) || (ArrayBuffer.isView(value) && !(value instanceof DataView))
}

export function normalized(values) {
  const raw = new Float64Array(fieldIds.length)
  for (let i = 0; i < fieldIds.length; i++) {
    const value = values == null ? undefined : values[fieldIds[i]]
    raw[i] = Number.isFinite(value) ? value : NaN
  }
  const out = new Float64Array(fieldIds.length)
  invoke(engine.humanoit_body_normalized, input(Float64Array, raw), { type: Float64Array, dest: out, count: out.length })
  const u = {}
  for (let i = 0; i < fieldIds.length; i++) u[fieldIds[i]] = out[i]
  return u
}

export function configure(u, pose, p, id) {
  if (u === null || u === undefined) throw new TypeError('Cannot destructure body parameters')
  if (!sequence(p) || p.length < 154) throw new RangeError('Expected at least 154 parameter entries')
  if (!sequence(id) || id.length < 41) throw new RangeError('Expected at least 41 identity entries')
  const raw = new Float64Array(fieldIds.length)
  for (let i = 0; i < fieldIds.length; i++) raw[i] = u[fieldIds[i]]
  let code = 0
  if (pose === 't') code = 1
  else if (pose === 'relaxed') code = 2
  else if (pose === 'contrapposto') code = 3
  else if (pose === 'stride') code = 4
  else if (pose === 'squat') code = 5
  else if (pose === 'reach') code = 6
  invoke(
    engine.humanoit_body_configure,
    input(Float64Array, raw),
    code,
    inOut(Float32Array, p),
    inOut(Float32Array, id)
  )
  return p
}