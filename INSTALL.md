# 抖滑 DouSlide 安装指南（适用于用户和 AI 助手）

**像用 iPad 一样，刷网页版抖音。** 抖滑为桌面浏览器中的抖音单列推荐视频添加触屏手势。使用触屏 Mac（如外接触摸屏的 Mac）时，请先确认浏览器能接收手指滑动。iPad 指操作体验，安装目标是电脑浏览器。无需 IPA、模拟器、管理员权限或编译工具。

- 项目仓库 <https://github.com/percyHu1997/douslide>
- 图文教程 <https://percyhu1997.github.io/douslide/#install>
- 隐私说明 <https://github.com/percyHu1997/douslide/blob/main/PRIVACY.md>

## 1. 确认安装目标

先确定用户平常打开抖音的电脑、浏览器和个人资料。若抖音已安装为网页应用，使用创建它的浏览器和同一份个人资料。安装到临时自动化浏览器不会影响用户的日常浏览器。

先检查扩展管理页和脚本管理器里是否已有「抖滑」。已有可用版本时直接验证，更新时沿用原方式。只启用一份，否则可能滑一次跳两条。

| 当前环境 | 路径 |
| --- | --- |
| 用户已指定扩展或脚本 | 优先按用户选择 |
| 已装 Tampermonkey（篡改猴）等兼容管理器 | 可选第 3 节的油猴脚本 |
| Chrome、Edge 或可加载本地 Manifest V3 扩展的桌面浏览器 | 默认按第 2 节加载 ZIP |
| 只有手机、iPad，或浏览器受组织策略限制 | 说明限制，保留电脑安装链接，不绕过限制 |

扩展版已在 macOS Chrome 调试。Windows、Surface、国内双核浏览器及油猴版的真实触摸效果仍需按设备验证。需要用户登录、授权或在系统文件选择器中操作时，说明当前应选的项目及路径。无需提供密码或验证码。

## 2. 安装浏览器扩展

### 下载并核对

1. 从 [GitHub 最新正式版](https://github.com/percyHu1997/douslide/releases/latest) 下载名为 `douslide-版本号.zip` 的附件，跳过 Source code。也可直接下载[官网备用 ZIP](https://percyhu1997.github.io/douslide/douslide.zip)。
2. 自动化助手可读取 <https://api.github.com/repos/percyHu1997/douslide/releases/latest>。例如 `tag_name` 为 `v1.9.1` 时，只选 `assets` 中 `name` 为 `douslide-1.9.1.zip` 且 `state` 为 `uploaded` 的 `browser_download_url`。版本号从当次响应读取。不要用 `zipball_url`，它指向源码。
3. 若该版本的附件提供 `digest`，将其与下载文件的 SHA-256 比较。macOS 可用 `shasum -a 256 douslide.zip`，Windows PowerShell 可用 `Get-FileHash .\\douslide.zip -Algorithm SHA256`，按实际文件名替换。比较时忽略大小写和 `sha256:` 前缀。校验失败先停止，重新核实版本与来源。接口不可用时明确说明未核验哈希。
4. 解压到用户可写、长期保留的独立文件夹，例如用户文稿目录下的 `DouSlide/extension`。先检查是否已有文件，避免覆盖其他项目。浏览器持续从这里加载，安装后保留文件夹。

### 选对目录

- 发布包解压后直接选含 `manifest.json` 的文件夹。已有完整源码时，选仓库内的 `extension/`，无需运行构建命令。
- 检查清单中的 `name` 为「抖滑」、`manifest_version` 为 3、`version` 与所选版本一致。当前发行版只申请 `storage`，内容脚本匹配 `https://www.douyin.com/*` 和 `https://douyin.com/*`。扩展另可检查 GitHub 公开版本信息。权限超出说明时先核实。
- 不选 ZIP 文件、仓库根目录或官网的 `docs/`。如果浏览器提示找不到清单，向下一层找 `manifest.json`。

### 在日常浏览器里加载

1. 在地址栏输入 `chrome://extensions/` 或 `edge://extensions/`。360、QQ、搜狗、2345、夸克 PC 可在菜单查找「扩展管理」，双核浏览器使用极速模式。
2. 开启扩展管理页的「开发者模式」，点「加载已解压的扩展程序」或「加载解压缩的扩展」，选择上一步的文件夹。无需关闭系统防护或修改浏览器配置文件。
3. 确认「抖滑」卡片已启用，版本正确，允许访问抖音。继续第 4 节。

## 3. 安装油猴脚本

1. 在装有脚本管理器的浏览器打开 <https://percyhu1997.github.io/douslide/douslide.user.js>。这是独立脚本，无需再加载 ZIP。
2. 检查脚本名称、作者 percyHu1997 和两个抖音匹配域名。它使用 GM_getValue、GM_setValue、GM_deleteValue 和 GM_addStyle 保存本地偏好及添加样式。
3. 在管理器中确认安装并启用。如果页面只显示代码，检查管理器的用户脚本权限，或在管理器中新建脚本，用完整文件替换模板并保存。不要把代码粘贴到网页控制台。

## 4. 验证实际效果

1. 打开或刷新 <https://www.douyin.com/?recommend=1>，等单列普通视频开始播放。若出现首次指南，关闭后轻触画面，确认左上角出现「抖滑」。
2. 打开「抖滑 → 手势分区指南」。在画面中央上滑，应只切换一条视频。按住视频左右任一侧的外侧 20% 区域 1.5 秒，应进入 2 倍速，松手恢复。
3. 没有按钮时检查个人资料、站点访问权限和启用状态，再刷新。能打开菜单但手势失效时，查看「输入检测」并排除触摸驱动只发送右键的情况。

AI 助手请报告浏览器、安装方式、版本、实际安装目录或脚本名称，以及验证到哪一步。只有文件时写「已下载，待加载」。看见启用状态但未测试网页时写「已启用，待验证」。不能模拟真实触屏时明确标注「触屏待实测」。

## 5. 更新与移除

- ZIP 版先备份原目录，再将校验过的扩展文件放回原路径，在扩展管理页点「重新加载」并刷新抖音。需要卸载时先在管理页移除扩展，保留其他文件。
- 油猴版在脚本管理器更新、停用或删除。要重置偏好，可先点抖滑菜单的「清除脚本设置」。
