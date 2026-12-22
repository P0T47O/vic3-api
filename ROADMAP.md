# Vic3 API 系统覆盖与缺口

原始基线为 [GitHub main 提交 d35ea0d](https://github.com/P0T47O/vic3-api/commit/d35ea0d286bb03807b1bfe5b2427cefc350f470f)，对照本机 Victoria 3 1.15.3 的游戏定义、GUI 调用、API 分发代码、生成器和历次验收记录。优先级按 Agent 在正常单人局能否独立完成常见操作排列。未接入指当前版本未找到对应通用命令。

0.19.8 已通过 113 项离线测试。英国单人副本在未设置实验开关的情况下，验证了商品条约草案的编辑、复查、移除及缺少确认时的发送拦截，也验证了单舰调动的在途回执、只读复查和战报标记。本轮未推进游戏时间，未正式发送条约，也未测试舰队全并。

## 建议先补

| 优先级 | 系统 | 已有能力 | 缺口与首批验收目标 |
|---|---|---|---|
| P1 | 国家决议 | journal 与 journalClick 处理日志条目，decisions 读取 Agent 操作历史，OGAS 有专用决议调用 | 列出当前国家原版决议、可执行条件、效果、不可用原因及执行结果。先覆盖无需额外选项的决议，避免与历史命令重名 |
| P1 | 国家成立与统一 | 国家、州、外交关系和博弈查询 | 增加可成立国家、所需州及缺口、统一候选人与支持方、支持候选人及成立国家。变更国家标签后重新核对玩家身份 |
| P1 | 国内政治运动 | movements 已能查支持度、激进度及支持或反对的法律 | 增加强化、压制、停止及权威成本预览，按目标运动独立读回开关 |
| P1 | 人物与将领 | 可邀请流亡鼓动者、分配已有将领、调整命令 | 补人物定位、特质、晋升与退役、授予领导权、流放、君主退位等。用人物身份消除同名歧义，区分国家和 DLC 限制 |
| P1 | 国家集团治理 | powerBloc、加入、邀请、使馆及部分条约 | 增加建立集团、身份与原则选择、原则升级、退出、移除成员。先提供可选原则与可用授权点数、资格及效果 |
| P1 | 第三方外交博弈 | 可发起部分博弈、追加要求、拉拢及和谈 | 列出可介入的第三方博弈，查看双方和代价，支持发起方、支持目标方、宣布中立。按具体博弈定位，防止同国多场串单 |

## 已有接口但流程还不完整

| 系统 | 主要缺口 |
|---|---|
| 条约 | 12 种无参数条款。金额、商品、州、单舰和公司垄断权默认支持单项参数草案。前四类已验收到加入草案和移除，垄断权已验收到选定建筑。垄断权加入草案和参数条约正式发送未实测。混合组合和批量舰船未开放 |
| 海外投资 | 本国州建筑与持股管理、外交投资权已有接口。foreignSite 与 invest 已按外国、州和建筑核对资格及入列，尚缺竣工后持股跟踪 |
| 军事编制 | 已支持扩编、动员、兵种、补给、部署、海军任务、编队解散、取消登陆和损失替换。陆海平分、陆军合并、单舰调动及归属核对已有实局记录。英国副本的临时舰队在第 61 天复查时已消失，单舰归入目标。多舰部分调动仍受实验开关保护。全并为实验功能，原版确认框尚未实点验收 |
| 海峡与通行 | 已接入本国市场海峡的通行费、准入和军事通行政策。需实测双岸控制、关税变化及市场外覆盖范围 |
| 选举与游说 | 已接入选举日期、竞选期、民调和游说团满意度。最终开票与具体诉求未接入 |
| 财政与风险 | 已提供破产风险和原版后果预览，保留只读边界 |
| 公司 | 0.19.0 已加入公司详情及五类授权，尚待实局验收。验证授予、撤销与费用回执 |

## 核对依据

- 游戏端以安装目录 game 下的 common 和 gui 为准。按本机文本中的顶层定义键去重，发现 62 个决议、75 个国家成立定义、23 个人物互动、36 个条约条款定义。它们包含专属内容、条件项和特殊输入，不能据此推算 API 完成率。
- 国家决议可对照 Decision.TakeDecision、GetPlayer.GetDecisions 和仓库 build-ogas.mjs、govern.mjs。国家成立对应 country_formation_panel.gui 中的 CountryFormation.FormCountry 和 SupportCandidate。
- 政治运动对应 PoliticalMovement.ToggleBolstering 和 ToggleSuppression。人物对应 CharacterInteraction.ExecuteCommand、Character.GetPromoteCommand 及 common/character_interactions。集团对应 power_bloc_panel.gui、power_bloc_formation_panel.gui 与 principle_selection_window.gui。
- 博弈可对照 right_click_menu.gui 中的 DiplomaticPlay.SupportInitiator、SupportTarget 和 DeclareNeutrality。条约可对照 treaty_panel.gui、common/treaty_articles 及 treaties.mjs。军事与海峡对应 military_formation_panel.gui、strait_panel.gui 及相关弹窗。
- 项目入口包括 ops.mjs、planner.mjs、govern.mjs 和 wire.mjs。只统计 ops.mjs 的 133 个命令会漏掉回合、事件和执政接口。已完成的舰队参与度链路不再单独安排解锁复测。

## 推荐批次（尚未排期）

1. 0.20 候选范围为国家决议、国家成立与统一、政治运动。先完成只读清单、原版条件和影响，再接入能确认结果的操作。
2. 后续集中补人物、集团治理和第三方博弈，再做带参数条约组合与海外投资持股跟踪。0.18 和 0.19 的实局验收可以合并进行。

已实现功能的验证状态见 [README](README.md)，具体命令、参数和限制见[命令参考](COMMANDS.md)。
