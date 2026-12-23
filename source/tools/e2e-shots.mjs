/**
 * 视觉验收（开发工具）：用 Playwright 抓无人称视角截图。
 *
 * 这不是单元测试，是给人看的：布局挪动、天空/太阳、路面闪烁这三件事
 * 只能靠眼睛判断，所以脚本只负责"把相机放到指定位置并截图"。
 *
 * 用法：
 *   node tools/e2e-shots.mjs            # 默认 5 个机位
 *   node tools/e2e-shots.mjs sun        # 只拍太阳
 *
 * 依赖 playwright-core + 本机 Chrome（无需下载浏览器）。
 */
import { chromium } from 'playwright-core';
import { freshLoad } from './e2e-util.mjs';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, '.workbuddy', 'shots');
const URL_BASE = process.env.FPS_URL ?? 'http://localhost:5173/';

const CHROME_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];

function findBrowser() {
  for (const p of CHROME_CANDIDATES) if (fs.existsSync(p)) return p;
  throw new Error('未找到 Chrome/Edge，请设置 CHROME_PATH 环境变量');
}

/**
 * 机位：eye 是相机位置，look 是看向的目标。
 * 直接用页面里暴露的调试钩子改相机，不走游戏内的指针锁（headless 下不可靠）。
 */
const SHOTS = {
  spawn: {
    desc: '出生点视角（应看到：南北主路笔直、两侧无遮挡、太阳在右前上方）',
    eye: [0, 2.0, 30],
    look: [0, 1.6, -10],
  },
  crossroad: {
    desc: '十字路口（路面拼缝处，检查是否还闪）',
    eye: [0, 2.2, 22],
    look: [0, 0.2, 10],
  },
  building: {
    desc: '主路东侧街口：单层哨所 + 远处东北主楼与山丘天际线',
    eye: [6, 2.2, 26],
    look: [14, 3.5, 30],
  },
  doors: {
    /**
     * 教堂西立面（正门 + 钟楼 + 尖塔）。
     * 钟楼与中殿共墙后西立面在 x=-43.2；机位退到塔外 5m。
     */
    desc: '教堂西立面（正门 + 钟楼尖塔）',
    eye: [-48, 3.0, -10],
    look: [-26, 12.0, -10],
  },
  churchSide: {
    desc: '教堂侧廊与中殿屋面（检查双坡与披檐的关系）',
    eye: [-8, 4.5, 8],
    look: [-26, 8.0, -6],
  },
  village: {
    /**
     * 西南村舍群：C1/C2 两栋（y=−26.2 轴线）与门前院墙、烟囱一次看全。
     * 从东西路边上向西南望 —— 这是玩家沿主路往南走时第一眼看到的村庄。
     */
    desc: '西南村舍群（院墙 + 门前道 + 烟囱，检查"配套感"与墙色区分）',
    eye: [-2.0, 2.4, 15.0],
    look: [-18.0, 1.6, 26.0],
  },
  well: {
    desc: '水井与菜畦（井棚 + 菜园栏 + 菜畦西土径）',
    eye: [-6.0, 1.8, 25.0],
    look: [-12.0, 0.9, 34.0],
  },
  trail: {
    desc: '北径出林（铺装路在林缘收住、土径变窄钻进林子）',
    eye: [0.5, 2.2, -44],
    look: [1.5, 1.6, -70],
  },
  highrise: {
    desc: '东北四层主楼（检查楼层、窗户、坡屋顶）',
    eye: [24, 2.4, -14],
    look: [24, 10.0, -30],
  },
  facade: {
    /**
     * 东侧办公楼西立面（三层 × 多开间）。
     * 本轮窗洞放大到约 3.6m 宽、2.6m 高，并加了透明玻璃 ——
     * 这张图检查"大窗 + 玻璃存在感"：玻璃后应能看到室内暗面，
     * 玻璃本身只在边缘有一点高光，不能糊成一块板。
     */
    desc: '办公楼西立面（放大的透明大窗：应透过玻璃看到室内）',
    eye: [7.5, 3.0, -6],
    look: [20, 7.0, -6],
  },
  facadeWide: {
    desc: '办公楼西立面全景（整栋：三层大窗洞排布 + 玻璃反光）',
    eye: [-2, 7.0, -6],
    look: [20, 7.5, -6],
  },
  windowEye: {
    /**
     * 仓库南墙一扇窗的正视（4m，与窗心同高）。
     * 判"透明玻璃"：能透过玻璃看到 0.7m 墙厚形成的洞口侧壁与
     * 室内暗面；若玻璃不透明，这里会变成一块发白的板。
     */
    desc: '仓库南墙窗洞正视（透明玻璃：应透视到室内）',
    eye: [-18.55, 2.27, -25.0],
    look: [-18.55, 2.27, -29.0],
  },
  officeDoor: {
    desc: '办公楼西门（关闭：深门洞里的木框玻璃门）',
    eye: [8.6, 1.8, -4.4],
    look: [13.2, 1.4, -5.8],
    door: { building: '办公楼', side: 'west', open: false },
  },
  officeDoorOpen: {
    desc: '办公楼西门（打开：门板转进室内，门洞通透）',
    eye: [8.6, 1.8, -4.4],
    look: [13.2, 1.4, -5.8],
    door: { building: '办公楼', side: 'west', open: true },
  },
  clearing: {
    desc: '十字路口旁的空地（预留海棠树位：草坪平整、无高植/花）',
    eye: [0.5, 2.3, 14.0],
    look: [-15.0, 0.8, 1.5],
  },
  hill: {
    desc: '房区西北草甸望主山（看山形 + 山顶林窗，检查"小山堡"是否成立）',
    // 场地扩到 210 后主山从 (-42,-50) 挪到 (-64,-66)。
    // eye 放在**房区外缘的草甸**（-52,-36，距房区边界约 8m）：
    // 这里正好是 TOWN_TREE_CLEAR 缓冲带内，树少且矮，
    // 视线能穿过去看到山腰与山顶。站在 z=-20 拍到的全是教堂与仓库的墙。
    eye: [-64, 30, -30],
    look: [-64, 2.0, -70],
  },
  hilltop: {
    desc: '主山山顶望东南（山顶林窗 + 房区天际线，检查"站在山上看风景"）',
    // y 取 terrainHeight(-64,-66) 的实测值 6.5 + 眼高 1.7 ≈ 8.2，留 0.4 余量。
    eye: [-64, 8.6, -66],
    look: [-10, 2.0, 25],
  },
  sun: {
    desc: '太阳（正对太阳本体，检查圆盘/光晕/Mie 散射）',
    // 朝向必须与 SceneManager 的 SUN_POS(38, 76, 52) 一致。
    // 旧版写的是 (44, 76, -30) —— z 反了，相机一直在背对太阳拍，
    // 所以"太阳机位"里从来没有太阳（基线最亮只有 195，全是天空）。
    eye: [0, 2.0, 20],
    look: [117, 234, 160],
  },
  layout: {
    desc: '俯瞰全场（检查建筑与道路关系）',
    // 相机高度受雾限制：fogFar 190，从 78m 高处俯视时斜距约 90m，
    // 还在地平线雾带里，画面会被雾洗成一片。压到 52m 且看向场地中心偏北。
    eye: [0, 52, 40],
    look: [0, 0, -4],
  },
  /**
   * 全局两张：正俯视地图 + 斜鸟瞰。用于"整张图打标记"。
   *
   * 两个都开 `noFog`：fogFar 只有 190m，从 170m/80m 高空拍全场
   * 时远端斜距必然超饱和 —— 不临时清雾，半张地图是灰白的。
   * `scene.fog` 的逐帧写入有 instanceof 保护（见 SceneManager
   * applyEnvironment），置空不会崩帧；循环结束后恢复。
   *
   * 视口临时放大到 1920×1080（仍是 16:9，自由相机 aspect 不失真），
   * 否则 720p 下 210m 场地只占约 570px 高，没法定点标注。
   */
  map: {
    desc: '正俯视全局地图（清雾高空俯拍，供打标记）',
    eye: [0, 170, 0.6],
    look: [0, 0, 0],
    noFog: true,
    viewport: { width: 1920, height: 1080 },
  },
  overview: {
    desc: '斜鸟瞰全局（东南高角，建筑体量 + 树影 + 道路一次看全）',
    eye: [125, 85, 145],
    look: [-5, 0, -12],
    noFog: true,
    viewport: { width: 1920, height: 1080 },
  },
  car: {
    desc: '拉力轿跑（车辆停放在出生点东侧，检查外观/涂装/贴地）',
    // 车辆初始在 (7.5, 26)，车头朝北（+Z）。从东南侧低机位斜看整车。
    eye: [10, 2.2, 21],
    look: [7.5, 0.8, 26],
  },
  carFront: {
    desc: '拉力轿跑前 3/4（车头 + 涂装条纹 + 前脸格栅）',
    eye: [5.5, 1.6, 29],
    look: [7.5, 0.7, 24.5],
  },
  /**
   * ── 蓝花楹（用户参考图：紫色冠层的行道树）──
   * 定植 5 棵：主街西侧两棵（z −8.3 / −16.4）、
   * 办公楼西院两棵（z −13.2 / −16.5）、路口东北角一棵（z 17.6）。
   * 街景机位沿主路从南往北看，两侧紫冠应该排成一条花街。
   */
  jacaranda: {
    desc: '蓝花楹花街（主路两侧紫冠 + 教堂/办公楼做背景）',
    eye: [1.2, 2.0, 24.0],
    look: [0.5, 4.5, -16.0],
  },
  jacarandaDusk: {
    desc: '黄昏蓝花楹（参考图的暮色紫冠 + 暖窗，验花色不被暮光洗灰）',
    eye: [1.2, 2.0, 18.0],
    look: [0.5, 5.0, -16.0],
    time: 'dusk',
  },
  /**
   * ── 林荫街（用户："街道两旁有树"）──
   * 主路 x=±6.3 两列定植树：西列白桦（银白树干）+ 东列阔叶，
   * 从路中间往北看，两排树应在路缘外对称排开、冠缘不压车道。
   */
  street: {
    desc: '林荫主街（西列白桦 / 东列阔叶，两排夹道）',
    eye: [1.5, 2.2, 8.0],
    look: [-0.5, 3.2, -32.0],
  },
  sunset: {
    /**
     * 正对日落方位（dusk 太阳方位角 -46°、仰角 12°）。
     * 视线方向 ≈ (-0.72, 0.21, 0.69)，穿过西南村舍上方看晚霞：
     * 验"晚霞层云（横向云街）+ 金色 Mie 光带 + 村舍剪影"。
     */
    desc: '日落方向晚霞全景（层云横带 + 金色光晕 + 村舍）',
    eye: [-1.0, 2.0, 14.0],
    look: [-73.0, 23.0, 83.0],
    time: 'dusk',
  },
  /**
   * ── 立面精装验收（本轮窗口/门套/阳台/黄昏灯火）──
   * 默认档位仍是 afternoon；`time` 字段只为个别机位覆盖（如黄昏）。
   */
  balcony: {
    desc: '办公楼西立面二层阳台（底板/白栏杆/托架 + 大窗窗棂）',
    // 院内有 3 棵庭院树（含两棵红叶）正好挡在楼前，平视机位全被挡；
    // 抬到树冠之上（≈8.4m）从西北俯拍 3/4 角。
    eye: [6.2, 8.4, -9.0],
    look: [12.7, 4.7, -6.3],
  },
  villageTrim: {
    desc: '村舍#1 东门特写（门套/雨棚/门头灯/窗套/勒脚）',
    eye: [-8.2, 1.75, 24.0],
    look: [-12.2, 1.9, 24.0],
  },
  duskLights: {
    desc: '黄昏主街（窗内暖光 + 门头灯点亮，办公楼西立面）',
    eye: [1.0, 2.0, 4.0],
    look: [14.0, 6.0, -12.0],
    time: 'dusk',
  },
  duskDoor: {
    desc: '黄昏村舍门前（门头两盏灯亮起 + 窗内暖光）',
    eye: [-8.6, 1.75, 24.0],
    look: [-12.2, 1.9, 24.0],
    time: 'dusk',
  },
  /**
   * ── 夜晚（参考图：随机星点 + 地平线暖光带）──
   * nightSky 从主街朝北抬头看：满天随机星点、
   * 地平线上有城市辉光的暖带与山的剪影。
   */
  nightSky: {
    desc: '夜空星点（随机点星 + 城市辉光 + 山影）',
    eye: [0, 2.0, 26],
    look: [0, 40, -40],
    time: 'night',
  },
  nightStreet: {
    desc: '夜晚主街（窗内暖光是唯一暖色光源 + 冷月轮廓光）',
    eye: [1.0, 2.0, 4.0],
    look: [14.0, 9.0, -12.0],
    time: 'night',
  },
  bambooPath: {
    desc: '竹林小径（站在北径里沿路看：两侧竿墙合拢、土径钻进竹林）',
    eye: [0.4, 1.7, -77],
    look: [1.8, 1.8, -92],
  },
  bambooNear: {
    desc: '竹丛近景（节环、下深上浅的竿色、上半竿的叶蓬透光）',
    eye: [3.2, 1.7, -74],
    look: [-4.5, 4.0, -78],
  },
  /**
   * 爬山虎近景。坐标来自 probe-ivy 的同一份几何：
   * (-31, -31) 处那面 x=-31.35 的西墙（盒体 hz=2.02、墙高 4.2m），
   * 相机后撤 2.6m 正对墙面 —— 这个距离下叶片约 40px，
   * 能同时判"贴墙不飘"与"裂片形状像不像地锦"。
   */
  ivyWall: {
    desc: '墙面爬山虎近景（藤痕、绿~金~绛的秋色、贴墙不悬空）',
    eye: [-34.0, 1.7, -31],
    look: [-31.3, 2.2, -31],
  },
  /**
   * 林中平视。这条机位是为用户那句"我在树林里面走，明显感觉挡住
   * 视野了"专门加的：站在林子中间**水平**看出去（不是仰拍），
   * 能一眼判"抬高树冠、收陡侧枝"之后林下到底通不通。
   * 位置在东北丘与主山之间的林海里，视线穿过 40m 树群。
   */
  forestWalk: {
    desc: '林中平视（树冠抬高后的林下通透度）',
    eye: [26, 1.7, -70],
    look: [-16, 1.7, -74],
  },
  /**
   * 院落围栏。站在主路上正对办公楼院门（办公楼前道 z=-6 那条），
   * 一眼能判三件事：围栏有没有把院子圈住、院门是否真的对准小径、
   * 矮墙会不会挡住窗户的视线（probe-windows 也断言了这条）。
   */
  yard: {
    desc: '办公楼院落围栏（院门对门前道、0.5m 矮墙不遮窗）',
    eye: [4.6, 1.7, -6.0],
    look: [17.0, 2.4, -6.0],
  },
  /**
   * 足球场（用户："我圈住的地方弄个足球场"）。
   *
   * 机位站在西球门内 3m、沿场地长轴看向另一端球门 —— 这个角度
   * 一次看全：割草条纹、边线/中线/中圈/禁区/D 弧、两座球门、
   * 以及"场边是不是清干净了"（不该有树冠压进场内）。
   */
  pitch: {
    desc: '足球场（球门到球门的长轴视角，检查标线与清场）',
    eye: [-93, 1.7, 69],
    look: [-40, 1.5, 69],
  },
};

