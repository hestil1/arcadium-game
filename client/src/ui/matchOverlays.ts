import {
  LOBBY_MODE_OPTIONS,
  MINIGAME_META,
  SKIN_BY_ID,
} from '../../../shared/constants';
import type { MatchState, RoomSnapshot } from '../../../shared/types';
import { byId, createResultsPlayerCell } from './dom';

export class MatchOverlays {
  private readonly countdownCaption = byId<HTMLElement>('countdown-caption');
  private readonly countdownNumber = byId<HTMLElement>('countdown-number');
  private readonly countdownSub = byId<HTMLElement>('countdown-sub');

  private readonly roundIntroCard = document.getElementById('round-intro-card');
  private readonly introRoundBadge = byId<HTMLElement>('intro-round-badge');
  private readonly introGenreBadge = document.getElementById('intro-genre-badge');
  private readonly introGameTitle = byId<HTMLElement>('intro-game-title');
  private readonly introGameRule = byId<HTMLElement>('intro-game-rule');
  private readonly introControlsHint = byId<HTMLElement>('intro-controls-hint');
  private readonly introProgressFill = byId<HTMLElement>('intro-progress-fill');
  private readonly introSecondsText = byId<HTMLElement>('intro-seconds-text');

  private readonly roundResultsBadge = byId<HTMLElement>('round-results-badge');
  private readonly roundResultsTitle = byId<HTMLElement>('round-results-title');
  private readonly roundResultsWinner = byId<HTMLElement>('round-results-winner');
  private readonly roundResultsTbody = byId<HTMLElement>('round-results-tbody');
  private readonly roundResultsNext = byId<HTMLElement>('round-results-next');

  public renderCountdown(room: RoomSnapshot): void {
    const modeOption = LOBBY_MODE_OPTIONS.find((m) => m.id === room.selectedMode);
    this.countdownCaption.textContent = modeOption
      ? modeOption.title
      : 'ПРИГОТОВЬСЯ К АРЕНЕ';
    const firstGame = room.match ? MINIGAME_META[room.match.minigameId].title : '';
    this.countdownSub.textContent = firstGame
      ? `Первая арена: ${firstGame}`
      : 'Приготовься!';

    this.countdownNumber.textContent = String(Math.max(1, room.countdownSeconds));
    this.countdownNumber.style.animation = 'none';
    void this.countdownNumber.offsetWidth;
    this.countdownNumber.style.animation = '';
  }

  public renderRoundIntro(match: MatchState, touchEnabled: boolean): void {
    const isTournament = match.mode === 'tournament';
    const meta = MINIGAME_META[match.minigameId];

    if (this.roundIntroCard) {
      this.roundIntroCard.style.setProperty('--intro-accent', meta.accentColor);
    }
    if (this.introGenreBadge) {
      this.introGenreBadge.textContent = meta.badgeText;
    }

    this.introRoundBadge.textContent = isTournament
      ? `РАУНД ${match.roundIndex + 1} ИЗ ${match.roundsTotal}`
      : 'БЫСТРАЯ ИГРА';
    this.introGameTitle.textContent = match.minigameTitle;
    this.introGameRule.textContent = match.minigameRule;
    this.introControlsHint.textContent = touchEnabled
      ? 'Джойстик слева — движение • Кнопка справа — действие / автоогонь'
      : match.controlsHint;

    const fraction = Math.max(
      0,
      Math.min(1, match.roundPhaseTimeLeftMs / Math.max(1, match.roundPhaseDurationMs))
    );
    this.introProgressFill.style.width = `${Math.round(fraction * 100)}%`;
    this.introSecondsText.textContent = `${(match.roundPhaseTimeLeftMs / 1000).toFixed(1)}с`;
  }

