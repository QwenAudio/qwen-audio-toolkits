import { modelCategoryLabel, modelDirectionLabel } from '../domain/modelTaxonomy'
import { useEffect, useMemo, useState } from 'react'
import { Alert, Button, Card, Checkbox, Empty, Input, Select, Spin, Tag, Typography } from 'antd'
import {
  Boxes,
  CirclePlus,
  Download,
  HardDrive,
  KeyRound,
  PackageCheck,
  Search,
  Trash2,
  Wifi,
} from 'lucide-react'
import { cloudModelsFromCatalog } from '../cloudModels'
import {
  getModelBinding,
  recommendedDependencies,
  referencingModels,
} from '../modelDependencies'
import {
  MODEL_PRIMARY_CATEGORIES,
  modelTaxonomy,
  type ModelPrimaryCategory,
} from '../domain/modelTaxonomy'
import {
  installLocalModelAndRefresh,
  refreshThenPersistCloudModelState,
} from '../services/extensionModelStoreLifecycle'
import { t, useLocale } from '../i18n'
import type {
  ApiModelCatalogEntry,
  CustomApiModelDefinition,
  HarnessCatalog,
  ModelDependencyBindings,
  ModelPlugin,
  RuntimeStatus,
} from '../types'
import './ExtensionModelStoreView.css'

export interface ModelStoreRemoval {
  retained: boolean
  referencedBy: string[]
}

export interface ExtensionModelStoreViewProps {
  /** Kept explicit so the workbench can never become the boss Agent catalog. */
  catalogKind?: 'models'
  plugins: ModelPlugin[]
  modelBindings: ModelDependencyBindings
  runtime: RuntimeStatus
  catalog: HarnessCatalog | null
  apiModelCatalog: ApiModelCatalogEntry[]
  customApiModels: CustomApiModelDefinition[]
  installedCloudModelIds: string[]
  onConfigureProvider(providerId: string): void
  onRefreshModels(): Promise<void>
  onInstallModel(pluginId: string, variantId?: string): Promise<ModelPlugin>
  onInstallModelDependency(dependencyId: string): Promise<void>
  onRestoreModel(pluginId: string): Promise<void>
  onUninstallModel(pluginId: string): Promise<ModelStoreRemoval>
  onSetModelBinding(
    pluginId: string,
    role: string,
    dependencyId: string,
  ): Promise<void>
  onCloudModelInstalled(modelId: string, installed: boolean): void
  onAction(message: string): void
}

function isApiPlugin(plugin: ModelPlugin): boolean {
  return (
    plugin.providerId?.startsWith('api.') === true ||
    /api|cloud|remote/i.test(plugin.runtime)
  )
}

function displayVersion(plugin: ModelPlugin, apiPlugin: boolean): string {
  const version = plugin.version.trim()
  return apiPlugin || !version || version.startsWith('v') || !/^\d/.test(version)
    ? version
    : `v${version}`
}

const secondaryLabel = modelDirectionLabel

