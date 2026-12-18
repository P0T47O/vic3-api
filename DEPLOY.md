# 给部署 Agent 的操作说明

下载包优先按根目录 START.md 启动。以下第 1 至 3 节仅供手动部署，自动部署成功直接到第 4 节，勿重复注册。启动异常先按新版 START.md 的故障排查步骤处理。只安装和验收。玩家另行要求接管后，再读 GOVERN.md。压缩包是独立源代码包，不需要 GitHub 权限、npm 安装、后台服务或 API 密钥。以下命令使用 PowerShell，在同一个会话和解压目录执行。不要把玩家密钥、日志、存档或数据库上传到仓库。

## 1　检查环境

- Windows，Node.js 24。执行 node -v 和 node --input-type=module -e "import 'node:sqlite'"。缺失时说明需要安装的版本，由玩家授权安装。游戏用简体中文，单人模式。根据 Steam 库确认游戏根目录，核对 launcher/launcher-settings.json 的 rawVersion，当前适配 1.15.x。版本不符先说明风险。
- 选择永久可写、路径尽量简单的目录，例如用户主目录下的 Games/vic3-api。不要在压缩包、Steam 创意工坊缓存或临时目录里运行。若发现旧安装、同名目录链接或 wire.lock，先核对来源，勿覆盖、删锁或重复部署。首次部署请玩家先正常关闭游戏和启动器。保留存档、播放集及其他模组。
- 如果游戏从未启动过，先请玩家正常进入一次主菜单再退出，确认游戏用户目录已创建。

## 2　生成并注册本地模组

以下示例中的游戏路径按实机替换。使用普通构建，勿加 --stage 或 --event-trace。构建会在当前包目录生成配套模组和游戏索引。构建失败就停止，报告首个具体错误。

~~~powershell
$game = 'C:\Program Files (x86)\Steam\steamapps\common\Victoria 3\game'
$vic = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Paradox Interactive\Victoria 3'
if (!(Test-Path -LiteralPath "$game\common\goods\00_goods.txt") -or !(Test-Path -LiteralPath $vic)) { throw '确认游戏和文档目录' }
node build.mjs "$game"
if ($LASTEXITCODE) { throw '构建失败' }
$source = (Resolve-Path -LiteralPath '.\vic3_local_economy').Path
$mods = Join-Path $vic 'mod'
if (!(Test-Path -LiteralPath $mods)) { New-Item -ItemType Directory -Path $mods }
$link = Join-Path $mods 'vic3_local_economy'
if (Test-Path -LiteralPath $link) { throw '已有同名模组，请核对位置' }
New-Item -ItemType Junction -Path $link -Target $source
Get-Content -LiteralPath "$link\.metadata\metadata.json"
~~~

链接必须指向客户端旁的 vic3_local_economy。客户端会更新其中的指令和战报文件，复制成两份会导致游戏收不到指令。不要同时启用同名订阅版。目录链接不受支持或启动器找不到模组时，可在游戏与启动器均关闭后设置下方 VIC3_LOG，再执行 node playset.mjs status 和 node playset.mjs enable。该备用方案会备份并调整 content_load.json，需告知玩家，之后直接运行游戏安装目录 binaries 下的 victoria3.exe 并传入 -filewatcher。启动器可能重写这份列表。

## 3　给玩家的一次性提示

请玩家在 Steam 的游戏属性 → 通用 → 启动选项中追加 -filewatcher，保留其他参数。在 Paradox 启动器中把 Victoria 3 Local Economy 添加到当前播放集并启用，正常开游戏。请玩家进入单人测试副本，暂停，关闭 Esc 菜单，确认地图上方有「执政手册」，告诉你所玩国家。不要替玩家选存档或推进时间。

## 4　暂停验收

确认使用本次游戏产生的日志。非标准文档目录要修正路径。按玩家国家填写标签，例如英国 GBR、比利时 BEL、朝鲜 KOR、日本 JAP、清朝 CHI。可从构建后的 domains.json 的 country 核对。不同终端会话必须重设两个环境变量。下列命令逐条检查，任何一步失败立即停止，不要整段盲跑。

~~~powershell
$env:VIC3_LOG = Join-Path $vic 'logs\debug.log'
$env:VIC3_COUNTRY = 'GBR'  # 务必换成实际国家
node wire.mjs probe
# 确认返回 country、date 与当前存档一致且 paused 为 true，再继续
node wire.mjs inbox
node wire.mjs schedule
node api.mjs turn
~~~

上述检查会写入本地通讯文件和历史快照，不会下达执政命令。回报实际国家、日期、暂停、事件数、回合状态、规划日和 panel 设置。panel.schedule 为空代表继承客户端设置，panel.reports 为 false 代表战报关闭。缺少 panel 时检查是否加载旧版本。untracked 只说明没有追踪中的回合。遇到待接续回合仅报告。不要用 step、finish、govern、select 或写操作做连通性测试。

若只有 turn 报「当前日志没有快照」，先核对日志路径和实时 probe。仅在确认本国暂停、inbox 为空时执行一次 node wire.mjs snapshot 补采，再查 node api.mjs turn。仍无快照则报告未完成验收。不要为了生成日志而走时。

无回执时先检查游戏是否暂停且已关闭菜单、国家、日志更新时间、启动参数、播放集与目录链接。若有锁只查 node wire.mjs lock，不自行恢复。不要将历史快照当成实时成功。验收后交付实际安装目录、游戏路径、日志路径、国家标签和一条供下次使用的接手提示词。若要升级，先关闭游戏及客户端，备份旧目录和历史库，在新目录试构建。

README.md 是命令参考，其中提到的开发测试、样本日志和本机路径不属于玩家安装要求。
