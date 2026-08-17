// DSH 桌面版 preload:向外挂插件暴露受控的 IPC 面(sandbox 下仅 ipcRenderer/contextBridge)
"use strict";
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("dshAppearance", {
  choose: () => ipcRenderer.invoke("appearance:choose"),
  save: (cfg) => ipcRenderer.invoke("appearance:save", cfg),
  load: () => ipcRenderer.invoke("appearance:load")
});
