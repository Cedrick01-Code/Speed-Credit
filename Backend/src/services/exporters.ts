import ExcelJS from 'exceljs'
import PDFDocument from 'pdfkit'
import {
  AlignmentType,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table as DocxTable,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx'

export type ReportColumn = { key: string; label: string }
export type ReportTable = {
  title: string
  subtitle?: string
  generatedAt: Date
  columns: ReportColumn[]
  rows: Array<Record<string, unknown>>
  /** Optional totals row rendered under the table. */
  summary?: Array<{ label: string; value: unknown }>
}

const dateText = (value: Date): string => {
  const iso = value.toISOString()
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)}`
}

// Intl keeps big/small numbers out of scientific notation; toLocaleString's
// defaults would render 1e21 as "1e+21", which is unusable for money reports.
const numberText = (value: number, grouped: boolean): string => {
  if (!Number.isFinite(value)) return String(value)
  if (grouped && Number.isInteger(value)) return value.toLocaleString('en-US')
  return value.toLocaleString('en-US', { useGrouping: grouped, maximumFractionDigits: 20 })
}

const bigintText = (value: bigint, grouped: boolean): string => {
  const raw = value.toString()
  if (!grouped) return raw
  const negative = raw.startsWith('-')
  const digits = negative ? raw.slice(1) : raw
  return `${negative ? '-' : ''}${digits.replace(/\B(?=(\d{3})+$)/g, ',')}`
}

/** Shared unknown -> printable string conversion for every exporter. */
function formatCell(value: unknown, grouped: boolean): string {
  if (value === null || value === undefined) return ''
  if (value instanceof Date) return dateText(value)
  switch (typeof value) {
    case 'boolean':
      return value ? 'Yes' : 'No'
    case 'bigint':
      return bigintText(value, grouped)
    case 'number':
      return numberText(value, grouped)
    case 'string':
      return value
    default:
      return String(value)
  }
}

export async function toCsv(table: ReportTable): Promise<Buffer> {
  // Strictly tabular: title/subtitle are omitted so parsers never choke.
  const escape = (field: string): string =>
    /[",\r\n]/.test(field) ? `"${field.replace(/"/g, '""')}"` : field
  const lines: string[] = [table.columns.map((c) => escape(c.label)).join(',')]
  for (const row of table.rows) {
    // Raw numbers keep CSV machine-parseable.
    lines.push(table.columns.map((c) => escape(formatCell(row[c.key], false))).join(','))
  }
  return Buffer.from(`\ufeff${lines.join('\r\n')}\r\n`, 'utf8')
}

function sheetName(title: string): string {
  const cleaned = title
    .replace(/[\\/?*[\]:]/g, '')
    .trim()
    .slice(0, 31)
  return cleaned.length > 0 ? cleaned : 'Report'
}

export async function toXlsx(table: ReportTable): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet(sheetName(table.title))
  sheet.views = [{ state: 'frozen', ySplit: 1 }]

  const header = sheet.getRow(1)
  header.values = table.columns.map((c) => c.label)
  header.font = { bold: true }
  const widths = table.columns.map((c) => c.label.length)

  table.rows.forEach((row, i) => {
    const excelRow = sheet.getRow(i + 2)
    table.columns.forEach((col, j) => {
      const value = row[col.key]
      const cell = excelRow.getCell(j + 1)
      if (typeof value === 'number' && Number.isFinite(value)) {
        cell.value = value
        if (Number.isInteger(value)) cell.numFmt = '#,##0'
      } else {
        cell.value = formatCell(value, true)
      }
      const text = typeof value === 'number' ? String(value) : cell.value as string
      if (text.length > widths[j]) widths[j] = text.length
    })
  })

  widths.forEach((w, j) => {
    sheet.getColumn(j + 1).width = Math.min(Math.max(w + 2, 8), 60)
  })

  let nextRow = sheet.rowCount + 2
  if (table.summary) {
    for (const item of table.summary) {
      const labelCell = sheet.getCell(nextRow, 1)
      labelCell.value = item.label
      labelCell.font = { bold: true }
      sheet.getCell(nextRow, 2).value = formatCell(item.value, true)
      nextRow += 1
    }
    nextRow += 1
  }
  sheet.getCell(nextRow, 1).value = `${table.title} — generated ${formatCell(table.generatedAt, true)}`

  // exceljs types its own Buffer as ArrayBuffer-ish; at runtime it is a node Buffer.
  return Buffer.from(await workbook.xlsx.writeBuffer())
}

