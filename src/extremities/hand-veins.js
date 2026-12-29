import {request} from '../blood.js'

const routes=request('handdetail.hand_vein_routes',{})
if(!Array.isArray(routes))throw Error('Invalid hand detail vein routes request.')
const sites=new Map()
function site(x,y){
  const key=x+','+y
  let value=sites.get(key)
  if(!value){
    value=[x,y]
    sites.set(key,value)
  }
  return value
}

// The dorsal chart runs from the wrist (0) to the MCP row (75).
// Across the hand, the index and little knuckles are at -30 and +30.
export const handVeinRoutes=routes.map(({weight,points})=>({
  weight,
  points:points.map(({x,y,radius,visibility})=>[site(x,y),radius,visibility])
}))

export const handVeinGLSL=request('handdetail.hand_vein_glsl',{})
