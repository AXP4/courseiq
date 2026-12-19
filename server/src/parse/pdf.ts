import { extractText, getDocumentProxy } from 'unpdf'
import { ApiError } from '../errors.ts'

export const MAX_BYTES = 5 * 1024 * 1024
export const MAX_PAGES = 30

/** Opens the PDF, checks its length and returns its text. Costs nothing, so it runs before Claude. */
export async function inspectPdf(bytes: Buffer): Promise<{ pages: number; text: string }> {
  // The first bytes, not the file name, say what a file is
  if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') throw new ApiError(400, 'NOT_A_PDF', "That file isn't a PDF.")
  let pdf
  try {
    pdf = await getDocumentProxy(new Uint8Array(bytes)) // a copy: the reader takes the memory over
  } catch {
    throw new ApiError(400, 'NOT_A_PDF', "That PDF is damaged or locked, so we can't read it.")
  }
  try {
    if (pdf.numPages > MAX_PAGES) throw new ApiError(422, 'TOO_MANY_PAGES', `That PDF has ${pdf.numPages} pages. The limit is ${MAX_PAGES}.`)
    return { pages: pdf.numPages, text: (await extractText(pdf, { mergePages: true })).text }
  } finally {
    await pdf.loadingTask.destroy()
  }
}
