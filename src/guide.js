// Guide (Buch in der Werkzeugleiste): erklaert das ganze Spiel, nach Kategorien, je Eintrag ein Bild.
// Bild: 'r:raum[:stufe]' = echter Raum, 'f:zeichen[:stufe]' = echtes Moebel, 'i:icon' = Pixel-Icon.
// Neue Features bekommen hier immer einen Eintrag.
import { snapshot } from './office.js';
import { compose, place } from './build.js';
import { icon } from './icons.js';
import { propImage } from './props.js';
import { Player } from './player.js';
import { drawCrab, makeCrab } from './crab.js';
import { drawCaptain, makeCaptain } from './captain.js';
import { drawStill, makeStill } from './stilllife.js';
import { Bacteria } from './bacteria.js';
import { toScreen } from './iso.js';
import { UNLOCK, unlocked } from './company.js';

export const GUIDE = {
  'Grundlagen': [
    ['Ziel des Spiels', 'i:portal', 'Du leitest ein Institut, das die Backrooms erforscht. Halte das Geld im Plus, erledige die Forschungsaufträge und erforsche die Backrooms. Es gibt keine Fristen und kein Game Over durch Abmahnungen.'],
    ['Spielstart', 'i:hire', 'Du fängst mit drei Leuten an: Verwaltung, Techniker und Hausmeister. Forscher (XP, Forschungsprojekte) und Erkunder (Expeditionen) stellst du selbst ein, sobald du sie brauchst.'],
    ['Ein Arbeitstag', 'i:uhr', 'Ein Tag geht von 08:00 bis 18:00 (etwa 4 Minuten). Danach kommt der Tagesbericht: Gehälter und Strom werden bezahlt, das Spiel speichert automatisch.'],
    ['Geld', 'i:geld', 'Einnahmen: vor allem Forschungsaufträge (Feld-Tasks, 300 $ und mehr, jede Spur mehr), dazu Verwaltung im Büro (1 $/s). Ausgaben: Gehälter (pro Person und Tag), Strom, Vorräte, Bauen, Einstellen.'],
    ['Institut-Level und XP', 'i:forscher', 'XP (Forschung) gibt es vor allem für Forschungsaufträge (Feld-Tasks plus ausgewertete Mappe), dazu für Bänder und Protokolle und von Forschern im Labor. Jedes Level bringt 1 Skillpunkt.'],
    ['Forschungsaufträge', 'i:stempel', 'Der Forscher schickt Aufträge als Blatt auf den Schreibtisch: unterschreiben und stempeln = annehmen. Erst dann ist der Ort in den Backrooms mit einem Auge markiert. Keine Frist – ist ein Auftrag (samt Auswertungs-Mappe) fertig, kommt der nächste. Erledigt = Belohnung zur Wahl am Tagesende.'],
    ['Zufriedenheit', 'i:motiviert', 'Wie gut es dem Personal geht. Ab 75 % arbeiten alle schneller, unter 40 % langsamer, unter 25 % kündigt am Feierabend jemand.'],
    ['Vorräte', 'i:hunger', 'Oben mit „+“ nachkaufen. Snackautomat und Wasserspender haben je 6 Portionen. Der Hausmeister füllt sie aus den Vorräten auf (1 Vorrat pro Portion). Ist alles leer und kein Hausmeister da, füllen die Leute selbst nach – das dauert länger.'],
    ['Geschwindigkeit', 'i:fast', 'Oben rechts: Pause (Leertaste), normal, schnell, sehr schnell.'],
    ['Speichern und Laden', 'i:save', 'Drei Spielstände im Menü (Esc). Im Titelbild zeigt „Weiterspielen“ alle Spielstände zur Auswahl (der zuletzt gespielte ist markiert). Gespeichert wird automatisch zu jedem Tagesbeginn, nach jedem Bauen/Aufwerten, nach jeder Bauplan- oder Möbel-Aktion, alle 20 Sekunden und beim Schließen der Seite; im Menü auch von Hand.'],
    ['Steuerung', 'i:menu', 'WASD = Kamera, Mausrad = Zoom, Pfeiltasten ←/→ = nächste/vorige Person wählen, Klick auf Person = auswählen, Klick auf Boden = hingehen, Esc = Fenster schließen, M = Weltkarte, N = Musik.'],
  ],
  'Personal': [
    ['Personal-Leiste', 'i:hire', 'Unten in der Mitte siehst du alle Leute als Porträt. Der Rand zeigt den schlimmsten Zustand (grün gut, gelb/orange/rot schlecht), das kleine Bild was sie gerade tun.'],
    ['Personenfenster', 'i:eye', 'Klick auf eine Person öffnet ihr Fenster: Name (umbenennbar), Bedürfnisse, Zustände und Aktionen. „Details“ zeigt Auftrag, Eigenschaft und Leistung. ✕ schließt.'],
    ['Forscher', 'i:forscher', 'Beruf „Forschen“: an Laborbank und Mikroskop, bringt Institut-XP (1 XP pro 30 s, über dem Kopf +1 XP). Manchmal kippt etwas um und es entsteht eine Pfütze. Macht außerdem Forschungsprojekte.'],
    ['Verwaltung', 'i:verwaltung', 'Beruf „Verwalten“: am Schreibtisch im Büro, 1 $ pro Sekunde (über dem Kopf +1 $), je Raum-Stufe +25 %. Geht der Computer kaputt, steht sie auf und sucht sich einen anderen.'],
    ['Techniker', 'i:techniker', 'Beruf „Rundgang“: geht alle Computer und Schaltschränke der Etage ab und prüft jeden 7 Sekunden (✓ geprüft). Geprüftes kann 45 Sekunden lang nicht kaputtgehen. Senkt die Stromrechnung. Auftrag „Reparieren“: kaputte Geräte reparieren.'],
    ['Erkunder', 'i:erkunder', 'Beruf „Training“: im Ausrüstungsraum mit der Ausrüstung trainieren. Baut Stress ab und gibt 5 Minuten „Trainiert“ (halber Stress, auch in den Backrooms). Vertreibt Wesen und geht auf Expedition.'],
    ['Hausmeister', 'i:hausmeister', 'Hat keinen Beruf. Aufträge „Putzen“ (Pfützen und Blut) und „Vorräte auffüllen“ (Automaten und Wasserspender); hat er nichts zu tun, macht er das andere. Wirft außerdem Tote in einen freien Müllcontainer.'],
    ['Einstellen', 'i:hire', 'Fenster „Personal“: Stelle ausschreiben. Die Bewerbung landet auf dem Schreibtisch – prüfen (Ausweis passt zum Lebenslauf?) und stempeln.'],
    ['Bedürfnisse', 'i:energie', 'Energie, Hunger, Durst und Ruhe sinken mit der Zeit. Unter 40 % arbeitet die Person schlechter. Bleibt Hunger, Durst oder Energie leer, stirbt sie nach einer Minute.'],
    ['Feste Pausen', 'i:erholt', 'Im Fenster Aufträge stellst du die Pausen pro Tag ein. Zu den Uhrzeiten gehen alle essen, trinken und ausruhen. Der Tipp zeigt, wie viele Pausen dein Personal braucht.'],
    ['Eigenschaften', 'i:motiviert', 'Jede Person hat eine Eigenschaft (z. B. Gelassen) mit Vorteilen (grün ▲) und Nachteilen (rot ▼).'],
    ['Erfahrungsstufe', 'i:thermo', 'Die Erfahrungsstufe steigt beim Arbeiten. Jede Stufe macht die Person 10 % schneller.'],
    ['Zustände', 'i:stress', 'Symbole wie Gestresst, Hungrig, Motiviert, Erholt. Sie heben oder senken die Leistung. Maus darüber erklärt sie.'],
    ['Tod', 'i:verletzt', 'Tote liegen in einer Blutlache und beunruhigen alle. Der Hausmeister wirft sie in einen Müllcontainer im Müllraum. In den Backrooms Gestorbene bleiben dort liegen.'],
  ],
  'Aufträge & Arbeit': [
    ['Fenster Aufträge', 'i:wait', 'Öffnet sich über der Personal-Leiste. Links eine Person wählen, rechts ihren einen Auftrag anklicken – sie macht dann nur noch das.'],
    ['Aufträge in den Backrooms', 'i:wait', 'In den Backrooms gibt es nur den Knopf Aufträge, mit drei Aufträgen je Erkunder: Auf Befehle warten (macht nichts von selbst), Erkunden (geht zu unbekannten Stellen und durch Ausgänge weiter) und Nach Hause finden (sucht grob den Weg zum Portal-Eingang, startet zum Feierabend von selbst). Ein eigener Klick-Befehl stellt ihn auf warten.'],
    ['Beruf', 'i:verwaltung', 'Die normale Arbeit der Rolle, je Rolle mit eigenem Namen: Forschen (XP), Verwalten (Geld), Rundgang (sichert Geräte), Training (weniger Stress). Der Hausmeister hat keinen.'],
    ['Störungen', 'i:techniker', 'Computer und Schaltschränke gehen manchmal kaputt, auch während jemand daran arbeitet. Kaputtes ist gesperrt, bis es repariert ist. Vom Techniker Geprüftes ist 45 Sekunden sicher.'],
    ['Reparieren', 'i:techniker', 'Techniker gehen zu kaputten Geräten (blinken rot). Klick auf das Gerät schickt sofort den nächsten Techniker.'],
    ['Sondereinsätze', 'i:stempel', 'Helle Karten (Expedition, Forschungsprojekt, Leichen) brauchen erst einen Antrag, den du am Schreibtisch stempelst.'],
    ['Putzen, Auffüllen, Leichen', 'i:hausmeister', 'Hausmeister-Aufträge: Pfützen und Blut wegwischen, Automaten und Wasserspender auffüllen, Tote wegbringen.'],
  ],
  'Räume': [
    ['Büro', 'r:buero', 'Schreibtische für die Verwaltung. Bringt Geld.'],
    ['Labor', 'r:labor', 'Laborbänke für Forscher: Forschung und Messreihen.'],
    ['Technikraum', 'r:technik', 'Schaltschränke liefern Strom. Der Techniker prüft sie auf seinem Rundgang mit.'],
    ['Ausrüstung', 'r:umkleide', 'Schutzanzüge für Expeditionen: je 2 Anzugständer eine Expedition pro Tag.'],
    ['Pausenraum', 'r:pause', 'Snackautomat (Hunger), Wasserspender (Durst), Tisch und Fernseher mit Stühlen (Ruhe).'],
    ['Ruheraum', 'r:ruhe', 'Feldbetten: Energie füllt sich schneller.'],
    ['Lager', 'r:lager', 'Regale: Hier kommt gekaufte Ausrüstung an. Ohne Lager (oder wenn es voll ist) steht die Lieferung vor der Treppenhaustür im Erdgeschoss.'],
    ['Müllraum', 'r:muell', 'Mülltonnen, Container und Müllsäcke. Der Hausmeister arbeitet hier. Ohne Müllraum mit freiem Container bleiben Tote liegen.'],
    ['Flur', 'r:flur', 'Verbindet Räume. Jeder Raum braucht einen Flur daneben.'],
    ['Portalraum', 'i:portal', 'Das Portal in die Backrooms. Klick öffnet und schließt es. Offen macht es alle unruhig, ab Tag 3 kommen Wesen herein.'],
    ['Zweite Etage', 'i:floor', 'Über das Treppenhaus mehr Platz zum Bauen. Personen schickst du im Personenfenster per „Treppe“ hoch.'],
  ],
  'Bauen & Aufwerten': [
    ['Räume bauen', 'i:build', 'Fenster Bauen: Raum wählen, dann einen grün umrandeten Platz neben einem Flur anklicken. Mehr Räume = mehr Arbeitsplätze.'],
    ['Große Räume', 'r:labor', 'Gleiche Räume nebeneinander werden ein großer Raum (keine Wand dazwischen). Das gibt nur mehr Platz und Arbeitsplätze, keinen Bonus.'],
    ['Aufwerten Stufe 1', 'r:buero:1', 'Neue Räume sind alt und billig eingerichtet: Holztische, Kisten, alte Monitore.'],
    ['Aufwerten Stufe 2', 'r:buero:2', 'Normale Einrichtung. +25 % Arbeit bzw. schnellere Erholung.'],
    ['Aufwerten Stufe 3', 'r:buero:3', 'Moderne Einrichtung. Nochmal +25 %.'],
    ['Abreißen', 'i:abriss', 'Gibt die Hälfte zurück. Portalraum und Treppenhaus bleiben.'],
  ],
  'Möbel & Geräte': [
    ['Schreibtisch', 'f:d', 'Arbeitsplatz der Verwaltung. Der PC geht an, wenn jemand arbeitet.'],
    ['Laborbank', 'f:b', 'Arbeitsplatz der Forscher.'],
    ['Schaltschrank', 'f:e', 'Liefert Strom für die Etage. Kann kaputtgehen.'],
    ['Bandlaufwerk', 'f:q', 'Technik-Arbeitsplatz.'],
    ['Anzugständer', 'f:s', 'Schutzanzüge für die Expedition.'],
    ['Lagerregal', 'f:h', 'Hier stellt die Lieferung gekaufte Ausrüstung ab.'],
    ['Snackautomat', 'f:a', 'Füllt Hunger, 6 Portionen. Nur im Institut – Automaten und Wasserspender in den Backrooms sind leer. Der Hausmeister füllt aus den Vorräten auf.'],
    ['Wasserspender', 'f:w', 'Füllt Durst, 6 Portionen (Maus darüber zeigt, wie viele noch). Beim Trinken entstehen manchmal Pfützen.'],
    ['Tisch mit Stuhl', 'f:r', 'Zum Ausruhen setzt man sich auf den Stuhl daneben.'],
    ['Fernseher', 'f:v', 'Ausruhen vor dem Fernseher, auf dem Stuhl davor.'],
    ['Feldbett', 'f:y', 'Schlafen füllt Energie.'],
    ['Mülleimer', 'f:u', 'Deko im Müllraum.'],
    ['Müllcontainer', 'f:g', 'Fasst eine Leiche. Danach steht er offen und blutig da und ist voll – erst am nächsten Morgen ist er wieder leer. Mehr Container = mehr Tote pro Tag.'],
    ['Pflanze', 'f:f', 'Deko.'],
  ],
  'Schreibtisch': [
    ['Schreibtisch', 'i:verwaltung', 'Dein Papierkram. Der Knopf blinkt, wenn etwas wartet. Neues kommt im EINGANG an (Stapel = was noch offen ist), Erledigtes wandert in den AUSGANG (Stapel = heute geschafft). Lampe an/aus per Klick, die Uhr zeigt die Institutszeit, die Kaffeetasse hat 4 Schluck und ist morgens wieder voll.'],
    ['Bewerbungen', 'i:hire', 'Lebenslauf lesen. Einstellen: unterschreiben, stempeln, dann den Institutsausweis gleichmäßig durch den Laminator ziehen (zu schnell = Luftblasen, glatt = +5 XP). Ablehnen: wegwerfen.'],
    ['Stift & Unterschrift', 'i:stift', 'Werkzeuge anklicken = anheben, sie folgen dann der Maus. Stift: gedrückt halten und im Unterschriftsfeld unten schreiben. Stempel: Klick aufs Papier – geht erst, wenn unterschrieben ist. Zurücklegen: ganz nach links bringen und klicken.'],
    ['Anträge', 'i:stempel', 'Durchschlag-Formular: unterschreiben, stempeln, dann den gelben Durchschlag unten nach unten abreißen – erst dann darf die Person den Sondereinsatz machen. Expeditionen haben einen eigenen Antrag in vier Mappen (siehe Expedition starten).'],
    ['Fotos (Handkamera)', 'i:handkamera', 'Abzug ansehen: Lebensform im Bild = „wichtig“, sonst „unwichtig“ ankreuzen. Unterschreiben, stempeln. Richtig eingestuft = +10 XP.'],
    ['Videos (Handkamera)', 'i:handkamera', 'Mit ◀◀ ▶❚❚ ▶▶ oder der Leiste durchsehen. Lebensform gesehen = genau dort „Markieren“ (einmal). Nichts zu sehen = nichts markieren. Unterschreiben, stempeln. Richtig = +10 XP.'],
    ['Dunkelkammer', 'i:kamera', 'Feld-Fotos entwickeln: Papier im Entwickler gedrückt halten, bis das Bild kräftig ist (zu kurz = blass, zu lang = schwarz), dann Fixierbad. Die Gestalt einkreisen, unterschreiben, stempeln.'],
    ['Belegmaterial', 'i:handkamera', 'Fotos und Videosekunden mit der Lebensform bringen nach der Rückkehr einmal pro Expedition eine Prämie in Geld und XP – je mehr zu sehen ist, desto mehr (bis 200 $). Die Kamera hat pro Expedition nur begrenzten Akku und Speicher: sparsam filmen.'],
    ['Fax der Leitung', 'i:eye', 'Kommt jeden Morgen: druckt Zeile für Zeile aus dem Gerät (Kontostand, Hinweise – manchmal etwas, das nicht von der Leitung stammt). Fertig gedruckt den Streifen nach unten abreißen, dann unterschreiben und „GELESEN“ stempeln = +5 XP. Wegwerfen kostet nichts.'],
    ['Messreihe', 'i:thermo', 'Messschreiber: „Papier ab“ drücken, das Papier läuft unter der Feder durch. Die Feder mit der Maus auf der grauen Messlinie halten – auch beim plötzlichen Ausschlag. Je genauer, desto mehr XP (4–24). Unterschreiben, stempeln.'],
    ['Todesbericht', 'i:eye', 'Schreibmaschine: in die Zeilen klicken (roter Rahmen = du tippst), dann einfach drauflostippen – jede Taste schreibt den richtigen Buchstaben. Am Zeilenende klingelt es, die nächste Taste schiebt den Wagen zurück. Daneben klicken = raus. Fertig getippt = +5 XP. Abschließen kostet 80 $, wegwerfen (vertuschen) 200 $.'],
    ['Vermisstenbericht', 'i:eye', 'Pinnwand: Ausweis, Notiz und Fundort auf die Korkwand ziehen – Nadel rein, roter Faden zur Akte. Der Ausweis trägt den Namen ein. Hängt alles, unterschreiben und stempeln.'],
    ['Funkspruch', 'i:funk', 'Während einer Expedition am Schreibtisch: Drehknopf am Funkgerät ziehen (oder Mausrad), bis die Nadel ausschlägt, dann den wandernden Sender halten. Gut verstanden = Richtung des Wesens.'],
  ],
  'Expedition & Backrooms': [
    ['Expedition starten', 'i:portal', 'Erkunder → Auftrag Expedition. Am Schreibtisch kommen nacheinander vier Mappen, jede stempeln: 1 Team aussuchen, 2 Ausrüstung (oben die Person anklicken, darunter ein Teil aus dem Vorrat), 3 Golfcart mit oder ohne und was aus dem Lager drauf soll, 4 Bestätigung unterschreiben, stempeln, Durchschlag abreißen. Wegwerfen = abgelehnt. Danach laden alle das Golfcart, machen Pause (essen, trinken, ausruhen), ziehen den Anzug an, holen den Koffer (nur mit Ausrüstung), die ersten zwei steigen ins Cart. Dann Portal öffnen. Ausrüstung gibt es nicht geschenkt: im Computer (Expedix) kaufen.'],
    ['In den Backrooms steuern', 'i:walk', 'Drüben steuerst du selbst: Klick auf den Boden = hingehen. Zurück geht es über den Portal-Eingang.'],
    ['Unbekannte Backrooms', 'i:walk', 'Der Ausgang unten in der Haupthalle führt in Teile, die jedes Spiel neu entstehen – auch wie sie zusammenhängen, ist jedes Mal anders (Biome: Generic im selben Gelb wie die Haupthalle, offene Fläche mit halben Räumen verschiedener Größe und breiten Öffnungen; Classic mit gelber Zickzack-Tapete und Holzleiste, meist offen, höchstens ein besonderer Ort pro Teil; Haushalt: Flure mit Holztüren zu leeren Wohnungs-Zimmern – wenige Möbel – Küchen, Sofas, Betten, Schränke, Kommoden, Waschmaschinen, Bilder, Holz-, Büro- und Lehnstühle, selten ein Thron, jedes höchstens zweimal pro Teil; Leere Galerie: dunkler Holzboden, weiße Wandstücke und dünne Säulen, graue Aktenschrank-Reihen, leere Fensterrahmen, ein roter Container, ein Golfwagen, in Nischen Ausstellungsstücke unter Strahlern, Fenster mitten in Wänden; Haushalt und Galerie haben echte Deckenlampen und sind dazwischen dunkel; Konferenz-Büros: offene Bürofläche mit dicken Säulen und halboffenen Besprechungsräumen, cremeweiße Wände mit schwarzer Leiste, hellgrauer Teppich, Konferenztische, Tischgruppen (manchmal Stühle kopfüber obendrauf), leere Wandregale, dunkle Türen ins Nichts, Whiteboards, manchmal eine lange Glasfront zur Roten Stadt am Kartenrand, Papier überall; Fliesenbad: enge cremefarben gekachelte Flure und kleine Räume, dunkle Becken mit Chromleitern, Reihen kleiner Becken nebeneinander, eine Ecke mit Gartentisch und Pflanze, grüne Straßenschilder an der Wand, eher düster; in Classic steht nur ab und zu ein verlorener Stuhl. Manche Möbel sind seltsam verändert: gestreckt, geschrumpft, doppelt, verschmolzen oder mit kleineren Kopien). Jeder Teil hat einen Weg zurück und zwei bis drei Wege tiefer hinein – es hört nie auf. Die Biome kommen nach Tiefe, je tiefer desto weniger Backrooms: erst Generic, dann Classic, Haushalt, Klassenzimmer, Büros, Galerie, ganz tief das Fliesenbad (je etwa zwei Teile).'],
    ['Kein Teil gleicht dem anderen', 'i:walk', 'Jedes Biom hat mehrere Grundrisse: Classic manchmal mit Säulenhalle, Flur, gleichen Räumen, dicken Pfeilern oder einem Ringflur um einen verschlossenen Raum mit nur einem Eingang; Haushalt mal Zimmer an Zimmer, mal ein langer Flur, mal ein Flurnetz (dazu Röhren-TVs, Umzugskartons, Pflanzen); Galerie manchmal mit langen Saalwänden und Besucherbänken; Büros manchmal mit Kabinenfeld, Mülleimern, Pflanzen, Snackautomat; Fliesenbad mal mit größeren Räumen, mal mit engen Kammern. Kein Teil ist ein Rechteck: Der Rand springt vor und zurück (Classic und Fliesenbad kleinteilig, Galerie in großen Stufen), jeder Teil ist anders groß. In Classic und Generic gibt es keine engen 1-Feld-Durchgänge. Manches ergibt keinen Sinn: Gänge, die nach ein paar Schritten in der Wand enden, Treppenwände quer im Raum. In Classic stehen verlorene Stühle an einer Wand.'],
    ['Licht je Biom', 'i:lampe', 'Jedes Biom hat seine Stimmung: Galerie am dunkelsten, nur Strahler und Deckenlichter; in Büros und im Fliesenbad flackern einzelne Lampen. Wasserflecken dunkeln die Wand des jeweiligen Bioms ab, im Fliesenbad gibt es keine. In der Wartungs-Zone leuchten Lampen farbig: grün, orange oder kalt-weiß – Boden, Wände und Möbel in der Nähe nehmen die Farbe an. Die Taschenlampe beleuchtet in dunklen Biomen nicht nur den Boden, sondern auch Wände, Möbel und abgelegte Gegenstände im Lichtkegel.'],
    ['Musik je Biom', 'i:walk', 'Jedes Biom hat eigene Stücke, die sich abwechseln: Generic wie die Haupthalle (Brummen, Leere); Classic leiernde Moll-Akkorde und ein Fünf-Ton-Muster; Haushalt eine schief werdende Spieluhr und ein Fernseher im Nebenzimmer; Klassenzimmer Tonleitern auf einem verstimmten Klavier und eine schrillende Pausenklingel; Büros eine zerfallende Warteschleife und ein klingelndes Telefon; Galerie einzelne Klaviertöne und eine Streicherfläche; Fliesenbad Tropfen im Hall und ein Hallenbad-Chor; Spielzimmer eine verstimmte Spieluhr und einzelne Xylophon-Töne; Musik-Zone ein falsch nachgespielter Schlager und Bässe durch die Wand; Wartungs-Zone Lüftungsbrummen und klopfende Rohre; Weihnachts-Zone langsame Glocken im Dunkeln und eine tickende Standuhr; Hütten-Wald keine Musik, nur Atmen im Hintergrund und Grillen; Wäscheberge polternde Trockner und ein ferner Schleudergang. Jagt dich ein Wesen (Bacteria oder Möbel-Krabbe), läuft stattdessen hektische, dissonante Verfolgungsmusik. N schaltet die Musik aus.'],
    ['Klassenzimmer', 'i:walk', 'Biom neben Haushalt, Büros und Spielzimmer: cremeweiße Räume mit Teppich an oft dunklen Fluren, rotbraune Türen mit schmalem Fenster, Wartestühle davor. Drinnen lange weiße Tische mit Bürostühlen, Sperrholzschränke um das Whiteboard, Theken, Kabinen oder nur ein einzelner Stuhl; manchmal eine rote Ziegelwand. Das Neonlicht fällt oft aus, manche Räume sind ganz dunkel.'],
    ['Spielzimmer', 'i:walk', 'Biom neben Haushalt, Klassenzimmern und Musik-Zone: cremefarbene Halle mit grünem Teppich, weiße Fliesenwege und Fliesen-Inseln um dicke Säulen. Ein Spielhaus mit Sprossenfenstern und dunklem Dach, Rutschen, schwarze Straßenlaternen, Gruben im Boden, Bänke und Mülleimer. Unten oft graue Nebenräume hinter Holztüren: Schlagzeug, Waschbecken, Sofa, Pflanzen. Ab 13:00 geht das Hallenlicht aus – dann leuchten nur noch die Laternen und die Nebenräume.'],
    ['Stühle schauen zum Tisch', 'i:walk', 'Stühle drehen sich von selbst: zum Tisch oder Fernseher daneben, sonst mit dem Rücken zur Wand.'],
    ['Gemälde-Galerie', 'i:walk', 'Biom neben Galerie und Classic (Painting Gallery Area aus der Serie): lange Säle mit breiten Durchgängen ins Dunkle, ockerorange Blumentapete, weiße Leiste, staubig-rosa Teppich und Deckenlichter in einer Reihe. An den Wänden hängen Gemälde in Holz- oder Goldrahmen: Porträts, Landschaften, Seestücke, Berge, Stillleben, Nachtbilder und schmale Figuren. Dazu läuft ein leiser, verstimmter Spieluhr-Walzer.'],
    ['Kelowna Branch', 'i:walk', 'Biom neben Generic und Classic (Kelowna Branch aus dem Film): Grundriss wie die normalen Backrooms, helle gelbe Tapete mit feinen Streifen, nur an manchen Wänden eine Holzleiste, olivbrauner Teppich, echte Deckenleuchten im Raster. Viele Wände haben zugesetzte Rundbögen, wenige sind offene Bogen-Durchgänge. Fast alles ist leer: nur Holzstühle mit blaugrauem Polster in kleinen Gruppen an der Wand und Schiffs-Steuerräder an den Wänden. Dazu läuft die Classic-Musik.'],
    ['Fremde-Musik-Zone', 'i:walk', 'Biom neben Spielzimmer und Galerie: hellgraue Räume mit dunkler Linie auf halber Höhe und Honig-Eiche, dazwischen enge, oft dunkle Flure mit einzelnen Holzstühlen. Der größte Raum ist der Boxenraum: schwarze Boxen auf Ständern, Kabelschlaufen am Boden, eine Spiegelwand. Ein Studio mit Gerüstturm aus Holzkisten, Grammophon-Schränke, Fotorahmen und Sonnenbilder an den Wänden, Proberäume mit Schlagzeug. Die Musik klingt wie falsch nachgespielt.'],
    ['Wartungs-Zone', 'f:2', 'Biom neben Generic, Büros, Fliesenbad und dem Roten Draußen: enge Flure aus hellgrauem Beton mit Schmutzschlieren und dreckigem Rand unten, auf dem Boden Papier, Pappe und Kabel. An den Wänden Stahltüren ins Nichts, Lüftungsgeräte und Schaltkästen, davor angelehnte Sperrholz- und Gipsplatten und Müllsäcke. Eine Halle mit gelben Warnstreifen, Pfeilern und Absperrkram (Stoppschild, Vorsicht-nass-Schild, Pylon, NOTICE-Aufsteller, Bahnübergang). Dazu kleine Räume mit Pfeiler und Lüftungsgerät, Aktenschrank und Bürostuhl oder nur Müll. Jeder Flur hat eine Lichtfarbe (grün, orange oder kalt-weiß), die kleinen Räume leuchten oft orange, die Halle grün und orange. Vieles ist dunkel, manchmal steht eine Laterne mit Kerzenlicht am Boden.'],
    ['Rotes Draußen', 'f:/', 'Biom neben Wartungs-Zone und Haushalt (aus der Serie, „Room 14D-22B“): eine nachgebaute Vorstadt in einer riesigen Halle. Der „Himmel“ ist eine schwarze Wand mit einzelnen weißen Sternen, alles Licht ist rot – auch Dächer und eigene Leute leuchten rot. Die Ausgänge sind große dunkle Straßentunnel mit Rundbogen in einer Betonwand, und an jedem Tunnel endet eine Straße mit gelber Doppellinie; an den Gehwegen hohe Laternen, Hydranten und schwarze Briefkästen. Auf beiden Seiten Häuser-Attrappen hinter weißen Lattenzäunen – flache Bungalows, Häuser mit Giebel zur Straße, zweistöckige und welche mit Veranda, in verschiedenen Farben, mit aufgemalten Fenstern und manchmal Fensterläden. Außen, hinter den Häusern, ein dichter Wald aus Palmen – nie auf Straßen, in Vorgärten oder Häusern; man kann überall hindurchlaufen. Manchmal steht ein Haus offen – drinnen ist es dunkel, und dort liegt ein Nest. Eigene Musik (Hallenwind, eine ferne Spieluhr, ein leierndes Radio aus einem Fenster); ab und zu fährt weit weg ein Auto durch einen Tunnel, ein Rasensprenger tickt, ein Windspiel klingt und Laternen summen.'],
    ['Commercial Office', 'i:walk', 'Biom neben Classic, Büros und dem Roten Draußen (aus der Serie): fast nur Flure und Gänge ohne Türen, die kurz enden oder in größere Räume münden. Cremeweiße Wände mit schwarzer Leiste und kleinen Fotos, dunkler gesprenkelter Teppich mit hellen Linien, dunkle Decke. Überall stehen und liegen Wasserflaschen mit blauem Deckel, viel Papier am Boden, dazu Drucker, Mülleimer, Pflanzen und Sofas an den Wänden; selten ein raumhohes Fächerregal, manchmal eine Wand voller kleiner Löcher. Oft trennt eine Schneise aus Nichts den Teil in zwei Hälften, nur ein kurzer Tunnel führt hinüber: drinnen überall rotes Licht, auf beiden Seiten Fensterwände fast über die ganze Länge, nur das letzte Wandstück an jedem Ende ist Wand: unten eine Betonbrüstung, darüber schwarz gerahmte Fenster und ein roter Leuchtbalken; draußen die rote Stadt mit roten Pfeilern, rot angestrahlten Bäumen, warm-roten Fenstern und Sternen am schwarzen Himmel. Dunkle Sechseckfliesen und Pflanzen in weißen Töpfen. Solange jemand im Tunnel steht, läuft eigene Musik: weiche, weite Synthesizer-Flächen mit fernen Glocken, die nie ganz auflösen. Im Hintergrund Neon-Summen und ein Kopierer.'],
    ['Glasfront zur Roten Stadt', 'i:walk', 'In manchen Büro-Teilen ist ganz oben am Kartenrand eine lange, raumhohe Glasfront mit einer großen freien Fläche davor: dunkle Pfosten, dahinter schwarze Hochhäuser mit weißen Fensterbändern über rot angestrahlten Bäumen und ein schwarzer Himmel mit wenigen Sternen. Drumherum sind die Lampen aus, es ist dunkel; nur rotes Licht fällt weich durchs Glas, wird mit dem Abstand schwächer, läuft auch zur Seite aus und färbt Möbel und Personen rot. Wer in der Nähe steht, hört dieselbe Musik wie im Red-City-Tunnel.'],
    ['Weihnachts-Zone', 'f:"', 'Fester Raum, irgendwo in den Zufallsteilen versteckt (aus dem Film), immer gleich gebaut: glatte beige Wände, fast dunkel und alles rot getönt. Ein Flur führt in den Baumraum mit Weihnachtsbaum auf rotem Tuch, leuchtenden Zuckerstangen, einer Standuhr, Kränzen an der Wand, halb im Boden versunkenen Steinstatuen und bunten Lichterketten am Boden. Daneben der Raum mit dem kleinen Holzhaus, um das einzelne Geschenke verstreut liegen. Eine Sackgasse.'],
    ['Lampenmann', 'f:°', 'In der Weihnachts-Zone sitzt direkt vor dem Baum eine kleine Puppe im Anzug mit runder Brille in einem alten Holz-Rollstuhl, neben ihr eine Stehlampe mit Fransenschirm (aus dem Film). Er bewegt sich nicht von der Stelle. Kommt jemand näher als etwa 4 Felder, hebt er die Hand zur Lampenkette und knipst das Licht an – warmes rotes Licht auf ihm und dem Boden. Geht man wieder weg, macht er es genauso wieder aus.'],
    ['Hütten-Wald', 'i:walk', 'Fester Raum, irgendwo in den Zufallsteilen versteckt (aus der Serie), immer gleich: ein dunkler Gang und ein Raum mit gemalter Waldtapete und hellem Holzboden, nur fahles Mondlicht. Dahinter der Hausraum mit einem lebensgroßen Bild eines Fachwerkhauses an der Wand, daneben lehnt eine Axt, davor stehen alte Holz-Schubkarren. Eine Sackgasse.'],
    ['Wäscheberge', 'i:walk', 'Fester Raum, irgendwo in den Zufallsteilen versteckt (aus dem Film), immer gleich: ein langer, verdrehter Flur. Dort steht man auf einer Kachelwand mit Leuchtfeldern, links ist der Teppichboden zur Wand geworden, rechts die dunkle Decke, viele Felder sind tot. Oben und unten geht je ein Raum mit grau-beigen Kachelwänden ab, voller Kleidung: dicht an den Wänden, dazwischen ganze Wäscheberge, Müllsäcke und hingeworfene Stühle.'],
    ['Gemälde-Saal', 'i:walk', 'Fester Raum, irgendwo in den Zufallsteilen versteckt: ein schmaler Gang führt seitlich in einen einzigen großen Saal der Gemälde-Galerie – orange Blumentapete, rosa Teppich, eine Reihe Deckenlichter, zwei Besucherbänke. An der Rückwand hängen sechs Bilder – nur die drei Original-Motive, jedes zweimal in leicht anderer Variante: Porträt, Landschaft mit Bäumen und Fluss, schmale Figur. Am anderen Ende führt ein Ausgang direkt zurück in die Haupthalle.'],
    ['Weltkarte', 'i:walk', 'Taste M öffnet die Karte der ganzen Backrooms: alle Teile nebeneinander, Wände und Boden wie im Kachel-Editor, jedes Biom in eigener Farbe, Ausgänge weiß. Die Teile liegen so, wie die Welt wirklich gebaut ist: jeder Ausgang stößt Wand an Wand an den Eingang des nächsten Teils. Zu sehen ist nur, was eure Erkunder schon aufgedeckt haben – auch aus früheren Expeditionen (solange das Spiel offen ist). Rote Punkte = Erkunder drüben. Mausrad zoomt, Ziehen verschiebt, M oder Esc schließt.'],
    ['Türen im Dunkeln', 'i:walk', 'Türen werden vom Licht genauso abgedunkelt wie Wände und Möbel.'],
    ['Ausgänge', 'i:walk', 'Die Backrooms sind begrenzt: rund 60 Teile, beim Spielstart in wenigen Sekunden erzeugt („Welt wird gebaut“) und danach nebenbei vorgezeichnet. Die Haupthalle hat vier Ausgänge (oben, links, rechts, unten), hinter jedem liegt ungefähr gleich viel Welt, verzweigt in alle Richtungen. Biome bilden Gebiete aus meist 3 bis 5 Teilen, die irgendwo in der Welt liegen – das Rote Draußen kann auch nah an der Haupthalle sein. Nebeneinander liegen nur verwandte Biome: an Generic Classic oder Wartung, an Classic Haushalt, Galerie, Fliesenbad oder Büros, an Haushalt Klassenzimmer, Spielzimmer oder das Rote Draußen, an die Musik-Zone Spielzimmer oder Galerie usw.; direkt an der Haupthalle nur Generic, Classic oder Wartung. Wo zwei Teile aneinanderstoßen, gibt es oft einen eigenen Durchgang, so läuft man leicht im Kreis. Wohin ein Ausgang führt, steht nirgends. Die ganze Welt hat einen festen Lageplan: kein Teil überlappt einen anderen, und Ausgang und Eingang liegen genau gegenüber, gleich breit und von derselben Art – wer durch einen Ausgang geht, kommt im nächsten Teil direkt dahinter heraus. Ausgänge sind verschieden: offene dunkle Durchgänge (2 bis 6 Felder breit), schmale Türen mit Wand darüber und Türen mit grünem EXIT-Schild – Haushalt, Galerie und Spielzimmer haben meist Türen, Büros, Klassenzimmer und Wartung meist EXIT-Türen. Ist ein Teil beim Betreten noch nicht vorgezeichnet, wird er kurz mit Ladebalken fertig gemalt, danach ruckelt dort nichts beim Umschauen; Wesen und Nester erscheinen erst, wenn jemand den Teil betritt.'],
    ['Vorgebaute Räume', 'i:walk', 'Zwischen den zufälligen Teilen liegen feste, handgebaute Räume: Weihnachts-Zone, Hütten-Wald, Wäscheberge und der Gemälde-Saal. Wo sie liegen, ist in jedem Spiel anders – jeder für sich, mitten in der Welt (die Zufallsteile wachsen um sie herum), als Sackgasse an einem Zufallsteil.'],
    ['Heimweg suchen', 'i:walk', 'Zum Feierabend bekommen Erkunder von selbst den Auftrag Nach Hause finden: sie kennen den Weg nicht und probieren Ausgänge aus, bis sie in der Haupthalle sind. Ein eigener Befehl stellt sie auf Auf Befehle warten.'],
    ['Nerven', 'i:stress', 'Sinken in den Backrooms. Im Außenposten erholen sie sich.'],
    ['Taschenlampe', 'i:lampe', 'Leuchtet in Blickrichtung und deckt mehr auf. Akku beachten.'],
    ['Handkamera', 'i:handkamera', 'Nur Erkunder. 1 = in die Hand. Dann 2 = Foto, 3 = Video starten und wieder stoppen (rotes Licht an der Kamera). Speicher: 45 s pro Expedition, ein Foto belegt 3 s; Akku lädt an der Ladestation. Aufgenommen wird weitwinklig, was um ihn herum zu sehen ist – ist eine Lebensform auf dem Bildschirm, zoomt die Kamera heraus, bis sie mit drauf ist. Nach der Rückkehr liegen alle Aufnahmen auf dem Schreibtisch. Stirbt er, sind sie weg.'],
    ['Klebeband', 'i:tape', 'Abroller aufstellen und den Weg markieren (max. 50 Felder). Dem Band zurück folgen rollt es ein.'],
    ['Rover', 'i:rover', 'Absetzen und am Klapptisch-PC steuern. Du siehst nur durch seine Kamera.'],
    ['Golfcart', 'i:cart', 'Kaufen im Expedix-Shop (Schreibtisch-PC), es kommt in den Vorrat. Im Portalraum steht nur eins, wenn eine Expedition mit Golfcart genehmigt ist. Fährt niemand damit zurück, bleibt es drüben stehen (mit Ladung, gespeichert) – wer es drüben wieder herausfährt, bringt es zurück in den Vorrat. Klick aufs Cart = einsteigen. Der Fahrer fährt, wohin du klickst. F = ein-/aussteigen. Vorsicht: Wer vor dem fahrenden Cart steht, wird umgefahren – fällt hin und ist einen Tag länger verletzt.'],
    ['Golfcart abladen', 'i:cart', 'Minigame über dem Personal-Fenster: die Ladung von der Seite – einfach das Teil anklicken, das du brauchst. Lag etwas drauf, rumpelt der Rest nach – das hört in den Backrooms das Wesen.'],
    ['Klappmöbel und PC', 'p:tisch', 'Klapptisch (2 Felder lang), Klappstuhl und PC mitnehmen und drüben aufstellen. Auf den Tisch passen PC und Radio nebeneinander.'],
    ['Ziele (oben rechts)', 'i:eye', 'Erkunden und sichern: Nach dem ersten Gang durchs Portal heißt das Ziel „Außenposten vor dem Portal“ (gelber Kreis drüben). Steht er, gibt es Geld und XP, und der nächste Ort weiter draußen wird markiert.'],
    ['Feld-Tasks', 'i:eye', 'Angenommene Forschungsaufträge in den Backrooms (Deckenleuchte, neuer Ort, Überwachungskamera, Foto, Deckenplatte, Leiche). Neuer Ort: das Auge sitzt an einem Durchgang – hindurchgehen erledigt den Auftrag. Das Auge markiert den Ort, der Pfeil zeigt hin.'],
    ['Foto machen', 'i:kamera', 'Im Helmkamera-Sucher scharf stellen und zielen, 3 Bilder.'],
    ['Deckenplatte', 'i:build', 'Mit Leiter: Platte halten, grüne Zone treffen. Zu fest = laut, lockt das Wesen.'],
    ['Leiche untersuchen', 'i:verletzt', '6 Stellen absuchen: Ausweis und Notiz finden.'],
    ['Deckenleuchte ausbauen', 'i:lampe', 'Leiter unter der markierten Lampe aufstellen. Oben 4 Halteklammern lösen, Kabel abklemmen, Leuchte langsam herunterziehen (zu schnell = sie kracht laut runter). Die Lampe ist danach dort weg. Leuchte in der Hand ins Büro tragen (ablegen und wieder aufheben geht) – dann kommt die Untersuchung auf den Schreibtisch: messen, Deckel abschrauben, Bauteile ansehen.'],
    ['Überwachungskamera aufstellen', 'i:kamera', 'Zur markierten Stelle gehen, dort baut der Erkunder in ein paar Sekunden eine Tripod-Kamera auf, die den Gang hinunterschaut. Sie bleibt stehen (auch in der Kamera-App am PC). Die Bewegungsmeldungen kommen als Clips auf den Schreibtisch: jeden Clip abspielen (die Figuren laufen quer durchs Bild; höchstens in einem Clip ist eine Lebensform), Lebensform = „wichtig“, eigene Leute (Team, Wissenschaftler) = „unwichtig“. Unterschreiben, stempeln. Alles richtig = Belohnung, sonst kommt der Auftrag noch einmal.'],
    ['Überwachsene Leiche', 'b:moosleiche', 'Sitzt manchmal in einem Backrooms-Teil (etwa jeder zwölfte) an der Wand, Boden und Wände drumherum sind überwachsen. Fotos und Videos von ihr zählen als wichtiger Fund. Anklicken = aufheben: der Erkunder schleppt sie hinter sich her wie der Hausmeister die Toten (langsamer), Q oder Rechtsklick legt sie ab. Durchs Portal ins Büro geschleppt = Obduktion am Schreibtisch. Im Editor: Kachel „Leiche“ direkt an eine Wand setzen.'],
    ['Obduktion', 'i:forscher', 'Kommt auf den Schreibtisch, wenn die überwachsene Leiche im Büro ist. Lichtkasten einschalten und die 3 Wucherungen im Röntgenbild anklicken, mit dem Tupfer Proben vom Bewuchs in die Petrischalen ziehen, im Brutschrank gedrückt halten, bis die Kulturen angewachsen sind. Unterschreiben + stempeln: +250 $, +50 XP.'],
  ],
  'Bauen in den Backrooms': [
    ['Bauplan (B)', 'i:build', 'In den Backrooms öffnet B unten eine Leiste mit Bildkarten aller platzierbaren Objekte (Bretterwand, Generator, Strahler, Ladestation, Stuhl, Tisch, Kamera, Leiter); Personal-Fenster gehen dabei zu. Karte wählen, Links-Klick setzt einen blauen Bauplan, Rechts-Klick entfernt einen, R/T drehen. B oder Esc = fertig.'],
    ['Baupläne ein-/ausblenden', 'i:eye', 'Knopf oben rechts in der Bauplan-Leiste: blendet alle Baupläne aus oder wieder ein. Sie bleiben dabei bestehen.'],
    ['Bauplan erfüllen', 'i:lager', 'Das passende Objekt hintragen und auf dem Bauplan abstellen (Rechtsklick drauf). Es steht dann genau so wie geplant, und der Bauplan verschwindet.'],
    ['Planken', 'p:wand', 'Bündel aus dem Lager hintragen, Klick auf den Bauplan = einbauen. 2 Bündel = fertige Bretterwand, so hoch wie eine echte Wand – hält alle auf und schließt Außenposten ab.'],
    ['Bodenplatten', 'p:boden', 'Im Online-Shop (4 Stück, 30 $). Einzeln tragen, Rechtsklick auf ein Feld = dort in den Boden einsetzen (oder Knopf „hier einsetzen“). Man läuft darüber und kann Möbel daraufstellen. Steht jemand auf einer Platte, kann er sie wieder herausnehmen. Auch als Bauplan (B) setzbar.'],
    ['Wand flicken', 'i:build', 'Das Wesen schlägt Wände ein, wenn es jemanden dahinter riecht. Mit einem Plankenbündel flicken.'],
    ['Generator', 'i:strom', 'Liefert Strom über Kabel und brummt (lockt das Wesen). Sprit geht nur weg, solange etwas läuft: 1 % je 2 Sekunden pro Verbraucher (Baustrahler an, PC in Benutzung, Ladestation beim Laden).'],
    ['Benzinkanister', 'i:strom', 'Hintragen, Klick auf den Generator = auftanken.'],
    ['Kabel verlegen', 'i:seil', 'Nur Techniker: Kabelrolle in der Hand, Klick auf Generator, hinlaufen, Klick aufs Gerät.'],
    ['Baustrahler', 'p:strahler', 'Mannshoher Strahler auf Dreibein, zwei Flutlichter. Tragen und aufstellen wie Möbel, Klick = ein-/ausschalten. Leuchtet mit Strom weit in seine Richtung und verbraucht dann Sprit. Jeder Außenposten braucht einen, der an ist.'],
    ['Funkturm', 'p:funkturm', 'Im Online-Shop (150 $). Eingeklappt ist er ein Rohr mit angelegten Beinen und wird in der Hand getragen; drüben ausklappen = Beine auf, Teleskopmast hochschieben (etwa so hoch wie eine Wand). Ein Radio hat nur bis 100 Felder vom Portal Empfang; weiter draußen braucht es einen Funkturm in 100 Feldern Nähe – und jeder Funkturm muss selbst wieder am Portal hängen, direkt oder über weitere Türme.'],
    ['Radio', 'p:radio', 'Im Online-Shop kaufen (80 $). Drüben auf einen Klapptisch stellen und per Kabel an den Generator anschließen. Klick aufs Radio = prüfen, ob hier ein Außenposten ist und was noch fehlt (wie die Behausung in Terraria).'],
    ['Ladestation', 'i:strom', 'Lädt den Rover daneben.'],
    ['Außenposten', 'i:erholt', 'Braucht: Radio mit Strom und Funk auf einem Klapptisch, einen eingeschalteten Baustrahler mit Strom, einen PC auf einem Klapptisch mit Klappstuhl davor, und ringsum Wände – im Umkreis von 15 Feldern keine Lücke nach draußen. Offene Gänge mit Bretterwänden schließen. Die Prüfung am Radio zeigt die Lücke als rote Linie. Drinnen erholen sich die Nerven, und das Wesen sieht dort niemanden.'],
  ],
  'Gefahren & Krisen': [
    ['Das Wesen', 'w:ff1', 'Lebensform aus verdrillten Kabeln, in vier Arten (unten). Jede Lebensform wächst in einem Nest: Der Raum ist voller schwarzer Wurzeln auf Boden und Wänden, dazwischen stehen Wurzelsäulen. Dort steht sie eingeklappt und sieht fast aus wie eine Säule, bis jemand näher als 7 Felder kommt – knapp bevor man sie sehen würde. Dann klappt sie auf. Manche laufen auch ohne Nest frei in den Backrooms herum. Alle bewegen sich steif und ruckelig, kreischen, sobald sie dich sehen, und jagen in Schüben – etwas langsamer als ein sprintender Erkunder. Man sieht sie überall, wo schon aufgedeckt ist. Mit Adrenalin sind Gejagte ein wenig schneller – im Sprint kommt man davon, sonst verstecken. Lärm lockt sie an.'],
    ['Wesen unterwegs', 'w:ff2', 'In jedem Backrooms-Teil ist höchstens ein Wesen, und längst nicht in jedem. Frei laufende Wesen (alle außer Nestern und der Möbel-Krabbe) laufen herum und wechseln manchmal durch die Ausgänge in einen Nachbarteil, in dem noch keins ist. Sehen sie einen Erkunder, jagen sie ihn – auch in schon erkundeten Teilen. Verlieren sie ihn aus den Augen, suchen sie dort weiter, wo sie ihn zuletzt gesehen haben. Flieht er durch einen Ausgang, kommen sie hinterher.'],
    ['Sehen und Hören', 'w:ff1', 'Wesen sehen über kleine Dinge wie Stühle, Tische, Mülleimer, Papier oder Pflanzen hinweg – nur Wände, Türen und hohe Möbel wie Regale oder Automaten verdecken. Auf schon erkundeten Stellen sehen sie dich halb so weit noch einmal weiter. Außerdem hören sie Schritte durch Wände: wer geht, ist auf ein paar Kacheln zu hören, wer rennt, deutlich weiter. Gehörte Schritte locken sie dorthin und halten eine Verfolgung am Laufen – wer stehen bleibt, ist still.'],
    ['Falsche Rufe', 'w:ff1', 'Frei laufende Lebensformen (ohne Nest), die gerade niemanden jagen, ahmen Menschen nach, um sie anzulocken: Schritte, Klopfen, Husten oder fast verständliche Rufe wie „Hallo?“, „Hilfe!“ oder „Hans! Hierher!“ – oft mit dem Namen von jemandem, der gar nicht dort ist. Wer im Umkreis von etwa 22 Feldern nur wartet oder erkundet, geht nachsehen („Folgt einem Ruf“); eigene Befehle bleiben. Achte auf die Fehler: dieselbe Stimme, die falsch klingt, ein Name, der nicht passt, ein Ruf aus einem Teil, in dem keiner ist. Lieber einen Befehl geben, bevor jemand in die Falle läuft.'],
    ['Kabelgestell', 'w:ff1', 'Schwarz, auf vier weit gespreizten Stelzen, Arme bis zum Boden, kleiner Klumpenkopf mit Ring-Krempe.'],
    ['Kleine Rote', 'w:ff2', 'Dunkelrot, etwas kleiner und schmaler, Klumpenkopf mit Schlaufe. Die langen Arme hängen bis zum Boden.'],
    ['Krallenkopf', 'w:motion', 'Schwarz, etwas größer, mit hufeisenförmigem Kopf. Ein Arm ist steif leicht angehoben, die Finger gespreizt.'],
    ['Fleischwesen', 'w:pitfall', 'Dunkelrot und fleischig, ein schiefer Fleischklumpen als Kopf, von dem Stränge herabhängen. Hält einen Arm steif nach vorn, mit Krallen.'],
    ['Möbel-Krabbe', 'k:stuhl', 'Steht getarnt als Stuhl oder Tisch, selten, aber in jedem Backrooms-Teil außer der Haupthalle, und sieht aus wie jedes andere Möbel. Ab und zu knarzt sie leise wie ein Holzboden – das kann sie verraten. Schaut niemand hin – keiner blickt in ihre Richtung, keine Taschenlampe trifft sie –, läuft sie auf ihren eigenen Möbelbeinen los wie auf Stelzen, dreht sich zum nächsten Erkunder, läuft klappernd und quietschend los und wirft sich am Ende nach vorn gebeugt auf ihn. Nach etwa 7 Sekunden oder wenn man genug Abstand gewinnt, gibt sie auf. Beim ersten Mal ist er umgehauen (kurz am Boden, einen Tag verletzt), beim zweiten Mal tot. Während der Jagd: Brummen, Herzschlag, roter Rand wie beim Wesen. Danach flieht sie und erstarrt woanders wieder. Tipp: Möbel im Blick behalten.'],
    ['Der Kapitän', 'c:', 'Eine riesige Piraten-Puppe, etwa doppelt so groß wie ein Mensch, mit breiten Schulterpolstern: alter hellbrauner Hut mit Feder, ein kantiges, altes, faltiges Puppengesicht mit runden Glasaugen (große dunkle Iris mit Glanzpunkt) in tiefen Augenhöhlen, wütend schrägen Brauen und einem halb offenen Mund mit Zähnen in einem fast schwarzen Vollbart, gelber Mantel mit Blutfleck, rechts ein Holzbein. Latscht langsam durch die Backrooms und stöhnt und knarzt ab und zu. Er bewegt sich falsch: ruckelt wie Stop-Motion, zuckt plötzlich herum, bleibt stehen und starrt. Sieht er einen Erkunder (bis 12 Felder, freie Sicht), humpelt er ihm hinterher, schneller als man denkt: Der gute Fuß läuft normal, auf dem steifen Holzbein sackt er weg und schlenkert die steifen Arme. Er grollt tief und brüllt heiser. Verliert er dich 3 Sekunden aus den Augen, sucht er dort weiter. Erwischt er jemanden, packt er ihn, hält ihn kurz fest und tötet ihn – danach schleift er die Leiche am Arm hinter sich her, ohne langsamer zu werden.'],
    ['Still Life', 's:', 'So groß wie ein Mensch, in offener dunkler Jacke, hellem Hemd und schwarzer Hose, mit langen fahlen Händen. Statt eines Kopfes hängt ein heller Sack mit einem schwarzen Loch, das nach vorn absackt. Schleicht durch die Backrooms. Sieht er einen Erkunder (bis 12 Felder, freie Sicht), heult er hoch und zitternd und rennt tief vorgebeugt hinterher – ruckartig, in Schüben, die Arme schlackern, leise schnelle Schritte. Im Sprint kommt man knapp davon; verliert er dich 3 Sekunden aus den Augen, sucht er dort weiter. Erwischt er jemanden, ist der sofort tot.'],
    ['A-Sync Still Life', 's:async', 'Ein Still Life in gelbem Schutzanzug, aber völlig verformt: Die große Kapuze hängt schräg nach vorn, im Visier nur Schwärze. Die Beine stehen breit und krumm, der Oberkörper ist leicht verbogen und vorgebeugt, ein Arm steht steif ab, der andere hängt schlaff nach hinten. Schreit wie ein Mensch statt zu heulen. Verhält sich sonst wie das normale Still Life: steht reglos, sieht er einen Erkunder, rennt er in Schüben hinterher – dabei verrutscht er immer wieder, als liefe er nicht synchron. Erwischt er jemanden, ist der sofort tot.'],
    ['Grünes A-Sync Still Life', 's:asyncgruen', 'Dasselbe verformte Wesen in einem grünen Schutzanzug. Genauso gefährlich wie das gelbe.'],
    ['Wesen im Institut', 'i:erkunder', 'Ab Tag 3 durch das offene Portal. Macht Geräte kaputt. Erkunder vertreiben es.'],
    ['Klopfen am Portal', 'i:knock', 'Ab Tag 4 klopft manchmal etwas. Nicht öffnen!'],
    ['Störungen', 'i:techniker', 'Ab Tag 2 gehen Geräte kaputt (blinkt rot). Techniker reparieren.'],
    ['Stromausfall', 'i:strom', 'Ein gestörter Schaltschrank: die Etage ist dunkel, alle arbeiten halb so schnell.'],
    ['Krisen', 'i:stress', 'Spannungsspitze, Grippewelle, Lieferausfall, Inspektion. Dann Aufträge umstellen.'],
    ['Pfützen und Blut', 'i:hausmeister', 'Bremsen beim Laufen und drücken die Stimmung. Der Hausmeister putzt.'],
  ],
  'Skilltree': [
    ['Pinnwand', 'i:forscher', 'Mausrad zoomt, Ziehen verschiebt. Gold umrandet = jetzt freischaltbar, grün ▲ = Wirkung.'],
    ['Forschung', 'i:forscher', 'Ausbildung, Beirat (+XP), Eindämmungsfelder.'],
    ['Technik', 'i:techniker', 'Wartungsplan, Lärmschutz, Portalschleuse.'],
    ['Expedition', 'i:erkunder', 'Nerventraining, Lange Rollen, Notration, Feldküche.'],
  ],
};

