import {
  isMarmokNickname,
  LOBBY_MODE_OPTIONS,
  PUBLIC_ARKAVRIK_SKINS,
  SKIN_BY_ID,
} from '../../../shared/constants';
import type {
  ArkavrikSkinId,
  LobbyGameMode,
  RoomSnapshot,
} from '../../../shared/types';
import { byId, setInlineError } from './dom';

const MODE_ICONS: Record<LobbyGameMode, string> = {
  tournament: '🏆',
  alarm: '⏰',
  craftgun: '🔧',
  shootout: '🎯',
  chairs: '🪑',
  saws: '⚙️',
};

export interface LobbyScreenHandlers {
  onCopyLink: () => void;
  onLeaveLobby: () => void;
  onSelectMode: (mode: LobbyGameMode) => void;
  onSelectSkin: (skin: ArkavrikSkinId) => void;
  onToggleReady: () => void;
  onStartMatch: () => void;
}

export class LobbyScreen {
  private readonly handlers: LobbyScreenHandlers;

  private readonly lobbyRoomCode = byId<HTMLElement>('lobby-room-code');
  private readonly btnCopyLink = byId<HTMLButtonElement>('btn-copy-link');
  private readonly copyFeedback = byId<HTMLElement>('copy-feedback');
  private readonly btnLeaveLobby = byId<HTMLButtonElement>('btn-leave-lobby');
  private readonly lobbyModeHint = byId<HTMLElement>('lobby-mode-hint');
  private readonly lobbyModeGrid = byId<HTMLElement>('lobby-mode-grid');
  private readonly lobbyPlayerCount = byId<HTMLElement>('lobby-player-count');
  private readonly lobbyPlayersList = byId<HTMLElement>('lobby-players-list');
  private readonly lobbySkinGrid = byId<HTMLElement>('lobby-skin-grid');
  private readonly lobbyError = byId<HTMLElement>('lobby-error');
  private readonly lobbyStatusText = byId<HTMLElement>('lobby-status-text');
  private readonly lobbyControlsLegend = byId<HTMLElement>('lobby-controls-legend');
  private readonly btnToggleReady = byId<HTMLButtonElement>('btn-toggle-ready');
  private readonly btnStartMatch = byId<HTMLButtonElement>('btn-start-match');

  private copyTimer: number | null = null;

  constructor(handlers: LobbyScreenHandlers) {
    this.handlers = handlers;

    this.btnCopyLink.addEventListener('click', () => {
      this.handlers.onCopyLink();
    });
    this.btnLeaveLobby.addEventListener('click', () => {
      this.handlers.onLeaveLobby();
    });
    this.btnToggleReady.addEventListener('click', () => {
      this.handlers.onToggleReady();
    });
    this.btnStartMatch.addEventListener('click', () => {
      this.handlers.onStartMatch();
    });
  }

  public setError(message: string | null): void {
    setInlineError(this.lobbyError, message);
  }

  public showCopyFeedback(): void {
    this.copyFeedback.classList.remove('hidden');
    if (this.copyTimer !== null) {
      window.clearTimeout(this.copyTimer);
    }
    this.copyTimer = window.setTimeout(() => {
      this.copyFeedback.classList.add('hidden');
    }, 2200);
  }

  public applyTouchHints(enabled: boolean): void {
    if (enabled) {
      this.lobbyControlsLegend.innerHTML =
        '<span><strong>Джойстик (слева)</strong> &mdash; движение Аркаврика</span>' +
        '<span><strong>Кнопка (справа)</strong> &mdash; ТОЛЧОК / СТОП! / СЕСТЬ! / ОГОНЬ</span>' +
        '<span><strong>Автонаводка</strong> &mdash; целится в ближайшего соперника</span>';
    } else {
      this.lobbyControlsLegend.innerHTML =
        '<span><kbd>WASD</kbd> / <kbd>&uarr;&darr;&larr;&rarr;</kbd> &mdash; движение</span>' +
        '<span><kbd>Space</kbd> / <kbd>Shift</kbd> &mdash; рывок-толчок (1.5 с)</span>' +
        '<span><kbd>E</kbd> / <kbd>Space</kbd> &mdash; STOP / сесть на стул</span>' +
        '<span><kbd>Мышь + ЛКМ</kbd> / <kbd>Space</kbd> &mdash; прицел и огонь</span>';
    }
  }

