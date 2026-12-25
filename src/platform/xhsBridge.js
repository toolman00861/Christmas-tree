/**
 * XiaoHongShu MiniTool native JS API utilities (window.xhs.miniTool).
 * Note: saveMediaToPhotosAlbum / saveImageToPhotosAlbum are invoked directly
 * inside click event handlers in RecordModal.js to satisfy XHS JS-MEDIA-001.
 */

export function isXhsMiniTool() {
  return Boolean(typeof window !== 'undefined' && window.xhs && window.xhs.miniTool);
}

function readBuildVersion(launchOptions) {
  const miniToolEnv = launchOptions && launchOptions.miniToolEnv;
  const value = miniToolEnv && miniToolEnv.buildVersion;
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (!/^[1-9]\d{6,}$/.test(String(value))) return null;
  const version = Number(value);
  return Number.isSafeInteger(version) ? version : null;
}

export async function getXhsBuildVersion() {
  if (typeof window === 'undefined' || !window.xhs) return null;
  const syncVersion = readBuildVersion(window.xhs.launchOptions);
  if (syncVersion !== null) return syncVersion;

  const miniTool = window.xhs.miniTool;
  if (!miniTool || typeof miniTool.getLaunchOptions !== 'function') return null;
  try {
    const launchOptions = await miniTool.getLaunchOptions();
    return readBuildVersion(launchOptions);
  } catch {
    return null;
  }
}

export function getXhsClientVersion(buildVersion) {
  return Number.isSafeInteger(buildVersion) && buildVersion > 0
    ? Math.floor(buildVersion / 1000)
    : null;
}

export function isXhsClientVersionAtLeast(buildVersion, minimumClientVersion) {
  const clientVersion = getXhsClientVersion(buildVersion);
  return clientVersion !== null && clientVersion >= minimumClientVersion;
}

export function blobToCleanDataUrl(blob, fallbackMime = 'video/mp4') {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = raw.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Invalid Data URI'));
        return;
      }
      const cleanMime = (blob.type || fallbackMime).split(';')[0].trim() || fallbackMime;
      const base64Body = raw.slice(commaIdx + 1);
      resolve(`data:${cleanMime};base64,${base64Body}`);
    };
    reader.onerror = () => reject(reader.error || new Error('FileReader failed'));
    reader.readAsDataURL(blob);
  });
}

export async function tryWriteXhsTempFile(dataUrl) {
  const miniTool = typeof window !== 'undefined' && window.xhs && window.xhs.miniTool;
  if (!miniTool || typeof miniTool.writeTempFile !== 'function') return '';
  try {
    const res = await miniTool.writeTempFile({ data: dataUrl });
    if (res && typeof res.filePath === 'string' && res.filePath.trim()) {
      return res.filePath.trim();
    }
  } catch {
    // Fallback to passing Data URI directly when writeTempFile rejects format/size
  }
  return '';
}

export function formatXhsMediaError(errCode, errMsg, fallbackMsg) {
  if (errCode === 20001 || /auth|deny|permission/i.test(String(errMsg || ''))) {
    return '请开启小红书相册权限后重试';
  }
  if (errCode === 15101) {
    return '当前机型暂不支持保存该视频格式，可改存高清海报';
  }
  return fallbackMsg;
}
