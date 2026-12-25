# Makine Öğrenmesiyle SQL Injection Tespiti

Girilen sorgunun SQL Injection içerip içermediğini makine öğrenmesiyle tespit eden web uygulaması. Yazarken anlık risk değerlendirmesi yapar, tam analizde güven düzeyini, tehlike seviyesini ve sorgudaki şüpheli unsurları gösterir.

## Kurulum

Python 3.12 gerekir.

```
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m uvicorn app:app
```

Tarayıcıda http://127.0.0.1:8000 adresi açılır. Windows'ta `baslat.bat` dosyası bu adımların tamamını yapar. İlk açılışta paketler indirildiği için internet bağlantısı gerekir.

## Veri seti

SQL Injection Dataset (Sajid576, Kaggle): https://www.kaggle.com/datasets/sajid576/sql-injection-dataset

Notebook'ları yeniden çalıştırmak için `Modified_SQL_Dataset.csv` dosyası `veri` klasörüne konur, sonra notebook'lar sırayla çalıştırılır:

```
.venv\Scripts\python -m nbconvert --to notebook --execute --inplace notebooks/01_veri_analizi.ipynb
.venv\Scripts\python -m nbconvert --to notebook --execute --inplace notebooks/02_model_gelistirme.ipynb
```

Eğitilmiş model `model` klasöründe hazır olduğundan uygulamayı kullanmak için bu adım gerekmez.

## Model

Metinler 1-4 karakterlik TF-IDF özelliklerine dönüştürülür. Eğitim ve test kümeleri, aynı sorgu kalıbı iki tarafta birden yer almayacak şekilde ayrılmıştır.

| Model | Kesinlik | Duyarlılık | F1 |
|---|---|---|---|
| Naive Bayes | 0,980 | 0,983 | 0,982 |
| **Logistic Regression** | **0,998** | **0,987** | **0,993** |
| Random Forest | 0,999 | 0,979 | 0,989 |

Veri setinde `; DROP TABLE` gibi örneklerin çoğu normal etiketlenmiştir. Bu nedenle noktalı virgülden sonra silme ya da kapatma komutu gelen sorgular ile SELECT ile başlamayan bir metne eklenmiş `UNION SELECT` ifadeleri, model kararından bağımsız olarak bir güvenlik kuralıyla saldırı sayılır. Arayüz bu durumu ayrıca belirtir.

## Uç noktalar

| Yöntem ve adres | Görev |
|---|---|
| `POST /api/analiz` | Tam analiz yapar ve geçmişe kaydeder |
| `POST /api/hizli-kontrol` | Yazarken çalışan hafif kontrol |
| `GET /api/gecmis?ara=&sonuc=` | Geçmişi listeler, arar ve filtreler |
| `DELETE /api/gecmis` | Geçmişi temizler |
| `GET /api/modeller` | Tüm modellerin performans metrikleri |

## Dosyalar

| Dosya | İçerik |
|---|---|
| `notebooks/01_veri_analizi.ipynb` | Veri analizi |
| `notebooks/02_model_gelistirme.ipynb` | Model karşılaştırması ve eğitim |
| `metin.py` | Metin temizleme |
| `tespit.py` | Model, tehlike seviyesi ve şüpheli unsurlar |
| `app.py` | Arka uç servis |
| `web/` | Web arayüzü |