  public render(room: RoomSnapshot, myId: string | undefined): void {
    const me = room.players.find((p) => p.id === myId);
    const isHost = Boolean(me?.isHost);

    this.lobbyRoomCode.textContent = room.code;
    this.lobbyPlayerCount.textContent = `${room.players.length}/${room.maxPlayers}`;
    this.setError(null);

    const targetUrl = `${window.location.pathname}?room=${room.code}`;
    if (window.location.search !== `?room=${room.code}`) {
      window.history.replaceState(null, '', targetUrl);
    }

    this.renderModeSelector(room, isHost);
    this.renderPlayersList(room, myId);
    this.renderSkinGrid(room, myId);

    this.btnToggleReady.classList.toggle('hidden', isHost);
    if (me) {
      this.btnToggleReady.textContent = me.ready ? 'СНЯТЬ ГОТОВНОСТЬ' : '✓ Я ГОТОВ!';
      this.btnToggleReady.classList.toggle('ghost-btn', me.ready);
      this.btnToggleReady.classList.toggle('accent-btn', !me.ready);
    }

    this.btnStartMatch.classList.toggle('hidden', !isHost);
    const hasEnoughPlayers = room.players.length >= room.minPlayers;
    const unreadyGuests = room.players.filter((p) => !p.isHost && !p.ready);
    const allReady = hasEnoughPlayers && unreadyGuests.length === 0;
    const canStart = isHost && allReady;
    this.btnStartMatch.disabled = !canStart;

    const statusWrap = this.lobbyStatusText.parentElement;
    if (statusWrap) {
      statusWrap.classList.toggle('all-ready', allReady);
    }

    if (!hasEnoughPlayers) {
      this.lobbyStatusText.textContent = `Скопируйте ссылку и пригласите друга (${room.players.length}/${room.minPlayers})`;
    } else if (unreadyGuests.length > 0) {
      this.lobbyStatusText.textContent = `Ожидаем готовности: ${unreadyGuests
        .map((p) => p.nickname)
        .join(', ')}`;
    } else if (isHost) {
      this.lobbyStatusText.textContent = 'Все в сборе и готовы — запускай матч!';
    } else {
      this.lobbyStatusText.textContent = 'Все готовы! Хост скоро запустит матч.';
    }
  }

  private renderModeSelector(room: RoomSnapshot, isHost: boolean): void {
    this.lobbyModeHint.textContent = isHost
      ? 'Выбери режим матча (ты хост)'
      : 'Режим выбирает хост';
    this.lobbyModeGrid.innerHTML = '';

    for (const modeOpt of LOBBY_MODE_OPTIONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mode-chip';
      if (modeOpt.id === 'tournament') {
        btn.classList.add('featured-mode');
      }
      btn.style.setProperty('--mode-color', modeOpt.accentColor);
      const selected = room.selectedMode === modeOpt.id;
      if (selected) {
        btn.classList.add('selected');
      }
      btn.disabled = !isHost;

      const topRow = document.createElement('div');
      topRow.className = 'mode-chip-top';

      const titleWrap = document.createElement('span');
      titleWrap.className = 'mode-chip-title-wrap';

      const icon = document.createElement('span');
      icon.className = 'mode-chip-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = MODE_ICONS[modeOpt.id];

      const title = document.createElement('span');
      title.className = 'mode-chip-title';
      title.textContent = modeOpt.title;
      titleWrap.append(icon, title);

      const badge = document.createElement('span');
      badge.className = 'mode-chip-badge';
      badge.textContent = selected ? `✓ ${modeOpt.badge}` : modeOpt.badge;

      topRow.append(titleWrap, badge);

      const sub = document.createElement('span');
      sub.className = 'mode-chip-sub';
      sub.textContent = modeOpt.subtitle;

      btn.append(topRow, sub);
      btn.addEventListener('click', () => {
        if (isHost && !selected) {
          this.handlers.onSelectMode(modeOpt.id);
        }
      });
      this.lobbyModeGrid.appendChild(btn);
    }
  }

