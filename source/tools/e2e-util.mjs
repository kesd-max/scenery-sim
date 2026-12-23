/**
 * 浏览器验收脚本的共享工具。
 *
 * ## 为什么需要 freshLoad
 *
 * 设置现在持久化在 localStorage 里（音量、FOV、天气档位、停留倍率…）。
 * 验收脚本如果不先清掉它，就会**继承上一次运行的状态**。
 *
 * 这类"跑一次能过、连跑两次挂"的 flaky 测试最难查 ——
 * 因为失败原因在**上一个进程**里。
 *
 * ## 如实说明：当前这层防护是"预防性"的，不是修某个已发生的故障
 *
 * 做对照实验（断开 helper + 预置脏设置）后，`e2e-weather` 与
 * `e2e-rain` **依然 PASS** —— 因为它们各自在开头就 `setWeather(k, true)`
 * 把所有档位覆盖一遍，起始状态被自己抹掉了。
 *
 * 之所以还是保留：任何新脚本、或某天有人觉得"开头那句 setWeather 多余"
 * 而删掉，就会立刻暴露。用一次 reload 的成本换掉这类未来故障是划算的。
 * 但如果哪天发现 freshLoad 有副作用，删掉它不会让现有验收变红。
 *
 * ## 为什么不用 addInitScript
 *
 * 它在**每次导航**（含 reload）之前都会执行。本会话在 e2e-settings 里
 * 踩过这个坑：想用它在每次跑前清设置，结果连"刷新后设置保留"
 * 那节也被清掉，4 项持久化断言全部误报 FAIL。
 *
 * 正确顺序：goto → 清 storage → reload（让页面以干净状态重新初始化）。
 */

/**
 * 加载页面并确保 localStorage 里没有任何遗留设置。
 *
 * @param {import('playwright-core').Page} page
 * @param {string} urlBase
 * @param {string} [storageKey] 要清理的设置键（默认与 settings.ts 一致）
 * @param {number} [settleMs] reload 后的额外等待（默认 0，由调用方自己等就绪）
 */
export async function freshLoad(page, urlBase, storageKey = 'scenery.settings.v1', settleMs = 0) {
  await page.goto(urlBase, { waitUntil: 'networkidle' });
  await page.evaluate((k) => {
    try {
      window.localStorage.removeItem(k);
    } catch {
      /* 隐私模式：存储不可用，本来也是默认值 */
    }
  }, storageKey);
  await page.reload({ waitUntil: 'networkidle' });
  if (settleMs > 0) await page.waitForTimeout(settleMs);
}