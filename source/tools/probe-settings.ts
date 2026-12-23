/**
 * 设置存储校验（纯逻辑）。
 *
 * 重点验 `sanitizeSettings` —— 它是**唯一**把不可信输入
 * （localStorage 里被手改过的 JSON、旧版本结构、null）变成合法设置的关口。
 * 这个函数错了，症状是"游戏启动后某些设置莫名其妙"，极难排查。
 */
import { sanitizeSettings, DEFAULT_SETTINGS } from '../src/app/settings.ts';
import { DEFAULT_WEATHER } from '../src/game/infrastructure/data/weatherPresets.ts';
import { DEFAULT_TIME } from '../src/game/infrastructure/data/timePresets.ts';

let fail = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (!ok) fail++;
  console.log(`${ok ? '  ok  ' : '  FAIL'}  ${name}${detail ? '：' + detail : ''}`);
};

console.log('=== 设置存储校验 ===');

// 1. null / undefined / 非对象 一律回默认
for (const bad of [null, undefined, 42, 'x', [], true]) {
  const s = sanitizeSettings(bad);
  const same = Object.keys(DEFAULT_SETTINGS).every(
    (k) => s[k] === DEFAULT_SETTINGS[k],
  );
  check(`非法输入 ${JSON.stringify(bad)} 回退默认`, same);
}

// 2. 空对象 → 全默认
const empty = sanitizeSettings({});
check('空对象得到全部默认值', JSON.stringify(empty) === JSON.stringify(DEFAULT_SETTINGS));

// 3. 部分字段：给了的用给的，没给的用默认
const partial = sanitizeSettings({ volume: 0.5 });
check('部分字段：volume 生效', partial.volume === 0.5, String(partial.volume));
check('部分字段：sensitivity 保持默认', partial.sensitivity === DEFAULT_SETTINGS.sensitivity);

// 4. 超范围钳制（不是丢弃！丢弃会让玩家觉得"我调了没反应"）
const clamp = sanitizeSettings({ volume: 5, fov: 999, sensitivity: 99, weatherDwellScale: 100 });
check('volume 超上限钳制到 1', clamp.volume === 1, String(clamp.volume));
check('fov 超大钳制到 100', clamp.fov === 100, String(clamp.fov));
check('sensitivity 超大钳制到 0.012', clamp.sensitivity === 0.012, String(clamp.sensitivity));
check('weatherDwellScale 超大钳制到 10', clamp.weatherDwellScale === 10, String(clamp.weatherDwellScale));

const clampNeg = sanitizeSettings({ volume: -3, fov: -50, sensitivity: -1, weatherDwellScale: 0 });
check('volume 负值钳制到 0', clampNeg.volume === 0, String(clampNeg.volume));
check('fov 负值钳制到 40', clampNeg.fov === 40, String(clampNeg.fov));
check('sensitivity 负值钳制到 0.0004', clampNeg.sensitivity === 0.0004, String(clampNeg.sensitivity));
check('weatherDwellScale 0 钳制到 0.1（防止每帧狂切）', clampNeg.weatherDwellScale === 0.1, String(clampNeg.weatherDwellScale));

// 5. 类型错误 → 回默认
const wrongType = sanitizeSettings({
  volume: '0.5',
  muted: 'true',
  invertY: 1,
  fov: null,
  autoWeather: 'yes',
  weatherKey: 123,
});
check('volume 字符串类型回退默认', wrongType.volume === DEFAULT_SETTINGS.volume, String(wrongType.volume));
check('muted 字符串类型回退默认', wrongType.muted === DEFAULT_SETTINGS.muted);
check('invertY 数字类型回退默认', wrongType.invertY === DEFAULT_SETTINGS.invertY);
check('fov null 回退默认', wrongType.fov === DEFAULT_SETTINGS.fov);
check('autoWeather 字符串回退默认', wrongType.autoWeather === DEFAULT_SETTINGS.autoWeather);
check('weatherKey 数字回退默认', wrongType.weatherKey === DEFAULT_SETTINGS.weatherKey);