  private renderPlayersList(room: RoomSnapshot, myId: string | undefined): void {
    this.lobbyPlayersList.innerHTML = '';
    for (const player of room.players) {
      const li = document.createElement('li');
      li.className = 'player-row';
      li.style.setProperty('--player-color', player.auraColor);
      if (player.id === myId) {
        li.classList.add('is-me');
      }
      if (player.ready) {
        li.classList.add('is-ready');
      }

      const identity = document.createElement('div');
      identity.className = 'player-identity';

      const avatarWrap = document.createElement('div');
      avatarWrap.className = 'player-avatar-wrap';
      const avatarImg = document.createElement('img');
      avatarImg.src = SKIN_BY_ID[player.skin].spritePath;
      avatarImg.alt = player.nickname;
      avatarImg.className = 'pixel-sprite';
      avatarWrap.appendChild(avatarImg);

      const meta = document.createElement('div');
      meta.className = 'player-meta';

      const nameLine = document.createElement('div');
      nameLine.className = 'player-name-line';
      const nameSpan = document.createElement('span');
      nameSpan.className = 'player-nickname-text';
      nameSpan.textContent = player.nickname;
      nameLine.appendChild(nameSpan);

      if (player.isHost) {
        const hostBadge = document.createElement('span');
        hostBadge.className = 'badge badge-host';
        hostBadge.textContent = '★ ХОСТ';
        nameLine.appendChild(hostBadge);
      }
      if (player.id === myId) {
        const youBadge = document.createElement('span');
        youBadge.className = 'badge badge-you';
        youBadge.textContent = 'ТЫ';
        nameLine.appendChild(youBadge);
      }

      const sub = document.createElement('span');
      sub.className = 'player-skin-sub';
      sub.textContent = SKIN_BY_ID[player.skin].label;

      meta.append(nameLine, sub);
      identity.append(avatarWrap, meta);

      const readyPill = document.createElement('span');
      readyPill.className = `ready-pill ${player.ready ? 'ready' : 'not-ready'}`;
      readyPill.textContent = player.ready ? '✓ ГОТОВ' : '• ЖДЁМ';

      li.append(identity, readyPill);
      this.lobbyPlayersList.appendChild(li);
    }
  }

  private renderSkinGrid(room: RoomSnapshot, myId: string | undefined): void {
    this.lobbySkinGrid.innerHTML = '';
    const me = room.players.find((p) => p.id === myId);
    const canSeeMarmok = Boolean(
      me && (isMarmokNickname(me.nickname) || me.skin === 'marmok')
    );
    const availableSkins = canSeeMarmok
      ? [...PUBLIC_ARKAVRIK_SKINS, SKIN_BY_ID.marmok]
      : PUBLIC_ARKAVRIK_SKINS;

    for (const skin of availableSkins) {
      const owner = room.players.find((p) => p.skin === skin.id);
      const isMine = owner?.id === myId;
      const isTakenByOther = Boolean(owner && !isMine);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'skin-chip';
      if (skin.secret) {
        btn.classList.add('secret-skin');
      }
      btn.style.setProperty('--skin-color', skin.auraColor);
      if (isMine) {
        btn.classList.add('selected');
      }
      if (isTakenByOther) {
        btn.classList.add('taken');
      }
      btn.disabled = isTakenByOther;

      const spriteFrame = document.createElement('span');
      spriteFrame.className = 'skin-sprite-frame';

      const img = document.createElement('img');
      img.src = skin.spritePath;
      img.alt = skin.label;
      img.className = 'pixel-sprite';
      spriteFrame.appendChild(img);

      const col = document.createElement('div');
      col.className = 'skin-text-col';

      const title = document.createElement('span');
      title.className = 'skin-chip-name';
      title.textContent = skin.label;

      const sub = document.createElement('span');
      sub.className = isTakenByOther
        ? 'skin-chip-owner'
        : isMine
          ? 'skin-tagline skin-mine-tag'
          : 'skin-tagline';
      sub.textContent = isTakenByOther
        ? `Занят: ${owner?.nickname ?? ''}`
        : isMine
          ? '✓ Твой скин'
          : skin.tagline;

      col.append(title, sub);
      btn.append(spriteFrame, col);

      btn.addEventListener('click', () => {
        if (!isMine && !isTakenByOther) {
          this.handlers.onSelectSkin(skin.id);
        }
      });

      this.lobbySkinGrid.appendChild(btn);
    }
  }
}
