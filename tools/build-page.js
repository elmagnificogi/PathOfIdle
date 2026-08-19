const fs = require('fs');
const path = require('path');
const ROOT = 'D:/Steam/steamapps/common/PathOfIdle/AffixDB';
const GAME_VERSION = '1.0.6';
const EX = path.join(ROOT, 'extracted');
function load(n) {
  return JSON.parse(fs.readFileSync(path.join(EX, n + '.json'), 'utf8'));
}

const TYPE_NAME = {
  1: '装备',
  2: '符文',
  3: '其它',
  5: '天赋',
  7: '神塔',
  8: '异界',
  9: '其它',
};
const QUALITY_NAME = {
  0: '—',
  2: '精良',
  3: '稀有',
  4: '传说',
  7: '符文之语',
};
const EFFECT_NAME = {
  1: '属性',
  3: '获得能力',
  4: '技能变体',
  100: '符文之语',
};
const PART_NAME = { 1: '武器', 2: '项链', 3: '戒指', 4: '头盔', 5: '胸甲', 6: '手套', 7: '靴子' };
// EItemQualityType + TEquipQuality 游戏内颜色（equipNameColor / equipRectColor / equipBackColor）
const QUALITY_BASE = {
  1: '普通',
  2: '精良',
  3: '稀有',
  4: '传说',
  5: '神话',
  6: '套装',
  7: '魔法',
  8: '独特',
};
const qualityRows = load('TEquipQuality').filter((x) => x && x.id);
const QUALITY_COLOR = {};
for (const q of qualityRows) {
  QUALITY_COLOR[q.id] = {
    name: q._name || QUALITY_BASE[q.id],
    nameColor: q.equipNameColor || '#A4A3A0',
    rectColor: q.equipRectColor || '#606160',
    backColor: q.equipBackColor || '#171717',
  };
}
function qualityMeta(id) {
  const c = QUALITY_COLOR[id];
  return {
    qualityName: (c && c.name) || QUALITY_BASE[id] || String(id || ''),
    nameColor: (c && c.nameColor) || '',
    rectColor: (c && c.rectColor) || '',
    backColor: (c && c.backColor) || '',
  };
}

const ICON_EQUIP = path.join(ROOT, 'icons', 'equip');
const ICON_ABILITY = path.join(ROOT, 'icons', 'ability');
const ICON_TALENT = path.join(ROOT, 'icons', 'talent');
function equipIconSrc(icon) {
  if (!icon) return '';
  const file = path.join(ICON_EQUIP, icon + '.png');
  return fs.existsSync(file) ? 'icons/equip/' + icon + '.png' : '';
}
function abilityIconSrc(icon) {
  if (!icon) return '';
  const file = path.join(ICON_ABILITY, icon + '.png');
  return fs.existsSync(file) ? 'icons/ability/' + icon + '.png' : '';
}
function talentIconSrc(icon) {
  if (!icon) return '';
  const file = path.join(ICON_TALENT, icon + '.png');
  if (fs.existsSync(file)) return 'icons/talent/' + icon + '.png';
  return abilityIconSrc(icon);
}
/** 「2层重伤」→「重伤」；「免疫重伤」保持 */
function cleanStatusName(des) {
  const s = String(des || '').trim();
  if (!s) return '';
  const m = s.match(/^(?:\d+层)?(.+)$/);
  return (m ? m[1] : s).trim();
}