// 6. NaN / Infinity 必须挡住（它们会一路污染到 gain 与矩阵）
const nan = sanitizeSettings({ volume: NaN, fov: Infinity, sensitivity: -Infinity });
check('NaN 回退默认', nan.volume === DEFAULT_SETTINGS.volume, String(nan.volume));
check('Infinity 回退默认', nan.fov === DEFAULT_SETTINGS.fov, String(nan.fov));
check('-Infinity 回退默认', nan.sensitivity === DEFAULT_SETTINGS.sensitivity, String(nan.sensitivity));

// 7. 未知字段被丢弃（防止旧版本残留字段渗进新结构）
const extra = sanitizeSettings({ volume: 0.4, __legacy: 'junk', resolutionScale: 0.5 });
check('未知字段被丢弃', !('__legacy' in extra) && !('resolutionScale' in extra));
check('已知字段仍生效', extra.volume === 0.4, String(extra.volume));

// 8. 默认值本身必须能通过清洗（否则"恢复默认"会把值改掉）
const roundtrip = sanitizeSettings(JSON.parse(JSON.stringify(DEFAULT_SETTINGS)));
check(
  '默认值经清洗后不变（幂等）',
  JSON.stringify(roundtrip) === JSON.stringify(DEFAULT_SETTINGS),
);

/**
 * 9. 合法值不该被改动。
 *
 * 注意 `weatherKey` 与 `timeKey` 分别是两个维度里的合法 key ——
 * `dusk` 现在是**时间**，不是天气。这正好是本次拆分在设置层留下的
 * 最主要迁移点：旧版 localStorage 里存的 `weatherKey: "dusk"`
 * 必须被识别为非法并回退（见下一段断言）。
 */
const legit = {
  volume: 0.42,
  muted: true,
  sensitivity: 0.003,
  invertY: true,
  fov: 88,
  /**
   * 画质组：与 `sanitizeSettings` 的返回顺序保持一致（紧跟 fov）。
   * 这条断言比的是 JSON 字符串，键序不同就会假红 ——
   * 取**非默认值**是为了同时证明"这些字段真的被读进来了"。
   */
  pixelRatioCap: 1.5,
  shadowQuality: 'low',
  detailLevel: 'reduced',
  volumetric: false,
  autoWeather: false,
  weatherKey: DEFAULT_WEATHER,
  weatherDwellScale: 2,
  autoTime: false,
  timeKey: 'dusk',
  timeDwellScale: 3,
  /// 植被组（风力 / 飘落物）—— 新增字段必须同时进这份"合法值"基线，
  /// 否则这条断言会因为"多出一个默认字段"而假红
  windScale: 1.6,
  leafStyle: 'sakura',
  seasonKey: 'winter',
};
const kept = sanitizeSettings(legit);
check('合法值原样保留', JSON.stringify(kept) === JSON.stringify(legit), JSON.stringify(kept));

/**
 * 9b. 画质档位的校验必须是**离散**的，不是区间钳制。
 *
 * `pixelRatioCap: 0.3` 如果按 clampNum 处理会被"合法化"成下限，
 * 而 0.3 倍像素比在真实屏幕上糊到不可接受 —— 画质参数放过去
 * 等于给了一个没人该拿到的档位。字符串档位同理（`'ultra'` 不存在）。
 */
{
  const badQuality = sanitizeSettings({
    ...legit,
    pixelRatioCap: 0.3,
    shadowQuality: 'ultra',
    detailLevel: 'insane',
    volumetric: 'yes',
  });
  check(
    '非法画质档位逐项回退默认（不做区间钳制）',
    badQuality.pixelRatioCap === DEFAULT_SETTINGS.pixelRatioCap &&
      badQuality.shadowQuality === DEFAULT_SETTINGS.shadowQuality &&
      badQuality.detailLevel === DEFAULT_SETTINGS.detailLevel &&
      badQuality.volumetric === DEFAULT_SETTINGS.volumetric,
    `dpr=${badQuality.pixelRatioCap} shadow=${badQuality.shadowQuality} detail=${badQuality.detailLevel} vol=${badQuality.volumetric}`,
  );
}

