import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  cardId?: string;
}

interface State {
  error: Error | null;
}

/**
 * W5 §4.4：单卡错误边界——任何一张卡片渲染/生命周期抛错只影响自身，
 * 其余卡片与首屏继续可用；支持原地重置重试。
 */
export class WidgetErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // 只在本机控制台留诊断；不上报、不落盘
    console.error(`[widget:${this.props.cardId || 'unknown'}]`, error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    const en = typeof document !== 'undefined' && document.documentElement.lang === 'en-US';
    return (
      <div
        data-widget-error={this.props.cardId || 'unknown'}
        className="flex h-full w-full flex-col items-center justify-center gap-2 rounded-glass border border-[#FF453A]/30 bg-[#FF453A]/[0.08] p-3 text-center"
      >
        <p className="text-[12px] font-medium text-[rgb(var(--lg-fg-rgb))]">{en ? 'This card crashed' : '这张卡片出了点问题'}</p>
        <p className="text-[10.5px] leading-snug text-[rgb(var(--lg-fg-rgb)/0.6)]">
          {en ? 'Other cards keep working. Reset this card to retry.' : '其他卡片不受影响，可以重置这张卡重试。'}
        </p>
        <button
          type="button"
          onClick={() => this.setState({ error: null })}
          className="rounded-full border border-white/[0.16] bg-white/[0.08] px-3 py-1 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.85)] transition-colors hover:bg-white/[0.14]"
        >
          {en ? 'Reset card' : '重置卡片'}
        </button>
      </div>
    );
  }
}