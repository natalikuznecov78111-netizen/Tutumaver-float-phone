# 分享版本地检查

在仓库根目录执行，使用 Node.js 20.19+（或 22 LTS）与 JDK 17+：

```sh
npm ci
npm run check:share
npm run typecheck
npm run android:web
```

`check:share` 先检查分享版包名和客户端依赖图，再逐个运行 67 组回归。任何一组失败、超时或缺少依赖，命令都会以非零状态退出并显示具体错误。检查使用隔离的存储、模拟接口和 DOM，不读取用户数据，也不调用真实生成 API。

检查范围包括记忆保存与来源隔离、Chat/通话、语音播放、网飞操作与截图、相册权限、桌面任务、查手机、钱包和生成结果保留。用户端 YouTube、查手机里的 YouTube、Netflix 和独立剧情 App 必须连接到客户端；幕后和 LAB 人格/预设迁移不得进入。另检查联系人推荐、MiniMax 原生音色列表和记忆任务分段。

DOM 检查依赖已列入开发依赖的 `jsdom`，无需准备仓库外的临时目录。更新附件编号检查会用实际安装的 Capacitor getter 与源码中的 Java 解析方法编译运行临时测试；需要 `java` 和 `javac` 在 PATH 中，或设置 `JAVA_HOME`。临时文件在检查后自动删除。

历史 `check-resource*`、按日期命名的快照，以及已排除 App 的旧检查不属于这 67 组回归；它们可能仍描述旧版本行为。`check:share` 通过不等于所有历史脚本通过。

这些检查不代替 Android/iOS 真机验收、视频解码、后台保活或真实 API/TTS 服务验证。
