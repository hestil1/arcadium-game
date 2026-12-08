import { SKIN_BY_ID } from '../../../shared/constants';
import type { MatchResultEntry, RoomSnapshot } from '../../../shared/types';
import { byId, createResultsPlayerCell, setInlineError } from './dom';

export interface ResultsScreenHandlers {
  onRematch: () => void;
  onReturnToLobby: () => void;
  onLeave: () => void;
}

export class ResultsScreen {
  private readonly handlers: ResultsScreenHandlers;

  private readonly resultsReasonBadge = byId<HTMLElement>('results-reason-badge');
  private readonly resultsTitle = byId<HTMLElement>('results-title');
  private readonly resultsWinnerSpotlight = byId<HTMLElement>('results-winner-spotlight');
  private readonly resultsTbody = byId<HTMLElement>('results-tbody');
  private readonly resultsError = byId<HTMLElement>('results-error');
  private readonly resultsGuestWait = byId<HTMLElement>('results-guest-wait');
  private readonly btnRematch = byId<HTMLButtonElement>('btn-rematch');
  private readonly btnBackToLobby = byId<HTMLButtonElement>('btn-back-to-lobby');
  private readonly btnLeaveResults = byId<HTMLButtonElement>('btn-leave-results');

  constructor(handlers: ResultsScreenHandlers) {
    this.handlers = handlers;

    this.btnRematch.addEventListener('click', () => {
      this.handlers.onRematch();
    });
    this.btnBackToLobby.addEventListener('click', () => {
      this.handlers.onReturnToLobby();
    });
    this.btnLeaveResults.addEventListener('click', () => {
      this.handlers.onLeave();
    });
  }

  public setError(message: string | null): void {
    setInlineError(this.resultsError, message);
  }

