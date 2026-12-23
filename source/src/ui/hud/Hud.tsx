import { useGameSnapshot } from '../hooks/useGameSnapshot';

interface Props {
  /** 是否暂停。由 App 的 onStateChange 实时传入，不读 250ms 轮询快照。 */
  paused: boolean;
}

/**
 * 场景 HUD（简洁版）。
 *
 * 只保留三样东西：
 * - 左上角区域名（SECTOR B）
 * - 右上角"时间 · 天气"一行
 * - 准星下方的交互提示 / 腾空 / 攀爬状态
 *
 * 长串操作说明、坐标、自动轮换倒计时都移出 HUD：
 * 操作说明在主菜单/暂停菜单各留一行；坐标和帧率属于调试信息，
 * 由 F3 打开 DevStatus 查看。
 */
export default function Hud({ paused }: Props) {
  const snap = useGameSnapshot();
  const p = snap.player;
  // weatherLabel 已经是合成后的「时间 · 天气」，不要再拼 timeLabel
  const env = snap.inSeaside ? '黄昏 · 海边小径' : snap.weatherLabel || snap.timeLabel;

  /// 照相模式：隐藏所有 HUD，只留一行退出/变焦提示
  if (snap.photoMode) {
    return (
      <div className="hud">
        <div className="hud__photo">
          <span className="hud__prompt-key">P</span> 退出照相 · 滚轮变焦
        </div>
      </div>
    );
  }

  return (
    <div className="hud">
      {!paused && (
        <>
          <div className="hud__sector">{snap.inSeaside ? 'SEASIDE' : 'SECTOR B'}</div>
          {env && <div className="hud__env">{env}</div>}

          {snap.portalPrompt ? (
            <div className="hud__prompt">{snap.portalPrompt}</div>
          ) : p?.nearDoor ? (
            <div className="hud__prompt">
              <span className="hud__prompt-key">E</span>
              {p.doorOpen ? '关门' : '开门'}
            </div>
          ) : snap.chairPrompt ? (
            <div className="hud__prompt">
              <span className="hud__prompt-key">E</span>
              {snap.chairPrompt === 'stand' ? '起身' : '坐下'}
            </div>
          ) : (
            p?.nearLadder &&
            !p.climbing && (
              <div className="hud__prompt">
                <span className="hud__prompt-key">SPACE</span>攀爬梯子
              </div>
            )
          )}

          {p && !p.grounded && !p.climbing && <div className="hud__state">AIRBORNE</div>}
          {p?.climbing && (
            <div className="hud__state">CLIMBING · W 上 / S 下 · SPACE 取消</div>
          )}
        </>
      )}
    </div>
  );
}
