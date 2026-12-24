// electron-is-dev needs the removed `remote` module when loaded in a renderer
const electron = require('electron')
const remote =
    process.type === 'renderer' ? require('@electron/remote') : undefined

module.exports = !(electron.app || remote.app).isPackaged
