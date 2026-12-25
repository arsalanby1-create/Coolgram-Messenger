import type { AppLanguage, NftGiftCatalogItem, NftRarity } from '../types/messenger';

export interface BackdropTheme {
  id: string;
  gradientClass: string;
  ringClass: string;
  patternColor: string;
  badgeTextClass: string;
}

export const NFT_BACKDROPS: Record<string, BackdropTheme> = {
  amber_sun: {
    id: 'amber_sun',
    gradientClass: 'from-amber-400 via-orange-500 to-amber-600',
    ringClass: 'ring-amber-400/50',
    patternColor: 'rgba(255,255,255,0.18)',
    badgeTextClass: 'text-amber-500',
  },
  sky_frost: {
    id: 'sky_frost',
    gradientClass: 'from-sky-400 via-blue-500 to-indigo-600',
    ringClass: 'ring-sky-400/50',
    patternColor: 'rgba(255,255,255,0.18)',
    badgeTextClass: 'text-sky-500',
  },
  rose_velvet: {
    id: 'rose_velvet',
    gradientClass: 'from-pink-400 via-rose-500 to-fuchsia-600',
    ringClass: 'ring-rose-400/50',
    patternColor: 'rgba(255,255,255,0.18)',
    badgeTextClass: 'text-rose-500',
  },
  arctic_cyan: {
    id: 'arctic_cyan',
    gradientClass: 'from-cyan-400 via-sky-500 to-violet-600',
    ringClass: 'ring-cyan-300/75',
    patternColor: 'rgba(255,255,255,0.24)',
    badgeTextClass: 'text-cyan-300',
  },
  violet_nebula: {
    id: 'violet_nebula',
    gradientClass: 'from-violet-500 via-purple-600 to-indigo-700',
    ringClass: 'ring-violet-400/50',
    patternColor: 'rgba(255,255,255,0.18)',
    badgeTextClass: 'text-violet-500',
  },
  crimson_neon: {
    id: 'crimson_neon',
    gradientClass: 'from-rose-500 via-red-600 to-pink-700',
    ringClass: 'ring-rose-500/50',
    patternColor: 'rgba(255,255,255,0.18)',
    badgeTextClass: 'text-rose-500',
  },
  cosmic_indigo: {
    id: 'cosmic_indigo',
    gradientClass: 'from-indigo-500 via-violet-600 to-fuchsia-700',
    ringClass: 'ring-indigo-400/50',
    patternColor: 'rgba(255,255,255,0.2)',
    badgeTextClass: 'text-indigo-400',
  },
  cobalt_steel: {
    id: 'cobalt_steel',
    gradientClass: 'from-blue-500 via-sky-600 to-slate-800',
    ringClass: 'ring-blue-400/50',
    patternColor: 'rgba(255,255,255,0.18)',
    badgeTextClass: 'text-blue-400',
  },
  emerald_mint: {
    id: 'emerald_mint',
    gradientClass: 'from-emerald-400 via-teal-600 to-green-700',
    ringClass: 'ring-emerald-400/50',
    patternColor: 'rgba(255,255,255,0.18)',
    badgeTextClass: 'text-emerald-400',
  },
  obsidian_gold: {
    id: 'obsidian_gold',
    gradientClass: 'from-slate-800 via-amber-700 to-yellow-500',
    ringClass: 'ring-yellow-400/60',
    patternColor: 'rgba(253,224,71,0.22)',
    badgeTextClass: 'text-amber-400',
  },
  inferno_ruby: {
    id: 'inferno_ruby',
    gradientClass: 'from-orange-500 via-red-600 to-purple-800',
    ringClass: 'ring-orange-400/60',
    patternColor: 'rgba(255,255,255,0.2)',
    badgeTextClass: 'text-orange-400',
  },
  emerald_holo: {
    id: 'emerald_holo',
    gradientClass: 'from-emerald-400 via-cyan-500 to-violet-600',
    ringClass: 'ring-emerald-300/70',
    patternColor: 'rgba(255,255,255,0.24)',
    badgeTextClass: 'text-emerald-300',
  },
};

