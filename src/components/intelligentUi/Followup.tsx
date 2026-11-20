import { useId, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import {
  followupTextSchema,
  type FollowupWidget,
} from '../../services/intelligentUi/nativeSchema.js'
import { Button } from '../base/Button.js'
import styles from './IntelligentUi.module.css'

export type SubmitFollowup = (text: string) => boolean

export function Followup({
  options,
  allowCustom,
  onSubmit,
}: FollowupWidget & { onSubmit?: SubmitFollowup }) {
  const t = useTranslate()
  const name = useId()
  const [selected, setSelected] = useState(0)
  const [custom, setCustom] = useState('')
  const [failed, setFailed] = useState(false)
  const customSelected = selected === options.length
  const text = followupTextSchema.safeParse(customSelected ? custom : options[selected].prompt)
  return (
    <form
      className={styles.widgetFlow}
      onSubmit={(event) => {
        event.preventDefault()
        if (text.success && onSubmit) {
          setFailed(!onSubmit(text.data))
        }
      }}
    >
      <fieldset className={styles.options}>
        <legend>{t('intelligentUiScenario')}</legend>
        {options.map((option, index) => (
          <label key={option.label}>
            <input
              type="radio"
              name={name}
              checked={selected === index}
              onChange={() => setSelected(index)}
            />
            <span>{option.label}</span>
          </label>
        ))}
        {allowCustom && (
          <label>
            <input
              type="radio"
              name={name}
              checked={customSelected}
              onChange={() => setSelected(options.length)}
            />
            <span>{t('intelligentUiCustom')}</span>
          </label>
        )}
      </fieldset>
      {customSelected && (
        <input
          className={styles.customPrompt}
          aria-label={t('intelligentUiCustom')}
          name="followup"
          autoComplete="off"
          value={custom}
          maxLength={600}
          onChange={(event) => setCustom(event.currentTarget.value)}
        />
      )}
      {!customSelected && text.success && text.data !== options[selected].label && (
        <p className={styles.description}>{text.data}</p>
      )}
      <Button block type="submit" size="m" disabled={!onSubmit || !text.success}>
        {t('intelligentUiGenerateNext')}
      </Button>
      {failed && (
        <p className={styles.description} role="status">
          {t('intelligentUiSendFailed')}
        </p>
      )}
    </form>
  )
}
