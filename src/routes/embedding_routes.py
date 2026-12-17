"""Embed text chunks or rank them against an optional question."""
from typing import Annotated

import numpy as np
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, StringConstraints, model_validator

from src.agentic_system.knowledge.embedding import DIMENSIONS, MODEL, REVISION, embed_texts

router = APIRouter(tags=["Embeddings"])
Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4096)]


class ChunkInput(BaseModel):
    text: Text
    metadata: dict = Field(default_factory=dict)


class EmbeddingRequest(BaseModel):
    chunks: list[ChunkInput] = Field(min_length=1, max_length=64)
    query: Text | None = None
    include_vectors: bool = True

    @model_validator(mode="after")
    def check_size(self):
        if sum(len(chunk.text) for chunk in self.chunks) > 32768:
            raise ValueError("Send at most 32768 characters per batch")
        return self


@router.post("/embeddings")
def embeddings(request: EmbeddingRequest):
    """Preserve input order unless a query requests descending cosine similarity."""
    texts = [c.text for c in request.chunks]
    if request.query:
        texts.append(request.query)
    try:
        vectors = embed_texts(texts)
    except (OSError, RuntimeError) as exc:
        raise HTTPException(503, "Embedding model unavailable. Check the local model setup.") from exc

    items = []
    for index, chunk in enumerate(request.chunks):
        item = dict(chunk.model_dump(), input_index=index)
        if request.include_vectors:
            item["embedding"] = vectors[index]
        if request.query:
            item["score"] = float(np.clip(np.dot(vectors[index], vectors[-1]), -1, 1))
        items.append(item)
    if request.query:
        items.sort(key=lambda item: item["score"], reverse=True)
    return {"model": MODEL, "revision": REVISION, "dimensions": DIMENSIONS, "results": items}
