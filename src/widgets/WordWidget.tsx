import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { dayKey, useAppStore } from '../store/useAppStore';
import { useDeskStore } from '../store/useDeskStore';
import { dailyIndex } from '../lib/daily';
import { spring, useMotionOK, useTransition } from '../hooks/useMotion';

interface Word {
  word: string;
  phonetic: string;
  meaning: string;
  example: string;
}

const WORDS: Word[] = [
  { word: 'serendipity', phonetic: '/ˌserənˈdɪpəti/', meaning: '意外发现美好事物的运气', example: 'Finding this cafe was pure serendipity.' },
  { word: 'liminal', phonetic: '/ˈlɪmɪnl/', meaning: '处于过渡状态的；临界感的', example: 'The platform at dawn feels liminal.' },
  { word: 'petrichor', phonetic: '/ˈpetrɪkɔːr/', meaning: '雨后泥土的气味', example: 'The garden smelled of petrichor.' },
  { word: 'sonder', phonetic: '/ˈsɒndə/', meaning: '意识到每个路人都有自己完整的人生', example: 'Standing in the crowd, she felt a sudden sonder.' },
  { word: 'ephemeral', phonetic: '/ɪˈfemərəl/', meaning: '短暂的；转瞬即逝的', example: 'Cherry blossoms are famously ephemeral.' },
  { word: 'halcyon', phonetic: '/ˈhælsiən/', meaning: '宁静美好的（时光）', example: 'Those halcyon summer days.' },
  { word: 'eloquent', phonetic: '/ˈeləkwənt/', meaning: '有说服力的；表达流畅的', example: 'A quiet, eloquent gesture.' },
  { word: 'resilient', phonetic: '/rɪˈzɪliənt/', meaning: '有复原力的；能扛事的', example: 'Kids are remarkably resilient.' },
  { word: 'wanderlust', phonetic: '/ˈwɒndəlʌst/', meaning: '想出去走走的强烈冲动', example: 'Spring always brings wanderlust.' },
  { word: 'mellifluous', phonetic: '/məˈlɪfluəs/', meaning: '（声音）柔美流畅的', example: 'Her mellifluous voice filled the room.' },
  { word: 'solace', phonetic: '/ˈsɒləs/', meaning: '安慰；慰藉', example: 'He found solace in old records.' },
  { word: 'lucid', phonetic: '/ˈluːsɪd/', meaning: '清晰的；头脑清醒的', example: 'A lucid explanation.' },
  { word: 'quaint', phonetic: '/kweɪnt/', meaning: '古雅可爱的；别致的老派', example: 'A quaint little bookshop.' },
  { word: 'reverie', phonetic: '/ˈrevəri/', meaning: '白日梦；出神', example: 'She was lost in reverie.' },
  { word: 'tranquil', phonetic: '/ˈtræŋkwɪl/', meaning: '安宁的；平静的', example: 'The lake was tranquil at dusk.' },
  { word: 'yearn', phonetic: '/jɜːn/', meaning: '渴望；怀念', example: 'To yearn for the sea.' },
  { word: 'bask', phonetic: '/bɑːsk/', meaning: '晒太阳；沉浸于', example: 'Bask in the afternoon light.' },
  { word: 'cordial', phonetic: '/ˈkɔːdiəl/', meaning: '热诚的；友好的', example: 'A cordial welcome.' },
  { word: 'diligent', phonetic: '/ˈdɪlɪdʒənt/', meaning: '勤勉的；用心的', example: 'A diligent student of the sky.' },
  { word: 'embrace', phonetic: '/ɪmˈbreɪs/', meaning: '拥抱；欣然接受', example: 'Embrace the quiet.' },
  { word: 'fathom', phonetic: '/ˈfæðəm/', meaning: '理解；揣摩', example: 'I cannot fathom why.' },
  { word: 'glisten', phonetic: '/ˈɡlɪsn/', meaning: '闪亮；泛着微光', example: 'Rain glistened on the leaves.' },
  { word: 'humble', phonetic: '/ˈhʌmbl/', meaning: '谦逊的；朴素的', example: 'A humble beginning.' },
  { word: 'immerse', phonetic: '/ɪˈmɜːs/', meaning: '沉浸；专心投入', example: 'Immerse yourself in the work.' },
  { word: 'jubilant', phonetic: '/ˈdʒuːbɪlənt/', meaning: '欢欣鼓舞的', example: 'The crowd was jubilant.' },
  { word: 'kindle', phonetic: '/ˈkɪndl/', meaning: '点燃；激起', example: 'Kindle a small curiosity.' },
  { word: 'linger', phonetic: '/ˈlɪŋɡə/', meaning: '逗留；迟迟不散', example: 'The scent lingered.' },
  { word: 'murmur', phonetic: '/ˈmɜːmə/', meaning: '低语；轻柔的持续声', example: 'The murmur of the stream.' },
  { word: 'nostalgia', phonetic: '/nɒˈstældʒə/', meaning: '怀旧；乡愁', example: 'A wave of nostalgia.' },
  { word: 'opulent', phonetic: '/ˈɒpjələnt/', meaning: '丰盛的；华丽的', example: 'An opulent sunset.' },
  { word: 'placid', phonetic: '/ˈplæsɪd/', meaning: '温和的；不起波澜的', example: 'A placid afternoon.' },
  { word: 'quiver', phonetic: '/ˈkwɪvə/', meaning: '轻颤；颤动', example: 'The leaves quivered.' },
  { word: 'radiant', phonetic: '/ˈreɪdiənt/', meaning: '容光焕发的；发光的', example: 'She looked radiant.' },
  { word: 'solitude', phonetic: '/ˈsɒlɪtjuːd/', meaning: '独处；清静', example: 'Solitude is not loneliness.' },
  { word: 'tender', phonetic: '/ˈtendə/', meaning: '温柔的；柔软的', example: 'A tender silence.' },
  { word: 'unfold', phonetic: '/ʌnˈfəʊld/', meaning: '展开；逐渐显现', example: 'Let the day unfold.' },
  { word: 'vivid', phonetic: '/ˈvɪvɪd/', meaning: '鲜明的；生动的', example: 'A vivid memory.' },
  { word: 'whimsy', phonetic: '/ˈwɪmzi/', meaning: '奇思妙想；轻盈的趣味', example: 'A touch of whimsy.' },
  { word: 'zeal', phonetic: '/ziːl/', meaning: '热忱；干劲', example: 'She worked with zeal.' },
  { word: 'brisk', phonetic: '/brɪsk/', meaning: '轻快的；清爽的', example: 'A brisk morning walk.' },
];

