/**
 * 本机日记存储。所有内容只写入浏览器的一个 localStorage 条目。
 * 外层格式 v1 决定编码和加密参数，内层 data.version 由应用独立管理。
 * 只有启用密码后才加密。密码不落盘，解锁期间只保留不可导出的 CryptoKey。
 * 页面锁定时，调用方还需要清空表单、已渲染内容和自己持有的明文对象。
 */
export const STORAGE_KEY = 'zhiwei-health-journal.v1';

// undefined 表示本页尚未读取，null 表示确认过没有数据。保存时比较完整的
// 存储字符串，避免时钟误差，也能发现其他标签页执行了删除或修改密码。
let snapshot;
let sessionKey = null;
let generation = 0;

/** 立即放弃会话密钥。递增计数可以阻止先前启动的异步任务在锁定后重新提交。 */
export function lockVault() {
  sessionKey = null;
  generation += 1;
}

/** 读取存储本身也可能被浏览器隐私设置阻止。不要把读取失败视作没有记录。 */
function readRaw() {
  let raw;
  try {
    raw = globalThis.localStorage.getItem(STORAGE_KEY);
  } catch {
    throw new Error('浏览器无法读取本机存储，请检查站点存储权限。');
  }
  // 旧密钥只适用于我们实际解锁过的内容。保留旧快照供下次写入检测冲突。
  if (sessionKey && raw !== snapshot) lockVault();
  return raw;
}

/** 日记必须是 JSON 对象。记录字段的校验留给应用，避免与导入规则重复。 */
function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** 识别外层格式，遇到异常或未来版本绝不返回空库，以免误覆盖。 */
function unpack(raw) {
  if (raw === null) return null;
  let box;
  try {
    box = JSON.parse(raw);
  } catch {
    throw new Error('本机数据格式异常，请保留原始数据并检查备份。');
  }
  if (box?.v === 1) {
    if (box.mode === 'plain' && isObject(box.data)) return box;
    if (box.mode === 'aes-gcm' && typeof box.salt === 'string' &&
        typeof box.iv === 'string' && typeof box.ciphertext === 'string') return box;
  }
  throw new Error('本机数据不完整或版本不兼容，无法读取。');
}

/** 这些查询不会采纳其他标签页的修改。必须调用 readVault 才能更新写入依据。 */
export function inspectVault() {
  try {
    const box = unpack(readRaw());
    if (!box) return 'empty';
    return box.mode === 'aes-gcm' && !sessionKey ? 'locked' : 'open';
  } catch {
    return 'unavailable';
  }
}

/** 解锁后依然返回 true，方便界面区分“已解锁”和“从未设置密码”。 */
export function isProtected() {
  try {
    return unpack(readRaw())?.mode === 'aes-gcm';
  } catch {
    return false;
  }
}

/** 分块转成 Base64 所需的二进制字符串，避免长日记超过函数参数个数上限。 */
function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

function fromBase64(text) {
  return Uint8Array.from(atob(text), char => char.charCodeAt(0));
}

/** 普通存储不依赖 Web Crypto。选择加密时若浏览器不支持，必须中止保存。 */
function webCrypto() {
  if (!globalThis.crypto?.subtle) {
    throw new Error('当前页面无法使用浏览器加密功能，请使用支持 Web Crypto 的浏览器和安全连接。');
  }
  return globalThis.crypto;
}

/** v1 固定 PBKDF2 参数。设置或更改密码时使用新盐，普通保存沿用当前密钥。 */
async function deriveKey(password, salt) {
  const { subtle } = webCrypto();
  const bytes = new TextEncoder().encode(password);
  try {
    const material = await subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveKey']);
    return await subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt },
      material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
    );
  } catch {
    throw new Error('无法生成本机加密密钥，请检查浏览器是否支持密码保护。');
  } finally {
    bytes.fill(0);
  }
}

/** v1 使用 96 位随机 IV 和 128 位认证标签，存储键名也参与认证。 */
function algorithm(iv) {
  return {
    name: 'AES-GCM', iv, tagLength: 128,
    additionalData: new TextEncoder().encode(STORAGE_KEY)
  };
}

/** 在加解密或排队等待期间，本页可能已锁定，其他标签页也可能已写入。 */
function checkCurrent(raw, started) {
  if (readRaw() !== raw || generation !== started) {
    throw new Error('数据或锁定状态已变化，请重新读取最新记录后再试。');
  }
}

/** 只有成功读取或完成本机写入才更新快照，保存失败时保留原先的保护状态。 */
function remember(raw, key) {
  snapshot = raw;
  sessionKey = key;
  generation += 1;
}

