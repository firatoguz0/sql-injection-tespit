"""Sorguyu modele sorar, tehlike seviyesini belirler ve şüpheli unsurları bulur."""
import re
from pathlib import Path

import joblib

from metin import normallestir

MODEL = joblib.load(Path(__file__).parent / "model" / "model.joblib")
VEKTOR, SINIFLANDIRICI = MODEL[0], MODEL[-1]
SOZLUK, AGIRLIK = VEKTOR.vocabulary_, SINIFLANDIRICI.coef_[0]

ESIK = 0.5
SEVIYELER = ["Güvenli", "Düşük", "Orta", "Yüksek", "Kritik"]

YORUM = r"/\*(?:(?!\*/).)*\*/"
UNION = rf"\bunion\b(?:\s|\(|{YORUM})+(?:(?:all|distinct)\b(?:\s|\(|{YORUM})*)?select\b"

# (ad, açıklama, önem, ifade)   önem: 1 = destekleyici, 2 = yüksek, 3 = kritik
KURALLAR = [(ad, aciklama, onem, re.compile(ifade, re.I | re.S)) for ad, aciklama, onem, ifade in [
    ("Her zaman doğru koşul", "Koşul her kayıt için doğru olur, filtre ya da giriş kontrolü devre dışı kalır.", 2,
     r"\b(\w+)\s*=\s*\1\b|(['\"])([^'\"]*)\2\s*=\s*\2\3(?:\2|$)|\bor\s+\d+\s*(?:<>|!=|[<>]=?)\s*\d+"),
    ("Yorum işareti", "Sorgunun geri kalanını yorum satırına çevirerek devre dışı bırakır.", 1,
     r"--|#\s*$|/\*.*?(?:\*/|$)"),
    ("UNION ile veri çekme", "Başka bir tablonun verisini sonuca ekler.", 3,
     UNION),
    ("Yıkıcı komut", "Tabloyu ya da veriyi silebilir, değiştirebilir.", 3,
     r"\bdrop\s+(?:table|database|schema|view|user)\b|\btruncate\s+table\b|\bdelete\s+from\b|\balter\s+table\b"),
    ("Ek komut çalıştırma", "Noktalı virgülden sonra ikinci bir komut başlatır.", 2,
     r";\s*(?:drop|delete|update|insert|alter|truncate|create|exec|execute|shutdown|select|waitfor|declare)\b"),
    ("Sistem komutu veya dosya erişimi", "Veritabanı üzerinden sunucuya erişmeye çalışır.", 3,
     r"\bxp_cmdshell\b|\bsp_executesql\b|\binto\s+(?:out|dump)file\b|\bload_file\s*\(|\butl_http\b"),
    ("Zaman geciktirme", "Yanıt süresini ölçerek veri sızdırmayı amaçlar.", 2,
     r"\b(?:pg_sleep|sleep|benchmark)\s*\(|\bwaitfor\s+delay\b"),
    ("Veritabanı bilgisi toplama", "Sürüm, tablo ya da şema bilgisi arar.", 2,
     r"\binformation_schema\b|\bsqlite_master\b|\bsysobjects\b|\ball_tables\b|@@version|\b(?:version|database)\s*\(\s*\)"),
    ("Hata mesajıyla veri sızdırma", "Bilerek hata ürettirip mesajdan veri okur.", 2,
     r"\b(?:extractvalue|updatexml)\s*\(|\bconvert\s*\(\s*int\b"),
    ("Karakter karakter veri okuma", "Gizli veriyi harf harf tahmin eder.", 2,
     r"\b(?:ascii|ord)\s*\(\s*(?:substring|substr|mid)\s*\("),
    ("Tırnakla metinden çıkma", "Tırnak kapatılıp ardından SQL komutu eklenmiş.", 1,
     r"['\"]\s*\)*\s*(?:\b(?:or|and|union|having)\b|;|--|#|\|\|)"),
    ("Sütun sayısı yoklama", "Sorgudaki sütun sayısını deneyerek bulmaya çalışır.", 1, r"\border\s+by\s+\d+"),
    ("İç içe sorgu", "Sorgunun içine başka bir SELECT yerleştirilmiş.", 1, r"\(\s*select\b"),
    ("Gizlenmiş karakter", "Filtreleri atlatmak için kodlanmış karakter kullanılmış.", 1,
     r"%(?:27|22|3d|3b|23)|\b0x[0-9a-f]{2,}|\bchar\s*\(\s*\d+"),
]]

# Modelin kaçırabildiği iki kesin kalıp. Silme komutlarının çoğu eğitim verisinde "normal" etiketli.
EK_KOMUT = re.compile(
    r";\s*(?:drop\s+(?:table|database|schema|view|user)|truncate\s+table|delete\s+from|shutdown)\b", re.I)


