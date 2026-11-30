import type { ReactNode } from 'react'
import { App as AntApp, ConfigProvider, theme } from 'antd'
import enUS from 'antd/locale/en_US'
import zhCN from 'antd/locale/zh_CN'

interface UiProviderProps {
  children: ReactNode
  themeMode: 'light' | 'dark'
  accent: 'mint' | 'indigo' | 'amber' | 'rose'
  locale: 'zh-CN' | 'en'
}

const accents = {
  mint: { light: '#0f766e', dark: '#2dd4bf' },
  indigo: { light: '#4f46e5', dark: '#818cf8' },
  amber: { light: '#b45309', dark: '#fbbf24' },
  rose: { light: '#be123c', dark: '#fb7185' },
}

export function UiProvider({ children, themeMode, accent, locale }: UiProviderProps) {
  const dark = themeMode === 'dark'
  return (
    <ConfigProvider
      locale={locale === 'en' ? enUS : zhCN}
      theme={{
        algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm,
        token: {
          colorPrimary: accents[accent][themeMode],
          colorBgBase: dark ? '#09090b' : '#ffffff',
          colorBgLayout: dark ? '#09090b' : '#fafafa',
          colorBgContainer: dark ? '#18181b' : '#ffffff',
          colorBgElevated: dark ? '#27272a' : '#ffffff',
          colorBorder: dark ? '#3f3f46' : '#d4d4d8',
          colorTextBase: dark ? '#fafafa' : '#18181b',
          colorText: dark ? '#fafafa' : '#18181b',
          colorTextSecondary: dark ? '#a1a1aa' : '#71717a',
          colorTextLightSolid: dark ? '#09090b' : '#ffffff',
          borderRadius: 8,
          fontSize: 13,
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif',
        },
      }}
    >
      <AntApp className="antd-ui-root">{children}</AntApp>
    </ConfigProvider>
  )
}
