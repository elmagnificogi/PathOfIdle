# 放置之路 · 百科

从游戏内部表抽出的**只读数据副本**，用来做可搜索百科页面。不修改游戏本体。

当前数据版本：**1.0.6**（改版本号：`tools/build-page.js` 里的 `GAME_VERSION`）。

## 怎么用

浏览器打开 `index.html`，或双击 `release.bat` / 运行 `node tools/release.js` 打出可拷到其它电脑的 zip。

页面 Tab：综合搜索 / 装备图画廊 / 装备 / 技能 / 天赋 / 属性；**常识手册**是独立页 `basics.html`（百科页头和 Tab 栏都有入口）。  
综合搜索只覆盖装备、职业技能、天赋。

---

## 游戏更新后怎么刷数据

表数据**不在独立 JSON 里**，而是编进 `GameAssembly.dll` 的 `TXxx$$create`。流程是：反编译 IL2CPP → 反汇编 `$$create` → 模拟 setter / 直接写字段 → 写出 `extracted/*.json` → `build-page.js` 生成页面。

### 0. 环境

- Node.js（建议 18+）
- 在 `tools/` 下：`npm install`（`iced-x86`、`pngjs`、`unityfs-js`）
- 游戏目录（本仓库的上一级）：`GameAssembly.dll`、`PathOfIdle_Data/il2cpp_data/Metadata/global-metadata.dat`

### 1. 重新 dump IL2CPP

用 `tools/Il2CppDumper/Il2CppDumper.exe`：

1. 选 `GameAssembly.dll`
2. 选 `PathOfIdle_Data/il2cpp_data/Metadata/global-metadata.dat`
3. 输出到 `raw/il2cpp-dump/`

抽表脚本依赖其中的：

- `dump.cs` — 类字段偏移、setter RVA
- `script.json` — `ScriptMethod`（`TXxx$$create` 地址）、`ScriptString`、`ScriptMetadata`（`Field$<PrivateImplementationDetails>` 的 SHA256 字段）

### 2. 校准每次更新几乎都会变的常量

多个 extract 脚本里写死了同一批地址，对不上就会抽空表或抽脏。重点：

| 常量 | 现在（1.0.6） | 怎么重新找 |
|---|---|---|
| `IMAGE_BASE` | `0x180000000` | PE 可选头 ImageBase，一般不变 |
| `IL2CPP_DELTA` | `0x1600` | RVA 与文件偏移之差；`extract-mastery.js` 里有按节表换算的 `vaOff` |
| `DATA_OFF` / `DATA_SIZE` | `8678224` / `623292` | `global-metadata.dat` 里 field default value 数据区。可跑 `node inspect-meta-header.js` 看 header pair |
| `CTOR` / `ARRAY_NEW` / `STELEM` / `INIT_ARRAY` / `ARRAY_CREATE` / `ARRAY2_SET` / `DICT_ADDS` | 见各脚本顶部 | 在新 `script.json` 里搜 `RuntimeHelpers.InitializeArray`、`il2cpp_array_new`、Dictionary.set_Item 等；或对比 `TAffix$$create` 里最高频 call |
| 图标 bundle 文件名 | `sprite_assets_all_<hash>.bundle` | `PathOfIdle_Data/StreamingAssets/aa/StandaloneWindows64/` 下 hash 会变 |
| Unity 版本 | `2022.3.59f1` | 图标脚本 `unityRevision`；游戏更新 Unity 时要改 |

字符串很多是 metadata token：`usage = tok>>29`，StringLiteral 的 usage=5，index=`(tok & 0x1FFFFFFF)>>1`。  
不少表是**直接写字段**而不是走 setter；只认 setter 的脚本（如早期 `extract-v2.js`）会对 TEquipQuality / TEquipSets / TTalent 抽成 1 条。

### 3. 抽表（按顺序）

都在 `tools/` 下执行。输出到 `extracted/`。

```text
# 基础大表（词缀、属性、装备底表、多语言等）
node extract-v2.js

# 能力全文（TAbility）；也可指定表名：node extract-v3.js TAbility
node extract-v3.js

# 职业技能（含 TSkillLevel.attrArr 的 SHA256 blob）
# TSkill / TSkillTag / TSkillInfo 的 $$create 要用 dump.cs RVA（script.json 常指错）
# 技能标签 tagArr 很多走 InitializeArray（0x1822A1820），不是逐条 stelem
node extract-skill.js

# 天赋节点 + TTalent 短名/职业/图标；套装名与 2/4 件效果；TVersion
node extract-mastery.js

# 装备完整字段（setsId、baseAffix、uniqueSkillAffix…）
# extract-v2 的 TEquip 往往缺直接写的字段，用这个覆盖
node extract-equip-restore.js

# 传说/神话固定传说词缀槽 legendAffixArr（SHA256 对 metadata blob）
# 依赖已有 TEquip.json + TAffix.json
node extract-legend-sha256.js

# 游戏内手册 25 词条（TManualKey.create 用 dump.cs RVA 0xC61450；字符串是 mov rdx,[rel]）
node _extract-manual.js

# 品质名与颜色：不要跑 extract-equip-quality3（会抽脏）。颜色几乎不变，沿用 extracted/TEquipQuality.json。
```

