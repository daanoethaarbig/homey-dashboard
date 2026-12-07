# The Home is built live from Homey's zones, not stored as pages

The app opens on a fixed **Home**: one generated screen per Homey zone (Home › Eerste verdieping › Badkamer), with a widget per device. We build these screens live, on every load, from Homey's zones and devices. We don't generate them once and store them as ordinary dashboard pages. Homey is the source of truth: rename a room or move a lamp in Homey and the dashboard follows, with nothing to sync or regenerate. The price is that the user cannot place widgets freely on these screens. The only tuning is hiding and reordering zones and devices, kept per tablet in the browser. Anyone who wants a hand-made layout uses a regular **Dashboard**, which still exists alongside the Home.

## Considered options

- **Generate once into stored pages**: reuses the existing page and widget editor. It goes stale the moment the Homey layout changes, and "cannot be edited" would have to be enforced on top of an editable model.
- **Stored pages plus periodic re-sync**: keeps edits and freshness, but needs merge rules for every conflict between user edits and Homey changes. That is too much machinery for a home dashboard.

## Consequences

- Hide and order choices are per tablet (localStorage). Clearing the browser or adding a tablet starts from "everything visible, Homey order".
- Choices that point at zones or devices no longer in Homey are ignored, not migrated.
