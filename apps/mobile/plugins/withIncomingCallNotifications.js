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
const BG_SERVICE_NAME = 'com.zookd.messenger.ZookdBackgroundCallService';
const RECEIVER_NAME = 'com.zookd.messenger.ZookdCallActionReceiver';
const BOOT_RECEIVER_NAME = 'com.zookd.messenger.ZookdBootReceiver';

function readLiveKotlin(filename) {
  const filePath = path.join(
    __dirname,
    '../android/app/src/main/java/com/zookd/messenger',
    filename
  );
  if (fs.existsSync(filePath)) {
    return fs.readFileSync(filePath, 'utf8');
  }
  return null;
}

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
      'android.permission.FOREGROUND_SERVICE_REMOTE_MESSAGING',
      'android.permission.RECEIVE_BOOT_COMPLETED',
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
      if (
        !services.some(
          (item) =>
            item.$?.['android:name'] === ONGOING_SERVICE_NAME ||
            item.$?.['android:name'] === '.ZookdCallForegroundService'
        )
      ) {
        services.push({
          $: {
            'android:name': ONGOING_SERVICE_NAME,
            'android:exported': 'false',
            'android:foregroundServiceType': 'microphone',
          },
        });
      }
      if (
        !services.some(
          (item) =>
            item.$?.['android:name'] === BG_SERVICE_NAME ||
            item.$?.['android:name'] === '.ZookdBackgroundCallService'
        )
      ) {
        services.push({
          $: {
            'android:name': BG_SERVICE_NAME,
            'android:exported': 'false',
            'android:stopWithTask': 'false',
            'android:foregroundServiceType': 'remoteMessaging',
          },
        });
      }
      if (
        !services.some(
          (item) => item.$?.['android:name'] === 'expo.modules.notifications.service.ExpoFirebaseMessagingService'
        )
      ) {
        services.push({
          $: {
            'android:name': 'expo.modules.notifications.service.ExpoFirebaseMessagingService',
            'tools:node': 'remove',
          },
        });
      }

      const receivers = (app.receiver = app.receiver || []);
      if (!receivers.some((item) => item.$?.['android:name'] === RECEIVER_NAME)) {
        receivers.push({
          $: {
            'android:name': RECEIVER_NAME,
            'android:exported': 'false',
          },
        });
      }
      if (!receivers.some((item) => item.$?.['android:name'] === BOOT_RECEIVER_NAME)) {
        receivers.push({
          $: {
            'android:name': BOOT_RECEIVER_NAME,
            'android:exported': 'true',
          },
          'intent-filter': [
            {
              action: [
                { $: { 'android:name': 'android.intent.action.BOOT_COMPLETED' } },
                { $: { 'android:name': 'android.intent.action.MY_PACKAGE_REPLACED' } },
                { $: { 'android:name': 'android.intent.action.QUICKBOOT_POWERON' } },
              ],
            },
          ],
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
    if (!cfg.modResults.contents.includes('com.google.mlkit:translate')) {
      cfg.modResults.contents = cfg.modResults.contents.replace(
        'dependencies {',
        'dependencies {\n    implementation("com.google.mlkit:translate:17.0.3")\n    implementation("com.google.mlkit:language-id:17.0.6")'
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
      for (const fileName of [
        'ZookdRingtonePlayer.kt',
        'ZookdMediaRelayEngine.kt',
        'ZookdOnDeviceTranslator.kt',
        'ZookdSpeechTranscriber.kt',
        'ZookdCallNotificationHelper.kt',
        'ZookdCallActionReceiver.kt',
        'ZookdBackgroundCallService.kt',
        'ZookdBootReceiver.kt',
        'ZookdFirebaseMessagingService.kt',
        'ZookdCallForegroundService.kt',
        'CallAudioBridgeModule.kt',
        'CallAudioBridgePackage.kt',
      ]) {
        const content = readLiveKotlin(fileName);
        if (content) {
          fs.writeFileSync(path.join(sourceDir, fileName), content, 'utf8');
        }
      }
      return cfg;
    },
  ]);
};
