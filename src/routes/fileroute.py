from fastapi import APIRouter, HTTPException, UploadFile
from langchain_text_splitters import RecursiveCharacterTextSplitter

from src.agentic_system.knowledge.text_preprocessing import (
    extract_docx_text,
    extract_pdf_text,
)

accept_files = APIRouter(prefix="/file")
EXTRACTORS = {
    "application/pdf": extract_pdf_text,
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": extract_docx_text,
}


@accept_files.post("/upload")
def file_processing(file: UploadFile) -> list[str]:
    extract = EXTRACTORS.get(file.content_type)
    if extract is None:
        raise HTTPException(415, "Only PDF and DOCX are supported")

    data = file.file.read()
    if not data:
        raise HTTPException(422, "The file is empty")
    try:
        text = extract(data)
    except Exception as exc:
        # The two parsers can raise different errors for damaged or encrypted files.
        raise HTTPException(422, "Cannot read this document. Check its format and password protection.") from exc
    if not text:
        raise HTTPException(422, "No readable text found. Scanned pages may need OCR.")

    splitter = RecursiveCharacterTextSplitter(chunk_size=100, chunk_overlap=50)
    return splitter.split_text(text)
