import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  Conversation,
  DecryptedMediaPointer,
  E2eeEnvelopePayload,
  Message,
  MessageType,
  ThemePalette,
  UserProfile,
} from '@messenger/shared';
import {
  Archive,
  Ban,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  Link2,
  Lock,
  Mic,
  Phone,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserMinus,
  Video,
  X,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiClient } from '../lib/app-services';
import { useAuth } from '../lib/app-context';
import { mobileE2ee } from '../lib/e2eeMobile';
import { useMobileTheme } from '../lib/theme';
import { MediaViewerModal, MobileViewerMediaItem } from './MediaViewerModal';

interface ContactProfileData {
  id: string;
  phoneNumber: string | null;
  isFriend: boolean;
  isBlockedByMe: boolean;
  hasBlockedMe: boolean;
  profile: UserProfile | null;
}

interface SharedMediaItem {
  id: string;
  kind: 'media' | 'doc';
  fileName: string;
  mimeType: string;
  fileSize: number;
  createdAt: string;
  pointer?: DecryptedMediaPointer;
  plainUrl?: string;
}

interface SharedLinkItem {
  id: string;
  url: string;
  createdAt: string;
}

interface ContactProfileModalProps {
  visible: boolean;
  onClose: () => void;
  targetUserId: string;
  conversation: Conversation | null;
  messages: Message[];
  decryptedMap: Record<string, E2eeEnvelopePayload>;
  onStartCall: () => void;
  onStartVideoCall?: () => void;
  onSearchInChat: () => void;
  onArchiveToggle: () => void;
  onConversationDeleted: (conversationId: string) => void;
}

