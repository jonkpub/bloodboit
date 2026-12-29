import {request} from '../../blood.js'

// Protocol 1 omitted revisions. Only send version metadata to the engine.
export function requiresUpdate(key,service){
  const revisions=service?{api:service.api,security:service.security}:null
  return request('webcompanion.compatibility.requires_update',{key,service:revisions}).requires_update
}
