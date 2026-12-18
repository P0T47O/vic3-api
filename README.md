# vic3-api · 维多利亚 3 AI 执政助手

Windows 单人游戏 · 1.15.x · 简体中文 · Node.js 24

使用能在本机执行命令的 Agent 查询经济、改革、事件和外交，按月推进，随时查看执政记录。先用存档副本测试。项目不提供 AI 账号。使用云端模型时，发送给模型的数据会离开本机。

<img src="cover.jpg" width="300" alt="vic3-api">

**把这一句话发给你游戏电脑上的 Agent 即可。**

> 帮我把这个 Mod 跑起来 https://github.com/P0T47O/vic3-api

**给 Agent**　先读 [START.md](START.md)，在 Windows 本机从仓库根目录运行 `./start-agent.ps1`。脚本自动查找 Steam 库、部署并启动游戏。无需玩家提供路径。先启动到主菜单，由玩家选档。

手动安装见 [Agent 部署说明](DEPLOY.md)。[玩家介绍与两段提示词](WORKSHOP.md) 分开说明安装验收和授权托管。维护者在源码目录运行 `./package-agent.ps1` 即可生成 `stage/vic3-agent.zip`，发布前请先将配套包放到玩家能访问的位置。

## 朝鲜实局 · 1836—1840

四年间 GDP 从 339 万增至 478 万，识字率从 9.93% 升到 20.22%。与此同时，失业人口从约 2 万升到 12.6 万，生活水平从 9.29 降到 8.46。下面是这一局的真实记录，包含 AI 的取舍和失误。

### 决策档案

「外交之旅」事件中，Agent 选择提高国家影响力，避免进一步增强两班官员的政治力量。打开执政手册，可以向下滚动查看整局 105 条决策，其中 63 条附有理由。

![决策档案中的事件选择、立法和建设理由](screenshots/decisions.png)

### 四年简报

对照八项指标，再读 Agent 写下的大事记。这里能看到佃农法案的妥协、政策回撤，以及未完成的建设目标。

![1836 年至 1840 年的朝鲜四年简报与历届大事记](screenshots/report.png)

### Agent 如何执政

这张截图展示了外部 Agent 如何解释事件选择、核对年度变化，并把总结写回游戏。图中使用 DeepSeek，玩家也可以使用其他能操作本机的 Agent。

![外部 Agent 汇报 1839 年决策并写入四年总结](screenshots/agent.png)

## 许可与署名

作者 **P0T47O**。本项目采用 [PolyForm Noncommercial 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0)，允许按协议非商业使用、修改与分享。再分发时请保留 [LICENSE](LICENSE) 中的 Required Notice 和许可链接。商业用途须另行获得授权。原版游戏、第三方模组及商标权利归各自权利人所有。

## 0.13.2 立法妥协与修正案

- 事件选项、批量事件详情与 `eventInfo` 会展开可识别的修正案。原生悬停摘要保留 `amendmentChanges`，未对齐时看 `possibleAmendmentChanges`。仅由提示文字匹配的 `tooltipAmendments` 是候选，不能把同名变体相加。脚本冷却和超时参数不直接解释为效果持续时间。
- `node wire.mjs amendmentInfo amendment_individual_redemption_payments` 离线查定义，区分法律、提案集团、机构和按税档生效的修正。含生效或撤销脚本、未解动态值时标注 partial。数值来自构建时的原版文件，不保证其他模组覆盖后的效果。
- `bill` 中 amendments 对应在审法案。`law tenant_farmers` 中 currentLawEffects 对应 current（该组当前生效的法律），不是假设表决通过后的状态。数量回执缺失或与已识别条目不符时勿当作零。只读诊断，不自动修改或剥离条款。
- 升级须同时更新客户端、效果索引和游戏端模组。退出游戏并备份后在新版源码目录执行 `node build.mjs "游戏安装目录\\game"`，单独刷新索引无法增加游戏端回执。

## 0.13.1 游戏内执政手册

单人游戏使用简体中文，进入地图后暂停，在屏幕上方点 **执政手册**。不需要手改配置文件。

- **执政设置** 可选每月、每季、半年或每年规划，设定事件集中处理或立即上报、提前天数、积压上限和合并窗口。紧急事件仍立即上报。各项选择随当前国家存档保存，下一次执政调查读取。恢复默认会清除游戏内覆盖，沿用客户端原有设置，恢复战报开启。
- **决策档案** 按新到旧滚动查看整局已归档操作、结果及理由，不受四年指标窗口限制。未提供理由时不猜测。
- **四年简报** 对照本局最近四年内首末快照的 GDP、生活水平、失业、储备、周结余、行政、识字率和合法性。记录不足四年会显示实际起止日，缺值显示为横线。

战报默认开启。旧存档明确选过关闭的仍保持关闭。由本机客户端在下一次 `brief`、`govern` 或 `schedule` 调查后同步，后续决策也会刷新。打开页面无需模型调用。游戏须启用 `-filewatcher` 且模组目录可写。仅开游戏时可改设置，但不能更新 SQLite 战报或启动 AI。切换同一国家的不同存档后，请等客户端重新调查并核对局号与日期。

每满四年，执政 Agent 在回执看到 `recapDue` 后，用已有上下文撰写大事记，执行 `node wire.mjs recap 局号 起始日YYYYMMDD "总结正文"`。每届 1 至 400 字，首次写入后不可覆盖。四年简报页向下滚动可查看历届总结，指标仍按最近四年计算。无需额外接入模型。

战报开启时，整局决策、理由和历届总结会写入模组的 `localization/simp_chinese/vle_digest_l_simp_chinese.yml`，其中可能包含决策理由。关闭后页面立即隐藏，下一次调查清空缓存，历史库保留。发布模组请用干净构建，勿打包本地游玩缓存。

## 可选决策理由与四年执政简报

开局和切档后先在暂停时执行 `node wire.mjs brief`，记下返回的局号。执政时可在写操作后附加 `--why "一句理由"`，建议只写目标、依据或取舍，最长 160 个字符。理由保存在本机 `history.sqlite`，不附加到日常命令输出。无需单独调用模型。省略理由仍会记录操作与回执。

```powershell
node wire.mjs expand 京畿 tooling_workshop 1 --why "工具紧缺，先降低矿山的投入成本"
node wire.mjs select tenpo_events.8 2 2 --why "优先减少平民伤亡，接受短期治安损失"
node wire.mjs batch "@build.json" --why "优先为失业人口提供岗位"
node wire.mjs decisions
node wire.mjs chronicle
node wire.mjs chronicle 7 18560303
```

