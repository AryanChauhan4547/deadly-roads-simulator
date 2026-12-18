import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { BootStage } from './game/bootStages.ts';
import { ExpeditionBoot } from './ui/ExpeditionBoot.tsx';
import { MISSIONS_CATALOG } from './missions/MissionManager.ts';
import {
  ECONOMY_CONFIG,
  GameController,
  VEHICLES_CATALOG,
  getVehicleSpecById,
  type UIStateSnapshot,
} from './game/GameController.ts';
import {
  DevInspectorDrawer,
  GameplayHud,
  GarageModal,
  MainMenu,
  MobileTouchControls,
  RecoveryModal,
  SettingsModal,
} from './ui/index.ts';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const App: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<GameController | null>(null);
  const [uiState, setUiState] = useState<UIStateSnapshot | null>(null);

  const [bootStage, setBootStage] = useState<BootStage>('journal');
  const [bootError, setBootError] = useState<string | null>(null);

  const [switching, setSwitching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [garageOpen, setGarageOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [hudHidden, setHudHidden] = useState(false);
  const [forceTouchControls, setForceTouchControls] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const onBeforeInstall = (ev: Event) => {
      ev.preventDefault();
      setInstallPrompt(ev as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let active = true;
    const ctrl = new GameController(canvas, (nextState) => {
      if (active) setUiState(nextState);
    });
    controllerRef.current = ctrl;
    queueMicrotask(() => {
      if (!active) return; // React's development-only mount/cleanup must not boot a second renderer.
      void ctrl.init(stage => { if (active) setBootStage(stage); }).catch((error: unknown) => {
        if (!active) return;
        setBootError(error instanceof Error ? error.message : String(error));
      });
    });

    return () => {
      active = false;
      ctrl.dispose();
      controllerRef.current = null;
    };
  }, []);

  const practiceMode = uiState?.practiceMode ?? false;
  const goToMenu = useCallback(() => {
    if (practiceMode) window.location.reload();
    else controllerRef.current?.openMenu();
  }, [practiceMode]);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.repeat || switching) return;
      if (ev.code === 'F9') {
        ev.preventDefault();
        setInspectorOpen((v) => !v);
      } else if (ev.code === 'KeyH') {
        // Note: KeyH is Horn in InputManager; Shift+H toggles No-HUD mode cleanly
        if (ev.shiftKey) {
          ev.preventDefault();
          setHudHidden((v) => !v);
        }
      } else if (ev.code === 'KeyR' && uiState && !uiState.inMenu) {
        setRecoveryOpen(true);
      } else if (ev.code === 'Escape') {
        if (garageOpen) {
          setGarageOpen(false);
        } else if (settingsOpen) {
          setSettingsOpen(false);
        } else if (recoveryOpen && !uiState?.recoveryStatus.immobilized) {
          setRecoveryOpen(false);
        } else if (uiState && !uiState.inMenu) {
          goToMenu();
        } else if (uiState && uiState.inMenu) {
          controllerRef.current?.continueJourney();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [garageOpen, settingsOpen, recoveryOpen, uiState, goToMenu, switching]);

  const handleInstallPwa = useCallback(async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  }, [installPrompt]);

  const ctrl = controllerRef.current;
  const launchPractice = async () => {
    if (!ctrl || !uiState || switching || practiceMode) return;
    setSwitching(true);
    setLaunchError(null);
    try {
      await ctrl.startRainyNightPractice();
    } catch {
      setLaunchError('Practice could not start. Reload to reopen your career checkpoint.');
    } finally {
      setSwitching(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, overflow: 'hidden', background: '#0b0d10' }}>
      <canvas
        ref={canvasRef}
        id="deadly-roads-canvas"
        data-testid="game-canvas"
        style={{
          position: 'fixed',
          inset: 0,
          width: '100vw',
          height: '100vh',
          display: 'block',
          outline: 'none',
        }}
      />

      {(!uiState?.initialized || bootError !== null) && (
        <ExpeditionBoot stage={bootStage} error={bootError} />
      )}

      {uiState && uiState.initialized && bootError === null && (
        <>
          {!uiState.inMenu && (
            <>
              <GameplayHud
                practiceMode={practiceMode}
                snapshot={uiState.debugSnapshot}
                activeMission={uiState.activeMission}
                vehicleSpec={uiState.activeVehicle}
                nextStopName={uiState.nextStopName}
                nextStopDistanceM={uiState.nextStopDistanceM}
                altitudeM={uiState.altitudeM}
                gradientPct={uiState.gradientPct}
                hudHidden={hudHidden}
                devInspectorOpen={inspectorOpen}
                audioMuted={uiState.audioMuted}
                accessibility={uiState.saveGame.accessibility}
                onCycleCamera={() => ctrl?.cycleCameraMode()}
                onToggleHudHidden={() => setHudHidden((v) => !v)}
                onToggleDevInspector={() => setInspectorOpen((v) => !v)}
                onOpenGarage={() => {
                  ctrl?.setPaused(true);
                  setGarageOpen(true);
                }}
                onOpenSettings={() => {
                  ctrl?.setPaused(true);
                  setSettingsOpen(true);
                }}
                onOpenMenu={goToMenu}
                onOpenRecovery={() => setRecoveryOpen(true)}
                onToggleAudioMute={() => ctrl?.toggleAudioMute()}
                onToggleLowRange={() => ctrl?.triggerDiscreteAction('toggle_low_range')}
                onToggleDiffLock={() => ctrl?.triggerDiscreteAction('toggle_diff_lock')}
                onToggleAwd={() => ctrl?.triggerDiscreteAction('toggle_awd')}
                onToggleRetarder={() => ctrl?.triggerDiscreteAction('toggle_retarder')}
                onToggleHandbrake={() => ctrl?.triggerDiscreteAction('toggle_handbrake')}
                onToggleHeadlights={() => ctrl?.triggerDiscreteAction('toggle_headlights')}
                onToggleWipers={() => ctrl?.triggerDiscreteAction('toggle_wipers')}
                onToggleDoors={() => ctrl?.triggerDiscreteAction('toggle_doors')}
                onToggleDriveHand={() => ctrl?.triggerDiscreteAction('toggle_drive_hand')}
                onDismissMissionToMenu={goToMenu}
                onRestartMission={() => ctrl?.startMission(uiState.activeMission.id)}
              />

              {!hudHidden && (
                <MobileTouchControls
                  forceShow={forceTouchControls}
                  handbrakeActive={uiState.debugSnapshot.vehicle.handbrake}
                  headlightsActive={uiState.debugSnapshot.vehicle.headlights}
                  cameraMode={uiState.debugSnapshot.cameraMode}
                  onTouchInput={(t) => ctrl?.setTouchInput(t)}
                  onToggleHandbrake={() => ctrl?.triggerDiscreteAction('toggle_handbrake')}
                  onToggleHeadlights={() => ctrl?.triggerDiscreteAction('toggle_headlights')}
                  onCycleCamera={() => ctrl?.cycleCameraMode()}
                />
              )}
            </>
          )}

          {uiState.inMenu && !garageOpen && !settingsOpen && (
            <MainMenu
              saveGame={uiState.saveGame}
              vehicles={VEHICLES_CATALOG}
              missions={MISSIONS_CATALOG}
              isPausedInGame={uiState.debugSnapshot.missionState.elapsedS > 1}
              onContinue={() => ctrl?.continueJourney()}
              onStartPractice={() => { void launchPractice(); }}
              switching={switching}
              launchError={launchError}
              onStartMission={(id) => ctrl?.startMission(id)}
              onOpenGarage={() => setGarageOpen(true)}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          )}

          <GarageModal
            isOpen={garageOpen}
            saveGame={uiState.saveGame}
            vehicles={VEHICLES_CATALOG}
            economy={ECONOMY_CONFIG}
            onSelectVehicle={(id) => ctrl?.selectVehicle(id)}
            onUpdateCustomization={(id, patch) => ctrl?.updateCustomization(id, patch)}
            onRepairComponent={(id, comp) => ctrl?.repairComponent(id, comp)}
            onRepairAll={(id) => ctrl?.repairAll(id)}
            onRefuel={(id) => ctrl?.refuel(id)}
            onInstallUpgrade={(id, upg) => ctrl?.installUpgrade(id, upg)}
            onClose={() => {
              setGarageOpen(false);
              if (!uiState.inMenu) ctrl?.setPaused(false);
            }}
          />

          <SettingsModal
            practiceMode={practiceMode}
            isOpen={settingsOpen}
            activePreset={uiState.saveGame.selectedPreset}
            mobileFpsMode={uiState.saveGame.mobileFpsMode}
            weather={uiState.debugSnapshot.weather.id}
            timeOfDayHours={uiState.debugSnapshot.weather.timeOfDayHours}
            accessibility={uiState.saveGame.accessibility}
            audioMuted={uiState.audioMuted}
            audioVolume={uiState.audioVolume}
            forceTouchControls={forceTouchControls}
            canInstallPwa={Boolean(installPrompt)}
            savedAtIso={uiState.saveGame.savedAtIso}
            onChangePreset={(p) => ctrl?.setGraphicsPreset(p)}
            onChangeMobileFps={(m) => ctrl?.setMobileFpsMode(m)}
            onChangeWeather={(w) => ctrl?.setWeather(w)}
            onChangeTimeOfDay={(h) => ctrl?.setTimeOfDay(h)}
            onChangeAccessibility={(patch) => ctrl?.updateAccessibility(patch)}
            onToggleAudioMute={() => ctrl?.toggleAudioMute()}
            onChangeAudioVolume={(vol) => ctrl?.setAudioVolume(vol)}
            onToggleForceTouchControls={(en) => setForceTouchControls(en)}
            onSaveNow={() => ctrl?.persistSaveNow()}
            onResetSave={() => ctrl?.resetSave()}
            onInstallPwa={handleInstallPwa}
            onClose={() => {
              setSettingsOpen(false);
              if (!uiState.inMenu) ctrl?.setPaused(false);
            }}
          />

          <RecoveryModal
            isOpen={recoveryOpen && !uiState.inMenu}
            recoveryStatus={uiState.recoveryStatus}
            credits={uiState.saveGame.credits}
            economy={ECONOMY_CONFIG}
            onWinchRecover={() => {
              ctrl?.winchRecover();
              setRecoveryOpen(false);
            }}
            onTowRecover={() => {
              ctrl?.towRecover();
              setRecoveryOpen(false);
            }}
            onClose={() => setRecoveryOpen(false)}
          />

          <DevInspectorDrawer
            isOpen={inspectorOpen}
            snapshot={uiState.debugSnapshot}
            onTriggerRockfall={(zoneId) => ctrl?.triggerRockfall(zoneId)}
            onClearAllRockfalls={() => ctrl?.clearAllRockfalls()}
            onSetWeather={(w) => ctrl?.setWeather(w)}
            onSetTimeOfDay={(h) => ctrl?.setTimeOfDay(h)}
            onClose={() => setInspectorOpen(false)}
          />
        </>
      )}
    </div>
  );
};

export function getActiveVehicleDisplayName(id: string): string {
  return getVehicleSpecById(id).name;
}
