import {request} from '../blood.js'
import {directLibrary} from '../platform/library-cache.js'
import {libraryItems} from '../../services/content-catalog.mjs'
import {characterPackages} from '../../services/character-catalog.mjs'
import {managed} from '../../services/package-catalog.mjs'

const extras=directLibrary?[]:[...Object.values(managed),...libraryItems.filter(item=>item.starter)]

// Share the same upper bound between the Companion prompt and the review.
export function editorFileSize(groups=directLibrary?[]:Object.values(characterPackages),addons=extras){
  return request('workspace.install_size',{
    groups:groups.map(({id,sources})=>({id,sources:sources.map(({pack,compressed})=>({pack,compressed}))})),
    addons:addons.map(({bytes})=>({bytes}))
  })
}
