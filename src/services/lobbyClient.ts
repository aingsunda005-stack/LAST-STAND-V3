import {
  AccountSettingsData,
  GameModeId,
  LobbyMapId,
  LuckRoyalePoolId,
  LuckRoyaleReward,
  MatchmakingState,
  MatchQueueType,
  PartyChatMessage,
  PartyRoomState,
  PlayerAccountState,
  PlayerLoadout,
  TeamSizeId,
} from '../shared/lobbyTypes';

const ACCOUNT_ID_KEY = 'laststand_account_id_v1';
const SETTINGS_CACHE_KEY = 'laststand_settings_cache_v1';

export interface LobbyWsHandlers {
  onPartySync: (party: PartyRoomState) => void;
  onChatMessage: (msg: PartyChatMessage) => void;
  onMatchmakingStatus: (status: MatchmakingState) => void;
  onPartyInvite?: (invite: { partyCode: string; fromNickname: string; mode: GameModeId }) => void;
  onKicked?: (party: PartyRoomState) => void;
  onVoiceSignal?: (fromPlayerId: string, signal: unknown) => void;
}

class LobbyApiClient {
  private bearerToken = '';
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private handlers: LobbyWsHandlers | null = null;
  private disposed = false;

  public getCachedSettings(): Partial<AccountSettingsData> | null {
    try {
      const raw = localStorage.getItem(SETTINGS_CACHE_KEY);
      return raw ? (JSON.parse(raw) as Partial<AccountSettingsData>) : null;
    } catch {
      return null;
    }
  }

