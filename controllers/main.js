// import ical, { ICalCalendarMethod } from 'ical-generator';
// import http from 'node:http';

// fetch(`https://api.runsignup.com/rest/races?format=json&events=F&race_headings=F&race_links=F&include_waiver=F&include_multiple_waivers=F&include_event_days=F&include_extra_date_info=F&include_giveaway_details=F&page=1&results_per_page=50&sort=name+ASC&start_date=today&only_partner_races=F&search_start_date_only=F&only_races_with_results=F&city=Philadelphia&state=PA&country=US&distance_units=K`)
//         .then(response => response.json())
//         .then((hospitals) => {})

/*ISSUES: 

1. Detours not accounting for days between start_date_time and end_date_time
2. Races that occur over multiple days might not be taking in detours on all days

*/


const SavedRoute = require("../models/SavedRoute")
const demoDetours = require("../septa-detours-11-25-26.json");
const useDemo = false;

const SEPTA_URL = `https://www3.septa.org/api/BusDetours/index.php`;

const geocodioUrl = "https://api.geocod.io/v2.2/geocode";
const geoCache = new Map();
const abbreviations = {JFK: "John F Kennedy Blvd"};
const overrides = {};

 let maxPinMiles= 30;
 let nearRaceMiles= 2;

const parseDate = (str) => {

    const d = new Date(str);
    return isNaN(d) ? null : d;
}

async function loadDetours() {
    if (useDemo) return demoDetours;
    const response = await fetch(SEPTA_URL);
    return response.json();

}

async function getDetoursForRace(raceDay, street, location) {

    const dayStart = new Date(raceDay.getFullYear(), raceDay.getMonth(), raceDay.getDate());
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

    const septaData = await loadDetours();

    const allRoutes = [];
    (Array.isArray(septaData) ? septaData : []).forEach((route) => {
        (route.route_info || []).forEach((info) => {
            allRoutes.push({
                id: allRoutes.length,
                route_id: route.route_id,
                route_direction: info.route_direction,
                reason: (info.reason || "").trim(),
                start_location: (info.start_location || "").trim(),
                end_location: (info.end_location || "").trim(),
                start_date_time: info.start_date_time,
                end_date_time: info.end_date_time,
                current_message: (info.current_message || "").trim(),
            });
        });
    });
    const onDate = allRoutes.filter((d) => {
        const start = parseDate(d.start_date_time);
        const end = parseDate(d.end_date_time);
        return (!start || start < dayEnd) && (!end || end >= dayStart);
    });
        let located = onDate;
        try{ located = await geocodeDetours(onDate);

        }catch(err){
            console.error("Geocoding failed", err);
        }
        
        console.log(located.map((d) => [d.start_location, d.lat, d.lng]));

        let raceSpot = null;
        try{ raceSpot = await geocodeRace(location);

        }catch(err){
            console.error("Race geocoding failed", err);
        }

        const measured = located.map((d) => {
            if (!raceSpot || d.lat == null) 
                return {...d, miles: null};
            const miles = distanceMiles(raceSpot, d);
            return miles > maxPinMiles
                ? {...d, lat: null, lng: null, miles: null}
                : {...d, miles};
        })

    // const response = await fetch(SEPTA_URL);
    // const detours = await response.json();
    const streetName = (street || "").replace(/^\d+\s*/, "").trim().toLowerCase();
    //d+ to remove the address nums and s* to remove the space after the num address
    const nearStreet = measured.filter((d) => raceSpot ? d.miles != null && d.miles <= nearRaceMiles : streetName && `${d.start_location} ${d.current_message}`.toLowerCase().includes(streetName));
    const others = measured.filter((d) => !nearStreet.includes(d));
    return { nearStreet, others, raceSpot };

}

function geocodeQuery (location){
    let text = (location || "").trim();

    // Remove the sticky words - "Old York Rd Btwn 65th Ave & 66th Ave" >>> "Old York Rd & 65th Ave"
    const between = text.match(/^(.+?)\s+(?:btwn|btw|between)\s+(.+?)\s*&/i);
    if (between) text = `${between[1]} & ${between[2]}`;

    Object.entries(abbreviations).forEach(([short , full]) => {

        text = text.replace(new RegExp(`\\b${short}\\b`, "gi"), full);
    });

    return `${text}, Philadelphia, PA`;
}

