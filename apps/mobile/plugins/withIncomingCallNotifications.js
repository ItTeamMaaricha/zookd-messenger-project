const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withAppBuildGradle, withDangerousMod } = require('expo/config-plugins');

const SERVICE_NAME = 'com.zookd.messenger.ZookdFirebaseMessagingService';

const INCOMING_CALL_SERVICE_KT = `package com.zookd.messenger

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Person
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import com.google.firebase.messaging.RemoteMessage
import expo.modules.notifications.service.ExpoFirebaseMessagingService

class ZookdFirebaseMessagingService : ExpoFirebaseMessagingService() {
  override fun onMessageReceived(remoteMessage: RemoteMessage) {
    val data = remoteMessage.data
    when (data["type"]) {
      "CALL_INCOMING", "CALL_GROUP_INVITE" -> showIncomingCall(data)
      "CALL_DISMISS" -> dismissIncomingCall(data["callId"])
      else -> super.onMessageReceived(remoteMessage)
    }
  }

  private fun showIncomingCall(data: Map<String, String>) {
    val callId = data["callId"] ?: return
    val callerId = data["callerId"] ?: data["inviterId"].orEmpty()
    val callSessionId = data["callSessionId"] ?: callId
    val isGroup = data["type"] == "CALL_GROUP_INVITE"
    val callerName = data["callerName"] ?: data["title"] ?: "Zookd Messenger"
    val notificationManager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    createIncomingCallChannel(notificationManager)

    val ringingIntent = callIntent(callId, callSessionId, callerId, callerName, data, "ring")
    val answerIntent = callIntent(callId, callSessionId, callerId, callerName, data, "answer")
    val declineIntent = callIntent(callId, callSessionId, callerId, callerName, data, "decline")
    val requestCode = callId.hashCode()
    val ringingPendingIntent = PendingIntent.getActivity(
      this,
      requestCode,
      ringingIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val answerPendingIntent = PendingIntent.getActivity(
      this,
      requestCode + 1,
      answerIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val declinePendingIntent = PendingIntent.getActivity(
      this,
      requestCode + 2,
      declineIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val person = Person.Builder().setName(callerName).setImportant(true).build()
    val title = data["title"] ?: callerName
    val body = data["body"] ?: if (isGroup) "Incoming group voice call" else "Incoming voice call"
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, INCOMING_CALL_CHANNEL)
    } else {
      Notification.Builder(this)
    }
    builder
      .setSmallIcon(R.drawable.notification_icon)
      .setColor(0xFF00A884.toInt())
      .setCategory(Notification.CATEGORY_CALL)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setContentTitle(title)
      .setContentText(body)
      .setContentIntent(ringingPendingIntent)
      .setOngoing(true)
      .setAutoCancel(false)

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      builder.setTimeoutAfter(45_000L)
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
        builder.setColorized(true)
      }
    } else {
      builder
        .setPriority(Notification.PRIORITY_MAX)
        .setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE))
        .setVibrate(longArrayOf(0, 900, 450, 900))
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      builder.setStyle(Notification.CallStyle.forIncomingCall(person, declinePendingIntent, answerPendingIntent))
    } else {
      builder
        .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Decline", declinePendingIntent)
        .addAction(android.R.drawable.sym_action_call, "Answer", answerPendingIntent)
    }

    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE ||
      notificationManager.canUseFullScreenIntent()
    ) {
      builder.setFullScreenIntent(ringingPendingIntent, true)
    }

    notificationManager.notify(notificationTag(callId), 1, builder.build())
  }

  private fun callIntent(
    callId: String,
    callSessionId: String,
    callerId: String,
    callerName: String,
    data: Map<String, String>,
    action: String
  ): Intent {
    val uri = Uri.Builder()
      .scheme("zookd")
      .authority("call")
      .appendPath(callId)
      .appendQueryParameter("direction", "incoming")
      .appendQueryParameter("callAction", action)
      .appendQueryParameter("recipientId", callerId)
      .appendQueryParameter("name", callerName)
      .appendQueryParameter("isGroup", (data["type"] == "CALL_GROUP_INVITE").toString())
      .appendQueryParameter("callSessionId", callSessionId)
      .apply {
        data["callerAvatarUrl"]?.let { appendQueryParameter("avatarUrl", it) }
        data["conversationId"]?.let { appendQueryParameter("conversationId", it) }
        data["e2eeKeySalt"]?.let { appendQueryParameter("e2eeKeySalt", it) }
      }
      .build()

    return Intent(this, MainActivity::class.java).apply {
      this.action = Intent.ACTION_VIEW
      this.data = uri
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    }
  }

  private fun createIncomingCallChannel(notificationManager: NotificationManager) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O ||
      notificationManager.getNotificationChannel(INCOMING_CALL_CHANNEL) != null
    ) return

    val ringtone = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
    val audioAttributes = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()
    val channel = NotificationChannel(
      INCOMING_CALL_CHANNEL,
      "Incoming Calls",
      NotificationManager.IMPORTANCE_HIGH
    ).apply {
      description = "Incoming Zookd voice calls"
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      enableVibration(true)
      vibrationPattern = longArrayOf(0, 900, 450, 900)
      setSound(ringtone, audioAttributes)
    }
    notificationManager.createNotificationChannel(channel)
  }

  private fun dismissIncomingCall(callId: String?) {
    if (callId.isNullOrBlank()) return
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    manager.cancel(notificationTag(callId), 1)
  }

  private fun notificationTag(callId: String) = "zookd-call-$callId"

  companion object {
    private const val INCOMING_CALL_CHANNEL = "incoming_calls"
  }
}
`;