  public cacheSettings(settings: AccountSettingsData): void {
    try {
      localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }

  private async request<T>(path: string, body?: unknown): Promise<T> {
    const res = await fetch(path, {
      method: body !== undefined ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(this.bearerToken ? { Authorization: `Bearer ${this.bearerToken}` } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
    }
    return data as T;
  }

  public async bootstrapSession(): Promise<{
    account: PlayerAccountState;
    party: PartyRoomState;
    chatHistory: PartyChatMessage[];
  }> {
    let savedId: string | undefined;
    try {
      savedId = localStorage.getItem(ACCOUNT_ID_KEY) || undefined;
    } catch {
      savedId = undefined;
    }

    const res = await this.request<{
      token: string;
      account: PlayerAccountState;
      party: PartyRoomState;
      chatHistory: PartyChatMessage[];
    }>('/api/account/session', { playerId: savedId });

    this.bearerToken = res.token;
    try {
      localStorage.setItem(ACCOUNT_ID_KEY, res.account.playerId);
    } catch {
      // Ignore storage quota errors
    }
    this.cacheSettings(res.account.settings);
    return { account: res.account, party: res.party, chatHistory: res.chatHistory };
  }

  public connectWebSocket(handlers: LobbyWsHandlers): void {
    this.handlers = handlers;
    this.disposed = false;
    this.openSocket();
  }

  private openSocket(): void {
    if (this.disposed || !this.bearerToken) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws?token=${encodeURIComponent(this.bearerToken)}`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as { type: string; payload: unknown };
        if (!this.handlers) return;
        if (msg.type === 'party:sync') this.handlers.onPartySync(msg.payload as PartyRoomState);
        else if (msg.type === 'chat:message') this.handlers.onChatMessage(msg.payload as PartyChatMessage);
        else if (msg.type === 'matchmaking:status') this.handlers.onMatchmakingStatus(msg.payload as MatchmakingState);
        else if (msg.type === 'party:invite') {
          this.handlers.onPartyInvite?.(msg.payload as { partyCode: string; fromNickname: string; mode: GameModeId });
        } else if (msg.type === 'party:kicked') {
          const p = (msg.payload as { party: PartyRoomState }).party;
          this.handlers.onKicked?.(p);
        } else if (msg.type === 'voice:signal') {
          const sig = msg.payload as { fromPlayerId: string; signal: unknown };
          this.handlers.onVoiceSignal?.(sig.fromPlayerId, sig.signal);
        }
      } catch {
        // Ignore malformed payloads
      }
    };

    ws.onclose = () => {
      if (this.disposed) return;
      if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = window.setTimeout(() => {
        this.openSocket();
      }, 1500);
    };
  }

  public disconnectWebSocket(): void {
    this.disposed = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
  }

  public async pingServer(): Promise<number> {
    const start = performance.now();
    await this.request<{ ok: boolean; serverTime: number }>('/api/health');
    return Math.max(4, Math.round(performance.now() - start));
  }

  public sendChat(
    channel: 'party' | 'world' | 'guild' | 'private',
    text: string,
    recipientId?: string,
    recipientName?: string,
  ): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'chat:send',
          payload: { channel, text, recipientId, recipientName },
        }),
      );
    }
  }

  public sendVoiceSpeaking(speaking: boolean): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'voice:speaking', payload: { speaking } }));
    }
  }

  public updateProfile(nickname: string, avatarId: string) {
    return this.request<{ account: PlayerAccountState; party: PartyRoomState }>('/api/account/profile', {
      nickname,
      avatarId,
    });
  }

  public equipLoadout(loadout: Partial<PlayerLoadout>) {
    return this.request<{ account: PlayerAccountState; party: PartyRoomState }>('/api/account/loadout', {
      loadout,
    });
  }

  public saveSettings(settings: Partial<AccountSettingsData>) {
    return this.request<{ account: PlayerAccountState }>('/api/account/settings', { settings }).then((r) => {
      this.cacheSettings(r.account.settings);
      return r;
    });
  }

  public purchaseItem(itemId: string, autoEquip = true) {
    return this.request<{ account: PlayerAccountState; party: PartyRoomState }>('/api/shop/purchase', {
      itemId,
      autoEquip,
    });
  }

  public spinLuckRoyale(poolId: LuckRoyalePoolId, count: 1 | 5) {
    return this.request<{ account: PlayerAccountState; rewards: LuckRoyaleReward[] }>('/api/luck-royale/spin', {
      poolId,
      count,
    });
  }

  public topUpCurrency(packId: string) {
    return this.request<{ account: PlayerAccountState }>('/api/account/topup', { packId });
  }

  public claimEvent(kind: 'daily_login' | 'mission' | 'battle_pass' | 'inbox', id?: string) {
    return this.request<{ account: PlayerAccountState }>('/api/events/claim', { kind, id });
  }

  public addFriend(nickname: string) {
    return this.request<{ account: PlayerAccountState }>('/api/friends/add', { nickname });
  }

  public acceptFriendRequest(requestId: string) {
    return this.request<{ account: PlayerAccountState }>('/api/friends/accept', { requestId });
  }

  public inviteFriendToParty(friendId: string) {
    return this.request<{ party: PartyRoomState; invitedLive: boolean }>('/api/friends/invite', { friendId });
  }

  public joinParty(partyCode: string) {
    return this.request<{ party: PartyRoomState }>('/api/party/join', { partyCode });
  }

  public leaveParty() {
    return this.request<{ party: PartyRoomState }>('/api/party/leave', {});
  }

  public kickPartyMember(targetPlayerId: string) {
    return this.request<{ party: PartyRoomState }>('/api/party/kick', { targetPlayerId });
  }

  public toggleReady(isReady: boolean) {
    return this.request<{ party: PartyRoomState }>('/api/party/ready', { isReady });
  }

  public updatePartyMode(patch: {
    mode?: GameModeId;
    teamSize?: TeamSizeId;
    queueType?: MatchQueueType;
    mapId?: LobbyMapId;
  }) {
    return this.request<{ party: PartyRoomState }>('/api/party/mode', patch);
  }

  public startMatchmaking(simulateFailure = false) {
    return this.request<{ ok: boolean; partyCode: string; playersRequired: number }>('/api/matchmaking/start', {
      simulateFailure,
    });
  }

  public cancelMatchmaking() {
    return this.request<{ ok: boolean }>('/api/matchmaking/cancel', {});
  }

  public recordMatchComplete(placement: number, kills: number, won: boolean) {
    return this.request<{ account: PlayerAccountState; rewardGold: number; rewardExp: number; rankDelta: number }>(
      '/api/match/complete',
      { placement, kills, won },
    );
  }
}

export const lobbyClient = new LobbyApiClient();
