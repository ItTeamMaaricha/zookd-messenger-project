const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withAppBuildGradle,
  withMainApplication,
  withDangerousMod,
} = require('expo/config-plugins');

const SERVICE_NAME = 'com.zookd.messenger.ZookdFirebaseMessagingService';
const ONGOING_SERVICE_NAME = 'com.zookd.messenger.ZookdCallForegroundService';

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
    val callType = if (data["callType"] == "VIDEO") "VIDEO" else "AUDIO"
    val isVideo = callType == "VIDEO"
    val title = data["title"] ?: callerName
    val body = data["body"] ?: if (isGroup) {
      if (isVideo) "Incoming group video call" else "Incoming group voice call"
    } else {
      if (isVideo) "Incoming video call" else "Incoming voice call"
    }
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
      .appendQueryParameter("callType", if (data["callType"] == "VIDEO") "VIDEO" else "AUDIO")
      .appendQueryParameter("callSessionId", callSessionId)
      .apply {
        data["callerAvatarUrl"]?.let { appendQueryParameter("avatarUrl", it) }
        data["conversationId"]?.let { appendQueryParameter("conversationId", it) }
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

const ONGOING_CALL_SERVICE_KT = `package com.zookd.messenger

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Person
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.os.IBinder

class ZookdCallForegroundService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      stopForeground(STOP_FOREGROUND_REMOVE)
      stopSelf()
      return START_NOT_STICKY
    }

    val callId = intent?.getStringExtra(EXTRA_CALL_ID) ?: "active"
    val callerName = intent?.getStringExtra(EXTRA_CALLER_NAME) ?: "Zookd Messenger"
    val recipientId = intent?.getStringExtra(EXTRA_RECIPIENT_ID).orEmpty()
    val isGroup = intent?.getBooleanExtra(EXTRA_IS_GROUP, false) ?: false

    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    ensureChannel(manager)

    val openUri = Uri.Builder()
      .scheme("zookd")
      .authority("call")
      .appendPath(callId)
      .appendQueryParameter("name", callerName)
      .appendQueryParameter("recipientId", recipientId)
      .appendQueryParameter("isGroup", isGroup.toString())
      .build()

    val openIntent = Intent(this, MainActivity::class.java).apply {
      action = Intent.ACTION_VIEW
      data = openUri
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    }

    val hangupUri = Uri.Builder()
      .scheme("zookd")
      .authority("call")
      .appendPath(callId)
      .appendQueryParameter("callAction", "hangup")
      .appendQueryParameter("name", callerName)
      .appendQueryParameter("recipientId", recipientId)
      .appendQueryParameter("isGroup", isGroup.toString())
      .build()

    val hangupIntent = Intent(this, MainActivity::class.java).apply {
      action = Intent.ACTION_VIEW
      data = hangupUri
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    }

    val openPending = PendingIntent.getActivity(
      this,
      callId.hashCode() + 10,
      openIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val hangupPending = PendingIntent.getActivity(
      this,
      callId.hashCode() + 11,
      hangupIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL_ID)
    } else {
      Notification.Builder(this)
    }

    builder
      .setSmallIcon(R.drawable.notification_icon)
      .setColor(0xFF00A884.toInt())
      .setCategory(Notification.CATEGORY_CALL)
      .setContentTitle(callerName)
      .setContentText(if (isGroup) "Ongoing encrypted group voice call" else "Ongoing encrypted voice call")
      .setContentIntent(openPending)
      .setOngoing(true)
      .setUsesChronometer(true)
      .setWhen(System.currentTimeMillis())

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val person = Person.Builder().setName(callerName).setImportant(true).build()
      builder.setStyle(Notification.CallStyle.forOngoingCall(person, hangupPending))
    } else {
      builder.addAction(android.R.drawable.ic_menu_close_clear_cancel, "Hang Up", hangupPending)
    }

    val notification = builder.build()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }

    return START_STICKY
  }

  private fun ensureChannel(manager: NotificationManager) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.getNotificationChannel(CHANNEL_ID) == null) {
      val channel = NotificationChannel(
        CHANNEL_ID,
        "Ongoing Voice Calls",
        NotificationManager.IMPORTANCE_LOW
      ).apply {
        description = "Keeps encrypted voice call audio active in the background"
        setShowBadge(false)
      }
      manager.createNotificationChannel(channel)
    }
  }

  companion object {
    const val CHANNEL_ID = "ongoing_calls"
    const val NOTIFICATION_ID = 4201
    const val ACTION_START = "com.zookd.messenger.CALL_START_FOREGROUND"
    const val ACTION_STOP = "com.zookd.messenger.CALL_STOP_FOREGROUND"
    const val EXTRA_CALL_ID = "callId"
    const val EXTRA_CALLER_NAME = "callerName"
    const val EXTRA_RECIPIENT_ID = "recipientId"
    const val EXTRA_IS_GROUP = "isGroup"
  }
}
`;

const CALL_AUDIO_BRIDGE_MODULE_KT = `package com.zookd.messenger

import android.content.Context
import android.content.Intent
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class CallAudioBridgeModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "CallAudioBridge"

  @ReactMethod
  fun startOngoingCallService(
    callId: String,
    callerName: String,
    isGroup: Boolean,
    recipientId: String,
    promise: Promise
  ) {
    try {
      val intent = Intent(reactContext, ZookdCallForegroundService::class.java).apply {
        action = ZookdCallForegroundService.ACTION_START
        putExtra(ZookdCallForegroundService.EXTRA_CALL_ID, callId)
        putExtra(ZookdCallForegroundService.EXTRA_CALLER_NAME, callerName)
        putExtra(ZookdCallForegroundService.EXTRA_IS_GROUP, isGroup)
        putExtra(ZookdCallForegroundService.EXTRA_RECIPIENT_ID, recipientId)
      }
      ContextCompat.startForegroundService(reactContext, intent)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun stopOngoingCallService(promise: Promise) {
    try {
      val intent = Intent(reactContext, ZookdCallForegroundService::class.java).apply {
        action = ZookdCallForegroundService.ACTION_STOP
      }
      reactContext.stopService(intent)
      val audioManager = reactContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
      @Suppress("DEPRECATION")
      audioManager.isSpeakerphoneOn = false
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        audioManager.clearCommunicationDevice()
      } else {
        @Suppress("DEPRECATION")
        audioManager.stopBluetoothSco()
        @Suppress("DEPRECATION")
        audioManager.isBluetoothScoOn = false
      }
      audioManager.mode = AudioManager.MODE_NORMAL
      promise.resolve(true)
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun getAvailableAudioRoutes(promise: Promise) {
    try {
      val audioManager = reactContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
      val routes = Arguments.createArray()
      routes.pushString("EARPIECE")
      routes.pushString("SPEAKER")

      var hasWired = false
      var hasBluetooth = false
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        val devices = audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS)
        for (dev in devices) {
          when (dev.type) {
            AudioDeviceInfo.TYPE_WIRED_HEADSET,
            AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
            AudioDeviceInfo.TYPE_USB_HEADSET -> hasWired = true
            AudioDeviceInfo.TYPE_BLUETOOTH_SCO,
            AudioDeviceInfo.TYPE_BLUETOOTH_A2DP,
            AudioDeviceInfo.TYPE_BLE_HEADSET -> hasBluetooth = true
          }
        }
      }
      if (hasWired) routes.pushString("WIRED_HEADSET")
      if (hasBluetooth) routes.pushString("BLUETOOTH")
      promise.resolve(routes)
    } catch (e: Exception) {
      promise.resolve(Arguments.createArray().apply {
        pushString("EARPIECE")
        pushString("SPEAKER")
      })
    }
  }

  @ReactMethod
  fun setAudioRoute(route: String, promise: Promise) {
    try {
      val audioManager = reactContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
      audioManager.mode = AudioManager.MODE_IN_COMMUNICATION

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val devices = audioManager.availableCommunicationDevices
        val targetType = when (route.uppercase()) {
          "SPEAKER" -> AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
          "BLUETOOTH" -> AudioDeviceInfo.TYPE_BLUETOOTH_SCO
          "WIRED_HEADSET" -> AudioDeviceInfo.TYPE_WIRED_HEADSET
          else -> AudioDeviceInfo.TYPE_BUILTIN_EARPIECE
        }
        val match = devices.firstOrNull {
          it.type == targetType ||
            (route.uppercase() == "WIRED_HEADSET" &&
              (it.type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES || it.type == AudioDeviceInfo.TYPE_USB_HEADSET)) ||
            (route.uppercase() == "BLUETOOTH" && it.type == AudioDeviceInfo.TYPE_BLE_HEADSET)
        }
        if (match != null) {
          audioManager.setCommunicationDevice(match)
          promise.resolve(route.uppercase())
          return
        }
      }

      @Suppress("DEPRECATION")
      when (route.uppercase()) {
        "SPEAKER" -> {
          audioManager.stopBluetoothSco()
          audioManager.isBluetoothScoOn = false
          audioManager.isSpeakerphoneOn = true
        }
        "BLUETOOTH" -> {
          audioManager.isSpeakerphoneOn = false
          audioManager.startBluetoothSco()
          audioManager.isBluetoothScoOn = true
        }
        else -> {
          audioManager.stopBluetoothSco()
          audioManager.isBluetoothScoOn = false
          audioManager.isSpeakerphoneOn = false
        }
      }
      promise.resolve(route.uppercase())
    } catch (e: Exception) {
      promise.reject("AUDIO_ROUTE_ERROR", e.message ?: "Failed to switch audio route", e)
    }
  }
}
`;

const CALL_AUDIO_BRIDGE_PACKAGE_KT = `package com.zookd.messenger

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class CallAudioBridgePackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> {
    return listOf(CallAudioBridgeModule(reactContext))
  }

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> {
    return emptyList()
  }
}
`;

module.exports = function withIncomingCallNotifications(config) {
  config = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    const permissions = (manifest['uses-permission'] = manifest['uses-permission'] || []);
    for (const permission of [
      'android.permission.CAMERA',
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.USE_FULL_SCREEN_INTENT',
      'android.permission.WAKE_LOCK',
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.FOREGROUND_SERVICE_MICROPHONE',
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
      if (!services.some((item) => item.$?.['android:name'] === ONGOING_SERVICE_NAME || item.$?.['android:name'] === '.ZookdCallForegroundService')) {
        services.push({
          $: {
            'android:name': ONGOING_SERVICE_NAME,
            'android:exported': 'false',
            'android:foregroundServiceType': 'microphone',
          },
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

  config = withMainApplication(config, (cfg) => {
    if (!cfg.modResults.contents.includes('CallAudioBridgePackage()')) {
      cfg.modResults.contents = cfg.modResults.contents.replace(
        'packages.add(ExpoModulesPackage())',
        'packages.add(ExpoModulesPackage())\n            packages.add(CallAudioBridgePackage())'
      );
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
      fs.writeFileSync(
        path.join(sourceDir, 'ZookdCallForegroundService.kt'),
        ONGOING_CALL_SERVICE_KT,
        'utf8'
      );
      fs.writeFileSync(
        path.join(sourceDir, 'CallAudioBridgeModule.kt'),
        CALL_AUDIO_BRIDGE_MODULE_KT,
        'utf8'
      );
      fs.writeFileSync(
        path.join(sourceDir, 'CallAudioBridgePackage.kt'),
        CALL_AUDIO_BRIDGE_PACKAGE_KT,
        'utf8'
      );
      return cfg;
    },
  ]);
};
