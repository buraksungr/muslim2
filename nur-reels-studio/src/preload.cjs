const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('nur', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: data => ipcRenderer.invoke('settings:save', data),
  clearKey: () => ipcRenderer.invoke('settings:clear-key'),
  pickFile: options => ipcRenderer.invoke('pick:files', options),
  pickDirectory: () => ipcRenderer.invoke('pick:directory'),
  loadContent: file => ipcRenderer.invoke('content:load', file),
  getVoices: () => ipcRenderer.invoke('app:voices'),
  createSpeech: args => ipcRenderer.invoke('audio:tts', args),
  measureAudio: file => ipcRenderer.invoke('audio:measure', file),
  makePreview: args => ipcRenderer.invoke('preview:make', args),
  renderVideo: args => ipcRenderer.invoke('render:video', args),
  cancelRender: () => ipcRenderer.invoke('render:cancel'),
  generateCaptions: args => ipcRenderer.invoke('captions:generate', args),
  openFolder: folder => ipcRenderer.invoke('file:open', folder),
  openUrl: url => ipcRenderer.invoke('url:open', url),
  writeFile: args => ipcRenderer.invoke('file:write', args),
  exists: file => ipcRenderer.invoke('fs:exists', file),
  pathForFile: file => webUtils.getPathForFile(file),
  randomAsset: args => ipcRenderer.invoke('fs:random-asset', args),
  onProgress: callback => { ipcRenderer.on('render:progress', (_event, data) => callback(data)); },
});
