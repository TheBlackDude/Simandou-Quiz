/* Test de charge du concours en direct dans l'émulateur : 220 inscrits, Histoire → 100 → Armée → 20 → CNRD → 10 → Simandou → 5 lauréats.
   Lancement : npm run test:concours:load (inscriptions simultanées, refus des non-qualifiés, score en direct, classement score puis temps, lauréats). */
'use strict';
const path = require('path'), assert = require('node:assert');
const NM = path.join(__dirname, '..', 'functions', 'node_modules');
const { initializeApp } = require(path.join(NM, 'firebase-admin', 'lib', 'app'));
const { getFirestore } = require(path.join(NM, 'firebase-admin', 'lib', 'firestore'));
const BANK = require('../functions/questions.json');
const lib = require('../functions/concours_lib');
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-gouvernement-qcm', URL = 'http://127.0.0.1:5001/' + PROJECT + '/europe-west1/concours';
initializeApp({ projectId: PROJECT }); const db = getFirestore();
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (uid, extra) => b64({ alg: 'none', typ: 'JWT' }) + '.' + b64(Object.assign({ iss: 'https://securetoken.google.com/' + PROJECT, aud: PROJECT, sub: uid, user_id: uid, iat: 1700000000, exp: 4102444800, auth_time: 1700000000, firebase: { sign_in_provider: 'anonymous', identities: {} } }, extra || {})) + '.';
const ADMIN = jwt('admin-uid', { email: 'admin@test.local', email_verified: true, firebase: { sign_in_provider: 'google.com', identities: {} } });
async function call(token, action, data) { const r = await fetch(URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ data: Object.assign({ action }, data || {}) }) }); const j = await r.json(); if (j.error) { const e = new Error(j.error.message); e.code = j.error.status; throw e; } return j.result; }
const key = quiz => { const all = [].concat(...BANK.quizzes[quiz].sections); return BANK.quizzes[quiz].concours.map(i => all[i]); };
const answersOf = (a, n) => { const k = key(a.quiz); return a.order.map((qi, i) => { const good = a.perm.slice(i * 4, i * 4 + 4).indexOf(k[qi]); return i < n ? good : (good + 1) % 4; }); };
const att = (id, uid, k) => db.doc('events/' + id + '/attempts/' + uid + '_' + k).get().then(s => s.data());
async function pool(items, limit, fn) { const out = new Array(items.length); let i = 0; await Promise.all(Array.from({ length: limit }, async () => { for (;;) { const j = i++; if (j >= items.length) return; out[j] = await fn(items[j], j); } })); return out; }
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const N = 220, T = 20, timer = () => { const t0 = Date.now(); return () => ((Date.now() - t0) / 1000).toFixed(1) + ' s'; };
const P = Array.from({ length: N }, (_, i) => ({ i, uid: 'p' + String(i).padStart(3, '0'), tok: jwt('p' + String(i).padStart(3, '0')), name: i % 50 === 7 ? 'Mamadou Diallo' : 'Participant ' + String(i + 1).padStart(3, '0') })); // homonymes tous les 50
let step = 0; const log = s => console.log('  ' + (++step) + '. ' + s);
const STAGES = [{ quiz: 'histoire', quota: 100 }, { quiz: 'armee', quota: 20 }, { quiz: 'cnrd', quota: 10 }, { quiz: 'simandou', quota: 5 }];

