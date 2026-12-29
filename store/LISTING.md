# 抖滑

## 中文简介

为抖音网页版添加触屏手势。上下滑切换视频，横拖调节进度，两侧长按 1.5 秒开启 2 倍速，向下滑动锁定。独立开发，非官方扩展。

## 中文详情

用手指在触屏电脑上刷抖音。进入网页版推荐页，打开「抖滑 → 手势分区指南」就能查看每个区域的操作。

- 上下滑切换视频，左滑查看作者作品，左右滑收起作品列表。
- 在视频左侧或右侧各 20% 区域按住 1.5 秒，临时开启 2 倍速。向下滑动锁定，点 2× 恢复。
- 在进度条上点按或拖动可直接定位。在它上方的窄带横拖，从当前时间快进或快退。
- 双指轻点清屏，双指张合缩放。也可使用菜单调整。

面向能传递触控事件的桌面设备。部分驱动会将触摸转换为鼠标或滚动事件，长按及双指功能可能受限。直播、图文等内容不一定支持进度调节。

抖滑是第三方独立扩展，与抖音官方无关联。扩展只在抖音网页版运行，设置保存在本机，可关闭每日 GitHub 版本检查，不上传浏览记录。

## English

**DouSlide — Touch gestures for Douyin web**

Swipe vertically through videos and swipe left to view a creator’s posts. Hold either outer fifth of a video for 1.5 seconds to play at 2×. Slide down to lock the speed and tap 2× to restore it. Drag along the timeline to jump or just above it to seek from the current position. Pinch to zoom and tap with two fingers to hide controls.

Designed for desktop touchscreens. Gesture availability depends on the input driver. The interface is in Simplified Chinese. This independent extension is not affiliated with Douyin. Preferences stay on your device. Daily checks for a stable release on GitHub can be disabled.

## 审核资料

单一用途为给抖音网页版视频播放器提供触控操作。storage 用于在本机记住手势开关、灵敏度、自动隐藏、指南显示状态和版本检查缓存。两个匹配域名用于定位播放器、读取播放时间、识别手势和操作网页原有控件。版本检查由后台读取公开 GitHub Releases 元数据。无远程代码，无广告，无开发者服务器。

- 隐私说明 https://github.com/percyHu1997/douslide/blob/main/PRIVACY.md
- 支持 https://github.com/percyHu1997/douslide/issues
- 验证入口 https://www.douyin.com/?recommend=1

请在可播放的单列视频上测试。网站可能要求登录或地区验证。打开抖滑菜单，查看分区指南，关闭后分别验证视频侧边、主体、时间轴上方和时间轴上的手势。