/** 去掉游戏富文本标签，得到可读正文 */
function stripRichText(s) {
  return String(s || '')
    .replace(/<color\s*=\s*[^>]*>/gi, '')
    .replace(/<\/color>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 从描述生成标题（表内几乎无 _name；游戏 UI 就是用描述当名字） */
function abilityTitleFromDes(des, maxLen) {
  maxLen = maxLen || 48;
  const s = stripRichText(des);
  if (!s) return '';
  return s.length > maxLen ? s.slice(0, maxLen) + '…' : s;
}

/** 游戏内短名：发射震波 / 引发震地 / 召唤炎魔 */
function pickAbilityShortName(des) {
  const s = stripRichText(des);
  if (!s) return '';
  const m = s.match(/(?:发射|引发|召唤)([\u4e00-\u9fff]{2,8}?)(?=对|造成|，|。|$)/);
  return m ? m[1] : '';
}

function firstClause(des) {
  const s = stripRichText(des);
  if (!s) return '';
  const clause = s.split(/[，。；]/)[0] || '';
  return clause.length > 0 && clause.length <= 12 ? clause : '';
}

function compactTitle(des, maxLen) {
  maxLen = maxLen || 16;
  const s = stripRichText(des);
  if (!s) return '';
  if (s.length <= maxLen) return s;
  const clause = s.split(/[，。；]/)[0] || '';
  if (clause && clause.length <= maxLen) return clause;
  return s.slice(0, maxLen) + '…';
}

const attrs = load('TAttr');
const attrName = {};
for (const a of attrs) if (a.id) attrName[a.id] = a.showName || a._name;

function attrLabel(params) {
  if (!params || !params.length) return '';
  return params.map((id) => attrName[id] || ('属性' + id)).join('、');
}

const affixRaw = load('TAffix').filter((x) => x && x._des);
const affixById = Object.fromEntries(affixRaw.map((x) => [x.id, x]));

const abilities = load('TAbility')
  .filter((x) => x && x._des)
  .map((x) => {
    const rawDes = x._des || '';
    const des = stripRichText(rawDes);
    return {
      id: x.id,
      name: (x._name || '').trim(),
      des,
      rawDes,
      type: x.type || 0,
      index: x.index || 0,
      level: x.level || 0,
      duration: x.duration,
      stack: x.stack,
      icon: x.icon || '',
      resultArr: x.resultArr || [],
    };
  });
const abilityById = Object.fromEntries(abilities.map((x) => [x.id, x]));

/** 词缀旁小标签：layer=异常/强化层数，overlay=限时增益各自计时 */
function grantedAbilities(ab) {
  const out = [];
  const arr = (ab && ab.resultArr) || [];
  for (let i = 0; i + 1 < arr.length; i += 2) {
    const kind = arr[i];
    const payload = arr[i + 1];
    if ((kind === 1 || kind === 602) && payload > 100 && abilityById[payload]) {
      out.push(abilityById[payload]);
    }
  }
  return out;
}
function stackTagFromSelf(ab) {
  if (!ab) return '';
  if (/固定/.test(ab.des || '')) return '';
  if ((ab.type === 3 || ab.type === 4) && ab.duration > 0) return 'layer';
  if ((ab.type === 1 || ab.type === 2) && ab.duration > 0) return 'overlay';
  return '';
}
function stackTagFromAbility(ab) {
  if (!ab) return '';
  const granted = grantedAbilities(ab);
  let layer = false;
  let overlay = false;
  for (const g of granted) {
    const t = stackTagFromSelf(g);
    if (t === 'layer') layer = true;
    if (t === 'overlay') overlay = true;
  }
  if (layer) return 'layer';
  if (overlay) return 'overlay';
  return stackTagFromSelf(ab);
}
function stackTagFromDes(des) {
  const s = String(des || '');
  if (/至少拥有|最大层数|不会超过|不超过|固定获得/.test(s)) return '';
  if (/每层/.test(s) && !/(施加|获得|加上|附加).{0,8}层/.test(s)) return '';
  if (/(施加|获得|加上|附加)[^。]{0,10}\d+\s*层/.test(s)) return 'layer';
  if (/\d+层(碎甲|缓速|战意|迅捷|坚毅|重伤|破盾)/.test(s) && !/至少/.test(s)) return 'layer';
  if (/持续\s*\d+\s*秒/.test(s) && /(提升|降低)/.test(s)) return 'overlay';
  return '';
}
function classifyStackTag(abilityId, des) {
  const ab = abilityId ? abilityById[abilityId] : null;
  return stackTagFromAbility(ab) || stackTagFromDes(des) || '';
}
function stackTagSearchWords(tag) {
  if (tag === 'layer') return '可叠层 叠层 堆叠';
  if (tag === 'overlay') return '可叠加 叠加 堆叠';
  return '';
}

/** 获得能力类词缀：abilityId → 词缀正文（比 TAbility._name 更接近游戏展示） */
const affixDesByAbilityId = {};
const affixMetaByAbilityId = {};
const grantedAbilityIds = new Set();
for (const x of affixRaw) {
  if (x.effectType !== 3 || !x.effectParam || !x.effectParam[0] || !x._des) continue;
  const aid = x.effectParam[0];
  grantedAbilityIds.add(aid);
  if (!affixDesByAbilityId[aid]) {
    affixDesByAbilityId[aid] = stripRichText(x._des);
    affixMetaByAbilityId[aid] = { id: x.id, type: x.type, typeName: TYPE_NAME[x.type] || String(x.type) };
  }
}

const affixes = affixRaw.map((x) => {
  const abilityId = x.effectType === 3 && x.effectParam && x.effectParam[0] ? x.effectParam[0] : 0;
  const ability = abilityId ? abilityById[abilityId] : null;
  const des = stripRichText(x._des);
  return {
    id: x.id,
    type: x.type,
    typeName: TYPE_NAME[x.type] || String(x.type),
    quality: x.quality,
    qualityName: QUALITY_NAME[x.quality] || String(x.quality),
    effectType: x.effectType,
    effectName: EFFECT_NAME[x.effectType] || String(x.effectType),
    attrs: attrLabel(x.effectParam),
    param: x.effectParam || [],
    des,
    abilityId,
    abilityDes: ability ? ability.des : '',
    abilityName: ability ? (ability.name || ability.des) : '',
    specialType: x.specialType || 0,
    weight: x.weight || 0,
    minType: x.minType || 0,
    index: x.index || 0,
    stackTag: classifyStackTag(abilityId, des),
    // 完整可读描述：优先词缀自身文案；若是获得能力则附上能力全文
    fullDes: ability && ability.des && ability.des !== des
      ? des + '\n' + ability.des
      : des,
  };
});

const JOB_NAME = { 0: '通用', 1: '战士', 2: '猎人', 3: '法师', 4: '神官', 5: '佣兵', 6: '祭司' };
const SKILL_TAG_NAME = Object.fromEntries(
  load('TSkillTag')
    .filter((x) => x && x.id && x._name)
    .map((x) => [x.id, x._name]),
);
const WEAPON_NAME = { 1: '单手锤', 2: '单手斧', 3: '单手剑', 4: '弓', 5: '长杖', 6: '法典' };

const talentRows = load('TTalent').filter((x) => x && x.id);
const talentByMasteryId = {};
const talentBySkillId = {};
const talentSkillByName = {};
for (const t of talentRows) {
  if (t.type === 2 && t.masteryId) talentByMasteryId[t.masteryId] = t;
  if (t.type === 1 && t.skillId) {
    talentBySkillId[t.skillId] = t;
    if (t.name) talentSkillByName[t.name] = t;
  }
}
function skillTalentRow(infoId, name) {
  const byId = talentBySkillId[Math.floor(Number(infoId) / 10)];
  if (byId) return byId;
  const n = String(name || '');
  return talentSkillByName[n] || talentSkillByName[n.replace(/-改$/, '')] || null;
}

const explainById = Object.fromEntries(
  load('TSkillExplain').filter((x) => x && x.id).map((x) => [x.id, x]),
);
const skillRows = load('TSkill').filter((x) => x && (x.infoId || x.variantlInfoId));
const skillRowByInfoId = {};
for (const row of skillRows) {
  if (row.infoId) skillRowByInfoId[row.infoId] = row;
  if (row.variantlInfoId && !skillRowByInfoId[row.variantlInfoId]) {
    skillRowByInfoId[row.variantlInfoId] = row;
  }
}
const skillLevels = load('TSkillLevel').filter((x) => x && x.id);
const skillLevelsByBase = new Map();
for (const lv of skillLevels) {
  const base = Math.floor(lv.id / 100) * 100 + 1;
  if (!skillLevelsByBase.has(base)) skillLevelsByBase.set(base, []);
  skillLevelsByBase.get(base).push(lv);
}
for (const arr of skillLevelsByBase.values()) arr.sort((a, b) => (a.level || 0) - (b.level || 0));

function formatSkillExplain(e) {
  if (!e) return '';
  let s = stripRichText(e._des || '');
  const extra = stripRichText(e._explain || '');
  if (!s) return extra;
  if (s === '{0}：{1}') return extra ? extra : '技能伤害（随人物面板变化）';
  s = s.replace(/：\{0\}$/, '').replace(/\{0\}提升：\{1\}%/g, '效果提升').replace(/\{[0-9]+\}/g, '').replace(/：$/, '').trim();
  return extra ? s + extra : s;
}

function skillStatLines(levelId) {
  const rows = skillLevelsByBase.get(levelId) || [];
  const top = rows[rows.length - 1];
  if (!top || !top.attrArr) return { maxLevel: 0, stats: [] };
  const stats = [];
  const arr = top.attrArr;
  for (let i = 0; i + 1 < arr.length; i += 2) {
    const aid = arr[i];
    const val = arr[i + 1];
    if (!val) continue;
    const name = attrName[aid] || '';
    if (!name) continue;
    if (name === '冷却时间') stats.push({ name, text: name + ' ' + Number(val) + ' 秒（表内基础值）' });
    else if (name === '魔力消耗' || name === '生命消耗') stats.push({ name, text: name + ' ' + Math.abs(Number(val)) + '%（表内基础值）' });
    else stats.push({ name, text: name + ' ' + val });
  }
  return { maxLevel: top.level || rows.length, stats };
}

const skills = load('TSkillInfo')
  .filter((x) => x && x.name)
  .filter((x) => {
    const n = x.name;
    if (n.includes('（') || n.includes('【')) return false;
    if (x.id >= 20000 && x.id < 21000) return false;
    return x.id >= 11000;
  })
  .map((x) => {
    const row = skillRowByInfoId[x.id] || {};
    const tagNames = [...new Set((x.tagArr || []).map((id) => SKILL_TAG_NAME[id]).filter(Boolean))];
    const weapons = (row.weaponArr || []).map((id) => WEAPON_NAME[id] || ('武器' + id));
    const explains = (x.infoArr || []).map((id) => formatSkillExplain(explainById[id])).filter(Boolean);
    const { maxLevel, stats } = skillStatLines(x.levelId);
    const talent = skillTalentRow(x.id, x.name);
    const icon = (talent && talent.icon) || '';
    const jobId = (talent && talent.jobId) || 0;
    const jobName = JOB_NAME[jobId] || '';
    const lines = [];
    if (weapons.length) lines.push('需求武器：' + weapons.join('/'));
    if (row.castDis) lines.push('释放距离：' + Number(row.castDis).toFixed(2) + ' 米');
    for (const st of stats) lines.push(st.text);
    const des = stripRichText(x._des || '');
    return {
      id: x.id,
      skillId: row.id || 0,
      name: x.name,
      des,
      tags: tagNames,
      jobName,
      jobId,
      weapons,
      castDis: row.castDis || 0,
      maxLevel,
      stats,
      explains,
      lines,
      variant: /改$/.test(x.name) || x.name.includes('-改'),
      icon,
      iconSrc: talentIconSrc(icon),
      searchText: [x.name, des, jobName, tagNames.join(' '), weapons.join(' '), explains.join(' '), lines.join(' ')].join('\n'),
    };
  });
{
  const jobByName = {};
  for (const s of skills) {
    if (s.jobName && !s.variant) jobByName[s.name] = s.jobName;
  }
  for (const s of skills) {
    if (s.jobName) continue;
    const base = s.name.replace(/-改$/, '');
    const job = jobByName[base] || jobByName[s.name];
    if (job) {
      s.jobName = job;
      s.searchText += '\n' + job;
    }
  }
}

/** 装备预览用词缀满级：TEquipLevel.affixMaxLevel 最高为 9 */
const EQUIP_AFFIX_MAX_LEVEL = 9;

function affixSignPrefix(a) {
  let plus = a.signType === 1;
  if (a.reverseSign) plus = !plus;
  return plus ? '+' : '-';
}

function affixNumericValue(a, level, rate) {
  const lr = a.levelRate || [];
  const lv = Number(level) || 0;
  const raw = (lr[0] || 0) * lv * lv + (lr[1] || 0) * lv + (lr[2] || 0);
  const r = rate == null ? 1 : Number(rate);
  return Math.round(Math.round(raw) * r);
}

function formatEquipAffixDes(a, value) {
  let des = stripRichText(a._des || '');
  if (!des) return '';
  if (des.indexOf('{0}') < 0 && des.indexOf('{1}') < 0) return des;
  const n = String(value);
  if (a.desType === 4 || (des.indexOf('{0}') >= 0 && des.indexOf('{1}') < 0)) {
    return des.split('{0}').join(n);
  }
  return des.split('{0}').join(affixSignPrefix(a)).split('{1}').join(n);
}

function resolveAffixLine(affixId, extra) {
  const a = affixById[affixId];
  if (!a) return null;
  const abilityId = a.effectType === 3 && a.effectParam && a.effectParam[0] ? a.effectParam[0] : 0;
  const ab = abilityId ? abilityById[abilityId] : null;
  let abilityName = '';
  if (ab && ab.des && ab.des.length <= 12) abilityName = cleanStatusName(ab.des);
  let des = stripRichText(a._des || '');
  if (extra && extra.level != null && /\{[01]\}/.test(des) && (a.levelRate || []).some((v) => v)) {
    des = formatEquipAffixDes(a, affixNumericValue(a, extra.level, extra.rate));
  }
  return {
    id: affixId,
    des,
    quality: a.quality,
    qualityName: QUALITY_NAME[a.quality] || String(a.quality),
    effectType: a.effectType,
    effectName: EFFECT_NAME[a.effectType] || String(a.effectType),
    abilityDes: ab ? ab.des : '',
    abilityName,
    stackTag: classifyStackTag(abilityId, des),
    extra: extra || null,
  };
}

const setEffectById = {};
for (const x of load('TEquipSetsEffect')) {
  if (x && x.id) setEffectById[x.id] = x;
}
function parseSetAffixStr(str) {
  return String(str || '').split(';').map((part) => {
    const bits = part.split(',');
    return { wearCount: Number(bits[0]), effectId: Number(bits[1]) };
  }).filter((x) => x.wearCount && x.effectId);
}
const setById = {};
for (const s of load('TEquipSets')) {
  if (!s || !s.id || !s._name) continue;
  const bonuses = parseSetAffixStr(s.affixStr).map((b) => {
    const fx = setEffectById[b.effectId];
    return {
      wearCount: b.wearCount,
      effectId: b.effectId,
      des: stripRichText((fx && (fx._des || fx.des)) || ''),
    };
  }).filter((b) => b.des);
  setById[s.id] = {
    id: s.id,
    name: String(s._name).replace(/\u200b/g, '').trim(),
    jobId: s.jobId || 0,
    jobName: JOB_NAME[s.jobId] || '',
    bonuses,
  };
}

const equips = load('TEquip')
  .filter((x) => x && x._name)
  .map((x) => {
    const affixLines = [];
    // baseAffix: [affixId, param?]
    const ba = x.baseAffix || [];
    if (ba[0]) {
      const line = resolveAffixLine(ba[0], { level: EQUIP_AFFIX_MAX_LEVEL, rate: ba[1] || 1 });
      if (line) affixLines.push({ ...line, slot: '基底词缀' });
    }
    // legendAffixArr: int[,] 展平为 [affixId, rate*100, ...]；数值按装备词缀满级计算
    const legArr = x.legendAffixArr || [];
    for (let i = 0; i + 1 < legArr.length; i += 2) {
      const id = legArr[i];
      if (!id) continue;
      const line = resolveAffixLine(id, { level: EQUIP_AFFIX_MAX_LEVEL, rate: (legArr[i + 1] || 0) / 100 });
      if (line) affixLines.push({ ...line, slot: '固定传说词缀' });
    }
    if (x.uniqueSkillAffix) {
      const line = resolveAffixLine(x.uniqueSkillAffix, { level: EQUIP_AFFIX_MAX_LEVEL, rate: 1 });
      if (line) affixLines.push({ ...line, slot: '专属词缀' });
    }
    const ua = x.uniqueSkillAffix ? affixById[x.uniqueSkillAffix] : null;
    const abilityId = ua && ua.effectType === 3 && ua.effectParam && ua.effectParam[0] ? ua.effectParam[0] : 0;
    const ability = abilityId ? abilityById[abilityId] : null;
    const uniqueDes = ua ? stripRichText(ua._des) : '';
    const abilityDes = ability ? ability.des : '';
    const icon = x.icon || '';
    const qm = qualityMeta(x.baseQuality);
    const jobName = JOB_NAME[x.jobId] || ('职业' + (x.jobId || 0));
    const setInfo = x.setsId ? setById[x.setsId] : null;
    if (setInfo) {
      for (const b of setInfo.bonuses) {
        affixLines.push({
          id: b.effectId,
          des: b.des,
          slot: b.wearCount + '件套',
          quality: 6,
          qualityName: '套装',
        });
      }
    }
    const fullDes = [
      setInfo ? '【套装】' + setInfo.name : '',
      ...affixLines.map((l) => '【' + l.slot + '】' + l.des + (l.abilityDes && l.abilityDes !== l.des ? '／' + l.abilityDes : '')),
      x._des || '',
    ].filter(Boolean).join('\n');
    const stackWords = [...new Set(affixLines.map((l) => stackTagSearchWords(l.stackTag)).filter(Boolean))];
    return {
      id: x.id,
      name: String(x._name || '').replace(/\u200b/g, '').trim(),
      part: x.part,
      partName: PART_NAME[x.part] || String(x.part),
      quality: x.baseQuality,
      qualityName: qm.qualityName,
      nameColor: qm.nameColor,
      rectColor: qm.rectColor,
      backColor: qm.backColor,
      des: x._des || '',
      uniqueAffix: x.uniqueSkillAffix || 0,
      uniqueDes,
      abilityDes,
      affixLines,
      legendAffixCount: x.legendAffixCount || 0,
      fullDes,
      jobId: x.jobId || 0,
      jobName,
      icon,
      iconSrc: equipIconSrc(icon),
      setsId: x.setsId || 0,
      setName: setInfo ? setInfo.name : '',
      searchText: [x._name, jobName, qm.qualityName, PART_NAME[x.part], setInfo && setInfo.name, fullDes, uniqueDes, abilityDes, ...stackWords].filter(Boolean).join('\n'),
    };
  });

const setPiecesById = {};
for (const e of equips) {
  if (!e.setsId) continue;
  if (!setPiecesById[e.setsId]) setPiecesById[e.setsId] = [];
  setPiecesById[e.setsId].push({
    id: e.id,
    name: e.name,
    partName: e.partName,
    iconSrc: e.iconSrc,
    qualityName: e.qualityName,
    nameColor: e.nameColor,
    rectColor: e.rectColor,
  });
}
for (const e of equips) {
  if (!e.setsId) continue;
  e.setPieces = setPiecesById[e.setsId] || [];
}

const equipById = Object.fromEntries(equips.map((e) => [e.id, e]));
const uniqueEquipByAffix = {};
for (const e of equips) {
  if (e.uniqueAffix) {
    if (!uniqueEquipByAffix[e.uniqueAffix]) uniqueEquipByAffix[e.uniqueAffix] = [];
    uniqueEquipByAffix[e.uniqueAffix].push(e);
  }
  for (const line of e.affixLines) {
    if (String(line.slot || '').indexOf('件套') >= 0) continue;
    if (!uniqueEquipByAffix[line.id]) uniqueEquipByAffix[line.id] = [];
    if (!uniqueEquipByAffix[line.id].some((x) => x.id === e.id)) uniqueEquipByAffix[line.id].push(e);
  }
}

const attrRows = attrs
  .filter((x) => x && (x._name || x.showName))
  .map((x) => ({
    id: x.id,
    name: x.showName || x._name,
    des: x._des || '',
    icon: x.icon || '',
  }));

// --- 能力展示信息：状态名 + 图标（从 resultArr / 短描述 / 文案关键词解析）---
const statusCatalog = abilities
  .filter((x) => x.icon && x.des && x.des.length <= 12)
  .map((x) => ({
    id: x.id,
    name: cleanStatusName(x.des),
    des: x.des,
    icon: x.icon,
    iconSrc: abilityIconSrc(x.icon),
  }))
  // 长名优先匹配（免疫重伤 先于 重伤）
  .sort((a, b) => b.name.length - a.name.length);

function resolveAbilityInfo(ab) {
  if (!ab) return null;
  let status = null;
  const results = ab.resultArr || [];
  for (const rid of results) {
    const r = abilityById[rid];
    if (r && r.icon && r.des && r.des.length <= 12) {
      status = {
        id: r.id,
        name: cleanStatusName(r.des),
        des: r.des,
        icon: r.icon,
        iconSrc: abilityIconSrc(r.icon),
      };
      break;
    }
  }
  if (!status && ab.icon && ab.des && ab.des.length <= 12) {
    status = {
      id: ab.id,
      name: cleanStatusName(ab.des),
      des: ab.des,
      icon: ab.icon,
      iconSrc: abilityIconSrc(ab.icon),
    };
  }
  // 长被动不要用「描述里碰巧包含状态名」当标题；也不要把整段词缀摘要当游戏标题
  const shortName = pickAbilityShortName(ab.des);
  const fromAffix = affixDesByAbilityId[ab.id] || '';
  const fromDes = abilityTitleFromDes(ab.des, 64);
  const isShortStatus = !!(status && ab.des && ab.des.length <= 12);
  const displayName = isShortStatus
    ? status.name
    : ab.name
      || shortName
      || firstClause(ab.des)
      || (fromAffix.length <= 18 ? fromAffix : '')
      || fromDes
      || ('能力 #' + ab.id);
  const icon = (status && status.icon) || ab.icon || '';
  const affixMeta = affixMetaByAbilityId[ab.id];
  return {
    id: ab.id,
    name: displayName,
    icon,
    iconSrc: abilityIconSrc(icon),
    des: ab.des,
    statusDes: status ? status.des : '',
    statusId: status ? status.id : 0,
    affixId: affixMeta ? affixMeta.id : 0,
    affixTypeName: affixMeta ? affixMeta.typeName : '',
  };
}

const abilityInfoById = {};
for (const ab of abilities) {
  const info = resolveAbilityInfo(ab);
  abilityInfoById[ab.id] = info;
  ab.displayName = info.name;
  ab.affixId = info.affixId || 0;
  ab.affixTypeName = info.affixTypeName || '';
  ab.iconSrc = info.iconSrc || '';
  if (!ab.name) ab.name = info.name;
}

function abilityFamilyKey(ab) {
  if (ab.level > 0) return 'f:' + (ab.id - ab.level + 1);
  return 's:' + ab.id;
}

const abilityFamilies = new Map();
for (const ab of abilities) {
  const k = abilityFamilyKey(ab);
  if (!abilityFamilies.has(k)) abilityFamilies.set(k, []);
  abilityFamilies.get(k).push(ab);
}
for (const members of abilityFamilies.values()) {
  members.sort((a, b) => (a.level || 0) - (b.level || 0) || a.id - b.id);
}
function maxAbilityForGrant(aid) {
  const ab = abilityById[aid];
  if (!ab) return null;
  const members = abilityFamilies.get(abilityFamilyKey(ab));
  if (!members || !members.length) return ab;
  return members[members.length - 1];
}

function formatMasteryAffixLine(a, value) {
  let des = stripRichText(a._des || '');
  if (!des) return '';
  if (des.indexOf('{0}') >= 0 || des.indexOf('{1}') >= 0) {
    des = des.split('{0}').join(affixSignPrefix(a)).split('{1}').join(String(value));
  }
  return des;
}

const MASTERY_MAX_LEVEL = 15;
const masteryRows = load('TMastery').filter((x) => x && x.id && (x._name || x.name));

/** 能力 Tab = 专精树节点（6 职业 × 12），满级数值；含属性小点和授予能力的关键节点 */
const abilityCards = [];
for (const m of masteryRows) {
  const talent = talentByMasteryId[m.id] || {};
  const name = (talent.name || m._name || m.name || '').trim();
  if (!name) continue;
  const jobId = talent.jobId || m.jobId || 0;
  const jobName = JOB_NAME[jobId] || '';
  const nodeIndex = talent.index || m.index || 0;
  const arr = m.affixArr || [];
  const bodyParts = [];
  const searchParts = [name, jobName, String(m.id)];
  let maxLevel = MASTERY_MAX_LEVEL;
  let grantedRaw = '';
  let grantedPlain = '';
  let affixId = 0;
  let stackTag = '';
  for (let i = 0; i + 1 < arr.length; i += 2) {
    const id = arr[i];
    const value = arr[i + 1];
    if (!id) continue;
    const a = affixById[id];
    if (!a) continue;
    if (!affixId) affixId = id;
    searchParts.push(String(id), stripRichText(a._des || ''));
    const grantId = a.effectType === 3 && a.effectParam && a.effectParam[0] ? a.effectParam[0] : 0;
    const tag = classifyStackTag(grantId, stripRichText(a._des || ''));
    if (tag === 'layer') stackTag = 'layer';
    else if (tag === 'overlay' && stackTag !== 'layer') stackTag = 'overlay';
    if (grantId) {
      const top = maxAbilityForGrant(grantId);
      if (top && top.des) {
        grantedRaw = top.rawDes || top.des;
        grantedPlain = top.des;
        if (top.level > 0) maxLevel = top.level;
        searchParts.push(top.des, String(top.id));
        continue;
      }
    }
    const line = formatMasteryAffixLine(a, value);
    if (line) {
      bodyParts.push(line);
      searchParts.push(line);
    }
  }
  if (grantedRaw) bodyParts.push(grantedRaw);
  const rawDes = bodyParts.join('\n');
  const des = bodyParts.map((s) => stripRichText(s)).filter(Boolean).join('\n');
  if (!des) continue;
  const icon = talent.icon || '';
  if (stackTag) searchParts.push(stackTagSearchWords(stackTag));
  abilityCards.push({
    id: m.id,
    name,
    displayName: name,
    des,
    rawDes,
    level: maxLevel,
    maxLevel,
    icon,
    iconSrc: talentIconSrc(icon),
    affixId,
    affixTypeName: '天赋',
    jobId,
    jobName,
    index: nodeIndex,
    stackTag,
    searchText: searchParts.filter(Boolean).join('\n'),
  });
}
abilityCards.sort((a, b) => (a.jobId - b.jobId) || (a.index - b.index) || (a.id - b.id));

function jobIdFromAffixDes(des) {
  const m = String(des || '').match(/【(战士|猎人|法师|神官|佣兵|祭司)】/);
  if (!m) return null;
  const map = { 战士: 1, 猎人: 2, 法师: 3, 神官: 4, 佣兵: 5, 祭司: 6 };
  return map[m[1]];
}

function otherSetPieces(e) {
  return (e.setPieces || []).filter((p) => p.id !== e.id);
}

function packEquipSearchItem(e, matchedAffixIds) {
  const matchSet = new Set(matchedAffixIds || []);
  return {
    kind: 'equip',
    kindLabel: e.qualityName || '装备',
    name: e.name,
    title: e.name,
    des: e.fullDes,
    affixLines: e.affixLines.map((l) => ({
      ...l,
      matched: matchSet.has(l.id) || false,
    })),
    legendAffixCount: e.legendAffixCount,
    meta: [
      e.qualityName,
      e.partName,
      e.setName,
      e.jobName,
      e.legendAffixCount ? '传说词缀槽 ×' + e.legendAffixCount : '',
    ].filter(Boolean),
    searchText: e.searchText,
    iconSrc: e.iconSrc,
    quality: e.quality,
    nameColor: e.nameColor,
    rectColor: e.rectColor,
    backColor: e.backColor,
    equipId: e.id,
    setName: e.setName || '',
    relatedEquips: otherSetPieces(e),
  };
}

// 综合搜索条目
const searchItems = [];
const equipSearchIds = new Set();

// 1) 所有装备都可搜：名称 / 全部词缀文案；展示时带完整词缀列表
for (const e of equips) {
  if (!e.affixLines.length && !e.des) continue;
  searchItems.push(packEquipSearchItem(e, []));
  equipSearchIds.add(e.id);
}

function poolIdsForAffix(a, owners) {
  if (owners.length) return [];
  if (a.quality === 4) {
    const jobId = jobIdFromAffixDes(a.des);
    return equips
      .filter((e) => (e.quality === 4 || e.quality === 5) && e.legendAffixCount > 0)
      .filter((e) => (jobId == null ? true : e.jobId === 0 || e.jobId === jobId))
      .map((e) => e.id);
  }
  return [];
}

/** 文案是否真正提到某状态名（「重伤」不会误匹配仅含「免疫重伤」的句子） */
function desMentionsStatus(des, statusName) {
  des = String(des || '');
  if (!statusName || !des.includes(statusName)) return false;
  for (const s of statusCatalog) {
    if (s.name === statusName) continue;
    if (s.name.includes(statusName) && des.includes(s.name)) {
      const stripped = des.split(s.name).join('');
      if (!stripped.includes(statusName)) return false;
    }
  }
  return true;
}

function abilityGroupKey(a, abInfo) {
  if (abInfo && abInfo.name && abInfo.name.length <= 12) return abInfo.name;
  for (const s of statusCatalog) {
    if (s.name && desMentionsStatus(a.des, s.name)) return s.name;
  }
  if (abInfo && abInfo.statusDes) {
    const n = cleanStatusName(abInfo.statusDes);
    if (n) return n;
  }
  return '';
}

function ensureAbilityGroup(name, seed) {
  if (!abilityGroups.has(name)) {
    abilityGroups.set(name, {
      name,
      iconSrc: (seed && seed.iconSrc) || '',
      statusDesSet: new Set(),
      abilityIds: new Set(),
      affixRows: [],
      affixIdSet: new Set(),
      ownerIds: new Set(),
      poolIds: new Set(),
      searchParts: [name],
    });
  }
  const g = abilityGroups.get(name);
  if (seed && seed.iconSrc && !g.iconSrc) g.iconSrc = seed.iconSrc;
  if (seed && seed.statusDes) g.statusDesSet.add(seed.statusDes);
  if (seed && seed.abilityId) g.abilityIds.add(seed.abilityId);
  return g;
}

function addAffixToAbilityGroup(g, a, abInfo, sourceLabel) {
  if (g.affixIdSet.has(a.id)) return;
  g.affixIdSet.add(a.id);
  const owners = uniqueEquipByAffix[a.id] || [];
  const ownerIds = owners.map((e) => e.id);
  const poolIds = poolIdsForAffix(a, owners);
  ownerIds.forEach((id) => g.ownerIds.add(id));
  // 传说池底材仅在「无固定装备」时挂到能力组，避免独特词缀能力下列出上百件无关底材
  if (!owners.length) poolIds.forEach((id) => g.poolIds.add(id));
  if (abInfo && abInfo.iconSrc && !g.iconSrc) g.iconSrc = abInfo.iconSrc;
  if (abInfo && abInfo.statusDes) g.statusDesSet.add(abInfo.statusDes);
  if (abInfo && abInfo.id) g.abilityIds.add(abInfo.id);
  if (a.abilityId) g.abilityIds.add(a.abilityId);
  const slot =
    sourceLabel ||
    (a.type === 5
      ? '天赋'
      : owners.length
        ? '独特专属'
        : a.effectType === 3
          ? '获得能力'
          : a.effectType === 4
            ? '技能变体'
            : a.qualityName || '词缀');
  g.affixRows.push({
    id: a.id,
    des: a.des,
    abilityDes: (abInfo && abInfo.des) || a.abilityDes || '',
    qualityName: a.qualityName,
    effectName: a.effectName,
    typeName: a.typeName,
    slot,
    ownerIds,
    poolIds,
    ownerNames: owners.map((e) => e.name),
    stackTag: a.stackTag || '',
  });
  g.searchParts.push(
    a.des,
    a.abilityDes,
    abInfo && abInfo.des,
    abInfo && abInfo.statusDes,
    String(a.id),
    slot,
    stackTagSearchWords(a.stackTag),
    ...owners.map((e) => e.name),
  );
}

// 3a) 能力汇总：获得能力词缀 + 文案相关的独特专属/技能变体/专精 + 固定装备完整卡
const abilityGroups = new Map();
const absorbedAffixIds = new Set();

// 先用「获得能力」词缀建组
for (const a of affixes) {
  if (a.effectType !== 3) continue;
  const isTemplate = /\{0\}/.test(a.des) && a.des.length < 40;
  if (isTemplate) continue;
  const abInfo = a.abilityId ? abilityInfoById[a.abilityId] : null;
  const groupKey = abilityGroupKey(a, abInfo);
  if (!groupKey || groupKey.startsWith('能力#')) {
    // 无短名时仍按能力 ID 分组，避免丢词缀
    const fallback = abInfo && abInfo.name ? abInfo.name : '能力#' + (a.abilityId || a.id);
    const g = ensureAbilityGroup(fallback, abInfo);
    addAffixToAbilityGroup(g, a, abInfo, a.type === 5 ? '天赋' : '获得能力');
    absorbedAffixIds.add(a.id);
    continue;
  }
  const g = ensureAbilityGroup(groupKey, abInfo);
  addAffixToAbilityGroup(g, a, abInfo, a.type === 5 ? '天赋' : '获得能力');
  absorbedAffixIds.add(a.id);
}

// 再用状态名把「独特专属 / 技能变体 / 其它传说词缀」并进已有能力组，并必要时为独特装新建组
const statusNamesForLink = [
  ...new Set([
    ...statusCatalog.map((s) => s.name).filter(Boolean),
    ...[...abilityGroups.keys()].filter((k) => k && !k.startsWith('能力#')),
  ]),
].sort((a, b) => b.length - a.length);

for (const statusName of statusNamesForLink) {
  const statusMeta = statusCatalog.find((s) => s.name === statusName);
  for (const a of affixes) {
    if (absorbedAffixIds.has(a.id)) continue;
    const isTemplate = /\{0\}/.test(a.des) && a.des.length < 40;
    if (isTemplate) continue;
    // 只吸收：技能变体、专精、传说品质词缀（文案点到该能力）
    if (!(a.effectType === 4 || a.type === 5 || a.quality === 4 || a.quality === 7)) continue;
    if (!desMentionsStatus(a.des, statusName)) continue;
    const owners = uniqueEquipByAffix[a.id] || [];
    // 优先：独特装专属，或专精，或传说池相关
    if (!owners.length && a.type !== 5 && a.effectType !== 3 && a.quality !== 4) continue;
    const abInfo = a.abilityId ? abilityInfoById[a.abilityId] : null;
    const seed = statusMeta
      ? { iconSrc: statusMeta.iconSrc, statusDes: statusMeta.des }
      : abInfo;
    const g = ensureAbilityGroup(statusName, seed);
    const source =
      a.type === 5
        ? '天赋'
        : owners.length
          ? '独特专属'
          : a.effectType === 4
            ? '技能变体'
            : '传说词缀';
    addAffixToAbilityGroup(g, a, abInfo, source);
    absorbedAffixIds.add(a.id);
  }
  // 再扫一遍装备：任意词缀文案命中该能力名 → 挂完整装备（含仅基底命中的情况）
  const g = abilityGroups.get(statusName);
  if (!g) continue;
  for (const e of equips) {
    const hitLine = (e.affixLines || []).some((l) => desMentionsStatus(l.des, statusName) || desMentionsStatus(l.abilityDes, statusName));
    const hitDes = desMentionsStatus(e.uniqueDes, statusName) || desMentionsStatus(e.fullDes, statusName);
    if (hitLine || hitDes) {
      g.ownerIds.add(e.id);
      g.searchParts.push(e.name, e.fullDes);
    }
  }
}

for (const g of abilityGroups.values()) {
  if (!g.affixRows.length && !g.ownerIds.size) continue;
  // 固定装备优先；有独特固定拥有者时不再用庞大传说底材池淹没页面
  const ownerIds = [...g.ownerIds];
  let poolIds = [...g.poolIds].filter((id) => !g.ownerIds.has(id));
  if (ownerIds.length) poolIds = [];
  const statusDes = [...g.statusDesSet].join(' / ');
  const desLines = [
    statusDes ? '状态效果：' + statusDes : '',
    '共 ' + g.affixRows.length + ' 条相关词缀（获得能力 / 独特专属 / 天赋等）',
    ownerIds.length ? '关联装备 ×' + ownerIds.length + '（下方为完整词缀）' : '',
    !ownerIds.length && poolIds.length
      ? '无固定装备，以下为可能出现该传说词缀的底材 ×' + poolIds.length
      : '',
  ].filter(Boolean);
  if (false) searchItems.push({
    kind: 'ability',
    kindLabel: '能力',
    title: g.name,
    des: desLines.join('\n'),
    affixRows: g.affixRows,
    meta: [
      '能力「' + g.name + '」',
      g.abilityIds.size ? '能力 ID ' + [...g.abilityIds].slice(0, 8).join(',') : '',
      '词缀 ×' + g.affixRows.length,
      ownerIds.length ? '装备 ×' + ownerIds.length : '',
    ].filter(Boolean),
    searchText: g.searchParts.filter(Boolean).join('\n'),
    iconSrc: g.iconSrc || (statusCatalog.find((s) => s.name === g.name) || {}).iconSrc || '',
    ownerIds,
    poolIds,
    affixIds: g.affixRows.map((r) => r.id),
  });
}

// 2) 状态能力短卡：仅保留尚未被能力汇总覆盖的名称
{
  const covered = new Set([...abilityGroups.keys()]);
  const statusSeen = new Set();
  for (const ab of abilities) {
    if (!ab.des || ab.des.length > 12) continue;
    if (!ab.icon) continue;
    const name = cleanStatusName(ab.des);
    if (!name || covered.has(name) || statusSeen.has(name + '|' + ab.icon)) continue;
    statusSeen.add(name + '|' + ab.icon);
    const same = abilities.filter(
      (x) => x.icon === ab.icon && cleanStatusName(x.des) === name,
    );
    if (false) searchItems.push({
      kind: 'status',
      kindLabel: '状态能力',
      title: name,
      des: same.map((x) => x.des).filter((v, i, a) => a.indexOf(v) === i).join(' / '),
      meta: [
        '图标 ' + ab.icon,
        '能力 ID ' + same.map((x) => x.id).join(', '),
      ],
      searchText: [name, ...same.map((x) => x.des), ab.icon].join('\n'),
      iconSrc: abilityIconSrc(ab.icon),
    });
  }
}

// 3b) 未被能力组吸收的技能变体 / 传说 / 专精 — 单条展示并挂完整装备
for (const a of affixes) {
  const isTemplate = /\{0\}/.test(a.des) && a.des.length < 40;
  if (isTemplate) continue;
  if (absorbedAffixIds.has(a.id)) continue;
  if (a.quality !== 4 && a.effectType !== 4 && a.quality !== 7 && a.type !== 5) continue;

  const owners = uniqueEquipByAffix[a.id] || [];
  const titleParts = [];
  if (a.effectType === 4) {
    const skillM = a.des.match(/技能【([^】]+)】/);
    if (skillM) titleParts.push(skillM[1] + '（变体）');
  } else if (a.type === 5) {
    titleParts.push('天赋');
  }
  const title = titleParts.length ? titleParts.join(' · ') : a.qualityName + '词缀';
  const ownerIds = owners.map((e) => e.id);
  let poolIds = [];
  let where = '';
  if (owners.length) {
    where = '以下装备固定拥有该词缀（名称 + 该装备全部词缀）';
  } else if (a.quality === 4) {
    poolIds = poolIdsForAffix(a, owners);
    const jobId = jobIdFromAffixDes(a.des);
    where =
      jobId != null
        ? '可出现在【' + JOB_NAME[jobId] + '】传说/神话底材的传说词缀槽'
        : '可出现在传说/神话装备的传说词缀槽';
  } else if (a.type === 5) {
    where = '天赋词缀（非装备固定词缀，来自天赋树）';
  }
  const desLines = [a.des];
  if (where) desLines.push(where);
  if (false) searchItems.push({
    kind: 'affix',
    kindLabel:
      a.type === 5
        ? '天赋词缀'
        : a.effectType === 4
          ? '技能变体词缀'
          : a.quality === 4
            ? '传说词缀'
            : '词缀',
    title,
    des: desLines.join('\n'),
    meta: [
      '词缀 ID ' + a.id,
      a.qualityName !== '—' ? a.qualityName : '',
      a.effectName,
      a.type === 5 ? '天赋' : '',
      ownerIds.length ? '固定装备 ×' + ownerIds.length : '',
      poolIds.length ? '相关底材 ×' + poolIds.length : '',
    ].filter(Boolean),
    searchText: [a.des, String(a.id), ...owners.map((e) => e.name), where].filter(Boolean).join('\n'),
    iconSrc: (owners[0] && owners[0].iconSrc) || '',
    relatedEquips: owners.map((e) => ({
      name: e.name,
      iconSrc: e.iconSrc,
      qualityName: e.qualityName,
      id: e.id,
    })),
    ownerIds,
    poolIds,
    affixId: a.id,
  });
}

// 4) 技能完整描述
for (const s of skills) {
  searchItems.push({
    kind: 'skill',
    kindLabel: s.variant ? '技能变体' : '技能',
    title: s.name,
    des: s.des,
    tags: s.tags,
    jobName: s.jobName,
    lines: s.lines,
    explains: s.explains,
    maxLevel: s.maxLevel,
    meta: [s.jobName, ...(s.tags || [])].filter(Boolean),
    searchText: s.searchText,
    iconSrc: s.iconSrc,
  });
}

// 5) 专精满级全文（游戏内 tooltip：节点名 + 等级 + 词缀/授予能力描述）
for (const c of abilityCards) {
  searchItems.push({
    kind: 'talent',
    kindLabel: '天赋',
    title: c.displayName || c.name,
    des: c.des,
    rawDes: c.rawDes,
    maxLevel: c.maxLevel,
    abilityTip: true,
    jobName: c.jobName,
    meta: [
      c.jobName || '',
      c.maxLevel > 0 ? '满级 ' + c.maxLevel + '/' + c.maxLevel : '',
    ].filter(Boolean),
    searchText: c.searchText,
    iconSrc: c.iconSrc,
    stackTag: c.stackTag || '',
  });
}

const jobWeaponNames = {};
for (const s of skills) {
  const row = skillRowByInfoId[s.id] || {};
  const arr = (row.weaponArr || []).filter(Boolean);
  if (!s.jobName || !arr.length) continue;
  if (!jobWeaponNames[s.jobName]) jobWeaponNames[s.jobName] = new Set();
  for (const id of arr) jobWeaponNames[s.jobName].add(WEAPON_NAME[id] || ('武器' + id));
}
const jobWeaponLines = ['战士', '猎人', '法师', '神官', '佣兵', '祭司'].map((job) => {
  const ws = [...(jobWeaponNames[job] || [])];
  return job + '：' + (ws.length ? ws.join(' / ') : '（该职业技能表无武器限制）');
});

const basics = [
  {
    id: 'prompt',
    title: '组 Build 硬限制（提示词）',
    tags: ['build', '提示词', '组队', '神话', '启迪', '天赋点', '双持', '叠层', '叠加'],
    des: [
      '冒险队伍固定 3 人。',
      '装备 7 格（武器 + 项链/戒指/头/胸/手/靴）。20 级解锁第二武器槽，主副手都是武器。',
      '第 10 章才开神话装备。神话件数按人物等级：1–89 级 1 件，90 级起 2 件（全身共享，不是每个部位都能神话）。',
      '传说件数按人物品质：普通/精良 0、稀有 1、传说 2、神话 3。神话件数与传说件数分开算。',
      '双持时不能同时装备两件传说或神话武器。',
      '技能可带武器限制：空限制=任意武器；有限制则主手或副手有一把匹配即可，释放时会切到匹配武器。',
      '技能点与专精点是同一池。升级每级 +1，再加品质天赋点（1–5）和赐福天赋点。单节点可加点上限 10。',
      '启迪：神龛解锁后，每人最多 3 个启迪专精（神龛升满 5 个），同一行只能启迪 1 个。',
      '叠层（碎甲/缓速/重伤/破盾/战意/坚毅/迅捷）：默认上限 5，属性硬顶 10。手册原文写每层持续独立计算。',
      '叠加（限时增益/削弱，如涌动之拳）：每次触发新开一份、各算各的持续时间，没有份数硬顶。',
    ].join('\n'),
  },
  {
    id: 'party',
    title: '队伍组队',
    tags: ['组队', '冒险', '三人', 'advHeroFieldCount'],
    des: [
      '冒险栏人数是常量 advHeroFieldCount = 3，小队固定 3 个位置，没有第 4 人。',
      '组 Build 按 3 人分工：通常 1 名主输出 + 2 名功能/生存，不要按单人无限堆神话来算。',
    ].join('\n'),
  },
  {
    id: 'slots',
    title: '装备栏与双持',
    tags: ['双持', '副手', '第二武器', '20级', 'equipSlotLevel'],
    des: [
      '装备部位仍是 7 格：武器 / 项链 / 戒指 / 头盔 / 胸甲 / 手套 / 靴子。',
      '人物 20 级解锁第二武器槽（equipSlotLevel = 20）。两把都占「武器」部位，用主手/副手区分。',
      '释放带武器限制的技能时，若当前武器不匹配，会切到另一把匹配的武器（CheckChangeWeapon）。',
      '两把武器类型相同与否不影响双持本身；技能只要求「身上有一把匹配的武器」。',
      '双持时不能同时装备两件传说或神话武器（HasConflictingLegendMythWeaponAfterMove）。一件传说/神话武器配一件普通/精良/稀有武器可以。',
    ].join('\n'),
  },
  {
    id: 'myth',
    title: '神话装备与传说件数',
    tags: ['神话', '传说', '件数', '第10章', 'mythCount', 'legendCount'],
    des: [
      '第 10 章才开放神话装备（mythEquipOpenChapter = 10）。',
      '每人可穿的神话件数读 THeroLevel.mythCount，再和 1 取较大值：',
      '· 1–89 级：1 件',
      '· 90 级起：2 件（等级表写到 110；正式版英雄等级上限 100）',
      '神话栏是全身共享槽位数，不是每个部位都能穿神话。',
      '传说件数读人物品质 THeroQuality.legendCount，与神话件数分开：',
      '· 普通 / 精良：0 件传说',
      '· 稀有：1 件',
      '· 传说人物：2 件',
      '· 神话人物：3 件',
      '不能升神话的传说底材（例如契约）占传说位，不占神话位。',
    ].join('\n'),
  },
  {
    id: 'weapon',
    title: '技能武器限制',
    tags: ['武器', '单手锤', '单手斧', '单手剑', '弓', '长杖', '法典', 'weaponArr'],
    des: [
      'TSkill.weaponArr 为空：该技能不限制武器。',
      'weaponArr 有值：主手或副手有一把落在列表里即可（CheckHasWeaponTypeArr / CheckSkillWeapon）。',
      '技能表里 171 条技能中 28 条带武器限制。按职业汇总（只统计带限制的技能）：',
      ...jobWeaponLines,
      '武器类型：1 单手锤 / 2 单手斧 / 3 单手剑 / 4 弓 / 5 长杖 / 6 法典。',
      '组 Build 时：第二把武器优先补主技能缺的类型，不要两把都拿同一把技能用不上的武器。',
    ].join('\n'),
  },
  {
    id: 'talent',
    title: '技能天赋点数',
    tags: ['天赋点', '技能点', '专精', '10级', '洗点', '品质'],
    des: [
      '技能（TTalent.type=1）和专精（type=2）扣的是同一池 talentRemainPoint。',
      '总点数 ≈ (英雄等级 - 1) + 品质.talentPoint + 赐福天赋点 blessTalentPoint。',
      '品质天赋点：普通 1 / 精良 2 / 稀有 3 / 传说 4 / 神话 5。',
      '正式版英雄等级上限 100（TVersion），100 级神话人物有 104 点基础预算；1.0.5 起赐福每 5 级固定再给 1 点、最多 6 点，因此满赐福上限为 110 点。',
      '单节点可加点上限 talentPointMaxLevel = 10（GetTalentLevelCap = 10 + 该节点 baseLevel）。未启迪节点 baseLevel=0，就是 10 级。',
      '百科专精卡按能力表最高档展示（常见到 15），那是词条档位，不是你能点的级数。组 Build 按 10 级算。',
      '洗点消耗 talentResetPointBlood = 100 血。符文之语相关占用 runewordsTalentCount = 6 格。',
    ].join('\n'),
  },
  {
    id: 'mutation',
    title: '异化技能',
    tags: ['异化', '异化技能', '传说人物', '神话人物', '晶化颅骨', '跨职业'],
    des: [
      '异化让人物把其他职业的技能放进自己的技能树；它不是启迪专精，也不是符文之语。',
      '传说人物获得 1 项异化技能（游戏原文：随机其他职业技能）；神话品质再获得 1 项，因此神话人物合计 2 项。',
      '两项异化技能不能重复，且不会从本职业技能池抽取。异化只改变技能来源，技能原有的武器需求、分类、消耗、冷却和释放优先级仍然生效。',
      '异化技能与本职技能、专精共用 talentRemainPoint 点数池；做 104 点方案时必须把异化技能的投入一起扣除，不能当作免费满级技能。',
      '晶化颅骨可以重新随机当前神选者的异化技能；目标 Build 需要的组合应先洗出来再按加点图投入。',
      '与启迪的区别：异化给“其他职业技能”，启迪给“其他职业专精”。两者在游戏内都有独特外框。',
    ].join('\n'),
  },
  {
    id: 'inspire',
    title: '启迪数量',
    tags: ['启迪', '神龛', 'inspire', '专精'],
    des: [
      '启迪在神龛。需先升级解锁 inspireUnlock（10102）。',
      '每人可同时拥有的启迪专精数 = 神龛属性 inspireMeasteryCount（10140）：默认 3，神龛升满最高 5。',
      '每次启迪往专精树塞 1 个 isInspired 节点；同一行最多 1 个启迪（PickInspiredMasterySlot）。',
      '启迪节点会写入基础等级和满级（神龛 10141 / 10142）：',
      '· 基础等级：默认 2，最高 4（加点上限变成 10+基础等级）',
      '· 启迪满级：默认 6，最高 10',
      '组 Build：先点满关键 10 级节点，再用启迪补第 2 条关键专精，不要按 12 行全启迪来规划（硬顶 5）。',
    ].join('\n'),
  },
  {
    id: 'layer',
    title: '叠层：增益与减益状态',
    tags: ['叠层', '可叠层', '碎甲', '缓速', '重伤', '破盾', '战意', '坚毅', '迅捷', '减益', 'debuff'],
    des: [
      '叠层 = 异常（减益）/ 强化（增益）层数，重复触发往同一条状态上加层，受「当前层数 / 最大层数」钳制。',
      '游戏内手册原文：每层持续 4 秒、默认可叠 5 层，且每层持续时间独立计算。',
      '百科词缀旁的「可叠层」就是这一类。TAbility.type 3 异常、type 4 强化，stack 表示这次加几层。',
      '七种状态的最大层数属性默认 5、硬顶 10（TAttr defaultValue=5，maxValue=10）：',
      '减益：碎甲 800/801、缓速 820/821、重伤 830/831、破盾 840/841（手册「异常」只写了碎甲/缓速/重伤，破盾同机制但未列入手册）',
      '增益：战意 900/901、坚毅 910/911、迅捷 920/921（手册「强化」即这三种）',
      '能抬上限的装备（仍不能超过硬顶 10）：',
      '· 振奋（头盔，传说）：所有强化效果上限 +2（战意/坚毅/迅捷）',
      '· 征服者（项链，传说）：战意最大层数 +2；神话版 +3',
      '· 另有传说词缀：迅捷/坚毅最大层数 +2，神话对应 +3',
      '减益四件没有「最大层数+N」的装备词缀，通常就停在默认 5 层。',
      '战意理论最高：默认 5 + 振奋 2 + 神话征服者 3 = 10，刚好顶死。',
    ].join('\n'),
  },
  {
    id: 'overlay',
    title: '叠加：限时增益与削弱',
    tags: ['叠加', '可叠加', '涌动之拳', '增益', '削弱', 'debuff', 'debug'],
    des: [
      '叠加 ≠ 叠层。限时增益（type 1 增益）和限时削弱（type 2 削弱）没有层数上限字段。',
      'AddAbility 每次触发都新建一份 AbilityData，各算各的持续时间，到期一份份掉。查重 IsHaveAbility 存在，但战斗加 buff 不用它。',
      '因此没有「最多叠 N 份」的硬顶；实际份数 = 持续时间内能触发多少次。',
      '增益、削弱规则相同，都能这样叠。百科标签「可叠加」就是这一类（含减益/削弱，不是程序 debug）。',
      '装备层面：唯一件不能穿两件涌动之拳；传说和神话是不同能力 ID，升级后替换，不会两路同时挂。',
      '组 Build：高频触发 + 长持续时间才会把同一属性叠很多份；不要把它当成碎甲那种 5/10 层来规划。',
    ].join('\n'),
  },
];
for (const b of basics) {
  b.kind = 'basic';
  b.kindLabel = '常识';
  b.meta = (b.tags || []).slice(0, 6);
}

const HANDBOOK_NAMES = [
  '战技', '法术', '基础', '精通', '辅助',
  '支援', '增益', '削弱', '强化', '异常',
  '光环', '战意', '迅捷', '坚毅', '碎甲',
  '缓速', '重伤', '驱散', '净化', '健康',
  '贫血', '充盈', '枯竭', '伙伴', '仆从',
];
function isHanText(s) {
  return /[\u4e00-\u9fff]/.test(s || '');
}
const manualKeys = load('TManualKey')
  .filter((x) => x && x.id >= 1 && x.id <= 25)
  .sort((a, b) => a.id - b.id)
  .map((x) => ({
    id: x.id,
    name: HANDBOOK_NAMES[x.id - 1] || x._name || String(x.id),
    des: x._des || '',
    explain: (isHanText(x._explain) && !/Graph data|Callstack/.test(x._explain || '')) ? x._explain : '',
  }));

const data = {
  affixes,
  skills,
  equips,
  attrs: attrRows,
  abilities,
  abilityCards,
  searchItems,
  qualityColors: QUALITY_COLOR,
};
const wikiData = Object.assign({}, data, { basics, manualKeys });
fs.mkdirSync(path.join(ROOT, 'data'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'data', 'wiki-data.json'), JSON.stringify(wikiData));
console.log('wiki-data', {
  affixes: affixes.length,
  skills: skills.length,
  equips: equips.length,
  attrs: attrRows.length,
  abilities: abilities.length,
  abilityCards: abilityCards.length,
  searchItems: searchItems.length,
  basics: basics.length,
  manualKeys: manualKeys.length,
  sets: Object.keys(setById).length,
  bytes: fs.statSync(path.join(ROOT, 'data', 'wiki-data.json')).size,
});

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>放置之路 · 百科</title>
<style>
:root {
  --bg: #0e1116;
  --panel: #171c24;
  --panel2: #1f2630;
  --line: #2b3442;
  --text: #e8edf4;
  --muted: #93a0b3;
  --accent: #d4a657;
  --fine: #5ec8ff;
  --rare: #c56cff;
  --legend: #ffb347;
  --skill: #6ecb8f;
  --ability: #7eb6ff;
  --equip: #e0a070;
}
* { box-sizing: border-box; }
html, body { margin: 0; background: var(--bg); color: var(--text); font: 15px/1.55 "Segoe UI", "Microsoft YaHei", sans-serif; }
header {
  position: sticky; top: 0; z-index: 5;
  background: linear-gradient(#141922ee, #141922cc);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid var(--line);
  padding: 16px 20px 12px;
}
h1 { margin: 0 0 4px; font-size: 22px; font-weight: 700; letter-spacing: .04em; }
.title-row { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px 16px; }
.credit { color: var(--muted); font-size: 13px; }
.credit strong { color: var(--text); font-weight: 600; }
.sub { color: var(--muted); font-size: 13px; margin-bottom: 12px; }
.sub a { color: var(--accent); }
#q {
  width: 100%; padding: 12px 40px 12px 14px; border-radius: 8px;
  border: 1px solid var(--line); background: var(--panel); color: var(--text);
  font-size: 16px; outline: none; box-sizing: border-box;
}
#q:focus { border-color: var(--accent); }
.search-wrap { position: relative; max-width: 720px; }
.search-wrap.hidden { display: none; }
#qClear {
  position: absolute; right: 8px; top: 10px;
  width: 28px; height: 28px; border: none; border-radius: 50%;
  background: transparent; color: var(--muted); cursor: pointer;
  font-size: 20px; line-height: 1; display: none; align-items: center; justify-content: center;
  padding: 0;
}
#qClear:hover { color: #ff8a8a; background: var(--panel2); }
#qClear.show { display: inline-flex; }
.history-bar {
  display: flex; flex-wrap: wrap; align-items: center; gap: 6px;
  margin-top: 8px; min-height: 28px;
}
.history-label { color: var(--muted); font-size: 12px; margin-right: 2px; }
.hist-chip {
  display: inline-flex; align-items: center; gap: 4px;
  border: 1px solid var(--line); background: var(--panel2); color: var(--text);
  padding: 3px 6px 3px 10px; border-radius: 999px; cursor: pointer; font-size: 12px;
}
.hist-chip:hover { border-color: var(--accent); color: var(--accent); }
.hist-chip .x {
  border: none; background: transparent; color: var(--muted);
  cursor: pointer; font-size: 14px; line-height: 1; padding: 0 2px;
}
.hist-chip .x:hover { color: #ff8a8a; }
.hist-clear {
  border: none; background: transparent; color: var(--muted);
  cursor: pointer; font-size: 12px; text-decoration: underline; padding: 0 4px;
}
.hist-clear:hover { color: var(--accent); }
.tabs { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
.tab, .chip, .wiki-nav {
  border: 1px solid var(--line); background: var(--panel2); color: var(--text);
  padding: 6px 12px; border-radius: 999px; cursor: pointer; font-size: 13px;
  text-decoration: none; display: inline-flex; align-items: center;
}
.tab.active, .chip.active { background: var(--accent); color: #1a1408; border-color: var(--accent); font-weight: 700; }
.wiki-nav, a.tab-link {
  border-color: var(--accent); color: var(--accent); font-weight: 700;
}
.wiki-nav:hover, a.tab-link:hover { background: var(--accent); color: #1a1408; }
.filters { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px; }
.filters + .filters { margin-top: 6px; }
.filters:empty { display: none; margin: 0; }
main { padding: 16px 20px 48px; max-width: 820px; }
.meta { color: var(--muted); font-size: 13px; margin-bottom: 10px; }
.section-title {
  margin: 18px 0 8px; font-size: 14px; color: var(--muted);
  border-left: 3px solid var(--accent); padding-left: 8px;
}
.card {
  background: var(--panel); border: 1px solid var(--line); border-radius: 10px;
  padding: 12px 14px; margin-bottom: 8px;
}
.card .title-row { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: flex-start; gap: 8px; }
.card .name { font-weight: 700; }
.card .des {
  margin-top: 8px; white-space: pre-wrap; font-size: 15px; line-height: 1.6;
  color: #f0f4fa;
}
.ability-tip {
  background: #000;
  border: 1px solid #4a4034;
  border-radius: 4px;
  padding: 0;
  overflow: hidden;
}
.ability-tip.has-icon {
  display: grid;
  grid-template-columns: 72px 1fr;
  gap: 0;
  align-items: stretch;
}
.ability-tip.has-icon > .card-icon {
  margin: 10px;
  border-radius: 6px;
}
.ability-tip-main { min-width: 0; }
.ability-tip-head {
  background: #3a342c;
  color: #c4a574;
  font-weight: 700;
  font-size: 15px;
  padding: 6px 12px;
}
.ability-tip-body {
  background: #000;
  color: #f3f3f3;
  padding: 8px 12px 10px;
  font-size: 14px;
  line-height: 1.7;
  white-space: pre-wrap;
}
.ability-tip-stat { color: #f3f3f3; }
.ability-tip-stat .game-em { color: #c4a574; }
.game-em { color: #c4a574; }
.card .ref {
  margin-top: 6px; color: var(--muted); font-size: 13px; white-space: pre-wrap;
}
.kind {
  font-size: 12px; font-weight: 700; padding: 2px 8px; border-radius: 999px;
  background: var(--panel2); color: var(--muted);
}
.kind-equip { color: var(--equip); border: 1px solid #e0a07055; }
.kind-skill, .kind-怪物技能, .kind-技能变体 { color: var(--skill); border: 1px solid #6ecb8f55; }
.kind-ability { color: var(--ability); border: 1px solid #7eb6ff55; }
.kind-affix, .kind-技能变体词缀, .kind-能力词缀, .kind-词缀 { color: var(--legend); border: 1px solid #ffb34755; }
.kind-basic, .kind-常识 { color: var(--accent); border: 1px solid #d4a65755; }
.tags { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px; }
.tag { font-size: 12px; color: var(--muted); background: var(--panel2); padding: 2px 8px; border-radius: 999px; }
.q2 { color: var(--fine); }
.q3 { color: var(--rare); }
.q4 { color: var(--legend); }
.hl { background: #d4a65755; color: inherit; padding: 0 2px; border-radius: 3px; }
.empty { color: var(--muted); padding: 24px 0; }
.hint { color: var(--muted); font-size: 13px; margin-top: 8px; }
.hint a { color: var(--accent); }
.card.has-icon { display: grid; grid-template-columns: 72px 1fr; gap: 12px; align-items: start; }
.card-icon {
  width: 72px; height: 72px; border-radius: 10px;
  background: #0a0c10; border: 1px solid var(--line);
  object-fit: contain; image-rendering: auto;
}
.gallery {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(118px, 1fr));
  gap: 10px;
}
.g-item {
  background: var(--panel); border: 2px solid var(--line); border-radius: 12px;
  padding: 10px 8px 12px; text-align: center; cursor: pointer;
  transition: border-color .15s, transform .15s, box-shadow .15s;
}
.g-item:hover { transform: translateY(-2px); }
.g-item img {
  width: 96px; height: 96px; display: block; margin: 0 auto 8px;
  background: #0a0c10; border-radius: 8px; object-fit: contain;
}
.g-item .g-name { font-size: 12px; line-height: 1.35; font-weight: 700; }
.g-item .g-meta { font-size: 11px; margin-top: 4px; font-weight: 600; }
.q-tag {
  font-size: 12px; font-weight: 700; padding: 2px 8px; border-radius: 999px;
  border: 1px solid currentColor; background: transparent;
}
.affix-list { margin-top: 8px; display: flex; flex-direction: column; gap: 6px; }
.affix-line {
  background: var(--panel2); border: 1px solid var(--line); border-radius: 8px;
  padding: 8px 10px; font-size: 14px; line-height: 1.45;
}
.affix-line.matched { border-color: var(--accent); background: #d4a65722; }
.affix-slot {
  display: inline-block; font-size: 11px; font-weight: 700;
  color: var(--muted); margin-right: 6px; padding: 1px 6px;
  border-radius: 999px; background: #0a0c10; border: 1px solid var(--line);
}
.affix-line.matched .affix-slot { color: var(--accent); border-color: var(--accent); }
.affix-slot.set-bonus { color: #8DC025; border-color: #8DC025; }
.affix-line.matched .affix-slot.set-bonus { color: #8DC025; border-color: #8DC025; }
.affix-slot.legend-fixed { color: #D96016; border-color: #D96016; }
.affix-line.legend-fixed { color: #D96016; border-color: #D96016; }
.affix-line.legend-fixed.matched { border-color: #D96016; background: var(--panel2); }
.affix-line.matched .affix-slot.legend-fixed { color: #D96016; border-color: #D96016; }
.affix-stack {
  display: inline-block; font-size: 11px; font-weight: 700;
  margin-left: 6px; padding: 1px 6px; border-radius: 999px;
  vertical-align: middle; white-space: nowrap;
}
.affix-stack.layer { color: #e0b84a; border: 1px solid #e0b84a; background: #e0b84a18; }
.affix-stack.overlay { color: #7eb6ff; border: 1px solid #7eb6ff; background: #7eb6ff18; }
.ability-tip-head .affix-stack { margin-left: 8px; }
.nested-equips { margin-top: 10px; display: flex; flex-direction: column; gap: 8px; }
.nested-title { font-size: 13px; color: var(--muted); margin: 8px 0 4px; }
.related-equips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.rel-eq {
  display: inline-flex; align-items: center; gap: 6px;
  background: var(--panel2); border: 1px solid var(--line);
  border-radius: 8px; padding: 4px 8px 4px 4px; font-size: 13px;
}
.rel-eq img { width: 36px; height: 36px; border-radius: 6px; background: #0a0c10; object-fit: contain; }
.detail-panel {
  background: var(--panel); border: 1px solid var(--accent);
  border-radius: 12px; padding: 14px; margin-bottom: 14px;
  display: grid; grid-template-columns: 128px 1fr; gap: 14px;
}
.detail-panel img {
  width: 128px; height: 128px; background: #0a0c10; border-radius: 10px; object-fit: contain;
}
.detail-panel .des { white-space: pre-wrap; margin-top: 8px; }
main.wide { max-width: 980px; }
.basics-note {
  color: var(--muted); font-size: 13px; margin: 0 0 12px;
}
</style>
</head>
<body>
<header>
  <div class="title-row">
    <h1>放置之路 · 百科</h1>
    <div class="credit">数据版本 <strong>${GAME_VERSION}</strong>　作者 <strong>elmagnifico</strong>　<a class="wiki-nav" href="basics.html">常识手册</a></div>
  </div>
  <div class="sub">默认综合搜索：输入关键词（如「重伤」）会列出<strong>独特装备（含图标）</strong>、<strong>状态能力（名称+图标）</strong>与技能描述。词缀旁的<strong>可叠层</strong>表示异常/强化层数（默认 5 / 硬顶 10），<strong>可叠加</strong>表示限时增益/削弱会新开一份并各自计时。游戏内手册说明、组队/神话/启迪等规则见独立页<a href="basics.html">常识手册</a>。数据来自游戏内部表副本（AffixDB），未改动游戏本体。</div>
  <div class="search-wrap" id="searchWrap">
    <input id="q" list="q-history-list" autofocus placeholder="搜索关键词，例如：重伤、暴击、回旋之刃、贫血……" autocomplete="off" />
    <button type="button" id="qClear" title="清空搜索" aria-label="清空搜索">×</button>
    <datalist id="q-history-list"></datalist>
    <div class="history-bar" id="historyBar"></div>
  </div>
  <div class="tabs" id="tabs"></div>
  <div class="filters" id="filters"></div>
  <div class="filters" id="filters2"></div>
  <div class="filters" id="filters3"></div>
</header>
<main>
  <div class="meta" id="meta"></div>
  <div id="list"></div>
</main>
<script>
const DATA = ${JSON.stringify(data).replace(/</g, '\\u003c')};
const TABS = [
  { id: 'all', label: '综合搜索' },
  { id: 'gallery', label: '装备图画廊' },
  { id: 'equip', label: '装备' },
  { id: 'skill', label: '技能' },
  { id: 'ability', label: '天赋' },
  { id: 'attr', label: '属性' },
];
let selectedEquipId = null;
const KIND_ORDER = ['equip', 'skill', 'talent'];
const KIND_TITLE = {
  equip: '装备',
  skill: '技能',
  talent: '天赋',
};
let tab = 'all';
let q = '';
let typeFilter = 'all';
let qualityFilter = 'all';
let jobFilter = 'all';
let kindFilter = 'all';
const JOB_FILTER_NAMES = ['战士', '猎人', '法师', '神官', '佣兵', '祭司'];
const EQUIP_QUAL_ORDER = ['普通', '精良', '稀有', '传说', '神话', '套装', '独特', '魔法'];

const tabsEl = document.getElementById('tabs');
const filtersEl = document.getElementById('filters');
const filters2El = document.getElementById('filters2');
const filters3El = document.getElementById('filters3');
const listEl = document.getElementById('list');
const metaEl = document.getElementById('meta');
const qEl = document.getElementById('q');
const qClearEl = document.getElementById('qClear');
const historyBarEl = document.getElementById('historyBar');
const historyListEl = document.getElementById('q-history-list');

function syncClearBtn() {
  if (!qClearEl) return;
  qClearEl.classList.toggle('show', !!qEl.value.trim());
}
function clearSearch() {
  qEl.value = '';
  q = '';
  syncClearBtn();
  qEl.focus();
  render();
}

const HISTORY_KEY = 'affixdb_search_history_v1';
const HISTORY_MAX = 20;
function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
}
function loadHistory() {
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter(x => typeof x === 'string' && x.trim()).slice(0, HISTORY_MAX) : [];
  } catch (e) { return []; }
}
function saveHistory(list) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, HISTORY_MAX)));
}
function addHistory(term) {
  const t = String(term || '').trim();
  if (!t || t.length < 1) return;
  const list = loadHistory().filter(x => x.toLowerCase() !== t.toLowerCase());
  list.unshift(t);
  saveHistory(list);
  renderHistory();
}
function removeHistory(term) {
  saveHistory(loadHistory().filter(x => x !== term));
  renderHistory();
}
function clearHistory() {
  saveHistory([]);
  renderHistory();
}
function applySearch(term, record) {
  qEl.value = term;
  q = String(term || '').trim().toLowerCase();
  syncClearBtn();
  if (record) addHistory(term);
  render();
}
function renderHistory() {
  const list = loadHistory();
  historyListEl.innerHTML = list.map(t => '<option value="' + escapeHtml(t) + '"></option>').join('');
  if (!list.length) {
    historyBarEl.innerHTML = '<span class="history-label">最近搜索：暂无（输入后按回车可保存）</span>';
    return;
  }
  historyBarEl.innerHTML =
    '<span class="history-label">最近搜索：</span>' +
    list.map(t =>
      '<span class="hist-chip" data-term="' + escapeHtml(t) + '">' +
      '<span class="hist-text">' + escapeHtml(t) + '</span>' +
      '<button type="button" class="x" title="删除" data-del="' + escapeHtml(t) + '">×</button>' +
      '</span>'
    ).join('') +
    '<button type="button" class="hist-clear" id="histClear">清空</button>';
  historyBarEl.querySelectorAll('.hist-chip').forEach(el => {
    el.addEventListener('click', (ev) => {
      if (ev.target && ev.target.dataset && ev.target.dataset.del != null) return;
      applySearch(el.getAttribute('data-term') || '', true);
    });
  });
  historyBarEl.querySelectorAll('.x').forEach(btn => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      removeHistory(btn.getAttribute('data-del') || '');
    });
  });
  const clearBtn = document.getElementById('histClear');
  if (clearBtn) clearBtn.onclick = () => clearHistory();
}

TABS.forEach(t => {
  const b = document.createElement('button');
  b.className = 'tab' + (t.id === tab ? ' active' : '');
  b.textContent = t.label;
  b.onclick = () => { tab = t.id; typeFilter = 'all'; qualityFilter = 'all'; jobFilter = 'all'; kindFilter = 'all'; render(); };
  tabsEl.appendChild(b);
});
const basicsTabLink = document.createElement('a');
basicsTabLink.className = 'tab tab-link';
basicsTabLink.href = 'basics.html';
basicsTabLink.textContent = '常识手册';
tabsEl.appendChild(basicsTabLink);
qEl.addEventListener('input', () => { q = qEl.value.trim().toLowerCase(); syncClearBtn(); render(); });
qEl.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter') {
    ev.preventDefault();
    addHistory(qEl.value);
  }
  if (ev.key === 'Escape' && qEl.value) {
    ev.preventDefault();
    clearSearch();
  }
});
qEl.addEventListener('change', () => {
  // 从 datalist 点选时也会触发
  syncClearBtn();
  if (qEl.value.trim()) addHistory(qEl.value);
});
qEl.addEventListener('blur', () => {
  if (qEl.value.trim().length >= 2) addHistory(qEl.value);
});
if (qClearEl) qClearEl.onclick = () => clearSearch();
syncClearBtn();
renderHistory();

function hit(s) {
  if (!q) return true;
  return (s || '').toLowerCase().includes(q);
}
function hitEquip(x) {
  if (hit(x.searchText) || hit(x.name) || hit(x.des) || hit(x.fullDes) || hit(x.uniqueDes) || hit(x.abilityDes) || hit(String(x.id)) || hit(x.partName) || hit(x.qualityName) || hit(x.jobName) || hit(x.setName)) return true;
  const lines = x.affixLines || [];
  for (let i = 0; i < lines.length; i++) {
    if (hit(lines[i].des) || hit(lines[i].abilityDes) || hit(lines[i].abilityName)) return true;
  }
  return false;
}
function hl(s) {
  s = String(s || '');
  if (!q) return escapeHtml(s);
  const lower = s.toLowerCase();
  let out = '';
  let start = 0;
  let i;
  while ((i = lower.indexOf(q, start)) >= 0) {
    out += escapeHtml(s.slice(start, i));
    out += '<span class="hl">' + escapeHtml(s.slice(i, i + q.length)) + '</span>';
    start = i + q.length;
  }
  out += escapeHtml(s.slice(start));
  return out;
}
function gameDes(s) {
  s = String(s || '');
  s = s.replace(/<color[ ]*=[ ]*#?([0-9a-fA-F]+)>/gi, '%%C$1%%');
  s = s.split('</color>').join('%%/C%%');
  s = s.replace(/<[^>]+>/g, '');
  let html = hl(s);
  html = html.replace(/【([^】]+)】/g, '<span class="game-em">【$1】</span>');
  html = html.replace(/%%C([0-9a-fA-F]+)%%/g, '<span class="game-em" style="color:#$1">');
  html = html.split('%%/C%%').join('</span>');
  return html;
}
function cardAbilityTip(x) {
  const title = x.displayName || x.name || x.title || '';
  const lv = x.maxLevel > 0 ? ' (' + x.maxLevel + '/' + x.maxLevel + ')' : '';
  const job = x.jobName ? '<span class="tag">' + escapeHtml(x.jobName) + '</span>' : '';
  const icon = x.iconSrc || '';
  const head = '<div class="ability-tip-head">' + hl(title) + escapeHtml(lv) + job + stackBadge(x.stackTag) + '</div>';
  const body = '<div class="ability-tip-body">' + gameDes(x.rawDes || x.des || '') + '</div>';
  const main = '<div class="ability-tip-main">' + head + body + '</div>';
  return icon
    ? '<div class="card ability-tip has-icon"><img class="card-icon" src="' + escapeHtml(icon) + '" alt="" loading="lazy" />' + main + '</div>'
    : '<div class="card ability-tip">' + main + '</div>';
}
function qualityStyle(x) {
  const qc = (DATA.qualityColors && x.quality != null) ? DATA.qualityColors[x.quality] : null;
  const nc = x.nameColor || (qc && qc.nameColor) || '';
  const rc = x.rectColor || (qc && qc.rectColor) || '';
  const bc = x.backColor || (qc && qc.backColor) || '';
  return { nc, rc, bc };
}
function qTag(x) {
  const { nc } = qualityStyle(x);
  if (!x.qualityName) return '';
  return '<span class="q-tag" style="color:' + escapeHtml(nc || 'var(--muted)') + '">' + escapeHtml(x.qualityName) + '</span>';
}
function kindClass(label) {
  if (label === '常识') return 'kind-basic';
  if (['独特', '传说', '神话', '套装', '装备', '普通', '精良', '稀有', '魔法'].indexOf(label) >= 0) return 'kind-equip';
  if (label === '状态能力' || label === '能力' || label === '专精' || label === '天赋') return 'kind-ability';
  if (label.indexOf('技能') >= 0) return 'kind-skill';
  return 'kind-affix';
}

function iconHtml(src, cls) {
  if (!src) return '';
  return '<img class="' + (cls || 'card-icon') + '" src="' + escapeHtml(src) + '" alt="" loading="lazy" />';
}
function otherSetPieces(e) {
  return (e.setPieces || []).filter(p => p.id !== e.id);
}
function setPiecesBlock(e) {
  if (!e || !e.setName) return '';
  const others = otherSetPieces(e);
  return '<div class="ref">【套装】' + escapeHtml(e.setName) + (e.jobName ? ' · ' + escapeHtml(e.jobName) : '') + '</div>' +
    relatedEquipHtml(others);
}
function relatedEquipHtml(list) {
  if (!list || !list.length) return '';
  return '<div class="related-equips">' + list.map(e => {
    const qc = (DATA.equips || []).find(x => x.id === e.id) || e;
    const { nc, rc } = qualityStyle(qc);
    const label = e.partName ? (e.partName + ' · ' + e.name) : ((e.qualityName ? e.qualityName + '·' : '') + e.name);
    return '<span class="rel-eq" style="border-color:' + escapeHtml(rc || nc || 'var(--line)') + '">' +
      (e.iconSrc ? '<img src="' + escapeHtml(e.iconSrc) + '" alt="" />' : '') +
      '<span style="color:' + escapeHtml(nc || 'inherit') + '">' + escapeHtml(label) + '</span></span>';
  }).join('') + '</div>';
}
function stackBadge(tag) {
  if (tag === 'layer') return '<span class="affix-stack layer" title="异常/强化层数，重复触发会叠层">可叠层</span>';
  if (tag === 'overlay') return '<span class="affix-stack overlay" title="限时增益/削弱，重复触发会新开一份并各自计时">可叠加</span>';
  return '';
}
function affixLinesHtml(lines) {
  if (!lines || !lines.length) return '';
  return '<div class="affix-list">' + lines.map(l => {
    const isSet = String(l.slot || '').indexOf('件套') >= 0;
    const isLegendFixed = String(l.slot || '') === '固定传说词缀';
    const textHit = q && ((l.des || '').toLowerCase().includes(q) || (l.abilityDes || '').toLowerCase().includes(q) || (l.abilityName || '').toLowerCase().includes(q));
    const matched = !isLegendFixed && !isSet && (l.matched || textHit);
    return '<div class="affix-line' + (matched ? ' matched' : '') + (isLegendFixed ? ' legend-fixed' : '') + '">' +
      '<span class="affix-slot' + (isSet ? ' set-bonus' : '') + (isLegendFixed ? ' legend-fixed' : '') + '">' + escapeHtml(l.slot || '词缀') + '</span>' +
      stackBadge(l.stackTag) +
      '<span>' + hl(l.des) + '</span>' +
      '</div>';
  }).join('') + '</div>';
}
function packEquipClient(e, matchedAffixIds) {
  const matchSet = new Set(matchedAffixIds || []);
  return {
    kind: 'equip',
    kindLabel: e.qualityName || '装备',
    name: e.name,
    title: e.name,
    des: e.fullDes,
    affixLines: (e.affixLines || []).map(l => ({ ...l, matched: matchSet.has(l.id) })),
    legendAffixCount: e.legendAffixCount,
    meta: [e.qualityName, e.partName, e.setName, e.jobName, e.legendAffixCount ? '传说词缀槽 ×' + e.legendAffixCount : ''].filter(Boolean),
    searchText: e.searchText,
    iconSrc: e.iconSrc,
    quality: e.quality,
    nameColor: e.nameColor,
    rectColor: e.rectColor,
    backColor: e.backColor,
    equipId: e.id,
    setName: e.setName || '',
    relatedEquips: otherSetPieces(e),
  };
}
function equipCardFromId(id, matchedAffixIds) {
  const e = (DATA.equips || []).find(x => x.id === id);
  if (!e) return '';
  return cardSearch(packEquipClient(e, matchedAffixIds));
}
function abilityAffixLinesHtml(rows) {
  if (!rows || !rows.length) return '';
  return '<div class="affix-list">' + rows.map(r => {
    const matched = q && (
      (r.des || '').toLowerCase().includes(q) ||
      (r.abilityDes || '').toLowerCase().includes(q) ||
      String(r.id).includes(q) ||
      (r.ownerNames || []).some(n => String(n).toLowerCase().includes(q))
    );
    const slot = r.slot || ((r.qualityName && r.qualityName !== '—') ? r.qualityName : (r.effectName || '词缀'));
    const ownerNote = (r.ownerNames && r.ownerNames.length)
      ? ' · 装备：' + r.ownerNames.join('、')
      : (r.slot === '专精' || r.slot === '天赋' ? ' · 来自天赋树（非装备）' : '');
    return '<div class="affix-line' + (matched ? ' matched' : '') + '">' +
      '<span class="affix-slot">' + escapeHtml(slot) + '</span>' +
      stackBadge(r.stackTag) +
      '<span>' + hl(r.des) + '</span>' +
      '<div style="color:var(--muted);font-size:11px;margin-top:2px">词缀 ID ' + r.id + ownerNote + '</div>' +
      '</div>';
  }).join('') + '</div>';
}
function cardSearch(x) {
  if (x.abilityTip) return cardAbilityTip(x);
  const { nc, rc } = qualityStyle(x);
  const kindStyle = (x.kind === 'equip' && nc)
    ? ' style="color:' + escapeHtml(nc) + ';border-color:' + escapeHtml(rc || nc) + '"'
    : '';
  const nameStyle = (x.kind === 'equip' && nc) ? ' style="color:' + escapeHtml(nc) + '"' : '';
  const matchedIds = x.affixIds && x.affixIds.length
    ? x.affixIds
    : (x.affixId ? [x.affixId] : []);
  const ownerTitle = x.kind === 'ability'
    ? '拥有该能力相关词缀的装备（名称 + 全部词缀）'
    : '固定拥有该词缀的装备（名称 + 全部词缀）';
  const ownerHtml = (x.ownerIds && x.ownerIds.length)
    ? '<div class="nested-title">' + ownerTitle + '</div><div class="nested-equips">' +
      x.ownerIds.map(id => equipCardFromId(id, matchedIds)).join('') + '</div>'
    : '';
  const poolIds = x.poolIds || [];
  const poolHtml = poolIds.length
    ? '<div class="nested-title">相关传说/神话底材 · ' + poolIds.length +
      '（固定词缀如下；传说槽可随到本能力相关词缀）</div><div class="nested-equips">' +
      poolIds.slice(0, 12).map(id => equipCardFromId(id, matchedIds)).join('') +
      (poolIds.length > 12
        ? '<button type="button" class="chip pool-more" data-pool="' + escapeHtml(poolIds.join(',')) +
          '" data-matched="' + escapeHtml(matchedIds.join(',')) +
          '">展开全部 ' + poolIds.length + ' 件底材</button>'
        : '') +
      '</div>'
    : '';
  let mainBody = '';
  if (x.kind === 'equip' && x.affixLines && x.affixLines.length) {
    mainBody = affixLinesHtml(x.affixLines);
  } else if (x.kind === 'ability' && x.affixRows && x.affixRows.length) {
    mainBody =
      (x.des ? '<div class="des">' + hl(x.des) + '</div>' : '') +
      '<div class="nested-title">该能力相关词缀全文</div>' +
      abilityAffixLinesHtml(x.affixRows);
  } else if (x.kind === 'skill') {
    mainBody = skillBodyHtml(x);
  } else {
    mainBody = '<div class="des">' + hl(x.des) + '</div>';
  }
  const titleText = hl(x.title || x.name);
  const kindHtml = '<span class="kind ' + kindClass(x.kindLabel) + '"' + kindStyle + '>' + escapeHtml(x.kindLabel) + '</span>';
  const nameHtml = '<span class="name"' + nameStyle + '>' + titleText + '</span>';
  const body =
    '<div class="title-row">' +
    (x.kind === 'equip' ? nameHtml + kindHtml : kindHtml + nameHtml) +
    '</div>' +
    mainBody +
    (x.kind === 'equip' && x.legendAffixCount
      ? '<div class="ref">传说词缀槽 ×' + x.legendAffixCount + '（掉落时随机填充）</div>'
      : '') +
    (x.kind === 'equip' && x.setName
      ? '<div class="ref">【套装】' + escapeHtml(x.setName) + '</div>'
      : '') +
    relatedEquipHtml(x.relatedEquips) +
    ownerHtml +
    poolHtml +
    (x.refDes && x.refDes !== x.des ? '<div class="ref">能力内部效果：' + hl(x.refDes) + '</div>' : '') +
    (x.meta && x.meta.length ? '<div class="tags">' + x.meta.map(m => '<span class="tag">' + escapeHtml(m) + '</span>').join('') + '</div>' : '');
  const cardBorder = (x.kind === 'equip' && rc) ? ' style="border-color:' + escapeHtml(rc) + '"' : '';
  if (x.iconSrc) {
    return '<div class="card has-icon"' + cardBorder + '>' + iconHtml(x.iconSrc) + '<div>' + body + '</div></div>';
  }
  return '<div class="card"' + cardBorder + '>' + body + '</div>';
}
function skillBodyHtml(x) {
  const tags = (x.tags || []).map(t => '<span class="tag">' + escapeHtml(t) + '</span>').join('');
  const lines = (x.lines || []).map(t => '<div class="affix-line"><span>' + hl(t) + '</span></div>').join('');
  const explains = (x.explains || []).filter(t => t && t !== x.des)
    .map(t => '<div class="affix-line"><span>' + hl(t) + '</span></div>').join('');
  return (tags ? '<div class="tags" style="margin:6px 0">' + tags + '</div>' : '') +
    (x.des ? '<div class="des">' + hl(x.des) + '</div>' : '') +
    (lines || explains ? '<div class="affix-list">' + lines + explains + '</div>' : '');
}
function cardSkill(x) {
  const lv = x.maxLevel ? '<span class="tag">Lv.' + x.maxLevel + '</span>' : '';
  const job = x.jobName ? '<span class="tag">' + escapeHtml(x.jobName) + '</span>' : '';
  const inner = '<div class="title-row"><span class="name">' + hl(x.name) + '</span>' +
    job + lv + '</div>' + skillBodyHtml(x);
  if (x.iconSrc) return '<div class="card has-icon">' + iconHtml(x.iconSrc) + '<div>' + inner + '</div></div>';
  return '<div class="card">' + inner + '</div>';
}
function cardEquip(x) {
  const { nc, rc, bc } = qualityStyle(x);
  const body =
    '<div class="title-row"><span class="name" style="color:' + escapeHtml(nc || 'inherit') + '">' + hl(x.name) + '</span>' +
    qTag(x) +
    (x.setName ? '<span class="tag" style="color:#8DC025">' + escapeHtml(x.setName) + '</span>' : '') +
    '<span class="tag">' + escapeHtml(x.partName) + '</span>' +
    (x.jobName ? '<span class="tag">' + escapeHtml(x.jobName) + '</span>' : '') +
    '<span class="tag">ID ' + x.id + '</span>' +
    (x.uniqueAffix ? '<span class="tag">专属词缀 ' + x.uniqueAffix + '</span>' : '') +
    '</div>' +
    affixLinesHtml(x.affixLines) +
    (x.legendAffixCount ? '<div class="ref">传说词缀槽 ×' + x.legendAffixCount + '</div>' : '') +
    setPiecesBlock(x) +
    (!x.affixLines.length ? '<div class="des">' + hl(x.fullDes || x.des || '（无专属描述）') + '</div>' : '');
  const style = ' style="border-color:' + escapeHtml(rc || 'var(--line)') + ';' + (bc ? 'background:linear-gradient(90deg,' + escapeHtml(bc) + 'aa,var(--panel) 140px);' : '') + '"';
  if (x.iconSrc) return '<div class="card has-icon"' + style + '>' + iconHtml(x.iconSrc) + '<div>' + body + '</div></div>';
  return '<div class="card"' + style + '>' + body + '</div>';
}
function equipDetail(x) {
  if (!x) return '';
  const { nc, rc, bc } = qualityStyle(x);
  return '<div class="detail-panel" style="border-color:' + escapeHtml(rc || 'var(--accent)') + ';' + (bc ? 'background:linear-gradient(90deg,' + escapeHtml(bc) + 'cc,var(--panel) 180px);' : '') + '">' +
    (x.iconSrc ? iconHtml(x.iconSrc, '') : '<div></div>') +
    '<div><div class="name" style="font-size:18px;font-weight:700;color:' + escapeHtml(nc || 'inherit') + '">' + escapeHtml(x.name) + '</div>' +
    '<div class="tags" style="margin-top:6px">' +
    qTag(x) +
    (x.setName ? '<span class="tag" style="color:#8DC025">' + escapeHtml(x.setName) + '</span>' : '') +
    '<span class="tag">' + escapeHtml(x.partName) + '</span>' +
    (x.jobName ? '<span class="tag">' + escapeHtml(x.jobName) + '</span>' : '') +
    '<span class="tag">ID ' + x.id + '</span>' +
    (x.icon ? '<span class="tag">' + escapeHtml(x.icon) + '</span>' : '') +
    '</div>' +
    affixLinesHtml(x.affixLines) +
    (x.legendAffixCount ? '<div class="ref">传说词缀槽 ×' + x.legendAffixCount + '</div>' : '') +
    setPiecesBlock(x) +
    '</div></div>';
}
function bindPoolMore() {
  listEl.querySelectorAll('.pool-more').forEach(btn => {
    btn.onclick = () => {
      const ids = (btn.getAttribute('data-pool') || '').split(',').map(Number).filter(Boolean);
      const matched = (btn.getAttribute('data-matched') || '').split(',').map(Number).filter(Boolean);
      const wrap = btn.parentElement;
      if (!wrap) return;
      wrap.innerHTML = ids.map(id => equipCardFromId(id, matched)).join('');
    };
  });
}
function qualityNeedsJobFilter(q) {
  return q === '套装' || q === '独特';
}
function addEquipFilters() {
  const parts = [...new Set(DATA.equips.map(x => x.partName))];
  addChip('全部部位', 'type', 'all', typeFilter);
  parts.forEach(t => addChip(t, 'type', t, typeFilter));
  const quals = [...new Set(DATA.equips.map(x => x.qualityName).filter(Boolean))]
    .sort((a, b) => {
      const ia = EQUIP_QUAL_ORDER.indexOf(a);
      const ib = EQUIP_QUAL_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
  addChip('全部品质', 'quality', 'all', qualityFilter, null, filters2El);
  quals.forEach(t => {
    const sample = DATA.equips.find(e => e.qualityName === t);
    const { nc } = qualityStyle(sample || {});
    addChip(t, 'quality', t, qualityFilter, nc, filters2El);
  });
  if (qualityNeedsJobFilter(qualityFilter)) {
    addChip('全部职业', 'job', 'all', jobFilter, null, filters3El);
    JOB_FILTER_NAMES.forEach(t => addChip(t, 'job', t, jobFilter, null, filters3El));
  } else {
    jobFilter = 'all';
  }
}
function matchEquipFilters(x) {
  if (typeFilter !== 'all' && x.partName !== typeFilter) return false;
  if (qualityFilter !== 'all' && x.qualityName !== qualityFilter) return false;
  if (jobFilter !== 'all' && x.jobName !== jobFilter) return false;
  return true;
}
function equipFilterLabel() {
  return (qualityFilter !== 'all' ? ' · ' + qualityFilter : '') +
    (jobFilter !== 'all' ? ' · ' + jobFilter : '') +
    (typeFilter !== 'all' ? ' · ' + typeFilter : '');
}
function renderGallery() {
  document.querySelector('main').classList.add('wide');
  addEquipFilters();
  const rows = DATA.equips.filter(x => matchEquipFilters(x) && hitEquip(x));
  rows.sort((a, b) => (a.part - b.part) || a.id - b.id);
  const selected = selectedEquipId != null ? DATA.equips.find(e => e.id === selectedEquipId) : null;
  metaEl.textContent = '装备图画廊 · ' + rows.length + ' 件（点击查看完整描述）' + equipFilterLabel();
  listEl.innerHTML = (selected ? equipDetail(selected) : '') +
    '<div class="gallery">' + rows.map(x => {
      const { nc, rc, bc } = qualityStyle(x);
      const st = 'border-color:' + escapeHtml(rc || 'var(--line)') + ';' +
        (bc ? 'background:' + escapeHtml(bc) + ';' : '') +
        (nc ? 'box-shadow:0 0 0 1px ' + escapeHtml(nc) + '33;' : '');
      return '<div class="g-item" data-id="' + x.id + '" style="' + st + '">' +
        (x.iconSrc ? '<img src="' + escapeHtml(x.iconSrc) + '" alt="' + escapeHtml(x.name) + '" loading="lazy" />' : '<div style="height:96px"></div>') +
        '<div class="g-name" style="color:' + escapeHtml(nc || 'inherit') + '">' + hl(x.name) + '</div>' +
        '<div class="g-meta" style="color:' + escapeHtml(nc || 'var(--muted)') + '">' + escapeHtml(x.partName) + (x.qualityName ? ' · ' + escapeHtml(x.qualityName) : '') + (x.setName ? ' · ' + escapeHtml(x.setName) : '') + '</div>' +
        '</div>';
    }).join('') + '</div>';
  listEl.querySelectorAll('.g-item').forEach(el => {
    el.onclick = () => {
      selectedEquipId = Number(el.getAttribute('data-id'));
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
  });
}

function renderAll() {
  addChip('全部', 'kind', 'all', kindFilter);
  addChip('装备', 'kind', 'equip', kindFilter);
  addChip('技能', 'kind', 'skill', kindFilter);
  addChip('天赋', 'kind', 'talent', kindFilter);

  if (!q) {
    metaEl.textContent = '请输入关键词；将按装备 / 技能 / 天赋完整描述分组展示';
    listEl.innerHTML = '<div class="empty">在上方搜索框输入，例如「重伤」</div><div class="hint">组队、双持、叠层上限、游戏内手册说明请打开 <a href="basics.html">常识手册</a>。也可切换到其它 Tab 浏览完整表数据。</div>';
    return;
  }

  let rows = DATA.searchItems.filter(x => {
    if (x.kind !== 'equip' && x.kind !== 'skill' && x.kind !== 'talent') return false;
    if (kindFilter !== 'all' && x.kind !== kindFilter) return false;
    return hit(x.searchText) || hit(x.title) || hit(x.name) || hit(x.des);
  });

  // 综合搜索下去重：同一能力若已有词缀全文且文案相同，可保留两者但按类型分组
  const byKind = {};
  for (const r of rows) {
    const k = r.kind === 'skill' ? 'skill' : r.kind;
    if (!byKind[k]) byKind[k] = [];
    byKind[k].push(r);
  }

  const parts = [];
  let total = 0;
  for (const k of KIND_ORDER) {
    const list = byKind[k] || [];
    if (!list.length) continue;
    total += list.length;
    parts.push('<div class="section-title">' + KIND_TITLE[k] + ' · ' + list.length + '</div>');
    parts.push(list.map(cardSearch).join(''));
  }
  metaEl.textContent = '关键词「' + qEl.value.trim() + '」共 ' + total + ' 条完整描述';
  listEl.innerHTML = parts.join('') || empty();
  bindPoolMore();
}

function render() {
  [...tabsEl.querySelectorAll('button.tab')].forEach((b, i) => b.classList.toggle('active', TABS[i] && TABS[i].id === tab));
  filtersEl.innerHTML = '';
  filters2El.innerHTML = '';
  filters3El.innerHTML = '';
  document.querySelector('main').classList.toggle('wide', tab === 'gallery');
  const searchWrap = document.getElementById('searchWrap');
  if (searchWrap) searchWrap.classList.remove('hidden');
  let rows = [];
  if (tab === 'all') {
    renderAll();
    return;
  }
  if (tab === 'gallery') {
    renderGallery();
    return;
  }
  if (tab === 'skill') {
    addChip('全部职业', 'type', 'all', typeFilter);
    ['战士', '猎人', '法师', '神官', '佣兵', '祭司'].forEach((t) => addChip(t, 'type', t, typeFilter));
    addChip('变体/改', 'quality', 'variant', qualityFilter);
    rows = DATA.skills.filter(x => {
      if (typeFilter !== 'all' && x.jobName !== typeFilter) return false;
      if (qualityFilter === 'variant' && !x.variant) return false;
      return hit(x.name) || hit(x.des) || hit(x.searchText) || (x.tags || []).some(t => hit(t));
    });
    metaEl.textContent = '共 ' + rows.length + ' 个技能';
    listEl.innerHTML = rows.map(x => cardSkill(x)).join('') || empty();
  } else if (tab === 'equip') {
    addEquipFilters();
    rows = DATA.equips.filter(x => matchEquipFilters(x) && hitEquip(x));
    metaEl.textContent = '共 ' + rows.length + ' 件装备' + equipFilterLabel();
    listEl.innerHTML = rows.map(x => cardEquip(x)).join('') || empty();
  } else if (tab === 'ability') {
    const cards = DATA.abilityCards || DATA.abilities;
    addChip('全部', 'type', 'all', typeFilter);
    ['战士', '猎人', '法师', '神官', '佣兵', '祭司'].forEach((t) => addChip(t, 'type', t, typeFilter));
    rows = cards.filter(x => {
      if (typeFilter !== 'all' && x.jobName !== typeFilter) return false;
      return hit(x.searchText) || hit(x.name) || hit(x.displayName) || hit(x.des) || hit(x.jobName) || hit(String(x.id));
    });
    metaEl.textContent = '共 ' + rows.length + ' 个天赋（6职业 × 12节点，展示满级数值）';
    listEl.innerHTML = rows.map(x => cardAbilityTip(x)).join('') || empty();
  } else {
    rows = DATA.attrs.filter(x => hit(x.name) || hit(x.des) || hit(String(x.id)));
    metaEl.textContent = '共 ' + rows.length + ' 条属性';
    listEl.innerHTML = rows.map(x => '<div class="card"><span class="name">' + hl(x.name) + '</span><span class="tag">ID ' + x.id + '</span><div class="des">' + hl(x.des) + '</div></div>').join('') || empty();
  }
}
function addChip(label, kind, value, current, color, parent) {
  const b = document.createElement('button');
  b.className = 'chip' + (current === value ? ' active' : '');
  b.textContent = label;
  if (color && current !== value) {
    b.style.color = color;
    b.style.borderColor = color;
  }
  if (color && current === value) {
    b.style.background = color;
    b.style.borderColor = color;
    b.style.color = '#111';
  }
  b.onclick = () => {
    if (kind === 'type') typeFilter = value;
    else if (kind === 'quality') {
      qualityFilter = value;
      if (value !== '套装' && value !== '独特') jobFilter = 'all';
    }
    else if (kind === 'job') jobFilter = value;
    else if (kind === 'kind') kindFilter = value;
    render();
  };
  (parent || filtersEl).appendChild(b);
}
function empty() { return '<div class="empty">没有匹配结果</div>'; }
render();
</script>
</body>
</html>`;

fs.writeFileSync(path.join(ROOT, 'index.html'), html);
console.log('wrote', path.join(ROOT, 'index.html'), fs.statSync(path.join(ROOT, 'index.html')).size);

const basicsJson = JSON.stringify({ manualKeys, basics }).replace(/</g, '\\u003c');
const basicsHtml = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>放置之路 · 常识手册</title>
<style>
:root {
  --bg: #0e1116;
  --panel: #171c24;
  --panel2: #1f2630;
  --line: #2b3442;
  --text: #e8edf4;
  --muted: #93a0b3;
  --accent: #d4a657;
}
* { box-sizing: border-box; }
html, body { margin: 0; background: var(--bg); color: var(--text); font: 15px/1.55 "Segoe UI", "Microsoft YaHei", sans-serif; }
header {
  position: sticky; top: 0; z-index: 5;
  background: linear-gradient(#141922ee, #141922cc);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid var(--line);
  padding: 16px 20px 12px;
}
h1 { margin: 0 0 4px; font-size: 22px; font-weight: 700; letter-spacing: .04em; }
.title-row { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px 16px; }
.credit { color: var(--muted); font-size: 13px; display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.credit strong { color: var(--text); font-weight: 600; }
.sub { color: var(--muted); font-size: 13px; margin-bottom: 4px; }
.wiki-nav {
  border: 1px solid var(--accent); color: var(--accent); background: transparent;
  padding: 6px 12px; border-radius: 999px; text-decoration: none;
  font-size: 13px; font-weight: 700;
}
.wiki-nav:hover { background: var(--accent); color: #1a1408; }
main { padding: 16px 20px 56px; max-width: 920px; margin: 0 auto; }
h2 {
  margin: 28px 0 10px; font-size: 16px; color: var(--accent);
  border-left: 3px solid var(--accent); padding-left: 8px; font-weight: 700;
}
h2:first-child { margin-top: 8px; }
.note { color: var(--muted); font-size: 13px; margin: 0 0 14px; }
.manual-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
}
.m-btn {
  border: 1px solid #3a332a;
  background: linear-gradient(#2a241c, #1c1813);
  color: #e6d3a8;
  min-height: 48px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: .06em;
  padding: 8px 4px;
}
.m-btn:hover { border-color: var(--accent); color: #fff; }
.m-btn.active {
  background: linear-gradient(#5a4a28, #3a3018);
  border-color: var(--accent);
  color: #fff4d4;
  box-shadow: 0 0 0 1px #d4a65788;
}
.manual-detail {
  margin-top: 12px;
  background: var(--panel);
  border: 1px solid var(--accent);
  border-radius: 10px;
  padding: 14px 16px;
  min-height: 88px;
}
.manual-detail .name { font-size: 18px; font-weight: 700; color: var(--accent); }
.manual-detail .des { margin-top: 8px; white-space: pre-wrap; line-height: 1.7; }
.manual-detail .explain { margin-top: 8px; color: var(--muted); font-size: 13px; }
.card {
  background: var(--panel); border: 1px solid var(--line); border-radius: 10px;
  padding: 12px 14px; margin-bottom: 8px;
}
.card .name { font-weight: 700; }
.card .des { margin-top: 8px; white-space: pre-wrap; font-size: 15px; line-height: 1.6; color: #f0f4fa; }
.kind {
  font-size: 12px; font-weight: 700; padding: 2px 8px; border-radius: 999px;
  background: var(--panel2); color: var(--accent); border: 1px solid #d4a65755;
  margin-right: 8px;
}
.tags { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px; }
.tag { font-size: 12px; color: var(--muted); background: var(--panel2); padding: 2px 8px; border-radius: 999px; }
@media (max-width: 640px) {
  .manual-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
</style>
</head>
<body>
<header>
  <div class="title-row">
    <h1>放置之路 · 常识手册</h1>
    <div class="credit">数据版本 <strong>${GAME_VERSION}</strong>　作者 <strong>elmagnifico</strong>　<a class="wiki-nav" href="index.html">返回百科</a></div>
  </div>
  <div class="sub">本页独立于百科搜索。上半是游戏内手册原文，下半是从表与战斗函数核对过的组 Build 硬规则。</div>
</header>
<main>
  <h2>游戏内手册</h2>
  <p class="note">对应游戏手册 5×5 词条（TManualKey）。点选查看官方说明。技能释放优先级：支援 &gt; 辅助 &gt; 精通 &gt; 基础。</p>
  <div class="manual-grid" id="manualGrid"></div>
  <div class="manual-detail" id="manualDetail"><div class="explain">点击上方词条，查看游戏内说明。</div></div>

  <h2>组 Build 硬规则</h2>
  <p class="note">数字来自 ${GAME_VERSION} 的常量、人物等级/品质表与战斗函数。手册未写的破盾与叠层硬顶等，记在这里。</p>
  <div id="ruleList"></div>
</main>
<script>
const DATA = ${basicsJson};
function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
}
const gridEl = document.getElementById('manualGrid');
const detailEl = document.getElementById('manualDetail');
const keys = DATA.manualKeys || [];
let selectedId = 0;

function showKey(id) {
  const item = keys.find(k => k.id === id);
  selectedId = id;
  [...gridEl.children].forEach(b => b.classList.toggle('active', Number(b.dataset.id) === id));
  if (!item) {
    detailEl.innerHTML = '<div class="explain">点击上方词条，查看游戏内说明。</div>';
    return;
  }
  detailEl.innerHTML =
    '<div class="name">' + escapeHtml(item.name) + '</div>' +
    '<div class="des">' + escapeHtml(item.des) + '</div>' +
    (item.explain ? '<div class="explain">' + escapeHtml(item.explain) + '</div>' : '');
  history.replaceState(null, '', '#' + encodeURIComponent(item.name));
}

keys.forEach(k => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'm-btn';
  b.dataset.id = String(k.id);
  b.textContent = k.name;
  b.onclick = () => showKey(k.id);
  gridEl.appendChild(b);
});

function pickFromHash() {
  const raw = decodeURIComponent((location.hash || '').replace(/^#/, '')).trim();
  if (!raw) { showKey(keys[0] && keys[0].id); return; }
  if (raw.startsWith('rule-')) {
    if (keys[0]) showKey(keys[0].id);
    history.replaceState(null, '', '#' + encodeURIComponent(raw));
    return;
  }
  const byId = keys.find(k => String(k.id) === raw);
  const byName = keys.find(k => k.name === raw);
  showKey((byId || byName || keys[0]).id);
}
window.addEventListener('hashchange', pickFromHash);
pickFromHash();

document.getElementById('ruleList').innerHTML = (DATA.basics || []).map(x => {
  const tags = (x.meta || x.tags || []).map(t => '<span class="tag">' + escapeHtml(t) + '</span>').join('');
  return '<div class="card" id="rule-' + escapeHtml(x.id) + '">' +
    '<div><span class="kind">常识</span><span class="name">' + escapeHtml(x.title) + '</span></div>' +
    '<div class="des">' + escapeHtml(x.des) + '</div>' +
    (tags ? '<div class="tags">' + tags + '</div>' : '') +
    '</div>';
}).join('');
{
  const raw = decodeURIComponent((location.hash || '').replace(/^#/, '')).trim();
  const target = raw.startsWith('rule-') ? document.getElementById(raw) : null;
  if (target) requestAnimationFrame(() => target.scrollIntoView());
}
</script>
</body>
</html>`;
fs.writeFileSync(path.join(ROOT, 'basics.html'), basicsHtml);
console.log('wrote', path.join(ROOT, 'basics.html'), fs.statSync(path.join(ROOT, 'basics.html')).size);
