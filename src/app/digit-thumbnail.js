import {engine,input,invoke,output,request} from '../blood.js'
import * as T from 'three'

const {width,height,cache_limit,idle_ms,release_ms,unavailable,character_error}=request('digitpanel.settings')
const cache=new Map()
const idle=fn=>window.requestIdleCallback?window.requestIdleCallback(fn,{timeout:idle_ms}):requestAnimationFrame(fn)
const floats=data=>input(Float64Array,data)

function updateCamera(camera,frame){
  const {left,right,top,bottom,near,far}=frame
  Object.assign(camera,{left,right,top,bottom,near,far})
  camera.position.copy(frame.position)
  camera.quaternion.copy(frame.quaternion)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  return camera
}

export function fitThumbnail(camera,box){
  const {x,y,z,w}=camera.quaternion
  const frame=request('digitpanel.thumbnail.fit',{
    position:camera.position,rotation:{x,y,z,w},low:box.min,high:box.max,near:camera.near,far:camera.far,
  })
  return updateCamera(camera,frame)
}

// Only the small camera and lighting description is JSON. Geometry stays
// in typed buffers, including any raised nail meshes in world coordinates.
export function thumbnailFrame(part,body,positions,side,plates=[]){
  const hand=part==='hand'
  const names=new TextEncoder().encode(JSON.stringify(hand?body.jointNames:[]))
  const buffer=new Uint8Array(4096)
  let size
  invoke((...args)=>{
    size=engine.humanoit_digit_preview(...args)
    return size>0
  },+hand,+(side==='left'),input(Uint8Array,names),floats(hand?body.jointBase:[]),
    floats(body.anchor),floats(positions),floats(plates),output(Uint8Array,buffer))
  const frame=JSON.parse(new TextDecoder().decode(buffer.subarray(0,size)))
  const camera=updateCamera(new T.OrthographicCamera(),frame.camera)
  camera.up.copy(frame.camera.up)
  const mood=Object.fromEntries(Object.entries(frame.mood).map(([k,v])=>[k.replace(/_([a-z])/g,(_,c)=>c.toUpperCase()),v]))
  return {...frame,camera,mood}
}

// A private solver instance uses the installed rig's neutral bind. The main
// editor reuses its pose, skinning and measurement arrays while dragging.
async function makeStudio(body){
  // Framing a stored pose only needs its coordinates. Load the posing
  // tables and renderer when a visible card actually needs rendering.
  const [{createPoser},{createExtremities},{createSurface,studioLook},{makeLight},
    {createToeRefinement},{contactSurface}]=await Promise.all([
    import('../posing/index.js'),import('../extremities/index.js'),import('../studio/fabric.js'),
    import('../studio/rig-light.js'),import('../extremities/toe-refinement.js'),import('../studio/contact-surface.js'),
  ])
  const neutral={positions:body.anchor,joints:Float32Array.from(body.jointBase,v=>v*.01),rotations:body.jointRotation}
  const pose=createPoser(body),limbs=createExtremities(body)
  const surface=await createSurface(body)
  surface.material.defines.STUDIO_PREVIEW=1
  const geometry=new T.BufferGeometry()
  geometry.setIndex(new T.BufferAttribute(body.triangles,1))
  for(const [key,attr] of Object.entries(surface.attributes))geometry.setAttribute(key,attr)
  const mesh=new T.Mesh(geometry,surface.material)
  let tips,contact,normals
  mesh.castShadow=mesh.receiveShadow=true
  const scene=new T.Scene(),light=makeLight(scene)
  scene.add(mesh)
  light.key.shadow.mapSize.set(512,512)
  Object.assign(light.key.shadow.camera,{left:-.17,right:.17,bottom:-.17,top:.17})
  light.key.shadow.camera.updateProjectionMatrix()
  light.key.shadow.normalBias=.00032
  const target=new T.WebGLRenderTarget(width,height,{colorSpace:T.SRGBColorSpace,samples:4})
  const pixels=new Uint8Array(width*height*4)

  function capture(renderer,camera){
    const prev=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel()
    const {needsUpdate,enabled}=renderer.shadowMap
    try{
      renderer.setRenderTarget(target)
      renderer.shadowMap.enabled=renderer.shadowMap.needsUpdate=true
      renderer.clear()
      renderer.render(scene,camera)
      renderer.readRenderTargetPixels(target,0,0,width,height,pixels)
    }finally{
      Object.assign(renderer.shadowMap,{enabled,needsUpdate})
      renderer.setRenderTarget(prev,face,level)
    }
    const image=new ImageData(width,height)
    invoke(engine.humanoit_digit_pixels,input(Uint8Array,pixels),output(Uint8Array,image.data))
    return image
  }
  function draw(renderer,identity,side,recipe){
    const {digits,look}=recipe.apply({digits:{left:{},right:{}},look:{...studioLook}},identity,side,{pose:true})
    const rest=limbs.sculpt(neutral,digits)
    const posed=pose(rest,'a',{clearance:false,angles:limbs.angles(digits,null,'a')})
    const m=limbs.finish(posed,digits,{rest})
    const settings=look[recipe.part+'Detail']
    const detail=settings&&recipe.detail({body,mesh,rest:rest.positions,settings,digits})
    try{
      detail?.update({positions:m.positions,digits,time:0,pressure:m.footPressure})
      if(!geometry.attributes.position)geometry.setAttribute('position',new T.BufferAttribute(m.positions,3))
      geometry.attributes.position.array=m.positions
      geometry.attributes.position.needsUpdate=true
      if(normals)geometry.attributes.normal.array=normals
      geometry.computeVertexNormals()
      normals=geometry.attributes.normal.array
      surface.update(look)
      const plates=recipe.sync({body,mesh,m:{...m,digits,restPositions:rest.positions,restRotations:rest.rotations},look,geometry})
      // Only feet use the refined toe patch. Restore the source arrays
      // before drawing the next card, which may be a hand.
      let patch
      if(recipe.part==='foot'){
        tips??=createToeRefinement(body)
        contact??=contactSurface()
        patch=tips.update({...m,normals},look,plates)
        if(patch?.seated){
          geometry.attributes.position.array=patch.seated.positions
          geometry.attributes.normal.array=patch.seated.normals
        }
      }
      geometry.computeBoundingBox()
      geometry.computeBoundingSphere()
      if(patch)mesh.geometry=contact.update(geometry,patch)
      return capture(renderer,recipe.frame(body,m.positions,side,mesh,light))
    }finally{
      detail?.dispose()
      mesh.geometry=geometry
      recipe.dispose(mesh)
    }
  }
  function dispose(){
    geometry.dispose()
    surface.material.dispose()
    light.dispose()
    tips?.dispose()
    contact?.dispose()
    target.dispose()
  }
  return {body,draw,dispose}
}