export function ExtensionModelStoreView({
  catalogKind = 'models',
  plugins,
  modelBindings,
  runtime,
  catalog,
  apiModelCatalog,
  customApiModels,
  installedCloudModelIds,
  onConfigureProvider,
  onRefreshModels,
  onInstallModel,
  onInstallModelDependency,
  onRestoreModel,
  onUninstallModel,
  onSetModelBinding,
  onCloudModelInstalled,
  onAction,
}: ExtensionModelStoreViewProps) {
  const locale = useLocale()
  const [search, setSearch] = useState('')
  const [installedOnly, setInstalledOnly] = useState(false)
  const [primaryFilter, setPrimaryFilter] = useState<
    'all' | ModelPrimaryCategory
  >('all')
  const [secondaryFilter, setSecondaryFilter] = useState('all')
  const [runtimeFilter, setRuntimeFilter] = useState<'all' | 'offline' | 'api'>(
    'all',
  )
  const [selectedId, setSelectedId] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>(
    {},
  )

  const cloudModels = useMemo(
    () =>
      cloudModelsFromCatalog(
        catalog,
        installedCloudModelIds,
        apiModelCatalog,
        customApiModels,
      ),
    [apiModelCatalog, catalog, customApiModels, installedCloudModelIds],
  )
  const allModels = useMemo(
    () =>
      [...plugins, ...cloudModels]
        .filter((model) => model.extensionKind !== 'workspace-agent')
        .sort((left, right) =>
          left.name.localeCompare(right.name, locale, {
            numeric: true,
            sensitivity: 'base',
          }),
        ),
    [cloudModels, plugins, locale],
  )
  const taxonomyByModelId = useMemo(
    () => new Map(allModels.map((model) => [model.id, modelTaxonomy(model)])),
    [allModels],
  )
  const categoryTree = useMemo(
    () =>
      MODEL_PRIMARY_CATEGORIES.filter((category) => category.id !== 'agents').map(
        (category) => ({
          ...category,
          count: allModels.filter(
            (model) =>
              taxonomyByModelId.get(model.id)?.primaryCategory === category.id,
          ).length,
        }),
      ),
    [allModels, taxonomyByModelId],
  )
  const availableSecondary = useMemo(() => {
    const counts = new Map<string, number>()
    for (const model of allModels) {
      const taxonomy = taxonomyByModelId.get(model.id)
      if (!taxonomy || (primaryFilter !== 'all' && taxonomy.primaryCategory !== primaryFilter)) {
        continue
      }
      counts.set(
        taxonomy.secondaryCategory,
        (counts.get(taxonomy.secondaryCategory) ?? 0) + 1,
      )
    }
    return [...counts.entries()]
      .map(([id, count]) => ({ id, count }))
      .sort((left, right) => left.id.localeCompare(right.id, locale))
  }, [allModels, locale, primaryFilter, taxonomyByModelId])

  useEffect(() => {
    if (
      secondaryFilter !== 'all' &&
      !availableSecondary.some((item) => item.id === secondaryFilter)
    ) {
      setSecondaryFilter('all')
    }
  }, [availableSecondary, secondaryFilter])

  useEffect(() => {
    if (!pendingDeleteId) return undefined
    const timer = window.setTimeout(() => setPendingDeleteId(null), 3200)
    return () => window.clearTimeout(timer)
  }, [pendingDeleteId])

  const filteredModels = useMemo(() => {
    const terms = search.trim().toLocaleLowerCase(locale).split(/\s+/).filter(Boolean)
    return allModels.filter((model) => {
      const taxonomy = taxonomyByModelId.get(model.id)
      const searchable = [
        model.id,
        model.name,
        model.description,
        t(model.description),
        model.author,
        model.version,
        model.runtime,
        ...model.capabilities,
        ...model.capabilities.map(capability => t(capability)),
        ...model.harnessCapabilities,
        ...(model.apiAliases ?? []),
        taxonomy?.primaryCategory,
        taxonomy?.secondaryCategory,
        taxonomy && secondaryLabel(taxonomy.secondaryCategory),
      ]
        .join(' ')
        .toLocaleLowerCase(locale)
      const api = isApiPlugin(model)
      return (
        terms.every((term) => searchable.includes(term)) &&
        (primaryFilter === 'all' || taxonomy?.primaryCategory === primaryFilter) &&
        (secondaryFilter === 'all' || taxonomy?.secondaryCategory === secondaryFilter) &&
        (runtimeFilter === 'all' ||
          (runtimeFilter === 'api' && api) ||
          (runtimeFilter === 'offline' && !api)) &&
        (!installedOnly || model.installed)
      )
    })
  }, [
    allModels,
    installedOnly,
    locale,
    primaryFilter,
    runtimeFilter,
    search,
    secondaryFilter,
    taxonomyByModelId,
  ])
  const selectedModel =
    filteredModels.find((model) => model.id === selectedId) ?? filteredModels[0]
  const selectedApiModel = selectedModel ? isApiPlugin(selectedModel) : false
  const selectedVariant = selectedModel?.variants?.find(
    (variant) =>
      variant.id ===
      (selectedVariants[selectedModel.id] ??
        selectedModel.selectedVariantId ??
        selectedModel.defaultVariantId),
  )
  const hasActiveFilters = Boolean(
    search.trim() ||
      installedOnly ||
      primaryFilter !== 'all' ||
      secondaryFilter !== 'all' ||
      runtimeFilter !== 'all',
  )

  useEffect(() => {
    if (!filteredModels.length) {
      if (selectedId) setSelectedId('')
      return
    }
    if (!filteredModels.some((model) => model.id === selectedId)) {
      setSelectedId(filteredModels[0].id)
    }
  }, [filteredModels, selectedId])

  const reportActionError = (message: string) => {
    setActionError(message)
    onAction(message)
  }
  const ensureDependencies = async (model: ModelPlugin) => {
    const optionalFailures: string[] = []
    for (const dependency of recommendedDependencies(model)) {
      const dependencyId = getModelBinding(
        modelBindings,
        model.id,
        dependency.role,
        dependency.default ? dependency.pluginId : '',
        allModels,
      )
      if (
        dependencyId &&
        !allModels.some(
          (candidate) => candidate.id === dependencyId && candidate.installed,
        )
      ) {
        try {
          await onInstallModelDependency(dependencyId)
        } catch (error) {
          if (!dependency.optional) throw error
          optionalFailures.push(dependency.label)
        }
      }
    }
    return optionalFailures
  }
  const optionalDependencyNotice = (failures: readonly string[]) =>
    failures.length
      ? t('；可选组件“{0}”未安装，不影响模型运行', [
          [...new Set(failures)].join('、'),
        ])
      : ''
  const variantIdFor = (model: ModelPlugin) =>
    selectedVariants[model.id] ??
    model.selectedVariantId ??
    model.defaultVariantId
  const installOrRestoreModel = async (model: ModelPlugin) => {
    if (busyId) return
    setActionError(null)
    setBusyId(model.id)
    try {
      if (!model.installed) {
        const result = await installLocalModelAndRefresh({
          installModel: () => onInstallModel(model.id, variantIdFor(model)),
          installDependencies: ensureDependencies,
          refreshModels: onRefreshModels,
        })
        if (result.status === 'dependency-failed') {
          reportActionError(
            t('{0} 已安装，但配套组件安装失败：{1}', [
              result.installed.name,
              result.error instanceof Error
                ? result.error.message
                : String(result.error),
            ]),
          )
          return
        }
        setSelectedId(result.installed.id)
        onAction(
          t('{0} 已安装并注册到 Harness{1}', [
            result.installed.name,
            optionalDependencyNotice(result.optionalFailures),
          ]),
        )
      } else if (model.sidebarVisible === false) {
        const optionalFailures = await ensureDependencies(model)
        await onRestoreModel(model.id)
        await onRefreshModels()
        onAction(
          t('{0} 已添加到工作台{1}', [
            model.name,
            optionalDependencyNotice(optionalFailures),
          ]),
        )
      }
    } catch (error) {
      reportActionError(
        t('安装失败：{0}', [
          error instanceof Error ? error.message : String(error),
        ]),
      )
    } finally {
      setBusyId(null)
    }
  }
  const setCloudModelInstalled = async (model: ModelPlugin, installed: boolean) => {
    if (busyId) return
    setActionError(null)
    setBusyId(model.id)
    try {
      const optionalFailures = installed ? await ensureDependencies(model) : []
      await refreshThenPersistCloudModelState({
        refreshModels: onRefreshModels,
        persistCloudState: () => onCloudModelInstalled(model.id, installed),
      })
      onAction(
        installed
          ? t('{0} 已添加到工作台{1}', [
              model.name,
              optionalDependencyNotice(optionalFailures),
            ])
          : t('{0} 已从工作台移除', [model.name]),
      )
    } catch (error) {
      reportActionError(
        t('操作失败：{0}', [
          error instanceof Error ? error.message : String(error),
        ]),
      )
    } finally {
      setBusyId(null)
    }
  }
  const removeModel = async (model: ModelPlugin) => {
    if (busyId || model.adapter === 'web-audio') return
    if (pendingDeleteId !== model.id) {
      setPendingDeleteId(model.id)
      onAction(t('再次点击删除 {0}', [model.name]))
      return
    }
    setPendingDeleteId(null)
    if (isApiPlugin(model)) {
      await setCloudModelInstalled(model, false)
      return
    }
    setActionError(null)
    setBusyId(model.id)
    try {
      const removal = await onUninstallModel(model.id)
      onAction(
        removal.retained
          ? t('{0} 已隐藏；共享权重仍被 {1} 个模型引用', [
              model.name,
              removal.referencedBy.length,
            ])
          : t('{0} 的模型权重已从本机删除', [model.name]),
      )
    } catch (error) {
      reportActionError(
        t('删除失败：{0}', [
          error instanceof Error ? error.message : String(error),
        ]),
      )
    } finally {
      setBusyId(null)
    }
  }
  const resetFilters = () => {
    setSearch('')
    setInstalledOnly(false)
    setPrimaryFilter('all')
    setSecondaryFilter('all')
    setRuntimeFilter('all')
  }

  return (
    <section className="extension-model-store" data-catalog-kind={catalogKind}>
      <header className="extension-model-store__heading">
        <div>
          <Typography.Title level={2}>{t('模型与运行环境')}</Typography.Title>
          <Typography.Paragraph type="secondary">{t('识别、合成、降噪、声纹和云端 API，组成技能可调用的基础能力。')}</Typography.Paragraph>
        </div>
        <Tag color="processing" className="extension-model-store__count" role="status">
          {t('{0} / {1} 个模型', [filteredModels.length, allModels.length])}
        </Tag>
      </header>

      <div className="extension-model-store__layout">
        <main className="extension-model-store__catalog">
          <div className="extension-model-store__search" role="search">
            <Input
              type="search"
              prefix={<Search size={15} />}
              allowClear
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('搜索模型、能力或作者')}
              aria-label={t('搜索模型')}
            />
          </div>
          <div className="extension-model-store__filters" aria-label={t('模型筛选')}>
            <div>
              <Typography.Text type="secondary">{t('类型')}</Typography.Text>
              <Button size="small" type={primaryFilter === 'all' ? 'primary' : 'text'} aria-pressed={primaryFilter === 'all'} onClick={() => setPrimaryFilter('all')}>{t('全部')}</Button>
              {categoryTree.map((category) => (
                <Button size="small" type={primaryFilter === category.id ? 'primary' : 'text'} aria-pressed={primaryFilter === category.id} key={category.id} onClick={() => setPrimaryFilter(category.id)}>
                  {modelCategoryLabel(category.label)} ({category.count})
                </Button>
              ))}
            </div>
            {availableSecondary.length > 0 && (
              <div>
                <Typography.Text type="secondary">{t('方向')}</Typography.Text>
                <Button size="small" type={secondaryFilter === 'all' ? 'primary' : 'text'} aria-pressed={secondaryFilter === 'all'} onClick={() => setSecondaryFilter('all')}>{t('全部')}</Button>
                {availableSecondary.map((secondary) => (
                  <Button size="small" type={secondaryFilter === secondary.id ? 'primary' : 'text'} aria-pressed={secondaryFilter === secondary.id} key={secondary.id} onClick={() => setSecondaryFilter(secondary.id)}>
                    {secondaryLabel(secondary.id)} ({secondary.count})
                  </Button>
                ))}
              </div>
            )}
            <div>
              <Typography.Text type="secondary">{t('运行方式')}</Typography.Text>
              <Button size="small" type={runtimeFilter === 'all' ? 'primary' : 'text'} aria-pressed={runtimeFilter === 'all'} onClick={() => setRuntimeFilter('all')}>{t('全部')}</Button>
              <Button size="small" type={runtimeFilter === 'offline' ? 'primary' : 'text'} aria-pressed={runtimeFilter === 'offline'} icon={<HardDrive size={12} />} onClick={() => setRuntimeFilter('offline')}>{t('离线')}</Button>
              <Button size="small" type={runtimeFilter === 'api' ? 'primary' : 'text'} aria-pressed={runtimeFilter === 'api'} icon={<Wifi size={12} />} onClick={() => setRuntimeFilter('api')}>{t('云端 API')}</Button>
            </div>
          </div>
          <div className="extension-model-store__toolbar">
            <Checkbox checked={installedOnly} onChange={(event) => setInstalledOnly(event.target.checked)}>{t('已安装')}</Checkbox>
            {busyId && <span className="extension-model-store__busy" role="status" aria-live="polite"><Spin size="small" /><Typography.Text type="secondary">{t('正在处理')} · {allModels.find((model) => model.id === busyId)?.name}</Typography.Text></span>}
            {hasActiveFilters && <Button type="text" size="small" onClick={resetFilters}>{t('清除筛选')}</Button>}
          </div>
          {actionError && <Alert type="error" showIcon title={actionError} role="status" closable onClose={() => setActionError(null)} />}
          <div className="extension-model-store__list">
            {!filteredModels.length && <Empty className="extension-model-store__empty" image={Empty.PRESENTED_IMAGE_SIMPLE} description={<div role="status"><Typography.Text strong>{hasActiveFilters ? t('没有符合条件的结果') : t('这个分类暂时没有模型')}</Typography.Text><Typography.Paragraph type="secondary">{t('尝试切换分类或搜索其他能力。')}</Typography.Paragraph></div>} />}
            {filteredModels.map((model) => {
              const apiModel = isApiPlugin(model)
              const requiresConfig = apiModel && !model.enabled
              const references = apiModel
                ? []
                : referencingModels(model.id, allModels, modelBindings)
              const retained =
                model.installed && model.sidebarVisible === false && references.length > 0
              return (
                <Card
                  size="small"
                  className={`extension-model-store__model${model.id === selectedModel?.id ? ' selected' : ''}`}
                  key={model.id}
                  onClick={() => setSelectedId(model.id)}
                >
                  <span className="extension-model-store__icon"><Boxes size={18} /></span>
                  <div className="extension-model-store__model-copy">
                    <div>
                      <Button type="text" className="extension-model-store__select-model" aria-pressed={model.id === selectedModel?.id} onClick={() => setSelectedId(model.id)}>{model.name}</Button>
                      <Typography.Text type="secondary">{model.author} · {displayVersion(model, apiModel)}</Typography.Text>
                    </div>
                    <Typography.Paragraph type="secondary">{t(model.description)}</Typography.Paragraph>
                    <div className="extension-model-store__badges">
                      <Tag icon={apiModel ? <Wifi size={11} /> : <HardDrive size={11} />}>{apiModel ? t('云端 API') : t('离线运行')}</Tag>
                      {model.capabilities.map((capability) => <Tag key={capability}>{t(capability)}</Tag>)}
                    </div>
                  </div>
                  <div className="extension-model-store__actions">
                    {requiresConfig ? (
                      <Button size="small" icon={<KeyRound size={14} />} onClick={(event) => { event.stopPropagation(); onConfigureProvider(model.providerId ?? '') }}>{t('配置')}</Button>
                    ) : apiModel ? (
                      <Button
                        size="small"
                        danger={model.installed}
                        type={model.installed ? 'default' : 'primary'}
                        loading={busyId === model.id}
                        disabled={busyId !== null}
                        icon={model.installed ? <Trash2 size={14} /> : <CirclePlus size={14} />}
                        onClick={(event) => { event.stopPropagation(); void (model.installed ? removeModel(model) : setCloudModelInstalled(model, true)) }}
                      >
                        {model.installed ? (pendingDeleteId === model.id ? t('确认') : t('删除')) : t('添加')}
                      </Button>
                    ) : model.installed && model.sidebarVisible !== false ? (
                      <Button
                        size="small"
                        danger
                        loading={busyId === model.id}
                        disabled={busyId !== null || retained || model.adapter === 'web-audio'}
                        icon={retained ? <PackageCheck size={14} /> : <Trash2 size={14} />}
                        onClick={(event) => { event.stopPropagation(); void removeModel(model) }}
                      >
                        {retained ? t('依赖中') : pendingDeleteId === model.id ? t('确认') : t('删除')}
                      </Button>
                    ) : (
                      <Button
                        type="primary"
                        size="small"
                        loading={busyId === model.id}
                        disabled={busyId !== null || model.installable === false}
                        icon={<Download size={14} />}
                        onClick={(event) => { event.stopPropagation(); void installOrRestoreModel(model) }}
                      >
                        {model.installed ? t('添加') : model.installable === false ? t('适配中') : t('安装')}
                      </Button>
                    )}
                  </div>
                </Card>
              )
            })}
          </div>
        </main>

        <aside className="extension-model-store__details">
          {!selectedModel ? (
            <Empty className="extension-model-store__empty" image={Empty.PRESENTED_IMAGE_SIMPLE} description={<><Typography.Text strong>{t('选择一个模型查看详情')}</Typography.Text><Typography.Paragraph type="secondary">{t('选择一个模型，查看能力、运行资源与安装选项。')}</Typography.Paragraph></>} />
          ) : (
            <>
              <header>
                <Typography.Text type="secondary">{selectedModel.author}</Typography.Text>
                <Typography.Title level={3}>{selectedModel.name}</Typography.Title>
                <Typography.Paragraph type="secondary">{t(selectedModel.description)}</Typography.Paragraph>
                <div className="extension-model-store__badges">
                  <Tag>{selectedApiModel ? t('云端 API') : t('离线运行')}</Tag>
                  <Tag>{displayVersion(selectedModel, selectedApiModel)}</Tag>
                  {!selectedApiModel && <Tag>{selectedVariant?.size ?? selectedModel.size}</Tag>}
                </div>
              </header>
              {!selectedApiModel && !selectedModel.installed && selectedModel.variants?.length ? (
                <div className="extension-model-store__variant">
                  <Typography.Text type="secondary" id="model-store-variant-label">{t('模型精度')}</Typography.Text>
                  <Select
                    aria-labelledby="model-store-variant-label"
                    value={variantIdFor(selectedModel)}
                    disabled={busyId !== null}
                    onChange={(variantId: string) => setSelectedVariants((current) => ({ ...current, [selectedModel.id]: variantId }))}
                    options={selectedModel.variants.map((variant) => ({ value: variant.id, label: `${variant.precision} · ${variant.name} · ${variant.size}` }))}
                  />
                </div>
              ) : null}
              <section className="extension-model-store__runtime">
                <Typography.Title level={4}>{t('运行环境')}</Typography.Title>
                <dl>
                  <div><dt>{selectedApiModel ? t('服务商') : t('运行环境')}</dt><dd>{selectedApiModel ? selectedModel.author : selectedModel.runtime}</dd></div>
                  <div><dt>{selectedApiModel ? t('模型 ID') : t('模型大小')}</dt><dd>{selectedApiModel ? selectedModel.version : selectedVariant?.size ?? selectedModel.size}</dd></div>
                  <div><dt>{t('设备')}</dt><dd>{selectedApiModel ? t('云端执行') : runtime.device}</dd></div>
                  {!selectedApiModel && <div><dt>{t('加速')}</dt><dd>{selectedModel.acceleration.join(' / ')}</dd></div>}
                </dl>
              </section>
              {recommendedDependencies(selectedModel).length > 0 && (
                <section className="extension-model-store__dependencies">
                  <Typography.Title level={4}>{t('配套组件')}</Typography.Title>
                  {recommendedDependencies(selectedModel).map((dependency) => {
                    const candidates = allModels.filter(
                      (candidate) =>
                        candidate.installed &&
                        candidate.harnessCapabilities.includes(dependency.capability),
                    )
                    const binding = getModelBinding(
                      modelBindings,
                      selectedModel.id,
                      dependency.role,
                      dependency.default ? dependency.pluginId : '',
                      allModels,
                    )
                    return (
                      <div className="extension-model-store__dependency" key={dependency.role}>
                        <Typography.Text type="secondary">{t(dependency.label)}</Typography.Text>
                        <Select
                          aria-label={t(dependency.label)}
                          value={binding}
                          disabled={busyId !== null}
                          options={[
                            ...(dependency.optional ? [{ value: '', label: t('无') }] : []),
                            ...candidates.map((candidate) => ({ value: candidate.id, label: candidate.name })),
                            ...(!candidates.some((candidate) => candidate.id === dependency.pluginId) ? [{ value: dependency.pluginId, label: `${dependency.pluginId} ${t('· 安装时尝试下载')}` }] : []),
                          ]}
                          onChange={(dependencyId: string) => {
                            void onSetModelBinding(
                              selectedModel.id,
                              dependency.role,
                              dependencyId,
                            ).catch((error) => {
                              reportActionError(
                                t('无法保存配套组件：{0}', [
                                  error instanceof Error
                                    ? error.message
                                    : String(error),
                                ]),
                              )
                            })
                          }}
                        />
                      </div>
                    )
                  })}
                </section>
              )}
            </>
          )}
        </aside>
      </div>
    </section>
  )
}