  public renderRoundResults(
    match: MatchState,
    myId: string | undefined,
    rebuildTable: boolean
  ): void {
    const summary = match.roundSummary;
    if (!summary) return;

    const isTournament = match.mode === 'tournament';
    const hasNextRound = match.roundIndex + 1 < match.roundsTotal;
    const secLeft = Math.max(0, match.roundPhaseTimeLeftMs / 1000).toFixed(1);

    this.roundResultsNext.textContent = hasNextRound
      ? `Следующая арена через ${secLeft}с...`
      : `Финальный пьедестал через ${secLeft}с...`;

    if (!rebuildTable && this.roundResultsTbody.children.length > 0) {
      return;
    }

    this.roundResultsBadge.textContent = isTournament
      ? `ИТОГИ РАУНДА ${summary.roundIndex + 1}/${summary.roundsTotal} • ${summary.minigameTitle}`
      : `ИТОГИ • ${summary.minigameTitle}`;

    const winners = summary.entries.filter((e) => summary.winnerIds.includes(e.id));
    if (winners.length === 1) {
      this.roundResultsTitle.textContent =
        winners[0].id === myId
          ? 'ТЫ ВЫИГРАЛ РАУНД!'
          : `РАУНД ЗА ${winners[0].nickname.toUpperCase()}!`;
    } else if (winners.length > 1) {
      this.roundResultsTitle.textContent = 'НИЧЬЯ В РАУНДЕ!';
    } else {
      this.roundResultsTitle.textContent = 'РАУНД ЗАВЕРШЁН';
    }

    this.roundResultsWinner.innerHTML = '';
    if (winners.length > 0) {
      const top = winners[0];
      this.roundResultsWinner.style.setProperty('--spotlight-aura', top.auraColor);

      const avatarStage = document.createElement('div');
      avatarStage.className = 'spotlight-avatar-stage';

      const img = document.createElement('img');
      img.src = SKIN_BY_ID[top.skin].spritePath;
      img.alt = top.nickname;
      img.className = 'pixel-sprite';
      avatarStage.appendChild(img);

      const textWrap = document.createElement('div');
      textWrap.className = 'winner-spotlight-text';

      const nameEl = document.createElement('div');
      nameEl.className = 'winner-spotlight-name';
      nameEl.textContent =
        winners.length > 1
          ? `Победители: ${winners.map((w) => w.nickname).join(', ')}`
          : `${top.nickname} (+${top.roundPoints} очк.)`;

      const subEl = document.createElement('div');
      subEl.className = 'winner-spotlight-sub';
      subEl.textContent = top.statLabel;

      textWrap.append(nameEl, subEl);
      this.roundResultsWinner.append(avatarStage, textWrap);
      this.roundResultsWinner.classList.remove('hidden');
    } else {
      this.roundResultsWinner.classList.add('hidden');
    }

    this.roundResultsTbody.innerHTML = '';
    for (const entry of summary.entries) {
      const tr = document.createElement('tr');
      tr.className = `results-row rank-row-${Math.min(entry.rank, 4)}`;
      if (entry.rank === 1) {
        tr.classList.add('winner');
      }

      const rankTd = document.createElement('td');
      const rankPill = document.createElement('span');
      rankPill.className = `rank-pill rank-${Math.min(entry.rank, 4)}`;
      rankPill.textContent = `#${entry.rank}`;
      rankTd.appendChild(rankPill);

      const playerTd = document.createElement('td');
      const label = entry.id === myId ? `${entry.nickname} (ТЫ)` : entry.nickname;
      playerTd.appendChild(
        createResultsPlayerCell(entry.skin, entry.nickname, label, {
          auraColor: entry.auraColor,
          isMe: entry.id === myId,
        })
      );

      const statTd = document.createElement('td');
      statTd.className = 'results-stat-cell';
      statTd.textContent = entry.statLabel;

      const deltaTd = document.createElement('td');
      deltaTd.className = `round-delta-cell ${entry.roundPoints > 0 ? 'positive' : 'zero'}`;
      deltaTd.textContent = entry.roundPoints > 0 ? `+${entry.roundPoints}` : '0';

      const totalTd = document.createElement('td');
      totalTd.className = 'results-score-cell';
      totalTd.textContent = String(entry.totalTournamentPoints);

      tr.append(rankTd, playerTd, statTd, deltaTd, totalTd);
      this.roundResultsTbody.appendChild(tr);
    }
  }
}
