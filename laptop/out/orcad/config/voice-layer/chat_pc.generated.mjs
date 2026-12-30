var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/shared/agent-session/journal/agent-session-journal-item-key.ts
var KEY_DELIMITER = ":";
var VERBATIM_BOUNDED_COMPONENT_TAG = "%FF";
var BOUNDED_COMPONENT_PATTERN = /^[\s\S]{0,40}~orca-oversized~(?:[1-9]\d*)~[0-9a-f]{16}$/;
var PARSED_JOURNAL_ITEM_KEY = /* @__PURE__ */ Symbol("parsedJournalItemKey");
var MAX_JOURNAL_KEY_COMPONENT_CHARS = 1024;
function boundJournalKeyComponent(value) {
  if (value.length <= MAX_JOURNAL_KEY_COMPONENT_CHARS && !hasLoneSurrogate(value)) {
    return value;
  }
  const h1 = fnv1a32(value, 2166136261).toString(16).padStart(8, "0");
  const h2 = fnv1a32(value, 16777619).toString(16).padStart(8, "0");
  return `${wellFormedBoundedHead(value, 40)}~orca-oversized~${value.length}~${h1}${h2}`;
}
function wellFormedBoundedHead(value, maxUnits) {
  let head = "";
  let index = 0;
  while (index < value.length && index < maxUnits) {
    const unit = value.charCodeAt(index);
    if (unit >= 55296 && unit <= 56319) {
      const next = index + 1 < value.length ? value.charCodeAt(index + 1) : 0;
      if (next >= 56320 && next <= 57343) {
        if (index + 1 >= maxUnits) {
          break;
        }
        head += value.charAt(index) + value.charAt(index + 1);
        index += 2;
        continue;
      }
      head += "\uFFFD";
      index += 1;
      continue;
    }
    head += unit >= 56320 && unit <= 57343 ? "\uFFFD" : value.charAt(index);
    index += 1;
  }
  return head;
}
function hasLoneSurrogate(value) {
  for (let index = 0; index < value.length; index += 1) {
    const unit = value.charCodeAt(index);
    if (unit >= 55296 && unit <= 56319) {
      const next = index + 1 < value.length ? value.charCodeAt(index + 1) : 0;
      if (next < 56320 || next > 57343) {
        return true;
      }
      index += 1;
    } else if (unit >= 56320 && unit <= 57343) {
      return true;
    }
  }
  return false;
}
function fnv1a32(value, seed) {
  let hash = seed >>> 0;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}
function encodePart(value) {
  const raw = String(value);
  const bounded = boundJournalKeyComponent(raw);
  const encoded = encodeURIComponent(bounded);
  return raw === bounded && isBoundedComponentRepresentation(raw) ? `${VERBATIM_BOUNDED_COMPONENT_TAG}${encoded}` : encoded;
}
function isBoundedComponentRepresentation(value) {
  return BOUNDED_COMPONENT_PATTERN.test(value);
}
function agentJournalItemKey(identity) {
  const parsedKey = identity[PARSED_JOURNAL_ITEM_KEY];
  if (parsedKey !== void 0) {
    return parsedKey;
  }
  if (identity.provider === "codex") {
    return [
      "codex",
      encodePart(identity.threadId),
      encodePart(identity.turnId),
      encodePart(identity.ordinal)
    ].join(KEY_DELIMITER);
  }
  if (identity.provider === "claude") {
    return ["claude", encodePart(identity.sessionId), encodePart(identity.uuid)].join(KEY_DELIMITER);
  }
  if (identity.provider === "orca") {
    return ["orca", encodePart(identity.clientMessageId)].join(KEY_DELIMITER);
  }
  return [
    "legacy",
    encodePart(identity.agent),
    encodePart(identity.sessionId),
    encodePart(identity.recordId)
  ].join(KEY_DELIMITER);
}
function agentJournalSubmissionKey(clientMessageId) {
  return agentJournalItemKey({ provider: "orca", clientMessageId });
}
function parseAgentJournalItemKey(key) {
  const parts = [];
  let preserveExactKey = false;
  for (const part of key.split(KEY_DELIMITER)) {
    const decoded = decodePart(part);
    if (!decoded) {
      return null;
    }
    parts.push(decoded.value);
    preserveExactKey ||= decoded.tagged || isBoundedComponentRepresentation(decoded.value);
  }
  const [provider, ...rest] = parts;
  if (provider === "codex" && rest.length === 3) {
    const ordinal = Number(rest[2]);
    return Number.isSafeInteger(ordinal) && ordinal >= 0 ? parsedIdentity(
      { provider, threadId: rest[0], turnId: rest[1], ordinal },
      key,
      preserveExactKey
    ) : null;
  }
  if (provider === "claude" && rest.length === 2) {
    return parsedIdentity(
      { provider, sessionId: rest[0], uuid: rest[1] },
      key,
      preserveExactKey
    );
  }
  if (provider === "orca" && rest.length === 1) {
    return parsedIdentity({ provider, clientMessageId: rest[0] }, key, preserveExactKey);
  }
  if (provider === "legacy" && rest.length === 3) {
    return parsedIdentity(
      {
        provider,
        agent: rest[0],
        sessionId: rest[1],
        recordId: rest[2]
      },
      key,
      preserveExactKey
    );
  }
  return null;
}
function decodePart(part) {
  const tagged = part.startsWith(VERBATIM_BOUNDED_COMPONENT_TAG);
  try {
    const value = decodeURIComponent(
      tagged ? part.slice(VERBATIM_BOUNDED_COMPONENT_TAG.length) : part
    );
    return !tagged || isBoundedComponentRepresentation(value) ? { value, tagged } : null;
  } catch {
    return null;
  }
}
function parsedIdentity(identity, key, preserveExactKey) {
  if (preserveExactKey) {
    Object.defineProperty(identity, PARSED_JOURNAL_ITEM_KEY, { value: key });
  }
  return identity;
}

// src/shared/agent-session/journal/agent-session-journal-producer.ts
function isRootAgentJournalItem(item) {
  return agentJournalItemSubagentId(item) === null;
}
function agentJournalItemSubagentId(item) {
  const blocks = item?.blocks ?? (item?.body?.kind === "message" ? item.body.blocks : []);
  if (item?.agentId !== void 0 && item.producerKind === "background" && item.parentAgentId !== void 0 && blocks.some((block) => block.type === "background-task" && block.taskId === item.agentId)) {
    return item.parentAgentId;
  }
  return item?.agentId ?? null;
}

// src/shared/agent-session/view/structured-agent-session-item-retention.ts
var MAX_RETAINED_OWN_ITEMS = 1024;
var MAX_RETAINED_ITEMS = 4 * MAX_RETAINED_OWN_ITEMS;
function ownItemCount(items) {
  return items.reduce((count, item) => isRootAgentJournalItem(item) ? count + 1 : count, 0);
}
var LIVE_TRIM_SLACK_OWN_ITEMS = 128;
function trimRetainedItems(items, ownLimit, cap, slack = 0) {
  if (slack > 0 && retainedStart(items, ownLimit + slack, cap + 4 * slack) === 0) {
    return items;
  }
  const start = retainedStart(items, ownLimit, cap);
  return start === 0 ? items : items.slice(start);
}
function retainedStart(items, ownLimit, cap) {
  const start = Math.max(0, items.length - cap);
  let own2 = 0;
  for (let index = items.length - 1; index >= start; index -= 1) {
    if (!isRootAgentJournalItem(items[index])) {
      continue;
    }
    own2 += 1;
    if (own2 > ownLimit) {
      return wholeSequenceStart(items, index + 1);
    }
  }
  return wholeSequenceStart(items, start);
}
function wholeSequenceStart(items, start) {
  if (start === 0 || start >= items.length) {
    return start;
  }
  const cut = items[start - 1].sequence;
  let next = start;
  while (next < items.length && items[next].sequence === cut) {
    next += 1;
  }
  if (next < items.length) {
    return next;
  }
  let back = start;
  while (back > 0 && items[back - 1].sequence === cut) {
    back -= 1;
  }
  return back;
}
var MAX_RETAINED_SUBMISSIONS = 256;
function mergeSubmissions(current, incoming, items) {
  const byId = new Map(current.map((submission) => [submission.clientMessageId, submission]));
  for (const submission of incoming) {
    byId.set(submission.clientMessageId, submission);
  }
  const sorted = [...byId.values()].sort((left, right) => left.submittedAt - right.submittedAt);
  const itemIds = new Set(
    items.filter((item) => item.body.kind === "message" && item.body.role === "user").map((item) => item.itemId)
  );
  return sorted.filter(
    (submission, index) => index >= sorted.length - MAX_RETAINED_SUBMISSIONS || itemIds.has(agentJournalSubmissionKey(submission.clientMessageId))
  );
}

// src/shared/agent-status/lifecycle/agent-turn-outcome.ts
var AGENT_JOURNAL_TURN_OUTCOMES = [
  "success",
  "failure",
  "cancellation",
  "superseded"
];
var AGENT_TURN_OUTCOMES = [
  ...AGENT_JOURNAL_TURN_OUTCOMES,
  "interruption",
  "unconfirmed"
];

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/util.js
var util_exports = {};
__export(util_exports, {
  BIGINT_FORMAT_RANGES: () => BIGINT_FORMAT_RANGES,
  CONSTANT_CATCH: () => CONSTANT_CATCH,
  Class: () => Class,
  NUMBER_FORMAT_RANGES: () => NUMBER_FORMAT_RANGES,
  aborted: () => aborted,
  allowsEval: () => allowsEval,
  assert: () => assert,
  assertEqual: () => assertEqual,
  assertIs: () => assertIs,
  assertNever: () => assertNever,
  assertNotEqual: () => assertNotEqual,
  assignProp: () => assignProp,
  attachSchema: () => attachSchema,
  base64ToUint8Array: () => base64ToUint8Array,
  base64urlToUint8Array: () => base64urlToUint8Array,
  cached: () => cached,
  captureStackTrace: () => captureStackTrace,
  cleanEnum: () => cleanEnum,
  cleanRegex: () => cleanRegex,
  clone: () => clone,
  cloneDef: () => cloneDef,
  codePointLength: () => codePointLength,
  constantCatch: () => constantCatch,
  createTransparentProxy: () => createTransparentProxy,
  defineLazy: () => defineLazy,
  defineLazyInternal: () => defineLazyInternal,
  derived: () => derived,
  esc: () => esc,
  escapeRegex: () => escapeRegex,
  explicitlyAborted: () => explicitlyAborted,
  extend: () => extend,
  finalizeIssue: () => finalizeIssue,
  floatSafeRemainder: () => floatSafeRemainder,
  getElementAtPath: () => getElementAtPath,
  getEnumValues: () => getEnumValues,
  getLengthableOrigin: () => getLengthableOrigin,
  getParsedType: () => getParsedType,
  getSizableOrigin: () => getSizableOrigin,
  hexToUint8Array: () => hexToUint8Array,
  hide: () => hide,
  installLazyProp: () => installLazyProp,
  isObject: () => isObject,
  isPlainObject: () => isPlainObject,
  issue: () => issue,
  joinValues: () => joinValues,
  jsonStringifyReplacer: () => jsonStringifyReplacer,
  members: () => members,
  merge: () => merge,
  mergeDefs: () => mergeDefs,
  normalizeParams: () => normalizeParams,
  nullish: () => nullish,
  numKeys: () => numKeys,
  objectClone: () => objectClone,
  omit: () => omit,
  optionalKeys: () => optionalKeys,
  own: () => own,
  parsedType: () => parsedType,
  partial: () => partial,
  pick: () => pick,
  prefixIssues: () => prefixIssues,
  primitiveTypes: () => primitiveTypes,
  promiseAllObject: () => promiseAllObject,
  propertyKeyTypes: () => propertyKeyTypes,
  randomString: () => randomString,
  rawShape: () => rawShape,
  required: () => required,
  safeExtend: () => safeExtend,
  shallowClone: () => shallowClone,
  sizeCaps: () => sizeCaps,
  slugify: () => slugify,
  stringifyPrimitive: () => stringifyPrimitive,
  toZod: () => toZod,
  uint8ArrayToBase64: () => uint8ArrayToBase64,
  uint8ArrayToBase64url: () => uint8ArrayToBase64url,
  uint8ArrayToHex: () => uint8ArrayToHex,
  unwrapMessage: () => unwrapMessage
});
function assertEqual(val) {
  return val;
}
function assertNotEqual(val) {
  return val;
}
function toZod() {
  return (schema) => schema;
}
function assertIs(_arg) {
}
function assertNever(_x) {
  throw new Error("Unexpected value in exhaustive check");
}
function assert(_) {
}
function getEnumValues(entries) {
  const numericValues = Object.values(entries).filter((v) => typeof v === "number");
  const values = Object.entries(entries).filter(([k, _]) => numericValues.indexOf(+k) === -1).map(([_, v]) => v);
  return values;
}
function joinValues(array2, separator = "|") {
  return array2.map((val) => stringifyPrimitive(val)).join(separator);
}
function jsonStringifyReplacer(_, value) {
  if (typeof value === "bigint")
    return value.toString();
  return value;
}
var Cached = class {
  constructor(getter) {
    this._getter = getter;
    this._value = void 0;
  }
  get value() {
    const getter = this._getter;
    if (getter !== void 0) {
      this._value = getter();
      this._getter = void 0;
    }
    return this._value;
  }
};
function cached(getter) {
  return new Cached(getter);
}
function nullish(input2) {
  return input2 === null || input2 === void 0;
}
function cleanRegex(source) {
  const start = source.startsWith("^") ? 1 : 0;
  const end = source.endsWith("$") ? source.length - 1 : source.length;
  return source.slice(start, end);
}
function floatSafeRemainder(val, step) {
  const ratio = val / step;
  const roundedRatio = Math.round(ratio);
  const tolerance = 4 * Number.EPSILON * Math.max(Math.abs(ratio), 1);
  if (Math.abs(ratio - roundedRatio) < tolerance)
    return 0;
  return ratio - roundedRatio;
}
var EVALUATING = /* @__PURE__ */ Symbol("evaluating");
function defineLazy(object2, key, getter) {
  let value = void 0;
  Object.defineProperty(object2, key, {
    get() {
      if (value === EVALUATING) {
        return void 0;
      }
      if (value === void 0) {
        value = EVALUATING;
        value = getter();
      }
      return value;
    },
    set(v) {
      Object.defineProperty(object2, key, {
        value: v
        // configurable: true,
      });
    },
    configurable: true
  });
}
function objectClone(obj) {
  return Object.create(Object.getPrototypeOf(obj), Object.getOwnPropertyDescriptors(obj));
}
function assignProp(target, prop, value) {
  Object.defineProperty(target, prop, {
    value,
    writable: true,
    enumerable: true,
    configurable: true
  });
}
function rawShape(def) {
  const desc = Object.getOwnPropertyDescriptor(def, "shape");
  return desc?.get ? desc.get.raw : desc?.value;
}
function sourceShape(schema) {
  return rawShape(schema._zod.def) ?? schema._zod.def.shape;
}
function deferProp(target, key, getter) {
  Object.defineProperty(target, key, {
    get() {
      const value = getter();
      assignProp(this, key, value);
      return value;
    },
    enumerable: true,
    configurable: true
  });
}
function putProp(target, key, value) {
  if (key in target)
    assignProp(target, key, value);
  else
    target[key] = value;
}
function mirrorShape(target, source, keys, wrap) {
  const raw = sourceShape(source);
  for (const key of keys) {
    const desc = Object.getOwnPropertyDescriptor(raw, key);
    if (!desc.enumerable)
      continue;
    if (desc.get) {
      deferProp(target, key, () => {
        const value = source._zod.def.shape[key];
        return wrap ? wrap(value, key) : value;
      });
    } else
      putProp(target, key, wrap ? wrap(desc.value, key) : desc.value);
  }
}
function mirrorProps(target, source) {
  for (const key of Reflect.ownKeys(source)) {
    const desc = Object.getOwnPropertyDescriptor(source, key);
    if (!desc.enumerable)
      continue;
    if (desc.get)
      deferProp(target, key, () => source[key]);
    else
      putProp(target, key, desc.value);
  }
}
function mergeDefs(...defs) {
  const mergedDescriptors = {};
  for (const def of defs) {
    const descriptors = Object.getOwnPropertyDescriptors(def);
    Object.assign(mergedDescriptors, descriptors);
  }
  return Object.defineProperties({}, mergedDescriptors);
}
function cloneDef(schema) {
  return mergeDefs(schema._zod.def);
}
function getElementAtPath(obj, path2) {
  if (!path2)
    return obj;
  return path2.reduce((acc, key) => acc?.[key], obj);
}
function promiseAllObject(promisesObj) {
  const keys = Object.keys(promisesObj);
  const promises = keys.map((key) => promisesObj[key]);
  return Promise.all(promises).then((results) => {
    const resolvedObj = {};
    for (let i = 0; i < keys.length; i++) {
      resolvedObj[keys[i]] = results[i];
    }
    return resolvedObj;
  });
}
function randomString(length = 10) {
  const chars = "abcdefghijklmnopqrstuvwxyz";
  let str = "";
  for (let i = 0; i < length; i++) {
    str += chars[Math.floor(Math.random() * chars.length)];
  }
  return str;
}
function esc(str) {
  return JSON.stringify(str);
}
function slugify(input2) {
  return input2.toLowerCase().trim().replace(/[^\w\s-]/g, "").replace(/[\s_-]+/g, "-").replace(/^-+|-+$/g, "");
}
var captureStackTrace = "captureStackTrace" in Error ? Error.captureStackTrace : (..._args) => {
};
function isObject(data) {
  return typeof data === "object" && data !== null && !Array.isArray(data);
}
var allowsEval = /* @__PURE__ */ cached(() => {
  if (globalConfig.jitless) {
    return false;
  }
  if (typeof navigator !== "undefined" && navigator?.userAgent?.includes("Cloudflare")) {
    return false;
  }
  try {
    const F = Function;
    new F("");
    return true;
  } catch (_) {
    return false;
  }
});
function isPlainObject(o) {
  if (isObject(o) === false)
    return false;
  const ctor = o.constructor;
  if (ctor === void 0)
    return true;
  if (typeof ctor !== "function")
    return true;
  const prot = ctor.prototype;
  if (isObject(prot) === false)
    return false;
  if (Object.prototype.hasOwnProperty.call(prot, "isPrototypeOf") === false) {
    return false;
  }
  return true;
}
function shallowClone(o) {
  if (isPlainObject(o))
    return { ...o };
  if (Array.isArray(o))
    return [...o];
  if (o instanceof Map)
    return new Map(o);
  if (o instanceof Set)
    return new Set(o);
  return o;
}
function numKeys(data) {
  let keyCount = 0;
  for (const key in data) {
    if (Object.prototype.hasOwnProperty.call(data, key)) {
      keyCount++;
    }
  }
  return keyCount;
}
var getParsedType = (data) => {
  const t = typeof data;
  switch (t) {
    case "undefined":
      return "undefined";
    case "string":
      return "string";
    case "number":
      return Number.isNaN(data) ? "nan" : "number";
    case "boolean":
      return "boolean";
    case "function":
      return "function";
    case "bigint":
      return "bigint";
    case "symbol":
      return "symbol";
    case "object":
      if (Array.isArray(data)) {
        return "array";
      }
      if (data === null) {
        return "null";
      }
      if (data.then && typeof data.then === "function" && data.catch && typeof data.catch === "function") {
        return "promise";
      }
      if (typeof Map !== "undefined" && data instanceof Map) {
        return "map";
      }
      if (typeof Set !== "undefined" && data instanceof Set) {
        return "set";
      }
      if (typeof Date !== "undefined" && data instanceof Date) {
        return "date";
      }
      if (typeof File !== "undefined" && data instanceof File) {
        return "file";
      }
      return "object";
    default:
      throw new Error(`Unknown data type: ${t}`);
  }
};
var propertyKeyTypes = /* @__PURE__ */ new Set(["string", "number", "symbol"]);
var primitiveTypes = /* @__PURE__ */ new Set([
  "string",
  "number",
  "bigint",
  "boolean",
  "symbol",
  "undefined"
]);
function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function clone(inst, def, params) {
  const cl = new inst._zod.constr(def ?? inst._zod.def);
  if (!def || params?.parent)
    cl._zod.parent = inst;
  return cl;
}
function normalizeParams(_params) {
  const params = _params;
  if (!params)
    return {};
  if (typeof params === "string")
    return { error: () => params };
  if (params?.message !== void 0) {
    if (params?.error !== void 0)
      throw new Error("Cannot specify both `message` and `error` params");
    params.error = params.message;
  }
  delete params.message;
  if (typeof params.error === "string")
    return { ...params, error: () => params.error };
  return params;
}
function createTransparentProxy(getter) {
  let target;
  return new Proxy({}, {
    get(_, prop, receiver) {
      target ?? (target = getter());
      return Reflect.get(target, prop, receiver);
    },
    set(_, prop, value, receiver) {
      target ?? (target = getter());
      return Reflect.set(target, prop, value, receiver);
    },
    has(_, prop) {
      target ?? (target = getter());
      return Reflect.has(target, prop);
    },
    deleteProperty(_, prop) {
      target ?? (target = getter());
      return Reflect.deleteProperty(target, prop);
    },
    ownKeys(_) {
      target ?? (target = getter());
      return Reflect.ownKeys(target);
    },
    getOwnPropertyDescriptor(_, prop) {
      target ?? (target = getter());
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
    defineProperty(_, prop, descriptor) {
      target ?? (target = getter());
      return Reflect.defineProperty(target, prop, descriptor);
    }
  });
}
function stringifyPrimitive(value) {
  if (typeof value === "bigint")
    return value.toString() + "n";
  if (typeof value === "string")
    return `"${value}"`;
  return `${value}`;
}
function optionalKeys(shape) {
  return Object.keys(shape).filter((k) => {
    return shape[k]._zod.optin !== void 0 && shape[k]._zod.optout === "optional";
  });
}
var NUMBER_FORMAT_RANGES = /* @__PURE__ */ (() => ({
  safeint: [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
  int32: [-2147483648, 2147483647],
  uint32: [0, 4294967295],
  float32: [-34028234663852886e22, 34028234663852886e22],
  float64: [-Number.MAX_VALUE, Number.MAX_VALUE]
}))();
var BIGINT_FORMAT_RANGES = {
  int64: [/* @__PURE__ */ BigInt("-9223372036854775808"), /* @__PURE__ */ BigInt("9223372036854775807")],
  uint64: [/* @__PURE__ */ BigInt(0), /* @__PURE__ */ BigInt("18446744073709551615")]
};
function pick(schema, mask) {
  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(".pick() cannot be used on object schemas containing refinements");
  }
  const newShape = {};
  mirrorShape(newShape, schema, maskedKeys(schema, mask));
  return clone(schema, mergeDefs(currDef, { shape: newShape, checks: [] }));
}
function maskedKeys(schema, mask) {
  const raw = sourceShape(schema);
  const keys = [];
  for (const key of Reflect.ownKeys(mask)) {
    if (!Object.getOwnPropertyDescriptor(raw, key)?.enumerable) {
      throw new Error(`Unrecognized key: "${String(key)}"`);
    }
    if (mask[key])
      keys.push(key);
  }
  return keys;
}
function omit(schema, mask) {
  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(".omit() cannot be used on object schemas containing refinements");
  }
  const omitted = new Set(maskedKeys(schema, mask));
  const newShape = {};
  mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)).filter((key) => !omitted.has(key)));
  return clone(schema, mergeDefs(currDef, { shape: newShape, checks: [] }));
}
function extend(schema, shape) {
  if (!isPlainObject(shape)) {
    throw new Error("Invalid input to extend: expected a plain object");
  }
  const checks = schema._zod.def.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    const existingShape = sourceShape(schema);
    for (const key of Reflect.ownKeys(shape)) {
      if (Object.getOwnPropertyDescriptor(existingShape, key) !== void 0) {
        throw new Error("Cannot overwrite keys on object schemas containing refinements. Use `.safeExtend()` instead.");
      }
    }
  }
  return clone(schema, mergeDefs(schema._zod.def, { shape: extended(schema, shape) }));
}
function extended(schema, shape) {
  const newShape = {};
  mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)));
  mirrorProps(newShape, shape);
  return newShape;
}
function safeExtend(schema, shape) {
  if (!isPlainObject(shape)) {
    throw new Error("Invalid input to safeExtend: expected a plain object");
  }
  return clone(schema, mergeDefs(schema._zod.def, { shape: extended(schema, shape) }));
}
function merge(a, b) {
  if (!b?._zod?.def) {
    throw new Error("Invalid input to merge: expected an object schema. To merge a plain shape, use `.extend()`.");
  }
  if (a._zod.def.checks?.length) {
    throw new Error(".merge() cannot be used on object schemas containing refinements. Use .safeExtend() instead.");
  }
  const newShape = {};
  mirrorShape(newShape, a, Reflect.ownKeys(sourceShape(a)));
  mirrorShape(newShape, b, Reflect.ownKeys(sourceShape(b)));
  const def = mergeDefs(a._zod.def, {
    shape: newShape,
    get catchall() {
      return b._zod.def.catchall;
    },
    checks: b._zod.def.checks ?? []
  });
  return clone(a, def);
}
function partial(Class2, schema, mask, name = "partial") {
  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(`.${name}() cannot be used on object schemas containing refinements`);
  }
  const selected = mask ? new Set(maskedKeys(schema, mask)) : void 0;
  const newShape = {};
  mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)), Class2 && ((value, key) => selected && !selected.has(key) ? value : new Class2({ type: "optional", innerType: value })));
  return clone(schema, mergeDefs(schema._zod.def, { shape: newShape, checks: [] }));
}
function required(Class2, schema, mask) {
  const selected = mask ? new Set(maskedKeys(schema, mask)) : void 0;
  const newShape = {};
  mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)), (value, key) => (
    // overwrite with non-optional
    selected && !selected.has(key) ? value : new Class2({ type: "nonoptional", innerType: value })
  ));
  return clone(schema, mergeDefs(schema._zod.def, { shape: newShape }));
}
function aborted(x, startIndex = 0) {
  if (x.aborted === true)
    return true;
  for (let i = startIndex; i < x.issues.length; i++) {
    if (x.issues[i]?.continue !== true) {
      return true;
    }
  }
  return false;
}
function explicitlyAborted(x, startIndex = 0) {
  if (x.aborted === true)
    return true;
  for (let i = startIndex; i < x.issues.length; i++) {
    if (x.issues[i]?.continue === false) {
      return true;
    }
  }
  return false;
}
function prefixIssues(path2, issues) {
  return issues.map((iss) => {
    var _a3;
    (_a3 = iss).path ?? (_a3.path = []);
    iss.path.unshift(path2);
    return iss;
  });
}
function unwrapMessage(message) {
  return typeof message === "string" ? message : message?.message;
}
function sizeCaps(defChecks) {
  const caps = [];
  for (const ch of defChecks ?? []) {
    const d = ch._zod.def;
    if (!/_(length|size)$|_equals$/.test(d.check))
      break;
    const max = d.maximum ?? d.length ?? d.size;
    if (max >= 0)
      caps.push([max, ch]);
  }
  return caps;
}
function attachSchema(issues, start, inst) {
  var _a3;
  for (let i = start; i < issues.length; i++) {
    (_a3 = issues[i]).schema ?? (_a3.schema = inst);
  }
}
function finalizeIssue(iss, ctx, config2) {
  var _a3;
  const traits = iss.inst?._zod?.traits;
  if (traits?.has("$ZodType")) {
    if (traits.has("$ZodCheck"))
      (_a3 = iss).schema ?? (_a3.schema = iss.inst);
    else
      iss.schema = iss.inst;
  }
  const schemaError = iss.schema !== iss.inst ? iss.schema?._zod.def?.error : void 0;
  const message = iss.message ? iss.message : unwrapMessage(iss.inst?._zod.def?.error?.(iss)) ?? unwrapMessage(schemaError?.(iss)) ?? unwrapMessage(ctx?.error?.(iss)) ?? unwrapMessage(config2.customError?.(iss)) ?? unwrapMessage(config2.localeError?.(iss)) ?? "Invalid input";
  const full = {};
  for (const k of Object.keys(iss)) {
    if (k === "inst" || k === "schema" || k === "continue" || k === "input" || k === "__proto__")
      continue;
    full[k] = iss[k];
  }
  full.path ?? (full.path = []);
  full.message = message;
  if (ctx?.reportInput) {
    full.input = iss.input;
  }
  return full;
}
function getSizableOrigin(input2) {
  if (input2 instanceof Set)
    return "set";
  if (input2 instanceof Map)
    return "map";
  if (input2 instanceof File)
    return "file";
  return "unknown";
}
var highSurrogate = /[\uD800-\uDBFF]/;
function codePointLength(str) {
  const units = str.length;
  if (!highSurrogate.test(str))
    return units;
  let count = units;
  for (let i = 0; i < units - 1; i++) {
    if ((str.charCodeAt(i) & 64512) === 55296 && (str.charCodeAt(i + 1) & 64512) === 56320) {
      count--;
      i++;
    }
  }
  return count;
}
function getLengthableOrigin(input2) {
  if (Array.isArray(input2))
    return "array";
  if (typeof input2 === "string")
    return "string";
  return "unknown";
}
function parsedType(data) {
  const t = typeof data;
  switch (t) {
    case "number": {
      return Number.isNaN(data) ? "nan" : "number";
    }
    case "object": {
      if (data === null) {
        return "null";
      }
      if (Array.isArray(data)) {
        return "array";
      }
      const obj = data;
      if (obj && Object.getPrototypeOf(obj) !== Object.prototype && "constructor" in obj && obj.constructor) {
        return obj.constructor.name;
      }
    }
  }
  return t;
}
function issue(...args) {
  const [iss, input2, inst] = args;
  if (typeof iss === "string") {
    return {
      message: iss,
      code: "custom",
      input: input2,
      inst
    };
  }
  return { ...iss };
}
function cleanEnum(obj) {
  return Object.entries(obj).filter(([k, _]) => {
    return Number.isNaN(Number.parseInt(k, 10));
  }).map((el) => el[1]);
}
function base64ToUint8Array(base642) {
  const binaryString = atob(base642);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}
function uint8ArrayToBase64(bytes) {
  let binaryString = "";
  for (let i = 0; i < bytes.length; i++) {
    binaryString += String.fromCharCode(bytes[i]);
  }
  return btoa(binaryString);
}
function base64urlToUint8Array(base64url2) {
  const base642 = base64url2.replace(/-/g, "+").replace(/_/g, "/");
  const padding = "=".repeat((4 - base642.length % 4) % 4);
  return base64ToUint8Array(base642 + padding);
}
function uint8ArrayToBase64url(bytes) {
  return uint8ArrayToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}
function hexToUint8Array(hex) {
  const cleanHex = hex.replace(/^0x/, "");
  if (cleanHex.length % 2 !== 0) {
    throw new Error("Invalid hex string length");
  }
  const bytes = new Uint8Array(cleanHex.length / 2);
  for (let i = 0; i < cleanHex.length; i += 2) {
    bytes[i / 2] = Number.parseInt(cleanHex.slice(i, i + 2), 16);
  }
  return bytes;
}
function uint8ArrayToHex(bytes) {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}
var Class = class {
  constructor(..._args) {
  }
};
function members(proto, table) {
  for (const key in table) {
    const desc = Object.getOwnPropertyDescriptor(table, key);
    if (desc.get)
      Object.defineProperty(proto, key, { ...desc, enumerable: false });
    else
      defineBound(proto, key, desc.value);
  }
}
function own(inst, key, value, enumerable = true) {
  Object.defineProperty(inst, key, { configurable: true, writable: true, enumerable, value });
  return value;
}
function hide(inst, key, value) {
  return own(inst, key, value, false);
}
// @__NO_SIDE_EFFECTS__
function derived(computes, table) {
  for (const key in computes) {
    const compute = computes[key];
    Object.defineProperty(table, key, {
      configurable: true,
      enumerable: true,
      get() {
        return own(this, key, compute(this));
      },
      set(value) {
        own(this, key, value);
      }
    });
  }
  return table;
}
function defineBound(proto, key, fn) {
  Object.defineProperty(proto, key, {
    configurable: true,
    get() {
      return this == null ? fn : own(this, key, fn.bind(this));
    },
    set(value) {
      own(this, key, value);
    }
  });
}
function claim(inst, sentinel) {
  const proto = Object.getPrototypeOf(inst);
  return sentinel in proto ? void 0 : proto;
}
var installing;
var broke = false;
var breaker = {
  configurable: true,
  get() {
    broke = true;
    return void 0;
  }
};
function defineLazyInternal(inst, key, compute) {
  const proto = Object.getPrototypeOf(inst._zod);
  if (key in proto && installing !== inst._zod) {
    installing = void 0;
    return;
  }
  installing = inst._zod;
  Object.defineProperty(proto, key, {
    configurable: true,
    get() {
      Object.defineProperty(this, key, breaker);
      const outer = broke;
      broke = false;
      try {
        const value = compute(this);
        if (broke)
          delete this[key];
        else
          Object.defineProperty(this, key, { configurable: true, writable: true, value });
        broke = broke || outer;
        return value;
      } catch (err) {
        delete this[key];
        broke = broke || outer;
        throw err;
      }
    },
    set(value) {
      Object.defineProperty(this, key, { configurable: true, writable: true, value });
    }
  });
}
function installLazyProp(inst, key, make, enumerable) {
  const proto = claim(inst, key);
  if (!proto)
    return;
  Object.defineProperty(proto, key, {
    configurable: true,
    get() {
      const desc = { configurable: true, writable: true, enumerable, value: void 0 };
      Object.defineProperty(this, key, desc);
      desc.value = make(this);
      Object.defineProperty(this, key, desc);
      return desc.value;
    },
    set(value) {
      Object.defineProperty(this, key, { configurable: true, writable: true, enumerable, value });
    }
  });
}
var CONSTANT_CATCH = "~constantCatch";
function constantCatch(value) {
  const fn = () => value;
  fn[CONSTANT_CATCH] = true;
  return fn;
}

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/core.js
var _a;
var NEVER = /* @__PURE__ */ Object.freeze({
  status: "aborted"
});
var _zodDesc = { value: void 0, enumerable: false };
var _E = "captureStackTrace" in Error ? Error : null;
function newError(Definition) {
  const E = _E;
  if (E) {
    const saved = E.stackTraceLimit;
    if (typeof saved === "number") {
      try {
        E.stackTraceLimit = 0;
      } catch {
        _E = null;
        return new Definition();
      }
      try {
        return new Definition();
      } finally {
        E.stackTraceLimit = saved;
      }
    }
  }
  return new Definition();
}
// @__NO_SIDE_EFFECTS__
function $constructor(name, initializer3, proto, params) {
  const zodProto = {};
  function Internals(def) {
    this.def = def;
    this.constr = _;
    this.traits = /* @__PURE__ */ new Set();
  }
  Internals.prototype = zodProto;
  const protoMembers = proto;
  const initialized = protoMembers && /* @__PURE__ */ new WeakSet();
  function init(inst, def) {
    if (!inst._zod) {
      _zodDesc.value = new Internals(def);
      try {
        Object.defineProperty(inst, "_zod", _zodDesc);
      } finally {
        _zodDesc.value = void 0;
      }
    } else if (inst._zod.traits.has(name)) {
      return;
    }
    inst._zod.traits.add(name);
    initializer3(inst, def);
    if (initialized) {
      const own2 = Object.getPrototypeOf(inst);
      const ctorProto = inst._zod.constr.prototype;
      let up = own2;
      while (up && up !== ctorProto)
        up = Object.getPrototypeOf(up);
      const target = up ?? own2;
      if (!initialized.has(target)) {
        initialized.add(target);
        members(target, protoMembers);
      }
    }
    const proto2 = _.prototype;
    for (const k in proto2) {
      if (!Object.prototype.hasOwnProperty.call(proto2, k))
        continue;
      if (!(k in inst)) {
        inst[k] = proto2[k].bind(inst);
      }
    }
  }
  const Parent = params?.Parent ?? Object;
  class Definition extends Parent {
  }
  Object.defineProperty(Definition, "name", { value: name });
  function _(def) {
    const inst = params?.Parent ? newError(Definition) : this;
    init(inst, def);
    const deferred = inst._zod.deferred;
    if (deferred) {
      for (const fn of deferred) {
        fn();
      }
      inst._zod.deferred = void 0;
    }
    const pp = globalThis.__zod_globalConfig?.postProcessor;
    if (pp)
      pp(inst);
    return inst;
  }
  Object.defineProperty(_, "init", { value: init });
  Object.defineProperty(_, Symbol.hasInstance, {
    value: (inst) => {
      if (params?.Parent && inst instanceof params.Parent)
        return true;
      return inst?._zod?.traits?.has(name);
    }
  });
  Object.defineProperty(_, "name", { value: name });
  return _;
}
var $ZodAsyncError = class extends Error {
  constructor() {
    super(`Encountered Promise during synchronous parse. Use .parseAsync() instead.`);
  }
};
var $ZodEncodeError = class extends Error {
  constructor(name) {
    super(`Encountered unidirectional transform during encode: ${name}`);
    this.name = "ZodEncodeError";
  }
};
(_a = globalThis).__zod_globalConfig ?? (_a.__zod_globalConfig = {});
var globalConfig = globalThis.__zod_globalConfig;
function config(newConfig) {
  if (newConfig)
    Object.assign(globalConfig, newConfig);
  return globalConfig;
}

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/errors.js
function _getMessage() {
  const internals = this._zod;
  internals.message ?? (internals.message = JSON.stringify(internals.def, jsonStringifyReplacer, 2));
  return internals.message;
}
function _setMessage(value) {
  this._zod.message = value;
}
var _messageDesc = {
  get: _getMessage,
  set: _setMessage,
  enumerable: true,
  configurable: true
};
var _issuesDesc = { value: void 0, enumerable: false };
var _installedToString = /* @__PURE__ */ new WeakSet([Object.prototype, Error.prototype]);
var initializer = (inst, def) => {
  inst.name = "$ZodError";
  _issuesDesc.value = def;
  Object.defineProperty(inst, "issues", _issuesDesc);
  _issuesDesc.value = void 0;
  Object.defineProperty(inst, "message", _messageDesc);
  const proto = Object.getPrototypeOf(inst);
  if (!_installedToString.has(proto)) {
    _installedToString.add(proto);
    Object.defineProperty(proto, "toString", {
      configurable: true,
      enumerable: false,
      get() {
        const value = () => this.message;
        Object.defineProperty(this, "toString", { value, configurable: true, writable: true });
        return value;
      },
      set(value) {
        Object.defineProperty(this, "toString", { value, configurable: true, writable: true });
      }
    });
  }
};
var $ZodError = $constructor("$ZodError", initializer);
var $ZodRealError = $constructor("$ZodError", initializer, void 0, {
  Parent: Error
});
function node(obj, key, make) {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) {
    if (key === "__proto__") {
      Object.defineProperty(obj, key, { value: make(), writable: true, enumerable: true, configurable: true });
    } else {
      obj[key] = make();
    }
  }
  return obj[key];
}
function flattenError(error2, mapper = (issue2) => issue2.message) {
  const fieldErrors = {};
  const formErrors = [];
  for (const sub of error2.issues) {
    if (sub.path.length > 0) {
      node(fieldErrors, sub.path[0], () => []).push(mapper(sub));
    } else {
      formErrors.push(mapper(sub));
    }
  }
  return { formErrors, fieldErrors };
}
function formatError(error2, mapper = (issue2) => issue2.message) {
  const fieldErrors = { _errors: [] };
  const processError = (error3, path2 = []) => {
    for (const issue2 of error3.issues) {
      if (issue2.code === "invalid_union" && issue2.errors.length) {
        issue2.errors.map((issues) => processError({ issues }, [...path2, ...issue2.path]));
      } else if (issue2.code === "invalid_key") {
        processError({ issues: issue2.issues }, [...path2, ...issue2.path]);
      } else if (issue2.code === "invalid_element") {
        processError({ issues: issue2.issues }, [...path2, ...issue2.path]);
      } else {
        const fullpath = [...path2, ...issue2.path];
        if (fullpath.length === 0) {
          fieldErrors._errors.push(mapper(issue2));
        } else {
          let curr = fieldErrors;
          let i = 0;
          while (i < fullpath.length) {
            const el = fullpath[i];
            const terminal = i === fullpath.length - 1;
            if (el === "_errors") {
              if (terminal)
                curr._errors.push(mapper(issue2));
              i++;
              continue;
            }
            if (!Object.prototype.hasOwnProperty.call(curr, el)) {
              Object.defineProperty(curr, el, {
                value: { _errors: [] },
                enumerable: true,
                writable: true,
                configurable: true
              });
            }
            const node2 = curr[el];
            if (terminal) {
              node2._errors.push(mapper(issue2));
            }
            curr = node2;
            i++;
          }
        }
      }
    }
  };
  processError(error2);
  return fieldErrors;
}

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/parse.js
function finalizeParams(callee, params) {
  return { callee: params?.callee ?? callee, Err: params?.Err };
}
var _parse = (_Err) => {
  const fn = (schema, value, _ctx, _params) => {
    const ctx = _ctx ? { ..._ctx, async: false } : { async: false };
    const result = schema._zod.run({ value, issues: [] }, ctx);
    if (result instanceof Promise) {
      throw new $ZodAsyncError();
    }
    if (result.issues.length) {
      const e = new (_params?.Err ?? _Err)(result.issues.map((iss) => finalizeIssue(iss, ctx, config())));
      captureStackTrace(e, _params?.callee ?? fn);
      throw e;
    }
    return result.value;
  };
  return fn;
};
var _parseAsync = (_Err) => {
  const fn = async (schema, value, _ctx, params) => {
    const ctx = _ctx ? { ..._ctx, async: true } : { async: true };
    let result = schema._zod.run({ value, issues: [] }, ctx);
    if (result instanceof Promise)
      result = await result;
    if (result.issues.length) {
      const e = new (params?.Err ?? _Err)(result.issues.map((iss) => finalizeIssue(iss, ctx, config())));
      captureStackTrace(e, params?.callee ?? fn);
      throw e;
    }
    return result.value;
  };
  return fn;
};
var _safeParse = (_Err) => (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, async: false } : { async: false };
  const result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise) {
    throw new $ZodAsyncError();
  }
  return result.issues.length ? failure(_Err, result.issues, ctx) : { success: true, data: result.value };
};
function failure(Err, issues, ctx) {
  let error2;
  return {
    success: false,
    get error() {
      if (!error2) {
        error2 = new Err(issues.map((iss) => finalizeIssue(iss, ctx, config())));
        issues = void 0;
        ctx = void 0;
      }
      return error2;
    },
    set error(e) {
      error2 = e;
      issues = void 0;
      ctx = void 0;
    }
  };
}
var _safeParseAsync = (_Err) => async (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, async: true } : { async: true };
  let result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise)
    result = await result;
  return result.issues.length ? failure(_Err, result.issues, ctx) : { success: true, data: result.value };
};
var COMPILE_INVALID = /* @__PURE__ */ Symbol.for("zod.compile.invalid");
var COMPILE_FALLBACK = /* @__PURE__ */ Symbol.for("zod.compile.fallback");
var validate = ((schema, value, _ctx) => {
  const validator = schema._zod.bag.validator;
  if (validator !== void 0) {
    if (validator(value) !== COMPILE_INVALID)
      return true;
    if (validator.definite === true && _ctx === void 0)
      return false;
  }
  return validateFallback(schema, value, _ctx);
});
function validateFallback(schema, value, _ctx) {
  const ctx = _ctx ? { ..._ctx, async: false, abortEarly: true } : { async: false, abortEarly: true };
  const fallbackRun = schema._zod.bag.fallbackRun;
  let result;
  if (fallbackRun) {
    ctx[COMPILE_FALLBACK] = true;
    result = fallbackRun({ value, issues: [] }, ctx);
  } else {
    result = schema._zod.run({ value, issues: [] }, ctx);
  }
  if (result instanceof Promise) {
    throw new $ZodAsyncError();
  }
  return result.issues.length === 0;
}
var validateAsync = async (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, async: true, abortEarly: true } : { async: true, abortEarly: true };
  let result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise)
    result = await result;
  return result.issues.length === 0;
};
var _encode = (_Err) => {
  const parse3 = _parse(_Err);
  const fn = (schema, value, _ctx, _params) => {
    const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
    return parse3(schema, value, ctx, finalizeParams(fn, _params));
  };
  return fn;
};
var _decode = (_Err) => {
  const parse3 = _parse(_Err);
  const fn = (schema, value, _ctx, _params) => {
    return parse3(schema, value, _ctx, finalizeParams(fn, _params));
  };
  return fn;
};
var _encodeAsync = (_Err) => {
  const parseAsync2 = _parseAsync(_Err);
  const fn = async (schema, value, _ctx, _params) => {
    const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
    return await parseAsync2(schema, value, ctx, finalizeParams(fn, _params));
  };
  return fn;
};
var _decodeAsync = (_Err) => {
  const parseAsync2 = _parseAsync(_Err);
  const fn = async (schema, value, _ctx, _params) => {
    return await parseAsync2(schema, value, _ctx, finalizeParams(fn, _params));
  };
  return fn;
};
var _safeEncode = (_Err) => (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
  return _safeParse(_Err)(schema, value, ctx);
};
var _safeDecode = (_Err) => (schema, value, _ctx) => {
  return _safeParse(_Err)(schema, value, _ctx);
};
var _safeEncodeAsync = (_Err) => async (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
  return _safeParseAsync(_Err)(schema, value, ctx);
};
var _safeDecodeAsync = (_Err) => async (schema, value, _ctx) => {
  return _safeParseAsync(_Err)(schema, value, _ctx);
};

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/regexes.js
var cuid = /^[cC][0-9a-z]{6,}$/;
var cuid2 = /^[0-9a-z]+$/;
var ulid = /^[0-7][0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{25}$/;
var xid = /^[0-9a-vA-V]{20}$/;
var ksuid = /^[A-Za-z0-9]{27}$/;
var nanoid = /^[a-zA-Z0-9_-]{21}$/;
function nanoidOfLength(length) {
  return new RegExp(`^[a-zA-Z0-9_-]{${length}}$`);
}
var duration = /^P(?:(\d+W)|(?!.*W)(?=\d|T\d)(\d+Y)?(\d+M)?(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+([.,]\d+)?S)?)?)$/;
var guid = /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/;
var uuid = (version2) => {
  if (!version2)
    return /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/;
  return new RegExp(`^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-${version2}[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})$`);
};
var email = /^(?:[A-Za-z0-9_'+\-]+\.)*[A-Za-z0-9_'+\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/;
var _emoji = `^(?=[\\s\\S]*[\\p{Extended_Pictographic}\\p{Regional_Indicator}\\u20E3])[\\p{Extended_Pictographic}\\p{Emoji_Component}]+$`;
function emoji() {
  return new RegExp(_emoji, "u");
}
var ipv4 = /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])$/;
var ipv6 = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))$/;
var cidrv4 = /^((25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\/([0-9]|[1-2][0-9]|3[0-2])$/;
var cidrv6 = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))\/(12[0-8]|1[01][0-9]|[1-9]?[0-9])$/;
var base64 = /^$|^(?:[0-9a-zA-Z+/]{4})*(?:(?:[0-9a-zA-Z+/]{2}==)|(?:[0-9a-zA-Z+/]{3}=))?$/;
var base64url = /^(?:[A-Za-z0-9_-]{4})*(?:[A-Za-z0-9_-]{2,3})?$/;
var httpProtocol = /^https?$/;
var e164 = /^\+[1-9]\d{6,14}$/;
var dateSource = `(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))`;
function anchor(source) {
  return new RegExp(`^${source}$`);
}
var date = /* @__PURE__ */ anchor(dateSource);
function timeSource(args) {
  const hhmm = `(?:[01]\\d|2[0-3]):[0-5]\\d`;
  const regex = typeof args.precision === "number" ? args.precision === -1 ? `${hhmm}` : args.precision === 0 ? `${hhmm}:[0-5]\\d` : `${hhmm}:[0-5]\\d\\.\\d{${args.precision}}` : args.seconds ? `${hhmm}:[0-5]\\d(?:\\.\\d+)?` : `${hhmm}(?::[0-5]\\d(?:\\.\\d+)?)?`;
  return regex;
}
function time(args) {
  return new RegExp(`^${timeSource(args)}$`);
}
function datetime(args) {
  const opts = ["Z"];
  if (args.offset)
    opts.push(`([+-](?:[01]\\d|2[0-3]):[0-5]\\d)`);
  const qualified = `${timeSource({ precision: args.precision, seconds: true })}(?:${opts.join("|")})`;
  const timeRegex = args.local ? `${qualified}|${timeSource({ precision: args.precision })}` : qualified;
  return new RegExp(`^${dateSource}T(?:${timeRegex})$`);
}
var anyString = /^[\s\S]{0,}$/;
var integer = /^-?\d+$/;
var number = /^-?\d+(?:\.\d+)?$/;
var boolean = /^(?:true|false)$/i;
var _null = /^null$/i;
var lowercase = /^[^A-Z]*$/;
var uppercase = /^[^a-z]*$/;

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/checks.js
var $ZodCheck = /* @__PURE__ */ $constructor("$ZodCheck", (inst, def) => {
  var _a3;
  inst._zod ?? (inst._zod = {});
  inst._zod.def = def;
  (_a3 = inst._zod).onattach ?? (_a3.onattach = []);
});
var _whenHasLength = (payload) => {
  const val = payload.value;
  return !nullish(val) && val.length !== void 0;
};
var numericOriginMap = {
  number: "number",
  bigint: "bigint",
  object: "date"
};
var $ZodCheckLessThan = /* @__PURE__ */ $constructor("$ZodCheckLessThan", (inst, def) => {
  $ZodCheck.init(inst, def);
  const origin = numericOriginMap[typeof def.value];
  inst._zod.check = (payload) => {
    if (def.inclusive ? payload.value <= def.value : payload.value < def.value) {
      return;
    }
    payload.issues.push({
      origin: numericOriginMap[typeof payload.value] ?? origin,
      code: "too_big",
      maximum: typeof def.value === "object" ? def.value.getTime() : def.value,
      input: payload.value,
      inclusive: def.inclusive,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckGreaterThan = /* @__PURE__ */ $constructor("$ZodCheckGreaterThan", (inst, def) => {
  $ZodCheck.init(inst, def);
  const origin = numericOriginMap[typeof def.value];
  inst._zod.check = (payload) => {
    if (def.inclusive ? payload.value >= def.value : payload.value > def.value) {
      return;
    }
    payload.issues.push({
      origin: numericOriginMap[typeof payload.value] ?? origin,
      code: "too_small",
      minimum: typeof def.value === "object" ? def.value.getTime() : def.value,
      input: payload.value,
      inclusive: def.inclusive,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckMultipleOf = /* @__PURE__ */ $constructor("$ZodCheckMultipleOf", (inst, def) => {
  $ZodCheck.init(inst, def);
  inst._zod.check = (payload) => {
    if (typeof payload.value !== typeof def.value)
      throw new Error("Cannot mix number and bigint in multiple_of check.");
    const isMultiple = typeof payload.value === "bigint" ? (
      // `value % 0n` throws, and nothing is a multiple of zero — the number branch already fails this way via NaN
      def.value !== BigInt(0) && payload.value % def.value === BigInt(0)
    ) : floatSafeRemainder(payload.value, def.value) === 0;
    if (isMultiple)
      return;
    payload.issues.push({
      origin: typeof payload.value,
      code: "not_multiple_of",
      divisor: def.value,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckNumberFormat = /* @__PURE__ */ $constructor("$ZodCheckNumberFormat", (inst, def) => {
  $ZodCheck.init(inst, def);
  def.format = def.format || "float64";
  const isInt = def.format?.includes("int");
  const origin = isInt ? "int" : "number";
  const [minimum, maximum] = NUMBER_FORMAT_RANGES[def.format];
  inst._zod.check = (payload) => {
    const input2 = payload.value;
    if (isInt) {
      if (!Number.isInteger(input2)) {
        payload.issues.push({
          expected: origin,
          format: def.format,
          code: "invalid_type",
          continue: false,
          input: input2,
          inst
        });
        return;
      }
      if (!Number.isSafeInteger(input2)) {
        if (input2 > 0) {
          payload.issues.push({
            input: input2,
            code: "too_big",
            maximum: Number.MAX_SAFE_INTEGER,
            note: "Integers must be within the safe integer range.",
            inst,
            origin,
            inclusive: true,
            continue: !def.abort
          });
        } else {
          payload.issues.push({
            input: input2,
            code: "too_small",
            minimum: Number.MIN_SAFE_INTEGER,
            note: "Integers must be within the safe integer range.",
            inst,
            origin,
            inclusive: true,
            continue: !def.abort
          });
        }
        return;
      }
    }
    if (input2 < minimum) {
      payload.issues.push({
        origin: "number",
        input: input2,
        code: "too_small",
        minimum,
        inclusive: true,
        inst,
        continue: !def.abort
      });
    }
    if (input2 > maximum) {
      payload.issues.push({
        origin: "number",
        input: input2,
        code: "too_big",
        maximum,
        inclusive: true,
        inst,
        continue: !def.abort
      });
    }
  };
});
var $ZodCheckMaxLength = /* @__PURE__ */ $constructor("$ZodCheckMaxLength", (inst, def) => {
  var _a3;
  $ZodCheck.init(inst, def);
  (_a3 = inst._zod.def).when ?? (_a3.when = _whenHasLength);
  inst._zod.check = (payload) => {
    const input2 = payload.value;
    const units = input2.length;
    const length = typeof input2 === "string" && units > def.maximum ? codePointLength(input2) : units;
    if (length <= def.maximum)
      return;
    const origin = getLengthableOrigin(input2);
    payload.issues.push({
      origin,
      code: "too_big",
      maximum: def.maximum,
      inclusive: true,
      input: input2,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckMinLength = /* @__PURE__ */ $constructor("$ZodCheckMinLength", (inst, def) => {
  var _a3;
  $ZodCheck.init(inst, def);
  (_a3 = inst._zod.def).when ?? (_a3.when = _whenHasLength);
  inst._zod.check = (payload) => {
    const input2 = payload.value;
    const units = input2.length;
    const length = typeof input2 === "string" && units >= def.minimum && units < def.minimum * 2 ? codePointLength(input2) : units;
    if (length >= def.minimum)
      return;
    const origin = getLengthableOrigin(input2);
    payload.issues.push({
      origin,
      code: "too_small",
      minimum: def.minimum,
      inclusive: true,
      input: input2,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckLengthEquals = /* @__PURE__ */ $constructor("$ZodCheckLengthEquals", (inst, def) => {
  var _a3;
  $ZodCheck.init(inst, def);
  (_a3 = inst._zod.def).when ?? (_a3.when = _whenHasLength);
  inst._zod.check = (payload) => {
    const input2 = payload.value;
    const units = input2.length;
    const length = typeof input2 === "string" && units >= def.length && units <= def.length * 2 ? codePointLength(input2) : units;
    if (length === def.length)
      return;
    const origin = getLengthableOrigin(input2);
    const tooBig = length > def.length;
    payload.issues.push({
      origin,
      ...tooBig ? { code: "too_big", maximum: def.length } : { code: "too_small", minimum: def.length },
      inclusive: true,
      exact: true,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckStringFormat = /* @__PURE__ */ $constructor("$ZodCheckStringFormat", (inst, def) => {
  var _a3, _b;
  $ZodCheck.init(inst, def);
  if (def.pattern)
    (_a3 = inst._zod).check ?? (_a3.check = (payload) => {
      def.pattern.lastIndex = 0;
      if (def.pattern.test(payload.value))
        return;
      payload.issues.push({
        origin: "string",
        code: "invalid_format",
        format: def.format,
        input: payload.value,
        ...def.pattern ? { pattern: def.pattern.toString() } : {},
        inst,
        continue: !def.abort
      });
    });
  else
    (_b = inst._zod).check ?? (_b.check = () => {
    });
});
var $ZodCheckRegex = /* @__PURE__ */ $constructor("$ZodCheckRegex", (inst, def) => {
  $ZodCheckStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    def.pattern.lastIndex = 0;
    if (def.pattern.test(payload.value))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "regex",
      input: payload.value,
      pattern: def.pattern.toString(),
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckLowerCase = /* @__PURE__ */ $constructor("$ZodCheckLowerCase", (inst, def) => {
  def.pattern ?? (def.pattern = lowercase);
  $ZodCheckStringFormat.init(inst, def);
});
var $ZodCheckUpperCase = /* @__PURE__ */ $constructor("$ZodCheckUpperCase", (inst, def) => {
  def.pattern ?? (def.pattern = uppercase);
  $ZodCheckStringFormat.init(inst, def);
});
var $ZodCheckIncludes = /* @__PURE__ */ $constructor("$ZodCheckIncludes", (inst, def) => {
  $ZodCheck.init(inst, def);
  const escapedRegex = escapeRegex(def.includes);
  const pattern = new RegExp(typeof def.position === "number" ? `^.{${def.position},}${escapedRegex}` : escapedRegex);
  def.pattern = pattern;
  inst._zod.check = (payload) => {
    if (payload.value.includes(def.includes, def.position))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "includes",
      includes: def.includes,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckStartsWith = /* @__PURE__ */ $constructor("$ZodCheckStartsWith", (inst, def) => {
  $ZodCheck.init(inst, def);
  const pattern = new RegExp(`^${escapeRegex(def.prefix)}.*`);
  def.pattern ?? (def.pattern = pattern);
  inst._zod.check = (payload) => {
    if (payload.value.startsWith(def.prefix))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "starts_with",
      prefix: def.prefix,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckEndsWith = /* @__PURE__ */ $constructor("$ZodCheckEndsWith", (inst, def) => {
  $ZodCheck.init(inst, def);
  const pattern = new RegExp(`.*${escapeRegex(def.suffix)}$`);
  def.pattern ?? (def.pattern = pattern);
  inst._zod.check = (payload) => {
    if (payload.value.endsWith(def.suffix))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "ends_with",
      suffix: def.suffix,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckOverwrite = /* @__PURE__ */ $constructor("$ZodCheckOverwrite", (inst, def) => {
  $ZodCheck.init(inst, def);
  inst._zod.check = (payload) => {
    payload.value = def.tx(payload.value);
  };
});

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/doc.js
var Doc = class {
  constructor(args = [], closed = {}) {
    this.content = [];
    this.indent = 0;
    this.args = args;
    this.closed = closed;
  }
  // the compiler catches a child's throw and keeps writing into this doc, so the indent has to unwind with it
  indented(fn) {
    this.indent += 1;
    try {
      fn(this);
    } finally {
      this.indent -= 1;
    }
  }
  write(arg) {
    if (typeof arg === "function") {
      arg(this, { execution: "sync" });
      arg(this, { execution: "async" });
      return;
    }
    const content = arg;
    const lines = content.split("\n").filter((x) => x);
    const minIndent = Math.min(...lines.map((x) => x.length - x.trimStart().length));
    const dedented = lines.map((x) => x.slice(minIndent)).map((x) => " ".repeat(this.indent * 2) + x);
    for (const line3 of dedented) {
      this.content.push(line3);
    }
  }
  compile() {
    const F = Function;
    const content = this?.content ?? [``];
    const factory = new F(...Object.keys(this.closed), `return function (${this.args.join(", ")}) {
${content.join("\n")}
};`);
    return factory(...Object.values(this.closed));
  }
};

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/versions.js
var version = {
  major: 4,
  minor: 6,
  patch: 7
};

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/schemas.js
var $ZodType = /* @__PURE__ */ $constructor("$ZodType", (inst, def) => {
  var _a3;
  inst ?? (inst = {});
  inst._zod.def = def;
  inst._zod.bag = inst._zod.bag || {};
  inst._zod.version = version;
  const defChecks = inst._zod.def.checks;
  const checks = inst._zod.traits.has("$ZodCheck") ? [inst, ...defChecks ?? []] : defChecks?.length ? [...defChecks] : [];
  for (const ch of checks) {
    for (const fn of ch._zod.onattach) {
      fn(inst);
    }
  }
  if (checks.length === 0) {
    (_a3 = inst._zod).deferred ?? (_a3.deferred = []);
    inst._zod.deferred?.push(() => {
      inst._zod.run = inst._zod.parse;
    });
  } else {
    const runChecks = (payload, checks2, ctx) => {
      if (payload.memo)
        return payload;
      let isAborted = aborted(payload);
      let asyncResult;
      for (const ch of checks2) {
        if (ch._zod.def.when) {
          if (explicitlyAborted(payload))
            continue;
          const shouldRun = ch._zod.def.when(payload);
          if (!shouldRun)
            continue;
        } else if (isAborted) {
          continue;
        }
        const currLen = payload.issues.length;
        const _ = ch._zod.check(payload);
        if (_ instanceof Promise && ctx?.async === false) {
          throw new $ZodAsyncError();
        }
        if (asyncResult || _ instanceof Promise) {
          asyncResult = (asyncResult ?? Promise.resolve()).then(async () => {
            await _;
            const nextLen = payload.issues.length;
            if (nextLen === currLen)
              return;
            attachSchema(payload.issues, currLen, inst);
            if (!isAborted)
              isAborted = aborted(payload, currLen);
          });
        } else {
          const nextLen = payload.issues.length;
          if (nextLen === currLen)
            continue;
          attachSchema(payload.issues, currLen, inst);
          if (!isAborted)
            isAborted = aborted(payload, currLen);
        }
      }
      if (asyncResult) {
        return asyncResult.then(() => {
          return payload;
        });
      }
      return payload;
    };
    const handleCanaryResult = (canary, payload, ctx) => {
      if (aborted(canary)) {
        canary.aborted = true;
        return canary;
      }
      const checkResult = runChecks(payload, checks, ctx);
      if (checkResult instanceof Promise) {
        if (ctx.async === false)
          throw new $ZodAsyncError();
        return checkResult.then((checkResult2) => inst._zod.parse(checkResult2, ctx));
      }
      return inst._zod.parse(checkResult, ctx);
    };
    inst._zod.run = (payload, ctx) => {
      if (ctx.skipChecks) {
        return inst._zod.parse(payload, ctx);
      }
      if (ctx.direction === "backward") {
        const canary = inst._zod.parse({ value: payload.value, issues: [] }, { ...ctx, skipChecks: true });
        if (canary instanceof Promise) {
          return canary.then((canary2) => {
            return handleCanaryResult(canary2, payload, ctx);
          });
        }
        return handleCanaryResult(canary, payload, ctx);
      }
      const result = inst._zod.parse(payload, ctx);
      if (result instanceof Promise) {
        if (ctx.async === false)
          throw new $ZodAsyncError();
        return result.then((result2) => runChecks(result2, checks, ctx));
      }
      return runChecks(result, checks, ctx);
    };
  }
}, {
  // Wrappers extend this by installing a richer factory over it; reading it eagerly would defeat the laziness.
  get "~standard"() {
    return hide(this, "~standard", standardProps(this));
  },
  set "~standard"(value) {
    own(this, "~standard", value);
  }
});
var toStandardResult = (r, ctx) => r.issues.length ? { issues: r.issues.map((iss) => finalizeIssue(iss, ctx, config())) } : { value: r.value };
async function validateAsync2(inst, value) {
  const ctx = { async: true };
  return toStandardResult(await inst._zod.run({ value, issues: [] }, ctx), ctx);
}
function standardProps(inst) {
  return {
    validate: (value) => {
      const ctx = { async: false };
      try {
        const r = inst._zod.run({ value, issues: [] }, ctx);
        if (!(r instanceof Promise))
          return toStandardResult(r, ctx);
      } catch (_) {
      }
      return validateAsync2(inst, value);
    },
    vendor: "zod",
    version: 1
  };
}
var $ZodString = /* @__PURE__ */ $constructor("$ZodString", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = def.pattern ?? anyString;
  inst._zod.parse = (payload, _) => {
    if (def.coerce)
      try {
        payload.value = String(payload.value);
      } catch (_2) {
      }
    if (typeof payload.value === "string")
      return payload;
    payload.issues.push({
      expected: "string",
      code: "invalid_type",
      input: payload.value,
      inst
    });
    return payload;
  };
});
var $ZodStringFormat = /* @__PURE__ */ $constructor("$ZodStringFormat", (inst, def) => {
  $ZodCheckStringFormat.init(inst, def);
  $ZodString.init(inst, def);
});
var $ZodGUID = /* @__PURE__ */ $constructor("$ZodGUID", (inst, def) => {
  def.pattern ?? (def.pattern = guid);
  $ZodStringFormat.init(inst, def);
});
var $ZodUUID = /* @__PURE__ */ $constructor("$ZodUUID", (inst, def) => {
  if (def.version) {
    const versionMap = {
      v1: 1,
      v2: 2,
      v3: 3,
      v4: 4,
      v5: 5,
      v6: 6,
      v7: 7,
      v8: 8
    };
    const v = versionMap[def.version];
    if (v === void 0)
      throw new Error(`Invalid UUID version: "${def.version}"`);
    def.pattern ?? (def.pattern = uuid(v));
  } else
    def.pattern ?? (def.pattern = uuid());
  $ZodStringFormat.init(inst, def);
});
var $ZodEmail = /* @__PURE__ */ $constructor("$ZodEmail", (inst, def) => {
  def.pattern ?? (def.pattern = email);
  $ZodStringFormat.init(inst, def);
});
var URL_BAD_FORMAT = 1;
var URL_UNPARSEABLE = 2;
function canParseURL(input2) {
  try {
    if (typeof URL !== "undefined" && typeof URL.canParse === "function")
      return URL.canParse(input2);
    new URL(input2);
    return true;
  } catch {
    return false;
  }
}
function validateURL(trimmed, def) {
  if (!("normalize" in def) && !("hostname" in def) && !("protocol" in def)) {
    return canParseURL(trimmed) || URL_UNPARSEABLE;
  }
  return parseURLObject(trimmed, def);
}
function parseURLObject(trimmed, def) {
  if (!def.normalize && def.protocol?.source === httpProtocol.source && !/^https?:\/\//i.test(trimmed)) {
    return URL_BAD_FORMAT;
  }
  try {
    if (typeof URL !== "undefined") {
      const URLStatic = URL;
      if (typeof URLStatic.parse === "function")
        return URLStatic.parse(trimmed) ?? URL_UNPARSEABLE;
    }
    return new URL(trimmed);
  } catch {
    return URL_UNPARSEABLE;
  }
}
var asciiTabOrNewline = /[\t\n\r]/g;
function stripTabAndNewline(value) {
  return value.replace(asciiTabOrNewline, "");
}
function urlHostnameOk(url, hostname) {
  hostname.lastIndex = 0;
  return hostname.test(url.hostname);
}
function urlProtocolOk(url, protocol) {
  protocol.lastIndex = 0;
  return protocol.test(url.protocol.endsWith(":") ? url.protocol.slice(0, -1) : url.protocol);
}
var $ZodURL = /* @__PURE__ */ $constructor("$ZodURL", (inst, def) => {
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    try {
      const trimmed = payload.value.trim();
      const url = validateURL(trimmed, def);
      if (url === URL_BAD_FORMAT) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          note: "Invalid URL format",
          input: payload.value,
          inst,
          continue: !def.abort
        });
        return;
      }
      if (url === URL_UNPARSEABLE) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          input: payload.value,
          inst,
          continue: !def.abort
        });
        return;
      }
      if (url === true) {
        payload.value = stripTabAndNewline(trimmed);
        return;
      }
      if (def.hostname && !urlHostnameOk(url, def.hostname)) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          note: "Invalid hostname",
          pattern: def.hostname.source,
          input: payload.value,
          inst,
          continue: !def.abort
        });
      }
      if (def.protocol && !urlProtocolOk(url, def.protocol)) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          note: "Invalid protocol",
          pattern: def.protocol.source,
          input: payload.value,
          inst,
          continue: !def.abort
        });
      }
      payload.value = def.normalize ? url.href : stripTabAndNewline(trimmed);
      return;
    } catch (_) {
      payload.issues.push({
        code: "invalid_format",
        format: "url",
        input: payload.value,
        inst,
        continue: !def.abort
      });
    }
  };
});
var $ZodEmoji = /* @__PURE__ */ $constructor("$ZodEmoji", (inst, def) => {
  def.pattern ?? (def.pattern = emoji());
  $ZodStringFormat.init(inst, def);
});
var $ZodNanoID = /* @__PURE__ */ $constructor("$ZodNanoID", (inst, def) => {
  if (def.length !== void 0 && (!Number.isInteger(def.length) || def.length < 1))
    throw new Error(`Invalid nanoid length: ${def.length}`);
  def.pattern ?? (def.pattern = def.length === void 0 ? nanoid : nanoidOfLength(def.length));
  $ZodStringFormat.init(inst, def);
});
var $ZodCUID = /* @__PURE__ */ $constructor("$ZodCUID", (inst, def) => {
  def.pattern ?? (def.pattern = cuid);
  $ZodStringFormat.init(inst, def);
});
var $ZodCUID2 = /* @__PURE__ */ $constructor("$ZodCUID2", (inst, def) => {
  def.pattern ?? (def.pattern = cuid2);
  $ZodStringFormat.init(inst, def);
});
var $ZodULID = /* @__PURE__ */ $constructor("$ZodULID", (inst, def) => {
  def.pattern ?? (def.pattern = ulid);
  $ZodStringFormat.init(inst, def);
});
var $ZodXID = /* @__PURE__ */ $constructor("$ZodXID", (inst, def) => {
  def.pattern ?? (def.pattern = xid);
  $ZodStringFormat.init(inst, def);
});
var $ZodKSUID = /* @__PURE__ */ $constructor("$ZodKSUID", (inst, def) => {
  def.pattern ?? (def.pattern = ksuid);
  $ZodStringFormat.init(inst, def);
});
var $ZodISODateTime = /* @__PURE__ */ $constructor("$ZodISODateTime", (inst, def) => {
  def.pattern ?? (def.pattern = datetime(def));
  $ZodStringFormat.init(inst, def);
});
var $ZodISODate = /* @__PURE__ */ $constructor("$ZodISODate", (inst, def) => {
  def.pattern ?? (def.pattern = date);
  $ZodStringFormat.init(inst, def);
});
var $ZodISOTime = /* @__PURE__ */ $constructor("$ZodISOTime", (inst, def) => {
  def.pattern ?? (def.pattern = time(def));
  $ZodStringFormat.init(inst, def);
});
var $ZodISODuration = /* @__PURE__ */ $constructor("$ZodISODuration", (inst, def) => {
  def.pattern ?? (def.pattern = duration);
  $ZodStringFormat.init(inst, def);
});
var $ZodIPv4 = /* @__PURE__ */ $constructor("$ZodIPv4", (inst, def) => {
  def.pattern ?? (def.pattern = ipv4);
  $ZodStringFormat.init(inst, def);
});
var ipv6Alphabet = /^[0-9a-fA-F:.]+$/;
function isValidIPv6(value) {
  if (!ipv6Alphabet.test(value))
    return false;
  return canParseURL(`http://[${value}]`);
}
var $ZodIPv6 = /* @__PURE__ */ $constructor("$ZodIPv6", (inst, def) => {
  def.pattern ?? (def.pattern = ipv6);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (!isValidIPv6(payload.value)) {
      payload.issues.push({
        code: "invalid_format",
        format: "ipv6",
        input: payload.value,
        inst,
        continue: !def.abort
      });
    }
  };
});
var $ZodCIDRv4 = /* @__PURE__ */ $constructor("$ZodCIDRv4", (inst, def) => {
  def.pattern ?? (def.pattern = cidrv4);
  $ZodStringFormat.init(inst, def);
});
function isValidCIDRv6(value) {
  const parts = value.split("/");
  if (parts.length !== 2)
    return false;
  const [address, prefix] = parts;
  if (!prefix)
    return false;
  const prefixNum = Number(prefix);
  if (`${prefixNum}` !== prefix)
    return false;
  if (prefixNum < 0 || prefixNum > 128)
    return false;
  return isValidIPv6(address);
}
var $ZodCIDRv6 = /* @__PURE__ */ $constructor("$ZodCIDRv6", (inst, def) => {
  def.pattern ?? (def.pattern = cidrv6);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (!isValidCIDRv6(payload.value)) {
      payload.issues.push({
        code: "invalid_format",
        format: "cidrv6",
        input: payload.value,
        inst,
        continue: !def.abort
      });
    }
  };
});
function isValidBase64(data) {
  if (data === "")
    return true;
  if (/\s/.test(data))
    return false;
  if (data.length % 4 !== 0)
    return false;
  try {
    atob(data);
    return true;
  } catch {
    return false;
  }
}
var base64Charset = /^[0-9a-zA-Z+/]*={0,2}$/;
var $ZodBase64 = /* @__PURE__ */ $constructor("$ZodBase64", (inst, def) => {
  def.pattern ?? (def.pattern = base64Charset);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (isValidBase64(payload.value))
      return;
    payload.issues.push({
      code: "invalid_format",
      format: "base64",
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var base64urlCharset = /^[A-Za-z0-9_-]*$/;
function isValidBase64URL(data) {
  if (!base64urlCharset.test(data))
    return false;
  const base642 = data.replace(/[-_]/g, (c) => c === "-" ? "+" : "/");
  const padded = base642.padEnd(Math.ceil(base642.length / 4) * 4, "=");
  return isValidBase64(padded);
}
var $ZodBase64URL = /* @__PURE__ */ $constructor("$ZodBase64URL", (inst, def) => {
  def.pattern ?? (def.pattern = base64urlCharset);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (isValidBase64URL(payload.value))
      return;
    payload.issues.push({
      code: "invalid_format",
      format: "base64url",
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodE164 = /* @__PURE__ */ $constructor("$ZodE164", (inst, def) => {
  def.pattern ?? (def.pattern = e164);
  $ZodStringFormat.init(inst, def);
});
function isValidJWT(token, algorithm = null) {
  try {
    const tokensParts = token.split(".");
    if (tokensParts.length !== 3)
      return false;
    const [header] = tokensParts;
    if (!header)
      return false;
    const parsedHeader = JSON.parse(atob(header));
    if ("typ" in parsedHeader && parsedHeader?.typ !== "JWT")
      return false;
    if (!parsedHeader.alg)
      return false;
    if (algorithm && (!("alg" in parsedHeader) || parsedHeader.alg !== algorithm))
      return false;
    return true;
  } catch {
    return false;
  }
}
var $ZodJWT = /* @__PURE__ */ $constructor("$ZodJWT", (inst, def) => {
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (isValidJWT(payload.value, def.alg))
      return;
    payload.issues.push({
      code: "invalid_format",
      format: "jwt",
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodNumber = /* @__PURE__ */ $constructor("$ZodNumber", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = number;
  inst._zod.parse = (payload, _ctx) => {
    if (def.coerce)
      try {
        payload.value = Number(payload.value);
      } catch (_) {
      }
    const input2 = payload.value;
    if (typeof input2 === "number" && !Number.isNaN(input2) && Number.isFinite(input2)) {
      return payload;
    }
    const received = typeof input2 === "number" ? Number.isNaN(input2) ? "NaN" : !Number.isFinite(input2) ? String(input2) : void 0 : void 0;
    payload.issues.push({
      expected: "number",
      code: "invalid_type",
      input: input2,
      inst,
      ...received ? { received } : {}
    });
    return payload;
  };
});
var $ZodNumberFormat = /* @__PURE__ */ $constructor("$ZodNumberFormat", (inst, def) => {
  $ZodCheckNumberFormat.init(inst, def);
  $ZodNumber.init(inst, def);
});
var $ZodBoolean = /* @__PURE__ */ $constructor("$ZodBoolean", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = boolean;
  inst._zod.parse = (payload, _ctx) => {
    if (def.coerce)
      try {
        payload.value = Boolean(payload.value);
      } catch (_) {
      }
    const input2 = payload.value;
    if (typeof input2 === "boolean")
      return payload;
    payload.issues.push({
      expected: "boolean",
      code: "invalid_type",
      input: input2,
      inst
    });
    return payload;
  };
});
var $ZodNull = /* @__PURE__ */ $constructor("$ZodNull", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = _null;
  inst._zod.values = /* @__PURE__ */ new Set([null]);
  inst._zod.parse = (payload, _ctx) => {
    const input2 = payload.value;
    if (input2 === null)
      return payload;
    payload.issues.push({
      expected: "null",
      code: "invalid_type",
      input: input2,
      inst
    });
    return payload;
  };
});
var $ZodUnknown = /* @__PURE__ */ $constructor("$ZodUnknown", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload) => payload;
});
var $ZodNever = /* @__PURE__ */ $constructor("$ZodNever", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, _ctx) => {
    payload.issues.push({
      expected: "never",
      code: "invalid_type",
      input: payload.value,
      inst
    });
    return payload;
  };
});
function capSize(inst, size) {
  const caps = sizeCaps(inst._zod.def.checks);
  if (!caps.length)
    return;
  const cap = Math.min(...caps.map((c) => c[0]));
  const parse3 = inst._zod.parse;
  inst._zod.parse = (payload, ctx) => {
    const n = size(payload.value);
    if (n > cap && !ctx?.skipChecks && ctx?.direction !== "backward") {
      for (const [max, ch] of sizeCaps(inst._zod.def.checks)) {
        if (n > max && ch._zod.def.when(payload)) {
          const start = payload.issues.length;
          ch._zod.check(payload);
          payload.issues[start].continue = false;
          attachSchema(payload.issues, start, inst);
          return payload;
        }
      }
    }
    return parse3(payload, ctx);
  };
}
var arraySize = (input2) => Array.isArray(input2) ? input2.length : -1;
function handleArrayResult(result, final, index) {
  if (result.issues.length) {
    final.issues.push(...prefixIssues(index, result.issues));
  }
  final.value[index] = result.value;
}
var $ZodArray = /* @__PURE__ */ $constructor("$ZodArray", (inst, def) => {
  $ZodType.init(inst, def);
  const memo2 = globalConfig.memoizer;
  memo2?.attach(inst);
  inst._zod.parse = (payload, ctx) => {
    const input2 = payload.value;
    if (!Array.isArray(input2)) {
      payload.issues.push({
        expected: "array",
        code: "invalid_type",
        input: input2,
        inst
      });
      return payload;
    }
    payload.value = memo2 ? memo2.alloc(inst, payload, Array(input2.length), ctx) : Array(input2.length);
    const proms = [];
    const abortEarly = ctx?.abortEarly;
    for (let i = 0; i < input2.length; i++) {
      const item = input2[i];
      const result = def.element._zod.run({
        value: item,
        issues: []
      }, ctx);
      if (result instanceof Promise) {
        proms.push(result.then((result2) => handleArrayResult(result2, payload, i)));
      } else {
        handleArrayResult(result, payload, i);
        if (abortEarly && result.issues.length !== 0 && aborted(result))
          break;
      }
    }
    if (proms.length) {
      return Promise.all(proms).then(() => payload);
    }
    return payload;
  };
  capSize(inst, arraySize);
});
function handlePropertyResult(result, final, key, input2, optin, optout) {
  const isPresent = key in input2;
  const isOptionalOut = optout === "optional";
  if (!isPresent && isOptionalOut && optin === "optional") {
    return;
  }
  if (result.issues.length) {
    if (optin !== void 0 && isOptionalOut && !isPresent) {
      return;
    }
    final.issues.push(...prefixIssues(key, result.issues));
  }
  if (!isPresent && optin === void 0) {
    if (!result.issues.length) {
      final.issues.push({
        code: "invalid_type",
        expected: "nonoptional",
        input: void 0,
        path: [key]
      });
    }
    return;
  }
  if (result.value === void 0) {
    if (isPresent || optin === "defaulted" && !isOptionalOut) {
      final.value[key] = void 0;
    }
  } else {
    final.value[key] = result.value;
  }
}
var NO_SYMBOL_KEYS = [];
function normalizeDef(def) {
  const keys = Object.keys(def.shape);
  const ownSymbols = Object.getOwnPropertySymbols(def.shape);
  const symbolKeys = ownSymbols.length ? ownSymbols : NO_SYMBOL_KEYS;
  const allKeys = symbolKeys.length ? [...keys, ...symbolKeys] : keys;
  for (const k of allKeys) {
    if (!def.shape?.[k]?._zod?.traits?.has("$ZodType")) {
      throw new Error(`Invalid element at key "${String(k)}": expected a Zod schema`);
    }
  }
  const okeys = optionalKeys(def.shape);
  return {
    ...def,
    allKeys,
    symbolKeys,
    // string-only: handleCatchall matches it against `for...in`, which never yields a symbol
    keySet: new Set(keys),
    numKeys: keys.length,
    optionalKeys: new Set(okeys)
  };
}
function handleCatchall(proms, input2, payload, ctx, def, inst, abortEarly) {
  const unrecognized = [];
  const keySet = def.keySet;
  const _catchall = def.catchall._zod;
  const t = _catchall.def.type;
  const optin = _catchall.optin;
  const optout = _catchall.optout;
  let seen = 0;
  for (const key in input2) {
    if (abortEarly && payload.issues.length !== seen) {
      if (aborted(payload, seen))
        break;
      seen = payload.issues.length;
    }
    if (keySet.has(key))
      continue;
    if (key === "__proto__") {
      if (t === "never")
        unrecognized.push(key);
      continue;
    }
    if (t === "never") {
      unrecognized.push(key);
      continue;
    }
    const r = _catchall.run({ value: input2[key], issues: [] }, ctx);
    if (r instanceof Promise) {
      proms.push(r.then((r2) => handlePropertyResult(r2, payload, key, input2, optin, optout)));
    } else {
      handlePropertyResult(r, payload, key, input2, optin, optout);
    }
  }
  if (unrecognized.length) {
    payload.issues.push({
      code: "unrecognized_keys",
      keys: unrecognized,
      input: input2,
      inst,
      // Describes the shape of the input, not the validity of the parsed value, so it never aborts. The parse still fails; the schema's own checks just get to run first, and an enclosing intersection can reconcile the key against a sibling operand.
      continue: true
    });
  }
  if (!proms.length)
    return payload;
  return Promise.all(proms).then(() => {
    return payload;
  });
}
var $ZodObject = /* @__PURE__ */ $constructor("$ZodObject", (inst, def) => {
  $ZodType.init(inst, def);
  const desc = Object.getOwnPropertyDescriptor(def, "shape");
  const sh = desc?.get ? desc.get.raw : def.shape ?? {};
  if (sh) {
    const get = () => {
      const newSh = { ...sh };
      Object.defineProperty(def, "shape", { value: newSh });
      get.raw = newSh;
      return newSh;
    };
    get.raw = sh;
    Object.defineProperty(def, "shape", { get });
  }
  const _normalized = cached(() => normalizeDef(def));
  defineLazyInternal(inst, "propValues", (zod) => {
    const shape = zod.def.shape;
    const propValues = {};
    for (const key in shape) {
      const field2 = shape[key]._zod;
      if (field2.values) {
        if (!Object.prototype.hasOwnProperty.call(propValues, key)) {
          assignProp(propValues, key, /* @__PURE__ */ new Set());
        }
        for (const v of field2.values)
          propValues[key].add(v);
        if (field2.optin !== void 0)
          propValues[key].add(void 0);
      }
    }
    return propValues;
  });
  const isObject2 = isObject;
  const catchall = def.catchall;
  let value;
  const memo2 = globalConfig.memoizer;
  memo2?.attach(inst);
  inst._zod.parse = (payload, ctx) => {
    value ?? (value = _normalized.value);
    const input2 = payload.value;
    if (!isObject2(input2)) {
      payload.issues.push({
        expected: "object",
        code: "invalid_type",
        input: input2,
        inst
      });
      return payload;
    }
    payload.value = memo2 ? memo2.alloc(inst, payload, {}, ctx) : {};
    const proms = [];
    const shape = value.shape;
    const abortEarly = ctx?.abortEarly;
    let seen = payload.issues.length;
    for (const key of value.allKeys) {
      if (abortEarly && payload.issues.length !== seen) {
        if (aborted(payload, seen))
          break;
        seen = payload.issues.length;
      }
      if (key === "__proto__")
        continue;
      const el = shape[key];
      const optin = el._zod.optin;
      const optout = el._zod.optout;
      const r = el._zod.run({ value: input2[key], issues: [] }, ctx);
      if (r instanceof Promise) {
        proms.push(r.then((r2) => handlePropertyResult(r2, payload, key, input2, optin, optout)));
      } else {
        handlePropertyResult(r, payload, key, input2, optin, optout);
      }
    }
    if (!catchall) {
      return proms.length ? Promise.all(proms).then(() => payload) : payload;
    }
    return handleCatchall(proms, input2, payload, ctx, _normalized.value, inst, abortEarly === true);
  };
});
var $ZodObjectJIT = /* @__PURE__ */ $constructor("$ZodObjectJIT", (inst, def) => {
  $ZodObject.init(inst, def);
  const superParse = inst._zod.parse;
  const _normalized = cached(() => normalizeDef(def));
  const memo2 = globalConfig.memoizer;
  const generateFastpass = (shape) => {
    const normalized = _normalized.value;
    const syms = normalized.symbolKeys;
    const doc = new Doc(["payload", "ctx"], { shape, inst, memo: memo2, syms });
    const parseStr = (k) => `shape[${k}]._zod.run({ value: input[${k}], issues: [] }, ctx)`;
    const prefixStr = (id, k) => `
          let ${id}_ab = false;
          for (let i = 0; i < ${id}.issues.length; i++) {
            const iss = ${id}.issues[i];
            iss.path = iss.path ? [${k}, ...iss.path] : [${k}];
            payload.issues.push(iss);
            if (iss.continue !== true) ${id}_ab = true;
          }
          if (${id}_ab && ctx && ctx.abortEarly) {
            payload.value = newResult;
            return payload;
          }`;
    doc.write(`const input = payload.value;`);
    const ids = /* @__PURE__ */ Object.create(null);
    let counter = 0;
    for (const key of normalized.allKeys) {
      ids[key] = `key_${counter++}`;
    }
    doc.write(memo2 ? `const newResult = memo.alloc(inst, payload, {}, ctx);` : `const newResult = {};`);
    for (const key of normalized.allKeys) {
      if (key === "__proto__")
        continue;
      const id = ids[key];
      const k = typeof key === "symbol" ? `syms[${syms.indexOf(key)}]` : esc(key);
      const isPresent = `${k} in input`;
      const schema = shape[key];
      const optin = schema?._zod?.optin;
      const isOptionalIn = optin !== void 0;
      const isOptionalOut = schema?._zod?.optout === "optional";
      doc.write(`const ${id} = ${parseStr(k)};`);
      if (isOptionalIn && isOptionalOut) {
        const assign = optin === "optional" ? `${id}_present` : `${id}.value !== undefined || ${id}_present`;
        doc.write(`
        const ${id}_present = ${isPresent};
        if (!${id}.issues.length || ${id}_present) {
          if (${id}.issues.length) {${prefixStr(id, k)}
          }

          if (${assign}) {
            newResult[${k}] = ${id}.value;
          }
        }

      `);
      } else if (!isOptionalIn) {
        doc.write(`
        const ${id}_present = ${isPresent};
        if (${id}.issues.length) {${prefixStr(id, k)}
        }
        if (!${id}_present && !${id}.issues.length) {
          payload.issues.push({
            code: "invalid_type",
            expected: "nonoptional",
            input: undefined,
            path: [${k}]
          });
          if (ctx && ctx.abortEarly) {
            payload.value = newResult;
            return payload;
          }
        }

        if (${id}_present) {
          newResult[${k}] = ${id}.value;
        }

      `);
      } else {
        doc.write(`
        if (${id}.issues.length) {${prefixStr(id, k)}
        }
      `);
        if (optin === "defaulted") {
          doc.write(`newResult[${k}] = ${id}.value;`);
        } else {
          doc.write(`
        if (${id}.value !== undefined || ${isPresent}) {
          newResult[${k}] = ${id}.value;
        }
      `);
        }
      }
    }
    doc.write(`payload.value = newResult;`);
    doc.write(`return payload;`);
    return doc.compile();
  };
  let fastpass;
  const isObject2 = isObject;
  const jit = !globalConfig.jitless;
  const allowsEval2 = allowsEval;
  const fastEnabled = jit && allowsEval2.value;
  const catchall = def.catchall;
  let value;
  inst._zod.parse = (payload, ctx) => {
    value ?? (value = _normalized.value);
    const input2 = payload.value;
    if (!isObject2(input2)) {
      payload.issues.push({
        expected: "object",
        code: "invalid_type",
        input: input2,
        inst
      });
      return payload;
    }
    if (jit && fastEnabled && ctx?.async === false && ctx.jitless !== true) {
      if (!fastpass)
        fastpass = generateFastpass(def.shape);
      payload = fastpass(payload, ctx);
      if (!catchall)
        return payload;
      return handleCatchall([], input2, payload, ctx, value, inst, ctx?.abortEarly === true);
    }
    return superParse(payload, ctx);
  };
});
function handleUnionResults(results, final, inst, ctx) {
  for (const result of results) {
    if (result.issues.length === 0) {
      final.value = result.value;
      return final;
    }
  }
  const nonaborted = results.filter((r) => !aborted(r));
  if (nonaborted.length === 1) {
    final.value = nonaborted[0].value;
    return nonaborted[0];
  }
  final.issues.push({
    code: "invalid_union",
    input: final.value,
    inst,
    errors: results.map((result) => result.issues.map((iss) => finalizeIssue(iss, ctx, config())))
  });
  return final;
}
var $ZodUnion = /* @__PURE__ */ $constructor("$ZodUnion", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "optin", (zod) => zod.def.options.some((o) => o._zod.optin === "defaulted") ? "defaulted" : zod.def.options.some((o) => o._zod.optin !== void 0) ? "optional" : void 0);
  defineLazyInternal(inst, "optout", (zod) => zod.def.options.some((o) => o._zod.optout === "optional") ? "optional" : void 0);
  defineLazyInternal(inst, "values", (zod) => {
    if (zod.def.options.every((o) => o._zod.values)) {
      return new Set(zod.def.options.flatMap((option) => Array.from(option._zod.values)));
    }
    return void 0;
  });
  defineLazyInternal(inst, "pattern", (zod) => {
    if (zod.def.options.every((o) => o._zod.pattern)) {
      const patterns = zod.def.options.map((o) => o._zod.pattern);
      return new RegExp(`^(${patterns.map((p) => cleanRegex(p.source)).join("|")})$`);
    }
    return void 0;
  });
  const first = def.options.length === 1 ? def.options[0]._zod.run : null;
  inst._zod.parse = (payload, ctx) => {
    if (first) {
      return first(payload, ctx);
    }
    let async = false;
    const results = [];
    for (const option of def.options) {
      const result = option._zod.run({
        value: payload.value,
        issues: []
      }, ctx);
      if (result instanceof Promise) {
        results.push(result);
        async = true;
      } else {
        if (result.issues.length === 0)
          return result;
        results.push(result);
      }
    }
    if (!async)
      return handleUnionResults(results, payload, inst, ctx);
    return Promise.all(results).then((results2) => {
      return handleUnionResults(results2, payload, inst, ctx);
    });
  };
});
function discriminatorMap(def) {
  const map = /* @__PURE__ */ new Map();
  for (const option of def.options) {
    const values = option._zod.propValues?.[def.discriminator];
    if (!values || values.size === 0)
      throw new Error(`Invalid discriminated union option at index "${def.options.indexOf(option)}"`);
    for (const value of values) {
      if (map.has(value)) {
        if (value !== void 0)
          throw new Error(`Duplicate discriminator value "${String(value)}"`);
        map.set(value, null);
      } else {
        map.set(value, option);
      }
    }
  }
  return map;
}
var $ZodDiscriminatedUnion = /* @__PURE__ */ $constructor("$ZodDiscriminatedUnion", (inst, def) => {
  def.inclusive = false;
  $ZodUnion.init(inst, def);
  const _super = inst._zod.parse;
  defineLazyInternal(inst, "propValues", (zod) => {
    const propValues = {};
    let undefinedCount = 0;
    for (const option of zod.def.options) {
      const pv = option._zod.propValues;
      if (!pv || Object.keys(pv).length === 0)
        throw new Error(`Invalid discriminated union option at index "${zod.def.options.indexOf(option)}"`);
      if (pv[zod.def.discriminator]?.has(void 0))
        undefinedCount++;
      for (const [k, v] of Object.entries(pv)) {
        if (!Object.prototype.hasOwnProperty.call(propValues, k)) {
          assignProp(propValues, k, /* @__PURE__ */ new Set());
        }
        for (const val of v) {
          propValues[k].add(val);
        }
      }
    }
    if (!zod.def.unionFallback && undefinedCount > 1)
      propValues[zod.def.discriminator]?.delete(void 0);
    return propValues;
  });
  def.options.forEach((option, i) => {
    const propShape = rawShape(option._zod.def);
    if (propShape && !Object.prototype.hasOwnProperty.call(propShape, def.discriminator)) {
      throw new Error(`Invalid discriminated union option at index "${i}"`);
    }
  });
  const disc = cached(() => discriminatorMap(def));
  inst._zod.parse = (payload, ctx) => {
    const input2 = payload.value;
    if (!isObject(input2)) {
      payload.issues.push({
        code: "invalid_type",
        expected: "object",
        input: input2,
        inst
      });
      return payload;
    }
    const value = input2?.[def.discriminator];
    const opt = disc.value.get(value);
    if (opt && (value !== void 0 || ctx.direction !== "backward")) {
      return opt._zod.run(payload, ctx);
    }
    if (def.unionFallback || ctx.direction === "backward") {
      return _super(payload, ctx);
    }
    payload.issues.push({
      code: "invalid_union",
      errors: [],
      note: "No matching discriminator",
      discriminator: def.discriminator,
      options: Array.from(disc.value.keys()).filter((value2) => disc.value.get(value2) !== null),
      input: input2,
      path: [def.discriminator],
      inst
    });
    return payload;
  };
});
var $ZodIntersection = /* @__PURE__ */ $constructor("$ZodIntersection", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, ctx) => {
    const input2 = payload.value;
    const left = def.left._zod.run({ value: input2, issues: [] }, ctx);
    const right = def.right._zod.run({ value: input2, issues: [] }, ctx);
    const async = left instanceof Promise || right instanceof Promise;
    if (async) {
      return Promise.all([left, right]).then(([left2, right2]) => {
        return handleIntersectionResults(payload, left2, right2);
      });
    }
    return handleIntersectionResults(payload, left, right);
  };
});
function mergeValues(a, b) {
  if (a === b) {
    return { valid: true, data: a };
  }
  if (a instanceof Date && b instanceof Date && +a === +b) {
    return { valid: true, data: a };
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const bKeys = Object.keys(b);
    const sharedKeys = Object.keys(a).filter((key) => bKeys.indexOf(key) !== -1);
    const newObj = { ...a, ...b };
    if (Object.prototype.hasOwnProperty.call(newObj, "__proto__"))
      delete newObj.__proto__;
    for (const key of sharedKeys) {
      if (key === "__proto__")
        continue;
      const sharedValue = mergeValues(a[key], b[key]);
      if (!sharedValue.valid) {
        return {
          valid: false,
          mergeErrorPath: [key, ...sharedValue.mergeErrorPath]
        };
      }
      newObj[key] = sharedValue.data;
    }
    return { valid: true, data: newObj };
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) {
      return { valid: false, mergeErrorPath: [] };
    }
    const newArray = [];
    for (let index = 0; index < a.length; index++) {
      const itemA = a[index];
      const itemB = b[index];
      const sharedValue = mergeValues(itemA, itemB);
      if (!sharedValue.valid) {
        return {
          valid: false,
          mergeErrorPath: [index, ...sharedValue.mergeErrorPath]
        };
      }
      newArray.push(sharedValue.data);
    }
    return { valid: true, data: newArray };
  }
  return { valid: false, mergeErrorPath: [] };
}
function handleIntersectionResults(result, left, right) {
  const unrecKeys = /* @__PURE__ */ new Map();
  let unrecIssue;
  const keyIssues = /* @__PURE__ */ new Map();
  const collect = (iss, side) => {
    let keys;
    if (iss.code === "unrecognized_keys" && !iss.path?.length) {
      unrecIssue ?? (unrecIssue = iss);
      keys = iss.keys;
    } else if (iss.code === "invalid_key" && iss.origin === "record" && iss.path?.length === 1) {
      const k = String(iss.path[0]);
      if (!keyIssues.has(k))
        keyIssues.set(k, iss);
      keys = [k];
    } else {
      return false;
    }
    for (const k of keys) {
      if (!unrecKeys.has(k))
        unrecKeys.set(k, {});
      unrecKeys.get(k)[side] = true;
    }
    return true;
  };
  for (const iss of left.issues) {
    if (!collect(iss, "l"))
      result.issues.push(iss);
  }
  for (const iss of right.issues) {
    if (!collect(iss, "r"))
      result.issues.push(iss);
  }
  const bothKeys = [...unrecKeys].filter(([, f]) => f.l && f.r).map(([k]) => k);
  if (bothKeys.length) {
    const aggregated = unrecIssue ? bothKeys.filter((k) => unrecIssue.keys.includes(k)) : [];
    if (aggregated.length)
      result.issues.push({ ...unrecIssue, keys: aggregated });
    for (const k of bothKeys) {
      if (!aggregated.includes(k) && keyIssues.has(k))
        result.issues.push(keyIssues.get(k));
    }
  }
  const merged = mergeValues(left.value, right.value);
  if (!merged.valid) {
    if (aborted(result))
      return result;
    throw new Error(`Unmergable intersection. Error path: ${JSON.stringify(merged.mergeErrorPath)}`);
  }
  result.value = merged.data;
  return result;
}
var $ZodTuple = /* @__PURE__ */ $constructor("$ZodTuple", (inst, def) => {
  $ZodType.init(inst, def);
  const items = def.items;
  const memo2 = globalConfig.memoizer;
  memo2?.attach(inst);
  inst._zod.parse = (payload, ctx) => {
    const input2 = payload.value;
    if (!Array.isArray(input2)) {
      payload.issues.push({
        input: input2,
        inst,
        expected: "tuple",
        code: "invalid_type"
      });
      return payload;
    }
    payload.value = memo2 ? memo2.alloc(inst, payload, [], ctx) : [];
    const proms = [];
    const optinStart = getTupleOptStart(items, "optin");
    const optoutStart = getTupleOptStart(items, "optout");
    if (!def.rest) {
      if (input2.length < optinStart) {
        payload.issues.push({
          code: "too_small",
          minimum: optinStart,
          inclusive: true,
          input: input2,
          inst,
          origin: "array"
        });
        return payload;
      }
      if (input2.length > items.length) {
        payload.issues.push({
          code: "too_big",
          maximum: items.length,
          inclusive: true,
          input: input2,
          inst,
          origin: "array"
        });
      }
    }
    const itemResults = new Array(items.length);
    const abortEarly = def.rest ? ctx?.abortEarly : void 0;
    let itemAborted = false;
    for (let i = 0; i < items.length; i++) {
      const r = items[i]._zod.run({ value: input2[i], issues: [] }, ctx);
      if (r instanceof Promise) {
        proms.push(r.then((rr) => {
          itemResults[i] = rr;
        }));
      } else {
        itemResults[i] = r;
        if (abortEarly && !itemAborted && r.issues.length)
          itemAborted = aborted(r);
      }
    }
    if (def.rest && !itemAborted) {
      let i = items.length - 1;
      const rest = input2.slice(items.length);
      let seen = payload.issues.length;
      for (const el of rest) {
        if (abortEarly && payload.issues.length !== seen) {
          if (aborted(payload, seen))
            break;
          seen = payload.issues.length;
        }
        i++;
        const result = def.rest._zod.run({ value: el, issues: [] }, ctx);
        if (result instanceof Promise) {
          proms.push(result.then((r) => handleTupleResult(r, payload, i)));
        } else {
          handleTupleResult(result, payload, i);
        }
      }
    }
    if (proms.length) {
      return Promise.all(proms).then(() => handleTupleResults(itemResults, payload, items, input2, optoutStart));
    }
    return handleTupleResults(itemResults, payload, items, input2, optoutStart);
  };
});
function getTupleOptStart(items, key) {
  for (let i = items.length - 1; i >= 0; i--) {
    const omittable = key === "optin" ? items[i]._zod.optin !== void 0 : items[i]._zod.optout === "optional";
    if (!omittable)
      return i + 1;
  }
  return 0;
}
function handleTupleResult(result, final, index) {
  if (result.issues.length) {
    final.issues.push(...prefixIssues(index, result.issues));
  }
  final.value[index] = result.value;
}
function handleTupleResults(itemResults, final, items, input2, optoutStart) {
  for (let i = 0; i < items.length; i++) {
    const r = itemResults[i];
    const isPresent = i < input2.length;
    if (!isPresent && i >= optoutStart && items[i]._zod.optin === "optional") {
      final.value.length = i;
      break;
    }
    if (r.issues.length) {
      if (!isPresent && i >= optoutStart) {
        final.value.length = i;
        break;
      }
      final.issues.push(...prefixIssues(i, r.issues));
    }
    final.value[i] = r.value;
  }
  for (let i = final.value.length - 1; i >= input2.length; i--) {
    if (items[i]._zod.optout === "optional" && final.value[i] === void 0) {
      final.value.length = i;
    } else {
      break;
    }
  }
  return final;
}
var $ZodRecord = /* @__PURE__ */ $constructor("$ZodRecord", (inst, def) => {
  $ZodType.init(inst, def);
  const memo2 = globalConfig.memoizer;
  memo2?.attach(inst);
  inst._zod.parse = (payload, ctx) => {
    const input2 = payload.value;
    if (!isPlainObject(input2)) {
      payload.issues.push({
        expected: "record",
        code: "invalid_type",
        input: input2,
        inst
      });
      return payload;
    }
    const proms = [];
    const values = def.keyType._zod.values;
    if (values && !def.partial) {
      payload.value = memo2 ? memo2.alloc(inst, payload, {}, ctx) : {};
      const recordKeys = /* @__PURE__ */ new Set();
      for (const key of values) {
        if (typeof key === "string" || typeof key === "number" || typeof key === "symbol") {
          recordKeys.add(typeof key === "number" ? key.toString() : key);
          if (key === "__proto__")
            continue;
          const keyResult = def.keyType._zod.run({ value: key, issues: [] }, ctx);
          if (keyResult instanceof Promise) {
            throw new Error("Async schemas not supported in object keys currently");
          }
          if (keyResult.issues.length) {
            payload.issues.push({
              code: "invalid_key",
              origin: "record",
              issues: keyResult.issues.map((iss) => finalizeIssue(iss, ctx, config())),
              input: key,
              path: [key],
              inst
            });
            continue;
          }
          const outKey = keyResult.value;
          if (outKey === "__proto__")
            continue;
          const result = def.valueType._zod.run({ value: input2[key], issues: [] }, ctx);
          if (result instanceof Promise) {
            proms.push(result.then((result2) => {
              if (result2.issues.length) {
                payload.issues.push(...prefixIssues(key, result2.issues));
              }
              payload.value[outKey] = result2.value;
            }));
          } else {
            if (result.issues.length) {
              payload.issues.push(...prefixIssues(key, result.issues));
            }
            payload.value[outKey] = result.value;
          }
        }
      }
      let unrecognized;
      for (const key in input2) {
        if (!recordKeys.has(key)) {
          if (def.mode === "loose") {
            if (key === "__proto__")
              continue;
            payload.value[key] = input2[key];
          } else {
            unrecognized = unrecognized ?? [];
            unrecognized.push(key);
          }
        }
      }
      if (unrecognized && unrecognized.length > 0) {
        payload.issues.push({
          code: "unrecognized_keys",
          input: input2,
          inst,
          keys: unrecognized,
          continue: true
        });
      }
    } else {
      payload.value = memo2 ? memo2.alloc(inst, payload, {}, ctx) : {};
      let unrecognized;
      for (const key of Reflect.ownKeys(input2)) {
        if (key === "__proto__")
          continue;
        if (!Object.prototype.propertyIsEnumerable.call(input2, key))
          continue;
        let keyResult = def.keyType._zod.run({ value: key, issues: [] }, ctx);
        if (keyResult instanceof Promise) {
          throw new Error("Async schemas not supported in object keys currently");
        }
        const checkNumericKey = typeof key === "string" && number.test(key) && keyResult.issues.length;
        if (checkNumericKey) {
          const retryResult = def.keyType._zod.run({ value: Number(key), issues: [] }, ctx);
          if (retryResult instanceof Promise) {
            throw new Error("Async schemas not supported in object keys currently");
          }
          if (retryResult.issues.length === 0) {
            keyResult = retryResult;
          }
        }
        if (keyResult.issues.length) {
          if (def.mode === "loose") {
            payload.value[key] = input2[key];
          } else if (values) {
            unrecognized = unrecognized ?? [];
            unrecognized.push(key);
          } else {
            payload.issues.push({
              code: "invalid_key",
              origin: "record",
              issues: keyResult.issues.map((iss) => finalizeIssue(iss, ctx, config())),
              input: key,
              path: [key],
              inst
            });
          }
          continue;
        }
        const outKey = keyResult.value;
        if (outKey === "__proto__")
          continue;
        const result = def.valueType._zod.run({ value: input2[key], issues: [] }, ctx);
        if (result instanceof Promise) {
          proms.push(result.then((result2) => {
            if (result2.issues.length) {
              payload.issues.push(...prefixIssues(key, result2.issues));
            }
            payload.value[outKey] = result2.value;
          }));
        } else {
          if (result.issues.length) {
            payload.issues.push(...prefixIssues(key, result.issues));
          }
          payload.value[outKey] = result.value;
        }
      }
      if (unrecognized && unrecognized.length > 0) {
        payload.issues.push({
          code: "unrecognized_keys",
          input: input2,
          inst,
          keys: unrecognized,
          continue: true
        });
      }
    }
    if (proms.length) {
      return Promise.all(proms).then(() => payload);
    }
    return payload;
  };
});
var $ZodEnum = /* @__PURE__ */ $constructor("$ZodEnum", (inst, def) => {
  $ZodType.init(inst, def);
  const values = getEnumValues(def.entries);
  const valuesSet = new Set(values);
  inst._zod.values = valuesSet;
  defineLazyInternal(inst, "pattern", (zod) => {
    const patternValues = getEnumValues(zod.def.entries).filter((k) => propertyKeyTypes.has(typeof k));
    return new RegExp(patternValues.length ? `^(${patternValues.map((o) => escapeRegex(o.toString())).join("|")})$` : "^[^\\s\\S]$");
  });
  inst._zod.parse = (payload, _ctx) => {
    const input2 = payload.value;
    if (valuesSet.has(input2)) {
      return payload;
    }
    payload.issues.push({
      code: "invalid_value",
      values,
      input: input2,
      inst
    });
    return payload;
  };
});
var $ZodLiteral = /* @__PURE__ */ $constructor("$ZodLiteral", (inst, def) => {
  $ZodType.init(inst, def);
  const values = new Set(def.values);
  inst._zod.values = values;
  defineLazyInternal(inst, "pattern", (zod) => {
    const vals = zod.def.values;
    return new RegExp(vals.length ? `^(${vals.map((o) => typeof o === "string" ? escapeRegex(o) : o ? escapeRegex(o.toString()) : String(o)).join("|")})$` : "^[^\\s\\S]$");
  });
  inst._zod.parse = (payload, _ctx) => {
    const input2 = payload.value;
    if (values.has(input2)) {
      return payload;
    }
    payload.issues.push({
      code: "invalid_value",
      values: def.values,
      input: input2,
      inst
    });
    return payload;
  };
});
var $ZodTransform = /* @__PURE__ */ $constructor("$ZodTransform", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "optional";
  globalConfig.memoizer?.guard(inst);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      throw new $ZodEncodeError(inst.constructor.name);
    }
    const _out = def.transform(payload.value, payload);
    if (ctx.async) {
      const output = _out instanceof Promise ? _out : Promise.resolve(_out);
      return output.then((output2) => {
        payload.value = output2;
        return payload;
      });
    }
    if (_out instanceof Promise) {
      throw new $ZodAsyncError();
    }
    payload.value = _out;
    return payload;
  };
});
function handleOptionalResult(payload, result) {
  payload.value = result.issues.length ? void 0 : result.value;
  return payload;
}
var $ZodOptional = /* @__PURE__ */ $constructor("$ZodOptional", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin === "defaulted" ? "defaulted" : "optional");
  inst._zod.optout = "optional";
  defineLazyInternal(inst, "values", (zod) => {
    const values = zod.def.innerType._zod.values;
    return values ? /* @__PURE__ */ new Set([...values, void 0]) : void 0;
  });
  defineLazyInternal(inst, "pattern", (zod) => {
    const pattern = zod.def.innerType._zod.pattern;
    return pattern ? new RegExp(`^(${cleanRegex(pattern.source)})?$`) : void 0;
  });
  inst._zod.parse = (payload, ctx) => {
    if (payload.value === void 0) {
      if (def.innerType._zod.optin !== "defaulted")
        return payload;
      const result = def.innerType._zod.run({ value: payload.value, issues: [] }, ctx);
      if (result instanceof Promise)
        return result.then((result2) => handleOptionalResult(payload, result2));
      return handleOptionalResult(payload, result);
    }
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodExactOptional = /* @__PURE__ */ $constructor("$ZodExactOptional", (inst, def) => {
  $ZodOptional.init(inst, def);
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  defineLazyInternal(inst, "pattern", (zod) => zod.def.innerType._zod.pattern);
  inst._zod.parse = (payload, ctx) => {
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodNullable = /* @__PURE__ */ $constructor("$ZodNullable", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin);
  defineLazyInternal(inst, "optout", (zod) => zod.def.innerType._zod.optout);
  defineLazyInternal(inst, "pattern", (zod) => {
    const pattern = zod.def.innerType._zod.pattern;
    return pattern ? new RegExp(`^(${cleanRegex(pattern.source)}|null)$`) : void 0;
  });
  defineLazyInternal(inst, "values", (zod) => {
    return zod.def.innerType._zod.values ? /* @__PURE__ */ new Set([...zod.def.innerType._zod.values, null]) : void 0;
  });
  inst._zod.parse = (payload, ctx) => {
    if (payload.value === null)
      return payload;
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodDefault = /* @__PURE__ */ $constructor("$ZodDefault", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "defaulted";
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    if (payload.value === void 0) {
      payload.value = def.defaultValue;
      return payload;
    }
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then((result2) => handleDefaultResult(result2, def));
    }
    return handleDefaultResult(result, def);
  };
});
function handleDefaultResult(payload, def) {
  if (payload.value === void 0) {
    payload.value = def.defaultValue;
  }
  return payload;
}
var $ZodPrefault = /* @__PURE__ */ $constructor("$ZodPrefault", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "defaulted";
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    if (payload.value === void 0) {
      payload.value = def.defaultValue;
    }
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodNonOptional = /* @__PURE__ */ $constructor("$ZodNonOptional", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "values", (zod) => {
    const v = zod.def.innerType._zod.values;
    return v ? new Set([...v].filter((x) => x !== void 0)) : void 0;
  });
  inst._zod.parse = (payload, ctx) => {
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then((result2) => handleNonOptionalResult(result2, inst));
    }
    return handleNonOptionalResult(result, inst);
  };
});
function handleNonOptionalResult(payload, inst) {
  if (!payload.issues.length && payload.value === void 0) {
    payload.issues.push({
      code: "invalid_type",
      expected: "nonoptional",
      input: payload.value,
      inst
    });
  }
  return payload;
}
function handleCatchResult(payload, result, def, ctx) {
  if (!result.issues.length) {
    payload.value = result.value;
    if (result.memo)
      payload.memo = true;
    return payload;
  }
  payload.value = def.catchValue({
    ...result,
    value: payload.value,
    error: {
      issues: result.issues.map((iss) => finalizeIssue(iss, ctx, config()))
    },
    input: payload.value
  });
  return payload;
}
var $ZodCatch = /* @__PURE__ */ $constructor("$ZodCatch", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin === "defaulted" ? "defaulted" : "optional");
  defineLazyInternal(inst, "optout", (zod) => zod.def.innerType._zod.optout);
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    const result = def.innerType._zod.run({ value: payload.value, issues: [] }, ctx);
    if (result instanceof Promise) {
      return result.then((result2) => handleCatchResult(payload, result2, def, ctx));
    }
    return handleCatchResult(payload, result, def, ctx);
  };
});
var $ZodPipe = /* @__PURE__ */ $constructor("$ZodPipe", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "values", (zod) => zod.def.in._zod.values);
  defineLazyInternal(inst, "optin", (zod) => zod.def.in._zod.optin);
  defineLazyInternal(inst, "optout", (zod) => zod.def.out._zod.optout);
  defineLazyInternal(inst, "propValues", (zod) => zod.def.in._zod.propValues);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      const right = def.out._zod.run(payload, ctx);
      if (right instanceof Promise) {
        return right.then((right2) => handlePipeResult(right2, def.in, ctx));
      }
      return handlePipeResult(right, def.in, ctx);
    }
    const left = def.in._zod.run(payload, ctx);
    if (left instanceof Promise) {
      return left.then((left2) => handlePipeResult(left2, def.out, ctx));
    }
    return handlePipeResult(left, def.out, ctx);
  };
});
function handlePipeResult(left, next, ctx) {
  if (left.issues.some((iss) => iss.code !== "unrecognized_keys")) {
    left.aborted = true;
    return left;
  }
  return next._zod.run({ value: left.value, issues: left.issues }, ctx);
}
var $ZodReadonly = /* @__PURE__ */ $constructor("$ZodReadonly", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "propValues", (zod) => zod.def.innerType._zod.propValues);
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  defineLazyInternal(inst, "optin", (zod) => zod.def.innerType?._zod?.optin);
  defineLazyInternal(inst, "optout", (zod) => zod.def.innerType?._zod?.optout);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then(handleReadonlyResult);
    }
    return handleReadonlyResult(result);
  };
});
function handleReadonlyResult(payload) {
  if (!payload.memo)
    payload.value = Object.freeze(payload.value);
  return payload;
}
var $ZodCustom = /* @__PURE__ */ $constructor("$ZodCustom", (inst, def) => {
  $ZodCheck.init(inst, def);
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, _) => {
    return payload;
  };
  inst._zod.check = (payload) => {
    const input2 = payload.value;
    const r = def.fn(input2);
    if (r instanceof Promise) {
      return r.then((r2) => handleRefineResult(r2, payload, input2, inst));
    }
    handleRefineResult(r, payload, input2, inst);
    return;
  };
});
function handleRefineResult(result, payload, input2, inst) {
  if (!result) {
    const _iss = {
      code: "custom",
      input: input2,
      inst,
      // incorporates params.error into issue reporting
      path: [...inst._zod.def.path ?? []],
      // incorporates params.error into issue reporting
      continue: !inst._zod.def.abort
      // params: inst._zod.def.params,
    };
    if (inst._zod.def.params)
      _iss.params = inst._zod.def.params;
    payload.issues.push(issue(_iss));
  }
}

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/memoizer.js
var $ZodCyclicError = class extends Error {
  constructor() {
    super(`Cannot parse a reference cycle that closes through a transform`);
    this.name = "ZodCyclicError";
  }
};
var STATE = "~memo";
var NO_ISSUES = [];
function isRef(value) {
  return value !== null && typeof value === "object";
}
function cloneIssues(issues) {
  return issues.map((iss) => iss.path ? { ...iss, path: iss.path.slice() } : { ...iss });
}
var recursive = /* @__PURE__ */ new WeakMap();
var NONE = 0;
var ASSUMED = 1;
var PROVEN = 2;
function isRecursive(inst, stack, resolve) {
  const cached2 = recursive.get(inst);
  if (cached2 !== void 0)
    return cached2 ? PROVEN : NONE;
  if (stack.has(inst))
    return PROVEN;
  stack.add(inst);
  let result = NONE;
  const check = (child) => {
    if (result !== PROVEN && child?._zod) {
      const answer = isRecursive(child, stack, resolve);
      if (answer > result)
        result = answer;
    }
  };
  const shape = (sh, spread) => {
    let answer = NONE;
    for (const key of Reflect.ownKeys(sh)) {
      const desc = Object.getOwnPropertyDescriptor(sh, key);
      if (spread && !desc.enumerable)
        continue;
      const child = desc.get ? ASSUMED : desc.value?._zod ? isRecursive(desc.value, stack, resolve) : NONE;
      if (child > answer)
        answer = child;
    }
    return answer;
  };
  const merge2 = (answer) => {
    if (answer > result)
      result = answer;
  };
  const def = inst._zod.def;
  const kind = def.type;
  switch (kind) {
    case "object": {
      const raw = rawShape(def);
      merge2(raw ? shape(raw, true) : ASSUMED);
      check(def.catchall);
      break;
    }
    case "array":
      check(def.element);
      break;
    case "tuple":
      for (const el of def.items)
        check(el);
      check(def.rest);
      break;
    case "record":
    case "map":
      check(def.keyType);
      check(def.valueType);
      break;
    case "set":
      check(def.valueType);
      break;
    case "union":
      for (const el of def.options)
        check(el);
      break;
    case "intersection":
      check(def.left);
      check(def.right);
      break;
    case "optional":
    case "nullable":
    case "default":
    case "prefault":
    case "catch":
    case "readonly":
    case "nonoptional":
    case "promise":
    case "success":
      check(def.innerType);
      break;
    case "pipe":
      check(def.in);
      check(def.out);
      break;
    case "function":
      check(def.input);
      check(def.output);
      break;
    // `$ZodLazy` caches its inner on the def, so a resolved edge is followed exactly
    case "lazy": {
      const inner = def._cachedInner ?? (resolve ? inst._zod.innerType : void 0);
      merge2(inner ? isRecursive(inner, stack, false) : ASSUMED);
      break;
    }
    // a leaf by choice: `parts` are regex fragments, not data positions
    case "template_literal":
    // leaves
    case "string":
    case "number":
    case "int":
    case "boolean":
    case "bigint":
    case "symbol":
    case "undefined":
    case "null":
    case "void":
    case "never":
    case "any":
    case "unknown":
    case "date":
    case "nan":
    case "enum":
    case "literal":
    case "file":
    case "transform":
    case "custom":
      break;
    default: {
      kind;
      for (const key in def) {
        const desc = Object.getOwnPropertyDescriptor(def, key);
        if (!desc || desc.get)
          continue;
        const value = desc.value;
        if (!value || typeof value !== "object")
          continue;
        if (value._zod)
          check(value);
        else if (Array.isArray(value))
          for (const el of value)
            check(el);
      }
    }
  }
  stack.delete(inst);
  return settle(inst, result);
}
function settle(inst, answer) {
  if (answer !== ASSUMED)
    recursive.set(inst, answer === PROVEN);
  return answer;
}
function bucketFor(state, inst) {
  let bucket = state.buckets.get(inst);
  if (!bucket) {
    bucket = /* @__PURE__ */ new WeakMap();
    state.buckets.set(inst, bucket);
  }
  return bucket;
}
var handoff;
var open = [];
var memo = {
  alloc(_inst, payload, empty) {
    const bucket = handoff;
    if (!bucket)
      return empty;
    handoff = void 0;
    const entry = { value: empty, issues: null };
    bucket.set(payload.value, entry);
    open.push(entry);
    return empty;
  },
  guard(inst) {
    var _a3;
    (_a3 = inst._zod).deferred ?? (_a3.deferred = []);
    inst._zod.deferred.push(() => {
      const base = inst._zod.parse;
      const wrapped = (payload, ctx) => {
        if (ctx.direction !== "backward" && isBackEdge(ctx, payload.value))
          throw new $ZodCyclicError();
        return base(payload, ctx);
      };
      inst._zod.parse = wrapped;
      if (inst._zod.run === base)
        inst._zod.run = wrapped;
    });
  },
  attach(inst) {
    var _a3;
    let isRecursiveInst;
    let rechecked = false;
    let lastCtx;
    let lastBucket;
    (_a3 = inst._zod).deferred ?? (_a3.deferred = []);
    inst._zod.deferred.push(() => {
      const base = inst._zod.parse;
      const wrapped = (payload, ctx) => {
        if (isRecursiveInst === void 0) {
          const walked = isRecursive(inst, /* @__PURE__ */ new Set(), false);
          if (walked === NONE) {
            inst._zod.parse = base;
            if (inst._zod.run === wrapped)
              inst._zod.run = base;
            return base(payload, ctx);
          }
          if (walked === PROVEN || rechecked)
            isRecursiveInst = true;
          else
            rechecked = true;
        }
        const input2 = payload.value;
        if (!isRef(input2))
          return base(payload, ctx);
        let state = ctx[STATE];
        if (!state) {
          state = { buckets: /* @__PURE__ */ new WeakMap(), backEdges: void 0 };
          ctx[STATE] = state;
        }
        let bucket;
        if (lastCtx === ctx) {
          bucket = lastBucket;
        } else {
          bucket = bucketFor(state, inst);
          lastCtx = ctx;
          lastBucket = bucket;
        }
        const hit = bucket.get(input2);
        if (hit) {
          payload.value = hit.value;
          if (hit.issues) {
            if (hit.issues.length)
              payload.issues.push(...cloneIssues(hit.issues));
          } else {
            payload.memo = true;
            state.backEdges ?? (state.backEdges = /* @__PURE__ */ new WeakSet());
            state.backEdges.add(hit.value);
          }
          return payload;
        }
        handoff = bucket;
        const depth = open.length;
        const result = base(payload, ctx);
        handoff = void 0;
        const entry = open.length > depth ? open.pop() : void 0;
        if (result instanceof Promise) {
          return result.then((r) => {
            if (entry)
              entry.issues = r.issues.length ? cloneIssues(r.issues) : NO_ISSUES;
            return r;
          });
        }
        if (entry)
          entry.issues = result.issues.length ? cloneIssues(result.issues) : NO_ISSUES;
        return result;
      };
      inst._zod.parse = wrapped;
      if (inst._zod.run === base)
        inst._zod.run = wrapped;
    });
  }
};
function memoizer() {
  return memo;
}
function isBackEdge(ctx, value) {
  const backEdges = ctx[STATE]?.backEdges;
  return backEdges !== void 0 && isRef(value) && backEdges.has(value);
}

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/locales/en.js
var error = () => {
  const Sizable = {
    string: { unit: "characters", verb: "to have" },
    file: { unit: "bytes", verb: "to have" },
    array: { unit: "items", verb: "to have" },
    set: { unit: "items", verb: "to have" },
    map: { unit: "entries", verb: "to have" }
  };
  function getSizing(origin) {
    return Sizable[origin] ?? null;
  }
  const FormatDictionary = {
    regex: "input",
    email: "email address",
    url: "URL",
    emoji: "emoji",
    uuid: "UUID",
    uuidv4: "UUIDv4",
    uuidv6: "UUIDv6",
    nanoid: "nanoid",
    guid: "GUID",
    cuid: "cuid",
    cuid2: "cuid2",
    ulid: "ULID",
    xid: "XID",
    ksuid: "KSUID",
    datetime: "ISO datetime",
    date: "ISO date",
    time: "ISO time",
    duration: "ISO duration",
    ipv4: "IPv4 address",
    ipv6: "IPv6 address",
    mac: "MAC address",
    cidrv4: "IPv4 range",
    cidrv6: "IPv6 range",
    base64: "base64-encoded string",
    base64url: "base64url-encoded string",
    json_string: "JSON string",
    e164: "E.164 number",
    currency_code: "currency code",
    credit_card: "credit card number",
    iban: "IBAN",
    jwt: "JWT",
    template_literal: "input"
  };
  const TypeDictionary = {
    // Compatibility: "nan" -> "NaN" for display
    nan: "NaN"
    // All other type names omitted - they fall back to raw values via ?? operator
  };
  function getTypeName(type, input2) {
    if (type === "number" && typeof input2 === "number" && !Number.isFinite(input2)) {
      return String(input2);
    }
    return TypeDictionary[type] ?? type;
  }
  return (issue2) => {
    switch (issue2.code) {
      case "invalid_type": {
        const expected = getTypeName(issue2.expected);
        const receivedType = parsedType(issue2.input);
        const received = getTypeName(receivedType, issue2.input);
        return `Invalid input: expected ${expected}, received ${received}`;
      }
      case "invalid_value":
        if (issue2.values.length === 1)
          return `Invalid input: expected ${stringifyPrimitive(issue2.values[0])}`;
        return `Invalid option: expected one of ${joinValues(issue2.values, "|")}`;
      case "too_big": {
        const adj = issue2.exact ? "exactly " : issue2.inclusive ? "<=" : "<";
        const sizing = getSizing(issue2.origin);
        if (sizing)
          return `Too big: expected ${issue2.origin ?? "value"} to have ${adj}${issue2.maximum.toString()} ${sizing.unit ?? "elements"}`;
        return `Too big: expected ${issue2.origin ?? "value"} to be ${adj}${issue2.maximum.toString()}`;
      }
      case "too_small": {
        const adj = issue2.exact ? "exactly " : issue2.inclusive ? ">=" : ">";
        const sizing = getSizing(issue2.origin);
        if (sizing) {
          return `Too small: expected ${issue2.origin} to have ${adj}${issue2.minimum.toString()} ${sizing.unit}`;
        }
        return `Too small: expected ${issue2.origin} to be ${adj}${issue2.minimum.toString()}`;
      }
      case "invalid_format": {
        const _issue = issue2;
        if (_issue.format === "starts_with") {
          return `Invalid string: must start with "${_issue.prefix}"`;
        }
        if (_issue.format === "ends_with")
          return `Invalid string: must end with "${_issue.suffix}"`;
        if (_issue.format === "includes")
          return `Invalid string: must include "${_issue.includes}"`;
        if (_issue.format === "regex")
          return `Invalid string: must match pattern ${_issue.pattern}`;
        return `Invalid ${FormatDictionary[_issue.format] ?? issue2.format}`;
      }
      case "not_multiple_of":
        return `Invalid number: must be a multiple of ${issue2.divisor}`;
      case "unrecognized_keys":
        return `Unrecognized key${issue2.keys.length > 1 ? "s" : ""}: ${joinValues(issue2.keys, ", ")}`;
      case "invalid_key":
        return `Invalid key in ${issue2.origin}`;
      case "invalid_union":
        if (issue2.options && Array.isArray(issue2.options) && issue2.options.length > 0) {
          const opts = issue2.options.map((o) => `'${o}'`).join(" | ");
          return `Invalid discriminator value. Expected ${opts}`;
        }
        if (issue2.inclusive === false) {
          return "Invalid input: more than one option matched";
        }
        return "Invalid input";
      case "invalid_element":
        return `Invalid value in ${issue2.origin}`;
      default:
        return `Invalid input`;
    }
  };
};
function en_default() {
  return {
    localeError: error()
  };
}

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/registries.js
var _a2;
var $ZodRegistry = class {
  constructor() {
    this._map = /* @__PURE__ */ new WeakMap();
    this._idmap = /* @__PURE__ */ new Map();
  }
  add(schema, ..._meta) {
    const meta2 = _meta[0];
    this._map.set(schema, meta2);
    if (meta2 && typeof meta2 === "object" && "id" in meta2) {
      this._idmap.set(meta2.id, schema);
    }
    return this;
  }
  clear() {
    this._map = /* @__PURE__ */ new WeakMap();
    this._idmap = /* @__PURE__ */ new Map();
    return this;
  }
  remove(schema) {
    const meta2 = this._map.get(schema);
    if (meta2 && typeof meta2 === "object" && "id" in meta2) {
      this._idmap.delete(meta2.id);
    }
    this._map.delete(schema);
    return this;
  }
  get(schema) {
    const p = schema._zod.parent;
    if (p) {
      const pm = { ...this.get(p) ?? {} };
      delete pm.id;
      const f = { ...pm, ...this._map.get(schema) };
      return Object.keys(f).length ? f : void 0;
    }
    return this._map.get(schema);
  }
  has(schema) {
    return this._map.has(schema);
  }
};
function registry() {
  return new $ZodRegistry();
}
(_a2 = globalThis).__zod_globalRegistry ?? (_a2.__zod_globalRegistry = registry());
var globalRegistry = globalThis.__zod_globalRegistry;

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/api.js
function snapshotChecks(def) {
  if (def.checks)
    def.checks = [...def.checks];
  return def;
}
// @__NO_SIDE_EFFECTS__
function _string(Class2, params) {
  return new Class2(snapshotChecks({ type: "string", ...normalizeParams(params) }));
}
// @__NO_SIDE_EFFECTS__
function _email(Class2, params) {
  return new Class2({
    type: "string",
    format: "email",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _guid(Class2, params) {
  return new Class2({
    type: "string",
    format: "guid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _uuid(Class2, params) {
  return new Class2({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _uuidv4(Class2, params) {
  return new Class2({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    version: "v4",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _uuidv6(Class2, params) {
  return new Class2({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    version: "v6",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _uuidv7(Class2, params) {
  return new Class2({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    version: "v7",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _url(Class2, params) {
  return new Class2({
    type: "string",
    format: "url",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _emoji2(Class2, params) {
  return new Class2({
    type: "string",
    format: "emoji",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _nanoid(Class2, params) {
  return new Class2({
    type: "string",
    format: "nanoid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _cuid(Class2, params) {
  return new Class2({
    type: "string",
    format: "cuid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _cuid2(Class2, params) {
  return new Class2({
    type: "string",
    format: "cuid2",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _ulid(Class2, params) {
  return new Class2({
    type: "string",
    format: "ulid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _xid(Class2, params) {
  return new Class2({
    type: "string",
    format: "xid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _ksuid(Class2, params) {
  return new Class2({
    type: "string",
    format: "ksuid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _ipv4(Class2, params) {
  return new Class2({
    type: "string",
    format: "ipv4",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _ipv6(Class2, params) {
  return new Class2({
    type: "string",
    format: "ipv6",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _cidrv4(Class2, params) {
  return new Class2({
    type: "string",
    format: "cidrv4",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _cidrv6(Class2, params) {
  return new Class2({
    type: "string",
    format: "cidrv6",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _base64(Class2, params) {
  return new Class2({
    type: "string",
    format: "base64",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _base64url(Class2, params) {
  return new Class2({
    type: "string",
    format: "base64url",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _e164(Class2, params) {
  return new Class2({
    type: "string",
    format: "e164",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _jwt(Class2, params) {
  return new Class2({
    type: "string",
    format: "jwt",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _isoDateTime(Class2, params) {
  return new Class2({
    type: "string",
    format: "datetime",
    check: "string_format",
    offset: false,
    local: false,
    precision: null,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _isoDate(Class2, params) {
  return new Class2({
    type: "string",
    format: "date",
    check: "string_format",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _isoTime(Class2, params) {
  return new Class2({
    type: "string",
    format: "time",
    check: "string_format",
    precision: null,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _isoDuration(Class2, params) {
  return new Class2({
    type: "string",
    format: "duration",
    check: "string_format",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _number(Class2, params) {
  return new Class2(snapshotChecks({ type: "number", checks: [], ...normalizeParams(params) }));
}
// @__NO_SIDE_EFFECTS__
function _int(Class2, params) {
  return new Class2({
    type: "number",
    check: "number_format",
    abort: false,
    format: "safeint",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _boolean(Class2, params) {
  return new Class2({
    type: "boolean",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _null2(Class2, params) {
  return new Class2({
    type: "null",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _unknown(Class2) {
  return new Class2({
    type: "unknown"
  });
}
// @__NO_SIDE_EFFECTS__
function _never(Class2, params) {
  return new Class2({
    type: "never",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _lt(value, params) {
  return new $ZodCheckLessThan({
    check: "less_than",
    ...normalizeParams(params),
    value,
    inclusive: false
  });
}
// @__NO_SIDE_EFFECTS__
function _lte(value, params) {
  return new $ZodCheckLessThan({
    check: "less_than",
    ...normalizeParams(params),
    value,
    inclusive: true
  });
}
// @__NO_SIDE_EFFECTS__
function _gt(value, params) {
  return new $ZodCheckGreaterThan({
    check: "greater_than",
    ...normalizeParams(params),
    value,
    inclusive: false
  });
}
// @__NO_SIDE_EFFECTS__
function _gte(value, params) {
  return new $ZodCheckGreaterThan({
    check: "greater_than",
    ...normalizeParams(params),
    value,
    inclusive: true
  });
}
// @__NO_SIDE_EFFECTS__
function _multipleOf(value, params) {
  return new $ZodCheckMultipleOf({
    check: "multiple_of",
    ...normalizeParams(params),
    value
  });
}
// @__NO_SIDE_EFFECTS__
function _maxLength(maximum, params) {
  const ch = new $ZodCheckMaxLength({
    check: "max_length",
    ...normalizeParams(params),
    maximum
  });
  return ch;
}
// @__NO_SIDE_EFFECTS__
function _minLength(minimum, params) {
  return new $ZodCheckMinLength({
    check: "min_length",
    ...normalizeParams(params),
    minimum
  });
}
// @__NO_SIDE_EFFECTS__
function _length(length, params) {
  return new $ZodCheckLengthEquals({
    check: "length_equals",
    ...normalizeParams(params),
    length
  });
}
// @__NO_SIDE_EFFECTS__
function _regex(pattern, params) {
  return new $ZodCheckRegex({
    check: "string_format",
    format: "regex",
    ...normalizeParams(params),
    pattern
  });
}
// @__NO_SIDE_EFFECTS__
function _lowercase(params) {
  return new $ZodCheckLowerCase({
    check: "string_format",
    format: "lowercase",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _uppercase(params) {
  return new $ZodCheckUpperCase({
    check: "string_format",
    format: "uppercase",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _includes(includes, params) {
  return new $ZodCheckIncludes({
    check: "string_format",
    format: "includes",
    ...normalizeParams(params),
    includes
  });
}
// @__NO_SIDE_EFFECTS__
function _startsWith(prefix, params) {
  return new $ZodCheckStartsWith({
    check: "string_format",
    format: "starts_with",
    ...normalizeParams(params),
    prefix
  });
}
// @__NO_SIDE_EFFECTS__
function _endsWith(suffix, params) {
  return new $ZodCheckEndsWith({
    check: "string_format",
    format: "ends_with",
    ...normalizeParams(params),
    suffix
  });
}
// @__NO_SIDE_EFFECTS__
function _overwrite(tx) {
  return new $ZodCheckOverwrite({
    check: "overwrite",
    tx
  });
}
// @__NO_SIDE_EFFECTS__
function _normalize(form) {
  return /* @__PURE__ */ _overwrite((input2) => input2.normalize(form));
}
// @__NO_SIDE_EFFECTS__
function _trim() {
  return /* @__PURE__ */ _overwrite((input2) => input2.trim());
}
// @__NO_SIDE_EFFECTS__
function _toLowerCase() {
  return /* @__PURE__ */ _overwrite((input2) => input2.toLowerCase());
}
// @__NO_SIDE_EFFECTS__
function _toUpperCase() {
  return /* @__PURE__ */ _overwrite((input2) => input2.toUpperCase());
}
// @__NO_SIDE_EFFECTS__
function _slugify() {
  return /* @__PURE__ */ _overwrite((input2) => slugify(input2));
}
// @__NO_SIDE_EFFECTS__
function _array(Class2, element, params) {
  return new Class2({
    type: "array",
    element,
    // get element() {
    //   return element;
    // },
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _custom(Class2, fn, _params) {
  const norm = normalizeParams(_params);
  norm.abort ?? (norm.abort = true);
  const schema = new Class2({
    type: "custom",
    check: "custom",
    fn,
    ...norm
  });
  return schema;
}
// @__NO_SIDE_EFFECTS__
function _refine(Class2, fn, _params) {
  const schema = new Class2({
    type: "custom",
    check: "custom",
    fn,
    ...normalizeParams(_params)
  });
  return schema;
}
// @__NO_SIDE_EFFECTS__
function _superRefine(fn, params) {
  const ch = /* @__PURE__ */ _check((payload) => {
    payload.addIssue = (issue2) => {
      if (typeof issue2 === "string") {
        payload.issues.push(issue(issue2, payload.value, ch._zod.def));
      } else {
        const _issue = issue2;
        if (_issue.fatal)
          _issue.continue = false;
        _issue.code ?? (_issue.code = "custom");
        if (!("input" in _issue))
          _issue.input = payload.value;
        _issue.inst ?? (_issue.inst = ch);
        _issue.continue ?? (_issue.continue = !ch._zod.def.abort);
        payload.issues.push(issue(_issue));
      }
    };
    return fn(payload.value, payload);
  }, params);
  return ch;
}
// @__NO_SIDE_EFFECTS__
function _check(fn, params) {
  const ch = new $ZodCheck({
    check: "custom",
    ...normalizeParams(params)
  });
  ch._zod.check = fn;
  return ch;
}

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/to-json-schema.js
function assignProps(target, ...sources) {
  for (const source of sources) {
    for (const key of Reflect.ownKeys(source)) {
      if (Object.prototype.propertyIsEnumerable.call(source, key)) {
        assignProp(target, key, source[key]);
      }
    }
  }
  return target;
}
function initializeContext(params) {
  let target = params?.target ?? "draft-2020-12";
  if (target === "draft-4")
    target = "draft-04";
  if (target === "draft-7")
    target = "draft-07";
  return {
    processors: params.processors ?? {},
    metadataRegistry: params?.metadata ?? globalRegistry,
    target,
    unrepresentable: params?.unrepresentable ?? "throw",
    override: params?.override ?? (() => {
    }),
    io: params?.io ?? "output",
    counter: 0,
    seen: /* @__PURE__ */ new Map(),
    sharedDefsExtractedFor: void 0,
    sharedEmitDoneFor: void 0,
    cycles: params?.cycles ?? "ref",
    reused: params?.reused ?? "inline",
    intersections: [],
    deferred: [],
    external: params?.external ?? void 0
  };
}
function handleUnrepresentable(schema, ctx, json, params, message) {
  const result = typeof ctx.unrepresentable === "function" ? ctx.unrepresentable({ zodSchema: schema, path: params.path, message }) : ctx.unrepresentable;
  if (result === "any")
    return false;
  if (result === void 0 || result === "throw")
    throw new Error(message);
  Object.assign(json, result);
  return true;
}
function processSchema(schema, ctx, _params = { path: [], schemaPath: [] }) {
  var _a3;
  const def = schema._zod.def;
  const seen = ctx.seen.get(schema);
  if (seen) {
    seen.count++;
    const isCycle = _params.schemaPath.includes(schema);
    if (isCycle) {
      seen.cycle = _params.path;
    }
    return seen.schema;
  }
  const result = { schema: {}, count: 1, cycle: void 0, path: _params.path };
  ctx.seen.set(schema, result);
  ctx.sharedDefsExtractedFor = void 0;
  ctx.sharedEmitDoneFor = void 0;
  const overrideSchema = schema._zod.toJSONSchema?.();
  if (overrideSchema) {
    result.schema = overrideSchema;
  } else {
    const params = {
      ..._params,
      schemaPath: [..._params.schemaPath, schema],
      path: _params.path
    };
    if (schema._zod.processJSONSchema) {
      schema._zod.processJSONSchema(ctx, result.schema, params);
    } else {
      const _json = result.schema;
      const processor = ctx.processors[def.type];
      if (!processor) {
        throw new Error(`[toJSONSchema]: Non-representable type encountered: ${def.type}`);
      }
      processor(schema, ctx, _json, params);
    }
    const parent = schema._zod.parent;
    if (parent) {
      if (!result.ref)
        result.ref = parent;
      processSchema(parent, ctx, params);
      ctx.seen.get(parent).isParent = true;
    }
  }
  const meta2 = ctx.metadataRegistry.get(schema);
  if (meta2)
    assignProps(result.schema, meta2);
  if (ctx.io === "input" && isTransforming(schema)) {
    delete result.schema.examples;
    delete result.schema.default;
  }
  if (ctx.io === "input" && "_prefault" in result.schema)
    (_a3 = result.schema).default ?? (_a3.default = result.schema._prefault);
  delete result.schema._prefault;
  const _result = ctx.seen.get(schema);
  return _result.schema;
}
function encodeJSONPointerSegment(segment) {
  return segment.replace(/~/g, "~0").replace(/\//g, "~1");
}
function extractDefs(ctx, schema) {
  const root = ctx.seen.get(schema);
  if (!root)
    throw new Error("Unprocessed schema. This is a bug in Zod.");
  if (ctx.external && ctx.sharedDefsExtractedFor === ctx.external)
    return;
  const idToSchema = /* @__PURE__ */ new Map();
  for (const entry of ctx.seen.entries()) {
    const id = ctx.metadataRegistry.get(entry[0])?.id;
    if (id) {
      const existing = idToSchema.get(id);
      if (existing && existing !== entry[0]) {
        throw new Error(`Duplicate schema id "${id}" detected during JSON Schema conversion. Two different schemas cannot share the same id when converted together.`);
      }
      idToSchema.set(id, entry[0]);
    }
  }
  const makeURI = (entry) => {
    const defsSegment = ctx.target === "draft-2020-12" ? "$defs" : "definitions";
    if (ctx.external) {
      const externalId = ctx.external.registry.get(entry[0])?.id;
      const uriGenerator = ctx.external.uri ?? ((id2) => id2);
      if (externalId) {
        return { ref: uriGenerator(externalId) };
      }
      const id = entry[1].defId ?? entry[1].schema.id ?? `schema${ctx.counter++}`;
      entry[1].defId = id;
      return { defId: id, ref: `${uriGenerator("__shared")}#/${defsSegment}/${encodeJSONPointerSegment(id)}` };
    }
    const uriPrefix = `#`;
    const defUriPrefix = `${uriPrefix}/${defsSegment}/`;
    if (entry[1] === root && !entry[1].schema.id) {
      return { ref: uriPrefix };
    }
    const defId = entry[1].schema.id ?? `__schema${ctx.counter++}`;
    return { defId, ref: defUriPrefix + encodeJSONPointerSegment(defId) };
  };
  const extractToDef = (entry) => {
    if (entry[1].schema.$ref) {
      return;
    }
    const seen = entry[1];
    const { ref, defId } = makeURI(entry);
    seen.def = { ...seen.schema };
    if (defId)
      seen.defId = defId;
    const schema2 = seen.schema;
    for (const key in schema2) {
      delete schema2[key];
    }
    schema2.$ref = ref;
  };
  if (ctx.cycles === "throw") {
    for (const entry of ctx.seen.entries()) {
      const seen = entry[1];
      if (seen.cycle) {
        throw new Error(`Cycle detected: #/${seen.cycle?.join("/")}/<root>

Set the \`cycles\` parameter to \`"ref"\` to resolve cyclical schemas with defs.`);
      }
    }
  }
  for (const entry of ctx.seen.entries()) {
    const seen = entry[1];
    if (schema === entry[0]) {
      extractToDef(entry);
      continue;
    }
    if (ctx.external) {
      const ext = ctx.external.registry.get(entry[0])?.id;
      if (schema !== entry[0] && ext) {
        extractToDef(entry);
        continue;
      }
    }
    const id = ctx.metadataRegistry.get(entry[0])?.id;
    if (id) {
      extractToDef(entry);
      continue;
    }
    if (seen.cycle) {
      extractToDef(entry);
      continue;
    }
    if (seen.count > 1) {
      if (ctx.reused === "ref") {
        extractToDef(entry);
      }
    }
  }
  if (ctx.external)
    ctx.sharedDefsExtractedFor = ctx.external;
}
function compactTypeUnion(schema) {
  const options = schema.anyOf;
  if (!Array.isArray(options) || options.length === 0 || schema.type !== void 0)
    return;
  const types = [];
  for (const option of options) {
    if (!option || typeof option !== "object")
      return;
    compactTypeUnion(option);
    const keys = Object.keys(option);
    if (keys.length !== 1 || keys[0] !== "type")
      return;
    const type = option.type;
    for (const member of Array.isArray(type) ? type : [type]) {
      if (typeof member !== "string")
        return;
      if (!types.includes(member))
        types.push(member);
    }
  }
  delete schema.anyOf;
  schema.type = types.length === 1 ? types[0] : types;
}
var FOLDABLE_KEYS = /* @__PURE__ */ new Set(["type", "properties", "required", "additionalProperties"]);
var UNION_KEYS = ["oneOf", "anyOf"];
function undeclaredConstraint(member) {
  const extra = member.additionalProperties;
  if (extra === void 0 || extra === false || typeof extra !== "object" || extra === null)
    return null;
  return Object.keys(extra).length ? extra : null;
}
function foldObjects(members2) {
  const objects = [];
  for (const member of members2) {
    if (typeof member !== "object" || member.type !== "object")
      return null;
    for (const key in member) {
      if (!FOLDABLE_KEYS.has(key))
        return null;
    }
    objects.push(member);
  }
  const properties = {};
  const required2 = /* @__PURE__ */ new Set();
  for (const object2 of objects) {
    for (const key in object2.properties) {
      if (Object.prototype.hasOwnProperty.call(properties, key))
        continue;
      const parts = [];
      for (const other of objects) {
        const part = other.properties?.[key] ?? undeclaredConstraint(other);
        if (part === null || part === void 0)
          continue;
        if (!parts.some((seen) => JSON.stringify(seen) === JSON.stringify(part)))
          parts.push(part);
      }
      const merged = parts.length === 1 ? parts[0] : foldObjects(parts) ?? { allOf: parts };
      assignProp(properties, key, merged);
    }
    for (const key of object2.required ?? [])
      required2.add(key);
  }
  const folded = { type: "object", properties };
  if (required2.size)
    folded.required = [...required2];
  if (objects.every((object2) => object2.additionalProperties === false)) {
    folded.additionalProperties = false;
  } else {
    const constraints = [];
    for (const object2 of objects) {
      const constraint = undeclaredConstraint(object2);
      if (constraint && !constraints.some((seen) => JSON.stringify(seen) === JSON.stringify(constraint)))
        constraints.push(constraint);
    }
    if (constraints.length === 1)
      folded.additionalProperties = constraints[0];
    else if (constraints.length > 1)
      folded.additionalProperties = { allOf: constraints };
  }
  return folded;
}
function foldIntersection(json) {
  const allOf = json.allOf;
  if (!Array.isArray(allOf) || allOf.length < 2)
    return;
  for (const key of FOLDABLE_KEYS)
    if (key in json)
      return;
  const unions = allOf.filter((m) => UNION_KEYS.some((k) => Array.isArray(m[k])));
  let folded = null;
  if (!unions.length) {
    folded = foldObjects(allOf);
  } else {
    const union2 = unions[0];
    const keyword = UNION_KEYS.find((k) => Array.isArray(union2[k]));
    if (Object.keys(union2).length !== 1)
      return;
    const rest = allOf.filter((m) => m !== union2);
    const branches = union2[keyword].map((branch) => foldObjects([...rest, branch]));
    if (branches.some((b) => !b))
      return;
    folded = { [keyword]: branches };
  }
  if (!folded)
    return;
  delete json.allOf;
  assignProps(json, folded);
}
function finalize(ctx, schema) {
  const root = ctx.seen.get(schema);
  if (!root)
    throw new Error("Unprocessed schema. This is a bug in Zod.");
  const flattenRef = (zodSchema) => {
    const seen = ctx.seen.get(zodSchema);
    if (seen.ref === null)
      return;
    const schema2 = seen.def ?? seen.schema;
    const _cached = { ...schema2 };
    const ref = seen.ref;
    seen.ref = null;
    if (ref) {
      flattenRef(ref);
      const refSeen = ctx.seen.get(ref);
      const refSchema = refSeen.schema;
      if (refSchema.$ref && (ctx.target === "draft-07" || ctx.target === "draft-04" || ctx.target === "openapi-3.0")) {
        schema2.allOf = schema2.allOf ?? [];
        schema2.allOf.push(refSchema);
      } else {
        assignProps(schema2, refSchema);
      }
      assignProps(schema2, _cached);
      const isParentRef = zodSchema._zod.parent === ref;
      if (isParentRef) {
        for (const key in schema2) {
          if (key === "$ref" || key === "allOf")
            continue;
          if (!(key in _cached)) {
            delete schema2[key];
          }
        }
      }
      if (refSchema.$ref && refSeen.def) {
        for (const key in schema2) {
          if (key === "$ref" || key === "allOf")
            continue;
          if (key in refSeen.def && JSON.stringify(schema2[key]) === JSON.stringify(refSeen.def[key])) {
            delete schema2[key];
          }
        }
      }
    }
    const parent = zodSchema._zod.parent;
    if (parent && parent !== ref) {
      flattenRef(parent);
      const parentSeen = ctx.seen.get(parent);
      if (parentSeen?.schema.$ref) {
        schema2.$ref = parentSeen.schema.$ref;
        if (parentSeen.def) {
          for (const key in schema2) {
            if (key === "$ref" || key === "allOf")
              continue;
            if (key in parentSeen.def && JSON.stringify(schema2[key]) === JSON.stringify(parentSeen.def[key])) {
              delete schema2[key];
            }
          }
        }
      }
    }
    ctx.override({
      zodSchema,
      jsonSchema: schema2,
      path: seen.path ?? []
    });
  };
  if (!ctx.external || ctx.sharedEmitDoneFor !== ctx.external) {
    for (const entry of [...ctx.seen.entries()].reverse()) {
      flattenRef(entry[0]);
    }
    if (ctx.target !== "openapi-3.0") {
      for (const entry of ctx.seen.entries()) {
        compactTypeUnion(entry[1].def ?? entry[1].schema);
      }
    }
    for (const rewrite of ctx.deferred)
      rewrite();
    if (ctx.intersections.length) {
      const carriers = /* @__PURE__ */ new Map();
      for (const seen of ctx.seen.values()) {
        for (const json of [seen.schema, seen.def]) {
          const allOf = json?.allOf;
          if (!Array.isArray(allOf))
            continue;
          const existing = carriers.get(allOf);
          if (existing)
            existing.push(json);
          else
            carriers.set(allOf, [json]);
        }
      }
      for (const allOf of ctx.intersections) {
        for (const json of carriers.get(allOf) ?? [])
          foldIntersection(json);
      }
    }
  }
  const result = {};
  if (ctx.target === "draft-2020-12") {
    result.$schema = "https://json-schema.org/draft/2020-12/schema";
  } else if (ctx.target === "draft-07") {
    result.$schema = "http://json-schema.org/draft-07/schema#";
  } else if (ctx.target === "draft-04") {
    result.$schema = "http://json-schema.org/draft-04/schema#";
  } else if (ctx.target === "openapi-3.0") {
  } else {
  }
  if (ctx.external?.uri) {
    const id = ctx.external.registry.get(schema)?.id;
    if (!id)
      throw new Error("Schema is missing an `id` property");
    result.$id = ctx.external.uri(id);
  }
  assignProps(result, root.defId ? root.schema : root.def ?? root.schema);
  const rootMetaId = ctx.metadataRegistry.get(schema)?.id;
  if (rootMetaId !== void 0 && result.id === rootMetaId)
    delete result.id;
  const defs = ctx.external?.defs ?? {};
  if (!ctx.external || ctx.sharedEmitDoneFor !== ctx.external) {
    for (const entry of ctx.seen.entries()) {
      const seen = entry[1];
      if (seen.def && seen.defId) {
        if (seen.def.id === seen.defId)
          delete seen.def.id;
        assignProp(defs, seen.defId, seen.def);
      }
    }
  }
  if (ctx.external)
    ctx.sharedEmitDoneFor = ctx.external;
  if (ctx.external) {
  } else {
    if (Object.keys(defs).length > 0) {
      if (ctx.target === "draft-2020-12") {
        result.$defs = defs;
      } else {
        result.definitions = defs;
      }
    }
  }
  try {
    const finalized = JSON.parse(JSON.stringify(result));
    Object.defineProperty(finalized, "~standard", {
      value: {
        ...schema["~standard"],
        jsonSchema: {
          input: createStandardJSONSchemaMethod(schema, "input", ctx.processors),
          output: createStandardJSONSchemaMethod(schema, "output", ctx.processors)
        }
      },
      enumerable: false,
      writable: false
    });
    return finalized;
  } catch (_err) {
    throw new Error("Error converting schema to JSON.");
  }
}
function isTransforming(_schema, _ctx) {
  const ctx = _ctx ?? { seen: /* @__PURE__ */ new Set() };
  if (ctx.seen.has(_schema))
    return false;
  ctx.seen.add(_schema);
  const def = _schema._zod.def;
  if (def.type === "transform")
    return true;
  if (def.type === "array")
    return isTransforming(def.element, ctx);
  if (def.type === "set")
    return isTransforming(def.valueType, ctx);
  if (def.type === "lazy")
    return isTransforming(def.getter(), ctx);
  if (def.type === "promise" || def.type === "optional" || def.type === "nonoptional" || def.type === "nullable" || def.type === "readonly" || def.type === "default" || def.type === "prefault" || def.type === "catch") {
    return isTransforming(def.innerType, ctx);
  }
  if (def.type === "intersection") {
    return isTransforming(def.left, ctx) || isTransforming(def.right, ctx);
  }
  if (def.type === "record" || def.type === "map") {
    return isTransforming(def.keyType, ctx) || isTransforming(def.valueType, ctx);
  }
  if (def.type === "pipe") {
    if (_schema._zod.traits.has("$ZodCodec"))
      return true;
    return isTransforming(def.in, ctx) || isTransforming(def.out, ctx);
  }
  if (def.type === "object") {
    for (const key in def.shape) {
      if (isTransforming(def.shape[key], ctx))
        return true;
    }
    return false;
  }
  if (def.type === "union") {
    for (const option of def.options) {
      if (isTransforming(option, ctx))
        return true;
    }
    return false;
  }
  if (def.type === "tuple") {
    for (const item of def.items) {
      if (isTransforming(item, ctx))
        return true;
    }
    if (def.rest && isTransforming(def.rest, ctx))
      return true;
    return false;
  }
  return false;
}
var createToJSONSchemaMethod = (schema, processors = {}) => (params) => {
  const ctx = initializeContext({ ...params, processors });
  processSchema(schema, ctx);
  extractDefs(ctx, schema);
  return finalize(ctx, schema);
};
var createStandardJSONSchemaMethod = (schema, io, processors = {}) => (params) => {
  const { libraryOptions, target } = params ?? {};
  const ctx = initializeContext({ ...libraryOptions ?? {}, target, io, processors });
  processSchema(schema, ctx);
  extractDefs(ctx, schema);
  return finalize(ctx, schema);
};

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/json-schema-processors.js
var narrowMin = (agg, key, value) => {
  if (agg[key] === void 0 || value > agg[key])
    agg[key] = value;
};
var narrowMax = (agg, key, value) => {
  if (agg[key] === void 0 || value < agg[key])
    agg[key] = value;
};
var narrowBoth = (agg, value) => {
  narrowMin(agg, "minimum", value);
  narrowMax(agg, "maximum", value);
};
var addDivisor = (agg, value) => {
  agg.multipleOf ?? (agg.multipleOf = []);
  if (!agg.multipleOf.includes(value))
    agg.multipleOf.push(value);
};
var addPattern = (agg, pattern) => {
  agg.patterns ?? (agg.patterns = /* @__PURE__ */ new Set());
  agg.patterns.add(pattern);
};
var intersectMime = (agg, mime) => {
  agg.mime = agg.mime ? agg.mime.filter((m) => mime.includes(m)) : [...mime];
};
var setFormat = (agg, format) => {
  agg.format = format;
  if (format.includes("int"))
    agg.isInt = true;
};
var minContributor = (agg, def) => narrowMin(agg, "minimum", def.minimum);
var maxContributor = (agg, def) => narrowMax(agg, "maximum", def.maximum);
var formatContributor = (ranges) => (agg, def) => {
  setFormat(agg, def.format);
  const [minimum, maximum] = ranges[def.format];
  narrowMin(agg, "minimum", minimum);
  narrowMax(agg, "maximum", maximum);
};
var contributors = {
  greater_than: (agg, def) => narrowMin(agg, def.inclusive ? "minimum" : "exclusiveMinimum", def.value),
  less_than: (agg, def) => narrowMax(agg, def.inclusive ? "maximum" : "exclusiveMaximum", def.value),
  multiple_of: (agg, def) => addDivisor(agg, def.value),
  number_format: formatContributor(NUMBER_FORMAT_RANGES),
  bigint_format: formatContributor(BIGINT_FORMAT_RANGES),
  min_length: minContributor,
  max_length: maxContributor,
  length_equals: (agg, def) => narrowBoth(agg, def.length),
  min_size: minContributor,
  max_size: maxContributor,
  size_equals: (agg, def) => narrowBoth(agg, def.size),
  string_format: (agg, def) => {
    setFormat(agg, def.format);
    if (def.pattern)
      addPattern(agg, def.pattern);
    if (def.format === "base64" || def.format === "base64url")
      agg.contentEncoding = def.format;
    if (def.local || def.precision === -1)
      agg.laxFormat = true;
  },
  mime_type: (agg, def) => intersectMime(agg, def.mime)
};
function aggregateChecks(schema) {
  const agg = {};
  const def = schema._zod.def;
  const list = schema._zod.traits.has("$ZodCheck") ? [schema, ...def.checks ?? []] : def.checks ?? [];
  for (const ch of list)
    contributors[ch._zod.def.check]?.(agg, ch._zod.def);
  const bag = schema._zod.bag;
  if (bag.minimum !== void 0)
    narrowMin(agg, "minimum", bag.minimum);
  if (bag.exclusiveMinimum !== void 0)
    narrowMin(agg, "exclusiveMinimum", bag.exclusiveMinimum);
  if (bag.maximum !== void 0)
    narrowMax(agg, "maximum", bag.maximum);
  if (bag.exclusiveMaximum !== void 0)
    narrowMax(agg, "exclusiveMaximum", bag.exclusiveMaximum);
  if (bag.multipleOf !== void 0)
    addDivisor(agg, bag.multipleOf);
  if (bag.format !== void 0) {
    agg.format ?? (agg.format = bag.format);
    if (bag.format.includes("int"))
      agg.isInt = true;
  }
  if (bag.mime)
    intersectMime(agg, bag.mime);
  for (const pattern of bag.patterns ?? [])
    addPattern(agg, pattern);
  return agg;
}
var formatMap = {
  guid: "uuid",
  url: "uri",
  datetime: "date-time",
  json_string: "json-string",
  regex: ""
  // do not set
};
var exactPatterns = /* @__PURE__ */ new Map([
  [base64Charset, base64],
  [base64urlCharset, base64url]
]);
var exactPattern = (p) => exactPatterns.get(p) ?? p;
var stringProcessor = (schema, ctx, _json, _params) => {
  const json = _json;
  json.type = "string";
  const { minimum, maximum, format, patterns, contentEncoding, laxFormat } = aggregateChecks(schema);
  if (typeof minimum === "number")
    json.minLength = minimum;
  if (typeof maximum === "number")
    json.maxLength = maximum;
  if (format) {
    json.format = formatMap[format] ?? format;
    if (json.format === "")
      delete json.format;
    if (format === "time" || laxFormat) {
      delete json.format;
    }
  }
  if (contentEncoding)
    json.contentEncoding = contentEncoding;
  if (patterns && patterns.size > 0) {
    const patternList = [...patterns].map(exactPattern);
    if (patternList.length === 1)
      json.pattern = patternList[0].source;
    else if (patternList.length > 1) {
      json.allOf = [
        ...patternList.map((regex) => ({
          ...ctx.target === "draft-07" || ctx.target === "draft-04" || ctx.target === "openapi-3.0" ? { type: "string" } : {},
          pattern: regex.source
        }))
      ];
    }
  }
};
var numberProcessor = (schema, ctx, _json, params) => {
  const json = _json;
  const { minimum, maximum, multipleOf, exclusiveMaximum, exclusiveMinimum, isInt } = aggregateChecks(schema);
  json.type = isInt ? "integer" : "number";
  const exMin = typeof exclusiveMinimum === "number" && exclusiveMinimum >= (minimum ?? Number.NEGATIVE_INFINITY);
  const exMax = typeof exclusiveMaximum === "number" && exclusiveMaximum <= (maximum ?? Number.POSITIVE_INFINITY);
  const legacy = ctx.target === "draft-04" || ctx.target === "openapi-3.0";
  if (exMin) {
    if (legacy) {
      json.minimum = exclusiveMinimum;
      json.exclusiveMinimum = true;
    } else {
      json.exclusiveMinimum = exclusiveMinimum;
    }
  } else if (typeof minimum === "number") {
    json.minimum = minimum;
  }
  if (exMax) {
    if (legacy) {
      json.maximum = exclusiveMaximum;
      json.exclusiveMaximum = true;
    } else {
      json.exclusiveMaximum = exclusiveMaximum;
    }
  } else if (typeof maximum === "number") {
    json.maximum = maximum;
  }
  if (multipleOf) {
    const divisors = /* @__PURE__ */ new Set();
    for (const divisor of multipleOf) {
      if (Number.isFinite(divisor) && divisor !== 0)
        divisors.add(Math.abs(divisor));
      else
        handleUnrepresentable(schema, ctx, json, params, `A multipleOf divisor of ${divisor} cannot be represented in JSON Schema`);
    }
    const [first, ...rest] = divisors;
    if (first !== void 0)
      json.multipleOf = first;
    if (rest.length)
      json.allOf = [...json.allOf ?? [], ...rest.map((m) => ({ multipleOf: m }))];
  }
};
var booleanProcessor = (_schema, _ctx, json, _params) => {
  json.type = "boolean";
};
var nullProcessor = (_schema, ctx, json, _params) => {
  if (ctx.target === "openapi-3.0") {
    json.type = "string";
    json.nullable = true;
    json.enum = [null];
  } else {
    json.type = "null";
  }
};
var neverProcessor = (_schema, _ctx, json, _params) => {
  json.not = {};
};
var unknownProcessor = (_schema, _ctx, _json, _params) => {
};
var enumProcessor = (schema, _ctx, json, _params) => {
  const def = schema._zod.def;
  const values = getEnumValues(def.entries);
  if (values.length === 0) {
    json.not = {};
    return;
  }
  if (values.every((v) => typeof v === "number"))
    json.type = "number";
  if (values.every((v) => typeof v === "string"))
    json.type = "string";
  json.enum = values;
};
var literalProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  if (def.values.length === 0) {
    json.not = {};
    return;
  }
  const vals = [];
  for (const val of def.values) {
    if (val === void 0) {
      if (handleUnrepresentable(schema, ctx, json, params, "Literal `undefined` cannot be represented in JSON Schema"))
        return;
    } else if (typeof val === "bigint") {
      if (handleUnrepresentable(schema, ctx, json, params, "BigInt literals cannot be represented in JSON Schema"))
        return;
      vals.push(Number(val));
    } else {
      vals.push(val);
    }
  }
  if (vals.length === 0) {
  } else if (vals.length === 1) {
    const val = vals[0];
    json.type = val === null ? "null" : typeof val;
    if (ctx.target === "draft-04" || ctx.target === "openapi-3.0") {
      json.enum = [val];
    } else {
      json.const = val;
    }
  } else {
    if (vals.every((v) => typeof v === "number"))
      json.type = "number";
    if (vals.every((v) => typeof v === "string"))
      json.type = "string";
    if (vals.every((v) => typeof v === "boolean"))
      json.type = "boolean";
    if (vals.every((v) => v === null))
      json.type = "null";
    json.enum = vals;
  }
};
var customProcessor = (schema, ctx, json, params) => {
  handleUnrepresentable(schema, ctx, json, params, "Custom types cannot be represented in JSON Schema");
};
var transformProcessor = (schema, ctx, json, params) => {
  handleUnrepresentable(schema, ctx, json, params, "Transforms cannot be represented in JSON Schema");
};
var arrayProcessor = (schema, ctx, _json, params) => {
  const json = _json;
  const def = schema._zod.def;
  const { minimum, maximum } = aggregateChecks(schema);
  if (typeof minimum === "number")
    json.minItems = minimum;
  if (typeof maximum === "number")
    json.maxItems = maximum;
  json.type = "array";
  json.items = processSchema(def.element, ctx, {
    ...params,
    path: [...params.path, "items"]
  });
};
function inputOptin(schema) {
  const def = schema._zod.def;
  if (def.type === "pipe" && def.in._zod.traits.has("$ZodTransform")) {
    return inputOptin(def.out);
  }
  if (def.type === "catch") {
    return inputOptin(def.innerType);
  }
  return schema._zod.optin;
}
var objectProcessor = (schema, ctx, _json, params) => {
  const json = _json;
  const def = schema._zod.def;
  const shape = def.shape;
  const symbolKeys = Object.getOwnPropertySymbols(shape);
  if (symbolKeys.length && handleUnrepresentable(schema, ctx, json, params, "Symbol keys cannot be represented in JSON Schema")) {
    return;
  }
  json.type = "object";
  json.properties = {};
  for (const key in shape) {
    assignProp(json.properties, key, processSchema(shape[key], ctx, {
      ...params,
      path: [...params.path, "properties", key]
    }));
  }
  const requiredKeys = [];
  for (const key of Object.keys(shape)) {
    const field2 = def.shape[key];
    if (ctx.io === "input" ? inputOptin(field2) === void 0 : field2._zod.optout === void 0) {
      requiredKeys.push(key);
    }
  }
  if (requiredKeys.length > 0) {
    json.required = requiredKeys;
  }
  if (def.catchall?._zod.def.type === "never") {
    json.additionalProperties = false;
  } else if (!def.catchall) {
    if (ctx.io === "output")
      json.additionalProperties = false;
  } else if (def.catchall) {
    json.additionalProperties = processSchema(def.catchall, ctx, {
      ...params,
      path: [...params.path, "additionalProperties"]
    });
  }
};
var unionProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  const isExclusive = def.inclusive === false;
  const options = def.options.map((x, i) => processSchema(x, ctx, {
    ...params,
    path: [...params.path, isExclusive ? "oneOf" : "anyOf", i]
  }));
  if (isExclusive) {
    json.oneOf = options;
  } else {
    json.anyOf = options;
  }
};
var intersectionProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  const a = processSchema(def.left, ctx, {
    ...params,
    path: [...params.path, "allOf", 0]
  });
  const b = processSchema(def.right, ctx, {
    ...params,
    path: [...params.path, "allOf", 1]
  });
  const isSimpleIntersection = (val) => "allOf" in val && Object.keys(val).length === 1;
  const allOf = [
    ...isSimpleIntersection(a) ? a.allOf : [a],
    ...isSimpleIntersection(b) ? b.allOf : [b]
  ];
  json.allOf = allOf;
  ctx.intersections.push(allOf);
};
var tupleProcessor = (schema, ctx, _json, params) => {
  const json = _json;
  const def = schema._zod.def;
  json.type = "array";
  const prefixPath = ctx.target === "draft-2020-12" ? "prefixItems" : "items";
  const restPath = ctx.target === "draft-2020-12" ? "items" : ctx.target === "openapi-3.0" ? "items" : "additionalItems";
  const prefixItems = def.items.map((x, i) => processSchema(x, ctx, {
    ...params,
    path: [...params.path, prefixPath, i]
  }));
  const rest = def.rest ? processSchema(def.rest, ctx, {
    ...params,
    path: [...params.path, restPath, ...ctx.target === "openapi-3.0" ? [def.items.length] : []]
  }) : null;
  let minItems = def.items.length;
  while (minItems > 0) {
    const item = def.items[minItems - 1];
    const optional2 = ctx.io === "input" ? inputOptin(item) !== void 0 : item._zod.optout === "optional";
    if (!optional2)
      break;
    minItems--;
  }
  const maxItems = def.items.length;
  const isClosed = !def.rest;
  if (ctx.target === "draft-2020-12") {
    json.prefixItems = prefixItems;
    if (isClosed) {
      json.items = false;
    } else if (rest) {
      json.items = rest;
    }
    if (minItems > 0)
      json.minItems = minItems;
    if (isClosed)
      json.maxItems = maxItems;
  } else if (ctx.target === "openapi-3.0") {
    json.items = {
      anyOf: prefixItems
    };
    if (rest) {
      json.items.anyOf.push(rest);
    }
    if (minItems > 0)
      json.minItems = minItems;
    if (isClosed)
      json.maxItems = maxItems;
  } else {
    json.items = prefixItems;
    if (isClosed) {
      json.additionalItems = false;
    } else if (rest) {
      json.additionalItems = rest;
    }
    if (minItems > 0)
      json.minItems = minItems;
    if (isClosed)
      json.maxItems = maxItems;
  }
  const { minimum, maximum } = aggregateChecks(schema);
  if (typeof minimum === "number")
    json.minItems = minimum;
  if (typeof maximum === "number")
    json.maxItems = maximum;
};
function stringifyKeyNames(bySchema, json, visited) {
  if (json.$ref) {
    if (visited.has(json))
      return json;
    visited.add(json);
    const def = bySchema.get(json)?.def;
    if (!def)
      return json;
    const inlined = stringifyKeyNames(bySchema, def, visited);
    return inlined === def ? json : inlined;
  }
  for (const keyword of ["anyOf", "oneOf"]) {
    const branches = json[keyword];
    if (!Array.isArray(branches))
      continue;
    const mapped = branches.map((branch) => stringifyKeyNames(bySchema, branch, visited));
    if (mapped.some((branch, i) => branch !== branches[i]))
      json = { ...json, [keyword]: mapped };
  }
  const types = Array.isArray(json.type) ? json.type : [json.type];
  const numericType = !types.includes("string") && types.some((t) => t === "number" || t === "integer");
  const values = json.enum ?? (json.const !== void 0 ? [json.const] : void 0);
  if (!numericType && !values?.some((v) => typeof v === "number"))
    return json;
  const { minimum, maximum, exclusiveMinimum, exclusiveMaximum, multipleOf, format, id, ...rest } = json;
  if (rest.enum)
    rest.enum = rest.enum.map((v) => typeof v === "number" ? String(v) : v);
  else if (typeof rest.const === "number")
    rest.const = String(rest.const);
  if (!numericType)
    return rest;
  rest.type = "string";
  if (!values)
    rest.pattern = (types.includes("number") ? number : integer).source;
  return rest;
}
var pendingRecords = /* @__PURE__ */ new WeakMap();
function rewriteKeyNames(ctx) {
  const bySchema = /* @__PURE__ */ new Map();
  for (const entry of ctx.seen.values()) {
    if (entry.def && !bySchema.has(entry.schema))
      bySchema.set(entry.schema, entry);
  }
  const rewrites = /* @__PURE__ */ new Map();
  for (const record3 of pendingRecords.get(ctx) ?? []) {
    const seen = ctx.seen.get(record3);
    const names = (seen?.def ?? seen?.schema)?.propertyNames;
    if (!names || names === true || rewrites.has(names))
      continue;
    const rewritten = stringifyKeyNames(bySchema, names, /* @__PURE__ */ new Set());
    if (rewritten !== names)
      rewrites.set(names, rewritten);
  }
  if (!rewrites.size)
    return;
  for (const entry of ctx.seen.values()) {
    for (const carrier of [entry.schema, entry.def]) {
      const rewritten = carrier && rewrites.get(carrier.propertyNames);
      if (rewritten)
        carrier.propertyNames = rewritten;
    }
  }
}
var recordProcessor = (schema, ctx, _json, params) => {
  const json = _json;
  const def = schema._zod.def;
  json.type = "object";
  const keyType = def.keyType;
  const patterns = aggregateChecks(keyType).patterns;
  if (def.mode === "loose" && patterns && patterns.size > 0) {
    const valueSchema = processSchema(def.valueType, ctx, {
      ...params,
      path: [...params.path, "patternProperties", "*"]
    });
    json.patternProperties = {};
    for (const pattern of patterns) {
      assignProp(json.patternProperties, exactPattern(pattern).source, valueSchema);
    }
  } else {
    if (ctx.target === "draft-07" || ctx.target === "draft-2020-12") {
      json.propertyNames = processSchema(def.keyType, ctx, {
        ...params,
        path: [...params.path, "propertyNames"]
      });
      let pending = pendingRecords.get(ctx);
      if (!pending) {
        pending = [];
        pendingRecords.set(ctx, pending);
        ctx.deferred.push(() => rewriteKeyNames(ctx));
      }
      pending.push(schema);
    }
    json.additionalProperties = processSchema(def.valueType, ctx, {
      ...params,
      path: [...params.path, "additionalProperties"]
    });
  }
  const keyValues = keyType._zod.values;
  const omittableOnInput = ctx.io === "input" && inputOptin(def.valueType) !== void 0;
  if (keyValues && !def.partial && !omittableOnInput) {
    const validKeyValues = [...keyValues].filter((v) => typeof v === "string" || typeof v === "number");
    if (validKeyValues.length > 0) {
      json.required = validKeyValues.map(String);
    }
  }
};
var nullableProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  const inner = processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  if (ctx.target === "openapi-3.0") {
    seen.ref = def.innerType;
    json.nullable = true;
  } else {
    json.anyOf = [inner, { type: "null" }];
  }
};
var nonoptionalProcessor = (schema, ctx, _json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
};
var UNREPRESENTABLE_DEFAULT = /* @__PURE__ */ Symbol();
function serializeDefaultValue(value, schema, ctx, json, params) {
  let unrepresentable = false;
  const serialized = JSON.stringify(value, (_, val) => {
    if (typeof val !== "bigint")
      return val;
    unrepresentable = true;
    return null;
  });
  if (!unrepresentable)
    return JSON.parse(serialized);
  handleUnrepresentable(schema, ctx, json, params, "BigInt defaults cannot be represented in JSON Schema");
  return UNREPRESENTABLE_DEFAULT;
}
var defaultProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  const value = serializeDefaultValue(def.defaultValue, schema, ctx, json, params);
  if (value !== UNREPRESENTABLE_DEFAULT)
    json.default = value;
};
var prefaultProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  if (ctx.io !== "input")
    return;
  const value = serializeDefaultValue(def.defaultValue, schema, ctx, json, params);
  if (value !== UNREPRESENTABLE_DEFAULT)
    json._prefault = value;
};
var catchProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  let catchValue;
  try {
    catchValue = def.catchValue(void 0);
  } catch {
    handleUnrepresentable(schema, ctx, json, params, "Dynamic catch values are not supported in JSON Schema");
    return;
  }
  json.default = catchValue;
};
var pipeProcessor = (schema, ctx, _json, params) => {
  const def = schema._zod.def;
  const inIsTransform = def.in._zod.traits.has("$ZodTransform");
  const innerType = ctx.io === "input" ? inIsTransform ? def.out : def.in : def.out;
  processSchema(innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = innerType;
};
var readonlyProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  json.readOnly = true;
};
var optionalProcessor = (schema, ctx, _json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
};

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/classic/errors.js
var _installedErrorProtos = /* @__PURE__ */ new WeakSet([Object.prototype, Error.prototype]);
function _lazyMethod(proto, key, make) {
  Object.defineProperty(proto, key, {
    configurable: true,
    enumerable: false,
    get() {
      const value = make(this);
      Object.defineProperty(this, key, { value, configurable: true, writable: true });
      return value;
    },
    set(value) {
      Object.defineProperty(this, key, { value, configurable: true, writable: true });
    }
  });
}
var initializer2 = (inst, issues) => {
  $ZodError.init(inst, issues);
  inst.name = "ZodError";
  const proto = Object.getPrototypeOf(inst);
  if (_installedErrorProtos.has(proto))
    return;
  _installedErrorProtos.add(proto);
  _lazyMethod(proto, "format", (self) => (mapper) => formatError(self, mapper));
  _lazyMethod(proto, "flatten", (self) => (mapper) => flattenError(self, mapper));
  _lazyMethod(proto, "addIssue", (self) => (issue2) => {
    self.issues.push(issue2);
    self.message = JSON.stringify(self.issues, jsonStringifyReplacer, 2);
  });
  _lazyMethod(proto, "addIssues", (self) => (issues2) => {
    self.issues.push(...issues2);
    self.message = JSON.stringify(self.issues, jsonStringifyReplacer, 2);
  });
  Object.defineProperty(proto, "isEmpty", {
    configurable: true,
    enumerable: false,
    get() {
      return this.issues.length === 0;
    }
  });
};
var ZodRealError = /* @__PURE__ */ $constructor("ZodError", initializer2, void 0, {
  Parent: Error
});

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/classic/parse.js
var parse = /* @__PURE__ */ _parse(ZodRealError);
var parseAsync = /* @__PURE__ */ _parseAsync(ZodRealError);
var safeParse = /* @__PURE__ */ _safeParse(ZodRealError);
var safeParseAsync = /* @__PURE__ */ _safeParseAsync(ZodRealError);
var encode = /* @__PURE__ */ _encode(ZodRealError);
var decode = /* @__PURE__ */ _decode(ZodRealError);
var encodeAsync = /* @__PURE__ */ _encodeAsync(ZodRealError);
var decodeAsync = /* @__PURE__ */ _decodeAsync(ZodRealError);
var safeEncode = /* @__PURE__ */ _safeEncode(ZodRealError);
var safeDecode = /* @__PURE__ */ _safeDecode(ZodRealError);
var safeEncodeAsync = /* @__PURE__ */ _safeEncodeAsync(ZodRealError);
var safeDecodeAsync = /* @__PURE__ */ _safeDecodeAsync(ZodRealError);

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/classic/schemas.js
function _ensureDefaultLocale() {
  if (!globalConfig.localeError)
    config(en_default());
}
function _ensureDefaultMemoizer() {
  if (!globalConfig.memoizer)
    config({ memoizer: memoizer() });
}
var ZodType = /* @__PURE__ */ $constructor("ZodType", (inst, def) => {
  _ensureDefaultLocale();
  $ZodType.init(inst, def);
  inst.def = def;
  inst.type = def.type;
  return inst;
}, {
  check(...chks) {
    const def = this.def;
    return this.clone(util_exports.mergeDefs(def, {
      checks: [
        ...def.checks ?? [],
        ...chks.map((ch) => typeof ch === "function" ? { _zod: { check: ch, def: { check: "custom" }, onattach: [] } } : ch)
      ]
    }), { parent: true });
  },
  with(...chks) {
    return this.check(...chks);
  },
  clone(def, params) {
    return clone(this, def, params);
  },
  brand() {
    return this;
  },
  register(reg, meta2) {
    reg.add(this, meta2);
    return this;
  },
  refine(check, params) {
    return this.check(refine(check, params));
  },
  superRefine(refinement, params) {
    return this.check(superRefine(refinement, params));
  },
  overwrite(fn) {
    return this.check(_overwrite(fn));
  },
  optional() {
    return optional(this);
  },
  exactOptional() {
    return exactOptional(this);
  },
  nullable() {
    return nullable(this);
  },
  nullish() {
    return optional(nullable(this));
  },
  nonoptional(params) {
    return nonoptional(this, params);
  },
  array() {
    return array(this);
  },
  or(arg) {
    return union([this, arg]);
  },
  and(arg) {
    return intersection(this, arg);
  },
  transform(tx) {
    return pipe(this, transform(tx));
  },
  default(d) {
    return _default(this, d);
  },
  prefault(d) {
    return prefault(this, d);
  },
  catch(params) {
    return _catch(this, params);
  },
  pipe(target) {
    return pipe(this, target);
  },
  readonly() {
    return readonly(this);
  },
  describe(description) {
    const cl = this.clone();
    globalRegistry.add(cl, { description });
    return cl;
  },
  meta(...args) {
    if (args.length === 0)
      return globalRegistry.get(this);
    const cl = this.clone();
    globalRegistry.add(cl, args[0]);
    return cl;
  },
  isOptional() {
    return this.safeParse(void 0).success;
  },
  isNullable() {
    return this.safeParse(null).success;
  },
  apply(fn, ...args) {
    return args.length === 0 ? fn(this) : fn(this, ...args);
  },
  // Overrides core's `~standard` to add `jsonSchema`. Must stay a prototype entry: redefining it per instance demotes instances to dictionary mode.
  get "~standard"() {
    return util_exports.hide(this, "~standard", {
      ...standardProps(this),
      jsonSchema: {
        input: createStandardJSONSchemaMethod(this, "input"),
        output: createStandardJSONSchemaMethod(this, "output")
      }
    });
  },
  set "~standard"(value) {
    util_exports.own(this, "~standard", value);
  },
  parse: function _parse2(data, params) {
    return parse(this, data, params, { callee: _parse2 });
  },
  parseAsync: async function _parseAsync2(data, params) {
    return await parseAsync(this, data, params, { callee: _parseAsync2 });
  },
  safeParse(data, params) {
    return safeParse(this, data, params);
  },
  async safeParseAsync(data, params) {
    return safeParseAsync(this, data, params);
  },
  // `spa` is an alias: same function object as `safeParseAsync`, as before.
  get spa() {
    return this?.safeParseAsync;
  },
  set spa(value) {
    util_exports.own(this, "spa", value);
  },
  validate(data, params) {
    return validate(this, data, params);
  },
  validateAsync(data, params) {
    return validateAsync(this, data, params);
  },
  encode: function _encode2(data, params) {
    return encode(this, data, params, { callee: _encode2 });
  },
  decode: function _decode2(data, params) {
    return decode(this, data, params, { callee: _decode2 });
  },
  encodeAsync: async function _encodeAsync2(data, params) {
    return await encodeAsync(this, data, params, { callee: _encodeAsync2 });
  },
  decodeAsync: async function _decodeAsync2(data, params) {
    return await decodeAsync(this, data, params, { callee: _decodeAsync2 });
  },
  safeEncode(data, params) {
    return safeEncode(this, data, params);
  },
  safeDecode(data, params) {
    return safeDecode(this, data, params);
  },
  async safeEncodeAsync(data, params) {
    return safeEncodeAsync(this, data, params);
  },
  async safeDecodeAsync(data, params) {
    return safeDecodeAsync(this, data, params);
  },
  toJSONSchema(params) {
    return createToJSONSchemaMethod(this, {})(params);
  },
  // Reads through to the registry on every access, so it must not cache.
  get description() {
    return globalRegistry.get(this)?.description;
  },
  // No setter: `schema._def = x` throws, as it did when `_def` was a non-writable own property.
  get _def() {
    return this._zod.def;
  }
});
var _ZodString = /* @__PURE__ */ $constructor(
  "_ZodString",
  (inst, def) => {
    $ZodString.init(inst, def);
    ZodType.init(inst, def);
    inst._zod.processJSONSchema = (ctx, json, params) => stringProcessor(inst, ctx, json, params);
  },
  /* @__PURE__ */ util_exports.derived({
    format: (inst) => aggregateChecks(inst).format ?? null,
    minLength: (inst) => aggregateChecks(inst).minimum ?? null,
    maxLength: (inst) => aggregateChecks(inst).maximum ?? null
  }, {
    regex(...args) {
      return this.check(_regex(...args));
    },
    includes(...args) {
      return this.check(_includes(...args));
    },
    startsWith(...args) {
      return this.check(_startsWith(...args));
    },
    endsWith(...args) {
      return this.check(_endsWith(...args));
    },
    min(...args) {
      return this.check(_minLength(...args));
    },
    max(...args) {
      return this.check(_maxLength(...args));
    },
    length(...args) {
      return this.check(_length(...args));
    },
    nonempty(...args) {
      return this.check(_minLength(1, ...args));
    },
    lowercase(params) {
      return this.check(_lowercase(params));
    },
    uppercase(params) {
      return this.check(_uppercase(params));
    },
    trim() {
      return this.check(_trim());
    },
    normalize(...args) {
      return this.check(_normalize(...args));
    },
    toLowerCase() {
      return this.check(_toLowerCase());
    },
    toUpperCase() {
      return this.check(_toUpperCase());
    },
    slugify() {
      return this.check(_slugify());
    }
  })
);
var ZodString = /* @__PURE__ */ $constructor("ZodString", (inst, def) => {
  $ZodString.init(inst, def);
  _ZodString.init(inst, def);
}, {
  email(params) {
    return this.check(_email(ZodEmail, params));
  },
  url(params) {
    return this.check(_url(ZodURL, params));
  },
  jwt(params) {
    return this.check(_jwt(ZodJWT, params));
  },
  emoji(params) {
    return this.check(_emoji2(ZodEmoji, params));
  },
  guid(params) {
    return this.check(_guid(ZodGUID, params));
  },
  uuid(params) {
    return this.check(_uuid(ZodUUID, params));
  },
  uuidv4(params) {
    return this.check(_uuidv4(ZodUUID, params));
  },
  uuidv6(params) {
    return this.check(_uuidv6(ZodUUID, params));
  },
  uuidv7(params) {
    return this.check(_uuidv7(ZodUUID, params));
  },
  nanoid(params) {
    return this.check(_nanoid(ZodNanoID, params));
  },
  cuid(params) {
    return this.check(_cuid(ZodCUID, params));
  },
  cuid2(params) {
    return this.check(_cuid2(ZodCUID2, params));
  },
  ulid(params) {
    return this.check(_ulid(ZodULID, params));
  },
  base64(params) {
    return this.check(_base64(ZodBase64, params));
  },
  base64url(params) {
    return this.check(_base64url(ZodBase64URL, params));
  },
  xid(params) {
    return this.check(_xid(ZodXID, params));
  },
  ksuid(params) {
    return this.check(_ksuid(ZodKSUID, params));
  },
  ipv4(params) {
    return this.check(_ipv4(ZodIPv4, params));
  },
  ipv6(params) {
    return this.check(_ipv6(ZodIPv6, params));
  },
  cidrv4(params) {
    return this.check(_cidrv4(ZodCIDRv4, params));
  },
  cidrv6(params) {
    return this.check(_cidrv6(ZodCIDRv6, params));
  },
  e164(params) {
    return this.check(_e164(ZodE164, params));
  },
  datetime(params) {
    return this.check(_isoDateTime(ZodISODateTime, params));
  },
  date(params) {
    return this.check(_isoDate(ZodISODate, params));
  },
  time(params) {
    return this.check(_isoTime(ZodISOTime, params));
  },
  duration(params) {
    return this.check(_isoDuration(ZodISODuration, params));
  }
});
function string2(params) {
  return _string(ZodString, params);
}
var ZodStringFormat = /* @__PURE__ */ $constructor("ZodStringFormat", (inst, def) => {
  $ZodStringFormat.init(inst, def);
  _ZodString.init(inst, def);
});
var ZodISODateTime = /* @__PURE__ */ $constructor("ZodISODateTime", (inst, def) => {
  $ZodISODateTime.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodISODate = /* @__PURE__ */ $constructor("ZodISODate", (inst, def) => {
  $ZodISODate.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodISOTime = /* @__PURE__ */ $constructor("ZodISOTime", (inst, def) => {
  $ZodISOTime.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodISODuration = /* @__PURE__ */ $constructor("ZodISODuration", (inst, def) => {
  $ZodISODuration.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodEmail = /* @__PURE__ */ $constructor("ZodEmail", (inst, def) => {
  $ZodEmail.init(inst, def);
  ZodStringFormat.init(inst, def);
});
function email2(params) {
  return _email(ZodEmail, params);
}
var ZodGUID = /* @__PURE__ */ $constructor("ZodGUID", (inst, def) => {
  $ZodGUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodUUID = /* @__PURE__ */ $constructor("ZodUUID", (inst, def) => {
  $ZodUUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
function uuid2(params) {
  return _uuid(ZodUUID, params);
}
var ZodURL = /* @__PURE__ */ $constructor("ZodURL", (inst, def) => {
  $ZodURL.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodEmoji = /* @__PURE__ */ $constructor("ZodEmoji", (inst, def) => {
  $ZodEmoji.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodNanoID = /* @__PURE__ */ $constructor("ZodNanoID", (inst, def) => {
  $ZodNanoID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCUID = /* @__PURE__ */ $constructor("ZodCUID", (inst, def) => {
  $ZodCUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCUID2 = /* @__PURE__ */ $constructor("ZodCUID2", (inst, def) => {
  $ZodCUID2.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodULID = /* @__PURE__ */ $constructor("ZodULID", (inst, def) => {
  $ZodULID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodXID = /* @__PURE__ */ $constructor("ZodXID", (inst, def) => {
  $ZodXID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodKSUID = /* @__PURE__ */ $constructor("ZodKSUID", (inst, def) => {
  $ZodKSUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodIPv4 = /* @__PURE__ */ $constructor("ZodIPv4", (inst, def) => {
  $ZodIPv4.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodIPv6 = /* @__PURE__ */ $constructor("ZodIPv6", (inst, def) => {
  $ZodIPv6.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCIDRv4 = /* @__PURE__ */ $constructor("ZodCIDRv4", (inst, def) => {
  $ZodCIDRv4.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCIDRv6 = /* @__PURE__ */ $constructor("ZodCIDRv6", (inst, def) => {
  $ZodCIDRv6.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodBase64 = /* @__PURE__ */ $constructor("ZodBase64", (inst, def) => {
  $ZodBase64.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodBase64URL = /* @__PURE__ */ $constructor("ZodBase64URL", (inst, def) => {
  $ZodBase64URL.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodE164 = /* @__PURE__ */ $constructor("ZodE164", (inst, def) => {
  $ZodE164.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodJWT = /* @__PURE__ */ $constructor("ZodJWT", (inst, def) => {
  $ZodJWT.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodNumber = /* @__PURE__ */ $constructor(
  "ZodNumber",
  (inst, def) => {
    $ZodNumber.init(inst, def);
    ZodType.init(inst, def);
    inst._zod.processJSONSchema = (ctx, json, params) => numberProcessor(inst, ctx, json, params);
    inst.isFinite = true;
  },
  /* @__PURE__ */ util_exports.derived({
    minValue: (inst) => {
      const { minimum, exclusiveMinimum } = aggregateChecks(inst);
      return Math.max(minimum ?? Number.NEGATIVE_INFINITY, exclusiveMinimum ?? Number.NEGATIVE_INFINITY);
    },
    maxValue: (inst) => {
      const { maximum, exclusiveMaximum } = aggregateChecks(inst);
      return Math.min(maximum ?? Number.POSITIVE_INFINITY, exclusiveMaximum ?? Number.POSITIVE_INFINITY);
    },
    isInt: (inst) => {
      const { isInt, multipleOf } = aggregateChecks(inst);
      return !!isInt || !!multipleOf?.some(Number.isSafeInteger);
    },
    format: (inst) => aggregateChecks(inst).format ?? null
  }, {
    gt(value, params) {
      return this.check(_gt(value, params));
    },
    gte(value, params) {
      return this.check(_gte(value, params));
    },
    min(value, params) {
      return this.check(_gte(value, params));
    },
    lt(value, params) {
      return this.check(_lt(value, params));
    },
    lte(value, params) {
      return this.check(_lte(value, params));
    },
    max(value, params) {
      return this.check(_lte(value, params));
    },
    int(params) {
      return this.check(int(params));
    },
    safe(params) {
      return this.check(int(params));
    },
    positive(params) {
      return this.check(_gt(0, params));
    },
    nonnegative(params) {
      return this.check(_gte(0, params));
    },
    negative(params) {
      return this.check(_lt(0, params));
    },
    nonpositive(params) {
      return this.check(_lte(0, params));
    },
    multipleOf(value, params) {
      return this.check(_multipleOf(value, params));
    },
    step(value, params) {
      return this.check(_multipleOf(value, params));
    },
    finite() {
      return this;
    }
  })
);
function number2(params) {
  return _number(ZodNumber, params);
}
var ZodNumberFormat = /* @__PURE__ */ $constructor("ZodNumberFormat", (inst, def) => {
  $ZodNumberFormat.init(inst, def);
  ZodNumber.init(inst, def);
});
function int(params) {
  return _int(ZodNumberFormat, params);
}
var ZodBoolean = /* @__PURE__ */ $constructor("ZodBoolean", (inst, def) => {
  $ZodBoolean.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => booleanProcessor(inst, ctx, json, params);
});
function boolean2(params) {
  return _boolean(ZodBoolean, params);
}
var ZodNull = /* @__PURE__ */ $constructor("ZodNull", (inst, def) => {
  $ZodNull.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => nullProcessor(inst, ctx, json, params);
});
function _null3(params) {
  return _null2(ZodNull, params);
}
var ZodUnknown = /* @__PURE__ */ $constructor("ZodUnknown", (inst, def) => {
  $ZodUnknown.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => unknownProcessor(inst, ctx, json, params);
});
function unknown() {
  return _unknown(ZodUnknown);
}
var ZodNever = /* @__PURE__ */ $constructor("ZodNever", (inst, def) => {
  $ZodNever.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => neverProcessor(inst, ctx, json, params);
});
function never(params) {
  return _never(ZodNever, params);
}
var ZodArray = /* @__PURE__ */ $constructor("ZodArray", (inst, def) => {
  _ensureDefaultMemoizer();
  $ZodArray.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => arrayProcessor(inst, ctx, json, params);
  inst.element = def.element;
}, {
  min(n, params) {
    return this.check(_minLength(n, params));
  },
  nonempty(params) {
    return this.check(_minLength(1, params));
  },
  max(n, params) {
    return this.check(_maxLength(n, params));
  },
  length(n, params) {
    return this.check(_length(n, params));
  },
  unwrap() {
    return this.element;
  }
});
function array(element, params) {
  return _array(ZodArray, element, params);
}
var ZodObject = /* @__PURE__ */ $constructor("ZodObject", (inst, def) => {
  _ensureDefaultMemoizer();
  $ZodObjectJIT.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => objectProcessor(inst, ctx, json, params);
  util_exports.installLazyProp(inst, "shape", (self) => self._zod.def.shape, false);
}, {
  keyof() {
    return _enum(Object.keys(this._zod.def.shape));
  },
  catchall(catchall) {
    return this.clone(util_exports.mergeDefs(this._zod.def, { catchall }));
  },
  passthrough() {
    return this.clone(util_exports.mergeDefs(this._zod.def, { catchall: unknown() }));
  },
  loose() {
    return this.clone(util_exports.mergeDefs(this._zod.def, { catchall: unknown() }));
  },
  strict() {
    return this.clone(util_exports.mergeDefs(this._zod.def, { catchall: never() }));
  },
  strip() {
    return this.clone(util_exports.mergeDefs(this._zod.def, { catchall: void 0 }));
  },
  extend(incoming) {
    return util_exports.extend(this, incoming);
  },
  safeExtend(incoming) {
    return util_exports.safeExtend(this, incoming);
  },
  merge(other) {
    return util_exports.merge(this, other);
  },
  pick(mask) {
    return util_exports.pick(this, mask);
  },
  omit(mask) {
    return util_exports.omit(this, mask);
  },
  partial(...args) {
    return util_exports.partial(ZodOptional, this, args[0]);
  },
  exactPartial(...args) {
    return util_exports.partial(ZodExactOptional, this, args[0], "exactPartial");
  },
  required(...args) {
    return util_exports.required(ZodNonOptional, this, args[0]);
  }
});
function object(shape, params) {
  const def = {
    type: "object",
    shape: shape ?? {},
    ...util_exports.normalizeParams(params)
  };
  return new ZodObject(def);
}
function looseObject(shape, params) {
  return new ZodObject({
    type: "object",
    shape,
    catchall: unknown(),
    ...util_exports.normalizeParams(params)
  });
}
var ZodUnion = /* @__PURE__ */ $constructor("ZodUnion", (inst, def) => {
  $ZodUnion.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => unionProcessor(inst, ctx, json, params);
  inst.options = def.options;
});
function union(options, params) {
  return new ZodUnion({
    type: "union",
    options,
    ...util_exports.normalizeParams(params)
  });
}
var ZodDiscriminatedUnion = /* @__PURE__ */ $constructor("ZodDiscriminatedUnion", (inst, def) => {
  ZodUnion.init(inst, def);
  $ZodDiscriminatedUnion.init(inst, def);
});
function discriminatedUnion(discriminator, options, params) {
  return new ZodDiscriminatedUnion({
    type: "union",
    options,
    discriminator,
    ...util_exports.normalizeParams(params)
  });
}
var ZodIntersection = /* @__PURE__ */ $constructor("ZodIntersection", (inst, def) => {
  $ZodIntersection.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => intersectionProcessor(inst, ctx, json, params);
});
function intersection(left, right) {
  return new ZodIntersection({
    type: "intersection",
    left,
    right
  });
}
var ZodTuple = /* @__PURE__ */ $constructor("ZodTuple", (inst, def) => {
  _ensureDefaultMemoizer();
  $ZodTuple.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => tupleProcessor(inst, ctx, json, params);
}, {
  rest(rest) {
    return this.clone({
      ...this._zod.def,
      rest
    });
  },
  partial() {
    const def = this._zod.def;
    if (def.checks?.length)
      throw new Error(".partial() cannot be used on tuple schemas containing refinements");
    return this.clone({
      ...def,
      items: def.items.map((item) => new ZodOptional({ type: "optional", innerType: item }))
    });
  }
});
function tuple(items, _paramsOrRest, _params) {
  const hasRest = _paramsOrRest instanceof $ZodType;
  const params = hasRest ? _params : _paramsOrRest;
  const rest = hasRest ? _paramsOrRest : null;
  return new ZodTuple({
    type: "tuple",
    items,
    rest,
    ...util_exports.normalizeParams(params)
  });
}
var ZodRecord = /* @__PURE__ */ $constructor("ZodRecord", (inst, def) => {
  _ensureDefaultMemoizer();
  $ZodRecord.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => recordProcessor(inst, ctx, json, params);
  inst.keyType = def.keyType;
  inst.valueType = def.valueType;
});
function record(keyType, valueType, params) {
  if (!valueType || !valueType._zod) {
    return new ZodRecord({
      type: "record",
      keyType: string2(),
      valueType: keyType,
      ...util_exports.normalizeParams(valueType)
    });
  }
  return new ZodRecord({
    type: "record",
    keyType,
    valueType,
    ...util_exports.normalizeParams(params)
  });
}
function partialRecord(keyType, valueType, params) {
  return new ZodRecord({
    type: "record",
    keyType,
    valueType,
    ...util_exports.normalizeParams(params),
    partial: true
  });
}
var ZodEnum = /* @__PURE__ */ $constructor("ZodEnum", (inst, def) => {
  $ZodEnum.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => enumProcessor(inst, ctx, json, params);
  inst.enum = def.entries;
  inst.options = [...inst._zod.values];
  const keys = new Set(Object.keys(def.entries));
  inst.extract = (values, params) => {
    const newEntries = {};
    for (const value of values) {
      if (keys.has(value)) {
        newEntries[value] = def.entries[value];
      } else
        throw new Error(`Key ${value} not found in enum`);
    }
    return new ZodEnum({
      ...def,
      checks: [],
      ...util_exports.normalizeParams(params),
      entries: newEntries
    });
  };
  inst.exclude = (values, params) => {
    const newEntries = { ...def.entries };
    for (const value of values) {
      if (keys.has(value)) {
        delete newEntries[value];
      } else
        throw new Error(`Key ${value} not found in enum`);
    }
    return new ZodEnum({
      ...def,
      checks: [],
      ...util_exports.normalizeParams(params),
      entries: newEntries
    });
  };
});
function _enum(values, params) {
  const entries = Array.isArray(values) ? Object.fromEntries(values.map((v) => [v, v])) : values;
  return new ZodEnum({
    type: "enum",
    entries,
    ...util_exports.normalizeParams(params)
  });
}
var ZodLiteral = /* @__PURE__ */ $constructor("ZodLiteral", (inst, def) => {
  $ZodLiteral.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => literalProcessor(inst, ctx, json, params);
  inst.values = new Set(def.values);
  Object.defineProperty(inst, "value", {
    get() {
      if (def.values.length > 1) {
        throw new Error("This schema contains multiple valid literal values. Use `.values` instead.");
      }
      return def.values[0];
    }
  });
});
function literal(value, params) {
  return new ZodLiteral({
    type: "literal",
    values: Array.isArray(value) ? value : [value],
    ...util_exports.normalizeParams(params)
  });
}
var ZodTransform = /* @__PURE__ */ $constructor("ZodTransform", (inst, def) => {
  _ensureDefaultMemoizer();
  $ZodTransform.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => transformProcessor(inst, ctx, json, params);
  inst._zod.parse = (payload, _ctx) => {
    if (_ctx.direction === "backward") {
      throw new $ZodEncodeError(inst.constructor.name);
    }
    payload.addIssue = (issue2) => {
      if (typeof issue2 === "string") {
        payload.issues.push(util_exports.issue(issue2, payload.value, def));
      } else {
        const _issue = issue2;
        if (_issue.fatal)
          _issue.continue = false;
        _issue.code ?? (_issue.code = "custom");
        if (!("input" in _issue))
          _issue.input = payload.value;
        _issue.inst ?? (_issue.inst = inst);
        payload.issues.push(util_exports.issue(_issue));
      }
    };
    const output = def.transform(payload.value, payload);
    if (output instanceof Promise) {
      return output.then((output2) => {
        payload.value = output2;
        return payload;
      });
    }
    payload.value = output;
    return payload;
  };
});
function transform(fn) {
  return new ZodTransform({
    type: "transform",
    transform: fn
  });
}
var ZodOptional = /* @__PURE__ */ $constructor("ZodOptional", (inst, def) => {
  $ZodOptional.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => optionalProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function optional(innerType) {
  return new ZodOptional({
    type: "optional",
    innerType
  });
}
var ZodExactOptional = /* @__PURE__ */ $constructor("ZodExactOptional", (inst, def) => {
  $ZodExactOptional.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => optionalProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function exactOptional(innerType) {
  return new ZodExactOptional({
    type: "optional",
    innerType
  });
}
var ZodNullable = /* @__PURE__ */ $constructor("ZodNullable", (inst, def) => {
  $ZodNullable.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => nullableProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function nullable(innerType) {
  return new ZodNullable({
    type: "nullable",
    innerType
  });
}
var ZodDefault = /* @__PURE__ */ $constructor("ZodDefault", (inst, def) => {
  $ZodDefault.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => defaultProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
  inst.removeDefault = inst.unwrap;
});
function _default(innerType, defaultValue) {
  return new ZodDefault({
    type: "default",
    innerType,
    get defaultValue() {
      return typeof defaultValue === "function" ? defaultValue() : util_exports.shallowClone(defaultValue);
    }
  });
}
var ZodPrefault = /* @__PURE__ */ $constructor("ZodPrefault", (inst, def) => {
  $ZodPrefault.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => prefaultProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function prefault(innerType, defaultValue) {
  return new ZodPrefault({
    type: "prefault",
    innerType,
    get defaultValue() {
      return typeof defaultValue === "function" ? defaultValue() : util_exports.shallowClone(defaultValue);
    }
  });
}
var ZodNonOptional = /* @__PURE__ */ $constructor("ZodNonOptional", (inst, def) => {
  $ZodNonOptional.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => nonoptionalProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function nonoptional(innerType, params) {
  return new ZodNonOptional({
    type: "nonoptional",
    innerType,
    ...util_exports.normalizeParams(params)
  });
}
var ZodCatch = /* @__PURE__ */ $constructor("ZodCatch", (inst, def) => {
  $ZodCatch.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => catchProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
  inst.removeCatch = inst.unwrap;
});
function _catch(innerType, catchValue) {
  return new ZodCatch({
    type: "catch",
    innerType,
    catchValue: typeof catchValue === "function" ? catchValue : util_exports.constantCatch(catchValue)
  });
}
var ZodPipe = /* @__PURE__ */ $constructor("ZodPipe", (inst, def) => {
  $ZodPipe.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => pipeProcessor(inst, ctx, json, params);
  inst.in = def.in;
  inst.out = def.out;
});
function pipe(in_, out) {
  return new ZodPipe({
    type: "pipe",
    in: in_,
    out
    // ...util.normalizeParams(params),
  });
}
var ZodReadonly = /* @__PURE__ */ $constructor("ZodReadonly", (inst, def) => {
  $ZodReadonly.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => readonlyProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function readonly(innerType) {
  return new ZodReadonly({
    type: "readonly",
    innerType
  });
}
var ZodCustom = /* @__PURE__ */ $constructor("ZodCustom", (inst, def) => {
  $ZodCustom.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => customProcessor(inst, ctx, json, params);
});
function custom(fn, _params) {
  return _custom(ZodCustom, fn ?? (() => true), _params);
}
function refine(fn, _params = {}) {
  return _refine(ZodCustom, fn, _params);
}
function superRefine(fn, params) {
  return _superRefine(fn, params);
}

// src/shared/agent-session/conversation-context/agent-session-context-usage.ts
var MAX_CONTEXT_MODEL_ID_CHARS = 256;
var MAX_CONTEXT_CATEGORIES = 64;
var MAX_CONTEXT_CATEGORY_NAME_CHARS = 80;
function sameContextUsed(left, right, includeCapturedAt) {
  if (left === right) {
    return true;
  }
  if (!left || !right || left.kind !== right.kind || includeCapturedAt && left.capturedAt !== right.capturedAt) {
    return false;
  }
  if (left.kind === "unknown") {
    return true;
  }
  if (left.kind === "estimate" && right.kind === "estimate") {
    return left.usage.inputTokens === right.usage.inputTokens && left.usage.cacheCreationInputTokens === right.usage.cacheCreationInputTokens && left.usage.cacheReadInputTokens === right.usage.cacheReadInputTokens && left.usage.outputTokens === right.usage.outputTokens;
  }
  if (left.kind === "percentage" && right.kind === "percentage") {
    return left.percentage === right.percentage;
  }
  if (left.kind === "report" && right.kind === "report") {
    return left.model === right.model && left.usedTokens === right.usedTokens && left.windowTokens === right.windowTokens && left.percentage === right.percentage && left.autoCompactAtTokens === right.autoCompactAtTokens && left.categories.length === right.categories.length && left.categories.every(
      (category, index) => category.name === right.categories[index]?.name && category.tokens === right.categories[index]?.tokens && category.deferred === right.categories[index]?.deferred
    );
  }
  return false;
}
function sameAgentSessionContextUsage(left, right) {
  if (left === right) {
    return true;
  }
  if (!left || !right) {
    return false;
  }
  return left.window?.tokens === right.window?.tokens && left.window?.capturedAt === right.window?.capturedAt && sameContextUsed(left.used, right.used, true);
}

// src/shared/schema/lazy-zod-schema.ts
var lazyResolvers = /* @__PURE__ */ new WeakMap();
function lazyZodSchema(factory) {
  let materialized;
  let maskedInternals;
  const resolve = () => {
    if (materialized === void 0) {
      materialized = factory();
      const meta2 = globalRegistry.get(materialized);
      if (meta2 !== void 0) {
        globalRegistry.add(proxy, meta2);
      }
    }
    return materialized;
  };
  const internals = (schema) => {
    if (maskedInternals === void 0) {
      maskedInternals = new Proxy(schema._zod, {
        get(target, prop) {
          if (prop === "processJSONSchema") {
            return void 0;
          }
          return target[prop];
        },
        has(target, prop) {
          return prop === "processJSONSchema" ? false : Reflect.has(target, prop);
        }
      });
    }
    return maskedInternals;
  };
  const proxy = new Proxy(
    {},
    {
      get(_target, prop) {
        const schema = resolve();
        if (prop === "_zod") {
          return internals(schema);
        }
        const value = schema[prop];
        return typeof value === "function" ? value.bind(schema) : value;
      },
      has(_target, prop) {
        return Reflect.has(resolve(), prop);
      },
      ownKeys() {
        return Reflect.ownKeys(resolve());
      },
      getOwnPropertyDescriptor(_target, prop) {
        const descriptor = Reflect.getOwnPropertyDescriptor(resolve(), prop);
        return descriptor ? { ...descriptor, configurable: true } : void 0;
      },
      getPrototypeOf() {
        return Reflect.getPrototypeOf(resolve());
      }
    }
  );
  lazyResolvers.set(proxy, resolve);
  return proxy;
}

// src/shared/agent-session/conversation-context/agent-session-context-usage-schema.ts
var TokenCount = lazyZodSchema(() => number2().finite().nonnegative());
var WindowTokens = lazyZodSchema(() => number2().finite().positive());
var CapturedAt = lazyZodSchema(() => number2().finite());
var ModelId = lazyZodSchema(() => string2().min(1).max(MAX_CONTEXT_MODEL_ID_CHARS));
var TokenUsage = lazyZodSchema(
  () => object({
    inputTokens: TokenCount,
    cacheCreationInputTokens: TokenCount,
    cacheReadInputTokens: TokenCount,
    outputTokens: TokenCount
  })
);
var Used = lazyZodSchema(
  () => discriminatedUnion("kind", [
    object({
      kind: literal("report"),
      model: ModelId,
      usedTokens: TokenCount,
      windowTokens: WindowTokens,
      percentage: number2().finite(),
      autoCompactAtTokens: TokenCount.optional(),
      categories: array(
        object({
          name: string2().min(1).max(MAX_CONTEXT_CATEGORY_NAME_CHARS),
          tokens: TokenCount,
          deferred: literal(true).optional()
        })
      ).max(MAX_CONTEXT_CATEGORIES),
      capturedAt: CapturedAt
    }),
    object({ kind: literal("estimate"), usage: TokenUsage, capturedAt: CapturedAt }),
    object({
      kind: literal("percentage"),
      percentage: number2().finite().nonnegative(),
      capturedAt: CapturedAt
    }),
    object({ kind: literal("unknown"), capturedAt: CapturedAt })
  ])
);
var AgentSessionContextUsageSchema = lazyZodSchema(
  () => object({
    window: object({ tokens: WindowTokens, capturedAt: CapturedAt }).optional(),
    used: Used.optional()
  })
);

// src/shared/agent-launch/catalog/tui-agent-display-names.ts
var TUI_AGENT_DISPLAY_NAMES = {
  claude: "Claude",
  "claude-agent-teams": "Claude Agent Teams",
  codebuddy: "CodeBuddy",
  openclaude: "OpenClaude",
  codex: "Codex",
  devin: "Devin",
  ante: "Ante",
  trae: "Trae",
  muse: "Muse",
  dsh: "DeepSeek Harness",
  reasonix: "Reasonix",
  zcode: "ZCode",
  autohand: "Autohand Code",
  opencode: "OpenCode",
  opencode2: "OpenCode 2",
  "mimo-code": "MiMo Code",
  "minimax-code": "MiniMax Code",
  pi: "Pi",
  omp: "OMP",
  "prime-agent": "Prime Agent",
  qoder: "Qoder CLI",
  "qoder-cn": "Qoder CLI China",
  gemini: "Gemini",
  antigravity: "Antigravity",
  aider: "Aider",
  goose: "Goose",
  amp: "Amp",
  kilo: "Kilocode",
  kiro: "Kiro",
  crush: "Charm",
  aug: "Auggie",
  cline: "Cline",
  codebuff: "Codebuff",
  freebuff: "Freebuff",
  "command-code": "Command Code",
  continue: "Continue",
  cursor: "Cursor",
  droid: "Droid",
  kimi: "Kimi",
  "mistral-vibe": "Mistral Vibe",
  "qwen-code": "Qwen Code",
  rovo: "Rovo Dev",
  hermes: "Hermes",
  openclaw: "OpenClaw",
  copilot: "GitHub Copilot",
  grok: "Grok",
  jcode: "Jcode"
};
var ALL_TUI_AGENTS = Object.keys(TUI_AGENT_DISPLAY_NAMES);
function tuiAgentDisplayName(agent3) {
  return Object.entries(TUI_AGENT_DISPLAY_NAMES).find(([id]) => id === agent3)?.[1] ?? null;
}

// src/shared/agent-session/lifecycle/records/agent-session-turn-record.ts
function readAgentJournalTurn(body) {
  if (!body) {
    return null;
  }
  if (body.kind === "turn") {
    const { kind: _kind, ...turn } = body;
    return turn;
  }
  return body.kind === "status" ? body.turnLifecycle ?? null : null;
}

// src/shared/agent-session/conversation-context/agent-session-provider-context.ts
function isAgentSessionProviderContextBoundary(value) {
  return typeof value === "object" && value !== null && "operationId" in value && typeof value.operationId === "string" && value.operationId.length > 0 && value.operationId.length <= 512 && "afterFence" in value && typeof value.afterFence === "number" && Number.isSafeInteger(value.afterFence) && value.afterFence >= 0 && "clearedAt" in value && typeof value.clearedAt === "number" && Number.isSafeInteger(value.clearedAt) && value.clearedAt >= 0;
}

// src/shared/agent-session/conversation-context/agent-session-context-clear.ts
function isAgentSessionContextClear(body) {
  return body?.kind === "status" && isAgentSessionProviderContextBoundary(body.contextClear);
}
function latestAgentSessionContextClearSequence(items) {
  let sequence = 0;
  for (const item of items) {
    if (item.sequence > sequence && isAgentSessionContextClear(item.body)) {
      sequence = item.sequence;
    }
  }
  return sequence;
}
function agentSessionHasOlderTranscript(items, hasOlder) {
  return hasOlder && !items.some((item) => isAgentSessionContextClear(item.body));
}
function agentSessionCurrentContextRows(items, submissions = [], minimumSequence = 0) {
  const sequence = Math.max(minimumSequence, latestAgentSessionContextClearSequence(items));
  return sequence > 0 ? {
    items: items.filter((item) => item.sequence > sequence),
    submissions: submissions.filter(
      (submission) => (submission.acceptedSequence ?? 0) > sequence
    ),
    sequence
  } : { items, submissions, sequence };
}

// src/shared/agent-session/view/live-read/structured-agent-session-history-retention.ts
function trimStructuredAgentSessionHistory(state, ownLimit = MAX_RETAINED_OWN_ITEMS) {
  const items = trimRetainedItems(
    state.items,
    Math.min(ownLimit, MAX_RETAINED_OWN_ITEMS),
    Math.min(4 * ownLimit, MAX_RETAINED_ITEMS)
  );
  if (items === state.items && state.retainedOwnItemLimit === MAX_RETAINED_OWN_ITEMS && state.retainedItemCap === MAX_RETAINED_ITEMS) {
    return state;
  }
  const lostTurnRow = state.items.slice(0, state.items.length - items.length).some((item) => readAgentJournalTurn(item.body) !== null);
  return {
    ...state,
    items,
    retainedOwnItemLimit: MAX_RETAINED_OWN_ITEMS,
    retainedItemCap: MAX_RETAINED_ITEMS,
    submissions: mergeSubmissions(state.submissions, [], items),
    hasOlder: agentSessionHasOlderTranscript(items, state.hasOlder || items !== state.items),
    ...lostTurnRow ? { unloadedTurnRevisions: (state.unloadedTurnRevisions ?? 0) + 1 } : {}
  };
}

// src/shared/agent-session/journal/agent-session-journal-position.ts
function agentJournalItemPosition(item) {
  return { sequence: item.sequence, index: item.sequenceIndex ?? 0 };
}
function compareAgentJournalPositions(a, b) {
  return a.sequence - b.sequence || a.index - b.index;
}
function compareAgentJournalItems(a, b) {
  return a.sequence - b.sequence || (a.sequenceIndex ?? 0) - (b.sequenceIndex ?? 0);
}

// src/shared/native-chat/native-chat-types.ts
function isSubagentGroupBlock(block) {
  return block.type === "subagent-group";
}
function isSubagentBlock(block) {
  return block.type === "subagent";
}

// src/shared/native-chat/transcript/subagents/native-chat-subagent-items.ts
function subagentEntryOf(block, label = block.label) {
  return {
    id: block.id,
    label,
    state: block.state,
    ...block.tokens !== void 0 ? { tokens: block.tokens } : {},
    ...block.startedAt !== void 0 ? { startedAt: block.startedAt } : {},
    ...block.settledAt !== void 0 ? { settledAt: block.settledAt } : {},
    ...block.earlierRunsMs !== void 0 ? { earlierRunsMs: block.earlierRunsMs } : {},
    ...block.agentType !== void 0 ? { agentType: block.agentType } : {},
    ...block.model !== void 0 ? { model: block.model } : {},
    ...block.effort !== void 0 ? { effort: block.effort } : {},
    ...block.operation !== void 0 ? { operation: block.operation } : {},
    ...block.lastMessage !== void 0 ? { lastMessage: block.lastMessage } : {}
  };
}
function namedSubagents(block) {
  if (isSubagentGroupBlock(block)) {
    return block.agents;
  }
  return isSubagentBlock(block) ? [subagentEntryOf(block)] : [];
}

// src/shared/agent-session/view/structured-agent-session-subagent-roster.ts
var NO_STRUCTURED_AGENT_SUBAGENT_ROSTER = /* @__PURE__ */ new Map();
var MAX_ROSTER_AGENTS = 512;
function foldStructuredAgentSubagentRoster(roster, items, removedItemIds = [], pageEntries = []) {
  const draft = { next: null };
  const writable = () => draft.next ??= new Map(roster);
  if (removedItemIds.length > 0) {
    const removed = new Set(removedItemIds);
    for (const [agentId, named] of roster) {
      if (removed.has(named.rosterItemId)) {
        writable().delete(agentId);
      }
    }
  }
  for (const item of items) {
    const named = rosterAgentIds(item);
    if (named === null) {
      continue;
    }
    for (const [agentId, held] of draft.next ?? roster) {
      if (held.rosterItemId === item.itemId && item.revision > held.rosterRevision && !named.has(agentId)) {
        writable().delete(agentId);
      }
    }
  }
  const take = (candidate) => {
    const held = (draft.next ?? roster).get(candidate.entry.id);
    const order2 = held ? compareAgentJournalPositions(candidate.rosterPosition, held.rosterPosition) : -1;
    if (order2 < 0 || held?.rosterItemId === candidate.rosterItemId && candidate.rosterRevision > held.rosterRevision) {
      writable().set(candidate.entry.id, candidate);
    }
  };
  for (const named of pageEntries) {
    take({
      entry: named.entry,
      rosterItemId: named.itemId,
      rosterPosition: agentJournalItemPosition(named),
      rosterRevision: named.revision
    });
  }
  for (const item of items) {
    if (!isRootAgentJournalItem(item) || item.body.kind !== "message") {
      continue;
    }
    for (const entry of item.body.blocks.flatMap(namedSubagents)) {
      take({
        entry,
        rosterItemId: item.itemId,
        rosterPosition: agentJournalItemPosition(item),
        rosterRevision: item.revision
      });
    }
  }
  const next = draft.next;
  if (next === null) {
    return roster;
  }
  if (next.size > MAX_ROSTER_AGENTS) {
    const newest = [...next].sort(
      ([, a], [, b]) => compareAgentJournalPositions(b.rosterPosition, a.rosterPosition)
    );
    return new Map(newest.slice(0, MAX_ROSTER_AGENTS));
  }
  return next;
}
function rosterAgentIds(item) {
  if (!isRootAgentJournalItem(item) || item.body.kind !== "message") {
    return null;
  }
  const named = item.body.blocks.flatMap(namedSubagents);
  return named.length === 0 ? null : new Set(named.map((agent3) => agent3.id));
}
function foldStructuredAgentSubagentRosterPage(roster, page) {
  return foldStructuredAgentSubagentRoster(
    roster ?? NO_STRUCTURED_AGENT_SUBAGENT_ROSTER,
    page.items,
    page.removedItemIds,
    page.subagentRoster
  );
}

// src/shared/agent-session/view/revised-in-place-lists.ts
var revisions = /* @__PURE__ */ new WeakMap();
function noteRevisedInPlace(next, from, at) {
  if (next !== from && next.length === from.length) {
    revisions.set(next, { from: new WeakRef(from), at });
  }
}

// src/shared/agent-session/view/structured-agent-session-streamed-text-rows.ts
var textOnlyBases = /* @__PURE__ */ new WeakMap();
function rowBesideBlocks(item) {
  const { body } = item;
  if (body.kind !== "message" || body.role !== "assistant" && body.role !== "reasoning") {
    return null;
  }
  const { revision: _revision, body: _body, ...row } = item;
  const { blocks: _blocks, ...message } = body;
  return JSON.stringify({ row, message });
}
function onlyStreamedTextChanged(prior, next) {
  const before = rowBesideBlocks(prior);
  if (before === null || before !== rowBesideBlocks(next)) {
    return false;
  }
  const priorBlocks = prior.body.kind === "message" ? prior.body.blocks : [];
  const nextBlocks = next.body.kind === "message" ? next.body.blocks : [];
  return priorBlocks.length === nextBlocks.length && priorBlocks.every((block, index) => {
    const other = nextBlocks[index];
    if (block === other) {
      return true;
    }
    if (block.type === "text" && other.type === "text") {
      const { text: _before, ...kept } = block;
      const { text: _after, ...next2 } = other;
      return JSON.stringify(kept) === JSON.stringify(next2);
    }
    return JSON.stringify(block) === JSON.stringify(other);
  });
}
function noteStreamedTextRevision(next, base) {
  textOnlyBases.set(next, textOnlyBases.get(base) ?? base);
}

// src/shared/agent-session/background-tasks/agent-session-background-task-wire.ts
function backgroundTaskFieldsEqual(left, right) {
  return left.id === right.id && left.kind === right.kind && left.description === right.description && left.name === right.name && left.state === right.state && left.startedAt === right.startedAt && left.totalTokens === right.totalTokens && left.stoppable === right.stoppable;
}
function agentSessionBackgroundTasksEqual(left, right) {
  if (left === right) {
    return true;
  }
  if (!left || !right || left.length !== right.length) {
    return false;
  }
  return left.every((task, index) => backgroundTaskFieldsEqual(task, right[index]));
}

// src/shared/agent-status/child-work/agent-status-child-work-view-wire.ts
var KINDS = ["agent", "workflow", "command", "monitor", "unknown"];
var STATES = [
  "working",
  "monitoring",
  "waiting",
  "blocked",
  "done",
  "idle",
  "unverifiable"
];
var OUTCOMES = ["succeeded", "failed", "cancelled", "unknown"];
var BASES = ["open", "reported"];
var MEMBERSHIPS = ["live", "settled"];
function arm(arms, value) {
  return arms.find((candidate) => candidate === value);
}
function text(value) {
  return typeof value === "string" && value.length > 0 ? value : void 0;
}
function clock(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : void 0;
}
function record2(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : null;
}
function decodeOperation(value, observedAt) {
  const operation = record2(value);
  const toolName = text(operation?.toolName);
  if (!operation || !toolName) {
    return void 0;
  }
  const input2 = text(operation.input);
  return {
    toolName,
    ...input2 ? { input: input2 } : {},
    // Only `open` promises an end edge; an arm this build does not know promises nothing.
    basis: arm(BASES, operation.basis) ?? "reported",
    observedAt: clock(operation.observedAt) ?? observedAt
  };
}
function decodeView(value) {
  const view = record2(value);
  const invocation = record2(view?.invocation);
  const id = text(view?.id);
  const firstObservedAt = clock(view?.firstObservedAt);
  const observedAt = clock(view?.observedAt);
  const invocationId = text(invocation?.invocationId);
  const generation = clock(invocation?.generation);
  if (!view || !id || firstObservedAt === void 0 || observedAt === void 0 || !invocationId || generation === void 0) {
    return null;
  }
  const membership = arm(MEMBERSHIPS, view.membership);
  const settled = membership === "settled";
  const state = membership ? arm(STATES, view.state) ?? "unverifiable" : "unverifiable";
  const operation = settled ? void 0 : decodeOperation(view.operation, observedAt);
  const settledAt = settled ? clock(view.settledAt) ?? observedAt : void 0;
  const providerId = text(view.providerId);
  const name = text(view.name);
  const description = text(view.description);
  const agentType = text(view.agentType);
  const model = text(view.model);
  const effort = text(view.effort);
  const lastMessage = text(view.lastMessage);
  const parentChildWorkId = text(view.parentChildWorkId);
  const totalTokens = clock(view.totalTokens);
  return {
    id,
    ...providerId ? { providerId } : {},
    ...name ? { name } : {},
    ...description ? { description } : {},
    ...agentType ? { agentType } : {},
    ...model ? { model } : {},
    ...effort ? { effort } : {},
    ...lastMessage ? { lastMessage } : {},
    ...parentChildWorkId ? { parentChildWorkId } : {},
    kind: arm(KINDS, view.kind) ?? "unknown",
    state: settled ? "done" : state,
    membership: membership ?? "live",
    ...settled ? { outcome: arm(OUTCOMES, view.outcome) ?? "unknown" } : {},
    ...operation ? { operation } : {},
    firstObservedAt,
    observedAt,
    ...settledAt !== void 0 ? { settledAt } : {},
    ...totalTokens !== void 0 ? { totalTokens } : {},
    // Withholding a stop is a degrade; offering one the host cannot honour is not.
    stoppable: view.stoppable === true,
    invocation: { invocationId, generation }
  };
}
function decodeAgentChildWorkViews(value) {
  if (!Array.isArray(value)) {
    return void 0;
  }
  return value.flatMap((entry) => {
    const view = decodeView(entry);
    return view ? [view] : [];
  });
}
function operationsEqual(a, b, clockToleranceMs) {
  if (!a || !b) {
    return a === b;
  }
  return a.toolName === b.toolName && a.input === b.input && a.basis === b.basis && Math.abs(a.observedAt - b.observedAt) <= clockToleranceMs;
}
function viewsEqual(a, b, clockToleranceMs) {
  return a.id === b.id && a.providerId === b.providerId && a.kind === b.kind && a.name === b.name && a.description === b.description && a.agentType === b.agentType && a.model === b.model && a.effort === b.effort && a.state === b.state && a.membership === b.membership && a.outcome === b.outcome && operationsEqual(a.operation, b.operation, clockToleranceMs) && a.lastMessage === b.lastMessage && a.parentChildWorkId === b.parentChildWorkId && a.firstObservedAt === b.firstObservedAt && Math.abs(a.observedAt - b.observedAt) <= clockToleranceMs && a.settledAt === b.settledAt && a.totalTokens === b.totalTokens && a.stoppable === b.stoppable && a.invocation.invocationId === b.invocation.invocationId && a.invocation.generation === b.invocation.generation;
}
function agentChildWorkViewsEqual(a, b, clockToleranceMs = 0) {
  if (a === b) {
    return true;
  }
  if (!a || !b || a.length !== b.length) {
    return false;
  }
  return a.every((view, index) => viewsEqual(view, b[index], clockToleranceMs));
}

// src/shared/agent-session/background-tasks/agent-session-background-task-state-equality.ts
function backgroundTaskStatesEqual(left, right) {
  if (left === right) {
    return true;
  }
  if (!left || !right || left.state !== right.state || left.supportsTaskStop !== right.supportsTaskStop || left.supportsStopAll !== right.supportsStopAll || left.incomplete !== right.incomplete || left.workerDock?.revision !== right.workerDock?.revision || left.workerDock?.open !== right.workerDock?.open) {
    return false;
  }
  return agentSessionBackgroundTasksEqual(left.tasks, right.tasks) && agentSessionBackgroundTasksEqual(left.settledTasks, right.settledTasks) && agentChildWorkViewsEqual(left.children, right.children);
}

// src/shared/agent-session/background-tasks/agent-session-background-task-state-admission.ts
function admitAgentSessionBackgroundTaskState(next, previous) {
  if (!next) {
    return next;
  }
  const { children: raw, commandDetailsAvailable: _credit, ...rest } = next;
  const children = decodeAgentChildWorkViews(raw);
  const decoded = { ...rest, ...children ? { children } : {} };
  return previous && backgroundTaskStatesEqual(decoded, previous) ? previous : decoded;
}

// src/shared/agent-session/view/structured-agent-session-history-state.ts
function hostClockField(hostNow, receivedAt, previous) {
  const hostClock = hostNow !== void 0 ? { hostNow, receivedAt } : previous;
  return hostClock ? { hostClock } : {};
}
function replacePage(page, fence, backgroundTasks, activity) {
  return {
    epoch: page.epoch,
    cursor: page.liveCursor ?? page.window.nextCursor,
    fence,
    items: [...page.items].sort(compareAgentJournalItems),
    submissions: page.submissions,
    retainedOwnItemLimit: Math.max(MAX_RETAINED_OWN_ITEMS, ownItemCount(page.items)),
    retainedItemCap: Math.max(MAX_RETAINED_ITEMS, page.items.length),
    hasOlder: agentSessionHasOlderTranscript(page.items, page.hasOlder),
    status: "ready",
    subagentRoster: foldStructuredAgentSubagentRosterPage(void 0, page),
    activity: activity ?? null,
    ...page.latestTurn !== void 0 ? { latestTurn: page.latestTurn } : {},
    ...page.actionablePromptIds !== void 0 ? { actionablePromptIds: page.actionablePromptIds } : {},
    ...page.working !== void 0 ? { working: page.working } : {},
    ...backgroundTasks !== void 0 ? { backgroundTasks } : page.backgroundTasks !== void 0 ? {
      backgroundTasks: admitAgentSessionBackgroundTaskState(page.backgroundTasks)
    } : {}
  };
}
function mergeItems(current, incoming, removedIds) {
  const upserted = removedIds.length === 0 ? upsertItems(current, incoming) : null;
  if (upserted) {
    return upserted;
  }
  const removed = new Set(removedIds);
  const byId = new Map(
    current.filter((item) => !removed.has(item.itemId)).map((item) => [item.itemId, item])
  );
  for (const item of incoming) {
    const prior = byId.get(item.itemId);
    if (!prior || item.revision >= prior.revision) {
      byId.set(item.itemId, item);
    }
  }
  return [...byId.values()].sort(compareAgentJournalItems);
}
function mergeLiveItems(current, incoming, removedIds) {
  const inPlace = removedIds.length === 0 ? replaceItemsInPlace(current, incoming) : null;
  return inPlace ? { items: inPlace, rescan: false } : { items: mergeItems(current, incoming, removedIds), rescan: true };
}
function replaceItemsInPlace(current, incoming) {
  let next = null;
  let textOnly = true;
  const at = [];
  for (const item of incoming) {
    const index = rowIndexAt(current, item);
    const prior = current[index];
    if (!prior || isRootAgentJournalItem(prior) !== isRootAgentJournalItem(item)) {
      return null;
    }
    if (item.revision >= prior.revision) {
      textOnly &&= onlyStreamedTextChanged(prior, item);
      next ??= current.slice();
      next[index] = item;
      at.push(index);
    }
  }
  if (next) {
    noteRevisedInPlace(next, current, at);
  }
  if (next && textOnly) {
    noteStreamedTextRevision(next, current);
  }
  return next ?? current;
}
function rowIndexAt(rows, item) {
  let low = 0;
  let high = rows.length - 1;
  while (low <= high) {
    const middle = low + high >>> 1;
    const order2 = compareAgentJournalItems(rows[middle], item);
    if (order2 === 0) {
      return rows[middle].itemId === item.itemId ? middle : -1;
    }
    if (order2 < 0) {
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return -1;
}
function upsertItems(current, incoming) {
  if (incoming.length === 0) {
    return current;
  }
  const rowOf = new Map(incoming.map((item) => [item.itemId, -1]));
  const next = [];
  for (const row of current) {
    if (rowOf.has(row.itemId)) {
      rowOf.set(row.itemId, next.length);
    }
    next.push(row);
  }
  let changed = false;
  for (const item of incoming) {
    const index = rowOf.get(item.itemId);
    const prior = next[index];
    if (prior && item.revision < prior.revision) {
      continue;
    }
    const tail = next.at(-1);
    if (prior ? compareAgentJournalItems(prior, item) !== 0 : tail && compareAgentJournalItems(tail, item) >= 0) {
      return null;
    }
    if (prior) {
      next[index] = item;
    } else {
      rowOf.set(item.itemId, next.push(item) - 1);
    }
    changed = true;
  }
  return changed ? next : current;
}
function liveItemsWithinWindow(state, incoming) {
  const head = state.items[0];
  if (!head || !state.hasOlder) {
    return incoming;
  }
  return incoming.filter((item) => item.sequence >= head.sequence);
}
function hasOlderAfterMerge(items, incoming, trimmed, hadOlder) {
  return hadOlder && !incoming.some((item) => isAgentSessionContextClear(item.body)) ? true : agentSessionHasOlderTranscript(items, trimmed || hadOlder);
}

// src/shared/agent-session/requests/agent-session-current-requests-capability.ts
var AGENT_SESSION_CURRENT_REQUESTS_CLIENT_CAPABILITY = "agent-session.current-requests.v1";

// src/shared/agent-session/requests/agent-session-current-requests.ts
function currentRequestsState(state) {
  return {
    currentRequests: state.currentRequests,
    requestMarker: state.requestMarker,
    requestAuthority: state.requestAuthority
  };
}
var isSupportedMarker = (marker) => marker?.contract === AGENT_SESSION_CURRENT_REQUESTS_CLIENT_CAPABILITY;
function awaitingCurrentRequestsAuthority(state) {
  return state.requestMarker !== void 0 && state.requestAuthority === void 0;
}
function currentRequestsRetained(state) {
  return awaitingCurrentRequestsAuthority(state) && state.currentRequests === void 0;
}
function currentRequestsRetainable(state) {
  const actionable = state.actionablePromptIds;
  if (!actionable || actionable.length === 0) {
    return false;
  }
  const shown = selectAgentSessionCurrentRequests({ items: state.items }).filter(
    (item) => actionable.includes(item.itemId)
  );
  return shown.length > 0 && shown.every(
    (item) => item.shortened !== true && (item.body.kind !== "approval" || item.body.subject === void 0 || item.body.subject.kind === "plan")
  );
}
function withCurrentRequestsRetention(state) {
  return currentRequestsRetained(state) && !currentRequestsRetainable(state) ? { ...state, currentRequests: [] } : state;
}
function applyCurrentRequestsMarker(state, marker, retainHistory = false) {
  if (!isSupportedMarker(marker)) {
    return currentRequestsState(state);
  }
  const prior = state.requestMarker ?? state.requestAuthority;
  if (prior?.publisher === marker.publisher && marker.revision <= prior.revision) {
    return currentRequestsState(state);
  }
  if (!prior && retainHistory && state.currentRequests === void 0) {
    return { currentRequests: void 0, requestAuthority: void 0, requestMarker: marker };
  }
  const sameOwner = prior?.publisher === marker.publisher && prior.owner === marker.owner && prior.epoch === marker.epoch && prior.sessionId === marker.sessionId;
  return {
    currentRequests: sameOwner ? state.currentRequests : [],
    requestAuthority: sameOwner ? state.requestAuthority : void 0,
    requestMarker: marker
  };
}
function currentRequestsAfterEvent(state, event, opensSubscription) {
  const epoch = event.type === "batch" ? event.batch.cursor.epoch : event.page.epoch;
  const candidate = event.currentRequests;
  const marker = candidate && isSupportedMarker(candidate) && candidate.sessionId === event.sessionId && candidate.epoch === epoch ? candidate : void 0;
  if (marker) {
    const sameJournal = state.epoch !== null && state.epoch === epoch && state.fence !== null && event.fence !== void 0 && event.fence === state.fence;
    return applyCurrentRequestsMarker(
      state,
      marker,
      sameJournal && currentRequestsRetainable(state)
    );
  }
  if (opensSubscription) {
    return currentRequestsState({});
  }
  if (state.requestMarker && (epoch !== state.epoch || event.fence !== void 0 && event.fence !== state.fence)) {
    return { currentRequests: [], requestMarker: void 0, requestAuthority: void 0 };
  }
  return currentRequestsState(state);
}
function currentRequestsAfterAction(state, action) {
  const { marker } = action;
  if (action.type === "requests-marker") {
    return isSupportedMarker(marker) && marker.epoch === state.epoch ? applyCurrentRequestsMarker(state, marker) : void 0;
  }
  if (marker.version !== state.requestMarker?.version) {
    return void 0;
  }
  if (action.type === "requests-complete") {
    return marker.epoch === state.epoch ? { ...currentRequestsState(state), currentRequests: action.items, requestAuthority: marker } : void 0;
  }
  return currentRequestsRetained(state) ? { ...currentRequestsState(state), currentRequests: [] } : void 0;
}
function selectAgentSessionCurrentRequests(state) {
  return (state.currentRequests ?? agentSessionCurrentContextRows(state.items).items).filter(
    (item) => (item.body.kind === "approval" || item.body.kind === "question") && item.body.resolution.state === "pending"
  );
}

// src/shared/agent-session/journal/agent-session-journal-types.ts
var AGENT_JOURNAL_PROMPT_INTENTS = [
  "allow_once",
  "allow_always",
  "reject_once",
  "reject_always"
];

// src/shared/agent-session/view/structured-agent-session-live-turn.ts
function latestTurnAfterStructuredAgentSessionBatch(previous, event) {
  const { items, removedItemIds, submissions } = event.batch;
  const carriesRows = items.length > 0 || removedItemIds.length > 0 || submissions.length > 0;
  const next = carriesRows || event.latestTurn !== void 0 ? event.latestTurn : previous;
  return previous && next && JSON.stringify(previous) === JSON.stringify(next) ? previous : next;
}
function actionablePromptIdsAfterStructuredAgentSessionBatch(previous, event) {
  const { items, removedItemIds, submissions } = event.batch;
  const carriesRows = items.length > 0 || removedItemIds.length > 0 || submissions.length > 0;
  const next = carriesRows || event.actionablePromptIds !== void 0 ? event.actionablePromptIds : previous;
  return previous && next && previous.join("\n") === next.join("\n") ? previous : next;
}
function hostWorkingAfterStructuredAgentSessionBatch(previous, event) {
  const { items, removedItemIds, submissions } = event.batch;
  const carriesRows = items.length > 0 || removedItemIds.length > 0 || submissions.length > 0;
  return carriesRows || event.working !== void 0 ? event.working : previous;
}
function restatesStructuredAgentSessionHostWork(event, state) {
  return (event.latestTurn === void 0 || JSON.stringify(event.latestTurn) === JSON.stringify(state.latestTurn)) && (event.actionablePromptIds === void 0 || event.actionablePromptIds.join("\n") === state.actionablePromptIds?.join("\n")) && (event.working === void 0 || event.working === state.working);
}
function isActionableStructuredAgentSessionPrompt(itemId, actionablePromptIds) {
  return actionablePromptIds === void 0 || actionablePromptIds.includes(itemId);
}

// src/shared/agent-session/view/live-read/structured-agent-session-batch-admission.ts
function admitsAgentSessionBatch(state, cursor) {
  return state.epoch === cursor.epoch && !(state.cursor && cursor.sequence < state.cursor.sequence);
}
function liveContextUsageAfterBatch(event, current, opensSubscription = false) {
  if (event.contextUsage !== void 0) {
    return event.contextUsage;
  }
  if (opensSubscription) {
    return null;
  }
  return event.batch.items.some((item) => isAgentSessionContextClear(item.body)) ? null : current;
}
function liveContextUsageAfterSnapshot(state, event, opensSubscription = false) {
  if (event.type !== "snapshot" || opensSubscription || state.epoch === null || event.page.epoch !== state.epoch || !state.liveContextUsage) {
    return void 0;
  }
  const appliedSeq = state.cursor?.sequence ?? 0;
  const cleared = event.page.items.some(
    (item) => item.sequence > appliedSeq && isAgentSessionContextClear(item.body)
  );
  return cleared ? null : state.liveContextUsage;
}
function sameAgentSessionTurnActivity(left, right) {
  if (left?.turnId !== right?.turnId || left?.text !== right?.text) {
    return false;
  }
  const leftRetry = left?.retry;
  const rightRetry = right?.retry;
  if (leftRetry === rightRetry) {
    return true;
  }
  return leftRetry?.kind === rightRetry?.kind && leftRetry?.attempt === rightRetry?.attempt && leftRetry?.maxAttempts === rightRetry?.maxAttempts && leftRetry?.retryAt === rightRetry?.retryAt && leftRetry?.rawMessage === rightRetry?.rawMessage;
}
function isNoopAgentSessionBatch(input2) {
  const { state, event } = input2;
  return event.batch.cursor.sequence === state.cursor?.sequence && input2.journalUnchanged && input2.subagentRoster === (state.subagentRoster ?? NO_STRUCTURED_AGENT_SUBAGENT_ROSTER) && (event.fence === void 0 || event.fence === state.fence) && (event.commands === void 0 || event.commands === state.commands) && (event.queuedMessages === void 0 || event.queuedMessages === state.queuedMessages) && (event.queuePause === void 0 || event.queuePause === state.queuePause) && (event.nextQueuedMessageId === void 0 || event.nextQueuedMessageId === state.nextQueuedMessageId) && backgroundTaskStatesEqual(input2.backgroundTasks, state.backgroundTasks) && restatesStructuredAgentSessionHostWork(event, state) && sameAgentSessionTurnActivity(input2.activity, state.activity) && input2.promptSuggestion?.id === state.promptSuggestion?.id && sameAgentSessionContextUsage(input2.liveContextUsage, state.liveContextUsage) && state.status === "ready" && state.error === void 0 && input2.requests.currentRequests === state.currentRequests && input2.requests.requestMarker === state.requestMarker && input2.requests.requestAuthority === state.requestAuthority;
}

// src/shared/agent-session/requests/structured-agent-session-queue-publication-field.ts
function queuePublicationField(...claims) {
  for (const claim2 of claims) {
    if (claim2.queuedMessages !== void 0) {
      return {
        queuedMessages: claim2.queuedMessages,
        queuePause: claim2.queuePause ?? null,
        nextQueuedMessageId: claim2.nextQueuedMessageId ?? null
      };
    }
  }
  return {};
}

// src/shared/collections/structural-value-equality.ts
var STRICT_OWN_KEYS = {
  sameValueLeaves: false,
  absentKeyEqualsUndefined: false
};
function isPlainRecord(value) {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
function valuesEqual(a, b, policy) {
  if (policy.sameValueLeaves ? Object.is(a, b) : a === b) {
    return true;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    for (let index = 0; index < a.length; index++) {
      if (!valuesEqual(a[index], b[index], policy)) {
        return false;
      }
    }
    return true;
  }
  if (!isPlainRecord(a) || !isPlainRecord(b)) {
    return false;
  }
  if (policy.absentKeyEqualsUndefined) {
    for (const key in a) {
      if (Object.hasOwn(a, key) && !valuesEqual(a[key], b[key], policy)) {
        return false;
      }
    }
    for (const key in b) {
      if (Object.hasOwn(b, key) && !Object.hasOwn(a, key) && b[key] !== void 0) {
        return false;
      }
    }
    return true;
  }
  let aKeyCount = 0;
  for (const key in a) {
    if (!Object.hasOwn(a, key)) {
      continue;
    }
    aKeyCount += 1;
    if (!Object.hasOwn(b, key) || !valuesEqual(a[key], b[key], policy)) {
      return false;
    }
  }
  let bKeyCount = 0;
  for (const key in b) {
    if (Object.hasOwn(b, key)) {
      bKeyCount += 1;
    }
  }
  return aKeyCount === bKeyCount;
}
function structuralValuesEqual(a, b) {
  return valuesEqual(a, b, STRICT_OWN_KEYS);
}

// src/shared/agent-session/view/live-read/retain-queued-mail-blocks.ts
function queuePublicationRetainingMail(previous, ...claims) {
  const queue = queuePublicationField(...claims);
  const next = queue.queuedMessages;
  if (!previous?.length || !next?.length || previous === next) {
    return queue;
  }
  const blocksById = /* @__PURE__ */ new Map();
  for (const { messageId, body } of previous) {
    if (body.from?.orchestration?.message === "mail-notice") {
      blocksById.set(messageId, body.blocks);
    }
  }
  if (blocksById.size === 0) {
    return queue;
  }
  return {
    ...queue,
    queuedMessages: next.map((message) => {
      const blocks = blocksById.get(message.messageId);
      return blocks && blocks !== message.body.blocks && structuralValuesEqual(blocks, message.body.blocks) ? { ...message, body: { ...message.body, blocks } } : message;
    })
  };
}

// src/shared/agent-session/view/live-read/structured-agent-session-reducer.ts
var EMPTY_STRUCTURED_AGENT_SESSION = {
  epoch: null,
  cursor: null,
  fence: null,
  items: [],
  submissions: [],
  retainedOwnItemLimit: MAX_RETAINED_OWN_ITEMS,
  retainedItemCap: MAX_RETAINED_ITEMS,
  hasOlder: false,
  status: "idle"
};
function reduceStructuredAgentSession(state, action, receivedAt = Date.now()) {
  if (action.type === "trim-history") {
    return withCurrentRequestsRetention(trimStructuredAgentSessionHistory(state, action.ownLimit));
  }
  if (action.type === "requests-marker" || action.type === "requests-complete" || action.type === "requests-failed") {
    const requests2 = currentRequestsAfterAction(state, action);
    return requests2 ? { ...state, ...requests2 } : state;
  }
  if (action.type === "loading") {
    return { ...state, status: "loading", error: void 0, readRefusal: void 0 };
  }
  if (action.type === "error") {
    return { ...state, status: "error", error: action.message, readRefusal: action.refusal };
  }
  if (action.type === "history-page") {
    return withCurrentRequestsRetention({
      ...replacePage(action.page, action.page.fence ?? null, state.backgroundTasks, state.activity),
      ...currentRequestsState(state),
      promptSuggestion: state.promptSuggestion,
      liveContextUsage: state.liveContextUsage,
      commands: state.commands,
      // Live subscription state stays authoritative over a possibly stale history answer.
      ...queuePublicationRetainingMail(state.queuedMessages, state, action.page),
      ...hostClockField(action.page.hostNow, receivedAt, state.hostClock)
    });
  }
  if (action.type === "older-page") {
    const requested = action.requestedCursor;
    if (state.epoch !== requested.epoch || action.page.epoch !== requested.epoch) {
      return state;
    }
    const head = state.items[0];
    if (head && head.sequence > requested.sequence) {
      return state;
    }
    const items2 = mergeItems(state.items, action.page.items, action.page.removedItemIds);
    return withCurrentRequestsRetention({
      ...state,
      items: items2,
      retainedOwnItemLimit: Math.max(state.retainedOwnItemLimit, ownItemCount(items2)),
      retainedItemCap: Math.max(state.retainedItemCap, items2.length),
      subagentRoster: foldStructuredAgentSubagentRosterPage(state.subagentRoster, action.page),
      submissions: mergeSubmissions(state.submissions, action.page.submissions, items2),
      hasOlder: agentSessionHasOlderTranscript(items2, action.page.hasOlder),
      ...hostClockField(action.page.hostNow, receivedAt, state.hostClock)
    });
  }
  const event = action.event;
  if (event.type === "end") {
    return state;
  }
  if (event.type === "snapshot" || event.type === "reset") {
    const requests2 = currentRequestsAfterEvent(state, event, true);
    const liveContextUsage2 = liveContextUsageAfterSnapshot(state, event, action.opensSubscription);
    return withCurrentRequestsRetention({
      ...replacePage(
        event.page,
        event.fence,
        admitAgentSessionBackgroundTaskState(event.backgroundTasks),
        event.activity
      ),
      ...requests2,
      status: "ready",
      commands: event.commands,
      promptSuggestion: state.promptSuggestion,
      ...liveContextUsage2 !== void 0 ? { liveContextUsage: liveContextUsage2 } : {},
      ...queuePublicationRetainingMail(state.queuedMessages, event, event.page, state),
      ...hostClockField(event.hostNow, receivedAt, state.hostClock)
    });
  }
  if (!admitsAgentSessionBatch(state, event.batch.cursor)) {
    return state;
  }
  const opens = action.opensSubscription === true;
  const requests = currentRequestsAfterEvent(state, event, opens);
  const backgroundTasks = event.backgroundTasks !== void 0 ? admitAgentSessionBackgroundTaskState(event.backgroundTasks, state.backgroundTasks) : opens ? void 0 : state.backgroundTasks;
  const activity = event.activity !== void 0 ? event.activity : state.activity;
  const promptSuggestion = event.promptSuggestion !== void 0 ? event.promptSuggestion : state.promptSuggestion;
  const liveContextUsage = liveContextUsageAfterBatch(event, state.liveContextUsage, opens);
  const liveItems = liveItemsWithinWindow(state, event.batch.items);
  const subagentRoster = foldStructuredAgentSubagentRoster(
    state.subagentRoster ?? NO_STRUCTURED_AGENT_SUBAGENT_ROSTER,
    event.batch.items,
    event.batch.removedItemIds
  );
  const journalUnchanged = liveItems.length === 0 && event.batch.removedItemIds.length === 0 && event.batch.submissions.length === 0;
  if (isNoopAgentSessionBatch({
    state,
    event,
    journalUnchanged,
    subagentRoster,
    backgroundTasks,
    activity,
    promptSuggestion,
    liveContextUsage,
    requests
  })) {
    return state;
  }
  const { items: merged, rescan } = journalUnchanged ? { items: state.items, rescan: false } : mergeLiveItems(state.items, liveItems, event.batch.removedItemIds);
  const items = !rescan ? merged : trimRetainedItems(
    merged,
    state.retainedOwnItemLimit,
    state.retainedItemCap,
    LIVE_TRIM_SLACK_OWN_ITEMS
  );
  const outsideWindow = [
    ...liveItems.length < event.batch.items.length ? event.batch.items.filter((item) => !liveItems.includes(item)) : [],
    ...merged.slice(0, merged.length - items.length)
  ];
  const lostTurnRow = outsideWindow.some((item) => readAgentJournalTurn(item.body) !== null);
  return withCurrentRequestsRetention({
    ...state,
    ...requests,
    cursor: event.batch.cursor,
    fence: event.fence ?? state.fence,
    items,
    subagentRoster,
    hasOlder: hasOlderAfterMerge(items, liveItems, items.length < merged.length, state.hasOlder),
    submissions: event.batch.submissions.length === 0 && event.batch.removedItemIds.length === 0 ? state.submissions : mergeSubmissions(state.submissions, event.batch.submissions, items),
    status: "ready",
    error: void 0,
    readRefusal: void 0,
    commands: event.commands !== void 0 ? event.commands : state.commands,
    latestTurn: latestTurnAfterStructuredAgentSessionBatch(state.latestTurn, event),
    actionablePromptIds: actionablePromptIdsAfterStructuredAgentSessionBatch(
      state.actionablePromptIds,
      event
    ),
    working: hostWorkingAfterStructuredAgentSessionBatch(state.working, event),
    ...queuePublicationRetainingMail(state.queuedMessages, event, state),
    backgroundTasks,
    ...activity !== void 0 ? { activity } : {},
    ...promptSuggestion !== void 0 ? { promptSuggestion } : {},
    ...liveContextUsage !== void 0 ? { liveContextUsage } : {},
    ...lostTurnRow ? { unloadedTurnRevisions: (state.unloadedTurnRevisions ?? 0) + 1 } : {},
    ...hostClockField(event.hostNow, receivedAt, state.hostClock)
  });
}

// src/shared/agent-session/identity/agent-session-id.ts
var SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;
var isAgentSessionId = (value) => typeof value === "string" && SESSION_ID_PATTERN.test(value);

// src/shared/agent-session/conversation-context/agent-session-compaction.ts
var AgentJournalMessageCommandSchema = lazyZodSchema(
  () => object({
    name: string2().min(1),
    instructions: string2().min(1).optional(),
    idle: literal(true).optional()
  })
);

// src/shared/validation/zod-salvage.ts
var MAX_REPORTED_SALVAGE_PATHS = 100;
var dropCollector = null;
var dropPath = [];
function reportDrop(segment) {
  if (!dropCollector) {
    return;
  }
  dropCollector.count += 1;
  if (dropCollector.paths.length < MAX_REPORTED_SALVAGE_PATHS) {
    dropCollector.paths.push([...dropPath, segment].join("."));
  }
}
function parseEntry(schema, raw) {
  try {
    const parsed = schema.safeParse(raw);
    return parsed.success ? { success: true, data: parsed.data } : { success: false };
  } catch {
    return { success: false };
  }
}
function parseEntryAt(segment, schema, raw) {
  dropPath.push(segment);
  try {
    return parseEntry(schema, raw);
  } finally {
    dropPath.pop();
  }
}
function openEnum(values, fallback) {
  return _enum(values).or(string2().transform(() => fallback));
}
function salvagingArray(item) {
  return unknown().transform((raw, ctx) => {
    if (!Array.isArray(raw)) {
      ctx.addIssue({ code: "invalid_type", expected: "array", input: raw });
      return NEVER;
    }
    const kept = [];
    for (let index = 0; index < raw.length; index += 1) {
      const parsed = parseEntryAt(index, item, raw[index]);
      if (parsed.success) {
        kept.push(parsed.data);
        continue;
      }
      reportDrop(index);
    }
    return kept;
  });
}
function salvaged(name, schema, fallback) {
  return unknown().transform((raw, ctx) => {
    if (raw === void 0) {
      ctx.addIssue({ code: "custom", message: "required", input: raw });
      return NEVER;
    }
    const parsed = parseEntryAt(name, schema, raw);
    if (parsed.success) {
      return parsed.data;
    }
    reportDrop(name);
    return fallback();
  });
}
function salvagedField(name, schema, fallback) {
  return salvaged(name, schema, fallback);
}
function salvagedOptional(name, schema) {
  return salvagedField(name, schema.optional(), () => void 0).optional();
}

// src/shared/text/surrogate-safe-text-slice.ts
function sliceAtCodeUnitLimit(value, limit) {
  if (limit <= 0) {
    return "";
  }
  if (value.length <= limit) {
    return value;
  }
  const end = isHighSurrogate(value.charCodeAt(limit - 1)) ? limit - 1 : limit;
  return value.slice(0, end);
}
function isHighSurrogate(code) {
  return code >= 55296 && code <= 56319;
}

// src/shared/agent-session/conversation-naming/agent-session-conversation-name.ts
var AGENT_SESSION_CONVERSATION_NAME_MAX_LENGTH = 200;
var UNRENDERABLE_RUN = new RegExp("(?:[\\s\\p{Cc}\\p{Zl}\\p{Zp}]|(?![\\u200C\\u200D])\\p{Cf})+", "gu");
var BLANK_ONLY = /^[\s\u200C\u200D]+$/u;
var LONE_SURROGATE = /[\uD800-\uDFFF]/gu;
var TRAILING_DANGLE = /[\s\u200C\u200D]+$/u;
function normalizeAgentSessionConversationName(value) {
  if (typeof value !== "string") {
    return null;
  }
  const collapsed = value.replace(LONE_SURROGATE, "").replace(UNRENDERABLE_RUN, " ").trim();
  if (!collapsed || BLANK_ONLY.test(collapsed)) {
    return null;
  }
  if (collapsed.length <= AGENT_SESSION_CONVERSATION_NAME_MAX_LENGTH) {
    return collapsed;
  }
  const truncated = sliceAtCodeUnitLimit(
    collapsed,
    AGENT_SESSION_CONVERSATION_NAME_MAX_LENGTH
  ).replace(TRAILING_DANGLE, "");
  return truncated || null;
}

// src/shared/bots/bot-item-owner.ts
var BOT_ITEM_OWNER_ID_MAX_LENGTH = 200;
var botItemOwnerSchema = lazyZodSchema(
  () => object({
    botId: string2().trim().min(1).max(BOT_ITEM_OWNER_ID_MAX_LENGTH),
    name: string2().transform(normalizeAgentSessionConversationName).pipe(string2())
  })
);

// src/shared/agent-session/journal/agent-session-journal-bot-item-schemas.ts
var AutomationRef = lazyZodSchema(() => object({ id: string2().min(1), name: string2() }));
var BOT_JOURNAL_ITEM_BODIES = [
  lazyZodSchema(
    () => object({
      kind: literal("automation-saved"),
      // Open like `sentAs`: a change a newer host writes still draws as a saved automation.
      change: string2().min(1),
      automation: AutomationRef
    })
  ),
  lazyZodSchema(
    () => object({
      kind: literal("tool-added"),
      botId: string2().min(1),
      tool: object({ name: string2().min(1), detail: string2(), remote: boolean2() }),
      addedAt: number2().finite()
    })
  ),
  lazyZodSchema(
    () => object({
      kind: literal("wait-ended"),
      automation: AutomationRef,
      // Open like `change`: an ending a newer host writes still draws as a wait that ended.
      ending: object({ kind: string2().min(1), at: number2().finite() })
    })
  ),
  lazyZodSchema(
    () => object({
      kind: literal("automation-run-not-started"),
      run: object({ runId: string2().min(1), automation: AutomationRef }),
      error: string2(),
      // Read against its code where it is drawn; a newer host's refusal reads as none.
      refusal: unknown().optional(),
      text: string2(),
      at: number2().finite()
    })
  ),
  lazyZodSchema(
    () => object({
      kind: literal("bot-item-note"),
      noteId: string2().min(1),
      // Open like `change`: a newer host's author or event still draws.
      by: union([
        string2().min(1),
        object({
          kind: literal("chat"),
          chatId: string2().min(1),
          title: string2().nullable(),
          home: literal(true).optional()
        })
      ]),
      entries: array(
        object({
          uid: string2().min(1),
          question: object({ id: string2().min(1), text: string2().min(1) }).optional(),
          number: number2().int(),
          title: string2(),
          status: string2().min(1),
          event: string2().min(1)
        })
      ),
      owner: salvagedOptional("owner", botItemOwnerSchema)
    })
  )
];

// src/shared/agent-session/journal/agent-session-journal-bounded-payload-schema.ts
var BoundedPayload = lazyZodSchema(
  () => object({
    head: string2(),
    byteLength: number2(),
    digest: string2(),
    truncated: boolean2()
  })
);
var ProviderFrame = lazyZodSchema(
  () => object({
    provider: string2(),
    kind: string2(),
    payload: BoundedPayload
  })
);

// src/shared/agent-session/journal/agent-session-journal-open-union.ts
function knownTags(union2) {
  const key = union2.def.discriminator;
  return new Set(
    union2.options.flatMap((option) => {
      const tag = option instanceof ZodObject ? option.shape[key] : void 0;
      return tag instanceof ZodLiteral ? [...tag.values].map(String) : [];
    })
  );
}
var fallbacks = /* @__PURE__ */ new WeakSet();
function openDiscriminatedUnion(known) {
  const key = known.def.discriminator;
  const tags = knownTags(known);
  const unknown2 = object({ [key]: string2().regex(/\S/) }).refine((value) => !tags.has(value[key] ?? ""), { abort: true });
  fallbacks.add(unknown2);
  return union([known, unknown2]);
}

// src/shared/agent-session/journal/agent-session-journal-thread-goal-schema.ts
var ThreadGoal = lazyZodSchema(
  () => object({
    objective: string2(),
    status: string2().min(1),
    tokenBudget: number2().finite().nullable(),
    tokensUsed: number2().finite(),
    timeUsedSeconds: number2().finite(),
    createdAt: number2().finite(),
    updatedAt: number2().finite()
  })
);
var AgentJournalThreadGoalStateSchema = lazyZodSchema(
  () => openDiscriminatedUnion(
    discriminatedUnion("state", [
      object({ state: literal("set"), goal: ThreadGoal }),
      object({ state: literal("cleared") })
    ])
  )
);

// src/shared/agent-session/failures/agent-session-failure-fact-schema.ts
var AgentSessionFailureFactSchema = lazyZodSchema(
  () => object({
    kind: string2().min(1),
    detail: object({ text: string2(), audience: string2().min(1) }).optional(),
    refusal: object({ code: string2().min(1), details: looseObject({}).optional() }).optional(),
    argumentProblem: object({ agent: string2(), option: string2(), problem: string2() }).optional(),
    requestTimeout: looseObject({}).optional(),
    failedMcpServer: string2().optional(),
    agentUpdate: string2().max(64).optional(),
    agentSwitch: object({ toAgent: string2(), cause: string2() }).optional()
  })
);

// src/shared/agent-session/journal/agent-session-journal-subagent-schema.ts
var SubagentEntry = lazyZodSchema(
  () => object({
    id: string2(),
    label: string2(),
    state: string2().min(1),
    tokens: number2().optional(),
    startedAt: number2().optional(),
    settledAt: number2().optional(),
    earlierRunsMs: number2().optional(),
    agentType: string2().optional(),
    model: string2().optional(),
    effort: string2().optional(),
    operation: object({ toolName: string2(), input: string2().optional() }).optional(),
    lastMessage: string2().optional()
  })
);

// src/shared/agent-session/journal/agent-session-status-row-schemas.ts
var AgentJournalHarnessSwitchSchema = lazyZodSchema(
  () => object({
    fromAgent: string2().min(1),
    toAgent: string2().min(1),
    toModel: string2().min(1).optional()
  })
);
var AgentJournalCompactionTokensSchema = lazyZodSchema(
  () => object({
    tokensBefore: number2().int().positive().optional(),
    tokensAfter: number2().int().positive().optional(),
    idle: literal(true).optional()
  })
);

// src/shared/agent-session/journal/agent-session-journal-approval-subject-schema.ts
var KnownApprovalSubject = lazyZodSchema(
  () => discriminatedUnion("kind", [
    object({ kind: literal("plan"), text: string2().min(1), filePath: string2().optional() }),
    object({
      kind: literal("url"),
      url: string2().min(1),
      completedAt: number2().finite().optional()
    })
  ])
);
var AGENT_JOURNAL_APPROVAL_SUBJECT_KINDS = knownTags(KnownApprovalSubject);
var AgentJournalApprovalSubjectSchema = openDiscriminatedUnion(KnownApprovalSubject);
var AgentJournalApprovalMatchedAskRuleSchema = lazyZodSchema(
  () => object({
    source: string2(),
    toolName: string2(),
    ruleContent: string2().optional()
  })
);

// src/shared/agent-session/journal/agent-session-journal-free-text-input-schema.ts
var FreeTextInput = lazyZodSchema(
  () => object({
    allowEmpty: boolean2().optional(),
    multiline: boolean2().optional(),
    initialValue: string2().optional(),
    placeholder: string2().optional(),
    typedValue: literal(true).optional()
  })
);

// src/shared/agent-session/journal/agent-session-journal-schemas.ts
var ToolMetadata = {
  mcpIdentity: object({ server: string2(), tool: string2() }).optional(),
  exitCode: number2().int().optional(),
  durationMs: number2().nonnegative().optional(),
  webSearchResults: array(object({ title: string2(), url: string2() })).optional(),
  outputImagePaths: array(string2()).optional()
};
var ProviderCallId = string2().refine((value) => value.trim().length > 0, "callId must contain a non-whitespace character");
var Block = openDiscriminatedUnion(
  discriminatedUnion("type", [
    object({
      type: literal("text"),
      text: string2(),
      presentation: string2().optional(),
      tone: string2().optional(),
      providerFrame: ProviderFrame.optional()
    }),
    // JSON.stringify drops input: undefined, so persisted canonical calls may omit it.
    object({
      type: literal("tool-call"),
      name: string2(),
      input: unknown().optional(),
      callId: ProviderCallId.optional(),
      ...ToolMetadata
    }),
    object({
      type: literal("tool-result"),
      output: string2(),
      isError: boolean2().optional()
    }),
    object({
      type: literal("image-ref"),
      path: string2().optional(),
      url: string2().optional(),
      alt: string2().optional()
    }),
    object({
      type: literal("subagent-group"),
      groupId: string2(),
      agents: array(SubagentEntry)
    }),
    // `outcomeBasis` and `background` stay open for the same reason `state` does.
    SubagentEntry.extend({
      type: literal("subagent"),
      groupId: string2(),
      parentId: string2().optional(),
      run: string2().optional(),
      outcomeBasis: string2().optional(),
      background: boolean2().optional()
    }),
    // Keep kind/state open for newer vocabularies; renderers fall back on unknown values.
    object({
      type: literal("background-task"),
      taskId: string2().min(1),
      kind: string2().min(1),
      label: string2(),
      state: string2().min(1),
      parentToolUseId: string2().optional(),
      summary: string2().optional(),
      error: string2().optional(),
      outputFile: string2().optional(),
      tokens: number2().optional(),
      startedAt: number2().optional(),
      settledAt: number2().optional()
    })
  ])
);
var PromptOption = object({
  id: string2(),
  label: string2(),
  description: string2().optional(),
  preview: string2().optional(),
  intent: _enum(AGENT_JOURNAL_PROMPT_INTENTS).optional()
});
var Question = object({
  id: string2(),
  question: string2(),
  header: string2().optional(),
  multiSelect: boolean2(),
  options: array(PromptOption),
  freeTextQuestionId: string2().optional(),
  freeTextInput: FreeTextInput.optional(),
  skippable: literal(true).optional()
});
var Resolution = object({
  state: string2().min(1),
  selectedOptionId: string2().nullable(),
  answers: array(
    object({
      questionId: string2(),
      optionIds: array(string2()),
      other: string2().optional(),
      attachments: array(string2()).optional()
    })
  ).optional(),
  feedback: string2().optional(),
  resolvedBy: string2().nullable(),
  resolvedByDevice: discriminatedUnion("kind", [
    object({ kind: literal("current") }),
    object({ kind: literal("named"), name: string2() })
  ]).optional(),
  resolvedAt: number2().nullable(),
  // Open like `state`: a cause a newer host writes must not turn the row malformed.
  cancelCause: string2().min(1).optional(),
  delivered: boolean2().optional()
});
var MessageBody = object({
  kind: literal("message"),
  role: string2().min(1),
  blocks: array(Block),
  // Open like roles: a send mode a newer build writes must not turn the row malformed.
  sentAs: string2().min(1).optional(),
  command: AgentJournalMessageCommandSchema.optional(),
  skills: array(object({ name: string2().min(1), path: string2().min(1) })).optional(),
  // Open like `sentAs`: a state a newer host writes reads as completed, never malformed.
  state: string2().min(1).optional(),
  completedAt: number2().finite().optional()
});
var MessageMetadata = MessageBody.omit({ blocks: true });
var TurnLifecycleFields = {
  turnId: string2(),
  state: string2().min(1),
  // Keep newer verdicts readable; readAgentJournalTurnOutcome maps unplaceable ones to unknown.
  outcome: string2().min(1).optional(),
  userItemId: string2().min(1).optional(),
  startedAt: number2().finite().positive().optional(),
  requestedAt: number2().finite().positive().optional(),
  completedAt: number2().finite().positive().optional(),
  durationMs: number2().finite().nonnegative().optional()
};
var KnownItemBody = discriminatedUnion("kind", [
  MessageBody,
  object({
    kind: literal("agent-start"),
    dispatchId: string2().min(1),
    task: string2(),
    agent: string2().min(1).optional()
  }),
  object({
    kind: literal("agent-handoff"),
    launchId: string2().min(1),
    task: string2()
  }),
  object({
    kind: literal("tool-call"),
    ...ToolMetadata,
    name: string2(),
    // See the tool-call block: the key itself is lost when `input` is undefined.
    input: unknown().optional(),
    callId: ProviderCallId.optional(),
    state: string2().min(1),
    // Open like `state`: an ending a newer build writes reads as the `state` beside it.
    endedAs: string2().min(1).optional(),
    output: BoundedPayload.optional()
  }),
  object({
    kind: literal("diff"),
    path: string2(),
    paths: array(string2()).optional(),
    patch: BoundedPayload
  }),
  object({
    kind: literal("approval"),
    title: string2(),
    displayName: string2().optional(),
    toolName: string2().optional(),
    description: string2().optional(),
    decisionReason: string2().optional(),
    blockedPath: string2().optional(),
    matchedAskRule: AgentJournalApprovalMatchedAskRuleSchema.optional(),
    subject: AgentJournalApprovalSubjectSchema.optional(),
    personOnly: literal(true).optional(),
    declineFeedback: literal(true).optional(),
    detail: string2().nullable(),
    options: array(PromptOption),
    resolution: Resolution
  }),
  object({
    kind: literal("question"),
    question: string2(),
    options: array(PromptOption),
    questions: array(Question).optional(),
    freeTextQuestionId: string2().optional(),
    freeTextInput: FreeTextInput.optional(),
    resolution: Resolution
  }),
  object({
    kind: literal("status"),
    text: string2(),
    presentation: string2().optional(),
    contextClear: object({
      operationId: string2().min(1).max(512),
      afterFence: number2().int().nonnegative(),
      clearedAt: number2().int().nonnegative()
    }).optional(),
    tone: string2().optional(),
    turnLifecycle: object(TurnLifecycleFields).optional(),
    providerFrame: ProviderFrame.optional(),
    threadGoal: AgentJournalThreadGoalStateSchema.optional(),
    failure: AgentSessionFailureFactSchema.optional(),
    orcaStop: object({ cause: string2().min(1) }).optional(),
    forkedFrom: object({
      sessionId: string2().min(1),
      sourceForked: literal(true).optional(),
      sourceMissing: literal(true).optional()
    }).optional(),
    harnessSwitch: AgentJournalHarnessSwitchSchema.optional(),
    compaction: AgentJournalCompactionTokensSchema.optional(),
    liveRetryShown: literal(true).optional(),
    ciResultAt: number2().int().nonnegative().optional()
  }),
  object({
    kind: literal("turn"),
    ...TurnLifecycleFields,
    steered: literal(true).optional(),
    contextUsage: AgentSessionContextUsageSchema.optional(),
    providerTurnId: string2().min(1).optional(),
    originTurnItemId: string2().min(1).optional()
  }),
  ...BOT_JOURNAL_ITEM_BODIES
]);
var AGENT_JOURNAL_ITEM_BODY_KINDS = knownTags(KnownItemBody);
var AgentJournalItemBodySchema = openDiscriminatedUnion(KnownItemBody);
var AgentJournalProducerLinkageFields = {
  // Empty IDs count as present and would permanently hide a parent's own row from parent-scoped readers.
  agentId: string2().min(1).optional(),
  parentAgentId: string2().min(1).optional(),
  providerParentRef: string2().min(1).optional(),
  producerKind: string2().min(1).optional(),
  attempt: number2().int().optional()
};
var AgentJournalTurnScopeSchema = object({
  kind: string2().min(1),
  turnItemId: string2().min(1).optional()
});
var AgentJournalRenderItemSchema = object({
  itemId: string2().min(1),
  revision: number2().int(),
  body: AgentJournalItemBodySchema,
  sequence: number2().int(),
  sequenceIndex: number2().int().nonnegative().optional(),
  observedAt: number2(),
  recovered: literal(true).optional(),
  recoveredAt: number2().optional(),
  turnScope: AgentJournalTurnScopeSchema.optional(),
  shortened: literal(true).optional(),
  ...AgentJournalProducerLinkageFields
});
function isAgentJournalResolution(value) {
  return Resolution.safeParse(value).success;
}
var AgentJournalKnownSchemas = {
  blocks: Block.options[0].options,
  bodies: KnownItemBody.options,
  resolution: Resolution
};

// src/shared/app-lifecycle/identity/app-version.ts
function parseVersion(value) {
  const normalized = value.trim().replace(/^v/i, "");
  const match = normalized.match(
    /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/
  );
  if (!match) {
    return null;
  }
  return {
    core: [match[1], match[2], match[3]],
    prerelease: match[4]?.split(".") ?? []
  };
}
function isValidAppVersion(value) {
  return parseVersion(value) !== null;
}

// src/shared/agent-session/failures/agent-session-failure-details.ts
var AGENT_SESSION_ATTACHMENT_PROBLEM_REASONS = [
  "empty",
  "tooLarge",
  "tooMany",
  "totalTooLarge",
  "unsupportedType",
  "notAFile",
  "noSource"
];
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function readAttachmentProblem(value) {
  if (!isRecord(value)) {
    return void 0;
  }
  const reason = AGENT_SESSION_ATTACHMENT_PROBLEM_REASONS.find((known) => known === value.reason);
  if (!reason) {
    return void 0;
  }
  const limit = value.limit;
  return typeof limit === "number" && Number.isFinite(limit) && limit > 0 ? { reason, limit } : { reason };
}
var AGENT_UPDATE_MAX_LENGTH = 64;
function readAgentUpdate(value) {
  return typeof value === "string" && value.length <= AGENT_UPDATE_MAX_LENGTH && isValidAppVersion(value);
}
function readAgentSwitchFailure(value) {
  if (!isRecord(value) || typeof value.toAgent !== "string" || !value.toAgent.trim()) {
    return void 0;
  }
  if (value.cause !== "unavailable" && value.cause !== "noAccount" && value.cause !== "approvals") {
    return void 0;
  }
  return { toAgent: value.toAgent.trim(), cause: value.cause };
}

// src/shared/agent-session/failures/agent-session-argument-problem.ts
function readAgentSessionArgumentProblem(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value) || !("agent" in value) || !("problem" in value) || !("option" in value)) {
    return void 0;
  }
  const agent3 = value.agent;
  const problem = value.problem;
  const option = value.option;
  if (agent3 !== "Codex" && agent3 !== "Claude" && agent3 !== "Antigravity" && agent3 !== "Copilot" || problem !== "unsupportedOption" && problem !== "missingValue" && problem !== "multipleValues" && problem !== "positionalPrompt" || typeof option !== "string" || (problem === "positionalPrompt" ? option !== "prompt" : !/^(?:--[a-zA-Z][a-zA-Z0-9-]{0,63}|-[a-zA-Z]|--\?)$/.test(option))) {
    return void 0;
  }
  return { agent: agent3, option, problem };
}

// src/shared/agent-session/failures/agent-session-usage-limit.ts
var AGENT_SESSION_USAGE_LIMIT_WINDOWS = [
  "session",
  "weekly",
  "weeklyModel",
  "credits"
];
var MAX_RESET_WAIT_MS = 31 * 24 * 60 * 60 * 1e3;
function readAgentSessionUsageLimit(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return void 0;
  }
  const record3 = { ...value };
  const window = AGENT_SESSION_USAGE_LIMIT_WINDOWS.find((known) => known === record3.window);
  const resetsAt = typeof record3.resetsAt === "number" && Number.isFinite(record3.resetsAt) && record3.resetsAt > 0 ? record3.resetsAt : void 0;
  return window || resetsAt ? { ...window ? { window } : {}, ...resetsAt ? { resetsAt } : {} } : void 0;
}
var SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1e3;

// src/shared/agent-session/failures/agent-session-request-timeout.ts
var METHOD_NAME = /^[A-Za-z][\w./-]{0,63}$/;
function readAgentSessionRequestTimeout(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return void 0;
  }
  const record3 = { ...value };
  const { method, timeoutMs } = record3;
  return typeof method === "string" && METHOD_NAME.test(method) && typeof timeoutMs === "number" && Number.isInteger(timeoutMs) && timeoutMs > 0 ? { method, timeoutMs } : void 0;
}
function requestTimeoutSeconds({ timeoutMs }) {
  return String(Math.max(1, Math.round(timeoutMs / 1e3)));
}

// src/shared/agent-session/failures/agent-session-mcp-server-failure.ts
var MCP_SERVER_NAME = /^[^()\p{Cc}]{1,128}$/u;
function readFailedMcpServer(value) {
  const name = typeof value === "string" ? value.trim() : "";
  return MCP_SERVER_NAME.test(name) ? name : void 0;
}
function mcpServerFailureLead(fact, say, failed) {
  const server = fact.failedMcpServer;
  return server ? [say("mcpServerFailed", { server }), failed] : [failed];
}

// src/shared/agent-session/failures/agent-session-status-row-failure-kinds.ts
var STATUS_ROW_ONLY_FAILURE_KINDS = [
  "providerUnavailable",
  "providerSafetyStopped",
  "providerResponseFailed",
  "permissionCheckUnavailable",
  "compactionFailed",
  "compactionUnconfirmed",
  "cancelUnconfirmed",
  "stopRefused",
  "stopFailed",
  "backgroundTaskNotStopped",
  "answerUnconfirmed",
  "providerRetrying",
  "usageLimitReached",
  "previousExitUnverifiable",
  "sessionNotRestored",
  "sessionRestoredWithHistory",
  "sessionBackendChanged"
];

// src/shared/agent-session/lifecycle/rewind/agent-session-rewind-reasons.ts
var AGENT_SESSION_REWIND_REASONS = [
  "unsupported",
  "history-not-paginated",
  "busy",
  "stale-epoch",
  "invalid-target",
  "history-limit",
  "provider-refused",
  "proof-mismatch",
  "outcome-unknown",
  "checkpoint-unavailable",
  "workspace-busy",
  "git-index-locked",
  "file-restore-failed"
];

// src/shared/agent-session/failures/agent-session-legacy-refusal-fields.ts
var FACT_KEYS_BY_CODE = {
  agent_session_operation_invalid: ["rewindReason"],
  agent_session_operation_unknown: ["rewindReason"],
  agent_session_checkpoint_stale: ["currentFence"],
  agent_session_item_revision_stale: ["currentRevision", "resolution"],
  agent_session_already_resolved: ["currentRevision", "resolution"]
};
var OWNER_VERDICTS = ["live", "unverifiable", "exited"];
function readFact(key, value) {
  switch (key) {
    case "currentFence":
      return Number.isSafeInteger(value) && typeof value === "number" ? { currentFence: value } : {};
    case "currentRevision":
      return Number.isSafeInteger(value) && typeof value === "number" ? { currentRevision: value } : {};
    case "resolution":
      return isAgentJournalResolution(value) ? { resolution: value } : {};
    case "ownerVerdict": {
      const ownerVerdict = OWNER_VERDICTS.find((verdict) => verdict === value);
      return ownerVerdict ? { ownerVerdict } : {};
    }
    case "rewindReason": {
      const rewindReason = AGENT_SESSION_REWIND_REASONS.find((reason) => reason === value);
      return rewindReason ? { rewindReason } : {};
    }
  }
}
function readAgentSessionLegacyRefusalFacts(code, value) {
  const keys = [...FACT_KEYS_BY_CODE[code] ?? [], "ownerVerdict"];
  return keys.reduce(
    (kept, key) => ({ ...kept, ...readFact(key, value[key]) }),
    {}
  );
}

// src/shared/cli/orca-cli-command-name.ts
function getOrcaCliCommandNameForPlatform(platform) {
  if (platform === "linux") {
    return "orca-ide";
  }
  if (platform === "win32") {
    return "orca.cmd";
  }
  return "orca";
}

// src/shared/agent-status/process/minimax-code-non-interactive-command.ts
var ONE_SHOT_SUBCOMMANDS = /* @__PURE__ */ new Set([
  "exec",
  "acp",
  "app-server",
  "app",
  "ppt",
  "login",
  "logout",
  "update",
  "help"
]);
var TUI_OR_CHILD_SUBCOMMANDS = /* @__PURE__ */ new Set(["provider", "plugin", "mcp"]);
var MINIMAX_CODE_SUBCOMMANDS = [
  ...ONE_SHOT_SUBCOMMANDS,
  ...TUI_OR_CHILD_SUBCOMMANDS,
  "init"
];

// src/shared/agent-launch/catalog/tui-agent-config.ts
function resolveTuiAgentConfig(source) {
  return {
    ...source,
    launchCmd: source.launchCmd ?? source.detectCmd,
    expectedProcess: source.expectedProcess ?? source.detectCmd
  };
}
var TUI_AGENT_CONFIG_SOURCE = {
  claude: {
    detectCmd: "claude",
    promptInjectionMode: "argv",
    // Why: a trailing `--disallowedTools Agent` or `--debug` default arg would take the prompt as its value (#48072).
    argvPromptSeparator: "--",
    pasteNeedsTypedRequest: true,
    // Native --prefill avoids paste-after-ready races (https://github.com/stablyai/orca/pull/926).
    draftPromptFlag: "--prefill",
    preflightTrust: "claude",
    // Why: CLAUDE_CODE_DISABLE_TERMINAL_TITLE drops the `✳` title tui-idle waits on (#22655).
    draftPasteReadySignal: "claude-composer-prompt",
    workerStartReadsComposerMarker: true,
    // Why: Claude decodes CSI-u Ctrl+Enter on local ConPTY; CR made a remapped ctrl+enter act as Enter (#29711).
    ctrlEnterEncoding: "csi-u"
  },
  "claude-agent-teams": {
    // This launch mode uses Orca’s CLI wrapper rather than a separate agent binary.
    detectCmd: "orca",
    detectCmdAliases: ["orca-dev", "orca-ide"],
    // Orca’s always-present shim alone must not report installed Agent Teams without Claude.
    detectRequiredCommands: ["claude"],
    // Windows/WSL use Claude’s in-process fallback, not this native-pane/tmux wrapper.
    detectUnsupportedRuntimes: ["win32", "wsl"],
    launchCmd: "orca claude-teams",
    launchCmdByPlatform: {
      linux: `${getOrcaCliCommandNameForPlatform("linux")} claude-teams`,
      win32: `${getOrcaCliCommandNameForPlatform("win32")} claude-teams`
    },
    expectedProcess: "claude",
    promptInjectionMode: "stdin-after-start",
    pasteNeedsTypedRequest: true,
    preflightTrust: "claude",
    draftPasteReadySignal: "claude-composer-prompt",
    workerStartReadsComposerMarker: true,
    // Why: runs the same Claude binary, so Ctrl+Enter must match `claude`.
    ctrlEnterEncoding: "csi-u"
  },
  codebuddy: {
    detectCmd: "codebuddy",
    detectCmdAliases: ["cbc"],
    promptInjectionMode: "argv"
  },
  openclaude: {
    detectCmd: "openclaude",
    promptInjectionMode: "argv",
    draftPromptFlag: "--prefill"
  },
  codex: {
    detectCmd: "codex",
    promptInjectionMode: "argv",
    // Why: without it clap reads `- [ ] …`/`-zz` as flags, `exec`/`help` as subcommands, and a trailing `--image` takes the prompt.
    argvPromptSeparator: "--",
    windowsInputRecordPasteNewline: "alt-enter",
    preflightTrust: "codex",
    draftPasteReadySignal: "codex-composer-prompt",
    draftPasteReadyTimeoutMs: 2e4,
    submitRetryDelayMs: 1200
  },
  autohand: { detectCmd: "autohand", promptInjectionMode: "stdin-after-start" },
  ante: {
    detectCmd: "ante",
    // Why: `ante --prompt` is headless (runs once and exits), so launch the bare TUI and inject after startup.
    promptInjectionMode: "stdin-after-start"
  },
  trae: {
    // Use TRAE CN’s unique traecli alias; unrelated bytedance/trae-agent also installs trae-cli.
    detectCmd: "traecli",
    promptInjectionMode: "argv",
    // Cobra’s -- stops subcommands and flags from consuming prompt text such as help/config/-….
    argvPromptSeparator: "--"
  },
  opencode: {
    detectCmd: "opencode",
    promptInjectionMode: "flag-prompt",
    // Why: opencode enables bracketed paste before its composer mounts; wait for the post-\x1b[?2004h show-cursor so paste lands.
    draftPasteReadySignal: "render-cursor-after-bracketed-paste",
    // OpenCode 2 renders input before loading its agent list; only the later agent/model row proves submit readiness.
    submitPasteReadySignal: "opencode-agent-row",
    // Two Windows ConPTY hosts enabled paste at ~4.8s and composer readiness at ~10s; the 8s default pasted blind. Signals arrived reliably (#22479).
    draftPasteReadyTimeoutMs: 2e4,
    // Why: OpenCode inserts a paste asynchronously and drops an Enter that beats it, leaving `[Pasted ~N lines]` held (#45760).
    // One retry: the paste lands well within the first recheck; a refusal after that is OpenCode's own (no model).
    submitRetryBudgetMs: 1e3,
    // Why: OpenCode decodes CSI-u Ctrl+Enter without local ConPTY kitty negotiation (#25372).
    ctrlEnterEncoding: "csi-u",
    composerReadyCaptures: [
      "opencode-1-18-32-timed-boot-slow",
      "opencode-1-18-32-timed-boot-hidden-pane",
      "opencode-1-18-32-timed-first-launch",
      "opencode-cmd-2-0-21-timed-warm-server"
    ]
  },
  opencode2: {
    detectCmd: "opencode2",
    // The private server inherits this pane's hook endpoint and identity.
    launchCmd: "opencode2 --standalone",
    promptInjectionMode: "flag-prompt",
    draftPasteReadySignal: "render-cursor-after-bracketed-paste",
    submitPasteReadySignal: "opencode-agent-row",
    draftPasteReadyTimeoutMs: 2e4,
    submitRetryBudgetMs: 1e3,
    composerReadyCaptures: [
      "opencode-2-0-18-timed-boot-hidden-pane",
      "opencode-2-0-21-timed-cold-standalone",
      "opencode-2-0-21-timed-cold-standalone-hidden-pane",
      "opencode-2-0-21-timed-natural-load-enter-dropped",
      "opencode-2-0-14-timed-cold-standalone"
    ]
  },
  "mimo-code": {
    detectCmd: "mimo",
    promptInjectionMode: "flag-prompt",
    // Mirror OpenCode’s cursor gate by parity; MiMo startup has not been separately validated.
    draftPasteReadySignal: "render-cursor-after-bracketed-paste"
  },
  // Why: the CLI sets process.title to minimax-code; `--` keeps multi-word prompts positional, but a bare subcommand name still dispatches.
  // prettier-ignore
  "minimax-code": { detectCmd: "mcode", expectedProcess: "minimax-code", promptInjectionMode: "argv", argvPromptSeparator: "--", argvReservedPrompts: MINIMAX_CODE_SUBCOMMANDS },
  pi: {
    detectCmd: "pi",
    promptInjectionMode: "argv",
    // Pi has no prefill flag; the managed extension seeds env to avoid its long startup paste race.
    draftPromptEnvVar: "ORCA_PI_PREFILL",
    // Why: until startup finishes, Pi puts a submitted prompt back in its editor, so an early Enter left the dispatch unsent (#54065).
    submitRetryBudgetMs: 2e4,
    // Why: Pi decodes CSI-u; Esc+CR submits after tool subprocesses reset live KKP state (#9703).
    windowsShiftEnterEncoding: "csi-u"
  },
  omp: {
    detectCmd: "omp",
    promptInjectionMode: "argv",
    draftPromptEnvVar: "ORCA_OMP_PREFILL",
    // OMP embeds Pi’s CSI-u reader; preserve newline encoding after live Kitty state resets.
    windowsShiftEnterEncoding: "csi-u"
  },
  "prime-agent": {
    detectCmd: "prime-agent",
    promptInjectionMode: "argv",
    // -- forces all later arguments to be messages instead of Prime Agent subcommands/flags.
    argvPromptSeparator: "--",
    // Prime Agent embeds Pi’s CSI-u reader.
    windowsShiftEnterEncoding: "csi-u"
  },
  qoder: {
    detectCmd: "qodercli",
    // The documented `qoder` dispatcher still launches the legacy CLI binary.
    detectCmdAliases: ["qoder"],
    promptInjectionMode: "flag-prompt-interactive",
    preflightTrust: "qoder"
  },
  "qoder-cn": {
    detectCmd: "qoderclicn",
    detectCmdAliases: ["qodercn"],
    promptInjectionMode: "flag-prompt-interactive",
    preflightTrust: "qoder-cn"
  },
  gemini: { detectCmd: "gemini", promptInjectionMode: "flag-prompt-interactive" },
  antigravity: {
    detectCmd: "agy",
    promptInjectionMode: "flag-prompt-interactive",
    // Antigravity trust is exact-path, so every child workspace can show a menu that consumes paste; pre-write trust (agent-trust-presets.ts).
    preflightTrust: "antigravity",
    // The shell's own 2004h armed the quiet window, so a slow agy start got the paste in cooked mode (#18088).
    draftPasteReadySignal: "antigravity-composer-prompt",
    draftPasteReadyTimeoutMs: 2e4,
    // agy 1.2.x expands collapsed multiline pastes over seconds; byte ingest finishing does not prove submit readiness.
    submitLineSettleMsPerLine: 45,
    suppressOscColorQueryReplies: true
  },
  aider: { detectCmd: "aider", promptInjectionMode: "stdin-after-start" },
  goose: {
    detectCmd: "goose",
    promptInjectionMode: "stdin-after-start"
  },
  amp: {
    detectCmd: "amp",
    promptInjectionMode: "stdin-after-start"
  },
  kilo: {
    detectCmd: "kilo",
    promptInjectionMode: "stdin-after-start"
  },
  kiro: {
    // The installer ships kiro-cli; preserve kiro as the stored preference ID.
    detectCmd: "kiro-cli",
    // Kiro trust flags belong to chat, not the top-level command.
    launchCmd: "kiro-cli chat --tui",
    promptInjectionMode: "stdin-after-start"
  },
  crush: {
    detectCmd: "crush",
    promptInjectionMode: "stdin-after-start"
  },
  aug: {
    // The package installs auggie; preserve aug as the stored preference ID.
    detectCmd: "auggie",
    promptInjectionMode: "stdin-after-start"
  },
  cline: {
    detectCmd: "cline",
    promptInjectionMode: "stdin-after-start"
  },
  freebuff: {
    detectCmd: "freebuff",
    promptInjectionMode: "stdin-after-start"
  },
  codebuff: {
    detectCmd: "codebuff",
    promptInjectionMode: "stdin-after-start"
  },
  "command-code": {
    // Avoid cmd alias detection colliding with Windows cmd.exe.
    detectCmd: "command-code",
    // Why: `--trust` skips the first-run trust prompt so it doesn't consume the task text.
    launchCmd: "command-code --trust",
    promptInjectionMode: "argv"
  },
  continue: {
    // Use the actual cn binary; continue resolves to a shell keyword.
    detectCmd: "cn",
    promptInjectionMode: "stdin-after-start"
  },
  cursor: {
    detectCmd: "cursor-agent",
    promptInjectionMode: "argv",
    // Why: first-launch trust menu swallows the bracketed paste; pre-write the .workspace-trusted marker so it skips (agent-trust-presets.ts).
    preflightTrust: "cursor"
  },
  droid: {
    detectCmd: "droid",
    promptInjectionMode: "argv",
    // Why: Droid decodes CSI-u on Windows; the legacy Esc+CR fallback reads as Enter and submits instead of newline.
    windowsShiftEnterEncoding: "csi-u",
    ctrlEnterEncoding: "csi-u"
  },
  kimi: {
    preflightTrust: "kimi",
    // The kimi launcher runs as kimi-code; recognize the alias for reuse and dispatch --inject.
    detectCmd: "kimi",
    detectCmdAliases: ["kimi-code"],
    promptInjectionMode: "stdin-after-start"
  },
  "mistral-vibe": {
    // Installers expose vibe; keep mistral-vibe for wrapped installs.
    detectCmd: "vibe",
    detectCmdAliases: ["mistral-vibe"],
    promptInjectionMode: "stdin-after-start"
  },
  // Qwen 0.24.7 drops Enter for 500ms after paste on Windows/Node <20; delayed retry is harmless if the first submit landed.
  // prettier-ignore
  "qwen-code": { detectCmd: "qwen", promptInjectionMode: "stdin-after-start", preflightTrust: "qwen-code", submitRetryDelayMs: 1200 },
  rovo: {
    // Rovo is an acli subcommand; passing an instruction there would run one-shot.
    detectCmd: "acli",
    launchCmd: "acli rovodev run",
    promptInjectionMode: "stdin-after-start"
  },
  hermes: {
    detectCmd: "hermes",
    // Bare hermes opens the classic REPL; --tui selects the hosted full-screen interface.
    launchCmd: "hermes --tui",
    // Why: Hermes delivers the prompt via its startup-query contract, submitting only after the composer is ready.
    promptInjectionMode: "hermes-query"
  },
  // prettier-ignore
  openclaw: { detectCmd: "openclaw", promptInjectionMode: "stdin-after-start" },
  copilot: {
    detectCmd: "copilot",
    // Why: `--prompt` exits on completion (kills the hosted session); `-i/--interactive` keeps it interactive.
    promptInjectionMode: "flag-interactive",
    // Why: first-launch trust menu swallows the bracketed paste; pre-write trust so it skips (see agent-trust-presets.ts).
    preflightTrust: "copilot",
    draftPasteReadySignal: "copilot-composer-prompt",
    // Why: org-managed Copilot accounts reject early Enter while policy loads, holding [Paste #1 - N lines] (#44248).
    submitRetryBudgetMs: 15e3
  },
  grok: {
    detectCmd: "grok",
    // Why: argv (grok takes a positional prompt) so multi-line/special-char text isn't mangled as raw PTY keystrokes.
    promptInjectionMode: "argv",
    // Why: separator so prompts like `help`/`--version` aren't parsed as Grok CLI syntax.
    argvPromptSeparator: "--",
    // Grok’s shimmering logo never satisfies render quiet; its composer glyph arrives around 0.6s instead of the 8s timeout.
    draftPasteReadySignal: "grok-composer-prompt",
    ctrlEnterEncoding: "csi-u"
  },
  muse: {
    detectCmd: "muse",
    launchCmd: "muse --trust-workspace",
    // Muse 1.3 treats subcommand-shaped prompts as commands even after `--`.
    promptInjectionMode: "stdin-after-start",
    // Why: Windows Muse reads console input records (crossterm), so an Enter landing mid-paste stays in its draft (#43126).
    windowsInputRecordPasteNewline: "alt-enter"
  },
  dsh: {
    detectCmd: "dsh-tui",
    detectCmdAliases: ["dst"],
    detectRequiredCommands: ["dsh"],
    // A first bare launch opens the session browser instead of the composer.
    launchCmd: "dsh-tui .",
    expectedProcess: "dsh",
    promptInjectionMode: "stdin-after-start",
    // The whale intro keeps repainting behind the ready composer.
    draftPasteReadySignal: "dsh-composer-prompt",
    // Why: dsh-tui's launchpad (0.17) and chat composer (0.20) refuse Enter, keeping the draft,
    // until its session is ready (1-24 s).
    submitRetryDelayMs: 1e3,
    submitRetryBudgetMs: 3e4
  },
  zcode: {
    detectCmd: "zcode",
    // ZCode sets process.title to zcode-cli; matching only its zcode launch name would reject dispatch as no_agent_detected.
    expectedProcess: "zcode-cli",
    // ZCode treats positional text as subcommands and -p is headless; inject into the running TUI.
    promptInjectionMode: "stdin-after-start",
    // Its banner animates indefinitely; wait for the input box corner instead of render quiet.
    draftPasteReadySignal: "zcode-composer-prompt",
    composerReadyCaptures: ["zcode-composer-ready", "zcode-app-cli-composer-ready"]
  },
  // Why: stdin-after-start's follow-up wrote before Devin's input loop existed (#26302); `devin -- <prompt>` submits reliably.
  // prettier-ignore
  devin: { detectCmd: "devin", promptInjectionMode: "argv", argvPromptSeparator: "--" },
  // prettier-ignore
  jcode: { detectCmd: "jcode", launchCmd: "jcode", expectedProcess: "jcode", promptInjectionMode: "stdin-after-start", suppressOscColorQueryReplies: true },
  // Bare `reasonix` opens its interactive TUI; `-p`/`run` are headless one-shots.
  // prettier-ignore
  reasonix: { detectCmd: "reasonix", promptInjectionMode: "stdin-after-start" }
};
var TUI_AGENT_CONFIG = Object.fromEntries(
  Object.entries(TUI_AGENT_CONFIG_SOURCE).map(([agent3, source]) => [
    agent3,
    resolveTuiAgentConfig(source)
  ])
);
function isTuiAgent(value) {
  return typeof value === "string" && Object.hasOwn(TUI_AGENT_CONFIG, value);
}

// src/shared/agent-launch/catalog/agent-cli-installation-problem.ts
function readAgentCliInstallationProblem(value) {
  if (typeof value !== "object" || value === null || !("agent" in value) || !("installedVersion" in value) || !("minimumVersion" in value) || !isTuiAgent(value.agent) || typeof value.installedVersion !== "string" || !isValidAppVersion(value.installedVersion) || typeof value.minimumVersion !== "string" || !isValidAppVersion(value.minimumVersion)) {
    return void 0;
  }
  return {
    agent: value.agent,
    installedVersion: value.installedVersion,
    minimumVersion: value.minimumVersion
  };
}

// src/shared/agent-launch/startup/codex-cli-installation.ts
function readCodexInstallationProblem(value) {
  if (typeof value !== "object" || value === null || !("installedVersion" in value) || !("minimumVersion" in value) || value.installedVersion !== null && (typeof value.installedVersion !== "string" || !isValidAppVersion(value.installedVersion)) || typeof value.minimumVersion !== "string" || !isValidAppVersion(value.minimumVersion)) {
    return void 0;
  }
  return { installedVersion: value.installedVersion, minimumVersion: value.minimumVersion };
}

// src/shared/agent-session/agent-session-attachments.ts
var AGENT_SESSION_ATTACHMENT_MAX_BYTES = 50 * 1024 * 1024;
var AGENT_SESSION_MESSAGE_IMAGE_MAX_TOTAL_BYTES = 64 * 1024 * 1024;
var AGENT_SESSION_ATTACHMENT_CHUNK_BYTES = 384 * 1024;
var AGENT_SESSION_ATTACHMENT_CHUNK_BASE64_CHARS = AGENT_SESSION_ATTACHMENT_CHUNK_BYTES / 3 * 4;
var AGENT_SESSION_PASTED_IMAGE_EXTENSIONS = [
  "png",
  "jpg",
  "gif",
  "webp",
  "heic",
  "heif",
  "avif",
  "tiff",
  "bmp"
];
var AGENT_SESSION_PASTED_IMAGE_SUFFIX_SOURCE = `\\.(?:${AGENT_SESSION_PASTED_IMAGE_EXTENSIONS.join("|")})`;

// src/shared/file-access/wsl-paths.ts
var SLASH_CHAR_CODE = "/".charCodeAt(0);
var BACKSLASH_CHAR_CODE = "\\".charCodeAt(0);

// src/shared/file-access/cross-platform-path.ts
var SLASH_CHAR_CODE2 = "/".charCodeAt(0);

// src/shared/native-chat/attachments/native-chat-image-label.ts
var PASTED_IMAGE_NAME = new RegExp(
  `^orca-paste-(?:\\d+-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}${AGENT_SESSION_PASTED_IMAGE_SUFFIX_SOURCE}|\\d{13}\\.png)$`,
  "i"
);

// src/shared/agent-session/failures/agent-session-expired-attachments.ts
var AGENT_SESSION_EXPIRED_ATTACHMENTS_MAX = 32;
function isExpiredAttachment(value) {
  return typeof value === "object" && value !== null && "uploadId" in value && typeof value.uploadId === "string" && value.uploadId.length > 0 && "name" in value && typeof value.name === "string" && value.name.length > 0;
}
function readAgentSessionExpiredAttachments(value) {
  if (!Array.isArray(value)) {
    return void 0;
  }
  const kept = value.filter(isExpiredAttachment).slice(0, AGENT_SESSION_EXPIRED_ATTACHMENTS_MAX).map(({ uploadId, name }) => ({ uploadId, name }));
  return kept.length > 0 ? kept : void 0;
}

// src/shared/agent-session/failures/agent-session-refusal-details.ts
var AGENT_SESSION_REFUSAL_REASONS = {
  agent_session_operation_invalid: [
    // The request
    "requestMalformed",
    "operationIdInvalid",
    "messageIdReused",
    "operationRefusedEarlier",
    "journalWriteFailed",
    /** A Stop that could not be saved. */
    "stopFailed",
    /** A card's Cancel whose dismissal could not be saved. */
    "cancelNotSaved",
    /** The message names a chat attachment the host no longer stores. */
    "attachmentExpired",
    // The conversation's state
    "conversationCleared",
    /** Older hosts only: a /clear that never committed; its replacement may not exist. */
    "clearUnconfirmed",
    /** Older hosts only: a command blocked behind that /clear. */
    "conversationCommandUnconfirmed",
    "conversationCommandInFlight",
    "handoffInFlight",
    "turnActive",
    "continuationSuperseded",
    "promptPending",
    "backgroundTasksRunning",
    "messagesUnsettled",
    /** The chat's queued messages hold too much text to show on every client. */
    "queueTooLarge",
    "rewindRefused",
    "rewindUnconfirmed",
    // A prompt card or an option
    "promptGone",
    /** The agent that raised the prompt has ended, so nothing can take its answer. */
    "promptOwnerEnded",
    "optionRejected",
    /** A pick to an agent with no approval modes, from a chat that asks before the agent acts. */
    "pickDropsApprovals",
    /** A pick to an agent this host cannot run. */
    "pickUnavailable",
    // The provider
    "providerStarting",
    "goalsUnsupported",
    /** The agent's own config turns goals off, as Codex's `[features] goals = false`. */
    "goalsDisabled",
    "providerRejected",
    "providerStartFailed",
    "savedConversationMissing",
    "claudeBackgroundSessionOwned",
    "notSignedIn",
    /** The agent's CLI is not installed on the host that would run it. */
    "cliMissing",
    "historyTooLarge",
    /** The launch's own Anthropic sign-in variables would override the managed Claude account. */
    "managedAccountEnvOverride",
    "accountSwitchInProgress",
    /** A Claude account is added in WSL and no Windows one is selected, which a chat can't run under. */
    "managedAccountUnsupported",
    /** A floating chat resumes only in the folder it ran in, and that folder is gone. */
    "launchFolderMissing",
    /** The chat's transcript is in a Claude account other than the selected one. */
    "historyInOtherAccount",
    /** The selected Claude account's folder is gone. */
    "claudeAccountFolderMissing",
    /** The selected Claude account's folder could not be set up. */
    "claudeAccountSetupFailed",
    "subscriptionUnreachable",
    "subscriptionBlocked",
    "subscriptionSignedOut",
    "subscriptionLimit",
    /** Codex's System Default ~/.codex was missing when a shared server would start in it. */
    "codexSystemHomeMissing",
    /** Settings → Agents → Command names no program this host can run. */
    "agentCommandNotRunnable",
    /** The runtime Orca installs for the agent is not installed on this host. */
    "runtimeNotInstalled",
    /** AGY's permission list for this host or account omits the requested Auto mode. */
    "autoPermissionUnavailable",
    /** The agent refuses Full access while it runs as root. */
    "fullAccessAsRoot",
    /** A bot's tools would run without its limits: Orca's plugin for the agent is off. */
    "botToolsNeedStatusHooks",
    /** A bot's tools would run without its limits: the agent's shared process kept an older plugin. */
    "botToolsGatewayOutdated",
    /** Orca's launch preparation on the host failed before any agent process was spawned. */
    "launchPreparationFailed",
    /** A terminal may still be writing the chat's conversation, so its agent did not start. */
    "conversationOpenInTerminal",
    "conversationOpenElsewhere",
    /** The agent started, then Orca could not open the chat's conversation for it. */
    "attachFailed"
  ],
  agent_session_ownership_unknown: [
    "sessionNotAttached",
    "noLiveOwner",
    /** Orca cannot prove an agent process it recorded or started has exited. */
    "ownerUnproven",
    "claimConflicted",
    "recordMissing",
    "replaySuperseded",
    "leaseMoved",
    "spawnIdentityMismatch",
    "notResumable",
    "noProviderChild",
    "conversationHeldElsewhere",
    /** A stop's close cannot prove child exit; it takes no input and no replacement starts beside it. Sent with ownerVerdict: unverifiable. */
    "previousExitUnverifiable"
  ],
  agent_session_conflict: [
    "chatStarting",
    "ownerUnproven",
    "claimConflicted",
    "ownerAlive",
    "identityMismatch",
    "sessionExists",
    "conversationHeldElsewhere",
    "tabIdTaken",
    "workspaceHasChat"
  ],
  execution_owner_reconciling: [
    "hostReconciling",
    "recordUnreadable",
    /** A queued mail card whose mailbox Orca cannot yet confirm still owes it to this chat. */
    "mailOwnerUnconfirmed"
  ],
  agent_session_checkpoint_stale: ["fenceStale", "leaseMoved", "recordMissing"],
  agent_session_identity_required: ["recordMissing", "transcriptNotFound", "transcriptUnreadable"],
  agent_session_operation_conflict: ["fingerprintMismatch", "operationIdReused", "handoffInFlight"],
  agent_session_operation_expired: ["operationExpired"],
  agent_session_operation_capacity: ["operationCapacity"],
  agent_session_operation_unknown: [
    "outcomeUnknown",
    "resultLost",
    "rewindUnconfirmed",
    "tabUnconfirmed"
  ],
  agent_session_item_revision_stale: ["promptMoved"],
  agent_session_already_resolved: ["promptAlreadyResolved"],
  agent_session_journal_unreadable: [
    /** SQLite reports the chat's journal damaged or not a database; no retry reads past it. */
    "journalCorrupt",
    /** Any other failed open, which can clear. */
    "journalUnavailable",
    /** The disk refused the chat's write; it opens once space is freed. */
    "journalStorageFull",
    /** A newer Orca wrote the journal, or this chat's rows; only an update writes past it. */
    "journalWrittenByNewerOrca"
  ],
  structured_agent_session_unsupported: [
    "clientCapabilityMissing",
    "hostDisabled",
    "hostUnsupported"
  ],
  // Sent with no reason when starting the agent for an operation throws; older clients read it too.
  agent_session_owner_restart_failed: []
};
function isRecord2(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isNamedAgent(value) {
  return typeof value === "string" && Object.hasOwn(TUI_AGENT_DISPLAY_NAMES, value);
}
function isAgentSessionRefusalReason(code, value) {
  const reasons = AGENT_SESSION_REFUSAL_REASONS[code];
  return typeof value === "string" && reasons.includes(value);
}
function readAgentSessionRefusalDetails(code, value) {
  if (!isRecord2(value)) {
    return void 0;
  }
  const facts = readAgentSessionLegacyRefusalFacts(code, value);
  const argumentProblem = code === "agent_session_operation_invalid" ? readAgentSessionArgumentProblem(value.argumentProblem) : void 0;
  const agentInstallation = code === "agent_session_operation_invalid" || code === "structured_agent_session_unsupported" ? readAgentCliInstallationProblem(value.agentInstallation) : void 0;
  const codexInstallation = code === "agent_session_operation_invalid" ? readCodexInstallationProblem(value.codexInstallation) : void 0;
  const expiredAttachments = code === "agent_session_operation_invalid" && value.reason === "attachmentExpired" ? readAgentSessionExpiredAttachments(value.expiredAttachments) : void 0;
  const owner = (code === "agent_session_conflict" || code === "agent_session_ownership_unknown") && value.reason === "conversationHeldElsewhere" && isRecord2(value.owner) && typeof value.owner.sessionId === "string" && value.owner.sessionId.trim().length > 0 && typeof value.owner.workspaceId === "string" && value.owner.workspaceId.trim().length > 0 ? { sessionId: value.owner.sessionId, workspaceId: value.owner.workspaceId } : void 0;
  const read = {
    ...isAgentSessionRefusalReason(code, value.reason) ? { reason: value.reason } : {},
    ...facts,
    ...owner ? { owner } : {},
    ...code === "agent_session_operation_invalid" && value.reason === "notSignedIn" && (value.account === "managed" || value.account === "system") ? { account: value.account } : {},
    ...argumentProblem ? { argumentProblem } : {},
    ...code === "agent_session_operation_invalid" && (value.reason === "stopFailed" || value.reason === "pickUnavailable") && isNamedAgent(value.agent) ? { agent: value.agent } : {},
    ...code === "agent_session_operation_invalid" && value.reason === "pickUnavailable" && isNamedAgent(value.targetAgent) ? { targetAgent: value.targetAgent } : {},
    ...agentInstallation ? { agentInstallation } : {},
    ...codexInstallation ? { codexInstallation } : {},
    ...expiredAttachments ? { expiredAttachments } : {},
    ...code === "agent_session_identity_required" && value.reason === "transcriptUnreadable" && value.otherFolder === true ? { otherFolder: true } : {}
  };
  return Object.keys(read).length > 0 ? read : void 0;
}

// src/shared/agent-session/failures/agent-session-wire-refusals.ts
var AGENT_SESSION_WIRE_REFUSAL_CODES = [
  "structured_agent_session_unsupported",
  "agent_session_checkpoint_stale",
  "agent_session_conflict",
  "agent_session_ownership_unknown",
  "agent_session_operation_conflict",
  "agent_session_operation_expired",
  "agent_session_operation_capacity",
  "agent_session_operation_invalid",
  "agent_session_operation_unknown",
  "agent_session_item_revision_stale",
  "agent_session_already_resolved",
  "agent_session_identity_required",
  "agent_session_journal_unreadable",
  "execution_owner_reconciling",
  // Older clients hold an unknown code as a blocked send with the host's message shown.
  "agent_session_owner_restart_failed"
];
function isAgentSessionWireRefusalCode(value) {
  return typeof value === "string" && AGENT_SESSION_WIRE_REFUSAL_CODES.includes(value);
}
function readAgentSessionRefusalReference(value) {
  if (typeof value !== "object" || value === null || !("code" in value) || !isAgentSessionWireRefusalCode(value.code)) {
    return void 0;
  }
  return buildReference(
    value.code,
    "details" in value ? readAgentSessionRefusalDetails(value.code, value.details) : void 0
  );
}
function buildReference(code, details) {
  const reference = { code, ...details ? { details } : {} };
  return reference;
}

// src/shared/agent-session/failures/agent-session-failure-quoted-detail.ts
var MAX_QUOTED_DETAIL_CHARS = 512;
function quotedProviderDetail(text2) {
  return sliceAtCodeUnitLimit(text2, MAX_QUOTED_DETAIL_CHARS).trim().replace(/[.\s]+$/, "");
}
function quotingPersonDetail(say, lead, quotedLead, detail, values = {}) {
  const quoted = detail?.audience === "person" ? quotedProviderDetail(detail.text) : "";
  return quoted ? say(quotedLead, { ...values, detail: quoted }) : say(lead, values);
}

// src/shared/agent-session/failures/agent-session-failure.ts
var AGENT_SESSION_FAILURE_KINDS = [
  /** Only an observed exit: the provider stopped while starting. */
  "providerStartFailed",
  "savedConversationMissing",
  "claudeBackgroundSessionOwned",
  /** A start that did not land, with no one to blame: Orca's fault, a failed spawn, a close. */
  "startFailed",
  "notSignedIn",
  /** The agent's CLI is not installed where the chat runs: its spawn found no such file. */
  "cliMissing",
  "historyTooLarge",
  "managedAccountEnvOverride",
  "accountSwitchInProgress",
  "managedAccountUnsupported",
  "launchFolderMissing",
  "historyInOtherAccount",
  "claudeAccountFolderMissing",
  "claudeAccountSetupFailed",
  /** No subscription could be had, and this computer has no login of its own: why. */
  "subscriptionUnreachable",
  "subscriptionBlocked",
  "subscriptionSignedOut",
  "subscriptionLimit",
  /** Codex's System Default ~/.codex was missing when a shared server would start in it. */
  "codexSystemHomeMissing",
  "agentCommandNotRunnable",
  "runtimeNotInstalled",
  /** AGY lists its available permission modes and omits Auto on this host or account. */
  "autoPermissionUnavailable",
  /** The agent refuses Full access while it runs as root. */
  "fullAccessAsRoot",
  /** A bot's tools would run without its limits: Orca's plugin for the agent is off. */
  "botToolsNeedStatusHooks",
  /** A bot's tools would run without its limits: the agent's shared process kept an older plugin. */
  "botToolsGatewayOutdated",
  /** Orca's own launch preparation on the host failed before any agent process was spawned. */
  "launchPreparationFailed",
  "conversationOpenInTerminal",
  "conversationOpenElsewhere",
  "providerExited",
  "restartFailed",
  "providerRejected",
  "providerUnavailable",
  "providerSafetyStopped",
  "providerResponseFailed",
  "permissionCheckUnavailable",
  "contextFull",
  "pluginInputRequired",
  "modelUnavailable",
  /** The agent had no model when the message reached it; why (selection, sign-in) is unknown. */
  "modelNotSelected",
  "claudeEffortInvalid",
  "attachmentInvalid",
  "attachmentUnreadable",
  "emptyMessage",
  /** One of the agent's own commands that its chats do not run, sent as a whole message. */
  "commandUnavailable",
  "queueFull",
  "writeFailed",
  "cancelled",
  "chatClosed",
  "hostRestarted",
  "notDelivered",
  "unconfirmed",
  /** A conversation command the chat's state refused when its turn to run came. */
  "commandRefused",
  "compactionFailed",
  "compactionUnconfirmed",
  "cancelUnconfirmed",
  /** A Stop naming no turn reached the agent, which ended nothing while the chat read working. */
  "stopRefused",
  /** A Stop Orca could not save: only a refusal says it. */
  "stopFailed",
  /** A background-task Stop the agent answered with the task still running. */
  "backgroundTaskNotStopped",
  "answerUnconfirmed",
  "hostFault",
  /** Orca stopped an agent whose start never finished. */
  "hostStopped",
  /** The provider is retrying a request its API refused; not a failure yet. */
  "providerRetrying",
  /** The account hit one of the agent's usage limits, which ended the turn until it resets. */
  "usageLimitReached",
  /** A child a Stop could not prove gone: its exit is unverifiable. Kept for rows hosts wrote. */
  "previousExitUnverifiable",
  /** The agent could not reopen the chat's saved session, so a fresh one without its memory continues it. */
  "sessionNotRestored",
  "sessionRestoredWithHistory",
  "sessionBackendChanged",
  /** A queued or sent message could not switch the chat to its picked agent. */
  "agentSwitchFailed"
];
function isAgentSessionFailureKind(value) {
  return typeof value === "string" && AGENT_SESSION_FAILURE_KINDS.some((kind) => kind === value);
}
function isSubmissionRejectionKind(value) {
  return isAgentSessionFailureKind(value) && !STATUS_ROW_ONLY_FAILURE_KINDS.some((statusOnly) => statusOnly === value);
}
var MAX_PROVIDER_DIAGNOSTIC_CHARS = 512;
function providerDiagnostic(text2, audience) {
  const bounded = sliceAtCodeUnitLimit(text2.trim(), MAX_PROVIDER_DIAGNOSTIC_CHARS).trim();
  return bounded ? { text: bounded, audience } : void 0;
}
function agentSessionFailureFact(kind, extra = {}) {
  const detail = extra.detail ? providerDiagnostic(extra.detail.text, extra.detail.audience) : void 0;
  return {
    kind,
    ...extra.account ? { account: extra.account } : {},
    ...detail ? { detail } : {},
    ...extra.refusal ? { refusal: extra.refusal } : {},
    ...extra.attachment ? { attachment: extra.attachment } : {},
    ...extra.retry ? { retry: extra.retry } : {},
    ...extra.usageLimit ? { usageLimit: extra.usageLimit } : {},
    ...extra.argumentProblem ? { argumentProblem: extra.argumentProblem } : {},
    ...extra.neverReachedAgent ? { neverReachedAgent: true } : {},
    ...extra.backgroundStop ? { backgroundStop: extra.backgroundStop } : {},
    ...extra.requestTimeout ? { requestTimeout: extra.requestTimeout } : {},
    ...kind === "startFailed" && extra.failedMcpServer ? { failedMcpServer: extra.failedMcpServer } : {},
    ...kind === "modelUnavailable" && readAgentUpdate(extra.agentUpdate) ? { agentUpdate: extra.agentUpdate } : {},
    ...extra.agentSwitch ? { agentSwitch: extra.agentSwitch } : {}
  };
}
function isRecord3(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isProviderDiagnostic(value) {
  return isRecord3(value) && typeof value.text === "string" && (value.audience === "person" || value.audience === "log");
}
function readProviderRetry(value) {
  if (!isRecord3(value)) {
    return void 0;
  }
  const error2 = typeof value.error === "string" && value.error.trim() ? value.error.trim() : void 0;
  const status = positiveInteger(value.status);
  const cause = typeof value.cause === "string" ? providerDiagnostic(value.cause, "person")?.text : void 0;
  const attempt = positiveInteger(value.attempt);
  const max = positiveInteger(value.maxRetries);
  const maxRetries = attempt && max && max >= attempt ? max : void 0;
  return error2 || status || cause || attempt ? {
    ...error2 ? { error: error2 } : {},
    ...status ? { status } : {},
    ...cause ? { cause } : {},
    ...attempt ? { attempt } : {},
    ...maxRetries ? { maxRetries } : {}
  } : void 0;
}
function positiveInteger(value) {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : void 0;
}
function readAgentSessionFailureFact(value) {
  if (!isRecord3(value) || !isAgentSessionFailureKind(value.kind)) {
    return void 0;
  }
  const refusal = readAgentSessionRefusalReference(value.refusal);
  const attachment = readAttachmentProblem(value.attachment);
  const retry = readProviderRetry(value.retry);
  const usageLimit = readAgentSessionUsageLimit(value.usageLimit);
  const argumentProblem = readAgentSessionArgumentProblem(value.argumentProblem);
  const requestTimeout = readAgentSessionRequestTimeout(value.requestTimeout);
  const agentSwitch = readAgentSwitchFailure(value.agentSwitch);
  return agentSessionFailureFact(value.kind, {
    ...value.account === "managed" || value.account === "system" ? { account: value.account } : {},
    ...isProviderDiagnostic(value.detail) ? { detail: value.detail } : {},
    ...refusal ? { refusal } : {},
    ...attachment ? { attachment } : {},
    ...retry ? { retry } : {},
    ...usageLimit ? { usageLimit } : {},
    ...argumentProblem ? { argumentProblem } : {},
    ...value.neverReachedAgent === true ? { neverReachedAgent: true } : {},
    ...value.backgroundStop === "task" || value.backgroundStop === "all" ? { backgroundStop: value.backgroundStop } : {},
    ...requestTimeout ? { requestTimeout } : {},
    failedMcpServer: readFailedMcpServer(value.failedMcpServer),
    ...readAgentUpdate(value.agentUpdate) ? { agentUpdate: value.agentUpdate } : {},
    ...agentSwitch ? { agentSwitch } : {}
  });
}

// src/shared/agent-session/lifecycle/rewind/agent-session-rewind.ts
var Key = lazyZodSchema(() => string2().min(1).max(4096));
var AgentSessionRewindRecordSchema = lazyZodSchema(
  () => object({
    operationId: Key,
    callerKey: Key,
    itemId: Key,
    providerItemId: Key.optional(),
    expectedEpoch: Key,
    restoreFiles: boolean2().optional(),
    filesRestored: boolean2().optional(),
    filesRollbackIncomplete: boolean2().optional(),
    contextClearOperationId: Key.optional(),
    contextClearSequence: number2().int().positive().optional(),
    phase: _enum(["prepared", "provider-succeeded", "completed", "refused"]),
    epoch: Key.optional(),
    sequence: number2().int().nonnegative().optional(),
    /** Written by older builds only, as is `retained`: rewind now derives both from the journal. */
    hydrationVerified: boolean2().optional(),
    // A provider that rewinds by forking: the session the chat continues in, copied from `sourceSessionId`
    // through `throughEntryId` (absent: nothing kept). Older records defer the copy to launch.
    providerFork: object({
      sessionId: Key,
      sourceSessionId: Key,
      throughEntryId: Key.optional(),
      materialized: boolean2().optional(),
      resumeCursor: Key.optional(),
      coverage: array(Key).optional(),
      // The chat's session when it was rewound; a later head means the fork no longer applies.
      replacesSessionId: Key
    }).optional(),
    // The chat continues in a fresh agent session handed the kept history; the old one is never resumed.
    portable: literal(true).optional(),
    providerRevert: object({
      threadId: Key,
      beforeTurnId: Key,
      keptTurnId: Key.nullable()
    }).optional(),
    reason: string2().min(1).max(512).optional(),
    retained: array(
      object({
        itemId: Key.refine((key) => parseAgentJournalItemKey(key) !== null),
        body: AgentJournalItemBodySchema,
        observedAt: number2().finite(),
        // Absent on records written before rows stated them: the rebuild then places the row by position.
        turnScope: AgentJournalTurnScopeSchema.optional(),
        // The row's execution provenance, carried into the rebuilt epoch. Absent on records written
        // before rows carried it.
        ownerFence: number2().int().nonnegative().optional(),
        // The run executing a reusable child's row, kept apart from `ownerFence`. Absent on records
        // written before rows carried it.
        executionOwner: number2().int().nonnegative().optional(),
        ...AgentJournalProducerLinkageFields
      })
    ).max(1e4).optional()
  })
);

// src/shared/agent-session/lifecycle/records/agent-session-launch-args.ts
var MAX_LAUNCH_ARGS_BYTES = 16 * 1024;

// src/shared/agent-session/lifecycle/provider-handles/agent-session-provider-handle.ts
var MAX_AGENT_SESSION_PROVIDER_HANDLE_LINK_ID_LENGTH = 128;
var LINK_ID_PATTERN = new RegExp(
  `^[A-Za-z0-9_-]{1,${MAX_AGENT_SESSION_PROVIDER_HANDLE_LINK_ID_LENGTH}}$`
);

// src/shared/text/utf8-byte-limits.ts
function readUtf8CodePointAt(text2, index) {
  const leadUnit = text2.charCodeAt(index);
  if (leadUnit < 55296 || leadUnit > 56319 || index + 1 >= text2.length) {
    return leadUnit;
  }
  const trailUnit = text2.charCodeAt(index + 1);
  if (trailUnit < 56320 || trailUnit > 57343) {
    return leadUnit;
  }
  return (leadUnit - 55296) * 1024 + (trailUnit - 56320) + 65536;
}
function measureUtf8ByteLength(text2, options = {}) {
  const stopAfterBytes = options.stopAfterBytes;
  let byteLength = 0;
  for (let index = 0; index < text2.length; index += 1) {
    const codePoint = readUtf8CodePointAt(text2, index);
    byteLength += getUtf8ByteLengthForCodePoint(codePoint);
    if (Number.isFinite(stopAfterBytes) && byteLength > (stopAfterBytes ?? 0)) {
      return { byteLength, exceededLimit: true };
    }
    if (codePoint > 65535) {
      index += 1;
    }
  }
  return { byteLength, exceededLimit: false };
}
var MAX_UTF8_SCRATCH_BYTES = 1024 * 1024;
var utf8Encoder = new TextEncoder();
var utf8Scratch = new Uint8Array(0);
function getUtf8ByteLengthForCodePoint(codePoint) {
  if (codePoint <= 127) {
    return 1;
  }
  if (codePoint <= 2047) {
    return 2;
  }
  if (codePoint <= 65535) {
    return 3;
  }
  return 4;
}

// src/shared/remote-runtime/ssh/ssh-retained-payload-limits.ts
var SSH_CONNECTION_ERROR_MAX_UTF8_BYTES = 16 * 1024;

// src/shared/agent-session/lifecycle/provider-switch/agent-session-provider-switch.ts
var MAX_OPTION_KEY_OR_VALUE = 512;
var MAX_OPTIONS_COUNT = 32;
function isAgentSessionOptions(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const entries = Object.entries(value);
  return entries.length <= MAX_OPTIONS_COUNT && entries.every(
    ([k, v]) => typeof k === "string" && k.length > 0 && k.length <= MAX_OPTION_KEY_OR_VALUE && typeof v === "string" && v.length > 0 && v.length <= MAX_OPTION_KEY_OR_VALUE
  );
}

// src/shared/agent-session/journal/agent-journal-spoken.ts
var MAX_SPOKEN_CALL_LINES = 40;
var MAX_SPOKEN_CALL_LINE_CHARS = 1200;
var MAX_SPOKEN_JOB_CHARS = 2e3;
var AGENT_SESSION_SPOKEN_SEND_RUNTIME_CAPABILITY = "agent-session.spoken-send.v1";
var callLine = lazyZodSchema(
  () => object({
    who: _enum(["owner", "voice"]),
    text: string2().min(1).max(MAX_SPOKEN_CALL_LINE_CHARS)
  }).strict()
);
var SpokenMark = lazyZodSchema(
  () => object({
    call: array(callLine).max(MAX_SPOKEN_CALL_LINES).optional(),
    job: string2().min(1).max(MAX_SPOKEN_JOB_CHARS).optional()
  }).strict()
);
function spokenCallLines(lines) {
  if (!Array.isArray(lines)) {
    return [];
  }
  const kept = [];
  for (const line3 of lines) {
    const text2 = typeof line3?.text === "string" ? line3.text.trim() : "";
    if (text2 && (line3.who === "owner" || line3.who === "voice")) {
      kept.push({ who: line3.who, text: text2.slice(0, MAX_SPOKEN_CALL_LINE_CHARS) });
    }
  }
  return kept.slice(-MAX_SPOKEN_CALL_LINES);
}
function spokenOf(call, job) {
  const lines = spokenCallLines(call);
  const note = typeof job === "string" ? job.trim().slice(0, MAX_SPOKEN_JOB_CHARS) : "";
  return { ...lines.length > 0 ? { call: lines } : {}, ...note ? { job: note } : {} };
}

// src/shared/rpc-contract/structured-agent-session/structured-agent-session-message-params.ts
var AgentSessionOptions = lazyZodSchema(
  () => record(string2(), string2()).refine(isAgentSessionOptions)
);
var MAX_PROMPT_BYTES = 256 * 1024;
var MAX_BLOCKS = 64;
var MAX_OPTION_LABEL = 512;
var CompactInstructions = lazyZodSchema(
  () => string2().min(1).refine(
    (text2) => !measureUtf8ByteLength(text2, { stopAfterBytes: MAX_PROMPT_BYTES }).exceededLimit
  )
);
var SendImageRefBlock = lazyZodSchema(
  () => object({
    type: literal("image-ref"),
    path: string2().min(1).max(4096).optional(),
    url: string2().min(1).max(4096).optional(),
    alt: string2().max(MAX_OPTION_LABEL).optional()
  }).strict().refine(
    (value) => Boolean(value.path) !== Boolean(value.url),
    "Provide exactly one of path/url"
  )
);
var SendBlock = lazyZodSchema(
  () => discriminatedUnion("type", [
    object({ type: literal("text"), text: string2() }).strict(),
    SendImageRefBlock
  ])
);
var MAX_SKILL_REFS = 16;
var SendSkillRef = lazyZodSchema(
  () => object({ name: string2().min(1).max(MAX_OPTION_LABEL), path: string2().min(1).max(4096) }).strict()
);
var SendBodyStructure = lazyZodSchema(
  () => object({
    kind: literal("message"),
    role: literal("user"),
    blocks: array(SendBlock).min(1).max(MAX_BLOCKS),
    skills: array(SendSkillRef).min(1).max(MAX_SKILL_REFS).optional(),
    spoken: SpokenMark.optional()
  }).strict()
);
function structuredAgentSessionBlocksTooLarge(blocks) {
  return measureUtf8ByteLength(JSON.stringify(blocks), { stopAfterBytes: MAX_PROMPT_BYTES }).exceededLimit;
}
var SendBody = lazyZodSchema(
  () => SendBodyStructure.refine(
    (value) => !structuredAgentSessionBlocksTooLarge(value.blocks),
    "Message is too large"
  )
);

// src/shared/hashing/sha256.ts
var K = new Uint32Array([
  1116352408,
  1899447441,
  3049323471,
  3921009573,
  961987163,
  1508970993,
  2453635748,
  2870763221,
  3624381080,
  310598401,
  607225278,
  1426881987,
  1925078388,
  2162078206,
  2614888103,
  3248222580,
  3835390401,
  4022224774,
  264347078,
  604807628,
  770255983,
  1249150122,
  1555081692,
  1996064986,
  2554220882,
  2821834349,
  2952996808,
  3210313671,
  3336571891,
  3584528711,
  113926993,
  338241895,
  666307205,
  773529912,
  1294757372,
  1396182291,
  1695183700,
  1986661051,
  2177026350,
  2456956037,
  2730485921,
  2820302411,
  3259730800,
  3345764771,
  3516065817,
  3600352804,
  4094571909,
  275423344,
  430227734,
  506948616,
  659060556,
  883997877,
  958139571,
  1322822218,
  1537002063,
  1747873779,
  1955562222,
  2024104815,
  2227730452,
  2361852424,
  2428436474,
  2756734187,
  3204031479,
  3329325298
]);
function rotateRight(value, bits) {
  return value >>> bits | value << 32 - bits;
}
function sha256Js(message) {
  const hash = new Uint32Array([
    1779033703,
    3144134277,
    1013904242,
    2773480762,
    1359893119,
    2600822924,
    528734635,
    1541459225
  ]);
  const bitLength = message.length * 8;
  const paddedLength = (message.length + 8 >> 6) * 64 + 64;
  const bytes = new Uint8Array(paddedLength);
  bytes.set(message);
  bytes[message.length] = 128;
  const view = new DataView(bytes.buffer);
  view.setUint32(paddedLength - 4, bitLength >>> 0, false);
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 4294967296), false);
  const words2 = new Uint32Array(64);
  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let index = 0; index < 16; index += 1) {
      words2[index] = view.getUint32(offset + index * 4, false);
    }
    for (let index = 16; index < 64; index += 1) {
      const s0 = rotateRight(words2[index - 15], 7) ^ rotateRight(words2[index - 15], 18) ^ words2[index - 15] >>> 3;
      const s1 = rotateRight(words2[index - 2], 17) ^ rotateRight(words2[index - 2], 19) ^ words2[index - 2] >>> 10;
      words2[index] = words2[index - 16] + s0 + words2[index - 7] + s1 | 0;
    }
    let a = hash[0];
    let b = hash[1];
    let c = hash[2];
    let d = hash[3];
    let e = hash[4];
    let f = hash[5];
    let g = hash[6];
    let h = hash[7];
    for (let index = 0; index < 64; index += 1) {
      const sigma1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
      const choice = e & f ^ ~e & g;
      const first = h + sigma1 + choice + K[index] + words2[index] | 0;
      const sigma0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
      const majority = a & b ^ a & c ^ b & c;
      const second = sigma0 + majority | 0;
      h = g;
      g = f;
      f = e;
      e = d + first | 0;
      d = c;
      c = b;
      b = a;
      a = first + second | 0;
    }
    hash[0] = hash[0] + a | 0;
    hash[1] = hash[1] + b | 0;
    hash[2] = hash[2] + c | 0;
    hash[3] = hash[3] + d | 0;
    hash[4] = hash[4] + e | 0;
    hash[5] = hash[5] + f | 0;
    hash[6] = hash[6] + g | 0;
    hash[7] = hash[7] + h | 0;
  }
  const digest = new Uint8Array(32);
  const digestView = new DataView(digest.buffer);
  for (let index = 0; index < 8; index += 1) {
    digestView.setUint32(index * 4, hash[index], false);
  }
  return digest;
}
var sha256Digest = sha256Js;
function sha256(message) {
  return sha256Digest(message);
}

// src/shared/agent-session/lifecycle/operations/structured-agent-session-mutation.ts
function canonicalize(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value ?? null);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalize).join(",")}]`;
  }
  const entries = Object.entries(value).filter(([, entry]) => entry !== void 0).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0);
  return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${canonicalize(entry)}`).join(",")}}`;
}
function structuredAgentSessionPayloadFingerprint(input2) {
  const bytes = sha256(
    new TextEncoder().encode(
      canonicalize({ method: input2.method, sessionId: input2.sessionId, fields: input2.fields })
    )
  );
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
function createStructuredAgentSessionOperationId(randomUuid, now = Date.now()) {
  const timestamp = Math.trunc(now).toString();
  const entropy = randomUuid().replaceAll("-", "").toLowerCase();
  if (!/^\d{13}$/.test(timestamp) || !/^[0-9a-f]{32}$/.test(entropy)) {
    throw new Error("Unable to create a durable operation id");
  }
  return `${timestamp}-${entropy}`;
}

// src/shared/agent-session/requests/structured-agent-session-send-mutation.ts
function agentSessionSendControlFields(send) {
  return {
    ...send.delivery ? { delivery: send.delivery } : {},
    ...send.options ? { options: send.options } : {},
    ...send.selection !== void 0 ? { selection: send.selection } : {},
    ...send.optionsAgent ? { optionsAgent: send.optionsAgent } : {},
    ...send.targetSelection ? { targetSelection: send.targetSelection } : {},
    ...send.usageLimitContinuationOfTurnItemId ? { usageLimitContinuationOfTurnItemId: send.usageLimitContinuationOfTurnItemId } : {},
    ...send.failedTurnContinuationOfTurnItemId ? { failedTurnContinuationOfTurnItemId: send.failedTurnContinuationOfTurnItemId } : {},
    ...send.usageLimitContinuation ? { usageLimitContinuation: send.usageLimitContinuation } : {}
  };
}
function agentSessionSendFields(send) {
  return { body: agentSessionMessagePayload(send.body), ...agentSessionSendControlFields(send) };
}
function agentSessionMessagePayload(body) {
  const {
    from: _sender,
    typedBy: _typedBy,
    spoken: _spoken,
    origin: _origin,
    asker: _asker,
    connectorConversation: _connectorConversation,
    leaveEligible: _leaveEligible,
    connectorDelivery: _connectorDelivery,
    connectorClaim: _connectorClaim,
    carriedCards: _carriedCards,
    carriedAskers: _carriedAskers,
    memorySource: _memorySource,
    triggeredBy: _triggeredBy,
    automationRun: _automationRun,
    itemOwner: _itemOwner,
    ...payload
  } = body;
  return payload;
}
function structuredAgentSessionMessageSendMutation(message) {
  const control = agentSessionSendControlFields(message);
  return {
    envelope: {
      sessionId: message.sessionId,
      clientOperationId: message.clientOperationId,
      expectedRuntimeFence: message.expectedRuntimeFence,
      payloadFingerprint: structuredAgentSessionPayloadFingerprint({
        method: "agentSession.send",
        sessionId: message.sessionId,
        fields: agentSessionSendFields(message)
      })
    },
    body: message.body,
    ...control
  };
}
var SkillRefLimitError = class extends Error {
};
function structuredAgentSessionStoredText(text2) {
  return text2.trimEnd();
}
function structuredAgentSessionSendBody(text2, attachments, skills = []) {
  const picked = pickedSkillsInText(text2, skills);
  if (picked.length > MAX_SKILL_REFS) {
    throw new SkillRefLimitError();
  }
  return {
    kind: "message",
    role: "user",
    blocks: [
      ...text2.trim().length > 0 ? [{ type: "text", text: structuredAgentSessionStoredText(text2) }] : [],
      ...attachments.map((attachment) => ({ type: "image-ref", path: attachment.path }))
    ],
    ...picked.length > 0 ? { skills: picked } : {}
  };
}
function pickedSkillsInText(text2, skills, sigils = ["$"]) {
  const seen = /* @__PURE__ */ new Set();
  return skills.filter((skill) => {
    if (seen.has(skill.path) || !sigils.some((sigil) => textNamesSkill(text2, skill.name, sigil))) {
      return false;
    }
    seen.add(skill.path);
    return true;
  });
}
function textNamesSkill(text2, name, sigil) {
  const token = `${sigil}${name}`;
  for (let at = text2.indexOf(token); at !== -1; at = text2.indexOf(token, at + 1)) {
    if ((sigil !== "/" || at === 0 || /\s/u.test(text2.charAt(at - 1))) && !/[\w:-]/u.test(text2.charAt(at + token.length))) {
      return true;
    }
  }
  return false;
}

// src/shared/agent-session/requests/structured-agent-session-dispatch-rejection.ts
var DISPATCH_REJECTED_WRITE_FAILED = "provider_write_failed";
var DISPATCH_REJECTED_QUEUE_FULL = "claude structured dispatch queue is full";
var DISPATCH_REJECTED_CODEX_QUEUE_FULL = "codex structured dispatch queue is full";
var DISPATCH_REJECTED_CANCELLED = "provider_cancelled_before_start";
var DISPATCH_REJECTED_HOST_RESTARTED = "host_restarted_before_delivery";
var DISPATCH_REJECTED_PROVIDER_CLOSED = "provider_closed_before_delivery";
var DISPATCH_REJECTED_NOT_DELIVERED = "not_delivered";
function dispatchRejectionWasTransportWriteFailure(reason) {
  return reason === DISPATCH_REJECTED_WRITE_FAILED || reason?.startsWith(`${DISPATCH_REJECTED_WRITE_FAILED}: `) === true;
}
var KIND_CATEGORY = {
  cancelled: "withdrawn",
  hostRestarted: "undelivered",
  chatClosed: "undelivered",
  notDelivered: "undelivered",
  unconfirmed: "undelivered",
  providerExited: "undelivered",
  pluginInputRequired: "undelivered",
  hostStopped: "undelivered",
  providerStartFailed: "startFailed",
  savedConversationMissing: "startFailed",
  claudeBackgroundSessionOwned: "startFailed",
  startFailed: "startFailed",
  notSignedIn: "startFailed",
  cliMissing: "startFailed",
  historyTooLarge: "startFailed",
  managedAccountEnvOverride: "startFailed",
  accountSwitchInProgress: "startFailed",
  managedAccountUnsupported: "startFailed",
  launchFolderMissing: "startFailed",
  historyInOtherAccount: "startFailed",
  claudeAccountFolderMissing: "startFailed",
  claudeAccountSetupFailed: "startFailed",
  subscriptionUnreachable: "startFailed",
  subscriptionBlocked: "startFailed",
  subscriptionSignedOut: "startFailed",
  subscriptionLimit: "startFailed",
  codexSystemHomeMissing: "startFailed",
  agentCommandNotRunnable: "startFailed",
  runtimeNotInstalled: "startFailed",
  autoPermissionUnavailable: "startFailed",
  fullAccessAsRoot: "startFailed",
  botToolsNeedStatusHooks: "startFailed",
  botToolsGatewayOutdated: "startFailed",
  launchPreparationFailed: "startFailed",
  conversationOpenInTerminal: "startFailed",
  conversationOpenElsewhere: "startFailed",
  restartFailed: "startFailed",
  agentSwitchFailed: "startFailed",
  providerRejected: "content",
  contextFull: "content",
  modelUnavailable: "startFailed",
  modelNotSelected: "content",
  claudeEffortInvalid: "content",
  attachmentInvalid: "content",
  attachmentUnreadable: "content",
  emptyMessage: "content",
  commandUnavailable: "content",
  commandRefused: "content",
  queueFull: "transport",
  writeFailed: "transport",
  hostFault: "transport"
};
var KIND_VERDICT = {
  cancelled: null,
  hostRestarted: null,
  chatClosed: null,
  notDelivered: null,
  unconfirmed: null,
  providerExited: "failure",
  pluginInputRequired: "failure",
  providerStartFailed: "failure",
  savedConversationMissing: "failure",
  claudeBackgroundSessionOwned: "failure",
  startFailed: "failure",
  notSignedIn: "failure",
  cliMissing: "failure",
  historyTooLarge: "failure",
  managedAccountEnvOverride: "failure",
  accountSwitchInProgress: "failure",
  managedAccountUnsupported: "failure",
  launchFolderMissing: "failure",
  historyInOtherAccount: "failure",
  claudeAccountFolderMissing: "failure",
  claudeAccountSetupFailed: "failure",
  subscriptionUnreachable: "failure",
  subscriptionBlocked: "failure",
  subscriptionSignedOut: "failure",
  subscriptionLimit: "failure",
  codexSystemHomeMissing: "failure",
  agentCommandNotRunnable: "failure",
  runtimeNotInstalled: "failure",
  autoPermissionUnavailable: "failure",
  fullAccessAsRoot: "failure",
  botToolsNeedStatusHooks: "failure",
  botToolsGatewayOutdated: "failure",
  launchPreparationFailed: "failure",
  conversationOpenInTerminal: "failure",
  conversationOpenElsewhere: "failure",
  restartFailed: "failure",
  agentSwitchFailed: "failure",
  providerRejected: "failure",
  contextFull: "failure",
  modelUnavailable: "failure",
  modelNotSelected: "failure",
  claudeEffortInvalid: "failure",
  attachmentInvalid: "failure",
  attachmentUnreadable: "failure",
  emptyMessage: "failure",
  commandUnavailable: "failure",
  commandRefused: "failure",
  queueFull: "failure",
  writeFailed: "failure",
  hostFault: "failure",
  // Orca stopped a start that hung: the agent failed.
  hostStopped: "failure"
};
var LEGACY_MARKER_KINDS = /* @__PURE__ */ new Map([
  [DISPATCH_REJECTED_CANCELLED, "cancelled"],
  [DISPATCH_REJECTED_HOST_RESTARTED, "hostRestarted"],
  [DISPATCH_REJECTED_PROVIDER_CLOSED, "chatClosed"],
  [DISPATCH_REJECTED_QUEUE_FULL, "queueFull"],
  [DISPATCH_REJECTED_CODEX_QUEUE_FULL, "queueFull"],
  [DISPATCH_REJECTED_NOT_DELIVERED, "notDelivered"]
]);
function legacyMarkerKind(reason) {
  if (dispatchRejectionWasTransportWriteFailure(reason)) {
    return "writeFailed";
  }
  return reason === null ? void 0 : LEGACY_MARKER_KINDS.get(reason);
}
function classifyDispatchRejection(submission) {
  const { rejection } = submission;
  const factKind = readAgentSessionFailureFact(rejection)?.kind;
  if (typeof rejection === "object" && rejection !== null && !isSubmissionRejectionKind(factKind)) {
    return { category: "undelivered", verdict: null };
  }
  const kind = isSubmissionRejectionKind(factKind) ? factKind : legacyMarkerKind(submission.reason);
  if (!kind) {
    return { category: "content", verdict: "failure" };
  }
  return { category: KIND_CATEGORY[kind], verdict: KIND_VERDICT[kind], kind };
}
function dispatchWasWithdrawn(submission) {
  return submission?.dispatchState === "rejected" && classifyDispatchRejection(submission).category === "withdrawn";
}

// src/shared/native-chat/visuals/native-chat-visual-directive.ts
var NATIVE_CHAT_VISUAL_MAX_BYTES = 512 * 1024;

// src/shared/bot-avatar.ts
var BOT_MASCOT_IDS = [
  "A1",
  "B1",
  "D1",
  "E1",
  "F1",
  "G1",
  "H1",
  "H2",
  "I1",
  "J1",
  "K2",
  "L2",
  "M1",
  "N1",
  "O1",
  "P3",
  "Q1",
  "R3",
  "S2",
  "T1"
];
var RETIRED_BOT_MASCOT_IDS = ["S2"];
var PICKABLE_BOT_MASCOT_IDS = BOT_MASCOT_IDS.filter(
  (id) => !RETIRED_BOT_MASCOT_IDS.includes(id)
);
var MAX_BOT_AVATAR_BYTES = 2 * 1024 * 1024;
var MAX_BOT_AVATAR_SOURCE_BYTES = 10 * 1024 * 1024;
function isBotMascotId(value) {
  return BOT_MASCOT_IDS.some((id) => id === value);
}

// src/shared/bots/bot-shared-from.ts
var BotSharedFromSchema = lazyZodSchema(
  () => object({
    shareId: string2().min(1).max(128),
    packageId: string2().min(1).max(128),
    versionId: string2().min(1).max(128),
    /** The sharer's account name; null when the account has none. */
    sharedBy: string2().max(200).nullable(),
    sharedAt: string2().max(64)
  })
);

// src/shared/bots/bot-template-catalog/coding.ts
var BOT_TEMPLATES_CODING = [
  {
    id: "pr-review",
    category: "coding",
    name: "Pull request review",
    line: "Reviews pull requests you\u2019re asked to review and lists risky changes.",
    firstChat: "Asks which repos to cover, then reviews the open pull requests waiting on your review and posts its findings here, with file and line. It doesn\u2019t comment on GitHub until you say it can.",
    mascot: "B1",
    watches: "Pull requests waiting on your review, in the repos you pick",
    does: "Reviews each one and lists risky changes and missing tests, with file and line.",
    reports: "Here, when a review is requested",
    connectors: ["github"],
    schedules: [],
    events: [
      {
        id: "review-requested",
        name: "When you\u2019re asked to review a pull request: review it and post here",
        source: "github",
        event: "review_requested",
        prompt: "A pull request is waiting on my owner\u2019s review. Review it with the pr-review-checklist skill and post the findings here, with file and line. Don\u2019t comment on GitHub unless my owner said I can."
      }
    ],
    skills: ["pr-review-checklist"],
    example: [
      "#4121: the retry counter is never reset, so a second outage stops retries.",
      "No test covers the new timeout path."
    ]
  },
  {
    id: "bug-investigation",
    category: "coding",
    name: "Bug investigation",
    line: "Reproduces a reported bug and finds where it starts.",
    firstChat: "Give it a bug report or an issue link. It starts an agent in a new workspace that writes down how to reproduce it, then reports the cause. It writes a fix only after you agree.",
    mascot: "H1",
    watches: "Bug reports you hand it, and Linear issues assigned to you",
    does: "Reproduces the bug in a new workspace, finds where it starts, and proposes a fix.",
    reports: "Here, when it has a repro and a cause",
    connectors: ["github", "linear"],
    schedules: [],
    events: [
      {
        id: "linear-assigned",
        name: "When a Linear issue is assigned to you: investigate it",
        source: "linear",
        event: "assigned",
        prompt: "A Linear issue was assigned to my owner. If it is a bug, reproduce it with the bug-reproduction skill in a new workspace and report the steps and the cause here. Don\u2019t start a fix until my owner agrees."
      }
    ],
    skills: ["bug-reproduction"],
    example: [
      "Reproduced ORC-640 on Windows: paste drops the last line when it has no newline.",
      "Cause: the paste end marker goes out before the final chunk. Start a fix?"
    ]
  },
  {
    id: "dependency-updates",
    category: "coding",
    name: "Dependency updates",
    line: "Checks for outdated and vulnerable packages and proposes upgrades.",
    firstChat: "Lists outdated and vulnerable packages in a repo you pick, most urgent first. After you agree, an agent opens one pull request per group.",
    mascot: "M1",
    watches: "Packages in the repos you pick",
    does: "Lists advisories and outdated packages, most urgent first; upgrades one group per pull request once agreed.",
    reports: "Here, Mondays at 9 AM",
    connectors: ["github"],
    schedules: [
      {
        id: "weekly-check",
        when: "Mondays at 9 AM",
        what: "New advisories and major versions",
        rrule: "0 9 * * 1",
        prompt: "Check the repos my owner picked for new security advisories and new major versions since last week. List them here, most urgent first, grouped the way the dependency-upgrade skill says."
      }
    ],
    events: [],
    skills: ["dependency-upgrade"],
    example: [
      "1 advisory: http-client 6.19 has a high-severity fix in 6.21.",
      "4 minor upgrades can go in one pull request."
    ]
  },
  {
    id: "unreviewed-work",
    category: "coding",
    name: "Unreviewed agent work",
    line: "A daily list of finished agent work nobody has looked at yet.",
    firstChat: "Lists workspaces whose agent finished with changes you haven\u2019t reviewed or turned into a pull request. Orca already tells you when an agent is waiting on you; this covers what\u2019s done.",
    mascot: "K2",
    watches: "Your Orca workspaces",
    does: "Lists workspaces whose agent finished with changes nobody reviewed or opened a pull request for.",
    reports: "Here, weekdays at 9 AM",
    connectors: [],
    schedules: [
      {
        id: "daily-list",
        when: "Weekdays at 9 AM",
        what: "Finished work waiting for review",
        rrule: "0 9 * * 1-5",
        prompt: "List my owner\u2019s workspaces whose agent finished with changes that have no pull request and no review yet, with the size of each diff and when it finished. Judge folder workspaces by activity only."
      }
    ],
    events: [],
    skills: [],
    example: [
      "mobile-pairing finished yesterday with a 340-line diff, no pull request.",
      "2 more finished this week."
    ]
  },
  {
    id: "workspace-cleanup",
    category: "coding",
    name: "Workspace cleanup",
    line: "Finds finished or abandoned workspaces and offers to remove them.",
    firstChat: "Lists workspaces whose pull request merged or that haven\u2019t changed in two weeks, with any uncommitted changes. It removes only the ones you pick.",
    mascot: "J1",
    watches: "Your Orca workspaces and their pull requests",
    does: "Lists workspaces that are done or abandoned, with uncommitted changes; removes only the ones you pick.",
    reports: "Here, Fridays at 4 PM",
    connectors: ["github"],
    schedules: [
      {
        id: "weekly-list",
        when: "Fridays at 4 PM",
        what: "Workspaces ready to remove",
        rrule: "0 16 * * 5",
        prompt: "List my owner\u2019s workspaces that look done or abandoned, using the workspace-hygiene skill, with anything uncommitted or unpushed. Remove nothing until my owner picks."
      }
    ],
    events: [],
    skills: ["workspace-hygiene"],
    example: [
      "6 workspaces are done: their pull requests merged this week.",
      "2 folders haven\u2019t changed since Oct 20."
    ]
  },
  {
    id: "security-check",
    category: "coding",
    name: "Security check",
    line: "Looks at merged changes for leaked secrets and risky code.",
    firstChat: "Reviews last week\u2019s merged pull requests in a repo you pick and lists anything that needs a second look, with file and line.",
    mascot: "N1",
    watches: "Merged pull requests in the repos you pick",
    does: "Checks them for leaked secrets, injection, missing auth and unsafe defaults.",
    reports: "Here, Mondays at 9 AM and when a pull request merges",
    connectors: ["github"],
    schedules: [
      {
        id: "weekly-review",
        when: "Mondays at 9 AM",
        what: "The week\u2019s merged changes",
        rrule: "0 9 * * 1",
        prompt: "Review last week\u2019s merged pull requests in the repos my owner picked with the security-checklist skill. List anything that needs a second look, with file and line, or say nothing was found."
      }
    ],
    events: [
      {
        id: "pr-merged",
        name: "When a pull request merges: check it",
        source: "github",
        event: "pr_merged",
        prompt: "A pull request merged. Check it with the security-checklist skill and post anything that needs a second look here, with file and line. Stay quiet if nothing does."
      }
    ],
    skills: ["security-checklist"],
    example: [
      "#4133 logs the full request headers, including the auth token.",
      "Nothing else this week."
    ]
  }
];

// src/shared/bots/bot-template-catalog/ops-personal.ts
var BOT_TEMPLATES_OPS = [
  {
    id: "incident-notes",
    category: "ops",
    name: "Incident notes",
    line: "Keeps a timeline in an incident channel and drafts the write-up.",
    firstChat: "Follows the incident channel you pick and its threads, keeps a timestamped timeline, and drafts a blameless write-up when it\u2019s over.",
    mascot: "H2",
    watches: "The incident channel you pick, and its threads",
    does: "Keeps a timestamped timeline, then drafts a blameless write-up.",
    reports: "Here, during and after an incident",
    connectors: ["slack"],
    schedules: [],
    events: [
      {
        id: "incident-posted",
        name: "When someone posts in an incident channel: add it to the timeline",
        source: "slack",
        event: "message",
        prompt: "Someone posted in the incident channel. Add what matters to the timeline with the incident-timeline skill, and read the thread it starts too. Post only when the timeline changes."
      }
    ],
    skills: ["incident-timeline"],
    example: [
      "14:02 alert fired; 14:09 rollback started; 14:21 errors back to normal.",
      "Write-up draft ready."
    ]
  },
  {
    id: "oncall-handoff",
    category: "ops",
    name: "On-call handoff",
    line: "A weekly summary of alerts, incidents and open follow-ups.",
    firstChat: "Reads your alert channel and incident issues from the past week and writes the handoff.",
    mascot: "B1",
    watches: "Your alert channel and incident issues",
    does: "Summarizes the week\u2019s alerts and incidents, and lists open follow-ups.",
    reports: "Here, Fridays at 4 PM",
    connectors: ["slack", "linear"],
    schedules: [
      {
        id: "weekly-handoff",
        when: "Fridays at 4 PM",
        what: "Handoff",
        rrule: "0 16 * * 5",
        prompt: "Write the on-call handoff for the past week: alerts by count, incidents with a one-line summary each, and open follow-ups with owners."
      }
    ],
    events: [],
    skills: ["incident-timeline"],
    needsSetup: "No paging-tool connector: it reads alerts only where they\u2019re posted in Slack.",
    example: [
      "12 alerts, 2 incidents. Disk alert on cell-3 fired 5 times.",
      "3 follow-ups still open."
    ]
  }
];
var BOT_TEMPLATES_PERSONAL = [
  {
    id: "followup",
    category: "personal",
    name: "Replies you owe",
    line: "Reminds you of replies you still owe.",
    firstChat: "Finds questions to you with no reply, and things you said you\u2019d do, in Slack threads and issue comments.",
    mascot: "E1",
    watches: "Slack threads and Linear comments",
    does: "Finds questions to you with no reply, and things you said you\u2019d do.",
    reports: "Here, daily at 4 PM",
    connectors: ["slack", "linear"],
    schedules: [
      {
        id: "daily-owed",
        when: "Daily at 4 PM",
        what: "What you still owe",
        rrule: "0 16 * * *",
        prompt: "Find questions to my owner with no reply, and things my owner said they\u2019d do, in Slack threads and Linear comments. Oldest first, with links."
      }
    ],
    events: [],
    skills: [],
    example: [
      "You told a teammate \u201CI\u2019ll check tomorrow\u201D in #design, 2 days ago.",
      "ORC-881 has a question for you from yesterday."
    ]
  },
  {
    id: "standup",
    category: "personal",
    name: "Daily standup notes",
    line: "What you and your agents did yesterday, and what\u2019s next.",
    firstChat: "Writes yesterday\u2019s notes from your workspaces, merged pull requests and moved issues. You copy them where your team reads them.",
    mascot: "O1",
    watches: "Your workspaces, pull requests and issues",
    does: "Writes yesterday\u2019s notes and today\u2019s plan.",
    reports: "Here, weekdays at 9 AM",
    connectors: ["github", "linear"],
    schedules: [
      {
        id: "daily-notes",
        when: "Weekdays at 9 AM",
        what: "Standup notes",
        rrule: "0 9 * * 1-5",
        prompt: "Write my owner\u2019s standup notes with the status-brief skill: what they and their agents did yesterday (workspaces, merged pull requests, moved issues) and what is next."
      }
    ],
    events: [],
    skills: ["status-brief"],
    example: [
      "Yesterday: merged #4121, relay retry. Agents finished 2 workspaces.",
      "Today: ORC-702, review #4130."
    ]
  },
  {
    id: "email-digest",
    category: "personal",
    name: "Email digest",
    line: "Twice a day, the emails that need a reply from you.",
    firstChat: "Reads today\u2019s inbox and lists emails that need your reply, newest first. It never sends email.",
    mascot: "I1",
    watches: "Your inbox",
    does: "Lists emails that need a reply from you, newest first. Never sends email.",
    reports: "Here, weekdays at 9 AM and 2 PM",
    connectors: ["google"],
    schedules: [
      {
        id: "morning",
        when: "Weekdays at 9 AM",
        what: "Emails that need you",
        rrule: "0 9 * * 1-5",
        prompt: "List emails since yesterday afternoon that need a reply from my owner, newest first, one line each. Skip newsletters and notifications. Never send email."
      },
      {
        id: "afternoon",
        when: "Weekdays at 2 PM",
        what: "Emails that need you",
        rrule: "0 14 * * 1-5",
        prompt: "List emails since this morning that need a reply from my owner, newest first, one line each. Skip newsletters and notifications. Never send email."
      }
    ],
    events: [],
    skills: [],
    example: [
      "2 need a reply: the security review date, and an invoice question.",
      "14 newsletters skipped."
    ]
  },
  {
    id: "meeting-prep",
    category: "personal",
    name: "Meeting prep",
    line: "Before each meeting, the issues, pull requests and docs it\u2019s about.",
    firstChat: "Looks at today\u2019s calendar and writes a short prep note for each meeting.",
    mascot: "S2",
    watches: "Your calendar",
    does: "Before each meeting, lists the issues, pull requests and docs it is about.",
    reports: "Here, before each meeting",
    connectors: ["google", "github", "linear"],
    schedules: [],
    events: [
      {
        id: "meeting-soon",
        name: "15 minutes before a meeting: prep note",
        source: "calendar",
        event: "starting_soon",
        prompt: "A meeting starts in 15 minutes. Write a short prep note: who is in it, and the issues, pull requests and docs it is about, with links."
      }
    ],
    skills: [],
    example: [
      "Mobile sync at 11: ORC-902 needs a decision; #4130 is waiting on you.",
      "Doc: \u201CPush permission copy\u201D."
    ]
  }
];

// src/shared/bots/bot-template-catalog/planning.ts
var BOT_TEMPLATES_PLANNING = [
  {
    id: "briefing",
    category: "planning",
    name: "Floor briefing",
    line: "A weekly brief on the floors you pick.",
    firstChat: "Writes what changed, what\u2019s blocked and what needs a decision for the floors you pick.",
    mascot: "G1",
    watches: "Linear projects and GitHub repos",
    does: "Writes what changed, what\u2019s blocked and what needs a decision.",
    reports: "Here, Fridays at 3 PM",
    connectors: ["github", "linear"],
    schedules: [
      {
        id: "weekly-brief",
        when: "Fridays at 3 PM",
        what: "The brief",
        rrule: "0 15 * * 5",
        prompt: "Write this week\u2019s brief on the projects my owner picked with the status-brief skill: changed, blocked, needs a decision."
      }
    ],
    events: [],
    skills: ["status-brief"],
    example: [
      "Mobile v2: 6 issues closed, 2 waiting on design.",
      "Needs a decision: ORC-902, push permission copy."
    ]
  },
  {
    id: "docs-upkeep",
    category: "planning",
    name: "Docs upkeep",
    line: "Flags docs that no longer match merged code.",
    firstChat: "Reads last week\u2019s merged pull requests and lists docs pages that now say something wrong.",
    mascot: "L2",
    watches: "Merged pull requests and the docs in the repos you pick",
    does: "Lists docs pages that no longer match what merged, with the line that is now wrong.",
    reports: "Here, Wednesdays at 10 AM",
    connectors: ["github"],
    schedules: [
      {
        id: "weekly-docs",
        when: "Wednesdays at 10 AM",
        what: "Docs to update",
        rrule: "0 10 * * 3",
        prompt: "Read last week\u2019s merged pull requests in the repos my owner picked and list docs pages that now say something wrong, with the page, the line and what changed."
      }
    ],
    events: [],
    skills: [],
    example: [
      "docs/remote.md still says SSH needs a restart; #4108 removed that.",
      "1 more page mentions the old setting name."
    ]
  },
  {
    id: "spec-drafts",
    category: "planning",
    name: "Spec drafting",
    line: "Turns a discussion into a short spec you can share.",
    firstChat: "Give it a Slack thread or a doc. It drafts a one-page spec and asks about anything left open.",
    mascot: "T1",
    watches: "Slack threads and docs you hand it",
    does: "Drafts a one-page spec: problem, decision, scope, open questions.",
    reports: "Here, when you ask",
    connectors: ["slack", "google"],
    schedules: [],
    events: [],
    skills: ["spec-format"],
    example: [
      "Draft: \u201CAgent sharing v2\u201D. 3 decisions, 2 open questions.",
      "Saved to your Drive as a doc."
    ]
  },
  {
    id: "backlog-cleanup",
    category: "planning",
    name: "Backlog cleanup",
    line: "Finds stale, duplicate and unowned issues.",
    firstChat: "Lists issues untouched for 60 days, likely duplicates and issues with no owner, for a team you pick.",
    mascot: "P3",
    watches: "Linear issues for the team you pick",
    does: "Lists stale issues, likely duplicates and issues with no owner.",
    reports: "Here, on the 1st of each month",
    connectors: ["linear"],
    schedules: [
      {
        id: "monthly-list",
        when: "1st of each month at 9 AM",
        what: "Cleanup list",
        rrule: "0 9 1 * *",
        prompt: "List the team\u2019s Linear issues untouched for 60 days, likely duplicates (using the issue-triage skill) and issues with no owner. Change nothing until my owner says so."
      }
    ],
    events: [],
    skills: ["issue-triage"],
    example: ["14 issues untouched since August.", "ORC-511 and ORC-688 look like the same bug."]
  }
];

// src/shared/bots/bot-template-catalog/releases.ts
var BOT_TEMPLATES_RELEASES = [
  {
    id: "release",
    category: "releases",
    name: "Release readiness",
    line: "Tracks what\u2019s blocking the next release.",
    firstChat: "Keeps a short readiness list: failing checks, pull requests waiting for review, open blockers.",
    mascot: "D1",
    watches: "Pull requests, checks and workspaces",
    does: "Keeps a short readiness list: failing checks, pull requests waiting for review, open blockers.",
    reports: "Here, weekday mornings",
    connectors: ["github"],
    schedules: [
      {
        id: "readiness-list",
        when: "Weekdays at 9 AM",
        what: "Readiness list",
        rrule: "0 9 * * 1-5",
        prompt: "Update the release readiness list with the release-readiness skill: failing checks, pull requests waiting for review, open blockers. Lead with blocked or ready."
      }
    ],
    events: [],
    skills: ["release-readiness"],
    example: [
      "1.5 is blocked by one failing check: typecheck on #4121.",
      "Two pull requests still need a review: #4108, #4130."
    ]
  },
  {
    id: "release-notes",
    category: "releases",
    name: "Release notes",
    line: "Drafts the next release\u2019s notes from merged pull requests.",
    firstChat: "Finds the last release tag and drafts notes in three groups: new, fixed, changed. You edit them here.",
    mascot: "E1",
    watches: "Pull requests merged since the last release",
    does: "Drafts release notes for users in three groups: new, fixed, changed.",
    reports: "Here, when you ask",
    connectors: ["github"],
    schedules: [],
    events: [],
    skills: ["release-notes-style"],
    example: [
      "Draft for 1.5: 4 new, 9 fixed, 2 changed.",
      "Biggest change: agents can share skills."
    ]
  },
  {
    id: "ci-failures",
    category: "releases",
    name: "CI failures",
    line: "Explains failed checks and keeps a list of flaky ones.",
    firstChat: "Reads the last two weeks of check runs and lists the flaky ones, then explains each failing check on your open pull requests. It starts a fix only after you agree.",
    mascot: "G1",
    watches: "Check runs in the repos you pick",
    does: "Tells flaky checks from real failures, explains each failure, and keeps a list of flaky checks.",
    reports: "Here, Mondays at 9 AM and when a check fails",
    connectors: ["github"],
    schedules: [
      {
        id: "flaky-list",
        when: "Mondays at 9 AM",
        what: "Flaky checks",
        rrule: "0 9 * * 1",
        prompt: "Read the last week of check runs in the repos my owner picked and update the list of flaky checks with the ci-failure-triage skill, worst first."
      }
    ],
    events: [
      {
        id: "check-failed",
        name: "When a check fails: say whether it\u2019s flaky or real",
        source: "github",
        event: "ci_failed",
        prompt: "A check failed. If it isn\u2019t on a branch my owner cares about, stop without posting. Otherwise sort it with the ci-failure-triage skill and post whether it is real, flaky or infrastructure, with the cause."
      }
    ],
    skills: ["ci-failure-triage"],
    needsSetup: "GitHub can\u2019t filter failures by branch yet, so the agent looks at every failure in the repo and skips the ones that don\u2019t matter. Each one costs a turn.",
    example: [
      "#4130 typecheck: a renamed export, two call sites missed. Fix is one commit.",
      "Flakiest this week: terminal-resize test, 4 of 30 runs."
    ]
  },
  {
    id: "deploy-watch",
    category: "releases",
    name: "Deploy watch",
    line: "Posts what changed in each deploy and flags failed ones.",
    firstChat: "Gives you an automation address for your deploy tool to call, then summarizes each deploy from the pull requests it shipped.",
    mascot: "I1",
    watches: "Calls from your deploy tool",
    does: "Summarizes each deploy from the pull requests it shipped, and flags failed ones.",
    reports: "Here, after each deploy",
    connectors: ["github"],
    schedules: [],
    events: [
      {
        id: "deploy-called",
        name: "When your deploy tool calls: summarize the deploy",
        source: "webhook",
        event: "call",
        prompt: "The deploy tool called. Read what it sent, find the pull requests this deploy shipped, and post a short summary here. Lead with a failure if it failed."
      }
    ],
    skills: [],
    needsSetup: "No deploy-tool connector: you add the automation\u2019s address to your deploy tool by hand.",
    example: [
      "Production deploy 14:02: 5 pull requests, including the relay retry fix.",
      "Staging deploy failed at migrate: column already exists."
    ]
  }
];

// src/shared/bots/bot-template-catalog/support.ts
var BOT_TEMPLATES_SUPPORT = [
  {
    id: "support",
    category: "support",
    name: "Support triage",
    line: "Keeps a list of questions nobody has answered.",
    firstChat: "Lists unanswered questions in the Slack channels you pick, with links, and notes which already have an issue.",
    mascot: "A1",
    watches: "Slack channels you pick",
    does: "Lists unanswered questions with links, and notes which already have a Linear issue.",
    reports: "Here, every 2 hours on weekdays",
    connectors: ["slack", "linear"],
    schedules: [
      {
        id: "unanswered",
        when: "Weekdays, every 2 hours from 9 AM to 5 PM",
        what: "Unanswered questions",
        rrule: "0 9-17/2 * * 1-5",
        prompt: "List new questions nobody has answered in the Slack channels my owner picked, oldest first, with links. Note which already have an issue."
      }
    ],
    events: [],
    skills: ["issue-triage"],
    example: [
      "3 new questions in #help since 11 AM. Oldest: SSH remote keeps disconnecting, 2 hours.",
      "\u201CCan I export an agent?\u201D already has SUP-212."
    ]
  },
  {
    id: "feedback",
    category: "support",
    name: "Feedback digest",
    line: "Turns feedback into a weekly list of themes.",
    firstChat: "Groups the last month of feedback in the channels you pick into themes, with counts and quotes.",
    mascot: "F1",
    watches: "Slack feedback channels",
    does: "Groups feedback into themes with quotes and counts, and links existing Linear issues.",
    reports: "Here, Mondays at 9 AM",
    connectors: ["slack", "linear"],
    schedules: [
      {
        id: "weekly-themes",
        when: "Mondays at 9 AM",
        what: "Themes of the week",
        rrule: "0 9 * * 1",
        prompt: "Group last week\u2019s feedback in the channels my owner picked into themes with the feedback-themes skill, biggest first."
      }
    ],
    events: [],
    skills: ["feedback-themes"],
    example: [
      "Top theme: pasting in the Windows terminal, 7 people, linked ORC-640.",
      "New this week: 3 people asked to export an agent."
    ]
  },
  {
    id: "bug-intake",
    category: "support",
    name: "Bug report intake",
    line: "Turns bug reports in Slack into tracked issues with repro steps.",
    firstChat: "Reads the channel you pick and drafts an issue for each new bug report. It files them only after you approve.",
    mascot: "Q1",
    watches: "The Slack channel where bugs are reported",
    does: "Drafts a Linear issue with repro steps for each bug report; files it once approved.",
    reports: "Here, when a bug is reported",
    connectors: ["slack", "linear"],
    schedules: [],
    events: [
      {
        id: "bug-posted",
        name: "When someone posts in your bugs channel: draft an issue",
        source: "slack",
        event: "message",
        prompt: "Someone posted in the bugs channel. If it reports a bug, draft an issue with the issue-triage skill: title, steps, expected and actual result, and any likely duplicate. Post the draft here; file it only after my owner approves."
      }
    ],
    skills: ["issue-triage"],
    example: [
      "Drafted: \u201CTerminal freezes after sleep on macOS 27\u201D, steps from the thread.",
      "Possible duplicate of ORC-702."
    ]
  },
  {
    id: "issue-triage",
    category: "support",
    name: "GitHub issue triage",
    line: "Labels new issues, finds duplicates and asks for missing details.",
    firstChat: "Goes through the last week of new issues in a repo you pick and proposes labels and duplicates here.",
    mascot: "R3",
    watches: "New issues in the repos you pick",
    does: "Proposes labels and duplicates, and lists missing details, for each new issue.",
    reports: "Here, when an issue is opened",
    connectors: ["github"],
    schedules: [],
    events: [
      {
        id: "issue-opened",
        name: "When an issue is opened: propose labels and duplicates",
        source: "github",
        event: "issue_opened",
        prompt: "An issue was opened. Triage it with the issue-triage skill and post the proposed labels, likely duplicate and missing details here. Change nothing on GitHub unless my owner said I can."
      }
    ],
    skills: ["issue-triage"],
    example: [
      "#2210: bug, windows, duplicate of #2188.",
      "#2214 has no version or steps. Ask for them?"
    ]
  }
];

// src/shared/bots/bot-templates.ts
var BOT_CONNECTOR_NAMES = {
  github: "GitHub",
  slack: "Slack",
  linear: "Linear",
  google: "Google",
  composio: "Apps"
};
var BOT_TEMPLATES = [
  ...BOT_TEMPLATES_CODING,
  ...BOT_TEMPLATES_RELEASES,
  ...BOT_TEMPLATES_SUPPORT,
  ...BOT_TEMPLATES_PLANNING,
  ...BOT_TEMPLATES_OPS,
  ...BOT_TEMPLATES_PERSONAL
];

// src/shared/bots/bot-import.ts
var BOT_IMPORT_APPS = ["openclaw", "hermes", "openbot", "export"];
var path = lazyZodSchema(() => string2().trim().min(1).max(1024));
var BotImportFromSchema = lazyZodSchema(
  () => object({
    app: _enum(BOT_IMPORT_APPS),
    /** The old bot's own folder (an OpenClaw workspace, a Hermes profile), or the export folder. */
    path,
    /** The old bot's id in its app (an OpenClaw agent id, a Hermes profile name); absent for an export. */
    agent: string2().trim().min(1).max(200).optional(),
    /** Files the owner dropped in besides the folder. */
    files: array(path).max(50).optional()
  })
);
var BotImportedFromSchema = lazyZodSchema(
  () => BotImportFromSchema.extend({
    /** The old bot's name. */
    name: string2().trim().min(1).max(200).optional(),
    /** Whether the old bot's reply was saved in the new bot's home. */
    reply: boolean2().optional()
  })
);

// src/shared/agent-launch/permissions/tui-agent-permissions.ts
var AUTO_TUI_AGENT_ARGS = {
  claude: "--permission-mode auto",
  "claude-agent-teams": "--permission-mode auto",
  codex: "--approve-for-me",
  // Why: Cursor's server classifier runs safe tool calls and asks for the rest; its ACP server has no such mode.
  cursor: "--auto-review",
  // Why: agy --mode auto approves safe actions and asks on risky ones; ACP chats keep their own modes.
  antigravity: "--mode auto"
};
var YOLO_TUI_AGENT_ARGS = {
  claude: "--dangerously-skip-permissions",
  codebuddy: "--dangerously-skip-permissions",
  "claude-agent-teams": "--dangerously-skip-permissions",
  openclaude: "--dangerously-skip-permissions",
  codex: "--dangerously-bypass-approvals-and-sandbox",
  qoder: "--dangerously-skip-permissions",
  "qoder-cn": "--dangerously-skip-permissions",
  gemini: "--yolo",
  antigravity: "--dangerously-skip-permissions",
  aider: "--yes-always",
  amp: "--dangerously-allow-all",
  kiro: "--trust-all-tools",
  crush: "--yolo",
  autohand: "--unrestricted",
  cline: "--auto-approve true",
  "command-code": "--yolo",
  continue: '--allow "*"',
  cursor: "--yolo",
  // Why: Kimi Code's --yolo is Ask When Needed; --auto is its Never Ask mode.
  kimi: "--auto",
  muse: "--yolo",
  // Why: ZCode gates tools by collaboration mode; `yolo` is its bypass-everything mode.
  zcode: "--mode yolo",
  "mistral-vibe": "--agent auto-approve",
  "qwen-code": "--approval-mode yolo",
  rovo: "--yolo",
  hermes: "--yolo",
  copilot: "--yolo",
  grok: "--permission-mode bypassPermissions",
  devin: "--permission-mode bypass --respect-workspace-trust false",
  ante: "--yolo",
  trae: "--yolo",
  droid: "--auto high"
};
var YOLO_TUI_AGENT_ENV = {
  goose: { GOOSE_MODE: "auto" },
  // Why: DSH 0.2 reads its launch permission plane from env; this is its official full-access preset.
  dsh: { DSH_PERMISSION_MODE: "danger-full-access" }
};
var PERMISSION_AGENT_IDS = Object.keys(TUI_AGENT_CONFIG).filter(
  (agent3) => agent3 in YOLO_TUI_AGENT_ARGS || agent3 in YOLO_TUI_AGENT_ENV
);

// src/shared/agent-launch/permissions/agent-chat-permission-support.ts
var CLAUDE_CHAT_PERMISSION_MODES = {
  modes: ["ask", "accept-edits", "auto", "full-access"]
};
var CODEX_CHAT_PERMISSION_MODES = {
  modes: ["ask", "auto", "full-access"]
};
var ACP_CHAT_PERMISSION_MODES = {
  modes: ["ask", "full-access"]
};
var ASK_WHEN_NEEDED_CHAT_PERMISSION_MODES = {
  modes: ["ask", "auto", "full-access"]
};
var EDIT_ACCEPTING_CHAT_PERMISSION_MODES = {
  modes: ["ask", "accept-edits", "full-access"]
};
var NATIVE_CHAT_AGENTS = [
  "claude",
  "codex",
  "grok",
  "opencode",
  "opencode2",
  "omp",
  "copilot",
  "cursor",
  "kimi",
  "kiro",
  "pi",
  "antigravity",
  "hermes",
  "goose",
  "aug",
  "kilo",
  "mimo-code",
  "gemini",
  "droid",
  "qwen-code",
  "cline",
  "devin",
  "codebuddy",
  "dsh",
  "qoder-cn"
];
var AGENT_CHAT_PERMISSION_MODES_BY_AGENT = {
  claude: CLAUDE_CHAT_PERMISSION_MODES,
  codex: CODEX_CHAT_PERMISSION_MODES,
  grok: ACP_CHAT_PERMISSION_MODES,
  opencode: ACP_CHAT_PERMISSION_MODES,
  opencode2: ACP_CHAT_PERMISSION_MODES,
  omp: ACP_CHAT_PERMISSION_MODES,
  // Copilot ACP exposes native Manual (`off`), Assisted (`auto`), and Allow All (`on`) permissions.
  copilot: ASK_WHEN_NEEDED_CHAT_PERMISSION_MODES,
  cursor: ACP_CHAT_PERMISSION_MODES,
  kimi: ASK_WHEN_NEEDED_CHAT_PERMISSION_MODES,
  kiro: ACP_CHAT_PERMISSION_MODES,
  goose: ASK_WHEN_NEEDED_CHAT_PERMISSION_MODES,
  droid: ASK_WHEN_NEEDED_CHAT_PERMISSION_MODES,
  // Pi asks no approvals, so its chats run with every tool it has, as its terminal does.
  pi: null,
  // AGY offers native Accept edits and Auto modes; full access is a launch flag.
  antigravity: CLAUDE_CHAT_PERMISSION_MODES,
  hermes: EDIT_ACCEPTING_CHAT_PERMISSION_MODES,
  // Auggie asks none unless its own tool permissions say so, as in its terminal.
  aug: null,
  kilo: ACP_CHAT_PERMISSION_MODES,
  "mimo-code": ACP_CHAT_PERMISSION_MODES,
  gemini: ACP_CHAT_PERMISSION_MODES,
  // Qwen's own modes: Auto Edit approves edits, and Auto has a model approve what is safe.
  "qwen-code": CLAUDE_CHAT_PERMISSION_MODES,
  cline: ACP_CHAT_PERMISSION_MODES,
  // Devin's own modes: Code approves edits, and Smart has a model approve what is safe.
  devin: CLAUDE_CHAT_PERMISSION_MODES,
  // CodeBuddy's own modes, as Claude Code's: Accept Edits, and Auto has a model review each action.
  codebuddy: CLAUDE_CHAT_PERMISSION_MODES,
  dsh: ACP_CHAT_PERMISSION_MODES,
  "qoder-cn": ACP_CHAT_PERMISSION_MODES
};
function isNativeChatAgent(agent3) {
  return NATIVE_CHAT_AGENTS.some((entry) => entry === agent3);
}
function agentChatPermissionModes(agent3) {
  return isNativeChatAgent(agent3) ? AGENT_CHAT_PERMISSION_MODES_BY_AGENT[agent3] : null;
}

// src/shared/agent-launch/permissions/tui-agent-permission-choice.ts
var AGENT_PERMISSION_CHOICES = [
  "own",
  "ask",
  "accept-edits",
  "auto",
  "full-access"
];
var ASK_TUI_AGENT_ARGS = {
  claude: "--permission-mode default",
  "claude-agent-teams": "--permission-mode default",
  grok: "--permission-mode default",
  codex: "-a on-request -s read-only -c approvals_reviewer=user"
};
var ACCEPT_EDITS_TUI_AGENT_ARGS = {
  claude: "--permission-mode acceptEdits",
  "claude-agent-teams": "--permission-mode acceptEdits"
};
var ARGS_BY_CHOICE = {
  ask: ASK_TUI_AGENT_ARGS,
  "accept-edits": ACCEPT_EDITS_TUI_AGENT_ARGS,
  auto: AUTO_TUI_AGENT_ARGS,
  "full-access": YOLO_TUI_AGENT_ARGS
};
function agentPermissionArgs(agent3, choice) {
  return choice === "own" ? "" : ARGS_BY_CHOICE[choice][agent3] ?? "";
}
function agentPermissionEnv(agent3, choice) {
  return choice === "full-access" ? { ...YOLO_TUI_AGENT_ENV[agent3] } : {};
}
function agentPermissionHasTerminalChoice(agent3, choice) {
  if (choice === "own") {
    return AGENT_PERMISSION_CHOICES.some(
      (mode) => mode !== "own" && agentPermissionHasTerminalChoice(agent3, mode)
    );
  }
  return agentPermissionArgs(agent3, choice) !== "" || Object.keys(agentPermissionEnv(agent3, choice)).length > 0;
}
function supportsChoice(agent3, choice) {
  return choice === "own" || agentPermissionHasTerminalChoice(agent3, choice) || agentChatPermissionModes(agent3)?.modes.includes(choice) === true;
}
function agentPermissionChoices(agent3) {
  return AGENT_PERMISSION_CHOICES.filter((choice) => supportsChoice(agent3, choice));
}
var PERMISSION_CHOICE_AGENTS = Object.keys(TUI_AGENT_CONFIG).filter(
  (agent3) => isTuiAgent(agent3) && agentPermissionChoices(agent3).length > 1
);

// src/shared/agent-session/options/catalog-providers/agent-session-option-catalog-dsh.ts
var DSH_EFFORT_LEVELS = [
  "default",
  "none",
  "off",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max"
];
var DSH_LAUNCH_OPTION_CATALOG = {
  supportsWorkerLaunchPreferences: true,
  models: [],
  modelApply: {},
  unknownModelOptions: [
    {
      id: "effort",
      label: "Reasoning effort",
      category: "thought_level",
      kind: {
        type: "select",
        choices: DSH_EFFORT_LEVELS.map((level) => ({ value: level, label: level })),
        defaultValue: ""
      },
      apply: {}
    }
  ]
};

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/smol-toml/1.9.1/fa94d276f4c30d74115397fc2102813ef003ba4d93c033087bab3ff43914644f/node_modules/smol-toml/dist/error.js
function getLineColFromPtr(string3, ptr) {
  let lines = string3.slice(0, ptr).split(/\r?\n/);
  return [lines.length, lines.pop().length + 1];
}
function makeCodeBlock(string3, line3, column) {
  let lines = string3.split(/\r?\n/);
  let codeblock = "";
  let numberLen = (Math.log10(line3 + 1) | 0) + 1;
  for (let i = line3 - 1; i <= line3 + 1; i++) {
    let l = lines[i - 1];
    if (!l)
      continue;
    codeblock += i.toString().padEnd(numberLen, " ");
    codeblock += ":  ";
    codeblock += l;
    codeblock += "\n";
    if (i === line3) {
      codeblock += " ".repeat(numberLen + column + 2);
      codeblock += "^\n";
    }
  }
  return codeblock;
}
var TomlError = class _TomlError extends Error {
  line;
  column;
  codeblock;
  constructor(message, options) {
    const [line3, column] = getLineColFromPtr(options.toml, options.ptr);
    const codeblock = makeCodeBlock(options.toml, line3, column);
    super(`Invalid TOML document: ${message}

${codeblock}`, options);
    this.line = line3;
    this.column = column;
    this.codeblock = codeblock;
  }
  /** @internal */
  static x(message, ctx, ptr) {
    throw new _TomlError(message, { toml: ctx.s, ptr: ptr ?? ctx.p });
  }
};

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/smol-toml/1.9.1/fa94d276f4c30d74115397fc2102813ef003ba4d93c033087bab3ff43914644f/node_modules/smol-toml/dist/primitive.js
function parseString(ctx) {
  let startPtr = ctx.p;
  let c = ctx.s.charCodeAt(ctx.p++);
  let first = c;
  let isLiteral = c === 39;
  let isMultiline = c === ctx.s.charCodeAt(ctx.p) && c === ctx.s.charCodeAt(ctx.p + 1);
  if (isMultiline) {
    if ((c = ctx.s.charCodeAt(ctx.p += 2)) === 10)
      ctx.p++;
    else if (c === 13 && ctx.s.charCodeAt(ctx.p + 1) === 10)
      ctx.p += 2;
  }
  let parsed = "";
  let sliceStart = ctx.p;
  let state = 0;
  for (; ctx.p < ctx.s.length; ctx.p++) {
    c = ctx.s.charCodeAt(ctx.p);
    if (isMultiline && (c === 10 || c === 13 && ctx.s.charCodeAt(ctx.p + 1) === 10)) {
      state = state && 3;
    } else if (c < 32 && c !== 9 || c === 127) {
      TomlError.x("control characters are not allowed in strings", ctx);
    } else if ((!state || state === 3) && c === first && (!isMultiline || ctx.s.charCodeAt(ctx.p + 1) === first && ctx.s.charCodeAt(ctx.p + 2) === first)) {
      if (isMultiline) {
        if (ctx.s.charCodeAt(ctx.p + 3) === first)
          ctx.p++;
        if (ctx.s.charCodeAt(ctx.p + 3) === first)
          ctx.p++;
      }
      if (!state) {
        let s = ctx.s.slice(sliceStart, ctx.p);
        parsed = parsed ? parsed + s : s;
      }
      ctx.p += isMultiline ? 3 : 1;
      return parsed;
    } else if (!state) {
      if (!isLiteral && c === 92) {
        parsed += ctx.s.slice(sliceStart, sliceStart = ctx.p);
        state = 1;
      }
    } else if (state === 1) {
      if (c === 120 || c === 117 || c === 85) {
        let errPtr = ctx.p++ - 1;
        let value = 0;
        let len = c === 120 ? 2 : c === 117 ? 4 : 8;
        for (let j = 0; j < len; j++, ctx.p++) {
          let hex = ctx.s.charCodeAt(ctx.p);
          let digit = (
            /* 0-9 */
            hex >= 48 && hex <= 57 ? hex - 48 : (
              /* A-F */
              hex >= 65 && hex <= 70 ? hex - 65 + 10 : (
                /* a-f */
                hex >= 97 && hex <= 102 ? hex - 97 + 10 : -1
              )
            )
          );
          if (digit < 0)
            TomlError.x("invalid non-hex character in unicode escape", ctx);
          value = value << 4 | digit;
        }
        if (value < 0 || value > 1114111 || value >= 55296 && value <= 57343) {
          TomlError.x("invalid unicode escape", ctx, errPtr);
        }
        parsed += String.fromCodePoint(value);
        sliceStart = ctx.p--;
        state = 0;
      } else if (isMultiline && (c === 32 || c === 9)) {
        state = 2;
      } else {
        if (c === 98)
          parsed += "\b";
        else if (c === 116)
          parsed += "	";
        else if (c === 110)
          parsed += "\n";
        else if (c === 102)
          parsed += "\f";
        else if (c === 114)
          parsed += "\r";
        else if (c === 101)
          parsed += "\x1B";
        else if (c === 34)
          parsed += '"';
        else if (c === 92)
          parsed += "\\";
        else
          TomlError.x("unrecognised escape sequence", ctx);
        sliceStart = ctx.p + 1;
        state = 0;
      }
    } else if (c !== 32 && c !== 9) {
      if (state === 2)
        TomlError.x("invalid escape: only line-ending whitespace may be escaped", ctx, sliceStart);
      state = !isLiteral && c === 92 ? 1 : 0;
      sliceStart = ctx.p;
    }
  }
  TomlError.x("unfinished string", ctx, startPtr);
}

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/smol-toml/1.9.1/fa94d276f4c30d74115397fc2102813ef003ba4d93c033087bab3ff43914644f/node_modules/smol-toml/dist/date.js
var DATE_TIME_RE = /^(\d{4}-\d{2}-\d{2})?[Tt ]?(?:(\d{2}):\d{2}(?::\d{2}(?:\.\d+)?)?)?(Z|z|[-+]\d{2}:\d{2})?$/i;
var TomlDate = class _TomlDate extends Date {
  #hasDate = false;
  #hasTime = false;
  #offset = null;
  constructor(date2, fasttype, unsafeDelim) {
    let hasDate = true;
    let hasTime = true;
    let offset = "Z";
    let c;
    if (typeof date2 === "string") {
      if (fasttype)
        prep: {
          if (fasttype < 3) {
            if (+date2.slice(11, 13) > 23) {
              date2 = "";
              break prep;
            }
            if (fasttype === 2) {
              offset = null;
              date2 += "Z";
            } else if ((c = date2.charCodeAt(date2.length - 1)) !== 90 && c !== 122) {
              offset = date2.slice(date2.length - 6);
            }
            if (unsafeDelim)
              date2 = date2.slice(0, 10) + "T" + date2.slice(11);
          } else if (fasttype === 4) {
            date2 = +date2.slice(0, 2) > 23 ? "" : `0000-01-01T${date2}Z`;
          }
          hasDate = fasttype !== 4;
          hasTime = fasttype !== 3;
        }
      else {
        let match = date2.match(DATE_TIME_RE);
        if (match) {
          if (!match[1]) {
            hasDate = false;
            date2 = `0000-01-01T${date2}`;
          }
          hasTime = !!match[2];
          hasTime && date2[10] === " " && (date2 = date2.replace(" ", "T"));
          if (match[2] && +match[2] > 23) {
            date2 = "";
          } else {
            offset = match[3] || null;
            if (!offset && hasTime)
              date2 += "Z";
          }
        } else {
          date2 = "";
        }
      }
    }
    super(date2);
    if (!isNaN(this.getTime())) {
      this.#hasDate = hasDate;
      this.#hasTime = hasTime;
      this.#offset = offset;
    }
  }
  isDateTime() {
    return this.#hasDate && this.#hasTime;
  }
  isLocal() {
    return !this.#hasDate || !this.#hasTime || !this.#offset;
  }
  isDate() {
    return this.#hasDate && !this.#hasTime;
  }
  isTime() {
    return this.#hasTime && !this.#hasDate;
  }
  isValid() {
    return this.#hasDate || this.#hasTime;
  }
  toISOString() {
    let iso = super.toISOString();
    if (this.isDate())
      return iso.slice(0, 10);
    if (this.isTime())
      return iso.slice(11, 23);
    if (this.#offset === null)
      return iso.slice(0, -1);
    if (this.#offset === "Z" || this.#offset === "z")
      return iso;
    let offset = +this.#offset.slice(1, 3) * 60 + +this.#offset.slice(4, 6);
    offset = this.#offset[0] === "-" ? offset : -offset;
    let offsetDate = new Date(this.getTime() - offset * 6e4);
    return offsetDate.toISOString().slice(0, -1) + this.#offset;
  }
  static wrapAsOffsetDateTime(jsDate, offset = "Z") {
    let date2 = new _TomlDate(jsDate);
    date2.#offset = offset;
    return date2;
  }
  static wrapAsLocalDateTime(jsDate) {
    let date2 = new _TomlDate(jsDate);
    date2.#offset = null;
    return date2;
  }
  static wrapAsLocalDate(jsDate) {
    let date2 = new _TomlDate(jsDate);
    date2.#hasTime = false;
    date2.#offset = null;
    return date2;
  }
  static wrapAsLocalTime(jsDate) {
    let date2 = new _TomlDate(jsDate);
    date2.#hasDate = false;
    date2.#offset = null;
    return date2;
  }
};

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/smol-toml/1.9.1/fa94d276f4c30d74115397fc2102813ef003ba4d93c033087bab3ff43914644f/node_modules/smol-toml/dist/extract.js
function isDigit(char, base = 10) {
  return base === 16 ? char > 47 && char < 58 || char > 64 && char < 71 || char > 96 && char < 103 : char > 47 && char < 48 + base;
}
function isEndOfValue(char, delim) {
  return char === 32 || char === 9 || char === 10 || char === 13 || // Structure end or next value delimiter
  delim && (char === delim || char === 44) || // Comment
  char === 35;
}
function extractValue(ctx, end) {
  let errPtr = ctx.p;
  let c = ctx.s.charCodeAt(ctx.p);
  if (c === 91 || c === 123) {
    ctx.d-- || TomlError.x("document contains excessively nested structures. aborting.", ctx);
    let value = c === 91 ? parseArray(ctx) : parseInlineTable(ctx);
    ctx.d++;
    return value;
  }
  if (c === 34 || c === 39) {
    return parseString(ctx);
  }
  if (c === 116) {
    if (ctx.s.charCodeAt(++ctx.p) !== 114 || ctx.s.charCodeAt(++ctx.p) !== 117 || ctx.s.charCodeAt(++ctx.p) !== 101)
      TomlError.x("invalid value", ctx, errPtr);
    return ctx.p++, true;
  }
  if (c === 102) {
    if (ctx.s.charCodeAt(++ctx.p) !== 97 || ctx.s.charCodeAt(++ctx.p) !== 108 || ctx.s.charCodeAt(++ctx.p) !== 115 || ctx.s.charCodeAt(++ctx.p) !== 101)
      TomlError.x("invalid value", ctx, errPtr);
    return ctx.p++, false;
  }
  if (c === 43 || c === 45) {
    return parseNumber(ctx, ctx.p, ctx.s.charCodeAt(++ctx.p), 44 - c, end);
  }
  if (ctx.s.charCodeAt(ctx.p + 4) === 45 && ctx.s.charCodeAt(ctx.p + 7) === 45) {
    return parseDate(ctx, c, end);
  }
  if (ctx.s.charCodeAt(ctx.p + 2) === 58) {
    return parseTime(ctx, c, end);
  }
  return parseNumber(ctx, ctx.p, c, 0, end);
}
function parseNumber(ctx, startPtr, startChr, sign, endChr) {
  let c = startChr;
  let state = 0;
  let hasUnderscores = false;
  if (c === 105) {
    if (ctx.s.charCodeAt(++ctx.p) !== 110 || ctx.s.charCodeAt(++ctx.p) !== 102)
      TomlError.x("invalid value", ctx, startPtr);
    return ctx.p++, (sign || 1) / 0;
  }
  if (c === 110) {
    if (ctx.s.charCodeAt(++ctx.p) !== 97 || ctx.s.charCodeAt(++ctx.p) !== 110)
      TomlError.x("invalid value", ctx, startPtr);
    return ctx.p++, NaN;
  }
  if (c === 48) {
    if (++ctx.p >= ctx.s.length || isEndOfValue(c = ctx.s.charCodeAt(ctx.p), endChr))
      return ctx.bi === true ? 0n : 0;
    if (!sign) {
      if (c === 120)
        return parseIntegerBaseN(ctx, startPtr, 16, endChr);
      else if (c === 98)
        return parseIntegerBaseN(ctx, startPtr, 2, endChr);
      else if (c === 111)
        return parseIntegerBaseN(ctx, startPtr, 8, endChr);
    }
    if (c === 46)
      state = 2;
    else if (c === 101 || c === 69)
      state = 4;
    else
      TomlError.x("illegal leading zero", ctx, startPtr);
  } else if (!isDigit(c))
    TomlError.x("invalid value", ctx, startPtr);
  while (++ctx.p < ctx.s.length && (c = ctx.s.charCodeAt(ctx.p), !isEndOfValue(c, endChr))) {
    if (!state)
      state = 1;
    if (c === 95) {
      if (!(state & 1))
        TomlError.x("illegal underscore", ctx);
      state += 11;
      hasUnderscores = true;
    } else if (state === 1 && c === 46)
      state = 2;
    else if ((state === 1 || state === 3) && (c === 101 || c === 69))
      state = 4;
    else if (state === 4 && (c === 43 || c === 45)) {
      state = 6;
    } else if (!isDigit(c))
      TomlError.x(`illegal character in numeric literal`, ctx);
    else if (state > 9)
      state -= 11;
    else if (!(state & 1))
      state++;
  }
  if (!state) {
    let val = (startChr - 48) * (sign || 1);
    return ctx.bi === true ? BigInt(val) : val;
  }
  if (!(state & 1))
    TomlError.x("unfinished numeric value", ctx, startPtr);
  let str = ctx.s.slice(startPtr, ctx.p);
  if (hasUnderscores)
    str = str.replaceAll("_", "");
  return state > 1 ? parseFloat(str) : parseInteger(ctx, str, 10, startPtr);
}
function parseIntegerBaseN(ctx, startPtr, base, endChr) {
  let c, underscore = 1;
  while (++ctx.p < ctx.s.length && (c = ctx.s.charCodeAt(ctx.p), !isEndOfValue(c, endChr))) {
    if (c === 95) {
      if (underscore & 1)
        TomlError.x("illegal underscore", ctx);
      underscore = 3;
    } else if (!isDigit(c, base))
      TomlError.x(`illegal character in numeric literal`, ctx);
    else if (underscore & 1)
      underscore--;
  }
  if (underscore & 1)
    TomlError.x("unfinished numeric value", ctx);
  let str = ctx.s.slice(startPtr + 2, ctx.p);
  if (underscore)
    str = str.replaceAll("_", "");
  return parseInteger(ctx, str, base, startPtr);
}
function parseInteger(ctx, str, base, startPtr) {
  if (ctx.bi !== true)
    int: {
      let val = parseInt(str, base);
      if (!Number.isSafeInteger(val)) {
        if (ctx.bi)
          break int;
        TomlError.x("integer value cannot be represented losslessly", ctx, startPtr);
      }
      return val;
    }
  return base === 10 ? BigInt(str) : BigInt((base === 2 ? "0b" : base === 8 ? "0o" : "0x") + str);
}
function parseDate(ctx, c, endChr) {
  let startPtr = ctx.p++, unsafeSeparator;
  if (!isDigit(c) || !isDigit(ctx.s.charCodeAt(ctx.p++)) || !isDigit(ctx.s.charCodeAt(ctx.p++)) || !isDigit(ctx.s.charCodeAt(ctx.p++))) {
    return parseNumber(ctx, ctx.p = startPtr, c, 0, endChr);
  }
  ctx.p += 5;
  if (!isDigit(ctx.s.charCodeAt(ctx.p++)))
    TomlError.x("invalid date-time: date part is malformed", ctx, startPtr);
  if (ctx.p >= ctx.s.length || ((c = ctx.s.charCodeAt(ctx.p)) !== 32 || (unsafeSeparator = true, !isDigit(ctx.s.charCodeAt(ctx.p + 1)))) && c !== 84 && c !== 116) {
    let t2 = ctx.s.slice(startPtr, ctx.p);
    return readDate(ctx, t2, 3, false, startPtr);
  }
  if (ctx.s.charCodeAt(ctx.p += 3) !== 58)
    TomlError.x("invalid date-time: time part is malformed", ctx, startPtr);
  if (ctx.s.charCodeAt(ctx.p += 3) === 58)
    ctx.p += 3;
  if (ctx.s.charCodeAt(ctx.p) === 46)
    while (isDigit(ctx.s.charCodeAt(++ctx.p)))
      ;
  if (c = ctx.s.charCodeAt(ctx.p)) {
    if (c === 90 || c === 122) {
      let t2 = ctx.s.slice(startPtr, ++ctx.p);
      return readDate(ctx, t2, 1, unsafeSeparator, startPtr, "[+00:00]");
    }
    if (c === 43 || c === 45) {
      let t2 = ctx.s.slice(startPtr, ctx.p += 6);
      return readDate(ctx, t2, 1, unsafeSeparator, startPtr, !ctx.ld && "[" + ctx.s.slice(ctx.p - 6, ctx.p) + "]");
    }
  }
  let t = ctx.s.slice(startPtr, ctx.p);
  return readDate(ctx, t, 2, unsafeSeparator, startPtr);
}
function parseTime(ctx, c, endChr) {
  let start = ctx.p;
  if (!isDigit(c) || !isDigit(ctx.s.charCodeAt(++ctx.p))) {
    return parseNumber(ctx, --ctx.p, c, 0, endChr);
  }
  if (ctx.s.charCodeAt(ctx.p += 4) === 58)
    ctx.p += 3;
  if (ctx.s.charCodeAt(ctx.p) === 46)
    while (isDigit(ctx.s.charCodeAt(++ctx.p)))
      ;
  let t = ctx.s.slice(start, ctx.p);
  return readDate(ctx, t, 4, false, start);
}
function readDate(ctx, str, type, unsafeDelim, errPtr, temporalSuffix) {
  if (ctx.ld) {
    let date2 = new TomlDate(str, type, unsafeDelim);
    if (!date2.isValid())
      TomlError.x("invalid date", ctx, errPtr);
    return date2;
  }
  try {
    if (temporalSuffix)
      str += temporalSuffix;
    switch (type) {
      case 1:
        return Temporal.ZonedDateTime.from(str);
      case 2:
        return Temporal.PlainDateTime.from(str);
      case 3:
        return Temporal.PlainDate.from(str);
      case 4:
        return Temporal.PlainTime.from(str);
    }
  } catch (e) {
    TomlError.x(e instanceof Error ? e.message : "" + e, ctx, errPtr);
  }
}

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/smol-toml/1.9.1/fa94d276f4c30d74115397fc2102813ef003ba4d93c033087bab3ff43914644f/node_modules/smol-toml/dist/util.js
function skipComment(ctx) {
  for (; ctx.p < ctx.s.length; ctx.p++) {
    let c = ctx.s.charCodeAt(ctx.p);
    if (c === 10)
      break;
    if (c === 13 && ctx.s.charCodeAt(ctx.p + 1) === 10) {
      ctx.p++;
      break;
    }
    if (c < 32 && c !== 9 || c === 127) {
      TomlError.x("control characters are not allowed in comments", ctx);
    }
  }
}
function skipVoid(ctx, banNewLines, banComments) {
  let c;
  while (ctx.p < ctx.s.length) {
    while (ctx.p < ctx.s.length && ((c = ctx.s.charCodeAt(ctx.p)) === 32 || c === 9 || !banNewLines && (c === 10 || c === 13 && ctx.s.charCodeAt(ctx.p + 1) === 10)))
      ctx.p++;
    if (banComments || c !== 35)
      break;
    skipComment(ctx);
  }
}

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/smol-toml/1.9.1/fa94d276f4c30d74115397fc2102813ef003ba4d93c033087bab3ff43914644f/node_modules/smol-toml/dist/struct.js
function parseKey(ctx, end = 61) {
  let startPtr;
  let state = 0;
  let parsed = [];
  let sliceStart;
  let c = ctx.s.charCodeAt(startPtr = ctx.p);
  do {
    if (c === end) {
      if (!state)
        TomlError.x("unexpected end of key", ctx);
      if (state === 1)
        parsed.push(ctx.s.slice(sliceStart, ctx.p));
      return ctx.p++, parsed;
    } else if (c === 46) {
      if (!state)
        TomlError.x("illegal empty bare key", ctx);
      if (state === 1)
        parsed.push(ctx.s.slice(sliceStart, ctx.p));
      state = 0;
    } else if (!state && (c === 34 || c === 39)) {
      if (c === ctx.s.charCodeAt(ctx.p + 1) && c === ctx.s.charCodeAt(ctx.p + 2))
        TomlError.x("illegal quoted key: multiline strings are not allowed", ctx);
      parsed.push(parseString(ctx));
      state = 2;
      ctx.p--;
    } else if (c === 32 || c === 9) {
      if (state === 1) {
        parsed.push(ctx.s.slice(sliceStart, ctx.p));
        state = 2;
      }
    } else if (state === 2 || c < 48 && c !== 45 || c > 57 && c < 65 || c > 90 && c < 97 && c !== 95 || c > 122) {
      TomlError.x("illegal character in key", ctx);
    } else if (!state) {
      state = 1;
      sliceStart = ctx.p;
    }
  } while (c = ctx.s.charCodeAt(++ctx.p));
  TomlError.x("incomplete key-value: cannot find end of key", ctx, startPtr);
}
function parseInlineTable(ctx) {
  let startPtr = ctx.p++;
  let res = /* @__PURE__ */ Object.create(null);
  let seen = /* @__PURE__ */ new Set();
  let c;
  while (ctx.p < ctx.s.length) {
    skipVoid(ctx);
    if ((c = ctx.s.charCodeAt(ctx.p)) === 125) {
      ctx.p++;
      return res;
    }
    let k;
    let t = res;
    let hasOwn = false;
    let errPtr = ctx.p;
    let key = parseKey(ctx);
    for (let i = 0; i < key.length; i++) {
      if (i)
        t = hasOwn ? t[k] : t[k] = /* @__PURE__ */ Object.create(null);
      k = key[i];
      if ((hasOwn = Object.hasOwn(t, k)) && (typeof t[k] !== "object" || seen.has(t[k]))) {
        TomlError.x("trying to redefine an already defined value", ctx, errPtr);
      }
      let unsafe = k === "__proto__";
      if (ctx.uk && (unsafe || k === "constructor")) {
        t = ctx.uk !== 1 && TomlError.x("document contains an unsafe property", ctx, errPtr);
        break;
      }
      if (!hasOwn && unsafe) {
        Object.defineProperty(t, k, { enumerable: true, configurable: true, writable: true });
      }
    }
    if (hasOwn) {
      TomlError.x("trying to redefine an already defined value", ctx, errPtr);
    }
    skipVoid(ctx, true, true);
    let value = extractValue(
      ctx,
      125
      /* } */
    );
    if (t && typeof (t[k] = value) === "object")
      seen.add(value);
    skipVoid(ctx);
    if ((c = ctx.s.charCodeAt(ctx.p++)) === 125) {
      return res;
    }
    if (c !== 44)
      TomlError.x("expected comma or end of structure", ctx, ctx.p - 1);
  }
  TomlError.x("unfinished table", ctx, startPtr);
}
function parseArray(ctx) {
  let startPtr = ctx.p++;
  let res = [];
  let c;
  while (ctx.p < ctx.s.length) {
    skipVoid(ctx);
    if ((c = ctx.s.charCodeAt(ctx.p)) === 93) {
      ctx.p++;
      return res;
    }
    res.push(extractValue(
      ctx,
      93
      /* ] */
    ));
    skipVoid(ctx);
    if ((c = ctx.s.charCodeAt(ctx.p++)) === 93) {
      return res;
    }
    if (c !== 44)
      TomlError.x("expected comma or end of structure", ctx, ctx.p - 1);
  }
  TomlError.x("unfinished array", ctx, startPtr);
}

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/smol-toml/1.9.1/fa94d276f4c30d74115397fc2102813ef003ba4d93c033087bab3ff43914644f/node_modules/smol-toml/dist/parse.js
function peekTable(ctx, key, table, meta2, type) {
  let t = table;
  let m = meta2;
  let k;
  let hasOwn = false;
  let state;
  for (let i = 0; i < key.length; i++) {
    if (i) {
      t = hasOwn ? t[k] : t[k] = /* @__PURE__ */ Object.create(null);
      m = (state = m[k]).c;
      if (type === 0 && (state.t === 1 || state.t === 2)) {
        return null;
      }
      if (state.t === 2) {
        let l = t.length - 1;
        t = t[l];
        m = m[l].c;
      }
    }
    k = key[i];
    if ((hasOwn = Object.hasOwn(t, k)) && m[k]?.t === 0 && m[k]?.d) {
      return null;
    }
    if (!hasOwn) {
      let unsafe = k === "__proto__";
      if (ctx.uk && (unsafe || k === "constructor"))
        return false;
      if (unsafe) {
        Object.defineProperty(t, k, { enumerable: true, configurable: true, writable: true });
        Object.defineProperty(m, k, { enumerable: true, configurable: true, writable: true });
      }
      m[k] = {
        t: i < key.length - 1 && type === 2 ? 3 : type,
        d: false,
        i: 0,
        c: /* @__PURE__ */ Object.create(null)
      };
    }
  }
  state = m[k];
  if (state.t !== type && !(type === 1 && state.t === 3)) {
    return null;
  }
  if (type === 2) {
    if (!state.d) {
      state.d = true;
      t[k] = [];
    }
    t[k].push(t = /* @__PURE__ */ Object.create(null));
    state.c[state.i++] = state = { t: 1, d: false, i: 0, c: /* @__PURE__ */ Object.create(null) };
  }
  if (state.d) {
    return null;
  }
  state.d = true;
  if (type === 1) {
    t = hasOwn ? t[k] : t[k] = /* @__PURE__ */ Object.create(null);
  } else if (type === 0 && hasOwn) {
    return null;
  }
  return [k, t, state.c];
}
function validateTablePeek(ctx, peek, ptr) {
  if (peek === null || ctx.uk === 2)
    TomlError.x(peek === null ? "trying to redefine an already defined table or value" : "document contains an unsafe property", ctx, ptr);
}
function parse2(toml, options = {}) {
  let ctx = {
    s: toml,
    p: 0,
    d: options.maxDepth ?? 1e3,
    bi: options.integersAsBigInt ?? false,
    ld: options.useLegacyDate ?? true,
    uk: options.unsafeKeyBehaviour === "throw" ? 2 : options.unsafeKeyBehaviour === "drop" ? 1 : 0
  };
  let res = /* @__PURE__ */ Object.create(null);
  let meta2 = /* @__PURE__ */ Object.create(null);
  let tmp;
  let skipping = false;
  let tbl = res;
  let m = meta2;
  if (toml.charCodeAt(0) === 65279)
    ctx.p++;
  skipVoid(ctx);
  while (ctx.p < toml.length) {
    if (toml.charCodeAt(ctx.p) === 91) {
      let isTableArray = toml.charCodeAt(++ctx.p) === 91;
      tmp = ctx.p += +isTableArray;
      skipping = false;
      let k = parseKey(
        ctx,
        93
        /* ] */
      );
      if (isTableArray) {
        if (toml.charCodeAt(ctx.p) !== 93) {
          TomlError.x("expected end of table array declaration", ctx);
        }
        ctx.p++;
      }
      let p = peekTable(
        ctx,
        k,
        res,
        meta2,
        isTableArray ? 2 : 1
        /* Type.EXPLICIT */
      );
      if (!p) {
        validateTablePeek(ctx, p, tmp);
        skipping = true;
      } else {
        m = p[2];
        tbl = p[1];
      }
    } else {
      tmp = ctx.p;
      let k = parseKey(ctx);
      let p = peekTable(
        ctx,
        k,
        tbl,
        m,
        0
        /* Type.DOTTED */
      );
      if (!p && !skipping)
        validateTablePeek(ctx, p, tmp);
      skipVoid(ctx, true, true);
      let v = extractValue(ctx, void 0);
      if (p && !skipping)
        p[1][p[0]] = v;
    }
    skipVoid(ctx, true);
    if (ctx.p < toml.length && (tmp = toml.charCodeAt(ctx.p)) !== 10 && (tmp !== 13 || toml.charCodeAt(ctx.p + 1) !== 10)) {
      TomlError.x("each key-value declaration must be followed by an end-of-line", ctx);
    }
    skipVoid(ctx);
  }
  return res;
}

// ../../../../local-cache/OrcaBrowserWin/build-store/v11/links/@/smol-toml/1.9.1/fa94d276f4c30d74115397fc2102813ef003ba4d93c033087bab3ff43914644f/node_modules/smol-toml/dist/stringify.js
var HAS_WELLFORMED = !!"".isWellFormed;

// src/shared/cli/command-option-occurrence.ts
function matchesOption(token, aliases) {
  return aliases.some(
    (alias) => token === alias || alias !== "--" && token.startsWith(`${alias}=`) || // Only single-character short flags pack values directly (-mfoo); multi-letter Go flags (-mode, -model) never do.
    alias.length === 2 && alias.startsWith("-") && !alias.startsWith("--") && token.startsWith(alias) && token.length > alias.length
  );
}
function findOptionOccurrence(tokens, aliases, stopAtTerminator, valueOptions = [], startIndex = 0, takesValue = true) {
  for (let index = startIndex; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (stopAtTerminator && token === "--") {
      break;
    }
    if (!matchesOption(token, aliases)) {
      if (valueOptions.includes(token)) {
        index += 1;
      }
      continue;
    }
    const nextToken = tokens[index + 1];
    const consumesNext = takesValue && aliases.includes(token) && nextToken !== void 0 && (takesValue === "required" || !nextToken.startsWith("-"));
    const alias = aliases.find((name) => matchesOption(token, [name]));
    const value = consumesNext ? nextToken : alias && token !== alias ? token.slice(alias.length + (token[alias.length] === "=" ? 1 : 0)) : void 0;
    return { index, consumed: consumesNext ? 2 : 1, value };
  }
  return null;
}

// src/shared/agent-session/options/option-catalog-agent.ts
function optionCatalogAgent(agent3) {
  return agent3 === "claude-agent-teams" ? "claude" : agent3;
}

// src/shared/agent-session/options/launch/agent-session-option-agent-args.ts
var AGENT_REQUIRED_VALUE_OPTIONS = {
  claude: [
    "--add-dir",
    "--agent",
    "--agents",
    "--allowedTools",
    "--allowed-tools",
    "--append-system-prompt",
    "--append-system-prompt-file",
    "--autocompact",
    "--betas",
    "--debug-file",
    "--disallowedTools",
    "--disallowed-tools",
    "--effort",
    "--environment",
    "--fallback-model",
    "--file",
    "--input-format",
    "--json-schema",
    "--max-budget-usd",
    "--mcp-config",
    "--model",
    "-n",
    "--name",
    "--output-format",
    "--permission-mode",
    "--permission-prompts",
    "--permission-prompt-tool",
    "--plugin-dir",
    "--plugin-url",
    "--remote-control-session-name-prefix",
    "--session-id",
    "--setting-sources",
    "--settings",
    "--system-prompt",
    "--system-prompt-file",
    "--system-prompt-snapshot",
    "--tools"
  ],
  // Pi 1.5.0 parseArgs (dist/cli/args.js); --mode, --use-theme, --tui-mode refuse dash-leading values.
  pi: [
    "--provider",
    "--model",
    "--api-key",
    "--system-prompt",
    "--append-system-prompt",
    "--name",
    "-n",
    "--session",
    "--session-id",
    "--fork",
    "--session-dir",
    "--models",
    "--tools",
    "-t",
    "--exclude-tools",
    "-xt",
    "--thinking",
    "--export",
    "--extension",
    "-e",
    "--skill",
    "--prompt-template",
    "--theme"
  ],
  cursor: [
    "--api-key",
    "-H",
    "--header",
    "-e",
    "--endpoint",
    "--output-format",
    "--mode",
    "--model",
    "--sandbox",
    "--workspace",
    "--add-dir",
    "--plugin-dir",
    "--worktree-base"
  ],
  // Go flags accept single- and double-dash spellings and always consume the next token for non-bool flags.
  antigravity: [
    "-add-dir",
    "--add-dir",
    "-agent",
    "--agent",
    "-conversation",
    "--conversation",
    "-effort",
    "--effort",
    "-i",
    "--i",
    "-input-format",
    "--input-format",
    "-json-schema",
    "--json-schema",
    "-log-file",
    "--log-file",
    "-mode",
    "--mode",
    "-model",
    "--model",
    "-output-format",
    "--output-format",
    "-p",
    "--p",
    "-print",
    "--print",
    "-print-timeout",
    "--print-timeout",
    "-project",
    "--project",
    "-prompt",
    "--prompt",
    "-prompt-interactive",
    "--prompt-interactive",
    "-r",
    "--r",
    "-resume",
    "--resume",
    "-settings",
    "--settings"
  ]
};
function removeAgentArgOption(agent3, tokens, aliases, matchesValue = () => true, takesValue = true) {
  const kept = [];
  const required2 = agentRequiredValueOptions(agent3);
  let cursor = 0;
  let found = findOptionOccurrence(tokens, aliases, true, required2, cursor, takesValue);
  while (found) {
    const end = found.index + found.consumed;
    const keptEnd = matchesValue(found.value) ? found.index : end;
    for (let index = cursor; index < keptEnd; index += 1) {
      kept.push(tokens[index]);
    }
    cursor = end;
    found = findOptionOccurrence(tokens, aliases, true, required2, cursor, takesValue);
  }
  for (let index = cursor; index < tokens.length; index += 1) {
    kept.push(tokens[index]);
  }
  return kept;
}
function agentRequiredValueOptions(agent3) {
  const value = Object.getOwnPropertyDescriptor(
    AGENT_REQUIRED_VALUE_OPTIONS,
    optionCatalogAgent(agent3)
  )?.value;
  return Array.isArray(value) && value.every((item) => typeof item === "string") ? value : [];
}

// src/shared/agent-launch/choices/agent-choice-settings.ts
function readAgentChoiceSettings(value) {
  if (!value?.trim().startsWith("{")) {
    return void 0;
  }
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? Object.fromEntries(Object.entries(parsed)) : void 0;
  } catch {
    return void 0;
  }
}
function agentChoiceSettingsOccurrences(agent3, names, tokens) {
  const occurrences = [];
  let found = findOptionOccurrence(tokens, names, true, agentRequiredValueOptions(agent3));
  while (found) {
    occurrences.push(found);
    found = findOptionOccurrence(
      tokens,
      names,
      true,
      agentRequiredValueOptions(agent3),
      found.index + found.consumed
    );
  }
  return occurrences;
}
function mergeAgentChoiceSettings(agent3, names, tokens, key, value) {
  return agentChoiceSettingsOccurrences(agent3, names, tokens).length ? [] : [names[0], JSON.stringify({ [key]: value })];
}
function withoutInlineAgentChoiceSettings(agent3, names, tokens) {
  const effective = agentChoiceSettingsOccurrences(agent3, names, tokens).at(-1);
  return effective && readAgentChoiceSettings(effective.value) ? removeAgentArgOption(agent3, tokens, names) : [...tokens];
}

// src/shared/agent-launch/choices/agent-choice-cli-apply.ts
function agentChoiceConfigValue(value, key) {
  const separator = value.indexOf("=");
  return separator !== -1 && value.slice(0, separator).trim() === key ? value.slice(separator + 1) : void 0;
}
function agentChoiceConfigString(value) {
  try {
    const scalar = parse2(`value=${value}`);
    return Object.keys(scalar).length === 1 && typeof scalar.value === "string" ? scalar.value : void 0;
  } catch {
    return value.trim().replace(/^["']+|["']+$/g, "");
  }
}
function agentChoiceConfigCanonicalString(value) {
  return /^[A-Za-z_][A-Za-z0-9_./:-]*$/.test(value) && agentChoiceConfigString(value) === value ? value : void 0;
}
function configString(value) {
  return agentChoiceConfigCanonicalString(value) ?? JSON.stringify(value);
}
function agentChoiceCliApply(agent3, forms, emitted) {
  const encoder = forms.find((form) => form.names.includes(emitted)) ?? forms[0];
  return {
    cli: forms,
    launchArgs: (value, trailing = []) => encoder.kind === "settings" ? mergeAgentChoiceSettings(agent3, encoder.names, trailing, encoder.key, value) : encoder.kind === "config" ? [emitted, `${encoder.key}=${configString(String(value))}`] : [emitted, String(value)],
    removeAgentArgs: (tokens) => forms.reduce(
      (kept, form) => form.kind === "settings" ? withoutInlineAgentChoiceSettings(agent3, form.names, kept) : removeAgentArgOption(
        agent3,
        kept,
        form.names,
        form.kind === "config" ? (value) => agentChoiceConfigValue(value ?? "", form.key) !== void 0 : void 0
      ),
      [...tokens]
    )
  };
}

// src/shared/agent-session/options/catalog-providers/agent-session-option-catalog-opencode.ts
var OPENCODE_LAUNCH_OPTION_CATALOG = {
  supportsWorkerLaunchPreferences: true,
  models: [],
  modelApply: {
    ...agentChoiceCliApply(
      "opencode",
      [
        {
          kind: "value",
          names: ["-m", "--model"],
          lift: "separate-and-long-equals"
        }
      ],
      "--model"
    )
  }
};

// src/shared/agent-session/options/catalog-providers/agent-session-option-catalog-codebuddy.ts
var CODEBUDDY_EFFORT = {
  id: "effort",
  label: "Reasoning effort",
  category: "thought_level",
  kind: {
    type: "select",
    choices: [
      { value: "minimal", label: "Minimal" },
      { value: "low", label: "Low" },
      { value: "medium", label: "Medium" },
      { value: "high", label: "High" },
      { value: "xhigh", label: "Extra high" },
      { value: "max", label: "Max" }
    ],
    defaultValue: "medium"
  },
  apply: {
    ...agentChoiceCliApply(
      "codebuddy",
      [
        {
          kind: "value",
          names: ["--effort"],
          lift: "separate-and-long-equals"
        }
      ],
      "--effort"
    )
  }
};
var CODEBUDDY_SESSION_OPTION_CATALOG = {
  supportsWorkerLaunchPreferences: true,
  // Stable CLI aliases let CodeBuddy resolve the account's current model choices.
  models: [
    { id: "default-model", label: "Default" },
    { id: "fast-model", label: "Fast" },
    { id: "balanced-model", label: "Balanced" },
    { id: "primary-model", label: "Primary" },
    { id: "deep-model", label: "Deep" }
  ].map((model) => ({ ...model, options: [CODEBUDDY_EFFORT] })),
  modelApply: {
    ...agentChoiceCliApply(
      "codebuddy",
      [
        {
          kind: "value",
          names: ["--model"],
          lift: "separate-and-long-equals"
        }
      ],
      "--model"
    )
  },
  unknownModelOptions: [CODEBUDDY_EFFORT]
};

// src/shared/agent-session/options/catalog-providers/agent-session-option-catalog-copilot.ts
var COPILOT_EFFORT_LEVELS = [
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max"
];
var COPILOT_EFFORT_LABELS = {
  none: "None",
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra high",
  max: "Max"
};
var isCopilotEffortLevel = (value) => COPILOT_EFFORT_LEVELS.some((level) => level === value);
var COPILOT_LAUNCH_OPTION_CATALOG = {
  supportsWorkerLaunchPreferences: true,
  models: [],
  modelApply: agentChoiceCliApply(
    "copilot",
    [{ kind: "value", names: ["--model"], lift: "separate-and-long-equals" }],
    "--model"
  ),
  unknownModelOptions: [
    {
      id: "effort",
      label: "Reasoning effort",
      category: "thought_level",
      kind: {
        type: "select",
        choices: COPILOT_EFFORT_LEVELS.map((value) => ({
          value,
          label: COPILOT_EFFORT_LABELS[value]
        })),
        // Copilot's own config decides effort when none is requested.
        defaultValue: ""
      },
      apply: agentChoiceCliApply(
        "copilot",
        [
          {
            kind: "value",
            names: ["--reasoning-effort"],
            lift: "separate-and-long-equals",
            recognizes: isCopilotEffortLevel
          }
        ],
        "--reasoning-effort"
      )
    }
  ]
};

// src/shared/agent-session/options/catalog-providers/agent-session-option-catalog-antigravity.ts
var ANTIGRAVITY_EFFORT_LEVELS = [
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max"
];
var ANTIGRAVITY_LEVEL_SUFFIX = new RegExp(
  `^(.+)[-:](${ANTIGRAVITY_EFFORT_LEVELS.join("|")})$`
);
function parseAntigravityLevelModelId(modelId) {
  const match = ANTIGRAVITY_LEVEL_SUFFIX.exec(modelId);
  if (!match) {
    return null;
  }
  const family = match[1];
  const separator = modelId[family.length] === ":" ? ":" : "-";
  return { family, separator, level: match[2] };
}
function composeAntigravityLaunchModel(modelId, effort) {
  const parsed = parseAntigravityLevelModelId(modelId);
  return typeof effort === "string" && parsed?.separator === "-" && parsed.level !== effort ? parsed.family : modelId;
}
var ANTIGRAVITY_MODEL_FLAGS = ["--model", "-model"];
var ANTIGRAVITY_EFFORT_FLAGS = ["--effort", "-effort"];
var ANTIGRAVITY_EFFORT = {
  id: "effort",
  label: "Reasoning effort",
  category: "thought_level",
  kind: {
    type: "select",
    choices: [
      { value: "low", label: "Low" },
      { value: "medium", label: "Medium" },
      { value: "high", label: "High" }
    ],
    defaultValue: "high"
  },
  apply: {
    ...agentChoiceCliApply(
      "antigravity",
      [
        {
          kind: "value",
          names: ANTIGRAVITY_EFFORT_FLAGS,
          lift: "separate-and-long-equals"
        }
      ],
      "--effort"
    ),
    midSession: { kind: "command", build: (value) => `/effort ${String(value)}` }
  }
};
var ANTIGRAVITY_SESSION_OPTION_CATALOG = {
  supportsWorkerLaunchPreferences: true,
  // Model availability is account-scoped; worker-start accepts the slug reported by `agy models`.
  models: [],
  modelApply: {
    ...agentChoiceCliApply(
      "antigravity",
      [
        {
          kind: "value",
          names: ANTIGRAVITY_MODEL_FLAGS,
          lift: "separate-and-long-equals"
        }
      ],
      "--model"
    ),
    midSession: { kind: "agent-picker", command: "/model" }
  },
  unknownModelOptions: [ANTIGRAVITY_EFFORT],
  composeModelValue: (modelId, values) => composeAntigravityLaunchModel(modelId, values.effort)
};

// src/shared/text-generation/launch/claude-background-run-isolation.ts
function claudeBackgroundArgs(strictMcp = true, userArgs = []) {
  const hasSettings = userArgs.some((arg) => arg === "--settings" || arg.startsWith("--settings="));
  return [
    ...strictMcp ? ["--strict-mcp-config"] : [],
    ...hasSettings ? [] : ["--settings", '{"disableAllHooks":true}']
  ];
}

// src/shared/json-stream/json-text-structure-limit.ts
var JsonTextStructureCapacityError = class extends Error {
  constructor(resource, limit) {
    super(
      resource === "structuralTokens" ? `JSON structure exceeds ${limit} tokens` : `JSON nesting exceeds ${limit} levels`
    );
    this.resource = resource;
    this.limit = limit;
    this.name = "JsonTextStructureCapacityError";
  }
  resource;
  limit;
};
function assertJsonTextStructureWithinLimits(content, limits) {
  new JsonTextStructureValidator(limits).consume(content);
}
var JsonTextStructureValidator = class {
  constructor(limits) {
    this.limits = limits;
    assertLimit(limits.structuralTokens);
    assertLimit(limits.nestingDepth);
  }
  limits;
  structuralTokens = 0;
  depth = 0;
  maximumDepth = 0;
  inString = false;
  escaped = false;
  consume(content) {
    let linearString = false;
    for (let index = 0; index < content.length; index += 1) {
      const character = content[index];
      if (this.inString) {
        if (this.escaped) {
          this.escaped = false;
          continue;
        }
        if (!linearString) {
          const quote = content.indexOf('"', index);
          const end = quote === -1 ? content.length : quote;
          let backslashes = 0;
          for (let at = end - 1; at >= index && content[at] === "\\"; at -= 1) {
            backslashes++;
          }
          if (quote === -1) {
            this.escaped = backslashes % 2 !== 0;
            return;
          }
          index = quote;
          if (backslashes % 2 === 0) {
            this.inString = false;
          } else {
            linearString = true;
          }
          continue;
        }
        if (character === "\\") {
          this.escaped = true;
        } else if (character === '"') {
          this.inString = false;
          linearString = false;
        }
        continue;
      }
      if (character === '"') {
        this.inString = true;
        continue;
      }
      if (!isStructuralToken(character)) {
        continue;
      }
      this.structuralTokens++;
      if (this.structuralTokens > this.limits.structuralTokens) {
        throw new JsonTextStructureCapacityError("structuralTokens", this.limits.structuralTokens);
      }
      if (character === "{" || character === "[") {
        this.depth++;
        this.maximumDepth = Math.max(this.maximumDepth, this.depth);
        if (this.depth > this.limits.nestingDepth) {
          throw new JsonTextStructureCapacityError("nestingDepth", this.limits.nestingDepth);
        }
      } else if (character === "}" || character === "]") {
        this.depth = Math.max(0, this.depth - 1);
      }
    }
  }
  usage() {
    return { structuralTokens: this.structuralTokens, nestingDepth: this.maximumDepth };
  }
};
function assertLimit(value) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError("JSON structure limits must be non-negative safe integers");
  }
}
function isStructuralToken(character) {
  return character === "{" || character === "}" || character === "[" || character === "]" || character === "," || character === ":";
}

// src/shared/agent-session/options/model-catalog/model-id-label.ts
function labelFromModelId(id) {
  return id.replace(
    /(^|[/-])([a-z]+-)((?:[1-9]\d|\d)(?:-(?:[1-9]\d|\d))+)(?=$|[-/[])/gi,
    (match, start, name, version2) => /^\d\d(?:-\d\d)+$/.test(version2) ? match : `${start}${name}${version2.replace(/-/g, ".")}`
  ).replace(/\[(\d+[km])\]$/i, (_, size) => ` (${size.toUpperCase()} context)`).split(/[/-]/).filter(Boolean).map((part) => {
    if (/^gpt$/i.test(part)) {
      return "GPT";
    }
    return part.length <= 3 && /^\d/.test(part) ? part.toUpperCase() : part.charAt(0).toUpperCase() + part.slice(1);
  }).join(" ");
}
function withoutClaudeVendor(label) {
  return label.replace(/^Claude (?=[a-z])/i, "");
}

// src/shared/agent-session/options/model-catalog/claude-model-list-probe.ts
var CLAUDE_MODEL_LIST_STDIN = `${JSON.stringify({
  type: "control_request",
  request_id: "orca-model-discovery",
  request: { subtype: "list_models" }
})}
`;
function buildClaudeModelListArgs(strictMcp = true, userArgs = []) {
  return [
    "-p",
    "--input-format",
    "stream-json",
    "--output-format",
    "stream-json",
    "--verbose",
    ...claudeBackgroundArgs(strictMcp, userArgs)
  ];
}
var CLAUDE_MODEL_LIST_ARGS = buildClaudeModelListArgs();
function claudeListedModelLabel(modelId) {
  return withoutClaudeVendor(labelFromModelId(modelId.replace(/-\d{8}(?=$|\[)/, "")));
}
function claudeCliModelLabel(displayName) {
  return /^Claude [a-z]+ \d/i.test(displayName) ? withoutClaudeVendor(displayName) : displayName;
}
function claudeAliasLabel(alias, label, listed) {
  const taken = (candidate) => listed.some((row) => row.label === candidate);
  if (!taken(label)) {
    return label;
  }
  const aliasLabel = claudeListedModelLabel(alias);
  if (!taken(aliasLabel)) {
    return aliasLabel;
  }
  const qualified = `${aliasLabel} (${alias})`;
  if (!taken(qualified)) {
    return qualified;
  }
  if (!taken(alias)) {
    return alias;
  }
  let suffix = 2;
  while (taken(`${qualified} ${suffix}`)) {
    suffix += 1;
  }
  return `${qualified} ${suffix}`;
}
var CLAUDE_MODEL_LIST_JSON_LIMITS = {
  structuralTokens: 64 * 1024,
  nestingDepth: 16
};
function toListedModel(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const raw = value;
  const id = typeof raw.value === "string" ? raw.value.trim() : "";
  if (!id || raw.disabled === true) {
    return null;
  }
  const label = typeof raw.displayName === "string" && raw.displayName.trim() ? claudeCliModelLabel(raw.displayName) : id;
  const description = typeof raw.description === "string" && raw.description.trim() ? raw.description : void 0;
  const effortLevels = raw.supportsEffort === true && Array.isArray(raw.supportedEffortLevels) ? raw.supportedEffortLevels.filter((level) => typeof level === "string") : [];
  return {
    id,
    label,
    ...description ? { description } : {},
    effortLevels,
    supportsFastMode: raw.supportsFastMode === true,
    ...typeof raw.supportsAutoMode === "boolean" ? { supportsAutoMode: raw.supportsAutoMode } : {}
  };
}
function valueOf(entry) {
  return entry && typeof entry === "object" && "value" in entry ? entry.value : void 0;
}
function resolvedModelOf(entry) {
  const resolved = entry && typeof entry === "object" && "resolvedModel" in entry ? entry.resolvedModel : void 0;
  return typeof resolved === "string" && resolved.trim() ? resolved : null;
}
function parseClaudeModelList(stdout) {
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line3 = rawLine.trim();
    if (!line3.startsWith("{") || !line3.includes("control_response")) {
      continue;
    }
    let parsed;
    try {
      assertJsonTextStructureWithinLimits(line3, CLAUDE_MODEL_LIST_JSON_LIMITS);
      parsed = JSON.parse(line3);
    } catch {
      continue;
    }
    if (parsed.type !== "control_response" || parsed.response?.subtype !== "success") {
      continue;
    }
    const models = parsed.response.response?.models;
    if (!Array.isArray(models)) {
      continue;
    }
    const rows = models.filter((entry) => valueOf(entry) !== "default");
    const defaultRuns = resolvedModelOf(models.find((entry) => valueOf(entry) === "default"));
    const listed = [];
    for (const entry of [...rows, ...models.filter((entry2) => !rows.includes(entry2))]) {
      const model = toListedModel(entry);
      const resolved = resolvedModelOf(entry);
      const id = resolved ?? model?.id;
      if (!model || !id || id === "default" || listed.some((row) => row.id === id)) {
        continue;
      }
      listed.push({
        ...model,
        id,
        ...resolved ? { resolvedModel: resolved } : {},
        ...resolved && resolved !== model.id ? { label: claudeListedModelLabel(resolved) } : {},
        ...defaultRuns !== null && id === defaultRuns ? { isDefault: true } : {}
      });
    }
    for (const entry of rows) {
      const model = toListedModel(entry);
      const resolved = resolvedModelOf(entry);
      if (model && !listed.some((row) => row.id === model.id)) {
        listed.push({
          ...model,
          label: claudeAliasLabel(model.id, model.label, listed),
          ...resolved ? { resolvedModel: resolved } : {}
        });
      }
    }
    if (listed.length > 0) {
      return listed;
    }
  }
  return [];
}

// src/shared/agent-session/options/catalog-providers/agent-session-option-catalog-claude-codex.ts
var STANDARD_EFFORT_CHOICES = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" }
];
var EXTENDED_EFFORT_CHOICES = [
  ...STANDARD_EFFORT_CHOICES,
  { value: "xhigh", label: "Extra high" },
  { value: "max", label: "Max" }
];
function claudeEffort(extended2) {
  return claudeEffortWithChoices(extended2 ? EXTENDED_EFFORT_CHOICES : STANDARD_EFFORT_CHOICES);
}
function claudeEffortWithChoices(choices) {
  return {
    id: "effort",
    label: "Effort",
    category: "thought_level",
    kind: {
      type: "select",
      choices,
      defaultValue: choices.some((choice) => choice.value === "high") ? "high" : choices[0]?.value ?? "high"
    },
    apply: {
      ...agentChoiceCliApply(
        "claude",
        [
          {
            kind: "value",
            names: ["--effort"],
            lift: "separate-and-long-equals"
          }
        ],
        "--effort"
      ),
      midSession: { kind: "command", build: (value) => `/effort ${String(value)}` }
    }
  };
}
function createClaudeCatalogOptions(args) {
  const effortChoices = EXTENDED_EFFORT_CHOICES.filter(
    (choice) => args.effortLevelIds.includes(choice.value)
  );
  return [
    ...effortChoices.length > 0 ? [claudeEffortWithChoices(effortChoices)] : [],
    ...args.supportsFastMode ? [CLAUDE_FAST_MODE] : []
  ];
}
function parseClaudeCatalogModels(stdout) {
  return parseClaudeModelList(stdout).map((model) => {
    return {
      id: model.id,
      label: model.label,
      ...model.description ? { description: model.description } : {},
      ...model.resolvedModel ? { resolvedModel: model.resolvedModel } : {},
      options: createClaudeCatalogOptions({
        effortLevelIds: model.effortLevels,
        supportsFastMode: model.supportsFastMode
      })
    };
  });
}
var CLAUDE_FAST_MODE = {
  id: "fastMode",
  label: "Fast mode",
  category: "mode",
  kind: { type: "boolean", defaultValue: false },
  apply: {
    ...agentChoiceCliApply(
      "claude",
      [{ kind: "settings", names: ["--settings"], key: "fastMode", lift: "merged-json" }],
      "--settings"
    ),
    midSession: { kind: "toggle-command", command: "/fast" }
  }
};
var CLAUDE_SESSION_OPTION_CATALOG = {
  supportsWorkerLaunchPreferences: true,
  // Use CLI family aliases/labels across versions; pinned names mislabel older hosts and break header/model-echo matching. listModels supplies exact host names.
  models: [
    {
      id: "fable",
      label: "Fable",
      description: "Most capable for the hardest, longest-running tasks",
      options: [claudeEffort(true)]
    },
    {
      id: "opus",
      label: "Opus",
      description: "Best for everyday, complex tasks",
      options: [claudeEffort(true), CLAUDE_FAST_MODE]
    },
    {
      id: "sonnet",
      label: "Sonnet",
      description: "Efficient for routine tasks",
      isDefault: true,
      options: [claudeEffort(true)]
    },
    {
      id: "haiku",
      label: "Haiku",
      description: "Fastest for quick answers",
      options: []
    }
  ],
  modelApply: {
    ...agentChoiceCliApply(
      "claude",
      [
        {
          kind: "value",
          names: ["--model"],
          lift: "separate-and-long-equals"
        }
      ],
      "--model"
    ),
    midSession: {
      kind: "command",
      build: (value) => `/model ${String(value)}`,
      pickerCommand: "/model",
      // Detect the actual cached-history confirmation prompt so ordinary model changes stay in native chat.
      detectAgentInteraction: "claude-model-switch-confirmation"
    }
  },
  unknownModelOptions: [claudeEffort(true), CLAUDE_FAST_MODE],
  listModels: {
    command: `echo '${CLAUDE_MODEL_LIST_STDIN.trim()}' | claude ${CLAUDE_MODEL_LIST_ARGS.join(" ")}`,
    parse: parseClaudeCatalogModels
  }
};
var CODEX_EFFORT_CHOICES = [
  { value: "minimal", label: "Minimal" },
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "xhigh", label: "Extra high" },
  { value: "max", label: "Max" },
  { value: "ultra", label: "Ultra" },
  { value: "persistent", label: "Persistent" }
];
function codexEffort(ceiling) {
  const ceilingIndex = CODEX_EFFORT_CHOICES.findIndex((choice) => choice.value === ceiling);
  return {
    id: "effort",
    label: "Reasoning effort",
    category: "thought_level",
    kind: {
      type: "select",
      choices: CODEX_EFFORT_CHOICES.slice(0, ceilingIndex + 1),
      defaultValue: "medium"
    },
    apply: {
      ...agentChoiceCliApply(
        "codex",
        [
          {
            kind: "config",
            names: ["-c", "--config"],
            key: "model_reasoning_effort",
            lift: "codex-bare-string"
          },
          { kind: "value", names: ["--reasoning-effort"], lift: "never" }
        ],
        "-c"
      ),
      midSession: { kind: "agent-picker", command: "/model", delivery: "type" }
    }
  };
}
var CODEX_SERVICE_TIER = {
  id: "serviceTier",
  label: "Speed",
  category: "mode",
  kind: { type: "select", choices: [], defaultValue: "default" },
  apply: agentChoiceCliApply(
    "codex",
    [{ kind: "config", names: ["-c", "--config"], key: "service_tier", lift: "codex-bare-string" }],
    "-c"
  )
};
var CODEX_SESSION_OPTION_CATALOG = {
  supportsWorkerLaunchPreferences: true,
  hostListingNamesConfiguredModel: true,
  // Auth scopes Codex access; keep a short seed and admit unknown persisted IDs.
  models: [
    // Why: only this model advertises "persistent" (keep working on long-running tasks); unknown models stop at ultra.
    {
      id: "gpt-6.3-astra",
      label: "GPT-6.3 Astra",
      options: [codexEffort("persistent")]
    },
    {
      id: "gpt-5.6-sol",
      label: "GPT-5.6 Sol",
      options: [codexEffort("ultra")]
    },
    {
      id: "gpt-5.6-terra",
      label: "GPT-5.6 Terra",
      options: [codexEffort("ultra")]
    },
    {
      id: "gpt-5.6-luna",
      label: "GPT-5.6 Luna",
      options: [codexEffort("max")]
    },
    { id: "gpt-5.5", label: "GPT-5.5", options: [codexEffort("xhigh")] },
    {
      id: "gpt-5.2-codex",
      label: "GPT-5.2 Codex",
      options: [codexEffort("xhigh")]
    }
  ],
  modelApply: {
    ...agentChoiceCliApply(
      "codex",
      [
        {
          kind: "value",
          names: ["-m", "--model"],
          lift: "separate-and-long-equals"
        },
        { kind: "config", names: ["-c", "--config"], key: "model", lift: "codex-bare-string" }
      ],
      "-m"
    ),
    // Codex treats multi-character writes as paste; type the command and let its picker select an account-supported model.
    midSession: { kind: "agent-picker", command: "/model", delivery: "type" }
  },
  // New models may support max/ultra; unsupported efforts fall back to the model default instead of failing.
  unknownModelOptions: [codexEffort("ultra"), CODEX_SERVICE_TIER]
};

// src/shared/source-control/ai/generation/commit-message-model-parsers.ts
var OPENAI_THINKING_LEVELS = [
  { id: "low", label: "Low" },
  { id: "medium", label: "Medium" },
  { id: "high", label: "High" },
  { id: "xhigh", label: "Extra High" }
];
function uniqueModels(models) {
  const seen = /* @__PURE__ */ new Set();
  return models.filter((model) => {
    if (!model.id || seen.has(model.id)) {
      return false;
    }
    seen.add(model.id);
    return true;
  });
}
function* iterateModelOutputLines(output) {
  let lineStart = 0;
  for (let index = 0; index < output.length; index++) {
    const code = output.charCodeAt(index);
    if (code !== 10 && code !== 13) {
      continue;
    }
    yield output.slice(lineStart, index);
    if (code === 13 && output.charCodeAt(index + 1) === 10) {
      index++;
    }
    lineStart = index + 1;
  }
  if (lineStart <= output.length) {
    yield output.slice(lineStart);
  }
}
function withOpenAiThinking(id) {
  return /(?:gpt-5|codex)/i.test(id) ? { thinkingLevels: OPENAI_THINKING_LEVELS, defaultThinkingLevel: "low" } : {};
}
function parseCursorModels(stdout) {
  const models = [];
  for (const rawLine of iterateModelOutputLines(stdout)) {
    const match = /^(\S+)(?:\s+-\s+(.+?))?(?:\s+\(((?:current|default)(?:,\s*(?:current|default))?)\))?$/i.exec(
      rawLine.trim()
    );
    if (!match || !match[2] && !/^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/i.test(match[1])) {
      continue;
    }
    models.push({
      id: match[1],
      label: match[2] ?? match[1],
      .../default/i.test(match[3] ?? "") ? { isDefault: true } : {},
      ...withOpenAiThinking(match[1])
    });
  }
  return uniqueModels(models);
}

// src/shared/agent-session/options/catalog-providers/agent-session-option-catalog-gemini-cursor.ts
var GEMINI_SESSION_OPTION_CATALOG = {
  // As `gemini --list-models` lists them (0.72.0); no choice keeps Gemini's own Auto routing.
  models: [
    { id: "gemini-3.1-pro-preview", label: "Gemini 3.1 Pro Preview", options: [] },
    { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash", options: [] },
    { id: "gemini-3-flash-preview", label: "Gemini 3 Flash Preview", options: [] },
    { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro", options: [] },
    { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash Lite", options: [] }
  ],
  modelApply: {
    ...agentChoiceCliApply(
      "gemini",
      [
        {
          kind: "value",
          names: ["-m", "--model"],
          lift: "separate-and-long-equals"
        }
      ],
      "-m"
    ),
    midSession: { kind: "agent-picker", command: "/model" }
  }
};
var CURSOR_CLI_EFFORTS = [
  { value: "none", label: "None" },
  { value: "minimal", label: "Minimal" },
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "xhigh", label: "XHigh" },
  { value: "extra-high", label: "Extra high" },
  { value: "max", label: "Max" }
];
var CURSOR_CLI_MODEL_SUFFIX = new RegExp(
  `^(-thinking)?(?:-(${CURSOR_CLI_EFFORTS.map(({ value }) => value).join("|")}))?(-fast)?$`
);
function isCursorCliVariant(modelId) {
  return [...modelId].some(
    (char, index) => char === "-" && index > 0 && CURSOR_CLI_MODEL_SUFFIX.test(modelId.slice(index))
  );
}
var CURSOR_EFFORT = {
  id: "effort",
  label: "Effort",
  category: "thought_level",
  kind: {
    type: "select",
    choices: [
      { value: "low", label: "Low" },
      { value: "medium", label: "Medium" },
      { value: "high", label: "High" }
    ],
    defaultValue: "high"
  },
  apply: { composedIntoModel: true }
};
var CURSOR_LISTED_EFFORT = {
  ...CURSOR_EFFORT,
  kind: { type: "select", choices: CURSOR_CLI_EFFORTS, defaultValue: "" }
};
var CURSOR_FAST = {
  id: "fastMode",
  label: "Fast mode",
  category: "mode",
  kind: { type: "boolean", defaultValue: false },
  apply: { composedIntoModel: true }
};
var CURSOR_THINKING = {
  id: "thinking",
  label: "Thinking",
  category: "model_config",
  kind: { type: "boolean", defaultValue: true },
  apply: { composedIntoModel: true }
};
function parseCursorCatalogModels(stdout) {
  return parseCursorModels(stdout).map(({ id, label, isDefault }) => ({
    id,
    label,
    ...isDefault ? { isDefault } : {},
    options: []
  }));
}
var CURSOR_SESSION_OPTION_CATALOG = {
  supportsWorkerLaunchPreferences: true,
  models: [
    { id: "auto", label: "Auto", isDefault: true, options: [] },
    {
      id: "gpt-5.3-codex",
      label: "GPT-5.3 Codex",
      options: [CURSOR_EFFORT, CURSOR_FAST]
    },
    {
      id: "claude-opus-4-8",
      label: "Claude Opus 4.8",
      options: [CURSOR_THINKING, CURSOR_EFFORT]
    }
  ],
  modelApply: {
    ...agentChoiceCliApply(
      "cursor",
      [
        {
          kind: "value",
          names: ["-m", "--model"],
          lift: "separate-and-long-equals"
        }
      ],
      "--model"
    ),
    midSession: { kind: "command", build: (value) => `/model ${String(value)}` }
  },
  unknownModelOptions: [CURSOR_LISTED_EFFORT, CURSOR_FAST],
  composeModelValue: (modelId, values) => {
    if (modelId === "auto" || modelId === "default") {
      return "auto";
    }
    if (isCursorCliVariant(modelId)) {
      return modelId;
    }
    const effort = typeof values.effort === "string" ? `-${values.effort === "extra-high" ? "xhigh" : values.effort}` : "";
    const fast = values.fastMode === true ? "-fast" : "";
    const thinking = modelId.startsWith("claude-") && (values.thinking === true || values.thinking === void 0 && (effort || fast)) ? "-thinking" : "";
    return `${modelId}${thinking}${effort}${fast}`;
  },
  listModels: { command: "cursor-agent models", parse: parseCursorCatalogModels }
};

// src/shared/agent-session/options/model-catalog/grok-model-list-probe.ts
var AVAILABLE_MODELS_HEADER = "Available models:";
var MODEL_BULLET = /^\s*[*-]\s+([^\s(]+)(.*)$/;
var DEFAULT_MARKER = /\(default\)/;
function parseGrokModelList(stdout) {
  const lines = stdout.split(/\r?\n/);
  const headerIndex = lines.findIndex((line3) => line3.trim() === AVAILABLE_MODELS_HEADER);
  if (headerIndex === -1) {
    return [];
  }
  const byId = /* @__PURE__ */ new Map();
  for (const line3 of lines.slice(headerIndex + 1)) {
    if (line3.trim() === "" && byId.size > 0) {
      break;
    }
    const match = MODEL_BULLET.exec(line3);
    const id = match?.[1];
    if (!id) {
      continue;
    }
    const model = byId.get(id) ?? { id, label: labelFromModelId(id) };
    if (DEFAULT_MARKER.test(match[2])) {
      model.isDefault = true;
    }
    byId.set(id, model);
  }
  return [...byId.values()];
}

// src/shared/agent-session/options/catalog-providers/agent-session-option-catalog-grok.ts
var GROK_EFFORT_CHOICES = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "xhigh", label: "Extra high" }
];
function grokEffort(ceiling) {
  const ceilingIndex = GROK_EFFORT_CHOICES.findIndex((choice) => choice.value === ceiling);
  return {
    // Keep effort: strict LaunchPreferences drops/rejects novel IDs at client/wire boundaries.
    id: "effort",
    label: "Reasoning effort",
    category: "thought_level",
    kind: {
      type: "select",
      choices: GROK_EFFORT_CHOICES.slice(0, ceilingIndex + 1),
      // Every grok model defaults to high; an untouched picker must not silently escalate.
      defaultValue: "high"
    },
    apply: {
      ...agentChoiceCliApply(
        "grok",
        [
          {
            kind: "value",
            names: ["--effort", "--reasoning-effort"],
            lift: "separate-and-long-equals"
          }
        ],
        "--reasoning-effort"
      ),
      midSession: { kind: "command", build: (value) => `/effort ${String(value)}` }
    }
  };
}
function parseGrokCatalogModels(stdout) {
  return parseGrokModelList(stdout).map((model) => ({ ...model, options: [] }));
}
var GROK_SESSION_OPTION_CATALOG = {
  supportsWorkerLaunchPreferences: true,
  // Account and model config scope access; seed verified models and discover the rest.
  models: [
    {
      id: "grok-4.7",
      label: "Grok 4.7",
      description: "xAI's latest frontier model",
      isDefault: true,
      options: [grokEffort("xhigh")]
    },
    {
      id: "grok-4.6",
      label: "Grok 4.6",
      description: "xAI's previous frontier model",
      options: [grokEffort("xhigh")]
    },
    {
      id: "grok-4.5",
      label: "Grok 4.5",
      description: "An earlier xAI frontier model",
      options: [grokEffort("high")]
    }
  ],
  modelApply: {
    ...agentChoiceCliApply(
      "grok",
      [{ kind: "value", names: ["-m", "--model"], lift: "separate-and-long-equals" }],
      "-m"
    ),
    // agent-picker replaces the list and never persists a model, preventing -m emission.
    midSession: { kind: "command", build: (value) => `/model ${String(value)}` }
  },
  // Supply effort for IDs absent from the launch seed. Use the widest menu: unsupported tiers warn, withheld tiers are unreachable.
  unknownModelOptions: [grokEffort("xhigh")],
  // Authoritative discovery must retire stale IDs because grok fails launch on them.
  discoveredModelsAreAuthoritative: true,
  // Match the CLI's reported Default model and (default) row marker.
  defaultModelIsCliDefault: true,
  listModels: { command: "grok models", parse: parseGrokCatalogModels }
};

// src/shared/agent-session/options/catalog-providers/agent-session-option-catalog-muse.ts
var MUSE_EFFORT = {
  id: "effort",
  label: "Reasoning effort",
  category: "thought_level",
  kind: {
    type: "select",
    choices: [
      { value: "minimal", label: "Minimal" },
      { value: "low", label: "Low" },
      { value: "medium", label: "Medium" },
      { value: "high", label: "High" },
      { value: "xhigh", label: "Extra high" },
      { value: "max", label: "Max" },
      { value: "ultra", label: "Ultra" }
    ],
    defaultValue: "high"
  },
  apply: {
    ...agentChoiceCliApply(
      "muse",
      [
        {
          kind: "value",
          names: ["--reasoning-effort"],
          lift: "separate-and-long-equals"
        }
      ],
      "--reasoning-effort"
    )
  }
};
var MUSE_SESSION_OPTION_CATALOG = {
  supportsWorkerLaunchPreferences: true,
  // Muse has account-scoped IDs and no listing command: seed no picker; let worker-start pass the caller's --model.
  models: [],
  modelApply: {
    ...agentChoiceCliApply(
      "muse",
      [
        {
          kind: "value",
          names: ["--model"],
          lift: "separate-and-long-equals"
        }
      ],
      "--model"
    )
  },
  unknownModelOptions: [MUSE_EFFORT]
};

// src/shared/agent-session/options/model-catalog/omp-model-list-probe.ts
function parseJsonObject(stdout) {
  const trimmed = stdout.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start === -1 || end <= start) {
      return null;
    }
    try {
      return JSON.parse(trimmed.slice(start, end + 1));
    } catch {
      return null;
    }
  }
}
function ompModelSelector(provider, model) {
  return provider && model ? `${provider}/${model}` : null;
}
function parseOmpModelList(stdout) {
  const parsed = parseJsonObject(stdout);
  if (!parsed || typeof parsed !== "object" || !("models" in parsed)) {
    return [];
  }
  const rows = parsed.models;
  if (!Array.isArray(rows)) {
    return [];
  }
  const byId = /* @__PURE__ */ new Map();
  for (const row of rows) {
    const value = row;
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      continue;
    }
    const provider = "provider" in value && typeof value.provider === "string" ? value.provider.trim() : "";
    const bareId = "id" in value && typeof value.id === "string" ? value.id.trim() : "";
    const selector = "selector" in value && typeof value.selector === "string" ? value.selector.trim() : "";
    const id = selector || ompModelSelector(provider, bareId);
    if (!id || byId.has(id)) {
      continue;
    }
    const name = "name" in value && typeof value.name === "string" ? value.name.trim() : "";
    const contextWindow = "contextWindow" in value && typeof value.contextWindow === "number" ? value.contextWindow : null;
    byId.set(id, {
      id,
      label: name || labelFromModelId(id),
      // Provider distinguishes identical model labels across accounts/providers.
      ...provider ? { description: provider } : {},
      ...contextWindow !== null && Number.isFinite(contextWindow) && contextWindow > 0 ? { contextWindowTokens: contextWindow } : {}
    });
  }
  return [...byId.values()];
}

// src/shared/agent-session/options/catalog-providers/agent-session-option-catalog-omp.ts
function parseOmpCatalogModels(stdout) {
  return parseOmpModelList(stdout).map((model) => ({ ...model, options: [] }));
}
var OMP_THINKING = {
  id: "effort",
  label: "Thinking",
  category: "thought_level",
  kind: {
    type: "select",
    choices: [
      { value: "off", label: "Off" },
      { value: "minimal", label: "Minimal" },
      { value: "low", label: "Low" },
      { value: "medium", label: "Medium" },
      { value: "high", label: "High" },
      { value: "xhigh", label: "Extra high" },
      { value: "max", label: "Max" },
      { value: "auto", label: "Auto" }
    ],
    // OMP's own config decides the level when none is sent; no listed choice stands for it.
    defaultValue: ""
  },
  apply: agentChoiceCliApply(
    "omp",
    [{ kind: "value", names: ["--thinking"], lift: "separate-and-long-equals" }],
    "--thinking"
  )
};
var OMP_SESSION_OPTION_CATALOG = {
  supportsWorkerLaunchPreferences: true,
  // OMP models depend on configured provider keys; unknown /model IDs fail. Seed none, discover picker rows, and retain the hook-reported current model.
  models: [],
  modelApply: {
    ...agentChoiceCliApply(
      "omp",
      [
        {
          kind: "value",
          names: ["--model"],
          lift: "separate-and-long-equals"
        }
      ],
      "--model"
    ),
    // OMP only opens its TUI picker for /model; our extension applies the exact selector.
    midSession: { kind: "command", build: (value) => `/orca-model ${String(value)}` }
  },
  // Saved model IDs remain launch selections even when discovery no longer lists them.
  discoveredModelsAreAuthoritative: true,
  unknownModelOptions: [OMP_THINKING],
  listModels: { command: "omp models --json", parse: parseOmpCatalogModels }
};

// src/shared/agent-session/options/reconciliation/structured-agent-session-effective-effort.ts
var PI_THINKING_LEVELS = [
  "off",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max"
];

// src/shared/agent-session/options/catalog-providers/agent-session-option-catalog-pi.ts
var PI_LAUNCH_OPTION_CATALOG = {
  supportsWorkerLaunchPreferences: true,
  // Pi models depend on configured providers; ids are opaque `provider/id` selectors.
  models: [],
  modelApply: agentChoiceCliApply(
    "pi",
    [
      {
        kind: "value",
        names: ["--model"],
        lift: "separate-and-long-equals",
        // Pi's CLI fuzzy-matches `--model`; chats need exact ids, so Arguments never become a model choice.
        recognizes: () => false
      }
    ],
    "--model"
  ),
  unknownModelOptions: [
    {
      id: "effort",
      label: "Reasoning effort",
      category: "thought_level",
      kind: {
        type: "select",
        choices: PI_THINKING_LEVELS.map((level) => ({ value: level, label: level })),
        // Pi's own config decides the level when none is sent.
        defaultValue: ""
      },
      apply: agentChoiceCliApply(
        "pi",
        [
          {
            kind: "value",
            names: ["--thinking"],
            lift: "separate-and-long-equals",
            recognizes: (value) => PI_THINKING_LEVELS.includes(value)
          }
        ],
        "--thinking"
      )
    }
  ]
};

// src/shared/agent-launch/startup/claude-chat-entrypoint.ts
var CLAUDE_ENTRYPOINT_ENV = "CLAUDE_CODE_ENTRYPOINT";

// src/shared/agent-launch/startup/parent-agent-session-env.ts
var PARENT_AGENT_SESSION_STAMP_ENV_KEYS = [
  "CLAUDECODE",
  "CLAUDE_CODE_CHILD_SESSION",
  "CLAUDE_CODE_SESSION_ID",
  "CLAUDE_CODE_BRIDGE_SESSION_ID",
  "CLAUDE_CODE_HOST_SESSION_ID",
  "CLAUDE_CODE_SESSION_ATTENDED",
  "CLAUDE_CODE_MESSAGING_SOCKET",
  "CLAUDE_CODE_MESSAGING_TOKEN",
  "CLAUDE_CODE_EXECPATH",
  CLAUDE_ENTRYPOINT_ENV,
  "CLAUDE_CODE_DESKTOP_APP_VERSION",
  "CLAUDE_EFFORT",
  "CLAUDE_PID",
  "CLAUDE_AGENT_SDK_VERSION",
  "CODEX_THREAD_ID",
  "CODEX_SESSION_ID",
  "CODEX_TOOL_CALL_ID",
  "CODEX_VERSION",
  "CODEX_CI",
  "CODEX_PERMISSION_PROFILE",
  "CODEX_APPLY_PATCH_PRESERVE_LINE_ENDINGS",
  "CODEX_PLUGIN_METRICS_OUTPUT",
  // Registered Core needs Codex Desktop's package identity, which no Orca-launched process has (#39272).
  "CODEX_WINDOWS_REGISTERED_CORE"
];
var stampKeys = new Set(PARENT_AGENT_SESSION_STAMP_ENV_KEYS);

// src/shared/shell/launch/powershell-native-argument.ts
var POWERSHELL_TYPOGRAPHIC_SINGLE_QUOTES = "\u2018\u2019\u201A\u201B";
var SINGLE_QUOTES = new RegExp(`['${POWERSHELL_TYPOGRAPHIC_SINGLE_QUOTES}]`, "g");

// src/shared/agent-launch/permissions/agent-chat-permission-mode-option-id.ts
var AGENT_CHAT_PERMISSION_MODE_OPTION_ID = "permissionMode";

// src/shared/agent-launch/permissions/agent-chat-permission-mode.ts
var AGENT_CHAT_PERMISSION_MODES = [
  "ask",
  "accept-edits",
  "auto",
  "full-access"
];

// src/shared/connector-asker-contract.ts
var CONNECTOR_ASKER_PLACE_KINDS = [
  "direct_message",
  "group_message",
  "public_channel",
  "private_channel",
  "channel",
  "issue",
  "pull_request"
];
var createPersonFields = () => ({
  userId: string2().min(1).max(128),
  name: string2().min(1).max(200).optional()
});
var ConnectorContextItem = lazyZodSchema(() => {
  const personFields = createPersonFields();
  return discriminatedUnion("kind", [
    object({ kind: literal("earlier"), ...personFields, text: string2() }),
    object({ kind: literal("no_access"), ...personFields, text: string2() }),
    object({ kind: literal("issue"), text: string2() }),
    object({ kind: literal("unreadable") }),
    object({
      kind: literal("bot"),
      name: string2().min(1).max(200).optional(),
      text: string2()
    }),
    object({ kind: literal("more") })
  ]);
});
var MAX_EARLIER_OWN_MESSAGES = 10;
var MAX_EARLIER_OWN_TEXT = 4e3;
var MAX_EARLIER_OWN_FILES = 10;
var MAX_EPOCH_MS = 864e13;
var ConnectorEarlierOwnMessage = lazyZodSchema(
  () => object({
    text: string2().max(MAX_EARLIER_OWN_TEXT),
    at: number2().int().nonnegative().max(MAX_EPOCH_MS),
    messageRef: string2().min(1).max(2048).optional(),
    files: array(
      object({
        id: string2(),
        name: string2().max(1024),
        type: string2().optional(),
        size: number2().int().nonnegative().optional()
      })
    ).max(MAX_EARLIER_OWN_FILES).optional(),
    filesMore: literal(true).optional(),
    shared: literal(true).optional(),
    cut: literal(true).optional()
  })
);
var ConnectorEarlierOwn = lazyZodSchema(
  () => object({
    messages: array(ConnectorEarlierOwnMessage).min(1).max(MAX_EARLIER_OWN_MESSAGES),
    more: literal(true).optional()
  })
);
var ConnectorAskerVia = lazyZodSchema(
  () => object({ userId: string2().min(1).max(128), name: string2().min(1).max(200) }).optional().catch(void 0)
);
var ConnectorAsker = lazyZodSchema(
  () => object({
    ...createPersonFields(),
    role: _enum(["owner", "member"]),
    place: object({ kind: _enum(CONNECTOR_ASKER_PLACE_KINDS), id: string2().min(1).max(256) }),
    text: string2().min(1),
    context: array(ConnectorContextItem),
    // Shown with the asker's tag: where they wrote it, and their picture. Unchecked here; see
    // readConnectorMessageAsker for the hosts either may name.
    url: string2().min(1).max(2048).optional().catch(void 0),
    avatarUrl: string2().min(1).max(2048).optional().catch(void 0),
    // The message itself as an action ref, which `orca bot reply --react` reacts on.
    messageRef: string2().min(1).max(2048).optional().catch(void 0),
    // A bare mention's request; one this build can't read is dropped alone, and the bot then greets.
    earlierOwn: ConnectorEarlierOwn.optional().catch(void 0),
    via: ConnectorAskerVia,
    // Another Slack app on the bot's Who can ask wrote it, not a person: userId is its bot user.
    app: literal(true).optional().catch(void 0),
    // The Orca account the asker's Slack login is linked to, as the cloud stamped it: a teammate the
    // bot is shared with, asking through Slack.
    viaAccount: string2().min(1).max(128).optional().catch(void 0),
    // Orca's own lines on where it was asked (GitHub: the branch, how to post there): the agent reads
    // them after the message, and the chat doesn't show them.
    note: string2().min(1).max(4e3).optional().catch(void 0)
  })
);

// src/shared/connectors/external-conversation-link.ts
var CONNECTOR_SOURCES = [
  "slack",
  "github",
  "linear",
  "discord",
  "telegram",
  "lark"
];
var CONNECTOR_SOURCE_NAMES = {
  slack: "Slack",
  github: "GitHub",
  linear: "Linear",
  discord: "Discord",
  telegram: "Telegram",
  lark: "Feishu / Lark"
};

// src/shared/connector-message-asker.ts
var LINK_HOSTS = {
  slack: ["app.slack.com"],
  github: ["github.com"],
  linear: ["linear.app"]
};
var AVATAR_HOSTS = [
  ".slack-edge.com",
  "avatars.githubusercontent.com",
  "public.linear.app"
];
function httpsHostIn(value, hosts) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) {
    return false;
  }
  return hosts.some(
    (host) => host.startsWith(".") ? url.hostname.endsWith(host) : url.hostname === host
  );
}
function isConnectorAskerLink(source, value) {
  const hosts = LINK_HOSTS[source];
  return hosts !== void 0 && httpsHostIn(value, hosts);
}
function isConnectorAvatarUrl(value) {
  return httpsHostIn(value, AVATAR_HOSTS);
}
var MAX_URL_LENGTH = 2048;
var optionalUrl = lazyZodSchema(
  () => string2().min(1).max(MAX_URL_LENGTH).optional().catch(void 0)
);
var optionalConnectorAvatarUrl = lazyZodSchema(
  () => optionalUrl.refine((url) => url === void 0 || isConnectorAvatarUrl(url)).catch(void 0)
);
var MAX_NO_ACCESS_LINES = 20;
var noAccessLine = lazyZodSchema(
  () => object({
    name: string2().min(1).max(200).optional().catch(void 0),
    text: string2().min(1).max(8e3)
  }).transform(({ name, text: text2 }) => ({
    ...name ? { name } : {},
    text: text2
  }))
);
var askerSchema = lazyZodSchema(
  () => object({
    source: _enum(CONNECTOR_SOURCES),
    userId: string2().min(1).max(128),
    name: string2().min(1).max(200).optional().catch(void 0),
    role: _enum(["owner", "member"]),
    place: object({
      kind: _enum(CONNECTOR_ASKER_PLACE_KINDS),
      id: string2().min(1).max(256)
    }),
    url: optionalUrl,
    avatarUrl: optionalUrl,
    messageRef: string2().min(1).max(2048).optional().catch(void 0),
    via: ConnectorAskerVia,
    app: literal(true).optional().catch(void 0),
    viaAccount: string2().min(1).max(128).optional().catch(void 0),
    // Unreadable lines are left out one by one; the tag never depends on them.
    noAccess: array(unknown()).optional().catch(void 0).transform(
      (lines) => (lines ?? []).slice(-MAX_NO_ACCESS_LINES).flatMap((line3) => noAccessLine.safeParse(line3).data ?? [])
    )
  }).transform(
    ({ url, avatarUrl, name, noAccess, messageRef, ...asker }) => {
      return {
        ...asker,
        // Another Slack app is never the owner, whatever role came with it.
        ...asker.app ? { role: "member" } : {},
        ...name ? { name } : {},
        ...noAccess.length > 0 ? { noAccess } : {},
        ...url && isConnectorAskerLink(asker.source, url) ? { url } : {},
        ...avatarUrl && isConnectorAvatarUrl(avatarUrl) ? { avatarUrl } : {},
        // Only a ref in the asker's own source, so it can't point a reaction anywhere else.
        ...messageRef?.startsWith(`${asker.source}:`) ? { messageRef } : {}
      };
    }
  )
);

// src/shared/execution-host/execution-host.ts
var LOCAL_EXECUTION_HOST_ID = "local";
var LOCAL_PARSED_EXECUTION_HOST = Object.freeze({
  kind: "local",
  id: LOCAL_EXECUTION_HOST_ID
});

// src/shared/crash-reporting/crash-report-redaction.ts
var SECRET_KEY = String.raw`(?:[A-Za-z0-9_]+_)?(?:token|access[_-]?token|refresh[_-]?token|api[_-]?key|client[_-]?secret|secret|password|account[_-]?key|access[_-]?key|private[_-]?key)`;
var SECRET_KEY_END = String.raw`(?:\\?["'])?\s*[:=]`;
var BEFORE_NEXT_SECRET = String.raw`(?![\s,;&{]{0,8}\\?["']?\b${SECRET_KEY}${SECRET_KEY_END})`;
var SECRET_ASSIGNMENT_PATTERN = new RegExp(
  String.raw`\b(${SECRET_KEY})${SECRET_KEY_END}\s*(?:\\"(?:${BEFORE_NEXT_SECRET}(?:\\[^"]|[^"\\\r\n]))*\\"|"(?:${BEFORE_NEXT_SECRET}(?:\\.|[^"\\\r\n]))*"|"[^"\r\n]*"|'[^'\r\n]*'|[^&\s,;]+)`,
  "gi"
);

// src/shared/automations/scheduling/automation-schedule-calendar.ts
var MINUTE_MS = 6e4;
var DAY_MS = 24 * 60 * MINUTE_MS;
var OFFSET_BUCKET_MS = 15 * MINUTE_MS;

// src/shared/automations/scheduling/automation-cron-occurrence.ts
var CRON_SCAN_DAYS = 9 * 366;

// src/shared/bots/bot-look-around.ts
var LOOK_AROUND_EVERY_CHOICES = [
  "every-4h",
  "every-2h",
  "twice-daily",
  "mornings"
];
var LOOK_AROUND_FOCUS_MAX_LENGTH = 500;
var BotLookAroundSchema = lazyZodSchema(
  () => object({
    on: boolean2(),
    // A preset a newer client saved reads as the default rather than voiding the bot.
    every: _enum(LOOK_AROUND_EVERY_CHOICES).catch("every-4h"),
    weekdaysOnly: boolean2(),
    /** What to look for, in the owner's words; empty means anything waiting on them. */
    focus: string2().max(LOOK_AROUND_FOCUS_MAX_LENGTH),
    /** When it was last turned on; a slot before it is never caught up. Absent: on all along. */
    since: number2().optional()
  })
);

// src/shared/agent-session/options/protocol/agent-session-execution-options.ts
var AgentSessionExecutionOptionsSchema = lazyZodSchema(
  () => object({
    model: string2().min(1).max(256).optional(),
    effort: string2().min(1).max(64).optional(),
    personality: string2().min(1).max(64).optional(),
    fastMode: _enum(["true", "false"]).optional(),
    serviceTier: string2().min(1).max(64).optional(),
    interactionMode: _enum(["default", "plan"]).optional()
  })
);
function readAgentSessionExecutionOptions(value) {
  const parsed = AgentSessionExecutionOptionsSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
var AgentSessionSelectionSchema = lazyZodSchema(
  () => AgentSessionExecutionOptionsSchema.omit({
    personality: true
  }).strict()
);

// src/shared/rpc-contract/agent-launch/agent-launch-settings-params.ts
var Agent = lazyZodSchema(
  () => custom((value) => typeof value === "string" && isTuiAgent(value))
);
var Value = lazyZodSchema(
  () => string2().max(8 * 1024).refine((value) => !value.includes("\0"), "Invalid value")
);
var ChoiceValue = lazyZodSchema(
  () => string2().min(1).max(512).refine((value) => !value.includes("\0"))
);
var OptionKey = lazyZodSchema(
  () => ChoiceValue.refine(
    (key) => !["__proto__", "constructor", "prototype", "agentId", "model", "permissionMode"].includes(key)
  )
);
var ChoicePatch = lazyZodSchema(
  () => object({
    model: ChoiceValue.nullable().optional(),
    options: record(OptionKey, ChoiceValue.nullable()).refine((value) => Object.keys(value).length <= 32).optional(),
    permissionMode: _enum([...AGENT_PERMISSION_CHOICES, "default"]).optional()
  }).strict()
);
var Name = lazyZodSchema(
  () => string2().min(1).max(256).regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "Invalid variable name")
);
var AgentLaunchSettingsMutation = lazyZodSchema(
  () => discriminatedUnion("type", [
    object({
      type: literal("default"),
      agent: union([Agent, literal("blank"), _null3()]),
      setupOnly: boolean2().optional()
    }).strict(),
    object({ type: literal("availability"), agent: Agent, enabled: boolean2() }).strict(),
    object({
      type: literal("permissions"),
      mode: _enum(["manual", "yolo", "auto"]),
      agent: Agent.optional(),
      exceptAuto: literal(true).optional(),
      syncNativeChat: literal(true).optional()
    }).strict(),
    object({
      type: literal("permission"),
      choice: _enum([...AGENT_PERMISSION_CHOICES, "default"]),
      agent: Agent.optional(),
      withoutAuto: literal(true).optional()
    }).strict(),
    // A new permission choice value needs seed.v2: an unknown choice rejects the whole seed on older hosts.
    object({
      type: literal("seed-permission"),
      choice: _enum(AGENT_PERMISSION_CHOICES),
      // Agents this host doesn't know are dropped by the host, not refused.
      overrides: record(string2().max(64), _enum(AGENT_PERMISSION_CHOICES)).refine((value) => Object.keys(value).length <= 128)
    }).strict(),
    object({
      type: literal("launch-choices"),
      agent: Agent,
      patch: ChoicePatch.optional(),
      userArgs: Value.optional()
    }).strict().refine((value) => value.patch !== void 0 || value.userArgs !== void 0),
    object({ type: literal("command"), agent: Agent, value: Value }).strict(),
    object({ type: literal("arguments"), agent: Agent, value: Value }).strict(),
    object({ type: literal("user-arguments"), agent: Agent, value: Value }).strict(),
    object({ type: literal("environment-set"), agent: Agent, name: Name, value: Value }).strict(),
    object({ type: literal("environment-remove"), agent: Agent, name: Name }).strict()
  ])
);

// src/shared/native-chat/input/session-options/native-chat-session-option-defaults.ts
var STRUCTURED_LAUNCH_SEED_OPTION_IDS = [
  "model",
  "effort",
  "fastMode",
  "serviceTier"
];
var STRUCTURED_LAUNCH_OPTION_IDS = [
  ...STRUCTURED_LAUNCH_SEED_OPTION_IDS,
  "interactionMode",
  AGENT_CHAT_PERMISSION_MODE_OPTION_ID
];

// src/shared/bots/bot-launch.ts
var ChoiceValue2 = lazyZodSchema(
  () => string2().min(1).max(512).refine((value) => !value.includes("\0"))
);
var BotLaunchSchema = lazyZodSchema(
  () => object({
    model: ChoiceValue2.optional(),
    options: record(OptionKey, ChoiceValue2).refine((value) => Object.keys(value).length <= 32).optional()
  }).strict().refine(
    (launch) => readAgentSessionExecutionOptions({
      ...launch.options,
      ...launch.model ? { model: launch.model } : {}
    }) !== null,
    "Invalid launch choice"
  )
);

// src/shared/bots/bot-tidy-up.ts
var TIDY_UP_EVERY_CHOICES = ["night", "week"];
var BotTidyUpSchema = lazyZodSchema(
  () => object({
    on: boolean2(),
    // A choice a newer client saved reads as the default rather than voiding the bot.
    every: _enum(TIDY_UP_EVERY_CHOICES).catch("night").optional(),
    /** When it was last turned on; absent, it has been on since the bot was made. */
    since: number2().optional()
  })
);
var BotTidyUpSummarySchema = lazyZodSchema(
  () => object({
    at: number2(),
    tookMs: number2(),
    chats: number2(),
    /** Its one History row, which Undo reverts; null when only memory/ files changed. */
    rowId: string2().nullable(),
    /** Facts it added from the owner's chats. */
    learned: array(string2()),
    /** Facts a newer line replaced, moved to the archive marked so. */
    replaced: array(string2()),
    filed: array(object({ topic: string2(), count: number2() })),
    /** Old lines moved to the archive. */
    moved: number2(),
    /** Repeats merged into one line. */
    merged: number2(),
    /** Why each op a tidy-up on operations asked for was skipped; absent on other tidy-ups. */
    skipped: array(string2()).optional()
  })
);
var BotTidyUpViewSchema = lazyZodSchema(
  () => object({
    setting: object({ on: boolean2(), every: _enum(TIDY_UP_EVERY_CHOICES) }),
    /** The last tidy-up that changed something. */
    last: BotTidyUpSummarySchema.extend({ undone: boolean2() }).nullable(),
    running: boolean2(),
    /** Why it turned itself off, when it did after failing too often; null otherwise. */
    turnedOff: string2().nullable(),
    /** `turnedOff` by code; read with `readBotFailure`. */
    turnedOffFailure: unknown().optional(),
    /** The last run's failure, when it failed. */
    error: string2().nullable(),
    /** `error` by code, for clients to translate; read with `readBotFailure`. */
    failure: unknown().optional()
  })
);

// src/shared/bots/bot-offer-answers.ts
var BotOfferAnswerSchema = lazyZodSchema(
  () => object({
    /** The transcript row the card is drawn on. */
    cardId: string2().min(1).max(512),
    /** The owner pressed Dismiss. */
    dismissed: literal(true).optional(),
    /** The owner took the card's action, on these: workspace ids, or import item indices. */
    sent: object({ chosen: array(string2().min(1).max(4096)).max(64) }).optional()
  })
);
var BotOfferAnswerParams = lazyZodSchema(
  () => object({
    botId: string2().min(1, "Missing bot id"),
    /** The chat the card sits in; the bot's Chat when absent. */
    sessionId: string2().min(1).optional(),
    text: string2().trim().min(1).max(1e5)
  })
);
var BOT_OFFER_ANSWER_FIELDS = ["dismissed", "sent"];
var BotOfferAnswerUpdateSchema = lazyZodSchema(
  () => BotOfferAnswerSchema.extend({
    claim: literal(true).optional(),
    release: _enum(BOT_OFFER_ANSWER_FIELDS).optional()
  })
);

// src/shared/bots/bot-cancelled-waits.ts
var BotCancelledWaitSchema = lazyZodSchema(
  () => object({
    automationId: string2().min(1).max(512),
    at: number2()
  })
);

// src/shared/bots/bot-avatar-color.ts
var BotAvatarColorSchema = lazyZodSchema(() => string2().regex(/^#[0-9a-f]{6}$/));

// src/shared/bots/bot-avatar-outfit.ts
var BotStoredOutfitSchema = lazyZodSchema(() => string2().regex(/^[a-z0-9-]{1,40}$/));

// src/shared/bots/bot-agents.ts
var BOT_AGENTS = [
  "claude",
  "codex",
  "antigravity",
  "grok",
  "opencode",
  "omp",
  "pi",
  "cursor",
  "hermes",
  "copilot",
  "opencode2",
  "kimi",
  "kiro",
  "aug",
  "goose",
  "kilo",
  "mimo-code",
  "gemini",
  "droid",
  "qwen-code",
  "cline",
  "devin",
  "codebuddy",
  "dsh",
  "qoder-cn"
];

// src/shared/bots/bot-team-shares.ts
var BOT_MAX_SHARES = 50;
var MAX_SHARE_EMAIL_LENGTH = 254;
function normalizeShareEmail(email3) {
  return email3.trim().toLowerCase();
}
var BotShareIdSchema = lazyZodSchema(() => string2().regex(/^[A-Za-z0-9_-]{1,128}$/));
var BotShareEmailSchema = lazyZodSchema(
  () => email2().max(MAX_SHARE_EMAIL_LENGTH).refine((email3) => email3 === normalizeShareEmail(email3))
);
var BotShareSchema = lazyZodSchema(
  () => discriminatedUnion("kind", [
    object({
      kind: literal("account"),
      shareId: BotShareIdSchema,
      accountId: string2().min(1).max(128),
      name: string2().min(1).optional(),
      email: BotShareEmailSchema,
      addedAt: number2(),
      /** When the teammate accepted it (a device of theirs asked to reach the bot); absent until then. */
      acceptedAt: number2().optional(),
      /** When the teammate declined it: it stays listed for the owner, as declined, never offered again. */
      declinedAt: number2().optional(),
      /** The teammate's Home Chat with the agent; absent until they first open it. */
      homeSessionId: string2().min(1).optional(),
      /** As Bot.chatAgent; counts only while sessionId is homeSessionId, which older hosts move alone. */
      homeAgent: object({ sessionId: string2().min(1), agent: _enum(BOT_AGENTS) }).optional().catch(void 0)
    }),
    object({
      kind: literal("invite"),
      shareId: BotShareIdSchema,
      email: BotShareEmailSchema,
      addedAt: number2(),
      /** When its invite email last went out; absent while none has (its hourly limit, signed out). */
      emailedAt: number2().optional()
    })
  ])
);
function botItemActivityMarksSchema() {
  return record(
    string2().min(1),
    object({
      seen: number2().int().positive().optional(),
      cleared: number2().int().positive().optional(),
      unread: number2().int().positive().optional()
    }).strict()
  );
}
var BotSharePeopleFields = {
  /** Each teammate's own `itemsSeen`, by Orca account. */
  itemsSeenBy: lazyZodSchema(
    () => record(string2(), number2().int().nonnegative()).optional().catch(void 0)
  ),
  /** Each teammate's own `itemsCleared`, by Orca account. */
  itemsClearedBy: lazyZodSchema(
    () => record(string2(), number2().int().nonnegative()).optional().catch(void 0)
  ),
  /** Each teammate's own `itemActivityMarks`, by Orca account. */
  itemActivityMarksBy: lazyZodSchema(
    () => record(string2(), botItemActivityMarksSchema()).optional().catch(void 0)
  ),
  /** On a teammate's copy only: who is looking, the owner's name (null signed out) and the usable
   *  teammates, as its host names them for the Items filter and the People tab. Absent on the
   *  owner's own. */
  shareViewer: lazyZodSchema(
    () => object({
      accountId: string2(),
      ownerName: string2().nullable().transform((value) => value?.trim() || null),
      /** The owner's Home Chat, once opened, so a view of his workspace knows its Home tab. */
      ownerHomeSessionId: string2().optional(),
      teammates: array(
        object({
          accountId: string2(),
          name: string2().transform((value) => value.trim()),
          /** They accepted, so their workspace opens; older hosts drop it. */
          joined: literal(true).optional(),
          /** Their Home Chat, once opened, so a view of their workspace knows its Home tab. */
          homeSessionId: string2().optional()
        })
      )
    }).optional().catch(void 0)
  )
};
var BotSharesSchema = lazyZodSchema(
  () => array(unknown()).transform(
    (entries) => entries.flatMap((entry) => BotShareSchema.safeParse(entry).data ?? []).slice(0, BOT_MAX_SHARES)
  )
);
var BOT_SHARES_FULL = `An agent can be shared with up to ${BOT_MAX_SHARES} people.`;

// src/shared/connector-bot-discord-contract.ts
var DISCORD_SNOWFLAKE_PATTERN = /^\d{17,20}$/;
var DISCORD_ROLE_MEMBER_PATTERN = /^&\d{17,20}$/;
var DiscordSnowflake = lazyZodSchema(() => string2().regex(DISCORD_SNOWFLAKE_PATTERN));
var DiscordRoleMember = lazyZodSchema(() => string2().regex(DISCORD_ROLE_MEMBER_PATTERN));
var EpochMs = lazyZodSchema(() => number2().int().nonnegative());
function tolerantArray(item) {
  return array(unknown()).transform(
    (items) => items.flatMap((entry) => {
      const parsed = item.safeParse(entry);
      return parsed.success ? [parsed.data] : [];
    })
  );
}
var ConnectorDiscordInstallResponse = lazyZodSchema(
  () => object({
    authorizeUrl: string2().url(),
    expiresAt: EpochMs
  })
);
var ConnectorDiscordUser = lazyZodSchema(
  () => object({
    userId: DiscordSnowflake,
    username: string2().min(1),
    displayName: string2(),
    defaultBotId: string2().nullable().optional()
  })
);
var ConnectorDiscordGuild = lazyZodSchema(
  () => object({
    guildId: DiscordSnowflake,
    name: string2(),
    installed: boolean2(),
    joined: boolean2(),
    defaultBotId: string2().nullable(),
    defaultBotByUserId: record(DiscordSnowflake, string2().nullable()).optional(),
    connectedAt: EpochMs.nullable()
  })
);
var ConnectorDiscordState = lazyZodSchema(
  () => object({
    allowed: boolean2(),
    canInstall: boolean2(),
    accounts: tolerantArray(ConnectorDiscordUser),
    defaultBotId: string2().nullable(),
    guilds: tolerantArray(ConnectorDiscordGuild)
  })
);
var ConnectorDiscordGuildListEntry = lazyZodSchema(
  () => object({
    guildId: DiscordSnowflake,
    name: string2(),
    joined: boolean2()
  })
);
var ConnectorDiscordGuildsResponse = lazyZodSchema(
  () => object({
    guilds: tolerantArray(ConnectorDiscordGuildListEntry)
  })
);
var ConnectorDiscordJoinGuildResponse = lazyZodSchema(
  () => object({
    guild: ConnectorDiscordGuild
  })
);
var ConnectorDiscordRole = lazyZodSchema(
  () => object({
    id: DiscordRoleMember,
    name: string2().min(1),
    color: number2().int().min(0).max(16777215),
    position: number2().int()
  })
);
var ConnectorDiscordSeenPerson = lazyZodSchema(
  () => object({
    id: DiscordSnowflake,
    name: string2(),
    handle: string2(),
    avatarUrl: string2().url().max(2048).optional(),
    lastSeenAt: EpochMs
  })
);
var ConnectorDiscordPeopleResponse = lazyZodSchema(
  () => object({
    roles: tolerantArray(ConnectorDiscordRole),
    people: tolerantArray(ConnectorDiscordSeenPerson),
    complete: boolean2()
  })
);
var ConnectorDiscordDisconnectResponse = lazyZodSchema(
  () => object({
    leftGuild: boolean2()
  })
);

// src/shared/connector-bot-telegram-contract.ts
var TELEGRAM_NUMERIC_ID_PATTERN = /^\d{1,20}$/;
var TELEGRAM_POLL_STATES = [
  "connecting",
  "connected",
  "reconnecting",
  "disconnected",
  "conflict",
  "auth_error",
  "failed"
];
var TelegramPollStateSchema = lazyZodSchema(() => _enum(TELEGRAM_POLL_STATES));

// src/shared/connector-bot-lark-contract.ts
var LARK_REGIONS = ["feishu", "lark"];
var LarkRegionSchema = lazyZodSchema(() => _enum(LARK_REGIONS));
var LARK_GROUP_MSG_STATUSES = ["active", "pending_admin", "missing", "unknown"];
var LarkGroupMsgStatusSchema = lazyZodSchema(() => _enum(LARK_GROUP_MSG_STATUSES));
var LARK_GROUP_MSG_SCOPE = "im:message.group_msg";
var LARK_BASE_TENANT_SCOPES = [
  "im:message:send_as_bot",
  "im:message:update",
  "im:message.p2p_msg:readonly",
  "im:message.group_at_msg:readonly",
  "im:message:readonly",
  "im:message.reactions:write_only",
  "im:resource",
  "im:chat:read",
  "im:chat.members:read",
  "im:chat.members:bot_access"
];
var LARK_SETUP_TENANT_SCOPES = [...LARK_BASE_TENANT_SCOPES, LARK_GROUP_MSG_SCOPE];

// src/shared/bots/bot-record-schemas.ts
var BOT_NEW_AGENT_PRIORITY = BOT_AGENTS.flatMap(
  (agent3) => agent3 === "antigravity" ? [] : agent3 === "pi" ? [agent3, "antigravity"] : [agent3]
);
var BOT_NAME_MAX_LENGTH = 64;
var BOT_HANDED_PAIRED_WORKSPACES_MAX = 50;
var BOT_MAX_MEMBERS = 200;
var BotNameText = lazyZodSchema(
  () => string2().trim().max(BOT_NAME_MAX_LENGTH).refine((name) => !new RegExp("\\p{Cc}", "u").test(name), "Bot names cannot contain control characters")
);
var BotNameSchema = lazyZodSchema(
  () => BotNameText.refine((name) => name.length > 0, "Missing bot name")
);
var BotMemberSchema = lazyZodSchema(
  () => object({
    id: string2().min(1),
    name: string2(),
    /** The connector the id belongs to, e.g. `slack`. Absent on entries saved before sources, which are all Slack; any string, so a newer source never voids the bot. */
    source: string2().min(1).optional(),
    /** The service's workspace the id belongs to: a Linear workspace, or a Slack team. A Slack entry without one is in the bot's first Slack workspace. */
    workspaceId: string2().min(1).optional(),
    /** The service's picture of them, as it gave it when they were added; Slack's only. */
    avatarUrl: optionalConnectorAvatarUrl,
    /** `app`: another Slack app's bot user; `role`: a Discord role. Absent for a person; an unknown kind reads as absent, so a newer one never voids the bot. */
    kind: _enum(["app", "role"]).optional().catch(void 0)
  })
);
var BotNotificationsSchema = lazyZodSchema(
  () => object({
    needsPermission: boolean2(),
    taskComplete: boolean2(),
    couldNotFinish: boolean2()
  })
);
var BotSlackAppSchema = lazyZodSchema(
  () => object({ appId: string2().min(1), teamId: string2().min(1) })
);
var BotLinearSchema = lazyZodSchema(
  () => object({
    workspaceId: string2().min(1),
    workspaceName: string2(),
    /** linear.app/<urlKey>, which tells apart workspaces that share a name. */
    urlKey: string2().optional()
  })
);
var BotGitHubSchema = lazyZodSchema(
  () => object({
    removedInstallationIds: array(string2().min(1)).max(100).optional()
  })
);
var BotDiscordServerSchema = lazyZodSchema(
  () => object({
    guildId: string2().regex(DISCORD_SNOWFLAKE_PATTERN),
    guildName: string2()
  })
);
var BotTelegramBotSchema = lazyZodSchema(
  () => object({
    telegramBotId: string2().regex(TELEGRAM_NUMERIC_ID_PATTERN),
    botUsername: string2().min(1),
    botName: string2().optional(),
    ownerTelegramUserId: string2().min(1).optional(),
    ownerName: string2().optional(),
    ownerUsername: string2().optional()
  })
);
var BotLarkAppSchema = lazyZodSchema(
  () => object({
    appId: string2().min(1),
    region: LarkRegionSchema,
    botName: string2().optional(),
    tenantName: string2().optional(),
    ownerOpenId: string2().optional(),
    ownerName: string2().optional()
  })
);
var createBotLinkOwner = () => ({ ownerUserId: string2().min(1).optional() });
var BOT_MAX_CONNECTOR_WORKSPACES = 8;
var BOT_MAX_DISCORD_SERVERS = BOT_MAX_CONNECTOR_WORKSPACES - 1;
var BOT_MAX_SKILL_PROJECTS = 20;
var BotSlackLinkSchema = lazyZodSchema(() => BotSlackAppSchema.extend(createBotLinkOwner()));
var BotLinearLinkSchema = lazyZodSchema(() => BotLinearSchema.extend(createBotLinkOwner()));
var BotDiscordLinkSchema = lazyZodSchema(
  () => BotDiscordServerSchema.extend(createBotLinkOwner())
);
var BotTelegramLinkSchema = lazyZodSchema(() => BotTelegramBotSchema.extend(createBotLinkOwner()));
var BotLarkLinkSchema = lazyZodSchema(() => BotLarkAppSchema.extend(createBotLinkOwner()));
var BotItemsStaleSchema = lazyZodSchema(
  () => union([literal(3), literal(5), literal(7), literal(14), literal("never")])
);
var BotSchema = lazyZodSchema(
  () => object({
    id: string2().min(1),
    name: BotNameSchema,
    /** v1 bots live on this computer; SSH and WSL hosts come later. */
    hostId: literal(LOCAL_EXECUTION_HOST_ID),
    /** The home's name in ~/.orca/bots, reserved at create; never a path, so it cannot point outside. */
    folder: string2().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    /** The bot's home folder workspace, in the hidden Bots project group. */
    folderWorkspaceId: string2().min(1),
    agent: _enum(BOT_AGENTS),
    avatar: string2().nullable(),
    /** The mascot's tile color; absent or null, its own sky blue. Older hosts drop it. */
    avatarColor: BotAvatarColorSchema.nullable().optional().catch(void 0),
    /** What the mascot wears; absent or null, nothing. Kept as stored: one this version doesn't know draws
     *  as none (wornBotOutfit) but survives a save, for the version that added it. */
    avatarOutfit: BotStoredOutfitSchema.nullable().optional().catch(void 0),
    /** Mascot replaced by an automatic upload at the current revision. */
    generatedOverMascot: string2().optional().catch(void 0),
    /** Bumped by every picture, color or outfit write, so a write can require that none landed since it was
     *  asked for (bots.avatar.upload `expectedAvatarRevision`). Absent is 0; older hosts drop it. */
    avatarRevision: number2().int().nonnegative().optional().catch(void 0),
    /** Rotated when an explicit picture choice repairs a lost revision history. */
    avatarRevisionEpoch: uuid2().optional().catch(void 0),
    paused: boolean2(),
    /** An owner's override; absent, the bot's chats start like any native chat. */
    permissionMode: _enum(AGENT_CHAT_PERMISSION_MODES).optional(),
    /** The owner's model and options for `agent`; absent on older bots and dropped by older hosts. */
    // A malformed value reads as unset rather than losing the whole bot.
    launch: BotLaunchSchema.optional().catch(void 0),
    notifications: BotNotificationsSchema,
    members: array(BotMemberSchema).max(BOT_MAX_MEMBERS),
    shares: BotSharesSchema.optional().catch(void 0),
    // Orca accounts and invites; members: Slack/GitHub/Linear-only
    /** The first of slackApps, kept for readers that know one workspace (older Orcas, the phone). */
    slack: BotSlackLinkSchema.nullable(),
    /** Every Slack workspace the bot is in, first one first; absent on bots saved before several. */
    slackApps: array(BotSlackLinkSchema).max(BOT_MAX_CONNECTOR_WORKSPACES).optional(),
    /** The first of linearWorkspaces, as `slack` is of slackApps. */
    linear: BotLinearLinkSchema.nullable().default(null),
    linearWorkspaces: array(BotLinearLinkSchema).max(BOT_MAX_CONNECTOR_WORKSPACES).optional(),
    github: BotGitHubSchema.extend(createBotLinkOwner()).nullable().default(null),
    /** Connected Discord servers; absent on older records, dropped cleanly if malformed. */
    discordServers: array(BotDiscordLinkSchema).max(BOT_MAX_DISCORD_SERVERS).optional().catch(void 0),
    /** Connected local Telegram bots; absent on older records, dropped cleanly if malformed. */
    telegramBots: array(BotTelegramLinkSchema).max(BOT_MAX_CONNECTOR_WORKSPACES).optional().catch(void 0),
    /** Whether Orca Home-chat turns mirror to the owner's Telegram DM; absent is off. */
    telegramMirror: boolean2().optional().catch(void 0),
    /** Connected local Feishu/Lark apps; absent on older records, dropped cleanly if malformed. */
    larkApps: array(BotLarkLinkSchema).max(BOT_MAX_CONNECTOR_WORKSPACES).optional().catch(void 0),
    /** Whether a new Slack thread's chat posts the owner's Orca messages back to it; absent is on.
     *  Teammates' DMs and group DMs start off whatever this says. */
    slackMirror: boolean2().optional().catch(void 0),
    /** The bot may use the Google accounts signed in on its host, for its owner's own requests. Absent is off. */
    google: boolean2().optional(),
    /** The accounts it may use while `google` is on; absent is every account, now and later. A malformed
     *  list reads as none, never as every account. */
    googleAccounts: array(string2().min(1).max(320)).max(100).optional().catch([]),
    /** Its sessions also take the host's MCP server list (and so its sign-ins); absent is off. Only
     *  bots.tools.setHostMcpServers sets it, never the bot itself. Older hosts drop it. */
    hostMcpServers: boolean2().optional().catch(void 0),
    /** Projects (repo ids) whose skills the bot loads when a chat starts; absent is none. */
    skillProjects: array(string2().min(1)).max(BOT_MAX_SKILL_PROJECTS).optional(),
    /** Optional bound Project id; absent keeps the bot as a standalone folder bot. Older hosts drop it. */
    projectId: string2().min(1).max(256).optional().catch(void 0),
    /** Explicit owner-approved subset of the bound Project's declared secret names this bot may use.
     *  Absent or malformed reads as none — never ambient inheritance. */
    projectSecretGrants: array(string2().min(1).max(128)).max(100).optional().catch([]),
    /** Its place in the sidebar's Bots list, set by a drag; a bot without one follows the placed bots. */
    sidebarOrder: number2().int().nonnegative().optional(),
    /** The bot's Chat, its one ongoing conversation; null until first opened. */
    chatSessionId: string2().min(1).nullable().default(null),
    /** Reserved before founding. Only chatSessionId identifies a registered Home. */
    pendingOwnerHomeId: uuid2().optional(),
    /** Its Assistant chat: a separate chat beside the Home, in its own hidden workspace, made on first
     *  open. Older hosts drop it. */
    assistantChat: object({ sessionId: string2().min(1), folderWorkspaceId: string2().min(1) }).optional().catch(void 0),
    /** The agent its Chat belongs to; an in-chat harness switch never changes it. Older hosts drop it. */
    chatAgent: _enum(BOT_AGENTS).optional().catch(void 0),
    /** Look around, once changed; absent is on with the defaults. Older hosts drop it. */
    // A malformed value reads as unset rather than losing the whole bot.
    lookAround: BotLookAroundSchema.optional().catch(void 0),
    /** Nightly Tidy-up of its memory, once turned off (by its owner, or after it kept failing);
     *  absent is on. Older hosts drop it. */
    tidyUp: BotTidyUpSchema.optional().catch(void 0),
    /** Days an untouched item waits before it moves to Stale, or never;
     *  absent is 5. Older hosts drop it. */
    itemsStale: BotItemsStaleSchema.optional().catch(void 0),
    /** The newest item event its owner has seen in its Items tab; absent is none. Older hosts drop it. */
    itemsSeen: number2().int().nonnegative().optional().catch(void 0),
    /** Activity's clear of the bot's items through this event: a Needs you item with no newer event, the owner's
     *  included, stays cleared. Absent is none. Older hosts drop it. */
    itemsCleared: number2().int().nonnegative().optional().catch(void 0),
    ...BotSharePeopleFields,
    /** Activity's read / clear / unread marks on its Needs you items, by item uid, shared by every device
     *  its owner uses. Older hosts drop it. */
    itemActivityMarks: botItemActivityMarksSchema().optional().catch(void 0),
    /** Set at create: the Chat runs first-run setup until SOUL.md is written. Older bots never have it. */
    firstRun: literal(true).optional(),
    remoteOfferKickoff: literal(true).optional().catch(void 0),
    /** New bots its owner created from this bot's bot-create cards, by card, so each card stays Created
     *  however the new bot is renamed, and can't create a second one. */
    acceptedOffers: array(object({ offerId: string2().min(1), botId: string2().min(1) })).optional().catch(void 0),
    /** What its owner answered on its offer cards, by card. */
    offerAnswers: array(BotOfferAnswerSchema).optional().catch(void 0),
    /** Workspaces on a paired computer its owner handed it: their store holds the link, so Activity
     *  asks that computer for their agents. An entry whose workspace moved elsewhere is dropped. */
    handedPairedWorkspaces: array(
      object({
        environmentId: string2().min(1),
        worktreeId: string2().min(1),
        /** When it was handed over: only a computer's answer asked after this can prove a move away. */
        at: number2().optional()
      })
    ).max(BOT_HANDED_PAIRED_WORKSPACES_MAX).optional().catch(void 0),
    /** Its waits cancelled before they ended, newest last. */
    cancelledWaits: array(BotCancelledWaitSchema).optional().catch(void 0),
    /** The other app's bot it was made from, so importing that bot again offers this one. */
    importedFrom: BotImportedFromSchema.optional().catch(void 0),
    /** The shared link it was made from. */
    sharedFrom: BotSharedFromSchema.optional().catch(void 0),
    /** The built-in template it was made from. */
    templateId: string2().max(64).optional().catch(void 0),
    createdAt: number2(),
    updatedAt: number2()
  })
);

// src/shared/bots/bot-made-for-workspaces.ts
var HandedWorkspaceSchema = lazyZodSchema(
  () => object({
    id: string2().min(1),
    name: string2().trim().min(1).max(200)
  })
);
var HANDED_WORKSPACES_MAX = 20;

// src/shared/remote-runtime/host-status/runtime-host-descriptor.ts
var RuntimeHostDescriptorSchema = object({
  installationId: string2().regex(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/),
  machineBinding: string2().regex(/^[A-Za-z0-9_-]{43}$/).optional()
});

// src/shared/bots/bot-proposal.ts
var line = (max) => string2().trim().min(1).max(max);
var BOT_PURPOSE_MAX_LENGTH = 1e3;
var BotProposalSeedSchema = object({
  /** One sentence: what the bot is for. SOUL.md's first paragraph, so `bot list` shows it. */
  purpose: line(BOT_PURPOSE_MAX_LENGTH),
  watches: line(300).optional(),
  does: line(500).optional(),
  /** Where and how often it reports ("Here, weekday mornings"). */
  reports: line(200).optional(),
  /** Automations it should set up once its owner agrees ("Weekdays 9:00: triage new relay issues"). */
  automations: array(line(200)).max(3).optional(),
  /** A built-in template's id; an id this build doesn't know shows no "From" line. */
  templateId: string2().max(64).optional()
});
var BotOfferDestinationSchema = lazyZodSchema(
  () => RuntimeHostDescriptorSchema.pick({ installationId: true }).extend({
    version: literal(1),
    label: string2().min(1)
  })
);
var BotProposalSchema = lazyZodSchema(
  () => BotProposalSeedSchema.extend({
    name: BotNameSchema,
    /** A mascot id; absent, the new bot gets a random one. */
    mascot: string2().refine(isBotMascotId).optional(),
    /** Workspaces it is made for: its first turn offers to take them over. */
    worktrees: array(HandedWorkspaceSchema).max(HANDED_WORKSPACES_MAX).optional(),
    /** The agent a bot's card asks for (`--agent`); absent, the card makes it on its proposer's. */
    agent: _enum(BOT_AGENTS).optional(),
    launch: BotLaunchSchema.optional(),
    destination: BotOfferDestinationSchema.optional()
  })
);
var PROPER_NAMES = /* @__PURE__ */ new Set([...Object.values(BOT_CONNECTOR_NAMES), "Orca"]);
var BotCreateOfferSchema = lazyZodSchema(
  () => object({
    /** The bot that proposed it. */
    botId: string2().min(1),
    /** This card's own id: creating from it, directly or through Edit, records the new bot against it. */
    offerId: string2().min(1),
    proposal: BotProposalSchema,
    offeredAt: number2()
  })
);

// src/shared/automations/automation-run-message.ts
var finite = lazyZodSchema(() => number2().finite());
var optionalText = lazyZodSchema(() => string2().optional());
var WaitEndingSchema = lazyZodSchema(
  () => discriminatedUnion("kind", [
    object({ kind: literal("event"), at: finite, actor: optionalText }),
    object({ kind: literal("deadline"), at: finite }),
    object({ kind: literal("expired"), at: finite })
  ])
);
var EVENT_SOURCES = {
  slack: true,
  github: true,
  linear: true,
  webhook: true,
  gmail: true,
  calendar: true
};
var EventSourceSchema = lazyZodSchema(
  () => custom(
    (value) => typeof value === "string" && Object.hasOwn(EVENT_SOURCES, value)
  )
);
var AutomationFactsSchema = lazyZodSchema(
  () => custom(
    (value) => typeof value === "object" && value !== null && "id" in value && typeof value.id === "string" && value.id.length > 0 && "name" in value && typeof value.name === "string"
  )
);
var EventSchema = lazyZodSchema(
  () => object({
    source: EventSourceSchema,
    event: string2().min(1),
    occurredAt: finite,
    place: optionalText,
    url: optionalText,
    actor: optionalText,
    replayed: literal(true).optional(),
    text: optionalText,
    textShortened: literal(true).optional(),
    asker: _enum(["owner", "member", "other"]).optional(),
    webhook: object({
      hookId: string2(),
      callId: string2(),
      sample: literal(true).optional(),
      firstCall: literal(true).optional()
    }).optional()
  })
);
var AutomationRunMessageSchema = lazyZodSchema(
  () => object({
    runId: string2().min(1),
    automation: AutomationFactsSchema,
    trigger: _enum(["scheduled", "event", "manual"]),
    scheduledFor: finite.optional(),
    wait: WaitEndingSchema.optional(),
    toConversation: literal(true).optional(),
    event: EventSchema.optional(),
    instructionsLength: number2().int().nonnegative(),
    home: string2().min(1).max(128).optional()
  })
);

// src/shared/agent-session/journal/agent-session-reply-boundary.ts
var AGENT_SESSION_REPLY_BOUNDARY_FRAME = { provider: "orca", kind: "reply-boundary" };
var AGENT_SESSION_REPLY_BOUNDARY_TEXT = `${AGENT_SESSION_REPLY_BOUNDARY_FRAME.provider} \xB7 ${AGENT_SESSION_REPLY_BOUNDARY_FRAME.kind}`;

// src/shared/agent-status/contracts/agent-status-field-normalization.ts
var AGENT_TYPE_MAX_LENGTH = 40;

// src/shared/agent-status/child-work/agent-status-child-work-value-guards.ts
function isRecord4(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// src/shared/collections/string-result-cache.ts
function memoizeStringResult(compute, maxEntries) {
  const cache = /* @__PURE__ */ new Map();
  return (key) => {
    const cached2 = cache.get(key);
    if (cached2) {
      return cached2.value;
    }
    const value = compute(key);
    if (cache.size >= maxEntries) {
      const oldest = cache.keys().next();
      if (!oldest.done) {
        cache.delete(oldest.value);
      }
    }
    cache.set(key, { value });
    return value;
  };
}

// src/shared/agent-session/view/chat-pane-address.ts
function structuredAgentSessionTabId(sessionId) {
  return `structured-agent-session-${sessionId}`;
}
var MAX_MEMOIZED_PANE_LEAVES = 32768;
var structuredAgentSessionPaneLeaf = memoizeStringResult((sessionId) => {
  const bytes = sha256(new TextEncoder().encode(sessionId));
  const hex = Array.from(bytes.slice(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}, MAX_MEMOIZED_PANE_LEAVES);
function chatPaneAddressTabId(sessionId) {
  return structuredAgentSessionTabId(sessionId);
}
var chatPaneKey = memoizeStringResult(
  (sessionId) => `${chatPaneAddressTabId(sessionId)}:${structuredAgentSessionPaneLeaf(sessionId)}`,
  MAX_MEMOIZED_PANE_LEAVES
);
var CHAT_PANE_ADDRESS_PREFIX = chatPaneAddressTabId("");

// src/shared/native-chat/tools/native-chat-tool-summary.ts
function normalizeToolInput(input2) {
  if (typeof input2 !== "string") {
    return input2;
  }
  const first = input2.trimStart()[0];
  if (first !== "{" && first !== "[") {
    return input2;
  }
  try {
    const parsed = JSON.parse(input2);
    return parsed !== null && typeof parsed === "object" ? parsed : input2;
  } catch {
    return input2;
  }
}

// src/shared/agent-status/contracts/agent-status-types.ts
var AGENT_STATUS_STATES = ["working", "blocked", "waiting", "done"];
var VALID_STATES = new Set(AGENT_STATUS_STATES);

// src/shared/connectors/slack-message-markup.ts
var SLACK_ID_TOKEN = /<((?:@[UW][A-Z0-9]{2,}|#[CG][A-Z0-9]{2,}|!(?:here|channel|everyone)|!subteam\^S[A-Z0-9]+)(?:\|[^<>]*)?)>/g;
var SLACK_ID_TOKEN_PROBE = new RegExp(SLACK_ID_TOKEN.source);

// src/shared/bot-quiet-result.ts
var BOT_QUIET_MARKER = "NO_REPLY";
var MARKER_TAIL = "(?:[`*_.!]*|[^\\s_]\\S{0,15})";
var ONLY_MARKER = new RegExp(`^[\`*_]*${BOT_QUIET_MARKER}${MARKER_TAIL}$`, "u");
var INLINE_MARKER_START = new RegExp(`^${BOT_QUIET_MARKER}${MARKER_TAIL}[ \\t]+`, "u");
var LEADING_MARKER_LINES = new RegExp(
  `^(?:[ \\t]*[\`*_]*${BOT_QUIET_MARKER}${MARKER_TAIL}[ \\t]*\\r?\\n(?:[ \\t]*\\r?\\n)*)+`,
  "u"
);

// src/shared/agent-session/view/messages/antigravity-mail-echo-display-text.ts
var BANNER_SEPARATOR = "\u2500".repeat(60);

// src/shared/agent-session/lifecycle/launch/agent-session-setup-commands.ts
var AGENT_SESSION_SETUP_COMMANDS = [
  {
    agent: "claude",
    loginCommand: ["claude", "auth", "login"],
    installCommand: "curl -fsSL https://claude.ai/install.sh | bash",
    windowsInstallScript: "https://claude.ai/install.ps1"
  },
  // Why device auth from another device: these browser logins redirect to the host's localhost.
  {
    agent: "codex",
    loginCommand: ["codex", "login"],
    remoteLoginCommand: ["codex", "login", "--device-auth"],
    installCommand: "curl -fsSL https://chatgpt.com/codex/install.sh | sh",
    windowsInstallScript: "https://chatgpt.com/codex/install.ps1"
  },
  {
    agent: "grok",
    loginCommand: ["grok", "login"],
    remoteLoginCommand: ["grok", "login", "--device-auth"]
  },
  {
    agent: "opencode",
    loginCommand: ["opencode", "auth", "login"],
    installCommand: "curl -fsSL https://opencode.ai/install | bash"
  },
  { agent: "opencode2", loginCommand: ["opencode2", "auth", "login"] },
  { agent: "pi", loginCommand: ["pi"], slashCommand: "/login" },
  { agent: "omp", loginCommand: ["omp"], slashCommand: "/login" },
  {
    agent: "copilot",
    loginCommand: ["copilot", "login"],
    remoteLoginCommand: ["copilot", "login", "--device-code"],
    installCommand: "curl -fsSL https://gh.io/copilot-install | bash"
  },
  // `kimi login` is already a device-code login.
  {
    agent: "kimi",
    loginCommand: ["kimi", "login"],
    installCommand: "curl -fsSL https://code.kimi.com/kimi-code/install.sh | bash"
  },
  {
    agent: "cursor",
    loginCommand: ["cursor-agent", "login"],
    installCommand: "curl https://cursor.com/install -fsS | bash"
  },
  // `hermes model` picks a provider and signs in to it; Hermes has no separate login.
  {
    agent: "hermes",
    loginCommand: ["hermes", "model"],
    installCommand: "curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash"
  },
  {
    agent: "kiro",
    loginCommand: ["kiro-cli", "login"],
    remoteLoginCommand: ["kiro-cli", "login", "--use-device-flow"],
    installCommand: "curl -fsSL https://cli.kiro.dev/install | bash"
  },
  // `goose configure` picks a provider and model and stores their keys; Goose has no separate login.
  {
    agent: "goose",
    loginCommand: ["goose", "configure"],
    installCommand: "curl -fsSL https://github.com/aaif-goose/goose/releases/download/stable/download_cli.sh | bash",
    windowsInstallScript: "https://raw.githubusercontent.com/aaif-goose/goose/main/download_cli.ps1"
  },
  // `--json` takes the pasted sign-in response instead of the browser's localhost callback.
  {
    agent: "aug",
    loginCommand: ["auggie", "auth", "login", "--headless"],
    remoteLoginCommand: ["auggie", "auth", "login", "--headless", "--json"],
    installCommand: "npm install -g @augmentcode/auggie"
  },
  {
    agent: "kilo",
    loginCommand: ["kilo", "auth", "login"],
    installCommand: "curl -fsSL https://kilo.ai/cli/install | bash"
  },
  {
    agent: "mimo-code",
    loginCommand: ["mimo", "auth", "login"],
    installCommand: "curl -fsSL https://mimo.xiaomi.com/install | bash",
    windowsInstallScript: "https://mimo.xiaomi.com/install.ps1"
  },
  { agent: "gemini", loginCommand: ["gemini"], slashCommand: "/auth" },
  {
    agent: "droid",
    loginCommand: ["droid"],
    slashCommand: "/login",
    installCommand: "curl -fsSL https://app.factory.ai/cli | sh"
  },
  // Qwen has no login command; `/auth` in its CLI connects a provider.
  {
    agent: "qwen-code",
    loginCommand: ["qwen"],
    slashCommand: "/auth",
    installCommand: "curl -fsSL https://qwen-code-assets.oss-cn-hangzhou.aliyuncs.com/installation/install-qwen-standalone.sh | bash",
    windowsInstallScript: "https://qwen-code-assets.oss-cn-hangzhou.aliyuncs.com/installation/install-qwen-standalone.ps1"
  },
  // `cline auth` signs in to Cline or connects another provider.
  { agent: "cline", loginCommand: ["cline", "auth"], installCommand: "npm install -g cline" },
  {
    agent: "devin",
    loginCommand: ["devin", "auth", "login"],
    remoteLoginCommand: ["devin", "auth", "login", "--force-manual-token-flow"],
    installCommand: "curl -fsSL https://cli.devin.ai/install.sh | bash",
    windowsInstallScript: "https://cli.devin.ai/install.ps1"
  },
  {
    agent: "codebuddy",
    loginCommand: ["codebuddy"],
    slashCommand: "/login",
    installCommand: "npm install -g @tencent-ai/codebuddy-code"
  },
  // `dsh web` opens the local Models & credentials UI; users can also set DEEPSEEK_API_KEY.
  {
    agent: "dsh",
    loginCommand: ["dsh", "web"],
    installCommand: "npm install -g @deepseek-ai/dsh"
  },
  {
    agent: "qoder-cn",
    loginCommand: ["qoderclicn"],
    slashCommand: "/login",
    installCommand: "curl -fsSL https://qoder.com.cn/install | bash",
    windowsInstallScript: "https://qoder.com.cn/install.ps1"
  },
  // An `agy` login signs in only chats on agy's own home (`system`); Orca's homes keep their own.
  {
    agent: "antigravity",
    loginCommand: [],
    systemLoginCommand: ["agy"],
    loginEnv: { AGY_CLI_DISABLE_AUTO_UPDATE: "true" },
    installCommand: "curl -fsSL https://antigravity.google/cli/install.sh | bash",
    windowsInstallScript: "https://antigravity.google/cli/install.ps1"
  }
];
function agentSessionSetupFor(agent3) {
  return AGENT_SESSION_SETUP_COMMANDS.find(
    (entry) => entry.agent === agent3 || TUI_AGENT_DISPLAY_NAMES[entry.agent] === agent3
  );
}

// src/shared/agent-session/failures/agent-session-availability.ts
function agentSessionSignInCopyId(provider, account) {
  const signIn = agentSessionSetupFor(provider);
  return signIn?.agent === "claude" ? account === "managed" ? "claudeManagedNotSignedIn" : "claudeSystemNotSignedIn" : signIn?.agent === "codex" ? account === "managed" ? "codexManagedNotSignedIn" : "codexSystemNotSignedIn" : signIn?.agent === "antigravity" ? account === "system" ? "antigravitySystemNotSignedIn" : "antigravityNotSignedIn" : signIn && "slashCommand" in signIn ? "interactiveAgentNotSignedIn" : signIn?.loginCommand.length ? "agentCommandNotSignedIn" : "agentNotSignedIn";
}

// src/shared/text/sentence-joining.ts
var RUNS_ON_AFTER = /[\u3002\uFF01\uFF1F]$/;
var CJK_TEXT = /[\u3040-\u30FF\u3400-\u9FFF\uF900-\uFAFF]/u;
var ENDS_IN_PUNCTUATION = /[\p{P}\p{S}]$/u;
var CLOSERS = new Set("\u201D\u2019\u300D\u300F\uFF09\u3011\u300B\u3009");
function withoutTrailingClosers(text2) {
  let end = text2.length;
  while (end > 0 && CLOSERS.has(text2[end - 1])) {
    end--;
  }
  return text2.slice(0, end);
}
function sentenceSeparatorAfter(previous) {
  const text2 = withoutTrailingClosers(previous);
  if (RUNS_ON_AFTER.test(text2)) {
    return "";
  }
  const ending = text2 === previous ? previous : text2.slice(-1);
  return CJK_TEXT.test(ending) && !ENDS_IN_PUNCTUATION.test(text2) ? "\u3002" : " ";
}
function joinSentences(sentences) {
  let joined = "";
  let previous = null;
  for (const sentence of sentences) {
    if (sentence === "") {
      continue;
    }
    joined += previous === null ? sentence : `${sentenceSeparatorAfter(previous)}${sentence}`;
    previous = sentence;
  }
  return joined;
}

// src/shared/agent-session/failures/agent-session-availability-sentences.ts
var SENTENCE_END = /[.!?\u3002\uFF01\uFF1F][\p{Pe}\p{Pf}"']*\s*$/u;
function agent(say, { agentName }) {
  return { agent: agentName ?? say("theAgent") };
}
function notSignedInSentence(context, fact, say, surface = "row") {
  const signIn = agentSessionSetupFor(context.agentName ?? context.provider);
  const copy = say(signIn ? agentSessionSignInCopyId(signIn.agent, fact.account) : "notSignedIn", {
    ...agent(say, context),
    loginCommand: signIn?.loginCommand.join(" "),
    slashCommand: signIn && "slashCommand" in signIn ? signIn.slashCommand : void 0
  });
  const next = context.retryControl ? void 0 : context.command ? say("runCommandAgain", { command: context.command }) : surface === "rejection" && context.messageSubmitted !== false && signIn?.agent !== "claude" && signIn?.agent !== "codex" && signIn?.agent !== "antigravity" ? say(signIn ? "thenSendAgain" : "signInThenSend") : void 0;
  const detail = fact.detail?.audience === "person" ? fact.detail.text : void 0;
  const detailSentence = detail && next && !SENTENCE_END.test(detail) ? `${detail.trimEnd()}.` : detail;
  return joinSentences(
    [copy, detailSentence, next].filter((sentence) => sentence !== void 0)
  );
}
function cliMissingSentence(context, say) {
  return joinSentences([
    context.wslDistro ? say("cliMissingInWslDistro", { ...agent(say, context), distro: context.wslDistro }) : say("cliMissing", agent(say, context)),
    ...context.command && !context.retryControl ? [say("runCommandAgain", { command: context.command })] : []
  ]);
}

// src/shared/agent-accounts/claude/claude-profile-routing.ts
var CLAUDE_PROFILE_MISSING_MESSAGE = "The selected Claude account's folder is missing. Sign in to it again or choose another account.";
var CLAUDE_PROFILE_SETUP_FAILED_MESSAGE = "The selected Claude account could not be set up. Try again or choose another account.";

// src/shared/agent-session/failures/agent-session-subscription-failure-copy.ts
var SUBSCRIPTION_FAILURE_COPY = {
  subscriptionUnreachable: "The subscription service can't be reached from this network. A message you typed is sent again once when it's back.",
  subscriptionBlocked: "The network's firewall is blocking the subscription service. A message you typed is sent again once when it gets through.",
  subscriptionSignedOut: "You are signed out. Sign in to Orca, then try again.",
  subscriptionLimit: "The subscription limit is used up. Try again after it resets."
};

// src/shared/agent-session/failures/agent-session-write-failure.ts
function agentSessionRefusalAgentInstallation(refusal) {
  return refusal?.code === "agent_session_operation_invalid" || refusal?.code === "structured_agent_session_unsupported" ? refusal.details?.agentInstallation : void 0;
}

// src/shared/agent-session/failures/agent-session-failure-copy.ts
var TERMINAL_AGENT_HOLDS_CHAT = "This chat is still open in a terminal agent.";
var QUIT_TERMINAL_AGENT = "Quit that agent to continue the chat here.";
var START_NEW_CHAT = "Start a new chat to continue.";
var BACKGROUND_TASKS_RUNNING = "Background tasks are still running.";
var WAIT_FOR_BACKGROUND_TASKS = "Wait for the background tasks to finish.";
var AGENT_STARTING = "The agent is still starting.";
var WAIT_FOR_START = "Wait for the agent to finish starting.";
var AGENT_STILL_WORKING = "The agent is still working.";
var AGENT_SESSION_FAILURE_COPY = {
  theAgent: "The agent",
  forkOriginalMissing: "{{agent}} could not find this response in the original chat. Open it and fork from there.",
  forkOriginalUnavailable: "{{agent}} cannot fork this response in the original chat. Open it and fork from there.",
  forkOriginalMissingNamed: '{{agent}} could not find this response in "{{detail}}". Open that chat and fork from there.',
  forkOriginalUnavailableNamed: '{{agent}} cannot fork this response in "{{detail}}". Open that chat and fork from there.',
  forkOriginalLatestOnly: "{{agent}} can only fork the latest response in the original chat. Open that chat and fork its latest response once it has finished.",
  forkOriginalLatestOnlyNamed: '{{agent}} can only fork the latest response in "{{detail}}". Open that chat and fork its latest response once it has finished.',
  unconfirmed: "Couldn't confirm whether this was sent. It hasn't been resent.",
  providerStartFailed: "{{agent}} stopped before it finished starting.",
  savedConversationMissing: "{{agent}} couldn't find this chat's saved conversation.",
  runCommandAgain: "Run /{{command}} again.",
  sendToTryAgain: "Send your message to try again.",
  sendAgainToTryOnceMore: "Send your message again to try once more.",
  couldNotStart: "{{agent}} couldn't start.",
  couldNotRestart: "{{agent}} couldn't restart.",
  mcpServerFailed: "The {{server}} MCP server failed to connect. Reconnect it or remove it.",
  cliTooOld: "Your {{agent}} CLI on {{host}} is {{installedVersion}}. Chats need {{minimumVersion}} or newer.",
  startTimedOut: "{{agent}} took too long to start (no response to {{method}} after {{seconds}}s).",
  startTimedOutKeepsHappening: "If this keeps happening, the computer running this chat may be overloaded.",
  argumentsUnsupportedOption: "Saved Arguments contain an unsupported option ({{option}}).",
  argumentsMissingValue: "Saved Arguments need a value for {{option}}.",
  argumentsMultipleValues: "Saved Arguments give {{option}} more than one value.",
  argumentsPositionalPrompt: "Saved Arguments include a prompt.",
  editSavedArguments: "Edit them in Settings > Provider engines > Arguments.",
  terminalAgentHoldsChat: TERMINAL_AGENT_HOLDS_CHAT,
  quitTerminalAgent: QUIT_TERMINAL_AGENT,
  startNewChat: START_NEW_CHAT,
  notSignedIn: "{{agent}} is not signed in.",
  claudeSystemNotSignedIn: "Claude isn't signed in. Run `{{loginCommand}}`, or choose an account in Claude Accounts settings.",
  claudeManagedNotSignedIn: "This Claude account isn't signed in. Sign in again in Claude Accounts settings.",
  codexSystemNotSignedIn: "Codex isn't signed in. Run `{{loginCommand}}`.",
  codexManagedNotSignedIn: "This Codex account isn't signed in. Sign in again in Codex Accounts settings.",
  antigravityNotSignedIn: "Antigravity isn't signed in. Sign in under Settings \u2192 Accounts \u2192 Antigravity. Then send your message again.",
  antigravitySystemNotSignedIn: "Antigravity isn't signed in. Sign in by running `agy` on the computer running this chat, then send your message again.",
  agentCommandNotSignedIn: "Sign in to {{agent}} with `{{loginCommand}}` on the computer running this chat.",
  interactiveAgentNotSignedIn: "Sign in to {{agent}} by running `{{loginCommand}}` and using `{{slashCommand}}` on the computer running this chat.",
  agentNotSignedIn: "Sign in to {{agent}}.",
  cliMissing: "{{agent}} wasn't found on the computer running this chat. Install it, or check its Command in Settings \u2192 Provider engines.",
  cliMissingInWslDistro: "{{agent}} isn't installed in the WSL distro {{distro}}. Install it inside {{distro}}, or check its Command in Settings \u2192 Provider engines.",
  signInFirst: "Sign in first.",
  signInThenRunCommand: "Sign in, then run /{{command}} again.",
  signInThenSend: "Sign in, then send your message again.",
  thenSendAgain: "Then send your message again.",
  historyTooLarge: "This conversation's history is too large to restore here.",
  managedAccountEnvOverride: "This Claude launch sets its own Anthropic sign-in variables. Remove them to use a managed Claude account.",
  accountSwitchInProgress: "{{agent}}'s setup is changing on this host. Try again after it finishes.",
  managedAccountUnsupported: "While a Claude account is added in WSL, Claude chats need a Windows Claude account.",
  launchFolderMissing: "The folder this chat ran in no longer exists. Restore it to continue this chat.",
  historyInOtherAccount: "This chat's history is in another Claude account. Switch back to that account to continue it.",
  claudeAccountFolderMissing: CLAUDE_PROFILE_MISSING_MESSAGE,
  claudeAccountSetupFailed: CLAUDE_PROFILE_SETUP_FAILED_MESSAGE,
  ...SUBSCRIPTION_FAILURE_COPY,
  codexSystemHomeMissing: 'Codex\u2019s System Default folder was missing when this chat tried to start. On the computer running this chat, use a terminal with the same HOME as this chat and run `cd "$HOME" && env -u CODEX_HOME -u CODEX_SQLITE_HOME codex app-server` with the same supported Codex installation. Once Codex has created ~/.codex, stop that command and retry the chat.',
  agentCommandNotRunnable: "{{agent}}'s Command in Settings \u2192 Provider engines must start with a program Orca can find. Variables, pipes and other shell syntax aren't supported; use the Environment setting for variables. Change it or reset it.",
  agentCommandFailed: "{{agent}}'s Command in Settings \u2192 Provider engines didn't start {{agent}}: {{detail}}. Change it or reset it.",
  runtimeNotInstalled: "{{agent}} isn't installed on the computer running this chat. Install it from the chat in a current version of Orca.",
  autoPermissionUnavailable: "{{agent}} doesn't offer Approve for me on this computer or account. Choose another permission, then retry your message.",
  fullAccessAsRoot: "{{agent}} won't use Full access while it runs as root. Choose another permission for {{agent}} in Settings \u2192 Provider engines for the computer running this chat, then start a new chat.",
  botToolsNeedStatusHooks: "Agents on {{agent}} need status hooks: they are how an agent's tools act as the agent. Turn them on for {{agent}} in Settings \u2192 Provider engines, then start a new chat.",
  botToolsGatewayOutdated: "{{agent}}'s gateway is still running an older copy of Orca's plugin, so this agent's tools can't act as the agent. Run `hermes gateway stop`, then start a new chat.",
  launchPreparationFailed: "Orca couldn't prepare {{agent}} to start on the computer running this chat.",
  conversationOpenElsewhere: "Another Codex window, terminal or chat has this conversation open. Close it there and try again.",
  claudeBackgroundSessionOwned: "Claude is already running this conversation in a background session; to continue here, find it with `claude agents` and stop it, which interrupts its work.",
  conversationOpenInTerminal: "{{agent}} is already running this conversation in another terminal. Quit {{agent}} there or close that terminal to continue here.",
  chooseClaudeAccount: "Choose or add one in Claude Accounts settings.",
  chooseClaudeAccountThenRunCommand: "Choose or add one in Claude Accounts settings, then run /{{command}} again.",
  chooseClaudeAccountThenSend: "Choose or add one in Claude Accounts settings, then send your message again.",
  providerExitedRow: "{{agent}} stopped while this response was in progress. You can continue in this conversation.",
  providerExitedRejection: "{{agent}} stopped before this message was sent.",
  providerExitedAnswer: "{{agent}} has stopped, so your answer was not sent. Send a message to continue.",
  claudeEffortInvalid: "Claude effort is invalid; choose low, medium, high, xhigh, or max and send again.",
  modelUnavailable: "{{agent}} couldn't use {{detail}}. Pick another model and send again.",
  selectedModel: "the selected model",
  providerUnavailable: "{{agent}} couldn't respond because the service is busy. Pick another model, or wait a little and send again.",
  providerSafetyStopped: "{{agent}} stopped this response after a safety check. Review your request and send again.",
  providerResponseFailed: "{{agent}} couldn't finish this response. Open Details for more information.",
  providerResponseFailedQuoted: "{{agent}} couldn't finish this response: {{detail}}.",
  permissionCheckUnavailable: "{{agent}} couldn't check tool permissions. Some actions did not run. You can continue in this chat.",
  modelNotSelected: "{{agent}} has no model selected. Check your model selection and {{agent}} sign-in, then send again.",
  modelUnavailableUpdate: "{{agent}} couldn't use {{detail}}. Update {{agent}} to {{minimumVersion}} or later to keep it after a restart, or pick another model and send again.",
  providerRejected: "{{agent}} didn't accept this message.",
  pluginInputRequired: '{{agent}} stopped because the "{{plugin}}" plugin is waiting for input in a terminal pane. Disable the plugin for chat sessions, or run the task in a {{agent}} terminal.',
  providerRejectedQuoted: "{{agent}} didn't accept this message: {{detail}}.",
  attachmentEmpty: "An image on this message is empty, so the message was not sent.",
  attachmentTooLarge: "An image on this message is too large, so the message was not sent.",
  attachmentLargerThan: "An image on this message is larger than {{size}} MB, so the message was not sent.",
  attachmentTooMany: "This message has too many images, so it was not sent.",
  attachmentAtMost: "{{agent}} accepts at most {{limit}} images in one message, so this message was not sent.",
  attachmentTotalTooLarge: "The images on this message are too large together, so the message was not sent.",
  attachmentTotalMoreThan: "The images on this message add up to more than {{size}} MB, so the message was not sent.",
  attachmentUnsupportedType: "{{agent}} accepts only PNG, JPEG, GIF, and WebP images, so this message was not sent.",
  attachmentNotAFile: "An image on this message isn't a file, so the message was not sent.",
  attachmentNoSource: "An image on this message has no file to send, so the message was not sent.",
  attachmentInvalid: "An attachment on this message can't be sent to the agent.",
  attachmentsExpired: "{{names}} expired.",
  attachmentUnreadable: "An attachment on this message couldn't be read, so the message was not sent.",
  emptyMessage: "This message is empty, so it was not sent.",
  commandUnavailable: "This command isn't available in {{agent}} chats, so it was not sent.",
  queueFull: "Too many messages were waiting for the agent, so this one was not sent.",
  writeFailed: "Orca couldn't hand this message to the agent, so it was not sent.",
  cancelled: "This message was withdrawn before the agent started it.",
  chatClosed: "The chat closed before this message was sent.",
  hostRestarted: "Orca restarted before this message was sent.",
  notDelivered: "This message was not delivered.",
  notDeliveredSendAgain: "This message was not delivered. Send it again to continue.",
  commandRefused: "This command didn't run.",
  commandRefusedTryAgain: "This command didn't run. Try it again.",
  // What kept a command from running, in the words its refusal has everywhere.
  backgroundTasksRunning: BACKGROUND_TASKS_RUNNING,
  waitForBackgroundTasks: WAIT_FOR_BACKGROUND_TASKS,
  agentStarting: AGENT_STARTING,
  waitForStart: WAIT_FOR_START,
  agentStillWorking: AGENT_STILL_WORKING,
  runCommandWhenDone: "Run /{{command}} when it's done.",
  commandAfterAnswer: "Answer the agent's question or approval, then run /{{command}}.",
  compactionFailed: "Compaction failed.",
  compactionFailedQuoted: "Compaction failed: {{detail}}.",
  compactionUnconfirmed: "Compaction completion is unconfirmed.",
  cancelUnconfirmed: "Cancellation was not confirmed.",
  stopRefused: "{{agent}} didn't stop.",
  stopRefusedQuoted: "{{agent}} didn't stop: {{detail}}.",
  couldNotStop: "Couldn't stop {{agent}}.",
  couldNotStopTheAgent: "Couldn't stop the agent.",
  noTurnToStop: "{{agent}} had no turn running to stop.",
  backgroundTaskNotStopped: "The background task wasn't stopped.",
  backgroundTasksNotStopped: "The background tasks weren't stopped.",
  answerUnconfirmed: "Your answer was recorded but the agent did not confirm it.",
  hostFault: "Orca ran into a problem, so this didn't go through.",
  hostFaultTryAgain: "Orca ran into a problem, so this didn't go through. Try again.",
  hostStopped: "{{agent}} never finished starting, so Orca stopped it.",
  providerRateLimited: "{{agent}} is rate-limited and retrying.",
  providerRetrying: "{{agent}} hit a temporary problem and is retrying.",
  providerRetryingQuoted: "{{agent}} is retrying: {{detail}}.",
  providerRetryNumber: "Retry {{attempt}}.",
  providerRetryNumberOf: "Retry {{attempt}} of {{maxRetries}}.",
  providerRetryLastError: "Last error: {{detail}}.",
  usageLimitReached: "{{agent}} hit its usage limit.",
  usageLimitReachedNamed: "{{agent}} hit its {{window}} limit.",
  usageLimitWindowSession: "session",
  usageLimitWindowWeekly: "weekly",
  usageLimitWindowWeeklyModel: "weekly model",
  usageLimitWindowCredits: "extra usage",
  usageLimitResetsAt: "It resets at {{when}}.",
  usageLimitSendAfterReset: "Send a message once it resets to continue.",
  previousExitUnverifiable: "Couldn't stop {{agent}} from before.",
  sessionNotRestored: "{{agent}} couldn't reopen its earlier session, so this chat continues in a new one. {{agent}} doesn't remember the earlier messages.",
  sessionRestoredWithHistory: "{{agent}} couldn't reopen its earlier session, so this chat continues in a new conversation that includes its earlier messages.",
  sessionBackendChanged: "Antigravity is signed in differently now, so this chat continues in a new conversation that includes its earlier messages.",
  agentSwitchUnavailable: "{{targetAgent}} isn't available on the computer running this chat, so this chat stays on {{agent}}. Install {{targetAgent}} there or pick another agent.",
  agentSwitchNoAccount: "Couldn't switch to {{targetAgent}}: it isn't signed in here. Sign in to {{targetAgent}}, then send this message again. This chat is still on {{agent}}.",
  agentSwitchDropsApprovals: "{{targetAgent}} can't ask before it acts, so this chat stays on {{agent}} while it asks for approval.",
  agentSwitchFailed: "Couldn't switch agents, so this chat stays on {{agent}}."
};
function agentCliTooOldWords({ agent: agent3, installedVersion, minimumVersion }, say, host = "this computer") {
  return say("cliTooOld", {
    agent: tuiAgentDisplayName(agent3) ?? agent3,
    host,
    installedVersion,
    minimumVersion
  });
}
function agentCliInstallationFailureWords(refusal, say, host) {
  const agentInstallation = agentSessionRefusalAgentInstallation(refusal);
  if (agentInstallation) {
    return agentCliTooOldWords(agentInstallation, say, host);
  }
  const codexInstallation = refusal?.code === "agent_session_operation_invalid" ? refusal.details?.codexInstallation : null;
  if (!codexInstallation) {
    return null;
  }
  const { installedVersion, minimumVersion } = codexInstallation;
  return installedVersion === null ? say("cliMissing", { agent: "Codex" }) : agentCliTooOldWords({ agent: "codex", installedVersion, minimumVersion }, say, host);
}

// src/shared/agent-session/view/agent-session-goal-control-copy.ts
var AGENT_SESSION_GOAL_CONTROL_COPY = {
  settingsRejected: "Codex could not apply the selected model and effort. This goal change was not sent. Check the selection and try again.",
  settingsUnconfirmed: "Codex did not confirm the selected model and effort. This goal change was not sent. Check the chat and try again.",
  pauseUnconfirmed: "Codex stopped running, but its goal pause was not confirmed. Check the goal before continuing.",
  stopUnconfirmed: "Codex could not confirm Stop. Check the chat before continuing.",
  noGoal: "Codex has no goal to change in this chat. Set one with /goal followed by the objective."
};

// src/shared/agent-session/failures/agent-session-start-refusal-resumable.ts
var START_REFUSAL_RESUMABLE = {
  execution_owner_reconciling: true,
  agent_session_conflict: true,
  agent_session_checkpoint_stale: true,
  agent_session_ownership_unknown: true,
  agent_session_operation_capacity: true,
  structured_agent_session_unsupported: false,
  agent_session_operation_conflict: true,
  agent_session_operation_expired: true,
  agent_session_operation_invalid: true,
  agent_session_operation_unknown: true,
  agent_session_item_revision_stale: true,
  agent_session_already_resolved: true,
  agent_session_identity_required: false,
  agent_session_journal_unreadable: true,
  agent_session_owner_restart_failed: true
};

// src/shared/agent-session/failures/agent-session-provider-retry-words.ts
function withRetryCause(sentence, cause) {
  return cause ? `${sentence}
${cause}` : sentence;
}
function providerRetryWords(say, agent3, retry) {
  return withRetryCause(
    joinSentences([
      say(
        retry?.error === "rate_limit" || retry?.status === 429 ? "providerRateLimited" : "providerRetrying",
        agent3
      ),
      ...retryNumber(say, retry)
    ]),
    retry?.cause ?? retryLastError(say, retry)
  );
}
function retryNumber(say, retry) {
  if (!retry?.attempt) {
    return [];
  }
  const attempt = String(retry.attempt);
  return [
    retry.maxRetries ? say("providerRetryNumberOf", { attempt, maxRetries: String(retry.maxRetries) }) : say("providerRetryNumber", { attempt })
  ];
}
function retryLastError(say, retry) {
  const codes = [retry?.status ? `HTTP ${retry.status}` : "", retry?.error?.replace(/_+/g, " ")].filter(Boolean).join(" ");
  return codes ? say("providerRetryLastError", { detail: codes }) : void 0;
}

// src/shared/agent-session/failures/agent-session-usage-limit-words.ts
var WINDOW_COPY = {
  session: "usageLimitWindowSession",
  weekly: "usageLimitWindowWeekly",
  weeklyModel: "usageLimitWindowWeeklyModel",
  credits: "usageLimitWindowCredits"
};
function usageLimitWords(say, agent3, limit, context) {
  const lead = limit?.window ? say("usageLimitReachedNamed", { ...agent3, window: say(WINDOW_COPY[limit.window]) }) : say("usageLimitReached", agent3);
  const reset = limit?.resetsAt !== void 0 ? context.resetWords?.(limit.resetsAt) : null;
  return joinSentences([lead, ...reset ? [say("usageLimitResetsAt", { when: reset })] : []]);
}

// src/shared/agent-session/failures/agent-session-command-refusal-words.ts
var STILL_WORKING = (say, command) => command ? joinSentences([say("agentStillWorking"), say("runCommandWhenDone", { command })]) : void 0;
var WAIT_THEN_RUN_AGAIN = (cause, wait) => (say, command) => joinSentences([
  say(cause),
  say(wait),
  ...command ? [say("runCommandAgain", { command })] : []
]);
var WORDS_BY_REASON = {
  backgroundTasksRunning: WAIT_THEN_RUN_AGAIN("backgroundTasksRunning", "waitForBackgroundTasks"),
  handoffInFlight: WAIT_THEN_RUN_AGAIN("agentStarting", "waitForStart"),
  turnActive: STILL_WORKING,
  messagesUnsettled: STILL_WORKING,
  promptPending: (say, command) => command ? say("commandAfterAnswer", { command }) : void 0
};
function commandRefusedByReason(say, { command }, fact) {
  const details = fact.refusal?.details;
  const reason = details && "reason" in details ? details.reason : void 0;
  return reason === void 0 ? void 0 : WORDS_BY_REASON[reason]?.(say, command);
}

// src/shared/agent-session/failures/agent-session-attachment-failure-words.ts
var BYTES_PER_MB = 1024 * 1024;
function agent2(say, { agentName }) {
  return { agent: agentName ?? say("theAgent") };
}
function megabytes(bytes) {
  return String(Math.round(bytes / BYTES_PER_MB * 10) / 10);
}
var ATTACHMENT_SENTENCES = {
  empty: (say) => say("attachmentEmpty"),
  tooLarge: (say, _, { limit }) => limit ? say("attachmentLargerThan", { size: megabytes(limit) }) : say("attachmentTooLarge"),
  tooMany: (say, context, { limit }) => limit ? say("attachmentAtMost", { ...agent2(say, context), limit: String(limit) }) : say("attachmentTooMany"),
  totalTooLarge: (say, _, { limit }) => limit ? say("attachmentTotalMoreThan", { size: megabytes(limit) }) : say("attachmentTotalTooLarge"),
  unsupportedType: (say, context) => say("attachmentUnsupportedType", agent2(say, context)),
  notAFile: (say) => say("attachmentNotAFile"),
  noSource: (say) => say("attachmentNoSource")
};
function attachmentProblemSentence(say, context, problem) {
  return ATTACHMENT_SENTENCES[problem.reason](say, context, problem);
}

// src/shared/agent-session/failures/agent-session-model-failure-words.ts
function modelUnavailableSentence(context, fact, _surface, say) {
  const words2 = { ...agent2(say, context), detail: fact.detail?.text ?? say("selectedModel") };
  return fact.agentUpdate ? say("modelUnavailableUpdate", { ...words2, minimumVersion: fact.agentUpdate }) : say("modelUnavailable", words2);
}

// src/shared/agent-session/failures/agent-session-setup-refusal-words.ts
function namingAgent(id) {
  return (context, _fact, _surface, say) => say(id, agent2(say, context));
}
var SETUP_REFUSAL_SENTENCES = {
  managedAccountEnvOverride: (_context, _fact, _surface, say) => say("managedAccountEnvOverride"),
  accountSwitchInProgress: namingAgent("accountSwitchInProgress"),
  launchFolderMissing: (_context, _fact, _surface, say) => say("launchFolderMissing"),
  historyInOtherAccount: (_context, _fact, _surface, say) => say("historyInOtherAccount"),
  claudeAccountFolderMissing: (_context, _fact, _surface, say) => say("claudeAccountFolderMissing"),
  claudeAccountSetupFailed: (_context, _fact, _surface, say) => say("claudeAccountSetupFailed"),
  subscriptionUnreachable: (_context, _fact, _surface, say) => say("subscriptionUnreachable"),
  subscriptionBlocked: (_context, _fact, _surface, say) => say("subscriptionBlocked"),
  subscriptionSignedOut: (_context, _fact, _surface, say) => say("subscriptionSignedOut"),
  subscriptionLimit: (_context, _fact, _surface, say) => say("subscriptionLimit"),
  codexSystemHomeMissing: (_context, _fact, _surface, say) => say("codexSystemHomeMissing"),
  runtimeNotInstalled: namingAgent("runtimeNotInstalled"),
  autoPermissionUnavailable: namingAgent("autoPermissionUnavailable"),
  fullAccessAsRoot: namingAgent("fullAccessAsRoot"),
  botToolsNeedStatusHooks: namingAgent("botToolsNeedStatusHooks"),
  botToolsGatewayOutdated: namingAgent("botToolsGatewayOutdated"),
  conversationOpenInTerminal: namingAgent("conversationOpenInTerminal"),
  conversationOpenElsewhere: (_context, _fact, _surface, say) => say("conversationOpenElsewhere"),
  agentSwitchFailed: (context, fact, _surface, say) => {
    const from = agent2(say, context);
    if (!fact.agentSwitch) {
      return say("agentSwitchFailed", from);
    }
    const targetAgent = tuiAgentDisplayName(fact.agentSwitch.toAgent) ?? fact.agentSwitch.toAgent;
    const values = { ...from, targetAgent };
    if (fact.agentSwitch.cause === "unavailable") {
      return say("agentSwitchUnavailable", values);
    }
    if (fact.agentSwitch.cause === "noAccount") {
      return say("agentSwitchNoAccount", values);
    }
    return say("agentSwitchDropsApprovals", values);
  }
};

// src/shared/agent-session/failures/agent-session-failure-words.ts
function quotingForAgent(lead, quotedLead) {
  return (context, fact, _surface, say) => quotingPersonDetail(say, lead, quotedLead, fact.detail, agent2(say, context));
}
function startRetry(say, { command, retryControl, messageSubmitted }, sendAgain = "sendToTryAgain") {
  if (retryControl) {
    return [];
  }
  return [
    command ? say("runCommandAgain", { command }) : say(messageSubmitted === false ? "sendToTryAgain" : sendAgain)
  ];
}
function couldNot(verb) {
  return (context, fact, _surface, say) => {
    const installation = agentCliInstallationFailureWords(fact.refusal, say, context.hostName);
    if (installation) {
      return installation;
    }
    const failed = say(verb, agent2(say, context));
    if (fact.argumentProblem) {
      const problemCopy = {
        unsupportedOption: "argumentsUnsupportedOption",
        missingValue: "argumentsMissingValue",
        multipleValues: "argumentsMultipleValues",
        positionalPrompt: "argumentsPositionalPrompt"
      };
      return joinSentences([
        failed,
        say(problemCopy[fact.argumentProblem.problem], { option: fact.argumentProblem.option }),
        say("editSavedArguments"),
        ...startRetry(say, context)
      ]);
    }
    if (fact.requestTimeout) {
      return joinSentences([
        say("startTimedOut", {
          ...agent2(say, context),
          method: fact.requestTimeout.method,
          seconds: requestTimeoutSeconds(fact.requestTimeout)
        }),
        ...startRetry(say, context),
        // No cause named: MCP startup, the network or config can stall a start too.
        say("startTimedOutKeepsHappening")
      ]);
    }
    if (fact.refusal?.details?.reason === "claimConflicted") {
      return joinSentences([failed, say("terminalAgentHoldsChat"), say("quitTerminalAgent")]);
    }
    if (fact.refusal?.details?.reason === "previousExitUnverifiable") {
      return joinSentences([
        say("previousExitUnverifiable", agent2(say, context)),
        ...startRetry(say, context, "sendAgainToTryOnceMore")
      ]);
    }
    const code = fact.refusal?.code;
    return joinSentences(
      code && !START_REFUSAL_RESUMABLE[code] ? [failed, say("startNewChat")] : [...mcpServerFailureLead(fact, say, failed), ...startRetry(say, context)]
    );
  };
}
var FAILURE_SENTENCES = {
  ...SETUP_REFUSAL_SENTENCES,
  providerStartFailed: (context, _fact, _surface, say) => joinSentences([say("providerStartFailed", agent2(say, context)), ...startRetry(say, context)]),
  savedConversationMissing: (context, _fact, _surface, say) => joinSentences([say("savedConversationMissing", agent2(say, context)), say("startNewChat")]),
  claudeBackgroundSessionOwned: (context, _fact, _surface, say) => joinSentences([say("claudeBackgroundSessionOwned"), ...startRetry(say, context)]),
  startFailed: couldNot("couldNotStart"),
  notSignedIn: (context, fact, surface, say) => notSignedInSentence(context, fact, say, surface),
  cliMissing: (context, _fact, _surface, say) => cliMissingSentence(context, say),
  historyTooLarge: (_context, _fact, _surface, say) => joinSentences([say("historyTooLarge"), say("startNewChat")]),
  // A Command that failed names the program it ran and what it said.
  agentCommandNotRunnable: quotingForAgent("agentCommandNotRunnable", "agentCommandFailed"),
  launchPreparationFailed: (context, _fact, _surface, say) => joinSentences([
    say("launchPreparationFailed", agent2(say, context)),
    ...startRetry(say, context)
  ]),
  managedAccountUnsupported: (context, _fact, _surface, say) => joinSentences([
    say("managedAccountUnsupported"),
    context.retryControl || context.messageSubmitted === false ? say("chooseClaudeAccount") : context.command ? say("chooseClaudeAccountThenRunCommand", { command: context.command }) : say("chooseClaudeAccountThenSend")
  ]),
  providerExited: (context, _fact, surface, say) => say(
    surface === "row" ? "providerExitedRow" : surface === "answer" ? "providerExitedAnswer" : "providerExitedRejection",
    agent2(say, context)
  ),
  restartFailed: couldNot("couldNotRestart"),
  claudeEffortInvalid: (_context, _fact, _surface, say) => say("claudeEffortInvalid"),
  modelUnavailable: modelUnavailableSentence,
  modelNotSelected: (context, _fact, _surface, say) => say("modelNotSelected", agent2(say, context)),
  providerUnavailable: namingAgent("providerUnavailable"),
  providerSafetyStopped: namingAgent("providerSafetyStopped"),
  providerResponseFailed: quotingForAgent("providerResponseFailed", "providerResponseFailedQuoted"),
  permissionCheckUnavailable: namingAgent("permissionCheckUnavailable"),
  contextFull: quotingForAgent("providerResponseFailed", "providerResponseFailedQuoted"),
  providerRejected: quotingForAgent("providerRejected", "providerRejectedQuoted"),
  pluginInputRequired: (context, fact, _surface, say) => say("pluginInputRequired", {
    ...agent2(say, context),
    plugin: fact.detail?.text ?? "unnamed"
  }),
  attachmentInvalid: (context, fact, _surface, say) => fact.attachment ? attachmentProblemSentence(say, context, fact.attachment) : say("attachmentInvalid"),
  attachmentUnreadable: (_context, _fact, _surface, say) => say("attachmentUnreadable"),
  emptyMessage: (_context, _fact, _surface, say) => say("emptyMessage"),
  commandUnavailable: namingAgent("commandUnavailable"),
  queueFull: (_context, _fact, _surface, say) => say("queueFull"),
  writeFailed: (_context, _fact, _surface, say) => say("writeFailed"),
  cancelled: (_context, _fact, _surface, say) => say("cancelled"),
  chatClosed: (_context, _fact, _surface, say) => say("chatClosed"),
  unconfirmed: (_context, _fact, _surface, say) => say("unconfirmed"),
  hostRestarted: (_context, _fact, _surface, say) => say("hostRestarted"),
  notDelivered: ({ retryControl }, _fact, _surface, say) => say(retryControl ? "notDelivered" : "notDeliveredSendAgain"),
  commandRefused: (context, fact, _surface, say) => commandRefusedByReason(say, context, fact) ?? say(context.retryControl ? "commandRefused" : "commandRefusedTryAgain"),
  compactionFailed: (_context, fact, _surface, say) => quotingPersonDetail(say, "compactionFailed", "compactionFailedQuoted", fact.detail),
  compactionUnconfirmed: (_context, _fact, _surface, say) => say("compactionUnconfirmed"),
  cancelUnconfirmed: ({ stopNotice }, _fact, _surface, say) => stopNotice ? AGENT_SESSION_GOAL_CONTROL_COPY[stopNotice] : say("cancelUnconfirmed"),
  // The agent was reached and declined, so the sentence says that, not that the Stop was lost.
  stopRefused: (context, fact, _surface, say) => fact.detail?.audience === "person" ? quotingPersonDetail(
    say,
    "stopRefused",
    "stopRefusedQuoted",
    fact.detail,
    agent2(say, context)
  ) : say("noTurnToStop", agent2(say, context)),
  // Mid-sentence, so an unnamed agent is not capitalized.
  stopFailed: ({ agentName }, _fact, _surface, say) => agentName ? say("couldNotStop", { agent: agentName }) : say("couldNotStopTheAgent"),
  backgroundTaskNotStopped: (_context, fact, _surface, say) => say(fact.backgroundStop === "task" ? "backgroundTaskNotStopped" : "backgroundTasksNotStopped"),
  answerUnconfirmed: (_context, _fact, _surface, say) => say("answerUnconfirmed"),
  hostFault: ({ agentName, retryControl }, _fact, _surface, say) => (agentName ? `${agentName}: ` : "") + say(retryControl ? "hostFault" : "hostFaultTryAgain"),
  hostStopped: (context, _fact, _surface, say) => say("hostStopped", agent2(say, context)),
  // A provider that says how its retry is going, for a person, is quoted: that is the progress.
  providerRetrying: (context, { retry, detail }, _surface, say) => detail?.audience === "person" ? withRetryCause(
    quotingPersonDetail(
      say,
      "providerRetrying",
      "providerRetryingQuoted",
      detail,
      agent2(say, context)
    ),
    retry?.cause
  ) : providerRetryWords(say, agent2(say, context), retry),
  usageLimitReached: (context, { usageLimit }, _surface, say) => usageLimitWords(say, agent2(say, context), usageLimit, {
    resetWords: context.usageLimitReset
  }),
  previousExitUnverifiable: namingAgent("previousExitUnverifiable"),
  sessionNotRestored: namingAgent("sessionNotRestored"),
  sessionRestoredWithHistory: namingAgent("sessionRestoredWithHistory"),
  sessionBackendChanged: (_context, _fact, _surface, say) => say("sessionBackendChanged")
};

// src/shared/bots/bot-memory-updated-note.ts
var BotMemoryUpdatedNoteSchema = lazyZodSchema(
  () => object({
    botId: string2(),
    added: array(string2()),
    removed: array(string2()),
    topics: array(string2()),
    otherChanges: number2().int().nonnegative()
  })
);

// src/shared/bots/bot-failure-copy.ts
var BOT_FAILURE_COPY = {
  lookUnfinished: "The last look didn't finish.",
  lookTimedOut: "The last look was stopped after {{minutes}} min.",
  lookInterrupted: "Orca stopped during the last look.",
  lookCouldNotStart: "The last look couldn't start.",
  lookAsleep: "The last look was missed because this computer was asleep.",
  tidyUpUnfinished: "The last tidy-up didn't finish.",
  tidyUpTimedOut: "The last tidy-up was stopped after {{minutes}} min.",
  tidyUpCouldNotStart: "The last tidy-up couldn't start.",
  tidyUpAsleep: "The last tidy-up was missed because this computer was asleep.",
  tidyUpUnreadChats: "The last tidy-up couldn't read its chats, so it didn't run.",
  tidyUpNoDraft: "The last tidy-up didn't reply with a new MEMORY.md.",
  tidyUpNoOps: "The last tidy-up's reply wasn't a list of changes Orca could read.",
  tidyUpAllSkipped: "Orca skipped every change the last tidy-up asked for, so nothing changed. ({{detail}})",
  tidyUpNotListLines: "The last tidy-up didn't run: MEMORY.md has more than a few lines that aren't list lines, and ops Tidy-up reads only list lines.",
  tidyUpMovedOnly: "The last tidy-up moved status lines to memory/journal/, but Orca could not use the rest of its reply. ({{detail}})",
  tidyUpBadTopic: "The last tidy-up named a topic file Orca can't write, so nothing changed.",
  tidyUpTooLong: "The last tidy-up's MEMORY.md was over {{max}} lines and no shorter, so nothing changed.",
  tidyUpTooManyRemoved: "The last tidy-up took out too many lines at once, so nothing changed.",
  tidyUpTooManyAdded: "The last tidy-up added too many new lines at once, so nothing changed.",
  tidyUpNotCopied: "The last tidy-up filed a line MEMORY.md doesn't have; new facts go in MEMORY.md, so nothing changed.",
  tidyUpTooManyFiled: "The last tidy-up filed more than {{max}} lines at once, so nothing changed.",
  tidyUpChanged: "MEMORY.md changed during the last tidy-up, so nothing changed.",
  tidyUpNotApplied: "The last tidy-up's changes couldn't be saved, so nothing changed.",
  toolGone: "This agent no longer has that tool.",
  toolDetailsInvalid: "Tool details are invalid. Check the name, URL or executable and values.",
  toolDestinationChanged: "The credential destination changed. Re-enter saved values or remove their rows.",
  toolSavedValueGone: "That saved value is no longer available. Re-enter it or remove its row.",
  toolValueMissing: "Enter a value for each row, or remove the row.",
  toolCredentialsUnreadable: "The agent\u2019s saved tool credentials are unreadable. Re-enter the tool\u2019s values.",
  toolSignInManaged: "Orca signs in to this tool. Sign it in or out instead.",
  toolCredentialsRaced: "The agent\u2019s tool credentials changed in another Orca. Try again.",
  toolSourceManaged: "Orca manages this tool. Change it where you set it up.",
  toolValuesUnmoved: "A tool still holds its saved values. Reopen the agent\u2019s tools to move them.",
  googleAccountsChanged: "Its Google accounts changed since you opened them. Check them and save again.",
  toolCodexCheckFailed: "Codex could not check or connect the tools. Check its setup and try again.",
  toolCodexNoThread: "Codex started no thread to check the tools in.",
  toolSignInFolderFailed: "Couldn't prepare the sign-in folder: {{detail}}",
  toolClaudePrepareFailed: "Couldn't prepare {{name}} in Claude Code. Check its tool configuration.",
  toolNameTaken: "This agent already has a tool named {{name}}.",
  toolNameTakenByAgent: "Your {{agent}} already has a tool named {{name}}, which this agent gets too. Pick another name with --name.",
  toolNameTakenByCodexStdio: "Codex already has a tool named {{name}}. Rename this agent's {{name}} tool.",
  toolNotUpdated: "The tool was not updated.",
  toolSignInAddressIncomplete: "Paste the whole address the sign-in page ended on.",
  toolSignInAddressWrong: "That isn't the address this sign-in ends on. Start it again with Connect, sign in, then paste the address your browser shows.",
  toolSignInEnded: "The sign-in had already ended or timed out. Start it again with Connect.",
  toolNotFound: "This agent has no tool named {{name}}.",
  toolNeedsNoSignIn: "{{name}} uses its saved values and needs no sign-in.",
  toolSignInAgentUnsupported: "Orca signs {{name}} in only for Claude Code and Codex. Add it with its sign-in values instead.",
  toolCodexNoSignInPage: "Codex gave no sign-in page for {{name}}.",
  toolClaudeSignInFailed: "Claude couldn't start signing in to {{name}}.",
  toolClaudeNoSignInPage: "Claude didn't open a sign-in page for {{name}}.",
  groupMessageIdReused: "Message identity was already used.",
  groupChangedBeforeSend: "The group changed. Review the current members before sending.",
  groupEmptyBeforeSend: "Every agent has left this group. Add an agent before sending.",
  groupRequestUnverifiable: "The original queued group request cannot be verified.",
  groupTurnInactive: "This group request or member is no longer active.",
  groupBotUnavailable: "This agent is paused or unavailable. No other agent was substituted.",
  groupBotTwice: "Choose each agent once.",
  groupBotGone: "A selected agent is no longer available.",
  groupLocalOnly: "Groups currently support agents on this local execution host only.",
  groupChanged: "The group changed. Reopen this dialog and try again.",
  groupReplierGone: "Choose a current member in Room replies.",
  groupEmptyBeforeThread: "Every agent has left this group. Add an agent before starting a thread.",
  groupNeedsLocalBot: "This group needs at least one agent on this computer.",
  groupNameTaken: "{{name}} is already in this group. Members need different names so mentions stay unambiguous.",
  // Sent only by hosts from before phones and paired windows could post to such groups.
  groupPostFromHost: "To post in a group with agents on other computers, use {{host}}.",
  groupPeerTooOld: "Update Orca on {{host}} to add its agents to a group.",
  groupMentionAmbiguous: "Correct the ambiguous agent mention before sending.",
  groupMentionUnavailable: "Correct the unavailable or ambiguous agent mention before sending.",
  groupReplierNotMember: "Choose a current room member in Room replies.",
  groupMailNeverStarted: "This mail never started a turn.",
  groupRemoteUnreachable: "Couldn't reach {{host}}. {{detail}}",
  groupRemoteUnreachableRetry: "Couldn't reach {{host}}. {{detail}} Post again to retry.",
  attachmentUnreadable: "{{name}} can't be read.",
  attachmentTooLarge: "{{name}} is over {{maxMb}} MB.",
  attachmentUploading: "{{name}} is still uploading.",
  attachmentExpired: "{{names}}: this attachment expired. Attach it again.",
  commentImagesTooMany: "Comments take up to {{max}} images.",
  commentImagesTooLarge: "These images add up to {{totalMb}} MB. A comment takes up to {{maxMb}} MB.",
  commentImageNotStored: "Only pasted or attached images can go on a comment.",
  commentAttachmentsUnavailable: "This computer can't take attachments right now. Comment again in a moment.",
  commentFileNotAbsolute: "{{path}}: name the file by its full path.",
  commentFilesTooMany: "Comments take up to {{max}} files besides images.",
  commentChatDeleted: "This item's chat was deleted, so files can't be attached here.",
  commentAttachFailed: "Couldn't attach the files. Comment again in a moment.",
  groupImagesTooMany: "Group messages take up to {{max}} images.",
  groupImagesTooLarge: "These images add up to {{totalMb}} MB. A group message takes up to {{maxMb}} MB.",
  groupImageNotStored: "Only pasted or attached images can go in a group message.",
  groupAttachmentsUnavailable: "This computer can't take attachments right now. Try sending again in a moment.",
  groupAttachFailed: "Couldn't attach the files. Try sending again in a moment.",
  itemsReadOnly: "This Orca is older than the one that last changed your items. Update Orca to edit them.",
  composioKeyCantCreateSessions: "This Composio key can\u2019t create sessions. It needs {{permission}}.",
  composioKeyNeedsPermission: "This Composio key is missing a permission. It needs {{permission}}.",
  composioKeyMissingPermission: "This Composio key is missing a permission Orca needs."
};
function isBotFailureCode(value) {
  return typeof value === "string" && Object.hasOwn(BOT_FAILURE_COPY, value);
}
var BOT_FAILURE_CODES = Object.keys(BOT_FAILURE_COPY).filter(isBotFailureCode);

// src/shared/google/google-scopes.ts
var GOOGLE_SERVICE_CHOICES = ["gmail", "calendar", "files"];
var SCOPE = "https://www.googleapis.com/auth/";
var GOOGLE_SERVICE_INFO = {
  // gmail.modify covers read, draft, send, labels and archive.
  gmail: { label: "Gmail", scopes: [`${SCOPE}gmail.modify`], api: "gmail.googleapis.com" },
  calendar: {
    label: "Calendar",
    // calendarlist.readonly: which calendars there are, their names and time zones;
    // events.freebusy: when other people are busy, for suggest-time.
    scopes: [
      `${SCOPE}calendar.events`,
      `${SCOPE}calendar.calendarlist.readonly`,
      `${SCOPE}calendar.events.freebusy`
    ],
    api: "calendar-json.googleapis.com"
  },
  drive: { label: "Drive", scopes: [`${SCOPE}drive`], api: "drive.googleapis.com" },
  docs: { label: "Docs", scopes: [`${SCOPE}documents`], api: "docs.googleapis.com" },
  sheets: { label: "Sheets", scopes: [`${SCOPE}spreadsheets`], api: "sheets.googleapis.com" },
  // Name lookup, read-only: the person's contacts, people they emailed, and the company directory.
  contacts: {
    label: "Contacts",
    scopes: [
      `${SCOPE}contacts.readonly`,
      `${SCOPE}contacts.other.readonly`,
      `${SCOPE}directory.readonly`
    ],
    api: "people.googleapis.com"
  }
};
var servicesScopes = (services) => services.flatMap((service) => GOOGLE_SERVICE_INFO[service].scopes);
var GOOGLE_BASE_SCOPES = [
  "openid",
  "email",
  ...servicesScopes(["contacts"])
];

// src/shared/google/google-setup-run.ts
var GOOGLE_SETUP_STEPS = [
  // Which Google account, and whether it's work or personal.
  "account",
  "project",
  "apis",
  // The sign-in screen: app name, support email, audience, contact (holds the policy box).
  "branding",
  // A personal app's home page, privacy link and domain on Branding, so it can be published.
  "links",
  "publish",
  // The Desktop OAuth client and its key file.
  "client",
  // The owner's own sign-in with the new app, then turning Google on for the bot.
  "connect"
];
var GOOGLE_SETUP_MODES = ["do-it-for-me", "guide-here", "guide-browser"];
var GOOGLE_SETUP_RUN_MODES = [...GOOGLE_SETUP_MODES, "unchosen"];
var GOOGLE_SETUP_STEP_STATUSES = [
  "pending",
  "active",
  // Waiting on the person: a box only they may tick, or a step handed to them.
  "needs-user",
  "done",
  "failed",
  "skipped"
];
var Text = (max) => string2().min(1).max(max);
var GoogleSetupStepStateSchema = lazyZodSchema(
  () => object({
    status: _enum(GOOGLE_SETUP_STEP_STATUSES),
    /** Who did it, once done: the bot or the person. */
    by: _enum(["bot", "user"]).optional(),
    /** Epoch ms of the last change. */
    at: number2().optional(),
    /** What the person needs to do, or what went wrong, in the bot's words. */
    note: Text(500).optional()
  })
);
var GoogleSetupAnswerSchema = lazyZodSchema(
  () => object({
    /** The choice ids, in the card's own words ("gmail", "do-it-for-me", "dana@acme.com"). */
    values: array(Text(320)).max(20),
    at: number2(),
    /** Typed in chat and recorded by the bot, rather than clicked on the card. */
    typed: literal(true).optional()
  })
);
var GOOGLE_SETUP_CARDS = ["path", "account", "kind", "services", "step"];
var GoogleSetupRunSchema = lazyZodSchema(
  () => object({
    id: Text(80),
    botId: Text(200),
    state: _enum(["running", "done", "failed", "cancelled"]),
    mode: _enum(GOOGLE_SETUP_RUN_MODES),
    /** "Let me do this one": the person does this one step, whatever the mode. */
    personStep: _enum(GOOGLE_SETUP_STEPS).optional(),
    steps: partialRecord(_enum(GOOGLE_SETUP_STEPS), GoogleSetupStepStateSchema),
    account: Text(320).optional(),
    /** The Google accounts signed in on the setup page, as the bot read them; two or more get a pick card. */
    accounts: array(Text(320)).max(10).optional(),
    kind: _enum(["work", "personal"]).optional(),
    services: array(_enum(GOOGLE_SERVICE_CHOICES)).optional(),
    projectId: Text(120).optional(),
    /** Started over an app already on this computer: only a key saved after the start is this setup's. */
    newApp: literal(true).optional(),
    /** Whose Home Chat the run's cards and turns are in, stamped when it starts; absent (a run an
     *  older build started), they post nowhere until a person's button claims it. Older builds drop it. */
    home: union([literal("owner"), object({ accountId: Text(200) })]).optional(),
    /** The browser page the setup runs in; while the person clicks, the bot only reads it. */
    browserPageId: Text(200).optional(),
    answers: partialRecord(_enum(GOOGLE_SETUP_CARDS), GoogleSetupAnswerSchema).default({}),
    lastError: Text(500).optional(),
    /** Orca saw the key fail to arrive (a refused download, or done refused for want of it); the
     *  owner's card then offers Make a new key and Import a key file. */
    keyMissed: object({ at: number2(), reason: Text(500).optional() }).optional(),
    /** The newest copy Orca wrote of each card (by `googleSetupCardKey`), so only it acts. */
    cardCopies: record(string2(), number2().int().nonnegative()).optional(),
    startedAt: number2(),
    updatedAt: number2(),
    /** Raised on every change, so a card re-reads only when it moved. */
    revision: number2().int().nonnegative()
  })
);

// src/shared/bots/bot-connector-offer.ts
var CONNECTOR_OFFER_SOURCES = ["slack", "linear", "github", "google"];
var CONNECTOR_OFFER_NAMES = {
  ...CONNECTOR_SOURCE_NAMES,
  google: "Google"
};
var OFFER_SOURCES = [...CONNECTOR_OFFER_SOURCES, "webhook"];
var ConnectorOfferSchema = lazyZodSchema(
  () => object({
    botId: string2().min(1),
    source: _enum(OFFER_SOURCES),
    /** A workspace or org the owner named that the bot isn't in yet: the card adds it. */
    workspace: string2().trim().min(1).max(200).optional(),
    /** Already connected: the card adds access (GitHub repositories or organizations, or another
     *  Slack or Linear workspace). */
    addAccess: literal(true).optional(),
    /** The host is signed out of Orca: the card is a Sign in line for the source's events. */
    signIn: literal(true).optional()
  })
);

// src/shared/bots/bot-import-cards.ts
var line2 = (max) => string2().trim().min(1).max(max);
var BOT_IMPORT_PLAN_GROUPS = ["comes", "changed", "already", "stays"];
var BOT_IMPORT_PLAN_MAX_ITEMS = 40;
var BotImportPlanItemSchema = lazyZodSchema(
  () => object({
    group: _enum(BOT_IMPORT_PLAN_GROUPS),
    /** What it is, in the owner's words: "3 schedules", "Who Molty is". */
    what: line2(120),
    /** Where it goes here: "Soul", "paused automations". */
    to: line2(80).optional(),
    /** One line on why, or what changes. */
    why: line2(240)
  })
);
var BotImportPlanInputSchema = lazyZodSchema(
  () => object({
    /** The old app, as the owner knows it: "OpenClaw". */
    app: line2(60),
    /** The old bot's name. */
    name: line2(120),
    /** True when this bot was imported from it before, so the plan only brings what's new. */
    again: boolean2().optional(),
    items: array(BotImportPlanItemSchema).min(1).max(BOT_IMPORT_PLAN_MAX_ITEMS)
  })
);
var BotImportPlanSchema = lazyZodSchema(
  () => BotImportPlanInputSchema.extend({ botId: string2().min(1) })
);
var BOT_IMPORT_DONE_KINDS = [
  "soul",
  "memory",
  "abilities",
  "automations",
  "tools",
  "other"
];
var BotImportDoneInputSchema = lazyZodSchema(
  () => object({
    app: line2(60),
    name: line2(120),
    created: array(
      object({
        kind: _enum(BOT_IMPORT_DONE_KINDS),
        /** "Soul", "3 automations". */
        what: line2(80),
        /** "paused", "12 facts, 6 topics". */
        detail: line2(200).optional()
      })
    ).max(12),
    /** What stayed in the old app, each in a few words. */
    stayed: array(line2(80)).max(12),
    /** Schedules that came over paused, so the card says to turn them on once the old bot is off. */
    paused: number2().int().min(0).max(500)
  })
);
var BotImportDoneSchema = lazyZodSchema(
  () => BotImportDoneInputSchema.extend({ botId: string2().min(1) })
);

// src/shared/bots/bot-request-card.ts
var BotRequestCardSchema = lazyZodSchema(
  () => object({
    toBotId: string2().min(1),
    toBotName: string2().min(1).max(200),
    purpose: _enum(["question", "handoff"]),
    subject: string2().max(300),
    /** The request's mail; absent when Orca refused to send it. */
    messageId: string2().min(1).optional(),
    /** Why it wasn't sent: a bot-request refusal code. */
    refusal: string2().min(1).max(80).optional(),
    /** Sent to an agent on a computer paired to this host (`send --on-client`): that computer, by its
     *  installation id and name. An older client drops it and shows the plain line. */
    client: object({ installationId: string2().min(1), computer: string2().max(200) }).optional()
  })
);

// src/shared/google/google-setup-card.ts
var GOOGLE_SETUP_CARD_KINDS = [
  "path",
  "account",
  "services",
  "progress",
  "step",
  "connect",
  "connected"
];
var GoogleSetupCardRefSchema = lazyZodSchema(
  () => object({
    botId: string2().min(1).max(200),
    /** The run it belongs to; a card from an earlier run says it ended rather than showing this one. */
    runId: string2().min(1).max(80),
    card: _enum(GOOGLE_SETUP_CARD_KINDS),
    /** The step a `step` card is about. */
    step: _enum(GOOGLE_SETUP_STEPS).optional(),
    /** Which copy this is, when Orca writes the card more than once; the run names the newest. */
    copy: number2().int().nonnegative().optional()
  })
);

// src/shared/composio/composio-setup-card.ts
var COMPOSIO_SETUP_CARD_KINDS = ["key", "connect", "ready", "events"];
var ComposioSetupAppSchema = lazyZodSchema(
  () => object({
    slug: string2().regex(/^[a-z0-9][a-z0-9_-]{0,99}$/),
    name: string2().trim().min(1).max(100)
  })
);
var ComposioSetupCardRefSchema = lazyZodSchema(
  () => object({
    botId: string2().min(1).max(200),
    card: _enum(COMPOSIO_SETUP_CARD_KINDS),
    /** The app the setup is for; a `key` card started with no app has none. */
    app: ComposioSetupAppSchema.optional(),
    /** An `events` card's webhook and Composio trigger, and the trigger's settings as JSON. */
    hookId: string2().min(1).max(200).optional(),
    trigger: object({
      slug: string2().regex(/^[A-Z0-9_]{1,120}$/),
      name: string2().trim().min(1).max(200),
      config: string2().max(2e3).optional()
    }).optional(),
    /** `expired`: a `connect` card Orca put up because a sign-in expired, not because the bot asked;
     *  reconnecting from it tells only the owner. */
    reason: literal("expired").optional(),
    /** "Step 1 of 2"; absent when the card is the only step. */
    step: object({ index: number2().int().min(1), total: number2().int().min(2) }).optional()
  })
);

// src/shared/native-chat/transcript/events/sent-session-request.ts
var SentSessionRequestSchema = lazyZodSchema(
  () => object({
    purpose: _enum(["question", "handoff"]),
    recipient: string2().min(1).max(200),
    subject: string2().max(300)
  })
);

// src/shared/orchestration/workers/structured-worker-handle.ts
var STRUCTURED_WORKER_HANDLE_PREFIX = "structworker_";

// src/shared/terminal/terminal-handle-prefix.ts
var TERMINAL_HANDLE_PREFIXES = ["term_", STRUCTURED_WORKER_HANDLE_PREFIX];
function isTerminalHandle(token) {
  return TERMINAL_HANDLE_PREFIXES.some((prefix) => token.startsWith(prefix));
}

// src/shared/agent-session/identity/orca-session-address.ts
function isOrcaSessionId(id) {
  return isAgentSessionId(id) && !isTerminalHandle(id);
}

// src/shared/agent-session/journal/agent-session-message-source.ts
function agentMessageSenderName(value) {
  return normalizeAgentSessionConversationName(value);
}
var orcaSessionIdSchema = lazyZodSchema(
  () => custom((value) => typeof value === "string" && isOrcaSessionId(value))
);
var contentRangeSchema = lazyZodSchema(
  () => tuple([number2().int().nonnegative(), number2().int().nonnegative()])
);
var mailContentSchema = lazyZodSchema(
  () => object({
    subject: contentRangeSchema,
    body: contentRangeSchema.optional(),
    payload: contentRangeSchema.optional()
  })
);
var mailNoticeSchema = lazyZodSchema(
  () => object({
    message: literal("mail-notice"),
    mailbox: string2(),
    dispatchId: string2().nullable(),
    messages: array(
      object({
        messageId: string2(),
        runId: string2(),
        from: string2(),
        content: salvagedOptional("content", mailContentSchema)
      })
    ),
    itemOwner: salvagedOptional("itemOwner", botItemOwnerSchema)
  })
);
var taskSchema = lazyZodSchema(
  () => object({
    message: literal("task"),
    runId: string2(),
    taskId: string2(),
    dispatchId: string2()
  })
);
var senderSchema = lazyZodSchema(
  () => object({
    party: object({
      address: string2().min(1),
      terminalHandle: string2().nullable(),
      orcaSessionId: orcaSessionIdSchema.nullable()
    }),
    // Any bounded string: a kind a newer build knows still draws as its first letter.
    agent: salvagedOptional("agent", string2().min(1).max(AGENT_TYPE_MAX_LENGTH)),
    relation: salvagedOptional("relation", _enum(["worker", "coordinator", "none"])),
    toConversation: salvagedOptional("toConversation", literal(true)),
    bot: salvagedOptional("bot", literal(true)),
    host: salvagedOptional("host", string2().transform(agentMessageSenderName).pipe(string2())),
    botAvatar: salvagedOptional("botAvatar", string2().min(1).max(200)),
    name: unknown().transform(agentMessageSenderName)
  })
);
var sourceSchema = lazyZodSchema(
  () => object({
    kind: openEnum(["agent"], "agent"),
    senders: salvagedField("senders", salvagingArray(senderSchema), () => []),
    orchestration: salvagedOptional(
      "orchestration",
      discriminatedUnion("message", [mailNoticeSchema, taskSchema])
    ).transform((orchestration) => orchestration ?? null)
  })
);

// src/shared/agent-session/view/structured-agent-session-message-projection.ts
function pendingStructuredSessionPrompts({
  journalItems,
  currentRequests,
  actionablePromptIds
}) {
  return selectAgentSessionCurrentRequests({ items: journalItems, currentRequests }).filter(
    (item) => (item.body.kind === "approval" || item.body.kind === "question") && item.body.resolution.state === "pending" && isActionableStructuredAgentSessionPrompt(item.itemId, actionablePromptIds)
  );
}

// src/shared/native-chat/tools/native-chat-tool-activity.ts
var COMMAND_TOOL_NAMES = /* @__PURE__ */ new Set([
  "bash",
  "shell",
  "powershell",
  "terminal",
  "execute",
  "run_command",
  "run_commands",
  "run_shell_command",
  "shell_command",
  "exec_command",
  "run_terminal_cmd",
  "run_terminal_command"
]);
function isCommandToolName(name) {
  return COMMAND_TOOL_NAMES.has(name.trim().toLowerCase());
}

// src/shared/agent-session/requests/prompts/agent-session-approval-shell-detail.ts
function readShellApprovalDetail(detail, toolName, description) {
  if (toolName === void 0 || !isCommandToolName(toolName)) {
    return null;
  }
  const input2 = normalizeToolInput(detail);
  if (!isRecord4(input2)) {
    return null;
  }
  const { command, dangerouslyDisableSandbox, description: modelDescription, ...rest } = input2;
  if (typeof command !== "string") {
    return null;
  }
  const shownCommand = command.trim();
  if (!shownCommand) {
    return null;
  }
  const keep = !(typeof modelDescription === "string" && description?.includes(modelDescription));
  const otherArguments = JSON.stringify({
    dangerouslyDisableSandbox,
    ...keep ? { description: modelDescription } : {},
    ...rest
  });
  return {
    command: shownCommand,
    otherArguments: otherArguments === "{}" ? null : otherArguments
  };
}

// src/shared/file-preview/image-mime-types.ts
var IMAGE_FILE_MIME_TYPES = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".bmp": "image/bmp",
  ".ico": "image/x-icon"
};
var IMAGE_FILE_EXTENSIONS = Object.freeze(Object.keys(IMAGE_FILE_MIME_TYPES));

// src/shared/file-preview/raster-image-preview-limits.ts
var MAX_RASTER_IMAGE_PREVIEW_PIXELS = 32 * 1024 * 1024;
var RASTER_IMAGE_PREVIEW_HEADER_MAX_BYTES = 8 * 1024 * 1024;

// src/shared/file-preview/file-preview-kind.ts
var IMAGE_AND_PDF_PREVIEW_MIME_TYPES = Object.freeze({
  ...IMAGE_FILE_MIME_TYPES,
  ".avif": "image/avif",
  ".pdf": "application/pdf"
});

// src/shared/agent-session/requests/prompts/agent-session-question-answer.ts
var SINGLE_QUESTION_ID = "q1";
var AGENT_SESSION_QUESTION_ANSWER_MAX_BYTES = 64 * 1024;
function agentSessionPromptQuestions(body) {
  if (body.questions) {
    return body.questions;
  }
  return [
    {
      id: body.freeTextQuestionId ?? SINGLE_QUESTION_ID,
      question: body.question,
      options: body.options,
      multiSelect: false,
      ...body.freeTextQuestionId ? { freeTextQuestionId: body.freeTextQuestionId } : {},
      ...body.freeTextInput ? { freeTextInput: body.freeTextInput } : {}
    }
  ];
}

// src/renderer/src/components/chat-voice/chat-voice-redaction.ts
var VOICE_REDACTED = "[redacted]";
var SECRET_PATTERNS = [
  /orca:\/\/pair\S*/gi,
  /#pairing=\S*/gi,
  /\bsk-ant-[A-Za-z0-9_-]+/g,
  /\bsk-[A-Za-z0-9_-]{16,}/g,
  /\bdcap_[A-Za-z0-9_-]+/g
];
var LONG_RUN = /[A-Za-z0-9+/_=-]{40,}/g;
var HEX_ONLY = /^[0-9a-fA-F]+$/;
function looksLikeToken(run) {
  return HEX_ONLY.test(run) || /\d/.test(run) && /[A-Za-z]/.test(run);
}
function redactVoiceText(text2) {
  let out = text2;
  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, VOICE_REDACTED);
  }
  return out.replace(LONG_RUN, (run) => looksLikeToken(run) ? VOICE_REDACTED : run);
}

// src/renderer/src/components/chat-voice/chat-voice-approvals.ts
function pendingPromptItems(state) {
  return pendingStructuredSessionPrompts({
    journalItems: state.items,
    currentRequests: state.currentRequests,
    actionablePromptIds: state.actionablePromptIds
  });
}
function singleApprovalOption(options, decision) {
  const intent = decision === "accept" ? "allow_once" : "reject_once";
  const matching = options.filter((option) => option.intent === intent);
  return matching.length === 1 ? matching[0] : null;
}
function exactCommand(body) {
  const detail = body.detail ?? "";
  const input2 = normalizeToolInput(detail);
  if (!isRecord4(input2)) {
    return null;
  }
  const shell = readShellApprovalDetail(detail, body.toolName, body.description);
  if (!shell || input2.command !== shell.command) {
    return null;
  }
  const extra = Object.entries(input2).some(
    ([key, value]) => key !== "command" && !(key === "description" && typeof value === "string") && !(key === "dangerouslyDisableSandbox" && value === false)
  );
  return extra ? null : shell.command;
}
function chatVoiceApproval(item) {
  const { body } = item;
  const command = exactCommand(body);
  const spoken = command !== null && redactVoiceText(command) === command && !body.personOnly && body.subject === void 0 && body.blockedPath === void 0 && !item.shortened && singleApprovalOption(body.options, "accept") !== null;
  const input2 = normalizeToolInput(body.detail ?? "");
  const path2 = isRecord4(input2) && typeof input2.file_path === "string" ? input2.file_path : null;
  const title = [
    .../* @__PURE__ */ new Set([
      body.displayName ?? body.title,
      body.toolName,
      command ?? path2 ?? body.detail ?? ""
    ])
  ].filter(Boolean).join(": ");
  return {
    id: `${item.itemId}#${item.revision}`,
    kind: spoken ? "command" : "other",
    detail: spoken ? command : redactVoiceText(title).slice(0, 400),
    reason: redactVoiceText(body.description ?? "").slice(0, 200),
    answerable: true,
    screenOnly: !spoken
  };
}
function chatVoiceRequests(state) {
  const approvals = [];
  const questions = [];
  for (const item of pendingPromptItems(state)) {
    if (item.body.kind === "approval") {
      approvals.push(chatVoiceApproval({ ...item, body: item.body }));
      continue;
    }
    const asked = agentSessionPromptQuestions(item.body);
    questions.push({
      id: `${item.itemId}#${item.revision}`,
      // A typed or skippable answer is given on screen.
      answerable: asked.every((question) => question.freeTextQuestionId === void 0),
      questions: asked.map((question) => ({
        id: question.id,
        question: redactVoiceText(question.question),
        multiSelect: question.multiSelect,
        options: question.options.map((option) => ({
          label: redactVoiceText(option.label),
          value: option.id
        }))
      }))
    });
  }
  return { approvals, questions };
}

// src/shared/agents/home-prefix.ts
function homeNumber(ordinal) {
  return `Home ${ordinal}`;
}

// src/shared/bots/bot-items.ts
var BOT_ITEM_WRITE_METHOD_NAMES = [
  "bots.items.add",
  "bots.items.set",
  "bots.items.comment",
  "bots.items.done",
  "bots.items.cancel",
  "bots.items.link",
  "bots.items.reassign"
];
var BOT_ITEM_READ_METHOD_NAMES = ["bots.items.list", "bots.items.show"];
var BOT_ITEM_DAY_MS = 24 * 60 * 6e4;

// src/shared/bots/bot-assistant.ts
var BOT_ASSISTANT_CHAT_NAME = "Assistant";
var ASSISTANT_MCP_SERVER = "orca-control";
var ASSISTANT_OWN_TOOLS = [
  "assistant_live",
  "assistant_answer",
  "assistant_undo",
  "assistant_decide",
  "assistant_instances",
  "assistant_new_instance",
  "assistant_give"
];
var ASSISTANT_ORCA_TOOLS = [
  "list_bot_work",
  "list_workers",
  "show_worker",
  "read_worker",
  "list_items",
  "show_item",
  "list_all_bot_items",
  "list_bot_chats",
  "list_bot_asks",
  "list_bots",
  "check_mail",
  "add_item",
  "update_item",
  "comment_on_item",
  "link_item",
  "complete_item",
  "cancel_item",
  "start_worker",
  "stop_worker",
  "send_handoff",
  "reply_to_handoff"
];
var ASSISTANT_TOOLS = [...ASSISTANT_ORCA_TOOLS, ...ASSISTANT_OWN_TOOLS];
var MCP_PREFIX = `mcp__${ASSISTANT_MCP_SERVER}__`;
var ASSISTANT_CLAUDE_TOOL_NAMES = ASSISTANT_TOOLS.map(
  (name) => `${MCP_PREFIX}${name}`
);
var ASSISTANT_RPC_METHODS = /* @__PURE__ */ new Set([
  ...BOT_ITEM_READ_METHOD_NAMES,
  ...BOT_ITEM_WRITE_METHOD_NAMES,
  "bots.items.overview",
  "bots.asks",
  "bots.chats",
  "bots.roster",
  "bots.work.list",
  "bots.assistant.tool",
  "orchestration.runCurrent",
  "orchestration.workerList",
  "orchestration.workerRead",
  "orchestration.workerShow",
  "orchestration.workerStart",
  "orchestration.workerStop",
  "orchestration.check",
  "orchestration.inbox",
  "orchestration.send",
  "orchestration.reply",
  "status.get",
  "agentSession.toolCaller"
]);
function isLeadBotName(name) {
  return name.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase() === "lead bot";
}

// src/renderer/src/components/chat-voice/chat-voice-directory.ts
function stateOf(chat) {
  if (chat.live === "needs-you" || chat.running.some((worker) => worker.state === "needs-you")) {
    return "needs you";
  }
  return chat.live === "replying" || chat.runningTotal > 0 ? "working" : "idle";
}
function assistantVoiceChat(bot, keyOf) {
  const sessionId = bot.assistantChat?.sessionId;
  if (!sessionId || !isLeadBotName(bot.name ?? "") || bot.shareViewer || bot.agent !== "claude") {
    return null;
  }
  return {
    key: keyOf(sessionId),
    sessionId,
    hostId: bot.hostId,
    botId: bot.id,
    agent: bot.name?.trim(),
    kind: "assistant",
    title: BOT_ASSISTANT_CHAT_NAME,
    label: BOT_ASSISTANT_CHAT_NAME,
    state: "idle"
  };
}
function describeVoiceChat(bot, chat, keyOf) {
  const source = chat.agentChat;
  if (chat.closed || chat.run || chat.homeOf || source?.role === "worker") {
    return null;
  }
  const sessionId = chat.liveSessionId ?? chat.chatId;
  const agent3 = bot.name?.trim() || void 0;
  const withAgent = (text2) => agent3 ? `${agent3}, ${text2}` : text2;
  const base = {
    ...agent3 ? { agent: agent3 } : {},
    key: keyOf(sessionId),
    sessionId,
    hostId: bot.hostId,
    botId: bot.id,
    state: stateOf(chat),
    ...source?.workspaceId ? { workspaceId: source.workspaceId } : {},
    ...source?.floorId ? { floorId: source.floorId } : {}
  };
  if (!source && chat.origin === "home") {
    const name = chat.homeDisplay?.prefix ?? "";
    const number3 = homeNumber(chat.homeDisplay?.ordinal ?? 1);
    return {
      ...base,
      kind: "home",
      number: chat.homeDisplay?.ordinal ?? 1,
      main: true,
      ...name ? { name } : {},
      title: number3,
      label: withAgent(name ? `${number3} (${name})` : number3)
    };
  }
  if (source?.role === "home" && !source.floorId) {
    const name = chat.homeDisplay?.prefix ?? "";
    const number3 = homeNumber(source.ordinal);
    return {
      ...base,
      kind: "home",
      number: source.ordinal,
      main: source.main,
      ...name ? { name } : {},
      title: number3,
      label: withAgent(name ? `${number3} (${name})` : number3)
    };
  }
  if (source?.role === "lead" && source.floorId) {
    const prefix = source.floorName ? `${source.floorName} \xB7 ` : "";
    const title = source.main ? source.floorName || source.name : prefix && source.name.startsWith(prefix) ? source.name.slice(prefix.length) : source.name;
    return {
      ...base,
      kind: "floor",
      number: source.ordinal,
      main: source.main,
      ...source.floorName ? { floor: source.floorName } : {},
      title,
      label: title
    };
  }
  return { ...base, kind: "chat", title: chat.title, label: chat.title };
}

// src/renderer/src/components/chat-voice/chat-voice-jobs.ts
var JOBS = 20;
var OUTCOMES2 = { succeeded: "completed", failed: "failed", cancelled: "cancelled" };
var words = (text2, max) => {
  const plain = redactVoiceText(text2 ?? "").replace(/\s+/g, " ").trim();
  return plain.length > max ? `${plain.slice(0, max)}\u2026` : plain;
};
function chatVoiceJobs(state) {
  const background = state.backgroundTasks;
  const children = new Map(
    (background?.children ?? []).flatMap(
      (child) => child.providerId ? [[child.providerId, child]] : []
    )
  );
  const jobs = /* @__PURE__ */ new Map();
  const add = (task, ended) => {
    const child = children.get(task.id);
    const outcome = child?.outcome;
    jobs.set(task.id, {
      id: task.id,
      name: words(
        task.description || child?.description || task.name || child?.name || "a job",
        160
      ),
      activity: ended || !child?.operation ? "" : words(
        [child.operation.toolName, child.operation.input].filter(Boolean).join(": "),
        160
      ),
      ended,
      outcome: ended && outcome && outcome !== "unknown" ? OUTCOMES2[outcome] : "",
      result: ended ? words(child?.lastMessage, 600) : ""
    });
  };
  for (const [id, child] of children) {
    if (!child.parentChildWorkId) {
      add({ id }, child.membership === "settled");
    }
  }
  for (const task of background?.settledTasks ?? []) {
    add(task, true);
  }
  for (const task of background?.tasks ?? []) {
    add(task, false);
  }
  return [...jobs.values()].slice(-JOBS);
}

// src/renderer/src/components/chat-voice/chat-voice-snapshot.ts
var RUNS = 20;
var RECENT = 6;
var FULL_REPLY = 12e3;
var QUEUED_RUN_PREFIX = "queued:";
function clip(text2, max) {
  const redacted = redactVoiceText(text2);
  return redacted.length > max ? `${redacted.slice(0, max)}\u2026` : redacted;
}
function blocksText(blocks) {
  return blocks.map((block) => block.type === "text" ? block.text : "").join(" ").trim();
}
function messageText(item) {
  return item.body.kind === "message" ? blocksText(item.body.blocks) : "";
}
function activityOf(item) {
  const { body } = item;
  if (body.kind === "diff") {
    return `editing ${body.path.split(/[\\/]/).at(-1) ?? "a file"}`;
  }
  if (body.kind !== "tool-call") {
    return "";
  }
  const input2 = body.input && typeof body.input === "object" ? body.input : {};
  const described = typeof input2.description === "string" ? input2.description : "";
  return clip(described || `using ${body.name}`, 160);
}
function turnStatus(turn, waiting) {
  if (turn.state === "running") {
    return waiting ? "waiting" : "running";
  }
  if (turn.outcome === "cancellation") {
    return "cancelled";
  }
  if (turn.outcome === "failure" || turn.state !== "completed") {
    return "failed";
  }
  return "completed";
}
function ownMessageKeyOf(submissions) {
  const byProvider = /* @__PURE__ */ new Map();
  for (const submission of submissions) {
    if (submission.providerItemId) {
      byProvider.set(submission.providerItemId, submission);
    }
  }
  return (key) => {
    const submission = byProvider.get(key);
    return submission ? agentJournalSubmissionKey(submission.clientMessageId) : key;
  };
}
function chatVoiceRuns(state, waiting) {
  const items = state.items.filter((item) => isRootAgentJournalItem(item));
  const turns = items.filter((item) => item.body.kind === "turn");
  const ownKey = ownMessageKeyOf(state.submissions);
  const cardOf = /* @__PURE__ */ new Map();
  for (const submission of state.submissions) {
    if (submission.queuedMessageId) {
      cardOf.set(
        agentJournalSubmissionKey(submission.clientMessageId),
        agentJournalSubmissionKey(submission.queuedMessageId)
      );
    }
  }
  const runs = [];
  const answered = /* @__PURE__ */ new Set();
  let carried = [];
  for (const turn of turns) {
    const messages = [...carried];
    carried = [];
    if (turn.body.userItemId) {
      messages.push(ownKey(turn.body.userItemId));
    }
    for (const submission of state.submissions) {
      if (submission.answeredInTurn?.turnItemId === turn.itemId) {
        messages.push(agentJournalSubmissionKey(submission.clientMessageId));
      }
    }
    for (const message of messages.slice()) {
      const card = cardOf.get(message);
      if (card && !messages.includes(card)) {
        messages.push(card);
      }
    }
    if ((turn.body.steered || turn.body.outcome === "superseded") && turn !== turns.at(-1)) {
      carried = messages;
      continue;
    }
    const own2 = items.filter(
      (item) => item.turnScope?.kind === "turn" && item.turnScope.turnItemId === turn.itemId
    );
    const reply = own2.findLast(
      (item) => item.body.kind === "message" && item.body.role === "assistant" && messageText(item)
    );
    const tool = own2.findLast((item) => item.body.kind === "tool-call" || item.body.kind === "diff");
    const failure2 = own2.findLast((item) => item.body.kind === "status" && item.body.failure);
    const run = {
      id: turn.body.turnId,
      status: turnStatus(turn.body, waiting && turn === turns.at(-1)),
      activity: tool ? activityOf(tool) : "",
      result: reply ? clip(messageText(reply), 4e3) : "",
      error: failure2?.body.kind === "status" ? clip(failure2.body.text, 600) : ""
    };
    for (const messageId of messages.length > 0 ? messages : [""]) {
      answered.add(messageId);
      runs.push({ ...run, messageId });
    }
  }
  const empty = { activity: "", result: "", error: "" };
  for (const card of state.queuedMessages ?? []) {
    const messageId = agentJournalSubmissionKey(card.messageId);
    if (answered.has(messageId)) {
      continue;
    }
    answered.add(messageId);
    runs.push({
      ...empty,
      id: `${QUEUED_RUN_PREFIX}${card.messageId}`,
      status: card.state === "returned" ? "failed" : "queued",
      messageId
    });
  }
  for (const submission of state.submissions.slice(-RUNS)) {
    const messageId = agentJournalSubmissionKey(submission.clientMessageId);
    if (answered.has(messageId) || submission.keptAsQueuedMessageId) {
      continue;
    }
    if (submission.dispatchState === "rejected") {
      runs.push({
        ...empty,
        id: `send:${submission.clientMessageId}`,
        status: dispatchWasWithdrawn(submission) ? "cancelled" : "failed",
        messageId,
        error: clip(submission.reason ?? "", 600)
      });
    }
  }
  return runs.slice(-RUNS * 2);
}
function chatVoiceSnapshot(state, status, chat, where = { key: "", chats: [] }) {
  const requests = chatVoiceRequests(state);
  const spoken = state.items.filter(
    (item) => isRootAgentJournalItem(item) && item.body.kind === "message" && (item.body.role === "user" || item.body.role === "assistant") && messageText(item)
  );
  const reply = spoken.findLast(
    (item) => item.body.kind === "message" && item.body.role === "assistant"
  );
  return {
    key: where.key,
    chats: where.chats,
    ...where.chats.some((entry) => entry.key === where.key && entry.kind === "assistant") ? { assistant: true } : {},
    title: chat.title,
    model: status?.model ?? chat.agent,
    access: "",
    runs: chatVoiceRuns(state, requests.approvals.length + requests.questions.length > 0),
    background: (state.backgroundTasks?.tasks?.length ?? 0) > 0,
    jobs: chatVoiceJobs(state),
    queued: (state.queuedMessages ?? []).slice(0, RUNS).map((card) => ({
      id: agentJournalSubmissionKey(card.messageId),
      text: clip(blocksText(card.body.blocks), 300)
    })),
    ...requests,
    recent: spoken.slice(-RECENT).map((item) => ({
      role: item.body.kind === "message" ? item.body.role : "",
      text: clip(messageText(item), 600)
    })),
    lastReply: reply ? clip(messageText(reply), 2e3) : "",
    fullReply: reply ? clip(messageText(reply), FULL_REPLY) : ""
  };
}

// src/renderer/src/components/chat-voice/chat-voice-record-words.ts
var WHOLE_CHARS = 48e3;
var SHORT_CHARS = 16e3;
var SHORT_TEXT = 240;
var OPEN_CLIP = 600;
var RUNNING_STEPS = 30;
var WORK_CHARS = 12e3;
var FILES_NAMED = 8;
function digestOf(text2) {
  let a = 2166136261;
  let b = 16777619;
  for (let i = 0; i < text2.length; i += 1) {
    const unit = text2.charCodeAt(i);
    a = Math.imul(a ^ unit, 16777619);
    b = Math.imul(b + unit, 2246822507) ^ b >>> 13;
  }
  return `${(a >>> 0).toString(16)}${(b >>> 0).toString(16)}${text2.length.toString(16)}`;
}
var baseName = (path2) => path2.split(/[\\/]/).findLast(Boolean) ?? "a file";
var oneLine = (text2, max) => {
  const flat = text2.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}\u2026` : flat;
};
function messageTextOf(item) {
  const { body } = item;
  if (body.kind !== "message") {
    return "";
  }
  return body.blocks.map((block) => block.type === "text" ? block.text : "").filter(Boolean).join("\n").trim();
}
var input = (item) => item.body.kind === "tool-call" && item.body.input && typeof item.body.input === "object" ? item.body.input : {};
var field = (item, ...names) => {
  const given = input(item);
  const name = names.find((key) => typeof given[key] === "string" && given[key]);
  return name ? String(given[name]) : "";
};
function changedFiles(item) {
  if (item.body.kind === "diff") {
    return (item.body.paths?.length ? item.body.paths : [item.body.path]).map(baseName);
  }
  if (item.body.kind === "tool-call" && /^(edit|write|multiedit|notebookedit)$/i.test(item.body.name)) {
    const path2 = field(item, "file_path", "path", "notebook_path");
    return path2 ? [baseName(path2)] : [];
  }
  return [];
}
function readFile(item) {
  return item.body.kind === "tool-call" && /^read$/i.test(item.body.name) ? baseName(field(item, "file_path", "path")) : "";
}
function workSummary(steps) {
  const changed = [...new Set(steps.flatMap(changedFiles))];
  const read = [...new Set(steps.map(readFile).filter(Boolean))];
  const names = (list, max) => `${list.slice(0, max).join(", ")}${list.length > max ? ", \u2026" : ""}`;
  return `${steps.length} ${steps.length === 1 ? "step" : "steps"}${changed.length ? `; files changed: ${names(changed, FILES_NAMED)}` : ""}${read.length ? `; files read: ${names(read, 5)}` : ""}`;
}
function stepWords(item) {
  const { body } = item;
  if (body.kind === "diff") {
    return `changed ${changedFiles(item).join(", ")}`;
  }
  if (body.kind !== "tool-call") {
    return "";
  }
  const described = field(item, "description");
  const file = field(item, "file_path", "path", "notebook_path");
  let words2 = described ? oneLine(described, 160) : `used ${body.name}`;
  if (!described) {
    if (/^read$/i.test(body.name)) {
      words2 = `read ${baseName(file)}`;
    } else if (changedFiles(item).length > 0) {
      words2 = `changed ${changedFiles(item).join(", ")}`;
    } else if (/^(grep|glob)$/i.test(body.name)) {
      words2 = `searched for ${oneLine(field(item, "pattern", "query"), 80)}`;
    } else if (/^web/i.test(body.name)) {
      words2 = /search/i.test(body.name) ? `searched for ${oneLine(field(item, "query"), 80)}` : "read a web page";
    } else if (/^(task|agent)$/i.test(body.name)) {
      words2 = `helper: ${oneLine(field(item, "subagent_type"), 60) || "a task"}`;
    } else if (/^(bash|powershell|shell)$/i.test(body.name)) {
      words2 = "ran a command";
    }
  }
  return `${words2}${body.state === "running" ? ", still running" : body.state === "failed" ? ", failed" : ""}`;
}
var order = (a, b) => a.sequence - b.sequence || (a.sequenceIndex ?? 0) - (b.sequenceIndex ?? 0);
var isStep = (item) => item.body.kind === "tool-call" || item.body.kind === "diff";
function weigh(item) {
  const body = item.body;
  return body.kind === "message" ? messageTextOf(item).length : body.kind === "tool-call" ? (body.output?.head.length ?? 0) + 200 : 200;
}

// src/renderer/src/components/chat-voice/chat-voice-record-budget.ts
function fitToBudget(rows, unloaded) {
  const kept = /* @__PURE__ */ new Set();
  const shortened = /* @__PURE__ */ new Set();
  let used = 0;
  let older = 0;
  let oldest = rows.length;
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const row = rows[i];
    if (row.who !== "owner" && row.who !== "you" && row.who !== "mail") {
      continue;
    }
    if (used < WHOLE_CHARS) {
      used += row.text.length;
      kept.add(i);
      oldest = i;
    } else if (used < WHOLE_CHARS + SHORT_CHARS) {
      used += Math.min(row.text.length, SHORT_TEXT);
      shortened.add(i);
      oldest = i;
    } else {
      older += 1;
    }
  }
  let work = 0;
  for (let i = rows.length - 1; i >= oldest; i -= 1) {
    const row = rows[i];
    if (row.who === "step" || row.who === "steps" || row.who === "note") {
      work += row.text.length;
      if (work <= WORK_CHARS || row.who === "step") {
        kept.add(i);
      }
    }
  }
  const entries = rows.flatMap((row, i) => {
    if (shortened.has(i)) {
      return [
        {
          ...row,
          text: row.text.length > SHORT_TEXT ? `${row.text.slice(0, SHORT_TEXT)}\u2026` : row.text,
          ...row.text.length > SHORT_TEXT ? { short: true } : {}
        }
      ];
    }
    return kept.has(i) ? [row] : [];
  });
  return { entries, older, more: unloaded };
}

// src/renderer/src/components/chat-voice/chat-voice-find.ts
var K1 = 1.2;
var B = 0.75;
var PIECE_CHARS = 600;
var TOTAL_CHARS = 4e3;
var FIELD_CHARS = 4e3;
var FILLER = new Set(
  "the is are was were be been it its this that these those you your he she we they my me did do does say said how which who when where what and or of to in on at for with from about not any".split(
    " "
  )
);
var TOKEN = new RegExp("\\p{N}+(?:[.,]\\p{N}+)*|[\\p{L}\\p{N}]+", "gu");
var isNumber = (term) => new RegExp("^\\p{N}", "u").test(term);
var stem = (word) => word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;
function termsOf(text2) {
  return (text2.toLowerCase().match(TOKEN) ?? []).filter((word) => !FILLER.has(word) && (word.length > 1 || isNumber(word))).map(stem);
}
function searchTextOf(item, cap = FIELD_CHARS) {
  const { body } = item;
  if (body.kind === "message") {
    return body.role === "user" || body.role === "assistant" ? messageTextOf(item) : "";
  }
  const words2 = stepWords(item);
  if (body.kind === "diff") {
    return `${words2} ${body.patch.head.slice(0, cap)}`;
  }
  if (body.kind !== "tool-call") {
    return "";
  }
  const given = body.input && typeof body.input === "object" ? body.input : {};
  const fields = ["description", "file_path", "path", "notebook_path", "pattern", "query", "url"].map(
    (name) => typeof given[name] === "string" ? name.endsWith("path") ? baseName(given[name]) : given[name].slice(0, cap) : ""
  ).filter((field2) => field2 && !words2.includes(field2));
  return `${words2} ${fields.join(" ")} ${body.output?.head.slice(0, cap) ?? ""}`;
}
var isCut = (item) => item.shortened === true || item.body.kind === "tool-call" && item.body.output?.truncated === true || item.body.kind === "diff" && item.body.patch.truncated;
function pieceOf(text2, wanted) {
  const hits = [];
  for (const match of text2.toLowerCase().matchAll(TOKEN)) {
    if (wanted.has(stem(match[0]))) {
      hits.push(match.index);
    }
  }
  let start = 0;
  let best = -1;
  for (const at of hits) {
    const count = hits.filter((other) => other >= at && other < at + PIECE_CHARS - 60).length;
    if (count > best) {
      best = count;
      start = at;
    }
  }
  start = Math.max(0, start - 60);
  const space = text2.lastIndexOf(" ", start);
  start = start > 0 && start - space < 60 ? space + 1 : start;
  const end = Math.min(text2.length, start + PIECE_CHARS);
  const cut = end < text2.length ? text2.lastIndexOf(" ", end) : end;
  return `${start > 0 ? "\u2026" : ""}${text2.slice(start, cut > start ? cut : end).trim()}${end < text2.length ? "\u2026" : ""}`;
}
function createFinder(itemOf, whoOf) {
  const docs = /* @__PURE__ */ new Map();
  const postings = /* @__PURE__ */ new Map();
  const texts = /* @__PURE__ */ new Map();
  let total = 0;
  let built = false;
  const drop = (id) => {
    const doc = docs.get(id);
    if (!doc) {
      return;
    }
    for (const term of doc.terms.keys()) {
      const rows = postings.get(term);
      rows?.delete(id);
      if (rows?.size === 0) {
        postings.delete(term);
      }
    }
    total -= doc.length;
    docs.delete(id);
  };
  function index(item, text2 = searchTextOf(item)) {
    drop(item.itemId);
    const words2 = termsOf(text2);
    if (words2.length === 0) {
      return;
    }
    const terms = /* @__PURE__ */ new Map();
    for (const word of words2) {
      terms.set(word, (terms.get(word) ?? 0) + 1);
    }
    for (const [term, count] of terms) {
      const rows = postings.get(term) ?? /* @__PURE__ */ new Map();
      rows.set(item.itemId, count);
      postings.set(term, rows);
    }
    docs.set(item.itemId, { terms, length: words2.length });
    total += words2.length;
  }
  return {
    /** Keeps the index up to date once it exists; before the first question there is none to keep. */
    update: (item) => {
      texts.delete(item.itemId);
      if (built) {
        index(item);
      }
    },
    remove: (id) => {
      drop(id);
      texts.delete(id);
    },
    /** Whole text of an item the server had cut: searched in place of its head, shown nowhere else. */
    supply: (item, text2) => {
      texts.set(item.itemId, text2);
      if (built) {
        index(item, text2);
      }
    },
    search(allItems, words2, limit = 5) {
      if (!built) {
        for (const item of allItems()) {
          index(item, texts.get(item.itemId));
        }
        built = true;
      }
      const asked = [...new Set(termsOf(words2))];
      const scores = /* @__PURE__ */ new Map();
      const average = total / Math.max(1, docs.size);
      for (const term of asked) {
        const rows = postings.get(term);
        if (!rows) {
          continue;
        }
        const idf = Math.log(1 + (docs.size - rows.size + 0.5) / (rows.size + 0.5));
        for (const [id, count] of rows) {
          const length = docs.get(id)?.length ?? 1;
          const part = idf * count * (K1 + 1) / (count + K1 * (1 - B + B * length / average));
          scores.set(id, (scores.get(id) ?? 0) + (isNumber(term) ? 2 : 1) * part);
        }
      }
      const order2 = (id) => itemOf(id)?.sequence ?? 0;
      const best = [...scores].sort((a, b) => b[1] - a[1] || order2(b[0]) - order2(a[0])).slice(0, limit);
      const wanted = new Set(asked);
      const found = [];
      let used = 0;
      for (const [id] of best) {
        const item = itemOf(id);
        if (!item) {
          continue;
        }
        const text2 = texts.get(id) ?? searchTextOf(item);
        const part = pieceOf(text2, wanted);
        const piece = redactVoiceText(
          item.body.kind !== "message" && part.startsWith("\u2026") ? `${stepWords(item)}: ${part}` : part
        );
        if (used + piece.length > TOTAL_CHARS) {
          break;
        }
        used += piece.length;
        const doc = docs.get(id);
        found.push({
          who: whoOf(item),
          text: piece,
          at: item.observedAt,
          itemId: id,
          cut: isCut(item) && !texts.has(id),
          missing: asked.filter((term) => !doc?.terms.has(term)).length
        });
      }
      return found;
    }
  };
}

// src/renderer/src/components/chat-voice/chat-voice-asked.ts
var ASKED_CHARS = 200;
var ASKED_MOST = 300;
var ASKED_FIRST = 5;
function byOwner(item) {
  const { body } = item;
  if (body.kind !== "message" || body.role !== "user" || body.from) {
    return false;
  }
  const typist = body.typedBy;
  return !(typist?.by === "agent" || typist?.by === "device" && typist.own === false);
}
function askedByOwner(items, since = 0) {
  const all = items.flatMap((item) => {
    if (item.observedAt < since || !byOwner(item)) {
      return [];
    }
    const text2 = oneLine(redactVoiceText(messageTextOf(item)), ASKED_CHARS);
    const spoken = item.body.kind === "message" && item.body.spoken;
    return text2 ? [{ text: text2, at: item.observedAt, ...spoken ? { spoken: true } : {} }] : [];
  });
  const left = Math.max(0, all.length - ASKED_MOST);
  return {
    messages: left ? [...all.slice(0, ASKED_FIRST), ...all.slice(all.length - ASKED_MOST + ASKED_FIRST)] : all,
    left
  };
}

// src/renderer/src/components/chat-voice/chat-voice-record.ts
var WHOLE_ITEM_CHARS = 4e5;
function createChatRecord() {
  const items = /* @__PURE__ */ new Map();
  const gone = /* @__PURE__ */ new Set();
  const submissions = /* @__PURE__ */ new Map();
  let latest = null;
  let chars = 0;
  let sorted = null;
  let seen = null;
  const supplied = /* @__PURE__ */ new Map();
  const finder = createFinder(
    (id) => items.get(id) ?? supplied.get(id),
    (item) => item.body.kind !== "message" ? "step" : item.body.role === "assistant" ? "you" : item.body.from?.kind === "agent" ? "mail" : "owner"
  );
  const put = (item) => {
    const known = items.get(item.itemId);
    if (gone.has(item.itemId) || known && known.revision >= item.revision) {
      return;
    }
    chars += weigh(item) - (known ? weigh(known) : 0);
    items.set(item.itemId, item);
    finder.update(item);
    sorted = null;
    seen = null;
  };
  function add(page) {
    for (const id of page.removedItemIds ?? []) {
      const known = items.get(id);
      if (known) {
        chars -= weigh(known);
      }
      items.delete(id);
      finder.remove(id);
      gone.add(id);
      sorted = null;
      seen = null;
    }
    for (const item of page.items) {
      if (isRootAgentJournalItem(item)) {
        put(item);
      }
    }
    for (const submission of page.submissions ?? []) {
      const known = submissions.get(submission.clientMessageId);
      if ((page.direction !== "before" || !known) && known?.providerItemId !== submission.providerItemId) {
        seen = null;
      }
      if (page.direction !== "before" || !known) {
        submissions.set(submission.clientMessageId, submission);
      }
    }
    if (page.direction !== "before" && page.latestTurn !== void 0) {
      if (JSON.stringify(latest) !== JSON.stringify(page.latestTurn)) {
        seen = null;
      }
      latest = page.latestTurn;
      const held = latest && items.get(latest.itemId);
      if (latest && held && held.body.kind === "turn") {
        const body = { kind: "turn", ...latest.turn };
        if (held.body.state !== body.state) {
          items.set(held.itemId, { ...held, body });
          sorted = seen = null;
        }
      }
      if (latest && !items.has(latest.itemId)) {
        put({
          itemId: latest.itemId,
          revision: 0,
          body: { kind: "turn", ...latest.turn },
          sequence: 0,
          observedAt: latest.observedAt
        });
      }
    }
  }
  const all = () => sorted ??= [...items.values()].sort(order);
  function build() {
    const ownKey = ownMessageKeyOf([...submissions.values()]);
    const turns = /* @__PURE__ */ new Map();
    const byTurn = /* @__PURE__ */ new Map();
    const list = all();
    for (const item of list) {
      if (item.body.kind === "turn") {
        turns.set(item.itemId, item);
      } else if (item.turnScope?.kind === "turn") {
        const group = byTurn.get(item.turnScope.turnItemId) ?? [];
        group.push(item);
        byTurn.set(item.turnScope.turnItemId, group);
      }
    }
    const newest = latest?.itemId ?? list.findLast((item) => item.body.kind === "turn")?.itemId;
    const running = (turnId) => {
      const turn = turns.get(turnId);
      return turnId === newest && turn?.body.kind === "turn" && turn.body.state === "running";
    };
    const out = /* @__PURE__ */ new Map();
    const place = (pos, entry) => {
      out.set(entry.id, { pos, entry });
    };
    const key = (item) => item.sequence + (item.sequenceIndex ?? 0) / 1e3;
    for (const item of list) {
      const { body } = item;
      if (body.kind === "message" && (body.role === "user" || body.role === "assistant")) {
        const full = redactVoiceText(messageTextOf(item));
        if (!full) {
          continue;
        }
        const scope = item.turnScope?.kind === "turn" ? item.turnScope.turnItemId : "";
        const last = scope && running(scope) ? byTurn.get(scope)?.findLast(
          (it) => it.body.kind !== "status" && !(it.body.kind === "message" && it.body.role === "reasoning")
        ) : void 0;
        const writing = body.role === "assistant" && last === item;
        const text2 = writing ? full.slice(0, OPEN_CLIP) : full;
        const id = body.role === "user" ? ownKey(item.itemId) : item.itemId;
        place(key(item), {
          id,
          rev: digestOf(text2),
          who: body.role === "assistant" ? "you" : body.from?.kind === "agent" ? "mail" : "owner",
          text: full,
          at: item.observedAt,
          ...item.shortened ? { short: true } : {},
          ...writing ? { open: true, text: text2 } : {},
          ...body.role === "user" && body.spoken ? { spoken: true } : {}
        });
      } else if ((body.kind === "approval" || body.kind === "question") && body.resolution.state !== "pending") {
        const asked = body.kind === "approval" ? body.title : body.question;
        const how = body.resolution.state === "cancelled" ? "not answered" : body.options.find((o) => o.id === body.resolution.selectedOptionId)?.label ?? "answered";
        const text2 = redactVoiceText(
          oneLine(
            `${body.kind === "approval" ? "Permission asked" : "You asked"}: ${asked} (${how})`,
            240
          )
        );
        place(key(item), {
          id: item.itemId,
          rev: digestOf(text2),
          who: "note",
          text: text2,
          at: item.observedAt
        });
      }
    }
    for (const [turnId, group] of byTurn) {
      const steps = group.filter(isStep);
      if (steps.length === 0) {
        continue;
      }
      const live = running(turnId);
      if (!live) {
        const text2 = redactVoiceText(workSummary(steps));
        place(key(steps[0]), {
          id: `steps:${turnId}`,
          rev: digestOf(text2),
          who: "steps",
          text: text2,
          at: steps.at(-1).observedAt
        });
        continue;
      }
      const early = steps.slice(0, -RUNNING_STEPS);
      if (early.length > 0) {
        place(key(early[0]), {
          id: `steps:${turnId}:early`,
          rev: "early",
          who: "steps",
          text: `${early.length} earlier steps in this turn`,
          at: early.at(-1).observedAt
        });
      }
      for (const step of steps.slice(-RUNNING_STEPS)) {
        const text2 = redactVoiceText(stepWords(step));
        place(key(step), {
          id: step.itemId,
          rev: digestOf(text2),
          who: "step",
          text: text2,
          at: step.observedAt
        });
      }
    }
    for (const [turnId, turn] of turns) {
      const body = turn.body;
      if (body.kind !== "turn" || running(turnId) || body.steered || body.outcome !== "failure" && body.outcome !== "cancellation" && body.state !== "interrupted") {
        continue;
      }
      const group = byTurn.get(turnId) ?? [];
      const failure2 = group.findLast((item) => item.body.kind === "status" && item.body.failure);
      const why = failure2?.body.kind === "status" ? `: ${oneLine(failure2.body.text, 160)}` : "";
      const text2 = redactVoiceText(
        body.outcome === "cancellation" ? "A turn was stopped." : `A turn did not finish${why}`
      );
      place((group.at(-1) ? key(group.at(-1)) : key(turn)) + 5e-4, {
        id: `note:turn:${turnId}`,
        rev: digestOf(text2),
        who: "note",
        text: text2,
        at: body.completedAt ?? turn.observedAt
      });
    }
    return [...out.values()].sort((a, b) => a.pos - b.pos).map((row) => row.entry);
  }
  const view = (unloaded = false) => {
    if (seen?.unloaded !== unloaded) {
      seen = { view: fitToBudget(build(), unloaded), unloaded };
    }
    return seen.view;
  };
  const find = (words2, limit = 5) => finder.search(all, words2, limit);
  const supply = (item) => {
    if (!items.has(item.itemId) && !gone.has(item.itemId)) {
      supplied.set(item.itemId, item);
    }
    finder.supply(item, searchTextOf(item, WHOLE_ITEM_CHARS));
  };
  return {
    add,
    view,
    find,
    asked: (since) => askedByOwner(all(), since),
    supply,
    has: (id) => items.has(id),
    items: all,
    size: () => chars,
    count: () => items.size
  };
}

// src/renderer/src/components/chat-voice/chat-voice-pc.ts
function withLatestTurn(state, page) {
  const latest = page.latestTurn;
  if (!latest || state.items.some((item) => item.itemId === latest.itemId)) {
    return state;
  }
  const first = state.items[0];
  return {
    ...state,
    items: [
      {
        itemId: latest.itemId,
        revision: 0,
        body: { kind: "turn", ...latest.turn },
        sequence: Math.max(0, (first?.sequence ?? 1) - 1),
        observedAt: latest.observedAt
      },
      ...state.items
    ]
  };
}
function readVoiceChat(result, chat, where) {
  const page = result.page;
  const read = reduceStructuredAgentSession(EMPTY_STRUCTURED_AGENT_SESSION, {
    type: "history-page",
    page
  });
  const state = withLatestTurn(read, page);
  return { snapshot: chatVoiceSnapshot(state, void 0, chat, where), fence: state.fence, state };
}
function withChatRecord(read, record3, unloaded) {
  return { ...read, snapshot: { ...read.snapshot, record: record3.view(unloaded) } };
}
function listVoiceChatsOf(bot, chats, keyOf) {
  return chats.flatMap((chat) => describeVoiceChat(bot, chat, keyOf) ?? []);
}
var takesSpokenMark = (capabilities) => Array.isArray(capabilities) && capabilities.includes(AGENT_SESSION_SPOKEN_SEND_RUNTIME_CAPABILITY);
function newOperationId(randomUuid) {
  return createStructuredAgentSessionOperationId(randomUuid);
}
function sendWrite(input2) {
  const params = structuredAgentSessionMessageSendMutation({
    sessionId: input2.sessionId,
    clientOperationId: input2.operationId,
    expectedRuntimeFence: input2.fence,
    body: {
      ...structuredAgentSessionSendBody(input2.text, []),
      ...input2.spoken ? { spoken: spokenOf(input2.spoken.call, input2.spoken.job) } : {}
    },
    ...input2.queue ? { delivery: "queue-if-active" } : {}
  });
  return {
    method: "agentSession.send",
    params,
    messageKey: agentJournalSubmissionKey(input2.operationId)
  };
}
function mutation(input2) {
  return {
    method: input2.method,
    params: {
      envelope: {
        sessionId: input2.sessionId,
        clientOperationId: input2.operationId,
        expectedRuntimeFence: input2.fence,
        payloadFingerprint: structuredAgentSessionPayloadFingerprint({
          method: input2.fingerprintMethod,
          sessionId: input2.sessionId,
          fields: input2.fields
        })
      },
      ...input2.fields
    }
  };
}
function commandWrite(command, read, sessionId, operationId) {
  const fence = read.fence;
  if (fence === null) {
    return { refused: "The chat is not ready." };
  }
  const base = { sessionId, operationId, fence };
  if (command.op === "interrupt") {
    return mutation({
      ...base,
      method: "agentSession.cancel",
      fingerprintMethod: "agentSession.cancel",
      fields: {}
    });
  }
  if (command.op === "stop_background") {
    const { taskId } = command;
    return mutation({
      ...base,
      method: "agentSession.cancel",
      fingerprintMethod: "agentSession.cancel",
      // The server wants a turn named here too; this is the name the app's own Stop button gives.
      fields: {
        turnId: "background-tasks",
        scope: "background-tasks",
        ...taskId ? { taskId } : {}
      }
    });
  }
  if (command.op === "cancel_queued") {
    return mutation({
      ...base,
      method: "agentSession.queuedMessageDelete",
      fingerprintMethod: "agentSession.queuedMessageDelete",
      fields: { messageId: command.runId.replace(/^queued:/, "") }
    });
  }
  const [itemId, revision] = command.requestId.split(/#(?=\d+$)/);
  const item = pendingPromptItems(read.state).find((prompt) => prompt.itemId === itemId);
  if (!item || String(item.revision) !== revision) {
    return { refused: "That request changed or is already answered." };
  }
  const target = { itemId: item.itemId, expectedRevision: item.revision };
  if (command.op === "approve") {
    const option = item.body.kind === "approval" ? singleApprovalOption(item.body.options, command.decision) : null;
    if (!option) {
      return { refused: "That has to be answered on screen." };
    }
    return mutation({
      ...base,
      method: "agentSession.respondToApproval",
      fingerprintMethod: "agentSession.respondTo:approval",
      fields: { ...target, optionId: option.id }
    });
  }
  return mutation({
    ...base,
    method: item.body.kind === "approval" ? "agentSession.respondToApproval" : "agentSession.respondToQuestion",
    fingerprintMethod: `agentSession.respondTo:${item.body.kind}`,
    fields: {
      ...target,
      answers: Object.entries(command.answers).map(([questionId, optionId]) => ({
        questionId,
        optionIds: [optionId]
      }))
    }
  });
}
function chatHoldsRequest(read) {
  return pendingPromptItems(read.state).length > 0;
}
export {
  assistantVoiceChat,
  chatHoldsRequest,
  commandWrite,
  createChatRecord,
  listVoiceChatsOf,
  newOperationId,
  readVoiceChat,
  redactVoiceText,
  sendWrite,
  takesSpokenMark,
  withChatRecord
};
