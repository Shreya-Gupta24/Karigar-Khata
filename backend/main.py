import os
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers import agents_proposals, ledger_orders, media_voice

load_dotenv()

app = FastAPI(title="Karigar Khata API", version="0.1.0")

frontend_origin = os.getenv("FRONTEND_ORIGIN", "http://localhost:3000")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[frontend_origin],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(ledger_orders.router)
app.include_router(media_voice.router)
app.include_router(agents_proposals.router)


@app.get("/health")
def health_check():
    return {"data": {"status": "ok"}, "error": None}
