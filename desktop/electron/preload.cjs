const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('todayApp', {
  load: () => ipcRenderer.invoke('data:load'),
  save: (data) => ipcRenderer.invoke('data:save', data),
  minimize: () => ipcRenderer.invoke('win:minimize'),
  toggleMaximize: () => ipcRenderer.invoke('win:toggle-maximize'),
  close: () => ipcRenderer.invoke('win:quit'),
  isMaximized: () => ipcRenderer.invoke('win:is-maximized'),
  onWindowState: (callback) => {
    ipcRenderer.on('win:state', (_event, state) => callback(state));
  },
  getDock: () => ipcRenderer.invoke('dock:get'),
  setPinned: (pinned) => ipcRenderer.invoke('dock:pin', pinned),
  setTransparency: (value) => ipcRenderer.invoke('dock:transparency', value),
  beginDrag: () => ipcRenderer.send('dock:drag-start'),
  endDrag: () => ipcRenderer.send('dock:drag-end'),
  beginResize: (handle) => ipcRenderer.send('dock:resize-start', handle),
  endResize: () => ipcRenderer.send('dock:resize-end'),
  setInteracting: (active) => ipcRenderer.send('dock:interacting', active),
  nudge: () => ipcRenderer.send('dock:nudge'),
  onDock: (callback) => {
    ipcRenderer.on('dock:state', (_event, state) => callback(state));
  },
});
