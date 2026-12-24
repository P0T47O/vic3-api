# vic3-api 命令参考

在客户端目录执行。先按 [部署说明](DEPLOY.md) 设置国家标签和日志路径。执政时优先参考 [GOVERN.md](GOVERN.md)。

## 人物与将领

客户端与模组需同时更新至 0.21.0。以下命令省略 `node wire.mjs`。新接口待实局验收。

| 命令 | 用途 |
| --- | --- |
| `people` | 只列支持的类别 |
| `people ruler` / `people heir` / `people leaders` | 统治者、继承人、各集团领袖 |
| `people agitators` | 国内集团的鼓动者。单独的 `agitators` 仍查可邀请流亡者 |
| `people generals` / `people admirals` | 已分配陆军、海军将领 |
| `people freeGenerals` / `people freeAdmirals` | 待命将领 |
| `people hireGeneral` / `people hireAdmiral` | 游戏提供的招募候选 |
| `person <类别> <id>` | 查年龄、人气、声望、职位、意识形态、集团、特质和操作清单。将领另有军衔和指挥上限，集团领袖另有可能的继任意识形态 |
| `person <类别> <id> <互动号或 promote 或 hire>` | 预览该人物的条件、效果或命令说明；可执行且回执完整时返回 stamp |
| `personAct <类别> <id> <互动号或 promote 或 hire> <stamp> confirm --why "理由"` | 复查身份、互动和预览后仅提交一次 |

例如先查 `people generals`，再查 `person generals <id> promote`。招募用 `person hireGeneral <id> hire`，招募后查待命名单，再用既有 `assign` 分配。列表中的 id 来自当前国家及原版人物提示标识，同名时勿用姓名，读档后重查。数字互动号只对该人物本次列表有效。按名字确认退役、流放、让鼓动者接任、退位等互动，具体项目受人物身份、法律和 DLC 影响。不可从其他人物复制编号。

晋升根据军衔变化复核，招募根据待命名单复核。通用互动只确认发起请求，返回 `confirmed:false`。即使 `stillListed:false` 也不能据此认定流放成功或人物死亡。检查 `inbox`、原版弹窗和最新人物名单，禁止自动重发。

自动推进复用月度调查，首份完整样本只建基线。后续反馈统治者、继承人和集团领袖变动 `officeChanges`、相同人物新可用的 `newInteractions`（最多 4 项）及本次调用期间捕获的本国重要人物死亡 `characterDeaths`。死亡只取原版死亡回调，日志不连续时可能返回 `deathNoticeIncomplete`，不会追溯客户端空闲期间的记录。提醒本身不触发额外停表。

## 国家决议、政治运动和统一

选后无代价政府改革由原版 `has_free_government_reform` 判定。窗口有效时，`election`、`politics`、`brief`、`alerts` 及内阁预览附带 `freeReform` 的剩余天数 `daysLeft` 和当前合法性 `legitimacy`。内阁预览另有 `predictedLegitimacy`。首次月度调查发现窗口时 `govern` / `auto` 提前交回，独立 `step` 在月末提示。三者按本局共享去重，剩余不超过 35 天且合法性低于 50 时最多再提醒一次。只读查询不会消耗提醒。AI 自行决定是否改组。

以下省略 `node wire.mjs`。请使用同一版本的客户端与模组（0.20.0 或更高）。只在暂停单人局使用。先查列表，再用返回的 `index` 或唯一完整名称读详情。写操作使用刚读到的 `stamp` 和字面量 `confirm`，可附 `--why "理由"`。每次操作后重新读详情。重名、回执异常或结果未确认时不要重发。

| 查询 | 说明 | 确认操作 |
|---|---|---|
| `nationalDecisions` → `decision 1` | 原版决议的 canTake、是否忽略通知、描述和 tooltip。历史记录仍用 `decisions` | `decision 1 <stamp> confirm` |
| `campaigns` → `movement 1` | 支持度、激进度、干预状态、可切换标志、权威余额、原版成本与效果。相关法律仍看 `movements` | `movement 1 bolster <stamp> confirm`，压制用 `suppress`，停止用 `stop` |
| `nations` → `nation 1` | 成立条件、控制州数、还差几州、未控制州及统一候选人。加 `--full` 列出所有州及是否分割 | `formNation 1 <stamp> confirm` |
| `nation 1` 中的 candidates | 原版候选国标签、是否支持、是否允许切换、已知支持方及总数 | `unifySupport 1 PRU on <stamp> confirm`，撤回用 `off` |

- 列表编号随游戏变化。候选国代码只从本次详情取。不同阵营间切换先撤回旧支持，强化与压制互换先停止。重复设置相同状态不重发。原版没有返回的说明显示 null。成本是游戏提示文本，`authorityDelta` 为操作前后权威余额变化。
- `shortfall` 是还缺的州数，未控制州并非全部必需。能否成立看 `canForm`。支持方只枚举原版文化国家列表，`complete:false` 时名单不完整。统一和领导权博弈目前只读资格，不发起博弈。
- 决议须有可读原版提示。决议从列表消失或转为不可执行只说明可用状态改变，后续事件与最终效果另查。成立国家后重新读取玩家标签。仅在新标签与唯一同名国家定义一致时确认建国。若返回 `tagChanged:true`，按 `country` 更新 `$env:VIC3_COUNTRY`，重新运行 `probe`、`inbox` 和 `brief`。
- 月度调查复用现有请求。正常回报时 `newDecisions`、`canForm` 各最多列 5 项，更多项以同名字段加 More 后缀计数。忽略通知的决议不提醒。`radicalismChanges` 最多列 3 个变化最大的运动，不额外停表。

## 编队调动与条约参数

以下命令省略 `node wire.mjs`。先在暂停的独立副本中使用。尖括号是需要替换的值。不要在预览期间切国、推进时间或手动改面板。签名变化、回执异常或 `confirmed:false` 时先查状态，不重复提交。两组操作均不交给 `govern apply` 自动执行。

### 拆分、调动、合并

1. `formationStatus` 查编队 ID。`transfer open <源ID> new` 向新编队拆分，`transfer open <源ID> <目标ID>` 向已有同军种编队调动。左右两侧分别是来源和去向。
2. `transfer status` 查看左右两侧 ID、单位数、是否有未确认改动、原版确认许可及 `stamp`。`transfer half <stamp>` 移动一半。`transfer all <stamp>` 仅允许向已有编队移动全部单位。原版是否删除空编队需单独核对。
3. 精确调动用 `transfer units` 列出左侧单位，再用 `transfer unit <index> <单位清单stamp>` 调动一个。不要复用窗口签名。多次调动每步重新查询，列表缺项、过长或无法唯一定位时停止。
4. `transfer reset <窗口stamp>` 重置预览，`transfer close <窗口stamp>` 关闭窗口。只有 `transfer confirm <窗口stamp> confirm` 会正式提交。提交后查 `formationStatus` 和 `formations`。陆军的 `confirmed` 按编队 ID 与兵力容量变化初判，不能代替逐兵种核实；舰队按舰船数核对。未核实结果时勿重发。

陆军面板数 `panelCount` 可能与实际可选单位数 `listed` 不同，按分组清单核对。确认结果与窗口是否关闭分开返回。若 `confirmed:true` 但 `panelOpen:true`，查看 `next` 后再关闭。若舰队全并需要二次确认，`confirmationRequested:true` 仅表示请求原版弹窗。核对弹窗后手动确认或取消，按 `next` 运行只读的 `transfer verify <源舰队ID> <目标舰队ID> <预期合计舰数>`。仅当源消失且目标舰数匹配时返回 `matches:true`，该命令只检查当前状态。

