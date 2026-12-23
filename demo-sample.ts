// Demo file showing silent regressions caught by quiet-break
export async function fetchProfile(id: string): Promise<any> {
  // @ts-ignore
  const url = buildUrl(id);
  try {
    return await fetch(url);
  } catch {
    return null;
  }
}