`InitializeArray` 在新包是 `mov rdx,[tokenSlot]`（usage=4 的 FieldRef token），不是 `lea` 到 `Field$`。`meta-init.js` 把 token 映射到 `<PrivateImplementationDetails>` 字段名（SHA256），再在 metadata 数据区找 blob。

`TMastery` / `TTalent` / `TEquipSets` 的 `$$create` 要用 **dump.cs 的 RVA**，不要用 `script.json` 的 Address（经常指到上一个函数尾巴）。`extract-mastery.js` 已按 dump.cs 取入口和长度。`extract-skill.js` 不要抽 TMastery（会覆盖天赋表）。

抽完后建议核对条数（1.0.6 参考）：

- `TAffix` 637
- `TEquip` 313（独特 34；有传说槽的 133 都应有 `legendAffixArr`）
- `TSkillInfo` 约 161（页面会再滤掉怪物/召唤物）
- `TSkillLevel` 1226，其中 1087 条有 `attrArr`
- `TMastery` 72 + `TTalent` 162 → 页面 72 个天赋节点（6×12）
- `TEquipSets` 18 / `TEquipSetsEffect` 36
- `TAttr` 256
- `TAbility` 满级描述给天赋 effectType=3 用

天赋名称、职业、序号**以 TTalent 为准**（TMastery 的 job/index 曾被 RSP 写脏）。

### 4. 图标

bundle 路径在 `extract-*-icons.mjs` 顶部，hash 变了要改。文件在：

`PathOfIdle_Data/StreamingAssets/aa/StandaloneWindows64/sprite_assets_all_<hash>.bundle`

```text
node extract-icons.mjs            # → icons/equip/   （equip_*.png）
node extract-ability-icons.mjs    # → icons/ability/ （ability_*.png，状态能力）
node extract-talent-icons.mjs     # → icons/talent/  （talent_*.png，天赋 + 职业技能）
# 不要跑 flip-icons.js：unityfs-js 导出已是正向，再翻会上下颠倒
```

**技能图标怎么来的（没有独立 skill_ 图集）：**

游戏技能栏用的就是技能树节点图。`TTalent` 里 `type=1` 是职业技能节点，`icon` 字段形如 `talent_101101`；`type=2` 才是天赋/专精。精灵名就在同一个 `sprite_assets_all_*.bundle` 里，前缀 `talent_`（约 162 张 = 90 技能节点 + 72 天赋）。

页面把 `TSkillInfo.id` 对齐到 `TTalent.skillId`：`skillId = floor(infoId / 10)`（例如英勇一击 `11011` → `1101` → `talent_101101`）。不要只用中文名对，表里会有改名（如天赋仍叫「野猪伙伴」、技能已是「棕熊伙伴」）。

确认 bundle 里有没有新前缀：用 unityfs-js 扫 sprite 名；历史上没有 `skill_*`，`jineng_*` 只是技能界面边框。

### 5. 生成页面 / 打包

```text
# 只生成本地 index.html + basics.html
node build-page.js

# 重建页面 + 打 zip（推荐每次发布）
node release.js
# 或仓库根目录双击 release.bat
```

zip 在 `dist/放置之路百科_<版本>.zip`，另有一份不带版本号的 `dist/放置之路百科.zip`。  
解压后 `index.html` 必须和 `icons/` 放在同一层。

页面消费的 JSON 只来自 `extracted/`；`data/wiki-data.json` 是 build 顺带写出的整包缓存。

---

## 脚本分工（稳定 vs 实验）

**更新数据请只用上面第 3～5 步。** 下面这些是当时为了对齐字段、找 blob、对照汇编留下的一次性工具，不要当流水线：

- `dump-*.js` / `trace-*.js` / `find-*.js` / `collect-empty-idxs.js` / `resolve-*.js`
- `extract-legend-all.js`、`extract-legend-init-scan.js`、`extract-legend-affix-arr.js`（已被 `extract-legend-sha256.js` 替代）
- `extract-equip-full.js`、`extract-equip-quality.js`、`extract-equip-quality2.js`（已被 restore / quality3 替代）
- `extract-tables.js`（更早的硬编码 layout）

## 页面数据怎么拼

`build-page.js` 读 `extracted/` 后的要点：

- 装备：`TEquip` + `TAffix` + `TEquipSets`/`TEquipSetsEffect`；品质色来自 `TEquipQuality`
- 技能：`TSkill` + `TSkillInfo` + `TSkillLevel` + `TSkillExplain`；标签来自 `TSkillTag`（`TSkillInfo.tagArr`）；图标来自 `TTalent.type=1.icon`（`icons/talent/`）
- 天赋：`TMastery.affixArr` + `TTalent`（名/职业/序号/图标）；`effectType===3` 用 `TAbility` 满级全文
- 不要用 TMastery 覆盖 TTalent 的 job/index/名称

## 目录

```text
AffixDB/
  index.html          生成物，直接打开
  basics.html         常识手册（游戏内手册 + 组 Build 硬规则）
  extracted/          抽表 JSON
  icons/              装备 / 天赋（兼技能） / 能力图标
  tools/              抽表、建页、发布脚本
  raw/il2cpp-dump/    Il2CppDumper 输出
  dist/               release.js 打包结果（可再生成，不入库）
  release.bat         调用 tools/release.js
```
