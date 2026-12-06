# Homey Dashboard

A wall-tablet dashboard for a Homey smart home: fixed screens generated from Homey's zones, plus dashboards the user lays out by hand.

## Language

**Home**:
The fixed start screen the app always opens on, built live from Homey's zone tree. It cannot be deleted, and its layout cannot be edited; it can only be tuned (see **Hidden**).
_Avoid_: standaard dashboard, home page

**Zone**:
Homey's own term for a node in its location tree. Every zone (except **Hidden** ones) gets a **Zonescherm**.

**Zonescherm**:
The generated screen of one zone: tiles to its child zones, plus a widget for each of its own devices (chosen by device type) and its moods. The **Home** is the Zonescherm of the root zone, with extra info on top.
_Avoid_: room page, zone page

**Verdieping** / **Kamer**:
Informal names for zones at the second and third level in this house. They are not separate concepts: both are just zones with a **Zonescherm**, however deep the tree goes.
_Avoid_: treating floor and room as different screen types

**Zonestatus**:
A short summary on a child-zone tile so you can see what is going on without opening it: lights on, temperature, open doors/windows, motion and alarms. **Hidden** devices do not count.

**Kruimelpad**:
The path from **Home** to the current **Zonescherm** (Home › Eerste verdieping › Badkamer), shown at the top; each part can be tapped. It also tells apart zones with the same name.
_Avoid_: breadcrumbs, back stack

**Dashboard**:
A set of pages the user lays out by hand, alongside the **Home**. Fully editable.
_Avoid_: custom home

**Hidden**:
A zone or device the user chose not to show on the **Zoneschermen**. It still exists in Homey, but on the dashboard it is as if it does not: no tile, no widget, no part of any **Zonestatus**.

**Huisstatus**:
What needs attention in the whole house: lights that are on, devices that are unreachable, batteries running low. Shown as a widget and, summarised, in the **Home-balk**.

**Home-balk**:
One line of chips at the top of the **Home** (rain, power price, waste collection, **Huisstatus**). A chip only appears when it has something to say; tapping it opens the full widget.
_Avoid_: status bar, ticker

**Hoofdfunctie**:
The one capability that decides which widget a device gets on a **Zonescherm** (on/off → switch, dim → dimmer, a measurement → sensor). Other capabilities of that device get no tile of their own.

**Agenda-account**:
A Google or Microsoft (Outlook) login connected to the dashboard. It can be personal or work/school (a Microsoft work/school account or a Google Workspace account). One account holds one or more **Agenda**'s.
_Avoid_: Outlook-koppeling, agendabron

**Agenda**:
One calendar whose events appear on the dashboard: either a calendar inside an **Agenda-account**, or one **iCal-link**. Each has its own colour, can be switched on or off, and has a **Weergave**.
_Avoid_: kalender, agendabron

**iCal-link**:
A published calendar address (.ics) pasted in by hand; an **Agenda** without an **Agenda-account**. The fallback when logging in is not possible.

**Weergave**:
How much of an **Agenda**'s events the wall shows: *volledig* (title and location) or *alleen bezet* (the event shows as "Bezet"). An event marked private in Google or Outlook always shows as "Bezet", whatever the **Weergave**.
_Avoid_: privacy mode

## Relationships

- A **Zone** has zero or more child zones; its **Zonescherm** shows a tile (with **Zonestatus**) per child zone
- The **Home** shows clock, weather, agenda, notifications and tiles to the **Dashboards**, besides its child-zone tiles
- All **Zoneschermen** follow Homey live: renaming or moving something in Homey changes the screens
- A **Zonestatus** counts every non-**Hidden** device in that zone and all zones below it
- **Hiding** and reordering is the only tuning on a **Zonescherm**; it happens in edit mode behind the PIN and belongs to one tablet, not the whole house
- Hiding a zone hides everything below it
- Without tuning, zones follow Homey's own order; devices are grouped by kind (lights, climate, the rest)
- An unavailable device keeps its place on the **Zonescherm**, greyed out
- **Dashboards** exist next to the **Home**: the **Home** has a tile for every **Dashboard**, and every **Dashboard** has a way back to the **Home**
- A zone that disappears from Homey disappears from the dashboard, along with its **Zonescherm**
- **Huisstatus** and **Home-balk** ignore **Hidden** devices, like the **Zonestatus**
- "Lampen uit" on a **Zonescherm** switches off the lights (only lights) in that zone and below; on the **Home** it asks first

- A newly connected **Agenda-account** has only its main **Agenda** switched on
- A new **Agenda** from a work/school account starts as *alleen bezet*; every other **Agenda** starts as *volledig*
- The same event in two **Agenda**'s (same title, start and end) is shown once; if either copy is *alleen bezet*, it shows as "Bezet"
- An **Agenda-account** that lost its login stays listed, with a notice in the agenda widget and "Opnieuw inloggen" in the settings

## Flagged ambiguities

- "home" meant both the Homey root zone and the dashboard start screen: resolved as **Home**, the start screen built from the root zone.
