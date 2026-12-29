import {engine} from '../blood.js'
import {character,metadata} from './engine.js'

const {default_value,...age}=metadata.age
export const ageControl={...age,default:default_value}
export const ageOf=s=>engine.humanoit_character_age(s.detail?.age??NaN)
export const validAge=years=>typeof years==='number'&&!!engine.humanoit_character_valid_age(years)
export function setAge(s,years){
  if(engine.humanoit_character_set_age(years))s.detail.age=years
  else delete s.detail.age
}

// Only numeric controls move across the boundary. Keep color, material and
// sculpt objects on the original model and preserve their identities.
const scalars=source=>Object.fromEntries(Object.entries(source??{}).filter(([,v])=>Number.isFinite(v)))
export function ageHead(head,years,presetValues){
  const {left,right}=head.anatomy??{}
  const {anatomy,values}=character('head',{years,preset:scalars(presetValues),head:{
    anatomy:{left:scalars(left),right:scalars(right)},values:scalars(head.values),
  }})
  return {...head,anatomy:{...head.anatomy,ageFolds:anatomy.age_folds,
    left:{...left,...anatomy.left},right:{...right,...anatomy.right}},
    values:{...presetValues,...head.values,...values}}
}
export function ageBody(detail,years){
  const input={fields:scalars(detail),proportions:scalars(detail.proportions)}
  if(Number.isFinite(detail.proportionVersion))input.proportion_version=detail.proportionVersion
  const {fields,proportions,proportion_version}=character('body',{years,detail:input})
  const out={...detail,...fields,proportions:{...detail.proportions,...proportions}}
  if(proportion_version!=null)out.proportionVersion=proportion_version
  return out
}
