import {request} from './src/blood.js'
import {editorPreload} from './services/editor-preload.mjs'
import {localPackages} from './services/package-service.mjs'
import {localCharacter} from './services/epic-local.mjs'
import {localMotion} from './services/motion-local.mjs'
import {motionPrompt} from './services/motion-prompt.mjs'
import {projects} from './services/projects.mjs'
import {wizardService} from './services/wizard.mjs'
import {apiKeys} from './services/api-keys.mjs'
import {voiceService} from './services/speech.mjs'
import {clothService} from './services/cloth-bake.mjs'
import {hairService} from './services/hair-studio.mjs'
import {lipService} from './services/lips.mjs'
import {previewVersionPlugin} from './services/preview-version.mjs'
import {webAssets} from './services/web-assets.mjs'
import {coffeeRoutes} from './deploy/coffee.mjs'
import {defineConfig} from 'vite'
import {fileURLToPath} from 'node:url'
// Keep process-specific configuration on the host. Blood selects cache
// names, the active services and the values distributed with the editor.
const options={arguments:process.argv.slice(2),home:!!process.env.HUMANOIT_HOME}
function coffeeServer(server){
  server.middlewares.use(coffeeRoutes())
}
export default defineConfig(async ({mode,command})=>{
  const plan=profile=>request('workspace.build',{...options,mode,command,
    profileOnly:!!profile?.profileOnly,student:!!profile?.student,nativeOnly:!!profile?.nativeOnly})
  let build=plan(),profile
  if(build.error)throw Error(build.error)
  if(build.profile){
    const {loadProfile}=await import('./scripts/character-runtime/profile.mjs')
    profile=await loadProfile(undefined,{profileOnly:process.env.HUMANOIT_PROFILE_ONLY==='1'})
    build=plan(profile)
  }
  const {web,port:devPort}=build
  const services={
    model:async()=>(await import('./scripts/character-runtime/isolated.mjs')).localModelOnly(process.env.HUMANOIT_HOME,web),
    library:async()=>(await import('./services/library-preview.mjs')).libraryPreview(process.env.HUMANOIT_HOME),
    assets:()=>webAssets(),preload:editorPreload,character:()=>localCharacter(profile),packages:()=>localPackages(profile),
    keys:()=>apiKeys,wizard:()=>wizardService,projects:()=>projects,motion:()=>localMotion,
    hair:()=>hairService,cloth:()=>clothService,lip:()=>lipService,voice:()=>voiceService
  }
  const plugins=[]
  for(const name of build.plugins){
    const plugin=await services[name]()
    if(build.preview&&plugin.configureServer)plugin.configurePreviewServer=plugin.configureServer
    plugins.push(plugin)
  }
  return {
    // A local assistant must use the bridge belonging to this dev checkout.
    // Never emit workstation paths in distributions.
    define:{'import.meta.env.HUMANOIT_WEB_LIBRARY':build.library,
      'import.meta.env.HUMANOIT_PROFILE_ONLY':build.profileOnly,
      'import.meta.env.HUMANOIT_STUDENT':build.student,
      'import.meta.env.HUMANOIT_NATIVE_TILES':build.nativeOnly,
      __HUMANOIT_DEV_MCP__:JSON.stringify(build.bridge?
      {command:process.execPath,args:[fileURLToPath(new URL('./mcp/server.mjs',import.meta.url))]}:null)},
    // Resolve the original NixieFX ColorPicker imports within this project.
    resolve:{alias:{'@/editor':fileURLToPath(new URL('./src/app/nixie/vfx-editor/editor',import.meta.url)),
      '@/lib':fileURLToPath(new URL('./src/app/nixie/vfx-editor/lib',import.meta.url))}},
    esbuild:{jsx:'automatic'},
    cacheDir:build.cache,
    base:build.base,worker:{format:'es',plugins:()=>[previewVersionPlugin(web)]},
    plugins:[previewVersionPlugin(web),...(build.prompt?[motionPrompt]:[]),...plugins,...(!web?[webAssets(false)]:[]),
      {name:'humanoit-coffee',configureServer:coffeeServer,configurePreviewServer:coffeeServer}],
    // Prebundle the lazy wizard’s development JSX runtime so the first open
    // cannot trigger a second Vite optimization and reload the active editor.
    optimizeDeps:{include:['react','react-dom','react-dom/client','react/jsx-runtime','react/jsx-dev-runtime','lucide-react','clsx','tailwind-merge','three','three/addons/loaders/GLTFLoader.js','three/addons/loaders/OBJLoader.js','three/addons/loaders/DRACOLoader.js','three/addons/libs/meshopt_decoder.module.js','three/addons/controls/OrbitControls.js','three/addons/exporters/GLTFExporter.js','three/addons/exporters/OBJExporter.js','fflate','lucide','meshoptimizer/meshopt_simplifier.module.js','three-mesh-bvh']},
    server:{hmr:false,host:'127.0.0.1',port:devPort,strictPort:true,
      watch:{ignored:['**/output/**','**/tmp/hair-research/**']},
      // Local model assets, portraits and research output are never editor resources.
      fs:{deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/tmp/hair-research/**']}},
    preview:{host:'127.0.0.1',port:devPort,strictPort:true},
    build:{outDir:build.outDir,copyPublicDir:false,target:'es2022',chunkSizeWarningLimit:800,
      rollupOptions:web?{
        input:{main:'index.html',editor:'editor.html',hands:'hands.html',pack:'src/platform/web/worker.js'},
        output:{entryFileNames:chunk=>chunk.name==='pack'?'pack-worker.js':'assets/[name]-[hash].js'}
      }:{input:{main:'index.html',editor:'editor.html',hands:'hands.html',face:'face.html'}}}
  }
})
