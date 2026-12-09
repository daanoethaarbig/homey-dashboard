# Homey Dashboard

Een lichtgewicht, configureerbaar dashboard voor een lokale Homey (Pro of Self-Hosted Server).
ASP.NET Core 10 + SQLite in de backend, React + Vite + react-grid-layout in de frontend, live updates via SignalR.
Eén container, ~100–150 MB RAM.

```
Browser ──HTTP + SignalR──▶ ASP.NET Core (1 container) ──Bearer API-key──▶ Homey (lokaal IP)
                             ├─ wwwroot: React-build
                             ├─ REST: dashboards/pages/widgets (SQLite, EF Core)
                             ├─ HomeyClient  (Homey Web API v3)
                             └─ HomeyPoller → DeviceStateCache → SignalR "CapabilitiesChanged"
```

De API-key blijft op de server; de browser praat alleen met de backend.

## Projectstructuur

```
backend/HomeyDash.Api/
  Controllers/   Dashboards, Pages, Widgets, Homey, Config (export/import + editor-pin)
  Data/          AppDbContext + Migrations
  Homey/         HomeyClient, HomeyPoller, HomeyHub, DeviceStateCache, HomeyOptions
  Models/ Dtos/ Security/ Services/
frontend/src/
  api/           rest.ts, signalr.ts, types.ts
  store/         devices.ts (live waarden, zustand), dashboards.ts, editorPin.ts
  widgets/       Toggle, Dimmer, Thermostat, Sensor, Flow/Mood/Nav + editors.tsx + registry.ts
  components/    Grid, TopBar, SettingsPanel, ManagePanel, PinGate
  pages/         PageScreen (weergave + editor)
Dockerfile, docker-compose.yml, .env.example
```

## Lokaal ontwikkelen

Het snelst met het startscript (Git Bash op Windows):

```bash
./dev-up.sh            # backend + frontend met hot reload, echte Homey uit .env → http://localhost:5173
./dev-up.sh --mock     # zelfde, met een nep-Homey (tools/mock-homey.mjs), geen .env nodig
./dev-up.sh --docker   # de productie-container, zoals op de server → http://localhost:8080
```

De ontwikkeldatabase staat in `data/dev.db` (met `--mock`: `data/dev-mock.db`). Ctrl+C stopt alles.

Handmatig kan ook. Vereist: .NET 10 SDK en Node 24.

```bash
# backend (poort 5080) – configureer Homey via user-secrets
cd backend/HomeyDash.Api
dotnet user-secrets init
dotnet user-secrets set "Homey:BaseUrl" "http://192.168.1.50"
dotnet user-secrets set "Homey:ApiKey"  "<jouw key>"
dotnet run --urls http://localhost:5080        # Swagger: http://localhost:5080/swagger

# frontend (poort 5173, proxyt /api en /hubs naar 5080)
cd frontend && npm install && npm run dev
```

Tests: `cd frontend && npm test` (vitest, regels in `src/lib`) en `dotnet test backend/HomeyDash.Api.Tests -c Release` (parsers van Buienradar, EnergyZero en afvalkalender; `-c Release` zodat een draaiende `dotnet watch` niet in de weg zit).

Migratie toevoegen na een modelwijziging: `dotnet tool restore && dotnet ef migrations add <Naam> --project backend/HomeyDash.Api --output-dir Data/Migrations`.
Migraties worden bij het opstarten automatisch toegepast.

## API

