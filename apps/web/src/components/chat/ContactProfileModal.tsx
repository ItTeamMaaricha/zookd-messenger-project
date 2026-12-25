import React, { useEffect, useMemo, useState } from 'react';
import {
  Conversation,
  DecryptedMediaPointer,
  E2eeEnvelopePayload,
  Message,
  MessageType,
  UserProfile,
} from '@messenger/shared';
import { useAuth } from '../../context/AuthContext';
import { webE2ee } from '../../lib/e2eeClient';
import { MediaViewerModal, WebViewerMediaItem } from './MediaViewerModal';
import {
  Archive,
  Ban,
  Check,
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
  UserMinus,
  UserCheck,
  Video,
  X,
} from 'lucide-react';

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
  isOpen: boolean;
  onClose: () => void;
  targetUserId: string;
  conversation: Conversation;
  messages: Message[];
  decryptedMap: Map<string, E2eeEnvelopePayload>;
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

const SharedMediaPreview: React.FC<{
  item: SharedMediaItem;
  apiBaseUrl: string;
  onOpen: () => void;
}> = ({ item, onOpen }) => {
  const { api } = useAuth();
  const apiBaseUrl = (api.http.defaults.baseURL as string) || '';
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(
    item.plainUrl ? api.resolveMediaUrl(item.plainUrl) : null
  );
  const [loading, setLoading] = useState(false);

  const isImage = item.mimeType.startsWith('image/');
  const isVideo = item.mimeType.startsWith('video/');
  const isAudio = item.mimeType.startsWith('audio/');

  useEffect(() => {
    let active = true;
    if (!item.pointer || resolvedSrc || (!isImage && !isVideo)) return;
    setLoading(true);
    webE2ee
      .fetchAndDecryptMediaUrl(apiBaseUrl, item.pointer)
      .then((url) => {
        if (active) setResolvedSrc(url);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [apiBaseUrl, item.pointer, isImage, isVideo, resolvedSrc]);

  const handleOpenOrDownload = async () => {
    let targetUrl = resolvedSrc;
    if (!targetUrl && item.pointer) {
      try {
        targetUrl = await webE2ee.fetchAndDecryptMediaUrl(apiBaseUrl, item.pointer);
        setResolvedSrc(targetUrl);
      } catch {
        return;
      }
    }
    if (!targetUrl) return;
    const link = document.createElement('a');
    link.href = targetUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    if (!isImage && !isVideo) {
      link.download = item.fileName;
    }
    link.click();
  };

  if (isImage) {
    return (
      <button
        type="button"
        onClick={onOpen}
        title={item.fileName}
        className="relative aspect-square rounded-lg overflow-hidden bg-wa-bg-panel border border-wa-border group"
      >
        {resolvedSrc ? (
          <img
            src={resolvedSrc}
            alt={item.fileName}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-wa-text-secondary">
            <ImageIcon className="w-5 h-5" />
            {loading && <span className="sr-only">Decrypting</span>}
          </div>
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onOpen}
      title={item.fileName}
      className="relative aspect-square rounded-lg overflow-hidden bg-wa-bg-panel border border-wa-border p-2 flex flex-col items-center justify-center gap-1 hover:border-wa-green/60 transition-colors"
    >
      {isVideo ? (
        <Film className="w-5 h-5 text-wa-green" />
      ) : isAudio ? (
        <Mic className="w-5 h-5 text-wa-green" />
      ) : (
        <FileText className="w-5 h-5 text-wa-green" />
      )}
      <span className="text-[10px] text-wa-text-secondary truncate w-full text-center">
        {item.fileName}
      </span>
    </button>
  );
};

export const ContactProfileModal: React.FC<ContactProfileModalProps> = ({
  isOpen,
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
  const { api, user } = useAuth();
  const [profileData, setProfileData] = useState<ContactProfileData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionStatus, setActionStatus] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const [mediaTab, setMediaTab] = useState<'media' | 'docs' | 'links'>('media');
  const [confirmPermanentDelete, setConfirmPermanentDelete] = useState(false);
  const [copiedField, setCopiedField] = useState<'username' | 'phone' | null>(null);

  const [showSafetyCode, setShowSafetyCode] = useState(false);
  const [safetyNumber, setSafetyNumber] = useState<string | null>(null);
  const [loadingSafety, setLoadingSafety] = useState(false);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  const fallbackParticipant = useMemo(
    () => conversation.participants.find((p) => p.userId === targetUserId),
    [conversation.participants, targetUserId]
  );

  useEffect(() => {
    if (!isOpen || !targetUserId) return;
    setLoading(true);
    setError(null);
    setActionStatus(null);
    setConfirmPermanentDelete(false);
    setShowSafetyCode(false);
    setSafetyNumber(null);

    api
      .getUserProfile(targetUserId)
      .then((res) => {
        if (res.success && res.data) {
          setProfileData(res.data);
        } else {
          setError(res.message || 'Unable to load user profile');
        }
      })
      .catch((err: any) => {
        setError(err.message || 'Unable to load user profile');
      })
      .finally(() => setLoading(false));
  }, [isOpen, targetUserId, api]);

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

    for (const msg of [...messages].reverse()) {
      if (msg.isDeletedForEveryone) continue;
      const dec = decryptedMap.get(msg.id);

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

  const viewerItems = useMemo<WebViewerMediaItem[]>(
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

  if (!isOpen) return null;

  const resolvedProfile = profileData?.profile || fallbackParticipant?.user?.profile || null;
  const displayName = resolvedProfile?.displayName || 'User';
  const username = resolvedProfile?.username || null;
  const avatarUrl = api.resolveMediaUrl(resolvedProfile?.avatarUrl);
  const phoneNumber: string | null =
    profileData !== null
      ? profileData.phoneNumber
      : ((fallbackParticipant?.user as any)?.phoneNumber ?? null);

  const statusText = resolvedProfile?.isOnline
    ? 'online'
    : formatLastSeen(resolvedProfile?.lastSeenAt);

  const handleCopy = (value: string, field: 'username' | 'phone') => {
    navigator.clipboard.writeText(value);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 1500);
  };

  const handleToggleBlock = async () => {
    if (!profileData) return;
    setBusyAction('block');
    setError(null);
    setActionStatus(null);
    try {
      if (profileData.isBlockedByMe) {
        await api.unblockUser(targetUserId);
        setProfileData((prev) => (prev ? { ...prev, isBlockedByMe: false } : prev));
        setActionStatus(`${displayName} has been unblocked.`);
      } else {
        await api.blockUser(targetUserId);
        setProfileData((prev) =>
          prev ? { ...prev, isBlockedByMe: true, isFriend: false } : prev
        );
        setActionStatus(`${displayName} has been blocked.`);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to update block status');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRemoveFriend = async () => {
    setBusyAction('unfriend');
    setError(null);
    setActionStatus(null);
    try {
      await api.removeFriend(targetUserId);
      setProfileData((prev) => (prev ? { ...prev, isFriend: false } : prev));
      setActionStatus(`${displayName} removed from friends.`);
    } catch (err: any) {
      setError(err.message || 'Failed to remove friend');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePermanentDelete = async () => {
    setBusyAction('delete');
    setError(null);
    try {
      await api.deleteConversationPermanently(conversation.id, allMediaUrls);
      if (user) {
        const cacheKeys: string[] = [];
        for (const m of messages) {
          cacheKeys.push(m.id);
          if (m.clientGeneratedId) cacheKeys.push(m.clientGeneratedId);
        }
        webE2ee.clearCachedDecryptedMessages(user.id, cacheKeys);
      }
      onConversationDeleted(conversation.id);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to permanently delete conversation');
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
        const code = await webE2ee.getSafetyNumber(api, user.id, targetUserId);
        setSafetyNumber(code);
      } finally {
        setLoadingSafety(false);
      }
    }
  };

  const handleDownloadDoc = async (item: SharedMediaItem) => {
    let url = item.plainUrl ? api.resolveMediaUrl(item.plainUrl) : '';
    if (!url && item.pointer) {
      const apiBaseUrl = (api.http.defaults.baseURL as string) || '';
      url = await webE2ee.fetchAndDecryptMediaUrl(apiBaseUrl, item.pointer);
    }
    if (!url) return;
    const link = document.createElement('a');
    link.href = url;
    link.download = item.fileName;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.click();
  };

  return (
    <div className="fixed inset-0 bg-black/65 z-50 flex items-center justify-center p-4">
      <div className="bg-wa-bg-header border border-wa-border rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden text-left">
        {/* Top Modal Header */}
        <div className="px-5 py-3.5 border-b border-wa-border flex items-center justify-between shrink-0 bg-wa-bg-header">
          <h3 className="text-base font-semibold text-wa-text-primary">Contact Info</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-wa-text-secondary hover:text-wa-text-primary hover:bg-wa-bg-active transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {error && (
            <div className="bg-red-500/10 border border-red-500/30 text-red-400 text-xs rounded-xl px-3.5 py-2.5">
              {error}
            </div>
          )}
          {actionStatus && (
            <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs rounded-xl px-3.5 py-2.5">
              {actionStatus}
            </div>
          )}

          {/* 1. Profile Hero + Quick Actions */}
          <div className="flex flex-col items-center text-center bg-wa-bg-panel border border-wa-border rounded-2xl p-5">
            <div className="relative mb-3">
              <div className="w-24 h-24 rounded-full bg-[#6b7c85] flex items-center justify-center text-white text-3xl font-semibold overflow-hidden border-2 border-wa-border">
                {avatarUrl ? (
                  <img src={avatarUrl} alt={displayName} className="w-full h-full object-cover" />
                ) : (
                  displayName[0]?.toUpperCase() || 'U'
                )}
              </div>
              {resolvedProfile?.isOnline && (
                <span className="absolute bottom-1 right-1 w-4 h-4 rounded-full bg-wa-green-light ring-2 ring-wa-bg-panel" />
              )}
            </div>

            <h4 className="text-xl font-semibold text-wa-text-primary">{displayName}</h4>
            {username && (
              <p className="text-sm text-wa-green font-medium mt-0.5">@{username}</p>
            )}
            {(loading || statusText) && (
              <p className="text-xs text-wa-text-secondary mt-1">
                {loading ? 'Loading profile...' : statusText}
              </p>
            )}

            {/* Quick Action Buttons */}
            <div className="grid grid-cols-3 gap-2.5 w-full max-w-sm mt-4">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartCall();
                }}
                disabled={!profileData?.isFriend || !!profileData?.isBlockedByMe || !!profileData?.hasBlockedMe}
                title={!profileData?.isFriend ? 'Accept friend request to enable audio calls' : 'Audio Call'}
                className="flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl bg-wa-bg-header border border-wa-border hover:border-wa-green/60 text-wa-text-primary disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <Phone className="w-4 h-4 text-wa-green" />
                <span className="text-xs font-medium">Audio</span>
              </button>
              {onStartVideoCall && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onStartVideoCall();
                  }}
                  disabled={!profileData?.isFriend || !!profileData?.isBlockedByMe || !!profileData?.hasBlockedMe}
                  title={!profileData?.isFriend ? 'Accept friend request to enable video calls' : 'Video Call'}
                  className="flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl bg-wa-bg-header border border-wa-border hover:border-wa-green/60 text-wa-text-primary disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  <Video className="w-4 h-4 text-wa-green" />
                  <span className="text-xs font-medium">Video</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSearchInChat();
                }}
                className="flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl bg-wa-bg-header border border-wa-border hover:border-wa-green/60 text-wa-text-primary transition-colors"
              >
                <Search className="w-4 h-4 text-wa-green" />
                <span className="text-xs font-medium">Search</span>
              </button>
            </div>
          </div>

          {/* 2. Profile Details */}
          <div className="bg-wa-bg-panel border border-wa-border rounded-2xl divide-y divide-wa-border">
            <div className="p-4">
              <p className="text-[11px] uppercase tracking-wider text-wa-text-secondary mb-1">
                About / Bio
              </p>
              <p className="text-sm text-wa-text-primary whitespace-pre-wrap">
                {resolvedProfile?.bio || 'Hey there! I am using Zookd Messenger.'}
              </p>
            </div>

            {phoneNumber && (
              <div className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] uppercase tracking-wider text-wa-text-secondary mb-0.5">
                    Phone Number
                  </p>
                  <p className="text-sm font-mono text-wa-text-primary">{phoneNumber}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(phoneNumber, 'phone')}
                  className="p-2 rounded-lg hover:bg-wa-bg-active text-wa-text-secondary hover:text-wa-text-primary"
                  title="Copy phone number"
                >
                  {copiedField === 'phone' ? (
                    <Check className="w-4 h-4 text-wa-green" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </div>
            )}

            {username && (
              <div className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] uppercase tracking-wider text-wa-text-secondary mb-0.5">
                    Username
                  </p>
                  <p className="text-sm text-wa-text-primary">@{username}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(`@${username}`, 'username')}
                  className="p-2 rounded-lg hover:bg-wa-bg-active text-wa-text-secondary hover:text-wa-text-primary"
                  title="Copy username"
                >
                  {copiedField === 'username' ? (
                    <Check className="w-4 h-4 text-wa-green" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </div>
            )}
          </div>

          {/* 3. Shared Media, Docs & Links */}
          <div className="bg-wa-bg-panel border border-wa-border rounded-2xl p-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-wa-text-secondary">
                Shared Media, Docs & Links
              </p>
            </div>

            <div className="grid grid-cols-3 gap-1.5 bg-wa-bg-header p-1 rounded-xl border border-wa-border mb-3">
              <button
                type="button"
                onClick={() => setMediaTab('media')}
                className={`py-1.5 text-xs font-medium rounded-lg transition-colors ${
                  mediaTab === 'media'
                    ? 'bg-wa-green text-white'
                    : 'text-wa-text-secondary hover:text-wa-text-primary'
                }`}
              >
                Media ({mediaItems.length})
              </button>
              <button
                type="button"
                onClick={() => setMediaTab('docs')}
                className={`py-1.5 text-xs font-medium rounded-lg transition-colors ${
                  mediaTab === 'docs'
                    ? 'bg-wa-green text-white'
                    : 'text-wa-text-secondary hover:text-wa-text-primary'
                }`}
              >
                Docs ({docItems.length})
              </button>
              <button
                type="button"
                onClick={() => setMediaTab('links')}
                className={`py-1.5 text-xs font-medium rounded-lg transition-colors ${
                  mediaTab === 'links'
                    ? 'bg-wa-green text-white'
                    : 'text-wa-text-secondary hover:text-wa-text-primary'
                }`}
              >
                Links ({linkItems.length})
              </button>
            </div>

            {mediaTab === 'media' && (
              mediaItems.length === 0 ? (
                <p className="text-xs text-wa-text-muted text-center py-5">
                  No shared photos, videos, or voice notes yet.
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
                  {mediaItems.map((item) => (
                    <SharedMediaPreview
                      key={item.id}
                      item={item}
                      apiBaseUrl=""
                      onOpen={() => openViewerForId(item.id)}
                    />
                  ))}
                </div>
              )
            )}

            {mediaTab === 'docs' && (
              docItems.length === 0 ? (
                <p className="text-xs text-wa-text-muted text-center py-5">
                  No shared documents yet.
                </p>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {docItems.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => openViewerForId(item.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') openViewerForId(item.id);
                      }}
                      className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-wa-bg-header border border-wa-border hover:border-wa-green/60 cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="w-4 h-4 text-wa-green shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-wa-text-primary truncate">
                            {item.fileName}
                          </p>
                          <p className="text-[10px] text-wa-text-secondary">
                            {formatFileSize(item.fileSize)}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDownloadDoc(item);
                        }}
                        className="p-1.5 rounded-lg hover:bg-wa-bg-active text-wa-green shrink-0"
                        title="Download file"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )
            )}

            {mediaTab === 'links' && (
              linkItems.length === 0 ? (
                <p className="text-xs text-wa-text-muted text-center py-5">
                  No shared links yet.
                </p>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {linkItems.map((link) => (
                    <a
                      key={link.id}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-wa-bg-header border border-wa-border hover:border-wa-green/60 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Link2 className="w-4 h-4 text-wa-green shrink-0" />
                        <span className="text-xs text-wa-green truncate">{link.url}</span>
                      </div>
                      <ExternalLink className="w-3.5 h-3.5 text-wa-text-secondary shrink-0" />
                    </a>
                  ))}
                </div>
              )
            )}
          </div>

          {/* 4. Privacy & Relationship Controls */}
          <div className="bg-wa-bg-panel border border-wa-border rounded-2xl divide-y divide-wa-border overflow-hidden">
            <button
              type="button"
              onClick={() => {
                onArchiveToggle();
                onClose();
              }}
              className="w-full px-4 py-3 flex items-center gap-3 text-sm text-wa-text-primary hover:bg-wa-bg-active transition-colors"
            >
              <Archive className="w-4 h-4 text-wa-text-secondary" />
              <span>{conversation.isArchived ? 'Unarchive Chat' : 'Archive Chat'}</span>
            </button>

            <button
              type="button"
              disabled={busyAction === 'block' || loading}
              onClick={handleToggleBlock}
              className={`w-full px-4 py-3 flex items-center gap-3 text-sm hover:bg-wa-bg-active transition-colors ${
                profileData?.isBlockedByMe ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {profileData?.isBlockedByMe ? (
                <UserCheck className="w-4 h-4" />
              ) : (
                <Ban className="w-4 h-4" />
              )}
              <span>
                {busyAction === 'block'
                  ? 'Updating block status...'
                  : profileData?.isBlockedByMe
                  ? `Unblock ${displayName}`
                  : `Block ${displayName}`}
              </span>
            </button>

            {profileData?.isFriend && (
              <button
                type="button"
                disabled={busyAction === 'unfriend'}
                onClick={handleRemoveFriend}
                className="w-full px-4 py-3 flex items-center gap-3 text-sm text-amber-400 hover:bg-wa-bg-active transition-colors"
              >
                <UserMinus className="w-4 h-4" />
                <span>
                  {busyAction === 'unfriend' ? 'Removing friend...' : `Remove ${displayName} from Friends`}
                </span>
              </button>
            )}

            {!confirmPermanentDelete ? (
              <button
                type="button"
                onClick={() => setConfirmPermanentDelete(true)}
                className="w-full px-4 py-3 flex items-center gap-3 text-sm text-red-400 hover:bg-red-500/10 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete Conversation & Shared Files Permanently</span>
              </button>
            ) : (
              <div className="p-4 bg-red-500/10 space-y-3">
                <p className="text-xs font-semibold text-red-400">
                  Permanently Delete Everything for Everyone?
                </p>
                <p className="text-xs text-wa-text-secondary leading-5">
                  This permanently erases the entire conversation, all messages, and all shared files/media from your account, {displayName}&apos;s account, all connected devices, and the server. There is no backup or recovery.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyAction === 'delete'}
                    onClick={handlePermanentDelete}
                    className="flex-1 py-2 px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {busyAction === 'delete' ? 'Deleting Everywhere...' : 'Delete Permanently'}
                  </button>
                  <button
                    type="button"
                    disabled={busyAction === 'delete'}
                    onClick={() => setConfirmPermanentDelete(false)}
                    className="py-2 px-3 rounded-lg bg-wa-bg-header border border-wa-border text-wa-text-secondary text-xs hover:text-wa-text-primary"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 5. End-to-End Encryption Verification Code (placed AFTER profile details, media & privacy/delete controls) */}
          <div className="bg-wa-bg-panel border border-wa-border rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={handleToggleSafetyCode}
              className="w-full p-4 flex items-center justify-between text-left hover:bg-wa-bg-active/60 transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-wa-green/15 flex items-center justify-center text-wa-green shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-medium text-wa-text-primary flex items-center gap-1.5">
                    Encryption & Verification Code
                    <Lock className="w-3.5 h-3.5 text-wa-green" />
                  </p>
                  <p className="text-xs text-wa-text-secondary">
                    Tap to verify 60-digit E2EE safety number
                  </p>
                </div>
              </div>
              {showSafetyCode ? (
                <ChevronUp className="w-4 h-4 text-wa-text-secondary" />
              ) : (
                <ChevronDown className="w-4 h-4 text-wa-text-secondary" />
              )}
            </button>

            {showSafetyCode && (
              <div className="px-4 pb-4 pt-1 border-t border-wa-border space-y-2.5">
                <p className="text-xs text-wa-text-secondary">
                  Compare this 60-digit safety number with {displayName} to verify end-to-end encryption keys:
                </p>
                <div className="bg-wa-bg-header border border-wa-border rounded-xl p-3.5 font-mono text-sm text-wa-green tracking-widest leading-7 text-center">
                  {loadingSafety
                    ? 'Calculating safety number...'
                    : safetyNumber || 'Peer has not registered an active E2EE device key yet.'}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <MediaViewerModal
        isOpen={viewerIndex !== null}
        items={viewerItems}
        initialIndex={viewerIndex ?? 0}
        onClose={() => setViewerIndex(null)}
      />
    </div>
  );
};