单舰调动默认开放。已有舰队间一次转移多艘且保留源舰队时，仍需在独立副本设置 `$env:VIC3_EXPERIMENTAL_FLEET_TRANSFER='1'` 才能提交。**舰队全并为实验功能，仅在玩家明确要求时使用。** 不要为处理临时舰队而主动全并。

确认后看 `fleetTotals` 和 `status`。若舰船暂时编入额外舰队，数量与预览吻合且仍有相关舰队在航行，返回 `status:pending`、`pending:true` 和 `confirmed:false`。保留 `next`，待停航后原样执行只读复查，勿重复提交。`status:confirmed` 表示编队数量符合预期，按舰名核对用 audit。`status:unverified` 表示证据不足或数量异常，不能推定调动失败或重发。

`transfer audit [舰名]` 只读查询全国舰船列表总数 `total` 与编队合计 `rosterTotal`，列出无归属舰名、各舰队计数不符项及可选的同名舰全部匹配。位置只对本次查询有效。超过 256 艘时 `complete:false`，只看前 256 艘，不能据此判断缺舰或归属。

若部分调动后出现额外舰队，`next` 会在两项预期舰数后再附带额外舰队 ID（多个以逗号分隔）。原样执行即可。此时 `countsMatch` 仅比较两侧数量，`matches` 还要求额外舰队已消失。三方的航行状态汇总为 `allStationary` 和 `maxTravelDays`，表示是否均已停止航行和最长剩余航行天数。状态不全时两项均为 null。停航不保证已合并，须按舰名核实。命令不会自动推进时间。

### 单项带参数条约

五类单项参数条约默认开放。加入草案与正式发送分开执行，发送仍需最新签名和明确的 `confirm`。金额、商品、州和单舰已在英国副本验证到加入草案及移除，垄断权验证到选定建筑。正式发送尚未实局验收。若输入回执异常，先查 `article status <国家>`，不要重发。

先用 `draft open GBR` 打开空白草案。`draft status GBR` 的 `inputOptions` 列出可尝试输入的条款。`offer_` 前缀表示由我方提供，调用 `article open` 时去掉前缀，使用 `offer`。对方提供用 `demand`。实际许可看原版输入窗口与最终回执。

| 条款 ID | 按顺序设置的字段 |
| --- | --- |
| `money_transfer` | `quantity` |
| `goods_transfer` | `goods`、`quantity` |
| `state_transfer` | `state` |
| `ship_transfer` | `ship`，仅一艘 |
| `acquire_monopoly_for_company` | `company`、`building_type` |

所有条约候选按原生位置排序。游戏筛选后内部位置可能跳号，仍按总数和位置唯一性核对。请使用返回的连续 `index` 和该次签名。同名项不能按序号强选。金额和商品只接受范围内的正整数，读到非整数时不会截断提交。

若参数缺失拿不到签名，可用 `article cancel FRA offer money_transfer confirm` 放弃尚未加入空草案的输入。按实际国家、方向、条款替换参数。游戏端核对窗口身份后只关闭输入菜单，无需读取金额。再查 `draft status FRA`。已有条款时此命令拒绝执行。

以提供商品为例，依次执行下列命令，每行使用最新回执。A、B、C 等占位符请替换，不可整段盲跑。

```powershell
node wire.mjs article open GBR offer goods_transfer
node wire.mjs article options GBR goods
node wire.mjs article set GBR goods <序号> <候选签名A>
node wire.mjs article status GBR
node wire.mjs article set GBR quantity <范围内正整数> <输入签名B>
node wire.mjs article add GBR <最新输入签名C>
node wire.mjs article review GBR
```

- `article options 国家 字段` 返回候选和签名，按序号选择，同名或超过 256 项不操作。数量用 `article status` 的 `range` 和 `stamp`，不要假定单位或频率。`set` 后重新核对每个值。
- `article close 国家 <签名>` 关闭输入窗口。`article add` 只把参数写入空白草案。`article review` 核对双方、参数、期限、成本、接受分和原版按钮状态。若已加入但输入窗口仍开，用 `review` 的签名关闭窗口再复查。
- `article remove 国家 <草案签名>` 移除条款。仅在明确决定正式提出条约后执行 `article send 国家 <草案签名> confirm`。`attempted` 仅表示尝试发出，需检查对方通知和 `treaties`。不允许附加义务、海军威胁、混合条款或同时提供多艘船。
- 承担债务用原有 `draft offer 国家 take_on_debt` 或 `draft add 国家 take_on_debt`，具体债务和影响请核对原版提示。普通草案的 `draft send` 与上述 `article send` 相互独立。

## 既有系统的扩展操作（0.19.2，待实局验收）

以下命令均接在 `node wire.mjs` 后面。使用同版客户端和新生成的本地模组。先在单人副本暂停，读取当前状态，逐项核对目标与影响。`stamp` 取自最新查询，尖括号表示占位符。写入回执缺失或 `confirmed:false` 时先查现状，不自动重发。以下操作不纳入 `govern apply`。

| 查询 | 结果与后续操作 |
| --- | --- |
| `treaties` | `canLeave` 和 `stamp` 表示可尝试退出。`leaveTreaty <index> <stamp>` 会正式退出，按双方、条约名称和位置定位，只支持前 32 项。执行后检查条约是否已从生效列表消失。 |
| `draft status GBR` | 核对每条 `from/to`、约束期、接受分和成本。`draft send GBR <stamp>` 可提交单条或多条无参数白名单条款。提交不代表对方同意。 |
| `overseas FRA` | 先找目标州。`foreignSite FRA <州名> coal_mine` 查询当地等级、本国队列内同一项目数和原版建设许可。`invest FRA <州名> coal_mine <stamp>` 只追加一级。确认的是本国政府队列新增目标国项目，非竣工或取得产权。 |
| `formationStatus` | 按 ID 返回本国陆军与舰队。`replaceShips <舰队ID> on|off <stamp>` 切换损失替换。`disband <ID> <stamp> confirm` 会解散整支编队，先核对兵力和名称。 |
| `invasions` | `cancelLanding <防守国标签> <目标州> <stamp>` 只取消本国发起、目标唯一且允许取消的海军登陆。 |
| `straits` | 仅列出本国市场的海峡。`ourAccess` 为本国通行状态。`First` 和 `Second` 各列州、控制国、当前值与 `choices`。`controller:null` 表示原版没有返回控制国，不能据州名推断控制权。`allowedStatus` 是原版准入说明。“所有国家”对应只读值 `All`。规则无法唯一对应时保留 `value:null`，不提供写入选项。用 `straitSet <ID> <岸> <字段> <目标值> <stamp>` 调整本国控制侧。`toll` 按控制国设置，可能同时影响两岸。`access` 和 `allowed` 分别按州设通行方式和允许国家范围。修改后重查。 |
| `election` | 是否实行选举、原版日期、竞选期、选民数、投票率及政党民调。`pollVotingPowerShare` 为原始比例，`pollVoters` 为民调人数，均不代表最终开票结果。各党民调全为零时返回 `pollWarning`，不可推断为零支持率。 |
| `lobbies` | 本国游说团的类别、目标国、满意度与成员集团数，不推断具体诉求。 |
| `bankruptcy` | 只读。显示原版按钮是否可用、近期破产修正、预测收支、新增激进派和原版说明。说明不完整时返回 `null`。没有提交破产命令。 |

