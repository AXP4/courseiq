import pdfplumber
from typing import Any

def extract_tables_from_pdf(file_path: str, max_pages: int | None = None) -> list[dict[str, Any]]:
    """
    Returns a list of tables found in the PDF.
    Each table is a dict with page_number and rows (2D list).
    """
    results: list[dict[str, Any]] = []

    with pdfplumber.open(file_path) as pdf:
        page_count = len(pdf.pages)
        limit = page_count if max_pages is None else min(page_count, max_pages)

        for page_index in range(limit):
            page = pdf.pages[page_index]

            # extract_table finds one table; extract_tables finds multiple
            tables = page.extract_tables() or []
            for t in tables:
                # t is list[list[str|None]]
                cleaned = [
                    [(cell or "").strip() for cell in row]
                    for row in t
                    if row and any((cell or "").strip() for cell in row)
                ]
                if cleaned:
                    results.append({
                        "page": page_index + 1,  # 1-based for humans
                        "rows": cleaned
                    })

    return results
