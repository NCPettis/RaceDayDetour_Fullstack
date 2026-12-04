// import ical, { ICalCalendarMethod } from 'ical-generator';
// import http from 'node:http';

// fetch(`https://api.runsignup.com/rest/races?format=json&events=F&race_headings=F&race_links=F&include_waiver=F&include_multiple_waivers=F&include_event_days=F&include_extra_date_info=F&include_giveaway_details=F&page=1&results_per_page=50&sort=name+ASC&start_date=today&only_partner_races=F&search_start_date_only=F&only_races_with_results=F&city=Philadelphia&state=PA&country=US&distance_units=K`)
//         .then(response => response.json())
//         .then((hospitals) => {})

/*ISSUES: 

1. Detours not accounting for days between start_date_time and end_date_time
2. Races that occur over multiple days might not be taking in detours on all days

*/

const demoDetours = require("../septa-detours-11-25-26.json");
const useDemo = false;

const SEPTA_URL = `https://www3.septa.org/api/BusDetours/index.php`;

const parseDate = (str) => {

    const d = new Date(str);
    return isNaN(d) ? null : d;
}

async function loadDetours(){
     if(useDemo) return demoDetours;
     const response = await fetch(SEPTA_URL);
     return response.json();

}

async function getDetoursForRace(raceDay, street){

    const dayStart = new Date(raceDay.getFullYear(), raceDay.getMonth(), raceDay.getDate());
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

    const septaData = await loadDetours();

    const allRoutes = [];
    (Array.isArray(septaData) ? septaData : []).forEach((route) =>{
        (route.route_info || []).forEach((info) => {
            allRoutes.push({
                id: allRoutes.length,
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

    // const response = await fetch(SEPTA_URL);
    // const detours = await response.json();
    const streetName = (street || "").replace(/^\d+\s*/, "").trim().toLowerCase();
    //d+ to remove the address nums and s* to remove the space after the num address
    const nearStreet = onDate.filter((d) => streetName && `${d.start_location} ${d.current_message}`.toLowerCase().includes(streetName));
    const others = onDate.filter((d) => !nearStreet.includes(d));
    return {nearStreet, others};



}




module.exports = {
    getHome: (req, res) => {
        res.render("index", { races: []});
    },
     

    findRaces: async (req, res) => {

    const zipcode = req.query.search;

    try{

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

        const response = await fetch (`https://api.runsignup.com/rest/races?${params}`, {
            headers: {'X-RSU-API-REG-SECRET': process.env.API_SECRET},
        });

        const data = await response.json();
        console.log(data)
        res.render("index", {races: data.races});

    }catch (err){
        console.log(err);
       
    }
},

    getRoute:  async (req, res) => {
        const { name, date, street, location, url} = req.query;

        const [month, day, year] = (date || "").split("/").map(Number);
            if (!month || !day || !year){
                return res.status(400).send("Missing race name or date")
            }
        const raceDay = new Date(year, month -1, day);

        let detours = { nearStreet: [], others: []};

        try{
            detours = await getDetoursForRace(raceDay, street);
        }catch (err){
            console.log("Septa fetch fail", err)
        }

        res.render("route", {
            race: {
                name,
                date, 
                location,
                url
            },
            detours
        });



    }
    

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
    