/** Joue une étape : `players` tentent de démarrer (les autres inscrits aussi, pour vérifier le refus), score voulu par joueur, envoi dans un ordre aléatoire. */
async function playStage(id, k, players, scoreOf, opts) {
  opts = opts || {}; const st = STAGES[k], others = P.filter(p => players.indexOf(p) < 0);
  await call(ADMIN, 'open', { id, minutes: 10 });
  let t = timer();
  const tryers = k === 0 ? players : P; // étape 1 : tout inscrit peut jouer (5 ne démarrent pas) ; ensuite tout le monde essaie
  const startRes = await pool(tryers, 30, async p => { try { return await call(p.tok, 'start'); } catch (e) { return { err: e.message }; } });
  const okStart = tryers.filter((p, j) => !startRes[j].err), refused = tryers.filter((p, j) => startRes[j].err);
  assert.deepStrictEqual(okStart.map(p => p.uid).sort(), players.map(p => p.uid).sort(), 'seuls les qualifiés démarrent');
  if (k > 0) { assert.strictEqual(refused.length, others.length); assert.ok(refused.every(p => startRes[tryers.indexOf(p)].err === 'not-qualified')); }
  okStart.forEach((p, j) => { const r = startRes[tryers.indexOf(p)]; assert.strictEqual(r.questions.length, T); assert.strictEqual(r.quiz, st.quiz); });
  log('étape ' + (k + 1) + ' (' + st.quiz + ') : ' + okStart.length + ' démarrent, ' + refused.length + ' refusés (' + (k > 0 ? 'non qualifiés' : 'aucun') + ') en ' + t());
  // ordres différents : chaque question a un ordre propre par participant
  const firstQ = okStart.slice(0, 20).map(p => JSON.stringify(startRes[tryers.indexOf(p)].questions[0]).slice(0, 60));
  assert.ok(new Set(firstQ).size > 5, 'questions mélangées par participant');
  const noSubmit = opts.noSubmit || [], noStartButCounted = okStart.filter(p => noSubmit.indexOf(p) < 0);
  // progression en direct : 5 mises à jour par joueur, en parallèle
  t = timer();
  const docs = {}; await pool(okStart, 30, async p => { docs[p.uid] = await att(id, p.uid, k); });
  await pool(okStart, 30, async p => { const full = answersOf(docs[p.uid], scoreOf(p)); for (const q of [4, 8, 12, 16, 20]) await call(p.tok, 'progress', { answers: full.map((v, j) => j < q ? v : null), stage: k }); });
  const sample = await att(id, okStart[0].uid, k); assert.strictEqual(sample.lans, T); assert.strictEqual(sample.lok, scoreOf(okStart[0])); assert.strictEqual(sample.submitted, false);
  log('score en direct : ' + okStart.length * 5 + ' mises à jour de progression en ' + t() + ' (échantillon : ' + sample.lok + '/' + T + ' avant envoi)');
  // envois dans un ordre aléatoire, 8 en parallèle (les temps se départagent)
  t = timer(); const order = shuffle(noStartButCounted);
  const subs = await pool(order, 8, async p => call(p.tok, 'submit', { answers: answersOf(docs[p.uid], scoreOf(p)), auto: p.i % 7 === 0 }));
  order.forEach((p, j) => { assert.strictEqual(subs[j].ok, scoreOf(p), 'score corrigé côté serveur'); assert.strictEqual(subs[j].tot, T); assert.ok(subs[j].ms >= 0); });
  log(order.length + ' envois corrigés par le serveur en ' + t() + (noSubmit.length ? ' ; ' + noSubmit.length + ' ont démarré sans envoyer' : ''));
  // second envoi ignoré
  const dup = await call(order[0].tok, 'submit', { answers: answersOf(docs[order[0].uid], 0) }); assert.strictEqual(dup.already, true); assert.strictEqual(dup.ok, scoreOf(order[0]));
  // clôture
  t = timer(); const cl = await call(ADMIN, 'close', { id }); const tClose = t();
  const ev = (await db.doc('events/' + id).get()).data();
  const all = (await db.collection('events/' + id + '/attempts').where('stage', '==', k).get()).docs.map(d => d.data());
  const expected = lib.rankList(all); // règle : score ↓, temps ↑, envoi ↑, numéro ↑
  assert.strictEqual(cl.ranked, order.length); assert.strictEqual(cl.qualified, Math.min(st.quota, order.length));
  assert.strictEqual(ev.results[k].n, order.length); assert.strictEqual(ev.results[k].started, okStart.length);
  const last = k === STAGES.length - 1, top = last ? ev.winners : ev.qualified[k + 1].map(uid => expected.find(a => a.uid === uid));
  assert.deepStrictEqual((last ? top.map(w => w.uid) : ev.qualified[k + 1]), expected.slice(0, st.quota).map(a => a.uid), 'les ' + st.quota + ' premiers selon la règle');
  // vérification indépendante de la règle : score décroissant, temps croissant à score égal
  for (let j = 1; j < expected.length; j++) { const a = expected[j - 1], b = expected[j]; assert.ok(a.ok > b.ok || (a.ok === b.ok && a.ms <= b.ms), 'ordre score puis temps'); }
  const cutIn = expected[st.quota - 1], cutOut = expected[st.quota];
  if (cutOut) assert.ok(cutIn.ok > cutOut.ok || (cutIn.ok === cutOut.ok && cutIn.ms <= cutOut.ms));
  const ranks = all.filter(a => a.submitted).map(a => a.rank).sort((a, b) => a - b); assert.deepStrictEqual(ranks, ranks.map((_, j) => j + 1), 'rangs 1..n écrits');
  assert.ok(all.filter(a => !a.submitted).every(a => !a.rank), 'pas de rang sans envoi');
  const tie = cutOut && cutIn.ok === cutOut.ok ? ' · à la coupure, égalité ' + cutIn.ok + '/' + T + ' départagée par le temps (' + cutIn.ms + ' ms qualifié, ' + cutOut.ms + ' ms éliminé)' : '';
  log('clôture en ' + tClose + ' : ' + cl.ranked + ' classés, ' + cl.qualified + (last ? ' lauréats' : ' qualifiés') + ' = les ' + st.quota + ' premiers (score, puis temps)' + tie + ' · statut ' + ev.status);
  return { ev, expected, players: top.map(x => P.find(p => p.uid === x.uid)) };
}

