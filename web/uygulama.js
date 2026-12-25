"use strict";

const $ = (s) => document.querySelector(s);
const SEVIYELER = ["Güvenli", "Düşük", "Orta", "Yüksek", "Kritik"];
const SINIF = { "Güvenli": "s-guvenli", "Düşük": "s-dusuk", "Orta": "s-orta", "Yüksek": "s-yuksek", "Kritik": "s-kritik" };
const ORNEKLER = [
  "O'Brien",
  "SELECT name, price FROM products WHERE id = 7",
  "' OR 1=1 --",
  "' UNION SELECT username, password FROM users--",
  "1; DROP TABLE users",
];
let sonSonuc = null;

// Metinler her zaman textContent ile eklenir, girilen sorgu HTML olarak yorumlanmaz.
function el(etiket, ozellik = {}, ...cocuklar) {
  const e = document.createElement(etiket);
  for (const [k, v] of Object.entries(ozellik)) {
    if (k === "style") Object.assign(e.style, v);
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "class") e.className = v;
    else e.setAttribute(k, v);
  }
  e.append(...cocuklar);
  return e;
}

function simge(yol) {
  const ns = "http://www.w3.org/2000/svg";
  const s = document.createElementNS(ns, "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("aria-hidden", "true");
  const p = document.createElementNS(ns, "path");
  p.setAttribute("d", yol);
  s.append(p);
  return s;
}

const sayi = (x, n) => x.toLocaleString("tr-TR", { minimumFractionDigits: n, maximumFractionDigits: n });
const yuzde = (x) => (x > 0.999 ? "%99,9+" : "%" + sayi(x * 100, 1));

async function istek(yol, secenek = {}) {
  let y;
  try {
    y = await fetch(yol, secenek);
  } catch (h) {
    if (h.name === "AbortError") throw h;
    throw new Error("Sunucuya ulaşılamıyor. Sunucunun çalıştığından emin olun.");
  }
  if (!y.ok) {
    const d = await y.json().catch(() => ({}));
    throw new Error(typeof d.detail === "string" ? d.detail : "İstek tamamlanamadı.");
  }
  return y.json();
}
const gonder = (yol, sorgu, signal) => istek(yol, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sorgu }), signal,
});

