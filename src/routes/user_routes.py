from fastapi import APIRouter 
from pydantic import field_validator , Field , BaseModel
from src.Agentic_system.Embedding import validate_input
router = APIRouter(prefix="/questions" , tags=["Questions"])

class userRoutes(BaseModel) : 
    question : str = Field(min_length=1 , max_length=2000)

    @field_validator("question")
    @classmethod
    def is_empty(cls , q:str) : 
        value = q.strip()
        if value == "" : 
            raise ValueError("للاسف السؤال مينفعش تسيبه فاضي ")
        else : 
            return value 
    
    
        

@router.get("{user_question}")
async def user_question(user_question : str) -> str : 
        return userRoutes.is_empty(user_question)


router2 = APIRouter(prefix="/answer")

@router2.post("/answer")
async def answer(body: userRoutes):
    validated = validate_input(input=body.question)
    return await validated.embed()

    
    