const formatFileSize = (bytes?: number | null): string => {
  if (!bytes || bytes <= 0) return 'File';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const formatLastSeen = (iso?: string | null): string | null => {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return `Last seen ${date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })}`;
};

const MobileMediaTile: React.FC<{
  item: SharedMediaItem;
  palette: ThemePalette;
  onOpen: () => void;
}> = ({ item, palette, onOpen }) => {
  const [resolvedUri, setResolvedUri] = useState<string | null>(
    item.plainUrl ? apiClient.resolveMediaUrl(item.plainUrl) : null
  );

  const isImage = item.mimeType.startsWith('image/');
  const isVideo = item.mimeType.startsWith('video/');
  const isAudio = item.mimeType.startsWith('audio/');

  const apiBaseUrl = (apiClient.http.defaults.baseURL as string) || '';

  useEffect(() => {
    let active = true;
    if (!item.pointer || resolvedUri || (!isImage && !isVideo)) return;
    mobileE2ee
      .fetchAndDecryptMediaUri(apiBaseUrl, item.pointer)
      .then((uri) => {
        if (active) setResolvedUri(uri);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [apiBaseUrl, item.pointer, isImage, isVideo, resolvedUri]);

  const handleOpen = async () => {
    let uri = resolvedUri;
    if (!uri && item.pointer) {
      try {
        uri = await mobileE2ee.fetchAndDecryptMediaUri(apiBaseUrl, item.pointer);
        setResolvedUri(uri);
      } catch {
        return;
      }
    }
    if (!uri) return;
    if (uri.startsWith('http://') || uri.startsWith('https://')) {
      Linking.openURL(uri).catch(() => {});
    } else if (Platform.OS !== 'web') {
      Share.share({ url: uri, title: item.fileName }).catch(() => {});
    }
  };

  return (
    <TouchableOpacity
      onPress={onOpen}
      activeOpacity={0.8}
      style={{
        width: '31.5%',
        aspectRatio: 1,
        borderRadius: 10,
        overflow: 'hidden',
        backgroundColor: palette.bgPanel,
        borderWidth: 1,
        borderColor: palette.border,
        alignItems: 'center',
        justifyContent: 'center',
        padding: isImage && resolvedUri ? 0 : 6,
      }}
    >
      {isImage && resolvedUri ? (
        <Image source={{ uri: resolvedUri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
      ) : (
        <>
          {isImage ? (
            <ImageIcon color={palette.primaryColor.primary} size={22} />
          ) : isVideo ? (
            <Film color={palette.primaryColor.primary} size={22} />
          ) : isAudio ? (
            <Mic color={palette.primaryColor.primary} size={22} />
          ) : (
            <FileText color={palette.primaryColor.primary} size={22} />
          )}
          <Text
            numberOfLines={1}
            style={{ color: palette.textSecondary, fontSize: 10, marginTop: 4, textAlign: 'center' }}
          >
            {item.fileName}
          </Text>
        </>
      )}
    </TouchableOpacity>
  );
};

export const ContactProfileModal: React.FC<ContactProfileModalProps> = ({
  visible,
  onClose,
  targetUserId,
  conversation,
  messages,
  decryptedMap,
  onStartCall,
  onStartVideoCall,
  onSearchInChat,
  onArchiveToggle,
  onConversationDeleted,
}) => {
  const { user } = useAuth();
  const { palette } = useMobileTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(palette), [palette]);

  const [profileData, setProfileData] = useState<ContactProfileData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionStatus, setActionStatus] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const [mediaTab, setMediaTab] = useState<'media' | 'docs' | 'links'>('media');
  const [confirmPermanentDelete, setConfirmPermanentDelete] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);

  const [showSafetyCode, setShowSafetyCode] = useState(false);
  const [safetyNumber, setSafetyNumber] = useState<string | null>(null);
  const [loadingSafety, setLoadingSafety] = useState(false);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  const fallbackParticipant = useMemo(
    () => conversation?.participants.find((p) => p.userId === targetUserId),
    [conversation?.participants, targetUserId]
  );

  useEffect(() => {
    if (!visible || !targetUserId) return;
    setLoading(true);
    setError(null);
    setActionStatus(null);
    setConfirmPermanentDelete(false);
    setShowSafetyCode(false);
    setSafetyNumber(null);

    apiClient
      .getUserProfile(targetUserId)
      .then((res) => {
        if (res.success && res.data) {
          setProfileData(res.data);
        } else {
          setError(res.message || 'Unable to load contact profile');
        }
      })
      .catch((err: any) => {
        setError(err?.message || 'Unable to load contact profile');
      })
      .finally(() => setLoading(false));
  }, [visible, targetUserId]);

  const { mediaItems, docItems, linkItems, allMediaUrls } = useMemo(() => {
    const media: SharedMediaItem[] = [];
    const docs: SharedMediaItem[] = [];
    const links: SharedLinkItem[] = [];
    const urlsToDelete = new Set<string>();

    const isMediaMime = (mime: string, type?: MessageType) =>
      mime.startsWith('image/') ||
      mime.startsWith('video/') ||
      mime.startsWith('audio/') ||
      type === MessageType.IMAGE ||
      type === MessageType.VIDEO ||
      type === MessageType.AUDIO ||
      type === MessageType.VOICE;

    for (const msg of messages) {
      if (msg.isDeletedForEveryone) continue;
      const dec = decryptedMap[msg.id];

      if (dec?.media) {
        urlsToDelete.add(dec.media.url);
        const mime = dec.media.mimeType || 'application/octet-stream';
        const entry: SharedMediaItem = {
          id: `${msg.id}_enc`,
          kind: isMediaMime(mime, msg.type) ? 'media' : 'doc',
          fileName: dec.media.fileName || 'Encrypted file',
          mimeType: mime,
          fileSize: dec.media.fileSize || 0,
          createdAt: msg.createdAt,
          pointer: dec.media,
        };
        if (entry.kind === 'media') media.push(entry);
        else docs.push(entry);
      }

      if (msg.attachments && msg.attachments.length > 0) {
        for (const att of msg.attachments) {
          urlsToDelete.add(att.url);
          const mime = att.mimeType || 'application/octet-stream';
          const entry: SharedMediaItem = {
            id: att.id || `${msg.id}_att`,
            kind: isMediaMime(mime, msg.type) ? 'media' : 'doc',
            fileName: att.fileName || 'Attachment',
            mimeType: mime,
            fileSize: att.fileSize || 0,
            createdAt: msg.createdAt,
            plainUrl: att.url,
          };
          if (entry.kind === 'media') media.push(entry);
          else docs.push(entry);
        }
      }

      const bodyText = dec?.text || (!msg.isEncrypted ? msg.content : '') || '';
      const matchedUrls = bodyText.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/gi) || [];
      matchedUrls.forEach((u, idx) => {
        links.push({
          id: `${msg.id}_link_${idx}`,
          url: u,
          createdAt: msg.createdAt,
        });
      });
    }

    return {
      mediaItems: media,
      docItems: docs,
      linkItems: links,
      allMediaUrls: Array.from(urlsToDelete),
    };
  }, [messages, decryptedMap]);

  const viewerItems = useMemo<MobileViewerMediaItem[]>(
    () =>
      [...mediaItems, ...docItems].map((item) => ({
        id: item.id,
        fileName: item.fileName,
        mimeType: item.mimeType,
        fileSize: item.fileSize,
        createdAt: item.createdAt,
        pointer: item.pointer,
        plainUrl: item.plainUrl,
      })),
    [mediaItems, docItems]
  );

  const openViewerForId = (id: string) => {
    const idx = viewerItems.findIndex((i) => i.id === id);
    if (idx !== -1) setViewerIndex(idx);
  };

  if (!conversation) return null;

  const resolvedProfile = profileData?.profile || fallbackParticipant?.user?.profile || null;
  const displayName = resolvedProfile?.displayName || 'User';
  const username = resolvedProfile?.username || null;
  const avatarUrl = apiClient.resolveMediaUrl(resolvedProfile?.avatarUrl);
  const phoneNumber: string | null =
    profileData !== null
      ? profileData.phoneNumber
      : ((fallbackParticipant?.user as any)?.phoneNumber ?? null);

  const statusText = resolvedProfile?.isOnline
    ? 'online'
    : formatLastSeen(resolvedProfile?.lastSeenAt);

  const handleCopyOrShare = async (value: string, label: string) => {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(value);
      setCopiedNotice(`${label} copied`);
      setTimeout(() => setCopiedNotice(null), 1500);
      return;
    }
    await Share.share({ message: value }).catch(() => {});
  };

  const handleToggleBlock = async () => {
    if (!profileData) return;
    setBusyAction('block');
    setError(null);
    setActionStatus(null);
    try {
      if (profileData.isBlockedByMe) {
        await apiClient.unblockUser(targetUserId);
        setProfileData((prev) => (prev ? { ...prev, isBlockedByMe: false } : prev));
        setActionStatus(`${displayName} has been unblocked.`);
      } else {
        await apiClient.blockUser(targetUserId);
        setProfileData((prev) =>
          prev ? { ...prev, isBlockedByMe: true, isFriend: false } : prev
        );
        setActionStatus(`${displayName} has been blocked.`);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to update block status');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRemoveFriend = async () => {
    setBusyAction('unfriend');
    setError(null);
    setActionStatus(null);
    try {
      await apiClient.removeFriend(targetUserId);
      setProfileData((prev) => (prev ? { ...prev, isFriend: false } : prev));
      setActionStatus(`${displayName} removed from friends.`);
    } catch (err: any) {
      setError(err?.message || 'Failed to remove friend');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePermanentDelete = async () => {
    setBusyAction('delete');
    setError(null);
    try {
      await apiClient.deleteConversationPermanently(conversation.id, allMediaUrls);
      if (user) {
        const cacheKeys: string[] = [];
        for (const m of messages) {
          cacheKeys.push(m.id);
          if (m.clientGeneratedId) cacheKeys.push(m.clientGeneratedId);
        }
        await mobileE2ee.clearCachedDecryptedMessages(user.id, cacheKeys);
      }
      onConversationDeleted(conversation.id);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to permanently delete conversation');
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleSafetyCode = async () => {
    const next = !showSafetyCode;
    setShowSafetyCode(next);
    if (next && !safetyNumber && user) {
      setLoadingSafety(true);
      try {
        const code = await mobileE2ee.getSafetyNumber(apiClient, user.id, targetUserId);
        setSafetyNumber(code);
      } finally {
        setLoadingSafety(false);
      }
    }
  };

  const handleDownloadDoc = async (item: SharedMediaItem) => {
    let url = item.plainUrl ? apiClient.resolveMediaUrl(item.plainUrl) : '';
    if (!url && item.pointer) {
      try {
        const baseUrl = (apiClient.http.defaults.baseURL as string) || '';
        url = await mobileE2ee.fetchAndDecryptMediaUri(baseUrl, item.pointer);
      } catch {
        return;
      }
    }
    if (!url) return;
    if (url.startsWith('http://') || url.startsWith('https://')) {
      Linking.openURL(url).catch(() => {});
    } else if (Platform.OS !== 'web') {
      Share.share({ url, title: item.fileName }).catch(() => {});
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { paddingTop: insets.top }]}>
        {/* Top Bar */}
        <View style={styles.topBar}>
          <Text style={styles.topBarTitle}>Contact Info</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn} accessibilityLabel="Close">
            <X color={palette.textPrimary} size={22} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent}>
          {error ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {actionStatus ? (
            <View style={styles.infoBanner}>
              <Text style={styles.infoText}>{actionStatus}</Text>
            </View>
          ) : null}

          {copiedNotice ? (
            <View style={styles.infoBanner}>
              <Text style={styles.infoText}>{copiedNotice}</Text>
            </View>
          ) : null}

          {/* 1. Profile Hero */}
          <View style={styles.card}>
            <View style={styles.heroCenter}>
              <View style={styles.heroAvatar}>
                {avatarUrl ? (
                  <Image
                    source={{ uri: avatarUrl }}
                    style={{ width: '100%', height: '100%', borderRadius: 44 }}
                  />
                ) : (
                  <Text style={styles.heroAvatarText}>
                    {displayName[0]?.toUpperCase() || 'U'}
                  </Text>
                )}
                {resolvedProfile?.isOnline ? <View style={styles.heroOnlineDot} /> : null}
              </View>

              <Text style={styles.heroName}>{displayName}</Text>
              {username ? (
                <Text style={[styles.heroUsername, { color: palette.primaryColor.primary }]}>
                  @{username}
                </Text>
              ) : null}
              {(loading || statusText) ? (
                <Text style={styles.heroStatus}>
                  {loading ? 'Loading profile...' : statusText}
                </Text>
              ) : null}

              <View style={styles.quickRow}>
                <TouchableOpacity
                  style={[
                    styles.quickBtn,
                    (!profileData?.isFriend || profileData?.isBlockedByMe || profileData?.hasBlockedMe) && { opacity: 0.45 },
                  ]}
                  disabled={!profileData?.isFriend || !!profileData?.isBlockedByMe || !!profileData?.hasBlockedMe}
                  onPress={() => {
                    onClose();
                    onStartCall();
                  }}
                >
                  <Phone color={palette.primaryColor.primary} size={18} />
                  <Text style={styles.quickBtnText}>Audio</Text>
                </TouchableOpacity>

                {onStartVideoCall ? (
                  <TouchableOpacity
                    style={[
                      styles.quickBtn,
                      (!profileData?.isFriend || profileData?.isBlockedByMe || profileData?.hasBlockedMe) && { opacity: 0.45 },
                    ]}
                    disabled={!profileData?.isFriend || !!profileData?.isBlockedByMe || !!profileData?.hasBlockedMe}
                    onPress={() => {
                      onClose();
                      onStartVideoCall();
                    }}
                  >
                    <Video color={palette.primaryColor.primary} size={18} />
                    <Text style={styles.quickBtnText}>Video</Text>
                  </TouchableOpacity>
                ) : null}

                <TouchableOpacity
                  style={styles.quickBtn}
                  onPress={() => {
                    onClose();
                    onSearchInChat();
                  }}
                >
                  <Search color={palette.primaryColor.primary} size={18} />
                  <Text style={styles.quickBtnText}>Search</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>

          {/* 2. Profile Details */}
          <View style={styles.card}>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>ABOUT / BIO</Text>
              <Text style={styles.detailValue}>
                {resolvedProfile?.bio || 'Hey there! I am using Zookd Messenger.'}
              </Text>
            </View>

            {phoneNumber ? (
              <View style={[styles.detailRow, styles.detailBorder, styles.detailSplit]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.detailLabel}>PHONE NUMBER</Text>
                  <Text style={styles.detailValueMono} selectable>
                    {phoneNumber}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => handleCopyOrShare(phoneNumber, 'Phone number')}
                  style={styles.iconActionBtn}
                >
                  <Copy color={palette.textSecondary} size={16} />
                </TouchableOpacity>
              </View>
            ) : null}

            {username ? (
              <View style={[styles.detailRow, styles.detailBorder, styles.detailSplit]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.detailLabel}>USERNAME</Text>
                  <Text style={styles.detailValue} selectable>
                    @{username}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => handleCopyOrShare(`@${username}`, 'Username')}
                  style={styles.iconActionBtn}
                >
                  <Copy color={palette.textSecondary} size={16} />
                </TouchableOpacity>
              </View>
            ) : null}
          </View>

          {/* 3. Shared Media, Docs & Links */}
          <View style={styles.card}>
            <View style={styles.sectionPad}>
              <Text style={styles.sectionHeader}>SHARED MEDIA, DOCS & LINKS</Text>

              <View style={styles.tabRow}>
                {(['media', 'docs', 'links'] as const).map((tabKey) => {
                  const active = mediaTab === tabKey;
                  const count =
                    tabKey === 'media'
                      ? mediaItems.length
                      : tabKey === 'docs'
                      ? docItems.length
                      : linkItems.length;
                  const label =
                    tabKey === 'media'
                      ? `Media (${count})`
                      : tabKey === 'docs'
                      ? `Docs (${count})`
                      : `Links (${count})`;
                  return (
                    <TouchableOpacity
                      key={tabKey}
                      onPress={() => setMediaTab(tabKey)}
                      style={[
                        styles.tabBtn,
                        active && { backgroundColor: palette.primaryColor.primary },
                      ]}
                    >
                      <Text
                        style={[
                          styles.tabBtnText,
                          active && { color: '#ffffff', fontWeight: '600' },
                        ]}
                      >
                        {label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {mediaTab === 'media' && (
                mediaItems.length === 0 ? (
                  <Text style={styles.emptyText}>
                    No shared photos, videos, or voice notes yet.
                  </Text>
                ) : (
                  <View style={styles.mediaGrid}>
                    {mediaItems.map((item) => (
                      <MobileMediaTile
                        key={item.id}
                        item={item}
                        palette={palette}
                        onOpen={() => openViewerForId(item.id)}
                      />
                    ))}
                  </View>
                )
              )}

              {mediaTab === 'docs' && (
                docItems.length === 0 ? (
                  <Text style={styles.emptyText}>No shared documents yet.</Text>
                ) : (
                  <View style={{ gap: 8 }}>
                    {docItems.map((item) => (
                      <TouchableOpacity
                        key={item.id}
                        onPress={() => openViewerForId(item.id)}
                        style={styles.listRowItem}
                      >
                        <FileText color={palette.primaryColor.primary} size={18} />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.listRowTitle} numberOfLines={1}>
                            {item.fileName}
                          </Text>
                          <Text style={styles.listRowSub}>
                            {formatFileSize(item.fileSize)}
                          </Text>
                        </View>
                        <TouchableOpacity
                          onPress={() => handleDownloadDoc(item)}
                          hitSlop={8}
                        >
                          <Download color={palette.primaryColor.primary} size={16} />
                        </TouchableOpacity>
                      </TouchableOpacity>
                    ))}
                  </View>
                )
              )}

              {mediaTab === 'links' && (
                linkItems.length === 0 ? (
                  <Text style={styles.emptyText}>No shared links yet.</Text>
                ) : (
                  <View style={{ gap: 8 }}>
                    {linkItems.map((link) => (
                      <TouchableOpacity
                        key={link.id}
                        onPress={() => Linking.openURL(link.url).catch(() => {})}
                        style={styles.listRowItem}
                      >
                        <Link2 color={palette.primaryColor.primary} size={17} />
                        <Text
                          style={{ flex: 1, color: palette.primaryColor.primary, fontSize: 12 }}
                          numberOfLines={1}
                        >
                          {link.url}
                        </Text>
                        <ExternalLink color={palette.textSecondary} size={14} />
                      </TouchableOpacity>
                    ))}
                  </View>
                )
              )}
            </View>
          </View>

          {/* 4. Privacy & Relationship Controls */}
          <View style={styles.card}>
            <TouchableOpacity
              onPress={() => {
                onClose();
                onArchiveToggle();
              }}
              style={styles.actionRow}
            >
              <Archive color={palette.textSecondary} size={18} />
              <Text style={styles.actionRowText}>
                {conversation.isArchived ? 'Unarchive Chat' : 'Archive Chat'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              disabled={busyAction === 'block' || loading}
              onPress={handleToggleBlock}
              style={[styles.actionRow, styles.detailBorder]}
            >
              {profileData?.isBlockedByMe ? (
                <UserCheck color="#10b981" size={18} />
              ) : (
                <Ban color="#f59e0b" size={18} />
              )}
              <Text
                style={[
                  styles.actionRowText,
                  { color: profileData?.isBlockedByMe ? '#10b981' : '#f59e0b' },
                ]}
              >
                {busyAction === 'block'
                  ? 'Updating block status...'
                  : profileData?.isBlockedByMe
                  ? `Unblock ${displayName}`
                  : `Block ${displayName}`}
              </Text>
            </TouchableOpacity>

            {profileData?.isFriend ? (
              <TouchableOpacity
                disabled={busyAction === 'unfriend'}
                onPress={handleRemoveFriend}
                style={[styles.actionRow, styles.detailBorder]}
              >
                <UserMinus color="#f59e0b" size={18} />
                <Text style={[styles.actionRowText, { color: '#f59e0b' }]}>
                  {busyAction === 'unfriend'
                    ? 'Removing friend...'
                    : `Remove ${displayName} from Friends`}
                </Text>
              </TouchableOpacity>
            ) : null}

            {!confirmPermanentDelete ? (
              <TouchableOpacity
                onPress={() => setConfirmPermanentDelete(true)}
                style={[styles.actionRow, styles.detailBorder]}
              >
                <Trash2 color="#ef4444" size={18} />
                <Text style={[styles.actionRowText, { color: '#ef4444' }]}>
                  Delete Conversation & Shared Files Permanently
                </Text>
              </TouchableOpacity>
            ) : (
              <View style={[styles.confirmDangerBox, styles.detailBorder]}>
                <Text style={styles.dangerHeading}>
                  Permanently Delete Everything for Everyone?
                </Text>
                <Text style={styles.dangerDesc}>
                  This permanently erases the entire conversation, all messages, and all shared files/media from your account, {displayName}&apos;s account, all devices, and the server. There is no backup or recovery.
                </Text>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <TouchableOpacity
                    disabled={busyAction === 'delete'}
                    onPress={handlePermanentDelete}
                    style={styles.dangerBtn}
                  >
                    {busyAction === 'delete' ? (
                      <ActivityIndicator color="#ffffff" size="small" />
                    ) : (
                      <Text style={styles.dangerBtnText}>Delete Permanently</Text>
                    )}
                  </TouchableOpacity>
                  <TouchableOpacity
                    disabled={busyAction === 'delete'}
                    onPress={() => setConfirmPermanentDelete(false)}
                    style={styles.cancelBtn}
                  >
                    <Text style={{ color: palette.textSecondary, fontSize: 13 }}>Cancel</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>

          {/* 5. Encryption & Verification Code (placed AFTER profile, shared media & privacy controls) */}
          <View style={styles.card}>
            <TouchableOpacity onPress={handleToggleSafetyCode} style={styles.safetyHeaderRow}>
              <View
                style={[
                  styles.safetyIconBadge,
                  { backgroundColor: `${palette.primaryColor.primary}22` },
                ]}
              >
                <ShieldCheck color={palette.primaryColor.primary} size={20} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={styles.safetyTitle}>Encryption & Verification Code</Text>
                  <Lock color={palette.primaryColor.primary} size={13} />
                </View>
                <Text style={styles.safetySubtitle}>
                  Tap to verify 60-digit E2EE safety number
                </Text>
              </View>
              {showSafetyCode ? (
                <ChevronUp color={palette.textSecondary} size={18} />
              ) : (
                <ChevronDown color={palette.textSecondary} size={18} />
              )}
            </TouchableOpacity>

            {showSafetyCode ? (
              <View style={[styles.safetyExpandBody, styles.detailBorder]}>
                <Text style={styles.safetyHint}>
                  Compare this 60-digit safety number with {displayName} to verify end-to-end encryption keys:
                </Text>
                <View style={styles.safetyBox}>
                  <Text
                    style={{
                      color: palette.primaryColor.primary,
                      fontSize: 13,
                      textAlign: 'center',
                      letterSpacing: 1.8,
                      lineHeight: 22,
                    }}
                    selectable
                  >
                    {loadingSafety
                      ? 'Calculating safety number...'
                      : safetyNumber || 'Peer has not registered an active E2EE device key yet.'}
                  </Text>
                </View>
              </View>
            ) : null}
          </View>
        </ScrollView>

        <MediaViewerModal
          visible={viewerIndex !== null}
          items={viewerItems}
          initialIndex={viewerIndex ?? 0}
          onClose={() => setViewerIndex(null)}
        />
      </View>
    </Modal>
  );
};

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: palette.bgPanel },
    topBar: {
      height: 56,
      backgroundColor: palette.bgHeader,
      borderBottomWidth: 0.5,
      borderBottomColor: palette.border,
      paddingHorizontal: 16,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    topBarTitle: { color: palette.textPrimary, fontSize: 17, fontWeight: '600' },
    closeBtn: { padding: 6 },
    scrollContent: { padding: 14, gap: 14, paddingBottom: 36 },
    errorBanner: {
      backgroundColor: '#7f1d1d',
      borderRadius: 12,
      padding: 12,
    },
    errorText: { color: '#fecaca', fontSize: 12 },
    infoBanner: {
      backgroundColor: '#064e3b',
      borderRadius: 12,
      padding: 12,
    },
    infoText: { color: '#a7f3d0', fontSize: 12 },
    card: {
      backgroundColor: palette.bgHeader,
      borderRadius: 16,
      borderWidth: 0.5,
      borderColor: palette.border,
      overflow: 'hidden',
    },
    heroCenter: { alignItems: 'center', padding: 20 },
    heroAvatar: {
      width: 88,
      height: 88,
      borderRadius: 44,
      backgroundColor: '#6b7c85',
      alignItems: 'center',
      justifyContent: 'center',
      position: 'relative',
      marginBottom: 12,
    },
    heroAvatarText: { color: '#ffffff', fontSize: 32, fontWeight: '700' },
    heroOnlineDot: {
      position: 'absolute',
      right: 2,
      bottom: 2,
      width: 16,
      height: 16,
      borderRadius: 8,
      backgroundColor: '#25d366',
      borderWidth: 2,
      borderColor: palette.bgHeader,
    },
    heroName: { color: palette.textPrimary, fontSize: 20, fontWeight: '700' },
    heroUsername: { fontSize: 14, fontWeight: '500', marginTop: 2 },
    heroStatus: { color: palette.textSecondary, fontSize: 12, marginTop: 4 },
    quickRow: { flexDirection: 'row', gap: 12, marginTop: 16, width: '100%' },
    quickBtn: {
      flex: 1,
      backgroundColor: palette.bgPanel,
      borderWidth: 0.5,
      borderColor: palette.border,
      borderRadius: 12,
      paddingVertical: 10,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
    },
    quickBtnText: { color: palette.textPrimary, fontSize: 12, fontWeight: '500' },
    detailRow: { padding: 14 },
    detailBorder: { borderTopWidth: 0.5, borderTopColor: palette.border },
    detailSplit: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    detailLabel: {
      color: palette.textSecondary,
      fontSize: 10,
      fontWeight: '600',
      letterSpacing: 0.8,
      marginBottom: 3,
    },
    detailValue: { color: palette.textPrimary, fontSize: 14 },
    detailValueMono: { color: palette.textPrimary, fontSize: 14, fontFamily: 'monospace' },
    detailValueMonoSmall: { color: palette.textSecondary, fontSize: 12, fontFamily: 'monospace' },
    iconActionBtn: { padding: 8 },
    sectionPad: { padding: 14 },
    sectionHeader: {
      color: palette.textSecondary,
      fontSize: 11,
      fontWeight: '600',
      letterSpacing: 0.8,
      marginBottom: 10,
    },
    tabRow: {
      flexDirection: 'row',
      backgroundColor: palette.bgPanel,
      borderRadius: 10,
      padding: 4,
      gap: 4,
      marginBottom: 12,
    },
    tabBtn: {
      flex: 1,
      paddingVertical: 7,
      borderRadius: 8,
      alignItems: 'center',
    },
    tabBtnText: { color: palette.textSecondary, fontSize: 12, fontWeight: '500' },
    emptyText: {
      color: palette.textSecondary,
      fontSize: 12,
      textAlign: 'center',
      paddingVertical: 16,
    },
    mediaGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    listRowItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: palette.bgPanel,
      padding: 10,
      borderRadius: 10,
      borderWidth: 0.5,
      borderColor: palette.border,
    },
    listRowTitle: { color: palette.textPrimary, fontSize: 13, fontWeight: '500' },
    listRowSub: { color: palette.textSecondary, fontSize: 11 },
    actionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 14,
      paddingVertical: 13,
    },
    actionRowText: { color: palette.textPrimary, fontSize: 14, fontWeight: '500' },
    confirmDangerBox: {
      backgroundColor: 'rgba(239, 68, 68, 0.12)',
      padding: 14,
      gap: 10,
    },
    dangerHeading: { color: '#ef4444', fontSize: 13, fontWeight: '700' },
    dangerDesc: { color: palette.textSecondary, fontSize: 12, lineHeight: 18 },
    dangerBtn: {
      flex: 1,
      backgroundColor: '#dc2626',
      borderRadius: 10,
      paddingVertical: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dangerBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '700' },
    cancelBtn: {
      backgroundColor: palette.bgPanel,
      borderRadius: 10,
      paddingVertical: 10,
      paddingHorizontal: 14,
      justifyContent: 'center',
      borderWidth: 0.5,
      borderColor: palette.border,
    },
    safetyHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 14,
    },
    safetyIconBadge: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
    },
    safetyTitle: { color: palette.textPrimary, fontSize: 14, fontWeight: '600' },
    safetySubtitle: { color: palette.textSecondary, fontSize: 12, marginTop: 2 },
    safetyExpandBody: { padding: 14, gap: 10 },
    safetyHint: { color: palette.textSecondary, fontSize: 12, lineHeight: 18 },
    safetyBox: {
      backgroundColor: palette.bgPanel,
      borderRadius: 12,
      padding: 12,
      borderWidth: 0.5,
      borderColor: palette.border,
    },
  });
