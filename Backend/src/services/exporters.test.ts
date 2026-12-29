import { describe, expect, it } from "vitest"
import JSZip from "jszip"
import { toXlsx } from "./exporters.js"

describe("XLSX report export", () => {
  it("creates a valid minimal workbook with frozen headers, filters and safe inline text", async () => {
    const buffer = await toXlsx({
      title: "Loan / portfolio",
      generatedAt: new Date("2026-12-29T10:00:00.000Z"),
      columns: [{ key: "client", label: "Client" }, { key: "amount", label: "Amount" }],
      rows: [
        { client: '=HYPERLINK("https://bad.example","click")', amount: 12500 },
        { client: "Cedrick & Co", amount: 12.5 },
      ],
      summary: [{ label: "Total", value: 12512.5 }],
    })
    const zip = await JSZip.loadAsync(buffer)
    expect(zip.file("[Content_Types].xml")).not.toBeNull()
    expect(zip.file("xl/workbook.xml")).not.toBeNull()
    expect(zip.file("xl/styles.xml")).not.toBeNull()
    const sheet = await zip.file("xl/worksheets/sheet1.xml")!.async("string")
    expect(sheet).toContain('state="frozen"')
    expect(sheet).toContain('<autoFilter ref="A1:B3"/>')
    expect(sheet).toContain('t="inlineStr"')
    expect(sheet).toContain('=HYPERLINK(&quot;https://bad.example&quot;,&quot;click&quot;)')
    expect(sheet).toContain("Cedrick &amp; Co")
    expect(sheet).toContain('<c r="B2" s="4" t="n"><v>12500</v></c>')
  })

  it("rejects reports that exceed safe XLSX export bounds", async () => {
    await expect(toXlsx({
      title: "Large report",
      generatedAt: new Date("2026-12-29T10:00:00.000Z"),
      columns: [{ key: "value", label: "Value" }],
      rows: Array.from({ length: 50_001 }, () => ({ value: 1 })),
    })).rejects.toThrow("Report exceeds the XLSX export limits.")
  })
})
