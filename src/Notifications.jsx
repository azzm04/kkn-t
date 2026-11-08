import React, { useCallback, useEffect, useRef, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { api, dateTime } from "./lib";

export function NotificationCenter() {
  const navigate = useNavigate();
  const rootRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [data, setData] = useState({ items: [], unreadCount: 0 });
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const next = await api("/notifications");
      setData(next);
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    load();
    const interval = window.setInterval(load, 60000);
    window.addEventListener("focus", load);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", load);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const closeEscape = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeEscape);
    };
  }, [open]);

  async function openNotification(item) {
    setOpen(false);
    if (!item.readAt) {
      setData((current) => ({
        unreadCount: Math.max(0, current.unreadCount - 1),
        items: current.items.map((entry) =>
          entry.id === item.id
            ? { ...entry, readAt: new Date().toISOString() }
            : entry,
        ),
      }));
      try {
        await api(`/notifications/${item.id}/read`, { method: "POST" });
      } catch {
        load();
      }
    }
    navigate(`/app/kegiatan/${item.activityId}`);
  }

  async function readAll() {
    if (!data.unreadCount) return;
    const readAt = new Date().toISOString();
    setData((current) => ({
      unreadCount: 0,
      items: current.items.map((item) => ({ ...item, readAt })),
    }));
    try {
      await api("/notifications/read-all", { method: "POST" });
    } catch (e) {
      setError(e.message);
      load();
    }
  }

  const countLabel = data.unreadCount > 99 ? "99+" : data.unreadCount;

  return (
    <div className="notification-center" ref={rootRef}>
      <button
        type="button"
        className="notification-trigger"
        aria-label={
          data.unreadCount
            ? `Notifikasi, ${data.unreadCount} belum dibaca`
            : "Notifikasi"
        }
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls="notification-panel"
        onClick={() => {
          setOpen((value) => !value);
          if (!open) load();
        }}
      >
        <Bell size={20} aria-hidden="true" />
        {data.unreadCount > 0 && (
          <span className="notification-badge" aria-hidden="true">
            {countLabel}
          </span>
        )}
      </button>

      {open && (
        <section
          className="notification-panel"
          id="notification-panel"
          role="dialog"
          aria-label="Notifikasi"
        >
          <div className="notification-panel-head">
            <div>
              <strong>Notifikasi</strong>
              <small>{data.unreadCount} belum dibaca</small>
            </div>
            <button
              type="button"
              className="notification-read-all"
              onClick={readAll}
              disabled={!data.unreadCount}
            >
              <CheckCheck size={15} aria-hidden="true" />
              Baca semua
            </button>
          </div>

          {error && <p className="notification-error">{error}</p>}
          <div className="notification-list">
            {data.items.length ? (
              data.items.map((item) => (
                <button
                  type="button"
                  className={`notification-item ${item.readAt ? "" : "unread"}`}
                  key={item.id}
                  onClick={() => openNotification(item)}
                >
                  <span className="notification-item-icon">
                    <Bell size={16} aria-hidden="true" />
                  </span>
                  <span className="notification-item-copy">
                    <strong>{item.title}</strong>
                    <span>{item.message}</span>
                    <small>
                      {item.creatorName} · {dateTime(item.createdAt)}
                    </small>
                  </span>
                </button>
              ))
            ) : (
              <div className="notification-empty">
                <Bell size={22} aria-hidden="true" />
                <strong>Belum ada notifikasi</strong>
                <span>Kegiatan baru akan muncul di sini.</span>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