| Methode | Route | Doel |
|---|---|---|
| GET/POST/PUT/DELETE | `/api/dashboards[/{id}]` | Dashboards (POST maakt meteen een pagina "Home") |
| GET/POST/PUT/DELETE | `/api/pages[/{id}]` | Pagina's (GET bevat widgets) |
| PUT | `/api/pages/{id}/layout` | Alle widgetposities in één keer |
| POST/PUT/DELETE | `/api/widgets[/{id}]` | Widgets |
| GET | `/api/homey/devices`, `/flows`, `/moods`, `/zones` | Keuzelijsten voor de editor |
| GET | `/api/homey/state` | Snapshot van alle waarden (na (re)connect) |
| PUT | `/api/homey/devices/{id}/capabilities/{cap}` | `{ "value": true }` |
| POST | `/api/homey/flows/{id}/trigger?advanced=true` | Flow starten |
| POST | `/api/homey/moods/{id}/activate` | Mood activeren |
| GET / POST | `/api/config/export`, `/api/config/import` | JSON-back-up (import vervangt alles) |
| GET / POST | `/api/config/editor`, `/api/config/editor/verify` | Editor-pincode |
| GET | `/api/homey/insights`, `/api/homey/insights/entries?uri=&id=&resolution=` | Insights-logs (alleen getallen) en meetpunten voor de grafiek |
| GET | `/api/homey/notifications?take=5` | Homey-meldingen, nieuwste eerst |
| GET / PUT | `/api/homey/variables[/{id}]` | Logica-variabelen; PUT `{ "value": … }` |
| GET / PUT | `/api/settings` | Schermsettings (screensaver, nachtmodus, weer, agenda's, pop-up-regels, stroomprijs-opslag, afvalkalender). PUT vraagt de pincode; agenda- en afvallinks alleen zichtbaar met pincode |
| GET | `/api/weather`, `/api/weather/geocode?q=` | Weer via Open-Meteo (10 min cache), plaats zoeken |
| GET | `/api/rain` | Buienradar: regen komende 2 uur per 5 minuten voor de weerlocatie (5 min cache, 204 zonder locatie) |
| GET | `/api/energy-prices` | Stroomprijs per uur vandaag en morgen via EnergyZero, incl. btw + opslag uit Instellingen (30 min cache) |
| GET | `/api/waste?days=14` | Ophaaldagen uit de afvalkalender (iCal), `[{ date, type }]`; 204 zonder link |
| GET | `/api/calendar?days=7` | Afspraken uit de iCal-links en verbonden Google- en Outlook-agenda's (5 min cache) |
| GET | `/api/google/status` · POST `/api/google/connect` · GET `/api/google/callback` | Google Agenda koppelen (OAuth); pagina: `/instellingen/agendas` |
| GET | `/api/microsoft/status` · POST `/api/microsoft/connect` · GET `/api/microsoft/callback` | Outlook-agenda koppelen (OAuth); pagina: `/instellingen/agendas` |
| GET | `/api/spotify/status` · POST `/api/spotify/connect` · GET `/api/spotify/callback` · POST `/api/spotify/complete` · DELETE `/api/spotify/account` | Spotify koppelen (OAuth, pincode); pagina: `/instellingen/spotify` |
| GET | `/api/spotify/devices`, `/player`, `/playlists`, `/search?q=` | Spotify Connect-speakers, wat er speelt, je playlists, zoeken |
| PUT / POST | `/api/spotify/play` `{ deviceId?, contextUri?, trackUri? }`, `/pause`, `/next`, `/previous`, `/volume` `{ percent, deviceId? }`, `/transfer` `{ deviceId, play }` | Afspelen en bedienen (Premium nodig; zonder pincode, net als apparaten) |
| GET | `/api/photos`, `/api/photos/{naam}` | Foto's voor de fotolijst |
| POST | `/api/display/popup` | `{ "stream": "voordeur", "seconds": 30, "title": "Deurbel" }`: camera-pop-up op alle wandschermen |
| WS | `/hubs/homey` | `CapabilitiesChanged(changes[])`, `HomeyStatus(online)`, `SettingsChanged`, `ShowCamera(popup)`, `SpotifyState(player)` |

Homey-fouten komen terug als **502** met de reden van Homey erin.
Endpoints die de indeling wijzigen vragen header `X-Editor-Pin` als `Editor:Pin` is ingesteld.

## Widget-config (`config` JSON)

| Type | Config |
|---|---|
| Toggle | `{ deviceId, capability }` (setbare boolean, meestal `onoff`) |
| Dimmer | `{ deviceId }` → `dim` (0–1) + `onoff` |
| LightGroup | `{ deviceIds: [] }`: tik = alles aan/uit; schuif = dimbare lampen op dat niveau, niet-dimbare lampen blijven zoals ze zijn; 0% = hele groep uit (logica in `widgets/lightGroup.ts`) |
| Thermostat | `{ deviceId }` → `target_temperature` + `measure_temperature` |
| Sensor | `{ deviceId, capability }` (elke leesbare capability) |
| FlowButton | `{ flowId, advanced }` |
| MoodButton | `{ moodId }` |
| Camera | `{ stream }`: naam van de stream in go2rtc. Live via go2rtc's `stream.html` (WebRTC → MSE → HLS → MJPEG), direct van go2rtc naar de browser; stopt als het scherm uit/verborgen is; tik = volledig scherm |
| NavTile | `{ targetDashboard, targetPage? }`: **slugs**, geen ids, zodat export/import blijft werken |
| Clock | `{ showSeconds? }`: groot vanaf 2 hoog |
| Weather | `{}`: locatie staat in Instellingen. Uurverwachting vanaf 4×4, dagverwachting vanaf 3 hoog of 5 breed |
| Calendar | `{ days }`: agenda's staan in Instellingen |
| Energy | `{ series: [{ logUri, logId, title, units? }], resolution }`: 1–4 Insights-logs. Eén lijn = vlakgrafiek met groot getal; meer lijnen = legenda, tweede eenheid op de rechteras (max 2 eenheden). Oude widgets met `{ logUri, logId, logTitle, units }` werken nog als één lijn. `resolution`: `lastHour`, `last6Hours`, `last24Hours`, `today`, `yesterday`, `last7Days`, `thisWeek`, `last31Days` |
| Notifications | `{ count }` |
| Media | `{ deviceId }`: `speaker_playing`, `speaker_prev/next`, `volume_set`, `volume_mute`, toont `speaker_track/artist`. Met `source: "spotify"`: `{ spotifyDeviceId?, spotifyFavorites?: [{ uri, kind, name, subtitle, imageUrl }] }`, zie [Spotify](#spotify) |
| Cover | `{ deviceId }`: `windowcoverings_state` (omhoog/stop/omlaag) en vanaf 3 hoog een schuif voor `windowcoverings_set` |
| Slider | `{ deviceId, capability }`: elke instelbare getal-capability (min/max/step van Homey) |
| Variable | `{ variableId, step? }`: ja/nee = schakelaar, getal = −/+, tekst = tik om te wijzigen |
| HouseStatus | `{ batteryThreshold? }` (standaard 20): lampen aan (tik = uit), onbereikbare apparaten, bijna lege batterijen, knop "Alle lampen uit". Verborgen apparaten tellen niet mee |
| Rain | `{}`: Buienradar voor de weerlocatie uit Instellingen |
| EnergyPrice | `{}`: prijs nu, staafjes per uur (vandaag + morgen), goedkoopste 3 uur achter elkaar |
| Waste | `{}`: afvalkalender uit Instellingen; vandaag/morgen vallen op |
| Timer / Alarm | `{}`: bewaard in de browser van dát scherm (localStorage), gaan af met geluid op dat scherm |

Alle types kennen ook `icon` (emoji). Nieuw widgettype: component + editor + regel in `widgets/registry.ts` + naam in `Models/Entities.cs` (`WidgetTypes`). Geen migratie nodig.

## Deployment op Proxmox

1. **LXC**: Debian 12/13, 1 core, 512 MB–1 GB RAM, 4 GB disk, `nesting=1` (en `keyctl=1` bij een unprivileged container) voor Docker.
2. Docker installeren (`curl -fsSL https://get.docker.com | sh`), repo erop zetten.
3. `cp .env.example .env` en invullen.
4. `docker compose up -d --build`. Daarna `http://<lxc-ip>` (poort 80; andere poort via `HTTP_PORT` in `.env`).
   **Vaste naam in plaats van IP**: installeer in de LXC `avahi-daemon` (`apt install -y avahi-daemon`). Het dashboard is dan te bereiken op
   `http://<hostname-van-de-lxc>.local`, bijv. `http://homey-dashboard.local`, ook als het IP verandert. Geef de LXC in de router toch
   een vaste DHCP-reservering, zodat het adres nooit dubbel uitgedeeld wordt.
5. Back-up: de knop "Exporteren (JSON)" in de editor (`GET /api/config/export`). De database staat in het Docker-volume `homeydash-data`.

Niet doorzetten op je router. Voor toegang van buiten: Tailscale/WireGuard.

**Kiosk-tablet**: Android met Fully Kiosk Browser, of een iPad.

**iPad schermvullend**: open de app in Safari → Deel-knop → **Zet op beginscherm**. Staat daar een schakelaar *Open als webapp*, laat die aan.
Open het dashboard daarna **altijd via dat icoon**, niet via Safari. Alleen dan zijn er geen adresbalk en tabbladen. Vergrendel het zo nodig met Begeleide toegang (Instellingen → Toegankelijkheid).
**Oude iPad (iOS 12 en ouder dan Safari 16.4)**: die krijgt vanzelf een omgezette versie van het dashboard. Die bestaat alleen in de build (Docker of `npm run build`), niet op de ontwikkelserver op poort 5173: test zo'n iPad dus via poort 8080 of `npx vite preview --host` (poort 4173). Start het dashboard niet, dan staat na 10 seconden de foutmelding op het scherm.

In een gewone Safari-tab staat er een ⛶-knop in de bovenbalk voor volledig scherm. Safari laat dat los zodra je de pagina herlaadt of de iPad vergrendelt.

**Als app installeren (gratis, zonder app store)**: het dashboard is een PWA. Na installatie opent het met een eigen icoon, schermvullend en zonder adresbalk.
- **iPhone/iPad**: zie hierboven (Safari → Deel → Zet op beginscherm).
- **Android**: open het in Chrome → menu ⋮ → **Toevoegen aan startscherm** (of **App installeren**).
- **Windows/macOS**: open het in Chrome of Edge → het installeer-icoon rechts in de adresbalk, of menu → **App installeren**.

Chrome en Edge maken alleen een echte app (eigen venster, geen adresbalk) als het dashboard via `https` of `localhost` opent. Via `http://<lxc-ip>` wordt het op Android en desktop een snelkoppeling die in de browser opent; iOS maakt er wel altijd een webapp van.
Gratis https: zet [Tailscale](https://tailscale.com) op de LXC en draai `tailscale serve --bg 80`. Het dashboard staat dan op `https://<naam>.<tailnet>.ts.net`, op al je apparaten met Tailscale, ook buitenshuis. Dat adres werkt ook als redirect-URI voor de Google- en Outlook-koppeling. Start het koppelen dan ook vanaf dat https-adres.

Blijft `tailscale up` hangen op *failed to connect to local tailscaled*, kijk dan met `journalctl -u tailscaled -n 20`. Staat daar `open /dev/net/tun: no such file or directory`, dan heeft de LXC geen tun-apparaat. Laat Tailscale dan zonder tun draaien; voor `tailscale serve` is dat genoeg:

```bash
sed -i 's|^FLAGS=.*|FLAGS="--tun=userspace-networking"|' /etc/default/tailscaled
systemctl reset-failed tailscaled && systemctl restart tailscaled
tailscale up
```

Zet daarna in de [Tailscale-adminconsole](https://login.tailscale.com/admin/dns) **MagicDNS** en **HTTPS Certificates** aan, anders kan `tailscale serve` geen certificaat maken.

**Nooit ingezoomd**: dubbeltikken en knijpen zoomen niet in, en tekstvelden zoomen niet in als je erop tikt. Raakt de pagina toch ingezoomd, dan springt ze direct terug naar 100%.
**Vegen naar links/rechts** gaat naar de volgende/vorige pagina. De puntjes onderaan laten zien waar je bent. Op schuiven en in de grafiek veeg je niet van pagina.

## Camera's (go2rtc)

Zet `GO2RTC_URL` in `.env`, bijvoorbeeld `http://192.168.1.70:1984`. Gebruik het adres zoals je **tablet** het bereikt (LAN-IP, geen `localhost`):
de video gaat rechtstreeks van go2rtc naar de browser, niet via de backend. De backend vraagt alleen `GET /api/streams` op voor de keuzelijst (`GET /api/cameras`).

- WebRTC heeft ook go2rtc's WebRTC-poort nodig (standaard 8555). Werkt dat niet, dan valt go2rtc terug op MSE via de websocket.
- **Oude iPad (iOS 12) als app op het beginscherm** start video niet vanzelf (je ziet een afspeelknop). Geef zo'n camera in go2rtc een MJPEG-broertje, dan pakt het dashboard daar vanzelf die: `deurcamera_mjpeg: ffmpeg:deurcamera#video=mjpeg` (go2rtc heeft daarvoor ffmpeg nodig).
- Elke live tegel is een eigen videostream die de tablet moet decoderen. Op een oudere tablet zijn 2–4 camera's per pagina een redelijke grens.
- Niet getest tegen een echte go2rtc. Wel bekend: `/api/streams`, `/api/frame.jpeg?src=` en `/stream.html?src=&mode=`.

## Spotify

Speel muziek af op elke **Spotify Connect**-speaker in huis (Sonos, Google/Chromecast, receivers, de pc), ook als die niet in Homey zit. Afspelen en bedienen vraagt **Spotify Premium**.

1. Maak op [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) een app (*Web API*) met als Redirect URI precies `http://127.0.0.1:80/api/spotify/callback`.
   Spotify accepteert alleen `https://` of `http://127.0.0.1` mét poortnummer, nooit een LAN-IP. Log je niet in op de server zelf, dan bereikt die redirect de server toch niet (je plakt het adres); de poort moet dan alleen overeenkomen met `SPOTIFY_REDIRECT_URI`. Draait het dashboard op een andere poort, zet dan die poort erin én in `SPOTIFY_REDIRECT_URI`.
2. Zet `SPOTIFY_CLIENT_ID` en `SPOTIFY_CLIENT_SECRET` in `.env` en herstart (`docker compose up -d`).
3. Open **⚙ Instellingen → Spotify** en klik op *Verbinden met Spotify*. Op de server zelf (`http://127.0.0.1`) kom je vanzelf terug.
   Vanaf een tablet of andere pc opent Spotify na het inloggen `http://127.0.0.1/…`, dat daar niet laadt. Plak dat adres uit de adresbalk in het veld op de pagina; de server maakt de koppeling af. Dat is eenmalig.
4. Zet een **Speaker**-tegel op *Bron: Spotify*. Kies in de editor eventueel een standaard-speaker en vaste favorieten.

De tegel toont hoes, titel, artiest, voortgang en speaker, met vorige/afspelen/volgende en (vanaf 3 hoog) volume. **☰** opent de kiezer: speaker kiezen of de muziek ernaartoe verplaatsen, en afspelen uit Favorieten, je Playlists of Zoeken.
De server vraagt Spotify elke 5 s (15 s als er niets speelt) wat er speelt, alleen zolang er een dashboard open is, en stuurt het via SignalR naar alle schermen.

- Het vernieuwingstoken staat in `data/spotify.json` en gaat nooit naar de browser. Ontkoppelen verwijdert het; helemaal intrekken via spotify.com/account/apps.
- Spotify toont alleen speakers die kort geleden actief waren. Staat een speaker er niet bij, speel er één keer iets op af via de Spotify-app.
- Een nieuwe app staat in *Development mode*: alleen gebruikers die je onder *User Management* toevoegt kunnen inloggen. Voor één huishouden is dat genoeg.
- Lokaal ontwikkelen (`./dev-up.sh`): voeg ook `http://127.0.0.1:5173/api/spotify/callback` toe aan de Spotify-app.
- Niet getest tegen de echte Spotify-API (geen account in de ontwikkelomgeving); de endpoints volgen de publieke Web API-documentatie.

## Wandscherm (Nest Hub-vervanger)

Open op de tablet **⚙ Instellingen** en vink **"Dit apparaat is een wandscherm"** aan. Dat wordt per browser onthouden.
Alleen wandschermen krijgen:

- **Screensaver**: na X minuten niets aanraken een grote klok met datum, weer en de volgende afspraak. De inhoud schuift elke minuut een paar pixels tegen inbranden. Een tik sluit hem; die tik gaat niet door naar de tegel eronder.
- **Fotolijst**: zet foto's (.jpg/.png/.webp/.gif) in de map `photos/` naast `docker-compose.yml`. Die wordt read-only gekoppeld op `/photos`.
- **Nachtmodus**: tussen twee tijden ligt er een donkere laag over het scherm. Een browser kan de echte schermhelderheid niet regelen; met Fully Kiosk kun je daarnaast de schermhelderheid via een schema zetten.
- **Camera-pop-ups**: een regel als "Als *Deurbel* `alarm_generic` aan gaat → toon *voordeur* 30 s met gong". Dit werkt op elke ja/nee-capability of ja/nee-variabele, op de overgang van uit naar aan, met 20 s rust ertussen.
  Heeft je deurbel geen capability die aan gaat (alleen een flow-trigger), gebruik dan een Homey-flow met een HTTP-kaart: `POST http://<dashboard>/api/display/popup` met `{ "stream": "voordeur", "seconds": 30, "title": "Deurbel" }`.

Timers en wekkers werken op elk scherm, ook zonder het vinkje. Geluid mag pas na de eerste aanraking van het scherm; dat is een browserregel. Op een kiosk-tablet gebeurt dat vanzelf.

**Agenda**: elke iCal-link werkt. Bij Google Agenda vind je die onder Instellingen → je agenda → *Geheim adres in iCal-indeling*. Die links zijn geheim: de API geeft ze alleen terug met de editor-pincode, en een export zonder pincode laat ze leeg.

**Outlook-agenda koppelen** (optioneel, voor Outlook.com, Microsoft 365 en werk- of schoolaccounts):

1. Registreer een app in [Microsoft Entra ID](https://entra.microsoft.com) (App-registraties, Nieuwe registratie). Kies bij ondersteunde accounttypen *Accounts in any organizational directory and personal Microsoft accounts*.
2. Voeg het platform **Web** toe met als redirect-URI `https://<jouw-dashboard>/api/microsoft/callback`.
3. Geef bij API-machtigingen de *delegated permission* `Calendars.Read` (Microsoft Graph).
4. Maak onder Certificaten en geheimen een client secret aan.
5. Zet `MICROSOFT_CLIENT_ID` en `MICROSOFT_CLIENT_SECRET` in `.env` (en `MICROSOFT_REDIRECT_URI` als het dashboard achter een proxy of domein staat) en start opnieuw. Koppel daarna het account bij Instellingen → Agenda's.

Microsoft accepteert alleen een `https`-redirect-URI, of `http` op `localhost`. Open het dashboard dus via https (of via `localhost`); een adres als `http://192.168.1.20` werkt niet. Staat een werkaccount de koppeling niet toe, vraag dan je IT-beheerder om toestemming, of publiceer de agenda als iCal-link: Outlook → Instellingen → Agenda → Gedeelde agenda's → Een agenda publiceren → ICS-link, en voeg die toe als gewone iCal-link.

**Weer**: Open-Meteo, gratis en zonder sleutel. De backend moet daarvoor naar `api.open-meteo.com` en `geocoding-api.open-meteo.com` kunnen.

Zet `TZ` in `.env` (standaard `Europe/Amsterdam`). Die bepaalt wat "vandaag" is in de agenda.

## Homey: wat geverifieerd is en wat niet

Geverifieerd tegen de HomeyAPIV3Local-documentatie (athombv.github.io/node-homey-api):

- `GET /api/manager/devices/device`, `PUT …/device/:id/capability/:cap` met body `{ value }`
- `GET /api/manager/flow/flow` + `/advancedflow`, `POST …/:id/trigger`
- `GET /api/manager/moods/mood`, `POST /api/manager/moods/mood/:id/set`
- `GET /api/manager/zones/zone`
- `GET /api/manager/insights/log`, `GET …/log/:uri/:id/entry?resolution=`
- `GET /api/manager/notifications/notification`
- `GET /api/manager/logic/variable`, `PUT …/variable/:id`

**Niet** geverifieerd, controleer dit op je eigen installatie:

- **Poort van de Self-Hosted Server.** Daarom is `HOMEY_BASE_URL` een volledige URL. Probeer eerst het IP zonder poort.
- **Of de SHS `Authorization: Bearer <API-key>` accepteert** zoals een Homey Pro. Test het met
  `curl -H "Authorization: Bearer $KEY" http://<homey>/api/manager/zones/zone`.
- **De `triggerable`-eigenschap op flows.** Ontbreekt die, dan behandelt de app de flow als startbaar.
- **Scopes van de API-key.** Nodig zijn: devices (lezen + bedienen), flows (lezen + starten), moods (lezen + zetten), zones (lezen),
  en voor de nieuwe widgets ook insights (lezen), notifications (lezen) en logic (lezen + schrijven).
- **Vorm van het antwoord van `GET /api/manager/insights/log/:uri/:id/entry`.** Dat staat niet in de documentatie. De backend leest
  `{ values: [{ t, v }] }`, `[[t, v]]` en een losse array. Blijft de grafiek leeg terwijl Homey wel data heeft, kijk dan naar het ruwe antwoord.
- **Body van `PUT /api/manager/logic/variable/:id`.** De backend stuurt eerst `{ variable: { value } }` en bij 400/422 `{ value }`.
- **Hoe `id` en `uri` van Insights-logs eruitzien.** Als het id begint met `<uri>:`, haalt de backend dat stuk eraf.

## Later: realtime in plaats van polling

`HomeyPoller` pollt elke 2 s zolang er een browser verbonden is en elke 30 s als niemand kijkt.
Homey heeft een realtime socket (socket.io). Vervang de poller daardoor zodra je de events hebt nagekeken;
`DeviceStateCache` en de SignalR-kant blijven hetzelfde.

## Licentie

Homey Dashboard is gratis en open-source onder de [MIT-licentie](LICENSE): je mag het gebruiken, aanpassen
en verspreiden, ook commercieel, zolang de copyright-melding blijft staan. Er is geen garantie.

Bijdragen zijn welkom: open een issue of een pull request. Homey is een merk van Athom B.V.;
dit project is onafhankelijk en niet door Athom gemaakt of goedgekeurd.
