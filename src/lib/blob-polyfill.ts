/**
 * blob-polyfill.ts — installs `expo-blob`'s Blob as `globalThis.Blob`.
 *
 * ⚠️ Import first (side-effect module): `expo/fetch`'s `Response.blob()` takes the slow React
 * Native Blob path (native blob store + base64) while `globalThis.Blob` is React Native's Blob,
 * so installing `expo-blob` alone changes nothing until the global is swapped. The check runs once
 * per `.blob()` call, so importing this module from the root layout is early enough. The swap
 * removes the base64 round-trip from both the `.blob()` read and the `FormData` upload.
 *
 * ⚠️ `expo-blob` is a NATIVE module: it calls `requireNativeModule('ExpoBlob')` at import time. It
 * ships in Expo Go for SDK 57, but a development build made before this change does not contain
 * it — rebuild it (`eas build --profile development`) or this import throws at startup.
 *
 * ⚠️ Version pinned to `~57.0.2`: `expo-blob` is absent from SDK 57's bundledNativeModules.json,
 * so a bare `npx expo install expo-blob` would resolve the SDK 58 release.
 */

import { Blob as ExpoBlob } from 'expo-blob';

/** The global as an untyped slot: `globalThis.Blob`'s lib type is not `expo-blob`'s class. */
const globals = globalThis as unknown as { Blob?: unknown };

/**
 * Idempotent: a second import (Fast Refresh, or a future Expo runtime doing this
 * for us) must not churn the identity, because `instanceof Blob` checks that are
 * already in flight would silently change meaning mid-request.
 */
if (globals.Blob !== ExpoBlob) {
  globals.Blob = ExpoBlob;
}

/**
 * True when the fast implementation is the live global — i.e. when
 * `expo/fetch`'s `isReactNativeBlobGlobal()` will answer `false` and the base64
 * path is off. Exported so the swap can be inspected in a dev session (and so a
 * future check has something to read) rather than only inferred from the absence
 * of Expo's warning.
 */
export const expoBlobInstalled: boolean = globals.Blob === ExpoBlob;