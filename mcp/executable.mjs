// Both the source checkout and a packaged Companion resolve this path
// relative to mcp/server.mjs. Never look up a server in the caller's PATH.
import {fileURLToPath} from 'node:url'

export const mcpExecutable=fileURLToPath(new URL(
  '../output/humanoit-mcp'+(process.platform==='win32'?'.exe':''),import.meta.url))