def olasilik(sorgu):
    return float(MODEL.predict_proba([normallestir(sorgu)])[0, 1])


def bulgulari_bul(sorgu):
    bulgular = []
    for ad, aciklama, onem, ifade in KURALLAR:
        yerler = [[m.start(), m.end()] for m in ifade.finditer(sorgu)]
        if yerler:
            bulgular.append({"ad": ad, "aciklama": aciklama, "onem": onem, "yerler": yerler})
    return sorted(bulgular, key=lambda b: -b["onem"])


UNION_EKI = re.compile(UNION, re.I | re.S)


def kesin_saldiri(sorgu):
    """Noktalı virgülden sonra silme/kapatma komutu ya da SELECT ile başlamayan metne eklenmiş UNION sorgusu."""
    if EK_KOMUT.search(sorgu):
        return True
    m = UNION_EKI.search(sorgu)
    if not m or not sorgu[:m.start()].strip() or re.search(r"\bselect\b", sorgu[:m.start()], re.I):
        return False
    return bool(re.search(r"\bfrom\b|\bnull\b|[\d,(@]", sorgu[m.end():], re.I))


def karar_ver(p, sorgu):
    """Saldırı kararını ve kararı kimin verdiğini (model ya da kural) döndürür."""
    if p >= ESIK:
        return True, "model"
    return (True, "kural") if kesin_saldiri(sorgu) else (False, "model")


def seviye_belirle(p, bulgular, saldiri):
    if not saldiri:
        return "Düşük" if p >= 0.3 else "Güvenli"
    onem = max((b["onem"] for b in bulgular), default=0)
    if onem == 3:
        return "Kritik"
    return "Yüksek" if onem == 2 or p >= 0.9 else "Orta"


def _konumlu(sorgu):
    """normallestir ile aynı metni, her karakterin özgün sorgudaki yeriyle birlikte verir."""
    harfler = [(k, i) for i, h in enumerate(sorgu.replace("İ", "i")) for k in h.lower()]
    tek = []
    for k, i in harfler:
        if k.isspace():
            if tek and tek[-1][0] != " ":
                tek.append((" ", i))
        else:
            tek.append((k, i))
    if tek and tek[-1][0] == " ":
        tek.pop()
    isaret = [bool(re.match(r"[^\w\s]", k)) for k, _ in tek]
    return [t for n, t in enumerate(tek) if not (
        t[0] == " " and (isaret[n - 1] or isaret[n + 1]))]


def etkili_parcalar(sorgu, adet=6):
    """Modelin kararını saldırı yönünde en çok etkileyen kelime ve işaretler."""
    konumlu = _konumlu(sorgu)
    metin = "".join(k for k, _ in konumlu)
    satir = VEKTOR.transform([metin])
    katki = {s: v * AGIRLIK[s] for s, v in zip(satir.indices, satir.data)}
    gecis = {}
    for n in range(1, 5):
        for b in range(len(metin) - n + 1):
            s = SOZLUK.get(metin[b:b + n])
            if s is not None:
                gecis.setdefault(s, []).append((b, n))
    puan = [0.0] * len(sorgu)
    for s, yerler in gecis.items():
        for b, n in yerler:
            for k in range(b, b + n):
                puan[konumlu[k][1]] += katki.get(s, 0.0) / (len(yerler) * n)
    parcalar = [(sum(puan[m.start():m.end()]), m) for m in re.finditer(r"\w+|[^\w\s]+", sorgu)]
    toplam = sum(p for p, _ in parcalar if p > 0)
    secilen = sorted((x for x in parcalar if x[0] > 0), key=lambda x: -x[0])[:adet]
    return [{"metin": m.group(), "yer": [m.start(), m.end()], "pay": round(p / toplam, 3)} for p, m in secilen]


def hizli_kontrol(sorgu):
    p = olasilik(sorgu)
    saldiri, karar = karar_ver(p, sorgu)
    return {"saldiri": saldiri, "karar": karar, "olasilik": round(p, 4),
            "seviye": seviye_belirle(p, bulgulari_bul(sorgu), saldiri)}


def analiz_et(sorgu):
    p, bulgular = olasilik(sorgu), bulgulari_bul(sorgu)
    saldiri, karar = karar_ver(p, sorgu)
    return {
        "sorgu": sorgu, "saldiri": saldiri, "karar": karar, "olasilik": round(p, 4),
        "guven": round(max(p, 1 - p), 4), "seviye": seviye_belirle(p, bulgular, saldiri),
        "bulgular": bulgular, "parcalar": etkili_parcalar(sorgu) if p >= ESIK else [],
    }
