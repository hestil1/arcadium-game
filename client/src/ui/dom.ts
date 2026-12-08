import { SKIN_BY_ID } from '../../../shared/constants';
import type { ArkavrikSkinId } from '../../../shared/types';

export function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required DOM element: #${id}`);
  }
  return el as T;
}

export function setInlineError(el: HTMLElement, message: string | null): void {
  if (!message) {
    el.textContent = '';
    el.classList.add('hidden');
  } else {
    el.textContent = message;
    el.classList.remove('hidden');
  }
}

export async function copyTextToClipboard(text: string): Promise<void> {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const temp = document.createElement('textarea');
  temp.value = text;
  temp.style.position = 'fixed';
  temp.style.left = '-9999px';
  document.body.appendChild(temp);
  temp.select();
  document.execCommand('copy');
  document.body.removeChild(temp);
}

export interface ResultsPlayerCellOptions {
  auraColor?: string;
  isMe?: boolean;
  disconnected?: boolean;
}

export function createResultsPlayerCell(
  skin: ArkavrikSkinId,
  nickname: string,
  displayLabel: string,
  options?: ResultsPlayerCellOptions
): HTMLDivElement {
  const playerCell = document.createElement('div');
  playerCell.className = 'results-player-cell';
  const aura = options?.auraColor ?? SKIN_BY_ID[skin].auraColor;
  playerCell.style.setProperty('--row-aura', aura);

  const avatarBox = document.createElement('div');
  avatarBox.className = 'results-avatar-box';

  const img = document.createElement('img');
  img.src = SKIN_BY_ID[skin].spritePath;
  img.alt = nickname;
  img.className = 'pixel-sprite';
  avatarBox.appendChild(img);

  const textWrap = document.createElement('div');
  textWrap.className = 'results-player-meta';

  if (options) {
    const nameSpan = document.createElement('span');
    nameSpan.className = 'results-player-name';
    nameSpan.textContent = nickname;
    textWrap.appendChild(nameSpan);

    if (options.isMe) {
      const meBadge = document.createElement('span');
      meBadge.className = 'badge badge-you';
      meBadge.textContent = 'ТЫ';
      textWrap.appendChild(meBadge);
    }

    if (options.disconnected) {
      const leftBadge = document.createElement('span');
      leftBadge.className = 'badge badge-left';
      leftBadge.textContent = 'ВЫШЕЛ';
      textWrap.appendChild(leftBadge);
    }
  } else {
    const nameSpan = document.createElement('span');
    nameSpan.className = 'results-player-name';
    nameSpan.textContent = displayLabel;
    textWrap.appendChild(nameSpan);
  }

  playerCell.append(avatarBox, textWrap);
  return playerCell;
}
