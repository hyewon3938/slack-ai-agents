import type { Metadata, Viewport } from 'next';
import { THEME_COLOR, THEME_INIT_SCRIPT } from '@/lib/theme';
import './globals.css';

export const metadata: Metadata = {
  title: 'Life Dashboard',
  description: '일정 관리 대시보드',
  icons: {
    icon: '/favicon.png',
    apple: '/apple-touch-icon.png',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
  // 처음 값은 라이트 surface 색이다. 앱 셸과 로그인 화면이 지금 보이는 테마의 색으로 바꾼다(ADR-0072)
  themeColor: THEME_COLOR.light,
};

const PRETENDARD_CSS =
  'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // 인라인 스크립트가 그리기 전에 data-color-scheme을 달아서 서버 HTML과 속성이 다르다
    <html lang="ko" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="anonymous" />
        <link rel="stylesheet" href={PRETENDARD_CSS} crossOrigin="anonymous" />
      </head>
      <body className="bg-bg text-text antialiased">{children}</body>
    </html>
  );
}
