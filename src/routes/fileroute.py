from fastapi import APIRouter , UploadFile  , HTTPException
from langchain_text_splitters import RecursiveCharacterTextSplitter

accept_files = APIRouter(prefix="/file")

@accept_files.post("/upload")
async def file_processing(file: UploadFile):
    allowed_types = {
        "application/pdf",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    }

    if file.content_type not in allowed_types:
        raise HTTPException(status_code=415, detail="Only PDF and DOCX are supported")
    else  :
        splitter = RecursiveCharacterTextSplitter(chunk_size = 100 , chunk_overlap = 50)
        data = await file.read()  # bytes
        text = data.decode("utf-8")  
        dd = splitter.split_text(text)
        return dd
        

    



