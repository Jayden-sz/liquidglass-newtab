import { useEffect, useState } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { useCardSettingsDirty } from './dirty';
import { CardNote, CardRow, CardSection, CardToggle } from './ui';
import { GrantButton } from '../GrantButton';
import { isPermissionGranted, requestOptional } from '../../lib/permissions';
import { useT } from '../../i18n/useT';

/** 天气卡：定位与城市兜底。只影响取数，不改卡片尺寸 */
export function WeatherCardSettings() {
  const weather = useAppStore((state) => state.weather);
  const setWeather = useAppStore((state) => state.setWeather);
  const pushToast = useAppStore((state) => state.pushToast);
  const [cityDraft, setCityDraft] = useState(weather.city);
  const [geoDenied, setGeoDenied] = useState(false);
  const tr = useT();

  useEffect(() => setCityDraft(weather.city), [weather.city]);
  useCardSettingsDirty(cityDraft.trim() !== weather.city);

  useEffect(() => {
    let alive = true;
    void isPermissionGranted('geolocation').then((ok) => {
      if (alive) setGeoDenied(!ok);
    });
    return () => {
      alive = false;
    };
  }, []);

  /** geolocation 是可选项：开启「使用当前位置」时必须在点击手势里申请，被拒绝就退回城市查询 */
  const toggleGeo = async (value: boolean) => {
    if (!value) {
      setGeoDenied(false);
      setWeather({ useGeo: false, lat: null, lon: null, label: '' });
      return;
    }
    const ok = await requestOptional(['geolocation']);
    setGeoDenied(!ok);
    if (!ok) {
      setWeather({ useGeo: false, lat: null, lon: null, label: '' });
      pushToast({ title: tr('gate.geo.denied', { city: weather.city || '深圳' }), tone: 'info' });
      return;
    }
    setWeather({ useGeo: true, lat: null, lon: null, label: '' });
  };

  const applyCity = () => {
    const city = cityDraft.trim() || weather.city;
    setWeather({ useGeo: false, city, lat: null, lon: null, label: '' });
    setCityDraft(city);
    pushToast({ title: `城市已设为 ${city}`, tone: 'ok' });
  };

  return (
    <CardSection title="城市与定位" hint="定位只用来取经纬度；拒绝授权时用城市名兜底。">
      <CardRow label="使用当前位置">
        <CardToggle
          checked={weather.useGeo}
          onChange={(value) => void toggleGeo(value)}
          label="天气使用当前位置"
        />
      </CardRow>
      {geoDenied && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.1] bg-white/[0.05] px-2.5 py-2" data-permission-degraded="geolocation">
          <p className="text-[10.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.6)]">
            {tr('gate.geo.denied', { city: weather.city || '深圳' })}
          </p>
          <GrantButton
            permission="geolocation"
            compact
            label={tr('gate.geo.grant')}
            onGranted={() => {
              setGeoDenied(false);
              setWeather({ useGeo: true, lat: null, lon: null, label: '' });
            }}
          />
        </div>
      )}
      <div className="flex gap-2">
        <input
          value={cityDraft}
          onChange={(event) => setCityDraft(event.target.value.slice(0, 24))}
          onKeyDown={(event) => {
            if (event.key === 'Enter') applyCity();
          }}
          placeholder="城市名，如 深圳"
          aria-label="天气城市"
          className="h-8 min-w-0 flex-1 rounded-lg border border-white/[0.12] bg-white/[0.08] px-2.5 text-[12px] text-[rgb(var(--lg-fg-rgb))] placeholder:text-[rgb(var(--lg-fg-rgb)/0.5)] focus:border-white/[0.3] focus:outline-none"
        />
        <button
          type="button"
          onClick={applyCity}
          className="h-8 shrink-0 rounded-lg border border-[#E4B863]/[0.4] bg-[#E4B863]/[0.15] px-3 text-[11.5px] text-[#F3DCA8] transition-colors duration-300 hover:bg-[#E4B863]/[0.24]"
        >
          应用
        </button>
      </div>
      <CardNote>副本天气卡共用这一份城市设置，不会各取一个地方。</CardNote>
    </CardSection>
  );
}