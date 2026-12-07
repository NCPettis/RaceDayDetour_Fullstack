const mapData = JSON.parse(document.getElementById('map').dataset.map);

const map = L.map("map").setView([39.9526, -75.1652], 12);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap contributors",
}).addTo(map);

const bounds = [];

function addDetours(list, color){
    list.filter((d) => d.lat !=null). forEach((d) => {
        const popup = document.createElement("div");
        popup.textContent = `Route ${d.route_id}: ${d.reason} at ${d.start_location}`;

        L.circleMarker([d.lat, d.lng], {
            radius: 8, color, fillColor: color, fillOpacity: 0.8,
        }).addTo(map).bindPopup(popup);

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