## 0.19.1 政治查询与分批调查

- `node wire.mjs politics` 使用独立的 politics_scan，读取基础快照、利益集团、鼓动者，并按需查询法案和运动。不会扫描各州建筑，也不会刷新综合经营历史。`brief cached` 仍显示上次完整调查。内阁改组后请用 politics 核对实际合法性。
- `brief`、`govern`、`auto`、`economy` 等完整调查先查 census，再按每批最多 8 个州查 census_sites。空建筑槽参与计数，跳过收益预测。每批单独校验日期、州名和五类建筑数量。大国完成调查需要更长时间，保持暂停，不要切档或并发操作。
- 需同步更新客户端与模组。若发生未确认复位、缺行或进程退出，保留错误中的批次、debug.log 及轮转文件、error.log 和崩溃记录。未完成的调查不会保存为完整历史，命令不会自动重试。

## 0.19.0 公司详情与授权（待实局验收）

需同步更新客户端和模组。以下示例省略 `node wire.mjs`。除 companyInfo 外，使用暂停的单人测试局，按本局可见的公司和目标替换示例。

### 选择公司

- `companyInfo company_kaiping_mining` 或 `companyInfo 开平矿务局` 从本机构建目录读取，不连接游戏。buildings 是基础产业，potentialBuildings 是定义允许扩展的产业，preferredHeadquarters 是偏好总部。prosperityEffects 保留原始修正键和数值。prestigeGoods 列出可能的威望商品、基础商品和原始 prestigeBonus。目录不判断当前资格、DLC 或存档条件。
- `companyCandidates 开平矿务局` 和 `createCompany 开平矿务局` 的单项预览读取原版候选的当前产业、潜在产业与威望商品。能唯一匹配目录时附 catalog。effects.prosperity 是繁荣奖励，throughput 和 construction 分别是本国公司吞吐量和建造效率的原版显示文本。缺失文本返回 null。候选列表仍遵循面板筛选。
- `company 开平矿务局` 查询已成立公司。headquarters 是实际总部州，buildings 的 levels 为持有等级，additional 表示额外产业。prosperous 和 producingPrestigeGoods 分别说明繁荣奖励与威望商品的当前状态。目录中的潜在商品和产业不一定已启用。

### 查询和调整公司授权

`charters 开平矿务局` 列出原版返回的授权类型、效果、权威费用、有效目标 active、潜在目标 potential 和各目标的 valid。free.used、total、remaining 为本国免费授权使用情况。cooldownMonths 来自构建时的原版规则，缺失时返回 null。实际可撤销时间以单项预览的 description 为准，能识别中文日期时另给 cooldownUntilText。目标列表可能受 DLC、国家、公司和存档状态限制。

| 类型 | 单项预览示例 |
|---|---|
| 投资权 | `charter 开平矿务局 grant investment` |
| 贸易权 | `charter 开平矿务局 revoke trade` |
| 产业权 | `charter 开平矿务局 grant industry building_iron_mine` |
| 垄断权 | `charter 开平矿务局 grant monopoly building_coal_mine` |
| 殖民权 | `charter 开平矿务局 grant colonization 州区名` |

用 grant 授予，revoke 撤销。建筑使用列表中完整的 building_ 键，殖民权使用原版州区名或本地 STATE_ 键。投资权和贸易权不传目标。先看实际效果、费用、冷却和限制。只有明确授权后才在同一条命令末尾追加本次 stamp。提交前重读并核对日期、公司、方向、目标、费用和有效授权集合。提交后独立查询公司及授权，只有有效集合恰好发生指定变化时返回 confirmed=true。授权可能需要多年才能撤销，不保证立即恢复。回执异常先查 charters，禁止盲目重复提交。

## 0.18.0 合并更新（待实局验证）

同步更新客户端和模组，以下命令均省略 `node wire.mjs`。使用单人暂停局。返回结果不明确时先查状态，不重复提交。

### 公司筛选和搜索

- `companyFilter` 读取原版公司面板的 7 个筛选开关和当前候选总数。未打开面板时会请求打开。可见范围键为 available、attainable、potential。历史公司键为 historical_only、non_historical_only。威望商品键为 with_prestige_goods、without_prestige_goods。搜索框和产业选择仍受原版面板控制。
- `companyFilter available on` 请求选中可用筛选，`companyFilter available off` 请求取消。操作原版按钮前先读状态，已符合时返回 attempted=false。变更后核对请求的开关，同时返回 before 和新的 filters。原版可能联动其他开关，恢复时请对照原始完整状态。若原版不允许取消，核对当前选择并恢复原先所选项。
- `companySearch building_coal_mine available` 在当前面板候选中按关联产业键搜索能成立的公司。也可用名称或类型 ID 片段，第二参数可选 all、available 或 blocked。`companySearch "*" blocked` 查看当前不可成立的候选。panelTotal 是面板候选总数，total 是搜索命中数。搜索不会改变面板筛选。
- `company` 和 `companies` 增加 prosperous 和 producingPrestigeGoods，分别表示目前是否繁荣、是否生产威望商品。旧数据缺少标志时返回 null。

### 外交和条约

- `interact CHI redeem_obligation` 查看目标是否欠我方义务（owedToUs）。正式兑现会消耗义务，提交后核对该标志。关系变化不能单独证明已兑现。
- `interact CHI fund_lobbies` 预览资助游说团，`interact CHI stop_fund_lobbies` 预览停止。先核对维护费和原版效果。上述三种操作只有追加本次有效 stamp 才会提交。
- `draft status GBR` 返回 articles，每项含 key、id、from、to。单项保留 selected。第一项沿用原命令，追加时用 `draft add GBR military_access <stamp>` 或 `draft offer GBR foreign_investment_rights <stamp>`，以当次 canAdd 为准。`draft term GBR 10` 可调整组合草案期限。每步核对所有条款方向，使用最新签名。
- `draft remove GBR <stamp> offer_foreign_investment_rights` 按 articles 中的完整 key 移除指定条款。多条款必须指定 key。canSend 反映原版按钮，API 会复核条款组合与方向。未知、重复、带义务或海军威胁的草案不允许编辑。

### 舰队与内阁

- `fleetStatus 7` 按 ID 或唯一名称汇总 fleet、mission、projection。phase 为 generating、moving、onMission 或 noMission。撤销任务后仍可能 moving，实际投射看 projection.generating。
- `cabinet open` 打开改组预览，`cabinet status` 查草案。addParty 和 removeParty 列出政党名称、序号、是否可操作。`cabinet addParty 自由党` 或 `cabinet removeParty 1` 只调整草案。替换为本局返回的名称或编号，限前 16 项，操作时同时核对名称和序号。已有草案勿重置，正式改组另需 cabinet confirm。

## 0.17.4 移动编队与舰队选择

- 客户端和模组需一起更新。theater 对移动编队保留 moving=true、travelDays 和 status=null，跳过原版短状态文本。静止编队继续返回本地化状态。missions 也会先读取 theater。
- 召回成功只确认任务已撤销。舰队可能仍在移动或处于选中状态。先查 theater 和 missions，确认需要取消选择时用 `node wire.mjs clearFleetSelection 7`，把 7 换为当前舰队 ID。仅在目标为唯一选中编队且没有海军任务时取消选中并复查，不改变航程。已取消选中时返回 attempted=false。不会自动清除玩家的选择。