- `batch` 共用命令行理由。单条可写成 `["tax",3,"--why","减轻家庭税负"]`，单条优先。`resolve` 也支持共用理由，或为每行增加可选第四项 `["事件ID",2,"本次stamp","选择理由"]`。原有签名校验不变。
- `strategy set` 可附加总体理由。建设计划的每个 order 可另写 `"why":"缓解木材短缺"`。`remember` 时可写 `--why`。计划或规则实际触发时，单项理由随操作入库，不会自动扩大可执行范围。
- `decisions [局号] [条数]` 离线查最近的新版记录，默认最近一局 10 条，最多 100 条。没有匹配的国家快照时，记录单独保存，用 `decisions unlinked` 查看。操作归档日期为关联的最近快照日期。切到同一国家的另一个存档时须核对局号。
- `chronicle [局号] [起始日YYYYMMDD]` 仅在调用时写入 `reviews/国家-局号-起始日-brief.md`。默认以所选局最后快照为终点回看四年，指定起始日时从当天起最多取四年。缺少数据时标注实际跨度。每年最多列 5 条重点记录，未提供理由时不补猜。旧记录的事件标题可能来自静态索引。
- `review [局号] [起始日]` 保留原有详细月表和流水，包含新记录的理由。`govern` 原有的自动详细报告不变，不额外生成四年简报。

## 0.12.1 殖民与海外征服

以下均为 `node wire.mjs` 参数。先用 `probe` 核对单机暂停和当前国家。

| 命令 | 用途 |
|---|---|
| `colonial` | 全球扫描分权国家的州，按游戏殖民按钮可用性筛选，同一州域去重。按战略区域汇总，每区最多两个例子 |
| `colonial 关键词` / `colonial all` | 按战略区域、州名或国家标签过滤，或返回所有可用目标 |
| `overseas TAG` | 查目标国的州名，以及建立殖民地、征服和入侵按钮是否可用 |
| `colonize TAG 州名` | 在目标州域建立殖民地，按州域复查新建殖民地 |
| `colonies` / `colony 州名 pause` / `colony 州名 resume` | 查询扩张中的殖民地，暂停或恢复殖民。days 来自原版进度提示 |
| `conquer TAG 州名` | 正式发起征服指定州的外交博弈。后续用 `play TAG` 核对要求与进度 |
| `landing TAG 州名` | 打开原版入侵计划面板，读取可选军团、舰队后关闭 |
| `invade TAG 州名 陆军ID 舰队ID` | 选定一个军团和一支舰队，仅在原版允许海军登陆时启动。勿同时手动操作面板 |
| `invasions` | 查询战争中的入侵行动、目标、编队数和进度 |

国家标签和州名以当前局返回为准。登陆计划启动、登陆成功、和约割让是三个独立结果。用 `invasions`、`fronts`、`battles` 跟踪战况，战后查 `states` 核实归属。未收到写入回执时先查现状，避免重复下单。

## 0.12.0 和谈与战后复员

下表均为 `node wire.mjs` 后的参数。在单机暂停状态下使用。先查 `theater` 和 `warScore SPA`，确定目标战争。若同一国家对应多场战争，改用另一方的唯一标签。若已打开另一场战争的面板，先关闭它。

`warScore` 的 negotiator 标记谈判国。已有提案时，mustRatify 和 accepting 分别表示是否须批准、当前是否愿意接受。即使领战国同意，多国战争仍可能继续，需核对所有须批准的国家。

| 命令 | 操作 |
|---|---|
| `peace SPA` | 打开或读取战争面板。active 表示已有正式提案。A 和 D 分别为进攻方与防守方的要求，selected 表示列入当前和约 |
| `peace SPA A1=on <stamp>` | 把进攻方第 1 项加入草案。用 off 移除。每方前 32 项可编辑 |
| `peace SPA white <stamp>` | 清空草案双方要求。用 noDemands 核实是否已清空，再决定是否发送。white 保留原版白和标志，空草案尚未提交时可为 false |
| `peace SPA send <stamp>` | 提交当前草案。wouldAccept 是游戏对接受意愿的预判，仍需推进后复查 |
| `peace SPA accept <stamp>` 或 `peace SPA reject <stamp>` | 对现有提案表示接受或拒绝。accepting 是本国当前态度 |
| `peace SPA surrender <stamp>` | 向当前战争对手投降，可能立即执行对方要求。只在明确决定投降时使用 |
| `standDown` | 列出仍在进行的战争和博弈数量，以及尚在动员或执行海军任务的编队 |
| `standDown 140 <stamp>` | 按编号复员一个军团或撤销一支舰队的当前任务。仍有战争或外交博弈时拒绝执行 |

请把 `<stamp>` 换成对应查询返回的校验码。条款、提案或编队状态变化后需重新核对。命令异常时先复查，不自动重发。stillAtWar 为 false 只表示该战争已从本国战争列表消失，履约结果须另查州、条约等数据。复员不会重设兵种和配给，若战时改过请根据原先的 `readiness` 记录恢复。和平时期的海军任务也可能出现在列表里，请按需保留。

## 0.11.6 发起外交博弈

如果后台运行时热加载回执慢，可在当前 PowerShell 会话设置 `$env:VIC3_WIRE_TIMEOUT_MS='22000'`。它调整单次命令和复位的等待上限（毫秒），不会自动重发，也不会改变回合推进时限。

以下均是 `node wire.mjs` 的参数。仅在暂停的单机局使用。示例假定玩家为法国，目标为西班牙。正式发起博弈、增加要求、升级要求、发出拉拢提议都会改变游戏，收到异常时先用 `play SPA` 复核，避免重复提交。

| 命令 | 用途 |
|---|---|
| `casus SPA` | 对预设的国家级理由逐项检查原生命令可用性。不含选州、选择第三国或条约输入类理由 |
| `playStart SPA humiliation` | 用上一步列出的键发起羞辱博弈。进入博弈后仍可能退让 |
| `play SPA` | 读取我方发起的唯一匹配博弈、升级进度、双方支持者和主要、次要要求 |
| `goals SPA` → `goals SPA 1` | 打开追加要求面板，再按本次列出的类别序号读取具体候选、可用性、恶名。序号随局变化 |
| `addGoal SPA "完整候选名"` | 在当前面板按唯一名称追加，回读核对归属 |
| `primary SPA "完整次要要求名"` | 将本方次要要求提升为主要要求，消耗博弈资源 |
| `sways SPA GBR` → `sways SPA GBR 1` | 查看是否能拉拢英国，若可以则打开面板，再按类别读取提案和接受意愿 |
| `sways SPA GBR find=召唤盟友` | 只返回打开面板后名称包含关键词的项目及未过滤总数。也支持 `goals SPA find=里夫`，若面板尚无候选，先选择类别 |
| `sway SPA GBR "完整提案名"` | 发出具体提案。先确认承诺内容。attempted 仅表示已尝试，推进后查 `play SPA` 的 initiator.backers，开战后查 `warScore SPA` |

菜单写入限前 32 项。选类别与提交之间需保留同一面板，名称重复时停止。条约结盟另走 `draft`，同盟生效与实际参战要分别核实。

### 编队准备

从 `theater` 获取编队编号。以下示例里的 140 只适用于对应测试局。

- `readiness 140` 查看陆军征召、补给优先级、兵种与动员选项。`raise 140` 在原生命令允许时征召。raised 表示已启动，实际征召数量看 groups 中的 conscripts。
- `priority 140 medium` 设置补给优先级，可选 low、medium、high。`provision 140 "完整选项名" on` 切换包括医疗在内的动员选项，关闭用 off。
- `unitType 140 "完整兵种名"` 设定默认兵种。已有部队升级另用 `upgradeUnit`，请用 `formations` 复查。
- `leaders 140` 列出当前将领和可供指派的闲置将领。`unassign 140 "现任全名"` 解除指派，`assign 140 "候选全名"` 指派。换将时先核对候选，分步执行，第二步失败可能留下空缺。

