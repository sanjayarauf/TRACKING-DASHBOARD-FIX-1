"use client";

import { useState, useEffect } from "react";
import { VehicleData } from "@/types";

interface DataTableProps {
  data: VehicleData[];
}

export default function DataTable({ data }: DataTableProps) {
  const [currentPage, setCurrentPage] = useState<number>(1);
  const itemsPerPage = 5;

  // Reset ke halaman 1 saat data berubah
  useEffect(() => {
    setCurrentPage(1);
  }, [data]);

  // Total halaman minimal = 1
  const totalPages = Math.max(1, Math.ceil(data.length / itemsPerPage));

  const paginatedData = data.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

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

  return (
    <div className="bg-[#0D1117] border border-[#1F2A37] rounded-lg shadow-md">

      {/* Header Section + Export Button */}
      <div className="p-4 md:p-6 border-b border-[#1F2A37] flex justify-between items-center">
        <h2 className="text-lg font-semibold text-gray-100">Vehicle Table</h2>

        <button
          onClick={handleExport}
          className="px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-md text-sm"
        >
          Export Excel
        </button>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[800px]">
          <thead className="bg-[#1F2A37] text-gray-200">
            <tr>
              {["Vehicle", "Driver", "Route", "Speed", "Last Update"].map(
                (head) => (
                  <th key={head} className="px-4 py-3 text-left text-sm font-semibold">
                    {head}
                  </th>
                )
              )}
            </tr>
          </thead>

          <tbody className="divide-y divide-[#1F2A37]">
            {paginatedData.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="text-center py-6 text-gray-400 text-sm"
                >
                  No data found
                </td>
              </tr>
            ) : (
              paginatedData.map((row) => (
                <tr key={row.id} className="hover:bg-[#161B22] transition">
                  <td className="px-4 py-3 text-sm text-gray-300">{row.name}</td>
                  <td className="px-4 py-3 text-sm text-gray-300">{row.driver}</td>
                  <td className="px-4 py-3 text-sm text-gray-300">{row.route}</td>
                  <td className="px-4 py-3 text-sm text-gray-300">
                    {row.speed} km/h
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-300">
                    {row.timestamp
                      ? new Date(row.timestamp).toLocaleString()
                      : "—"}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="p-4 border-t border-[#1F2A37] flex items-center justify-between">
        <span className="text-sm text-gray-400">
          Page {currentPage} of {totalPages}
        </span>

        <div className="flex gap-2">
          <button
            disabled={currentPage === 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            className="px-4 py-2 bg-[#1F2A37] text-gray-200 rounded hover:bg-[#2A3441] disabled:opacity-40 text-sm"
          >
            ← Previous
          </button>

          <button
            disabled={currentPage === totalPages}
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            className="px-4 py-2 bg-[#1F2A37] text-gray-200 rounded hover:bg-[#2A3441] disabled:opacity-40 text-sm"
          >
            Next →
          </button>
        </div>
      </div>
    </div>
  );
}
