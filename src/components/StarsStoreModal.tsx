import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowDownLeft,
  ArrowUpCircle,
  ArrowUpRight,
  Check,
  Clock,
  EyeOff,
  Gavel,
  Gift,
  History,
  Infinity as InfinityIcon,
  Loader2,
  Palette,
  Pin,
  PinOff,
  Search,
  Send,
  ShoppingBag,
  Sparkles,
  Store,
  Tag,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  ChatType,
  GiftUnboxingPayload,
  NftAuction,
  NftGiftCatalogItem,
  NftRarity,
  OwnedNftGift,
  StarTransaction,
  UserProfile,
} from '../types/messenger';
import {
  NFT_CATALOG,
  getCatalogItemById,
  getLocalizedCatalogTagline,
  getLocalizedCatalogTitle,
  getNextUpgradeRarity,
  getRarityBadgeStyle,
  getUpgradeCostStars,
} from '../lib/starsCatalog';
import {
  buyListedNft,
  buyOrGiftNft,
  cancelNftAuction,
  createNftAuction,
  delistNftFromSale,
  findUserByUsername,
  listNftForSale,
  loadDirectoryUsers,
  loadMyStarTransactions,
  loadNftAuctions,
  loadP2PNftListings,
  loadUserNftGifts,
  placeNftAuctionBid,
  sendStarsToUser,
  setProfileThemeBackdrop,
  settleNftAuction,
  togglePinNftGift,
  transferNftGift,
  upgradeOwnedNft,
} from '../lib/messengerService';
import { useTranslation } from '../lib/i18n';
import { Avatar, VerifiedBadge } from './Badges';
import { NftArtwork, StarEmblem } from './NftArtwork';

export type StarsStoreTab =
  | 'market'
  | 'p2p'
  | 'auctions'
  | 'collection'
  | 'sendStars'
  | 'history';

interface StarsStoreModalProps {
  open: boolean;
  currentUser: UserProfile;
  isAdmin: boolean;
  initialRecipient?: UserProfile | null;
  initialChatContext?: { chatId: string; chatType: ChatType } | null;
  initialTab?: StarsStoreTab;
  knownPeers?: UserProfile[];
  onUnboxGift?: (payload: GiftUnboxingPayload) => void;
  onProfileUpdated?: (partial: Partial<UserProfile>) => void;
  onClose: () => void;
}

const STAR_PRESETS = [50, 100, 250, 500, 1000];

