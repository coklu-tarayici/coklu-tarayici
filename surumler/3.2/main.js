const { app, BrowserWindow, ipcMain, Menu, Tray, dialog, screen, net, clipboard } = require('electron');
const { spawn, execFile } = require('child_process');
const path = require('path'), fs = require('fs'), crypto = require('crypto'), http = require('http');
const SURUM = '3.2', GEREKLI_EKLENTI = '1.1.0', PORT = 47653;
const { guncelle, temel } = global.EGETEK;

const dosya = () => path.join(app.getPath('userData'), 'hesaplar.json');
const yeniId = () => crypto.randomBytes(6).toString('hex');
let win, tepsi, cikiyor = false, ayar, yeniSurum = null, zaman = null, dockZaman = null, sonDock = '';

// ad: [açılış adresi, arama adresi, renk, arama adresinin sonu]
const SITELER = {
  __proto__: null,
  'Trendyol': ['https://www.trendyol.com/', 'https://www.trendyol.com/sr?q='],
  'Hepsiburada': ['https://www.hepsiburada.com/', 'https://www.hepsiburada.com/ara?q='],
  'N11': ['https://www.n11.com/', 'https://www.n11.com/arama?q=', '#d6336c'],
  'MediaMarkt': ['https://www.mediamarkt.com.tr/', 'https://www.mediamarkt.com.tr/tr/search.html?query=', '#c92a2a'],
  'Teknosa': ['https://www.teknosa.com/', 'https://www.teknosa.com/arama/?s=', '#2f7de1'],
  'Gratis': ['https://www.gratis.com/', 'https://www.gratis.com/search?q=', '#8b4fd9'],
  'Migros': ['https://www.migros.com.tr/', 'https://www.migros.com.tr/arama?q=', '#f27a1a'],
  'BİM': ['https://www.bim.com.tr/', 'https://www.google.com/search?q=site%3Abim.com.tr%20', '#c92a2a'],   // sitesinde arama yok
  'A101': ['https://www.a101.com.tr/', 'https://www.a101.com.tr/arama?k=', '#0c8599'],
  'Vatan Bilgisayar': ['https://www.vatanbilgisayar.com/', 'https://www.vatanbilgisayar.com/arama/', '#2f7de1', '/'],
  'Pazarama': ['https://www.pazarama.com/', 'https://www.pazarama.com/arama?q=', '#d6336c'],
  'Samsung': ['https://www.samsung.com/tr/', 'https://www.samsung.com/tr/search/?searchvalue=', '#495057'],
  'Xiaomi (mi.com)': ['https://www.mi.com/tr/', 'https://www.mi.com/tr/search/', '#f27a1a'],
  'Trendyol Satıcı': ['https://partner.trendyol.com/'],
  'Hepsiburada Satıcı': ['https://merchant.hepsiburada.com/']
};
// Her sürümün siteleri bir kez eklenir; sonradan silinen geri gelmez
const EK_SITELER = [
  ['N11', 'MediaMarkt', 'Teknosa', 'Gratis', 'Migros', 'BİM', 'A101'],            // v1.1
  ['Vatan Bilgisayar', 'Pazarama', 'Samsung', 'Xiaomi (mi.com)']                  // v1.2
];
function siteleriEkle() {
  for (const s of EK_SITELER.slice(ayar.siteSurum || 0).flat()) {
    const [url, , renk] = SITELER[s], host = new URL(url).host.replace(/^www\./, '');
    if (!ayar.hesaplar.some(h => h.site === s || String(h.url).includes(host))) ayar.hesaplar.push({ id: yeniId(), ad: s.replace(/ \(.*/, ''), site: s, url, renk });
  }
  ayar.siteSurum = Math.max(ayar.siteSurum || 0, EK_SITELER.length);
}

// v2.2: kullanıcının eklediği platformlar ayar.platformlar içinde durur, hazır sitelerle aynı tabloya girer
const HAZIR = Object.keys(SITELER), ornekRenk = ['#ff9a4d', '#4fd08a', '#6fb1ff', '#ff7ab0', '#b794ff', '#4fd0df', '#ffcf5c', '#ff7b7b', '#a9c1de'];
const alan = u => { try { return new URL(u).host.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };
const kucuk = s => String(s).toLocaleLowerCase('tr');
function platformlariYukle() {
  for (const k of Object.keys(SITELER)) if (!HAZIR.includes(k)) delete SITELER[k];
  for (const p of ayar.platformlar) SITELER[p.ad] = [p.url, p.ara || undefined, p.renk];
}
const platformGecerli = p => p && typeof p.ad === 'string' && p.ad.trim() && p.ad.length <= 24 && /^https?:\/\/[^/\s]+\.[^/\s]+/i.test(p.url || '') && (!p.ara || (/^https?:/i.test(p.ara) && /deneme/i.test(p.ara)));
function platformAdi(url) {      // amazon.com.tr -> Amazon
  const l = alan(url).split('.'), i = l.length > 2 && /^(com|net|org|gen|web|co|gov|edu|bel|info|biz)$/.test(l.at(-2)) ? -3 : -2;
  const a = (l.at(i) || l[0] || 'Platform').slice(0, 20), kok = a[0].toUpperCase() + a.slice(1); let k = kok, n = 2;
  while (Object.keys(SITELER).some(s => kucuk(s) === kucuk(k))) k = kok + ' ' + n++; return k;
}
function sahipsizleriTasi() {    // eski "Diğer" hesapları kendi platform başlığına geçer; adı ve kapsayıcısı (girişi) değişmez
  for (const h of ayar.hesaplar) if (!SITELER[h.site]) {
    const eski = h.site; let s = Object.keys(SITELER).find(k => alan(SITELER[k][0]) === alan(h.url));
    if (!s) { s = platformAdi(h.url); ayar.platformlar.push({ ad: s, url: new URL(h.url).origin + '/', ara: null, renk: ornekRenk[ayar.platformlar.length % ornekRenk.length] }); platformlariYukle(); }
    h.site = s; for (const f of ayar.favoriler) if (f.site === eski && alan(f.url) === alan(h.url)) f.site = s;
  }
  const var_ = new Set(ayar.hesaplar.map(h => h.site)); ayar.gizli = ayar.gizli.filter(s => s !== 'Diğer'); ayar.kapaliGruplar = ayar.kapaliGruplar.filter(s => var_.has(s));
  ayar.hesaplar = [...var_].flatMap(s => ayar.hesaplar.filter(h => h.site === s));
}

function varsayilan() {
  const h = (ad, site, renk) => ({ id: yeniId(), ad, site, url: SITELER[site][0], renk });
  return { hesaplar: [h('Trendyol 1', 'Trendyol', '#f27a1a'), h('Trendyol 2', 'Trendyol', '#2f7de1'), h('Hepsiburada 1', 'Hepsiburada', '#12a150'), h('Hepsiburada 2', 'Hepsiburada', '#8b4fd9')],
    favoriler: [], platformlar: [], yedekKlasor: null, kapaliGruplar: [], aramaSiteleri: null, takimlar: [], gizli: [], yeniAcik: [], sik: true, kenar: true, oto: true, yaninda: true, magaza: false, kodOku: false, acilis: {}, panelGenis: 350 };
}
function yukle() {
  for (const f of [dosya(), dosya() + '.yedek']) {
    try { const a = JSON.parse(fs.readFileSync(f, 'utf8')); if (Array.isArray(a.hesaplar)) return { ...varsayilan(), ...a }; } catch {}
  }
  return varsayilan();
}
function kaydet() {
  const f = dosya(), t = f + '.tmp';
  try {
    fs.writeFileSync(t, JSON.stringify(ayar, null, 1));
    if (fs.existsSync(f)) fs.copyFileSync(f, f + '.yedek');
    fs.renameSync(t, f);
  } catch (e) { olay('mesaj', 'Ayar kaydedilemedi: ' + e.message); }
}
// v1.5: her hesaba bir Firefox kapsayıcı adı verilir (program adı değişse de aynı kalır)
function kapsayiciVer() {
  const var_ = k => ayar.hesaplar.some(x => x.kap === k);
  const kok = h => h.site === 'Diğer' ? h.ad : h.site.replace(/ \(.*/, ''), bos = ayar.hesaplar.filter(h => !h.kap);
  for (const h of bos) if (/ \d+$/.test(h.ad) && h.ad.startsWith(kok(h) + ' ') && !var_(h.ad)) h.kap = h.ad;   // "Trendyol 2" adını korur
  for (const h of bos) if (!h.kap) {
    let k = kok(h), n = 1; if (ayar.hesaplar.filter(x => x.site === h.site).length > 1 || var_(k)) { while (var_(k + ' ' + n)) n++; k += ' ' + n; }
    h.kap = k;
  }
  for (const h of ayar.hesaplar) if (h.acildi === undefined) {     // v1.9: adı hiç değişmemiş, notsuz satırlar "yeni" sayılır
    const kok = h.site === 'Diğer' ? 'Hesap' : h.site.replace(/ \(.*/, '');
    h.acildi = !!(h.notlar || []).length || !(h.ad === kok || (h.ad.startsWith(kok + ' ') && /^\d+$/.test(h.ad.slice(kok.length + 1))));
  }
  if (!ayar.grupSurum) {      // v1.6: her site ayrı başlık; tek hesaplı siteler kapalı başlar
    const say = s => ayar.hesaplar.filter(h => h.site === s).length;
    ayar.kapaliGruplar = [...new Set(ayar.hesaplar.map(h => h.site))].filter(s => say(s) === 1); ayar.grupSurum = 1;
  }
  if (!ayar.ffSurum) { const c = !firefoxBul() && !!chromeBul(); for (const h of ayar.hesaplar) h.chrome = c; ayar.ffSurum = 1; }
}
const olay = (ad, v) => { if (win && !win.isDestroyed()) win.webContents.send('olay', ad, v); for (const p of paneller) p.yaz({ olay: ad, v }); };
const hesap = id => ayar.hesaplar.find(h => h.id === id);
const webMi = u => /^https?:\/\//i.test(u || '');

function aramaAdresi(site, s) {
  const [, ara = 'https://www.google.com/search?q=', , son = ''] = SITELER[site] || [];
  if (/deneme/i.test(ara) && !HAZIR.includes(site)) { const i = ara.search(/deneme/i), q = ara.indexOf('?'), y = encodeURIComponent(q < 0 || i < q ? s.replace(/[\/\\]+/g, ' ') : s); return ara.replace(/deneme/gi, () => y); }
  // Arama adresi "/" ile bitiyorsa model kodundaki "/" (DST8050/20) adresi bozar
  return ara + encodeURIComponent(ara.endsWith('/') ? s.replace(/[\/\\]+/g, ' ') : s) + son;
}
// v2.3: fiyat karşılaştırma siteleri. Hesap değildir; her biri kendi kapsayıcısında tek sekme kullanır
const FIYAT = {
  'Akakçe': { kap: 'Fiyat Akakçe', renk: 'yellow', url: s => 'https://www.akakce.com/arama/?q=' + encodeURIComponent(s) },
  'Cimri': { kap: 'Fiyat Cimri', renk: 'blue', url: s => 'https://www.cimri.com/arama?q=' + encodeURIComponent(s) },
  'Epey': { kap: 'Fiyat Epey', renk: 'red', url: s => {      // Epey aramayı adreste kodlanmış taşır; düz harflerle "/" ve "+" oluşmaz
    s = s.replace(/ı/g, 'i').normalize('NFKD').replace(/[^\x20-\x7e]/g, '').replace(/["?>~]/g, ' ').replace(/\s+/g, ' ').trim();
    return 'https://www.epey.com/arama/e/' + Buffer.from(`a:2:{s:3:"ara";s:${s.length}:"${s}";s:7:"arasira";i:1;}_N;`).toString('base64') + '/'; } }
};
const fiyatSec = () => Object.keys(FIYAT).filter(k => !(ayar.fiyatHaric || []).includes(k));
function fiyatMetni(s) {      // kutu boşsa Firefox'ta açık ürünün adı
  s = String(s || '').trim(); if (s) return aramaMetni(s).trim();
  const e = etkinSekme(); if (!e || /epey\.com\/arama\//.test(e.url)) return ''; const y = aramaMetni(e.url).trim(); if (!y) return '';
  const b = e.baslik.split(/\s+[|–—]\s+/)[0].replace(/\s+-\s+[^-]*$/, '').replace(/[\s,]+(Fiyat|Yorum|Özellikleri|Satın Al).*$/i, '').replace(/[\s,;:-]+$/, '').trim();
  const duz = x => x.toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFKD').replace(/[^a-z0-9 ]/g, ''), l = new Set(duz(y).split(' '));
  return duz(b).split(' ').filter(k => k.length > 1 && l.has(k)).length >= 2 ? b.split(/\s+/).slice(0, 10).join(' ') : y;
}
const linkMi = s => webMi(s) || /^[^\s/]+\.[a-z]{2,}([/:?#]|$)/i.test(s);
const sade = u => { try { return new URL(u).host.replace(/^www\./, ''); } catch { return ''; } };
const KISA = { 'ty.gl': 'trendyol.com', 'app.hb.biz': 'hepsiburada.com', 'hb.biz': 'hepsiburada.com' };
function siteHesaplari(u) {   // linkin ait olduğu sitenin hesapları
  const k = KISA[sade(u)] || sade(u), tam = ayar.hesaplar.filter(h => sade(h.url) === k);
  return tam.length ? tam : ayar.hesaplar.filter(h => sade(h.url) && k.endsWith('.' + sade(h.url)));
}
function aramaMetni(s) {      // ürün linkinden aranacak kelimeleri çıkar
  s = String(s || '').trim(); if (!linkMi(s)) return s;
  try {
    const u = new URL(webMi(s) ? s : 'https://' + s);
    for (const k of ['q', 'query', 'searchvalue', 's', 'k']) if (u.searchParams.get(k)) return u.searchParams.get(k);
    let p = decodeURIComponent(u.pathname).split('/').filter(Boolean).pop() || '';
    p = p.replace(/\.(html?|aspx)$/i, '').replace(/-pm?-[a-z0-9]+$/i, '').replace(/-\d{5,}$/, '').replace(/[-_]+/g, ' ').trim();
    return /[a-z]/i.test(p) ? p.split(' ').slice(0, 8).join(' ') : '';
  } catch { return ''; }
}

function adres(s, h) {
  s = String(s || '').trim();
  if (!s) return null;
  if (!webMi(s)) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[^\s/:]+:\d+/.test(s)) return null;
    if (!/\s/.test(s) && /^[^\s/]+\.[a-z]{2,}([/:?#]|$)/i.test(s)) s = 'https://' + s;
    else {
      return aramaAdresi(h?.site, s);
    }
  }
  try { return new URL(s).href; } catch { return null; }
}


// ---- Firefox eklentisiyle bağlantı (yalnızca bu bilgisayar) ----
const OTURUM = yeniId(), ANAHTAR = crypto.randomBytes(24).toString('hex');
let paneller = [], istekPencere = null, ekSurum = null;      // paneller: açık kenar çubukları { w, yaz }
const kenarda = () => ayar.kenar && paneller.length > 0;
let bekleyenler = [], kuyruk = [], sonGorulen = 0, ffSekme = [], sunucu;
const bagli = () => bekleyenler.length > 0 || Date.now() - sonGorulen < 4000;
// v2.4: GitHub'dan güncelleme. son.json imzalıdır; imza ya da dosya özeti tutmazsa hiçbir şey yazılmaz.
// İnen dosyalar GUNCELLEME klasörüne konur, kurulumu her zamanki güncelleyici yapar.
const YAYIN = process.env.HESAPLAR_YAYIN || 'https://raw.githubusercontent.com/coklu-tarayici/coklu-tarayici/main/';
const YAYIN_ANAHTARI = crypto.createPublicKey({ key: Buffer.from('MCowBQYDK2VwAyEAh2HRYc8Iq6NrkNqkLhnI3GlquP8VYjCNuWxR6Ei5bW0=', 'base64'), format: 'der', type: 'spki' });
let yayinSuruyor = null;
async function indir(yol, sinir) {
  const r = await net.fetch(YAYIN + yol, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { durum: r.status });
  const b = Buffer.from(await r.arrayBuffer()); if (b.length > sinir) throw new Error('dosya çok büyük'); return b;
}
async function yayinBak() {     // döner: { yeni } | { guncel } | { hata }
  const kok = process.env.HESAPLAR_KOK || (app.isPackaged ? path.dirname(path.dirname(process.execPath)) : null); if (!kok) return { guncel: true };
  try {
    const z = JSON.parse((await indir('son.json', 50000)).toString('utf8'));
    if (!crypto.verify(null, Buffer.from(String(z.veri)), YAYIN_ANAHTARI, Buffer.from(String(z.imza), 'base64'))) return { hata: 'Güncellemenin imzası geçersiz, kurulmadı.' };
    const s = JSON.parse(z.veri); if (!['coklu-tarayici', 'egetek-coklu-tarayici'].includes(s.program) || !/^\d+(\.\d+){1,3}$/.test(s.surum)) return { hata: 'Güncelleme bilgisi okunamadı.' };
    if (!guncelle.buyuk(s.surum, SURUM)) return { guncel: true };
    const h = path.join(kok, 'GUNCELLEME'), son = path.join(h, 'surum.json'); let eldeki = null;
    try { eldeki = JSON.parse(fs.readFileSync(son, 'utf8').replace(/^\uFEFF/, '')).surum; } catch {}
    if (!eldeki || guncelle.buyuk(s.surum, eldeki)) {
      const ic = {};
      for (const f of guncelle.DOSYALAR) { ic[f] = await indir('surumler/' + s.surum + '/' + f, 5e6); if (crypto.createHash('sha256').update(ic[f]).digest('hex') !== s.dosyalar[f]) return { hata: 'İnen dosya bozuk, sonra tekrar denenecek.' }; }
      fs.mkdirSync(h, { recursive: true }); for (const f in ic) fs.writeFileSync(path.join(h, f), ic[f]);
      fs.writeFileSync(son, JSON.stringify({ surum: s.surum, notlar: s.notlar, dosyalar: s.dosyalar }, null, 1));
    }
    bekleyenBak(); return yeniSurum ? { yeni: yeniSurum.surum } : { guncel: true };
  } catch (e) { return { hata: e.durum === 404 ? 'Henüz yayınlanmış bir sürüm yok.' : e.code === 'EPERM' || e.code === 'EACCES' ? 'GUNCELLEME klasörüne yazılamıyor.' : 'GitHub’a ulaşılamadı. İnternet bağlantını kontrol et.' }; }
}
const yayinDenetle = () => yayinSuruyor || (yayinSuruyor = yayinBak().finally(() => { yayinSuruyor = null; }));
function bekleyenBak() { const b = guncelle.bekleyen(SURUM); if (b?.surum !== yeniSurum?.surum) { yeniSurum = b; yay(); } }
const paket = () => JSON.stringify({ oturum: OTURUM, anahtar: ayar.kenar ? ANAHTAR : null, kaplar: [...ayar.hesaplar.map(h => h.kap), ...Object.values(FIYAT).map(f => f.kap)], komutlar: kuyruk.splice(0).filter(k => Date.now() - k.zaman < 40000) });
function bosalt() { const c = bekleyenler.shift(); if (c) { clearTimeout(c.zt); sonGorulen = Date.now(); c.end(paket()); } }
function panelIstek(q, c, u, red) {
  const w = Number.isInteger(+u.searchParams.get('w')) ? +u.searchParams.get('w') || null : null;
  c.setHeader('Cache-Control', 'no-store'); c.setHeader('Referrer-Policy', 'no-referrer'); c.setHeader('X-Content-Type-Options', 'nosniff');
  if (q.method === 'GET') {
    if (u.searchParams.get('k') !== ANAHTAR || !ayar.kenar) return red();
    if (u.pathname === '/panel') { c.setHeader('Content-Type', 'text/html; charset=utf-8'); return c.end(fs.readFileSync(path.join(__dirname, 'app.html'))); }
    if (u.pathname !== '/akis') return red();
    c.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    const p = { w, yaz: d => c.write('data: ' + JSON.stringify(d) + '\n\n') }, canli = setInterval(() => c.write(':\n\n'), 25000);
    paneller.push(p); p.yaz({ durum: durum(w) }); if (paneller.length === 1) panelGeldi();
    return c.on('close', () => { clearInterval(canli); paneller = paneller.filter(x => x !== p); });
  }
  if (q.method !== 'POST' || u.pathname !== '/api' || q.headers['x-anahtar'] !== ANAHTAR || q.headers.origin !== 'http://127.0.0.1:' + PORT) return red();
  const l = []; let n = 0;
  q.on('data', d => { n += d.length; if (n > 1e6) q.destroy(); else l.push(d); });
  q.on('end', async () => {
    c.setHeader('Content-Type', 'application/json; charset=utf-8');
    try {
      const v = JSON.parse(Buffer.concat(l)); if (!Object.hasOwn(komut, v.ad) || !Array.isArray(v.a)) return red();
      istekPencere = Number.isInteger(v.w) ? v.w : null; let s; try { s = komut[v.ad](...v.a); } finally { istekPencere = null; }
      c.end(JSON.stringify({ s: await s }));
    } catch (e) { c.end(JSON.stringify({ s: 'İşlem yapılamadı: ' + e.message })); }
  });
}
function panelGeldi() { if (!ayar.kenarGoruldu) { ayar.kenarGoruldu = true; kaydet(); } if (ayar.kenar && win && win.isVisible()) { win.hide(); if (process.platform === 'win32') tepsi?.displayBalloon({ title: 'Panel artık Firefox’ta', content: 'Program arka planda, saatin yanında çalışıyor.' }); } }
function sunucuAc() {
  sunucu = http.createServer((q, c) => {
    // Host denetimi ad oyununu engeller; panel adresleri yalnızca eklentinin bildiği anahtarla açılır
    const u = new URL(q.url, 'http://x'), red = () => { c.writeHead(403); c.end(); };
    if (q.headers.host !== '127.0.0.1:' + PORT) return red();
    if (['/panel', '/akis', '/api'].includes(u.pathname)) return panelIstek(q, c, u, red);
    // Web siteleri bu başlığı izinsiz gönderemez
    if (q.headers['x-egetek'] !== '1' || /^https?:/i.test(q.headers.origin || '')) return red();
    if (ekSurum !== (q.headers['x-egetek-surum'] || '1.0.0')) { ekSurum = String(q.headers['x-egetek-surum'] || '1.0.0').slice(0, 12); yay(); }
    c.setHeader('Cache-Control', 'no-store'); const once = bagli();
    if (q.method === 'GET' && q.url === '/komut') {
      sonGorulen = Date.now(); c.setHeader('Content-Type', 'application/json; charset=utf-8');
      if (kuyruk.length || !once) { c.end(paket()); if (!once) yay(); return; }
      bekleyenler.push(c); c.zt = setTimeout(() => { bekleyenler = bekleyenler.filter(x => x !== c); sonGorulen = Date.now(); c.end(paket()); }, 20000);
      c.on('close', () => { clearTimeout(c.zt); bekleyenler = bekleyenler.filter(x => x !== c); });
    } else if (q.method === 'POST' && q.url === '/durum') {
      const p = []; let n = 0;
      q.on('data', d => { n += d.length; if (n > 2e6) q.destroy(); else p.push(d); });
      q.on('end', () => {
        c.end();
        try {
          const d = JSON.parse(Buffer.concat(p)); if (!Array.isArray(d.sekmeler)) return;
          ffSekme = d.sekmeler.map(s => ({ kap: String(s.kap), baslik: String(s.baslik || ''), url: webMi(s.url) ? s.url : '', etkin: !!s.etkin, pencere: +s.pencere || null, zaman: +s.zaman || 0 }));
          for (const k of new Set([...bosTa.keys(), ...ffSekme.map(s => s.kap)])) { const t = sonSekme(k); if (!t || t.url) bosTa.delete(k); else if (!bosTa.has(k)) bosTa.set(k, Date.now()); }
          acildiIsaretle(h => !h.chrome && ffSekme.some(s => s.kap === h.kap)); if (d.hata) olay('mesaj', 'Firefox: ' + String(d.hata).slice(0, 120)); yay();
        } catch {}
      });
    } else { c.writeHead(404); c.end(); }
  });
  sunucu.on('error', e => olay('mesaj', e.code === 'EADDRINUSE' ? 'Firefox bağlantısı açılamadı: ' + PORT + ' numaralı kapı başka programda.' : 'Firefox bağlantısı: ' + e.message));
  sunucu.keepAliveTimeout = 30000; sunucu.listen(PORT, '127.0.0.1');
}
let ffYol;
function firefoxBul() {
  if (ffYol !== undefined) return ffYol;
  if (process.env.HESAPLAR_FF) return ffYol = process.env.HESAPLAR_FF;
  const e = process.env, l = [e.ProgramFiles, e['ProgramFiles(x86)'], e.LOCALAPPDATA].filter(Boolean).map(x => path.join(x, 'Mozilla Firefox', 'firefox.exe'));
  if (e.LOCALAPPDATA) l.push(path.join(e.LOCALAPPDATA, 'Microsoft', 'WindowsApps', 'firefox.exe'));
  return ffYol = l.find(f => { try { fs.lstatSync(f); return true; } catch { return false; } }) || null;
}
const ffCalisiyor = () => new Promise(r => process.platform !== 'win32' ? r(!!process.env.HESAPLAR_FFACIK)
  : execFile('tasklist', ['/FI', 'IMAGENAME eq firefox.exe', '/NH', '/FO', 'CSV'], { windowsHide: true }, (e, s) => r(/firefox\.exe/i.test(s || ''))));
function baslat(yol, a) { const p = spawn(yol, a, { detached: true, stdio: 'ignore' }); p.on('error', e => olay('mesaj', 'Tarayıcı açılamadı: ' + e.message)); p.unref(); }
const FF_RENK = { '#f27a1a': 'orange', '#2f7de1': 'blue', '#12a150': 'green', '#8b4fd9': 'purple', '#d6336c': 'pink', '#0c8599': 'turquoise', '#a8710a': 'yellow', '#495057': 'toolbar', '#c92a2a': 'red' };
const ffHesap = h => ({ ad: h.kap, renk: FF_RENK[h.renk] || 'blue' });
let ffBaslatildi = 0;
async function ffGonder(k) {
  const yol = firefoxBul(); if (!yol) return olay('mesaj', 'Bilgisayarda Firefox bulunamadı.');
  if (!bagli() && ayar.magaza) {      // mağazadaki hazır eklentiyle açma (yalnızca yeni sekme açabilir)
    const l = k.liste || (k.url ? [k] : []); if (!l.length) return olay('mesaj', 'Bu işlem için Firefox eklentisi gerekiyor.');
    l.forEach((x, i) => setTimeout(() => baslat(yol, ['ext+container:' + new URLSearchParams({ name: x.hesap.ad, color: x.hesap.renk, icon: 'cart', url: x.url })]), i * 500)); return;
  }
  const pencere = istekPencere; kuyruk.push({ ...k, pencere, zaman: Date.now() });
  if (bagli()) { bosalt(); if (!pencere && ['ac', 'liste', 'yanyana', 'topla'].includes(k.tur)) setTimeout(() => pencereKomutu('firefox', 0, 0, 2500), 350); return; }
  if (await ffCalisiyor()) { await new Promise(r => setTimeout(r, 2500)); if (!bagli() && kuyruk.length) { kuyruk = []; olay('eklenti'); } return; }
  if (Date.now() - ffBaslatildi > 15000) { ffBaslatildi = Date.now(); baslat(yol, []); }
  olay('mesaj', 'Firefox açılıyor…');
  setTimeout(() => { if (!bagli() && kuyruk.length) { kuyruk = []; olay('eklenti'); } }, 20000);
}

// ---- Yedek: gerçek Chrome (her hesabın kendi profili) ve pencere yardımcısı ----
const PENCERE_PS = String.raw`# Coklu Tarayici: Chrome pencerelerini programin bolmelerine dizer
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class EgPencere {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint c);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int g, uint f);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr a, IntPtr b);
  static IntPtr Bul(uint aranan) {
    IntPtr sonuc = IntPtr.Zero;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      uint p; GetWindowThreadProcessId(h, out p);
      if (p != aranan || !IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero) return true;
      StringBuilder s = new StringBuilder(64); GetClassName(h, s, 64);
      if (s.ToString() != "Chrome_WidgetWin_1") return true;
      sonuc = h; return false;
    }, IntPtr.Zero);
    return sonuc;
  }
  static void Yukselt(IntPtr h) {
    SetWindowPos(h, new IntPtr(-1), 0, 0, 0, 0, 0x13);
    SetWindowPos(h, new IntPtr(-2), 0, 0, 0, 0, 0x13);
  }
  // Basligi "EGETEK | " ile baslayan Firefox pencerelerini one getirir
  public static bool Firefox() {
    List<IntPtr> l = new List<IntPtr>();
    EnumWindows(delegate(IntPtr h, IntPtr p) {
      if (!IsWindowVisible(h)) return true;
      StringBuilder s = new StringBuilder(64); GetClassName(h, s, 64);
      if (s.ToString() != "MozillaWindowClass") return true;
      StringBuilder t = new StringBuilder(64); GetWindowText(h, t, 64);
      string b = t.ToString(); if (b.StartsWith("EGETEK | ", StringComparison.Ordinal) || b.StartsWith("Coklu | ", StringComparison.Ordinal)) l.Add(h);
      return true;
    }, IntPtr.Zero);
    for (int i = l.Count - 1; i >= 0; i--) { if (IsIconic(l[i])) ShowWindow(l[i], 9); Yukselt(l[i]); }
    if (l.Count > 0) SetForegroundWindow(l[0]);
    return l.Count > 0;
  }
  // 6: pencereyi kapat (X ile ayni)
  // 1: yerlestir ve one getir, 2: yalnizca yerlestir, 3: kucult, 4: yukselt, 5: programin arkasina al
  public static bool Yap(int surec, int x, int y, int w, int g, int mod, long biz) {
    try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch (Exception) { }
    IntPtr h = Bul((uint)surec);
    if (h == IntPtr.Zero) return false;
    if (mod == 6) { PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero); return true; }
    if (mod == 1) {
      if (IsIconic(h) || IsZoomed(h)) ShowWindow(h, 9);
      if (IsZoomed(h)) ShowWindow(h, 9);
      SetWindowPos(h, IntPtr.Zero, x, y, w, g, 0x14);
      Yukselt(h); SetForegroundWindow(h);
    } else if (mod == 3) { ShowWindow(h, 7); }
    else if (IsIconic(h) || IsZoomed(h)) { return true; }
    else if (mod == 2) { SetWindowPos(h, IntPtr.Zero, x, y, w, g, 0x14); }
    else if (mod == 4) { Yukselt(h); }
    else if (mod == 5) { SetWindowPos(h, new IntPtr(biz), 0, 0, 0, 0, 0x13); }
    return true;
  }
}
'@
$surecler = @{}
function SurecBul([string]$id) {
  if ($surecler[$id]) {
    $p = Get-Process -Id $surecler[$id] -ErrorAction SilentlyContinue
    if ($p -and ('chrome', 'msedge') -contains $p.ProcessName) { return $surecler[$id] }
    $surecler.Remove($id)
  }
  $q = Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='msedge.exe'" |
    Where-Object { $_.CommandLine -and $_.CommandLine.Contains($id) -and -not $_.CommandLine.Contains('--type=') } | Select-Object -First 1
  if ($q) { $surecler[$id] = [int]$q.ProcessId; return $surecler[$id] }
  return 0
}
[Console]::Out.WriteLine('hazir')
while ($null -ne ($satir = [Console]::In.ReadLine())) {
  try {
    $a = $satir.Trim().Split(' ')
    if ($a.Length -lt 8) { continue }
    $son = (Get-Date).AddMilliseconds([int]$a[7]); $tamam = $false
    do {
      if ($a[0] -eq 'firefox') { $tamam = [EgPencere]::Firefox(); $s = 0 } else { $s = SurecBul $a[0] }
      if ($s) { $tamam = [EgPencere]::Yap($s, [int]$a[1], [int]$a[2], [int]$a[3], [int]$a[4], [int]$a[5], [long]$a[6]) }
      if (-not $tamam -and (Get-Date) -lt $son) { Start-Sleep -Milliseconds 250 } else { break }
    } while ($true)
    [Console]::Out.WriteLine($a[0] + ' ' + $tamam)
  } catch { [Console]::Out.WriteLine('hata ' + $_.Exception.Message) }
}
`;
const chromeKlasor = id => { if (!/^[0-9a-f]{12}$/.test(id)) throw new Error('hesap'); return path.join(app.getPath('userData'), 'chrome', id); };
const chromeAcik = id => fs.existsSync(path.join(chromeKlasor(id), 'lockfile'));
let chromeYol, yardimci = null, yardimciHata = 0;
function chromeBul() {
  if (chromeYol !== undefined) return chromeYol;
  if (process.env.HESAPLAR_CHROME) return chromeYol = process.env.HESAPLAR_CHROME;
  const k = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean);
  return chromeYol = [...k.map(x => path.join(x, 'Google', 'Chrome', 'Application', 'chrome.exe')), ...k.map(x => path.join(x, 'Microsoft', 'Edge', 'Application', 'msedge.exe'))].find(f => fs.existsSync(f)) || null;
}
function pencereKomutu(id, r, mod, bekle = 0) {
  if (process.platform !== 'win32' && !process.env.HESAPLAR_PS) return;
  if (!yardimci) {
    if (yardimciHata >= 3) return;
    try {
      const f = path.join(app.getPath('userData'), 'pencere.ps1'); fs.writeFileSync(f, PENCERE_PS);
      const p = yardimci = spawn(process.env.HESAPLAR_PS || 'powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', f], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
      const bitti = () => { if (yardimci === p) { yardimci = null; yardimciHata++; } };
      p.on('error', bitti); p.on('exit', bitti); p.stdin.on('error', () => {}); p.stderr.resume();
      p.stdout.on('data', d => { if (/True/.test(d)) yardimciHata = 0; if (process.env.HESAPLAR_PS) console.log('PS', String(d).trim()); });
    } catch { yardimciHata++; return; }
  }
  r = r || { x: 0, y: 0, width: 0, height: 0 };
  yardimci.stdin.write([id, r.x, r.y, r.width, r.height, mod, 0, bekle].join(' ') + '\n');
}
function chromeAc(id, url) {
  const h = hesap(id), yol = chromeBul(); if (!yol) return olay('mesaj', 'Bilgisayarda Chrome bulunamadı.');
  const y = yanAlan(true), acikti = chromeAcik(id);
  if (!acikti || url) {
    const k = chromeKlasor(id); fs.mkdirSync(k, { recursive: true });
    baslat(yol, ['--user-data-dir=' + k, '--no-first-run', '--no-default-browser-check', '--window-position=' + y.left + ',' + y.top, '--window-size=' + y.width + ',' + y.height, new URL(webMi(url) ? url : h.url).href]);
  }
  const d = { x: y.left, y: y.top, width: y.width, height: y.height }, p = screen.dipToScreenRect ? screen.dipToScreenRect(win, d) : d;
  pencereKomutu(id, { x: Math.round(p.x), y: Math.round(p.y), width: Math.round(p.width), height: Math.round(p.height) }, 1, 8000);
}
const chromeKapat = () => { const l = ayar.hesaplar.filter(h => chromeAcik(h.id)); l.forEach(h => pencereKomutu(h.id, null, 6)); return l.length; };

// ---- Ekran düzeni: panel solda, tarayıcı kalan alanda ----
function yanAlan(hep) {
  const ayri = win.isVisible(); if ((!ayar.yaninda || !ayri) && !hep) return null;
  const b = win.getBounds(), a = screen.getDisplayMatching(b).workArea;
  const sol = ayar.yaninda && ayri ? Math.max(a.x, Math.min(b.x + b.width, a.x + a.width - 500)) : a.x;
  return { left: Math.round(sol), top: a.y, width: Math.round(a.x + a.width - sol), height: a.height };
}
function panelYerlestir() {
  const a = screen.getDisplayMatching(win.getBounds()).workArea;
  win.setBounds({ x: a.x, y: a.y, width: Math.max(300, Math.min(620, ayar.panelGenis)), height: a.height });
}
function yanaDiz() {
  clearTimeout(dockZaman);
  dockZaman = setTimeout(() => {
    if (!win || win.isDestroyed() || win.isMinimized() || !win.isVisible()) return;
    if (ayar.panelGenis !== win.getBounds().width) { ayar.panelGenis = win.getBounds().width; kaydet(); }
    const y = yanAlan(), s = JSON.stringify(y); if (y && s !== sonDock && bagli()) { sonDock = s; kuyruk.push({ tur: 'yer', yer: y, zaman: Date.now() }); bosalt(); }
  }, 350);
}
function bol(n) {        // yan yana en çok 4 pencere
  const y = yanAlan(true), s = n > 2 ? 2 : n, r = n > 2 ? 2 : 1, w = Math.floor(y.width / s), h = Math.floor(y.height / r);
  return Array.from({ length: n }, (_, i) => ({ left: y.left + (i % s) * w, top: y.top + Math.floor(i / s) * h, width: w, height: h }));
}

function acildiIsaretle(f) { let d = false; for (const h of ayar.hesaplar) if (!h.acildi && f(h)) { h.acildi = true; d = true; } if (d) { kaydet(); yay(); } }
const bosKap = (ad, kok) => { let k = ad, n = 2; while (ayar.hesaplar.some(h => (h.kap || '').toLowerCase() === k.toLowerCase())) { k = ad.slice(0, 27) + ' ' + kok.slice(0, 11) + (n > 2 ? n - 1 : ''); n++; } return k; };
let klasorPenceresi = null, sonIslem = null;         // geri alınabilecek son toplu ekleme ya da silme
// v2.5: hesabın son sekmesi boş ("Yeni Sekme") kalmışsa öne getirmek yetmez, site yeni sekmede açılır.
// Yeni açılan sekme de yüklenirken kısa süre boş görünür; o yüzden birkaç saniye beklenir.
const bosTa = new Map(), sonSekme = k => ffSekme.filter(s => s.kap === k).sort((a, b) => b.zaman - a.zaman)[0];
const bosKaldi = h => !h.chrome && bagli() && bosTa.has(h.kap) && Date.now() - bosTa.get(h.kap) > 4000;
function bosKapat(h) {          // hepsi boşsa ve pencerede dolu başka hesap sekmesi varsa boş sekmeyi kapatır; yoksa pencere kapanabilir
  const b = ffSekme.filter(s => s.kap === h.kap);
  if (b.every(s => !s.url) && b.every(s => ffSekme.some(x => x.kap !== h.kap && x.url && x.pencere === s.pencere))) ffGonder({ tur: 'kapat', ad: h.kap });
  bosTa.delete(h.kap);
}
// l: [{ id, url, yeni, arama }]
function ac(l) {
  l = l.filter(x => hesap(x.id)); if (!l.length) return;
  acildiIsaretle(h => l.some(x => x.id === h.id));
  for (const x of l) if (!x.yeni && !x.arama && bosKaldi(hesap(x.id))) { x.yeni = true; bosKapat(hesap(x.id)); }
  const f = l.filter(x => !hesap(x.id).chrome).map(x => ({ hesap: ffHesap(hesap(x.id)), url: x.url || hesap(x.id).url, yeni: !!x.yeni, arama: !!x.arama }));
  if (f.length === 1) ffGonder({ tur: 'ac', ...f[0], yer: yanAlan() }); else if (f.length) ffGonder({ tur: 'liste', liste: f, yer: yanAlan() });
  l.filter(x => hesap(x.id).chrome).forEach((x, i) => setTimeout(() => chromeAc(x.id, x.url), i * 400));
}
const etkinSekme = (w = istekPencere) => ffSekme.filter(s => s.etkin && s.url && (!w || s.pencere === w)).sort((a, b) => b.zaman - a.zaman)[0];

function yay() {
  if (zaman) return;
  zaman = setTimeout(() => { zaman = null; if (win && !win.isDestroyed()) win.webContents.send('durum', durum()); for (const p of paneller) p.yaz({ durum: durum(p.w) }); }, 40);
}
function durum(w = istekPencere) {
  const e = etkinSekme(w), eh = e && ayar.hesaplar.find(h => h.kap === e.kap && !h.chrome);
  return { ...ayar, kodlar, surum: SURUM, yeniSurum, eklenti: bagli() ? ekSurum : null, eklentiEski: bagli() && guncelle.buyuk(GEREKLI_EKLENTI, ekSurum || '1.0.0'), bagli: bagli(), firefox: !!firefoxBul(), chromeVar: !!chromeBul(),
    acik: Object.fromEntries(ayar.hesaplar.map(h => [h.id, h.chrome ? +chromeAcik(h.id) : bagli() ? ffSekme.filter(s => s.kap === h.kap).length : 0])),
    etkin: bagli() && eh ? { id: eh.id, url: e.url, baslik: e.baslik } : null,
    fiyat: Object.keys(FIYAT).map(ad => ({ ad, secili: fiyatSec().includes(ad) })), fiyatAcik: bagli() ? ffSekme.filter(s => Object.values(FIYAT).some(f => f.kap === s.kap)).length : 0,
    yedekKlasor: yedekYeri(), yanVar: bagli() && new Set(ffSekme.map(s => s.pencere)).size > 1,
    siteler: Object.fromEntries(Object.entries(SITELER).map(([k, v]) => [k, v[0]])) };
}

// v3.0: Thunderbird'ün bilgisayardaki posta dosyalarından doğrulama kodu. Dosyalar yalnızca okunur;
// kodlar bellekte durur, diske yazılmaz, bir yere gönderilmez. Yalnızca paneldeki sitelerden gelen postalara bakılır.
const KOD_SURE = 10 * 60000, KOD_AD = { 'Xiaomi (mi.com)': ['xiaomi'], 'Trendyol': ['trendyol'], 'Migros': ['migros'], 'Hepsiburada': ['hepsiburada'], 'Samsung': ['samsung'] };
let kodlar = [], kodIz = new Map(), kodKutu = null, kodKutuZaman = 0, kodGizli = new Set(), kodZaman = null;
const sadelestir = s => String(s).replace(/[İIı]/g, 'i').toLowerCase().replace(/[ğüşöçâîû]/g, c => ({ ğ: 'g', ü: 'u', ş: 's', ö: 'o', ç: 'c', â: 'a', î: 'i', û: 'u' })[c]);
const altlar = d => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };
function tbKutular() {           // [{ yol, maildir }]
  const kok = process.env.HESAPLAR_TB ? [process.env.HESAPLAR_TB] : [path.join(app.getPath('appData'), 'Thunderbird')], yerel = process.env.LOCALAPPDATA;
  if (yerel && !process.env.HESAPLAR_TB) for (const o of altlar(path.join(yerel, 'Packages'))) if (/thunderbird/i.test(o.name)) kok.push(path.join(yerel, 'Packages', o.name, 'LocalCache', 'Roaming', 'Thunderbird'));
  const profil = new Set(), kutu = new Map();
  for (const k of kok) {
    try { for (const b of fs.readFileSync(path.join(k, 'profiles.ini'), 'utf8').split(/\r?\n(?=\[)/)) { const p = /^Path=(.+)$/m.exec(b)?.[1].trim(); if (p) profil.add(path.resolve(/^IsRelative=0/m.test(b) ? p : path.join(k, p))); } } catch {}
    for (const o of altlar(path.join(k, 'Profiles'))) if (o.isDirectory()) profil.add(path.resolve(k, 'Profiles', o.name));
  }
  const cop = /^(trash|çöp|cop|deleted|silinmiş|templates|şablon|drafts|taslak|sent|gönderil|gonderil|outbox|giden|archives?$|arşiv)/i;
  const gez = (d, n) => { if (n > 8) return; const l = altlar(d), ad = new Set(l.map(o => o.name));
    for (const o of l) { if (cop.test(o.name)) continue; const y = path.join(d, o.name);
      if (o.isDirectory()) { if (o.name === 'cur' || o.name === 'new') kutu.set(y, { yol: y, maildir: true }); else gez(y, n + 1); }
      else if (o.isFile() && !/\.(msf|dat|json|html|sqlite|txt|log)$/i.test(o.name) && (ad.has(o.name + '.msf') || (!path.extname(o.name) && !/^(msgFilterRules|popstate|filterlog|rules)$/i.test(o.name)))) kutu.set(y, { yol: y }); } };
  for (const p of profil) {
    for (const a of ['Mail', 'ImapMail']) gez(path.join(p, a), 0);
    try { for (const m of fs.readFileSync(path.join(p, 'prefs.js'), 'utf8').matchAll(/user_pref\("mail\.server\.server\d+\.directory", ("(?:[^"\\]|\\.)*")\)/g)) { const d = JSON.parse(m[1]); if (path.isAbsolute(d)) gez(d, 0); } } catch {}
  }
  return [...kutu.values()];
}
function dosyaSonu(f, sinir) {
  const fd = fs.openSync(f, 'r');
  try { const b = fs.fstatSync(fd).size, n = Math.min(b, sinir), t = Buffer.alloc(n); return t.toString('latin1', 0, fs.readSync(fd, t, 0, n, b - n)); } finally { fs.closeSync(fd); }
}
const cozMetin = (b, k) => { try { return new TextDecoder(k || 'utf-8').decode(b); } catch { return b.toString('utf8'); } };
const qp = s => Buffer.from(s.replace(/=\r?\n/g, '').replace(/=([0-9a-f]{2})/gi, (_, x) => String.fromCharCode(parseInt(x, 16))), 'latin1');
const baslikCoz = s => { const t = String(s).replace(/(\?=)\s+(=\?)/g, '$1$2').replace(/=\?([^?*]+)(?:\*[^?]*)?\?([bq])\?([^?]*)\?=/gi, (_, k, t, v) => cozMetin(/b/i.test(t) ? Buffer.from(v, 'base64') : qp(v.replace(/_/g, ' ')), k)); return /[\x80-\xff]/.test(t) && !/[^\x00-\xff]/.test(t) ? cozMetin(Buffer.from(t, 'latin1')) : t; };
function postaBol(ham) {
  const m = /\r?\n\r?\n/.exec(ham), ust = (m ? ham.slice(0, m.index) : ham).slice(0, 80000).replace(/\r?\n[ \t]+/g, ' ');
  return { al: ad => new RegExp('^' + ad + ':[ \\t]*(.*)$', 'im').exec(ust)?.[1].trim() || '', govde: m ? ham.slice(m.index + m[0].length) : '' };
}
function duzYazi(ham, d = 0) {   // MIME gövdesi -> düz yazı
  const { al, govde } = postaBol(ham), tur = al('Content-Type') || 'text/plain', sinir = /boundary="?([^";]+)"?/i.exec(tur)?.[1];
  if (/^multipart\//i.test(tur) && sinir && d < 6) return govde.split('--' + sinir).slice(1).filter(p => !p.startsWith('--')).map(p => duzYazi(p.replace(/^[ \t]*\r?\n/, ''), d + 1)).join('\n');
  if (!/^text\/(plain|html)/i.test(tur)) return '';
  const c = al('Content-Transfer-Encoding'), b = /base64/i.test(c) ? Buffer.from(govde.replace(/[^a-z0-9+/=]/gi, ''), 'base64') : /quoted/i.test(c) ? qp(govde) : Buffer.from(govde, 'latin1');
  let t = cozMetin(b, /charset="?([^";\s]+)/i.exec(tur)?.[1]).slice(0, 400000);
  if (/^text\/html/i.test(tur)) t = t.replace(/<(style|script|title|head)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<\/?(b|i|u|strong|em|span|font|a)\b[^>]*>/gi, '').replace(/<[^>]+>/g, ' ');
  return t.replace(/&nbsp;|&#160;|&zwnj;|&#8204;/gi, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(+n, 0x10ffff))).replace(/&amp;/gi, '&').replace(/[\u200b-\u200d\u2060\ufeff\u00ad]/g, '').replace(/\s+/g, ' ');
}
function kodBul(yazi) {
  const t = sadelestir(yazi), yer = [];
  for (const m of t.matchAll(/\b(dogrulama|onay|guvenlik|giris|tek kullanimlik|aktivasyon|verification|security|one[- ]time|login|sign[- ]?in|confirmation)\s+(kod|code|sifre|pass|pin)\w*|\botp\b|(?<!(?:indirim|kupon|hediye|promosyon|kampanya|urun|posta|takip|teslimat|kargo|siparis|davet)\s)\b(kodunuz|kodun)\b|\bpasscode\b|\byour code\b/g)) yer.push([m.index, m.index + m[0].length]);
  if (!yer.length) return null;
  let en = null;
  for (const m of t.matchAll(/(?<![\w.,:\/+#@=-])(?<!\d )(\d{4,8}|\d{3}[ -]\d{3}|\d(?: \d){3,7})(?![\w@]|[.,:\/-]\d| \d)/g)) {
    const k = m[1].replace(/\D/g, ''), son = t.slice(m.index + m[0].length, m.index + m[0].length + 12);
    if (/^\s*(tl\b|₺|%|dakika|dk\b|saat|saniye|gun\b|minute|puan|adet)/.test(son) || /^(19|20)\d\d$/.test(k)) continue;
    const u = Math.min(...yer.map(([a, b]) => m.index >= b ? m.index - b : m.index < a ? (a - m.index - m[0].length) * 1.5 + 10 : 0)); if (u > 400) continue;
    const p = u - (k.length === 6 ? 40 : 0); if (!en || p < en.p) en = { p, k };
  }
  return en && en.k;
}
const adresler = s => [...String(s).matchAll(/[\w.+%-]+@[\w-]+(?:\.[\w-]+)+/g)].map(m => m[0].toLowerCase());
function kodSitesi(kimden) {
  const a = adresler(kimden).at(-1); if (!a) return null; const et = a.split('@')[1].split('.'), ad = sadelestir(kimden.replace(/<[^>]*>/g, ' '));
  const l = [...new Set(ayar.hesaplar.map(h => h.site))].sort((x, y) => / Satıcı$/.test(x) - / Satıcı$/.test(y));
  return l.find(s => { const dz = alan(SITELER[s]?.[0] || '').split('.'), kk = KOD_AD[s] || [dz.find(x => x !== 'www' && x.length > 2) || dz[0]];
    return kk.some(k => k && (et.some(e => e === k || (k.length > 4 && e.includes(k))) || (k.length > 4 && ad.includes(k)))); }) || null;
}
function postaBak(ham, enEski) {
  const { al } = postaBol(ham.slice(0, 100000)); if (parseInt(al('X-Mozilla-Status') || '0', 16) & 8) return null;
  const alindi = Date.parse(al('Received').split(';').at(-1)), zt = alindi || Date.parse(al('Date')); if (!(zt >= enEski) || zt > Date.now() + 5 * 60000) return null;
  const site = kodSitesi(baslikCoz(al('From'))); if (!site) return null;
  const konu = baslikCoz(al('Subject')).replace(/\s+/g, ' ').slice(0, 90), kod = kodBul(konu + ' . ' + duzYazi(ham)); if (!kod) return null;
  const kime = [...adresler(al('To')), ...adresler(al('X-Original-To')), ...adresler(al('Delivered-To'))], h = ayar.hesaplar.find(x => x.site === site && kime.includes(x.ad.trim().toLowerCase()));
  return { id: crypto.createHash('sha1').update(site + '|' + (kime[0] || '') + '|' + kod + '|' + zt).digest('hex').slice(0, 12), site, kod, konu, kime: h ? h.ad : kime[0] || '', zaman: zt };
}
function kutuBak(k, enEski, sinir) {
  const l = [], al = ham => { const r = postaBak(ham, enEski); if (r) l.push(r); };
  if (k.maildir) { for (const o of altlar(k.yol)) { const f = path.join(k.yol, o.name); try { if (o.isFile() && fs.statSync(f).mtimeMs >= enEski) al(dosyaSonu(f, sinir)); } catch {} } return l; }
  for (const p of ('\n' + dosyaSonu(k.yol, sinir)).split(/\nFrom [^\n]{0,200}\n(?=[\w-]+:)/).slice(1)) al(p);
  return l;
}
function kodTara() {
  if (!ayar.kodOku) return; const simdi = Date.now();
  if (!kodKutu || simdi - kodKutuZaman > 60000) { kodKutu = tbKutular(); kodKutuZaman = simdi; }
  let yeni = kodlar;
  for (const k of kodKutu) try {
    const s = fs.statSync(k.yol), iz = s.size + '|' + s.mtimeMs, eski = kodIz.get(k.yol); if (iz === eski) continue; kodIz.set(k.yol, iz);
    if (!eski && s.mtimeMs < simdi - KOD_SURE) continue;
    yeni = [...yeni, ...kutuBak(k, simdi - KOD_SURE, 4 << 20)];
  } catch {}
  const g = new Map();           // aynı site ve adres için yalnızca en son kod
  for (const x of yeni.sort((a, b) => a.zaman - b.zaman)) if (x.zaman > simdi - KOD_SURE) g.set(x.site + '|' + x.kime, x);
  const son = [...g.values()].filter(x => !kodGizli.has(x.id)).reverse().slice(0, 5);
  if (son.map(x => x.id).join() !== kodlar.map(x => x.id).join()) { kodlar = son; yay(); }
}
function kodBaslat() {
  clearInterval(kodZaman); kodZaman = null; kodlar = []; kodIz = new Map(); kodKutu = null; kodGizli = new Set();
  if (ayar.kodOku) { const t = () => { try { kodTara(); } catch {} }; kodZaman = setInterval(t, 2500); setTimeout(t, 50); }
}

const gunMu = t => /^\d{4}-\d{2}-\d{2}$/.test(t || '');
const yedekYeri = () => ayar.yedekKlasor || app.getPath('documents');
const yedekMetni = () => JSON.stringify({ tur: 'egetek-coklu-tarayici', platformlar: ayar.platformlar, hesaplar: ayar.hesaplar, favoriler: ayar.favoriler, takimlar: ayar.takimlar }, null, 1);
const notTemizle = l => (Array.isArray(l) ? l : []).map(n => ({ id: yeniId(), metin: String(n.metin || '').slice(0, 300), tarih: gunMu(n.tarih) ? n.tarih : null })).filter(n => n.metin);
function yedektenEkle(metin) {
  const y = JSON.parse(metin); if (y.tur !== 'egetek-coklu-tarayici' || !Array.isArray(y.hesaplar)) return 'Bu dosya program yedeği değil.';
  let n = 0;
  for (const p of Array.isArray(y.platformlar) ? y.platformlar : []) if (platformGecerli(p) && !Object.keys(SITELER).some(s => kucuk(s) === kucuk(p.ad.trim()))) {
    ayar.platformlar.push({ ad: p.ad.trim(), url: p.url, ara: p.ara || null, renk: /^#[0-9a-f]{6}$/i.test(p.renk) ? p.renk : ornekRenk[0] }); platformlariYukle();
  }
  for (const h of y.hesaplar) if (/^[0-9a-f]{12}$/.test(h.id) && !hesap(h.id) && webMi(h.url)) {
    ayar.hesaplar.push({ id: h.id, ad: String(h.ad).slice(0, 40), site: String(h.site), url: h.url, renk: /^#[0-9a-f]{6}$/i.test(h.renk) ? h.renk : '#2f7de1', chrome: !!h.chrome && !!h.kap, acildi: h.acildi,
      kap: h.kap && !ayar.hesaplar.some(x => x.kap === h.kap) ? String(h.kap).slice(0, 40) : undefined, notlar: notTemizle(h.notlar), uye: h.uye ? { tarih: gunMu(h.uye.tarih) ? h.uye.tarih : null } : null }); n++;
  }
  kapsayiciVer(); sahipsizleriTasi();
  for (const f of y.favoriler || []) if (webMi(f.url) && !ayar.favoriler.some(x => x.url === f.url)) ayar.favoriler.push({ id: yeniId(), ad: String(f.ad), url: f.url, site: String(f.site) });
  for (const t of y.takimlar || []) if (Array.isArray(t.hesaplar) && !ayar.takimlar.some(x => x.ad === t.ad)) ayar.takimlar.push({ id: yeniId(), ad: String(t.ad).slice(0, 30), hesaplar: t.hesaplar.filter(hesap) });
  kaydet(); yay(); return n + ' hesap eklendi';
}

let onaylandi = false;
function pencereGoster() { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); if (ayar.yaninda) panelYerlestir(); win.focus(); }
function paneliAc() {        // simgeye tıklanınca: panel Firefox'taysa onu öne getir
  if (kenarda()) { kuyruk.push({ tur: 'one', pencere: paneller[0].w, zaman: Date.now() }); bosalt(); setTimeout(() => pencereKomutu('firefox', null, 0, 2500), 350); return; }
  pencereGoster();
}
function otoBaslat() { if (app.isPackaged && process.platform === 'win32') app.setLoginItemSettings({ openAtLogin: !!ayar.oto, args: ['--arka'] }); }
const komut = {
  durum: () => {
    if (!onaylandi) { onaylandi = true; const n = guncelle.onayla(SURUM); if (n !== null) setTimeout(() => olay('mesaj', 'v' + SURUM + ' kuruldu. ' + n), 1500); }
    return durum();
  },
  sec: (id, yeni) => ac([{ id, yeni }]),
  // Link ya da kod için site ve hesap seçimi. Yalnızca sayfayı açar, sepete işlem yapmaz
  linkHazirla: s => {
    s = String(s || '').trim() || etkinSekme()?.url || ''; if (!s) return { hata: 'Önce kutuya link veya ürün kodu yaz.' };
    const haric = ayar.linkHaric || {}, a0 = durum().acik, yeni = h => !h.acildi && !a0[h.id];
    const grup = (site, l) => { const hepsiYeni = l.every(yeni); return { site, hesaplar: l.map(h => ({ id: h.id, ad: h.ad, renk: h.renk, yeni: !hepsiYeni && yeni(h), secili: (hepsiYeni || !yeni(h)) && !(haric[site] || []).includes(h.id) })) }; };
    if (linkMi(s)) {
      const u = adres(s), l = u ? siteHesaplari(u) : []; if (!l.length) return { hata: 'Bu link listendeki sitelerden birine ait değil.' };
      return { link: true, metin: u, ad: aramaMetni(u) || u, siteler: [grup(l[0].site, l)] };
    }
    const e = etkinSekme(), a = e && ayar.hesaplar.find(h => h.kap === e.kap), g = [...new Set(ayar.hesaplar.map(h => h.site))].filter(x => SITELER[x]?.[1] && !ayar.gizli.includes(x)).map(x => grup(x, ayar.hesaplar.filter(h => h.site === x)));
    return g.length ? { link: false, metin: s, ad: s, siteler: g, etkin: a?.site } : { hata: 'Önce bir hesap ekle.' };
  },
  linkAc: v => {
    const h = komut.linkHazirla(v.metin); if (h.hata) return h.hata;
    const g = h.siteler.find(x => x.site === v.site); if (!g) return 'Bir site seç.';
    const l = g.hesaplar.filter(x => (v.idler || []).includes(x.id)); if (!l.length) return 'En az bir hesap seç.';
    if (g.hesaplar.length > 1) { ayar.linkHaric = { ...ayar.linkHaric, [g.site]: g.hesaplar.filter(x => !x.yeni && !l.includes(x)).map(x => x.id) }; kaydet(); }
    ac(l.map(x => ({ id: x.id, url: h.link ? h.metin : aramaAdresi(g.site, h.metin), yeni: h.link, arama: !h.link })));
  },
  fiyatAra: s => {
    const metin = fiyatMetni(s), l = fiyatSec(); if (!metin) return { sor: true, metin: ayar.sonFiyat || '' }; if (!l.length) return { hata: 'Ayarlar’dan en az bir karşılaştırma sitesi seç.' };
    ayar.sonFiyat = metin.slice(0, 120); kaydet();
    ffGonder({ tur: 'liste', yer: yanAlan(), liste: l.map(k => ({ hesap: { ad: FIYAT[k].kap, renk: FIYAT[k].renk }, url: FIYAT[k].url(ayar.sonFiyat), yeni: false, arama: true })) }); return { metin: ayar.sonFiyat };
  },
  fiyatSiteleri: l => { if (!l.length) return 'En az bir site seç.'; ayar.fiyatHaric = Object.keys(FIYAT).filter(k => !l.includes(k)); kaydet(); yay(); },
  fiyatKapat: () => { for (const f of Object.values(FIYAT)) if (ffSekme.some(s => s.kap === f.kap)) ffGonder({ tur: 'kapat', ad: f.kap }); },
  aramaHazirla: s => {
    const siteler = [...new Set(ayar.hesaplar.map(h => h.site))].filter(x => SITELER[x]?.[1] && !ayar.gizli.includes(x));
    return { metin: aramaMetni(String(s || '').trim() || etkinSekme()?.url || ''), siteler, secili: siteler.filter(x => ayar.aramaSiteleri ? ayar.aramaSiteleri.includes(x) : x !== 'BİM') };
  },
  sitelerdeAra: (s, siteler) => {
    s = String(s || '').trim(); if (!s) return 'Aranacak ürünü yaz.';
    const d = durum().acik, l = siteler.map(x => { const a = ayar.hesaplar.filter(h => h.site === x); return a.find(h => d[h.id]) || a[0]; }).filter(Boolean);
    if (!l.length) return 'En az bir site seç.';
    ayar.aramaSiteleri = siteler; kaydet(); ac(l.map(h => ({ id: h.id, url: aramaAdresi(h.site, s), arama: true })));
  },
  yanyana: idler => {
    const l = idler.map(hesap).filter(h => h && !h.chrome).slice(0, 4); if (l.length < 2) return 'Yan yana için Firefox’ta açılan en az iki hesap gerekiyor.';
    ffGonder({ tur: 'yanyana', liste: l.map(h => { const b = bosKaldi(h); if (b) bosTa.delete(h.kap); return { hesap: ffHesap(h), url: h.url, yeni: b }; }), yerler: bol(l.length) });
  },
  topla: () => ffGonder({ tur: 'topla', yer: yanAlan() }),
  sekmeKapat: id => { const h = hesap(id); if (!h) return; if (h.chrome) pencereKomutu(id, null, 6); else ffGonder({ tur: 'kapat', ad: h.kap }); },
  siteKapat: s => { const a = durum().acik; for (const h of ayar.hesaplar) if (h.site === s && a[h.id]) komut.sekmeKapat(h.id); },
  hepsiniKapat: () => { chromeKapat(); if (bagli()) ffGonder({ tur: 'kapat' }); },
  hesapKaydet: v => {
    const ad = String(v.ad || '').trim().slice(0, 40), url = adres(v.url), eski = v.id && hesap(v.id);
    if (!ad) return 'Hesaba bir isim yaz.';
    if (!url || !String(v.url).includes('.')) return 'Site adresi geçersiz.';
    const site = String(v.site || ''); if (!SITELER[site]) return 'Bir site seç.';
    const kap = eski ? eski.kap : bosKap(ad, site);      // ad değişse de kapsayıcı (giriş) aynı kalır
    const o = { ad, url, kap, renk: /^#[0-9a-f]{6}$/i.test(v.renk) ? v.renk : '#2f7de1', site, chrome: !!v.chrome }, h = eski;
    if (h) { if (h.ad !== ad) h.acildi = true; if (h.site !== o.site) h.uye = null; Object.assign(h, o); } else ayar.hesaplar.push({ id: yeniId(), ...o, acildi: false, notlar: [] });
    ayar.gizli = ayar.gizli.filter(s => s !== o.site);
    kaydet(); yay(); bosalt();
  },
  // Listeye birden çok hesap satırı ekler; sitelerde üyelik açmaz
  topluEkle: v => {
    const site = String(v.site || ''), url = SITELER[site] && (ayar.acilis[site] || SITELER[site][0]);
    if (!url) return { hata: 'Bir site seç.' };
    const kok = site.replace(/ \(.*/, ''), dolu = (h, x) => (h.ad || '').toLowerCase() === x.toLowerCase() || (h.kap || '').toLowerCase() === x.toLowerCase();
    const satir = String(v.liste || '').split(/[\n;,]+/).map(x => x.trim().slice(0, 40)).filter(Boolean), adlar = []; let atlanan = 0;
    if (satir.length) { for (const s of satir) if (ayar.hesaplar.some(h => h.site === site && dolu(h, s)) || adlar.some(x => x.toLowerCase() === s.toLowerCase())) atlanan++; else adlar.push(s); }
    else {
      const adet = Math.floor(+v.adet); if (!(adet >= 1 && adet <= 50)) return { hata: '1 ile 50 arasında bir adet yaz ya da listeyi yapıştır.' };
      // v3.2: numara, sitedeki hesap sayısından (ya da en büyük numaradan) devam eder; adı değişmiş hesaplar da sayılır
      const sl = ayar.hesaplar.filter(h => h.site === site), no = h => { const s = h.ad.startsWith(kok + ' ') ? h.ad.slice(kok.length + 1) : ''; return /^\d{1,3}$/.test(s) ? +s : 0; };
      for (let n = Math.max(sl.length, ...sl.map(no)) + 1; adlar.length < adet; n++) if (!ayar.hesaplar.some(h => dolu(h, kok + ' ' + n))) adlar.push(kok + ' ' + n);
    }
    if (adlar.length > 50) return { hata: 'Tek seferde en çok 50 hesap eklenebilir.' }; if (!adlar.length) return { hata: 'Bu hesapların hepsi zaten listede.' };
    const renkler = Object.keys(FF_RENK); let i = ayar.hesaplar.filter(h => h.site === site).length;
    const yeniler = [];
    for (const ad of adlar) {
      const id = yeniId(); yeniler.push(id);
      ayar.hesaplar.push({ id, ad, site, url, kap: bosKap(ad, kok), acildi: false, renk: renkler[i++ % renkler.length], chrome: !firefoxBul() && !!chromeBul(), notlar: [] });
    }
    ayar.gizli = ayar.gizli.filter(s => s !== site); ayar.kapaliGruplar = ayar.kapaliGruplar.filter(s => s !== site); kaydet(); yay(); bosalt();
    sonIslem = { ekle: yeniler }; return { eklendi: adlar.length, atlanan };
  },
  // v3.1: bir sitenin seçilen hesaplarının açılış adresi birlikte değişir; hepsi seçiliyse sonradan eklenenler de bu adresi alır
  adresToplu: (site, url, idler) => {
    const ham = String(url || '').trim(), u = linkMi(ham) ? adres(ham) : null, s = new Set(idler || []), hep = ayar.hesaplar.filter(h => h.site === site), l = hep.filter(h => s.has(h.id));
    if (!SITELER[site] || !hep.length) return { hata: 'Bu sitede hesap yok.' }; if (!u) return { hata: 'Adres geçersiz. Örnek: ' + SITELER[site][0] }; if (!l.length) return { hata: 'En az bir hesap işaretle.' };
    sonIslem = { adres: l.map(h => ({ id: h.id, url: h.url })), site, acilis: ayar.acilis[site] };
    for (const h of l) h.url = u;
    if (l.length === hep.length) { if (u === SITELER[site][0]) delete ayar.acilis[site]; else ayar.acilis[site] = u; }
    kaydet(); yay(); return { n: l.length };
  },
  // v.eski: düzenlenen platformun adı. Arama adresinde aranan kelimenin yeri "deneme" ile gösterilir
  platformKaydet: v => {
    const ad = String(v.ad || '').replace(/\s+/g, ' ').trim(), p = v.eski && ayar.platformlar.find(x => x.ad === v.eski); if (v.eski && !p) return { hata: 'Bu platform listede yok.' };
    if (!ad) return { hata: 'Platforma bir ad yaz.' }; if (ad.length > 24) return { hata: 'Platform adı en çok 24 harf olabilir.' };
    if (Object.keys(SITELER).some(s => s !== p?.ad && kucuk(s) === kucuk(ad))) return { hata: '"' + ad + '" zaten listede. + Hesap ile hesap ekleyebilirsin.' };
    const ham = String(v.url || '').trim(), url = linkMi(ham) ? adres(ham) : null; if (!url || !platformGecerli({ ad, url })) return { hata: 'Site adresi geçersiz. Örnek: www.amazon.com.tr' };
    const ayni = Object.keys(SITELER).find(s => s !== p?.ad && alan(SITELER[s][0]) === alan(url)); if (ayni) return { hata: 'Bu site zaten "' + ayni + '" adıyla listede.' };
    let ara = String(v.ara || '').trim() || null;
    if (ara) {
      ara = linkMi(ara) ? adres(ara) : null; if (!ara) return { hata: 'Arama adresi geçersiz.' };
      if (!/deneme/i.test(ara.slice(new URL(ara).origin.length))) return { hata: 'Arama adresinde "deneme" kelimesi yok. Sitede deneme yazıp ara, açılan sayfanın adresini yapıştır.' };
      const a = alan(ara), b = alan(url); if (a !== b && !a.endsWith('.' + b) && !b.endsWith('.' + a)) return { hata: 'Arama adresi başka bir siteye ait.' };
    }
    const o = { ad, url, ara, renk: /^#[0-9a-f]{6}$/i.test(v.renk) ? v.renk : ornekRenk[0] };
    if (!p) ayar.platformlar.push(o);
    else {
      if (ayar.acilis[p.ad]) { const x = ayar.acilis[p.ad]; delete ayar.acilis[p.ad]; if (p.url === url) ayar.acilis[ad] = x; }
      const e = p.ad, eu = p.url, cev = l => (l || []).map(s => s === e ? ad : s); Object.assign(p, o);
      for (const h of ayar.hesaplar) if (h.site === e) { h.site = ad; if (h.url === eu) h.url = url; }
      for (const f of ayar.favoriler) if (f.site === e) f.site = ad;
      for (const k of ['gizli', 'kapaliGruplar', 'yeniAcik']) ayar[k] = cev(ayar[k]); if (ayar.aramaSiteleri) ayar.aramaSiteleri = cev(ayar.aramaSiteleri);
      if (ayar.linkHaric?.[e] && e !== ad) { ayar.linkHaric[ad] = ayar.linkHaric[e]; delete ayar.linkHaric[e]; }
    }
    if (ara && !p && ayar.aramaSiteleri) ayar.aramaSiteleri.push(ad);
    platformlariYukle(); kaydet(); yay(); return { ad };
  },
  platformSil: ad => {
    const p = ayar.platformlar.find(x => x.ad === ad); if (!p) return { hata: 'Bu platform listede yok.' };
    const l = ayar.hesaplar.filter(h => h.site === ad).map(h => h.id); let r = { silindi: 0 };
    if (l.length) { r = komut.topluSil(l); if (r.hata) return r; } else sonIslem = { sil: [], takimlar: [] };
    sonIslem.platform = p; ayar.platformlar = ayar.platformlar.filter(x => x !== p); platformlariYukle(); kaydet(); yay(); return r;
  },
  adDegistir: (id, ad) => { const h = hesap(id); ad = String(ad || '').trim().slice(0, 40); if (!h || !ad) return 'Hesaba bir isim yaz.'; h.ad = ad; h.acildi = true; kaydet(); yay(); },
  kapDegistir: (id, kap) => {
    const h = hesap(id); kap = String(kap || '').trim().slice(0, 40); if (!h || !kap) return 'Kapsayıcı adını yaz.';
    if (ayar.hesaplar.some(x => x !== h && x.kap === kap)) return '"' + kap + '" kapsayıcısı başka hesapta kullanılıyor.'; h.kap = kap; kaydet(); yay(); bosalt();
  },
  topluSil: idler => {
    const l = ayar.hesaplar.map((h, i) => ({ h, i })).filter(x => (idler || []).includes(x.h.id)); if (!l.length) return { hata: 'Silinecek hesabı işaretle.' };
    if (l.some(x => x.h.chrome && chromeAcik(x.h.id))) return { hata: 'Seçtiğin hesaplardan birinin Chrome penceresi açık, önce onu kapat.' };
    const s = new Set(l.map(x => x.h.id)); sonIslem = { sil: l, takimlar: ayar.takimlar.map(t => ({ id: t.id, hesaplar: [...t.hesaplar] })) };
    ayar.hesaplar = ayar.hesaplar.filter(h => !s.has(h.id)); for (const t of ayar.takimlar) t.hesaplar = t.hesaplar.filter(x => !s.has(x)); kaydet(); yay(); return { silindi: l.length };
  },
  geriAl: () => {
    const o = sonIslem; sonIslem = null; if (!o) return 'Geri alınacak işlem yok.';
    if (o.platform && !SITELER[o.platform.ad]) { ayar.platformlar.push(o.platform); platformlariYukle(); }
    if (o.adres) { for (const x of o.adres) { const h = hesap(x.id); if (h) h.url = x.url; } if (o.acilis) ayar.acilis[o.site] = o.acilis; else delete ayar.acilis[o.site]; }
    else if (o.ekle) { const e = ayar.hesaplar.filter(h => o.ekle.includes(h.id) && !h.acildi).map(h => h.id); ayar.hesaplar = ayar.hesaplar.filter(h => !e.includes(h.id)); for (const t of ayar.takimlar) t.hesaplar = t.hesaplar.filter(x => !e.includes(x)); }
    else {
      for (const x of o.sil) if (!hesap(x.h.id)) { if (ayar.hesaplar.some(h => h.kap === x.h.kap)) x.h.kap = bosKap(x.h.kap, x.h.site); ayar.hesaplar.splice(x.i, 0, x.h); }
      for (const t of ayar.takimlar) { const e = o.takimlar.find(x => x.id === t.id); if (e) t.hesaplar = [...new Set([...e.hesaplar, ...t.hesaplar])].filter(hesap); }
    }
    kaydet(); yay(); return 'Geri alındı.';
  },
  yeniKatla: s => { ayar.yeniAcik = ayar.yeniAcik.includes(s) ? ayar.yeniAcik.filter(x => x !== s) : [...ayar.yeniAcik, s]; kaydet(); yay(); },
  sirala: (id, hedef) => {
    const a = ayar.hesaplar, i = a.findIndex(h => h.id === id), j = a.findIndex(h => h.id === hedef);
    if (i < 0 || j < 0 || a[i].site !== a[j].site) return; a.splice(j, 0, a.splice(i, 1)[0]); kaydet(); yay();
  },
  sil: id => {
    const h = hesap(id); if (!h) return;
    if (chromeAcik(id)) return 'Önce bu hesabın Chrome penceresini kapat, sonra tekrar dene.';
    try { fs.rmSync(chromeKlasor(id), { recursive: true, force: true, maxRetries: 3 }); } catch { return 'Chrome profili silinemedi, birazdan tekrar dene.'; }
    ayar.hesaplar = ayar.hesaplar.filter(x => x !== h); for (const t of ayar.takimlar) t.hesaplar = t.hesaplar.filter(x => x !== id); kaydet(); yay();
  },
  notKaydet: (id, n) => {
    const h = hesap(id), metin = String(n.metin || '').trim().slice(0, 300); if (!h) return; if (!metin) return 'Notu yaz.';
    h.notlar = h.notlar || []; const e = h.notlar.find(x => x.id === n.id), o = { metin, tarih: gunMu(n.tarih) ? n.tarih : null };
    if (e) Object.assign(e, o); else h.notlar.push({ id: yeniId(), ...o }); kaydet(); yay();
  },
  // v2.6: üyelik işareti (Plus / Premium) elle konur, siteden okunmaz. uye: null | { tarih }
  uyeIsaretle: (id, var_) => { const h = hesap(id); if (!h) return; h.uye = var_ ? h.uye || { tarih: null } : null; kaydet(); yay(); },
  uyeTarih: (id, t) => { const h = hesap(id); if (!h) return 'Hesap bulunamadı.'; if (t && !gunMu(t)) return 'Tarih geçersiz.'; h.uye = { tarih: t || null }; kaydet(); yay(); },
  uyeToplu: (site, idler) => { const s = new Set(idler); for (const h of ayar.hesaplar) if (h.site === site) h.uye = s.has(h.id) ? h.uye || { tarih: null } : null; kaydet(); yay(); },
  notSil: (id, nid) => { const h = hesap(id); if (h) { h.notlar = (h.notlar || []).filter(n => n.id !== nid); kaydet(); yay(); } },
  takimKaydet: v => {
    const ad = String(v.ad || '').trim().slice(0, 30), l = (v.hesaplar || []).filter(hesap); if (!ad) return 'Takıma bir isim yaz.'; if (!l.length) return 'En az bir hesap seç.';
    const t = ayar.takimlar.find(x => x.id === v.id); if (t) Object.assign(t, { ad, hesaplar: l }); else ayar.takimlar.push({ id: yeniId(), ad, hesaplar: l }); kaydet(); yay();
  },
  takimSil: id => { ayar.takimlar = ayar.takimlar.filter(t => t.id !== id); kaydet(); yay(); },
  takimAc: id => { const t = ayar.takimlar.find(x => x.id === id); if (t) ac(t.hesaplar.map(x => ({ id: x }))); },
  favoriEkle: s => {
    s = String(s || '').trim(); const e = etkinSekme(), u = linkMi(s) ? adres(s) : !s && e ? e.url : null; if (!webMi(u)) return 'Ürün linkini kutuya yapıştır ya da Firefox’ta ürünü aç.';
    if (ayar.favoriler.some(f => f.url === u)) return 'Bu ürün zaten favorilerde.';
    ayar.favoriler.unshift({ id: yeniId(), ad: (e && e.url === u && e.baslik) || aramaMetni(u) || u, url: u, site: siteHesaplari(u)[0]?.site || '' }); kaydet(); yay(); return 'Favorilere eklendi';
  },
  favoriSil: id => { ayar.favoriler = ayar.favoriler.filter(f => f.id !== id); kaydet(); yay(); },
  favoriAc: id => {
    const f = ayar.favoriler.find(x => x.id === id); if (!f) return; const l = siteHesaplari(f.url); if (!l.length) return 'Bu sitenin hesabı listede yok.';
    ac([{ id: l[0].id, url: f.url, yeni: true }]);
  },
  siteTasi: (s, nere) => {     // nere: 'ust' | 'yukari' | 'asagi' | { once: site }
    const l = [...new Set(ayar.hesaplar.map(h => h.site))], gor = l.filter(x => !ayar.gizli.includes(x)), i = gor.indexOf(s); if (i < 0) return;
    gor.splice(i, 1); let j = nere === 'ust' ? 0 : nere === 'yukari' ? Math.max(0, i - 1) : nere === 'asagi' ? i + 1 : gor.indexOf(nere?.once); if (j < 0) return;
    if (nere?.once && l.indexOf(nere.once) > l.indexOf(s)) j++;      // aşağı sürüklenince hedefin altına
    gor.splice(j, 0, s); ayar.hesaplar = [...gor, ...l.filter(x => ayar.gizli.includes(x))].flatMap(x => ayar.hesaplar.filter(h => h.site === x)); kaydet(); yay();
  },
  siteGizle: (s, v) => { ayar.gizli = ayar.gizli.filter(x => x !== s); if (v) ayar.gizli.push(s); kaydet(); yay(); },
  grupKatla: s => { const k = ayar.kapaliGruplar; ayar.kapaliGruplar = k.includes(s) ? k.filter(x => x !== s) : [...k, s]; kaydet(); yay(); },
  ayarla: (k, v) => {
    if (k === 'oto') { ayar.oto = !!v; kaydet(); otoBaslat(); yay(); }
    if (k === 'kodOku') { ayar.kodOku = !!v; kaydet(); kodBaslat(); yay(); }
    if (k === 'kenar') { ayar.kenar = !!v; kaydet(); yay(); if (!v) { pencereGoster(); setTimeout(bosalt, 300); } else bosalt(); }
    if (k === 'yaninda' || k === 'magaza' || k === 'sik') { ayar[k] = !!v; kaydet(); yay(); if (k === 'yaninda' && v) { panelYerlestir(); sonDock = ''; yanaDiz(); } } },
  kodKopyala: async id => { const x = kodlar.find(k => k.id === id); if (!x) return 'Bu kodun süresi geçti.'; try { await clipboard.writeText(x.kod); } catch { return 'Kopyalanamadı, kodu elle seçip kopyala.'; } return x.site + ' kodu kopyalandı.'; },
  kodGizle: id => { kodGizli.add(id); kodlar = kodlar.filter(k => k.id !== id); yay(); },
  kodDene: () => {               // kodu göstermez, yalnızca okuyabildiğini söyler
    const k = tbKutular(); if (!k.length) return 'Bu bilgisayarda Thunderbird postası bulunamadı.';
    const l = [], bas = Date.now() - 864e5; let okunan = 0, yeni = 0; for (const x of k) try { const t = fs.statSync(x.yol).mtimeMs; yeni = Math.max(yeni, t); if (t >= bas) { okunan++; l.push(...kutuBak(x, bas, 16 << 20)); } } catch {}
    const g = [...new Map(l.sort((a, b) => a.zaman - b.zaman).map(x => [x.id, x])).values()], s = t => new Date(t).toLocaleTimeString('tr', { hour: '2-digit', minute: '2-digit' });
    return 'Thunderbird bulundu, ' + k.length + ' klasör var' + (okunan ? ', ' + okunan + ' tanesine bugün posta gelmiş. ' : '. Son 24 saatte hiçbirine posta gelmemiş, Thunderbird açık mı? ') + (g.length ? 'Son 24 saatte ' + g.length + ' doğrulama kodu okundu: ' + g.slice(-4).reverse().map(x => x.site.replace(/ \(.*/, '') + ' ' + s(x.zaman)).join(', ') + '.' : okunan ? 'Son 24 saatte panelindeki sitelerden doğrulama kodu gelmemiş ya da okunamamış.' : '');
  },
  yedekAl: () => {            // pencere sormaz: Firefox'un arkasında kalan kaydetme penceresi sorun çıkarıyordu
    try {
      const t = new Date(), s = n => String(n).padStart(2, '0'), ad = `Coklu_Tarayici_yedek_${t.getFullYear()}-${s(t.getMonth() + 1)}-${s(t.getDate())}_${s(t.getHours())}${s(t.getMinutes())}${s(t.getSeconds())}.json`;
      const f = path.join(yedekYeri(), ad); if (!fs.existsSync(yedekYeri())) return 'Yedek klasörü bulunamadı: ' + yedekYeri() + ' Ayarlar’dan başka klasör seç.'; fs.writeFileSync(f, yedekMetni()); return 'Yedek kaydedildi: ' + f;
    } catch (e) { return 'Yedek kaydedilemedi: ' + e.message; }
  },
  yedekKlasoru: k => {
    k = String(k || '').trim().replace(/^"|"$/g, ''); if (!path.isAbsolute(k)) return 'Klasörün tam yolunu yaz. Örnek: D:\\Yedekler';
    try { if (!fs.statSync(k).isDirectory()) return 'Bu bir klasör değil.'; const t = path.join(k, '.egetek_' + yeniId()); fs.writeFileSync(t, ''); fs.unlinkSync(t); } catch (e) { return e.code === 'ENOENT' ? 'Bu klasör bulunamadı.' : 'Bu klasöre yazılamıyor, başka bir klasör seç.'; }
    ayar.yedekKlasor = path.normalize(k); kaydet(); yay();
  },
  // Seçim penceresi her zaman üstte duran küçük bir pencereye bağlanır; yoksa Firefox'un arkasında kalıyor
  klasorSec: async () => {
    if (klasorPenceresi) { klasorPenceresi.moveTop(); klasorPenceresi.focus(); return null; }
    const a = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    const p = klasorPenceresi = new BrowserWindow({ width: 420, height: 60, x: Math.round(a.x + a.width / 2 - 210), y: Math.round(a.y + a.height / 5), frame: false, resizable: false, skipTaskbar: true, alwaysOnTop: true, show: false, backgroundColor: '#18222e', title: 'Yedek klasörü' });
    try {
      p.setAlwaysOnTop(true, 'screen-saver'); p.show(); p.moveTop(); app.focus({ steal: true }); p.focus();
      const r = await dialog.showOpenDialog(p, { title: 'Yedek klasörünü seç', buttonLabel: 'Bu klasörü seç', defaultPath: yedekYeri(), properties: ['openDirectory', 'createDirectory'] });
      return r.canceled ? null : r.filePaths[0];
    } finally { klasorPenceresi = null; if (!p.isDestroyed()) p.destroy(); }
  },
  yedekYukle: metin => { try { return yedektenEkle(String(metin).replace(/^\uFEFF/, '')); } catch { return 'Bu dosya okunamadı.'; } },
  guncelle: () => { app.relaunch(); app.quit(); },
  guncellemeDenetle: async () => {
    bekleyenBak(); const r = await yayinDenetle(), y = r.yeni || yeniSurum?.surum;
    return y ? 'v' + y + ' hazır. Alttaki yeşil düğmeye basınca kurulur.' : r.guncel ? 'Program güncel (v' + SURUM + ').' : r.hata;
  }
};
ipcMain.handle('komut', (e, ad, ...a) => {
  if (e.sender !== win?.webContents || !Object.hasOwn(komut, ad)) throw new Error('izin yok');
  return komut[ad](...a);
});

app.on('second-instance', (_, a) => { if (win && !a.includes('--arka')) paneliAc(); });
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { cikiyor = true; if (ayar) kaydet(); });
app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  ayar = yukle(); ayar.platformlar = (Array.isArray(ayar.platformlar) ? ayar.platformlar : []).filter(platformGecerli); platformlariYukle(); siteleriEkle(); kapsayiciVer(); sahipsizleriTasi(); kaydet(); sunucuAc();
  win = new BrowserWindow({ width: ayar.panelGenis, height: 860, minWidth: 300, maxWidth: 620, minHeight: 500, maximizable: false, fullscreenable: false, show: false, backgroundColor: '#18222e', title: 'Çoklu Tarayıcı', icon: path.join(temel, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true } });
  if (ayar.yaninda) panelYerlestir();
  // Panel Firefox'taysa arka planda başlar; birkaç saniyede bağlanmazsa pencere açılır
  if (!(ayar.kenar && ayar.kenarGoruldu)) win.show();
  else if (!process.argv.includes('--arka')) setTimeout(() => { if (win && !paneller.length) pencereGoster(); }, 6000);
  try {
    tepsi = new Tray(path.join(temel, 'build', 'icon.png')); tepsi.setToolTip('Çoklu Tarayıcı'); tepsi.on('click', paneliAc);
    tepsi.setContextMenu(Menu.buildFromTemplate([{ label: 'Paneli aç', click: paneliAc }, { label: 'Ayrı pencerede aç', click: pencereGoster }, { type: 'separator' }, { label: 'Çık', click: () => app.quit() }]));
  } catch {}
  kodBaslat(); otoBaslat(); if (app.isPackaged) app.setAsDefaultProtocolClient('egetek-coklu');
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('close', e => {
    if (ayar.kenar && ayar.kenarGoruldu && !cikiyor) { e.preventDefault(); win.hide(); return; }
    if (chromeKapat() && yardimci) yardimci.unref(); });
  win.on('closed', () => { win = null; if (yardimci) yardimci.stdin.end(); });
  for (const e of ['resize', 'move', 'restore']) win.on(e, yanaDiz);
  win.loadFile(path.join(__dirname, 'app.html')).then(yay);
  let b0 = null;
  setInterval(() => {
    const s = bagli() + ayar.hesaplar.filter(h => h.chrome && chromeAcik(h.id)).map(h => h.id).join();
    if (s !== b0) { b0 = s; if (!bagli()) ffSekme = []; yay(); }
  }, 1500);
  setInterval(bekleyenBak, process.env.HESAPLAR_KOK ? 1000 : 120000);
  setTimeout(yayinDenetle, process.env.HESAPLAR_KOK ? 1500 : 20000); setInterval(yayinDenetle, 30 * 60000);
});
module.exports = { komut, PENCERE_PS, yedekMetni, yedektenEkle, bagli, ayar: () => ayar, sekmeler: () => ffSekme, paneller: () => paneller, paneliAc, pencere: () => win };
