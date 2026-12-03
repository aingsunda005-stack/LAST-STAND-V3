import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import {
  AccountSettingsData,
  computeRankTier,
  FriendEntry,
  GameModeId,
  LUCK_ROYALE_POOLS,
  LuckRoyalePoolId,
  LuckRoyaleReward,
  MatchQueueType,
  PartyChatMessage,
  PartyRoomState,
  PlayerAccountState,
  PlayerLoadout,
  SHOP_CATALOG,
  stripCategoryPrefix,
  TeamSizeId,
  TOPUP_PACKS,
} from './src/shared/lobbyTypes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const DATA_DIR = path.resolve(__dirname, '.data');
const DB_FILE = path.join(DATA_DIR, 'laststand-db.json');
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface DbSchema {
  accounts: Record<string, PlayerAccountState>;
  worldChat: PartyChatMessage[];
}

function createDefaultLoadout(): PlayerLoadout {
  return {
    character: 'ranger',
    outfit: 'tactical_helmet',
    hair: 'buzz_cut',
    shoes: 'combat_boots',
    accessory: 'none',
    weaponSkin: 'std_matte',
    pet: 'mini_drone',
    petSkin: 'pet_default',
    parachute: 'amber_chute',
    equippedEmote: 'salute',
  };
}

function createDefaultSettings(): AccountSettingsData {
  return {
    graphicsQuality: 'High',
    targetFps: 60,
    masterVolume: 0.85,
    musicVolume: 0.55,
    sfxVolume: 0.85,
    cameraSensitivity: 1.0,
    adsSensitivity: 0.7,
    controlLayout: 'standard',
    language: 'en',
    downloadedPacks: ['core_island', 'hd_textures', 'audio_hq'],
    lodBias: 1.0,
    dynamicResolution: true,
    shadowsEnabled: true,
    occlusionCulling: true,
    textureCompression: true,
  };
}

function createStarterFriends(): FriendEntry[] {
  return [
    {
      playerId: 'UNIT-KAEL',
      nickname: 'KAEL-07',
      avatarId: 'ghost',
      level: 18,
      rankTier: 'Diamond',
      status: 'online',
      loadout: {
        ...createDefaultLoadout(),
        character: 'ghost',
        outfit: 'recon_hood',
        hair: 'tactical_mohawk',
        accessory: 'tactical_shades',
        weaponSkin: 'amber_strike',
        pet: 'cyber_hound',
      },
    },
    {
      playerId: 'UNIT-NOVA',
      nickname: 'NOVA-X',
      avatarId: 'valkyrie',
      level: 24,
      rankTier: 'Heroic',
      status: 'online',
      loadout: {
        ...createDefaultLoadout(),
        character: 'valkyrie',
        outfit: 'cyber_exo',
        hair: 'long_ponytail',
        accessory: 'nvg_goggles',
        weaponSkin: 'cyber_neon',
        pet: 'tactical_falcon',
      },
    },
    {
      playerId: 'UNIT-RAVEN',
      nickname: 'RAVEN-9',
      avatarId: 'harbor',
      level: 14,
      rankTier: 'Platinum',
      status: 'online',
      loadout: {
        ...createDefaultLoadout(),
        character: 'harbor',
        outfit: 'beret_ops',
        hair: 'slick_back',
        accessory: 'radio_headset',
        weaponSkin: 'arctic_frost',
        pet: 'arctic_fox',
      },
    },
  ];
}

function createFreshAccount(playerId: string, nickname?: string): PlayerAccountState {
  const shortCode = playerId.slice(-4).toUpperCase();
  return {
    playerId,
    nickname: nickname || `STRIKER-${shortCode}`,
    avatarId: 'ranger',
    level: 5,
    exp: 320,
    nextLevelExp: 1000,
    rankTier: 'Gold',
    rankPoints: 1320,
    gold: 5200,
    diamond: 420,
    stats: {
      matchesPlayed: 12,
      wins: 3,
      kills: 28,
      deaths: 9,
      top10Count: 8,
      damageDealt: 6420,
    },
    loadout: createDefaultLoadout(),
    ownedIds: [
      'char_ranger',
      'outfit_tactical_helmet',
      'hair_buzz_cut',
      'shoes_combat_boots',
      'acc_none',
      'wskin_std_matte',
      'pet_mini_drone',
      'pskin_pet_default',
      'emote_salute',
      'chute_amber_chute',
    ],
    friends: createStarterFriends(),
    friendRequests: [
      {
        requestId: `REQ-${shortCode}-1`,
        fromPlayerId: 'UNIT-VEX',
        nickname: 'VEX-OPS',
        level: 16,
        rankTier: 'Diamond',
      },
    ],
    guild: {
      name: 'APEX VANGUARD',
      tag: 'APEX',
      level: 7,
      membersOnline: 14,
      motto: 'Drop together. Survive the zone.',
    },
    dailyLoginDay: 1,
    lastDailyClaimDate: '',
    battlePassLevel: 4,
    battlePassExp: 45,
    battlePassPremium: false,
    claimedBattlePassTiers: [1, 2],
    missions: [
      {
        id: 'daily_play_1',
        kind: 'daily',
        title: 'Deploy in 1 Battle Royale match',
        progress: 1,
        target: 1,
        rewardCurrency: 'gold',
        rewardAmount: 600,
        claimed: false,
      },
      {
        id: 'daily_kills_3',
        kind: 'daily',
        title: 'Eliminate 3 opponents in combat',
        progress: 3,
        target: 3,
        rewardCurrency: 'diamond',
        rewardAmount: 45,
        claimed: false,
      },
      {
        id: 'weekly_win_1',
        kind: 'weekly',
        title: 'Reach Top 10 in Ranked Battle Royale',
        progress: 1,
        target: 1,
        rewardCurrency: 'gold',
        rewardAmount: 1500,
        claimed: false,
      },
      {
        id: 'ach_veteran',
        kind: 'achievement',
        title: 'Survivor: 10+ Matches Played',
        progress: 12,
        target: 10,
        rewardCurrency: 'diamond',
        rewardAmount: 80,
        claimed: false,
      },
    ],
    inbox: [
      {
        id: 'msg_welcome',
        title: 'LAST STAND 3D Season Welcome Pack',
        body: 'Welcome to the new 3D Military Base Lobby. Claim your bonus Gold & Diamonds!',
        createdAt: new Date().toISOString(),
        rewardGold: 1000,
        rewardDiamond: 60,
        claimed: false,
      },
    ],
    settings: createDefaultSettings(),
  };
}

