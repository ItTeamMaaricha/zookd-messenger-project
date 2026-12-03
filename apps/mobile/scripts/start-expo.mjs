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

function ensureExpoGoInstalled(adb) {
  const pkgCheck = spawnSync(adb, ['shell', 'pm', 'list', 'packages', 'host.exp.exponent'], {
    encoding: 'utf8',
  });
  if (pkgCheck.status !== 0) {
    console.warn('⚠️ Unable to query Android package manager yet.');
    return false;
  }
  if (pkgCheck.stdout && pkgCheck.stdout.includes('host.exp.exponent')) {
    return true;
  }

  const cacheDir = path.join(os.homedir(), '.expo', 'android-apk-cache');
  fs.mkdirSync(cacheDir, { recursive: true });
  const apkPath = path.join(cacheDir, 'Expo-Go-2.32.20.apk');

  if (!fs.existsSync(apkPath) || fs.statSync(apkPath).size < 100_000_000) {
    console.log('Downloading Expo Go SDK 52 APK via curl...');
    const dl = spawnSync(
      process.platform === 'win32' ? 'curl.exe' : 'curl',
      [
        '-L',
        '--retry',
        '3',
        '--connect-timeout',
        '15',
        '-o',
        apkPath,
        'https://github.com/expo/expo-go-releases/releases/download/Expo-Go-2.32.20/Expo-Go-2.32.20.apk',
      ],
      { stdio: 'inherit' }
    );
    if (dl.status !== 0 || !fs.existsSync(apkPath)) {
      console.warn('⚠️ Could not download Expo Go automatically.');
      return false;
    }
  }

  console.log('Installing Expo Go on Android device/emulator...');
  const inst = spawnSync(adb, ['install', '-r', apkPath], { stdio: 'inherit' });
  return inst.status === 0;
}

function setupAdbReverse(adb) {
  spawnSync(adb, ['reverse', `tcp:${port}`, `tcp:${port}`], { stdio: 'ignore' });
  spawnSync(adb, ['reverse', 'tcp:4000', 'tcp:4000'], { stdio: 'ignore' });
}

const adb = findAdb();
const device = getOnlineAndroidDevice(adb);
if (device) {
  setupAdbReverse(adb);
  if (wantAndroidOpen && areAndroidServicesReady(adb)) {
    ensureExpoGoInstalled(adb);
  }
}

const expoArgs = [expoCliBin, 'start'];
if (wantAndroidOpen && !filteredArgs.includes('--localhost')) {
  expoArgs.push('--localhost');
}
expoArgs.push(...filteredArgs);

const childEnv = {
  ...process.env,
  // Work around @expo/cli Node 22+/26 fetch body reuse crash ("Body has already been read")
  EXPO_NO_DOCTOR: process.env.EXPO_NO_DOCTOR || '1',
  EXPO_NO_DEPENDENCY_VALIDATION: process.env.EXPO_NO_DEPENDENCY_VALIDATION || '1',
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
            ensureExpoGoInstalled(adb);
            console.log(`Opening exp://127.0.0.1:${port} on ${online}...`);
            for (let attempt = 1; attempt <= 5; attempt++) {
              const openRes = spawnSync(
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
