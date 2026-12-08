import type { MinigameId } from '../../shared/types';
import { alarmMinigame } from './alarmGame';
import { chairsMinigame } from './chairsGame';
import { craftgunMinigame } from './craftgunGame';
import { sawsMinigame } from './sawsGame';
import { shootoutMinigame } from './shootoutGame';
import type { MinigameDefinition } from './types';

export const MINIGAME_REGISTRY: Record<MinigameId, MinigameDefinition> = {
  alarm: alarmMinigame,
  craftgun: craftgunMinigame,
  shootout: shootoutMinigame,
  chairs: chairsMinigame,
  saws: sawsMinigame,
};

export function getMinigameDefinition(id: MinigameId): MinigameDefinition {
  return MINIGAME_REGISTRY[id];
}
