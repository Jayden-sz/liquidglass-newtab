import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { dayKey, useAppStore } from '../store/useAppStore';
import { useDeskStore } from '../store/useDeskStore';
import { spring, useMotionOK, useTransition } from '../hooks/useMotion';

interface Quote {
  text: string;
  from: string;
}

/** 短句，不装深刻；都是能让人停一下的那种 */
const QUOTES: Quote[] = [
  { text: '把今天过好，明天自然会来。', from: '常识' },
  { text: '慢一点，也是在往前走。', from: '常识' },
  { text: '你只需要开始，剩下的交给时间。', from: '常识' },
  { text: '心里有光，脚下就不会太暗。', from: '常识' },
  { text: '先把能做的那一件做了。', from: '常识' },
  { text: '不必每一步都想清楚，走着走着就清楚了。', from: '常识' },
  { text: '风会记得一朵花的香。', from: '汪曾祺' },
  { text: '人间烟火气，最抚凡人心。', from: '汪曾祺' },
  { text: '生活明朗，万物可爱。', from: '汪曾祺' },
  { text: '愿你出走半生，归来仍是少年。', from: '佚名' },
  { text: '山高路远，看世界，也找自己。', from: '佚名' },
  { text: '一蓑烟雨任平生。', from: '苏轼' },
  { text: '也无风雨也无晴。', from: '苏轼' },
  { text: '且将新火试新茶，诗酒趁年华。', from: '苏轼' },
  { text: '此心安处是吾乡。', from: '苏轼' },
  { text: '人生如逆旅，我亦是行人。', from: '苏轼' },
  { text: '知足知不足，有为有不为。', from: '冰心' },
  { text: '路虽远，行则将至。', from: '古语' },
  { text: '不驰于空想，不骛于虚声。', from: '李大钊' },
  { text: '热爱可抵岁月漫长。', from: '佚名' },
  { text: '慢慢来，比较快。', from: '常识' },
  { text: '今天也要好好吃饭。', from: '常识' },
  { text: '把窗户打开，风会替你换一口气。', from: '常识' },
  { text: '世界很大，先把自己的小房间收拾好。', from: '常识' },
  { text: '愿你眼中有星辰，身边有微风。', from: '佚名' },
  { text: '与谁同坐，明月清风我。', from: '苏轼' },
  { text: '江上清风，山间明月，取之无禁。', from: '苏轼' },
  { text: '日子是过以后，不是过从前。', from: '刘震云' },
  { text: '所有的相遇，都是久别重逢。', from: '佚名' },
  { text: '你要做一个不动声色的大人了。', from: '村上春树' },
  { text: '且听风吟。', from: '村上春树' },
  { text: '无论走多远，别忘了为什么出发。', from: '常识' },
  { text: '星光不问赶路人，时光不负有心人。', from: '佚名' },
  { text: '先完成，再完美。', from: '常识' },
  { text: '把复杂的事拆成今天能做完的一小步。', from: '常识' },
  { text: '允许自己休息，也是效率的一部分。', from: '常识' },
  { text: '草木有本心，何求美人折。', from: '张九龄' },
  { text: '行到水穷处，坐看云起时。', from: '王维' },
  { text: '明月松间照，清泉石上流。', from: '王维' },
  { text: '愿你今天，遇到一点小小的好运气。', from: '常识' },
];

/** 用日期做种子：一天之内打开多少次都是同一句，点「换一句」才会动 */
function pick(length: number, day: string, shift: number): number {
  let hash = shift;
  for (let index = 0; index < day.length; index += 1) hash = (hash * 33 + day.charCodeAt(index)) % 100000;
  return hash % length;
}

export function QuoteWidget() {
  const shift = useDeskStore((state) => state.quoteShift);
  const shuffle = useDeskStore((state) => state.shuffleQuote);
  const pushToast = useAppStore((state) => state.pushToast);
  const today = dayKey(Date.now());
  const ok = useMotionOK();
  const t = useTransition(spring);
  const quote = useMemo(() => QUOTES[pick(QUOTES.length, today, shift)], [today, shift]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${quote.text} —— ${quote.from}`);
      pushToast({ title: '已复制这句', tone: 'ok' });
    } catch {
      pushToast({ title: '浏览器没有给剪贴板权限', tone: 'info' });
    }
  };

  return (
    <GlassCard className="group flex h-full w-full flex-col overflow-hidden p-4">
      <div className="flex shrink-0 items-center justify-between">
        <p className="text-[9.5px] font-medium uppercase tracking-[0.22em] text-[rgb(var(--lg-fg-rgb)/0.5)]">Today</p>
        <div className="flex items-center gap-0.5 opacity-0 transition-opacity duration-300 group-hover:opacity-100 focus-within:opacity-100">
          <button
            type="button"
            onClick={copy}
            aria-label="复制这句"
            title="复制"
            className="grid h-5 w-5 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.45)] hover:bg-white/[0.12] hover:text-[rgb(var(--lg-fg-rgb))]"
          >
            <svg width="9" height="9" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <rect x="1.6" y="1.6" width="6.4" height="6.4" rx="1.6" stroke="currentColor" strokeWidth="1.1" />
              <path d="M4 10.4h4.4A1.6 1.6 0 0 0 10 8.8V4.4" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
            </svg>
          </button>
          <button
            type="button"
            onClick={shuffle}
            aria-label="换一句"
            title="换一句"
            className="grid h-5 w-5 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.45)] hover:bg-white/[0.12] hover:text-[rgb(var(--lg-fg-rgb))]"
          >
            <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M1.6 3.4h2.2l4.4 5.2h2.2M8.2 3.4h2.2v2.2M1.6 8.6h2.2" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>

      <div className="relative mt-1 flex min-h-0 flex-1 flex-col justify-center">
        <span aria-hidden="true" className="pointer-events-none absolute -left-1 -top-2 text-[38px] leading-none text-[#E4B863]/[0.22]">
          “
        </span>
        <motion.p
          key={`${today}-${shift}`}
          initial={ok ? { opacity: 0, y: 8 } : { opacity: 1 }}
          animate={{ opacity: 1, y: 0 }}
          transition={t}
          className="relative px-3 text-[12.5px] font-medium leading-[1.7] tracking-[0.01em] text-[rgb(var(--lg-fg-rgb)/0.9)]"
        >
          {quote.text}
        </motion.p>
        <motion.p
          key={`from-${today}-${shift}`}
          initial={ok ? { opacity: 0 } : { opacity: 1 }}
          animate={{ opacity: 1 }}
          transition={{ ...t, delay: 0.08 }}
          className="mt-1.5 px-3 text-right text-[9px] tracking-[0.18em] text-[rgb(var(--lg-fg-rgb)/0.42)]"
        >
          {quote.from}
        </motion.p>
      </div>
    </GlassCard>
  );
}