import { MINIGAME_META, SKIN_BY_ID } from '../../../shared/constants';
import type { CraftPartType, MatchState } from '../../../shared/types';
import { byId } from './dom';

export class HudOverlay {
  private readonly hudRoundBadge = byId<HTMLElement>('hud-round-badge');
  private readonly hudScoreboard = byId<HTMLElement>('hud-scoreboard');
  private readonly hudTimerCard = byId<HTMLElement>('hud-timer-card');
  private readonly hudTimerValue = byId<HTMLElement>('hud-timer-value');
  private readonly hudSpectatorBanner = byId<HTMLElement>('hud-spectator-banner');
  private readonly hudControlsText = byId<HTMLElement>('hud-controls-text');
  private readonly hudDashStatus = byId<HTMLElement>('hud-dash-status');
  private readonly hudDashFill = byId<HTMLElement>('hud-dash-fill');
  private readonly hudDashLabel = byId<HTMLElement>('hud-dash-label');
  private readonly hudContextStatus = byId<HTMLElement>('hud-context-status');
  private readonly hudTripleStatus = byId<HTMLElement>('hud-triple-status');

  private readonly prevScores = new Map<string, number>();
  private lastUrgentSecond = -1;
  private lastContextText: string | null = null;

  public resetScores(): void {
    this.prevScores.clear();
    this.lastUrgentSecond = -1;
    this.lastContextText = null;
  }

  public render(match: MatchState, myId: string | undefined): void {
    const isTournament = match.mode === 'tournament';
    const meta = MINIGAME_META[match.minigameId];
    this.hudRoundBadge.style.setProperty('--hud-accent', meta.accentColor);
    this.hudRoundBadge.textContent = isTournament
      ? `РАУНД ${match.roundIndex + 1}/${match.roundsTotal} • ${match.minigameTitle}`
      : `${meta.badgeText} • ${match.minigameTitle}`;

    const isAlarmHidden = Boolean(
      match.minigameId === 'alarm' &&
        match.roundPhase === 'PLAYING' &&
        match.alarmState?.subPhase === 'COUNTING' &&
        match.alarmState.isHidden
    );

    const displayMs =
      match.roundPhase === 'PLAYING' ? match.timeLeftMs : match.roundPhaseTimeLeftMs;
    const secondsLeft = Math.max(0, displayMs / 1000);
    const isUrgent = !isAlarmHidden && match.roundPhase === 'PLAYING' && secondsLeft <= 5;

    this.hudTimerValue.textContent = isAlarmHidden ? '??.?' : secondsLeft.toFixed(1);
    this.hudTimerCard.classList.toggle('urgent', isUrgent);
    this.hudTimerCard.classList.toggle('glitching', isAlarmHidden);

    if (isUrgent) {
      const wholeSec = Math.ceil(secondsLeft);
      if (wholeSec !== this.lastUrgentSecond && wholeSec > 0) {
        this.lastUrgentSecond = wholeSec;
        this.hudTimerValue.classList.remove('tick-pop');
        void this.hudTimerValue.offsetWidth;
        this.hudTimerValue.classList.add('tick-pop');
      }
    } else {
      this.lastUrgentSecond = -1;
    }

    const sortedPlayers = [...match.players].sort((a, b) => {
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      return b.tournamentScore - a.tournamentScore;
    });

    this.hudScoreboard.innerHTML = '';
    for (const player of sortedPlayers) {
      const isMe = player.id === myId;
      const pill = document.createElement('div');
      pill.className = 'hud-player-pill';
      if (isMe) {
        pill.classList.add('is-me');
      }
      if (!player.alive) {
        pill.classList.add('eliminated');
      }
      pill.style.setProperty('--player-color', player.auraColor);

      const avatarWrap = document.createElement('span');
      avatarWrap.className = 'hud-avatar-wrap';
      const img = document.createElement('img');
      img.src = SKIN_BY_ID[player.skin].spritePath;
      img.alt = player.nickname;
      img.className = 'pixel-sprite';
      avatarWrap.appendChild(img);

      const infoWrap = document.createElement('div');
      infoWrap.className = 'hud-player-info';

      const nameRow = document.createElement('div');
      nameRow.className = 'hud-name-row';

      const name = document.createElement('span');
      name.className = 'hud-player-name';
      name.textContent = player.nickname;
      nameRow.appendChild(name);

      if (isMe) {
        const youMini = document.createElement('span');
        youMini.className = 'hud-you-tag';
        youMini.textContent = 'ТЫ';
        nameRow.appendChild(youMini);
      }

      infoWrap.appendChild(nameRow);

      if (!player.alive) {
        const outTag = document.createElement('span');
        outTag.className = 'hud-out-badge';
        outTag.textContent = 'ВЫБЫЛ';
        infoWrap.appendChild(outTag);
      } else {
        if (player.maxHp > 1) {
          const hpRow = document.createElement('span');
          hpRow.className = 'hud-hp-pips';
          hpRow.textContent =
            '♥'.repeat(player.hp) + '♡'.repeat(Math.max(0, player.maxHp - player.hp));
          infoWrap.appendChild(hpRow);
        }
        if (match.minigameId === 'craftgun') {
          const craftSub = document.createElement('span');
          craftSub.className = 'hud-meta-sub';
          if (player.hasGun) {
            craftSub.classList.add('armed');
            craftSub.textContent = '★ САМОСТРЕЛ';
          } else {
            craftSub.textContent = `ДЕТАЛИ: ${player.craftedCount}/3`;
          }
          infoWrap.appendChild(craftSub);
        } else if (match.chairsState?.bestOfTwoMode || match.alarmState?.bestOfTwoMode) {
          const targetWins =
            match.chairsState?.targetWins ?? match.alarmState?.targetWins ?? 2;
          const winsSub = document.createElement('span');
          winsSub.className = 'hud-meta-sub';
          winsSub.textContent = `ПОБЕДЫ: ${player.roundSubWins}/${targetWins}`;
          infoWrap.appendChild(winsSub);
        }
      }

      const score = document.createElement('span');
      score.className = 'hud-player-score';
      score.textContent = String(player.tournamentScore);

      const prev = this.prevScores.get(player.id);
      if (prev !== undefined && player.tournamentScore > prev) {
        score.classList.add('bump');
        window.setTimeout(() => score.classList.remove('bump'), 280);
      }
      this.prevScores.set(player.id, player.tournamentScore);

      pill.append(avatarWrap, infoWrap, score);
      this.hudScoreboard.appendChild(pill);
    }

    const me = match.players.find((p) => p.id === myId);
    const isSpectating = Boolean(me && !me.alive && match.roundPhase === 'PLAYING');
    this.hudSpectatorBanner.classList.toggle('hidden', !isSpectating);

    this.hudControlsText.textContent = match.controlsHint;

    if (me && me.alive && match.roundPhase === 'PLAYING') {
      this.hudDashStatus.classList.remove('hidden');
      const totalDash = Math.max(1, me.dashCooldownTotalMs);
      const leftDash = Math.max(0, me.dashCooldownLeftMs);
      const readyPct = leftDash <= 0 ? 100 : Math.round((1 - leftDash / totalDash) * 100);
      this.hudDashFill.style.width = `${readyPct}%`;

      if (leftDash <= 0) {
        this.hudDashLabel.textContent = '⚡ ТОЛЧОК ГОТОВ';
        this.hudDashStatus.classList.add('ready');
      } else {
        this.hudDashLabel.textContent = `⚡ ${(leftDash / 1000).toFixed(1)}с`;
        this.hudDashStatus.classList.remove('ready');
      }

      if (me.tripleShotLeftMs > 0) {
        this.hudTripleStatus.classList.remove('hidden');
        this.hudTripleStatus.textContent = `3X ОГОНЬ ${(me.tripleShotLeftMs / 1000).toFixed(1)}с`;
      } else {
        this.hudTripleStatus.classList.add('hidden');
      }

      const contextText = this.getContextText(match, me);
      if (contextText) {
        this.hudContextStatus.classList.remove('hidden');
        this.hudContextStatus.textContent = contextText;
        if (contextText !== this.lastContextText) {
          this.lastContextText = contextText;
          this.hudContextStatus.classList.remove('pill-pop');
          void this.hudContextStatus.offsetWidth;
          this.hudContextStatus.classList.add('pill-pop');
        }
      } else {
        this.lastContextText = null;
        this.hudContextStatus.classList.add('hidden');
      }
    } else {
      this.lastContextText = null;
      this.hudDashStatus.classList.add('hidden');
      this.hudContextStatus.classList.add('hidden');
      this.hudTripleStatus.classList.add('hidden');
    }
  }

