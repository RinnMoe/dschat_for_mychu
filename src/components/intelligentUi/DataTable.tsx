import { useId, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { tableCsv, type Cell } from '../../services/intelligentUi/csv.js'
import { copyText } from '../../utils/clipboard.js'
import { Button } from '../base/Button.js'
import styles from './IntelligentUi.module.css'

export function DataTable({
  columns,
  rows,
  titleId,
  label,
  search,
  csv,
  sortable = true,
}: {
  columns: string[]
  rows: Cell[][]
  titleId?: string
  label?: string
  search?: boolean
  csv?: boolean
  sortable?: boolean
}) {
  const t = useTranslate()
  const searchId = useId()
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<{ column: number; ascending: boolean } | null>(null)
  const [copied, setCopied] = useState<boolean | null>(null)
  const needle = query.trim().toLocaleLowerCase()
  const indexed = rows
    .map((row, index) => ({ row, index }))
    .filter(
      ({ row }) => !needle || row.some((cell) => String(cell).toLocaleLowerCase().includes(needle))
    )
  const appliedSort = sortable ? sort : null
  if (appliedSort) {
    const { column, ascending } = appliedSort
    indexed.sort((a, b) => {
      const left = a.row[column]
      const right = b.row[column]
      const order =
        typeof left === 'number' && typeof right === 'number'
          ? left - right
          : String(left).localeCompare(String(right), undefined, { numeric: true })
      return (ascending ? order : -order) || a.index - b.index
    })
  }

  return (
    <div className={search || csv || label ? styles.surfaceStack : undefined}>
      {label && <strong className={styles.widgetHeading}>{label}</strong>}
      {search && (
        <label htmlFor={searchId} className={styles.surfaceField}>
          <span className={styles.fieldLabel}>{t('intelligentUiTableSearch')}</span>
          <input
            id={searchId}
            type="search"
            name="table-filter"
            autoComplete="off"
            className={styles.customPrompt}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setCopied(null)
            }}
          />
        </label>
      )}
      <div
        className={styles.tableScroll}
        role="region"
        aria-labelledby={titleId}
        aria-label={label}
        tabIndex={0}
      >
        <table className={styles.table}>
          <thead>
            <tr>
              {columns.map((columnLabel, column) => {
                const direction =
                  appliedSort?.column === column
                    ? appliedSort.ascending
                      ? 'ascending'
                      : 'descending'
                    : undefined
                return (
                  <th
                    key={column}
                    scope="col"
                    aria-sort={direction}
                    data-static={!sortable || undefined}
                  >
                    {sortable ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSort({ column, ascending: direction !== 'ascending' })
                          setCopied(null)
                        }}
                      >
                        {columnLabel}
                        <span aria-hidden="true">
                          {direction === 'ascending' ? '↑' : direction === 'descending' ? '↓' : '↕'}
                        </span>
                      </button>
                    ) : (
                      columnLabel
                    )}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {indexed.map(({ row, index }) => (
              <tr key={index}>
                {row.map((value, column) => (
                  <td key={column} data-numeric={typeof value === 'number' || undefined}>
                    {value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(search || csv) && (
        <div className={styles.tableTools}>
          <span>{t('intelligentUiTableCount', { count: indexed.length })}</span>
          {csv && (
            <Button
              size="s"
              variant="outlined"
              className={styles.textAction}
              disabled={!indexed.length}
              onClick={async () => {
                setCopied(
                  await copyText(
                    tableCsv(
                      columns,
                      indexed.map(({ row }) => row)
                    )
                  )
                )
              }}
            >
              {t('intelligentUiCopyCsv')}
            </Button>
          )}
        </div>
      )}
      {copied !== null && (
        <span role="status" className={styles.description}>
          {t(copied ? 'copied' : 'copyFailed')}
        </span>
      )}
    </div>
  )
}
