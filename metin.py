"""Sorgu metnini temizleyen ortak fonksiyonlar (analiz, eğitim ve servis kullanır)."""
import re

SQL_KELIMELERI = set("""
select union all from where and or not null like in as is by order group having case when
then else end char chr sleep benchmark waitfor delay pg_sleep count concat dual table insert
update delete drop into values between exists make_set elt regexp_substring repeat right left
randomblob hex upper top distinct join inner on set exec cast convert limit rlike procedure
analyse extractvalue updatexml rand floor
""".split())


def normallestir(metin):
    """Küçük harfe çevirir, boşlukları teke indirir, noktalama çevresindeki boşlukları siler."""
    metin = re.sub(r"\s+", " ", str(metin).replace("İ", "i").lower()).strip()
    return re.sub(r" ?([^\w\s]) ?", r"\1", metin)


def iskelet(metin):
    """Sayıları 0, SQL dışındaki kelimeleri w yaparak sorgunun kalıbını çıkarır."""
    metin = re.sub(r"\d+", "0", normallestir(metin))
    return re.sub(r"[^\W\d]+", lambda m: m[0] if m[0] in SQL_KELIMELERI else "w", metin)
