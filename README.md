# KEWU CMS 恢复说明

此归档保存 Windows Tauri 应用 0.1.0，以及本地视觉编辑和两级工具栏开发分支的最后提交 `fd2469eb04e31f04ea51f15156093a0cdc394295`。历史工作分支可由该提交重新创建。

## 在 Windows 上恢复

准备 Git、Node.js 24.12.0（npm 11.8.0）、Rust 1.94.0 的 `x86_64-pc-windows-msvc` 工具链、Visual Studio C++ Build Tools、Windows SDK 和 WebView2 Runtime。npm 和 Cargo 的依赖分别由 `package-lock.json` 和 `src-tauri/Cargo.lock` 固定。

在一个可写的空目录执行以下 PowerShell 命令。两个仓库需要处于同一父目录，Vite 从博客仓库直接导入预览的 CSS、交互脚本和 Markdown 插件。

```powershell
git clone --branch archive/closeout-2027-01-01 https://github.com/kewuuuu/kewu-cms.git
git clone https://github.com/kewuuuu/kewu.github.io.git
git -C kewu.github.io checkout --detach 9647b9d9e3bf9460277e4482973303e90f30ac6c
Set-Location kewu-cms
npm ci
npm run build
$recoveryConfig = Join-Path $env:TEMP ([IO.Path]::GetRandomFileName() + '.json')
'{"identifier":"io.github.kewuuuu.kewu-cms"}' | Set-Content -LiteralPath $recoveryConfig -Encoding utf8
try {
    npm run tauri -- build --debug --no-bundle --config $recoveryConfig -- --locked
    if ($LASTEXITCODE -ne 0) { throw 'Tauri build failed.' }
} finally {
    Remove-Item -LiteralPath $recoveryConfig
}
```

`npm run build` 生成 `dist/index.html` 和 `dist/editor.html`。Tauri 打包命令拒绝模板标识 com.tauri.dev。构建时使用上面的临时覆盖文件，桌面应用使用独立的 WebView 数据目录。Tauri 构建生成 `src-tauri/target/debug/app.exe`。开发时可用 `npm run tauri -- dev`，开发服务器绑定 `127.0.0.1:1420`。需要重新建立原工作分支时，运行 `git branch feature/cms-visual-toolbar fd2469eb04e31f04ea51f15156093a0cdc394295`。

## 文章数据与验收

在应用首页选择自己的文章仓库根目录。CMS 从该目录的 `posts/` 读取 Markdown，从可选的 `postCategories.json` 读取分类，编辑时直接写回文章仓库。文章和媒体的备份与访问权限由原文章仓库管理。应用选中的目录与编辑器显示偏好保存在 WebView 本地存储中，恢复后可重新设置。

试用时可先选一个空的临时目录，通过首页的 `+` 新建文章，再重开文章，检查标题、正文、目录、预览和两级工具栏。也可在临时目录的 `posts/sample/sample.md` 放入带有 `title`、`slug` 等 front matter 的 Markdown 用于校对。浏览器可查看前端，写入、目录选择与桌面多窗口需要运行 Tauri。

## 恢复所需文件

- `src/`、HTML 入口、Vite 配置及 npm 锁文件保存前端源码及构建入口。
- `src-tauri/` 的 Rust 源码、Cargo 锁文件、配置、权限及图标保存桌面应用入口。
- 博客预览依赖固定在上面的博客提交，使用 `src/assets/style.css`、`src/assets/image-viewer.js`、`src/assets/code-block.js`、`src/assets/article-enhancements.js` 和 `lib/custom-markdown.js`。
- `node_modules/`、`dist/`、`src-tauri/target/` 和 `src-tauri/gen/` 由安装和构建生成。

## 归档验证

从 GitHub 独立检出 CMS 和固定版本的博客预览依赖，重新获取锁定依赖，成功构建 Vite 前端与 Windows x64 的 Tauri 调试可执行文件。前端产物与 Windows Sandbox 内通过浏览器验证的副本逐字节一致。

浏览器验证覆盖从首页打开新建编辑器、折叠嵌套目录、切换两级工具栏、将可视化编辑同步回 Markdown，以及重新加载后恢复工具栏和拆分视图。沙盒缺少 WebView2 Runtime，原生窗口与文章写入未实测。
