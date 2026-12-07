// Kalender: alle koersen van het seizoen, per periode, met wanneer je transfers kunt doen.
import { factorVoor, isMonument, periodeVan, vandaagISO } from "./spel.js";
import { laatsteUitslagen } from "./uitslagen.js";

const $ = (id) => document.getElementById(id);

function kort(iso) {
  return new Date(iso).toLocaleDateString("nl-BE", { day: "numeric", month: "short" });
}

function lang(iso) {
  return new Date(iso).toLocaleDateString("nl-BE", { weekday: "long", day: "numeric", month: "long" });
}

// Gewone vorm van een koersnaam, om dezelfde koers in twee seizoenen te herkennen.
const sleutel = (naam) => naam.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/\b(het|de|la|le|el|il)\b/g, "").replace(/[^a-z0-9]/g, "");

function plusDagen(iso, n) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Koersen van vorig seizoen die CQ nog niet op de nieuwe kalender heeft, met een geschatte datum:
// dezelfde weekdag een jaar later (52 weken). Enkel na de laatste koers die CQ al wel heeft,
// zodat een geschrapte of verplaatste koers niet blijft hangen. Staat de koers er echt, dan valt
// de schatting vanzelf weg.
export function voorlopigeKoersen(staat) {
  const echt = staat.kalender?.koersen || [];
  const vorig = staat.kalenderVorig || [];
  if (!vorig.length) return [];
  const bekend = new Set(echt.map((k) => sleutel(k.naam)));
  const laatste = echt.reduce((max, k) => (k.start > max ? k.start : max), "");
  return vorig
    .filter((k) => !bekend.has(sleutel(k.naam)))
    .map((k) => ({ ...k, start: plusDagen(k.start, 364), eind: plusDagen(k.eind, 364), voorlopig: true, cq_raceid: `vorig-${k.cq_raceid}` }))
    .filter((k) => k.start > laatste && k.start <= staat.inst.seizoen_einde);
}

