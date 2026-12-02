# U.S. neonatal care maps

[Open the U.S. NICU inventory and events map](https://mario-martinez-jimenez.github.io/nicu-events-map/facility-access/).

The map shows the full project inventory continuously. Light green identifies listings without a recorded event, dark green an opening, red a closure, and orange a capacity change. The most recent independently documented event determines the marker color; dashed markers identify survey signals only. Select a hospital for its event history, dates, references and qualifications. Search and state are the only filters. Capacity cards show reported bed totals, increments and care-level changes with sources. Rooms, bays and licensed beds retain their stated meaning; unknown before/after values remain explicit. Marker colors describe historical records, not current operating status.

The combined release contains 3,439 source listings: 3,439 mapped and zero without a map point. It includes 2,186 listings without a recorded event. These are source listings, not a deduplicated national facility census. Existing campus identity links combine records; unresolved source identities remain separate. All 403 previously unmapped listings now have sourced locations: 383 campus coordinates and 20 Census street estimates. Two composite records retain both named campuses. The [coordinate review](facility-access/reviewed-coordinates.csv) provides 405 point rows for the 403 listings, with sources, precision and original fields. Unique street matches and state-checked Census ZCTA points supply supplementary display locations, labeled by precision and linked to their reference. Corrected source fields and multi-campus records are explained in the hospital details.

The underlying annual panel covers 2,712 reporting records and 37,968 hospital-years (2011–2024), alongside the directory and dated monthly service evidence. Annual survey signals do not establish clinical event dates. Source details preserve closure bounds, temporary interruptions, source milestones and reviews that supersede a survey year. The inventory is a research compilation with ongoing national coverage and identity review. Raw survey responses remain in the research workbook.

The hospital profiles include reviews of 406 original AHA closure signals and 465 opening signals across 558 reporting hospitals. The reviews link clinical findings, administrative observations and search leads. Independent clinical records added 17 milestones across 16 hospital-years, including an interruption and a resumption in a single year.

Public UI: `facility-access/index.html`, `inventory.css`, `inventory.js` and `inventory-locations.json`. The reviewed coordinate CSV is downloadable from the page. State outline fills sit below USGS street-map tiles so zoomed streets remain visible; bundled Census roads provide a fallback when live tiles fail. Earlier source assets and evidence files remain available.

## Earlier shared map

The original viewer at the repository root uses an encrypted map payload. The complete share link is required to decrypt the map. No access key or research-project files are stored here.

The access key stays in the URL fragment and is not sent to the hosting server. Anyone with the complete link can open and forward the map. Search-engine exclusions are advisory; access to the map contents is protected by AES-256-GCM encryption.


Hospital/source consolidation, 2 December 2026: 3,439 source listings are displayed as 2,803 hospital locations. All 56,083 source observations, 37,968 distinct hospital-year rows and 871 AHA survey reviews are retained. Hospital profiles include source-specific beds and care levels, dates, definitions and source links, plus the 2011–2024 source/year selector. One hospital has one point; its events, aliases and source records remain together. Download hospital-source-crosswalk.csv and hospital-identity-audit.json for the display mapping and conservation audit.


Duplicate display correction: 2,589 mapped hospital locations; 214 additional duplicate profiles consolidated through equivalent street addresses. Within profiles, 4,974 repeated observation copies are combined, preserving all original source observations, references, hospital-years, bed definitions and conflicting values. National/regional overview is plain; streets appear at zoom 12 and closer, then disappear when zooming back out.
