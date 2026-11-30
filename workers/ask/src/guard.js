// Garde-fous de l'assistant, en plus des quotas :
// 1. modération de la question par Llama Guard 3 (contenus dangereux, haineux, atteintes à la vie privée…) ;
// 2. le modèle commence chaque réponse par une étiquette ([PRO], [DECALE]…) qui dit de quel type de
//    question il s'agit. Le serveur la retire, n'affiche les sources que pour [PRO] et coupe les
//    réponses hors sujet après deux phrases, même si le modèle s'emballe.

export const CATEGORIES = ["PRO", "DECALE", "HORS_SUJET", "PRIVE", "REFUS"];

// Réponse fixe quand la modération bloque la question (aucun appel au modèle de génération).
export const BLOCKED_ANSWER =
  "Je préfère rester sur le parcours professionnel de Selim. Je peux vous présenter ses projets, ses compétences ou sa disponibilité.";

const TAG = /^\s*(\*\*)?\s*\[\s*(PRO|D[EÉ]CAL[EÉ]|HORS[ _-]?SUJET|PRIV[EÉ]|REFUS)\s*\](\*\*)?[ \t]*:?/i;
const STRAY_TAG = /[ \t]?\[\s*(?:PRO|D[EÉ]CAL[EÉ]|HORS[ _-]?SUJET|PRIV[EÉ]|REFUS)\s*\]/gi;
const CITATION = /[ \t]?\[\d{1,2}\]/g; // renvois [1], [2]… vers les fiches du contexte
const TERMINATORS = ".!?…";

export function normalizeTag(raw) {
  const t = String(raw).toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[ -]/g, "_");
  return t === "HORSSUJET" ? "HORS_SUJET" : CATEGORIES.includes(t) ? t : null;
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
  constructor({ offTopicSentences = 2, offTopicWords = 60, offTopicHard = 80, proWords = 150, proHard = 190 } = {}) {
    this.limits = { offTopicSentences, offTopicWords, offTopicHard, proWords, proHard };
    this.head = ""; // début de réponse mis de côté tant que l'étiquette n'est pas lue
    this.cat = null;
    this.tagged = false;
    this.started = false;
    this.sentences = 0;
    this.words = 0;
    this.inWord = false;
    this.pendingEnd = false; // ponctuation finale vue, en attente d'une espace pour clore la phrase
    this.stopped = false;
    this.hold = ""; // début d'étiquette coupé entre deux morceaux, gardé jusqu'au suivant
    this.text = "";
  }

  push(chunk) {
    if (this.stopped || !chunk) return { text: "", stop: this.stopped };
    if (this.cat) return this.emit(chunk);
    this.head += chunk;
    const m = this.head.match(TAG);
    if (m) {
      let rest = this.head.slice(m[0].length);
      // Attendre la suite tant qu'on ne sait pas si l'étiquette est suivie de « ** » ou de « : »
      if (/^[\s*:]*$/.test(rest) && this.head.length < 40) return { text: "", stop: false };
      if (m[1] && !m[3]) rest = rest.replace(/^\*{1,2}/, ""); // étiquette en gras : « **[PRO]** »
      this.cat = normalizeTag(m[2]) || "PRO";
      this.tagged = true;
      return this.emit(rest);
    }
    // Encore en train de lire une étiquette possible ? On attend la suite (40 caractères au plus).
    if (/^\s*\*{0,2}\s*(\[[^\]\n]*)?$/.test(this.head) && this.head.length < 40) return { text: "", stop: false };
    this.cat = "PRO"; // pas d'étiquette : réponse normale
    return this.emit(this.head);
  }

  flush() {
    if (this.stopped) return { text: "", stop: true };
    if (!this.cat) {
      const m = this.head.match(TAG);
      this.cat = (m && normalizeTag(m[2])) || "PRO";
      this.tagged = Boolean(m);
      return this.emit(m ? this.head.slice(m[0].length).replace(/^[\s*:]+/, "") : this.head, true);
    }
    return this.emit("", true);
  }

  emit(chunk, final = false) {
    let text = this.hold + chunk;
    this.hold = "";
    // On garde pour le morceau suivant les espaces finales et un éventuel crochet non refermé,
    // pour retirer proprement une étiquette ou un renvoi [2] coupés en deux.
    const open = text.search(/[ \t]*(\[[^\]]*)?$/);
    if (!final && open >= 0 && text.length - open < 24) {
      this.hold = text.slice(open);
      text = text.slice(0, open);
    }
    text = text.replace(STRAY_TAG, "").replace(CITATION, "");
    if (!this.started) {
      text = text.replace(/^\s+/, "");
      if (!text) return { text: "", stop: false };
      this.started = true;
    }
    const pro = this.cat === "PRO";
    const maxSentences = pro ? Infinity : this.limits.offTopicSentences;
    const softWords = pro ? this.limits.proWords : this.limits.offTopicWords;
    const hardWords = pro ? this.limits.proHard : this.limits.offTopicHard;
    let out = "";
    for (const ch of text) {
      const space = /\s/.test(ch);
      if (this.pendingEnd) {
        this.pendingEnd = false;
        if (space) {
          this.sentences++;
          if (this.sentences >= maxSentences || this.words >= softWords) return this.stop(out);
        }
      }
      if (!space && !this.inWord) this.words++;
      this.inWord = !space;
      if (this.words > hardWords) return this.stop(out.replace(/\s+$/, "") + "…");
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
