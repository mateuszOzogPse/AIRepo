/**
 * Minimalny APK do testów podpisu (apksigner wymaga binarnego AndroidManifest.xml z minSdkVersion).
 * Bez zależności: binarny XML Androida (AXML) i ZIP (bez kompresji, celowo bez wyrównania – zipalign ma co robić).
 */
import zlib from 'node:zlib';

const u16 = (v) => {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(v);
  return b;
};
const u32 = (v) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(v >>> 0);
  return b;
};
const NONE = 0xffffffff;

function chunk(type, headerSize, body) {
  return Buffer.concat([u16(type), u16(headerSize), u32(8 + body.length), body]);
}

function stringPool(strings) {
  const data = [];
  const offsets = [];
  let off = 0;
  for (const s of strings) {
    offsets.push(off);
    const b = Buffer.concat([u16(s.length), Buffer.from(s, 'utf16le'), u16(0)]);
    data.push(b);
    off += b.length;
  }
  let strData = Buffer.concat(data);
  if (strData.length % 4)
    strData = Buffer.concat([strData, Buffer.alloc(4 - (strData.length % 4))]);
  const headerRest = Buffer.concat([
    u32(strings.length),
    u32(0), // styleCount
    u32(0), // flags: UTF-16
    u32(28 + 4 * strings.length), // stringsStart
    u32(0), // stylesStart
  ]);
  return chunk(0x0001, 28, Buffer.concat([headerRest, ...offsets.map(u32), strData]));
}

const node = (type, rest) => chunk(type, 16, Buffer.concat([u32(1), u32(NONE), rest]));

/** Binarny AndroidManifest.xml: <manifest package=…><uses-sdk android:minSdkVersion=N/></manifest>. */
export function binaryManifest({ minSdk = 29, pkg = 'com.example.mxnb' } = {}) {
  const S = [
    'minSdkVersion',
    'android',
    'http://schemas.android.com/apk/res/android',
    'manifest',
    'uses-sdk',
    'package',
    pkg,
  ];
  const resMap = chunk(0x0180, 8, u32(0x0101020c));
  const attr = (ns, name, raw, dataType, data) =>
    Buffer.concat([u32(ns), u32(name), u32(raw), u16(8), Buffer.from([0, dataType]), u32(data)]);
  const startEl = (name, attrs) =>
    node(
      0x0102,
      Buffer.concat([
        u32(NONE),
        u32(name),
        u16(20),
        u16(20),
        u16(attrs.length),
        u16(0),
        u16(0),
        u16(0),
        ...attrs,
      ]),
    );
  const endEl = (name) => node(0x0103, Buffer.concat([u32(NONE), u32(name)]));
  const body = Buffer.concat([
    stringPool(S),
    resMap,
    node(0x0100, Buffer.concat([u32(1), u32(2)])),
    startEl(3, [attr(NONE, 5, 6, 0x03, 6)]),
    startEl(4, [attr(2, 0, NONE, 0x10, minSdk)]),
    endEl(4),
    endEl(3),
    node(0x0101, Buffer.concat([u32(1), u32(2)])),
  ]);
  return chunk(0x0003, 8, body);
}

/** ZIP bez kompresji z podanych plików. */
export function zipStored(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of files) {
    const n = Buffer.from(name);
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content);
    const crc = zlib.crc32(data);
    const local = Buffer.concat([
      u32(0x04034b50),
      u16(20),
      u16(0),
      u16(0),
      u16(0),
      u16(0x21),
      u32(crc),
      u32(data.length),
      u32(data.length),
      u16(n.length),
      u16(0),
      n,
      data,
    ]);
    centrals.push(
      Buffer.concat([
        u32(0x02014b50),
        u16(20),
        u16(20),
        u16(0),
        u16(0),
        u16(0),
        u16(0x21),
        u32(crc),
        u32(data.length),
        u32(data.length),
        u16(n.length),
        u16(0),
        u16(0),
        u16(0),
        u16(0),
        u32(0),
        u32(offset),
        n,
      ]),
    );
    locals.push(local);
    offset += local.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.concat([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(files.length),
    u16(files.length),
    u32(cd.length),
    u32(offset),
    u16(0),
  ]);
  return Buffer.concat([...locals, cd, end]);
}

/** Niepodpisany „APK” akceptowany przez apksigner. */
export function fakeApk(opts) {
  return zipStored([
    ['AndroidManifest.xml', binaryManifest(opts)],
    ['classes.dex', Buffer.alloc(113, 1)],
    ['res/raw/a.bin', Buffer.alloc(1001, 2)],
  ]);
}