  public render(room: RoomSnapshot, myId: string | undefined): void {
    const results = room.results;
    if (!results) return;

    const isHost = room.hostId === myId;
    const winners = results.entries.filter((e) => e.isWinner);
    const isTournament = results.mode === 'tournament';

    this.setError(null);
    this.resultsReasonBadge.textContent =
      results.endReason === 'NOT_ENOUGH_PLAYERS'
        ? 'МАТЧ ЗАВЕРШЁН ДОСРОЧНО (СОПЕРНИК ВЫШЕЛ)'
        : isTournament
          ? 'ФИНАЛ ПАТИ-ТУРНИРА'
          : 'БЫСТРАЯ ИГРА ЗАВЕРШЕНА';

    if (winners.length === 1) {
      this.resultsTitle.textContent =
        winners[0].id === myId
          ? 'ТЫ ЧЕМПИОН!'
          : `ПОБЕДИЛ ${winners[0].nickname.toUpperCase()}!`;
    } else if (winners.length > 1) {
      this.resultsTitle.textContent = 'БОЕВАЯ НИЧЬЯ!';
    } else {
      this.resultsTitle.textContent = 'ИТОГИ МАТЧА';
    }

    this.resultsWinnerSpotlight.innerHTML = '';
    if (results.entries.length >= 1) {
      const top = winners[0] ?? results.entries[0];

      const beamsLayer = document.createElement('div');
      beamsLayer.className = 'podium-beams-layer';
      beamsLayer.setAttribute('aria-hidden', 'true');

      const confettiLayer = document.createElement('div');
      confettiLayer.className = 'podium-confetti-layer';
      confettiLayer.setAttribute('aria-hidden', 'true');
      const confettiColors = [
        '#FFD95A',
        '#00F5D4',
        '#FF00E5',
        '#B8FF00',
        '#FFB38A',
        '#4DB8FF',
      ];
      for (let i = 0; i < 28; i += 1) {
        const bit = document.createElement('span');
        bit.className = i % 3 === 0 ? 'podium-confetti-bit ribbon' : 'podium-confetti-bit';
        bit.style.left = `${2 + ((i * 3.55) % 95)}%`;
        bit.style.backgroundColor = confettiColors[i % confettiColors.length];
        bit.style.setProperty('--fall-dur', `${1.45 + (i % 6) * 0.24}s`);
        bit.style.setProperty('--fall-delay', `${-((i * 0.27) % 2.1).toFixed(2)}s`);
        confettiLayer.appendChild(bit);
      }

      const topThree = results.entries.slice(0, 3);
      const visualOrder: MatchResultEntry[] =
        topThree.length === 3
          ? [topThree[1], topThree[0], topThree[2]]
          : topThree.length === 2
            ? [topThree[0], topThree[1]]
            : [topThree[0]];

      const lineup = document.createElement('div');
      lineup.className = 'podium-lineup';

      for (const entry of visualOrder) {
        const slot = document.createElement('div');
        const placeTier = entry.isWinner ? 1 : Math.min(3, entry.rank);
        slot.className = `podium-slot tier-${placeTier}`;
        slot.style.setProperty('--winner-aura', entry.auraColor);

        if (entry.isWinner) {
          const crown = document.createElement('div');
          crown.className = 'podium-crown';
          crown.textContent = '👑';
          slot.appendChild(crown);
        }

        const img = document.createElement('img');
        img.src = SKIN_BY_ID[entry.skin].spritePath;
        img.alt = entry.nickname;
        img.className = entry.isWinner
          ? 'pixel-sprite podium-winner-sprite'
          : 'pixel-sprite podium-runner-sprite';

        const nickPill = document.createElement('div');
        nickPill.className = 'podium-slot-name';
        nickPill.textContent =
          entry.id === myId ? `${entry.nickname} • ТЫ` : entry.nickname;

        const pedestalBlock = document.createElement('div');
        pedestalBlock.className = `podium-pedestal-block block-tier-${placeTier}`;

        const placeLabel = document.createElement('span');
        placeLabel.className = 'pedestal-place';
        placeLabel.textContent = `#${entry.rank}`;

        const ptsLabel = document.createElement('span');
        ptsLabel.className = 'pedestal-pts';
        ptsLabel.textContent = `${entry.score} ОЧК.`;

        pedestalBlock.append(placeLabel, ptsLabel);
        slot.append(img, nickPill, pedestalBlock);
        lineup.appendChild(slot);
      }

      const textWrap = document.createElement('div');
      textWrap.className = 'podium-winner-meta';

      const nameEl = document.createElement('div');
      nameEl.className = 'winner-spotlight-name';
      nameEl.textContent =
        winners.length > 1
          ? `Чемпионы арены: ${winners.map((w) => w.nickname).join(', ')}`
          : `Чемпион арены — ${top.nickname}`;

      const subEl = document.createElement('div');
      subEl.className = 'winner-spotlight-sub';
      subEl.textContent = `Итоговый счёт: ${top.score} очк. • Побед в раундах: ${top.roundsWon} • Фраги/толчки: ${top.kills}/${top.pushes}`;

      textWrap.append(nameEl, subEl);
      this.resultsWinnerSpotlight.append(beamsLayer, confettiLayer, lineup, textWrap);
      this.resultsWinnerSpotlight.classList.remove('hidden');
    } else {
      this.resultsWinnerSpotlight.classList.add('hidden');
    }

    this.resultsTbody.innerHTML = '';
    for (const entry of results.entries) {
      const tr = document.createElement('tr');
      tr.className = `results-row rank-row-${Math.min(entry.rank, 4)}`;
      if (entry.isWinner) {
        tr.classList.add('winner');
      }

      const rankTd = document.createElement('td');
      const rankPill = document.createElement('span');
      rankPill.className = `rank-pill rank-${Math.min(entry.rank, 4)}`;
      rankPill.textContent = `#${entry.rank}`;
      rankTd.appendChild(rankPill);

      const playerTd = document.createElement('td');
      const tags: string[] = [];
      if (entry.id === myId) tags.push('ТЫ');
      if (!entry.stillConnected) tags.push('вышел');
      const label =
        tags.length > 0 ? `${entry.nickname} (${tags.join(', ')})` : entry.nickname;
      playerTd.appendChild(
        createResultsPlayerCell(entry.skin, entry.nickname, label, {
          auraColor: entry.auraColor,
          isMe: entry.id === myId,
          disconnected: !entry.stillConnected,
        })
      );

      const roundsTd = document.createElement('td');
      roundsTd.textContent = String(entry.roundsWon);

      const actionTd = document.createElement('td');
      actionTd.textContent = `${entry.kills} / ${entry.pushes}`;

      const scoreTd = document.createElement('td');
      scoreTd.className = 'results-score-cell';
      scoreTd.textContent = String(entry.score);

      tr.append(rankTd, playerTd, roundsTd, actionTd, scoreTd);
      this.resultsTbody.appendChild(tr);
    }

    const canRematch = isHost && room.players.length >= room.minPlayers;
    this.btnRematch.classList.toggle('hidden', !isHost);
    this.btnBackToLobby.classList.toggle('hidden', !isHost);
    this.resultsGuestWait.classList.toggle('hidden', isHost);
    this.btnRematch.disabled = !canRematch;
  }
}
