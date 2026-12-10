import React from "react";
import Sidebar from "../Components/Sidebar";
import FreshOutlet from "../Components/FreshOutlet";
import TopNavbar from "../Components/TopNavbar";
import { useSelector } from "react-redux";

function ManagerDashboard() {
  const { sidebarOpen } = useSelector((state) => state.sidebar);

  return (
    <div className="erp-shell flex h-dvh min-h-0 overflow-hidden bg-slate-100">
      <Sidebar />

      <div
        className={`flex min-h-0 min-w-0 flex-1 flex-col transition-[margin] duration-300 ${
          sidebarOpen ? "md:ml-[270px]" : "md:ml-[84px]"
        }`}
      >
        <div
          className={`fixed inset-x-0 top-0 z-40 transition-[left] duration-300 md:right-0 ${
            sidebarOpen ? "md:left-[270px]" : "md:left-[84px]"
          } right-0`}
        >
          <TopNavbar />
        </div>

        <main className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain pt-[104px]">
          <FreshOutlet />
        </main>
      </div>
    </div>
  );
}

export default ManagerDashboard;