## 舰队预检与国有化报价

需要同步更新客户端与游戏模组。以下命令省略 `node wire.mjs` 前缀。先用 `probe` 核对国家和暂停状态。

- `seaReady 黄海` 识别舰队移动标记 movement、普通标记 marker 和海区面板 panel。用 theater 获取当前舰队 ID，先查 missions 确认空闲及任务名称。
- `patrolCheck 7 黄海` 和 `patrol 7 黄海` 均通过原版编队面板选中舰队。仅在新选中且尚无任何选中编队时最多读取三次 theater，发现冲突立即停止。选中后重新定位海区，若标记正在切换则补读一次。selectionReads 记录首次确认选中所需的读取次数，initialRoute 和 route 分别记录选择前后的标记。
- patrolCheck 只验证选中和定位，不执行派遣。它可能改变可见面板，会保留原有选择或尝试恢复本次新增的选择并核对。ready 不保证原版允许派遣。patrol 会独立重查并尝试下达任务一次。海区丢失时只尝试取消本次新选中的空闲舰队。实际任务另查 missions，到站情况另查 projection。
- `nationalize 京畿 tooling_workshop` 预览默认一级命令。descriptionSource 为 buildingCommand 时，说明取自原版按钮名称及指定建筑命令，并附上目标。费用仍须独立查询。
- `nationalizeQuote 京畿 tooling_workshop` 在没有原有国有化窗口时请求打开该建筑的原版窗口，读取默认选择。默认未选中等级时只在窗口内预选全部可用等级，selection 为 allEligible。检查 levels、compensationTotal、groups 中的原版分组说明、relations 和 radicalization。多级总额不能当作一级费用。客户端在正常返回前关闭自己打开的窗口并复查持股。此命令不会确认国有化，也不返回写入校验码。查询中途不要操作窗口。
- 无参数 `nationalizeQuote` 仅检查现有窗口，未打开时返回 open=false。若读到其他建筑、多个类型或日期变化，客户端停止操作，不会主动关闭无法核实的窗口。窗口回执不提供州名，requested 仅记录请求目标。复测时请保留 VLEQ 与 quote_kind、quote_group 回执。

## 0.17.1 实局验收修订

需要重新构建并同步加载新版客户端和模组。新增对原版 map_markers.gui、sea_region_panel.gui 和 popups.gui 的界面扩展。请检查同名模组冲突。不要在旧客户端仍连接游戏时替换正在使用的目录。

- 海区标记和国有化窗口查询已在 0.17.2 更新，参见上节。窗口选择不会传给一级国有化命令。关闭窗口后重新预览，勿沿用旧校验码。
- 有效外交操作的原版命令提示为空时，descriptionSource 为 effects 表示 commandDesc 使用游戏效果说明。驱逐标记与关系回执分开核对。自治目标缺失时 incompleteEffects 为 true，不签发校验码。宗属关系不符时省略不适用的效果。
- 草案中的 blocLeaders 记录双方实际领袖身份。原版提示的叉号表示条件未满足。加入集团和接纳国家集团使馆按 selected.from 和 selected.to 的方向检查身份。

## 国家集团、附庸互动和条约方向（0.17.0，待实局验收）

客户端和游戏模组须同步更新。在暂停的单人测试副本中先执行 `node wire.mjs probe` 核对当前国家。以下命令省略 `node wire.mjs` 前缀。示例国家需按存档替换。

- `powerBloc` 查询本国，`powerBloc GBR` 查询英国。未加入时 bloc 为 null。已加入时返回集团名、类型 identity、领袖 leader、凝聚力 cohesion、授权数量 mandates、原则列表 principles 和成员 members。
- `interact GBR join_power_bloc` 预览向英国提出加入国家集团的请求。核对目标、日期、关系方向 role、原版说明 commandDesc、效果 effects 与接受倾向 acceptanceNoObligation。role 指我方相对目标的宗属身份。只有原版允许、方向匹配并取得说明时才给出 stamp。
- 明确决定后才执行 `interact GBR join_power_bloc <stamp>`，可附加 `--why "理由"`。提交前重新核对预览。对方需要批准时，attempted 只表示触发了操作，无法确认送达或生效。不要据此重复发起。查看原版通知，再用 powerBloc、subjects、actions 或相应游戏面板复查。

| interact 的行动键 | 作用与验收方式 |
|---|---|
| `join_power_bloc` / `invite_to_power_bloc` | 申请加入目标领导的集团，或邀请对方加入我方集团。需对方批准。 |
| `da_increase_autonomy_of_self` | 附庸向宗主请求提高自身自治度，需对方批准。 |
| `da_increase_autonomy_of_subject` / `da_decrease_autonomy` | 宗主提高或降低附庸自治度。读回附庸类型变化才确认。若宗属关系消失或目标已无法定位，需另查实际结果。 |
| `da_request_knowledge_sharing` / `da_subject_request_investment_rights` | 附庸向宗主请求知识共享或投资权，需对方批准。 |
| `da_knowledge_sharing` / `da_overlord_grant_investment_rights` | 宗主向附庸提供知识共享或授予投资权。停止时在键名前加 `stop_`，例如 `interact GBR stop_da_knowledge_sharing`。核对持续协定状态。 |
| `request_market_control` | 向当前市场控制国请求市场控制权，需对方批准。 |

上述操作不加入 govern 或 batch。切档后重新预览。超时或回执异常时先核实状态。实局验收时请分别测试未入集团、集团成员和领袖，核对附庸类型及自由倾向，并使用副本检查提案通知与生效结果。

### 条约提供方向

`draft status GBR` 的 available 是双边条款和要求对方提供的条款，availableOffers 是我方可提供的定向条款，分别检查 canAdd、blocked 与 blockedOffers。先在空白草案上选择一个方向。

- `draft add GBR foreign_investment_rights` 要求英国授予我方投资权。
- `draft offer GBR foreign_investment_rights` 由我方授予英国投资权。
- `draft offer GBR join_power_bloc` 中我方是加入方，英国是集团领袖。反向使用 `draft add` 时对方是加入方。

确认 articles 的 from、to、费用、约束期与接受分。修改方向须先用最新校验码移除当前条款。发送与移除的校验码不能跨方向使用。不能叠加义务或海军威胁。

## 地区参与度、舰队投射和单边外交行动

同步更新客户端和模组。在暂停的单人测试存档中运行 `node wire.mjs probe` 确认国家。下表省略 `node wire.mjs` 前缀，地区名、舰队 ID 和国家代码按当前存档替换。

| 命令 | 用途 |
|---|---|
| `interests` | 查本国利益列表中的战略区域。下条命令需要完整地区名。 |
| `involvement 华北` | 查看当前参与度、目标、原版每周变化值 growth、下一等级门槛、来源说明和正在贡献的舰队。 |
| `involvement 华北 2500` | 按指定门槛评估。additionalTarget 是目标值还需增加的数量，达到目标仍需要时间。 |
| `projection` 或 `projection 7` | 查询全部或指定舰队的原版投射数值 power、任务状态 onMission、是否正产生参与度 generating 及覆盖地区 coverage。 |
| `embargo FRA on` 或 `embargo FRA off` | 预览实施或解除禁运。 |
| `rivalry FRA on` 或 `rivalry FRA off` | 预览设为宿敌或结束宿敌关系。 |
| `expelDiplomats FRA` | 预览一次驱逐外交官。检查原版效果，可能降低关系并影响其他外交行动。 |

