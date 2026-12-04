export async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const rawText = await res.text();
  let data: unknown = null;

  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      if (!res.ok) {
        throw new Error(
          `서버 API 응답 오류 (HTTP ${res.status}): ${rawText.slice(0, 120)}`
        );
      }
      throw new Error('서버에서 올바른 JSON 응답을 받지 못했습니다.');
    }
  }

  if (!res.ok) {
    const errMsg =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `요청 처리에 실패했습니다 (HTTP ${res.status}).`;
    throw new Error(errMsg);
  }

  return data as T;
}
