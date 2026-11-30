// Garde-fous de l'assistant, en plus des quotas :
// 1. Llama Guard 3 modère la question (contenus dangereux, haineux, atteintes à la vie privée…) ;
// 2. un appel de routage classe la question (professionnelle, décalée, hors sujet, privée, refus)
//    pendant que la réponse s'écrit : il décide des sources affichées et des limites de longueur ;
// 3. le texte généré passe dans un filtre : renvois [1] retirés, réponses hors sujet coupées
//    après deux phrases, longueur plafonnée même si le modèle s'emballe.

export const CATEGORIES = ["PRO", "DECALE", "HORS_SUJET", "PRIVE", "REFUS"];

// Réponse fixe quand la modération bloque la question (aucun appel au modèle de génération).
export const BLOCKED_ANSWER =
  "Je préfère rester sur le parcours professionnel de Selim. Je peux vous présenter ses projets, ses compétences ou sa disponibilité.";

const CITATION = /[ \t]?\[\d{1,2}\]/g; // renvois [1], [2]… vers les fiches du contexte
const TERMINATORS = ".!?…";

// Lit la catégorie renvoyée par le routeur (« PRO », « hors sujet », « Décalé. »…). PRO par défaut.
export function parseCategory(text) {
  const t = String(text ?? "").toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[ -]/g, "_");
  return CATEGORIES.find((c) => t.includes(c)) || (t.includes("HORSSUJET") ? "HORS_SUJET" : "PRO");
}

// Interprète le verdict de Llama Guard 3 (objet { safe, categories } ou texte « safe » / « unsafe\nS10 »).
export function readVerdict(res) {
  const r = res?.response;
  if (r && typeof r === "object") return { safe: r.safe !== false, categories: Array.isArray(r.categories) ? r.categories : [] };
  const text = String(r ?? "").trim().toLowerCase();
  if (text.startsWith("unsafe")) return { safe: false, categories: text.split(/[\s,]+/).slice(1).filter(Boolean).map((c) => c.toUpperCase()) };
  return { safe: true, categories: [] };
}

// Filtre appliqué au flux de texte du modèle, morceau par morceau.
// push() et flush() renvoient { text, stop } : le texte à transmettre au visiteur, et stop = true
// quand la réponse doit s'arrêter là (le flux du modèle est alors interrompu).
export class AnswerFilter {
  constructor(cat = "PRO", { offTopicSentences = 2, offTopicWords = 60, offTopicHard = 80, proWords = 150, proHard = 190 } = {}) {
    this.limits = { offTopicSentences, offTopicWords, offTopicHard, proWords, proHard };
    this.setCategory(cat);
    this.started = false;
    this.sentences = 0;
    this.words = 0;
    this.inWord = false;
    this.pendingEnd = false; // ponctuation finale vue, en attente d'une espace pour clore la phrase
    this.stopped = false;
    this.hold = ""; // fin de morceau gardée pour le suivant (espaces, renvoi [2] coupé en deux)
    this.text = "";
  }

  // La catégorie peut arriver en cours de route (le routage tourne en parallèle de la génération) :
  // les limites s'appliquent dès qu'elle est connue.
  setCategory(cat) {
    const pro = cat === "PRO";
    this.cat = cat;
    this.maxSentences = pro ? Infinity : this.limits.offTopicSentences;
    this.softWords = pro ? this.limits.proWords : this.limits.offTopicWords;
    this.hardWords = pro ? this.limits.proHard : this.limits.offTopicHard;
  }

  push(chunk) {
    if (this.stopped) return { text: "", stop: true };
    return this.emit(chunk || "", false);
  }

  flush() {
    if (this.stopped) return { text: "", stop: true };
    return this.emit("", true);
  }

  emit(chunk, final) {
    let text = this.hold + chunk;
    this.hold = "";
    const open = text.search(/[ \t]*(\[[^\]]*)?$/);
    if (!final && open >= 0 && text.length - open < 24) {
      this.hold = text.slice(open);
      text = text.slice(0, open);
    }
    text = text.replace(CITATION, "");
    if (!this.started) {
      text = text.replace(/^\s+/, "");
      if (!text) return { text: "", stop: false };
      this.started = true;
    }
    let out = "";
    for (const ch of text) {
      const space = /\s/.test(ch);
      if (this.pendingEnd) {
        this.pendingEnd = false;
        if (space) {
          this.sentences++;
          if (this.sentences >= this.maxSentences || this.words >= this.softWords) return this.stop(out);
        }
      }
      if (!space && !this.inWord) this.words++;
      this.inWord = !space;
      if (this.words > this.hardWords) return this.stop(out.replace(/\s+$/, "") + "…");
      out += ch;
      if (TERMINATORS.includes(ch)) this.pendingEnd = true;
    }
    this.text += out;
    return { text: out, stop: false };
  }

  stop(out) {
    this.stopped = true;
    this.text += out;
    return { text: out, stop: true };
  }
}