/** 每日一词：正面是词与音标，点一下翻到释义与例句 */
export function WordWidget() {
  const shift = useDeskStore((state) => state.wordShift);
  const next = useDeskStore((state) => state.nextWord);
  const pushToast = useAppStore((state) => state.pushToast);
  const [flipped, setFlipped] = useState(false);
  const ok = useMotionOK();
  const t = useTransition(spring);
  const word = WORDS[dailyIndex(WORDS.length, dayKey(Date.now()), shift)];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${word.word} ${word.phonetic} ${word.meaning}`);
      pushToast({ title: '单词已复制', tone: 'ok' });
    } catch {
      pushToast({ title: '剪贴板不可用', tone: 'info' });
    }
  };

  return (
    <GlassCard className="group flex h-full w-full flex-col overflow-hidden p-3.5">
      <div className="flex shrink-0 items-center justify-between">
        <p className="text-[9.5px] font-medium uppercase tracking-[0.2em] text-[rgb(var(--lg-fg-rgb)/0.55)]">Word</p>
        <div className="flex gap-0.5 opacity-0 transition-opacity duration-300 group-hover:opacity-100 focus-within:opacity-100">
          <button type="button" onClick={copy} aria-label="复制单词" className="grid h-5 w-5 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.45)] hover:bg-white/[0.12]">
            <svg width="9" height="9" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <rect x="1.6" y="1.6" width="6.4" height="6.4" rx="1.6" stroke="currentColor" strokeWidth="1.1" />
              <path d="M4 10.4h4.4A1.6 1.6 0 0 0 10 8.8V4.4" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => {
              next();
              setFlipped(false);
            }}
            aria-label="换一个单词"
            className="grid h-5 w-5 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.45)] hover:bg-white/[0.12]"
          >
            <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M1.6 3.4h2.2l4.4 5.2h2.2M8.2 3.4h2.2v2.2M1.6 8.6h2.2" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setFlipped((value) => !value)}
        aria-label={flipped ? '收起单词释义' : '查看单词释义'}
        className="relative mt-1 min-h-0 flex-1 text-left [perspective:600px] focus-visible:outline-none"
      >
        <motion.div
          animate={{ rotateY: flipped && ok ? 180 : 0 }}
          transition={{ type: 'spring', stiffness: 260, damping: 26 }}
          className="relative h-full w-full [transform-style:preserve-3d]"
        >
          <div className="absolute inset-0 flex flex-col justify-center [backface-visibility:hidden]">
            <AnimatePresence mode="wait">
              <motion.p
                key={word.word}
                initial={ok ? { opacity: 0, y: 6 } : { opacity: 1 }}
                animate={{ opacity: 1, y: 0 }}
                exit={ok ? { opacity: 0, y: -6 } : { opacity: 0 }}
                transition={t}
                className="break-words text-[19px] font-medium leading-tight tracking-tight text-[rgb(var(--lg-fg-rgb)/0.95)]"
              >
                {word.word}
              </motion.p>
            </AnimatePresence>
            <p className="mt-1 text-[9.5px] tracking-wide text-[rgb(var(--lg-fg-rgb)/0.45)]">{word.phonetic}</p>
            <p className="mt-2 text-[8px] text-[rgb(var(--lg-fg-rgb)/0.3)]">轻点看释义</p>
          </div>

          <div className="absolute inset-0 flex flex-col justify-center [backface-visibility:hidden] [transform:rotateY(180deg)]">
            <p className="text-[11.5px] leading-snug text-[rgb(var(--lg-fg-rgb)/0.9)]">{word.meaning}</p>
            <p className="mt-1.5 border-l border-[#E4B863]/40 pl-2 text-[9px] italic leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.5)]">
              {word.example}
            </p>
          </div>
        </motion.div>
      </button>
    </GlassCard>
  );
}