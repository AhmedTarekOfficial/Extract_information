import unittest
from io import BytesIO

from docx import Document
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from src.routes.fileroute import accept_files

PDF = "application/pdf"
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def sample_pdf(blank=False):
    writer = PdfWriter()
    page = writer.add_blank_page(width=300, height=300)
    if not blank:
        font = DictionaryObject({
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type1"),
            NameObject("/BaseFont"): NameObject("/Helvetica"),
        })
        page["/Resources"][NameObject("/Font")] = DictionaryObject({NameObject("/F1"): font})
        stream = DecodedStreamObject()
        stream.set_data(b"BT /F1 12 Tf 20 200 Td (Rated power: 1000 kVA) Tj ET")
        page[NameObject("/Contents")] = writer._add_object(stream)
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


class UploadTests(unittest.TestCase):
    def upload(self, data, mime=PDF):
        app = FastAPI()
        app.include_router(accept_files)
        with TestClient(app) as client:
            return client.post("/file/upload", files={"file": ("sample", data, mime)})

    def test_pdf(self):
        self.assertEqual(self.upload(sample_pdf()).json(), ["Rated power: 1000 kVA"])

    def test_docx_table(self):
        doc = Document()
        doc.add_paragraph("Specifications")
        row = doc.add_table(rows=1, cols=2).rows[0]
        row.cells[0].text = "Voltage"
        row.cells[1].text = "11 kV"
        output = BytesIO()
        doc.save(output)
        self.assertEqual(self.upload(output.getvalue(), DOCX).json(), ["Specifications\nVoltage\t11 kV"])

    def test_invalid_uploads(self):
        for data, mime, status in [(b"", PDF, 422), (b"bad", PDF, 422),
                                   (b"bad", DOCX, 422), (sample_pdf(True), PDF, 422),
                                   (b"text", "text/plain", 415)]:
            with self.subTest(data=data[:5], mime=mime):
                self.assertEqual(self.upload(data, mime).status_code, status)
