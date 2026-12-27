// Ponte mínima e segura: só ações da bolinha, sem acesso ao sistema.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("invertexDesktop", {
  togglePanel: () => ipcRenderer.send("bubble:toggle-panel"),
  openSystem: () => ipcRenderer.send("bubble:open-system"),
  hideBubble: () => ipcRenderer.send("bubble:hide"),
});
