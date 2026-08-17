# DeepSeek Harness Desktop（DeepSeek Harness WebUI 桌面版）

DeepSeek Harness 的桌面客户端：Electron 壳 + 内嵌的 dsh 服务器与独立 Node 运行时，
开箱即用——无需浏览器、无需安装 Node、无需手动起服务，启动后打开原生窗口加载本地 WebUI。

源码层面平台中立（Electron / Node / dsh 均为跨平台运行时），
当前发布 **Windows x64** 安装包（NSIS）。

仓库地址：https://github.com/fmoony/DeepSeek-Harness-Desktop

## 使用

1. 运行安装包 `dist\DSH-Desktop-Setup-0.1.0-x64.exe`
   （未签名，首次运行 SmartScreen 可能提示"更多信息 → 仍要运行"）。
2. 首次启动会在数据目录创建独立的 `dsh-home`（与命令行 `~/.dsh` 互不干扰），
   在界面「设置」里配置模型（API Key / 端点）后即可对话。
3. 数据目录：`%APPDATA%\dsh-desktop\dsh-home`（卸载应用时数据会保留）。

## 卸载

- 从「开始菜单 → DeepSeek Harness Desktop → 卸载 DeepSeek Harness Desktop」运行卸载程序。
- 卸载器会先自动结束正在运行的应用及其本地服务器子进程（整个进程树），再删除程序目录、
  开始菜单/桌面快捷方式与注册表卸载项；应用仅写入 HKCU 卸载项，不产生 HKLM、文件关联等其它痕迹。
- 默认保留用户数据（`%APPDATA%\dsh-desktop`：会话记录、模型配置、外观壁纸等）；
  卸载时勾选「同时删除用户数据」即可完全清理。

## 目录结构

```
desktop/
  main.js               Electron 主进程（拉起 dsh 服务器 + 原生窗口）
  apple.css             苹果风视觉层（含设置弹层叠放层级修复）
  enhance.js            外观插件（设置集成:背景照片/透明度/展示范围/移除）
  patch-runtime.ps1     对 vendored dsh 运行时的幂等补丁（assemble 时自动应用）
  installer.nsi         NSIS 安装脚本（产出 Setup.exe）
  assemble.ps1          组装 .app-dist（Electron 发行版 + 运行时 + 图标，rcedit 注入）
  runtime/              内嵌 dsh 服务器依赖（@deepseek-ai/dsh 0.1.0-rc.6 + 全部依赖，--omit=dev）
  node-runtime/         内嵌 Node.js 运行时（node.exe，v24.15.0，与依赖 ABI 一致）
  build/                图标（make-icon.ps1 生成）
  dist/                 安装包输出目录
  electron-builder.yml  备选打包配置（未使用，仅参考）
```

## 打包步骤（在 Windows x64 上）

```powershell
# 1) 安装工具链（electron 运行时 + electron-builder 仅用于取 electron 发行版）
cd desktop
npm install --save-dev --ignore-scripts electron electron-builder
node node_modules\electron\install.js        # 手动下载 electron 二进制（沙箱内 npm 脚本被禁）

# 2) 安装内嵌 dsh 服务器依赖（runtime/node_modules）
cd runtime
npm install --omit=dev --ignore-scripts

# 3) 准备 Node 运行时：node-v24.15.0-win-x64 的 node.exe 放入 node-runtime/

# 4) 生成图标（可选）
powershell -ExecutionPolicy Bypass -File build\make-icon.ps1

# 5) 组装应用目录
powershell -ExecutionPolicy Bypass -File assemble.ps1     # 产出 .app-dist/
#    assemble.ps1 会自动执行 patch-runtime.ps1(幂等),把桌面版补丁打进 vendored 运行时:
#    设置面板打开时,首启 onboarding 对话框不再叠加遮挡设置界面。

# 6) 生成 NSIS 安装包（solid LZMA，约 10-15 分钟）
.tools\nsis\makensis.exe /DAPP_DIR=<abs path to .app-dist> installer.nsi
# => dist\DSH-Desktop-Setup-0.1.0-x64.exe（约 151 MB）

# 7) 验证
powershell -ExecutionPolicy Bypass -File verify.ps1       # 静默安装/启动/卸载冒烟
```

说明：本机构建时通过 Clash 代理（127.0.0.1:7897）访问 npm/GitHub，npm 缓存被指到工程内
（`.npmrc` 中 `cache=`），因为沙箱禁止写系统缓存目录。普通环境下可去掉代理行。

## 工作原理

- 主进程启动时先用 `net` 探测一个空闲本地端口，再用内嵌 Node 运行
  `node_modules\@deepseek-ai\dsh\lib\bin.js web --port <port>`（cwd 为 resources\dsh）。
- 轮询 `http://127.0.0.1:<port>` 就绪后，BrowserWindow 加载该地址（即官方 WebUI）。
- 生产环境子进程 stdio 全部指向 NUL，避免无控制台时句柄无效导致服务器 EPIPE 退出；
  开发模式（未打包）用管道把服务器日志打到终端。
- 退出时 `taskkill /T` 清理服务器进程树；单实例锁防止重复启动。

## 已知限制

- 安装包未做代码签名，首次运行有 SmartScreen 提示。
- 桌面版使用独立的 DSH_HOME；如需沿用命令行已有的模型配置，
  把 `~/.dsh` 的内容复制到 `%APPDATA%\dsh-desktop\dsh-home` 即可。
- 当前仅提供 Windows x64 安装包（打包与验证均在该平台完成）；
  源码架构跨平台，其它平台需补充对应的 electron-builder 目标与运行时。
