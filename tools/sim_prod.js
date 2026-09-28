/* Simulation de participants contre le concours en direct EN PRODUCTION (quiz.guineen68.com), pour une répétition générale.
   Chaque participant simulé est un utilisateur anonyme Firebase (comme un vrai téléphone). Les jetons sont gardés dans tools/.sim_prod_tokens.json.
   Usage :
     node tools/sim_prod.js signup 300            crée 300 utilisateurs anonymes (quota Firebase : Authentication → Paramètres → Quota d'inscriptions)
     node tools/sim_prod.js join                  inscrit tous les participants au concours actif (code d'accès lu dans le fichier ou SIM_PIN=xxxx)
     node tools/sim_prod.js play <étape> [durée]  joue l'étape (0 = première) : démarrages étalés, réponses question par question, envoi ; durée en secondes (150 par défaut)
   Aucun accès Firestore : les bonnes réponses sont retrouvées en comparant les questions reçues au fichier functions/questions.json. */
'use strict';
const fs = require('fs'), path = require('path');
const CFG = fs.readFileSync(path.join(__dirname, '..', 'docs', 'js', 'config.js'), 'utf8');
const KEY = (CFG.match(/apiKey:\s*'([^']+)'/) || [])[1], PROJECT = (CFG.match(/projectId:\s*'([^']+)'/) || [])[1], REGION = (CFG.match(/region:\s*'([^']+)'/) || [])[1] || 'europe-west1';
const EMU = process.env.SIM_EMU === '1'; // répétition dans l'émulateur (functions, firestore, auth)
const EMU_PROJECT = process.env.GCLOUD_PROJECT || 'demo-gouvernement-qcm';
const URL = EMU ? 'http://127.0.0.1:5001/' + EMU_PROJECT + '/' + REGION + '/concours' : 'https://' + REGION + '-' + PROJECT + '.cloudfunctions.net/concours';
const AUTH = EMU ? 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=' : 'https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=';
const TOKEN = EMU ? 'http://127.0.0.1:9099/securetoken.googleapis.com/v1/token?key=' : 'https://securetoken.googleapis.com/v1/token?key=';
const BANK = require('../functions/questions.json');
const FILE = path.join(__dirname, EMU ? '.sim_emu_tokens.json' : '.sim_prod_tokens.json');
const load = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { return { users: [] }; } };
const save = st => fs.writeFileSync(FILE, JSON.stringify(st));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = (a, b) => a + Math.random() * (b - a);
async function pool(items, limit, fn) { const out = new Array(items.length); let i = 0; await Promise.all(Array.from({ length: limit }, async () => { for (;;) { const j = i++; if (j >= items.length) return; out[j] = await fn(items[j], j); } })); return out; }

const FIRST = ['Mamadou', 'Aissatou', 'Fatoumata', 'Ibrahima', 'Mariama', 'Sékou', 'Alpha', 'Oumar', 'Thierno', 'Kadiatou', 'Hawa', 'Mohamed', 'Abdoulaye', 'Amadou', 'Boubacar', 'Saran', 'Nènè', 'Djenabou', 'Aminata', 'Fanta', 'Moussa', 'Lansana', 'Ansoumane', 'Facinet', 'Naby', 'Fodé', 'Kerfalla', 'Ousmane', 'Souleymane', 'Mamady', 'Kémoko', 'Rouguiatou', 'Binta', 'Halimatou', 'Salématou', 'Fatou', 'Adama', 'Bintou', 'Tenin', 'Makalé', 'Hadja', 'Pépé', 'Cécé', 'Tamba', 'Faya', 'Koïkoï', 'Saa', 'Nyankoye', 'Bernadette', 'Marie', 'Jean', 'Pierre', 'Mariame', 'Kadé', 'Mabinty', 'Yarie', 'Sayon', 'Morlaye', 'Aboubacar', 'Elhadj'];
const LAST = ['Diallo', 'Bah', 'Barry', 'Sow', 'Camara', 'Condé', 'Keita', 'Sylla', 'Touré', 'Cissé', 'Soumah', 'Kourouma', 'Bangoura', 'Fofana', 'Kaba', 'Doumbouya', 'Baldé', 'Sagno', 'Haba', 'Guilavogui', 'Koulibaly', 'Traoré', 'Konaté', 'Kanté', 'Sacko', 'Yattara', 'Dramé', 'Millimono', 'Loua', 'Zoumanigui', 'Béavogui', 'Tolno', 'Kolié', 'Diakité', 'Youla', 'Bérété', 'Sankhon', 'Kondiano', 'Lamah', 'Mara'];
const nameOf = i => FIRST[(i * 7 + Math.floor(i / FIRST.length) * 3) % FIRST.length] + ' ' + LAST[(i * 11 + Math.floor(i / LAST.length)) % LAST.length];

async function post(url, body, headers) { const r = await fetch(url, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}), body: JSON.stringify(body) }); const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { error: { message: 'HTTP ' + r.status + ' ' + t.slice(0, 120) } }; } }
async function refresh(u) { const r = await post(TOKEN + KEY, { grant_type: 'refresh_token', refresh_token: u.refreshToken }); if (r.id_token) { u.idToken = r.id_token; u.refreshToken = r.refresh_token; u.at = Date.now(); } return u; }
async function call(u, action, data, tries) {
  if (Date.now() - (u.at || 0) > 50 * 60000) await refresh(u);
  for (let i = 0; ; i++) {
    const j = await post(URL, { data: Object.assign({ action }, data || {}) }, { Authorization: 'Bearer ' + u.idToken });
    if (!j.error) return j.result;
    const st = j.error.status || '', m = j.error.message || '';
    if (st === 'UNAUTHENTICATED' && i === 0) { await refresh(u); continue; }
    if ((st === 'INTERNAL' || st === 'UNAVAILABLE' || st === 'DEADLINE_EXCEEDED' || /^HTTP 5/.test(m) || m === 'retry') && i < (tries || 5)) { await sleep(400 * (i + 1) + Math.random() * 600); continue; }
    const e = new Error(m); e.code = st; throw e;
  }
}
/** Bonnes réponses : question reçue (texte + options mélangées) → item du quiz → option correcte → position affichée. */
function goodIndexes(quiz, questions) {
  const all = [].concat(...(BANK.quizzes[quiz].sections)), items = [].concat(...(BANK.quizzes[quiz].items || []));
  return questions.map(qq => { const k = items.findIndex(it => it.q === qq.q); if (k < 0) return -1; return qq.opts.indexOf(items[k].opts[all[k]]); });
}