function isGoodPin (result){
    return Boolean(result && result.accuracy_type === "intersection")
}

async function geocodeDetours(detours){
    const queries = detours.map((d) => geocodeQuery(d.start_location));
    const toFetch = [...new Set(queries)].filter((q) => !geoCache.has(q));

    if(toFetch.length > 0){
        const response = await fetch(
            `${geocodioUrl}?api_key=${encodeURIComponent(process.env.GEOCODIO_API_KEY)}`,
            {method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify(toFetch),
            }
        );
        if (!response.ok) throw new Error(`Geocodio responded ${response.status}`);
        const data = await response.json();

        toFetch.forEach((query, i) => {
            const best = data.results[i]?.response?.results?.[0];
            geoCache.set(query, isGoodPin(best) ? best.location : null);
        });


    }

    return detours.map((d, i) => {
        const spot = overrides[d.start_location] || geoCache.get(queries[i]);
        return {...d, lat: spot ? spot.lat : null, lng: spot ? spot.lng : null};
    });



}

const racePinTypes = ["rooftop", "point", "range_interpolation"];

async function geocodeRace(location){
    if (!location) return null;
    if (geoCache.has(location)) return geoCache.get(location);

    const params = new URLSearchParams ({
        q: location, 
        limit: 1,
        api_key: process.env.GEOCODIO_API_KEY,
    });
    const response = await fetch(`${geocodioUrl}?${params}`);
    if (!response.ok) throw new Error (`Geocodio responded ${response.status}`);

    const data = await response.json();
    const best = data.results?.[0];
    const spot = best && racePinTypes.includes(best.accuracy_type) ? best.location : null;

    geoCache.set(location, spot);
    return spot;
}

//Haversine Formula - straight-line distance between two lat/lng points on a sphere.
function distanceMiles(a, b) {

    const toRad = (deg) => (deg * Math.PI) / 180;
    const R = 3958.8; // Earth's radius in miles
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
}

const cleanPoints = (raw) =>{
    try{
        const pts = JSON.parse(raw || "[]");
        if (!Array.isArray(pts) || pts.length > 200) return [];
        return pts
            .map((p) => ({ lat: Number(p.lat), lng: Number(p.lng)}))
            .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
    }catch {
        return [];
    }
};