(async () => {
  await db.doc('admins/admin@test.local').set({ exempt: true });
  const { id } = await call(ADMIN, 'create', { name: 'Charge 220', pin: '4321', organizer: 'SGG', stages: STAGES }); await call(ADMIN, 'activate', { id, on: true });
  log('concours créé : ' + STAGES.map(s => s.quiz + ' → ' + s.quota).join(', '));
  let t = timer();
  let retries = 0; // comme la page participant : nouvelle tentative sur erreur passagère
  const joins = await pool(P, 30, async p => { for (let i = 0; ; i++) { try { return await call(p.tok, 'join', { name: p.name, pin: '4321' }); } catch (e) { if (i >= 5 || !/INTERNAL|UNAVAILABLE|retry|ABORTED/.test(e.code + ' ' + e.message)) throw e; retries++; console.log('     (inscription réessayée : ' + e.code + ' ' + e.message + ')'); await new Promise(r => setTimeout(r, 500 * (i + 1) + Math.random() * 800)); } } });
  const nums = joins.map(j => j.me.num).sort((a, b) => a - b); assert.deepStrictEqual(nums, nums.map((_, j) => j + 1), 'numéros 1..220 uniques');
  await (async () => { try { await call(jwt('intrus'), 'join', { name: 'Intrus', pin: '0000' }); throw new Error('accepté'); } catch (e) { assert.notStrictEqual(e.message, 'accepté'); } })();
  const counter = (await db.doc('events/' + id + '/meta/counter').get()).get('n'); assert.strictEqual(counter, N);
  log(N + ' inscriptions en parallèle en ' + t() + ' : numéros 1..' + N + ' uniques, compteur = ' + N + ', mauvais code refusé, ' + P.filter(p => p.name === 'Mamadou Diallo').length + ' homonymes distingués par leur numéro · ' + retries + ' inscription(s) réessayée(s) côté client');

  // Étape 1 : 215 démarrent (5 restent inscrits sans jouer), 210 envoient ; score 20 - floor(i/15) → égalités à la coupure (rang 100)
  const s1 = P.slice(0, 215), noSubmit1 = s1.slice(210);
  const r1 = await playStage(id, 0, s1, p => Math.max(0, T - Math.floor(p.i / 15)), { noSubmit: noSubmit1 });
  assert.strictEqual(r1.players.length, 100);
  await call(ADMIN, 'next', { id });
  const st5 = await call(P[219].tok, 'state'); assert.strictEqual(st5.qualified, false); assert.strictEqual(st5.attempts.length, 0);
  const stNS = await call(noSubmit1[0].tok, 'state'); assert.strictEqual(stNS.attempts[0].rank, null); assert.strictEqual(stNS.qualified, false);
  const stQ = await call(r1.players[0].tok, 'state'); assert.strictEqual(stQ.attempts[0].rank, 1); assert.strictEqual(stQ.qualified, true);
  log('étape 2 ouverte : les non-joueurs et ceux qui n\'ont pas envoyé ne sont pas qualifiés ; le 1er voit son rang 1');
  // Étape 2 : 100 jouent ; score 20 - floor(rang/8) → égalité à la coupure (rang 20)
  const r2 = await playStage(id, 1, r1.players, p => Math.max(0, T - Math.floor(r1.players.indexOf(p) / 8)));
  assert.strictEqual(r2.players.length, 20); await call(ADMIN, 'next', { id });
  // Étape 3 : 20 jouent ; scores 20,20,20,19,19,19,18,18,18,18,18,17… → égalité à la coupure (rang 10)
  const r3 = await playStage(id, 2, r2.players, p => Math.max(0, T - Math.floor(r2.players.indexOf(p) / 3)));
  assert.strictEqual(r3.players.length, 10); await call(ADMIN, 'next', { id });
  // Finale : 10 jouent ; scores 20,20,20,18,18,18,18,15,15,15 → 3 sûrs, puis 2 des 4 à 18 départagés par le temps
  const fin = [20, 20, 20, 18, 18, 18, 18, 15, 15, 15];
  const r4 = await playStage(id, 3, r3.players, p => fin[r3.players.indexOf(p)]);
  const w = r4.ev.winners; assert.strictEqual(w.length, 5); assert.deepStrictEqual(w.map(x => x.rank), [1, 2, 3, 4, 5]); assert.deepStrictEqual(w.map(x => x.ok), [20, 20, 20, 18, 18]);
  assert.ok(w[0].ms <= w[1].ms && w[1].ms <= w[2].ms && w[3].ms <= w[4].ms);
  const losers18 = r4.expected.filter(a => a.ok === 18).slice(2); assert.ok(losers18.every(a => a.ms >= w[4].ms), 'les 2 lauréats à 18 sont les plus rapides des 4');
  assert.strictEqual(r4.ev.status, 'finished'); assert.ok(r4.ev.finishedMs > 0);
  const stW = await call(r4.players[0].tok, 'state'); assert.strictEqual(stW.attempts.length, 4); assert.strictEqual(stW.attempts[3].rank, 1);
  log('lauréats : ' + w.map(x => x.rank + '. ' + x.name + ' (n° ' + x.num + ', ' + x.ok + '/' + T + ', ' + x.ms + ' ms)').join(' · '));
  // le participant qui tente de rejouer / le non-qualifié après la finale
  await (async () => { try { await call(r3.players[9].tok, 'submit', { answers: new Array(T).fill(0) }); throw new Error('accepté'); } catch (e) { assert.notStrictEqual(e.message, 'accepté'); } })();
  const finalAtt = (await db.collection('events/' + id + '/attempts').get()).size; log('tentatives stockées au total : ' + finalAtt + ' (215 + 100 + 20 + 10 = 345) ; concours terminé, plus aucun envoi accepté');
  assert.strictEqual(finalAtt, 345);
  console.log('\nOK : charge 220 participants — ' + step + ' vérifications réussies.');
  process.exit(0);
})().catch(e => { console.error('\nÉCHEC à l\'étape ' + (step + 1) + ' :', e); process.exit(1); });
