// Tests de la mesure d'audience : npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { SITES, device, isBot, os, parisTime, parseHit, source } from "../src/audience.js";

const CHROME_WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const ANDROID_TAB = "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const ANDROID_PHONE = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";

test("sites autorisés selon l'origine", () => {
  assert.equal(SITES["https://www.selim.ovh"], "portfolio");
  assert.equal(SITES["https://ask.selim.ovh"], "ask");
  assert.equal(SITES["https://evil.example"], undefined);
});

test("robots et outils écartés", () => {
  assert.equal(isBot(""), true);
  assert.equal(isBot("Mozilla/5.0 (compatible; Googlebot/2.1)"), true);
  assert.equal(isBot("HeadlessChrome/131.0"), true);
  assert.equal(isBot("curl/8.5"), true);
  assert.equal(isBot(CHROME_WIN), false);
});

test("type d'appareil et système", () => {
  assert.deepEqual([device(CHROME_WIN), os(CHROME_WIN)], ["desktop", "Windows"]);
  assert.deepEqual([device(IPHONE), os(IPHONE)], ["mobile", "iOS"]);
  assert.deepEqual([device(ANDROID_PHONE), os(ANDROID_PHONE)], ["mobile", "Android"]);
  assert.equal(device(ANDROID_TAB), "tablet");
});

test("provenance lisible", () => {
  assert.equal(source("", "portfolio"), "Direct");
  assert.equal(source("https://www.linkedin.com/feed/", "portfolio"), "LinkedIn");
  assert.equal(source("android-app://com.linkedin.android/", "portfolio"), "LinkedIn");
  assert.equal(source("https://www.google.fr/", "portfolio"), "Google");
  assert.equal(source("https://mail.google.com/", "portfolio"), "Messagerie");
  assert.equal(source("https://www.selim.ovh/#projets", "ask"), "Portfolio");
  assert.equal(source("https://www.selim.ovh/", "portfolio"), "Direct");
  assert.equal(source("https://blog.example.org/post", "portfolio"), "blog.example.org");
});

test("beacon : visite, rubriques et actions filtrées", () => {
  assert.deepEqual(parseHit('{"k":"view","r":"https://lnkd.in/x","p":"projets/shred"}'), {
    kind: "view", referrer: "https://lnkd.in/x", page: "projets/shred", pages: [], events: [],
  });
  const more = parseHit(JSON.stringify({ k: "more", p: ["contact", "contact", "<script>"], e: ["cv", "piratage", "question"] }));
  assert.deepEqual(more.pages, ["contact", "script"]);
  assert.deepEqual(more.events, ["cv", "question"]);
  assert.equal(parseHit("pas du json"), null);
  assert.equal(parseHit('{"k":"autre"}'), null);
  assert.equal(parseHit('{"k":"view"}').page, "accueil");
});

test("journée et heure de Paris", () => {
  assert.deepEqual(parisTime(Date.UTC(2026, 11, 1, 23, 30)), { day: "2026-12-02", hour: "00" });
  assert.deepEqual(parisTime(Date.UTC(2026, 6, 14, 21, 59)), { day: "2026-07-14", hour: "23" });
});
