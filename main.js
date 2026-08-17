// DeepSeek Harness — Electron 主进程(DSH 桌面版)
// 启动内嵌的 dsh web 服务器,在原生窗口中加载本地 WebUI。
// 增强:Apple 风格视觉层(apple.css)+ 外观插件(照片壁纸/透明度,enhence.js + preload)。
"use strict";

const { app, BrowserWindow, Menu, shell, dialog, ipcMain } = require("electron");
const { spawn, execFileSync } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");

const APP_NAME = "DeepSeek Harness";
const LOOPBACK = "127.0.0.1";
const BOOT_TIMEOUT_MS = 90 * 1000;

// 本地回环调试端口(便于诊断窗口内渲染;仅 127.0.0.1 可达)
app.commandLine.appendSwitch("remote-debugging-port", "9223");

// 调试钩子:DSH_USER_DATA 覆盖 Electron 用户数据目录(沙箱验证用;生产环境不设置)
if (process.env.DSH_USER_DATA) {
  try { app.setPath("userData", process.env.DSH_USER_DATA); } catch { /* ignore */ }
}

let mainWindow = null;
let serverChild = null;
let serverUrl = null;
let quitting = false;

/* ---------- 视觉层 / 外观插件静态资源(启动时读入) ---------- */
const appleCss = readOptional("apple.css");
const enhanceJs = readOptional("enhance.js");

function readOptional(name) {
  try {
    return fs.readFileSync(path.join(__dirname, name), "utf8");
  } catch {
    return null;
  }
}

/* ---------- 路径解析 ---------- */

function isPackaged() {
  return app.isPackaged;
}

/** 打包后资源位于 resources/ 下;开发模式回退到工程目录。 */
function resourcePath(...segments) {
  const root = isPackaged() ? process.resourcesPath : path.join(__dirname, "..");
  return path.join(root, ...segments);
}

/** 内嵌 Node 运行时;开发模式可用系统 node 或 DSH_NODE 覆盖。 */
function resolveNodeExe() {
  const packaged = resourcePath("node", "node.exe");
  if (isPackaged() && fs.existsSync(packaged)) return packaged;
  return process.env.DSH_NODE || "node";
}

/** dsh 服务器运行时根目录(含 node_modules 与 @deepseek-ai/dsh)。 */
function resolveDshRoot() {
  const packaged = resourcePath("dsh");
  if (isPackaged() && fs.existsSync(packaged)) return packaged;
  if (process.env.DSH_RUNTIME) return process.env.DSH_RUNTIME;
  return path.join(__dirname, "runtime");
}

function resolveBin() {
  return path.join(resolveDshRoot(), "node_modules", "@deepseek-ai", "dsh", "lib", "bin.js");
}

/* ---------- 外观插件数据目录 ---------- */
function appearanceDir() {
  return path.join(app.getPath("userData"), "appearance");
}
function appearanceConfigPath() {
  return path.join(appearanceDir(), "config.json");
}
function appearanceBackgroundPath() {
  return path.join(appearanceDir(), "background.bin");
}
/** 0-100 的百分比数值,非法时回退到默认值(50 = 居中)。 */
function clampPct(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : fallback;
}
function registerAppearanceIpc() {
  ipcMain.handle("appearance:choose", async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: "选择背景照片",
      properties: ["openFile"],
      filters: [
        { name: "图片", extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp"] }
      ]
    });
    if (result.canceled || result.filePaths.length === 0) return { canceled: true };
    const filePath = result.filePaths[0];
    const stat = fs.statSync(filePath);
    if (stat.size > 30 * 1024 * 1024) {
      dialog.showMessageBox(mainWindow, { type: "error", title: APP_NAME, message: "照片过大", detail: "请选择 30MB 以内的图片。" });
      return { canceled: true };
    }
    const ext = path.extname(filePath).slice(1).toLowerCase();
    const mime = ext === "jpg" ? "jpeg" : ext === "svg" ? "svg+xml" : ext;
    const buf = fs.readFileSync(filePath);
    return { canceled: false, dataUrl: `data:image/${mime};base64,${buf.toString("base64")}` };
  });

  ipcMain.handle("appearance:save", async (event, cfg) => {
    const opacity = Math.max(0, Math.min(100, Number(cfg && cfg.opacity) || 0));
    const posX = clampPct(cfg && cfg.posX, 50);
    const posY = clampPct(cfg && cfg.posY, 50);
    const background = cfg && typeof cfg.background === "string" && cfg.background.length > 0 ? cfg.background : null;
    fs.mkdirSync(appearanceDir(), { recursive: true });
    fs.writeFileSync(appearanceConfigPath(), JSON.stringify({ opacity, posX, posY, hasBackground: background !== null }), "utf8");
    if (background !== null) {
      const base64 = background.replace(/^data:image\/[a-z+.-]+;base64,/, "");
      fs.writeFileSync(appearanceBackgroundPath(), Buffer.from(base64, "base64"));
    } else {
      try { fs.unlinkSync(appearanceBackgroundPath()); } catch { /* ignore */ }
    }
    return { ok: true };
  });

  ipcMain.handle("appearance:load", async () => {
    try {
      const cfg = JSON.parse(fs.readFileSync(appearanceConfigPath(), "utf8"));
      let background = null;
      if (cfg.hasBackground && fs.existsSync(appearanceBackgroundPath())) {
        const buf = fs.readFileSync(appearanceBackgroundPath());
        background = `data:image/png;base64,${buf.toString("base64")}`;
      }
      return {
        opacity: typeof cfg.opacity === "number" ? cfg.opacity : 30,
        posX: clampPct(cfg.posX, 50),
        posY: clampPct(cfg.posY, 50),
        background
      };
    } catch {
      return { opacity: 30, posX: 50, posY: 50, background: null };
    }
  });
}

