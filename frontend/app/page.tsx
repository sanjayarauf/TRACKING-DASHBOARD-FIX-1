"use client";

import { useState, useEffect } from "react";
import dynamic from "next/dynamic";

import FilterSection from "@/components/FilterSection";
import StatsCards from "@/components/StatsCards";
import DataTable from "@/components/DataTable";

import { useMQTT } from "@/hooks/useMQTT";
import { useLoRaWAN } from "@/hooks/useLoRaWAN";

import {
  Filters,
  VehicleData,
  VehiclePosition,
  VehicleStats,
} from "@/types";

// ==== FIX SSR LEAFLET ====
const VehicleMap = dynamic(() => import("@/components/VehicleMap"), {
  ssr: false,
});

export default function Home() {
  const [data, setData] = useState<VehicleData[]>([]);
  const [stats, setStats] = useState<VehicleStats | null>(null);
  const [filters, setFilters] = useState<Filters>({
    date: "",
    driver: "",
    route: "",
  });
  const [loading, setLoading] = useState<boolean>(true);

  /* ========================================================
        EXPORT EXCEL
  ======================================================== */
  const handleExport = async () => {
    try {
      console.log("Export starting...");

      const res = await fetch("http://localhost:3001/api/export/excel");

      if (!res.ok) throw new Error("Failed response from backend");

      const blob = await res.blob();

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download = "vehicle_report.xlsx";
      link.click();

      window.URL.revokeObjectURL(url);

      console.log("Export success");
    } catch (error) {
      console.error("Export Excel Error:", error);
      alert("❌ Gagal export Excel. Cek backend kamu.");
    }
  };

  /* ========================================================
        FETCH VEHICLES (TABLE)
  ======================================================== */
  useEffect(() => {
    const fetchVehicles = async () => {
      try {
        const params = new URLSearchParams();
        if (filters.driver) params.append("driver", filters.driver);
        if (filters.route) params.append("route", filters.route);

        const res = await fetch(
          `http://localhost:3001/api/vehicles?${params.toString()}`
        );

        if (!res.ok) throw new Error("Failed to fetch vehicles");

        const fetched: VehicleData[] = await res.json();
        setData(fetched);
      } catch (error) {
        console.error("Vehicle fetch error:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchVehicles();
    const interval = setInterval(fetchVehicles, 5000);

    return () => clearInterval(interval);
  }, [filters]);

  /* ========================================================
        FETCH STATS
  ======================================================== */
  useEffect(() => {
    const fetchStats = async () => {
      try {
        const res = await fetch("http://localhost:3001/api/stats");

        if (!res.ok) throw new Error("Failed to fetch stats");

        const statsData: VehicleStats = await res.json();
        setStats(statsData);
      } catch (error) {
        console.error("Stats fetch error:", error);
      }
    };

    fetchStats();
    const interval = setInterval(fetchStats, 5000);

    return () => clearInterval(interval);
  }, []);

  /* ========================================================
        MQTT OPTIONAL
  ======================================================== */
  const { messages: mqttMessages, isConnected: mqttConnected } = useMQTT({
    enabled: false,
    brokerUrl: "ws://localhost:8083/mqtt",
    topics: ["vehicle/position"],
  });

  useEffect(() => {
    if (mqttMessages.length > 0) {
      console.log("MQTT Update:", mqttMessages[mqttMessages.length - 1]);
    }
  }, [mqttMessages]);

  /* ========================================================
        LoRaWAN OPTIONAL
  ======================================================== */
  const { data: loraData, isConnected: loraConnected } = useLoRaWAN({
    enabled: false,
    apiUrl: "http://localhost:8080",
    apiKey: "your-api-key",
  });

  useEffect(() => {
    if (loraData.length > 0) {
      console.log("LoRaWAN Update:", loraData[loraData.length - 1]);
    }
  }, [loraData]);

  /* ========================================================
        MAP POSITIONS
  ======================================================== */
  const vehiclePositions: VehiclePosition[] = data
    .filter((v) => v.latitude && v.longitude)
    .map((v) => ({
      id: v.id,
      vehicleId: v.id,
      latitude: v.latitude!,
      longitude: v.longitude!,
      speed: v.speed,
      timestamp: v.timestamp,
    }));

  /* ========================================================
        LOADING PAGE
  ======================================================== */
  if (loading || !stats) {
    return (
      <div className="text-center text-cyan-400 mt-20 text-lg">
        Loading...
      </div>
    );
  }

  /* ========================================================
        RENDER PAGE
  ======================================================== */
  return (
    <main className="min-h-screen bg-[#050812] text-gray-200 px-3 md:px-4 py-2">
      <div className="max-w-7xl mx-auto space-y-3">

        {/* HEADER */}
        <div className="bg-[#0B1120] border border-cyan-500/20 rounded-xl shadow-[0_0_15px_#00FFFF15] p-4 text-center">
          <h1 className="text-xl md:text-2xl font-bold text-cyan-400 tracking-wide drop-shadow-[0_0_8px_#00FFFF80] mb-1">
            Vehicle Operation Management System
          </h1>

          <div className="flex justify-center gap-3 text-[11px] md:text-sm text-gray-400">
            {[
              { label: "MQTT", connected: mqttConnected },
              { label: "LoRaWAN", connected: loraConnected },
            ].map(({ label, connected }) => (
              <div key={label} className="flex items-center gap-2">
                <div
                  className={`w-2 h-2 rounded-full ${
                    connected ? "bg-cyan-400" : "bg-gray-600"
                  }`}
                />
                <span>
                  {label}:{" "}
                  <span className={connected ? "text-cyan-300" : "text-gray-500"}>
                    {connected ? "Connected" : "Disconnected"}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* FILTER */}
        <div className="bg-[#0B1120] border border-cyan-500/20 rounded-lg shadow-[0_0_10px_#00FFFF10] p-3 md:p-4">
          <FilterSection filters={filters} onFilterChange={setFilters} />
        </div>

        {/* STATS */}
        <div className="bg-[#0B1120] border border-cyan-500/20 rounded-lg shadow-[0_0_10px_#00FFFF10] p-3">
          <StatsCards stats={stats} />
        </div>

        {/* MAP */}
        <div className="bg-[#0B1120] border border-cyan-500/20 rounded-lg shadow-[0_0_10px_#00FFFF10] p-3">
          <VehicleMap positions={vehiclePositions} />
        </div>

        {/* TABLE + EXPORT */}
        <div className="bg-[#0B1120] border border-cyan-500/20 rounded-lg shadow-[0_0_10px_#00FFFF10] p-3">
          <div className="flex justify-end mb-3">
            <button
              onClick={handleExport}
              className="px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-md text-sm"
            >
              Export Excel
            </button>
          </div>

          <DataTable data={data} />
        </div>

        {/* FOOTER */}
        <p className="text-center text-[10px] md:text-[11px] text-gray-500 py-2">
          © {new Date().getFullYear()} Fleet Management Dashboard — Compact Neon Layout
        </p>
      </div>
    </main>
  );
}
