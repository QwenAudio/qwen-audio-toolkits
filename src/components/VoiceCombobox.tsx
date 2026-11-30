import { t, useLocale } from '../i18n'
import { Button, Select } from 'antd'
import { Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { VoiceOption } from '../domain/voices'

interface VoiceComboboxProps {
  value: string
  options: VoiceOption[]
  placeholder: string
  onChange: (value: string) => void
  onCreate?: () => void
  onDelete?: (option: VoiceOption) => void
}

export function VoiceCombobox({
  value,
  options,
  placeholder,
  onChange,
  onCreate,
  onDelete,
}: VoiceComboboxProps) {
  const locale = useLocale()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const groupedOptions = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase(locale)
    const filteredOptions = options.filter((option) =>
      `${option.name} ${option.id} ${option.description}`
        .toLocaleLowerCase(locale)
        .includes(normalizedQuery),
    )
    const groups = [
      { label: t('预置音色'), custom: false },
      { label: t('自定义音色'), custom: true },
    ].map(({ label, custom }) => ({
      label,
      options: filteredOptions
        .filter((option) => Boolean(option.custom) === custom)
        .map((option) => ({ value: option.id, label: option.name, voice: option })),
    })).filter((group) => group.options.length > 0)
    if (query.trim() && filteredOptions.length === 0) {
      groups.push({
        label: t('自定义音色'),
        options: [{
          value: query.trim(),
          label: query.trim(),
          voice: {
            id: query.trim(),
            name: query.trim(),
            description: t('未找到预置音色，可直接使用当前自定义 ID'),
          },
        }],
      })
    }
    return groups
  }, [locale, options, query])

  return (
    <div className="voice-combobox" data-has-options={options.length > 0}>
      <Select
        size="small"
        aria-label={placeholder}
        value={value || undefined}
        placeholder={placeholder}
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) setQuery('')
        }}
        showSearch={{
          searchValue: query,
          filterOption: false,
          onSearch: setQuery,
        }}
        options={groupedOptions}
        optionLabelProp="label"
        onChange={(next: string) => {
          onChange(next)
          setQuery('')
          setOpen(false)
        }}
        placement="topLeft"
        popupMatchSelectWidth={390}
        virtual={false}
        classNames={{ popup: { root: 'voice-select-popup' } }}
        notFoundContent={t('未找到预置音色，可直接使用当前自定义 ID')}
        optionRender={(option) => {
          const voiceOption = options.find((candidate) => candidate.id === option.value) ?? {
            id: String(option.value),
            name: String(option.value),
            description: t('未找到预置音色，可直接使用当前自定义 ID'),
          }
          return (
            <div className="voice-select-option">
              <span>
                <strong>{voiceOption.name}</strong>
                <small>{voiceOption.description}</small>
              </span>
              {!voiceOption.custom && <code>{voiceOption.id}</code>}
              {voiceOption.custom && onDelete && (
                <Button
                  size="small"
                  type="text"
                  danger
                  icon={<Trash2 size={14} />}
                  title={t('删除音色')}
                  aria-label={t('删除音色 {0}', [voiceOption.name])}
                  onMouseDown={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                  }}
                  onClick={(event) => {
                    event.stopPropagation()
                    onDelete(voiceOption)
                  }}
                />
              )}
            </div>
          )
        }}
        popupRender={(menu) => (
          <>
            {onCreate && (
              <Button
                block
                size="small"
                type="text"
                icon={<Plus size={14} />}
                className="voice-select-create"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setOpen(false)
                  setQuery('')
                  onCreate()
                }}
              >
                {t('新建音色')} · {t('声音复刻或声音设计')}
              </Button>
            )}
            {menu}
          </>
        )}
      />
    </div>
  )
}
