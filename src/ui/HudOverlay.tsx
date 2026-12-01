import { useState } from 'react';
import { DEFAULT_ANT_SETTINGS, type AntSettings } from '../types/AntSettings';

interface HudOverlayProps {
  foodCount: number;
  antSettings: AntSettings;
  onAntSettingsChange: (next: AntSettings) => void;
  onToggleAntMan: (enabled: boolean) => void;
  onToggleFollowAnt: (enabled: boolean) => void;
}

export function HudOverlay({
  foodCount,
  antSettings,
  onAntSettingsChange,
  onToggleAntMan,
  onToggleFollowAnt,
}: HudOverlayProps) {
  const [open, setOpen] = useState(true);
  const [isAntMan, setIsAntMan] = useState(false);
  const [isFollowingAnt, setIsFollowingAnt] = useState(false);

  const handleToggleAntMan = () => {
    const next = !isAntMan;
    setIsAntMan(next);
    onToggleAntMan(next);
  };

  const handleToggleFollowAnt = () => {
    const next = !isFollowingAnt;
    setIsFollowingAnt(next);
    onToggleFollowAnt(next);
  };

  const update = <K extends keyof AntSettings>(key: K, value: AntSettings[K]) => {
    onAntSettingsChange({ ...antSettings, [key]: value });
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        pointerEvents: 'none',
        padding: '24px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'flex-start',
        gap: '12px',
        fontFamily: 'sans-serif',
      }}
    >
      {/* Food Counter */}
      <div
        style={{
          pointerEvents: 'auto',
          background: 'rgba(0, 0, 0, 0.65)',
          color: 'white',
          padding: '8px 14px',
          width: '260px',
          boxSizing: 'border-box',
        }}
      >
        Food Found: {foodCount}
      </div>

      {/* Ant System Settings */}
      <div
        style={{
          pointerEvents: 'auto',
          background: 'rgba(0, 0, 0, 0.72)',
          color: 'white',
          padding: '12px 14px',
          width: '260px',
          boxSizing: 'border-box',
          fontSize: '13px',
          maxHeight: '80vh',
          overflowY: 'auto',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: open ? '10px' : 0,
            cursor: 'pointer',
            fontWeight: 600,
          }}
          onClick={() => setOpen((o) => !o)}
        >
          <span>Ant Settings</span>
          <span>{open ? '▾' : '▸'}</span>
        </div>

        {open && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <Slider
              label="Ant Count"
              value={antSettings.antCount}
              min={1}
              max={5000}
              step={1}
              onChange={(v) => update('antCount', v)}
            />
            <Slider
              label="Move Speed"
              value={antSettings.moveSpeed}
              min={0.5}
              max={15}
              step={0.1}
              onChange={(v) => update('moveSpeed', v)}
            />
            <Slider
              label="Max Lifetime (s)"
              value={antSettings.maxLifetime}
              min={5}
              max={180}
              step={0.1}
              onChange={(v) => update('maxLifetime', v)}
            />
            <Slider
              label="Pheromone Drop (s) (how long ants drop before running out)"
              value={antSettings.pheromoneDropDuration}
              min={0}
              max={120}
              step={0.1}
              onChange={(v) => update('pheromoneDropDuration', v)}
            />
            <Slider
              label="Pheromone Strength (follow pheromones)"
              value={antSettings.pheromoneStrength}
              min={0}
              max={15}
              step={0.1}
              onChange={(v) => update('pheromoneStrength', v)}
            />
            <Slider
              label="Wander Strength (random movement)"
              value={antSettings.wanderStrength}
              min={0}
              max={5}
              step={0.1}
              onChange={(v) => update('wanderStrength', v)}
            />
            <Slider
              label="Steer Strength (go to food)"
              value={antSettings.steerStrength}
              min={1}
              max={25}
              step={0.1}
              onChange={(v) => update('steerStrength', v)}
            />
            <Slider
              label="Obstacle Avoid"
              value={antSettings.obstacleAvoidStrength}
              min={0}
              max={30}
              step={0.1}
              onChange={(v) => update('obstacleAvoidStrength', v)}
            />

            <button
            type="button"
            onClick={handleToggleAntMan}
            style={{
                marginTop: '4px',
                padding: '6px 10px',
                borderRadius: '4px',
                border: '1px solid rgba(255, 255, 255, 0.25)',
                background: isAntMan
                ? 'rgba(220, 60, 60, 0.55)'
                : 'rgba(255, 255, 255, 0.1)',
                color: 'white',
                cursor: 'pointer',
                fontSize: '12px',
                fontWeight: 600,
            }}
            >
                {isAntMan ? 'MAN MODE!' : 'turn to man?'}
            </button>

            <button
              type="button"
              onClick={handleToggleFollowAnt}
              style={{
                marginTop: '4px',
                padding: '6px 10px',
                borderRadius: '4px',
                border: '1px solid rgba(255, 255, 255, 0.25)',
                background: isFollowingAnt
                  ? 'rgba(60, 150, 220, 0.55)'
                  : 'rgba(255, 255, 255, 0.1)',
                color: 'white',
                cursor: 'pointer',
                fontSize: '12px',
                fontWeight: 600,
              }}
            >
              {isFollowingAnt ? 'Stop Following Ant' : 'Follow Ant'}
            </button>

            <button
              type="button"
              onClick={() => onAntSettingsChange({ ...DEFAULT_ANT_SETTINGS })}
              style={{
                marginTop: '4px',
                padding: '6px 10px',
                background: 'rgba(255, 255, 255, 0.1)',
                color: 'white',
                cursor: 'pointer',
                fontSize: '12px',
                fontWeight: 600,
              }}
            >
              Reset Settings
            </button>
          </div>
        )}
      </div>

      {/* Bottom tooltip */}
      <div
        style={{
          position: 'fixed',
          bottom: '20px',
          left: '50%',
          transform: 'translateX(-50%)',
          background: 'rgba(0, 0, 0, 0.65)',
          color: 'white',
          padding: '8px 14px',
          fontSize: '13px',
        }}
      >
        Right click + WASD QE to move camera. Shift to go faster.
        P to pause.
        Left click to place food, Ctrl+Left click to place obstacles
      </div>
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
        <span>{label}</span>
        <span style={{ opacity: 0.85 }}>{value}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </label>
  );
}