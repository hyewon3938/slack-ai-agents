import { AppShell } from '@/components/ui/app-shell';

/** 하위 페이지(캘린더·백로그·카테고리) 메뉴는 앱 셸이 섹션 설정(`lib/sections.ts`)으로 그린다 */
export default function SchedulesLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell>
      <div className="flex flex-1 flex-col">{children}</div>
    </AppShell>
  );
}
