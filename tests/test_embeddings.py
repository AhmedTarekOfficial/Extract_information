import unittest
from unittest.mock import patch

import numpy as np
from fastapi import FastAPI
from fastapi.testclient import TestClient
from langchain_core.documents import Document

from src.agentic_system.knowledge.embedding import embed_documents, embed_texts
from src.routes.embedding_routes import router


class EmbeddingTests(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(router)
        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    def test_batch_and_normalization(self):
        texts = ["Voltage", "Natural oil circulation and air cooling"] * 5
        vectors = np.array(embed_texts(texts))
        self.assertEqual(vectors.shape, (10, 384))
        np.testing.assert_allclose(np.linalg.norm(vectors, axis=1), 1, atol=1e-5)
        np.testing.assert_allclose(vectors[0], embed_texts(["Voltage"])[0], atol=1e-5)
        np.testing.assert_allclose(vectors[0], vectors[8], atol=1e-5)

    def test_long_text_keeps_tail(self):
        prefix = "power " * 300
        a, b = embed_texts([prefix + "voltage " * 80, prefix + "cooling " * 80])
        self.assertGreater(np.linalg.norm(np.subtract(a, b)), 0.01)

    def test_langchain_metadata(self):
        doc = Document(page_content="11 kV", metadata={"page": 4})
        item = embed_documents([doc])[0]
        self.assertEqual(item["metadata"], {"page": 4})
        self.assertEqual(len(item["embedding"]), 384)
        self.assertEqual(embed_documents([]), [])

    def test_search(self):
        payload = {"query": "What is the primary voltage?", "include_vectors": False,
                   "chunks": [{"text": "Cooling method is ONAN."},
                              {"text": "Primary voltage is 11 kV.", "metadata": {"page": 2}}]}
        response = self.client.post("/embeddings", json=payload)
        self.assertEqual(response.status_code, 200)
        first, second = response.json()["results"]
        self.assertEqual(first["input_index"], 1)
        self.assertEqual(first["metadata"], {"page": 2})
        self.assertGreater(first["score"], second["score"])
        self.assertNotIn("embedding", first)

    def test_vectors_in_order(self):
        chunks = [{"text": "50 Hz"}, {"text": "11 kV"}]
        items = self.client.post("/embeddings", json={"chunks": chunks}).json()["results"]
        self.assertEqual([x["text"] for x in items], ["50 Hz", "11 kV"])
        self.assertEqual(len(items[0]["embedding"]), 384)

    def test_bad_requests(self):
        for chunks in [[], [{"text": "  "}], [{"text": "x" * 4097}], [{"text": "x"}] * 65]:
            self.assertEqual(self.client.post("/embeddings", json={"chunks": chunks}).status_code, 422)

    def test_missing_model(self):
        with patch("src.routes.embedding_routes.embed_texts", side_effect=OSError):
            response = self.client.post("/embeddings", json={"chunks": [{"text": "test"}]})
            self.assertEqual(response.status_code, 503)
