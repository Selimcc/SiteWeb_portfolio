// Lit le contenu de js/data.js (window.SITE = { ... }) sans eval : petit analyseur d'objets littéraux JS
// (clés sans guillemets, chaînes '...' ou "...", commentaires, virgules finales).

export function parseSiteData(src) {
  const start = src.indexOf("{", src.indexOf("window.SITE"));
  if (start < 0) throw new Error("window.SITE introuvable dans data.js");
  const p = new Parser(src, start);
  return p.value();
}

class Parser {
  constructor(src, pos) {
    this.s = src;
    this.i = pos;
  }

  fail(msg) {
    const line = this.s.slice(0, this.i).split("\n").length;
    throw new Error(`data.js ligne ${line} : ${msg}`);
  }

  ws() {
    const s = this.s;
    for (;;) {
      const c = s[this.i];
      if (c === " " || c === "\n" || c === "\r" || c === "\t") this.i++;
      else if (c === "/" && s[this.i + 1] === "/") {
        const n = s.indexOf("\n", this.i);
        this.i = n < 0 ? s.length : n + 1;
      } else if (c === "/" && s[this.i + 1] === "*") {
        const n = s.indexOf("*/", this.i + 2);
        if (n < 0) this.fail("commentaire non fermé");
        this.i = n + 2;
      } else return;
    }
  }

  value() {
    this.ws();
    const c = this.s[this.i];
    if (c === "{") return this.object();
    if (c === "[") return this.array();
    if (c === '"' || c === "'") return this.string();
    if (c === "-" || (c >= "0" && c <= "9")) return this.number();
    const id = this.ident();
    if (id === "true") return true;
    if (id === "false") return false;
    if (id === "null" || id === "undefined") return null;
    this.fail(`valeur inattendue « ${id || c} »`);
  }

  object() {
    const out = {};
    this.i++;
    for (;;) {
      this.ws();
      if (this.s[this.i] === "}") {
        this.i++;
        return out;
      }
      const c = this.s[this.i];
      const key = c === '"' || c === "'" ? this.string() : this.ident();
      if (!key) this.fail("clé attendue");
      this.ws();
      if (this.s[this.i] !== ":") this.fail("« : » attendu");
      this.i++;
      out[key] = this.value();
      this.ws();
      if (this.s[this.i] === ",") this.i++;
      else if (this.s[this.i] !== "}") this.fail("« , » ou « } » attendu");
    }
  }

  array() {
    const out = [];
    this.i++;
    for (;;) {
      this.ws();
      if (this.s[this.i] === "]") {
        this.i++;
        return out;
      }
      out.push(this.value());
      this.ws();
      if (this.s[this.i] === ",") this.i++;
      else if (this.s[this.i] !== "]") this.fail("« , » ou « ] » attendu");
    }
  }

  string() {
    const q = this.s[this.i++];
    let out = "";
    for (;;) {
      const c = this.s[this.i++];
      if (c === undefined) this.fail("chaîne non fermée");
      if (c === q) return out;
      if (c === "\\") {
        const e = this.s[this.i++];
        if (e === "n") out += "\n";
        else if (e === "t") out += "\t";
        else if (e === "r") out += "\r";
        else if (e === "u") {
          out += String.fromCharCode(parseInt(this.s.slice(this.i, this.i + 4), 16));
          this.i += 4;
        } else out += e;
      } else out += c;
    }
  }

  number() {
    const m = /^-?\d+(\.\d+)?([eE][+-]?\d+)?/.exec(this.s.slice(this.i, this.i + 40));
    if (!m) this.fail("nombre invalide");
    this.i += m[0].length;
    return Number(m[0]);
  }

  ident() {
    const m = /^[A-Za-z_$][\w$]*/.exec(this.s.slice(this.i, this.i + 80));
    if (!m) return "";
    this.i += m[0].length;
    return m[0];
  }
}
