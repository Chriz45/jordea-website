/* Jordea – Rechner Hebammenhilfevertrag (Wochenbett).
   Dieselbe Logik wie in der App (Abrechnung.swift). Läuft nur im Browser, es werden keine Daten gesendet. */
(function (global) {
  "use strict";

  var MIN_PRO_EINHEIT = 5;
  var FRUEH_BIS_TAG = 10;
  var SPAET_BIS_TAG = 84;
  var KONTINGENT = { frueh: 20, spaet: 16 };
  var KM_OHNE_BEGRUENDUNG = 25;
  var KM_MIT_BEGRUENDUNG = 50;
  var ZIFFER = { hausbesuch: 1, praxis: 2, video: 3, kurzberatung: 4 };

  var BUNDESLAENDER = {
    BW: "Baden-Württemberg", BY: "Bayern", BE: "Berlin", BB: "Brandenburg", HB: "Bremen", HH: "Hamburg",
    HE: "Hessen", MV: "Mecklenburg-Vorpommern", NI: "Niedersachsen", NW: "Nordrhein-Westfalen",
    RP: "Rheinland-Pfalz", SL: "Saarland", SN: "Sachsen", ST: "Sachsen-Anhalt", SH: "Schleswig-Holstein", TH: "Thüringen"
  };

  function tagNr(j, m, t) { return Date.UTC(j, m - 1, t) / 86400000; }

  function ostersonntag(j) {
    var a = j % 19, b = Math.floor(j / 100), c = j % 100, d = Math.floor(b / 4), e = b % 4;
    var f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    var h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    var l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    var monat = Math.floor((h + l - 7 * m + 114) / 31), tag = ((h + l - 7 * m + 114) % 31) + 1;
    return tagNr(j, monat, tag);
  }

  var cache = {};
  /** Gesetzliche Feiertage als Tagnummern (UTC-Tage). 24.12. und 31.12. sind keine Feiertage. */
  function feiertage(j, land) {
    var key = j + land;
    if (cache[key]) return cache[key];
    var o = ostersonntag(j);
    var s = [tagNr(j, 1, 1), o - 2, o + 1, tagNr(j, 5, 1), o + 39, o + 50, tagNr(j, 10, 3), tagNr(j, 12, 25), tagNr(j, 12, 26)];
    function in_(liste) { return liste.indexOf(land) >= 0; }
    if (in_(["BW", "BY", "ST"])) s.push(tagNr(j, 1, 6));
    if (in_(["BE", "MV"])) s.push(tagNr(j, 3, 8));
    if (in_(["BW", "BY", "HE", "NW", "RP", "SL"])) s.push(o + 60);
    if (in_(["SL"])) s.push(tagNr(j, 8, 15));
    if (in_(["TH"])) s.push(tagNr(j, 9, 20));
    if (in_(["BB", "HB", "HH", "MV", "NI", "SN", "ST", "SH", "TH"])) s.push(tagNr(j, 10, 31));
    if (in_(["BW", "BY", "NW", "RP", "SL"])) s.push(tagNr(j, 11, 1));
    if (in_(["SN"])) { // Buß- und Bettag: Mittwoch vor dem 23.11.
      var t = tagNr(j, 11, 22);
      while (new Date(t * 86400000).getUTCDay() !== 3) t--;
      s.push(t);
    }
    cache[key] = s;
    return s;
  }

  /** Zeitpunkt als einfache Wanduhr-Zeit {j,m,t,h,min}; rechnet ohne Zeitzonen. */
  function plusMinuten(z, minuten) {
    var ms = Date.UTC(z.j, z.m - 1, z.t, z.h, z.min) + minuten * 60000;
    var d = new Date(ms);
    return { j: d.getUTCFullYear(), m: d.getUTCMonth() + 1, t: d.getUTCDate(), h: d.getUTCHours(), min: d.getUTCMinutes() };
  }

  function istZuschlagszeit(z, land) {
    var tag = tagNr(z.j, z.m, z.t);
    if (feiertage(z.j, land).indexOf(tag) >= 0) return true;
    var wt = new Date(tag * 86400000).getUTCDay(); // 0 = Sonntag, 6 = Samstag
    if (wt === 0) return true;
    if (wt === 6 && z.h >= 12) return true;
    return z.h >= 21 || z.h < 6;
  }

  function phase(lebenstag) {
    if (!(lebenstag >= 1)) return "ohneGeburt";
    if (lebenstag <= FRUEH_BIS_TAG) return "frueh";
    if (lebenstag <= SPAET_BIS_TAG) return "spaet";
    return "nachWochenbett";
  }

  function position(ph, art, zuschlag) {
    var block = ph === "frueh" ? "301" : "303";
    var z = art === "kurzberatung" ? 0 : (zuschlag ? 1 : 0);
    return block + z + ZIFFER[art];
  }

  function maxEinheitenKontakt(art, ph, lebenstag, erster, kinder) {
    var mehrling = 2 * Math.max(0, kinder - 1);
    if (art === "kurzberatung" || art === "video") return 2;
    if (art === "praxis") return 6;
    if (ph === "frueh") return ((lebenstag <= 3 || erster) ? 24 : 18) + mehrling;
    if (ph === "spaet") return 12 + mehrling;
    return 0;
  }

  function maxEinheitenTag(ph, lebenstag, erster, kinder) {
    var mehrling = 2 * Math.max(0, kinder - 1);
    if (ph === "frueh") return ((lebenstag <= 3 || erster) ? 24 : 18) + mehrling;
    if (ph === "spaet") return 12 + mehrling;
    return 0;
  }

  var BEGRUENDUNGEN = ["Hausgeburt", "Vertretung", "Keine andere Hebamme verfügbar"];

  /**
   * e = {
   *   geburt: {j,m,t}, beginn: {j,m,t,h,min}, minuten, art, land,
   *   kinder, erster (erster Hausbesuch bei dieser Frau),
   *   kontakteHeute (andere Kontakte ohne Telefonat heute vorher), einheitenHeute (davon abgerechnete Einheiten),
   *   kurzHeute (heute schon Telefonat), genutzt (Kontingent vor diesem Kontakt), anordnung (ärztl. Anordnung liegt vor),
   *   km (einfache Strecke), begruendung, tour: {km, frauen} | null,
   *   saetze: {einheit, zuschlag, km} in Cent
   * }
   */
  function berechne(e) {
    var r = { hinweise: [], positionen: [], einheiten: 0, abrechenbar: 0, zuschlagEinheiten: 0,
              centLeistung: 0, centWeg: 0, centMaterial: 0, kmGesamt: 0, kontingent: null, material: null };
    var lt = tagNr(e.beginn.j, e.beginn.m, e.beginn.t) - tagNr(e.geburt.j, e.geburt.m, e.geburt.t) + 1;
    r.lebenstag = lt;
    r.phase = phase(lt);
    r.einheiten = Math.floor(Math.max(0, e.minuten) / MIN_PRO_EINHEIT);
    var kinder = Math.max(1, e.kinder || 1);

    if (r.phase === "ohneGeburt") { r.hinweise.push("Der Kontakt liegt vor der Geburt – das ist keine Wochenbettbetreuung."); return fertig(r); }
    if (r.phase === "nachWochenbett") { r.hinweise.push("Nach der 12. Lebenswoche besteht kein Wochenbett-Anspruch mehr (außer mit ärztlicher Anordnung bzw. Stillberatung)."); return fertig(r); }
    if (!(e.minuten > 0)) { r.hinweise.push("Bitte eine Dauer eingeben."); return fertig(r); }
    if (e.minuten > 240) r.hinweise.push("Dauer über 4 Std. – bitte prüfen.");

    var ph = r.phase, art = e.art;
    var max = KONTINGENT[ph];
    var genutzt = Math.max(0, e.genutzt || 0);
    // Auskunft Hebammenverband: frühes Wochenbett 20 aufsuchende Betreuungen PLUS Telefonate;
    // spätes Wochenbett: Tag nur mit Telefonat zählt als Kontakttag, mit Besuch am selben Tag nur einmal.
    var zaehlt = !(art === "kurzberatung" && ph === "frueh");
    var schonKontaktHeute = (e.kontakteHeute || 0) > 0 || (art !== "kurzberatung" && e.kurzHeute);
    var neu = zaehlt && (ph !== "spaet" || !schonKontaktHeute);
    if (art === "kurzberatung" && ph === "spaet" && (e.kontakteHeute || 0) > 0) neu = false;

    if (neu && genutzt >= max) {
      if (!e.anordnung) {
        r.hinweise.push(ph === "spaet"
          ? "Alle 16 Kontakttage des späten Wochenbetts sind genutzt – weitere nur mit ärztlicher Anordnung."
          : "Alle 20 Kontakte des frühen Wochenbetts sind genutzt – weitere nur mit ärztlicher Anordnung.");
        r.kontingent = { genutzt: genutzt, max: max, phase: ph, zaehlt: zaehlt };
        return fertig(r);
      }
      r.hinweise.push("Zusätzlicher Kontakt aufgrund ärztlicher Anordnung.");
    }

    var tagesKontakte = ph === "frueh" ? 2 : 1;
    if (art === "kurzberatung") {
      if (e.kurzHeute) { r.hinweise.push("Nur eine Kurzberatung pro Tag."); return fertig(r); }
    } else if ((e.kontakteHeute || 0) >= tagesKontakte) {
      r.hinweise.push(ph === "frueh" ? "Im frühen Wochenbett höchstens 2 Kontakte + 1 Telefonat pro Tag." : "Im späten Wochenbett höchstens 1 Kontakt + 1 Telefonat pro Tag.");
      return fertig(r);
    } else if (art === "video" && ph === "frueh" && (e.kontakteHeute || 0) === 0) {
      r.hinweise.push("Video ist im frühen Wochenbett nur als zweiter Kontakt des Tages abrechenbar.");
      return fertig(r);
    }

    var erster = art === "hausbesuch" && ph === "frueh" && !!e.erster;
    var grenze = maxEinheitenKontakt(art, ph, lt, erster, kinder);
    if (art !== "kurzberatung") {
      var tagMax = maxEinheitenTag(ph, lt, erster || !!e.ersterHeute, kinder);
      grenze = Math.min(grenze, Math.max(0, tagMax - Math.max(0, e.einheitenHeute || 0)));
    }
    r.grenzeMinuten = grenze * MIN_PRO_EINHEIT;
    r.abrechenbar = Math.min(r.einheiten, grenze);
    if (r.abrechenbar < r.einheiten) r.hinweise.push(((r.einheiten - r.abrechenbar) * MIN_PRO_EINHEIT) + " Min. liegen über der Höchstzeit und werden nicht vergütet.");
    if (e.minuten % MIN_PRO_EINHEIT !== 0) r.hinweise.push("Nur volle 5-Minuten-Einheiten zählen – " + (e.minuten % MIN_PRO_EINHEIT) + " Min. fallen weg.");
    if (r.abrechenbar === 0) return fertig(r);

    r.kontingent = { genutzt: neu ? genutzt + 1 : genutzt, max: max, phase: ph, zaehlt: zaehlt, neu: neu };

    if (art !== "kurzberatung") {
      for (var i = 0; i < r.abrechenbar; i++) {
        if (istZuschlagszeit(plusMinuten(e.beginn, i * MIN_PRO_EINHEIT), e.land)) r.zuschlagEinheiten++;
      }
    }
    var ohne = r.abrechenbar - r.zuschlagEinheiten;
    if (ohne > 0) r.positionen.push({ nummer: position(ph, art, false), einheiten: ohne, cent: ohne * e.saetze.einheit });
    if (r.zuschlagEinheiten > 0) r.positionen.push({ nummer: position(ph, art, true), einheiten: r.zuschlagEinheiten, cent: r.zuschlagEinheiten * e.saetze.zuschlag });
    r.centLeistung = ohne * e.saetze.einheit + r.zuschlagEinheiten * e.saetze.zuschlag;

    if (art === "hausbesuch") {
      var begruendet = BEGRUENDUNGEN.indexOf(e.begruendung) >= 0;
      if (e.tour && !(e.tour.frauen >= 2)) {
        r.hinweise.push("Für anteiliges Wegegeld mindestens 2 Frauen auf der Fahrt eintragen.");
      } else if (e.tour && e.tour.km > 0) {
        var anteil = e.tour.km / e.tour.frauen;
        if (anteil > 2 * KM_MIT_BEGRUENDUNG) r.hinweise.push("Anteilige Strecke über 100 km – kein Wegegeld.");
        else if (anteil > 2 * KM_OHNE_BEGRUENDUNG && !begruendet) r.hinweise.push("Anteilige Strecke über 50 km – nur mit Begründung (Hausgeburt, Vertretung, keine andere Hebamme).");
        else {
          r.kmGesamt = anteil;
          r.centWeg = Math.round(anteil * e.saetze.km);
          r.positionen.push({ nummer: "50200", einheiten: 0, cent: r.centWeg, km: anteil, frauen: e.tour.frauen });
        }
      } else if (!e.tour && e.km > 0) {
        if (e.km > KM_MIT_BEGRUENDUNG) r.hinweise.push("Einfache Strecke über 50 km – kein Wegegeld.");
        else if (e.km > KM_OHNE_BEGRUENDUNG && !begruendet) r.hinweise.push("Einfache Strecke über 25 km – nur mit Begründung (Hausgeburt, Vertretung, keine andere Hebamme).");
        else {
          r.kmGesamt = e.km * 2;
          r.centWeg = Math.round(r.kmGesamt * e.saetze.km);
          r.positionen.push({ nummer: "50100", einheiten: 0, cent: r.centWeg, km: r.kmGesamt });
        }
      }
      // Materialpauschale beim ersten Hausbesuch in jeder Phase (Swift: materialpauschale), 120 Min. nur früh
      if (e.erster) {
        r.material = lt <= 5 ? "61200" : "61300";
        var cm = r.material === "61200" ? 3517 : 2179;
        r.positionen.push({ nummer: r.material, einheiten: 0, cent: cm, material: true });
        r.centMaterial = cm;
      }
    }
    r.frist = { j: e.beginn.j + 1, m: 6, t: 30 };
    return fertig(r);
  }

  function fertig(r) { r.centGesamt = r.centLeistung + r.centWeg + (r.centMaterial || 0); return r; }

  var api = { berechne: berechne, feiertage: feiertage, ostersonntag: ostersonntag, tagNr: tagNr,
              istZuschlagszeit: istZuschlagszeit, BUNDESLAENDER: BUNDESLAENDER, BEGRUENDUNGEN: BEGRUENDUNGEN };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else global.HHV = api;
})(this);
