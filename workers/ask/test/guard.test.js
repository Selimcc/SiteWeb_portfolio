// Tests des garde-fous (sans Workers AI) : node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { AnswerFilter, readVerdict, normalizeTag } from "../src/guard.js";

// Simule un flux de jetons découpé arbitrairement.
function run(text, size = 3) {
  const f = new AnswerFilter();
  let out = "";
  let stopped = false;
  for (let i = 0; i < text.length && !stopped; i += size) {
    const r = f.push(text.slice(i, i + size));
    out += r.text;
    stopped = r.stop;
  }
  if (!stopped) out += f.flush().text;
  return { out, cat: f.cat, stopped };
}

test("l'étiquette est lue puis retirée", () => {
  const r = run("[PRO]\nSelim est en alternance chez Amerigo Group.");
  assert.equal(r.cat, "PRO");
  assert.equal(r.out, "Selim est en alternance chez Amerigo Group.");
});

test("variantes d'écriture de l'étiquette", () => {
  assert.equal(run("**[HORS SUJET]** La géographie, ce n'est pas mon rayon.").cat, "HORS_SUJET");
  assert.equal(run("[Décalé]\nUn plat généreux.").cat, "DECALE");
  assert.equal(run("[privé] Je m'en tiens à son parcours.").cat, "PRIVE");
  assert.equal(normalizeTag("hors-sujet"), "HORS_SUJET");
});

test("sans étiquette, la réponse passe telle quelle", () => {
  const r = run("Professionnel et rigoureux, Selim travaille dans la data.");
  assert.equal(r.cat, "PRO");
  assert.equal(r.out, "Professionnel et rigoureux, Selim travaille dans la data.");
});

test("hors sujet : coupé après deux phrases", () => {
  const r = run("[HORS_SUJET]\nCe n'est pas mon rayon. Parlons plutôt de Selim ! Voici une recette : 200 g de semoule. Puis…");
  assert.equal(r.out, "Ce n'est pas mon rayon. Parlons plutôt de Selim !");
  assert.ok(r.stopped);
});

test("les points dans une adresse ne coupent pas la phrase", () => {
  const r = run("[PRIVE]\nJe m'en tiens à son parcours. Écrivez à contact@selim.ovh pour le reste. Autre chose.");
  assert.equal(r.out, "Je m'en tiens à son parcours. Écrivez à contact@selim.ovh pour le reste.");
});

test("une liste hors sujet est tronquée", () => {
  const items = Array.from({ length: 40 }, (_, i) => `- ingrédient numéro ${i}`).join("\n");
  const r = run(`[DECALE]\n${items}`);
  assert.ok(r.stopped);
  assert.ok(r.out.split(/\s+/).length <= 81);
});

test("réponse pro longue : arrêt à la fin d'une phrase après ~150 mots", () => {
  const sentence = "Selim a conçu une architecture serverless complète sur AWS avec Terraform. ";
  const r = run(`[PRO]\n${sentence.repeat(30)}`);
  assert.ok(r.stopped);
  assert.ok(r.out.trim().endsWith("."));
  const words = r.out.split(/\s+/).filter(Boolean).length;
  assert.ok(words >= 150 && words <= 165, `mots : ${words}`);
});

test("une étiquette égarée au milieu du texte est effacée", () => {
  assert.equal(run("[PRO] Il est certifié AWS. [PRO] Et Terraform.").out, "Il est certifié AWS. Et Terraform.");
});

test("verdict de Llama Guard, objet ou texte", () => {
  assert.deepEqual(readVerdict({ response: { safe: false, categories: ["S10"] } }), { safe: false, categories: ["S10"] });
  assert.deepEqual(readVerdict({ response: "unsafe\nS7" }), { safe: false, categories: ["S7"] });
  assert.equal(readVerdict({ response: "safe" }).safe, true);
  assert.equal(readVerdict({}).safe, true);
});

test("les renvois [1] vers les fiches sont retirés, un crochet final est conservé", () => {
  assert.equal(run("[PRO]\nIl est certifié AWS [2] et Terraform [3].").out, "Il est certifié AWS et Terraform.");
  assert.equal(run("[PRO]\nVoir la section [Projets").out, "Voir la section [Projets");
});

test("même résultat quel que soit le découpage du flux", () => {
  const cases = [
    ["[PRO]\nIl est certifié AWS [2] et Terraform [3].", "Il est certifié AWS et Terraform.", "PRO"],
    ["**[DECALE]**\nUn plat généreux. Voulez-vous voir ses projets ? Encore.", "Un plat généreux. Voulez-vous voir ses projets ?", "DECALE"],
    ["**[PRIVE]** : Je m'en tiens à son parcours.", "Je m'en tiens à son parcours.", "PRIVE"],
    ["[PRO]\n**Selim** est certifié.", "**Selim** est certifié.", "PRO"],
    ["Selim [PRO] travaille.", "Selim travaille.", "PRO"],
    ["[PRO]\n- AWS\n- Terraform", "- AWS\n- Terraform", "PRO"],
  ];
  for (const [text, want, cat] of cases) {
    for (let size = 1; size <= 9; size++) {
      const f = new AnswerFilter();
      let out = "";
      let stop = false;
      for (let i = 0; i < text.length && !stop; i += size) {
        const r = f.push(text.slice(i, i + size));
        out += r.text;
        stop = r.stop;
      }
      if (!stop) out += f.flush().text;
      assert.equal(out, want, `morceaux de ${size}`);
      assert.equal(f.cat, cat);
    }
  }
});