function loadDb(): DbSchema {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as DbSchema;
      if (parsed && parsed.accounts) return parsed;
    }
  } catch {
    // Fallback to clean DB if corrupt
  }
  return {
    accounts: {},
    worldChat: [
      {
        id: 'wc_1',
        channel: 'world',
        senderId: 'SYSTEM',
        senderName: 'HQ COMMAND',
        text: 'Welcome to LAST STAND 3D Lobby. Squad up and drop onto the island!',
        timestamp: new Date().toISOString(),
      },
    ],
  };
}

let db: DbSchema = loadDb();

function saveDb(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf-8');
    fs.renameSync(tmp, DB_FILE);
  } catch (err) {
    console.error('Failed to persist DB:', err);
  }
}

function signToken(playerId: string): string {
  const payload = Buffer.from(JSON.stringify({ playerId, iat: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string | undefined): string | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as { playerId?: string };
    return typeof parsed.playerId === 'string' ? parsed.playerId : null;
  } catch {
    return null;
  }
}

// Active Multiplayer Parties & WebSocket Connections
const parties = new Map<string, PartyRoomState>();
const playerPartyMap = new Map<string, string>();
const partyChats = new Map<string, PartyChatMessage[]>();
const wsClients = new Map<string, Set<WebSocket>>();
const matchmakingJobs = new Map<
  string,
  { timer: NodeJS.Timeout; status: 'searching' | 'found' | 'failed'; playersFound: number; playersRequired: number; elapsedSeconds: number }
>();

function createPartyForPlayer(account: PlayerAccountState): PartyRoomState {
  const code = `LS-${Math.floor(1000 + Math.random() * 9000)}`;
  const room: PartyRoomState = {
    partyCode: code,
    leaderId: account.playerId,
    mode: 'battle_royale',
    teamSize: 'squad',
    queueType: 'ranked',
    mapId: 'pulau_nawasena',
    maxMembers: 4,
    members: [
      {
        playerId: account.playerId,
        nickname: account.nickname,
        level: account.level,
        rankTier: account.rankTier,
        isLeader: true,
        isReady: true,
        isSpeaking: false,
        loadout: { ...account.loadout },
      },
    ],
  };
  parties.set(code, room);
  playerPartyMap.set(account.playerId, code);
  partyChats.set(code, []);
  return room;
}

function getOrCreateParty(account: PlayerAccountState): PartyRoomState {
  const existingCode = playerPartyMap.get(account.playerId);
  if (existingCode) {
    const existing = parties.get(existingCode);
    if (existing) {
      const m = existing.members.find((x) => x.playerId === account.playerId);
      if (m) {
        m.nickname = account.nickname;
        m.level = account.level;
        m.rankTier = account.rankTier;
        m.loadout = { ...account.loadout };
      }
      existing.mapId = 'pulau_nawasena';
      return existing;
    }
  }
  return createPartyForPlayer(account);
}

function sendWs(playerId: string, type: string, payload: unknown): void {
  const set = wsClients.get(playerId);
  if (!set) return;
  const msg = JSON.stringify({ type, payload });
  for (const sock of set) {
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(msg);
    }
  }
}

function broadcastParty(party: PartyRoomState, type = 'party:sync', extraPayload?: unknown): void {
  const payload = extraPayload ?? party;
  for (const m of party.members) {
    sendWs(m.playerId, type, payload);
  }
}

function broadcastGlobal(type: string, payload: unknown): void {
  const msg = JSON.stringify({ type, payload });
  for (const set of wsClients.values()) {
    for (const sock of set) {
      if (sock.readyState === WebSocket.OPEN) sock.send(msg);
    }
  }
}

function applyExpAndRank(acc: PlayerAccountState, gainExp: number, rankDelta: number): void {
  acc.exp += Math.max(0, Math.round(gainExp));
  while (acc.exp >= acc.nextLevelExp) {
    acc.exp -= acc.nextLevelExp;
    acc.level += 1;
    acc.nextLevelExp = Math.round(acc.nextLevelExp * 1.15);
    acc.gold += 500;
  }
  acc.rankPoints = Math.max(600, acc.rankPoints + Math.round(rankDelta));
  acc.rankTier = computeRankTier(acc.rankPoints);
}

