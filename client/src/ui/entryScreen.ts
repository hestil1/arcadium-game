import {
  isMarmokNickname,
  PUBLIC_ARKAVRIK_SKINS,
  SKIN_BY_ID,
} from '../../../shared/constants';
import type { ArkavrikSkinId } from '../../../shared/types';
import { AudioManager } from '../audio';
import { byId, setInlineError } from './dom';

const NICKNAME_STORAGE_KEY = 'arcadium_nickname';
const SKIN_STORAGE_KEY = 'arcadium_skin';

export interface EntryScreenHandlers {
  onCreateRoom: () => void;
  onJoinRoom: () => void;
}

export class EntryScreen {
  private readonly audio: AudioManager;
  private readonly handlers: EntryScreenHandlers;

  private readonly entryQuickGuide = byId<HTMLElement>('entry-quick-guide');
  private readonly entryMascotPreview = byId<HTMLImageElement>('entry-mascot-preview');
  private readonly entryMascotStage = document.getElementById('entry-mascot-stage');
  private readonly entryMascotTag = document.getElementById('entry-mascot-tag');
  private readonly inputNickname = byId<HTMLInputElement>('input-nickname');
  private readonly entrySkinGrid = byId<HTMLElement>('entry-skin-grid');
  private readonly entryError = byId<HTMLElement>('entry-error');
  private readonly btnCreateRoom = byId<HTMLButtonElement>('btn-create-room');
  private readonly inputRoomCode = byId<HTMLInputElement>('input-room-code');
  private readonly btnJoinRoom = byId<HTMLButtonElement>('btn-join-room');
  private readonly inviteDetectedHint = byId<HTMLElement>('invite-detected-hint');

  private regularSkin: ArkavrikSkinId = 'base';
  private selectedSkin: ArkavrikSkinId = 'base';
  private isMarmokUnlocked = false;

  constructor(audio: AudioManager, handlers: EntryScreenHandlers) {
    this.audio = audio;
    this.handlers = handlers;

    this.restorePreferences();
    this.renderSkins();
    this.bindEvents();
    this.applyInviteFromUrl();
  }

  public getSelectedSkin(): ArkavrikSkinId {
    return this.selectedSkin;
  }

  public setSelectedSkin(skin: ArkavrikSkinId): void {
    const meta = SKIN_BY_ID[skin];
    if (!meta) return;

    if (meta.secret) {
      if (!isMarmokNickname(this.inputNickname.value)) {
        return;
      }
      this.isMarmokUnlocked = true;
      this.selectedSkin = skin;
    } else {
      this.regularSkin = skin;
      this.selectedSkin = skin;
      sessionStorage.setItem(SKIN_STORAGE_KEY, skin);
    }

    this.syncMascotPreview(true);
    this.renderSkins();
  }

  public getSanitizedNickname(): string {
    const val = this.inputNickname.value.trim();
    if (val) return val;
    const fallback = 'Аркаврик';
    this.inputNickname.value = fallback;
    return fallback;
  }

  public getRoomCodeInput(): string {
    return this.inputRoomCode.value.trim().toUpperCase();
  }

  public focusRoomCode(): void {
    this.inputRoomCode.focus();
  }

  public setError(message: string | null): void {
    setInlineError(this.entryError, message);
  }

  public setCreateDisabled(disabled: boolean): void {
    this.btnCreateRoom.disabled = disabled;
  }

  public setJoinDisabled(disabled: boolean): void {
    this.btnJoinRoom.disabled = disabled;
  }

  public clearInviteHint(): void {
    this.inviteDetectedHint.classList.add('hidden');
    this.btnJoinRoom.closest('.action-panel')?.classList.remove('highlighted');
  }

  public applyTouchHints(enabled: boolean): void {
    if (enabled) {
      this.entryQuickGuide.innerHTML =
        '<span class="guide-badge">2 КЛИКА</span>' +
        '<span class="guide-step"><b>1.</b> Комната или ссылка друга</span>' +
        '<span class="guide-sep">&rarr;</span>' +
        '<span class="guide-step"><b>2.</b> Выбери Аркаврика</span>' +
        '<span class="guide-sep">&rarr;</span>' +
        '<span class="guide-step"><b>3.</b> <strong>Джойстик</strong> слева &bull; кнопка действия справа!</span>';
    } else {
      this.entryQuickGuide.innerHTML =
        '<span class="guide-badge">2 КЛИКА</span>' +
        '<span class="guide-step"><b>1.</b> Комната или ссылка друга</span>' +
        '<span class="guide-sep">&rarr;</span>' +
        '<span class="guide-step"><b>2.</b> Выбери Аркаврика</span>' +
        '<span class="guide-sep">&rarr;</span>' +
        '<span class="guide-step"><b>3.</b> <kbd>WASD</kbd> бег &bull; <kbd>Space</kbd> толчок/огонь &bull; <kbd>E</kbd> стоп/стул &bull; <kbd>ЛКМ</kbd> выстрел</span>';
    }
  }

