import {AnimationMixer,LoopOnce,Matrix4,Box3,BufferGeometry,Color,DirectionalLight,Float32BufferAttribute,Group,HemisphereLight,
  LineBasicMaterial,LineSegments,OrthographicCamera,PCFSoftShadowMap,Points,PointsMaterial,
  Scene,SRGBColorSpace,Vector3,WebGLRenderer} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'

function dispose(root){
  root.traverse(o=>{
    o.skeleton?.dispose()
    o.geometry?.dispose()
    if(Array.isArray(o.material))o.material.forEach(m=>m.dispose())
    else o.material?.dispose()
  })
}

// All camera and shadow distances are display units. The loaded vertex
// buffers keep their original metre scale for export and measurement.
function guides(joints){
  const dots=[],edges=[]
  for(const [i,p] of joints.entries()){
    dots.push(p.x,p.y,p.z)
    if(!i)continue
    const a=joints[i%4===1?0:i-1]
    edges.push(a.x,a.y,a.z,p.x,p.y,p.z)
  }
  const geometry=values=>new BufferGeometry().setAttribute('position',new Float32BufferAttribute(values,3))
  const lines=new LineSegments(geometry(edges),new LineBasicMaterial({color:0xffefc4,depthTest:false}))
  const points=new Points(geometry(dots),new PointsMaterial({size:7,color:0xffce84,depthTest:false}))
  lines.frustumCulled=points.frustumCulled=false
  lines.renderOrder=1
  points.renderOrder=2
  const group=new Group()
  group.add(lines,points)
  return group
}

// Read native TRS and corrective weights from the exported animation. Sample
// the clip by absolute time so a backwards scrub and a replay are identical.
function playback(root,clip){
  const mixer=new AnimationMixer(root),action=mixer.clipAction(clip)
  action.setLoop(LoopOnce,1)
  action.clampWhenFinished=true
  let bones
  root.traverse(o=>{if(o.isSkinnedMesh){
    o.frustumCulled=false
    bones??=o.skeleton.bones
  }})
  function pose(t){
    action.reset().play()
    mixer.setTime(t)
    root.updateMatrixWorld(true)
  }
  const bounds=new Box3()
  // Fit the whole action once. Reframing a closed fist every frame would
  // make it jump in scale relative to the initial open palm.
  for(const frame of [0,18,33,48,60,72]){
    pose(frame/60)
    bounds.expandByObject(root,true)
  }
  pose(0)
  const positions=bones.map(()=>new Vector3())
  const inverse=new Matrix4()
  return {
    bounds,
    sample(t,marks){
      pose(t)
      if(!marks.visible)return
      inverse.copy(root.matrixWorld).invert()
      for(const [i,bone] of bones.entries()){
        positions[i].setFromMatrixPosition(bone.matrixWorld).applyMatrix4(inverse)
      }
      const [lines,dots]=marks.children.map(o=>o.geometry.attributes.position)
      for(const [i,p] of positions.entries()){
        dots.setXYZ(i,p.x,p.y,p.z)
        if(i===0)continue
        const a=positions[i%4===1?0:i-1]
        lines.setXYZ(2*i-2,a.x,a.y,a.z)
        lines.setXYZ(2*i-1,p.x,p.y,p.z)
      }
      lines.needsUpdate=dots.needsUpdate=true
    },
    close(){mixer.stopAllAction();mixer.uncacheRoot(root)}
  }
}