module.exports = {
    getHome: (req, res) => {
        res.render("index", { races: [] });
    },

    getProfile: async (req, res) => {
    try {
      const routes = await SavedRoute.find({ user: req.user.id }).sort({ createdAt: -1}).lean();
      console.log(req.user && req.user.constructor.name, Object.keys(req.user.toObject ? req.user.toObject() : req.user));
      res.render("profile.ejs", {user: req.user , routes});
    } catch (err) {
      console.log(err);
      res.status(500).send("Not found")
    }
  },


    findRaces: async (req, res) => {

        const zipcode = req.query.search;

        try {

            const endOfYear = `${new Date().getFullYear()}-12-31`
            const params = new URLSearchParams({
                format: "json",
                start_date: "today",
                end_date: endOfYear,
                sort: "date ASC",
                zipcode,
                radius: 10,
                results_per_page: 50,
                rsu_api_reg: process.env.API_KEY
            });

            const response = await fetch(`https://api.runsignup.com/rest/races?${params}`, {
                headers: { 'X-RSU-API-REG-SECRET': process.env.API_SECRET },
            });

            const data = await response.json();
            console.log(data)
            res.render("index", { races: data.races });

        } catch (err) {
            console.log(err);

        }
    },

    getRoute: async (req, res) => {
        const { name, date, street, location, url } = req.query;

        const [month, day, year] = (date || "").split("/").map(Number);
        if (!month || !day || !year) {
            return res.status(400).send("Missing race name or date")
        }
        const raceDay = new Date(year, month - 1, day);

        let detours = { nearStreet: [], others: [], raceSpot: null };

        try {
            detours = await getDetoursForRace(raceDay, street, location);
        } catch (err) {
            console.log("Septa fetch fail", err)
        }

        res.render("route", {
            race: {
                name,
                date,
                location,
                url, 
                street
            },
            detours
        });



    },

    downloadIcs: async (req, res) => {

        const { name, date, street, location, url } = req.query;

        const [month, day, year] = (date || "").split("/").map(Number);
        if (!name || !month || !day || !year) {
            return res.status(400).send("Missing race name or date");
        }
        const raceDay = new Date(year, month - 1, day)
        const picked = [].concat(req.query.ids || []).map(Number);

        try {
            const { nearStreet, others } = await getDetoursForRace(raceDay, street, location);
            const detours = [...nearStreet, ...others].filter((d) => picked.includes(d.id));

            const detourLines = detours.map((d) => `Route ${d.route_id} (${d.route_direction}): ${d.reason} at ${d.start_location}`);
            const description = detourLines.length ? `detours on race day:\n${detourLines.join("\n")}` : "No detours selected.";

            const { default: ical, ICalAlarmType } = await import("ical-generator");

            const calendar = ical({ name: "Race Day Detour" });

            const event = calendar.createEvent({
                start: raceDay,
                allDay: true,
                summary: name,
                description,
                location,
                url: /^https?:\/\//.test(url) ? url : undefined,
            });

            event.createAlarm({
                type: ICalAlarmType.display,
                trigger: 60 * 60 * 24,
            });

            res.set({
                "Content-Type": "text/calendar; charset=utf-8",
                "Content-Disposition": 'attachment; filename="race.ics"',
            });
            res.send(calendar.toString());

        } catch (err) {

            console.error("couldnt build calendar", err)
            res.status(500).send("couldn't build calendar")
        }


    },

    saveRoute: async (req, res) => {
        const {name, date, street, location, url } = req.body;
        const [month, day, year] = (date || "").split("/").map(Number);

        if(!name || !month || !day || !year) {
            return res.status(400).send("Missing race name or date");
        }
        const raceDay = new Date(year, month -1, day);
        const picked = [].concat(req.body.ids || []).map(Number);

        try{
            const {nearStreet, others} = await getDetoursForRace(raceDay, street, location);
            const chosen = [...nearStreet, ...others].filter((d) => picked.includes(d.id));

            const saved = await SavedRoute.create({
                user: req.user.id, 
                raceName: name,
                raceDate: new Date(Date.UTC(year, month -1, day)),
                location, 
                raceUrl: /^https?:\/\//.test(url) ? url : "",
                routePoints: cleanPoints(req.body.routePoints),
                detours: chosen.map((d) => ({
                    route_id: d.route_id, 
                    route_direction: d.route_direction,
                    reason: d.reason,
                    start_location: d.start_location,
                    lat: d.lat,
                    lng: d.lng,
                    start_date_time: d.start_date_time,
                    end_date_time: d.end_date_time,
                })),
            });
            res.redirect("/profile");
        }catch (err){
            console.error(err);
            res.status(500).send("Couldn't save your route");
        }
    },

    deleteSaved: async (req, res) => {
        try{
            const result = await SavedRoute.deleteOne({ _id: req.params.id, user: req.user.id });
            if (result.deletedCount === 0) return res.status(404).send("Not found");

            req.flash('Route deleted')
                res.redirect("/profile");
            
        }catch (err){
            console.error(err);
            res.status(500).send("Couldn't delete")
        }
    }

    // getSaved: async (req, res) => {
    //     try{
    //         const saved = await SavedRoute.findOne({ _id: req.params.id, user: req.user.id}).lean();
    //         if (!saved) return res.status(404).send('Not found');
    //         res.render("saved", {saved});
    //     }catch (err){
    //         res.status(404).send("Not found")
    //     }
    // }


};

// const http = require('node:http');
// const {ICalCalendarMethod } = require('ical-generator');
// const {ical} = require('ical-generator')

// const calendar = ical({ name: 'my first iCal' });

// A method is required for outlook to display event as an invitation
// calendar.method(ICalCalendarMethod.REQUEST);

//BRING BACK ICAL WHEN WHE HAVE INPUT READY
// const startTime = new Date();
// const endTime = new Date();
// endTime.setHours(startTime.getHours() + 1);
// calendar.createEvent({
//     start: startTime,
//     end: endTime,
//     summary: 'Example Event',
//     description: 'It works ;)',
//     location: 'my room',
//     url: 'http://sebbo.net/',
// });

// http.createServer((req, res) => {
//     res.writeHead(200, {
//         'Content-Type': 'text/calendar; charset=utf-8',
//         'Content-Disposition': 'attachment; filename="calendar.ics"',
//     });

//     res.end(calendar.toString());
// }).listen(3000, '127.0.0.1', () => {
//     console.log('Server running at http://127.0.0.1:3000/');
// })
