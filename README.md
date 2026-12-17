# SKI MOTION

*Heette eerst Pistelog. De repository en de interne naam van de app heten nog `pistelog`, zodat je bewaarde dagen blijven werken.*

Je eigen ski-tracker: max speed, slope, runs, ski distance, ski vertical, max altitude en duration, met je route op een satellietkaart. Gratis, zonder account en zonder reclame. Je metingen staan alleen op je telefoon.

**Eerst even kijken?** Dubbelklik op `docs/index.html` op je laptop en kies "Bekijk een voorbeelddag".

## Twee versies

| | iPhone-app | Webversie |
|---|---|---|
| Meet door met je telefoon op slot | ja | nee, het scherm moet aan blijven |
| Installeren | met een kabel via je laptop | link openen in Safari |
| Opnieuw installeren | elke 7 dagen | niet nodig |
| Waarvoor | skiën | uitproberen, of als reserve |

## Stap 1: zet de map op GitHub

1. Maak op github.com een nieuwe, lege repository met de naam `pistelog`. Kies **Public**: dan is het bouwen van de app gratis. Alleen de code staat online, niet je metingen.
2. Open een terminal in deze map en voer uit (met je eigen gebruikersnaam):

```
git init -b main
git add .
git commit -m "SKI MOTION"
git remote add origin https://github.com/GameKip007/pistelog.git
git push -u origin main
```

GitHub bouwt nu de iPhone-app op een Mac van GitHub. Je volgt dat onder **Actions**. Staat er een rood kruis, open dan die regel, kopieer de foutmelding en stuur hem naar Claude.

## Stap 2: webversie aanzetten (optioneel)

1. Ga in je repository naar **Settings > Pages**.
2. Kies bij Branch `main` en de map `/docs`, en klik op **Save**.
3. Open na een paar minuten `https://GameKip007.github.io/pistelog/` in Safari op je iPhone.
4. Kies **Deel > Zet op beginscherm**. Doe dit ook als reserve: losse websites kan Safari na een tijdje opschonen.

Start een opname, zet **Zakstand** aan (zwart scherm dat niet op tikken reageert) en vergrendel je telefoon niet.

## Stap 3: iPhone-app installeren

Eenmalig op je Windows-laptop:

1. Installeer iTunes en iCloud vanaf de site van Apple, niet uit de Microsoft Store. Sideloadly werkt niet goed met de Store-versie.
2. Installeer Sideloadly van [sideloadly.io](https://sideloadly.io).

Daarna:

1. Download `SKI-MOTION.ipa` in je repository onder **Releases**.
2. Sluit je iPhone aan met een kabel en kies op de iPhone **Vertrouw**.
3. Sleep `SKI-MOTION.ipa` in Sideloadly, vul je Apple-account in en klik op **Start**. Sideloadly zegt dat je wachtwoord alleen naar Apple gaat. Wil je geen risico, maak dan een apart gratis Apple-account hiervoor.
4. Op je iPhone: **Instellingen > Algemeen > VPN en apparaatbeheer**, tik op je account en kies **Vertrouw**.
5. Op je iPhone: **Instellingen > Privacy en beveiliging > Ontwikkelaarsmodus** aanzetten. Je telefoon start opnieuw op.
6. Open SKI MOTION, tik op **Start** en kies **Bij gebruik van app**. Laat **Exacte locatie** aan staan.

### Na 7 dagen

Apple laat een app met een gratis account 7 dagen werken. Installeer SKI MOTION dus vlak voor vertrek. Duurt je vakantie langer dan een week, neem dan je laptop en kabel mee en herhaal stap 3 hierboven met **hetzelfde Apple-account**. Verwijder de app niet eerst, want dan zijn je dagen weg. Maak voor de zekerheid eerst een back-up (tabblad Dagen, onderaan).

## Voor je vertrekt

- Maak een testrit: start een opname, vergrendel je telefoon en ga een halfuur fietsen of rijden. Kijk daarna of de route compleet is. Runs zie je pas vanaf 30 hoogtemeters omlaag.
- Bekijk je skigebied thuis op wifi alvast op de kaart. Bekeken stukken blijven bewaard voor als je geen bereik hebt.
- Laat de eerste skidag je oude app meelopen en vergelijk de cijfers.
- GPS kost stroom en kou ook. Neem een powerbank mee.

## Hoe meet SKI MOTION?

- **Runs**: een afdaling van minstens 30 hoogtemeters. Stijg je daarna 20 meter of meer, dan is de run klaar. Twee pistes achter elkaar zonder lift ertussen zijn samen een run. Een trein- of busrit door het dal telt niet mee, want de afdaling moet gemiddeld minstens 3% zijn. Er zit geen maximum op je snelheid.
- **Max speed**: de snelheid van de GPS-chip, alleen tijdens runs. Een losse uitschieter telt niet mee.
- **Records**: na het opslaan zie je welke cijfers hoger zijn dan op al je eerdere dagen. Vanaf je tweede skidag.
- **Snelste punt**: staat op de kaart met snelheid en tijd. Tik op een run voor het snelste punt van die run.
- **Deel plek**: knop op de kaart tijdens een opname. Opent het deelmenu met een kaartlink naar je plek; jij kiest zelf naar wie.
- **Slope**: hoogteverschil over stukken van ongeveer 120 meter piste. De kleur per run is een schatting uit die helling, niet de officiële kleur van de piste.
- **Ski distance en ski vertical**: alleen tijdens runs. Liften en een gondel naar beneden tellen niet mee.
- **Duration**: de hele opname zonder pauzes. De balk eronder laat zien hoeveel daarvan op de piste en in de lift was.

Telt hij te veel of te weinig runs? Boven in `docs/engine.js` staan de instellingen (`minDrop`, `swing`, `minGrade`). Verhoog daarna `VERSIE` onderaan dat bestand, dan rekent de app je bewaarde dagen opnieuw uit.

## Wat gaat er over internet?

Alleen het ophalen van kaarten (Esri, OpenTopoMap, OpenSnowMap) en een keer per dag je startpunt, afgerond op ongeveer 100 meter, om de plaatsnaam op te zoeken bij OpenStreetMap. Zonder internet werkt het meten gewoon door.

## In de map

```
docs/       de app zelf: schermen, meetlogica, kaart (en de webversie)
ios/        het iPhone-deel: GPS op slot, bestanden, kaarten bewaren
test/       tests voor de meetlogica, draaien met: node --test
.github/    laat GitHub de iPhone-app bouwen
```

Gebruikte software: Leaflet (BSD-2) en het lettertype Barlow (OFL). De licenties staan in `docs/vendor` en `docs/fonts`.
