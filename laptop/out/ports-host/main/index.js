/* orca: drop inherited identity */
;(() => {
  const env = process.env
  if (env["ORCA_AGENT_TEAMS_TEAM_ID"]) {
    for (const key of ["ORCA_AGENT_TEAMS_SHIM_BIN"]) delete env[key]
  }
  for (const key of ["ORCA_TERMINAL_HANDLE","ORCA_PANE_KEY","ORCA_TAB_ID","ORCA_WORKTREE_ID","ORCA_AGENT_LAUNCH_TOKEN","ORCA_AGENT_PANE","ORCA_AGENT_LAUNCH","ORCA_AGENT_HOOK_PORT","ORCA_AGENT_HOOK_TOKEN","ORCA_AGENT_HOOK_ENV","ORCA_AGENT_HOOK_VERSION","ORCA_AGENT_HOOK_TRANSPORT","ORCA_AGENT_HOOK_ENDPOINT","ORCA_CLAUDE_HOOK_PLUGIN_DIR","ORCA_CLAUDE_AGENT_STATUS_SETTINGS","ORCA_AGENT_SESSION_ID","ORCA_STRUCTURED_SESSION","ORCA_AGENT_SESSION_SPAWN_TOKEN","ORCA_AGENT_SESSION_TOOL_TOKEN","ORCA_SHARED_TOOL_PROCESS_PROVIDER","ORCA_ACP_DIRECT_MCP_AGENT","ANTIGRAVITY_CONVERSATION_ID","ANTIGRAVITY_APP_DATA_DIR","ORCA_WORKSPACE_ID","ORCA_PROJECT_GROUP_ID","ORCA_WORKSPACE_ROOT","ORCA_BOT_TOOLS_TOKEN","ORCA_MCP_TOKEN","ORCA_ENVIRONMENT","ORCA_PAIRING_CODE","ORCA_REMOTE_PAIRING","ORCA_AGENT_TEAMS_TEAM_ID","ORCA_AGENT_TEAMS_TOKEN","ORCA_AGENT_TEAMS_LEADER_PANE","ORCA_AGENT_TEAMS_SHIM_DIR","ORCA_ORCHESTRATION_COMPATIBILITY_HOST_KIND","ORCA_ORCHESTRATION_COMPATIBILITY_HOST_ID","ORCA_ORCHESTRATION_COMPATIBILITY_HOST_INCARNATION","ORCA_ORCHESTRATION_COMPATIBILITY_ATTACHMENT"]) delete env[key]
})();
;(() => {
  try {
    const { app } = require('electron')
    if (!app || !app.isPackaged) return
    const mod = require('node:module')
    if (typeof mod.enableCompileCache !== 'function') return
    const path = require('node:path')
    if (process.platform === 'darwin') {
      if (process.env["ORCA_GENERATE_COMPILE_CACHE"] || process.env.NODE_COMPILE_CACHE) return
      const home = require('node:os').homedir()
      const version = typeof app.getVersion === 'function' ? app.getVersion().trim() : ''
      if (!home || !version || /[\\/]/.test(version) || version === '.' || version === '..') return
      mod.enableCompileCache({
        directory: path.join(home, 'Library', 'Caches', "com.stablyai.orca", "node-compile-cache", version)
      })
      return
    }
    const dir = path.resolve(__dirname, '..', '..', '..', "node-compile-cache")
    const generating = process.env["ORCA_GENERATE_COMPILE_CACHE"] === '1'
    if (!generating) {
      const fs = require('node:fs')
      const prefix = process.version + '-' + process.arch + '-'
      const tags = fs.existsSync(dir)
        ? fs
            .readdirSync(dir, { withFileTypes: true })
            .filter((entry) => entry.isDirectory() && entry.name.startsWith(prefix))
        : []
      if (tags.length === 0) return
      if (process.platform !== 'win32') {
        const readOnly = (target) => {
          try {
            fs.accessSync(target, fs.constants.W_OK)
            return false
          } catch (err) {
            return Boolean(err && (err.code === 'EACCES' || err.code === 'EROFS' || err.code === 'EPERM'))
          }
        }
        if (!readOnly(dir) || tags.some((entry) => !readOnly(path.join(dir, entry.name)))) return
      }
    }
    mod.enableCompileCache({ directory: dir, portable: true })
  } catch {}
})();
module.exports = require('./main-runtime.js')
