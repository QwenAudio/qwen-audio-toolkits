import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Button, Input, Segmented, Switch, theme } from 'antd'
import { UiProvider } from '../src/components/UiProvider'

function luminance(color: string) {
  const channels = color.replace('#', '').match(/../g)!.map(channel => {
    const value = parseInt(channel, 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
}

let colors: { primary: string; text: string; background: string } | undefined
function Controls() {
  const { token } = theme.useToken()
  colors = { primary: token.colorPrimary, text: token.colorTextLightSolid, background: token.colorBgContainer }
  return <><Button type="primary">开始</Button><Input aria-label="搜索任务" /><Switch aria-label="自动检查更新" checked /><Segmented options={['浅色', '深色']} value="浅色" /></>
}

const themeColors = new Set<string>()
for (const themeMode of ['light', 'dark'] as const) {
  for (const accent of ['mint', 'indigo', 'amber', 'rose'] as const) {
    for (const locale of ['zh-CN', 'en'] as const) {
      const html = renderToStaticMarkup(<UiProvider themeMode={themeMode} accent={accent} locale={locale}><Controls /></UiProvider>)
      for (const component of ['ant-btn-primary', 'ant-input', 'ant-switch', 'ant-segmented']) assert.ok(html.includes(component), component)
      assert.ok(colors)
      assert.match(colors.primary, /^#[a-f\d]{6}$/i)
      const primaryLuminance = luminance(colors.primary)
      const textLuminance = luminance(colors.text)
      const contrast = (Math.max(primaryLuminance, textLuminance) + 0.05) / (Math.min(primaryLuminance, textLuminance) + 0.05)
      assert.ok(contrast >= 4.5, `${themeMode}/${accent}: primary button contrast ${contrast.toFixed(2)}`)
      themeColors.add(`${colors.primary}/${colors.background}`)
    }
  }
}
assert.equal(themeColors.size, 8, 'All accent and theme combinations must have distinct tokens')
console.log('Ant Design: actual components, light/dark themes, four accents and primary-button contrast passed')
