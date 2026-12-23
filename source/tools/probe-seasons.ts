/**
 * 季节预设校验（纯逻辑）。
 *
 * 季节是"一键切换"，它的正确性不是"能不能切"，而是：
 * 1. **四季表本身合法**（数值在范围内、飘落物 key 真实存在）；
 * 2. **季节之间不串味**（只有冬天有雪，别的季节 snowCover 必须是 0）；
 * 3. **冬天真的下雪 + 有积雪**（这是本轮用户明确要的功能）；
 * 4. **秋是严格基线**（默认季节必须完全不改画面，否则历史截图全作废）；
 * 5. `applySeasonToEnvironment` 只改色温/雾/曝光，不碰方向与强度。
 */
import {
  SEASONS,
  SEASON_ORDER,
  DEFAULT_SEASON,
  applySeasonToEnvironment,
  type SeasonEnvTarget,
} from '../src/game/infrastructure/data/seasonPresets.ts';
import { LEAF_STYLES } from '../src/game/infrastructure/data/leafPresets.ts';

let fail = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (!ok) fail++;
  console.log(`${ok ? '  ok  ' : '  FAIL'}  ${name}${detail ? '：' + detail : ''}`);
};

console.log('=== 季节预设校验 ===');

// ---- 1. 表结构 ----
check('四季齐全', SEASON_ORDER.length === 4, SEASON_ORDER.join(','));
check(
  '顺序 = 春夏秋冬',
  SEASON_ORDER.join(',') === 'spring,summer,autumn,winter',
  SEASON_ORDER.join(','),
);
check('默认季节在表里', SEASON_ORDER.includes(DEFAULT_SEASON), DEFAULT_SEASON);
check('默认季节是秋（基线）', DEFAULT_SEASON === 'autumn', DEFAULT_SEASON);
check(
  '每档 key 与索引一致',
  SEASON_ORDER.every((k) => SEASONS[k]?.key === k),
  SEASON_ORDER.map((k) => SEASONS[k]?.key).join(','),
);

// ---- 2. 数值范围 ----
{
  const inRange = (v: number, a: number, b: number) => Number.isFinite(v) && v >= a && v <= b;
  const bad: string[] = [];
  for (const key of SEASON_ORDER) {
    const s = SEASONS[key];
    if (!inRange(s.snowCover, 0, 1)) bad.push(`${key}.snowCover=${s.snowCover}`);
    if (!inRange(s.roadSnowScale, 0, 1)) bad.push(`${key}.roadSnowScale=${s.roadSnowScale}`);
    if (!inRange(s.groundCoverSnow, 0, 1)) bad.push(`${key}.groundCoverSnow=${s.groundCoverSnow}`);
    if (!inRange(s.foliageKeep.pine, 0, 1)) bad.push(`${key}.foliageKeep.pine=${s.foliageKeep.pine}`);
    if (!inRange(s.foliageKeep.broadleaf, 0, 1)) bad.push(`${key}.keep.broadleaf=${s.foliageKeep.broadleaf}`);
    if (!inRange(s.exposure, 0.8, 1.15)) bad.push(`${key}.exposure=${s.exposure}`);
    if (!inRange(s.fogTintAmount, 0, 1)) bad.push(`${key}.fogTintAmount=${s.fogTintAmount}`);
    /**
     * 色相倍率上限 1.5、下限 0.40：
     *
     * 线性反照率乘 1.5 已经会让 cel 阴影档一起推亮、树冠失去层次；
     * 再高就是"树冠在发光"。下限 0.40 留给冬季枯草（再低就黑成剪影）。
     */
    for (const [name, rgb] of [
      ['foliageTint', s.foliageTint],
      ['groundCoverTint', s.groundCoverTint],
      ['sunTint', s.sunTint],
      ['fogTint', s.fogTint],
    ] as const) {
      for (const c of rgb) {
        if (!inRange(c, 0.40, 1.5)) bad.push(`${key}.${name}=${c}`);
      }
    }
  }
  check('四季数值都在合法区间', bad.length === 0, bad.slice(0, 6).join(' / '));
}