export function StarsStoreModal({
  open,
  currentUser,
  isAdmin,
  initialRecipient = null,
  initialChatContext = null,
  initialTab = 'market',
  knownPeers = [],
  onUnboxGift,
  onProfileUpdated,
  onClose,
}: StarsStoreModalProps) {
  const { t, lang, locale } = useTranslation();

  const [tab, setTab] = useState<StarsStoreTab>(initialTab);
  const [rarityFilter, setRarityFilter] = useState<'all' | NftRarity>('all');

  // Selected catalog item for Buy / Gift checkout
  const [selectedCatalogItem, setSelectedCatalogItem] =
    useState<NftGiftCatalogItem | null>(null);
  const [checkoutMode, setCheckoutMode] = useState<'self' | 'gift'>('self');
  const [giftNote, setGiftNote] = useState('');
  const [giftAnonymous, setGiftAnonymous] = useState(false);

  // Recipient selection (used in Gift NFT, Send Stars, and Transfer NFT)
  const [recipient, setRecipient] = useState<UserProfile | null>(initialRecipient);
  const [recipientSearch, setRecipientSearch] = useState('');
  const [directoryPeers, setDirectoryPeers] = useState<UserProfile[]>([]);
  const [searchingPeer, setSearchingPeer] = useState(false);

  // Send Stars state
  const [starsAmount, setStarsAmount] = useState<number>(100);
  const [starsNote, setStarsNote] = useState('');
  const [postStarsInChat, setPostStarsInChat] = useState(true);

  // Collection, P2P Market & History state
  const [myGifts, setMyGifts] = useState<OwnedNftGift[]>([]);
  const [loadingGifts, setLoadingGifts] = useState(false);
  const [transferTargetGift, setTransferTargetGift] = useState<OwnedNftGift | null>(null);
  const [transferNote, setTransferNote] = useState('');
  const [sellTargetGift, setSellTargetGift] = useState<OwnedNftGift | null>(null);
  const [sellPriceInput, setSellPriceInput] = useState<number>(100);

  const [p2pListings, setP2pListings] = useState<OwnedNftGift[]>([]);
  const [loadingP2P, setLoadingP2P] = useState(false);

  // Auctions & Upgrades state
  const [auctions, setAuctions] = useState<NftAuction[]>([]);
  const [loadingAuctions, setLoadingAuctions] = useState(false);
  const [auctionBidInputs, setAuctionBidInputs] = useState<Record<string, number>>({});
  const [auctionTargetGift, setAuctionTargetGift] = useState<OwnedNftGift | null>(null);
  const [auctionStartPrice, setAuctionStartPrice] = useState<number>(50);
  const [auctionDurationMins, setAuctionDurationMins] = useState<number>(60);
  const [upgradingGiftId, setUpgradingGiftId] = useState<string>('');
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  const [transactions, setTransactions] = useState<StarTransaction[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Action feedback
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const currentBalance = currentUser.starsBalance ?? 0;

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setRecipient(initialRecipient || null);
    setCheckoutMode(initialRecipient ? 'gift' : 'self');
    setSelectedCatalogItem(null);
    setTransferTargetGift(null);
    setSellTargetGift(null);
    setAuctionTargetGift(null);
    setGiftNote('');
    setGiftAnonymous(false);
    setStarsNote('');
    setTransferNote('');
    setErrorMsg('');
    setSuccessMsg('');
    setRecipientSearch('');

    loadDirectoryUsers()
      .then((list) => {
        setDirectoryPeers(list.filter((u) => u.uid !== currentUser.uid));
      })
      .catch(() => {});
  }, [open, initialTab, initialRecipient, currentUser.uid]);

  useEffect(() => {
    if (!open || tab !== 'auctions') return;
    setNowTick(Date.now());
    const timer = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [open, tab]);

  const loadCollection = async () => {
    setLoadingGifts(true);
    try {
      const list = await loadUserNftGifts(currentUser.uid);
      setMyGifts(list);
    } finally {
      setLoadingGifts(false);
    }
  };

  const loadP2P = async () => {
    setLoadingP2P(true);
    try {
      const list = await loadP2PNftListings();
      setP2pListings(list);
    } finally {
      setLoadingP2P(false);
    }
  };

  const loadAuctions = async () => {
    setLoadingAuctions(true);
    try {
      const list = await loadNftAuctions();
      setAuctions(list);
    } finally {
      setLoadingAuctions(false);
    }
  };

  const loadHistory = async () => {
    setLoadingHistory(true);
    try {
      const list = await loadMyStarTransactions(currentUser.uid);
      setTransactions(list);
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    if (tab === 'collection') {
      loadCollection();
    } else if (tab === 'p2p') {
      loadP2P();
    } else if (tab === 'auctions') {
      loadAuctions();
    } else if (tab === 'history') {
      loadHistory();
    }
  }, [open, tab, currentUser.uid]);

  const candidatePeers = useMemo(() => {
    const map = new Map<string, UserProfile>();
    if (initialRecipient && initialRecipient.uid !== currentUser.uid) {
      map.set(initialRecipient.uid, initialRecipient);
    }
    knownPeers.forEach((p) => {
      if (p.uid !== currentUser.uid) map.set(p.uid, p);
    });
    directoryPeers.forEach((p) => {
      if (p.uid !== currentUser.uid) map.set(p.uid, p);
    });
    const all = Array.from(map.values());
    const q = recipientSearch.trim().replace(/^@/, '').toLowerCase();
    if (!q) return all;
    return all.filter(
      (p) =>
        p.displayName.toLowerCase().includes(q) ||
        p.username.toLowerCase().includes(q)
    );
  }, [initialRecipient, knownPeers, directoryPeers, recipientSearch, currentUser.uid]);

  const handleExactPeerSearch = async () => {
    const clean = recipientSearch.trim().replace(/^@/, '').toLowerCase();
    if (!clean) return;
    setSearchingPeer(true);
    setErrorMsg('');
    try {
      const found = await findUserByUsername(clean);
      if (found && found.uid !== currentUser.uid) {
        setRecipient(found);
      } else {
        setErrorMsg(t.userNotFound);
      }
    } finally {
      setSearchingPeer(false);
    }
  };

  const getRarityLabel = (r: NftRarity): string => {
    switch (r) {
      case 'mythic':
        return t.rarityMythic;
      case 'legendary':
        return t.rarityLegendary;
      case 'epic':
        return t.rarityEpic;
      case 'rare':
        return t.rarityRare;
      default:
        return t.rarityCommon;
    }
  };

  const filteredCatalog = useMemo(() => {
    if (rarityFilter === 'all') return NFT_CATALOG;
    return NFT_CATALOG.filter((item) => item.rarity === rarityFilter);
  }, [rarityFilter]);

  const handleBuyOrGiftSubmit = async () => {
    if (!selectedCatalogItem || submitting) return;
    setErrorMsg('');
    setSuccessMsg('');

    const targetUser = checkoutMode === 'gift' ? recipient : currentUser;
    if (checkoutMode === 'gift' && !targetUser) {
      setErrorMsg(t.selectRecipientLabel);
      return;
    }
    if (!isAdmin && currentBalance < selectedCatalogItem.priceStars) {
      setErrorMsg(t.starsOnlyAdminHint);
      return;
    }

    setSubmitting(true);
    try {
      const purchased = await buyOrGiftNft({
        sender: currentUser,
        isSenderAdmin: isAdmin,
        recipient: targetUser!,
        item: selectedCatalogItem,
        message: giftNote,
        isAnonymous: checkoutMode === 'gift' ? giftAnonymous : false,
        chatId: initialChatContext?.chatId,
        chatType: initialChatContext?.chatType,
      });
      setSuccessMsg(checkoutMode === 'gift' ? t.nftGiftSuccess : t.nftBuySuccess);
      const boughtItem = selectedCatalogItem;
      const boughtMode = checkoutMode;
      setSelectedCatalogItem(null);
      setGiftNote('');
      if (boughtMode === 'self') {
        await loadCollection();
        onUnboxGift?.({
          title: getLocalizedCatalogTitle(boughtItem, lang),
          emoji: boughtItem.emoji,
          rarity: boughtItem.rarity,
          backdrop: boughtItem.backdrop,
          priceStars: boughtItem.priceStars,
          serialNumber: purchased.serialNumber,
          gift: purchased,
        });
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendStarsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg('');
    setSuccessMsg('');
    if (!recipient) {
      setErrorMsg(t.selectRecipientLabel);
      return;
    }
    const cleanAmt = Math.floor(Number(starsAmount));
    if (!Number.isFinite(cleanAmt) || cleanAmt < 1) return;

    setSubmitting(true);
    try {
      await sendStarsToUser({
        sender: currentUser,
        isSenderAdmin: isAdmin,
        recipient,
        amount: cleanAmt,
        note: starsNote,
        postToChat: postStarsInChat,
      });
      setSuccessMsg(t.sendStarsSuccess);
      setStarsNote('');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransferNftSubmit = async () => {
    if (!transferTargetGift || !recipient || submitting) return;
    setErrorMsg('');
    setSuccessMsg('');
    setSubmitting(true);
    try {
      await transferNftGift({
        owner: currentUser,
        recipient,
        gift: transferTargetGift,
        message: transferNote,
      });
      setMyGifts((prev) => prev.filter((g) => g.id !== transferTargetGift.id));
      setTransferTargetGift(null);
      setTransferNote('');
      setSuccessMsg(t.nftTransferSuccess);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setSubmitting(false);
    }
  };

  const handleTogglePin = async (gift: OwnedNftGift) => {
    try {
      const nextPinned = await togglePinNftGift(currentUser, gift);
      setMyGifts((prev) =>
        prev.map((g) =>
          g.id === gift.id
            ? { ...g, isPinnedOnProfile: nextPinned }
            : nextPinned
            ? { ...g, isPinnedOnProfile: false }
            : g
        )
      );
      onProfileUpdated?.({
        featuredGiftEmoji: nextPinned ? gift.emoji : '',
        featuredGiftTitle: nextPinned ? gift.title : '',
      });
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : t.errUnexpected);
    }
  };

  const handleListForSaleSubmit = async () => {
    if (!sellTargetGift || submitting) return;
    const price = Math.max(1, Math.floor(Number(sellPriceInput) || 0));
    setSubmitting(true);
    setErrorMsg('');
    try {
      await listNftForSale(sellTargetGift.id, price);
      setMyGifts((prev) =>
        prev.map((g) =>
          g.id === sellTargetGift.id
            ? { ...g, isListedForSale: true, listingPriceStars: price }
            : g
        )
      );
      setSellTargetGift(null);
      setSuccessMsg(t.listedForSaleBadge);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelistFromSale = async (gift: OwnedNftGift) => {
    if (submitting) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      await delistNftFromSale(gift.id);
      setMyGifts((prev) =>
        prev.map((g) =>
          g.id === gift.id
            ? { ...g, isListedForSale: false, listingPriceStars: 0 }
            : g
        )
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setSubmitting(false);
    }
  };

  const handleBuyP2PGift = async (gift: OwnedNftGift) => {
    if (submitting) return;
    setErrorMsg('');
    setSuccessMsg('');
    setSubmitting(true);
    try {
      const bought = await buyListedNft({
        buyer: currentUser,
        isBuyerAdmin: isAdmin,
        gift,
      });
      setP2pListings((prev) => prev.filter((item) => item.id !== gift.id));
      setSuccessMsg(t.p2pBuySuccess);
      const cat = getCatalogItemById(bought.catalogId);
      onUnboxGift?.({
        title: cat ? getLocalizedCatalogTitle(cat, lang) : bought.title,
        emoji: bought.emoji,
        rarity: cat?.rarity ?? bought.rarity,
        backdrop: cat?.backdrop ?? bought.backdrop,
        priceStars: gift.listingPriceStars,
        serialNumber: bought.serialNumber,
        senderName: bought.senderName,
        gift: bought,
      });
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSyncProfileTheme = async (backdropId: string) => {
    try {
      await setProfileThemeBackdrop(currentUser.uid, backdropId);
      onProfileUpdated?.({ profileThemeBackdrop: backdropId });
      setSuccessMsg(t.profileThemeSyncedBadge);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : t.errUnexpected);
    }
  };

  const handleUpgradeGift = async (gift: OwnedNftGift) => {
    if (submitting || upgradingGiftId) return;
    setErrorMsg('');
    setSuccessMsg('');
    setUpgradingGiftId(gift.id);
    try {
      const upgraded = await upgradeOwnedNft({
        owner: currentUser,
        isOwnerAdmin: isAdmin,
        gift,
      });
      setMyGifts((prev) => prev.map((g) => (g.id === gift.id ? upgraded : g)));
      setSuccessMsg(t.upgradeSuccessTitle);
      const cat = getCatalogItemById(upgraded.catalogId);
      onUnboxGift?.({
        title: cat ? getLocalizedCatalogTitle(cat, lang) : upgraded.title,
        emoji: upgraded.emoji,
        rarity: upgraded.rarity,
        backdrop: upgraded.backdrop,
        priceStars: upgraded.priceStars,
        serialNumber: upgraded.serialNumber,
        senderName: t.upgradeSuccessTitle,
        gift: upgraded,
        subtitle: `+${upgraded.upgradeLevel || 1} · ${getRarityLabel(upgraded.rarity)}`,
      });
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setUpgradingGiftId('');
    }
  };

  const handleCreateAuctionSubmit = async () => {
    if (!auctionTargetGift || submitting) return;
    setErrorMsg('');
    setSuccessMsg('');
    setSubmitting(true);
    try {
      const created = await createNftAuction({
        owner: currentUser,
        gift: auctionTargetGift,
        startPriceStars: auctionStartPrice,
        durationMinutes: auctionDurationMins,
      });
      setMyGifts((prev) =>
        prev.map((g) =>
          g.id === auctionTargetGift.id ? { ...g, inAuctionId: created.id } : g
        )
      );
      setAuctionTargetGift(null);
      setTab('auctions');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePlaceBid = async (auc: NftAuction) => {
    if (submitting) return;
    const minReq = auc.bidCount === 0 ? auc.startPriceStars : auc.highestBidStars + 1;
    const bidVal = Math.floor(auctionBidInputs[auc.id] ?? minReq);
    setErrorMsg('');
    setSuccessMsg('');
    setSubmitting(true);
    try {
      const updated = await placeNftAuctionBid({
        auction: auc,
        bidder: currentUser,
        isBidderAdmin: isAdmin,
        bidAmount: bidVal,
      });
      setAuctions((prev) => prev.map((item) => (item.id === auc.id ? updated : item)));
      setSuccessMsg(t.auctionBidSuccess);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSettleAuction = async (auc: NftAuction) => {
    if (submitting) return;
    setErrorMsg('');
    setSuccessMsg('');
    setSubmitting(true);
    try {
      const updated = await settleNftAuction({ auction: auc });
      setAuctions((prev) => prev.map((item) => (item.id === auc.id ? updated : item)));
      setSuccessMsg(t.auctionSettleSuccess);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelAuction = async (auc: NftAuction) => {
    if (submitting) return;
    setErrorMsg('');
    setSuccessMsg('');
    setSubmitting(true);
    try {
      const updated = await cancelNftAuction({ auction: auc });
      setAuctions((prev) => prev.map((item) => (item.id === auc.id ? updated : item)));
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : t.errUnexpected);
    } finally {
      setSubmitting(false);
    }
  };

  const formatCountdown = (msLeft: number): string => {
    if (msLeft <= 0) return '00:00';
    const totalSec = Math.floor(msLeft / 1000);
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
  };

  const renderRecipientPicker = () => (
    <div className="space-y-2.5">
      <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
        {t.selectRecipientLabel}
      </div>

      {recipient ? (
        <div className="p-2.5 rounded-2xl bg-[var(--tg-accent-soft)] border border-[var(--tg-accent)]/30 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Avatar
              src={recipient.avatarUrl}
              name={recipient.displayName}
              size="sm"
              isPremium={recipient.isPremiumDemo}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1 text-xs font-bold text-slate-900 dark:text-white">
                <span className="truncate">{recipient.displayName}</span>
                {recipient.isVerified && <VerifiedBadge size={13} />}
              </div>
              <div className="text-[11px] text-[var(--tg-accent)] font-latin" dir="ltr">
                @{recipient.username}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setRecipient(null)}
            className="w-7 h-7 rounded-full hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center text-slate-500 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-3" />
              <input
                type="text"
                value={recipientSearch}
                onChange={(e) => setRecipientSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleExactPeerSearch();
                  }
                }}
                placeholder={t.searchRecipientPlaceholder}
                className="w-full h-9 ps-8 pe-3 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-xs text-slate-900 dark:text-white focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => void handleExactPeerSearch()}
              disabled={searchingPeer || !recipientSearch.trim()}
              className="px-3 h-9 rounded-xl bg-[var(--tg-accent)] disabled:opacity-50 text-white text-xs font-medium cursor-pointer shrink-0"
            >
              {searchingPeer ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : t.searchBtn}
            </button>
          </div>

          {candidatePeers.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {candidatePeers.slice(0, 10).map((peer) => (
                <button
                  key={peer.uid}
                  type="button"
                  onClick={() => setRecipient(peer)}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#242F3D] hover:bg-[var(--tg-accent-soft)] flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                >
                  <Avatar src={peer.avatarUrl} name={peer.displayName} size="xs" />
                  <span className="text-xs font-medium text-slate-800 dark:text-slate-200 max-w-[110px] truncate">
                    {peer.displayName}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            className="relative w-full max-w-2xl bg-white dark:bg-[#17212B] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden z-10 max-h-[92vh] flex flex-col"
          >
            {/* Gold Stars Wallet Header */}
            <div className="relative overflow-hidden px-5 py-4 bg-gradient-to-br from-amber-500 via-orange-500 to-amber-600 dark:from-[#1F2D3D] dark:via-[#233245] dark:to-[#17212B] text-white flex items-center justify-between gap-3 shrink-0">
              {/* Subtle animated starlight shimmer & twinkling sparks */}
              <div
                aria-hidden="true"
                className="cg-foil-sweep pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-white/15 to-transparent"
              />
              <span
                aria-hidden="true"
                className="cg-twinkle-1 pointer-events-none absolute top-2 start-16 text-xs text-amber-200"
              >
                ✦
              </span>
              <span
                aria-hidden="true"
                className="cg-twinkle-2 pointer-events-none absolute bottom-2 end-20 text-[11px] text-amber-100"
              >
                ✦
              </span>
              <span
                aria-hidden="true"
                className="cg-twinkle-3 pointer-events-none absolute top-2.5 end-14 text-[9px] text-white/80"
              >
                ✦
              </span>

              <div className="relative z-10 flex items-center gap-3 min-w-0">
                <div className="relative w-11 h-11 rounded-2xl bg-white/15 backdrop-blur-xs flex items-center justify-center shadow-inner shrink-0 overflow-hidden">
                  <span
                    aria-hidden="true"
                    className="cg-conic-spin pointer-events-none absolute -inset-3 bg-[conic-gradient(from_0deg,transparent_0deg,rgba(255,255,255,0.28)_60deg,transparent_140deg)]"
                  />
                  <StarEmblem size={28} className="relative z-10" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold truncate">{t.starsTitle}</h2>
                  <div className="flex items-center gap-2 text-xs text-white/90 mt-0.5">
                    <span>{t.starsBalanceLabel}:</span>
                    {isAdmin ? (
                      <motion.span
                        initial={{ scale: 0.9, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/25 border border-amber-300/40 font-bold text-amber-100"
                      >
                        <InfinityIcon className="w-3.5 h-3.5" />
                        <span>{t.starsUnlimitedBadge}</span>
                      </motion.span>
                    ) : (
                      <motion.span
                        key={currentBalance}
                        initial={{ scale: 1.18, color: '#FFF7D6' }}
                        animate={{ scale: 1, color: '#FEF3C7' }}
                        transition={{ type: 'spring', stiffness: 360, damping: 22 }}
                        className="inline-flex items-center gap-1 font-mono-nums font-bold text-sm text-amber-100"
                      >
                        <StarEmblem size={14} />
                        <span>{currentBalance.toLocaleString(locale)}</span>
                      </motion.span>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t.close}
                className="relative z-10 w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!isAdmin && (
              <div className="px-4 py-2 bg-amber-50/90 dark:bg-amber-500/10 border-b border-amber-200/70 dark:border-amber-500/20 text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-2 shrink-0">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>{t.starsOnlyAdminHint}</span>
              </div>
            )}

            {/* Navigation Tabs */}
            <div className="px-4 pt-2.5 flex items-center gap-1.5 border-b border-slate-200 dark:border-slate-800 overflow-x-auto shrink-0">
              <StoreTabBtn
                active={tab === 'market'}
                onClick={() => {
                  setTab('market');
                  setErrorMsg('');
                  setSuccessMsg('');
                }}
                icon={<ShoppingBag className="w-4 h-4" />}
                label={t.starsTabMarket}
              />
              <StoreTabBtn
                active={tab === 'p2p'}
                onClick={() => {
                  setTab('p2p');
                  setErrorMsg('');
                  setSuccessMsg('');
                }}
                icon={<Store className="w-4 h-4" />}
                label={t.starsTabP2P}
              />
              <StoreTabBtn
                active={tab === 'auctions'}
                onClick={() => {
                  setTab('auctions');
                  setErrorMsg('');
                  setSuccessMsg('');
                }}
                icon={<Gavel className="w-4 h-4" />}
                label={t.starsTabAuctions}
              />
              <StoreTabBtn
                active={tab === 'collection'}
                onClick={() => {
                  setTab('collection');
                  setErrorMsg('');
                  setSuccessMsg('');
                }}
                icon={<Gift className="w-4 h-4" />}
                label={t.starsTabCollection}
              />
              <StoreTabBtn
                active={tab === 'sendStars'}
                onClick={() => {
                  setTab('sendStars');
                  setErrorMsg('');
                  setSuccessMsg('');
                }}
                icon={<Send className="w-4 h-4" />}
                label={t.starsTabSend}
              />
              <StoreTabBtn
                active={tab === 'history'}
                onClick={() => {
                  setTab('history');
                  setErrorMsg('');
                  setSuccessMsg('');
                }}
                icon={<History className="w-4 h-4" />}
                label={t.starsTabHistory}
              />
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {errorMsg && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 text-xs text-rose-600 dark:text-rose-400"
                >
                  {errorMsg}
                </motion.div>
              )}
              {successMsg && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.94, y: -6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                  className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-2"
                >
                  <Check className="w-4 h-4 shrink-0" />
                  <span>{successMsg}</span>
                </motion.div>
              )}

              {/* TAB 1: NFT MARKETPLACE */}
              {tab === 'market' && (
                <>
                  {selectedCatalogItem ? (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.97, y: 8 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      transition={{ type: 'spring', stiffness: 340, damping: 25 }}
                      className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200 dark:border-slate-800 space-y-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3.5">
                          <NftArtwork
                            emoji={selectedCatalogItem.emoji}
                            backdrop={selectedCatalogItem.backdrop}
                            rarity={selectedCatalogItem.rarity}
                            size="lg"
                          />
                          <div>
                            <div className="text-base font-bold text-slate-900 dark:text-white">
                              {getLocalizedCatalogTitle(selectedCatalogItem, lang)}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-[#7F91A4] mt-0.5">
                              {getLocalizedCatalogTagline(selectedCatalogItem, lang)}
                            </div>
                            <div className="mt-1.5 flex items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                  getRarityBadgeStyle(selectedCatalogItem.rarity).bg
                                } ${getRarityBadgeStyle(selectedCatalogItem.rarity).text} ${
                                  getRarityBadgeStyle(selectedCatalogItem.rarity).border
                                }`}
                              >
                                {getRarityLabel(selectedCatalogItem.rarity)}
                              </span>
                              <span className="inline-flex items-center gap-1 text-xs font-mono-nums font-bold text-amber-500">
                                <StarEmblem size={14} />
                                {isAdmin ? t.freeForAdminBadge : selectedCatalogItem.priceStars}
                              </span>
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedCatalogItem(null)}
                          className="w-8 h-8 rounded-full hover:bg-slate-200 dark:hover:bg-[#242F3D] flex items-center justify-center text-slate-400 cursor-pointer shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Buy for Self vs Gift to User */}
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setCheckoutMode('self')}
                          className={`min-h-[44px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                            checkoutMode === 'self'
                              ? 'bg-[var(--tg-accent)] text-white'
                              : 'bg-white dark:bg-[#1F2C3A] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <UserCheck className="w-4 h-4" />
                          <span>{t.buyForSelfBtn}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setCheckoutMode('gift')}
                          className={`min-h-[44px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                            checkoutMode === 'gift'
                              ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white'
                              : 'bg-white dark:bg-[#1F2C3A] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <Gift className="w-4 h-4" />
                          <span>{t.giftToFriendBtn}</span>
                        </button>
                      </div>

                      {checkoutMode === 'gift' && (
                        <div className="space-y-3">
                          {renderRecipientPicker()}

                          <input
                            type="text"
                            maxLength={200}
                            value={giftNote}
                            onChange={(e) => setGiftNote(e.target.value)}
                            placeholder={t.giftNotePlaceholder}
                            className="w-full h-10 px-3.5 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none"
                          />

                          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={giftAnonymous}
                              onChange={(e) => setGiftAnonymous(e.target.checked)}
                              className="w-4 h-4 rounded accent-[var(--tg-accent)]"
                            />
                            <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                            <span>{t.hideSenderAnonToggle}</span>
                          </label>
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={
                          submitting ||
                          (checkoutMode === 'gift' && !recipient) ||
                          (!isAdmin && currentBalance < selectedCatalogItem.priceStars)
                        }
                        onClick={handleBuyOrGiftSubmit}
                        className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-105 disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer shadow-md"
                      >
                        {submitting ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <>
                            <StarEmblem size={16} />
                            <span>
                              {checkoutMode === 'gift' ? t.confirmGiftBtn : t.confirmBuyBtn}
                              {!isAdmin && ` (${selectedCatalogItem.priceStars} ★)`}
                            </span>
                          </>
                        )}
                      </button>
                    </motion.div>
                  ) : (
                    <>
                      {/* Rarity Filters */}
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                        {(['all', 'common', 'rare', 'epic', 'legendary', 'mythic'] as const).map(
                          (r) => (
                            <button
                              key={r}
                              type="button"
                              onClick={() => setRarityFilter(r)}
                              className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                                rarityFilter === r
                                  ? 'bg-[var(--tg-accent)] text-white'
                                  : 'bg-slate-100 dark:bg-[#242F3D] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#2C394A]'
                              }`}
                            >
                              {r === 'all' ? t.rarityAll : getRarityLabel(r)}
                            </button>
                          )
                        )}
                      </div>

                      {/* Catalog Grid */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {filteredCatalog.map((item, idx) => {
                          const rStyle = getRarityBadgeStyle(item.rarity);
                          const canAfford = isAdmin || currentBalance >= item.priceStars;
                          const isMythicCard = item.rarity === 'mythic';
                          return (
                            <motion.button
                              key={item.id}
                              type="button"
                              initial={{ opacity: 0, y: 12, scale: 0.96 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              whileHover={{ y: -5, scale: 1.03 }}
                              whileTap={{ scale: 0.96 }}
                              transition={{
                                type: 'spring',
                                stiffness: 380,
                                damping: 22,
                                delay: Math.min(idx * 0.03, 0.25),
                              }}
                              onClick={() => {
                                setSelectedCatalogItem(item);
                                setErrorMsg('');
                                setSuccessMsg('');
                              }}
                              className={`group relative overflow-hidden p-3 rounded-2xl border ${
                                isMythicCard
                                  ? 'border-cyan-400/55 bg-gradient-to-b from-cyan-500/10 via-slate-50/80 to-violet-500/10 dark:from-cyan-500/12 dark:via-[#1F2C3A] dark:to-violet-500/12'
                                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#1F2C3A]'
                              } hover:border-[var(--tg-accent)]/60 hover:shadow-lg transition-colors flex flex-col items-center text-center cursor-pointer`}
                            >
                              <NftArtwork
                                emoji={item.emoji}
                                backdrop={item.backdrop}
                                rarity={item.rarity}
                                size="md"
                                className="group-hover:scale-105 transition-transform"
                              />
                              <div className="mt-2.5 text-xs font-bold text-slate-900 dark:text-white line-clamp-1">
                                {getLocalizedCatalogTitle(item, lang)}
                              </div>
                              <span
                                className={`mt-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${rStyle.bg} ${rStyle.text} ${rStyle.border}`}
                              >
                                {getRarityLabel(item.rarity)}
                              </span>
                              <div
                                className={`mt-2 px-2.5 py-1 rounded-xl text-xs font-mono-nums font-bold inline-flex items-center gap-1 ${
                                  canAfford
                                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                                    : 'bg-slate-200/70 dark:bg-slate-800 text-slate-400'
                                }`}
                              >
                                <StarEmblem size={13} />
                                <span>{isAdmin ? `${item.priceStars} (∞)` : item.priceStars}</span>
                              </div>
                            </motion.button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </>
              )}

              {/* TAB 1.5: P2P NFT MARKETPLACE */}
              {tab === 'p2p' && (
                <>
                  {loadingP2P ? (
                    <div className="py-12 flex justify-center">
                      <Loader2 className="w-6 h-6 animate-spin text-[var(--tg-accent)]" />
                    </div>
                  ) : p2pListings.length === 0 ? (
                    <div className="py-12 text-center space-y-3">
                      <div className="w-12 h-12 rounded-2xl bg-sky-500/12 text-sky-500 flex items-center justify-center mx-auto">
                        <Store className="w-6 h-6" />
                      </div>
                      <p className="text-xs text-slate-500 dark:text-[#7F91A4]">{t.noP2PListingsYet}</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {p2pListings.map((gift) => {
                        const cat = getCatalogItemById(gift.catalogId);
                        const title = cat ? getLocalizedCatalogTitle(cat, lang) : gift.title;
                        const isUpgraded = (gift.upgradeLevel || 0) > 0;
                        const effectiveRarity = isUpgraded ? gift.rarity : (cat?.rarity ?? gift.rarity);
                        const effectiveBackdrop = isUpgraded ? gift.backdrop : (cat?.backdrop ?? gift.backdrop);
                        const rStyle = getRarityBadgeStyle(effectiveRarity);
                        const isMine = gift.ownerId === currentUser.uid;
                        const price = gift.listingPriceStars || gift.priceStars;
                        const canAfford = isAdmin || currentBalance >= price;
                        return (
                          <div
                            key={gift.id}
                            className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#1F2C3A] flex flex-col justify-between gap-3"
                          >
                            <div className="flex items-start gap-3">
                              <NftArtwork
                                emoji={gift.emoji}
                                backdrop={effectiveBackdrop}
                                rarity={effectiveRarity}
                                serialNumber={gift.serialNumber}
                                upgradeLevel={gift.upgradeLevel}
                                size="sm"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  {title}
                                </div>
                                <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${rStyle.bg} ${rStyle.text} ${rStyle.border}`}>
                                    {getRarityLabel(effectiveRarity)}
                                  </span>
                                  <span className="text-[10px] font-mono-nums text-slate-500">
                                    #{gift.serialNumber}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {isMine ? (
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => void handleDelistFromSale(gift)}
                                className="w-full min-h-[40px] rounded-xl bg-rose-500/12 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-bold cursor-pointer"
                              >
                                {t.delistFromSaleBtn} ({price} ⭐)
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={submitting || !canAfford}
                                onClick={() => void handleBuyP2PGift(gift)}
                                className="w-full min-h-[40px] rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-105 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                              >
                                <StarEmblem size={13} />
                                <span>
                                  {t.buyFromUserBtn} ({price})
                                </span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}

              {/* TAB 1.75: TIMED NFT AUCTIONS */}
              {tab === 'auctions' && (
                <>
                  {loadingAuctions ? (
                    <div className="py-12 flex justify-center">
                      <Loader2 className="w-6 h-6 animate-spin text-[var(--tg-accent)]" />
                    </div>
                  ) : auctions.length === 0 ? (
                    <div className="py-12 text-center space-y-3">
                      <div className="w-12 h-12 rounded-2xl bg-amber-500/12 text-amber-500 flex items-center justify-center mx-auto">
                        <Gavel className="w-6 h-6" />
                      </div>
                      <p className="text-xs text-slate-500 dark:text-[#7F91A4]">
                        {t.auctionNoActive}
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {auctions.map((auc) => {
                        const cat = getCatalogItemById(auc.catalogId);
                        const title = cat ? getLocalizedCatalogTitle(cat, lang) : auc.title;
                        const rStyle = getRarityBadgeStyle(auc.rarity);
                        const endsMs = auc.endsAt?.toMillis() || 0;
                        const msLeft = Math.max(0, endsMs - nowTick);
                        const isEnded = auc.status !== 'active' || msLeft <= 0;
                        const minBid =
                          auc.bidCount === 0
                            ? auc.startPriceStars
                            : auc.highestBidStars + 1;
                        const inputVal = auctionBidInputs[auc.id] ?? minBid;
                        const isSeller = auc.sellerId === currentUser.uid;
                        const isHighestBidder = auc.highestBidderId === currentUser.uid;

                        return (
                          <div
                            key={auc.id}
                            className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#1F2C3A] flex flex-col justify-between gap-3"
                          >
                            <div className="flex items-start gap-3">
                              <NftArtwork
                                emoji={auc.emoji}
                                backdrop={auc.backdrop}
                                rarity={auc.rarity}
                                serialNumber={auc.serialNumber}
                                upgradeLevel={auc.upgradeLevel}
                                size="sm"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  {title} #{auc.serialNumber}
                                </div>
                                <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${rStyle.bg} ${rStyle.text} ${rStyle.border}`}
                                  >
                                    {getRarityLabel(auc.rarity)}
                                  </span>
                                  {auc.status === 'active' ? (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-mono-nums font-bold text-amber-600 dark:text-amber-300">
                                      <Clock className="w-3 h-3" />
                                      {msLeft > 0 ? formatCountdown(msLeft) : t.auctionEndedBadge}
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-bold text-slate-400">
                                      {auc.status === 'settled'
                                        ? t.auctionSettledBadge
                                        : t.auctionCancelledBadge}
                                    </span>
                                  )}
                                </div>
                                <div className="mt-1 text-[11px] text-slate-500 dark:text-[#7F91A4] truncate">
                                  {t.p2pSellerLabel} {auc.sellerName}
                                </div>
                              </div>
                            </div>

                            <div className="p-2.5 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200/70 dark:border-slate-800 flex items-center justify-between text-[11px]">
                              <div>
                                <div className="text-slate-400">
                                  {auc.bidCount > 0 ? t.auctionHighestBidLabel : t.auctionStartBidLabel}
                                </div>
                                <div className="font-mono-nums font-bold text-amber-500 flex items-center gap-1">
                                  <StarEmblem size={12} />
                                  <span>
                                    {auc.bidCount > 0 ? auc.highestBidStars : auc.startPriceStars}
                                  </span>
                                </div>
                              </div>
                              <div className="text-end">
                                <div className="font-mono-nums font-semibold text-slate-700 dark:text-slate-200">
                                  {auc.bidCount} {t.auctionBidsCountLabel}
                                </div>
                                {auc.highestBidderName && (
                                  <div className="text-[10px] text-[var(--tg-accent)] truncate max-w-[110px]">
                                    {auc.highestBidderName}
                                  </div>
                                )}
                              </div>
                            </div>

                            {auc.status === 'active' && (
                              <div className="space-y-2">
                                {!isEnded && !isSeller && (
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="number"
                                      min={minBid}
                                      max={10000000}
                                      dir="ltr"
                                      value={inputVal}
                                      onChange={(e) =>
                                        setAuctionBidInputs((prev) => ({
                                          ...prev,
                                          [auc.id]: Number(e.target.value),
                                        }))
                                      }
                                      className="w-24 h-10 px-2.5 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-xs font-mono-nums font-bold text-slate-900 dark:text-white focus:outline-none"
                                    />
                                    <button
                                      type="button"
                                      disabled={
                                        submitting ||
                                        inputVal < minBid ||
                                        (!isAdmin &&
                                          currentBalance <
                                            (isHighestBidder && auc.escrowFunded
                                              ? inputVal - auc.highestBidStars
                                              : inputVal))
                                      }
                                      onClick={() => void handlePlaceBid(auc)}
                                      className="flex-1 min-h-[40px] rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-105 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                                    >
                                      <Gavel className="w-3.5 h-3.5" />
                                      <span>{t.auctionPlaceBidBtn}</span>
                                    </button>
                                  </div>
                                )}

                                {auc.bidCount > 0 &&
                                  (isAdmin || isSeller || (isEnded && isHighestBidder)) && (
                                    <button
                                      type="button"
                                      disabled={submitting}
                                      onClick={() => void handleSettleAuction(auc)}
                                      className="w-full min-h-[40px] rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                      <span>{t.auctionSettleBtn}</span>
                                    </button>
                                  )}

                                {auc.bidCount === 0 && (isAdmin || isSeller) && (
                                  <button
                                    type="button"
                                    disabled={submitting}
                                    onClick={() => void handleCancelAuction(auc)}
                                    className="w-full min-h-[38px] rounded-xl bg-rose-500/12 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-bold cursor-pointer"
                                  >
                                    {t.auctionCancelBtn}
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}

              {/* TAB 2: MY NFT COLLECTION */}
              {tab === 'collection' && (
                <>
                  {auctionTargetGift && (
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-amber-400/40 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <Gavel className="w-4 h-4 text-amber-500" />
                          <span>
                            {t.startAuctionBtn}: {auctionTargetGift.title} #{auctionTargetGift.serialNumber}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setAuctionTargetGift(null)}
                          className="w-7 h-7 rounded-full hover:bg-slate-200 dark:hover:bg-[#242F3D] flex items-center justify-center text-slate-400 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">
                            {t.auctionStartPriceLabel}
                          </label>
                          <input
                            type="number"
                            min={5}
                            max={1000000}
                            dir="ltr"
                            value={auctionStartPrice || ''}
                            onChange={(e) => setAuctionStartPrice(Number(e.target.value))}
                            className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-xs font-mono-nums font-bold text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">
                            {t.auctionDurationLabel}
                          </label>
                          <select
                            value={auctionDurationMins}
                            onChange={(e) => setAuctionDurationMins(Number(e.target.value))}
                            className="w-full h-10 px-2.5 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                          >
                            <option value={15}>15m</option>
                            <option value={60}>1h</option>
                            <option value={360}>6h</option>
                            <option value={1440}>24h</option>
                          </select>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={submitting || auctionStartPrice < 5}
                        onClick={() => void handleCreateAuctionSubmit()}
                        className="w-full min-h-[42px] rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {submitting ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Gavel className="w-4 h-4" />
                        )}
                        <span>{t.auctionConfirmCreateBtn}</span>
                      </button>
                    </div>
                  )}
                  {sellTargetGift && (
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-amber-400/40 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          {t.listForSaleBtn}: {sellTargetGift.title} #{sellTargetGift.serialNumber}
                        </div>
                        <button
                          type="button"
                          onClick={() => setSellTargetGift(null)}
                          className="w-7 h-7 rounded-full hover:bg-slate-200 dark:hover:bg-[#242F3D] flex items-center justify-center text-slate-400 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      <input
                        type="number"
                        min={1}
                        max={1000000}
                        dir="ltr"
                        value={sellPriceInput || ''}
                        onChange={(e) => setSellPriceInput(Number(e.target.value))}
                        placeholder={t.listingPricePlaceholder}
                        className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-xs font-mono-nums font-bold text-slate-900 dark:text-white focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={submitting || !sellPriceInput || sellPriceInput < 1}
                        onClick={() => void handleListForSaleSubmit()}
                        className="w-full min-h-[40px] rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Tag className="w-4 h-4" />}
                        <span>{t.listForSaleBtn}</span>
                      </button>
                    </div>
                  )}

                  {transferTargetGift && (
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200 dark:border-slate-800 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <NftArtwork
                            emoji={transferTargetGift.emoji}
                            backdrop={
                              getCatalogItemById(transferTargetGift.catalogId)?.backdrop ??
                              transferTargetGift.backdrop
                            }
                            rarity={
                              getCatalogItemById(transferTargetGift.catalogId)?.rarity ??
                              transferTargetGift.rarity
                            }
                            serialNumber={transferTargetGift.serialNumber}
                            size="xs"
                          />
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            {getCatalogItemById(transferTargetGift.catalogId)
                              ? getLocalizedCatalogTitle(
                                  getCatalogItemById(transferTargetGift.catalogId)!,
                                  lang
                                )
                              : transferTargetGift.title}{' '}
                            #{transferTargetGift.serialNumber}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setTransferTargetGift(null)}
                          className="w-7 h-7 rounded-full hover:bg-slate-200 dark:hover:bg-[#242F3D] flex items-center justify-center text-slate-400 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      {renderRecipientPicker()}
                      <input
                        type="text"
                        maxLength={200}
                        value={transferNote}
                        onChange={(e) => setTransferNote(e.target.value)}
                        placeholder={t.giftNotePlaceholder}
                        className="w-full h-9 px-3 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={submitting || !recipient}
                        onClick={handleTransferNftSubmit}
                        className="w-full min-h-[42px] rounded-xl bg-[var(--tg-accent)] hover:bg-[var(--tg-accent-hover)] disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        {submitting ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <span>{t.confirmTransferBtn}</span>
                        )}
                      </button>
                    </div>
                  )}

                  {loadingGifts ? (
                    <div className="py-12 flex justify-center">
                      <Loader2 className="w-6 h-6 animate-spin text-[var(--tg-accent)]" />
                    </div>
                  ) : myGifts.length === 0 ? (
                    <div className="py-12 text-center space-y-3">
                      <div className="w-12 h-12 rounded-2xl bg-amber-500/12 text-amber-500 flex items-center justify-center mx-auto">
                        <Gift className="w-6 h-6" />
                      </div>
                      <p className="text-xs text-slate-500 dark:text-[#7F91A4]">{t.noNftsYet}</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {myGifts.map((gift, idx) => {
                        const cat = getCatalogItemById(gift.catalogId);
                        const title = cat
                          ? getLocalizedCatalogTitle(cat, lang)
                          : gift.title;
                        const isUpgraded = (gift.upgradeLevel || 0) > 0;
                        const effectiveRarity = isUpgraded
                          ? gift.rarity
                          : cat?.rarity ?? gift.rarity;
                        const effectiveBackdrop = isUpgraded
                          ? gift.backdrop
                          : cat?.backdrop ?? gift.backdrop;
                        const isThemeSynced = currentUser.profileThemeBackdrop === effectiveBackdrop;
                        const upgradeCost = getUpgradeCostStars(
                          effectiveRarity,
                          gift.upgradeLevel || 0
                        );
                        const nextRarity = getNextUpgradeRarity(effectiveRarity);
                        const inAuction = Boolean(gift.inAuctionId);
                        return (
                          <motion.div
                            key={gift.id}
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            whileHover={{ y: -3, scale: 1.01 }}
                            transition={{
                              type: 'spring',
                              stiffness: 360,
                              damping: 23,
                              delay: Math.min(idx * 0.04, 0.25),
                            }}
                            className={`p-3.5 rounded-2xl border ${
                              effectiveRarity === 'mythic'
                                ? 'border-cyan-400/50 bg-gradient-to-b from-cyan-500/8 via-slate-50/80 to-violet-500/8 dark:from-cyan-500/10 dark:via-[#1F2C3A] dark:to-violet-500/10'
                                : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#1F2C3A]'
                            } flex flex-col justify-between gap-2.5 hover:border-amber-400/50 transition-colors`}
                          >
                            <div
                              onClick={() =>
                                onUnboxGift?.({
                                  title,
                                  emoji: gift.emoji,
                                  rarity: effectiveRarity,
                                  backdrop: effectiveBackdrop,
                                  priceStars: gift.priceStars,
                                  serialNumber: gift.serialNumber,
                                  senderName: gift.isAnonymous ? t.anonymousSenderLabel : gift.senderName,
                                  note: gift.message,
                                  gift,
                                })
                              }
                              className="flex items-start gap-3 cursor-pointer"
                            >
                              <NftArtwork
                                emoji={gift.emoji}
                                backdrop={effectiveBackdrop}
                                rarity={effectiveRarity}
                                serialNumber={gift.serialNumber}
                                upgradeLevel={gift.upgradeLevel}
                                size="sm"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                    {title}
                                  </span>
                                  {gift.isPinnedOnProfile && (
                                    <span className="px-1.5 py-0.5 rounded-full bg-[var(--tg-accent-soft)] text-[var(--tg-accent)] text-[10px] font-semibold shrink-0">
                                      {t.pinnedOnProfileBadge}
                                    </span>
                                  )}
                                  {gift.isListedForSale && (
                                    <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-300 text-[10px] font-semibold shrink-0">
                                      {gift.listingPriceStars} ⭐
                                    </span>
                                  )}
                                  {inAuction && (
                                    <span className="px-1.5 py-0.5 rounded-full bg-orange-500/20 text-orange-600 dark:text-orange-300 text-[10px] font-semibold shrink-0">
                                      {t.auctionInProgressBadge}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-[#7F91A4] mt-0.5">
                                  {t.fromLabel}{' '}
                                  {gift.isAnonymous ? t.anonymousSenderLabel : gift.senderName}
                                </div>
                                {gift.message && (
                                  <p className="text-[11px] text-slate-700 dark:text-slate-200 mt-1 line-clamp-2 italic">
                                    "{gift.message}"
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-1.5">
                              <button
                                type="button"
                                disabled={inAuction}
                                onClick={() => handleTogglePin(gift)}
                                className={`min-h-[38px] px-2 rounded-xl text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 transition-colors ${
                                  gift.isPinnedOnProfile
                                    ? 'bg-[var(--tg-accent)] text-white'
                                    : 'bg-white dark:bg-[#17212B] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                                }`}
                              >
                                {gift.isPinnedOnProfile ? (
                                  <>
                                    <PinOff className="w-3.5 h-3.5" />
                                    <span className="truncate">{t.unpinFromProfileBtn}</span>
                                  </>
                                ) : (
                                  <>
                                    <Pin className="w-3.5 h-3.5" />
                                    <span className="truncate">{t.pinOnProfileBtn}</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={inAuction}
                                onClick={() => {
                                  setTransferTargetGift(gift);
                                  setSellTargetGift(null);
                                  setAuctionTargetGift(null);
                                  setErrorMsg('');
                                  setSuccessMsg('');
                                }}
                                className="min-h-[38px] px-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-45 text-amber-600 dark:text-amber-300 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <Send className="w-3.5 h-3.5" />
                                <span className="truncate">{t.transferNftBtn}</span>
                              </button>
                              <button
                                type="button"
                                disabled={inAuction}
                                onClick={() =>
                                  gift.isListedForSale
                                    ? void handleDelistFromSale(gift)
                                    : (setSellTargetGift(gift),
                                      setSellPriceInput(gift.priceStars),
                                      setTransferTargetGift(null),
                                      setAuctionTargetGift(null))
                                }
                                className={`min-h-[38px] px-2 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 ${
                                  gift.isListedForSale
                                    ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                                    : 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                                }`}
                              >
                                <Tag className="w-3.5 h-3.5" />
                                <span className="truncate">
                                  {gift.isListedForSale ? t.delistFromSaleBtn : t.listForSaleBtn}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleSyncProfileTheme(effectiveBackdrop)}
                                className={`min-h-[38px] px-2 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer ${
                                  isThemeSynced
                                    ? 'bg-sky-500 text-white'
                                    : 'bg-sky-500/12 text-sky-600 dark:text-sky-300'
                                }`}
                              >
                                <Palette className="w-3.5 h-3.5" />
                                <span className="truncate">{t.syncProfileThemeBtn}</span>
                              </button>
                              <button
                                type="button"
                                disabled={
                                  inAuction ||
                                  Boolean(gift.isListedForSale) ||
                                  upgradeCost === null ||
                                  upgradingGiftId === gift.id ||
                                  (!isAdmin && currentBalance < (upgradeCost || 0))
                                }
                                onClick={() => void handleUpgradeGift(gift)}
                                className="min-h-[38px] px-2 rounded-xl bg-violet-500/15 hover:bg-violet-500/25 disabled:opacity-45 text-violet-600 dark:text-violet-300 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                              >
                                {upgradingGiftId === gift.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <ArrowUpCircle className="w-3.5 h-3.5" />
                                )}
                                <span className="truncate">
                                  {upgradeCost === null
                                    ? t.upgradeMaxedBadge
                                    : `${t.upgradeNftBtn} (${isAdmin ? getRarityLabel(nextRarity) : `${upgradeCost}★`})`}
                                </span>
                              </button>
                              <button
                                type="button"
                                disabled={
                                  inAuction ||
                                  Boolean(gift.isPinnedOnProfile) ||
                                  Boolean(gift.isListedForSale)
                                }
                                onClick={() => {
                                  setAuctionTargetGift(gift);
                                  setAuctionStartPrice(Math.max(10, gift.priceStars));
                                  setSellTargetGift(null);
                                  setTransferTargetGift(null);
                                  setErrorMsg('');
                                }}
                                className="min-h-[38px] px-2 rounded-xl bg-orange-500/15 hover:bg-orange-500/25 disabled:opacity-45 text-orange-600 dark:text-orange-300 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <Gavel className="w-3.5 h-3.5" />
                                <span className="truncate">{t.startAuctionBtn}</span>
                              </button>
                            </div>
                          </motion.div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}

              {/* TAB 3: SEND STARS */}
              {tab === 'sendStars' && (
                <form onSubmit={handleSendStarsSubmit} className="space-y-4">
                  {renderRecipientPicker()}

                  <div>
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
                      {t.sendStarsAmountLabel}
                    </div>
                    <div className="flex flex-wrap gap-1.5 mb-2.5">
                      {STAR_PRESETS.map((preset) => (
                        <motion.button
                          key={preset}
                          type="button"
                          whileHover={{ scale: 1.05 }}
                          whileTap={{ scale: 0.94 }}
                          onClick={() => setStarsAmount(preset)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-mono-nums font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                            starsAmount === preset
                              ? 'bg-amber-500 text-white shadow-sm'
                              : 'bg-slate-100 dark:bg-[#242F3D] text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <StarEmblem size={13} />
                          <span>{preset}</span>
                        </motion.button>
                      ))}
                    </div>
                    <input
                      type="number"
                      min={1}
                      max={10000000}
                      dir="ltr"
                      value={starsAmount || ''}
                      onChange={(e) => setStarsAmount(Number(e.target.value))}
                      className="w-full h-11 px-3.5 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-sm font-mono-nums font-bold text-slate-900 dark:text-white focus:outline-none"
                    />
                  </div>

                  <input
                    type="text"
                    maxLength={160}
                    value={starsNote}
                    onChange={(e) => setStarsNote(e.target.value)}
                    placeholder={t.giftNotePlaceholder}
                    className="w-full h-10 px-3.5 rounded-xl bg-slate-100 dark:bg-[#242F3D] text-xs text-slate-900 dark:text-white focus:outline-none"
                  />

                  <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={postStarsInChat}
                      onChange={(e) => setPostStarsInChat(e.target.checked)}
                      className="w-4 h-4 rounded accent-[var(--tg-accent)]"
                    />
                    <span>{t.postGiftInChatToggle}</span>
                  </label>

                  <p className="text-[11px] text-slate-500 dark:text-[#7F91A4]">
                    {isAdmin ? t.sendStarsAdminHint : t.sendStarsDeductionHint}
                  </p>

                  <button
                    type="submit"
                    disabled={
                      submitting ||
                      !recipient ||
                      starsAmount < 1 ||
                      (!isAdmin && currentBalance < starsAmount)
                    }
                    className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-105 disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer shadow-md"
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <>
                        <StarEmblem size={16} />
                        <span>
                          {t.sendStarsBtn} ({starsAmount > 0 ? starsAmount.toLocaleString(locale) : 0})
                        </span>
                      </>
                    )}
                  </button>
                </form>
              )}

              {/* TAB 4: TRANSACTIONS HISTORY */}
              {tab === 'history' && (
                <>
                  {loadingHistory ? (
                    <div className="py-12 flex justify-center">
                      <Loader2 className="w-6 h-6 animate-spin text-[var(--tg-accent)]" />
                    </div>
                  ) : transactions.length === 0 ? (
                    <div className="py-12 text-center text-xs text-slate-500 dark:text-[#7F91A4]">
                      {t.noStarTxYet}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {transactions.map((tx) => {
                        const isIncoming = tx.toUid === currentUser.uid;
                        const cat = getCatalogItemById(tx.catalogId);
                        const itemTitle = cat
                          ? getLocalizedCatalogTitle(cat, lang)
                          : tx.kind === 'admin_grant'
                          ? t.adminStarsGrantCardTitle
                          : t.starsGiftCardTitle;
                        return (
                          <div
                            key={tx.id}
                            className="p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#1F2C3A] flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div
                                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                  isIncoming
                                    ? 'bg-emerald-500/15 text-emerald-500'
                                    : 'bg-amber-500/15 text-amber-500'
                                }`}
                              >
                                {isIncoming ? (
                                  <ArrowDownLeft className="w-4 h-4" />
                                ) : (
                                  <ArrowUpRight className="w-4 h-4" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  {itemTitle}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-[#7F91A4] truncate">
                                  {tx.fromName} → {tx.toName}
                                  {tx.note ? ` · "${tx.note}"` : ''}
                                </div>
                              </div>
                            </div>
                            <div className="text-end shrink-0">
                              <div
                                className={`text-xs font-mono-nums font-bold inline-flex items-center gap-1 ${
                                  isIncoming
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-amber-600 dark:text-amber-300'
                                }`}
                              >
                                <span>{isIncoming ? '+' : '-'}{tx.amount}</span>
                                <StarEmblem size={12} />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

function StoreTabBtn({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-3.5 py-2.5 rounded-t-xl text-xs font-semibold flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
        active
          ? 'border-amber-500 text-amber-600 dark:text-amber-400'
          : 'border-transparent text-slate-500 dark:text-[#7F91A4] hover:text-slate-800 dark:hover:text-white'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
