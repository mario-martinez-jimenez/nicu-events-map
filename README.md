# U.S. neonatal care maps

[Open the U.S. NICU inventory and events map](https://mario-martinez-jimenez.github.io/nicu-events-map/facility-access/).

The 2011–2024 panel covers the 50 states and the District of Columbia. It contains 31,934 hospital-years for 2,281 reporting IDs. The map shows 1,871 distinct locations, including 1,783 linked to the panel and 88 with map evidence only. Of the panel-linked locations, 88 are Level I nursery references. See the [counts by neonatal level and event](facility-access/README.md#hospital-locations-neonatal-levels-and-events).

The map shows the full project inventory continuously. Light green identifies listings without a recorded event, dark green an opening, red a closure, and orange a capacity change. A documented closure stays red until a documented NICU reopening or receiving-campus transfer. Other colors retain independently documented event history; dashed markers identify survey signals only. Select a hospital for its event history, dates, references and qualifications. Search and state are the only filters. Capacity cards show reported bed totals, increments and care-level changes with sources. Rooms, bays and licensed beds retain their stated meaning; unknown before/after values remain explicit. Marker colors describe historical records, not current operating status.

An earlier release preserved 3,439 source listings consolidated into **2,313 hospital profiles**, each with one dot and a sourced location. It includes 1,092 hospitals without a recorded event. Matching source names, original addresses, bed definitions, levels, dates, histories and references remain in the same profile. All 403 formerly unmapped listings retain their coordinate review; two composite source records attach to their named hospitals without adding extra dots. The [source crosswalk](facility-access/hospital-source-crosswalk.csv) and [duplicate audit](facility-access/hospital-duplicate-check.json) document the identity decisions.

Every dot tooltip and profile shows a reported NICU level with source date/basis, or **Unknown**. The level and event tables give the counts for the current panel-linked campuses. Levels are source-reported and do not establish that a closed NICU is operating. The yearly operating-status series carries a documented closure forward until documented NICU reopening, resumption or receiving-campus transfer. An annual Established classification means no qualifying annual event; it cannot reopen a NICU. Survey signals, capacity changes and later directory snapshots cannot reset a closure. Admissions suspensions remain distinct. See the [operating-status audit](facility-access/operating-status-audit.json) and [beds, levels and capacity audit](facility-access/source-evidence-audit.json).

The current annual panel covers 2,281 reporting records and 31,934 hospital-years (2011–2024), alongside the directory and dated monthly service evidence. Annual survey signals do not establish clinical event dates. Source details preserve closure bounds, temporary interruptions, source milestones and reviews that supersede a survey year. The inventory is a research compilation with ongoing national coverage and identity review. Raw survey responses remain in the research workbook.

The hospital profiles include reviews of 406 original AHA closure signals and 465 opening signals across 558 reporting hospitals. The reviews link clinical findings, administrative observations and search leads. Independent clinical records added 17 milestones across 16 hospital-years, including an interruption and a resumption in a single year.

The third archive review covered 348 closure and 413 opening signals across 490 reporting hospitals. It added ten dated clinical milestones and a closure observed by July 2024. The review records the geographic campus, care tier, precision of the date and links to the underlying evidence. A documented closure bound appears with “by” in the profile.

Public UI: `facility-access/index.html`, `inventory.css`, `inventory.js` and `inventory-locations.json`. The reviewed coordinate CSV is downloadable from the page. State outline fills sit below USGS street-map tiles so zoomed streets remain visible; bundled Census roads provide a fallback when live tiles fail. Earlier source assets and evidence files remain available.

## Earlier shared map

The original viewer at the repository root uses an encrypted map payload. The complete share link is required to decrypt the map. No access key or research-project files are stored here.

The access key stays in the URL fragment and is not sent to the hosting server. Anyone with the complete link can open and forward the map. Search-engine exclusions are advisory; access to the map contents is protected by AES-256-GCM encryption.
