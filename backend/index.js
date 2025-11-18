const express = require("express");
const cors = require("cors");
const mqtt = require("mqtt");
const axios = require("axios");
const { PrismaClient } = require("@prisma/client");
const ExcelJS = require("exceljs");
require("dotenv").config();

const prisma = new PrismaClient();
const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

/* ======================================================
   MQTT CLIENT
====================================================== */
const mqttClient = mqtt.connect(process.env.MQTT_BROKER_URL);

mqttClient.on("connect", () => {
  console.log("Connected to MQTT Broker");

  const topicsEnv = process.env.MQTT_TOPICS || "";
  const topics = topicsEnv ? topicsEnv.split(",") : [];
  if (topics.length === 0) {
    console.warn("MQTT_TOPICS empty — no subscriptions created");
  } else {
    mqttClient.subscribe(topics, (err) => {
      if (err) console.error("MQTT Subscribe error:", err);
    });
  }
});

mqttClient.on("message", async (topic, message) => {
  try {
    const data = JSON.parse(message.toString());
    console.log("MQTT:", topic, data);

    if (topic === "vehicle/position") {
      await prisma.position.create({
        data: {
          vehicleId: Number(data.vehicleId),
          latitude: Number(data.lat),
          longitude: Number(data.lng),
          speed: data.speed !== undefined ? Number(data.speed) : null,
        },
      });
    }
  } catch (err) {
    console.error("Error handling MQTT message:", err);
  }
});

/* ======================================================
   API ROUTES
====================================================== */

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
    console.error("GET /api/vehicles error:", err);
    res.status(500).json({ error: err.message });
  }
});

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
      latitude: v.positions[0]?.latitude ?? null,
      longitude: v.positions[0]?.longitude ?? null,
      speed: v.positions[0]?.speed ?? 0,
      timestamp: v.positions[0]?.timestamp ?? null,
    }));

    res.json(flat);
  } catch (err) {
    console.error("GET /api/vehicles/latest error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/vehicles", async (req, res) => {
  try {
    const vehicle = await prisma.vehicle.create({
      data: req.body,
    });
    res.json(vehicle);
  } catch (err) {
    console.error("POST /api/vehicles error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/vehicle-position", async (req, res) => {
  try {
    const { vehicleId, latitude, longitude, speed } = req.body;

    const pos = await prisma.position.create({
      data: {
        vehicleId: Number(vehicleId),
        latitude: Number(latitude),
        longitude: Number(longitude),
        speed: speed !== undefined ? Number(speed) : null,
      },
    });

    res.json({ success: true, data: pos });
  } catch (err) {
    console.error("POST /api/vehicle-position error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/vehicles/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);

    const vehicle = await prisma.vehicle.findUnique({
      where: { id },
      include: { positions: true },
    });

    res.json(vehicle);
  } catch (err) {
    console.error("GET /api/vehicles/:id error:", err);
    res.status(500).json({ error: err.message });
  }
});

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
    console.error("GET /api/vehicle-position/history/:id error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/drivers", async (req, res) => {
  try {
    const drivers = await prisma.driver.findMany();
    res.json(drivers.map((d) => d.name));
  } catch (err) {
    console.error("GET /api/drivers error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/drivers", async (req, res) => {
  try {
    const driver = await prisma.driver.create({
      data: { name: req.body.name },
    });
    res.json(driver);
  } catch (err) {
    console.error("POST /api/drivers error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/routes", async (req, res) => {
  try {
    const routes = await prisma.route.findMany();
    res.json(routes.map((r) => r.name));
  } catch (err) {
    console.error("GET /api/routes error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/routes", async (req, res) => {
  try {
    const route = await prisma.route.create({
      data: { name: req.body.name },
    });
    res.json(route);
  } catch (err) {
    console.error("POST /api/routes error:", err);
    res.status(500).json({ error: err.message });
  }
});

/* ======================================================
   STATS API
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

    const latest = vehicles.map((v) => ({
      speed: v.positions[0]?.speed ?? 0,
    }));

    const idle = latest.filter((v) => !v.speed || v.speed === 0).length;
    const onTrip = latest.filter((v) => v.speed > 0).length;

    const speeds = latest
      .map((v) => Number(v.speed))
      .filter((s) => !isNaN(s));

    const avgSpeed =
      speeds.length > 0
        ? Number((speeds.reduce((a, b) => a + b, 0) / speeds.length).toFixed(2))
        : 0;

    res.json({
      idle,
      onTrip,
      completed: 0,
      avgTripDuration: "-",
      avgSpeed,
      onTime: 0,
      delay: 0,
      early: 0,
    });
  } catch (err) {
    console.error("GET /api/stats error:", err);
    res.status(500).json({ error: "Failed to load stats" });
  }
});

/* ======================================================
   EXPORT TO EXCEL — UPDATED TO MATCH WEB TABLE
====================================================== */
app.get("/api/export/excel", async (req, res) => {
  try {
    const vehicles = await prisma.vehicle.findMany({
      include: {
        positions: {
          orderBy: { timestamp: "desc" },
          take: 1,
        },
      },
    });

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Vehicle Table");

    // SAME STRUCTURE AS FRONTEND
    ws.columns = [
      { header: "Vehicle", key: "vehicle", width: 20 },
      { header: "Driver", key: "driver", width: 20 },
      { header: "Route", key: "route", width: 30 },
      { header: "Speed", key: "speed", width: 10 },
      { header: "Last Update", key: "timestamp", width: 25 },
    ];

    vehicles.forEach((v) => {
      const pos = v.positions[0];

      ws.addRow({
        vehicle: v.name,
        driver: v.driver ?? "",
        route: v.route ?? "",
        speed: pos?.speed ?? "",
        timestamp: pos?.timestamp
          ? new Date(pos.timestamp).toISOString()
          : "",
      });
    });

    const buffer = await wb.xlsx.writeBuffer();

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader(
      "Content-Disposition",
      "attachment; filename=vehicle_table.xlsx"
    );

    res.send(buffer);
  } catch (err) {
    console.error("EXPORT ERROR:", err);
    res.status(500).json({ error: "Failed to generate Excel file" });
  }
});

/* ======================================================
   START SERVER
====================================================== */
app.listen(PORT, () => {
  console.log(`Backend running → http://localhost:${PORT}`);
});
