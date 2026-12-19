import { useAppStore } from '../../store/useAppStore';
import { CardNote, CardRow, CardSection, CardSegment } from './ui';

/** 日历卡：一周从哪天开始 */
export function CalendarCardSettings({ id }: { id: string }) {
  const weekStart = useAppStore((state) => state.cardOptions[id]?.weekStart ?? 'mon');
  const setCardOptions = useAppStore((state) => state.setCardOptions);

  return (
    <CardSection title="日历排布" hint="只改这一张日历的周起始日，节假日和悬停详情不受影响。">
      <CardRow label="每周从哪天开始">
        <CardSegment
          label="日历周起始日"
          value={weekStart}
          options={[
            { value: 'mon', label: '周一' },
            { value: 'sun', label: '周日' },
          ]}
          onChange={(value) => setCardOptions(id, { weekStart: value })}
        />
      </CardRow>
      <CardNote>切换后表头与日期格会一起重排，今天的标记和节日小点仍然对齐。</CardNote>
    </CardSection>
  );
}