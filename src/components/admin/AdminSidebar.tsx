"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  FileText,
  Settings,
  Bell,
  Search,
  ChevronDown,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from "lucide-react";
import NotificationPanel from "@/components/shared/NotificationPanel";
import { useAuth } from "@/lib/auth";

const NAV_ITEMS = [
  { label: "Dashboard", href: "/admin", icon: LayoutDashboard },
  { label: "View Incidents", href: "/admin/incidents", icon: FileText },
  { label: "Settings", href: "/admin/settings", icon: Settings },
];

export default function AdminSidebar() {
  const pathname = usePathname();
  const { user } = useAuth();
  const [showNotifications, setShowNotifications] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  // Desktop only (lg and up): full sidebar, or a narrow strip of icons. Below
  // lg the sidebar is a drawer that always shows in full, so everything that
  // depends on this uses lg: classes.
  const [isOpen, setIsOpen] = useState(true);
  const displayName = user?.displayName || "Admin";
  const initial = displayName.charAt(0).toUpperCase();

  const handleToggleSidebar = () => {
    setIsOpen((previous) => !previous);
    setShowNotifications(false);
  };

  const sidebarContent = (
    <>
      {/* Admin + notification header */}
      <div className="p-4 border-b border-gray-100">
        <div
          className={`flex h-9 items-center justify-between mb-3 pl-12 lg:pl-0 ${
            isOpen ? "" : "lg:justify-center"
          }`}
        >
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 flex-shrink-0 rounded-full bg-emerald-50 flex items-center justify-center">
              <span className="text-xs font-semibold text-emerald-600">{initial}</span>
            </div>
            <div className={`flex items-center gap-1 ${isOpen ? "" : "lg:hidden"}`}>
              <span className="text-sm font-medium">{displayName}</span>
              <ChevronDown size={14} className="text-gray-400" />
            </div>
          </div>
          <button
            onClick={() => setShowNotifications(!showNotifications)}
            className={`relative p-2 hover:bg-wenav-gray rounded-lg transition-colors ${
              isOpen ? "" : "lg:hidden"
            }`}
            aria-label="Notifications"
          >
            <Bell size={18} />
            <span className="absolute top-1 right-1 w-2 h-2 bg-red-500 rounded-full" />
          </button>
        </div>

        {/* Search */}
        <div
          className={`flex h-9 items-center bg-wenav-gray rounded-lg px-3 ${
            isOpen ? "" : "lg:hidden"
          }`}
        >
          <Search size={14} className="text-gray-400 mr-2" />
          <input
            type="text"
            placeholder="Search..."
            className="min-w-0 bg-transparent text-sm outline-none flex-1 placeholder:text-gray-400"
          />
        </div>
        {!isOpen && (
          <button
            type="button"
            onClick={handleToggleSidebar}
            className="hidden h-9 w-full items-center justify-center rounded-lg bg-wenav-gray text-gray-400 transition-colors hover:bg-gray-200 lg:flex"
            aria-label="Open search"
            title="Search"
          >
            <Search size={16} />
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-3">
        {NAV_ITEMS.map((item) => {
          const isActive = pathname === item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              aria-label={item.label}
              title={!isOpen ? item.label : undefined}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg mb-1 text-sm font-medium transition-colors ${
                isOpen ? "" : "lg:justify-center lg:px-2"
              } ${
                isActive
                  ? "bg-emerald-50 text-emerald-700"
                  : "text-gray-600 hover:bg-wenav-gray"
              }`}
            >
              <Icon size={18} className="flex-shrink-0" />
              <span className={`whitespace-nowrap ${isOpen ? "" : "lg:hidden"}`}>
                {item.label}
              </span>
            </Link>
          );
        })}
      </nav>

      {/* Bottom open/close button. Desktop only; the drawer has its own toggle. */}
      <div className="hidden flex-shrink-0 border-t border-gray-100 p-3 lg:block">
        <button
          type="button"
          onClick={handleToggleSidebar}
          className={`flex w-full items-center rounded-lg py-2.5 text-gray-500 transition-colors hover:bg-wenav-gray ${
            isOpen ? "gap-3 px-3" : "justify-center px-2"
          }`}
          aria-label={isOpen ? "Close sidebar" : "Open sidebar"}
          title={isOpen ? "Close sidebar" : "Open sidebar"}
        >
          {isOpen ? (
            <PanelLeftClose size={18} className="flex-shrink-0" />
          ) : (
            <PanelLeftOpen size={18} className="flex-shrink-0" />
          )}
          {isOpen && (
            <span className="whitespace-nowrap text-sm">Close sidebar</span>
          )}
        </button>
      </div>
    </>
  );

  return (
    <>
      {/* Mobile toggle. z-indexes here sit above the map's overlays
          (z-[1000]) so the open drawer covers the search and stat cards. */}
      <button
        className="lg:hidden fixed top-[68px] left-4 z-[1300] p-2 bg-white rounded-lg shadow-md"
        onClick={() => setMobileOpen(!mobileOpen)}
        aria-label="Toggle sidebar"
      >
        {mobileOpen ? <X size={20} /> : <Menu size={20} />}
      </button>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-black/30 z-[1100]"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:static inset-y-14 left-0 z-[1200] lg:z-auto w-64 flex-shrink-0 bg-white border-r border-gray-100 flex flex-col transition-[transform,width] duration-300 lg:translate-x-0 ${
          isOpen ? "" : "lg:w-20"
        } ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Notification Panel */}
      {showNotifications && (
        <NotificationPanel onClose={() => setShowNotifications(false)} />
      )}
    </>
  );
}