### 如何判断参与度

0.17.4 的 KOR 黄海实测中，华北 current 从 1876-12-01 的 975.05408 升至 1877-01-01 的 1146.39028，跨过 1000。1877-03-01 撤回前 current 为 1426.96798，target 为 3123.68。查询 2500 时 additionalTarget 为 0，但当前值仍差 1073.03202。要判断行动资格，还须查询原版行动条件。

同日东北亚的 contribution 为 1399.805，net 为 1699.805。原版来源同时列出相邻华北的 300 点加成。两者差额与该项一致，单次样本无法确定全部因果。分析净影响时应使用 withFleet 减 withoutFleet，保留原版 contribution 字段。

assessment 为 growing 时，目标值足够，当前值仍在增长。shortfall 表示仅靠当前目标无法达标。atRisk 表示当前达标但目标已低于门槛。reached 表示两者都达标。最高等级未指定目标时为 highest。具体行动还取决于双方利益重叠、关系、条约和其他原版条件。

sources 保留原版来源说明，未读到时为 null。breakdown 只提取能唯一识别的简体中文汇总行，包括陆军、舰队、领土与宣称、地区 GDP 和外交来源。数值可能经原版取整，缺项不能视为零。目标不足时，可结合原版提示检查当地条约、前线军队和舰队任务。

舰队任务已派出时仍可能没有产生参与度。用 `missions 7` 核对任务，抵达后用 `projection 7` 核对覆盖范围。withFleet 和 withoutFleet 是原版给出的有无该舰队时的地区目标值，net 是两者之差。supporting 仅列已执行投射且正在产生参与度的舰队。neededForGoal 为 true 表示单独移除该舰队会使目标低于指定门槛。多支舰队可能受上限影响，不要将净变化直接相加。查询不会派遣舰队或推进时间。

### 如何提交外交操作

先核对目标国家、日期、关系、维护费、commandDesc 和 effects。只有原版允许单边执行、状态需要改变且读到命令说明时才提供 stamp。决定执行后，在原命令末尾追加返回的 16 位校验码，例如 `embargo FRA on <stamp>`。允许附加 `--why "理由"`。同国同日切档后请重新预览。

提交前重新查询。禁运和宿敌核对本国发起的持续状态，驱逐核对原版 has_diplomats_expelled 标记。超时或回执不符时，省略校验码复查，勿重复提交。这些操作不加入批处理或自动执政。实局验收请使用测试副本，逐项核对原版提示、外交面板和回执。

## 公司管理

先同步更新客户端与模组。在单人测试存档中暂停，执行 `node wire.mjs probe` 核对国家。下表以开平矿务局为例，实际使用时按本局返回的公司类型替换。查询候选和成立预览可能打开公司面板，请保留面板并避免同时调整筛选或操作公司。

| 命令（前加 `node wire.mjs`） | 返回内容或操作 |
|---|---|
| `list company 开平` | 在构建时生成的公司类型目录中按名称或 ID 搜索，不代表当前国家可以成立。 |
| `companies` | 列出本国公司。name 是当前名称，type 是原版类型名，id 在能唯一匹配本地类型目录时提供。 |
| `company company_kaiping_mining` | 查询一家本国公司。也接受唯一类型名或当前公司名。返回繁荣度 prosperity、目标 targetProsperity、变化 prosperityChange、原版生产率文本 productivity、利润 profit，以及各关联产业及其持有等级 buildings。 |
| `companyCandidates` | 查询公司面板当前筛选范围内的候选与关联产业。scope 为 filtered。若缺少目标，请核对搜索词、产业、历史公司和可用性筛选。 |
| `companyCandidates 开平矿务局` | 按类型名或类型 ID 查看候选的 canCreate 和可读到的原版条件说明 description。 |
| `createCompany 开平矿务局` | 预览成立公司，核对日期、类型、条件与影响。 |
| `removeCompany 开平矿务局` | 预览解散本国公司，支持使用改名后的唯一名称。 |

只有原版允许操作且读到说明时，预览才提供 stamp。明确决定后，在原命令末尾追加返回的 16 位校验码，例如 `createCompany 开平矿务局 <stamp>` 或 `removeCompany 开平矿务局 <stamp>`。提交时会重新预览，执行后按公司类型核对本国名单是否仅新增或移除目标公司。可附加 `--why "理由"`。自动执政和批处理不会提交公司操作。

若回执缺失或结果未确认，请先执行 `companies` 复查，勿重复提交。切档后重新预览。公司面板与其他修改 `gui/companies_panel.gui` 的模组可能冲突。实局验收时先核对已成立与候选名单、产业等级、繁荣度和原版提示，再在测试副本中验证成立和解散。公司改名尚无写入接口。

## 州整合和建筑所有权（0.14.0，待实局验收）

客户端和模组须同时更新。在暂停的单人测试存档中先执行 `node wire.mjs probe` 核实国家。下面的州和建筑仅用于展示参数，请按当前存档替换。写操作可附加 `--why "理由"`，不会加入自动执政或批处理。

| 命令（前加 `node wire.mjs`） | 用途 |
|---|---|
| `incorporation [州名或ID]` | 省略州时列出本国各州。返回行政力成本 bureaucracyCost、原版进度 progress、剩余时间 timeLeft、已整合 incorporated、整合中 incorporating 和能否开始 canIncorporate。 |
| `incorporate 州名` | 开始整合。已整合或正在整合时返回 changed=false。读回整合中或已完成才确认。 |
| `ownership flanders logging_camp` | 查询已建建筑的总等级、持有人、政府持有等级和私有化许可。owners 中 government 区分政府和私人，私人 country 取持有建筑所在州的所属国。governmentLevels 仅统计本国政府。 |
| `privatize flanders logging_camp [status或on或off]` | 省略或 status 只查询。on 开放出售，off 停止出售。切换许可不能证明已经成交，也不会收回已售等级。 |
| `nationalize flanders logging_camp` | 只预览国有化一级。核对日期、所有权、原版 description 和校验码 stamp。 |
| `nationalize flanders logging_camp <stamp>` | 用预览中的校验码确认一次。重新查询后调用原版一级命令，建筑总等级不变且本国政府持有量恰好增加一级才确认。 |

国有化可能产生财政和外交后果。当前不指定出售方、补偿方式或多级数量。请先关闭私有化许可。说明缺失、原版禁用或没有可收购等级时不提供校验码。说明未明确费用或后果时，先在原版窗口核对，勿猜测。校验码只核对当前回执，同国同日切档后请重新预览。操作超时或回执不完整时先用只读命令复查，勿重复提交。

实局验收时，先对照州面板和建筑所有权面板核实数据。在测试副本中分别验证一次开始整合、打开再关闭私有化、国有化一级，对照持有人、国库和游戏通知。整合开始不代表已经完成。

## 立法妥协与修正案

- 事件选项、批量事件详情与 `eventInfo` 会展开可识别的修正案。原生悬停摘要保留 `amendmentChanges`，未对齐时看 `possibleAmendmentChanges`。仅由提示文字匹配的 `tooltipAmendments` 是候选，不能把同名变体相加。脚本冷却和超时参数不直接解释为效果持续时间。
- `node wire.mjs amendmentInfo amendment_individual_redemption_payments` 离线查定义，区分法律、提案集团、机构和按税档生效的修正。含生效或撤销脚本、未解动态值时标注 partial。数值来自构建时的原版文件，不保证其他模组覆盖后的效果。
- `bill` 中 amendments 对应在审法案。`law tenant_farmers` 中 currentLawEffects 对应 current（该组当前生效的法律），不是假设表决通过后的状态。数量回执缺失或与已识别条目不符时勿当作零。只读诊断，不自动修改或剥离条款。
- 升级须同时更新客户端、效果索引和游戏端模组。退出游戏并备份后在新版源码目录执行 `node build.mjs "游戏安装目录\\game"`，单独刷新索引无法增加游戏端回执。

