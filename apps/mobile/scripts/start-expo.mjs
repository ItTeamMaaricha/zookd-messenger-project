import { spawn, spawnSync } from 'child_process';
import fs from 'fs';
import { createRequire } from 'module';
import os from 'os';
import path from 'path';

const require = createRequire(import.meta.url);
const expoCliBin = require.resolve('expo/bin/cli');

const args = process.argv.slice(2).filter((a) => a !== '--');
const wantAndroidOpen = args.includes('--android');
const filteredArgs = args.filter((a) => a !== '--android');

const portFlagIdx = filteredArgs.findIndex((a) => a === '--port' || a === '-p');
const port = portFlagIdx !== -1 && filteredArgs[portFlagIdx + 1] ? filteredArgs[portFlagIdx + 1] : '8081';

function getAndroidSdkDir() {
  return (
    process.env.ANDROID_HOME ||
    process.env.ANDROID_SDK_ROOT ||
    (process.platform === 'win32'
      ? path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk')
      : path.join(os.homedir(), 'Android', 'Sdk'))
  );
}

function findAdb() {
  const sdk = getAndroidSdkDir();
  const bin = path.join(sdk, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
  if (fs.existsSync(bin)) return bin;
  return 'adb';
}

function findEmulatorBin() {
  const sdk = getAndroidSdkDir();
  const bin = path.join(sdk, 'emulator', process.platform === 'win32' ? 'emulator.exe' : 'emulator');
  if (fs.existsSync(bin)) return bin;
  return null;
}

function launchFirstAvailableAvd() {
  const emulatorBin = findEmulatorBin();
  if (!emulatorBin) return null;
  const listRes = spawnSync(emulatorBin, ['-list-avds'], { encoding: 'utf8' });
  if (listRes.status !== 0 || !listRes.stdout) return null;
  const avds = listRes.stdout
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (avds.length === 0) return null;
  const chosen = avds[0];
  console.log(`📱 No Android device connected; cold-booting emulator "${chosen}"...`);
  const emuChild = spawn(emulatorBin, ['-avd', chosen, '-no-snapshot-load'], {
    detached: true,
    stdio: 'ignore',
  });
  emuChild.unref();
  return chosen;
}

function getOnlineAndroidDevice(adb) {
  const res = spawnSync(adb, ['devices'], { encoding: 'utf8' });
  if (res.status !== 0 || !res.stdout) return null;
  const lines = res.stdout.split(/\r?\n/).slice(1);
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed && /\tdevice$/.test(trimmed)) {
      return trimmed.split(/\s+/)[0];
    }
  }
  return null;
}

function areAndroidServicesReady(adb) {
  const boot = spawnSync(adb, ['shell', 'getprop', 'sys.boot_completed'], { encoding: 'utf8' });
  const bootDone = boot.stdout && boot.stdout.trim() === '1';
  if (!bootDone) return false;
  const act = spawnSync(adb, ['shell', 'service', 'check', 'activity'], { encoding: 'utf8' });
  const pkg = spawnSync(adb, ['shell', 'service', 'check', 'package'], { encoding: 'utf8' });
  const actOk = act.stdout && act.stdout.includes('found') && !act.stdout.includes('not found');
  const pkgOk = pkg.stdout && pkg.stdout.includes('found') && !pkg.stdout.includes('not found');
  return Boolean(actOk && pkgOk);
}

