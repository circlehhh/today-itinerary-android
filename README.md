# 今日行程表

给自己用的安卓行程本，中文界面。可以装到红米 REDMI Turbo 5 上，也适用于 Android 12 及以上的手机。不上传应用商店。

桌面有两种小部件：

- **今日行程（方形）**：只显示今天的事项。
- **今日行程（长方形）**：显示今天的日期，以及今天的事项。

每条事项前面有对勾。点一下标成完成，标题加删除线；再点一下取消。在软件里添加或删除后，小部件会跟着刷新。

## 安装

调试签名的安装包：

`dist/today-itinerary-debug.apk`

红米 / HyperOS：

1. 把 APK 拷到手机（数据线、微信或网盘文件都可以，软件本身不联网）。
2. 用文件管理打开它。如果系统拦住，到「设置 → 隐私保护 → 特殊权限 → 安装未知应用」，允许当前用来打开文件的那个应用。
3. 安装「今日行程表」。

电脑上也可以：

```bash
adb install -r dist/today-itinerary-debug.apk
```

这是 debug 签名，用来侧载。不要拿去上架。

## 添加小部件

澎湃 / HyperOS 的小部件中心首页是小米小部件。本应用的两个小部件在「安卓小部件」里：桌面双指捏合 → 小部件 → 右上角搜索 → 滑到底 →「安卓小部件」。

软件右上角的小圆点「i」里有同样的说明。红米若要用系统的「放到桌面」请求，需要打开该应用的「桌面快捷方式」。

两种小部件都是上面当天日期，左边当月日历，右边当天事项。默认尽量横跨桌面一整行，高度大约三格。点对勾可以划线完成。

## 界面

打开后左边是大号日期，右边是当月日历，左下两个圆按钮翻月。点某一天看那天的行程，「今天」回到今天。没有事项时中间是「+ 新事项」，有事项时列表下方仍有「+ 新事项」。右上角数字是透明度，点开可调，并写回 itinerary.json 的 transparency。同步在「i」的说明里，标成未开通。

## 软件里

可以切换日期查看和编辑，小部件始终只显示今天。可以添加事项（最多 80 字）、可选时间、勾选、点标题编辑、删除。主题分浅色和深色，存在行程文件的 `theme` 里。

页面窗口直接透出桌面壁纸，卡片大约三到四成不透明，圆角和浅高光边还在。色板参考 Liquid Glass UI v3.1（MIT，https://liquidglass.onemorethink.dev/docs/installation ）。那套是网页组件，没有打进这个安装包，也没有实时折射。

## 同步（未开通）

同步说明在右上角「i」里，标成未开通。可以导出或导入 `itinerary.json`，没有账号，也不会上网。

接口在 `core/src/main/kotlin/app/todayitinerary/sync/ItinerarySync.kt`。`syncWithComputer()` 固定返回未开通。

手机上的文件和电脑版本地文件是同一套结构。任务字段用 `id`、`title`、`note`、`time`（`null` 或 `HH:MM`）、`done`、`createdAt`，按 `days` 的 `YYYY-MM-DD` 分组。`pinned`、`floating`、`edge` 原样保留、不展示。`transparency` 仍是 0 到 100 的整数，手机右上角的数字用来调节玻璃透明度。导入文件里多出来的字段，再导出时还在。

手机里的文件在应用私有目录：`files/itinerary.json`。平时用软件里的导出即可。

## 从源码构建

需要 JDK 17 或以上，以及 Android SDK 35。

```bash
export ANDROID_HOME="$HOME/android-sdk"
./gradlew :core:test :app:assembleDebug
```

产物在 `app/build/outputs/apk/debug/app-debug.apk`。仓库里的 `dist/today-itinerary-debug.apk` 是同一次构建拷出来的。
