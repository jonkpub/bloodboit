// Everything Companion installs or downloads lives under one data root:
// HUMANOIT_HOME when set, otherwise ~/Humanoit. Saved projects and provider
// keys belong to the user, not the installation. They keep their own locations
// whatever HUMANOIT_HOME says, so moving or removing Companion leaves them alone.
// Resolve every location here, never with homedir().
// scripts/cloth-bake/paths.sh, companion/install.mjs, the copied install
// command and the macOS launcher repeat the few rules they need because they
// run before this module is trusted.
import {existsSync} from 'node:fs'
import {homedir} from 'node:os'
import {posix,win32} from 'node:path'
import {request} from '../src/blood.js'

export function absoluteRoot(path,platform=process.platform){
  return request('locations.absolute',{path,platform})
}

function options(env,home,platform,arch){
  // Whitelist location settings. Credentials and unrelated configuration
  // stay in the host environment. Relative solver overrides use the host cwd.
  const path=platform==='win32'?win32:posix
  return {home,platform,arch,env:{
    humanoit_home:env.HUMANOIT_HOME,humanoit_projects:env.HUMANOIT_PROJECTS,
    humanoit_epic_root:env.HUMANOIT_EPIC_ROOT,humanoit_packages_root:env.HUMANOIT_PACKAGES_ROOT,
    humanoit_import_root:env.HUMANOIT_IMPORT_ROOT,localappdata:env.LOCALAPPDATA,
    xdg_config_home:env.XDG_CONFIG_HOME,forma_nedo_home:env.FORMA_NEDO_HOME?path.resolve(env.FORMA_NEDO_HOME):undefined
  }}
}

export function humanoitPaths({env=process.env,home=homedir(),platform=process.platform,arch=process.arch,exists=existsSync}={}){
  const input=options(env,home,platform,arch)
  const plan=request('locations.prepare',input)
  if(plan.error)throw Error(plan.error)
  const present=[]
  for(const {current,old} of plan.probes){
    if(!exists(current)&&exists(old))present.push(old)
  }
  const paths=present.length?request('locations.resolve',{...input,present}):plan.paths
  return Object.fromEntries(Object.entries(paths).map(([key,value])=>[
    key.replace(/_([a-z])/g,(_,letter)=>letter.toUpperCase()),value
  ]))
}

export function companionPaths(home=homedir(),env=process.env){
  const paths=request('locations.companion',options(env,home,process.platform,process.arch))
  if(paths.error)throw Error(paths.error)
  if(paths.source==null)delete paths.source
  return paths
}

export function cacheEnv({root,warpCache,clothNative}=humanoitPaths()){
  const cache=request('locations.cache',{root,warpCache,clothNative})
  return {HUMANOIT_HOME:cache.humanoit_home,WARP_CACHE_PATH:cache.warp_cache_path,
    HUMANOIT_CLOTH_CACHE:cache.humanoit_cloth_cache}
}