## 游戏内执政手册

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

## 殖民与海外征服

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

## 和谈与战后复员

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

## 发起外交博弈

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

## 战争与编队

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


## 内战国家与接续

- countries / subjects 额外返回本局对象 objectId。内战双方可以共用国家代码，目录用 ambiguousTag 标记，seek 在 ambiguousTags 列出冲突代码并排除对应候选。不要用冲突代码直接起草条约。旧版无 ID 的重复行仍拒收。
- govern 在本月已有进度、暂缓事件后接续预检失败时，如果现场确认仍暂停且存在计时与事件，则返回事件清单和 pendingTurn。先处理事件，按回执接续，不要重复开始本月。

## 自动回合默认五速

单人局的 API 月度回合启动和暂停后接续时自动切到五速，覆盖 step、finish、auto 和 govern。运行中可手动降速，下次接续恢复五速。无回合计时的普通游戏不改速。暂停时 probe 显示 speed 0。运行中达到五速后 debug.log 记录 VLE_SPEED，不额外调用 API。

## 外交查询与回归验收

- 暂停的单人副本中，设置 VIC3_COUNTRY 后运行 `node verify-diplomacy.mjs`。只读国家目录、附庸、国家集团、12 种无参数条款初筛及分页，最后核实日期、暂停状态和收件箱。失败项集中返回，进程退出码非零。
- `node verify-diplomacy.mjs --preview GBR` 额外预览最多三个支持独立候选，再预览英国军事通行权。请先关闭已有草案。会切换面板、添加和移除可用条款，绝不发送或推进时间。canAdd 为 false 表示初筛误报，记录原因。草案操作失败时停止后续预览，先查 draft status。可省略 GBR 跳过军事通行权。
- `draft close GBR` 仅关闭无附加条件的空白草案。移除条款后须确认空白再关闭。受阻原因合并条款和草案两种原生提示。
- 遇到事件停表后日志丢失起始快照，先查 inbox、处理事件，再按回执使用 finish。不要重新启动同一回合。

## 按条款找国家（0.11.3 修正）

暂停时执行 `node wire.mjs seek 支持独立 5`。也可用英文键，如 `node wire.mjs seek defensive_pact`。默认前 5 个，每次 1–20 个，若回执有 nextOffset，保持暂停，用 `node wire.mjs seek 支持独立 5 5` 跳过前 5 个。每次重新查一次，不随月度自动扫描。

- 支持同盟、防御条约、支持独立、保障独立、外国投资权、军事通行权、过境权、加入国家集团、接纳国家集团使馆、提供使馆、军事援助。前两项双向，其余九项 seek 按对方为来源国初筛。我方提供时请查询草案的 availableOffers。
- 遍历有首都的其他国家，排除已有同方向条款，按条款核对重叠利益、附属国限制、关税同盟或投资地区等条件，再查 CanSignTreatyWith、IsVisible、IsAvailable。支持独立还要求我方为附属国且与候选方无直接宗属关系。checked 是扫描数，unaddressable 是通过初筛但无法按代码起草的数量，total 是可列出的数量。
- 按关系降序，同分优先陆军营数多的国家（投资权用 GDP），再按排名和代码排序。态度供参考。查询不打开面板、不发送条约。acceptance 为 null，只有在草案中才能核实 CanIncludeArticleType 和实际接受分。

## 条约草案与地区利益（部分功能待实局验收）

`node wire.mjs treaties` 列出已生效条约、签约方、约束期剩余天数、是否待起算和条款方向。约束期结束不等于条约失效。同名同双方条约无法区分时停止归组。`interests` 增加 tiers 地区与利益等级对照。实际资格仍以游戏按钮为准。

进入暂停的单人测试副本，确认没有需要保留的草案或未处理弹窗。打开草案会切换游戏界面。以下以向英国寻求支持独立为例，逐步执行，先看上一步回执。

```powershell
node wire.mjs draft open GBR
node wire.mjs draft status GBR
node wire.mjs draft add GBR support_independence
```

- 先看 available 中的 canAdd 和 blocked 中的 reason。未列出的类型可能不可见或数据未取全。取得不到原因时显示 null。
- 空白草案直接添加首项，追加时附最新签名。双边条款可选 alliance、defensive_pact。定向条款可选 support_independence、guarantee_independence、foreign_investment_rights、military_access、transit_rights、join_power_bloc、host_power_bloc_embassy、offer_embassy、military_assistance、take_on_debt。用 draft add 要求对方提供，用 draft offer 由我方提供。核实 articles 中每项的 from 和 to。
- `draft term GBR 10` 调整约束年数，可选 5、10、15、25、50、99。对照 bindingDays、ourCost、acceptance、response、positive、negative 和 limits。acceptance 为游戏分数，不是概率。任何变化都要使用最新 stamp。
- `draft remove GBR <stamp>` 只从当前草案移除所选条款。空白时可执行 `draft close GBR`。禁止对旧签名自动重试。
- 只有明确决定发送时才用 `draft send GBR <stamp>`。该操作会尝试向外国正式提出条约。拒绝附带义务、海军威胁、未知条款、方向不符或发送按钮不可用的草案。attempted 仅表示触发了发送前的回执，不能确认已送达或已签署。须核对游戏通知及 treaties。不要重复发送。govern 和 batch 均不提交条约。

## 外交情报与行动评估（部分功能待实局验收）

先用 `countries` 找目标，再用 `country GBR` 看英国对我方的态度，`actions GBR` 看行动列表。只对感兴趣的行动调用 `action GBR 行动键`。这些查询不会提交外交行动。所有命令在暂停时运行，使用当前国家的 VIC3_COUNTRY。

| node wire.mjs 后的参数 | 说明 |
|---|---|
| influence | 影响力产出、占用和净额。占用按产出减净额推算。月度调查复用该读数，govern 对赤字预警。 |
| countries [数量] [偏移量] | 按排名列国家，含国家代码、威望、GDP、人口、营数和舰船数。默认 12，最多 50。每次都重新枚举世界，按需查询。 |
| subjects [数量] [偏移量] | 本国直属附庸，同时返回类型、独立倾向、每周变化。 |
| interests | 查询本国利益列表中的战略区域、当前利益等级和参与度。地区参与度随外交、军事存在、领土与宣称、经济等因素变化。 |
| country GBR | 指定国家概况，attitudeToUs 是对方对我方的态度。目标须在本地国家目录中且有可定位的首都。 |
| actions GBR | 17 种常用双边行动中可执行或已经生效的项目，另列 blocked 和未取得回执的 missing。 |
| action CHI increase_relations | 查询单项原生命令说明、效果和适用时的接受理由。命令不可用且没有返回原因时不猜测。 |
| damage 国家代码 / stop_damaging 国家代码 | 显式开始或停止破坏关系。执行前后核实目标与状态，不加入自动执政策略。 |

