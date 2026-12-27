// The Odds API -> oran.json: listedeki maclar icin yurt disi sitelerin ortalama orani (site adi yazilmaz).
// Kota: 7 lig x 2 bahis turu = calisma basina en cok 14 kredi, ayda ~434 (ucretsiz sinir 500).
import {readFileSync as rd, writeFileSync, existsSync} from 'node:fs';
const key = (process.env.ODDS_API_KEY || '').trim(), api = process.env.ODDS_API_URL || 'https://api.the-odds-api.com', now = Date.now();
const elle = process.env.GITHUB_EVENT_NAME === 'workflow_dispatch';
if (!key) { console.log('::' + (elle ? 'error' : 'warning') + '::Anahtar bulunamadi. Settings > Secrets and variables > Actions > Secrets altinda adi tam olarak ODDS_API_KEY olan bir Repository secret olmali.'); process.exit(elle ? 1 : 0); }
const L = {pl:'soccer_epl', ll:'soccer_spain_la_liga', sa:'soccer_italy_serie_a', bl:'soccer_germany_bundesliga', sl:'soccer_turkey_super_league', cl:'soccer_uefa_champs_league', el:'soccer_uefa_europa_league'};
// data.json'daki kisa ad = kaynaklarda gecebilecek ayirt edici yazimlar
const ALT = Object.fromEntries(`Man City=manchester city|Man United=manchester united|Köln=koln,cologne|Mönchengladbach=monchengladbach,gladbach|Bayern Münih=bayern munich,bayern munchen|Milan=ac milan|Inter=inter milan,internazionale|Athletic Club=athletic bilbao,athletic club|Atlético Madrid=atletico madrid|Deportivo=la coruna|Celta=celta vigo|Real Betis=betis|Başakşehir=basaksehir|PSG=paris saint germain,paris sg|Marsilya=marseille|Slavia Prag=slavia praha,slavia prague|Sparta Prag=sparta praha,sparta prague|Levski Sofya=levski|Sporting=sporting lisbon,sporting cp,sporting clube|Union SG=saint gilloise|Rennes=rennes,rennais|Olympiakos=olympiakos,olympiacos|Viktoria Plzeň=plzen|NEC Nijmegen=nijmegen|Hapoel Be'er Sheva=beer sheva,be er sheva|Club Brugge=brugge|Bodø/Glimt=glimt|Gaziantep FK=gaziantep|Çorum FK=corum|Amedspor=amed|Dinamo Zagreb=zagreb|Lyon=lyon,lyonnais|Real Sociedad=sociedad|Racing Santander=santander|Rayo Vallecano=vallecano|Leverkusen=leverkusen|AEK=aek|Sabah=sabah|Ferencváros=ferencvaros`.split('|').map(x => { const [a, b] = x.split('='); return [a, b.split(',')]; }));
const nrm = s => ' ' + s.toLowerCase().replace(/ø/g,'o').replace(/ł/g,'l').replace(/ı/g,'i').replace(/ß/g,'ss').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim() + ' ';
const same = (kisa, ad) => { const t = nrm(ad); return (ALT[kisa] || [kisa]).some(x => { const n = nrm(x).trim(); return t.includes(' ' + n + ' ') || (n.length > 5 && t.includes(' ' + n)); }); };
const ok = v => typeof v === 'number' && v > 1 && v < 1000, two = v => Math.round(v * 100) / 100;
const avg = a => two(a.reduce((x, y) => x + y, 0) / a.length);
const data = JSON.parse(rd('data.json', 'utf8')), old = existsSync('oran.json') ? JSON.parse(rd('oran.json', 'utf8')) : {o: {}};
const O = {}, id = m => `${m.l}|${m.h}|${m.a}`, ids = new Set(data.matches.map(id));
for (const k in old.o) if (ids.has(k)) O[k] = old.o[k];              // listede kalan maclarin son orani korunur
let yeni = 0, hata = 0;
for (const l in L) {
  const M = data.matches.filter(m => m.l === l && Date.parse(m.t) > now);
  if (!M.length) continue;
  let ev;
  try {
    const r = await fetch(`${api}/v4/sports/${L[l]}/odds?regions=eu&markets=h2h,totals&oddsFormat=decimal&apiKey=${key}`);
    if (!r.ok) { hata++; console.log('::error::' + l + ' HTTP ' + r.status + (r.status === 401 ? ' - anahtar gecersiz veya kredi bitti' : r.status === 429 ? ' - cok sik istek' : '')); if (r.status === 401) break; continue; }
    ev = await r.json(); console.log(l, ev.length, 'mac, kalan kredi', r.headers.get('x-requests-remaining'));
  } catch (e) { hata++; console.log(l, 'baglanti hatasi'); continue; }
  for (const m of M) {
    const E = ev.filter(e => Date.parse(e.commence_time) > now && Math.abs(Date.parse(e.commence_time) - Date.parse(m.t)) < 36 * 36e5 && same(m.h, e.home_team) && same(m.a, e.away_team));
    if (E.length !== 1) { console.log('  eslesmedi:', id(m)); continue; }
    const e = E[0], ms = [], tl = [];
    for (const b of e.bookmakers || []) for (const k of b.markets || []) {
      const p = (n, pt) => k.outcomes.find(o => o.name === n && (pt == null || o.point === pt))?.price;
      if (k.key === 'h2h') { const v = [p(e.home_team), p('Draw'), p(e.away_team)], s = v.reduce((x, y) => x + 1 / y, 0); if (v.every(ok) && s > .97 && s < 1.25) ms.push(v); }
      if (k.key === 'totals') { const v = [p('Over', 2.5), p('Under', 2.5)]; if (v.every(ok)) tl.push(v); }
    }
    if (ms.length < 3) continue;                                     // tek tuk siteden ortalama cikarma
    const c = i => avg(ms.map(v => v[i])), g = i => avg(tl.map(v => v[i]));
    O[id(m)] = {t: new Date(now + 108e5).toISOString().slice(0, 19) + '+03:00', n: ms.length, 1: c(0), X: c(1), 2: c(2), ...(tl.length >= 3 ? {'o2.5': g(0), 'u2.5': g(1)} : {})};
    yeni++;
  }
  await new Promise(r => setTimeout(r, 1500));
}
console.log('::notice::' + yeni + ' macin orani yenilendi');
if (yeni) writeFileSync('oran.json', '{"o":{\n' + Object.entries(O).map(([k, v]) => JSON.stringify(k) + ':' + JSON.stringify(v)).join(',\n') + '\n}}\n');
if (!yeni && (hata || elle)) process.exit(1);