/** 首次打开返回 null。已解锁时可省略密码重新读取；显式传入密码会重新校验。 */
export async function readVault(password) {
  const raw = readRaw();
  const started = generation;
  const box = unpack(raw);
  if (box?.mode !== 'aes-gcm') {
    remember(raw, null);
    return box?.data ?? null;
  }

  const { subtle } = webCrypto();
  let key = sessionKey;
  let data;
  if (password !== undefined || !key) {
    if (typeof password !== 'string' || !password) throw new Error('请输入本机密码。');
    let salt;
    try {
      salt = fromBase64(box.salt);
    } catch {
      throw new Error('本机加密数据格式异常。');
    }
    if (salt.length !== 16) throw new Error('本机加密数据格式异常。');
    key = await deriveKey(password, salt);
  }
  try {
    const iv = fromBase64(box.iv);
    const bytes = await subtle.decrypt(algorithm(iv), key, fromBase64(box.ciphertext));
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new Error('密码不正确或本机加密数据已损坏。');
  }
  if (!isObject(data)) throw new Error('解密后的日记格式异常。');
  checkCurrent(raw, started);
  remember(raw, key);
  return data;
}

/** 首次创建允许直接写入。已有内容必须在本页读取过，且加密日记已解锁。 */
function writableSnapshot() {
  const raw = readRaw();
  if (raw !== (snapshot ?? null)) {
    throw new Error('本机数据尚未读取或已在其他页面更改，请重新读取后再试。');
  }
  if (unpack(raw)?.mode === 'aes-gcm' && !sessionKey) {
    throw new Error('日记已锁定，请先输入密码解锁。');
  }
  return raw;
}

/**
 * 浏览器支持 Web Locks 时，其他标签页的保存也会排队执行最后的检查与写入。
 * 部分本地文件环境禁用此 API，回退到同步检查快照，仍可识别先后发生的修改。
 * 只允许获取锁失败时回退，严禁在写入逻辑出错后重复提交。
 */
async function withWriteLock(commit) {
  let entered = false;
  try {
    const locks = globalThis.navigator?.locks;
    if (locks?.request) {
      return await locks.request(STORAGE_KEY, () => {
        entered = true;
        commit();
      });
    }
  } catch (error) {
    if (entered) throw error;
  }
  commit();
}

/** 在第一次 await 前固定数据内容，避免调用方后续编辑混入本次保存。 */
async function writeVault(data, password) {
  const raw = writableSnapshot();
  const started = generation;
  let json;
  try {
    json = JSON.stringify(data);
    if (!isObject(JSON.parse(json))) throw new Error();
  } catch {
    throw new Error('日记必须是可保存的 JSON 对象。');
  }

  // undefined 沿用当前保护状态，空字符串明确要求移除密码，其余字符串设置新密码。
  let key = sessionKey;
  let salt = unpack(raw)?.salt;
  if (password === '') {
    key = null;
  } else if (password !== undefined) {
    const randomSalt = webCrypto().getRandomValues(new Uint8Array(16));
    key = await deriveKey(password, randomSalt);
    salt = toBase64(randomSalt);
  }

  let next;
  if (key) {
    const crypto = webCrypto();
    try {
      // 即使记录内容和密码均未变化，每次保存也必须生成新的 IV。
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const bytes = await crypto.subtle.encrypt(algorithm(iv), key, new TextEncoder().encode(json));
      next = JSON.stringify({
        v: 1, mode: 'aes-gcm', salt, iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(bytes))
      });
    } catch {
      throw new Error('本次加密失败，未写入本机数据。');
    }
  } else {
    next = '{"v":1,"mode":"plain","data":' + json + '}';
  }

  await withWriteLock(() => {
    checkCurrent(raw, started);
    try {
      // 一次替换整条记录，不能先删除旧内容。空间不足时仍需保留上次成功保存的日记。
      globalThis.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      throw new Error('保存失败，请检查浏览器存储权限和剩余空间。');
    }
    remember(next, key);
  });
}

/** 常规保存自动沿用密码保护，不接受来自 UI 的开关状态，防止意外降为明文。 */
export async function saveVault(data) {
  return writeVault(data, undefined);
}

/** 仅空字符串表示移除保护。保留密码的首尾空格，避免不同输入被自动合并。 */
export async function protectVault(data, password) {
  if (typeof password !== 'string') throw new Error('请提供有效的密码字符串。');
  return writeVault(data, password);
}

/** 调用方先确认用户意愿。只删除本应用的键，绝不清空同源的其他站点数据。 */
export function eraseVault() {
  writableSnapshot();
  try {
    globalThis.localStorage.removeItem(STORAGE_KEY);
  } catch {
    throw new Error('删除失败，请检查浏览器的本机存储权限。');
  }
  remember(null, null);
}
