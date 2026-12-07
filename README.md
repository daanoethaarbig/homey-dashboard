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
| GET / PUT | `/api/settings` | Schermsettings (screensaver, nachtmodus, weer, agenda's, pop-up-regels). PUT vraagt de pincode; agenda-links alleen zichtbaar met pincode |
| GET | `/api/weather`, `/api/weather/geocode?q=` | Weer via Open-Meteo (10 min cache), plaats zoeken |
| GET | `/api/calendar?days=7` | Afspraken uit de iCal-links (5 min cache) |
| GET | `/api/photos`, `/api/photos/{naam}` | Foto's voor de fotolijst |
| POST | `/api/display/popup` | `{ "stream": "voordeur", "seconds": 30, "title": "Deurbel" }`: camera-pop-up op alle wandschermen |
| WS | `/hubs/homey` | `CapabilitiesChanged(changes[])`, `HomeyStatus(online)`, `SettingsChanged`, `ShowCamera(popup)` |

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
| Energy | `{ logUri, logId, logTitle, units, resolution }`: één Insights-log als lijngrafiek (bijv. P1-vermogen). `resolution`: `lastHour`, `last6Hours`, `last24Hours`, `today`, `yesterday`, `last7Days`, `thisWeek`, `last31Days` |
| Notifications | `{ count }` |
| Media | `{ deviceId }`: `speaker_playing`, `speaker_prev/next`, `volume_set`, `volume_mute`, toont `speaker_track/artist` |
| Cover | `{ deviceId }`: `windowcoverings_state` (omhoog/stop/omlaag) en vanaf 3 hoog een schuif voor `windowcoverings_set` |
| Slider | `{ deviceId, capability }`: elke instelbare getal-capability (min/max/step van Homey) |
| Variable | `{ variableId, step? }`: ja/nee = schakelaar, getal = −/+, tekst = tik om te wijzigen |
| Timer / Alarm | `{}`: bewaard in de browser van dát scherm (localStorage), gaan af met geluid op dat scherm |

Alle types kennen ook `icon` (emoji). Nieuw widgettype: component + editor + regel in `widgets/registry.ts` + naam in `Models/Entities.cs` (`WidgetTypes`). Geen migratie nodig.

## Deployment op Proxmox

1. **LXC**: Debian 12/13, 1 core, 512 MB–1 GB RAM, 4 GB disk, `nesting=1` (en `keyctl=1` bij een unprivileged container) voor Docker.
2. Docker installeren (`curl -fsSL https://get.docker.com | sh`), repo erop zetten.
3. `cp .env.example .env` en invullen.
4. `docker compose up -d --build`. Daarna `http://<lxc-ip>:8080`.
5. Back-up: de knop "Exporteren (JSON)" in de editor (`GET /api/config/export`). De database staat in het Docker-volume `homeydash-data`.

Niet doorzetten op je router. Voor toegang van buiten: Tailscale/WireGuard.

**Kiosk-tablet**: Android met Fully Kiosk Browser, of een iPad.

**iPad schermvullend**: open de app in Safari → Deel-knop → **Zet op beginscherm**. Staat daar een schakelaar *Open als webapp*, laat die aan.
Open het dashboard daarna **altijd via dat icoon**, niet via Safari. Alleen dan zijn er geen adresbalk en tabbladen. Vergrendel het zo nodig met Begeleide toegang (Instellingen → Toegankelijkheid).
In een gewone Safari-tab staat er een ⛶-knop in de bovenbalk voor volledig scherm. Safari laat dat los zodra je de pagina herlaadt of de iPad vergrendelt.

**Nooit ingezoomd**: dubbeltikken en knijpen zoomen niet in, en tekstvelden zoomen niet in als je erop tikt. Raakt de pagina toch ingezoomd, dan springt ze direct terug naar 100%.
**Vegen naar links/rechts** gaat naar de volgende/vorige pagina. De puntjes onderaan laten zien waar je bent. Op schuiven en in de grafiek veeg je niet van pagina.

## Camera's (go2rtc)

Zet `GO2RTC_URL` in `.env`, bijvoorbeeld `http://192.168.1.70:1984`. Gebruik het adres zoals je **tablet** het bereikt (LAN-IP, geen `localhost`):
de video gaat rechtstreeks van go2rtc naar de browser, niet via de backend. De backend vraagt alleen `GET /api/streams` op voor de keuzelijst (`GET /api/cameras`).

- WebRTC heeft ook go2rtc's WebRTC-poort nodig (standaard 8555). Werkt dat niet, dan valt go2rtc terug op MSE via de websocket.
- Elke live tegel is een eigen videostream die de tablet moet decoderen. Op een oudere tablet zijn 2–4 camera's per pagina een redelijke grens.
- Niet getest tegen een echte go2rtc. Wel bekend: `/api/streams`, `/api/frame.jpeg?src=` en `/stream.html?src=&mode=`.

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
