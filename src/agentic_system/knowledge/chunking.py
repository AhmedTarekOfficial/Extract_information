"""
Book chunking with LangChain.

Splits PDF / TXT / MD files (or raw text) into token-based chunks
(default: 400 tokens per chunk, 60 tokens overlap).

Install:
    pip install langchain-community langchain-text-splitters pypdf tiktoken
"""

from pathlib import Path
from typing import Iterable

from langchain_community.document_loaders import PyPDFLoader, TextLoader
from langchain_core.documents import Document
from langchain_text_splitters import RecursiveCharacterTextSplitter

CHUNK_SIZE = 400
CHUNK_OVERLAP = 60
ENCODING = "cl100k_base"
SEPARATORS = ["\n\n\n", "\n\n", "\n", ". ", "? ", "! ", " ", ""]


def create_splitter(
    chunk_size: int = CHUNK_SIZE,
    chunk_overlap: int = CHUNK_OVERLAP,
    encoding_name: str = ENCODING,
) -> RecursiveCharacterTextSplitter:
    """Create a token-based splitter."""
    if chunk_overlap >= chunk_size:
        raise ValueError("chunk_overlap must be smaller than chunk_size.")

    return RecursiveCharacterTextSplitter.from_tiktoken_encoder(
        encoding_name=encoding_name,
        chunk_size=chunk_size,
        chunk_overlap=chunk_overlap,
        separators=SEPARATORS,
    )


def load_book(file_path: str | Path) -> list[Document]:
    """Load a .pdf, .txt, or .md file using LangChain loaders."""
    path = Path(file_path)
    if not path.is_file():
        raise FileNotFoundError(f"Book file not found: {path}")

    suffix = path.suffix.lower()
    if suffix == ".pdf":
        loader = PyPDFLoader(str(path))
    elif suffix in {".txt", ".md"}:
        loader = TextLoader(str(path), encoding="utf-8")
    else:
        raise ValueError(f"Unsupported format '{suffix}'. Use .pdf, .txt, or .md.")

    return loader.load()


def chunk_documents(
    documents: Iterable[Document],
    chunk_size: int = CHUNK_SIZE,
    chunk_overlap: int = CHUNK_OVERLAP,
    encoding_name: str = ENCODING,
) -> list[Document]:
    """Split Documents into chunks and add chunk_index / token_count metadata."""
    splitter = create_splitter(chunk_size, chunk_overlap, encoding_name)
    chunks = splitter.split_documents(list(documents))

    for index, chunk in enumerate(chunks):
        chunk.metadata["chunk_index"] = index
        # _length_function is the splitter's own token counter (tiktoken inside)
        chunk.metadata["token_count"] = splitter._length_function(chunk.page_content)

    return chunks


def chunk_text(text: str, metadata: dict | None = None, **kwargs) -> list[Document]:
    """Split raw text into chunks."""
    if not text.strip():
        return []
    doc = Document(page_content=text.strip(), metadata=metadata or {})
    return chunk_documents([doc], **kwargs)


def chunk_book_file(file_path: str | Path, **kwargs) -> list[Document]:
    """Load a book file and split it into chunks."""
    return chunk_documents(load_book(file_path), **kwargs)


