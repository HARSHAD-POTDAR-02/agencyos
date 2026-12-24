"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Folder,
  FileVideo,
  FileImage,
  FileText,
  Search,
  X,
  Check,
  ChevronRight,
  RefreshCw,
  HardDrive,
  ExternalLink,
} from "lucide-react";
import { integrationsApi } from "@/lib/api";

export interface DrivePickedFile {
  id: string;
  name: string;
  mimeType: string;
}

interface GoogleDrivePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  agencyId: string;
  token: string;
  maxSelect?: number;
  imagesOnly?: boolean;
  onSelect: (files: DrivePickedFile[]) => void;
}

export function GoogleDrivePickerModal({
  isOpen,
  onClose,
  agencyId,
  token,
  maxSelect = 10,
  imagesOnly = false,
  onSelect,
}: GoogleDrivePickerModalProps) {
  const [connected, setConnected] = useState<boolean | null>(null);
  const [files, setFiles] = useState<Array<{ id: string; name: string; mimeType: string; size?: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [breadcrumbs, setBreadcrumbs] = useState<Array<{ id: string; name: string }>>([
    { id: "root", name: "My Drive" },
  ]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selected, setSelected] = useState<Record<string, DrivePickedFile>>({});

  const currentFolderId = breadcrumbs[breadcrumbs.length - 1]?.id || "root";

  const loadFolder = async (folderId: string, q?: string) => {
    setLoading(true);
    setError(null);
    try {
      const statusRes = await integrationsApi.googleDriveStatus(agencyId, token);
      setConnected(statusRes.connected);
      if (!statusRes.connected) {
        setFiles([]);
        return;
      }
      const res = await integrationsApi.listGoogleDriveFiles(agencyId, token, {
        folderId: q ? undefined : folderId,
        q: q || undefined,
      });
      setFiles(res.files || []);
    } catch (err: any) {
      setError(err.message || "Failed to load Google Drive files");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen || !agencyId || !token) return;
    setSelected({});
    setSearchQuery("");
    setBreadcrumbs([{ id: "root", name: "My Drive" }]);
    loadFolder("root");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, agencyId, token]);

  if (!isOpen) return null;

  const toggleSelect = (f: { id: string; name: string; mimeType: string }) => {
    if (imagesOnly && !f.mimeType.startsWith("image/")) {
      setError("Please select an image file (JPG, PNG, or WEBP).");
      return;
    }
    setError(null);
    setSelected((prev) => {
      if (prev[f.id]) {
        const next = { ...prev };
        delete next[f.id];
        return next;
      }
      if (maxSelect === 1) {
        return { [f.id]: { id: f.id, name: f.name, mimeType: f.mimeType } };
      }
      if (Object.keys(prev).length >= maxSelect) return prev;
      return { ...prev, [f.id]: { id: f.id, name: f.name, mimeType: f.mimeType } };
    });
  };

  const selectedList = Object.values(selected);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
      <div className="bg-[#17171E] border border-[#30303D] rounded-2xl w-full max-w-xl overflow-hidden flex flex-col max-h-[82vh] text-[#F2F0F7] shadow-2xl">
        <div className="px-5 py-3.5 border-b border-[#30303D] bg-[#101014] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-[#A78BFA]" />
            <h3 className="text-sm font-bold">Select from Google Drive</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            title="Close"
            className="p-1 rounded-lg text-[#71717A] hover:text-[#F2F0F7] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {connected === false ? (
          <div className="p-8 text-center space-y-3">
            <HardDrive className="w-8 h-8 text-[#A78BFA] mx-auto" />
            <p className="text-sm font-semibold">Google Drive is not connected</p>
            <p className="text-xs text-[#A3A0B0]">
              Connect your agency&apos;s Google Drive in Settings once to browse folders and import private files.
            </p>
            <Link
              href="/settings"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#A78BFA] text-[#101014] text-xs font-bold"
            >
              <span>Go to Settings</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          </div>
        ) : (
          <>
            <div className="px-4 py-2.5 border-b border-[#30303D] flex flex-wrap items-center justify-between gap-2 bg-[#13131A]">
              <div className="flex items-center gap-1 text-xs overflow-x-auto">
                {breadcrumbs.map((bc, idx) => (
                  <React.Fragment key={bc.id}>
                    {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-[#71717A] shrink-0" />}
                    <button
                      type="button"
                      onClick={() => {
                        const next = breadcrumbs.slice(0, idx + 1);
                        setBreadcrumbs(next);
                        setSearchQuery("");
                        loadFolder(bc.id);
                      }}
                      className="hover:text-[#A78BFA] font-medium truncate max-w-[120px] cursor-pointer"
                    >
                      {bc.name}
                    </button>
                  </React.Fragment>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  loadFolder(currentFolderId, searchQuery.trim());
                }}
                className="flex items-center gap-1.5"
              >
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search Drive..."
                    className="pl-8 pr-2.5 py-1 text-xs bg-[#101014] border border-[#30303D] rounded-lg text-[#F2F0F7] focus:outline-none focus:border-[#A78BFA]"
                  />
                </div>
              </form>
            </div>

            {error && (
              <div className="mx-4 mt-3 p-2.5 rounded-lg bg-[#E16F7B]/10 border border-[#E16F7B]/30 text-xs text-[#E16F7B]">
                {error}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-3 space-y-1">
              {loading ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#A3A0B0]">
                  <RefreshCw className="w-4 h-4 animate-spin text-[#A78BFA]" />
                  <span>Loading Drive files...</span>
                </div>
              ) : files.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#71717A]">
                  No files found in this folder.
                </div>
              ) : (
                files.map((f) => {
                  const isFolder = f.mimeType === "application/vnd.google-apps.folder";
                  const isChecked = Boolean(selected[f.id]);
                  const Icon = isFolder
                    ? Folder
                    : f.mimeType.startsWith("video/")
                    ? FileVideo
                    : f.mimeType.startsWith("image/")
                    ? FileImage
                    : FileText;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        if (isFolder) {
                          setBreadcrumbs((prev) => [...prev, { id: f.id, name: f.name }]);
                          setSearchQuery("");
                          loadFolder(f.id);
                        } else {
                          toggleSelect(f);
                        }
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs transition-colors cursor-pointer ${
                        isChecked
                          ? "bg-[#A78BFA]/15 border border-[#A78BFA]/50"
                          : "hover:bg-[#20202A] border border-transparent"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isFolder ? "text-[#E5AA58]" : "text-[#A78BFA]"
                          }`}
                        />
                        <span className="truncate font-medium">{f.name}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {f.size && !isFolder && (
                          <span className="text-[10px] font-mono text-[#71717A]">
                            {(Number(f.size) / (1024 * 1024)).toFixed(1)} MB
                          </span>
                        )}
                        {isFolder ? (
                          <ChevronRight className="w-3.5 h-3.5 text-[#71717A]" />
                        ) : (
                          isChecked && <Check className="w-4 h-4 text-[#45B88A]" />
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="px-5 py-3 border-t border-[#30303D] bg-[#101014] flex items-center justify-between">
              <span className="text-xs text-[#A3A0B0]">
                {selectedList.length} selected {maxSelect > 1 ? `(max ${maxSelect})` : ""}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 text-xs text-[#A3A0B0] hover:text-[#F2F0F7] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={selectedList.length === 0}
                  onClick={() => {
                    onSelect(selectedList);
                    onClose();
                  }}
                  className="px-4 py-1.5 rounded-xl bg-[#A78BFA] text-[#101014] text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  Use Selected
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
