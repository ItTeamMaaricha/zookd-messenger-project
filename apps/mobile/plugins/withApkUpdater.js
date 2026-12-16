const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withMainApplication,
  withDangerousMod,
} = require('@expo/config-plugins');

const APK_PROVIDER_PATHS_XML = `<?xml version="1.0" encoding="utf-8"?>
<paths xmlns:android="http://schemas.android.com/apk/res/android">
    <cache-path name="apk_cache" path="." />
    <files-path name="apk_files" path="." />
    <external-cache-path name="apk_external_cache" path="." />
    <external-files-path name="apk_external_files" path="." />
</paths>
`;

const APK_FILE_PROVIDER_KT = `package com.zookd.messenger

import androidx.core.content.FileProvider

/**
 * Dedicated FileProvider subclass for APK self-updates so its manifest entry
 * never collides with Expo/React Native library FileProviders.
 */
class ApkFileProvider : FileProvider()
`;

const APK_UPDATER_MODULE_KT = `package com.zookd.messenger

import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest

class ApkUpdaterModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "ApkUpdater"

    private fun resolveLocalFile(uriOrPath: String): File {
        val cleanPath = if (uriOrPath.startsWith("file://")) {
            Uri.parse(uriOrPath).path ?: uriOrPath.removePrefix("file://")
        } else {
            uriOrPath
        }
        return File(cleanPath)
    }

    @ReactMethod
    fun getInstalledVersion(promise: Promise) {
        try {
            val pm = reactContext.packageManager
            val pkgName = reactContext.packageName
            val pkgInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(pkgName, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(pkgName, 0)
            }

            val versionCode: Double = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                pkgInfo.longVersionCode.toDouble()
            } else {
                @Suppress("DEPRECATION")
                pkgInfo.versionCode.toDouble()
            }

            val map = Arguments.createMap().apply {
                putString("packageName", pkgName)
                putString("versionName", pkgInfo.versionName ?: "1.0.0")
                putDouble("versionCode", versionCode)
            }
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("VERSION_ERROR", e.message ?: "Failed to read installed version", e)
        }
    }

    @ReactMethod
    fun canRequestPackageInstalls(promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                promise.resolve(reactContext.packageManager.canRequestPackageInstalls())
            } else {
                promise.resolve(true)
            }
        } catch (e: Exception) {
            promise.reject("PERMISSION_CHECK_ERROR", e.message ?: "Failed to inspect install permission", e)
        }
    }

    @ReactMethod
    fun openUnknownAppSourcesSettings(promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val intent = Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:\${reactContext.packageName}")
                ).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                reactContext.startActivity(intent)
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SETTINGS_ERROR", e.message ?: "Unable to open install unknown apps settings", e)
        }
    }

    @ReactMethod
    fun computeFileSha256(uriOrPath: String, promise: Promise) {
        Thread {
            try {
                val file = resolveLocalFile(uriOrPath)
                if (!file.exists()) {
                    promise.reject("FILE_NOT_FOUND", "Downloaded APK not found at \${file.absolutePath}")
                    return@Thread
                }
                val digest = MessageDigest.getInstance("SHA-256")
                val buffer = ByteArray(64 * 1024)
                FileInputStream(file).use { input ->
                    var read = input.read(buffer)
                    while (read != -1) {
                        digest.update(buffer, 0, read)
                        read = input.read(buffer)
                    }
                }
                val hex = digest.digest().joinToString("") { "%02x".format(it) }
                promise.resolve(hex)
            } catch (e: Exception) {
                promise.reject("HASH_ERROR", e.message ?: "Failed to verify APK checksum", e)
            }
        }.start()
    }

    @ReactMethod
    fun installApk(uriOrPath: String, promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                !reactContext.packageManager.canRequestPackageInstalls()
            ) {
                promise.reject(
                    "PERMISSION_REQUIRED",
                    "Allow installing unknown apps for Zookd Messenger to continue updating."
                )
                return
            }

            val file = resolveLocalFile(uriOrPath)
            if (!file.exists() || file.length() <= 0L) {
                promise.reject("FILE_NOT_FOUND", "APK file is missing or empty")
                return
            }

            val contentUri: Uri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                FileProvider.getUriForFile(
                    reactContext,
                    "\${reactContext.packageName}.apkprovider",
                    file
                )
            } else {
                Uri.fromFile(file)
            }

            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(contentUri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                putExtra(Intent.EXTRA_NOT_UNKNOWN_SOURCE, true)
                putExtra(Intent.EXTRA_RETURN_RESULT, true)
            }

            val activity = reactContext.currentActivity
            if (activity != null) {
                activity.startActivity(intent)
            } else {
                reactContext.startActivity(intent)
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("INSTALL_ERROR", e.message ?: "Failed to launch Android package installer", e)
        }
    }
}
`;

const APK_UPDATER_PACKAGE_KT = `package com.zookd.messenger

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class ApkUpdaterPackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> {
        return listOf(ApkUpdaterModule(reactContext))
    }

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> {
        return emptyList()
    }
}
`;

module.exports = function withApkUpdater(config) {
  config = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    const perms = (manifest['uses-permission'] = manifest['uses-permission'] || []);
    if (!perms.some((p) => p.$?.['android:name'] === 'android.permission.REQUEST_INSTALL_PACKAGES')) {
      perms.push({ $: { 'android:name': 'android.permission.REQUEST_INSTALL_PACKAGES' } });
    }

    const app = manifest.application?.[0];
    if (app) {
      const providers = (app.provider = app.provider || []);
      const hasProvider = providers.some(
        (p) => p.$?.['android:authorities'] === '${applicationId}.apkprovider'
      );
      if (!hasProvider) {
        providers.push({
          $: {
            'android:name': '.ApkFileProvider',
            'android:authorities': '${applicationId}.apkprovider',
            'android:exported': 'false',
            'android:grantUriPermissions': 'true',
          },
          'meta-data': [
            {
              $: {
                'android:name': 'android.support.FILE_PROVIDER_PATHS',
                'android:resource': '@xml/apk_provider_paths',
              },
            },
          ],
        });
      }
    }
    return cfg;
  });

  config = withMainApplication(config, (cfg) => {
    if (!cfg.modResults.contents.includes('ApkUpdaterPackage()')) {
      cfg.modResults.contents = cfg.modResults.contents.replace(
        'packages.add(ExpoModulesPackage())',
        'packages.add(ExpoModulesPackage())\n            packages.add(ApkUpdaterPackage())'
      );
    }
    return cfg;
  });

  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const root = cfg.modRequest.platformProjectRoot;
      const xmlDir = path.join(root, 'app/src/main/res/xml');
      const javaDir = path.join(root, 'app/src/main/java/com/zookd/messenger');
      fs.mkdirSync(xmlDir, { recursive: true });
      fs.mkdirSync(javaDir, { recursive: true });
      fs.writeFileSync(path.join(xmlDir, 'apk_provider_paths.xml'), APK_PROVIDER_PATHS_XML, 'utf8');
      fs.writeFileSync(path.join(javaDir, 'ApkFileProvider.kt'), APK_FILE_PROVIDER_KT, 'utf8');
      fs.writeFileSync(path.join(javaDir, 'ApkUpdaterModule.kt'), APK_UPDATER_MODULE_KT, 'utf8');
      fs.writeFileSync(path.join(javaDir, 'ApkUpdaterPackage.kt'), APK_UPDATER_PACKAGE_KT, 'utf8');
      return cfg;
    },
  ]);

  return config;
};
