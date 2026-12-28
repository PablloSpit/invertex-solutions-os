// InVertex Solutions — aplicativo de computador (Windows, Mac e Linux).
// Segurança: contextIsolation, sem nodeIntegration, sandbox, só domínios do
// sistema dentro do app; link externo abre no navegador padrão.
const { app, BrowserWindow, Tray, Menu, shell, ipcMain, dialog, nativeImage, screen } = require("electron");
const path = require("node:path");

const SYSTEM_URL = "https://invertex-solutions-os.vercel.app/?app=desktop";
const WHATSAPP_URL = "https://invertex-solutions-os.vercel.app/whatsapp-ia?app=desktop";
const VERSION_URL = `${SYSTEM_URL}/api/app-version`;
const ALLOWED_HOSTS = new Set([
  "invertex-solutions-os.vercel.app",
  // login Google e checkout oficial usados pelo sistema
  "accounts.google.com",
  "pay.cakto.com.br",
]);

let mainWindow = null;
let bubbleWindow = null;
let panelWindow = null;
let tray = null;
let quitting = false;

const securePrefs = {
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  webSecurity: true,
  allowRunningInsecureContent: false,
};

function guardNavigation(win) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    let host = "";
    try { host = new URL(url).hostname; } catch { return { action: "deny" }; }
    if (ALLOWED_HOSTS.has(host)) {
      win.loadURL(url);
      return { action: "deny" };
    }
    if (url.startsWith("https://")) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    let host = "";
    try { host = new URL(url).hostname; } catch { event.preventDefault(); return; }
    if (!ALLOWED_HOSTS.has(host)) {
      event.preventDefault();
      if (url.startsWith("https://")) shell.openExternal(url);
    }
  });
  // Sem permissões extras (câmera, localização).
  win.webContents.session.setPermissionRequestHandler((_wc, permission, callback, details) => {
    // Microfone só para gravar áudio na conversa; câmera segue bloqueada.
    const audioOnly = permission === "media"
      && Array.isArray(details?.mediaTypes)
      && details.mediaTypes.length > 0
      && details.mediaTypes.every((type) => type === "audio");
    callback(permission === "notifications" || audioOnly);
  });
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1280, height: 820, minWidth: 380, minHeight: 560,
    title: "InVertex Solutions",
    icon: path.join(__dirname, "assets", "icon.png"),
    autoHideMenuBar: true,
    webPreferences: { ...securePrefs, preload: path.join(__dirname, "preload.js") },
  });
  guardNavigation(mainWindow);
  mainWindow.loadURL(SYSTEM_URL);
  // Fechar/minimizar deixa a bolinha WhatsApp IA sobre os programas.
  mainWindow.on("close", (event) => {
    if (!quitting) { event.preventDefault(); mainWindow.hide(); showBubble(); }
  });
  mainWindow.on("minimize", () => showBubble());
  mainWindow.on("show", () => hideBubble());
  return mainWindow;
}

function createBubble() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  bubbleWindow = new BrowserWindow({
    width: 64, height: 64, x: width - 84, y: height - 84,
    frame: false, transparent: true, alwaysOnTop: true, resizable: false,
    skipTaskbar: true, hasShadow: false, show: false,
    webPreferences: { ...securePrefs, preload: path.join(__dirname, "preload.js") },
  });
  bubbleWindow.setAlwaysOnTop(true, "screen-saver");
  bubbleWindow.loadFile(path.join(__dirname, "bubble.html"));
}

function showBubble() { if (bubbleWindow && !bubbleWindow.isDestroyed()) bubbleWindow.showInactive(); }
function hideBubble() { if (bubbleWindow && !bubbleWindow.isDestroyed()) bubbleWindow.hide(); }

function togglePanel() {
  if (panelWindow && !panelWindow.isDestroyed()) {
    if (panelWindow.isVisible()) { panelWindow.hide(); return; }
    panelWindow.show(); panelWindow.focus(); return;
  }
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  panelWindow = new BrowserWindow({
    width: 420, height: Math.min(720, height - 40),
    x: width - 440, y: Math.max(10, height - 740),
    title: "WhatsApp IA — InVertex",
    icon: path.join(__dirname, "assets", "whatsapp.png"),
    autoHideMenuBar: true, alwaysOnTop: true,
    webPreferences: { ...securePrefs, preload: path.join(__dirname, "preload.js") },
  });
  guardNavigation(panelWindow);
  panelWindow.loadURL(WHATSAPP_URL);
  panelWindow.on("close", (event) => {
    if (!quitting) { event.preventDefault(); panelWindow.hide(); }
  });
}

async function checkUpdate(manual) {
  try {
    const res = await fetch(VERSION_URL, { headers: { accept: "application/json" } });
    if (!res.ok) throw new Error("versao");
    const data = await res.json();
    const desktop = data.desktop || {};
    const current = app.getVersion();
    const newer = desktop.version && desktop.version !== current &&
      desktop.version.localeCompare(current, undefined, { numeric: true }) > 0;
    if (newer) {
      const platform = process.platform === "win32" ? "windows"
        : process.platform === "darwin" ? "mac" : "linux";
      const url = desktop.downloads && desktop.downloads[platform];
      const { response } = await dialog.showMessageBox({
        type: "info", title: "Atualização disponível",
        message: `Nova versão ${desktop.version} da InVertex Solutions.`,
        detail: desktop.notes || "Atualize para continuar com tudo sincronizado.",
        buttons: ["Atualizar agora", "Depois"], defaultId: 0, cancelId: 1,
      });
      if (response === 0 && url) shell.openExternal(url.startsWith("http") ? url : SYSTEM_URL + url);
    } else if (manual) {
      dialog.showMessageBox({ type: "info", title: "InVertex Solutions",
        message: "Você já está na versão mais recente.", buttons: ["OK"] });
    }
  } catch {
    if (manual) dialog.showMessageBox({ type: "warning", title: "InVertex Solutions",
      message: "Não consegui verificar atualização agora. Tente de novo com internet.", buttons: ["OK"] });
  }
}

function createTray() {
  const icon = nativeImage.createFromPath(path.join(__dirname, "assets", "icon.png"))
    .resize({ width: 18, height: 18 });
  tray = new Tray(icon);
  tray.setToolTip("InVertex Solutions");
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Abrir sistema", click: () => { mainWindow.show(); mainWindow.focus(); } },
    { label: "WhatsApp IA", click: () => togglePanel() },
    { label: "Verificar atualização", click: () => checkUpdate(true) },
    { type: "separator" },
    { label: "Sair", click: () => { quitting = true; app.quit(); } },
  ]));
  tray.on("click", () => togglePanel());
}

ipcMain.on("bubble:toggle-panel", () => togglePanel());
ipcMain.on("bubble:open-system", () => { mainWindow.show(); mainWindow.focus(); });
ipcMain.on("bubble:hide", () => hideBubble());

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => { if (mainWindow) { mainWindow.show(); mainWindow.focus(); } });
  app.whenReady().then(() => {
    createMainWindow();
    createBubble();
    createTray();
    checkUpdate(false);
    setInterval(() => checkUpdate(false), 6 * 60 * 60 * 1000);
    app.on("activate", () => { mainWindow.show(); mainWindow.focus(); });
  });
  app.on("before-quit", () => { quitting = true; });
  app.on("window-all-closed", () => { /* fica na bandeja com a bolinha */ });
}