// ---- 3. 飘落物映射必须真实存在 ----
{
  const missing = SEASON_ORDER.filter((k) => !(SEASONS[k].leafStyle in LEAF_STYLES));
  check(
    '每季的 leafStyle 都在飘落物表里',
    missing.length === 0,
    missing.join(','),
  );
  check(
    '季节→飘落物映射：春樱花 / 夏无 / 秋叶 / 冬雪',
    SEASONS.spring.leafStyle === 'sakura' &&
      SEASONS.summer.leafStyle === 'none' &&
      SEASONS.autumn.leafStyle === 'autumn' &&
      SEASONS.winter.leafStyle === 'snow',
    SEASON_ORDER.map((k) => SEASONS[k].leafStyle).join(','),
  );
}

// ---- 4. 雪只在冬天 ----
{
  const snowy = SEASON_ORDER.filter((k) => SEASONS[k].snowCover > 0);
  check('只有冬天有地面积雪', snowy.length === 1 && snowy[0] === 'winter', snowy.join(','));
  check(
    '冬季积雪拉满（1.0）',
    SEASONS.winter.snowCover === 1,
    String(SEASONS.winter.snowCover),
  );
  check(
    '路面积雪被踩化（< 草地）',
    SEASONS.winter.roadSnowScale > 0.4 && SEASONS.winter.roadSnowScale < 0.9,
    String(SEASONS.winter.roadSnowScale),
  );
  check(
    '冬季地被被雪埋住大半（> 0.6）',
    SEASONS.winter.groundCoverSnow > 0.6,
    String(SEASONS.winter.groundCoverSnow),
  );
  check(
    '冬季阔叶树大幅落叶（keep ≤ 0.4），松树常绿（≥ 0.8）',
    SEASONS.winter.foliageKeep.broadleaf <= 0.4 && SEASONS.winter.foliageKeep.pine >= 0.8,
    `阔叶 ${SEASONS.winter.foliageKeep.broadleaf} / 松 ${SEASONS.winter.foliageKeep.pine}`,
  );
  check(
    '冬季阔叶树完全落叶（keep = 0，不留红褐残叶）',
    SEASONS.winter.foliageKeep.broadleaf === 0,
    String(SEASONS.winter.foliageKeep.broadleaf),
  );
  check(
    '冬季曝光被压低（雪地反照率高，避免过曝）',
    SEASONS.winter.exposure < 0.98,
    String(SEASONS.winter.exposure),
  );
}

/**
 * 4b. 野花只在春天开。
 *
 * 花在远处只有几个像素，饱和度高时像一地彩色噪点；
 * 四季都开着会让"季节"这件事只在树冠上成立、草地永远一样。
 */
{
  const bloom = SEASON_ORDER.filter((k) => SEASONS[k].flowers);
  check('只有春天开花', bloom.length === 1 && bloom[0] === 'spring', bloom.join(','));
}

// ---- 5. 秋是严格基线 ----
{
  const a = SEASONS.autumn;
  const isOne = (rgb: [number, number, number]) => rgb.every((c) => c === 1);
  check(
    '秋：树冠/地被/太阳色温全部为 1（不改画面）',
    isOne(a.foliageTint) && isOne(a.groundCoverTint) && isOne(a.sunTint),
    `${a.foliageTint} / ${a.groundCoverTint} / ${a.sunTint}`,
  );
  check('秋：雾色强度 0、曝光 1、无雪', a.fogTintAmount === 0 && a.exposure === 1 && a.snowCover === 0);
  check(
    '秋：树冠不落叶（keep 全 1）',
    a.foliageKeep.pine === 1 && a.foliageKeep.broadleaf === 1,
  );
}

