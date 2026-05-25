import * as pdfjsLib from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl

export async function pdfToText(file) {
  const arrayBuffer = await file.arrayBuffer()
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise
  const pageTexts = []

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i)
    const content = await page.getTextContent()
    const text = content.items
      .filter(item => 'str' in item)
      .map(item => item.str)
      .join(' ')
    if (text.trim()) pageTexts.push(text)
  }

  if (pageTexts.length === 0) {
    throw new Error('No text found in this PDF. It may be a scanned image — a text-based PDF is required.')
  }

  return pageTexts.join('\n\n')
}
