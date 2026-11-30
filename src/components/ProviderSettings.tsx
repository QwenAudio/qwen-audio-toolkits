import { useEffect, useState } from 'react'
import { Alert, Badge, Button, Card, Form, Input, Tag } from 'antd'
import { Check, PackageCheck, ShieldCheck, Wifi } from 'lucide-react'
import { t, useLocale } from '../i18n'
import { getBailianProviderSettings, getHarnessCatalog, isTauriRuntime, saveBailianProviderSettings } from '../services/harness'
import type { BailianProviderSettings, HarnessCatalog } from '../types'

interface ProviderSettingsProps {
  onCatalogChanged: (catalog: HarnessCatalog) => void
  onAction: (message: string) => void
}

interface ProviderFormValues {
  apiKey?: string
}

const fallbackBailianSettings: BailianProviderSettings = {
  id: 'api.bailian',
  name: '阿里云百炼',
  apiKeyConfigured: false,
  enabled: false,
  status: 'unconfigured',
}

export function ProviderSettings({ onCatalogChanged, onAction }: ProviderSettingsProps) {
  useLocale()
  const desktopRuntime = isTauriRuntime()
  const [form] = Form.useForm<ProviderFormValues>()
  const [settings, setSettings] = useState<BailianProviderSettings>(fallbackBailianSettings)
  const [loadingSettings, setLoadingSettings] = useState(desktopRuntime)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!desktopRuntime) return
    let disposed = false
    // This endpoint returns configuration metadata, never the saved API Key.
    void getBailianProviderSettings()
      .then((next) => { if (!disposed) setSettings(next) })
      .catch((error) => {
        if (!disposed) onAction(t('无法读取百炼配置：{0}', [error instanceof Error ? error.message : String(error)]))
      })
      .finally(() => { if (!disposed) setLoadingSettings(false) })
    return () => { disposed = true }
  }, [desktopRuntime, onAction])

  const save = async ({ apiKey }: ProviderFormValues) => {
    if (!desktopRuntime || loadingSettings || saving) return
    const nextKey = apiKey?.trim() ?? ''
    if (!settings.apiKeyConfigured && !nextKey) {
      onAction(t('请先填写百炼 API Key'))
      return
    }
    setSaving(true)
    try {
      const next = await saveBailianProviderSettings({
        // Empty input keeps the existing credential; never hydrate it into the form.
        apiKey: nextKey || undefined,
      })
      setSettings(next)
      form.resetFields()
      onCatalogChanged(await getHarnessCatalog())
      onAction(t('百炼 API Key 已保存'))
    } catch (error) {
      onAction(t('保存失败：{0}', [error instanceof Error ? error.message : String(error)]))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card size="small" className="provider-settings-card" loading={loadingSettings}>
      <div className="provider-settings-heading">
        <div>
          <div className="provider-settings-tags">
            <Tag icon={<Wifi size={11} />}>{t('云端 API')}</Tag>
            <Tag icon={<PackageCheck size={11} />}>{t('适配器已安装')}</Tag>
          </div>
          <h2>{t('阿里云百炼')}</h2>
          <p>{t('连接后，即可在 Agent 中使用语音合成、识别和对话服务。')}</p>
        </div>
        <Badge status={settings.status === 'ready' ? 'success' : 'default'} text={t(settings.status === 'ready' ? '已配置' : '未配置')} />
      </div>
      {!desktopRuntime && <Alert className="provider-settings-notice" type="info" showIcon title={t('仅桌面版可保存服务账号')} />}
      <Form
        form={form}
        layout="vertical"
        initialValues={{ apiKey: '' }}
        disabled={!desktopRuntime || saving || loadingSettings}
        onFinish={(values) => { void save(values) }}
      >
        <Form.Item
          label="API Key"
          name="apiKey"
          rules={[{
            validator: (_, value: string | undefined) => settings.apiKeyConfigured || value?.trim()
              ? Promise.resolve()
              : Promise.reject(new Error(t('请先填写百炼 API Key'))),
          }]}
        >
          <Input.Password
            autoComplete="off"
            visibilityToggle={false}
            placeholder={t(settings.apiKeyConfigured ? 'API Key 已保存 · 留空保持不变' : '输入百炼 API Key')}
          />
        </Form.Item>
        <div className="provider-settings-footer">
          <span className="provider-storage-note"><ShieldCheck size={15} />{t('凭据仅保存在本机')}</span>
          <Button type="primary" htmlType="submit" loading={saving} icon={<Check size={15} />}>{t(saving ? '保存中…' : '保存账号')}</Button>
        </div>
      </Form>
    </Card>
  )
}
