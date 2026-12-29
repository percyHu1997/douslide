<img src="extension/icons/128.png" width="80" alt="抖滑图标">

# 抖滑 DouSlide · 抖音网页版触屏手势插件与油猴脚本

**像用 iPad 一样，刷网页版抖音。**

在触屏 Mac、Windows 平板等触屏电脑上，用手指上下滑动切换视频，长按两倍速、下滑锁定，左滑看作者作品。支持拖动进度条、双指缩放和清屏。独立开发，与抖音官方无关联。

[![最新版本](https://img.shields.io/github/v/release/percyHu1997/douslide?label=Release&color=1b9382)](https://github.com/percyHu1997/douslide/releases/latest)
[![GitHub 发布附件累计下载](https://img.shields.io/github/downloads/percyHu1997/douslide/total?label=Downloads&color=2177bc)](https://github.com/percyHu1997/douslide/releases)
[![构建与发布](https://github.com/percyHu1997/douslide/actions/workflows/release.yml/badge.svg)](https://github.com/percyHu1997/douslide/actions/workflows/release.yml)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-5e60b7)](extension/manifest.json)

**[访问抖滑官网](https://percyhu1997.github.io/douslide/)　[图文安装教程](https://percyhu1997.github.io/douslide/#install)　[如何更新](https://percyhu1997.github.io/douslide/#update)**

## 让 AI 帮你安装抖滑

把下面这段话复制给能操作你电脑的 AI 助手，例如 Codex。

> 请按 https://percyhu1997.github.io/douslide/INSTALL.md 帮我安装抖滑。先检查我平时刷抖音的浏览器里是否已经装过，只启用一个版本。安装后打开抖音推荐页验证，告诉我安装位置和实际测试结果。

[AI 安装指南](docs/INSTALL.md) · [纯文本索引](https://percyhu1997.github.io/douslide/llms.txt) · [隐私说明](PRIVACY.md) · [开发指南](docs/DEVELOPMENT.md) · [更新记录](CHANGELOG.md)

## 自己安装，选一种就够了

| 你的电脑 | 下载与安装 |
| --- | --- |
| Chrome、Edge 等支持本地扩展的桌面浏览器 | [下载扩展 ZIP](https://percyhu1997.github.io/douslide/douslide.zip)，解压后按[本地安装](#本地安装)加载 |
| 已有 Tampermonkey（篡改猴）等脚本管理器 | [安装油猴脚本](https://percyhu1997.github.io/douslide/douslide.user.js)，在管理器中确认安装并刷新抖音 |

两种版本请勿同时启用。安装后打开[抖音推荐页](https://www.douyin.com/?recommend=1)，轻触画面，点左上角「抖滑」查看手势分区指南。

[15 秒手势演示](https://percyhu1997.github.io/douslide/demo.mp4) · [GitHub 备用下载](https://github.com/percyHu1997/douslide/releases/latest)

## 手势分区指南

左、右深蓝区长按加速。底部绿色窄带从当前时间快退或快进，最下方的进度条直接定位。

![抖滑手势分区指南，左右各 20% 长按 1.5 秒进入两倍速，向下滑动锁定](docs/guide.png)

## 抖滑菜单

点播放器左上角的「抖滑」，可以重新打开指南、调整滑动灵敏度，或单独关闭倍速和进度条。

![抖滑菜单，展示手势指南、全屏、清屏、缩放、自动隐藏和触控设置](docs/menu.png)

以上两图用扩展界面代码在示例背景上渲染，不含真实用户内容。

## 手势速查

| 起点 | 手势 | 效果 |
| --- | --- | --- |
| 视频主体 | 上滑或下滑 | 下一条或上一条 |
| 视频主体 | 左滑 | 查看作者作品，展开后左右滑均可收起 |
| 视频两侧各 20% | 按住 1.5 秒 | 临时 2 倍速，松开恢复 |
| 正在长按加速时 | 下滑 | 锁定倍速，点浮动的 2× 恢复 |
| 进度条上方 60 个 CSS 像素 | 横拖 | 从按下时的播放时间快退或快进 |
| 进度条本身 | 点按或拖动 | 直接定位。向上移再横拖可精细调节 |
| 视频画面 | 双指轻点或张合 | 切换清屏或缩放画面 |

底部进度区域优先于两侧倍速区。点「抖滑 → 手势分区指南」可重新查看提示。按住 Shift 右键可打开原菜单。

## 本地安装

1. 解压发布包，或下载仓库并找到 `extension` 目录。
2. 打开 `chrome://extensions` 或 `edge://extensions`，开启开发者模式，选择「加载已解压的扩展程序」。
3. 选择直接包含 `manifest.json` 的目录，保留该目录。刷新 [抖音推荐页](https://www.douyin.com/?recommend=1)。
4. 可选用浏览器自带的「安装为应用」打开抖音。手势扩展仍需安装在同一浏览器配置中。

### 安装示意

| 1. 解压扩展 ZIP | 2. 开启开发者模式并加载 | 3. 检查开关并刷新抖音 |
| --- | --- | --- |
| ![找到 manifest.json 所在文件夹](docs/unzip.svg) | ![选择加载已解压的扩展程序](docs/extensions.svg) | ![打开抖滑手势分区指南](docs/loaded.svg) |

## 更新抖滑

从 1.9.0 起，GitHub 版扩展在打开抖音时检查 GitHub 的最新稳定版，自动检查间隔至少为 24 小时。更新提示显示在「抖滑」菜单顶部。可在菜单中关闭「每日自动检查」，或随时点「检查更新」。网络异常时仍可使用手势。

先备份原安装目录，再将 [最新版扩展 ZIP](https://github.com/percyHu1997/douslide/releases/latest) 的内容解压到原目录，在扩展管理页点击「重新加载」，最后刷新抖音。无需卸载。旧版 1.8.0 需要手动完成这次更新才能收到后续提醒。

## 兼容范围

适配桌面端抖音单列视频。图文、直播和广告可能没有可拖动的时间轴。需要系统向浏览器传递相应的触摸、指针或滚动事件。若设备只发出一次右键事件，无法测量按住时间，请点 2×。双指操作可通过菜单替代。

已在 macOS 的 Chrome 网页应用中调试。其他浏览器尚未实机验证。请使用支持 Manifest V3、后台服务工作线程和加载已解压扩展的桌面版本。双核浏览器请在极速模式打开抖音。

| 浏览器 | 可尝试的入口 |
| --- | --- |
| 360 安全浏览器、360 极速浏览器 X | 菜单 → 扩展管理，查找开发者模式 |
| QQ 浏览器、2345 加速浏览器 | 菜单 → 应用中心或扩展管理 |
| 搜狗高速浏览器 | 应用中心 → 管理扩展程序 |
| 夸克 PC、其他 Chromium 浏览器 | 在设置中查找扩展管理，确认可加载本地文件夹 |

只有插件商店、没有本地加载入口的版本无法按此方法安装。请勿关闭安全防护。不同触屏驱动、浏览器版本与网页改版可能影响识别。

## 抖音网页版触屏常见问题

### 触屏 Mac 怎么像 iPad 一样刷抖音？

Mac 外接触摸屏后，先确认手指能在浏览器里滚动网页。用同一个 Chrome 个人资料安装抖滑，再打开抖音推荐页，从视频中间上滑。若只能点按，请在抖滑菜单查看「输入检测」，确认驱动是否传递了连续滑动事件。

### Windows 平板、Surface 怎么上下滑动切视频？

先打开单列普通视频，收起评论和作者作品，从画面中间上滑。如果网页只滚动，检查浏览器是否接收到触摸输入。[查看滑动排查步骤](https://percyhu1997.github.io/douslide/touch.html)

### 电脑刷抖音长按弹出右键菜单，怎么开两倍速？

在视频左右两侧按住 1.5 秒。若驱动只发送右键事件，可点悬浮的 2× 按钮。[查看锁定倍速的方法](https://percyhu1997.github.io/douslide/speed.html)

### 拖动进度条为什么会打开作者作品？

拖动起点过高会触发左滑。贴着进度条直接定位，在它上方的窄带横拖则从原进度微调。[查看进度区示意](https://percyhu1997.github.io/douslide/seek.html)

## 反馈

请在 [Issues](https://github.com/percyHu1997/douslide/issues) 中附上系统、浏览器版本、触摸设备与复现步骤。请勿附带账号、私信或敏感截图。
