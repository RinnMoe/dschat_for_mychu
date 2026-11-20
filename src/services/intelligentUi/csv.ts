export type Cell = string | number

export function tableCsv(columns: string[], rows: Cell[][]): string {
  return [columns, ...rows]
    .map((row) =>
      row
        .map((cell) => {
          const text =
            typeof cell === 'string' && /^[\s]*[=+\-@＝＋－＠]|^[\t\r\n]/.test(cell)
              ? "'" + cell
              : String(cell)
          return '"' + text.replaceAll('"', '""') + '"'
        })
        .join(',')
    )
    .join('\r\n')
}
