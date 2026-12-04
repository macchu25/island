import { useId, useRef, useState, type CSSProperties } from 'react';
import { useLogout } from '../api/queries';
import { CloseIcon, ExitIcon, SpeakerIcon } from '../hud/icons';
import { useIslandCManifest } from '../island/c/manifest';
import { sweepEnabled, urlOverridesQuality, type Level } from '../island/c/quality';
import { setQualityPref, useLevelInUse, useQualityPref, type QualityPref } from '../island/c/qualityPref';
import { islandVariant } from '../island/c/variant';
import { useSoundSettings } from '../sound/useSoundSettings';
import { useModalLayer } from '../ui';

/** The quality options, in order: automatic, then levels 0 to 4 of the ladder. */
export const QUALITY_OPTIONS: { pref: QualityPref; label: string }[] = [
  { pref: 'auto', label: 'Tự động' },
  { pref: 0, label: 'Tối thiểu' },
  { pref: 1, label: 'Thấp' },
  { pref: 2, label: 'Vừa' },
  { pref: 3, label: 'Cao' },
  { pref: 4, label: 'Rất cao' },
];
const levelName = (l: Level) => QUALITY_OPTIONS.find((o) => o.pref === l)!.label;

/** One volume row: speaker, label, a real range input (0 to 100, step 1), the percent. */
function VolumeRow({ label, value, onChange }: { label: string; value: number; onChange(v: number): void }) {
  const id = useId();
  const pct = Math.round(value * 100);
  return (
    <div className="set-vol">
      <SpeakerIcon size={26} />
      <label htmlFor={id} className="set-vol-label">{label}</label>
      <input id={id} type="range" min={0} max={100} step={1} value={pct} onChange={(e) => onChange(Number(e.target.value) / 100)}
        className="set-range" style={{ '--p': `${pct}%` } as CSSProperties} />
      <output htmlFor={id} className="set-vol-out">{pct}%</output>
    </div>
  );
}

/**
 * "Cài đặt": a centred modal card over a dim layer, on the modal layer stack (everything behind is inert, Tab stays
 * inside, Escape or "Đóng" closes it, focus goes back to the command button). Volume (stored only: the game has no sound
 * yet), the graphics quality (the player's preference; "Đang dùng" is the level the island is really drawn at, which a
 * safety drop may put below the choice; choosing the chosen option again puts it back. On the classic island the control
 * is off; with a quality override in the URL it is off too and shows the stored choice), then "Đăng xuất".
 */
export function SettingsPanel({ onClose }: { onClose(): void }) {
  const layer = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const qualityName = useId();
  const onKeyDown = useModalLayer(layer, onClose, () => closeBtn.current);
  const logout = useLogout();
  const sound = useSoundSettings();
  const pref = useQualityPref();
  const inUse = useLevelInUse();
  // The ladder exists only on island C: not with `island=classic`, nor when island C fell back to the classic island.
  const [search] = useState(() => (typeof window === 'undefined' ? '' : window.location.search));
  const classicUrl = islandVariant(search) === 'classic';
  const manifestFailed = useIslandCManifest(!classicUrl).failed;
  const classic = classicUrl || manifestFailed;
  // The URL sets the quality (quality=, tier=, the development sweep): the choice is kept but changes nothing now.
  const urlLocked = urlOverridesQuality(search) || sweepEnabled(search, import.meta.env.DEV);
  const chosen: QualityPref = classic ? 'auto' : pref;

  return (
    <div ref={layer} role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={onKeyDown}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="map-ui set-layer fixed inset-0 z-30 flex overflow-y-auto p-6 font-body text-fg">
      <div className="set-card hud-panel">
        <div className="set-head">
          <h2 id={titleId} className="set-title font-display">Cài đặt</h2>
          <button ref={closeBtn} type="button" onClick={onClose} className="set-ghost">
            <CloseIcon size={20} />
            Đóng
          </button>
        </div>

        <h3 className="set-h">Âm lượng</h3>
        <div className="set-vols">
          <VolumeRow label="Tổng" value={sound.master} onChange={sound.setMaster} />
          <VolumeRow label="Nhạc" value={sound.music} onChange={sound.setMusic} />
          <VolumeRow label="Hiệu ứng" value={sound.sfx} onChange={sound.setEffects} />
        </div>

        <fieldset className="set-quality" disabled={classic || urlLocked}>
          <legend className="set-h">Chất lượng hình ảnh</legend>
          <div className="set-seg">
            {QUALITY_OPTIONS.map((o) => (
              <label key={String(o.pref)} className="set-seg-opt">
                <input type="radio" name={qualityName} value={String(o.pref)} checked={chosen === o.pref}
                  onChange={() => setQualityPref(o.pref)}
                  // A checked radio fires no change: a click on it sends the choice again (after a safety drop).
                  onClick={() => { if (chosen === o.pref) setQualityPref(o.pref); }}
                  className="set-seg-input" />
                <span>{o.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {!classic && inUse !== null && (
          <p className="set-note">Đang dùng: <b>{levelName(inUse)}</b></p>
        )}

        <div aria-hidden="true" className="set-rule" />
        <button type="button" onClick={() => logout.mutate(undefined)} disabled={logout.isPending} className="set-ghost set-ghost--wide">
          <ExitIcon size={22} />
          Đăng xuất
        </button>
      </div>
    </div>
  );
}
