const net = require('node:net')
const { resolve } = require('node:path')
process.on('disconnect', () => process.exit(0))
// The Orca Build screen gives Next a private named pipe to listen on, so it takes no port.
const pipe = process.env.ORCA_SAM_CRM_PIPE
if (pipe) {
  const listen = net.Server.prototype.listen
  net.Server.prototype.listen = function (...args) {
    net.Server.prototype.listen = listen
    return listen.call(
      this,
      pipe,
      args.find((value) => typeof value === 'function')
    )
  }
}
require(resolve('server.js'))
