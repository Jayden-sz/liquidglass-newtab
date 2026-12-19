import { createContext, useContext, useEffect, type ReactNode } from 'react';

type DirtyReporter = (dirty: boolean) => void;

const CardSettingsDirtyContext = createContext<DirtyReporter | null>(null);

export function CardSettingsDirtyProvider({
  onDirtyChange,
  children,
}: {
  onDirtyChange: DirtyReporter;
  children: ReactNode;
}) {
  return <CardSettingsDirtyContext.Provider value={onDirtyChange}>{children}</CardSettingsDirtyContext.Provider>;
}

/** 单卡设置里的草稿输入用它上报脏状态，关闭抽屉前会先确认。 */
export function useCardSettingsDirty(dirty: boolean) {
  const report = useContext(CardSettingsDirtyContext);
  useEffect(() => {
    if (!report) return;
    report(dirty);
    return () => report(false);
  }, [dirty, report]);
}