// Keep the studio only while visible cards are being filled. Neither the
// library database nor the project stores a copy of the rendered pixels.
let studio,release,running
const visible=new Map()
function schedule(){
  if(running)return
  running=true
  idle(async()=>{
    const first=visible.entries().next().value
    if(!first){running=false;return}
    const [canvas,{ctx,identity,side,key,observer,recipe}]=first
    observer.disconnect()
    visible.delete(canvas)
    clearTimeout(release)
    try{
      const {body,stage}=ctx
      const mode=request('digitpanel.thumbnail.draw',{connected:canvas.isConnected,body:!!body?.anchor,renderer:!!stage?.renderer})
      if(mode==='skip')return
      if(mode==='error')throw Error(character_error)
      if(!cache.has(key)){
        if(studio?.body!==body){
          studio?.dispose()
          studio=null
          studio=await makeStudio(body)
        }
        if(!canvas.isConnected||stage!==ctx.stage||body!==ctx.body)return
        cache.set(key,studio.draw(stage.renderer,identity,side,recipe))
        if(cache.size>cache_limit)cache.delete(cache.keys().next().value)
      }
      canvas.getContext('2d').putImageData(cache.get(key),0,0)
    }catch(error){
      canvas.replaceWith(Object.assign(document.createElement('span'),{textContent:unavailable,title:error.message}))
    }finally{
      running=false
      if(visible.size)schedule()
      release=setTimeout(()=>{studio?.dispose();studio=null},release_ms)
    }
  })
}

export function digitThumbnail(ctx,item,recipe){
  const canvas=Object.assign(document.createElement('canvas'),{width,height})
  canvas.setAttribute('aria-hidden','true')
  const side=ctx.side==='left'?'left':'right',identity=item.identity
  const key=request('digitpanel.thumbnail.key',{part:recipe.part,side,identity:JSON.stringify(identity[side]??null)})
  if(cache.has(key))canvas.getContext('2d').putImageData(cache.get(key),0,0)
  else{
    const observer=new IntersectionObserver(([entry])=>{
      if(!entry.isIntersecting){
        visible.delete(canvas)
        if(!canvas.isConnected)observer.disconnect()
        return
      }
      visible.set(canvas,{ctx,identity,side,key,observer,recipe})
      schedule()
    })
    observer.observe(canvas)
  }
  return canvas
}
