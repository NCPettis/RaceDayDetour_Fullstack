const mongoose = require("mongoose");

const SavedRouteSchema = new mongoose.Schema({
    user: {type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    raceName: String, 
    raceDate: Date,
    location: String,
    raceUrl: String,
    routePoints: [{lat: Number, lng: Number}],


    detours:[{ 
        route_id: String, 
        route_direction: String, 
        reason: String, 
        start_location: String, 
        lat: Number, 
        lng: Number, 
        start_date_time: String, 
        end_date_time: String, 
    }], 
    createdAt: {type: Date, default: Date.now},
});

module.exports = mongoose.model("SavedRoute", SavedRouteSchema);