export function viewer(canvas){
  const context=canvas.getContext('webgl2',{alpha:true,antialias:true})
  if(!context)return null
  const renderer=new WebGLRenderer({canvas,context,alpha:true,antialias:true})
  renderer.outputColorSpace=SRGBColorSpace
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=PCFSoftShadowMap
  renderer.setClearColor(new Color(0x111315),0)
  const scene=new Scene()
  const key=new DirectionalLight(0xffeee0,2.6)
  key.position.set(-155,180,200)
  key.castShadow=true
  key.shadow.mapSize.set(2048,2048)
  key.shadow.normalBias=.23
  key.shadow.bias=-.00004
  Object.assign(key.shadow.camera,{top:155,bottom:-155,left:-155,right:155,near:1,far:665})
  key.shadow.camera.updateProjectionMatrix()
  const rim=new DirectionalLight(0xc2dcff,2.35)
  rim.position.set(125,65,-120)
  const fill=new DirectionalLight(0xffe2d6,.73)
  fill.position.set(180,40,140)
  scene.add(key,rim,fill,new HemisphereLight(0xfff9f6,0xc7b2bf,1.26))
  const camera=new OrthographicCamera(-130,130,130,-130,1,1400)
  camera.position.set(-62,18,480)
  const orbit=new OrbitControls(camera,canvas)
  orbit.enablePan=false
  orbit.minZoom=.4
  orbit.maxZoom=8
  orbit.rotateSpeed=.78
  orbit.zoomSpeed=.81
  orbit.update()
  const draw=()=>renderer.render(scene,camera)
  orbit.addEventListener('change',draw)
  const resize=new ResizeObserver(()=>{
    const {clientWidth:w,clientHeight:h}=canvas
    if(w<1||h<1)return
    renderer.setPixelRatio(Math.min(window.devicePixelRatio,2))
    renderer.setSize(w,h,false)
    // Reserve the camera row and readout on short phone viewports.
    const half=Math.max(133/Math.min(w,h),100/Math.max(1,h-110))
    Object.assign(camera,{left:-w*half,right:w*half,top:h*half,bottom:-h*half})
    camera.updateProjectionMatrix()
    draw()
  })
  resize.observe(canvas)
  let model,marks,motion,time=0,wire=false,showJoints=false
  const loader=new GLTFLoader()
  function material(){
    model?.traverse(o=>{if(o.isMesh)o.material.wireframe=wire})
    if(marks)marks.visible=showJoints
    if(showJoints)motion?.sample(time,marks)
    draw()
  }
  function orient(name,side){
    const hand=side==='left'?-1:1
    // The viewport faces the asset; Bloodshot rotates it under the camera.
    // Match its mirrored OK view (144°), keeping the circle open.
    const turn=36*Math.PI/180
    camera.position.set(...({back:[0,0,500],palm:[0,0,-500],side:[-500*hand,0,0],
      thumb:[500*hand*Math.sin(turn),14,-500*Math.cos(turn)],reset:[-62,18,480]})[name])
    camera.zoom=1
    camera.updateProjectionMatrix()
    orbit.update()
    draw()
  }
  function zoom(factor){
    camera.zoom=Math.max(orbit.minZoom,Math.min(orbit.maxZoom,camera.zoom*factor))
    camera.updateProjectionMatrix()
    draw()
  }
  canvas.addEventListener('keydown',event=>{
    const directions={ArrowLeft:[-.15,0],ArrowRight:[.15,0],ArrowUp:[0,.15],ArrowDown:[0,-.15]}
    const step=directions[event.key]
    if(step){
      const yaw=orbit.getAzimuthalAngle()+step[0]
      const pitch=Math.max(.01,Math.min(Math.PI-.01,orbit.getPolarAngle()+step[1]))
      camera.position.setFromSphericalCoords(500,pitch,yaw)
      orbit.update()
    }else if(event.key==='+'||event.key==='=')zoom(1.2)
    else if(event.key==='-')zoom(1/1.2)
    else if(event.key==='Home')orient('reset')
    else return
    event.preventDefault()
  })
  return {
    orient,zoom,
    wire(value){wire=value;material()},
    joints(value){showJoints=value;material()},
    seek(t){
      if(!motion)return
      time=t
      motion.sample(t,marks)
      draw()
    },
    async show(bytes){
      const gltf=await loader.parseAsync(bytes.buffer,'')
      const next=gltf.scene
      const clip=gltf.animations[0]
      const track=clip?playback(next,clip):null
      const box=track?.bounds??new Box3().setFromObject(next)
      const extent=box.getSize(new Vector3())
      const scale=200/Math.max(extent.x,extent.y,extent.z)
      next.scale.setScalar(scale)
      next.position.copy(box.getCenter(new Vector3())).multiplyScalar(-scale)
      let triangles=0
      next.traverse(o=>{
        if(!o.isMesh)return
        o.castShadow=o.receiveShadow=true
        triangles+=o.geometry.index.count/3
      })
      marks=guides(gltf.parser.json.extras.landmarks)
      next.add(marks)
      if(model){scene.remove(model);dispose(model)}
      motion?.close()
      motion=track
      time=0
      model=next
      scene.add(model)
      material()
      return {triangles,bounds:extent.toArray().map(m=>Math.round(m*1000))}
    },
    close(){
      motion?.close()
      resize.disconnect()
      orbit.dispose()
      if(model)dispose(model)
      key.shadow.dispose()
      renderer.dispose()
    }
  }
}