  private restorePreferences(): void {
    const savedName = sessionStorage.getItem(NICKNAME_STORAGE_KEY);
    if (savedName) {
      this.inputNickname.value = savedName;
    } else {
      const randomNum = Math.floor(10 + Math.random() * 89);
      this.inputNickname.value = `Аркаврик${randomNum}`;
    }

    const savedSkin = sessionStorage.getItem(SKIN_STORAGE_KEY) as ArkavrikSkinId | null;
    if (savedSkin && SKIN_BY_ID[savedSkin] && !SKIN_BY_ID[savedSkin].secret) {
      this.regularSkin = savedSkin;
    } else {
      this.regularSkin = 'base';
    }

    this.isMarmokUnlocked = isMarmokNickname(this.inputNickname.value);
    this.selectedSkin = this.isMarmokUnlocked ? 'marmok' : this.regularSkin;
    this.syncMascotPreview(false);
  }

  private applyInviteFromUrl(): void {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (!roomParam) {
      return;
    }
    const cleanCode = roomParam.trim().toUpperCase().slice(0, 6);
    if (!cleanCode) {
      return;
    }

    this.inputRoomCode.value = cleanCode;
    this.inviteDetectedHint.classList.remove('hidden');
    this.btnJoinRoom.closest('.action-panel')?.classList.add('highlighted');

    window.requestAnimationFrame(() => {
      this.btnJoinRoom.focus();
    });
  }

  private bindEvents(): void {
    this.inputNickname.addEventListener('input', () => {
      sessionStorage.setItem(NICKNAME_STORAGE_KEY, this.inputNickname.value.trim());
      this.syncNicknameUnlock();
    });

    this.inputRoomCode.addEventListener('input', () => {
      this.inputRoomCode.value = this.inputRoomCode.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    });

    this.inputRoomCode.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        this.handlers.onJoinRoom();
      }
    });

    this.btnCreateRoom.addEventListener('click', () => {
      this.handlers.onCreateRoom();
    });

    this.btnJoinRoom.addEventListener('click', () => {
      this.handlers.onJoinRoom();
    });
  }

  private syncNicknameUnlock(): void {
    const unlockedNow = isMarmokNickname(this.inputNickname.value);
    if (unlockedNow === this.isMarmokUnlocked) {
      return;
    }

    this.isMarmokUnlocked = unlockedNow;
    if (unlockedNow) {
      this.selectedSkin = 'marmok';
    } else if (this.selectedSkin === 'marmok') {
      this.selectedSkin = this.regularSkin;
    }

    this.syncMascotPreview(true);
    this.renderSkins();
  }

  private syncMascotPreview(animatePop: boolean): void {
    const meta = SKIN_BY_ID[this.selectedSkin];
    this.entryMascotPreview.src = meta.spritePath;
    this.entryMascotPreview.alt = meta.label;
    this.entryMascotPreview.classList.toggle('secret-preview', Boolean(meta.secret));

    if (this.entryMascotStage) {
      this.entryMascotStage.style.setProperty('--mascot-aura', meta.auraColor);
      this.entryMascotStage.classList.toggle('secret-stage', Boolean(meta.secret));
      if (animatePop) {
        this.entryMascotStage.classList.remove('stage-pop');
        void this.entryMascotStage.offsetWidth;
        this.entryMascotStage.classList.add('stage-pop');
      }
    }

    if (this.entryMascotTag) {
      this.entryMascotTag.textContent = meta.label.toUpperCase();
    }
  }

  private renderSkins(): void {
    this.entrySkinGrid.innerHTML = '';
    const skins = this.isMarmokUnlocked
      ? [...PUBLIC_ARKAVRIK_SKINS, SKIN_BY_ID.marmok]
      : PUBLIC_ARKAVRIK_SKINS;

    for (const skin of skins) {
      const isSelected = skin.id === this.selectedSkin;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'skin-chip';
      if (skin.secret) {
        btn.classList.add('secret-skin');
      }
      btn.style.setProperty('--skin-color', skin.auraColor);
      if (isSelected) {
        btn.classList.add('selected');
      }

      const spriteFrame = document.createElement('span');
      spriteFrame.className = 'skin-sprite-frame';

      const img = document.createElement('img');
      img.src = skin.spritePath;
      img.alt = skin.label;
      img.className = 'pixel-sprite';
      spriteFrame.appendChild(img);

      if (skin.secret) {
        const textCol = document.createElement('div');
        textCol.className = 'skin-text-col';

        const name = document.createElement('span');
        name.className = 'skin-chip-name';
        name.textContent = skin.label;

        const tagline = document.createElement('span');
        tagline.className = 'skin-tagline secret-tagline';
        tagline.textContent = skin.tagline;

        textCol.append(name, tagline);
        btn.append(spriteFrame, textCol);
      } else {
        const name = document.createElement('span');
        name.className = 'skin-chip-name';
        name.textContent = skin.label;

        btn.append(spriteFrame, name);
      }

      btn.addEventListener('click', () => {
        this.audio.playClick();
        this.setSelectedSkin(skin.id);
      });
      this.entrySkinGrid.appendChild(btn);
    }
  }
}
