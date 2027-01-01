import { Download, PanelRight, Share, User } from "lucide-react";
import { useRef, useState } from "react";
import { HARDCODED_USERS } from "./utils";

interface EditorMenuProps {
  onExport: (format: "pdf" | "docx" | "odt") => void;
  user: { id: string; username: string; color: string };
  setUser: (user: {
    id: string;
    username: string;
    color: string;
    avatarUrl: string;
  }) => void;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  disabled?: boolean;
}

export function EditorMenu({
  onExport,
  user,
  setUser,
  sidebarOpen,
  onToggleSidebar,
  disabled,
}: EditorMenuProps) {
  const [exportOpen, setExportOpen] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);

  // Close on outside click via onBlur with a relatedTarget check
  const handleBlur = (e: React.FocusEvent) => {
    if (!exportRef.current?.contains(e.relatedTarget as Node)) {
      setExportOpen(false);
    }
  };

  return (
    <div className="border-fd-border bg-fd-secondary flex items-center justify-between border-b px-2 py-2 sm:px-4">
      <div className="hidden gap-1.5 sm:flex">
        <div className="h-3 w-3 rounded-full bg-red-400" />
        <div className="h-3 w-3 rounded-full bg-amber-400" />
        <div className="h-3 w-3 rounded-full bg-green-400" />
      </div>

      <div className="flex items-center gap-1 sm:gap-2">
        <div
          className={`border-fd-border bg-fd-card flex items-center gap-1 rounded-md border px-2 py-1 sm:gap-2 ${disabled ? "opacity-50" : ""}`}
        >
          <User className="text-fd-muted-foreground h-3 w-3" />
          <select
            className="w-[80px] bg-transparent text-xs outline-none sm:w-[100px]"
            value={user.id}
            onChange={(e) => {
              const u = HARDCODED_USERS.find((u) => u.id === e.target.value);
              if (u) {
                setUser(u);
              }
            }}
            disabled={disabled}
          >
            {HARDCODED_USERS.map((u) => (
              <option key={u.id} value={u.id}>
                {u.username}
              </option>
            ))}
          </select>
        </div>

        <div className="mx-1 h-4 w-px bg-stone-300 sm:mx-2 dark:bg-stone-600" />

        <div
          className={`flex gap-1 ${disabled ? "pointer-events-none opacity-50" : ""}`}
        >
          <button
            className="border-fd-border bg-fd-card hover:bg-fd-secondary flex items-center gap-1 rounded-md border px-2 py-1 text-xs"
            onClick={() => {
              navigator.clipboard.writeText(window.location.href);
            }}
            disabled={disabled}
          >
            <Share className="h-3 w-3" />
            <span className="hidden sm:inline">Share</span>
          </button>
          <div className="relative" ref={exportRef} onBlur={handleBlur}>
            <button
              className="border-fd-border bg-fd-card hover:bg-fd-secondary flex items-center gap-1 rounded-md border px-2 py-1 text-xs"
              disabled={disabled}
              onClick={() => setExportOpen(!exportOpen)}
            >
              <Download className="h-3 w-3" />
              <span className="hidden sm:inline">Export</span>
            </button>
            {exportOpen && (
              <div className="border-fd-border bg-fd-card absolute top-full right-0 z-10 flex w-20 flex-col rounded-md border py-1 shadow-md">
                <button
                  className="hover:bg-fd-secondary px-3 py-1 text-left text-xs"
                  onClick={() => {
                    onExport("pdf");
                    setExportOpen(false);
                  }}
                >
                  PDF
                </button>
                <button
                  className="hover:bg-fd-secondary px-3 py-1 text-left text-xs"
                  onClick={() => {
                    onExport("docx");
                    setExportOpen(false);
                  }}
                >
                  DOCX
                </button>
                <button
                  className="hover:bg-fd-secondary px-3 py-1 text-left text-xs"
                  onClick={() => {
                    onExport("odt");
                    setExportOpen(false);
                  }}
                >
                  ODT
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="mx-1 hidden h-4 w-px bg-stone-300 sm:mx-2 sm:block dark:bg-stone-600" />

        <button
          className={`border-fd-border hover:bg-fd-secondary hidden items-center gap-1 rounded-md border px-2 py-1 text-xs sm:flex ${
            sidebarOpen
              ? "bg-fd-muted text-fd-foreground"
              : "bg-fd-card text-fd-muted-foreground"
          } ${disabled ? "cursor-not-allowed opacity-50" : ""}`}
          onClick={onToggleSidebar}
          title="Toggle Sidebar"
          disabled={disabled}
        >
          <PanelRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
