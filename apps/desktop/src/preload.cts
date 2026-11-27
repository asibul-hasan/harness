import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('aidlyDesktop', {
  isDesktop: true,
  platform: process.platform,
  getDaemonConfig: () => ipcRenderer.invoke('aidly:get-daemon-config'),
  pickDirectory: (defaultPath?: string) => ipcRenderer.invoke('aidly:pick-directory', defaultPath),
  notify: (title: string, body: string) => ipcRenderer.invoke('aidly:notify', { title, body }),
  openExternal: (url: string) => ipcRenderer.invoke('aidly:open-external', url),
})
