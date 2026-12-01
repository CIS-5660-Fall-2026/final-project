import { useEffect, useRef, useState } from 'react';
import { startScene, type SceneController } from './sceneManager';
import { HudOverlay } from './ui/HudOverlay';
import type { AntSettings } from './types/AntSettings';
import { DEFAULT_ANT_SETTINGS } from './types/AntSettings';

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneControllerRef = useRef<SceneController | null>(null);

  const [foodCount, setFoodCount] = useState(0);
  const [antSettings, setAntSettings] = useState<AntSettings>(DEFAULT_ANT_SETTINGS);

  const handleAntSettingsChange = (next: AntSettings) => {
    setAntSettings(next);
    sceneControllerRef.current?.updateAntSettings(next);
  };

  const handleToggleAntMan = (enabled: boolean) => {
    sceneControllerRef.current?.setAntManMode(enabled);
  };

  const handleToggleFollowAnt = (enabled: boolean) => {
    sceneControllerRef.current?.setFollowAnt(enabled);
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const abortController = new AbortController();

    void startScene(canvas, abortController.signal, {
      onFoodChange: setFoodCount,
    })
      .then((sceneController) => {
        if (abortController.signal.aborted) {
          sceneController.destroy();
        } else {
          sceneControllerRef.current = sceneController;
        }
      })
      .catch((error) => {
        if (!abortController.signal.aborted) console.error(error);
      });

    return () => {
      abortController.abort();
      sceneControllerRef.current?.destroy();
      sceneControllerRef.current = null;
    };
  }, []);

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh' }}>
      <canvas
        ref={canvasRef}
        style={{ display: 'block', width: '100%', height: '100%' }}
      />
      <HudOverlay
        foodCount={foodCount}
        antSettings={antSettings}
        onAntSettingsChange={handleAntSettingsChange}
        onToggleAntMan={handleToggleAntMan}
        onToggleFollowAnt={handleToggleFollowAnt}
      />
    </div>
  );
}