const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/**
 * Cloudflare Turnstile로 사람인지 확인한다. TURNSTILE_SECRET_KEY가 없으면 확인하지 않는다.
 * Cloudflare가 멈췄을 때 아무도 못 들어오면 안 되므로, 답을 못 받으면 통과시킨다.
 * 그동안은 네트워크마다 들어오는 수를 세는 제한(limits.ts)이 막는다.
 */
export async function isHuman(proof: string | undefined): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (!proof || proof.length > 2048) return false;
  try {
    const response = await fetch(VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret, response: proof }),
      signal: AbortSignal.timeout(5000),
    });
    const result: { success?: boolean; "error-codes"?: string[] } = await response.json();
    if (result.success) return true;
    // 비밀 키가 틀린 것은 사용자 잘못이 아니다. 기록에 남기고, 고칠 때까지는 막는다.
    console.warn("봇 확인 실패", result["error-codes"]);
    return result["error-codes"]?.includes("internal-error") ?? false;
  } catch (error) {
    console.error("봇 확인 서버에 닿지 못함", error);
    return true;
  }
}