export function tekenKalender({ staat, maak, pt }) {
  const { inst } = staat;
  const vandaag = vandaagISO();
  const periodes = [...inst.periodes].sort((a, b) => a.nr - b.nr);
  const voorlopig = voorlopigeKoersen(staat);
  const koersen = [...(staat.kalender?.koersen || []), ...voorlopig].sort((a, b) => a.start.localeCompare(b.start) || a.naam.localeCompare(b.naam));
  const metUitslag = new Set(staat.koersen.koersen.filter((k) => !k.geannuleerd).map((k) => k.cq_raceid));
  const geschrapt = new Set(staat.koersen.koersen.filter((k) => k.geannuleerd).map((k) => k.cq_raceid));
  const vak = $("kalender-lijst");
  $("kalender-uitslagen").replaceChildren(laatsteUitslagen({ staat, maak, pt }));

  if (!koersen.length) {
    vak.replaceChildren(maak("p", { tekst: `CQ heeft de kalender van ${inst.seizoen} nog niet gepubliceerd. Hij verschijnt hier vanzelf zodra hij er is.` }));
  } else {
    vak.replaceChildren();
  }
  if (voorlopig.length) {
    vak.append(maak("p", { klasse: "melding kalender-voorlopig", tekst:
      `De koersen met een ± zijn voorlopig: CQ heeft hun datum voor ${inst.seizoen} nog niet gepubliceerd. ` +
      `We schatten ze op dezelfde weekdag als in ${inst.seizoen - 1}. Zodra CQ de echte datum heeft, komt die er vanzelf in de plaats.` }));
  }

  const factor = (k) => factorVoor(k, inst);
  const monument = (k) => k.soort === "eendags" && isMonument(k.naam, inst);
  const rij = (k) => {
    const periodeEind = periodeVan(k.eind, inst);
    const periodeStart = periodeVan(k.start, inst);
    const status = k.voorlopig ? "Datum nog niet zeker"
      : geschrapt.has(k.cq_raceid) ? "Geschrapt"
      : metUitslag.has(k.cq_raceid) ? "Uitslag binnen"
      : k.start <= vandaag && k.eind >= vandaag ? "Bezig"
      : k.eind < vandaag ? "Wacht op uitslag" : "";
    const opmerking = periodeStart && periodeEind && periodeStart.nr !== periodeEind.nr
      ? `Loopt door in periode ${periodeEind.nr}, maar telt volledig in periode ${periodeStart.nr}: de ploeg bij de eerste rit geldt voor de hele koers.` : "";
    const datum = k.start === k.eind ? kort(k.start) : `${kort(k.start)} – ${kort(k.eind)}`;
    return maak("li", {
      klasse: `koers ${k.eind < vandaag ? "voorbij" : ""} ${k.voorlopig ? "voorlopig" : ""}`,
      ...(k.voorlopig ? { title: `Voorlopige datum, geschat op basis van ${inst.seizoen - 1}` } : {}),
    }, [
      maak("span", { klasse: "koers-datum", tekst: k.voorlopig ? `± ${datum}` : datum }),
      maak("span", { klasse: "koers-naam" }, [
        maak("span", { tekst: k.naam }),
        ...(opmerking ? [maak("span", { klasse: "klein", tekst: opmerking })] : []),
      ]),
      maak("span", {
        klasse: `badge ${k.is_grote_ronde ? "gt" : monument(k) ? "mon" : k.klasse.toLowerCase()}`,
        tekst: `${k.is_grote_ronde ? "Grote ronde" : monument(k) ? "Monument" : k.klasse === "WT" ? "WorldTour" : "ProSeries"} ×${pt(factor(k))}`,
      }),
      maak("span", { klasse: "koers-status", tekst: status }),
    ]);
  };

  // Voor periode 1: tot wanneer je je ploeg kiest.
  if (periodes.length) {
    vak.append(maak("div", { klasse: "transfermoment" }, [
      maak("strong", { tekst: "Ploeg kiezen" }),
      maak("span", { tekst: `Stel je ploeg vrij samen tot ${lang(periodes[0].start)}. Daarna ligt ze vast tot de eerste transferperiode.` }),
    ]));
  }

  for (const p of periodes) {
    const bezig = p.start <= vandaag && vandaag <= p.eind;
    const inPeriode = koersen.filter((k) => k.start >= p.start && k.start <= p.eind);
    vak.append(maak("section", { klasse: `periode-blok ${bezig ? "bezig" : ""}` }, [
      maak("h3", {}, [
        maak("span", { tekst: `Periode ${p.nr}` }),
        maak("span", { klasse: "klein", tekst: `${kort(p.start)} – ${kort(p.eind)}${bezig ? " · nu bezig" : ""}` }),
      ]),
      inPeriode.length
        ? maak("ul", { klasse: "koersen" }, inPeriode.map(rij))
        : maak("p", { klasse: "klein", tekst: "Geen WorldTour- of ProSeries-koersen." }),
    ]));
    // De transferperiode op het einde van deze periode bepaalt de ploeg voor de volgende.
    const tp = inst.transferperiodes.find((t) => t.nr === p.nr);
    if (tp) {
      const open = tp.open <= vandaag && vandaag <= tp.sluit;
      vak.append(maak("div", { klasse: `transfermoment${open ? " open" : ""}` }, [
        maak("strong", { tekst: `Transferperiode ${tp.nr}: ${lang(tp.open)} tot en met ${lang(tp.sluit)}${open ? " · nu open" : ""}` }),
        maak("span", {
          tekst: `Laatste kans voor je transfers voor periode ${tp.nr + 1} (maximaal ${inst.max_transfers}). Je kunt ze ook al eerder plannen. ` +
            `Wie je verkoopt, rijdt nog voor je tot en met ${kort(p.eind)}, en ook in een rittenkoers die in periode ${p.nr} begon.`,
        }),
      ]));
    }
  }

  const buiten = koersen.filter((k) => !periodeVan(k.start, inst));
  if (buiten.length) {
    vak.append(maak("section", { klasse: "periode-blok buiten" }, [
      maak("h3", { tekst: "Buiten de periodes (telt niet mee)" }),
      maak("ul", { klasse: "koersen" }, buiten.map(rij)),
    ]));
  }
}
