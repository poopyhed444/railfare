# Railfare

Compare Amtrak trips in a Chrome side panel. Search by city or station code, check the timetable offline, and sort available fares by total price. No Railfare account, API key, or build step is needed.

## Install

1. [Download Railfare as a ZIP](https://github.com/poopyhed444/railfare/archive/refs/heads/main.zip) and unzip it somewhere you can keep it.
2. In desktop Chrome 116 or later, open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the folder that directly contains `manifest.json`. The GitHub download normally calls it `railfare-main`.
4. Pin **Railfare** in Chrome's extensions menu, then click the train icon. Refresh any Amtrak results tabs you already had open.

For updates, replace the files in the same folder and click **Reload** on the Railfare card in `chrome://extensions`.

## Try a trip

Type a search in the side panel or choose both stations from the suggestions. Check the station code when a city has multiple terminals.

| Search | What to expect |
| --- | --- |
| `Chicago to Milwaukee tomorrow day trip` | Outbound and return trains that get you home the same day |
| `Boston to Portland, ME one way` | Boston's North Station for direct Downeaster service when available |
| `CHI to SEA one way` | Local departure and arrival times, including the arrival day offset |
| `NYP to BAL day trip under $200` | A price limit on the total for your selected travelers when fares are available |

Choose one or two adults. **Full planner** opens a calendar in a separate extension tab. Dates show a matching total fare when available or a count of direct departures. **Price vs. time** shows how much more you would pay for a longer visit or a shorter one-way ride.

## Schedules and prices

**Schedule only** means Railfare has timetable information for the route but lacks a matching fare. A listed train or suggested connection does not guarantee a seat or a through ticket.

- Choose **Amtrak ↗** to open a search for your route and dates. Verify traveler count, class, and final price there. Round-trip estimates add two one-way fares.
- **Read visible fares** reads supported USD listings from visible Amtrak departure results. **Clear scans** removes those session readings. They expire from comparisons after 30 minutes.
- Amtrak restricts automated retrieval. Only use **Scan this trip** or press Enter in the search box if you have permission under [Amtrak's terms](https://www.amtrak.com/planning-booking/policies/web-notices-terms-of-use.html). A scan navigates one visible tab and can be paused or stopped. Railfare never buys tickets.

The bundled historical prices cover New York or Newark and Baltimore for December 24, 2026 through January 3, 2027. They were saved on December 24, 2026. Other routes require a fare check. Walking estimates and the downtown planner are specific to the original corridor.

## Data and privacy

The [U.S. DOT station directory](https://services.arcgis.com/xOi1kZaI0eWDREZv/arcgis/rest/services/NTAD_Amtrak_Stations/FeatureServer/0) contains 1,036 train and bus stops. The bundled [Amtrak GTFS timetable](https://content.amtrak.com/content/gtfs/GTFS.zip) covers a subset of them from December 28, 2026 through December 28, 2027. Connections shown by Railfare allow one change at the same station with a 45-minute to six-hour wait. Confirm service and ticket eligibility with Amtrak.

Search and comparison run locally. Chrome permissions are limited to storage, the side panel, and a content script on Amtrak's departure results page. Opening provider links sends your search to the provider. Railfare has no analytics or remote fare server. The downtown planner can save favorites and imported results separately on your device.

See [the usage guide](README.txt) for scan limits and coverage details. Railfare is an independent project with no Amtrak affiliation.