async function waitForAndroidServicesReady(adb, maxWaitSec = 25) {
  for (let i = 0; i < maxWaitSec; i++) {
    if (areAndroidServicesReady(adb)) return true;
    if (i === 0) {
      console.log('⏳ Waiting for Android system services (activity & package) to be ready...');
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  console.warn('⚠️ Android system services are still unavailable ("System UI / system_server" hung). Try running: adb reboot');
  return false;
}

const EXPO_GO_SDK52_VERSION = '2.32.20';
// Note: Official Expo-Go-2.32.20.apk declares versionName=2.32.19 inside AndroidManifest.
const EXPO_GO_SDK52_ACCEPTED_VERSIONS = new Set(['2.32.20', '2.32.19']);

function isTargetExpoGoInstalled(adb) {
  const pkgCheck = spawnSync(adb, ['shell', 'pm', 'list', 'packages', 'host.exp.exponent'], {
    encoding: 'utf8',
  });
  if (pkgCheck.status !== 0 || !pkgCheck.stdout || !pkgCheck.stdout.includes('host.exp.exponent')) {
    return false;
  }
  const dump = spawnSync(adb, ['shell', 'dumpsys', 'package', 'host.exp.exponent'], {
    encoding: 'utf8',
  });
  const match = dump.stdout && dump.stdout.match(/versionName=([^\s]+)/);
  const installedVersion = match ? match[1].trim() : '';
  return EXPO_GO_SDK52_ACCEPTED_VERSIONS.has(installedVersion);
}

function ensureExpoGoInstalled(adb) {
  const pkgCheck = spawnSync(adb, ['shell', 'pm', 'list', 'packages', 'host.exp.exponent'], {
    encoding: 'utf8',
  });
  if (pkgCheck.status !== 0) {
    console.warn('⚠️ Unable to query Android package manager yet.');
    return false;
  }
  if (isTargetExpoGoInstalled(adb)) {
    return true;
  }

  const cacheDir = path.join(os.homedir(), '.expo', 'android-apk-cache');
  fs.mkdirSync(cacheDir, { recursive: true });
  const apkPath = path.join(cacheDir, `Expo-Go-${EXPO_GO_SDK52_VERSION}.apk`);

  if (!fs.existsSync(apkPath) || fs.statSync(apkPath).size < 100_000_000) {
    const tmpPath = `${apkPath}.tmp`;
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
    console.log(`Downloading Expo Go SDK 52 (${EXPO_GO_SDK52_VERSION}) APK via curl -4...`);
    const dl = spawnSync(
      process.platform === 'win32' ? 'curl.exe' : 'curl',
      [
        '-4',
        '-fL',
        '--retry',
        '3',
        '--connect-timeout',
        '15',
        '-o',
        tmpPath,
        `https://github.com/expo/expo-go-releases/releases/download/Expo-Go-${EXPO_GO_SDK52_VERSION}/Expo-Go-${EXPO_GO_SDK52_VERSION}.apk`,
      ],
      { stdio: 'inherit' }
    );
    if (dl.status === 0 && fs.existsSync(tmpPath) && fs.statSync(tmpPath).size >= 100_000_000) {
      fs.renameSync(tmpPath, apkPath);
    } else {
      console.warn('⚠️ Could not download Expo Go automatically.');
      return false;
    }
  }

  console.log(`Installing Expo Go ${EXPO_GO_SDK52_VERSION} on Android device/emulator...`);
  const inst = spawnSync(adb, ['install', '-r', '-d', apkPath], { stdio: 'inherit' });
  return inst.status === 0;
}

function setupAdbReverse(adb) {
  for (const p of new Set([port, '8081', '8082', '8083', '4000'])) {
    spawnSync(adb, ['reverse', `tcp:${p}`, `tcp:${p}`], { stdio: 'ignore' });
  }
}

function isDebugNativeAppInstalled(adb) {
  const pkgCheck = spawnSync(adb, ['shell', 'pm', 'list', 'packages', 'com.zookd.messenger'], {
    encoding: 'utf8',
  });
  if (pkgCheck.status !== 0 || !pkgCheck.stdout || !pkgCheck.stdout.includes('package:com.zookd.messenger')) {
    return false;
  }
  const dump = spawnSync(adb, ['shell', 'dumpsys', 'package', 'com.zookd.messenger'], {
    encoding: 'utf8',
  });
  return Boolean(dump.stdout && dump.stdout.includes('DEBUGGABLE'));
}

const adb = findAdb();
const device = getOnlineAndroidDevice(adb);
const useNativeDebugApp = Boolean(device && areAndroidServicesReady(adb) && isDebugNativeAppInstalled(adb));
if (device) {
  setupAdbReverse(adb);
  if (areAndroidServicesReady(adb) && !useNativeDebugApp) {
    ensureExpoGoInstalled(adb);
  }
}

const expoArgs = [expoCliBin, 'start'];
if (wantAndroidOpen && !filteredArgs.includes('--localhost')) {
  expoArgs.push('--localhost');
}
expoArgs.push(...filteredArgs);

const existingNodeOptions = process.env.NODE_OPTIONS || '';
const ipv4NodeFlags = '--dns-result-order=ipv4first --no-network-family-autoselection';
const mergedNodeOptions = existingNodeOptions.includes('ipv4first')
  ? existingNodeOptions
  : `${existingNodeOptions} ${ipv4NodeFlags}`.trim();

const childEnv = {
  ...process.env,
  NODE_OPTIONS: mergedNodeOptions,
  // Work around @expo/cli Node 22+/26 fetch body reuse crash ("Body has already been read")
  // and prevent Expo CLI from uninstalling Expo Go 2.32.19/2.32.20 & hitting "TypeError: fetch failed"
  EXPO_NO_DOCTOR: process.env.EXPO_NO_DOCTOR || '1',
  EXPO_NO_DEPENDENCY_VALIDATION: process.env.EXPO_NO_DEPENDENCY_VALIDATION || '1',
  EXPO_OFFLINE: process.env.EXPO_OFFLINE || '1',
};

const child = spawn(process.execPath, expoArgs, {
  stdio: 'inherit',
  env: childEnv,
});

if (wantAndroidOpen) {
  const waitForMetroAndOpen = async () => {
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 1000));
      if (child.killed || child.exitCode !== null) return;
      try {
        const res = await fetch(`http://127.0.0.1:${port}/status`);
        const txt = await res.text();
        if (txt.includes('packager-status:running')) {
          let online = getOnlineAndroidDevice(adb);
          if (!online) {
            const avd = launchFirstAvailableAvd();
            if (avd) {
              for (let w = 0; w < 60; w++) {
                await new Promise((r) => setTimeout(r, 2000));
                if (child.killed || child.exitCode !== null) return;
                online = getOnlineAndroidDevice(adb);
                if (online) break;
              }
            }
          }
          if (online) {
            setupAdbReverse(adb);
            const ready = await waitForAndroidServicesReady(adb, 120);
            if (!ready) return;
            const hasDebugNative = isDebugNativeAppInstalled(adb);
            if (!hasDebugNative) {
              ensureExpoGoInstalled(adb);
            }
            console.log(
              hasDebugNative
                ? `Opening native dev build com.zookd.messenger (Metro ${port}) on ${online}...`
                : `Opening exp://127.0.0.1:${port} on ${online}...`
            );
            for (let attempt = 1; attempt <= 5; attempt++) {
              const openRes = hasDebugNative
                ? spawnSync(
                    adb,
                    ['shell', 'am', 'start', '-n', 'com.zookd.messenger/.MainActivity'],
                    { encoding: 'utf8' }
                  )
                : spawnSync(
                    adb,
                    ['shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', `exp://127.0.0.1:${port}`],
                    { encoding: 'utf8' }
                  );
              const out = `${openRes.stdout || ''}\n${openRes.stderr || ''}`;
              if (
                openRes.status === 0 &&
                !out.includes('IllegalStateException') &&
                !out.includes("Can't find service: activity")
              ) {
                if (openRes.stdout) process.stdout.write(openRes.stdout);
                break;
              }
              if (attempt === 5) {
                if (out.trim()) process.stderr.write(out);
              } else {
                await new Promise((r) => setTimeout(r, 3000));
              }
            }
          } else {
            console.warn('⚠️ No running Android emulator/device detected via adb.');
          }
          return;
        }
      } catch {}
    }
  };
  waitForMetroAndOpen();
}

child.on('exit', (code) => process.exit(code ?? 0));