// Bilder einmal zeichnen und merken
const pics = new Map();
function picture(spec) {
  const [kind, what, lv] = spec.split(':');
  if (kind === 'i') return icon(what, 'huge');
  if (kind === 'p') return `<img src="${propImage(what)}" alt="">`;   // Gegenstand (props.js)
  if (kind === 'b' && !pics.has(spec)) {   // ueberwachsene Leiche: die Figur selbst (player.js pose 'dead')
    const b = Object.assign(new Player(0, 0, null), { outfit: 'leiche', dead: true, moss: true, headlamp: true, pose: 'dead' });
    b.paintLook(); pics.set(spec, b.sprite.toDataURL());
  }
  if (kind === 'b') return `<img src="${pics.get(spec)}" alt="">`;
  if (kind === 'k' && !pics.has(spec)) {   // Moebel-Krabbe (crab.js) beim Rennen, mit Spinnenbeinen
    const cv = Object.assign(document.createElement('canvas'), { width: 90, height: 90 }), g = cv.getContext('2d'), o = toScreen(0, 0);
    g.translate(45 - o.x, 70 - o.y); drawCrab(g, Object.assign(makeCrab(null, 0, 0, what), { state: 'run', clock: 0.3, ang: 0.5 })); pics.set(spec, cv.toDataURL());
  }
  if (kind === 'k') return `<img src="${pics.get(spec)}" alt="">`;
  if (kind === 's' && !pics.has(spec)) {   // Still Life (stilllife.js) beim Rennen
    const cv = Object.assign(document.createElement('canvas'), { width: 170, height: 170 }), g = cv.getContext('2d'), o = toScreen(0.5, 0.5);
    g.translate(85 - o.x, 162 - o.y); drawStill(g, Object.assign(makeStill(null, 0.5, 0.5, what), { walk: 1, run: 1, phase: 1.2, angle: 1.1, hunch: 5, state: 'chase', time: 0.4 })); pics.set(spec, cv.toDataURL());
  }
  if (kind === 's') return `<img src="${pics.get(spec)}" alt="">`;
  if (kind === 'c' && !pics.has(spec)) {   // Kapitaen (captain.js) mitten im Humpelschritt
    const cv = Object.assign(document.createElement('canvas'), { width: 170, height: 170 }), g = cv.getContext('2d'), o = toScreen(0.5, 0.5);
    g.translate(85 - o.x, 162 - o.y); drawCaptain(g, Object.assign(makeCaptain(null, 0.5, 0.5), { walk: 1, phase: 1.2, angle: 1.1 })); pics.set(spec, cv.toDataURL());
  }
  if (kind === 'c') return `<img src="${pics.get(spec)}" alt="">`;
  if (kind === 'w' && !pics.has(spec)) {   // Lebensform (bacteria.js) in ihrer Art, stehend
    const cv = Object.assign(document.createElement('canvas'), { width: 170, height: 170 }), g = cv.getContext('2d'), o = toScreen(0.5, 0.5);
    g.translate(85 - o.x, 162 - o.y); new Bacteria(null, 0, 0, false, what).paint(g); pics.set(spec, cv.toDataURL());
  }
  if (kind === 'w') return `<img src="${pics.get(spec)}" alt="">`;
  if (!pics.has(spec)) {
    const level = +lv || 2;
    if (kind === 'r') pics.set(spec, snapshot(compose([{ type: what, gx: 0, gy: 0, level }])));
    else {
      const def = compose([{ type: 'flur', gx: 0, gy: 0, level }]);
      place(def, 3, 3, what);
      if (what === 'y') place(def, 4, 3, what);   // Bett ist 2 Kacheln lang
      if ('rv'.includes(what)) place(def, 3, 4, 'c');   // mit Stuhl davor
      pics.set(spec, snapshot(def, true));
    }
  }
  return `<img src="${pics.get(spec)}" alt="">`;
}

export function guideHTML(cat) {
  const all = { ...GUIDE, 'Was kommt dazu?': Object.entries(UNLOCK).map(([k, [d, t]]) => [`${unlocked(k) ? '✓ ' : ''}Ab Tag ${d}`, 'i:uhr', t]) };   // Spiel faengt leicht an
  cat = all[cat] ? cat : Object.keys(all)[0];
  const nav = Object.entries(all).map(([k, l]) => `<button class="g-cat${k === cat ? ' on' : ''}" data-gcat="${k}">${k} <small>${l.length}</small></button>`).join('');
  const entries = all[cat].map(([t, img, text]) => `<div class="g-entry"><div class="g-pic">${picture(img)}</div><div><b>${t}</b><p>${text}</p></div></div>`).join('');
  return `<div class="guide"><nav>${nav}</nav><div class="g-list">${entries}</div></div>`;
}