export async function toDocx(table: ReportTable): Promise<Buffer> {
  const columnCount = table.columns.length
  const cellWidth = { size: columnCount > 0 ? Math.floor(100 / columnCount) : 100, type: WidthType.PERCENTAGE }

  const headerRow = new TableRow({
    tableHeader: true,
    children: table.columns.map(
      (c) =>
        new TableCell({
          width: cellWidth,
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'E5E5E5' },
          children: [new Paragraph({ children: [new TextRun({ text: c.label, bold: true })] })],
        }),
    ),
  })

  const dataRows = table.rows.map(
    (row) =>
      new TableRow({
        children: table.columns.map(
          (c) =>
            new TableCell({
              width: cellWidth,
              children: [new Paragraph({ children: [new TextRun(formatCell(row[c.key], true))] })],
            }),
        ),
      }),
  )

  const children: Array<Paragraph | DocxTable> = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: table.title, bold: true })] }),
  ]
  if (table.subtitle) {
    children.push(new Paragraph({ children: [new TextRun({ text: table.subtitle, italics: true })] }))
  }
  children.push(
    new Paragraph({
      children: [
        new TextRun({
          text: `Generated ${formatCell(table.generatedAt, true)}`,
          color: '666666',
          size: 18,
        }),
      ],
    }),
    new DocxTable({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [headerRow, ...dataRows],
    }),
  )
  for (const item of table.summary ?? []) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        children: [
          new TextRun({ text: `${item.label}: `, bold: true }),
          new TextRun(formatCell(item.value, true)),
        ],
      }),
    )
  }

  const document = new Document({
    creator: 'Speed Credit',
    title: table.title,
    sections: [{ children }],
  })
  return Packer.toBuffer(document)
}

export async function toPdf(table: ReportTable): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    layout: 'landscape',
    margin: 36,
    info: { Title: table.title, CreationDate: table.generatedAt },
  })
  const chunks: Buffer[] = []
  doc.on('data', (chunk: Buffer) => chunks.push(chunk))
  const result = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
  })

  const left = doc.page.margins.left
  const bottom = doc.page.margins.bottom
  const contentWidth = doc.page.width - left - doc.page.margins.right
  const rowHeight = 16
  const fontSize = 8

  // pdfkit has no table layout: weight columns by longest text, capped so one
  // wide cell cannot crush the rest; widths are normalized to the page.
  const weights = table.columns.map((c) => {
    let longest = c.label.length
    for (const row of table.rows) {
      const len = formatCell(row[c.key], true).length
      if (len > longest) longest = len
    }
    return Math.min(Math.max(longest, 8), 40)
  })
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1
  const colWidths = weights.map((w) => (contentWidth * w) / totalWeight)
  const xOffsets: number[] = [left]
  colWidths.forEach((w, i) => xOffsets.push((xOffsets[i] ?? left) + w))

  const drawHeader = (): void => {
    const y = doc.y
    table.columns.forEach((c, i) => {
      const x = xOffsets[i] ?? left
      doc.rect(x, y, colWidths[i] ?? 0, rowHeight).fill('#e5e5e5')
      doc
        .fillColor('#000000')
        .font('Helvetica-Bold')
        .fontSize(fontSize)
        .text(c.label, x + 3, y + 4, { width: (colWidths[i] ?? 0) - 6, lineBreak: false, ellipsis: true })
    })
    doc.font('Helvetica').fontSize(fontSize)
    doc.y = y + rowHeight
  }

  const drawRow = (cells: string[], striped: boolean): void => {
    // Page break: start a new page and redraw the header when the row would
    // cross the bottom margin.
    if (doc.y + rowHeight > doc.page.height - bottom) {
      doc.addPage()
      doc.y = doc.page.margins.top
      drawHeader()
    }
    const y = doc.y
    if (striped) {
      doc.rect(left, y, contentWidth, rowHeight).fill('#f5f5f5')
    }
    cells.forEach((text, i) => {
      doc
        .fillColor('#000000')
        .font('Helvetica')
        .fontSize(fontSize)
        .text(text, (xOffsets[i] ?? left) + 3, y + 4, {
          width: (colWidths[i] ?? 0) - 6,
          lineBreak: false,
          ellipsis: true,
        })
    })
    doc.y = y + rowHeight
    doc.strokeColor('#cccccc').lineWidth(0.5).moveTo(left, doc.y).lineTo(left + contentWidth, doc.y).stroke()
  }

  doc.font('Helvetica-Bold').fontSize(16).fillColor('#000000').text(table.title)
  if (table.subtitle) {
    doc.font('Helvetica').fontSize(10).fillColor('#444444').text(table.subtitle)
  }
  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor('#666666')
    .text(`Generated ${formatCell(table.generatedAt, true)}`)
  doc.moveDown(0.5)
  doc.fillColor('#000000').fontSize(fontSize)

  drawHeader()
  table.rows.forEach((row, i) => {
    drawRow(table.columns.map((c) => formatCell(row[c.key], true)), i % 2 === 1)
  })

  const summary = table.summary ?? []
  if (summary.length > 0) {
    doc.moveDown(0.75)
    for (const item of summary) {
      if (doc.y + 12 > doc.page.height - bottom) {
        doc.addPage()
        doc.y = doc.page.margins.top
        drawHeader()
        doc.moveDown(0.5)
      }
      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor('#000000')
        .text(`${item.label}: ${formatCell(item.value, true)}`)
    }
  }

  doc.end()
  return result
}
