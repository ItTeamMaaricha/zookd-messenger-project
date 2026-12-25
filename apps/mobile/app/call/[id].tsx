import React, { useEffect, useRef } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CallType } from '@messenger/shared';
import { useMobileCall } from '../../lib/call-manager';

/**
 * Lightweight deep-link landing route (`zookd://call/<id>?callAction=answer|ring|decline|hangup`).
 * Delegates call state into the global MobileCallProvider (<ActiveCallModal /> / <IncomingCallBanner />)
 * and returns cleanly to the main tabs so Android never hits a Stack transition white screen.
 */
export default function CallDeepLinkScreen() {
  const {
    id,
    recipientId,
    name,
    avatarUrl,
    conversationId,
    isGroup,
    callType,
    callAction,
    e2eeKeySalt,
    callSessionId,
  } = useLocalSearchParams<{
    id: string;
    recipientId?: string;
    name?: string;
    avatarUrl?: string;
    conversationId?: string;
    isGroup?: string;
    callType?: string;
    callAction?: string;
    e2eeKeySalt?: string;
    callSessionId?: string;
  }>();

  const router = useRouter();
  const {
    activeCall,
    acceptIncomingCall,
    rejectIncomingCall,
    restoreCall,
    endCall,
    setIncomingFromExternal,
  } = useMobileCall();
  const handledKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!id) {
      router.replace('/(tabs)');
      return;
    }
    const key = `${id}:${callAction || 'default'}`;
    if (handledKeyRef.current === key) return;
    handledKeyRef.current = key;

    const invite = {
      callId: id,
      callSessionId: callSessionId || id,
      callerId: recipientId || '',
      callerName: name || (isGroup === 'true' ? 'Group Call' : 'Zookd Friend'),
      callerAvatarUrl: avatarUrl || null,
      conversationId: conversationId || null,
      isGroupInvite: isGroup === 'true',
      callType: (callType === 'VIDEO' ? 'VIDEO' : 'AUDIO') as 'AUDIO' | 'VIDEO',
      e2eeKeySalt: e2eeKeySalt || undefined,
    };

    const run = async () => {
      if (callAction === 'hangup') {
        endCall();
      } else if (callAction === 'decline') {
        await rejectIncomingCall(invite);
      } else if (callAction === 'answer') {
        if (activeCall?.callId === id) {
          restoreCall();
        } else {
          await acceptIncomingCall(invite);
        }
      } else if (activeCall?.callId === id) {
        restoreCall();
      } else {
        setIncomingFromExternal(invite);
      }

      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/(tabs)');
      }
    };

    void run();
  }, [
    id,
    callAction,
    callSessionId,
    recipientId,
    name,
    avatarUrl,
    conversationId,
    isGroup,
    callType,
    e2eeKeySalt,
    activeCall?.callId,
    acceptIncomingCall,
    rejectIncomingCall,
    restoreCall,
    endCall,
    setIncomingFromExternal,
    router,
  ]);

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: callType === CallType.VIDEO ? '#0b141a' : '#111b21',
        justifyContent: 'center',
        alignItems: 'center',
      }}
    >
      <ActivityIndicator color="#00a884" size="large" />
    </View>
  );
}
