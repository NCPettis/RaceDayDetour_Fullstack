const mapData = JSON.parse(document.getElementById('map').dataset.map);

const map = L.map("map").setView([39.9526, -75.1652], 12);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap contributors",
}).addTo(map);

const bounds = [];

const markers = new Map();



function addDetours(list, color){
    list.filter((d) => d.lat !=null). forEach((d) => {
        const popup = document.createElement("div");
        popup.textContent = `Route ${d.route_id}: ${d.reason} at ${d.start_location}`;

        const marker = L.circleMarker([d.lat, d.lng], {
            radius: 8, color, fillColor: color, fillOpacity: 0.8, bubblingMouseEvents: false
        }).addTo(map).bindPopup(popup);

        markers.set(d.id, {marker, detour: d, color});
        bounds.push([d.lat, d.lng]);
    });
}

addDetours(mapData.near, "#d62828");
addDetours(mapData.others, "#6c757d");

if (mapData.race){
    L.marker([mapData.race.lat, mapData.race.lng]).addTo(map).bindPopup("Race location");
    bounds.push([mapData.race.lat, mapData.race.lng]);
}

if (bounds.length) map.fitBounds(bounds, {padding: [30, 30], maxZoom: 15});

const MaxRouteMeters = 300;
const routePoints = []
const routeLine = L.polyline([], {color: "#id4ed8", weight: 4}).addTo(map);
const routeStops = L.layerGroup().addTo(map);
const autoTicked = new Set();
const statusEl = document.getElementById("userRoute");

function pointsAlong (a, b, stepMeters = 100){
    const steps = Math.max(1, Math.ceil(map.distance(a, b) / stepMeters));
    const pts = [];
    for (let i = 0; i <= steps; i++){
        const t = i / steps;
        pts.push(L.latLng(a.lat + (b.lat - a.lat) * t, a.lng + (b.lng - a.lng) * t));
    }
    return pts;
}

function distanceToRoute(d){
    const pin = L.latLng(d.lat, d.lng);

    let samples = routePoints.slice();

    for (let i = 0; i < routePoints.length - 1; i++){
        samples = samples.concat(pointsAlong(routePoints[i], routePoints[i + 1]));
    }
    return Math.min(...samples.map((pt) => map.distance(pin, pt)));
}

function refreshRoute(){
    routeLine.setLatLngs(routePoints);
    routeStops.clearLayers();
    routePoints.forEach((pt) => 
        L.circleMarker(pt, { radius: 5, color: "#1d4ed8", fillColor: "#fff", fillOpacity: 1 }).addTo(routeStops));

    let count = 0 ;
    markers.forEach(({ marker, detour, color }, id) => {
        const near = routePoints.length > 0 && distanceToRoute(detour) <= MaxRouteMeters;
        marker.setStyle(
            near ? {color: "#000", weight: 4, radius: 11, fillColor: "#ffb703" } : {color, weight: 3, radius: 8, fillColor: color }
        );

        const box = document.querySelector(`input[name="ids"][value="${id}"]`);
        if (box){
            if (near && !box.checked) {box.checked = true; autoTicked.add(id);}
            if (!near && autoTicked.has(id)) {box.checked = false; autoTicked.delete(id);}
        }
        if (near) count++;
    });

    statusEl.textContent = routePoints.length === 0 ? "Click the map to trace your route, one point at a time." : `${routePoints.length} point(s) on your route. ${count} detour(s) within ${MaxRouteMeters} meters.`
    document.getElementById("userRoute").value = JSON.stringify(routePoints.map((p) => ({ lat: p.lat, lng: p.lng})));
}

map.on("click", (e) => { routePoints.push(e.latlng); refreshRoute(); });
document.getElementById("undoPoint").addEventListener("click", () => {routePoints.pop(); refreshRoute(); });
document.getElementById("clearRoute").addEventListener("click", () => {routePoints.length = 0; refreshRoute(); });