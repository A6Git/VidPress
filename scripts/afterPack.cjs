// Stamp Xfiler.exe with icon + version info without Wine (pure JS via resedit). AntonInnovaticA Labs
const fs = require('fs'); const path = require('path');
exports.default = async function (ctx) {
  if (ctx.electronPlatformName !== 'win32') return;
  const ResEdit = await import('resedit');
  const R = ResEdit.default || ResEdit;
  const exe = path.join(ctx.appOutDir, 'Xfiler.exe');
  const data = fs.readFileSync(exe);
  const pe = R.NtExecutable.from(data, { ignoreCert: true });
  const res = R.NtExecutableResource.from(pe);
  const ico = R.Data.IconFile.from(fs.readFileSync(path.join(__dirname, '..', 'build', 'icon.ico')));
  const groups = R.Resource.IconGroupEntry.fromEntries(res.entries);
  const gid = groups.length ? groups[0].id : 1; const lang = groups.length ? groups[0].lang : 1033;
  R.Resource.IconGroupEntry.replaceIconsForResource(res.entries, gid, lang, ico.icons.map((i) => i.data));
  const v = ctx.packager.appInfo.version; const [a, b, c] = v.split('.').map(Number);
  const vi = R.Resource.VersionInfo.fromEntries(res.entries)[0] || R.Resource.VersionInfo.createEmpty();
  vi.setFileVersion(a, b, c, 0, 1033); vi.setProductVersion(a, b, c, 0, 1033);
  vi.setStringValues({ lang: 1033, codepage: 1200 }, {
    CompanyName: 'AntonInnovaticA Labs', FileDescription: 'Xfiler — file manager', ProductName: 'Xfiler',
    LegalCopyright: `© ${new Date().getFullYear()} AntonInnovaticA Labs, Tirunelveli, Tamil Nadu, India`, OriginalFilename: 'Xfiler.exe', InternalName: 'Xfiler',
    FileVersion: v, ProductVersion: v,
  });
  vi.outputToResourceEntries(res.entries);
  res.outputResource(pe);
  fs.writeFileSync(exe, Buffer.from(pe.generate()));
  console.log('  • stamped Xfiler.exe icon + version info (AntonInnovaticA Labs)');
};
