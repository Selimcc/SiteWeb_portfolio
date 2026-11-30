// File d'attente des réponses. Toutes les questions passent par le même Durable Object : il laisse
// générer au plus `slots` réponses à la fois ; les suivantes attendent leur tour dans l'ordre
// d'arrivée (au plus `size` en attente, `wait` ms chacune) et connaissent leur position.
export class Gate {
  #active = 0;
  #queue = [];

  constructor({ slots = 4, size = 8, wait = 25000 } = {}) {
    this.slots = Math.max(1, slots);
    this.size = Math.max(0, size);
    this.wait = wait;
  }

  get active() {
    return this.#active;
  }

  get waiting() {
    return this.#queue.length;
  }

  // Renvoie une fonction qui libère la place, ou null : file pleine, attente trop longue ou visiteur
  // parti (signal annulé). onWait(position) est appelée à chaque changement de position (1 = suivant).
  enter(onWait, signal) {
    if (signal?.aborted) return Promise.resolve(null);
    if (this.#active < this.slots && !this.#queue.length) return Promise.resolve(this.#take());
    if (this.#queue.length >= this.size) return Promise.resolve(null);
    return new Promise((resolve) => {
      const entry = { onWait, position: 0 };
      const leave = () => this.#leave(entry);
      const timer = setTimeout(leave, this.wait);
      signal?.addEventListener("abort", leave, { once: true });
      entry.settle = (value) => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", leave);
        resolve(value);
      };
      this.#queue.push(entry);
      this.#announce();
    });
  }

  #take() {
    this.#active++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.#active--;
      while (this.#active < this.slots && this.#queue.length) this.#queue.shift().settle(this.#take());
      this.#announce();
    };
  }

  #leave(entry) {
    const i = this.#queue.indexOf(entry);
    if (i < 0) return;
    this.#queue.splice(i, 1);
    entry.settle(null);
    this.#announce();
  }

  #announce() {
    this.#queue.forEach((entry, i) => {
      if (entry.position === i + 1) return;
      entry.position = i + 1;
      try {
        Promise.resolve(entry.onWait?.(i + 1)).catch(() => {});
      } catch {
        /* visiteur parti : le signal le sortira de la file */
      }
    });
  }
}
