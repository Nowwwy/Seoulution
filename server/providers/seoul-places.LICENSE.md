# Seoul place search data

`seoul-places.json.gz` contains place names, alternate names, addresses and representative coordinates derived from the BBBike Seoul extract dated December 5, 2026. Coordinates for mapped areas use the center of their bounding box.

© OpenStreetMap contributors. This derived database is available under the [Open Data Commons Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). [OSM attribution and copyright](https://www.openstreetmap.org/copyright)

To refresh, download `Seoul.osm.pbf` from the [BBBike Seoul directory](https://download.bbbike.org/osm/bbbike/Seoul/), install Python's `osmium` package and run `python scripts/build-seoul-places.py Seoul.osm.pbf`.