export const NFT_CATALOG: NftGiftCatalogItem[] = [
  {
    id: 'golden_star',
    titleFa: 'ستاره طلایی',
    titleEn: 'Golden Star',
    titleAr: 'النجمة الذهبية',
    emoji: '⭐',
    rarity: 'common',
    backdrop: 'amber_sun',
    priceStars: 15,
    editionSupply: 50000,
    taglineFa: 'درخشش کلاسیک استارز کول گرام',
    taglineEn: 'Classic CoolGram Stars sparkle',
    taglineAr: 'بريق نجوم كول غرام الكلاسيكي',
  },
  {
    id: 'crystal_heart',
    titleFa: 'قلب کریستالی',
    titleEn: 'Crystal Heart',
    titleAr: 'القلب البلوري',
    emoji: '💎',
    rarity: 'common',
    backdrop: 'sky_frost',
    priceStars: 25,
    editionSupply: 30000,
    taglineFa: 'هدیه‌ای شفاف و ارزشمند برای دوستان',
    taglineEn: 'A radiant diamond token for friends',
    taglineAr: 'هدية ماسية متألقة للأصدقاء',
  },
  {
    id: 'party_sparkler',
    titleFa: 'فشفشه جشن',
    titleEn: 'Party Sparkler',
    titleAr: 'مفرقعات الاحتفال',
    emoji: '🎉',
    rarity: 'common',
    backdrop: 'rose_velvet',
    priceStars: 35,
    editionSupply: 25000,
    taglineFa: 'برای تبریک تولد و موفقیت‌های ویژه',
    taglineEn: 'Celebrate milestones and birthdays',
    taglineAr: 'للاحتفال بأعياد الميلاد والنجاحات',
  },
  {
    id: 'lunar_cat',
    titleFa: 'گربه مهتابی',
    titleEn: 'Lunar Cat',
    titleAr: 'قط القمر',
    emoji: '🐱',
    rarity: 'rare',
    backdrop: 'violet_nebula',
    priceStars: 75,
    editionSupply: 10000,
    taglineFa: 'همراه شبانه درخشنده زیر نور ماه',
    taglineEn: 'Moonlit companion collectible',
    taglineAr: 'رفيق القمر الليلي المميز',
  },
  {
    id: 'neon_rose',
    titleFa: 'رز نئونی',
    titleEn: 'Neon Rose',
    titleAr: 'وردة النيون',
    emoji: '🌹',
    rarity: 'rare',
    backdrop: 'crimson_neon',
    priceStars: 100,
    editionSupply: 8000,
    taglineFa: 'گل جاودان با هاله نئون قرمز',
    taglineEn: 'Eternal rose in crimson neon glow',
    taglineAr: 'وردة خالدة بتوهج النيون القرمزي',
  },
  {
    id: 'astral_shard',
    titleFa: 'تراشه کیهانی',
    titleEn: 'Astral Shard',
    titleAr: 'شظية نجمية',
    emoji: '🔮',
    rarity: 'epic',
    backdrop: 'cosmic_indigo',
    priceStars: 150,
    editionSupply: 5000,
    taglineFa: 'کریستال انرژی از اعماق کهکشان',
    taglineEn: 'Cosmic crystal from deep space',
    taglineAr: 'بلورة كونية من أعماق الفضاء',
  },
  {
    id: 'durov_cap',
    titleFa: 'کلاه کلاسیک',
    titleEn: 'Collector Cap',
    titleAr: 'القبعة الكلاسيكية',
    emoji: '🧢',
    rarity: 'epic',
    backdrop: 'cobalt_steel',
    priceStars: 250,
    editionSupply: 3500,
    taglineFa: 'الهام‌گرفته از کالکشن نمادین تلگرام',
    taglineEn: 'Inspired by iconic Telegram drops',
    taglineAr: 'مستوحاة من مقتنيات تيليجرام الأيقونية',
  },
  {
    id: 'emerald_watch',
    titleFa: 'ساعت زمردی',
    titleEn: 'Emerald Chrono',
    titleAr: 'ساعة الزمرد',
    emoji: '⌚',
    rarity: 'epic',
    backdrop: 'emerald_mint',
    priceStars: 300,
    editionSupply: 2500,
    taglineFa: 'ساعت لوکس کلکسیونی با قاب زمرد',
    taglineEn: 'Luxury emerald-bezel timepiece',
    taglineAr: 'ساعة فاخرة بإطار من الزمرد',
  },
  {
    id: 'onyx_crown',
    titleFa: 'تاج سلطنتی',
    titleEn: 'Onyx Crown',
    titleAr: 'التاج الملكي',
    emoji: '👑',
    rarity: 'legendary',
    backdrop: 'obsidian_gold',
    priceStars: 500,
    editionSupply: 1000,
    taglineFa: 'تاج طلایی افسانه‌ای روی پس‌زمینه اونیکس',
    taglineEn: 'Legendary gold crown on obsidian foil',
    taglineAr: 'تاج ذهبي أسطوري على خلفية أونيكس',
  },
  {
    id: 'neon_dragon',
    titleFa: 'اژدهای نئونی',
    titleEn: 'Neon Dragon',
    titleAr: 'تنين النيون',
    emoji: '🐉',
    rarity: 'legendary',
    backdrop: 'inferno_ruby',
    priceStars: 750,
    editionSupply: 750,
    taglineFa: 'نگهبان آتشین کلکسیون‌های نایاب',
    taglineEn: 'Blazing guardian of rare vaults',
    taglineAr: 'الحارس الناري للمجموعات النادرة',
  },
  {
    id: 'cyber_snowflake',
    titleFa: 'برف سایبری (اسطوره‌ای)',
    titleEn: 'Cyber Snowflake (Mythic)',
    titleAr: 'ندفة سايبر (أسطورية)',
    emoji: '❄️',
    rarity: 'mythic',
    backdrop: 'arctic_cyan',
    priceStars: 1200,
    editionSupply: 300,
    taglineFa: 'کریستال یخی اسطوره‌ای با هاله هولوگرافیک سایبری',
    taglineEn: 'Mythic holographic frost crystal collectible',
    taglineAr: 'بلورة جليدية أسطورية بتوهج هولوغرافي فريد',
  },
  {
    id: 'plush_pepe',
    titleFa: 'پپه مخملی (اسطوره‌ای)',
    titleEn: 'Plush Pepe',
    titleAr: 'بيبي المخملي',
    emoji: '🐸',
    rarity: 'mythic',
    backdrop: 'emerald_holo',
    priceStars: 1500,
    editionSupply: 250,
    taglineFa: 'کمیاب‌ترین NFT هولوگرافیک کول گرام',
    taglineEn: 'Rarest holographic Mythic collectible',
    taglineAr: 'أندر قطعة NFT هولوغرافية أسطورية',
  },
];