## 0.11.5 战争与编队

在暂停的单人副本中使用。以下示例来自朝鲜对清测试，实际以当前存档的编队 ID、前线和将领命令为准。没有对外开放控制台执行入口。

| 命令（前加 node wire.mjs） | 原生信息或操作 |
|---|---|
| theater | 战争双方、支持度、战斗数、编队 ID、组织度、行军天数、将领、当前与待执行命令 |
| warScore CHI | 各参战国战争支持度、领袖、累计阵亡和负伤。原版 warscore 栏按交战双方显示战争支持度 |
| fronts CHI | 打开战争面板，查看前线名称、双方营数与推进值。切换面板可能清除原有军团选择 |
| battles CHI | 进行中和已结算战斗，按每场实际攻防方读取伤亡和本方胜负。每类读取上限 256，已结算列表返回所读末尾 10 条 |
| mobilize 朝鲜第1.陆军 | 沿用 formations 中的唯一名称动员 |
| deploy 99 两西前线 CHI | 先在战争面板固定前线，打开指定军团并确认唯一选中，再执行派遣。confirmed 表示目标前线已回读，仍需看 moving 和 travelDays 判断是否抵达 |
| orders 99 / order 99 防御前线 | 查看或修改该军团主将的原生命令。可用时可切回推进前线 |
| seas 黄海 / missions 7 | 按名称或键筛选原版海区，查看指定舰队可选任务和现有海区 |
| patrol 7 黄海 | 为空闲舰队分配投射力量，可追加 missions 返回的其他任务名。默认名适用简中。原版需要确认时须检查游戏弹窗，不能盲目重发 |
| recall 7 投射力量 | 仅在当前任务名称匹配且可撤销时解除 |


## 0.11.4 内战国家与接续

- countries / subjects 额外返回本局对象 objectId。内战双方可以共用国家代码，目录用 ambiguousTag 标记，seek 在 ambiguousTags 列出冲突代码并排除对应候选。不要用冲突代码直接起草条约。旧版无 ID 的重复行仍拒收。
- govern 在本月已有进度、暂缓事件后接续预检失败时，如果现场确认仍暂停且存在计时与事件，则返回事件清单和 pendingTurn。先处理事件，按回执接续，不要重复开始本月。

## 自动回合默认五速

单人局的 API 月度回合启动和暂停后接续时自动切到五速，覆盖 step、finish、auto 和 govern。运行中可手动降速，下次接续恢复五速。无回合计时的普通游戏不改速。暂停时 probe 显示 speed 0。运行中达到五速后 debug.log 记录 VLE_SPEED，不额外调用 API。

## 0.11.3 外交查询与回归验收

- 暂停的单人副本中，设置 VIC3_COUNTRY 后运行 `node verify-diplomacy.mjs`。只读国家目录、附庸、七种初筛及分页，最后核实日期、暂停状态和收件箱。失败项集中返回，进程退出码非零。
- `node verify-diplomacy.mjs --preview GBR` 额外预览最多三个支持独立候选，再预览英国军事通行权。请先关闭已有草案。会切换面板、添加和移除可用条款，绝不发送或推进时间。canAdd 为 false 表示初筛误报，记录原因。草案操作失败时停止后续预览，先查 draft status。可省略 GBR 跳过军事通行权。
- `draft close GBR` 仅关闭无附加条件的空白草案。移除条款后须确认空白再关闭。受阻原因合并条款和草案两种原生提示。
- 遇到事件停表后日志丢失起始快照，先查 inbox、处理事件，再按回执使用 finish。不要重新启动同一回合。

## 0.11.2 按条款找国家（0.11.3 修正）

暂停时执行 `node wire.mjs seek 支持独立 5`。也可用英文键，如 `node wire.mjs seek defensive_pact`。默认前 5 个，每次 1–20 个，若回执有 nextOffset，保持暂停，用 `node wire.mjs seek 支持独立 5 5` 跳过前 5 个。每次重新查一次，不随月度自动扫描。

- 按下节英文键顺序支持同盟、防御条约、支持独立、保障独立、外国投资权、军事通行权、过境权。前两项双向，后五项要求对方提供。
- 遍历有首都的其他国家，排除已有同方向条款，按条款核对重叠利益、附属国限制、关税同盟或投资地区等条件，再查 CanSignTreatyWith、IsVisible、IsAvailable。支持独立还要求我方为附属国且与候选方无直接宗属关系。checked 是扫描数，unaddressable 是通过初筛但无法按代码起草的数量，total 是可列出的数量。
- 按关系降序，同分优先陆军营数多的国家（投资权用 GDP），再按排名和代码排序。态度供参考。查询不打开面板、不发送条约。acceptance 为 null，只有在草案中才能核实 CanIncludeArticleType 和实际接受分。

## 0.11.1 条约草案与地区利益（待实局验收）

`node wire.mjs treaties` 列出已生效条约、签约方、约束期剩余天数、是否待起算和条款方向。约束期结束不等于条约失效。同名同双方条约无法区分时停止归组。`interests` 增加 tiers 地区与利益等级对照。实际资格仍以游戏按钮为准。

进入暂停的单人测试副本，确认没有需要保留的草案或未处理弹窗。打开草案会切换游戏界面。以下以向英国寻求支持独立为例，逐步执行，先看上一步回执。

```powershell
node wire.mjs draft open GBR
node wire.mjs draft status GBR
node wire.mjs draft add GBR support_independence
```

- 先看 available 中的 canAdd 和 blocked 中的 reason。未列出的类型可能不可见或数据未取全。取得不到原因时显示 null。
- 仅支持空白草案添加一项。双边条款可选 alliance、defensive_pact。定向条款可选 support_independence、guarantee_independence、foreign_investment_rights、military_access、transit_rights，均按要求对方提供的方向起草。核实 selected.from 是支持方、selected.to 是受益方。
- `draft term GBR 10` 调整约束年数，可选 5、10、15、25、50、99。对照 bindingDays、ourCost、acceptance、response、positive、negative 和 limits。acceptance 为游戏分数，不是概率。任何变化都要使用最新 stamp。
- `draft remove GBR <stamp>` 只从当前草案移除所选条款。空白时可执行 `draft close GBR`。禁止对旧签名自动重试。
- 只有明确决定发送时才用 `draft send GBR <stamp>`。该操作会尝试向外国正式提出条约。拒绝附带义务、海军威胁、多条款、方向不符或发送按钮不可用的草案。attempted 仅表示触发了发送前的回执，不能确认已送达或已签署。须核对游戏通知及 treaties。不要重复发送。govern 和 batch 均不提交条约。

## 0.11.0 外交情报与行动评估（待实局验收）

先用 `countries` 找目标，再用 `country GBR` 看英国对我方的态度，`actions GBR` 看行动列表。只对感兴趣的行动调用 `action GBR 行动键`。这些查询不会提交外交行动。所有命令在暂停时运行，使用当前国家的 VIC3_COUNTRY。

