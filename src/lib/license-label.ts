export function licenseLabel(value: string) {
  if (/creativecommons\.org\/publicdomain\/zero\/1\.0/.test(value)) return "CC0 1.0";
  const match = value.match(/creativecommons\.org\/licenses\/([a-z-]+)\/(\d\.\d)/);
  if (match) return `CC ${match[1].toUpperCase()} ${match[2]}`;
  return value.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
}