  private getContextText(
    match: MatchState,
    me: MatchState['players'][number]
  ): string | null {
    if (match.minigameId === 'craftgun') {
      if (me.hasGun) return '★ САМОСТРЕЛ ГОТОВ';
      if (me.carryingPart) {
        const names: Record<CraftPartType, string> = {
          spring: 'ПРУЖИНА',
          screwdriver: 'ОТВЁРТКА',
          tape: 'СКОТЧ',
        };
        return `НЕСЁШЬ: ${names[me.carryingPart]}`;
      }
      return `СОБРАНО: ${me.craftedCount}/3`;
    }

    if (match.chairsState) {
      if (match.chairsState.subPhase === 'MUSIC') {
        return `КРУГ ${match.chairsState.circleNumber} • КРУЖИ!`;
      }
      if (match.chairsState.subPhase === 'SIT') {
        return me.seatedChairId ? '✓ ТЫ НА СТУЛЕ (ЩИТ)' : '⚡ САДИСЬ НА СТУЛ!';
      }
      return 'ИТОГ КРУГА';
    }

    if (match.alarmState) {
      if (match.alarmState.subPhase === 'COUNTING') {
        return me.alarmLocked
          ? '✓ ВРЕМЯ ЗАФИКСИРОВАНО!'
          : `ПОДХОД #${match.alarmState.attemptNumber} • ЖМИ STOP`;
      }
      return '🔔 ЗВОНОК БУДИЛЬНИКА!';
    }

    return null;
  }
}