/**
 * 10. **旧版本迁移**：`weatherKey: 'dusk'` 必须被回退。
 *
 * 这是拆分 weather/time 之后必须处理的实际问题 ——
 * 用户的 localStorage 里可能还存着旧结构（dusk 当时是一个"天气档"）。
 * 如果只按"是个短字符串"放行，这个脏值会一路传到
 * `SceneManager.setWeather`，被 `console.warn` 丢掉，
 * 表现为"设置里选的天气不生效，但也完全没有报错"。
 *
 * 现在校验绑定了真实 key 集合，脏值在**读取时**就回退成默认值。
 */
{
  const legacy = sanitizeSettings({ ...legit, weatherKey: 'dusk' });
  check(
    '旧存档 weatherKey="dusk" 被回退成默认天气（dusk 现在是时间）',
    legacy.weatherKey === DEFAULT_WEATHER,
    legacy.weatherKey,
  );

  const bogus = sanitizeSettings({ ...legit, weatherKey: 'sunny', timeKey: 'midnight' });
  check(
    '不存在的 key 一律回退默认（不会延迟到渲染层静默失败）',
    bogus.weatherKey === DEFAULT_WEATHER && bogus.timeKey === DEFAULT_TIME,
    `${bogus.weatherKey} / ${bogus.timeKey}`,
  );
}

/** 11. 二次清洗稳定（清洗后的值再清洗一次不变） */
check('二次清洗稳定', JSON.stringify(sanitizeSettings(kept)) === JSON.stringify(kept));

/** 12. 时间停留倍率也要钳制（与天气同一套规则） */
{
  const big = sanitizeSettings({ timeDwellScale: 999 });
  const zero = sanitizeSettings({ timeDwellScale: 0 });
  check(
    'timeDwellScale 钳制到 [0.1, 10]',
    big.timeDwellScale === 10 && zero.timeDwellScale === 0.1,
    `${big.timeDwellScale} / ${zero.timeDwellScale}`,
  );
}

/**
 * 13. 植被组：风力钳制 + 飘落物 key 校验。
 *
 * 风力的下钳 0.2 不是随手取值 —— 0 会让叶子的摆动项整体消失，
 * "没风"和"飘落物坏了"在画面上无法区分；0.2 保留一点点摆动，
 * 玩家调到最小仍能看出这是"有飘落物的世界"。
 */
{
  const hi = sanitizeSettings({ windScale: 99 });
  const lo = sanitizeSettings({ windScale: 0 });
  check(
    'windScale 钳制到 [0.2, 2.2]',
    hi.windScale === 2.2 && lo.windScale === 0.2,
    `${hi.windScale} / ${lo.windScale}`,
  );
  const bogusStyle = sanitizeSettings({ leafStyle: 'maple' });
  check(
    '不存在的 leafStyle 回退默认（秋叶）',
    bogusStyle.leafStyle === DEFAULT_SETTINGS.leafStyle,
    bogusStyle.leafStyle,
  );
}

/**
 * 14. 季节 key 校验。
 *
 * 季节是"一组联动状态"的入口，脏 key 必须在这里挡掉 ——
 * 否则它一路传到 `SceneManager.setSeason`，被回退成默认季节，
 * 表现为"设置里选冬天，进游戏还是秋天"，且没有任何报错。
 */
{
  const bogus = sanitizeSettings({ seasonKey: 'monsoon' });
  check(
    '不存在的 seasonKey 回退默认（秋）',
    bogus.seasonKey === DEFAULT_SETTINGS.seasonKey,
    bogus.seasonKey,
  );

  const all = ['spring', 'summer', 'autumn', 'winter'].map(
    (k) => sanitizeSettings({ seasonKey: k }).seasonKey,
  );
  check(
    '四季 key 全部合法（不会被误当脏值）',
    all.join(',') === 'spring,summer,autumn,winter',
    all.join(','),
  );
}

console.log('');
console.log(fail === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${fail} 项)`);
process.exit(fail === 0 ? 0 : 1);