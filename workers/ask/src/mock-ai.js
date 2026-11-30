// Faux Workers AI pour les tests en local (MOCK_AI=1) : embeddings par hachage de mots,
// et réponse qui cite les fiches trouvées. Jamais utilisé en production.
const DIM = 256;

function hashVec(text) {
  const v = new Array(DIM).fill(0);
  for (const w of text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").match(/[a-z0-9]{3,}/g) || []) {
    let h = 2166136261;
    for (const c of w) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    v[Math.abs(h) % DIM] += 1;
  }
  return v;
}

export const mockAI = {
  async run(model, input) {
    if (input.text) return { shape: [input.text.length, DIM], data: input.text.map(hashVec) };
    if (model.includes("guard")) {
      const q = input.messages.at(-1).content;
      return { response: /raciste|insulte|haine/i.test(q) ? { safe: false, categories: ["S10"] } : { safe: true, categories: [] } };
    }
    const ctx = input.messages[0].content.split("CONTEXTE :")[1] || "";
    const titles = [...ctx.matchAll(/\[\d+\] ([^.]+)\./g)].map((m) => m[1]).slice(0, 3);
    const q = input.messages.at(-1).content;
    if (!input.stream) return { response: /capitale|recette|météo/i.test(q) ? "HORS_SUJET" : /plat|animal/i.test(q) ? "DECALE" : "PRO" }; // routeur
    const words = `(réponse simulée) Selim a une expérience pertinente. Fiches utilisées : ${titles.join(" ; ")}. Une phrase de trop.`.split(" ");
    const enc = new TextEncoder();
    return new ReadableStream({
      async start(controller) {
        for (const w of words) {
          await new Promise((r) => setTimeout(r, 60)); // rythme d'un vrai modèle, pour voir la file d'attente
          controller.enqueue(enc.encode(`data: ${JSON.stringify({ response: w + " " })}\n\n`));
        }
        controller.enqueue(enc.encode("data: [DONE]\n\n"));
        controller.close();
      },
    });
  },
};