(async () => {
  const cmd = process.argv[2], st = load();
  if (cmd === 'signup') {
    const n = Number(process.argv[3] || 300); let quota = false;
    while (st.users.length < n && !quota) {
      const batch = Math.min(20, n - st.users.length);
      const got = await pool(Array.from({ length: batch }), 5, async () => { const r = await post(AUTH + KEY, { returnSecureToken: true }); if (r.error) { if (/QUOTA|TOO_MANY/i.test(r.error.message)) quota = true; return null; } return { uid: r.localId, idToken: r.idToken, refreshToken: r.refreshToken, at: Date.now() }; });
      got.filter(Boolean).forEach(u => { u.i = st.users.length; u.name = nameOf(u.i); st.users.push(u); }); save(st);
      process.stdout.write('\r  comptes anonymes créés : ' + st.users.length + ' / ' + n + (quota ? '  (quota Firebase atteint : Authentication → Paramètres → Quota d\'inscriptions)' : ''));
    }
    console.log('\nOK : ' + st.users.length + ' participants simulés prêts (' + st.users.slice(0, 3).map(u => u.name).join(', ') + '…).');
  } else if (cmd === 'join') {
    const first = await call(st.users[0], 'state'); const ev = first.event; if (!ev) throw new Error('Aucun concours actif : activez-le dans la régie.');
    const pin = process.env.SIM_PIN || st.pin || ''; if (!pin) throw new Error('Indiquez le code d\'accès : SIM_PIN=1234 node tools/sim_prod.js join');
    st.pin = pin; save(st); let ok = 0, ko = 0; const t0 = Date.now();
    await pool(st.users, 12, async u => { try { const r = await call(u, 'join', { name: u.name, pin }); u.num = r.me.num; ok++; } catch (e) { ko++; if (ko < 3) console.log('  refus : ' + u.name + ' → ' + (e.message === 'closed' ? 'inscriptions closes (concours terminé ou étape > 1 : réinitialisez-le dans la régie)' : e.message === 'no-event' ? 'aucun concours actif' : e.code + ' ' + e.message)); } process.stdout.write('\r  inscrits : ' + ok + '  (refus : ' + ko + ')'); await sleep(rnd(0, 250)); });
    save(st); console.log('\nOK : ' + ok + ' inscriptions au concours « ' + ev.name + ' » en ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s' + (ko ? ', ' + ko + ' refus' : '') + '.');
  } else if (cmd === 'play') {
    const stage = Number(process.argv[3]), dur = Number(process.argv[4] || 150), t0 = Date.now();
    const sitOut = stage === 0 ? st.users.filter(u => u.i % 33 === 5) : []; // à la 1re épreuve, ~3 % des inscrits ne jouent pas
    let started = 0, refused = 0, sent = 0; const scores = [];
    await Promise.all(st.users.map(async u => { // tous en même temps : chacun passe l'essentiel du temps à « réfléchir »
      if (sitOut.indexOf(u) > -1) return;
      await sleep(rnd(0, 20000)); // arrivées étalées sur 20 s
      let s; try { s = await call(u, 'start'); started++; } catch (e) { refused++; return; }
      const good = goodIndexes(s.quiz, s.questions), n = s.questions.length, ability = rnd(0.35, 1.0), answers = new Array(n).fill(null);
      const total = rnd(dur * 0.35, dur * 0.85) * 1000, step = total / n; // termine entre 35 % et 85 % de la durée
      for (let q = 0; q < n; q++) {
        await sleep(step * rnd(0.5, 1.5));
        answers[q] = Math.random() < ability && good[q] >= 0 ? good[q] : (good[q] + 1 + Math.floor(Math.random() * 3)) % 4;
        try { await call(u, 'progress', { answers, stage: s.stage }, 1); } catch (e) {}
      }
      try { const r = await call(u, 'submit', { answers, stage: s.stage }); sent++; scores.push(r.ok); } catch (e) { console.log('\n  envoi refusé : ' + u.name + ' → ' + e.code + ' ' + e.message); }
      process.stdout.write('\r  démarrés : ' + started + '  ·  ont envoyé : ' + sent + '  ·  refusés (non qualifiés) : ' + refused + '   ');
    }));
    const avg = scores.length ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1) : '—';
    console.log('\nOK : étape ' + (stage + 1) + ' — ' + started + ' ont joué, ' + sent + ' envois, ' + refused + ' refusés' + (sitOut.length ? ', ' + sitOut.length + ' inscrits n\'ont pas joué' : '') + ' · score moyen ' + avg + ' / 20 · ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s. Vous pouvez clôturer l\'étape dans la régie.');
  } else console.log('Usage : node tools/sim_prod.js signup 300 | SIM_PIN=xxxx node tools/sim_prod.js join | node tools/sim_prod.js play <étape> [durée]');
  process.exit(0);
})().catch(e => { console.error('\nÉCHEC :', e.message || e); process.exit(1); });