async function main() {
  const only = process.argv[2];
  fs.mkdirSync(OUT, { recursive: true });

  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH ?? findBrowser(),
    args: ['--enable-gpu', '--use-angle=default'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));

  await freshLoad(page, URL_BASE);

  // 等场景就绪：调试钩子由 App 在 game 创建后挂到 window.__fps
  await page.waitForFunction(() => Boolean(window.__fps?.game), { timeout: 30000 });
  // 等贴图注入完成（applyTextures 后 textures.has 为 true）
  await page.waitForFunction(() => window.__fps?.game?.textures?.has?.('wall_block'), {
    timeout: 30000,
  });
  // 环境贴图（IBL）烘焙在贴图注入之后异步完成；没等它拍出来的图里金属还是黑的
  await page.waitForFunction(
    () => Boolean(window.__fps?.game?.sceneManager?.scene?.environment),
    { timeout: 30000 },
  );
  await page.waitForTimeout(600);

  /**
   * 锁定环境档位再拍。
   *
   * `freshLoad` 只清设置、不锁定天气 —— 默认档位跟着自动轮换走，
   * 同一机位今天拍到晴天、明天拍到暴雨，两张图放一起没法比，
   * "亮度差 40%" 这种结论会直接被天气污染。
   * 这里显式关掉自动轮换并钉死 clear + afternoon：
   * 截图是**几何与植被的验收基准**，不是天气展示。
   */
  await page.evaluate(() => {
    window.__fps.setAutoWeather(false);
    window.__fps.setAutoTime(false);
    window.__fps.setWeather('clear', true);
    window.__fps.setTimeOfDay('afternoon', true);
  });
  await page.waitForTimeout(500);

  const names = only ? [only] : Object.keys(SHOTS);
  /**
   * 截图前必须把**所有** UI 层藏掉，否则拍到的是"UI 叠在场景上"。
   *
   * 这里踩过两次坑：
   *  1. `page.screenshot()` 与 `locator('canvas').screenshot()` 都会把 DOM UI
   *     一起合成进去（canvas 元素本身是透明的，UI 在它上面）。只隐藏
   *     `.viewport__overlay` 不够 —— `.main-menu` 是一整套独立的 DOM 树，
   *     带着边框、面板和暗色底，会把天空压成一片平涂。
   *  2. 蒙版存在时整幅画面亮度被压低 40% 以上，据此得出的"光照不够"
   *     结论全是错的（历史上就这样误判过一次）。
   *
   * 所以这里直接隐藏 canvas 之外的所有可见兄弟节点，一劳永逸。
   */
  await page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    const keep = new Set();
    // 保留 canvas 自身及其祖先链，其余一律隐藏
    let node = canvas;
    while (node && node !== document.body) {
      keep.add(node);
      node = node.parentElement;
    }
    const walk = (el) => {
      for (const child of el.children) {
        if (keep.has(child)) {
          walk(child);
        } else {
          child.style.display = 'none';
        }
      }
    };
    walk(document.body);
  });
  for (const name of names) {
    const shot = SHOTS[name];
    if (!shot) {
      console.warn(`未知机位 ${name}`);
      continue;
    }
    /**
     * 逐机位时间档：默认 afternoon（几何验收基准不变），
     * 个别机位（如 duskLights）用 `time` 覆盖以验证黄昏自发光。
     * `instant=true` 直接套档位，不走过渡动画。
     */
    await page.evaluate((t) => window.__fps.setTimeOfDay(t, true), shot.time ?? 'afternoon');
    if (shot.viewport) {
      await page.setViewportSize(shot.viewport);
      await page.waitForTimeout(300);
    }
    /**
     * `noFog` 机位（全局俯拍）临时摘掉场景雾：
     * 置空是安全的 —— applyEnvironment 对 scene.fog 有 instanceof 保护，
     * 恢复后材质自动带雾重编译。
     */
    await page.evaluate((noFog) => {
      const sm = window.__fps.game.sceneManager;
      if (noFog) {
        if (!window.__savedFog) {
          window.__savedFog = sm.scene.fog;
          sm.scene.fog = null;
        }
      } else if (window.__savedFog) {
        sm.scene.fog = window.__savedFog;
        window.__savedFog = null;
      }
    }, Boolean(shot.noFog));
    await page.evaluate(({ eye, look }) => {
      window.__fps.setFreeCamera(eye, look);
    }, shot);
    /**
     * 门状态机位：按建筑名/朝向找到对应门，直接设成开或关（instant）。
     * 用 `__fps.doors()` 的调试列表而不是硬编码下标 —— 门是按
     * BUILDINGS 顺序登记的，插一栋楼下标就全错。
     */
    if (shot.door) {
      const found = await page.evaluate(({ building, side, open }) => {
        const d = window.__fps
          .doors()
          .find((x) => x.building === building && x.side === side);
        if (!d) return false;
        window.__fps.setDoorOpen(d.index, open, true);
        return true;
      }, shot.door);
      if (!found) console.warn(`  未找到门 ${shot.door.building}/${shot.door.side}`);
      await page.waitForTimeout(120);
    }
    // 相机移动后至少渲染两帧再截
    await page.waitForTimeout(350);
    const file = path.join(OUT, `shot-${name}.png`);
    await page.screenshot({ path: file });
    console.log(`${name.padEnd(12)} ${shot.desc}`);
    console.log(`             -> ${path.relative(ROOT, file)}`);
  }

  /// 收尾：恢复视口与场景雾（全局机位临时改过）
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(() => {
    if (window.__savedFog) {
      window.__fps.game.sceneManager.scene.fog = window.__savedFog;
      window.__savedFog = null;
    }
  });

  /**
   * 门交互的运行时靶点检查（不是截图，是逻辑冒烟）：
   * 把玩家放到办公楼西门外 1.8m，调用与 E 键同一条入口
   * `doorSystem.tryToggle()`，确认"最近门 + 能开 + 提示状态"成立。
   * 真正按 E 的链路（InputManager → PlayerController）另有单测式探针，
   * 这里只保证运行时 DoorSystem 与物理位置对得上。
   */
  const doorCheck = await page.evaluate(() => {
    const g = window.__fps.game;
    const d = window.__fps
      .doors()
      .find((x) => x.building === '办公楼' && x.side === 'west');
    if (!d) return { ok: false, reason: '未找到办公楼西门' };
    window.__fps.setDoorOpen(d.index, false, true);
    g.physics.teleportPlayer(11.6, 1.1, -6);
    const toggled = g.doorSystem.tryToggle();
    const prompt = g.doorSystem.prompt;
    window.__fps.setDoorOpen(d.index, false, true);
    return {
      ok: toggled === true && prompt?.near === true && prompt?.open === true,
      toggled,
      prompt,
    };
  });
  console.log(
    `门交互靶点: ${doorCheck.ok ? '通过' : '失败'}（toggled=${doorCheck.toggled}, prompt=${JSON.stringify(doorCheck.prompt)}）`,
  );

  // 顺手报告音频状态（不影响截图）
  const audio = await page.evaluate(() => ({
    ready: window.__fps?.game?.audio?.isReady ?? null,
  }));
  console.log(`\n脚步音频: ${audio.ready === null ? '未加载' : audio.ready ? '就绪' : '失败（静音）'}`);

  if (errors.length) {
    console.log(`\n控制台错误 ${errors.length} 条：`);
    for (const e of errors.slice(0, 10)) console.log(`  ${e}`);
  } else {
    console.log('控制台无错误');
  }

  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});