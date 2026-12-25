"""SQL Injection tespit servisi. Çalıştırma: python -m uvicorn app:app"""
import json
import os
import sqlite3
from contextlib import closing
from datetime import datetime
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import tespit

KOK = Path(__file__).parent
VERITABANI = os.environ.get("SQLI_DB", str(KOK / "gecmis.db"))
METRIKLER = json.loads((KOK / "model" / "metrikler.json").read_text(encoding="utf-8"))

app = FastAPI(title="SQL Injection Tespit")


class Girdi(BaseModel):
    sorgu: str = Field(max_length=5000)


def kucuk(metin):
    return metin.replace("İ", "i").replace("ı", "i").lower()


def baglan():
    b = sqlite3.connect(VERITABANI)
    b.row_factory = sqlite3.Row
    b.create_function("kucuk", 1, kucuk, deterministic=True)
    return b


with closing(baglan()) as b, b:
    b.execute("""CREATE TABLE IF NOT EXISTS analiz (
        id INTEGER PRIMARY KEY AUTOINCREMENT, zaman TEXT NOT NULL,
        sorgu TEXT NOT NULL, saldiri INTEGER NOT NULL, sonuc TEXT NOT NULL)""")


@app.middleware("http")
async def guvenlik_basliklari(istek: Request, devam):
    if "\0" in istek.url.path:
        return JSONResponse({"detail": "Sayfa bulunamadı."}, 404)
    yanit = await devam(istek)
    if not istek.url.path.startswith(("/docs", "/openapi")):
        yanit.headers["Content-Security-Policy"] = "default-src 'self'; style-src 'self' 'unsafe-inline'"
    yanit.headers["X-Content-Type-Options"] = "nosniff"
    return yanit


@app.exception_handler(RequestValidationError)
async def gecersiz_istek(istek: Request, hata):
    return JSONResponse({"detail": "Geçersiz istek. Sorgu metin olmalı ve 5.000 karakteri aşmamalı."}, 422)


def sorguyu_denetle(sorgu):
    if not sorgu.strip():
        raise HTTPException(422, "Analiz için bir sorgu yazın.")


@app.post("/api/analiz")
def analiz(girdi: Girdi):
    sorguyu_denetle(girdi.sorgu)
    sonuc = tespit.analiz_et(girdi.sorgu)
    sonuc["zaman"] = datetime.now().isoformat(timespec="seconds")
    with closing(baglan()) as b, b:
        sonuc["id"] = b.execute(
            "INSERT INTO analiz (zaman, sorgu, saldiri, sonuc) VALUES (?, ?, ?, ?)",
            (sonuc["zaman"], girdi.sorgu, int(sonuc["saldiri"]), json.dumps(sonuc, ensure_ascii=False)),
        ).lastrowid
    return sonuc


@app.post("/api/hizli-kontrol")
def hizli_kontrol(girdi: Girdi):
    sorguyu_denetle(girdi.sorgu)
    return tespit.hizli_kontrol(girdi.sorgu)


@app.get("/api/gecmis")
def gecmis(ara: str = "", sonuc: Literal["tumu", "saldiri", "guvenli"] = "tumu"):
    kosul, degerler = "instr(kucuk(sorgu), ?) > 0", [kucuk(ara.strip())]
    if sonuc != "tumu":
        kosul += " AND saldiri = ?"
        degerler.append(int(sonuc == "saldiri"))
    with closing(baglan()) as b:
        satirlar = b.execute(f"SELECT id, sonuc FROM analiz WHERE {kosul} ORDER BY id DESC", degerler).fetchall()
        toplam = b.execute("SELECT COUNT(*) FROM analiz").fetchone()[0]
    return {"toplam": toplam, "kayitlar": [{**json.loads(s["sonuc"]), "id": s["id"]} for s in satirlar]}


@app.delete("/api/gecmis")
def gecmisi_temizle():
    with closing(baglan()) as b, b:
        return {"silinen": b.execute("DELETE FROM analiz").rowcount}


@app.get("/api/modeller")
def modeller():
    return METRIKLER


app.mount("/", StaticFiles(directory=KOK / "web", html=True), name="web")