/* ---------- 工具 ---------- */

/** 探测一个空闲的本地端口(避免与其它程序冲突)。 */
function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, LOOPBACK, () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

function httpGet(url, timeoutMs) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
      res.resume();
      resolve(res.statusCode);
    });
    req.setTimeout(timeoutMs, () => {
      req.destroy();
      resolve(null);
    });
    req.on("error", () => resolve(null));
  });
}

async function waitForHttp(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const status = await httpGet(url, 3000);
    if (status !== null) return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

// 启动界面:苹果设计哲学 —— 纯白背景、系统字体、次级灰色提示、纤细加载环
const LOADING_HTML = `<!doctype html><html><head><meta charset="utf-8"><style>
  html,body{height:100%;margin:0;background:#ffffff;color:#1d1d1f;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","SF Pro Display","Helvetica Neue","PingFang SC","HarmonyOS Sans SC","Microsoft YaHei",system-ui,sans-serif;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;display:flex;align-items:center;justify-content:center;}
  .box{text-align:center;display:flex;flex-direction:column;align-items:center;gap:16px;transform:translateY(-6px)}
  .logo{font-size:30px;font-weight:700;letter-spacing:-0.02em;color:#1d1d1f}
  .hint{display:flex;align-items:center;gap:9px;font-size:13px;color:#86868b}
  .spinner{width:14px;height:14px;border-radius:50%;border:1.5px solid rgba(0,0,0,.12);border-top-color:#86868b;animation:spin .9s linear infinite;flex:none}
  @keyframes spin{to{transform:rotate(360deg)}}
</style></head><body><div class="box"><div class="logo">DeepSeek Harness</div><div class="hint"><span class="spinner"></span>正在启动本地服务…</div></div></body></html>`;

/* ---------- 服务器生命周期 ---------- */

async function startServer() {
  const dshRoot = resolveDshRoot();
  const bin = resolveBin();
  const nodeExe = resolveNodeExe();
  const dshHome = path.join(app.getPath("userData"), "dsh-home");
  fs.mkdirSync(dshHome, { recursive: true });

  if (!fs.existsSync(bin)) {
    dialog.showErrorBox(APP_NAME, `未找到 dsh 运行时:${bin}\n请重新安装本应用。`);
    app.quit();
    return;
  }

  let port;
  try {
    port = await findFreePort();
  } catch (err) {
    console.error("[dsh-desktop] 无法分配端口:", err);
    dialog.showErrorBox(APP_NAME, `无法分配本地端口:${err.message}`);
    app.quit();
    return;
  }

  const env = { ...process.env, DSH_HOME: dshHome };

  const usePipes = !isPackaged() || process.env.DSH_KEEP_LOGS === "1";
  const stdio = usePipes ? ["ignore", "pipe", "pipe"] : ["ignore", "ignore", "ignore"];

  try {
    serverChild = spawn(nodeExe, [bin, "web", "--port", String(port)], {
      cwd: dshRoot,
      env,
      windowsHide: true,
      stdio
    });
  } catch (err) {
    console.error("[dsh-desktop] 无法启动服务器进程:", err);
    dialog.showErrorBox(APP_NAME, `无法启动 dsh 服务器进程:${err.message}`);
    app.quit();
    return;
  }

  if (usePipes) {
    serverChild.stdout.on("data", (chunk) => process.stdout.write(chunk));
    serverChild.stderr.on("data", (chunk) => process.stderr.write(chunk));
  }

  serverChild.on("error", (err) => {
    console.error("[dsh-desktop] 服务器进程错误:", err);
    dialog.showErrorBox(APP_NAME, `无法启动 dsh 服务器进程:${err.message}`);
    app.quit();
  });
  serverChild.on("exit", (code, signal) => {
    console.error(`[dsh-desktop] dsh 服务器退出 code=${code} signal=${signal}`);
    serverChild = null;
    if (!quitting) {
      dialog.showErrorBox(APP_NAME, "dsh 服务器意外退出,应用即将关闭。");
      app.quit();
    }
  });

  const url = `http://${LOOPBACK}:${port}`;
  const ok = await waitForHttp(url, BOOT_TIMEOUT_MS);
  if (!ok) {
    if (!quitting) {
      dialog.showErrorBox(APP_NAME, "本地 Web 服务启动超时,应用即将关闭。");
      app.quit();
    }
    return;
  }
  serverUrl = url;
  console.log(`[dsh-desktop] 加载 ${serverUrl}`);
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.loadURL(serverUrl);
}

function killServer() {
  if (!serverChild || serverChild.exitCode !== null) return;
  const pid = serverChild.pid;
  try {
    execFileSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
  } catch {
    try { serverChild.kill("SIGKILL"); } catch { /* ignore */ }
  }
}

/* ---------- 视觉层注入 ---------- */

function injectEnhancements(window) {
  const wc = window.webContents;
  wc.on("did-finish-load", () => {
    try {
      if (appleCss) wc.insertCSS(appleCss);
    } catch (err) { console.error("[dsh-desktop] 注入 CSS 失败:", err); }
    try {
      if (enhanceJs) wc.executeJavaScript(enhanceJs);
    } catch (err) { console.error("[dsh-desktop] 注入增强脚本失败:", err); }
  });
}

/* ---------- 窗口 ---------- */

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: APP_NAME,
    icon: isPackaged() ? resourcePath("dsh-desktop.ico") : path.join(__dirname, "build", "icon.ico"),
    backgroundColor: "#ffffff",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      preload: path.join(__dirname, "preload.js")
    }
  });

  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.on("closed", () => { mainWindow = null; });

  injectEnhancements(mainWindow);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(`http://${LOOPBACK}:`) || url.startsWith("http://localhost:")) {
      return { action: "allow" };
    }
    shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (url.startsWith(`http://${LOOPBACK}:`) || url.startsWith("http://localhost:")) return;
    event.preventDefault();
    shell.openExternal(url);
  });

  mainWindow.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(LOADING_HTML));
  buildMenu();
}

function buildMenu() {
  const template = [
    {
      label: "文件",
      submenu: [
        { label: "退出", accelerator: "Alt+F4", click: () => app.quit() }
      ]
    },
    {
      label: "视图",
      submenu: [
        { label: "重新加载", accelerator: "CmdOrCtrl+R", click: () => mainWindow && mainWindow.webContents.reload() },
        { type: "separator" },
        { label: "开发者工具", accelerator: "F12", click: () => mainWindow && mainWindow.webContents.toggleDevTools() }
      ]
    },
    {
      label: "帮助",
      submenu: [
        { label: "DeepSeek Harness 项目主页", click: () => shell.openExternal("https://github.com/deepseek-ai/deepseek-harness") },
        { label: "关于", click: () => dialog.showMessageBox(mainWindow, { type: "info", title: "关于", message: APP_NAME, detail: `DeepSeek Harness 桌面版 v${app.getVersion()}\n内嵌 dsh web 服务器(@deepseek-ai/dsh)` }) }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* ---------- 应用生命周期 ---------- */

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    registerAppearanceIpc();
    createWindow();
    startServer();
  });

  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", () => { quitting = true; });
  app.on("will-quit", () => killServer());
}
