import { useAppStore } from '../../store/useAppStore';
import { CardNote, CardRow, CardSection, CardSegment, CardToggle } from './ui';

/** 时钟卡：12/24 小时制与秒标 */
export function ClockCardSettings({ id }: { id: string }) {
  const options = useAppStore((state) => state.cardOptions[id]);
  const setCardOptions = useAppStore((state) => state.setCardOptions);
  const use24h = options?.clock24 !== false;
  const showSeconds = options?.clockSeconds !== false;

  return (
    <CardSection title="时间怎么读" hint="只改这一张时钟，不影响其它卡。">
      <CardRow label="小时制">
        <CardSegment
          label="时钟小时制"
          value={use24h ? '24' : '12'}
          options={[
            { value: '24', label: '24 小时' },
            { value: '12', label: '12 小时' },
          ]}
          onChange={(value) => setCardOptions(id, { clock24: value === '24' })}
        />
      </CardRow>
      <CardRow label="显示秒标" hint="关掉后右侧的小圆点会换成呼吸光点">
        <CardToggle
          checked={showSeconds}
          onChange={(value) => setCardOptions(id, { clockSeconds: value })}
          label="时钟显示秒标"
        />
      </CardRow>
      <CardNote>12 小时制会在小时前加「上午 / 下午」，不挤占主数字。</CardNote>
    </CardSection>
  );
}