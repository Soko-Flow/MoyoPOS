import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("sokoflow", {
  app: {
    getDevice: () => ipcRenderer.invoke("app:device"),
  },
});
