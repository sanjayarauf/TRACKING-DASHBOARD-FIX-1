const express = require("express");
const cors = require("cors");
const mqtt = require("mqtt");
const axios = require("axios");
const { PrismaClient } = require("@prisma/client");
require("dotenv").config();

const prisma = new PrismaClient();
const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

/* ======================================================
   MQTT CLIENT (IoT → DB)
====================================================== */
const mqttClient = mqtt.connect(process.env.MQTT_BROKER_URL);

mqttClient.on("connect", () => {
  console.log("Connected to MQTT Broker");

  const topics = process.env.MQTT_TOPICS.split(",");
  mqttClient.subscribe(topics, (err) => {
    if (err) console.error("MQTT Subscribe error:", err);
  });
});

// Format data IoT: { vehicleId, lat, lng, speed }
mqttClient.on("message", async (topic, message) => {
  try {
    const data = JSON.parse(message.toString());
    console.log("Received MQTT:", topic, data);

    if (topic === "vehicle/position") {
      await prisma.position.create({
        data: {
          vehicleId: Number(data.vehicleId),
          latitude: data.lat,
          longitude: data.lng,
          speed: data.speed,
        },
      });
    }
  } catch (err) {
    console.error("Error handling MQTT:", err);
  }
});

/* ======================================================
   API ENDPOINTS
====================================================== */

/* GET all vehicles + latest position */
app.get("/api/vehicles", async (req, res) => {
  try {
    const vehicles = await prisma.vehicle.findMany({
      include: {
        positions: {
          orderBy: { timestamp: "desc" },
          take: 1,
        },
      },
    });

    res.json(vehicles);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* GET /api/vehicles/latest */
app.get("/api/vehicles/latest", async (req, res) => {
  try {
    const vehicles = await prisma.vehicle.findMany({
      include: {
        positions: {
          orderBy: { timestamp: "desc" },
          take: 1,
        },
      },
    });

    const flat = vehicles.map((v) => ({
      id: v.id,
      name: v.name,
      driver: v.driver,
      route: v.route,
      latitude: v.positions[0]?.latitude || null,
      longitude: v.positions[0]?.longitude || null,
      speed: v.positions[0]?.speed || 0,
      timestamp: v.positions[0]?.timestamp || null,
    }));

    res.json(flat);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ADD vehicle */
app.post("/api/vehicles", async (req, res) => {
  try {
    const vehicle = await prisma.vehicle.create({
      data: req.body,
    });
    res.json(vehicle);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* POST GPS manual */
app.post("/api/vehicle-position", async (req, res) => {
  try {
    const { vehicleId, latitude, longitude, speed } = req.body;

    const pos = await prisma.position.create({
      data: {
        vehicleId: Number(vehicleId),
        latitude,
        longitude,
        speed,
      },
    });

    res.json({ success: true, data: pos });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* Vehicle detail + history */
app.get("/api/vehicles/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);

    const vehicle = await prisma.vehicle.findUnique({
      where: { id },
      include: { positions: true },
    });

    res.json(vehicle);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* Historical position (1d, 7d, 30d) */
app.get("/api/vehicle-position/history/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    const range = req.query.range || "7d";

    let days = 7;
    if (range === "30d") days = 30;
    if (range === "1d") days = 1;

    const data = await prisma.position.findMany({
      where: {
        vehicleId: id,
        timestamp: {
          gte: new Date(Date.now() - days * 24 * 60 * 60 * 1000),
        },
      },
      orderBy: { timestamp: "asc" },
    });

    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ======================================================
   DRIVER + ROUTE MASTER
====================================================== */

/* GET drivers */
app.get("/api/drivers", async (req, res) => {
  try {
    const drivers = await prisma.driver.findMany();
    res.json(drivers.map((d) => d.name));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ADD driver */
app.post("/api/drivers", async (req, res) => {
  try {
    const { name } = req.body;

    const driver = await prisma.driver.create({ data: { name } });

    res.json(driver);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* GET routes */
app.get("/api/routes", async (req, res) => {
  try {
    const routes = await prisma.route.findMany();
    res.json(routes.map((r) => r.name));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ADD route */
app.post("/api/routes", async (req, res) => {
  try {
    const { name } = req.body;

    const route = await prisma.route.create({ data: { name } });

    res.json(route);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ======================================================
   OSRM ROUTE API (REPLACING GOOGLE API)
====================================================== */
app.get("/api/route", async (req, res) => {
  try {
    const { origin, destination } = req.query;
    if (!origin || !destination) {
      return res.status(400).json({ error: "origin & destination required" });
    }

    const [lat1, lng1] = origin.split(",");
    const [lat2, lng2] = destination.split(",");

    const url = `https://router.project-osrm.org/route/v1/driving/${lng1},${lat1};${lng2},${lat2}?overview=full&geometries=geojson`;

    const response = await axios.get(url);

    if (!response.data.routes || response.data.routes.length === 0) {
      return res.status(404).json({ error: "No route found" });
    }

    const coordinates = response.data.routes[0].geometry.coordinates;

    const coords = coordinates.map(([lng, lat]) => ({
      lat,
      lng,
    }));

    res.json({ coords });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ======================================================
   VEHICLE STATS API  ← (BARU DITAMBAHKAN)
====================================================== */
app.get("/api/stats", async (req, res) => {
  try {
    const vehicles = await prisma.vehicle.findMany({
      include: {
        positions: {
          orderBy: { timestamp: "desc" },
          take: 1,
        },
      },
    });

    const latest = vehicles.map(v => ({
      speed: v.positions[0]?.speed || 0,
    }));

    const idle = latest.filter(v => v.speed === 0).length;
    const onTrip = latest.filter(v => v.speed > 0).length;

    const avgSpeed =
      latest.length > 0
        ? (latest.reduce((acc, v) => acc + v.speed, 0) / latest.length).toFixed(1)
        : 0;

    const stats = {
      idle,
      onTrip,
      completed: 0,

      avgTripDuration: "-",
      avgSpeed: Number(avgSpeed),

      onTime: 0,
      delay: 0,
      early: 0,
    };

    res.json(stats);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ======================================================
   START SERVER
====================================================== */
app.listen(PORT, () => {
  console.log(`Backend running → http://localhost:${PORT}`);
});