export function getCatalogItemById(catalogId: string): NftGiftCatalogItem | undefined {
  return NFT_CATALOG.find((item) => item.id === catalogId);
}

export function getCatalogItemByEmoji(emoji: string): NftGiftCatalogItem | undefined {
  const trimmed = (emoji || '').trim();
  if (!trimmed) return undefined;
  return NFT_CATALOG.find((item) => item.emoji === trimmed);
}

export function getLocalizedCatalogTitle(
  item: Pick<NftGiftCatalogItem, 'titleFa' | 'titleEn' | 'titleAr'>,
  lang: AppLanguage
): string {
  return lang === 'en' ? item.titleEn : lang === 'ar' ? item.titleAr : item.titleFa;
}

export function getLocalizedCatalogTagline(
  item: Pick<NftGiftCatalogItem, 'taglineFa' | 'taglineEn' | 'taglineAr'>,
  lang: AppLanguage
): string {
  return lang === 'en' ? item.taglineEn : lang === 'ar' ? item.taglineAr : item.taglineFa;
}

export function getRarityBadgeStyle(rarity: NftRarity): {
  bg: string;
  text: string;
  border: string;
} {
  switch (rarity) {
    case 'mythic':
      return {
        bg: 'bg-gradient-to-r from-emerald-500/20 via-cyan-500/20 to-violet-500/20',
        text: 'text-emerald-600 dark:text-emerald-300',
        border: 'border-emerald-400/40',
      };
    case 'legendary':
      return {
        bg: 'bg-amber-500/15',
        text: 'text-amber-600 dark:text-amber-300',
        border: 'border-amber-400/40',
      };
    case 'epic':
      return {
        bg: 'bg-violet-500/15',
        text: 'text-violet-600 dark:text-violet-300',
        border: 'border-violet-400/35',
      };
    case 'rare':
      return {
        bg: 'bg-sky-500/15',
        text: 'text-sky-600 dark:text-sky-300',
        border: 'border-sky-400/35',
      };
    default:
      return {
        bg: 'bg-slate-500/12',
        text: 'text-slate-600 dark:text-slate-300',
        border: 'border-slate-400/30',
      };
  }
}

export function encodeGiftAttachmentMeta(params: {
  kind: 'nft_gift' | 'nft_buy' | 'nft_transfer' | 'p2p_tip' | 'admin_grant';
  catalogId: string;
  serialNumber: number;
  priceStars: number;
  rarity: string;
  emoji: string;
}): string {
  return [
    params.kind,
    params.catalogId,
    String(params.serialNumber),
    String(params.priceStars),
    params.rarity,
    params.emoji,
  ]
    .join('|')
    .slice(0, 160);
}

