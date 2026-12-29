import JSZip from 'jszip'
import PDFDocument from 'pdfkit'
import crypto from 'node:crypto'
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

function xmlEscape(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}

function columnName(index: number): string {
  let value = index
  let result = ''
  while (value > 0) {
    const remainder = (value - 1) % 26
    result = String.fromCharCode(65 + remainder) + result
    value = Math.floor((value - 1) / 26)
  }
  return result
}

export async function toXlsx(table: ReportTable): Promise<Buffer> {
  if (table.columns.length === 0) throw new Error('Cannot export a report without columns.')
  if (table.columns.length > 100 || table.rows.length > 50_000) throw new Error('Report exceeds the XLSX export limits.')

  const zip = new JSZip()
  const widths = table.columns.map((column) => column.label.length)
  for (const row of table.rows) {
    table.columns.forEach((column, index) => {
      const value = row[column.key]
      const text = typeof value === 'number' ? String(value) : formatCell(value, true)
      widths[index] = Math.max(widths[index] ?? 0, text.length)
    })
  }
  const columnsXml = widths.map((width, index) => {
    const safeWidth = Math.min(Math.max(width + 2, 8), 60)
    return `<col min="${index + 1}" max="${index + 1}" width="${safeWidth}" customWidth="1"/>`
  }).join('')

  const rowsXml: string[] = []
  const headerCells = table.columns.map((column, index) => {
    const ref = `${columnName(index + 1)}1`
    return `<c r="${ref}" s="1" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(column.label)}</t></is></c>`
  }).join('')
  rowsXml.push(`<row r="1" ht="30" customHeight="1">${headerCells}</row>`)

  table.rows.forEach((row, rowIndex) => {
    const rowNumber = rowIndex + 2
    const cells = table.columns.map((column, columnIndex) => {
      const ref = `${columnName(columnIndex + 1)}${rowNumber}`
      const value = row[column.key]
      if (typeof value === 'number' && Number.isFinite(value)) {
        const style = Number.isInteger(value) ? 4 : 5
        return `<c r="${ref}" s="${style}" t="n"><v>${value}</v></c>`
      }
      const style = rowIndex % 2 === 1 ? 3 : 2
      return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(formatCell(value, true))}</t></is></c>`
    }).join('')
    rowsXml.push(`<row r="${rowNumber}">${cells}</row>`)
  })

  let nextRow = table.rows.length + 3
  if (table.summary) {
    for (const item of table.summary) {
      const labelRef = `A${nextRow}`
      const valueRef = `B${nextRow}`
      rowsXml.push(`<row r="${nextRow}"><c r="${labelRef}" s="6" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(item.label)}</t></is></c><c r="${valueRef}" s="2" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(formatCell(item.value, true))}</t></is></c></row>`)
      nextRow += 1
    }
    nextRow += 1
  }
  const generated = `${table.title} — generated ${formatCell(table.generatedAt, true)}`
  rowsXml.push(`<row r="${nextRow}"><c r="A${nextRow}" s="2" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(generated)}</t></is></c></row>`)

  const lastColumn = columnName(table.columns.length)
  const lastRow = nextRow
  const autoFilter = table.rows.length > 0
    ? `<autoFilter ref="A1:${lastColumn}${table.rows.length + 1}"/>`
    : ''
  const worksheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <dimension ref="A1:${lastColumn}${lastRow}"/>
  <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
  <sheetFormatPr defaultRowHeight="15"/>
  <cols>${columnsXml}</cols>
  <sheetData>${rowsXml.join('')}</sheetData>
  ${autoFilter}
  <pageMargins left="0.25" right="0.25" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>
</worksheet>`

  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <bookViews><workbookView/></bookViews>
  <sheets><sheet name="${xmlEscape(sheetName(table.title))}" sheetId="1" r:id="rId1"/></sheets>
</workbook>`
  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0"/></numFmts>
  <fonts count="3">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF17324D"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF3F6FA"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="7">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyFill="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top" horizontal="right" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" horizontal="right" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`

  zip.file('[Content_Types].xml', contentTypes)
  zip.file('_rels/.rels', rootRels)
  zip.file('xl/workbook.xml', workbook)
  zip.file('xl/_rels/workbook.xml.rels', workbookRels)
  zip.file('xl/styles.xml', styles)
  zip.file('xl/worksheets/sheet1.xml', worksheet)
  return Buffer.from(await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }))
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
    userPassword: '',
    ownerPassword: crypto.randomBytes(32).toString('hex'),
    permissions: { printing: 'lowResolution', modifying: false, copying: false, annotating: false, fillingForms: false, documentAssembly: false },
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
  const fontSize = 8
  const cellPadding = 4
  const minRowHeight = 18
  const lineGap = 1

  // pdfkit has no table layout: weight columns by longest text, capped so one
  // wide cell cannot crush the rest; widths are normalized to the page.
  const weights = table.columns.map((c) => {
    let longest = c.label.length
    for (const row of table.rows) {
      const len = formatCell(row[c.key], true).length
      if (len > longest) longest = len
    }
    // Allocate a reasonable share to long identifiers and descriptions while
    // keeping short numeric columns compact. Text will wrap within each cell.
    return Math.min(Math.max(longest, 7), 32)
  })
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1
  const colWidths = weights.map((w) => (contentWidth * w) / totalWeight)
  const xOffsets: number[] = [left]
  colWidths.forEach((w, i) => xOffsets.push((xOffsets[i] ?? left) + w))

  const measureRowHeight = (cells: string[], bold = false): number => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fontSize)
    const heights = cells.map((text, i) => doc.heightOfString(text || ' ', {
      width: Math.max(12, (colWidths[i] ?? 12) - cellPadding * 2),
      lineGap,
    }))
    return Math.max(minRowHeight, ...heights.map((height) => height + cellPadding * 2))
  }

  const drawHeader = (): void => {
    const labels = table.columns.map((c) => c.label)
    const height = measureRowHeight(labels, true)
    const y = doc.y
    table.columns.forEach((c, i) => {
      const x = xOffsets[i] ?? left
      doc.rect(x, y, colWidths[i] ?? 0, height).fill('#17324d')
      doc
        .fillColor('#ffffff')
        .font('Helvetica-Bold')
        .fontSize(fontSize)
        .text(c.label, x + cellPadding, y + cellPadding, { width: (colWidths[i] ?? 0) - cellPadding * 2, lineGap })
    })
    doc.font('Helvetica').fontSize(fontSize)
    doc.y = y + height
  }

  const drawRow = (cells: string[], striped: boolean): void => {
    const height = measureRowHeight(cells)
    if (doc.y + height > doc.page.height - bottom) {
      doc.addPage()
      doc.y = doc.page.margins.top
      drawHeader()
    }
    const y = doc.y
    if (striped) {
      doc.rect(left, y, contentWidth, height).fill('#f3f6fa')
    }
    cells.forEach((text, i) => {
      doc
        .fillColor('#000000')
        .font('Helvetica')
        .fontSize(fontSize)
        .text(text, (xOffsets[i] ?? left) + cellPadding, y + cellPadding, {
          width: (colWidths[i] ?? 0) - cellPadding * 2,
          lineGap,
        })
    })
    doc.y = y + height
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
    const summaryColumns = Math.min(3, summary.length)
    const gap = 8
    const cardWidth = (contentWidth - gap * (summaryColumns - 1)) / summaryColumns
    doc.moveDown(0.8)
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#17324d')
      .text('Report summary', left, doc.y, { width: contentWidth })
    doc.moveDown(0.4)
    for (let index = 0; index < summary.length; index += summaryColumns) {
      const items = summary.slice(index, index + summaryColumns)
      const cardHeights = items.map((item) => {
        doc.font('Helvetica').fontSize(9)
        return 28 + doc.heightOfString(formatCell(item.value, true), { width: cardWidth - 16 })
      })
      const height = Math.max(...cardHeights)
      if (doc.y + height > doc.page.height - bottom) {
        doc.addPage()
        doc.y = doc.page.margins.top
      }
      const y = doc.y
      items.forEach((item, offset) => {
        const x = left + offset * (cardWidth + gap)
        doc.roundedRect(x, y, cardWidth, height, 4).fill('#eef3f8')
        doc.font('Helvetica').fontSize(8).fillColor('#526579')
          .text(item.label, x + 8, y + 6, { width: cardWidth - 16 })
        doc.font('Helvetica-Bold').fontSize(10).fillColor('#14283b')
          .text(formatCell(item.value, true), x + 8, y + 18, { width: cardWidth - 16 })
      })
      doc.y = y + height + 6
    }
  }

  doc.end()
  return result
}
