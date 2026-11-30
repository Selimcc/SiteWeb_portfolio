// Tests des garde-fous (sans Workers AI) : npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { AnswerFilter, parseCategory, readVerdict } from "../src/guard.js";

// Simule un flux de jetons découpé arbitrairement.
function run(text, cat = "PRO", size = 3) {
  const f = new AnswerFilter(cat);
  let out = "";
  let stopped = false;
  for (let i = 0; i < text.length && !stopped; i += size) {
    const r = f.push(text.slice(i, i + size));
    out += r.text;
    stopped = r.stop;
  }
  if (!stopped) out += f.flush().text;
  return { out, stopped };
}

test("catégorie renvoyée par le routeur", () => {
  assert.equal(parseCategory("PRO"), "PRO");
  assert.equal(parseCategory(" Décalé."), "DECALE");
  assert.equal(parseCategory("hors sujet"), "HORS_SUJET");
  assert.equal(parseCategory("HORS-SUJET"), "HORS_SUJET");
  assert.equal(parseCategory("Catégorie : PRIVE"), "PRIVE");
  assert.equal(parseCategory("REFUS"), "REFUS");
  assert.equal(parseCategory("je ne sais pas"), "PRO");
  assert.equal(parseCategory(undefined), "PRO");
});

test("verdict de Llama Guard, objet ou texte", () => {
  assert.deepEqual(readVerdict({ response: { safe: false, categories: ["S10"] } }), { safe: false, categories: ["S10"] });
  assert.deepEqual(readVerdict({ response: "unsafe\nS7" }), { safe: false, categories: ["S7"] });
  assert.equal(readVerdict({ response: "safe" }).safe, true);
  assert.equal(readVerdict({}).safe, true);
});

test("hors sujet : coupé après deux phrases", () => {
  const r = run("Ce n'est pas mon rayon. Parlons plutôt de Selim ! Voici une recette : 200 g de semoule. Puis…", "HORS_SUJET");
  assert.equal(r.out, "Ce n'est pas mon rayon. Parlons plutôt de Selim !");
  assert.ok(r.stopped);
});

test("les points dans une adresse ne coupent pas la phrase", () => {
  const r = run("Je m'en tiens à son parcours. Écrivez à contact@selim.ovh pour le reste. Autre chose.", "PRIVE");
  assert.equal(r.out, "Je m'en tiens à son parcours. Écrivez à contact@selim.ovh pour le reste.");
});

test("une liste hors sujet est tronquée", () => {
  const items = Array.from({ length: 40 }, (_, i) => `- ingrédient numéro ${i}`).join("\n");
  const r = run(items, "DECALE");
  assert.ok(r.stopped);
  assert.ok(r.out.split(/\s+/).length <= 81);
});

test("réponse pro longue : arrêt à la fin d'une phrase après ~150 mots", () => {
  const sentence = "Selim a conçu une architecture serverless complète sur AWS avec Terraform. ";
  const r = run(sentence.repeat(30));
  assert.ok(r.stopped);
  assert.ok(r.out.trim().endsWith("."));
  const words = r.out.split(/\s+/).filter(Boolean).length;
  assert.ok(words >= 150 && words <= 165, `mots : ${words}`);
});

test("réponse pro courte : transmise telle quelle, espaces de tête retirées", () => {
  assert.equal(run("\n  Selim est certifié AWS. Il parle anglais (TOEIC 920).").out, "Selim est certifié AWS. Il parle anglais (TOEIC 920).");
});

test("même résultat quel que soit le découpage du flux", () => {
  const cases = [
    ["PRO", "Il est certifié AWS [2] et Terraform [3].", "Il est certifié AWS et Terraform."],
    ["PRO", "**Selim** est certifié.\n- AWS\n- Terraform", "**Selim** est certifié.\n- AWS\n- Terraform"],
    ["PRO", "Voir la section [Projets", "Voir la section [Projets"],
    ["DECALE", "Un plat généreux. Voulez-vous voir ses projets ? Encore.", "Un plat généreux. Voulez-vous voir ses projets ?"],
    ["PRIVE", "Je m'en tiens à son parcours. Écrivez à contact@selim.ovh. Merci.", "Je m'en tiens à son parcours. Écrivez à contact@selim.ovh."],
  ];
  for (const [cat, text, want] of cases) {
    for (let size = 1; size <= 9; size++) assert.equal(run(text, cat, size).out, want, `${cat}, morceaux de ${size}`);
  }
});

test("catégorie connue en cours de route : la limite hors sujet s'applique", () => {
  const f = new AnswerFilter("PRO");
  let out = f.push("Bonne question. ").text;
  f.setCategory("HORS_SUJET");
  for (const part of ["Ce n'est pas mon rayon. ", "Parlons de Selim. ", "Autre phrase."]) {
    const r = f.push(part);
    out += r.text;
    if (r.stop) break;
  }
  assert.equal(out.trim(), "Bonne question. Ce n'est pas mon rayon.");
});
