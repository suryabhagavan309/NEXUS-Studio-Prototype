import React, { useEffect, useMemo } from 'react';
import { X } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PhoneCompanion } from './components/companion/PhoneCompanion';
import { CommandPalette } from './components/desktop/CommandPalette';
import { DesktopHeader } from './components/desktop/DesktopHeader';
import { DesktopSidebar } from './components/desktop/DesktopSidebar';
import { ActionCenterView } from './components/desktop/views/ActionCenterView';
import { DashboardView } from './components/desktop/views/DashboardView';
import { DevicesQrView } from './components/desktop/views/DevicesQrView';
import { DiagnosticsView } from './components/desktop/views/DiagnosticsView';
import { IntegrationsView } from './components/desktop/views/IntegrationsView';
import { KeypadWorkspaceView } from './components/desktop/views/KeypadWorkspaceView';
import { ProfilesView } from './components/desktop/views/ProfilesView';
import { SettingsView } from './components/desktop/views/SettingsView';
import { useNexusStore } from './store/useNexusStore';

function DesktopWorkspace() {
  const activeView = useNexusStore((s) => s.activeView);
  const phoneDockOpen = useNexusStore((s) => s.phoneDockOpen);
  const setPhoneDockOpen = useNexusStore((s) => s.setPhoneDockOpen);
  const roomId = useNexusStore((s) => s.roomId);
  const pairingToken = useNexusStore((s) => s.pairingToken);
  const preferences = useNexusStore((s) => s.preferences);
  const updatePreferences = useNexusStore((s) => s.updatePreferences);
  const toast = useNexusStore((s) => s.toast);
  const clearToast = useNexusStore((s) => s.clearToast);
  const initDesktopSocket = useNexusStore((s) => s.initDesktopSocket);
  const initAuthSubscription = useNexusStore((s) => s.initAuthSubscription);
  const pointerPaused = useNexusStore((s) => s.pointerPaused);
  const setPointerPaused = useNexusStore((s) => s.setPointerPaused);
  const triggerEmergencyKillSwitch = useNexusStore((s) => s.triggerEmergencyKillSwitch);

  useEffect(() => {
    const stopWs = initDesktopSocket();
    const stopAuth = initAuthSubscription();
    return () => {
      stopWs();
      stopAuth();
    };
  }, [initDesktopSocket, initAuthSubscription]);

  // Global Emergency Kill-Switch / Resume Hotkey (Ctrl+Alt+Shift+P)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.altKey && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        if (pointerPaused) {
          setPointerPaused(false);
        } else {
          triggerEmergencyKillSwitch();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pointerPaused, setPointerPaused, triggerEmergencyKillSwitch]);

  // Apply live accessibility overrides to document root
  useEffect(() => {
    document.documentElement.dataset.highContrast = String(preferences.highContrast);
    document.documentElement.dataset.reducedMotion = String(preferences.reducedMotion);
    document.documentElement.dataset.reducedTransparency = String(preferences.reducedTransparency);
  }, [preferences.highContrast, preferences.reducedMotion, preferences.reducedTransparency]);

  const renderView = () => {
    switch (activeView) {
      case 'dashboard':
        return <DashboardView />;
      case 'keypad':
        return <KeypadWorkspaceView />;
      case 'action-center':
        return <ActionCenterView />;
      case 'manage-profiles':
        return <ProfilesView />;
      case 'devices-and-qr':
        return <DevicesQrView />;
      case 'settings':
        return <SettingsView />;
      case 'diagnostics':
        return <DiagnosticsView />;
      case 'connected-apps':
      case 'ide-controls':
      case 'git-and-github':
      case 'ai-integrations':
        return <IntegrationsView mode={activeView} />;
      default:
        return <DashboardView />;
    }
  };

  return (
    <div className="min-h-screen nexus-ambient-canvas text-[#E5E7E9] flex">
      {/* Persistent Pitch Specular Sidebar */}
      <DesktopSidebar />

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        <DesktopHeader />

        <div className="flex-1 flex min-w-0 relative">
          <main className="flex-1 p-6 pb-16 overflow-y-auto min-w-0">
            {renderView()}
          </main>

          {/* Interactive Live Phone Companion Dock (Connects over real WebSockets!) */}
          {phoneDockOpen && (
            <aside className="w-[380px] shrink-0 border-l border-[#262A2E] bg-[#0B0F10]/95 p-4 flex flex-col gap-3 sticky top-14 h-[calc(100vh-3.5rem)]">
              <div className="flex items-center justify-between px-1">
                <div>
                  <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-[#FFFFFF]">
                    Live Phone Companion
                  </h2>
                  <p className="text-[10px] font-mono text-[#777D84]">
                    Connected via live WebSocket room
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPhoneDockOpen(false)}
                  aria-label="Close Phone Companion Dock"
                  className="w-7 h-7 rounded-lg bg-[#191C1E] hover:bg-[#262A2E] flex items-center justify-center text-[#AEB3B9] hover:text-[#FFFFFF]"
                >
                  <X size={14} />
                </button>
              </div>

              <div className="flex-1 min-h-0">
                {roomId && pairingToken ? (
                  <PhoneCompanion
                    roomId={roomId}
                    token={pairingToken}
                    isLocalDock
                    onLocalPreferenceChange={updatePreferences}
                  />
                ) : (
                  <div className="h-full rounded-3xl nexus-glass-recessed flex items-center justify-center text-xs font-mono text-[#777D84] p-6 text-center">
                    Initializing WebSocket room...
                  </div>
                )}
              </div>
            </aside>
          )}
        </div>
      </div>

      {/* Global Ctrl+K Command Palette */}
      <CommandPalette />

      {/* Non-Intrusive Specular Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 nexus-glass rounded-xl px-4 py-3 max-w-sm shadow-2xl border border-[#FFFFFF]/25 flex items-start justify-between gap-3"
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#FFFFFF]">{toast.title}</div>
            {toast.detail && (
              <div className="text-[11px] font-mono text-[#AEB3B9] mt-0.5 truncate">
                {toast.detail}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={clearToast}
            aria-label="Dismiss notification"
            className="text-[#777D84] hover:text-[#FFFFFF] shrink-0"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const isStandaloneCompanion = useMemo(() => {
    const path = window.location.pathname;
    return path === '/companion' || path.startsWith('/companion/');
  }, []);

  return (
    <ErrorBoundary>
      {isStandaloneCompanion ? (
        <div className="min-h-[100dvh] bg-[#0B0C0E]">
          <PhoneCompanion />
        </div>
      ) : (
        <DesktopWorkspace />
      )}
    </ErrorBoundary>
  );
}