| node wire.mjs 后的参数 | 说明 |
|---|---|
| influence | 影响力产出、占用和净额。占用按产出减净额推算。月度调查复用该读数，govern 对赤字预警。 |
| countries [数量] [偏移量] | 按排名列国家，含国家代码、威望、GDP、人口、营数和舰船数。默认 12，最多 50。每次都重新枚举世界，按需查询。 |
| subjects [数量] [偏移量] | 本国直属附庸，同时返回类型、独立倾向、每周变化。 |
| interests | 本国已登记的战略利益地区，区分生效与未生效。未开放宣布和撤销。 |
| country GBR | 指定国家概况，attitudeToUs 是对方对我方的态度。目标须在本地国家目录中且有可定位的首都。 |
| actions GBR | 17 种常用双边行动中可执行或已经生效的项目，另列 blocked 和未取得回执的 missing。 |
| action CHI increase_relations | 查询单项原生命令说明、效果和适用时的接受理由。命令不可用且没有返回原因时不猜测。 |
| damage 国家代码 / stop_damaging 国家代码 | 显式开始或停止破坏关系。执行前后核实目标与状态，不加入自动执政策略。 |

行动列表见 [foreign.mjs](foreign.mjs) 中的 actionNames。active 表示当前已生效，valid 是原生命令能否执行，已生效时该命令可能表示撤销。maintenance 是游戏返回的维持费。acceptanceNoObligation 使用不承诺或调用义务时的原生 yes、maybe、no 判断，unknown 表示未取得判断。条约谈判、结盟和支持独立等不在这 17 个普通行动内。查询不会动用义务或发送邀请。

## 0.10.3 可邀请的鼓动者

- 暂停时使用 `node wire.mjs agitators` 获取剩余空位及当前可邀请的姓名和意识形态。`brief` 和 `politics` 同样附带清单。用游戏流亡者池与邀请按钮的原生条件筛选，不读取特质。
- `govern`、`auto` 正常月结以及独立 `step` 结束时检查变化。首次以当前可邀请者为新增，此后按局、姓名和意识形态去重。失去资格再恢复会重报。多月合并返回仍可邀请的 `newAgitators`，`since` 为首次观察日期，不额外停表。无新增省略字段。回执不完整时保留上次记录。
- 确定要邀请时使用 `node wire.mjs invite "完整姓名" "意识形态"`，需与实时清单完全匹配。执行前复核唯一性和原生条件，执行后检查空位减少且目标不再可选。回执异常先查政治面板，勿重发。`govern apply` 不会自动邀请。
- 需要游戏端同步升级至 0.10.3。关闭游戏后按现有安装方式重新构建，已使用事件追踪的版本执行 `node build.mjs --event-trace`，再重启游戏。

## 0.10.2 季度规划和事件集中处理