`interests` 保留 active、inactive 和 tiers。involvement 中 current 是当前参与度，target 是目标值，trend 表示变化方向。nextThreshold 是下一等级门槛，gap 是当前差额，targetGap 是目标值还差多少。达到最高等级时三个门槛相关字段为 null。旧模组未返回参与度时 involvement 为 null。列表仅含游戏返回的地区。

原版 1.15.3 中，参与度达到 1000 进入「积极参与」，达到 2500 进入「颇具影响」。发起或加入外交博弈的基础等级门槛是前者，同盟和支持独立是后者。目标值达标不代表当前值已达标。条约还要核对双方利益重叠等条件，最终以原版资格检查为准。

行动列表见 [foreign.mjs](foreign.mjs) 中的 actionNames。active 表示当前已生效，valid 是原生命令能否执行，已生效时该命令可能表示撤销。maintenance 是游戏返回的维持费。acceptanceNoObligation 使用不承诺或调用义务时的原生 yes、maybe、no 判断，unknown 表示未取得判断。条约谈判、结盟和支持独立等不在这 17 个普通行动内。查询不会动用义务或发送邀请。

## 可邀请的鼓动者

- 暂停时使用 `node wire.mjs agitators` 获取剩余空位及当前可邀请的姓名和意识形态。`brief` 和 `politics` 同样附带清单。用游戏流亡者池与邀请按钮的原生条件筛选，不读取特质。
- `govern`、`auto` 正常月结以及独立 `step` 结束时检查变化。首次以当前可邀请者为新增，此后按局、姓名和意识形态去重。失去资格再恢复会重报。多月合并返回仍可邀请的 `newAgitators`，`since` 为首次观察日期，不额外停表。无新增省略字段。回执不完整时保留上次记录。
- 确定要邀请时使用 `node wire.mjs invite "完整姓名" "意识形态"`，需与实时清单完全匹配。执行前复核唯一性和原生条件，执行后检查空位减少且目标不再可选。回执异常先查政治面板，勿重发。`govern apply` 不会自动邀请。
- 需要游戏端同步升级至 0.10.3。关闭游戏后按现有安装方式重新构建，已使用事件追踪的版本执行 `node build.mjs --event-trace`，再重启游戏。

## 季度规划和事件集中处理

新配置默认 `eventPolicy: "immediate"`。已保存的集中处理配置继续生效，但客户端与模组都只允许已核实静态文本的事件暂缓。比利时实局崩溃涉及的三个事件强制即时处理。旧客户端和旧模组需同时更新。

跨存档恢复时先读最新 `recapDue`。若回退日期产生了新 run，分别按旧局末次有效快照、新局首份快照分段复盘，重叠区间以续玩的记载为准。只向 `recap` 提交当前局号和系统给出的起日，不能用新局号读取旧局起点。

政府队列 `top`、`bottom`、`drop` 支持第 1–256 项，仍需完整队列与位置校验。`upgradeUnit` 可使用 `formations` 中的分组序号或唯一的 `groupName`。建筑缺料提醒最多列两种经原版确认的短缺商品，未读到具体商品时保留建筑级提醒。

