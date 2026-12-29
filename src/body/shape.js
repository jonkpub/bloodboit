import { engine, invoke, input, inOut } from '../blood.js'
import { controls } from './parameters.js'

const fieldIds = controls.map((control) => control.id)

function sequence(value) {
  return Array.isArray(value) || (ArrayBuffer.isView(value) && !(value instanceof DataView))
}

function check(value, name, length) {
  if (!sequence(value)) throw new TypeError('Expected ' + name + ' array')
  if (value.length !== length) throw new RangeError('Expected ' + length + ' ' + name + ' entries')
}

export function sculpt(v, base, regions, u) {
  if (!sequence(v)) throw new TypeError('Expected shape array')
  if (v.length % 3 !== 0) throw new RangeError('Expected a multiple of 3 shape entries')
  check(base, 'base', v.length)
  if (regions === null || regions === undefined) throw new TypeError('Expected region maps')
  const count = v.length / 3
  const arms = regions.arms,
    legs = regions.legs,
    neck = regions.neck
  check(arms, 'arm map', count)
  check(legs, 'leg map', count)
  check(neck, 'neck map', count)
  if (u === null || u === undefined) throw new TypeError('Cannot destructure body parameters')
  const raw = new Float64Array(fieldIds.length)
  for (let i = 0; i < fieldIds.length; i++) raw[i] = u[fieldIds[i]]
  invoke(
    engine.humanoit_body_sculpt,
    inOut(Float32Array, v),
    input(Float32Array, base),
    input(Float32Array, arms),
    input(Float32Array, legs),
    input(Float32Array, neck),
    input(Float64Array, raw)
  )
}