`node wire.mjs govern` 默认每三个月安排一次规划，按月核查风险。只有确认游戏允许恢复、倒计时充足且通过风险检查的可见弹窗才会暂缓。强制暂停、紧急预警、期限不明或恢复失败仍需立即处理。游戏内部仍按月停表采样。参见 [配置、批量选择与实局验收](GOVERN.md#季度规划与弹窗)。

生成测试版用 `node build.mjs --stage --event-trace`。现有追踪版安装需先退出游戏，再执行 `node build.mjs --event-trace` 并重启加载独立副本。旧版窗口缺少倒计时，客户端会直接上报。

## 0.10.1 日本读档与外交提案回归

新增财政提醒。国库占用比例 `reservePct` 取自游戏的 `GetGoldReserveRatio`。达到 90% 提醒，达到 100% 升级。旧快照缺失该值时不猜测。财政闲置要求本月和上月的观测均为正结余，储备增加且能覆盖 26 周总支出，本周盈余至少为周支出的 5%。两类预警在 `govern` 中独立停表，同级半年内只提醒一次，达到上限可立即升级。不会自动花钱或改变税率。

本版从进图后的 HUD 初始化 OGAS 检测，日志中 `VLE-PM-SESSION` 表示开始检测，`VLE-OGAS` 表示执行了配置。应在已存在的日本副本上重新加载，交叉核对 `probe`、管理日志、分组和跨月实际变化。旧版只有新战役首次进入时才会启动检测。

提案控件单独置于原生 `topfrontend.gui`，缺少计数时 `proposalCount` 为 null，其他外交数据仍可读。需检查其他覆盖同名 GUI 的模组兼容性。PowerShell 可用 `node wire.mjs batch "@batch.json"` 读取 UTF-8 JSON 动作数组，也可用 `batch -` 从标准输入读取。

## 0.10.0 自动分配生产方式管理

启动单人游戏或读档后，运行 `node wire.mjs probe` 或 `node wire.mjs ogas status`。以本次游戏回执中的 `pmManager` 和 `pmAdvice` 为准。`brief` 和 `govern` 同步提示。刚载入时 HUD 尚未就绪，先以进图后的实时回执为准。

- **OGAS** 由创意工坊 3092955121 每月调节生产方式，启用劳动力平衡。AI 跳过日常调节，仍可应对严重短缺。已有部分分组配置时保留原选择。全部关闭时启用本机版本的 71 个分组，使用舒缓档 1.50。
- **AI** 无 OGAS、未匹配管理日志、旧版回执或管理器未运行时，由 AI 按需使用 `methods`、`pm` 和 `switch`。

游戏端只在启动后的前 7 个游戏日内尝试接管。首次使用且没有检测到既有 OGAS 设置时，可调用其原生初始化决议创建管理日志。已有配置时不会调用重置决议。不主动开启自动建设。关闭 OGAS 后读档会清除上次的接管标志，无需重新构建。

## 0.9.10 回执核验

本版以 `node build.mjs --stage` 生成独立标准版。安装时在游戏关闭且通道空闲后运行 `node build.mjs`，重启游戏使日志定位与精度修复生效。

- 原生事件说明旁保留 `riskEffects` 与 `hiddenEffects`，候选效果带 `possible` 前缀。单选仍检查风险，有高危或未核实提示时须明确指定序号。长列表按 `page.next` 续读。
- `journalClick` 核对条目身份、位置和按钮，日志进度保留五位小数再换算。外交提案未清空时 `govern` 持续停表。同一国家多份提案时拒绝自动回复。
- `research` 默认验证原科研队列，已切换但恢复失败会返回 `partial`、`expectedQueue` 和 `missingQueue`。缺失列表为 null 表示状态未知，先查 `researchQueue`。显式 `--clear-queue` 可跳过保留。
- `select --continue` 接续后读取实时计时和弹窗。复查失败时返回 `pendingTurn: null`，请先查询 `probe`。

## 0.9.9 原生渲染精简输出、通用日志按钮、外交提案与低消耗巡检

在 0.9.8 基础上进一步减少模型 Token 消耗并补齐实时交互闭环：

| 命令或能力 | 作用 |
|---|---|
| `node wire.mjs options [事件ID]` / `select ... --continue` | 清洗 `\x16...!` 图标控制符，并尝试导出游戏原生 `EventWindow.GetTitle` / `GetDescription`。成功取得原生 `tooltip` 时，默认摘要省略重复的 `effects` AST 与 `hints`（只保留 `hiddenEffects` 隐藏后果与高危警告，可用 `options <事件ID> <序号> 0` 或 `eventInfo` 按需分页看脚本明细），并取消已被游戏算完的常规条件 `uncertain` 警示；仅 1 个可用选项的强制事件标为 `forcedSingle: true`，可明确执行 `select <ID> 1`。动态文本会按现场唯一序号和数量核验，危险默认项仍被拦截。`select` 支持追加 `--continue`，若选完无新弹窗且原回合仍在运行则顺手接续完成当月。 |
| `node wire.mjs journal [条目]` / `journalClick <条目> <按钮>` | 取消已确认无效的 `journal_entry_age` 假推算，改为在暂停查询时通过 `AccessPlayer.AccessActiveJournalEntries` 直接读取任意日志的实时标题、`GetTimeoutTooltip`、状态/目标进度（如天保危机目标描述）和可用脚本按钮，并可用 `journalClick` 按按钮名称或序号安全点击（含确认回读）。 |
| `node wire.mjs proposals` / `proposal <序号> <accept\|decline>` | 读取 `TopFrontend.AccessProposals` 中待回应的外交要求/协议/条约提案（含 `Proposal.GetDiplomaticDemand` 的说明与接受/拒绝效果），支持直接接受或拒绝并确认移除；`diplomacy`/`alerts`/`govern` 同步对 `proposalCount > 0` 停表预警。 |
| `node wire.mjs govern` / `brief` | `census` 轻量附带权威力净额与科研队列数量，在本地零 Token 完成全维度巡检，返回紧凑字段（`admin`、`authority`、`bill`、`research` 排队余量、`journal`）及 `nudges`（仅在权威/行政闲置、无在审法案、科研队列空、待回应提案、无大学、高失业或低基建时提醒）。遇单个待决弹窗停表时直接附带精简 `eventDetail`，遇闪现事件即时返回 `transientEvent`。 |
| `node wire.mjs research` / `expand` / `top` / `law` / `decrees` / `batch` / `lock recover` | `research <科技>` 默认先读取并保留原科研队列中的其他排队项（加 `--clear-queue` 可不保留）；`expand` 部分成功后在错误回执及 `batch` 中附带 `added`/`requested`/`partial: true` 结构化信息；`top`/`bottom`/`drop` 仅返回 `{changed, item, queueCount}` 轻量回执；`law`/`decrees` CLI 默认精简大表（加 `--full` 看全量）；`batch` 扩展支持 `decree`、`institution`、`subsidize`、`journalClick`、`proposal`、`recruit`、`upgradeUnit`、`downsize`；`lock recover <nonce> --reset-channels` 支持在确认旧进程已死后一键复位残留非 `idle` 通道再清锁。 |
| `node wire.mjs formations` / `recruit ... conscript` / `upgradeUnit` | `formations` 额外返回陆军 `maxConscripts` 及各分组当前兵种（`unitType`）、可升级标志（`canUpgrade`）、已编征召兵数（`expectedConscripts`）和可征召标志（`canRecruitConscript`）；`recruit <军团> <分组> <州> conscript` 可按州增编征召兵并核对 `expectedConscripts`；`upgradeUnit <军团> <分组>` 可一键升级该分组兵种。 |

## 0.9.8 全量事件效果、原生说明、外交附庸、单建筑补贴与请愿控制

针对朝鲜与日本实局反馈的问题，0.9.8 扩展了事件、外交、税法估算、补贴、请愿与防误触保护。为避免影响当前运行中的 0.9.7 游戏实例，新版模组与索引先独立生成在 `stage/standard`（标准版）和 `stage`（附带 `--event-trace` 现场追踪副本）。关闭游戏后再执行 `node build.mjs`（或 `node build.mjs --event-trace`，或将对应 `stage` 目录覆盖到根目录）并重启游戏即可启用 0.9.8。

| 命令或能力 | 作用 |
|---|---|
| `node wire.mjs eventInfo <事件ID> [分区] [偏移]` | 离线查询全量事件效果（`effects.json` / `effects.ndjson`）。保留作用州、阶层、百分比、`add_modifier` 词条与时长、`random_list`/`random` 固定权重概率及 `hidden`/`previewOnly`/条件分支标记；超长条目通过 `page.next` 分页读取（`onOpen`、`afterChoice` 或从 `1` 开始的选项序号）。 |
| `node wire.mjs options <事件ID> [分区] [偏移]` | 实局查询在保留上述静态明细与分页的同时，通过游戏原生 `EventOption.GetText` / `EventOption.GetDesc` 导出 `liveLabel`、`tooltip` 与 `effectSource: 'gameTooltip'`；文本传输异常时安全回退 `'scriptOnly'`，不影响选项列表。`select <事件ID> default` 禁止自动选中含死亡警告、`afterChoice.manual`、请愿事件或未核实效果的选项。 |
| `node wire.mjs diplomacy` | 0.9.8 模组可读取恶名、声誉、条约/外交博弈/战争明细；若为附庸国，同时返回宗主国、附属类型、独立倾向与周/月变化、关系值、宗主是否在破坏关系（`damagingUs`）以及降低自治/吞并/独立相关博弈可用性。`brief`/`govern`/`alerts` 自动纳入外交告警。 |
| `node wire.mjs relations <国家>` | 0.9.8 模组额外返回 `damagingUs`、`damagingThem`、`improvingUs`、`dailyRelationsProgress` 与 `supportsOurIndependence`；旧版 0.9.7 模组仍兼容返回基础 4 项。 |
| `node wire.mjs subsidize <州> <建筑> [status\|on\|off]` | 查询或切换单个已建建筑的补贴开关，提交后读回确认。 |
| `node wire.mjs lawInfo <法律>` / `law` / `bill` | 离线及在线附带法律静态修正词条与税率档位；涉及 `lawgroup_taxation`（如 `consumption_based_taxation`）且游戏返回 `law_tax` 时，额外给出被取消税基（`removedBases`）、风险金额（`directRevenueAtRisk`）及静态周结余估算（`staticWeeklyNetEstimate`）。无候选回执的地区/隐藏法律返回 `canEnact: null` 与静态词条，禁止据此盲目立法。 |
| `node wire.mjs petition [status\|withdraw <目标法律全名>]` | 查询 `je_government_petition` 的请愿集团、目标法律（`targetLaw`）、基于 `journal_entry_age` 换算的 `daysLeft` 及撤销按钮状态；核对目标法律全名后可执行撤销。请愿拒签两分支各自保留首次与 20 年内重拒惩罚；若以 `node build.mjs --event-trace` 构建，还会通过 `VLE6` 绑定 `government_petition_events.1` 与 `tenpo_events.8` 实局作用域。 |
| `node wire.mjs lock` / `lock recover <nonce>` | 查看当前锁状态；仅在原持有进程已退出且游戏通道确认空闲时清理孤锁。 |
| `node wire.mjs strategy set "@plan.json"` | 支持 `@文件`（兼容 UTF-8 BOM）或 `-`（标准输入）传入战略 JSON，避免 PowerShell 剥离双引号。 |


## 0.9.7 机构行政成本

重新加载 0.9.7 后，`node wire.mjs institutions` 增加全国投入总等级 `totalLevels`、每级基础行政成本 `baseCostPerLevel`、当前机构总成本 `totalCost` 和额外投入一个基础等级后的预计行政净额 `netAfterBaseLevelEstimate`。成本用正数表示。调整期间总投入可出现小数。估算未考虑特定机构的单独修正，能否调整以游戏返回的 `allowed` 为准。0.9.6 旧回执不补造成本。


| 日期 | 行政净额 | 每级基础成本 | 增加一级后预计净额 | 游戏回执 |
|---|---:|---:|---:|---|
| 1856 年 3 月 3 日 | 195.24457 | 196 | −0.75543 | `allowed: []`，升至 2 级被拦截 |
| 1852 年 3 月 3 日 | 358.17648 | 193 | +165.17648 | `allowed: [2]`，设定目标后重复提交未重发，停止后恢复原值 |

1856 年的基础成本实测为 196，修正了此前“每级超过 200”的推测。预计余额为负与游戏禁用升级的结果一致，未直接读取原生悬停提示。1852 年验证到设定目标和停止调整，未推进至升级完成。

## 0.9.6 州法令、机构与回合恢复


| 命令 | 作用 |
|---|---|
| `decrees 京畿` | 返回全国权威力净额 authorityNet、该州已生效法令 active 和候选法令 available。以 canIssue 和 canRemove 判断可操作性。 |
| `decree 京畿 promote_social_mobility on` | 颁布促进社会流动。使用 off 撤销。支持中文名称、完整或省略 decree_ 的键名。 |
| `institutions` | 返回行政力净额 bureaucracyNet、各机构当前等级 level、上限 maxLevel、目标 target、可选等级 allowed 以及能否停止调整 canStop。 |
| `institution schools 2` | 将教育机构目标设为 2。等级会随游戏时间逐步调整，当前等级可能尚未改变。支持中文名称和带或不带 institution_ 的键名。 |
| `institution schools stop` | 停止当前调整。只在 canStop 为真时提交。 |

写入前核对唯一目标、游戏许可和列表完整性，达到目标时返回 changed 为 false。写入后重新查询，结果存疑时不重试。法令与机构不在 govern 的自动操作范围内。余额是当前值，不预测将来成本。

新 debug.log 为空时也会读取连续归档，避免遗漏暂停前的回合结束报告。review 保留每月最后一次调查，周年变化独立按起点同月同日计算。缺少周年当天的调查会注明缺失，不补造数据。

## 低消耗执政模式

低消耗模式兼容 0.9.5 至 0.9.7。暂停时执行 `node wire.mjs brief`，随后用 `node wire.mjs govern 3` 按月检查，最多推进三个月。事件与紧急风险提前返回。默认只走时间，不代选事件或下单。原来的 `auto` 仍可用。详见[接口和实测交接](GOVERN.md)。

## 0.9.5 回合恢复和日志条目

| 查询或操作 | 行为 |
|---|---|
| `node wire.mjs journal` | 在暂停状态导出当前国家快照，返回 active 标题与 entries 详情。限时条目有读数时提供 daysLeft。 |
| `node api.mjs journal` | 读取日志。若全部轮转文件中都没有快照，允许回退到最近同国历史，标注 cached、source、run 和快照日期。缓存不能证明当前回合已结束。 |
| `node wire.mjs economy`、`report`、`node api.mjs summary` | 新版快照提供 literacyPct（已整合地区识字率，单位为百分比）。旧快照不补零。 |
| `alerts`、`auto` | 保存新增日志条目预警，反复查看 economy、journal 或 alerts 不清除预警。auto 首次报告后才确认送达，条目已消失时撤销提醒。 |

政变条目 je_ip4_coup 提供发起人、领袖状态、进度与剩余天数。进度条满值 120，总时限 730 游戏日。success 和 failure 为原版规则说明，实际变法取决于当局条件。缺失的发起人和进度分别标为 unknown 和 null。其余日志条目暂不通用解析复杂的完成条件。新版游戏绑定待实局核验。

跨进程接续会在暂停后读取实时 inbox。status 为 event 时先处理弹窗，interrupted 时按 next 核对。仅当同国同日存在完整 end 快照、无待处理弹窗且计时器清除时，finish 才返回 ended。读日志会检查 debug.log 和最多五份连续归档。缺少可验证的回执时停止，不重复提交操作。原版事件的本地化日志仍可能刷屏。

## 0.9.4 月度回合

按游戏历计算到下月同日的天数，由原生计时器安排隐藏事件。二月固定 28 天，1836 至 1936 年遇到下月没有相应日期时取下月末日。后续回合从实际起点重新计时。普通事件仍可提前暂停。旧存档已经安排的计时器会先走完原回合。选择事件后先清理 inbox，再按 next 接续。接续不重新计时。step 默认等待 90 秒，auto 每轮等待 120 秒，超时后再只读等待 8 秒。冷读档的 finish 等待 90 秒。

## 0.9.1 定向修订

政府页改用 interest_groups 标签。formations 按分组分别返回位置、数量和可增编状态，缺失的计数为 null。queue 与 privateQueue 新增 progressSource 区分单项进度 item 和建筑级备用读数 building。逐项读取保留五位小数，只有正在施工且在该队列中唯一的项目可以使用建筑级备用进度。研究队列总数包含在研科技。已完成科技的剩余时间归零。农业预警可识别 相邻两个月度回合或旧版 28 天内先减地、后增失业的情况。冷读档缺起点时按 select 的 next 提示使用 finish。

## 0.9 本地预览版


国家默认 BEL。朝鲜实局请在 PowerShell 当前会话设置 `$env:VIC3_COUNTRY='KOR'`，先用 `node wire.mjs probe` 核对。运行 `node wire.mjs auto 4 core` 可减少非关键消费品与短暂缺料导致的停表。

## 0.8 经营分析与自动推进

已在本机 1.15.3 简体中文、比利时单人局实测。需要 Node.js 24。游戏端使用模组文件热加载，命令行脚本无需桌面自动化工具、网络端口或进程注入。已在游戏运行并载入存档时验证，最小化和系统锁屏时的响应没有验证。

### 日常使用

在本目录运行 `node wire.mjs report` 即可离线查看上次完整简报。新装后还没有本地记录时，先打开游戏并在暂停时运行 `node wire.mjs economy`。下面的命令均省略 `node wire.mjs` 前缀。

| 命令 | 返回或执行的内容 |
| --- | --- |
| `report` | 从 SQLite 读取最近的完整简报。date 是完整采集日期，latestDate 是最近一条记录的日期 |
| `history 8` | 离线查看最近 8 条记录，支持 1 到 60 条。第二个参数可指定历史序列号，例如 `history 8 1` |
| `economy` | 采集全量经营数据，返回 GDP、生活水平、储备、投资池、周收支、建设开支和五个主要供需缺口 |
| `industry` | 按建筑类型汇总就业、岗位、正负收支排名。用 `industry flanders` 或 `industry steel_mill` 查看明细 |
| `flows wallonia steel_mill` | 实际投入和产出，以及按现有等级折算的每级数量 |
| `opportunities 3` | 返回 1 到 8 个扩建候选。附州就业、基建和实际投入产出。每个候选单独读取一次原料数据 |
| `politics` | 政府合法性、集团影响力百分比、支持度及法案通过后的预计支持度变化，以及下一次检查日期和结果概率 |
| `alerts` | 查看现有预警，并与同一历史序列上一日期的记录比较 |
| `inbox` | 列出当前打开的多个事件。未识别的窗口会要求手动核实 |
| `auto 4` | 最多走 4 个月度回合，中途收到事件或重要预警时停止。默认 3 个，允许 1 到 24 个。只在本次调用期间推进 |
| `batch '[["expand","flanders","logging_camp",1],["top",3]]'` | PowerShell 批量提交示例。示例假定当前只有两项政府建设，使用前先核对队列 |

遇到事件时先查 `inbox`，按 ID 用 `options` 和 `select` 处理，再确认没有其他弹窗。若返回 continueTurn 为 true，用 `step continue 35` 走完原回合。原定日期已到时可以开新回合。超时或中断时先查 `probe` 和 `turn`（后者使用 `node api.mjs turn`），避免重复操作。

批次支持 1 到 12 个政策和建设动作。执行前校验命令名称和结构，执行时逐条检查游戏条件并读回。失败后保留已经生效的动作，返回失败位置，不回滚也不重发。不要把尚未核实的队列序号放进批次。

```js
import {createWire} from './wire.mjs'
const bel = createWire()
const brief = await bel.run('report')
const candidates = await bel.run('opportunities', 2)
const result = await bel.run('auto', 4)
```

### 数据口径和停表条件

- `history.sqlite` 存在本目录。常规 step 保存起止快照，完整查询和 auto 还保存州、建筑、利益集团及财政数据。每个日期保留最新一条，完整数据优先。日期回退或国家改变时自动分开记录。同国同日期切换存档无法可靠区分。
- 建筑列表按州和类型去重，跳过未建成项目。capacity 是可用岗位数，balance 是游戏中的建筑收支。公共建筑负值包含公共开支。游戏提供的 revenueImpact 表示扩建收入影响估计，实际利润会受价格、投入、工资和就业变化影响。原料和岗位按当前等级平均折算。
- 候选排除已排队、原料短缺、不可扩建、基建无余量、当前收支或收入估计非正、岗位填充不到 85% 的项目。求职人数能覆盖每级岗位的项目在前，再按收入估计降序。求职者包含在职人员，未校验个人资质。商品 deficit 为买单减卖单，负值表示供给有余。reserveWeeks 按当前周赤字静态折算。
- 集团支持度变化按游戏提供的法案影响计算。正负影响力合计反映各自覆盖的政治力量。实际立法概率看 checkpoint，0 到 1 表示 0% 到 100%。
- 自动推进只在暂停的比利时单人局启动。政府建设或研究空闲、合法性低于 25、赤字下储备不足 26 周、基建为负直接停。每回合检查新增原料短缺、强势集团不满、合法性低于 50、研究或法案变化、法律变化、新日志条目、GDP 跌幅超过 5% 以及生活水平下降至少 0.25。
- 商品溢价达到 50%、买单至少 10 且供给不足时记入提醒。缺口乘现价低于周支出 5% 的小额项目只列在 alerts。其余项目首次出现或单回合溢价再升 10 个百分点会停止推进。已有的普通提醒不会每回合重复打断。这些阈值是本地策略选择。


### 0.7 新增操作

游戏内暂停并关闭 Esc 菜单后，在本目录运行 `node wire.mjs overview`。以下示例省略 `node wire.mjs` 前缀。Node.js 接口同样可用，例如 `await createWire().run('pm','flanders','logging_camp',2)`。

| 查询或操作 | 说明 |
| --- | --- |
| `methods flanders logging_camp` | 读取佛兰德伐木营地各组当前生产方式 |
| `pm flanders logging_camp 2` | 读取第 2 组游戏菜单中的选项、可用状态和当前选择 |
| `switch flanders logging_camp 2 pm_hardwood` | 按 ID、中文名或实时菜单序号切换。提交后核对各组生产方式 |
| `trade tea` | 查询茶叶进出口量、消费税和双向贸易政策。当前档位与可切换档位分别读取 |
| `consumption liquor on`、`consumption liquor off` | 开启或撤销烈酒消费税。目标状态已满足时跳过 |
| `tariff liquor import low` | 设置进口关税。方向为 import 或 export，档位为 none、low、high、max |
| `subsidy liquor export low`、`subsidy liquor export none` | 设置或取消出口补贴。方向、档位同上。关税与补贴共用同一方向的政策槽 |
| `relations FRA` | 读取对法关系值、是否正在改善和是否允许切换 |
| `improve FRA`、`stop_improving FRA` | 开始或停止改善关系。核对目标国家和行动状态。好感数值随游戏时间变化 |
| `list country 法兰西`、`list goods 酒`、`list method 硬木` | 搜索原版目录，使用返回的键可避免中文重名。国家必须在本局存在并拥有首都 |
| `options`、`select treaty_of_london_events.2 default` | 直接读取当前弹窗。显式指定 default 才会按游戏的默认标记选择，要求唯一且可用。仍支持按唯一文本匹配的序号选择 |

生产方式接口会调用游戏菜单并关闭已有右键菜单。操作期间请避免同时打开其他菜单。每个目标组和每组候选项最多支持 12 个，未解锁、名称不唯一或菜单不匹配的操作会中止。只确认游戏中已执行的变更，价格、就业等效果需要走时后复查。外交范围限关系查询与改善，贸易范围限本国市场的商品政策。

原版事件窗口有时大量写入本地化错误，导致旧日志被轮转。使用 `options` 获取当前事件，有明确 ID 时可直接用 `options 事件ID`。选择后如原回合尚未结束，可用 `step continue 35`。没有留存原始快照时会尝试接续游戏中已存在的计时器，结果标记 `baselineMissing`，省略跨回合差值。没有计时器时不会开启新回合。


### 0.6 实时命令

以下示例都在本目录运行，命令前加 `node wire.mjs`。同一入口支持 `await createWire().run('expand','wallonia','steel_mill',1)`。新增实时操作要求简体中文、比利时单人局、暂停并关闭 Esc 菜单。列表查询离线可用。命令会直接改变当前游戏，写操作会核对回执和结果。发生超时或结果不符时先查询实际状态。

| 命令 | 用途 |
| --- | --- |
| `overview` | 单次请求返回日期、政府队列长度、研究及点数、税率和工资档位、周收支、在审法案与下次检查 |
| `list building 钢`、`list tech rail`、`list law 学校` | 本机目录搜索。每次最多列出 25 个结果，目录收录不代表本局已解锁 |
| `states`、`site wallonia steel_mill` | 州人口、求职、失业、基建和耕地，或指定建筑的等级、用工、余额和建设资格。可用州的实时中文名 |
| `expand wallonia steel_mill 1` | 追加 1 到 5 项，默认 1 项，逐次核对增量。中途停止会保留已经提交的项目 |
| `queue`、`top 4`、`bottom 1`、`drop 4` | 政府队列查询、置顶、置底和取消。编号从 1 开始，操作限前 16 项。0.9 支持按队列位置区分重复项 |
| `tech canneries`、`research canneries` | 查询科技状态、切换当前研究。点数为游戏原始值 |
| `enqueue bessemer_process`、`dequeue bessemer_process` | 追加研究及其前置项，或移除目标研究 |
| `budget`、`tax 3`、`wage 3` | 读取周收支，调整税率、政府工资。1 最低，5 最高。暂停时金额可能尚未重新结算 |
| `law public_schools`、`bill` | 查询现行制度与启动资格，或查看在审法案的四种检查概率、进度和日期。概率采用 0 到 1 |
| `enact public_schools`、`withdraw public_schools` | 发起或撤回指定法案。已有法案时禁止自动替换。撤案会损失法案进度并可能影响政治运动 |
| `options vle_sample.1`、`select vle_sample.1 2` | 读取实际显示的选项，按从 1 开始的序号选择。省略查询 ID 时读取当前事件窗口。选择前重新匹配 ID、选项数量、位置、文本和启用状态 |

事件的 `closed` 表示选择回执到达且复查时没有匹配窗口。事件效果需另外核实。动态文字无法唯一匹配时不能按序号提交，可以明确选择游戏默认项或手动处理。超过 12 项需要手动处理。连续两次出现相同事件 ID 时无法保证区分，勿盲目重发。

日常回合建议先用 `step`，遇到事件查 `options`，处理后按回合状态决定是否 `step continue`。停表后用 `overview`，仅在需要时细查。新接口使用带随机请求编号的 VLE5 日志。实测节选保存在 `BEL-ops.log`，已去除界面样式。更新游戏版本后，在游戏关闭时运行 `node build.mjs` 同步目录和模组。开发用的 `update-ops.mjs` 只刷新部分文件，不适合版本升级。

### 启动

如果游戏已经带 `-filewatcher` 运行，请直接执行探测。下次关闭游戏后，在此目录用 PowerShell 运行以下两行。第一行应显示「已启用」，否则先在游戏和启动器关闭时运行 `node playset.mjs enable`。第二行会启动游戏并尝试继续上次存档。想在主菜单自己选档时省略 `-continuelastsave`。命令行参数只对这次启动生效。

```powershell
node playset.mjs status
Start-Process -FilePath 'C:\Program Files (x86)\Steam\steamapps\common\Victoria 3\binaries\victoria3.exe' -WorkingDirectory 'C:\Program Files (x86)\Steam\steamapps\common\Victoria 3\binaries' -ArgumentList '-filewatcher -continuelastsave' -WindowStyle Normal
```

读取存档后关闭 Esc 菜单。回执中的速度 0 表示暂停，1 至 5 表示运行档位。普通事件暂停仍由游戏消息设置控制。以下命令按需单独使用，回合推进、建设和选择均会影响当前游戏。

| 命令 | 作用 |
| --- | --- |
| `node wire.mjs probe` | 查询实时时钟、国家、日期和政府建设队列 |
| `node wire.mjs snapshot` | 让游戏写一份新快照。再用 `node api.mjs goods wood iron` 等命令查询 |
| `node wire.mjs step` | 暂停时开启月度回合、恢复时间，等待报告或事件。默认等待 90 秒 |
| `node wire.mjs step continue 30` | 处理完中途事件后继续未结束的原回合，最多等 30 秒 |
| `node wire.mjs finish` | 从回合中途的自动存档恢复，日志缺少起始快照时使用。只在游戏仍有计时标记时启动，默认等待 90 秒，不计算跨存档差值 |
| `node wire.mjs event` | 读取当前打开的事件。没有窗口时会超时。仅查历史可用 `node api.mjs event` |
| `node wire.mjs choose vle_turn.1 a` | 仅当存档仍显示旧报告时，选择「结束计时，返回游戏」。其他事件替换成对应 ID 和选项字母 |
| `node wire.mjs build engines` | 暂停时向佛兰德斯动力机械厂发送一次扩建动作，并确认同日队列加一。也支持 wood、iron 和 construction |
| `node wire.mjs pause`、`node wire.mjs resume` | 单独暂停或恢复。单独恢复不会新建月度计时 |
| `node wire.mjs sample` | 暂停时打开无经济效果的外部选择测试事件。这个事件没有自动选择脚本 |
| `node wire.mjs midtest` | 开启月度回合，第 5 天弹出测试事件。用 `node wire.mjs select vle_sample.1 2` 选择乙，再用 `node wire.mjs step continue` 走完本回合剩余时间 |
| `node wire.mjs step selftest` | 在原定月度回合终点同时停表和触发自检，只有测试事件会自动选择乙，正常结果带有 `selftest` 值 `checked_b` |
| `node wire.mjs choose vle_sample.1 b` | 对测试事件选乙。可通过日志中的 sampled_b 验证实际生效 |

也可以在 Node.js 里持有连接。用 `result.event` 的候选项决定选择，事件的当前状态会在提交前再次核实。

```js
import {createWire} from './wire.mjs'
const bel = createWire()
console.log(await bel.run('probe'))
const result = await bel.run('step')
console.log(result)
```

`wire.mjs` 更新工作区模组简体中文文件 `vle_wire_l_simp_chinese.yml` 中的预设命令和参数。游戏界面通过条件触发原生脚本或动作，回执写进 debug.log。每次调用后写回 idle，等待游戏确认复位。使用 `step` 或 `finish` 时，先在暂停状态设置计时和启动标记，恢复 idle 后由游戏自行开始走时。推进期间只读取新增日志。单独使用 `resume` 仍会直接切换时间并查询状态。仅支持一个游戏实例和一个客户端，命令期间避免手动操作。旧版事件的 sent 表示已触发动作，只有带专用结算标记的测试事件才能据此进一步验证实际效果。调速和随机原版事件未逐项验证。

失败时先核实游戏状态，尤其不要盲目重发选择或建设。一个文件轮转可按文件标识接续，连续多次轮转会中止。进程异常退出时，先确认没有其他命令运行。若遗留 wire.lock 或非 idle 命令，应在关闭游戏后清理本目录的锁文件并运行 `node build.mjs` 重置。文件监听开启期间不要重建模组或更改脚本数据文件。实验中的脚本数值更新触发了大量日志轮转，正式入口仅用本地化通道。


### 0.6 联测范围


开发期间两次在高速推进中崩溃，崩溃报告缺少函数名。改为先复位再启动回合后，从 1837 年 4 月 8 日推进到 11 月 4 日未再出现崩溃。期间有日志轮转、同日月报和回执等待问题，已增加校验及回归测试。超时后用 `node wire.mjs probe`、`node api.mjs turn`、`node api.mjs event` 核对状态，确认已结束的回合无需再次启动。实时列表在暂停时最多加载 256 行，政府队列行数不符时禁止操作。