`node wire.mjs govern` 默认每三个月安排一次规划，按月核查风险。只有确认游戏允许恢复、倒计时充足且通过风险检查的可见弹窗才会暂缓。强制暂停、紧急预警、期限不明或恢复失败仍需立即处理。游戏内部仍按月停表采样。参见 [配置、批量选择与实局验收](GOVERN.md#季度规划与弹窗)。

生成测试版用 `node build.mjs --stage --event-trace`。现有追踪版安装需先退出游戏，再执行 `node build.mjs --event-trace` 并重启加载独立副本。旧版窗口缺少倒计时，客户端会直接上报。

## 日本读档与外交提案回归

新增财政提醒。国库占用比例 `reservePct` 取自游戏的 `GetGoldReserveRatio`。达到 90% 提醒，达到 100% 升级。旧快照缺失该值时不猜测。财政闲置要求本月和上月的观测均为正结余，储备增加且能覆盖 26 周总支出，本周盈余至少为周支出的 5%。两类预警在 `govern` 中独立停表，同级半年内只提醒一次，达到上限可立即升级。不会自动花钱或改变税率。

本版从进图后的 HUD 初始化 OGAS 检测，日志中 `VLE-PM-SESSION` 表示开始检测，`VLE-OGAS` 表示执行了配置。应在已存在的日本副本上重新加载，交叉核对 `probe`、管理日志、分组和跨月实际变化。旧版只有新战役首次进入时才会启动检测。

提案控件单独置于原生 `topfrontend.gui`，缺少计数时 `proposalCount` 为 null，其他外交数据仍可读。需检查其他覆盖同名 GUI 的模组兼容性。PowerShell 可用 `node wire.mjs batch "@batch.json"` 读取 UTF-8 JSON 动作数组，也可用 `batch -` 从标准输入读取。

## 自动分配生产方式管理

启动单人游戏或读档后，运行 `node wire.mjs probe` 或 `node wire.mjs ogas status`。以本次游戏回执中的 `pmManager` 和 `pmAdvice` 为准。`brief` 和 `govern` 同步提示。刚载入时 HUD 尚未就绪，先以进图后的实时回执为准。

- **OGAS** 由创意工坊 3092955121 每月调节生产方式，启用劳动力平衡。AI 跳过日常调节，仍可应对严重短缺。已有部分分组配置时保留原选择。全部关闭时启用本机版本的 71 个分组，使用舒缓档 1.50。
- **AI** 无 OGAS、未匹配管理日志、旧版回执或管理器未运行时，由 AI 按需使用 `methods`、`pm` 和 `switch`。

游戏端只在启动后的前 7 个游戏日内尝试接管。首次使用且没有检测到既有 OGAS 设置时，可调用其原生初始化决议创建管理日志。已有配置时不会调用重置决议。不主动开启自动建设。关闭 OGAS 后读档会清除上次的接管标志，无需重新构建。

## 回执核验

本版以 `node build.mjs --stage` 生成独立标准版。安装时在游戏关闭且通道空闲后运行 `node build.mjs`，重启游戏使日志定位与精度修复生效。

- 原生事件说明旁保留 `riskEffects` 与 `hiddenEffects`，候选效果带 `possible` 前缀。单选仍检查风险，有高危或未核实提示时须明确指定序号。长列表按 `page.next` 续读。
- `journalClick` 核对条目身份、位置和按钮，日志进度保留五位小数再换算。外交提案未清空时 `govern` 持续停表。同一国家多份提案时拒绝自动回复。
- `research` 默认验证原科研队列，已切换但恢复失败会返回 `partial`、`expectedQueue` 和 `missingQueue`。缺失列表为 null 表示状态未知，先查 `researchQueue`。显式 `--clear-queue` 可跳过保留。
- `select --continue` 接续后读取实时计时和弹窗。复查失败时返回 `pendingTurn: null`，请先查询 `probe`。

## 原生渲染精简输出、通用日志按钮、外交提案与低消耗巡检

在 0.9.8 基础上进一步减少模型 Token 消耗并补齐实时交互闭环：

| 命令或能力 | 作用 |
|---|---|
| `node wire.mjs options [事件ID]` / `select ... --continue` | 清洗 `\x16...!` 图标控制符，并尝试导出游戏原生 `EventWindow.GetTitle` / `GetDescription`。成功取得原生 `tooltip` 时，默认摘要省略重复的 `effects` AST 与 `hints`（只保留 `hiddenEffects` 隐藏后果与高危警告，可用 `options <事件ID> <序号> 0` 或 `eventInfo` 按需分页看脚本明细），并取消已被游戏算完的常规条件 `uncertain` 警示；仅 1 个可用选项的强制事件标为 `forcedSingle: true`，可明确执行 `select <ID> 1`。动态文本会按现场唯一序号和数量核验，危险默认项仍被拦截。`select` 支持追加 `--continue`，若选完无新弹窗且原回合仍在运行则顺手接续完成当月。 |
| `node wire.mjs journal [条目]` / `journalClick <条目> <按钮>` | 取消已确认无效的 `journal_entry_age` 假推算，改为在暂停查询时通过 `AccessPlayer.AccessActiveJournalEntries` 直接读取任意日志的实时标题、`GetTimeoutTooltip`、状态/目标进度（如天保危机目标描述）和可用脚本按钮，并可用 `journalClick` 按按钮名称或序号安全点击（含确认回读）。 |
| `node wire.mjs proposals` / `proposal <序号> <accept\|decline>` | 读取 `TopFrontend.AccessProposals` 中待回应的外交要求/协议/条约提案（含 `Proposal.GetDiplomaticDemand` 的说明与接受/拒绝效果），支持直接接受或拒绝并确认移除；`diplomacy`/`alerts`/`govern` 同步对 `proposalCount > 0` 停表预警。 |
| `node wire.mjs govern` / `brief` | `census` 轻量附带权威力净额与科研队列数量，在本地零 Token 完成全维度巡检，返回紧凑字段（`admin`、`authority`、`bill`、`research` 排队余量、`journal`）及 `nudges`（仅在权威/行政闲置、无在审法案、科研队列空、待回应提案、无大学、高失业或低基建时提醒）。遇单个待决弹窗停表时直接附带精简 `eventDetail`，遇闪现事件即时返回 `transientEvent`。 |
| `node wire.mjs research` / `expand` / `top` / `law` / `decrees` / `batch` / `lock recover` | `research <科技>` 默认先读取并保留原科研队列中的其他排队项（加 `--clear-queue` 可不保留）；`expand` 部分成功后在错误回执及 `batch` 中附带 `added`/`requested`/`partial: true` 结构化信息；`top`/`bottom`/`drop` 仅返回 `{changed, item, queueCount}` 轻量回执；`law`/`decrees` CLI 默认精简大表（加 `--full` 看全量）；`batch` 扩展支持 `decree`、`institution`、`subsidize`、`journalClick`、`proposal`、`recruit`、`upgradeUnit`、`downsize`；`lock recover <nonce> --reset-channels` 支持在确认旧进程已死后一键复位残留非 `idle` 通道再清锁。 |
| `node wire.mjs formations` / `recruit ... conscript` / `upgradeUnit` | `formations` 额外返回陆军 `maxConscripts` 及各分组当前兵种（`unitType`）、可升级标志（`canUpgrade`）、已编征召兵数（`expectedConscripts`）和可征召标志（`canRecruitConscript`）；`recruit <军团> <分组> <州> conscript` 可按州增编征召兵并核对 `expectedConscripts`；`upgradeUnit <军团> <分组>` 可一键升级该分组兵种。 |

## 全量事件效果、原生说明、外交附庸、单建筑补贴与请愿控制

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


## 机构行政成本

重新加载 0.9.7 后，`node wire.mjs institutions` 增加全国投入总等级 `totalLevels`、每级基础行政成本 `baseCostPerLevel`、当前机构总成本 `totalCost` 和额外投入一个基础等级后的预计行政净额 `netAfterBaseLevelEstimate`。成本用正数表示。调整期间总投入可出现小数。估算未考虑特定机构的单独修正，能否调整以游戏返回的 `allowed` 为准。0.9.6 旧回执不补造成本。


| 日期 | 行政净额 | 每级基础成本 | 增加一级后预计净额 | 游戏回执 |
|---|---:|---:|---:|---|
| 1856 年 3 月 3 日 | 195.24457 | 196 | −0.75543 | `allowed: []`，升至 2 级被拦截 |
| 1852 年 3 月 3 日 | 358.17648 | 193 | +165.17648 | `allowed: [2]`，设定目标后重复提交未重发，停止后恢复原值 |

1856 年的基础成本实测为 196，修正了此前“每级超过 200”的推测。预计余额为负与游戏禁用升级的结果一致，未直接读取原生悬停提示。1852 年验证到设定目标和停止调整，未推进至升级完成。

## 州法令、机构与回合恢复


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

## 回合恢复和日志条目

| 查询或操作 | 行为 |
|---|---|
| `node wire.mjs journal` | 在暂停状态导出当前国家快照，返回 active 标题与 entries 详情。限时条目有读数时提供 daysLeft。 |
| `node api.mjs journal` | 读取日志。若全部轮转文件中都没有快照，允许回退到最近同国历史，标注 cached、source、run 和快照日期。缓存不能证明当前回合已结束。 |
| `node wire.mjs economy`、`report`、`node api.mjs summary` | 新版快照提供 literacyPct（已整合地区识字率，单位为百分比）。旧快照不补零。 |
| `alerts`、`auto` | 保存新增日志条目预警，反复查看 economy、journal 或 alerts 不清除预警。auto 首次报告后才确认送达，条目已消失时撤销提醒。 |

政变条目 je_ip4_coup 提供发起人、领袖状态、进度与剩余天数。进度条满值 120，总时限 730 游戏日。success 和 failure 为原版规则说明，实际变法取决于当局条件。缺失的发起人和进度分别标为 unknown 和 null。其余日志条目暂不通用解析复杂的完成条件。新版游戏绑定待实局核验。

跨进程接续会在暂停后读取实时 inbox。status 为 event 时先处理弹窗，interrupted 时按 next 核对。仅当同国同日存在完整 end 快照、无待处理弹窗且计时器清除时，finish 才返回 ended。读日志会检查 debug.log 和最多五份连续归档。缺少可验证的回执时停止，不重复提交操作。原版事件的本地化日志仍可能刷屏。

## 月度回合

按游戏历计算到下月同日的天数，由原生计时器安排隐藏事件。二月固定 28 天，1836 至 1936 年遇到下月没有相应日期时取下月末日。后续回合从实际起点重新计时。普通事件仍可提前暂停。旧存档已经安排的计时器会先走完原回合。选择事件后先清理 inbox，再按 next 接续。接续不重新计时。step 默认等待 90 秒，auto 每轮等待 120 秒，超时后再只读等待 8 秒。冷读档的 finish 等待 90 秒。

## 定向修订

政府页改用 interest_groups 标签。formations 按分组分别返回位置、数量和可增编状态，缺失的计数为 null。queue 与 privateQueue 新增 progressSource 区分单项进度 item 和建筑级备用读数 building。逐项读取保留五位小数，只有正在施工且在该队列中唯一的项目可以使用建筑级备用进度。研究队列总数包含在研科技。已完成科技的剩余时间归零。农业预警可识别 相邻两个月度回合或旧版 28 天内先减地、后增失业的情况。冷读档缺起点时按 select 的 next 提示使用 finish。

## 本地预览版


国家默认 BEL。朝鲜实局请在 PowerShell 当前会话设置 `$env:VIC3_COUNTRY='KOR'`，先用 `node wire.mjs probe` 核对。运行 `node wire.mjs auto 4 core` 可减少非关键消费品与短暂缺料导致的停表。

## 经营分析与自动推进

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


### 新增操作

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
