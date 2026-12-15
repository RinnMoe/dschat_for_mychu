const X = (x: number) => 24 + 232 * x
const Y = (x: number) => 134 - 118 * x * x
const curve = Array.from({ length: 65 }, (_, i) => [X(i / 64), Y(i / 64)].join(',')).join(' ')

export function integral(n: number, dark: boolean) {
  const fill = dark ? '#385f93' : '#aed1fa'
  const edge = dark ? '#92bcf3' : '#528fc9'
  const accent = dark ? '#ffc17a' : '#cd5700'
  const shapes = []
  let area = 0
  for (let i = 1; i <= n; i++) {
    const a = X((i - 1) / n),
      b = X(i / n),
      top = Y(i / n)
    area += (i / n) ** 2 / n
    shapes.push(`Polygon("${a},134 ${a},${top} ${b},${top} ${b},134","${fill}","${edge}",0.75)`)
  }
  shapes.push(
    'Line(24,6,24,134,"ink",1)',
    'Line(24,134,267,134,"ink",1)',
    'SvgText("0",24,150,12,"ink","middle")',
    'SvgText("1",256,150,12,"ink","middle")',
    'SvgText("1",12,20,12,"ink","middle")',
    `SvgText("y = x²",140,49,15,"${accent}","middle")`,
    `Polyline("${curve}","none","${accent}",2.5)`
  )
  const program =
    'Svg([' + shapes.join(',') + '], "0 0 280 158", "用右端点矩形和逼近抛物线下的面积")'
  return { program, area: area.toFixed(4) }
}