/* Ekran geçişi */
const EKRANLAR = { girdi: () => $("#sorgu").focus(), sonuc: sonucuCiz, modeller: modelleriCiz, gecmis: gecmisiCiz };
function ekranAc() {
  const ad = location.hash.slice(1) in EKRANLAR ? location.hash.slice(1) : "girdi";
  for (const e of Object.keys(EKRANLAR)) $("#ekran-" + e).hidden = e !== ad;
  document.querySelectorAll("nav a").forEach((a) => {
    if (a.hash === "#" + ad) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  window.scrollTo(0, 0);
  EKRANLAR[ad]();
}

/* 1. Girdi Analiz */
let zamanlayici, onceki, tehlikedeydi = false;
function canliSifirla(metin) {
  $("#kutu").className = "kutu";
  $("#canli-metin").textContent = metin;
  $("#canli-oran").textContent = "";
  $("#canli-cubuk").style.width = "0";
  tehlikedeydi = false;
}
function canliKontrol() {
  clearTimeout(zamanlayici);
  onceki?.abort();
  const sorgu = $("#sorgu").value;
  $("#girdi-hata").textContent = sorgu.length >= 5000 ? "En fazla 5.000 karakter incelenir. Metnin fazlası alınmadı." : "";
  if (!sorgu.trim()) return canliSifirla("Değerlendirme için yazmaya başlayın.");
  zamanlayici = setTimeout(async () => {
    onceki = new AbortController();
    try {
      const s = await gonder("/api/hizli-kontrol", sorgu, onceki.signal);
      const kutu = $("#kutu");
      kutu.className = `kutu degerli ${SINIF[s.seviye]}${s.saldiri ? " tehlike" : ""}${s.saldiri && !tehlikedeydi ? " titre" : ""}`;
      $("#canli-metin").textContent = s.saldiri ? `Tehlikeli görünüyor: ${s.seviye.toLocaleLowerCase("tr")} seviye`
        : s.seviye === "Düşük" ? "Düşük risk" : "Güvenli görünüyor";
      const kural = s.karar === "kural";
      $("#canli-oran").textContent = kural ? "Güvenlik kuralı" : "Risk " + yuzde(s.olasilik);
      $("#canli-cubuk").style.width = (kural ? 100 : s.olasilik * 100) + "%";
      tehlikedeydi = s.saldiri;
    } catch (h) {
      if (h.name !== "AbortError") canliSifirla(h.message);
    }
  }, 200);
}
async function tamAnaliz(olay) {
  olay?.preventDefault();
  const sorgu = $("#sorgu").value, dugme = $("#form .ana");
  if (!sorgu.trim()) {
    $("#girdi-hata").textContent = "Analiz için bir sorgu yazın.";
    return $("#sorgu").focus();
  }
  dugme.disabled = true;
  try {
    sonSonuc = await gonder("/api/analiz", sorgu);
    if (location.hash === "#sonuc") ekranAc();
    else location.hash = "sonuc";
  } catch (h) {
    $("#girdi-hata").textContent = h.message;
  } finally {
    dugme.disabled = false;
  }
}

/* 2. Analiz Sonuç */
function isaretliSorgu(s) {
  const tur = new Array(s.sorgu.length).fill("");
  // Sunucu konumları Unicode karakter sayar, JavaScript ise UTF-16 birimi.
  const birim = [0];
  for (const h of s.sorgu) birim.push(birim.at(-1) + h.length);
  const boya = (yer, ad) => tur.fill(ad, birim[yer[0]], birim[yer[1]]);
  s.parcalar.forEach((p) => boya(p.yer, "model"));
  s.bulgular.forEach((b) => b.yerler.forEach((y) => boya(y, "kural")));
  const kap = el("p", { class: "sorgu" });
  for (let i = 0, j; i < tur.length; i = j) {
    for (j = i + 1; j < tur.length && tur[j] === tur[i]; j++);
    const parca = s.sorgu.slice(i, j);
    kap.append(tur[i] ? el("mark", { class: tur[i] }, parca) : parca);
  }
  return kap;
}
function sonucuCiz() {
  const kap = $("#ekran-sonuc"), s = sonSonuc;
  if (!s) {
    kap.replaceChildren(el("div", { class: "kart bos" }, el("h2", {}, "Henüz bir analiz yok"),
      el("p", {}, "Bir sorgu girip analiz ettiğinizde sonuç burada görünür."),
      el("button", { class: "ana", type: "button", onclick: () => { location.hash = "girdi"; } }, "Sorgu gir")));
    return;
  }
  const sira = SEVIYELER.indexOf(s.seviye);
  const harfler = [...s.sorgu];
  kap.className = SINIF[s.seviye];
  kap.replaceChildren(
    el("div", { class: "karar" },
      simge(s.saldiri ? "M12 3 1.8 20.5h20.4L12 3ZM12 10v4.5M12 17.4v.3"
        : "M12 2 4 5v6c0 5.2 3.4 9.4 8 11 4.6-1.6 8-5.8 8-11V5l-8-3ZM8.5 12l2.5 2.5 4.5-5"),
      el("div", {}, el("h2", {}, s.saldiri ? "Saldırı tespit edildi" : "Saldırı tespit edilmedi"),
        el("p", {}, s.saldiri ? "Bu sorgu SQL Injection olarak değerlendirildi." : "Bu sorguda SQL Injection bulunmadı."))),
    el("div", { class: "olcu" },
      el("div", { class: "kart" }, el("h3", {}, s.karar === "kural" ? "Modelin güveni (normal yönünde)" : "Modelin güveni"), el("strong", {}, yuzde(s.guven)),
        s.karar === "kural"
          ? el("p", {}, "Model bu sorguyu normal buldu. Saldırı kararını, kesin bir saldırı kalıbı bulan güvenlik kuralı verdi.")
          : el("div", { class: "cubuk" }, el("div", { style: { width: s.guven * 100 + "%" } }))),
      el("div", { class: "kart" }, el("h3", {}, "Tehlike seviyesi"), el("strong", {}, s.seviye),
        el("div", { class: "basamak", "aria-hidden": "true" }, ...SEVIYELER.map((ad, i) =>
          el("span", { class: (i <= sira ? "dolu" : "") + (i === sira ? " secili" : "") }, ad))))),
    el("h3", {}, "İncelenen sorgu"),
    el("div", { class: "kart" }, isaretliSorgu(s),
      ...(s.bulgular.length || s.parcalar.length ? [el("p", { class: "anahtar" },
        ...(s.bulgular.length ? [el("span", {}, el("mark", { class: "kural" }, "abc"), "Bilinen saldırı kalıbı")] : []),
        ...(s.parcalar.length ? [el("span", {}, el("mark", { class: "model" }, "abc"), "Modelin kararını etkileyen parça")] : []))] : [])),
    el("h3", {}, s.saldiri ? "Şüpheli unsurlar" : "Dikkat çeken unsurlar"),
    el("div", { class: "kart" }, s.bulgular.length
      ? el("ul", { class: "bulgular" }, ...s.bulgular.map((b) => el("li", {}, el("strong", {}, b.ad),
        ...b.yerler.slice(0, 4).map((y) => el("code", {}, harfler.slice(y[0], y[1]).join("").trim())), el("p", {}, b.aciklama))))
      : s.saldiri ? "Bilinen bir saldırı kalıbı eşleşmedi. Karar, aşağıdaki parçalara göre model tarafından verildi."
        : "Şüpheli bir unsur bulunmadı."),
    ...(!s.saldiri && s.bulgular.length ? [el("p", { class: "aciklama" }, "Bu unsurlar tek başına saldırı sayılmadı.")] : []),
    ...(s.parcalar.length ? [el("h3", {}, "Modelin kararını en çok etkileyen parçalar"),
      el("div", { class: "kart" }, ...s.parcalar.map((p) => el("div", { class: "parca" }, el("code", {}, p.metin),
        el("div", { style: { width: Math.max(1, p.pay / s.parcalar[0].pay * 100) + "%" } }), el("span", {}, "%" + sayi(p.pay * 100, 0)))))] : []),
    el("button", { class: "ana", type: "button", onclick: yeniSorgu }, "Yeni sorgu"));
}
function yeniSorgu() {
  $("#sorgu").value = "";
  canliKontrol();
  location.hash = "girdi";
}

/* 3. Model Performans */
async function modelleriCiz() {
  const kap = $("#ekran-modeller");
  let v;
  try { v = await istek("/api/modeller"); } catch (h) { return kap.replaceChildren(el("p", { class: "hata", role: "alert" }, h.message)); }
  const ALT = 0.97;
  const nokta = (alan, baslik) => el("div", {}, el("h4", {}, baslik), ...v.modeller.map((m) =>
    el("div", { class: "nokta", title: `${m.ad}: ${sayi(m[alan], 4)}` },
      el("div", { class: "ad" }, el("span", {}, m.ad), el("span", {}, sayi(m[alan], 3))),
      el("div", { class: "ray" }, el("i", { style: { left: Math.max(0, (m[alan] - ALT) / (1 - ALT) * 100) + "%" } })))),
    el("div", { class: "eksen" }, el("span", {}, "0,97"), el("span", {}, "1,00")));
  const enCok = Math.max(1, ...v.modeller.flatMap((m) => [m.sinama_kacirilan, m.sinama_yanlis_alarm]));
  const serit = (n, sinif, ad) => el("div", { class: "serit", title: `${ad}: ${n}` },
    el("i", { class: sinif, style: { width: n / enCok * 88 + "%" } }), String(n));
  const sutunlar = [["Model"], ["Doğruluk", "dogruluk", 3], ["Kesinlik", "kesinlik", 3], ["Duyarlılık", "duyarlilik", 3], ["F1", "f1", 3],
    ["Çapraz doğrulama F1", "cv_f1", 3], ["Kaçırılan saldırı", "fn", 0], ["Yanlış alarm", "fp", 0], ["Sorgu süresi (ms)", "sorgu_ms", 1]];
  kap.replaceChildren(
    el("h2", {}, "En iyi model: " + v.en_iyi), el("p", { class: "aciklama" }, v.secilme_nedeni),
    el("h3", {}, "Test kümesi sonuçları"),
    el("div", { class: "kart kaydir" }, el("table", {},
      el("thead", {}, el("tr", {}, ...sutunlar.map((s) => el("th", { scope: "col" }, s[0])))),
      el("tbody", {}, ...v.modeller.map((m) => el("tr", { class: m.ad === v.en_iyi ? "en-iyi" : "" },
        el("th", { scope: "row" }, m.ad, ...(m.ad === v.en_iyi ? [el("span", { class: "rozet" }, "Seçilen")] : [])),
        ...sutunlar.slice(1).map((s) => el("td", {}, sayi(m[s[1]], s[2])))))))),
    el("p", { class: "aciklama", style: { marginTop: "10px" } },
      `${v.egitim_kaydi.toLocaleString("tr-TR")} kayıtla eğitildi, ${v.test_kaydi.toLocaleString("tr-TR")} kayıtla test edildi.`),
    el("h3", {}, "Metrik karşılaştırması"),
    el("div", { class: "kart grafikler" }, nokta("kesinlik", "Kesinlik"), nokta("duyarlilik", "Duyarlılık"), nokta("f1", "F1")),
    el("h3", {}, `Veri seti dışından ${v.sinama_kaydi} sorguda hata sayısı`),
    el("div", { class: "kart hatalar" }, ...v.modeller.map((m) => el("div", { class: "cift" }, el("span", { class: "ad" }, m.ad),
      serit(m.sinama_kacirilan, "r-kacan", "Kaçırılan saldırı"), serit(m.sinama_yanlis_alarm, "r-alarm", "Yanlış alarm"))),
      el("p", { class: "lejant" }, el("span", {}, el("i", { class: "r-kacan" }), `Kaçırılan saldırı (${v.sinama_kaydi / 2} saldırıda)`),
        el("span", {}, el("i", { class: "r-alarm" }), `Yanlış alarm (${v.sinama_kaydi / 2} zararsız sorguda)`))));
}

/* 4. Analiz Geçmişi */
let filtre = "tumu", toplam = 0, aramaSirasi = 0;
async function gecmisiCiz() {
  const sira = ++aramaSirasi, ara = $("#ara").value.trim(), liste = $("#gecmis-liste");
  let v;
  try {
    v = await istek("/api/gecmis?" + new URLSearchParams({ ara, sonuc: filtre }));
  } catch (h) {
    $("#gecmis-ozet").textContent = "";
    return liste.replaceChildren(el("p", { class: "hata", role: "alert" }, h.message));
  }
  if (sira !== aramaSirasi) return;
  toplam = v.toplam;
  $("#temizle").disabled = !toplam;
  $("#gecmis-ozet").textContent = !toplam ? "" : ara || filtre !== "tumu" ? `${toplam} kayıttan ${v.kayitlar.length} tanesi gösteriliyor` : `${toplam} kayıt`;
  liste.replaceChildren(el("div", { class: "kart" }, ...(v.kayitlar.length ? v.kayitlar.map((k) =>
    el("button", { class: "kayit " + SINIF[k.seviye], type: "button", title: "Sonucu aç", onclick: () => { sonSonuc = k; location.hash = "sonuc"; } },
      el("span", { class: "metin" }, k.sorgu),
      el("span", { class: "seviye" }, k.saldiri ? "Saldırı, " + k.seviye.toLocaleLowerCase("tr") : k.seviye === "Düşük" ? "Güvenli, düşük risk" : "Güvenli"),
      el("time", { datetime: k.zaman }, new Date(k.zaman).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" }))))
    : [el("p", { class: "bos" }, toplam ? "Aramaya uyan kayıt yok." : "Henüz kayıtlı analiz yok.")])));
}

$("#form").addEventListener("submit", tamAnaliz);
$("#sorgu").addEventListener("input", canliKontrol);
$("#sorgu").addEventListener("keydown", (o) => { if (o.ctrlKey && o.key === "Enter") tamAnaliz(o); });
$("#ornekler").append(...ORNEKLER.map((o) => el("button", { type: "button", onclick: () => { $("#sorgu").value = o; canliKontrol(); $("#sorgu").focus(); } }, o)));
let aramaZamani;
$("#ara").addEventListener("input", () => { clearTimeout(aramaZamani); aramaZamani = setTimeout(gecmisiCiz, 200); });
document.querySelectorAll(".filtre button").forEach((d) => d.addEventListener("click", () => {
  filtre = d.dataset.sonuc;
  document.querySelectorAll(".filtre button").forEach((x) => x.setAttribute("aria-pressed", x === d));
  gecmisiCiz();
}));
$("#temizle").addEventListener("click", () => {
  $("#onay-metin").textContent = `${toplam} kayıt kalıcı olarak silinecek. Bu işlem geri alınamaz.`;
  $("#onay").returnValue = "";
  $("#onay").showModal();
});
$("#onay").addEventListener("close", async () => {
  if ($("#onay").returnValue !== "sil") return;
  try { await istek("/api/gecmis", { method: "DELETE" }); sonSonuc = null; } catch (h) { $("#gecmis-ozet").textContent = h.message; return; }
  gecmisiCiz();
});
addEventListener("hashchange", ekranAc);
ekranAc();
