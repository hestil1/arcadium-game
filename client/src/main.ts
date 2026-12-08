import './styles.css';
import { AudioManager } from './audio';
import { GameRenderer } from './gameRenderer';
import { NetworkClient } from './network';
import { UiManager } from './uiManager';

function bootstrap(): void {
  const canvas = document.getElementById('arena-canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error('Arena canvas element #arena-canvas not found');
  }

  const audio = new AudioManager();
  const renderer = new GameRenderer(canvas, {
    onMatchEvent: (ev, isLocal, match) => {
      switch (ev.type) {
        case 'dash':
          audio.playDash(isLocal);
          break;
        case 'push':
          audio.playPushHit();
          break;
        case 'shoot': {
          const shooter = match?.players.find((p) => p.id === ev.playerId);
          audio.playShoot(
            isLocal,
            (shooter?.tripleShotLeftMs ?? 0) > 0,
            match?.minigameId === 'craftgun'
          );
          break;
        }
        case 'bullet_wall':
          audio.playBulletWall();
          break;
        case 'damage':
          audio.playDamage();
          break;
        case 'saw_warning':
          audio.playSawWarning();
          break;
        case 'saw_spawn':
          audio.playSawSpawn();
          break;
        case 'saw_bounce':
          audio.playSawBounce();
          break;
        case 'eliminated':
          if (ev.text !== '') {
            audio.playEliminated();
          }
          break;
        case 'bonus_spawn':
          audio.playBonusSpawn();
          break;
        case 'bonus_pickup':
          audio.playBonusPickup();
          break;
        case 'easter_egg':
          audio.playEasterEgg();
          break;
        case 'fatality':
          audio.playFatality();
          break;
        case 'part_pickup':
          audio.playPartPickup();
          break;
        case 'part_drop':
          audio.playPartDrop();
          break;
        case 'part_deposit':
          if (ev.partType) {
            audio.playPartDeposit(ev.partType);
          }
          break;
        case 'craft_complete':
          audio.playCraftComplete();
          break;
        case 'music_stop':
          audio.stopChairsBeat(true);
          break;
        case 'chair_sit':
          audio.playChairSit();
          break;
        case 'ko':
          audio.playKo();
          break;
        case 'clock_glitch':
          audio.playClockGlitch();
          break;
        case 'clock_tick':
          audio.playClockTick(ev.angle === 1);
          break;
        case 'alarm_lock':
          audio.playAlarmLock();
          break;
        case 'alarm_ring':
          audio.playAlarmRing();
          break;
        case 'groundhog':
          audio.playGroundhog();
          break;
        default:
          break;
      }
    },
  });

  let ui: UiManager | null = null;

  const network = new NetworkClient({
    onConnectChange: (connected) => {
      ui?.handleConnectionChange(connected);
    },
    onRoomState: (snapshot) => {
      ui?.handleRoomState(snapshot);
    },
    onMatchState: (match) => {
      ui?.handleMatchState(match);
    },
    onNotice: (notice) => {
      ui?.handleNotice(notice);
    },
  });

  ui = new UiManager(network, renderer, audio, canvas);
  ui.handleConnectionChange(network.isConnected());
  renderer.start();
}

bootstrap();