function getAuthPlayer(req: express.Request): PlayerAccountState | null {
  const auth = req.headers.authorization;
  const token = auth && auth.startsWith('Bearer ') ? auth.slice(7).trim() : undefined;
  const playerId = verifyToken(token);
  if (!playerId) return null;
  return db.accounts[playerId] ?? null;
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  // 0. Server Health & Latency Check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, serverTime: Date.now() });
  });

  // 1. Account Session Bootstrap
  app.post('/api/account/session', (req, res) => {
    const requestedId =
      typeof req.body?.playerId === 'string' && /^[A-Za-z0-9_-]{4,36}$/.test(req.body.playerId)
        ? req.body.playerId
        : null;
    const requestedNick =
      typeof req.body?.nickname === 'string' ? req.body.nickname.trim().slice(0, 20) : undefined;

    let account: PlayerAccountState;
    if (requestedId && db.accounts[requestedId]) {
      account = db.accounts[requestedId];
    } else {
      const id = requestedId || `ACC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      account = createFreshAccount(id, requestedNick);
      db.accounts[id] = account;
      saveDb();
    }

    const token = signToken(account.playerId);
    const party = getOrCreateParty(account);
    const chatHistory = [...db.worldChat.slice(-20), ...(partyChats.get(party.partyCode) ?? []).slice(-30)];
    res.json({ token, account, party, chatHistory });
  });

  // 2. Profile Update
  app.post('/api/account/profile', (req, res) => {
    const acc = getAuthPlayer(req);
    if (!acc) return res.status(401).json({ error: 'Unauthorized session' });

    if (typeof req.body?.nickname === 'string') {
      const clean = req.body.nickname.trim().slice(0, 20);
      if (clean.length < 2) return res.status(400).json({ error: 'Nickname must be at least 2 characters' });
      acc.nickname = clean;
    }
    if (typeof req.body?.avatarId === 'string') {
      acc.avatarId = req.body.avatarId.slice(0, 32);
    }
    saveDb();
    const party = getOrCreateParty(acc);
    broadcastParty(party);
    res.json({ account: acc, party });
  });

  // 3. Equip Owned Loadout Item
  app.post('/api/account/loadout', (req, res) => {
    const acc = getAuthPlayer(req);
    if (!acc) return res.status(401).json({ error: 'Unauthorized session' });

    const patch = req.body?.loadout as Partial<PlayerLoadout> | undefined;
    if (!patch || typeof patch !== 'object') {
      return res.status(400).json({ error: 'Invalid loadout payload' });
    }

    const validateOwned = (prefix: string, val: string | undefined): boolean => {
      if (!val) return false;
      if (val === 'none' && (prefix === 'acc_' || prefix === 'pet_')) return true;
      const fullId = prefix === 'pet_' ? `pet_${val}` : `${prefix}${val}`;
      return acc.ownedIds.includes(fullId);
    };

    if (patch.character && validateOwned('char_', patch.character)) acc.loadout.character = patch.character;
    if (patch.outfit && validateOwned('outfit_', patch.outfit)) acc.loadout.outfit = patch.outfit;
    if (patch.hair && validateOwned('hair_', patch.hair)) acc.loadout.hair = patch.hair;
    if (patch.shoes && validateOwned('shoes_', patch.shoes)) acc.loadout.shoes = patch.shoes;
    if (patch.accessory && validateOwned('acc_', patch.accessory)) acc.loadout.accessory = patch.accessory;
    if (patch.weaponSkin && validateOwned('wskin_', patch.weaponSkin)) acc.loadout.weaponSkin = patch.weaponSkin;
    if (patch.pet && validateOwned('pet_', patch.pet)) acc.loadout.pet = patch.pet;
    if (patch.petSkin && validateOwned('pskin_', patch.petSkin)) acc.loadout.petSkin = patch.petSkin;
    if (patch.parachute && validateOwned('chute_', patch.parachute)) acc.loadout.parachute = patch.parachute;
    if (patch.equippedEmote && validateOwned('emote_', patch.equippedEmote)) acc.loadout.equippedEmote = patch.equippedEmote;

    saveDb();
    const party = getOrCreateParty(acc);
    broadcastParty(party);
    res.json({ account: acc, party });
  });

  // 4. Persist Settings Online
  app.post('/api/account/settings', (req, res) => {
    const acc = getAuthPlayer(req);
    if (!acc) return res.status(401).json({ error: 'Unauthorized session' });
    const next = req.body?.settings as Partial<AccountSettingsData> | undefined;
    if (!next || typeof next !== 'object') return res.status(400).json({ error: 'Invalid settings' });

    acc.settings = { ...acc.settings, ...next };
    saveDb();
    res.json({ account: acc });
  });

  // 5. Server-Side Shop Purchase (Gold / Diamond Transaction)
  app.post('/api/shop/purchase', (req, res) => {
    const acc = getAuthPlayer(req);
    if (!acc) return res.status(401).json({ error: 'Unauthorized session' });

    const itemId = typeof req.body?.itemId === 'string' ? req.body.itemId : '';
    const item = SHOP_CATALOG.find((i) => i.id === itemId);
    if (!item) return res.status(404).json({ error: 'Item not found in catalog' });

    if (item.category !== 'bundle' && acc.ownedIds.includes(item.id)) {
      return res.status(400).json({ error: 'Item already owned' });
    }

    if (item.currency === 'gold') {
      if (acc.gold < item.price) return res.status(400).json({ error: `Insufficient Gold (need ${item.price})` });
      acc.gold -= item.price;
    } else {
      if (acc.diamond < item.price) return res.status(400).json({ error: `Insufficient Diamonds (need ${item.price})` });
      acc.diamond -= item.price;
    }

    const grantedIds = item.category === 'bundle' && item.bundleItems ? [item.id, ...item.bundleItems] : [item.id];
    for (const gid of grantedIds) {
      if (!acc.ownedIds.includes(gid)) acc.ownedIds.push(gid);
    }

    // Auto-equip newly purchased item when requested
    if (req.body?.autoEquip) {
      for (const gid of grantedIds) {
        const stripped = stripCategoryPrefix(gid);
        if (gid.startsWith('char_')) acc.loadout.character = stripped as PlayerLoadout['character'];
        else if (gid.startsWith('outfit_')) acc.loadout.outfit = stripped as PlayerLoadout['outfit'];
        else if (gid.startsWith('hair_')) acc.loadout.hair = stripped as PlayerLoadout['hair'];
        else if (gid.startsWith('shoes_')) acc.loadout.shoes = stripped as PlayerLoadout['shoes'];
        else if (gid.startsWith('acc_')) acc.loadout.accessory = stripped as PlayerLoadout['accessory'];
        else if (gid.startsWith('wskin_')) acc.loadout.weaponSkin = stripped as PlayerLoadout['weaponSkin'];
        else if (gid.startsWith('pet_')) acc.loadout.pet = gid.replace(/^pet_/, '') as PlayerLoadout['pet'];
        else if (gid.startsWith('pskin_')) acc.loadout.petSkin = stripped as PlayerLoadout['petSkin'];
        else if (gid.startsWith('chute_')) acc.loadout.parachute = stripped as PlayerLoadout['parachute'];
        else if (gid.startsWith('emote_')) acc.loadout.equippedEmote = stripped as PlayerLoadout['equippedEmote'];
      }
    }

    acc.inbox.unshift({
      id: `receipt_${Date.now()}`,
      title: `Purchased: ${item.name}`,
      body: `Server transaction verified for ${item.price} ${item.currency.toUpperCase()}. Added to your collection.`,
      createdAt: new Date().toISOString(),
      rewardGold: 0,
      rewardDiamond: 0,
      claimed: true,
    });
    if (acc.inbox.length > 20) acc.inbox.pop();

    saveDb();
    const party = getOrCreateParty(acc);
    broadcastParty(party);
    res.json({ account: acc, party, purchased: item });
  });

  // 5b. Luck Royale Spin (1x / 5x with Gold or Diamond)
  app.post('/api/luck-royale/spin', (req, res) => {
    const acc = getAuthPlayer(req);
    if (!acc) return res.status(401).json({ error: 'Unauthorized session' });

    const poolId = req.body?.poolId as LuckRoyalePoolId;
    const count = req.body?.count === 5 ? 5 : 1;
    const pool = LUCK_ROYALE_POOLS.find((p) => p.id === poolId);
    if (!pool) return res.status(404).json({ error: 'Luck Royale pool not found' });

    const cost = count === 5 ? pool.cost5 : pool.cost1;
    if (pool.currency === 'gold') {
      if (acc.gold < cost) return res.status(400).json({ error: `Insufficient Gold (need ${cost})` });
      acc.gold -= cost;
    } else {
      if (acc.diamond < cost) return res.status(400).json({ error: `Insufficient Diamonds (need ${cost})` });
      acc.diamond -= cost;
    }

    const poolItems = pool.featuredItemIds
      .map((id) => SHOP_CATALOG.find((c) => c.id === id))
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const rewards: LuckRoyaleReward[] = [];
    for (let i = 0; i < count; i++) {
      // Favor unowned items slightly to make spins rewarding
      const unowned = poolItems.filter((it) => !acc.ownedIds.includes(it.id));
      const candidatePool = unowned.length > 0 && Math.random() < 0.72 ? unowned : poolItems;
      const picked = candidatePool[Math.floor(Math.random() * candidatePool.length)];
      const alreadyOwned = acc.ownedIds.includes(picked.id);
      let refundGold = 0;
      if (alreadyOwned) {
        refundGold = picked.rarity === 'Legendary' ? 900 : picked.rarity === 'Epic' ? 500 : 250;
        acc.gold += refundGold;
      } else {
        acc.ownedIds.push(picked.id);
      }
      rewards.push({
        itemId: picked.id,
        name: picked.name,
        rarity: picked.rarity,
        isDuplicate: alreadyOwned,
        refundGold,
        previewColor: picked.previewColor,
      });
    }

    acc.battlePassExp += count === 5 ? 40 : 10;
    while (acc.battlePassExp >= 100) {
      acc.battlePassExp -= 100;
      acc.battlePassLevel += 1;
    }

    saveDb();
    res.json({ account: acc, rewards });
  });

  // 5c. Top-Up Bonus & Diamond-to-Gold Supply Pack
  app.post('/api/account/topup', (req, res) => {
    const acc = getAuthPlayer(req);
    if (!acc) return res.status(401).json({ error: 'Unauthorized session' });

    const packId = typeof req.body?.packId === 'string' ? req.body.packId : '';
    const pack = TOPUP_PACKS.find((p) => p.id === packId);
    if (!pack) return res.status(404).json({ error: 'Top-up pack not found' });

    const claimKey = `topup_${pack.id}`;
    if (pack.id === 'starter_bonus' && acc.ownedIds.includes(claimKey)) {
      return res.status(400).json({ error: 'Starter Top-Up Bonus already claimed' });
    }
    if (pack.id === 'vanguard_diamond_drop') {
      const todayKey = `topup_${pack.id}_${new Date().toISOString().slice(0, 10)}`;
      if (acc.ownedIds.includes(todayKey)) {
        return res.status(400).json({ error: 'Daily Vanguard Diamond Reserve already claimed today' });
      }
      acc.ownedIds.push(todayKey);
    }

    if (pack.costCurrency === 'diamond') {
      if (acc.diamond < pack.costAmount) {
        return res.status(400).json({ error: `Insufficient Diamonds (need ${pack.costAmount})` });
      }
      acc.diamond -= pack.costAmount;
    }

    if (pack.id === 'starter_bonus') acc.ownedIds.push(claimKey);
    acc.gold += pack.goldBonus;
    acc.diamond += pack.diamondGrant;

    acc.inbox.unshift({
      id: `topup_${Date.now()}`,
      title: `Supply Credited: ${pack.name}`,
      body: `Added +${pack.goldBonus} Gold and +${pack.diamondGrant} Diamonds to your command balance.`,
      createdAt: new Date().toISOString(),
      rewardGold: 0,
      rewardDiamond: 0,
      claimed: true,
    });
    if (acc.inbox.length > 20) acc.inbox.pop();

    saveDb();
    res.json({ account: acc, pack });
  });

  // 6. Events, Missions, Daily Login, Battle Pass & Inbox Claims
  app.post('/api/events/claim', (req, res) => {
    const acc = getAuthPlayer(req);
    if (!acc) return res.status(401).json({ error: 'Unauthorized session' });

    const kind = req.body?.kind as string;
    const targetId = req.body?.id as string | undefined;

    if (kind === 'daily_login') {
      const today = new Date().toISOString().slice(0, 10);
      if (acc.lastDailyClaimDate === today) {
        return res.status(400).json({ error: 'Daily login reward already claimed today' });
      }
      acc.lastDailyClaimDate = today;
      acc.gold += 500 + acc.dailyLoginDay * 150;
      if (acc.dailyLoginDay % 3 === 0) acc.diamond += 50;
      acc.dailyLoginDay = (acc.dailyLoginDay % 7) + 1;
    } else if (kind === 'mission') {
      const m = acc.missions.find((x) => x.id === targetId);
      if (!m) return res.status(404).json({ error: 'Mission not found' });
      if (m.claimed || m.progress < m.target) {
        return res.status(400).json({ error: 'Mission not eligible to claim' });
      }
      m.claimed = true;
      if (m.rewardCurrency === 'gold') acc.gold += m.rewardAmount;
      else acc.diamond += m.rewardAmount;
      acc.battlePassExp += 35;
      while (acc.battlePassExp >= 100) {
        acc.battlePassExp -= 100;
        acc.battlePassLevel += 1;
      }
    } else if (kind === 'battle_pass') {
      const tier = Number(targetId);
      if (!Number.isInteger(tier) || tier < 1 || tier > acc.battlePassLevel) {
        return res.status(400).json({ error: 'Battle Pass tier locked' });
      }
      if (acc.claimedBattlePassTiers.includes(tier)) {
        return res.status(400).json({ error: 'Tier reward already claimed' });
      }
      acc.claimedBattlePassTiers.push(tier);
      acc.gold += 350 * tier;
      if (tier % 2 === 0) acc.diamond += 25;
    } else if (kind === 'inbox') {
      const msg = acc.inbox.find((x) => x.id === targetId);
      if (!msg) return res.status(404).json({ error: 'Inbox message not found' });
      if (msg.claimed) return res.status(400).json({ error: 'Reward already claimed' });
      msg.claimed = true;
      acc.gold += msg.rewardGold;
      acc.diamond += msg.rewardDiamond;
    } else {
      return res.status(400).json({ error: 'Unknown claim type' });
    }

    saveDb();
    res.json({ account: acc });
  });

  // 7. Social & Friends (Add, Accept, Invite to Party)
  app.post('/api/friends/add', (req, res) => {
    const acc = getAuthPlayer(req);
    if (!acc) return res.status(401).json({ error: 'Unauthorized session' });

    const nick = typeof req.body?.nickname === 'string' ? req.body.nickname.trim().slice(0, 20) : '';
    if (nick.length < 2) return res.status(400).json({ error: 'Enter a valid player nickname or ID' });
    if (acc.friends.some((f) => f.nickname.toLowerCase() === nick.toLowerCase())) {
      return res.status(400).json({ error: `${nick} is already in your friends list` });
    }

    const matchedLive = Object.values(db.accounts).find(
      (a) => a.playerId !== acc.playerId && (a.nickname.toLowerCase() === nick.toLowerCase() || a.playerId === nick),
    );

    const newFriend: FriendEntry = matchedLive
      ? {
          playerId: matchedLive.playerId,
          nickname: matchedLive.nickname,
          avatarId: matchedLive.avatarId,
          level: matchedLive.level,
          rankTier: matchedLive.rankTier,
          status: wsClients.has(matchedLive.playerId) ? 'online' : 'offline',
          loadout: { ...matchedLive.loadout },
        }
      : {
          playerId: `UNIT-${nick.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'ALLY'}`,
          nickname: nick.toUpperCase(),
          avatarId: 'jungle',
          level: 10 + (nick.length % 15),
          rankTier: 'Platinum',
          status: 'online',
          loadout: {
            ...createDefaultLoadout(),
            character: 'jungle',
            outfit: 'heavy_visor',
            hair: 'slick_back',
            pet: 'arctic_fox',
          },
        };

    acc.friends.push(newFriend);
    saveDb();
    res.json({ account: acc, added: newFriend });
  });

  app.post('/api/friends/accept', (req, res) => {
    const acc = getAuthPlayer(req);
    if (!acc) return res.status(401).json({ error: 'Unauthorized session' });

    const requestId = typeof req.body?.requestId === 'string' ? req.body.requestId : '';
    const idx = acc.friendRequests.findIndex((r) => r.requestId === requestId);
    if (idx < 0) return res.status(404).json({ error: 'Friend request not found' });

    const reqItem = acc.friendRequests.splice(idx, 1)[0];
    if (!acc.friends.some((f) => f.playerId === reqItem.fromPlayerId)) {
      acc.friends.push({
        playerId: reqItem.fromPlayerId,
        nickname: reqItem.nickname,
        avatarId: 'harbor',
        level: reqItem.level,
        rankTier: reqItem.rankTier,
        status: 'online',
        loadout: {
          ...createDefaultLoadout(),
          character: 'harbor',
          outfit: 'beret_ops',
          weaponSkin: 'crimson_dragon',
          pet: 'cyber_hound',
        },
      });
    }
    saveDb();
    res.json({ account: acc });
  });

  app.post('/api/friends/invite', (req, res) => {
    const acc = getAuthPlayer(req);
    if (!acc) return res.status(401).json({ error: 'Unauthorized session' });

    const friendId = typeof req.body?.friendId === 'string' ? req.body.friendId : '';
    const friend = acc.friends.find((f) => f.playerId === friendId);
    if (!friend) return res.status(404).json({ error: 'Friend not found' });

    const party = getOrCreateParty(acc);
    if (party.members.length >= 4) {
      return res.status(400).json({ error: 'Party is full (max 4 players)' });
    }
    if (party.members.some((m) => m.playerId === friend.playerId)) {
      return res.status(400).json({ error: `${friend.nickname} is already in your party` });
    }

    // If the friend has a live WebSocket client connected, send them an invite notification;
    // if it's an online squad profile, join them into the party room immediately so squad preview updates.
    if (wsClients.has(friend.playerId)) {
      sendWs(friend.playerId, 'party:invite', {
        partyCode: party.partyCode,
        fromNickname: acc.nickname,
        mode: party.mode,
      });
      return res.json({ party, invitedLive: true });
    }

    party.members.push({
      playerId: friend.playerId,
      nickname: friend.nickname,
      level: friend.level,
      rankTier: friend.rankTier,
      isLeader: false,
      isReady: true,
      isSpeaking: false,
      loadout: { ...friend.loadout },
    });
    broadcastParty(party);
    res.json({ party, invitedLive: false });
  });

  // 8. Party Management (Join by Code, Leave, Kick, Ready, Mode/Map)
  app.post('/api/party/join', (req, res) => {
    const acc = getAuthPlayer(req);
    if (!acc) return res.status(401).json({ error: 'Unauthorized session' });

    const code = typeof req.body?.partyCode === 'string' ? req.body.partyCode.trim().toUpperCase() : '';
    const targetParty = parties.get(code);
    if (!targetParty) return res.status(404).json({ error: `Party ${code} not found` });
    if (targetParty.members.length >= 4) return res.status(400).json({ error: 'Party is full (4/4)' });

    // Remove from old party
    const oldCode = playerPartyMap.get(acc.playerId);
    if (oldCode && oldCode !== code) {
      const oldParty = parties.get(oldCode);
      if (oldParty) {
        oldParty.members = oldParty.members.filter((m) => m.playerId !== acc.playerId);
        if (oldParty.members.length === 0) parties.delete(oldCode);
        else {
          if (oldParty.leaderId === acc.playerId) {
            oldParty.leaderId = oldParty.members[0].playerId;
            oldParty.members[0].isLeader = true;
          }
          broadcastParty(oldParty);
        }
      }
    }

    if (!targetParty.members.some((m) => m.playerId === acc.playerId)) {
      targetParty.members.push({
        playerId: acc.playerId,
        nickname: acc.nickname,
        level: acc.level,
        rankTier: acc.rankTier,
        isLeader: false,
        isReady: false,
        isSpeaking: false,
        loadout: { ...acc.loadout },
      });
    }
    playerPartyMap.set(acc.playerId, code);
    broadcastParty(targetParty);
    res.json({ party: targetParty });
  });

  app.post('/api/party/leave', (req, res) => {
    const acc = getAuthPlayer(req);
    if (!acc) return res.status(401).json({ error: 'Unauthorized session' });

    const oldCode = playerPartyMap.get(acc.playerId);
    if (oldCode) {
      const oldParty = parties.get(oldCode);
      if (oldParty) {
        oldParty.members = oldParty.members.filter((m) => m.playerId !== acc.playerId);
        if (oldParty.members.length === 0) {
          parties.delete(oldCode);
        } else {
          if (oldParty.leaderId === acc.playerId) {
            oldParty.leaderId = oldParty.members[0].playerId;
            oldParty.members[0].isLeader = true;
          }
          broadcastParty(oldParty);
        }
      }
    }
    const freshParty = createPartyForPlayer(acc);
    broadcastParty(freshParty);
    res.json({ party: freshParty });
  });

  app.post('/api/party/kick', (req, res) => {
    const acc = getAuthPlayer(req);
    if (!acc) return res.status(401).json({ error: 'Unauthorized session' });

    const party = getOrCreateParty(acc);
    if (party.leaderId !== acc.playerId) {
      return res.status(403).json({ error: 'Only the party leader can kick members' });
    }
    const targetId = typeof req.body?.targetPlayerId === 'string' ? req.body.targetPlayerId : '';
    if (!targetId || targetId === acc.playerId) {
      return res.status(400).json({ error: 'Invalid kick target' });
    }

    party.members = party.members.filter((m) => m.playerId !== targetId);
    if (wsClients.has(targetId) && db.accounts[targetId]) {
      const kickedParty = createPartyForPlayer(db.accounts[targetId]);
      sendWs(targetId, 'party:kicked', { party: kickedParty });
    }
    broadcastParty(party);
    res.json({ party });
  });

  app.post('/api/party/ready', (req, res) => {
    const acc = getAuthPlayer(req);
    if (!acc) return res.status(401).json({ error: 'Unauthorized session' });

    const party = getOrCreateParty(acc);
    const member = party.members.find((m) => m.playerId === acc.playerId);
    if (member) {
      member.isReady = typeof req.body?.isReady === 'boolean' ? req.body.isReady : !member.isReady;
    }
    broadcastParty(party);
    res.json({ party });
  });

  app.post('/api/party/mode', (req, res) => {
    const acc = getAuthPlayer(req);
    if (!acc) return res.status(401).json({ error: 'Unauthorized session' });

    const party = getOrCreateParty(acc);
    if (party.leaderId !== acc.playerId) {
      return res.status(403).json({ error: 'Only the party leader can change mode or map' });
    }
    const validModes: GameModeId[] = ['battle_royale', 'clash_squad', 'training_ground', 'custom_room'];
    const validTeams: TeamSizeId[] = ['solo', 'duo', 'squad'];
    const validQueues: MatchQueueType[] = ['ranked', 'casual'];

    if (typeof req.body?.mapId === 'string' && req.body.mapId !== 'pulau_nawasena') {
      return res.status(400).json({ error: 'Only Pulau Nawasena is supported as the 3D battleground map.' });
    }
    if (typeof req.body?.mode === 'string' && validModes.includes(req.body.mode as GameModeId)) {
      party.mode = req.body.mode as GameModeId;
    }
    if (typeof req.body?.teamSize === 'string' && validTeams.includes(req.body.teamSize as TeamSizeId)) {
      party.teamSize = req.body.teamSize as TeamSizeId;
    }
    if (typeof req.body?.queueType === 'string' && validQueues.includes(req.body.queueType as MatchQueueType)) {
      party.queueType = req.body.queueType as MatchQueueType;
    }
    party.mapId = 'pulau_nawasena';

    broadcastParty(party);
    res.json({ party });
  });

  // 9. Matchmaking Start & Cancel (Validated on Server)
  app.post('/api/matchmaking/start', (req, res) => {
    const acc = getAuthPlayer(req);
    if (!acc) return res.status(401).json({ error: 'Unauthorized session' });

    const party = getOrCreateParty(acc);
    party.mapId = 'pulau_nawasena';
    if (party.leaderId !== acc.playerId) {
      return res.status(400).json({ error: 'Only the party leader can start matchmaking' });
    }
    const unready = party.members.find((m) => !m.isLeader && !m.isReady);
    if (unready) {
      return res.status(400).json({ error: `${unready.nickname} is Not Ready yet` });
    }

    const simulateFail = Boolean(req.body?.simulateFailure);
    const existing = matchmakingJobs.get(party.partyCode);
    if (existing) clearInterval(existing.timer);

    const required =
      party.mode === 'clash_squad' ? 8 : party.mode === 'training_ground' ? 12 : 50;
    const job = {
      status: 'searching' as 'searching' | 'found' | 'failed',
      playersFound: party.members.length,
      playersRequired: required,
      elapsedSeconds: 0,
      timer: null as unknown as NodeJS.Timeout,
    };

    broadcastParty(party, 'matchmaking:status', {
      status: 'searching',
      playersFound: job.playersFound,
      playersRequired: job.playersRequired,
      elapsedSeconds: 0,
    });

    job.timer = setInterval(() => {
      job.elapsedSeconds += 0.4;
      if (simulateFail && job.elapsedSeconds >= 1.2) {
        clearInterval(job.timer);
        matchmakingJobs.delete(party.partyCode);
        broadcastParty(party, 'matchmaking:status', {
          status: 'failed',
          playersFound: job.playersFound,
          playersRequired: job.playersRequired,
          elapsedSeconds: job.elapsedSeconds,
          errorMessage: 'Matchmaking server timed out allocating arena instance. Please retry.',
        });
        return;
      }

      const step = Math.max(4, Math.ceil((job.playersRequired - job.playersFound) * 0.42));
      job.playersFound = Math.min(job.playersRequired, job.playersFound + step);

      if (job.playersFound >= job.playersRequired) {
        clearInterval(job.timer);
        matchmakingJobs.delete(party.partyCode);
        broadcastParty(party, 'matchmaking:status', {
          status: 'found',
          playersFound: job.playersRequired,
          playersRequired: job.playersRequired,
          elapsedSeconds: job.elapsedSeconds,
        });
      } else {
        broadcastParty(party, 'matchmaking:status', {
          status: 'searching',
          playersFound: job.playersFound,
          playersRequired: job.playersRequired,
          elapsedSeconds: job.elapsedSeconds,
        });
      }
    }, 400);

    matchmakingJobs.set(party.partyCode, job);
    res.json({ ok: true, partyCode: party.partyCode, playersRequired: required });
  });

  app.post('/api/matchmaking/cancel', (req, res) => {
    const acc = getAuthPlayer(req);
    if (!acc) return res.status(401).json({ error: 'Unauthorized session' });
    const party = getOrCreateParty(acc);
    const job = matchmakingJobs.get(party.partyCode);
    if (job) {
      clearInterval(job.timer);
      matchmakingJobs.delete(party.partyCode);
    }
    broadcastParty(party, 'matchmaking:status', {
      status: 'idle',
      playersFound: 0,
      playersRequired: 50,
      elapsedSeconds: 0,
    });
    res.json({ ok: true });
  });

  // 10. Match Completion Stats & Reward Persistence
  app.post('/api/match/complete', (req, res) => {
    const acc = getAuthPlayer(req);
    if (!acc) return res.status(401).json({ error: 'Unauthorized session' });

    const placement = Math.max(1, Math.min(50, Number(req.body?.placement) || 25));
    const kills = Math.max(0, Math.min(50, Number(req.body?.kills) || 0));
    const won = Boolean(req.body?.won);

    acc.stats.matchesPlayed += 1;
    acc.stats.kills += kills;
    if (!won) acc.stats.deaths += 1;
    if (won) acc.stats.wins += 1;
    if (placement <= 10) acc.stats.top10Count += 1;
    acc.stats.damageDealt += kills * 145 + (50 - placement) * 18;

    const rewardGold = (won ? 800 : Math.max(120, (51 - placement) * 12)) + kills * 75;
    const rewardExp = (won ? 350 : Math.max(80, (51 - placement) * 6)) + kills * 45;
    const rankDelta = (won ? 55 : placement <= 10 ? 25 : -10) + kills * 6;

    acc.gold += rewardGold;
    applyExpAndRank(acc, rewardExp, rankDelta);

    // Advance mission progress
    for (const m of acc.missions) {
      if (m.id === 'daily_play_1') m.progress = Math.min(m.target, m.progress + 1);
      if (m.id === 'daily_kills_3') m.progress = Math.min(m.target, m.progress + kills);
      if (m.id === 'weekly_win_1' && placement <= 10) m.progress = Math.min(m.target, m.progress + 1);
      if (m.id === 'ach_veteran') m.progress = acc.stats.matchesPlayed;
    }

    saveDb();
    res.json({ account: acc, rewardGold, rewardExp, rankDelta });
  });

  // HTTP Server + WebSocket Upgrade
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (reqUrl.pathname !== '/ws') {
      return;
    }
    const token = reqUrl.searchParams.get('token') || undefined;
    const playerId = verifyToken(token);
    if (!playerId || !db.accounts[playerId]) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, playerId);
    });
  });

  wss.on('connection', (ws, playerId: string) => {
    let set = wsClients.get(playerId);
    if (!set) {
      set = new Set();
      wsClients.set(playerId, set);
    }
    set.add(ws);

    const acc = db.accounts[playerId];
    if (acc) {
      const party = getOrCreateParty(acc);
      sendWs(playerId, 'party:sync', party);
    }

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(raw.toString()) as { type?: string; payload?: Record<string, unknown> };
        const sender = db.accounts[playerId];
        if (!sender || !parsed?.type) return;

        if (parsed.type === 'chat:send') {
          const channel = (parsed.payload?.channel as 'party' | 'world' | 'guild' | 'private') || 'party';
          const text = String(parsed.payload?.text || '').trim().slice(0, 200);
          if (!text) return;
          const recipientId =
            typeof parsed.payload?.recipientId === 'string' ? parsed.payload.recipientId : undefined;
          const recipientName =
            typeof parsed.payload?.recipientName === 'string' ? parsed.payload.recipientName : undefined;
          const msg: PartyChatMessage = {
            id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            channel,
            senderId: sender.playerId,
            senderName: sender.nickname,
            recipientId,
            recipientName,
            text,
            timestamp: new Date().toISOString(),
          };
          if (channel === 'party') {
            const party = getOrCreateParty(sender);
            const list = partyChats.get(party.partyCode) ?? [];
            list.push(msg);
            if (list.length > 50) list.shift();
            partyChats.set(party.partyCode, list);
            broadcastParty(party, 'chat:message', msg);
          } else if (channel === 'private') {
            sendWs(sender.playerId, 'chat:message', msg);
            if (recipientId && wsClients.has(recipientId)) {
              sendWs(recipientId, 'chat:message', msg);
            } else if (recipientName) {
              setTimeout(() => {
                sendWs(sender.playerId, 'chat:message', {
                  id: `chat_${Date.now()}_reply`,
                  channel: 'private',
                  senderId: recipientId || 'ALLY',
                  senderName: recipientName,
                  recipientId: sender.playerId,
                  recipientName: sender.nickname,
                  text: `Copy that ${sender.nickname}, ready for drop at Pulau Nawasena!`,
                  timestamp: new Date().toISOString(),
                } satisfies PartyChatMessage);
              }, 600);
            }
          } else {
            db.worldChat.push(msg);
            if (db.worldChat.length > 60) db.worldChat.shift();
            broadcastGlobal('chat:message', msg);
          }
        } else if (parsed.type === 'voice:speaking') {
          const speaking = Boolean(parsed.payload?.speaking);
          const party = getOrCreateParty(sender);
          const m = party.members.find((x) => x.playerId === sender.playerId);
          if (m) {
            m.isSpeaking = speaking;
            broadcastParty(party);
          }
        } else if (parsed.type === 'voice:signal') {
          const targetId = String(parsed.payload?.targetPlayerId || '');
          if (targetId && wsClients.has(targetId)) {
            sendWs(targetId, 'voice:signal', {
              fromPlayerId: sender.playerId,
              signal: parsed.payload?.signal,
            });
          }
        }
      } catch {
        // Ignore malformed messages
      }
    });

    ws.on('close', () => {
      const s = wsClients.get(playerId);
      if (s) {
        s.delete(ws);
        if (s.size === 0) wsClients.delete(playerId);
      }
    });
  });

  // Mount Vite middlewares in development or static dist in production
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`LAST STAND server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