export interface DecodedGiftAttachmentMeta {
  kind: 'nft_gift' | 'nft_buy' | 'nft_transfer' | 'p2p_tip' | 'admin_grant';
  catalogId: string;
  serialNumber: number;
  priceStars: number;
  rarity: NftRarity;
  emoji: string;
  giftId: string;
  backdrop: string;
}

export function decodeGiftAttachmentMeta(
  attachmentName: string,
  attachmentMime: string
): DecodedGiftAttachmentMeta | null {
  const parts = (attachmentName || '').split('|');
  if (parts.length < 6) return null;
  const [kindRaw, catalogId, serialRaw, priceRaw, rarityRaw, emoji] = parts;
  const [giftId = '', backdrop = 'amber_sun'] = (attachmentMime || '').split('|');
  const rarity: NftRarity =
    rarityRaw === 'mythic' ||
    rarityRaw === 'legendary' ||
    rarityRaw === 'epic' ||
    rarityRaw === 'rare'
      ? rarityRaw
      : 'common';
  return {
    kind:
      kindRaw === 'p2p_tip' ||
      kindRaw === 'admin_grant' ||
      kindRaw === 'nft_buy' ||
      kindRaw === 'nft_transfer'
        ? kindRaw
        : 'nft_gift',
    catalogId: catalogId || 'golden_star',
    serialNumber: Number(serialRaw) || 0,
    priceStars: Number(priceRaw) || 0,
    rarity,
    emoji: emoji || '⭐',
    giftId,
    backdrop: backdrop || 'amber_sun',
  };
}

export function getNextUpgradeRarity(rarity: NftRarity): NftRarity {
  switch (rarity) {
    case 'common':
      return 'rare';
    case 'rare':
      return 'epic';
    case 'epic':
      return 'legendary';
    case 'legendary':
      return 'mythic';
    default:
      return 'mythic';
  }
}

export function getUpgradeCostStars(
  rarity: NftRarity,
  currentLevel = 0
): number | null {
  if (rarity === 'mythic' && currentLevel >= 3) return null;
  switch (rarity) {
    case 'common':
      return 40;
    case 'rare':
      return 90;
    case 'epic':
      return 200;
    case 'legendary':
      return 400;
    case 'mythic':
      return 250;
  }
}

export function getUpgradedBackdrop(
  currentBackdrop: string,
  nextRarity: NftRarity
): string {
  switch (nextRarity) {
    case 'rare':
      return currentBackdrop === 'amber_sun' ? 'violet_nebula' : 'crimson_neon';
    case 'epic':
      return currentBackdrop === 'violet_nebula' ? 'cosmic_indigo' : 'emerald_mint';
    case 'legendary':
      return currentBackdrop === 'inferno_ruby' ? 'inferno_ruby' : 'obsidian_gold';
    case 'mythic':
      return currentBackdrop === 'arctic_cyan' ? 'arctic_cyan' : 'emerald_holo';
    default:
      return currentBackdrop || 'amber_sun';
  }
}

export const CHANNEL_BOOST_THRESHOLDS = [0, 50, 150, 350, 750, 1500] as const;

export function getChannelBoostLevel(boostStarsTotal = 0): {
  level: number;
  currentThreshold: number;
  nextThreshold: number;
  progressPct: number;
} {
  const total = Math.max(0, Math.floor(boostStarsTotal));
  let level = 0;
  for (let i = 1; i < CHANNEL_BOOST_THRESHOLDS.length; i++) {
    if (total >= CHANNEL_BOOST_THRESHOLDS[i]) {
      level = i;
    }
  }
  const currentThreshold = CHANNEL_BOOST_THRESHOLDS[level] ?? 0;
  const nextThreshold =
    CHANNEL_BOOST_THRESHOLDS[Math.min(level + 1, CHANNEL_BOOST_THRESHOLDS.length - 1)] ?? 1500;

  if (level >= CHANNEL_BOOST_THRESHOLDS.length - 1) {
    return {
      level,
      currentThreshold,
      nextThreshold,
      progressPct: 100,
    };
  }

  const span = Math.max(1, nextThreshold - currentThreshold);
  const progressPct = Math.min(
    100,
    Math.max(0, Math.round(((total - currentThreshold) / span) * 100))
  );

  return {
    level,
    currentThreshold,
    nextThreshold,
    progressPct,
  };
}