module.exports = function withIncomingCallNotifications(config) {
  config = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    const permissions = (manifest['uses-permission'] = manifest['uses-permission'] || []);
    for (const permission of [
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.USE_FULL_SCREEN_INTENT',
      'android.permission.WAKE_LOCK',
    ]) {
      if (!permissions.some((item) => item.$?.['android:name'] === permission)) {
        permissions.push({ $: { 'android:name': permission } });
      }
    }

    const app = manifest.application?.[0];
    if (app) {
      const services = (app.service = app.service || []);
      if (!services.some((item) => item.$?.['android:name'] === SERVICE_NAME)) {
        services.push({
          $: {
            'android:name': SERVICE_NAME,
            'android:exported': 'false',
          },
          'intent-filter': [
            {
              $: { 'android:priority': '0' },
              action: [{ $: { 'android:name': 'com.google.firebase.MESSAGING_EVENT' } }],
            },
          ],
        });
      }
      if (!services.some((item) => item.$?.['android:name'] === 'expo.modules.notifications.service.ExpoFirebaseMessagingService')) {
        services.push({
          $: {
            'android:name': 'expo.modules.notifications.service.ExpoFirebaseMessagingService',
            'tools:node': 'remove',
          },
        });
      }
    }
    return cfg;
  });

  config = withAppBuildGradle(config, (cfg) => {
    if (!cfg.modResults.contents.includes('com.google.firebase:firebase-messaging')) {
      cfg.modResults.contents = cfg.modResults.contents.replace(
        'dependencies {',
        'dependencies {\n    implementation("com.google.firebase:firebase-messaging:24.1.0")'
      );
    }
    return cfg;
  });

  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const packageName = cfg.android?.package || 'com.zookd.messenger';
      const packagePath = packageName.split('.').join(path.sep);
      const sourceDir = path.join(
        cfg.modRequest.platformProjectRoot,
        'app/src/main/java',
        packagePath
      );
      fs.mkdirSync(sourceDir, { recursive: true });
      fs.writeFileSync(
        path.join(sourceDir, 'ZookdFirebaseMessagingService.kt'),
        INCOMING_CALL_SERVICE_KT,
        'utf8'
      );
      return cfg;
    },
  ]);
};
