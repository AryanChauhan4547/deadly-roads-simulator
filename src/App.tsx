import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { BootStage } from './game/bootStages.ts';
import type { TouchInputState } from './engine/InputManager.ts';
import { ExpeditionBoot } from './ui/ExpeditionBoot.tsx';
import { MISSIONS_CATALOG } from './missions/MissionManager.ts';
import { RECOVERY_DIALOG_ENABLED } from './game/featureFlags.ts';
import {
  ECONOMY_CONFIG,
  FLEET_VEHICLES,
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
  PhotoMode,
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

  const [garageOpen, setGarageOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [hudHidden, setHudHidden] = useState(false);
  const [forceTouchControls, setForceTouchControls] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [, setInitProgress] = useState<{ stage: string; fraction: number }>({
    stage: 'Starting engine',
    fraction: 0,
  });
  const [colorblindSafe, setColorblindSafe] = useState<boolean>(
    () => window.localStorage.getItem('dr-colorblind-safe') === '1',
  );
  const [reducedMotion, setReducedMotion] = useState<boolean>(
    () => window.localStorage.getItem('dr-reduced-motion') === '1',
  );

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
    const ctrl = new GameController(
      canvas,
      (nextState) => {
        if (active) setUiState(nextState);
      },
      (stage, fraction) => setInitProgress({ stage, fraction }),
    );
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

  const openGarage = useCallback(() => {
    const ctrl = controllerRef.current;
    if (uiState && !uiState.inMenu) ctrl?.setPaused(true);
    ctrl?.setShowroomMode(true);
    setGarageOpen(true);
  }, [uiState]);

  const closeGarage = useCallback(() => {
    const ctrl = controllerRef.current;
    setGarageOpen(false);
    ctrl?.setShowroomMode(false);
    ctrl?.endPreview();
    if (uiState && !uiState.inMenu) ctrl?.setPaused(false);
  }, [uiState]);

  const driveVehicle = useCallback(
    (vehicleId: string) => {
      const ctrl = controllerRef.current;
      ctrl?.selectVehicle(vehicleId);
      setGarageOpen(false);
      ctrl?.setShowroomMode(false);
      if (uiState?.inMenu) {
        ctrl?.continueJourney();
      } else {
        ctrl?.setPaused(false);
      }
    },
    [uiState],
  );

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.repeat) return;
      const target = ev.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA');
      if (ev.code === 'F9') {
        ev.preventDefault();
        setInspectorOpen((v) => !v);
      } else if (ev.code === 'KeyP' && !typing && uiState?.initialized) {
        ev.preventDefault();
        controllerRef.current?.setPhotoMode(!uiState.photoMode);
      } else if (ev.code === 'KeyH' && !typing) {
        // Note: KeyH is Horn in InputManager; Shift+H toggles No-HUD mode cleanly
        if (ev.shiftKey) {
          ev.preventDefault();
          setHudHidden((v) => !v);
        }
      } else if (ev.code === 'KeyR' && RECOVERY_DIALOG_ENABLED && !typing && uiState && !uiState.inMenu) {
        setRecoveryOpen(true);
      } else if (ev.code === 'Escape') {
        if (uiState?.photoMode) {
          controllerRef.current?.setPhotoMode(false);
        } else if (garageOpen) {
          closeGarage();
        } else if (settingsOpen) {
          setSettingsOpen(false);
          if (uiState && !uiState.inMenu) controllerRef.current?.setPaused(false);
        } else if (recoveryOpen && !uiState?.recoveryStatus.immobilized) {
          setRecoveryOpen(false);
        } else if (uiState && !uiState.inMenu) {
          controllerRef.current?.openMenu();
        } else if (uiState && uiState.inMenu) {
          controllerRef.current?.continueJourney();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [garageOpen, settingsOpen, recoveryOpen, uiState, closeGarage]);

  // Stable identity: MobileTouchControls zeroes input on effect cleanup,
  // so a fresh inline callback per render killed held GAS within ~150 ms.
  const handleTouchInput = useCallback((t: TouchInputState) => {
    controllerRef.current?.setTouchInput(t);
  }, []);

  const handleInstallPwa = useCallback(async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  }, [installPrompt]);

  const ctrl = controllerRef.current;

  return (
    <div
      className={`${colorblindSafe ? 'dr-colorblind-safe' : ''} ${reducedMotion ? 'dr-reduced-motion' : ''}`}
      style={{ position: 'fixed', inset: 0, overflow: 'hidden', background: '#0b0d10' }}
    >
      <canvas
        ref={canvasRef}
        id="deadly-roads-canvas"
        data-testid="game-canvas"
        style={{
          position: 'fixed',
          inset: 0,
          width: '100dvw',
          height: '100dvh',
          display: 'block',
          outline: 'none',
        }}
      />

      {(!uiState?.initialized || bootError !== null) && (
        <ExpeditionBoot stage={bootStage} error={bootError} />
      )}

      {uiState && uiState.initialized && bootError === null && (
        <>
          {!uiState.inMenu && !uiState.photoMode && (
            <>
              <GameplayHud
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
                onOpenGarage={openGarage}
                minimap={uiState.minimap}
                onOpenPhotoMode={() => ctrl?.setPhotoMode(true)}
                graphicsPreset={uiState.saveGame.selectedPreset}
                onCycleGraphicsPreset={() => ctrl?.cycleGraphicsPreset()}
                gamepadConnected={uiState.gamepadConnected}
                onOpenSettings={() => {
                  ctrl?.setPaused(true);
                  setSettingsOpen(true);
                }}
                onOpenMenu={() => ctrl?.openMenu()}
                onOpenRecovery={RECOVERY_DIALOG_ENABLED ? () => setRecoveryOpen(true) : undefined}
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
                onDismissMissionToMenu={() => ctrl?.openMenu()}
                onRestartMission={() => ctrl?.startMission(uiState.activeMission.id)}
              />

              {!hudHidden && (
                <MobileTouchControls
                  forceShow={forceTouchControls}
                  handbrakeActive={uiState.debugSnapshot.vehicle.handbrake}
                  headlightsActive={uiState.debugSnapshot.vehicle.headlights}
                  cameraMode={uiState.debugSnapshot.cameraMode}
                  onTouchInput={handleTouchInput}
                  onToggleHandbrake={() => ctrl?.triggerDiscreteAction('toggle_handbrake')}
                  onToggleHeadlights={() => ctrl?.triggerDiscreteAction('toggle_headlights')}
                  onCycleCamera={() => ctrl?.cycleCameraMode()}
                />
              )}
            </>
          )}

          {uiState.inMenu && !garageOpen && !settingsOpen && !uiState.photoMode && (
            <MainMenu
              saveGame={uiState.saveGame}
              vehicles={VEHICLES_CATALOG}
              missions={MISSIONS_CATALOG}
              isPausedInGame={uiState.debugSnapshot.missionState.elapsedS > 1}
              onContinue={() => ctrl?.continueJourney()}
              onStartMission={(id) => ctrl?.startMission(id)}
              onOpenGarage={openGarage}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          )}

          <GarageModal
            isOpen={garageOpen}
            saveGame={uiState.saveGame}
            vehicles={VEHICLES_CATALOG}
            fleet={FLEET_VEHICLES}
            economy={ECONOMY_CONFIG}
            vehicleLoading={uiState.vehicleLoading}
            vehicleLoadError={uiState.vehicleLoadError}
            spawnedVehicleId={uiState.spawnedVehicleId}
            onSelectVehicle={(id) => ctrl?.selectVehicle(id)}
            onPreviewVehicle={(id) => ctrl?.previewVehicle(id)}
            onDriveVehicle={driveVehicle}
            onUpdateCustomization={(id, patch) => ctrl?.updateCustomization(id, patch)}
            onRepairComponent={(id, comp) => ctrl?.repairComponent(id, comp)}
            onRepairAll={(id) => ctrl?.repairAll(id)}
            onRefuel={(id) => ctrl?.refuel(id)}
            onInstallUpgrade={(id, upg) => ctrl?.installUpgrade(id, upg)}
            onClose={closeGarage}
          />

          {uiState.photoMode && (
            <PhotoMode
              camera={uiState.photoCamera}
              onChangeCamera={(patch) => ctrl?.setPhotoCamera(patch)}
              onCapture={() => ctrl?.capturePhotoDataUrl() ?? null}
              onExit={() => ctrl?.setPhotoMode(false)}
            />
          )}

          <SettingsModal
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
            frameGenerationMode={uiState.saveGame.frameGenerationMode ?? 'auto'}
            onChangeFrameGeneration={(m) => ctrl?.setFrameGenerationMode(m)}
            onChangeWeather={(w) => ctrl?.setWeather(w)}
            onChangeTimeOfDay={(h) => ctrl?.setTimeOfDay(h)}
            onChangeAccessibility={(patch) => ctrl?.updateAccessibility(patch)}
            onToggleAudioMute={() => ctrl?.toggleAudioMute()}
            onChangeAudioVolume={(vol) => ctrl?.setAudioVolume(vol)}
            onToggleForceTouchControls={(en) => setForceTouchControls(en)}
            onSaveNow={() => ctrl?.persistSaveNow()}
            onResetSave={() => ctrl?.resetSave()}
            onInstallPwa={handleInstallPwa}
            colorblindSafe={colorblindSafe}
            onToggleColorblindSafe={(en) => {
              setColorblindSafe(en);
              window.localStorage.setItem('dr-colorblind-safe', en ? '1' : '0');
            }}
            reducedMotion={reducedMotion}
            onToggleReducedMotion={(en) => {
              setReducedMotion(en);
              window.localStorage.setItem('dr-reduced-motion', en ? '1' : '0');
            }}
            onClose={() => {
              setSettingsOpen(false);
              if (!uiState.inMenu) ctrl?.setPaused(false);
            }}
          />

          {RECOVERY_DIALOG_ENABLED && (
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
          )}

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
