/**
 * Versión del panel que corre (releases, docs/releases.md). `next.config.ts` incrusta en el build `NEXT_PUBLIC_APP_VERSION` (la
 * `version` de package.json, que release-please sube con cada release) y `NEXT_PUBLIC_APP_COMMIT` (el commit del build, si lo
 * conoce). Los accesos a `process.env` son literales para que Next los incruste en el navegador. Sin la versión (un test, un
 * build raro) no se muestra nada: nunca un número inventado.
 */
export interface VersionDelPanel {
  version: string;
  /** Los 7 primeros caracteres del commit, o `null` si el build no lo conoce. */
  commit: string | null;
}

export function versionDelPanel(): VersionDelPanel | null {
  const version = process.env.NEXT_PUBLIC_APP_VERSION?.trim();
  if (!version) return null;
  const commit = process.env.NEXT_PUBLIC_APP_COMMIT?.trim().slice(0, 7);
  return { version, commit: commit || null };
}

/** El texto del menú de la cuenta: «Versión 0.1.0 (abc1234)». */
export function textoDeVersion(version: VersionDelPanel): string {
  return version.commit ? `Versión ${version.version} (${version.commit})` : `Versión ${version.version}`;
}