// ---- 6. 环境修正只改色温/雾/曝光 ----
{
  const base: SeasonEnvTarget = {
    sunColor: [1.0, 0.95, 0.85],
    hemiSky: [0.4, 0.45, 0.5],
    fogColor: [0.5, 0.55, 0.6],
    exposure: 1.0,
    starAmount: 0,
  };
  const clone = (): SeasonEnvTarget => ({
    sunColor: [...base.sunColor] as [number, number, number],
    hemiSky: [...base.hemiSky] as [number, number, number],
    fogColor: [...base.fogColor] as [number, number, number],
    exposure: base.exposure,
    starAmount: base.starAmount,
  });

  /// 秋：必须逐值不变
  {
    const w = clone();
    applySeasonToEnvironment(w, SEASONS.autumn);
    const same =
      w.sunColor.every((c, i) => c === base.sunColor[i]) &&
      w.hemiSky.every((c, i) => c === base.hemiSky[i]) &&
      w.fogColor.every((c, i) => c === base.fogColor[i]) &&
      w.exposure === base.exposure;
    check('秋：applySeasonToEnvironment 是恒等变换', same, JSON.stringify(w));
  }

  /// 冬：太阳偏冷（蓝通道相对变大）、雾被拉向冷色、曝光降低
  {
    const w = clone();
    applySeasonToEnvironment(w, SEASONS.winter);
    const baseRatio = base.sunColor[2] / base.sunColor[1];
    const winRatio = w.sunColor[2] / w.sunColor[1];
    check(
      '冬：太阳色温更冷（b/g 上升）',
      winRatio > baseRatio + 0.05,
      `${baseRatio.toFixed(3)} → ${winRatio.toFixed(3)}`,
    );
    check(
      '冬：雾色被拉向冷蓝（b 上升）',
      w.fogColor[2] > base.fogColor[2] + 0.02,
      `${base.fogColor[2].toFixed(3)} → ${w.fogColor[2].toFixed(3)}`,
    );
    check('冬：曝光被压低', w.exposure < base.exposure, `${base.exposure} → ${w.exposure}`);
  }

  /// 春：太阳偏暖（b/g 下降），曝光不变
  {
    const w = clone();
    applySeasonToEnvironment(w, SEASONS.spring);
    const baseRatio = base.sunColor[2] / base.sunColor[1];
    const sprRatio = w.sunColor[2] / w.sunColor[1];
    check(
      '春：太阳色温更暖（b/g 下降）',
      sprRatio < baseRatio - 0.01,
      `${baseRatio.toFixed(3)} → ${sprRatio.toFixed(3)}`,
    );
    check('春：曝光不变（只有雪天才需要压）', w.exposure === 1, String(w.exposure));
  }

  /**
   * 夜：季节雾色混入必须被抑制（starAmount = 1）。
   *
   * 冬雾的 fogTint（0.68/0.74/0.82）是白天标定的绝对灰度 ——
   * 夜里往上混会把冬夜变成"发光的大雾"，还会盖掉星点。
   * 判据：基线取夜晚的深蓝雾（0.016/0.022/0.045），
   * 冬季修正后雾色的最大分量必须仍 < 0.08（= 暗）；
   * 对照组（白天同一基线站不住脚，所以用同一函数 + starAmount 0
   * 施加在同一深色基线上，证明若不抑制就会亮到 0.2 以上）。
   */
  {
    const darkBase = (): SeasonEnvTarget => ({
      sunColor: [0.42, 0.5, 0.7],
      hemiSky: [0.02, 0.03, 0.062],
      fogColor: [0.016, 0.022, 0.045],
      exposure: 1.3,
      starAmount: 1,
    });
    const wNight = darkBase();
    applySeasonToEnvironment(wNight, SEASONS.winter);
    const nightMax = Math.max(...wNight.fogColor);
    check(
      '夜：季节雾色被抑制（冬夜雾仍然暗，不发光）',
      nightMax < 0.08,
      `雾最大分量 ${nightMax.toFixed(3)}（>0.2 说明抑制失效）`,
    );

    const wDay = darkBase();
    wDay.starAmount = 0;
    applySeasonToEnvironment(wDay, SEASONS.winter);
    const dayMax = Math.max(...wDay.fogColor);
    check(
      '对照：同一基线白天修正会把雾拉亮（证明抑制确实起作用）',
      dayMax > nightMax * 2,
      `白天 ${dayMax.toFixed(3)} vs 夜 ${nightMax.toFixed(3)}`,
    );

    /// 太阳色温的乘法不抑制：夜里月光仍然变得更冷（冬），但数值保持暗
    check(
      '夜：月光色温仍受季节调制（乘法不受抑制）',
      wNight.sunColor[2] / wNight.sunColor[1] > 0.42 / 0.5,
      `b/g = ${(wNight.sunColor[2] / wNight.sunColor[1]).toFixed(3)}`,
    );
  }
}

