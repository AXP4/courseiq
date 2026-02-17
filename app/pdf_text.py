from pypdf import PdfReader

def extract_text_from_pdf(file_path: str, max_pages: int | None = None) -> str:
    reader = PdfReader(file_path)
    texts: list[str] = []

    page_count = len(reader.pages)
    limit = page_count if max_pages is None else min(page_count, max_pages)

    for i in range(limit):
        page = reader.pages[i]
        page_text = page.extract_text() or ""
        texts.append(page_text)

    return "\n".join(texts)
