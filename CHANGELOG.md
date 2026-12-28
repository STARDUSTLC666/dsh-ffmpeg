# 更新记录

## 0.7.26 (2026-12-29)

- 升级共享更新组件至 0.2.14。在支持按包名筛选的 DSH 上，周期检查只读取受管插件，减少空闲时的主线程停顿。见 [dsh-suite#3](https://github.com/STARDUSTLC666/dsh-suite/issues/3)。
- Limit periodic update scans to managed bundles on hosts that support filtering by name.

## 0.7.25 (2026-12-27)

- 修复 DSH 0.3.0-rc.3 启动时更新组件读取未注入的 root 导致的崩溃。服务端和网页端均兼容 Cordis 4.1 和 4.2。
- Update the host and browser hooks to @stardustlc/dsh-updates 0.2.13 to avoid reading an undeclared root service on Cordis 4.2.

## 0.7.24 (2026-12-12)

- 关闭本插件的自动检查时，同时取消排队与进行中的后台检查，忽略迟到结果。手动检查和其他插件不受影响；重启时保留完整的插件更新缓存并跳过损坏记录。
- Cancel queued and in-flight background checks per plugin without interrupting manual checks or other plugins. Keep the complete update cache across restarts and skip malformed records.
- 避免迟到的轮询结果覆盖更新页面的新状态。
- Prevent a delayed poll from replacing a newer status in the update controls.

## 0.7.23 (2026-12-04)

- MP4 内嵌的 mov_text 字幕现在可导出为 SRT、WebVTT 或 ASS。提取到 MKV 或 MP4 时优先复制字幕轨，编码不兼容时再转换。失败或取消会保留已有目标文件。
- 剪辑结果保留请求时长 `duration`，另列成品实测时长 `actualDuration`。测量失败时显示「实际时长未测得」，较长和较短的成品有不同提示。
- Export embedded MP4 text subtitles as SRT, WebVTT, or ASS. MKV and MP4 extraction first tries a stream copy and converts incompatible subtitle codecs. An interrupted or failed extraction preserves an existing destination.
- Clip results keep the requested `duration` and report the measured `actualDuration`. Unavailable measurements are explicit, with separate guidance for shorter and longer clips.

感谢 @jietian10 提供复现样例、补丁和测试。[Issue #8](https://github.com/STARDUSTLC666/dsh-ffmpeg/issues/8)

## 0.7.22 (2026-11-28)

- 平均帧率为零或无效时，媒体探测改用有效的备用帧率，供分镜采样使用。
- Use the reported fallback frame rate when the average is zero or invalid.

## 0.7.21 (2026-11-23)

- 修复 `ffmpeg_frames` 前置参数校验与异常目录清理：`times` 超限、非法时间点与 `every <= 0` 在创建 `outputDir` / `run-*` 子目录之前即被拦截，执行失败时自动清理新建空 `run-*` 目录，并补充回归测试。
- 同步中英文文档、配置与注释：`docs/USAGE.en.md` 补全全部 11 个工具（新增 `ffmpeg_frames`、`ffmpeg_storyboard`、`ffmpeg_adjust`、`ffmpeg_health` 及示例），`docs/USAGE.md` 工具表补齐 `ffmpeg_storyboard`；补充 `graceMs` 配置项说明，校准依赖与工作区路径描述，更新 `docs/REFERENCE.{zh,en}.md` 语言切换链接与兼容更新说明。
- Validate `ffmpeg_frames` inputs (`times`, timestamps, `every`) before creating `run-*` directories and clean up `run-*` on failure (with unit tests); complete all 11 tools and examples in `docs/USAGE.{md,en.md}`, document `graceMs`, align dependency/path docs and source comments, and fix `docs/REFERENCE.{zh,en}.md` language links and update wording.

## 0.7.20 (2026-11-20)

- 升级共享更新组件至 0.2.10，移除跨插件右下角浮动提醒，保留工作台及插件详情页更新控制。

## 0.7.19 (2026-11-20)

- 维护验收：重新验证源码构建、媒体处理、源文件保护、会话工作区与取消回归，保持现有工具参数和输出格式。
- Maintenance verification covers builds, media operations, source-file protection, session workspaces, and cancellation while preserving tool inputs and output formats.
- 同步共享更新组件 0.2.9，修复取消窗口和失败响应清理，并确保运行中旧协调器在空闲后接管修复。

## 0.7.18 (2026-11-20)

- 升级共享更新组件至 `@stardustlc/dsh-updates@0.2.7`：对话页「有新版本」提醒浮卡支持无交互 15 秒自动收起（悬停、聚焦、查看记录或确认弹窗时自动暂停，安装成功提示 6 秒收起，安装中/失败/需要重启仍保持常驻不隐藏）。
- Upgrade `@stardustlc/dsh-updates` to `0.2.7`: auto-dismiss idle update reminder cards after 15s and silent complete cards after 6s while pausing on hover/focus/notes/dialogs and keeping active, failed, or restart-required cards pinned.

## 0.7.17 (2026-11-20)

- 升级共享更新组件至 `@stardustlc/dsh-updates@0.2.6`：端到端验收修复浮卡与日历按钮重叠、详情页/工作台挂载时瞬时让位及 `package-moved` / 包管理器报错诊断文案，继续保持过期检查自动刷新与 `bundle-in-use` 指导。
- Upgrade `@stardustlc/dsh-updates` to `0.2.6`: E2E-verified fixes for floating Calendar FAB clearance, immediate reminder yield on native detail/workbench mount, and clearer `package-moved` / package-manager error messages, alongside auto-refresh and `bundle-in-use` guidance.

## 0.7.16 (2026-11-18)

- 升级共享更新组件至 `@stardustlc/dsh-updates@0.2.5`：独立安装插件详情页底栏去重（保留组合包组件委派与对话页热更新卡片），补齐 `bundle-in-use` 组合包占用提示说明，并在检查结果过期或远端版本变更时自动刷新元数据，彻底消除 `check-first` 卡顿。
- Upgrade `@stardustlc/dsh-updates` to `0.2.5`: deduplicate standalone native plugin detail footers while keeping Suite delegation and in-chat reminder cards, surface clear `bundle-in-use` guidance, and automatically refresh expired update checks without `check-first` stalls.

## 0.7.15 (2026-11-18)

- 升级共享更新组件至 `@stardustlc/dsh-updates@0.2.4`：对话页新增一键热更新提醒卡片，自动检查周期缩短至 6 小时，手动热更新后可顺手开启包含兼容功能小版本的空闲自动更新。
- Upgrade `@stardustlc/dsh-updates` to `0.2.4`: add an actionable in-chat hot-update reminder card, 6-hour background update checks, compatible minor+patch idle auto-updates, and a post-update opt-in prompt.

## 0.7.14 (2026-11-18)

- 同步 `@stardustlc/dsh-updates` 0.2.3：侧边栏工作台平时默认隐藏底部更新栏（零高度占用），仅在检测到兼容新版本或执行更新时浮现单行精简提示条；完整更新设置与检查入口统一保留在 DSH「插件」详情页底部。
- Sync `@stardustlc/dsh-updates` 0.2.3: keep the sidebar workbench update footer hidden by default when up-to-date, surfacing a single-line compact strip only for actionable updates or active jobs while retaining full controls in native Plugin Details.

## 0.7.13 (2026-11-18)

- 重写中英文快速上手与日常剪辑流程：去除要求用户记忆底层函数名的步骤，改为「看时间戳总览图选点 → 自然语言剪辑/压制/烧字幕 → 播放核对」三步流与可直接复制的场景话术。
- Rewrite bilingual quick-start workflows around human goals (visual timestamp sheet -> natural-language trim/compress/subtitles/GIF -> playback check) with copy-ready prompts.

## 0.7.12 (2026-11-18)

- 更新区底部新增克制、无打扰的 GitHub 点赞与问题反馈快捷链接，并完善中英文检索关键词。
- Add subtle, non-intrusive GitHub Star and issue feedback links in the update footer, and expand search keywords.

## 0.7.11 (2026-11-18)

- 同步 `@stardustlc/dsh-updates` 0.2.1：恢复 Suite 整包统一更新（移除独立拆包迁移），保留整包与独立插件的原地热更新与失败自动回滚。
- Sync `@stardustlc/dsh-updates` 0.2.1: restore unified Suite bundle updates (removing standalone conversion) while retaining in-place hot reload and automatic rollback.

## 0.7.10 (2026-11-18)

- 深度适配 DSH 0.2.2：补齐 manifestVersion 1 与双语元数据；改用 Cordis 4 `ctx.effect` 管理生命周期，增强滤镜路径中 `[` `]` `,` `;` 字符转义，并为探测与健康检查工具声明并发安全。
- Deeply adapt to DSH 0.2.2: add manifestVersion 1 and bilingual locale metadata; migrate lifecycle cleanup to Cordis 4 `ctx.effect`, escape `[` `]` `,` `;` in filter paths, and mark probe/health tools concurrency-safe.

## 0.7.9 (2026-11-17)

- 在原生插件详情页单独检查和安装兼容版本。自动安装默认关闭，可为该插件开启空闲时的稳定补丁更新。
- Check and install compatible versions separately from the native plugin details. Automatic installation is off by default. Enable it for this plugin to apply stable patches while idle.

## 0.7.8 (2026-11-14)

- 适配 DSH 0.2.2-rc.3：最低 Harness 版本声明提升至 0.2.2-rc.3，运行时代码未变。
- Support DSH 0.2.2-rc.3: raise the minimum Harness declaration to 0.2.2-rc.3; runtime code is unchanged.

## 0.7.7 (2026-11-08)

- 将最低 DSH 版本对齐到已验收的 0.2.1-rc.2，修复插件市场在该版本安装前直接拒绝的问题；保留宿主权限、进程执行及用户选择更新的机制，不要求版本豁免（#7）。
- Support verified DSH 0.2.1-rc.2 installations without an allow-version exemption; retain native permissions, subprocess execution and optional updates.

## 0.7.6 (2026-11-04)

- 同步共享界面：嵌入设置时继承宿主底色，输入框跟随主题，空状态保持可读宽度；新版 DSH 可显示插件设置图标。
- Align embedded surfaces, themed inputs, readable empty states and optional native settings icons.
- 分镜参数对齐官方 SDK 支持的 schema 子集，范围仍由执行层严格校验。
- Align storyboard schemas with the native SDK subset while keeping runtime bounds.


## 0.7.5 (2026-10-30)

- `ffmpeg_health` 现在输出实际探测的可执行文件路径，失败时附 1-3 步修复指引（安装 FFmpeg / 加入 PATH / 配置 ffmpegPath 或 DSH_FFMPEG_PATH / 重启 DSH）并在结构化结果里给出 `hint`；工具结果文本同步显示。
- 可执行文件缺失（ENOENT）时，各工具直接给出可行动的修复文案并点名 `ffmpeg_health`，其他错误（如 EACCES）保持原样不被改写；取消语义不变。
- 使用说明新增「故障排查」表：ENOENT、退出码失败、超时、4MB 输出截断、覆盖拒绝、源文件保护与总览图时间含义。
- Health now prints the probed executable paths, adds numbered next steps and a structured hint on failure; missing binaries produce actionable tool errors that point at ffmpeg_health while other errors stay untouched; new troubleshooting docs.

## 0.7.4 (2026-10-30)

- 重整中英文首页：用途、三步流程图、安装入口与操作示例；详细配置与边界集中到完整说明。
- 保留下载统计、独立更新选择、问题反馈和贡献入口；原封面与运行功能保留。
- Refresh bilingual landing pages, workflow artwork, quick starts and reference navigation.


## 0.7.3 (2026-10-30)

- 原生插件列表与详情新增专门生成的鲸鱼娘图标：大头像、独立功能符号、透明留白，适合 30 / 36 px 显示；原封面保留。
- Add purpose-made whale-girl artwork with a distinct function emblem, transparent padding and small-size readability; preserve the original cover.


[返回简介](README.md) · [使用说明](docs/USAGE.md) · [验证记录](docs/VALIDATION.md)

[历史英文记录](docs/CHANGELOG.en.md)

## 0.7.2 (2026-10-29)

- 补齐中英文使用流程：准备、入口、具体操作与结果核对；新增累计 npm 下载徽章并保留月统计。
- Add practical getting-started workflows and lifetime npm download badges alongside monthly counts.

## 0.7.1 (2026-10-29)

- 修复极短、分数帧率视频的采样时间取整越过最后一帧：向下取微秒精度，源文件保持不变。
- Avoid rounding past the final frame when sampling short fractional-frame-rate clips.

## 0.7.0 (2026-10-29)

- 新增 ffmpeg_storyboard：均匀采样并拼成单张 PNG 总览图，附每格采样目标时间；可指定片段范围，保留原视频与已有成品。失败或取消会清理临时采样，不发布半成品。
- Add ffmpeg_storyboard for bounded, uniform video contact sheets with per-cell target times and optional time ranges. Preserve source files and existing output; clean scratch and publish only a completed PNG.

## 0.6.4 (2026-10-29)

- 同步仓库与 npm 的简明介绍、中英文 README 和反馈入口；本次为文档与包元数据更新。
- Sync npm descriptions and both README guides with the repository, including issue and pull-request links.

## 0.6.3 (2026-10-27)

- 修复分批更新时的新旧更新控件混用：保留原页面、草稿与安装保护，空闲后接管旧控制器，兼容旧入口。

## 0.6.2 (2026-10-27)

- 更新控件移至原有工作台或原生插件详情页底部；更新记录与选项原地展开，移除独立更新菜单与页面。
- 保留原页面操作与草稿，自动安装默认关闭；安装前确认，遇到未保存修改或运行任务时暂停。

## 0.6.1 (2026-10-27)

- Keep this component's own update entry visible when installed transitively through Suite. Confirm whole-Suite update scope before opening its controls.
- Keep automatic installation off by default and preserve independent installation behavior.

## 0.6.0 (2026-10-26)

- Add this plugin’s own update controls and independent preferences. Automatic installation stays off until explicitly enabled.
- Confirm manual installs, preserve local sources and disabled state, pause for tasks or unsaved changes, and use native DSH recovery without forced restarts.
- Require the public DSH 0.2.1-rc.3 update APIs; Suite components remain managed through Suite.

## 0.5.1（2026-10-26）

- 抽帧默认使用每次独立的 run 目录；显式帧序列检查实际文件冲突。输出保护覆盖所有拼接输入、字幕源、符号链接及硬链接别名。
- Windows 回归 114 项通过、1 项跳过；宿主与未验收范围见[本次记录](docs/validation-0.5.1.md)。

## 0.5.0 (2026-10-15)

- 修复 GIF 的起点和时长选项作用到错误输入，调色板以单帧写入；非零起点也能按指定区间导出。
- 重编码拼接先统一画布、帧率、像素比例与时间戳，可指定目标宽高和帧率，等比补边。
- 混合有声/无声素材时只为无声片段补静音，保留其余片段的声音；全无声素材保持无音轨。

## 0.4.5 (2026-10-05)

- 输入、输出、字幕与抽帧路径按当前 DSH 会话工作区解析，避免宿主启动目录造成找错文件；非法时间参数立即报错。

## 0.4.4 (2026-09-28)

- 更新官方 Harness 0.2.0-rc.1 的兼容声明和共同加载验证；运行时代码未变。验证范围见[验证记录](docs/VALIDATION.md)。

## 0.4.3 (2026-09-19)

- 修复抽帧数到旧帧/清单截断、取消被当成功、取消文案丢原因、`+2dB` 被拒；音轨提取非 AAC 自动转 AAC、concat 混合音轨可用、ffprobe 截断明确报错。测试 102 项。

## 更早的改动

完整历史可查阅 [GitHub 提交记录](https://github.com/STARDUSTLC666/dsh-ffmpeg/commits/master)。