// ---- 7. 冬夏差异必须"看得见" ----
{
  const winter = SEASONS.winter;
  const summer = SEASONS.summer;
  const dist = (a: [number, number, number], b: [number, number, number]) =>
    Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  check(
    '冬夏树冠色差明显（欧氏距离 > 0.12）',
    dist(winter.foliageTint, summer.foliageTint) > 0.12,
    dist(winter.foliageTint, summer.foliageTint).toFixed(3),
  );
  check(
    '冬夏草色差明显（欧氏距离 > 0.2）',
    dist(winter.groundCoverTint, summer.groundCoverTint) > 0.2,
    dist(winter.groundCoverTint, summer.groundCoverTint).toFixed(3),
  );
}

/**
 * 8. 强调树：春天樱花、秋天枫。
 *
 * 用户明确要"春天有樱花树，秋天有枫树"。实现上是按每棵树的叶色偏移
 * 挑一批**重着色**（不是新增树种，理由见 SeasonAccent 的注释），
 * 所以这里要守住三件事：
 *
 * 1. 只有春/秋有强调（夏天全是绿、冬天只剩枝干，都不该有粉色或红色）；
 * 2. **色相方向**对：樱花必须红>绿（粉），枫必须红≫绿（红橙）；
 * 3. 阈值够高 —— 覆盖率过大会变成"整片林子一个色"，
 *    而过低（接近 1）则一棵都选不中，看起来像功能没生效。
 */
{
  const chroma = (c: [number, number, number]) => c[0] / Math.max(1e-6, c[1]);

  check(
    '只有春秋有强调树（夏/冬为 null）',
    SEASONS.spring.accent.color !== null &&
      SEASONS.autumn.accent.color !== null &&
      SEASONS.summer.accent.color === null &&
      SEASONS.winter.accent.color === null,
    SEASON_ORDER.map((k) => (SEASONS[k].accent.color ? '有' : '无')).join('/'),
  );

  const springC = SEASONS.spring.accent.color!;
  const autumnC = SEASONS.autumn.accent.color!;

  check(
    '樱花：红 > 绿（是花不是叶）',
    springC[0] > springC[1],
    `r/g = ${chroma(springC).toFixed(2)}`,
  );
  check(
    '樱花：蓝分量在（粉而不橙）',
    springC[2] > autumnC[2] * 2,
    `春 b=${springC[2]} vs 秋 b=${autumnC[2]}`,
  );
  check(
    '枫：红远高于绿（红枫不是橙黄）',
    chroma(autumnC) > 3,
    `r/g = ${chroma(autumnC).toFixed(2)}`,
  );
  check(
    '强调阈值够高（樱花只挑最暖的一批：≥ 0.6）',
    SEASONS.spring.accent.start >= 0.6 && SEASONS.spring.accent.start <= 0.92,
    String(SEASONS.spring.accent.start),
  );
  check(
    '强调强度 < 1（保留一点本色，不变成纯色块）',
    SEASONS.spring.accent.strength < 1 && SEASONS.autumn.accent.strength < 1,
    `${SEASONS.spring.accent.strength} / ${SEASONS.autumn.accent.strength}`,
  );
  check(
    '强调色是"受光档"量级（不会把树冠点亮成自发光）',
    Math.max(...springC) <= 0.42 && Math.max(...autumnC) <= 0.42,
    `${Math.max(...springC)} / ${Math.max(...autumnC)}`,
  );
}

console.log('');
console.log(fail === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${fail} 项)`);
process.exit(fail === 0 ? 0 : 1);
